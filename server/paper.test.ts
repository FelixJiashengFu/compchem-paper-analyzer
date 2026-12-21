import { describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { DEMO_AUDIT, DEMO_META, DEMO_PARAMS } from "./demoPaper";

vi.mock("./db", () => ({
  getPaperById: vi.fn(),
  getPapersByUserId: vi.fn(),
  getAnalysesByPaperId: vi.fn(),
  getAnalysisById: vi.fn(),
  deletePaper: vi.fn(),
  createPaper: vi.fn(),
  createMultipleAnalyses: vi.fn(),
  updatePaper: vi.fn(),
  updateAnalysis: vi.fn(),
  upsertAnalysisByDirection: vi.fn(),
  getDb: vi.fn(),
  upsertUser: vi.fn(),
  getUserByOpenId: vi.fn(),
  createAnalysis: vi.fn(),
}));

import { getPaperById, getPapersByUserId, getAnalysesByPaperId } from "./db";

const mockPaper = {
  id: 1,
  userId: 1,
  title: "DFT Study of Molecular Interactions",
  abstract: "We present a density functional theory study...",
  keywords: JSON.stringify(["DFT", "molecular dynamics", "quantum chemistry"]),
  directions: JSON.stringify(["DFT", "Molecular Dynamics"]),
  fileKey: "papers/1/test.pdf",
  fileUrl: "/manus-storage/papers/1/test.pdf",
  fileName: "test-paper.pdf",
  fileSize: 1024000,
  extractedText: "Full paper text here...",
  status: "completed" as const,
  errorMessage: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockAnalyses = [
  {
    id: 10,
    paperId: 1,
    direction: "__meta__",
    directionCn: "元信息",
    summary: "meta",
    content: JSON.stringify(DEMO_META),
    status: "completed" as const,
    orderIndex: -100,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 11,
    paperId: 1,
    direction: "__params__",
    directionCn: "计算参数矩阵",
    summary: "params",
    content: JSON.stringify(DEMO_PARAMS),
    status: "completed" as const,
    orderIndex: -99,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 12,
    paperId: 1,
    direction: "__audit__",
    directionCn: "规范审计",
    summary: "audit",
    content: JSON.stringify(DEMO_AUDIT),
    status: "completed" as const,
    orderIndex: -98,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 1,
    paperId: 1,
    direction: "DFT",
    directionCn: "密度泛函理论",
    summary: "The paper uses DFT for electronic structure calculations",
    content: "# DFT Analysis\n\nDetailed content here...",
    status: "completed" as const,
    orderIndex: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 2,
    paperId: 1,
    direction: "Molecular Dynamics",
    directionCn: "分子动力学",
    summary: "MD simulations were performed...",
    content: "# Molecular Dynamics\n\nDetailed content...",
    status: "completed" as const,
    orderIndex: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

function createAuthContext(userId: number = 1): TrpcContext {
  return {
    user: {
      id: userId,
      openId: "test-user",
      email: "test@example.com",
      name: "Test User",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

function createUnauthContext(): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as unknown as TrpcContext["res"],
  };
}

describe("paper.getById", () => {
  it("returns paper with parsed JSON fields for the owner", async () => {
    (getPaperById as any).mockResolvedValue(mockPaper);
    const caller = appRouter.createCaller(createAuthContext(1));
    const result = await caller.paper.getById({ id: 1 });
    expect(result).not.toBeNull();
    expect(result!.title).toBe("DFT Study of Molecular Interactions");
    expect(result!.extractedText).toBeUndefined();
  });

  it("returns null for non-owner or non-existent paper", async () => {
    (getPaperById as any).mockResolvedValue(mockPaper);
    expect(await appRouter.createCaller(createAuthContext(999)).paper.getById({ id: 1 })).toBeNull();
    (getPaperById as any).mockResolvedValue(undefined);
    expect(await appRouter.createCaller(createAuthContext(1)).paper.getById({ id: 999 })).toBeNull();
  });
});

describe("paper.list / getBundle / getCompareProfiles", () => {
  it("returns enriched list for authenticated user and rejects unauth", async () => {
    (getPapersByUserId as any).mockResolvedValue([mockPaper]);
    (getAnalysesByPaperId as any).mockResolvedValue(mockAnalyses);
    const result = await appRouter.createCaller(createAuthContext(1)).paper.list();
    expect(result).toHaveLength(1);
    expect(result[0].reproducibilityScore).toBe(DEMO_AUDIT.overallScore);
    expect(result[0].software).toContain("VASP 6.3");

    await expect(appRouter.createCaller(createUnauthContext()).paper.list()).rejects.toThrow();
  });

  it("getAnalyses hides internal JSON rows while getBundle parses them cleanly", async () => {
    (getPaperById as any).mockResolvedValue(mockPaper);
    (getAnalysesByPaperId as any).mockResolvedValue(mockAnalyses);
    const caller = appRouter.createCaller(createAuthContext(1));

    const visible = await caller.paper.getAnalyses({ paperId: 1 });
    expect(visible.map((a) => a.direction)).toEqual(["DFT", "Molecular Dynamics"]);

    const bundle = await caller.paper.getBundle({ paperId: 1 });
    expect(bundle).not.toBeNull();
    expect(bundle!.analyses).toHaveLength(2);
    expect(bundle!.audit?.overallScore).toBe(DEMO_AUDIT.overallScore);
    expect(bundle!.params?.software).toContain("VASP 6.3");
    expect(bundle!.paper.extractedText).toBeUndefined();

    const compare = await caller.paper.getCompareProfiles({ ids: [1] });
    expect(compare).toHaveLength(1);
    expect(compare[0].audit?.grade).toBe(DEMO_AUDIT.grade);
  });

  it("returns empty/null for non-owner", async () => {
    (getPaperById as any).mockResolvedValue(mockPaper);
    const caller = appRouter.createCaller(createAuthContext(999));
    expect(await caller.paper.getAnalyses({ paperId: 1 })).toEqual([]);
    expect(await caller.paper.getBundle({ paperId: 1 })).toBeNull();
  });
});
