---
name: compchem-periodic-dft
description: Review periodic DFT papers and supporting information for reproducible cells, reciprocal sampling and cutoff convergence. 用于周期性密度泛函、晶体或表面计算论文的专项审读。
---

# Periodic DFT · 周期性 DFT

Map every reported energy difference to the structures and calculation stages that enter it. Preserve each cell's composition, charge and spin, fixed layers, vacuum direction, and boundary or dipole corrections. Check normalization per cell, atom, adsorbate or surface area.

- Pair the functional, dispersion, element-specific core treatment and any Hubbard parameters with the relevant geometry or single point. Record the units and role of each cutoff. Keep the wavefunction cutoff separate from the charge-density cutoff.
- Compare k-point spacing on equivalent reciprocal axes. For a slab identify the nonperiodic direction and any mesh offsets. Keep a band-path sampling separate from the integration mesh.
- Distinguish optimizer tolerances from tests of the final observable. If a refinement series is available, quote the interaction or energy difference at the two finest settings with the same reference and units.

Report the settings per stage, then identify which comparison is most sensitive to the missing information. If parameters differ between text and SI, show both locations and check whether they refer to different calculations.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-periodic-dft"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
