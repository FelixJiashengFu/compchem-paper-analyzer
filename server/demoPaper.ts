/**
 * 示例论文（演示数据 v2.0）。
 *
 * 目的：无 API Key、无外部部署时，一键体验完整 v2.0 工作台：
 *   - 总览与批判 + Recharts 六维可复现性审计
 *   - 结构化计算参数矩阵（可导出 CSV / LaTeX）+ 原文数值核验
 *   - DFT / MD & GCMC 双方向深度解析（含 GFM 表格、可勾选复现清单、KaTeX 公式）
 *   - 预置示范 Q&A 与计算化学工具箱联动
 *
 * 这是一篇虚构但符合计算化学论文范式的示例，请勿引用其中数值作为真实文献结论。
 */

import type {
  PaperMeta,
  QaMessage,
  StructuredParams,
} from "../shared/compchemTypes";
import { scanCompChemPaper } from "./compchemExtractor";
import { runCompChemAudit } from "./compchemAudit";
import { countWords, detectPaperSections } from "./paperText";

export const DEMO_FILE_NAME = "示例论文_CO2在UiO-66上的吸附_演示.pdf";
export const DEMO_TITLE =
  "【示例论文·演示】DFT 与分子动力学研究 CO₂ 在氨基功能化 UiO-66 上的吸附机制";

