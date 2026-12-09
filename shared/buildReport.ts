/**
 * 把一篇论文的全部解析结果拼成可下载/可打印的 Markdown 报告。
 * 前端（导出按钮）与测试共用同一实现，保证所见即所得。
 */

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
  /** 总览章节以该标记区分，便于排在最前。 */
  isOverview?: boolean;
}

function fmtDate(d: ReportPaper["createdAt"]): string {
  if (!d) return "";
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function buildMarkdownReport(paper: ReportPaper, analyses: ReportAnalysis[]): string {
  const title = paper.title || paper.fileName || "未命名论文";
  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push("");
  lines.push("> CompChem Analyzer · 计算化学论文深度解析报告");
  const date = fmtDate(paper.createdAt);
  if (date) lines.push(`> 生成日期：${date}`);
  if (paper.fileName) lines.push(`> 来源文件：${paper.fileName}`);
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
  if (overview) lines.push(`1. ${overview.directionCn || "总览与批判"}`);
  rest.forEach((a, i) => {
    lines.push(`${(overview ? i + 2 : i + 1)}. ${a.directionCn || a.direction}（${a.direction}）`);
  });
  lines.push("");

  const section = (a: ReportAnalysis) => {
    lines.push(`## ${a.directionCn || a.direction}${a.directionCn && a.direction !== a.directionCn ? `（${a.direction}）` : ""}`);
    lines.push("");
    if (a.summary) {
      lines.push(`> ${a.summary}`);
      lines.push("");
    }
    lines.push((a.content ?? "").trim());
    lines.push("");
  };

  if (overview) section(overview);
  rest.forEach(section);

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

/** 导出时生成安全文件名。 */
export function reportFileName(paper: ReportPaper): string {
  const base = (paper.title || paper.fileName || "compchem-report")
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "compchem-report"}-解析报告.md`;
}
