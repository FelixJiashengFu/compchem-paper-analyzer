import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  ENERGY_UNITS,
  checkMdPbcSanity,
  computeBoltzmannRatio,
  computeEyringRate,
  convertEnergy,
  formatScientificDuration,
  suggestKPointMesh,
  type EnergyUnit,
} from "@shared/compchemCalc";
import type { CompChemPreScan, ParsedArtifact, StructuredParams } from "@shared/compchemTypes";
import { parseArtifact } from "@shared/artifactParser";
import { generateInputDeck, type InputDeckTarget } from "@shared/inputTemplates";
import { Calculator, CheckCircle, AlertTriangle, Grid3X3, Timer, Zap, Terminal, Copy, Check, Download, Upload, X } from "lucide-react";

function mapRawUnit(unit?: string): EnergyUnit {
  const u = (unit ?? "").toLowerCase().replace(/\s+/g, "");
  if (u === "kj/mol") return "kj_mol";
  if (u === "kcal/mol") return "kcal_mol";
  if (u === "mev") return "mev";
  if (u === "hartree" || u === "eh") return "hartree";
  if (u === "ry" || u === "rydberg") return "rydberg";
  if (u === "cm-1" || u === "cm⁻¹") return "cm_inv";
  if (u === "k") return "kelvin";
  if (u === "nm") return "nm";
  return "ev";
}