export const DEMO_PAPER_TEXT = `【示例论文·演示文本，非真实文献】
Title: Density Functional Theory and Molecular Dynamics Study of CO2 Adsorption on Amine-Functionalized UiO-66 Metal-Organic Frameworks

Abstract: We investigate CO2 adsorption in UiO-66 and UiO-66-NH2 using periodic density functional theory (DFT) with the PBE-D3(BJ) functional and classical molecular dynamics (MD) simulations with the UFF force field. Grand canonical Monte Carlo (GCMC) simulations predict that amine functionalization increases the low-pressure CO2 uptake from 1.8 to 2.6 mmol/g at 298 K and 1 bar, and raises the isosteric heat of adsorption from 24 to 33 kJ/mol. DFT calculations show that the -NH2 group forms a hydrogen-bonding interaction with CO2 (N...C distance 3.1 Å), while the dominant contribution remains dispersion interaction with the Zr6O4(OH)4 cluster. Basis set superposition error (BSSE) corrections and zero-point energy were included. Pseudopotential plane-wave calculations were performed with a 520 eV cutoff and a 2x2x2 Monkhorst-Pack k-point grid. MD simulations used a 1 fs timestep, NVT ensemble at 298 K, and 200 ps production runs. Radial distribution functions confirm enhanced CO2 density near the linker amine sites. Our results suggest that functionalization mainly improves low-pressure affinity rather than saturation capacity.

1. Introduction
Metal-organic frameworks (MOFs) such as UiO-66 (Zr6O4(OH)4(BDC)6) are promising adsorbents for post-combustion carbon capture because of their high surface area, tunable pores and exceptional chemical stability. Experimental studies report CO2 uptakes of 2-3 mmol/g at ambient conditions, but the molecular origin of amine enhancement remains debated: is it chemisorption-like hydrogen bonding or simply increased electrostatic field from the polar -NH2 group? Addressing this question requires a combination of electronic-structure theory and statistical mechanics sampling, which is the strategy of the present work combining periodic DFT, GCMC and MD.

2. Computational Methods
2.1 DFT calculations. Periodic DFT calculations were carried out in VASP 6.3 with the projector augmented wave (PAW) method. The exchange-correlation functional was PBE with Grimme D3(BJ) dispersion correction. A plane-wave cutoff of 520 eV, Gamma-centered 2x2x2 k-point mesh, and strict convergence thresholds (electronic 1e-6 eV, ionic 1e-4 eV/Angstrom) were used. Adsorption energies were computed as E_ads = E(MOF+CO2) - E(MOF) - E(CO2), with BSSE and ZPE corrections. Cluster models cut from the periodic structure were additionally treated with B3LYP/6-311++G(d,p) in Gaussian 16 for frequency analysis.
2.2 Monte Carlo and MD. GCMC adsorption isotherms were simulated in RASPA2 with the UFF force field, Lorentz-Berthelot mixing rules, a 12.5 Angstrom cutoff (cubic box length 41.5 Å), and 1e5 equilibration plus 1e5 production moves at 273-323 K. MD simulations (LAMMPS) used flexible-framework harmonic bonded terms for the Zr6 cluster, NVT ensemble, Nosé-Hoover thermostat, 1 fs timestep after equilibration, total 2 ns. Electrostatics were treated with Ewald/PPPM summation. Diffusion coefficients were obtained from the Einstein relation D = lim <|r(t)-r(0)|^2>/(6t) across 3 independent runs with standard deviations reported.

3. Results and Discussion
3.1 Adsorption sites from DFT. Three candidate sites were compared: (i) near the -NH2 group on the linker, (ii) inside the tetrahedral cage near the Zr6 cluster, (iii) at the cage window. The amine site gives E_ads = -0.34 eV (PBE-D3, BSSE corrected), the cluster site -0.29 eV, and the window -0.22 eV. Removing the D3 correction reduces binding by ~40%, proving dispersion dominates. Charge-density difference analysis shows only ~0.03 e transferred, consistent with physisorption rather than carbamate chemisorption under dry conditions.
3.2 Isotherms from GCMC. Simulated isotherms match the shape of experimental type-I isotherms. UiO-66-NH2 shows higher uptake below 0.3 bar but converges with pristine UiO-66 above 5 bar, i.e. functionalization improves affinity, not capacity. Isosteric heats from Clausius-Clapeyron analysis: 33 kJ/mol (NH2) vs 24 kJ/mol (pristine) at zero coverage.
3.3 Dynamics. MD radial distribution functions g(r) show a first peak for CO2 carbon around amine nitrogen at 3.1 Angstrom. Self-diffusion decreases from 1.2e-9 to 0.7e-9 m^2/s upon functionalization, consistent with stronger binding. Framework flexibility changes uptake by less than 5% versus the rigid model, justifying the rigid approximation used in GCMC (with caution at high loading).

4. Conclusions
Periodic DFT + GCMC + MD together show amine functionalization of UiO-66 enhances low-pressure CO2 affinity mainly through dispersion-assisted polar interactions, not strong chemisorption. Design guidance: at post-combustion partial pressure (~0.15 bar) affinity matters most, so -NH2 is beneficial; for high-pressure storage, pore volume matters more. Limitations include the GGA functional's band/interface errors, fixed-charge force field neglecting polarization, dry ideal-gas conditions neglecting water competition, and defect-free perfect crystals whereas real UiO-66 contains linker vacancies.

Data Availability: Representative input structures and scripts are provided in the Supporting Information (demo only; no real external link).

References (abbreviated, demo) [1] Cavka et al. JACS 2008. [2] Shearer et al. Chem Mater 2014. [3] Grimme et al. JCP 2010 D3.`;

export interface DemoAnalysisSeed {
  direction: string;
  directionCn: string;
  summary: string;
  content: string;
}

export const DEMO_IDENTIFICATION = {
  title: DEMO_TITLE,
  abstract:
    "【示例论文·演示摘要】本文用周期性 DFT（PBE-D3(BJ)）与经典分子动力学/GCMC 研究 CO₂ 在 UiO-66 与 UiO-66-NH₂ 上的吸附：氨基功能化把低压吸附热从 24 提升到 33 kJ/mol、298 K/1 bar 吸附量从 1.8 升到 2.6 mmol/g，但饱和容量基本不变——提升的是亲和力，而非容量；DFT 表明主导作用仍是色散力，胺基位点仅形成弱氢键（物理吸附）。",
  keywords: ["UiO-66", "CO₂ 捕集", "DFT-D3(BJ)", "GCMC", "分子动力学", "吸附等温线", "金属有机框架"],
  directions: [
    {
      name: "Density Functional Theory (DFT)",
      nameCn: "密度泛函理论",
      briefDescription: "用 VASP PBE-D3(BJ) 与 Gaussian B3LYP 计算 CO₂ 吸附能、频率与电荷转移",
    },
    {
      name: "Molecular Dynamics & GCMC",
      nameCn: "分子动力学与蒙特卡洛吸附",
      briefDescription: "RASPA2 GCMC 给吸附等温线与吸附热，LAMMPS MD 给扩散系数与 RDF",
    },
  ],
};

