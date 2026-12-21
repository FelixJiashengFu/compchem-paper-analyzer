import { describe, expect, it } from "vitest";
import { scanCompChemPaper, verifyNumericGrounding } from "./compchemExtractor";

describe("scanCompChemPaper", () => {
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
