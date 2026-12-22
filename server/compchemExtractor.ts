/**
 * Deterministic computational chemistry pre-scanner & numeric grounding verifier.
 *
 * Runs in milliseconds with ZERO LLM calls:
 *   1. Scans full paper (+ SI) for known software, functionals, dispersion schemes,
 *      basis sets/pseudopotentials, post-HF methods, force fields, ML potentials,
 *      solvation models, ensembles, open-science links, and numerical settings.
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

interface TermPattern {
  name: string;
  re: RegExp;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termList(entries: Array<[string, string | RegExp]>): TermPattern[] {
  return entries.map(([name, pat]) => ({
    name,
    re: typeof pat === "string" ? new RegExp(pat, "gi") : pat,
  }));
}

const SOFTWARE_PATTERNS = termList([
  ["VASP", /\bVASP\b/g],
  ["Gaussian", /\bGaussian(?:\s*(?:03|09|16|19))?\b/gi],
  ["ORCA", /\bORCA(?:\s*\d+(?:\.\d+)?)?\b/g],
  ["Quantum ESPRESSO", /\bQuantum\s+ESPRESSO\b|\bpw\.x\b|\bQE\b/gi],
  ["CP2K", /\bCP2K\b/gi],
  ["LAMMPS", /\bLAMMPS\b/gi],
  ["GROMACS", /\bGROMACS\b|\bgmx\b/gi],
  ["AMBER", /\bAMBER(?:\d{2})?\b|\bsander\b|\bpmemd\b/g],
  ["OpenMM", /\bOpenMM\b/gi],
  ["NAMD", /\bNAMD\b/g],
  ["CHARMM", /\bCHARMM(?!\s*\d{2}m?\b)\b/g],
  ["Materials Studio", /\bMaterials\s+Studio\b/gi],
  ["CASTEP", /\bCASTEP\b/gi],
  ["DMol3", /\bDMol3\b/gi],
  ["Psi4", /\bPsi4\b/gi],
  ["PySCF", /\bPySCF\b/gi],
  ["Q-Chem", /\bQ-Chem\b/gi],
  ["Turbomole", /\bTurbomole\b/gi],
  ["GPAW", /\bGPAW\b/g],
  ["FHI-aims", /\bFHI-aims\b/gi],
  ["ABINIT", /\bABINIT\b/g],
  ["ADF/AMS", /\b(?:ADF|AMS|BAND)\b(?=\s+(?:software|package|code|program|suite|\d))/g],
  ["NWChem", /\bNWChem\b/gi],
  ["Molpro", /\bMolpro\b/gi],
  ["RASPA", /\bRASPA(?:\d)?\b/gi],
  ["Towhee", /\bTowhee\b/gi],
  ["PLUMED", /\bPLUMED\b/g],
  ["Phonopy", /\bPhonopy\b/gi],
  ["Wannier90", /\bWannier90\b/gi],
  ["ASE", /\bASE\b(?=\s+(?:package|library|interface|calculator|Python|\d))/g],
  ["xTB", /\b(?:GFN\d?-)?xTB\b/g],
  ["CREST", /\bCREST\b(?=\s+(?:conformer|software|package|program|workflow))/g],
  ["RDKit", /\bRDKit\b/gi],
  ["DeePMD-kit", /\bDeePMD(?:-kit)?\b/gi],
  ["NequIP", /\bNequIP\b/gi],
  ["MACE", /\bMACE(?:-MP|-OFF)?\b/g],
  ["Allegro", /\bAllegro\b(?=\s+(?:model|potential|MLIP|architecture))/g],
  ["AutoDock", /\bAutoDock(?:\s+Vina)?\b/gi],
  ["Schrödinger", /\bSchr[oö]dinger\b|\bGlide\b(?=\s+docking)/gi],
  ["WIEN2k", /\bWIEN2k\b/gi],
  ["Elk", /\bElk\s+code\b/gi],
]);

const FUNCTIONAL_PATTERNS = termList([
  ["PBE", /\bPBE(?!sol|0)\b/g],
  ["PBEsol", /\bPBEsol\b/gi],
  ["RPBE", /\bRPBE\b/g],
  ["revPBE", /\brevPBE\b/gi],
  ["PBE0", /\bPBE0\b/g],
  ["HSE06", /\bHSE06\b/gi],
  ["HSE03", /\bHSE03\b/gi],
  ["B3LYP", /(?<!CAM-)\bB3LYP\b/gi],
  ["CAM-B3LYP", /\bCAM-B3LYP\b/gi],
  ["BLYP", /\bBLYP\b/g],
  ["BP86", /\bBP86\b/g],
  ["M06-2X", /\bM06-2X\b/gi],
  ["M06-L", /\bM06-L\b/gi],
  ["M06", /\bM06(?!-2X|-L|-HF)\b/g],
  ["ωB97X-D", /[ωw]B97X-D(?:3|4)?\b/gi],
  ["ωB97M-V", /[ωw]B97M-V\b/gi],
  ["TPSS", /\bTPSS(?!h)\b/g],
  ["TPSSh", /\bTPSSh\b/gi],
  ["SCAN", /\b(?<!r2)SCAN\b(?=\s+(?:functional|meta-GGA|DFT)|[-+])/g],
  ["r²SCAN", /\br(?:2|²)-?SCAN\b/gi],
  ["B2PLYP", /\bB2PLYP\b/gi],
  ["DSD-BLYP", /\bDSD-BLYP\b/gi],
  ["optB86b-vdW", /\boptB86b-vdW\b/gi],
  ["optB88-vdW", /\boptB88-vdW\b/gi],
  ["vdW-DF2", /\bvdW-DF2?\b/gi],
  ["BEEF-vdW", /\bBEEF-vdW\b/gi],
  ["PW91", /\bPW91\b/g],
  ["LDA", /\bLDA\b/g],
]);

const DISPERSION_PATTERNS = termList([
  ["D3(BJ)", /\bD3(?:\s*\(\s*BJ\s*\)|BJ\b)/gi],
  ["D3(0)", /\bD3\s*\(\s*0\s*\)/gi],
  ["D3 (unspecified)", /\bD3\b(?!\s*\(\s*(?:BJ|0)\s*\))/gi],
  ["D4", /\b(?:DFT-)?D4\b/g],
  ["D2", /\b(?:DFT-)?D2\b/g],
  ["TS (Tkatchenko-Scheffler)", /\bTkatchenko[- ]Scheffler\b|\bvdW-TS\b|\bDFT-TS\b/gi],
  ["MBD", /\bMBD\b(?=\s+(?:dispersion|correction|vdW)|@)/g],
  ["VV10/NL", /\b(?:r?VV10|NL-vdW)\b/gi],
  ["XDM", /\bXDM\b/g],
  ["vdW-DF", /\b(?:optB86b-|optB88-|BEEF-)?vdW-DF2?\b/gi],
]);

const BASIS_PATTERNS = termList([
  ["PAW", /\bPAW\b|\bprojector\s+augmented[- ]wave\b/gi],
  ["USPP", /\bUSPP\b|\bultrasoft\s+pseudopotential/gi],
  ["NC/ONCV", /\bONCV(?:PSP)?\b|\bnorm-conserving\s+pseudopotential/gi],
  ["6-311++G(d,p)", /6-311\+\+G\(d,p\)/gi],
  ["6-311+G(d,p)", /6-311\+G\(d,p\)/gi],
  ["6-311G(d,p)", /6-311G\(d,p\)/gi],
  ["6-31G(d,p)", /6-31G\(d,p\)/gi],
  ["6-31G(d)", /6-31G\(d\)|6-31G\*/gi],
  ["def2-SVP", /\bdef2-SVP\b/gi],
  ["def2-TZVP", /\bdef2-TZVP\b/gi],
  ["def2-TZVPP", /\bdef2-TZVPP\b/gi],
  ["def2-QZVP", /\bdef2-QZVP\b/gi],
  ["cc-pVDZ", /\b(?:aug-)?cc-pVDZ\b/gi],
  ["cc-pVTZ", /\b(?:aug-)?cc-pVTZ\b/gi],
  ["cc-pVQZ", /\b(?:aug-)?cc-pVQZ\b/gi],
  ["LANL2DZ", /\bLANL2DZ\b/gi],
  ["SDD", /\bSDD\b/g],
  ["DZVP-MOLOPT", /\bDZVP-MOLOPT(?:-SR-GTH)?\b/gi],
  ["TZV2P-MOLOPT", /\bTZV2P-MOLOPT(?:-GTH)?\b/gi],
  ["STO-3G", /\bSTO-3G\b/gi],
]);

