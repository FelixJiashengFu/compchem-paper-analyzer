/**
 * Deterministic computational chemistry pre-scanner & numeric grounding verifier.
 *
 * Runs in milliseconds with ZERO LLM calls:
 *   1. Scans the paper (+ SI) for software, methods and numerical settings. Reference
 *      lists and denied statements ("D3 was not included") do not count, ambiguous
 *      names need a fitting context, and each finding keeps a literal quotation.
 *   2. Verifies whether quantitative results reported by the LLM actually appear
 *      in the source text (grounding check to catch hallucinations).
 */

import type {
  CompChemPreScan,
  DetectedTerm,
  ExtractedNumericHint,
  NumericGroundingItem,
  QuantitativeResult,
} from "../shared/compchemTypes";
import {
  CITED_UNIT,
  allowCitation,
  bestQuote,
  maskReferences,
  preparePaper,
  sentenceSpan,
  statements,
  type PaperSource,
  type Span,
} from "../shared/evidence";
import {
  BASIS_SOURCE,
  FUNCTIONALS,
  SOLVENTS,
  canonicalBasis,
  functionalInfo,
} from "../shared/methodKeywords";

interface TermPattern {
  name: string | ((matched: string) => string);
  re: RegExp;
  /** For ambiguous names: must also occur within 90 characters. */
  context?: RegExp;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type TermEntry = [TermPattern["name"], RegExp, RegExp?];
const termList = (entries: TermEntry[]): TermPattern[] =>
  entries.map(([name, re, context]) => ({ name, re: allowCitation(re), context }));

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*";

const SOFTWARE_PATTERNS = termList([
  ["VASP", /\bVASP\b|\bVienna\s+[Aa]b[- ]initio\s+[Ss]imulation\s+[Pp]ackage\b/g],
  // "Gaussian smearing", "Gaussian basis" and "Gaussian and plane waves" are not the program.
  [
    "Gaussian",
    /\b[Gg]aussian\s*-?\s*(?:03|09|16)[WM]?\b|\bG(?:09|16)\b(?=\s*(?:program|package|software|suite|code|[,.;()]))|\bGaussian\s+(?:package|program|software|suite|code)s?\b/g,
  ],
  [
    "Gaussian",
    /\b(?:using|with|in|by|via)\s+(?:the\s+)?Gaussian\b(?!\s*[-,]?\s*(?:type|basis|smear|broaden|distribut|function|orbital|and\s+plane|shape|process|noise|fit|line|peak|kernel|width|approx|random|filter|charge|plane|weight|statist|primitiv|quadrature|elimination|curve|convol|envelope|[Ll]orentz|03|09|16))/g,
  ],
  ["ORCA", /\bORCA\b|\bOrca\b(?=\s*(?:v|version|program|package|software|code|suite|\d))/g],
  ["Quantum ESPRESSO", /\bQuantum[- ]?ESPRESSO\b|\bpw\.x\b/gi],
  ["Quantum ESPRESSO", /\bQE\b(?=\s+(?:package|code|software|suite|v?\d))/g],
  ["CP2K", /\bCP2K\b/gi],
  ["LAMMPS", /\bLAMMPS\b/gi],
  ["GROMACS", /\bGROMACS\b|\bgmx\b/gi],
  // "AMBER ff14SB" and "AMBER99" are force fields.
  ["AMBER", /\bA(?:MBER|mber)\s?(?:1\d|2\d)\b|\bAMBER\b(?!\s*(?:ff|\d|force|parameter|-?type))|\bpmemd\b/g],
  ["OpenMM", /\bOpenMM\b/gi],
  ["NAMD", /\bNAMD\b/g],
  ["CHARMM", /\bCHARMM\b(?=\s+(?:program|package|software|code|c\d))/g],
  ["Materials Studio", /\bMaterials\s+Studio\b/gi],
  ["CASTEP", /\bCASTEP\b/gi],
  ["DMol3", /\bDMol(?:3|³)/gi],
  ["Psi4", /\bPsi4\b/gi],
  ["PySCF", /\bPySCF\b/gi],
  ["Q-Chem", /\bQ-Chem\b/gi],
  ["Turbomole", /\bTurbomole\b/gi],
  ["GPAW", /\bGPAW\b/g],
  ["FHI-aims", /\bFHI-aims\b/gi],
  ["ABINIT", /\bABINIT\b/g],
  ["SIESTA", /\bSIESTA\b/g],
  ["CRYSTAL", /\bCRYSTAL\s?(?:09|14|17|23)\b/g],
  ["DFTB+", /\bDFTB\+/g],
  ["ADF/AMS", /\b(?:ADF|AMS|BAND)\b(?=\s+(?:software|package|code|program|suite|\d))/g],
  ["NWChem", /\bNWChem\b/gi],
  ["Molpro", /\bMolpro\b/gi],
  ["RASPA", /\bRASPA\s?\d?\b/gi],
  ["Towhee", /\bTowhee\b/gi],
  ["PLUMED", /\bPLUMED\b/g],
  ["Phonopy", /\bPhonopy\b/gi],
  ["Wannier90", /\bWannier90\b/gi],
  ["ASE", /\bASE\b(?=\s+(?:package|library|interface|calculator|Python|\d))|\bAtomic\s+Simulation\s+Environment\b/g],
  ["xTB", /\b(?:GFN\d?-)?xTB\b/g],
  ["CREST", /\bCREST\b(?=\s+(?:conformer|software|package|program|workflow))/g],
  ["RDKit", /\bRDKit\b/gi],
  ["MOPAC", /\bMOPAC(?:20\d\d)?\b/g],
  ["Multiwfn", /\bMultiwfn\b/gi],
  ["DeePMD-kit", /\bDeePMD(?:-kit)?\b/gi],
  ["NequIP", /\bNequIP\b/gi],
  ["MACE", /\bMACE(?:-MP|-OFF)?\b/g],
  ["Allegro", /\bAllegro\b(?=\s+(?:model|potential|MLIP|architecture))/g],
  ["AutoDock", /\bAutoDock(?:\s+Vina)?\b/gi],
  ["Schrödinger", /\bSchr[oö]dinger\b(?=,?\s+(?:suite|software|release|package|LLC|Maestro|\d{4}))|\bGlide\b(?=\s+docking)/gi],
  ["WIEN2k", /\bWIEN2k\b/gi],
  ["Elk", /\bElk\s+code\b/gi],
]);

const FUNCTIONAL_PATTERNS: TermPattern[] = FUNCTIONALS.map(f => ({ name: f.name, re: f.re }));

// D2, D3 and D4 are also point groups, deuterium and receptor names.
const DISPERSION_CONTEXT = /dispers|Grimme|van\s+der\s+Waals|\bvdW\b|damping|\bDFT\b|色散/i;
const BJ = "(?:\\(?\\s*BJ\\b\\s*\\)?|[^.;]{0,50}?\\bBecke[- ]+(?:and\\s+)?John?son\\b)";
const ZERO = "(?:\\(\\s*(?:0|zero)\\s*\\)|ZERO\\b|[^.;]{0,50}?\\bzero[- ]damping\\b)";
const DISPERSION_PATTERNS = termList([
  ["D3(BJ)", new RegExp(`\\bG?D3\\s*-?\\s*${BJ}|\\bIVDW\\s*=\\s*12\\b`, "gi")],
  ["D3(0)", new RegExp(`\\bG?D3\\s*-?\\s*${ZERO}|\\bIVDW\\s*=\\s*11\\b`, "gi")],
  ["D3 (unspecified)", new RegExp(`(?:-|\\bG)D3\\b(?!\\s*-?\\s*(?:${BJ}|${ZERO}))`, "gi")],
  ["D3 (unspecified)", new RegExp(`(?<![-\\w])D3\\b(?!\\s*-?\\s*(?:${BJ}|${ZERO}))`, "g"), DISPERSION_CONTEXT],
  ["D3 (unspecified)", /(?<![-\w])D3\s+(?:dispersion\s+)?corrections?\b/g],
  ["D4", /\bDFT-D4\b|(?<=[A-Za-z0-9)]-)D4\b/g],
  ["D4", /(?<![-\w])D4\b/g, DISPERSION_CONTEXT],
  ["D2", /\bDFT-D2\b|(?<=[A-Za-z0-9)]-)D2\b/g],
  ["D2", /(?<![-\w])D2\b/g, /dispers|Grimme|van\s+der\s+Waals|\bvdW\b|色散/i],
  ["TS (Tkatchenko-Scheffler)", /\bTkatchenko[- ]+(?:and\s+)?Scheffler\b|\bvdW-TS\b|\bDFT-TS\b/gi],
  ["MBD", /\bMBD\b(?=\s+(?:dispersion|correction|vdW)|@)|\bmany[- ]body\s+dispersion\b/g],
  ["VV10/NL", /\b(?:r?VV10|NL-vdW)\b/gi],
  ["XDM", /\bXDM\b/g],
  ["vdW-DF", /\b(?:optB86b-|optB88-|BEEF-)?vdW-DF2?\b/gi],
]);

