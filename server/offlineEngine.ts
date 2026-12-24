/** Pure entry point for the Python wheel. No database, network, or Node APIs. */
import type { InputDeckTarget } from "../shared/inputTemplates";
import { generateInputDeck } from "../shared/inputTemplates";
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

export function deck(text: string, target: InputDeckTarget) {
  const scan = usedMethods(scanCompChemPaper(cleanExtractedText(text)));
  const result = generateInputDeck(target, scan);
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
