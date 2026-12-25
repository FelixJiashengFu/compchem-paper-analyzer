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
import { computeEyringRate, PHYS_CONST } from "./compchemCalc";
import type { EvidenceRef } from "./compchemTypes";

export interface ConsistencyFinding {
  kind:
    | "unit-pair"
    | "md-length"
    | "wavelength-energy"
    | "gibbs-helmholtz"
    | "eyring-barrier"
    | "kpoint-cell"
    | "che-overpotential";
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

const WL_UNIT = "(?:nm|nanometers?)";
const SPEC_ENERGY_UNIT = "(?:eV|cm\\s*\\^?\\s*[-⁻]\\s*[1¹])";
const JOINER = `([(\\[]\\s*(?:=|≈|~|≃|i\\.e\\.,?|or|ca\\.)?|=|≈|≃|or|i\\.e\\.,?|equivalent to|equal to|corresponding to)`;

function parseSpecEnergyEv(raw: string, unit: string): { ev: number; isCmInv: boolean; label: string; half: number } | null {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const decimals = raw.split(".")[1]?.length ?? 0;
  const half = 0.5 * 10 ** -decimals;
  const isCmInv = /cm/i.test(unit);
  return {
    ev: isCmInv ? value / PHYS_CONST.EV_TO_CM_INV : value,
    isCmInv,
    label: isCmInv ? `${raw} cm⁻¹` : `${raw} eV`,
    half,
  };
}

/**
 * Check paired optical wavelength (nm) and transition/band-gap energy (eV or cm^-1):
 *   E (eV) = hc / λ = 1239.841984 / λ (nm),  ν̃ (cm^-1) = 10^7 / λ (nm).
 */
export function checkWavelengthEnergy(paperText: string): ConsistencyFinding[] {
  const text = plainDashes(maskReferences(paperText));
  const locator = buildLocator(paperText);
  const findings: ConsistencyFinding[] = [];
  const wlFirst = new RegExp(
    `(${NUMBER})\\s*${WL_UNIT}(?![\\w/])\\s*${JOINER}\\s*(${NUMBER})\\s*(${SPEC_ENERGY_UNIT})(?![\\w/])(?=(\\s*[)\\]])?)`,
    "g"
  );
  const eFirst = new RegExp(
    `(${NUMBER})\\s*(${SPEC_ENERGY_UNIT})(?![\\w/])\\s*${JOINER}\\s*(${NUMBER})\\s*${WL_UNIT}(?![\\w/])(?=(\\s*[)\\]])?)`,
    "g"
  );

  const inspect = (
    idx: number,
    fullLen: number,
    bracketed: boolean,
    closed: boolean,
    wlRaw: string,
    eRaw: string,
    eUnit: string,
    wlWasFirst: boolean
  ) => {
    if (bracketed && !closed) return;
    const wl = Number(wlRaw);
    const e = parseSpecEnergyEv(eRaw, eUnit);
    if (!Number.isFinite(wl) || wl < 50 || wl > 50_000 || !e) return;
    const wlDecimals = wlRaw.split(".")[1]?.length ?? 0;
    const wlHalf = 0.5 * 10 ** -wlDecimals;
    const expectedEv = PHYS_CONST.HC_EV_NM / wl;
    const expectedCmInv = 1e7 / wl;
    const expectedWl = PHYS_CONST.HC_EV_NM / e.ev;
    const tolEv =
      (PHYS_CONST.HC_EV_NM * wlHalf) / (wl * wl) +
      (e.isCmInv ? e.half / PHYS_CONST.EV_TO_CM_INV : e.half) +
      expectedEv * 0.008;
    const ok = Math.abs(expectedEv - e.ev) <= tolEv;
    const expectedStr = wlWasFirst
      ? e.isCmInv
        ? `${expectedCmInv.toFixed(0)} cm⁻¹`
        : `${expectedEv.toFixed(Math.min(3, Math.max(1, wlDecimals + 1)))} eV`
      : `${expectedWl.toFixed(Math.min(2, Math.max(0, wlDecimals)))} nm`;
    findings.push({
      kind: "wavelength-energy",
      ok,
      stated: wlWasFirst ? `${wlRaw} nm ↔ ${e.label}` : `${e.label} ↔ ${wlRaw} nm`,
      expected: expectedStr,
      hint: ok ? undefined : "光学波长与跃迁能换算遵循 E(eV) ≈ 1239.84 / λ(nm)。",
      evidence: quoteAt(paperText, locator, idx, idx + fullLen),
    });
  };

  for (const m of Array.from(text.matchAll(wlFirst))) {
    inspect(m.index!, m[0].length, /^[([]/.test(m[2]), Boolean(m[5]), m[1], m[3], m[4], true);
    if (findings.length >= 20) return findings;
  }
  for (const m of Array.from(text.matchAll(eFirst))) {
    inspect(m.index!, m[0].length, /^[([]/.test(m[3]), Boolean(m[6]), m[4], m[1], m[2], false);
    if (findings.length >= 20) return findings;
  }
  return findings;
}

const ENERGY_UNIT_KJ: Array<{ re: RegExp; toKj: number; label: string }> = [
  { re: /^kJ\s*(?:\/\s*mol|[·.]?\s*mol\s*\^?\s*[-⁻]?\s*1)/i, toKj: 1, label: "kJ/mol" },
  { re: /^kcal\s*(?:\/\s*mol|[·.]?\s*mol\s*\^?\s*[-⁻]?\s*1)/i, toKj: 4.184, label: "kcal/mol" },
  { re: /^eV$/i, toKj: PHYS_CONST.EV_TO_KJ_MOL, label: "eV" },
  { re: /^Hartree|^Ha$|^Eh$/i, toKj: PHYS_CONST.HARTREE_TO_EV * PHYS_CONST.EV_TO_KJ_MOL, label: "Hartree" },
];

function toKjMol(val: number, unit: string): number | null {
  for (const item of ENERGY_UNIT_KJ) {
    if (item.re.test(unit.trim())) return val * item.toKj;
  }
  return null;
}

function readSentenceTemperatureK(sentence: string): number | null {
  const m = /(?<![\w.])(\d{2,4}(?:\.\d+)?)\s*K\b/.exec(sentence);
  if (m) return Number(m[1]);
  if (/\broom\s+temperature\b|\bstandard\s+(?:temperature|conditions?)\b|室温|标准温度/i.test(sentence)) {
    return 298.15;
  }
  return null;
}

/**
 * Check ΔG = ΔH − TΔS (or ΔG = ΔH − (TΔS)) in sentences that explicitly state all three terms.
 */
export function checkGibbsHelmholtz(paperText: string): ConsistencyFinding[] {
  const text = plainDashes(maskReferences(paperText));
  const locator = buildLocator(paperText);
  const findings: ConsistencyFinding[] = [];
  const dGRe = /(?:Δ|Delta\s*)G(?:\s*[‡≠*°0r])?\s*(?:=|is|was|of|:)\s*([+-]?\d+(?:\.\d+)?)\s*(kJ\s*\/\s*mol|kcal\s*\/\s*mol|eV)\b/i;
  const dHRe = /(?:Δ|Delta\s*)H(?:\s*[‡≠*°0r])?\s*(?:=|is|was|of|:)\s*([+-]?\d+(?:\.\d+)?)\s*(kJ\s*\/\s*mol|kcal\s*\/\s*mol|eV)\b/i;
  const tDsRe = /(?:−|-)?\s*T\s*(?:Δ|Delta\s*)S(?:\s*[‡≠*°0r])?\s*(?:=|is|was|of|:)\s*([+-]?\d+(?:\.\d+)?)\s*(kJ\s*\/\s*mol|kcal\s*\/\s*mol|eV)\b/i;
  const dSRe = /(?:Δ|Delta\s*)S(?:\s*[‡≠*°0r])?\s*(?:=|is|was|of|:)\s*([+-]?\d+(?:\.\d+)?)\s*(kJ|J|kcal|cal)\s*(?:\/\s*(?:\(?\s*mol\s*[·.*-]?\s*K\s*\)?)|mol[-⁻]1\s*K[-⁻]1)/i;

  for (const m of Array.from(text.matchAll(new RegExp(dGRe.source, "gi")))) {
    const span = sentenceSpan(text, m.index!, 260);
    const sentence = text.slice(span.start, span.end);
    const mH = dHRe.exec(sentence);
    if (!mH) continue;
    const gKj = toKjMol(Number(m[1]), m[2]);
    const hKj = toKjMol(Number(mH[1]), mH[2]);
    if (gKj === null || hKj === null) continue;

    let tdsKj: number | null = null;
    let desc = "";
    const mTds = tDsRe.exec(sentence);
    if (mTds && !/-\s*T\s*(?:Δ|Delta)/i.test(mTds[0])) {
      tdsKj = toKjMol(Number(mTds[1]), mTds[2]);
      desc = `ΔH=${mH[1]} ${mH[2]}, TΔS=${mTds[1]} ${mTds[2]} → ΔG=${m[1]} ${m[2]}`;
    } else {
      const mS = dSRe.exec(sentence);
      const tempK = readSentenceTemperatureK(sentence);
      if (mS && tempK) {
        const sVal = Number(mS[1]);
        const su = mS[2].toLowerCase();
        const sKjPerK =
          su === "kj" ? sVal : su === "j" ? sVal / 1000 : su === "kcal" ? sVal * 4.184 : (sVal * 4.184) / 1000;
        tdsKj = tempK * sKjPerK;
        desc = `ΔH=${mH[1]} ${mH[2]}, ΔS=${mS[1]} ${mS[2]}/(mol·K) @ ${tempK} K → ΔG=${m[1]} ${m[2]}`;
      }
    }
    if (tdsKj === null) continue;

    const expectedKj = hKj - tdsKj;
    const tol = Math.max(1.5, Math.abs(expectedKj) * 0.03, Math.abs(hKj) * 0.02);
    const ok = Math.abs(gKj - expectedKj) <= tol;
    let hint: string | undefined;
    if (!ok) {
      if (Math.abs(gKj - (hKj + tdsKj)) <= tol) {
        hint = "疑似正负号错误（计算成了 ΔH + TΔS 而非 ΔH − TΔS）。";
      } else if (
        Math.abs(gKj - (hKj - 1000 * tdsKj)) <= Math.max(2, Math.abs(gKj) * 0.05) ||
        Math.abs(gKj - (hKj - 0.001 * tdsKj)) <= Math.max(2, Math.abs(gKj) * 0.05)
      ) {
        hint = "疑似 ΔS 的 J 与 kJ（或 cal 与 kcal）1000 倍单位换算错误。";
      }
    }
    const factor = m[2].toLowerCase().startsWith("kcal") ? 1 / 4.184 : m[2] === "eV" ? 1 / PHYS_CONST.EV_TO_KJ_MOL : 1;
    findings.push({
      kind: "gibbs-helmholtz",
      ok,
      stated: desc,
      expected: `${(expectedKj * factor).toFixed(2)} ${m[2]}`,
      hint,
      evidence: quoteAt(paperText, locator, span.start, span.end),
    });
    if (findings.length >= 15) break;
  }
  return findings;
}

/**
 * Check activation free energy ΔG‡ vs rate constant k (s^-1) in the same sentence via Eyring TST.
 */
export function checkEyringBarrier(paperText: string): ConsistencyFinding[] {
  const text = plainDashes(maskReferences(paperText));
  const locator = buildLocator(paperText);
  const findings: ConsistencyFinding[] = [];
  const barrierRe =
    /(?:(?:Δ|Delta\s*)G(?:\s*[‡≠]|(?:\^\{?[‡≠]\}?))|(?:activation\s+(?:free\s+)?energ(?:y|ies)|free[- ]energy\s+barrier))\s*(?:of|=|is|was|:)?\s*(\d+(?:\.\d+)?)\s*(kcal\s*\/\s*mol|kJ\s*\/\s*mol|eV)\b/gi;
  const rateRe =
    /(?:\bk\b|rate\s+constant)\s*(?:=|of|is|was|:)?\s*(\d+(?:\.\d+)?)\s*(?:[×x·]\s*10\s*\^?\s*([+-]?\d+)|e([+-]?\d+))?\s*s\s*\^?\s*[-⁻]\s*[1¹](?!\w)/i;

  for (const m of Array.from(text.matchAll(barrierRe))) {
    const span = sentenceSpan(text, m.index!, 260);
    const sentence = text.slice(span.start, span.end);
    const mRate = rateRe.exec(sentence);
    if (!mRate) continue;
    const tempK = readSentenceTemperatureK(sentence) ?? 298.15;
    const barrierKj = toKjMol(Number(m[1]), m[2]);
    if (barrierKj === null || barrierKj <= 0 || barrierKj > 600) continue;
    const expStr = mRate[2] ?? mRate[3] ?? "0";
    const statedRate = Number(mRate[1]) * 10 ** Number(expStr);
    if (!(statedRate > 0) || !Number.isFinite(statedRate)) continue;
    const eyring = computeEyringRate(barrierKj, tempK);
    if (!(eyring.ratePerSec > 0) || !Number.isFinite(eyring.ratePerSec)) continue;
    const logRatio = Math.abs(Math.log10(statedRate / eyring.ratePerSec));
    const ok = logRatio <= 2.5;
    findings.push({
      kind: "eyring-barrier",
      ok,
      stated: `ΔG‡=${m[1]} ${m[2]} @ ${tempK} K ↔ k=${statedRate.toExponential(2)} s⁻¹`,
      expected: `${eyring.ratePerSec.toExponential(2)} s⁻¹`,
      hint: ok
        ? undefined
        : `Eyring 理论值与所报速率相差 ${logRatio.toFixed(1)} 个数量级（可能由单位/标准态/透射系数或印刷错误引起）。`,
      evidence: quoteAt(paperText, locator, span.start, span.end),
    });
    if (findings.length >= 15) break;
  }
  return findings;
}

/**
 * Check lattice cell dimensions × k-point mesh against stated k-point spacing Δk (in Å^-1).
 * Handles both 2π/(L·k) (VASP/KSPACING) and 1/(L·k) conventions.
 */
export function checkKPointCellConsistency(paperText: string): ConsistencyFinding[] {
  const text = plainDashes(maskReferences(paperText));
  const locator = buildLocator(paperText);
  const findings: ConsistencyFinding[] = [];
  const spacingRe =
    /(?:k[- ]?(?:point\s+)?spacing|KSPACING|k[- ]?mesh\s+spacing|reciprocal\s+spacing)\s*(?:of|=|:|<|<=|≤|was|is)?\s*(0\.\d+)\s*(?:2\s*π\s*\/\s*)?(?:Å\s*\^?\s*[-⁻]\s*[1¹]|\/\s*Å(?![A-Za-z]))/gi;
  const meshRe = /(?<![\w.×])(\d{1,2})\s*[x×]\s*(\d{1,2})\s*[x×]\s*(\d{1,2})(?![\w.])/i;
  const cellTripleRe = /(?<![\w.])(\d+(?:\.\d+)?)\s*(?:Å)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:Å)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:Å(?![A-Za-z])|angstroms?\b)/i;

  for (const m of Array.from(text.matchAll(spacingRe))) {
    const span = sentenceSpan(text, m.index!, 260);
    const sentence = text.slice(span.start, span.end);
    const statedDk = Number(m[1]);
    if (!(statedDk > 0.002 && statedDk < 1)) continue;
    const cellMatch = cellTripleRe.exec(sentence);
    if (!cellMatch) continue;
    // Locate a second triple in the sentence for k-mesh that is not the cell triple.
    const rest = sentence.slice(0, cellMatch.index) + " " + sentence.slice(cellMatch.index + cellMatch[0].length);
    const meshMatch = meshRe.exec(rest);
    if (!meshMatch) continue;

    const dims = [Number(cellMatch[1]), Number(cellMatch[2]), Number(cellMatch[3])];
    const mesh = [Number(meshMatch[1]), Number(meshMatch[2]), Number(meshMatch[3])];
    if (dims.some((d) => d <= 1) || mesh.some((k) => k < 1)) continue;
    const dk2pi = dims.map((L, i) => (2 * Math.PI) / (L * mesh[i]));
    const dk1 = dims.map((L, i) => 1 / (L * mesh[i]));
    const max2pi = Math.max(...dk2pi);
    const min2pi = Math.min(...dk2pi);
    const max1 = Math.max(...dk1);
    const min1 = Math.min(...dk1);
    const matches2pi = statedDk >= min2pi * 0.65 && statedDk <= max2pi * 1.45;
    const matchesNo2pi = statedDk >= min1 * 0.65 && statedDk <= max1 * 1.45;
    const ok = matches2pi || matchesNo2pi;
    findings.push({
      kind: "kpoint-cell",
      ok,
      stated: `晶胞 ${dims.join("×")} Å · ${mesh.join("×")} k点 ↔ Δk=${statedDk} Å⁻¹`,
      expected: `${dk2pi.map((v) => v.toFixed(3)).join("/")} Å⁻¹ (2π/(L·k))`,
      hint:
        !matches2pi && matchesNo2pi
          ? `符合 1/(L·k) 无 2π 约定（若按 2π/(L·k) 约为 ${max2pi.toFixed(3)} Å⁻¹）。`
          : !ok
            ? `2π/(L·k) 范围为 ${min2pi.toFixed(3)}–${max2pi.toFixed(3)} Å⁻¹，1/(L·k) 为 ${min1.toFixed(3)}–${max1.toFixed(3)} Å⁻¹。`
            : undefined,
      evidence: quoteAt(paperText, locator, span.start, span.end),
    });
    if (findings.length >= 15) break;
  }
  return findings;
}

/**
 * Check electrocatalysis CHE arithmetic:
 *   OER: η = ΔG_max / e - 1.23 V = U_L - 1.23 V
 *   ORR: η = 1.23 V - U_L
 */
export function checkCheOverpotential(paperText: string): ConsistencyFinding[] {
  const text = plainDashes(maskReferences(paperText));
  const locator = buildLocator(paperText);
  const findings: ConsistencyFinding[] = [];
  const etaRe = /(?:overpotential|η(?:\s*(?:OER|ORR))?)\s*(?:of|=|is|was|:)?\s*(\d+(?:\.\d+)?)\s*(V|mV)\b/gi;
  const uLimRe = /(?:limiting\s+potential|U[ _]?L)\s*(?:of|=|is|was|:)?\s*(\d+(?:\.\d+)?)\s*V\b/i;
  const dgMaxRe = /(?:ΔG[ _]?max|potential[- ]determining\s+step[^.\d]{0,35})\s*(?:of|=|is|was|:)?\s*(\d+(?:\.\d+)?)\s*eV\b/i;

  for (const m of Array.from(text.matchAll(etaRe))) {
    const span = sentenceSpan(text, m.index!, 240);
    const sentence = text.slice(span.start, span.end);
    const isOer = /\bOER\b|oxygen\s+evolution/i.test(sentence);
    const isOrr = /\bORR\b|oxygen\s+reduction/i.test(sentence);
    if (isOer === isOrr) continue; // must clearly be one of OER or ORR

    const etaV = m[2].toLowerCase() === "mv" ? Number(m[1]) / 1000 : Number(m[1]);
    if (!(etaV >= 0 && etaV < 4)) continue;

    const uLimMatch = uLimRe.exec(sentence);
    const dgMatch = dgMaxRe.exec(sentence);
    let expectedEta: number | null = null;
    let refLabel = "";
    if (uLimMatch) {
      const uLim = Number(uLimMatch[1]);
      expectedEta = isOer ? uLim - 1.23 : 1.23 - uLim;
      refLabel = `U_L=${uLim} V`;
    } else if (dgMatch && isOer) {
      const dg = Number(dgMatch[1]);
      expectedEta = dg - 1.23;
      refLabel = `ΔG_max=${dg} eV`;
    }
    if (expectedEta === null || expectedEta < -0.05) continue;

    const ok = Math.abs(etaV - expectedEta) <= 0.035;
    findings.push({
      kind: "che-overpotential",
      ok,
      stated: `${isOer ? "OER" : "ORR"} ${refLabel} ↔ η=${etaV.toFixed(2)} V`,
      expected: `${expectedEta.toFixed(2)} V`,
      hint: ok ? undefined : `依据 CHE 模型（U⁰=1.23 V），${isOer ? "OER 应为 U_L − 1.23" : "ORR 应为 1.23 − U_L"}。`,
      evidence: quoteAt(paperText, locator, span.start, span.end),
    });
    if (findings.length >= 15) break;
  }
  return findings;
}
