# 更新日志

## 2.4.0 · 2026-12-25

### 新增

- **真实计算文件解析器与论文–附件交叉核查（Artifact Parser & Diff）**：
  - `shared/artifactParser.ts` 支持 **14 种**真实输入/输出/结构文件格式：`POSCAR`/`CONTCAR`、`CIF`、`XYZ`、`INCAR`、`KPOINTS`、`OUTCAR`、Quantum ESPRESSO `pw.in`、LAMMPS `in.*`/`*.lmp`、GROMACS `.mdp`、CP2K `cp2k.inp`、Gaussian `.gjf`/`.com` 与 `.log`、ORCA `.inp` 与 `.out`，内置自检（异常终止、虚频数、电子数/自旋多重度奇偶校验、无约束过大地步长 `dt >= 2 fs`、MIC `r_cut >= L/2` 等）。
  - `shared/artifactDiff.ts` 与 `check-artifacts` CLI、`verify_artifacts` / `verify_artifact_files` MCP 工具及 Web `/ 离线页` Artifacts 标签页（快捷键 `6`），自动对照正文提取设置与真实计算文件的吻合/冲突/缺失。
  - `shared/inputTemplates.ts` 扩展为 **7 类目标程序**（新增 **GROMACS** `.mdp` 与 **CP2K** `cp2k.inp`），支持从 `POSCAR`/`CIF`/`XYZ`/`.gjf`/`.inp` 读取真实体系结构（晶胞向量→建议 k 点网格、最小镜像安全盒长、坐标块、原子数/电子数自旋多重度）。
- **物理与热力学深度一致性核查 + 10 个审读技能（50 项检查）**：
  - `shared/consistency.ts` 与 `server/compchemAudit.ts` 新增 5 项物理一致性校验：`consistency-wavelength-energy`（nm / eV 光谱换算）、`consistency-gibbs-helmholtz`（$\Delta G = \Delta H - T\Delta S$ 校核）、`consistency-eyring-barrier`（能垒与速率量级核验）、`consistency-kpoint-cell`（k 点与晶胞反比校验）和 `consistency-che-overpotential`（电催化过电位与自由能台阶校验）。
  - 新增 2 套独立便携技能（共 **10 套技能、50 项双语检查**）：[compchem-electrocatalysis](skills/compchem-electrocatalysis/SKILL.md) 与 [compchem-qmmm](skills/compchem-qmmm/SKILL.md)。
- **同行评审助手、5 套期刊核查清单与统一多篇对比引擎**：
  - `shared/peerReview.ts` 生成基于原文证据引用的中/英/双语 Major & Minor 审稿意见，内置 5 套投稿核查清单（`general`、`nature`、`acs`、`rsc`、`jcp`）；配套 Web 面板 `PeerReviewPanel.tsx`（快捷键 `7`）、CLI `peer-review` 与 MCP `draft_peer_review`、`reproducibility_audit` 提示词。
  - `shared/compareEngine.ts` 统一多论文比较矩阵、跨协议不可比性警告（泛函族/色散/溶剂模型/力场/系综混比预警）及 Markdown / CSV / LaTeX 导出；新增 `batch` 批量比较子命令。
- **零依赖离线拖拽解析与 Web AI–规则闭环**：
  - `client/src/lib/localFileParser.ts` 在纯浏览器静态环境（`dist/CompChem-Review.html` 及 `/review`）实现 `.pdf`（FlateDecode + ToUnicode CMap）、`.docx`（ZIP + deflate-raw XML）、纯文本与 14 类计算文件拖拽解析。
  - `server/paperAnalysis.ts` 将确定性审计摘要（`formatAuditDigestForLlm`）直接注入大模型精读与多轮追问上下文，并在 `PaperQaPanel.tsx` 中实时显示回答数字溯源核验徽章（`verifyQaReplyGrounding`）。
- **Set C 盲测基准**：`benchmark/papers.json` 扩充至 **34 篇** OA 论文（新增 9 篇盲测留出集 Set C），`benchmark/run.py` 输出分组精确率/召回率/F1、逐字段汇总与一致性检查统计。

### 改变与修复

- **修复 `v2.3` 全部 4 类基准提取错误（Set A + B 25 篇升至 100.0% / 100.0%）**：改进 `shared/evidence.ts` 与 `server/compchemExtractor.ts`，严格区分平衡阶段与生产阶段时长、排除结果讨论阈值/温度误判、保留并存的 `D3 (unspecified)` 与 `D3(BJ)`、过滤让步/否定/验证对比提及及 SMD 微溶剂化显式水分子。
- 修复 `shared/consistency.ts` 中非 ASCII 字符（`Å`、`s⁻¹`）后 `\b` 边界导致部分一致性正则未命中的问题。
- MCP 服务器扩充至 **17 个工具**、**3 个提示词**、**2 个技能资源端点**。

## 2.3.0 · 2026-12-24

### 新增

- 识别到的设置和有原文依据的审计结论附原句、页码与章节，网站、离线页、Markdown 报告、命令行和 MCP 均可查看。
- 离线单文件页加入六维审计和计算设置清单，此前只有专项审读。
- 识别软件版本、电荷密度截断能、k 点间距、方法/基组组合、溶剂、Hubbard U、真空层、平衡时长和模拟温度。
- 核对两种单位给出的同一数值、步数 × 步长与总时长、摘要与正文的模拟时长。
- 审计新增 D3 阻尼形式、重复色散、U 值、过渡态频率、电荷密度截断能、真空层和 GCMC 采样。
- `benchmark/` 用 25 篇开放获取论文测量提取准确率。
- LICENSE 文件（MIT，与已发布包的声明一致）。

### 改变

- 参考文献、否定句和仅被提到的方法不再计入本文设置。
- 不适用的审计维度显示“不适用”，不再计分。同一篇论文的分数会与 2.2.0 不同。
- 输入卡按各程序核对过的关键词生成，每个数值注明取自原文还是默认值。无法对应的泛函、基组和溶剂留作占位符。

### 修复

- “Gaussian smearing”不再识别为 Gaussian 软件，“quantum efficiency (QE)”不再识别为 Quantum ESPRESSO。
- 超胞尺寸不再当作 k 点网格，CP2K 的网格截断能不再写入 VASP 的 ENCUT。
- CO 分子不再被当作钴（Co）而触发开壳层提示。
- 粘连引文编号的名称可以识别，例如“B3LYP62”“GROMACS 202264”。