const OVERVIEW_CONTENT = `> ⚠️ 本节为演示用的示例解析，基于虚构示例论文文本撰写，用于展示 CompChem Analyzer v2.0 的完整报告结构；数值请勿当作真实文献引用。

## 一句话总览
氨基功能化 UiO-66 提升的是 CO₂ 的**低压亲和力**（零覆盖吸附热 24 → 33 kJ/mol，1 bar 吸附量 1.8 → 2.6 mmol/g），而不是饱和容量——这对燃烧后捕集（~0.15 bar 分压）有利，对高压储存意义有限。

## 核心贡献
1. 用「周期 DFT 定点位 → GCMC 定等温线 → MD 定动力学」三层证据链，清晰解释胺基增强吸附的分子起源：色散力主导（去掉 D3 结合能掉约 40%）+ 弱氢键辅助（0.03 e 电荷转移）。
2. 给出可操作的设计判据：低压区看亲和力、高压区看孔容。
3. 对比了刚性与柔性骨架（差异 <5%），为经典 GCMC 近似提供了有限边界下的证据。

## 局限与假设（批判性阅读）
- **泛函层面**：PBE 属于 GGA 泛函，对色散依赖外挂 D3(BJ) 修正；吸附能 −0.34 eV 的绝对值随泛函/色散方案可漂移约 ±0.1 eV，应重点关注位点相对排序。
- **力场层面**：UFF 是固定电荷力场，忽略极化与电荷转移，与 DFT 报出的 0.03 e 电荷转移存在理论假设张力（这是审稿人常追问的要点）。
- **模型理想化**：完美晶胞、无连接体缺失缺陷、无水蒸气竞争。真实 UiO-66 含大量缺失配体缺陷，潮湿烟气下水分子会优先竞争极性胺基。
- **采样长度**：摘要写 200 ps、方法节写 2 ns（演示文特意设置的核查点，真实审读时应检查前文不一致！）；且 2 ns 对稀有穿窗事件仍偏短。

## 可复现性清单（可点击勾选）
- [ ] 结构：UiO-66 / UiO-66-NH₂ 理想晶胞，Zr₆O₄(OH)₄ 团簇完整连接
- [ ] DFT：VASP 6.3，PAW + PBE-D3(BJ)，截断能 520 eV，k 点 2×2×2，EDIFF 1e-6 eV
- [ ] 吸附能定义 $E_{\\text{ads}}=E_{\\text{MOF+CO}_2}-E_{\\text{MOF}}-E_{\\text{CO}_2}$，含 BSSE 与 ZPE 修正
- [ ] GCMC：RASPA2 + UFF 力场，截断 12.5 Å（盒边长 41.5 Å，$r_{\\text{cut}} < L/2 = 20.75$ Å），平衡/生产各 1×10⁵ 步
- [ ] MD：LAMMPS，NVT 298 K，Nosé-Hoover，1 fs，2 ns，PPPM 长程静电，Einstein 关系算扩散

## 术语速查表
| 术语 | 物理意义（一句话） |
|---|---|
| 吸附热 $Q_{st}$ | 分子吸附到孔道时放出的热量，越大表示低压亲和力越强 |
| GCMC | 固定化学势（压强）允许分子进出孔道的蒙特卡洛采样，直接模拟等温线 |
| BSSE | 基组叠加误差：局部基组互相“借”轨道造成虚假稳定，需 counterpoise 扣除 |
| 最小镜像约定 | 周期性边界下必须满足 $r_{\\text{cut}} < L/2$，防止粒子与自身周期镜像相互作用 |

## 阅读路线建议
- **5 分钟**：看本总览 + 审计得分卡 + 参数矩阵，把握“亲和力 vs 容量”核心结论。
- **30 分钟**：精读 DFT 位点对比与 D3 消融结论，核对 200 ps vs 2 ns 的文内矛盾。
- **深入复刻**：打开右侧「计算化学工具箱」，验算 0.34 eV ↔ 32.8 kJ/mol 与盒长最小镜像余量（8.25 Å）。`;

