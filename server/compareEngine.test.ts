import { describe, expect, it } from "vitest";
import { comparePaperProfiles, renderComparisonCsv, renderComparisonLatex } from "../shared/compareEngine";
import { runCompChemAudit } from "./compchemAudit";
import { scanCompChemPaper } from "./compchemExtractor";

describe("compareEngine", () => {
  it("flags cross-protocol non-comparability across DFT and MD setups and exports CSV/LaTeX", () => {
    const p1Text = "VASP 6.3 PBE cutoff 400 eV in gas phase. MD at 300 K in NVT with TIP3P.";
    const p2Text = "VASP 6.3 HSE06-D3(BJ) cutoff 550 eV with VASPsol. MD at 350 K in NPT with MACE.";
    const s1 = scanCompChemPaper(p1Text);
    const s2 = scanCompChemPaper(p2Text);
    const report = comparePaperProfiles([
      { title: "Paper A", preScan: s1, audit: runCompChemAudit({ paperText: p1Text, preScan: s1 }) },
      { title: "Paper B", preScan: s2, audit: runCompChemAudit({ paperText: p2Text, preScan: s2 }) },
    ]);

    expect(report.commonMethods.software).toEqual(["VASP"]);
    expect(report.differentOrMissing).toContain("functionals");
    const categories = report.comparabilityWarnings.map((w) => w.category);
    expect(categories).toEqual(
      expect.arrayContaining(["Functional Level", "Dispersion", "Solvation", "Temperature", "Cutoff"])
    );
    expect(report.markdown).toContain("跨论文可比性预警");
    expect(renderComparisonCsv(report)).toContain("Paper A");
    expect(renderComparisonLatex(report)).toContain("\\toprule");
  });
});
