/**
 * 示例论文（演示数据）。
 *
 * 目的：无 API Key、无 Manus 部署时，也能一键看到完整的解析效果。
 * 这是一篇虚构但符合计算化学论文范式的示例：标题与摘要明确标注为演示，
 * 请勿引用其中数值作为真实文献结论。
 */

export const DEMO_FILE_NAME = "示例论文_CO2在UiO-66上的吸附_演示.pdf";
export const DEMO_TITLE =
  "【示例论文·演示】DFT 与分子动力学研究 CO₂ 在氨基功能化 UiO-66 上的吸附机制";

export const DEMO_PAPER_TEXT = `【示例论文·演示文本，非真实文献】
Title: Density Functional Theory and Molecular Dynamics Study of CO2 Adsorption on Amine-Functionalized UiO-66 Metal-Organic Frameworks

Abstract: We investigate CO2 adsorption in UiO-66 and UiO-66-NH2 using periodic density functional theory (DFT) with the PBE-D3(BJ) functional and classical molecular dynamics (MD) simulations with the UFF force field. Grand canonical Monte Carlo (GCMC) simulations predict that amine functionalization increases the low-pressure CO2 uptake from 1.8 to 2.6 mmol/g at 298 K and 1 bar, and raises the isosteric heat of adsorption from 24 to 33 kJ/mol. DFT calculations show that the -NH2 group forms a hydrogen-bonding interaction with CO2 (N...C distance 3.1 Å), while the dominant contribution remains dispersion interaction with the Zr6O4(OH)4 cluster. Basis set superposition error (BSSE) corrections and zero-point energy were included. Pseudopotential plane-wave calculations were performed with a 520 eV cutoff and a 2x2x2 Monkhorst-Pack k-point grid. MD simulations used a 1 fs timestep, NVT ensemble at 298 K, and 200 ps production runs. Radial distribution functions confirm enhanced CO2 density near the linker amine sites. Our results suggest that59 functionalization mainly improves low-pressure affinity rather than saturation capacity.

1. Introduction
Metal-organic frameworks (MOFs) such as UiO-66 (Zr6O4(OH)4(BDC)6) are promising adsorbents for post-combustion carbon capture because of their high surface area, tunable pores and exceptional chemical stability. Experimental studies report CO2 uptakes of 2-3 mmol/g at ambient conditions, but the molecular origin of amine enhancement remains debated: is it chemisorption-like hydrogen bonding or simply increased electrostatic field from the polar -NH2 group? Addressing this question requires a combination of electronic-structure theory and statistical mechanics sampling, which is the strategy of the present work combining periodic DFT, GCMC and MD.

2. Computational Methods
2.1 DFT calculations. Periodic DFT calculations were carried out with the projector augmented wave (PAW) method. The exchange-correlation functional was PBE with Grimme D3(BJ) dispersion correction. A plane-wave cutoff of 520 eV, Gamma-centered 2x2x2 k-point mesh, and strict convergence thresholds (electronic 1e-6 eV, ionic 1e-4 eV/Angstrom) were used. Adsorption energies were computed as E_ads = E(MOF+CO2) - E(MOF) - E(CO2), with BSSE and ZPE corrections. Cluster models cut from the periodic structure were additionally treated with B3LYP/6-311++G(d,p) in Gaussian 16 for frequency analysis.
2.2 Monte Carlo and MD. GCMC adsorption isotherms were simulated with the UFF force field, Lorentz-Berthelot mixing rules, a 12.5 Angstrom cutoff, and 1e5 equilibration plus 1e5 production moves at 273-323 K. MD simulations (LAMMPS) used flexible-framework harmonic bonded terms for the Zr6 cluster, NVT ensemble, Nosé-Hoover thermostat, 1 fs timestep after flexiblebond equilibration, total 2 ns. Diffusion coefficients were obtained from the Einstein relation D = lim <|r(t)-r(0)|^2>/(6t).

3. Results and Discussion
3.1 Adsorption sites from DFT. Three candidate sites were compared: (i) near the -NH2 group on the linker, (ii) inside the tetrahedral cage near the Zr6 cluster, (iii) at the cage window. The amine site gives E_ads = -0.34 eV (PBE-D3, BSSE corrected), the cluster site -0.29 eV, and the window -0.22 eV. Removing the D3 correction reduces binding by ~40%, proving dispersion dominates. Charge-density difference analysis shows only ~0.03 e transferred, consistent with physisorption rather than carbamate chemisorption under dry conditions.
3.2 Isotherms from GCMC. Simulated isotherms match the shape of experimental type-I isotherms. UiO-66-NH2 shows higher uptake below 0.3 bar but converges with pristine UiO-66 above 5 bar, i.e. functionalization improves affinity, not capacity. Isosteric heats from Clausius-Clapeyron analysis: 33 kJ/mol (NH2) vs 24 kJ/mol (pristine) at zero coverage.
3.3 Dynamics. MD radial distribution functions g(r) show a first peak for CO2 carbon around amine nitrogen at 3.1 Angstrom. Self-diffusion decreases from 1.2e-9 to 0.7e-9 m^2/s upon functionalization, consistent with stronger binding. Framework flexibility changes uptake by less than 5% versus the rigid model, justifying the rigid approximation used in GCMC (with caution at high loading).

4. Conclusions
Periodic DFT + GCMC + MD together show amine functionalization of UiO-66 enhances low-pressure CO2 affinity mainly through dispersion-assisted polar interactions, not strong chemisorption. Design guidance: at post-combustion partial pressure (~0.15 bar) affinity matters most, so -NH2 is beneficial; for high-pressure storage, pore volume matters more. Limitations include the GGA functional's band/interface errors, fixed-charge force field neglecting polarization, dry ideal-gas conditions neglecting water competition, and defect-free perfect crystals whereas real UiO-66 contains linker vacancies.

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
    "【示例论文·演示摘要】本文用周期性 DFT（PBE-D3）与经典分子动力学/GCMC 研究 CO₂ 在 UiO-66 与 UiO-66-NH₂ 上的吸附：氨基功能化把低压吸附热从 24 提升到 33 kJ/mol、298 K/1 bar 吸附量从 1.8 升到 2.6 mmol/g，但饱和容量基本不变——提升的是亲和力，而非容量；DFT 表明主导作用仍是色散力，胺基位点仅形成弱氢键（物理吸附）。",
  keywords: ["UiO-66", "CO₂ 捕集", "DFT-D3", "GCMC", "分子动力学", "吸附等温线", "金属有机框架"],
  directions: [
    { name: "Density Functional Theory (DFT)", nameCn: "密度泛函理论", briefDescription: "用 PBE-D3(BJ) 计算 CO₂ 在三个候选位点的吸附能与电荷转移" },
    { name: "Molecular Dynamics & GCMC", nameCn: "分子动力学与蒙特卡洛吸附", briefDescription: "GCMC 给等温线，MD 给扩散系数与径向分布函数" },
  ],
};

const OVERVIEW_CONTENT = `> ⚠️ 本节为演示首页的示例解析，基于虚构示例论文文本撰写，用于展示报告结构；数值请勿当作真实文献引用。

