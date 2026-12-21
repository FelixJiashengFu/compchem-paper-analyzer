/**
 * Enhanced paper text cleaner, section splitter, supplement merger,
 * section-aware excerpt builder, and Q&A retrieval engine.
 */

import type { PaperSection, QaCitation } from "../shared/compchemTypes";

export function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    // Normalize common PDF ligatures
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    // Repair line-break hyphenations typical of two-column journal PDFs: "func-\ntional" -> "functional"
    .replace(/([A-Za-z])-\n([a-z])/g, "$1$2")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const SUPPLEMENT_MARKER = "===== SUPPORTING INFORMATION (SI) =====";

export function mergeWithSupplement(mainText: string, siText: string, siFileName = "Supporting Information"): string {
  const cleanMain = cleanExtractedText(mainText);
  const cleanSi = cleanExtractedText(siText);
  if (!cleanSi) return cleanMain;
  // Avoid duplicating if re-attaching
  const markerIdx = cleanMain.indexOf(SUPPLEMENT_MARKER);
  const base = markerIdx !== -1 ? cleanMain.slice(0, markerIdx).trim() : cleanMain;
  return `${base}\n\n${SUPPLEMENT_MARKER}\n[SI File: ${siFileName}]\n\n${cleanSi}`;
}

export function formatPdfPages(pages: Array<{ text: string; num?: number }>): string {
  return pages
    .map((p, idx) => {
      const pageNum = p.num ?? idx + 1;
      const body = cleanExtractedText(p.text || "");
      return body ? `[Page ${pageNum}]\n${body}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
}

const SECTION_PATTERNS: Array<{ key: string; label: string; re: RegExp }> = [
  { key: "abstract", label: "Abstract 摘要", re: /(?:^|\n)\s*(?:\d+[.\s]*)?abstract\b/i },
  { key: "intro", label: "Introduction 引言", re: /(?:^|\n)\s*(?:\d+[.\s]*)?introduction\b/i },
  {
    key: "methods",
    label: "Computational Methods 计算方法",
    re: /(?:^|\n)\s*(?:\d+(?:\.\d+)*[.\s]*)?(computational (?:methods?|details?|methodology|approach|setup|protocol)|methods? and materials?|theoretical (?:methods?|calculations?|framework)|models? and methods?|simulation details?|methodology)\b/i,
  },
  {
    key: "results",
    label: "Results 结果与讨论",
    re: /(?:^|\n)\s*(?:\d+[.\s]*)?(results? and discussion|results?)\b/i,
  },
  {
    key: "discussion",
    label: "Discussion 讨论",
    re: /(?:^|\n)\s*(?:\d+[.\s]*)?discussion\b/i,
  },
  {
    key: "conclusion",
    label: "Conclusions 结论",
    re: /(?:^|\n)\s*(?:\d+[.\s]*)?(conclusions?|concluding remarks|summary and outlook|summary)\b/i,
  },
  {
    key: "availability",
    label: "Data & Code Availability 数据与代码",
    re: /(?:^|\n)\s*(data availability|code availability|data and code availability|associated content|supporting information)\b/i,
  },
];

const COMPCHEM_SIGNALS = [
  "dft", "density functional", "basis set", "functional", "pbesol", "b3lyp", "pbe", "hse06",
  "molecular dynamics", "md simulation", "force field", "gromacs", "lammps", "vasp", "orca",
  "gaussian", "cp2k", "quantum espresso", "quantum", "homo", "lumo", "band gap", "adsorption",
  "energy", "kcal", "ev", "hartree", "schrödinger", "schrodinger", "hamiltonian", "k-point",
  "cutoff", "monte carlo", "gcmc", "coupled cluster", "ccsd", "mp2", "scf", "orbital",
  "convergence", "dispersion", "d3(bj)", "bsse", "zpe", "thermostat", "ensemble", "npt", "nvt",
  "mace", "deepmd", "nequip", "machine learning potential", "solvation", "pcm", "smd",
];

interface Window {
  start: number;
  end: number;
  label: string;
  priority: number;
}

function referencesStart(text: string): number {
  const m = /\n\s*(references|bibliography|参考文献)\s*(?:\n|$)/i.exec(text.slice(2000));
  return m ? 2000 + m.index : text.length;
}

/** Detect structured paper sections with approximate character ranges. */
export function detectPaperSections(rawText: string): PaperSection[] {
  const text = cleanExtractedText(rawText);
  const endOfBody = referencesStart(text);
  const hits: Array<{ key: string; label: string; start: number }> = [];

  for (const pat of SECTION_PATTERNS) {
    const m = pat.re.exec(text.slice(0, endOfBody));
    if (m) {
      const idx = m.index;
      // Avoid duplicate match near the same spot for results vs discussion
      if (hits.some((h) => Math.abs(h.start - idx) < 120 && h.key === "results" && pat.key === "discussion")) {
        continue;
      }
      hits.push({ key: pat.key, label: pat.label, start: idx });
    }
  }

  const siIdx = text.indexOf(SUPPLEMENT_MARKER);
  if (siIdx !== -1) {
    hits.push({ key: "si", label: "Supporting Information 补充材料", start: siIdx });
  }

  hits.sort((a, b) => a.start - b.start);
  return hits.map((h, i) => {
    const nextStart = i + 1 < hits.length ? hits[i + 1].start : h.key === "si" ? text.length : endOfBody;
    const end = Math.max(h.start, nextStart);
    return {
      key: h.key,
      label: h.label,
      start: h.start,
      end,
      charCount: end - h.start,
    };
  });
}

function findSectionStarts(text: string): Array<{ key: string; label: string; index: number }> {
  const hits: Array<{ key: string; label: string; index: number }> = [];
  for (const { key, label, re } of SECTION_PATTERNS) {
    const m = re.exec(text);
    if (m) hits.push({ key, label, index: Math.max(0, m.index - 20) });
  }
  const siIdx = text.indexOf(SUPPLEMENT_MARKER);
  if (siIdx !== -1) {
    hits.push({ key: "si", label: "Supporting Information 补充材料", index: siIdx });
  }
  return hits.sort((a, b) => a.index - b.index);
}

function signalScore(chunk: string, focusTerms: string[]): number {
  const lower = chunk.toLowerCase();
  let score = 0;
  for (const s of COMPCHEM_SIGNALS) if (lower.includes(s)) score += 1;
  for (const t of focusTerms) {
    const cleaned = t.trim().toLowerCase();
    if (cleaned.length >= 2 && lower.includes(cleaned)) score += 4;
  }
  return score;
}

/**
 * Assemble a high-coverage excerpt inside `budget` characters.
 * Always prioritizes Title/Abstract, Computational Methods, Supporting Information,
 * Conclusions, Data/Code Availability, and keyword-density body windows.
 */
export function buildPaperExcerpt(
  rawText: string,
  budget = 24_000,
  focusTerms: string[] = []
): string {
  const text = cleanExtractedText(rawText);
  if (text.length <= budget) return text;

  const siIdx = text.indexOf(SUPPLEMENT_MARKER);
  const endOfMain = siIdx !== -1 ? Math.min(referencesStart(text.slice(0, siIdx)), siIdx) : referencesStart(text);
  const windows: Window[] = [];

  // 1) Opening (Title + Abstract)
  windows.push({ start: 0, end: Math.min(3_600, endOfMain), label: "开头/摘要", priority: 100 });

  // 2) Section anchors
  for (const sec of findSectionStarts(text)) {
    if (sec.index === 0) continue;
    if (sec.key === "si") {
      const siSliceLen = Math.min(Math.floor(budget * 0.28), 5_500);
      windows.push({
        start: sec.index,
        end: Math.min(sec.index + siSliceLen, text.length),
        label: sec.label,
        priority: 92,
      });
      continue;
    }
    const maxEnd = endOfMain;
    if (sec.index >= maxEnd) continue;
    const size =
      sec.key === "methods"
        ? Math.min(5_500, Math.floor(budget * 0.3))
        : sec.key === "availability"
          ? 1_600
          : Math.min(3_500, Math.floor(budget * 0.2));
    const priority =
      sec.key === "methods" ? 95 : sec.key === "conclusion" ? 84 : sec.key === "availability" ? 78 : 72;
    windows.push({
      start: sec.index,
      end: Math.min(sec.index + size, maxEnd),
      label: sec.label,
      priority,
    });
  }

  // 3) Tail before References (often holds core quantitative summary)
  if (endOfMain > 6_000) {
    windows.push({
      start: Math.max(0, endOfMain - 3_000),
      end: endOfMain,
      label: "结论尾段",
      priority: 82,
    });
  }

  // 4) Density-scored body chunks (including SI if present)
  const scanLimit = siIdx !== -1 ? text.length : endOfMain;
  const scored: Array<{ start: number; score: number }> = [];
  for (let i = 0; i + 500 < scanLimit; i += 1_200) {
    const chunk = text.slice(i, i + 1_200);
    scored.push({ start: i, score: signalScore(chunk, focusTerms) });
  }
  scored.sort((a, b) => b.score - a.score);
  for (const s of scored.slice(0, 6)) {
    if (s.score <= 0) continue;
    windows.push({
      start: s.start,
      end: Math.min(s.start + 1_200, scanLimit),
      label: s.start >= (siIdx === -1 ? Infinity : siIdx) ? "SI 高密度片段" : "正文高密度片段",
      priority: 45 + Math.min(s.score, 40),
    });
  }

  windows.sort((a, b) => b.priority - a.priority);
  const taken: Array<{ start: number; end: number; label: string }> = [];
  let used = 0;
  const overlapsTaken = (w: Window) =>
    taken.some((t) => Math.min(t.end, w.end) - Math.max(t.start, w.start) > (w.end - w.start) * 0.5);

  for (const w of windows) {
    const len = w.end - w.start;
    if (len <= 0 || used + len > budget || overlapsTaken(w)) continue;
    taken.push(w);
    used += len;
    if (used >= budget) break;
  }

  if (used < budget) {
    for (const w of windows) {
      const remaining = budget - used;
      if (remaining <= 600) break;
      if (w.priority < 70 || overlapsTaken(w)) continue;
      if (taken.some((t) => t.start === w.start && t.end === w.end)) continue;
      taken.push({ start: w.start, end: Math.min(w.end, w.start + remaining), label: w.label });
      used = budget;
      break;
    }
  }

  taken.sort((a, b) => a.start - b.start);
  const parts = taken.map((t) => `【摘录：${t.label}】\n${text.slice(t.start, t.end)}`);
  return parts.join("\n\n……\n\n").slice(0, budget + 600);
}

/**
 * Retrieve top-k relevant passages for Paper Q&A using TF-like lexical matching
 * (works for both English technical terms and Chinese keywords).
 */
export function retrieveRelevantPassages(
  rawText: string,
  question: string,
  opts: { topK?: number; chunkSize?: number; budget?: number } = {}
): QaCitation[] {
  const text = cleanExtractedText(rawText);
  if (!text) return [];
  const topK = opts.topK ?? 5;
  const chunkSize = opts.chunkSize ?? 1_200;
  const budget = opts.budget ?? 9_000;

  if (text.length <= budget) {
    return [{ label: "全文", snippet: text }];
  }

  // Extract English tokens (>=2 chars) and Chinese bigrams/trigrams
  const lowerQ = question.toLowerCase();
  const enTerms = lowerQ.match(/[a-z0-9][a-z0-9_+.-]{1,}/g) ?? [];
  const zhRuns = question.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  const zhGrams: string[] = [];
  for (const run of zhRuns) {
    for (let i = 0; i <= run.length - 2; i++) zhGrams.push(run.slice(i, i + 2));
  }
  const stopwords = new Set([
    "the", "and", "for", "with", "that", "this", "what", "how", "why", "are", "was", "were",
    "from", "into", "about", "paper", "study", "does", "can", "will", "would", "论文", "文中",
    "哪些", "什么", "如何", "是否", "为什么", "怎么", "帮我", "总结", "分析", "请", "一下",
  ]);
  const queryTerms = Array.from(new Set([...enTerms, ...zhGrams])).filter((t) => !stopwords.has(t));

  // Cross-lingual hint expansion for common Chinese compchem questions
  const expanded = new Set(queryTerms);
  if (/收敛|threshold|convergence/.test(lowerQ)) ["converg", "threshold", "1e-", "ev/a", "scf"].forEach((t) => expanded.add(t));
  if (/泛函|色散|functional|dispersion/.test(lowerQ)) ["functional", "pbe", "b3lyp", "hse", "d3", "dispersion", "vdw"].forEach((t) => expanded.add(t));
  if (/力场|force\s*field/.test(lowerQ)) ["force field", "uff", "opls", "amber", "charmm", "reaxff"].forEach((t) => expanded.add(t));
  if (/步长|系综|采样|timestep|ensemble/.test(lowerQ)) ["timestep", "fs", "ns", "nvt", "npt", "thermostat", "equilibration"].forEach((t) => expanded.add(t));
  if (/截断|k点|cutoff|k-point/.test(lowerQ)) ["cutoff", "ev", "ry", "k-point", "monkhorst", "gamma"].forEach((t) => expanded.add(t));
  if (/误差|局限|缺陷|solvent|defect|water/.test(lowerQ)) ["limitation", "defect", "water", "solvent", "error", "assumption", "bsse", "zpe"].forEach((t) => expanded.add(t));
  if (/数据|代码|复现|github|zenodo/.test(lowerQ)) ["github", "zenodo", "available", "code", "data", "supporting information", "repository"].forEach((t) => expanded.add(t));

  const termArr = Array.from(expanded);
  const step = Math.floor(chunkSize * 0.75);
  const chunks: Array<{ start: number; end: number; score: number; page?: string }> = [];

  for (let i = 0; i < text.length; i += step) {
    const end = Math.min(i + chunkSize, text.length);
    const slice = text.slice(i, end);
    const lower = slice.toLowerCase();
    let score = 0;
    for (const term of termArr) {
      if (lower.includes(term)) {
        score += term.length >= 4 ? 3 : 1.5;
      }
    }
    if (score === 0) continue;
    // Attribute to the nearest [Page N] marker preceding the FIRST query-term match inside this chunk
    let anchorPos = i;
    for (const term of termArr) {
      const rel = lower.indexOf(term);
      if (rel !== -1) {
        anchorPos = i + rel;
        break;
      }
    }
    const pageMatches = Array.from(text.slice(0, anchorPos + 1).matchAll(/\[Page\s+(\d+)\]/gi));
    const page = pageMatches.length > 0 ? `第 ${pageMatches[pageMatches.length - 1][1]} 页` : undefined;
    const isSi = i >= (text.indexOf(SUPPLEMENT_MARKER) === -1 ? Infinity : text.indexOf(SUPPLEMENT_MARKER));
    const label = isSi ? `SI${page ? ` · ${page}` : ""}` : page ?? `位置 ${Math.round((i / text.length) * 100)}%`;
    chunks.push({ start: i, end, score, page: label });
  }

  chunks.sort((a, b) => b.score - a.score);
  const picked: QaCitation[] = [];
  let used = 0;
  for (const c of chunks) {
    if (picked.length >= topK || used >= budget) break;
    // Avoid near-duplicate overlaps
    if (picked.some((p) => p.snippet.includes(text.slice(c.start + 100, c.start + 260)))) continue;
    const snippet = text.slice(c.start, c.end).trim();
    picked.push({ label: c.page ?? "原文片段", snippet });
    used += snippet.length;
  }

  if (picked.length === 0) {
    return [{ label: "摘要/开头", snippet: text.slice(0, Math.min(2_400, text.length)) }];
  }
  return picked;
}

export function countWords(text: string): number {
  const cleaned = cleanExtractedText(text);
  if (!cleaned) return 0;
  const enWords = (cleaned.match(/[A-Za-z0-9_.-]+/g) ?? []).length;
  const zhChars = (cleaned.match(/[\u4e00-\u9fff]/g) ?? []).length;
  return enWords + zhChars;
}

/** 扫描版/图片 PDF 提取文本极短检测。 */
export function looksScannedOrEmpty(text: string): boolean {
  const cleaned = cleanExtractedText(text);
  return cleaned.length < 200 || countWords(cleaned) < 40;
}

/** Parse DOI string or doi.org URL cleanly. */
export function parseDoi(raw: string): string | null {
  const trimmed = raw.trim();
  const m = /(10\.\d{4,9}\/[^\s"<>]+?)(?:[.,;)\]]+)?$/i.exec(
    trimmed.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "")
  );
  if (!m) return null;
  return m[1].replace(/[.,;)\]]+$/, "");
}
