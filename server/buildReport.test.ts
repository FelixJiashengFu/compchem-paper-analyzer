import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildBibTeX,
  buildComparisonMarkdown,
  buildHtmlReport,
  buildJsonExport,
  buildMarkdownReport,
  buildParametersCsv,
  buildParametersLatex,
  reportFileName,
} from "../shared/buildReport";
import {
  __reloadLocalStoreFromDiskForTests,
  __resetLocalStoreForTests,
  localCreateAnalyses,
  localCreatePaper,
  localDeletePaper,
  localGetAnalysesByPaperId,
  localGetPapersByUserId,
  localUpsertAnalysisByDirection,
} from "./localStore";
import { DEMO_AUDIT, DEMO_META, DEMO_PARAMS, DEMO_QA } from "./demoPaper";

describe("buildReport v2.0 exporters", () => {
  it("Markdown 总览排第一并包含审计、参数矩阵、目录与 Q&A", () => {
    const md = buildMarkdownReport(
      { title: "DFT Study", abstract: "We did DFT.", keywords: ["DFT", "MD"], fileName: "a.pdf", createdAt: "2026-01-02" },
      [
        { direction: "DFT", directionCn: "密度泛函", summary: "s", content: "DFT body", status: "completed" },
        { direction: "__overview__", directionCn: "总览与批判", summary: "o", content: "Overview body", status: "completed", isOverview: true },
        { direction: "MD", directionCn: "分子动力学", summary: "m", content: null, status: "pending" },
      ],
      { meta: DEMO_META, params: DEMO_PARAMS, audit: DEMO_AUDIT, qa: DEMO_QA }
    );
    expect(md).toContain("# DFT Study");
    expect(md).toContain("可复现性与科学规范审计");
    expect(md).toContain("计算参数与定量结果矩阵");
    expect(md).toContain("追问对话记录");
    expect(md.indexOf("Overview body")).toBeLessThan(md.indexOf("DFT body"));
    expect(md).toContain("未完成章节");
  });

  it("独立 HTML 报告安全转义 XSS，BibTeX/CSV/LaTeX/JSON/对比报告格式正确", () => {
    const html = buildHtmlReport(
      { title: "<script>alert(1)</script> DFT" },
      [{ direction: "DFT", directionCn: "DFT", content: "Safe **bold** and <img onerror=x src=y>", status: "completed" }]
    );
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>bold</strong>");

    const bib = buildBibTeX(
      { title: "UiO-66 Study", createdAt: "2026-01-01" },
      { ...DEMO_META, doi: "10.1021/test.1", journal: "JCTC", year: 2026 }
    );
    expect(bib).toContain("@article{");
    expect(bib).toContain("doi = {10.1021/test.1}");

    expect(buildParametersCsv(DEMO_PARAMS.parameters)).toContain('"VASP 6.3"');
    expect(buildParametersLatex(DEMO_PARAMS.parameters)).toContain("\\toprule");
    expect(JSON.parse(buildJsonExport({ title: "T" }, [], { audit: DEMO_AUDIT })).schemaVersion).toBe("2.0");

    const cmp = buildComparisonMarkdown([
      { id: 1, title: "Paper A", fileName: "a.pdf", status: "completed", abstract: "", keywords: [], directions: ["DFT"], createdAt: "", meta: DEMO_META, params: DEMO_PARAMS, audit: DEMO_AUDIT },
      { id: 2, title: "Paper B", fileName: "b.pdf", status: "completed", abstract: "", keywords: [], directions: ["MD"], createdAt: "", meta: DEMO_META, params: DEMO_PARAMS, audit: DEMO_AUDIT },
    ], "Synthesis text");
    expect(cmp).toContain("Paper A");
    expect(cmp).toContain("Synthesis text");

    expect(reportFileName({ title: 'A/B: C?"<>|' })).not.toMatch(/[\\/:*?"<>|]/);
    expect(reportFileName({}, "bib")).toMatch(/\.bib$/);
  });
});

describe("localStore（内存 + 原子磁盘持久化）", () => {
  it("论文/章节增查删、upsert 与重启重载一致", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "compchem-store-"));
    const storeFile = path.join(tmpDir, "store.json");
    try {
      __resetLocalStoreForTests(storeFile);
      const pid = localCreatePaper({
        userId: 1,
        fileKey: "k",
        fileUrl: "u",
        fileName: "demo.pdf",
        status: "completed",
      } as never);
      localCreateAnalyses([
        { paperId: pid, direction: "MD", directionCn: "分子动力学", summary: null, content: "md", status: "completed", orderIndex: 1 } as never,
        { paperId: pid, direction: "__overview__", directionCn: "总览与批判", summary: null, content: "ov", status: "completed", orderIndex: -1 } as never,
      ]);
      localUpsertAnalysisByDirection(pid, "__audit__", { directionCn: "审计", content: "{}", status: "completed", orderIndex: -98 });
      localUpsertAnalysisByDirection(pid, "__audit__", { directionCn: "审计", content: '{"ok":true}', status: "completed", orderIndex: -98 });

      // Simulate process restart
      __reloadLocalStoreFromDiskForTests();
      const analyses = localGetAnalysesByPaperId(pid);
      expect(analyses.find((a) => a.direction === "__audit__")?.content).toBe('{"ok":true}');
      expect(localGetPapersByUserId(1)).toHaveLength(1);

      localDeletePaper(pid);
      __reloadLocalStoreFromDiskForTests();
      expect(localGetPapersByUserId(1)).toHaveLength(0);
      expect(localGetAnalysesByPaperId(pid)).toHaveLength(0);
    } finally {
      __resetLocalStoreForTests(null);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
