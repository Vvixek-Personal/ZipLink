import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileImage,
  QrCode,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import { ModalDialog } from './ConfirmModal.tsx';
import { FileTile } from './Illustrations.tsx';
import { formatBytes } from '../shared/zipSecurity.ts';
import {
  copyTextSafe,
  describeShareKind,
  generateQrDataUrl,
  sanitizePublicShareUrl,
  saveShareCardPng,
  triggerDataDownload,
  type ShareKind,
} from '../utils/qrShare.ts';

interface QrShareModalProps {
  open: boolean;
  onClose: () => void;
  shareUrl: string;
  archiveName: string;
  totalFiles: number;
  totalBytes: number;
  kind: ShareKind;
  expiresAt?: string;
}

export const QrShareModal: React.FC<QrShareModalProps> = ({
  open,
  onClose,
  shareUrl,
  archiveName,
  totalFiles,
  totalBytes,
  kind,
  expiresAt,
}) => {
  const cleanUrl = sanitizePublicShareUrl(shareUrl);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  useEffect(() => {
    if (!open || !cleanUrl) return;
    let cancelled = false;
    setQrError('');
    generateQrDataUrl(cleanUrl, 768)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((err) => {
        if (!cancelled) {
          setQrError(err instanceof Error ? err.message : 'Unable to generate QR code.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, cleanUrl]);

  const handleCopy = async () => {
    if (!cleanUrl) return;
    const ok = await copyTextSafe(cleanUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleSaveQr = () => {
    if (!qrDataUrl) return;
    const safeBase = (archiveName.replace(/\.[^.]+$/, '') || 'ziplink').replace(/[^A-Za-z0-9._-]+/g, '-');
    triggerDataDownload(qrDataUrl, `${safeBase}-qr-code.png`);
  };

  const handleSaveCard = async () => {
    if (!cleanUrl || savingCard) return;
    setSavingCard(true);
    try {
      await saveShareCardPng({
        shareUrl: cleanUrl,
        archiveName,
        totalFiles,
        kind,
        expiresAt,
      });
    } finally {
      setSavingCard(false);
    }
  };

  return (
    <ModalDialog open={open} title="QR code for this share" onClose={onClose} maxWidthClass="max-w-lg">
      <div>
        <p className="eyebrow">PUBLIC SHARE QR</p>
        <p className="dialog-description">
          Scan to open <strong className="text-[var(--ink)]">{archiveName}</strong> on another
          device, or download a PNG share card.
        </p>

        <div className="share-summary">
          <FileTile kind={kind} />
          <div>
            <strong>{archiveName}</strong>
            <p>
              <span>{describeShareKind(kind)}</span>
              <i />
              <span>
                {totalFiles} {totalFiles === 1 ? 'file' : 'files'}
              </span>
              <i />
              <span>{formatBytes(totalBytes)}</span>
              {expiresAt && (
                <>
                  <i />
                  <span>
                    Expires{' '}
                    {new Date(expiresAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="qr-preview">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`Scannable QR code for ${archiveName}`}
              width={192}
              height={192}
            />
          ) : (
            <div className="qr-placeholder">
              <QrCode size={56} />
              <p>{qrError || 'Generating QR code…'}</p>
            </div>
          )}
        </div>

        <div className="qr-caption">
          <ScanLine size={14} />
          <span>Scan with your phone’s camera</span>
        </div>

        <div className="share-action-grid">
          <button type="button" onClick={() => void handleCopy()} disabled={!cleanUrl}>
            {copied ? <Check size={18} /> : <Copy size={18} />}
            <span>{copied ? 'Link copied' : 'Copy public link'}</span>
          </button>
          <button type="button" onClick={handleSaveQr} disabled={!qrDataUrl}>
            <Download size={18} />
            <span>Save QR PNG</span>
          </button>
          <button type="button" onClick={() => void handleSaveCard()} disabled={!cleanUrl || savingCard}>
            <FileImage size={18} />
            <span>{savingCard ? 'Rendering…' : 'Save share card'}</span>
          </button>
        </div>

        <p className="dialog-fineprint">
          <ShieldCheck size={13} />
          <span>
            Generated in your browser. Only the read-only public link is encoded — private owner
            edit and delete tokens are excluded.
          </span>
        </p>
      </div>
    </ModalDialog>
  );
};
