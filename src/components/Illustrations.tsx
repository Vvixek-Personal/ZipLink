import React from 'react';
import type { ShareKind } from '../utils/qrShare.ts';

export const BrandMark: React.FC<{ small?: boolean }> = ({ small = false }) => {
  return (
    <svg
      width={small ? 25 : 35}
      height={small ? 27 : 37}
      viewBox="0 0 37 40"
      fill="none"
      aria-hidden="true"
    >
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
  );
};

export const FlightArt: React.FC = () => {
  return (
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
  );
};

export const FolderArt: React.FC<{ image?: boolean }> = ({ image = false }) => {
  return (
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
              {image ? 'IMG' : 'ZIP'}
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
        <g transform="translate(92 85)" stroke="#E3EDFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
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
  );
};

export const LockArt: React.FC = () => {
  return (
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
};

export const FileTile: React.FC<{ kind: ShareKind }> = ({ kind }) => {
  return (
    <span className={`file-tile ${kind}`}>
      <svg width="30" height="34" viewBox="0 0 33 37" fill="none" aria-hidden="true">
        {kind === 'image' ? (
          <>
            <rect
              x="2"
              y="5"
              width="23"
              height="26"
              rx="2.5"
              transform="rotate(-8 13 19)"
              fill="#D5EADF"
              stroke="#72AB8C"
            />
            <rect x="7" y="6" width="24" height="27" rx="3" fill="#FBFFFC" stroke="#6AA985" />
            <rect x="10" y="10" width="18" height="17" rx="1.5" fill="#C4E2CF" />
            <path d="m10 25 6-9 5 6 3-4 4 8z" fill="#73A88B" />
            <circle cx="23" cy="14" r="2" fill="#F5FCF4" />
          </>
        ) : (
          <>
            <path
              d="M7 2h14l8 8v22a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"
              fill={kind === 'archive' ? '#F2F6FF' : '#FFF5EE'}
              stroke={kind === 'archive' ? '#6E94E9' : '#D89B77'}
              strokeWidth="1.3"
            />
            <path
              d="M21 2v7a1 1 0 0 0 1 1h7"
              fill={kind === 'archive' ? '#CFDEFF' : '#F4D1B5'}
              stroke={kind === 'archive' ? '#6E94E9' : '#D89B77'}
              strokeWidth="1.2"
            />
            {kind === 'archive' ? (
              <>
                <path d="M13 3v12" stroke="#81A4ED" strokeWidth="3" strokeDasharray="2 1" />
                <rect x="11" y="13" width="4" height="5" rx="1" fill="#7A9BE4" />
              </>
            ) : (
              <path d="M10 12h7m-7 4h12" stroke="#D9AB8D" strokeWidth="1.5" />
            )}
            <rect x="2" y="21" width="22" height="10" rx="2.5" fill={kind === 'archive' ? '#7296E6' : '#D99067'} />
            <text
              x="13"
              y="28.6"
              fontFamily="monospace"
              fontWeight="700"
              fontSize="7.7"
              textAnchor="middle"
              fill="white"
            >
              {kind === 'archive' ? 'ZIP' : 'PDF'}
            </text>
          </>
        )}
      </svg>
    </span>
  );
};
