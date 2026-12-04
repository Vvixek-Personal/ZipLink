import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Image as ImageIcon } from 'lucide-react';
import {
  parseMarkdownBlocks,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
} from '../utils/markdownParser.ts';

interface MarkdownPreviewProps {
  content: string;
  ariaLabel?: string;
}

const InlineNodes: React.FC<{ nodes: MarkdownInlineNode[] }> = ({ nodes }) => {
  return (
    <>
      {nodes.map((node, idx) => {
        switch (node.type) {
          case 'text':
            return <React.Fragment key={idx}>{node.text}</React.Fragment>;
          case 'code':
            return (
              <code
                key={idx}
                className="rounded-[5px] border border-[var(--line)] bg-[var(--soft)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--ink)]"
              >
                {node.text}
              </code>
            );
          case 'strong':
            return (
              <strong key={idx} className="font-semibold text-[var(--ink)]">
                <InlineNodes nodes={node.children} />
              </strong>
            );
          case 'em':
            return (
              <em key={idx} className="italic">
                <InlineNodes nodes={node.children} />
              </em>
            );
          case 'strike':
            return (
              <del key={idx} className="text-[var(--muted)] line-through">
                <InlineNodes nodes={node.children} />
              </del>
            );
          case 'link': {
            if (!node.isSafe) {
              return (
                <span key={idx} title="Unsafe link scheme blocked" className="text-[var(--muted)]">
                  <InlineNodes nodes={node.label} />
                </span>
              );
            }
            const isHash = node.href.startsWith('#');
            const isExternal = /^https?:\/\//i.test(node.href);
            return (
              <a
                key={idx}
                href={node.href}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                onClick={
                  isHash
                    ? (e) => {
                        const target = document.getElementById(node.href.slice(1));
                        if (target) {
                          e.preventDefault();
                          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                      }
                    : undefined
                }
                className="inline-flex items-baseline gap-0.5 font-medium text-[var(--blue-text)] underline decoration-[color-mix(in_srgb,var(--blue-text)_45%,transparent)] underline-offset-2 hover:decoration-[var(--blue-text)]"
              >
                <span>
                  <InlineNodes nodes={node.label} />
                </span>
                {isExternal && <ExternalLink className="inline h-3 w-3 shrink-0 self-center opacity-75" aria-hidden="true" />}
              </a>
            );
          }
          case 'image': {
            if (!node.isSafeExternal) {
              return (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--line)] bg-[var(--soft)] px-2 py-0.5 font-mono text-xs text-[var(--muted)]"
                >
                  <ImageIcon className="h-3 w-3" aria-hidden="true" />
                  <span>{node.alt || node.src}</span>
                </span>
              );
            }
            return (
              <img
                key={idx}
                src={node.src}
                alt={node.alt}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="my-2 max-h-[360px] rounded-[10px] border border-[var(--line)] object-contain"
              />
            );
          }
        }
      })}
    </>
  );
};

const CodeFenceBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--soft)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3.5 py-2">
        <span className="font-mono text-[11px] font-medium tracking-[0.04em] text-[var(--muted)]">
          {language || 'text'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--secondary)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[var(--green)]" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="max-h-[460px] overflow-auto px-4 py-3.5 font-mono text-[12.5px] leading-[1.6] text-[var(--ink)]">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const MarkdownBlock: React.FC<{ block: MarkdownBlockNode }> = ({ block }) => {
  switch (block.type) {
    case 'heading': {
      const headingClasses: Record<number, string> = {
        1: 'mt-2 mb-4 pb-2.5 border-b border-[var(--line)] text-[24px] font-bold tracking-[-0.03em] text-[var(--ink)]',
        2: 'mt-6 mb-3 pb-1.5 border-b border-[var(--line)] text-[19px] font-semibold tracking-[-0.025em] text-[var(--ink)]',
        3: 'mt-5 mb-2.5 text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink)]',
        4: 'mt-4 mb-2 text-[14.5px] font-semibold text-[var(--ink)]',
        5: 'mt-3.5 mb-1.5 text-[13px] font-semibold uppercase tracking-[0.04em] text-[var(--secondary)]',
        6: 'mt-3 mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]',
      };
      const cls = headingClasses[block.level];
      const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      return (
        <Tag id={block.id} className={cls}>
          <InlineNodes nodes={block.children} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p className="my-3 text-[14px] leading-[1.7] text-[var(--secondary)] whitespace-pre-line">
          <InlineNodes nodes={block.children} />
        </p>
      );
    case 'code':
      return <CodeFenceBlock language={block.language} code={block.code} />;
    case 'blockquote':
      return (
        <blockquote className="my-4 rounded-r-[10px] border-l border-[var(--line-strong)] bg-[var(--soft)] px-4 py-2.5 text-[13.5px] text-[var(--secondary)]">
          {block.blocks.map((child, idx) => (
            <MarkdownBlock key={idx} block={child} />
          ))}
        </blockquote>
      );
    case 'hr':
      return <hr className="my-6 border-0 border-t border-[var(--line)]" />;
    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      return (
        <ListTag
          start={block.ordered ? block.start : undefined}
          className={`my-3 space-y-1.5 pl-6 text-[14px] leading-[1.65] text-[var(--secondary)] ${
            block.ordered ? 'list-decimal' : 'list-disc'
          }`}
        >
          {block.items.map((item, idx) => (
            <li key={idx} className={item.checked !== null ? 'list-none -ml-5' : undefined}>
              <div className="flex items-start gap-2">
                {item.checked !== null && (
                  <input
                    type="checkbox"
                    checked={item.checked}
                    readOnly
                    aria-label={item.checked ? 'Completed task' : 'Pending task'}
                    className="mt-1 h-3.5 w-3.5 shrink-0 accent-[var(--green)] cursor-default"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <InlineNodes nodes={item.children} />
                  {item.subBlocks && item.subBlocks.length > 0 && (
                    <div className="mt-1">
                      {item.subBlocks.map((sub, sIdx) => (
                        <MarkdownBlock key={sIdx} block={sub} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ListTag>
      );
    }
    case 'table':
      return (
        <div className="my-4 overflow-x-auto rounded-[12px] border border-[var(--line)]">
          <table className="w-full border-collapse text-left text-[13px] tabular-nums">
            <thead className="bg-[var(--soft)] text-[var(--ink)]">
              <tr>
                {block.headers.map((header, hIdx) => {
                  const align = block.alignments[hIdx];
                  const alignClass =
                    align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
                  return (
                    <th
                      key={hIdx}
                      className={`border-b border-[var(--line)] px-3.5 py-2.5 font-semibold ${alignClass}`}
                    >
                      <InlineNodes nodes={header} />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] bg-[var(--surface)]">
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[var(--soft)]/60">
                  {row.map((cell, cIdx) => {
                    const align = block.alignments[cIdx];
                    const alignClass =
                      align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
                    return (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2 text-[var(--secondary)] ${alignClass}`}
                      >
                        <InlineNodes nodes={cell} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
};

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  content,
  ariaLabel = 'Rendered Markdown document',
}) => {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  if (!content.trim()) {
    return (
      <div
        data-testid="markdown-preview"
        aria-label={ariaLabel}
        className="flex min-h-[420px] items-center justify-center p-8 text-sm text-[var(--muted)]"
      >
        This Markdown file is empty.
      </div>
    );
  }

  return (
    <article
      data-testid="markdown-preview"
      aria-label={ariaLabel}
      className="min-h-[420px] max-h-[640px] overflow-y-auto bg-[var(--surface)] px-6 py-5 sm:px-8 sm:py-6"
    >
      <div className="mx-auto max-w-[760px]">
        {blocks.map((block, idx) => (
          <MarkdownBlock key={idx} block={block} />
        ))}
      </div>
    </article>
  );
};
