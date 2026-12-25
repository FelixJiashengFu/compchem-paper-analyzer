import {
  createMultipleAnalyses,
  getAnalysesByPaperId,
  getAnalysisById,
  getPaperById,
  updateAnalysis,
  updatePaper,
  upsertAnalysisByDirection,
} from "./db";
import {
  createUsageTracker,
  extractTextContent,
  invokeJsonWithConfig,
  invokeWithConfig,
  resolveContextBudget,
  resolveLlmConfig,
  resolveModel,
  type LlmConfig,
  type UsageTracker,
} from "./llmProvider";
import {
  buildPaperExcerpt,
  countWords,
  detectPaperSections,
  retrieveRelevantPassages,
} from "./paperText";
import { scanCompChemPaper, verifyNumericGrounding } from "./compchemExtractor";
import { runCompChemAudit } from "./compchemAudit";
import { parseArtifact } from "../shared/artifactParser";
import { comparePaperWithArtifacts } from "../shared/artifactDiff";
import { generatePeerReview, renderPeerReviewMarkdown } from "../shared/peerReview";
import { reviewSkills } from "../shared/reviewSkills";
import { describeSettings } from "../shared/settings";
import {
  ARTIFACTS_DIRECTION,
  AUDIT_DIRECTION,
  META_DIRECTION,
  OVERVIEW_DIRECTION,
  OVERVIEW_LABEL_CN,
  PARAMS_DIRECTION,
  QA_DIRECTION,
  isInternalArtifactDirection,
  safeJsonParse,
  type ArtifactDiffReport,
  type AuditReport,
  type ComparePaperProfile,
  type CompChemPreScan,
  type PaperMeta,
  type PeerReviewDraft,
  type PeerReviewLanguage,
  type PeerReviewVenue,
  type QaMessage,
  type QuantitativeResult,
  type StructuredParams,
} from "../shared/compchemTypes";

export { OVERVIEW_DIRECTION, OVERVIEW_LABEL_CN, PARAMS_DIRECTION, AUDIT_DIRECTION, QA_DIRECTION, META_DIRECTION, ARTIFACTS_DIRECTION };

/**
 * Format deterministic settings, audit warnings/failures, and physics consistency flags
 * into a compact digest injected into LLM deep-reading & Q&A prompts.
 */
export function formatAuditDigestForLlm(
  preScan?: CompChemPreScan | null,
  audit?: AuditReport | null
): string {
  const lines: string[] = [];
  if (preScan) {
    const settings = describeSettings(preScan).slice(0, 14);
    if (settings.length) {
      lines.push("【已核对的计算设置与原文出处】");
      for (const s of settings) {
        lines.push(`- ${s.label}: ${s.values.join("、")}${s.evidence?.source ? ` (${s.evidence.source})` : ""}`);
      }
    }
  }
  if (audit) {
    lines.push(`【确定性规范与一致性审计】总分 ${audit.overallScore}/100（等级 ${audit.grade}）`);
    const flagged = audit.checks.filter((c) => c.status === "fail" || c.status === "warn");
    if (flagged.length) {
      lines.push("需重点核查项：");
      for (const c of flagged.slice(0, 12)) {
        lines.push(
          `- [${c.status.toUpperCase()}] ${c.title}: ${c.detail}${c.evidenceSource ? ` (${c.evidenceSource})` : ""}`
        );
      }
    }
  }
  return lines.join("\n");
}

/**
 * Extract numeric-with-unit claims from an LLM Q&A Markdown reply (ignoring code fences)
 * and verify them verbatim against the source paper + SI text.
 */
export function verifyQaReplyGrounding(paperText: string, replyText: string): NonNullable<QaMessage["grounding"]> {
  const prose = replyText.replace(/```[\s\S]*?```/g, " ").replace(/`[^`]*`/g, " ");
  const re = /(?<![\w.+−-])([+−-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+−-]?\d+)?)\s*(eV|meV|kcal\/mol|kJ\/mol|Hartree|Ry|fs|ps|ns|µs|us|K|Å|nm|cm-1|cm⁻¹|mmol\/g)\b/gi;
  const candidates: QuantitativeResult[] = [];
  const seen = new Set<string>();
  for (const m of Array.from(prose.matchAll(re))) {
    const raw = m[1].replace(/−/g, "-");
    const unit = m[2];
    const key = `${raw}|${unit.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ metric: `${raw} ${unit}`, value: raw, unit });
    if (candidates.length >= 25) break;
  }
  if (!candidates.length) {
    return { verifiedCount: 0, totalChecked: 0, unverified: [] };
  }
  const check = verifyNumericGrounding(paperText, candidates);
  return {
    verifiedCount: check.verifiedCount,
    totalChecked: check.totalChecked,
    unverified: check.items
      .filter((i) => !i.verified)
      .map((i) => ({ rawValue: i.rawValue, unit: i.unit ?? "" })),
  };
}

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

const PARAMS_SCHEMA = {
  type: "object",
  properties: {
    systemStudied: { type: "string" },
    software: { type: "array", items: { type: "string" } },
    functionals: { type: "array", items: { type: "string" } },
    dispersion: { type: "array", items: { type: "string" } },
    basisOrCutoff: { type: "array", items: { type: "string" } },
    kPoints: { type: "array", items: { type: "string" } },
    forceFieldsOrPotentials: { type: "array", items: { type: "string" } },
    solvation: { type: "array", items: { type: "string" } },
    ensemblesAndConditions: { type: "array", items: { type: "string" } },
    convergenceCriteria: { type: "array", items: { type: "string" } },
    openScienceLinks: { type: "array", items: { type: "string" } },
    parameters: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: { type: "string" },
          parameter: { type: "string" },
          value: { type: "string" },
          unit: { type: "string" },
          sectionRef: { type: "string" },
          sourceQuote: { type: "string" },
          status: { type: "string" },
        },
        required: ["category", "parameter", "value", "status"],
      },
    },
    quantitativeResults: {
      type: "array",
      items: {
        type: "object",
        properties: {
          metric: { type: "string" },
          value: { type: "string" },
          unit: { type: "string" },
          condition: { type: "string" },
          comparison: { type: "string" },
          sourceQuote: { type: "string" },
        },
        required: ["metric", "value"],
      },
    },
    equations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          latex: { type: "string" },
          meaning: { type: "string" },
        },
        required: ["label", "latex", "meaning"],
      },
    },
    reproducibilityGaps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          missingItem: { type: "string" },
          impact: { type: "string" },
          severity: { type: "string" },
        },
        required: ["missingItem", "impact", "severity"],
      },
    },
  },
  required: [
    "systemStudied",
    "software",
    "functionals",
    "dispersion",
    "basisOrCutoff",
    "kPoints",
    "forceFieldsOrPotentials",
    "solvation",
    "ensemblesAndConditions",
    "convergenceCriteria",
    "openScienceLinks",
    "parameters",
    "quantitativeResults",
    "equations",
    "reproducibilityGaps",
  ],
} as const;

