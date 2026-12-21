import { describe, expect, it } from "vitest";
import {
  buildPaperExcerpt,
  cleanExtractedText,
  detectPaperSections,
  looksScannedOrEmpty,
  mergeWithSupplement,
  parseDoi,
  retrieveRelevantPassages,
} from "./paperText";

describe("cleanExtractedText", () => {
  it("折叠多余空行、修复双栏断字连字符与连字字符", () => {
    expect(cleanExtractedText("a\r\n\r\n\r\n  b\t c ")).toBe("a\n\n b c");
    expect(cleanExtractedText("func-\ntional and ﬁrst-principles ﬂow")).toBe("functional and first-principles flow");
  });
});

describe("buildPaperExcerpt", () => {
  it("短文本原样返回", () => {
    const text = "Short paper about DFT ".repeat(10);
    expect(buildPaperExcerpt(text, 18_000)).toBe(text.trim());
  });

  it("长文本时保留方法、结论与 SI 窗口", () => {
    const filler = "Introduction background discussion ".repeat(600);
    const main = [
      "Title: A DFT Study of Adsorption",
      "Abstract: We study CO2 adsorption with DFT.",
      filler,
      "2. Computational Methods\nPeriodic DFT with PBE-D3, 520 eV cutoff, 2x2x2 k-point grid. METHODS_MARKER_XYZ",
      "3. Results and Discussion\nAdsorption energy -0.34 eV at the amine site. RESULTS_MARKER_XYZ",
      "4. Conclusions\nAmine functionalization improves low-pressure affinity. CONCLUSION_MARKER_XYZ",
      "References\n[1] Someone 2020.",
    ].join("\n\n");
    const merged = mergeWithSupplement(main, "S1. Extra VASP INCAR settings SI_MARKER_999", "si.pdf");
    const excerpt = buildPaperExcerpt(merged, 12_000);
    expect(excerpt).toContain("METHODS_MARKER_XYZ");
    expect(excerpt).toContain("CONCLUSION_MARKER_XYZ");
    expect(excerpt).toContain("SI_MARKER_999");

    const sections = detectPaperSections(merged);
    expect(sections.map((s) => s.key)).toEqual(expect.arrayContaining(["methods", "results", "conclusion", "si"]));
  });

  it("按方向关键词加权时，含目标方向的片段优先入选", () => {
    const fillerA = "Monte Carlo sampling discussion ".repeat(500);
    const fillerB = "General background text ".repeat(500);
    const target = "Molecular Dynamics diffusion coefficient Einstein relation TARGET_MD_MARKER";
    const text = `Title: Mixed methods paper\nAbstract: DFT and MD.\n\n${fillerA}\n\n${target}\n\n${fillerB}\n\n${"More results ".repeat(800)}`;
    const excerpt = buildPaperExcerpt(text, 6_000, ["Molecular Dynamics", "diffusion"]);
    expect(excerpt).toContain("TARGET_MD_MARKER");
  });
});

describe("retrieveRelevantPassages / parseDoi", () => {
  it("支持中文提问跨语言检索英文计算化学片段并带页码", () => {
    const filler = "General crystallographic discussion paragraph. ".repeat(350);
    const text = `[Page 1]\n${filler}\n\n[Page 4]\nSCF convergence threshold was set to 1e-6 eV and ionic force tolerance 1e-4 eV/Angstrom.\n\n[Page 8]\n${filler}`;
    const hits = retrieveRelevantPassages(text, "这篇论文的收敛标准是多少？", { topK: 3, chunkSize: 600, budget: 2_500 });
    expect(hits.some((h) => h.snippet.includes("1e-6 eV"))).toBe(true);
    expect(hits.some((h) => h.label.includes("4"))).toBe(true);
  });

  it("正确解析 DOI 与 doi.org 链接", () => {
    expect(parseDoi("10.1021/acs.jctc.3c00001")).toBe("10.1021/acs.jctc.3c00001");
    expect(parseDoi("https://doi.org/10.1038/s41586-024-00001-x.")).toBe("10.1038/s41586-024-00001-x");
    expect(parseDoi("doi: 10.1002/jcc.27000")).toBe("10.1002/jcc.27000");
    expect(parseDoi("not-a-doi")).toBeNull();
  });
});

describe("looksScannedOrEmpty", () => {
  it("空白/极短文本判定为不可用", () => {
    expect(looksScannedOrEmpty("")).toBe(true);
    expect(looksScannedOrEmpty("only a few words here")).toBe(true);
    expect(looksScannedOrEmpty("word ".repeat(100))).toBe(false);
  });
});