const BASIS_PATTERNS = termList([
  ["PAW", /\bPAW\b|\bprojector[- ]+augmented[- ]+(?:plane[- ]+)?wave\b/gi],
  ["USPP", /\bUSPP\b|\bultrasoft\s+pseudo-?potential/gi],
  ["NC/ONCV", /\bONCV(?:PSP)?\b|\bnorm-conserving\b/gi],
  ["GTH", /(?<![-\w])GTH\b|\bGoedecker[-, ]+Teter[-, ]+(?:and\s+)?Hutter\b/g],
  [canonicalBasis, new RegExp(`(?<![\\w-])(?:${BASIS_SOURCE})(?![A-Za-z*(])`, "gi")],
]);

const POST_HF_PATTERNS = termList([
  ["CCSD(T)", /(?<!DLPNO-)\bCCSD\(T\)(?!\w)/gi],
  ["DLPNO-CCSD(T)", /\bDLPNO-CCSD\(T\d?\)(?!\w)/gi],
  ["CCSD", /\bCCSD\b(?!\(T)/g],
  ["MP2", /\b(?:RI-|SCS-|DF-)?MP2\b/g],
  ["CASSCF", /\bCASSCF\b/g],
  ["CASPT2", /\bCASPT2\b/g],
  ["NEVPT2", /\bNEVPT2\b/g],
  ["TD-DFT", /\bTD-?DFT\b/gi],
  ["GW/BSE", /(?<!\d\s?)\bG0?W0?\b(?=\s*(?:\+|\/|@|approx|calc|method|correct|quasi|level|band|gap))|\bG0W0\b|\bBSE\b(?=\s+(?:calculation|method|spectrum))/g],
  ["RPA", /\bRPA\b(?=\s+(?:correlation|energy|method|functional))/g],
  ["QMC", /\b(?:QMC|DMC|VMC|AFQMC)\b/g],
  ["DMRG", /\bDMRG\b/g],
]);

const FORCE_FIELD_PATTERNS = termList([
  ["UFF", /\bUFF\b(?!\s+radi)|\b[Uu]niversal\s+[Ff]orce\s*[Ff]ield\b/g],
  ["DREIDING", /\bDREIDING\b/gi],
  ["OPLS-AA", /\bOPLS(?:-AA|3e|4)?\b/gi],
  ["AMBER ff14SB/19SB", /(?:\b|(?<=amber))ff(?:14|19)SB/gi],
  ["AMBER ff99SB/ff03", /(?:\b|(?<=amber))ff(?:94|96|99|03)(?!\d)|\bAMBER-?\s?(?:94|96|99|03)(?!\d)/gi],
  ["GAFF/GAFF2", /\bGAFF2?\b/gi],
  ["CHARMM36", /\bCHARMM36m?\b/gi],
  ["CGenFF", /\bCGenFF\b/gi],
  ["TraPPE", /\bTraPPE(?:-UA|-EH)?\b/gi],
  ["ReaxFF", /\bReaxFF\b/gi],
  ["EAM/MEAM", /\bM?EAM\b/g],
  ["Tersoff", /\bTersoff\b/gi],
  ["Martini", /\bMartini\b(?=\s*(?:[23]\b|force|coarse|CG|model|bead))/gi],
  ["COMPASS", /\bCOMPASS(?:II|III)?\b/g],
  ["TIP3P", /\bTIP3P\b/gi],
  ["TIP4P", /\bTIP4P(?:-Ew|\/2005|\/Ice)?\b/gi],
  ["SPC/E", /\bSPC\/E\b/gi],
  ["SPC", /\bSPC\b(?!\/E)|\b[Ss]imple\s+[Pp]oint\s+[Cc]harge\b(?!\/|\s*(?:\(SPC\/E|extended))/g],
  ["ClayFF", /\bClayFF\b/gi],
  ["GROMOS", /\bGROMOS(?:\s?(?:43|45|53|54|87|96)[A-Za-z]?\d?)?\b(?!\s+(?:cluster|algorithm|method))/g],
  ["PCFF", /\bPCFF\b/g],
]);

const MLIP_PATTERNS = termList([
  ["MACE", /\bMACE(?:-MP|-OFF)?\b/g],
  ["NequIP", /\bNequIP\b/gi],
  ["DeePMD", /\bDeePMD(?:-kit)?\b|\bDeep\s+Potential\b/gi],
  ["Allegro", /\bAllegro\b(?=\s+(?:model|potential|MLIP|architecture))/g],
  ["GAP", /\bGAP\b(?=\s+(?:potential|interatomic|model))|\bGaussian\s+approximation\s+potential/g],
  ["ACE", /\bACE\b(?=\s+(?:potential|basis|model|MLIP))/g],
  ["CHGNet", /\bCHGNet\b/gi],
  ["M3GNet", /\bM3GNet\b/gi],
  ["MatterSim", /\bMatterSim\b/gi],
  ["SevenNet", /\bSevenNet\b/gi],
  ["AIMNet2", /\bAIMNet2\b/gi],
  ["ANI-2x", /\bANI-(?:1x|2x|1ccx)\b/gi],
  ["SchNet", /\bSchNet\b/gi],
  ["PaiNN", /\bPaiNN\b/gi],
  ["NEP", /\bNEP\b(?=\s+(?:potential|model|MLIP))/g],
  ["HDNNP", /\bHDNNP\b|\bBehler[- ]Parrinello\b/gi],
  ["MLIP/MTP", /\bMTP\b(?=\s+(?:potential|MLIP))|\bMLIPs?\b|\bmachine[- ]learn(?:ing|ed)\s+(?:interatomic\s+)?(?:potential|force\s*field)s?\b/g],
]);

const SOLVATION_PATTERNS = termList([
  ["PCM/IEFPCM", /(?<!C-)\b(?:IEF-?)?PCM\b/g],
  ["C-PCM", /\bC-?PCM\b/gi],
  ["SMD", /\bSMD\b/g, /solvat|solvent|implicit|continuum|溶剂/i],
  ["COSMO/COSMO-RS", /\bCOSMO(?:-RS)?\b/g],
  ["VASPsol", /\bVASPsol\b/gi],
  ["GBSA/PBSA", /\b(?:MM-)?(?:GB|PB)SA\b/gi],
  ["Explicit Water", /\bexplicit\s+(?:water|solvent|TIP3P|SPC\/E)\b/gi],
]);

const ENSEMBLE_PATTERNS = termList([
  ["NVT", /\bNVT\b|(?<!grand[- ])\bcanonical\s+(?:\(NVT\)\s+)?ensemble\b/g],
  ["NPT", /\bNPT\b|\bisothermal[- ]isobaric\b/g],
  ["NVE", /\bNVE\b|\bmicrocanonical\b/g],
  ["μVT / GCMC", /\bGCMC\b|µVT\b|\bgrand[- ]canonical\s+Monte\s+Carlo\b/gi],
  ["NpH", /\bNpH\b/g],
]);

const COUPLING = /thermostat|barostat|coupling|temperature|pressure|控温|控压|热浴/i;
const THERMOSTAT_PATTERNS = termList([
  ["Nosé-Hoover", /\bNos(?:e\u0301|[eé]|e\s?´)\s*[- ]\s*Hoover\b/gi],
  ["Berendsen", /\bBerendsen\b/g, COUPLING],
  ["Langevin", /\bLangevin\b/gi],
  ["V-rescale / Bussi", /\bv-rescale\b|(?<!sampling\s+through\s+)\bvelocity[- ]rescal(?:e|ing)\b/gi],
  ["V-rescale / Bussi", /\bBussi\b/g, COUPLING],
  ["Parrinello-Rahman", /\bParrinello[- ]+Rahman\b/gi],
  ["Andersen", /\bAndersen\b/g, COUPLING],
  ["CSVR", /\bCSVR\b/g],
  ["C-rescale", /\bC-rescale\b|\bstochastic\s+cell\s+rescaling\b/gi],
]);

const ENHANCED_SAMPLING_PATTERNS = termList([
  ["NEB / CI-NEB", /\b(?:CI-)?NEB\b|\bnudged[- ]+elastic[- ]+band\b/gi],
  ["Metadynamics", /\bmetadynamics\b|\bWT-MetaD\b/gi],
  ["Umbrella Sampling", /\bumbrella\s+sampling\b|\bWHAM\b/gi],
  ["Thermodynamic Integration", /\bthermodynamic\s+integration\b|\bTI\b(?=\s+free\s+energy)/gi],
  ["FEP", /\bfree\s+energy\s+perturbation\b/gi],
  ["FEP", /\bFEP\b/g, /free\s+energ|perturb|alchem|自由能/i],
  ["Replica Exchange / REMD", /\bREMD\b|\breplica[- ]exchange\b/gi],
  [
    "AIMD",
    /\bAIMD\b|\b(?:ab[- ]initio|first[- ]principles?|Born[- ]Oppenheimer|Car[- ]Parrinello|DFT(?:-based)?)\s+(?:molecular\s+dynamics|MD)\b|\bBOMD\b|第一性原理分子动力学|从头算分子动力学/gi,
  ],
  ["Dimer Method", /\bdimer\s+method\b/gi],
]);

function detectTerms(paper: PaperSource, patterns: TermPattern[]): DetectedTerm[] {
  const found = new Map<string, Span[]>();
  for (const p of patterns) {
    for (const hit of statements(paper, p.re)) {
      const ctxSlice = paper.text.slice(Math.max(0, hit.start - 90), hit.end + 90);
      if (p.context && !p.context.test(ctxSlice)) continue;
      const name = typeof p.name === "string" ? p.name : p.name(hit.match[0]);
      // Microsolvation explicit water molecules inside a continuum (SMD/PCM) cavity are not bulk explicit-water MD solvation.
      if (
        name === "Explicit Water" &&
        /(?:\b(?:a\s+few|several|one|two|three|four|five|six|\d{1,2})\s+explicit\s+water\s+molecules?\b|mixed\s+explicit\s*\/\s*(?:continuum|implicit)|explicit\s+water\s+molecules?[^.;]{0,90}(?:\bSMD\b|\bPCM\b|\bCOSMO\b))/i.test(
          paper.text.slice(Math.max(0, hit.start - 110), hit.end + 110)
        )
      ) {
        continue;
      }
      const spans = found.get(name) ?? [];
      if (!spans.some(s => s.start === hit.start)) spans.push(hit);
      found.set(name, spans);
    }
  }
  const inMethods = (spans: Span[]) => spans.some(s => paper.locator.source(s.start).includes("Methods"));
  const methodsNameOne = Array.from(found.values()).some(inMethods);
  const onlyIntroduced = (spans: Span[]) =>
    paper.hasMethods && spans.every(s => paper.locator.source(s.start).includes("Introduction"));
  return Array.from(found, ([name, spans]) => ({
    name,
    count: spans.length,
    evidence: bestQuote(paper, spans),
    // A method compared at length in the results was probably used as well.
    ...((methodsNameOne && spans.length <= 3 && !inMethods(spans)) || onlyIntroduced(spans) ? { mentionOnly: true } : {}),
  })).sort((a, b) => Number(Boolean(a.mentionOnly)) - Number(Boolean(b.mentionOnly)) || b.count - a.count);
}

/** Drop a vague label when the paper also gives the precise one. */
function preferSpecific(terms: DetectedTerm[], vague: string, specific: RegExp): DetectedTerm[] {
  return terms.some(t => specific.test(t.name)) ? terms.filter(t => t.name !== vague) : terms;
}

interface Reading extends Span {
  value: number;
}

function uniqueNumbers(readings: Reading[]): number[] {
  return Array.from(new Set(readings.map(r => Number(r.value.toPrecision(5))))).sort((a, b) => a - b);
}

function within(readings: Reading[], min: number, max: number): Reading[] {
  return readings.filter(r => Number.isFinite(r.value) && r.value >= min && r.value <= max);
}

/** Group 1 is the number, group 2 the unit. */
function readNumbers(
  text: string,
  re: RegExp,
  convert: (n: number, unit: string) => number = n => n
): Reading[] {
  return Array.from(text.matchAll(re), m => ({
    value: convert(Number(m[1].replace(/,/g, "")), (m[2] ?? "").toLowerCase()),
    start: m.index!,
    end: m.index! + m[0].length,
  }));
}

const lastEnd = (text: string, re: RegExp) =>
  Array.from(text.matchAll(new RegExp(re.source, re.flags.replace("g", "") + "g"))).reduce(
    (end, m) => m.index! + m[0].length,
    -1
  );

const toAngstrom = (n: number, unit: string) => (unit === "nm" ? n * 10 : n);

/** Text before and after a span, cut at the limits of its sentence. */
function around(text: string, span: Span, before: number, after: number): [string, string] {
  const sentence = sentenceSpan(text, span.start);
  return [
    text.slice(Math.max(sentence.start, span.start - before), span.start),
    text.slice(span.end, Math.max(span.end, Math.min(sentence.end, span.end + after))),
  ];
}

// ---------- Cutoffs ----------

const ENERGY_CUE = /cut[- ]?offs?|charge\s+densit\w+\s+(?:was|were)\s+set\s+to|截断能|能量截断|encut|ecutwfc|ecutrho|\be_?cut\b|plane[- ]?waves?/i;
const ENERGY_CUE_AFTER =
  /^\s*(?:\([^)]{0,20}\)\s*)?(?:(?:for|as|was\s+used\s+(?:as|for))\s+(?:the\s+)?)?(?:(?:kinetic|energy|plane[- ]?wave|basis(?:[- ]set)?|wave[- ]?function|charge|density)\s+)*(?:cut[- ]?off|截断|plane[- ]?wave)/i;
const DENSITY = /ecutrho|(?:charge|electron(?:ic)?)\s+densit|\bdensity\b(?!\s+functional)|augmentation|multi-?grid|\bgrid\b/i;
const WAVE = /kinetic|wave[- ]?functions?|plane[- ]?waves?/i;
/** CP2K's REL_CUTOFF maps Gaussians to grids. It is not a plane-wave cutoff. */
const RELATIVE = /rel_?cut|relative\s+(?:energy\s+)?cut/i;
const DENSITY_AFTER =
  /^\s*(?:cut[- ]?offs?\s*)?(?:(?:for|of|in)\s+)?(?:the\s+)?(?:(?:electron(?:ic)?|charge|augmentation|auxiliary)\s+)*(?:densit|augmentation|multi-?grid)/i;
const WAVE_AFTER = /^\s*(?:cut[- ]?offs?\s*)?(?:for|of)\s+(?:the\s+)?(?:kinetic|wave|plane|orbital)/i;

function readEnergyCutoffs(text: string, cp2k: boolean) {
  const ev: Reading[] = [];
  const ry: Reading[] = [];
  const densityRy: Reading[] = [];
  const add = (value: number, unit: string, density: boolean, span: Span) => {
    const perRy = /^ev/i.test(unit) ? 1 / 13.605693 : /^h/i.test(unit) ? 2 : 1;
    const inRy = value * perRy;
    if (density || (!/^ev/i.test(unit) && (inRy > 200 || (cp2k && inRy >= 200)))) {
      densityRy.push({ value: inRy, ...span });
    } else if (/^ev/i.test(unit)) ev.push({ value, ...span });
    else ry.push({ value: inRy, ...span });
  };
  // "45 and 450 Ry for the wavefunctions and charge density"
  const paired: Span[] = [];
  const pairs =
    /(?<![\d.])(\d{2,4}(?:\.\d+)?)\s*(?:Ry\s*|eV\s*)?(?:and|\/|,)\s*(\d{2,4}(?:\.\d+)?)\s*(Ry|eV)\b(?=[^.;]{0,50}wave[^.;]{0,40}densit)/g;
  for (const m of Array.from(text.matchAll(pairs))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    if (!ENERGY_CUE.test(around(text, span, 90, 0)[0])) continue;
    paired.push(span);
    const [low, high] = [Number(m[1]), Number(m[2])].sort((a, b) => a - b);
    add(low, m[3], false, span);
    add(high, m[3], true, span);
  }
  // "The plane-wave and charge density cut-offs were set to 70 and 560 Ry"
  const announced =
    /(?:wave|kinetic)[^.;\d]{0,40}densit[^.;\d]{0,60}(\d{2,4}(?:\.\d+)?)\s*(?:Ry\s*|eV\s*)?(?:and|\/|,)\s*(\d{2,4}(?:\.\d+)?)\s*(Ry|eV)\b/g;
  for (const m of Array.from(text.matchAll(announced))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    if (!/cut[- ]?off/i.test(m[0]) || paired.some(p => span.start < p.end && span.end > p.start)) continue;
    paired.push(span);
    add(Number(m[1]), m[3], false, span);
    add(Number(m[2]), m[3], true, span);
  }
  // "CUTOFF and REL_CUTOFF were 350 and 35 Ry"
  const withRelative =
    /cut[- ]?off\s+and\s+(?:the\s+)?(?:rel_?cutoff|relative\s+cut[- ]?off)[^.;\d]{0,40}(\d{2,4})\s*(?:Ry\s*)?and\s*\d{2,3}\s*Ry\b/gi;
  for (const m of Array.from(text.matchAll(withRelative))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    paired.push(span);
    add(Number(m[1]), "Ry", true, span);
  }
  // No minus sign in front: neither an energy nor the end of a tested range.
  const numbers = new RegExp(
    `(?<![\\w.,-])(\\d{1,2},\\d{3}|\\d{2,4}(?:\\.\\d+)?)\\s*(eV|Ry(?:dbergs?)?|Ha(?:rtrees?)?)${CITED_UNIT}(?!\\s*\\/)`,
    "g"
  );
  for (const m of Array.from(text.matchAll(numbers))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    if (paired.some(p => span.start < p.end && span.end > p.start)) continue;
    const [before, after] = around(text, span, 70, 50);
    if (!ENERGY_CUE.test(before) && !ENERGY_CUE_AFTER.test(after)) continue;
    // The ends of a tested range, not the value in use.
    if (/\d\s*(?:eV|Ry)?\s*to\s*$|\bfrom\s*$/.test(before)) continue;
    const local = before.split(/\d\s*(?:eV|Ry|Ha)\b/).pop()!;
    if (RELATIVE.test(local) || /^\s*relative/i.test(after)) continue;
    // "wavefunctions and charge density were expanded to a kinetic-energy cutoff": the last word counts.
    const aboutDensity = lastEnd(local, DENSITY) > lastEnd(local, WAVE);
    const density = DENSITY_AFTER.test(after) || (!WAVE_AFTER.test(after) && aboutDensity);
    add(Number(m[1].replace(",", "")), m[2], density, span);
  }
  return {
    ev: within(ev, 100, 5000),
    ry: within(ry, 10, 500),
    densityRy: within(densityRy, 20, 10_000),
  };
}

// ---------- k-point meshes ----------

function readMeshes(text: string): Array<Span & { mesh: string }> {
  const out: Array<Span & { mesh: string }> = [];
  for (const m of Array.from(text.matchAll(/(?<![\w.×])(\d{1,2})\s*[x×]\s*(\d{1,2})\s*[x×]\s*(\d{1,2})(?![\w.])/gi))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    const [before, after] = around(text, span, 90, 60);
    // The product may instead describe a supercell, a box or an FFT grid.
    if (/^\s*\)?\s*(?:conventional\s+|primitive\s+)?(?:super-?\s?cells?|unit\s+cells?|cells?\b|slabs?|surfaces?|box|超胞|晶胞|Å|nm|angstrom|FFT)/i.test(after)) continue;
    if (/(?:super-?\s?cells?|\bbox|\bslabs?|超胞|FFT\s+grid)\s*(?:\(|of|with|size|dimensions?|=|:|was|is|为|\s)*$/i.test(before)) continue;
    if (/\bfrom\s*$/i.test(before) || /interpolat|\bq-?\s?(?:point|mesh|grid)/i.test(before.slice(-40) + after.slice(0, 40))) continue;
    const cue = /k[- ]?(?:point|mesh|grid|space|sampl)|monkhorst|brillouin|kpoints|k\s*点|(?:gamma|Γ)[- ]?(?:cent|point)|\bmesh/i;
    if (!cue.test(before) && !cue.test(after)) continue;
    out.push({ ...span, mesh: `${m[1]}×${m[2]}×${m[3]}` });
  }
  return out;
}

// ---------- Molecular dynamics ----------

const MD_CUE =
  /molecular\s+dynamics|\b(?:AI|BO)?MD\b|\bN[VP]T\b|\bNVE\b|simulat|trajector|equilibrat|production|\bruns?\b|\btotal|分子动力学|模拟|生产|平衡|轨迹/i;
const NOT_A_LENGTH_BEFORE =
  /(?:\bevery|\bintervals?|\blifetimes?|\bresidence|\brelaxation|\bcoupling|\bconstants?|\bdamping|τ|\btau|\bdecay|\bcorrelation|\blag|\bblocks?|\bstride|\bfrequency|\bspacing|\btime\s*scales?|\bdelay|\bpulse|间隔|每)[^,;]{0,25}$|(?:\bbeyond|\buntil|\blast|\bfinal|\bfirst|\binitial|\bat|(?<!\d)0(?:\.0)?\s*(?:ps|ns)?\s*(?:-|to)|\bsteps?(?:\s+of|\s*=|\s*:)?|步长)\s*$/i;
const NOT_A_LENGTH_AFTER =
  /^\s*(?:time\s+)?(?:intervals?|relaxation|coupling|constants?|damping|lifetimes?|(?:trajectory\s+)?(?:segments?|blocks?|windows?)|pulses?|delays?|(?:integration\s+)?(?:time\s*)?-?steps?)\b/i;
const RUN_LENGTH = new RegExp(`(?<![\\w.])(\\d+(?:\\.\\d+)?)(?:\\s*|-)(ps|ns|µs|us)${CITED_UNIT}`, "g");
const EQUILIBRATION = /equilibrat|(?<!un)restrain|anneal|\bheat(?:ed|ing)|\bwarm|thermali[sz]|pre-?run|平衡|升温|退火/gi;
const PRODUCTION = /production|sampl|collect|\btotal|(?<!equilibrat(?:ion|ing)\s)(?<!equilibrium\s)\bruns?\b|生产|采样|总/gi;
const CLAUSE = /[,;:，；：]|\bfollowed\s+by\b|\bthen\b|\bbefore\b|\bprior\s+to\b|\bafter\b/i;

const firstStart = (text: string, re: RegExp) => Array.from(text.matchAll(re))[0]?.index ?? -1;

function readRunLengths({ text, locator }: PaperSource) {
  const production: Reading[] = [];
  const equilibration: Reading[] = [];
  let sentenceStart = -1;
  let previous: Reading[] = production;
  let inherited: Reading | undefined;
  for (const m of Array.from(text.matchAll(RUN_LENGTH))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    const sentence = sentenceSpan(text, span.start);
    if (sentence.start !== sentenceStart) {
      sentenceStart = sentence.start;
      previous = production;
    }
    if (!MD_CUE.test(text.slice(sentence.start, sentence.end))) continue;
    const before = text.slice(sentence.start, span.start).split(CLAUSE).pop()!;
    const after = text.slice(span.end, sentence.end).split(CLAUSE)[0];
    if (NOT_A_LENGTH_BEFORE.test(before) || NOT_A_LENGTH_AFTER.test(after)) continue;
    // "188.0-191.2 ns" is a window in a trajectory.
    if (/\d\s*-\s*$/.test(before) && !/^\s*(?:long|simulation|traject|runs?\b|production)/i.test(after)) continue;
    // "After 6 ns the RMSD is stable" names a moment, "after 2 ns of heating" a run.
    if (/\bafter\s*$/i.test(text.slice(sentence.start, span.start)) && !/^\s*(?:of\b|equilib|heat|anneal)/i.test(after)) continue;
    // "reached equilibrium after approximately 100 to 200 ns" reports convergence timing, not trajectory duration.
    if (/\b(?:reached|attained|achieved)\s+equilibri\w*\s+after\b[^.;]{0,60}$/i.test(text.slice(sentence.start, span.start))) continue;
    // The nearest cue in the clause decides; without one, the previous run does.
    const distance = (re: RegExp) => {
      const left = lastEnd(before.slice(-60), re) + Math.max(0, before.length - 60);
      const right = firstStart(after.slice(0, 40), re);
      return Math.min(!before.slice(-60).match(re) ? Infinity : before.length - left, right < 0 ? Infinity : right + 0.5);
    };
    const toEq = distance(EQUILIBRATION);
    const toProd = distance(PRODUCTION);
    const fullBefore = text.slice(sentence.start, span.start);
    const stageTransition =
      toEq === Infinity &&
      toProd === Infinity &&
      previous === equilibration &&
      /\b(?:followed\s+by|then)\b/i.test(fullBefore.slice(-80));
    let list =
      stageTransition
        ? production
        : toEq === Infinity && toProd === Infinity
          ? previous
          : toEq < toProd
            ? equilibration
            : production;
    const nextSent = text.slice(sentence.end, Math.min(text.length, sentence.end + 140)).trim();
    if (
      list === production &&
      toProd === Infinity &&
      /^(?:Equilibration|Thermalization)\s+(?:was|were|is)\s+(?:confirmed|verified|assessed|achieved|checked|monitored)/i.test(nextSent)
    ) {
      list = equilibration;
    }
    previous = list;
    const n = Number(m[1]);
    const reading = { value: m[2] === "ps" ? n / 1000 : m[2] === "ns" ? n : n * 1000, ...span };
    if (list === equilibration && toEq === Infinity && !/Equilibration\s+(?:was|were|is)/i.test(nextSent)) inherited = reading;
    list.push(reading);
  }
  // "Equilibrated for 9 ps (NPT), followed by 10 ps (NVT)" and nothing else: the last part is the run.
  if (!production.length && inherited) {
    production.push(inherited);
    equilibration.splice(equilibration.indexOf(inherited), 1);
  }
  // Results sections name moments ("reoriented at 44 ns"); the methods give the run length.
  const stated = (list: Reading[]) => {
    const methods = list.filter(r => locator.source(r.start).includes("Methods"));
    return methods.length ? methods : list;
  };
  return {
    production: within(stated(production), 0.001, 1_000_000),
    equilibration: within(stated(equilibration), 0.001, 1_000_000),
  };
}

/** "a time step of 0.5 or 1 fs", "1 fs or 10 fs timesteps" */
function readTimesteps(text: string): Reading[] {
  const step = "(?:time\\s*-?\\s*steps?|integration\\s+(?:time\\s*)?(?:steps?|intervals?))";
  const list = "((?:\\d+(?:\\.\\d+)?\\s*(?:fs\\s*)?(?:,|and|or|\\/)\\s*)*\\d+(?:\\.\\d+)?)[\\s-]*(fs|ps)";
  const out: Reading[] = [];
  for (const re of [
    new RegExp(`(?:${step}|步长|\\bdt\\s*=)[^.\\n\\d]{0,30}(?<![\\d.])${list}${CITED_UNIT}`, "gi"),
    new RegExp(`(?<![\\d.])${list}\\s+(?:MD\\s+)?${step}`, "gi"),
  ]) {
    for (const m of Array.from(text.matchAll(re))) {
      for (const n of m[1].match(/\d+(?:\.\d+)?/g) ?? []) {
        out.push({ value: Number(n) * (m[2].toLowerCase() === "ps" ? 1000 : 1), start: m.index!, end: m.index! + m[0].length });
      }
    }
  }
  return out;
}

const TEMPERATURE = new RegExp(
  "(?<![\\w.])((?:\\d{2,4}(?:\\.\\d+)?\\s*(?:K\\s*)?(?:,\\s*(?:and\\s+)?|and\\s+|or\\s+|to\\s+|-\\s*))*)" +
    `(\\d{2,4}(?:\\.\\d+)?)\\s*K${CITED_UNIT}(?!\\s*-?\\s*points?)`,
  "g"
);
const SIMULATED = /molecular\s+dynamics|\b(?:AI|BO)?MD\b|simulat|\bN[VP]T\b|thermostat|equilibrat|monte\s+carlo|\bGCMC\b|trajector|模拟|分子动力学/i;
const MEASURED = /\bBET\b|diffraction|\bXRD\b|calorimet|\bmeasured\b|experiment|N2\s+(?:adsorption|isotherm)|实验测/i;

function readTemperatures({ text, locator }: PaperSource) {
  const all: Reading[] = [];
  const simulated: Reading[] = [];
  for (const m of Array.from(text.matchAll(TEMPERATURE))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    // "20 Cl, 14 K and 6 Na" counts potassium atoms.
    if (/^,?\s*(?:and\s+)?\d+\s+[A-Z][a-z]?\b/.test(text.slice(span.end, span.end + 20))) continue;
    if (/\d\s+[A-Z][a-z]?,?\s+(?:and\s+)?$/.test(text.slice(Math.max(0, span.start - 14), span.start))) continue;
    const values = [...(m[1].match(/\d+(?:\.\d+)?/g) ?? []), m[2]].map(Number);
    const readings = within(values.map(value => ({ value, ...span })), 1, 10_000);
    all.push(...readings);
    const sentence = sentenceSpan(text, span.start);
    const words = text.slice(sentence.start, sentence.end);
    const prefix = text.slice(Math.max(sentence.start, span.start - 20), span.start);
    // Threshold comparisons in Results ("For T > 100 K") are not simulation temperature points.
    if (/(?:[><≥≤≳≲]|above|below|exceeding|over|under)\s*$/i.test(prefix)) continue;
    if (SIMULATED.test(words) && !MEASURED.test(words)) {
      simulated.push(...readings);
    }
  }
  const simMethods = simulated.filter(r => locator.source(r.start).includes("Methods"));
  return { all, simulated: simMethods.length ? simMethods : simulated };
}

/** A docking search box is not a periodic cell. */
const DOCKING = /\bdock|search\s+(?:box|space)|grid\s+(?:box|cent)|\bVina\b|cent(?:er|re)d\s+(?:on|at)|active\s+site|binding\s+(?:site|pocket)|对接/i;

function readBoxLengths(text: string): Reading[] {
  const out: Reading[] = [];
  const triple =
    /(?<![\w.])(\d+(?:\.\d+)?)\s*(?:Å|nm)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:Å|nm)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(Å|angstroms?|nm)/gi;
  const spans: Span[] = [];
  for (const m of Array.from(text.matchAll(triple))) {
    const span = { start: m.index!, end: m.index! + m[0].length };
    spans.push(span);
    // "cell" alone usually means the crystallographic cell of a DFT model.
    if (!/\bbox\b|simulation\s+cell|盒子/i.test(around(text, span, 60, 30).join(" "))) continue;
    if (DOCKING.test(around(text, span, 200, 120).join(" "))) continue;
    for (const side of [m[1], m[2], m[3]]) {
      out.push({ value: toAngstrom(Number(side), m[4].toLowerCase()), ...span });
    }
  }
  const single =
    /(?:box\s+(?:size|length|dimension|edge|side)s?|cubic\s+box|cell\s+length|盒子?边长|晶胞边长)(?:(?!layer|distance|buffer|padding|margin|between|at\s+least|from)[^.\n]){0,35}?(\d+(?:\.\d+)?)\s*(Å|angstrom|nm\b)/gi;
  for (const r of readNumbers(text, single, toAngstrom)) {
    if (!spans.some(s => r.start < s.end && r.end > s.start)) out.push(r);
  }
  for (const r of readNumbers(text, /(?<![\d.])(\d+(?:\.\d+)?)\s*(Å|angstrom|nm)\s+(?:per\s+side|(?:on|along)\s+(?:a|each)\s+side|in\s+(?:edge\s+)?length)\b/gi, toAngstrom)) {
    if (/\bbox\b|盒子/i.test(around(text, r, 90, 40).join(" "))) out.push(r);
  }
  return within(out, 5, 500);
}

