import { eq, desc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { InsertUser, users, papers, analyses, Paper, Analysis, InsertPaper, InsertAnalysis } from "../drizzle/schema";
import { ENV } from './_core/env';
import {
  LOCAL_USER,
  localCreateAnalyses,
  localCreatePaper,
  localDeletePaper,
  localGetAnalysesByPaperId,
  localGetAnalysisById,
  localGetPaperById,
  localGetPapersByUserId,
  localGetUserByOpenId,
  localUpdateAnalysis,
  localUpdatePaper,
  localUpsertAnalysisByDirection,
} from "./localStore";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ==================== User Queries ====================

export async function upsertUser(user: InsertUser): Promise<void> {
  if (ENV.isLocalMode) return; // 本地模式：固定本地用户，无需 upsert
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  if (ENV.isLocalMode) return localGetUserByOpenId(openId) ?? LOCAL_USER;
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ==================== Paper Queries ====================

export async function createPaper(paper: InsertPaper): Promise<number> {
  if (ENV.isLocalMode) return localCreatePaper(paper as unknown as Parameters<typeof localCreatePaper>[0]);
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.insert(papers).values(paper);
  return (result as any)[0].insertId;
}

export async function getPaperById(id: number): Promise<Paper | undefined> {
  if (ENV.isLocalMode) return localGetPaperById(id);
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(papers).where(eq(papers.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getPapersByUserId(userId: number): Promise<Paper[]> {
  if (ENV.isLocalMode) return localGetPapersByUserId(userId);
  const db = await getDb();
  if (!db) return [];

  return await db.select().from(papers).where(eq(papers.userId, userId)).orderBy(desc(papers.createdAt));
}

export async function updatePaper(id: number, data: Partial<Omit<Paper, "id" | "createdAt">>): Promise<void> {
  if (ENV.isLocalMode) return localUpdatePaper(id, data);
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(papers).set(data).where(eq(papers.id, id));
}

// ==================== Analysis Queries ====================

export async function deletePaper(id: number): Promise<void> {
  if (ENV.isLocalMode) return localDeletePaper(id);
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(analyses).where(eq(analyses.paperId, id));
  await db.delete(papers).where(eq(papers.id, id));
}

export async function createAnalysis(analysis: InsertAnalysis): Promise<number> {
  if (ENV.isLocalMode) {
    localCreateAnalyses([analysis as unknown as Parameters<typeof localCreateAnalyses>[0][number]]);
    return localGetAnalysesByPaperId(analysis.paperId).at(-1)?.id ?? 0;
  }
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.insert(analyses).values(analysis);
  return (result as any)[0].insertId;
}

export async function getAnalysisById(id: number): Promise<Analysis | undefined> {
  if (ENV.isLocalMode) return localGetAnalysisById(id);
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(analyses).where(eq(analyses.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getAnalysesByPaperId(paperId: number): Promise<Analysis[]> {
  if (ENV.isLocalMode) return localGetAnalysesByPaperId(paperId);
  const db = await getDb();
  if (!db) return [];

  return await db.select().from(analyses).where(eq(analyses.paperId, paperId)).orderBy(analyses.orderIndex);
}

export async function updateAnalysis(id: number, data: Partial<Omit<Analysis, "id" | "createdAt">>): Promise<void> {
  if (ENV.isLocalMode) return localUpdateAnalysis(id, data);
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(analyses).set(data).where(eq(analyses.id, id));
}

export async function createMultipleAnalyses(analysesList: InsertAnalysis[]): Promise<void> {
  if (ENV.isLocalMode) return localCreateAnalyses(analysesList as unknown as Parameters<typeof localCreateAnalyses>[0]);
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  if (analysesList.length === 0) return;
  await db.insert(analyses).values(analysesList);
}

export async function upsertAnalysisByDirection(
  paperId: number,
  direction: string,
  data: {
    directionCn?: string | null;
    summary?: string | null;
    content?: string | null;
    status: Analysis["status"];
    orderIndex: number;
  }
): Promise<number> {
  if (ENV.isLocalMode) {
    return localUpsertAnalysisByDirection(paperId, direction, data);
  }
  const existing = (await getAnalysesByPaperId(paperId)).find((a) => a.direction === direction);
  if (existing) {
    await updateAnalysis(existing.id, {
      directionCn: data.directionCn ?? existing.directionCn,
      summary: data.summary ?? existing.summary,
      content: data.content ?? existing.content,
      status: data.status,
      orderIndex: data.orderIndex,
    });
    return existing.id;
  }
  return await createAnalysis({
    paperId,
    direction,
    directionCn: data.directionCn ?? null,
    summary: data.summary ?? null,
    content: data.content ?? null,
    status: data.status,
    orderIndex: data.orderIndex,
  });
}
