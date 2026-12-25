/**
 * Zero-dependency parser for real computational chemistry artifacts:
 *   - Structures: VASP POSCAR/CONTCAR, CIF, XYZ
 *   - Inputs: VASP INCAR/KPOINTS, Quantum ESPRESSO pw.in, LAMMPS in.*,
 *             GROMACS .mdp, CP2K .inp, Gaussian .gjf/.com, ORCA .inp
 *   - Outputs/logs: Gaussian .log/.out, ORCA .out, VASP OUTCAR
 *
 * Designed to stay fast under py_mini_racer (slices head+tail for large logs).
 */

import type {
  ArtifactFormat,
  ArtifactSelfIssue,
  ParsedArtifact,
  ParsedStructure,
} from "./compchemTypes";
import { PHYS_CONST, suggestKPointMesh } from "./compchemCalc";
import { functionalInfo } from "./methodKeywords";

const MAX_ARTIFACT_BYTES = 4 * 1024 * 1024;
const MAX_COORDS_FOR_DECK = 200;

const ATOMIC_NUMBER: Record<string, number> = {
  H: 1, He: 2, Li: 3, Be: 4, B: 5, C: 6, N: 7, O: 8, F: 9, Ne: 10,
  Na: 11, Mg: 12, Al: 13, Si: 14, P: 15, S: 16, Cl: 17, Ar: 18, K: 19, Ca: 20,
  Sc: 21, Ti: 22, V: 23, Cr: 24, Mn: 25, Fe: 26, Co: 27, Ni: 28, Cu: 29, Zn: 30,
  Ga: 31, Ge: 32, As: 33, Se: 34, Br: 35, Kr: 36, Rb: 37, Sr: 38, Y: 39, Zr: 40,
  Nb: 41, Mo: 42, Tc: 43, Ru: 44, Rh: 45, Pd: 46, Ag: 47, Cd: 48, In: 49, Sn: 50,
  Sb: 51, Te: 52, I: 53, Xe: 54, Cs: 55, Ba: 56, La: 57, Ce: 58, Pr: 59, Nd: 60,
  Pm: 61, Sm: 62, Eu: 63, Gd: 64, Tb: 65, Dy: 66, Ho: 67, Er: 68, Tm: 69, Yb: 70,
  Lu: 71, Hf: 72, Ta: 73, W: 74, Re: 75, Os: 76, Ir: 77, Pt: 78, Au: 79, Hg: 80,
  Tl: 81, Pb: 82, Bi: 83, Po: 84, At: 85, Rn: 86, Fr: 87, Ra: 88, Ac: 89, Th: 90,
  Pa: 91, U: 92, Np: 93, Pu: 94, Am: 95, Cm: 96, Bk: 97, Cf: 98, Es: 99, Fm: 100,
  Md: 101, No: 102, Lr: 103,
};

const MAGNETIC_ELEMENTS = new Set([
  "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Mo", "Ru", "Rh", "Pd", "W", "Ir", "Pt",
  "Ce", "Nd", "Sm", "Eu", "Gd", "Tb", "Dy", "Er", "Yb", "U",
]);

function normalizeElem(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z]/g, "");
  if (!cleaned) return "";
  return cleaned[0].toUpperCase() + cleaned.slice(1).toLowerCase();
}

function buildFormula(species: Array<{ element: string; count: number }>): string {
  return species.map(({ element, count }) => (count === 1 ? element : `${element}${count}`)).join("");
}

function summarizeElements(
  coords: Array<{ element: string; x: number; y: number; z: number }>,
  explicitSpecies?: Array<{ element: string; count: number }>
) {
  const counts = new Map<string, number>();
  if (explicitSpecies && explicitSpecies.length) {
    for (const s of explicitSpecies) counts.set(s.element, (counts.get(s.element) ?? 0) + s.count);
  } else {
    for (const c of coords) counts.set(c.element, (counts.get(c.element) ?? 0) + 1);
  }
  const species = Array.from(counts, ([element, count]) => ({ element, count }));
  const atomCount = species.reduce((acc, s) => acc + s.count, 0);
  const formula = buildFormula(species);
  const hasMagneticElements = species.some((s) => MAGNETIC_ELEMENTS.has(s.element));
  let totalElectrons = 0;
  let allKnown = species.length > 0;
  for (const s of species) {
    const z = ATOMIC_NUMBER[s.element];
    if (!z) {
      allKnown = false;
      break;
    }
    totalElectrons += z * s.count;
  }
  return {
    species,
    atomCount,
    formula,
    hasMagneticElements,
    totalElectrons: allKnown ? totalElectrons : undefined,
    isOddElectron: allKnown ? totalElectrons % 2 === 1 : undefined,
  };
}

function vecNorm(v: [number, number, number]): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function angleDeg(u: [number, number, number], v: [number, number, number]): number {
  const nu = vecNorm(u);
  const nv = vecNorm(v);
  if (!(nu > 0 && nv > 0)) return 90;
  const dot = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (nu * nv);
  return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
}

function det3(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number]
): number {
  return (
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  );
}

function cellVectorsFromParams(
  a: number,
  b: number,
  c: number,
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number
): [[number, number, number], [number, number, number], [number, number, number]] {
  const rad = Math.PI / 180;
  const alpha = alphaDeg * rad;
  const beta = betaDeg * rad;
  const gamma = gammaDeg * rad;
  const cosA = Math.cos(alpha);
  const cosB = Math.cos(beta);
  const cosG = Math.cos(gamma);
  const sinG = Math.sin(gamma) || 1e-6;
  const va: [number, number, number] = [a, 0, 0];
  const vb: [number, number, number] = [b * cosG, b * sinG, 0];
  const cx = c * cosB;
  const cy = (c * (cosA - cosB * cosG)) / sinG;
  const czSq = Math.max(0, c * c - cx * cx - cy * cy);
  const vc: [number, number, number] = [cx, cy, Math.sqrt(czSq)];
  return [va, vb, vc];
}

function sliceHeadTail(raw: string, headChars = 180_000, tailChars = 220_000): string {
  const limited = raw.length > MAX_ARTIFACT_BYTES ? raw.slice(0, MAX_ARTIFACT_BYTES) : raw;
  if (limited.length <= headChars + tailChars) return limited;
  return limited.slice(0, headChars) + "\n\n... [TRUNCATED MIDDLE] ...\n\n" + limited.slice(-tailChars);
}