function readNonbondedCutoffs(text: string): Reading[] {
  const found = readNumbers(
    text,
    /(?:cut[- ]?off|截断半径|r_?cut|cut[- ]?off\s+radius|non[- ]?bonded\s+cutoff|lj\s+cutoff)[^.\n\d]{0,35}(\d+(?:\.\d+)?)\s*(Å|angstrom|nm\b)/gi,
    toAngstrom
  ).concat(readNumbers(text, /(?<![\d.])(\d+(?:\.\d+)?)\s*(Å|angstrom|nm)\s+cut[- ]?off/gi, toAngstrom));
  found.push(...readNumbers(text, /(?:truncated|cut\s+off)\s+(?:at|beyond)\s+(?:a\s+distance\s+of\s+)?(\d+(?:\.\d+)?)\s*(Å|angstrom|nm\b)/gi, toAngstrom));
  // Hydrogen-bond criteria and descriptor radii are not pair-potential cutoffs.
  const other = /hydrogen[- ]?bond|\bH-bond|descriptor|message|neighbou?r|\bgraph|smooth|\bMACE\b|NequIP|\bSOAP\b|coordination|\bD3\b|\bRDF\b|\bradial\s+cut|\bRMSD\b|cluster|contact|solvation\s+(?:shell|environment)/i;
  const descriptor = /\bSOAP\b|\bkernel|sparse\s+point|descriptor/i;
  return within(
    found.filter(r => !other.test(around(text, r, 60, 30).join(" ")) && !descriptor.test(around(text, r, 320, 320).join(" "))),
    3,
    40
  );
}

