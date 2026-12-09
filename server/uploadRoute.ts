import express, { Router, Request, Response } from "express";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import { storagePut } from "./storage";
import { createMultipleAnalyses, createPaper, updatePaper } from "./db";
import { runFullAnalysis } from "./paperAnalysis";
import { parseLlmConfigFromHeaders } from "./llmProvider";
import { cleanExtractedText, looksScannedOrEmpty } from "./paperText";
import { DEMO_ANALYSES, DEMO_FILE_NAME, DEMO_IDENTIFICATION, DEMO_PAPER_TEXT } from "./demoPaper";
import { sdk } from "./_core/sdk";

/**
 * 四种创建论文的入口，共用一条后半链路：
 *   POST /api/upload  文件上传（PDF / DOCX，魔数校验，拒绝扫描件空文本）
 *   POST /api/text    直接粘贴论文文本/Markdown
 *   POST /api/arxiv   arXiv ID 或链接 → 拉元数据 + PDF 全文提取
 *   POST /api/demo    示例论文（免 Key、免 LLM，直接生成完整演示报告）
 * LLM 配置统一从请求头解析（见 llmProvider.parseLlmConfigFromHeaders）。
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
    // .doc（旧二进制格式）mammoth 不支持，明确拒绝并提示转换，别让用户收到天书报错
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

async function extractText(buffer: Buffer, mimetype: string, fileName = ""): Promise<string> {
  const isPdf =
    mimetype === "application/pdf" || /\.pdf$/i.test(fileName) || buffer.subarray(0, 4).toString() === "%PDF";
  if (isPdf) {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const textResult = await parser.getText();
      return textResult.text;
    } finally {
      await parser.destroy();
    }
  }
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

/** 魔数校验：防改_mimetype 冒充。PDF 看 %PDF，DOCX 看 ZIP 头 PK。 */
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

async function startAnalysis(paperId: number, text: string, req: Request): Promise<void> {
  const cfg = parseLlmConfigFromHeaders(req.headers);
  runFullAnalysis(paperId, text, cfg).catch((err) => {
    console.error(`[Upload] 后台分析失败 paper=${paperId}:`, err);
  });
}

async function createPaperFromText(opts: {
  userId: number;
  fileName: string;
  fileKey: string;
  fileUrl: string;
  text: string;
  fileSize?: number;
}): Promise<number> {
  const paperId = await createPaper({
    userId: opts.userId,
    fileKey: opts.fileKey,
    fileUrl: opts.fileUrl,
    fileName: opts.fileName,
    fileSize: opts.fileSize ?? Buffer.byteLength(opts.text, "utf8"),
    status: "analyzing",
    extractedText: opts.text,
  });
  return paperId;
}

function tooShortMessage(): string {
  return "提取到的文字太少，可能是扫描版/图片型 PDF（无文字层）。请改传文字版 PDF、DOCX，或用「粘贴文本」入口。";
}

