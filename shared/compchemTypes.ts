/**
 * Shared computational chemistry types and reserved analysis-row keys.
 *
 * Extra structured artifacts (parameters, audit, Q&A history, metadata) are
 * stored in the existing `analyses` table under reserved `direction` markers
 * (following the existing `__overview__` pattern) so MySQL production schemas
 * stay 100% backward-compatible with zero destructive migrations.
 */

export const OVERVIEW_DIRECTION = "__overview__";
export const PARAMS_DIRECTION = "__params__";
export const AUDIT_DIRECTION = "__audit__";
export const QA_DIRECTION = "__qa__";
export const META_DIRECTION = "__meta__";
export const ARTIFACTS_DIRECTION = "__artifacts__";

export const OVERVIEW_LABEL_CN = "总览与批判";

export const RESERVED_DIRECTIONS = new Set<string>([
  OVERVIEW_DIRECTION,
  PARAMS_DIRECTION,
  AUDIT_DIRECTION,
  QA_DIRECTION,
  META_DIRECTION,
  ARTIFACTS_DIRECTION,
]);

export function isReservedDirection(direction: string): boolean {
  return RESERVED_DIRECTIONS.has(direction);
}

export function isInternalArtifactDirection(direction: string): boolean {
  return (
    direction === PARAMS_DIRECTION ||
    direction === AUDIT_DIRECTION ||
    direction === QA_DIRECTION ||
    direction === META_DIRECTION ||
    direction === ARTIFACTS_DIRECTION
  );
}

export type SourceType = "pdf" | "docx" | "text" | "arxiv" | "doi" | "demo";

export interface TokenUsageSummary {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  calls: number;
}

/** A literal quotation and where it stands, e.g. "Main · p. 3 · Methods". */
export interface EvidenceRef {
  quote: string;
  source: string;
}

export interface DetectedTerm {
  name: string;
  count: number;
  evidence?: EvidenceRef;
  /** Named outside the methods only, while the methods name an alternative. */
  mentionOnly?: boolean;
}

export interface ExtractedNumericHint {
  value: number;
  rawValue: string;
  unit: string;
  context: string;
  category: "energy" | "cutoff" | "timestep" | "duration" | "temperature" | "pressure" | "distance" | "convergence" | "other";
}

export interface CompChemPreScan {
  software: DetectedTerm[];
  functionals: DetectedTerm[];
  dispersion: DetectedTerm[];
  basisSets: DetectedTerm[];
  postHfMethods: DetectedTerm[];
  forceFields: DetectedTerm[];
  mlPotentials: DetectedTerm[];
  solvationModels: DetectedTerm[];
  ensembles: DetectedTerm[];
  thermostats: DetectedTerm[];
  enhancedSampling: DetectedTerm[];
  openScienceLinks: string[];
  hasSiMention: boolean;
  hasBsse: boolean;
  hasZpe: boolean;
  hasSpinPolarization: boolean;
  hasDftPlusU: boolean;
  hasBondConstraints: boolean;
  hasConvergenceSpec: boolean;
  hasErrorBars: boolean;
  hasPmeOrEwald: boolean;
  hasFixedChargeWarningCandidate: boolean;
  hasOpenShellHint: boolean;
  hasBandGapOrCtHint: boolean;
  hasPeriodicDft: boolean;
  cutoffEvValues: number[];
  cutoffRyValues: number[];
  mdTimestepFsValues: number[];
  mdDurationNsValues: number[];
  pbcCutoffAngstromValues: number[];
  boxLengthAngstromValues: number[];
  kPointMeshes: string[];
  temperatureKValues: number[];
  numericHints: ExtractedNumericHint[];
  // Added in the evidence release. Optional: stored analyses may predate them.
  /** Charge-density or multigrid cutoffs. Never a plane-wave ENCUT/ecutwfc. */
  densityCutoffRyValues?: number[];
  softwareVersions?: string[];
  /** Spacing between k-points in 1/Å, as an alternative to a mesh. */
  kPointSpacings?: number[];
  levelsOfTheory?: Array<{ method: string; basis: string }>;
  solvents?: string[];
  hubbardUValues?: number[];
  vacuumAngstromValues?: number[];
  mdEquilibrationNsValues?: number[];
  /** Temperatures stated together with a simulation, in order of appearance. */
  mdTemperatureKValues?: number[];
  hasAimd?: boolean;
  hasSpinUnpolarizedStatement?: boolean;
  hasConvergenceMention?: boolean;
  usesPlaneWaves?: boolean;
  /** Quotations for the numeric fields and flags above, by field name. */
  evidence?: Record<string, EvidenceRef>;
}

