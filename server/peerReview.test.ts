import { describe, expect, it } from "vitest";
import { parseArtifact } from "../shared/artifactParser";
import { comparePaperWithArtifacts } from "../shared/artifactDiff";
import { generatePeerReview, renderPeerReviewMarkdown } from "../shared/peerReview";
import { reviewSkills } from "../shared/reviewSkills";
import { runCompChemAudit } from "./compchemAudit";
import { scanCompChemPaper } from "./compchemExtractor";

describe("peerReview", () => {
  it("escalates artifact mismatches and audit fails to Major comments with citations", () => {
    const paper = [
      "[Page 4]",
      "Methods",
      "Periodic DFT calculations in VASP used PBE with a cutoff of 520 eV.",
      "MD simulations ran with UFF at 300 K, cutoff 18 Å, cubic box length 30 Å.",
    ].join("\n");
    const preScan = scanCompChemPaper(paper);
    const audit = runCompChemAudit({ paperText: paper, preScan });
    const reviews = reviewSkills(paper, []);
    const incar = parseArtifact("ENCUT = 400\nGGA = PE\n", "INCAR");
    const diff = comparePaperWithArtifacts(preScan, [incar]);

    const draft = generatePeerReview({
      title: "Test MOF Paper",
      paperText: paper,
      preScan,
      audit,
      reviews,
      artifactDiff: diff,
      language: "bilingual",
      venue: "nature",
    });

    expect(draft.majorComments.some((c) => c.category === "Paper-vs-Artifact" && c.title.includes("截断能"))).toBe(true);
    expect(draft.majorComments.some((c) => c.title.includes("最小镜像约定"))).toBe(true);
    expect(draft.checklist.some((c) => c.id === "chk-nature-si")).toBe(true);
    expect(draft.checklist.some((c) => c.id === "chk-artifacts" && !c.satisfied)).toBe(true);

    const md = renderPeerReviewMarkdown(draft);
    expect(md).toContain("## Major Comments");
    expect(md).toContain("## Minor Comments");
    expect(md).toContain("Nature Portfolio");
    expect(md).toContain("Main · p. 4 · Methods");
  });

  it("supports English-only and ACS checklists", () => {
    const paper = "Gaussian 16 calculations used B3LYP/6-31G(d) with one imaginary frequency.";
    const preScan = scanCompChemPaper(paper);
    const audit = runCompChemAudit({ paperText: paper, preScan });
    const draft = generatePeerReview({
      title: "QC Study",
      paperText: paper,
      preScan,
      audit,
      reviews: reviewSkills(paper, []),
      language: "en",
      venue: "acs",
    });
    const md = renderPeerReviewMarkdown(draft);
    expect(md).toContain("Peer Review Draft & Reproducibility Checklist");
    expect(md).toContain("ACS Cartesian coordinates");
  });
});