export function detectArtifactFormat(filename = "", content = ""): ArtifactFormat {
  const base = filename.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const head = content.slice(0, 8192);

  if (/Entering Gaussian System/i.test(head)) return "gaussian-log";
  if (/O\s+R\s+C\s+A|^\s*\*?\s*Program Version \d/m.test(head) && /TOTAL RUN TIME|SCF CONVERGED|CARTESIAN COORDINATES|ORCA TERMINATED/i.test(content.slice(-16384) + head)) {
    return "orca-out";
  }
  if (/^\s*vasp\.\d+\.\d+/im.test(head) || (/POTCAR:/i.test(head) && /ENCUT\s*=/i.test(head))) {
    return "vasp-outcar";
  }
  if (base === "outcar" || base.startsWith("outcar")) return "vasp-outcar";
  if (base === "incar" || base.startsWith("incar")) return "vasp-incar";
  if (base === "kpoints" || base.startsWith("kpoints")) return "vasp-kpoints";
  if (base === "poscar" || base === "contcar" || base.endsWith(".vasp")) return "vasp-poscar";
  if (base.endsWith(".cif")) return "cif";
  if (base.endsWith(".xyz")) return "xyz";
  if (base.endsWith(".mdp")) return "gromacs-mdp";
  if (base.endsWith(".gjf") || base.endsWith(".com")) return "gaussian-gjf";
  if (base.endsWith(".lmp") || /^in\./.test(base)) return "lammps-in";
  if (base === "pw.in" || base.endsWith(".pw.in")) return "qe-pw";

  // Content-based detection
  if (/&CONTROL\b/i.test(head) && /&SYSTEM\b/i.test(head)) return "qe-pw";
  if (/&FORCE_EVAL\b/i.test(head) || /&GLOBAL\b/i.test(head)) return "cp2k-inp";
  if (/^\s*!\s+[A-Za-z0-9]/m.test(head) && /\*\s*(?:xyz|int|gzmt)\s+[+-]?\d+\s+\d+/i.test(head)) {
    return "orca-inp";
  }
  if (/^\s*#[pPtTnN]?\s+[A-Za-z0-9]/m.test(head) && !/^# === VASP/i.test(head)) {
    return "gaussian-gjf";
  }
  if (/\b(?:units\s+(?:real|metal|electron|si|lj)|pair_style\s+|atom_style\s+)\b/i.test(head)) {
    return "lammps-in";
  }
  if (/\b(?:integrator\s*=|tcoupl\s*=|nsteps\s*=|coulombtype\s*=)\b/i.test(head)) {
    return "gromacs-mdp";
  }
  if (/\b_cell_length_a\b/i.test(head) || /^\s*data_[A-Za-z0-9_-]+/m.test(head)) return "cif";
  if (/\bENCUT\s*=|\bISPIN\s*=|\bEDIFFG?\s*=|\bIVDW\s*=/i.test(head)) return "vasp-incar";
  if (/Automatic\s+mesh/i.test(head) && /^\s*(?:Gamma|Monkhorst)/im.test(head)) return "vasp-kpoints";

  // POSCAR structural heuristic: line 2 is numeric scale, lines 3-5 have 3 floats
  const lines = head.split(/\r?\n/);
  if (lines.length >= 8) {
    const scaleOk = /^\s*[+-]?\d+(?:\.\d+)?\s*$/.test(lines[1] ?? "");
    const vecOk = [2, 3, 4].every((idx) => /^\s*(?:[+-]?\d+(?:\.\d+)?\s+){2}[+-]?\d+(?:\.\d+)?\s*$/.test(lines[idx] ?? ""));
    if (scaleOk && vecOk) return "vasp-poscar";
    // XYZ: line 1 integer, lines 3+ element x y z
    if (/^\s*\d+\s*$/.test(lines[0] ?? "") && /^\s*[A-Za-z]{1,2}\s+[+-]?\d/.test(lines[2] ?? "")) {
      return "xyz";
    }
  }
  if (base.endsWith(".inp")) {
    return /&(?:GLOBAL|FORCE_EVAL)/i.test(head) ? "cp2k-inp" : "orca-inp";
  }
  if (base.endsWith(".log") || base.endsWith(".out")) {
    if (/Gaussian/i.test(head)) return "gaussian-log";
    if (/ORCA/i.test(head)) return "orca-out";
  }
  return "unknown";
}

