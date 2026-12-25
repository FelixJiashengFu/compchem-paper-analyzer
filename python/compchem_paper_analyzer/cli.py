"""Command line for the same local functions as MCP."""

import argparse
import json
import re
import sys
from pathlib import Path

from . import __version__, api
from .documents import MAX_CHARS, read_artifact_document, read_document


def _read(path: str) -> str:
    if path != "-":
        return read_document(path)
    return sys.stdin.read(MAX_CHARS + 1)


def _quote(text: str) -> str:
    return re.sub(r"([\\<>*_\[\]#!|~\x60])", r"\\\1", " ".join(text.split()))


def markdown(report: dict) -> str:
    audit = report["audit"]
    lines = [
        "# 计算化学论文审读",
        "",
        report["notice"],
        "",
        audit["summary"],
        "",
        "## 识别到的方法与设置",
        "",
    ]
    for item in report["settings"]:
        lines.append(f"- **{item['label']}**  " + "、".join(item["values"]))
        if item.get("evidence"):
            lines.append(f"  > {item['evidence']['source']} — {_quote(item['evidence']['quote'])}")
    lines.extend(["", "## 需要复核的审计项", ""])
    for item in audit["checks"]:
        if item["status"] in {"warn", "fail"}:
            lines.append(f"- **{item['title']}**  {_quote(item['detail'])}")
            if item.get("recommendation"):
                lines.append("  " + _quote(item["recommendation"]))
            if item.get("evidence"):
                source = item.get("evidenceSource", "Main")
                lines.append(f"  > {source} — {_quote(item['evidence'])}")
    if not report["reviews"]:
        lines.extend(["", "未自动识别专项。可通过 --skill 指定审读方向。"])
    for review in report["reviews"]:
        lines.extend(["", "## " + review["title"] + " / " + review["titleEn"], ""])
        for check in review["checks"]:
            lines.extend(
                [f"### {check['label']}", "", check["question"], "", check["questionEn"], ""]
            )
            if check["evidence"]:
                lines.extend([f"> {check['source']} — {_quote(check['evidence'])}", ""])
            else:
                lines.extend(["- [ ] 未检出相关片段，请核对原文或补充材料。", ""])
    return "\n".join(lines).strip()


def _expand_batch_paths(raw_paths: list[str]) -> list[Path]:
    files: list[Path] = []
    for raw in raw_paths:
        p = Path(raw)
        if p.is_dir():
            for child in sorted(p.iterdir()):
                if child.is_file() and child.suffix.lower() in {".pdf", ".docx", ".md", ".txt"}:
                    files.append(child)
        else:
            files.append(p)
    return files


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="compchem-paper", description="Offline computational chemistry paper review"
    )
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(dest="action", required=True)
    skills = commands.add_parser("skills", help="List IDs or print one portable SKILL.md")
    skills.add_argument("id", nargs="?")
    commands.add_parser("mcp", help="Start MCP over stdio")

    compare = commands.add_parser("compare", help="Compare two to twenty documents")
    compare.add_argument("papers", nargs="+")
    compare.add_argument("--format", choices=("json", "md", "csv", "latex"), default="json")

    batch = commands.add_parser("batch", help="Batch-analyze and compare papers or folders")
    batch.add_argument("paths", nargs="+", help="2-20 files or directories of .pdf/.docx/.md/.txt")
    batch.add_argument("--format", choices=("md", "csv", "latex", "json"), default="md")

    check_art = commands.add_parser(
        "check-artifacts", help="Cross-check paper claims against real computational input/output/structure files"
    )
    check_art.add_argument("paper", help="PDF, DOCX, MD, TXT, or - for UTF-8 stdin")
    check_art.add_argument("artifacts", nargs="+", help="Computational files (INCAR, POSCAR, CIF, XYZ, pw.in, .mdp, .inp, .log, .out)")
    check_art.add_argument("--si", help="Optional supporting document")
    check_art.add_argument("--format", choices=("json", "md"), default="json")

    pr = commands.add_parser(
        "peer-review", help="Generate bilingual Major/Minor peer-review comments and a journal checklist"
    )
    pr.add_argument("paper", help="PDF, DOCX, MD, TXT, or - for UTF-8 stdin")
    pr.add_argument("--si", help="Optional supporting document")
    pr.add_argument("--artifact", action="append", dest="artifacts", help="Optional computational file (repeatable)")
    pr.add_argument("--skill", action="append", help="Repeat to specify review IDs")
    pr.add_argument("--lang", choices=("zh", "en", "bilingual"), default="bilingual")
    pr.add_argument("--venue", choices=("general", "nature", "acs", "rsc", "jcp"), default="general")
    pr.add_argument("--format", choices=("md", "json"), default="md")

    for name, help_text in [
        ("analyze", "Audit a document and review its methods"),
        ("review", "Find method-specific evidence and questions"),
        ("evidence", "Locate a literal phrase with page context"),
        ("verify", "Verify numerical claims from a JSON array file"),
        ("deck", "Draft an editable input skeleton"),
    ]:
        cmd = commands.add_parser(name, help=help_text)
        cmd.add_argument("paper", help="PDF, DOCX, MD, TXT, or - for UTF-8 stdin")
        if name in ("analyze", "review", "evidence"):
            cmd.add_argument("--si", help="Optional supporting document")
        if name in ("analyze", "review"):
            cmd.add_argument("--skill", action="append", help="Repeat to specify review IDs")
        if name == "analyze":
            cmd.add_argument("--format", choices=("json", "md"), default="json")
        if name == "evidence":
            cmd.add_argument("query")
        if name == "verify":
            cmd.add_argument("claims")
        if name == "deck":
            cmd.add_argument(
                "target",
                choices=("vasp", "qe", "lammps", "gromacs", "cp2k", "gaussian", "orca"),
            )
            cmd.add_argument("--structure", help="Optional POSCAR/CIF/XYZ structure file")

    for name, cmd in commands.choices.items():
        if name != "mcp":
            cmd.add_argument(
                "-o", "--output", type=Path, help="Create a UTF-8 file, never overwrite"
            )
    return parser


