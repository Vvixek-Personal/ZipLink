import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import type { AppLimitsInfo, ThemePreference, UploadSuccessPayload } from './shared/types.ts';
import {
  applyThemeToDocument,
  getSavedThemePreference,
  saveThemePreference,
} from './utils/theme.ts';
import { TopBar } from './components/TopBar.tsx';
import { UploadWorkspace } from './components/UploadWorkspace.tsx';
import { UploadSuccess } from './components/UploadSuccess.tsx';
import { ShareView } from './components/ShareView.tsx';
import { DeleteShareView } from './components/DeleteShareView.tsx';
import { ModalDialog } from './components/ConfirmModal.tsx';

type RouteState =
  | { view: 'upload' }
  | { view: 'share'; shareId: string; editToken: string }
  | { view: 'delete'; shareId: string; token: string };

function extractEditTokenFromLocation(): string {
  const hash = window.location.hash || '';
  if (hash.startsWith('#')) {
    const hashParams = new URLSearchParams(hash.slice(1));
    const fromHash = hashParams.get('edit');
    if (fromHash) return fromHash;
  }
  const searchParams = new URLSearchParams(window.location.search);
  return searchParams.get('edit') ?? '';
}

function parseLocationRoute(): RouteState {
  const pathname = window.location.pathname;
  const shareMatch = pathname.match(/^\/s\/([A-Za-z0-9_-]{8,64})\/?$/);
  if (shareMatch) {
    return {
      view: 'share',
      shareId: shareMatch[1],
      editToken: extractEditTokenFromLocation(),
    };
  }

  const deleteMatch = pathname.match(/^\/delete\/([A-Za-z0-9_-]{8,64})\/?$/);
  if (deleteMatch) {
    const params = new URLSearchParams(window.location.search);
    return {
      view: 'delete',
      shareId: deleteMatch[1],
      token: params.get('token') ?? '',
    };
  }

  return { view: 'upload' };
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocationRoute());
  const [uploadSuccess, setUploadSuccess] = useState<UploadSuccessPayload | null>(null);
  const [limits, setLimits] = useState<AppLimitsInfo | null>(null);

  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    getSavedThemePreference(),
  );
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    applyThemeToDocument(getSavedThemePreference()),
  );
  const [shareDirty, setShareDirty] = useState(false);
  const [leavePromptOpen, setLeavePromptOpen] = useState(false);

  useEffect(() => {
    setEffectiveTheme(applyThemeToDocument(themePreference));
    saveThemePreference(themePreference);

    if (themePreference !== 'system' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      setEffectiveTheme(applyThemeToDocument('system'));
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [themePreference]);

  useEffect(() => {
    const handleLocationChange = () => {
      setRoute(parseLocationRoute());
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  useEffect(() => {
    fetch('/api/limits')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setLimits(data as AppLimitsInfo);
      })
      .catch(() => undefined);
  }, []);

  // Ensure share and delete pages declare noindex in DOM as well as HTTP X-Robots-Tag
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (route.view === 'share' || route.view === 'delete') {
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'robots';
        document.head.appendChild(meta);
      }
      meta.content = 'noindex';
    } else if (meta) {
      meta.remove();
    }
  }, [route.view]);

  const navigateTo = (path: string) => {
    if (window.location.pathname + window.location.search + window.location.hash !== path) {
      window.history.pushState(null, '', path);
    }
    setRoute(parseLocationRoute());
    setShareDirty(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const performNavigateHome = () => {
    setUploadSuccess(null);
    setLeavePromptOpen(false);
    navigateTo('/');
  };

  const handleNavigateHome = () => {
    if (route.view === 'share' && shareDirty) {
      setLeavePromptOpen(true);
      return;
    }
    performNavigateHome();
  };

  const activeTopBarRoute =
    route.view === 'share' ? 'share' : route.view === 'delete' ? 'delete' : 'upload';

  const isShareView = route.view === 'share';
  const containerWidthClass = isShareView ? 'max-w-[1460px]' : 'max-w-[1220px]';

  const activeViewKey =
    route.view === 'upload'
      ? uploadSuccess
        ? `upload-success:${uploadSuccess.shareId}`
        : 'upload-workspace'
      : route.view === 'share'
        ? `share:${route.shareId}`
        : `delete:${route.shareId}`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col text-[var(--ink)]">
        <TopBar
          activeRoute={activeTopBarRoute}
          onNavigateHome={handleNavigateHome}
          themePreference={themePreference}
          onThemeChange={setThemePreference}
          wideContainer={isShareView}
        />

        <main className={`flex-1 mx-auto w-full ${containerWidthClass} px-4 py-8 sm:px-7 sm:py-12`}>
          <AnimatePresence mode="wait" initial={false}>
            {route.view === 'upload' && !uploadSuccess && (
              <motion.div
                key={activeViewKey}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <UploadWorkspace
                  limits={limits}
                  onUploadSuccess={(payload) => {
                    setUploadSuccess(payload);
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }}
                />
              </motion.div>
            )}

            {route.view === 'upload' && uploadSuccess && (
              <motion.div
                key={activeViewKey}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <UploadSuccess
                  result={uploadSuccess}
                  onOpenShare={(shareId, editToken) => {
                    const target = editToken
                      ? `/s/${encodeURIComponent(shareId)}#edit=${encodeURIComponent(editToken)}`
                      : `/s/${encodeURIComponent(shareId)}`;
                    navigateTo(target);
                  }}
                  onResetToUpload={performNavigateHome}
                />
              </motion.div>
            )}

            {route.view === 'share' && (
              <motion.div
                key={activeViewKey}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <ShareView
                  shareId={route.shareId}
                  initialEditToken={route.editToken}
                  effectiveTheme={effectiveTheme}
                  maxTextPreviewBytes={limits?.maxTextPreviewBytes}
                  storageDriver={limits?.storageDriver}
                  onNavigateHome={performNavigateHome}
                  onDirtyChange={setShareDirty}
                />
              </motion.div>
            )}

            {route.view === 'delete' && (
              <motion.div
                key={activeViewKey}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <DeleteShareView
                  shareId={route.shareId}
                  initialToken={route.token}
                  onNavigateHome={performNavigateHome}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

      <footer className="mt-auto border-t border-[var(--line)]">
        <div
          className={`mx-auto grid ${containerWidthClass} grid-cols-1 gap-3 px-4 py-6 text-xs text-[var(--muted)] sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:px-7`}
        >
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleNavigateHome();
            }}
            className="w-fit text-sm font-bold tracking-[-0.04em] text-[var(--ink)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            ZipLink<span className="text-[var(--lime)]">.</span>
          </a>

          <span className="sm:text-center">
            Thoughtful sharing, without the leftovers ·{' '}
            {limits?.storageDriver === 'gcs'
              ? 'Google Cloud Storage + Firestore'
              : 'Isolated server storage'}
          </span>

          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex w-fit items-center gap-1 transition-colors hover:text-[var(--ink)] sm:justify-self-end"
          >
            <span>Back to top</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </footer>

      <ModalDialog
        open={leavePromptOpen}
        title="Leave with unsaved changes?"
        onClose={() => setLeavePromptOpen(false)}
      >
        <div className="space-y-4 text-sm text-[var(--muted)]">
          <p>
            You have unsaved edits in this workspace. If you navigate away now, those unsaved
            changes will be lost.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLeavePromptOpen(false)}
              className="rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--line-strong)]"
            >
              Stay in editor
            </button>
            <button
              type="button"
              onClick={performNavigateHome}
              className="rounded-[10px] bg-[var(--danger)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              Discard &amp; leave
            </button>
          </div>
        </div>
      </ModalDialog>
      </div>
    </MotionConfig>
  );
}