function parsePoscar(content: string): ParsedStructure | undefined {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length < 8) return undefined;
  const rawScale = Number(lines[1].trim());
  if (!Number.isFinite(rawScale) || rawScale === 0) return undefined;
  const vecs = [2, 3, 4].map((i) => {
    const parts = lines[i].trim().split(/\s+/).map(Number);
    return parts.length >= 3 ? ([parts[0], parts[1], parts[2]] as [number, number, number]) : null;
  });
  if (vecs.some((v) => !v)) return undefined;
  const rawMat = vecs as [[number, number, number], [number, number, number], [number, number, number]];
  const rawVol = Math.abs(det3(rawMat[0], rawMat[1], rawMat[2]));
  if (!(rawVol > 0)) return undefined;
  const scale = rawScale < 0 ? Math.cbrt(-rawScale / rawVol) : rawScale;
  const latticeVectorsA: [[number, number, number], [number, number, number], [number, number, number]] = [
    [rawMat[0][0] * scale, rawMat[0][1] * scale, rawMat[0][2] * scale],
    [rawMat[1][0] * scale, rawMat[1][1] * scale, rawMat[1][2] * scale],
    [rawMat[2][0] * scale, rawMat[2][1] * scale, rawMat[2][2] * scale],
  ];
  const a = vecNorm(latticeVectorsA[0]);
  const b = vecNorm(latticeVectorsA[1]);
  const c = vecNorm(latticeVectorsA[2]);
  const alpha = angleDeg(latticeVectorsA[1], latticeVectorsA[2]);
  const beta = angleDeg(latticeVectorsA[0], latticeVectorsA[2]);
  const gamma = angleDeg(latticeVectorsA[0], latticeVectorsA[1]);
  const volumeA3 = Math.abs(det3(latticeVectorsA[0], latticeVectorsA[1], latticeVectorsA[2]));

  let cursor = 5;
  const tokens5 = lines[cursor].trim().split(/\s+/);
  let elemNames: string[] = [];
  if (tokens5.every((t) => /^[A-Za-z]{1,2}\d*$/.test(t))) {
    elemNames = tokens5.map(normalizeElem);
    cursor++;
  }
  const countTokens = (lines[cursor] ?? "").trim().split(/\s+/).map(Number);
  if (!countTokens.length || countTokens.some((n) => !Number.isInteger(n) || n <= 0)) return undefined;
  cursor++;
  if (!elemNames.length) {
    elemNames = countTokens.map((_, i) => `X${i + 1}`);
  }
  const species = elemNames.map((el, i) => ({ element: el, count: countTokens[i] ?? 0 })).filter((s) => s.count > 0);
  if (/^\s*s/i.test(lines[cursor] ?? "")) cursor++; // Selective dynamics
  const modeLine = (lines[cursor] ?? "").trim();
  const isCartesian = /^[ck]/i.test(modeLine);
  cursor++;

  const totalAtoms = species.reduce((acc, s) => acc + s.count, 0);
  const expandedElems: string[] = [];
  for (const s of species) {
    for (let i = 0; i < s.count; i++) expandedElems.push(s.element);
  }

  const coords: Array<{ element: string; x: number; y: number; z: number }> = [];
  const cap = Math.min(totalAtoms, MAX_COORDS_FOR_DECK);
  for (let i = 0; i < cap && cursor + i < lines.length; i++) {
    const parts = lines[cursor + i].trim().split(/\s+/).slice(0, 3).map(Number);
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) break;
    const [u, v, w] = parts;
    if (isCartesian) {
      coords.push({ element: expandedElems[i] ?? "X", x: u * scale, y: v * scale, z: w * scale });
    } else {
      coords.push({
        element: expandedElems[i] ?? "X",
        x: u * latticeVectorsA[0][0] + v * latticeVectorsA[1][0] + w * latticeVectorsA[2][0],
        y: u * latticeVectorsA[0][1] + v * latticeVectorsA[1][1] + w * latticeVectorsA[2][1],
        z: u * latticeVectorsA[0][2] + v * latticeVectorsA[1][2] + w * latticeVectorsA[2][2],
      });
    }
  }
  const summary = summarizeElements(coords, species);
  return {
    ...summary,
    cellLengthsA: [Number(a.toFixed(4)), Number(b.toFixed(4)), Number(c.toFixed(4))],
    cellAnglesDeg: [Number(alpha.toFixed(2)), Number(beta.toFixed(2)), Number(gamma.toFixed(2))],
    latticeVectorsA,
    volumeA3: Number(volumeA3.toFixed(2)),
    coordinates: coords,
    coordinatesTruncated: totalAtoms > MAX_COORDS_FOR_DECK,
    suggestedKMesh: suggestKPointMesh(a, b, c, 0.04).mesh,
  };
}

function stripCifUncertainty(raw: string): number {
  const cleaned = raw.replace(/\([^)]*\)/g, "").trim();
  return Number(cleaned);
}

function parseCif(content: string): ParsedStructure | undefined {
  const readNumTag = (tag: string): number | undefined => {
    const m = new RegExp(`^\\s*${tag}\\s+([0-9.]+(?:\\(\\d+\\))?)`, "im").exec(content);
    if (!m) return undefined;
    const v = stripCifUncertainty(m[1]);
    return Number.isFinite(v) ? v : undefined;
  };
  const a = readNumTag("_cell_length_a");
  const b = readNumTag("_cell_length_b");
  const c = readNumTag("_cell_length_c");
  const alpha = readNumTag("_cell_angle_alpha") ?? 90;
  const beta = readNumTag("_cell_angle_beta") ?? 90;
  const gamma = readNumTag("_cell_angle_gamma") ?? 90;

  const sgMatch = /^\s*(?:_symmetry_space_group_name_H-M|_space_group_name_H-M_alt)\s+['"]?([^'"\n]+)['"]?/im.exec(content);
  const spaceGroup = sgMatch?.[1]?.trim();

  // Parse _atom_site_* loop if present
  const coords: Array<{ element: string; x: number; y: number; z: number }> = [];
  let totalRows = 0;
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*loop_\s*$/i.test(lines[i])) continue;
    const cols: string[] = [];
    let j = i + 1;
    while (j < lines.length && /^\s*_[A-Za-z0-9_.-]+\s*$/.test(lines[j])) {
      cols.push(lines[j].trim().toLowerCase());
      j++;
    }
    if (!cols.some((col) => col.startsWith("_atom_site_"))) continue;
    const symIdx = cols.indexOf("_atom_site_type_symbol");
    const lblIdx = cols.indexOf("_atom_site_label");
    const fxIdx = cols.indexOf("_atom_site_fract_x");
    const fyIdx = cols.indexOf("_atom_site_fract_y");
    const fzIdx = cols.indexOf("_atom_site_fract_z");
    const cxIdx = cols.indexOf("_atom_site_cartn_x");
    const cyIdx = cols.indexOf("_atom_site_cartn_y");
    const czIdx = cols.indexOf("_atom_site_cartn_z");
    const useCart = fxIdx < 0 && cxIdx >= 0 && cyIdx >= 0 && czIdx >= 0;
    const vecs = a && b && c ? cellVectorsFromParams(a, b, c, alpha, beta, gamma) : null;

    for (; j < lines.length; j++) {
      const row = lines[j].trim();
      if (!row || row.startsWith("#") || row.startsWith("_") || /^loop_$/i.test(row) || /^data_/i.test(row)) break;
      const parts = row.match(/'[^']*'|"[^"]*"|\S+/g);
      if (!parts || parts.length < cols.length) break;
      totalRows++;
      if (coords.length >= MAX_COORDS_FOR_DECK) continue;
      const rawElem = (symIdx >= 0 ? parts[symIdx] : lblIdx >= 0 ? parts[lblIdx] : "X").replace(/['"]/g, "");
      const element = normalizeElem(rawElem.replace(/\d+[+-]?$/, ""));
      if (!element) continue;
      if (useCart) {
        const x = stripCifUncertainty(parts[cxIdx]);
        const y = stripCifUncertainty(parts[cyIdx]);
        const z = stripCifUncertainty(parts[czIdx]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) coords.push({ element, x, y, z });
      } else if (fxIdx >= 0 && fyIdx >= 0 && fzIdx >= 0) {
        const u = stripCifUncertainty(parts[fxIdx]);
        const v = stripCifUncertainty(parts[fyIdx]);
        const w = stripCifUncertainty(parts[fzIdx]);
        if (Number.isFinite(u) && Number.isFinite(v) && Number.isFinite(w)) {
          if (vecs) {
            coords.push({
              element,
              x: u * vecs[0][0] + v * vecs[1][0] + w * vecs[2][0],
              y: u * vecs[0][1] + v * vecs[1][1] + w * vecs[2][1],
              z: u * vecs[0][2] + v * vecs[1][2] + w * vecs[2][2],
            });
          } else {
            coords.push({ element, x: u, y: v, z: w });
          }
        }
      }
    }
    break;
  }

  let explicitSpecies: Array<{ element: string; count: number }> | undefined;
  const formulaMatch = /^\s*_chemical_formula_sum\s+['"]?([^'"\n]+)['"]?/im.exec(content);
  if (formulaMatch && coords.length === 0) {
    const tokens = formulaMatch[1].trim().split(/\s+/);
    const parsed = tokens
      .map((t) => /^([A-Za-z]+)(\d*(?:\.\d+)?)$/.exec(t))
      .filter((m): m is RegExpExecArray => Boolean(m))
      .map((m) => ({ element: normalizeElem(m[1]), count: m[2] ? Math.round(Number(m[2])) : 1 }))
      .filter((x) => x.element && x.count > 0);
    if (parsed.length) explicitSpecies = parsed;
  }

  if (!a && !coords.length && !explicitSpecies) return undefined;
  const summary = summarizeElements(coords, explicitSpecies);
  const latticeVectorsA = a && b && c ? cellVectorsFromParams(a, b, c, alpha, beta, gamma) : undefined;
  const volumeA3 = latticeVectorsA ? Number(Math.abs(det3(latticeVectorsA[0], latticeVectorsA[1], latticeVectorsA[2])).toFixed(2)) : undefined;
  return {
    ...summary,
    atomCount: totalRows || summary.atomCount,
    formula: formulaMatch?.[1]?.replace(/\s+/g, "") || summary.formula || "CIF",
    cellLengthsA: a && b && c ? [a, b, c] : undefined,
    cellAnglesDeg: a && b && c ? [alpha, beta, gamma] : undefined,
    latticeVectorsA,
    volumeA3,
    spaceGroup,
    coordinates: coords.length ? coords : undefined,
    coordinatesTruncated: totalRows > MAX_COORDS_FOR_DECK,
    suggestedKMesh: a && b && c ? suggestKPointMesh(a, b, c, 0.04).mesh : undefined,
  };
}

