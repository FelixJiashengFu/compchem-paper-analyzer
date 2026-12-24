/**
 * One table for density functionals, basis sets and solvents.
 *
 * The scanner uses it to recognise a name, the audit to know its kind, and the
 * deck generator to spell it for each program. A missing spelling means "not
 * confirmed in the program's manual": the deck then asks the user to fill it in
 * and never swaps in another method.
 *
 * Checked 2026-12 against the VASP wiki (GGA, METAGGA, IVDW, List of hybrid
 * functionals, Nonlocal vdW-DF functionals), gaussian.com (dft, basissets, scrf),
 * the ORCA 6.0 manual and the Quantum ESPRESSO pw.x input description (7.5).
 */
import { allowCitation, normalizeTypography } from "./evidence";

export type FunctionalKind =
  | "lda"
  | "gga"
  | "meta-gga"
  | "hybrid"
  | "double-hybrid"
  | "vdw-df";

export interface FunctionalInfo {
  name: string;
  /** Matched against text that went through normalizeTypography. */
  re: RegExp;
  kind: FunctionalKind;
  /** True if long- or medium-range dispersion is part of the functional. */
  dispersion?: boolean;
  /** INCAR lines. */
  vasp?: string[];
  gaussian?: string;
  orca?: string;
}

const HYBRID = "LHFCALC = .TRUE.";
const ASPH = "LASPH  = .TRUE.";
const VDW = "LUSE_VDW = .TRUE.";