function preScanHintBlock(preScan: CompChemPreScan): string {
  const parts: string[] = [];
  if (preScan.software.length) parts.push(`软件: ${preScan.software.map((s) => s.name).join(", ")}`);
  if (preScan.functionals.length) parts.push(`泛函: ${preScan.functionals.map((s) => s.name).join(", ")}`);
  if (preScan.dispersion.length) parts.push(`色散: ${preScan.dispersion.map((s) => s.name).join(", ")}`);
  if (preScan.basisSets.length) parts.push(`基组/赝势: ${preScan.basisSets.map((s) => s.name).join(", ")}`);
  if (preScan.forceFields.length) parts.push(`力场: ${preScan.forceFields.map((s) => s.name).join(", ")}`);
  if (preScan.mlPotentials.length) parts.push(`ML势: ${preScan.mlPotentials.map((s) => s.name).join(", ")}`);
  if (preScan.cutoffEvValues.length) parts.push(`截断能(eV): ${preScan.cutoffEvValues.join(", ")}`);
  if (preScan.kPointMeshes.length) parts.push(`k点: ${preScan.kPointMeshes.join(", ")}`);
  if (preScan.mdTimestepFsValues.length) parts.push(`MD步长(fs): ${preScan.mdTimestepFsValues.join(", ")}`);
  if (preScan.mdDurationNsValues.length) parts.push(`MD时长(ns): ${preScan.mdDurationNsValues.join(", ")}`);
  if (preScan.pbcCutoffAngstromValues.length) parts.push(`非键截断(Å): ${preScan.pbcCutoffAngstromValues.join(", ")}`);
  return parts.length ? parts.join("\n") : "（预扫描未命中显著关键词）";
}

function normalizeStructuredParams(raw: Partial<StructuredParams>, preScan: CompChemPreScan): StructuredParams {
  const strArr = (v: unknown, fallback: string[] = []): string[] =>
    Array.isArray(v) ? Array.from(new Set(v.map((x) => String(x).trim()).filter(Boolean))) : fallback;

  const validCats = new Set([
    "System", "Software", "DFT", "QC/Post-HF", "MD", "MC/GCMC", "MLIP", "Solvation", "Convergence", "Validation", "General",
  ]);
  const validStatus = new Set(["reported", "inferred", "missing"]);
  const validSev = new Set(["high", "medium", "low"]);

  return {
    systemStudied: typeof raw.systemStudied === "string" ? raw.systemStudied.trim() : "",
    software: strArr(raw.software, preScan.software.map((s) => s.name)),
    functionals: strArr(raw.functionals, preScan.functionals.map((s) => s.name)),
    dispersion: strArr(raw.dispersion, preScan.dispersion.map((s) => s.name)),
    basisOrCutoff: strArr(raw.basisOrCutoff),
    kPoints: strArr(raw.kPoints, preScan.kPointMeshes),
    forceFieldsOrPotentials: strArr(raw.forceFieldsOrPotentials, [
      ...preScan.forceFields.map((s) => s.name),
      ...preScan.mlPotentials.map((s) => s.name),
    ]),
    solvation: strArr(raw.solvation, preScan.solvationModels.map((s) => s.name)),
    ensemblesAndConditions: strArr(raw.ensemblesAndConditions),
    convergenceCriteria: strArr(raw.convergenceCriteria),
    openScienceLinks: Array.from(
      new Set([...strArr(raw.openScienceLinks), ...preScan.openScienceLinks])
    ),
    parameters: Array.isArray(raw.parameters)
      ? raw.parameters.slice(0, 40).map((p) => ({
          category: (validCats.has(String(p?.category)) ? p.category : "General") as StructuredParams["parameters"][number]["category"],
          parameter: String(p?.parameter ?? "").trim(),
          value: String(p?.value ?? "").trim(),
          unit: p?.unit ? String(p.unit).trim() : undefined,
          sectionRef: p?.sectionRef ? String(p.sectionRef).trim() : undefined,
          sourceQuote: p?.sourceQuote ? String(p.sourceQuote).trim().slice(0, 200) : undefined,
          status: (validStatus.has(String(p?.status)) ? p.status : "reported") as "reported" | "inferred" | "missing",
        })).filter((p) => p.parameter && p.value)
      : [],
    quantitativeResults: Array.isArray(raw.quantitativeResults)
      ? raw.quantitativeResults.slice(0, 25).map((r) => ({
          metric: String(r?.metric ?? "").trim(),
          value: String(r?.value ?? "").trim(),
          unit: r?.unit ? String(r.unit).trim() : undefined,
          condition: r?.condition ? String(r.condition).trim() : undefined,
          comparison: r?.comparison ? String(r.comparison).trim() : undefined,
          sourceQuote: r?.sourceQuote ? String(r.sourceQuote).trim().slice(0, 200) : undefined,
        })).filter((r) => r.metric && r.value)
      : [],
    equations: Array.isArray(raw.equations)
      ? raw.equations.slice(0, 12).map((eq) => ({
          label: String(eq?.label ?? "").trim(),
          latex: String(eq?.latex ?? "").trim(),
          meaning: String(eq?.meaning ?? "").trim(),
        })).filter((eq) => eq.label && eq.latex)
      : [],
    reproducibilityGaps: Array.isArray(raw.reproducibilityGaps)
      ? raw.reproducibilityGaps.slice(0, 15).map((g) => ({
          missingItem: String(g?.missingItem ?? "").trim(),
          impact: String(g?.impact ?? "").trim(),
          severity: (validSev.has(String(g?.severity)) ? g.severity : "medium") as "high" | "medium" | "low",
        })).filter((g) => g.missingItem)
      : [],
  };
}

