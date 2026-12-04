import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock3, Hourglass, TimerOff } from 'lucide-react';
import { motion } from 'motion/react';
import type { ExpiryOption } from '../shared/types.ts';
import {
  computeClockOffsetMs,
  computeExpiryCountdown,
  getExpiryLabel,
  resolveShareTimestamps,
} from '../shared/expiryTimer.ts';
import { formatUtcDate } from '../utils/fileTree.ts';

interface ExpiryTimerProps {
  expiresAt: string;
  expiresAtMs?: number | null;
  createdAt?: string | null;
  expiryOption?: ExpiryOption | null;
  serverNowMs?: number | null;
  variant?: 'card' | 'compact';
  onExpired?: () => void;
  actionSlot?: React.ReactNode;
}

export const ExpiryTimer: React.FC<ExpiryTimerProps> = ({
  expiresAt,
  expiresAtMs,
  createdAt,
  expiryOption,
  serverNowMs,
  variant = 'compact',
  onExpired,
  actionSlot,
}) => {
  const clockOffsetMs = useMemo(
    () => computeClockOffsetMs(serverNowMs, Date.now()),
    [serverNowMs],
  );

  const timestamps = useMemo(
    () =>
      resolveShareTimestamps({
        expiresAt,
        expiresAtMs,
        createdAt,
        expiryOption,
      }),
    [expiresAt, expiresAtMs, createdAt, expiryOption],
  );

  const [nowMs, setNowMs] = useState<number>(() => Date.now() + clockOffsetMs);
  const expiredNotifiedRef = useRef(false);

  useEffect(() => {
    setNowMs(Date.now() + clockOffsetMs);
    const id = window.setInterval(() => {
      setNowMs(Date.now() + clockOffsetMs);
    }, 1000);
    return () => window.clearInterval(id);
  }, [clockOffsetMs, timestamps.expiresAtMs]);

  const countdown = useMemo(
    () =>
      computeExpiryCountdown({
        expiresAtMs: timestamps.expiresAtMs,
        totalDurationMs: timestamps.totalDurationMs,
        nowMs,
      }),
    [timestamps.expiresAtMs, timestamps.totalDurationMs, nowMs],
  );

  useEffect(() => {
    if (countdown.isExpired && !expiredNotifiedRef.current) {
      expiredNotifiedRef.current = true;
      onExpired?.();
    } else if (!countdown.isExpired) {
      expiredNotifiedRef.current = false;
    }
  }, [countdown.isExpired, onExpired]);

  const windowLabel = getExpiryLabel(expiryOption);
  const expiresLabel = formatUtcDate(expiresAt);

  const tone = useMemo(() => {
    switch (countdown.urgency) {
      case 'expired':
        return {
          text: 'text-[var(--danger)]',
          bar: 'bg-[var(--danger)]',
          border: 'border-[color-mix(in_srgb,var(--danger)_35%,var(--line))]',
          bg: 'bg-[var(--danger-soft)]',
          label: 'Expired',
          Icon: TimerOff,
        };
      case 'critical':
        return {
          text: 'text-[var(--danger)]',
          bar: 'bg-[var(--danger)]',
          border: 'border-[color-mix(in_srgb,var(--danger)_30%,var(--line))]',
          bg: 'bg-[var(--danger-soft)]',
          label: 'Expiring soon',
          Icon: Hourglass,
        };
      case 'soon':
        return {
          text: 'text-[var(--amber)]',
          bar: 'bg-[var(--amber)]',
          border: 'border-[color-mix(in_srgb,var(--amber)_32%,var(--line))]',
          bg: 'bg-[var(--amber-soft)]',
          label: 'Under 6 hours left',
          Icon: Hourglass,
        };
      default:
        return {
          text: 'text-[var(--green)]',
          bar: 'bg-[var(--lime)]',
          border: 'border-[var(--line)]',
          bg: 'bg-[var(--soft)]',
          label: `Active (${windowLabel})`,
          Icon: Clock3,
        };
    }
  }, [countdown.urgency, windowLabel]);

  const StatusIcon = tone.Icon;
  const barScale = Math.max(0, Math.min(1, countdown.percentRemaining / 100));

  if (variant === 'card') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        data-testid="expiry-timer-card"
        data-urgency={countdown.urgency}
        className={`rounded-[14px] border ${tone.border} ${tone.bg} p-4 space-y-2.5`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
            <StatusIcon className={`h-4 w-4 shrink-0 ${tone.text}`} aria-hidden="true" />
            <span>Link active time</span>
            <span aria-hidden="true" className="text-[var(--muted)]">
              ·
            </span>
            <span className={`font-medium ${tone.text}`}>{tone.label}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!countdown.isExpired && actionSlot}
            <span
              data-testid="expiry-countdown-clock"
              aria-live="off"
              className={`font-mono text-sm sm:text-[15px] font-semibold tabular-nums tracking-[-0.02em] ${
                countdown.isExpired ? 'text-[var(--danger)]' : 'text-[var(--ink)]'
              }`}
            >
              {countdown.isExpired ? '00m 00s' : countdown.formattedClock}
            </span>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label="Share remaining time"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(countdown.percentRemaining)}
          className="h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--line-strong)_65%,transparent)]"
        >
          <div
            className={`h-full w-full origin-left rounded-full ${tone.bar} transition-transform duration-700 ease-out`}
            style={{ transform: `scaleX(${barScale})` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-[var(--muted)]">
          <span>
            {countdown.isExpired
              ? 'This link has reached its scheduled deletion time'
              : `Auto-deletes ${expiresLabel}`}
          </span>
          <span>{Math.round(countdown.percentRemaining)}% remaining</span>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      data-testid="expiry-timer-compact"
      data-urgency={countdown.urgency}
      className={`rounded-[13px] border ${tone.border} ${tone.bg} px-4 py-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <StatusIcon className={`h-3.5 w-3.5 shrink-0 ${tone.text}`} aria-hidden="true" />
            <span className={`font-semibold ${tone.text}`}>{tone.label}</span>
          </span>
          <span aria-hidden="true" className="hidden text-[var(--muted)] sm:inline">
            ·
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
            {countdown.isExpired ? 'Scheduled removal reached' : `Auto-deletes ${expiresLabel}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!countdown.isExpired && actionSlot}
          <span
            data-testid="expiry-countdown-clock"
            aria-live="off"
            className={`font-mono text-xs sm:text-[13px] font-semibold tabular-nums ${
              countdown.isExpired ? 'text-[var(--danger)]' : 'text-[var(--ink)]'
            }`}
          >
            {countdown.isExpired ? 'Expired (00m 00s)' : `${countdown.formattedClock} left`}
          </span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Share remaining lifetime"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(countdown.percentRemaining)}
        className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--line-strong)_65%,transparent)]"
      >
        <div
          className={`h-full w-full origin-left rounded-full ${tone.bar} transition-transform duration-700 ease-out`}
          style={{ transform: `scaleX(${barScale})` }}
        />
      </div>
    </motion.div>
  );
};
