/**
 * Zero-dependency browser/offline document text-layer extractor:
 *   - Plain text & computational artifacts (UTF-8 / Latin-1 fallback)
 *   - .docx (ZIP Central Directory + DecompressionStream("deflate-raw") + XML text)
 *   - .pdf (PDF stream parser + DecompressionStream("deflate") + ToUnicode CMap + BT/ET text)
 *
 * CSP-safe and works inside single-file offline HTML bundles without external CDNs.
 */

export interface FileLike {
  name: string;
  size?: number;
  arrayBuffer(): Promise<ArrayBuffer>;
  text?(): Promise<string>;
}

export interface LocalDocumentResult {
  text: string;
  kind: "pdf" | "docx" | "text" | "artifact";
  warnings: string[];
}

const MAX_BYTES = 24 * 1024 * 1024;
const MAX_XML_BYTES = 8 * 1024 * 1024;

export function detectLocalFileKind(filename: string): "pdf" | "docx" | "text" | "artifact" {
  const lower = filename.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".txt") || lower.endsWith(".md")) return "text";
  return "artifact";
}

function u16le(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function u32le(buf: Uint8Array, offset: number): number {
  return (buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16) | (buf[offset + 3] << 24)) >>> 0;
}

async function inflateBytes(compressed: Uint8Array, format: "deflate" | "deflate-raw"): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("当前浏览器环境不支持 DecompressionStream 解压");
  }
  const stream = new Blob([compressed as unknown as BlobPart]).stream().pipeThrough(
    new DecompressionStream(format)
  );
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

function extractWordXmlText(xmlText: string): string {
  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(xmlText, "text/xml");
      if (!doc.querySelector("parsererror")) {
        const chunks: string[] = [];
        const walk = (node: Node) => {
          if (node.nodeType === 1) {
            const el = node as Element;
            const local = el.localName || el.nodeName.split(":").pop() || "";
            if (local === "t") {
              chunks.push(el.textContent ?? "");
              return;
            }
            if (local === "br" || local === "cr") {
              chunks.push("\n");
              return;
            }
            if (local === "tab") {
              chunks.push("\t");
              return;
            }
            for (let i = 0; i < el.childNodes.length; i++) walk(el.childNodes[i]);
            if (local === "tc") {
              if (chunks.length && (chunks[chunks.length - 1] === "\n" || chunks[chunks.length - 1] === "\t")) {
                chunks.pop();
              }
              chunks.push("\t");
            } else if (local === "p" || local === "tr") {
              if (chunks.length && (chunks[chunks.length - 1] === "\n" || chunks[chunks.length - 1] === "\t")) {
                chunks.pop();
              }
              chunks.push("\n");
            }
          }
        };
        if (doc.documentElement) walk(doc.documentElement);
        return chunks.join("").replace(/\n{3,}/g, "\n\n").trim();
      }
    } catch {
      /* fallback below */
    }
  }
  // Fallback token scanner (also used in headless Node Vitest environment)
  const out: string[] = [];
  const tokenRe = /<(\/?)(?:w:)?(t|p|tr|tc|br|cr|tab)\b[^>]*>|([^<]+)/g;
  let inT = false;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(xmlText)) !== null) {
    if (m[3] !== undefined) {
      if (inT) out.push(decodeXmlEntities(m[3]));
      continue;
    }
    const closing = m[1] === "/";
    const tag = m[2];
    if (tag === "t") inT = !closing;
    else if (!closing && (tag === "br" || tag === "cr")) out.push("\n");
    else if (!closing && tag === "tab") out.push("\t");
    else if (closing && tag === "tc") {
      if (out.length && (out[out.length - 1] === "\n" || out[out.length - 1] === "\t")) out.pop();
      out.push("\t");
    } else if (closing && (tag === "p" || tag === "tr")) {
      if (out.length && (out[out.length - 1] === "\n" || out[out.length - 1] === "\t")) out.pop();
      out.push("\n");
    }
  }
  return out.join("").replace(/\n{3,}/g, "\n\n").trim();
}