// ---------- Versions, levels of theory, solvents ----------

/** Integers that are versions, not citation numbers glued to the name. */
const MAJOR_VERSION: Record<string, RegExp> = {
  VASP: /^[56]$/,
  Gaussian: /^(?:03|09|16)$/,
  ORCA: /^[3-6]$/,
  "Quantum ESPRESSO": /^[67]$/,
  CP2K: /^(?:[5-9]|20[12]\d)$/,
  LAMMPS: /^20[12]\d$/,
  GROMACS: /^(?:5|20[12]\d)$/,
  AMBER: /^[12]\d$/,
  OpenMM: /^[78]$/,
  CRYSTAL: /^(?:09|14|17|23)$/,
  RASPA: /^[23]$/,
};

/** "GROMACS 2018.167" is 2018.1 with reference 67: minor versions have one digit. */
function withoutCitation(name: string, version: string): string {
  if (name === "Gaussian") return version.replace(/^(\d\d)[WM]$/i, "$1");
  // "GROMACS 202264" is 2022 with reference 64, "AMBER 20.13" is 20 with reference 13.
  if (name === "GROMACS" && /^20[12]\d{3,4}$/.test(version)) return version.slice(0, 4);
  if (name === "AMBER") return version.replace(/^(\d\d)\.\d\d$/, "$1");
  const m = /^(\d+\.\d(?:\.\d)?)\d{1,3}$/.exec(version);
  return m && !/^(?:NAMD|CASTEP)$/.test(name) ? m[1] : version;
}

