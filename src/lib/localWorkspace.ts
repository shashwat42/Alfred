import { ensureWorkspaceSync, enqueueDiff, enqueue } from "./workspaceOutbox.ts";
import type { SyncState } from "../../Alfred_Backend/src/workspace/sync.ts";
import { scheduleWindow } from "../../Alfred_Backend/src/workspace/sync.ts";
import { emptyWorkspace, mergeWorkspace, workspaceRequest, type WorkspaceData } from "../../Alfred_Backend/src/workspace/data.ts";
import { getSession } from "../auth/auth.ts";
import type { AccountProfile } from "../../Alfred_Backend/src/workspace/profile.ts";

export const STORAGE_MODE_EVENT = "alfred:storage-mode";
export const LOCAL_WORKSPACE_EDIT_EVENT = "alfred:local-workspace-edit";
export const WORKSPACE_CHANGED_EVENT = "alfred:workspace-changed";
export interface LocalWorkspace { historyPins?: Record<string,number>; sync?: SyncState; contentRevision?: number; data: WorkspaceData; revision: number; transitioning?: number; sourceAccounts?: string[]; profile?: AccountProfile; pendingCloudData?: WorkspaceData }
export const cloudSyncEnabled = (accountId?: string): boolean => {
  if (!accountId) return false;
  try { return localStorage.getItem(`alfred_cloud_sync_${accountId}`) === "true"; } catch { return false; }
};
export function setCloudSyncEnabled(accountId: string, enabled: boolean) {
  localStorage.setItem(`alfred_cloud_sync_${accountId}`, String(enabled));
  window.dispatchEvent(new Event(STORAGE_MODE_EVENT));
}
let database: Promise<IDBDatabase> | undefined;
let channel: BroadcastChannel | undefined;
function openDatabase(): Promise<IDBDatabase> {
  if (!channel && typeof window.BroadcastChannel === "function") {
    channel = new window.BroadcastChannel("alfred-workspaces");
    channel.onmessage = event => {
      if (event.data?.accountId !== getSession()?.account.id) return;
      window.dispatchEvent(new CustomEvent("alfred:action_executed", { detail: { actions: [{ type: "task_updated" }, { type: "note_updated" }, { type: "schedule_cleared" }] } }));
      window.dispatchEvent(new Event("alfred:profile-changed"));
      window.dispatchEvent(new Event(WORKSPACE_CHANGED_EVENT));
    };
  }
  if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("alfred-workspaces", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("accounts");
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); database = undefined; }; resolve(request.result); };
    request.onerror = () => { database = undefined; reject(new Error("Device storage is unavailable. Your data was not saved.")); };
  });
  return database;
}
export async function updateLocalWorkspace<T>(accountId: string, update: (workspace: LocalWorkspace) => T, write = true, maintenance = false): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction("accounts", write ? "readwrite" : "readonly", write ? { durability: "strict" } : undefined);
    const store = transaction.objectStore("accounts");
    const request = store.get(accountId);
    let result: T;
    request.onsuccess = () => {
      try {
        const workspace = (request.result as LocalWorkspace | undefined) ?? { data: emptyWorkspace(), revision: 0 };
        if (write && (workspace.transitioning ?? 0) > Date.now() && !maintenance) throw new Error("Storage is changing. Wait for Cloud Sync to finish, then retry.");
        const before = JSON.stringify(workspace.data);
        result = update(workspace);
        if (JSON.stringify(workspace.data) !== before) workspace.contentRevision = (workspace.contentRevision ?? 0) + 1;
        if (write) { workspace.revision++; store.put(workspace, accountId); }
      } catch (error) { transaction.abort(); reject(error); }
    };
    transaction.oncomplete = () => { resolve(result); if (write) { window.dispatchEvent(new Event(WORKSPACE_CHANGED_EVENT)); channel?.postMessage({ accountId }); } };
    transaction.onabort = transaction.onerror = () => reject(new Error("Could not save to device storage. Free device space and retry; Cloud Sync has not been enabled automatically."));
  });
}
export const readLocalWorkspace = (accountId: string) => updateLocalWorkspace(accountId, workspace => workspace, false);
export async function activateLocalStorage(accountId: string, maintenance = false) {
  await updateLocalWorkspace(accountId, workspace => {
    if (getSession()?.account.id !== accountId) throw new Error("Your account changed.");
    if (workspace.pendingCloudData) { workspace.data = mergeWorkspace(workspace.data, workspace.pendingCloudData); delete workspace.pendingCloudData; }
  }, true, maintenance);
  setCloudSyncEnabled(accountId, false);
}
export async function copyGuestWorkspace(sourceId: string, targetId: string) {
  const source = await readLocalWorkspace(sourceId);
  const guestData = mergeWorkspace(source.data, source.pendingCloudData ?? emptyWorkspace());
  await updateLocalWorkspace(targetId, workspace => {
    const before=structuredClone(workspace.data);
    ensureWorkspaceSync(workspace,cloudSyncEnabled(targetId));
    workspace.data = mergeWorkspace(workspace.data, guestData);
    enqueueDiff(workspace,before,cloudSyncEnabled(targetId));
    for(const op of source.sync?.outbox ?? []) if(op.type==='delete') {
      workspace.data[op.kind]=workspace.data[op.kind].filter(row=>row._id!==op.recordId);
      enqueue(workspace.sync!,op.kind,op.recordId,null);
      if(op.record) workspace.sync!.outbox.findLast(next=>next.recordId===op.recordId&&next.kind===op.kind)!.record=op.record;
    }
    // An already-enabled cloud account must upload these records before cloud
    // reads can replace its device cache. Preserve the existing merge rules.

    workspace.profile ??= source.profile;
    workspace.sourceAccounts = [...new Set([...(workspace.sourceAccounts ?? []), sourceId, ...(source.sourceAccounts ?? [])])];
  });
  window.dispatchEvent(new Event(LOCAL_WORKSPACE_EDIT_EVENT));
  // Keep the source copy for recovery. Google sign-in never opts into cloud uploads.
}
export async function deleteLocalWorkspace(accountId: string): Promise<void> {
  const db = await openDatabase();
  const sources = (await readLocalWorkspace(accountId)).sourceAccounts ?? [];
  await new Promise<void>((resolve, reject) => { const tx = db.transaction("accounts", "readwrite"); for (const id of [accountId, ...sources]) tx.objectStore("accounts").delete(id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
  for (const id of [accountId, ...sources]) { localStorage.removeItem(`alfred_cloud_sync_${id}`); localStorage.removeItem(`alfred_preferences_${id}`); }
}
export async function localWorkspaceResponse(input: string, init: RequestInit & { _expectedAccountId?: string; _offlineRead?: boolean }): Promise<Response | null> {
  // Never intercept an unrelated absolute URL, including cross-origin API calls.
  if (!/^\/api\/(tasks|notes|schedule)(?:[/?]|$)/.test(input)) return null;
  const accountId = getSession()?.account.id;
  if (!accountId) return null;
  const url=new URL(input,"https://local.alfred"),date=url.searchParams.get('date'),cacheWindow=scheduleWindow();
  const history=(date && (date<cacheWindow.from || date>cacheWindow.to)) || url.searchParams.get('history')==='true';
  if(history && cloudSyncEnabled(accountId) && (init.method??'GET')==='GET') {
    if(navigator.onLine===false || init._offlineRead) return Response.json({error:'Older history needs an internet connection.'},{status:503});
    return null;
  }
  if (init._expectedAccountId && init._expectedAccountId !== accountId) throw new Error("Your account changed. Please try again.");
  if (init.signal?.aborted) throw init.signal.reason;
  const method = (init.method ?? "GET").toUpperCase();
  if(method==='DELETE' && url.pathname.endsWith('/clear-all') && cloudSyncEnabled(accountId)) {
    if(navigator.onLine===false)return Response.json({error:'Clearing all cloud history needs a connection. Individual saved items can still be deleted offline.'},{status:503});
    const {syncWorkspace}=await import('./workspaceSync.ts');await syncWorkspace(accountId);
    const {apiFetch}=await import('./api.ts');
    const resource=url.pathname.split('/')[2];
    const history=await apiFetch(`/api/${resource}?history=true${resource==='schedule'?'&all=true':''}`,{_expectedAccountId:accountId});
    if(!history.ok)return history;
  }

  const response = await updateLocalWorkspace(accountId, workspace => {
    if (getSession()?.account.id !== accountId) throw new Error("Your account changed. Please try again.");
    const payload = typeof init.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {};
    if(method!=='GET') ensureWorkspaceSync(workspace,cloudSyncEnabled(accountId));
    const before=structuredClone(workspace.data);
    const result=workspaceRequest(workspace.data, new URL(input, "https://local.alfred"), method, payload);
    if(method!=='GET' && result.status<400 && !url.pathname.endsWith('/open')) enqueueDiff(workspace,before,cloudSyncEnabled(accountId));
    return result;
  }, method !== "GET");
  if(method!=="GET" && response.status<400) window.dispatchEvent(new Event(LOCAL_WORKSPACE_EDIT_EVENT));
  return Response.json(response.body ?? null, { status: response.status });
}

/** Hydrate online history so its rows remain editable through the local transaction path. */
export async function rememberCloudResponse(accountId: string, input: string, init: RequestInit, response: Response): Promise<Response | void> {
  if(!response.ok || getSession()?.account.id!==accountId || (init.method??'GET')!=='GET') return;
  const rows=await response.clone().json();if(!Array.isArray(rows)) return;
  const kind=input.startsWith('/api/tasks')?'tasks':input.startsWith('/api/schedule')?'schedule':null;if(!kind)return;
  return updateLocalWorkspace(accountId,workspace=>{
    const pending=new Set(workspace.sync?.outbox.filter(op=>op.kind===kind).map(op=>op.recordId));
    for(const source of rows){ const row={...source};delete row.accountId;delete row.__v;
      workspace.historyPins ??={};workspace.historyPins[`${kind}:${row._id}`]=Date.now()+15*60_000;
      if(!pending.has(row._id)) workspace.data[kind]=[...workspace.data[kind].filter(old=>old._id!==row._id),row];
    }
    const url=new URL(input,'https://local.alfred'),date=url.searchParams.get('date');
    const merged=rows.filter(row=>!pending.has(row._id)).map(source=>{const row={...source};delete row.accountId;delete row.__v;return row;});
    for(const row of workspace.data[kind])if(pending.has(row._id)&&(!date||row.date===date))merged.push(row);
    return Response.json(merged);
  });
}

/** An open history editor owns a snapshot even if its cache lease expired. */
export async function retainEditingRecord(accountId:string,kind:keyof WorkspaceData,record:WorkspaceData[keyof WorkspaceData][number]){
 await updateLocalWorkspace(accountId,workspace=>{
  if(getSession()?.account.id!==accountId)throw new Error('Your account changed.');
  workspace.historyPins??={};workspace.historyPins[`${kind}:${record._id}`]=Date.now()+120_000;
  if(!workspace.data[kind].some(row=>row._id===record._id))workspace.data[kind].push(structuredClone(record));
 });
}
