import { useState } from "react";
import { Link } from "wouter";
import { Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { ReviewResults, SkillPicker } from "./ReviewSkills";

export function PaperReviewPanel({
  paperId, title, extracting,
}: {
  paperId: number;
  title: string;
  extracting: boolean;
}) {
  const [skills, setSkills] = useState<string[]>([]);
  const { data, isFetching, isError, refetch } = trpc.paper.reviewMethods.useQuery(
    { paperId, skills },
    { enabled: !extracting, retry: false }
  );

  return (
    <section className="manus-no-record space-y-5">
      <div>
        <h2 className="text-lg font-semibold">专项审读</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          按方向核对已提取的正文和补充材料，不调用 AI 模型。
          <Link href="/review" className="text-accent hover:underline">另贴一段文字</Link>
        </p>
      </div>
      <SkillPicker selected={skills} onChange={setSkills} />
      {extracting || isFetching ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {extracting ? "正在提取正文…" : "正在查找原文…"}
        </p>
      ) : isError ? (
        <p role="alert" className="text-sm">
          暂时无法读取论文。<button className="text-accent" onClick={() => void refetch()}>重试</button>
        </p>
      ) : data ? (
        <ReviewResults reviews={data} title={title} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          暂无可审读的正文。可通过上方链接粘贴方法段。
        </p>
      )}
    </section>
  );
}
