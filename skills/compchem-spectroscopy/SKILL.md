---
name: compchem-spectroscopy
description: Review computed excited states, TD-DFT and electronic absorption or emission spectra for state selection, assignments and comparison to experiment. 用于激发态与电子光谱计算论文审读。
---

# Excited states · 激发态与光谱

Identify the measured quantity before comparing peaks. Keep vertical absorption at the initial geometry separate from emission at a relaxed excited-state geometry, adiabatic gaps and 0–0 transitions.

- Record the excitation method, functional, approximations, basis, spin manifolds, number of roots and solvent response. Determine whether the computed window covers the experimental region under discussion.
- Follow a state across geometries using character, transition density or natural transition orbitals where available. Root indices alone may change at a crossing. Compare intensities and assignment evidence in addition to energies.
- Separate calculated transitions from a broadened spectrum. Record the energy or wavelength axis, kernel, width convention, empirical shift and normalization. Distinguish a fitted offset from independent validation.

Return the key assignments with experimental and computed values, conditions, supporting passages and plausible ambiguities. Retain the original units alongside any conversions.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-spectroscopy"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
