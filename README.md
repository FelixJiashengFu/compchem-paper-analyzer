# CompChem Analyzer · 计算化学论文深度解析

> 上传一篇计算化学论文（PDF / DOCX / 粘贴文本 / arXiv 编号），AI 自动识别其中涉及的
> **DFT、分子动力学、蒙特卡洛、机器学习势**等研究方向，逐方向深挖原理、公式、计算参数与局限，
> 最后汇总成一份带可复现性清单的「总览批判」报告，并可一键导出 Markdown。

深紫 → 青绿渐变学术风界面 · Markdown + LaTeX(KaTeX) 公式渲染 · 渐进式结果展示

---

## ✨ 快速开始（本地模式，1 分钟）

无需 MySQL、无需 S3、无需任何平台账号：

```bash
pnpm install
LOCAL_MODE=1 pnpm dev        # 打开 http://localhost:3000
```

1. 在首页选择模型服务商并填 **API Key**（三选一即可，Key 只存浏览器本地）：
   - **DeepSeek**（国内直连，`deepseek-chat`）
   - **OpenAI**（`gpt-4o` / `gpt-4o-mini`）
   - **通义千问 Qwen**、**本地 Ollama**、或任意 **OpenAI 兼容自定义端点**（改 Base URL + 模型名）
2. 或者直接点 **「示例论文（免 Key，立即体验）」** —— 一篇内置的 UiO-66 吸附演示论文，
   免 LLM 直接生成完整报告（明确标注为演示数据，不可引用为真实文献）。
3. 上传自己的论文：PDF/DOCX 拖拽上传、粘贴全文文本、或输入 arXiv ID（如 `2401.12345`，自动拉全文）。

> 也可以不设 `LOCAL_MODE` 直接 `pnpm dev`：无 `DATABASE_URL` 时开发环境自动降级本地模式。
> 本地模式数据保存在内存里，重启清空——适合试用与演示；生产数据请走 MySQL（见下）。

## 功能一览

| 模块 | 能力 |
|---|---|
| 论文入口 | PDF / DOCX 上传（魔数校验、30MB、扫描件空文本提示）、粘贴文本、arXiv ID 拉取、示例论文 |
| 方向识别 | 标题/摘要/关键词/一句话结论 + 研究方向清单（结构化 JSON 输出） |
| 深度解析 | 每方向一份中文深度报告：核心概念、文中应用与参数、关键公式、方法论优局限、前沿定位 |
| 总览批判 | 一句话总览、核心贡献、局限与假设、可复现性 Checklist、术语速查表、阅读路线、后续追问 |
| 智能摘录 | 章节感知多窗口摘录（摘要/方法/结果/结论/关键词密度），不再只截论文开头 |
| 并行生成 | 各方向并发 3 路生成（原为串行），每节失败自动重试 1 次，可单节重新生成 |
| 模型配置 | DeepSeek / OpenAI / Qwen / Ollama / 自定义 OpenAI 兼容端点，Key 存浏览器 |
| 历史管理 | 搜索、状态筛选、删除论文，摘要展开，错误原因横幅 |
| 导出 | 一键下载 Markdown 报告（总览在前）、打印（白底版式）、复制单节 |

## 架构

```
client/                 React 19 + Vite + Tailwind 4 + tRPC + KaTeX
  src/pages/Home.tsx        配置面板（多厂商）+ 四入口（文件/文本/arXiv/示例）
  src/pages/AnalysisPage.tsx 逐节展示、导出、打印、单节重试
  src/pages/HistoryPage.tsx  搜索/筛选/删除
  src/lib/llmConfig.ts       厂商预设与 localStorage 配置、请求头构建
server/
  uploadRoute.ts          /api/upload /api/text /api/arxiv /api/demo（含魔数与空文本校验）
  paperAnalysis.ts        方向识别 → 并行深挖 → 总览批判；retryOneAnalysis 单节重跑
  llmProvider.ts          多 Provider 配置解析（x-llm-* 头），OpenAI 兼容调用 + 平台内置兜底
  paperText.ts            文本清洗与章节感知摘录 buildPaperExcerpt（纯函数，有单测）
  demoPaper.ts            内置示例论文与演示报告（标注演示数据）
  localStore.ts           本地模式内存存储（论文/章节/本地用户）
  db.ts                   LOCAL_MODE 时走内存存储，否则走 Drizzle + MySQL
  _core/llm.ts            平台内置 Forge 调用（带退避重试）
shared/
  buildReport.ts          Markdown 报告拼装（导出与测试共用）
drizzle/schema.ts         users / papers / analyses 三表
```

数据流：`上传/文本/arXiv → 提取文本 → 章节摘录 → 方向识别 → (并行)逐方向深挖 → 总览批判 → completed`，
每一步都落库，前端轮询即可渐进看到已完成的章节；单方向失败不拖垮整篇，可单独重试。

## 部署方式

### 本地/演示（默认）
```bash
pnpm install
pnpm dev          # 开发（端口 3000 起，占用自动顺延）
# 或
pnpm build && pnpm start
```
服务端默认 LLM（可选）：`.env` 里配 `LLM_BASE_URL / LLM_API_KEY / LLM_MODEL`，前端未填 Key 时生效。

### Manus 平台（原有生产路径）
在 Manus WebDev 环境中照常部署：配置 `DATABASE_URL`（MySQL）、`BUILT_IN_FORGE_API_URL/KEY`、
`OAUTH_SERVER_URL`、`JWT_SECRET`、`VITE_APP_ID` 后 `pnpm build && pnpm start`。
此时登录走 Manus OAuth、文件走 S3、未填用户 Key 时走平台内置模型；用户自填的
DeepSeek/OpenAI 等 Key 仍按上表经请求头生效。表结构见 `drizzle/schema.ts`，`pnpm db:push` 建表。

## 环境变量速览

| 变量 | 说明 |
|---|---|
| `LOCAL_MODE=1` | 本地模式：内存存储 + 本地用户 + 本地文件存储 |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | 服务端默认 OpenAI 兼容 LLM（可选） |
| `DATABASE_URL` | MySQL 连接串（生产模式） |
| `BUILT_IN_FORGE_API_*` | Manus 平台内置模型/存储（生产模式） |
| `JWT_SECRET` / `OAUTH_SERVER_URL` / `VITE_APP_ID` | Manus OAuth 登录（生产模式） |

完整示例见 [`.env.example`](.env.example)。

## 测试

```bash
pnpm test         # vitest：路由权限、摘录算法、多厂商配置解析、报告拼装、本地存储、arXiv 解析
pnpm check        # tsc --noEmit
pnpm build        # 前端 + 服务端构建
```

## 升级记录（本次强力加强）

- **能跑起来了**：新增本地模式——克隆即可跑，免 MySQL/S3/OAuth；内置示例论文免 Key 体验。
- **模型自由了**：OpenAI 硬编码 → DeepSeek/Qwen/Ollama/自定义任意 OpenAI 兼容端点。
- **读得全了**：前 12k 截断 → 章节感知多窗口摘录，方向相关段落按关键词加权。
- **生成快了**：串行 → 并发 3 + 每节自动重试；新增单节重跑。
- **报告完整了**：新增总览批判章节（贡献/局限/可复现清单/术语表/阅读路线）。
- **入口多了**：粘贴文本、arXiv 拉取、示例论文；上传加魔数校验与扫描件提示。
- **能带走了**：导出 Markdown、打印版式、复制单节；历史页搜索/筛选/删除。
- **文档齐了**：README + `.env.example`，核心算法补齐单元测试（24 个）。

## 许可

MIT（沿用原仓库 `package.json` 的 license 字段）。