const POST_HF_PATTERNS = termList([
  ["CCSD(T)", /(?<!DLPNO-)\bCCSD\(T\)(?!\w)/gi],
  ["DLPNO-CCSD(T)", /\bDLPNO-CCSD\(T\)(?!\w)/gi],
  ["CCSD", /\bCCSD(?!\(T\))\b/g],
  ["MP2", /\b(?:RI-|SCS-|DF-)?MP2\b/g],
  ["CASSCF", /\bCASSCF\b/g],
  ["CASPT2", /\bCASPT2\b/g],
  ["NEVPT2", /\bNEVPT2\b/g],
  ["TD-DFT", /\bTD-?DFT\b/gi],
  ["GW/BSE", /\bG0?W0?\b|\bBSE\b(?=\s+(?:calculation|method|spectrum))/g],
  ["RPA", /\bRPA\b(?=\s+(?:correlation|energy|method|functional))/g],
  ["QMC", /\b(?:QMC|DMC|VMC|AFQMC)\b/g],
  ["DMRG", /\bDMRG\b/g],
]);

const FORCE_FIELD_PATTERNS = termList([
  ["UFF", /\bUFF\b/g],
  ["DREIDING", /\bDREIDING\b/gi],
  ["OPLS-AA", /\bOPLS(?:-AA|3e|4)?\b/gi],
  ["AMBER ff14SB/19SB", /\bff(?:14|19|99)SB\b/gi],
  ["GAFF/GAFF2", /\bGAFF2?\b/gi],
  ["CHARMM36", /\bCHARMM36m?\b/gi],
  ["CGenFF", /\bCGenFF\b/gi],
  ["TraPPE", /\bTraPPE(?:-UA|-EH)?\b/gi],
  ["ReaxFF", /\bReaxFF\b/gi],
  ["EAM/MEAM", /\bM?EAM\b/g],
  ["Tersoff", /\bTersoff\b/gi],
  ["Martini", /\bMartini(?:\s*[23])?\b/gi],
  ["COMPASS", /\bCOMPASS(?:II|III)?\b/g],
  ["TIP3P", /\bTIP3P\b/gi],
  ["TIP4P", /\bTIP4P(?:-Ew|\/2005)?\b/gi],
  ["SPC/E", /\bSPC\/E\b/gi],
  ["PCFF", /\bPCFF\b/g],
]);

