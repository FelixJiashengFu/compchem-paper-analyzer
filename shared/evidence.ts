/**
 * Where a statement sits in the paper, and whether it is really a statement.
 *
 * Shared by the pre-scan, the audit and the method review. Every helper keeps
 * character offsets unchanged, so a match can always be traced to its page.
 * Independent of Node, the DOM and any external service.
 */
import { SUPPLEMENT_MARKER } from "../server/paperText";
import type { EvidenceRef } from "./compchemTypes";

export const HEADINGS: Array<{ name: string; re: RegExp }> = [
  {
    name: "Methods",
    re: /^(?:(?:computational|simulation|experimental|theoretical|calculation)\s+(?:and\s+\w+\s+)?(?:details?|methods?|methodology|procedures?|setup|section)|(?:computational|simulation|theoretical)\s+methods?\s+and\s+(?:simulation\s+)?(?:details?|parameters?|models?|protocols?)|parameters?\s+and\s+protocols?\s+of\s+(?:molecular\s+dynamics|dft|simulations?)|(?:online\s+)?methods?|methodology|(?:materials?|models?|theory)\s+and\s+methods?|methods?\s+and\s+(?:materials?|models?)|计算方法(?:与模型)?|模拟细节|计算细节|模拟方法|理论方法)$/i,
  },
  {
    name: "Results",
    re: /^(?:results?(?: and discussion)?|结果(?:与讨论)?)$/i,
  },
  { name: "Introduction", re: /^(?:introduction|abstract|引言|摘要)$/i },
  { name: "Conclusions", re: /^(?:conclusions?|summary|结论|总结)$/i },
  {
    name: "References",
    re: /^(?:references(?: and notes)?|notes and references|bibliography|literature cited|参考文献)$/i,
  },
];

/**
 * One spelling for dashes, blanks and look-alike letters.
 * Replaces single characters only, so offsets keep their meaning.
 */
export function normalizeTypography(text: string): string {
  return text
    .replace(/[\u2010-\u2015\u2212\uFE63\uFF0D]/g, "-")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u2A2F\u2715\u2716]/g, "×")
    .replace(/\u03BC/g, "\u00B5")
    .replace(/\u212B/g, "\u00C5");
}

const PAGE_MARK = /^\[Page\s+(S?\d+)\]/i;

/** Remove page marks, journal ornaments and section numbers around a heading. */
export function headingText(line: string): string {
  return line
    .trim()
    .replace(PAGE_MARK, "")
    .trim()
    .replace(/^[■●◆▪□]\s*/, "")
    .replace(/^(?:#+\s*|\d+(?:\.\d+)*\.?\s*|[IVX]+\.\s+)/, "")
    .replace(/[：:]$/, "")
    .trim();
}

/** A reference list may start on the heading's own line in extracted PDF text. */
const REFERENCES_START =
  /^(?:references(?: and notes)?|notes and references|bibliography|literature cited|参考文献)(?:\s*\([^)]{0,40}\))?\s*(?:$|[:：]?\s*(?=\[?1[\].)]))/i;

/** Journals such as Nature print the methods after the first reference list. */
const RESUMES =
  /^(?:(?:data|code)(?:,?\s+(?:and\s+)?(?:data|code|materials?))*\s+availability|acknowledge?ments?|appendi(?:x|ces)(?:\s+\w+)?|author\s+contributions?|(?:supporting|supplementary|supplemental)\s+(?:information|materials?|methods?)|附录|补充材料|数据可用性|致谢)\s*[.:：]?$/i;

/** Blank out reference lists. Titles of cited work are not this paper's methods. */
export function maskReferences(text: string): string {
  let inside = false;
  return text
    .split("\n")
    .map(line => {
      const heading = headingText(line);
      if (line.trim() === SUPPLEMENT_MARKER) inside = false;
      else if (REFERENCES_START.test(heading)) inside = true;
      else if (
        inside &&
        (RESUMES.test(heading) ||
          HEADINGS.some(h => h.name !== "References" && h.re.test(heading)))
      )
        inside = false;
      return inside ? " ".repeat(line.length) : line;
    })
    .join("\n");
}

const CONTRAST =
  /\b(?:but|however|whereas)\b|\bwe\s+(?:used?|employ(?:ed)?|appl(?:y|ied)|adopt(?:ed)?)\b|但是?|而是/i;
