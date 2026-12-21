/**
 * Single source of truth for LLM provider presets shared across client & server.
 */

export type LlmProtocol = "openai" | "anthropic";

export interface LlmPresetDef {
  id: string;
  label: string;
  labelCn: string;
  protocol: LlmProtocol;
  baseUrl: string;
  defaultModel: string;
  fastModel: string;
  needsKey: boolean;
  supportsJsonSchema: boolean;
  supportsJsonObject: boolean;
  hint: string;
  regionHint?: "cn" | "global" | "local";
}

export const LLM_PRESET_LIST: LlmPresetDef[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    labelCn: "深度求索 DeepSeek",
    protocol: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    fastModel: "deepseek-chat",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "国内直连 · 性价比高 · 支持 deepseek-chat / deepseek-reasoner",
    regionHint: "cn",
  },
  {
    id: "openai",
    label: "OpenAI",
    labelCn: "OpenAI",
    protocol: "openai",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o",
    fastModel: "gpt-4o-mini",
    needsKey: true,
    supportsJsonSchema: true,
    supportsJsonObject: true,
    hint: "platform.openai.com 申请，sk- 开头 · 支持严格 JSON Schema",
    regionHint: "global",
  },
  {
    id: "anthropic",
    label: "Claude",
    labelCn: "Anthropic Claude",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com",
    defaultModel: "claude-sonnet-4-5",
    fastModel: "claude-haiku-4-5",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: false,
    hint: "原生 Messages API（sk-ant- 开头），科研长文分析强项",
    regionHint: "global",
  },
  {
    id: "gemini",
    label: "Gemini",
    labelCn: "Google Gemini",
    protocol: "openai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-pro",
    fastModel: "gemini-2.5-flash",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "Google AI Studio Key（OpenAI 兼容端点），超长上下文适合整篇论文+SI",
    regionHint: "global",
  },
  {
    id: "qwen",
    label: "Qwen",
    labelCn: "通义千问 Qwen",
    protocol: "openai",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    fastModel: "qwen-turbo",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "阿里云百炼 DashScope API Key（可选 qwen-max / qwen-plus / qwen-long）",
    regionHint: "cn",
  },
  {
    id: "glm",
    label: "GLM",
    labelCn: "智谱 GLM",
    protocol: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4-plus",
    fastModel: "glm-4-flash",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "open.bigmodel.cn 申请，glm-4-flash 免费速度快",
    regionHint: "cn",
  },
  {
    id: "kimi",
    label: "Kimi",
    labelCn: "月之暗面 Kimi",
    protocol: "openai",
    baseUrl: "https://api.moonshot.cn/v1",
    defaultModel: "moonshot-v1-32k",
    fastModel: "moonshot-v1-8k",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "platform.moonshot.cn 申请，长文本理解能力出色",
    regionHint: "cn",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    labelCn: "OpenRouter 聚合",
    protocol: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "anthropic/claude-sonnet-4.5",
    fastModel: "google/gemini-2.5-flash",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "一把 Key 调度 Claude / GPT / Gemini / DeepSeek / Llama",
    regionHint: "global",
  },
  {
    id: "siliconflow",
    label: "SiliconFlow",
    labelCn: "硅基流动",
    protocol: "openai",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "deepseek-ai/DeepSeek-V3",
    fastModel: "Qwen/Qwen2.5-7B-Instruct",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "国内高速托管 DeepSeek-V3/R1、Qwen2.5/3 等开源强模型",
    regionHint: "cn",
  },
  {
    id: "ollama",
    label: "Ollama",
    labelCn: "本地 Ollama（免 Key）",
    protocol: "openai",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5:14b",
    fastModel: "qwen2.5:7b",
    needsKey: false,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "先在本机运行 ollama serve，Key 留空即可；可改 LM Studio 端口",
    regionHint: "local",
  },
  {
    id: "custom",
    label: "Custom",
    labelCn: "自定义（OpenAI 兼容）",
    protocol: "openai",
    baseUrl: "",
    defaultModel: "",
    fastModel: "",
    needsKey: true,
    supportsJsonSchema: false,
    supportsJsonObject: true,
    hint: "任意 OpenAI 兼容端点：vLLM、LM Studio、OneAPI、Groq 等",
    regionHint: "global",
  },
];

export const LLM_PRESETS: Record<string, LlmPresetDef> = Object.fromEntries(
  LLM_PRESET_LIST.map((p) => [p.id, p])
);

export const CONTEXT_BUDGET_OPTIONS = [
  { value: 12000, label: "12k 字符（省 Token / 本地小模型）" },
  { value: 24000, label: "24k 字符（推荐 · 平衡全篇与速度）" },
  { value: 48000, label: "48k 字符（长论文 + SI 精读）" },
  { value: 96000, label: "96k 字符（超大上下文云端模型）" },
] as const;

export const DEFAULT_CONTEXT_BUDGET = 24000;

export function getPresetById(id?: string): LlmPresetDef {
  return (id && LLM_PRESETS[id]) || LLM_PRESETS.deepseek;
}