/** Fallback structured params derived purely from deterministic pre-scan if LLM fails. */
function buildPreScanFallbackParams(preScan: CompChemPreScan): StructuredParams {
  const params: StructuredParams["parameters"] = [];
  if (preScan.software.length) {
    params.push({ category: "Software", parameter: "Software (pre-scan)", value: preScan.software.map((s) => s.name).join(", "), status: "reported" });
  }
  if (preScan.functionals.length) {
    params.push({ category: "DFT", parameter: "Functionals (pre-scan)", value: preScan.functionals.map((s) => s.name).join(", "), status: "reported" });
  }
  if (preScan.dispersion.length) {
    params.push({ category: "DFT", parameter: "Dispersion (pre-scan)", value: preScan.dispersion.map((s) => s.name).join(", "), status: "reported" });
  }
  if (preScan.cutoffEvValues.length) {
    params.push({ category: "DFT", parameter: "Plane-wave Cutoff", value: preScan.cutoffEvValues.join(", "), unit: "eV", status: "reported" });
  }
  if (preScan.kPointMeshes.length) {
    params.push({ category: "DFT", parameter: "k-point Mesh", value: preScan.kPointMeshes.join(", "), status: "reported" });
  }
  if (preScan.forceFields.length) {
    params.push({ category: "MD", parameter: "Force Fields", value: preScan.forceFields.map((s) => s.name).join(", "), status: "reported" });
  }
  if (preScan.mdTimestepFsValues.length) {
    params.push({ category: "MD", parameter: "Timestep", value: preScan.mdTimestepFsValues.join(", "), unit: "fs", status: "reported" });
  }
  return {
    systemStudied: "",
    software: preScan.software.map((s) => s.name),
    functionals: preScan.functionals.map((s) => s.name),
    dispersion: preScan.dispersion.map((s) => s.name),
    basisOrCutoff: [
      ...preScan.basisSets.map((s) => s.name),
      ...preScan.cutoffEvValues.map((v) => `${v} eV`),
    ],
    kPoints: preScan.kPointMeshes,
    forceFieldsOrPotentials: [
      ...preScan.forceFields.map((s) => s.name),
      ...preScan.mlPotentials.map((s) => s.name),
    ],
    solvation: preScan.solvationModels.map((s) => s.name),
    ensemblesAndConditions: preScan.ensembles.map((s) => s.name),
    convergenceCriteria: [],
    openScienceLinks: preScan.openScienceLinks,
    parameters: params,
    quantitativeResults: [],
    equations: [],
    reproducibilityGaps: [],
  };
}

/**
 * Step 1: Identify title, abstract, keywords, one-line conclusion & research directions.
 */
export async function identifyDirections(
  paperText: string,
  cfg?: LlmConfig,
  preScan?: CompChemPreScan,
  tracker?: UsageTracker
): Promise<PaperIdentification> {
  const budget = Math.min(resolveContextBudget(cfg), 28_000);
  const excerpt = buildPaperExcerpt(paperText, budget);
  const hint = preScan ? `\n\nDeterministic pre-scan hits:\n${preScanHintBlock(preScan)}` : "";

  const parsed = await invokeJsonWithConfig<Partial<PaperIdentification>>(
    {
      model: resolveModel(cfg, "fast"),
      messages: [
        {
          role: "system",
          content: `You are an expert computational chemistry researcher. Analyze the given paper excerpt and output strictly valid JSON (no markdown fences, no commentary) with these keys:
- title (string)
- abstract (string, paper abstract or concise summary)
- keywords (string[])
- oneLineConclusion (string, one-sentence takeaway in Chinese)
- directions (array of 2-6 objects: { name, nameCn, briefDescription })

Only include computational chemistry directions/methods ACTUALLY used in THIS paper (e.g., Density Functional Theory (DFT), Molecular Dynamics, Grand Canonical Monte Carlo, Machine Learning Interatomic Potentials, Quantum Chemistry/Post-HF, Reaction Path Analysis, Solvation Modeling, Enhanced Sampling, Multiscale Modeling).`,
        },
        {
          role: "user",
          content: `Analyze this computational chemistry paper:${hint}\n\n${excerpt}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "paper_directions",
          strict: true,
          schema: IDENTIFY_SCHEMA as unknown as Record<string, unknown>,
        },
      },
    },
    cfg,
    tracker
  );

  return {
    title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : "未命名论文",
    abstract: typeof parsed.abstract === "string" ? parsed.abstract.trim() : "",
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String).filter(Boolean).slice(0, 12) : [],
    oneLineConclusion: typeof parsed.oneLineConclusion === "string" ? parsed.oneLineConclusion.trim() : "",
    directions: (Array.isArray(parsed.directions) ? parsed.directions : [])
      .filter((d) => d && d.name)
      .slice(0, 8)
      .map((d) => ({
        name: String(d.name).trim(),
        nameCn: String(d.nameCn || d.name).trim(),
        briefDescription: String(d.briefDescription || "").trim(),
      })),
  };
}

/**
 * Step 2: Structured computational chemistry parameter & quantitative result extraction.
 */
export async function extractStructuredParams(
  paperText: string,
  preScan: CompChemPreScan,
  cfg?: LlmConfig,
  tracker?: UsageTracker
): Promise<StructuredParams> {
  const budget = resolveContextBudget(cfg);
  const excerpt = buildPaperExcerpt(paperText, budget, [
    "computational", "methods", "cutoff", "basis", "functional", "convergence",
    "force field", "timestep", "ensemble", "k-point", "supporting information", "data availability",
  ]);
  const raw = await invokeJsonWithConfig<Partial<StructuredParams>>(
    {
      model: resolveModel(cfg, "fast"),
      max_tokens: 4500,
      messages: [
        {
          role: "system",
          content: `You are a computational chemistry data curator. Extract structured, verifiable methodology parameters and headline quantitative results from the paper excerpt (including Supporting Information if present). Output strictly valid JSON with keys:
- systemStudied (string)
- software (string[])
- functionals (string[])
- dispersion (string[])
- basisOrCutoff (string[])
- kPoints (string[])
- forceFieldsOrPotentials (string[])
- solvation (string[])
- ensemblesAndConditions (string[])
- convergenceCriteria (string[])
- openScienceLinks (string[])
- parameters (array of { category, parameter, value, unit?, sectionRef?, sourceQuote?, status: "reported"|"inferred"|"missing" }) where category is one of System, Software, DFT, QC/Post-HF, MD, MC/GCMC, MLIP, Solvation, Convergence, Validation, General
- quantitativeResults (array of { metric, value, unit?, condition?, comparison?, sourceQuote? }) — COPY exact numbers verbatim from the paper text!
- equations (array of { label, latex, meaning })
- reproducibilityGaps (array of { missingItem, impact, severity: "high"|"medium"|"low" })

NEVER fabricate numbers or software versions. If a critical parameter is missing, add it to reproducibilityGaps and mark status="missing". Keep metric/meaning/missingItem concise in Chinese.`,
        },
        {
          role: "user",
          content: `Deterministic pre-scan hits (use as hints, verify against text):\n${preScanHintBlock(preScan)}\n\nPaper excerpt:\n\n${excerpt}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "compchem_params",
          strict: false,
          schema: PARAMS_SCHEMA as unknown as Record<string, unknown>,
        },
      },
    },
    cfg,
    tracker
  );

  const normalized = normalizeStructuredParams(raw, preScan);
  // Annotate each quantitative result with exact source grounding status
  const grounding = verifyNumericGrounding(paperText, normalized.quantitativeResults);
  normalized.quantitativeResults = normalized.quantitativeResults.map((r, i) => ({
    ...r,
    grounded: grounding.items[i]?.verified,
  }));
  return normalized;
}

