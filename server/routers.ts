import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import {
  deletePaper,
  getAnalysisById,
  getPaperById,
  getPapersByUserId,
  getAnalysesByPaperId,
  upsertAnalysisByDirection,
} from "./db";
import {
  answerPaperQuestion,
  draftPeerReviewForPaper,
  rerunParamsAndAudit,
  retryOneAnalysis,
  runArtifactVerificationForPaper,
  synthesizePaperComparison,
} from "./paperAnalysis";
import { parseLlmConfigFromHeaders } from "./llmProvider";
import { ENV } from "./_core/env";
import { isLocalPersistenceEnabled } from "./localStore";
import { reviewSkills, skillCatalog } from "../shared/reviewSkills";
import {
  ARTIFACTS_DIRECTION,
  AUDIT_DIRECTION,
  META_DIRECTION,
  PARAMS_DIRECTION,
  QA_DIRECTION,
  isInternalArtifactDirection,
  safeJsonParse,
  type ArtifactDiffReport,
  type AuditReport,
  type ComparePaperProfile,
  type PaperMeta,
  type QaMessage,
  type StructuredParams,
} from "../shared/compchemTypes";

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

function buildCompareProfile(
  paper: NonNullable<Awaited<ReturnType<typeof getPaperById>>>,
  analyses: Awaited<ReturnType<typeof getAnalysesByPaperId>>
): ComparePaperProfile {
  const meta = safeJsonParse<PaperMeta | null>(analyses.find((a) => a.direction === META_DIRECTION)?.content, null);
  const params = safeJsonParse<StructuredParams | null>(analyses.find((a) => a.direction === PARAMS_DIRECTION)?.content, null);
  const audit = safeJsonParse<AuditReport | null>(analyses.find((a) => a.direction === AUDIT_DIRECTION)?.content, null);
  return {
    id: paper.id,
    title: paper.title || paper.fileName,
    fileName: paper.fileName,
    status: paper.status,
    abstract: paper.abstract,
    keywords: parseJsonArray(paper.keywords),
    directions: parseJsonArray(paper.directions),
    createdAt: paper.createdAt instanceof Date ? paper.createdAt.toISOString() : String(paper.createdAt),
    meta,
    params,
    audit,
  };
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
    mode: publicProcedure.query(() => ({
      localMode: ENV.isLocalMode,
      serverLlmConfigured: Boolean((ENV.llmBaseUrl && ENV.llmModel) || ENV.forgeApiKey),
      persistenceEnabled: ENV.isLocalMode ? isLocalPersistenceEnabled() : true,
    })),
  }),

  paper: router({
    // Get a single paper by ID（不下发 extractedText 全文）
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const paper = await getPaperById(input.id);
        if (!paper || paper.userId !== ctx.user.id) return null;

        return {
          ...paper,
          keywords: parseJsonArray(paper.keywords),
          directions: parseJsonArray(paper.directions),
          extractedText: undefined,
        };
      }),

    // List all papers enriched with lightweight audit/meta badges
    list: protectedProcedure.query(async ({ ctx }) => {
      const papersList = await getPapersByUserId(ctx.user.id);
      const enriched = await Promise.all(
        papersList.map(async (paper) => {
          const analyses = await getAnalysesByPaperId(paper.id);
          const meta = safeJsonParse<PaperMeta | null>(analyses.find((a) => a.direction === META_DIRECTION)?.content, null);
          const audit = safeJsonParse<AuditReport | null>(analyses.find((a) => a.direction === AUDIT_DIRECTION)?.content, null);
          const params = safeJsonParse<StructuredParams | null>(analyses.find((a) => a.direction === PARAMS_DIRECTION)?.content, null);
          return {
            ...paper,
            keywords: parseJsonArray(paper.keywords),
            directions: parseJsonArray(paper.directions),
            extractedText: undefined,
            reproducibilityScore: audit?.overallScore ?? null,
            reproducibilityGrade: audit?.grade ?? null,
            sourceType: meta?.sourceType ?? null,
            hasSupplement: meta?.hasSupplement ?? false,
            software: params?.software ?? meta?.preScan?.software.slice(0, 4).map((s) => s.name) ?? [],
            functionals: params?.functionals ?? meta?.preScan?.functionals.slice(0, 3).map((f) => f.name) ?? [],
            isDemo: meta?.isDemo ?? false,
          };
        })
      );
      return enriched;
    }),

    // Visible analyses only (hides reserved internal JSON rows like __params__/__audit__/__qa__/__meta__)
    getAnalyses: protectedProcedure
      .input(z.object({ paperId: z.number() }))
      .query(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) return [];

        const rows = await getAnalysesByPaperId(input.paperId);
        return rows.filter((a) => !isInternalArtifactDirection(a.direction));
      }),

    // Unified v2.0 workbench bundle (1 query instead of 5!)
    getBundle: protectedProcedure
      .input(z.object({ paperId: z.number() }))
      .query(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) return null;

        const all = await getAnalysesByPaperId(input.paperId);
        const visibleAnalyses = all.filter((a) => !isInternalArtifactDirection(a.direction));
        const meta = safeJsonParse<PaperMeta | null>(all.find((a) => a.direction === META_DIRECTION)?.content, null);
        const params = safeJsonParse<StructuredParams | null>(all.find((a) => a.direction === PARAMS_DIRECTION)?.content, null);
        const audit = safeJsonParse<AuditReport | null>(all.find((a) => a.direction === AUDIT_DIRECTION)?.content, null);
        const qa = safeJsonParse<QaMessage[]>(all.find((a) => a.direction === QA_DIRECTION)?.content, []);
        const artifactDiff = safeJsonParse<ArtifactDiffReport | null>(
          all.find((a) => a.direction === ARTIFACTS_DIRECTION)?.content,
          null
        );

        return {
          paper: {
            ...paper,
            keywords: parseJsonArray(paper.keywords),
            directions: parseJsonArray(paper.directions),
            extractedText: undefined,
          },
          analyses: visibleAnalyses,
          meta,
          params,
          audit,
          qa,
          artifactDiff,
        };
      }),

    // Run against the stored paper + SI; keep the full text off the wire.
    reviewMethods: protectedProcedure
      .input(z.object({
        paperId: z.number().int().positive(),
        skills: z.array(z.enum(skillCatalog.map((skill) => skill.id))).max(skillCatalog.length).default([]),
      }))
      .query(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id || !paper.extractedText?.trim()) return null;
        return reviewSkills(paper.extractedText, input.skills);
      }),

    // Multi-paper comparison profiles
    getCompareProfiles: protectedProcedure
      .input(z.object({ ids: z.array(z.number()).min(1).max(6) }))
      .query(async ({ input, ctx }) => {
        const profiles: ComparePaperProfile[] = [];
        for (const id of input.ids) {
          const paper = await getPaperById(id);
          if (!paper || paper.userId !== ctx.user.id) continue;
          const analyses = await getAnalysesByPaperId(id);
          profiles.push(buildCompareProfile(paper, analyses));
        }
        return profiles;
      }),

    // AI cross-paper synthesis
    synthesizeCompare: protectedProcedure
      .input(z.object({ ids: z.array(z.number()).min(2).max(6) }))
      .mutation(async ({ input, ctx }) => {
        const profiles: ComparePaperProfile[] = [];
        for (const id of input.ids) {
          const paper = await getPaperById(id);
          if (!paper || paper.userId !== ctx.user.id) continue;
          const analyses = await getAnalysesByPaperId(id);
          profiles.push(buildCompareProfile(paper, analyses));
        }
        if (profiles.length < 2) throw new Error("至少需要 2 篇有权访问的论文进行对比");
        const cfg = parseLlmConfigFromHeaders(ctx.req.headers);
        const synthesis = await synthesizePaperComparison(profiles, cfg);
        return { synthesis };
      }),

    // Delete paper and all associated analyses/artifacts
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.id);
        if (!paper || paper.userId !== ctx.user.id) return { success: false as const };
        await deletePaper(input.id);
        return { success: true as const };
      }),

    // Regenerate a single direction or overview section
    retryDirection: protectedProcedure
      .input(z.object({ paperId: z.number(), analysisId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) {
          throw new Error("论文不存在或无权操作");
        }
        const analysis = await getAnalysisById(input.analysisId);
        if (!analysis || analysis.paperId !== input.paperId) {
          throw new Error("章节不存在");
        }
        const cfg = parseLlmConfigFromHeaders(ctx.req.headers);
        await retryOneAnalysis(input.analysisId, cfg);
        return { success: true as const };
      }),

    // Re-run deterministic audit & optional LLM parameter re-extraction
    rerunAudit: protectedProcedure
      .input(z.object({ paperId: z.number(), withLlm: z.boolean().optional() }))
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) throw new Error("论文不存在或无权操作");
        const cfg = parseLlmConfigFromHeaders(ctx.req.headers);
        return await rerunParamsAndAudit(input.paperId, cfg, { withLlm: input.withLlm });
      }),

    // Multi-turn follow-up Q&A grounded in retrieved passages from paper (+ SI)
    askQuestion: protectedProcedure
      .input(z.object({ paperId: z.number(), question: z.string().min(2).max(2000) }))
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) throw new Error("论文不存在或无权操作");
        const cfg = parseLlmConfigFromHeaders(ctx.req.headers);
        return await answerPaperQuestion(input.paperId, input.question, cfg);
      }),

    // Clear Q&A conversation for a paper
    clearQa: protectedProcedure
      .input(z.object({ paperId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) throw new Error("论文不存在或无权操作");
        await upsertAnalysisByDirection(input.paperId, QA_DIRECTION, {
          directionCn: "追问记录",
          summary: "0 轮对话",
          content: "[]",
          status: "completed",
          orderIndex: -97,
        });
        return { success: true as const };
      }),

    // Parse uploaded computational files and cross-check against paper claims
    verifyArtifacts: protectedProcedure
      .input(
        z.object({
          paperId: z.number().int().positive(),
          artifacts: z
            .array(
              z.object({
                filename: z.string().min(1).max(180),
                content: z.string().min(1).max(4_000_000),
              })
            )
            .min(1)
            .max(20),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) throw new Error("论文不存在或无权操作");
        return await runArtifactVerificationForPaper(input.paperId, input.artifacts);
      }),

    clearArtifacts: protectedProcedure
      .input(z.object({ paperId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) throw new Error("论文不存在或无权操作");
        await upsertAnalysisByDirection(input.paperId, ARTIFACTS_DIRECTION, {
          directionCn: "计算文件核查",
          summary: "已清空",
          content: "",
          status: "completed",
          orderIndex: -96,
        });
        return { success: true as const };
      }),

    draftPeerReview: protectedProcedure
      .input(
        z.object({
          paperId: z.number().int().positive(),
          language: z.enum(["zh", "en", "bilingual"]).default("bilingual"),
          venue: z.enum(["general", "nature", "acs", "rsc", "jcp"]).default("general"),
          skills: z.array(z.enum(skillCatalog.map((skill) => skill.id))).max(skillCatalog.length).optional(),
        })
      )
      .query(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id || !paper.extractedText?.trim()) return null;
        return await draftPeerReviewForPaper(input.paperId, {
          language: input.language,
          venue: input.venue,
          skills: input.skills,
        });
      }),
  }),
});

export type AppRouter = typeof appRouter;