const DFT_CONTENT = `> ⚠️ 演示内容，基于虚构示例论文撰写。

## 核心概念与背景
密度泛函理论（DFT）用三维电子密度 $\\rho(\\mathbf{r})$ 取代高维多体波函数：Hohenberg–Kohn 定理保证基态能量是电子密度的唯一泛函，Kohn–Sham 方程将其化为可求解的单电子自洽问题：

$$\\hat{H}_{\\text{KS}}\\psi_i(\\mathbf{r}) = \\varepsilon_i \\psi_i(\\mathbf{r}), \\qquad E[\\rho] = T_s[\\rho] + E_{\\text{H}}[\\rho] + E_{\\text{ext}}[\\rho] + E_{\\text{xc}}[\\rho]$$

其中交换关联泛函 $E_{\\text{xc}}$ 是全部近似的源头。标准 PBE（GGA）缺乏长程电子关联引起的色散相互作用，因此需外挂 **Grimme D3(BJ)** 阻尼色散修正。

## 论文中的具体应用与参数
| 参数项 | 周期性模型 | 团簇对照模型 |
|---|---|---|
| 软件与版本 | VASP 6.3 | Gaussian 16 |
| 泛函 / 色散 | PBE-D3(BJ) | B3LYP（未明确 D3） |
| 基组 / 截断能 | PAW, 520 eV | 6-311++G(d,p) |
| k 点网格 | Γ 中心 2×2×2 | 孤立分子（无 k 点） |
| 收敛阈值 | 电子 1e-6 eV / 离子 1e-4 eV/Å | 文中未交代 |

- **位点吸附能对比**：胺基位 $-0.34\\,\\text{eV}$（≈ $-32.8\\,\\text{kJ/mol}$）、团簇位 $-0.29\\,\\text{eV}$、窗口位 $-0.22\\,\\text{eV}$；
- **色散消融验证**：移除 D3 修正后结合能下降约 40%，说明物理吸附中色散力占主导；
- **电子结构分析**：电荷密度差分仅约 $0.03\\,e$ 转移，排除干态下形成氨基甲酸酯的强化学吸附。

## 方法论优势与局限
- ✅ 周期性与团簇交叉验证提高了局部频率分析的可信度；
- ⚠️ 团簇模型 B3LYP 若未同步添加 D3(BJ)，则与周期模型 PBE-D3(BJ) 的色散口径不完全一致；
- ⚠️ GGA 泛函在金属有机框架电荷转移态与带隙预测上存在自相互作用误差，关键结论宜用 HSE06 或 PBE0 复核。`;

