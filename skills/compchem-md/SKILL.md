---
name: compchem-md
description: Audit molecular dynamics reports for force fields, equilibration, independent sampling and trajectory uncertainty. 用于经典或从头算分子动力学论文的复现性审读。
---

# Molecular dynamics · 分子动力学

Reconstruct a timeline for each independent trajectory. Separate minimization, heating, equilibration and production. Record ensemble, temperature, pressure, restraints, thermostat and barostat coupling, integration step, step count and output stride at each stage.

- Track the interaction model, solvent, electrostatics, box geometry and any constrained bonds. For ab initio dynamics record the electronic settings and convergence treatment.
- Where both are reported, multiply integration step by step count after converting units. Compare with the reported duration per run. Keep discarded transients, total aggregate sampling and saved frame spacing distinct.
- Connect each observable to a specific estimator, fitting interval and uncertainty method. Check how correlation, periodic wrapping and finite-size effects affect that observable. Distinguish independent starts from restarts of one trajectory.

Present the timeline with sources. For conflicting durations, first test whether one refers to production and the other to total time. Report unresolved differences without guessing which value is correct.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-md"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