function parseXyzCoords(lines: string[], startIdx = 0, limit = MAX_COORDS_FOR_DECK): Array<{ element: string; x: number; y: number; z: number }> {
  const coords: Array<{ element: string; x: number; y: number; z: number }> = [];
  for (let i = startIdx; i < lines.length && coords.length < limit; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("*") || trimmed.startsWith("#") || trimmed.startsWith("!")) break;
    const m = /^([A-Za-z]{1,2})\s+([+-]?\d+(?:\.\d+)?(?:[eEdD][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eEdD][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eEdD][+-]?\d+)?)/.exec(trimmed);
    if (!m) continue;
    const element = normalizeElem(m[1]);
    const x = Number(m[2].replace(/[dD]/, "e"));
    const y = Number(m[3].replace(/[dD]/, "e"));
    const z = Number(m[4].replace(/[dD]/, "e"));
    if (element && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      coords.push({ element, x, y, z });
    }
  }
  return coords;
}

function parseXyz(content: string): ParsedStructure | undefined {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length < 3) return undefined;
  const declared = Number(lines[0].trim());
  if (!Number.isInteger(declared) || declared <= 0) return undefined;
  const coords = parseXyzCoords(lines, 2, MAX_COORDS_FOR_DECK);
  if (!coords.length) return undefined;
  const summary = summarizeElements(coords);
  return {
    ...summary,
    atomCount: declared,
    coordinates: coords,
    coordinatesTruncated: declared > MAX_COORDS_FOR_DECK,
  };
}

function mapVaspFunctional(tags: Record<string, string>): string | undefined {
  const lhf = /^t|\.true\./i.test(tags.LHFCALC ?? "");
  const hfscreen = Number(tags.HFSCREEN ?? "0");
  const metagga = (tags.METAGGA ?? "").toUpperCase();
  const gga = (tags.GGA ?? "").toUpperCase();
  if (lhf) {
    if (hfscreen >= 0.15 && hfscreen <= 0.25) return "HSE06";
    if (hfscreen > 0) return "HSE03";
    if (gga === "B3") return "B3LYP";
    return "PBE0";
  }
  if (metagga === "R2SCAN") return "r²SCAN";
  if (metagga === "SCAN") return "SCAN";
  if (metagga === "TPSS") return "TPSS";
  if (gga === "PE") return "PBE";
  if (gga === "RP") return "RPBE";
  if (gga === "PS") return "PBEsol";
  if (gga === "91") return "PW91";
  if (gga === "MK") return "optB86b-vdW";
  if (gga === "BO") return "optB88-vdW";
  if (gga === "ML") return "vdW-DF2";
  if (gga === "BF") return "BEEF-vdW";
  return undefined;
}

function mapVaspDispersion(ivdwRaw?: string): string | undefined {
  const ivdw = Number(ivdwRaw);
  if (!Number.isFinite(ivdw) || ivdw === 0) return undefined;
  if (ivdw === 10) return "D2";
  if (ivdw === 11 || ivdw === 1) return "D3(0)";
  if (ivdw === 12) return "D3(BJ)";
  if (ivdw === 13) return "D4";
  if (ivdw === 2 || ivdw === 20 || ivdw === 21) return "TS (Tkatchenko-Scheffler)";
  if (ivdw === 202) return "MBD";
  return `IVDW=${ivdw}`;
}