const MLIP_PATTERNS = termList([
  ["MACE", /\bMACE(?:-MP|-OFF)?\b/g],
  ["NequIP", /\bNequIP\b/gi],
  ["DeePMD", /\bDeePMD(?:-kit)?\b/gi],
  ["Allegro", /\bAllegro\b/gi],
  ["GAP", /\bGAP\b(?=\s+(?:potential|interatomic|model))/g],
  ["ACE", /\bACE\b(?=\s+(?:potential|basis|model|MLIP))/g],
  ["CHGNet", /\bCHGNet\b/gi],
  ["M3GNet", /\bM3GNet\b/gi],
  ["MatterSim", /\bMatterSim\b/gi],
  ["SevenNet", /\bSevenNet\b/gi],
  ["AIMNet2", /\bAIMNet2\b/gi],
  ["ANI-2x", /\bANI-(?:1x|2x|1ccx)\b/gi],
  ["SchNet", /\bSchNet\b/gi],
  ["PaiNN", /\bPaiNN\b/gi],
  ["HDNNP", /\bHDNNP\b|\bBehler[- ]Parrinello\b/gi],
  ["MLIP/MTP", /\bMTP\b(?=\s+(?:potential|MLIP))|\bMLIP\b/g],
]);

const SOLVATION_PATTERNS = termList([
  ["PCM/IEFPCM", /\b(?:IEF)?PCM\b/g],
  ["C-PCM", /\bC-PCM\b|\bCPCM\b/gi],
  ["SMD", /\bSMD\b(?=\s+(?:solvation|model|implicit))/g],
  ["COSMO/COSMO-RS", /\bCOSMO(?:-RS)?\b/gi],
  ["VASPsol", /\bVASPsol\b/gi],
  ["GBSA/PBSA", /\b(?:MM-)?(?:GB|PB)SA\b/gi],
  ["Explicit Water", /\bexplicit\s+(?:water|solvent|TIP3P|SPC\/E)\b/gi],
]);

