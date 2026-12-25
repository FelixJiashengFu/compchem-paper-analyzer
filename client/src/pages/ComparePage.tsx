import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { LlmSettingsPanel } from "@/components/LlmSettingsPanel";
import { buildComparisonMarkdown } from "@shared/buildReport";
import { comparePaperProfiles, renderComparisonCsv, renderComparisonLatex } from "@shared/compareEngine";
import type { ComparePaperProfile, CompChemPreScan } from "@shared/compchemTypes";
import { describeSettings } from "@shared/settings";
import { downloadText } from "@/lib/utils";
import {
  ArrowLeft,
  Download,
  GitCompare,
  Loader2,
  Settings2,
  Sparkles,
  AlertCircle,
  AlertTriangle,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

const BAR_COLORS = ["#2dd4bf", "#a78bfa", "#38bdf8", "#fbbf24", "#f87171", "#4ade80"];

export default function ComparePage() {
  const [, navigate] = useLocation();
  const [synthesis, setSynthesis] = useState<string | null>(null);
  const [synthError, setSynthError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const ids = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get("ids") ?? "")
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
      .slice(0, 6);
  }, []);

  const { data: profiles, isLoading } = trpc.paper.getCompareProfiles.useQuery(
    { ids },
    { enabled: ids.length > 0 }
  );

  const synthMutation = trpc.paper.synthesizeCompare.useMutation({
    onSuccess: (res) => {
      setSynthesis(res.synthesis);
      setSynthError(null);
    },
    onError: (err) => setSynthError(err.message || "生成对比综述失败，请检查模型设置"),
  });

  const chartData = useMemo(() => {
    if (!profiles || profiles.length === 0) return [];
    const dimNames = profiles.find((p) => p.audit?.dimensions.length)?.audit?.dimensions.map((d) => d.dimensionCn) ?? [];
    return dimNames.map((name) => {
      const row: Record<string, string | number> = { dimension: name };
      profiles.forEach((p, idx) => {
        const d = p.audit?.dimensions.find((x) => x.dimensionCn === name);
        // No bar for a dimension that does not apply: zero would read as a failure.
        if (d && d.applicable !== false) row[`p${idx}`] = d.score;
      });
      return row;
    });
  }, [profiles]);

  const compareReport = useMemo(() => {
    if (!profiles || profiles.length < 2) return null;
    const emptyScan: CompChemPreScan = {
      software: [], functionals: [], dispersion: [], basisSets: [], postHfMethods: [],
      forceFields: [], mlPotentials: [], solvationModels: [], ensembles: [], thermostats: [],
      enhancedSampling: [], openScienceLinks: [], hasSiMention: false, hasBsse: false,
      hasZpe: false, hasSpinPolarization: false, hasDftPlusU: false, hasBondConstraints: false,
      hasConvergenceSpec: false, hasErrorBars: false, hasPmeOrEwald: false,
      hasFixedChargeWarningCandidate: false, hasOpenShellHint: false, hasBandGapOrCtHint: false,
      hasPeriodicDft: false, cutoffEvValues: [], cutoffRyValues: [], mdTimestepFsValues: [],
      mdDurationNsValues: [], pbcCutoffAngstromValues: [], boxLengthAngstromValues: [],
      kPointMeshes: [], temperatureKValues: [], numericHints: [],
    };
    return comparePaperProfiles(
      profiles.map((p) => ({
        title: p.title,
        preScan: p.meta?.preScan ?? {
          ...emptyScan,
          software: (p.params?.software ?? []).map((name) => ({ name, count: 1 })),
          functionals: (p.params?.functionals ?? []).map((name) => ({ name, count: 1 })),
          dispersion: (p.params?.dispersion ?? []).map((name) => ({ name, count: 1 })),
          forceFields: (p.params?.forceFieldsOrPotentials ?? []).map((name) => ({ name, count: 1 })),
          solvationModels: (p.params?.solvation ?? []).map((name) => ({ name, count: 1 })),
        },
        audit: p.audit,
      }))
    );
  }, [profiles]);

  const handleExport = (fmt: "md" | "csv" | "latex") => {
    if (!profiles || profiles.length === 0) return;
    if (fmt === "csv" && compareReport) {
      downloadText(renderComparisonCsv(compareReport), `CompChem-多论文对比-${profiles.length}篇.csv`, "text/csv;charset=utf-8");
      return;
    }
    if (fmt === "latex" && compareReport) {
      downloadText(renderComparisonLatex(compareReport), `CompChem-多论文对比-${profiles.length}篇.tex`, "application/x-tex;charset=utf-8");
      return;
    }
    const md = buildComparisonMarkdown(profiles, synthesis ?? undefined);
    downloadText(md, `CompChem-多论文对比报告-${profiles.length}篇.md`, "text/markdown;charset=utf-8");
  };

  /** Values the scanner found, for fields that the model left empty. */
  const scanned = (p: ComparePaperProfile, ...keys: string[]) => {
    const scan = p.meta?.preScan;
    return scan
      ? describeSettings(scan).filter((s) => keys.includes(s.key)).flatMap((s) => s.values).join("、")
      : "";
  };
  const rows: Array<{ label: string; get: (p: ComparePaperProfile) => string }> = [
    {
      label: "可复现性评分",
      get: (p) => (p.audit ? `${p.audit.overallScore}/100 (${p.audit.grade})` : "未生成"),
    },
    { label: "研究体系", get: (p) => p.params?.systemStudied || "—" },
    { label: "研究方向", get: (p) => p.directions.join("、") || "—" },
    {
      label: "计算软件",
      get: (p) =>
        p.params?.software.join("、") ||
        scanned(p, "software") ||
        "—",
    },
    {
      label: "泛函 / 理论层级",
      get: (p) =>
        p.params?.functionals.join("、") ||
        scanned(p, "functionals") ||
        "—",
    },
    {
      label: "色散修正",
      get: (p) =>
        p.params?.dispersion.join("、") ||
        scanned(p, "dispersion") ||
        "—",
    },
    {
      label: "基组 / 截断能",
      get: (p) =>
        p.params?.basisOrCutoff.join("、") ||
        scanned(p, "basisSets", "cutoffEvValues", "cutoffRyValues") ||
        "—",
    },
    {
      label: "k 点网格",
      get: (p) =>
        p.params?.kPoints.join("、") || scanned(p, "kPointMeshes", "kPointSpacings") || "—",
    },
    {
      label: "力场 / ML 势",
      get: (p) => p.params?.forceFieldsOrPotentials.join("、") || scanned(p, "forceFields", "mlPotentials") || "—",
    },
    { label: "溶剂模型", get: (p) => p.params?.solvation.join("、") || scanned(p, "solvationModels", "solvents") || "—" },
    { label: "系综与条件", get: (p) => p.params?.ensemblesAndConditions.join("；") || scanned(p, "ensembles", "mdTemperatureKValues", "mdTimestepFsValues", "mdDurationNsValues") || "—" },
    { label: "收敛标准", get: (p) => p.params?.convergenceCriteria.join("；") || "—" },
    {
      label: "数值核验率",
      get: (p) =>
        p.audit ? `${p.audit.grounding.verifiedCount}/${p.audit.grounding.totalChecked}` : "—",
    },
    {
      label: "SI / 开放仓库",
      get: (p) =>
        `${p.meta?.hasSupplement ? "含 SI" : "无 SI"} · ${p.params?.openScienceLinks.length ?? 0} 处仓库`,
    },
  ];

  return (
    <div className="min-h-screen relative pb-24">
      <nav className="relative z-20 flex items-center justify-between px-6 md:px-12 py-6">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("/history")}
          className="text-muted-foreground hover:text-foreground gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> 返回文献库
        </Button>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSettings(true)}
            className="border-border/40 text-muted-foreground hover:text-foreground gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5" /> 模型设置
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!profiles || profiles.length === 0}
            onClick={() => handleExport("md")}
            className="border-border/40 text-muted-foreground hover:text-foreground gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Markdown
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!compareReport}
            onClick={() => handleExport("csv")}
            className="border-border/40 text-muted-foreground hover:text-foreground gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!compareReport}
            onClick={() => handleExport("latex")}
            className="border-border/40 text-muted-foreground hover:text-foreground gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> LaTeX
          </Button>
        </div>
      </nav>

      <div className="relative z-20 px-6 md:px-12 max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              className="text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2.5"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              <GitCompare className="w-6 h-6 text-accent" /> 多论文计算方法对比矩阵
            </h2>
            <p className="text-sm text-muted-foreground mt-1.5">
              横向对比研究体系、软件、泛函/色散、收敛参数与六维可复现性审计得分
            </p>
          </div>
          {profiles && profiles.length >= 2 && (
            <Button
              onClick={() => synthMutation.mutate({ ids: profiles.map((p) => p.id) })}
              disabled={synthMutation.isPending}
              className="bg-accent text-accent-foreground hover:bg-accent/90 gap-1.5"
            >
              {synthMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              AI 生成交叉对比综述
            </Button>
          )}
        </div>

        {synthError && (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {synthError}
          </div>
        )}

        {isLoading ? (
          <div className="py-20 flex justify-center">
            <Loader2 className="w-7 h-7 text-accent animate-spin" />
          </div>
        ) : !profiles || profiles.length === 0 ? (
          <div className="glass-card rounded-2xl p-12 text-center">
            <p className="text-sm text-muted-foreground">未选中可访问的论文。请回到文献库勾选 2–6 篇论文。</p>
            <Button onClick={() => navigate("/history")} className="mt-5 bg-accent text-accent-foreground">
              前往文献库
            </Button>
          </div>
        ) : (
          <>
            {/* Cross-protocol comparability warnings */}
            {compareReport && compareReport.comparabilityWarnings.length > 0 && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> 跨论文不可比协议预警（{compareReport.comparabilityWarnings.length} 项）
                </h3>
                <ul className="space-y-1.5 text-xs text-foreground/90">
                  {compareReport.comparabilityWarnings.map((w, idx) => (
                    <li key={idx}>
                      <span className={w.severity === "high" ? "text-amber-300 font-semibold" : "text-sky-300 font-semibold"}>
                        [{w.severity === "high" ? "高风险" : "注意"}] {w.title}：
                      </span>
                      <span className="text-muted-foreground">{w.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Matrix table */}
            <div className="glass-card rounded-2xl p-5 overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[680px]">
                <thead>
                  <tr>
                    <th className="text-left p-3 border-b border-border/40 text-muted-foreground w-36">
                      对比维度
                    </th>
                    {profiles.map((p, idx) => (
                      <th
                        key={p.id}
                        className="text-left p-3 border-b border-border/40 text-foreground font-semibold align-top"
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/analysis/${p.id}`)}
                          className="text-left hover:text-accent transition-colors line-clamp-2"
                        >
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-full mr-1.5"
                            style={{ background: BAR_COLORS[idx % BAR_COLORS.length] }}
                          />
                          {p.title}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-b border-border/20 hover:bg-muted/15">
                      <td className="p-3 font-medium text-muted-foreground align-top whitespace-nowrap">
                        {r.label}
                      </td>
                      {profiles.map((p) => (
                        <td key={p.id} className="p-3 text-foreground/90 align-top leading-relaxed">
                          {r.get(p)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Recharts Grouped Dimension Chart */}
            {chartData.length > 0 && (
              <div className="glass-card rounded-2xl p-6">
                <h3 className="text-sm font-semibold text-foreground mb-4">六维可复现性评分对比</h3>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                      <XAxis dataKey="dimension" tick={{ fill: "#cbd5e1", fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          background: "rgba(15, 13, 35, 0.92)",
                          border: "1px solid rgba(45,212,191,0.3)",
                          borderRadius: 10,
                          fontSize: 12,
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {profiles.map((p, idx) => (
                        <Bar
                          key={p.id}
                          dataKey={`p${idx}`}
                          name={p.title.slice(0, 18)}
                          fill={BAR_COLORS[idx % BAR_COLORS.length]}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* AI Synthesis */}
            {synthesis && (
              <div className="glass-card rounded-2xl p-6 md:p-8">
                <h3 className="text-base font-bold text-foreground mb-4 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-accent" /> AI 交叉对比综述
                </h3>
                <MarkdownRenderer content={synthesis} />
              </div>
            )}
          </>
        )}
      </div>

      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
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
