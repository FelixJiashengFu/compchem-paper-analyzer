# CompChem Analyzer v2.4 · 计算化学论文深度解析与复现核查工作台

## 选择入口

| 使用场景 | 入口 |
|---|---|
| 零密钥离线审读 | 浏览器打开 `dist/CompChem-Review.html`，或访问网站 `/review`。支持直接拖拽 `.pdf` / `.docx` / 文本与 14 类真实计算附件，自带示例、六维审计、附件交叉核查、审稿意见草案与 7 类程序结构化输入卡。 |
| 已导入网页的论文 | 在论文页使用顶部面板或快捷键 `1`–`7`（审计 / 参数 / 精读 / 追问 / 工具箱 / 附件交叉核查 / 审稿助手）。服务器只对当前用户拥有的论文返回匹配片段，并将审计摘要注入 LLM 精读与 Q&A、实时标注回答数字溯源状态。 |
| Python、命令行与 MCP | 见 [安装、工具和 Python 示例](README.pypi.md)。离线规则引擎随 `2.4.0` wheel 分发，安装后无需 Node.js，提供 **11 条 CLI 子命令**与 **17 个 MCP 工具**。 |
| 便携技能 | 从 [skills](skills) 或技能 ZIP 中复制所需的整个 `compchem-*` 目录（**共 10 套、50 项检查**）到客户端的技能目录。 |

### 审计、一致性与附件交叉核查

规则引擎读取正文、SI 与上传的计算文件，列出识别到的计算设置，按六个维度打分并执行物理与文献–文件双重核查。网站、离线页、命令行和 MCP 共用同一套 TypeScript 核心规则。

- **附原文出处**：识别到的设置和有原文依据的结论会给出原句、所在文档、页码和章节，例如 `Main · p. 3 · Methods`。
- **区分“用了”和“提到”**：否定句、让步对比句、参考文献和仅在引言/验证对照里出现的方法不算作本文设置；正确拆分平衡段与生产段时长。
- **物理与算术双重核对**：自动换算多种单位同一数值、步数 × 步长与总时长、摘要与正文一致性，并新增 **波长–能量、Gibbs–Helmholtz、Eyring 势垒–速率、k 点–晶胞尺度、电催化 CHE 过电位** 五项物理核对。
- **14 类真实计算附件交叉核查**：离线或在线解析 `POSCAR`/`CONTCAR`、`CIF`、`XYZ`、`INCAR`、`KPOINTS`、`OUTCAR`、`pw.in`、LAMMPS 脚本、GROMACS `.mdp`、CP2K `.inp`、Gaussian `.gjf`/`.log`、ORCA `.inp`/`.out`，自动比对论文声明（泛函、截断能、k 点、时间步长、温度/系综等）与实际附件的一致性与自检风险。
- **7 类结构感知输入卡**：覆盖 VASP、Quantum ESPRESSO、LAMMPS、Gaussian 16、ORCA 6、**GROMACS**、**CP2K**；传入结构文件可自动填充原子坐标、估算 k 点与最小镜像安全盒长并校验电子/多重度奇偶。
- **不适用的维度不计分**：例如纯 DFT 论文不会因为没写控温器而扣分。

### 准确率与盲测验证

用 Europe PMC 的 **34 篇**开放获取论文测试（[benchmark](benchmark/README.md)）：25 篇开发集（Set A + B）与 **9 篇未参与调参的盲测留出集（Set C）**。

| 测试集 | 论文数 | 查准率 | 查全率 | F1 |
|---|---:|---:|---:|---:|
| Set A（开发集，v2.4 修复后） | 14 | 100.0% | 100.0% | 100.0% |
| Set B（开发集，v2.4 修复后） | 11 | 100.0% | 100.0% | 100.0% |
| **Set C（盲测留出集，未针对调参）** | **9** | **90.3%** | **88.2%** | **89.2%** |
| **全部 34 篇合并** | **34** | **96.5%** | **95.7%** | **96.1%** |

全库 34 篇论文上的 `consistency-*` 物理与时长一致性规则共输出 `{'pass': 3, 'info': 6}`，**0 条虚假 warning/error**。遇到未知文献风格时，请以 Set C 的 **~90.3% / 88.2%** 作为客观泛化参考。

