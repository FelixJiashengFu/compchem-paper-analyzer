/**
 * Unified Multi-Paper Comparison & Cross-Protocol Non-Comparability Engine.
 *
 * Used across the Web ComparePage, Python API (`compare_papers`), CLI (`compare`/`batch`),
 * and MCP (`compare_papers`). Zero Node/DOM dependencies.
 */

import type {
  AuditReport,
  ComparabilityWarning,
  CompChemPreScan,
  ComparisonMatrixRow,
  ComparisonReport,
} from "./compchemTypes";
import { functionalInfo } from "./methodKeywords";
import { usedMethods } from "./settings";

export interface ComparablePaperInput {
  title: string;
  preScan: CompChemPreScan;
  audit?: AuditReport | null;
}

function rowFromInput(input: ComparablePaperInput): ComparisonMatrixRow {
  const s = usedMethods(input.preScan);
  const cutoffs = [
    ...s.cutoffEvValues.map((v) => `${v} eV`),
    ...s.cutoffRyValues.map((v) => `${v} Ry`),
    ...(s.densityCutoffRyValues ?? []).map((v) => `${v} Ry (ρ)`),
  ];
  const basis = s.basisSets.map((b) => b.name);
  return {
    title: input.title,
    software: s.software.map((x) => x.name),
    versions: s.softwareVersions ?? [],
    functionals: s.functionals.map((x) => x.name),
    dispersion: s.dispersion.map((x) => x.name),
    basisOrCutoff: Array.from(new Set([...basis, ...cutoffs])),
    kPoints: s.kPointMeshes,
    forceFields: s.forceFields.map((x) => x.name),
    mlPotentials: s.mlPotentials.map((x) => x.name),
    solvation: [
      ...s.solvationModels.map((x) => x.name),
      ...(s.solvents ?? []),
    ],
    ensembles: s.ensembles.map((x) => x.name),
    thermostats: s.thermostats.map((x) => x.name),
    timestepFs: s.mdTimestepFsValues,
    durationNs: s.mdDurationNsValues,
    temperatureK: s.mdTemperatureKValues?.length ? s.mdTemperatureKValues : s.temperatureKValues,
    openScienceLinks: s.openScienceLinks,
    auditScore: input.audit?.overallScore ?? null,
    auditGrade: input.audit?.grade ?? null,
  };
}

