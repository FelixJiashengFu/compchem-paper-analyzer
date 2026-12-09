import { describe, expect, it } from "vitest";
import { buildMarkdownReport, reportFileName } from "../shared/buildReport";
import {
  __resetLocalStoreForTests,
  localCreateAnalyses,
  localCreatePaper,
  localDeletePaper,
  localGetAnalysesByPaperId,
  localGetPapersByUserId,
} from "./localStore";

describe("buildMarkdownReport", () => {
  it("总览排第一并包含摘要、目录与章节正文", () => {
    const md = buildMarkdownReport(
      { title: "DFT Study", abstract: "We did DFT.", keywords: ["DFT", "MD"], fileName: "a.pdf", createdAt: "2026-01-02" },
      [
        { direction: "DFT", directionCn: "密度泛函", summary: "s", content: "DFT body", status: "completed" },
        { direction: "__overview__", directionCn: "总览与批判", summary: "o", content: "Overview body", status: "completed", isOverview: true },
        { direction: "MD", directionCn: "分子动力学", summary: "m", content: null, status: "pending" },
      ]
    );
    expect(md).toContain("# DFT Study");
    expect(md).toContain("We did DFT.");
    expect(md.indexOf("Overview body")).toBeLessThan(md.indexOf("DFT body"));
    expect(md).toContain("未完成章节");
    expect(md).toContain("分子动力学");
  });

  it("文件名做了非法字符清洗", () => {
    expect(reportFileName({ title: 'A/B: C?"<>|' })).not.toMatch(/[\\/:*?"<>|]/);
    expect(reportFileName({})).toContain("解析报告");
  });
});

describe("localStore（本地模式内存存储）", () => {
  it("论文/章节的增查删与排序", () => {
    __resetLocalStoreForTests();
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
    const analyses = localGetAnalysesByPaperId(pid);
    expect(analyses.map((a) => a.direction)).toEqual(["__overview__", "MD"]); // 总览在前
    expect(localGetPapersByUserId(1)).toHaveLength(1);

    localDeletePaper(pid);
    expect(localGetPapersByUserId(1)).toHaveLength(0);
    expect(localGetAnalysesByPaperId(pid)).toHaveLength(0); // 级联删章节
  });
});