export interface PaperSection {
  key: string;
  label: string;
  start: number;
  end: number;
  charCount: number;
}

export interface PaperMeta {
  sourceType: SourceType;
  authors?: string[];
  year?: number | null;
  journal?: string | null;
  doi?: string | null;
  arxivId?: string | null;
  sourceUrl?: string | null;
  sourceNote?: string | null;
  pageCount?: number | null;
  charCount: number;
  wordCount: number;
  hasSupplement?: boolean;
  supplementFileName?: string | null;
  supplementCharCount?: number | null;
  modelUsed?: string | null;
  fastModelUsed?: string | null;
  provider?: string | null;
  contextBudget?: number | null;
  analysisDurationMs?: number | null;
  tokenUsage?: TokenUsageSummary | null;
  sections?: PaperSection[];
  preScan?: CompChemPreScan;
  isDemo?: boolean;
}

export type ParamCategory =
  | "System"
  | "Software"
  | "DFT"
  | "QC/Post-HF"
  | "MD"
  | "MC/GCMC"
  | "MLIP"
  | "Solvation"
  | "Convergence"
  | "Validation"
  | "General";

export interface CompChemParameterItem {
  category: ParamCategory;
  parameter: string;
  value: string;
  unit?: string;
  sectionRef?: string;
  sourceQuote?: string;
  status: "reported" | "inferred" | "missing";
}

export interface QuantitativeResult {
  metric: string;
  value: string;
  unit?: string;
  condition?: string;
  comparison?: string;
  sourceQuote?: string;
  grounded?: boolean;
}

export interface EquationItem {
  label: string;
  latex: string;
  meaning: string;
}

export interface ReproducibilityGap {
  missingItem: string;
  impact: string;
  severity: "high" | "medium" | "low";
}

export interface StructuredParams {
  systemStudied: string;
  software: string[];
  functionals: string[];
  dispersion: string[];
  basisOrCutoff: string[];
  kPoints: string[];
  forceFieldsOrPotentials: string[];
  solvation: string[];
  ensemblesAndConditions: string[];
  convergenceCriteria: string[];
  openScienceLinks: string[];
  parameters: CompChemParameterItem[];
  quantitativeResults: QuantitativeResult[];
  equations: EquationItem[];
  reproducibilityGaps: ReproducibilityGap[];
}

export type AuditStatus = "pass" | "warn" | "fail" | "info";

export interface AuditCheck {
  id: string;
  category:
    | "Software & Versions"
    | "Model & Potential"
    | "Numerical Precision"
    | "Sampling & PBC"
    | "Error & Validation"
    | "Data & Code";
  title: string;
  status: AuditStatus;
  detail: string;
  recommendation?: string;
  /** Literal quotation behind the finding, if it rests on one. */
  evidence?: string;
  evidenceSource?: string;
}

export interface AuditDimensionScore {
  dimension: string;
  dimensionCn: string;
  score: number; // 0..100
  maxWeight: number;
  passed: number;
  total: number;
  /** False when no rule applies to this paper. Such dimensions carry no weight. */
  applicable?: boolean;
}

export interface NumericGroundingItem {
  metric: string;
  rawValue: string;
  unit?: string;
  verified: boolean;
  matchedSnippet?: string;
}

export interface AuditReport {
  overallScore: number; // 0..100
  grade: "A" | "B" | "C" | "D";
  summary: string;
  dimensions: AuditDimensionScore[];
  checks: AuditCheck[];
  grounding: {
    verifiedCount: number;
    totalChecked: number;
    items: NumericGroundingItem[];
  };
  generatedAt: string;
}

export interface QaCitation {
  label: string;
  snippet: string;
}

export interface QaMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: QaCitation[];
  grounding?: {
    verifiedCount: number;
    totalChecked: number;
    unverified: Array<{ rawValue: string; unit: string }>;
  };
  model?: string;
  createdAt: string;
}

export type ArtifactFormat =
  | "vasp-poscar"
  | "vasp-incar"
  | "vasp-kpoints"
  | "vasp-outcar"
  | "cif"
  | "xyz"
  | "qe-pw"
  | "lammps-in"
  | "gromacs-mdp"
  | "cp2k-inp"
  | "gaussian-gjf"
  | "gaussian-log"
  | "orca-inp"
  | "orca-out"
  | "unknown";

