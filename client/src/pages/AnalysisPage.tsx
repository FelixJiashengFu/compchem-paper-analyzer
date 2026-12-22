import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { useParams, useLocation } from "wouter";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  FileText,
  Clock,
  CheckCircle,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Info,
  Download,
  Printer,
  RotateCcw,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Settings2,
  ShieldCheck,
  TableProperties,
  MessageSquare,
  Calculator,
  ListChecks,
  Paperclip,
  RefreshCw,
  ExternalLink,
  Search,
  GitCompare,
} from "lucide-react";
import {
  buildBibTeX,
  buildHtmlReport,
  buildJsonExport,
  buildMarkdownReport,
  buildParametersCsv,
  buildParametersLatex,
  reportFileName,
} from "@shared/buildReport";
import { buildLlmHeaders } from "@/lib/llmConfig";
import { downloadText } from "@/lib/utils";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { LlmSettingsPanel } from "@/components/LlmSettingsPanel";
import { CompChemLab } from "@/components/CompChemLab";
import { PaperQaPanel } from "@/components/PaperQaPanel";
import { PaperReviewPanel } from "@/components/PaperReviewPanel";
import type {
  AuditReport,
  CompChemParameterItem,
  PaperMeta,
  StructuredParams,
} from "@shared/compchemTypes";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

type StatusKind = "uploading" | "extracting" | "pending" | "analyzing" | "completed" | "failed";
type ViewMode =
  | { kind: "section"; index: number }
  | { kind: "audit" }
  | { kind: "params" }
  | { kind: "qa" }
  | { kind: "review" }
  | { kind: "lab" };

