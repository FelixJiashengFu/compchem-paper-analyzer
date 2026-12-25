import { describe, expect, it } from "vitest";
import { detectArtifactFormat, parseArtifact } from "../shared/artifactParser";

describe("artifactParser", () => {
  it("parses VASP POSCAR (Direct & Selective dynamics) and derives k-mesh", () => {
    const poscar = [
      "Pt slab",
      "1.0",
      "10.0 0.0 0.0",
      "0.0 10.0 0.0",
      "0.0 0.0 20.0",
      "Pt O",
      "4 1",
      "Selective dynamics",
      "Direct",
      "0.0 0.0 0.1 T T T",
      "0.5 0.0 0.1 T T T",
      "0.0 0.5 0.1 T T T",
      "0.5 0.5 0.1 T T T",
      "0.25 0.25 0.25 T T T",
    ].join("\n");
    const res = parseArtifact(poscar, "POSCAR");
    expect(res.format).toBe("vasp-poscar");
    expect(res.kind).toBe("structure");
    expect(res.structure?.formula).toBe("Pt4O");
    expect(res.structure?.atomCount).toBe(5);
    expect(res.structure?.cellLengthsA).toEqual([10, 10, 20]);
    expect(res.structure?.hasMagneticElements).toBe(true);
    expect(res.structure?.suggestedKMesh).toEqual([16, 16, 8]);
    expect(res.structure?.coordinates?.[4].z).toBeCloseTo(5.0, 4);
  });

  it("parses CIF and XYZ structures including electron parity", () => {
    const cif = [
      "data_mof",
      "_symmetry_space_group_name_H-M 'F m -3 m'",
      "_cell_length_a 20.700(2)",
      "_cell_length_b 20.700(2)",
      "_cell_length_c 20.700(2)",
      "_cell_angle_alpha 90",
      "_cell_angle_beta 90",
      "_cell_angle_gamma 90",
      "loop_",
      "_atom_site_label",
      "_atom_site_type_symbol",
      "_atom_site_fract_x",
      "_atom_site_fract_y",
      "_atom_site_fract_z",
      "Zr1 Zr 0.0 0.0 0.0",
      "O1 O 0.25 0.25 0.25",
    ].join("\n");
    const parsedCif = parseArtifact(cif, "uio66.cif");
    expect(parsedCif.format).toBe("cif");
    expect(parsedCif.structure?.spaceGroup).toBe("F m -3 m");
    expect(parsedCif.structure?.cellLengthsA).toEqual([20.7, 20.7, 20.7]);
    expect(parsedCif.structure?.coordinates?.[1].x).toBeCloseTo(5.175, 3);

    const xyz = "2\nNO radical\nN 0 0 0\nO 0 0 1.15\n";
    const parsedXyz = parseArtifact(xyz, "no.xyz");
    expect(parsedXyz.format).toBe("xyz");
    expect(parsedXyz.structure?.totalElectrons).toBe(15);
    expect(parsedXyz.structure?.isOddElectron).toBe(true);
  });

  it("parses VASP INCAR, KPOINTS, and OUTCAR with self-check warnings", () => {
    const incar = "ENCUT = 520\nGGA = PE\nIVDW = 12\nISPIN = 1\nMAGMOM = 4*2.0\nLSOL = .TRUE.\n";
    const pIncar = parseArtifact(incar, "INCAR");
    expect(pIncar.format).toBe("vasp-incar");
    expect(pIncar.cutoffEv).toBe(520);
    expect(pIncar.functional).toBe("PBE");
    expect(pIncar.dispersion).toBe("D3(BJ)");
    expect(pIncar.solvation).toBe("VASPsol");
    expect(pIncar.issues.some((i) => i.code === "vasp-spin-magmom")).toBe(true);

    const kpts = "Automatic mesh\n0\nGamma\n4 4 1\n0 0 0\n";
    expect(parseArtifact(kpts, "KPOINTS").kPointMesh).toBe("4×4×1");

    const outcar = "vasp.6.3.2 27Jun22\nENCUT = 520.0 eV\nISPIN = 2\nIVDW = 12\nGGA = PE\nEDIFFG = -0.02\nenergy without entropy= -123.4567\n";
    const pOut = parseArtifact(outcar, "OUTCAR");
    expect(pOut.format).toBe("vasp-outcar");
    expect(pOut.softwareVersion).toBe("VASP 6.3.2");
    expect(pOut.issues.some((i) => i.code === "vasp-not-converged")).toBe(true);
  });

  it("parses QE pw.in, CP2K .inp, LAMMPS in.lammps, and GROMACS .mdp", () => {
    const qe = `&CONTROL\n calculation='relax'\n/\n&SYSTEM\n ecutwfc = 60\n ecutrho = 180\n vdw_corr = 'dft-d3'\n dftd3_version = 4\n nspin = 2\n/\nK_POINTS automatic\n 6 6 2 0 0 0\n`;
    const pQe = parseArtifact(qe, "pw.in");
    expect(pQe.format).toBe("qe-pw");
    expect(pQe.cutoffRy).toBe(60);
    expect(pQe.dispersion).toBe("D3(BJ)");
    expect(pQe.kPointMesh).toBe("6×6×2");
    expect(pQe.issues.some((i) => i.code === "qe-ecutrho-low")).toBe(true);

    const cp2k = `&GLOBAL\n PROJECT test\n&END GLOBAL\n&FORCE_EVAL\n &DFT\n  UKS .TRUE.\n  &MGRID\n   CUTOFF 450\n  &END MGRID\n  &XC\n   &XC_FUNCTIONAL PBE\n   &END XC_FUNCTIONAL\n   &VDW_POTENTIAL\n    &PAIR_POTENTIAL\n     TYPE DFTD3(BJ)\n    &END PAIR_POTENTIAL\n   &END VDW_POTENTIAL\n  &END XC\n &END DFT\n &SUBSYS\n  &CELL\n   ABC 12.0 12.0 12.0\n  &END CELL\n &END SUBSYS\n&END FORCE_EVAL\n&MOTION\n &MD\n  ENSEMBLE NVT\n  TIMESTEP 0.5\n  STEPS 20000\n  TEMPERATURE 300\n &END MD\n&END MOTION\n`;
    const pCp2k = parseArtifact(cp2k, "run.inp");
    expect(pCp2k.format).toBe("cp2k-inp");
    expect(pCp2k.densityCutoffRy).toBe(450);
    expect(pCp2k.dispersion).toBe("D3(BJ)");
    expect(pCp2k.timestepFs).toBe(0.5);
    expect(pCp2k.mdDurationNs).toBeCloseTo(0.01, 4);

    const lmp = "units metal\npair_style lj/cut/coul/long 12.0\ntimestep 0.002\nfix 1 all nvt temp 300 300 0.1\nrun 500000\n";
    const pLmp = parseArtifact(lmp, "in.lammps");
    expect(pLmp.format).toBe("lammps-in");
    expect(pLmp.timestepFs).toBe(2);
    expect(pLmp.mdDurationNs).toBe(1);
    expect(pLmp.issues.some((i) => i.code === "lammps-dt-no-shake")).toBe(true);

    const mdp = "integrator = md\ndt = 0.002\nnsteps = 50000000\ntcoupl = V-rescale\nref-t = 310\npcoupl = Parrinello-Rahman\nrcoulomb = 1.2\nconstraints = none\n";
    const pMdp = parseArtifact(mdp, "prod.mdp");
    expect(pMdp.format).toBe("gromacs-mdp");
    expect(pMdp.timestepFs).toBe(2);
    expect(pMdp.mdDurationNs).toBe(100);
    expect(pMdp.pbcCutoffA).toBe(12);
    expect(pMdp.ensemble).toBe("NPT");
    expect(pMdp.issues.some((i) => i.code === "mdp-dt-no-constraints")).toBe(true);
  });

  it("parses Gaussian & ORCA inputs/outputs and detects parity/termination/imaginary issues", () => {
    const gjf = "%chk=test.chk\n#p B3LYP/6-31G(d) EmpiricalDispersion=GD3BJ SCRF=(SMD,Solvent=Water) Opt\n\ntitle\n\n0 1\nN 0 0 0\nO 0 0 1.15\n";
    const pGjf = parseArtifact(gjf, "no.gjf");
    expect(pGjf.format).toBe("gaussian-gjf");
    expect(pGjf.functional).toBe("B3LYP");
    expect(pGjf.dispersion).toBe("D3(BJ)");
    expect(pGjf.solvent).toBe("water");
    expect(pGjf.structure?.coordinates).toHaveLength(2);
    expect(pGjf.issues.some((i) => i.code === "charge-mult-parity")).toBe(true);

    const gLog = "Entering Gaussian System\nGaussian 16\n#p PBE0/def2TZVP\nCharge = 0 Multiplicity = 1\nSCF Done: E(RPBE1PBE) = -76.401234\nFrequencies -- -120.5 -45.2 500.1\nError termination via Lnk1e\n";
    const pGlog = parseArtifact(gLog, "calc.log");
    expect(pGlog.format).toBe("gaussian-log");
    expect(pGlog.normalTermination).toBe(false);
    expect(pGlog.imaginaryFreqCount).toBe(2);
    expect(pGlog.issues.some((i) => i.code === "gaussian-abnormal-termination")).toBe(true);
    expect(pGlog.issues.some((i) => i.code === "gaussian-multiple-imag-freq")).toBe(true);

    const orcaInp = "! PBE0 def2-TZVP D3BJ CPCM(acetonitrile) Opt\n* xyz 0 1\nC 0 0 0\nO 0 0 1.16\n*\n";
    const pOrcaInp = parseArtifact(orcaInp, "mol.inp");
    expect(pOrcaInp.format).toBe("orca-inp");
    expect(pOrcaInp.basisSet).toBe("def2-TZVP");
    expect(pOrcaInp.solvent).toBe("acetonitrile");

    const orcaOut = "O   R   C   A\nProgram Version 6.0.0\n| 1> ! B3LYP def2-SVP D3BJ\nSCF CONVERGED AFTER 11 CYCLES\nFINAL SINGLE POINT ENERGY -150.12345\nVIBRATIONAL FREQUENCIES\n 6: -88.2 cm**-1 ***imaginary mode***\n****ORCA TERMINATED NORMALLY****\n";
    const pOrcaOut = parseArtifact(orcaOut, "mol.out");
    expect(pOrcaOut.format).toBe("orca-out");
    expect(pOrcaOut.softwareVersion).toBe("ORCA 6.0.0");
    expect(pOrcaOut.normalTermination).toBe(true);
    expect(pOrcaOut.imaginaryFreqCount).toBe(1);
    expect(detectArtifactFormat("unknown.dat", "hello")).toBe("unknown");
  });
});
