# CompChem Analyzer v2.1 · 计算化学论文深度解析工作台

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
2. 或者直接点 **「一键体验完整 v2.0 示例（免 Key）」** —— 内置 UiO-66 吸附演示论文，直接呈现六维审计评分、参数矩阵、定量核验、可勾选复现清单、示范追问与工具箱。
3. 导入真实论文：主论文 + **可选 SI** 拖拽上传、粘贴文本、**arXiv**（PDF → HTML5 → 摘要三级降级）、或 **DOI**（Crossref + OpenAlex 开放获取 PDF）。

> 本地模式默认原子持久化至 `.local-data/store.json`（已加入 `.gitignore`），重启服务文献库与追问记录不会丢失；
> 设为 `LOCAL_PERSIST=0` 可切回纯内存模式。生产环境仍完整兼容原有 MySQL + S3 路径（零破坏性迁移）。

---

## 🚀 v2.0 核心能力矩阵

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
| **工程化与快捷键** | GitHub Actions 自动 CI（`test` / `check` / `build`）、Vite 分包加载；工作台支持快捷键 `1`–`4` 秒切面板、`j`/`k` 切换章节、一键复制 BibTeX 与「对比其他论文」快捷跳转 |
| **多格式导出 & 全篇打印** | 完整报告 **Markdown (`.md`)**、独立离线 **HTML (`.html`，XSS 安全转义)**、**JSON 数据包**、**BibTeX (`.bib`)**、**参数表 CSV**；**打印全篇**自动输出所有章节 + 审计 + 参数矩阵（白底学术版式） |

---

## 🏗️ 架构

```text
shared/
  compchemTypes.ts       前后端共享类型 + 内部保留行标记（零 MySQL 迁移兼容）
  llmPresets.ts          11 种模型服务商与上下文预算单一数据源
  compchemCalc.ts        离线计算化学换算与自检（能量 / Eyring / PBC / k 点）
  buildReport.ts         多格式导出引擎（MD / HTML / BibTeX / CSV / LaTeX / JSON / 对比报告）

server/
  llmProvider.ts         多协议 LLM 引擎（OpenAI 兼容 + 原生 Claude）+ JSON 智能降级 + 测速
  paperText.ts           文本精修（断字/连字修复）、分节、SI 合并、DOI 解析、跨语言 RAG 检索
  compchemExtractor.ts   零成本领域预扫描器 + 数值原文核验（防幻觉）
  compchemAudit.ts       六维可复现性与科学规范确定性审计引擎
  paperAnalysis.ts       全流程编排（预扫 → 识别 → 参数+并行深挖 → 审计 → 总览 → 追问/对比）
  uploadRoute.ts         /api/llm/test /api/upload (+SI) /api/paper/:id/supplement /api/text /api/arxiv /api/doi /api/demo
  localStore.ts          本地模式原子 JSON 文件持久化（.local-data/store.json）
  routers.ts             tRPC 路由（paper.getBundle / list / askQuestion / rerunAudit / getCompareProfiles / synthesizeCompare）

client/src/
  components/LlmSettingsPanel.tsx  通用模型设置（含测试连接，首页与弹窗复用）
  components/MarkdownRenderer.tsx  GFM 表格 + 离线 KaTeX + 可勾选清单 + 代码复制
  components/CompChemLab.tsx       离线计算化学验算工具箱
  components/PaperQaPanel.tsx      原文溯源多轮追问面板
  pages/Home.tsx                   四入口（上传+SI / 文本 / arXiv / DOI）+ 示例体验
  pages/AnalysisPage.tsx           v2.0 深度解析工作台（审计/参数/精读/追问/工具箱/全篇打印）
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