function parseVaspIncar(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "VASP";
  const tags: Record<string, string> = {};
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    const clean = line.split(/[!#]/)[0].trim();
    if (!clean) continue;
    for (const stmt of clean.split(";")) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(stmt);
      if (m) tags[m[1].toUpperCase()] = m[2].trim();
    }
  }
  if (tags.ENCUT) {
    const n = Number(tags.ENCUT);
    if (Number.isFinite(n)) out.cutoffEv = n;
  }
  out.functional = mapVaspFunctional(tags);
  out.dispersion = mapVaspDispersion(tags.IVDW);
  if (tags.ISPIN) out.spinPolarized = tags.ISPIN.trim() === "2";
  if (tags.LDAUU) {
    const us = tags.LDAUU.split(/\s+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (us.length) out.hubbardUValues = us;
  }
  if (tags.POTIM && tags.IBRION === "0") {
    const dt = Number(tags.POTIM);
    if (Number.isFinite(dt)) out.timestepFs = dt;
    if (tags.NSW) {
      const nsw = Number(tags.NSW);
      if (Number.isFinite(nsw) && Number.isFinite(dt)) {
        out.mdSteps = nsw;
        out.mdDurationNs = Number(((nsw * dt) / 1e6).toPrecision(4));
      }
    }
    if (tags.TEBEG) {
      const t = Number(tags.TEBEG);
      if (Number.isFinite(t)) out.temperatureK = t;
    }
    out.ensemble = tags.SMASS === "-3" ? "NVE" : tags.ISIF === "3" ? "NPT" : "NVT";
    if (tags.SMASS !== undefined && Number(tags.SMASS) >= 0) out.thermostat = "Nosé-Hoover";
  }
  if (tags.LSOL && /^t|\.true\./i.test(tags.LSOL)) out.solvation = "VASPsol";
  out.rawSummary = tags;

  if (out.spinPolarized === false && tags.MAGMOM) {
    out.issues.push({
      severity: "warn",
      code: "vasp-spin-magmom",
      title: "ISPIN = 1 但设置了 MAGMOM",
      detail: "INCAR 中设置了 MAGMOM，但 ISPIN = 1 会关闭自旋极化计算。",
    });
  }
}

function parseVaspKpoints(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "VASP";
  const lines = content.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})(?:\s|$)/.exec(lines[i]);
    if (m && i >= 2) {
      out.kPointMesh = `${m[1]}×${m[2]}×${m[3]}`;
      out.rawSummary.kPointMesh = out.kPointMesh;
      break;
    }
  }
}

function parseQePw(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "Quantum ESPRESSO";
  const readVal = (key: string) => {
    const m = new RegExp(`\\b${key}\\s*=\\s*(['"]?)([^'",\\n!]+)\\1`, "i").exec(content);
    return m?.[2]?.trim();
  };
  const ecutwfc = Number(readVal("ecutwfc"));
  if (Number.isFinite(ecutwfc) && ecutwfc > 0) out.cutoffRy = ecutwfc;
  const ecutrho = Number(readVal("ecutrho"));
  if (Number.isFinite(ecutrho) && ecutrho > 0) out.densityCutoffRy = ecutrho;
  const inputDft = readVal("input_dft");
  if (inputDft) out.functional = functionalInfo(inputDft)?.name ?? inputDft;
  const vdw = (readVal("vdw_corr") ?? "").toLowerCase();
  const d3ver = readVal("dftd3_version");
  if (vdw.includes("d3")) out.dispersion = d3ver === "4" ? "D3(BJ)" : d3ver === "3" ? "D3(0)" : "D3 (unspecified)";
  else if (vdw.includes("d2")) out.dispersion = "D2";
  else if (vdw.includes("ts")) out.dispersion = "TS (Tkatchenko-Scheffler)";
  else if (vdw.includes("mbd")) out.dispersion = "MBD";
  const nspin = readVal("nspin");
  if (nspin) out.spinPolarized = nspin === "2";
  const kpMatch = /K_POINTS[\s{]+automatic[\s}]*\n\s*(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})/i.exec(content);
  if (kpMatch) out.kPointMesh = `${kpMatch[1]}×${kpMatch[2]}×${kpMatch[3]}`;
  if (out.cutoffRy && out.densityCutoffRy && out.densityCutoffRy < out.cutoffRy * 4) {
    out.issues.push({
      severity: "warn",
      code: "qe-ecutrho-low",
      title: "ecutrho 低于 4 × ecutwfc",
      detail: `pw.in 中 ecutrho (${out.densityCutoffRy} Ry) < 4 × ecutwfc (${out.cutoffRy} Ry)，对 PAW/USPP 通常偏低。`,
    });
  }
}

function parseLammps(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "LAMMPS";
  const cleanLines = content
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.split("#")[0].trim())
    .filter(Boolean);
  let units = "lj";
  for (const line of cleanLines) {
    const u = /^units\s+(\S+)/i.exec(line);
    if (u) units = u[1].toLowerCase();
    const dt = /^timestep\s+(\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(line);
    if (dt) {
      const val = Number(dt[1]);
      if (Number.isFinite(val)) {
        out.timestepFs =
          units === "real" ? val : units === "metal" ? val * 1000 : units === "electron" ? val * 0.0241888 : val;
      }
    }
    const pair = /^pair_style\s+(\S+)(?:\s+(\d+(?:\.\d+)?))?/i.exec(line);
    if (pair && pair[2]) {
      const cut = Number(pair[2]);
      if (Number.isFinite(cut) && cut >= 2 && cut <= 50) out.pbcCutoffA = cut;
    }
    const fixThermo = /^fix\s+\S+\s+\S+\s+(nvt|npt|nve|langevin)\b(.*)$/i.exec(line);
    if (fixThermo) {
      const mode = fixThermo[1].toUpperCase();
      if (["NVT", "NPT", "NVE"].includes(mode)) out.ensemble = mode;
      if (mode === "LANGEVIN") out.thermostat = "Langevin";
      else if (mode === "NVT" || mode === "NPT") out.thermostat = "Nosé-Hoover";
      const tm = /\btemp\s+(\d+(?:\.\d+)?)/i.exec(fixThermo[2]);
      if (tm) out.temperatureK = Number(tm[1]);
    }
    if (/^fix\s+\S+\s+\S+\s+(shake|rattle)\b/i.test(line)) out.bondConstraints = "SHAKE";
    const runM = /^run\s+(\d+)/i.exec(line);
    if (runM) {
      const steps = Number(runM[1]);
      if (Number.isFinite(steps)) out.mdSteps = steps;
    }
  }
  if (out.mdSteps && out.timestepFs) {
    out.mdDurationNs = Number(((out.mdSteps * out.timestepFs) / 1e6).toPrecision(4));
  }
  out.rawSummary = { units, ...(out.timestepFs ? { timestepFs: out.timestepFs } : {}) };
  if (out.timestepFs && out.timestepFs >= 2 && !out.bondConstraints) {
    out.issues.push({
      severity: "warn",
      code: "lammps-dt-no-shake",
      title: "LAMMPS 步长 ≥ 2 fs 但未见 SHAKE/RATTLE",
      detail: `积分步长为 ${out.timestepFs} fs，若为全原子含氢体系，缺少 fix shake/rattle 可能导致能量漂移。`,
    });
  }
}