### 10 个方向，50 项双语核对

每个技能按方法提出 5 个问题，展示所在文档、可用页码、章节及候选引文。可切换中英文问题、只看未匹配项、导出完整 Markdown 清单。自动模式按正文和补充材料识别方向，手动模式可多选。规则会漏掉图表和改写表达，遇到未匹配项请回到原文核对。

| 技能 ID | 审读重点 |
|---|---|
| [compchem-periodic-dft](skills/compchem-periodic-dft/SKILL.md) | 周期模型、赝势、截断能、k 点与收敛 |
| [compchem-molecular-qc](skills/compchem-molecular-qc/SKILL.md) | 分子量化、基组、电子态、溶剂及热校正 |
| [compchem-md](skills/compchem-md/SKILL.md) | 力场、时间步长、平衡与生产、独立重复 |
| [compchem-free-energy](skills/compchem-free-energy/SKILL.md) | 集体变量、偏置、窗口重叠与统计误差 |
| [compchem-mlip](skills/compchem-mlip/SKILL.md) | 参考数据、数据划分、验证和适用范围 |
| [compchem-spectroscopy](skills/compchem-spectroscopy/SKILL.md) | 激发态、光谱归属、展宽与实验对照 |
| [compchem-gcmc](skills/compchem-gcmc/SKILL.md) | 吸附模型、逸度、采样与吸附量口径 |
| [compchem-transition-state](skills/compchem-transition-state/SKILL.md) | 反应路径、过渡态验证与势垒基准 |
| [compchem-electrocatalysis](skills/compchem-electrocatalysis/SKILL.md) | 电化学双电层/溶剂、CHE/恒电位参考态、ZPE/pH 与过电位校核 |
| [compchem-qmmm](skills/compchem-qmmm/SKILL.md) | QM/MM 划分与连接原子、静电嵌入与力学嵌入、边界截断与态平均 |

### 安装 MCP

支持 MCPB 0.4 和 uv 运行时的客户端可以导入 `.mcpb`，首次启动需要下载依赖。其他客户端可先安装 wheel，再按 [JSON 示例](examples/mcp.json) 或 [Codex TOML 示例](examples/codex.toml) 配置 `compchem-paper-mcp` 的绝对路径。默认只接收调用中提供的文本。需要按路径读论文或附件目录时，单独指定服务端环境变量 `COMPCHEM_PAPER_ROOT` 为专用目录。返回给宿主的引文可能被宿主发送到模型，使用未公开数据前请确认宿主配置。

### 从源码构建发行文件

