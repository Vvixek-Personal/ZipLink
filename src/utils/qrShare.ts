import type { ShareFileEntry } from '../shared/types.ts';

export type ShareKind = 'archive' | 'document' | 'image';

export const SAFE_RASTER_IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

export function detectShareKind(
  archiveName: string,
  files?: Array<Pick<ShareFileEntry, 'relativePath'>>,
): ShareKind {
  if (/\.pdf$/i.test(archiveName)) return 'document';
  if (files && files.length > 0 && files.every((f) => SAFE_RASTER_IMAGE_EXT.test(f.relativePath))) {
    return 'image';
  }
  if (SAFE_RASTER_IMAGE_EXT.test(archiveName) || /\bcollection$/i.test(archiveName)) {
    return 'image';
  }
  return 'archive';
}

export function describeShareKind(kind: ShareKind): string {
  switch (kind) {
    case 'document':
      return 'PDF document';
    case 'image':
      return 'Image gallery';
    default:
      return 'ZIP archive';
  }
}

export function sanitizePublicShareUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
    if (
      (u.protocol !== 'http:' && u.protocol !== 'https:') ||
      u.username ||
      u.password ||
      /\/delete\//.test(u.pathname)
    ) {
      return '';
    }
    if (/\/s\/[A-Za-z0-9_-]{8,64}\/?$/.test(u.pathname)) {
      u.hash = '';
      u.searchParams.delete('edit');
      u.searchParams.delete('token');
    }
    return u.href;
  } catch {
    return '';
  }
}

export function buildPublicShareUrl(shareId: string): string {
  if (typeof window === 'undefined') return `/s/${encodeURIComponent(shareId)}`;
  return `${window.location.origin}/s/${encodeURIComponent(shareId)}`;
}

export async function generateQrDataUrl(publicUrl: string, width = 768): Promise<string> {
  const cleanUrl = sanitizePublicShareUrl(publicUrl);
  if (!cleanUrl) {
    throw new Error('Only public http(s) share links can be encoded as a QR code.');
  }
  const { toDataURL } = await import('qrcode');
  return toDataURL(cleanUrl, {
    width,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#172945ff', light: '#ffffffff' },
  });
}

export function triggerDataDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function saveShareCardPng(params: {
  shareUrl: string;
  archiveName: string;
  totalFiles: number;
  kind: ShareKind;
  expiresAt?: string;
}): Promise<void> {
  const cleanUrl = sanitizePublicShareUrl(params.shareUrl);
  if (!cleanUrl) {
    throw new Error('Invalid public share link.');
  }
  const { toDataURL } = await import('qrcode');
  const qr = await toDataURL(cleanUrl, {
    width: 340,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#17253eff', light: '#ffffffff' },
  });

  const image = new Image();
  image.src = qr;
  await image.decode();
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image generation is unavailable in this browser.');

  ctx.fillStyle = '#edf2ff';
  ctx.fillRect(0, 0, 1200, 640);

  ctx.fillStyle = '#d1dcf7';
  for (let x = 720; x < 1200; x += 20) {
    for (let y = 12; y < 640; y += 20) {
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = '#3563e8';
  ctx.fillRect(0, 0, 12, 640);

  ctx.fillStyle = '#315dd5';
  ctx.font = '700 24px "DM Sans", sans-serif';
  ctx.fillText('ZipLink', 58, 77);

  ctx.fillStyle = '#57709c';
  ctx.font = '600 15px monospace';
  ctx.fillText('SHARED FILE HANDOFF', 60, 186);

  ctx.fillStyle = '#17253e';
  let size = 54;
  let label = params.archiveName;
  ctx.font = `700 ${size}px Manrope, sans-serif`;
  while (ctx.measureText(label).width > 675 && size > 27) {
    size--;
    ctx.font = `700 ${size}px Manrope, sans-serif`;
  }
  while (ctx.measureText(label).width > 675 && label.length > 8) {
    label = `${label.slice(0, -2)}…`;
  }
  ctx.fillText(label, 57, 267);

  ctx.fillStyle = '#53627a';
  ctx.font = '400 23px "DM Sans", sans-serif';
  ctx.fillText(
    `${params.totalFiles} ${params.totalFiles === 1 ? 'file' : 'files'}  ·  ${describeShareKind(params.kind)}`,
    60,
    318,
  );

  ctx.fillStyle = '#244fc9';
  ctx.font = '600 21px "DM Sans", sans-serif';
  ctx.fillText('Scan the QR code to open this share.', 60, 501);

  ctx.fillStyle = '#6a758a';
  ctx.font = '400 17px "DM Sans", sans-serif';
  ctx.fillText(
    params.expiresAt
      ? `Available until ${new Date(params.expiresAt).toLocaleDateString(undefined, {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })}`
      : 'Temporary unlisted ZipLink share.',
    60,
    541,
  );

  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(786, 126, 356, 390, 22);
  ctx.fill();
  ctx.drawImage(image, 804, 140, 320, 320);

  ctx.font = '600 15px monospace';
  ctx.fillStyle = '#607195';
  ctx.textAlign = 'center';
  ctx.fillText('SCAN TO OPEN', 964, 485);

  const safeFileBase = (params.archiveName.replace(/\.[^.]+$/, '') || 'ziplink').replace(/[^A-Za-z0-9._-]+/g, '-');
  triggerDataDownload(canvas.toDataURL('image/png'), `${safeFileBase}-share-card.png`);
}
