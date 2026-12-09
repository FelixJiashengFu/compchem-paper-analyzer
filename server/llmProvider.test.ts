import { describe, expect, it } from "vitest";
import {
  parseLlmConfigFromHeaders,
  resolveLlmConfig,
  resolveModel,
} from "./llmProvider";
import { parseArxivId } from "./uploadRoute";

describe("parseLlmConfigFromHeaders", () => {
  it("读取新头 x-llm-*", () => {
    const cfg = parseLlmConfigFromHeaders({
      "x-llm-api-key": "sk-deep",
      "x-llm-base-url": "https://api.deepseek.com/v1",
      "x-llm-model": "deepseek-chat",
      "x-llm-provider": "deepseek",
    });
    expect(cfg).toEqual({
      apiKey: "sk-deep",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      provider: "deepseek",
    });
  });

  it("兼容旧头 x-openai-api-key", () => {
    const cfg = parseLlmConfigFromHeaders({ "x-openai-api-key": "sk-old" });
    expect(cfg.apiKey).toBe("sk-old");
  });
});

describe("resolveLlmConfig / resolveModel", () => {
  it("DeepSeek 预设自动补齐 baseUrl 与模型", () => {
    const r = resolveLlmConfig({ provider: "deepseek", apiKey: "k" });
    expect(r.configured).toBe(true);
    expect(r.baseUrl).toBe("https://api.deepseek.com/v1");
    expect(r.model).toBe("deepseek-chat");
  });

  it("无 Key 时 DeepSeek 不算已配置（需 Key）", () => {
    expect(resolveLlmConfig({ provider: "deepseek" }).configured).toBe(false);
  });

  it("Ollama 免 Key 也算已配置", () => {
    expect(resolveLlmConfig({ provider: "ollama" }).configured).toBe(true);
  });

  it("用户显式 model 优先于预设 fast 模型", () => {
    expect(resolveModel({ provider: "openai", model: "my-model" }, "fast")).toBe("my-model");
    expect(resolveModel({ provider: "openai" }, "fast")).toBe("gpt-4o-mini");
    expect(resolveModel({ provider: "openai" }, "deep")).toBe("gpt-4o");
  });
});

describe("parseArxivId", () => {
  it("识别纯 ID、版本号与完整链接", () => {
    expect(parseArxivId("2401.12345")).toBe("2401.12345");
    expect(parseArxivId("2401.12345v2")).toBe("2401.12345");
    expect(parseArxivId("https://arxiv.org/abs/2305.00001")).toBe("2305.00001");
    expect(parseArxivId("arXiv:2401.12345")).toBe("2401.12345");
  });

  it("无法识别时返回 null", () => {
    expect(parseArxivId("not-a-paper")).toBeNull();
  });
});
