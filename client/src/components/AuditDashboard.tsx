import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { describeSettings } from "@shared/settings";
import type { AuditReport, CompChemPreScan } from "@shared/compchemTypes";

export const GRADE_BADGE: Record<string, string> = {
  A: "bg-green-500/15 text-green-300 border-green-500/40",
  B: "bg-teal-500/15 text-teal-300 border-teal-500/40",
  C: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  D: "bg-red-500/15 text-red-300 border-red-500/40",
};

const STATUS = {
  fail: { label: "缺失或矛盾", icon: AlertCircle, color: "text-destructive" },
  warn: { label: "需要核对", icon: AlertTriangle, color: "text-amber-400" },
  info: { label: "提示", icon: Info, color: "text-sky-400" },
  pass: { label: "已说明", icon: CheckCircle, color: "text-green-400" },
} as const;

const barColor = (score: number) =>
  score >= 85 ? "bg-green-400" : score >= 70 ? "bg-teal-400" : score >= 55 ? "bg-amber-400" : "bg-red-400";

function Quote({ text, source }: { text: string; source?: string }) {
  return (
    <blockquote className="mt-2 border-l-2 border-accent/50 pl-3 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
      {text}
      {source && <cite className="mt-0.5 block not-italic text-[11px] text-accent">{source}</cite>}
    </blockquote>
  );
}

/** Settings found in the text, each with the sentence that states it. */
export function ReportedSettings({ preScan }: { preScan: CompChemPreScan }) {
  const settings = describeSettings(preScan);
  if (!settings.length) return null;
  return (
    <section aria-label="识别到的计算设置" className="rounded-xl border border-border/40 bg-background/30">
      <h4 className="px-4 pt-3.5 text-sm font-semibold">识别到的计算设置</h4>
      <p className="px-4 pb-2 pt-1 text-xs text-muted-foreground">点开任意一行，查看原文出处。</p>
      <div className="divide-y divide-border/40">
        {settings.map(({ key, label, values, evidence }) => {
          const row = (
            <>
              <span className="w-24 shrink-0 text-xs text-muted-foreground sm:w-32">{label}</span>
              <span className="flex min-w-0 flex-1 flex-wrap gap-x-3 font-mono text-xs leading-relaxed text-foreground [overflow-wrap:anywhere]">
                {values.map(value => <span key={value}>{value}</span>)}
              </span>
            </>
          );
          return evidence ? (
            <details key={key} className="group px-4 py-2">
              <summary className="flex cursor-pointer list-none items-baseline gap-3 [&::-webkit-details-marker]:hidden">
                {row}
                <span aria-hidden className="text-[11px] text-accent transition-transform group-open:rotate-90">›</span>
              </summary>
              <Quote text={evidence.quote} source={evidence.source} />
            </details>
          ) : (
            <div key={key} className="flex items-baseline gap-3 px-4 py-2">{row}</div>
          );
        })}
      </div>
    </section>
  );
}

export function AuditDashboard({
  audit,
  preScan,
  actions,
}: {
  audit: AuditReport;
  preScan?: CompChemPreScan;
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
          <div
            className={cn(
              "flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border",
              GRADE_BADGE[audit.grade]
            )}
          >
            <span className="text-2xl font-black leading-none">{audit.grade}</span>
            <span className="mt-0.5 font-mono text-[11px]">{audit.overallScore}/100</span>
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-foreground">方法披露与一致性审计</h3>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">{audit.summary}</p>
          </div>
        </div>
        {actions}
      </div>

      <dl className="space-y-2 rounded-xl border border-border/40 bg-background/30 p-4">
        {audit.dimensions.map(d => {
          // Reports saved by earlier versions have no `applicable` field.
          const applicable = d.applicable !== false;
          return (
            <div key={d.dimension} className="flex items-center gap-3 text-xs">
              <dt className={cn("w-28 shrink-0", applicable ? "text-foreground" : "text-muted-foreground")}>
                {d.dimensionCn}
              </dt>
              <dd className="flex min-w-0 flex-1 items-center gap-3">
                <span aria-hidden className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted/50">
                  {applicable && (
                    <span className={cn("block h-full rounded-full", barColor(d.score))} style={{ width: `${d.score}%` }} />
                  )}
                </span>
                <span className="w-14 shrink-0 text-right font-mono text-muted-foreground">
                  {applicable ? d.score : "不适用"}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>

      {preScan && <ReportedSettings preScan={preScan} />}

      {audit.grounding.totalChecked > 0 && (
        <section className="space-y-2.5 rounded-xl border border-border/40 bg-background/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-foreground">LLM 数值原文核验</h4>
            <span className="font-mono text-xs text-accent">
              {audit.grounding.verifiedCount} / {audit.grounding.totalChecked} 已在原文直接匹配
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {audit.grounding.items.map((g, i) => (
              <div
                key={i}
                className={cn(
                  "rounded-lg border p-2.5 text-xs",
                  g.verified ? "border-green-500/25 bg-green-500/5" : "border-amber-500/30 bg-amber-500/10"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-foreground">{g.metric}</span>
                  <span className={cn("shrink-0 font-mono text-[11px]", g.verified ? "text-green-300" : "text-amber-300")}>
                    {g.verified ? "✓ 已匹配" : "? 待核查"}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                  {g.rawValue} {g.unit ?? ""}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {(Object.keys(STATUS) as Array<keyof typeof STATUS>).map(status => {
        const checks = audit.checks.filter(c => c.status === status);
        if (!checks.length) return null;
        const { label, icon: Icon, color } = STATUS[status];
        return (
          <details key={status} open={status !== "pass"} className="rounded-xl border border-border/40 bg-background/30">
            <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-semibold">
              <Icon className={cn("size-4 shrink-0", color)} /> {label}
              <span className="font-mono text-xs font-normal text-muted-foreground">{checks.length}</span>
            </summary>
            <ul className="divide-y divide-border/40 border-t border-border/40">
              {checks.map(c => (
                <li key={c.id} className="px-4 py-3">
                  <h5 className="text-[13px] font-semibold text-foreground">{c.title}</h5>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{c.detail}</p>
                  {c.recommendation && (
                    <p className="mt-1 text-xs leading-relaxed text-accent">建议：{c.recommendation}</p>
                  )}
                  {c.evidence && <Quote text={c.evidence} source={c.evidenceSource} />}
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