/**
 * Step 3: Per-direction deep technical analysis (Chinese Markdown + GFM tables + LaTeX).
 */
export async function analyzeDirection(
  paperText: string,
  direction: string,
  directionCn: string,
  briefDescription: string,
  cfg?: LlmConfig,
  preScan?: CompChemPreScan,
  tracker?: UsageTracker,
  audit?: AuditReport | null
): Promise<string> {
  const budget = resolveContextBudget(cfg);
  const focusTerms = [
    direction,
    directionCn,
    ...briefDescription.split(/[\s,，、:：()（）-]/).filter((w) => w.length > 2),
    ...(preScan?.software.slice(0, 4).map((s) => s.name) ?? []),
    ...(preScan?.functionals.slice(0, 4).map((s) => s.name) ?? []),
    ...(preScan?.forceFields.slice(0, 4).map((s) => s.name) ?? []),
  ];
  const excerpt = buildPaperExcerpt(paperText, budget, focusTerms);
  const digest = formatAuditDigestForLlm(preScan, audit);

  const response = await invokeWithConfig(
    {
      model: resolveModel(cfg, "deep"),
      max_tokens: 8000,
      messages: [
        {
          role: "system",
          content: `你是一位计算化学领域的资深研究员与博士生导师。针对给定论文中涉及的特定研究方向，撰写结构严谨的中文深度精读报告（Markdown，支持 GFM 表格与复选框，公式用 LaTeX：行内 $...$、行间 $$...$$）。

必须包含以下小节：
1. **核心概念与理论背景**：清晰讲解原理、科学意义与在本文证据链中的角色
2. **论文中的具体应用与计算设置**：用一张 **Markdown 参数表格** 总结关键设置（软件版本/泛函/色散/基组或截断能/k点/力场/系综/步长/时长/收敛阈值等），引用原文具体数值（如有 \`[Page N]\` 或 SI 标记请注明出处）
3. **关键公式与算法推导**：核心公式 + 符号定义 + 物理直觉（必要时做量级/单位换算核对）
4. **方法论批判与边界条件**：优势、局限、假设可能失效的条件（如纯 GGA 带隙误差、无缺陷理想晶胞、干态条件、固定电荷忽略极化、短采样时间、最小镜像约定 $r_{\\text{cut}} < L/2$ 等）；主动回应下方审计摘要中标出的数值矛盾或预警
5. **前沿定位与改进建议**：若由你来深化或复核本方向，提出 2 条最具体可执行的计算改进方案（含软件/方法建议）

铁律：绝对忠于原文数值，严禁编造文中没有的结果；原文未交代的参数明确标注「文中未交代（可能位于 SI）」。`,
        },
        {
          role: "user",
          content: `${digest ? `${digest}\n\n---\n\n` : ""}论文摘录：\n\n${excerpt}\n\n---\n\n请深度解析研究方向：\n- 方向：${direction}（${directionCn}）\n- 文中作用：${briefDescription}`,
        },
      ],
    },
    cfg,
    tracker
  );

  const content = extractTextContent(response);
  if (!content) {
    throw new Error(`方向解析失败（${direction}）：模型未返回内容`);
  }
  return content;
}

/**
 * Step 4: Overview & Critical Review incorporating structured parameters + audit findings.
 */