function readVersions(paper: PaperSource, software: DetectedTerm[]) {
  const found = new Map<string, Span>();
  for (const { name } of software) {
    for (const pattern of SOFTWARE_PATTERNS.filter(p => p.name === name)) {
      for (const hit of Array.from(paper.text.matchAll(pattern.re))) {
        // Restart at the bare name: the pattern may already include "16".
        const start = hit.index!;
        const bare = /\d+[WM]?$/.exec(hit[0]);
        const from = start + hit[0].length - (bare && name !== "CP2K" && name !== "DMol3" ? bare[0].length : 0);
        const m = new RegExp(
          "^(?:\\s+(?:simulation|packages?|code|software|program|suite|molecular\\s+dynamics))*[\\s,.()/-]*" +
            "(version|ver\\.?|v\\.?|release|rev(?:ision)?\\.?)?\\s*" +
            `(\\d{1,2}\\s?${MONTH}\\s?\\d{4}|\\d{1,6}(?:\\.\\d+)*[a-z]?\\d?)(?:dev|beta|alpha|rc\\d?)?(?![\\w%°-]|\\s*(?:eV|Ry|K|Å|nm|fs|ps|ns)\\b)`,
          "i"
        ).exec(paper.text.slice(from, from + 70));
        if (!m) continue;
        const version = withoutCitation(name, m[2]);
        const plausible =
          Boolean(m[1]) ||
          /[a-z]/i.test(version) ||
          (/^\d{1,4}\.\d/.test(version) && !/^\d{1,3}\.0\d/.test(version)) ||
          Boolean(MAJOR_VERSION[name]?.test(version));
        if (!plausible) continue;
        const label = `${name} ${version}`;
        if (!found.has(label)) found.set(label, { start, end: from + m[0].length });
      }
    }
  }
  return found;
}

