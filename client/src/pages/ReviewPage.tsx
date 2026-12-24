import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Beaker, FileText, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuditDashboard } from "@/components/AuditDashboard";
import { ReviewResults, SkillPicker } from "@/components/ReviewSkills";
import { reviewSkills, SUPPLEMENT_MARKER } from "@shared/reviewSkills";
import { runCompChemAudit } from "../../../server/compchemAudit";
import { scanCompChemPaper } from "../../../server/compchemExtractor";

const exampleText = [
  "[Page 3]",
  "Computational methods",
  "Periodic DFT calculations were performed using VASP 6.3 with PAW potentials and the PBE functional.",
  "A plane-wave cutoff of 520 eV was used.",
  "Molecular dynamics simulations used GROMACS and the OPLS-AA force field.",
  "The NVT ensemble was maintained at 300 K with a Nosé–Hoover thermostat.",
].join("\n");
const exampleSI = [
  "[Page 2]",
  "We used a 3 × 3 × 1 Monkhorst–Pack k-point mesh.",
  "The integration time step was 1 fs. After 2 ns of equilibration, production ran for 20 ns.",
].join("\n");
const MAX_CHARS = 500_000;
const inputClass = "block w-full rounded-xl border border-border bg-background/60 p-3.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/80 resize-y focus:border-accent focus:outline-none";

export default function ReviewPage({ portable = false }: { portable?: boolean }) {
  const [text, setText] = useState("");
  const [si, setSi] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const length = text.length + si.length;
  const tooLong = length > MAX_CHARS;
  const paperText = useMemo(() => {
    if (!submitted) return null;
    return si.trim() ? [text, SUPPLEMENT_MARKER, si].join("\n\n") : text;
  }, [submitted, text, si]);
  const reviews = useMemo(() => paperText && reviewSkills(paperText, selected), [paperText, selected]);
  const report = useMemo(() => {
    if (!paperText) return null;
    const preScan = scanCompChemPaper(paperText);
    return { preScan, audit: runCompChemAudit({ paperText, preScan }) };
  }, [paperText]);

  function loadExample() {
    setText(exampleText);
    setSi(exampleSI);
    setSelected([]);
    setSubmitted(true);
  }

  return (
    <div className="manus-no-record mx-auto max-w-4xl px-4 pb-16 sm:px-8">
      <nav className="flex items-center justify-between py-6 text-sm">
        {portable ? (
          <span className="text-accent">离线版 · 单文件</span>
        ) : (
          <a href="/" className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> 返回首页
          </a>
        )}
        <span className="inline-flex items-center gap-2">
          <Beaker className="size-4 text-accent" /> CompChem Analyzer
        </span>
      </nav>
      <main className="glass-card teal-glow space-y-6 rounded-2xl p-5 sm:p-8">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <ListChecks className="size-6 text-accent" /> 离线专项审读
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            粘贴方法段和补充材料，识别计算设置、核对前后数值，并生成双语审稿清单。每条结论附原文出处。仅在本页处理，无需密钥，不存入文献库。
          </p>
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="review-text" className="text-sm font-medium">论文正文</label>
            {length === 0 ? (
              <button
                type="button"
                className="flex items-center gap-1.5 text-xs font-medium text-accent hover:underline py-1"
                onClick={loadExample}
              >
                <FileText className="size-3.5" /> 试用 DFT + MD 示例
              </button>
            ) : (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground py-1"
                onClick={() => { setText(""); setSi(""); setSubmitted(false); }}
              >
                清空文本
              </button>
            )}
          </div>
          <textarea
            id="review-text"
            rows={6}
            spellCheck={false}
            placeholder="粘贴计算方法、摘要或全文。保留 [Page 3] 等页码标记，便于定位。"
            className={inputClass}
            value={text}
            onChange={(e) => { setText(e.target.value); setSubmitted(false); }}
          />
        </div>
        <details open={!!si} className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            补充材料 (SI) {si ? " · " + si.length.toLocaleString() + " 字符" : " · 可选"}
          </summary>
          <textarea
            rows={3}
            aria-label="补充材料文本"
            spellCheck={false}
            placeholder="粘贴补充材料中的计算参数、收敛测试或采样方案。"
            className={inputClass + " mt-3"}
            value={si}
            onChange={(e) => { setSi(e.target.value); setSubmitted(false); }}
          />
        </details>
        <SkillPicker selected={selected} onChange={setSelected} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {tooLong ? (
            <p role="alert" className="text-xs text-amber-200">
              正文与 SI 合计超过 {MAX_CHARS.toLocaleString()} 字符，请分段审读。
            </p>
          ) : (
            <span className="text-xs text-muted-foreground">
              共 {length.toLocaleString()} 字符{reviews && " · 调整方向可自动更新"}
            </span>
          )}
          <Button
            onClick={() => {
              setSubmitted(true);
              requestAnimationFrame(() => document.getElementById("review-results")?.scrollIntoView());
            }}
            disabled={!text.trim() || tooLong}
            className="h-10 bg-accent text-accent-foreground hover:bg-accent/90"
          >
            {submitted ? "查看结果" : "开始审读"} <ArrowRight className="size-4" />
          </Button>
        </div>
        {reviews && report && (
          <div id="review-results" className="space-y-6">
            <div className="border-t border-border pt-5">
              <AuditDashboard audit={report.audit} preScan={report.preScan} />
            </div>
            <ReviewResults
              reviews={reviews}
              report={report}
              title={text === exampleText && si === exampleSI ? "DFT + MD 教学示例" : "粘贴文本"}
            />
          </div>
        )}
      </main>
    </div>
  );
}
