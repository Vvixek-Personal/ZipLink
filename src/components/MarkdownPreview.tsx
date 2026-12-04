import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, ImageOff } from 'lucide-react';
import type { ShareFileEntry } from '../shared/types.ts';
import {
  classifyMarkdownHref,
  parseMarkdown,
  resolveShareRelativePath,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
  type TableAlignment,
} from '../shared/markdownParser.ts';
import { SAFE_RASTER_IMAGE_EXT } from '../utils/qrShare.ts';

interface MarkdownPreviewProps {
  content: string;
  filePath?: string;
  shareId?: string;
  shareFiles?: ShareFileEntry[];
  onSelectShareFile?: (file: ShareFileEntry) => void;
  ariaLabel?: string;
}

async function copyCodeSnippet(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

const FencedCodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyCodeSnippet(code);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-[11px] border border-[var(--line)] bg-[var(--soft)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_65%,var(--soft))] px-3.5 py-1.5">
        <span className="font-mono text-[11px] font-medium text-[var(--muted)]">
          {language || 'text'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)]"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[var(--green)]" aria-hidden="true" />
              <span className="text-[var(--green)]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-[1.65] text-[var(--ink)]">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const SafeMarkdownImage: React.FC<{
  src: string;
  alt: string;
  title?: string;
  isInternal: boolean;
}> = ({ src, alt, title, isInternal }) => {
  const [broken, setBroken] = useState(false);

  if (broken) {
    return (
      <span className="my-2 inline-flex items-center gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--soft)] px-3 py-1.5 text-xs text-[var(--muted)]">
        <ImageOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{alt || 'Image unavailable'}</span>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      title={title}
      loading="lazy"
      referrerPolicy={isInternal ? undefined : 'no-referrer'}
      onError={() => setBroken(true)}
      className="my-3 max-h-[480px] max-w-full rounded-[10px] border border-[var(--line)] bg-[var(--soft)] object-contain"
    />
  );
};

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  content,
  filePath = 'README.md',
  shareId,
  shareFiles,
  onSelectShareFile,
  ariaLabel = 'Rendered Markdown preview',
}) => {
  const blocks = useMemo(() => parseMarkdown(content), [content]);

  const fileMap = useMemo(() => {
    const map = new Map<string, ShareFileEntry>();
    if (shareFiles) {
      for (const f of shareFiles) {
        map.set(f.relativePath, f);
      }
    }
    return map;
  }, [shareFiles]);

  const renderInlines = (nodes: MarkdownInlineNode[], keyPrefix: string): React.ReactNode =>
    nodes.map((node, idx) => {
      const key = `${keyPrefix}-${idx}`;
      switch (node.type) {
        case 'text':
          return <React.Fragment key={key}>{node.value}</React.Fragment>;
        case 'br':
          return <br key={key} />;
        case 'code':
          return (
            <code
              key={key}
              className="rounded-[5px] border border-[var(--line)] bg-[var(--soft)] px-1.5 py-0.5 font-mono text-[0.875em] text-[var(--ink)]"
            >
              {node.value}
            </code>
          );
        case 'strong':
          return (
            <strong key={key} className="font-semibold text-[var(--ink)]">
              {renderInlines(node.children, key)}
            </strong>
          );
        case 'em':
          return (
            <em key={key} className="italic">
              {renderInlines(node.children, key)}
            </em>
          );
        case 'del':
          return (
            <del key={key} className="text-[var(--muted)] line-through">
              {renderInlines(node.children, key)}
            </del>
          );
        case 'image': {
          const classified = classifyMarkdownHref(node.src);
          if (classified.kind === 'relative' && shareId) {
            const resolved = resolveShareRelativePath(filePath, classified.path);
            const entry = resolved ? fileMap.get(resolved) : undefined;
            if (entry && SAFE_RASTER_IMAGE_EXT.test(entry.relativePath)) {
              const imgUrl = `/api/shares/${encodeURIComponent(shareId)}/files/${encodeURIComponent(entry.id)}/image`;
              return (
                <SafeMarkdownImage
                  key={key}
                  src={imgUrl}
                  alt={node.alt}
                  title={node.title}
                  isInternal={true}
                />
              );
            }
          }
          if (classified.kind === 'external' && classified.href.startsWith('https://')) {
            return (
              <SafeMarkdownImage
                key={key}
                src={classified.href}
                alt={node.alt}
                title={node.title}
                isInternal={false}
              />
            );
          }
          return (
            <span
              key={key}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--line)] bg-[var(--soft)] px-2.5 py-1 text-xs text-[var(--muted)]"
            >
              <ImageOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{node.alt || node.src}</span>
            </span>
          );
        }
        case 'link': {
          const classified = classifyMarkdownHref(node.href);
          if (classified.kind === 'anchor') {
            return (
              <a
                key={key}
                href={classified.href}
                title={node.title}
                className="font-medium text-[var(--blue-text)] underline decoration-[var(--blue-border)] underline-offset-3 hover:decoration-[var(--blue-text)]"
              >
                {renderInlines(node.children, key)}
              </a>
            );
          }
          if (classified.kind === 'relative') {
            const resolved = resolveShareRelativePath(filePath, classified.path);
            const targetFile = resolved ? fileMap.get(resolved) : undefined;
            if (targetFile && onSelectShareFile) {
              return (
                <button
                  key={key}
                  type="button"
                  title={node.title || `Open ${targetFile.relativePath}`}
                  onClick={() => onSelectShareFile(targetFile)}
                  className="inline-flex items-center gap-1 font-medium text-[var(--blue-text)] underline decoration-[var(--blue-border)] underline-offset-3 hover:decoration-[var(--blue-text)]"
                >
                  <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{renderInlines(node.children, key)}</span>
                </button>
              );
            }
            return (
              <span
                key={key}
                title={resolved || classified.path}
                className="font-medium text-[var(--secondary)] underline decoration-dotted underline-offset-3"
              >
                {renderInlines(node.children, key)}
              </span>
            );
          }
          if (classified.kind === 'external') {
            return (
              <a
                key={key}
                href={classified.href}
                title={node.title}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-baseline gap-0.5 font-medium text-[var(--blue-text)] underline decoration-[var(--blue-border)] underline-offset-3 hover:decoration-[var(--blue-text)]"
              >
                <span>{renderInlines(node.children, key)}</span>
                <ExternalLink className="ml-0.5 inline h-3 w-3 shrink-0 self-center opacity-70" aria-hidden="true" />
              </a>
            );
          }
          // Unsafe protocol (javascript:, data:, vbscript:, etc.) neutralized as inert text
          return (
            <span key={key} className="text-[var(--muted)]">
              {renderInlines(node.children, key)}
            </span>
          );
        }
      }
    });

  const alignClass = (align: TableAlignment): string => {
    if (align === 'center') return 'text-center';
    if (align === 'right') return 'text-right';
    return 'text-left';
  };

  const renderBlock = (block: MarkdownBlockNode, idx: number, prefix = 'blk'): React.ReactNode => {
    const key = `${prefix}-${idx}`;
    switch (block.type) {
      case 'frontmatter':
        return (
          <div
            key={key}
            className="mb-5 rounded-[10px] border border-[var(--line)] bg-[var(--soft)] px-4 py-3 text-xs"
          >
            <div className="mb-2 font-mono text-[10px] font-semibold tracking-[0.09em] text-[var(--muted)] uppercase">
              Frontmatter
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {block.entries.map((entry, eIdx) => (
                <React.Fragment key={`${key}-fm-${eIdx}`}>
                  <dt className="font-mono font-semibold text-[var(--secondary)]">{entry.key}</dt>
                  <dd className="text-[var(--ink)] break-words">{entry.value}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        );

      case 'heading': {
        const headingStyles: Record<1 | 2 | 3 | 4 | 5 | 6, string> = {
          1: 'mt-6 mb-3 border-b border-[var(--line)] pb-2.5 text-[26px] font-bold tracking-[-0.035em] leading-[1.2] text-[var(--ink)] first:mt-0',
          2: 'mt-6 mb-2.5 border-b border-[var(--line)] pb-2 text-[20px] font-bold tracking-[-0.025em] leading-[1.28] text-[var(--ink)] first:mt-0',
          3: 'mt-5 mb-2 text-[16.5px] font-semibold tracking-[-0.015em] leading-[1.35] text-[var(--ink)] first:mt-0',
          4: 'mt-4 mb-1.5 text-[14.5px] font-semibold leading-[1.4] text-[var(--ink)] first:mt-0',
          5: 'mt-4 mb-1 text-[13.5px] font-semibold text-[var(--secondary)] first:mt-0',
          6: 'mt-3 mb-1 text-[12.5px] font-semibold uppercase tracking-[0.04em] text-[var(--muted)] first:mt-0',
        };
        const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
        return (
          <Tag key={key} id={block.id} className={headingStyles[block.level]}>
            {renderInlines(block.children, key)}
          </Tag>
        );
      }

      case 'paragraph':
        return (
          <p
            key={key}
            className="my-3 text-[14px] leading-[1.72] text-[var(--ink)] whitespace-pre-line break-words first:mt-0 last:mb-0"
          >
            {renderInlines(block.children, key)}
          </p>
        );

      case 'code':
        return <FencedCodeBlock key={key} language={block.language} code={block.code} />;

      case 'hr':
        return <hr key={key} className="my-6 border-0 border-t border-[var(--line)]" />;

      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="my-4 rounded-r-[9px] border-l-[3px] border-[var(--green)] bg-[color-mix(in_srgb,var(--soft)_75%,transparent)] py-2.5 pl-4 pr-3 text-[var(--secondary)]"
          >
            {block.blocks.map((b, bIdx) => renderBlock(b, bIdx, key))}
          </blockquote>
        );

      case 'list': {
        const ListTag = block.ordered ? 'ol' : 'ul';
        const hasTasks = block.items.some((item) => item.checked !== null);
        return (
          <ListTag
            key={key}
            start={block.ordered && block.start !== 1 ? block.start : undefined}
            className={`my-3 space-y-1.5 text-[14px] leading-[1.68] text-[var(--ink)] ${
              hasTasks
                ? 'list-none pl-1'
                : block.ordered
                  ? 'list-decimal pl-6'
                  : 'list-disc pl-6'
            }`}
          >
            {block.items.map((item, itemIdx) => (
              <li key={`${key}-item-${itemIdx}`} className="break-words">
                {item.checked !== null ? (
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      disabled
                      readOnly
                      aria-label={item.checked ? 'Completed task' : 'Incomplete task'}
                      className="mt-1.5 h-3.5 w-3.5 shrink-0 rounded accent-[var(--green)]"
                    />
                    <div className="min-w-0 flex-1">
                      <span className={item.checked ? 'text-[var(--muted)] line-through' : ''}>
                        {renderInlines(item.children, `${key}-item-${itemIdx}`)}
                      </span>
                      {item.sublists.map((sub, sIdx) =>
                        renderBlock(sub, sIdx, `${key}-sub-${itemIdx}`),
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <span>{renderInlines(item.children, `${key}-item-${itemIdx}`)}</span>
                    {item.sublists.map((sub, sIdx) =>
                      renderBlock(sub, sIdx, `${key}-sub-${itemIdx}`),
                    )}
                  </>
                )}
              </li>
            ))}
          </ListTag>
        );
      }

      case 'table':
        return (
          <div
            key={key}
            className="my-4 overflow-x-auto rounded-[10px] border border-[var(--line)]"
          >
            <table className="w-full border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[var(--line)] bg-[var(--soft)]">
                  {block.headers.map((headerCells, cIdx) => (
                    <th
                      key={`${key}-th-${cIdx}`}
                      className={`px-3.5 py-2.5 font-semibold text-[var(--ink)] ${alignClass(
                        block.alignments[cIdx] ?? null,
                      )}`}
                    >
                      {renderInlines(headerCells, `${key}-th-${cIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {block.rows.map((row, rIdx) => (
                  <tr
                    key={`${key}-tr-${rIdx}`}
                    className="bg-[var(--surface)] transition-colors hover:bg-[color-mix(in_srgb,var(--soft)_60%,var(--surface))]"
                  >
                    {row.map((cellNodes, cIdx) => (
                      <td
                        key={`${key}-td-${rIdx}-${cIdx}`}
                        className={`px-3.5 py-2 text-[var(--ink)] ${alignClass(
                          block.alignments[cIdx] ?? null,
                        )}`}
                      >
                        {renderInlines(cellNodes, `${key}-td-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  };

  if (blocks.length === 0) {
    return (
      <div
        data-testid="markdown-preview"
        aria-label={ariaLabel}
        className="p-8 text-sm italic text-[var(--muted)]"
      >
        Empty Markdown file.
      </div>
    );
  }

  return (
    <div
      data-testid="markdown-preview"
      aria-label={ariaLabel}
      className="max-h-[640px] min-h-[420px] overflow-y-auto px-6 py-6 sm:px-8"
    >
      <article className="mx-auto max-w-[820px]">
        {blocks.map((block, idx) => renderBlock(block, idx))}
      </article>
    </div>
  );
};
