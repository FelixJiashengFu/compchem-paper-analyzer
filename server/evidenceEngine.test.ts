import { describe, expect, it } from "vitest";
import { buildAuditMarkdown } from "../shared/buildReport";
import {
  checkCheOverpotential,
  checkEyringBarrier,
  checkGibbsHelmholtz,
  checkKPointCellConsistency,
  checkRunLengths,
  checkUnitPairs,
  checkWavelengthEnergy,
} from "../shared/consistency";
import { isDenied, maskReferences, preparePaper } from "../shared/evidence";
import { generateInputDeck, type InputDeckTarget } from "../shared/inputTemplates";
import { describeSettings } from "../shared/settings";
import { runCompChemAudit } from "./compchemAudit";
import { scanCompChemPaper as scan } from "./compchemExtractor";
import { SUPPLEMENT_MARKER } from "./paperText";

const names = (terms: Array<{ name: string }>) => terms.map(t => t.name);
const audit = (paperText: string) => runCompChemAudit({ paperText, preScan: scan(paperText) });
const check = (paperText: string, id: string) => audit(paperText).checks.find(c => c.id === id);
const deck = (text: string, target: InputDeckTarget) => generateInputDeck(target, scan(text)).content;
/** Long enough to be read as a full paper. */
const filler = "This sentence only makes the text as long as an article would be. ".repeat(110);

describe("names that mean something else", () => {
  it.each([
    ["VASP was used with Gaussian smearing of 0.05 eV.", ["VASP"]],
    ["Peaks were fitted using Gaussian–Lorentzian functions.", []],
    ["The quantum efficiency (QE) reached 12%.", []],
    ["Energies were obtained in Gaussian 16W.", ["Gaussian"]],
    ["The AMBER ff14SB force field was used in GROMACS.", ["GROMACS"]],
  ])("software in: %s", (text, expected) => expect(names(scan(text).software)).toEqual(expected));

  it("tells CO from Co and scavengers from open shells", () => {
    expect(scan("CO adsorption on graphene was studied with PBE.").hasOpenShellHint).toBe(false);
    expect(scan("A Co single-atom catalyst was studied with PBE.").hasOpenShellHint).toBe(true);
    expect(scan("TEMPO, a radical scavenger, stopped the reaction.").hasOpenShellHint).toBe(false);
  });

  it("does not take a university, a clustering method or a tube for a method", () => {
    expect(scan("Supported by HSE University.").functionals).toEqual([]);
    expect(scan("Poses were clustered with the GROMOS algorithm.").forceFields).toEqual([]);
    expect(scan("An FEP tube was packed with glass beads.").enhancedSampling).toEqual([]);
  });

  it("keeps related functionals apart", () => {
    expect(names(scan("We compared PBE0-DH, M06-2X and revPBE.").functionals).sort()).toEqual(["M06-2X", "PBE0-DH", "revPBE"]);
  });
});

describe("statements, denials and references", () => {
  it("ignores a denied method but not a contrasted one", () => {
    expect(scan("Dispersion corrections such as D3 were not included with PBE.").dispersion).toEqual([]);
    expect(names(scan("Instead of PBE we used the SCAN functional.").functionals)).toEqual(["SCAN"]);
    const text = "Entropy was not computed, but D3 was applied.";
    expect(isDenied(text, text.indexOf("D3"), text.indexOf("D3") + 2)).toBe(false);
  });

  it("ignores a scheme that is only recommended", () => {
    expect(names(scan("DFT-D2 dispersion was used. Newer dispersion schemes such as D3 may describe metals better.").dispersion)).toEqual(["D2"]);
  });

  it("masks reference lists without moving any character", () => {
    const text = `MD in NVT.\nReferences\n[1] H. C. Andersen, thermostat, 1980.\n${SUPPLEMENT_MARKER}\nLangevin thermostat.`;
    expect(maskReferences(text)).toHaveLength(text.length);
    expect(names(scan(text).thermostats)).toEqual(["Langevin"]);
  });

  it("marks a method that a paper only mentions", () => {
    const text = `Introduction\nHSE06 is known to improve gaps.\n${filler}\nMethods\nWe used the PBE functional in VASP.\n`;
    const { functionals } = scan(text);
    expect(functionals.map(f => [f.name, Boolean(f.mentionOnly)])).toEqual([["PBE", false], ["HSE06", true]]);
    expect(describeSettings(scan(text)).find(s => s.key === "functionals")?.values).toEqual(["PBE"]);
    expect(audit(text).checks.find(c => c.id === "dft-functional")?.detail).not.toContain("HSE06");
  });

  it("does not expect settings for a method that is only an outlook", () => {
    const text = `Methods\nVASP was used with PBE and a cutoff of 500 eV.\n${filler}\nIn future, molecular dynamics will help.`;
    expect(audit(text).checks.some(c => c.id.startsWith("md-"))).toBe(false);
  });
});

