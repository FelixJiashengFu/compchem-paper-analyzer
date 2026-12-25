/**
 * Zero-dependency bilingual Peer-Review & Journal Reproducibility Checklist Generator.
 *
 * Converts deterministic audit checks, physics consistency findings, 10-skill method
 * reviews, and Paper-vs-Artifact diffs into structured Major/Minor comments with
 * verbatim quotations and venue-specific compliance checklists.
 */

import type {
  ArtifactDiffReport,
  AuditReport,
  CompChemPreScan,
  JournalChecklistItem,
  PeerReviewComment,
  PeerReviewDraft,
  PeerReviewLanguage,
  PeerReviewVenue,
} from "./compchemTypes";
import type { MethodReview } from "./reviewSkills";
import { usedMethods } from "./settings";

const VENUE_NAMES: Record<PeerReviewVenue, string> = {
  general: "通用计算化学期刊 / General CompChem",
  nature: "Nature Portfolio",
  acs: "ACS (JCTC / JACS / ACS Catal.)",
  rsc: "RSC (Chem. Sci. / PCCP)",
  jcp: "AIP (J. Chem. Phys.)",
};

function buildVenueChecklist(
  venue: PeerReviewVenue,
  audit: AuditReport,
  preScan: CompChemPreScan,
  artifactDiff?: ArtifactDiffReport | null
): JournalChecklistItem[] {
  const byId = Object.fromEntries(audit.checks.map((c) => [c.id, c]));
  const hasDft = preScan.functionals.length > 0 || preScan.hasPeriodicDft;
  const hasMd = preScan.mdTimestepFsValues.length > 0 || preScan.ensembles.length > 0;
  const list: JournalChecklistItem[] = [];

  const pushCheck = (
    id: string,
    label: string,
    labelEn: string,
    auditId: string,
    fallbackDetail: string
  ) => {
    const c = byId[auditId];
    if (!c) return;
    list.push({
      id,
      label,
      labelEn,
      satisfied: c.status === "pass",
      status: c.status,
      detail: c.detail || fallbackDetail,
      evidence: c.evidence,
      source: c.evidenceSource,
    });
  };

  pushCheck("chk-sw", "计算软件与具体版本号", "Software names & versions", "sw-version", "核对软件小版本号。");
  if (hasDft) {
    pushCheck("chk-func", "交换关联泛函与色散方案", "Functional & dispersion scheme", "dft-functional", "核对泛函与色散参数。");
    pushCheck("chk-conv", "电子/离子收敛阈值", "Electronic & ionic convergence criteria", "num-convergence", "核对 EDIFF/EDIFFG 或 SCF 收敛阈值。");
  }
  if (preScan.hasPeriodicDft) {
    pushCheck("chk-cut", "平面波截断能与 k 点采样", "Plane-wave cutoff & k-point mesh", "dft-cutoff", "核对截断能与布里渊区网格。");
  }
  if (hasMd) {
    pushCheck("chk-md", "MD 积分步长、约束与采样时长", "MD timestep, constraints & production length", "md-timestep", "核对时间步长与生产时长。");
  }
  pushCheck("chk-err", "误差估计与重复采样说明", "Error bars / uncertainty / independent replicates", "val-error-bars", "核对统计不确定度或敏感性分析。");
  pushCheck("chk-repo", "开放数据/输入卡/坐标仓库（Data & Code Availability）", "Open data, coordinates & input repository", "data-repo", "建议在 GitHub/Zenodo/NOMAD 或 SI 提供输入与坐标。");

  if (venue === "nature") {
    list.push({
      id: "chk-nature-si",
      label: "Nature Portfolio 计算与代码可用性声明",
      labelEn: "Nature Code & Data Availability + SI completeness",
      satisfied: Boolean(preScan.openScienceLinks.length && preScan.hasSiMention),
      status: preScan.openScienceLinks.length && preScan.hasSiMention ? "pass" : "warn",
      detail:
        preScan.openScienceLinks.length && preScan.hasSiMention
          ? "同时具备开放仓库链接与 SI 声明。"
          : "Nature 系列要求明确提供可复现脚本/输入文件的公开链接或 DOI，并在方法节完整披露关键参数。",
    });
  } else if (venue === "acs") {
    list.push({
      id: "chk-acs-coords",
      label: "ACS 优化构型 XYZ/CIF 与能量汇总",
      labelEn: "ACS Cartesian coordinates, energies & TS imaginary frequencies",
      satisfied: Boolean(preScan.hasSiMention || (byId["qc-ts-frequency"]?.status === "pass")),
      status: preScan.hasSiMention ? "pass" : "warn",
      detail: preScan.hasSiMention
        ? "已提及 SI 材料，请确认 SI 包含全部优化坐标与绝对能量表。"
        : "JACS/JCTC 要求提供全部驻点的三维坐标（XYZ/CIF）、绝对电子能/自由能及虚频个数。",
    });
  } else if (venue === "jcp") {
    list.push({
      id: "chk-jcp-num",
      label: "JCP 数值收敛、积分算法与单位一致性",
      labelEn: "JCP numerical convergence, integrator & unit self-consistency",
      satisfied:
        (byId["consistency-units"]?.status ?? "pass") === "pass" &&
        (byId["consistency-md-steps"]?.status ?? "pass") === "pass",
      status:
        byId["consistency-units"]?.status === "fail" || byId["consistency-md-steps"]?.status === "fail"
          ? "fail"
          : "pass",
      detail: "核对步长×步长数与单位换算是否全文自洽。",
    });
  } else if (venue === "rsc") {
    list.push({
      id: "chk-rsc-data",
      label: "RSC 结构数据与 CCDB/Zenodo 归档",
      labelEn: "RSC raw structure / dataset deposition",
      satisfied: preScan.openScienceLinks.length > 0,
      status: preScan.openScienceLinks.length > 0 ? "pass" : "warn",
      detail: preScan.openScienceLinks.length > 0 ? "已提供外部数据仓库链接。" : "建议提供 Zenodo/CCDC/NOMAD 归档号。",
    });
  }

  if (artifactDiff && artifactDiff.items.length > 0) {
    const ok = artifactDiff.summary.mismatched === 0 && artifactDiff.summary.artifactIssues === 0;
    list.push({
      id: "chk-artifacts",
      label: "真实计算文件与正文一致性",
      labelEn: "Paper-vs-Artifact parameter & log consistency",
      satisfied: ok,
      status: ok ? "pass" : "fail",
      detail: ok
        ? `已比对 ${artifactDiff.artifacts.length} 份文件，未发现参数矛盾。`
        : `发现 ${artifactDiff.summary.mismatched} 项正文-文件不一致与 ${artifactDiff.summary.artifactIssues} 项文件异常。`,
    });
  }

  return list;
}

