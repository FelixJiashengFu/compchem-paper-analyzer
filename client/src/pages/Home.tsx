import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLoginUrl } from "@/const";
import { useState, useEffect, useCallback } from "react";
import { Link, useLocation } from "wouter";
import {
  Upload,
  FileText,
  History,
  ArrowRight,
  Beaker,
  Sparkles,
  Link2,
  ClipboardPaste,
  FlaskConical,
  Settings2,
  ShieldCheck,
  MessageSquare,
  GitCompare,
  BookMarked,
  Database,
  Paperclip,
  ListChecks,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import {
  buildLlmHeaders,
  hasLlmConfigured,
  loadLlmConfig,
  markUseBuiltin,
} from "@/lib/llmConfig";
import { LlmSettingsPanel } from "@/components/LlmSettingsPanel";

const MAX_MB = 30;

function Watermark() {
  return (
    <>
      <div className="fixed bottom-8 left-8 md:bottom-12 md:left-12 z-10 pointer-events-none select-none">
        <h1 className="text-4xl md:text-6xl lg:text-7xl font-black text-white/[0.07] tracking-tight leading-none">
          CompChem
        </h1>
        <h1 className="text-4xl md:text-6xl lg:text-7xl font-black text-white/[0.07] tracking-tight leading-none">
          Analyzer
        </h1>
      </div>
      <div className="hidden lg:block fixed top-8 right-8 md:top-12 md:right-12 z-10 text-right pointer-events-none select-none">
        <p className="text-[10px] md:text-xs font-light tracking-[0.3em] uppercase text-white/40">
          Computational Chemistry
        </p>
        <p className="text-[10px] md:text-xs font-light tracking-[0.3em] uppercase text-white/30 mt-0.5">
          Deep Analysis Platform v2.2
        </p>
      </div>
    </>
  );
}

type EntryTab = "file" | "text" | "arxiv" | "doi";

function MainDashboard({ onReconfigure }: { onReconfigure: () => void }) {
  const { user, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const { data: mode } = trpc.auth.mode.useQuery();
  const [tab, setTab] = useState<EntryTab>("file");
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [supplementFile, setSupplementFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [pastedTitle, setPastedTitle] = useState("");
  const [arxivInput, setArxivInput] = useState("");
  const [doiInput, setDoiInput] = useState("");

  const activeCfg = loadLlmConfig();
  const llmHeaders = useCallback(() => buildLlmHeaders(), []);

  const postJson = useCallback(
    async (url: string, body: unknown) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...llmHeaders() },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
      return data;
    },
    [llmHeaders]
  );

  const validateFile = useCallback((file: File): string | null => {
    if (/\.doc$/i.test(file.name) && !/\.docx$/i.test(file.name)) {
      return "旧版 .doc 不支持，请另存为 .docx 或导出 PDF 后上传";
    }
    if (!/\.(pdf|docx)$/i.test(file.name)) return "仅支持 PDF 或 DOCX 文档";
    if (file.size > MAX_MB * 1024 * 1024) return `文件超过 ${MAX_MB}MB，请压缩或拆分后上传`;
    return null;
  }, []);

  const handleUpload = useCallback(
    async (file: File) => {
      const invalid = validateFile(file);
      if (invalid) {
        setError(invalid);
        return;
      }
      if (supplementFile) {
        const siErr = validateFile(supplementFile);
        if (siErr) {
          setError(`补充材料错误：${siErr}`);
          return;
        }
      }
      setBusy(true);
      setError(null);
      try {
        const formData = new FormData();
        formData.append("file", file);
        if (supplementFile) formData.append("supplement", supplementFile);
        const response = await fetch("/api/upload", {
          method: "POST",
          body: formData,
          headers: llmHeaders(),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "上传失败");
        if (data.paperId) navigate(`/analysis/${data.paperId}`);
        else throw new Error(data.error || "上传失败");
      } catch (err) {
        setError(err instanceof Error ? err.message : "上传失败");
      } finally {
        setBusy(false);
      }
    },
    [navigate, llmHeaders, validateFile, supplementFile]
  );

  const handleTextSubmit = useCallback(async () => {
    if (pastedText.trim().length < 200) {
      setError("文本至少 200 字（建议粘贴摘要+正文）；太短无法识别研究方向");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await postJson("/api/text", { text: pastedText, title: pastedTitle });
      navigate(`/analysis/${data.paperId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败");
    } finally {
      setBusy(false);
    }
  }, [pastedText, pastedTitle, postJson, navigate]);

  const handleArxivSubmit = useCallback(async () => {
    if (!arxivInput.trim()) {
      setError("请填写 arXiv ID（如 2401.12345）或链接");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await postJson("/api/arxiv", { id: arxivInput });
      navigate(`/analysis/${data.paperId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "arXiv 拉取失败");
    } finally {
      setBusy(false);
    }
  }, [arxivInput, postJson, navigate]);

  const handleDoiSubmit = useCallback(async () => {
    if (!doiInput.trim()) {
      setError("请填写 DOI（如 10.1021/acs.jctc.3c00001）或 doi.org 链接");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await postJson("/api/doi", { doi: doiInput });
      navigate(`/analysis/${data.paperId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "DOI 拉取失败");
    } finally {
      setBusy(false);
    }
  }, [doiInput, postJson, navigate]);

  const handleDemo = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await postJson("/api/demo", {});
      navigate(`/analysis/${data.paperId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "示例生成失败");
    } finally {
      setBusy(false);
    }
  }, [postJson, navigate]);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragActive(false);
      const file = e.dataTransfer.files[0];
      if (file) {
        setSelectedFile(file);
        setError(validateFile(file));
      }
    },
    [validateFile]
  );

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center relative">
        <Watermark />
        <div className="glass-card rounded-2xl p-10 text-center max-w-sm relative z-20 mx-4">
          <Beaker className="w-12 h-12 text-accent mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-2">需要登录</h2>
          <p className="text-sm text-muted-foreground mb-6">
            登录后即可上传论文并查看你的解析历史。本地模式（LOCAL_MODE）运行时默认免登录。
          </p>
          <a href={getLoginUrl()}>
            <Button className="bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-6">
              Sign In 登录
            </Button>
          </a>
          <Button variant="ghost" onClick={handleDemo} disabled={busy} className="mt-3 text-accent w-full">
            <Sparkles className="w-4 h-4 mr-2" /> 免登录看示例论文
          </Button>
          <Link href="/review" className="mt-3 inline-flex items-center gap-2 text-sm text-accent hover:underline">
            <ListChecks className="size-4" /> 离线专项审读（免登录）
          </Link>
          {error && <p className="text-xs text-destructive mt-4">{error}</p>}
        </div>
      </div>
    );
  }

  const tabBtn = (id: EntryTab, label: string, Icon: typeof Upload) => (
    <button
      key={id}
      type="button"
      onClick={() => {
        setTab(id);
        setError(null);
      }}
      className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-all ${
        tab === id
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:text-foreground border border-border/40"
      }`}
    >
      <Icon className="w-3.5 h-3.5" /> {label}
    </button>
  );

  return (
    <div className="min-h-screen relative overflow-hidden">
      <Watermark />
      <nav className="relative z-20 flex items-center justify-between px-6 md:px-12 py-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center">
            <Beaker className="w-4 h-4 text-accent" />
          </div>
          <div>
            <span className="text-sm font-medium text-foreground/90">CompChem Analyzer</span>
            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-accent/15 text-accent font-mono">
              v2.2
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          {mode?.localMode && (
            <span className="hidden md:inline-flex items-center gap-1 text-[10px] px-2.5 py-1 rounded-full border border-border/40 bg-background/30 text-muted-foreground">
              <Database className="w-3 h-3 text-accent" />
              {mode.persistenceEnabled ? "本地持久化库" : "本地内存模式"}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={onReconfigure}
            className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {activeCfg?.model ? activeCfg.model.slice(0, 18) : "模型设置"}
            </span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/history")}
            className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-1.5"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">文献库</span>
          </Button>
          {user && (
            <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center">
              <span className="text-xs font-medium text-accent">
                {user.name?.charAt(0)?.toUpperCase() || "U"}
              </span>
            </div>
          )}
        </div>
      </nav>

      <main className="relative z-20 flex flex-col items-center justify-center px-6 pt-6 md:pt-10 pb-28">
        <div className="text-center mb-8 max-w-2xl">
          <h2
            className="text-2xl md:text-4xl font-bold text-foreground mb-3 tracking-tight"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            计算化学论文深度解析工作台
          </h2>
          <p className="text-sm md:text-base text-muted-foreground leading-relaxed max-w-xl mx-auto">
            支持主论文 + 补充材料（SI）、arXiv 与 DOI 导入：自动执行
            <strong className="text-foreground/90 font-medium">六维可复现性审计</strong>、
            <strong className="text-foreground/90 font-medium">参数矩阵提取与数值原文核验</strong>、
            逐方向精读、追问对话与多论文横向对比。
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2 mb-5">
          {tabBtn("file", "上传文件 (+SI)", Upload)}
          {tabBtn("text", "粘贴文本", ClipboardPaste)}
          {tabBtn("arxiv", "arXiv 拉取", Link2)}
          {tabBtn("doi", "DOI 拉取", BookMarked)}
          <Link
            href="/review"
            className="flex items-center gap-1.5 rounded-full border border-accent/40 px-3.5 py-2 text-xs font-medium text-accent hover:bg-accent/10"
          >
            <ListChecks className="size-3.5" /> 离线专项审读
          </Link>
        </div>

        {error && (
          <p
            className="text-xs text-destructive bg-destructive/10 border border-destructive/30 px-4 py-2 rounded-lg mb-4 max-w-xl text-center"
            role="alert"
          >
            {error}
          </p>
        )}

        {tab === "file" && (
          <div
            className="w-full max-w-xl"
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
          >
            <div
              className={`glass-card rounded-2xl p-9 md:p-12 flex flex-col items-center justify-center transition-all duration-300 ${
                dragActive ? "teal-glow border-accent/50 scale-[1.01]" : ""
              }`}
            >
              <label className="flex flex-col items-center cursor-pointer w-full">
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.docx"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setSelectedFile(f);
                      setError(validateFile(f));
                    }
                  }}
                  disabled={busy}
                />
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-5 transition-all duration-300 ${
                    dragActive ? "bg-accent/30 scale-110" : "bg-accent/10"
                  }`}
                >
                  <Upload
                    className={`w-6 h-6 ${dragActive ? "text-accent" : "text-muted-foreground"}`}
                  />
                </div>
                <p className="text-base font-medium text-foreground mb-1.5 text-center break-all">
                  {selectedFile ? selectedFile.name : "拖入或点击选择主论文"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedFile
                    ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB · 点击可更换`
                    : `PDF 或 DOCX · 最大 ${MAX_MB}MB · 自动保留页码用于出处溯源`}
                </p>
              </label>

              {/* Optional SI attachment */}
              <div className="mt-5 w-full pt-4 border-t border-border/30 flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-accent cursor-pointer min-w-0">
                  <Paperclip className="w-3.5 h-3.5 shrink-0 text-accent" />
                  <span className="truncate">
                    {supplementFile
                      ? `已附 SI：${supplementFile.name}`
                      : "可选：同时上传 Supporting Information (SI)"}
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    accept=".pdf,.docx"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setSupplementFile(f);
                      if (f) setError(validateFile(f));
                    }}
                    disabled={busy}
                  />
                </label>
                {supplementFile && (
                  <button
                    type="button"
                    onClick={() => setSupplementFile(null)}
                    className="text-[11px] text-muted-foreground hover:text-destructive shrink-0"
                  >
                    移除
                  </button>
                )}
              </div>

              {selectedFile && !error && (
                <Button
                  onClick={() => handleUpload(selectedFile)}
                  disabled={busy}
                  className="mt-6 bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-8"
                >
                  {busy ? "上传并启动分析…" : "开始深度解析"}
                  {!busy && <ArrowRight className="w-4 h-4 ml-2" />}
                </Button>
              )}
            </div>
          </div>
        )}

        {tab === "text" && (
          <div className="w-full max-w-xl glass-card rounded-2xl p-6 md:p-8">
            <Input
              placeholder="论文标题（可选）"
              value={pastedTitle}
              onChange={(e) => setPastedTitle(e.target.value)}
              className="bg-background/50 border-border/50 h-10 mb-3"
            />
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="粘贴论文全文或摘要+方法+结论（Markdown/纯文本均可，至少 200 字）…"
              className="w-full min-h-44 rounded-xl bg-background/50 border border-border/50 focus:border-accent outline-none p-4 text-sm text-foreground placeholder:text-muted-foreground/60 resize-y"
            />
            <div className="flex items-center justify-between mt-4">
              <span className="text-xs text-muted-foreground">已输入 {pastedText.length} 字</span>
              <Button
                onClick={handleTextSubmit}
                disabled={busy || pastedText.trim().length < 200}
                className="bg-accent text-accent-foreground hover:bg-accent/90 h-10 px-6"
              >
                {busy ? "提交中…" : "开始解析"} <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {tab === "arxiv" && (
          <div className="w-full max-w-xl glass-card rounded-2xl p-6 md:p-8">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider block mb-2">
              arXiv ID 或 abs / pdf / html 链接
            </label>
            <div className="flex gap-2">
              <Input
                placeholder="如 2401.12345 或 https://arxiv.org/html/2401.12345"
                value={arxivInput}
                onChange={(e) => setArxivInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleArxivSubmit();
                }}
                className="bg-background/50 border-border/50 h-11"
              />
              <Button
                onClick={handleArxivSubmit}
                disabled={busy}
                className="bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-5 shrink-0"
              >
                {busy ? "拉取中…" : "拉取并解析"}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground/75 mt-3">
              按「PDF 全文 → HTML5 全文 → 摘要页」三级自动降级提取，并保留作者与年份元数据用于 BibTeX 导出。
            </p>
          </div>
        )}

        {tab === "doi" && (
          <div className="w-full max-w-xl glass-card rounded-2xl p-6 md:p-8">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider block mb-2">
              DOI 编号或 doi.org 链接
            </label>
            <div className="flex gap-2">
              <Input
                placeholder="如 10.1021/acs.jctc.3c00001 或 https://doi.org/..."
                value={doiInput}
                onChange={(e) => setDoiInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleDoiSubmit();
                }}
                className="bg-background/50 border-border/50 h-11"
              />
              <Button
                onClick={handleDoiSubmit}
                disabled={busy}
                className="bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-5 shrink-0"
              >
                {busy ? "查询中…" : "拉取并解析"}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground/75 mt-3">
              自动通过 Crossref 获取标题/作者/期刊/年份，并通过 OpenAlex 查找开放获取（OA）PDF 全文。
            </p>
          </div>
        )}

        <button
          onClick={handleDemo}
          disabled={busy}
          className="mt-6 flex items-center gap-2 text-sm text-accent hover:text-accent/80 transition-colors"
        >
          <FlaskConical className="w-4 h-4" /> 体验示例论文（免 Key，含审计、专项审读与追问）
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-12 w-full max-w-5xl">
          {[
            {
              icon: ShieldCheck,
              title: "六维可复现性审计",
              desc: "零成本规则引擎核查泛函色散、截断能、k 点、MD 步长、PBC 最小镜像与数据开放度",
            },
            {
              icon: FileText,
              title: "参数矩阵与数值核验",
              desc: "提取结构化计算参数与定量结果，自动对照原文验证数字防幻觉，导出 CSV / LaTeX",
            },
            {
              icon: MessageSquare,
              title: "原文溯源追问助手",
              desc: "多轮对话自动检索相关正文与 SI 片段，附页码引用并支持生成输入卡骨架",
            },
            {
              icon: GitCompare,
              title: "多论文对比与工具箱",
              desc: "在文献库勾选多篇论文横向对比参数与审计分，内置离线能量/Eyring/k 点换算器",
            },
          ].map((f) => (
            <div key={f.title} className="glass-card rounded-xl p-5">
              <f.icon className="w-5 h-5 text-accent mb-2.5" />
              <h3 className="text-xs font-semibold text-foreground mb-1">{f.title}</h3>
              <p className="text-[11px] text-muted-foreground leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export default function Home() {
  const [configured, setConfigured] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [, navigate] = useLocation();

  useEffect(() => {
    if (hasLlmConfigured()) setConfigured(true);
  }, []);

  const handleDemoFromConfig = useCallback(async () => {
    markUseBuiltin();
    setConfigured(true);
    setShowConfig(false);
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "content-type": "application/json", ...buildLlmHeaders() },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (data.paperId) navigate(`/analysis/${data.paperId}`);
    } catch {
      /* fallback on home */
    }
  }, [navigate]);

  if (!configured || showConfig) {
    return (
      <div className="min-h-screen flex items-center justify-center relative overflow-hidden py-14 px-4">
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage: `linear-gradient(oklch(0.9 0 0) 1px, transparent 1px), linear-gradient(90deg, oklch(0.9 0 0) 1px, transparent 1px)`,
            backgroundSize: "60px 60px",
          }}
        />
        <Watermark />
        <div className="relative z-20 w-full flex justify-center">
          <LlmSettingsPanel
            onComplete={() => {
              setConfigured(true);
              setShowConfig(false);
            }}
            onDemo={handleDemoFromConfig}
            onClose={configured ? () => setShowConfig(false) : undefined}
          />
        </div>
      </div>
    );
  }

  return <MainDashboard onReconfigure={() => setShowConfig(true)} />;
}