const ENSEMBLE_PATTERNS = termList([
  ["NVT", /\bNVT\b/g],
  ["NPT", /\bNPT\b/g],
  ["NVE", /\bNVE\b/g],
  ["μVT / GCMC", /\bGCMC\b|[μµ]VT\b|grand\s+canonical\s+Monte\s+Carlo/gi],
  ["NpH", /\bNpH\b/g],
]);

const THERMOSTAT_PATTERNS = termList([
  ["Nosé-Hoover", /\bNos[eé]-?Hoover\b/gi],
  ["Berendsen", /\bBerendsen\b/gi],
  ["Langevin", /\bLangevin\b/gi],
  ["V-rescale / Bussi", /\bv-rescale\b|\bBussi\b/gi],
  ["Parrinello-Rahman", /\bParrinello[- ]Rahman\b/gi],
  ["Andersen", /\bAndersen\b/gi],
  ["CSVR", /\bCSVR\b/g],
]);

const ENHANCED_SAMPLING_PATTERNS = termList([
  ["NEB / CI-NEB", /\b(?:CI-)?NEB\b|\bnudged\s+elastic\s+band\b/gi],
  ["Metadynamics", /\bmetadynamics\b|\bWT-MetaD\b/gi],
  ["Umbrella Sampling", /\bumbrella\s+sampling\b|\bWHAM\b/gi],
  ["Thermodynamic Integration", /\bthermodynamic\s+integration\b|\bTI\b(?=\s+free\s+energy)/gi],
  ["FEP", /\bFEP\b|\bfree\s+energy\s+perturbation\b/gi],
  ["Replica Exchange / REMD", /\bREMD\b|\breplica[- ]exchange\b/gi],
  ["AIMD", /\bAIMD\b|\bab\s+initio\s+molecular\s+dynamics\b/gi],
  ["Dimer Method", /\bdimer\s+method\b/gi],
]);

function detectTerms(text: string, patterns: TermPattern[]): DetectedTerm[] {
  const results: DetectedTerm[] = [];
  for (const p of patterns) {
    const matches = text.match(p.re);
    if (matches && matches.length > 0) {
      results.push({ name: p.name, count: matches.length });
    }
  }
  return results.sort((a, b) => b.count - a.count);
}

function uniqueNumbers(matches: number[], min: number, max: number): number[] {
  const set = new Set<number>();
  for (const n of matches) {
    if (Number.isFinite(n) && n >= min && n <= max) set.add(Number(n.toPrecision(5)));
  }
  return Array.from(set).sort((a, b) => a - b);
}

