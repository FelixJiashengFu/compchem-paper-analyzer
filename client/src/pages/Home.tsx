import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLoginUrl } from "@/const";
import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import {
  Upload, FileText, History, Key, CheckCircle, ArrowRight, Beaker,
  Eye, EyeOff, Sparkles, Link2, ClipboardPaste, FlaskConical, Settings2,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import {
  LLM_PRESETS_UI, buildLlmHeaders, hasLlmConfigured, loadLlmConfig,
  markUseBuiltin, presetById, saveLlmConfig, type LlmUiConfig,
} from "@/lib/llmConfig";

const MAX_MB = 30;

function Watermark() {
  return (
    <>
      <div className="fixed bottom-8 left-8 md:bottom-12 md:left-12 z-10 pointer-events-none select-none">
        <h1 className="text-4xl md:text-6xl lg:text-7xl font-black text-white/[0.07] tracking-tight leading-none">CompChem</h1>
        <h1 className="text-4xl md:text-6xl lg:text-7xl font-black text-white/[0.07] tracking-tight leading-none">Analyzer</h1>
      </div>
      <div className="fixed top-8 right-8 md:top-12 md:right-12 z-10 text-right pointer-events-none select-none">
        <p className="text-[10px] md:text-xs font-light tracking-[0.3em] uppercase text-white/40">Computational Chemistry</p>
        <p className="text-[10px] md:text-xs font-light tracking-[0.3em] uppercase text-white/30 mt-0.5">Deep Analysis Platform</p>
      </div>
    </>
  );
}

function ApiConfigPanel({ onComplete, onDemo }: { onComplete: () => void; onDemo: () => void }) {
  const [provider, setProvider] = useState("deepseek");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(LLM_PRESETS_UI[0].baseUrl);
  const [model, setModel] = useState(LLM_PRESETS_UI[0].defaultModel);
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const stored = loadLlmConfig();
    if (stored) {
      setProvider(stored.provider || "deepseek");
      setApiKey(stored.apiKey || "");
      setBaseUrl(stored.baseUrl || "");
      setModel(stored.model || "");
      setSaved(true);
    }
  }, []);

  const preset = presetById(provider);
  const pickProvider = (id: string) => {
    const p = presetById(id);
    setProvider(id);
    setBaseUrl(p.baseUrl);
    setModel(p.defaultModel);
    setSaved(false);
  };

  const needsKey = preset.needsKey;
  const canSave = !needsKey || apiKey.trim().length > 0;

  const handleSave = () => {
    if (!canSave) return;
    const cfg: LlmUiConfig = {
      provider,
      apiKey: apiKey.trim(),
      baseUrl: baseUrl.trim(),
      model: model.trim(),
    };
    saveLlmConfig(cfg);
    setSaved(true);
    setTimeout(onComplete, 500);
  };

  const handleSkip = () => {
    markUseBuiltin();
    onComplete();
  };

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden py-16">
      <div className="absolute inset-0 opacity-[0.03]" style={{
        backgroundImage: `linear-gradient(oklch(0.9 0 0) 1px, transparent 1px), linear-gradient(90deg, oklch(0.9 0 0) 1px, transparent 1px)`,
        backgroundSize: '60px 60px'
      }} />
      <Watermark />

      <div className="relative z-20 w-full max-w-md mx-4">
        <div className="glass-card rounded-2xl p-8 md:p-10 teal-glow">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center">
              <Key className="w-5 h-5 text-accent" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-foreground">选择你的 AI 模型</h2>
              <p className="text-xs text-muted-foreground">API Key 只存本机浏览器，不经第三方服务器</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">模型服务商</label>
              <div className="flex flex-wrap gap-2">
                {LLM_PRESETS_UI.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => pickProvider(p.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                      provider === p.id
                        ? "bg-accent text-accent-foreground"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground border border-border/40"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground/70 mt-2">{preset.hint}</p>
            </div>

            {needsKey && (
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">API Key</label>
                <div className="relative">
                  <Input
                    type={showKey ? "text" : "password"}
                    placeholder="sk-… / DeepSeek Key"
                    value={apiKey}
                    onChange={(e) => { setApiKey(e.target.value); setSaved(false); }}
                    className="bg-background/50 border-border/50 focus:border-accent h-11 pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showKey ? "隐藏 Key" : "显示 Key"}
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">接口地址 Base URL</label>
                <Input
                  placeholder="https://api.deepseek.com/v1"
                  value={baseUrl}
                  onChange={(e) => { setBaseUrl(e.target.value); setSaved(false); }}
                  className="bg-background/50 border-border/50 focus:border-accent h-11 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block">模型 Model</label>
                <Input
                  placeholder="deepseek-chat"
                  value={model}
                  onChange={(e) => { setModel(e.target.value); setSaved(false); }}
                  className="bg-background/50 border-border/50 focus:border-accent h-11 text-xs"
                />
              </div>
            </div>

            <Button
              onClick={handleSave}
              disabled={!canSave}
              className="w-full h-11 bg-accent text-accent-foreground hover:bg-accent/90 font-medium transition-all duration-200"
            >
              {saved ? (
                <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4" /> 已保存</span>
              ) : (
                <span className="flex items-center gap-2">保存并继续 <ArrowRight className="w-4 h-4" /></span>
              )}
            </Button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border/30" /></div>
              <div className="relative flex justify-center text-xs"><span className="px-3 bg-transparent text-muted-foreground">或者</span></div>
            </div>

            <Button
              variant="outline"
              onClick={handleSkip}
              className="w-full h-11 border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 transition-all duration-200"
            >
              <Beaker className="w-4 h-4 mr-2" />
              用平台内置模型（Manus 部署）
            </Button>

            <Button
              variant="outline"
              onClick={onDemo}
              className="w-full h-11 border-accent/40 text-accent hover:bg-accent/10 transition-all duration-200"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              先看示例论文（免 Key，立即体验）
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

type EntryTab = "file" | "text" | "arxiv";

function MainDashboard({ onReconfigure }: { onReconfigure: () => void }) {
  const { user, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const [tab, setTab] = useState<EntryTab>("file");
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [pastedTitle, setPastedTitle] = useState("");
  const [arxivInput, setArxivInput] = useState("");

  const llmHeaders = useCallback(() => buildLlmHeaders(), []);

  const postJson = useCallback(async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...llmHeaders() },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
    return data;
  }, [llmHeaders]);

  const validateFile = useCallback((file: File): string | null => {
    if (/\.doc$/i.test(file.name) && !/\.docx$/i.test(file.name)) {
      return "旧版 .doc 不支持，请另存为 .docx 或导出 PDF 后上传";
    }
    if (!/\.(pdf|docx)$/i.test(file.name)) return "仅支持 PDF 或 DOCX 文档";
    if (file.size > MAX_MB * 1024 * 1024) return `文件超过 ${MAX_MB}MB，请压缩或拆分后上传`;
    return null;
  }, []);

  const handleUpload = useCallback(async (file: File) => {
    const invalid = validateFile(file);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", body: formData, headers: llmHeaders() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "上传失败");
      if (data.paperId) navigate(`/analysis/${data.paperId}`);
      else throw new Error(data.error || "上传失败");
    } catch (err) {
      setError(err instanceof Error ? err.message : "上传失败");
    } finally { setBusy(false); }
  }, [navigate, llmHeaders, validateFile]);

  const handleTextSubmit = useCallback(async () => {
    if (pastedText.trim().length < 200) { setError("文本至少 200 字（建议粘贴摘要+正文）；太短无法识别研究方向"); return; }
    setBusy(true); setError(null);
    try {
      const data = await postJson("/api/text", { text: pastedText, title: pastedTitle });
      navigate(`/analysis/${data.paperId}`);
    } catch (err) { setError(err instanceof Error ? err.message : "提交失败"); }
    finally { setBusy(false); }
  }, [pastedText, pastedTitle, postJson, navigate]);

  const handleArxivSubmit = useCallback(async () => {
    if (!arxivInput.trim()) { setError("请填写 arXiv ID（如 2401.12345）或链接"); return; }
    setBusy(true); setError(null);
    try {
      const data = await postJson("/api/arxiv", { id: arxivInput });
      navigate(`/analysis/${data.paperId}`);
    } catch (err) { setError(err instanceof Error ? err.message : "arXiv 拉取失败"); }
    finally { setBusy(false); }
  }, [arxivInput, postJson, navigate]);

  const handleDemo = useCallback(async () => {
    setBusy(true); setError(null);
    try {
      const data = await postJson("/api/demo", {});
      navigate(`/analysis/${data.paperId}`);
    } catch (err) { setError(err instanceof Error ? err.message : "示例生成失败"); }
    finally { setBusy(false); }
  }, [postJson, navigate]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragActive(false);
    const file = e.dataTransfer.files[0];
    if (file) { setSelectedFile(file); const v = validateFile(file); if (v) setError(v); }
  }, [validateFile]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center relative">
        <Watermark />
        <div className="glass-card rounded-2xl p-10 text-center max-w-sm relative z-20 mx-4">
          <Beaker className="w-12 h-12 text-accent mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-2">需要登录</h2>
          <p className="text-sm text-muted-foreground mb-6">登录后即可上传论文并查看你的解析历史。本地模式（LOCAL_MODE）运行时默认免登录。</p>
          <a href={getLoginUrl()}>
            <Button className="bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-6">Sign In 登录</Button>
          </a>
          <Button variant="ghost" onClick={handleDemo} disabled={busy} className="mt-3 text-accent w-full">
            <Sparkles className="w-4 h-4 mr-2" /> 免登录看示例论文
          </Button>
          {error && <p className="text-xs text-destructive mt-4">{error}</p>}
        </div>
      </div>
    );
  }

  const tabBtn = (id: EntryTab, label: string, Icon: typeof Upload) => (
    <button
      key={id}
      onClick={() => { setTab(id); setError(null); }}
      className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-all ${
        tab === id ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground border border-border/40"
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
          <span className="text-sm font-medium text-foreground/80">CompChem Analyzer</span>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onReconfigure}
            className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-2">
            <Settings2 className="w-3.5 h-3.5" /><span className="hidden sm:inline">模型设置</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/history")}
            className="border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 gap-2">
            <History className="w-3.5 h-3.5" /><span className="hidden sm:inline">History 历史</span>
          </Button>
          {user && (
            <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center">
              <span className="text-xs font-medium text-accent">{user.name?.charAt(0)?.toUpperCase() || "U"}</span>
            </div>
          )}
        </div>
      </nav>

      <main className="relative z-20 flex flex-col items-center justify-center px-6 pt-8 md:pt-14 pb-32">
        <div className="text-center mb-10 max-w-2xl">
          <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-3 tracking-tight" style={{ fontFamily: 'var(--font-serif)' }}>
            计算化学论文深度解析
          </h2>
          <p className="text-sm md:text-base text-muted-foreground leading-relaxed max-w-lg mx-auto">
            上传论文（或粘贴文本 / 输入 arXiv 编号），AI 识别其中涉及的 DFT、分子动力学等研究方向，
            并逐方向深挖原理、公式、参数与局限，最后汇总成一份总览批判报告。
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2 mb-6">
          {tabBtn("file", "上传文件", Upload)}
          {tabBtn("text", "粘贴文本", ClipboardPaste)}
          {tabBtn("arxiv", "arXiv 拉取", Link2)}
        </div>

        {error && (
          <p className="text-xs text-destructive bg-destructive/10 px-4 py-2 rounded-lg mb-4 max-w-xl text-center" role="alert">{error}</p>
        )}

        {tab === "file" && (
          <div className="w-full max-w-xl" onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)} onDrop={onDrop}>
            <div className={`glass-card rounded-2xl p-10 md:p-14 flex flex-col items-center justify-center transition-all duration-300 ${dragActive ? 'teal-glow border-accent/50 scale-[1.01]' : ''}`}>
              <label className="flex flex-col items-center cursor-pointer w-full">
                <input type="file" className="hidden" accept=".pdf,.docx"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) { setSelectedFile(f); setError(validateFile(f)); }
                  }} disabled={busy} />
                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 transition-all duration-300 ${dragActive ? 'bg-accent/30 scale-110' : 'bg-accent/10'}`}>
                  <Upload className={`w-7 h-7 ${dragActive ? 'text-accent' : 'text-muted-foreground'}`} />
                </div>
                <p className="text-base font-medium text-foreground mb-2">
                  {selectedFile ? selectedFile.name : "拖入或点击选择论文"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedFile ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB · 点击可更换` : `PDF 或 DOCX · 最大 ${MAX_MB}MB · 扫描件请先转文字`}
                </p>
              </label>
              {selectedFile && !error && (
                <Button onClick={() => handleUpload(selectedFile)} disabled={busy}
                  className="mt-6 bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-8">
                  {busy ? "提交中…" : "开始解析"}
                  {!busy && <ArrowRight className="w-4 h-4 ml-2" />}
                </Button>
              )}
            </div>
          </div>
        )}

        {tab === "text" && (
          <div className="w-full max-w-xl glass-card rounded-2xl p-6 md:p-8">
            <Input placeholder="论文标题（可选）" value={pastedTitle} onChange={(e) => setPastedTitle(e.target.value)}
              className="bg-background/50 border-border/50 h-11 mb-3" />
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="粘贴论文全文或摘要+正文（Markdown/纯文本均可，至少 200 字）…"
              className="w-full min-h-44 rounded-xl bg-background/50 border border-border/50 focus:border-accent outline-none p-4 text-sm text-foreground placeholder:text-muted-foreground/60 resize-y"
            />
            <div className="flex items-center justify-between mt-4">
              <span className="text-xs text-muted-foreground">已输入 {pastedText.length} 字</span>
              <Button onClick={handleTextSubmit} disabled={busy || pastedText.trim().length < 200}
                className="bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-6">
                {busy ? "提交中…" : "开始解析"} <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {tab === "arxiv" && (
          <div className="w-full max-w-xl glass-card rounded-2xl p-6 md:p-8">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider block mb-2">arXiv ID 或链接</label>
            <div className="flex gap-2">
              <Input placeholder="如 2401.12345 或 https://arxiv.org/abs/2401.12345" value={arxivInput}
                onChange={(e) => setArxivInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleArxivSubmit(); }}
                className="bg-background/50 border-border/50 h-11" />
              <Button onClick={handleArxivSubmit} disabled={busy} className="bg-accent text-accent-foreground hover:bg-accent/90 h-11 px-5 shrink-0">
                {busy ? "拉取中…" : "拉取并解析"}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground/70 mt-3">自动抓取 arXiv 元数据并尝试提取 PDF 全文（失败时用摘要解析）。</p>
          </div>
        )}

        <button onClick={handleDemo} disabled={busy}
          className="mt-6 flex items-center gap-2 text-sm text-accent hover:text-accent/80 transition-colors">
          <FlaskConical className="w-4 h-4" /> 没有论文？一键生成示例论文解析（免 Key）
        </button>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-14 w-full max-w-3xl">
          {[
            { icon: FileText, title: "方向识别", desc: "自动检测 DFT、MD、蒙特卡洛、机器学习势等方向，并提炼一句话结论" },
            { icon: Beaker, title: "逐方向深挖 + 总览批判", desc: "原理、公式、计算参数、局限与可复现性清单，最后汇总总览章节" },
            { icon: History, title: "历史与导出", desc: "全部解析存档，随时搜、删、单节重试，一键导出 Markdown 报告" },
          ].map((f) => (
            <div key={f.title} className="glass-card rounded-xl p-5 text-center">
              <f.icon className="w-5 h-5 text-accent mx-auto mb-3" />
              <h3 className="text-xs font-semibold text-foreground mb-1 uppercase tracking-wider">{f.title}</h3>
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
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "content-type": "application/json", ...buildLlmHeaders() },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (data.paperId) navigate(`/analysis/${data.paperId}`);
    } catch {
      /* 回到主页后可再点示例按钮 */
    }
  }, [navigate]);

  if (!configured || showConfig) {
    return (
      <ApiConfigPanel
        onComplete={() => { setConfigured(true); setShowConfig(false); }}
        onDemo={handleDemoFromConfig}
      />
    );
  }

  return <MainDashboard onReconfigure={() => setShowConfig(true)} />;
}
