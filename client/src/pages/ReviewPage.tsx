import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Beaker,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  ListChecks,
  ShieldCheck,
  Terminal,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuditDashboard } from "@/components/AuditDashboard";
import { ArtifactDiffView } from "@/components/ArtifactDiffView";
import { PeerReviewPanel } from "@/components/PeerReviewPanel";
import { ReviewResults, SkillPicker } from "@/components/ReviewSkills";
import { extractLocalDocument } from "@/lib/localFileParser";
import { downloadText } from "@/lib/utils";
import { parseArtifact } from "@shared/artifactParser";
import { comparePaperWithArtifacts } from "@shared/artifactDiff";
import type { ParsedArtifact } from "@shared/compchemTypes";
import { generateInputDeck, type InputDeckTarget } from "@shared/inputTemplates";
import { reviewSkills, SUPPLEMENT_MARKER } from "@shared/reviewSkills";
import { runCompChemAudit } from "../../../server/compchemAudit";
import { scanCompChemPaper } from "../../../server/compchemExtractor";

const exampleText = [
  "[Page 3]",
  "Computational methods",
  "Periodic DFT calculations were performed using VASP 6.3 with PAW potentials and the PBE functional.",
  "A plane-wave cutoff of 520 eV was used.",
  "Molecular dynamics simulations used GROMACS and the OPLS-AA force field.",
  "The NVT ensemble was maintained at 300 K with a Nosé–Hoover thermostat.",
].join("\n");
const exampleSI = [
  "[Page 2]",
  "We used a 3 × 3 × 1 Monkhorst–Pack k-point mesh.",
  "The integration time step was 1 fs. After 2 ns of equilibration, production ran for 20 ns.",
].join("\n");
const MAX_CHARS = 500_000;
const inputClass = "block w-full rounded-xl border border-border bg-background/60 p-3.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/80 resize-y focus:border-accent focus:outline-none";

type ResultTab = "audit" | "artifacts" | "skills" | "review" | "deck";

