import { describe, expect, it } from "vitest";
import { scanCompChemPaper, verifyNumericGrounding } from "./compchemExtractor";

describe("scanCompChemPaper", () => {
  it("preserves negative energies, normalizes ps steps, and separates slab vacuum from MD cutoff", () => {
    const scan = scanCompChemPaper("VASP cutoff 520 eV with 15 Å vacuum. Binding energy −0.34 eV. Integration step 0.002 ps.");
    expect(scan.numericHints.find(h => h.rawValue === "−0.34")?.value).toBe(-0.34);
    expect(scan.pbcCutoffAngstromValues).toEqual([]);
    expect(scan.mdTimestepFsValues).toEqual([2]);
  });
  it("准确识别主流软件、泛函、色散、基组、力场、MLIP 与开放链接", () => {
    const sample = `
      Periodic DFT calculations were performed in VASP 6.3 with PAW and PBE-D3(BJ),
      cutoff energy 520 eV, 2x2x2 k-point mesh, electronic convergence 1e-6 eV.
      Cluster checks used Gaussian 16 B3LYP/6-311++G(d,p) with BSSE and ZPE corrections.
      MD simulations in LAMMPS used UFF force field, NVT ensemble, Nosé-Hoover thermostat,
      timestep 1 fs, total 2 ns, cutoff 12.5 Å, cubic box length 41.5 Å, Ewald summation.
      We also fine-tuned MACE-MP potentials. Code: https://github.com/example/compchem-repo.
      Data: https://zenodo.org/records/12345. Errors are reported as standard deviations across 3 independent runs.
    `;
    const scan = scanCompChemPaper(sample);
    expect(scan.software.map((s) => s.name)).toEqual(expect.arrayContaining(["VASP", "Gaussian", "LAMMPS", "MACE"]));
    expect(scan.functionals.map((s) => s.name)).toEqual(expect.arrayContaining(["PBE", "B3LYP"]));
    expect(scan.dispersion.map((s) => s.name)).toContain("D3(BJ)");
    expect(scan.basisSets.map((s) => s.name)).toEqual(expect.arrayContaining(["PAW", "6-311++G(d,p)"]));
    expect(scan.forceFields.map((s) => s.name)).toContain("UFF");
    expect(scan.mlPotentials.map((s) => s.name)).toContain("MACE");
    expect(scan.cutoffEvValues).toContain(520);
    expect(scan.kPointMeshes).toContain("2×2×2");
    expect(scan.mdTimestepFsValues).toContain(1);
    expect(scan.mdDurationNsValues).toContain(2);
    expect(scan.pbcCutoffAngstromValues).toContain(12.5);
    expect(scan.boxLengthAngstromValues).toContain(41.5);
    expect(scan.hasBsse).toBe(true);
    expect(scan.hasZpe).toBe(true);
    expect(scan.hasErrorBars).toBe(true);
    expect(scan.openScienceLinks).toHaveLength(2);
  });
});

describe("verifyNumericGrounding", () => {
  it("keeps signs, exponents, decimals, series and associated units together", () => {
    const text = "E = −0.34 eV, diffusion 1.2 × 10⁻⁹ m²/s. At 300.5 K we found 1 eV. A separate run yielded 2 eV.";
    const values = [
      ["-0.34", "eV"], ["1.2e-9", "m^2/s"], ["0.34", "eV"], ["-0.34", "meV"],
      ["1.2e-5", "m²/s"], ["300", ""], ["1 → 2", "eV"], ["1.2", ""], ["-1", "eV"],
    ];
    const report = verifyNumericGrounding(text, values.map(([value, unit]) => ({ metric: "test", value, unit })));
    expect(report.items.map(i => i.verified)).toEqual([true, true, false, false, false, false, false, false, false]);
  });

  it("extracts Chinese simulation settings and distinguishes method variants", () => {
    const scan = scanCompChemPaper("截断能为 520 eV。盒子边长 3.2 nm，截断半径 1.2 nm，时间步长 2 fs，生产阶段 5 ns。DLPNO-CCSD(T), CAM-B3LYP, DFT-D3(BJ).");
    expect(scan.cutoffEvValues).toEqual([520]);
    expect(scan.boxLengthAngstromValues).toEqual([32]);
    expect(scan.pbcCutoffAngstromValues).toEqual([12]);
    expect(scan.mdTimestepFsValues).toEqual([2]);
    expect(scan.mdDurationNsValues).toEqual([5]);
    expect(scan.postHfMethods.map(x => x.name)).toEqual(["DLPNO-CCSD(T)"]);
    expect(scan.functionals.map(x => x.name)).toEqual(["CAM-B3LYP"]);
    expect(scan.dispersion.map(x => x.name)).toEqual(["D3(BJ)"]);
  });
  it("区分原文真实数字与幻觉数字，并兼容 Unicode 负号与千分位", () => {
    const text = "The amine site gives E_ads = −0.34 eV and uptake rises from 1.8 to 2.6 mmol/g (1,200 steps).";
    const res = verifyNumericGrounding(text, [
      { metric: "Adsorption energy", value: "-0.34", unit: "eV" },
      { metric: "Uptake", value: "1.8 → 2.6", unit: "mmol/g" },
      { metric: "Steps", value: "1200" },
      { metric: "Hallucinated barrier", value: "98.76", unit: "kJ/mol" },
    ]);
    expect(res.totalChecked).toBe(4);
    expect(res.verifiedCount).toBe(3);
    expect(res.items[0].verified).toBe(true);
    expect(res.items[1].verified).toBe(true);
    expect(res.items[2].verified).toBe(true);
    expect(res.items[3].verified).toBe(false);
  });
});