const MD_CONTENT = `> ⚠️ 演示内容，基于虚构示例论文撰写。

## 核心概念与公式
分子动力学（MD）沿时间积分牛顿运动方程得到原子轨迹：

$$m_i \\frac{d^2\\mathbf{r}_i}{dt^2} = -\\nabla_i U(\\mathbf{r}_1,\\dots,\\mathbf{r}_N)$$

自扩散系数由均方位移（MSD）的长时间斜率（Einstein 关系）提取：

$$D = \\lim_{t \\to \\infty} \\frac{\\langle |\\mathbf{r}(t) - \\mathbf{r}(0)|^2 \\rangle}{6t}$$

巨正则蒙特卡洛（GCMC）则在化学势 $\\mu$（对应实验压强）固定下对分子插入/删除/平移/旋转采样，直接输出吸附等温线，与 MD 一“进出”一“输运”形成互补。

## 论文中的具体应用
- **GCMC（RASPA2）**：273–323 K 扫等温线，UFF 力场 + Lorentz–Berthelot 混合规则，1×10⁵ 平衡步 + 1×10⁵ 生产步；氨基化后 298 K / 1 bar 吸附量从 $1.8 \\to 2.6\\,\\text{mmol/g}$，零覆盖吸附热 $Q_{st}$ 从 $24 \\to 33\\,\\text{kJ/mol}$；
- **MD（LAMMPS）**：NVT 298 K，Nosé–Hoover 控温器，1 fs 步长，PPPM 长程静电，总时长 2 ns（3 次独立重复并报告标准差）；
- **结构-动力学互证**：CO₂ 碳原子相对胺氮的径向分布函数 $g(r)$ 在 $3.1\\,\\text{Å}$ 出现第一峰，与 DFT 距离吻合；自扩散系数由 $1.2\\times 10^{-9}$ 降至 $0.7\\times 10^{-9}\\,\\text{m}^2/\\text{s}$。

## 方法论细节与常见陷阱
- **最小镜像约定核查（关键！）**：周期性边界条件下，截断半径**必须严格小于**最小模拟盒边长的一半（$r_{\\text{cut}} < L/2$）。演示文中 $r_{\\text{cut}} = 12.5\\,\\text{Å} < 41.5 / 2 = 20.75\\,\\text{Å}$，余量充足（8.25 Å），避免了粒子与自身周期镜像相互作用。
- **固定电荷力场限制**：UFF 不描述电子极化与电荷转移，与 DFT 的 $0.03\\,e$ 电荷转移结论之间存在近似不一致。
- **摘要与正文时长矛盾**：摘要写作 \`200 ps\`，方法节写作 \`2 ns\`——真实审稿时必须标红核实！
- **采样收敛**：对柔性呼吸 MOF（如 MIL-53）或高负载条件，刚性骨架 GCMC（文中误差 <5%）可能失效。`;

