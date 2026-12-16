import { emptySyncState, recordKey, type SyncState, type WorkspaceKind, type SyncOperation } from '../../Alfred_Backend/src/workspace/sync.ts';
import type { WorkspaceData, WorkspaceRecord } from '../../Alfred_Backend/src/workspace/data.ts';
interface Workspace { data: WorkspaceData; sync?: SyncState; pendingCloudData?: WorkspaceData }
export function ensureWorkspaceSync(workspace: Workspace, cloudEnabled: boolean): SyncState {
  if (!workspace.sync) {
    workspace.sync=emptySyncState();
    // A cloud cache is a baseline, not unsent user intent. Import only local-mode data.
    if(!cloudEnabled) for(const kind of ['tasks','notes','schedule'] as const) for(const row of workspace.data[kind]) enqueue(workspace.sync,kind,row._id,row,true);
  }
  if(workspace.pendingCloudData){
    for(const kind of ['tasks','notes','schedule'] as const) for(const row of workspace.pendingCloudData[kind]) enqueue(workspace.sync,kind,row._id,row,true);
    delete workspace.pendingCloudData;
  }
  return workspace.sync;
}
export function enqueue(sync: SyncState, kind: WorkspaceKind, id: string, record: WorkspaceRecord | null, create=false) {
  const previous=sync.outbox.findLast(op=>op.kind===kind&&op.recordId===id);
  const op: SyncOperation={id:crypto.randomUUID(),kind,recordId:id,type:record ? 'put' as const : 'delete' as const,baseVersion:previous?.baseVersion??sync.versions[recordKey(kind,id)]??0,...(create||previous?.create ? {create:true} : {}),...(record ? {record:structuredClone(record)} : {})};
  if(previous && !previous.sent){op.id=previous.rejected?crypto.randomUUID():previous.id;sync.outbox[sync.outbox.indexOf(previous)]=op;}
  else sync.outbox.push(op);
}
export function enqueueDiff(workspace: Workspace, before: WorkspaceData, cloudEnabled: boolean) {
  const sync=ensureWorkspaceSync(workspace,cloudEnabled);
  for(const kind of ['tasks','notes','schedule'] as const){
    const old=new Map(before[kind].map(row=>[row._id,row])),next=new Map(workspace.data[kind].map(row=>[row._id,row]));
    for(const [id,row] of next) if(JSON.stringify(row)!==JSON.stringify(old.get(id))) enqueue(sync,kind,id,row,!old.has(id));
    for(const [id,row] of old) if(!next.has(id)) {enqueue(sync,kind,id,null);const op=sync.outbox.findLast(op=>op.kind===kind&&op.recordId===id)!;op.record=structuredClone(row);}
  }
}
