import {
  createMultipleAnalyses,
  getAnalysesByPaperId,
  getAnalysisById,
  getPaperById,
  updateAnalysis,
  updatePaper,
} from "./db";
import { invokeWithConfig, resolveModel, resolveLlmConfig, type LlmConfig } from "./llmProvider";
import { buildPaperExcerpt } from "./paperText";

/** 总览章节的保留 direction 标记（前端与导出报告识别用）。 */
export const OVERVIEW_DIRECTION = "__overview__";
export const OVERVIEW_LABEL_CN = "总览与批判";

export interface PaperIdentification {
  title: string;
  abstract: string;
  keywords: string[];
  oneLineConclusion: string;
  directions: Array<{
    name: string;
    nameCn: string;
    briefDescription: string;
  }>;
}

const IDENTIFY_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Paper title" },
    abstract: { type: "string", description: "Paper abstract or concise summary" },
    keywords: { type: "array", items: { type: "string" }, description: "Key terms" },
    oneLineConclusion: {
      type: "string",
      description: "One-sentence takeaway of the whole paper, in Chinese",
    },
    directions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Direction name in English" },
          nameCn: { type: "string", description: "Chinese name of the direction" },
          briefDescription: {
            type: "string",
            description: "How this direction is used in this paper",
          },
        },
        required: ["name", "nameCn", "briefDescription"],
        additionalProperties: false,
      },
      description: "Computational chemistry directions identified in the paper",
    },
  },
  required: ["title", "abstract", "keywords", "oneLineConclusion", "directions"],
  additionalProperties: false,
} as const;

/**
 * Step 1: 方向识别（标题/摘要/关键词/一句话结论/研究方向清单）。
 * 输入用章节感知摘录（18k 预算），不再只截开头。
 */
export async function identifyDirections(
  paperText: string,
  cfg?: LlmConfig
): Promise<PaperIdentification> {
  const excerpt = buildPaperExcerpt(paperText, 16_000);
  const response = await invokeWithConfig(
    {
      model: resolveModel(cfg, "fast"),
      messages: [
        {
          role: "system",
          content: `You are an expert computational chemistry researcher. Analyze the given paper excerpt and identify:
1. The paper's title
2. The paper's abstract (or a concise summary if none)
3. Key keywords
4. A one-sentence takeaway conclusion in Chinese
5. All computational chemistry research directions/methods involved

Directions should name specific methods, theories or approaches used in THIS paper, e.g. Density Functional Theory (DFT), Molecular Dynamics, Quantum Chemistry/Ab Initio, Monte Carlo, Machine Learning Potentials, Force Field Development, Coupled Cluster, Multiscale Modeling, Reaction Path Analysis, Solvation Models, etc. Only include directions the paper actually uses; 2-6 is typical.

Output valid JSON only (schema enforced).`,
        },
        { role: "user", content: `Analyze this computational chemistry paper:\n\n${excerpt}` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "paper_directions", strict: true, schema: IDENTIFY_SCHEMA as unknown as Record<string, unknown> },
      },
    },
    cfg
  );

  const content = response.choices[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("方向识别失败：模型未返回内容");
  }
  const parsed = JSON.parse(content) as PaperIdentification;
  return {
    ...parsed,
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    oneLineConclusion: parsed.oneLineConclusion ?? "",
    directions: (Array.isArray(parsed.directions) ? parsed.directions : []).slice(0, 8),
  };
}

/**
 * Step 2: 单方向深度解析（中文 Markdown + LaTeX）。
 * 按方向关键词加权摘录，保证该方向相关段落被优先送入模型。
 */
export async function analyzeDirection(
  paperText: string,
  direction: string,
  directionCn: string,
  briefDescription: string,
  cfg?: LlmConfig
): Promise<string> {
  const excerpt = buildPaperExcerpt(paperText, 18_000, [
    direction,
    directionCn,
    ...briefDescription.split(/[\s,，、:：()（）-]/).filter((w) => w.length > 2),
  ]);
  const response = await invokeWithConfig(
    {
      model: resolveModel(cfg, "deep"),
      max_tokens: 8000,
      messages: [
        {
          role: "system",
          content: `你是一位计算化学领域的资深研究员和教育者。针对给定论文中涉及的特定研究方向，生成结构化的深度解析报告（中文，Markdown，公式用 LaTeX：行内 $...$、行间 $$...$$）。

必须包含：
1. **核心概念与背景**：原理与理论基础，讲清科学意义
2. **论文中的具体应用**：方法如何被用、关键计算设置与参数（泛函/基组/力场/步长/收敛标准等），引用文中具体数值
3. **关键公式与算法**：重要公式 + 通俗的物理含义解释
4. **方法论细节**：优势、局限、适用范围；指出文中假设可能不成立的边界条件（如无缺陷模型、干态条件、采样长度）
5. **前沿进展与论文贡献**：把工作放在该方向进展中定位创新点

要求：忠于原文数值，不编造文中没有的结果；不确定时明确写“文中未交代”。适合有化学背景的研究生阅读，深入但表述清晰。`,
        },
        {
          role: "user",
          content: `论文摘录：\n\n${excerpt}\n\n---\n\n请针对以下研究方向进行深度解析：\n方向：${direction}（${directionCn}）\n简述：${briefDescription}`,
        },
      ],
    },
    cfg
  );

  const content = response.choices[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error(`方向解析失败（${direction}）：模型未返回内容`);
  }
  return content;
}

