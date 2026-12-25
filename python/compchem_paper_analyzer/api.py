"""Shared, stateless API for Python, the command line and MCP."""

import math
import re
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any, Literal

from py_mini_racer import JSEvalException, mini_racer
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, validate_call

from .documents import MAX_ARTIFACT_CHARS, MAX_CHARS

Text = Annotated[str, StringConstraints(pattern=r"\S", min_length=1, max_length=MAX_CHARS)]
ArtifactText = Annotated[
    str, StringConstraints(pattern=r"\S", min_length=1, max_length=MAX_ARTIFACT_CHARS)
]
Supplement = Annotated[str, Field(max_length=MAX_CHARS)]
SkillID = Annotated[str, Field(pattern=r"^compchem-[a-z0-9-]{1,60}$")]
Skills = Annotated[list[SkillID], Field(max_length=10)] | None
Number = Annotated[float, Field(allow_inf_nan=False, ge=-1e12, le=1e12)]
Positive = Annotated[float, Field(allow_inf_nan=False, ge=1e-6, le=1e9)]
Unit = Literal["ev", "mev", "kj_mol", "kcal_mol", "hartree", "rydberg", "cm_inv", "kelvin", "nm"]
Target = Literal["vasp", "qe", "lammps", "gromacs", "cp2k", "gaussian", "orca"]
ReviewLang = Literal["zh", "en", "bilingual"]
ReviewVenue = Literal["general", "nature", "acs", "rsc", "jcp"]
_PACKAGE = Path(__file__).parent
_MARKER = "===== SUPPORTING INFORMATION (SI) ====="
# V8's first isolates must not initialize simultaneously on Windows. A single
# worker also keeps synchronous MiniRacer timeouts off notebook/asyncio loops.
_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="compchem-engine")


class Claim(BaseModel):
    """Supply the value as text. Put units in the separate unit field."""

    model_config = ConfigDict(extra="forbid")
    metric: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    value: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    unit: Annotated[str, Field(max_length=48)] = ""


class Paper(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]
    text: Text
    supplement: Supplement = ""


class ArtifactInput(BaseModel):
    """One computational chemistry input, output log or crystal structure file."""

    model_config = ConfigDict(extra="forbid")
    filename: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]
    content: ArtifactText


@lru_cache(maxsize=1)
def _engine() -> str:
    return (_PACKAGE / "engine.js").read_text(encoding="utf-8")


def _run(function: str, *args: Any) -> Any:
    return _worker.submit(_run_isolated, function, *args).result()


def _run_isolated(function: str, *args: Any) -> Any:
    # Only the local bundle and constant function names are code. The bridge serializes
    # positional arguments as JSON. Separate isolates avoid sharing paper state.
    try:
        with mini_racer() as js:
            js.eval(_engine(), timeout_sec=3)
            if function == "skillCatalog":
                return js.execute("CompChem.skillCatalog")
            return js.call("CompChem." + function, *args, timeout_sec=8, max_memory=192 << 20)
    except JSEvalException as exc:
        raise ValueError(
            "Analysis failed or exceeded the local limit. Try a shorter excerpt."
        ) from exc


def list_skills() -> dict[str, object]:
    """List the available bilingual method review skills and their exact IDs."""
    return {"skills": _run("skillCatalog")}


def _validate_skills(skills: Skills) -> None:
    if skills:
        unknown = set(skills) - {s["id"] for s in list_skills()["skills"]}
        if unknown:
            raise ValueError("Unknown review skill(s): " + ", ".join(sorted(unknown)))


@validate_call
def skill_text(skill_id: SkillID) -> str:
    """Return one standalone review guide from the installed skill library."""
    _validate_skills([skill_id])
    base = _PACKAGE / "skills"
    if not base.is_dir():  # source checkout
        base = _PACKAGE.parents[1] / "skills"
    return (base / skill_id / "SKILL.md").read_text(encoding="utf-8")


def _check_inputs(text: str, supplement: str, skills: Skills) -> None:
    _validate_skills(skills)
    if len(text) + len(supplement) > MAX_CHARS:
        raise ValueError(f"Paper and supplement together must fit in {MAX_CHARS} characters.")
    if supplement.strip() and _MARKER in text:
        raise ValueError("Provide SI either inline or separately, not both.")


@validate_call
def analyze_paper(
    text: Text, supplement: Supplement = "", skills: Skills = None
) -> dict[str, object]:
    """Scan paper + optional SI for methods, parameters, six audit dimensions and review questions. Heuristic screening only."""
    _check_inputs(text, supplement, skills)
    report = _run("analyze", text, supplement, skills or [])
    report["notice"] = (
        "规则筛查仅提供阅读线索。请核对引文、适用条件和缺失项，分数不能证明结论正确。"
    )
    return report


