# CompChem Analyzer v2.3 · 计算化学论文深度解析工作台

## 选择入口

| 使用场景 | 入口 |
|---|---|
| 快速审读 | 浏览器打开 `CompChem-Review.html`，或访问网站 `/review`。可粘贴正文和 SI，试用 DFT + MD 示例，无需模型密钥。 |
| 已导入网页的论文 | 在论文页点「专项审读」或按 `5`。服务器只对当前用户拥有的论文返回匹配片段。 |
| Python、命令行与 MCP | 见 [安装、工具和 Python 示例](README.pypi.md)。离线规则引擎随 wheel 分发，安装后无需 Node.js。 |
| 便携技能 | 从 [skills](skills) 或技能 ZIP 中复制所需的整个 `compchem-*` 目录到客户端的技能目录。 |

### 审计与原文出处

规则引擎读取正文和 SI，列出识别到的计算设置，再按六个维度核对。网站、离线页、命令行和 MCP 用同一套规则。

- **附原文出处**：识别到的设置和有原文依据的结论会给出原句、所在文档、页码和章节，例如 `Main · p. 3 · Methods`。
- **区分“用了”和“提到”**：否定句、参考文献和仅在引言里出现的方法不算作本文设置。
- **区分容易混淆的数值**：波函数与电荷密度截断能，平衡与生产时长，超胞与 k 点网格，实验温度与模拟温度。
- **核对文内算术**：换算同一数值的两种单位，核对步数 × 步长与总时长，对照摘要与正文的模拟时长。
- **输入卡标明来源**：每个数值注明取自原文还是默认值。没有可靠关键词对应的方法留作 `EDIT_FUNCTIONAL` 等占位符。
- **不适用的维度不计分**：例如纯 DFT 论文不会因为没写控温器而扣分。

### 准确率

用 Europe PMC 的开放获取论文测试，由开发者按方法部分人工标注泛函、截断能、k 点、步长、温度等设置。

| 测试 | 论文 | 查准率 | 查全率 |
|---|---|---|---|
| A 组首次运行，规则未见过这些论文 | 13 | 84.0% | 97.0% |
| B 组首次运行，规则未见过这些论文 | 11 | 87.9% | 91.1% |
| 当前版本，A、B 两组，**规则已据此修正** | 25 | 97.6% | 99.3% |

遇到新论文，请以前两行为参考。首次运行的“多报”中有一部分事后查明是标注遗漏，表中没有回改。标注只有一人完成，没有独立复核。复跑方法见 [benchmark](benchmark/README.md)。

### 8 个方向，40 项双语核对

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

### 安装 MCP

