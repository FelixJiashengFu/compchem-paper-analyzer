import fs from "node:fs";
import path from "node:path";
import type { Analysis, Paper, User } from "../drizzle/schema";

/**
 * 本地模式存储（LOCAL_MODE=1 或无数据库开发环境启用）。
 *
 * v2.0 升级：支持原子 JSON 文件持久化（默认 `.local-data/store.json`），
 * 重启服务不再丢失论文、参数矩阵、审计结果与追问记录！
 * 单元测试（VITEST=true）或 LOCAL_PERSIST=0 时自动切换为纯内存隔离模式。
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

interface PersistedShape {
  version: 2;
  nextPaperId: number;
  nextAnalysisId: number;
  papers: Array<Omit<Paper, "createdAt" | "updatedAt"> & { createdAt: string; updatedAt: string }>;
  analyses: Array<Omit<Analysis, "createdAt" | "updatedAt"> & { createdAt: string; updatedAt: string }>;
}

const papers = new Map<number, Paper>();
const analyses = new Map<number, Analysis>();
let nextPaperId = 1;
let nextAnalysisId = 1;
let loadedFromDisk = false;
let customStorePath: string | null = null;

export function isLocalPersistenceEnabled(): boolean {
  if (customStorePath) return true;
  if (process.env.LOCAL_PERSIST === "0" || process.env.LOCAL_PERSIST === "false") return false;
  if (process.env.VITEST) return false;
  return true;
}

function getStorePath(): string {
  if (customStorePath) return customStorePath;
  const dir = process.env.LOCAL_DATA_DIR || path.resolve(process.cwd(), ".local-data");
  return path.join(dir, "store.json");
}

function loadFromDiskIfNeeded(): void {
  if (loadedFromDisk || !isLocalPersistenceEnabled()) return;
  loadedFromDisk = true;
  const filePath = getStorePath();
  if (!fs.existsSync(filePath)) return;
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const data = JSON.parse(raw) as PersistedShape;
    if (!data || !Array.isArray(data.papers) || !Array.isArray(data.analyses)) return;
    papers.clear();
    analyses.clear();
    for (const p of data.papers) {
      papers.set(p.id, { ...p, createdAt: new Date(p.createdAt), updatedAt: new Date(p.updatedAt) });
    }
    for (const a of data.analyses) {
      analyses.set(a.id, { ...a, createdAt: new Date(a.createdAt), updatedAt: new Date(a.updatedAt) });
    }
    nextPaperId = Math.max(data.nextPaperId || 1, ...Array.from(papers.keys()).map((k) => k + 1), 1);
    nextAnalysisId = Math.max(data.nextAnalysisId || 1, ...Array.from(analyses.keys()).map((k) => k + 1), 1);
  } catch (err) {
    console.warn("[LocalStore] 无法读取本地持久化文件，将从空库启动:", err);
  }
}

function flushToDisk(): void {
  if (!isLocalPersistenceEnabled()) return;
  try {
    const filePath = getStorePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const payload: PersistedShape = {
      version: 2,
      nextPaperId,
      nextAnalysisId,
      papers: Array.from(papers.values()).map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      analyses: Array.from(analyses.values()).map((a) => ({
        ...a,
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      })),
    };
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), "utf8");
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.warn("[LocalStore] 持久化写入失败:", err);
  }
}

/** 仅供测试隔离使用。 */
export function __resetLocalStoreForTests(storeFilePath?: string | null): void {
  papers.clear();
  analyses.clear();
  nextPaperId = 1;
  nextAnalysisId = 1;
  customStorePath = storeFilePath ?? null;
  loadedFromDisk = false;
}

export function __reloadLocalStoreFromDiskForTests(): void {
  loadedFromDisk = false;
  papers.clear();
  analyses.clear();
  loadFromDiskIfNeeded();
}

export function localGetUserByOpenId(openId: string): User | undefined {
  return openId === LOCAL_USER.openId ? LOCAL_USER : undefined;
}

type PaperInsert = Omit<Paper, "id" | "createdAt" | "updatedAt"> &
  Partial<Pick<Paper, "createdAt" | "updatedAt">>;

export function localCreatePaper(paper: PaperInsert): number {
  loadFromDiskIfNeeded();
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
  flushToDisk();
  return id;
}

export function localGetPaperById(id: number): Paper | undefined {
  loadFromDiskIfNeeded();
  return papers.get(id);
}

export function localGetPapersByUserId(userId: number): Paper[] {
  loadFromDiskIfNeeded();
  return Array.from(papers.values())
    .filter((p) => p.userId === userId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function localUpdatePaper(id: number, data: Partial<Omit<Paper, "id" | "createdAt">>): void {
  loadFromDiskIfNeeded();
  const existing = papers.get(id);
  if (!existing) throw new Error(`Paper ${id} not found`);
  papers.set(id, { ...existing, ...data, updatedAt: new Date() });
  flushToDisk();
}

export function localDeletePaper(id: number): void {
  loadFromDiskIfNeeded();
  papers.delete(id);
  for (const [aid, a] of Array.from(analyses.entries())) {
    if (a.paperId === id) analyses.delete(aid);
  }
  flushToDisk();
}

type AnalysisInsert = Omit<Analysis, "id" | "createdAt" | "updatedAt"> &
  Partial<Pick<Analysis, "createdAt" | "updatedAt">>;

export function localCreateAnalyses(list: AnalysisInsert[]): void {
  loadFromDiskIfNeeded();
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
  flushToDisk();
}

export function localGetAnalysesByPaperId(paperId: number): Analysis[] {
  loadFromDiskIfNeeded();
  return Array.from(analyses.values())
    .filter((a) => a.paperId === paperId)
    .sort((a, b) => a.orderIndex - b.orderIndex);
}

export function localUpdateAnalysis(id: number, data: Partial<Omit<Analysis, "id" | "createdAt">>): void {
  loadFromDiskIfNeeded();
  const existing = analyses.get(id);
  if (!existing) throw new Error(`Analysis ${id} not found`);
  analyses.set(id, { ...existing, ...data, updatedAt: new Date() });
  flushToDisk();
}

export function localGetAnalysisById(id: number): Analysis | undefined {
  loadFromDiskIfNeeded();
  return analyses.get(id);
}

export function localUpsertAnalysisByDirection(
  paperId: number,
  direction: string,
  data: {
    directionCn?: string | null;
    summary?: string | null;
    content?: string | null;
    status: Analysis["status"];
    orderIndex: number;
  }
): number {
  loadFromDiskIfNeeded();
  const existing = Array.from(analyses.values()).find(
    (a) => a.paperId === paperId && a.direction === direction
  );
  if (existing) {
    analyses.set(existing.id, {
      ...existing,
      directionCn: data.directionCn ?? existing.directionCn,
      summary: data.summary ?? existing.summary,
      content: data.content ?? existing.content,
      status: data.status,
      orderIndex: data.orderIndex,
      updatedAt: new Date(),
    });
    flushToDisk();
    return existing.id;
  }
  const id = nextAnalysisId++;
  const now = new Date();
  analyses.set(id, {
    id,
    paperId,
    direction,
    directionCn: data.directionCn ?? null,
    summary: data.summary ?? null,
    content: data.content ?? null,
    status: data.status,
    orderIndex: data.orderIndex,
    createdAt: now,
    updatedAt: now,
  });
  flushToDisk();
  return id;
}
