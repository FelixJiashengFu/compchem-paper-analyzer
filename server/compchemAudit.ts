/**
 * Automated Computational Chemistry Reproducibility & Scientific Sanity Auditor.
 *
 * Pure deterministic domain engine evaluating 6 dimensions:
 *   1. Software & Versions
 *   2. Model & Potential (functional, dispersion, force field, spin, solvation)
 *   3. Numerical Precision (cutoff, k-points, basis set, convergence thresholds)
 *   4. Sampling & PBC (MD timestep, bond constraints, simulation length, PBC min-image)
 *   5. Error & Validation (BSSE/ZPE, error bars/replicates, cross-method checks)
 *   6. Data & Code Availability (repos, SI, open-science identifiers)
 */

import type {
  AuditCheck,
  AuditDimensionScore,
  AuditReport,
  CompChemPreScan,
  QuantitativeResult,
  StructuredParams,
} from "../shared/compchemTypes";
import { verifyNumericGrounding } from "./compchemExtractor";

type DimCategory = AuditCheck["category"];

const DIMENSION_META: Array<{ category: DimCategory; dimensionCn: string; weight: number }> = [
  { category: "Software & Versions", dimensionCn: "软件与版本", weight: 12 },
  { category: "Model & Potential", dimensionCn: "理论模型与势函数", weight: 22 },
  { category: "Numerical Precision", dimensionCn: "数值精度与收敛", weight: 22 },
  { category: "Sampling & PBC", dimensionCn: "采样与周期边界", weight: 16 },
  { category: "Error & Validation", dimensionCn: "误差与验证", weight: 14 },
  { category: "Data & Code", dimensionCn: "数据与代码开放", weight: 14 },
];

