/**
 * 前端 LLM 配置（多 Provider）。
 * 配置存浏览器 localStorage，经请求头传给服务端（x-llm-*），
 * 服务端不持久化 Key。兼容旧版的 compchem_api_key（OpenAI）。
 */

export interface LlmPresetUi {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  fastModel: string;
  needsKey: boolean;
  hint: string;
}

export const LLM_PRESETS_UI: LlmPresetUi[] = [
  {
    id: "deepseek",
    label: "DeepSeek 深度求索",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    fastModel: "deepseek-chat",
    needsKey: true,
    hint: "国内直连 · 性价比高 · platform.deepseek.com 申请",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o",
    fastModel: "gpt-4o-mini",
    needsKey: true,
    hint: "platform.openai.com 申请，以 sk- 开头",
  },
  {
    id: "qwen",
    label: "通义千问 Qwen",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    fastModel: "qwen-turbo",
    needsKey: true,
    hint: "阿里云百炼 DashScope API Key",
  },
  {
    id: "ollama",
    label: "本地 Ollama（免 Key）",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.1",
    fastModel: "llama3.1",
    needsKey: false,
    hint: "先在本机运行 ollama serve，Key 任意填",
  },
  {
    id: "custom",
    label: "自定义（OpenAI 兼容）",
    baseUrl: "",
    defaultModel: "",
    fastModel: "",
    needsKey: true,
    hint: "智谱 / Kimi / 本地 vLLM 等任意兼容端点",
  },
];

export interface LlmUiConfig {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
}

const KEY = "compchem_llm_config_v2";
const LEGACY_KEY = "compchem_api_key";

export function loadLlmConfig(): LlmUiConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as LlmUiConfig;
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      return { provider: "openai", apiKey: legacy, baseUrl: "https://api.openai.com/v1", model: "gpt-4o" };
    }
  } catch {
    /* localStorage 不可用时视为未配置 */
  }
  return null;
}

export function saveLlmConfig(cfg: LlmUiConfig): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg));
    localStorage.removeItem("compchem_use_builtin");
  } catch {
    /* ignore */
  }
}

export function markUseBuiltin(): void {
  try {
    localStorage.setItem("compchem_use_builtin", "true");
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function hasLlmConfigured(): boolean {
  return Boolean(loadLlmConfig() || localStorage.getItem("compchem_use_builtin"));
}

/** 构造发往 /api/* 与 tRPC（经 fetch 头？tRPC 客户端不带自定义头时靠服务端环境变量；重试走 fetch 不行）用的请求头。 */
export function buildLlmHeaders(): Record<string, string> {
  const cfg = loadLlmConfig();
  if (!cfg) return {};
  const headers: Record<string, string> = {};
  if (cfg.provider) headers["x-llm-provider"] = cfg.provider;
  if (cfg.apiKey) headers["x-llm-api-key"] = cfg.apiKey;
  if (cfg.baseUrl) headers["x-llm-base-url"] = cfg.baseUrl;
  if (cfg.model) headers["x-llm-model"] = cfg.model;
  return headers;
}

export function presetById(id: string): LlmPresetUi {
  return LLM_PRESETS_UI.find((p) => p.id === id) ?? LLM_PRESETS_UI[0];
}
