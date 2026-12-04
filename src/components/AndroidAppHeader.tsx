import Logo from "../assets/Alfred_Logo.svg";
import { useEffect } from "react";
import { androidAssistantRequest, hasAndroidAssistantBridge } from "../android/assistantBridge.ts";

export function AndroidAppHeader({ assistantActive, onGoHome }: {
  assistantActive: boolean;
  onGoHome: () => void;
}) {
  useEffect(() => {
    // Request after the app document mounts; early native inset events may precede navigation.
    if (hasAndroidAssistantBridge()) void androidAssistantRequest("viewport").catch(() => {});
  }, []);
  // The Assistant owns its centered brand and its two header actions.
  if (assistantActive) return null;
  return <header className="android-app-header" aria-label="Alfred">
    <button type="button" className="android-header-home" onClick={onGoHome} aria-label="Alfred dashboard"><img src={Logo} alt="" /><span>ALFRED</span></button>
  </header>;
}
