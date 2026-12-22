import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ArrowRight,
  Beaker,
  CheckCircle,
  Eye,
  EyeOff,
  Key,
  ListChecks,
  Loader2,
  Sparkles,
  Wifi,
  AlertCircle,
  X,
} from "lucide-react";
import {
  CONTEXT_BUDGET_OPTIONS,
  DEFAULT_CONTEXT_BUDGET,
  LLM_PRESETS_UI,
  loadLlmConfig,
  markUseBuiltin,
  presetById,
  saveLlmConfig,
  type LlmUiConfig,
} from "@/lib/llmConfig";

interface TestResult {
  ok: boolean;
  provider: string;
  model: string;
  latencyMs: number;
  reply?: string;
  error?: string;
}

export function LlmSettingsPanel({
  onComplete,
  onDemo,
  onClose,
  compact = false,
}: {
  onComplete: () => void;
  onDemo?: () => void;
  onClose?: () => void;
  compact?: boolean;
}) {
  const [provider, setProvider] = useState("deepseek");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(LLM_PRESETS_UI[0].baseUrl);
  const [model, setModel] = useState(LLM_PRESETS_UI[0].defaultModel);
  const [fastModel, setFastModel] = useState(LLM_PRESETS_UI[0].fastModel);
  const [contextBudget, setContextBudget] = useState<number>(DEFAULT_CONTEXT_BUDGET);
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  useEffect(() => {
    const stored = loadLlmConfig();
    if (stored) {
      setProvider(stored.provider || "deepseek");
      setApiKey(stored.apiKey || "");
      setBaseUrl(stored.baseUrl || "");
      setModel(stored.model || "");
      setFastModel(stored.fastModel || "");
      setContextBudget(stored.contextBudget || DEFAULT_CONTEXT_BUDGET);
    }
  }, []);

  const preset = presetById(provider);
  const pickProvider = (id: string) => {
    const p = presetById(id);
    setProvider(id);
    setBaseUrl(p.baseUrl);
    setModel(p.defaultModel);
    setFastModel(p.fastModel);
    setSaved(false);
    setTestResult(null);
  };

  const needsKey = preset.needsKey;
  const canSave = (!needsKey || apiKey.trim().length > 0) && baseUrl.trim().length > 0 && model.trim().length > 0;

  const currentCfg = (): LlmUiConfig => ({
    provider,
    apiKey: apiKey.trim(),
    baseUrl: baseUrl.trim(),
    model: model.trim(),
    fastModel: fastModel.trim() || undefined,
    protocol: preset.protocol,
    contextBudget,
  });

  const handleSave = () => {
    if (!canSave) return;
    saveLlmConfig(currentCfg());
    setSaved(true);
    setTimeout(onComplete, compact ? 250 : 400);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/llm/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(currentCfg()),
      });
      const data = (await res.json()) as TestResult;
      setTestResult(data);
    } catch (err) {
      setTestResult({
        ok: false,
        provider,
        model,
        latencyMs: 0,
        error: err instanceof Error ? err.message : "网络请求失败",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSkip = () => {
    markUseBuiltin();
    onComplete();
  };

  return (
    <div className={`glass-card rounded-2xl ${compact ? "p-6" : "p-7 md:p-9"} teal-glow w-full max-w-xl relative`}>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted/40"
          aria-label="关闭设置"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center">
          <Key className="w-5 h-5 text-accent" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground">配置 AI 模型与解析引擎</h2>
          <p className="text-xs text-muted-foreground">Key 仅存浏览器本地，支持 OpenAI 兼容协议与原生 Claude API</p>
        </div>
      </div>

      <div className="space-y-4">
        {!compact && (
          <Link
            href="/review"
            className="flex items-center gap-3 rounded-xl border border-accent/30 bg-accent/10 p-3 hover:bg-accent/15 transition-colors"
          >
            <ListChecks className="size-5 text-accent shrink-0" />
            <span className="flex-1">
              <span className="block text-sm font-medium text-accent">离线专项审读 · 免 Key</span>
              <span className="block text-xs mt-1 text-muted-foreground">粘贴方法段，查找原文依据，导出审稿问题。</span>
            </span>
            <ArrowRight className="size-4 text-accent" />
          </Link>
        )}
        <div>
          <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-2 block">
            模型服务商（11 种预设）
          </label>
          <div className="flex flex-wrap gap-1.5">
            {LLM_PRESETS_UI.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pickProvider(p.id)}
                className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-all ${
                  provider === p.id
                    ? "bg-accent text-accent-foreground shadow-sm"
                    : "bg-muted/40 text-muted-foreground hover:text-foreground border border-border/40"
                }`}
              >
                {p.label}
                {p.regionHint === "local" ? " · 本地" : ""}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground/80 mt-2">{preset.hint}</p>
        </div>

        {needsKey && (
          <div>
            <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
              API Key
            </label>
            <div className="relative">
              <Input
                type={showKey ? "text" : "password"}
                placeholder={preset.protocol === "anthropic" ? "sk-ant-…" : "sk-…"}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setSaved(false);
                  setTestResult(null);
                }}
                className="bg-background/50 border-border/50 focus:border-accent h-10 pr-10 text-xs"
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

        <div>
          <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
            接口地址 Base URL
          </label>
          <Input
            placeholder="https://api.deepseek.com/v1"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              setSaved(false);
              setTestResult(null);
            }}
            className="bg-background/50 border-border/50 focus:border-accent h-10 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
              深度精读模型（Deep）
            </label>
            <Input
              placeholder="deepseek-chat"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setSaved(false);
                setTestResult(null);
              }}
              className="bg-background/50 border-border/50 focus:border-accent h-10 text-xs"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
              快速提取模型（可选 Fast）
            </label>
            <Input
              placeholder="留空则同深度模型"
              value={fastModel}
              onChange={(e) => {
                setFastModel(e.target.value);
                setSaved(false);
              }}
              className="bg-background/50 border-border/50 focus:border-accent h-10 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
            单次摘录上下文预算
          </label>
          <select
            value={contextBudget}
            onChange={(e) => setContextBudget(Number(e.target.value))}
            className="w-full h-10 rounded-md bg-background/50 border border-border/50 px-3 text-xs text-foreground outline-none focus:border-accent"
          >
            {CONTEXT_BUDGET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {testResult && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
              testResult.ok
                ? "bg-green-500/10 border-green-500/30 text-green-300"
                : "bg-destructive/10 border-destructive/30 text-destructive"
            }`}
          >
            {testResult.ok ? (
              <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              {testResult.ok ? (
                <span>
                  连接成功 · 模型 <strong>{testResult.model}</strong> · 延迟{" "}
                  <strong>{testResult.latencyMs} ms</strong>
                </span>
              ) : (
                <span className="break-all">{testResult.error}</span>
              )}
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleTest}
            disabled={testing || !baseUrl.trim() || !model.trim()}
            className="h-10 border-border/50 text-muted-foreground hover:text-foreground hover:border-accent/50 shrink-0 gap-1.5"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
            测试连接
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="flex-1 h-10 bg-accent text-accent-foreground hover:bg-accent/90 font-medium"
          >
            {saved ? (
              <span className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4" /> 已保存
              </span>
            ) : (
              <span className="flex items-center gap-2">
                保存并继续 <ArrowRight className="w-4 h-4" />
              </span>
            )}
          </Button>
        </div>

        {!compact && (
          <>
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border/30" />
              </div>
              <div className="relative flex justify-center text-[11px]">
                <span className="px-3 bg-transparent text-muted-foreground">或者</span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleSkip}
                className="h-10 border-border/40 text-muted-foreground hover:text-foreground hover:border-accent/50 text-xs"
              >
                <Beaker className="w-3.5 h-3.5 mr-1.5" /> 使用环境变量 / 内置模型
              </Button>
              {onDemo && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onDemo}
                  className="h-10 border-accent/40 text-accent hover:bg-accent/10 text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1.5" /> 先看示例论文（免 Key）
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
