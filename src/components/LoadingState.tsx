"use client";

import { useEffect, useState } from 'react';

const chevron = Array.from({ length: 9 }, (_, i) => {
  const r = Math.floor(i / 3), c = i % 3;
  return (c + Math.abs(r - 1)) * 90;
});

const ORBIT_ORDER = [0, 1, 2, 5, 8, 7, 6, 3];
const orbit = Array.from({ length: 9 }, (_, i) => {
  const k = ORBIT_ORDER.indexOf(i);
  return k === -1 ? null : k * 110;
});

type GridPattern = { delays: (number | null)[]; dur: number; round: boolean };
export type LoadingVariant = 'Drive' | 'Dots' | 'Orbit' | 'Surfer';

const PATTERNS: Record<string, GridPattern> = {
  Drive: { delays: chevron, dur: 650, round: false },
  Dots: { delays: chevron, dur: 650, round: true },
  Orbit: { delays: orbit, dur: 950, round: false },
};

function LoaderGrid({ delays, dur, round }: GridPattern) {
  return (
    <span aria-hidden="true" className="grid shrink-0 grid-cols-[repeat(3,4px)] gap-[1.5px]">
      {delays.map((delay, index) => (
        <span
          key={index}
          className={`loading-state-pixel size-[4px] bg-[var(--ink)] ${round ? 'rounded-full' : 'rounded-[1px]'}`}
          style={{
            opacity: delay === null ? 0.07 : 0.15,
            animation: delay === null ? 'none' : `pixel-on ${dur}ms ease-in-out ${delay}ms infinite`,
          }}
        />
      ))}
    </span>
  );
}

function useElapsed() {
  const [ds, setDs] = useState(0);
  useEffect(() => {
    // Measure actual elapsed time so throttled/background tabs don't lose time.
    const start = performance.now();
    const timer = setInterval(() => setDs(Math.floor((performance.now() - start) / 100)), 100);
    return () => clearInterval(timer);
  }, []);
  const total = ds / 10;
  if (total < 60) return `${total.toFixed(1)}s`;
  return `${Math.floor(total / 60)}m ${(total % 60).toFixed(1)}s`;
}

export default function LoadingState({
  label,
  variant = 'Drive',
  videoSrc = 'https://95dnc2a95qgwt9ff.public.blob.vercel-storage.com/subway-surfers-min.mp4',
}: {
  label?: string;
  variant?: LoadingVariant;
  videoSrc?: string;
}) {
  const elapsed = useElapsed();
  const surfer = variant === 'Surfer';
  const resolvedLabel = label ?? (surfer ? 'Subway surfing' : 'Churning');
  const [videoOk, setVideoOk] = useState(true);
  useEffect(() => setVideoOk(true), [videoSrc]);
  const pattern = PATTERNS[variant] ?? PATTERNS.Drive;

  const labelEl = (
    <span className="loading-state-label bg-clip-text text-[13px] font-medium text-transparent">
      {resolvedLabel}
    </span>
  );
  // Keep the ticking timer out of the live region to avoid repeated announcements.
  const elapsedEl = (
    <span aria-hidden="true" className="font-mono text-[12px] text-[var(--muted)] tabular-nums">
      {elapsed}
    </span>
  );
  const status = (
    <div className="flex items-center gap-2.5">
      <LoaderGrid {...(surfer ? PATTERNS.Drive : pattern)} />
      <span role="status">{labelEl}</span>
      {elapsedEl}
    </div>
  );

  if (surfer) {
    return (
      <div className="loading-state flex w-fit flex-col items-start">
        {status}
        <div className="loading-state-video mt-2 w-56 overflow-hidden rounded-[10px]">
          <div className="relative aspect-video w-full bg-[var(--soft)]">
            {videoOk ? (
              <video
                src={videoSrc}
                autoPlay
                muted
                loop
                playsInline
                aria-hidden="true"
                onError={() => setVideoOk(false)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5">
                <LoaderGrid {...PATTERNS.Drive} />
                <span className="px-3 text-center font-mono text-[10px] text-[var(--muted)]">
                  Video unavailable
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return <div className="loading-state w-fit">{status}</div>;
}