## 一句话总览
氨基功能化 UiO-66 提升的是 CO₂ 的**低压亲和力**（吸附热 24→33 kJ/mol），而不是饱和容量——这对燃烧后捕集（约 0.15 bar 分压）是利好，对高压储存意义不大。

## 核心贡献
1. 用「周期 DFT 定点位 → GCMC 定等温线 → MD 定动力学」的三层证据链，把“胺基增强吸附的分子起源”讲清：不是化学吸附成键，而是色散主导 + 弱氢键辅助。
2. 给出可操作的设计判据：低压区拼亲和力、高压区拼孔容，功能化策略要看应用场景。

## 局限与假设（批判性阅读）
- **泛函层面**：PBE 是 GGA 泛函，对色散靠外挂 D3 修正；吸附能 −0.34 eV 的绝对值随泛函/色散方案可漂移 ±0.1 eV 量级，应看相对趋势。
- **力场层面**：UFF 是固定电荷力场，忽略极化与电荷转移，与 DFT 得出的 0.03 e 电荷转移并不自洽（演示文内矛盾点，真实论文应交代）。
- **模型理想化**：完美晶胞、无缺陷、无水竞争。真实 UiO-66 普遍有连接体缺失缺陷，潮湿烟气下胺基还会吸附水，结论需打折。
- **采样**：MD 仅 2 ns、刚性骨架 GCMC 误差在文内自报 <5%，可信但边界条件狭窄。

## 可复现性清单（照着就能复刻）
- [ ] 结构：UiO-66 / UiO-66-NH₂ 理想晶胞，Zr₆O₄(OH)₄ 团簇完整连接
- [ ] DFT：PAW + PBE-D3(BJ)，截断能 520 eV，k 点 2×2×2，电子收敛 1e-6 eV
- [ ] 吸附能定义 $E_{ads}=E_{MOF+CO_2}-E_{MOF}-E_{CO_2}$，含 BSSE 与 ZPE 修正
- [ ] GCMC：UFF 力场，截断 12.5 Å，平衡/生产各 1e5 步，温度 273–323 K
- [ ] MD：LAMMPS，NVT 298 K，Nomé-Hoover，1 fs，2 ns，扩散系数用 Einstein 关系

## 术语速查
| 术语 | 一句话 |
|---|---|
| 吸附热 $Q_{st}$ | 填满材料时放出的热量，越大越“抓得牢”，低压亲和力的直接量度 |
| GCMC | 在化学势(压强)固定下让分子进出孔道的蒙特卡洛采样，直接给等温线 |
| BSSE | 基组叠加误差：分子互相“借”轨道显得更稳定，需扣除才是真实结合能 |

## 阅读路线建议
- **5 分钟**：只看本总览 + 结论章，记住“亲和力 vs 容量”的区分。
- **30 分钟**：加看 DFT 位点能比较图（演示文 §3.1），理解为什么去掉 D3 后结合能掉 40%。
- **深入复刻**：按上面清单逐项对软件参数，重点核对色散修正与缺陷模型。

