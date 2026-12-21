import express, { Router, Request, Response } from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import { storagePut } from "./storage";
import { createMultipleAnalyses, createPaper, getPaperById, updatePaper, upsertAnalysisByDirection } from "./db";
import {
  AUDIT_DIRECTION,
  META_DIRECTION,
  PARAMS_DIRECTION,
  QA_DIRECTION,
  hasUsableLlm,
  rerunParamsAndAudit,
  runFullAnalysis,
} from "./paperAnalysis";
import { parseLlmConfigFromHeaders, testLlmConnection } from "./llmProvider";
import {
  cleanExtractedText,
  formatPdfPages,
  looksScannedOrEmpty,
  mergeWithSupplement,
  parseDoi,
} from "./paperText";
import {
  DEMO_ANALYSES,
  DEMO_AUDIT,
  DEMO_FILE_NAME,
  DEMO_IDENTIFICATION,
  DEMO_META,
  DEMO_PAPER_TEXT,
  DEMO_PARAMS,
  DEMO_QA,
} from "./demoPaper";
import { sdk } from "./_core/sdk";
import type { PaperMeta } from "../shared/compchemTypes";

/**
 * CompChem Analyzer v2.0 HTTP 路由：
 *   POST /api/llm/test             实时检测 API Key / Base URL / 模型连通性与延迟
 *   POST /api/upload               上传主论文 PDF/DOCX（支持可选 supplement 补充材料 SI）
 *   POST /api/paper/:id/supplement 给已有论文追加/替换 SI 补充材料并自动重算审计
 *   POST /api/text                 直接粘贴论文文本/Markdown
 *   POST /api/arxiv                arXiv ID / abs / pdf / html 链接（PDF → HTML5 → 摘要三级降级）
 *   POST /api/doi                  DOI / doi.org 链接（Crossref + Europe PMC OA PDF/元数据）
 *   POST /api/demo                 示例论文（免 Key、完整 v2.0 演示报告 + 审计 + 参数矩阵 + 示范 Q&A）
 */

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MIN_USEFUL_TEXT = 200;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    if (file.mimetype === "application/msword" || /\.(doc)$/i.test(file.originalname)) {
      cb(new Error("旧版 .doc 不支持，请另存为 .docx 或导出 PDF 后重试"));
      return;
    }
    if (allowed.includes(file.mimetype) || /\.(pdf|docx)$/i.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error("仅支持 PDF 和 DOCX 文档"));
    }
  },
});

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._\u4e00-\u9fff-]/g, "_").slice(0, 120) || "paper.pdf";
}

interface ExtractedDocResult {
  text: string;
  pageCount: number | null;
}

async function extractTextWithMeta(
  buffer: Buffer,
  mimetype: string,
  fileName = ""
): Promise<ExtractedDocResult> {
  const isPdf =
    mimetype === "application/pdf" || /\.pdf$/i.test(fileName) || buffer.subarray(0, 4).toString() === "%PDF";
  if (isPdf) {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const textResult = await parser.getText() as {
        text: string;
        total?: number;
        pages?: Array<{ text: string; num?: number }>;
      };
      const hasPages = Array.isArray(textResult.pages) && textResult.pages.length > 0;
      const formatted = hasPages ? formatPdfPages(textResult.pages!) : cleanExtractedText(textResult.text);
      return {
        text: formatted,
        pageCount: textResult.total ?? (hasPages ? textResult.pages!.length : null),
      };
    } finally {
      await parser.destroy();
    }
  }
  const result = await mammoth.extractRawText({ buffer });
  return { text: cleanExtractedText(result.value), pageCount: null };
}

function assertMagicBytes(buffer: Buffer, fileName: string): void {
  if (/\.pdf$/i.test(fileName)) {
    if (buffer.subarray(0, 4).toString() !== "%PDF") {
      throw new Error("文件不是有效的 PDF（魔数校验失败），请重新导出后上传");
    }
    return;
  }
  if (/\.docx$/i.test(fileName)) {
    const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b;
    if (!isZip) throw new Error("文件不是有效的 DOCX，请用 Word 重新另存为 .docx");
  }
}

function startAnalysis(
  paperId: number,
  text: string,
  req: Request,
  meta: Partial<PaperMeta>
): void {
  const cfg = parseLlmConfigFromHeaders(req.headers);
  runFullAnalysis(paperId, text, cfg, meta).catch((err) => {
    console.error(`[Upload] 后台分析失败 paper=${paperId}:`, err);
  });
}

