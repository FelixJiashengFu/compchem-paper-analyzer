---
name: compchem-mlip
description: Evaluate machine-learned interatomic potential studies for reference data, split integrity, force metrics and deployment limits. 用于机器学习势、神经网络势训练与验证论文审读。
---

# Machine-learned potentials · 机器学习势

Separate model fitting, independent testing and deployment. Identify the exact checkpoint and compare its training scope to the system, composition, phase, temperature and observable used in the application.

- Identify the electronic reference method, geometry sources and which labels were available. Check whether energy offsets and stress conventions are consistent across sources.
- Trace the split unit to structures, families, trajectories or compositions. Look for neighboring frames, reused structures and test-guided tuning. Treat a random split as a reason to inspect dependence, never as proof of leakage.
- Keep energy per system and per atom, vector and component force errors, and MAE and RMSE separate. Check weighting across different system sizes. Avoid converting an aggregate metric if per-system denominators are missing.
- Compare static errors with trajectory stability, drift under the stated ensemble, uncertainty monitoring and physically relevant downstream tests.

Return a compact table of each claimed application, direct validation, uncovered regimes and a targeted test for the most consequential gap.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-mlip"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