def _format_compare(result: dict, fmt: str) -> str | dict:
    if fmt == "json":
        return result
    if fmt == "md":
        return result["markdown"]
    if fmt == "csv":
        return result["csv"]
    return result["latex"]


def _dispatch(args) -> str | dict:
    if args.action == "skills":
        return api.skill_text(args.id) if args.id else api.list_skills()
    if args.action == "compare":
        if not 2 <= len(args.papers) <= 20:
            raise ValueError("Supply 2–20 documents.")
        res = api.compare_papers(
            [api.Paper(title=Path(p).name, text=_read(p)) for p in args.papers]
        )
        return _format_compare(res, args.format)
    if args.action == "batch":
        files = _expand_batch_paths(args.paths)
        if not 2 <= len(files) <= 20:
            raise ValueError("Batch mode requires 2–20 documents.")
        res = api.compare_papers(
            [api.Paper(title=p.name, text=read_document(p)) for p in files]
        )
        return _format_compare(res, args.format)
    text = _read(args.paper)
    si = read_document(args.si) if getattr(args, "si", None) else ""
    if args.action == "check-artifacts":
        loaded = [
            api.ArtifactInput(filename=Path(p).name, content=read_artifact_document(p))
            for p in args.artifacts
        ]
        res = api.verify_artifacts(text, loaded, si)
        return res["markdown"] if args.format == "md" else res
    if args.action == "peer-review":
        loaded = [
            api.ArtifactInput(filename=Path(p).name, content=read_artifact_document(p))
            for p in (args.artifacts or [])
        ]
        res = api.draft_peer_review(
            text,
            si,
            args.skill,
            args.lang,
            args.venue,
            loaded or None,
            Path(args.paper).name if args.paper != "-" else "Manuscript",
        )
        return res["markdown"] if args.format == "md" else res
    if args.action == "analyze":
        report = api.analyze_paper(text, si, args.skill)
        return markdown(report) if args.format == "md" else report
    if args.action == "review":
        return api.review_methods(text, args.skill, si)
    if args.action == "evidence":
        return api.find_evidence(text, args.query, si)
    if args.action == "verify":
        with open(args.claims, encoding="utf-8-sig") as file:
            raw = file.read(65537)
        if len(raw) > 65536:
            raise ValueError("Claims JSON exceeds 65536 characters.")
        return api.verify_numbers(text, json.loads(raw))
    structure_text = read_artifact_document(args.structure) if args.structure else ""
    structure_name = Path(args.structure).name if args.structure else "structure.xyz"
    return api.generate_input(text, args.target, structure_text, structure_name)


def main() -> int:
    args = _parser().parse_args()
    if args.action == "mcp":
        from .mcp_server import main as serve

        serve()
        return 0
    try:
        for stream in (sys.stdin, sys.stdout, sys.stderr):
            if hasattr(stream, "reconfigure"):
                stream.reconfigure(encoding="utf-8")
        result = _dispatch(args)
        output = (
            result
            if isinstance(result, str)
            else json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False)
        )
        if args.output:
            with args.output.open("x", encoding="utf-8") as file:
                print(output, file=file)
        else:
            print(output)
        return 0
    except (ValueError, OSError) as exc:
        print(f"compchem-paper: {exc}", file=sys.stderr)
        return 2
