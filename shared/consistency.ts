/**
 * Arithmetic that a paper states twice and can therefore contradict.
 *
 *   -0.34 eV (-32.8 kJ/mol)            the same energy in two units
 *   5,000,000 steps of 2 fs (10 ns)    step count, time step and length
 *
 * Each finding compares two numbers printed side by side. The tolerance follows
 * from how many digits the authors gave, so ordinary rounding never triggers it.
 */
import { buildLocator, maskReferences, quoteAt, sentenceSpan } from "./evidence";
import { PHYS_CONST } from "./compchemCalc";
import type { EvidenceRef } from "./compchemTypes";

export interface ConsistencyFinding {
  kind: "unit-pair" | "md-length";
  ok: boolean;
  stated: string;
  expected: string;
  /** Set when a likely slip explains the mismatch. */
  hint?: string;
  evidence: EvidenceRef;
}

type Dimension = "energy" | "length" | "temperature";
interface UnitInfo {
  symbol: string;
  dimension: Dimension;
  re: string;
  /** base = value * scale + offset, in eV, angstrom or kelvin. */
  scale: number;
  offset?: number;
}

const PER_MOL = "\\s*(?:\\/\\s*mol|[·.]?\\s*mol\\s*\\^?\\s*[-⁻]\\s*[1¹])";
const UNITS: UnitInfo[] = [
  { symbol: "kJ/mol", dimension: "energy", re: "kJ" + PER_MOL, scale: 1 / PHYS_CONST.EV_TO_KJ_MOL },
  { symbol: "kcal/mol", dimension: "energy", re: "kcal" + PER_MOL, scale: 1 / PHYS_CONST.EV_TO_KCAL_MOL },
  { symbol: "meV", dimension: "energy", re: "meV", scale: 1e-3 },
  { symbol: "eV", dimension: "energy", re: "eV", scale: 1 },
  { symbol: "Hartree", dimension: "energy", re: "(?:Hartrees?|Ha|Eh)", scale: PHYS_CONST.HARTREE_TO_EV },
  { symbol: "Ry", dimension: "energy", re: "Ry", scale: PHYS_CONST.RYDBERG_TO_EV },
  { symbol: "cm⁻¹", dimension: "energy", re: "cm\\s*\\^?\\s*[-⁻]\\s*[1¹]", scale: 1 / PHYS_CONST.EV_TO_CM_INV },
  { symbol: "Å", dimension: "length", re: "(?:Å|Å|[Aa]ngstroms?)", scale: 1 },
  { symbol: "nm", dimension: "length", re: "nm", scale: 10 },
  { symbol: "K", dimension: "temperature", re: "K", scale: 1 },
  { symbol: "°C", dimension: "temperature", re: "(?:°\\s?C|℃)", scale: 1, offset: 273.15 },
];
const UNIT_SOURCE = UNITS.map(u => `(?:${u.re})`).join("|");
const UNIT_TESTS = UNITS.map(u => ({ unit: u, re: new RegExp(`^(?:${u.re})$`) }));
const NUMBER = "(?<![\\w.])(?<![\\w.]-)[+-]?\\d+(?:\\.\\d+)?";

interface Quantity {
  text: string;
  value: number;
  /** Half a unit in the last printed place. */
  half: number;
  unit: UnitInfo;
}

function quantity(raw: string, unitText: string): Quantity | null {
  const unit = UNIT_TESTS.find(item => item.re.test(unitText.trim()))?.unit;
  const value = Number(raw);
  if (!unit || !Number.isFinite(value)) return null;
  const decimals = raw.split(".")[1]?.length ?? 0;
  return { text: `${raw} ${unit.symbol}`, value, half: 0.5 * 10 ** -decimals, unit };
}

const toBase = (value: number, unit: UnitInfo) => value * unit.scale + (unit.offset ?? 0);
const fromBase = (base: number, unit: UnitInfo) => (base - (unit.offset ?? 0)) / unit.scale;

function agrees(a: Quantity, b: Quantity, unitOfB = b.unit): boolean {
  const expected = fromBase(toBase(a.value, a.unit), unitOfB);
  const slack = (a.half * a.unit.scale) / unitOfB.scale + b.half + Math.abs(expected) * 0.004;
  return Math.abs(expected - b.value) <= slack;
}

function format(value: number, like: Quantity): string {
  const decimals = Math.min(4, Math.max(0, Math.round(-Math.log10(2 * like.half))));
  return `${value.toFixed(decimals)} ${like.unit.symbol}`;
}

function explain(a: Quantity, b: Quantity): string | undefined {
  if (agrees(a, { ...b, value: -b.value })) return "数值相符但正负号相反。";
  const other = UNITS.find(
    unit => unit.dimension === b.unit.dimension && unit !== b.unit && unit !== a.unit && agrees(a, b, unit)
  );
  if (other) return `第二个数与 ${other.symbol} 相符，单位可能写错。`;
  const ratio = b.value / fromBase(toBase(a.value, a.unit), b.unit);
  if (Math.abs(ratio - 10) < 0.3 || Math.abs(ratio - 0.1) < 0.003) return "相差约 10 倍，小数点可能错位。";
  return undefined;
}