export const DEMO_PARAMS: StructuredParams = {
  systemStudied: "CO₂ adsorption in pristine UiO-66 and amine-functionalized UiO-66-NH₂",
  software: ["VASP 6.3", "Gaussian 16", "RASPA2", "LAMMPS"],
  functionals: ["PBE", "B3LYP"],
  dispersion: ["D3(BJ)"],
  basisOrCutoff: ["PAW 520 eV", "6-311++G(d,p)"],
  kPoints: ["2×2×2 Gamma-centered"],
  forceFieldsOrPotentials: ["UFF (flexible harmonic Zr6 cluster in MD)"],
  solvation: ["Dry ideal-gas conditions (no solvent)"],
  ensemblesAndConditions: ["GCMC (μVT), 273–323 K, 0–5+ bar", "MD (NVT), 298 K, Nosé-Hoover, 1 fs, 2 ns"],
  convergenceCriteria: ["EDIFF = 1e-6 eV", "EDIFFG = 1e-4 eV/Å"],
  openScienceLinks: [],
  parameters: [
    { category: "Software", parameter: "Periodic DFT Code", value: "VASP 6.3", sectionRef: "§2.1", sourceQuote: "carried out in VASP 6.3", status: "reported" },
    { category: "DFT", parameter: "XC Functional & Dispersion", value: "PBE-D3(BJ)", sectionRef: "§2.1", sourceQuote: "PBE with Grimme D3(BJ) dispersion correction", status: "reported" },
    { category: "DFT", parameter: "Plane-wave Cutoff", value: "520", unit: "eV", sectionRef: "§2.1", sourceQuote: "plane-wave cutoff of 520 eV", status: "reported" },
    { category: "DFT", parameter: "k-point Mesh", value: "2×2×2 (Gamma-centered)", sectionRef: "§2.1", sourceQuote: "Gamma-centered 2x2x2 k-point mesh", status: "reported" },
    { category: "Convergence", parameter: "Electronic Convergence", value: "1e-6", unit: "eV", sectionRef: "§2.1", sourceQuote: "electronic 1e-6 eV", status: "reported" },
    { category: "Convergence", parameter: "Ionic Force Convergence", value: "1e-4", unit: "eV/Å", sectionRef: "§2.1", sourceQuote: "ionic 1e-4 eV/Angstrom", status: "reported" },
    { category: "QC/Post-HF", parameter: "Cluster Reference Method", value: "B3LYP / 6-311++G(d,p)", sectionRef: "§2.1", sourceQuote: "B3LYP/6-311++G(d,p) in Gaussian 16", status: "reported" },
    { category: "MC/GCMC", parameter: "Force Field & Mixing", value: "UFF, Lorentz-Berthelot", sectionRef: "§2.2", sourceQuote: "UFF force field, Lorentz-Berthelot mixing rules", status: "reported" },
    { category: "MD", parameter: "Non-bonded Cutoff / Box", value: "12.5 (box 41.5)", unit: "Å", sectionRef: "§2.2", sourceQuote: "12.5 Angstrom cutoff (cubic box length 41.5 Å)", status: "reported" },
    { category: "MD", parameter: "Timestep / Thermostat", value: "1 fs / Nosé-Hoover", sectionRef: "§2.2", sourceQuote: "NVT ensemble, Nosé-Hoover thermostat, 1 fs timestep", status: "reported" },
    { category: "MD", parameter: "Production Duration", value: "2 ns（摘要误写 200 ps）", sectionRef: "§2.2 / Abstract", sourceQuote: "total 2 ns", status: "reported" },
    { category: "Validation", parameter: "Replicates / Error Bars", value: "3 independent runs (std dev)", sectionRef: "§2.2", sourceQuote: "across 3 independent runs with standard deviations", status: "reported" },
  ],
  quantitativeResults: [
    { metric: "CO₂ 吸附能（胺基位）", value: "-0.34", unit: "eV", condition: "PBE-D3(BJ), BSSE", comparison: "优于团簇位 -0.29 eV", sourceQuote: "amine site gives E_ads = -0.34 eV", grounded: true },
    { metric: "CO₂ 吸附能（团簇位）", value: "-0.29", unit: "eV", condition: "PBE-D3(BJ)", comparison: "优于窗口位 -0.22 eV", sourceQuote: "the cluster site -0.29 eV", grounded: true },
    { metric: "低压吸附量（298 K, 1 bar）", value: "1.8 → 2.6", unit: "mmol/g", condition: "UiO-66 → UiO-66-NH₂", comparison: "+44%", sourceQuote: "from 1.8 to 2.6 mmol/g at 298 K and 1 bar", grounded: true },
    { metric: "零覆盖等量吸附热 Qst", value: "24 → 33", unit: "kJ/mol", condition: "Clausius-Clapeyron", comparison: "+9 kJ/mol", sourceQuote: "from 24 to 33 kJ/mol", grounded: true },
    { metric: "自扩散系数 D", value: "1.2e-9 → 0.7e-9", unit: "m²/s", condition: "MD NVT 298 K", comparison: "-42%", sourceQuote: "from 1.2e-9 to 0.7e-9 m^2/s", grounded: true },
    { metric: "界面电荷转移量", value: "0.03", unit: "e", condition: "CDD 分析", comparison: "典型物理吸附", sourceQuote: "only ~0.03 e transferred", grounded: true },
  ],
  equations: [
    { label: "吸附能定义", latex: "E_{\\text{ads}} = E(\\text{MOF}+\\text{CO}_2) - E(\\text{MOF}) - E(\\text{CO}_2)", meaning: "负值越大表示吸附越强；需保证三者截断能、k 点与色散设置一致。" },
    { label: "Einstein 扩散关系", latex: "D = \\lim_{t\\to\\infty} \\frac{\\langle |\\mathbf{r}(t)-\\mathbf{r}(0)|^2 \\rangle}{6t}", meaning: "由三维均方位移曲线长时间线性区斜率除以 6 得到自扩散系数。" },
  ],
  reproducibilityGaps: [
    { missingItem: "摘要（200 ps）与方法节（2 ns）的 MD 时长不一致", impact: "无法确认扩散系数线性区是否来自 2 ns 还是 200 ps 轨迹", severity: "high" },
    { missingItem: "缺少 GitHub / Zenodo / NOMAD 公开输入卡与 CIF 坐标", impact: "复现者需自行建模并猜测力场原子类型与部分电荷", severity: "medium" },
    { missingItem: "Gaussian 团簇模型未说明 SCF 收敛标准与 D3 修正", impact: "周期性与团簇方法学口径可能不完全对等", severity: "medium" },
  ],
};