export function runCompChemAudit(params: {
  paperText: string;
  preScan: CompChemPreScan;
  structuredParams?: StructuredParams | null;
}): AuditReport {
  const { paperText, preScan, structuredParams } = params;
  const checks: AuditCheck[] = [];

  const hasDft =
    preScan.functionals.length > 0 ||
    preScan.hasPeriodicDft ||
    (structuredParams?.functionals.length ?? 0) > 0;
  const hasMd =
    /\bmolecular\s+dynamics\b|\b(?:ai)?md\s+simulations?\b|分子动力学/i.test(paperText) ||
    preScan.ensembles.some((e) => ["NVT", "NPT", "NVE", "NpH"].includes(e.name)) ||
    preScan.mdTimestepFsValues.length > 0;
  const hasGcmc = preScan.ensembles.some((e) => /GCMC/i.test(e.name));
  const hasMlip = preScan.mlPotentials.length > 0;

  // ---------- 1. Software & Versions ----------
  const softwareList = Array.from(
    new Set([...preScan.software.map((s) => s.name), ...(structuredParams?.software ?? [])])
  );
  if (softwareList.length > 0) {
    checks.push({
      id: "sw-identified",
      category: "Software & Versions",
      title: "明确披露计算软件",
      status: "pass",
      detail: `识别到软件：${softwareList.join("、")}。`,
    });
    const hasVersion = /\b(?:VASP|LAMMPS|GROMACS|ORCA|Gaussian|CP2K|QE|AMBER|OpenMM)\s*v?\d+(?:\.\d+)*/i.test(paperText);
    checks.push({
      id: "sw-version",
      category: "Software & Versions",
      title: "软件版本号标注",
      status: hasVersion ? "pass" : "warn",
      detail: hasVersion
        ? "正文中检测到具体软件版本号，有助于追溯默认参数差异。"
        : "未检测到明确的软件版本号，不同小版本的默认色散/收敛/积分算法可能存在差异。",
      recommendation: hasVersion ? undefined : "建议复现时核对作者所用软件大/小版本号（如 VASP 6.3、GROMACS 2023）。",
    });
  } else {
    checks.push({
      id: "sw-identified",
      category: "Software & Versions",
      title: "未识别出计算软件",
      status: "fail",
      detail: "正文中未检测到主流计算化学软件名称（可能仅在补充材料 SI 中交代）。",
      recommendation: "上传或合并 Supporting Information（SI）后重新审计。",
    });
  }

  // ---------- 2. Model & Potential ----------
  if (hasDft) {
    const funcs = Array.from(
      new Set([...preScan.functionals.map((f) => f.name), ...(structuredParams?.functionals ?? [])])
    );
    const disps = Array.from(
      new Set([...preScan.dispersion.map((d) => d.name), ...(structuredParams?.dispersion ?? [])])
    );
    checks.push({
      id: "dft-functional",
      category: "Model & Potential",
      title: "交换关联泛函披露",
      status: funcs.length > 0 ? "pass" : "fail",
      detail: funcs.length > 0 ? `使用泛函：${funcs.join("、")}。` : "涉及 DFT 计算但未识别到具体泛函名。",
      recommendation: funcs.length > 0 ? undefined : "检查 SI 或方法节，确认所选 GGA/meta-GGA/杂化泛函。",
    });

    const usesNonDispersionFunc = funcs.some((f) => /^(PBE|PBEsol|RPBE|revPBE|BLYP|BP86|B3LYP|PBE0|TPSS|TPSSh|HSE06|LDA)$/i.test(f));
    const hasBuiltinDisp = funcs.some((f) => /vdW|ωB97X-D|ωB97M-V|M06/i.test(f));
    if (usesNonDispersionFunc && !hasBuiltinDisp) {
      checks.push({
        id: "dft-dispersion",
        category: "Model & Potential",
        title: "色散（vdW）修正核查",
        status: disps.length > 0 ? "pass" : "warn",
        detail:
          disps.length > 0
            ? `已包含色散修正：${disps.join("、")}。`
            : "使用了标准 GGA/杂化泛函但未检测到 D3/D4/TS/MBD 等色散修正，在吸附、层状材料或非共价作用体系中会显著低估结合能。",
        recommendation: disps.length > 0 ? undefined : "建议补充 Grimme D3(BJ) 或 D4 敏感性测试。",
      });
    }

    const usesPureGga = funcs.some((f) => /^(PBE|PBEsol|RPBE|BLYP|BP86|PW91)$/i.test(f));
    const usesHybridOrU =
      funcs.some((f) => /^(HSE06|HSE03|B3LYP|PBE0|CAM-B3LYP|ωB97X-D|ωB97M-V)$/i.test(f)) ||
      preScan.hasDftPlusU ||
      preScan.postHfMethods.some((m) => /GW/i.test(m.name));
    if (usesPureGga && preScan.hasBandGapOrCtHint) {
      checks.push({
        id: "dft-gga-gap",
        category: "Model & Potential",
        title: "GGA 自相互作用误差预警",
        status: usesHybridOrU ? "pass" : "warn",
        detail: usesHybridOrU
          ? "文中涉及带隙/电荷转移问题，同时采用杂化泛函、DFT+U 或 GW 做了修正/对照。"
          : "文中讨论带隙、HOMO-LUMO 或电荷转移，但仅检测到纯 GGA 泛函，存在系统性低估带隙与过度离域化风险。",
        recommendation: usesHybridOrU ? undefined : "关键电子性质建议用 HSE06/PBE0、DFT+U 或 GW 复核。",
      });
    }

    if (preScan.hasOpenShellHint) {
      checks.push({
        id: "dft-spin",
        category: "Model & Potential",
        title: "自旋极化设置检查",
        status: preScan.hasSpinPolarization ? "pass" : "warn",
        detail: preScan.hasSpinPolarization
          ? "检测到自旋极化相关说明（如 ISPIN/spin-polarized/spin state）。"
          : "体系可能涉及过渡金属、自由基或单原子催化，但未明确说明是否开启自旋极化及初始磁矩。",
        recommendation: preScan.hasSpinPolarization ? undefined : "确认 ISPIN=2 / UKS 设置及高低自旋态竞争。",
      });
    }
  }

  if (hasMd || hasGcmc) {
    const ffs = Array.from(
      new Set([...preScan.forceFields.map((f) => f.name), ...(structuredParams?.forceFieldsOrPotentials ?? [])])
    );
    if (!hasMlip) {
      checks.push({
        id: "md-forcefield",
        category: "Model & Potential",
        title: "力场/势函数披露",
        status: ffs.length > 0 ? "pass" : "fail",
        detail: ffs.length > 0 ? `检测到力场：${ffs.join("、")}。` : "检测到 MD/GCMC 模拟，但未明确力场名称。",
        recommendation: ffs.length > 0 ? undefined : "补充具体力场版本、部分电荷方案（如 RESP/DDEC）及混合规则。",
      });
    }
    if (preScan.hasFixedChargeWarningCandidate) {
      checks.push({
        id: "md-polarization-mismatch",
        category: "Model & Potential",
        title: "固定电荷力场 vs 极化/电荷转移一致性",
        status: "warn",
        detail: "文中同时使用固定电荷经典力场与电荷转移/极化分析，二者物理假设存在张力。",
        recommendation: "建议评估极化力场（Drude/AMOEBA）、DFT 电荷标度（ECC）或机器学习势复核。",
      });
    }
  }

  if (hasMlip) {
    checks.push({
      id: "mlip-present",
      category: "Model & Potential",
      title: "机器学习势（MLIP）识别",
      status: "pass",
      detail: `识别到 ML 势架构：${preScan.mlPotentials.map((m) => m.name).join("、")}。`,
    });
    const hasActiveLearningOrOod = /active\s+learning|out[- ]of[- ]distribution|ood|committee|ensemble\s+(?:variance|deviation)|uncertainty|query[- ]by[- ]committee|test\s+set/i.test(paperText);
    checks.push({
      id: "mlip-validation",
      category: "Model & Potential",
      title: "MLIP 训练集外推与不确定度验证",
      status: hasActiveLearningOrOod ? "pass" : "warn",
      detail: hasActiveLearningOrOod
        ? "检测到主动学习/集成不确定度/测试集验证相关描述。"
        : "使用机器学习势但未明确交代主动学习、域外（OOD）检测或力/能量测试集误差。",
      recommendation: hasActiveLearningOrOod ? undefined : "建议补充 RMSE(E/F)、主动学习采样覆盖度与长时稳定性检查。",
    });
  }

  // ---------- 3. Numerical Precision ----------
  if (hasDft && preScan.hasPeriodicDft) {
    const hasEv = preScan.cutoffEvValues.length > 0;
    const hasRy = preScan.cutoffRyValues.length > 0;
    if (hasEv) {
      const minCut = Math.min(...preScan.cutoffEvValues);
      checks.push({
        id: "dft-cutoff",
        category: "Numerical Precision",
        title: "平面波截断能检查",
        status: minCut >= 350 ? "pass" : "warn",
        detail: `检测到截断能：${preScan.cutoffEvValues.join(", ")} eV。${minCut < 350 ? "部分数值低于 350 eV，PAW 计算可能存在 Pulay 应力/能量未收敛风险。" : ""}`,
        recommendation: minCut < 350 ? "建议做截断能收敛测试（常规 PAW 推荐 400–520 eV）。" : undefined,
      });
    } else if (hasRy) {
      const minRy = Math.min(...preScan.cutoffRyValues);
      checks.push({
        id: "dft-cutoff",
        category: "Numerical Precision",
        title: "平面波截断能检查（Ry）",
        status: minRy >= 30 ? "pass" : "warn",
        detail: `检测到截断能：${preScan.cutoffRyValues.join(", ")} Ry（≈ ${(minRy * 13.606).toFixed(0)} eV）。`,
      });
    } else {
      checks.push({
        id: "dft-cutoff",
        category: "Numerical Precision",
        title: "平面波截断能缺失",
        status: "fail",
        detail: "检测到周期性 DFT 计算但未提取到截断能（eV/Ry）数值。",
        recommendation: "在正文/SI 中核对 ENCUT 或 ecutwfc 设置。",
      });
    }

    checks.push({
      id: "dft-kpoints",
      category: "Numerical Precision",
      title: "布里渊区 k 点网格披露",
      status: preScan.kPointMeshes.length > 0 || /gamma[- ]only|Γ[- ]point/i.test(paperText) ? "pass" : "warn",
      detail:
        preScan.kPointMeshes.length > 0
          ? `检测到 k 点网格：${preScan.kPointMeshes.join("、")}。`
          : /gamma[- ]only|Γ[- ]point/i.test(paperText)
            ? "注明使用 Γ 点采样（仅适用于大超胞/孤立分子）。"
            : "未检测到明确的 k 点网格规格（如 2×2×2）。",
      recommendation: preScan.kPointMeshes.length > 0 ? undefined : "确认超胞尺寸及 k 点间距 Δk ≤ 0.04 Å⁻¹（金属更密）。",
    });
  } else if (hasDft && preScan.basisSets.length > 0) {
    checks.push({
      id: "qc-basis",
      category: "Numerical Precision",
      title: "高斯/局部基组披露",
      status: "pass",
      detail: `检测到基组：${preScan.basisSets.map((b) => b.name).join("、")}。`,
    });
  }

  checks.push({
    id: "num-convergence",
    category: "Numerical Precision",
    title: "SCF / 几何优化收敛阈值",
    status: preScan.hasConvergenceSpec ? "pass" : "warn",
    detail: preScan.hasConvergenceSpec
      ? "检测到收敛标准或阈值描述（如 1e-6 eV、1e-4 eV/Å、tolerance）。"
      : "未明确检测到电子步/离子步收敛阈值数值。",
    recommendation: preScan.hasConvergenceSpec ? undefined : "复现前应确认 EDIFF/EDIFFG 或 SCF/Opt 收敛标准。",
  });

  // ---------- 4. Sampling & PBC ----------
  if (hasMd) {
    if (preScan.mdTimestepFsValues.length > 0) {
      const maxDt = Math.max(...preScan.mdTimestepFsValues);
      const unsafeDt = maxDt >= 2 && !preScan.hasBondConstraints;
      checks.push({
        id: "md-timestep",
        category: "Sampling & PBC",
        title: "MD 积分步长与约束兼容性",
        status: unsafeDt ? "warn" : "pass",
        detail: `检测到步长：${preScan.mdTimestepFsValues.join(", ")} fs。${unsafeDt ? "步长 ≥ 2 fs 但未检测到 SHAKE/LINCS/HMR 等氢键约束说明。" : ""}`,
        recommendation: unsafeDt ? "确认是否启用了氢键约束或氢质量重分配（HMR）。" : undefined,
      });
    } else {
      checks.push({
        id: "md-timestep",
        category: "Sampling & PBC",
        title: "MD 积分步长缺失",
        status: "warn",
        detail: "未检测到明确的 MD 时间步长（fs）。",
      });
    }

    if (preScan.mdDurationNsValues.length > 0) {
      const maxNs = Math.max(...preScan.mdDurationNsValues);
      checks.push({
        id: "md-duration",
        category: "Sampling & PBC",
        title: "MD 采样时长评估",
        status: maxNs >= 1 ? "pass" : "warn",
        detail: `检测到模拟时长（折合 ns）：${preScan.mdDurationNsValues.join(", ")} ns。${maxNs < 1 ? "总时长低于 1 ns，对慢扩散/构象重排/穿窗事件可能采样不足。" : ""}`,
        recommendation: maxNs < 1 ? "建议检查 MSD 线性区是否进入真正扩散区，或延长至数十 ns / 增强采样。" : undefined,
      });
    }

    if (preScan.pbcCutoffAngstromValues.length > 0 && preScan.boxLengthAngstromValues.length > 0) {
      const maxCut = Math.max(...preScan.pbcCutoffAngstromValues);
      const minBox = Math.min(...preScan.boxLengthAngstromValues);
      const ok = maxCut < minBox / 2;
      checks.push({
        id: "md-pbc-mic",
        category: "Sampling & PBC",
        title: "最小镜像约定（r_cut < L/2）",
        status: ok ? "pass" : "fail",
        detail: ok
          ? `截断半径 ${maxCut} Å < 盒子半边长 ${(minBox / 2).toFixed(2)} Å，满足最小镜像约定。`
          : `警告：提取到截断半径 ${maxCut} Å ≥ 盒子半边长 ${(minBox / 2).toFixed(2)} Å，请人工核实是否对应同一体系！`,
        recommendation: ok ? undefined : "确认截断半径严格小于最小模拟盒边长的一半。",
      });
    } else if (preScan.pbcCutoffAngstromValues.length > 0) {
      checks.push({
        id: "md-pbc-cutoff",
        category: "Sampling & PBC",
        title: "非键截断与长程静电",
        status: preScan.hasPmeOrEwald ? "pass" : "info",
        detail: `截断半径：${preScan.pbcCutoffAngstromValues.join(", ")} Å。${preScan.hasPmeOrEwald ? "已提及 PME/Ewald 长程静电。" : "未明确检测到 PME/Ewald/PPPM 长程静电处理。"}`,
      });
    }

    if (preScan.ensembles.length > 0 || preScan.thermostats.length > 0) {
      checks.push({
        id: "md-ensemble",
        category: "Sampling & PBC",
        title: "系综与控温/控压器",
        status: "pass",
        detail: [
          preScan.ensembles.length ? `系综：${preScan.ensembles.map((e) => e.name).join("/")}` : "",
          preScan.thermostats.length ? `控温/压：${preScan.thermostats.map((t) => t.name).join("/")}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }
  }

  // ---------- 5. Error & Validation ----------
  checks.push({
    id: "val-error-bars",
    category: "Error & Validation",
    title: "误差或重复采样的报告线索",
    status: preScan.hasErrorBars ? "pass" : "warn",
    detail: preScan.hasErrorBars
      ? "检出误差或重复采样的相关表述，仍需核实样本独立性及误差估计方法。"
      : "未检测到明确的误差棒、置信区间或多次独立运行统计。",
    recommendation: preScan.hasErrorBars ? undefined : "对随机采样（MD/MC/ML）结果建议补充 block averaging 或独立种子重复。",
  });

  if (/adsorp|binding\s+energy|interaction\s+energy/i.test(paperText)) {
    const ok = preScan.hasBsse || preScan.hasZpe;
    checks.push({
      id: "val-bsse-zpe",
      category: "Error & Validation",
      title: "吸附/结合能修正（BSSE / ZPE）",
      status: ok ? "pass" : "warn",
      detail: `BSSE：${preScan.hasBsse ? "已提及" : "未提及"} · ZPE：${preScan.hasZpe ? "已提及" : "未提及"}。`,
      recommendation: ok ? undefined : "局部基组体系需关注 BSSE；弱吸附与自由能比较建议核算 ZPE 与熵修正。",
    });
  }

  const quantList: QuantitativeResult[] = structuredParams?.quantitativeResults ?? [];
  const grounding = verifyNumericGrounding(paperText, quantList);
  if (grounding.totalChecked > 0) {
    const ratio = grounding.verifiedCount / grounding.totalChecked;
    checks.push({
      id: "val-grounding",
      category: "Error & Validation",
      title: "LLM 提取数值原文核验",
      status: ratio >= 0.85 ? "pass" : ratio >= 0.5 ? "warn" : "fail",
      detail: `在提取的 ${grounding.totalChecked} 个核心数值中，${grounding.verifiedCount} 个可在原文中直接匹配到对应数字。`,
      recommendation:
        ratio < 1 ? "未匹配项可能经过单位换算或四舍五入，或属于模型误读，请对照原文复核。" : undefined,
    });
  }

  // Experimental benchmark check
  const hasExpBenchmark = /\b(xrd|bet|isotherm|xps|nmr|exafs|ft-?ir|raman|tem|sem|tga|dsc|cyclic\s+voltammetry|experimental\s+(?:data|values?|results?|study|studies|measurement))\b/i.test(paperText);
  checks.push({
    id: "val-exp-benchmark",
    category: "Error & Validation",
    title: "实验数据对照验证",
    status: hasExpBenchmark ? "pass" : "info",
    detail: hasExpBenchmark
      ? "检测到与实验表征/测量数据（如等温线、XRD、BET、XPS、光谱或文献实验值）的交叉对标。"
      : "未检测到显著的实验数据对照词汇，若为纯理论预测工作，宜审视系统误差校准依据。",
  });

  // Internal numerical consistency checks (zero-LLM contradiction detector!)
  if (preScan.mdDurationNsValues.length >= 2) {
    const minNs = Math.min(...preScan.mdDurationNsValues);
    const maxNs = Math.max(...preScan.mdDurationNsValues);
    if (maxNs / Math.max(minNs, 1e-6) >= 3) {
      checks.push({
        id: "consistency-md-duration",
        category: "Sampling & PBC",
        title: "文内 MD 模拟时长差异预警",
        status: "warn",
        detail: `文中同时出现了相差 ≥3 倍的 MD 时长（折合 ${preScan.mdDurationNsValues.join(" / ")} ns），可能为平衡与生产阶段区分，或摘要与正文口径不一致。`,
        recommendation: "请人工对照摘要与 Methods 章节核实实际生产采样时长。",
      });
    }
  }

  if (preScan.cutoffEvValues.length >= 2) {
    const minCut = Math.min(...preScan.cutoffEvValues);
    const maxCut = Math.max(...preScan.cutoffEvValues);
    if (maxCut - minCut >= 50) {
      checks.push({
        id: "consistency-cutoff",
        category: "Numerical Precision",
        title: "多组平面波截断能检测",
        status: "info",
        detail: `检测到多个不同的截断能设置：${preScan.cutoffEvValues.join(" / ")} eV（可能对应收敛性测试或结构优化 vs 静态自洽分步设置）。`,
      });
    }
  }

  // ---------- 6. Data & Code ----------
  const links = Array.from(
    new Set([...preScan.openScienceLinks, ...(structuredParams?.openScienceLinks ?? [])])
  );
  checks.push({
    id: "data-repo",
    category: "Data & Code",
    title: "开放数据/代码仓库链接",
    status: links.length > 0 ? "pass" : "warn",
    detail:
      links.length > 0
        ? `检出 ${links.length} 处开放科学链接（如 ${links.slice(0, 2).join("，")}）。`
        : "未在正文中检出 GitHub / Zenodo / NOMAD / CCDC / Materials Project 等开放数据或代码仓库链接。",
    recommendation: links.length > 0 ? undefined : "可核查文末 Data Availability 或期刊附件页面是否有输入卡/坐标文件。",
  });

  checks.push({
    id: "data-si",
    category: "Data & Code",
    title: "补充材料（Supporting Information）",
    status: preScan.hasSiMention ? "pass" : "info",
    detail: preScan.hasSiMention
      ? "检测到补充材料引用或已附加 SI 全文。"
      : "未检测到 SI 提及（若为完整期刊论文，关键参数常藏在独立 SI PDF 中）。",
  });

  // ---------- Scoring ----------
  const dimensions: AuditDimensionScore[] = DIMENSION_META.map((dm) => {
    const dc = checks.filter((c) => c.category === dm.category);
    if (dc.length === 0) {
      return {
        dimension: dm.category,
        dimensionCn: dm.dimensionCn,
        score: 75,
        maxWeight: dm.weight,
        passed: 0,
        total: 0,
      };
    }
    const pts = dc.reduce((acc, c) => {
      if (c.status === "pass") return acc + 1;
      if (c.status === "info") return acc + 0.75;
      if (c.status === "warn") return acc + 0.45;
      return acc + 0;
    }, 0);
    const passed = dc.filter((c) => c.status === "pass").length;
    return {
      dimension: dm.category,
      dimensionCn: dm.dimensionCn,
      score: Math.round((pts / dc.length) * 100),
      maxWeight: dm.weight,
      passed,
      total: dc.length,
    };
  });

  const weightSum = dimensions.reduce((s, d) => s + d.maxWeight, 0);
  const overallScore = Math.round(
    dimensions.reduce((s, d) => s + d.score * d.maxWeight, 0) / (weightSum || 1)
  );
  const grade: AuditReport["grade"] =
    overallScore >= 85 ? "A" : overallScore >= 70 ? "B" : overallScore >= 55 ? "C" : "D";

  const failCount = checks.filter((c) => c.status === "fail").length;
  const warnCount = checks.filter((c) => c.status === "warn").length;
  const passCount = checks.filter((c) => c.status === "pass").length;

  const summary = `共执行 ${checks.length} 项自动化计算化学规范审计：通过 ${passCount} 项、提醒 ${warnCount} 项、严重缺失/异常 ${failCount} 项（综合可复现性等级 ${grade}，得分 ${overallScore}/100）。`;

  return {
    overallScore,
    grade,
    summary,
    dimensions,
    checks,
    grounding,
    generatedAt: new Date().toISOString(),
  };
}