export function generatePeerReview(input: {
  title?: string;
  paperText: string;
  preScan: CompChemPreScan;
  audit: AuditReport;
  reviews: MethodReview[];
  artifactDiff?: ArtifactDiffReport | null;
  language?: PeerReviewLanguage;
  venue?: PeerReviewVenue;
}): PeerReviewDraft {
  const {
    title = "Untitled Manuscript",
    preScan: rawScan,
    audit,
    reviews,
    artifactDiff,
    language = "bilingual",
    venue = "general",
  } = input;
  const preScan = usedMethods(rawScan);
  const majorComments: PeerReviewComment[] = [];
  const minorComments: PeerReviewComment[] = [];

  let mIdx = 1;
  let minIdx = 1;

  // Escalate Paper-vs-Artifact mismatches & critical artifact issues to Major
  if (artifactDiff) {
    for (const item of artifactDiff.items) {
      if (item.status === "mismatch" || item.status === "artifact_issue") {
        majorComments.push({
          id: `M${mIdx++}`,
          severity: "major",
          category: "Paper-vs-Artifact",
          title: `计算文件核查：${item.label}`,
          titleEn: `Artifact cross-check: ${item.label}`,
          finding: item.detail,
          findingEn: `Discrepancy or issue detected between manuscript and ${item.artifactFile ?? "submitted artifact"}: paper states "${item.paperValue ?? "N/A"}" vs artifact "${item.artifactValue ?? "N/A"}".`,
          question: "请说明正文方法描述与实际输入/输出文件参数差异的原因，并统一修正正文与支持信息。",
          questionEn: "Please clarify and reconcile the discrepancy between the manuscript text and the submitted computational input/output files.",
          evidence: item.evidence?.quote,
          source: item.evidence?.source ?? item.artifactFile,
        });
      }
    }
  }

  // Audit fail -> Major; warn -> Minor
  for (const c of audit.checks) {
    if (c.status === "fail") {
      majorComments.push({
        id: `M${mIdx++}`,
        severity: "major",
        category: c.category,
        title: c.title,
        titleEn: `[${c.category}] ${c.title}`,
        finding: c.detail,
        findingEn: c.detail,
        question: c.recommendation || "请在修改稿中补充或核对相关原始计算设置与数值推导。",
        questionEn: c.recommendation || "Please verify and clarify this reproducibility or consistency issue in the revised manuscript.",
        evidence: c.evidence,
        source: c.evidenceSource,
      });
    } else if (c.status === "warn") {
      minorComments.push({
        id: `m${minIdx++}`,
        severity: "minor",
        category: c.category,
        title: c.title,
        titleEn: `[${c.category}] ${c.title}`,
        finding: c.detail,
        findingEn: c.detail,
        question: c.recommendation || "建议在方法部分或支持信息中补充该细节以增强可复现性。",
        questionEn: c.recommendation || "Please provide this methodological detail in the Methods section or Supporting Information.",
        evidence: c.evidence,
        source: c.evidenceSource,
      });
    }
  }

  // Unmatched specialist skill questions -> Minor comments (deduplicated concisely)
  for (const skill of reviews) {
    for (const chk of skill.checks) {
      if (chk.evidence !== null) continue;
      minorComments.push({
        id: `m${minIdx++}`,
        severity: "minor",
        category: skill.titleEn,
        title: `${skill.title} · ${chk.label}`,
        titleEn: `${skill.titleEn} · ${chk.labelEn}`,
        finding: `在自动检索的文本中未定位到「${chk.label}」的直接原文披露。`,
        findingEn: `No direct statement matching "${chk.labelEn}" was automatically located in the supplied text.`,
        question: chk.question,
        questionEn: chk.questionEn,
      });
      if (minorComments.length >= 18) break;
    }
    if (minorComments.length >= 18) break;
  }

  const checklist = buildVenueChecklist(venue, audit, preScan, artifactDiff);
  const overallSummary =
    language === "en"
      ? `Automated screening (${VENUE_NAMES[venue]}): Reproducibility score ${audit.overallScore}/100 (Grade ${audit.grade}). Identified ${majorComments.length} major concerns and ${minorComments.length} minor methodological/disclosure points.`
      : `目标期刊体系：${VENUE_NAMES[venue]} · 规则审计得分 ${audit.overallScore}/100（等级 ${audit.grade}）。共梳理出 ${majorComments.length} 条 Major 审稿意见与 ${minorComments.length} 条 Minor 审稿意见（所有引文需结合上下文人工复核）。`;

  return {
    title,
    venue,
    language,
    overallSummary,
    majorComments,
    minorComments,
    checklist,
    generatedAt: new Date().toISOString(),
  };
}