@validate_call
def review_methods(
    text: Text, skills: Skills = None, supplement: Supplement = ""
) -> dict[str, object]:
    """Auto-detect methods or select IDs from list_skills. Evidence is a candidate passage, not proof. Null means no match."""
    _check_inputs(text, supplement, skills)
    return {"reviews": _run("review", text, supplement, skills or [])}


@validate_call
def verify_numbers(
    text: Text, claims: Annotated[list[Claim], Field(min_length=1, max_length=50)]
) -> dict[str, object]:
    """Check signed numbers and adjacent units against source text. Supply metric, value (string) and optional unit. No conversion or validation of interpretation."""
    return _run("verifyNumericGrounding", text, [item.model_dump() for item in claims])


@validate_call
def find_evidence(
    text: Text,
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)],
    supplement: Supplement = "",
    limit: Annotated[int, Field(ge=1, le=12)] = 5,
) -> dict[str, object]:
    """Find literal phrases (case-insensitive) with context, document, page if marked, and character offsets. No fuzzy fallback."""
    _check_inputs(text, supplement, None)
    needle = re.compile(re.escape(query), re.IGNORECASE)
    hits = []
    count = 0
    for label, raw in [("main", text), ("SI", supplement)]:
        page = None
        start = 0
        for mark in re.finditer(
            r"(?im)^\[Page[ \t]+(\d{1,6})\]|^===== SUPPORTING INFORMATION \(SI\) =====|\Z", raw
        ):
            end = mark.start()
            for match in needle.finditer(raw, start, end):
                count += 1
                if len(hits) < limit:
                    hits.append(
                        {
                            "document": label,
                            "page": page,
                            "start": match.start(),
                            "end": match.end(),
                            "snippet": raw[
                                max(start, match.start() - 110) : min(end, match.end() + 110)
                            ].strip(),
                        }
                    )
            start = mark.end()
            if mark[1]:
                page = int(mark[1])
            elif mark[0]:
                label = "SI"
                page = None
    return {"query": query, "count": count, "matches": hits}


@validate_call
def compare_papers(
    papers: Annotated[list[Paper], Field(min_length=2, max_length=20)],
) -> dict[str, object]:
    """Compare 2–20 named papers by methods, settings, audit flags, and cross-protocol comparability warnings."""
    fields = (
        "software",
        "functionals",
        "basisSets",
        "dispersion",
        "postHfMethods",
        "forceFields",
        "mlPotentials",
        "solvationModels",
        "ensembles",
        "enhancedSampling",
    )
    values = (
        "cutoffEvValues",
        "cutoffRyValues",
        "kPointMeshes",
        "mdTimestepFsValues",
        "mdDurationNsValues",
        "temperatureKValues",
        "softwareVersions",
        "solvents",
        "densityCutoffRyValues",
        "hubbardUValues",
        "vacuumAngstromValues",
        "mdTemperatureKValues",
    )
    rows = []
    for paper in papers:
        result = analyze_paper(paper.text, paper.supplement)
        scan, audit = result["preScan"], result["audit"]
        rows.append(
            {
                "title": paper.title,
                "auditScore": audit["overallScore"],
                "flags": [c["id"] for c in audit["checks"] if c["status"] in ("warn", "fail")],
                # Leave out methods that a paper only names in passing.
                **{
                    k: sorted(t["name"] for t in scan[k] if not t.get("mentionOnly"))
                    for k in fields
                },
                **{k: scan[k] for k in values},
            }
        )
    common = {k: sorted(set(rows[0][k]).intersection(*(r[k] for r in rows[1:]))) for k in fields}
    engine_cmp = _run(
        "compare",
        [{"title": p.title, "text": p.text, "supplement": p.supplement} for p in papers],
    )
    return {
        "papers": rows,
        "commonMethods": {k: v for k, v in common.items() if v},
        "differentOrMissing": [
            k for k in (*fields, *values) if any(row[k] != rows[0][k] for row in rows[1:])
        ],
        "matrix": engine_cmp["matrix"],
        "comparabilityWarnings": engine_cmp["comparabilityWarnings"],
        "markdown": engine_cmp["markdown"],
        "csv": engine_cmp["csv"],
        "latex": engine_cmp["latex"],
    }


