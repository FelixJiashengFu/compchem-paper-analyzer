import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useLocation } from "wouter";
import {
  ArrowLeft,
  FileText,
  Clock,
  CheckCircle,
  Loader2,
  AlertCircle,
  Beaker,
  Search,
  Trash2,
  GitCompare,
  Paperclip,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { getLoginUrl } from "@/const";

const GRADE_STYLE: Record<string, string> = {
  A: "bg-green-500/15 text-green-300 border-green-500/30",
  B: "bg-teal-500/15 text-teal-300 border-teal-500/30",
  C: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  D: "bg-red-500/15 text-red-300 border-red-500/30",
};

export default function HistoryPage() {
  const { isAuthenticated, loading } = useAuth();
  const [, navigate] = useLocation();

  const { data: papers, isLoading } = trpc.paper.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });
  const utils = trpc.useUtils();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>(() => {
    try {
      const pre = Number(new URLSearchParams(window.location.search).get("select"));
      return Number.isFinite(pre) && pre > 0 ? [pre] : [];
    } catch {
      return [];
    }
  });

  const deleteMutation = trpc.paper.delete.useMutation({
    onSuccess: (_data, vars) => {
      void utils.paper.list.invalidate();
      setDeletingId(null);
      setConfirmDeleteId(null);
      setSelectedIds((prev) => prev.filter((id) => id !== vars.id));
    },
  });

  const filtered = useMemo(() => {
    if (!papers) return [];
    const q = query.trim().toLowerCase();
    return papers.filter((paper) => {
      if (statusFilter !== "all" && paper.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        paper.title ?? "",
        paper.fileName,
        paper.abstract ?? "",
        ...(paper.keywords as string[]),
        ...(paper.directions as string[]),
        ...(paper.software ?? []),
        ...(paper.functionals ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [papers, query, statusFilter]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= 6
          ? prev
          : [...prev, id]
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-accent animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="glass-card rounded-2xl p-10 text-center max-w-sm">
          <Beaker className="w-12 h-12 text-accent mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-2">需要登录</h2>
          <p className="text-sm text-muted-foreground mb-6">登录后即可查看文献库与解析历史。</p>
          <a href={getLoginUrl()}>
            <Button className="bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-6">
              Sign In
            </Button>
          </a>
        </div>
      </div>
    );
  }

  const statusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle className="w-4 h-4 text-green-400 shrink-0" />;
      case "analyzing":
      case "extracting":
        return <Loader2 className="w-4 h-4 text-accent animate-spin shrink-0" />;
      case "failed":
        return <AlertCircle className="w-4 h-4 text-destructive shrink-0" />;
      default:
        return <Clock className="w-4 h-4 text-muted-foreground shrink-0" />;
    }
  };

  return (
    <div className="min-h-screen relative">
      <div
        className="absolute inset-0 opacity-[0.02]"
        style={{
          backgroundImage: `linear-gradient(oklch(0.9 0 0) 1px, transparent 1px), linear-gradient(90deg, oklch(0.9 0 0) 1px, transparent 1px)`,
          backgroundSize: "80px 80px",
        }}
      />

      <div className="fixed bottom-8 left-8 md:bottom-12 md:left-12 z-10 pointer-events-none">
        <h1 className="text-2xl md:text-4xl font-black text-white/[0.05] tracking-tight leading-none select-none">
          CompChem
        </h1>
        <h1 className="text-2xl md:text-4xl font-black text-white/[0.05] tracking-tight leading-none select-none">
          Analyzer
        </h1>
      </div>

      <div className="hidden lg:block fixed top-8 right-8 md:top-12 md:right-12 z-10 text-right pointer-events-none">
        <p className="text-[10px] md:text-xs font-light tracking-[0.3em] uppercase text-white/40">
          Computational Chemistry
        </p>
        <p className="text-[10px] md:text-xs font-light tracking-[0.3em] uppercase text-white/30 mt-0.5">
          Research Library
        </p>
      </div>

      <nav className="relative z-20 flex items-center justify-between px-6 md:px-12 py-6">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("/")}
          className="text-muted-foreground hover:text-foreground gap-2"
        >
          <ArrowLeft className="w-4 h-4" /> 返回首页
        </Button>
        {selectedIds.length >= 2 && (
          <Button
            size="sm"
            onClick={() => navigate(`/compare?ids=${selectedIds.join(",")}`)}
            className="bg-accent text-accent-foreground hover:bg-accent/90 gap-1.5"
          >
            <GitCompare className="w-3.5 h-3.5" /> 对比所选论文（{selectedIds.length}）
          </Button>
        )}
      </nav>

      <div className="relative z-20 px-6 md:px-12 lg:px-20 pb-24 max-w-5xl mx-auto">
        <div className="mb-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                className="text-2xl md:text-3xl font-bold text-foreground tracking-tight"
                style={{ fontFamily: "var(--font-serif)" }}
              >
                文献库与解析历史
              </h2>
              <p className="text-sm text-muted-foreground mt-1.5">
                共 {papers?.length ?? 0} 篇
                {papers && papers.length > 0
                  ? ` · 已完成 ${papers.filter((p) => p.status === "completed").length}`
                  : ""}
                {selectedIds.length > 0 && ` · 已勾选 ${selectedIds.length}/6 篇用于横向对比`}
              </p>
            </div>
            {selectedIds.length === 1 && (
              <span className="text-xs text-accent">再勾选至少 1 篇即可开启多论文对比矩阵</span>
            )}
          </div>

          {papers && papers.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2 mt-5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索标题 / 软件（VASP/LAMMPS）/ 泛函（PBE/B3LYP）/ 关键词…"
                  className="bg-background/50 border-border/50 h-10 pl-9"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 rounded-md bg-background/50 border border-border/50 px-3 text-xs text-foreground outline-none focus:border-accent"
              >
                <option value="all">全部状态</option>
                <option value="completed">已完成</option>
                <option value="analyzing">解析中</option>
                <option value="failed">失败</option>
              </select>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-6 h-6 text-accent animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass-card rounded-2xl p-12 text-center">
            <FileText className="w-10 h-10 text-muted-foreground/50 mx-auto mb-4" />
            <p className="text-sm text-muted-foreground">
              {!papers || papers.length === 0
                ? "尚未解析过论文，回首页上传或点击示例论文试试吧。"
                : "没有匹配筛选条件的论文，换个关键词试试。"}
            </p>
            {(!papers || papers.length === 0) && (
              <Button
                onClick={() => navigate("/")}
                className="mt-6 bg-accent text-accent-foreground hover:bg-accent/90"
              >
                去解析第一篇论文
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((paper) => {
              const checked = selectedIds.includes(paper.id);
              const isConfirming = confirmDeleteId === paper.id;
              return (
                <div
                  key={paper.id}
                  className={`glass-card rounded-xl p-4 sm:p-5 transition-all duration-200 flex items-start gap-3 ${
                    checked ? "border-accent/60 teal-glow" : "hover:border-accent/30"
                  }`}
                >
                  {/* Multi-select checkbox (outside navigation trigger for valid a11y) */}
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSelect(paper.id)}
                    aria-label={`选择论文 ${paper.title || paper.fileName} 用于对比`}
                    className="mt-1.5 accent-teal-400 w-4 h-4 shrink-0 cursor-pointer"
                  />

                  {/* Main clickable card area */}
                  <button
                    type="button"
                    onClick={() => navigate(`/analysis/${paper.id}`)}
                    className="flex-1 min-w-0 text-left group"
                  >
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h3 className="text-sm font-semibold text-foreground truncate group-hover:text-accent transition-colors">
                        {paper.title || paper.fileName}
                      </h3>
                      {statusIcon(paper.status)}
                      {paper.reproducibilityGrade && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            GRADE_STYLE[paper.reproducibilityGrade] ?? GRADE_STYLE.C
                          }`}
                        >
                          审计 {paper.reproducibilityGrade} · {paper.reproducibilityScore}
                        </span>
                      )}
                      {paper.hasSupplement && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] bg-primary/20 text-primary-foreground border border-primary/30">
                          <Paperclip className="w-2.5 h-2.5" /> SI
                        </span>
                      )}
                      {paper.isDemo && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-accent/15 text-accent">
                          示例
                        </span>
                      )}
                    </div>
                    {paper.abstract && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed mb-2">
                        {paper.abstract}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground/80">
                      <span>{new Date(paper.createdAt).toLocaleDateString()}</span>
                      {paper.sourceType && (
                        <span className="uppercase px-1.5 py-0.5 rounded bg-muted/50">
                          {paper.sourceType}
                        </span>
                      )}
                      {paper.directions.length > 0 && (
                        <span className="text-accent/80">{paper.directions.length} 个研究方向</span>
                      )}
                      {(paper.software ?? []).slice(0, 3).map((s) => (
                        <span
                          key={s}
                          className="px-1.5 py-0.5 rounded bg-background/50 border border-border/30 font-mono"
                        >
                          {s}
                        </span>
                      ))}
                      {(paper.functionals ?? []).slice(0, 2).map((f) => (
                        <span
                          key={f}
                          className="px-1.5 py-0.5 rounded bg-accent/10 text-accent/90 font-mono"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  </button>

                  {/* Delete control with inline confirmation */}
                  <div className="shrink-0 flex items-center gap-1.5 pt-0.5">
                    {isConfirming ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={deletingId === paper.id}
                          onClick={() => {
                            setDeletingId(paper.id);
                            deleteMutation.mutate({ id: paper.id });
                          }}
                          className="h-7 px-2 text-[11px]"
                        >
                          {deletingId === paper.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            "确认删除"
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 px-2 text-[11px] text-muted-foreground"
                        >
                          取消
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(paper.id)}
                        aria-label={`删除 ${paper.title || paper.fileName}`}
                        className="h-8 w-8 text-muted-foreground/60 hover:text-destructive"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
