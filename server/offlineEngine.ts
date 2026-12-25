/** Pure entry point for the Python wheel. No database, network, or Node APIs. */
import type { InputDeckTarget } from "../shared/inputTemplates";
import { generateInputDeck } from "../shared/inputTemplates";
import { parseArtifact as parseArtifactFile } from "../shared/artifactParser";
import { comparePaperWithArtifacts, renderArtifactDiffMarkdown } from "../shared/artifactDiff";
import { comparePaperProfiles, renderComparisonCsv, renderComparisonLatex } from "../shared/compareEngine";
import type { PeerReviewLanguage, PeerReviewVenue } from "../shared/compchemTypes";
import { generatePeerReview, renderPeerReviewMarkdown } from "../shared/peerReview";
import { runCompChemAudit } from "./compchemAudit";
import { scanCompChemPaper } from "./compchemExtractor";
import { cleanExtractedText, detectPaperSections, mergeWithSupplement } from "./paperText";
import { reviewSkills } from "../shared/reviewSkills";
import { describeSettings, usedMethods } from "../shared/settings";

export { skillCatalog } from "../shared/reviewSkills";
export { verifyNumericGrounding } from "./compchemExtractor";
export { convertEnergy, computeEyringRate, computeBoltzmannRatio, checkMdPbcSanity, suggestKPointMesh } from "../shared/compchemCalc";

export function analyze(text: string, supplement: string, skills: string[]) {
  const paperText = mergeWithSupplement(text, supplement);
  const preScan = scanCompChemPaper(paperText);
  return {
    preScan,
    settings: describeSettings(preScan),
    sections: detectPaperSections(paperText),
    audit: runCompChemAudit({ paperText, preScan }),
    reviews: reviewSkills(paperText, skills),
    hasSupplement: !!supplement.trim(),
  };
}

export function review(text: string, supplement: string, skills: string[]) {
  return reviewSkills(mergeWithSupplement(text, supplement), skills);
}

export function parseArtifact(content: string, filename = "artifact.txt") {
  return parseArtifactFile(content, filename);
}

export function verifyArtifacts(
  text: string,
  artifacts: Array<{ filename: string; content: string }>,
  supplement = ""
) {
  const paperText = mergeWithSupplement(text, supplement);
  const preScan = scanCompChemPaper(paperText);
  const parsed = artifacts.map((a) => parseArtifactFile(a.content, a.filename));
  const diff = comparePaperWithArtifacts(preScan, parsed);
  return {
    ...diff,
    markdown: renderArtifactDiffMarkdown(diff),
  };
}

export function peerReview(
  text: string,
  supplement = "",
  skills: string[] = [],
  language: PeerReviewLanguage = "bilingual",
  venue: PeerReviewVenue = "general",
  artifacts: Array<{ filename: string; content: string }> = [],
  title = "Manuscript"
) {
  const paperText = mergeWithSupplement(text, supplement);
  const preScan = scanCompChemPaper(paperText);
  const audit = runCompChemAudit({ paperText, preScan });
  const reviews = reviewSkills(paperText, skills);
  const artifactDiff = artifacts.length
    ? comparePaperWithArtifacts(
        preScan,
        artifacts.map((a) => parseArtifactFile(a.content, a.filename))
      )
    : null;
  const draft = generatePeerReview({
    title,
    paperText,
    preScan,
    audit,
    reviews,
    artifactDiff,
    language,
    venue,
  });
  return {
    ...draft,
    markdown: renderPeerReviewMarkdown(draft),
  };
}

export function compare(papers: Array<{ title: string; text: string; supplement?: string }>) {
  const inputs = papers.map((p) => {
    const paperText = mergeWithSupplement(p.text, p.supplement ?? "");
    const preScan = scanCompChemPaper(paperText);
    const audit = runCompChemAudit({ paperText, preScan });
    return { title: p.title, preScan, audit };
  });
  const report = comparePaperProfiles(inputs);
  return {
    ...report,
    csv: renderComparisonCsv(report),
    latex: renderComparisonLatex(report),
  };
}

export function deck(
  text: string,
  target: InputDeckTarget,
  structureContent = "",
  structureFilename = "structure.xyz"
) {
  const scan = usedMethods(scanCompChemPaper(cleanExtractedText(text)));
  const structure = structureContent.trim()
    ? parseArtifactFile(structureContent, structureFilename)
    : null;
  const result = generateInputDeck(target, scan, null, structure);
  result.notes.unshift("此为待编辑的输入卡骨架，包含默认参数和占位符。请按原文核对，勿直接运行。");
  return { ...result, detected: {
    functionals: scan.functionals, dispersion: scan.dispersion, basisSets: scan.basisSets,
    cutoffEvValues: scan.cutoffEvValues, cutoffRyValues: scan.cutoffRyValues,
    kPointMeshes: scan.kPointMeshes, mdTimestepFsValues: scan.mdTimestepFsValues,
    temperatureKValues: scan.temperatureKValues, mdDurationNsValues: scan.mdDurationNsValues,
    softwareVersions: scan.softwareVersions, levelsOfTheory: scan.levelsOfTheory, solvents: scan.solvents,
    densityCutoffRyValues: scan.densityCutoffRyValues, hubbardUValues: scan.hubbardUValues,
    mdTemperatureKValues: scan.mdTemperatureKValues,
  } };
}