function tooShortMessage(): string {
  return "提取到的文字太少，可能是扫描版/图片型 PDF（无文字层）。请改传文字版 PDF、DOCX，或用「粘贴文本」入口。";
}

function noLlmResponse(res: Response) {
  return res.status(400).json({
    error: "尚未配置可用模型 API Key：请点击「模型设置」填写 DeepSeek / OpenAI / Claude / Gemini Key（或选择本地 Ollama），也可以直接点击「示例论文」免 Key 体验。",
  });
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<\/(?:p|div|h[1-6]|li|section|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function registerUploadRoutes(app: Router): void {
  // ---------- LLM 实时连通性测速 ----------
  app.post("/api/llm/test", express.json({ limit: "64kb" }), async (req: Request, res: Response) => {
    const body = req.body ?? {};
    const headerCfg = parseLlmConfigFromHeaders(req.headers);
    const cfg = {
      provider: typeof body.provider === "string" ? body.provider : headerCfg.provider,
      apiKey: typeof body.apiKey === "string" && body.apiKey.trim() ? body.apiKey.trim() : headerCfg.apiKey,
      baseUrl: typeof body.baseUrl === "string" && body.baseUrl.trim() ? body.baseUrl.trim() : headerCfg.baseUrl,
      model: typeof body.model === "string" && body.model.trim() ? body.model.trim() : headerCfg.model,
      fastModel: typeof body.fastModel === "string" && body.fastModel.trim() ? body.fastModel.trim() : headerCfg.fastModel,
      protocol:
        body.protocol === "anthropic" || body.protocol === "openai"
          ? body.protocol
          : headerCfg.protocol,
    };
    const result = await testLlmConnection(cfg);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  // ---------- 文件上传（主论文 + 可选补充材料 SI） ----------
  app.post(
    "/api/upload",
    upload.fields([
      { name: "file", maxCount: 1 },
      { name: "supplement", maxCount: 1 },
    ]),
    async (req: Request, res: Response) => {
      try {
        const files = req.files as Record<string, Express.Multer.File[]> | undefined;
        const file = files?.file?.[0];
        const supplement = files?.supplement?.[0];
        if (!file) return res.status(400).json({ error: "No file uploaded" });

        let user;
        try {
          user = await sdk.authenticateRequest(req);
        } catch {
          return res.status(401).json({ error: "Authentication required" });
        }

        const cfg = parseLlmConfigFromHeaders(req.headers);
        if (!hasUsableLlm(cfg)) return noLlmResponse(res);

        try {
          assertMagicBytes(file.buffer, file.originalname);
          if (supplement) assertMagicBytes(supplement.buffer, supplement.originalname);
        } catch (e) {
          return res.status(400).json({ error: e instanceof Error ? e.message : "文件校验失败" });
        }

        const safeName = sanitizeFileName(file.originalname);
        const fileKey = `papers/${user.id}/${Date.now()}-${safeName}`;
        const { key, url } = await storagePut(fileKey, file.buffer, file.mimetype);

        const sourceType = /\.docx$/i.test(file.originalname) ? "docx" : "pdf";
        const paperId = await createPaper({
          userId: user.id,
          fileKey: key,
          fileUrl: url,
          fileName: file.originalname,
          fileSize: file.size + (supplement?.size ?? 0),
          status: "extracting",
        });

        let mainDoc: ExtractedDocResult;
        try {
          mainDoc = await extractTextWithMeta(file.buffer, file.mimetype, file.originalname);
        } catch (extractError) {
          await updatePaper(paperId, {
            status: "failed",
            errorMessage: `文本提取失败：${extractError instanceof Error ? extractError.message : "未知错误"}`,
          });
          return res.status(200).json({ paperId, status: "failed", error: "文本提取失败，请确认文件可正常打开" });
        }

        if (looksScannedOrEmpty(mainDoc.text)) {
          await updatePaper(paperId, { status: "failed", errorMessage: tooShortMessage(), extractedText: mainDoc.text });
          return res.status(200).json({ paperId, status: "failed", error: tooShortMessage() });
        }

        let mergedText = mainDoc.text;
        let hasSupplement = false;
        let supplementCharCount: number | null = null;
        if (supplement) {
          try {
            const siDoc = await extractTextWithMeta(supplement.buffer, supplement.mimetype, supplement.originalname);
            if (!looksScannedOrEmpty(siDoc.text)) {
              mergedText = mergeWithSupplement(mainDoc.text, siDoc.text, supplement.originalname);
              hasSupplement = true;
              supplementCharCount = siDoc.text.length;
            }
          } catch (siErr) {
            console.warn("[Upload] SI 补充材料解析失败，仅继续主文:", siErr);
          }
        }

        await updatePaper(paperId, { extractedText: mergedText, status: "analyzing" });
        startAnalysis(paperId, mergedText, req, {
          sourceType,
          pageCount: mainDoc.pageCount,
          hasSupplement,
          supplementFileName: hasSupplement ? supplement?.originalname ?? null : null,
          supplementCharCount,
        });
        return res.status(200).json({
          paperId,
          status: "analyzing",
          fileName: file.originalname,
          hasSupplement,
        });
      } catch (error) {
        console.error("[Upload] Error:", error);
        return res.status(500).json({ error: error instanceof Error ? error.message : "Upload failed" });
      }
    }
  );

  // ---------- 给已有论文追加/合并 Supporting Information ----------
  app.post("/api/paper/:id/supplement", upload.single("file"), async (req: Request, res: Response) => {
    try {
      const paperId = Number(req.params.id);
      if (!Number.isFinite(paperId) || paperId <= 0) return res.status(400).json({ error: "无效的论文 ID" });
      const file = req.file;
      if (!file) return res.status(400).json({ error: "请上传补充材料 PDF 或 DOCX" });

      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }

      const paper = await getPaperById(paperId);
      if (!paper || paper.userId !== user.id) return res.status(404).json({ error: "论文不存在或无权操作" });
      if (!paper.extractedText) return res.status(400).json({ error: "原论文文本缺失，无法合并 SI" });

      try {
        assertMagicBytes(file.buffer, file.originalname);
      } catch (e) {
        return res.status(400).json({ error: e instanceof Error ? e.message : "文件校验失败" });
      }

      const siDoc = await extractTextWithMeta(file.buffer, file.mimetype, file.originalname);
      if (looksScannedOrEmpty(siDoc.text)) {
        return res.status(400).json({ error: "补充材料文字太少，可能是扫描版 PDF" });
      }

      const merged = mergeWithSupplement(paper.extractedText, siDoc.text, file.originalname);
      await updatePaper(paperId, { extractedText: merged });

      const cfg = parseLlmConfigFromHeaders(req.headers);
      const result = await rerunParamsAndAudit(paperId, cfg, {
        withLlm: hasUsableLlm(cfg),
        metaPatch: {
          hasSupplement: true,
          supplementFileName: file.originalname,
          supplementCharCount: siDoc.text.length,
        },
      });
      return res.status(200).json({
        success: true,
        supplementFileName: file.originalname,
        supplementCharCount: siDoc.text.length,
        auditScore: result.audit.overallScore,
        auditGrade: result.audit.grade,
      });
    } catch (err) {
      console.error("[Supplement] Error:", err);
      return res.status(500).json({ error: err instanceof Error ? err.message : "SI 上传失败" });
    }
  });

  // ---------- 粘贴文本 ----------
  app.post("/api/text", express.json({ limit: "3mb" }), async (req: Request, res: Response) => {
    try {
      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }
      const cfg = parseLlmConfigFromHeaders(req.headers);
      if (!hasUsableLlm(cfg)) return noLlmResponse(res);

      const text = cleanExtractedText(typeof req.body?.text === "string" ? req.body.text : "");
      const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 300) : "";
      if (text.length < MIN_USEFUL_TEXT) {
        return res.status(400).json({ error: `文本太短（至少 ${MIN_USEFUL_TEXT} 字），请粘贴论文摘要+正文或全文` });
      }
      const fileName = title || "粘贴文本论文.txt";
      const { key, url } = await storagePut(
        `papers/${user.id}/${Date.now()}-pasted.txt`,
        Buffer.from(text, "utf8"),
        "text/plain"
      );
      const paperId = await createPaper({
        userId: user.id,
        fileKey: key,
        fileUrl: url,
        fileName,
        fileSize: Buffer.byteLength(text, "utf8"),
        status: "analyzing",
        extractedText: text,
        title: title || null,
      });
      startAnalysis(paperId, text, req, { sourceType: "text" });
      return res.status(200).json({ paperId, status: "analyzing", fileName });
    } catch (error) {
      console.error("[Text] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "创建失败" });
    }
  });

  // ---------- arXiv（PDF → HTML5 → 摘要三级降级） ----------
  app.post("/api/arxiv", express.json({ limit: "2mb" }), async (req: Request, res: Response) => {
    try {
      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }
      const cfg = parseLlmConfigFromHeaders(req.headers);
      if (!hasUsableLlm(cfg)) return noLlmResponse(res);

      const rawId = typeof req.body?.id === "string" ? req.body.id.trim() : "";
      const arxivId = parseArxivId(rawId);
      if (!arxivId) {
        return res.status(400).json({ error: "无法识别 arXiv ID，请填写如 2401.12345 或完整 arXiv 链接" });
      }

      const meta = await fetchArxivMeta(arxivId);
      if (!meta) return res.status(404).json({ error: `arXiv 未找到 ${arxivId}，请核对编号` });

      let text = `${meta.title}\n\nAuthors: ${meta.authors.join(", ")}\n\nAbstract:\n${meta.summary}`;
      let sourceNote = "arXiv 摘要页";
      let pageCount: number | null = null;

      try {
        const pdfRes = await fetch(`https://arxiv.org/pdf/${arxivId}`, {
          headers: { "User-Agent": "CompChem-Analyzer/2.0" },
          signal: AbortSignal.timeout(60_000),
        });
        if (pdfRes.ok) {
          const buf = Buffer.from(await pdfRes.arrayBuffer());
          if (buf.byteLength <= MAX_FILE_BYTES && buf.subarray(0, 4).toString() === "%PDF") {
            const doc = await extractTextWithMeta(buf, "application/pdf");
            if (!looksScannedOrEmpty(doc.text)) {
              text = doc.text;
              pageCount = doc.pageCount;
              sourceNote = "arXiv PDF 全文";
            }
          }
        }
      } catch (e) {
        console.warn(`[arXiv] PDF 拉取失败 ${arxivId}，尝试 HTML5:`, e);
      }

      if (sourceNote === "arXiv 摘要页") {
        try {
          const htmlRes = await fetch(`https://arxiv.org/html/${arxivId}`, {
            headers: { "User-Agent": "CompChem-Analyzer/2.0" },
            signal: AbortSignal.timeout(30_000),
          });
          if (htmlRes.ok) {
            const html = await htmlRes.text();
            const extracted = cleanExtractedText(stripHtmlTags(html));
            if (!looksScannedOrEmpty(extracted) && extracted.length > text.length * 1.5) {
              text = extracted;
              sourceNote = "arXiv HTML5 全文";
            }
          }
        } catch {
          // keep abstract fallback
        }
      }

      const fileName = `arXiv:${arxivId} ${meta.title}`.slice(0, 200);
      const { key, url } = await storagePut(
        `papers/${user.id}/${Date.now()}-arxiv-${arxivId.replace(/\//g, "_")}.txt`,
        Buffer.from(text, "utf8"),
        "text/plain"
      );
      const paperId = await createPaper({
        userId: user.id,
        fileKey: key,
        fileUrl: url,
        fileName,
        fileSize: Buffer.byteLength(text, "utf8"),
        status: "analyzing",
        title: meta.title,
        abstract: meta.summary,
        extractedText: text,
      });
      startAnalysis(paperId, text, req, {
        sourceType: "arxiv",
        authors: meta.authors,
        year: meta.year,
        arxivId,
        sourceUrl: `https://arxiv.org/abs/${arxivId}`,
        sourceNote,
        pageCount,
      });
      return res.status(200).json({ paperId, status: "analyzing", fileName, sourceNote });
    } catch (error) {
      console.error("[arXiv] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "arXiv 拉取失败" });
    }
  });

  // ---------- DOI（Crossref 元数据 + Europe PMC OA PDF/全文兜底） ----------
  app.post("/api/doi", express.json({ limit: "2mb" }), async (req: Request, res: Response) => {
    try {
      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }
      const cfg = parseLlmConfigFromHeaders(req.headers);
      if (!hasUsableLlm(cfg)) return noLlmResponse(res);

      const rawDoi = typeof req.body?.doi === "string" ? req.body.doi.trim() : "";
      const doi = parseDoi(rawDoi);
      if (!doi) {
        return res.status(400).json({ error: "无法识别 DOI，请填写如 10.1021/acs.jctc.3c00001 或 https://doi.org/..." });
      }

      const meta = await fetchCrossrefMeta(doi);
      if (!meta) return res.status(404).json({ error: `Crossref 未找到 DOI：${doi}` });

      let text = [
        `Title: ${meta.title}`,
        meta.authors.length ? `Authors: ${meta.authors.join(", ")}` : "",
        meta.journal ? `Journal: ${meta.journal} (${meta.year ?? ""})` : "",
        `DOI: ${doi}`,
        meta.abstract ? `\nAbstract:\n${meta.abstract}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      let sourceNote = meta.abstract ? "Crossref 摘要元数据" : "Crossref 元数据";
      let pageCount: number | null = null;

      // Try OpenAlex / Europe PMC for Open Access PDF
      const oaPdfUrl = await findOpenAccessPdfUrl(doi);
      if (oaPdfUrl) {
        try {
          const pdfRes = await fetch(oaPdfUrl, {
            headers: { "User-Agent": "CompChem-Analyzer/2.0" },
            signal: AbortSignal.timeout(45_000),
          });
          if (pdfRes.ok) {
            const buf = Buffer.from(await pdfRes.arrayBuffer());
            if (buf.byteLength <= MAX_FILE_BYTES && buf.subarray(0, 4).toString() === "%PDF") {
              const doc = await extractTextWithMeta(buf, "application/pdf");
              if (!looksScannedOrEmpty(doc.text)) {
                text = doc.text;
                pageCount = doc.pageCount;
                sourceNote = "开放获取 PDF 全文";
              }
            }
          }
        } catch {
          // keep metadata fallback
        }
      }

      if (text.length < MIN_USEFUL_TEXT) {
        return res.status(422).json({
          error: `DOI ${doi} 仅返回极短元数据且无开放获取 PDF，请直接下载期刊 PDF 上传或粘贴正文。`,
        });
      }

      const fileName = `DOI:${doi} ${meta.title}`.slice(0, 200);
      const { key, url } = await storagePut(
        `papers/${user.id}/${Date.now()}-doi-${sanitizeFileName(doi)}.txt`,
        Buffer.from(text, "utf8"),
        "text/plain"
      );
      const paperId = await createPaper({
        userId: user.id,
        fileKey: key,
        fileUrl: url,
        fileName,
        fileSize: Buffer.byteLength(text, "utf8"),
        status: "analyzing",
        title: meta.title,
        abstract: meta.abstract || null,
        extractedText: text,
      });
      startAnalysis(paperId, text, req, {
        sourceType: "doi",
        authors: meta.authors,
        year: meta.year,
        journal: meta.journal,
        doi,
        sourceUrl: `https://doi.org/${doi}`,
        sourceNote,
        pageCount,
      });
      return res.status(200).json({ paperId, status: "analyzing", fileName, sourceNote });
    } catch (error) {
      console.error("[DOI] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "DOI 拉取失败" });
    }
  });

  // ---------- 示例论文（免 LLM，完整 v2.0 体验） ----------
  app.post("/api/demo", express.json({ limit: "2mb" }), async (req: Request, res: Response) => {
    try {
      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }
      const { key, url } = await storagePut(
        `papers/${user.id}/${Date.now()}-demo.txt`,
        Buffer.from(DEMO_PAPER_TEXT, "utf8"),
        "text/plain"
      );
      const paperId = await createPaper({
        userId: user.id,
        fileKey: key,
        fileUrl: url,
        fileName: DEMO_FILE_NAME,
        fileSize: Buffer.byteLength(DEMO_PAPER_TEXT, "utf8"),
        status: "completed",
        title: DEMO_IDENTIFICATION.title,
        abstract: DEMO_IDENTIFICATION.abstract,
        keywords: JSON.stringify(DEMO_IDENTIFICATION.keywords),
        directions: JSON.stringify(DEMO_IDENTIFICATION.directions.map((d) => d.name)),
        extractedText: DEMO_PAPER_TEXT,
      });
      await createMultipleAnalyses(
        DEMO_ANALYSES.map((a, i) => ({
          paperId,
          direction: a.direction,
          directionCn: a.directionCn,
          summary: a.summary,
          content: a.content,
          status: "completed" as const,
          orderIndex: a.direction === "__overview__" ? -1 : i - 1,
        }))
      );
      await upsertAnalysisByDirection(paperId, META_DIRECTION, {
        directionCn: "元信息",
        summary: "demo · 内置完整演示",
        content: JSON.stringify(DEMO_META),
        status: "completed",
        orderIndex: -100,
      });
      await upsertAnalysisByDirection(paperId, PARAMS_DIRECTION, {
        directionCn: "计算参数矩阵",
        summary: `${DEMO_PARAMS.parameters.length} 项参数 · ${DEMO_PARAMS.quantitativeResults.length} 项结果`,
        content: JSON.stringify(DEMO_PARAMS),
        status: "completed",
        orderIndex: -99,
      });
      await upsertAnalysisByDirection(paperId, AUDIT_DIRECTION, {
        directionCn: "规范审计",
        summary: `综合评分 ${DEMO_AUDIT.overallScore}/100 (${DEMO_AUDIT.grade})`,
        content: JSON.stringify(DEMO_AUDIT),
        status: "completed",
        orderIndex: -98,
      });
      await upsertAnalysisByDirection(paperId, QA_DIRECTION, {
        directionCn: "追问记录",
        summary: "1 轮示范对话",
        content: JSON.stringify(DEMO_QA),
        status: "completed",
        orderIndex: -97,
      });
      return res.status(200).json({ paperId, status: "completed", fileName: DEMO_FILE_NAME, demo: true });
    } catch (error) {
      console.error("[Demo] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "示例创建失败" });
    }
  });
}

export function parseArxivId(raw: string): string | null {
  const m =
    raw.match(/arxiv\.org\/(?:abs|pdf|html)\/([0-9]{4}\.[0-9]{4,5})/i) ??
    raw.match(/(?:arXiv[:\s]*)?(\d{4}\.\d{4,5})(?:v\d+)?/i);
  if (m) return m[1];
  const old = raw.match(/\b([a-z-]+(?:\.[A-Z]{2})?\/\d{7})\b/i);
  return old ? old[1] : null;
}

async function fetchArxivMeta(
  arxivId: string
): Promise<{ title: string; summary: string; authors: string[]; year: number | null } | null> {
  const url = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "CompChem-Analyzer/2.0" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`arXiv API 返回 HTTP ${res.status}`);
  const xml = await res.text();
  const entry = /<entry>([\s\S]*?)<\/entry>/.exec(xml)?.[1] ?? xml;
  const pick = (tag: string): string => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(entry);
    return m ? decodeXml(m[1].replace(/\s+/g, " ").trim()) : "";
  };
  const title = pick("title");
  if (!title || /^Error$/i.test(title)) return null;
  const summary = pick("summary");
  const published = pick("published");
  const year = published ? Number(published.slice(0, 4)) || null : null;
  const authors = Array.from(entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)).map((m) =>
    decodeXml(m[1].trim())
  );
  return { title, summary, authors, year };
}

