import asyncio
import json
import subprocess
import sys

import compchem_paper_analyzer as cc


def test_sync_api_in_running_notebook_loop():
    async def in_notebook():
        assert cc.convert_energy(1, "ev")["mev"] == 1000

    asyncio.run(in_notebook())


import pytest

TEXT = """[Page 2]
Computational Methods
Periodic DFT with VASP 6.3 used PAW and PBE-D3(BJ).
A plane-wave cutoff of 520 eV was used. Adsorption energy was −0.34 eV."""
SI = "[Page 7]\nA 4x4x1 k-point mesh and an electronic convergence threshold of 1e-6 eV were used."


def test_shared_engine_and_skill_files():
    catalog = cc.list_skills()["skills"]
    assert len(catalog) == 10
    for item in catalog:
        assert "name: " + item["id"] in cc.skill_text(item["id"])
    report = cc.analyze_paper(TEXT, SI)
    assert report["preScan"]["kPointMeshes"] == ["4×4×1"]
    assert report["preScan"]["cutoffEvValues"] == [520]
    assert len(report["audit"]["dimensions"]) == 6
    assert report["hasSupplement"]
    assert any(
        "SI" in (c["source"] or "") and "7" in c["source"] for c in report["reviews"][0]["checks"]
    )
    assert cc.review_methods("Title only")["reviews"] == []
    result = cc.review_methods("Title only", ["compchem-md"])
    assert len(result["reviews"][0]["checks"]) == 5
    assert not any(c["evidence"] for c in result["reviews"][0]["checks"])


def test_settings_name_their_source():
    settings = {s["key"]: s for s in cc.analyze_paper(TEXT, SI)["settings"]}
    assert settings["cutoffEvValues"]["values"] == ["520 eV"]
    assert settings["cutoffEvValues"]["evidence"] == {
        "quote": "A plane-wave cutoff of 520 eV was used.",
        "source": "Main · p. 2 · Methods",
    }
    assert settings["kPointMeshes"]["evidence"]["source"] == "SI · p. 7"


def test_evidence_and_grounding():
    assert cc.find_evidence("   PBE", "pbe")["matches"][0]["start"] == 3
    result = cc.find_evidence(TEXT, "4x4x1", SI)
    hit = result["matches"][0]
    assert hit["document"] == "SI" and hit["page"] == 7
    assert SI[hit["start"] : hit["end"]] == "4x4x1"
    assert cc.find_evidence(TEXT, ".*")["count"] == 0
    vals = [("-0.34", "eV"), ("0.34", "eV"), ("-0.34", "meV"), ("1e-7", "eV"), ("520", "eV")]
    got = cc.verify_numbers(
        TEXT + "\n" + SI, [{"metric": "energy", "value": v, "unit": u} for v, u in vals]
    )
    assert [x["verified"] for x in got["items"]] == [True, False, False, False, True]


def test_comparison():
    result = cc.compare_papers(
        [
            {"title": "a", "text": TEXT, "supplement": SI},
            {"title": "b", "text": TEXT.replace("520", "650")},
        ]
    )
    assert result["commonMethods"]["software"] == ["VASP"]
    assert {"cutoffEvValues", "kPointMeshes"} <= set(result["differentOrMissing"])
    assert any(w["category"] == "Cutoff" for w in result["comparabilityWarnings"])


@pytest.mark.parametrize("target", ["vasp", "qe", "lammps", "gromacs", "cp2k", "gaussian", "orca"])
def test_decks(target):
    output = cc.generate_input(TEXT, target)
    assert output["target"] == target
    assert output["detected"]["cutoffEvValues"] == [520]
    assert output["notes"] and output["content"]


