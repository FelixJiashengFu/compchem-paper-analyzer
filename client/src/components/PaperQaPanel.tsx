import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import type { QaMessage } from "@shared/compchemTypes";
import { trpc } from "@/lib/trpc";
import {
  Send,
  Loader2,
  Trash2,
  MessageSquare,
  BookOpen,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from "lucide-react";

const QUICK_PROMPTS = [
  "核查文中所有收敛标准、截断能和力场参数是否完整，列出缺失项",
  "审稿人最可能质疑本文哪 3 个方法学漏洞？给出对应修改方案",
  "基于文中方法，帮我生成一份复现用的 VASP INCAR / LAMMPS 输入卡骨架",
  "如果把泛函换成 HSE06+D4 或极化力场，本文核心结论方向可能会如何变化？",
  "用表格汇总文中所有定量指标、条件、参考对比与页码来源",
];

function QaBubble({ msg }: { msg: QaMessage }) {
  const [showCitations, setShowCitations] = useState(false);
  const [showUnverified, setShowUnverified] = useState(false);
  const [copied, setCopied] = useState(false);

  const isUser = msg.role === "user";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm ${
          isUser
            ? "bg-accent/20 border border-accent/40 text-foreground"
            : "bg-background/50 border border-border/40 text-foreground"
        }`}
      >
        {isUser ? (
          <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
        ) : (
          <>
            <MarkdownRenderer content={msg.content} />
            <div className="mt-3 pt-2 border-t border-border/30 flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
              {msg.model && <span>模型：{msg.model}</span>}
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
              >
                {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                {copied ? "已复制" : "复制回答"}
              </button>
              {msg.grounding && msg.grounding.totalChecked > 0 && (
                <button
                  type="button"
                  onClick={() => msg.grounding!.unverified.length && setShowUnverified((v) => !v)}
                  className={`inline-flex items-center gap-1 ${
                    msg.grounding.unverified.length === 0 ? "text-green-400" : "text-amber-300 hover:underline"
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  数值核验 {msg.grounding.verifiedCount}/{msg.grounding.totalChecked}
                </button>
              )}
              {msg.citations && msg.citations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCitations((v) => !v)}
                  className="inline-flex items-center gap-1 text-accent hover:underline"
                >
                  <BookOpen className="w-3 h-3" />
                  检索出处（{msg.citations.length} 段）
                  {showCitations ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>
            {showUnverified && msg.grounding && msg.grounding.unverified.length > 0 && (
              <div className="mt-2 rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-[11px] text-amber-200">
                以下回答中的数字未在原文直接精确匹配（可能经单位换算或需核对上下文）：
                <span className="font-mono ml-1">
                  {msg.grounding.unverified.map((u) => `${u.rawValue} ${u.unit}`.trim()).join(" · ")}
                </span>
              </div>
            )}
            {showCitations && msg.citations && (
              <div className="mt-2.5 space-y-2">
                {msg.citations.map((c, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-background/60 border border-border/30 p-2.5 text-[11px] text-muted-foreground"
                  >
                    <span className="font-semibold text-accent mr-1.5">[{c.label}]</span>
                    <span className="font-mono">{c.snippet}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function PaperQaPanel({
  paperId,
  initialHistory,
  onHistoryUpdated,
}: {
  paperId: number;
  initialHistory: QaMessage[];
  onHistoryUpdated: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);

  const askMutation = trpc.paper.askQuestion.useMutation({
    onSuccess: () => {
      setQuestion("");
      setError(null);
      onHistoryUpdated();
    },
    onError: (err) => setError(err.message || "提问失败，请检查模型设置里的 API Key"),
  });

  const clearMutation = trpc.paper.clearQa.useMutation({
    onSuccess: () => onHistoryUpdated(),
  });

  const send = (q?: string) => {
    const text = (q ?? question).trim();
    if (text.length < 2 || askMutation.isPending) return;
    setError(null);
    askMutation.mutate({ paperId, question: text });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <MessageSquare className="w-4 h-4 text-accent" />
          <span>基于论文全文（含已挂载 SI）智能检索回答，附原文出处并持久保存</span>
        </div>
        {initialHistory.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => clearMutation.mutate({ paperId })}
            disabled={clearMutation.isPending}
            className="text-muted-foreground hover:text-destructive h-7 text-[11px] gap-1"
          >
            <Trash2 className="w-3 h-3" /> 清空对话
          </Button>
        )}
      </div>

      {/* Quick prompt chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => send(p)}
            disabled={askMutation.isPending}
            className="px-2.5 py-1.5 rounded-full text-[11px] bg-background/40 border border-border/40 text-muted-foreground hover:text-accent hover:border-accent/50 transition-colors text-left"
          >
            {p.length > 26 ? `${p.slice(0, 26)}…` : p}
          </button>
        ))}
      </div>

      {/* History */}
      <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
        {initialHistory.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/40 p-8 text-center text-xs text-muted-foreground">
            还没有追问记录。点击上方快捷问题或输入你想深入核查的参数/公式/假设。
          </div>
        ) : (
          initialHistory.map((m) => <QaBubble key={m.id} msg={m} />)
        )}
        {askMutation.isPending && (
          <div className="flex items-center gap-2 text-xs text-accent px-2 py-2">
            <Loader2 className="w-4 h-4 animate-spin" /> 正在检索相关段落并调用模型深度作答…
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive" role="alert">
          {error}
        </div>
      )}

      {/* Composer */}
      <div className="flex gap-2 items-end">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="追问论文细节（⌘/Ctrl + Enter 发送）…"
          rows={2}
          className="flex-1 rounded-xl bg-background/50 border border-border/50 focus:border-accent outline-none p-3 text-xs text-foreground placeholder:text-muted-foreground/60 resize-none"
        />
        <Button
          type="button"
          onClick={() => send()}
          disabled={askMutation.isPending || question.trim().length < 2}
          className="h-11 px-4 bg-accent text-accent-foreground hover:bg-accent/90 shrink-0"
        >
          {askMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </Button>
      </div>
    </div>
  );
}
