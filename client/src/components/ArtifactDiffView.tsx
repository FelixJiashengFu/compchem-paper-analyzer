import { useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle, Download, FileCode2, Info, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, downloadText } from "@/lib/utils";
import { parseArtifact } from "@shared/artifactParser";
import { comparePaperWithArtifacts, renderArtifactDiffMarkdown } from "@shared/artifactDiff";
import type { ArtifactDiffItem, ArtifactDiffReport, CompChemPreScan, ParsedArtifact } from "@shared/compchemTypes";

const STATUS_META: Record<
  ArtifactDiffItem["status"],
  { label: string; badgeClass: string; Icon: typeof CheckCircle }
> = {
  match: { label: "一致", badgeClass: "bg-green-500/15 text-green-300 border-green-500/30", Icon: CheckCircle },
  mismatch: { label: "不一致", badgeClass: "bg-destructive/15 text-destructive border-destructive/40", Icon: AlertCircle },
  artifact_issue: { label: "文件自检异常", badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/40", Icon: AlertTriangle },
  paper_only: { label: "仅正文提及", badgeClass: "bg-muted/40 text-muted-foreground border-border/50", Icon: Info },
  artifact_only: { label: "仅文件存在", badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30", Icon: Info },
};

export function ArtifactDiffView({
  preScan,
  artifacts,
  onAddArtifacts,
  onRemoveArtifact,
  onClearArtifacts,
  diffOverride,
  busy = false,
}: {
  preScan?: CompChemPreScan;
  artifacts: ParsedArtifact[];
  onAddArtifacts: (items: ParsedArtifact[], rawFiles?: Array<{ filename: string; content: string }>) => void;
  onRemoveArtifact?: (index: number) => void;
  onClearArtifacts?: () => void;
  diffOverride?: ArtifactDiffReport | null;
  busy?: boolean;
}) {
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteName, setPasteName] = useState("INCAR");
  const [pasteContent, setPasteContent] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  const report = useMemo(() => {
    if (diffOverride) return diffOverride;
    if (!preScan || artifacts.length === 0) return null;
    return comparePaperWithArtifacts(preScan, artifacts);
  }, [diffOverride, preScan, artifacts]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    setUploadError(null);
    const parsed: ParsedArtifact[] = [];
    const raws: Array<{ filename: string; content: string }> = [];
    try {
      for (const file of Array.from(fileList).slice(0, 12)) {
        const text = await file.text();
        if (!text.trim()) continue;
        parsed.push(parseArtifact(text, file.name));
        raws.push({ filename: file.name, content: text });
      }
      if (parsed.length) onAddArtifacts(parsed, raws);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "读取计算文件失败");
    }
  };

  const handlePasteAdd = () => {
    if (!pasteContent.trim()) return;
    const filename = pasteName.trim() || "artifact.txt";
    onAddArtifacts([parseArtifact(pasteContent, filename)], [{ filename, content: pasteContent }]);
    setPasteContent("");
    setPasteMode(false);
  };

  const activeArtifacts = report?.artifacts ?? artifacts;

  return (
    <section aria-label="计算文件核查" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-accent" /> 真实计算文件解析与 Paper-vs-Input 核查
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            支持 VASP（INCAR / POSCAR / CONTCAR / KPOINTS / OUTCAR）、QE（pw.in）、LAMMPS、GROMACS（.mdp）、CP2K（.inp）、Gaussian / ORCA（.gjf / .inp / .log / .out）、CIF 与 XYZ
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPasteMode((v) => !v)}
            className="h-8 text-xs border-border/50"
          >
            {pasteMode ? "收起粘贴框" : "粘贴文件内容"}
          </Button>
          {activeArtifacts.length > 0 && onClearArtifacts && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearArtifacts}
              className="h-8 text-xs text-muted-foreground hover:text-destructive gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> 清空
            </Button>
          )}
          {report && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => downloadText(renderArtifactDiffMarkdown(report), "CompChem-文件核查报告.md", "text/markdown;charset=utf-8")}
              className="h-8 text-xs border-accent/40 text-accent hover:bg-accent/10 gap-1"
            >
              <Download className="w-3.5 h-3.5" /> 导出核查 (.md)
            </Button>
          )}
        </div>
      </div>

      {/* Dropzone */}
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleFiles(e.dataTransfer.files);
        }}
        className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/60 bg-background/30 px-4 py-5 text-center cursor-pointer hover:border-accent/60 transition-colors"
      >
        <input
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Upload className="w-5 h-5 text-accent mb-1.5" />
        <span className="text-xs font-medium text-foreground">
          {busy ? "正在比对计算文件与论文参数…" : "点击或拖入计算输入 / 输出 / 结构文件（支持一次选多份）"}
        </span>
        <span className="text-[11px] text-muted-foreground mt-0.5">
          INCAR · POSCAR · KPOINTS · OUTCAR · pw.in · in.lammps · .mdp · .inp · .gjf · .log · .out · .cif · .xyz
        </span>
      </label>

      {uploadError && (
        <p role="alert" className="text-xs text-destructive">{uploadError}</p>
      )}

      {pasteMode && (
        <div className="rounded-xl border border-border/50 bg-background/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-muted-foreground">文件名（用于识别格式）</label>
            <input
              type="text"
              value={pasteName}
              onChange={(e) => setPasteName(e.target.value)}
              placeholder="INCAR / POSCAR / pw.in / md.mdp / job.gjf"
              className="rounded-md border border-border/50 bg-background/60 px-2.5 py-1 text-xs font-mono text-foreground outline-none focus:border-accent"
            />
          </div>
          <textarea
            rows={5}
            spellCheck={false}
            value={pasteContent}
            onChange={(e) => setPasteContent(e.target.value)}
            placeholder="粘贴 INCAR / POSCAR / pw.in / md.mdp / ORCA / Gaussian 文件内容…"
            className="w-full rounded-lg border border-border/50 bg-background/60 p-3 text-xs font-mono text-foreground outline-none focus:border-accent"
          />
          <Button type="button" size="sm" onClick={handlePasteAdd} disabled={!pasteContent.trim()} className="bg-accent text-accent-foreground">
            解析并加入核查
          </Button>
        </div>
      )}

      {/* Parsed Artifact Cards */}
      {activeArtifacts.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activeArtifacts.map((a, idx) => (
            <div key={`${a.filename}-${idx}`} className="rounded-xl border border-border/40 bg-background/35 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-mono font-semibold text-foreground truncate">{a.filename}</div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-accent/15 text-accent text-[10px] font-mono">
                    {a.format}
                  </span>
                  {onRemoveArtifact && (
                    <button
                      type="button"
                      onClick={() => onRemoveArtifact(idx)}
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`移除 ${a.filename}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-muted-foreground space-y-0.5">
                {a.software && <div>软件：{a.softwareVersion ?? a.software}</div>}
                {(a.functional || a.dispersion) && (
                  <div>方法：{[a.functional, a.dispersion, a.basisSet].filter(Boolean).join(" / ")}</div>
                )}
                {(a.cutoffEv || a.cutoffRy || a.kPointMesh) && (
                  <div>
                    数值：
                    {[
                      a.cutoffEv ? `${a.cutoffEv} eV` : "",
                      a.cutoffRy ? `${a.cutoffRy} Ry` : "",
                      a.kPointMesh ? `k=${a.kPointMesh}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
                {a.structure && (
                  <div>
                    结构：{a.structure.formula}（{a.structure.atomCount} 原子
                    {a.structure.cellLengthsA ? ` · ${a.structure.cellLengthsA.map((x) => x.toFixed(2)).join("×")} Å` : ""}）
                  </div>
                )}
                {a.issues.length > 0 && (
                  <div className="text-amber-300 pt-1">
                    ⚠️ {a.issues.map((i) => i.title).join("；")}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Diff Table */}
      {report && report.items.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-green-500/10 border border-green-500/30 text-green-300">
              一致 {report.summary.matched}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-destructive/10 border border-destructive/40 text-destructive">
              不一致 {report.summary.mismatched}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
              文件异常 {report.summary.artifactIssues}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-muted/40 border border-border/40 text-muted-foreground">
              仅正文 {report.summary.paperOnly} · 仅文件 {report.summary.artifactOnly}
            </span>
          </div>

          <div className="rounded-xl border border-border/40 overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted/20 border-b border-border/40 text-muted-foreground">
                  <th className="text-left p-3">核查项</th>
                  <th className="text-left p-3">状态</th>
                  <th className="text-left p-3">论文声称</th>
                  <th className="text-left p-3">实际文件</th>
                  <th className="text-left p-3">说明与引文</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {report.items.map((item, idx) => {
                  const meta = STATUS_META[item.status];
                  const Icon = meta.Icon;
                  return (
                    <tr key={`${item.field}-${idx}`} className="hover:bg-muted/10">
                      <td className="p-3 font-medium text-foreground align-top whitespace-nowrap">{item.label}</td>
                      <td className="p-3 align-top whitespace-nowrap">
                        <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px]", meta.badgeClass)}>
                          <Icon className="w-3 h-3" /> {meta.label}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-[11px] text-muted-foreground align-top">{item.paperValue || "—"}</td>
                      <td className="p-3 font-mono text-[11px] text-foreground align-top">
                        {item.artifactValue || "—"}
                        {item.artifactFile && <div className="text-[10px] text-accent">{item.artifactFile}</div>}
                      </td>
                      <td className="p-3 text-muted-foreground align-top leading-relaxed">
                        <div>{item.detail}</div>
                        {item.evidence && (
                          <blockquote className="mt-1.5 border-l-2 border-accent/50 pl-2 text-[11px] text-muted-foreground/80">
                            “{item.evidence.quote}” <span className="text-accent">({item.evidence.source})</span>
                          </blockquote>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