/**
 * Step 3: 总览与批判（单独章节，排在所有方向之前）。
 * 汇总标题/摘要/一句话结论 + 各方向要点，生成：总览、贡献、局限与假设、
 * 可复现性清单、术语表、阅读路线、后续追问方向。
 */
export async function analyzeOverview(
  identification: PaperIdentification,
  directionContents: Array<{ direction: string; directionCn: string; content?: string | null }>,
  cfg?: LlmConfig
): Promise<string> {
  const skeleton = directionContents
    .map((d) => `### ${d.directionCn || d.direction}（${d.direction}）\n${(d.content ?? "").slice(0, 1500)}`)
    .join("\n\n");
  const response = await invokeWithConfig(
    {
      model: resolveModel(cfg, "deep"),
      max_tokens: 8000,
      messages: [
        {
          role: "system",
          content: `你是一位计算化学资深审稿人与导师。基于论文元信息与各方向的解析底稿，写一份「总览与批判」章节（中文 Markdown，公式可用 LaTeX）。

必须包含：
1. **一句话总览**：整篇论文做了什么、结论是什么
2. **核心贡献**：2-4 条，每条说明“贡献在哪、为什么重要”
3. **局限与假设（批判性阅读）**：方法近似（泛函/力场/模型尺寸）、边界条件（温度/缺陷/溶剂/采样长度）、文中数值可能的系统误差方向；没有把握的明确标注
4. **可复现性清单**：Markdown checklist，列出复刻所需的软件类型、关键参数、模型设定与缺失信息
5. **术语速查表**：3-6 个本文核心术语的 Markdown 表格（术语 | 一句话解释）
6. **阅读路线**：5 分钟版 / 30 分钟版 / 深入版 各看什么
7. **后续可追问**：3 条基于本文局限延伸的研究问题

只基于所给材料，不编造论文没有的数据。`,
        },
        {
          role: "user",
          content: `论文标题：${identification.title}\n一句话结论：${identification.oneLineConclusion}\n摘要：${identification.abstract}\n关键词：${identification.keywords.join("、")}\n识别方向：${identification.directions.map((d) => `${d.name}（${d.nameCn}）：${d.briefDescription}`).join("；")}\n\n各方向解析底稿（节选）：\n\n${skeleton}`,
        },
      ],
    },
    cfg
  );
  const content = response.choices[0]?.message?.content;
  if (!content || typeof content !== "string") throw new Error("总览生成失败：模型未返回内容");
  return content;
}

