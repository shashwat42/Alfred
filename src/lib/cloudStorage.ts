import { apiJson } from './api.ts';
import { getSession } from '../auth/auth.ts';
import { cloudSyncEnabled, setCloudSyncEnabled, updateLocalWorkspace } from './localWorkspace.ts';
import { ensureWorkspaceSync } from './workspaceOutbox.ts';
import type { WorkspaceData } from '../../Alfred_Backend/src/workspace/data.ts';
import type { AccountProfile } from '../../Alfred_Backend/src/workspace/profile.ts';
export interface CloudSnapshot {data:WorkspaceData;profile?:AccountProfile|null;revision:number;enabled:boolean}
export const fetchCloudSnapshot=(accountId:string)=>apiJson<CloudSnapshot>('/api/account/cloud-sync',{_expectedAccountId:accountId});
const checking=new Map<string,Promise<void>>();
export function reconcileCloudSync(accountId:string):Promise<void>{
 const previous=checking.get(accountId);if(previous)return previous;
 const request=(async()=>{
  const remote=await apiJson<{enabled:boolean}>('/api/account/cloud-sync/preference',{_expectedAccountId:accountId});
  if(getSession()?.account.id!==accountId)return;
  if(remote.enabled!==cloudSyncEnabled(accountId)){
   await updateLocalWorkspace(accountId,w=>{ensureWorkspaceSync(w,cloudSyncEnabled(accountId));});
   setCloudSyncEnabled(accountId,remote.enabled);
  }
 })().finally(()=>checking.delete(accountId));checking.set(accountId,request);return request;
}
/** Pausing synchronization preserves both device intent and cloud data. */
export async function changeCloudSync(accountId:string,enabled:boolean,adoptAccountPreference=false){
 await updateLocalWorkspace(accountId,w=>{if(getSession()?.account.id!==accountId)throw new Error('Your account changed.');ensureWorkspaceSync(w,cloudSyncEnabled(accountId));});
 if(!adoptAccountPreference)await apiJson('/api/account/cloud-sync/preference',{method:'PATCH',body:JSON.stringify({enabled}),_expectedAccountId:accountId});
 if(getSession()?.account.id!==accountId)throw new Error('Your account changed.');setCloudSyncEnabled(accountId,enabled);
 if(enabled){const {syncWorkspace}=await import('./workspaceSync.ts');await syncWorkspace(accountId);const {syncAccountProfile}=await import("./accountProfile.ts");await syncAccountProfile(accountId);}
}
