import React, { useMemo, useState } from 'react';
import { Columns2, Rows3 } from 'lucide-react';
import { computeLineDiff } from '../shared/diff.ts';

export type DiffLayoutMode = 'unified' | 'split';

interface DiffViewerProps {
  leftLabel: string;
  rightLabel: string;
  leftText: string;
  rightText: string;
  defaultLayout?: DiffLayoutMode;
  maxHeightClass?: string;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({
  leftLabel,
  rightLabel,
  leftText,
  rightText,
  defaultLayout = 'unified',
  maxHeightClass = 'max-h-[560px]',
}) => {
  const [layout, setLayout] = useState<DiffLayoutMode>(defaultLayout);
  const diff = useMemo(() => computeLineDiff(leftText, rightText), [leftText, rightText]);

  return (
    <div className="divide-y divide-[var(--line)]">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--soft)] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <span className="text-[var(--muted)]">
            {leftLabel} → {rightLabel}
          </span>
          <span aria-hidden="true" className="text-[var(--line-strong)]">
            ·
          </span>
          <span className="font-semibold text-[var(--green)]">
            +{diff.addedCount} added
          </span>
          <span aria-hidden="true" className="text-[var(--line-strong)]">
            ·
          </span>
          <span className="font-semibold text-[var(--danger)]">
            -{diff.removedCount} removed
          </span>
        </div>

        <div
          role="group"
          aria-label="Diff layout mode"
          className="inline-flex items-center rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-0.5"
        >
          <button
            type="button"
            aria-pressed={layout === 'unified'}
            onClick={() => setLayout('unified')}
            className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              layout === 'unified'
                ? 'bg-[var(--green)] text-[var(--page)]'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Unified</span>
          </button>
          <button
            type="button"
            aria-pressed={layout === 'split'}
            onClick={() => setLayout('split')}
            className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              layout === 'split'
                ? 'bg-[var(--green)] text-[var(--page)]'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Side-by-side</span>
          </button>
        </div>
      </div>

      {!diff.hasChanges ? (
        <div className="p-8 text-center text-sm text-[var(--muted)]">
          No differences between {leftLabel.toLowerCase()} and {rightLabel.toLowerCase()}.
        </div>
      ) : layout === 'unified' ? (
        <div
          data-testid="diff-unified"
          className={`${maxHeightClass} overflow-auto bg-[var(--surface)] font-mono text-xs leading-relaxed`}
        >
          <table className="w-full border-collapse">
            <caption className="sr-only">
              Unified diff comparing {leftLabel} and {rightLabel}
            </caption>
            <tbody>
              {diff.lines.map((line, index) => {
                const rowClass =
                  line.type === 'add'
                    ? 'bg-emerald-50/90 text-emerald-950 dark:bg-emerald-950/45 dark:text-emerald-100'
                    : line.type === 'remove'
                      ? 'bg-rose-50/90 text-rose-950 dark:bg-rose-950/45 dark:text-rose-100'
                      : 'text-[var(--ink)]';
                const gutterClass =
                  line.type === 'add'
                    ? 'bg-emerald-100/75 text-emerald-900 dark:bg-emerald-950/75 dark:text-emerald-300'
                    : line.type === 'remove'
                      ? 'bg-rose-100/75 text-rose-900 dark:bg-rose-950/75 dark:text-rose-300'
                      : 'bg-[var(--soft)] text-[var(--muted)]';
                const marker = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';

                return (
                  <tr key={index} className={rowClass}>
                    <td
                      className={`w-11 select-none border-r border-[var(--line)] px-2 py-0.5 text-right tabular-nums ${gutterClass}`}
                    >
                      {line.oldLine ?? ''}
                    </td>
                    <td
                      className={`w-11 select-none border-r border-[var(--line)] px-2 py-0.5 text-right tabular-nums ${gutterClass}`}
                    >
                      {line.newLine ?? ''}
                    </td>
                    <td className="w-6 select-none px-2 py-0.5 text-center font-bold">
                      {marker}
                    </td>
                    <td className="whitespace-pre pr-4 py-0.5">{line.text || ' '}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          data-testid="diff-split"
          className={`${maxHeightClass} overflow-auto bg-[var(--surface)] font-mono text-xs leading-relaxed`}
        >
          <table className="w-full table-fixed border-collapse min-w-[680px]">
            <caption className="sr-only">
              Side-by-side diff comparing {leftLabel} and {rightLabel}
            </caption>
            <thead className="sticky top-0 z-10 border-b border-[var(--line)] bg-[var(--soft)] text-[11px] font-semibold text-[var(--muted)]">
              <tr>
                <th className="w-11 px-2 py-1.5 text-right border-r border-[var(--line)]">
                  Old
                </th>
                <th className="w-1/2 px-3 py-1.5 text-left border-r border-[var(--line)]">
                  {leftLabel}
                </th>
                <th className="w-11 px-2 py-1.5 text-right border-r border-[var(--line)]">
                  New
                </th>
                <th className="w-1/2 px-3 py-1.5 text-left">{rightLabel}</th>
              </tr>
            </thead>
            <tbody>
              {diff.sideBySide.map((row, idx) => {
                const leftBg =
                  row.left.type === 'remove'
                    ? 'bg-rose-50/90 text-rose-950 dark:bg-rose-950/45 dark:text-rose-100'
                    : row.left.type === 'empty'
                      ? 'bg-[var(--soft)]'
                      : 'text-[var(--ink)]';
                const rightBg =
                  row.right.type === 'add'
                    ? 'bg-emerald-50/90 text-emerald-950 dark:bg-emerald-950/45 dark:text-emerald-100'
                    : row.right.type === 'empty'
                      ? 'bg-[var(--soft)]'
                      : 'text-[var(--ink)]';

                return (
                  <tr key={idx} className="border-b border-[var(--line)]/60">
                    <td className="select-none border-r border-[var(--line)] bg-[var(--soft)] px-2 py-0.5 text-right tabular-nums text-[var(--muted)]">
                      {row.left.lineNumber ?? ''}
                    </td>
                    <td className={`overflow-x-auto whitespace-pre border-r border-[var(--line)] px-3 py-0.5 ${leftBg}`}>
                      {row.left.type === 'remove' ? `- ${row.left.text}` : row.left.text || ' '}
                    </td>
                    <td className="select-none border-r border-[var(--line)] bg-[var(--soft)] px-2 py-0.5 text-right tabular-nums text-[var(--muted)]">
                      {row.right.lineNumber ?? ''}
                    </td>
                    <td className={`overflow-x-auto whitespace-pre px-3 py-0.5 ${rightBg}`}>
                      {row.right.type === 'add' ? `+ ${row.right.text}` : row.right.text || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
