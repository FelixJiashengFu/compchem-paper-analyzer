/**
 * 前端 LLM 配置（复用 shared/llmPresets.ts 作为单一数据源）。
 * 配置仅存浏览器 localStorage，经 x-llm-* 请求头传给服务端，服务端不持久化 Key。
 */

import {
  CONTEXT_BUDGET_OPTIONS,
  DEFAULT_CONTEXT_BUDGET,
  LLM_PRESET_LIST,
  getPresetById,
  type LlmPresetDef,
  type LlmProtocol,
} from "@shared/llmPresets";

export { CONTEXT_BUDGET_OPTIONS, DEFAULT_CONTEXT_BUDGET, LLM_PRESET_LIST };
export type LlmPresetUi = LlmPresetDef;
export const LLM_PRESETS_UI = LLM_PRESET_LIST;

export interface LlmUiConfig {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  fastModel?: string;
  protocol?: LlmProtocol;
  contextBudget?: number;
}

const KEY = "compchem_llm_config_v2";
const LEGACY_KEY = "compchem_api_key";

export function loadLlmConfig(): LlmUiConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LlmUiConfig;
      return {
        ...parsed,
        contextBudget: parsed.contextBudget || DEFAULT_CONTEXT_BUDGET,
      };
    }
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      return {
        provider: "openai",
        apiKey: legacy,
        baseUrl: "https://api.openai.com/v1",
        model: "gpt-4o",
        fastModel: "gpt-4o-mini",
        protocol: "openai",
        contextBudget: DEFAULT_CONTEXT_BUDGET,
      };
    }
  } catch {
    /* localStorage unavailable */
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
  try {
    return Boolean(loadLlmConfig() || localStorage.getItem("compchem_use_builtin"));
  } catch {
    return false;
  }
}

export function buildLlmHeaders(): Record<string, string> {
  const cfg = loadLlmConfig();
  if (!cfg) return {};
  const headers: Record<string, string> = {};
  if (cfg.provider) headers["x-llm-provider"] = cfg.provider;
  if (cfg.apiKey) headers["x-llm-api-key"] = cfg.apiKey;
  if (cfg.baseUrl) headers["x-llm-base-url"] = cfg.baseUrl;
  if (cfg.model) headers["x-llm-model"] = cfg.model;
  if (cfg.fastModel) headers["x-llm-fast-model"] = cfg.fastModel;
  if (cfg.protocol) headers["x-llm-protocol"] = cfg.protocol;
  if (cfg.contextBudget) headers["x-llm-context-budget"] = String(cfg.contextBudget);
  return headers;
}

export function presetById(id: string): LlmPresetUi {
  return getPresetById(id);
}
