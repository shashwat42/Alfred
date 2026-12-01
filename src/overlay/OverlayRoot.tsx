import { AuthProvider } from '../auth/AuthContext.tsx';
import { useAuth } from '../auth/authContext.ts';
import { OverlaySessionBoundary } from '../components/OverlaySessionBoundary.tsx';
import OverlayApp from './OverlayApp.tsx';
import { positionOverlayAtTop } from '../lib/overlayWindow.ts';
import { useEffect, useState } from 'react';
import { isTauri } from '../auth/auth.ts';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';

function AccountOverlay() {
  const accountId = useAuth().session?.account.id;
  return <OverlayApp key={accountId} />;
}

function dismissOverlay() {
  if (isTauri()) void getCurrentWebviewWindow().close().catch(() => {});
}

export default function OverlayRoot() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let disposed = false;
    void positionOverlayAtTop().then(async () => {
      if (disposed) return;
      setReady(true);
      if (isTauri()) {
        const win = getCurrentWebviewWindow(); await win.show(); await win.setFocus().catch(() => {});
        // Keep every pixel transparent while the compositor maps/maximizes the
        // native window. Reveal only once it is settled at its final position.
        await new Promise(resolve => window.setTimeout(resolve, 300));
      }
      if (!disposed) window.dispatchEvent(new Event('alfred:overlay-reveal'));
    }).catch(() => {});
    return () => { disposed = true; };
  }, []);
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) dismissOverlay();
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, []);
  return <div className={ready ? 'overlay-window-surface is-ready' : 'overlay-window-surface'} onClick={event => {
    if (!(event.target as Element).closest('[data-overlay-content]')) dismissOverlay();
  }}><AuthProvider><OverlaySessionBoundary><AccountOverlay /></OverlaySessionBoundary></AuthProvider></div>;
}
