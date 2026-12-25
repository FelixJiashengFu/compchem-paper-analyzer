import { describe, expect, it } from "vitest";
import { parseArtifact } from "../shared/artifactParser";
import { comparePaperWithArtifacts, renderArtifactDiffMarkdown } from "../shared/artifactDiff";
import { scanCompChemPaper } from "./compchemExtractor";

describe("artifactDiff", () => {
  it("detects Paper-vs-Artifact matches, mismatches, and structural k-spacing issues", () => {
    const paper = [
      "[Page 3]",
      "Computational Methods",
      "Periodic DFT calculations were performed using VASP 6.3 with PBE-D3(BJ), a cutoff of 520 eV, and a 2×2×2 k-point mesh.",
      "Spin-polarized calculations were enabled (ISPIN = 2).",
    ].join("\n");
    const preScan = scanCompChemPaper(paper);

    const incar = parseArtifact("ENCUT = 400\nGGA = PE\nISPIN = 1\n", "INCAR");
    const kpoints = parseArtifact("Automatic mesh\n0\nGamma\n2 2 2\n0 0 0\n", "KPOINTS");
    const poscar = parseArtifact(
      "Small cell\n1.0\n5.0 0 0\n0 5.0 0\n0 0 5.0\nCu\n1\nDirect\n0 0 0\n",
      "POSCAR"
    );

    const diff = comparePaperWithArtifacts(preScan, [incar, kpoints, poscar]);
    const byField = Object.fromEntries(diff.items.map((i) => [i.field, i]));

    expect(byField.software.status).toBe("match");
    expect(byField.functional.status).toBe("match");
    expect(byField.kpoints.status).toBe("match");
    expect(byField.cutoff.status).toBe("mismatch");
    expect(byField.dispersion.status).toBe("mismatch"); // D3(BJ) claimed, missing in INCAR
    expect(byField.spinPolarized.status).toBe("mismatch"); // ISPIN=2 vs ISPIN=1
    expect(byField["structure-kspacing"].status).toBe("artifact_issue"); // 2pi/(5*2) = 0.628 > 0.06
    expect(diff.summary.mismatched).toBe(3);

    const md = renderArtifactDiffMarkdown(diff);
    expect(md).toContain("❌ 不一致");
    expect(md).toContain("520 eV");
    expect(md).toContain("400 eV");
  });

  it("clarifies unspecified D3 when artifact specifies D3(BJ)", () => {
    const paper = "Gaussian 16 calculations used M06-L/def2-TZVP with DFT-D3 dispersion.";
    const gjf = parseArtifact("#p M06L/Def2TZVP EmpiricalDispersion=GD3BJ\n\ntest\n\n0 1\nC 0 0 0\n", "mol.gjf");
    const diff = comparePaperWithArtifacts(scanCompChemPaper(paper), [gjf]);
    const disp = diff.items.find((i) => i.field === "dispersion");
    expect(disp?.status).toBe("match");
    expect(disp?.detail).toContain("D3(BJ)");
  });
});
