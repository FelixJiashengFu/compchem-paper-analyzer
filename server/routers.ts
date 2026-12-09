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
} from "./db";
import { retryOneAnalysis } from "./paperAnalysis";
import { parseLlmConfigFromHeaders } from "./llmProvider";
import { ENV } from "./_core/env";

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
    // 前端据此决定是否展示“本地模式/示例论文”等入口与登录墙
    mode: publicProcedure.query(() => ({ localMode: ENV.isLocalMode })),
  }),

  paper: router({
    // Get a single paper by ID（不下发 extractedText 全文）
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const paper = await getPaperById(input.id);
        if (!paper) return null;
        if (paper.userId !== ctx.user.id) return null;

        return {
          ...paper,
          keywords: parseJsonArray(paper.keywords),
          directions: parseJsonArray(paper.directions),
          extractedText: undefined,
        };
      }),

    // List all papers for the current user
    list: protectedProcedure.query(async ({ ctx }) => {
      const papersList = await getPapersByUserId(ctx.user.id);
      return papersList.map(paper => ({
        ...paper,
        keywords: parseJsonArray(paper.keywords),
        directions: parseJsonArray(paper.directions),
        extractedText: undefined,
      }));
    }),

    // Get analyses for a paper
    getAnalyses: protectedProcedure
      .input(z.object({ paperId: z.number() }))
      .query(async ({ input, ctx }) => {
        const paper = await getPaperById(input.paperId);
        if (!paper || paper.userId !== ctx.user.id) return [];

        return await getAnalysesByPaperId(input.paperId);
      }),

    // 删除论文（含其全部章节）
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const paper = await getPaperById(input.id);
        if (!paper || paper.userId !== ctx.user.id) return { success: false as const };
        await deletePaper(input.id);
        return { success: true as const };
      }),

    // 重新生成某一节（失败方向/总览修复，不用整篇重来）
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
  }),
});

export type AppRouter = typeof appRouter;