export function registerUploadRoutes(app: Router): void {
  // ---------- 文件上传 ----------
  app.post("/api/upload", upload.single("file"), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) return res.status(400).json({ error: "No file uploaded" });

      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }

      try {
        assertMagicBytes(file.buffer, file.originalname);
      } catch (e) {
        return res.status(400).json({ error: e instanceof Error ? e.message : "文件校验失败" });
      }

      const fileKey = `papers/${user.id}/${Date.now()}-${file.originalname}`;
      const { key, url } = await storagePut(fileKey, file.buffer, file.mimetype);

      const paperId = await createPaper({
        userId: user.id,
        fileKey: key,
        fileUrl: url,
        fileName: file.originalname,
        fileSize: file.size,
        status: "extracting",
      });

      let extractedText: string;
      try {
        extractedText = cleanExtractedText(await extractText(file.buffer, file.mimetype, file.originalname));
      } catch (extractError) {
        await updatePaper(paperId, {
          status: "failed",
          errorMessage: `文本提取失败：${extractError instanceof Error ? extractError.message : "未知错误"}`,
        });
        return res.status(200).json({ paperId, status: "failed", error: "文本提取失败，请确认文件可正常打开" });
      }

      if (looksScannedOrEmpty(extractedText)) {
        await updatePaper(paperId, { status: "failed", errorMessage: tooShortMessage(), extractedText });
        return res.status(200).json({ paperId, status: "failed", error: tooShortMessage() });
      }

      await updatePaper(paperId, { extractedText, status: "analyzing" });
      void startAnalysis(paperId, extractedText, req);
      return res.status(200).json({ paperId, status: "analyzing", fileName: file.originalname });
    } catch (error) {
      console.error("[Upload] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "Upload failed" });
    }
  });

  // ---------- 粘贴文本 ----------
  app.post("/api/text", express.json({ limit: "2mb" }), async (req: Request, res: Response) => {
    try {
      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }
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
      const paperId = await createPaperFromText({ userId: user.id, fileName, fileKey: key, fileUrl: url, text });
      if (title) await updatePaper(paperId, { title });
      void startAnalysis(paperId, text, req);
      return res.status(200).json({ paperId, status: "analyzing", fileName });
    } catch (error) {
      console.error("[Text] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "创建失败" });
    }
  });

  // ---------- arXiv ----------
  app.post("/api/arxiv", express.json({ limit: "2mb" }), async (req: Request, res: Response) => {
    try {
      let user;
      try {
        user = await sdk.authenticateRequest(req);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }
      const rawId = typeof req.body?.id === "string" ? req.body.id.trim() : "";
      const arxivId = parseArxivId(rawId);
      if (!arxivId) {
        return res.status(400).json({ error: "无法识别 arXiv ID，请填写如 2401.12345 或完整 arXiv 链接" });
      }

      const meta = await fetchArxivMeta(arxivId);
      if (!meta) return res.status(404).json({ error: `arXiv 未找到 ${arxivId}，请核对编号` });

      // 优先拉 PDF 全文；失败则用标题+摘要+作者做文本（仍可识别方向并给出基础解析）
      let text = `${meta.title}\n\nAuthors: ${meta.authors.join(", ")}\n\nAbstract:\n${meta.summary}`;
      let sourceNote = "arXiv 摘要页";
      try {
        const pdfRes = await fetch(`https://arxiv.org/pdf/${arxivId}`, {
          signal: AbortSignal.timeout(60_000),
        });
        if (pdfRes.ok) {
          const buf = Buffer.from(await pdfRes.arrayBuffer());
          if (buf.byteLength <= MAX_FILE_BYTES && buf.subarray(0, 4).toString() === "%PDF") {
            const extracted = cleanExtractedText(await extractText(buf, "application/pdf"));
            if (!looksScannedOrEmpty(extracted)) {
              text = extracted;
              sourceNote = "arXiv PDF 全文";
            }
          }
        }
      } catch (e) {
        console.warn(`[arXiv] PDF 拉取失败 ${arxivId}，降级摘要文本:`, e);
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
        status: "extracting",
        title: meta.title,
        abstract: meta.summary,
        extractedText: text,
      });
      await updatePaper(paperId, { status: "analyzing" });
      void startAnalysis(paperId, text, req);
      return res.status(200).json({ paperId, status: "analyzing", fileName, sourceNote });
    } catch (error) {
      console.error("[arXiv] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "arXiv 拉取失败" });
    }
  });

  // ---------- 示例论文（免 LLM） ----------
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
      return res.status(200).json({ paperId, status: "completed", fileName: DEMO_FILE_NAME, demo: true });
    } catch (error) {
      console.error("[Demo] Error:", error);
      return res.status(500).json({ error: error instanceof Error ? error.message : "示例创建失败" });
    }
  });
}

export function parseArxivId(raw: string): string | null {
  const m = raw.match(/(?:arXiv[:\s]*)?(\d{4}\.\d{4,5})(?:v\d+)?/i) ?? raw.match(/arxiv\.org\/(?:abs|pdf)\/([0-9]{4}\.[0-9]{4,5})/i);
  if (m) return m[1];
  const old = raw.match(/\b([a-z-]+(?:\.[A-Z]{2})?\/\d{7})\b/i);
  return old ? old[1] : null;
}

async function fetchArxivMeta(
  arxivId: string
): Promise<{ title: string; summary: string; authors: string[] } | null> {
  const url = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`arXiv API 返回 HTTP ${res.status}`);
  const xml = await res.text();
  const pick = (tag: string): string => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
    return m ? decodeXml(m[1].replace(/\s+/g, " ").trim()) : "";
  };
  const title = pick("title");
  if (!title || /Error/i.test(title)) return null;
  const summary = pick("summary");
  const authors = Array.from(xml.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)).map((m) =>
    decodeXml(m[1].trim())
  );
  return { title, summary, authors };
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

