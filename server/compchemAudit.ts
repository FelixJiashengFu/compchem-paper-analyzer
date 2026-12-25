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
 *
 * A check quotes the sentence it rests on. It says what the text states, not
 * whether the calculation is right.
 */

import type {
  AuditCheck,
  AuditDimensionScore,
  AuditReport,
  CompChemPreScan,
  DetectedTerm,
  EvidenceRef,
  QuantitativeResult,
  StructuredParams,
} from "../shared/compchemTypes";
import {
  checkCheOverpotential,
  checkEyringBarrier,
  checkGibbsHelmholtz,
  checkKPointCellConsistency,
  checkRunLengths,
  checkUnitPairs,
  checkWavelengthEnergy,
} from "../shared/consistency";
import { bestQuote, preparePaper, statements, type Hit } from "../shared/evidence";
import { functionalInfo } from "../shared/methodKeywords";
import { usedMethods } from "../shared/settings";
import { scanCompChemPaper, verifyNumericGrounding } from "./compchemExtractor";

type DimCategory = AuditCheck["category"];

const DIMENSION_META: Array<{ category: DimCategory; dimensionCn: string; weight: number }> = [
  { category: "Software & Versions", dimensionCn: "软件与版本", weight: 12 },
  { category: "Model & Potential", dimensionCn: "理论模型与势函数", weight: 22 },
  { category: "Numerical Precision", dimensionCn: "数值精度与收敛", weight: 22 },
  { category: "Sampling & PBC", dimensionCn: "采样与周期边界", weight: 16 },
  { category: "Error & Validation", dimensionCn: "误差与验证", weight: 14 },
  { category: "Data & Code", dimensionCn: "数据与代码开放", weight: 14 },
];

/** The abstract, up to the first section heading or 3000 characters. */
function abstractOf(text: string): string | null {
  const start = text.slice(0, 5000).search(/\babstract\b|摘要/i);
  if (start < 0) return null;
  const rest = text.slice(start, start + 3000);
  const end = rest.slice(12).search(/\n\s*(?:\d+\.?\s*)?(?:introduction|methods?|computational|results|引言|方法)\b/i);
  return end < 0 ? rest : rest.slice(0, end + 12);
}