export default function ReviewPage({ portable = false }: { portable?: boolean }) {
  const [text, setText] = useState("");
  const [si, setSi] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [tab, setTab] = useState<ResultTab>("audit");
  const [artifacts, setArtifacts] = useState<ParsedArtifact[]>([]);
  const [deckTarget, setDeckTarget] = useState<InputDeckTarget>("vasp");
  const [deckCopied, setDeckCopied] = useState(false);
  const [docNotice, setDocNotice] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  const length = text.length + si.length;
  const tooLong = length > MAX_CHARS;
  const paperText = useMemo(() => {
    if (!submitted) return null;
    return si.trim() ? [text, SUPPLEMENT_MARKER, si].join("\n\n") : text;
  }, [submitted, text, si]);
  const reviews = useMemo(() => paperText && reviewSkills(paperText, selected), [paperText, selected]);
  const report = useMemo(() => {
    if (!paperText) return null;
    const preScan = scanCompChemPaper(paperText);
    return { preScan, audit: runCompChemAudit({ paperText, preScan }) };
  }, [paperText]);
  const artifactDiff = useMemo(() => {
    if (!report || !artifacts.length) return null;
    return comparePaperWithArtifacts(report.preScan, artifacts);
  }, [report, artifacts]);
  const structureArtifact = useMemo(
    () => artifacts.find((a) => a.structure) ?? null,
    [artifacts]
  );
  const deck = useMemo(() => {
    if (!report) return null;
    return generateInputDeck(deckTarget, report.preScan, null, structureArtifact);
  }, [deckTarget, report, structureArtifact]);

  function loadExample() {
    setText(exampleText);
    setSi(exampleSI);
    setSelected([]);
    setDocNotice("已载入教学示例（DFT + MD）。");
    setDocError(null);
    setSubmitted(true);
  }

  async function handleDocFile(target: "main" | "si", file?: File) {
    if (!file) return;
    setDocError(null);
    setDocNotice(null);
    try {
      const res = await extractLocalDocument(file);
      if (target === "main") setText(res.text);
      else setSi(res.text);
      setSubmitted(true);
      setDocNotice(
        `已在本地浏览器解析「${file.name}」（${res.text.length.toLocaleString()} 字符，数据未离开本机）${res.warnings.length ? " · " + res.warnings.join(" ") : ""}`
      );
    } catch (err) {
      setDocError(err instanceof Error ? err.message : `读取 ${file.name} 失败`);
    }
  }

  async function handleArtifactFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    setDocError(null);
    const next: ParsedArtifact[] = [];
    for (const f of Array.from(fileList).slice(0, 12)) {
      try {
        const content = await f.text();
        if (content.trim()) next.push(parseArtifact(content, f.name));
      } catch {
        /* ignore unreadable */
      }
    }
    if (next.length) {
      setArtifacts((prev) => [...prev, ...next]);
      setDocNotice(`已解析 ${next.length} 份计算文件（${next.map((a) => a.filename).join("、")}）。`);
      if (submitted) setTab("artifacts");
    }
  }

  const title = text === exampleText && si === exampleSI ? "DFT + MD 教学示例" : "本地论文审读";

  return (
    <div className="manus-no-record mx-auto max-w-4xl px-4 pb-16 sm:px-8">
      <nav className="flex items-center justify-between py-6 text-sm">
        {portable ? (
          <span className="text-accent">离线版 · 单文件 v2.4</span>
        ) : (
          <a href="/" className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> 返回首页
          </a>
        )}
        <span className="inline-flex items-center gap-2">
          <Beaker className="size-4 text-accent" /> CompChem Analyzer
        </span>
      </nav>
      <main className="glass-card teal-glow space-y-6 rounded-2xl p-5 sm:p-8">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <ListChecks className="size-6 text-accent" /> 离线专项审读工作台
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            直接拖入本地 PDF / DOCX / TXT 论文与计算输入输出文件，或在下方粘贴方法段与补充材料：零密钥执行六维审计、物理公式自洽核查、Paper-vs-Input 核对、10 方向审读、审稿意见生成与结构化输入卡。数据全程留在本地浏览器。
          </p>
        </div>

        {/* Local Drag-and-Drop Bar */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            {
              title: "拖入或选择主论文",
              sub: "PDF / DOCX / TXT / MD",
              accept: ".pdf,.docx,.txt,.md",
              multiple: false,
              onFiles: (fl: FileList | null) => void handleDocFile("main", fl?.[0]),
            },
            {
              title: "拖入或选择 SI 补充材料",
              sub: "PDF / DOCX / TXT / MD",
              accept: ".pdf,.docx,.txt,.md",
              multiple: false,
              onFiles: (fl: FileList | null) => void handleDocFile("si", fl?.[0]),
            },
            {
              title: "拖入计算输入/输出/结构",
              sub: "INCAR / POSCAR / CIF / pw.in / .mdp / .log",
              accept: undefined,
              multiple: true,
              onFiles: (fl: FileList | null) => void handleArtifactFiles(fl),
            },
          ].map((box) => (
            <label
              key={box.title}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                box.onFiles(e.dataTransfer.files);
              }}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border/60 bg-background/40 px-3 py-3.5 text-center transition-colors hover:border-accent/60"
            >
              <input
                type="file"
                accept={box.accept}
                multiple={box.multiple}
                className="hidden"
                onChange={(e) => {
                  box.onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <Upload className="mb-1 size-4 text-accent" />
              <span className="text-xs font-medium text-foreground">{box.title}</span>
              <span className="mt-0.5 text-[11px] text-muted-foreground">{box.sub}</span>
            </label>
          ))}
        </div>

        {docNotice && (
          <div className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent">
            {docNotice}
          </div>
        )}
        {docError && (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {docError}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="review-text" className="text-sm font-medium">论文正文</label>
            {length === 0 ? (
              <button
                type="button"
                className="flex items-center gap-1.5 text-xs font-medium text-accent hover:underline py-1"
                onClick={loadExample}
              >
                <FileText className="size-3.5" /> 试用 DFT + MD 示例
              </button>
            ) : (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground py-1"
                onClick={() => { setText(""); setSi(""); setArtifacts([]); setSubmitted(false); setDocNotice(null); setDocError(null); }}
              >
                清空全部内容
              </button>
            )}
          </div>
          <textarea
            id="review-text"
            rows={6}
            spellCheck={false}
            placeholder="拖入 PDF/DOCX 自动提取，或粘贴计算方法、摘要与正文。保留 [Page 3] 等页码标记便于溯源。"
            className={inputClass}
            value={text}
            onChange={(e) => { setText(e.target.value); setSubmitted(false); }}
          />
        </div>
        <details open={!!si} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            补充材料 (SI) {si ? " · " + si.length.toLocaleString() + " 字符" : " · 可选"}
          </summary>
          <textarea
            rows={3}
            aria-label="补充材料文本"
            spellCheck={false}
            placeholder="拖入 SI PDF/DOCX，或粘贴补充材料中的计算参数、收敛测试与采样方案。"
            className={inputClass + " mt-3"}
            value={si}
            onChange={(e) => { setSi(e.target.value); setSubmitted(false); }}
          />
        </details>
        <SkillPicker selected={selected} onChange={setSelected} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {tooLong ? (
            <p role="alert" className="text-xs text-amber-200">
              正文与 SI 合计超过 {MAX_CHARS.toLocaleString()} 字符，请分段审读。
            </p>
          ) : (
            <span className="text-xs text-muted-foreground">
              共 {length.toLocaleString()} 字符{artifacts.length ? ` · 已挂载 ${artifacts.length} 份计算文件` : ""}{reviews && " · 调整方向可自动更新"}
            </span>
          )}
          <Button
            onClick={() => {
              setSubmitted(true);
              requestAnimationFrame(() => document.getElementById("review-results")?.scrollIntoView());
            }}
            disabled={!text.trim() || tooLong}
            className="h-10 bg-accent text-accent-foreground hover:bg-accent/90"
          >
            {submitted ? "查看结果" : "开始审读"} <ArrowRight className="size-4" />
          </Button>
        </div>

        {reviews && report && (
          <div id="review-results" className="space-y-6 border-t border-border pt-5">
            {/* Result Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-border/50 pb-3">
              {(
                [
                  { id: "audit" as const, label: `六维审计 (${report.audit.grade} · ${report.audit.overallScore})`, Icon: ShieldCheck },
                  { id: "artifacts" as const, label: `文件核对 (${artifacts.length})`, Icon: FileCode2 },
                  { id: "skills" as const, label: `专项审读 (${reviews.length} 方向)`, Icon: ListChecks },
                  { id: "review" as const, label: "审稿意见与清单", Icon: FileText },
                  { id: "deck" as const, label: "复现输入卡 (7程序)", Icon: Terminal },
                ]
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    tab === id
                      ? "bg-accent text-accent-foreground"
                      : "bg-background/40 text-muted-foreground hover:text-foreground border border-border/50"
                  }`}
                >
                  <Icon className="size-3.5" /> {label}
                </button>
              ))}
            </div>

            {tab === "audit" && (
              <AuditDashboard audit={report.audit} preScan={report.preScan} />
            )}

            {tab === "artifacts" && (
              <ArtifactDiffView
                preScan={report.preScan}
                artifacts={artifacts}
                onAddArtifacts={(items) => setArtifacts((prev) => [...prev, ...items])}
                onRemoveArtifact={(idx) => setArtifacts((prev) => prev.filter((_, i) => i !== idx))}
                onClearArtifacts={() => setArtifacts([])}
              />
            )}

            {tab === "skills" && (
              <ReviewResults reviews={reviews} report={report} title={title} />
            )}

            {tab === "review" && (
              <PeerReviewPanel
                title={title}
                paperText={paperText ?? ""}
                preScan={report.preScan}
                audit={report.audit}
                reviews={reviews}
                artifactDiff={artifactDiff}
              />
            )}

            {tab === "deck" && deck && (
              <section aria-label="复现输入卡骨架" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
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
                        onClick={() => { setDeckTarget(id); setDeckCopied(false); }}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                          deckTarget === id
                            ? "bg-accent text-accent-foreground"
                            : "bg-background/40 text-muted-foreground hover:text-foreground border border-border/50"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(deck.content).catch(() => undefined);
                        setDeckCopied(true);
                        setTimeout(() => setDeckCopied(false), 1500);
                      }}
                      className="h-8 text-xs gap-1"
                    >
                      {deckCopied ? <Check className="size-3.5 text-green-400" /> : <Copy className="size-3.5" />}
                      {deckCopied ? "已复制" : "复制"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadText(deck.content, deck.fileName)}
                      className="h-8 text-xs border-accent/40 text-accent hover:bg-accent/10 gap-1"
                    >
                      <Download className="size-3.5" /> 下载 {deck.fileName}
                    </Button>
                  </div>
                </div>
                {structureArtifact?.structure && (
                  <p className="text-xs text-accent">
                    已结合上传结构「{structureArtifact.filename}」（{structureArtifact.structure.formula}）生成坐标与 k 点。
                  </p>
                )}
                <pre className="rounded-lg bg-[#0b0a18] border border-border/40 p-3.5 text-xs font-mono text-teal-100/90 overflow-x-auto leading-relaxed">
                  <code>{deck.content}</code>
                </pre>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {deck.notes.map((n, i) => (
                    <li key={i}>• {n}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
