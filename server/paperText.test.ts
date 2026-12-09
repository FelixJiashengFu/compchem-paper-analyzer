import { describe, expect, it } from "vitest";
import { buildPaperExcerpt, cleanExtractedText, looksScannedOrEmpty } from "./paperText";

describe("cleanExtractedText", () => {
  it("折叠多余空行与空白", () => {
    expect(cleanExtractedText("a\r\n\r\n\r\n  b\t c ")).toBe("a\n\n b c");
  });
});

describe("buildPaperExcerpt", () => {
  it("短文本原样返回", () => {
    const text = "Short paper about DFT ".repeat(10);
    expect(buildPaperExcerpt(text, 18_000)).toBe(text.trim());
  });

  it("长文本时保留后半部分的方法与结论（不再只截开头）", () => {
    const filler = "Introduction background discussion ".repeat(600); // ~20k
    const text = [
      "Title: A DFT Study of Adsorption",
      "Abstract: We study CO2 adsorption with DFT.",
      filler,
      "Computational Methods: Periodic DFT with PBE-D3, 520 eV cutoff, 2x2x2 k-point grid. METHODS_MARKER_XYZ",
      "Results and Discussion: Adsorption energy -0.34 eV at the amine site. RESULTS_MARKER_XYZ",
      "Conclusions: Amine functionalization improves low-pressure affinity. CONCLUSION_MARKER_XYZ",
      "References\n[1] Someone 2020.",
    ].join("\n\n");
    expect(text.length).toBeGreaterThan(18_000);

    const excerpt = buildPaperExcerpt(text, 10_000);
    expect(excerpt.length).toBeLessThanOrEqual(10_500);
    expect(excerpt).toContain("METHODS_MARKER_XYZ");
    expect(excerpt).toContain("CONCLUSION_MARKER_XYZ");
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

describe("looksScannedOrEmpty", () => {
  it("空白/极短文本判定为不可用", () => {
    expect(looksScannedOrEmpty("")).toBe(true);
    expect(looksScannedOrEmpty("only a few words here")).toBe(true);
    expect(looksScannedOrEmpty("word ".repeat(100))).toBe(false);
  });
});