export function runCompChemAudit(params: {
  paperText: string;
  preScan: CompChemPreScan;
  structuredParams?: StructuredParams | null;
}): AuditReport {
  const { paperText, structuredParams } = params;
  // Judge what the paper used, not what it only names in passing.
  const preScan = usedMethods(params.preScan);
  const checks: AuditCheck[] = [];
  const paper = preparePaper(paperText);
  /** Quotation of a statement, or undefined if the paper does not make it. */
  const find = (re: RegExp): EvidenceRef | undefined => bestQuote(paper, statements(paper, re));
  /** In a full paper, a topic counts only if it comes up several times. */
  const topic = (re: RegExp): EvidenceRef | undefined => {
    const hits: Hit[] = statements(paper, re);
    return hits.length >= (paperText.length < 6000 ? 1 : 3) ? bestQuote(paper, hits) : undefined;
  };
  const cited = (key: string): EvidenceRef | undefined => preScan.evidence?.[key];
  const firstOf = (terms: DetectedTerm[]): EvidenceRef | undefined => terms.find(t => t.evidence)?.evidence;
  const add = (check: AuditCheck, ref?: EvidenceRef) =>
    checks.push(ref ? { ...check, evidence: ref.quote, evidenceSource: ref.source } : check);

  const hasDft =
    preScan.functionals.length > 0 ||
    preScan.hasPeriodicDft ||
    (structuredParams?.functionals.length ?? 0) > 0;
  const aimd = preScan.enhancedSampling.find((e) => e.name === "AIMD");
  const hasAimd = Boolean(aimd && (aimd.count > 1 || paperText.length < 6000));
  const hasGcmc = preScan.ensembles.some((e) => /GCMC/i.test(e.name));
  const hasMd =
    hasAimd ||
    Boolean(topic(/(?<!\bvisual\s)\bmolecular\s+dynamics\b|\b(?:ai)?md\s+simulations?\b|分子动力学/i)) ||
    // Monte Carlo at fixed N also samples the NVT ensemble.
    (!hasGcmc && preScan.ensembles.some((e) => ["NVT", "NPT", "NVE", "NpH"].includes(e.name))) ||
    preScan.mdTimestepFsValues.length > 0;
  const hasMlip = preScan.mlPotentials.length > 0;
  /** Without a DFT program the paper may only quote someone else's DFT data. */
  const runsDft = preScan.software.some((s) =>
    /^(?:VASP|Gaussian|ORCA|Quantum ESPRESSO|CP2K|CASTEP|DMol3|Psi4|PySCF|Q-Chem|Turbomole|GPAW|FHI-aims|ABINIT|SIESTA|CRYSTAL|ADF\/AMS|NWChem|Molpro|WIEN2k)$/.test(s.name)
  );
  /** Forces come from DFT: a force field at most prepared the start, and tens of ps are normal. */
  const mentions = (terms: DetectedTerm[]) => terms.reduce((sum, t) => sum + t.count, 0);
  const aimdOnly =
    hasAimd &&
    !hasMlip &&
    mentions(preScan.forceFields) < mentions(preScan.enhancedSampling.filter((e) => e.name === "AIMD"));
  const usesPlaneWaves = preScan.usesPlaneWaves ?? preScan.hasPeriodicDft;
  const localBasis = preScan.basisSets.filter((b) => !/^(?:PAW|USPP|NC\/ONCV|GTH)$/.test(b.name));

  // ---------- 1. Software & Versions ----------
  const softwareList = Array.from(
    new Set([...preScan.software.map((s) => s.name), ...(structuredParams?.software ?? [])])
  );
  if (softwareList.length > 0) {
    add({
      id: "sw-identified",
      category: "Software & Versions",
      title: "明确披露计算软件",
      status: "pass",
      detail: `识别到软件：${softwareList.join("、")}。`,
    }, firstOf(preScan.software));
    const versions = preScan.softwareVersions ?? [];
    const hasVersion = versions.length > 0;
    const unversioned = preScan.software
      .map((s) => s.name)
      .filter((name) => /^(?:VASP|Gaussian|ORCA|Quantum ESPRESSO|CP2K|LAMMPS|GROMACS|AMBER|OpenMM|NAMD|CASTEP|RASPA|Q-Chem|Psi4)$/.test(name))
      .filter((name) => !versions.some((v) => v.startsWith(name + " ")));
    add({
      id: "sw-version",
      category: "Software & Versions",
      title: "软件版本号标注",
      status: hasVersion ? "pass" : "warn",
      detail: hasVersion
        ? `已标注版本：${versions.join("、")}。${unversioned.length ? `未见版本号：${unversioned.join("、")}。` : ""}`
        : "未检测到明确的软件版本号，不同小版本的默认色散/收敛/积分算法可能存在差异。",
      recommendation: hasVersion ? undefined : "建议复现时核对作者所用软件大/小版本号（如 VASP 6.3、GROMACS 2023）。",
    }, cited("softwareVersions"));
  } else {
    add({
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
    add({
      id: "dft-functional",
      category: "Model & Potential",
      title: "交换关联泛函披露",
      status: funcs.length > 0 ? "pass" : runsDft ? "fail" : "info",
      detail: funcs.length > 0 ? `使用泛函：${funcs.join("、")}。` : "涉及 DFT 计算但未识别到具体泛函名。",
      recommendation: funcs.length > 0 ? undefined : "检查 SI 或方法节，确认所选 GGA/meta-GGA/杂化泛函。",
    }, firstOf(preScan.functionals));

    const infos = funcs.map(functionalInfo).filter((f) => f !== undefined);
    const usesNonDispersionFunc = infos.some((f) => !f.dispersion && f.kind !== "lda");
    const hasBuiltinDisp = infos.some((f) => f.dispersion);
    const weak = topic(/\b(?:ad|chemi|physi)sor(?:b|p)|\blayered\b|\binterlayer\b|van\s+der\s+Waals|non-?covalent|\bstacking\b|\bMOFs?\b|\bbinding\s+energ|\bdimers?\b|\bmolecular\s+crystal|\bgraphene\b|吸附|层状|分子晶体/i);
    if (usesNonDispersionFunc && !hasBuiltinDisp) {
      add({
        id: "dft-dispersion",
        category: "Model & Potential",
        title: "色散（vdW）修正核查",
        status: disps.length > 0 ? "pass" : weak ? "warn" : "info",
        detail:
          disps.length > 0
            ? `已包含色散修正：${disps.join("、")}。`
            : weak
              ? "使用了标准 GGA/杂化泛函但未检测到 D3/D4/TS/MBD 等色散修正。文中涉及吸附、层状材料、分子或非共价作用，这类结合能可能明显偏低。"
              : "未检测到色散修正。对致密的离子、共价或金属固体通常影响较小。",
        recommendation: disps.length > 0 || !weak ? undefined : "建议补充 Grimme D3(BJ) 或 D4 敏感性测试。",
      }, firstOf(preScan.dispersion) ?? weak);
    }
    if (disps.includes("D3 (unspecified)")) {
      add({
        id: "dft-dispersion-damping",
        category: "Model & Potential",
        title: "D3 阻尼形式未说明",
        status: "info",
        detail: "文中只写了 D3，未说明零阻尼还是 Becke-Johnson 阻尼。两者的吸附能和层间距可能不同。",
        recommendation: "向 SI 或输入文件核对，例如 VASP 的 IVDW = 11（零阻尼）或 12（BJ）。",
      }, preScan.dispersion.find((d) => d.name === "D3 (unspecified)")?.evidence);
    }
    const doubled = find(/(?:optB8[68]b?-vdW|BEEF-vdW|vdW-DF2?|B97M-V|B97X-D)\s*[-+]\s*(?:DFT-)?D[234]\b/i);
    if (doubled) {
      add({
        id: "dft-dispersion-double",
        category: "Model & Potential",
        title: "色散可能重复计入",
        status: "warn",
        detail: "该泛函本身已包含色散，文中又叠加了 D2/D3/D4 修正。",
        recommendation: "确认是否为专门参数化的组合，否则应去掉其中一项。",
      }, doubled);
    }

    const usesPureGga = infos.some((f) => f.kind === "gga" || f.kind === "vdw-df");
    const usesHybridOrU =
      infos.some((f) => f.kind === "hybrid" || f.kind === "double-hybrid") ||
      preScan.hasDftPlusU ||
      preScan.postHfMethods.some((m) => /GW/i.test(m.name));
    if (usesPureGga && preScan.hasBandGapOrCtHint) {
      add({
        id: "dft-gga-gap",
        category: "Model & Potential",
        title: "GGA 自相互作用误差预警",
        status: usesHybridOrU ? "pass" : "warn",
        detail: usesHybridOrU
          ? "文中涉及带隙/电荷转移问题，同时采用杂化泛函、DFT+U 或 GW 做了修正/对照。"
          : "文中讨论带隙、HOMO-LUMO 或电荷转移，但仅检测到纯 GGA 泛函，存在系统性低估带隙与过度离域化风险。",
        recommendation: usesHybridOrU ? undefined : "关键电子性质建议用 HSE06/PBE0、DFT+U 或 GW 复核。",
      }, cited("hasBandGapOrCtHint"));
    }

    if (preScan.hasOpenShellHint) {
      const spin = preScan.hasSpinPolarization;
      const restricted = !spin && Boolean(preScan.hasSpinUnpolarizedStatement);
      add({
        id: "dft-spin",
        category: "Model & Potential",
        title: "自旋极化设置检查",
        status: spin ? "pass" : "warn",
        detail: spin
          ? "检测到自旋极化相关说明（如 ISPIN/spin-polarized/spin state）。"
          : restricted
            ? "体系可能含磁性元素或自由基，而文中写明使用非自旋极化或闭壳层计算。"
            : "体系可能涉及磁性过渡金属、自由基或单原子催化，但未明确说明是否开启自旋极化及初始磁矩。",
        recommendation: spin ? undefined : "确认 ISPIN=2 / UKS 设置及高低自旋态竞争。",
      }, spin ? cited("hasSpinPolarization") : restricted ? cited("hasSpinUnpolarizedStatement") : cited("hasOpenShellHint"));
    }

    if (preScan.hasDftPlusU) {
      const us = preScan.hubbardUValues ?? [];
      add({
        id: "dft-hubbard-u",
        category: "Model & Potential",
        title: "DFT+U 的 U 值",
        status: us.length ? "pass" : "warn",
        detail: us.length ? `检测到 U 值：${us.join(", ")} eV。` : "使用了 DFT+U，但未检测到 U 的数值。结果对 U 很敏感。",
        recommendation: us.length ? undefined : "核对每种元素的 U（或 U−J）取值、作用轨道和来源。",
      }, cited("hubbardUValues") ?? cited("hasDftPlusU"));
    }

    const transitionState = topic(/\btransition[- ]states?\b|\bsaddle\s+points?\b|过渡态/i);
    if (transitionState) {
      const verified = find(/\bimaginary\s+(?:frequenc|mode|vibration)|\bfrequency\s+(?:calculation|analys)|\bvibrational\s+(?:frequenc|analys)|\bintrinsic\s+reaction\s+coordinate|\bIRC\b|虚频|频率分析/i);
      const neb = preScan.enhancedSampling.some((e) => /NEB/.test(e.name));
      add({
        id: "qc-ts-frequency",
        category: "Error & Validation",
        title: "过渡态的频率验证",
        status: verified ? "pass" : neb ? "info" : "warn",
        detail: verified ? "检测到频率、虚频或 IRC 相关说明。" : "讨论了过渡态，但未检测到虚频、频率分析或 IRC 验证。",
        recommendation: verified ? undefined : "一阶鞍点应恰有一个虚频，且振动方向与反应坐标一致。",
      }, verified ?? transitionState);
    }
  }

  if (hasMd || hasGcmc) {
    const ffs = Array.from(
      new Set([...preScan.forceFields.map((f) => f.name), ...(structuredParams?.forceFieldsOrPotentials ?? [])])
    );
    if (!hasMlip && !aimdOnly) {
      const form = find(/\bLennard-Jones\b|\bforce[- ]?fields?\b|\bBuckingham\s+potential|力场|势函数/i);
      add({
        id: "md-forcefield",
        category: "Model & Potential",
        title: "力场/势函数披露",
        status: ffs.length > 0 ? "pass" : form ? "warn" : "fail",
        detail: ffs.length > 0
          ? `检测到力场：${ffs.join("、")}。`
          : form
            ? "只说明了势函数形式（如 Lennard-Jones），未识别到力场名称。"
            : "检测到 MD/GCMC 模拟，但未明确力场名称。",
        recommendation: ffs.length > 0 ? undefined : "补充具体力场版本、部分电荷方案（如 RESP/DDEC）及混合规则。",
      }, firstOf(preScan.forceFields) ?? form);
    }
    if (preScan.hasFixedChargeWarningCandidate) {
      add({
        id: "md-polarization-mismatch",
        category: "Model & Potential",
        title: "固定电荷力场 vs 极化/电荷转移一致性",
        status: "warn",
        detail: "文中同时使用固定电荷经典力场与电荷转移/极化分析，二者物理假设存在张力。",
        recommendation: "建议评估极化力场（Drude/AMOEBA）、DFT 电荷标度（ECC）或机器学习势复核。",
      }, cited("chargeTransfer"));
    }
  }

  if (hasMlip) {
    add({
      id: "mlip-present",
      category: "Model & Potential",
      title: "机器学习势（MLIP）识别",
      status: "pass",
      detail: `识别到 ML 势架构：${preScan.mlPotentials.map((m) => m.name).join("、")}。`,
    }, firstOf(preScan.mlPotentials));
    const mlipTest = find(
      /\b(?:RMSEs?|MAEs?|root[- ]mean[- ]squared?|mean\s+absolute)\b|active\s+learning|out[- ]of[- ]distribution|\bOOD\b|\bcommittee\b|ensemble\s+(?:variance|deviation)|query[- ]by[- ]committee|\b(?:test|validation)\s+(?:set|error)/i
    );
    const hasActiveLearningOrOod = Boolean(mlipTest);
    add({
      id: "mlip-validation",
      category: "Model & Potential",
      title: "MLIP 训练集外推与不确定度验证",
      status: hasActiveLearningOrOod ? "pass" : "warn",
      detail: hasActiveLearningOrOod
        ? "检测到误差指标、主动学习或测试集验证的相关描述。"
        : "使用机器学习势但未明确交代主动学习、域外（OOD）检测或力/能量测试集误差。",
      recommendation: hasActiveLearningOrOod ? undefined : "建议补充 RMSE(E/F)、主动学习采样覆盖度与长时稳定性检查。",
    }, mlipTest);
  }

  // ---------- 3. Numerical Precision ----------
  if (hasDft && preScan.hasPeriodicDft) {
    const hasEv = preScan.cutoffEvValues.length > 0;
    const hasRy = preScan.cutoffRyValues.length > 0;
    if (hasEv) {
      const minCut = Math.min(...preScan.cutoffEvValues);
      add({
        id: "dft-cutoff",
        category: "Numerical Precision",
        title: "平面波截断能检查",
        status: minCut >= 350 ? "pass" : "warn",
        detail: `检测到截断能：${preScan.cutoffEvValues.join(", ")} eV。${minCut < 350 ? "部分数值低于 350 eV，PAW 计算可能存在 Pulay 应力/能量未收敛风险。" : ""}`,
        recommendation: minCut < 350 ? "建议做截断能收敛测试（常规 PAW 推荐 400–520 eV）。" : undefined,
      }, cited("cutoffEvValues"));
    } else if (hasRy) {
      const minRy = Math.min(...preScan.cutoffRyValues);
      add({
        id: "dft-cutoff",
        category: "Numerical Precision",
        title: "平面波截断能检查（Ry）",
        status: minRy >= 30 ? "pass" : "warn",
        detail: `检测到截断能：${preScan.cutoffRyValues.join(", ")} Ry（≈ ${(minRy * 13.606).toFixed(0)} eV）。`,
      }, cited("cutoffRyValues"));
    } else if (usesPlaneWaves) {
      add({
        id: "dft-cutoff",
        category: "Numerical Precision",
        title: "平面波截断能缺失",
        status: !runsDft ? "info" : preScan.densityCutoffRyValues?.length ? "warn" : "fail",
        detail: preScan.densityCutoffRyValues?.length
          ? "只检测到电荷密度或网格截断，未见平面波（波函数）截断能。"
          : "检测到周期性 DFT 计算但未提取到截断能（eV/Ry）数值。",
        recommendation: "在正文/SI 中核对 ENCUT 或 ecutwfc 设置。",
      });
    }

    const density = preScan.densityCutoffRyValues ?? [];
    if (density.length) {
      const ratio = hasRy ? Math.max(...density) / Math.max(...preScan.cutoffRyValues) : null;
      const low = ratio !== null && ratio < 3.99;
      add({
        id: "dft-density-cutoff",
        category: "Numerical Precision",
        title: "电荷密度 / 网格截断能",
        status: low ? "warn" : "pass",
        detail: `检测到密度或多重网格截断：${density.map((d) => Number(d.toFixed(1))).join(", ")} Ry。${ratio !== null ? `约为波函数截断的 ${ratio.toFixed(1)} 倍。` : ""}${low ? "低于 pw.x 默认的 4 倍。" : ""}`,
        recommendation: low ? "核对 ecutrho 与赝势类型：模守恒赝势取 4 倍，超软赝势通常取 8–12 倍。" : undefined,
      }, cited("densityCutoffRyValues"));
    }

    const slab = find(/\bslabs?\b|\bsurface\s+models?\b|表面模型|板层模型/i);
    const vacuum = preScan.vacuumAngstromValues ?? [];
    if (slab || vacuum.length) {
      const thin = vacuum.length > 0 && Math.min(...vacuum) < 10;
      add({
        id: "dft-vacuum",
        category: "Numerical Precision",
        title: "表面模型真空层",
        status: thin ? "warn" : vacuum.length ? "pass" : "info",
        detail: vacuum.length
          ? `检测到真空层：${vacuum.join(", ")} Å。${thin ? "低于 10 Å，周期镜像之间可能仍有相互作用。" : ""}`
          : "使用了表面模型，但未检测到真空层厚度。",
        recommendation: thin || !vacuum.length ? "核对真空层厚度；极性或不对称表面还需检查偶极校正。" : undefined,
      }, cited("vacuumAngstromValues") ?? slab);
    }

    const gammaOnly = find(/\bgamma[- ]only\b|(?:Γ|\bgamma)[- ]point\b|Γ\s*点/i);
    const hasMesh = preScan.kPointMeshes.length > 0;
    const spacing = preScan.kPointSpacings ?? [];
    const sampled = hasMesh || spacing.length > 0 || Boolean(gammaOnly);
    // CP2K samples the gamma point unless told otherwise, so silence is less telling.
    const gammaCode = preScan.software.some((s) => s.name === "CP2K") && !usesPlaneWaves;
    add({
      id: "dft-kpoints",
      category: "Numerical Precision",
      title: "布里渊区 k 点网格披露",
      status: sampled ? "pass" : gammaCode ? "info" : "warn",
      detail: hasMesh
        ? `检测到 k 点网格：${preScan.kPointMeshes.join("、")}。`
        : spacing.length
          ? `检测到 k 点间距：${spacing.join(", ")} Å⁻¹。`
          : gammaOnly
          ? "注明使用 Γ 点采样（仅适用于大超胞/孤立分子）。"
          : "未检测到明确的 k 点网格规格（如 2×2×2）。",
      recommendation: sampled ? undefined : "确认超胞尺寸及 k 点间距 Δk ≤ 0.04 Å⁻¹（金属更密）。",
    }, cited("kPointMeshes") ?? cited("kPointSpacings") ?? gammaOnly);
  }
  if (hasDft && localBasis.length > 0) {
    const levels = preScan.levelsOfTheory ?? [];
    add({
      id: "qc-basis",
      category: "Numerical Precision",
      title: "高斯/局部基组披露",
      status: "pass",
      detail: `检测到基组：${localBasis.map((b) => b.name).join("、")}。${levels.length ? `方法与基组的搭配：${levels.map((l) => `${l.method}/${l.basis}`).join("、")}。` : ""}`,
    }, cited("levelsOfTheory") ?? firstOf(localBasis));
  }

  if (hasDft || preScan.postHfMethods.length > 0) {
    const numeric = preScan.hasConvergenceSpec;
    const mentioned = !numeric && preScan.hasConvergenceMention;
    // Molecular programs have tight documented defaults; plane-wave results depend on the input.
    const defaults = !numeric && !preScan.hasPeriodicDft;
    add({
      id: "num-convergence",
      category: "Numerical Precision",
      title: "SCF / 几何优化收敛阈值",
      status: numeric ? "pass" : defaults ? "info" : "warn",
      detail: numeric
        ? "检测到带数值的收敛标准（如 1e-6 eV、0.02 eV/Å）。"
        : mentioned
          ? "提到了收敛，但未检测到具体阈值。"
          : defaults
            ? "未说明收敛阈值，可能采用程序默认值。"
            : "未检测到电子步/离子步收敛阈值数值。",
      recommendation: numeric ? undefined : "复现前应确认 EDIFF/EDIFFG 或 SCF/Opt 收敛标准。",
    }, numeric ? cited("hasConvergenceSpec") : mentioned ? cited("hasConvergenceMention") : undefined);
  }

  // ---------- 4. Sampling & PBC ----------
  if (hasMd) {
    if (preScan.mdTimestepFsValues.length > 0) {
      const maxDt = Math.max(...preScan.mdTimestepFsValues);
      const minDt = Math.min(...preScan.mdTimestepFsValues);
      const coarse = preScan.forceFields.some((f) => f.name === "Martini");
      const reactive = preScan.forceFields.some((f) => f.name === "ReaxFF");
      const problem = coarse
        ? ""
        : reactive && minDt > 0.5
          ? "ReaxFF 含键的断裂与生成，步长大于 0.5 fs 时能量可能不守恒。"
          : maxDt >= 2 && !preScan.hasBondConstraints
            ? "步长 ≥ 2 fs 但未检测到 SHAKE/LINCS/HMR 等氢键约束说明。"
            : "";
      add({
        id: "md-timestep",
        category: "Sampling & PBC",
        title: "MD 积分步长与约束兼容性",
        status: problem ? "warn" : "pass",
        detail: `检测到步长：${preScan.mdTimestepFsValues.join(", ")} fs。${problem || (coarse ? "粗粒化力场可用较大步长。" : "")}`,
        recommendation: problem
          ? reactive && minDt > 0.5
            ? "用 NVE 短程模拟检查总能量漂移。"
            : "确认是否启用了氢键约束或氢质量重分配（HMR）。"
          : undefined,
      }, cited("mdTimestepFsValues"));
    } else {
      add({
        id: "md-timestep",
        category: "Sampling & PBC",
        title: "MD 积分步长缺失",
        status: "warn",
        detail: "未检测到明确的 MD 时间步长（fs）。",
      });
    }

    if (preScan.mdDurationNsValues.length > 0) {
      const maxNs = Math.max(...preScan.mdDurationNsValues);
      const needed = aimdOnly ? 0.005 : 1;
      const short = maxNs < needed;
      const equilibration = preScan.mdEquilibrationNsValues ?? [];
      add({
        id: "md-duration",
        category: "Sampling & PBC",
        title: "MD 采样时长评估",
        status: short ? "warn" : "pass",
        detail: `检测到模拟时长：${preScan.mdDurationNsValues.join(", ")} ns。${equilibration.length ? `平衡阶段：${equilibration.join(", ")} ns。` : ""}${
          short
            ? aimdOnly
              ? "从头算 MD 短于 5 ps，难以区分平衡过程与统计涨落。"
              : "总时长低于 1 ns，对慢扩散/构象重排/穿窗事件可能采样不足。"
            : aimdOnly
              ? "从头算 MD 通常为数十 ps，请按所求性质判断是否足够。"
              : ""
        }`,
        recommendation: short ? "建议检查所求性质随时间的收敛，或延长轨迹 / 增强采样。" : undefined,
      }, cited("mdDurationNsValues"));
    }

    if (preScan.pbcCutoffAngstromValues.length > 0 && preScan.boxLengthAngstromValues.length > 0) {
      const maxCut = Math.max(...preScan.pbcCutoffAngstromValues);
      const minBox = Math.min(...preScan.boxLengthAngstromValues);
      const ok = maxCut < minBox / 2;
      add({
        id: "md-pbc-mic",
        category: "Sampling & PBC",
        title: "最小镜像约定（r_cut < L/2）",
        status: ok ? "pass" : "fail",
        detail: ok
          ? `截断半径 ${maxCut} Å < 盒子半边长 ${(minBox / 2).toFixed(2)} Å，满足最小镜像约定。`
          : `警告：提取到截断半径 ${maxCut} Å ≥ 盒子半边长 ${(minBox / 2).toFixed(2)} Å，请人工核实是否对应同一体系！`,
        recommendation: ok ? undefined : "确认截断半径严格小于最小模拟盒边长的一半。",
      }, ok ? cited("pbcCutoffAngstromValues") : cited("boxLengthAngstromValues"));
    } else if (preScan.pbcCutoffAngstromValues.length > 0) {
      add({
        id: "md-pbc-cutoff",
        category: "Sampling & PBC",
        title: "非键截断与长程静电",
        status: preScan.hasPmeOrEwald ? "pass" : "info",
        detail: `截断半径：${preScan.pbcCutoffAngstromValues.join(", ")} Å。${preScan.hasPmeOrEwald ? "已提及 PME/Ewald 长程静电。" : "未明确检测到 PME/Ewald/PPPM 长程静电处理。"}`,
      }, cited("pbcCutoffAngstromValues"));
    }

    if (preScan.ensembles.length > 0 || preScan.thermostats.length > 0) {
      add({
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
      }, firstOf([...preScan.ensembles, ...preScan.thermostats]));
    }

    const lengths = checkRunLengths(paperText, preScan.mdTimestepFsValues);
    const wrong = lengths.filter((f) => !f.ok);
    if (lengths.length) {
      add({
        id: "consistency-md-steps",
        category: "Sampling & PBC",
        title: "步数 × 步长 与模拟时长",
        status: wrong.length ? "fail" : "pass",
        detail: wrong.length
          ? wrong.map((f) => `${f.stated}：按步数应为 ${f.expected}。`).join(" ")
          : `已核算 ${lengths.length} 处，步数、步长与时长一致。`,
        recommendation: wrong.length ? "请核对步数、步长或时长的印刷错误。" : undefined,
      }, (wrong[0] ?? lengths[0]).evidence);
    }
  }

  if (hasGcmc) {
    const moves = find(/\b\d[\d,.]*\s*(?:[×x]\s*10\s*\^?\s*\S{1,2}\s*)?(?:e\d+\s*)?(?:million\s+)?(?:\w+\s+){0,3}(?:cycles|moves|configurations|MC\s+steps)\b|循环数|万步/i);
    add({
      id: "gcmc-sampling",
      category: "Sampling & PBC",
      title: "GCMC 循环数",
      status: moves ? "pass" : "warn",
      detail: moves ? "检测到 GCMC 的循环或移动次数。" : "未检测到 GCMC 平衡与统计阶段的循环或移动次数。",
      recommendation: moves ? undefined : "核对平衡/统计循环数，以及压力到逸度的换算方式。",
    }, moves);
  }

  // ---------- 5. Error & Validation ----------
  const stochastic = hasMd || hasGcmc || hasMlip;
  add({
    id: "val-error-bars",
    category: "Error & Validation",
    title: "误差或重复采样的报告线索",
    status: preScan.hasErrorBars ? "pass" : stochastic ? "warn" : "info",
    detail: preScan.hasErrorBars
      ? "检出误差或重复采样的相关表述，仍需核实样本独立性及误差估计方法。"
      : stochastic
        ? "未检测到明确的误差棒、置信区间或多次独立运行统计。"
        : "未检测到误差估计。静态计算没有采样误差，但方法误差仍可讨论。",
    recommendation: preScan.hasErrorBars || !stochastic ? undefined : "对随机采样（MD/MC/ML）结果建议补充 block averaging 或独立种子重复。",
  }, cited("hasErrorBars"));

  const binding = find(/\badsorption\s+energ|(?<!exciton\s)\bbinding\s+energ|吸附能|结合能/i);
  if (binding && hasDft) {
    // Plane waves have no basis-set superposition error.
    const needsBsse = !usesPlaneWaves || localBasis.length > 0;
    const ok = needsBsse ? preScan.hasBsse || preScan.hasZpe : preScan.hasZpe;
    add({
      id: "val-bsse-zpe",
      category: "Error & Validation",
      title: "吸附/结合能修正（BSSE / ZPE）",
      status: ok ? "pass" : needsBsse ? "warn" : "info",
      detail: `BSSE：${preScan.hasBsse ? "已提及" : needsBsse ? "未提及" : "平面波基组不存在该误差"} · ZPE：${preScan.hasZpe ? "已提及" : "未提及"}。`,
      recommendation: ok ? undefined : "局部基组体系需关注 BSSE；弱吸附与自由能比较建议核算 ZPE 与熵修正。",
    }, (preScan.hasBsse ? cited("hasBsse") : undefined) ?? cited("hasZpe") ?? binding);
  }

  const pairs = checkUnitPairs(paperText);
  const mismatched = pairs.filter((f) => !f.ok);
  if (pairs.length) {
    add({
      id: "consistency-units",
      category: "Error & Validation",
      title: "同一数值的单位换算",
      status: mismatched.length ? "fail" : "pass",
      detail: mismatched.length
        ? mismatched.slice(0, 5).map((f) => `${f.stated}：换算应为 ${f.expected}。${f.hint ?? ""}`).join(" ")
        : `已核算 ${pairs.length} 处并列给出的两种单位，换算一致。`,
      recommendation: mismatched.length ? "两个数至少有一个写错，引用前请核对原始数据。" : undefined,
    }, (mismatched[0] ?? pairs[0]).evidence);
  }

  const addConsistencyGroup = (
    id: string,
    category: AuditCheck["category"],
    title: string,
    findings: ReturnType<typeof checkUnitPairs>,
    passMsg: string,
    recMsg: string
  ) => {
    if (!findings.length) return;
    const bad = findings.filter((f) => !f.ok);
    add({
      id,
      category,
      title,
      status: bad.length ? "fail" : "pass",
      detail: bad.length
        ? bad.slice(0, 4).map((f) => `${f.stated}（理论应为 ${f.expected}）${f.hint ? `：${f.hint}` : ""}`).join("；")
        : passMsg,
      recommendation: bad.length ? recMsg : undefined,
    }, (bad[0] ?? findings[0]).evidence);
  };

  const wlFindings = checkWavelengthEnergy(paperText);
  addConsistencyGroup(
    "consistency-wavelength-energy",
    "Error & Validation",
    "光谱波长与跃迁能换算",
    wlFindings,
    `已核算 ${wlFindings.length} 处波长–能量/波数对照，均符合 E = hc/λ。`,
    "核对光学波长 (nm) 与激发能/带隙 (eV 或 cm⁻¹) 换算。"
  );

  const ghFindings = checkGibbsHelmholtz(paperText);
  addConsistencyGroup(
    "consistency-gibbs-helmholtz",
    "Error & Validation",
    "热力学关系（ΔG = ΔH − TΔS）",
    ghFindings,
    `已核算 ${ghFindings.length} 处 ΔG/ΔH/TΔS 关系，数值自洽。`,
    "核对 ΔS 单位（J vs kJ / cal vs kcal）以及 ΔH − TΔS 正负号。"
  );

  const eyringFindings = checkEyringBarrier(paperText);
  addConsistencyGroup(
    "consistency-eyring",
    "Error & Validation",
    "Eyring 能垒与速率常数一致性",
    eyringFindings,
    `已核算 ${eyringFindings.length} 处活化自由能 ΔG‡ 与速率常数 k，量级一致。`,
    "核对 ΔG‡ 单位、反应温度及标准态/透射系数假设。"
  );

  const kCellFindings = checkKPointCellConsistency(paperText);
  addConsistencyGroup(
    "consistency-kpoint-cell",
    "Numerical Precision",
    "晶胞尺寸 × k 点网格与间距自洽",
    kCellFindings,
    `已核算 ${kCellFindings.length} 处晶胞–k点–间距关系。${kCellFindings.find((f) => f.hint)?.hint ?? ""}`,
    "核对晶格矢量长度与 Monkhorst-Pack 网格及 KSPACING 约定（是否含 2π）。"
  );

  const cheFindings = checkCheOverpotential(paperText);
  addConsistencyGroup(
    "consistency-che-overpotential",
    "Error & Validation",
    "电催化 CHE 过电位核算（OER/ORR）",
    cheFindings,
    `已核算 ${cheFindings.length} 处 CHE 极限电位与过电位，换算一致。`,
    "依据 U⁰ = 1.23 V 核对 OER (U_L − 1.23) 或 ORR (1.23 − U_L)。"
  );

  const quantList: QuantitativeResult[] = structuredParams?.quantitativeResults ?? [];
  const grounding = verifyNumericGrounding(paperText, quantList);
  if (grounding.totalChecked > 0) {
    const ratio = grounding.verifiedCount / grounding.totalChecked;
    add({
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
  const experiment = find(
    /\b(?:XRD|BET|XPS|NMR|EXAFS|FT-?IR|TEM|SEM|TGA|DSC)\b|\b(?:isotherms?|raman|cyclic\s+voltammetry)\b|\bexperimental(?:ly)?\s+(?:\w+\s+)?(?:data|values?|results?|stud(?:y|ies)|measure\w*|report\w*|observ\w*|isotherms?)\b|实验(?:值|数据|结果|测量)/i
  );
  const hasExpBenchmark = Boolean(experiment);
  add({
    id: "val-exp-benchmark",
    category: "Error & Validation",
    title: "实验数据对照验证",
    status: hasExpBenchmark ? "pass" : "info",
    detail: hasExpBenchmark
      ? "检测到与实验表征/测量数据（如等温线、XRD、BET、XPS、光谱或文献实验值）的交叉对标。"
      : "未检测到显著的实验数据对照词汇，若为纯理论预测工作，宜审视系统误差校准依据。",
  }, experiment);

  // Internal numerical consistency checks (zero-LLM contradiction detector!)
  if (hasMd && preScan.mdDurationNsValues.length > 0) {
    // A length that only the abstract gives is suspicious; several runs are not.
    const opening = abstractOf(paperText);
    const abstractScan = opening ? scanCompChemPaper(opening) : undefined;
    const inBody = opening
      ? scanCompChemPaper(paperText.replace(opening, " ".repeat(opening.length))).mdDurationNsValues
      : [];
    const orphan = inBody.length ? (abstractScan?.mdDurationNsValues ?? []).filter((n) => !inBody.includes(n)) : [];
    const minNs = Math.min(...preScan.mdDurationNsValues);
    const maxNs = Math.max(...preScan.mdDurationNsValues);
    if (orphan.length || maxNs / minNs >= 3) {
      add({
        id: "consistency-md-duration",
        category: "Sampling & PBC",
        title: orphan.length ? "摘要与正文的模拟时长不一致" : "文内有多个模拟时长",
        status: orphan.length ? "warn" : "info",
        detail: orphan.length
          ? `摘要给出 ${orphan.join(" / ")} ns，正文给出 ${inBody.join(" / ")} ns，两处没有对应。`
          : `检测到 ${preScan.mdDurationNsValues.join(" / ")} ns，可能对应不同体系或不同阶段。`,
        recommendation: orphan.length ? "请核对摘要与方法部分，确认实际生产阶段的时长。" : undefined,
      }, orphan.length ? abstractScan?.evidence?.mdDurationNsValues : cited("mdDurationNsValues"));
    }
  }

  if (preScan.cutoffEvValues.length >= 2) {
    const minCut = Math.min(...preScan.cutoffEvValues);
    const maxCut = Math.max(...preScan.cutoffEvValues);
    if (maxCut - minCut >= 50) {
      add({
        id: "consistency-cutoff",
        category: "Numerical Precision",
        title: "多组平面波截断能检测",
        status: "info",
        detail: `检测到多个不同的截断能设置：${preScan.cutoffEvValues.join(" / ")} eV（可能对应收敛性测试或结构优化 vs 静态自洽分步设置）。`,
      }, cited("cutoffEvValues"));
    }
  }

  // ---------- 6. Data & Code ----------
  const links = Array.from(
    new Set([...preScan.openScienceLinks, ...(structuredParams?.openScienceLinks ?? [])])
  );
  add({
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

  add({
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
        score: 0,
        maxWeight: dm.weight,
        passed: 0,
        total: 0,
        applicable: false,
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
      applicable: true,
    };
  });

  const scored = dimensions.filter((d) => d.applicable);
  const weightSum = scored.reduce((s, d) => s + d.maxWeight, 0);
  const overallScore = Math.round(
    scored.reduce((s, d) => s + d.score * d.maxWeight, 0) / (weightSum || 1)
  );
  const grade: AuditReport["grade"] =
    overallScore >= 85 ? "A" : overallScore >= 70 ? "B" : overallScore >= 55 ? "C" : "D";

  const count = (status: AuditCheck["status"]) => checks.filter((c) => c.status === status).length;
  // The same words as the section titles in the audit panel, and they add up to the total.
  const summary =
    `共核对 ${checks.length} 项：已说明 ${count("pass")} 项，需要核对 ${count("warn")} 项，` +
    `缺失或矛盾 ${count("fail")} 项，提示 ${count("info")} 项。方法披露等级 ${grade}，得分 ${overallScore}/100。`;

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