export function renderPeerReviewMarkdown(draft: PeerReviewDraft): string {
  const { language: lang } = draft;
  const lines: string[] = [
    `# ${lang === "en" ? "Peer Review Draft & Reproducibility Checklist" : "计算化学审稿意见与期刊核查清单"} · ${draft.title}`,
    "",
    `> ${draft.overallSummary}`,
    "",
  ];

  const renderComment = (c: PeerReviewComment) => {
    const title = lang === "en" ? c.titleEn : lang === "zh" ? c.title : `${c.title} / ${c.titleEn}`;
    lines.push(`### ${c.id}. ${title}`);
    if (lang !== "en") lines.push(`- **问题定位**：${c.finding}`);
    if (lang !== "zh") lines.push(`- **Finding**: ${c.findingEn}`);
    if (lang !== "en") lines.push(`- **建议/追问**：${c.question}`);
    if (lang !== "zh") lines.push(`- **Request for Authors**: ${c.questionEn}`);
    if (c.evidence) {
      lines.push(`> ${c.source ?? "Text"} — ${c.evidence}`);
    } else if (c.source) {
      lines.push(`> 来源：${c.source}`);
    }
    lines.push("");
  };

  lines.push(lang === "en" ? "## Major Comments" : "## Major Comments（关键方法与一致性问题）", "");
  if (!draft.majorComments.length) {
    lines.push(lang === "en" ? "_No major issues flagged by deterministic rules._" : "_规则引擎未检出阻断性 Major 矛盾或关键参数完全缺失。_", "");
  } else {
    draft.majorComments.forEach(renderComment);
  }

  lines.push(lang === "en" ? "## Minor Comments" : "## Minor Comments（可复现性细节补充建议）", "");
  if (!draft.minorComments.length) {
    lines.push(lang === "en" ? "_No minor disclosure gaps flagged._" : "_暂无 Minor 补充建议。_", "");
  } else {
    draft.minorComments.forEach(renderComment);
  }

  lines.push(
    lang === "en" ? `## Journal Checklist (${VENUE_NAMES[draft.venue]})` : `## 期刊合规核查清单（${VENUE_NAMES[draft.venue]}）`,
    ""
  );
  for (const item of draft.checklist) {
    const box = item.satisfied ? "[x]" : "[ ]";
    const lbl = lang === "en" ? item.labelEn : lang === "zh" ? item.label : `${item.label} / ${item.labelEn}`;
    lines.push(`- ${box} **${lbl}** — ${item.detail}${item.source ? ` (${item.source})` : ""}`);
  }
  lines.push("");
  return lines.join("\n");
}