// Two printed values are one quantity only if nothing but a joining sign or word
// stands between them, and the bracket closes directly after the second one.
const PAIR = new RegExp(
  `(${NUMBER})\\s*(${UNIT_SOURCE})(?![\\w/])\\s*` +
    `([(\\[]\\s*(?:=|≈|~|≃|i\\.e\\.,?|or|ca\\.)?|=|≈|≃|or|i\\.e\\.,?|equivalent to|equal to)\\s*` +
    `([+-]?\\d+(?:\\.\\d+)?)\\s*(${UNIT_SOURCE})(?![\\w/])(?=(\\s*[)\\]])?)`,
  "g"
);

/** Same length as the input, so offsets still point into the original. */
const plainDashes = (text: string) => text.replace(/[−–—]/g, "-");

export function checkUnitPairs(paperText: string): ConsistencyFinding[] {
  const text = plainDashes(maskReferences(paperText));
  const locator = buildLocator(paperText);
  const findings: ConsistencyFinding[] = [];
  for (const m of Array.from(text.matchAll(PAIR))) {
    const a = quantity(m[1], m[2]);
    const b = quantity(m[4], m[5]);
    if (!a || !b || a.unit === b.unit || a.unit.dimension !== b.unit.dimension) continue;
    const bracketed = /^[([]/.test(m[3]);
    if (bracketed && !m[6]) continue;
    const ok = agrees(a, b);
    const expected = fromBase(toBase(a.value, a.unit), b.unit);
    findings.push({
      kind: "unit-pair",
      ok,
      stated: `${a.text} ↔ ${b.text}`,
      expected: format(expected, b),
      hint: ok ? undefined : explain(a, b),
      evidence: quoteAt(paperText, locator, m.index!, m.index! + m[0].length),
    });
    if (findings.length >= 40) break;
  }
  return findings;
}

const STEPS =
  /(?<![\w.])(\d[\d,]*(?:\.\d+)?)\s*(?:[×x]\s*10\s*\^?\s*(\d+|[⁰¹²³⁴-⁹]+)|e(\d+))?\s*(million\s+|billion\s+)?(?:(?:MD|time|integration|production)\s*)?-?steps\b/gi;
const LENGTH = /(?<![\w.])(\d+(?:\.\d+)?)\s*(ps|ns|[µμ]s)\b/g;
const STEP_SIZE = /(?<![\w.])(\d+(?:\.\d+)?)\s*fs\b/g;
const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Compare steps × time step with a length given in the same sentence. */
export function checkRunLengths(
  paperText: string,
  timestepsFs: number[]
): ConsistencyFinding[] {
  const text = maskReferences(paperText);
  const locator = buildLocator(paperText);
  const findings: ConsistencyFinding[] = [];
  for (const m of Array.from(text.matchAll(STEPS))) {
    const exponent = (m[2] ?? m[3] ?? "0").replace(/[⁰¹²³⁴-⁹]/g, c => String(SUPERSCRIPT.indexOf(c)));
    const word = (m[4] ?? "").trim().toLowerCase();
    const steps =
      Number(m[1].replace(/,/g, "")) *
      10 ** Number(exponent) *
      (word === "million" ? 1e6 : word === "billion" ? 1e9 : 1);
    if (!(steps >= 1000)) continue;
    const span = sentenceSpan(text, m.index!);
    const sentence = text.slice(span.start, span.end);
    // Several runs or step sizes in one sentence cannot be paired reliably.
    const lengths = Array.from(sentence.matchAll(LENGTH));
    const local = Array.from(sentence.matchAll(STEP_SIZE), x => Number(x[1]));
    const dt = local.length ? local : timestepsFs;
    if (lengths.length !== 1 || dt.length !== 1) continue;
    if (Array.from(sentence.matchAll(STEPS)).length !== 1) continue;
    const unit = lengths[0][2];
    const perUnit = unit === "ps" ? 1e3 : unit === "ns" ? 1e6 : 1e9;
    const stated = Number(lengths[0][1]);
    const expected = (steps * dt[0]) / perUnit;
    findings.push({
      kind: "md-length",
      ok: Math.abs(expected - stated) <= Math.max(stated, expected) * 0.03,
      stated: `${steps.toLocaleString("en-US")} 步 × ${dt[0]} fs ↔ ${stated} ${unit}`,
      expected: `${Number(expected.toPrecision(4))} ${unit}`,
      evidence: quoteAt(paperText, locator, m.index!, m.index! + m[0].length),
    });
    if (findings.length >= 20) break;
  }
  return findings;
}
