import { describe, expect, it } from "vitest";
import { parseArtifact } from "../shared/artifactParser";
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
  it("基于示例论文预扫描参数生成 VASP / QE / LAMMPS / GROMACS / CP2K / Gaussian / ORCA 骨架", () => {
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

    const gromacs = generateInputDeck("gromacs", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(gromacs.fileName).toBe("md.mdp");
    expect(gromacs.content).toContain("dt                      = 0.001");
    expect(gromacs.content).toContain("rcoulomb                = 1.25");

    const cp2k = generateInputDeck("cp2k", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(cp2k.fileName).toBe("cp2k.inp");
    expect(cp2k.content).toContain("&FORCE_EVAL");
    expect(cp2k.content).toContain("DFTD3(BJ)");

    const gaussian = generateInputDeck("gaussian", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(gaussian.content).toContain("EmpiricalDispersion=GD3BJ");
    expect(gaussian.content).toContain("6-311++G(d,p)");

    const orca = generateInputDeck("orca", DEMO_PRE_SCAN, DEMO_PARAMS);
    expect(orca.content).toContain("D3BJ");
    expect(orca.content).toContain("TightSCF");
  });

  it("populates coordinates, multiplicity, cell k-mesh, and MIC warnings when given a real structure", () => {
    const poscar = parseArtifact(
      "Fe slab\n1.0\n8.0 0 0\n0 8.0 0\n0 0 20.0\nFe\n1\nDirect\n0.5 0.5 0.5\n",
      "POSCAR"
    );
    const vasp = generateInputDeck("vasp", scanCompChemPaper("PBE in VASP."), null, poscar);
    expect(vasp.content).toContain("20 20 8");
    expect(vasp.content).toContain("ISPIN  = 2");

    const radicalXyz = parseArtifact("2\nNO\nN 0 0 0\nO 0 0 1.15\n", "no.xyz");
    const orca = generateInputDeck("orca", scanCompChemPaper("PBE0/def2-TZVP in ORCA."), null, radicalXyz);
    expect(orca.content).toContain("* xyz 0 2");
    expect(orca.content).toContain("1.150000");

    const gmx = generateInputDeck("gromacs", scanCompChemPaper("GROMACS cutoff 12 Å."), null, poscar);
    expect(gmx.content).toContain("WARNING: r_cut = 12 A >= L_min/2");
  });
});
