import { describe, expect, it } from "vitest";
import {
  buildAnthropicPayload,
  extractJsonFromText,
  parseLlmConfigFromHeaders,
  resolveLlmConfig,
  resolveModel,
  stripThinkingTags,
  validateLlmBaseUrl,
} from "./llmProvider";
import { parseArxivId } from "./uploadRoute";

describe("parseLlmConfigFromHeaders", () => {
  it("读取新头 x-llm-*（含 fastModel / contextBudget / protocol）", () => {
    const cfg = parseLlmConfigFromHeaders({
      "x-llm-api-key": "sk-deep",
      "x-llm-base-url": "https://api.deepseek.com/v1",
      "x-llm-model": "deepseek-reasoner",
      "x-llm-fast-model": "deepseek-chat",
      "x-llm-provider": "deepseek",
      "x-llm-protocol": "openai",
      "x-llm-context-budget": "48000",
    });
    expect(cfg).toEqual({
      apiKey: "sk-deep",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-reasoner",
      fastModel: "deepseek-chat",
      provider: "deepseek",
      protocol: "openai",
      contextBudget: 48000,
    });
  });

  it("兼容旧头 x-openai-api-key", () => {
    const cfg = parseLlmConfigFromHeaders({ "x-openai-api-key": "sk-old" });
    expect(cfg.apiKey).toBe("sk-old");
  });
});

describe("resolveLlmConfig / resolveModel", () => {
  it("DeepSeek 预设自动补齐 baseUrl、关闭 strict json_schema、开启 json_object", () => {
    const r = resolveLlmConfig({ provider: "deepseek", apiKey: "k" });
    expect(r.configured).toBe(true);
    expect(r.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(r.model).toBe("deepseek-chat");
    expect(r.supportsJsonSchema).toBe(false);
    expect(r.supportsJsonObject).toBe(true);
  });

  it("Anthropic 预设自动识别原生协议", () => {
    const r = resolveLlmConfig({ provider: "anthropic", apiKey: "sk-ant-123" });
    expect(r.configured).toBe(true);
    expect(r.protocol).toBe("anthropic");
    const payload = buildAnthropicPayload(
      {
        messages: [
          { role: "system", content: "You are a chemist." },
          { role: "user", content: "Analyze DFT." },
        ],
        max_tokens: 1024,
      },
      "claude-sonnet-4-5"
    );
    expect(payload.system).toBe("You are a chemist.");
    expect(payload.messages).toEqual([{ role: "user", content: "Analyze DFT." }]);
  });

  it("无 Key 时 DeepSeek 不算已配置；Ollama 免 Key 也算已配置", () => {
    expect(resolveLlmConfig({ provider: "deepseek" }).configured).toBe(false);
    expect(resolveLlmConfig({ provider: "ollama" }).configured).toBe(true);
  });

  it("用户显式 fastModel / model 优先于预设", () => {
    expect(resolveModel({ provider: "openai", model: "my-model", fastModel: "my-fast" }, "fast")).toBe("my-fast");
    expect(resolveModel({ provider: "openai", model: "my-model" }, "deep")).toBe("my-model");
    expect(resolveModel({ provider: "openai" }, "fast")).toBe("gpt-4o-mini");
    expect(resolveModel({ provider: "openai" }, "deep")).toBe("gpt-4o");
  });
});

describe("extractJsonFromText / stripThinkingTags / validateLlmBaseUrl", () => {
  it("剥离推理模型 <think> 标签、Markdown 代码块与尾随逗号", () => {
    const messy = `<think>先分析一下这篇论文结构</think>\n\`\`\`json\n{"title": "UiO-66", "keywords": ["DFT",],}\n\`\`\``;
    const parsed = extractJsonFromText<{ title: string; keywords: string[] }>(messy);
    expect(parsed).toEqual({ title: "UiO-66", keywords: ["DFT"] });
    expect(stripThinkingTags("<think>abc</think>答案是 42")).toBe("答案是 42");
  });

  it("拒绝非 http/https 协议，允许本地 Ollama", () => {
    expect(validateLlmBaseUrl("http://localhost:11434/v1/")).toBe("http://localhost:11434/v1");
    expect(() => validateLlmBaseUrl("file:///etc/passwd")).toThrow();
  });
});

describe("parseArxivId", () => {
  it("识别纯 ID、版本号、abs/pdf/html 链接与旧版编号", () => {
    expect(parseArxivId("2401.12345")).toBe("2401.12345");
    expect(parseArxivId("2401.12345v2")).toBe("2401.12345");
    expect(parseArxivId("https://arxiv.org/abs/2305.00001")).toBe("2305.00001");
    expect(parseArxivId("https://arxiv.org/html/2405.12345v1")).toBe("2405.12345");
    expect(parseArxivId("arXiv:2401.12345")).toBe("2401.12345");
    expect(parseArxivId("cond-mat/0102034")).toBe("cond-mat/0102034");
  });

  it("无法识别时返回 null", () => {
    expect(parseArxivId("not-a-paper")).toBeNull();
  });
});
