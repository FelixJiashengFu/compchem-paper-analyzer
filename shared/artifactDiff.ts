/**
 * Zero-dependency Paper-vs-Artifact Cross-Audit Engine.
 *
 * Compares claims extracted from the paper (+ SI) against real computational
 * input/output/structure files (VASP, QE, LAMMPS, GROMACS, CP2K, Gaussian, ORCA,
 * POSCAR, CIF, XYZ).
 */

import type {
  ArtifactDiffItem,
  ArtifactDiffReport,
  CompChemPreScan,
  EvidenceRef,
  ParsedArtifact,
} from "./compchemTypes";
import { PHYS_CONST } from "./compchemCalc";
import { canonicalBasis, functionalInfo } from "./methodKeywords";
import { usedMethods } from "./settings";

function normFunc(name: string): string {
  return (functionalInfo(name)?.name ?? name)
    .toLowerCase()
    .replace(/[-_\s()]/g, "");
}

function normMesh(mesh: string): string {
  return mesh.replace(/\s*[x×]\s*/gi, "×").trim();
}

function normDisp(disp: string): string {
  const s = disp.trim();
  if (/d3\s*\(\s*bj\s*\)|gd3bj|d3bj/i.test(s)) return "D3(BJ)";
  if (/d3\s*\(\s*(?:0|zero)\s*\)|d3zero/i.test(s)) return "D3(0)";
  if (/d3/i.test(s)) return "D3 (unspecified)";
  if (/d4/i.test(s)) return "D4";
  if (/d2/i.test(s)) return "D2";
  if (/ts|tkatchenko/i.test(s)) return "TS";
  if (/mbd/i.test(s)) return "MBD";
  return s;
}

function collectValues<T>(artifacts: ParsedArtifact[], pick: (a: ParsedArtifact) => T | undefined): Array<{ value: T; file: string }> {
  const res: Array<{ value: T; file: string }> = [];
  for (const a of artifacts) {
    const v = pick(a);
    if (v !== undefined && v !== null && v !== "") res.push({ value: v, file: a.filename });
  }
  return res;
}

