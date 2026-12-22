---
name: compchem-free-energy
description: Inspect enhanced sampling and free energy reports involving umbrella sampling, metadynamics, thermodynamic integration or alchemical calculations. 用于增强采样、平均力势与自由能计算论文审读。
---

# Enhanced sampling · 增强采样与自由能

Start by naming the initial state, final state, direction, units and zero of the reported profile or difference. Identify which degrees of freedom were restrained or biased.

- For umbrella sampling pair each window center with its force constant, sampling time, equilibration removal and adjacent histogram overlap. Check which estimator reconstructs the profile.
- For metadynamics trace the collective variables, widths, hill height, deposition interval, bias factor where applicable and the reconstruction or reweighting procedure.
- For an alchemical calculation track the λ schedule, transformed terms, end-state handling, estimator, neighboring-state overlap and cycle or restraint corrections. For integration, check the quadrature and endpoints.

Compare convergence across time blocks or independent runs. Explain which states may be poorly sampled and which part of the claim this affects. Keep a profile barrier distinct from a standard-state binding free energy unless the conversion is documented.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-free-energy"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
