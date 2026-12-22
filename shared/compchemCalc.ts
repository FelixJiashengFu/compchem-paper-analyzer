/**
 * Pure computational chemistry calculators using exact/CODATA-2018 physical constants.
 * Used both in the interactive CompChem Lab workbench and in automated sanity checks.
 */

export const PHYS_CONST = {
  /** eV to kJ/mol */
  EV_TO_KJ_MOL: 96.48533212,
  /** eV to kcal/mol */
  EV_TO_KCAL_MOL: 23.06054783,
  /** Hartree (E_h) to eV */
  HARTREE_TO_EV: 27.211386245988,
  /** Rydberg (Ry) to eV */
  RYDBERG_TO_EV: 13.605693122994,
  /** eV to wavenumber cm^-1 */
  EV_TO_CM_INV: 8065.543937,
  /** Boltzmann constant in eV/K */
  KB_EV_PER_K: 8.617333262e-5,
  /** Boltzmann constant in kJ/(mol·K) */
  R_KJ_PER_MOL_K: 8.314462618e-3,
  /** Boltzmann constant in kcal/(mol·K) */
  R_KCAL_PER_MOL_K: 1.987204259e-3,
  /** Planck constant in J·s */
  H_J_S: 6.62607015e-34,
  /** Boltzmann constant in J/K */
  KB_J_PER_K: 1.380649e-23,
  /** hc in eV·nm */
  HC_EV_NM: 1239.841984,
} as const;

export type EnergyUnit =
  | "ev"
  | "mev"
  | "kj_mol"
  | "kcal_mol"
  | "hartree"
  | "rydberg"
  | "cm_inv"
  | "kelvin"
  | "nm";

export interface EnergyUnitMeta {
  id: EnergyUnit;
  label: string;
  symbol: string;
  decimals: number;
}

export const ENERGY_UNITS: EnergyUnitMeta[] = [
  { id: "ev", label: "电子伏特", symbol: "eV", decimals: 5 },
  { id: "mev", label: "毫电子伏特", symbol: "meV", decimals: 2 },
  { id: "kj_mol", label: "千焦每摩尔", symbol: "kJ/mol", decimals: 3 },
  { id: "kcal_mol", label: "千卡每摩尔", symbol: "kcal/mol", decimals: 3 },
  { id: "hartree", label: "哈特里", symbol: "Eh", decimals: 6 },
  { id: "rydberg", label: "里德伯", symbol: "Ry", decimals: 6 },
  { id: "cm_inv", label: "波数", symbol: "cm⁻¹", decimals: 2 },
  { id: "kelvin", label: "等效温度", symbol: "K", decimals: 1 },
  { id: "nm", label: "对应波长", symbol: "nm", decimals: 2 },
];

export function energyToEv(value: number, unit: EnergyUnit): number {
  if (!Number.isFinite(value)) return NaN;
  switch (unit) {
    case "ev":
      return value;
    case "mev":
      return value / 1000;
    case "kj_mol":
      return value / PHYS_CONST.EV_TO_KJ_MOL;
    case "kcal_mol":
      return value / PHYS_CONST.EV_TO_KCAL_MOL;
    case "hartree":
      return value * PHYS_CONST.HARTREE_TO_EV;
    case "rydberg":
      return value * PHYS_CONST.RYDBERG_TO_EV;
    case "cm_inv":
      return value / PHYS_CONST.EV_TO_CM_INV;
    case "kelvin":
      return value * PHYS_CONST.KB_EV_PER_K;
    case "nm":
      return value === 0 ? NaN : PHYS_CONST.HC_EV_NM / value;
  }
}

export function evToAllEnergyUnits(ev: number): Record<EnergyUnit, number> {
  return {
    ev,
    mev: ev * 1000,
    kj_mol: ev * PHYS_CONST.EV_TO_KJ_MOL,
    kcal_mol: ev * PHYS_CONST.EV_TO_KCAL_MOL,
    hartree: ev / PHYS_CONST.HARTREE_TO_EV,
    rydberg: ev / PHYS_CONST.RYDBERG_TO_EV,
    cm_inv: ev * PHYS_CONST.EV_TO_CM_INV,
    kelvin: ev / PHYS_CONST.KB_EV_PER_K,
    nm: ev > 0 ? PHYS_CONST.HC_EV_NM / ev : NaN,
  };
}

export function convertEnergy(value: number, from: EnergyUnit): Record<EnergyUnit, number> {
  return evToAllEnergyUnits(energyToEv(value, from));
}

export interface EyringResult {
  ratePerSec: number;
  halfLifeSec: number;
  regime: "ultra-fast" | "room-temp-feasible" | "slow" | "kinetically-blocked";
  regimeCn: string;
}

/**
 * Eyring transition state theory:
 *   k = (k_B T / h) * exp(-ΔG‡ / (R T))   (κ = 1)
 */
export function computeEyringRate(deltaGkJMol: number, tempK: number): EyringResult {
  if (!Number.isFinite(deltaGkJMol) || !Number.isFinite(tempK) || tempK <= 0) {
    return { ratePerSec: NaN, halfLifeSec: NaN, regime: "slow", regimeCn: "参数无效" };
  }
  const prefactor = (PHYS_CONST.KB_J_PER_K * tempK) / PHYS_CONST.H_J_S;
  const exponent = -deltaGkJMol / (PHYS_CONST.R_KJ_PER_MOL_K * tempK);
  const clamped = Math.max(-700, Math.min(700, exponent));
  const ratePerSec = prefactor * Math.exp(clamped);
  const halfLifeSec = ratePerSec > 0 ? Math.LN2 / ratePerSec : Infinity;
  let regime: EyringResult["regime"] = "room-temp-feasible";
  let regimeCn = "常规时间尺度可发生";
  if (halfLifeSec < 1e-3) {
    regime = "ultra-fast";
    regimeCn = "极快（毫秒以内）";
  } else if (halfLifeSec > 86400 * 365) {
    regime = "kinetically-blocked";
    regimeCn = "动力学受阻（年尺度以上）";
  } else if (halfLifeSec > 3600) {
    regime = "slow";
    regimeCn = "较慢（小时至年尺度）";
  }
  return { ratePerSec, halfLifeSec, regime, regimeCn };
}

