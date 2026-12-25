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

import { getPaperById, getPapersByUserId, getAnalysesByPaperId, upsertAnalysisByDirection } from "./db";
import { verifyQaReplyGrounding } from "./paperAnalysis";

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

describe("paper.reviewMethods", () => {
  it("finds evidence in SI and returns only the requested checks and excerpts", async () => {
    const extractedText = [
      "Private introduction. " + "Filler. ".repeat(100),
      "Periodic DFT calculations were carried out in VASP 6.3.",
      "===== SUPPORTING INFORMATION (SI) =====",
      "[Page 3]",
      "The plane-wave cutoff was set to 520 eV.",
      "MD simulations used the AMBER force field.",
    ].join("\n");
    vi.mocked(getPaperById).mockResolvedValue({ ...mockPaper, extractedText });
    const caller = appRouter.createCaller(createAuthContext());
    const dft = "compchem-periodic-dft";
    const all = await caller.paper.reviewMethods({ paperId: 1 });
    expect(all?.map((item) => item.id)).toEqual(expect.arrayContaining([dft, "compchem-md"]));
    const selected = await caller.paper.reviewMethods({ paperId: 1, skills: [dft] });
    expect(selected?.map((item) => item.id)).toEqual([dft]);
    expect(selected?.[0].checks.some((check) =>
      check.evidence?.includes("520 eV") && check.source?.includes("SI")
    )).toBe(true);
    expect(JSON.stringify(selected)).not.toContain("Private introduction");
  });

  it("guards ownership, rejects unknown topics and handles papers without text", async () => {
    vi.mocked(getPaperById).mockResolvedValue(mockPaper);
    const query = { paperId: 1 };
    await expect(appRouter.createCaller(createUnauthContext()).paper.reviewMethods(query)).rejects.toThrow();
    expect(await appRouter.createCaller(createAuthContext(999)).paper.reviewMethods(query)).toBeNull();
    const caller = appRouter.createCaller(createAuthContext());
    await expect(caller.paper.reviewMethods({ ...query, skills: ["unknown"] })).rejects.toThrow();
    vi.mocked(getPaperById).mockResolvedValue({ ...mockPaper, extractedText: "  " });
    expect(await caller.paper.reviewMethods(query)).toBeNull();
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

  it("verifies artifacts, drafts peer reviews, and verifies QA reply numbers", async () => {
    const extractedText =
      "[Page 3]\nMethods\nVASP 6.3 used PBE with ENCUT = 520 eV. Adsorption energy was −0.34 eV.";
    vi.mocked(getPaperById).mockResolvedValue({ ...mockPaper, extractedText });
    vi.mocked(getAnalysesByPaperId).mockResolvedValue(mockAnalyses);
    vi.mocked(upsertAnalysisByDirection).mockResolvedValue({} as any);

    const caller = appRouter.createCaller(createAuthContext(1));
    const diff = await caller.paper.verifyArtifacts({
      paperId: 1,
      artifacts: [{ filename: "INCAR", content: "ENCUT = 400\nGGA = PE\n" }],
    });
    expect(diff.summary.mismatched).toBe(1);
    expect(upsertAnalysisByDirection).toHaveBeenCalled();

    const pr = await caller.paper.draftPeerReview({
      paperId: 1,
      language: "bilingual",
      venue: "nature",
    });
    expect(pr?.venue).toBe("nature");
    expect(pr?.markdown).toContain("Nature Portfolio");

    const qaGround = verifyQaReplyGrounding(
      extractedText,
      "The adsorption energy is -0.34 eV, while cutoff is 999 eV.\n```ini\nENCUT = 888\n```"
    );
    expect(qaGround.totalChecked).toBe(2); // 888 eV inside code fence ignored
    expect(qaGround.verifiedCount).toBe(1);
    expect(qaGround.unverified).toEqual([{ rawValue: "999", unit: "eV" }]);
  });
});
