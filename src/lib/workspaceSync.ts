import { apiFetch } from './api.ts';
import { getSession } from '../auth/auth.ts';
import { cloudSyncEnabled, updateLocalWorkspace, readLocalWorkspace } from './localWorkspace.ts';
import { ensureWorkspaceSync } from './workspaceOutbox.ts';
import { recordKey, retained, scheduleWindow, type SyncChange, type SyncReply } from '../../Alfred_Backend/src/workspace/sync.ts';
export const SYNC_STATUS_EVENT='alfred:sync-status';
const running=new Map<string,Promise<void>>();
const notify=()=>window.dispatchEvent(new Event(SYNC_STATUS_EVENT));
export function syncWorkspace(accountId: string): Promise<void> {
 const current=running.get(accountId);if(current)return current;
 const request=performSync(accountId).finally(()=>running.delete(accountId));running.set(accountId,request);return request;
}
async function performSync(accountId:string) {
 if(!cloudSyncEnabled(accountId))return;
 if(navigator.onLine===false)throw new Error('Offline. Changes are saved on this device.');
 const owner=crypto.randomUUID();
 const assertAccount=()=>{if(getSession()?.account.id!==accountId)throw new Error('Your account changed.');};
 const claim=()=>updateLocalWorkspace(accountId,workspace=>{
  assertAccount();const sync=ensureWorkspaceSync(workspace,true);
  if(sync.lease && sync.lease.owner!==owner && sync.lease.until>Date.now())return false;
  sync.lease={owner,until:Date.now()+45_000};return true;
 });
 const deadline=Date.now()+50_000;
 while(!(await claim())){if(Date.now()>deadline)throw new Error('Another window is syncing. Retry shortly.');await new Promise(resolve=>setTimeout(resolve,250));}
 const heartbeat=setInterval(()=>{void updateLocalWorkspace(accountId,w=>{if(w.sync?.lease?.owner===owner)w.sync.lease.until=Date.now()+45_000;}).catch(()=>{});},10_000);
 try {
  for(let round=0;round<500;round++){
   assertAccount();
   const range=scheduleWindow(),windowKey=range.from+':'+range.to;
   const batch=await updateLocalWorkspace(accountId,workspace=>{
    assertAccount();const sync=ensureWorkspaceSync(workspace,true);if(sync.lease?.owner!==owner)throw new Error('Sync lease changed.');
    if(sync.window!==windowKey){sync.cursor=0;sync.window=windowKey;}
    if(!sync.bootstrapped&&!sync.bootstrapBaseline)sync.bootstrapBaseline=(['tasks','notes','schedule'] as const).flatMap(kind=>workspace.data[kind].map(row=>recordKey(kind,row._id)));
    const seen=new Set<string>(),operations=[];let bytes=1024;
    for(const op of sync.outbox){const key=recordKey(op.kind,op.recordId);if(seen.has(key))continue;seen.add(key);const wire=structuredClone(op);delete wire.rejected;wire.sent=true;const size=new TextEncoder().encode(JSON.stringify(wire)).byteLength;if(operations.length&&bytes+size>6_000_000)break;bytes+=size;op.sent=true;operations.push(wire);if(operations.length===100)break;}
    return {operations,cursor:sync.cursor,window:range};
   });
   const response=await apiFetch('/api/sync',{method:'POST',body:JSON.stringify(batch),_expectedAccountId:accountId});
   if(!response.ok){const error=await response.json().catch(()=>null);const message=error?.error||'Cloud sync failed. Device changes are safe.';
    await updateLocalWorkspace(accountId,w=>{const sync=ensureWorkspaceSync(w,true);sync.authRequired=response.status===401;if(response.status>=400&&response.status<500)for(const op of sync.outbox)if(batch.operations.some(sent=>sent.id===op.id)){op.sent=false;op.rejected=true;const successor=sync.outbox.findLast(next=>next!==op&&next.kind===op.kind&&next.recordId===op.recordId&&!next.sent);if(successor){successor.baseVersion=op.baseVersion;if(op.create)successor.create=true;sync.outbox=sync.outbox.filter(next=>next!==op);}}});
    if(error?.code==='SYNC_CURSOR_INVALID'){await updateLocalWorkspace(accountId,w=>{w.sync!.cursor=0;w.sync!.bootstrapped=false;});continue;}
    throw new Error(message);
   }
   const reply=await response.json() as SyncReply;
   // Validate before acknowledging anything. A wrong response must never drop queued edits.
   if(!Array.isArray(reply.acknowledgements)||!Array.isArray(reply.changes)||!Number.isSafeInteger(reply.cursor)||reply.cursor<batch.cursor)throw new Error('Invalid sync response. Device changes are safe.');
   const done=await updateLocalWorkspace(accountId,workspace=>{
    assertAccount();const sync=workspace.sync!;if(sync.lease?.owner!==owner)throw new Error('Sync lease changed.');
    const apply=(change:SyncChange)=>{
     const key=recordKey(change.kind,change.recordId);if(sync.bootstrapBaseline)sync.bootstrapBaseline=sync.bootstrapBaseline.filter(id=>id!==key);sync.versions[key]=Math.max(sync.versions[key]??0,change.sequence);
     if(sync.outbox.some(op=>op.kind===change.kind&&op.recordId===change.recordId))return;
     if(change.evicted&&(workspace.historyPins?.[key]??0)>Date.now())return;
     workspace.data[change.kind]=workspace.data[change.kind].filter(row=>row._id!==change.recordId);
     if(!change.deleted&&!change.evicted&&change.record&&(retained(change.kind,change.record,range)||(workspace.historyPins?.[key]??0)>Date.now()))workspace.data[change.kind].push(change.record);
    };
    for(const ack of reply.acknowledgements){
     if(!batch.operations.some(op=>op.id===ack.id&&op.kind===ack.kind&&op.recordId===ack.recordId)||!ack.change)throw new Error('Invalid operation acknowledgement.');
     sync.outbox=sync.outbox.filter(op=>op.id!==ack.id);
     if(!ack.conflictRecordId){const next=sync.outbox.find(op=>op.kind===ack.kind&&op.recordId===ack.recordId);if(next&&!next.sent)next.baseVersion=ack.sequence;}
     apply(ack.change);
    }
    for(const change of reply.changes)apply(change);
    sync.cursor=reply.cursor;
    if(!reply.hasMore&&!sync.bootstrapped){
     const stale=new Set(sync.bootstrapBaseline??[]);
     for(const kind of ['tasks','notes','schedule'] as const)workspace.data[kind]=workspace.data[kind].filter(row=>!stale.has(recordKey(kind,row._id))||sync.outbox.some(op=>op.kind===kind&&op.recordId===row._id)||(workspace.historyPins?.[recordKey(kind,row._id)]??0)>Date.now());
     sync.bootstrapped=true;delete sync.bootstrapBaseline;
    }
    if(!reply.hasMore&&!sync.outbox.length){
     for(const kind of ['tasks','notes','schedule'] as const)workspace.data[kind]=workspace.data[kind].filter(row=>retained(kind,row,range)||(workspace.historyPins?.[recordKey(kind,row._id)]??0)>Date.now());
     if(workspace.historyPins)for(const [key,until]of Object.entries(workspace.historyPins))if(until<=Date.now())delete workspace.historyPins[key];
     sync.lastSyncedAt=new Date().toISOString();delete sync.error;delete sync.authRequired;return true;
    }
    return false;
   });
   if(reply.acknowledgements.some(ack=>ack.conflictRecordId))window.dispatchEvent(new CustomEvent('alfred:sync-conflict',{detail:{accountId,message:'A note changed on another device. Both versions were preserved in Notes; a newer note was kept if a deletion conflicted.'}}));
   notify();window.dispatchEvent(new CustomEvent('alfred:action_executed',{detail:{actions:[{type:'task_updated'},{type:'note_updated'},{type:'schedule_cleared'}]}}));
   if(done)return;
  }
  throw new Error('More changes remain. Sync again to continue.');
 } catch(error){
  if(getSession()?.account.id===accountId)await updateLocalWorkspace(accountId,w=>{ensureWorkspaceSync(w,true).error=error instanceof Error?error.message:'Sync failed.';});
  throw error;
 } finally {
  clearInterval(heartbeat);
  await updateLocalWorkspace(accountId,w=>{if(w.sync?.lease?.owner===owner)delete w.sync.lease;});notify();
 }
}
export async function workspaceSyncStatus(accountId:string){const w=await readLocalWorkspace(accountId);return {pending:w.sync?.outbox.length??0,lastSyncedAt:w.sync?.lastSyncedAt,error:w.sync?.error,authRequired:w.sync?.authRequired};}
