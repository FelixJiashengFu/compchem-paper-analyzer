"""Offline scientific reading tools for computational chemistry papers."""

from .api import (
    ArtifactInput,
    Claim,
    Paper,
    analyze_paper,
    compare_papers,
    convert_energy,
    draft_peer_review,
    eyring_rate,
    find_evidence,
    generate_input,
    list_skills,
    md_sanity,
    parse_artifact,
    population_ratio,
    review_methods,
    skill_text,
    suggest_kpoints,
    verify_artifacts,
    verify_numbers,
)
from .documents import read_artifact_document, read_document

__all__ = [
    "ArtifactInput",
    "Claim",
    "Paper",
    "analyze_paper",
    "compare_papers",
    "convert_energy",
    "draft_peer_review",
    "eyring_rate",
    "find_evidence",
    "generate_input",
    "list_skills",
    "md_sanity",
    "parse_artifact",
    "population_ratio",
    "read_artifact_document",
    "read_document",
    "review_methods",
    "skill_text",
    "suggest_kpoints",
    "verify_artifacts",
    "verify_numbers",
]
__version__ = "2.4.0"