async function fetchCrossrefMeta(doi: string): Promise<{
  title: string;
  abstract: string;
  authors: string[];
  journal: string | null;
  year: number | null;
} | null> {
  const url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "CompChem-Analyzer/2.0 (mailto:research@example.org)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Crossref 返回 HTTP ${res.status}`);
  const data = (await res.json()) as {
    message?: {
      title?: string[];
      abstract?: string;
      author?: Array<{ given?: string; family?: string }>;
      "container-title"?: string[];
      issued?: { "date-parts"?: number[][] };
    };
  };
  const msg = data.message;
  if (!msg?.title?.[0]) return null;
  const abstract = msg.abstract ? cleanExtractedText(stripHtmlTags(msg.abstract)) : "";
  const authors = (msg.author ?? [])
    .map((a) => [a.given, a.family].filter(Boolean).join(" ").trim())
    .filter(Boolean);
  const year = msg.issued?.["date-parts"]?.[0]?.[0] ?? null;
  return {
    title: cleanExtractedText(msg.title[0]),
    abstract,
    authors,
    journal: msg["container-title"]?.[0] ?? null,
    year,
  };
}

async function findOpenAccessPdfUrl(doi: string): Promise<string | null> {
  try {
    const res = await fetch(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`, {
      headers: { "User-Agent": "CompChem-Analyzer/2.0" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      best_oa_location?: { pdf_url?: string | null };
      open_access?: { oa_url?: string | null };
    };
    const pdf = data.best_oa_location?.pdf_url;
    if (pdf && /^https?:\/\//i.test(pdf)) return pdf;
    const oa = data.open_access?.oa_url;
    if (oa && /\.pdf(?:$|\?)/i.test(oa)) return oa;
    return null;
  } catch {
    return null;
  }
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}