开发环境建议 Node.js 22、pnpm 10.4.1 和 Python 3.12，构建脚本要求 Python 3.11 以上。以下命令在仓库根目录和已激活的 Python 虚拟环境中执行。

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm check
pnpm build
pnpm build:review
pnpm build:engine
python -m pip install build twine pytest
python -m build --outdir artifacts
python -m twine check --strict artifacts/*.whl artifacts/*.tar.gz
python -m pip install ./artifacts/compchem_paper_analyzer-2.4.0-py3-none-any.whl
python -m pytest -q
python scripts/package_mcp.py
compchem-paper analyze examples/paper.txt --si examples/si.txt --format md
compchem-paper verify examples/paper.txt examples/claims.json
compchem-paper peer-review examples/paper.txt --venue nature --lang bilingual
compchem-paper check-artifacts examples/paper.txt POSCAR INCAR
```

单文件审读页在 `dist/CompChem-Review.html`，wheel、sdist、MCPB 和技能包在 `artifacts/`。源仓库中的 TypeScript 规则变动后请重跑 `build:engine` 再打包。sdist 内已带引擎。从 wheel 构建的 MCPB 不依赖本项目已上传 PyPI。CI 只生成构件，不自动发布。

示例的 3 项数值声明仅第 1 项匹配。第 2 项符号相反，第 3 项单位错误。规则检查局部数字与相邻单位，仍须人工核对每个数字的物理含义。

## 网页工作台

> 上传一篇计算化学论文（PDF / DOCX + 可选 **Supporting Information 补充材料** + **真实计算输入/输出/结构附件** / 粘贴文本 / arXiv / **DOI**），
> 自动执行**零成本领域预扫描、六维可复现性审计与 5 项物理矛盾检测**、**论文–附件一致性交叉核查**、**结构化计算参数矩阵提取与数值原文核验**、
> **VASP / Quantum ESPRESSO / LAMMPS / Gaussian / ORCA / GROMACS / CP2K 结构感知输入卡生成**、
> **5 套期刊核查清单与中英双语同行评审意见草稿**，
> 逐研究方向深度解析，并支持**审计锚定 + 数字溯源验证的多轮追问对话**、
> **带跨协议预警的多论文横向对比矩阵**、**离线计算化学工具箱**与**多格式导出**（Markdown / 独立 HTML / BibTeX / CSV / LaTeX / JSON）。

深紫 → 青绿渐变学术风界面 · 本地离线 KaTeX 公式 + GFM 表格与可勾选清单 · 本地原子 JSON 持久化（重启不丢）

---

## ✨ 快速开始（本地模式，1 分钟）

无需 MySQL、无需 S3、无需任何平台账号：

```bash
pnpm install
LOCAL_MODE=1 pnpm dev        # 打开 http://localhost:3000
```

1. **配置模型**（11 种预设，Key 仅存浏览器本地，支持一键 **「测试连接」** 测延迟与诊断错误）：
   - 国内直连：**DeepSeek**（`deepseek-chat` / `deepseek-reasoner`）、**通义千问 Qwen**、**智谱 GLM**、**Kimi**、**硅基流动 SiliconFlow**
   - 国际模型：**OpenAI**、**Anthropic Claude（原生 Messages API）**、**Google Gemini**、**OpenRouter**
   - 本地部署：**Ollama（免 Key）**、任意 **OpenAI 兼容自定义端点**（vLLM / LM Studio / OneAPI）
   - 支持单独指定 **快速提取模型（Fast）** 与 **上下文预算（12k / 24k / 48k / 96k 字符）**。
2. 或者直接点 **「先看示例论文（免 Key）」** —— 内置 UiO-66 吸附演示论文，直接呈现六维审计评分、参数矩阵、定量核验、可勾选复现清单、示范追问与工具箱。
3. 导入真实论文：主论文 + **可选 SI** 拖拽上传、粘贴文本、**arXiv**（PDF → HTML5 → 摘要三级降级）、或 **DOI**（Crossref + OpenAlex 开放获取 PDF）。

> 本地模式默认原子持久化至 `.local-data/store.json`（已加入 `.gitignore`），重启服务文献库与追问记录不会丢失；
> 设为 `LOCAL_PERSIST=0` 可切回纯内存模式。生产环境仍完整兼容原有 MySQL + S3 路径（零破坏性迁移）。

---

## 🚀 核心能力矩阵

| 模块 | 能力 |
|---|---|
| **多模态论文与附件入口** | PDF/DOCX（魔数校验、分页 `[Page N]` 标记、断字连字符/连字修复）+ **Supporting Information (SI) 合并与事后追加** + **14 类真实计算附件（POSCAR/CIF/XYZ/INCAR/KPOINTS/OUTCAR/pw.in/LAMMPS/.mdp/CP2K/Gaussian/ORCA）浏览器端零依赖拖拽解析**、粘贴文本、arXiv、**DOI**、免 Key 示例 |
| **多厂商 LLM 引擎** | 11 种预设 + **原生 Claude Messages API**、`json_schema → json_object → 纯文本 JSON` 自动降级、推理模型 `<think>` 标签剥离、Token 用量与耗时统计、**实时连接测速** |
| **零成本领域预扫描** | `compchemExtractor.ts` 毫秒级识别 40+ 计算软件、28+ 泛函、色散修正、基组/赝势、Post-HF、力场、MLIP、溶剂模型、系综/控温器、开放科学仓库链接（GitHub/Zenodo/NOMAD/CCDC 等） |
| **六维可复现性与物理审计** | `compchemAudit.ts` + `consistency.ts` 确定性规则给出 0–100 分与 A/B/C/D 等级，并新增 **5 项物理与热力学一致性检验**（光谱换算、Gibbs–Helmholtz、Eyring 势垒–速率、k 点–晶胞尺度、电催化 CHE 过电位） |
| **参数矩阵 & 数值核验** | 自动提取结构化计算参数与核心定量结果，并用 `verifyNumericGrounding()` **逐项核对 LLM 输出数字是否真实出现在原文**（防幻觉），支持按类别筛选、查看原文引句、一键复制 **CSV / LaTeX booktabs** |
| **深度精读 & 同行评审助手** | `remark-gfm` + 本地 `katex` 离线渲染可勾选清单；精读与多轮追问**自动注入确定性审计摘要**；内置 `PeerReviewPanel` 生成带原文引证的 **Major / Minor** 审稿意见与 **5 套期刊核查清单**（General / Nature / ACS / RSC / JCP） |
| **审计闭环追问助手** | 多轮对话自动跨语言检索正文 + SI 片段（带页码出处），每条 AI 回复自动执行 `verifyQaReplyGrounding` 数字核验并展示验证徽章 |
| **多论文横向对比 (`/compare`)** | 文献库多选论文横向对照，自动生成 **跨协议不可比性预警**（泛函族/色散/溶剂/力场/系综混比检测）+ **Recharts 图表** + **AI 交叉综述** + Markdown / **CSV / LaTeX** 导出 |
| **离线工具箱 & 7 类输入卡** | 内置 `CODATA` 精确常数工具、Eyring 速率与 k 点估算，支持 **VASP / Quantum ESPRESSO / LAMMPS / Gaussian 16 / ORCA 6 / GROMACS / CP2K** 结构感知输入卡生成 |
| **工程化与快捷键** | GitHub Actions 自动 CI（`test` / `check` / `build`）、Vite 分包加载；工作台支持快捷键 **`1`–`7`** 秒切面板（含 `6` 附件交叉核查、`7` 审稿助手）、`j`/`k` 切换章节、BibTeX 复制与对比跳转 |
| **多格式导出 & 全篇打印** | 完整报告 **Markdown (`.md`)**、独立离线 **HTML (`.html`，XSS 安全转义)**、**JSON 数据包**、**BibTeX (`.bib`)**、**参数表 CSV**；**打印全篇**自动输出所有章节 + 审计 + 参数矩阵（白底学术版式） |

---

## 🏗️ 架构

```text
shared/
  compchemTypes.ts       前后端共享类型 + 内部保留行标记（零 MySQL 迁移兼容）
  llmPresets.ts          11 种模型服务商与上下文预算单一数据源
  compchemCalc.ts        离线计算化学换算与自检（能量 / Eyring / PBC / k 点）
  evidence.ts            参考文献屏蔽、否定句判断、原句与页码章节定位
  methodKeywords.ts      泛函、基组、溶剂在 VASP / QE / Gaussian / ORCA 中的关键词
  consistency.ts         单位换算、模拟步数与 5 项物理/热力学一致性文内核对
  artifactParser.ts      14 类真实计算输入/输出/结构文件解析与自检
  artifactDiff.ts        论文声明 vs 计算附件交叉核查引擎
  inputTemplates.ts      7 类程序（含 GROMACS / CP2K）结构感知输入卡生成器
  peerReview.ts          中英双语 Major/Minor 审稿意见 + 5 套期刊核查清单
  compareEngine.ts       统一多论文横向对比引擎与跨协议不可比性预警
  reviewSkills.ts        10 套双语审读技能（50 项检查）
  settings.ts            识别到的计算设置清单（界面、报告、命令行共用）
  buildReport.ts         多格式导出引擎（MD / HTML / BibTeX / CSV / LaTeX / JSON / 对比报告）

server/
  llmProvider.ts         多协议 LLM 引擎（OpenAI 兼容 + 原生 Claude）+ JSON 智能降级 + 测速
  paperText.ts           文本精修（断字/连字修复）、分节、SI 合并、DOI 解析、跨语言 RAG 检索
  compchemExtractor.ts   零成本领域预扫描器 + 数值原文核验（防幻觉），每个识别项附原句
  compchemAudit.ts       六维可复现性与科学规范确定性审计引擎
  paperAnalysis.ts       全流程编排（审计摘要注入 LLM + Q&A 数字溯源验证 + 附件核查/审稿/对比）
  offlineEngine.ts       面向 Python `mini-racer` 与浏览器的无状态离线引擎入口
  uploadRoute.ts         /api/llm/test /api/upload (+SI) /api/paper/:id/supplement /api/text /api/arxiv /api/doi /api/demo
  localStore.ts          本地模式原子 JSON 文件持久化（.local-data/store.json）
  routers.ts             tRPC 路由（paper.getBundle / verifyArtifacts / draftPeerReview / askQuestion / compare）

client/src/
  lib/localFileParser.ts           零依赖纯浏览器端 PDF / DOCX / 文本与计算附件拖拽解析
  components/LlmSettingsPanel.tsx  通用模型设置（含测试连接，首页与弹窗复用）
  components/MarkdownRenderer.tsx  GFM 表格 + 离线 KaTeX + 可勾选清单 + 代码复制
  components/CompChemLab.tsx       离线计算化学验算工具箱 + 7 类结构感知输入卡
  components/AuditDashboard.tsx    六维审计、计算设置与原文出处（工作台和离线页共用）
  components/ArtifactDiffView.tsx  论文–计算附件交叉核查对比面板
  components/PeerReviewPanel.tsx   双语 Major/Minor 审稿意见与期刊核查清单面板
  components/PaperQaPanel.tsx      原文溯源与数字核验徽章追问面板
  pages/Home.tsx                   四入口（上传+SI / 文本 / arXiv / DOI）+ 示例体验
  pages/ReviewPage.tsx             单文件离线拖拽审读页（同步编译为独立 Dist HTML）
  pages/AnalysisPage.tsx           深度解析工作台（快捷键 1–7 / 全篇打印）
  pages/HistoryPage.tsx            文献库（搜索/筛选/多选对比/行内删除确认）
  pages/ComparePage.tsx            多论文方法学对比矩阵 + 不可比性预警 + CSV/LaTeX/AI 综述
```

> **零迁移兼容设计**：新增的结构化产物（`__meta__`、`__params__`、`__audit__`、`__qa__`）沿用原有 `__overview__` 约定存入 `analyses` 表，`drizzle/schema.ts` 无需任何破坏性变更，同时兼容 MySQL 生产部署与本地 JSON 持久化。

---

## 🧪 测试与构建

```bash
pnpm test         # Vitest 单元测试（提取器、审计引擎、计算工具、多协议 LLM、文本精修/检索、导出器、持久化、路由权限）
pnpm check        # TypeScript 严格类型检查
pnpm build        # Vite 前端 + esbuild 服务端生产构建
```

---

## 🐛 本次修复的历史缺陷

1. **DeepSeek 等模型方向识别崩溃**：原代码强制发送 `response_format: { type: "json_schema", strict: true }`，改为按厂商能力 `json_schema → json_object → 纯文本 JSON` 自动降级并剥离 `<think>` 标签。
2. **Markdown 表格与复选框失效**：补装 `remark-gfm`，术语速查表、参数对比表与可复现清单现已正常渲染并支持点击勾选。
3. **示例论文科学表述错误**：修正 `MD_CONTENT` 中写反的最小镜像约定（应为 $r_{\text{cut}} < L/2$），修正 `that59` 与 `Nomé-Hoover` 笔误。
4. **KaTeX CDN 版本错配**：改为直接打包本地 `katex@0.17.0` CSS，离线可用且与运行时一致。
5. **打印只打印当前标签页**：新增 `.print-only` 全篇渲染视图，一键打印完整报告。
6. **本地模式重启丢数据**：升级原子 JSON 文件持久化（`.local-data/store.json`）。
7. **历史页死代码与嵌套按钮无障碍缺陷**：彻底清理 `HistoryPage.tsx` 并升级为独立复选框 + 行内删除确认。

## 许可

MIT（沿用原仓库 `package.json` 的 license 字段）。