const TABLE: FunctionalInfo[] = [
  {
    name: "PBE",
    re: /(?<!rev-)\bPBE\b(?!-?sol\b|-0\b)|(?<!revised\s)\bPerdew[-, ]+Burker?[-, ]+(?:and\s+)?Er?n[sz]er?hof{1,2}\b(?!\s+(?:functional\s+)?(?:revised\s+)?for\s+solids)/g,
    kind: "gga",
    vasp: ["GGA    = PE"],
    gaussian: "PBEPBE",
    orca: "PBE",
  },
  { name: "PBEsol", re: /\bPBE-?sol\b/gi, kind: "gga", vasp: ["GGA    = PS"] },
  { name: "RPBE", re: /\bRPBE\b/g, kind: "gga", vasp: ["GGA    = RP"], orca: "RPBE" },
  { name: "revPBE", re: /\brev-?PBE\b(?!0)/gi, kind: "gga", vasp: ["GGA    = RE"], orca: "REVPBE" },
  {
    name: "PBE0",
    re: /\bU?PBE-?0\b(?!-(?:DH|2))|\bU?PBE1PBE\b/g,
    kind: "hybrid",
    vasp: [HYBRID, "GGA    = PE  ! AEXX defaults to 0.25"],
    gaussian: "PBE1PBE",
    orca: "PBE0",
  },
  {
    name: "HSE06",
    re: /\bHSE-?06\b|\bHSEH1PBE\b/gi,
    kind: "hybrid",
    vasp: [HYBRID, "HFSCREEN = 0.2", "GGA    = PE"],
    gaussian: "HSEH1PBE",
  },
  {
    name: "HSE03",
    re: /\bHSE-?03\b/gi,
    kind: "hybrid",
    vasp: [HYBRID, "HFSCREEN = 0.3", "GGA    = PE"],
    gaussian: "OHSE2PBE",
  },
  {
    name: "HSE (unspecified)",
    re: /\bHSE\b(?!-?0[36])(?=\s*(?:\d{1,3}\s+)?(?:hybrid|functional|level|band|calculation|exchange|\+\s*U))|\bHeyd[-, ]+Scuseria[-, ]+(?:and\s+)?Ernzerhof\b/g,
    kind: "hybrid",
  },
  {
    name: "B3LYP",
    re: /(?<!CAM-)\b[UR]?B3LYP\b/gi,
    kind: "hybrid",
    vasp: [HYBRID, "GGA    = B3", "AEXX   = 0.2", "AGGAX  = 0.72", "AGGAC  = 0.81", "ALDAC  = 0.19"],
    gaussian: "B3LYP",
    orca: "B3LYP",
  },
  { name: "CAM-B3LYP", re: /\b[UR]?CAM-B3LYP\b/gi, kind: "hybrid", gaussian: "CAM-B3LYP", orca: "CAM-B3LYP" },
  { name: "BLYP", re: /(?<!DSD-)\bBLYP\b/g, kind: "gga", gaussian: "BLYP", orca: "BLYP" },
  { name: "BHandHLYP", re: /\bU?BH(?:andH)?LYP\b/gi, kind: "hybrid", gaussian: "BHandHLYP" },
  { name: "BP86", re: /\bBP86\b/g, kind: "gga", gaussian: "BP86", orca: "BP86" },
  { name: "M06-2X", re: /\b[UR]?M06-?2X\b/gi, kind: "hybrid", dispersion: true, gaussian: "M062X", orca: "M062X" },
  {
    name: "M06-L",
    re: /\b[UR]?M06-?L\b/g,
    kind: "meta-gga",
    dispersion: true,
    vasp: ["METAGGA = M06L", ASPH],
    gaussian: "M06L",
    orca: "M06L",
  },
  { name: "PBE0-DH", re: /\bPBE0-DH\b/g, kind: "double-hybrid" },
  { name: "M06", re: /\b[UR]?M06\b(?!-?(?:2X|L(?![a-z])|HF))/g, kind: "hybrid", dispersion: true, gaussian: "M06", orca: "M06" },
  { name: "MN15", re: /\bMN15\b(?!-?L\b)/g, kind: "hybrid", dispersion: true, gaussian: "MN15" },
  { name: "ωB97X-D3", re: /B97X-?D3(?!\s*\(?BJ)\b/gi, kind: "hybrid", dispersion: true, orca: "wB97X-D3" },
  { name: "ωB97X-D4", re: /B97X-?D4\b/gi, kind: "hybrid", dispersion: true, orca: "wB97X-D4" },
  { name: "ωB97X-D3(BJ)", re: /B97X-?D3\s*\(?BJ\b\)?/gi, kind: "hybrid", dispersion: true, orca: "wB97X-D3BJ" },
  { name: "ωB97X-D", re: /B97X-?D(?!\d)\b/gi, kind: "hybrid", dispersion: true, gaussian: "wB97XD" },
  { name: "ωB97M-V", re: /B97M-?V\b/gi, kind: "hybrid", dispersion: true, orca: "wB97M-V" },
  {
    name: "TPSS",
    re: /\bTPSS\b/g,
    kind: "meta-gga",
    vasp: ["METAGGA = TPSS", ASPH],
    gaussian: "TPSSTPSS",
    orca: "TPSS",
  },
  { name: "TPSSh", re: /\bTPSSh\b/g, kind: "hybrid", gaussian: "TPSSh", orca: "TPSSh" },
  {
    name: "SCAN",
    re: /(?<!r[2²]-?)\bSCAN\b(?=\s+(?:functional|meta-GGA|DFT|exchange)|[-+/])|(?<!regularized\s)(?<!restored\s)\bstrongly\s+constrained\s+and\s+appropriately\s+normed\b/g,
    kind: "meta-gga",
    dispersion: true,
    vasp: ["METAGGA = SCAN", ASPH],
    orca: "SCANfunc",
  },
  {
    name: "r²SCAN",
    re: /\br[2²]-?SCAN\b(?!-?3c)/gi,
    kind: "meta-gga",
    dispersion: true,
    vasp: ["METAGGA = R2SCAN", ASPH],
    orca: "r2SCAN",
  },
  { name: "r²SCAN-3c", re: /\br[2²]-?SCAN-?3c\b/gi, kind: "meta-gga", dispersion: true },
  { name: "B2PLYP", re: /\bB2PLYP\b/gi, kind: "double-hybrid", gaussian: "B2PLYP", orca: "B2PLYP" },
  { name: "DSD-BLYP", re: /\bDSD-BLYP\b/gi, kind: "double-hybrid", orca: "DSD-BLYP" },
  {
    name: "optB86b-vdW",
    re: /\boptB86b-vdW\b/gi,
    kind: "vdw-df",
    dispersion: true,
    vasp: ["GGA    = MK", "PARAM1 = 0.1234", "PARAM2 = 1.0", "AGGAC  = 0.0", VDW],
  },
  {
    name: "optB88-vdW",
    re: /\boptB88-vdW\b/gi,
    kind: "vdw-df",
    dispersion: true,
    vasp: ["GGA    = BO", "PARAM1 = 0.1833333333", "PARAM2 = 0.22", "AGGAC  = 0.0", VDW, ASPH],
  },
  { name: "optPBE-vdW", re: /\boptPBE(?:-vdW)?\b/gi, kind: "vdw-df", dispersion: true },
  { name: "vdW-DF", re: /(?<![\w-])vdW-DF1?\b(?!-)/gi, kind: "vdw-df", dispersion: true },
  {
    name: "vdW-DF2",
    re: /(?<![\w-])vdW-DF2\b/gi,
    kind: "vdw-df",
    dispersion: true,
    vasp: ["GGA    = ML", "AGGAC  = 0.0", "ZAB_VDW = -1.8867", VDW, ASPH],
  },
  {
    name: "BEEF-vdW",
    re: /\bBEEF(?:-vdW)?\b/g,
    kind: "vdw-df",
    dispersion: true,
    vasp: ["GGA    = BF  ! needs a VASP build linked to libbeef", "ZAB_VDW = -1.8867", VDW],
  },
  { name: "PW91", re: /\bPW91\b/g, kind: "gga", vasp: ["GGA    = 91"], gaussian: "PW91PW91", orca: "PW91" },
  { name: "LDA", re: /\bLS?DA\b|\b[Ll]ocal[- ]density\s+approximation\b/g, kind: "lda" },
];

export const FUNCTIONALS: FunctionalInfo[] = TABLE.map(f => ({ ...f, re: allowCitation(f.re) }));

export function functionalInfo(name: string): FunctionalInfo | undefined {
  const plain = normalizeTypography(name);
  return (
    FUNCTIONALS.find(f => f.name === name) ??
    FUNCTIONALS.find(f => plain.search(new RegExp(f.re.source, f.re.flags.replace("g", ""))) >= 0)
  );
}

// ---------- Basis sets ----------

/** No capturing groups, so it can be embedded in larger expressions. */
export const BASIS_SOURCE = [
  "6-31{1,2}\\+{0,2}\\s?G(?:\\s?\\(\\s*\\d?[a-z]{1,2}(?:\\s*,\\s*\\d?[a-z]{1,2})?\\s*\\)|\\*{1,2})?",
  "(?:ma-)?[Dd]ef2-?(?:SV\\(P\\)|SVPD?|[TQ]ZVPP?D?)",
  "(?:aug-)?cc-p(?:w?C)?V[DTQ56]Z(?:-PP|-DK)?",
  "LANL2DZ",
  "SDD",
  "(?:DZVP|TZVP|TZV2P)-MOLOPT(?:-SR)?(?:-GTH)?",
  "STO-3G",
].join("|");

export function canonicalBasis(raw: string): string {
  let name = raw.replace(/\s+/g, "");
  name = name.replace(/^(6-31{1,2}\+{0,2})g/i, (_, head: string) => head + "G");
  name = name.replace(/\*\*$/, "(d,p)").replace(/\*$/, "(d)");
  name = name.replace(/^(ma-)?def2-?/i, (_, ma?: string) => (ma ? "ma-" : "") + "def2-");
  name = name.replace(/^(aug-)?cc-p/i, (_, aug?: string) => (aug ? "aug-" : "") + "cc-p");
  return name.replace(/(def2-)(.+)$/, (_, head: string, tail: string) => head + tail.toUpperCase());
}

export function gaussianBasis(name: string): string | null {
  if (/MOLOPT/i.test(name) || /^ma-/i.test(name)) return null;
  // Gaussian's Def2SVP is def2-SVP; its Def2SVPP is def2-SV(P).
  if (/^def2-SV\(P\)$/i.test(name)) return "Def2SVPP";
  return name.replace(/^def2-/i, "Def2");
}

export function orcaBasis(name: string): string | null {
  return /MOLOPT/i.test(name) ? null : name;
}

// ---------- Solvents ----------

export const SOLVENTS: Array<{ name: string; re: string; gaussian: string; orca: string }> = [
  { name: "water", re: "water|aqueous|H2O", gaussian: "Water", orca: "water" },
  { name: "methanol", re: "methanol|MeOH", gaussian: "Methanol", orca: "methanol" },
  { name: "ethanol", re: "ethanol|EtOH", gaussian: "Ethanol", orca: "ethanol" },
  { name: "acetonitrile", re: "acetonitrile|MeCN|CH3CN", gaussian: "Acetonitrile", orca: "acetonitrile" },
  { name: "DMSO", re: "DMSO|dimethyl\\s?sulfoxide", gaussian: "DiMethylSulfoxide", orca: "dmso" },
  { name: "DMF", re: "DMF|(?:N,N-)?dimethylformamide", gaussian: "n,n-DiMethylFormamide", orca: "dmf" },
  { name: "THF", re: "THF|tetrahydrofuran", gaussian: "TetraHydroFuran", orca: "thf" },
  { name: "toluene", re: "toluene", gaussian: "Toluene", orca: "toluene" },
  { name: "benzene", re: "benzene", gaussian: "Benzene", orca: "benzene" },
  { name: "chloroform", re: "chloroform|CHCl3", gaussian: "Chloroform", orca: "chloroform" },
  { name: "dichloromethane", re: "dichloromethane|DCM|CH2Cl2", gaussian: "Dichloromethane", orca: "dichloromethane" },
  { name: "1,2-dichloroethane", re: "(?:1,2-)?dichloroethane|DCE", gaussian: "DiChloroEthane", orca: "1,2-dichloroethane" },
  { name: "n-hexane", re: "(?:n-)?hexane", gaussian: "n-Hexane", orca: "n-hexane" },
  { name: "cyclohexane", re: "cyclohexane", gaussian: "CycloHexane", orca: "cyclohexane" },
  { name: "acetone", re: "acetone", gaussian: "Acetone", orca: "acetone" },
  { name: "diethyl ether", re: "diethyl\\s?ether|Et2O", gaussian: "DiethylEther", orca: "diethyl ether" },
];
