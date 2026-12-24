/** The settings a paper reports, in the order a method section lists them. */
import type { CompChemPreScan, DetectedTerm, EvidenceRef } from "./compchemTypes";

/** Terms the paper used, without those it only names in passing. */
export const usedTerms = (terms: DetectedTerm[] | undefined): DetectedTerm[] =>
  (terms ?? []).filter(t => !t.mentionOnly);

const TERM_FIELDS = [
  "software",
  "functionals",
  "dispersion",
  "basisSets",
  "postHfMethods",
  "forceFields",
  "mlPotentials",
  "solvationModels",
  "ensembles",
  "thermostats",
  "enhancedSampling",
] as const;

/** The same scan, reduced to the methods in use. */
export function usedMethods(scan: CompChemPreScan): CompChemPreScan {
  const out = { ...scan };
  for (const field of TERM_FIELDS) out[field] = usedTerms(scan[field]);
  return out;
}

export interface ReportedSetting {
  key: string;
  label: string;
  values: string[];
  evidence?: EvidenceRef;
}

export function describeSettings(scan: CompChemPreScan): ReportedSetting[] {
  const out: ReportedSetting[] = [];
  const terms = (key: (typeof TERM_FIELDS)[number], label: string) => {
    const used = usedTerms(scan[key]);
    if (used.length) {
      out.push({ key, label, values: used.map(t => t.name), evidence: used.find(t => t.evidence)?.evidence });
    }
  };
  const values = (key: keyof CompChemPreScan & string, label: string, unit = "") => {
    const list = (scan[key] as Array<number | string> | undefined) ?? [];
    if (list.length) {
      out.push({
        key,
        label,
        values: list.map(v => (typeof v === "number" ? String(Number(v.toPrecision(6))) : v) + (unit && ` ${unit}`)),
        evidence: scan.evidence?.[key],
      });
    }
  };
  terms("software", "软件");
  values("softwareVersions", "版本");
  terms("functionals", "泛函");
  terms("dispersion", "色散修正");
  values("hubbardUValues", "Hubbard U", "eV");
  terms("basisSets", "基组与赝势");
  if (scan.levelsOfTheory?.length) {
    out.push({
      key: "levelsOfTheory",
      label: "方法 / 基组",
      values: scan.levelsOfTheory.map(l => `${l.method}/${l.basis}`),
      evidence: scan.evidence?.levelsOfTheory,
    });
  }
  terms("postHfMethods", "电子结构方法");
  terms("solvationModels", "溶剂模型");
  values("solvents", "溶剂");
  values("cutoffEvValues", "平面波截断能", "eV");
  values("cutoffRyValues", "平面波截断能", "Ry");
  values("densityCutoffRyValues", "密度 / 网格截断", "Ry");
  values("kPointMeshes", "k 点网格");
  values("kPointSpacings", "k 点间距", "Å⁻¹");
  values("vacuumAngstromValues", "真空层", "Å");
  terms("forceFields", "力场");
  terms("mlPotentials", "机器学习势");
  terms("enhancedSampling", "动力学与增强采样");
  terms("ensembles", "系综");
  terms("thermostats", "控温 / 控压");
  values("mdTimestepFsValues", "时间步长", "fs");
  values("mdEquilibrationNsValues", "平衡时长", "ns");
  values("mdDurationNsValues", "模拟时长", "ns");
  values("mdTemperatureKValues", "模拟温度", "K");
  values("pbcCutoffAngstromValues", "非键截断", "Å");
  values("boxLengthAngstromValues", "盒子边长", "Å");
  return out;
}
