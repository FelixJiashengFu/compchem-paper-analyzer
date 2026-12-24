"""Score the extractor against settings annotated by hand in open-access papers.

    python benchmark/run.py [--cache DIR]

Papers are downloaded from Europe PMC into the cache folder. The repository holds only
PMCIDs and expected values, no article text. Requires the installed Python package.
"""

import argparse
import json
import re
import sys
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from compchem_paper_analyzer import analyze_paper
from defusedxml import ElementTree as ET

HERE = Path(__file__).parent
URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/{}/fullTextXML"


def _text(node) -> str:
    """Text of a node, without the LaTeX copy that JATS keeps beside each formula."""

    def parts(e):
        if e.tag != "tex-math":
            yield e.text or ""
            for child in e:
                yield from parts(child)
                yield child.tail or ""

    return re.sub(r"\s+", " ", "".join(parts(node))).strip()


def _body(node, out: list[str]) -> None:
    for child in node:
        if child.tag == "title":
            out.append(_text(child))
        elif child.tag == "p":
            out.append(_text(child) + "\n")
        elif child.tag in {"sec", "body", "boxed-text"}:
            _body(child, out)


def article(pmcid: str, cache: Path) -> str:
    path = cache / f"{pmcid}.txt"
    if path.exists():
        return path.read_text(encoding="utf-8")
    request = urllib.request.Request(
        URL.format(pmcid), headers={"User-Agent": "text-extraction-benchmark/1.0"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        root = ET.fromstring(response.read())
    title = root.find(".//article-title")
    out = [_text(title) if title is not None else "", "", "Abstract"]
    abstract = root.find(".//abstract")
    if abstract is not None:
        out.append(_text(abstract) + "\n")
    _body(root.find(".//body"), out)
    out.append("References")
    out += [f"[{i}] {_text(r)}" for i, r in enumerate(root.iter("ref"), 1)]
    path.write_text("\n".join(out), encoding="utf-8")
    return "\n".join(out)


def _found(scan: dict, key: str) -> list:
    items = [x for x in scan.get(key, []) if not (isinstance(x, dict) and x.get("mentionOnly"))]
    return [
        (x.get("name") or f"{x['method']}/{x['basis']}") if isinstance(x, dict) else x
        for x in items
    ]


def _same(a, b) -> bool:
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= 1e-3 * abs(b)
    return a == b


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cache", type=Path, default=HERE / ".cache")
    cache = parser.parse_args().cache
    cache.mkdir(parents=True, exist_ok=True)
    papers = json.loads((HERE / "papers.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(6) as pool:
        texts = dict(zip(papers, pool.map(lambda p: article(p, cache), papers)))

    totals: Counter = Counter()
    for pmcid, paper in papers.items():
        scan = analyze_paper(texts[pmcid])["preScan"]
        for key, expected in paper["expected"].items():
            found = _found(scan, key)
            missed = [e for e in expected if not any(_same(f, e) for f in found)]
            extra = [f for f in found if not any(_same(f, e) for e in expected)]
            for name in (paper["set"], "all"):
                totals[name, "correct"] += len(expected) - len(missed)
                totals[name, "missed"] += len(missed)
                totals[name, "extra"] += len(extra)
            if missed or extra:
                print(f"{pmcid} {key}: missed {missed}, extra {extra}")
    print()
    for name in ("A", "B", "all"):
        ok, extra, missed = (totals[name, k] for k in ("correct", "extra", "missed"))
        print(
            f"set {name}: precision {ok / (ok + extra):.1%}, recall {ok / (ok + missed):.1%} "
            f"({ok} correct, {extra} extra, {missed} missed)"
        )
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())
