"""Offline scientific reading tools for computational chemistry papers."""

from .api import (
    Claim,
    Paper,
    analyze_paper,
    compare_papers,
    convert_energy,
    eyring_rate,
    find_evidence,
    generate_input,
    list_skills,
    md_sanity,
    population_ratio,
    review_methods,
    skill_text,
    suggest_kpoints,
    verify_numbers,
)
from .documents import read_document

__all__ = [
    "Claim",
    "Paper",
    "analyze_paper",
    "compare_papers",
    "convert_energy",
    "eyring_rate",
    "find_evidence",
    "generate_input",
    "list_skills",
    "md_sanity",
    "population_ratio",
    "read_document",
    "review_methods",
    "skill_text",
    "suggest_kpoints",
    "verify_numbers",
]
__version__ = "2.3.0"