## 后续可追问的方向
含水条件下的竞争吸附、连接体缺陷对位点能的影响、用极化力场或 AIMD 重算胺基位点、混合基质膜中的传质表现。`;

const DFT_CONTENT = `> ⚠️ 演示内容，基于虚构示例论文撰写。

## 核心概念
密度泛函理论（DFT）用电子密度代替波函数求解多体问题：Hohenberg–Kohn 定理保证基态能量是密度的泛函，Kohn–Sham 方程把问题化为单电子轨道自洽：

$$\\hat{H}\\psi_i = \\varepsilon_i \\psi_i, \\qquad E = E[\\rho(\\mathbf{r})]$$

其中交换关联泛函 $E_{xc}$ 是近似的源头——演示文用 PBE（GGA）+ D3(BJ) 色散修正，正是对“PBE 本身没有长程色散”的补丁。

## 论文中的具体应用
- 周期性平面波 DFT 比较三个候选吸附位点（胺基位 −0.34 eV、团簇位 −0.29 eV、窗口 −0.22 eV）；
- 吸附能定义 $E_{ads}=E_{MOF+CO_2}-E_{MOF}-E_{CO_2}$，并做基组叠加误差（BSSE）与零点能修正；
- 电荷密度差分显示仅约 0.03 e 转移 → 判定为物理吸附而非化学吸附；
- 方法学交叉验证：团簇模型另用 B3LYP/6-311++G(d,p) 算频率，检查周期模型结论是否稳健。

## 关键参数（复现要点）
截断能 520 eV；k 点 2×2×2 Monkhorst-Pack；电子收敛 1×10⁻⁶ eV、力收敛 1×10⁻⁴ eV/Å。**评判一篇 DFT 工作先看这张表**：截断能/k 点决定“算准没有”，泛函/色散决定“模型对不对”。

## 优势、局限与适用范围
- ✅ 能预测位点优先级与电荷转移等电子层面的问题；
- ⚠️ 演示文的要害教训：去掉 D3 后结合能下降约 40%，说明弱相互作用体系里**色散方案本身就是结论的一部分**，换一种色散修正排序可能变化；
- ⚠️ GGA 泛函对带隙/界面电荷转移有系统误差，关键结论宜用杂化泛函或 RPA 复核（演示文未做）。

## 与其他方向的协同
DFT 先画出“哪里最容易吸附”，GCMC/MD 再回答“宏观上有多少、动得有多快”：电子结构给机理，统计力学给可测量的等温线与扩散系数——单靠任何一层都不足以支撑设计结论。`;

const MD_CONTENT = `> ⚠️ 演示内容，基于虚构示例论文撰写。

## 核心概念
分子动力学（MD）按牛顿方程积分原子轨迹：

$$m_i \\frac{d^2\\mathbf{r}_i}{dt^2} = -\\nabla_i U(\\mathbf{r}_1,\\dots,\\mathbf{r}_N)$$

力 $U$ 来自力场（演示文用固定电荷 UFF）。巨正则蒙特卡洛（GCMC）则在化学势固定下允许分子进出孔道，直接模拟实验等温线——两者一“动”一“进出”，互补而非重复。

## 论文中的具体应用
- **GCMC**：温度 273–323 K 扫等温线；胺基化后 1 bar 吸附量 1.8→2.6 mmol/g，但 5 bar 以上趋平；用 Clausius–Clapeyron 关系由不同温度等温线提取吸附热（24→33 kJ/mol）；
- **MD**：NVT 298 K、1 fs 步长、共 2 ns；径向分布函数 $g(r)$ 在胺氮附近 3.1 Å 出现第一峰，与 DFT 的 N···C 距离互证；
- **扩散系数**用 Einstein 关系 $D=\\lim_{t\\to\\infty}\\langle|\\mathbf{r}(t)-\\mathbf{r}(0)|^2\\rangle/6t$，胺基化后从 1.2×10⁻⁹ 降到 0.7×10⁻⁹ m²/s——抓得牢就动得慢，二者是同一枚硬币。

## 方法论细节与陷阱
- 刚性骨架近似：演示文自报误差 <5%，但高负载、柔性呼吸型 MOF（如 MIL-53）上绝不能想当然；
- 固定电荷力场忽略极化：与 DFT 的电荷转移结果不自洽，是全文学审查时最该追问的一点；
- 采样量：2 ns 对这组量足够算扩散趋势，但对稀有跳跃事件（穿窗）偏短；
- 截断半径 12.5 Å 必须大于盒子边长一半，否则周期性边界下会自相干——看 Methods 时顺手核对。

## 前沿与贡献定位
演示文的价值不在某个单独的数值，而在于把 DFT 位点、GCMC 容量、MD 动力学三套语言对齐到同一个设计问题——“低压亲和力 vs 高压容量”——这正是计算化学指导实验选材的典型范式。`;

export const DEMO_ANALYSES: DemoAnalysisSeed[] = [
  {
    direction: "__overview__",
    directionCn: "总览与批判",
    summary: "一句话总览、创新与局限、可复现性清单、术语表与阅读路线",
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