function collectNumberMatches(text: string, re: RegExp, transform?: (n: number, unit: string) => number): number[] {
  const out: number[] = [];
  for (const m of Array.from(text.matchAll(re))) {
    const raw = Number(m[1]);
    const unit = (m[2] ?? "").toLowerCase();
    if (!Number.isFinite(raw)) continue;
    out.push(transform ? transform(raw, unit) : raw);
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

export function scanCompChemPaper(rawText: string): CompChemPreScan {
  const text = rawText;

  const software = detectTerms(text, SOFTWARE_PATTERNS);
  const functionals = detectTerms(text, FUNCTIONAL_PATTERNS);
  const dispersion = detectTerms(text, DISPERSION_PATTERNS);
  const basisSets = detectTerms(text, BASIS_PATTERNS);
  const postHfMethods = detectTerms(text, POST_HF_PATTERNS);
  const forceFields = detectTerms(text, FORCE_FIELD_PATTERNS);
  const mlPotentials = detectTerms(text, MLIP_PATTERNS);
  const solvationModels = detectTerms(text, SOLVATION_PATTERNS);
  const ensembles = detectTerms(text, ENSEMBLE_PATTERNS);
  const thermostats = detectTerms(text, THERMOSTAT_PATTERNS);
  const enhancedSampling = detectTerms(text, ENHANCED_SAMPLING_PATTERNS);

  const cutoffEvValues = uniqueNumbers(
    collectNumberMatches(
      text,
      /(?:cutoff|截断能|能量截断|encut|plane[- ]?wave|energy\s+cut[- ]?off)[^.\n]{0,45}?(\d{2,4}(?:\.\d+)?)\s*(eV)\b/gi
    ).concat(collectNumberMatches(text, /(\d{2,4}(?:\.\d+)?)\s*eV\s+(?:plane[- ]?wave\s+)?cut[- ]?off/gi)),
    100,
    5000
  );
  const cutoffRyValues = uniqueNumbers(
    collectNumberMatches(
      text,
      /(?:cutoff|ecutwfc|plane[- ]?wave)[^.\n]{0,45}?(\d{2,4}(?:\.\d+)?)\s*(Ry)\b/gi
    ),
    10,
    500
  );
  const toFs = (n: number, unit: string) => unit === "ps" ? n * 1000 : n;
  const mdTimestepFsValues = uniqueNumbers(
    collectNumberMatches(
      text,
      /(?:time\s*step|integration\s+step|步长|dt\s*=)[^.\n\d]{0,30}(\d+(?:\.\d+)?)\s*(fs|ps)\b/gi,
      toFs
    ).concat(collectNumberMatches(text, /(?<![\d.])(\d+(?:\.\d+)?)\s*(fs|ps)\s+(?:integration\s+(?:time\s*)?step|time\s*step)/gi, toFs)),
    0.05,
    50
  );

  const durationNsRaw = collectNumberMatches(
    text,
    /(?:production|total|simulation|trajectory|run|length|sampled|equilibration|生产阶段|模拟时长|轨迹长度)[^.\n]{0,45}?(\d+(?:\.\d+)?)\s*(ps|ns|µs|us)\b/gi,
    (n, u) => (u === "ps" ? n / 1000 : u === "ns" ? n : n * 1000)
  ).concat(
    collectNumberMatches(
      text,
      /(\d+(?:\.\d+)?)\s*(ps|ns|µs|us)\s+(?:production|md|simulation|trajectory|run)/gi,
      (n, u) => (u === "ps" ? n / 1000 : u === "ns" ? n : n * 1000)
    )
  );
  const mdDurationNsValues = uniqueNumbers(durationNsRaw, 0.001, 1_000_000);

  const pbcCutoffAngstromValues = uniqueNumbers(
    collectNumberMatches(
      text,
      /(?:cutoff|截断半径|r_?cut|cut[- ]?off\s+radius|non[- ]?bonded\s+cutoff|lj\s+cutoff)[^.\n\d]{0,35}(\d+(?:\.\d+)?)\s*(Å|angstrom|nm\b)/gi,
      (n, u) => u === "nm" ? n * 10 : n
    ).concat(
      collectNumberMatches(text, /(?<![\d.])(\d+(?:\.\d+)?)\s*(Å|angstrom|nm)\s+cutoff/gi, (n, u) => u === "nm" ? n * 10 : n)
    ),
    3,
    40
  );

  const boxLengthAngstromValues = uniqueNumbers(
    collectNumberMatches(
      text,
      /(?:box\s+(?:size|length|dimension)|cubic\s+box|cell\s+length|盒子?边长|晶胞边长)[^.\n]{0,35}?(\d+(?:\.\d+)?)\s*(Å|angstrom|nm\b)/gi,
      (n, u) => u === "nm" ? n * 10 : n
    ),
    5,
    500
  );

  const kPointMeshes = Array.from(
    new Set(
      Array.from(text.matchAll(/\b(\d{1,2}\s*[x×]\s*\d{1,2}\s*[x×]\s*\d{1,2})\b/gi)).map((m) =>
        m[1].replace(/\s*/g, "").replace(/x/gi, "×")
      )
    )
  ).slice(0, 8);

  const temperatureKValues = uniqueNumbers(
    collectNumberMatches(text, /\b(\d{2,4}(?:\.\d+)?)\s*K\b/g),
    1,
    10_000
  );

  const hasFixedChargeFf = forceFields.some((f) =>
    /^(UFF|DREIDING|OPLS-AA|AMBER|GAFF|CHARMM36|CGenFF|TraPPE|COMPASS|TIP3P|TIP4P|SPC\/E)$/.test(f.name)
  );
  const hasChargeTransferClaim = /charge\s+transfer|charge[- ]density\s+difference|bader\s+charge|polariz/i.test(text);

  return {
    software,
    functionals,
    dispersion,
    basisSets,
    postHfMethods,
    forceFields,
    mlPotentials,
    solvationModels,
    ensembles,
    thermostats,
    enhancedSampling,
    openScienceLinks: extractOpenScienceLinks(text),
    hasSiMention: /supporting\s+information|supplementary\s+(?:information|material|data)|===== SUPPORTING INFORMATION/i.test(text),
    hasBsse: /\bbsse\b|basis\s+set\s+superposition|counterpoise/i.test(text),
    hasZpe: /\bzpe\b|zero[- ]point\s+energy/i.test(text),
    hasSpinPolarization: /spin[- ]polariz|ispin|unpaired\s+electron|open[- ]shell|magnetization|spin\s+state/i.test(text),
    hasDftPlusU: /\bdft\s*\+\s*u\b|\bhubbard\s+u\b|\blda\s*\+\s*u\b|\bpbe\s*\+\s*u\b/i.test(text),
    hasBondConstraints: /\bshake\b|\blincs\b|\brattle\b|hydrogen[- ]mass\s+repartition|\bhmr\b|rigid\s+(?:bond|framework)/i.test(text),
    hasConvergenceSpec: /convergen|threshold|1[eE][-−]\d|10[-−]\d|tol(?:erance)?|scf\s+criteria|fmax/i.test(text),
    hasErrorBars: /error\s+bar|standard\s+(?:deviation|error)|std\.?\s*dev|±|\+\/-|confidence\s+interval|uncertainty|bootstrap|independent\s+runs?|triplicate|replicates?|标准差|标准误|置信区间|独立重复/i.test(text),
    hasPmeOrEwald: /\bpme\b|\bparticle\s+mesh\s+ewald\b|\bewald\b|\bpppm\b|\bwolf\s+summation\b/i.test(text),
    hasFixedChargeWarningCandidate: hasFixedChargeFf && hasChargeTransferClaim,
    hasOpenShellHint: /\b(?:fe|co|ni|mn|cu|cr|ti|v|ru|rh|pd|pt|ir|mo|w|ce|eu|gd)\b|transition\s+metal|radical|magnetic|triplet|doublet|open[- ]shell|single[- ]atom\s+catalyst/i.test(text),
    hasBandGapOrCtHint: /band\s*gap|homo[- ]lumo|charge\s+transfer|photo(?:catal|exci)|work\s+function|fermi\s+level/i.test(text),
    hasPeriodicDft: /\bperiodic\b|\bplane[- ]?wave\b|\bPAW\b|\bVASP\b|\bQuantum\s+ESPRESSO\b|\bCASTEP\b|\bk-?point/i.test(text),
    cutoffEvValues,
    cutoffRyValues,
    mdTimestepFsValues,
    mdDurationNsValues,
    pbcCutoffAngstromValues,
    boxLengthAngstromValues,
    kPointMeshes,
    temperatureKValues,
    numericHints: extractNumericHints(text),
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