describe("numbers and what they belong to", () => {
  it.each([
    ["A 3 × 3 × 1 supercell was built.", []],
    ["A 3x3x1 supercell with a 4x4x1 k-point mesh.", ["4×4×1"]],
    ["Phonons used a 12 × 12 × 12 interpolation mesh.", []],
  ])("k-point mesh in: %s", (text, expected) => expect(scan(text).kPointMeshes).toEqual(expected));

  it("separates wavefunction, density and relative cutoffs", () => {
    const qe = scan("Quantum ESPRESSO: the plane-wave and charge density cut-offs were set to 70 and 560 Ry, respectively.");
    expect([qe.cutoffRyValues, qe.densityCutoffRyValues]).toEqual([[70], [560]]);
    const cp2k = scan("CP2K was used with a plane-wave cutoff of 600 Ry and a relative cutoff of 50 Ry.");
    expect([cp2k.cutoffRyValues, cp2k.densityCutoffRyValues]).toEqual([[], [600]]);
    expect(scan("In VASP the cut-off was increased from 180 eV. A cutoff of 350 eV was used.").cutoffEvValues).toEqual([350]);
  });

  it("separates equilibration, production, sampling intervals and events", () => {
    const s = scan(
      "Methods\nMD used a 2 fs time step. After 2 ns of equilibration, production ran for 50 ns and frames were saved every 10 ps.\n" +
        "Results\nThe ligand moved at 44 ns, and the RMSD rose between 55.9–67.4 ns of the simulation."
    );
    expect([s.mdEquilibrationNsValues, s.mdDurationNsValues, s.mdTimestepFsValues]).toEqual([[2], [50], [2]]);
  });

  it("reads several time steps", () => {
    expect(scan("AIMD simulations used 1 fs or 10 fs timesteps.").mdTimestepFsValues).toEqual([1, 10]);
  });

  it("takes the temperature of the simulation, not of the experiment", () => {
    expect(scan("N2 isotherms were measured at 77 K. MD simulations ran at 300 K.").mdTemperatureKValues).toEqual([300]);
    expect(scan("MD simulations of 20 Cl, 14 K and 6 Na atoms ran at 900 K.").mdTemperatureKValues).toEqual([900]);
  });

  it("does not read a docking box as a periodic cell", () => {
    expect(scan("For docking, the search box (22 × 22 × 22 Å) was centered on the inhibitor.").boxLengthAngstromValues).toEqual([]);
    expect(scan("MD used a cubic box of water (30 Å per side).").boxLengthAngstromValues).toEqual([30]);
  });

  it("survives citations glued to names and invisible hyphens", () => {
    const s = scan("Gaussian 16 with B3LYP62 and 6-31G\u00AD(d) was used. MD used GROMACS 202264 and GROMACS65.");
    expect(names(s.functionals)).toEqual(["B3LYP"]);
    expect(names(s.basisSets)).toEqual(["6-31G(d)"]);
    expect([...(s.softwareVersions ?? [])].sort()).toEqual(["GROMACS 2022", "Gaussian 16"]);
  });

  it.each([
    ["VASP version 5.4.4 was used.", "VASP 5.4.4"],
    ["the Vienna Ab initio Simulation Package (VASP) version 6.3.0", "VASP 6.3.0"],
    ["Simulations ran in LAMMPS (2Aug2023).", "LAMMPS 2Aug2023"],
  ])("version in: %s", (text, version) => expect(scan(text).softwareVersions).toEqual([version]));

  it("stays fast on long text", () => {
    const text = (filler + "VASP PBE 520 eV cutoff, NVT at 300 K for 10 ps with 1 fs time step. ").repeat(60).slice(0, 400_000);
    const start = performance.now();
    audit(text);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

describe("audit", () => {
  it("quotes the sentence, its page and its section", () => {
    const text = "[Page 3]\nComputational Methods\nWe used VASP. A plane-wave cutoff of 520 eV was used. Spin was ignored.";
    expect(check(text, "dft-cutoff")).toMatchObject({
      status: "pass",
      evidence: "A plane-wave cutoff of 520 eV was used.",
      evidenceSource: "Main · p. 3 · Methods",
    });
    const paper = preparePaper(text);
    expect(paper.text).toHaveLength(paper.raw.length);
  });

  it("judges ab initio MD by its own standards", () => {
    const text = "Ab initio molecular dynamics (AIMD) ran for 10 ps in NVT with PBE in VASP, with a 1 fs time step.";
    expect(check(text, "md-duration")?.status).toBe("pass");
    expect(check(text, "md-forcefield")).toBeUndefined();
  });

  it("leaves out dimensions that do not apply", () => {
    const report = audit("VASP 6.3 with PBE and a cutoff of 500 eV was used for bulk NaCl.");
    expect(report.dimensions).toHaveLength(6);
    expect(report.dimensions.find(d => d.dimension === "Sampling & PBC")).toMatchObject({ applicable: false, total: 0 });
    const md = buildAuditMarkdown(report, scan("VASP 6.3 with PBE and a cutoff of 500 eV was used for bulk NaCl.")).join("\n");
    expect(md).toContain("不适用");
    expect(md).toContain("500 eV");
  });

  it("summarises counts that add up", () => {
    const { checks, summary } = audit("VASP 6.3 with PBE and a cutoff of 500 eV was used for bulk NaCl.");
    const [total, ...parts] = Array.from(summary.matchAll(/(\d+) 项/g), m => Number(m[1]));
    expect(total).toBe(checks.length);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
  });

  it("reports a length that only the abstract gives", () => {
    const body = "Introduction\nText.\nMethods\nMD simulations ran for";
    expect(check(`Abstract: MD simulations of 200 ps production.\n${body} 2 ns.`, "consistency-md-duration")?.status).toBe("warn");
    expect(check(`Abstract: MD simulations of 2 ns production.\n${body} 2 ns.`, "consistency-md-duration")).toBeUndefined();
  });

  it("asks for frequencies after a transition state", () => {
    expect(check("B3LYP/6-31G(d) located the transition state.", "qc-ts-frequency")?.status).toBe("warn");
    expect(check("B3LYP/6-31G(d) located the transition state with one imaginary frequency.", "qc-ts-frequency")?.status).toBe("pass");
  });
});

describe("arithmetic in the text", () => {
  it("recomputes values given in two units", () => {
    expect(checkUnitPairs("The energy is −0.34 eV (−32.8 kJ/mol).")).toMatchObject([{ ok: true }]);
    expect(checkUnitPairs("The energy is −0.34 eV (−7.84 kJ/mol).")).toMatchObject([{ ok: false }]);
    expect(checkUnitPairs("The barrier is 0.50 eV (298 K).")).toEqual([]);
  });

  it("recomputes steps times time step", () => {
    const text = (steps: string) => `Production used ${steps} steps with a time step of 2 fs, corresponding to 100 ns.`;
    expect(checkRunLengths(text("50,000,000"), [2])).toMatchObject([{ ok: true }]);
    expect(checkRunLengths(text("5,000,000"), [2])).toMatchObject([{ ok: false }]);
  });

  it("checks optical wavelength-energy, Gibbs-Helmholtz, Eyring, k-point-cell, and CHE overpotential", () => {
    expect(checkWavelengthEnergy("Absorption peak at 450 nm (2.76 eV).")).toMatchObject([{ ok: true }]);
    expect(checkWavelengthEnergy("Absorption peak at 450 nm (1.80 eV).")).toMatchObject([{ ok: false }]);

    expect(
      checkGibbsHelmholtz("At 298.15 K, ΔH = -45.2 kJ/mol, ΔS = -40.5 J/(mol·K), giving ΔG = -33.1 kJ/mol.")
    ).toMatchObject([{ ok: true }]);
    expect(
      checkGibbsHelmholtz("At 298.15 K, ΔH = -45.2 kJ/mol, ΔS = -40.5 J/(mol·K), giving ΔG = -57.3 kJ/mol.")
    ).toMatchObject([{ ok: false, hint: expect.stringContaining("正负号") }]);

    expect(
      checkEyringBarrier("At 298.15 K, ΔG‡ = 75.0 kJ/mol yields k = 0.45 s⁻¹.")
    ).toMatchObject([{ ok: true }]);
    expect(
      checkEyringBarrier("At 298.15 K, ΔG‡ = 160.0 kJ/mol yields k = 100 s⁻¹.")
    ).toMatchObject([{ ok: false }]);

    expect(
      checkKPointCellConsistency("For the 10.0 × 10.0 × 10.0 Å supercell, a 16 × 16 × 16 k-point mesh corresponds to a k-spacing of 0.039 Å⁻¹.")
    ).toMatchObject([{ ok: true }]);
    expect(
      checkKPointCellConsistency("For the 10.0 × 10.0 × 10.0 Å supercell, a 4 × 4 × 4 k-point mesh corresponds to a k-spacing of 0.025 Å⁻¹.")
    ).toMatchObject([{ ok: true, hint: expect.stringContaining("1/(L·k)") }]);

    expect(
      checkCheOverpotential("For OER, the limiting potential U_L = 1.65 V corresponds to an overpotential η = 0.42 V.")
    ).toMatchObject([{ ok: true }]);
    expect(
      checkCheOverpotential("For ORR, the limiting potential U_L = 0.78 V corresponds to an overpotential η = 0.78 V.")
    ).toMatchObject([{ ok: false }]);
  });

  it("handles benchmark fixes cleanly (concessive software, microsolvation, multi-stage AIMD, co-occurring D3)", () => {
    const concessive =
      "Methods\nAlthough RASPA is popular, this study adopted LAMMPS for GCMC. Results were benchmarked against RASPA simulations.";
    expect(scan(concessive).software.map((s) => s.name)).toEqual(["LAMMPS"]);

    const micro = "Methods\nORCA used SMD with a mixed explicit/continuum approach and a few explicit water molecules.";
    expect(scan(micro).solvationModels.map((s) => s.name)).toEqual(["SMD"]);

    const aimd = "Methods\nAIMD simulations were first equilibrated for 9 ps in NPT, followed by 10 ps in NVT.";
    expect(scan(aimd).mdEquilibrationNsValues).toEqual([0.009]);
    expect(scan(aimd).mdDurationNsValues).toEqual([0.01]);

    const d3Both =
      "Methods\nGaussian 16 used M06-L/def2-TZVP with DFT-D3, while MOF frames came from PBE-D3(BJ) in VASP.";
    expect(scan(d3Both).dispersion.map((d) => d.name).sort()).toEqual(["D3 (unspecified)", "D3(BJ)"]);
  });
});

describe("input skeletons", () => {
  it.each<[string, InputDeckTarget, RegExp]>([
    ["PBE0 in VASP, cutoff 500 eV.", "vasp", /LHFCALC\s*=\s*\.TRUE\./],
    ["r2SCAN in VASP, cutoff 600 eV.", "vasp", /METAGGA\s*=\s*R2SCAN/],
    ["revPBE in VASP.", "vasp", /GGA\s*=\s*RE/],
    ["PBE-D3(BJ) in VASP.", "vasp", /IVDW\s*=\s*12/],
    ["M06-2X/def2-TZVP in Gaussian 16.", "gaussian", /M062X\/Def2TZVP/],
    ["PBE/def2-TZVP in Gaussian 16.", "gaussian", /PBEPBE\/Def2TZVP/],
    ["B3LYP/6-31G(d) with the SMD solvation model in toluene.", "gaussian", /SCRF=\(SMD,Solvent=Toluene\)/],
  ])("%s -> %s", (text, target, expected) => expect(deck(text, target)).toMatch(expected));

  it("never turns a density cutoff into ENCUT", () => {
    expect(deck("CP2K used a cutoff of 400 Ry with PBE.", "vasp")).toMatch(/ENCUT\s*=\s*520\s*!\s*default, not stated/);
  });

  it("asks for a method that it cannot translate", () => {
    expect(deck("Energies used PBE0-DH/def2-SVP.", "gaussian")).toContain("EDIT_FUNCTIONAL");
  });
});
