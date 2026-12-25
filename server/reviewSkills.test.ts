import { describe, expect, it } from "vitest";
import { reviewSkills, skillCatalog } from "../shared/reviewSkills";
import { mergeWithSupplement } from "./paperText";

const md = "compchem-md";
const dft = "compchem-periodic-dft";

describe("method review", () => {
  it("exports a serializable catalog and bilingual manual checklists", () => {
    expect(JSON.parse(JSON.stringify(skillCatalog))).toEqual(skillCatalog);
    expect(skillCatalog).toHaveLength(10);
    const ids = skillCatalog.map(skill => skill.id);
    const result = reviewSkills("", ids);
    expect(result.map(item => item.id)).toEqual(ids);
    for (const review of result) {
      expect(review.checks).toHaveLength(5);
      for (const check of review.checks) {
        expect(check.question).toMatch(/[\u4e00-\u9fff]/);
        expect(check.questionEn).toMatch(/[A-Za-z]/);
        expect(check.evidence).toBeNull();
        expect(check.source).toBeNull();
      }
    }
  });

  it.each([
    [
      "periodic-dft",
      "VASP calculations used ENCUT = 500 eV.",
      "周期性密度泛函计算采用截断能 500 eV。",
      "Plane-wave cutoff",
    ],
    [
      "molecular-qc",
      "We used ORCA with def2-TZVP.",
      "分子量子化学计算采用三重ζ基组。",
      "Level of theory",
    ],
    [
      "md",
      "The GROMACS time step was 2 fs.",
      "分子动力学采用 1 fs 时间步长。",
      "Integration",
    ],
    [
      "free-energy",
      "Umbrella sampling used 20 windows.",
      "伞形采样共用 20 个窗口。",
      "Bias schedule",
    ],
    [
      "mlip",
      "NequIP force RMSE was 0.08 eV/Å.",
      "机器学习势的力误差为 0.12 eV/Å。",
      "Error definition",
    ],
    [
      "spectroscopy",
      "TD-DFT used 50 singlet roots.",
      "计算了 15 个激发态。",
      "State coverage",
    ],
    [
      "gcmc",
      "Fugacity for GCMC was obtained with Peng-Robinson.",
      "巨正则蒙特卡罗模拟给出了逸度。",
      "Reservoir",
    ],
    [
      "transition-state",
      "The transition state had one imaginary frequency.",
      "过渡态出现一个虚频。",
      "Unstable mode",
    ],
    [
      "electrocatalysis",
      "OER electrocatalysis used the CHE model and VASPsol with dipole correction.",
      "电催化计算采用计算氢电极（CHE）和偶极校正。",
      "Potential model",
    ],
    [
      "qmmm",
      "QM/MM used electrostatic embedding with link atoms and MM-PBSA.",
      "量子力学/分子力学采用静电嵌入和连接原子。",
      "Partition & embedding",
    ],
  ])(
    "finds literal %s passages in English and Chinese",
    (suffix, en, zh, label) => {
      for (const text of [en, zh]) {
        const review = reviewSkills(text, []).find(
          skill => skill.id === "compchem-" + suffix
        );
        expect(
          review?.checks.find(check => check.labelEn === label)?.evidence
        ).toBe(text);
      }
    }
  );

  it("preserves manual order, drops duplicate IDs and rejects unknown names", () => {
    expect(reviewSkills("We used ORCA.", [md, dft, md]).map(r => r.id)).toEqual(
      [md, dft]
    );
    expect(() => reviewSkills("", ["fake"])).toThrow(RangeError);
  });

  it("keeps SI pages separate and removes reference lists and filenames from consideration", () => {
    const main =
      "[Page 9]\n2. Computational Methods\nVASP was used.\nReferences\n[1] A study of excited states by TD-DFT.";
    const text = mergeWithSupplement(
      main,
      "[Page 1]\nENCUT = 550 eV.\nReferences\nOpenMM protocol.",
      "GROMACS.pdf"
    );
    const reviews = reviewSkills(text);
    expect(reviews.map(r => r.id)).toEqual([dft]);
    expect(
      reviews[0].checks.find(c => c.labelEn === "Plane-wave cutoff")
    ).toMatchObject({
      evidence: "ENCUT = 550 eV.",
      source: "SI · p. 1",
    });
    const noPage = reviewSkills(mergeWithSupplement(main, "ENCUT = 550 eV."));
    expect(noPage[0].checks.find(c => c.evidence)?.source).toBe("SI");
  });

  it("prefers methods over introduction, and keeps exact PDF line breaks", () => {
    const text =
      "[Page 1] Introduction\nPrevious MD employed a 5 fs step.\n[Page 3]\n2. Methods\nWe used a time\r\nstep of 1.5 fs.";
    const result = reviewSkills(text)[0];
    expect(result.checks.find(c => c.labelEn === "Integration")).toMatchObject({
      source: "Main · p. 3 · Methods",
      evidence: "We used a time\r\nstep of 1.5 fs.",
    });
  });

  it("keeps page labels when a supplement starts with its own title", () => {
    const text = mergeWithSupplement(
      "VASP",
      "[Page S2]\nSupporting Information\n平面波截断为 500 eV。"
    );
    expect(
      reviewSkills(text)[0].checks.find(c => c.labelEn === "Plane-wave cutoff")
    ).toMatchObject({
      evidence: "平面波截断为 500 eV。",
      source: "SI · p. S2",
    });
  });

  it("ignores obvious denials and soft line breaks in negative text", () => {
    expect(
      reviewSkills(
        "No molecular dynamics was performed. GCMC was not used. 未开展过渡态计算。"
      )
    ).toEqual([]);
    expect(reviewSkills("The Gaussian broadening was 0.2 eV.")).toEqual([]);
    const review = reviewSkills(
      "We used GROMACS but not VASP. The time step was\nnot reported. 未说明时间步长。"
    );
    expect(review.map(r => r.id)).toEqual([md]);
    expect(
      review[0].checks.find(c => c.labelEn === "Integration")?.evidence
    ).toBeNull();
  });

  it.each([
    "Three continuations from the same coordinates and velocities were used.",
    "Standard error was computed over all 30000 trajectory frames.",
    "从同一初始构型出发，用全部存帧估算标准误。",
  ])("finds an SI lead for checking MD uncertainty: %s", line => {
    const paper = mergeWithSupplement("MD simulations in NVT.", line);
    const check = reviewSkills(paper, [md])[0].checks.find(
      item => item.labelEn === "Sampling uncertainty"
    );
    expect(check).toMatchObject({ evidence: line, source: "SI" });
  });

  it("does not assign Monte Carlo moves to an MD production run", () => {
    const text =
      "GCMC used 10000 equilibration cycles. Molecular dynamics was run in NVT.";
    const result = reviewSkills(text).find(skill => skill.id === md);
    expect(
      result?.checks.find(check => check.labelEn === "Sampling duration")
        ?.evidence
    ).toBeNull();
  });

  it("bounds evidence from a long source without introducing extraneous text", () => {
    const text =
      "abcdef ".repeat(75) +
      "molecular dynamics used a time step of 1 fs " +
      "other ".repeat(1000);
    const quote = reviewSkills(text)[0].checks.find(
      c => c.labelEn === "Integration"
    )?.evidence;
    expect(quote).toContain("time step");
    expect(quote!.length).toBeLessThanOrEqual(240);
    expect(text).toContain(quote);
  });
});