function parseGromacsMdp(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "GROMACS";
  const kv: Record<string, string> = {};
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    const clean = line.split(";")[0].trim();
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(clean);
    if (m) kv[m[1].toLowerCase().replace(/_/g, "-")] = m[2].trim();
  }
  const dtPs = Number(kv.dt);
  if (Number.isFinite(dtPs) && dtPs > 0) out.timestepFs = Number((dtPs * 1000).toPrecision(4));
  const nsteps = Number(kv.nsteps);
  if (Number.isFinite(nsteps) && nsteps > 0) {
    out.mdSteps = nsteps;
    if (out.timestepFs) out.mdDurationNs = Number(((nsteps * out.timestepFs) / 1e6).toPrecision(4));
  }
  const tcoupl = kv.tcoupl;
  const pcoupl = kv.pcoupl;
  if (tcoupl && !/^no$/i.test(tcoupl)) {
    out.thermostat = /v-rescale/i.test(tcoupl)
      ? "V-rescale / Bussi"
      : /nose/i.test(tcoupl)
        ? "Nosé-Hoover"
        : /berendsen/i.test(tcoupl)
          ? "Berendsen"
          : tcoupl;
  }
  if (pcoupl && !/^no$/i.test(pcoupl)) out.ensemble = "NPT";
  else if (tcoupl && !/^no$/i.test(tcoupl)) out.ensemble = "NVT";
  else if (kv.integrator === "md") out.ensemble = "NVE";
  if (kv["ref-t"]) {
    const t = Number(kv["ref-t"].split(/\s+/)[0]);
    if (Number.isFinite(t)) out.temperatureK = t;
  }
  if (kv.constraints && !/^none$/i.test(kv.constraints)) out.bondConstraints = kv.constraints;
  const rvdw = Number(kv.rvdw ?? kv.rcoulomb);
  if (Number.isFinite(rvdw) && rvdw > 0) out.pbcCutoffA = Number((rvdw * 10).toPrecision(4));
  out.rawSummary = kv;
  if (out.timestepFs && out.timestepFs >= 2 && (!kv.constraints || /^none$/i.test(kv.constraints))) {
    out.issues.push({
      severity: "warn",
      code: "mdp-dt-no-constraints",
      title: "GROMACS dt ≥ 2 fs 但未启用 constraints",
      detail: `dt = ${out.timestepFs} fs 且 constraints = ${kv.constraints ?? "none"}，C–H/O–H 键振动可能失稳。`,
    });
  }
}

function parseCp2kInp(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "CP2K";
  const cutM = /^\s*CUTOFF\s+(\d+(?:\.\d+)?)/im.exec(content);
  if (cutM) out.densityCutoffRy = Number(cutM[1]);
  const basisM = /^\s*BASIS_SET\s+(\S+)/im.exec(content);
  if (basisM) out.basisSet = basisM[1];
  const xcM = /&XC_FUNCTIONAL\s+([A-Za-z0-9_-]+)/i.exec(content);
  if (xcM) out.functional = functionalInfo(xcM[1])?.name ?? xcM[1];
  else if (/&PBE\b/i.test(content)) out.functional = "PBE";
  else if (/&BLYP\b/i.test(content)) out.functional = "BLYP";
  if (/DFT_?D3\s*\(?BJ\)?|D3BJ/i.test(content)) out.dispersion = "D3(BJ)";
  else if (/DFTD3/i.test(content)) out.dispersion = "D3 (unspecified)";
  if (/^\s*(?:UKS|LSD)\s+(?:T|\.TRUE\.|TRUE)\b/im.test(content)) out.spinPolarized = true;
  const ensM = /^\s*ENSEMBLE\s+(\S+)/im.exec(content);
  if (ensM) out.ensemble = ensM[1].toUpperCase();
  const dtM = /^\s*TIMESTEP\s+(?:\[fs\]\s+)?(\d+(?:\.\d+)?)/im.exec(content);
  if (dtM) out.timestepFs = Number(dtM[1]);
  const stepsM = /^\s*STEPS\s+(\d+)/im.exec(content);
  if (stepsM) out.mdSteps = Number(stepsM[1]);
  if (out.timestepFs && out.mdSteps) {
    out.mdDurationNs = Number(((out.mdSteps * out.timestepFs) / 1e6).toPrecision(4));
  }
  const tempM = /^\s*TEMPERATURE\s+(\d+(?:\.\d+)?)/im.exec(content);
  if (tempM) out.temperatureK = Number(tempM[1]);
  const abcM = /^\s*ABC\s+(?:\[angstrom\]\s+)?(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)/im.exec(content);
  if (abcM) {
    const [a, b, c] = [Number(abcM[1]), Number(abcM[2]), Number(abcM[3])];
    out.structure = {
      formula: "CP2K-Cell",
      atomCount: 0,
      species: [],
      cellLengthsA: [a, b, c],
      cellAnglesDeg: [90, 90, 90],
      suggestedKMesh: suggestKPointMesh(a, b, c, 0.04).mesh,
    };
  }
}