/** A full stop, unless it belongs to "ref. 53", "Fig. 2" or "et al. (2019)". */
const FULL_STOP =
  "(?<!\\b(?:[Rr]efs?|[Ff]igs?|[Ee]qs?|[Nn]os?|[Ss]ec|[Tt]ab|vs|ca|al|cf|e\\.g|i\\.e|approx|resp))[.!?]\\s+(?=[A-Z\\d[(])";
const STOP = new RegExp(`${FULL_STOP}|[。；;！？]|\\n\\s*\\n`);
const SENTENCE_END = new RegExp(`${FULL_STOP}|[。；！？]|\\n\\s*\\n`, "g");

const DENIED_BEFORE =
  /(?:\b(?:no|not(?!\s+only)|without|neither|nor|omitted|omitting|excluded|excluding|lacks?|instead of|rather than)\b|n['’]t\b|未|没有|并非|不采用|不使用|无需|缺少)[^,，:：。;；]{0,44}$/i;

const DENIED_AFTER =
  /^[^,，:：。;；]{0,32}?(?:\b(?:is|are|was|were|be|been|has|have|had|could|can|did|does|do)(?:\s+(?:not|never)|n['’]t)(?!\s+only)(?:\s+be(?:en)?)?(?:\s+\w+ly)?\s+(?:used|included|applied|employed|considered|performed|carried|calculated|computed|added|taken|reported|specified|stated|given|provided|mentioned|described|available|necessary|needed|required|enabled|accounted)\b|\b(?:omitted|excluded|neglected|ignored|absent|missing|unreported|unavailable)\b|未(?:报告|提供|采用|使用|进行|计算|说明|考虑|包含|给出)|没有|缺失)/i;

/**
 * Obvious denials close to a term, for example "D3 was not included".
 * A lexical filter within one sentence, not a polarity classifier.
 */
export function isDenied(text: string, start: number, end: number): boolean {
  const before = text
    .slice(Math.max(0, start - 55), start)
    .split(STOP)
    .pop()!
    .split(CONTRAST)
    .pop()!;
  if (DENIED_BEFORE.test(before)) return true;
  // "Newer schemes, such as D3 or D4, may describe the surface better."
  if (/(?:\bsuch\s+as|\be\.g\.,?)\s[^.;]{0,50}$/i.test(before) && /^[^.;]{0,60}\b(?:may|might|could|would)\b/i.test(text.slice(end, end + 90))) return true;
  // Concessive "Although X is ..., this study adopted Y" and "benchmarked against X".
  const sent = sentenceSpan(text, start, 240);
  const fullBefore = text.slice(sent.start, start);
  const fullAfter = text.slice(end, sent.end);
  if (
    /\b(?:although|though|even\s+though)\s+[^.;]{0,120}$/i.test(fullBefore) &&
    /^[^.;]{0,120},\s*(?:this\s+(?:study|work|paper)|we)\s+(?:adopted|used|employed|chose|selected|performed)/i.test(fullAfter)
  ) {
    return true;
  }
  if (/\b(?:benchmarked|validated)\s+against\s+(?:the\s+)?$/i.test(fullBefore)) {
    return true;
  }
  const after = text
    .slice(end, end + 70)
    .split(STOP)[0]
    .split(CONTRAST)[0];
  return DENIED_AFTER.test(after);
}

export interface Span {
  start: number;
  end: number;
}

/** The sentence around an offset. Decimal points and "Fig. 2" do not end it. */
export function sentenceSpan(text: string, at: number, reach = 320): Span {
  const from = Math.max(0, at - reach);
  const to = Math.min(text.length, at + reach);
  let start = from;
  for (const m of Array.from(text.slice(from, at).matchAll(SENTENCE_END))) {
    start = from + m.index! + m[0].length;
  }
  const rest = text.slice(at, to).search(new RegExp(SENTENCE_END.source));
  return { start, end: rest < 0 ? to : at + rest + 1 };
}

export interface Locator {
  source(offset: number): string;
  /** Higher values are better evidence: methods over introduction. */
  rank(offset: number): number;
}

/** Map offsets to "Main · p. 3 · Methods" in one pass over the lines. */
export function buildLocator(text: string): Locator {
  const marks: Array<{ at: number; source: string; rank: number }> = [];
  let document = "Main";
  let page = "";
  let section = "";
  const push = (at: number) =>
    marks.push({
      at,
      source: [document, page, section].filter(Boolean).join(" · "),
      rank:
        (section === "Methods" ? 3 : section === "Introduction" ? -2 : 0) +
        (document === "SI" ? 1 : 0),
    });
  push(0);
  let offset = 0;
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    const pageMark = PAGE_MARK.exec(trimmed);
    const heading = headingText(line);
    const known = HEADINGS.find(h => h.re.test(heading));
    if (trimmed === SUPPLEMENT_MARKER) {
      document = "SI";
      page = "";
      section = "";
      push(offset);
    } else if (pageMark || known) {
      if (pageMark) page = "p. " + pageMark[1];
      if (known) section = known.name;
      push(offset);
    }
    offset += line.length + 1;
  }
  const find = (at: number) => {
    let low = 0;
    let high = marks.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (marks[mid].at <= at) low = mid;
      else high = mid - 1;
    }
    return marks[low];
  };
  return { source: at => find(at).source, rank: at => find(at).rank };
}

/** A literal quotation of at most 240 characters, centred on the match. */
export function quoteAt(
  text: string,
  locator: Locator,
  start: number,
  end: number
): EvidenceRef {
  const span = sentenceSpan(text, start);
  let from = span.start;
  let to = Math.max(span.end, end);
  // Extracted text has no full stop after a heading or a page mark.
  let lineStart = from;
  for (const line of text.slice(from, start).split("\n").slice(0, -1)) {
    lineStart += line.length + 1;
    const heading = headingText(line);
    if (PAGE_MARK.test(line.trim()) || HEADINGS.some(h => h.re.test(heading))) from = lineStart;
  }
  if (to - from > 240) {
    if (start - 90 > from) {
      const space = text.slice(start - 90, start).search(/\s/);
      from = space < 0 ? start : start - 90 + space;
    }
    if (to - from > 240) to = Math.max(end, text.lastIndexOf(" ", from + 240));
  }
  return {
    quote: text.slice(from, to).replace(/\s+/g, " ").trim(),
    source: locator.source(start),
  };
}

/**
 * Let a name end in a superscript citation that lost its formatting:
 * "B3LYP62" is B3LYP with reference 62, "GROMACS65" is GROMACS.
 */
export const CITED_END = "(?:\\b|(?=[1-9]\\d{0,2}(?!\\w)))";
/** After a unit, "nm3" is a volume, so at least two digits are needed. */
export const CITED_UNIT = "(?:\\b|(?=[1-9]\\d{1,2}(?!\\w)))";

export function allowCitation(re: RegExp): RegExp {
  return new RegExp(re.source.replace(/(?<=[\w)?])\\b(?=$|\||\(\?)/g, CITED_END), re.flags);
}

/** The paper prepared for matching: `text` has the same length and offsets as `raw`. */
export interface PaperSource {
  raw: string;
  /** Without reference lists, one spelling per symbol, wrapped lines joined. */
  text: string;
  locator: Locator;
  /** A methods heading was found in a text of paper length. */
  hasMethods: boolean;
}

/** Soft hyphens and zero-width characters split names such as "6-31G(d)". */
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;

export function preparePaper(original: string): PaperSource {
  const raw = original.replace(INVISIBLE, "");
  const methods = HEADINGS[0].re;
  return {
    hasMethods: raw.length > 6000 && raw.split("\n").some(line => line.length < 90 && methods.test(headingText(line))),
    raw,
    text: normalizeTypography(maskReferences(raw)).replace(/([^\n])\n(?!\n)/g, "$1 "),
    locator: buildLocator(raw),
  };
}

export interface Hit extends Span {
  match: RegExpMatchArray;
}

/** All matches that the sentence does not deny. */
export function statements(paper: PaperSource, re: RegExp): Hit[] {
  const global = re.flags.includes("g") ? re : new RegExp(re.source, re.flags + "g");
  return Array.from(paper.text.matchAll(global))
    .map(match => ({ match, start: match.index!, end: match.index! + match[0].length }))
    .filter(hit => !isDenied(paper.text, hit.start, hit.end));
}

/** The quotation from the most telling place; the first one wins a tie. */
export function bestQuote(paper: PaperSource, hits: Span[]): EvidenceRef | undefined {
  let best: Span | undefined;
  for (const hit of hits) {
    if (!best || paper.locator.rank(hit.start) > paper.locator.rank(best.start)) best = hit;
  }
  return best && quoteAt(paper.raw, paper.locator, best.start, best.end);
}