export interface ParsedStructure {
  formula: string;
  atomCount: number;
  species: Array<{ element: string; count: number }>;
  cellLengthsA?: [number, number, number];
  cellAnglesDeg?: [number, number, number];
  latticeVectorsA?: [[number, number, number], [number, number, number], [number, number, number]];
  volumeA3?: number;
  spaceGroup?: string;
  coordinates?: Array<{ element: string; x: number; y: number; z: number }>;
  coordinatesTruncated?: boolean;
  suggestedKMesh?: [number, number, number];
  hasMagneticElements?: boolean;
  totalElectrons?: number;
  isOddElectron?: boolean;
}

export interface ArtifactSelfIssue {
  severity: "fail" | "warn" | "info";
  code: string;
  title: string;
  detail: string;
}

export interface ParsedArtifact {
  filename: string;
  format: ArtifactFormat;
  kind: "structure" | "input" | "output" | "unknown";
  software?: string;
  softwareVersion?: string;
  functional?: string;
  dispersion?: string;
  basisSet?: string;
  solvation?: string;
  solvent?: string;
  charge?: number;
  multiplicity?: number;
  cutoffEv?: number;
  cutoffRy?: number;
  densityCutoffRy?: number;
  kPointMesh?: string;
  spinPolarized?: boolean;
  hubbardUValues?: number[];
  timestepFs?: number;
  mdSteps?: number;
  mdDurationNs?: number;
  temperatureK?: number;
  ensemble?: string;
  thermostat?: string;
  pbcCutoffA?: number;
  bondConstraints?: string;
  normalTermination?: boolean;
  scfConverged?: boolean;
  imaginaryFreqCount?: number;
  finalEnergy?: string;
  structure?: ParsedStructure;
  issues: ArtifactSelfIssue[];
  rawSummary: Record<string, string | number | boolean | string[]>;
}

export type ArtifactDiffStatus =
  | "match"
  | "mismatch"
  | "paper_only"
  | "artifact_only"
  | "artifact_issue";

export interface ArtifactDiffItem {
  field: string;
  label: string;
  status: ArtifactDiffStatus;
  paperValue?: string;
  artifactValue?: string;
  artifactFile?: string;
  detail: string;
  evidence?: EvidenceRef;
}

export interface ArtifactDiffReport {
  artifacts: ParsedArtifact[];
  items: ArtifactDiffItem[];
  summary: {
    matched: number;
    mismatched: number;
    paperOnly: number;
    artifactOnly: number;
    artifactIssues: number;
    totalChecks: number;
  };
  generatedAt: string;
}

export type PeerReviewLanguage = "zh" | "en" | "bilingual";
export type PeerReviewVenue = "general" | "nature" | "acs" | "rsc" | "jcp";

export interface PeerReviewComment {
  id: string;
  severity: "major" | "minor";
  category: string;
  title: string;
  titleEn: string;
  finding: string;
  findingEn: string;
  question: string;
  questionEn: string;
  evidence?: string;
  source?: string;
}

export interface JournalChecklistItem {
  id: string;
  label: string;
  labelEn: string;
  satisfied: boolean;
  status: "pass" | "warn" | "fail" | "info";
  detail: string;
  evidence?: string;
  source?: string;
}

export interface PeerReviewDraft {
  title: string;
  venue: PeerReviewVenue;
  language: PeerReviewLanguage;
  overallSummary: string;
  majorComments: PeerReviewComment[];
  minorComments: PeerReviewComment[];
  checklist: JournalChecklistItem[];
  generatedAt: string;
}

export interface ComparabilityWarning {
  severity: "high" | "medium";
  category: string;
  title: string;
  detail: string;
  affectedPapers: string[];
}

export interface ComparisonMatrixRow {
  title: string;
  software: string[];
  versions: string[];
  functionals: string[];
  dispersion: string[];
  basisOrCutoff: string[];
  kPoints: string[];
  forceFields: string[];
  mlPotentials: string[];
  solvation: string[];
  ensembles: string[];
  thermostats: string[];
  timestepFs: number[];
  durationNs: number[];
  temperatureK: number[];
  openScienceLinks: string[];
  auditScore: number | null;
  auditGrade: string | null;
}

export interface ComparisonReport {
  papers: string[];
  commonMethods: Record<string, string[]>;
  differentOrMissing: string[];
  matrix: ComparisonMatrixRow[];
  comparabilityWarnings: ComparabilityWarning[];
  markdown: string;
}

export interface ComparePaperProfile {
  id: number;
  title: string;
  fileName: string;
  status: string;
  abstract: string | null;
  keywords: string[];
  directions: string[];
  createdAt: string;
  meta: PaperMeta | null;
  params: StructuredParams | null;
  audit: AuditReport | null;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