export function comparePaperWithArtifacts(
  rawScan: CompChemPreScan,
  artifacts: ParsedArtifact[]
): ArtifactDiffReport {
  const preScan = usedMethods(rawScan);
  const items: ArtifactDiffItem[] = [];
  const ev = preScan.evidence ?? {};

  const add = (item: ArtifactDiffItem) => items.push(item);

  // 1. Artifact self-issues (abnormal termination, imaginary frequencies, parity, MIC)
  for (const a of artifacts) {
    for (const issue of a.issues) {
      add({
        field: `issue:${issue.code}`,
        label: issue.title,
        status: "artifact_issue",
        artifactValue: a.format,
        artifactFile: a.filename,
        detail: `${a.filename}: ${issue.detail}`,
      });
    }
  }

  // 2. Software
  const paperSw = preScan.software.map((s) => s.name);
  const artSw = collectValues(artifacts, (a) => a.software);
  if (paperSw.length || artSw.length) {
    const artNames = Array.from(new Set(artSw.map((x) => x.value)));
    if (paperSw.length && artNames.length) {
      const overlap = artNames.some((s) => paperSw.includes(s));
      add({
        field: "software",
        label: "计算软件",
        status: overlap ? "match" : "mismatch",
        paperValue: paperSw.join("、"),
        artifactValue: artNames.join("、"),
        artifactFile: artSw[0].file,
        detail: overlap
          ? `文件软件（${artNames.join("、")}）与正文一致。`
          : `正文声称 ${paperSw.join("、")}，但提交文件属于 ${artNames.join("、")}。`,
        evidence: preScan.software.find((s) => s.evidence)?.evidence,
      });
    } else if (paperSw.length) {
      add({
        field: "software",
        label: "计算软件",
        status: "paper_only",
        paperValue: paperSw.join("、"),
        detail: `正文提及 ${paperSw.join("、")}，但上传文件中未识别到对应软件标签。`,
        evidence: preScan.software.find((s) => s.evidence)?.evidence,
      });
    }
  }

  // 3. Functional
  const paperFuncs = preScan.functionals.map((f) => f.name);
  const artFuncs = collectValues(artifacts, (a) => a.functional);
  if (paperFuncs.length || artFuncs.length) {
    const artVals = Array.from(new Set(artFuncs.map((x) => x.value)));
    if (paperFuncs.length && artVals.length) {
      const pNorm = new Set(paperFuncs.map(normFunc));
      const allMatch = artVals.every((v) => pNorm.has(normFunc(v)));
      add({
        field: "functional",
        label: "交换关联泛函",
        status: allMatch ? "match" : "mismatch",
        paperValue: paperFuncs.join(" / "),
        artifactValue: artVals.join(" / "),
        artifactFile: artFuncs.map((x) => x.file).join(", "),
        detail: allMatch
          ? `文件泛函（${artVals.join(" / ")}）与论文声明一致。`
          : `论文声称泛函为 ${paperFuncs.join(" / ")}，但文件实际使用 ${artVals.join(" / ")}。`,
        evidence: preScan.functionals.find((f) => f.evidence)?.evidence,
      });
    } else if (paperFuncs.length) {
      add({
        field: "functional",
        label: "交换关联泛函",
        status: "paper_only",
        paperValue: paperFuncs.join(" / "),
        detail: `论文使用 ${paperFuncs.join(" / ")}，所供文件未显式写出泛函（VASP/QE 可能由 POTCAR/UPF 决定）。`,
        evidence: preScan.functionals.find((f) => f.evidence)?.evidence,
      });
    } else {
      add({
        field: "functional",
        label: "交换关联泛函",
        status: "artifact_only",
        artifactValue: artVals.join(" / "),
        artifactFile: artFuncs[0].file,
        detail: `文件明确设置了泛函 ${artVals.join(" / ")}，论文正文未检测到对应名称。`,
      });
    }
  }

  // 4. Dispersion
  const paperDisp = preScan.dispersion.map((d) => normDisp(d.name));
  const artDisp = collectValues(artifacts, (a) => (a.dispersion ? normDisp(a.dispersion) : undefined));
  if (paperDisp.length || artDisp.length) {
    const artVals = Array.from(new Set(artDisp.map((x) => x.value)));
    if (paperDisp.length && artVals.length) {
      const ok = artVals.some(
        (ad) =>
          paperDisp.includes(ad) ||
          (paperDisp.includes("D3 (unspecified)") && /^D3\(/.test(ad)) ||
          (ad === "D3 (unspecified)" && paperDisp.some((pd) => /^D3\(/.test(pd)))
      );
      add({
        field: "dispersion",
        label: "色散修正（vdW）",
        status: ok ? "match" : "mismatch",
        paperValue: paperDisp.join(" / "),
        artifactValue: artVals.join(" / "),
        artifactFile: artDisp[0].file,
        detail: ok
          ? paperDisp.includes("D3 (unspecified)") && artVals.some((v) => /^D3\(/.test(v))
            ? `论文仅写 D3，文件补充明确阻尼形式为 ${artVals.join(" / ")}。`
            : `色散修正（${artVals.join(" / ")}）一致。`
          : `论文声称 ${paperDisp.join(" / ")}，文件设置为 ${artVals.join(" / ")}。`,
        evidence: preScan.dispersion.find((d) => d.evidence)?.evidence,
      });
    } else if (paperDisp.length) {
      // Check if an electronic-structure input file exists without dispersion tag
      const dftInputs = artifacts.filter((a) =>
        ["vasp-incar", "qe-pw", "gaussian-gjf", "orca-inp", "cp2k-inp"].includes(a.format)
      );
      const hasInputWithoutDisp = dftInputs.length > 0 && dftInputs.every((a) => !a.dispersion);
      add({
        field: "dispersion",
        label: "色散修正（vdW）",
        status: hasInputWithoutDisp ? "mismatch" : "paper_only",
        paperValue: paperDisp.join(" / "),
        artifactFile: dftInputs[0]?.filename,
        detail: hasInputWithoutDisp
          ? `论文声称使用 ${paperDisp.join(" / ")}，但输入文件（${dftInputs.map((a) => a.filename).join(", ")}）未开启色散修正！`
          : `论文声称 ${paperDisp.join(" / ")}，所供文件未包含色散设置。`,
        evidence: preScan.dispersion.find((d) => d.evidence)?.evidence,
      });
    } else {
      add({
        field: "dispersion",
        label: "色散修正（vdW）",
        status: "artifact_only",
        artifactValue: artVals.join(" / "),
        artifactFile: artDisp[0].file,
        detail: `文件开启了色散修正 ${artVals.join(" / ")}，但论文正文未提及。`,
      });
    }
  }

  // 5. Plane-wave Cutoff (eV / Ry unified)
  const paperCutEv = [
    ...preScan.cutoffEvValues,
    ...preScan.cutoffRyValues.map((r) => Number((r * PHYS_CONST.RYDBERG_TO_EV).toFixed(1))),
  ];
  const artCutEv = collectValues(artifacts, (a) =>
    a.cutoffEv !== undefined
      ? a.cutoffEv
      : a.cutoffRy !== undefined
        ? Number((a.cutoffRy * PHYS_CONST.RYDBERG_TO_EV).toFixed(1))
        : undefined
  );
  if (paperCutEv.length || artCutEv.length) {
    if (paperCutEv.length && artCutEv.length) {
      const ok = artCutEv.every((ac) => paperCutEv.some((pc) => Math.abs(pc - ac.value) <= 3));
      add({
        field: "cutoff",
        label: "平面波截断能",
        status: ok ? "match" : "mismatch",
        paperValue: `${preScan.cutoffEvValues.map((v) => `${v} eV`).concat(preScan.cutoffRyValues.map((v) => `${v} Ry`)).join(" / ")}`,
        artifactValue: artCutEv.map((x) => `${x.value} eV`).join(" / "),
        artifactFile: artCutEv.map((x) => x.file).join(", "),
        detail: ok
          ? "文件截断能与论文一致。"
          : `论文截断能为 ${paperCutEv.join("/")} eV，而文件设置为 ${artCutEv.map((x) => `${x.value} eV (${x.file})`).join("、")}。`,
        evidence: ev.cutoffEvValues ?? ev.cutoffRyValues,
      });
    } else if (paperCutEv.length) {
      add({
        field: "cutoff",
        label: "平面波截断能",
        status: "paper_only",
        paperValue: `${paperCutEv.join(" / ")} eV`,
        detail: "论文给出截断能，所供文件中未包含截断能参数。",
        evidence: ev.cutoffEvValues ?? ev.cutoffRyValues,
      });
    } else {
      add({
        field: "cutoff",
        label: "平面波截断能",
        status: "artifact_only",
        artifactValue: `${artCutEv.map((x) => `${x.value} eV`).join(" / ")}`,
        artifactFile: artCutEv[0].file,
        detail: `文件设置了截断能 ${artCutEv[0].value} eV，论文未披露该数值。`,
      });
    }
  }

  // 6. k-point mesh
  const paperK = preScan.kPointMeshes.map(normMesh);
  const artK = collectValues(artifacts, (a) => (a.kPointMesh ? normMesh(a.kPointMesh) : undefined));
  if (paperK.length || artK.length) {
    if (paperK.length && artK.length) {
      const ok = artK.every((ak) => paperK.includes(ak.value));
      add({
        field: "kpoints",
        label: "k 点网格",
        status: ok ? "match" : "mismatch",
        paperValue: paperK.join(" / "),
        artifactValue: artK.map((x) => x.value).join(" / "),
        artifactFile: artK.map((x) => x.file).join(", "),
        detail: ok
          ? `k 点网格（${artK.map((x) => x.value).join(" / ")}）一致。`
          : `论文为 ${paperK.join(" / ")}，文件为 ${artK.map((x) => x.value).join(" / ")}。`,
        evidence: ev.kPointMeshes,
      });
    } else if (paperK.length) {
      add({
        field: "kpoints",
        label: "k 点网格",
        status: "paper_only",
        paperValue: paperK.join(" / "),
        detail: "论文提及 k 点网格，上传文件未包含 KPOINTS/K_POINTS。",
        evidence: ev.kPointMeshes,
      });
    } else {
      add({
        field: "kpoints",
        label: "k 点网格",
        status: "artifact_only",
        artifactValue: artK.map((x) => x.value).join(" / "),
        artifactFile: artK[0].file,
        detail: `文件使用 k 点网格 ${artK.map((x) => x.value).join(" / ")}，论文未披露。`,
      });
    }
  }

  // 7. Structure-vs-kpoints spacing check
  const structs = artifacts.filter((a) => a.structure?.cellLengthsA);
  if (structs.length && paperK.length) {
    const s = structs[0].structure!;
    const [la, lb, lc] = s.cellLengthsA!;
    const m = /^(\d+)\s*×\s*(\d+)\s*×\s*(\d+)$/.exec(paperK[0]);
    if (m) {
      const k = [Number(m[1]), Number(m[2]), Number(m[3])];
      const maxDk = Math.max((2 * Math.PI) / (la * k[0]), (2 * Math.PI) / (lb * k[1]), (2 * Math.PI) / (lc * k[2]));
      add({
        field: "structure-kspacing",
        label: "晶胞与 k 点密度匹配",
        status: maxDk <= 0.06 ? "match" : "artifact_issue",
        paperValue: paperK[0],
        artifactValue: `${la.toFixed(2)}×${lb.toFixed(2)}×${lc.toFixed(2)} Å (Δk_max=${maxDk.toFixed(3)} Å⁻¹)`,
        artifactFile: structs[0].filename,
        detail:
          maxDk <= 0.06
            ? `基于真实晶胞计算的实际最大 k 点间距 Δk = ${maxDk.toFixed(3)} Å⁻¹，采样密度合理。`
            : `按真实晶胞计算，${paperK[0]} 对应的最大 k 点间距高达 ${maxDk.toFixed(3)} Å⁻¹（> 0.06 Å⁻¹），可能采样过稀。`,
        evidence: ev.kPointMeshes,
      });
    }
  }

  // 8. Basis set (molecular QC)
  const localPaperBasis = preScan.basisSets
    .filter((b) => !/^(?:PAW|USPP|NC\/ONCV|GTH)$/.test(b.name))
    .map((b) => canonicalBasis(b.name));
  const artBasis = collectValues(artifacts, (a) => (a.basisSet ? canonicalBasis(a.basisSet) : undefined));
  if (localPaperBasis.length && artBasis.length) {
    const pSet = new Set(localPaperBasis.map((b) => b.toLowerCase()));
    const ok = artBasis.every((ab) => pSet.has(ab.value.toLowerCase()));
    add({
      field: "basisSet",
      label: "局部基组",
      status: ok ? "match" : "mismatch",
      paperValue: localPaperBasis.join(" / "),
      artifactValue: artBasis.map((x) => x.value).join(" / "),
      artifactFile: artBasis.map((x) => x.file).join(", "),
      detail: ok
        ? `基组（${artBasis.map((x) => x.value).join(" / ")}）一致。`
        : `论文声明基组为 ${localPaperBasis.join(" / ")}，但文件使用 ${artBasis.map((x) => x.value).join(" / ")}。`,
      evidence: preScan.basisSets.find((b) => b.evidence)?.evidence,
    });
  }

  // 9. Spin polarization
  const artSpin = collectValues(artifacts, (a) => a.spinPolarized);
  if (artSpin.length && (preScan.hasSpinPolarization || preScan.hasSpinUnpolarizedStatement)) {
    const paperSpin = preScan.hasSpinPolarization;
    const allAgree = artSpin.every((s) => s.value === paperSpin);
    add({
      field: "spinPolarized",
      label: "自旋极化",
      status: allAgree ? "match" : "mismatch",
      paperValue: paperSpin ? "开启（spin-polarized）" : "关闭（restricted/non-spin）",
      artifactValue: artSpin.map((s) => `${s.value ? "ISPIN=2/UKS" : "ISPIN=1/restricted"} (${s.file})`).join(", "),
      artifactFile: artSpin[0].file,
      detail: allAgree
        ? "自旋极化设置与论文一致。"
        : "论文对自旋极化的描述与输入/输出文件中的 ISPIN/nspin/UKS 设置冲突！",
      evidence: ev.hasSpinPolarization ?? ev.hasSpinUnpolarizedStatement,
    });
  }

  // 10. MD parameters (timestep, duration, temperature, ensemble, PBC cutoff)
  const numericCompare = (
    field: string,
    label: string,
    paperNums: number[],
    artItems: Array<{ value: number; file: string }>,
    unit: string,
    tol: number,
    evRef?: EvidenceRef
  ) => {
    if (!paperNums.length && !artItems.length) return;
    if (paperNums.length && artItems.length) {
      const ok = artItems.every((ai) => paperNums.some((p) => Math.abs(p - ai.value) <= tol));
      add({
        field,
        label,
        status: ok ? "match" : "mismatch",
        paperValue: paperNums.map((v) => `${v} ${unit}`).join(" / "),
        artifactValue: artItems.map((x) => `${x.value} ${unit}`).join(" / "),
        artifactFile: artItems.map((x) => x.file).join(", "),
        detail: ok
          ? `${label}与论文声明一致（${artItems.map((x) => `${x.value} ${unit}`).join(" / ")}）。`
          : `论文给出 ${paperNums.join("/")} ${unit}，文件实际为 ${artItems.map((x) => `${x.value} ${unit} (${x.file})`).join("、")}。`,
        evidence: evRef,
      });
    } else if (artItems.length) {
      add({
        field,
        label,
        status: "artifact_only",
        artifactValue: artItems.map((x) => `${x.value} ${unit}`).join(" / "),
        artifactFile: artItems[0].file,
        detail: `文件设置了 ${label} = ${artItems.map((x) => `${x.value} ${unit}`).join(" / ")}，论文未明确提取到。`,
      });
    }
  };

  numericCompare("mdTimestep", "MD 时间步长", preScan.mdTimestepFsValues, collectValues(artifacts, (a) => a.timestepFs), "fs", 0.05, ev.mdTimestepFsValues);
  numericCompare("mdDuration", "MD 模拟时长", preScan.mdDurationNsValues, collectValues(artifacts, (a) => a.mdDurationNs), "ns", 0.05, ev.mdDurationNsValues);
  numericCompare("mdTemp", "模拟温度", preScan.mdTemperatureKValues ?? preScan.temperatureKValues, collectValues(artifacts, (a) => a.temperatureK), "K", 2, ev.mdTemperatureKValues);
  numericCompare("pbcCutoff", "非键截断半径", preScan.pbcCutoffAngstromValues, collectValues(artifacts, (a) => a.pbcCutoffA), "Å", 0.25, ev.pbcCutoffAngstromValues);

  const artEns = collectValues(artifacts, (a) => a.ensemble);
  const paperEns = preScan.ensembles.map((e) => e.name);
  if (paperEns.length && artEns.length) {
    const ok = artEns.every((ae) => paperEns.includes(ae.value));
    add({
      field: "ensemble",
      label: "模拟系综",
      status: ok ? "match" : "mismatch",
      paperValue: paperEns.join(" / "),
      artifactValue: artEns.map((e) => e.value).join(" / "),
      artifactFile: artEns[0].file,
      detail: ok ? "模拟系综与论文一致。" : `论文为 ${paperEns.join(" / ")}，文件设置为 ${artEns.map((e) => e.value).join(" / ")}。`,
      evidence: preScan.ensembles.find((e) => e.evidence)?.evidence,
    });
  }

  return {
    artifacts,
    items,
    summary: {
      matched: items.filter((i) => i.status === "match").length,
      mismatched: items.filter((i) => i.status === "mismatch").length,
      paperOnly: items.filter((i) => i.status === "paper_only").length,
      artifactOnly: items.filter((i) => i.status === "artifact_only").length,
      artifactIssues: items.filter((i) => i.status === "artifact_issue").length,
      totalChecks: items.length,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function renderArtifactDiffMarkdown(report: ArtifactDiffReport): string {
  const { summary, artifacts, items } = report;
  const lines = [
    "## 计算文件解析与 Paper-vs-Input 交叉核查",
    "",
    `已解析 ${artifacts.length} 份文件：一致 ${summary.matched} 项 · **不一致 ${summary.mismatched} 项** · 文件自检异常 ${summary.artifactIssues} 项 · 仅论文 ${summary.paperOnly} 项 · 仅文件 ${summary.artifactOnly} 项。`,
    "",
    "| 核查项 | 状态 | 论文声称 | 实际文件 | 说明 |",
    "|---|---|---|---|---|",
  ];
  const labelOf: Record<ArtifactDiffItem["status"], string> = {
    match: "✅ 一致",
    mismatch: "❌ 不一致",
    artifact_issue: "⚠️ 文件异常",
    paper_only: "📄 仅论文",
    artifact_only: "🗂️ 仅文件",
  };
  const esc = (s?: string) => (s ?? "—").replace(/\|/g, "\\|").replace(/\n/g, " ");
  for (const item of items) {
    lines.push(
      `| ${esc(item.label)} | ${labelOf[item.status]} | ${esc(item.paperValue)} | ${esc(item.artifactValue ? (item.artifactFile ? `${item.artifactValue} (${item.artifactFile})` : item.artifactValue) : item.artifactFile)} | ${esc(item.detail)} |`
    );
  }
  return lines.join("\n");
}
