// @ts-nocheck
"use client";
import * as React from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import JSZip from "jszip";
import QRCode from "qrcode";
import Markdown from "react-markdown";
import hljs from "highlight.js/lib/core";
import hljsBash from "highlight.js/lib/languages/bash";
import hljsCss from "highlight.js/lib/languages/css";
import hljsJavascript from "highlight.js/lib/languages/javascript";
import hljsJson from "highlight.js/lib/languages/json";
import hljsMarkdown from "highlight.js/lib/languages/markdown";
import hljsPython from "highlight.js/lib/languages/python";
import hljsTypescript from "highlight.js/lib/languages/typescript";
import hljsXml from "highlight.js/lib/languages/xml";
import {
  ArrowDownToLine as ArrowDownToLineIcon,
  ArrowLeft as ArrowLeftIcon,
  ArrowRight as ArrowRightIcon,
  ArrowUpRight as ArrowUpRightIcon,
  Check as CheckIcon,
  ChevronDown as ChevronDownIcon,
  ChevronRight as ChevronRightIcon,
  CircleQuestionMark as CircleQuestionMarkIcon,
  Clock3 as Clock3Icon,
  CloudUpload as CloudUploadIcon,
  CodeXml as CodeXmlIcon,
  Command as CommandIcon,
  Copy as CopyIcon,
  Download as DownloadIcon,
  Eye as EyeIcon,
  EyeOff as EyeOffIcon,
  FileArchive as FileArchiveIcon,
  FileCode2 as FileCode2Icon,
  File as FileIcon,
  FileJson2 as FileJson2Icon,
  FileText as FileTextIcon,
  FolderClosed as FolderClosedIcon,
  Folder as FolderIcon,
  FolderOpen as FolderOpenIcon,
  FolderPlus as FolderPlusIcon,
  GalleryHorizontalEnd as GalleryHorizontalEndIcon,
  GitCompareArrows as GitCompareArrowsIcon,
  Globe as GlobeIcon,
  Grid2x2 as Grid2x2Icon,
  Hourglass as HourglassIcon,
  Image as ImageIcon,
  Info as InfoIcon,
  Link2 as Link2Icon,
  LoaderCircle as LoaderCircleIcon,
  LockKeyhole as LockKeyholeIcon,
  Monitor as MonitorIcon,
  Moon as MoonIcon,
  PanelLeftClose as PanelLeftCloseIcon,
  PanelLeftOpen as PanelLeftOpenIcon,
  Plus as PlusIcon,
  QrCode as QrCodeIcon,
  RotateCcw as RotateCcwIcon,
  Save as SaveIcon,
  Search as SearchIcon,
  Share2 as Share2Icon,
  ShieldCheck as ShieldCheckIcon,
  Sun as SunIcon,
  TextWrap as TextWrapIcon,
  TimerOff as TimerOffIcon,
  TriangleAlert as TriangleAlertIcon,
  Upload as UploadIcon,
  X as XIcon,
} from "lucide-react";
import {
  CHUNK_BYTES,
  MAX_CHUNKS,
  createShare,
  getActiveShares,
  getShare,
  getShareChunk,
  uploadShareChunk,
} from "@/lib/shares";

function BrandMark({ size: e = 24, strokeWidth: t, ...n }) {
  return (
    <svg width={e} height={e} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...n}>
      <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.08c-3.1.67-3.75-1.32-3.75-1.32-.5-1.28-1.23-1.62-1.23-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15.99 1.7 2.6 1.21 3.23.93.1-.72.39-1.21.71-1.49-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.95 0 0 .94-.3 3.06 1.14a10.6 10.6 0 0 1 5.57 0c2.12-1.44 3.05-1.14 3.05-1.14.61 1.53.23 2.67.11 2.95.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.23-5.1 5.51.4.35.75 1.03.75 2.07v3.05c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
    </svg>
  );
}
var LogoMark = ({ small: e = !1 }) => (
    <svg width={e ? 25 : 35} height={e ? 27 : 37} viewBox="0 0 37 40" fill="none" aria-hidden="true">
      <path
        d="M15.5 1.6a4 4 0 0 1 4 0l14.2 8.2c2 1.2 2 4 0 5.2L18 24.1l-8.3-4.8 15.5-9L16 5 4.4 11.7 1.9 10.2z"
        fill="#3C6EFF"
      />
      <path
        d="m19 15.3 8.3 4.8-15.5 9L21 34.4l11.6-6.7 2.6 1.5-13.7 8a4 4 0 0 1-4 0L3.3 29c-2-1.2-2-4 0-5.2z"
        fill="#2457EB"
      />
      <path d="m4.4 11.7 11.6-6.8 9.2 5.4-11.7 6.8z" fill="#85A5FF" />
      <path d="m11.8 29.1 11.5-6.7 9.3 5.3L21 34.4z" fill="#6E94FF" />
    </svg>
  ),
  FlightArt = () => (
    <svg className="flight-art" viewBox="0 0 392 167" fill="none" aria-hidden="true">
      <defs>
        <pattern id="plane-dots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#9AACDA" opacity=".48" />
        </pattern>
        <radialGradient id="plane-mask">
          <stop offset="0" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </radialGradient>
        <mask id="dots-fade">
          <ellipse cx="262" cy="80" rx="170" ry="98" fill="url(#plane-mask)" />
        </mask>
        <linearGradient id="wing-a" x1="192" y1="57" x2="304" y2="91" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8AAEFF" />
          <stop offset="1" stopColor="#487DFA" />
        </linearGradient>
        <linearGradient id="wing-b" x1="257" y1="23" x2="303" y2="119" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5C8DFF" />
          <stop offset="1" stopColor="#3163E5" />
        </linearGradient>
        <filter id="plane-shadow" x="-25%" y="-25%" width="150%" height="170%">
          <feDropShadow dx="0" dy="9" stdDeviation="6" floodColor="#4465CA" floodOpacity=".14" />
        </filter>
      </defs>
      <rect width="392" height="167" fill="url(#plane-dots)" mask="url(#dots-fade)" />
      <path
        className="flight-trail"
        d="M10 115c25 23 81 14 101-11 17-22-13-45-27-25-19 27 52 69 130 11"
        stroke="#96ABE2"
        strokeWidth="1.8"
        strokeDasharray="5 6"
        strokeLinecap="round"
      />
      <g className="plane-float" filter="url(#plane-shadow)">
        <path d="M169 64 323 21 279 119 234 91 211 113 211 82z" fill="#4272EC" />
        <path d="m169 64 154-43-112 61z" fill="url(#wing-a)" />
        <path d="m211 82 112-61-96 67-16 25z" fill="#244DC4" />
        <path d="m211 113 16-25 15 7z" fill="#789CF7" />
        <path d="m227 88 96-67-44 98z" fill="url(#wing-b)" />
        <path d="m171 64 151-42M211 82l111-60M227 88l95-66" stroke="#BCD0FF" strokeWidth=".9" />
      </g>
      <g stroke="#96ACE1" strokeWidth="1.5">
        <path d="M121 34h7m-3.5-3.5v7M350 91h7m-3.5-3.5v7M185 133h5m-2.5-2.5v5" />
      </g>
      <circle cx="159" cy="25" r="2" fill="#B0C4F6" />
      <circle cx="335" cy="133" r="2.4" fill="#B7C9F3" />
    </svg>
  ),
  FolderArt = ({ image: e = !1 }) => (
    <svg className="folder-art" viewBox="0 0 224 145" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="folder-back" x1="54" y1="34" x2="158" y2="117" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6B9BFF" />
          <stop offset="1" stopColor="#3667ED" />
        </linearGradient>
        <linearGradient id="folder-front" x1="92" y1="69" x2="142" y2="131" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6E9DFF" />
          <stop offset=".53" stopColor="#5889FB" />
          <stop offset="1" stopColor="#366FEF" />
        </linearGradient>
        <linearGradient id="white-paper" x1="74" y1="21" x2="107" y2="99" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF" />
          <stop offset="1" stopColor="#E8F0FF" />
        </linearGradient>
        <linearGradient id="lavender-paper" x1="129" y1="19" x2="155" y2="88" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F1EBFF" />
          <stop offset="1" stopColor="#B3A1EC" />
        </linearGradient>
        <filter id="folder-sh">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <filter id="paper-sh" x="-25%" y="-20%" width="160%" height="155%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#3264BA" floodOpacity=".14" />
        </filter>
      </defs>
      <ellipse cx="113" cy="129" rx="62" ry="5" fill="#849CCC" opacity=".25" filter="url(#folder-sh)" />
      <g transform="rotate(-6 112 81)">
        <path
          d="M56 47q0-6 6-6h28l7 8h66q6 0 6 6v61q0 7-7 7H62q-6 0-6-7z"
          fill="url(#folder-back)"
          stroke="#457EEE"
          strokeWidth="1.1"
        />
        <g className="folder-papers" filter="url(#paper-sh)">
          <g transform="rotate(-14 90 60)">
            <rect x="70" y="27" width="51" height="72" rx="4" fill="url(#white-paper)" stroke="#BCCEF1" />
            <rect x="77" y="36" width="26" height="4.5" rx="2" fill="#9DB9EB" />
            <path d="M78 48h35m-35 6h30m-30 6h33" stroke="#B9CBE9" strokeWidth="2.5" strokeLinecap="round" />
          </g>
          <g transform="rotate(14 141 55)">
            <rect x="116" y="20" width="48" height="71" rx="4" fill="url(#lavender-paper)" stroke="#BBACE7" />
            <rect x="123" y="31" width="34" height="24" rx="2.4" fill="#D5C8F6" />
            <path d="m124 53 11-13 8 8 5-6 9 12z" fill="#A28ACF" />
            <circle cx="148" cy="36.5" r="3.2" fill="#F9F5FF" />
            <path d="M124 63h28m-28 6h16" stroke="#B6A4DB" strokeWidth="2.6" strokeLinecap="round" />
          </g>
          <g transform="rotate(-2 111 62)">
            <path d="M91 20q0-4 4-4h32l13 14v56H91z" fill="white" stroke="#C5D4EE" />
            <path d="M127 16v14h13" fill="#E2EBFA" stroke="#C5D4EE" />
            <rect x="98" y="32" width="26" height="15" rx="3.4" fill="#EAF0FF" />
            <text
              x="111"
              y="42.9"
              textAnchor="middle"
              fill="#4B75CE"
              fontSize="9"
              fontWeight="800"
              fontFamily="ui-monospace,monospace"
            >
              {e ? `IMG` : `ZIP`}
            </text>
            <path d="M99 55h31m-31 6h25" stroke="#D2DDED" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        </g>
        <path
          d="M46 70q-1-6 5-6h38q4 0 7 4l2 3h67q6 0 5 6l-6 42q-.5 6-7 6H61q-6 0-7-6z"
          fill="url(#folder-front)"
          stroke="#477BE8"
          strokeWidth="1.2"
        />
        <path d="M49 66h39q4 0 7 4l3 3h67" stroke="#A5C4FF" strokeWidth="2" strokeLinecap="round" />
        <path d="M60 120q-1 2 4 2h92q5 0 5-4" stroke="#376CD9" opacity=".36" strokeWidth="1.5" />
        <g
          transform="translate(92 85)"
          stroke="#E3EDFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 18H5a5 5 0 0 1-1-10 8 8 0 0 1 15-3 7 7 0 0 1 2 13h-3M12 21V10m-4 4 4-4 4 4" />
        </g>
      </g>
      <g fill="#7D9CF3">
        <path d="m42 31 1.5 4.5 4.5 1.5-4.5 1.5L42 43l-1.5-4.5-4.5-1.5 4.5-1.5z" />
        <path d="m188 76 1 3.5 3.5 1-3.5 1-1 3.5-1-3.5-3.5-1 3.5-1z" />
      </g>
      <circle cx="177" cy="29" r="2.2" fill="#B4A3EF" />
      <circle cx="37" cy="98" r="2" fill="#ADC5FB" />
    </svg>
  ),
  LockArt = () => (
    <svg viewBox="0 0 148 120" className="lock-art" fill="none" aria-hidden="true">
      <g transform="rotate(9 85 58)" strokeLinejoin="round">
        <path d="m58 52 42-17 26 15-42 19z" fill="#5967A3" stroke="#8794BF" />
        <path d="m58 52 26 17v42L58 94z" fill="#3D4A7B" stroke="#7B88B5" />
        <path d="m84 69 42-19v41l-42 20z" fill="#4C5A8E" stroke="#8896C1" />
        <path d="M73 52V38c0-9 4-17 12-21 10-5 18 0 18 10v13" stroke="#A4B1D3" strokeWidth="6" />
        <path d="M75 51V37c0-7 3-15 11-18 9-4 14-1 14 9v11" stroke="#697AA9" strokeWidth="2" />
        <path
          d="M106 72c-5 1-7 7-3 9l-2 7 7-3-2-6c4-4 4-9 0-7z"
          fill="#202E59"
          stroke="#7786B0"
          strokeWidth=".7"
        />
      </g>
      <g stroke="#7C8BB9" opacity=".7">
        <path d="M29 30h6m-3-3v6M130 29h5m-2.5-2.5v5M41 99h6m-3-3v6" />
      </g>
    </svg>
  );