export async function analyzeOverview(
  identification: PaperIdentification,
  directionContents: Array<{ direction: string; directionCn: string; content?: string | null }>,
  cfg?: LlmConfig,
  audit?: AuditReport | null,
  params?: StructuredParams | null,
  tracker?: UsageTracker
): Promise<string> {
  const skeleton = directionContents
    .map((d) => `### ${d.directionCn || d.direction}（${d.direction}）\n${(d.content ?? "").slice(0, 1600)}`)
    .join("\n\n");

  const auditDigest = audit
    ? `\n自动化规范审计结果（得分 ${audit.overallScore}/100，等级 ${audit.grade}）：\n` +
      audit.checks
        .filter((c) => c.status === "fail" || c.status === "warn")
        .map((c) => `- [${c.status.toUpperCase()}] ${c.title}: ${c.detail}`)
        .join("\n")
    : "";

  const paramDigest = params
    ? `\n已提取软件：${params.software.join("、") || "未检出"}\n研究体系：${params.systemStudied || "未注明"}\n` +
      (params.reproducibilityGaps.length
        ? `关键缺口：${params.reproducibilityGaps.map((g) => g.missingItem).join("；")}`
        : "")
    : "";

  const response = await invokeWithConfig(
    {
      model: resolveModel(cfg, "deep"),
      max_tokens: 8000,
      messages: [
        {
          role: "system",
          content: `你是一位计算化学顶刊（JCTC / JACS / Nature Chem.）资深审稿人与导师。基于论文元信息、自动化规范审计摘要以及各方向解析底稿，撰写一份高质量「总览与批判」章节（中文 Markdown，含 GFM 表格与可勾选清单 \`- [ ]\`，公式可用 LaTeX）。

必须包含：
1. **一句话总览**：整篇论文做了什么、核心结论与适用场景
2. **核心贡献（2–4 条）**：每条说明“突破在哪、证据链是否闭环”
3. **审稿人视角批判（局限与风险）**：结合自动化审计提醒，逐条指出方法近似、文内潜在矛盾、系统误差方向与实验对标风险
4. **可复现性清单（Markdown \`- [ ]\` checklist）**：分步列出复刻所需软件/版本/模型/输入参数/缺失项
5. **术语速查表**：4–6 个核心术语 Markdown 表格（术语 | 一句话物理含义）
6. **分档阅读路线**：5 分钟速览 / 30 分钟精读 / 深入复刻
7. **后续可追问的研究问题**：3 条直击本文局限、有发表潜力的延伸方向

只基于所给材料，严禁编造论文没有的数据。`,
        },
        {
          role: "user",
          content: `论文标题：${identification.title}\n一句话结论：${identification.oneLineConclusion}\n摘要：${identification.abstract}\n关键词：${identification.keywords.join("、")}\n识别方向：${identification.directions.map((d) => `${d.name}（${d.nameCn}）：${d.briefDescription}`).join("；")}${paramDigest}${auditDigest}\n\n各方向解析底稿（节选）：\n\n${skeleton}`,
        },
      ],
    },
    cfg,
    tracker
  );
  const content = extractTextContent(response);
  if (!content) throw new Error("总览生成失败：模型未返回内容");
  return content;
}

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
  cfg?: LlmConfig,
  preScan?: CompChemPreScan,
  tracker?: UsageTracker,
  audit?: AuditReport | null
): Promise<void> {
  await updateAnalysis(analysisId, { status: "analyzing" });
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const content = await analyzeDirection(paperText, dir.name, dir.nameCn, dir.briefDescription, cfg, preScan, tracker, audit);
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
    content: `本节生成失败（已自动重试 1 次）：${lastError instanceof Error ? lastError.message : "未知错误"}\n可在页面点击「重新生成本节」，或点右上角「模型设置」检查 API Key / 模型名。`,
  });
}

/**
 * Full v2.0 analysis pipeline:
 *   Pre-scan -> Save initial __meta__ -> Identify directions
 *   -> Run [Structured params + Audit] in parallel with [Per-direction deep dive]
 *   -> Generate Overview & Critical Review -> Finalize __meta__ with elapsed & token usage
 */
