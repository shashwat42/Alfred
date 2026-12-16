import { useState, useSyncExternalStore } from "react";
import { Cloud } from "lucide-react";
import { useAuth } from "../../auth/authContext.ts";
import { cloudSyncEnabled, STORAGE_MODE_EVENT } from "../../lib/localWorkspace.ts";
import { changeCloudSync } from "../../lib/cloudStorage.ts";

export function CloudStorageSettings({ refresh }: { refresh: () => void }) {
  const { session } = useAuth();
  const accountId = session?.account.id;
  const enabled = useSyncExternalStore(listener => {
    window.addEventListener(STORAGE_MODE_EVENT, listener); window.addEventListener("storage", listener);
    return () => { window.removeEventListener(STORAGE_MODE_EVENT, listener); window.removeEventListener("storage", listener); };
  }, () => cloudSyncEnabled(accountId));
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (!accountId) return null;
  return <section className="settings-card-group cloud-storage-settings">
    <h3 className="settings-group-header"><Cloud size={16} className="settings-group-icon" />Cloud storage</h3>
    <div className="settings-feature-card">
      <div className="settings-feature-row"><div className="settings-feature-info">
        <label className="settings-feature-title" htmlFor="cloud-sync-enabled">Cloud Sync</label>
        <p className="settings-feature-desc">Needed for cross-platform usage. Sync tasks, notes, schedules and preferences across devices signed into this account. Off by default.</p>
      </div><input id="cloud-sync-enabled" type="checkbox" role="switch" checked={enabled} disabled={busy} onChange={event => {
        const next = event.target.checked;
        setBusy(true); setError("");
        void changeCloudSync(accountId, next).then(refresh).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not change Cloud Sync.")).finally(() => setBusy(false));
      }} /></div>
      <p className="settings-feature-desc" role="status">{busy ? "Updating Cloud Sync…" : enabled ? "Cloud Sync is enabled for your account on all devices. Changes save here first, including offline, and synchronize when the server is available." : "Cloud Sync is paused. Your device changes stay queued for your next sync. Clearing app data or uninstalling can remove this device’s content. Account identity and AI usage records are still kept online."}</p>
      <details className="settings-details"><summary>How Cloud Sync works</summary><p className="settings-feature-desc">Cloud storage limits apply to uploaded content. Turning Cloud Sync off pauses synchronization for this account without removing cloud data. Device changes remain queued. Resume to upload them and download changes from other devices. Old event history and completed-task history require a connection.</p></details>
      {enabled && <button type="button" className="settings-action-btn" disabled={busy} onClick={() => {
        setBusy(true); setError(""); void changeCloudSync(accountId, true).then(refresh).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not sync device content.")).finally(() => setBusy(false));
      }}>Sync now</button>}
      {error && <p className="settings-save-feedback" role="alert">{error}</p>}
    </div>
  </section>;
}
