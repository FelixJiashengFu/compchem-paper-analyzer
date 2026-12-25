/**
 * Offline computational chemistry input-deck skeleton generator.
 *
 * Reads the paper's extracted StructuredParams & CompChemPreScan and generates
 * annotated, ready-to-edit templates for:
 *   - VASP (INCAR + KPOINTS)
 *   - Quantum ESPRESSO (pw.in)
 *   - LAMMPS (in.lammps)
 *   - GROMACS (md.mdp)
 *   - CP2K (cp2k.inp)
 *   - Gaussian 16 (.gjf)
 *   - ORCA 6 (.inp)
 */

import type { CompChemPreScan, ParsedArtifact, StructuredParams } from "./compchemTypes";
import { PHYS_CONST, suggestKPointMesh } from "./compchemCalc";
import { usedMethods } from "./settings";
import {
  SOLVENTS,
  functionalInfo,
  gaussianBasis,
  orcaBasis,
  type FunctionalInfo,
} from "./methodKeywords";

export type InputDeckTarget = "vasp" | "qe" | "lammps" | "gromacs" | "cp2k" | "gaussian" | "orca";

export interface InputDeckResult {
  target: InputDeckTarget;
  label: string;
  fileName: string;
  language: string;
  content: string;
  notes: string[];
}

type Dispersion = "none" | "D2" | "D3(BJ)" | "D3(0)" | "D3?" | "D4" | "TS" | "MBD" | "XDM" | "other";

