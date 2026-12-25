"""Protocol-level smoke test. Also run this against the unpacked MCPB entry point."""

import asyncio
import os
import sys
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from pydantic import AnyUrl


def test_stdio(tmp_path):
    asyncio.run(exercise(tmp_path))


async def exercise(tmp_path: Path):
    main = "Periodic DFT used VASP 6.3 and a plane-wave cutoff of 500 eV."
    si = "[Page 4]\nA 3x3x1 k-point mesh was used."
    folder = tmp_path / "papers"
    folder.mkdir()
    (folder / "main.txt").write_text(main, encoding="utf-8")
    (folder / "si.md").write_text(si, encoding="utf-8")
    (folder / "INCAR").write_text("ENCUT = 400\nGGA = PE\n", encoding="utf-8")
    (tmp_path / "outside.txt").write_text("private", encoding="utf-8")
    calls = {
        "list_skills": {},
        "review_methods": {"text": main, "supplement": si},
        "analyze_paper": {"text": main, "skills": ["compchem-periodic-dft"]},
        "find_evidence": {"text": main, "query": "VASP"},
        "compare_papers": {"papers": [{"title": "A", "text": main}, {"title": "B", "text": si}]},
        "generate_input": {"text": main, "target": "vasp"},
        "parse_artifact": {"content": "ENCUT = 500\n", "filename": "INCAR"},
        "verify_artifacts": {
            "text": main,
            "artifacts": [{"filename": "INCAR", "content": "ENCUT = 400\n"}],
        },
        "draft_peer_review": {"text": main, "supplement": si, "venue": "nature"},
        "verify_numbers": {
            "text": main,
            "claims": [{"metric": "cutoff", "value": "500", "unit": "eV"}],
        },
        "convert_energy": {"value": 1, "unit": "ev"},
        "eyring_rate": {"barrier_kj_mol": 75},
        "population_ratio": {"delta_ev": 0},
        "md_sanity": {"box_length_a": 20, "cutoff_a": 12, "timestep_fs": 2, "steps": 50},
        "suggest_kpoints": {"a": 10, "b": 10, "c": 20},
        "analyze_file": {"path": "main.txt", "supplement_path": "si.md"},
        "verify_artifact_files": {
            "paper_path": "main.txt",
            "artifact_paths": ["INCAR"],
            "supplement_path": "si.md",
        },
    }
    entry = os.getenv("COMPCHEM_TEST_ENTRY")
    server = StdioServerParameters(
        command=os.getenv("COMPCHEM_TEST_PYTHON", sys.executable),
        args=[entry] if entry else ["-m", "compchem_paper_analyzer.mcp_server"],
        env={
            "COMPCHEM_PAPER_ROOT": str(folder),
            "PYTHONUTF8": "1",
            "PYTHONPATH": os.getenv("PYTHONPATH", "") if not entry else "",
        },
    )
    async with stdio_client(server) as (reader, writer), ClientSession(reader, writer) as session:
        await session.initialize()
        tools = (await session.list_tools()).tools
        assert set(calls) == {t.name for t in tools}
        assert all(t.annotations.readOnlyHint for t in tools)
        # Exercise a cold launch. Each reply must reflect only its own input.
        cutoffs = [510, 520, 530, 540]
        concurrent = await asyncio.gather(
            *(
                session.call_tool(
                    "analyze_paper", {"text": f"VASP 6.3 PBE plane-wave cutoff {n} eV"}
                )
                for n in cutoffs
            )
        )
        assert [r.structuredContent["preScan"]["cutoffEvValues"][0] for r in concurrent] == cutoffs
        data = {}
        for name, args in calls.items():
            response = await session.call_tool(name, args)
            assert not response.isError, (name, response.content)
            data[name] = response.structuredContent
            assert data[name]
        assert len(data["list_skills"]["skills"]) == 10
        assert data["verify_numbers"]["verifiedCount"] == 1
        assert data["analyze_file"]["preScan"]["kPointMeshes"] == ["3×3×1"]
        assert data["verify_artifact_files"]["summary"]["mismatched"] == 1
        assert data["md_sanity"]["minimumImageOk"] is False
        assert (await session.call_tool("analyze_file", {"path": "../outside.txt"})).isError
        assert (await session.call_tool("verify_artifact_files", {"paper_path": "main.txt", "artifact_paths": ["../outside.txt"]})).isError
        assert (await session.call_tool("convert_energy", {"value": 0, "unit": "nm"})).isError
        assert len((await session.list_prompts()).prompts) == 3
        assert (
            "trajectory"
            in (await session.get_prompt("peer_review", {"skill_id": "compchem-md"}))
            .messages[0]
            .content.text
        )
        assert (await session.list_resources()).resources
        for name in ["catalog", "compchem-md"]:
            res = await session.read_resource(AnyUrl("compchem://skills/" + name))
            assert "compchem-md" in res.contents[0].text


def test_disabled_by_default(monkeypatch, tmp_path):
    import pytest
    from compchem_paper_analyzer.mcp_server import analyze_file

    monkeypatch.delenv("COMPCHEM_PAPER_ROOT", raising=False)
    with pytest.raises(ValueError, match="disabled"):
        analyze_file(str(tmp_path / "main.txt"))
