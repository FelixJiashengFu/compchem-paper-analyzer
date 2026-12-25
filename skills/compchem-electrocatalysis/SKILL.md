---
name: compchem-electrocatalysis
description: Review electrocatalysis and electrochemical interface papers for CHE versus constant-potential methods, solvation, dipole/SHE calibration and free-energy references. 用于电催化（HER/OER/ORR/CO2RR/NRR）与电化学界面论文审读。
---

# Electrocatalysis & Electrochemical Interfaces · 电催化与界面电化学

Keep thermodynamic limiting potentials ($U_L$, overpotential $\eta$) separate from kinetic barriers and grand-canonical potential dependence. Verify every reaction intermediate ($\text{*OH}$, $\text{*O}$, $\text{*OOH}$, $\text{*CO}$, $\text{*H}$) on a consistent slab model and reference state.

- Distinguish Computational Hydrogen Electrode (CHE) constant-charge calculations from constant-potential / grand-canonical DFT (GC-DFT, SJM, VASPsol+NELECT). State whether surface charge changes along the PCET pathway are modeled.
- Inspect the electrochemical interface model: implicit continuum (VASPsol / SCCS dielectric constant, Debye length), explicit water bilayers/ions, or hybrid implicit-explicit solvation, and check symmetric vs asymmetric slab dipole corrections.
- Verify the potential reference calibration (SHE / RHE, vacuum potential alignment, PZC) and gas-phase reference corrections (e.g., $\text{O}_2$ triplet overbinding via $\text{H}_2\text{O}/\text{H}_2$, $\text{CO}_2$/$\text{CO}$ PBE gas-phase shifts, ZPE and $T\Delta S$ tables).
- Check surface coverage, lateral adsorbate interactions, applied potential vs kinetic PCET barriers, and whether thermodynamic $U_L$ is wrongly equated with experimental onset potential without barrier or coverage checks.

Report missing reference corrections, solvation assumptions, or potential-dependence gaps per step with exact page/section citations. Respond in the reader's language.
