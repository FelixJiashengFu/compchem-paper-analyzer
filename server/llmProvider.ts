import { ENV } from "./_core/env";
import { invokeLLM, type InvokeParams, type InvokeResult } from "./_core/llm";
import { LLM_PRESETS, type LlmPresetDef } from "../shared/llmPresets";
import type { TokenUsageSummary } from "../shared/compchemTypes";

/**
 * Multi-provider LLM layer v2.0:
 *   - Supports OpenAI-compatible endpoints (DeepSeek, OpenAI, Gemini, Qwen, GLM,
 *     Kimi, OpenRouter, SiliconFlow, Ollama, custom vLLM/LM Studio/OneAPI)
 *   - Supports native Anthropic Claude Messages API (`/v1/messages`)
 *   - Automatic `json_schema` -> `json_object` -> plain-text JSON fallback
 *   - Reasoning tag stripping (`<think>...</think>`) + robust JSON extraction
 *   - Per-analysis token usage accumulator
 *   - Live connection tester (`/api/llm/test`)
 */

export { LLM_PRESETS, type LlmPresetDef };

export interface LlmConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fastModel?: string;
  provider?: string;
  protocol?: "openai" | "anthropic";
  contextBudget?: number;
}

export interface UsageTracker {
  summary: TokenUsageSummary;
}

export function createUsageTracker(): UsageTracker {
  return {
    summary: { promptTokens: 0, completionTokens: 0, totalTokens: 0, calls: 0 },
  };
}

function recordUsage(tracker: UsageTracker | undefined, result: InvokeResult): void {
  if (!tracker) return;
  tracker.summary.calls += 1;
  if (result.usage) {
    tracker.summary.promptTokens += result.usage.prompt_tokens || 0;
    tracker.summary.completionTokens += result.usage.completion_tokens || 0;
    tracker.summary.totalTokens +=
      result.usage.total_tokens ||
      (result.usage.prompt_tokens || 0) + (result.usage.completion_tokens || 0);
  }
}

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | undefined {
  const v = headers[name] ?? headers[name.toLowerCase()];
  if (typeof v === "string" && v.trim()) return v.trim();
  if (Array.isArray(v) && v[0]?.trim()) return v[0].trim();
  return undefined;
}

