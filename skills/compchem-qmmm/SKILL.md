---
name: compchem-qmmm
description: Review QM/MM and biomolecular binding free-energy papers for partition boundaries, protonation states, alchemical/endpoint protocols and conformational sampling. 用于 QM/MM、酶催化与生物大分子结合自由能论文审读。
---

# QM/MM & Biomolecular Binding · QM/MM 与生物大分子结合

Trace how the active-site quantum region couples to the surrounding protein, membrane or explicit solvent, and verify that protonation states and conformational sampling match the physiological target.

- Document the QM/MM boundary treatment: QM region size convergence, link-atom placement (cutting non-polar $\text{C–C}$ bonds rather than conjugated/polar bonds), and electrostatic vs mechanical embedding (plus charge-redistribution / shifted-charge schemes).
- Verify system preparation: crystal structure resolution and missing-loop modeling, protonation/tautomer states (e.g. His $\delta/\epsilon$, catalytic Asp/Glu/Cys via PROPKA/CpHMD) at the stated pH, and counter-ion/ionic strength setup.
- Separate rigorous alchemical free-energy methods (FEP/TI with $\lambda$-overlap and restraint corrections) from endpoint approximations (MM-PBSA / MM-GBSA, solute dielectric $\varepsilon_{\text{in}}$, entropy neglect).
- Check sampling breadth (multiple independent snapshots or QM/MM MD trajectories vs single-structure optimization) and verify ligand force-field parameterization (GAFF/CGenFF, RESP/AM1-BCC charges), QM dispersion and BSSE handling.

Return partition checks, protonation ambiguities, and sampling gaps with verbatim source citations. Respond in the reader's language.