function parseRouteKeywords(route: string, out: ParsedArtifact): void {
  const f = functionalInfo(route);
  if (f) out.functional = f.name;
  const basisM = /\/\s*([A-Za-z0-9+*()-]+)(?=\s|$)/.exec(route);
  if (basisM) out.basisSet = basisM[1];
  if (/EmpiricalDispersion\s*=\s*GD3BJ|\bD3BJ\b/i.test(route)) out.dispersion = "D3(BJ)";
  else if (/EmpiricalDispersion\s*=\s*GD3|\bD3ZERO\b|\bD3\b/i.test(route)) out.dispersion = "D3(0)";
  else if (/EmpiricalDispersion\s*=\s*GD2|\bD2\b/i.test(route)) out.dispersion = "D2";
  else if (/\bD4\b/i.test(route)) out.dispersion = "D4";
  if (/\bSMD\b/i.test(route)) out.solvation = "SMD";
  else if (/\b(?:IEF)?PCM\b/i.test(route)) out.solvation = "PCM/IEFPCM";
  else if (/\bCPCM\b/i.test(route)) out.solvation = "C-PCM";
  const solvM = /Solvent\s*=\s*([A-Za-z0-9_-]+)|(?:SMD|CPCM)\(\s*([A-Za-z0-9_-]+)\s*\)/i.exec(route);
  if (solvM) out.solvent = (solvM[1] || solvM[2]).toLowerCase();
}

function checkChargeMultiplicityConsistency(out: ParsedArtifact): void {
  if (!out.structure || out.charge === undefined || out.multiplicity === undefined) return;
  if (out.structure.totalElectrons === undefined) return;
  const electrons = out.structure.totalElectrons - out.charge;
  const parity = Math.abs(electrons) % 2;
  const multParity = (out.multiplicity - 1) % 2;
  if (parity !== multParity) {
    out.issues.push({
      severity: "fail",
      code: "charge-mult-parity",
      title: "电子数奇偶性与自旋多重度矛盾",
      detail: `净电荷 ${out.charge} 时总电子数为 ${electrons}（${parity ? "奇数" : "偶数"}），但自旋多重度设为 ${out.multiplicity}，物理上不可自洽。`,
    });
  }
}

function parseGaussianGjf(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "Gaussian";
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const routeIdx = lines.findIndex((l) => /^\s*#/.test(l));
  const route = routeIdx >= 0 ? lines.slice(routeIdx, routeIdx + 3).join(" ") : content;
  parseRouteKeywords(route, out);
  const cmIdx = lines.findIndex((l, i) => i > routeIdx && /^\s*[+-]?\d+\s+\d+\s*(?:!.*)?$/.test(l));
  if (cmIdx >= 0) {
    const cm = /^\s*([+-]?\d+)\s+(\d+)/.exec(lines[cmIdx])!;
    out.charge = Number(cm[1]);
    out.multiplicity = Number(cm[2]);
    const coords = parseXyzCoords(lines, cmIdx + 1);
    if (coords.length) out.structure = { ...summarizeElements(coords), coordinates: coords };
    checkChargeMultiplicityConsistency(out);
  }
}

function parseOrcaInp(content: string, out: ParsedArtifact): void {
  out.kind = "input";
  out.software = "ORCA";
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const bang = lines.filter((l) => /^\s*!/.test(l)).join(" ");
  parseRouteKeywords(bang, out);
  if (!out.basisSet) {
    const basisTok = bang
      .replace(/^!/, "")
      .trim()
      .split(/\s+/)
      .find((t) => /^(?:def2-|cc-p|aug-cc-|6-31|ma-def2)/i.test(t));
    if (basisTok) out.basisSet = basisTok;
  }
  const xyzIdx = lines.findIndex((l) => /^\s*\*\s*xyz\s+[+-]?\d+\s+\d+/i.test(l));
  if (xyzIdx >= 0) {
    const cm = /xyz\s+([+-]?\d+)\s+(\d+)/i.exec(lines[xyzIdx])!;
    out.charge = Number(cm[1]);
    out.multiplicity = Number(cm[2]);
    const coords = parseXyzCoords(lines, xyzIdx + 1);
    if (coords.length) out.structure = { ...summarizeElements(coords), coordinates: coords };
    checkChargeMultiplicityConsistency(out);
  }
}

function parseGaussianLog(raw: string, out: ParsedArtifact): void {
  out.kind = "output";
  out.software = "Gaussian";
  const text = sliceHeadTail(raw);
  const verM = /Gaussian\s+(03|09|16)/i.exec(text);
  if (verM) out.softwareVersion = `Gaussian ${verM[1]}`;
  const routeM = /^\s*#[pPtTnN]?\s+[^\n]+/m.exec(text);
  if (routeM) parseRouteKeywords(routeM[0], out);
  const cmM = /Charge\s*=\s*([+-]?\d+)\s+Multiplicity\s*=\s*(\d+)/i.exec(text);
  if (cmM) {
    out.charge = Number(cmM[1]);
    out.multiplicity = Number(cmM[2]);
  }
  const normal = /Normal termination of Gaussian/i.test(text);
  const errored = /Error termination/i.test(text);
  out.normalTermination = normal && !errored;
  const scfMatches = Array.from(text.matchAll(/SCF Done:\s+E\([^)]+\)\s*=\s*([+-]?\d+\.\d+)/g));
  if (scfMatches.length) {
    out.scfConverged = true;
    out.finalEnergy = `${scfMatches[scfMatches.length - 1][1]} Hartree`;
  }
  const freqs = Array.from(text.matchAll(/Frequencies\s*--\s*([^\n]+)/g))
    .flatMap((m) => m[1].trim().split(/\s+/).map(Number))
    .filter(Number.isFinite);
  if (freqs.length) {
    out.imaginaryFreqCount = freqs.filter((f) => f < 0).length;
  }
  if (!out.normalTermination) {
    out.issues.push({
      severity: "fail",
      code: "gaussian-abnormal-termination",
      title: "Gaussian 计算未正常结束",
      detail: errored ? "日志包含 Error termination。" : "未在日志尾部检测到 Normal termination。",
    });
  }
  if (out.imaginaryFreqCount && out.imaginaryFreqCount > 1) {
    out.issues.push({
      severity: "warn",
      code: "gaussian-multiple-imag-freq",
      title: `检测到 ${out.imaginaryFreqCount} 个虚频`,
      detail: "极小点应无虚频（0），一阶过渡态应恰有 1 个虚频。",
    });
  } else if (out.imaginaryFreqCount === 1 && !/\b(?:TS|Opt\s*=\s*[^)]*TS|QST[23])\b/i.test(routeM?.[0] ?? "")) {
    out.issues.push({
      severity: "info",
      code: "gaussian-one-imag-freq",
      title: "检测到 1 个虚频",
      detail: "若目标是局域极小点（非过渡态），存在虚频说明结构未收敛到极小值。",
    });
  }
}

