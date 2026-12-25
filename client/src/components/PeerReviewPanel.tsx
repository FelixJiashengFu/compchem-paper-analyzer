import { useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, Check, CheckCircle, Copy, Download, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/utils";
import { generatePeerReview, renderPeerReviewMarkdown } from "@shared/peerReview";
import type {
  ArtifactDiffReport,
  AuditReport,
  CompChemPreScan,
  PeerReviewDraft,
  PeerReviewLanguage,
  PeerReviewVenue,
} from "@shared/compchemTypes";
import type { MethodReview } from "@shared/reviewSkills";

const VENUES: Array<{ id: PeerReviewVenue; label: string }> = [
  { id: "general", label: "通用计算化学" },
  { id: "nature", label: "Nature Portfolio" },
  { id: "acs", label: "ACS (JCTC / JACS)" },
  { id: "rsc", label: "RSC (Chem. Sci. / PCCP)" },
  { id: "jcp", label: "AIP (JCP)" },
];

const LANGS: Array<{ id: PeerReviewLanguage; label: string }> = [
  { id: "bilingual", label: "中英双语" },
  { id: "zh", label: "中文" },
  { id: "en", label: "English" },
];

export function PeerReviewPanel({
  title,
  paperText,
  preScan,
  audit,
  reviews,
  artifactDiff,
  draftOverride,
  language,
  venue,
  onLanguageChange,
  onVenueChange,
  busy = false,
}: {
  title: string;
  paperText?: string;
  preScan?: CompChemPreScan;
  audit?: AuditReport | null;
  reviews?: MethodReview[];
  artifactDiff?: ArtifactDiffReport | null;
  draftOverride?: PeerReviewDraft | null;
  language?: PeerReviewLanguage;
  venue?: PeerReviewVenue;
  onLanguageChange?: (lang: PeerReviewLanguage) => void;
  onVenueChange?: (venue: PeerReviewVenue) => void;
  busy?: boolean;
}) {
  const [localLang, setLocalLang] = useState<PeerReviewLanguage>("bilingual");
  const [localVenue, setLocalVenue] = useState<PeerReviewVenue>("general");
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const activeLang = language ?? localLang;
  const activeVenue = venue ?? localVenue;

  const setLang = (l: PeerReviewLanguage) => {
    setLocalLang(l);
    onLanguageChange?.(l);
  };
  const setVen = (v: PeerReviewVenue) => {
    setLocalVenue(v);
    onVenueChange?.(v);
  };

  const draft = useMemo(() => {
    if (draftOverride) return draftOverride;
    if (!paperText || !preScan || !audit) return null;
    return generatePeerReview({
      title,
      paperText,
      preScan,
      audit,
      reviews: reviews ?? [],
      artifactDiff,
      language: activeLang,
      venue: activeVenue,
    });
  }, [draftOverride, paperText, preScan, audit, reviews, artifactDiff, activeLang, activeVenue, title]);

  const md = useMemo(() => (draft ? renderPeerReviewMarkdown(draft) : ""), [draft]);

  const copyMd = async () => {
    if (!md) return;
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  return (
    <section aria-label="审稿意见与期刊核查清单" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-accent" /> 分级审稿意见与期刊核查清单
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            所有 Major / Minor 审稿条目均源自规则审计、物理一致性核查与文件比对（附原句及页码），不编造论文未报告的数据。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={copyMd} disabled={!md} className="h-8 text-xs gap-1">
            {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "已复制" : "复制 Markdown"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!md}
            onClick={() => downloadText(md, "CompChem-PeerReview.md", "text/markdown;charset=utf-8")}
            className="h-8 text-xs border-accent/40 text-accent hover:bg-accent/10 gap-1"
          >
            <Download className="w-3.5 h-3.5" /> 导出审稿意见 (.md)
          </Button>
        </div>
      </div>

      {/* Language & Venue selectors */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1 rounded-lg border border-border/50 p-1 bg-background/40">
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLang(l.id)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                activeLang === l.id ? "bg-accent text-accent-foreground font-medium" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/50 p-1 bg-background/40">
          {VENUES.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setVen(v.id)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                activeVenue === v.id ? "bg-accent/20 text-accent font-medium" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {busy && <p className="text-xs text-accent">正在整理审稿意见与期刊核查清单…</p>}

      {draft && (
        <div className="space-y-5">
          <div className="rounded-xl border border-border/40 bg-background/30 p-3.5 text-xs text-muted-foreground leading-relaxed">
            {draft.overallSummary}
          </div>

          {/* Major Comments */}
          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-destructive" />
              Major Comments（{draft.majorComments.length} 条）
            </h4>
            {draft.majorComments.length === 0 ? (
              <p className="text-xs text-muted-foreground rounded-xl border border-border/30 p-3.5">
                规则未检出阻断性 Major 矛盾或关键计算设置完全缺失。
              </p>
            ) : (
              draft.majorComments.map((c) => (
                <article key={c.id} className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {c.id}. {activeLang === "en" ? c.titleEn : activeLang === "zh" ? c.title : `${c.title} / ${c.titleEn}`}
                    </span>
                    {c.source && <span className="text-[11px] text-accent shrink-0">{c.source}</span>}
                  </div>
                  {activeLang !== "en" && <p className="text-muted-foreground">问题：{c.finding}</p>}
                  {activeLang !== "zh" && <p className="text-muted-foreground">Finding: {c.findingEn}</p>}
                  {activeLang !== "en" && <p className="text-foreground/90">建议：{c.question}</p>}
                  {activeLang !== "zh" && <p className="text-foreground/90">Request: {c.questionEn}</p>}
                  {c.evidence && (
                    <blockquote className="border-l-2 border-accent/50 pl-2.5 text-[11px] text-muted-foreground">
                      “{c.evidence}”
                    </blockquote>
                  )}
                </article>
              ))
            )}
          </div>

          {/* Minor Comments */}
          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              Minor Comments（{draft.minorComments.length} 条）
            </h4>
            {draft.minorComments.length === 0 ? (
              <p className="text-xs text-muted-foreground rounded-xl border border-border/30 p-3.5">
                暂无额外 Minor 补充建议。
              </p>
            ) : (
              <div className="space-y-2">
                {draft.minorComments.map((c) => (
                  <article key={c.id} className="rounded-xl border border-border/40 bg-background/30 p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {c.id}. {activeLang === "en" ? c.titleEn : activeLang === "zh" ? c.title : `${c.title} / ${c.titleEn}`}
                      </span>
                      {c.source && <span className="text-[11px] text-accent shrink-0">{c.source}</span>}
                    </div>
                    {activeLang !== "en" && <p className="text-muted-foreground">{c.question}</p>}
                    {activeLang !== "zh" && <p className="text-muted-foreground">{c.questionEn}</p>}
                    {c.evidence && (
                      <blockquote className="border-l-2 border-accent/40 pl-2.5 text-[11px] text-muted-foreground/80">
                        “{c.evidence}”
                      </blockquote>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Venue Checklist */}
          <div className="rounded-xl border border-border/40 bg-background/30 p-4 space-y-2.5">
            <h4 className="text-sm font-semibold text-foreground">期刊方法学核查清单（{VENUES.find((v) => v.id === activeVenue)?.label}）</h4>
            <ul className="divide-y divide-border/30">
              {draft.checklist.map((item) => {
                const checked = checkedIds[item.id] ?? item.satisfied;
                return (
                  <li key={item.id} className="py-2.5 flex items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => setCheckedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                      className="mt-0.5 size-4 accent-accent cursor-pointer shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {activeLang === "en" ? item.labelEn : activeLang === "zh" ? item.label : `${item.label} / ${item.labelEn}`}
                        </span>
                        <span className={item.satisfied ? "text-green-400 text-[11px]" : "text-amber-300 text-[11px]"}>
                          {item.satisfied ? <CheckCircle className="w-3.5 h-3.5 inline mr-1" /> : null}
                          {item.source ?? (item.satisfied ? "已披露" : "待补充")}
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-0.5">{item.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
