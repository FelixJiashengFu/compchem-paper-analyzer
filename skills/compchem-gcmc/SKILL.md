---
name: compchem-gcmc
description: Review adsorption and grand canonical Monte Carlo papers for host models, fugacity, move statistics and uptake normalization. 用于吸附等温线与巨正则蒙特卡罗论文审读。
---

# Adsorption and GCMC · 吸附与 GCMC

Match each isotherm to the activated host structure, guest or mixture, temperature, gas composition and reservoir definition. Track defect treatment, solvent removal, flexibility and supercell replication.

- Identify host and guest parameters separately, including partial charges, mixing rules, long-range interactions and cutoffs. Keep any supplementary electronic-structure or dynamics calculations separate from the Monte Carlo settings.
- Check how gas pressures were converted to fugacities or chemical potentials. Preserve the equation of state or stated ideal-gas assumption and the definition of mixture composition.
- Record trial-move types, attempts per cycle, equilibration and production lengths, acceptance and uncertainty estimates. A count of cycles needs its local definition to recover attempted moves.
- Distinguish absolute and excess uptake, dry-host mass and bulk-volume bases. If a conversion needs pore volume, density or gas reference conditions, report missing inputs explicitly.

Return matched conditions, comparable measurements and a short explanation for any points excluded from direct comparison.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-gcmc"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