function parseOrcaOut(raw: string, out: ParsedArtifact): void {
  out.kind = "output";
  out.software = "ORCA";
  const text = sliceHeadTail(raw);
  const verM = /Program Version\s+(\d+\.\d+\.\d+)/i.exec(text);
  if (verM) out.softwareVersion = `ORCA ${verM[1]}`;
  const inputLines = Array.from(text.matchAll(/\|\s*\d+>\s*!\s*([^\n]+)/g), (m) => m[1]).join(" ");
  if (inputLines) parseRouteKeywords(inputLines, out);
  out.normalTermination = /\*\*\*\*ORCA TERMINATED NORMALLY\*\*\*\*/i.test(text);
  out.scfConverged = /SCF CONVERGED AFTER/i.test(text);
  const enMatches = Array.from(text.matchAll(/FINAL SINGLE POINT ENERGY\s+([+-]?\d+\.\d+)/g));
  if (enMatches.length) out.finalEnergy = `${enMatches[enMatches.length - 1][1]} Hartree`;
  const imagCount = (text.match(/\*\*\*imaginary mode\*\*\*/gi) ?? []).length;
  if (/VIBRATIONAL FREQUENCIES/i.test(text)) out.imaginaryFreqCount = imagCount;
  if (!out.normalTermination) {
    out.issues.push({
      severity: "fail",
      code: "orca-abnormal-termination",
      title: "ORCA 输出未正常结束",
      detail: "未在输出尾部检测到 ORCA TERMINATED NORMALLY。",
    });
  }
  if (out.imaginaryFreqCount && out.imaginaryFreqCount > 1) {
    out.issues.push({
      severity: "warn",
      code: "orca-multiple-imag-freq",
      title: `ORCA 检测到 ${out.imaginaryFreqCount} 个虚频`,
      detail: "高于 1 个虚频通常表示存在高阶鞍点或未完全弛豫的自由度。",
    });
  }
}

function parseVaspOutcar(raw: string, out: ParsedArtifact): void {
  out.kind = "output";
  out.software = "VASP";
  const text = sliceHeadTail(raw);
  const verM = /\bvasp\.(\d+\.\d+\.\d+)/i.exec(text);
  if (verM) out.softwareVersion = `VASP ${verM[1]}`;
  const encutM = /ENCUT\s*=\s*(\d+(?:\.\d+)?)\s*eV/i.exec(text);
  if (encutM) out.cutoffEv = Number(encutM[1]);
  const ispinM = /ISPIN\s*=\s*(\d)/i.exec(text);
  if (ispinM) out.spinPolarized = ispinM[1] === "2";
  const ivdwM = /IVDW\s*=\s*(\d+)/i.exec(text);
  if (ivdwM) out.dispersion = mapVaspDispersion(ivdwM[1]);
  const ggaM = /GGA\s*=\s*([A-Z0-9]{2})/i.exec(text);
  const lhfM = /LHFCALC\s*=\s*([TF])/i.exec(text);
  out.functional = mapVaspFunctional({ GGA: ggaM?.[1] ?? "", LHFCALC: lhfM?.[1] ?? "" });
  const kptsM = /NKPTS\s*=\s*(\d+)/i.exec(text);
  if (kptsM) out.rawSummary.nkpts = Number(kptsM[1]);
  const converged = /reached required accuracy/i.test(text);
  out.normalTermination = converged || /General timing and accounting informations/i.test(text);
  const totens = Array.from(text.matchAll(/energy\s+without\s+entropy=\s*([+-]?\d+\.\d+)/g));
  if (totens.length) out.finalEnergy = `${totens[totens.length - 1][1]} eV`;
  if (!converged && /EDIFFG/i.test(text)) {
    out.issues.push({
      severity: "warn",
      code: "vasp-not-converged",
      title: "OUTCAR 未检测到 ionic convergence",
      detail: "未找到 'reached required accuracy'，离子弛豫可能达到了 NSW 上限。",
    });
  }
}

export function parseArtifact(content: string, filename = "artifact.txt"): ParsedArtifact {
  const format = detectArtifactFormat(filename, content);
  const out: ParsedArtifact = {
    filename,
    format,
    kind: "unknown",
    issues: [],
    rawSummary: {},
  };

  if (format === "vasp-poscar") {
    out.kind = "structure";
    out.software = "VASP";
    out.structure = parsePoscar(content);
  } else if (format === "cif") {
    out.kind = "structure";
    out.structure = parseCif(content);
  } else if (format === "xyz") {
    out.kind = "structure";
    out.structure = parseXyz(content);
  } else if (format === "vasp-incar") {
    parseVaspIncar(content, out);
  } else if (format === "vasp-kpoints") {
    parseVaspKpoints(content, out);
  } else if (format === "vasp-outcar") {
    parseVaspOutcar(content, out);
  } else if (format === "qe-pw") {
    parseQePw(content, out);
  } else if (format === "lammps-in") {
    parseLammps(content, out);
  } else if (format === "gromacs-mdp") {
    parseGromacsMdp(content, out);
  } else if (format === "cp2k-inp") {
    parseCp2kInp(content, out);
  } else if (format === "gaussian-gjf") {
    parseGaussianGjf(content, out);
  } else if (format === "gaussian-log") {
    parseGaussianLog(content, out);
  } else if (format === "orca-inp") {
    parseOrcaInp(content, out);
  } else if (format === "orca-out") {
    parseOrcaOut(content, out);
  }

  if (out.structure?.cellLengthsA && out.pbcCutoffA) {
    const minL = Math.min(...out.structure.cellLengthsA);
    if (out.pbcCutoffA >= minL / 2) {
      out.issues.push({
        severity: "fail",
        code: "artifact-mic-violation",
        title: "非键截断半径不满足最小镜像约定",
        detail: `r_cut = ${out.pbcCutoffA} Å ≥ L_min / 2 = ${(minL / 2).toFixed(2)} Å。`,
      });
    }
  }

  return out;
}
