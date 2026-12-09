import { ENV } from "./_core/env";
import { invokeLLM, type InvokeParams, type InvokeResult } from "./_core/llm";

/**
 * 多 Provider LLM 配置层。
 *
 * 原版只支持两种：用户填 OpenAI Key（硬编码 gpt-4o、api.openai.com），
 * 或 Manus 平台内置 Forge。现在统一走 OpenAI 兼容协议：
 * OpenAI / DeepSeek / 通义千问 / 智谱 / Ollama / 任意自定义 baseURL 均可。
 * 前端通过请求头传入：x-llm-api-key / x-llm-base-url / x-llm-model / x-llm-provider
 * （兼容旧头 x-openai-api-key）。服务端环境变量 LLM_* 作为兜底默认。
 */

export interface LlmConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  provider?: string;
}

export interface LlmPreset {
  id: string;
  label: string;
  labelCn: string;
  baseUrl: string;
  defaultModel: string;
  fastModel: string;
  needsKey: boolean;
  hint: string;
}

export const LLM_PRESETS: Record<string, LlmPreset> = {
  openai: {
    id: "openai",
    label: "OpenAI",
    labelCn: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o",
    fastModel: "gpt-4o-mini",
    needsKey: true,
    hint: "platform.openai.com 申请，sk- 开头",
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    labelCn: "深度求索 DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    fastModel: "deepseek-chat",
    needsKey: true,
    hint: "platform.deepseek.com 申请，国内直连、性价比高",
  },
  qwen: {
    id: "qwen",
    label: "Qwen (DashScope)",
    labelCn: "通义千问",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    fastModel: "qwen-turbo",
    needsKey: true,
    hint: "阿里云百炼申请 DashScope API Key",
  },
  ollama: {
    id: "ollama",
    label: "Ollama (local)",
    labelCn: "本地 Ollama",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.1",
    fastModel: "llama3.1",
    needsKey: false,
    hint: "先在本机运行 ollama serve，Key 可任意填写",
  },
  custom: {
    id: "custom",
    label: "Custom",
    labelCn: "自定义（OpenAI 兼容）",
    baseUrl: "",
    defaultModel: "",
    fastModel: "",
    needsKey: true,
    hint: "任意 OpenAI 兼容端点：如智谱、Kimi、本地 vLLM 等",
  },
};

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | undefined {
  const v = headers[name];
  if (typeof v === "string" && v.trim()) return v.trim();
  if (Array.isArray(v) && v[0]?.trim()) return v[0].trim();
  return undefined;
}

/** 从请求头解析用户选择的 LLM 配置（不含任何密钥默认值）。 */
export function parseLlmConfigFromHeaders(
  headers: Record<string, string | string[] | undefined>
): LlmConfig {
  return {
    apiKey:
      headerValue(headers, "x-llm-api-key") ??
      headerValue(headers, "x-openai-api-key"), // 旧版兼容
    baseUrl: headerValue(headers, "x-llm-base-url"),
    model: headerValue(headers, "x-llm-model"),
    provider: headerValue(headers, "x-llm-provider"),
  };
}

/**
 * 合并：显式配置 > Provider 预设默认 > 服务端环境变量 LLM_*。
 * 返回是否“已配置”（有 key 或明确给了 baseUrl+model），未配置时走平台内置。
 */
export function resolveLlmConfig(cfg?: LlmConfig): LlmConfig & { configured: boolean } {
  const preset = cfg?.provider ? LLM_PRESETS[cfg.provider] : undefined;
  const baseUrl = cfg?.baseUrl || preset?.baseUrl || ENV.llmBaseUrl || undefined;
  const apiKey = cfg?.apiKey || ENV.llmApiKey || undefined;
  const model =
    cfg?.model ||
    preset?.defaultModel ||
    ENV.llmModel ||
    undefined;
  const needsKey = preset ? preset.needsKey : true;
  const configured = Boolean(baseUrl && model && (!needsKey || apiKey));
  return { apiKey, baseUrl: baseUrl ? baseUrl.replace(/\/+$/, "") : undefined, model, provider: cfg?.provider, configured };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 带退避重试的 OpenAI 兼容调用。失败信息带上端点与状态码，方便定位 Key/模型问题。 */
async function invokeOpenAICompatible(
  params: InvokeParams,
  cfg: Required<Pick<LlmConfig, "baseUrl" | "model">> & LlmConfig
): Promise<InvokeResult> {
  const url = `${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const payload: Record<string, unknown> = {
    // 调用方按任务档位（fast/deep）解析好的模型优先，其次预设/用户配置
    model: params.model || cfg.model,
    messages: params.messages,
  };
  const maxTokens = params.max_tokens ?? params.maxTokens;
  if (maxTokens) payload.max_tokens = maxTokens;
  if (params.response_format) payload.response_format = params.response_format;
  // thinking/reasoning 仅平台内置（Claude 兼容层）支持，OpenAI 兼容端不发送。

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) return (await res.json()) as InvokeResult;
      const text = await res.text().catch(() => res.statusText);
      lastError = new Error(
        `LLM 调用失败（${cfg.provider ?? "custom"} @ ${url}，模型 ${payload.model}）：HTTP ${res.status} ${text.slice(0, 400)}`
      );
      if (res.status < 500 && res.status !== 429) break; // 4xx 不重试
    } catch (err) {
      lastError = err;
    }
    if (attempt < 2) await sleep(800 * 2 ** attempt);
  }
  throw lastError instanceof Error ? lastError : new Error("LLM 调用失败");
}

/**
 * 统一入口：用户配置了 Provider → OpenAI 兼容端点；否则 → 平台内置 Forge。
 * 两者都不可用时给出可操作的中文错误，而不是裸抛英文 assert。
 */
export async function invokeWithConfig(
  params: InvokeParams,
  cfg?: LlmConfig
): Promise<InvokeResult> {
  const resolved = resolveLlmConfig(cfg);
  if (resolved.configured) {
    return invokeOpenAICompatible(
      { ...params, model: params.model || resolved.model },
      resolved as Required<Pick<LlmConfig, "baseUrl" | "model">> & LlmConfig
    );
  }
  if (ENV.forgeApiKey) {
    return invokeLLM(params);
  }
  throw new Error(
    "未配置 LLM：请在首页设置中填写 DeepSeek / OpenAI 等 API Key（或切换到本地 Ollama），" +
      "也可以点击「示例论文」免 Key 体验完整解析效果。"
  );
}

/** 方向识别等轻量任务优先用 fast 模型（若预设提供）。 */
export function fastModelFor(cfg?: LlmConfig, fallback?: string): string | undefined {
  const preset = cfg?.provider ? LLM_PRESETS[cfg.provider] : undefined;
  return preset?.fastModel || fallback;
}

/**
 * 按任务档位选模型：
 * 用户显式填的 model > 对应 Provider 预设的 fast/deep 模型 > 平台内置默认名。
 * 导出供 paperAnalysis 与测试使用。
 */
export function resolveModel(
  cfg: LlmConfig | undefined,
  tier: "fast" | "deep",
  builtinFast = "gpt-5-mini",
  builtinDeep = "claude-sonnet-4-6"
): string {
  if (cfg?.model) return cfg.model;
  const preset = cfg?.provider ? LLM_PRESETS[cfg.provider] : undefined;
  if (preset) return tier === "fast" ? preset.fastModel || preset.defaultModel : preset.defaultModel;
  if (ENV.llmModel) return ENV.llmModel;
  return tier === "fast" ? builtinFast : builtinDeep;
}
