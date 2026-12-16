import 'fake-indexeddb/auto';
import {IDBObjectStore} from 'fake-indexeddb';
import assert from 'node:assert/strict';
import {test,afterEach} from 'node:test';
import {AUTH_STORAGE_KEY,getSession,restoreAuthSession} from '../../src/auth/auth.ts';
import {apiFetch} from '../../src/lib/api.ts';
import {readLocalWorkspace,updateLocalWorkspace,cloudSyncEnabled,setCloudSyncEnabled,copyGuestWorkspace,deleteLocalWorkspace} from '../../src/lib/localWorkspace.ts';
import {syncWorkspace} from '../../src/lib/workspaceSync.ts';
import {changeCloudSync,reconcileCloudSync} from '../../src/lib/cloudStorage.ts';
import {sendChatMessage} from '../../src/lib/aiChat.ts';
import {scheduleWindow,retained,type SyncOperation,type SyncAck,type SyncChange} from '../../Alfred_Backend/src/workspace/sync.ts';
import {emptyWorkspace} from '../../Alfred_Backend/src/workspace/data.ts';
import {saveAccountProfile,loadAccountProfile,profileDefaults} from '../../src/lib/accountProfile.ts';
const values=new Map<string,string>();
const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value),removeItem:(key:string)=>values.delete(key)};
Object.defineProperty(globalThis,'window',{configurable:true,value:Object.assign(new EventTarget(),{location:{search:'',pathname:'/',hash:''}})});
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
const originalFetch=fetch;
afterEach(()=>{globalThis.fetch=originalFetch;Object.defineProperty(navigator,'onLine',{configurable:true,value:true});});
const login=(id=crypto.randomUUID().replaceAll('-','').slice(0,24))=>{storage.setItem(AUTH_STORAGE_KEY,JSON.stringify({token:'fixture-token',account:{id,type:'user'}}));return id;};
const request=(path:string,method='GET',body?:unknown)=>apiFetch('/api/'+path,{method,...(body?{body:JSON.stringify(body)}:{})});
/** Deterministic wire fixture. Actual conflict/deletion/authorization policy is tested against MongoDB. */
function server(){
 let sequence=0,enabled=true;const records=new Map<string,SyncChange>(),receipts=new Map<string,SyncAck>();
 const calls:Array<{path:string;body:unknown}>=[];
 const handle=async(url:string|URL|Request,init?:RequestInit):Promise<Response>=>{
  const path=new URL(String(url)).pathname,body=init?.body?JSON.parse(String(init.body)):null;calls.push({path,body});
  if(path.endsWith('/preference')){if(body)enabled=body.enabled;return Response.json({enabled});}
  if(path.endsWith('/profile'))return Response.json(null);
  if(path!=='/api/sync')throw new Error('Unexpected HTTP '+path);
  const acknowledgements:SyncAck[]=[];
  for(const op of body.operations as SyncOperation[]){let ack=receipts.get(op.id);if(!ack){const change:SyncChange={kind:op.kind,recordId:op.recordId,sequence:++sequence,deleted:op.type==='delete',...(op.type==='put'?{record:op.record!}:{})};records.set(op.kind+op.recordId,change);ack={id:op.id,kind:op.kind,recordId:op.recordId,sequence,change};receipts.set(op.id,ack);}acknowledgements.push(ack);}
  const changes=[...records.values()].filter(change=>change.sequence>body.cursor).map(change=>change.record&&!retained(change.kind,change.record,body.window)?{...change,record:undefined,evicted:true}:change);
  return Response.json({acknowledgements,changes,cursor:sequence,hasMore:false});
 };
 return {handle,calls,records,receipts};
}
test('cloud-enabled offline writes are durable, atomic and make no HTTP calls',async()=>{
 const id=login();setCloudSyncEnabled(id,true);let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('Offline');};
 Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
 const created=await(await request('tasks','POST',{task:'Offline task'})).json();
 await request('tasks/'+created._id,'PATCH',{task:'Edited offline'});
 const saved=await readLocalWorkspace(id);assert.equal(saved.data.tasks[0].task,'Edited offline');assert.equal(saved.sync!.outbox.length,1);assert.equal(calls,0);
 assert.equal((await request('notes','POST',{title:'Writing',content:'Offline note'})).status,201);
 const range=scheduleWindow();assert.equal((await request('schedule','POST',{schedule:{topic:'Event',time:'10:00',date:range.to}})).status,201);
 const other=login();assert.deepEqual((await readLocalWorkspace(other)).data,emptyWorkspace());
});
test('storage failures cannot save the record without its outbox entry',async()=>{
 const id=login();const put=IDBObjectStore.prototype.put;
 IDBObjectStore.prototype.put=function(){throw new DOMException('Full','QuotaExceededError');};
 try{await assert.rejects(request('tasks','POST',{task:'Cannot persist'}));}finally{IDBObjectStore.prototype.put=put;}
 const saved=await readLocalWorkspace(id);assert.equal(saved.data.tasks.length,0);assert.equal(saved.sync,undefined);
});
test('an interrupted upload retries the same operation and preserves edits made in flight',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const task=await(await request('tasks','POST',{task:'First'})).json();const remote=server();let lost=true;
 globalThis.fetch=async(url,init)=>{const response=await remote.handle(url,init);if(lost){lost=false;throw new Error('Response lost after commit');}return response;};
 await assert.rejects(syncWorkspace(id));const first=(await readLocalWorkspace(id)).sync!.outbox[0];assert.equal(first.sent,true);
 await request('tasks/'+task._id,'PATCH',{task:'Later edit'});assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,2);
 await Promise.all([syncWorkspace(id),syncWorkspace(id)]);const saved=await readLocalWorkspace(id);
 assert.equal(saved.sync!.outbox.length,0);assert.equal(saved.data.tasks[0].task,'Later edit');assert.equal(remote.receipts.size,2);
 const operations=remote.calls.map(call=>(call.body as {operations:SyncOperation[]}).operations);
 assert.equal(operations[0][0].id,operations[1][0].id);assert.equal(operations[2][0].baseVersion,1);
});
test('edits created during a successful push are drained before completion',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const row=await(await request('tasks','POST',{task:'Before'})).json();const remote=server();let edit=true;
 globalThis.fetch=async(url,init)=>{if(edit){edit=false;await request('tasks/'+row._id,'PATCH',{task:'During sync'});}return remote.handle(url,init);};
 await syncWorkspace(id);assert.equal((await readLocalWorkspace(id)).data.tasks[0].task,'During sync');assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,0);
});
test('canonical tombstone acknowledgements remove stale optimistic edits even beyond the pull cursor',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const row=await(await request('tasks','POST',{task:'Stale'})).json();
 globalThis.fetch=async(_url,init)=>{const op=JSON.parse(String(init!.body)).operations[0];return Response.json({acknowledgements:[{id:op.id,kind:'tasks',recordId:row._id,sequence:1,change:{kind:'tasks',recordId:row._id,sequence:1,deleted:true}}],changes:[],cursor:1,hasMore:false});};
 await syncWorkspace(id);assert.equal((await readLocalWorkspace(id)).data.tasks.length,0);
});
test('pausing Cloud Sync keeps cloud data and queued device intent',async()=>{
 const id=login();await request('tasks','POST',{task:'Keep me'});const remote=server();globalThis.fetch=remote.handle;
 await changeCloudSync(id,true);assert.equal(cloudSyncEnabled(id),true);assert.equal(remote.records.size,1);
 await changeCloudSync(id,false);await request('tasks','POST',{task:'While paused'});
 assert.equal(remote.records.size,1);assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,1);
 assert.ok(remote.calls.filter(call=>call.path.endsWith('/preference')).every(call=>!('data' in (call.body as object))));
 await changeCloudSync(id,true);assert.equal(remote.records.size,2);
});
test('failed sync preserves the queue and does not block further local writes',async()=>{
 const id=login();setCloudSyncEnabled(id,true);await request('notes','POST',{content:'Keep writing'});
 globalThis.fetch=async()=>Response.json({error:'Cloud full'},{status:413});await assert.rejects(syncWorkspace(id),/Cloud full/);
 assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,1);assert.equal((await request('tasks','POST',{task:'Still works'})).status,201);
 assert.equal((await readLocalWorkspace(id)).sync!.lastSyncedAt,undefined);
});
test('expired sessions keep cloud-enabled local access and queued edits',async()=>{
 const id=login();setCloudSyncEnabled(id,true);await request('tasks','POST',{task:'Saved'});
 globalThis.fetch=async()=>Response.json({code:'SESSION_EXPIRED'},{status:401});
 assert.equal((await restoreAuthSession(getSession()!)).account.id,id);await assert.rejects(syncWorkspace(id));
 assert.equal((await readLocalWorkspace(id)).sync!.authRequired,true);assert.equal((await request('tasks','POST',{task:'After expiry'})).status,201);
 globalThis.fetch=async()=>{throw new Error('Offline');};assert.equal((await restoreAuthSession(getSession()!)).account.id,id);
});
test('guest linking carries offline deletion intent and keeps unrelated accounts isolated',async()=>{
 const source=login();const row=await(await request('notes','POST',{content:'Deleted writing'})).json();await request('notes/'+row._id,'DELETE');
 const target=crypto.randomUUID().replaceAll('-','').slice(0,24);await copyGuestWorkspace(source,target);
 const saved=await readLocalWorkspace(target);assert.equal(saved.data.notes.length,0);assert.equal(saved.sync!.outbox[0].type,'delete');
 await deleteLocalWorkspace(target);assert.deepEqual((await readLocalWorkspace(source)).data,emptyWorkspace());
});
test('local assistant writes use content revisions, queue deltas and reject concurrent content changes',async()=>{
 const id=login();globalThis.fetch=async(_url,init)=>{const body=JSON.parse(String(init?.body));await updateLocalWorkspace(id,w=>{w.revision++;});body.localWorkspace.tasks.push({_id:'333333333333333333333333',task:'AI task',completed:false,priority:'normal',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});return Response.json({message:{content:'Done'},localWorkspace:body.localWorkspace});};
 await sendChatMessage([{role:'user',content:'Add task'}]);assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,1);
 globalThis.fetch=async(_url,init)=>{const body=JSON.parse(String(init?.body));await request('tasks','POST',{task:'Concurrent'});return Response.json({message:{content:'Done'},localWorkspace:body.localWorkspace});};
 await assert.rejects(sendChatMessage([{role:'user',content:'Another task'}]),/workspace changed/);assert.equal((await readLocalWorkspace(id)).data.tasks.length,2);
});
test('cloud assistant requests flush first and pull afterward',async()=>{
 const id=login();setCloudSyncEnabled(id,true);await request('tasks','POST',{task:'Newest context'});const remote=server();const paths:string[]=[];
 globalThis.fetch=async(url,init)=>{const path=new URL(String(url)).pathname;paths.push(path);if(path==='/api/ai/chat'){assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,0);assert.equal(remote.records.size,1);return Response.json({message:{content:'Seen'}});}return remote.handle(url,init);};
 await sendChatMessage([{role:'user',content:'List tasks'}]);assert.deepEqual(paths,['/api/sync','/api/ai/chat','/api/sync']);
});
test('old online history is hydrated for local editing and remains unavailable offline',async()=>{
 const id=login();setCloudSyncEnabled(id,true);globalThis.fetch=async()=>Response.json([{_id:'aaaaaaaaaaaaaaaaaaaaaaaa',topic:'History',time:'09:00',date:'2000-01-01',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}]);
 assert.equal((await request('schedule?date=2000-01-01')).status,200);assert.equal((await readLocalWorkspace(id)).data.schedule.length,1);
 assert.equal((await request('schedule/aaaaaaaaaaaaaaaaaaaaaaaa','PATCH',{topic:'Edited history'})).status,200);
 Object.defineProperty(navigator,'onLine',{configurable:true,value:false});assert.equal((await request('schedule?date=2000-01-01')).status,503);
});
test('cross-device pause is non-destructive and preference checks never upload workspace snapshots',async()=>{
 const id=login();await request('tasks','POST',{task:'Local'});let enabled=true;globalThis.fetch=async()=>Response.json({enabled});
 await reconcileCloudSync(id);assert.equal(cloudSyncEnabled(id),true);assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,1);
 enabled=false;await reconcileCloudSync(id);assert.equal(cloudSyncEnabled(id),false);assert.equal((await readLocalWorkspace(id)).data.tasks.length,1);
});
test('profiles stay local until cloud opt-in and retain account isolation',async()=>{
 const id=login();globalThis.fetch=async()=>{throw new Error('No local uploads');};await saveAccountProfile(id,'  My name  ');
 assert.equal((await loadAccountProfile(id))!.name,'My name');assert.equal(profileDefaults({token:'x',account:{id,type:'guest'}}).name,'Guest');
 const other=login();assert.equal((await loadAccountProfile(other)),undefined);
});
test('a rejected oversized write can be corrected or deleted without blocking the queue',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const note=await(await request('notes','POST',{title:'Oversized',content:'Saved writing'})).json();
 globalThis.fetch=async()=>Response.json({error:'Cloud full'},{status:413});await assert.rejects(syncWorkspace(id));
 const rejected=(await readLocalWorkspace(id)).sync!.outbox[0];assert.equal(rejected.rejected,true);
 await request('notes/'+note._id,'DELETE');const repaired=(await readLocalWorkspace(id)).sync!.outbox[0];
 assert.equal(repaired.type,'delete');assert.notEqual(repaired.id,rejected.id);
 const remote=server();globalThis.fetch=remote.handle;await syncWorkspace(id);assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,0);
});
test('history editing remains valid after background sync prunes the ordinary cache',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const old={_id:'bbbbbbbbbbbbbbbbbbbbbbbb',topic:'History editor',time:'09:00',date:'2000-01-01',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
 const remote=server();globalThis.fetch=async(url,init)=>new URL(String(url)).pathname==='/api/schedule'?Response.json([old]):remote.handle(url,init);
 await request('schedule?date=2000-01-01');await syncWorkspace(id);
 assert.equal((await request('schedule/'+old._id,'PATCH',{topic:'Unsaved history edit'})).status,200);
 assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,1);
});
test('a rejected upload promotes corrections and deletes made while it was in flight',async()=>{
 for(const deletion of [false,true]){
  const id=login();setCloudSyncEnabled(id,true);const row=await(await request('tasks','POST',{task:'Rejected'})).json();const remote=server();let first=true;
  globalThis.fetch=async(url,init)=>{if(first){first=false;await request('tasks/'+row._id,deletion?'DELETE':'PATCH',deletion?undefined:{task:'Corrected'});return Response.json({error:'Cloud quota'},{status:413});}return remote.handle(url,init);};
  await assert.rejects(syncWorkspace(id));const queue=(await readLocalWorkspace(id)).sync!.outbox;assert.equal(queue.length,1);assert.equal(queue[0].type,deletion?'delete':'put');assert.equal(queue[0].create,true);
  await syncWorkspace(id);assert.equal((await readLocalWorkspace(id)).sync!.outbox.length,0);assert.equal((await readLocalWorkspace(id)).data.tasks.length,deletion?0:1);
 }
});
test('large unicode note queues split into bounded byte batches without losing edits',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const remote=server();
 await updateLocalWorkspace(id,w=>{w.sync={outbox:Array.from({length:50},(_,i)=>({id:crypto.randomUUID(),kind:'notes',recordId:(1000+i).toString(16).padStart(24,'0'),type:'put',baseVersion:0,create:true,record:{_id:(1000+i).toString(16).padStart(24,'0'),title:'Note',content:'界'.repeat(50_000),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}})),versions:{},cursor:0,bootstrapped:true};});
 globalThis.fetch=async(url,init)=>{assert.ok(new TextEncoder().encode(String(init!.body)).byteLength<6_001_024);return remote.handle(url,init);};
 await syncWorkspace(id);assert.equal(remote.receipts.size,50);assert.ok(remote.calls.length>1);
});
test('interrupted initial paging preserves the full previously saved cache until reconciliation completes',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const row=(n:number)=>({_id:n.toString(16).padStart(24,'0'),title:'Saved '+n,content:'Text',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
 await updateLocalWorkspace(id,w=>{w.data.notes=[row(1),row(2),row(3)];});let first=true;
 globalThis.fetch=async()=>{if(first){first=false;return Response.json({acknowledgements:[],changes:[{kind:'notes',recordId:row(1)._id,sequence:1,deleted:false,record:row(1)}],cursor:1,hasMore:true});}throw new Error('Connection lost');};
 await assert.rejects(syncWorkspace(id));let saved=await readLocalWorkspace(id);assert.equal(saved.data.notes.length,3);assert.equal(saved.sync!.bootstrapped,false);
 globalThis.fetch=async()=>Response.json({acknowledgements:[],changes:[{kind:'notes',recordId:row(2)._id,sequence:2,deleted:false,record:row(2)}],cursor:2,hasMore:false});await syncWorkspace(id);saved=await readLocalWorkspace(id);assert.equal(saved.data.notes.length,2);assert.equal(saved.sync!.bootstrapped,true);
});
test('coalescing a pending note preserves the version of the text the user actually edited',async()=>{
 const {enqueue}=await import('../../src/lib/workspaceOutbox.ts');const id=login();await request('notes','POST',{title:'My draft',content:'Initial'});
 await updateLocalWorkspace(id,w=>{const op=w.sync!.outbox[0];op.baseVersion=1;w.sync!.versions['notes:'+op.recordId]=3;enqueue(w.sync!,'notes',op.recordId,{...op.record!,content:'Further writing'});assert.equal(w.sync!.outbox[0].baseVersion,1);});
});
test('online history keeps pending local edits and deletions authoritative in the returned view',async()=>{
 const id=login();setCloudSyncEnabled(id,true);const row=await(await request('tasks','POST',{task:'Local'})).json();
 globalThis.fetch=async()=>Response.json([{...row,task:'Stale server copy'}]);let rows=await(await request('tasks?history=true')).json();assert.equal(rows[0].task,'Local');
 await request('tasks/'+row._id,'DELETE');rows=await(await request('tasks?history=true')).json();assert.equal(rows.length,0);
});