/** Validate custom LLM endpoint URL scheme to avoid accidental file:/javascript: SSRF tricks. */
export function validateLlmBaseUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`无效的模型 Base URL：${trimmed}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`模型端点仅支持 http/https 协议，收到：${parsed.protocol}`);
  }
  return trimmed;
}

/** 从请求头解析用户选择的 LLM 配置（不含任何密钥默认值）。 */
export function parseLlmConfigFromHeaders(
  headers: Record<string, string | string[] | undefined>
): LlmConfig {
  const budgetRaw = headerValue(headers, "x-llm-context-budget");
  const budgetNum = budgetRaw ? Number(budgetRaw) : NaN;
  const contextBudget =
    Number.isFinite(budgetNum) && budgetNum >= 6000 && budgetNum <= 160000
      ? Math.round(budgetNum)
      : undefined;
  const protoHeader = headerValue(headers, "x-llm-protocol");
  return {
    apiKey:
      headerValue(headers, "x-llm-api-key") ??
      headerValue(headers, "x-openai-api-key"),
    baseUrl: headerValue(headers, "x-llm-base-url"),
    model: headerValue(headers, "x-llm-model"),
    fastModel: headerValue(headers, "x-llm-fast-model"),
    provider: headerValue(headers, "x-llm-provider"),
    protocol: protoHeader === "anthropic" ? "anthropic" : protoHeader === "openai" ? "openai" : undefined,
    contextBudget,
  };
}

export interface ResolvedLlmConfig extends LlmConfig {
  configured: boolean;
  protocol: "openai" | "anthropic";
  supportsJsonSchema: boolean;
  supportsJsonObject: boolean;
}

export function resolveLlmConfig(cfg?: LlmConfig): ResolvedLlmConfig {
  const preset = cfg?.provider ? LLM_PRESETS[cfg.provider] : undefined;
  const rawBaseUrl = cfg?.baseUrl || preset?.baseUrl || ENV.llmBaseUrl || undefined;
  const baseUrl = rawBaseUrl ? rawBaseUrl.replace(/\/+$/, "") : undefined;
  const apiKey = cfg?.apiKey || ENV.llmApiKey || undefined;
  const model = cfg?.model || preset?.defaultModel || ENV.llmModel || undefined;
  const fastModel = cfg?.fastModel || preset?.fastModel || model;
  const needsKey = preset ? preset.needsKey : true;
  const configured = Boolean(baseUrl && model && (!needsKey || apiKey));

  const protocol: "openai" | "anthropic" =
    cfg?.protocol ??
    preset?.protocol ??
    (baseUrl && /api\.anthropic\.com/i.test(baseUrl) ? "anthropic" : "openai");

  return {
    apiKey,
    baseUrl,
    model,
    fastModel,
    provider: cfg?.provider,
    contextBudget: cfg?.contextBudget,
    protocol,
    supportsJsonSchema: preset ? preset.supportsJsonSchema : false,
    supportsJsonObject: preset ? preset.supportsJsonObject : true,
    configured,
  };
}

/**
 * Strip `<think>...</think>` blocks emitted by reasoning models (DeepSeek-R1, QwQ, Qwen3)
 * and normalize surrounding whitespace.
 */
export function stripThinkingTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/**
 * Robust JSON extractor for LLM outputs across providers:
 *   1. Strips `<think>...</think>` tags
 *   2. Extracts ```json ... ``` fenced block if present
 *   3. Falls back to outermost balanced `{...}` (or `[...]`)
 *   4. Safely strips trailing commas before `}` or `]` on second pass
 */
export function extractJsonFromText<T = unknown>(raw: string): T {
  const stripped = stripThinkingTags(raw);
  const candidates: string[] = [stripped];

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(stripped);
  if (fenceMatch?.[1]) candidates.unshift(fenceMatch[1].trim());

  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(stripped.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // Retry removing trailing commas (common in smaller local models)
      try {
        const cleaned = candidate.replace(/,\s*([}\]])/g, "$1");
        return JSON.parse(cleaned) as T;
      } catch {
        // continue to next candidate
      }
    }
  }
  throw new Error(`模型返回内容无法解析为有效 JSON（前 180 字符：${stripped.slice(0, 180)}）`);
}

function getMessageText(result: InvokeResult): string {
  const msg = result.choices[0]?.message;
  if (!msg) return "";
  if (typeof msg.content === "string") return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join("\n");
  }
  return "";
}

export function extractTextContent(result: InvokeResult): string {
  return stripThinkingTags(getMessageText(result));
}

function formatHttpDiagnostic(provider: string, status: number, body: string): string {
  const snippet = body.slice(0, 360);
  if (status === 401 || status === 403) {
    return `鉴权失败（HTTP ${status}）：请检查 ${provider} 的 API Key 是否填写正确或已过期。原始信息：${snippet}`;
  }
  if (status === 404) {
    return `端点或模型不存在（HTTP 404）：请检查 Base URL 与模型名称是否拼写正确。原始信息：${snippet}`;
  }
  if (status === 429) {
    return `触发频率或配额限制（HTTP 429）：请稍后重试或检查账户余额。原始信息：${snippet}`;
  }
  return `LLM 调用失败（${provider} HTTP ${status}）：${snippet}`;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function isSchemaUnsupportedError(status: number, body: string): boolean {
  if (status !== 400 && status !== 422) return false;
  return /response_format|json_schema|json_object|unsupported|not support|invalid.*format|schema/i.test(body);
}

/** Build native Anthropic Messages API payload from OpenAI-style messages. */
export function buildAnthropicPayload(params: InvokeParams, model: string): Record<string, unknown> {
  const systemParts: string[] = [];
  const messages: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const m of params.messages) {
    const text =
      typeof m.content === "string"
        ? m.content
        : Array.isArray(m.content)
          ? m.content
              .map((p) => (typeof p === "string" ? p : p.type === "text" ? p.text : ""))
              .join("\n")
          : m.content.type === "text"
            ? m.content.text
            : "";
    if (m.role === "system") {
      if (text) systemParts.push(text);
    } else {
      const role = m.role === "assistant" ? "assistant" : "user";
      messages.push({ role, content: text || " " });
    }
  }

  const maxTokens = params.max_tokens ?? params.maxTokens ?? 4096;
  const payload: Record<string, unknown> = {
    model,
    max_tokens: maxTokens,
    messages: messages.length > 0 ? messages : [{ role: "user", content: "Hello" }],
  };
  if (systemParts.length > 0) payload.system = systemParts.join("\n\n");
  return payload;
}

async function invokeAnthropicNative(
  params: InvokeParams,
  cfg: ResolvedLlmConfig & { baseUrl: string; model: string }
): Promise<InvokeResult> {
  const base = validateLlmBaseUrl(cfg.baseUrl)!;
  const url = base.endsWith("/v1/messages")
    ? base
    : base.endsWith("/v1")
      ? `${base}/messages`
      : `${base}/v1/messages`;
  const model = params.model || cfg.model;
  const payload = buildAnthropicPayload(params, model);

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01",
          ...(cfg.apiKey ? { "x-api-key": cfg.apiKey } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          id?: string;
          model?: string;
          stop_reason?: string;
          content?: Array<{ type: string; text?: string }>;
          usage?: { input_tokens?: number; output_tokens?: number };
        };
        const text = (data.content ?? [])
          .filter((b) => b.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("\n");
        const promptTokens = data.usage?.input_tokens ?? 0;
        const completionTokens = data.usage?.output_tokens ?? 0;
        return {
          id: data.id ?? "anthropic-msg",
          created: Math.floor(Date.now() / 1000),
          model: data.model ?? model,
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: text },
              finish_reason: data.stop_reason ?? "stop",
            },
          ],
          usage: {
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: promptTokens + completionTokens,
          },
        };
      }
      const errText = await res.text().catch(() => res.statusText);
      lastError = new Error(formatHttpDiagnostic(cfg.provider ?? "anthropic", res.status, errText));
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      lastError = err;
    }
    if (attempt < 2) await sleep(800 * 2 ** attempt);
  }
  throw lastError instanceof Error ? lastError : new Error("Anthropic 调用失败");
}

async function invokeOpenAICompatible(
  params: InvokeParams,
  cfg: ResolvedLlmConfig & { baseUrl: string; model: string }
): Promise<InvokeResult> {
  const base = validateLlmBaseUrl(cfg.baseUrl)!;
  const url = `${base}/chat/completions`;
  const model = params.model || cfg.model;

  // Build ordered response_format fallback ladder depending on provider capability.
  const formatCandidates: Array<InvokeParams["response_format"] | undefined> = [];
  if (params.response_format) {
    if (params.response_format.type === "json_schema") {
      if (cfg.supportsJsonSchema) formatCandidates.push(params.response_format);
      if (cfg.supportsJsonObject) formatCandidates.push({ type: "json_object" });
      formatCandidates.push(undefined);
    } else if (params.response_format.type === "json_object") {
      if (cfg.supportsJsonObject) formatCandidates.push({ type: "json_object" });
      formatCandidates.push(undefined);
    } else {
      formatCandidates.push(params.response_format);
    }
  } else {
    formatCandidates.push(undefined);
  }

  let lastError: unknown;
  for (let fmtIdx = 0; fmtIdx < formatCandidates.length; fmtIdx++) {
    const fmt = formatCandidates[fmtIdx];
    const payload: Record<string, unknown> = {
      model,
      messages: params.messages,
    };
    const maxTokens = params.max_tokens ?? params.maxTokens;
    if (maxTokens) payload.max_tokens = maxTokens;
    if (fmt) payload.response_format = fmt;

    let shouldDowngradeFormat = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}),
            ...(cfg.provider === "openrouter"
              ? { "X-Title": "CompChem Analyzer" }
              : {}),
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(180_000),
        });
        if (res.ok) return (await res.json()) as InvokeResult;
        const text = await res.text().catch(() => res.statusText);
        if (fmtIdx < formatCandidates.length - 1 && isSchemaUnsupportedError(res.status, text)) {
          shouldDowngradeFormat = true;
          break;
        }
        lastError = new Error(formatHttpDiagnostic(cfg.provider ?? "custom", res.status, text));
        if (res.status < 500 && res.status !== 429) break;
      } catch (err) {
        if (err instanceof TypeError || (err instanceof Error && /ECONNREFUSED|fetch failed/i.test(err.message))) {
          lastError = new Error(
            `无法连接模型服务 ${url}。若使用本地 Ollama，请确认已运行 ollama serve。原始错误：${err instanceof Error ? err.message : String(err)}`
          );
        } else {
          lastError = err;
        }
      }
      if (attempt < 2) await sleep(800 * 2 ** attempt);
    }
    if (!shouldDowngradeFormat) break;
  }
  throw lastError instanceof Error ? lastError : new Error("LLM 调用失败");
}

/**
 * Unified entrypoint for all LLM calls. Tracks usage when `tracker` is provided.
 */
export async function invokeWithConfig(
  params: InvokeParams,
  cfg?: LlmConfig,
  tracker?: UsageTracker
): Promise<InvokeResult> {
  const resolved = resolveLlmConfig(cfg);
  let result: InvokeResult;
  if (resolved.configured && resolved.baseUrl && resolved.model) {
    if (resolved.protocol === "anthropic") {
      result = await invokeAnthropicNative(params, resolved as ResolvedLlmConfig & { baseUrl: string; model: string });
    } else {
      result = await invokeOpenAICompatible(
        { ...params, model: params.model || resolved.model },
        resolved as ResolvedLlmConfig & { baseUrl: string; model: string }
      );
    }
  } else if (ENV.forgeApiKey) {
    result = await invokeLLM(params);
  } else {
    throw new Error(
      "未配置 LLM：请在首页「模型设置」中填写 DeepSeek / OpenAI / Claude / Gemini 等 API Key（或切换到本地 Ollama），" +
        "也可以点击「示例论文」免 Key 体验完整 v2.0 解析效果。"
    );
  }
  recordUsage(tracker, result);
  return result;
}

/** Convenience wrapper that requests JSON and safely extracts + parses it across all providers. */
export async function invokeJsonWithConfig<T>(
  params: InvokeParams,
  cfg?: LlmConfig,
  tracker?: UsageTracker
): Promise<T> {
  const res = await invokeWithConfig(params, cfg, tracker);
  const text = getMessageText(res);
  if (!text) throw new Error("模型未返回任何内容");
  return extractJsonFromText<T>(text);
}

/** Live connectivity check for the UI "测试连接" button. */
export async function testLlmConnection(cfg?: LlmConfig): Promise<{
  ok: boolean;
  provider: string;
  model: string;
  latencyMs: number;
  reply?: string;
  error?: string;
}> {
  const resolved = resolveLlmConfig(cfg);
  const provider = resolved.provider ?? (ENV.forgeApiKey ? "builtin" : "unconfigured");
  const model = resolved.model ?? (ENV.forgeApiKey ? "builtin" : "unknown");
  const t0 = Date.now();
  try {
    const res = await invokeWithConfig(
      {
        model: resolveModel(cfg, "fast"),
        max_tokens: 32,
        messages: [
          { role: "system", content: "Reply with the single word OK." },
          { role: "user", content: "ping" },
        ],
      },
      cfg
    );
    return {
      ok: true,
      provider,
      model: res.model || resolveModel(cfg, "fast"),
      latencyMs: Date.now() - t0,
      reply: extractTextContent(res).slice(0, 60),
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      model,
      latencyMs: Date.now() - t0,
      error: err instanceof Error ? err.message : "连接测试失败",
    };
  }
}

export function fastModelFor(cfg?: LlmConfig, fallback?: string): string | undefined {
  const preset = cfg?.provider ? LLM_PRESETS[cfg.provider] : undefined;
  return cfg?.fastModel || preset?.fastModel || fallback;
}

export function resolveModel(
  cfg: LlmConfig | undefined,
  tier: "fast" | "deep",
  builtinFast = "gpt-5-mini",
  builtinDeep = "claude-sonnet-4-6"
): string {
  if (tier === "fast" && cfg?.fastModel) return cfg.fastModel;
  if (cfg?.model) return tier === "fast" ? cfg.fastModel || cfg.model : cfg.model;
  const preset = cfg?.provider ? LLM_PRESETS[cfg.provider] : undefined;
  if (preset) return tier === "fast" ? preset.fastModel || preset.defaultModel : preset.defaultModel;
  if (ENV.llmModel) return ENV.llmModel;
  return tier === "fast" ? builtinFast : builtinDeep;
}

export function resolveContextBudget(cfg?: LlmConfig): number {
  if (cfg?.contextBudget && Number.isFinite(cfg.contextBudget)) {
    return Math.max(8_000, Math.min(140_000, Math.round(cfg.contextBudget)));
  }
  const preset = cfg?.provider ? LLM_PRESETS[cfg.provider] : undefined;
  if (preset?.id === "ollama") return 14_000;
  return 24_000;
}
