export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  /**
   * 本地模式：`LOCAL_MODE=1 pnpm dev` 时启用。
   * 内存存储 + 本地用户 + 本地文件存储，无需 MySQL/S3/Manus OAuth 即可跑通。
   * 未设置时自动在“无 DATABASE_URL 且无 Forge 配置”时降级为本地模式，
   * 避免克隆下来直接报一堆鉴权/连接错误。
   */
  isLocalMode:
    process.env.LOCAL_MODE === "1" ||
    process.env.LOCAL_MODE === "true" ||
    (!process.env.DATABASE_URL &&
      !process.env.BUILT_IN_FORGE_API_URL &&
      process.env.NODE_ENV !== "production"),
  /** 用户未在前端配置时，服务端默认 LLM（OpenAI 兼容）配置。 */
  llmBaseUrl: process.env.LLM_BASE_URL ?? "",
  llmApiKey: process.env.LLM_API_KEY ?? "",
  llmModel: process.env.LLM_MODEL ?? "",
};