export function CompChemLab({
  preScan,
  params,
  structureArtifact,
}: {
  preScan?: CompChemPreScan;
  params?: StructuredParams | null;
  structureArtifact?: ParsedArtifact | null;
}) {
  const [deckTarget, setDeckTarget] = useState<InputDeckTarget>("vasp");
  const [deckCopied, setDeckCopied] = useState(false);
  const [localStructure, setLocalStructure] = useState<ParsedArtifact | null>(null);
  const activeStructure = localStructure ?? structureArtifact ?? null;

  // Energy converter (match both detected value AND its unit!)
  const energyHint = preScan?.numericHints.find((h) => h.category === "energy");
  const [energyVal, setEnergyVal] = useState(
    String(energyHint ? Math.abs(energyHint.value) : 0.34)
  );
  const [energyUnit, setEnergyUnit] = useState<EnergyUnit>(() =>
    energyHint ? mapRawUnit(energyHint.unit) : "ev"
  );

  // Eyring / Boltzmann
  const [barrierKj, setBarrierKj] = useState("75");
  const [tempK, setTempK] = useState(String(preScan?.temperatureKValues[0] ?? 298.15));
  const [deltaEv, setDeltaEv] = useState("0.05");

  // MD / PBC sanity checker
  const [boxL, setBoxL] = useState(String(preScan?.boxLengthAngstromValues[0] ?? 41.5));
  const [cutoffA, setCutoffA] = useState(String(preScan?.pbcCutoffAngstromValues[0] ?? 12.5));
  const [timestepFs, setTimestepFs] = useState(String(preScan?.mdTimestepFsValues[0] ?? 1));
  const [steps, setSteps] = useState("2000000");
  const [constraints, setConstraints] = useState(Boolean(preScan?.hasBondConstraints));

  // k-point grid estimator
  const [latA, setLatA] = useState("10.5");
  const [latB, setLatB] = useState("10.5");
  const [latC, setLatC] = useState("10.5");
  const [targetDk, setTargetDk] = useState("0.04");

  const energyResults = useMemo(() => convertEnergy(Number(energyVal), energyUnit), [energyVal, energyUnit]);
  const eyring = useMemo(() => computeEyringRate(Number(barrierKj), Number(tempK)), [barrierKj, tempK]);
  const boltzmann = useMemo(() => computeBoltzmannRatio(Number(deltaEv), Number(tempK)), [deltaEv, tempK]);
  const pbc = useMemo(
    () =>
      checkMdPbcSanity({
        boxLengthA: Number(boxL),
        cutoffA: Number(cutoffA),
        timestepFs: Number(timestepFs),
        steps: Number(steps),
        hasConstraints: constraints,
      }),
    [boxL, cutoffA, timestepFs, steps, constraints]
  );
  const kmesh = useMemo(
    () => suggestKPointMesh(Number(latA), Number(latB), Number(latC), Number(targetDk)),
    [latA, latB, latC, targetDk]
  );
  const deck = useMemo(
    () => generateInputDeck(deckTarget, preScan, params, activeStructure),
    [deckTarget, preScan, params, activeStructure]
  );

  const handleStructureFile = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    const parsed = parseArtifact(text, file.name);
    if (parsed.structure) setLocalStructure(parsed);
  };

  const copyDeck = async () => {
    try {
      await navigator.clipboard.writeText(deck.content);
      setDeckCopied(true);
      setTimeout(() => setDeckCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const downloadDeck = () => {
    const blob = new Blob([deck.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = deck.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Calculator className="w-4 h-4 text-accent" />
        <span>离线计算化学快速验算工具箱（CODATA 常数，自动预填文中检出的参考数值）</span>
      </div>

      {/* 1. Energy Converter */}
      <div className="rounded-xl border border-border/40 bg-background/30 p-5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground flex items-center gap-2 mb-3">
          <Zap className="w-3.5 h-3.5 text-accent" /> 能量 / 波数 / 波长全单位换算
        </h4>
        <div className="flex flex-wrap gap-2 mb-4">
          <Input
            type="number"
            step="any"
            value={energyVal}
            onChange={(e) => setEnergyVal(e.target.value)}
            className="w-40 bg-background/60 border-border/50 h-9 text-sm font-mono"
          />
          <select
            value={energyUnit}
            onChange={(e) => setEnergyUnit(e.target.value as EnergyUnit)}
            className="h-9 rounded-md bg-background/60 border border-border/50 px-3 text-xs text-foreground outline-none focus:border-accent"
          >
            {ENERGY_UNITS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label} ({u.symbol})
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {ENERGY_UNITS.map((u) => {
            const val = energyResults[u.id];
            const active = u.id === energyUnit;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  if (Number.isFinite(val)) {
                    setEnergyVal(val.toPrecision(6));
                    setEnergyUnit(u.id);
                  }
                }}
                className={`rounded-lg p-3 text-left border transition-colors ${
                  active
                    ? "border-accent/60 bg-accent/15"
                    : "border-border/30 bg-background/40 hover:border-accent/30"
                }`}
              >
                <div className="text-[10px] text-muted-foreground">{u.label}</div>
                <div className="text-sm font-mono font-semibold text-foreground mt-0.5 truncate">
                  {Number.isFinite(val) ? val.toFixed(u.decimals) : "—"}{" "}
                  <span className="text-[11px] text-accent font-normal">{u.symbol}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Eyring TST + Boltzmann */}
      <div className="rounded-xl border border-border/40 bg-background/30 p-5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground flex items-center gap-2 mb-3">
          <Timer className="w-3.5 h-3.5 text-accent" /> Eyring 过渡态速率 &amp; Boltzmann 布局比
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <label className="text-[11px] text-muted-foreground">
            温度 T (K)
            <Input
              type="number"
              step="any"
              value={tempK}
              onChange={(e) => setTempK(e.target.value)}
              className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono"
            />
          </label>
          <label className="text-[11px] text-muted-foreground">
            活化能垒 ΔG‡ (kJ/mol)
            <Input
              type="number"
              step="any"
              value={barrierKj}
              onChange={(e) => setBarrierKj(e.target.value)}
              className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono"
            />
          </label>
          <label className="text-[11px] text-muted-foreground">
            两态能差 ΔE (eV)
            <Input
              type="number"
              step="any"
              value={deltaEv}
              onChange={(e) => setDeltaEv(e.target.value)}
              className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono"
            />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-border/30 bg-background/40 p-3.5">
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Eyring 速率常数 k(T) · κ=1</div>
            <div className="text-base font-mono font-semibold text-foreground mt-1">
              {Number.isFinite(eyring.ratePerSec) ? `${eyring.ratePerSec.toExponential(2)} s⁻¹` : "—"}
            </div>
            <div className="text-[11px] text-accent mt-1">
              半衰期 t½ ≈ {formatScientificDuration(eyring.halfLifeSec)} · {eyring.regimeCn}
            </div>
          </div>
          <div className="rounded-lg border border-border/30 bg-background/40 p-3.5">
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Boltzmann 相对布局 N₂ / N₁</div>
            <div className="text-base font-mono font-semibold text-foreground mt-1">
              {Number.isFinite(boltzmann.ratioN2OverN1) ? boltzmann.ratioN2OverN1.toExponential(3) : "—"}
            </div>
            <div className="text-[11px] text-muted-foreground mt-1">
              基态占比 {(boltzmann.p1Fraction * 100).toFixed(2)}% · 高态占比 {(boltzmann.p2Fraction * 100).toFixed(2)}%
            </div>
          </div>
        </div>
      </div>

      {/* 3. MD & PBC Minimum Image Checker */}
      <div className="rounded-xl border border-border/40 bg-background/30 p-5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground flex items-center gap-2 mb-3">
          {pbc.minimumImageOk ? (
            <CheckCircle className="w-3.5 h-3.5 text-green-400" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 text-destructive" />
          )}{" "}
          MD / PBC 最小镜像约定与步长自检
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
          <label className="text-[11px] text-muted-foreground">
            最小盒边长 L (Å)
            <Input type="number" step="any" value={boxL} onChange={(e) => setBoxL(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
          <label className="text-[11px] text-muted-foreground">
            截断半径 r_cut (Å)
            <Input type="number" step="any" value={cutoffA} onChange={(e) => setCutoffA(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
          <label className="text-[11px] text-muted-foreground">
            积分步长 Δt (fs)
            <Input type="number" step="any" value={timestepFs} onChange={(e) => setTimestepFs(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
          <label className="text-[11px] text-muted-foreground">
            总步数 N
            <Input type="number" step="1000" value={steps} onChange={(e) => setSteps(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-muted-foreground mb-3 cursor-pointer">
          <input type="checkbox" checked={constraints} onChange={(e) => setConstraints(e.target.checked)} className="accent-teal-400" />
          已启用氢键约束（SHAKE / LINCS / RATTLE / HMR）
        </label>
        <div
          className={`rounded-lg p-3 text-xs border ${
            pbc.minimumImageOk
              ? "border-green-500/30 bg-green-500/10 text-green-300"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          <div>{pbc.summary}</div>
          <div className="mt-1 text-foreground/80">
            总模拟时长：<strong>{Number.isFinite(pbc.totalTimeNs) ? pbc.totalTimeNs.toFixed(3) : "—"} ns</strong>
          </div>
          {pbc.timestepWarning && <div className="mt-1 text-amber-300">⚠️ {pbc.timestepWarning}</div>}
        </div>
      </div>

      {/* 4. Monkhorst-Pack k-point grid estimator */}
      <div className="rounded-xl border border-border/40 bg-background/30 p-5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground flex items-center gap-2 mb-3">
          <Grid3X3 className="w-3.5 h-3.5 text-accent" /> 倒空间 k 点网格估算器（正交晶胞近似）
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
          <label className="text-[11px] text-muted-foreground">
            a (Å)
            <Input type="number" step="any" value={latA} onChange={(e) => setLatA(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
          <label className="text-[11px] text-muted-foreground">
            b (Å)
            <Input type="number" step="any" value={latB} onChange={(e) => setLatB(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
          <label className="text-[11px] text-muted-foreground">
            c (Å)
            <Input type="number" step="any" value={latC} onChange={(e) => setLatC(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
          <label className="text-[11px] text-muted-foreground">
            目标 Δk (Å⁻¹)
            <Input type="number" step="0.01" value={targetDk} onChange={(e) => setTargetDk(e.target.value)} className="mt-1 bg-background/60 border-border/50 h-9 text-xs font-mono" />
          </label>
        </div>
        <div className="rounded-lg border border-border/30 bg-background/40 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
          <div>
            推荐网格：<strong className="text-accent font-mono text-sm">{kmesh.meshString}</strong>{" "}
            <span className="text-muted-foreground">（总计 {kmesh.totalGridPoints} 个采样点，未做对称性约化）</span>
          </div>
          <div className="text-[11px] text-muted-foreground font-mono">
            实际间距: {kmesh.actualSpacingInvA.map((x) => x.toFixed(3)).join(" / ")} Å⁻¹
          </div>
        </div>
        <p className="text-[10px] text-muted-foreground/70 mt-2">
          参考经验值：绝缘体/大带隙半导体 0.04–0.05 Å⁻¹；金属体系建议 0.02–0.03 Å⁻¹。
        </p>
      </div>

      {/* 5. Input-Deck Skeleton Generator */}
      <div className="rounded-xl border border-accent/30 bg-background/35 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 text-accent" /> 复现输入卡骨架生成器（7 程序）
          </h4>
          <div className="flex items-center gap-1.5 flex-wrap">
            <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border/50 text-[11px] text-muted-foreground hover:text-foreground hover:border-accent/40 cursor-pointer">
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  void handleStructureFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Upload className="w-3 h-3" /> 载入 POSCAR/CIF/XYZ
            </label>
            <button
              type="button"
              onClick={copyDeck}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border/50 text-[11px] text-muted-foreground hover:text-foreground hover:border-accent/40"
            >
              {deckCopied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
              {deckCopied ? "已复制" : "复制"}
            </button>
            <button
              type="button"
              onClick={downloadDeck}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border/50 text-[11px] text-muted-foreground hover:text-foreground hover:border-accent/40"
            >
              <Download className="w-3 h-3" /> 下载 {deck.fileName}
            </button>
          </div>
        </div>
        {activeStructure?.structure && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-1.5 text-[11px] text-accent">
            <span>
              已结合真实结构：{activeStructure.filename}（{activeStructure.structure.formula} · {activeStructure.structure.atomCount} 原子
              {activeStructure.structure.cellLengthsA ? ` · ${activeStructure.structure.cellLengthsA.map((x) => x.toFixed(2)).join("×")} Å` : ""}）
            </span>
            {localStructure && (
              <button type="button" onClick={() => setLocalStructure(null)} className="hover:text-foreground">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {(
            [
              ["vasp", "VASP"],
              ["qe", "Quantum ESPRESSO"],
              ["lammps", "LAMMPS"],
              ["gromacs", "GROMACS"],
              ["cp2k", "CP2K"],
              ["gaussian", "Gaussian 16"],
              ["orca", "ORCA 6"],
            ] as Array<[InputDeckTarget, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setDeckTarget(id);
                setDeckCopied(false);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                deckTarget === id
                  ? "bg-accent text-accent-foreground"
                  : "bg-muted/40 text-muted-foreground hover:text-foreground border border-border/40"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <pre className="rounded-lg bg-[#0b0a18] border border-border/40 p-3.5 text-[11px] font-mono text-teal-100/90 overflow-x-auto leading-relaxed">
          <code>{deck.content}</code>
        </pre>
        <ul className="mt-2.5 space-y-1 text-[11px] text-muted-foreground">
          {deck.notes.map((n, i) => (
            <li key={i}>• {n}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