const FUNCTIONAL_SOURCE = FUNCTIONALS.map(f => `(?:${f.re.source})`).join("|");
const DISPERSION_SUFFIX = "(?:\\s*[-/]?\\s*G?D[234](?:\\s*\\(?\\s*(?:BJ|0)\\s*\\)?)?)?";

/** "B3LYP/6-31G(d)" states a functional together with its own basis set. */
function readLevels(paper: PaperSource) {
  const levels: Array<Span & { method: string; basis: string; geometry: boolean }> = [];
  const read = (re: RegExp) => {
    for (const hit of statements(paper, re)) {
      const method = functionalInfo(hit.match[1])?.name;
      const basis = canonicalBasis(hit.match[2]);
      if (!method || levels.some(l => l.method === method && l.basis === basis)) continue;
      const geometry = /\/\/\s*[ωw]?$/.test(paper.text.slice(Math.max(0, hit.start - 4), hit.start));
      levels.push({ method, basis, geometry, start: hit.start, end: hit.end });
    }
  };
  read(new RegExp(`(${FUNCTIONAL_SOURCE})${DISPERSION_SUFFIX}(?:\\([^)]{0,30}\\))?\\s*\\/\\s*(${BASIS_SOURCE})(?![A-Za-z*(])`, "g"));
  if (!levels.length) {
    read(new RegExp(`(${FUNCTIONAL_SOURCE})(?:(?!${FUNCTIONAL_SOURCE})[^;/]){0,110}?(?<![\\w-])(${BASIS_SOURCE})(?![A-Za-z*(])`, "g"));
  }
  // In "A//B" the geometry was optimised with B.
  return levels.sort((a, b) => Number(b.geometry) - Number(a.geometry));
}

function readSolvents(paper: PaperSource): Array<Span & { name: string }> {
  const out: Array<Span & { name: string }> = [];
  for (const hit of statements(paper, /\b(?:SMD|(?:IEF-?|C-?)?PCM|COSMO)\b|(?:implicit|continuum)\s+solv/g)) {
    const sentence = sentenceSpan(paper.text, hit.start);
    const words = paper.text.slice(sentence.start, sentence.end);
    for (const s of SOLVENTS) {
      const m = new RegExp(`(?<![\\w-])(?:${s.re})(?![\\w-])`, "i").exec(words);
      if (m && !out.some(o => o.name === s.name)) {
        out.push({ name: s.name, start: sentence.start + m.index, end: sentence.start + m.index + m[0].length });
      }
    }
  }
  return out;
}

function extractOpenScienceLinks(text: string): string[] {
  const re =
    /https?:\/\/(?:github\.com|gitlab\.com|zenodo\.org|figshare\.com|osf\.io|nomad-lab\.eu|materialsproject\.org|ccdc\.cam\.ac\.uk|rcsb\.org|doi\.org\/10\.5281|huggingface\.co|archive\.materialscloud\.org)[^\s)\],;"'<>]*/gi;
  const matches = text.match(re) ?? [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;]+$/, "")))).slice(0, 15);
}

