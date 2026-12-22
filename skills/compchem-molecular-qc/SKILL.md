---
name: compchem-molecular-qc
description: Audit molecular electronic-structure papers for conformers, charge, multiplicity, composite methods, solvation and thermochemistry. 用于分子量子化学、后 HF 与热化学论文精读。
---

# Molecular quantum chemistry · 分子量子化学

Build a ledger by species and conformer. Track protonation, net charge, spin multiplicity, optimization, frequency and single-point levels separately. Preserve the basis and effective core potential per element. If open-shell states compete, check how the authors tested their assignments.

- For a conformer ensemble, identify the search and deduplication rules, energy window, degeneracies and weighting temperature. Flag a comparison between a single minimum and an ensemble average.
- Trace any composite free energy back to its electronic energy and corrections. Determine whether the reported thermal correction already includes zero-point energy. Check temperature and gas or solution standard states before combining terms.
- For association, identify separated fragments, their geometries, solvent treatment and any counterpoise correction. Distinguish interaction at fixed geometry from energy including relaxation.

Return a short species-by-stage table, a trace of the key energy difference and the one missing detail most likely to alter its interpretation.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-molecular-qc"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
