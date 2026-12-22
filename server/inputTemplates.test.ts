import { describe, expect, it } from "vitest";
import { generateInputDeck } from "../shared/inputTemplates";
import { DEMO_PARAMS, DEMO_PRE_SCAN } from "./demoPaper";
import { scanCompChemPaper } from "./compchemExtractor";

describe("generateInputDeck", () => {
  it("keeps fractional Ry cutoffs and short trajectories without guessing D3 damping", () => {
    const scan = scanCompChemPaper("DFT-D3. ecutwfc 45.5 Ry. Production 2 ps, timestep 1 fs.");
    expect(generateInputDeck("qe", scan).content).toContain("ecutwfc   = 45.5  !");
    expect(generateInputDeck("lammps", scan).content).toContain("run             2000");
    expect(generateInputDeck("orca", scan).content).not.toContain("D3BJ");
    expect(generateInputDeck("vasp", scan).notes.join(" ")).toContain("阻尼");
  });
  it("基于示例论文预扫描参数生成 VASP / QE / LAMMPS / Gaussian / ORCA 骨架", () => {
    const vasp = generateInputDeck("vasp", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(vasp.content).toContain("ENCUT  = 520");
    expect(vasp.content).toContain("IVDW   = 12");
    expect(vasp.content).toContain("2 2 2");

    const qe = generateInputDeck("qe", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(qe.content).toContain("vdw_corr  = 'dft-d3'");
    expect(qe.content).toContain("ecutwfc");

    const lammps = generateInputDeck("lammps", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(lammps.content).toContain("pair_style      lj/cut/coul/long 12.5");
    expect(lammps.content).toContain("pppm");
    expect(lammps.content).toContain("timestep        1");

    const gaussian = generateInputDeck("gaussian", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(gaussian.content).toContain("EmpiricalDispersion=GD3BJ");
    expect(gaussian.content).toContain("6-311++G(d,p)");

    const orca = generateInputDeck("orca", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(orca.content).toContain("D3BJ");
    expect(orca.content).toContain("TightSCF");
  });
});