def test_artifacts_and_peer_review():
    parsed = cc.parse_artifact("ENCUT = 400\nGGA = PE\n", "INCAR")
    assert parsed["format"] == "vasp-incar" and parsed["cutoffEv"] == 400
    diff = cc.verify_artifacts(TEXT, [{"filename": "INCAR", "content": "ENCUT = 400\nGGA = PE\n"}], SI)
    assert diff["summary"]["mismatched"] >= 1
    review = cc.draft_peer_review(TEXT, SI, language="bilingual", venue="nature", artifacts=[{"filename": "INCAR", "content": "ENCUT = 400\n"}])
    assert review["venue"] == "nature" and "Major Comments" in review["markdown"]
    poscar = "Slab\n1.0\n8.0 0 0\n0 8.0 0\n0 0 16.0\nCu\n1\nDirect\n0 0 0\n"
    deck = cc.generate_input("Periodic DFT with VASP PBE.", "vasp", poscar, "POSCAR")
    assert "20 20 10" in deck["content"]


def test_scientific_tools():
    assert cc.convert_energy(1, "ev")["kj_mol"] == pytest.approx(96.48533)
    assert cc.convert_energy(-1, "ev")["nm"] is None
    assert cc.population_ratio(0)["p1Fraction"] == 0.5
    assert 0.1 < cc.eyring_rate(75)["ratePerSec"] < 2
    assert cc.suggest_kpoints(10, 10, 30)["mesh"] == [16, 16, 6]
    md = cc.md_sanity(24, 12, 2, 500000)
    assert not md["minimumImageOk"] and md["totalTimeNs"] == 1


@pytest.mark.parametrize(
    "fn,args",
    [
        (cc.convert_energy, (0, "nm")),
        (cc.convert_energy, (float("inf"), "ev")),
        (cc.suggest_kpoints, (1, -1, 1)),
        (cc.analyze_paper, ("   ",)),
        (cc.analyze_paper, ("a" * 200000, "b" * 100001)),
        (cc.review_methods, ("test", ["compchem-unknown"])),
        (cc.skill_text, ("../other",)),
        (cc.md_sanity, (1, 2, 3, -10)),
        (cc.compare_papers, ([],)),
        (cc.generate_input, ("test", "unknown")),
    ],
    ids=[
        "wavelength",
        "nonfinite",
        "cell",
        "blank",
        "length",
        "id",
        "traversal",
        "steps",
        "papers",
        "target",
    ],
)
def test_invalid(fn, args):
    with pytest.raises(ValueError):
        fn(*args)


def test_cli(tmp_path):
    paper = tmp_path / "paper.txt"
    paper.write_text(TEXT, encoding="utf-8")
    out = tmp_path / "report.md"
    argv = [sys.executable, "-m", "compchem_paper_analyzer"]
    subprocess.run([*argv, "analyze", paper, "--format", "md", "-o", out], check=True)
    report = out.read_text(encoding="utf-8")
    assert "520" in report and "Periodic DFT" in report
    assert subprocess.run([*argv, "analyze", paper, "-o", out], check=False).returncode != 0
    assert out.read_text(encoding="utf-8") == report
    got = subprocess.check_output([*argv, "review", "-"], input=TEXT.encode())
    assert json.loads(got)["reviews"][0]["id"] == "compchem-periodic-dft"

    incar = tmp_path / "INCAR"
    incar.write_text("ENCUT = 400\nGGA = PE\n", encoding="utf-8")
    art_out = subprocess.check_output([*argv, "check-artifacts", str(paper), str(incar), "--format", "md"])
    assert "❌ 不一致" in art_out.decode("utf-8")
    pr_out = subprocess.check_output([*argv, "peer-review", str(paper), "--venue", "acs"])
    assert "ACS" in pr_out.decode("utf-8")
    paper2 = tmp_path / "paper2.txt"
    paper2.write_text(TEXT.replace("520", "650"), encoding="utf-8")
    batch_out = subprocess.check_output([*argv, "batch", str(paper), str(paper2), "--format", "latex"])
    assert "\\toprule" in batch_out.decode("utf-8")
