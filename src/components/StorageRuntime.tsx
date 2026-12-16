import { useAssistantAvailability } from "../lib/assistantAvailability.ts";
import { syncAccountProfile } from "../lib/accountProfile.ts";
import { syncWorkspace } from "../lib/workspaceSync.ts";
import { desktopPlatform } from "../lib/desktopPlatform.ts";
import { useEffect, useState } from "react";
import { ErrorNotice } from "./reliability/Notifications.tsx";
import { useAuth } from "../auth/authContext.ts";
import { reconcileCloudSync } from "../lib/cloudStorage.ts";
import { getSession } from "../auth/auth.ts";
import { syncAccountPreferences, getAccountPreferences, PREFERENCES_CHANGED_EVENT } from "../lib/accountPreferences.ts";
import { STORAGE_MODE_EVENT, LOCAL_WORKSPACE_EDIT_EVENT, cloudSyncEnabled } from "../lib/localWorkspace.ts";
import { isTauri } from "../auth/auth.ts";

/** Synchronize saved device intent without blocking workspace access during outages. */
export function StorageRuntime() {
  const availability=useAssistantAvailability();
  const accountId = useAuth().session?.account.id;
  const [conflict, setConflict]=useState("");
  const [message, setMessage] = useState("");
  const [preferenceError, setPreferenceError] = useState("");
  useEffect(() => {
    const changed = (event: Event) => setMessage((event as CustomEvent<string>).detail);
    const preserved=(event:Event)=>{const detail=(event as CustomEvent<{accountId:string;message:string}>).detail;if(detail.accountId===getSession()?.account.id)setConflict(detail.message);};
    window.addEventListener('alfred:sync-conflict',preserved);
    window.addEventListener("alfred:storage-warning", changed);
    return () => {window.removeEventListener('alfred:sync-conflict',preserved);window.removeEventListener("alfred:storage-warning", changed);};
  }, []);
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    const check = () => {
      if (document.hidden || !navigator.onLine) return;
      void reconcileCloudSync(accountId).then(() => cloudSyncEnabled(accountId) ? syncWorkspace(accountId) : undefined).then(() => syncAccountPreferences(accountId)).then(()=>syncAccountProfile(accountId)).then(() => { if (active) setPreferenceError(""); }).catch((error: unknown) => {
        if (active && getSession()?.account.id === accountId) setPreferenceError(error instanceof Error ? error.message : "Could not check your account’s Cloud Sync preference. Your saved device setting is still available offline.");
      });
    };
    check();
    let editTimer: ReturnType<typeof setTimeout> | undefined;
    const edited=()=>{clearTimeout(editTimer);editTimer=setTimeout(()=>{if(navigator.onLine && cloudSyncEnabled(accountId))void syncWorkspace(accountId).catch(()=>{});},750);};
    window.addEventListener(LOCAL_WORKSPACE_EDIT_EVENT,edited);
    const applyStartup = () => {
      if (!active || getSession()?.account.id !== accountId || !isTauri() || desktopPlatform(navigator.userAgent) === null) return;
      void import("@tauri-apps/api/core").then(({ invoke }) => invoke("set_launch_on_startup", { enabled: getAccountPreferences().launchOnStartup })).catch(() => { if (active) setPreferenceError("Your startup preference could not be applied on this computer. Retry in Settings."); });
    };
    applyStartup();
    window.addEventListener(PREFERENCES_CHANGED_EVENT, applyStartup);
    window.addEventListener(STORAGE_MODE_EVENT, check);
    const timer = setInterval(check, 60_000);
    window.addEventListener("focus", check); window.addEventListener("online", check); document.addEventListener("visibilitychange", check);
    return () => { clearTimeout(editTimer);window.removeEventListener(LOCAL_WORKSPACE_EDIT_EVENT,edited); active = false; clearInterval(timer); window.removeEventListener(PREFERENCES_CHANGED_EVENT, applyStartup); window.removeEventListener(STORAGE_MODE_EVENT, check); window.removeEventListener("focus", check); window.removeEventListener("online", check); document.removeEventListener("visibilitychange", check); };
  }, [accountId]);
  return <><ErrorNotice title="Note conflict preserved" message={conflict} /><ErrorNotice title="Device copy unavailable" message={message} /><ErrorNotice title="Cloud Sync needs attention" message={accountId && availability!=="offline" ? preferenceError : ""} /></>;
}
