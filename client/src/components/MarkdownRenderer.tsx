import { useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Check, Copy } from "lucide-react";

function CodeBlock({ children }: { children?: React.ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = preRef.current?.innerText ?? "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative group my-3">
      <button
        type="button"
        onClick={handleCopy}
        className="no-print absolute right-2 top-2 px-2 py-1 rounded-md text-[10px] bg-background/80 border border-border/50 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
        aria-label="复制代码"
      >
        {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
        {copied ? "已复制" : "复制"}
      </button>
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}

function loadChecks(storageKey?: string): Record<number, boolean> {
  if (!storageKey) return {};
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as Record<number, boolean>) : {};
  } catch {
    return {};
  }
}

/**
 * Upgraded Markdown renderer:
 *   - GFM tables, strikethrough & task lists (via remark-gfm)
 *   - LaTeX formulas (via remark-math + rehype-katex using local CSS)
 *   - Interactive checkable task-list checkboxes persisted in localStorage
 *   - Copy button on code blocks
 */
export function MarkdownRenderer({
  content,
  checklistStorageKey,
}: {
  content: string;
  checklistStorageKey?: string;
}) {
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>(() =>
    loadChecks(checklistStorageKey)
  );
  const checkboxCounter = useRef(0);
  checkboxCounter.current = 0;

  const toggleCheck = (idx: number, defaultVal: boolean) => {
    setCheckedMap((prev) => {
      const current = prev[idx] ?? defaultVal;
      const next = { ...prev, [idx]: !current };
      if (checklistStorageKey) {
        try {
          localStorage.setItem(checklistStorageKey, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  const components = useMemo(
    () => ({
      table: ({ children }: { children?: React.ReactNode }) => (
        <div className="markdown-table-wrap">
          <table>{children}</table>
        </div>
      ),
      pre: ({ children }: { children?: React.ReactNode }) => <CodeBlock>{children}</CodeBlock>,
      input: (props: React.InputHTMLAttributes<HTMLInputElement>) => {
        if (props.type !== "checkbox") return <input {...props} />;
        const idx = checkboxCounter.current++;
        const defaultChecked = Boolean(props.checked);
        const isChecked = checkedMap[idx] ?? defaultChecked;
        return (
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => toggleCheck(idx, defaultChecked)}
            className="cursor-pointer"
          />
        );
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checkedMap, checklistStorageKey]
  );

  return (
    <div className="markdown-content prose prose-invert max-w-none">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