function dispersionOf(preScan?: CompChemPreScan, params?: StructuredParams | null): { kind: Dispersion; label: string } {
  const label = [...(params?.dispersion ?? []), ...(preScan?.dispersion.map((d) => d.name) ?? [])][0] ?? "";
  const kind: Dispersion = !label
    ? "none"
    : /D3\s*-?\s*\(?\s*BJ/i.test(label)
      ? "D3(BJ)"
      : /D3\s*\(\s*(?:0|zero)/i.test(label)
        ? "D3(0)"
        : /D3/i.test(label)
          ? "D3?"
          : /D4/i.test(label)
            ? "D4"
            : /D2/i.test(label)
              ? "D2"
              : /^TS|Tkatchenko/i.test(label)
                ? "TS"
                : /MBD/i.test(label)
                  ? "MBD"
                  : /XDM/i.test(label)
                    ? "XDM"
                    : "other";
  return { kind, label };
}

/** Which functional belongs in this deck, and which basis set was used with it. */
function methodFor(target: InputDeckTarget, preScan?: CompChemPreScan, params?: StructuredParams | null) {
  const names = [...(params?.functionals ?? []), ...(preScan?.functionals.map((f) => f.name) ?? [])];
  const levels = preScan?.levelsOfTheory ?? [];
  const anyBasis = preScan?.basisSets.find((b) => !/^(?:PAW|USPP|NC\/ONCV|GTH)$/i.test(b.name))?.name;
  if (target === "gaussian" || target === "orca") {
    const level = levels[0];
    const name = level?.method ?? names[0];
    return { name, info: name ? functionalInfo(name) : undefined, basis: level?.basis ?? anyBasis };
  }
  // A functional quoted only with a Gaussian basis set was not the plane-wave one.
  const info = names
    .map(functionalInfo)
    .find((f): f is FunctionalInfo => Boolean(f) && !levels.some((l) => l.method === f!.name));
  const name = info?.name ?? names[0];
  return { name, info: info ?? (name ? functionalInfo(name) : undefined), basis: anyBasis };
}

function parseMesh(raw?: string): [number, number, number] | null {
  if (!raw) return null;
  const m = /(\d{1,2})\s*[x×]\s*(\d{1,2})\s*[x×]\s*(\d{1,2})/i.exec(raw);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function generateInputDeck(
  target: InputDeckTarget,
  scan?: CompChemPreScan,
  params?: StructuredParams | null,
  structureArtifact?: ParsedArtifact | null
): InputDeckResult {
  const preScan = scan && usedMethods(scan);
  const { name: func, info, basis } = methodFor(target, preScan, params);
  const { kind: dispKind, label: disp } = dispersionOf(preScan, params);
  const funcLabel = func ?? "未检出";
  const struct = structureArtifact?.structure;
  const system = struct?.formula ? `${params?.systemStudied ? params.systemStudied + " " : ""}[${struct.formula}]`.trim() : params?.systemStudied;
  /** Every number says whether it was read in the paper or is only a default. */
  const origin = (found: unknown, comment = "!") => `  ${comment} ${found ? "from the paper" : "default, not stated in the paper"}`;
  const cutoffFound = Boolean(preScan?.cutoffEvValues.length || preScan?.cutoffRyValues.length);
  const encut = preScan?.cutoffEvValues.length
    ? Math.max(...preScan.cutoffEvValues)
    : preScan?.cutoffRyValues.length
      ? Math.round(Math.max(...preScan.cutoffRyValues) * PHYS_CONST.RYDBERG_TO_EV)
      : 520;
  const paperMesh = parseMesh(params?.kPoints[0]) ?? parseMesh(preScan?.kPointMeshes[0]);
  const cellMesh = struct?.cellLengthsA
    ? suggestKPointMesh(struct.cellLengthsA[0], struct.cellLengthsA[1], struct.cellLengthsA[2], 0.04).mesh
    : null;
  const kMesh = paperMesh ?? cellMesh ?? suggestKPointMesh(12, 12, 12, 0.04).mesh;
  const spinStated = Boolean(preScan?.hasSpinPolarization);
  const isSpin = spinStated || Boolean(preScan?.hasOpenShellHint) || Boolean(struct?.hasMagneticElements) || Boolean(struct?.isOddElectron);
  const temperatures = preScan?.mdTemperatureKValues?.length
    ? preScan.mdTemperatureKValues
    : (preScan?.temperatureKValues ?? []);
  const tempK = temperatures.find((t) => t >= 290 && t <= 320) ?? temperatures[0] ?? 298.15;
  const dtFs = preScan?.mdTimestepFsValues[0] ?? 1.0;
  const prodNs = preScan?.mdDurationNsValues.length ? Math.max(...preScan.mdDurationNsValues) : 2;
  const pbcCut = preScan?.pbcCutoffAngstromValues[0] ?? 12.5;
  const minCellL = struct?.cellLengthsA ? Math.min(...struct.cellLengthsA) : null;
  const micViolated = minCellL !== null && pbcCut >= minCellL / 2;
  const structCoords = struct?.coordinates?.length ? struct.coordinates : null;
  const molMultiplicity = struct?.isOddElectron ? 2 : 1;
  const coordBlock = structCoords
    ? structCoords
        .slice(0, 120)
        .map((c) => `${c.element.padEnd(3, " ")} ${c.x.toFixed(6).padStart(11, " ")} ${c.y.toFixed(6).padStart(11, " ")} ${c.z.toFixed(6).padStart(11, " ")}`)
        .join("\n") + (structCoords.length > 120 ? `\n# ... (${structCoords.length - 120} more atoms truncated)` : "")
    : null;
  const solvent = SOLVENTS.find((s) => s.name === preScan?.solvents?.[0]);
  const implicit = preScan?.solvationModels.some((s) => s.name === "SMD")
    ? "SMD"
    : preScan?.solvationModels.some((s) => /PCM|COSMO/i.test(s.name))
      ? "PCM"
      : null;
  const dampingNote = "原文未明确 D3 阻尼形式，请核实后再设置色散参数。";
  const unmapped = (program: string) =>
    `${funcLabel} 在 ${program} 中的写法未经手册确认，卡中留空（EDIT_FUNCTIONAL），没有改用其他泛函。`;
  const levelNotes = (basisName: string) => [
    ...(basis ? [] : [`原文未检出局部基组，${basisName} 只是默认值。`]),
    ...(implicit && !solvent ? ["原文未检出溶剂名称，请替换 EDIT_SOLVENT。"] : []),
    ...(preScan?.basisSets.some((b) => /LANL2DZ|SDD/.test(b.name)) && !/LANL2DZ|SDD/.test(basis ?? "")
      ? ["原文对部分元素使用了赝势基组（LANL2DZ/SDD），需改成混合基组输入。"]
      : []),
    ...(structCoords
      ? [`已填入解析结构 ${struct?.formula ?? ""}（${struct?.atomCount ?? structCoords.length} 原子），默认净电荷 0、自旋多重度 ${molMultiplicity}${struct?.isOddElectron ? "（检测到奇数电子）" : ""}。`]
      : ["坐标是 CO₂ 占位示例，0 1 只适合该示例。请按真实体系设置净电荷和自旋多重度。"]),
    ...(isSpin ? ["文中有开壳层或磁性元素线索，自旋多重度需逐一核对。"] : []),
  ];

  if (target === "vasp") {
    const ivdwOf: Partial<Record<Dispersion, string>> = {
      D2: "10  ! Grimme D2",
      "D3(BJ)": "12  ! Grimme D3(BJ)",
      "D3(0)": "11  ! Grimme D3, zero damping",
      D4: "13  ! Grimme D4, needs VASP >= 6.2 built with the DFT-D4 package",
      TS: "20  ! Tkatchenko-Scheffler",
      MBD: "202  ! MBD@rsSCS",
    };
    const ivdw = info?.kind === "vdw-df"
      ? "0   ! Dispersion is already part of this functional"
      : ivdwOf[dispKind] ??
        (dispKind === "none"
          ? "0   ! No dispersion correction found in the paper"
          : "0   ! Placeholder only: verify the dispersion and damping scheme");
    const ggaLine = info?.vasp
      ? info.vasp.join("\n")
      : `# EDIT_FUNCTIONAL: ${func ?? "no functional found in the paper"}; without a tag VASP uses the POTCAR functional`;
    const us = preScan?.hubbardUValues ?? [];
    const plusU = preScan?.hasDftPlusU
      ? `
# DFT+U: the paper gives U = ${us.length ? us.join(", ") + " eV" : "no value"}. Fill one entry per species.
# LDAU     = .TRUE.
# LDAUTYPE = 2
# LDAUL    = EDIT
# LDAUU    = EDIT
# LDAUJ    = EDIT
`
      : "";
    const content = `# === VASP INCAR Skeleton (Generated by CompChem Analyzer) ===
# System: ${system || "edit system name"}
# WARNING: Verify pseudopotentials (POTCAR), magnetic moments, and convergence tests.

SYSTEM = ${system?.slice(0, 60) || "CompChem-Reproduction"}
ISTART = 0
ICHARG = 2
ENCUT  = ${encut}${origin(cutoffFound)}
PREC   = Accurate
LREAL  = Auto

# Electronic structure
${ggaLine}
IVDW   = ${ivdw}
ISPIN  = ${spinStated ? "2  ! Spin polarization stated in the paper; set MAGMOM" : isSpin ? "2  ! Not stated in the paper; magnetic species suspected, set MAGMOM" : "1  ! Switch to 2 for radicals or magnetic species"}
ISMEAR = 0
SIGMA  = 0.05
EDIFF  = 1E-6
NELM   = 120
ALGO   = ${info?.kind === "hybrid" ? "Damped  ! or All; Fast is not suited to hybrid functionals" : info?.kind === "meta-gga" ? "All" : "Fast"}
${plusU}
# Ionic relaxation
IBRION = 2
ISIF   = 2  ! Set ISIF=3 for cell relaxation
NSW    = 200
EDIFFG = -0.02  ! eV/Angstrom (tighten to -0.01 or lower if matching paper)

# Output control
LWAVE  = .FALSE.
LCHARG = .FALSE.

# === KPOINTS ===
# Automatic mesh
# 0
# Gamma
# ${kMesh[0]} ${kMesh[1]} ${kMesh[2]}
# 0 0 0
#${paperMesh ? origin(paperMesh, "") : cellMesh ? `  derived from structure cell (${struct!.cellLengthsA!.map((v) => v.toFixed(2)).join("x")} A)` : origin(false, "")}`;
    return {
      target,
      label: "VASP (INCAR + KPOINTS)",
      fileName: "INCAR",
      language: "ini",
      content,
      notes: [
        `泛函 ${funcLabel}；ENCUT=${encut} eV（${cutoffFound ? "原文" : "默认值"}）；k 点 ${kMesh.join("×")}（${paperMesh ? "原文" : cellMesh ? "由真实晶胞推算" : "默认值"}）。`,
        ...(cellMesh && paperMesh && cellMesh.join("×") !== paperMesh.join("×")
          ? [`按结构晶胞推荐 k 点为 ${cellMesh.join("×")}，与论文 ${paperMesh.join("×")} 存在差异，请核对收敛。`]
          : []),
        ...(info?.vasp ? [] : [func ? unmapped("VASP") : "原文未检出泛函，VASP 会使用 POTCAR 自带的泛函。"]),
        dispKind === "D3?"
          ? dampingNote
          : info?.kind === "vdw-df"
            ? "该泛函自带非局域色散，未再设置 IVDW。"
            : disp
              ? `检出色散标签 ${disp}，请核实 IVDW 映射。`
              : "原文未检出色散标签，请核对 IVDW。",
        ...(!cutoffFound && preScan?.densityCutoffRyValues?.length
          ? ["原文的截断能属于密度或多重网格，不能当作 ENCUT，因此没有换算。"]
          : []),
        ...(preScan?.hasDftPlusU ? ["原文使用 DFT+U，LDAU 部分已列出但保持注释，需按元素填写。"] : []),
        isSpin ? "已设置 ISPIN = 2，请手动配置 MAGMOM。" : "如需计算自由基/磁性体系，请改设 ISPIN = 2。",
      ],
    };
  }

  if (target === "qe") {
    const ecutRy = preScan?.cutoffRyValues.length
      ? Math.max(...preScan.cutoffRyValues)
      : Math.ceil(encut / PHYS_CONST.RYDBERG_TO_EV / 5) * 5;
    const vdwOf: Partial<Record<Dispersion, string>> = {
      D2: "grimme-d2",
      "D3(BJ)": "dft-d3",
      "D3(0)": "dft-d3",
      "D3?": "dft-d3",
      TS: "ts-vdw",
      MBD: "mbd",
      XDM: "xdm",
    };
    const vdwCorr = info?.kind === "vdw-df" ? "none" : (vdwOf[dispKind] ?? "none");
    const d3Version =
      vdwCorr !== "dft-d3"
        ? ""
        : dispKind === "D3(BJ)"
          ? "\n  dftd3_version = 4  ! Becke-Johnson damping"
          : dispKind === "D3(0)"
            ? "\n  dftd3_version = 3  ! zero damping"
            : "\n  ! dftd3_version = EDIT  ! 3 = zero damping (default), 4 = Becke-Johnson; the paper does not say";
    const pseudo = preScan?.basisSets.map((b) => b.name) ?? [];
    const factor = pseudo.includes("NC/ONCV") && !pseudo.includes("PAW") && !pseudo.includes("USPP") ? 4 : 8;
    const density = preScan?.densityCutoffRyValues?.length && preScan.cutoffRyValues.length
      ? Math.max(...preScan.densityCutoffRyValues)
      : null;
    const ecutrho = density && density >= ecutRy * 4 ? density : ecutRy * factor;
    const qeAtoms = structCoords?.slice(0, 120);
    const qeSpecies = struct?.species.length ? struct.species : null;
    const qeCellBlock = struct?.latticeVectorsA
      ? `\nCELL_PARAMETERS angstrom\n${struct.latticeVectorsA.map((v) => `  ${v[0].toFixed(6)}  ${v[1].toFixed(6)}  ${v[2].toFixed(6)}`).join("\n")}`
      : "";
    const qeSpeciesBlock = qeSpecies
      ? `\nATOMIC_SPECIES\n${qeSpecies.map((s) => `  ${s.element.padEnd(3, " ")} 1.0  ${s.element}.UPF  ! TODO: set atomic mass and UPF`).join("\n")}`
      : "";
    const qePosBlock = qeAtoms
      ? `\nATOMIC_POSITIONS angstrom\n${qeAtoms.map((c) => `  ${c.element.padEnd(3, " ")} ${c.x.toFixed(6)}  ${c.y.toFixed(6)}  ${c.z.toFixed(6)}`).join("\n")}`
      : "";
    const content = `! === Quantum ESPRESSO pw.in Skeleton (CompChem Analyzer) ===
! WARNING: Fill ATOMIC_SPECIES pseudo files, CELL_PARAMETERS, and ATOMIC_POSITIONS.

&CONTROL
  calculation   = 'relax'
  prefix        = 'compchem'
  outdir        = './tmp/'
  pseudo_dir    = './pseudo/'
  etot_conv_thr = 1.0D-6
  forc_conv_thr = 1.0D-4
/
&SYSTEM
  ibrav     = 0
  nat       = ${qeAtoms ? qeAtoms.length : "10      ! TODO: replace with actual atom count"}
  ntyp      = ${qeSpecies ? qeSpecies.length : "2       ! TODO: replace with species count"}
  ecutwfc   = ${ecutRy}  ! ~${Math.round(ecutRy * PHYS_CONST.RYDBERG_TO_EV)} eV, ${cutoffFound ? "from the paper" : "default, not stated in the paper"}
  ecutrho   = ${ecutrho}  ! ${density === ecutrho ? "from the paper" : `${factor}x ecutwfc; check pseudopotential requirements`}
  nspin     = ${isSpin ? "2\n  starting_magnetization(1) = 0.5  ! TODO: at least one species must be nonzero" : 1}
  vdw_corr  = '${vdwCorr}'${d3Version}
  occupations = 'smearing'
  smearing  = 'gaussian'
  degauss   = 0.01
/
&ELECTRONS
  conv_thr         = 1.0D-8
  mixing_beta      = 0.4
/
&IONS
/
K_POINTS automatic
  ${kMesh[0]} ${kMesh[1]} ${kMesh[2]} 0 0 0${paperMesh ? origin(paperMesh) : cellMesh ? "  ! derived from structure cell" : origin(false)}${qeSpeciesBlock}${qeCellBlock}${qePosBlock}`;
    return {
      target,
      label: "Quantum ESPRESSO (pw.in)",
      fileName: "pw.in",
      language: "fortran",
      content,
      notes: [
        `ecutwfc ${ecutRy} Ry（${cutoffFound ? "原文" : "默认值"}），ecutrho ${ecutrho} Ry。`,
        `pw.x 默认采用赝势文件里的泛函。请选用 ${funcLabel} 赝势${info?.kind === "hybrid" || info?.kind === "vdw-df" ? "，并另设 input_dft" : ""}。`,
        "请补充 ATOMIC_SPECIES / CELL_PARAMETERS / ATOMIC_POSITIONS 与对应赝势库。",
        ...(dispKind === "D3?" ? [dampingNote] : []),
        ...(dispKind === "D4" ? ["pw.x 的 vdw_corr 没有 D4 选项，这里留为 none，需改用其他程序或方案。"] : []),
      ],
    };
  }

  if (target === "lammps") {
    const runSteps = Math.max(1, Math.round((prodNs * 1e6) / dtFs));
    const hasConstraints = Boolean(preScan?.hasBondConstraints);
    const hasPme = Boolean(preScan?.hasPmeOrEwald);
    const special = [
      ...(preScan?.mlPotentials.map((m) => m.name) ?? []),
      ...(preScan?.forceFields.map((f) => f.name).filter((n) => /^(?:ReaxFF|EAM|Tersoff)/.test(n)) ?? []),
    ];
    const npt = preScan?.ensembles[0]?.name === "NPT";
    const content = `# === LAMMPS Input Skeleton (CompChem Analyzer) ===
# System: ${system || "edit system"}
# WARNING: Verify force-field parameters, partial charges, and box dimensions (r_cut < L/2).

units           real
atom_style      full
boundary        p p p

${micViolated ? `# WARNING: r_cut = ${pbcCut} A >= L_min/2 = ${(minCellL! / 2).toFixed(2)} A in supplied structure! Increase box or reduce cutoff.\n` : ""}${special.length ? `# The paper uses ${special.join(", ")}: replace pair_style, pair_modify and kspace_style accordingly.\n` : ""}pair_style      lj/cut/coul/long ${pbcCut.toFixed(1)}${origin(preScan?.pbcCutoffAngstromValues.length, "#")}
pair_modify     mix arithmetic tail yes
bond_style      harmonic
angle_style     harmonic
dihedral_style  harmonic
${hasPme ? "kspace_style    pppm 1.0e-5" : "kspace_style    pppm 1.0e-5  # Recommended long-range electrostatics"}

read_data       system.data

# Minimization
minimize        1.0e-6 1.0e-8 5000 50000

# Equilibration & Production
velocity        all create ${tempK} 12345 dist gaussian${origin(temperatures.length, "#")}
timestep        ${dtFs}  # fs${preScan?.mdTimestepFsValues.length ? ", from the paper" : ", default, not stated in the paper"}
${hasConstraints || dtFs >= 2 ? "fix             shakeH all shake 1.0e-4 20 0 b 1  # adjust H-bond type ID" : "# fix shakeH all shake 1.0e-4 20 0 b 1  # enable if dt >= 2 fs"}
fix             thermo1 all ${npt ? "npt" : "nvt"} temp ${tempK} ${tempK} 100.0${npt ? " iso 1.0 1.0 1000.0  # pressure in atm, check the paper" : ""}

thermo          1000
thermo_style    custom step temp press etotal pe ke vol density

# Equilibration (200 ps example)
run             ${Math.round(200_000 / dtFs)}

# Production (${prodNs} ns -> ${runSteps} steps at ${dtFs} fs)
reset_timestep  0
dump            traj all custom 1000 dump.lammpstrj id type x y z vx vy vz
compute         mymsd all msd com yes
fix             msdout all ave/time 100 10 1000 c_mymsd[4] file msd.dat
run             ${runSteps}`;
    return {
      target,
      label: "LAMMPS (in.lammps)",
      fileName: "in.lammps",
      language: "bash",
      content,
      notes: [
        ...(special.length ? [`原文使用 ${special.join("、")}，此处的 lj/cut/coul/long 只是占位，必须替换。`] : []),
        `温度 ${tempK} K${temperatures.length > 1 ? `（原文共出现 ${temperatures.join("、")} K，请确认）` : temperatures.length ? "" : "（默认值）"}。`,
        `步长 ${dtFs} fs，总生产时长 ${prodNs} ns（${runSteps.toLocaleString()} 步），截断 ${pbcCut} Å。`,
        ...(micViolated ? [`⚠️ 真实结构最小边长 ${minCellL!.toFixed(2)} Å，r_cut = ${pbcCut} Å 违反最小镜像约定！`] : []),
        "运行前务必确认最小模拟盒边长 L > 2 × r_cut，且在 system.data 中核对力场参数与部分电荷。",
      ],
    };
  }

  if (target === "gromacs") {
    const dtPs = Number((dtFs / 1000).toPrecision(4));
    const nsteps = Math.max(1, Math.round((prodNs * 1e6) / dtFs));
    const cutNm = Number((pbcCut / 10).toFixed(3));
    const hasConstraints = Boolean(preScan?.hasBondConstraints);
    const npt = preScan?.ensembles[0]?.name === "NPT";
    const tcoupl = preScan?.thermostats.some((t) => /Nos/i.test(t.name))
      ? "nose-hoover"
      : "V-rescale";
    const pcoupl = preScan?.thermostats.some((t) => /Parrinello/i.test(t.name))
      ? "Parrinello-Rahman"
      : "C-rescale";
    const content = `; === GROMACS md.mdp Skeleton (CompChem Analyzer) ===
; System: ${system || "edit system"}
${micViolated ? `; WARNING: r_cut = ${pbcCut} A >= L_min/2 = ${(minCellL! / 2).toFixed(2)} A in supplied structure!\n` : ""}integrator              = md
dt                      = ${dtPs}      ; ${dtFs} fs${preScan?.mdTimestepFsValues.length ? ", from the paper" : ", default, not stated in the paper"}
nsteps                  = ${nsteps}    ; ${prodNs} ns total
nstxout-compressed      = 5000
nstenergy               = 1000

; Neighbor searching & electrostatics
cutoff-scheme           = Verlet
ns_type                 = grid
pbc                     = xyz
coulombtype             = PME
rcoulomb                = ${cutNm}     ; ${pbcCut} A${origin(preScan?.pbcCutoffAngstromValues.length, ";")}
rvdw                    = ${cutNm}
DispCorr                = EnerPres

; Temperature & pressure coupling
tcoupl                  = ${tcoupl}
tc-grps                 = System
tau_t                   = 0.5
ref_t                   = ${tempK}${origin(temperatures.length, ";")}
pcoupl                  = ${npt ? pcoupl : "no"}
${npt ? "pcoupltype              = isotropic\ntau_p                   = 2.0\nref_p                   = 1.0\ncompressibility         = 4.5e-5\n" : ""}; Bond constraints
constraints             = ${hasConstraints || dtFs >= 2 ? "h-bonds" : "none  ; switch to h-bonds if dt >= 2 fs"}
constraint_algorithm    = lincs`;
    return {
      target,
      label: "GROMACS (md.mdp)",
      fileName: "md.mdp",
      language: "ini",
      content,
      notes: [
        `dt = ${dtPs} ps (${dtFs} fs)，nsteps = ${nsteps.toLocaleString()} (${prodNs} ns)，截断 ${cutNm} nm (${pbcCut} Å)。`,
        `控温 ${tcoupl} (${tempK} K)，系综 ${npt ? `NPT (${pcoupl})` : "NVT"}，约束 ${hasConstraints || dtFs >= 2 ? "h-bonds (LINCS)" : "none"}。`,
        ...(micViolated ? [`⚠️ 真实结构最小边长 ${minCellL!.toFixed(2)} Å，rcoulomb/rvdw = ${pbcCut} Å 违反最小镜像约定！`] : []),
      ],
    };
  }

  if (target === "cp2k") {
    const densityRy = preScan?.densityCutoffRyValues?.length
      ? Math.max(...preScan.densityCutoffRyValues)
      : 400;
    const cp2kFunc = info?.name === "PBEsol" ? "PBESOL" : info?.name === "BLYP" ? "BLYP" : "PBE";
    const cp2kBasis = preScan?.basisSets.find((b) => /MOLOPT/i.test(b.name))?.name ?? "DZVP-MOLOPT-SR-GTH";
    const abc = struct?.cellLengthsA
      ? `${struct.cellLengthsA.map((v) => v.toFixed(4)).join(" ")}`
      : "15.0 15.0 15.0  ! TODO: set cell lengths in Angstrom";
    const angles = struct?.cellAnglesDeg
      ? `${struct.cellAnglesDeg.map((v) => v.toFixed(2)).join(" ")}`
      : "90.0 90.0 90.0";
    const cp2kCoords = coordBlock
      ? coordBlock
      : "      C   0.000000   0.000000   0.000000\n      O   0.000000   0.000000   1.160000";
    const cp2kKinds = (struct?.species.length ? struct.species : [{ element: "C", count: 1 }, { element: "O", count: 1 }])
      .map(
        (s) => `    &KIND ${s.element}\n      BASIS_SET ${cp2kBasis}\n      POTENTIAL GTH-${cp2kFunc}\n    &END KIND`
      )
      .join("\n");
    const d3Block = dispKind.startsWith("D3")
      ? `\n      &VDW_POTENTIAL\n        POTENTIAL_TYPE PAIR_POTENTIAL\n        &PAIR_POTENTIAL\n          TYPE ${dispKind === "D3(BJ)" ? "DFTD3(BJ)" : "DFTD3"}\n          PARAMETER_FILE_NAME dftd3.dat\n          REFERENCE_FUNCTIONAL ${cp2kFunc}\n        &END PAIR_POTENTIAL\n      &END VDW_POTENTIAL`
      : "";
    const content = `! === CP2K Input Skeleton (CompChem Analyzer) ===
&GLOBAL
  PROJECT ${system?.replace(/\s+/g, "_").slice(0, 40) || "CompChem_CP2K"}
  RUN_TYPE ${preScan?.hasAimd ? "MD" : "GEO_OPT"}
  PRINT_LEVEL LOW
&END GLOBAL

&FORCE_EVAL
  METHOD Quickstep
  &DFT
    BASIS_SET_FILE_NAME BASIS_MOLOPT
    POTENTIAL_FILE_NAME GTH_POTENTIALS
    ${isSpin ? "UKS .TRUE." : "! UKS .FALSE."}
    &MGRID
      CUTOFF ${densityRy}${origin(preScan?.densityCutoffRyValues?.length)}
      REL_CUTOFF 50
    &END MGRID
    &SCF
      EPS_SCF 1.0E-6
      MAX_SCF 100
    &END SCF
    &XC
      &XC_FUNCTIONAL ${cp2kFunc}
      &END XC_FUNCTIONAL${d3Block}
    &END XC
  &END DFT
  &SUBSYS
    &CELL
      ABC ${abc}
      ALPHA_BETA_GAMMA ${angles}
    &END CELL
    &COORD
${cp2kCoords}
    &END COORD
${cp2kKinds}
  &END SUBSYS
&END FORCE_EVAL${
      preScan?.hasAimd
        ? `\n\n&MOTION\n  &MD\n    ENSEMBLE ${preScan.ensembles[0]?.name || "NVT"}\n    STEPS ${Math.round((prodNs * 1e6) / dtFs)}\n    TIMESTEP ${dtFs}\n    TEMPERATURE ${tempK}\n  &END MD\n&END MOTION`
        : ""
    }`;
    return {
      target,
      label: "CP2K (cp2k.inp)",
      fileName: "cp2k.inp",
      language: "ini",
      content,
      notes: [
        `多重网格 CUTOFF = ${densityRy} Ry，泛函 ${cp2kFunc}，基组 ${cp2kBasis}。`,
        ...(dispKind === "D3?" ? [dampingNote] : []),
        ...(struct ? [`已嵌入结构 ${struct.formula} 的晶胞参数与坐标。`] : ["请替换 &CELL 与 &COORD 中的占位晶胞和坐标。"]),
      ],
    };
  }

  if (target === "gaussian") {
    const dispKw =
      info?.dispersion && dispKind !== "none"
        ? ""
        : dispKind === "D3(BJ)"
          ? " EmpiricalDispersion=GD3BJ"
          : dispKind === "D3(0)"
            ? " EmpiricalDispersion=GD3"
            : dispKind === "D2"
              ? " EmpiricalDispersion=GD2"
              : "";
    const solvKw = implicit
      ? ` SCRF=(${implicit === "SMD" ? "SMD" : "IEFPCM"},Solvent=${solvent?.gaussian ?? "EDIT_SOLVENT"})`
      : "";
    const gFunc = info?.gaussian ?? "EDIT_FUNCTIONAL";
    const gBasis = gaussianBasis(basis ?? "def2-TZVP") ?? "EDIT_BASIS";
    const content = `%nprocshared=16
%mem=32GB
%chk=job.chk
#p ${gFunc}/${gBasis}${dispKw}${solvKw} Opt Freq SCF=(Tight,XQC)

${system?.slice(0, 72) || "CompChem Analyzer Gaussian 16 Skeleton"}

${molMultiplicity === 1 ? "0 1" : `0 ${molMultiplicity}`}  ! ${structCoords ? `From ${struct?.formula ?? "structure"} (${struct?.totalElectrons ?? "?"} electrons)` : "Matches the CO2 example only: set charge and multiplicity"}
${coordBlock ?? "! TODO: Insert XYZ coordinates below\nC   0.000000   0.000000   0.000000\nO   0.000000   0.000000   1.160000\nO   0.000000   0.000000  -1.160000"}

`;
    return {
      target,
      label: "Gaussian 16 (.gjf)",
      fileName: "job.gjf",
      language: "text",
      content,
      notes: [
        `方法行按 ${gFunc}/${gBasis}${dispKw}${solvKw} 自动生成。`,
        ...(info?.gaussian ? [] : [func ? unmapped("Gaussian 16") : "原文未检出泛函，请替换 EDIT_FUNCTIONAL。"]),
        ...(dispKind === "D3?" ? [dampingNote] : []),
        ...(dispKw ? ["色散标签来自全文，请确认它也用于这一方法/基组级别，且该泛函有对应参数。"] : []),
        ...levelNotes(gBasis),
        "计算吸附能时考虑添加 counterpoise=2 做 BSSE 修正。",
      ],
    };
  }

  const orcaDisp = info?.dispersion
    ? ""
    : dispKind === "D4"
      ? " D4"
      : dispKind === "D3(BJ)"
        ? " D3BJ"
        : dispKind === "D3(0)"
          ? " D3ZERO"
          : "";
  const orcaSolvent = solvent?.orca ?? "EDIT_SOLVENT";
  const orcaSolv = implicit ? ` ${implicit === "SMD" ? "SMD" : "CPCM"}(${orcaSolvent})` : "";
  const oFunc = info?.orca ?? "EDIT_FUNCTIONAL";
  const oBasis = orcaBasis(basis ?? "def2-TZVP") ?? "EDIT_BASIS";
  const content = `# === ORCA 6 Input Skeleton (CompChem Analyzer) ===
! ${oFunc} ${oBasis}${orcaDisp}${orcaSolv} TightSCF Opt Freq

%pal
  nprocs 16
end
%maxcore 2000

* xyz 0 ${molMultiplicity}
${coordBlock ?? "# TODO: CO2 example, replace it and set charge and multiplicity above\nC   0.000000   0.000000   0.000000\nO   0.000000   0.000000   1.160000\nO   0.000000   0.000000  -1.160000"}
*`;
  return {
    target: "orca",
    label: "ORCA 6 (.inp)",
    fileName: "job.inp",
    language: "text",
    content,
    notes: [
      `方法行：${oFunc} ${oBasis}${orcaDisp}${orcaSolv} TightSCF Opt Freq。`,
      ...(info?.orca ? [] : [func ? unmapped("ORCA 6") : "原文未检出泛函，请替换 EDIT_FUNCTIONAL。"]),
      ...(info?.name === "ωB97X-D" ? ["ORCA 手册列出的是 wB97X-D3、-D4 等版本，它们与 ωB97X-D 不是同一个泛函。"] : []),
      ...(info?.name === "B3LYP" ? ["ORCA 的 B3LYP 与 Gaussian 的相关部分定义不同；若原文用 Gaussian，请改用 B3LYP/G。"] : []),
      ...(disp && !orcaDisp && !info?.dispersion ? ["色散类型未自动映射，请按原文核对阻尼函数。"] : []),
      ...levelNotes(oBasis),
      "如需高精度单点复核，可另建 DLPNO-CCSD(T) / def2-TZVPP 任务。",
    ],
  };
}
