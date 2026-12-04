import React from 'react';
import {
  Check,
  Clock3,
  CloudUpload,
  KeyRound,
  Link2,
  Monitor,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import type { AppLimitsInfo, UploadSuccessPayload } from '../shared/types.ts';
import { formatBytes } from '../shared/zipSecurity.ts';
import { ModalDialog } from './ConfirmModal.tsx';
import { UploadDropzonePanel } from './UploadWorkspace.tsx';

export type WorkspaceDialogKind = 'how' | 'privacy' | 'limits' | 'image';

interface InfoDialogsProps {
  openDialog: WorkspaceDialogKind | null;
  limits: AppLimitsInfo | null;
  onOpenDialog: (kind: WorkspaceDialogKind) => void;
  onClose: () => void;
  onImageShareSuccess: (payload: UploadSuccessPayload) => void;
}

export const InfoDialogs: React.FC<InfoDialogsProps> = ({
  openDialog,
  limits,
  onOpenDialog,
  onClose,
  onImageShareSuccess,
}) => {
  const maxCompressedBytes = limits?.maxCompressedBytes ?? 50 * 1024 * 1024;
  const maxExtractedBytes = limits?.maxExtractedBytes ?? 200 * 1024 * 1024;
  const maxEntryCount = limits?.maxEntryCount ?? 500;
  const maxTextPreviewBytes = limits?.maxTextPreviewBytes ?? 512 * 1024;
  const maxContextMdBytes = limits?.maxContextMdBytes ?? 2 * 1024 * 1024;

  const titles: Record<WorkspaceDialogKind, string> = {
    how: 'How ZipLink works',
    privacy: 'Private by design.',
    limits: 'Upload limits',
    image: 'Create an image share',
  };

  return (
    <ModalDialog
      open={openDialog !== null}
      title={openDialog ? titles[openDialog] : ''}
      onClose={onClose}
      maxWidthClass={openDialog === 'image' ? 'max-w-xl' : 'max-w-lg'}
    >
      {openDialog === 'how' && (
        <div>
          <p className="eyebrow">WORKSPACE GUIDE</p>
          <p className="dialog-description">
            From a file on your device to a clean handoff in three simple steps.
          </p>
          <div className="guide-steps">
            {[
              {
                n: '01',
                Icon: CloudUpload,
                h: 'Drop in files or folders',
                p: 'Drop any files, whole folders, a ZIP archive, a PDF, or images. Multi-file and folder drops are zipped directly in your browser.',
              },
              {
                n: '02',
                Icon: Clock3,
                h: 'Set or extend expiration',
                p: 'Choose 24 hours, 7 days, or 30 days—and extend active shares later with your owner token without re-uploading.',
              },
              {
                n: '03',
                Icon: Share2,
                h: 'Send link or QR code',
                p: 'Share the public link, save a scannable QR code for the ZIP or PDF, or download a share card. No recipient account needed.',
              },
            ].map((s) => (
              <div key={s.n}>
                <span className="step-number">{s.n}</span>
                <section>
                  <h3>{s.h}</h3>
                  <p>{s.p}</p>
                </section>
              </div>
            ))}
          </div>
          <div className="info-note">
            <KeyRound size={18} />
            <span>
              Keep your private owner links to edit text files, extend expiration, inspect diffs,
              restore originals, or revoke a share early.
            </span>
          </div>
          <div className="dialog-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => onOpenDialog('limits')}
            >
              Upload limits
            </button>
            <button type="button" className="primary-button" onClick={onClose}>
              <Check size={15} />
              <span>Got it</span>
            </button>
          </div>
        </div>
      )}

      {openDialog === 'privacy' && (
        <div>
          <p className="eyebrow">WORKSPACE GUIDE</p>
          <p className="dialog-description">Simple, transparent controls for every handoff.</p>
          <div className="privacy-features">
            {[
              {
                Icon: Link2,
                h: 'Unlisted, not public',
                p: 'Your share is not listed in a public directory. Anyone with its link can read and download it, so share thoughtfully.',
              },
              {
                Icon: Clock3,
                h: 'A built-in expiration date',
                p: 'On expiry, the share becomes unavailable. Stored files, original copies, saved edits, and exports are automatically removed.',
              },
              {
                Icon: KeyRound,
                h: 'Separate owner controls',
                p: 'Private edit and delete keys are separate from the public link. QR codes and share cards never include those keys.',
              },
              {
                Icon: Monitor,
                h: 'Local reading tools',
                p: 'PDF reading, page image export, QR rendering, and optional English OCR run in your browser.',
              },
            ].map((v) => (
              <div key={v.h}>
                <span>
                  <v.Icon size={18} />
                </span>
                <section>
                  <h3>{v.h}</h3>
                  <p>{v.p}</p>
                </section>
              </div>
            ))}
          </div>
          <button type="button" className="primary-button w-full mt-5" onClick={onClose}>
            <Check size={15} />
            <span>Got it</span>
          </button>
        </div>
      )}

      {openDialog === 'limits' && (
        <div>
          <p className="eyebrow">WORKSPACE GUIDE</p>
          <p className="dialog-description">
            Practical boundaries keep uploads fast, deterministic, and safe.
          </p>
          <div className="limit-table">
            {[
              ['Upload formats', 'Any files & folders (auto-zipped), ZIP, PDF, Images'],
              ['Maximum upload', formatBytes(maxCompressedBytes)],
              ['Extracted archive', formatBytes(maxExtractedBytes)],
              ['Files per archive', String(maxEntryCount)],
              ['Images per gallery', '30 images'],
              ['Inline text editing', `${formatBytes(maxTextPreviewBytes)} per file`],
              ['Context export budget', formatBytes(maxContextMdBytes)],
              ['Link expiration', '24h, 7d, or 30d (extendable by owner)'],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p className="info-note">
            <ShieldCheck size={17} />
            <span>
              Encrypted archives and unsafe file paths are rejected. Nested archives are kept as
              files, not extracted.
            </span>
          </p>
          <div className="dialog-actions">
            <button type="button" className="primary-button" onClick={onClose}>
              <Check size={15} />
              <span>Got it</span>
            </button>
          </div>
        </div>
      )}

      {openDialog === 'image' && (
        <div>
          <p className="eyebrow">SHARING TOOLKIT</p>
          <p className="dialog-description">
            Select up to 30 images or paste from your clipboard to publish an unlisted gallery with a
            scannable QR code.
          </p>
          <UploadDropzonePanel
            limits={limits}
            imagesOnly
            onUploadSuccess={(payload) => {
              onClose();
              onImageShareSuccess(payload);
            }}
          />
        </div>
      )}
    </ModalDialog>
  );
};
