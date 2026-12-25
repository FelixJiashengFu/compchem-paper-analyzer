"""Score the extractor against settings annotated by hand in open-access papers.

    python benchmark/run.py [--cache DIR]

Papers are downloaded from Europe PMC into the cache folder. The repository holds only
PMCIDs and expected values, no article text. Requires the installed Python package.
"""

import argparse
import json
import re
import sys
import time
import urllib.error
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
    last_exc: Exception | None = None
    xml_bytes: bytes | None = None
    for attempt in range(4):
        try:
            request = urllib.request.Request(
                URL.format(pmcid), headers={"User-Agent": "text-extraction-benchmark/1.0"}
            )
            with urllib.request.urlopen(request, timeout=30) as response:
                xml_bytes = response.read()
            break
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_exc = exc
            time.sleep(1.5 * (attempt + 1))
    if xml_bytes is None:
        raise RuntimeError(f"Failed to download {pmcid} from Europe PMC: {last_exc}") from last_exc
    root = ET.fromstring(xml_bytes)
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


def _rate(num: int, den: int) -> str:
    return f"{num / den:.1%}" if den else "n/a"


def _f1(prec: float, rec: float) -> str:
    return f"{2 * prec * rec / (prec + rec):.1%}" if (prec + rec) else "n/a"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cache", type=Path, default=HERE / ".cache")
    cache = parser.parse_args().cache
    cache.mkdir(parents=True, exist_ok=True)
    papers = json.loads((HERE / "papers.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(3) as pool:
        texts = dict(zip(papers, pool.map(lambda p: article(p, cache), papers)))

    totals: Counter = Counter()
    field_totals: Counter = Counter()
    consistency_counts: Counter = Counter()
    consistency_hits: list[str] = []

    for pmcid, paper in papers.items():
        result = analyze_paper(texts[pmcid])
        scan = result["preScan"]
        for key, expected in paper["expected"].items():
            found = _found(scan, key)
            missed = [e for e in expected if not any(_same(f, e) for f in found)]
            extra = [f for f in found if not any(_same(f, e) for e in expected)]
            ok = len(expected) - len(missed)
            for name in (paper["set"], "all"):
                totals[name, "correct"] += ok
                totals[name, "missed"] += len(missed)
                totals[name, "extra"] += len(extra)
            field_totals[key, "correct"] += ok
            field_totals[key, "missed"] += len(missed)
            field_totals[key, "extra"] += len(extra)
            if missed or extra:
                print(f"[{paper['set']}] {pmcid} {key}: missed {missed}, extra {extra}")

        for chk in result.get("audit", {}).get("checks", []):
            cid = chk.get("id", "")
            if cid.startswith("consistency-"):
                status = chk.get("status", "unknown")
                consistency_counts[status] += 1
                if status != "pass":
                    consistency_hits.append(f"{pmcid} ({paper['set']}): {cid} [{status}] — {chk.get('detail', '')}")

    print("\n=== Set Summary ===")
    for name in ("A", "B", "C", "all"):
        ok, extra, missed = (totals[name, k] for k in ("correct", "extra", "missed"))
        if ok + extra + missed == 0:
            continue
        p = ok / (ok + extra) if (ok + extra) else 0.0
        r = ok / (ok + missed) if (ok + missed) else 0.0
        print(
            f"set {name}: precision {_rate(ok, ok + extra)}, recall {_rate(ok, ok + missed)}, "
            f"F1 {_f1(p, r)} ({ok} correct, {extra} extra, {missed} missed)"
        )

    print("\n=== Per-Field Summary ===")
    fields = sorted({k for k, _ in field_totals})
    for key in fields:
        ok, extra, missed = (field_totals[key, s] for s in ("correct", "extra", "missed"))
        print(f"  {key:26s}: prec {_rate(ok, ok + extra):>6s}, rec {_rate(ok, ok + missed):>6s} ({ok} ok, {extra} extra, {missed} missed)")

    print("\n=== Consistency Checks Summary ===")
    print(dict(consistency_counts))
    for hit in consistency_hits:
        print(f"  {hit}")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())
