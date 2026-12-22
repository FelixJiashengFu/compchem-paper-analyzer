"""Build from the checkout after pnpm build:engine, or from a self-contained sdist."""

from pathlib import Path

from hatchling.builders.hooks.plugin.interface import BuildHookInterface


class CheckEngine(BuildHookInterface):
    def initialize(self, version, build_data):
        if not (Path(self.root) / "python/compchem_paper_analyzer/engine.js").is_file():
            raise RuntimeError(
                "Missing engine.js. In a Git checkout run pnpm install --frozen-lockfile and pnpm build:engine first."
            )
