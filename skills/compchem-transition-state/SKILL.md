---
name: compchem-transition-state
description: Assess computational reaction pathways, saddle points, imaginary modes, IRC or NEB evidence and barrier references. 用于过渡态、反应路径与活化势垒论文审读。
---

# Transition states · 过渡态与反应路径

For each proposed step map the reactant, product, spin state and intended bond changes. Keep the path search, stationary-point characterization and endpoint checks separate.

- For a band or string method, record endpoint preparation, image count, interpolation, refinement and force tolerance. Identify whether the highest image was refined into a saddle.
- For a first-order saddle claim, locate the frequency calculation, subspace of mobile atoms and displacement of the unstable mode. Check whether it has the intended chemical motion. A count alone does not identify the reaction.
- Trace both downhill directions by IRC or the supplied alternative. Compare optimized endpoints with the proposed minima and flag any mismatch in charge, multiplicity or geometry.
- State the barrier reference explicitly, including a pre-reactive complex versus separated species, electronic energy versus Gibbs energy, temperature, standard state and corrections.

Return one compact record per step with supporting locations, remaining ambiguity and what would resolve it. Avoid inferring kinetics from a path height alone.

Use the supplied paper and SI as evidence. If CompChem MCP is available, `review_methods(text, skills=["compchem-transition-state"])` offers candidate passages and `find_evidence(text, query)` can locate alternatives. Read quotations in context, label main text or SI with page or section when available, and distinguish explicit statements from inference. A search miss only describes the supplied material. Respond in the reader's language.
