import Logo from "../assets/Alfred_Logo.svg";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { androidAssistantRequest, hasAndroidAssistantBridge } from "../android/assistantBridge.ts";

export function AndroidAppHeader({ assistantActive, onGoHome, onAssistantHeaderMount }: {
  assistantActive: boolean;
  onGoHome: () => void;
  onAssistantHeaderMount?: (element: HTMLDivElement | null) => void;
}) {
  useEffect(() => {
    // Request after the app document mounts; early native inset events may precede navigation.
    if (hasAndroidAssistantBridge()) void androidAssistantRequest("viewport").catch(() => {});
  }, []);
  return <header className="android-app-header" aria-label="Alfred">
    <button type="button" className="android-header-home" onClick={onGoHome} aria-label="Alfred dashboard"><img src={Logo} alt="" /><span>ALFRED</span></button>
    <div id="android-assistant-header" ref={onAssistantHeaderMount} hidden={!assistantActive} inert={!assistantActive} />
  </header>;
}

/** Keep Assistant actions in the shared header without moving the brand or chat. */
export function AssistantHeaderContent({ children, target }: { children: ReactNode; target?: HTMLElement | null }) {
  return target ? createPortal(<div className="Chat android-header-chat">{children}</div>, target) : children;
}