export async function extractDocxTextFromBytes(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > MAX_BYTES) throw new Error("DOCX 文件超过 24 MiB 限制。");
  // Locate End of Central Directory (PK\x05\x06)
  const minOff = Math.max(0, bytes.length - 65_557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= minOff; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("无效的 DOCX / ZIP 结构。");

  const totalEntries = u16le(bytes, eocd + 10);
  const cdOffset = u32le(bytes, eocd + 16);
  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries && pos + 46 <= bytes.length; idx++) {
    if (u32le(bytes, pos) !== 0x02014b50) break;
    const method = u16le(bytes, pos + 10);
    const compSize = u32le(bytes, pos + 20);
    const uncompSize = u32le(bytes, pos + 24);
    const nameLen = u16le(bytes, pos + 28);
    const extraLen = u16le(bytes, pos + 30);
    const commentLen = u16le(bytes, pos + 32);
    const localOffset = u32le(bytes, pos + 42);
    const name = new TextDecoder("utf-8").decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name !== "word/document.xml") continue;
    if (uncompSize > MAX_XML_BYTES) throw new Error("DOCX 正文 XML 超过 8 MiB 限制。");
    if (u32le(bytes, localOffset) !== 0x04034b50) throw new Error("DOCX 本地文件头损坏。");
    const lNameLen = u16le(bytes, localOffset + 26);
    const lExtraLen = u16le(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const payload = bytes.subarray(dataStart, dataStart + compSize);
    let xmlBytes: Uint8Array;
    if (method === 0) xmlBytes = payload;
    else if (method === 8) xmlBytes = await inflateBytes(payload, "deflate-raw");
    else throw new Error("不支持的 DOCX 压缩方式。");
    if (xmlBytes.byteLength > MAX_XML_BYTES) throw new Error("DOCX 解压后超过 8 MiB 限制。");
    const xmlText = new TextDecoder("utf-8").decode(xmlBytes);
    const text = extractWordXmlText(xmlText);
    if (!text) throw new Error("DOCX 中未提取到文本内容。");
    return text;
  }
  throw new Error("DOCX 中缺少 word/document.xml。");
}

function bytesToLatin1(bytes: Uint8Array): string {
  const CHUNK = 32768;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode(...Array.from(bytes.subarray(i, Math.min(bytes.length, i + CHUNK)))));
  }
  return parts.join("");
}

function decodeHexToCodePoints(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length % 4 === 0 && clean.length >= 4) {
    let out = "";
    for (let i = 0; i < clean.length; i += 4) {
      out += String.fromCodePoint(parseInt(clean.slice(i, i + 4), 16));
    }
    return out;
  }
  let out = "";
  for (let i = 0; i < clean.length; i += 2) {
    out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  }
  return out;
}

type CMap = Map<number, string>;

function parseCMap(cmapText: string): CMap {
  const map: CMap = new Map();
  for (const blk of Array.from(cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))) {
    for (const row of Array.from(blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g))) {
      map.set(parseInt(row[1], 16), decodeHexToCodePoints(row[2]));
    }
  }
  for (const blk of Array.from(cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))) {
    for (const line of blk[1].split(/\r?\n/)) {
      const mArr = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]+)\]/.exec(line);
      if (mArr) {
        const start = parseInt(mArr[1], 16);
        const items = Array.from(mArr[3].matchAll(/<([0-9a-fA-F]+)>/g), (x) => decodeHexToCodePoints(x[1]));
        items.forEach((val, idx) => map.set(start + idx, val));
        continue;
      }
      const mRng = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/.exec(line);
      if (mRng) {
        const start = parseInt(mRng[1], 16);
        const end = parseInt(mRng[2], 16);
        const dst0 = parseInt(mRng[3], 16);
        for (let c = start; c <= end && c - start <= 512; c++) {
          map.set(c, String.fromCodePoint(dst0 + (c - start)));
        }
      }
    }
  }
  return map;
}