@validate_call
def parse_artifact(
    content: ArtifactText,
    filename: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)] = "artifact.txt",
) -> dict[str, object]:
    """Parse a computational input, output log or crystal structure (POSCAR, CIF, XYZ, INCAR, pw.in, LAMMPS, GROMACS, CP2K, Gaussian, ORCA) offline."""
    return _run("parseArtifact", content, filename)


@validate_call
def verify_artifacts(
    text: Text,
    artifacts: Annotated[list[ArtifactInput], Field(min_length=1, max_length=20)],
    supplement: Supplement = "",
) -> dict[str, object]:
    """Cross-audit paper (+ SI) claims against real computational input/output/structure files."""
    _check_inputs(text, supplement, None)
    return _run("verifyArtifacts", text, [a.model_dump() for a in artifacts], supplement)


@validate_call
def draft_peer_review(
    text: Text,
    supplement: Supplement = "",
    skills: Skills = None,
    language: ReviewLang = "bilingual",
    venue: ReviewVenue = "general",
    artifacts: Annotated[list[ArtifactInput], Field(max_length=20)] | None = None,
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)] = "Manuscript",
) -> dict[str, object]:
    """Generate structured Major/Minor peer-review comments with verbatim citations and a venue-specific checklist."""
    _check_inputs(text, supplement, skills)
    return _run(
        "peerReview",
        text,
        supplement,
        skills or [],
        language,
        venue,
        [a.model_dump() for a in (artifacts or [])],
        title,
    )


@validate_call
def generate_input(
    text: Text,
    target: Target,
    structure_content: Annotated[str, Field(max_length=MAX_ARTIFACT_CHARS)] = "",
    structure_filename: Annotated[str, Field(max_length=180)] = "structure.xyz",
) -> dict[str, object]:
    """Draft an editable input template (vasp, qe, lammps, gromacs, cp2k, gaussian, orca). Optional POSCAR/CIF/XYZ structure populates coordinates and cell-derived k-mesh."""
    return _run("deck", text, target, structure_content, structure_filename)


@validate_call
def convert_energy(value: Number, unit: Unit) -> dict[str, object]:
    """Convert energy between nine units. Wavelength (nm) requires positive energy, otherwise output nm is null."""
    if unit == "nm" and value < 1e-12:
        raise ValueError("Wavelength must be positive and at least 1e-12 nm.")
    return _run("convertEnergy", value, unit)


@validate_call
def eyring_rate(barrier_kj_mol: Number, temperature_k: Positive = 298.15) -> dict[str, object]:
    """First-order Eyring rate (1/s) and half-life (s), transmission coefficient 1. Use a Gibbs activation barrier in kJ/mol."""
    if not 0 <= barrier_kj_mol <= 700 * 0.008314462618 * temperature_k:
        raise ValueError("Expected a nonnegative activation barrier within the numerical range.")
    return _run("computeEyringRate", barrier_kj_mol, temperature_k)


@validate_call
def population_ratio(delta_ev: Number, temperature_k: Positive = 298.15) -> dict[str, object]:
    """Two-state Boltzmann populations with equal degeneracy, delta_ev = E2 − E1 in eV."""
    if abs(delta_ev) > 700 * 8.617333262e-5 * temperature_k:
        raise ValueError("The energy ratio exceeds the numerical range.")
    return _run("computeBoltzmannRatio", delta_ev, temperature_k)


@validate_call
def md_sanity(
    box_length_a: Positive,
    cutoff_a: Positive,
    timestep_fs: Positive,
    steps: Annotated[int, Field(ge=1, le=10**14)],
    has_constraints: bool = False,
) -> dict[str, object]:
    """Check cubic/orthorhombic minimum image and step duration. Supply the shortest box side and real-space cutoff in angstroms."""
    return _run(
        "checkMdPbcSanity",
        {
            "boxLengthA": box_length_a,
            "cutoffA": cutoff_a,
            "timestepFs": timestep_fs,
            "steps": steps,
            "hasConstraints": has_constraints,
        },
    )


@validate_call
def suggest_kpoints(
    a: Positive, b: Positive, c: Positive, spacing: Positive = 0.04
) -> dict[str, object]:
    """Estimate an orthorhombic k mesh for lengths in angstroms and target spacing in inverse angstroms, including 2π. Convergence must be tested separately."""
    if math.prod(math.ceil(math.tau / (v * spacing)) for v in (a, b, c)) > 2**53 - 1:
        raise ValueError("Requested grid exceeds exact integer range.")
    return _run("suggestKPointMesh", a, b, c, spacing)