function StatusBadge({ status }: { status: string }) {
  const config: Record<StatusKind, { icon: typeof Clock; label: string; cls: string }> = {
    uploading: { icon: Clock, label: "上传中", cls: "text-muted-foreground bg-muted/50" },
    extracting: { icon: Loader2, label: "提取文本", cls: "text-accent bg-accent/10" },
    pending: { icon: Clock, label: "排队中", cls: "text-muted-foreground bg-muted/50" },
    analyzing: { icon: Loader2, label: "解析中", cls: "text-accent bg-accent/10" },
    completed: { icon: CheckCircle, label: "已完成", cls: "text-green-400 bg-green-400/10" },
    failed: { icon: AlertCircle, label: "失败", cls: "text-destructive bg-destructive/10" },
  };
  const c = config[status as StatusKind] ?? config.pending;
  const Icon = c.icon;
  const spinning = status === "analyzing" || status === "extracting";

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium tracking-wider ${c.cls}`}>
      <Icon className={`w-3 h-3 ${spinning ? "animate-spin" : ""}`} />
      {c.label}
    </span>
  );
}

const GRADE_BADGE: Record<string, string> = {
  A: "bg-green-500/15 text-green-300 border-green-500/40",
  B: "bg-teal-500/15 text-teal-300 border-teal-500/40",
  C: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  D: "bg-red-500/15 text-red-300 border-red-500/40",
};

function AuditDashboard({
  audit,
  meta,
  onRerun,
  rerunning,
}: {
  audit: AuditReport | null;
  meta: PaperMeta | null;
  onRerun: (withLlm: boolean) => void;
  rerunning: boolean;
}) {
  if (!audit) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        暂无审计报告，可点击右上角「重新审计」立即运行零成本规范核查。
      </div>
    );
  }

  const barColor = (score: number) =>
    score >= 85 ? "#4ade80" : score >= 70 ? "#2dd4bf" : score >= 55 ? "#fbbf24" : "#f87171";

  const statusIcon = (s: string) => {
    if (s === "pass") return <CheckCircle className="w-4 h-4 text-green-400 shrink-0 mt-0.5" />;
    if (s === "warn") return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
    if (s === "fail") return <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />;
    return <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />;
  };

  const preScan = meta?.preScan;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className={`w-16 h-16 rounded-2xl border flex flex-col items-center justify-center ${GRADE_BADGE[audit.grade]}`}>
            <span className="text-2xl font-black leading-none">{audit.grade}</span>
            <span className="text-[11px] font-mono mt-0.5">{audit.overallScore}/100</span>
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">六维可复现性与科学规范审计</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-xl leading-relaxed">{audit.summary}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 no-print">
          <Button
            variant="outline"
            size="sm"
            disabled={rerunning}
            onClick={() => onRerun(false)}
            className="border-border/50 text-xs gap-1.5 h-8"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rerunning ? "animate-spin" : ""}`} />
            快速重审
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={rerunning}
            onClick={() => onRerun(true)}
            className="border-accent/40 text-accent hover:bg-accent/10 text-xs gap-1.5 h-8"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rerunning ? "animate-spin" : ""}`} />
            AI 重提参数并审计
          </Button>
        </div>
      </div>

      {/* 6-dimension bar chart */}
      <div className="rounded-xl border border-border/30 bg-background/30 p-4">
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={audit.dimensions}
              layout="vertical"
              margin={{ top: 4, right: 24, left: 20, bottom: 4 }}
            >
              <XAxis type="number" domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <YAxis type="category" dataKey="dimensionCn" width={108} tick={{ fill: "#e2e8f0", fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  background: "rgba(15, 13, 35, 0.94)",
                  border: "1px solid rgba(45,212,191,0.35)",
                  borderRadius: 10,
                  fontSize: 12,
                }}
                formatter={(v: number) => [`${v} / 100`, "维度得分"]}
              />
              <Bar dataKey="score" radius={[0, 6, 6, 0]} barSize={18}>
                {audit.dimensions.map((d) => (
                  <Cell key={d.dimension} fill={barColor(d.score)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detected technical stack chips */}
      {preScan && (
        <div className="rounded-xl border border-border/30 bg-background/30 p-4 space-y-2.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            零成本领域预扫描检出技术栈
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {preScan.software.map((x) => (
              <span key={`sw-${x.name}`} className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-200 border border-purple-500/30 text-[11px] font-mono">
                {x.name} ({x.count})
              </span>
            ))}
            {preScan.functionals.map((x) => (
              <span key={`fn-${x.name}`} className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-200 border border-teal-500/30 text-[11px] font-mono">
                {x.name}
              </span>
            ))}
            {preScan.dispersion.map((x) => (
              <span key={`dp-${x.name}`} className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/30 text-[11px] font-mono">
                {x.name}
              </span>
            ))}
            {preScan.basisSets.map((x) => (
              <span key={`bs-${x.name}`} className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-200 border border-sky-500/30 text-[11px] font-mono">
                {x.name}
              </span>
            ))}
            {preScan.forceFields.map((x) => (
              <span key={`ff-${x.name}`} className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[11px] font-mono">
                {x.name}
              </span>
            ))}
            {preScan.mlPotentials.map((x) => (
              <span key={`ml-${x.name}`} className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-200 border border-emerald-500/30 text-[11px] font-mono">
                MLIP: {x.name}
              </span>
            ))}
            {preScan.solvationModels.map((x) => (
              <span key={`sv-${x.name}`} className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-200 border border-indigo-500/30 text-[11px] font-mono">
                {x.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Grounding verification summary */}
      {audit.grounding.totalChecked > 0 && (
        <div className="rounded-xl border border-border/30 bg-background/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h4 className="text-xs font-semibold text-foreground">
              LLM 数值原文核验（防幻觉）
            </h4>
            <span className="text-xs font-mono text-accent">
              {audit.grounding.verifiedCount} / {audit.grounding.totalChecked} 已在原文直接匹配
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {audit.grounding.items.map((g, i) => (
              <div
                key={i}
                className={`rounded-lg p-2.5 border text-xs ${
                  g.verified
                    ? "border-green-500/25 bg-green-500/5"
                    : "border-amber-500/30 bg-amber-500/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground truncate">{g.metric}</span>
                  <span className={`text-[10px] font-mono shrink-0 ${g.verified ? "text-green-300" : "text-amber-300"}`}>
                    {g.verified ? "✓ 已匹配" : "? 待核查"}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-muted-foreground mt-0.5">
                  {g.rawValue} {g.unit ?? ""}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Check list */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          审计规则明细（{audit.checks.length} 项）
        </h4>
        {audit.checks.map((c) => (
          <div
            key={c.id}
            className="rounded-xl border border-border/30 bg-background/30 p-3.5 flex items-start gap-3"
          >
            {statusIcon(c.status)}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-foreground">{c.title}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground">
                  {c.category}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{c.detail}</p>
              {c.recommendation && (
                <p className="text-[11px] text-accent mt-1">建议：{c.recommendation}</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ParamsMatrixView({
  params,
  paperTitle,
}: {
  params: StructuredParams | null;
  paperTitle: string;
}) {
  const [catFilter, setCatFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [copiedMode, setCopiedMode] = useState<"csv" | "latex" | null>(null);

  const items: CompChemParameterItem[] = params?.parameters ?? [];
  const categories = useMemo(
    () => ["ALL", ...Array.from(new Set(items.map((p) => p.category)))],
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => {
      if (catFilter !== "ALL" && p.category !== catFilter) return false;
      if (!q) return true;
      return `${p.parameter} ${p.value} ${p.unit ?? ""} ${p.sourceQuote ?? ""}`.toLowerCase().includes(q);
    });
  }, [items, catFilter, search]);

  const copyAs = async (mode: "csv" | "latex") => {
    const text = mode === "csv" ? buildParametersCsv(filtered) : buildParametersLatex(filtered);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 1600);
    } catch {
      /* ignore */
    }
  };

  if (!params) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        参数矩阵正在提取中，或该旧版论文尚未生成结构化参数（可在「规范审计」页点击「AI 重提参数并审计」）。
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {params.systemStudied && (
        <div className="rounded-xl border border-accent/25 bg-accent/10 p-4 text-xs leading-relaxed">
          <span className="font-semibold text-accent">研究体系：</span>
          <span className="text-foreground">{params.systemStudied}</span>
        </div>
      )}

      {/* Headline Quantitative Results */}
      {params.quantitativeResults.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
            核心定量结果卡片（{params.quantitativeResults.length} 项）
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {params.quantitativeResults.map((r, i) => (
              <div key={i} className="rounded-xl border border-border/35 bg-background/35 p-4 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground leading-snug">{r.metric}</span>
                  {r.grounded !== undefined && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded shrink-0 ${
                        r.grounded
                          ? "bg-green-500/15 text-green-300"
                          : "bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {r.grounded ? "已核验" : "待核"}
                    </span>
                  )}
                </div>
                <div className="text-lg font-mono font-bold text-foreground mt-1.5">
                  {r.value}{" "}
                  <span className="text-xs font-normal text-accent">{r.unit ?? ""}</span>
                </div>
                {(r.condition || r.comparison) && (
                  <div className="text-[11px] text-muted-foreground mt-1.5 leading-snug">
                    {[r.condition, r.comparison].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Parameter table toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            结构化计算参数矩阵（{filtered.length}/{items.length}）
          </h4>
          <div className="flex flex-wrap gap-1.5 no-print">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyAs("csv")}
              disabled={filtered.length === 0}
              className="h-7 px-2.5 text-[11px] border-border/40 gap-1"
            >
              {copiedMode === "csv" ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
              复制 CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyAs("latex")}
              disabled={filtered.length === 0}
              className="h-7 px-2.5 text-[11px] border-border/40 gap-1"
            >
              {copiedMode === "latex" ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
              复制 LaTeX
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                downloadText(
                  buildParametersCsv(filtered),
                  reportFileName({ title: paperTitle }, "csv"),
                  "text/csv;charset=utf-8"
                )
              }
              disabled={filtered.length === 0}
              className="h-7 px-2.5 text-[11px] border-border/40 gap-1"
            >
              <Download className="w-3 h-3" /> 下载 CSV
            </Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="筛选参数名 / 数值 / 原文引句…"
              className="h-8 pl-8 bg-background/40 border-border/40 text-xs"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-8 rounded-md bg-background/40 border border-border/40 px-2.5 text-xs text-foreground outline-none"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === "ALL" ? "全部类别" : c}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border/35">
          <table className="w-full text-xs border-collapse min-w-[600px]">
            <thead>
              <tr className="bg-background/60 text-muted-foreground">
                <th className="text-left p-2.5 border-b border-border/30">类别</th>
                <th className="text-left p-2.5 border-b border-border/30">参数</th>
                <th className="text-left p-2.5 border-b border-border/30">数值</th>
                <th className="text-left p-2.5 border-b border-border/30">章节</th>
                <th className="text-left p-2.5 border-b border-border/30">原文引句</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, i) => (
                <tr key={i} className="border-b border-border/20 hover:bg-muted/15">
                  <td className="p-2.5 font-mono text-[10px] text-accent whitespace-nowrap">{p.category}</td>
                  <td className="p-2.5 font-medium text-foreground">{p.parameter}</td>
                  <td className="p-2.5 font-mono text-foreground">
                    {p.value} {p.unit ?? ""}
                    {p.status === "missing" && (
                      <span className="ml-1.5 text-[9px] px-1 rounded bg-destructive/20 text-destructive">缺失</span>
                    )}
                    {p.status === "inferred" && (
                      <span className="ml-1.5 text-[9px] px-1 rounded bg-amber-500/20 text-amber-300">推断</span>
                    )}
                  </td>
                  <td className="p-2.5 text-muted-foreground whitespace-nowrap">{p.sectionRef || "—"}</td>
                  <td className="p-2.5 text-muted-foreground text-[11px] max-w-xs truncate" title={p.sourceQuote}>
                    {p.sourceQuote || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Equations */}
      {params.equations.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            核心公式索引
          </h4>
          {params.equations.map((eq, i) => (
            <div key={i} className="rounded-xl border border-border/30 bg-background/30 p-4">
              <div className="text-xs font-semibold text-foreground mb-2">{eq.label}</div>
              <MarkdownRenderer content={`$$${eq.latex}$$`} />
              <p className="text-xs text-muted-foreground mt-2">{eq.meaning}</p>
            </div>
          ))}
        </div>
      )}

      {/* Reproducibility gaps */}
      {params.reproducibilityGaps.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            AI 识别的关键复现缺口
          </h4>
          {params.reproducibilityGaps.map((g, i) => (
            <div
              key={i}
              className="rounded-xl border border-border/30 bg-background/30 p-3.5 flex items-start gap-3 text-xs"
            >
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${
                  g.severity === "high"
                    ? "bg-destructive/20 text-destructive"
                    : g.severity === "medium"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-sky-500/20 text-sky-300"
                }`}
              >
                {g.severity}
              </span>
              <div>
                <div className="font-medium text-foreground">{g.missingItem}</div>
                <div className="text-muted-foreground mt-0.5">{g.impact}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AnalysisPage() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const paperId = parseInt(params.id || "0", 10);
  const [view, setView] = useState<ViewMode>({ kind: "section", index: 0 });
  const [abstractExpanded, setAbstractExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [bibCopied, setBibCopied] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [siBusy, setSiBusy] = useState(false);
  const [siMessage, setSiMessage] = useState<string | null>(null);
  const siInputRef = useRef<HTMLInputElement>(null);

  const utils = trpc.useUtils();

  const { data: bundle, isLoading } = trpc.paper.getBundle.useQuery(
    { paperId },
    {
      enabled: paperId > 0,
      refetchInterval: (query) => {
        const d = query.state.data;
        if (!d) return 3000;
        const paperDone = d.paper.status === "completed" || d.paper.status === "failed";
        const allAnalysesDone =
          d.analyses.length > 0 && d.analyses.every((a) => a.status === "completed" || a.status === "failed");
        if (paperDone && (allAnalysesDone || d.paper.status === "failed")) return false;
        return 3000;
      },
    }
  );

  const invalidate = () => void utils.paper.getBundle.invalidate({ paperId });

  const retryMutation = trpc.paper.retryDirection.useMutation({
    onSuccess: invalidate,
  });

  const auditMutation = trpc.paper.rerunAudit.useMutation({
    onSuccess: invalidate,
  });

  // Keyboard shortcuts: 1-5 jump workbench tabs, j/k navigate chapters
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const totalSections = bundle?.analyses.length ?? 0;
      if (e.key === "1") setView({ kind: "audit" });
      else if (e.key === "2") setView({ kind: "params" });
      else if (e.key === "3") setView({ kind: "qa" });
      else if (e.key === "4") setView({ kind: "lab" });
      else if (e.key === "5") setView({ kind: "review" });
      else if (e.key === "j" && totalSections > 0) {
        setView((prev) => ({
          kind: "section",
          index: prev.kind === "section" ? Math.min(totalSections - 1, prev.index + 1) : 0,
        }));
      } else if (e.key === "k" && totalSections > 0) {
        setView((prev) => ({
          kind: "section",
          index: prev.kind === "section" ? Math.max(0, prev.index - 1) : 0,
        }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bundle?.analyses.length]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-accent animate-spin mx-auto mb-4" />
          <p className="text-sm text-muted-foreground">正在加载深度解析工作台…</p>
        </div>
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="glass-card rounded-2xl p-10 text-center max-w-sm">
          <AlertCircle className="w-10 h-10 text-destructive mx-auto mb-4" />
          <h2 className="text-lg font-semibold text-foreground mb-2">未找到该论文</h2>
          <p className="text-sm text-muted-foreground mb-6">该记录不存在，或你没有访问权限。</p>
          <Button onClick={() => navigate("/")} variant="outline" className="border-border/40">
            <ArrowLeft className="w-4 h-4 mr-2" /> 返回首页
          </Button>
        </div>
      </div>
    );
  }

  const { paper, analyses, meta, params: structuredParams, audit, qa } = bundle;
  const completedCount = analyses.filter((a) => a.status === "completed").length;
  const totalCount = analyses.length;
  const safeIdx =
    view.kind === "section"
      ? Math.min(view.index, Math.max(0, analyses.length - 1))
      : 0;
  const activeAnalysis = view.kind === "section" ? analyses[safeIdx] : undefined;

  const reportPaper = {
    title: paper.title,
    abstract: paper.abstract,
    keywords: paper.keywords as string[],
    fileName: paper.fileName,
    createdAt: paper.createdAt as unknown as string,
  };
  const reportAnalyses = analyses.map((a) => ({
    direction: a.direction,
    directionCn: a.directionCn,
    summary: a.summary,
    content: a.content,
    status: a.status,
    isOverview: a.direction === "__overview__",
  }));
  const reportExtras = { meta, params: structuredParams, audit, qa };

  const handleExport = (format: "md" | "html" | "json" | "bib" | "csv") => {
    setExportOpen(false);
    if (format === "md") {
      downloadText(buildMarkdownReport(reportPaper, reportAnalyses, reportExtras), reportFileName(reportPaper, "md"), "text/markdown;charset=utf-8");
    } else if (format === "html") {
      downloadText(buildHtmlReport(reportPaper, reportAnalyses, reportExtras), reportFileName(reportPaper, "html"), "text/html;charset=utf-8");
    } else if (format === "json") {
      downloadText(buildJsonExport(reportPaper, reportAnalyses, reportExtras), reportFileName(reportPaper, "json"), "application/json;charset=utf-8");
    } else if (format === "bib") {
      downloadText(buildBibTeX(reportPaper, meta), reportFileName(reportPaper, "bib"), "application/x-bibtex;charset=utf-8");
    } else if (format === "csv" && structuredParams) {
      downloadText(buildParametersCsv(structuredParams.parameters), reportFileName(reportPaper, "csv"), "text/csv;charset=utf-8");
    }
  };

  const handleCopySection = async () => {
    if (!activeAnalysis?.content) return;
    try {
      await navigator.clipboard.writeText(activeAnalysis.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const handleRetry = async (analysisId: number) => {
    setRetryError(null);
    try {
      await retryMutation.mutateAsync({ paperId, analysisId });
    } catch (e) {
      setRetryError(e instanceof Error ? e.message : "重新生成失败，请检查模型设置里的 Key");
    }
  };

  const handleSupplementUpload = async (file: File) => {
    setSiBusy(true);
    setSiMessage(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/paper/${paperId}/supplement`, {
        method: "POST",
        body: fd,
        headers: buildLlmHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "SI 上传失败");
      setSiMessage(`已合并 SI「${data.supplementFileName}」并更新审计得分（${data.auditGrade} · ${data.auditScore}/100）`);
      invalidate();
      void utils.paper.reviewMethods.invalidate({ paperId });
    } catch (err) {
      setSiMessage(`SI 上传失败：${err instanceof Error ? err.message : "未知错误"}`);
    } finally {
      setSiBusy(false);
    }
  };

  return (
    <div className="min-h-screen relative">
      {/* Subtle background grid */}
      <div
        className="absolute inset-0 opacity-[0.02] no-print"
        style={{
          backgroundImage: `linear-gradient(oklch(0.9 0 0) 1px, transparent 1px), linear-gradient(90deg, oklch(0.9 0 0) 1px, transparent 1px)`,
          backgroundSize: "80px 80px",
        }}
      />

      {/* Watermark */}
      <div className="fixed bottom-8 left-8 md:bottom-12 md:left-12 z-10 pointer-events-none no-print">
        <h1 className="text-2xl md:text-4xl font-black text-white/[0.05] tracking-tight leading-none select-none">
          CompChem
        </h1>
        <h1 className="text-2xl md:text-4xl font-black text-white/[0.05] tracking-tight leading-none select-none">
          Analyzer
        </h1>
      </div>

      {/* Top bar */}
      <nav className="relative z-30 flex items-center justify-between px-4 md:px-10 py-5 gap-3 no-print">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/")}
            className="text-muted-foreground hover:text-foreground gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> 首页
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/history")}
            className="text-muted-foreground hover:text-foreground text-xs hidden sm:inline-flex"
          >
            文献库
          </Button>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/history?select=${paperId}`)}
            className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-1.5 h-8"
          >
            <GitCompare className="w-3.5 h-3.5" />
            <span className="hidden md:inline">对比其他论文</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSettings(true)}
            className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-1.5 h-8"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">模型设置</span>
          </Button>

          {/* Export dropdown */}
          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExportOpen((v) => !v)}
              disabled={completedCount === 0 && !audit}
              className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-1.5 h-8"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">导出</span>
              <ChevronDown className="w-3 h-3" />
            </Button>
            {exportOpen && (
              <div
                className="absolute right-0 mt-1.5 w-48 rounded-xl border border-border/50 bg-[#15122d] shadow-xl py-1.5 z-50 text-xs"
                onMouseLeave={() => setExportOpen(false)}
              >
                {[
                  { id: "md" as const, label: "完整报告 Markdown (.md)" },
                  { id: "html" as const, label: "离线网页报告 (.html)" },
                  { id: "json" as const, label: "结构化数据包 (.json)" },
                  { id: "bib" as const, label: "参考文献 BibTeX (.bib)" },
                  { id: "csv" as const, label: "计算参数表 (.csv)" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.id === "csv" && !structuredParams?.parameters.length}
                    onClick={() => handleExport(opt.id)}
                    className="w-full text-left px-3.5 py-2 hover:bg-accent/15 hover:text-accent disabled:opacity-40 transition-colors"
                  >
                    {opt.label}
                  </button>
                ))}
                <div className="border-t border-border/30 my-1" />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(buildBibTeX(reportPaper, meta));
                      setBibCopied(true);
                      setTimeout(() => setBibCopied(false), 1500);
                    } catch {
                      /* ignore */
                    }
                  }}
                  className="w-full text-left px-3.5 py-2 hover:bg-accent/15 hover:text-accent flex items-center gap-1.5"
                >
                  {bibCopied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                  {bibCopied ? "BibTeX 已复制" : "复制 BibTeX 引用"}
                </button>
              </div>
            )}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            disabled={completedCount === 0}
            className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-1.5 h-8"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">打印全篇</span>
          </Button>
          <StatusBadge status={paper.status} />
        </div>
      </nav>

      {/* Main workspace (hidden on print; print renders .print-only full report below) */}
      <div className="relative z-20 px-4 md:px-10 lg:px-14 pb-24 max-w-7xl mx-auto no-print">
        {/* Paper Overview Card */}
        <div className="glass-card rounded-2xl p-6 md:p-7 mb-6">
          <div className="flex flex-col md:flex-row md:items-start gap-4">
            <div className="w-10 h-10 rounded-xl bg-accent/15 flex items-center justify-center shrink-0 mt-0.5">
              <FileText className="w-5 h-5 text-accent" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-lg md:text-xl font-bold text-foreground leading-tight flex-1 min-w-[200px]">
                  {paper.title || paper.fileName}
                </h2>
                {audit && (
                  <button
                    type="button"
                    onClick={() => setView({ kind: "audit" })}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 ${GRADE_BADGE[audit.grade]}`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    审计 {audit.grade} · {audit.overallScore}/100
                  </button>
                )}
              </div>

              {/* Meta strip */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2 text-[11px] text-muted-foreground">
                {meta?.sourceType && (
                  <span className="uppercase px-1.5 py-0.5 rounded bg-muted/60 text-foreground/80 font-mono">
                    {meta.sourceType}
                  </span>
                )}
                {meta?.authors?.length ? (
                  <span className="truncate max-w-xs">{meta.authors.slice(0, 4).join(", ")}{meta.authors.length > 4 ? " 等" : ""}</span>
                ) : null}
                {(meta?.journal || meta?.year) && (
                  <span>{[meta.journal, meta.year].filter(Boolean).join(" · ")}</span>
                )}
                {meta?.doi && (
                  <a
                    href={`https://doi.org/${meta.doi}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-accent hover:underline"
                  >
                    DOI <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
                {meta?.arxivId && (
                  <a
                    href={`https://arxiv.org/abs/${meta.arxivId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-accent hover:underline"
                  >
                    arXiv:{meta.arxivId} <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
                {meta?.wordCount ? <span>约 {meta.wordCount.toLocaleString()} 词</span> : null}
                {meta?.pageCount ? <span>{meta.pageCount} 页</span> : null}
                {meta?.modelUsed && <span className="font-mono">{meta.modelUsed}</span>}
                {meta?.analysisDurationMs ? (
                  <span>耗时 {(meta.analysisDurationMs / 1000).toFixed(1)}s</span>
                ) : null}
                {meta?.tokenUsage?.totalTokens ? (
                  <span>{meta.tokenUsage.totalTokens.toLocaleString()} tokens</span>
                ) : null}
              </div>

              {paper.abstract && (
                <div className="mt-3">
                  <p className={`text-sm text-muted-foreground leading-relaxed ${abstractExpanded ? "" : "line-clamp-2"}`}>
                    {paper.abstract}
                  </p>
                  <button
                    type="button"
                    onClick={() => setAbstractExpanded((v) => !v)}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
                  >
                    {abstractExpanded ? (
                      <>
                        <ChevronUp className="w-3 h-3" /> 收起摘要
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3 h-3" /> 展开摘要全文
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Keywords + SI attach control */}
              <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
                <div className="flex flex-wrap gap-1.5">
                  {(paper.keywords as string[]).map((kw, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-accent/10 text-accent border border-accent/20"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
                <div>
                  <input
                    ref={siInputRef}
                    type="file"
                    accept=".pdf,.docx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleSupplementUpload(f);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={siBusy}
                    onClick={() => siInputRef.current?.click()}
                    className="h-7 px-2.5 text-[11px] border-border/40 text-muted-foreground hover:text-accent hover:border-accent/50 gap-1"
                  >
                    {siBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Paperclip className="w-3 h-3" />}
                    {meta?.hasSupplement ? "更新补充材料 (SI)" : "附加补充材料 (SI)"}
                  </Button>
                </div>
              </div>

              {siMessage && (
                <div className="mt-3 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent">
                  {siMessage}
                </div>
              )}
              {paper.errorMessage && (
                <div className="mt-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive" role="alert">
                  <span className="font-semibold">解析未能完成：</span>
                  {paper.errorMessage}
                  <span className="block mt-1 text-destructive/80">
                    常见原因：未配置可用 API Key、模型名拼写有误、或文件无文字层。可点击右上角「模型设置」检查或更换服务商。
                  </span>
                </div>
              )}
              {retryError && (
                <div className="mt-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive" role="alert">
                  重新生成失败：{retryError}
                </div>
              )}
            </div>
          </div>

          {totalCount > 0 && (
            <div className="mt-5 pt-4 border-t border-border/30">
              <div className="flex items-center justify-between mb-1.5 text-xs">
                <span className="text-muted-foreground">深度解析进度</span>
                <span className="font-medium text-foreground">
                  {completedCount}/{totalCount} · {Math.round((completedCount / totalCount) * 100)}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-muted/50 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-700"
                  style={{ width: `${(completedCount / totalCount) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Workspace layout: rock-solid CSS Grid so wide tables/charts never push sidebar above main */}
        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-6 items-start">
          <aside className="min-w-0 space-y-5">
            {/* Workbench Tools */}
            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-2 px-1">
                智能工作台
              </h3>
              <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
                {[
                  {
                    kind: "audit" as const,
                    label: "规范审计评分",
                    sub: audit ? `${audit.grade} · ${audit.overallScore}/100` : "待生成",
                    Icon: ShieldCheck,
                  },
                  {
                    kind: "params" as const,
                    label: "参数与结果矩阵",
                    sub: structuredParams ? `${structuredParams.parameters.length} 参数 · ${structuredParams.quantitativeResults.length} 结果` : "提取中",
                    Icon: TableProperties,
                  },
                  {
                    kind: "qa" as const,
                    label: "追问论文助手",
                    sub: `${Math.floor(qa.length / 2)} 轮对话`,
                    Icon: MessageSquare,
                  },
                  {
                    kind: "lab" as const,
                    label: "计算化学工具箱",
                    sub: "能量/Eyring/PBC/k点",
                    Icon: Calculator,
                  },
                  {
                    kind: "review" as const,
                    label: "专项审读",
                    sub: "原文线索与审稿问题 · 5",
                    Icon: ListChecks,
                  },
                ].map(({ kind, label, sub, Icon }) => {
                  const active = view.kind === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setView({ kind })}
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-left transition-all shrink-0 lg:w-full ${
                        active
                          ? "glass-card border-accent/40 teal-glow text-foreground"
                          : "hover:bg-muted/30 border border-transparent text-muted-foreground"
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? "text-accent" : "text-muted-foreground"}`} />
                      <div className="min-w-0">
                        <p className="text-xs font-medium truncate">{label}</p>
                        <p className="text-[10px] text-muted-foreground/75 truncate">{sub}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Deep Reading Chapters */}
            {analyses.length > 0 && (
              <div>
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-2 px-1">
                  精读章节
                </h3>
                <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
                  {analyses.map((analysis, index) => {
                    const active = view.kind === "section" && safeIdx === index;
                    return (
                      <button
                        key={analysis.id}
                        type="button"
                        onClick={() => setView({ kind: "section", index })}
                        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-left transition-all shrink-0 lg:w-full ${
                          active
                            ? "glass-card border-accent/40 teal-glow"
                            : "hover:bg-muted/30 border border-transparent"
                        }`}
                      >
                        <div
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            analysis.status === "completed"
                              ? "bg-green-400"
                              : analysis.status === "analyzing"
                                ? "bg-accent animate-pulse"
                                : analysis.status === "failed"
                                  ? "bg-destructive"
                                  : "bg-muted-foreground/50"
                          }`}
                        />
                        <div className="min-w-0">
                          <p className={`text-xs font-medium truncate ${active ? "text-foreground" : "text-muted-foreground"}`}>
                            {analysis.directionCn || analysis.direction}
                          </p>
                          <p className="text-[10px] text-muted-foreground/70 truncate">
                            {analysis.direction}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>

          {/* Main panel */}
          <main className="flex-1 min-w-0">
            <div className="glass-card rounded-2xl p-6 md:p-8">
              {view.kind === "audit" && (
                <AuditDashboard
                  audit={audit}
                  meta={meta}
                  rerunning={auditMutation.isPending}
                  onRerun={(withLlm) => auditMutation.mutate({ paperId, withLlm })}
                />
              )}

              {view.kind === "params" && (
                <ParamsMatrixView
                  params={structuredParams}
                  paperTitle={paper.title || paper.fileName}
                />
              )}

              {view.kind === "qa" && (
                <PaperQaPanel
                  paperId={paperId}
                  initialHistory={qa}
                  onHistoryUpdated={invalidate}
                />
              )}

              {view.kind === "lab" && <CompChemLab preScan={meta?.preScan} params={structuredParams} />}

              {view.kind === "review" && (
                <PaperReviewPanel
                  key={paperId}
                  paperId={paperId}
                  title={paper.title || paper.fileName}
                  extracting={paper.status === "uploading" || paper.status === "extracting"}
                />
              )}

              {view.kind === "section" && (
                <>
                  {activeAnalysis ? (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3 mb-6 pb-4 border-b border-border/30">
                        <div className="min-w-0">
                          <h3 className="text-base md:text-lg font-bold text-foreground">
                            {activeAnalysis.directionCn || activeAnalysis.direction}
                          </h3>
                          {activeAnalysis.summary && (
                            <p className="text-xs text-muted-foreground mt-1">{activeAnalysis.summary}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {activeAnalysis.status === "completed" && activeAnalysis.content && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={handleCopySection}
                              className="text-muted-foreground hover:text-foreground gap-1.5 h-8"
                            >
                              {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
                              <span className="text-xs">{copied ? "已复制" : "复制本节"}</span>
                            </Button>
                          )}
                          {(activeAnalysis.status === "failed" || activeAnalysis.status === "completed") &&
                            !meta?.isDemo && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={retryMutation.isPending}
                                onClick={() => handleRetry(activeAnalysis.id)}
                                className="border-accent/40 text-accent hover:bg-accent/10 gap-1.5 h-8"
                              >
                                <RotateCcw className={`w-3.5 h-3.5 ${retryMutation.isPending ? "animate-spin" : ""}`} />
                                <span className="text-xs">重新生成</span>
                              </Button>
                            )}
                          <StatusBadge status={activeAnalysis.status} />
                        </div>
                      </div>

                      {activeAnalysis.content ? (
                        <MarkdownRenderer
                          content={activeAnalysis.content}
                          checklistStorageKey={`compchem_check_${paperId}_${activeAnalysis.id}`}
                        />
                      ) : (
                        <div className="flex items-center justify-center py-16">
                          <div className="text-center">
                            <Loader2 className="w-6 h-6 text-accent animate-spin mx-auto mb-3" />
                            <p className="text-sm text-muted-foreground">正在深度生成本节内容…</p>
                          </div>
                        </div>
                      )}
                    </>
                  ) : paper.status === "analyzing" ? (
                    <div className="py-16 text-center">
                      <Loader2 className="w-8 h-8 text-accent animate-spin mx-auto mb-4" />
                      <p className="text-sm text-muted-foreground">
                        正在识别研究方向并同步执行参数矩阵与规范审计…
                      </p>
                      <p className="text-xs text-muted-foreground/70 mt-2">
                        通常需要 15–40 秒，你可以先切换到左侧「规范审计」查看零成本预筛结果。
                      </p>
                    </div>
                  ) : (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                      暂无章节内容。
                    </div>
                  )}
                </>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Full-report print view: prints EVERY completed section + audit + parameters */}
      <div className="print-only p-8">
        <MarkdownRenderer content={buildMarkdownReport(reportPaper, reportAnalyses, reportExtras)} />
      </div>

      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <LlmSettingsPanel
            compact
            onComplete={() => setShowSettings(false)}
            onClose={() => setShowSettings(false)}
          />
        </div>
      )}
    </div>
  );
}
