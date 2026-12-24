import { useState } from "react";
import { Download, Languages, ScanSearch } from "lucide-react";
import { reviewSkills, skillCatalog } from "@shared/reviewSkills";
import { Button } from "@/components/ui/button";
import { cn, downloadText } from "@/lib/utils";
import { buildAuditMarkdown } from "@shared/buildReport";
import type { AuditReport, CompChemPreScan } from "@shared/compchemTypes";

type Reviews = ReturnType<typeof reviewSkills>;
type Report = { audit: AuditReport; preScan: CompChemPreScan };
const scopeNote = "匹配的原文只是线索，请核对上下文。未匹配的项目仍可能在其他章节或图表中说明。";

export function SkillPicker({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (skills: string[]) => void;
}) {
  const optionClass = "min-h-9 rounded-lg border px-3 py-2 text-xs transition-colors border-border text-muted-foreground hover:text-foreground hover:border-accent/60 aria-pressed:bg-accent/15 aria-pressed:text-accent aria-pressed:border-accent/60";
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium">
        审读方向 <span className="ml-1 text-xs text-muted-foreground">可多选</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={!selected.length}
          className={cn(optionClass, "flex items-center gap-1.5")}
          onClick={() => onChange([])}
        >
          <ScanSearch className="size-4" /> 自动识别
        </button>
        {skillCatalog.map(({ id, title, titleEn }) => {
          const active = selected.includes(id);
          return (
            <button
              type="button"
              key={id}
              title={titleEn}
              aria-pressed={active}
              onClick={() => onChange(active ? selected.filter((s) => s !== id) : [...selected, id])}
              className={optionClass}
            >
              {title}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

// Fence untrusted paper text, including Markdown embedded in a quoted passage.
function asLiteral(value: string) {
  const longest = (value.match(/~+/g) || []).reduce((n, run) => Math.max(n, run.length), 2);
  const fence = "~".repeat(longest + 1);
  return [fence + "text", value, fence].join("\n");
}

function exportReview(reviews: Reviews, title: string, report?: Report) {
  const lines = ["# CompChem · 专项审读清单", "", asLiteral(title), "", scopeNote, ""];
  if (report) lines.push(...buildAuditMarkdown(report.audit, report.preScan));
  for (const skill of reviews) {
    lines.push("## " + skill.title + " · " + skill.titleEn, "");
    for (const c of skill.checks) {
      lines.push("### " + c.label + " · " + c.labelEn, "", "- [ ] " + c.question, "  - " + c.questionEn, "");
      if (c.evidence) {
        lines.push(asLiteral([c.source, c.evidence].filter(Boolean).join("\n")), "");
      } else {
        lines.push("未匹配到原文，请另行核对。", "");
      }
    }
  }
  downloadText(lines.join("\n"), "CompChem-专项审读.md", "text/markdown;charset=utf-8");
}

export function ReviewResults({ reviews, title, report }: { reviews: Reviews; title: string; report?: Report }) {
  const [unmatchedOnly, setUnmatchedOnly] = useState(false);
  const [english, setEnglish] = useState(false);

  if (!reviews.length) {
    return (
      <p role="status" className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
        未识别出明确的计算方法。请手动选择审读方向，或补充论文的计算细节。
      </p>
    );
  }
  const allChecks = reviews.flatMap((skill) => skill.checks);
  const missing = allChecks.filter((check) => !check.evidence).length;

  return (
    <section aria-label="审读结果" className="space-y-4 border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 aria-live="polite" className="text-sm font-semibold">
          {reviews.length} 个方向 · {allChecks.length} 项核对
          <span className="ml-2 text-amber-200">{missing} 项未匹配</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" aria-pressed={english} onClick={() => setEnglish(!english)}>
            <Languages /> {english ? "中文问题" : "English questions"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="border-accent/50 text-accent hover:bg-accent/15"
            onClick={() => exportReview(reviews, title, report)}
          >
            <Download /> 导出完整清单 (.md)
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground leading-relaxed">{scopeNote}</p>
      <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
        <input
          type="checkbox"
          checked={unmatchedOnly}
          className="size-4 accent-accent"
          onChange={(e) => setUnmatchedOnly(e.target.checked)}
        />
        只看未匹配的项目
      </label>
      {unmatchedOnly && !missing && (
        <p role="status" className="text-sm text-muted-foreground">每项都找到了线索，取消筛选可逐条核对。</p>
      )}
      {reviews.map((skill) => {
        const checks = skill.checks.filter((c) => !unmatchedOnly || !c.evidence);
        if (!checks.length) return null;
        return (
          <article key={skill.id} className="overflow-hidden rounded-xl border border-border bg-background/35">
            <h3 className="bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">
              {english ? skill.titleEn : skill.title}
            </h3>
            <ul className="divide-y divide-border">
              {checks.map((check) => (
                <li key={check.label} className="space-y-1.5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <h4 className="text-sm font-semibold">{english ? check.labelEn : check.label}</h4>
                    <span className={cn("text-xs", check.evidence ? "text-accent" : "text-amber-200")}>
                      {check.evidence ? check.source || "原文线索" : "未匹配"}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-foreground/90" lang={english ? "en" : "zh"}>
                    {english ? check.questionEn : check.question}
                  </p>
                  {check.evidence && (
                    <blockquote className="mt-3 border-l-2 border-accent/50 pl-3 text-[13px] leading-relaxed text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {check.evidence}
                    </blockquote>
                  )}
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </section>
  );
}