function extractNumericHints(text: string): ExtractedNumericHint[] {
  const re =
    /(?<![\w.+−-])([+−-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+−-]?\d+)?)\s*(eV\/(?:angstrom|[ÅA])|eV|meV|kcal\/mol|kJ\/mol|Hartree|Eh|Ry|fs|ps|ns|µs|us|K|bar|atm|GPa|Å|angstrom|nm|mmol\/g|cm-1|cm⁻¹)(?![a-z])/gi;
  const hints: ExtractedNumericHint[] = [];
  const seen = new Set<string>();
  for (const m of Array.from(text.matchAll(re))) {
    if (hints.length >= 60) break;
    const rawValue = m[1];
    const unit = m[2];
    const value = Number(rawValue.replace(/−/g, "-"));
    if (!Number.isFinite(value)) continue;
    const idx = m.index ?? 0;
    const ctx = text.slice(Math.max(0, idx - 32), Math.min(text.length, idx + m[0].length + 32)).replace(/\s+/g, " ").trim();
    const key = `${rawValue}|${unit.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const lowerUnit = unit.toLowerCase();
    const lowerCtx = ctx.toLowerCase();
    let category: ExtractedNumericHint["category"] = "other";
    if (/cutoff|encut|planewave|plane-wave/.test(lowerCtx) && (lowerUnit === "ev" || lowerUnit === "ry")) {
      category = "cutoff";
    } else if (lowerUnit.startsWith("ev/") || /converg|threshold|force/.test(lowerCtx)) {
      category = "convergence";
    } else if (lowerUnit === "fs") {
      category = "timestep";
    } else if (["ps", "ns", "µs", "us"].includes(lowerUnit)) {
      category = "duration";
    } else if (lowerUnit === "k") {
      category = "temperature";
    } else if (["bar", "atm", "gpa"].includes(lowerUnit)) {
      category = "pressure";
    } else if (["å", "angstrom", "nm"].includes(lowerUnit)) {
      category = "distance";
    } else if (["ev", "mev", "kcal/mol", "kj/mol", "hartree", "eh", "ry"].includes(lowerUnit)) {
      category = "energy";
    }

    hints.push({ value, rawValue, unit, context: ctx, category });
  }
  return hints;
}

const PLANE_WAVE_CODES = /^(?:VASP|Quantum ESPRESSO|CASTEP|ABINIT)$/;
const FIXED_CHARGE = /^(?:UFF|DREIDING|OPLS|AMBER|GAFF|CHARMM36|CGenFF|TraPPE|COMPASS|TIP3P|TIP4P|SPC\/E|ClayFF|GROMOS|PCFF)/;

export function scanCompChemPaper(rawText: string): CompChemPreScan {
  const paper = preparePaper(rawText);
  const { text } = paper;
  const evidence: NonNullable<CompChemPreScan["evidence"]> = {};
  const enough = text.length < 6000 ? 1 : 3;
  const cite = (key: string, spans: Span[]) => {
    const quote = bestQuote(paper, spans);
    if (quote) evidence[key] = quote;
  };
  const flag = (key: string, re: RegExp): boolean => {
    const hits = statements(paper, re);
    cite(key, hits);
    return hits.length > 0;
  };
  /** In a full paper a passing remark is not a topic. */
  const topic = (key: string, re: RegExp): boolean => {
    const hits = statements(paper, re);
    if (hits.length < enough) return false;
    cite(key, hits);
    return true;
  };
  const numbers = (key: string, readings: Reading[]): number[] => {
    cite(key, readings);
    return uniqueNumbers(readings);
  };

  const software = detectTerms(paper, SOFTWARE_PATTERNS);
  const functionals = preferSpecific(detectTerms(paper, FUNCTIONAL_PATTERNS), "HSE (unspecified)", /^HSE0/);
  const rawDispersion = detectTerms(paper, DISPERSION_PATTERNS);
  // Collapse "D3 (unspecified)" into D3(BJ)/D3(0) only when it is not separately used in Methods.
  const d3Unspec = rawDispersion.find(d => d.name === "D3 (unspecified)");
  const hasSpecificD3 = rawDispersion.some(d => /^D3\(/.test(d.name));
  const keepUnspecD3 =
    Boolean(d3Unspec) &&
    hasSpecificD3 &&
    Boolean(d3Unspec!.evidence?.source.includes("Methods")) &&
    !d3Unspec!.mentionOnly;
  const dispersion = keepUnspecD3
    ? rawDispersion
    : preferSpecific(rawDispersion, "D3 (unspecified)", /^D3\(/);
  const basisSets = detectTerms(paper, BASIS_PATTERNS);
  const forceFields = detectTerms(paper, FORCE_FIELD_PATTERNS);
  const enhancedSampling = detectTerms(paper, ENHANCED_SAMPLING_PATTERNS);
  const has = (name: RegExp) => software.some(s => name.test(s.name));

  const cutoffs = readEnergyCutoffs(text, has(/^CP2K$/));
  const lengths = readRunLengths(paper);
  const temperatures = readTemperatures(paper);
  const meshes = readMeshes(text);
  const versions = readVersions(paper, software);
  const levels = readLevels(paper);
  const solvents = readSolvents(paper);
  cite("mdTemperatureKValues", temperatures.simulated);
  cite("kPointMeshes", meshes);
  cite("softwareVersions", Array.from(versions.values()));
  cite("levelsOfTheory", levels);
  cite("solvents", solvents);

  const timesteps = within(readTimesteps(text), 0.05, 50);
  const vacuum = within(
    readNumbers(text, /(?:vacuum|真空层?)[^.\n\d]{0,45}(\d+(?:\.\d+)?)\s*(Å|angstrom|nm\b)/gi, toAngstrom).concat(
      readNumbers(text, /(?<![\d.])(\d+(?:\.\d+)?)[\s-]*(Å|angstrom|nm)[\s-]+(?:(?:thick|wide|of|的)\s+)?(?:vacuum|真空)/gi, toAngstrom)
    ),
    3,
    100
  );
  const hubbard = within(
    readNumbers(
      text,
      /(?<![\w])U(?:_?\s?eff|\s*-\s*J)?\s*(?:\([^)]{0,20}\)\s*)?(?:values?\s*)?(?:=|:|of|is|was\s+set\s+to|were\s+set\s+to|set\s+to)\s*(\d+(?:\.\d+)?)\s*(eV)\b/g
    ).concat(readNumbers(text, /\bHubbard\b[^.\n\d]{0,70}(\d+(?:\.\d+)?)\s*(eV)\b/gi)),
    0.1,
    15
  );

  const spacings = within(
    readNumbers(
      text,
      /(?:k[- ]?(?:points?|mesh|grid|spacing)|KSPACING)[^.\n]{0,70}?(?<![\d.])(0\.\d+)\s*(?:×?\s*2\s*π\s*\/?\s*)?(Å\s*\^?\s*[-⁻]\s*[1¹]|\/\s*Å)/gi
    ),
    0.005,
    1
  );
  const planeWaveText = statements(paper, /(?<!and\s)(?<!augmented\s)\bplane[- ]?waves?\b|平面波/gi);
  const usesPlaneWaves = has(PLANE_WAVE_CODES) || (planeWaveText.length > 0 && !has(/^CP2K$/));
  const chargeTransfer = topic("chargeTransfer", /charge\s+transfer|charge[- ]density\s+difference|bader\s+charge|\bpolarizabilit|\b(?:electronic|induced|charge)\s+polarization\b|\bpolarization\s+(?:effect|energy|charge)/i);

  // Case matters: "Co" is cobalt, "CO" is carbon monoxide. In a full paper a metal
  // must come up repeatedly; a single one is often a reference material.
  const elements = statements(
    paper,
    /\b(?:Fe|Co|Ni|Mn|Cr|Gd|Eu|Ce)(?![a-z])(?!\.?,?\s*(?:Ltd|Inc|KG))|\bV2O5\b|\b[Vv]anad|\b(?:[Ii]ron|[Cc]obalt|[Nn]ickel|[Mm]anganese|[Cc]hromium|[Cc]erium)\b|\b[Tt]ransition[- ]metal(?!s?-?\s?(?:cataly|free|dichalcogenide))/
  );
  const states = statements(
    paper,
    /\b[Rr]adicals?\b(?!\s+(?:scaveng|trap|quench|inhibit))|(?<![Nn]uclear )\b(?:[Ff]erro|[Pp]ara|[Aa]nti-?ferro)?[Mm]agnetic\b(?!\s+(?:resonance|stir|anisotrop|shield))|\b(?:[Tt]riplet|[Dd]oublet)\s+(?:state|ground|spin)|\b[Oo]pen[- ]shell|\b[Ss]ingle[- ]atom\s+(?:catalyst|site)/
  );
  const magnetic = [...(elements.length >= enough ? elements : []), ...(states.length >= enough ? states : [])];
  cite("hasOpenShellHint", magnetic);

  const kPointMeshes = Array.from(new Set(meshes.map(m => m.mesh))).slice(0, 8);
  return {
    software,
    functionals,
    dispersion,
    basisSets,
    postHfMethods: detectTerms(paper, POST_HF_PATTERNS),
    forceFields,
    mlPotentials: preferSpecific(detectTerms(paper, MLIP_PATTERNS), "MLIP/MTP", /^(?!MLIP)/),
    solvationModels: detectTerms(paper, SOLVATION_PATTERNS),
    ensembles: detectTerms(paper, ENSEMBLE_PATTERNS),
    thermostats: detectTerms(paper, THERMOSTAT_PATTERNS),
    enhancedSampling,
    openScienceLinks: extractOpenScienceLinks(rawText),
    hasSiMention: /supporting\s+information|supplementary\s+(?:information|material|data)|===== SUPPORTING INFORMATION/i.test(rawText),
    hasBsse: flag("hasBsse", /\bbsse\b|basis[- ]set\s+superposition|counterpoise/i),
    hasZpe: flag("hasZpe", /\bzpe\b|zero[- ]point\s+(?:vibrational\s+)?(?:energ|correct)/i),
    hasSpinPolarization: flag(
      "hasSpinPolarization",
      /(?<!non-?\s?)\bspin[- ]polari[sz]|\bISPIN\s*=\s*2|\bnspin\s*=\s*2|\bUKS\b|spin[- ]unrestricted|unpaired\s+electron|open[- ]shell|magneti[sz]ation|spin\s+states?\b|magnetic\s+moment|\bMAGMOM\b|自旋极化/i
    ),
    hasSpinUnpolarizedStatement: flag(
      "hasSpinUnpolarizedStatement",
      /\bnon-?\s?spin[- ]polari[sz]|spin[- ]unpolari[sz]|spin[- ]restricted|closed[- ]shell\s+(?:singlet|calculation|DFT|treatment|wave)|\bISPIN\s*=\s*1\b/i
    ),
    hasDftPlusU: flag(
      "hasDftPlusU",
      /\b(?:DFT|LS?DA|GGA|PBE(?:sol)?|r?2?SCAN)(?:-D3(?:\(BJ\))?)?\s*\+\s*U\b|\bHubbard\b|\+\s?U\s+(?:method|correction|approach)/i
    ),
    hasBondConstraints: flag("hasBondConstraints", /\bshake\b|\blincs\b|\brattle\b|\bsettle\b|hydrogen[- ]mass\s+repartition|\bhmr\b|rigid\s+(?:bond|framework)|constrain\w*[^.]{0,40}bonds?|bonds?[^.]{0,40}constrain/i),
    hasConvergenceSpec: flag(
      "hasConvergenceSpec",
      /(?:converge|threshold|criteri|toleranc|\bEDIFFG?\b|\bfmax\b|(?:\b|_)SCF\b|\bforces?\b|收敛|阈值)[^.\n]{0,90}?(?:10\s*\^?\s*[-⁻]\s*[\d⁰¹²³⁴-⁹]|\d(?:\.\d+)?\s*[eEdD]-\d|(?<![\d.])0\.0\d*\s*(?:m?eV|Ry|Ha|a\.?u|kcal|kJ)|\d+\s*meV\s*(?:\/|\s)\s*Å)|(?:10\s*\^?\s*[-⁻]\s*[\d⁰¹²³⁴-⁹]+|\d(?:\.\d+)?[eE]-\d+|(?<![\d.])0\.0\d*)\s*(?:eV|Ry|Ha\w*|a\.?u\.?)(?:\s*\/\s*(?:Å|angstrom|bohr|atom))?[^.\n]{0,60}(?:converge|threshold|criteri|toleranc|收敛)|\b(?:Very)?TightSCF\b|\bTightOpt\b/i
    ),
    hasConvergenceMention: flag(
      "hasConvergenceMention",
      /\bconverge[^.]{0,60}\b(?:energ|forces?\b|SCF|k-?point|cut-?off|criteri|threshold|toleranc|geometr|tests?\b)|\b(?:energ\w+|forces?|SCF|geometr\w+|optimi[sz]ation|criteri\w+|calculations?)\b[^.]{0,60}\bconverge|收敛/i
    ),
    hasErrorBars: flag(
      "hasErrorBars",
      /error\s+bar|standard\s+(?:deviation|error)|std\.?\s*dev|±|\+\/-|confidence\s+interval|uncertaint|bootstrap|block\s+averag|independent\s+(?:runs?|simulations?|trajector)|triplicate|replicates?|标准差|标准误|置信区间|独立重复/i
    ),
    hasPmeOrEwald: flag("hasPmeOrEwald", /\bpme\b|\bparticle[- ]+(?:particle\s+particle[- ])?mesh\b|\bewald\b|\bpppm\b|\bwolf\s+summation\b/i),
    hasFixedChargeWarningCandidate: chargeTransfer && forceFields.some(f => FIXED_CHARGE.test(f.name)),
    hasOpenShellHint: magnetic.length > 0,
    hasBandGapOrCtHint: topic("hasBandGapOrCtHint", /band\s*-?gap|homo[- ]+lumo|charge[- ]transfer\s+(?:excit|state|character)|photo(?:catal|exci)|带隙/i),
    hasPeriodicDft:
      usesPlaneWaves ||
      (functionals.length > 0 && has(/^(?:CP2K|CRYSTAL|WIEN2k|SIESTA|GPAW)$/)) ||
      flag("hasPeriodicDft", /\bperiodic\s+(?:DFT|density|first|ab\s+initio|slab|calculation|electronic)|\bPAW\b|\bk[- ]?points?\b|周期性?\s*(?:DFT|密度泛函)/i),
    usesPlaneWaves,
    hasAimd: enhancedSampling.some(s => s.name === "AIMD"),
    cutoffEvValues: numbers("cutoffEvValues", cutoffs.ev),
    cutoffRyValues: numbers("cutoffRyValues", cutoffs.ry),
    densityCutoffRyValues: numbers("densityCutoffRyValues", cutoffs.densityRy),
    mdTimestepFsValues: numbers("mdTimestepFsValues", timesteps),
    // Only when no production length is stated does the equilibration stand in.
    mdDurationNsValues: numbers("mdDurationNsValues", lengths.production.length ? lengths.production : lengths.equilibration),
    mdEquilibrationNsValues: numbers("mdEquilibrationNsValues", lengths.equilibration),
    pbcCutoffAngstromValues: numbers("pbcCutoffAngstromValues", readNonbondedCutoffs(text)),
    boxLengthAngstromValues: numbers("boxLengthAngstromValues", readBoxLengths(text)),
    vacuumAngstromValues: numbers("vacuumAngstromValues", vacuum),
    hubbardUValues: numbers("hubbardUValues", hubbard),
    kPointMeshes,
    temperatureKValues: numbers("temperatureKValues", temperatures.all),
    mdTemperatureKValues: Array.from(new Set(temperatures.simulated.map(r => r.value))),
    softwareVersions: Array.from(versions.keys()),
    levelsOfTheory: levels.map(({ method, basis }) => ({ method, basis })),
    kPointSpacings: numbers("kPointSpacings", spacings),
    solvents: solvents.map(s => s.name),
    numericHints: extractNumericHints(maskReferences(rawText)),
    evidence,
  };
}

// Normalize typography, but never drop a sign, exponent or physical unit.
function numericText(text: string): string {
  return text.normalize("NFKC")
    .replace(/[−–—]/g, "-")
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1")
    .replace(/(\d)\s*[×x·]\s*10\s*\^?\s*([+-]?\d+)/g, "$1e$2")
    .replace(/\^([+-]?\d+)/g, "$1")
    .replace(/\s+/g, " ").trim();
}

const NUMBER = /(?<![a-zA-Z0-9.+-])[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?(?!\d|\.\d|e[+-]?\d)/gi;

/** Check local, ordered numerical evidence. A match alone cannot verify the metric or conditions. */
export function verifyNumericGrounding(
  paperText: string,
  results: QuantitativeResult[]
): { verifiedCount: number; totalChecked: number; items: NumericGroundingItem[] } {
  const normalized = numericText(paperText);
  const source = Array.from(normalized.matchAll(NUMBER));
  const items: NumericGroundingItem[] = [];
  for (const r of results) {
    const unit = numericText(r.unit ?? "");
    const suffix = unit ? new RegExp("^\\s*" + escapeRegExp(unit) + "(?![a-zA-Z0-9/])") : null;
    const raw = numericText(r.value ?? "");
    const values = Array.from(raw.matchAll(NUMBER), m => Number(m[0]));
    let matchedSnippet: string | undefined;
    if (values.length > 0 && values.length <= 12 && values.every(Number.isFinite)) {
      for (let i = 0; i <= source.length - values.length; i++) {
        if (Number(source[i][0]) !== values[0]) continue;
        const start = source[i].index!;
        const last = source[i + values.length - 1];
        const end = last.index! + last[0].length;
        if (end - start > 140 || (suffix && !suffix.test(normalized.slice(end, end + unit.length + 3)))) continue;
        const matches = values.every((value, j) => {
          const current = source[i + j];
          if (Number(current[0]) !== value) return false;
          if (!j) return true;
          const prev = source[i + j - 1];
          const gap = normalized.slice(prev.index! + prev[0].length, current.index);
          // Reject unrelated numbers, e.g. one in the methods and another in the results.
          return /^(?:to|vs\.?|and|→|->|±|\+\/-|,|至|到|和)$/i.test(
            (suffix ? gap.replace(suffix, "") : gap).trim()
          );
        });
        if (matches) {
          matchedSnippet = normalized.slice(Math.max(0, start - 38), end + unit.length + 48).trim();
          break;
        }
      }
    }
    items.push({
      metric: r.metric, rawValue: r.value, unit: r.unit, verified: !!matchedSnippet, matchedSnippet,
    });
  }
  return { verifiedCount: items.filter(item => item.verified).length, totalChecked: items.length, items };
}
