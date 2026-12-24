/**
 * Multi-format report exporter shared between frontend download actions and unit tests:
 *   - Full Markdown report (overview + reproducibility audit + parameters matrix + directions + Q&A)
 *   - Standalone self-contained HTML report (escaped safely, print-ready, offline)
 *   - BibTeX citation entry
 *   - Parameter matrix CSV / LaTeX booktabs table
 *   - Structured JSON bundle
 *   - Multi-paper comparison Markdown report
 */

import type {
  AuditReport,
  CompChemParameterItem,
  CompChemPreScan,
  ComparePaperProfile,
  PaperMeta,
  QaMessage,
  StructuredParams,
} from "./compchemTypes";
import { describeSettings } from "./settings";

export interface ReportPaper {
  title?: string | null;
  abstract?: string | null;
  keywords?: string[] | null;
  fileName?: string | null;
  createdAt?: string | Date | null;
}

export interface ReportAnalysis {
  direction: string;
  directionCn?: string | null;
  summary?: string | null;
  content?: string | null;
  status: string;
  isOverview?: boolean;
}

export interface ReportExtras {
  meta?: PaperMeta | null;
  params?: StructuredParams | null;
  audit?: AuditReport | null;
  qa?: QaMessage[] | null;
}

function fmtDate(d: ReportPaper["createdAt"]): string {
  if (!d) return "";
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function safeSlug(raw: string): string {
  return (
    raw
      .replace(/[\\/:*?"<>|]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "compchem-report"
  );
}

function escapeCell(s: string | undefined | null): string {
  return (s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ").trim();
}

export function buildParametersMarkdownTable(items: CompChemParameterItem[]): string {
  if (items.length === 0) return "";
  const lines = [
    "| 类别 | 参数 | 数值 | 单位 | 状态 | 来源章节 |",
    "|---|---|---|---|---|---|",
    ...items.map((p) => {
      const statusLabel =
        p.status === "reported" ? "原文报告" : p.status === "inferred" ? "推断" : "未交代";
      return `| ${escapeCell(p.category)} | ${escapeCell(p.parameter)} | ${escapeCell(p.value)} | ${escapeCell(p.unit)} | ${statusLabel} | ${escapeCell(p.sectionRef)} |`;
    }),
  ];
  return lines.join("\n");
}

export function buildParametersCsv(items: CompChemParameterItem[]): string {
  const esc = (v: string | undefined | null) => `"${(v ?? "").replace(/"/g, '""')}"`;
  const header = ["Category", "Parameter", "Value", "Unit", "Status", "Section", "SourceQuote"]
    .map(esc)
    .join(",");
  const rows = items.map((p) =>
    [p.category, p.parameter, p.value, p.unit, p.status, p.sectionRef, p.sourceQuote]
      .map(esc)
      .join(",")
  );
  return [header, ...rows].join("\n");
}

function escLatex(s: string | undefined | null): string {
  return (s ?? "")
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

export function buildParametersLatex(items: CompChemParameterItem[]): string {
  const rows = items.map(
    (p) =>
      `  ${escLatex(p.category)} & ${escLatex(p.parameter)} & ${escLatex(p.value)} & ${escLatex(p.unit)} & ${escLatex(p.status)} \\\\`
  );
  return [
    "\\begin{table}[htbp]",
    "\\centering",
    "\\caption{Extracted Computational Parameters}",
    "\\begin{tabular}{lllll}",
    "\\toprule",
    "Category & Parameter & Value & Unit & Status \\\\",
    "\\midrule",
    ...rows,
    "\\bottomrule",
    "\\end{tabular}",
    "\\end{table}",
  ].join("\n");
}

/** The audit with reported settings and quotations. Also used by the offline page. */
export function buildAuditMarkdown(audit: AuditReport, preScan?: CompChemPreScan): string[] {
  const lines: string[] = [];
  lines.push("## 可复现性与科学规范审计");
  lines.push("");
  lines.push(
    `**综合评分：${audit.overallScore} / 100（等级 ${audit.grade}）** · 数值原文核验：${audit.grounding.verifiedCount}/${audit.grounding.totalChecked}`
  );
  lines.push("");
  lines.push(audit.summary);
  lines.push("");
  lines.push("| 维度 | 得分 | 通过/总项 |");
  lines.push("|---|---|---|");
  for (const d of audit.dimensions) {
    lines.push(
      d.applicable === false
        ? `| ${d.dimensionCn} | 不适用 | - |`
        : `| ${d.dimensionCn} | ${d.score} | ${d.passed}/${d.total} |`
    );
  }
  lines.push("");
  if (preScan) {
    const settings = describeSettings(preScan);
    if (settings.length) {
      lines.push("### 识别到的计算设置", "", "| 设置 | 数值 | 出处 |", "|---|---|---|");
      for (const { label, values, evidence } of settings) {
        lines.push(`| ${label} | ${escapeCell(values.join("、"))} | ${escapeCell(evidence?.source)} |`);
      }
      lines.push("");
    }
  }
  lines.push("### 核查明细");
  lines.push("");
  for (const c of audit.checks) {
    const icon = c.status === "pass" ? "✅" : c.status === "warn" ? "⚠️" : c.status === "fail" ? "❌" : "ℹ️";
    lines.push(`- ${icon} **[${c.category}] ${c.title}**：${c.detail}`);
    if (c.recommendation) lines.push(`  - 建议：${c.recommendation}`);
    if (c.evidence) lines.push(`  - 原文（${c.evidenceSource ?? "正文"}）：“${escapeCell(c.evidence)}”`);
  }
  lines.push("");
  return lines;
}

export function buildMarkdownReport(
  paper: ReportPaper,
  analyses: ReportAnalysis[],
  extras: ReportExtras = {}
): string {
  const title = paper.title || paper.fileName || "未命名论文";
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push("");
  lines.push("> CompChem Analyzer · 计算化学论文深度解析报告");
  const date = fmtDate(paper.createdAt);
  if (date) lines.push(`> 生成日期：${date}`);
  if (paper.fileName) lines.push(`> 来源文件：${paper.fileName}`);
  if (extras.meta?.authors?.length) lines.push(`> 作者：${extras.meta.authors.join(", ")}`);
  if (extras.meta?.journal || extras.meta?.year) {
    lines.push(`> 发表信息：${[extras.meta.journal, extras.meta.year].filter(Boolean).join(" · ")}`);
  }
  if (extras.meta?.doi) lines.push(`> DOI：https://doi.org/${extras.meta.doi}`);
  if (extras.meta?.arxivId) lines.push(`> arXiv：https://arxiv.org/abs/${extras.meta.arxivId}`);
  if (extras.meta?.hasSupplement && extras.meta.supplementFileName) {
    lines.push(`> 已合并补充材料（SI）：${extras.meta.supplementFileName}`);
  }
  if (extras.meta?.modelUsed) {
    lines.push(
      `> 分析模型：${extras.meta.modelUsed}${extras.meta.analysisDurationMs ? `（耗时 ${(extras.meta.analysisDurationMs / 1000).toFixed(1)}s）` : ""}`
    );
  }
  lines.push("");

  if (paper.abstract) {
    lines.push("## 摘要概要");
    lines.push("");
    lines.push(paper.abstract);
    lines.push("");
  }
  if (paper.keywords && paper.keywords.length > 0) {
    lines.push("## 关键词");
    lines.push("");
    lines.push(paper.keywords.map((k) => `\`${k}\``).join(" · "));
    lines.push("");
  }

  const done = analyses.filter((a) => a.content && a.status === "completed");
  const overview = done.find((a) => a.isOverview || a.direction === "__overview__");
  const rest = done.filter((a) => a !== overview);

  lines.push("## 目录");
  lines.push("");
  let tocIdx = 1;
  if (overview) lines.push(`${tocIdx++}. ${overview.directionCn || "总览与批判"}`);
  if (extras.audit) lines.push(`${tocIdx++}. 可复现性与科学规范审计`);
  if (extras.params?.parameters.length) lines.push(`${tocIdx++}. 计算参数与定量结果矩阵`);
  rest.forEach((a) => {
    lines.push(`${tocIdx++}. ${a.directionCn || a.direction}（${a.direction}）`);
  });
  if (extras.qa && extras.qa.length > 0) lines.push(`${tocIdx++}. 追问对话记录`);
  lines.push("");

  const section = (a: ReportAnalysis) => {
    lines.push(
      `## ${a.directionCn || a.direction}${a.directionCn && a.direction !== a.directionCn ? `（${a.direction}）` : ""}`
    );
    lines.push("");
    if (a.summary) {
      lines.push(`> ${a.summary}`);
      lines.push("");
    }
    lines.push((a.content ?? "").trim());
    lines.push("");
  };

  if (overview) section(overview);

  if (extras.audit) lines.push(...buildAuditMarkdown(extras.audit, extras.meta?.preScan));

  if (extras.params) {
    if (extras.params.parameters.length > 0 || extras.params.quantitativeResults.length > 0) {
      lines.push("## 计算参数与定量结果矩阵");
      lines.push("");
    }
    if (extras.params.systemStudied) {
      lines.push(`**研究体系**：${extras.params.systemStudied}`);
      lines.push("");
    }
    if (extras.params.software.length) {
      lines.push(`**使用软件**：${extras.params.software.join("、")}`);
      lines.push("");
    }
    if (extras.params.parameters.length > 0) {
      lines.push("### 关键计算参数");
      lines.push("");
      lines.push(buildParametersMarkdownTable(extras.params.parameters));
      lines.push("");
    }
    if (extras.params.quantitativeResults.length > 0) {
      lines.push("### 定量核心结果");
      lines.push("");
      lines.push("| 指标 | 数值 | 单位 | 条件 | 对比参考 | 原文核验 |");
      lines.push("|---|---|---|---|---|---|");
      for (const r of extras.params.quantitativeResults) {
        const g = r.grounded === true ? "已匹配" : r.grounded === false ? "待核查" : "-";
        lines.push(
          `| ${escapeCell(r.metric)} | ${escapeCell(r.value)} | ${escapeCell(r.unit)} | ${escapeCell(r.condition)} | ${escapeCell(r.comparison)} | ${g} |`
        );
      }
      lines.push("");
    }
  }

  rest.forEach(section);

  if (extras.qa && extras.qa.length > 0) {
    lines.push("## 追问对话记录");
    lines.push("");
    for (const msg of extras.qa) {
      lines.push(`### ${msg.role === "user" ? "🙋 提问" : "🤖 回答"}`);
      lines.push("");
      lines.push(msg.content.trim());
      lines.push("");
    }
  }

  const pending = analyses.filter((a) => a.status !== "completed");
  if (pending.length > 0) {
    lines.push("## 未完成章节");
    lines.push("");
    for (const a of pending) {
      lines.push(`- ${a.directionCn || a.direction}：${a.status}`);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("*本报告由 CompChem Analyzer 自动生成，请结合原文核查关键数值与结论。*");
  return lines.join("\n");
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineMarkdown(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

/** Minimal XSS-safe Markdown-to-HTML renderer for standalone offline report exports. */
function markdownToSafeHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  let inList = false;
  let inCode = false;
  let codeBuf: string[] = [];
  let tableRows: string[][] = [];

  const flushList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };
  const flushTable = () => {
    if (tableRows.length === 0) return;
    const [head, ...body] = tableRows;
    html.push("<table><thead><tr>");
    head.forEach((c) => html.push(`<th>${renderInlineMarkdown(c)}</th>`));
    html.push("</tr></thead><tbody>");
    for (const r of body) {
      if (r.every((c) => /^:?-+:?$/.test(c.trim()))) continue;
      html.push("<tr>");
      r.forEach((c) => html.push(`<td>${renderInlineMarkdown(c)}</td>`));
      html.push("</tr>");
    }
    html.push("</tbody></table>");
    tableRows = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      flushList();
      flushTable();
      if (inCode) {
        html.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
      flushList();
      const cells = line
        .trim()
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((c) => c.replace(/\\\|/g, "|").trim());
      tableRows.push(cells);
      continue;
    } else {
      flushTable();
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flushList();
      const lvl = heading[1].length;
      html.push(`<h${lvl}>${renderInlineMarkdown(heading[2])}</h${lvl}>`);
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      flushList();
      html.push("<hr />");
      continue;
    }
    if (line.startsWith("> ")) {
      flushList();
      html.push(`<blockquote>${renderInlineMarkdown(line.slice(2))}</blockquote>`);
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      const itemText = bullet[1]
        .replace(/^\[ \]\s*/, "☐ ")
        .replace(/^\[x\]\s*/i, "☑ ");
      html.push(`<li>${renderInlineMarkdown(itemText)}</li>`);
      continue;
    }
    if (!line.trim()) {
      flushList();
      continue;
    }
    flushList();
    html.push(`<p>${renderInlineMarkdown(line)}</p>`);
  }
  flushList();
  flushTable();
  if (inCode) html.push(`<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
  return html.join("\n");
}

export function buildHtmlReport(
  paper: ReportPaper,
  analyses: ReportAnalysis[],
  extras: ReportExtras = {}
): string {
  const md = buildMarkdownReport(paper, analyses, extras);
  const title = escapeHtml(paper.title || paper.fileName || "CompChem Analyzer Report");
  const body = markdownToSafeHtml(md);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${title} · CompChem Analyzer</title>
<style>
  :root { color-scheme: light; }
  body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Inter", sans-serif; line-height: 1.75; color: #1f2937; background: #f8fafc; margin: 0; padding: 2rem 1rem; }
  main { max-width: 920px; margin: 0 auto; background: #fff; padding: 2.5rem 3rem; border-radius: 14px; box-shadow: 0 10px 30px rgba(15,23,42,.07); border: 1px solid #e2e8f0; }
  h1 { font-size: 1.8rem; color: #0f172a; border-bottom: 2px solid #0d9488; padding-bottom: .6rem; }
  h2 { font-size: 1.35rem; color: #1e1b4b; margin-top: 2rem; border-left: 4px solid #0d9488; padding-left: .75rem; }
  h3 { font-size: 1.08rem; color: #334155; margin-top: 1.4rem; }
  blockquote { border-left: 3px solid #0d9488; background: #f0fdfa; margin: 1rem 0; padding: .6rem 1rem; color: #115e59; border-radius: 0 8px 8px 0; }
  code { background: #f1f5f9; color: #0f766e; padding: .15rem .35rem; border-radius: 4px; font-size: .9em; }
  pre { background: #0f172a; color: #e2e8f0; padding: 1rem; border-radius: 8px; overflow-x: auto; }
  pre code { background: none; color: inherit; }
  table { width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: .92rem; }
  th, td { border: 1px solid #cbd5e1; padding: .5rem .65rem; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; color: #0f172a; }
  ul { padding-left: 1.4rem; }
  hr { border: none; border-top: 1px solid #e2e8f0; margin: 2rem 0; }
  @media print { body { background: #fff; padding: 0; } main { box-shadow: none; border: none; padding: 0; max-width: none; } }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

export function buildBibTeX(paper: ReportPaper, meta?: PaperMeta | null): string {
  const rawTitle = (paper.title || paper.fileName || "Untitled Paper").replace(/[{}]/g, "");
  const authors = meta?.authors?.length ? meta.authors.join(" and ") : "Unknown";
  const year = meta?.year || (paper.createdAt ? new Date(paper.createdAt).getFullYear() : new Date().getFullYear());
  const firstAuthor = (meta?.authors?.[0] || "paper").split(/[\s,]+/)[0].replace(/[^a-zA-Z0-9]/g, "") || "paper";
  const key = `${firstAuthor}${year}`;
  const fields: string[] = [
    `  title = {${rawTitle}}`,
    `  author = {${authors}}`,
    `  year = {${year}}`,
  ];
  if (meta?.journal) fields.push(`  journal = {${meta.journal}}`);
  if (meta?.doi) fields.push(`  doi = {${meta.doi}}`);
  if (meta?.arxivId) {
    fields.push(`  eprint = {${meta.arxivId}}`);
    fields.push(`  archivePrefix = {arXiv}`);
  }
  if (meta?.sourceUrl) fields.push(`  url = {${meta.sourceUrl}}`);
  const entryType = meta?.journal ? "article" : "misc";
  return `@${entryType}{${key},\n${fields.join(",\n")}\n}`;
}

export function buildJsonExport(
  paper: ReportPaper,
  analyses: ReportAnalysis[],
  extras: ReportExtras = {}
): string {
  return JSON.stringify(
    {
      schemaVersion: "2.0",
      exportedAt: new Date().toISOString(),
      paper,
      meta: extras.meta ?? null,
      audit: extras.audit ?? null,
      params: extras.params ?? null,
      analyses: analyses.filter((a) => !a.isOverview),
      overview: analyses.find((a) => a.isOverview || a.direction === "__overview__") ?? null,
      qa: extras.qa ?? [],
    },
    null,
    2
  );
}

export function buildComparisonMarkdown(
  profiles: ComparePaperProfile[],
  synthesis?: string
): string {
  const lines: string[] = [];
  lines.push("# 多论文计算化学方法对比报告");
  lines.push("");
  lines.push(`> CompChem Analyzer · 对比篇数：${profiles.length} · 导出日期：${new Date().toISOString().slice(0, 10)}`);
  lines.push("");
  lines.push("## 概览对比矩阵");
  lines.push("");
  const headers = ["对比维度", ...profiles.map((p) => escapeCell(p.title.slice(0, 32)))];
  lines.push(`| ${headers.join(" | ")} |`);
  lines.push(`| ${headers.map(() => "---").join(" | ")} |`);

  const row = (label: string, fn: (p: ComparePaperProfile) => string) => {
    lines.push(`| **${label}** | ${profiles.map((p) => escapeCell(fn(p) || "—")).join(" | ")} |`);
  };

  const scanned = (p: ComparePaperProfile, ...keys: string[]) =>
    p.meta?.preScan
      ? describeSettings(p.meta.preScan).filter((s) => keys.includes(s.key)).flatMap((s) => s.values).join("、")
      : "";
  row("可复现性评分", (p) => (p.audit ? `${p.audit.overallScore}/100 (${p.audit.grade})` : "未生成"));
  row("研究体系", (p) => p.params?.systemStudied || "—");
  row("研究方向", (p) => p.directions.join("、"));
  row("计算软件", (p) => p.params?.software?.join("、") || scanned(p, "software") || "—");
  row("泛函 / 理论层级", (p) => p.params?.functionals?.join("、") || scanned(p, "functionals") || "—");
  row("色散修正", (p) => p.params?.dispersion?.join("、") || scanned(p, "dispersion") || "—");
  row("基组 / 截断能", (p) => p.params?.basisOrCutoff?.join("、") || scanned(p, "basisSets", "cutoffEvValues", "cutoffRyValues") || "—");
  row("k 点网格", (p) => p.params?.kPoints?.join("、") || scanned(p, "kPointMeshes", "kPointSpacings") || "—");
  row("力场 / 机器学习势", (p) => p.params?.forceFieldsOrPotentials?.join("、") || scanned(p, "forceFields", "mlPotentials") || "—");
  row("溶剂模型", (p) => p.params?.solvation?.join("、") || scanned(p, "solvationModels", "solvents") || "—");
  row("系综 / 条件", (p) => p.params?.ensemblesAndConditions?.join("、") || "—");
  row("收敛标准", (p) => p.params?.convergenceCriteria?.join("、") || "—");
  row("数值核验", (p) => (p.audit ? `${p.audit.grounding.verifiedCount}/${p.audit.grounding.totalChecked}` : "—"));
  row("开放科学链接", (p) => (p.params?.openScienceLinks?.length ? `${p.params.openScienceLinks.length} 处` : "未检出"));
  lines.push("");

  if (synthesis) {
    lines.push("## AI 交叉综合评述");
    lines.push("");
    lines.push(synthesis.trim());
    lines.push("");
  }

  lines.push("---");
  lines.push("*本对比报告由 CompChem Analyzer 生成。*");
  return lines.join("\n");
}

/** 导出时生成安全文件名。 */
export function reportFileName(paper: ReportPaper, ext: "md" | "html" | "json" | "bib" | "csv" = "md"): string {
  const base = safeSlug(paper.title || paper.fileName || "compchem-report");
  const suffix = ext === "md" ? "-解析报告.md" : ext === "html" ? "-解析报告.html" : ext === "bib" ? ".bib" : ext === "csv" ? "-参数表.csv" : "-解析数据.json";
  return `${base}${suffix}`;
}