export function detectComparabilityWarnings(rows: ComparisonMatrixRow[]): ComparabilityWarning[] {
  if (rows.length < 2) return [];
  const warnings: ComparabilityWarning[] = [];

  // 1. Functional family / functional divergence
  const funcPapers = rows.filter((r) => r.functionals.length > 0);
  if (funcPapers.length >= 2) {
    const families = new Set(
      funcPapers.flatMap((r) => r.functionals.map((f) => functionalInfo(f)?.kind ?? f))
    );
    const allFuncs = new Set(funcPapers.flatMap((r) => r.functionals));
    if (families.size > 1) {
      warnings.push({
        severity: "high",
        category: "Functional Level",
        title: "泛函层级不同（如 GGA vs 杂化泛函 / meta-GGA）",
        detail: `所选论文跨越多类交换关联泛函（${Array.from(allFuncs).join("、")}），直接横向对比绝对带隙、吸附能或反应势垒存在系统偏差。`,
        affectedPapers: funcPapers.map((r) => r.title),
      });
    } else if (allFuncs.size > 1) {
      warnings.push({
        severity: "medium",
        category: "Functional",
        title: "采用了不同交换关联泛函",
        detail: `各论文分别使用了 ${Array.from(allFuncs).join("、")}，建议核对各自系统误差方向后再对比绝对能量。`,
        affectedPapers: funcPapers.map((r) => r.title),
      });
    }
  }

  // 2. Dispersion treatment divergence
  if (funcPapers.length >= 2) {
    const withDisp = funcPapers.filter((r) => r.dispersion.length > 0);
    const withoutDisp = funcPapers.filter((r) => r.dispersion.length === 0);
    const dispSchemes = new Set(withDisp.flatMap((r) => r.dispersion));
    if ((withDisp.length > 0 && withoutDisp.length > 0) || dispSchemes.size > 1) {
      warnings.push({
        severity: "high",
        category: "Dispersion",
        title: "色散（vdW）修正不一致",
        detail:
          withDisp.length > 0 && withoutDisp.length > 0
            ? `部分论文包含色散修正（${Array.from(dispSchemes).join("、")}），而另有论文（${withoutDisp.map((r) => r.title).join("、")}）未检出色散修正，弱相互作用与吸附能不可直接比较。`
            : `不同论文使用了不同的色散方案（${Array.from(dispSchemes).join(" vs ")}），层间距与结合能可能系统偏移。`,
        affectedPapers: funcPapers.map((r) => r.title),
      });
    }
  }

  // 3. Solvation regime divergence
  const solvKinds = new Set(
    rows.map((r) => {
      const s = r.solvation.join(" ");
      if (!s) return "gas-phase";
      if (/explicit/i.test(s)) return "explicit";
      return "implicit";
    })
  );
  if (solvKinds.size > 1 && rows.some((r) => r.solvation.length > 0)) {
    warnings.push({
      severity: "high",
      category: "Solvation",
      title: "溶剂化模型不一致（气相 / 隐式 / 显式溶剂）",
      detail: "各论文处于不同的环境基准（气相、隐式连续介质与显式溶剂混用），极性体系与界面反应自由能不可直接等价对比。",
      affectedPapers: rows.map((r) => r.title),
    });
  }

  // 4. MD ensemble & temperature divergence
  const mdRows = rows.filter((r) => r.ensembles.length > 0 || r.temperatureK.length > 0 || r.timestepFs.length > 0);
  if (mdRows.length >= 2) {
    const ensembles = new Set(mdRows.flatMap((r) => r.ensembles));
    if (ensembles.size > 1 && mdRows.every((r) => r.ensembles.length > 0)) {
      warnings.push({
        severity: "medium",
        category: "Ensemble",
        title: "分子动力学/采样系综不同",
        detail: `各论文分别涉及 ${Array.from(ensembles).join("、")} 系综，动力学涨落或密度/体积基准不同。`,
        affectedPapers: mdRows.map((r) => r.title),
      });
    }
    const temps = mdRows.flatMap((r) => r.temperatureK);
    if (temps.length >= 2) {
      const minT = Math.min(...temps);
      const maxT = Math.max(...temps);
      if (maxT - minT > 10) {
        warnings.push({
          severity: "high",
          category: "Temperature",
          title: `模拟温度差异较大（${minT} K – ${maxT} K）`,
          detail: `跨论文模拟温度相差 ${(maxT - minT).toFixed(1)} K，扩散系数、速率常数与吸附量不可直接比对。`,
          affectedPapers: mdRows.filter((r) => r.temperatureK.length > 0).map((r) => r.title),
        });
      }
    }
  }

  // 5. Force field / MLIP paradigm mismatch
  const potentialRows = rows.filter((r) => r.forceFields.length > 0 || r.mlPotentials.length > 0);
  if (potentialRows.length >= 2) {
    const ffs = new Set(potentialRows.flatMap((r) => [...r.forceFields, ...r.mlPotentials]));
    const mixesMlipAndClassical =
      potentialRows.some((r) => r.mlPotentials.length > 0) &&
      potentialRows.some((r) => r.forceFields.length > 0 && r.mlPotentials.length === 0);
    if (mixesMlipAndClassical || ffs.size > 1) {
      warnings.push({
        severity: "high",
        category: "ForceField",
        title: mixesMlipAndClassical ? "经典力场与机器学习势（MLIP）混用" : "经典力场/水模型不同",
        detail: `共涉及势函数：${Array.from(ffs).join("、")}，直接比较输运系数、径向分布或结合能时需评估势函数偏差。`,
        affectedPapers: potentialRows.map((r) => r.title),
      });
    }
  }

  // 6. Plane-wave cutoff spread >= 100 eV
  const evCutoffs = rows.flatMap((r) =>
    r.basisOrCutoff
      .map((s) => /^(\d+(?:\.\d+)?)\s*eV$/i.exec(s))
      .filter((m): m is RegExpExecArray => Boolean(m))
      .map((m) => Number(m[1]))
  );
  if (evCutoffs.length >= 2 && Math.max(...evCutoffs) - Math.min(...evCutoffs) >= 100) {
    warnings.push({
      severity: "medium",
      category: "Cutoff",
      title: `平面波截断能跨度较大（${Math.min(...evCutoffs)}–${Math.max(...evCutoffs)} eV）`,
      detail: "不同截断能下绝对总能与 Pulay 应力收敛程度不同，请核对能量差是否在各自截断能下已收敛。",
      affectedPapers: rows.map((r) => r.title),
    });
  }

  return warnings;
}

export function renderComparisonMarkdown(report: Omit<ComparisonReport, "markdown">): string {
  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const lines = [
    "# 多论文方法学横向对比与可比性审计",
    "",
    `共对比 **${report.papers.length}** 篇论文：${report.papers.join(" · ")}`,
    "",
  ];
  if (report.comparabilityWarnings.length) {
    lines.push("## ⚠️ 跨论文可比性预警", "");
    for (const w of report.comparabilityWarnings) {
      lines.push(`- **[${w.severity === "high" ? "高风险" : "注意"}] ${w.title}**：${w.detail}`);
    }
    lines.push("");
  }
  lines.push("## 方法学参数对照表", "");
  lines.push("| 论文 | 软件 | 泛函 | 色散 | 基组/截断 | k点 | 力场/ML势 | 审计分 |");
  lines.push("|---|---|---|---|---|---|---|---|");
  for (const r of report.matrix) {
    lines.push(
      `| ${esc(r.title)} | ${esc(r.software.join("、") || "—")} | ${esc(r.functionals.join("、") || "—")} | ${esc(r.dispersion.join("、") || "—")} | ${esc(r.basisOrCutoff.join("、") || "—")} | ${esc(r.kPoints.join("、") || "—")} | ${esc([...r.forceFields, ...r.mlPotentials].join("、") || "—")} | ${r.auditScore !== null ? `${r.auditScore}/100 (${r.auditGrade})` : "—"} |`
    );
  }
  lines.push("");
  if (Object.keys(report.commonMethods).length) {
    lines.push("## 共同方法学设置", "");
    for (const [k, v] of Object.entries(report.commonMethods)) {
      lines.push(`- **${k}**：${v.join("、")}`);
    }
    lines.push("");
  }
  if (report.differentOrMissing.length) {
    lines.push("## 存在差异或部分缺失的字段", "", report.differentOrMissing.map((x) => `\`${x}\``).join(" · "), "");
  }
  return lines.join("\n");
}

