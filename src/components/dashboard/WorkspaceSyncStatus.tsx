import { useEffect, useState } from 'react';
import { cloudSyncEnabled, WORKSPACE_CHANGED_EVENT, STORAGE_MODE_EVENT } from '../../lib/localWorkspace.ts';
import { workspaceSyncStatus, SYNC_STATUS_EVENT } from '../../lib/workspaceSync.ts';
import { useAssistantAvailability } from '../../lib/assistantAvailability.ts';
export function WorkspaceSyncStatus({accountId,onSignIn}:{accountId?:string;onSignIn?:()=>void}){
 const availability=useAssistantAvailability();
 const [status,setStatus]=useState<(Awaited<ReturnType<typeof workspaceSyncStatus>>&{accountId:string})|null>(null);
 const [showError,setShowError]=useState(false);
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{
  if(!accountId)return;let active=true;
  const update=()=>{void workspaceSyncStatus(accountId).then(value=>{if(active)setStatus({...value,accountId});}).catch(()=>{});};
  update();window.addEventListener(WORKSPACE_CHANGED_EVENT,update);window.addEventListener(SYNC_STATUS_EVENT,update);window.addEventListener(STORAGE_MODE_EVENT,update);
  const timer=setInterval(()=>setNow(Date.now()),60_000);
  return()=>{active=false;clearInterval(timer);window.removeEventListener(WORKSPACE_CHANGED_EVENT,update);window.removeEventListener(SYNC_STATUS_EVENT,update);window.removeEventListener(STORAGE_MODE_EVENT,update);};
 },[accountId]);
 if(!accountId||!status||status.accountId!==accountId)return null;
 const cloud=cloudSyncEnabled(accountId),minutes=status.lastSyncedAt?Math.max(0,Math.floor((now-Date.parse(status.lastSyncedAt))/60000)):0;
 const message=status.authRequired?'Sign in again to sync · changes saved on device':!cloud?'Saved on device · Cloud Sync paused':status.pending?`${status.pending} change${status.pending===1?'':'s'} waiting${availability==='offline'?' · Offline':status.error?' · Sync needs attention':''}`:status.error?'Saved on device · Sync needs attention':status.lastSyncedAt?`Synced ${minutes<1?'just now':`${minutes} min ago`}`:'Saved on device · Not synced yet';
 return <p className="workspace-sync-status" role="status" title={status.error}>{message}{status.error&&<><button type="button" aria-expanded={showError} onClick={()=>setShowError(value=>!value)}>Details</button>{showError&&<span className="workspace-sync-error-detail">{status.error}</span>}</>}{status.authRequired&&onSignIn&&<button type="button" onClick={onSignIn}>Sign in to sync</button>}</p>;
}
