import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Check, LoaderCircle, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface DeleteShareViewProps {
  shareId: string;
  initialToken: string;
  onNavigateHome: () => void;
}

export const DeleteShareView: React.FC<DeleteShareViewProps> = ({
  shareId,
  initialToken,
  onNavigateHome,
}) => {
  const [token, setToken] = useState(initialToken);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim() || isDeleting) return;
    setIsDeleting(true);
    setError(null);

    try {
      const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
        method: 'DELETE',
        headers: {
          'X-Delete-Token': token.trim(),
        },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error || `Delete failed (${res.status}).`);
      }
      setDeleted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete share.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[640px] py-8 sm:py-12 animate-ziplink-rise">
      <section className="rounded-[22px] border border-[var(--line)] bg-[var(--surface)] p-7 sm:p-9 shadow-[var(--shadow)]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={deleted ? 'deleted' : 'confirm'}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <span
              aria-hidden="true"
              className={`mb-5 grid h-11 w-11 place-items-center rounded-[14px] ${
                deleted
                  ? 'bg-[var(--green-soft)] text-[var(--green)]'
                  : 'bg-[var(--danger-soft)] text-[var(--danger)]'
              }`}
            >
              {deleted ? <Check className="h-5 w-5" /> : <X className="h-5 w-5" />}
            </span>

            <p
              className={`font-mono text-[10px] font-medium tracking-[0.11em] ${
                deleted ? 'text-[var(--green)]' : 'text-[var(--danger)]'
              }`}
            >
              Share controls
            </p>

            <h1 className="mt-2 text-[28px] sm:text-[32px] font-semibold tracking-[-0.055em] text-[var(--ink)]">
              {deleted ? 'Share removed.' : 'Revoke this share?'}
            </h1>

            <p className="mt-2 max-w-[520px] text-[13px] leading-[1.75] text-[var(--muted)]">
              {deleted ? (
                <>
                  All extracted files, saved edits, originals, and generated outputs for{' '}
                  <code className="font-mono text-xs text-[var(--ink)]">{shareId}</code> have been
                  permanently removed.
                </>
              ) : (
                <>
                  This permanently deletes the archive, saved edits, originals,{' '}
                  <code className="font-mono text-xs text-[var(--ink)]">context.md</code>, and{' '}
                  <code className="font-mono text-xs text-[var(--ink)]">manifest.json</code> for share{' '}
                  <code className="font-mono text-xs text-[var(--ink)]">{shareId}</code>.
                </>
              )}
            </p>
          </motion.div>
        </AnimatePresence>

        {!deleted && (
          <form onSubmit={(e) => void handleDelete(e)} className="mt-7 space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="delete-token-input"
                className="block font-mono text-[10px] font-medium tracking-[0.09em] text-[var(--muted)]"
              >
                Delete token
              </label>
              <input
                id="delete-token-input"
                type="text"
                required
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your one-time delete token"
                className="h-[45px] w-full rounded-[10px] border border-[var(--line)] bg-[var(--soft)] px-3 font-mono text-xs text-[var(--ink)] outline-none focus:border-[var(--green)]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--danger)_30%,var(--line))] bg-[var(--danger-soft)] px-3 py-2.5 text-xs text-[var(--danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isDeleting || !token.trim()}
              className="inline-flex min-h-[45px] w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--danger)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isDeleting ? (
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <X className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isDeleting ? 'Removing share...' : 'Permanently remove share'}</span>
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={onNavigateHome}
          className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] transition-colors hover:text-[var(--green)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to ZipLink</span>
        </button>
      </section>
    </div>
  );
};
