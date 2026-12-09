import type { Analysis, Paper, User } from "../drizzle/schema";

/**
 * 本地模式内存存储（LOCAL_MODE=1 时启用）。
 *
 * 目的：让任何人克隆仓库后无需 MySQL / S3 / Manus OAuth，仅填一个
 * LLM API Key 即可本地跑通完整链路：上传 → 提取 → 方向识别 → 深挖 → 导出。
 * 数据仅存进程内存，重启清空——定位是开发/演示，不是生产持久化。
 * 生产部署仍走 MySQL（见 db.ts 中非 local 分支）。
 */

export const LOCAL_USER: User = {
  id: 1,
  openId: "local-user",
  name: "Local User",
  email: null,
  loginMethod: "local",
  role: "user",
  createdAt: new Date(),
  updatedAt: new Date(),
  lastSignedIn: new Date(),
};

const papers = new Map<number, Paper>();
const analyses = new Map<number, Analysis>();
let nextPaperId = 1;
let nextAnalysisId = 1;

/** 仅供测试隔离使用。 */
export function __resetLocalStoreForTests(): void {
  papers.clear();
  analyses.clear();
  nextPaperId = 1;
  nextAnalysisId = 1;
}

export function localGetUserByOpenId(openId: string): User | undefined {
  return openId === LOCAL_USER.openId ? LOCAL_USER : undefined;
}

type PaperInsert = Omit<Paper, "id" | "createdAt" | "updatedAt"> &
  Partial<Pick<Paper, "createdAt" | "updatedAt">>;

export function localCreatePaper(paper: PaperInsert): number {
  const id = nextPaperId++;
  const now = new Date();
  papers.set(id, {
    ...paper,
    title: paper.title ?? null,
    abstract: paper.abstract ?? null,
    keywords: paper.keywords ?? null,
    directions: paper.directions ?? null,
    fileSize: paper.fileSize ?? null,
    extractedText: paper.extractedText ?? null,
    errorMessage: paper.errorMessage ?? null,
    id,
    createdAt: paper.createdAt ?? now,
    updatedAt: paper.updatedAt ?? now,
  });
  return id;
}

export function localGetPaperById(id: number): Paper | undefined {
  return papers.get(id);
}

export function localGetPapersByUserId(userId: number): Paper[] {
  return Array.from(papers.values())
    .filter((p) => p.userId === userId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function localUpdatePaper(id: number, data: Partial<Omit<Paper, "id" | "createdAt">>): void {
  const existing = papers.get(id);
  if (!existing) throw new Error(`Paper ${id} not found`);
  papers.set(id, { ...existing, ...data, updatedAt: new Date() });
}

export function localDeletePaper(id: number): void {
  papers.delete(id);
  for (const [aid, a] of Array.from(analyses.entries())) {
    if (a.paperId === id) analyses.delete(aid);
  }
}

type AnalysisInsert = Omit<Analysis, "id" | "createdAt" | "updatedAt"> &
  Partial<Pick<Analysis, "createdAt" | "updatedAt">>;

export function localCreateAnalyses(list: AnalysisInsert[]): void {
  for (const item of list) {
    const id = nextAnalysisId++;
    const now = new Date();
    analyses.set(id, {
      ...item,
      directionCn: item.directionCn ?? null,
      summary: item.summary ?? null,
      content: item.content ?? null,
      id,
      createdAt: item.createdAt ?? now,
      updatedAt: item.updatedAt ?? now,
    });
  }
}

export function localGetAnalysesByPaperId(paperId: number): Analysis[] {
  return Array.from(analyses.values())
    .filter((a) => a.paperId === paperId)
    .sort((a, b) => a.orderIndex - b.orderIndex);
}

export function localUpdateAnalysis(id: number, data: Partial<Omit<Analysis, "id" | "createdAt">>): void {
  const existing = analyses.get(id);
  if (!existing) throw new Error(`Analysis ${id} not found`);
  analyses.set(id, { ...existing, ...data, updatedAt: new Date() });
}

export function localGetAnalysisById(id: number): Analysis | undefined {
  return analyses.get(id);
}
