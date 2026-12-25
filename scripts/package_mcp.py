"""Build a UV MCPB and portable skills ZIP from the contents of the tested wheel."""

import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

if sys.version_info < (3, 11):
    raise SystemExit("Use Python 3.11+ to run the packaging script.")
import tomllib

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "artifacts"
PROJECT = tomllib.loads((ROOT / "pyproject.toml").read_text("utf-8"))["project"]
VERSION = PROJECT["version"]
NAME = PROJECT["name"]
if json.loads((ROOT / "package.json").read_text("utf-8"))["version"] != VERSION:
    raise ValueError("Web and Python package versions disagree")
wheel = DIST / f"compchem_paper_analyzer-{VERSION}-py3-none-any.whl"
manifest = {
    "manifest_version": "0.4",
    "name": NAME,
    "display_name": "CompChem Paper Analyzer",
    "version": VERSION,
    "description": PROJECT["description"],
    "author": PROJECT["authors"][0],
    "license": "MIT",
    "homepage": PROJECT["urls"]["Repository"],
    "server": {
        "type": "uv",
        "entry_point": "server.py",
        "mcp_config": {
            "command": "uv",
            "args": ["run", "--project", "${__dirname}", "${__dirname}/server.py"],
        },
    },
    "tools_generated": True,
    "prompts_generated": True,
}
uv_project = (
    f'[project]\nname = "{NAME}"\nversion = "{VERSION}"\n'
    f'requires-python = "{PROJECT["requires-python"]}"\n'
    f"dependencies = {json.dumps(PROJECT['dependencies'], indent=2)}\n"
    "\n[tool.uv]\npackage = false\n"
)
entry = "from compchem_paper_analyzer.mcp_server import main\n\nif __name__ == '__main__':\n    main()\n"
with (
    ZipFile(wheel) as built,
    ZipFile(DIST / f"{NAME}-{VERSION}.mcpb", "w", ZIP_DEFLATED) as bundle,
    ZipFile(DIST / f"compchem-skills-{VERSION}.zip", "w", ZIP_DEFLATED) as skills,
):
    bundle.writestr("manifest.json", json.dumps(manifest, indent=2))
    bundle.writestr("pyproject.toml", uv_project)
    bundle.writestr("server.py", entry)
    bundle.write(ROOT / "README.pypi.md", "README.md")
    for path in built.namelist():
        if not path.startswith("compchem_paper_analyzer/"):
            continue
        if not path.endswith((".py", "/SKILL.md", "/engine.js")):
            raise ValueError(f"Unexpected file in wheel: {path}")
        bundle.writestr(path, built.read(path))
        if path.endswith("/SKILL.md"):
            skills.writestr(path.split("/skills/", 1)[1], built.read(path))
    if len(skills.namelist()) != 10 or "compchem_paper_analyzer/engine.js" not in bundle.namelist():
        raise ValueError("Missing analysis engine or skill guides")
    print(bundle.filename, skills.filename, sep="\n")