export function renderComparisonCsv(report: ComparisonReport): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const header = [
    "Title", "Software", "Versions", "Functionals", "Dispersion",
    "BasisOrCutoff", "KPoints", "ForceFields", "MLPotentials", "Solvation",
    "Ensembles", "Thermostats", "TimestepFs", "DurationNs", "TempK", "AuditScore", "AuditGrade",
  ].map(esc).join(",");
  const rows = report.matrix.map((r) =>
    [
      r.title,
      r.software.join("; "),
      r.versions.join("; "),
      r.functionals.join("; "),
      r.dispersion.join("; "),
      r.basisOrCutoff.join("; "),
      r.kPoints.join("; "),
      r.forceFields.join("; "),
      r.mlPotentials.join("; "),
      r.solvation.join("; "),
      r.ensembles.join("; "),
      r.thermostats.join("; "),
      r.timestepFs.join("; "),
      r.durationNs.join("; "),
      r.temperatureK.join("; "),
      r.auditScore !== null ? String(r.auditScore) : "",
      r.auditGrade ?? "",
    ].map(esc).join(",")
  );
  return [header, ...rows].join("\n");
}

export function renderComparisonLatex(report: ComparisonReport): string {
  const esc = (s: string) =>
    (s || "---")
      .replace(/\\/g, "\\textbackslash{}")
      .replace(/([&%$#_{}])/g, "\\$1")
      .replace(/~/g, "\\textasciitilde{}")
      .replace(/\^/g, "\\textasciicircum{}");
  const rows = report.matrix.map(
    (r) =>
      `  ${esc(r.title)} & ${esc(r.software.join(", "))} & ${esc(r.functionals.join(", "))} & ${esc(r.dispersion.join(", "))} & ${esc(r.basisOrCutoff.join(", "))} & ${r.auditScore !== null ? `${r.auditScore}` : "---"} \\\\`
  );
  return [
    "\\begin{table}[htbp]",
    "\\centering",
    "\\caption{Cross-Paper Computational Methodology Comparison}",
    "\\begin{tabular}{llllll}",
    "\\toprule",
    "Paper & Software & Functional & Dispersion & Basis / Cutoff & Audit Score \\\\",
    "\\midrule",
    ...rows,
    "\\bottomrule",
    "\\end{tabular}",
    "\\end{table}",
  ].join("\n");
}

const COMPARE_KEYS: Array<[keyof CompChemPreScan, string]> = [
  ["software", "software"],
  ["functionals", "functionals"],
  ["dispersion", "dispersion"],
  ["basisSets", "basisSets"],
  ["forceFields", "forceFields"],
  ["mlPotentials", "mlPotentials"],
  ["solvationModels", "solvationModels"],
  ["ensembles", "ensembles"],
  ["thermostats", "thermostats"],
  ["cutoffEvValues", "cutoffEvValues"],
  ["cutoffRyValues", "cutoffRyValues"],
  ["kPointMeshes", "kPointMeshes"],
  ["mdTimestepFsValues", "mdTimestepFsValues"],
  ["mdDurationNsValues", "mdDurationNsValues"],
];

function extractFieldSet(scan: CompChemPreScan, key: keyof CompChemPreScan): string[] {
  const clean = usedMethods(scan);
  const v = clean[key];
  if (!Array.isArray(v)) return [];
  return v.map((item) =>
    typeof item === "object" && item !== null && "name" in item ? String(item.name) : String(item)
  );
}

export function comparePaperProfiles(inputs: ComparablePaperInput[]): ComparisonReport {
  const matrix = inputs.map(rowFromInput);
  const commonMethods: Record<string, string[]> = {};
  const differentOrMissing: string[] = [];

  for (const [key] of COMPARE_KEYS) {
    const sets = inputs.map((inp) => new Set(extractFieldSet(inp.preScan, key)));
    const allItems = Array.from(new Set(sets.flatMap((s) => Array.from(s))));
    if (!allItems.length) continue;
    const shared = allItems.filter((item) => sets.every((s) => s.has(item)));
    if (shared.length && shared.length === allItems.length) {
      commonMethods[key] = shared;
    } else {
      if (shared.length) commonMethods[key] = shared;
      differentOrMissing.push(String(key));
    }
  }

  const comparabilityWarnings = detectComparabilityWarnings(matrix);
  const base = {
    papers: inputs.map((p) => p.title),
    commonMethods,
    differentOrMissing,
    matrix,
    comparabilityWarnings,
  };
  return {
    ...base,
    markdown: renderComparisonMarkdown(base),
  };
}