支持 MCPB 0.4 和 uv 运行时的客户端可以导入 `.mcpb`，首次启动需要下载依赖。其他客户端可先安装 wheel，再按 [JSON 示例](examples/mcp.json) 或 [Codex TOML 示例](examples/codex.toml) 配置 `compchem-paper-mcp` 的绝对路径。默认只接收调用中提供的文本。需要按路径读论文时，单独指定服务端环境变量 `COMPCHEM_PAPER_ROOT` 为专用论文目录。返回给宿主的引文可能被宿主发送到模型，使用未公开数据前请确认宿主配置。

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
python -m pip install ./artifacts/compchem_paper_analyzer-2.3.0-py3-none-any.whl
python -m pytest -q
python scripts/package_mcp.py
compchem-paper analyze examples/paper.txt --si examples/si.txt --format md
compchem-paper verify examples/paper.txt examples/claims.json
```

单文件审读页在 `dist/CompChem-Review.html`，wheel、sdist、MCPB 和技能包在 `artifacts/`。源仓库中的 TypeScript 规则变动后请重跑 `build:engine` 再打包。sdist 内已带引擎。从 wheel 构建的 MCPB 不依赖本项目已上传 PyPI。CI 只生成构件，不自动发布。

示例的 3 项数值声明仅第 1 项匹配。第 2 项符号相反，第 3 项单位错误。规则检查局部数字与相邻单位，仍须人工核对每个数字的物理含义。

## 网页工作台

> 上传一篇计算化学论文（PDF / DOCX + 可选 **Supporting Information 补充材料** / 粘贴文本 / arXiv / **DOI**），
> 自动执行**零成本领域预扫描、六维可复现性审计与文内矛盾检测**、**结构化计算参数矩阵提取与数值原文核验**、
> **VASP / Quantum ESPRESSO / LAMMPS / Gaussian / ORCA 复现输入卡骨架生成**、
> 逐研究方向深度解析（DFT / MD / GCMC / MLIP / Post-HF），并支持**原文溯源追问对话**、
> **多论文横向对比矩阵**、**离线计算化学工具箱**与**多格式导出**（Markdown / 独立 HTML / BibTeX / CSV / LaTeX / JSON）。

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
| **多模态论文入口** | PDF/DOCX（魔数校验、分页 `[Page N]` 标记、断字连字符/连字修复）+ **Supporting Information (SI) 合并与事后追加**、粘贴文本、arXiv（PDF→HTML5→摘要）、**DOI**（Crossref+OA PDF）、免 Key 示例 |
| **多厂商 LLM 引擎** | 11 种预设 + **原生 Claude Messages API**、`json_schema → json_object → 纯文本 JSON` 自动降级、推理模型 `<think>` 标签剥离、Token 用量与耗时统计、**实时连接测速** |
| **零成本领域预扫描** | `compchemExtractor.ts` 毫秒级识别 40+ 计算软件、28+ 泛函、色散修正、基组/赝势、Post-HF、力场、MLIP、溶剂模型、系综/控温器、开放科学仓库链接（GitHub/Zenodo/NOMAD/CCDC 等） |
| **六维可复现性审计** | `compchemAudit.ts` 确定性规则引擎给出 0–100 分与 A/B/C/D 等级：软件版本、泛函色散、GGA 带隙/CT 预警、自旋极化、截断能/k 点、MD 步长与约束、PBC 最小镜像约定（$r_{\text{cut}} < L/2$）、固定电荷极化一致性、误差棒/BSSE/ZPE、开放数据 |
| **参数矩阵 & 数值核验** | 自动提取结构化计算参数与核心定量结果，并用 `verifyNumericGrounding()` **逐项核对 LLM 输出数字是否真实出现在原文**（防幻觉），支持按类别筛选、查看原文引句、一键复制 **CSV / LaTeX booktabs** |
| **深度精读与交互渲染** | `remark-gfm` + 本地 `katex` 离线样式：正确渲染 **GFM 表格、公式、代码块一键复制**以及**可点击勾选并持久化保存的复现 Checklist**；每节可单独重新生成 |
| **原文溯源追问助手** | 多轮对话自动跨语言检索正文 + SI 片段（带页码出处折叠查看），支持快捷审稿/输入卡骨架提示词，对话历史随论文持久保存 |
| **多论文横向对比 (`/compare`)** | 文献库多选 2–6 篇论文，横向对照软件/泛函/色散/基组/力场/审计分，提供 **Recharts 分组柱状图** + **AI 交叉对比综述** + 一键导出对比 Markdown |
| **离线计算化学工具箱** | 内置 `CODATA` 精确常数工具：能量/波数/波长全单位换算、Eyring 过渡态速率常数与半衰期、Boltzmann 布局比、MD/PBC 最小镜像与步长自检、Monkhorst-Pack k 点网格估算器，以及 **VASP / Quantum ESPRESSO / LAMMPS / Gaussian 16 / ORCA 6 复现输入卡骨架生成器** |
| **工程化与快捷键** | GitHub Actions 自动 CI（`test` / `check` / `build`）、Vite 分包加载；工作台支持快捷键 `1`–`5` 秒切面板、`j`/`k` 切换章节、一键复制 BibTeX 与「对比其他论文」快捷跳转 |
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
  consistency.ts         单位换算与模拟步数的文内核对
  settings.ts            识别到的计算设置清单（界面、报告、命令行共用）
  buildReport.ts         多格式导出引擎（MD / HTML / BibTeX / CSV / LaTeX / JSON / 对比报告）

server/
  llmProvider.ts         多协议 LLM 引擎（OpenAI 兼容 + 原生 Claude）+ JSON 智能降级 + 测速
  paperText.ts           文本精修（断字/连字修复）、分节、SI 合并、DOI 解析、跨语言 RAG 检索
  compchemExtractor.ts   零成本领域预扫描器 + 数值原文核验（防幻觉），每个识别项附原句
  compchemAudit.ts       六维可复现性与科学规范确定性审计引擎
  paperAnalysis.ts       全流程编排（预扫 → 识别 → 参数+并行深挖 → 审计 → 总览 → 追问/对比）
  uploadRoute.ts         /api/llm/test /api/upload (+SI) /api/paper/:id/supplement /api/text /api/arxiv /api/doi /api/demo
  localStore.ts          本地模式原子 JSON 文件持久化（.local-data/store.json）
  routers.ts             tRPC 路由（paper.getBundle / list / askQuestion / rerunAudit / getCompareProfiles / synthesizeCompare）

client/src/
  components/LlmSettingsPanel.tsx  通用模型设置（含测试连接，首页与弹窗复用）
  components/MarkdownRenderer.tsx  GFM 表格 + 离线 KaTeX + 可勾选清单 + 代码复制
  components/CompChemLab.tsx       离线计算化学验算工具箱
  components/AuditDashboard.tsx    六维审计、计算设置与原文出处（工作台和离线页共用）
  components/PaperQaPanel.tsx      原文溯源多轮追问面板
  pages/Home.tsx                   四入口（上传+SI / 文本 / arXiv / DOI）+ 示例体验
  pages/AnalysisPage.tsx           深度解析工作台（审计/参数/精读/追问/工具箱/专项审读/全篇打印）
  pages/HistoryPage.tsx            文献库（搜索/筛选/多选对比/行内删除确认）
  pages/ComparePage.tsx            多论文方法学对比矩阵 + AI 综述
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