/**
 * Boltzmann population ratio N2 / N1 = exp(-ΔE / (k_B T)) for ΔE in eV.
 */
export function computeBoltzmannRatio(deltaEv: number, tempK: number): {
  ratioN2OverN1: number;
  p1Fraction: number;
  p2Fraction: number;
} {
  if (!Number.isFinite(deltaEv) || !Number.isFinite(tempK) || tempK <= 0) {
    return { ratioN2OverN1: NaN, p1Fraction: NaN, p2Fraction: NaN };
  }
  const expArg = Math.max(-700, Math.min(700, -deltaEv / (PHYS_CONST.KB_EV_PER_K * tempK)));
  const ratio = Math.exp(expArg);
  if (!Number.isFinite(ratio)) {
    return { ratioN2OverN1: ratio, p1Fraction: 0, p2Fraction: 1 };
  }
  const p1 = 1 / (1 + ratio);
  return { ratioN2OverN1: ratio, p1Fraction: p1, p2Fraction: ratio / (1 + ratio) };
}

export interface MdPbcCheckResult {
  halfBoxAngstrom: number;
  marginAngstrom: number;
  minimumImageOk: boolean;
  totalTimeNs: number;
  timestepWarning: string | null;
  summary: string;
}

export function checkMdPbcSanity(params: {
  boxLengthA: number;
  cutoffA: number;
  timestepFs: number;
  steps: number;
  hasConstraints: boolean;
}): MdPbcCheckResult {
  const halfBox = params.boxLengthA / 2;
  const margin = halfBox - params.cutoffA;
  const minimumImageOk = margin > 0;
  const totalTimeNs = (params.timestepFs * params.steps) / 1e6;
  let timestepWarning: string | null = null;
  if (params.timestepFs > 4) {
    timestepWarning = "步长 > 4 fs 可能导致积分发散（除非使用特殊粗粒化力场如 Martini）。";
  } else if (params.timestepFs >= 2 && !params.hasConstraints) {
    timestepWarning = "步长 ≥ 2 fs 且未启用氢键约束（SHAKE/LINCS/HMR），C–H/O–H 高频振动可能失稳。";
  }
  const summary = minimumImageOk
    ? `满足最小镜像约定（r_cut = ${params.cutoffA} Å < L/2 = ${halfBox.toFixed(2)} Å，余量 ${margin.toFixed(2)} Å）。`
    : `不满足最小镜像条件（r_cut = ${params.cutoffA} Å ≥ L/2 = ${halfBox.toFixed(2)} Å），需核对相邻周期镜像是否重复计入。`;
  return {
    halfBoxAngstrom: halfBox,
    marginAngstrom: margin,
    minimumImageOk,
    totalTimeNs,
    timestepWarning,
    summary,
  };
}

export interface KPointSuggestion {
  mesh: [number, number, number];
  meshString: string;
  actualSpacingInvA: [number, number, number];
  isGammaOnlySuitable: boolean;
  totalGridPoints: number;
}

/**
 * Orthorhombic reciprocal-space Monkhorst-Pack estimator:
 *   k_i = max(1, ceil(2π / (L_i * Δk)))
 * where Δk is target spacing in Å^-1 (e.g. 0.04 for insulators, 0.02-0.03 for metals).
 */
export function suggestKPointMesh(
  a: number,
  b: number,
  c: number,
  targetSpacingInvA = 0.04
): KPointSuggestion {
  const safe = (v: number) => (Number.isFinite(v) && v > 0 ? v : 10);
  const safeDk = Number.isFinite(targetSpacingInvA) && targetSpacingInvA > 0 ? targetSpacingInvA : 0.04;
  const dims = [safe(a), safe(b), safe(c)];
  const mesh = dims.map((L) => Math.max(1, Math.ceil((2 * Math.PI) / (L * safeDk)))) as [
    number,
    number,
    number,
  ];
  const actual = dims.map((L, idx) => (2 * Math.PI) / (L * mesh[idx])) as [number, number, number];
  return {
    mesh,
    meshString: `${mesh[0]}×${mesh[1]}×${mesh[2]}`,
    actualSpacingInvA: actual,
    isGammaOnlySuitable: mesh[0] === 1 && mesh[1] === 1 && mesh[2] === 1,
    totalGridPoints: mesh[0] * mesh[1] * mesh[2],
  };
}

export function formatScientificDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "∞";
  if (seconds < 1e-9) return `${(seconds * 1e12).toFixed(2)} ps`;
  if (seconds < 1e-6) return `${(seconds * 1e9).toFixed(2)} ns`;
  if (seconds < 1e-3) return `${(seconds * 1e6).toFixed(2)} µs`;
  if (seconds < 1) return `${(seconds * 1e3).toFixed(2)} ms`;
  if (seconds < 60) return `${seconds.toFixed(2)} s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(2)} min`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(2)} h`;
  if (seconds < 86400 * 365) return `${(seconds / 86400).toFixed(1)} 天`;
  const years = seconds / (86400 * 365);
  return years > 1e4 ? `${years.toExponential(2)} 年` : `${years.toFixed(1)} 年`;
}