export async function runFullAnalysis(
  paperId: number,
  paperText: string,
  cfg?: LlmConfig,
  initialMeta: Partial<PaperMeta> = {}
): Promise<void> {
  const startedAt = Date.now();
  const tracker = createUsageTracker();
  const resolvedCfg = resolveLlmConfig(cfg);
  const preScan = scanCompChemPaper(paperText);
  const sections = detectPaperSections(paperText);

  const meta: PaperMeta = {
    sourceType: initialMeta.sourceType ?? "text",
    authors: initialMeta.authors,
    year: initialMeta.year ?? null,
    journal: initialMeta.journal ?? null,
    doi: initialMeta.doi ?? null,
    arxivId: initialMeta.arxivId ?? null,
    sourceUrl: initialMeta.sourceUrl ?? null,
    sourceNote: initialMeta.sourceNote ?? null,
    pageCount: initialMeta.pageCount ?? null,
    charCount: paperText.length,
    wordCount: countWords(paperText),
    hasSupplement: initialMeta.hasSupplement ?? false,
    supplementFileName: initialMeta.supplementFileName ?? null,
    supplementCharCount: initialMeta.supplementCharCount ?? null,
    modelUsed: resolveModel(cfg, "deep"),
    fastModelUsed: resolveModel(cfg, "fast"),
    provider: resolvedCfg.provider ?? null,
    contextBudget: resolveContextBudget(cfg),
    analysisDurationMs: 0,
    tokenUsage: tracker.summary,
    sections,
    preScan,
    isDemo: false,
  };

  try {
    await updatePaper(paperId, { status: "analyzing" });
    await upsertAnalysisByDirection(paperId, META_DIRECTION, {
      directionCn: "元信息",
      summary: `${meta.sourceType} · ${meta.wordCount} 词`,
      content: JSON.stringify(meta),
      status: "completed",
      orderIndex: -100,
    });

    // Save immediate deterministic audit baseline before LLM finishes so UI shows insights right away
    const initialAudit = runCompChemAudit({ paperText, preScan });
    await upsertAnalysisByDirection(paperId, AUDIT_DIRECTION, {
      directionCn: "规范审计",
      summary: `初筛评分 ${initialAudit.overallScore}/100 (${initialAudit.grade})`,
      content: JSON.stringify(initialAudit),
      status: "completed",
      orderIndex: -98,
    });

    const identification = await identifyDirections(paperText, cfg, preScan, tracker);

    await updatePaper(paperId, {
      title: identification.title,
      abstract: identification.abstract,
      keywords: JSON.stringify(identification.keywords),
      directions: JSON.stringify(identification.directions.map((d) => d.name)),
    });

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
    const directionRecords = created.filter((a) => !isInternalArtifactDirection(a.direction) && a.direction !== OVERVIEW_DIRECTION);

    let extractedParams: StructuredParams | null = null;
    let finalAudit: AuditReport = initialAudit;

    // Run structured parameter extraction concurrently with direction deep dives
    const paramsTask = (async () => {
      try {
        extractedParams = await extractStructuredParams(paperText, preScan, cfg, tracker);
      } catch (err) {
        console.warn("[Analysis] 结构化参数提取失败，降级预扫描结果:", err);
        extractedParams = buildPreScanFallbackParams(preScan);
      }
      await upsertAnalysisByDirection(paperId, PARAMS_DIRECTION, {
        directionCn: "计算参数矩阵",
        summary: `${extractedParams.parameters.length} 项参数 · ${extractedParams.quantitativeResults.length} 项结果`,
        content: JSON.stringify(extractedParams),
        status: "completed",
        orderIndex: -99,
      });
      finalAudit = runCompChemAudit({ paperText, preScan, structuredParams: extractedParams });
      await upsertAnalysisByDirection(paperId, AUDIT_DIRECTION, {
        directionCn: "规范审计",
        summary: `综合评分 ${finalAudit.overallScore}/100 (${finalAudit.grade})`,
        content: JSON.stringify(finalAudit),
        status: "completed",
        orderIndex: -98,
      });
    })();

    const dirsTask = runWithConcurrency(directionRecords, 3, async (record) => {
      const dir = identification.directions.find((d) => d.name === record.direction);
      if (!dir) return;
      await analyzeOneDirectionWithRetry(paperText, dir, record.id, cfg, preScan, tracker, initialAudit);
    });

    await Promise.all([paramsTask, dirsTask]);

    if (overviewRecord) {
      try {
        await updateAnalysis(overviewRecord.id, { status: "analyzing" });
        const latest = await getAnalysesByPaperId(paperId);
        const content = await analyzeOverview(
          identification,
          latest
            .filter((a) => !isInternalArtifactDirection(a.direction) && a.direction !== OVERVIEW_DIRECTION)
            .map((a) => ({ direction: a.direction, directionCn: a.directionCn ?? "", content: a.content })),
          cfg,
          finalAudit,
          extractedParams,
          tracker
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

    meta.analysisDurationMs = Date.now() - startedAt;
    meta.tokenUsage = tracker.summary;
    await upsertAnalysisByDirection(paperId, META_DIRECTION, {
      directionCn: "元信息",
      summary: `${meta.sourceType} · ${meta.wordCount} 词 · ${(meta.analysisDurationMs / 1000).toFixed(1)}s`,
      content: JSON.stringify(meta),
      status: "completed",
      orderIndex: -100,
    });

    await updatePaper(paperId, { status: "completed" });
  } catch (error) {
    console.error(`[Analysis] 全流程失败 paper=${paperId}:`, error);
    meta.analysisDurationMs = Date.now() - startedAt;
    meta.tokenUsage = tracker.summary;
    try {
      await upsertAnalysisByDirection(paperId, META_DIRECTION, {
        directionCn: "元信息",
        summary: `${meta.sourceType} · 失败`,
        content: JSON.stringify(meta),
        status: "completed",
        orderIndex: -100,
      });
    } catch { /* ignore meta save failure */ }
    await updatePaper(paperId, {
      status: "failed",
      errorMessage: error instanceof Error ? error.message : "Analysis failed",
    });
  }
}

/**
 * Retry a single direction or overview section cleanly.
 */
export async function retryOneAnalysis(analysisId: number, cfg?: LlmConfig): Promise<void> {
  const analysis = await getAnalysisById(analysisId);
  if (!analysis) throw new Error("章节不存在");
  const paper = await getPaperById(analysis.paperId);
  if (!paper) throw new Error("论文不存在");
  if (!paper.extractedText) throw new Error("原文文本缺失，无法重新生成");

  const all = await getAnalysesByPaperId(paper.id);
  const preScan = scanCompChemPaper(paper.extractedText);
  const auditRow = all.find((a) => a.direction === AUDIT_DIRECTION);
  const paramsRow = all.find((a) => a.direction === PARAMS_DIRECTION);
  const audit = safeJsonParse<AuditReport | null>(auditRow?.content, null);
  const params = safeJsonParse<StructuredParams | null>(paramsRow?.content, null);

  await updateAnalysis(analysisId, { status: "analyzing" });
  try {
    if (analysis.direction === OVERVIEW_DIRECTION) {
      const keywords = safeJsonParse<string[]>(paper.keywords, []);
      const directionNames = safeJsonParse<string[]>(paper.directions, []);
      const others = all.filter((a) => !isInternalArtifactDirection(a.direction) && a.direction !== OVERVIEW_DIRECTION);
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
        cfg,
        audit,
        params
      );
      await updateAnalysis(analysisId, { content, status: "completed" });
    } else {
      const content = await analyzeDirection(
        paper.extractedText,
        analysis.direction,
        analysis.directionCn ?? "",
        analysis.summary ?? "",
        cfg,
        preScan,
        undefined,
        audit
      );
      await updateAnalysis(analysisId, { content, status: "completed" });
    }
    const latest = await getAnalysesByPaperId(paper.id);
    const stillFailed = latest.some((a) => !isInternalArtifactDirection(a.direction) && a.status === "failed");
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

/**
 * Re-run deterministic pre-scan, optional LLM parameter extraction, and audit
 * (e.g. after attaching a Supporting Information PDF/DOCX).
 */
export async function rerunParamsAndAudit(
  paperId: number,
  cfg?: LlmConfig,
  opts: { withLlm?: boolean; metaPatch?: Partial<PaperMeta> } = {}
): Promise<{ audit: AuditReport; params: StructuredParams | null }> {
  const paper = await getPaperById(paperId);
  if (!paper?.extractedText) throw new Error("原文文本缺失，无法重新审计");

  const all = await getAnalysesByPaperId(paperId);
  const preScan = scanCompChemPaper(paper.extractedText);
  const sections = detectPaperSections(paper.extractedText);

  const existingMeta = safeJsonParse<PaperMeta | null>(
    all.find((a) => a.direction === META_DIRECTION)?.content,
    null
  );
  const nextMeta: PaperMeta = {
    sourceType: existingMeta?.sourceType ?? "text",
    ...existingMeta,
    ...opts.metaPatch,
    charCount: paper.extractedText.length,
    wordCount: countWords(paper.extractedText),
    sections,
    preScan,
  };
  await upsertAnalysisByDirection(paperId, META_DIRECTION, {
    directionCn: "元信息",
    summary: `${nextMeta.sourceType} · ${nextMeta.wordCount} 词${nextMeta.hasSupplement ? " · 含SI" : ""}`,
    content: JSON.stringify(nextMeta),
    status: "completed",
    orderIndex: -100,
  });

  let params = safeJsonParse<StructuredParams | null>(
    all.find((a) => a.direction === PARAMS_DIRECTION)?.content,
    null
  );

  if (opts.withLlm && hasUsableLlm(cfg)) {
    try {
      params = await extractStructuredParams(paper.extractedText, preScan, cfg);
    } catch (err) {
      console.warn("[Audit] 参数重提取失败，保留旧值:", err);
      params = params ?? buildPreScanFallbackParams(preScan);
    }
    await upsertAnalysisByDirection(paperId, PARAMS_DIRECTION, {
      directionCn: "计算参数矩阵",
      summary: `${params.parameters.length} 项参数 · ${params.quantitativeResults.length} 项结果`,
      content: JSON.stringify(params),
      status: "completed",
      orderIndex: -99,
    });
  } else if (!params) {
    params = buildPreScanFallbackParams(preScan);
  }

  const audit = runCompChemAudit({ paperText: paper.extractedText, preScan, structuredParams: params });
  await upsertAnalysisByDirection(paperId, AUDIT_DIRECTION, {
    directionCn: "规范审计",
    summary: `综合评分 ${audit.overallScore}/100 (${audit.grade})`,
    content: JSON.stringify(audit),
    status: "completed",
    orderIndex: -98,
  });

  return { audit, params };
}

/**
 * Multi-turn follow-up Q&A grounded in keyword-retrieved passages from the paper (+ SI).
 */
export async function answerPaperQuestion(
  paperId: number,
  question: string,
  cfg?: LlmConfig
): Promise<{ history: QaMessage[]; reply: QaMessage }> {
  const paper = await getPaperById(paperId);
  if (!paper) throw new Error("论文不存在");
  if (!paper.extractedText) throw new Error("原文文本缺失，无法进行问答");

  const all = await getAnalysesByPaperId(paperId);
  const existingHistory = safeJsonParse<QaMessage[]>(
    all.find((a) => a.direction === QA_DIRECTION)?.content,
    []
  );
  const params = safeJsonParse<StructuredParams | null>(
    all.find((a) => a.direction === PARAMS_DIRECTION)?.content,
    null
  );
  const audit = safeJsonParse<AuditReport | null>(
    all.find((a) => a.direction === AUDIT_DIRECTION)?.content,
    null
  );

  const citations = retrieveRelevantPassages(paper.extractedText, question, {
    topK: 5,
    chunkSize: 1_200,
    budget: 9_000,
  });
  const contextText = citations.map((c, i) => `[片段 ${i + 1} · ${c.label}]\n${c.snippet}`).join("\n\n");

  const userMsg: QaMessage = {
    id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: "user",
    content: question.trim(),
    createdAt: new Date().toISOString(),
  };

  const recentTurns = existingHistory.slice(-6).map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content.slice(0, 1_800),
  }));

  const preScan = scanCompChemPaper(paper.extractedText);
  const auditDigest = formatAuditDigestForLlm(preScan, audit);
  const structuredDigest = [
    params?.software?.length ? `软件: ${params.software.join(", ")}` : "",
    params?.functionals?.length ? `泛函: ${params.functionals.join(", ")}` : "",
    params?.forceFieldsOrPotentials?.length ? `力场/ML势: ${params.forceFieldsOrPotentials.join(", ")}` : "",
    auditDigest,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await invokeWithConfig(
    {
      model: resolveModel(cfg, "deep"),
      max_tokens: 3500,
      messages: [
        {
          role: "system",
          content: `你是计算化学论文精读助手。请严格依据下面检索到的原文片段（含 SI 若已上传）和确定性审计摘要回答用户追问。
要求：
1. 使用清晰中文 Markdown，公式用 LaTeX（$...$ / $$...$$），参数对比用表格；
2. 引用原文出处时标注 \`[片段 N]\` 或具体数值/页码；
3. 若问题涉及生成 VASP INCAR / LAMMPS in.* / Gaussian / ORCA 输入卡骨架，给出标注「需按实际结构与收敛测试调整」的专业模板；
4. 若检索片段未提及相关细节，坦诚说“当前检索片段未交代该信息”，不要臆造。`,
        },
        ...recentTurns,
        {
          role: "user",
          content: `论文标题：${paper.title || paper.fileName}\n${structuredDigest ? `结构化概况与审计：\n${structuredDigest}\n` : ""}\n检索到的相关原文片段：\n\n${contextText}\n\n---\n\n用户问题：${question.trim()}`,
        },
      ],
    },
    cfg
  );

  const replyText = extractTextContent(res);
  if (!replyText) throw new Error("模型未返回回答内容");

  const qaGrounding = verifyQaReplyGrounding(paper.extractedText, replyText);

  const assistantMsg: QaMessage = {
    id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: "assistant",
    content: replyText,
    citations: citations.map((c) => ({ label: c.label, snippet: c.snippet.slice(0, 260) })),
    grounding: qaGrounding.totalChecked > 0 ? qaGrounding : undefined,
    model: res.model || resolveModel(cfg, "deep"),
    createdAt: new Date().toISOString(),
  };

  const nextHistory = [...existingHistory, userMsg, assistantMsg].slice(-40);
  await upsertAnalysisByDirection(paperId, QA_DIRECTION, {
    directionCn: "追问记录",
    summary: `${Math.floor(nextHistory.length / 2)} 轮对话`,
    content: JSON.stringify(nextHistory),
    status: "completed",
    orderIndex: -97,
  });

  return { history: nextHistory, reply: assistantMsg };
}

/**
 * Generate a cross-paper comparative computational chemistry synthesis.
 */
export async function synthesizePaperComparison(
  profiles: ComparePaperProfile[],
  cfg?: LlmConfig
): Promise<string> {
  if (profiles.length < 2) throw new Error("至少需要选择 2 篇论文进行对比");
  const digest = profiles
    .map((p, i) => {
      const s = p.params;
      const a = p.audit;
      return [
        `### 论文 ${i + 1}: ${p.title}`,
        `- 摘要: ${(p.abstract ?? "").slice(0, 500)}`,
        `- 方向: ${p.directions.join("、") || "—"}`,
        `- 体系: ${s?.systemStudied || "—"}`,
        `- 软件: ${s?.software.join("、") || p.meta?.preScan?.software.map((x) => x.name).join("、") || "—"}`,
        `- 泛函/色散: ${[...(s?.functionals ?? []), ...(s?.dispersion ?? [])].join(" / ") || "—"}`,
        `- 基组/截断能/k点: ${[...(s?.basisOrCutoff ?? []), ...(s?.kPoints ?? [])].join(" · ") || "—"}`,
        `- 力场/ML势: ${s?.forceFieldsOrPotentials.join("、") || "—"}`,
        `- 审计得分: ${a ? `${a.overallScore}/100 (${a.grade})` : "—"}`,
        `- 核心结果: ${(s?.quantitativeResults ?? []).slice(0, 6).map((r) => `${r.metric}: ${r.value} ${r.unit ?? ""}`).join("；") || "—"}`,
        `- 缺口: ${(s?.reproducibilityGaps ?? []).slice(0, 4).map((g) => g.missingItem).join("；") || "—"}`,
      ].join("\n");
    })
    .join("\n\n");

  const res = await invokeWithConfig(
    {
      model: resolveModel(cfg, "deep"),
      max_tokens: 4500,
      messages: [
        {
          role: "system",
          content: `你是计算化学领域的综述作者。基于以下多篇论文的结构化档案，撰写一份简洁锋利的中文「多论文交叉对比综述」（Markdown + GFM 表格）。
请包含：
1. **方法学权衡对比**（理论精度 vs 计算成本 vs 体系逼真度）
2. **共识与分歧**（哪些结论相互印证、哪些因泛函/力场/边界条件不同而不可直接横向比较）
3. **可复现性横向评价**（谁的方法透明度最高、共性缺失是什么）
4. **综合研究建议**（如果开展下一篇融合工作，最优计算协议怎么选）
只依据所给数据，切勿编造数值。`,
        },
        { role: "user", content: digest },
      ],
    },
    cfg
  );

  const text = extractTextContent(res);
  if (!text) throw new Error("对比综述生成失败：模型未返回内容");
  return text;
}

/**
 * Parse uploaded computational artifacts, compare against the paper (+ SI) claims,
 * and persist the ArtifactDiffReport under ARTIFACTS_DIRECTION.
 */
export async function runArtifactVerificationForPaper(
  paperId: number,
  artifacts: Array<{ filename: string; content: string }>
): Promise<ArtifactDiffReport> {
  const paper = await getPaperById(paperId);
  if (!paper) throw new Error("论文不存在");
  if (!paper.extractedText) throw new Error("原文文本缺失，无法核查计算文件");

  const preScan = scanCompChemPaper(paper.extractedText);
  const parsed = artifacts.map((a) => parseArtifact(a.content, a.filename));
  const report = comparePaperWithArtifacts(preScan, parsed);

  await upsertAnalysisByDirection(paperId, ARTIFACTS_DIRECTION, {
    directionCn: "计算文件核查",
    summary: `${parsed.length} 份文件 · 一致 ${report.summary.matched} · 不一致 ${report.summary.mismatched}`,
    content: JSON.stringify(report),
    status: "completed",
    orderIndex: -96,
  });

  return report;
}

/**
 * Generate a bilingual Major/Minor peer-review draft + venue checklist on the server
 * without sending full paper text over the wire.
 */
export async function draftPeerReviewForPaper(
  paperId: number,
  opts: { language?: PeerReviewLanguage; venue?: PeerReviewVenue; skills?: string[] } = {}
): Promise<PeerReviewDraft & { markdown: string }> {
  const paper = await getPaperById(paperId);
  if (!paper) throw new Error("论文不存在");
  if (!paper.extractedText) throw new Error("原文文本缺失，无法生成审稿意见");

  const all = await getAnalysesByPaperId(paperId);
  const preScan = scanCompChemPaper(paper.extractedText);
  const storedAudit = safeJsonParse<AuditReport | null>(
    all.find((a) => a.direction === AUDIT_DIRECTION)?.content,
    null
  );
  const storedParams = safeJsonParse<StructuredParams | null>(
    all.find((a) => a.direction === PARAMS_DIRECTION)?.content,
    null
  );
  const audit = storedAudit ?? runCompChemAudit({ paperText: paper.extractedText, preScan, structuredParams: storedParams });
  const artifactDiff = safeJsonParse<ArtifactDiffReport | null>(
    all.find((a) => a.direction === ARTIFACTS_DIRECTION)?.content,
    null
  );
  const reviews = reviewSkills(paper.extractedText, opts.skills ?? []);
  const draft = generatePeerReview({
    title: paper.title || paper.fileName,
    paperText: paper.extractedText,
    preScan,
    audit,
    reviews,
    artifactDiff,
    language: opts.language ?? "bilingual",
    venue: opts.venue ?? "general",
  });
  return {
    ...draft,
    markdown: renderPeerReviewMarkdown(draft),
  };
}

/** 是否已配置可用 LLM（供上传路由提前给出可操作的错误提示）。 */
export function hasUsableLlm(cfg?: LlmConfig): boolean {
  return resolveLlmConfig(cfg).configured || Boolean(process.env.BUILT_IN_FORGE_API_KEY);
}