/** 简易并发池：保持 DB 渐进更新语义，同时把串行等待压掉大半。 */
async function runWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length > 0) {
      const item = queue.shift() as T;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

async function analyzeOneDirectionWithRetry(
  paperText: string,
  dir: PaperIdentification["directions"][number],
  analysisId: number,
  cfg?: LlmConfig
): Promise<void> {
  await updateAnalysis(analysisId, { status: "analyzing" });
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const content = await analyzeDirection(paperText, dir.name, dir.nameCn, dir.briefDescription, cfg);
      await updateAnalysis(analysisId, { content, status: "completed" });
      return;
    } catch (err) {
      lastError = err;
      console.error(`[Analysis] ${dir.name} 第${attempt + 1}次失败:`, err);
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  await updateAnalysis(analysisId, {
    status: "failed",
    content: `本节生成失败（已自动重试 1 次）：${lastError instanceof Error ? lastError.message : "未知错误"}\n可在页面点击「重新生成本节」。`,
  });
}

/**
 * 全流程：方向识别 → 并行深挖各方向 → 总览批判 → 标记完成。
 * 每一步都写回 DB，前端轮询即可渐进展示；单方向失败不拖垮整篇。
 */
export async function runFullAnalysis(paperId: number, paperText: string, cfg?: LlmConfig): Promise<void> {
  try {
    await updatePaper(paperId, { status: "analyzing" });
    const identification = await identifyDirections(paperText, cfg);

    await updatePaper(paperId, {
      title: identification.title,
      abstract: identification.abstract,
      keywords: JSON.stringify(identification.keywords),
      directions: JSON.stringify(identification.directions.map((d) => d.name)),
    });

    // 总览占位记录排第一（orderIndex=-1），成功完成后再填内容
    const records = [
      {
        paperId,
        direction: OVERVIEW_DIRECTION,
        directionCn: OVERVIEW_LABEL_CN,
        summary: identification.oneLineConclusion || "总览、贡献、局限与可复现性清单",
        status: "pending" as const,
        orderIndex: -1,
      },
      ...identification.directions.map((dir, index) => ({
        paperId,
        direction: dir.name,
        directionCn: dir.nameCn,
        summary: dir.briefDescription,
        status: "pending" as const,
        orderIndex: index,
      })),
    ];
    await createMultipleAnalyses(records);

    const created = await getAnalysesByPaperId(paperId);
    const overviewRecord = created.find((a) => a.direction === OVERVIEW_DIRECTION);
    const directionRecords = created.filter((a) => a.direction !== OVERVIEW_DIRECTION);

    // 各方向并行（并发 3），每节内部 1 次重试
    await runWithConcurrency(directionRecords, 3, async (record) => {
      const dir = identification.directions.find((d) => d.name === record.direction);
      if (!dir) return;
      await analyzeOneDirectionWithRetry(paperText, dir, record.id, cfg);
    });

    // 总览：基于已完成的各节底稿生成；失败只标记本节，不影响论文其余部分
    if (overviewRecord) {
      try {
        await updateAnalysis(overviewRecord.id, { status: "analyzing" });
        const latest = await getAnalysesByPaperId(paperId);
        const content = await analyzeOverview(
          identification,
          latest
            .filter((a) => a.direction !== OVERVIEW_DIRECTION)
            .map((a) => ({ direction: a.direction, directionCn: a.directionCn ?? "", content: a.content })),
          cfg
        );
        await updateAnalysis(overviewRecord.id, { content, status: "completed" });
      } catch (err) {
        console.error("[Analysis] 总览生成失败:", err);
        await updateAnalysis(overviewRecord.id, {
          status: "failed",
          content: `总览生成失败：${err instanceof Error ? err.message : "未知错误"}\n可在页面点击「重新生成本节」。`,
        });
      }
    }

    await updatePaper(paperId, { status: "completed" });
  } catch (error) {
    console.error(`[Analysis] 全流程失败 paper=${paperId}:`, error);
    await updatePaper(paperId, {
      status: "failed",
      errorMessage: error instanceof Error ? error.message : "Analysis failed",
    });
  }
}

/**
 * 重跑单节：总览节用存量元信息+各节底稿；方向节用原文重跑。
 * 供前端「重新生成本节」调用，失败方向无需整篇重来。
 */
export async function retryOneAnalysis(analysisId: number, cfg?: LlmConfig): Promise<void> {
  const analysis = await getAnalysisById(analysisId);
  if (!analysis) throw new Error("章节不存在");
  const paper = await getPaperById(analysis.paperId);
  if (!paper) throw new Error("论文不存在");
  if (!paper.extractedText) throw new Error("原文文本缺失，无法重新生成");

  await updateAnalysis(analysisId, { status: "analyzing" });
  try {
    if (analysis.direction === OVERVIEW_DIRECTION) {
      let keywords: string[] = [];
      try {
        keywords = paper.keywords ? (JSON.parse(paper.keywords) as string[]) : [];
      } catch { /* 忽略损坏的旧字段 */ }
      let directionNames: string[] = [];
      try {
        directionNames = paper.directions ? (JSON.parse(paper.directions) as string[]) : [];
      } catch { /* 同上 */ }
      const others = (await getAnalysesByPaperId(paper.id)).filter(
        (a) => a.direction !== OVERVIEW_DIRECTION
      );
      const content = await analyzeOverview(
        {
          title: paper.title ?? paper.fileName,
          abstract: paper.abstract ?? "",
          keywords,
          oneLineConclusion: analysis.summary ?? "",
          directions: directionNames.map((name) => ({
            name,
            nameCn: others.find((o) => o.direction === name)?.directionCn ?? name,
            briefDescription: others.find((o) => o.direction === name)?.summary ?? "",
          })),
        },
        others.map((a) => ({ direction: a.direction, directionCn: a.directionCn ?? "", content: a.content })),
        cfg
      );
      await updateAnalysis(analysisId, { content, status: "completed" });
    } else {
      const content = await analyzeDirection(
        paper.extractedText,
        analysis.direction,
        analysis.directionCn ?? "",
        analysis.summary ?? "",
        cfg
      );
      await updateAnalysis(analysisId, { content, status: "completed" });
    }
    // 论文若曾因整篇失败标记 failed，单节修复后恢复为 completed 只在别无失败时做
    const all = await getAnalysesByPaperId(paper.id);
    const stillFailed = all.some((a) => a.status === "failed");
    if (!stillFailed && paper.status === "failed") {
      await updatePaper(paper.id, { status: "completed", errorMessage: null });
    }
  } catch (err) {
    await updateAnalysis(analysisId, {
      status: "failed",
      content: `重新生成失败：${err instanceof Error ? err.message : "未知错误"}`,
    });
    throw err;
  }
}

/** 是否已配置可用 LLM（供上传路由提前给出可操作的错误提示）。 */
export function hasUsableLlm(cfg?: LlmConfig): boolean {
  return resolveLlmConfig(cfg).configured || Boolean(process.env.BUILT_IN_FORGE_API_KEY);
}