function Modal({ open: e, title: t, subtitle: n, children: r, onClose: i, wide: a = !1 }) {
  let o = (0, React.useRef)(null),
    s = (0, React.useRef)(i);
  return (
    (s.current = i),
    (0, React.useEffect)(() => {
      if (!e) return;
      let t = document.activeElement,
        n = document.body.style.overflow;
      document.body.style.overflow = `hidden`;
      let r = setTimeout(() => o.current?.focus(), 30),
        i = (e) => {
          if ((e.key === `Escape` && s.current(), e.key !== `Tab`)) return;
          let t = o.current?.querySelectorAll(
            `button:not(:disabled), a[href], input, select, textarea, [tabindex="0"]`,
          );
          if (!t?.length) return;
          let n = t[0],
            r = t[t.length - 1];
          e.shiftKey && (document.activeElement === n || document.activeElement === o.current)
            ? (e.preventDefault(), r.focus())
            : e.shiftKey ||
              (document.activeElement !== r && document.activeElement !== o.current) ||
              (e.preventDefault(), n.focus());
        };
      return (
        window.addEventListener(`keydown`, i),
        () => {
          (clearTimeout(r),
            window.removeEventListener(`keydown`, i),
            (document.body.style.overflow = n),
            t?.focus());
        }
      );
    }, [e]),
    (
      <AnimatePresence>
        {e && (
          <motion.div
            className="modal-backdrop"
            initial={{
              opacity: 0,
            }}
            animate={{
              opacity: 1,
            }}
            exit={{
              opacity: 0,
            }}
            onMouseDown={(e) => {
              e.target === e.currentTarget && i();
            }}
          >
            <motion.div
              ref={o}
              className={`modal-panel ${a ? `modal-wide` : ``}`}
              role="dialog"
              aria-modal="true"
              aria-label={t}
              tabIndex={-1}
              initial={{
                opacity: 0,
                y: 18,
                scale: 0.98,
              }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
              }}
              exit={{
                opacity: 0,
                y: 8,
                scale: 0.98,
              }}
              transition={{
                duration: 0.22,
              }}
            >
              <div className="modal-heading">
                <div>
                  <h2>{t}</h2>
                  {n && <p>{n}</p>}
                </div>
                <button type="button" className="icon-button" onClick={i} aria-label="Close dialog">
                  <XIcon size={19} />
                </button>
              </div>
              {r}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    )
  );
}
var xf = Array.from(
    {
      length: 9,
    },
    (e, t) => {
      let n = Math.floor(t / 3);
      return ((t % 3) + Math.abs(n - 1)) * 90;
    },
  ),
  Sf = [0, 1, 2, 5, 8, 7, 6, 3],
  Cf = Array.from(
    {
      length: 9,
    },
    (e, t) => {
      let n = Sf.indexOf(t);
      return n === -1 ? null : n * 110;
    },
  ),
  wf = {
    Drive: {
      delays: xf,
      dur: 650,
      round: !1,
    },
    Dots: {
      delays: xf,
      dur: 650,
      round: !0,
    },
    Orbit: {
      delays: Cf,
      dur: 950,
      round: !1,
    },
  };
function Tf({ delays: e, dur: t, round: n }) {
  return (
    <span aria-hidden="true" className="grid shrink-0 grid-cols-[repeat(3,4px)] gap-[1.5px]">
      {e.map((e, r) => (
        <span
          className={`loading-state-pixel size-[4px] bg-[var(--ink)] ${n ? `rounded-full` : `rounded-[1px]`}`}
          style={{
            opacity: e === null ? 0.07 : 0.15,
            animation: e === null ? `none` : `pixel-on ${t}ms ease-in-out ${e}ms infinite`,
          }}
          key={r}
        />
      ))}
    </span>
  );
}
function Ef() {
  let [e, t] = (0, React.useState)(0);
  (0, React.useEffect)(() => {
    let e = performance.now(),
      n = setInterval(() => t(Math.floor((performance.now() - e) / 100)), 100);
    return () => clearInterval(n);
  }, []);
  let n = e / 10;
  return n < 60 ? `${n.toFixed(1)}s` : `${Math.floor(n / 60)}m ${(n % 60).toFixed(1)}s`;
}
function DriveVideo({
  label: e,
  variant: t = `Drive`,
  videoSrc: n = `https://95dnc2a95qgwt9ff.public.blob.vercel-storage.com/subway-surfers-min.mp4`,
}) {
  let r = Ef(),
    i = t === `Surfer`,
    a = e ?? (i ? `Subway surfing` : `Churning`),
    [o, s] = (0, React.useState)(!0);
  (0, React.useEffect)(() => s(!0), [n]);
  let c = wf[t] ?? wf.Drive,
    l = (
      <span className="loading-state-label bg-clip-text text-[13px] font-medium text-transparent">{a}</span>
    ),
    u = (
      <span aria-hidden="true" className="font-mono text-[12px] text-[var(--muted)] tabular-nums">
        {r}
      </span>
    ),
    d = (
      <div className="flex items-center gap-2.5">
        <Tf {...(i ? wf.Drive : c)} />
        <span role="status">{l}</span>
        {u}
      </div>
    );
  return i ? (
    <div className="loading-state flex w-fit flex-col items-start">
      {d}
      <div className="loading-state-video mt-2 w-56 overflow-hidden rounded-[10px]">
        <div className="relative aspect-video w-full bg-[var(--soft)]">
          {o ? (
            <video
              src={n}
              autoPlay={!0}
              muted={!0}
              loop={!0}
              playsInline={!0}
              aria-hidden="true"
              onError={() => s(!1)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5">
              <Tf {...wf.Drive} />
              <span className="px-3 text-center font-mono text-[10px] text-[var(--muted)]">
                Video unavailable
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  ) : (
    <div className="loading-state w-fit">{d}</div>
  );
}
function um(...e) {
  return twMerge(clsx(e));
}
function ShineBorder({
  borderWidth: e = 1,
  duration: t = 14,
  shineColor: n = `#000000`,
  className: r,
  style: i,
  ...a
}) {
  return (
    <div
      aria-hidden="true"
      style={{
        "--border-width": `${e}px`,
        "--duration": `${t}s`,
        backgroundImage: `radial-gradient(transparent,transparent, ${Array.isArray(n) ? n.join(`,`) : n},transparent,transparent)`,
        backgroundSize: `300% 300%`,
        mask: `linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)`,
        WebkitMask: `linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)`,
        WebkitMaskComposite: `xor`,
        maskComposite: `exclude`,
        padding: `var(--border-width)`,
        ...i,
      }}
      className={um(
        `motion-safe:animate-shine pointer-events-none absolute inset-0 size-full rounded-[inherit] will-change-[background-position]`,
        r,
      )}
      {...a}
    />
  );
}
var fm = {
    "24h": 864e5,
    "7d": 6048e5,
    "30d": 2592e6,
  },
  pm = {
    "24h": `24 hours`,
    "7d": `7 days`,
    "30d": `30 days`,
  };
function mm(e) {
  return e === `24h` || e === `7d` || e === `30d` ? fm[e] : fm[`7d`];
}
function hm(e) {
  return e === `24h` || e === `7d` || e === `30d` ? pm[e] : pm[`7d`];
}
function gm(e, t = Date.now()) {
  return typeof e != `number` || !Number.isFinite(e) ? 0 : e - t;
}
function _m(e) {
  let t =
      typeof e.expiresAtMs == `number` && Number.isFinite(e.expiresAtMs)
        ? e.expiresAtMs
        : Date.parse(e.expiresAt),
    n = Date.now() + mm(e.expiryOption),
    r = Number.isFinite(t) ? t : n,
    i = e.createdAt ? Date.parse(e.createdAt) : NaN,
    a = Number.isFinite(i) ? i : null,
    o = mm(e.expiryOption),
    s = a !== null && r > a ? r - a : null,
    c = s === null || (e.expiryOption && s > o) ? o : s;
  return {
    createdAtMs: a,
    expiresAtMs: r,
    totalDurationMs: Math.max(1e3, c),
  };
}
function vm(e) {
  return String(Math.max(0, Math.floor(e))).padStart(2, `0`);
}
function ym(e) {
  let t = e.nowMs ?? Date.now(),
    n = Number.isFinite(e.expiresAtMs) ? e.expiresAtMs : t,
    r = n - t,
    i = Math.max(0, r),
    a = i <= 0,
    o =
      typeof e.totalDurationMs == `number` && Number.isFinite(e.totalDurationMs) && e.totalDurationMs > 0
        ? e.totalDurationMs
        : Math.max(i, fm[`7d`]),
    s = a ? 0 : Math.max(0, Math.min(100, (i / o) * 100)),
    c = Math.ceil(i / 1e3),
    l = Math.floor(c / 86400),
    u = Math.floor((c % 86400) / 3600),
    d = Math.floor((c % 3600) / 60),
    f = c % 60,
    p = `normal`;
  a ? (p = `expired`) : i <= 9e5 ? (p = `critical`) : i <= 216e5 && (p = `soon`);
  let m;
  m =
    l > 0
      ? `${l}d ${vm(u)}h ${vm(d)}m ${vm(f)}s`
      : u > 0
        ? `${vm(u)}h ${vm(d)}m ${vm(f)}s`
        : `${vm(d)}m ${vm(f)}s`;
  let h;
  return (
    (h = a
      ? `Expired`
      : l >= 1
        ? `${l} ${l === 1 ? `day` : `days`} ${u}h left`
        : u >= 1
          ? `${u}h ${d}m left`
          : d >= 1
            ? `${d}m ${f}s left`
            : `${f}s left`),
    {
      expiresAtMs: n,
      totalDurationMs: o,
      remainingMs: i,
      percentRemaining: s,
      days: l,
      hours: u,
      minutes: d,
      seconds: f,
      isExpired: a,
      urgency: p,
      formattedClock: m,
      formattedSummary: h,
    }
  );
}
function bm(e) {
  let t = new Date(e);
  return Number.isNaN(t.getTime())
    ? e
    : t.toLocaleString(void 0, {
        year: `numeric`,
        month: `short`,
        day: `numeric`,
        hour: `2-digit`,
        minute: `2-digit`,
      });
}
var ExpiryCountdown = ({
  expiresAt: e,
  expiresAtMs: t,
  createdAt: n,
  expiryOption: r,
  serverNowMs: i,
  variant: a = `compact`,
  onExpired: o,
  actionSlot: s,
}) => {
  let c = (0, React.useMemo)(() => gm(i, Date.now()), [i]),
    l = (0, React.useMemo)(
      () =>
        _m({
          expiresAt: e,
          expiresAtMs: t,
          createdAt: n,
          expiryOption: r,
        }),
      [e, t, n, r],
    ),
    [u, d] = (0, React.useState)(() => Date.now() + c),
    f = (0, React.useRef)(!1);
  (0, React.useEffect)(() => {
    d(Date.now() + c);
    let e = window.setInterval(() => {
      d(Date.now() + c);
    }, 1e3);
    return () => window.clearInterval(e);
  }, [c, l.expiresAtMs]);
  let p = (0, React.useMemo)(
    () =>
      ym({
        expiresAtMs: l.expiresAtMs,
        totalDurationMs: l.totalDurationMs,
        nowMs: u,
      }),
    [l.expiresAtMs, l.totalDurationMs, u],
  );
  (0, React.useEffect)(() => {
    p.isExpired && !f.current ? ((f.current = !0), o?.()) : p.isExpired || (f.current = !1);
  }, [p.isExpired, o]);
  let m = hm(r),
    h = bm(e),
    g = (0, React.useMemo)(() => {
      switch (p.urgency) {
        case `expired`:
          return {
            text: `text-[var(--danger)]`,
            bar: `bg-[var(--danger)]`,
            border: `border-[color-mix(in_srgb,var(--danger)_35%,var(--line))]`,
            bg: `bg-[var(--danger-soft)]`,
            label: `Expired`,
            Icon: TimerOffIcon,
          };
        case `critical`:
          return {
            text: `text-[var(--danger)]`,
            bar: `bg-[var(--danger)]`,
            border: `border-[color-mix(in_srgb,var(--danger)_30%,var(--line))]`,
            bg: `bg-[var(--danger-soft)]`,
            label: `Expiring soon`,
            Icon: HourglassIcon,
          };
        case `soon`:
          return {
            text: `text-[var(--amber)]`,
            bar: `bg-[var(--amber)]`,
            border: `border-[color-mix(in_srgb,var(--amber)_32%,var(--line))]`,
            bg: `bg-[var(--amber-soft)]`,
            label: `Under 6 hours left`,
            Icon: HourglassIcon,
          };
        default:
          return {
            text: `text-[var(--green)]`,
            bar: `bg-[var(--lime)]`,
            border: `border-[var(--line)]`,
            bg: `bg-[var(--soft)]`,
            label: `Active (${m})`,
            Icon: Clock3Icon,
          };
      }
    }, [p.urgency, m]),
    Cmp = g.Icon,
    v = Math.max(0, Math.min(1, p.percentRemaining / 100));
  return a === `card` ? (
    <motion.div
      initial={{
        opacity: 0,
        y: 6,
      }}
      animate={{
        opacity: 1,
        y: 0,
      }}
      transition={{
        duration: 0.28,
        ease: [0.16, 1, 0.3, 1],
      }}
      data-testid="expiry-timer-card"
      data-urgency={p.urgency}
      className={`rounded-[14px] border ${g.border} ${g.bg} p-4 space-y-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
          <Cmp className={`h-4 w-4 shrink-0 ${g.text}`} aria-hidden="true" />
          <span>Link active time</span>
          <span aria-hidden="true" className="text-[var(--muted)]">
            ·
          </span>
          <span className={`font-medium ${g.text}`}>{g.label}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!p.isExpired && s}
          <span
            data-testid="expiry-countdown-clock"
            aria-live="off"
            className={`font-mono text-sm sm:text-[15px] font-semibold tabular-nums tracking-[-0.02em] ${p.isExpired ? `text-[var(--danger)]` : `text-[var(--ink)]`}`}
          >
            {p.isExpired ? `00m 00s` : p.formattedClock}
          </span>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Share remaining time"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p.percentRemaining)}
        className="h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--line-strong)_65%,transparent)]"
      >
        <div
          className={`h-full w-full origin-left rounded-full ${g.bar} transition-transform duration-700 ease-out`}
          style={{
            transform: `scaleX(${v})`,
          }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-[var(--muted)]">
        <span>{p.isExpired ? `This link has reached its scheduled deletion time` : `Auto-deletes ${h}`}</span>
        <span>{Math.round(p.percentRemaining)}% remaining</span>
      </div>
    </motion.div>
  ) : (
    <motion.div
      initial={{
        opacity: 0,
        y: 4,
      }}
      animate={{
        opacity: 1,
        y: 0,
      }}
      transition={{
        duration: 0.24,
        ease: [0.16, 1, 0.3, 1],
      }}
      data-testid="expiry-timer-compact"
      data-urgency={p.urgency}
      className={`rounded-[13px] border ${g.border} ${g.bg} px-4 py-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <Cmp className={`h-3.5 w-3.5 shrink-0 ${g.text}`} aria-hidden="true" />
            <span className={`font-semibold ${g.text}`}>{g.label}</span>
          </span>
          <span aria-hidden="true" className="hidden text-[var(--muted)] sm:inline">
            ·
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
            {p.isExpired ? `Scheduled removal reached` : `Auto-deletes ${h}`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!p.isExpired && s}
          <span
            data-testid="expiry-countdown-clock"
            aria-live="off"
            className={`font-mono text-xs sm:text-[13px] font-semibold tabular-nums ${p.isExpired ? `text-[var(--danger)]` : `text-[var(--ink)]`}`}
          >
            {p.isExpired ? `Expired (00m 00s)` : `${p.formattedClock} left`}
          </span>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Share remaining lifetime"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p.percentRemaining)}
        className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--line-strong)_65%,transparent)]"
      >
        <div
          className={`h-full w-full origin-left rounded-full ${g.bar} transition-transform duration-700 ease-out`}
          style={{
            transform: `scaleX(${v})`,
          }}
        />
      </div>
    </motion.div>
  );
};
var _W = 157286400,
  vW = CHUNK_BYTES,
  yW = MAX_CHUNKS,
  bW = /^[A-Za-z0-9_-]{16,64}$/,
  xW =
    /\.(txt|md|mdx|json|js|jsx|ts|tsx|css|scss|html|xml|svg|yml|yaml|py|sh|toml|sql|csv|gitignore|env|lock|rs|go|java|c|cpp|h)$/i;
function SW(e) {
  return e
    ? e < 1024
      ? `${e} B`
      : e < 1048576
        ? `${(e / 1024).toFixed(+(e < 10240))} KB`
        : `${(e / 1024 / 1024).toFixed(1)} MB`
    : `0 KB`;
}
function CW(e) {
  let t = Math.ceil((e - Date.now()) / 36e5);
  return t <= 0 ? `Expired` : t < 24 ? `${t}h left` : `${Math.ceil(t / 24)} days left`;
}
function wW(e) {
  return xW.test(e) || /(^|\/)(README|LICENSE|Dockerfile|Makefile|\.gitignore|\.env)$/i.test(e);
}
function TW(e) {
  let t = ``;
  for (let n = 0; n < e.length; n += 8192) t += String.fromCharCode(...e.subarray(n, n + 8192));
  return btoa(t);
}
function EW(e) {
  return Uint8Array.from(atob(e), (e) => e.charCodeAt(0));
}
function DW(e) {
  return e.buffer.slice(e.byteOffset, e.byteOffset + e.byteLength);
}
function OW() {
  return TW(crypto.getRandomValues(new Uint8Array(18)))
    .replace(/\+/g, `-`)
    .replace(/\//g, `_`)
    .replace(/=+$/, ``);
}
function kW() {
  if (typeof window > `u`) return ``;
  let { protocol, hostname, port } = window.location;
  // AI Studio developer previews (ais-dev-*) are private; share links should use the public app (ais-pre-*).
  let host = hostname.startsWith(`ais-dev-`) && hostname.endsWith(`.run.app`) ? hostname.replace(/^ais-dev-/, `ais-pre-`) : hostname;
  return `${protocol}//${host}${port ? `:${port}` : ``}`;
}
function AW(e) {
  return `${kW()}/s/${encodeURIComponent(e)}`;
}
async function jW(e, t) {
  let n = await crypto.subtle.importKey(`raw`, new TextEncoder().encode(e), `PBKDF2`, !1, [`deriveKey`]);
  return crypto.subtle.deriveKey(
    {
      name: `PBKDF2`,
      salt: DW(t),
      iterations: 15e4,
      hash: `SHA-256`,
    },
    n,
    {
      name: `AES-GCM`,
      length: 256,
    },
    !1,
    [`encrypt`, `decrypt`],
  );
}
function MW(e) {
  return (
    !e.startsWith(`/`) &&
    !e.startsWith(`\\`) &&
    !e.includes(`\0`) &&
    !e.split(/[\\/]/).includes(`..`) &&
    !/^[A-Za-z]:/.test(e)
  );
}
function NW(e) {
  return (
    {
      png: `image/png`,
      jpg: `image/jpeg`,
      jpeg: `image/jpeg`,
      webp: `image/webp`,
      gif: `image/gif`,
      avif: `image/avif`,
      pdf: `application/pdf`,
    }[e.split(`.`).pop()?.toLowerCase() || ``] || `application/octet-stream`
  );
}
async function PW(e) {
  let t = await JSZip.loadAsync(await e.arrayBuffer()),
    n = Object.values(t.files).filter((e) => !e.dir && !e.name.startsWith(`__MACOSX/`));
  if (n.length > 500) throw Error(`This archive has more than 500 files. Please choose a smaller archive.`);
  let r = 0,
    i = [];
  for (let e of n) {
    if (!MW(e.unsafeOriginalName || e.name)) throw Error(`This archive contains an unsafe file path.`);
    let t = e._data?.uncompressedSize || 0;
    if (r + t > _W) throw Error(`The extracted archive exceeds the 150 MB safety limit.`);
    let n = await new Promise((t, n) => {
      let i = [],
        a = 0,
        o = e.internalStream(`uint8array`);
      o.on(`data`, (e) => {
        ((a += e.length),
          r + a > _W
            ? (o.pause(), n(Error(`The extracted archive exceeds the 150 MB safety limit.`)))
            : i.push(e));
      })
        .on(`error`, n)
        .on(`end`, () => {
          let e = new Uint8Array(a),
            n = 0;
          for (let t of i) (e.set(t, n), (n += t.length));
          t(e);
        })
        .resume();
    });
    if (((r += n.length), r > _W)) throw Error(`The extracted archive exceeds the 150 MB safety limit.`);
    let a = new Blob([DW(n)], {
      type: NW(e.name),
    });
    i.push({
      path: e.name,
      blob: a,
      original: a,
    });
  }
  return i.sort((e, t) => e.path.localeCompare(t.path));
}
async function FW(e) {
  if (!e.length) throw Error(`Choose at least one file to get started.`);
  if (e.reduce((e, t) => e + t.size, 0) > 52428800)
    throw Error(`Your selection is larger than 50 MB. Choose smaller files and try again.`);
  if (e.length === 1 && /\.zip$/i.test(e[0].name))
    return {
      files: await PW(e[0]),
      rawZipBlob: e[0],
    };
  if (e.length > 500) throw Error(`You can include up to 500 files in a share.`);
  let t = new Set();
  return {
    files: await Promise.all(
      e.map(async (e) => {
        let n = e.webkitRelativePath || e.name;
        if (!MW(n)) throw Error(`This selection contains an unsafe file path.`);
        if (t.has(n))
          throw Error(`Two files have the same name. Put them in separate folders before sharing.`);
        if ((t.add(n), /\.pdf$/i.test(n) && (await e.slice(0, 5).text()) !== `%PDF-`))
          throw Error(`${e.name} is not a valid PDF document. Please choose the original PDF.`);
        return {
          path: n,
          blob: e,
          original: e,
        };
      }),
    ),
  };
}
async function IW(e) {
  let t = Array.from(e.items)
    .filter((e) => e.kind === `file`)
    .map((e) => e.webkitGetAsEntry?.());
  if (!t.some((e) => e?.isDirectory)) return Array.from(e.files);
  let n = [],
    r = async (e, t = ``) => {
      let i = `${t}${e.name}`;
      if (e.isFile) {
        let t = await new Promise((t, n) => e.file(t, n));
        if (
          (Object.defineProperty(t, "webkitRelativePath", {
            value: i,
          }),
          n.push(t),
          n.length > 500)
        )
          throw Error(`Folders can include up to 500 files per share.`);
      } else if (e.isDirectory) {
        let t = e.createReader(),
          n;
        do {
          n = await new Promise((e, n) => t.readEntries(e, n));
          for (let e of n) await r(e, `${i}/`);
        } while (n.length);
      }
    };
  for (let e of t) e && (await r(e));
  return n;
}
async function LW(e) {
  let t = new JSZip();
  for (let n of e) t.file(n.path, await n.blob.arrayBuffer());
  return t.generateAsync({
    type: `blob`,
    compression: `DEFLATE`,
    compressionOptions: {
      level: 6,
    },
  });
}
function RW(e) {
  return e <= 1 ? `24h` : e >= 30 ? `30d` : `7d`;
}
function zW(e) {
  return e.length > 0 && e.every((e) => /\.(png|jpe?g|gif|webp|avif)$/i.test(e.path))
    ? `images`
    : e.length === 1 && /\.pdf$/i.test(e[0].path)
      ? `document`
      : `archive`;
}
async function BW(e) {
  let { files: t, name: n, days: r, password: i, rawZipBlob: a, onProgress: o } = e;
  if (!t.length) throw Error(`Choose at least one file to share.`);
  let s = (n.trim() || `shared-files.zip`).slice(0, 255),
    c = t.reduce((e, t) => e + t.blob.size, 0);
  o?.(a ? `Preparing archive...` : `Compressing files...`);
  let l = a ?? (await LW(t)),
    u = new Uint8Array(await l.arrayBuffer()),
    d = !1,
    f = ``,
    p = ``;
  if (i) {
    o?.(`Encrypting archive...`);
    let e = crypto.getRandomValues(new Uint8Array(16)),
      t = crypto.getRandomValues(new Uint8Array(12)),
      n = await jW(i, e),
      r = await crypto.subtle.encrypt({ name: `AES-GCM`, iv: t }, n, DW(u));
    ((u = new Uint8Array(r)), (d = !0), (f = TW(e)), (p = TW(t)));
  }
  if (u.byteLength > 52428800) throw Error(`The compressed share exceeds the 50 MB upload limit.`);
  let m = Math.max(1, Math.ceil(u.byteLength / vW));
  if (m > yW) throw Error(`This share is too large. Please upload a smaller archive.`);
  let g = r <= 1 ? 1 : r >= 30 ? 30 : 7,
    b = zW(t);
  o?.(`Creating share...`);
  let created;
  try {
    created = await createShare({
      name: s,
      kind: b,
      days: g,
      fileCount: t.length,
      totalSizeBytes: c,
      compressedSizeBytes: u.byteLength,
      chunkCount: m,
      isPasswordProtected: d,
      salt: f,
      iv: p,
    });
  } catch (e) {
    throw e instanceof Error ? e : Error(`Could not create the share. Please try again.`);
  }
  let h = created.shareId,
    x = 0;
  try {
    for (let e = 0; e < m; e += 3) {
      let t = Array.from({ length: Math.min(3, m - e) }, (t, n) => e + n);
      await Promise.all(
        t.map(async (e) => {
          let t = u.subarray(e * vW, Math.min(u.byteLength, (e + 1) * vW));
          await uploadShareChunk(h, e, t);
          x += 1;
          let n = Math.round((x / m) * 100);
          o?.(m > 1 ? `Uploading (${n}%)...` : `Uploading...`);
        }),
      );
    }
  } catch (e) {
    // Incomplete shares cannot be deleted from the client; they are unreadable and expire on schedule.
    throw e instanceof Error ? e : Error(`Upload failed. Please try again.`);
  }
  return {
    shareId: h,
    manageToken: created.manageToken,
    name: s,
    kind: b,
    createdAtMs: created.createdAtMs,
    expiresAtMs: created.expiresAtMs,
    expiryOption: created.expiryOption,
    serverNowMs: created.serverNowMs,
    fileCount: t.length,
    totalSizeBytes: c,
    compressedSizeBytes: u.byteLength,
    chunkCount: m,
    isPasswordProtected: d,
    salt: f,
    iv: p,
    shareUrl: AW(h),
  };
}
async function VW(e) {
  if (!bW.test(e)) throw Error(`This share link is not valid.`);
  let r = await getShare(e);
  if (!Number.isFinite(r.expiresAtMs) || r.expiresAtMs <= r.serverNowMs)
    throw Error(`This share link has expired. Ask the sender for a fresh link.`);
  return {
    shareId: String(r.shareId || e),
    name: String(r.name || `shared-files.zip`),
    kind: r.kind === `images` || r.kind === `document` || r.kind === `archive` ? r.kind : `archive`,
    createdAtMs: r.createdAtMs,
    expiresAtMs: r.expiresAtMs,
    serverNowMs: r.serverNowMs,
    expiryOption: r.expiryOption === `24h` || r.expiryOption === `30d` ? r.expiryOption : `7d`,
    fileCount: Number(r.fileCount || 1),
    totalSizeBytes: Number(r.totalSizeBytes || 0),
    compressedSizeBytes: Number(r.compressedSizeBytes || 0),
    chunkCount: Number(r.chunkCount || 1),
    isPasswordProtected: !!r.isPasswordProtected,
    salt: String(r.salt || ``),
    iv: String(r.iv || ``),
    shareUrl: AW(e),
  };
}
async function HW(e) {
  let { record: t, password: n = ``, onProgress: r } = e;
  if (t.expiresAtMs <= Date.now() + (t.serverNowMs ? t.serverNowMs - Date.now() : 0))
    throw Error(`This share link has expired. Ask the sender for a fresh link.`);
  if (t.isPasswordProtected && !n) throw Error(`Enter the password to unlock this share.`);
  let i = Math.max(1, t.chunkCount),
    a = Array(i),
    o = 0;
  for (let e = 0; e < i; e += 4) {
    let n = Array.from({ length: Math.min(4, i - e) }, (t, n) => e + n);
    await Promise.all(
      n.map(async (e) => {
        a[e] = await getShareChunk(t.shareId, e);
        o += 1;
        let s = Math.round((o / i) * 100);
        r?.(i > 1 ? `Downloading (${s}%)...` : `Downloading...`);
      }),
    );
  }
  let s = a.reduce((e, t) => e + t.byteLength, 0),
    c = new Uint8Array(s),
    l = 0;
  for (let e of a) (c.set(e, l), (l += e.byteLength));
  let u;
  if (t.isPasswordProtected) {
    r?.(`Decrypting files...`);
    try {
      let e = await jW(n, EW(t.salt)),
        r = await crypto.subtle.decrypt({ name: `AES-GCM`, iv: DW(EW(t.iv)) }, e, DW(c));
      u = new Blob([r], { type: `application/zip` });
    } catch {
      throw Error(`That password did not work. Please try again.`);
    }
  } else u = new Blob([DW(c)], { type: `application/zip` });
  return (r?.(`Unpacking files...`), PW(u));
}

const SAVED_SHARES_KEY = `ziplink-shares`;
function loadSavedShares() {
  try {
    let e = JSON.parse(localStorage.getItem(SAVED_SHARES_KEY) || `[]`);
    return Array.isArray(e) ? e.filter((e) => e && typeof e.shareId === `string`) : [];
  } catch {
    return [];
  }
}
function writeSavedShares(e) {
  try {
    localStorage.setItem(SAVED_SHARES_KEY, JSON.stringify(e.slice(0, 100)));
  } catch {}
}
function saveShare(e) {
  let t = loadSavedShares().filter((t) => t.shareId !== e.shareId);
  (t.unshift({ shareId: e.shareId, manageToken: e.manageToken || ``, expiresAtMs: e.expiresAtMs }),
    writeSavedShares(t));
}
function forgetShare(e) {
  writeSavedShares(loadSavedShares().filter((t) => t.shareId !== e));
}
function formatExactTime(e) {
  return new Date(e).toLocaleString(void 0, {
    weekday: `short`,
    year: `numeric`,
    month: `short`,
    day: `numeric`,
    hour: `2-digit`,
    minute: `2-digit`,
    second: `2-digit`,
    timeZoneName: `short`,
  });
}

function UW(e, t) {
  let n = URL.createObjectURL(e),
    r = document.createElement(`a`);
  ((r.href = n), (r.download = t), r.click(), setTimeout(() => URL.revokeObjectURL(n), 1e4));
}
async function WW(e) {
  try {
    await navigator.clipboard.writeText(e);
  } catch {
    let t = document.createElement(`textarea`);
    ((t.value = e),
      (t.style.position = `fixed`),
      (t.style.opacity = `0`),
      document.body.appendChild(t),
      t.select());
    let n = document.execCommand(`copy`);
    if ((t.remove(), !n)) throw Error(`Clipboard access was blocked. Please copy the link manually.`);
  }
}
async function GW(e, t) {
  let n = 524288,
    r = new TextEncoder(),
    i = [],
    a = [],
    o = (e) => e.replace(/[\r\n]/g, ` `).replace(/`/g, "\\`"),
    s = (e) => {
      let t = r.encode(e).length;
      return t > n ? !1 : (i.push(e), (n -= t), !0);
    };
  s(`# ${o(t)}\n\nGenerated by ZipLink. ${e.length} files.\n\n## File tree\n`);
  for (let t of e) if (!s(`- \`${o(t.path)}\` (${SW(t.blob.size)})\n`)) break;
  for (let t of e) {
    if (!wW(t.path) || t.blob.size > n) {
      a.push({
        path: t.path,
        reason: wW(t.path) ? `Context size budget` : `Binary or unsupported text format`,
      });
      continue;
    }
    let e = await t.blob.text(),
      r = 2;
    for (let t of e.matchAll(/`+/g)) r = Math.max(r, t[0].length);
    let i = "`".repeat(r + 1);
    s(`\n\n## ${o(t.path)}\n\n${i}\n${e}\n${i}\n`) ||
      a.push({
        path: t.path,
        reason: `Context size budget`,
      });
  }
  if (
    a.length &&
    s(`

## Omitted files
`)
  ) {
    for (let e of a) if (!s(`- \`${o(e.path)}\`: ${e.reason}\n`)) break;
  }
  return i.join(``);
}
async function KW(e, t) {
  let n = e.trim().match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  if (!n) throw Error(`Enter a public repository URL, such as https://github.com/owner/repository.`);
  let [, r, i] = n;
  t(`Downloading repository from GitHub...`);
  try {
    let n = await fetch(`/api/github/fetch-zip`, {
      method: `POST`,
      headers: {
        "Content-Type": `application/json`,
      },
      body: JSON.stringify({
        url: e.trim(),
      }),
    });
    if (n.ok) {
      let e = await n.blob();
      return (
        t(`Unpacking repository...`),
        {
          files: await PW(e),
          name: `${i}.zip`,
          rawZipBlob: e,
        }
      );
    }
    if ([400, 404, 413, 429].includes(n.status)) {
      let e = await n.json().catch(() => null);
      throw Error(e?.error || `Could not import this repository.`);
    }
  } catch (e) {
    if (e instanceof Error && !/fetch|network/i.test(e.message)) throw e;
  }
  let a = {
      Accept: `application/vnd.github+json`,
      "X-GitHub-Api-Version": `2022-11-28`,
    },
    o = async (e) => {
      let t = await fetch(`https://api.github.com/repos/${r}/${i}${e}`, {
        headers: a,
      });
      if (!t.ok)
        throw Error(
          t.status === 403
            ? `GitHub rate limit reached. Try again later, or upload a downloaded ZIP.`
            : `Could not read this repository. Check that it exists and is public.`,
        );
      return t.json();
    };
  t(`Reading repository...`);
  let s = await o(``),
    c = await o(`/commits/${encodeURIComponent(s.default_branch)}`),
    l = await o(`/git/trees/${encodeURIComponent(c.sha)}?recursive=1`),
    u = l.tree.filter((e) => e.type === `blob` && e.mode !== `120000`);
  if (l.truncated || u.length > 500)
    throw Error(`This repository has too many files. Upload a ZIP with up to 500 files instead.`);
  if (u.reduce((e, t) => e + (t.size || 0), 0) > 52428800)
    throw Error(`This repository is larger than 50 MB. Upload a smaller folder instead.`);
  let d = [];
  for (let e = 0; e < u.length; e += 6) {
    let n = await Promise.all(
      u.slice(e, e + 6).map(async (e) => {
        let t = await fetch(
          `https://raw.githubusercontent.com/${r}/${i}/${c.sha}/${e.path.split(`/`).map(encodeURIComponent).join(`/`)}`,
        );
        if (!t.ok) throw Error(`Could not download ${e.path}. Please try again.`);
        let n = await t.blob();
        return {
          path: e.path,
          blob: n,
          original: n,
        };
      }),
    );
    (d.push(...n), t(`Importing files ${d.length} of ${u.length}...`));
  }
  return {
    files: d,
    name: `${i}.zip`,
  };
}
function qW() {
  let e = {
    "README.md": `# ZipLink example project

Welcome to your ZipLink workspace.

## Explore the workspace

- Browse files in the explorer
- Preview Markdown and syntax-highlighted code
- Edit files and create a new share link
- Export the complete project or its context

## Getting started



\`\`\`bash
npm install
npm run dev
\`\`\`
`,
    "src/App.tsx": `import { useState } from 'react';
import './styles.css';

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="welcome">
      <h1>Hello from ZipLink.</h1>
      <p>This is an example project.</p>
      <button onClick={() => setCount(count + 1)}>
        You clicked {count} times
      </button>
    </main>
  );
}
`,
    "src/styles.css": `:root {
  font-family: "DM Sans", sans-serif;
  color: #192235;
  background: #f7f8fc;
}

.welcome {
  max-width: 720px;
  margin: 100px auto;
  text-align: center;
}

button {
  border: 0;
  border-radius: 8px;
  padding: 12px 20px;
  color: white;
  background: #3465ee;
  cursor: pointer;
}
`,
    "package.json": JSON.stringify(
      {
        name: `example-project`,
        version: `1.0.0`,
        private: !0,
        scripts: {
          dev: `vite`,
          build: `vite build`,
        },
        dependencies: {
          react: `^19.0.0`,
          "react-dom": `^19.0.0`,
          vite: `^7.0.0`,
        },
      },
      null,
      2,
    ),
    ".gitignore": `node_modules
dist
.env
.DS_Store
`,
  };
  return Object.entries(e).map(([e, t]) => {
    let n = new Blob([t], {
      type: `text/plain`,
    });
    return {
      path: e,
      blob: n,
      original: n,
    };
  });
}
for (let [e, t] of Object.entries({
  javascript: hljsJavascript,
  typescript: hljsTypescript,
  json: hljsJson,
  css: hljsCss,
  xml: hljsXml,
  python: hljsPython,
  bash: hljsBash,
  markdown: hljsMarkdown,
}))
  hljs.registerLanguage(e, t);
function JW(e, t = `h`) {
  return e.map((e, n) => {
    let r = `${t}-${n}`;
    if (typeof e == `string`) return e;
    let i = e.scope || e.kind,
      a = i
        ? i
            .split(`.`)
            .filter(Boolean)
            .map((e) => `hljs-${e}`)
            .join(` `)
        : void 0,
      o = e.children ? JW(e.children, r) : null;
    return a ? (
      <span className={a} key={r}>
        {o}
      </span>
    ) : (
      <span key={r}>{o}</span>
    );
  });
}
function FileTypeIcon({ path: e, size: t = 16 }) {
  return /\.(png|jpe?g|webp|gif|avif)$/i.test(e) ? (
    <ImageIcon size={t} className="file-icon-image" />
  ) : /\.json$/i.test(e) ? (
    <FileJson2Icon size={t} className="file-icon-json" />
  ) : /\.(tsx?|jsx?|css|py|html)$/i.test(e) ? (
    <FileCode2Icon size={t} className="file-icon-code" />
  ) : (
    <FileTextIcon size={t} className="file-icon-text" />
  );
}
function XW(e) {
  let t = {
    folders: Object.create(null),
    files: [],
  };
  for (let n of e) {
    let e = n.path.split(`/`),
      r = t;
    for (let t of e.slice(0, -1))
      r = r.folders[t] ??= {
        folders: Object.create(null),
        files: [],
      };
    r.files.push(n);
  }
  return t;
}
function FileTree({ tree: e, active: t, onSelect: n, depth: r = 0 }) {
  return (
    <>
      {Object.entries(e.folders).map(([e, i]) => (
        <details className="tree-folder" open={!0} key={e}>
          <summary
            style={{
              paddingLeft: 16 + r * 14,
            }}
          >
            <ChevronRightIcon className="folder-chevron" size={13} />
            <FolderIcon size={15} />
            <span>{e}</span>
          </summary>
          <FileTree tree={i} active={t} onSelect={n} depth={r + 1} />
        </details>
      ))}
      {e.files.map((e) => (
        <button
          className={`tree-file ${t === e.path ? `active` : ``}`}
          style={{
            paddingLeft: 31 + r * 14,
          }}
          onClick={() => n(e.path)}
          title={e.path}
          key={e.path}
        >
          <FileTypeIcon path={e.path} />
          <span>{e.path.split(`/`).pop()}</span>
          {e.edited && <i className="edited-dot" />}
        </button>
      ))}
    </>
  );
}
function QW(e) {
  let [t, n] = (0, React.useState)(``);
  return (
    (0, React.useEffect)(() => {
      if (!e) {
        n(``);
        return;
      }
      let t = URL.createObjectURL(e);
      return (n(t), () => URL.revokeObjectURL(t));
    }, [e]),
    t
  );
}
function GalleryItem({ file: e, onClick: t }) {
  let n = QW(e.blob);
  return (
    <button className="gallery-item" onClick={t}>
      <img src={n} alt={e.path} loading="lazy" />
      <span>
        {e.path.split(`/`).pop()}
        <small>{SW(e.blob.size)}</small>
      </span>
    </button>
  );
}
function WorkspaceViewer({
  initialFiles: e,
  title: t,
  example: n = !1,
  protectedShare: r = !1,
  sharing: i = !1,
  onBack: a,
  onNotify: o,
  onShare: s,
  onQr: c,
  onDirtyChange: l,
}) {
  let [u, d] = (0, React.useState)(e),
    [f, p] = (0, React.useState)(e.find((e) => /(^|\/)readme\.md$/i.test(e.path))?.path || e[0]?.path || ``),
    [m, h] = (0, React.useState)(``),
    [g, _] = (0, React.useState)(`preview`),
    [v, y] = (0, React.useState)(`files`),
    [b, S] = (0, React.useState)(``),
    [C, w] = (0, React.useState)(``),
    [T, E] = (0, React.useState)(``),
    [D, O] = (0, React.useState)(``),
    [k, A] = (0, React.useState)(!0),
    [j, M] = (0, React.useState)(!1),
    [ee, N] = (0, React.useState)(!0),
    P = (0, React.useRef)(null),
    F = u.filter((e) => /\.(png|jpe?g|gif|webp|avif)$/i.test(e.path)),
    [I, te] = (0, React.useState)(F.length === u.length && u.length > 1),
    L = u.find((e) => e.path === f),
    ne = QW(L?.blob),
    re = !!L && wW(L.path) && L.blob.size <= 524288,
    ie = C !== b && g === `edit`,
    ae = (0, React.useMemo)(
      () =>
        T.split(`
`),
      [T],
    ),
    oe = (0, React.useMemo)(
      () =>
        b.split(`
`),
      [b],
    );
  ((0, React.useEffect)(() => (l(ie), () => l(!1)), [ie, l]),
    (0, React.useEffect)(() => {
      let e = (e) => {
        ((!e.target.matches(`input, textarea, [contenteditable="true"]`) && e.key === `/`) ||
          ((e.metaKey || e.ctrlKey) && e.key === `p`)) &&
          (e.preventDefault(), N(!0), requestAnimationFrame(() => P.current?.focus()));
      };
      return (window.addEventListener(`keydown`, e), () => window.removeEventListener(`keydown`, e));
    }, []),
    (0, React.useEffect)(() => {
      let e = !1;
      return (
        L && re
          ? Promise.all([L.blob.text(), L.original.text()]).then(([t, n]) => {
              e || (S(t), w(t), E(n));
            })
          : (S(``), w(``)),
        () => {
          e = !0;
        }
      );
    }, [L, re]),
    (0, React.useEffect)(() => {
      let e = !1;
      return (
        GW(u, t).then((t) => {
          e || O(t);
        }),
        () => {
          e = !0;
        }
      );
    }, [u, t]),
    (0, React.useEffect)(() => {
      if (!ie) return;
      let e = (e) => {
        e.preventDefault();
      };
      return (
        window.addEventListener(`beforeunload`, e),
        () => window.removeEventListener(`beforeunload`, e)
      );
    }, [ie]));
  let se = async () => {
    if (!L || !ie || j) return;
    M(!0);
    let e = new Blob([C], {
        type: `text/plain`,
      }),
      t = u.map((t) =>
        t.path === f
          ? {
              ...t,
              blob: e,
              edited: C !== T,
            }
          : t,
      );
    try {
      (d(t), S(C), o(`Changes saved in the workspace. Click Share updated link to publish a new version.`));
    } catch (e) {
      o(e.message, !0);
    } finally {
      M(!1);
    }
  };
  (0, React.useEffect)(() => {
    let e = (e) => {
      (e.ctrlKey || e.metaKey) && e.key === `s` && (e.preventDefault(), se());
    };
    return (window.addEventListener(`keydown`, e), () => window.removeEventListener(`keydown`, e));
  });
  let ce = () => !ie || window.confirm(`Discard your unsaved changes?`),
    le = (e) => {
      ce() && (p(e), y(`files`), _(`preview`), te(!1));
    },
    ue = (0, React.useMemo)(
      () =>
        JSON.stringify(
          {
            generatedBy: `ZipLink`,
            name: t,
            fileCount: u.length,
            files: u.map((e) => ({
              path: e.path,
              size: e.blob.size,
              edited: !!e.edited,
              textPreviewAvailable: wW(e.path) && e.blob.size < 524288,
            })),
          },
          null,
          2,
        ),
      [u, t],
    ),
    de = v === `context` ? D : v === `manifest` ? ue : b,
    fe = v === `context` ? `context.md` : v === `manifest` ? `manifest.json` : f,
    pe = (0, React.useMemo)(() => {
      let e = {
        ts: `typescript`,
        tsx: `typescript`,
        js: `javascript`,
        jsx: `javascript`,
        json: `json`,
        css: `css`,
        html: `xml`,
        svg: `xml`,
        py: `python`,
        sh: `bash`,
        md: `markdown`,
      }[fe.split(`.`).pop() || ``];
      if (!e) return de;
      let t = hljs.highlight(de, {
        language: e,
      })._emitter?.rootNode?.children;
      return t ? JW(t) : de;
    }, [de, fe]),
    me = (0, React.useMemo)(
      () => XW(u.filter((e) => e.path.toLowerCase().includes(m.toLowerCase()))),
      [u, m],
    ),
    he = () =>
      v === `files` && L
        ? UW(L.blob, L.path.split(`/`).pop() || `file`)
        : UW(
            new Blob([de], {
              type: `text/plain`,
            }),
            fe,
          );
  return (
    <motion.div
      className="viewer-page content-width"
      initial={{
        opacity: 0,
        y: 10,
      }}
      animate={{
        opacity: 1,
        y: 0,
      }}
      transition={{
        duration: 0.3,
      }}
    >
      <div className="breadcrumbs">
        <button onClick={a}>
          <ArrowLeftIcon size={14} />
          Workspace
        </button>
        <span>/</span>
        <span>{t}</span>
      </div>
      <div className="viewer-page-heading">
        <div className="viewer-title">
          <span className="viewer-title-icon">
            <FolderIcon size={24} />
          </span>
          <div>
            <div className="viewer-title-line">
              <h1>{t}</h1>
              {n && <span className="example-label">Example workspace</span>}
              {r && <LockKeyholeIcon size={16} />}
            </div>
            <p>
              {u.length}
              {" file"}
              {u.length === 1 ? `` : `s`}
              <span className="text-dot" />
              {SW(u.reduce((e, t) => e + t.blob.size, 0))}
              <span className="text-dot" />
              Secure preview
            </p>
          </div>
        </div>
        <div className="viewer-page-actions">
          {c && (
            <button className="secondary-button" onClick={c} type="button">
              <QrCodeIcon size={15} />
              <span>QR code</span>
            </button>
          )}
          <button
            className="secondary-button"
            onClick={async () => {
              try {
                UW(await LW(u), t.endsWith(`.zip`) ? t : `${t}.zip`);
              } catch (e) {
                o(e.message, !0);
              }
            }}
          >
            <DownloadIcon size={15} />
            <span>Download ZIP</span>
          </button>
          <button
            className="primary-button"
            disabled={i}
            onClick={() => {
              ce() && s(u);
            }}
          >
            {i ? <LoaderCircleIcon size={16} className="spin" /> : <Link2Icon size={16} />}
            <span>
              {i ? `Uploading...` : u.some((e) => e.edited) ? `Share updated link` : `Share workspace`}
            </span>
          </button>
        </div>
      </div>
      <div className={`file-workspace ${ee ? `` : `sidebar-hidden`}`}>
        {ee && (
          <aside className="file-sidebar">
            <div className="explorer-heading">
              <span>EXPLORER</span>
              <span>{u.length}</span>
            </div>
            <div className="file-search">
              <SearchIcon size={14} />
              <input
                ref={P}
                aria-label="Search files"
                placeholder="Find a file..."
                value={m}
                onChange={(e) => h(e.target.value)}
              />
              <kbd>/</kbd>
            </div>
            <div className="file-tree">
              <FileTree tree={me} active={v === `files` ? f : ``} onSelect={le} />
              {!Object.keys(me.folders).length && !me.files.length && (
                <p className="no-files">No files match your search.</p>
              )}
            </div>
            <div className="explorer-exports">
              <span>GENERATED FILES</span>
              <button
                className={v === `context` ? `active` : ``}
                onClick={() => {
                  ce() && (y(`context`), te(!1));
                }}
              >
                <FileTextIcon size={15} />
                context.md
                <ArrowDownToLineIcon size={12} />
              </button>
              <button
                className={v === `manifest` ? `active` : ``}
                onClick={() => {
                  ce() && (y(`manifest`), te(!1));
                }}
              >
                <FileJson2Icon size={15} />
                manifest.json
                <ArrowDownToLineIcon size={12} />
              </button>
            </div>
            <div className="explorer-note">
              <LockKeyholeIcon size={12} />
              Shared snapshot
            </div>
          </aside>
        )}
        <section className="file-main">
          <div className="file-toolbar">
            <div className="file-breadcrumb">
              <button
                className="icon-button"
                aria-label={ee ? `Hide file explorer` : `Show file explorer`}
                onClick={() => N(!ee)}
              >
                {ee ? <PanelLeftCloseIcon size={16} /> : <PanelLeftOpenIcon size={16} />}
              </button>
              <span className="toolbar-divider" />
              <FileTypeIcon path={fe} />
              <span>{I ? `Image gallery` : fe}</span>
              {ie && <i className="edited-dot" />}
            </div>
            <div className="file-toolbar-actions">
              {F.length > 1 && (
                <button
                  className={`icon-button ${I ? `is-active` : ``}`}
                  title="Image gallery"
                  aria-label="Image gallery"
                  onClick={() => {
                    ce() && (te(!I), y(`files`));
                  }}
                >
                  <GalleryHorizontalEndIcon size={16} />
                </button>
              )}
              {(re || v !== `files`) && (
                <>
                  <button
                    className={`icon-button ${k ? `is-active` : ``}`}
                    onClick={() => A(!k)}
                    aria-label="Toggle word wrap"
                    title="Toggle word wrap"
                  >
                    <TextWrapIcon size={16} />
                  </button>
                  <button
                    className="icon-button"
                    onClick={async () => {
                      try {
                        (await WW(de), o(`File contents copied.`));
                      } catch (e) {
                        o(e.message, !0);
                      }
                    }}
                    aria-label="Copy file contents"
                    title="Copy file contents"
                  >
                    <CopyIcon size={15} />
                  </button>
                </>
              )}
              <button
                className="icon-button"
                onClick={he}
                aria-label="Download current file"
                title="Download current file"
              >
                <DownloadIcon size={16} />
              </button>
            </div>
          </div>
          {!I && (re || v !== `files`) && (
            <div className="editor-subbar">
              <div className="editor-tabs">
                <button
                  className={g === `preview` || v !== `files` ? `active` : ``}
                  onClick={() => {
                    ce() && _(`preview`);
                  }}
                >
                  <CodeXmlIcon size={13} />
                  {fe.endsWith(`.md`) ? `Preview` : `Source`}
                </button>
                {v === `files` && (
                  <>
                    <button className={g === `edit` ? `active` : ``} onClick={() => _(`edit`)}>
                      Edit file
                    </button>
                    <button
                      className={g === `diff` ? `active` : ``}
                      onClick={() => {
                        ce() && _(`diff`);
                      }}
                    >
                      <GitCompareArrowsIcon size={13} />
                      Changes
                    </button>
                  </>
                )}
              </div>
              {g === `edit` && v === `files` ? (
                <button className="small-save" disabled={!ie || j} onClick={se}>
                  {j ? <LoaderCircleIcon size={13} className="spin" /> : <SaveIcon size={13} />}Save
                  <span>Ctrl S</span>
                </button>
              ) : (
                <span className="read-only-label">
                  {v === `files` ? `Preview mode` : `Auto-generated`}
                  <ChevronDownIcon size={12} />
                </span>
              )}
            </div>
          )}
          <div className={`file-content ${I ? `gallery-content` : ``}`}>
            {I ? (
              <div className="image-gallery">
                {F.map((e) => (
                  <GalleryItem file={e} onClick={() => le(e.path)} key={e.path} />
                ))}
              </div>
            ) : g === `edit` && v === `files` && re ? (
              <textarea
                className={`code-editor ${k ? `wrap` : ``}`}
                value={C}
                onChange={(e) => w(e.target.value)}
                spellCheck={!1}
                aria-label={`Edit ${f}`}
                onKeyDown={(e) => {
                  if (e.key === `Tab`) {
                    e.preventDefault();
                    let t = e.currentTarget.selectionStart,
                      n = e.currentTarget.selectionEnd;
                    w(C.slice(0, t) + `  ` + C.slice(n));
                    let r = e.currentTarget;
                    requestAnimationFrame(() => {
                      r.selectionStart = r.selectionEnd = t + 2;
                    });
                  }
                }}
              />
            ) : g === `diff` && v === `files` && re ? (
              <div className="diff-view">
                <div className="diff-heading">
                  <span>Changes from original</span>
                  {L?.edited && (
                    <button
                      onClick={() => {
                        if (!window.confirm(`Restore this file to the original upload?`)) return;
                        let e = u.map((e) =>
                          e.path === f
                            ? {
                                ...e,
                                blob: e.original,
                                edited: !1,
                              }
                            : e,
                        );
                        (d(e), o(`Original file restored in workspace.`));
                      }}
                    >
                      <RotateCcwIcon size={13} />
                      Restore original
                    </button>
                  )}
                </div>
                {b === T ? (
                  <div className="file-empty-state">
                    <CheckIcon size={30} />
                    <h3>No changes</h3>
                    <p>This file matches the original. Make an edit to see your changes here.</p>
                  </div>
                ) : (
                  Array.from(
                    {
                      length: Math.max(oe.length, ae.length),
                    },
                    (e, t) => {
                      let n = ae[t],
                        r = oe[t];
                      return (
                        <div key={t}>
                          {n === r ? (
                            <pre>
                              <span>{t + 1}</span> {r}
                            </pre>
                          ) : (
                            <>
                              {n !== void 0 && (
                                <pre className="diff-removed">
                                  <span>{t + 1}</span>
                                  {"- "}
                                  {n}
                                </pre>
                              )}
                              {r !== void 0 && (
                                <pre className="diff-added">
                                  <span>{t + 1}</span>
                                  {"+ "}
                                  {r}
                                </pre>
                              )}
                            </>
                          )}
                        </div>
                      );
                    },
                  )
                )}
              </div>
            ) : re || v !== `files` ? (
              fe.endsWith(`.md`) ? (
                <article className="markdown-preview">
                  <Markdown>{de}</Markdown>
                </article>
              ) : (
                <div className={`source-view ${k ? `wrap` : ``}`}>
                  <div className="line-numbers" aria-hidden="true">
                    {de
                      .split(
                        `
`,
                      )
                      .map((e, t) => (
                        <div key={t}>{t + 1}</div>
                      ))}
                  </div>
                  <pre>
                    <code className="hljs">{pe}</code>
                  </pre>
                </div>
              )
            ) : L && /\.(png|jpe?g|webp|gif|avif)$/i.test(L.path) ? (
              <div className="single-image">
                <img src={ne} alt={L.path} />
              </div>
            ) : L && /\.pdf$/i.test(L.path) ? (
              <object
                className="pdf-reader"
                data={ne}
                type="application/pdf"
                aria-label={`PDF reader: ${L.path}`}
              >
                <div className="file-empty-state">
                  <FileTextIcon size={35} />
                  <h3>PDF preview unavailable</h3>
                  <p>Your browser does not support inline PDF viewing.</p>
                  <button className="primary-button" onClick={he}>
                    Download PDF
                    <DownloadIcon size={15} />
                  </button>
                </div>
              </object>
            ) : (
              <div className="file-empty-state">
                <FileIcon size={35} />
                <h3>{L ? `No preview available` : `Select a file`}</h3>
                <p>
                  {L
                    ? `A preview is not available for this file type. Download the original to open it.`
                    : `Choose a file from the explorer to get started.`}
                </p>
                {L && (
                  <button className="secondary-button" onClick={he}>
                    <DownloadIcon size={15} />
                    Download file
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="editor-status">
            <span>
              {I ? `${F.length} images` : fe.split(`.`).pop()?.toUpperCase()}
              <span className="text-dot" />
              {re || v !== `files`
                ? `${
                    de.split(`
`).length
                  } lines`
                : L
                  ? SW(L.blob.size)
                  : ``}
              <span className="text-dot" />
              UTF-8
            </span>
            <span>
              <i className={ie ? `status-dot amber` : `status-dot`} />
              {ie ? `Unsaved changes` : `All changes saved`}
            </span>
          </div>
        </section>
      </div>
      <div className="viewer-bottom-note">
        <LockKeyholeIcon size={13} />
        <span>Files are previewed safely. Uploaded HTML and scripts are never executed.</span>
        <button
          onClick={() => {
            (UW(
              new Blob([D], {
                type: `text/markdown`,
              }),
              `context.md`,
            ),
              o(`context.md exported.`));
          }}
        >
          Export context.md
          <DownloadIcon size={12} />
        </button>
      </div>
    </motion.div>
  );
}
var ErrorBoundary = class extends React.Component {
  constructor(e) {
    (super(e),
      (this.state = {
        hasError: !1,
        message: ``,
      }));
  }
  static getDerivedStateFromError(e) {
    let t = e.message || `An unexpected error occurred.`;
    try {
      let e = JSON.parse(t);
      e && typeof e.error == `string` && (t = e.error);
    } catch {}
    return {
      hasError: !0,
      message: t,
    };
  }
  componentDidCatch(e, t) {
    console.error(`ZipLink UI Error:`, e, t.componentStack);
  }
  render() {
    return this.state.hasError ? (
      <div className="page-message">
        <span className="page-message-icon">
          <TriangleAlertIcon size={28} />
        </span>
        <h1>Something went wrong.</h1>
        <p>{this.state.message}</p>
        <button
          className="primary-button"
          onClick={() => {
            (this.setState({
              hasError: !1,
              message: ``,
            }),
              (window.location.href = `/`));
          }}
        >
          <RotateCcwIcon size={15} />
          Reload ZipLink
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
};
function cG(e) {
  switch (e) {
    case `document`:
      return `PDF document`;
    case `image`:
      return `Image gallery`;
    default:
      return `ZIP archive`;
  }
}
function lG(e) {
  try {
    let t = new URL(e, typeof window < `u` ? window.location.origin : `http://localhost:3000`);
    return (t.protocol !== `http:` && t.protocol !== `https:`) ||
      t.username ||
      t.password ||
      /\/delete\//.test(t.pathname)
      ? ``
      : (/\/s\/[A-Za-z0-9_-]{8,64}\/?$/.test(t.pathname) &&
          ((t.hash = ``), t.searchParams.delete(`edit`), t.searchParams.delete(`token`)),
        t.href);
  } catch {
    return ``;
  }
}
function uG(e, t) {
  let n = document.createElement(`a`);
  ((n.href = e),
    (n.download = t),
    (n.rel = `noopener noreferrer`),
    document.body.appendChild(n),
    n.click(),
    document.body.removeChild(n));
}
async function dG(e) {
  let t = lG(e.shareUrl);
  if (!t) throw Error(`Invalid public share link.`);
  let n = QRCode.toDataURL,
    r = await n(t, {
      width: 340,
      margin: 4,
      errorCorrectionLevel: `M`,
      color: {
        dark: `#17253eff`,
        light: `#ffffffff`,
      },
    }),
    i = new Image();
  ((i.src = r), await i.decode(), document.fonts?.ready && (await document.fonts.ready));
  let a = document.createElement(`canvas`);
  ((a.width = 1200), (a.height = 640));
  let o = a.getContext(`2d`);
  if (!o) throw Error(`Image generation is unavailable in this browser.`);
  ((o.fillStyle = `#edf2ff`), o.fillRect(0, 0, 1200, 640), (o.fillStyle = `#d1dcf7`));
  for (let e = 720; e < 1200; e += 20)
    for (let t = 12; t < 640; t += 20) (o.beginPath(), o.arc(e, t, 1.6, 0, Math.PI * 2), o.fill());
  ((o.fillStyle = `#3563e8`),
    o.fillRect(0, 0, 12, 640),
    (o.fillStyle = `#315dd5`),
    (o.font = `700 24px "DM Sans", sans-serif`),
    o.fillText(`ZipLink`, 58, 77),
    (o.fillStyle = `#57709c`),
    (o.font = `600 15px monospace`),
    o.fillText(`SHARED FILES`, 60, 186),
    (o.fillStyle = `#17253e`));
  let s = 54,
    c = e.archiveName;
  for (o.font = `700 ${s}px Manrope, sans-serif`; o.measureText(c).width > 675 && s > 27;)
    (s--, (o.font = `700 ${s}px Manrope, sans-serif`));
  for (; o.measureText(c).width > 675 && c.length > 8;) c = `${c.slice(0, -2)}…`;
  (o.fillText(c, 57, 267),
    (o.fillStyle = `#53627a`),
    (o.font = `400 23px "DM Sans", sans-serif`),
    o.fillText(`${e.totalFiles} ${e.totalFiles === 1 ? `file` : `files`}  ·  ${cG(e.kind)}`, 60, 318),
    (o.fillStyle = `#244fc9`),
    (o.font = `600 21px "DM Sans", sans-serif`),
    o.fillText(`Scan the QR code to open this share.`, 60, 501),
    (o.fillStyle = `#6a758a`),
    (o.font = `400 17px "DM Sans", sans-serif`),
    o.fillText(
      e.expiresAt
        ? `Available until ${new Date(e.expiresAt).toLocaleDateString(void 0, {
            month: `long`,
            day: `numeric`,
            year: `numeric`,
          })}`
        : `Temporary unlisted ZipLink share.`,
      60,
      541,
    ),
    (o.fillStyle = `#fff`),
    o.beginPath(),
    o.roundRect(786, 126, 356, 390, 22),
    o.fill(),
    o.drawImage(i, 804, 140, 320, 320),
    (o.font = `600 15px monospace`),
    (o.fillStyle = `#607195`),
    (o.textAlign = `center`),
    o.fillText(`SCAN TO OPEN`, 964, 485));
  let l = (e.archiveName.replace(/\.[^.]+$/, ``) || `ziplink`).replace(/[^A-Za-z0-9._-]+/g, `-`);
  uG(a.toDataURL(`image/png`), `${l}-share-card.png`);
}
var fG = {
  initial: {
    opacity: 0,
    y: 14,
  },
  animate: {
    opacity: 1,
    y: 0,
  },
  transition: {
    duration: 0.45,
    ease: [0.22, 1, 0.36, 1],
  },
};
function isSharesPath() {
  return typeof window < `u` && /^\/shares\/?$/.test(window.location.pathname);
}
function pG() {
  let e = window.location.pathname.match(/^\/s\/([^/]+)/);
  if (e) return decodeURIComponent(e[1]);
  let t = new URLSearchParams(window.location.search).get(`share`);
  return t ? t.trim() : null;
}
function mG(e, t) {
  let n = e instanceof Error ? e.message : String(e || ``);
  if (!n) return t;
  try {
    let e = JSON.parse(n);
    if (e && typeof e.error == `string`) return e.error;
  } catch {}
  return n;
}
function SharesView({ onOpen, onQr, onNotify, onNew }) {
  let [items, setItems] = React.useState(null),
    [serverNowMs, setServerNowMs] = React.useState(Date.now()),
    [loadError, setLoadError] = React.useState(``),
    [copiedId, setCopiedId] = React.useState(``);
  let refresh = React.useCallback(async () => {
    let saved = loadSavedShares();
    if (!saved.length) {
      setItems([]);
      return;
    }
    try {
      let data = await getActiveShares(saved.map((e) => e.shareId)),
        active = data.shares
          .map((e) => ({
            ...e,
            shareUrl: AW(e.shareId),
            manageToken: saved.find((t) => t.shareId === e.shareId)?.manageToken || ``,
          }))
          .sort((a, b) => a.expiresAtMs - b.expiresAtMs),
        ids = new Set(active.map((e) => e.shareId));
      writeSavedShares(saved.filter((e) => ids.has(e.shareId)));
      setServerNowMs(data.serverNowMs);
      setItems(active);
      setLoadError(``);
    } catch {
      setLoadError(`Could not refresh your shares. Showing the last known state.`);
      setItems((e) => e ?? []);
    }
  }, []);
  React.useEffect(() => {
    refresh();
    let e = setInterval(refresh, 30000),
      t = () => document.visibilityState === `visible` && refresh();
    return (
      document.addEventListener(`visibilitychange`, t),
      () => (clearInterval(e), document.removeEventListener(`visibilitychange`, t))
    );
  }, [refresh]);
  let removeItem = React.useCallback((e) => {
      forgetShare(e);
      setItems((t) => (t ? t.filter((t) => t.shareId !== e) : t));
    }, []),
    copyLink = async (e) => {
      try {
        (await WW(e.shareUrl),
          setCopiedId(e.shareId),
          setTimeout(() => setCopiedId((t) => (t === e.shareId ? `` : t)), 2000),
          onNotify(`Link copied to clipboard.`));
      } catch (e) {
        onNotify(e.message, !0);
      }
    },
    revoke = (e) => {
      // Shares are immutable in Firestore, so a link cannot be revoked early; it expires on schedule.
      if (
        !window.confirm(
          `Remove "${e.name}" from this list? The link keeps working until it expires on ${formatExactTime(e.expiresAtMs)}.`,
        )
      )
        return;
      (removeItem(e.shareId), onNotify(`Removed from your list. The link stays active until it expires.`));
    };
  return (
    <motion.section className="shares-page content-width" {...fG}>
      <div className="shares-heading">
        <div>
          <div className="eyebrow">
            <i />
            ACTIVE SHARES
          </div>
          <h1>
            {`Files you're sharing `}
            <span>right now.</span>
          </h1>
          <p>Each share stays listed until its expiration time, then it is removed automatically.</p>
        </div>
        <button className="primary-button" onClick={onNew}>
          <PlusIcon size={16} />
          New share
        </button>
      </div>
      {loadError && (
        <div className="form-error" role="alert">
          <InfoIcon size={14} />
          <span>{loadError}</span>
        </div>
      )}
      {items === null ? (
        <div className="shares-empty">
          <DriveVideo variant="Dots" label="Loading active shares" />
        </div>
      ) : items.length === 0 ? (
        <div className="shares-empty">
          <span className="shares-empty-icon">
            <Share2Icon size={26} strokeWidth={1.6} />
          </span>
          <h2>No active shares</h2>
          <p>Files you share from this browser appear here until their links expire.</p>
          <button className="primary-button" onClick={onNew}>
            Create a share
            <ArrowRightIcon size={16} />
          </button>
        </div>
      ) : (
        <>
          <div className="shares-summary" aria-live="polite">
            <span className="shares-live-dot" />
            {items.length} active {items.length === 1 ? `share` : `shares`}
          </div>
          <ul className="shares-list">
            <AnimatePresence initial={!1}>
              {items.map((e) => (
                <motion.li
                  key={e.shareId}
                  layout
                  className="share-card"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  transition={{ duration: 0.22 }}
                >
                  <div className="share-card-top">
                    <span className="share-card-icon">
                      {e.kind === `images` ? (
                        <ImageIcon size={20} />
                      ) : e.kind === `document` ? (
                        <FileTextIcon size={20} />
                      ) : (
                        <FileArchiveIcon size={20} />
                      )}
                    </span>
                    <div className="share-card-title">
                      <h3 title={e.name}>{e.name}</h3>
                      <p>
                        {e.fileCount} {e.fileCount === 1 ? `file` : `files`}
                        <span className="text-dot" />
                        {SW(e.totalSizeBytes)}
                        <span className="text-dot" />
                        {cG(e.kind === `images` ? `image` : e.kind)}
                        {e.isPasswordProtected && (
                          <>
                            <span className="text-dot" />
                            <span className="share-card-lock">
                              <LockKeyholeIcon size={12} />
                              Password protected
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <ExpiryCountdown
                    variant="card"
                    expiresAt={new Date(e.expiresAtMs).toISOString()}
                    expiresAtMs={e.expiresAtMs}
                    createdAt={new Date(e.createdAtMs).toISOString()}
                    expiryOption={e.expiryOption}
                    serverNowMs={serverNowMs}
                    onExpired={() => removeItem(e.shareId)}
                  />
                  <p className="share-card-exact">
                    <Clock3Icon size={13} />
                    Expires on <strong>{formatExactTime(e.expiresAtMs)}</strong>
                  </p>
                  <div className="share-card-link">
                    <Link2Icon size={15} />
                    <input
                      aria-label={`Share link for ${e.name}`}
                      value={e.shareUrl}
                      readOnly
                      onClick={(t) => t.currentTarget.select()}
                    />
                  </div>
                  <div className="share-card-actions">
                    <button className="primary-button" onClick={() => onOpen(e)}>
                      <FolderOpenIcon size={15} />
                      Open
                    </button>
                    <button className="secondary-button" onClick={() => copyLink(e)}>
                      {copiedId === e.shareId ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                      {copiedId === e.shareId ? `Copied` : `Copy link`}
                    </button>
                    <button className="secondary-button" onClick={() => onQr(e)}>
                      <QrCodeIcon size={15} />
                      QR code
                    </button>
                    <button
                      className="secondary-button share-card-stop"
                      onClick={() => revoke(e)}
                      title="Remove from this list (the link stays active until it expires)"
                    >
                      <XIcon size={15} />
                      Remove
                    </button>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}
    </motion.section>
  );
}

function App() {
  let [e, t] = (0, React.useState)(() => (pG() ? `loading` : isSharesPath() ? `shares` : `workspace`)),
    [n, r] = (0, React.useState)(() => {
      try {
        let e = localStorage.getItem(`ziplink-theme`);
        return e === `dark` || e === `system` ? e : `light`;
      } catch {
        return `light`;
      }
    }),
    [i, a] = (0, React.useState)(!1),
    [o, s] = (0, React.useState)(null),
    [c, l] = (0, React.useState)(`files`),
    [u, d] = (0, React.useState)(``),
    [f, p] = (0, React.useState)([]),
    [m, h] = (0, React.useState)(void 0),
    [g, _] = (0, React.useState)(``),
    [v, y] = (0, React.useState)(7),
    [b, S] = (0, React.useState)(!1),
    [C, w] = (0, React.useState)(``),
    [T, E] = (0, React.useState)(!1),
    [D, O] = (0, React.useState)(!1),
    [k, A] = (0, React.useState)(!1),
    [j, M] = (0, React.useState)(!1),
    [ee, N] = (0, React.useState)(``),
    [P, F] = (0, React.useState)(``),
    [I, te] = (0, React.useState)(null),
    [L, ne] = (0, React.useState)(!1),
    [re, ie] = (0, React.useState)(null),
    [ae, oe] = (0, React.useState)(!1),
    [se, ce] = (0, React.useState)(null),
    [le, ue] = (0, React.useState)(!1),
    [de, fe] = (0, React.useState)(``),
    [pe, me] = (0, React.useState)(null),
    [he, ge] = (0, React.useState)(``),
    [_e, ve] = (0, React.useState)(``),
    [ye, be] = (0, React.useState)(null),
    [xe, Se] = (0, React.useState)(``),
    [Ce, we] = (0, React.useState)(``),
    [Te, Ee] = (0, React.useState)(``),
    De = (0, React.useRef)(null),
    Oe = (0, React.useRef)(null),
    ke = (0, React.useRef)(null),
    Ae = (0, React.useRef)(null),
    je = (0, React.useRef)(null),
    Me = (0, React.useRef)(null),
    Ne = (0, React.useRef)(null),
    Pe = (0, React.useRef)(0),
    Fe = (0, React.useRef)(!1),
    Ie = (e, t = !1) => {
      (Ne.current && clearTimeout(Ne.current),
        ce({
          message: e,
          error: t,
        }),
        (Ne.current = setTimeout(() => ce(null), 4500)));
    },
    Le = () =>
      L && !window.confirm(`Discard your unsaved changes and leave this workspace?`)
        ? !1
        : (ne(!1),
          t(`workspace`),
          s(null),
          ie(null),
          me(null),
          window.history.pushState({}, ``, `/`),
          window.scrollTo({
            top: 0,
            behavior: `smooth`,
          }),
          !0),
    Re = async (e, n = ``, r = !0) => {
      if (!L || window.confirm(`Discard your unsaved changes and open this share?`)) {
        if (e.expiresAtMs <= Date.now())
          throw Error(`This share link has expired. Ask the sender for a fresh link.`);
        if (e.isPasswordProtected && !n) (me(e), ge(``), ve(``), t(`workspace`));
        else
          try {
            N(`Loading share...`);
            let i = await HW({
              record: e,
              password: n,
              onProgress: N,
            });
            (te({
              files: i,
              title: e.name,
              share: e,
              password: n,
            }),
              t(`viewer`),
              me(null),
              r &&
                window.location.pathname !== `/s/${e.shareId}` &&
                window.history.pushState({}, ``, `/s/${encodeURIComponent(e.shareId)}`),
              window.scrollTo({
                top: 0,
                behavior: `smooth`,
              }));
          } catch (t) {
            let n = mG(t, `Could not open this share.`);
            if (e.isPasswordProtected) ve(n);
            else throw Error(n);
          }
      }
    };
  ((0, React.useEffect)(() => {
    let e = async () => {
      let e = pG();
      if (!e) t(isSharesPath() ? `shares` : `workspace`);
      else {
        (t(`loading`), N(`Connecting to share...`));
        try {
          let t = await VW(e);
          await Re(t, ``, !1);
        } catch (e) {
          (Ee(mG(e, `This share link is unavailable or has expired.`)), t(`error`));
        }
      }
    };
    return (
      e(),
      window.addEventListener(`popstate`, e),
      () => {
        (window.removeEventListener(`popstate`, e), Ne.current && clearTimeout(Ne.current));
      }
    );
  }, []),
    (0, React.useEffect)(() => {
      let e = window.matchMedia(`(prefers-color-scheme: dark)`),
        t = () =>
          document.documentElement.classList.toggle(`dark`, n === `dark` || (n === `system` && e.matches));
      t();
      try {
        localStorage.setItem(`ziplink-theme`, n);
      } catch {}
      return (e.addEventListener(`change`, t), () => e.removeEventListener(`change`, t));
    }, [n]),
    (0, React.useEffect)(() => {
      let e = (e) => {
          ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === `k` && (e.preventDefault(), ue((e) => !e)),
            e.key === `Escape` && a(!1));
        },
        t = (e) => {
          Me.current?.contains(e.target) || a(!1);
        };
      return (
        window.addEventListener(`keydown`, e),
        window.addEventListener(`click`, t),
        () => {
          (window.removeEventListener(`keydown`, e), window.removeEventListener(`click`, t));
        }
      );
    }, []),
    (0, React.useEffect)(() => {
      le && (fe(``), setTimeout(() => je.current?.focus(), 80));
    }, [le]),
    (0, React.useEffect)(() => {
      if (!ae) return;
      let e = setTimeout(() => oe(!1), 2500);
      return () => clearTimeout(e);
    }, [ae]),
    (0, React.useEffect)(() => {
      if (o !== `qr` || !ye) return;
      let e = !1;
      return (
        Se(``),
        we(``),
        QRCode.toDataURL(ye.shareUrl, {
          width: 320,
          margin: 2,
          color: {
            dark: `#192c56`,
            light: `#ffffff`,
          },
          errorCorrectionLevel: `M`,
        })
          .then((t) => {
            e || Se(t);
          })
          .catch((t) => {
            e || we(t instanceof Error ? t.message : `Could not generate QR code.`);
          }),
        () => {
          e = !0;
        }
      );
    }, [o, ye]));
  let ze = f.filter((e) => /(^|\/)(\.env(?:\..*)?|id_rsa|credentials[^/]*|.*\.(pem|key))$/i.test(e.path)),
    Be = async (t, n) => {
      if (!t?.length || Fe.current) return;
      let r = Array.from(t);
      if (n === `images` && r.some((e) => !/\.(png|jpe?g|webp|gif|avif)$/i.test(e.name)))
        Ie(`Choose PNG, JPG, WebP, GIF, or AVIF images.`, !0);
      else if (n === `pdf` && r.some((e) => !/\.pdf$/i.test(e.name)))
        Ie(`Choose a PDF document to continue.`, !0);
      else {
        ((Fe.current = !0), M(!0), N(`Checking your files...`), F(``));
        try {
          let t = await FW(r);
          if (!t.files.length) throw Error(`This archive is empty. Add a file and try again.`);
          (p(t.files), h(t.rawZipBlob), l(`files`), O(!1));
          let i = r[0].webkitRelativePath?.split(`/`)[0];
          (_(
            i
              ? `${i}.zip`
              : r.length === 1
                ? r[0].name
                : n === `images`
                  ? `Image collection (${r.length})`
                  : `${r[0].name.replace(/\.[^.]+$/, ``)} and ${r.length - 1} more`,
          ),
            s(null),
            e !== `workspace` && Le(),
            n &&
              Ie(
                `${t.files.length === 1 ? `Your file is` : `${t.files.length} files are`} ready. Create a share link when you're ready.`,
              ));
        } catch (e) {
          let t = mG(e, `Could not prepare selected files.`);
          (F(t), Ie(t, !0));
        } finally {
          ((Fe.current = !1),
            M(!1),
            De.current && (De.current.value = ``),
            Oe.current && (Oe.current.value = ``),
            ke.current && (ke.current.value = ``),
            Ae.current && (Ae.current.value = ``));
        }
      }
    };
  (0, React.useEffect)(() => {
    if (e !== `workspace` || j || o || le) return;
    let t = (e) => {
      if (!e.target.matches(`input, textarea, [contenteditable="true"]`)) {
        if (e.clipboardData?.files.length) (e.preventDefault(), Be(e.clipboardData.files));
        else {
          let t = e.clipboardData?.getData(`text/plain`).trim() || ``;
          /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(t) &&
            (d(t), l(`github`), F(``), Ie(`Repository link added. Ready to import when you are.`));
        }
      }
    };
    return (window.addEventListener(`paste`, t), () => window.removeEventListener(`paste`, t));
  }, [e, j, o, le]);
  let Ve = async (e, n, r, i, a) => {
      let o = await BW({
        files: e,
        name: n,
        days: r,
        password: i,
        rawZipBlob: a,
        onProgress: N,
      });
      (ie(o),
        saveShare(o),
        oe(!1),
        ne(!1),
        te({
          files: e.map((e) => ({
            ...e,
            original: e.blob,
            edited: !1,
          })),
          title: n,
          share: o,
          password: i,
        }),
        t(`success`),
        window.history.pushState({}, ``, `/s/${encodeURIComponent(o.shareId)}`),
        window.scrollTo({
          top: 0,
          behavior: `smooth`,
        }));
    },
    He = async (e) => {
      if ((e.preventDefault(), !Fe.current)) {
        if ((F(``), b && C.length < 6)) F(`Use a password with at least 6 characters.`);
        else if (c === `files` && !f.length) De.current?.click();
        else if (c === `files` && ze.length && !D) F(`Review the sensitive filename warning before sharing.`);
        else {
          ((Fe.current = !0), M(!0));
          try {
            if (c === `github`) {
              let e = await KW(u, N);
              await Ve(e.files, e.name, v, b ? C : ``, e.rawZipBlob);
            } else await Ve(f, g, v, b ? C : ``, m);
          } catch (e) {
            let t = mG(e, `Upload failed. Please try again.`);
            (F(t), Ie(t, !0));
          } finally {
            ((Fe.current = !1), M(!1));
          }
        }
      }
    },
    Ue = () => {
      (!L || window.confirm(`Discard your unsaved changes and open the example?`)) &&
        (ne(!1),
        te({
          files: qW(),
          title: `example-project.zip`,
          example: !0,
        }),
        t(`viewer`),
        s(null),
        ue(!1),
        window.scrollTo({
          top: 0,
          behavior: `smooth`,
        }));
    },
    openShares = () => {
      L && !window.confirm(`Discard your unsaved changes and leave this workspace?`)
        ? void 0
        : (ne(!1),
          t(`shares`),
          s(null),
          ie(null),
          me(null),
          ue(!1),
          window.history.pushState({}, ``, `/shares`),
          window.scrollTo({ top: 0, behavior: `smooth` }));
    },
    We = (e) => {
      (be(e), s(`qr`));
    },
    Ge = n === `light` ? SunIcon : n === `dark` ? MoonIcon : MonitorIcon,
    Ke = [
      {
        name: `Active shares`,
        detail: `See what is being shared and when it expires`,
        icon: Share2Icon,
        action: () => openShares(),
      },
      {
        name: `Create a new share`,
        detail: `Upload files or import a GitHub repository`,
        icon: CloudUploadIcon,
        action: () => {
          Le() && setTimeout(() => De.current?.click(), 60);
        },
      },
      {
        name: `Image gallery`,
        detail: `Share images as a gallery`,
        icon: ImageIcon,
        action: () => s(`images`),
      },
      {
        name: `PDF workspace`,
        detail: `Share and inspect a PDF document`,
        icon: FileTextIcon,
        action: () => s(`pdf`),
      },
      {
        name: `Explore an example project`,
        detail: `Browse, edit, and share code`,
        icon: CodeXmlIcon,
        action: Ue,
      },
    ].filter((e) => `${e.name} ${e.detail}`.toLowerCase().includes(de.toLowerCase()));
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner content-width">
          <a
            href="/"
            className="brand"
            onClick={(e) => {
              (e.preventDefault(), Le());
            }}
            aria-label="ZipLink home"
          >
            <LogoMark />
            <span>
              ZipLink<span className="brand-period">.</span>
            </span>
          </a>
          <span className="brand-divider" />
          <nav className="primary-nav" aria-label="Primary navigation">
            <button className={e !== `shares` ? `nav-active` : ``} onClick={Le}>
              <FolderClosedIcon size={15} />
              Workspace
            </button>
            <button className={e === `shares` ? `nav-active` : ``} onClick={openShares}>
              <Share2Icon size={15} />
              Active shares
            </button>
          </nav>
          <div className="topbar-actions">
            <button className="quick-search" onClick={() => ue(!0)} aria-label="Search workspace">
              <SearchIcon size={16} />
              <kbd>
                <CommandIcon size={10} />
                {" K"}
              </kbd>
            </button>
            <span className="action-divider" />
            <button className="help-link" onClick={() => s(`how`)}>
              <CircleQuestionMarkIcon size={15} />
              <span>How it works</span>
            </button>
            <div className="theme-control" ref={Me}>
              <button
                className={`theme-trigger ${i ? `is-active` : ``}`}
                onClick={() => a(!i)}
                aria-label="Change color theme"
                aria-expanded={i}
              >
                <Ge size={16} />
                <ChevronDownIcon size={11} />
              </button>
              <AnimatePresence>
                {i && (
                  <motion.div
                    className="theme-menu"
                    initial={{
                      opacity: 0,
                      y: -5,
                    }}
                    animate={{
                      opacity: 1,
                      y: 0,
                    }}
                    exit={{
                      opacity: 0,
                      y: -5,
                    }}
                  >
                    {[
                      {
                        value: `light`,
                        label: `Light`,
                        Icon: SunIcon,
                      },
                      {
                        value: `dark`,
                        label: `Dark`,
                        Icon: MoonIcon,
                      },
                      {
                        value: `system`,
                        label: `System`,
                        Icon: MonitorIcon,
                      },
                    ].map(({ value: e, label: t, Icon: Cmpi }) => (
                      <button
                        className={n === e ? `selected` : ``}
                        onClick={() => {
                          (r(e), a(!1));
                        }}
                        key={e}
                      >
                        <Cmpi size={15} />
                        <span>{t}</span>
                        {n === e && <CheckIcon size={14} />}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>
      <main>
        {e === `shares` && (
          <SharesView
            onOpen={(t) => Re(t, ``, !0).catch((e) => Ie(mG(e, `Could not open this share.`), !0))}
            onQr={We}
            onNotify={Ie}
            onNew={Le}
          />
        )}
        {e === `workspace` && (
          <div className="workspace-page content-width">
            <motion.section className="workspace-hero" {...fG}>
              <div className="hero-text">
                <div className="eyebrow">
                  <i />
                  SECURE FILE SHARING
                </div>
                <h1>
                  {"Share files  "}
                  <span>with one link.</span>
                </h1>
                <p>
                  Upload ZIP archives, folders, PDFs, and images, then share them through a private link that
                  expires on schedule.
                </p>
              </div>
              <FlightArt />
            </motion.section>
            <div className="studio-grid">
              <motion.div
                className="upload-column"
                {...fG}
                transition={{
                  ...fG.transition,
                  delay: 0.08,
                }}
              >
                <form className="upload-panel" onSubmit={He}>
                  <ShineBorder
                    shineColor={[`#3868ef`, `#86a4ff`, `#4e9479`]}
                    borderWidth={1.25}
                    duration={14}
                  />
                  <div className="upload-panel-body">
                    <div className="panel-heading">
                      <span className="heading-icon">
                        <CloudUploadIcon size={22} strokeWidth={1.7} />
                      </span>
                      <div>
                        <h2>Create a share</h2>
                        <p>Upload your files, choose an expiration, and get a link.</p>
                      </div>
                      <span className={`ready-status ${j ? `working` : ``}`}>
                        <i />
                        {j ? `Uploading` : f.length ? `Files ready` : `Ready`}
                      </span>
                    </div>
                    <div className="upload-tabs" role="tablist" aria-label="Upload method">
                      <button
                        type="button"
                        role="tab"
                        disabled={j}
                        aria-selected={c === `files`}
                        className={c === `files` ? `active` : ``}
                        onClick={() => {
                          (l(`files`), F(``));
                        }}
                      >
                        <UploadIcon size={15} />
                        Upload files
                        {c === `files` && <motion.span className="tab-underline" layoutId="upload-tab" />}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        disabled={j}
                        aria-selected={c === `github`}
                        className={c === `github` ? `active` : ``}
                        onClick={() => {
                          (l(`github`), F(``));
                        }}
                      >
                        <BrandMark size={15} />
                        Import from GitHub
                        {c === `github` && <motion.span className="tab-underline" layoutId="upload-tab" />}
                      </button>
                      <span className="tab-side-note">No account needed</span>
                    </div>
                    <AnimatePresence mode="wait" initial={!1}>
                      {c === `files` ? (
                        <motion.div
                          initial={{
                            opacity: 0,
                          }}
                          animate={{
                            opacity: 1,
                          }}
                          exit={{
                            opacity: 0,
                          }}
                          transition={{
                            duration: 0.15,
                          }}
                          className={`dropzone ${k ? `is-dragging` : ``} ${f.length ? `has-files` : ``} ${j ? `is-busy` : ``}`}
                          onDragEnter={(e) => {
                            (e.preventDefault(), Pe.current++, A(!0));
                          }}
                          onDragOver={(e) => e.preventDefault()}
                          onDragLeave={(e) => {
                            (e.preventDefault(), Pe.current--, Pe.current <= 0 && A(!1));
                          }}
                          onDrop={(e) => {
                            (e.preventDefault(),
                              (Pe.current = 0),
                              A(!1),
                              IW(e.dataTransfer)
                                .then((e) => Be(e))
                                .catch((e) => {
                                  let t = mG(e, `Could not read dropped files.`);
                                  (F(t), Ie(t, !0));
                                }));
                          }}
                          key={`files`}
                        >
                          {f.length ? (
                            <div className="selected-files">
                              <div className="selection-heading">
                                <span>
                                  <CheckIcon size={15} />
                                  {f.length === 1
                                    ? `Your file is ready`
                                    : `${f.length} files, ready to upload`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    (p([]), h(void 0), F(``));
                                  }}
                                  disabled={j}
                                >
                                  Clear all
                                  <XIcon size={12} />
                                </button>
                              </div>
                              <div className="selected-file-list">
                                {f.slice(0, 3).map((e, t) => (
                                  <div className="selected-file" key={`${e.path}-${t}`}>
                                    <span className="selected-file-icon">
                                      {/\.(png|jpe?g|webp|gif|avif)$/i.test(e.path) ? (
                                        <ImageIcon size={19} />
                                      ) : /\.pdf$/i.test(e.path) ? (
                                        <FileTextIcon size={19} />
                                      ) : (
                                        <FileArchiveIcon size={19} />
                                      )}
                                    </span>
                                    <span className="selected-file-name">{e.path}</span>
                                    <span>{SW(e.blob.size)}</span>
                                    <button
                                      type="button"
                                      className="icon-button"
                                      disabled={j}
                                      aria-label={`Remove ${e.path}`}
                                      onClick={() => {
                                        (h(void 0), p(f.filter((e, n) => n !== t)));
                                      }}
                                    >
                                      <XIcon size={14} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                              <div className="selection-bottom">
                                <span>
                                  {f.length > 3
                                    ? `+ ${f.length - 3} more files`
                                    : `${SW(f.reduce((e, t) => e + t.blob.size, 0))} in total`}
                                </span>
                                <button type="button" onClick={() => De.current?.click()} disabled={j}>
                                  <PlusIcon size={13} />
                                  Choose different files
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="dropzone-pick"
                                onClick={() => De.current?.click()}
                                disabled={j}
                                aria-label="Choose files to share"
                              >
                                <FolderArt />
                                <strong>
                                  {k
                                    ? `A little closer. Drop them here.`
                                    : `Drop your files. We will host them.`}
                                </strong>
                              </button>
                              <div className="browse-line">
                                <span>or</span>
                                <button type="button" onClick={() => De.current?.click()} disabled={j}>
                                  browse files
                                </button>
                                <span className="browse-dot" />
                                <button type="button" onClick={() => Oe.current?.click()} disabled={j}>
                                  <FolderPlusIcon size={13} />
                                  browse folder
                                </button>
                              </div>
                              <p className="file-types">
                                ZIP, PDF, images, or any files
                                <span />
                                Up to 50 MB
                              </p>
                            </>
                          )}
                          {j && (
                            <div className="dropzone-loading">
                              <DriveVideo
                                variant={ee.toLowerCase().includes(`checking`) ? `Drive` : `Surfer`}
                                label={ee || `Uploading...`}
                              />
                              <span>Uploading your files securely.</span>
                            </div>
                          )}
                        </motion.div>
                      ) : (
                        <motion.div
                          className="github-panel"
                          initial={{
                            opacity: 0,
                          }}
                          animate={{
                            opacity: 1,
                          }}
                          exit={{
                            opacity: 0,
                          }}
                          transition={{
                            duration: 0.15,
                          }}
                          key={`github`}
                        >
                          <span className="github-large-icon">
                            <BrandMark size={30} strokeWidth={1.4} />
                          </span>
                          <h3>Import a GitHub repository</h3>
                          <p>Import a public repository and create a share link with a QR code.</p>
                          <label htmlFor="github-url">GitHub repository URL</label>
                          <div className="github-input">
                            <BrandMark size={16} />
                            <input
                              id="github-url"
                              type="url"
                              placeholder="https://github.com/owner/repository"
                              value={u}
                              onChange={(e) => d(e.target.value)}
                              disabled={j}
                              required={!0}
                            />
                          </div>
                          <span className="github-hint">
                            Public repositories only. Up to 500 files and 50 MB.
                          </span>
                          {j && (
                            <div className="github-progress">
                              <DriveVideo variant="Surfer" label={ee || `Importing repository...`} />
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                    <div className="share-options">
                      <div className="expiry-option">
                        <label htmlFor="link-expiration">
                          Link expiration
                          <button
                            type="button"
                            aria-label="About link expiration"
                            onClick={() => s(`limits`)}
                          >
                            <InfoIcon size={12} />
                          </button>
                        </label>
                        <div className="select-wrap">
                          <Clock3Icon size={14} />
                          <select
                            id="link-expiration"
                            value={v}
                            onChange={(e) => y(Number(e.target.value))}
                            disabled={j}
                          >
                            <option value={1}>24 hours</option>
                            <option value={7}>7 days</option>
                            <option value={30}>30 days</option>
                          </select>
                          <ChevronDownIcon size={13} />
                        </div>
                      </div>
                      <div className="password-option">
                        <div>
                          <label htmlFor="password-toggle">
                            <LockKeyholeIcon size={13} />
                            Password protection
                          </label>
                          <button
                            id="password-toggle"
                            type="button"
                            className={`toggle ${b ? `on` : ``}`}
                            role="switch"
                            aria-checked={b}
                            aria-label="Password protection"
                            onClick={() => S(!b)}
                            disabled={j}
                          >
                            <span />
                          </button>
                        </div>
                        <p>Encrypted in your browser before upload.</p>
                      </div>
                    </div>
                    <AnimatePresence>
                      {b && (
                        <motion.div
                          className="password-input-wrap"
                          initial={{
                            opacity: 0,
                            height: 0,
                          }}
                          animate={{
                            opacity: 1,
                            height: `auto`,
                          }}
                          exit={{
                            opacity: 0,
                            height: 0,
                          }}
                        >
                          <div className="password-input">
                            <LockKeyholeIcon size={15} />
                            <input
                              aria-label="Share password"
                              type={T ? `text` : `password`}
                              value={C}
                              onChange={(e) => w(e.target.value)}
                              placeholder="Set a password (at least 6 characters)"
                              autoComplete="new-password"
                              disabled={j}
                            />
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => E(!T)}
                              aria-label={T ? `Hide password` : `Show password`}
                            >
                              {T ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {!!ze.length && c === `files` && (
                      <div className="sensitive-warning">
                        <ShieldCheckIcon size={16} />
                        <div>
                          <strong>A quick check before you share.</strong>
                          <p>
                            {ze.length}
                            {" filename"}
                            {ze.length > 1 ? `s` : ``}
                            {" may contain secrets. This is a filename check, not a full security scan."}
                          </p>
                          <label>
                            <input type="checkbox" checked={D} onChange={(e) => O(e.target.checked)} />I have
                            reviewed these files.
                          </label>
                        </div>
                      </div>
                    )}
                    {P && (
                      <div className="form-error" role="alert">
                        <InfoIcon size={14} />
                        <span>{P}</span>
                      </div>
                    )}
                    <button className="primary-button create-share-button" type="submit" disabled={j}>
                      {j ? <LoaderCircleIcon size={17} className="spin" /> : <Link2Icon size={17} />}
                      <span>{j ? ee || `Uploading...` : `Create share link`}</span>
                      {!j && <ArrowRightIcon size={17} />}
                    </button>
                  </div>
                  <div className="upload-panel-footer">
                    <span>
                      <GlobeIcon size={13} />
                      Files are deleted automatically when the link expires.
                    </span>
                    <button type="button" onClick={() => s(`limits`)}>
                      Upload limits
                      <ArrowUpRightIcon size={12} />
                    </button>
                  </div>
                </form>
                <div className="upload-bottom-note">
                  <span>Want to see how it works?</span>
                  <button onClick={Ue}>
                    Explore an example project
                    <ArrowUpRightIcon size={12} />
                  </button>
                </div>
              </motion.div>
              <motion.aside
                className="tool-column"
                {...fG}
                transition={{
                  ...fG.transition,
                  delay: 0.15,
                }}
              >
                <section className="toolkit-panel">
                  <div className="toolkit-heading">
                    <Grid2x2Icon size={17} />
                    <h2>Sharing toolkit</h2>
                    <span>3 tools</span>
                  </div>
                  <p className="toolkit-intro">Tools for sharing specific file types.</p>
                  <div className="tool-list">
                    <button className="tool-row" onClick={() => s(`images`)}>
                      <span className="tool-icon violet">
                        <ImageIcon size={21} strokeWidth={1.7} />
                      </span>
                      <span className="tool-copy">
                        <strong>
                          Image gallery<span className="new-label">NEW</span>
                        </strong>
                        <span>Share images as a browsable gallery.</span>
                      </span>
                      <ChevronRightIcon size={16} className="tool-arrow" />
                    </button>
                    <button className="tool-row" onClick={() => s(`pdf`)}>
                      <span className="tool-icon peach">
                        <FileTextIcon size={21} strokeWidth={1.7} />
                      </span>
                      <span className="tool-copy">
                        <strong>PDF workspace</strong>
                        <span>Read and share PDF documents.</span>
                      </span>
                      <ChevronRightIcon size={16} className="tool-arrow" />
                    </button>
                    <button className="tool-row" onClick={Ue}>
                      <span className="tool-icon blue">
                        <CodeXmlIcon size={21} strokeWidth={1.7} />
                      </span>
                      <span className="tool-copy">
                        <strong>Code explorer</strong>
                        <span>Browse, edit, and share code projects.</span>
                      </span>
                      <ChevronRightIcon size={16} className="tool-arrow" />
                    </button>
                  </div>
                  <div className="toolkit-note">
                    <QrCodeIcon size={18} />
                    <span>
                      QR codes for every ZIP, PDF, and gallery.
                      <br />
                      <small>Scan with a phone to open the share.</small>
                    </span>
                    <button aria-label="Learn how sharing works" onClick={() => s(`how`)}>
                      <ArrowUpRightIcon size={15} />
                    </button>
                  </div>
                </section>
                <button className="privacy-panel" onClick={() => s(`privacy`)}>
                  <div className="privacy-copy">
                    <span className="privacy-eyebrow">
                      <i />
                      PRIVACY
                    </span>
                    <strong>
                      Unlisted links.
                      <br />
                      Private by default.
                    </strong>
                    <span>
                      No accounts. No public directory.
                      <br />
                      Optional password encryption.
                    </span>
                  </div>
                  <LockArt />
                  <ArrowUpRightIcon className="privacy-arrow" size={15} />
                </button>
              </motion.aside>
            </div>
          </div>
        )}
        {e === `viewer` && I && (
          <WorkspaceViewer
            initialFiles={I.files}
            title={I.title}
            example={I.example}
            protectedShare={!!I.share?.isPasswordProtected}
            sharing={j}
            onDirtyChange={ne}
            onBack={Le}
            onNotify={Ie}
            onQr={I.share ? () => We(I.share) : void 0}
            onShare={async (e) => {
              if (!Fe.current) {
                ((Fe.current = !0), M(!0));
                try {
                  await Ve(e, I.title, 7, I.password || ``);
                } catch (e) {
                  Ie(mG(e, `Could not create the share.`), !0);
                } finally {
                  ((Fe.current = !1), M(!1));
                }
              }
            }}
            key={I.share?.shareId || I.title}
          />
        )}
        {e === `success` && re && (
          <motion.section className="success-page content-width" {...fG}>
            <div className="success-top">
              <div className="eyebrow">
                <i />
                SHARE CREATED
              </div>
              <h1>
                {"Your files are  "}
                <span>ready to share.</span>
              </h1>
              <p>Your share link and QR code are ready.</p>
            </div>
            <div className="success-panel">
              <ShineBorder shineColor={[`#3868ef`, `#4e9479`, `#86a4ff`]} borderWidth={1.25} duration={14} />
              <span className="success-check">
                <CheckIcon size={25} strokeWidth={2} />
              </span>
              <h2>Your share link is ready.</h2>
              <p className="success-filename">
                {re.name}
                <span className="text-dot" />
                {re.fileCount}
                {" file"}
                {re.fileCount === 1 ? `` : `s`}
                <span className="text-dot" />
                {SW(re.totalSizeBytes)}
              </p>
              <div className="success-link">
                <Link2Icon size={18} />
                <input
                  aria-label="Share link"
                  value={re.shareUrl}
                  readOnly={!0}
                  onClick={(e) => e.currentTarget.select()}
                />
                <button
                  className="primary-button"
                  onClick={async () => {
                    try {
                      (await WW(re.shareUrl), oe(!0), Ie(`Link copied to clipboard.`));
                    } catch (e) {
                      Ie(e.message, !0);
                    }
                  }}
                >
                  {ae ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                  {ae ? `Copied` : `Copy link`}
                </button>
              </div>
              <div className="share-link-explanation">
                <span>
                  <ShieldCheckIcon size={16} />
                </span>
                <div>
                  <strong>Anyone with the link can access these files.</strong>
                  <p>
                    Anyone with this link or QR code can view and download these files until the link expires.
                  </p>
                </div>
              </div>
              <div className="success-details">
                <span>
                  <Clock3Icon size={14} />
                  {CW(re.expiresAtMs)}
                </span>
                <span>
                  {re.isPasswordProtected ? <LockKeyholeIcon size={14} /> : <ShieldCheckIcon size={14} />}
                  {re.isPasswordProtected ? `Password protected` : `No password`}
                </span>
                <button onClick={() => s(`privacy`)}>
                  Privacy details
                  <ArrowUpRightIcon size={11} />
                </button>
              </div>
              <div className="mt-4 text-left">
                <ExpiryCountdown
                  variant="card"
                  expiresAt={new Date(re.expiresAtMs).toISOString()}
                  expiresAtMs={re.expiresAtMs}
                  createdAt={new Date(re.createdAtMs).toISOString()}
                  expiryOption={re.expiryOption}
                />
              </div>
              <div className="success-actions">
                <button className="primary-button" onClick={() => t(`viewer`)}>
                  <FolderOpenIcon size={16} />
                  Open workspace
                  <ArrowRightIcon size={16} />
                </button>
                <button className="secondary-button" onClick={() => We(re)}>
                  <QrCodeIcon size={16} />
                  QR code
                </button>
              </div>
            </div>
            <button
              className="text-button another-upload"
              onClick={() => {
                (p([]), h(void 0), w(``), S(!1), F(``), Le());
              }}
            >
              <PlusIcon size={15} />
              Share something else
            </button>
            <button className="text-button another-upload" onClick={openShares}>
              <Share2Icon size={15} />
              View active shares
            </button>
          </motion.section>
        )}
        {e === `loading` && (
          <div className="page-message">
            <DriveVideo variant="Orbit" label={ee || `Opening share...`} />
            <h1>Opening share...</h1>
            <p>Retrieving your files.</p>
          </div>
        )}
        {e === `error` && (
          <div className="page-message">
            <span className="page-message-icon">
              <Link2Icon size={29} />
            </span>
            <h1>This link is unavailable.</h1>
            <p>{Te}</p>
            <button className="primary-button" onClick={Le}>
              Back to workspace
              <ArrowRightIcon size={15} />
            </button>
          </div>
        )}
      </main>
      <footer className="footer">
        <div className="content-width footer-inner">
          <div className="footer-brand">
            <LogoMark small={!0} />
            <strong>ZipLink</strong>
            <span className="footer-brand-divider" />
            <span>Secure file sharing.</span>
          </div>
          <div className="footer-links">
            <span>Links expire automatically.</span>
            <button onClick={() => s(`privacy`)}>
              Privacy
              <ArrowUpRightIcon size={11} />
            </button>
            <button onClick={() => s(`limits`)}>
              Limits
              <ArrowUpRightIcon size={11} />
            </button>
          </div>
        </div>
      </footer>
      <input
        ref={De}
        type="file"
        multiple={!0}
        className="hidden-input"
        aria-label="Upload files"
        onChange={(e) => void Be(e.target.files)}
      />
      <input
        ref={Oe}
        type="file"
        multiple={!0}
        className="hidden-input"
        aria-label="Upload folder"
        webkitdirectory=""
        directory=""
        onChange={(e) => void Be(e.target.files)}
      />
      <input
        ref={ke}
        type="file"
        multiple={!0}
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        className="hidden-input"
        aria-label="Upload images"
        onChange={(e) => void Be(e.target.files, `images`)}
      />
      <input
        ref={Ae}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden-input"
        aria-label="Upload PDF"
        onChange={(e) => void Be(e.target.files, `pdf`)}
      />
      <Modal
        open={o === `how`}
        title="How ZipLink works"
        subtitle="Upload, share a link, and let it expire."
        onClose={() => s(null)}
      >
        <div className="how-steps">
          {[
            {
              number: `01`,
              Icon: CloudUploadIcon,
              title: `Add your files.`,
              text: `Choose files, a folder, a ZIP, a PDF, images, or import a public GitHub repository.`,
            },
            {
              number: `02`,
              Icon: Link2Icon,
              title: `Set expiry and protection.`,
              text: `Choose how long the link stays active and optionally add a password. Your archive is then uploaded securely.`,
            },
            {
              number: `03`,
              Icon: GlobeIcon,
              title: `Share the link.`,
              text: `Copy the link or scan the QR code on any device to browse and download the files.`,
            },
          ].map((e) => (
            <div className="how-step" key={e.number}>
              <span className="step-number">{e.number}</span>
              <span className="step-icon">
                <e.Icon size={20} />
              </span>
              <div>
                <h3>{e.title}</h3>
                <p>{e.text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="info-note">
          <InfoIcon size={16} />
          <p>Every share gets its own URL and QR code. Archives up to 50 MB are supported.</p>
        </div>
        <button
          className="primary-button modal-full-button"
          onClick={() => {
            (s(null), e !== `workspace` && Le());
          }}
        >
          Create a share
          <ArrowRightIcon size={16} />
        </button>
      </Modal>
      <Modal
        open={o === `privacy`}
        title="Privacy and security"
        subtitle="How ZipLink protects your shares."
        onClose={() => s(null)}
      >
        <div className="privacy-details">
          <div>
            <Link2Icon size={20} />
            <div>
              <h3>Unlisted links.</h3>
              <p>
                Each share uses a random, unguessable ID. Shares are never listed publicly, so only people who
                have the link can open them.
              </p>
            </div>
          </div>
          <div>
            <LockKeyholeIcon size={20} />
            <div>
              <h3>Client-side encryption when you want it.</h3>
              <p>
                Password-protected shares are encrypted in your browser using AES-256-GCM and a PBKDF2-derived
                key before upload. Your password is never stored or transmitted.
              </p>
            </div>
          </div>
          <div>
            <Clock3Icon size={20} />
            <div>
              <h3>Automatic link expiration.</h3>
              <p>
                Expired shares can no longer be opened and their files are deleted from the server. Choose 24
                hours, 7 days, or 30 days for each upload.
              </p>
            </div>
          </div>
        </div>
        <div className="info-note">
          <InfoIcon size={16} />
          <p>
            Uploaded code is never executed. Filename warnings are not antivirus or a complete secrets scan.
          </p>
        </div>
      </Modal>
      <Modal
        open={o === `limits`}
        title="Upload limits"
        subtitle="Limits that apply to every share."
        onClose={() => s(null)}
      >
        <div className="limits-table">
          {[
            [`Files per share`, `500 files`],
            [`Upload limit`, `50 MB compressed`],
            [`Extracted ZIP limit`, `150 MB`],
            [`Text preview & context budget`, `512 KB`],
            [`Link expiration`, `24 hours, 7 or 30 days`],
          ].map(([e, t]) => (
            <div key={e}>
              <span>{e}</span>
              <strong>{t}</strong>
            </div>
          ))}
        </div>
        <div className="info-note">
          <ShieldCheckIcon size={17} />
          <p>All file types are supported. Code, Markdown, images, and PDFs include built-in previews.</p>
        </div>
      </Modal>
      <Modal
        open={o === `images`}
        title="Image gallery"
        subtitle="Share images as a scrollable gallery."
        onClose={() => s(null)}
      >
        <button className="tool-upload-zone image-upload-zone" onClick={() => ke.current?.click()}>
          <span>
            <ImageIcon size={34} strokeWidth={1.3} />
          </span>
          <strong>Select your images</strong>
          <p>Choose images to create a gallery link.</p>
          <span className="secondary-button">
            <PlusIcon size={14} />
            Choose images
          </span>
          <small>PNG, JPG, WebP, GIF, AVIF. Up to 50 MB total.</small>
        </button>
        <div className="tool-modal-note">
          <ShieldCheckIcon size={14} />
          <span>Images are shared in their original quality.</span>
        </div>
      </Modal>
      <Modal
        open={o === `pdf`}
        title="PDF workspace"
        subtitle="Share a PDF with a built-in reader."
        onClose={() => s(null)}
      >
        <button className="tool-upload-zone pdf-upload-zone" onClick={() => Ae.current?.click()}>
          <span>
            <FileTextIcon size={34} strokeWidth={1.3} />
          </span>
          <strong>Select a PDF</strong>
          <p>Read, zoom, search, and download from any device or browser.</p>
          <span className="secondary-button">
            <PlusIcon size={14} />
            Choose a PDF
          </span>
          <small>PDF documents up to 50 MB.</small>
        </button>
        <div className="tool-modal-note">
          <LockKeyholeIcon size={14} />
          <span>Your document stays unchanged. Passwords on the original PDF stay intact.</span>
        </div>
      </Modal>
      <Modal
        open={o === `qr`}
        title="Scan to open"
        subtitle={ye?.name || `Scan to open this share.`}
        onClose={() => s(null)}
      >
        <div className="qr-content">
          {xe ? (
            <>
              <div className="qr-image">
                <img src={xe} alt={`QR code to open ${ye?.name}`} />
              </div>
              <p>Scan with a phone camera to open this share.</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  className="primary-button"
                  onClick={() => {
                    let e = document.createElement(`a`);
                    ((e.href = xe), (e.download = `ziplink-qr.png`), e.click());
                  }}
                >
                  <DownloadIcon size={15} />
                  Download QR
                </button>
                {ye && (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      dG({
                        shareUrl: ye.shareUrl,
                        archiveName: ye.name,
                        totalFiles: ye.fileCount,
                        kind: ye.kind === `images` ? `image` : ye.kind,
                        expiresAt: new Date(ye.expiresAtMs).toISOString(),
                      }).catch((e) => Ie(e.message, !0));
                    }}
                  >
                    <ImageIcon size={15} />
                    Share card PNG
                  </button>
                )}
              </div>
            </>
          ) : Ce ? (
            <>
              <span className="qr-unavailable">
                <QrCodeIcon size={38} strokeWidth={1.2} />
              </span>
              <h3>Could not generate QR code.</h3>
              <p>{Ce}</p>
            </>
          ) : (
            <DriveVideo variant="Dots" label="Generating QR code" />
          )}
        </div>
      </Modal>
      <Modal open={le} title="Quick actions" onClose={() => ue(!1)}>
        <div className="command-search">
          <SearchIcon size={19} />
          <input
            ref={je}
            value={de}
            onChange={(e) => fe(e.target.value)}
            placeholder="Find a tool or action..."
            aria-label="Search tools"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="search-results">
          <span className="search-results-label">{de ? `MATCHING RESULTS` : `ACTIONS`}</span>
          {Ke.map((e, t) => (
            <button
              onClick={() => {
                (ue(!1), e.action());
              }}
              key={`${e.name}-${t}`}
            >
              <span>
                <e.icon size={19} />
              </span>
              <span>
                <strong>{e.name}</strong>
                <small>{e.detail}</small>
              </span>
              <ArrowUpRightIcon size={15} />
            </button>
          ))}
          {!Ke.length && <p className="search-empty">No matching actions.</p>}
        </div>
      </Modal>
      <Modal
        open={!!pe}
        title="Password required"
        subtitle={`${pe?.name || `This share`} is password protected.`}
        onClose={() => {
          (me(null), e === `loading` && Le());
        }}
      >
        <form
          className="unlock-form"
          onSubmit={async (e) => {
            if ((e.preventDefault(), pe && !j)) {
              (M(!0), ve(``));
              try {
                await Re(pe, he, !1);
              } catch (e) {
                ve(mG(e, `Could not unlock this share.`));
              } finally {
                M(!1);
              }
            }
          }}
        >
          <span className="unlock-icon">
            <LockKeyholeIcon size={29} />
          </span>
          <label htmlFor="unlock-password">Share password</label>
          <input
            id="unlock-password"
            type="password"
            value={he}
            onChange={(e) => ge(e.target.value)}
            placeholder="The password from your sender"
            required={!0}
            autoComplete="current-password"
          />
          {_e && (
            <p className="form-error" role="alert">
              {_e}
            </p>
          )}
          <button className="primary-button modal-full-button" disabled={j}>
            {j ? <LoaderCircleIcon className="spin" size={16} /> : <LockKeyholeIcon size={16} />}Open share
            <ArrowRightIcon size={16} />
          </button>
          <p className="modal-small-note">Files are decrypted in your browser using the password.</p>
        </form>
      </Modal>
      <AnimatePresence>
        {se && (
          <motion.div
            className={`toast ${se.error ? `toast-error` : ``}`}
            role="status"
            initial={{
              opacity: 0,
              y: 14,
              scale: 0.97,
            }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
            }}
            exit={{
              opacity: 0,
              y: 10,
            }}
          >
            <span>{se.error ? <InfoIcon size={17} /> : <CheckIcon size={17} />}</span>
            <p>{se.message}</p>
            <button onClick={() => ce(null)} aria-label="Dismiss notification">
              <XIcon size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
export default function ZipLinkApp() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </ErrorBoundary>
  );
}
