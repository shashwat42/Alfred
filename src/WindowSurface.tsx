import { lazy, Suspense, useEffect } from 'react';
import type { WindowSurface as Surface } from './lib/windowSurface.ts';
import { Loader } from './components/reliability/States.tsx';
import { OverlayLoading } from './components/OverlayLoading.tsx';
import { OverlayChrome } from './components/OverlayChrome.tsx';
import { androidAssistantRequest, hasAndroidAssistantBridge } from './android/assistantBridge.ts';

const MainApp = lazy(() => import('./MainApp.tsx'));
const Overlay = lazy(() => import('./overlay/OverlayRoot.tsx'));
const AndroidAssistant = lazy(() => import('./android/AndroidAssistantApp.tsx'));

/** Load only the interface hosted by this WebView. */
export default function WindowSurface({ surface }: { surface: Surface }) {
  useEffect(() => {
    if (surface === 'android-assistant' && hasAndroidAssistantBridge()) {
      // The initial skeleton has committed; the native startup placeholder can
      // now hand over to this document, even while its assistant chunk loads.
      void androidAssistantRequest('ready').catch(() => {});
    }
  }, [surface]);
  const Component = surface === 'android-assistant' ? AndroidAssistant
    : surface === 'desktop-overlay' ? Overlay : MainApp;
  if (surface === 'app') return <Suspense fallback={<Loader label="Getting Alfred ready…" fullscreen />}><Component /></Suspense>;
  return <OverlayChrome platform={surface === 'android-assistant' ? 'android' : 'desktop'}>
    <Suspense fallback={<OverlayLoading platform={surface === 'android-assistant' ? 'android' : 'desktop'} />}><Component /></Suspense>
  </OverlayChrome>;
}