export const DEMO_PRE_SCAN = scanCompChemPaper(DEMO_PAPER_TEXT);
export const DEMO_AUDIT = runCompChemAudit({
  paperText: DEMO_PAPER_TEXT,
  preScan: DEMO_PRE_SCAN,
  structuredParams: DEMO_PARAMS,
});

export const DEMO_META: PaperMeta = {
  sourceType: "demo",
  authors: ["Demo Author A", "Demo Author B"],
  year: 2026,
  journal: "CompChem Analyzer Built-in Showcase (Synthetic Demo)",
  pageCount: 1,
  charCount: DEMO_PAPER_TEXT.length,
  wordCount: countWords(DEMO_PAPER_TEXT),
  modelUsed: "builtin-demo-v2",
  provider: "demo",
  analysisDurationMs: 0,
  tokenUsage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, calls: 0 },
  sections: detectPaperSections(DEMO_PAPER_TEXT),
  preScan: DEMO_PRE_SCAN,
  isDemo: true,
};

export const DEMO_QA: QaMessage[] = [
  {
    id: "demo-q1",
    role: "user",
    content: "这篇示例论文里最值得审稿人追问的方法学漏洞是什么？",
    createdAt: new Date().toISOString(),
  },
  {
    id: "demo-a1",
    role: "assistant",
    content:
      "最核心的 3 个审稿追问点：\n\n1. **文内数据矛盾**：摘要写出 MD 生产时间为 `200 ps`，但 §2.2 方法节写作 `total 2 ns`，相差整整 10 倍，必须核实。\n2. **物理假设不自洽**：DFT 电荷密度差分报告了 `0.03 e` 电荷转移，而 GCMC/MD 使用固定电荷 `UFF` 力场（忽略极化与电荷转移），未测试 DDEC/RESP 或极化力场敏感性。\n3. **实际工况缺失**：模型为完美干态晶胞，未考虑真实 UiO-66 普遍存在的连接体缺失缺陷（missing-linker defects）及烟气中水蒸气（H₂O）对胺基位点的竞争吸附。",
    citations: [
      { label: "位置 0%", snippet: "MD simulations used a 1 fs timestep, NVT ensemble at 298 K, and 200 ps production runs." },
      { label: "位置 45%", snippet: "total 2 ns. Electrostatics were treated with Ewald/PPPM summation." },
    ],
    model: "builtin-demo-v2",
    createdAt: new Date().toISOString(),
  },
];

export const DEMO_ANALYSES: DemoAnalysisSeed[] = [
  {
    direction: "__overview__",
    directionCn: "总览与批判",
    summary: "一句话总览、创新与局限、可复现性清单、术语速查表与阅读路线",
    content: OVERVIEW_CONTENT,
  },
  {
    direction: DEMO_IDENTIFICATION.directions[0].name,
    directionCn: DEMO_IDENTIFICATION.directions[0].nameCn,
    summary: DEMO_IDENTIFICATION.directions[0].briefDescription,
    content: DFT_CONTENT,
  },
  {
    direction: DEMO_IDENTIFICATION.directions[1].name,
    directionCn: DEMO_IDENTIFICATION.directions[1].nameCn,
    summary: DEMO_IDENTIFICATION.directions[1].briefDescription,
    content: MD_CONTENT,
  },
];
