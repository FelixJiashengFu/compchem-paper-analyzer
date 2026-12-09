/**
 * 论文文本清洗与“章节感知”摘录。
 *
 * 原版做法是 paperText.slice(0, 12000)：长论文的方法、结果、结论经常在
 * 后半部分，直接截断等于让 AI 对着前言瞎分析。这里改为多窗口摘录：
 *   开头（标题/摘要）+ 计算方法章节附近 + 结果/讨论附近 + 结论附近（参考文献前）
 *   + 按计算化学关键词密度打分的正文窗口（可按目标方向加权）。
 * 在固定 token 预算内拼成一份“浓缩但覆盖全篇”的输入。
 */

export function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const SECTION_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: "Abstract 摘要", re: /\babstract\b/i },
  { label: "Introduction 引言", re: /\bintroduction\b/i },
  {
    label: "Computational Methods 计算方法",
    re: /\b(computational (methods|details|methodology)|methodology|theoretical (methods|calculations)|density functional|models? and methods?)\b/i,
  },
  { label: "Results 结果", re: /\b(results and discussion|results|discussion)\b/i },
  { label: "Conclusions 结论", re: /\b(conclusions?|concluding remarks|summary and outlook)\b/i },
];

const COMPCHEM_SIGNALS = [
  "dft", "density functional", "basis set", "functional", "pbesol", "b3lyp", "pbe",
  "molecular dynamics", "md simulation", "force field", "gromacs", "lammps", "vasp",
  "gaussian", "quantum", "homo", "lumo", "band gap", "adsorption", "energy",
  "kcal", "ev", "hartree", "eV", "schrödinger", "schrodinger", "hamiltonian",
  "monte carlo", "coupled cluster", "mp2", "scf", "orbital",
];

interface Window {
  start: number;
  end: number;
  label: string;
  priority: number;
}

function findSectionStarts(text: string): Array<{ label: string; index: number }> {
  const hits: Array<{ label: string; index: number }> = [];
  for (const { label, re } of SECTION_PATTERNS) {
    const m = re.exec(text);
    if (m) hits.push({ label, index: Math.max(0, m.index - 40) });
  }
  return hits.sort((a, b) => a.index - b.index);
}

function referencesStart(text: string): number {
  const m = /\n\s*(references|bibliography|参考文献)\s*\n/i.exec(text.slice(2000));
  return m ? 2000 + m.index : text.length;
}

function signalScore(chunk: string, focusTerms: string[]): number {
  const lower = chunk.toLowerCase();
  let score = 0;
  for (const s of COMPCHEM_SIGNALS) if (lower.includes(s.toLowerCase())) score += 1;
  for (const t of focusTerms) {
    if (t && lower.includes(t.toLowerCase())) score += 3;
  }
  return score;
}

/**
 * 在预算内组装摘录。短文本原样返回；长文本多窗口拼接，
 * 窗口之间以标记分隔，整体长度不超过 budget（结尾标记除外）。
 */
export function buildPaperExcerpt(
  rawText: string,
  budget = 18_000,
  focusTerms: string[] = []
): string {
  const text = cleanExtractedText(rawText);
  if (text.length <= budget) return text;

  const endOfBody = referencesStart(text);
  const windows: Window[] = [];

  // 1) 开头（标题 + 摘要通常在此）
  windows.push({ start: 0, end: Math.min(3_500, endOfBody), label: "开头/摘要", priority: 100 });

  // 2) 章节窗口：方法/结果/结论各取其后最多 ~3500 字
  for (const sec of findSectionStarts(text)) {
    if (sec.index === 0) continue;
    const size = sec.label.startsWith("Computational") ? 4_000 : 3_000;
    windows.push({
      start: sec.index,
      end: Math.min(sec.index + size, endOfBody),
      label: sec.label,
      priority: sec.label.startsWith("Computational") ? 90 : 70,
    });
  }

  // 3) 结论尾巴：参考文献前 3000 字（常含核心结论数值）
  if (endOfBody > 6_000) {
    windows.push({ start: Math.max(0, endOfBody - 3_000), end: endOfBody, label: "结论尾段", priority: 80 });
  }

  // 4) 关键词密度窗口：把正文每 1200 字切块打分，取_top_块补齐
  const scored: Array<{ start: number; score: number }> = [];
  for (let i = 0; i + 600 < endOfBody; i += 1_200) {
    const chunk = text.slice(i, i + 1_200);
    scored.push({ start: i, score: signalScore(chunk, focusTerms) });
  }
  scored.sort((a, b) => b.score - a.score);
  for (const s of scored.slice(0, 4)) {
    windows.push({ start: s.start, end: Math.min(s.start + 1_200, endOfBody), label: "正文高密度片段", priority: 40 + s.score });
  }

  // 按优先级贪心填充预算。两遍填充：先整窗入选，再用剩余预算截断填充——
  // 避免大窗口的截断填充把后面小而关键的密度窗口（如含目标方向的片段）挤掉。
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
      if (remaining <= 800) break;
      if (w.priority < 70 || overlapsTaken(w)) continue;
      if (taken.some((t) => t.start === w.start && t.end === w.end)) continue;
      taken.push({ start: w.start, end: Math.min(w.end, w.start + remaining), label: w.label });
      used = budget;
      break;
    }
  }

  taken.sort((a, b) => a.start - b.start);
  const parts = taken.map(
    (t) => `【摘录：${t.label}】\n${text.slice(t.start, t.end)}`
  );
  return parts.join("\n\n……\n\n").slice(0, budget + 500);
}

/** 提取空白率：扫描版/图片 PDF 提取文本会极短或几乎无词，供上传校验提示。 */
export function looksScannedOrEmpty(text: string): boolean {
  const cleaned = cleanExtractedText(text);
  return cleaned.length < 200 || cleaned.split(/\s+/).filter(Boolean).length < 40;
}
