import { describe, expect, it } from "vitest";
import { scanCompChemPaper } from "./compchemExtractor";
import { runCompChemAudit } from "./compchemAudit";
import { DEMO_AUDIT, DEMO_PAPER_TEXT } from "./demoPaper";

describe("runCompChemAudit", () => {
  it("recognizes integration steps but does not infer MD from a GCMC force field alone", () => {
    const paperText = "Molecular dynamics used a 2 fs integration step. Standard error was reported.";
    const preScan = scanCompChemPaper(paperText);
    expect(preScan.mdTimestepFsValues).toEqual([2]);
    expect(preScan.hasErrorBars).toBe(true);
    expect(runCompChemAudit({ paperText, preScan }).checks.some(c => c.id === "md-timestep")).toBe(true);
    const gcmc = "GCMC used UFF in RASPA.";
    expect(runCompChemAudit({ paperText: gcmc, preScan: scanCompChemPaper(gcmc) }).checks.some(c => c.id === "md-timestep")).toBe(false);
  });
  it("检测缺失色散修正、低截断能、纯 GGA 带隙预警与 PBC 违反最小镜像", () => {
    const badText = `
      Periodic DFT calculations in VASP with PBE functional, cutoff 260 eV, to study CO adsorption, the band gap and charge transfer of Fe oxide.
      MD simulations with UFF force field, timestep 2.5 fs, total 0.2 ns, cutoff 18 Å, cubic box length 30 Å.
      Charge transfer of 0.12 e was observed.
    `;
    const preScan = scanCompChemPaper(badText);
    const audit = runCompChemAudit({ paperText: badText, preScan });
    const byId = Object.fromEntries(audit.checks.map((c) => [c.id, c]));

    expect(byId["dft-dispersion"]?.status).toBe("warn");
    // A dense oxide without adsorbates: worth a note, not a warning.
    const bulk = badText.replace("CO adsorption, ", "");
    expect(runCompChemAudit({ paperText: bulk, preScan: scanCompChemPaper(bulk) }).checks.find(c => c.id === "dft-dispersion")?.status).toBe("info");
    expect(byId["dft-cutoff"]?.status).toBe("warn");
    expect(byId["dft-gga-gap"]?.status).toBe("warn");
    expect(byId["dft-spin"]?.status).toBe("warn");
    expect(byId["md-timestep"]?.status).toBe("warn");
    expect(byId["md-duration"]?.status).toBe("warn");
    expect(byId["md-pbc-mic"]?.status).toBe("fail"); // 18 >= 30/2 = 15
    expect(byId["md-polarization-mismatch"]?.status).toBe("warn");
    expect(audit.overallScore).toBeLessThan(70);
  });

  it("示例论文 PBC 最小镜像检查通过，且自动识别文内 200 ps vs 2 ns 时长矛盾与实验对标", () => {
    const mic = DEMO_AUDIT.checks.find((c) => c.id === "md-pbc-mic");
    expect(mic?.status).toBe("pass");
    const mdConflict = DEMO_AUDIT.checks.find((c) => c.id === "consistency-md-duration");
    expect(mdConflict?.status).toBe("warn");
    const expBench = DEMO_AUDIT.checks.find((c) => c.id === "val-exp-benchmark");
    expect(expBench?.status).toBe("pass");
    expect(DEMO_AUDIT.overallScore).toBeGreaterThanOrEqual(70);
    expect(DEMO_AUDIT.grounding.verifiedCount).toBe(DEMO_AUDIT.grounding.totalChecked);
    expect(DEMO_PAPER_TEXT).not.toContain("that59");
    expect(DEMO_PAPER_TEXT).toContain("Nosé-Hoover");
  });
});