function unescapePdfLiteral(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "\\" || next === "(" || next === ")") out += next;
    else if (next >= "0" && next <= "7") {
      const oct = raw.slice(i, i + 3).match(/^[0-7]{1,3}/)![0];
      out += String.fromCharCode(parseInt(oct, 8));
      i += oct.length - 1;
    } else if (next === "\n" || next === "\r") {
      if (next === "\r" && raw[i + 1] === "\n") i++;
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfString(token: string, cmap?: CMap): string {
  if (token.startsWith("(")) {
    const raw = unescapePdfLiteral(token.slice(1, -1));
    if (!cmap || !cmap.size) return raw;
    let mapped = "";
    for (let i = 0; i < raw.length; i++) {
      const code = raw.charCodeAt(i);
      mapped += cmap.get(code) ?? raw[i];
    }
    return mapped;
  }
  const hex = token.slice(1, -1).replace(/\s+/g, "");
  if (cmap && cmap.size) {
    const step = hex.length % 4 === 0 && Array.from(cmap.keys()).some((k) => k > 255) ? 4 : 2;
    let out = "";
    for (let i = 0; i < hex.length; i += step) {
      const code = parseInt(hex.slice(i, i + step), 16);
      out += cmap.get(code) ?? String.fromCharCode(code);
    }
    return out;
  }
  return decodeHexToCodePoints(hex);
}

function extractTextOperators(stream: string, fontCmaps: Map<string, CMap>): string {
  const pieces: string[] = [];
  let activeFont = "";
  for (const block of Array.from(stream.matchAll(/BT\b([\s\S]*?)ET\b/g))) {
    const body = block[1];
    // Scan tokens sequentially inside BT..ET
    let i = 0;
    const args: Array<{ kind: "lit" | "hex" | "arr" | "word"; raw: string }> = [];
    while (i < body.length) {
      const c = body[i];
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      if (c === "(") {
        let depth = 1;
        const start = i++;
        while (i < body.length && depth > 0) {
          if (body[i] === "\\") i += 2;
          else {
            if (body[i] === "(") depth++;
            else if (body[i] === ")") depth--;
            i++;
          }
        }
        args.push({ kind: "lit", raw: body.slice(start, i) });
        continue;
      }
      if (c === "<" && body[i + 1] !== "<") {
        const end = body.indexOf(">", i + 1);
        if (end < 0) break;
        args.push({ kind: "hex", raw: body.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
      if (c === "[") {
        let depth = 1;
        const start = i++;
        while (i < body.length && depth > 0) {
          if (body[i] === "(") {
            let pDepth = 1;
            i++;
            while (i < body.length && pDepth > 0) {
              if (body[i] === "\\") i += 2;
              else {
                if (body[i] === "(") pDepth++;
                else if (body[i] === ")") pDepth--;
                i++;
              }
            }
            continue;
          }
          if (body[i] === "[") depth++;
          else if (body[i] === "]") depth--;
          i++;
        }
        args.push({ kind: "arr", raw: body.slice(start, i) });
        continue;
      }
      const m = /^([^\s()<>[\]{}/%]+|\/[^\s()<>[\]{}/%]+)/.exec(body.slice(i));
      if (!m) {
        i++;
        continue;
      }
      const tok = m[1];
      i += tok.length;
      if (tok === "Tf" && args.length >= 2) {
        const fontTok = args[args.length - 2]?.raw ?? "";
        if (fontTok.startsWith("/")) activeFont = fontTok.slice(1);
        args.length = 0;
      } else if (tok === "Tj" || tok === "'" || tok === '"') {
        if (tok !== "Tj") pieces.push("\n");
        const strArg = args[args.length - 1];
        if (strArg && (strArg.kind === "lit" || strArg.kind === "hex")) {
          pieces.push(decodePdfString(strArg.raw, fontCmaps.get(activeFont)));
        }
        args.length = 0;
      } else if (tok === "TJ") {
        const arrArg = args[args.length - 1];
        if (arrArg?.kind === "arr") {
          const cmap = fontCmaps.get(activeFont);
          const inner = arrArg.raw.slice(1, -1);
          let j = 0;
          while (j < inner.length) {
            if (inner[j] === "(") {
              let depth = 1;
              const start = j++;
              while (j < inner.length && depth > 0) {
                if (inner[j] === "\\") j += 2;
                else {
                  if (inner[j] === "(") depth++;
                  else if (inner[j] === ")") depth--;
                  j++;
                }
              }
              pieces.push(decodePdfString(inner.slice(start, j), cmap));
            } else if (inner[j] === "<") {
              const end = inner.indexOf(">", j + 1);
              if (end < 0) break;
              pieces.push(decodePdfString(inner.slice(j, end + 1), cmap));
              j = end + 1;
            } else {
              const numM = /^([+-]?\d+(?:\.\d+)?)/.exec(inner.slice(j));
              if (numM) {
                if (Number(numM[1]) < -180) pieces.push(" ");
                j += numM[1].length;
              } else {
                j++;
              }
            }
          }
        }
        args.length = 0;
      } else if (tok === "T*" || tok === "TD" || tok === "Td") {
        const dy = tok === "T*" ? -1 : Number(args[args.length - 1]?.raw ?? "0");
        if (tok === "T*" || Math.abs(dy) >= 2) pieces.push("\n");
        else if (pieces.length && !/\s$/.test(pieces[pieces.length - 1])) pieces.push(" ");
        args.length = 0;
      } else if (tok === "Tm") {
        if (pieces.length && !/\n$/.test(pieces[pieces.length - 1])) pieces.push("\n");
        args.length = 0;
      } else {
        args.push({ kind: "word", raw: tok });
      }
    }
    pieces.push("\n");
  }
  return pieces
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractPdfTextFromBytes(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > MAX_BYTES) throw new Error("PDF 文件超过 24 MiB 限制。");
  const latin = bytesToLatin1(bytes);
  if (!latin.startsWith("%PDF-")) throw new Error("无效的 PDF 文件头。");
  if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(latin)) {
    throw new Error("加密 PDF 暂不支持离线直接解析，请先导出无密码 PDF 或改用文本粘贴。");
  }

  interface PdfObj {
    id: string;
    dict: string;
    rawStream?: Uint8Array;
  }
  const objects = new Map<string, PdfObj>();
  const objRe = /(\d+)\s+(\d+)\s+obj\b/g;
  let om: RegExpExecArray | null;
  while ((om = objRe.exec(latin)) !== null) {
    const id = `${om[1]} ${om[2]}`;
    const bodyStart = om.index + om[0].length;
    const endObj = latin.indexOf("endobj", bodyStart);
    if (endObj < 0) continue;
    const slice = latin.slice(bodyStart, endObj);
    const streamIdx = slice.search(/stream\r?\n/);
    if (streamIdx >= 0) {
      const dict = slice.slice(0, streamIdx).trim();
      const sOff = bodyStart + streamIdx + (slice.slice(streamIdx, streamIdx + 8).startsWith("stream\r\n") ? 8 : 7);
      const endStreamRel = slice.lastIndexOf("endstream");
      const sEnd = endStreamRel > streamIdx ? bodyStart + endStreamRel : endObj;
      let rawEnd = sEnd;
      if (rawEnd > sOff && bytes[rawEnd - 1] === 0x0a) rawEnd--;
      if (rawEnd > sOff && bytes[rawEnd - 1] === 0x0d) rawEnd--;
      objects.set(id, { id, dict, rawStream: bytes.subarray(sOff, Math.max(sOff, rawEnd)) });
    } else {
      objects.set(id, { id, dict: slice.trim() });
    }
  }

  const decodeStream = async (obj?: PdfObj): Promise<string> => {
    if (!obj?.rawStream) return "";
    if (/\/FlateDecode\b/.test(obj.dict)) {
      try {
        return bytesToLatin1(await inflateBytes(obj.rawStream, "deflate"));
      } catch {
        try {
          return bytesToLatin1(await inflateBytes(obj.rawStream, "deflate-raw"));
        } catch {
          return "";
        }
      }
    }
    return bytesToLatin1(obj.rawStream);
  };

  // Resolve ToUnicode CMaps per font object
  const cmapsByFontObj = new Map<string, CMap>();
  for (const [id, obj] of Array.from(objects.entries())) {
    const tu = /\/ToUnicode\s+(\d+)\s+(\d+)\s+R/.exec(obj.dict);
    if (!tu) continue;
    const cmapStream = await decodeStream(objects.get(`${tu[1]} ${tu[2]}`));
    if (cmapStream) cmapsByFontObj.set(id, parseCMap(cmapStream));
  }

  // Gather Page objects in order
  const pages: PdfObj[] = [];
  for (const obj of Array.from(objects.values())) {
    if (/\/Type\s*\/Page\b(?!s)/.test(obj.dict)) pages.push(obj);
  }

  const pageTexts: string[] = [];
  for (let p = 0; p < pages.length; p++) {
    const page = pages[p];
    const fontCmaps = new Map<string, CMap>();
    const fontRefs = Array.from(page.dict.matchAll(/\/([A-Za-z0-9_.-]+)\s+(\d+)\s+(\d+)\s+R/g));
    for (const fm of fontRefs) {
      const cmap = cmapsByFontObj.get(`${fm[2]} ${fm[3]}`);
      if (cmap) fontCmaps.set(fm[1], cmap);
    }

    const contentIds: string[] = [];
    const arrM = /\/Contents\s*\[([^\]]+)\]/.exec(page.dict);
    if (arrM) {
      for (const r of Array.from(arrM[1].matchAll(/(\d+)\s+(\d+)\s+R/g))) {
        contentIds.push(`${r[1]} ${r[2]}`);
      }
    } else {
      const singleM = /\/Contents\s+(\d+)\s+(\d+)\s+R/.exec(page.dict);
      if (singleM) contentIds.push(`${singleM[1]} ${singleM[2]}`);
    }

    const streams = await Promise.all(contentIds.map((cid) => decodeStream(objects.get(cid))));
    const body = extractTextOperators(streams.join("\n"), fontCmaps);
    if (body) pageTexts.push(`[Page ${p + 1}]\n${body}`);
  }

  const joined = pageTexts.join("\n\n").trim();
  if (!joined) {
    throw new Error("未在 PDF 中检测到可提取的离线文本层（可能是扫描件或特殊压缩字体，可改用正文粘贴或服务端模式）。");
  }
  return joined;
}

export async function extractLocalDocument(file: FileLike): Promise<LocalDocumentResult> {
  const kind = detectLocalFileKind(file.name);
  const warnings: string[] = [];
  if (file.size !== undefined && file.size > MAX_BYTES) {
    throw new Error(`${file.name} 超过 24 MiB 限制。`);
  }
  if (kind === "text" || kind === "artifact") {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("latin1").decode(bytes);
      warnings.push(`${file.name} 非 UTF-8 编码，已自动按 Latin-1 读取。`);
    }
    if (text.includes("\x00")) throw new Error(`${file.name} 包含二进制空字节，无法作为文本读取。`);
    return { text: text.replace(/\r\n?/g, "\n").trim(), kind, warnings };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (kind === "docx") {
    return { text: await extractDocxTextFromBytes(bytes), kind, warnings };
  }
  return { text: await extractPdfTextFromBytes(bytes), kind, warnings };
}
