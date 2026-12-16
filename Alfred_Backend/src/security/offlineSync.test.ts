import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {randomUUID} from 'node:crypto';
import {Account} from '../models/account.model.ts';
import {Task} from '../models/task.model.ts';
import {Note} from '../models/note.model.ts';
import {Schedule} from '../models/schedule.model.ts';
import {initializeSecurityIndexes} from './indexes.ts';
import {tenantRepository} from './tenantRepository.ts';
import {syncWorkspace} from '../modules/sync/service.ts';
import {SyncRecord,SyncReceipt} from '../modules/sync/models.ts';
import {cloudSnapshot,setCloudStorage} from './cloudStorage.ts';
import {emptyWorkspace} from '../workspace/data.ts';
import {scheduleWindow,type SyncOperation} from '../workspace/sync.ts';
let database:MongoMemoryReplSet;
before(async()=>{database=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}});await mongoose.connect(database.getUri());await initializeSecurityIndexes();},{timeout:180000});
after(async()=>{await mongoose.disconnect();await database?.stop();});
const account=async()=>String((await Account.create({type:'user',googleId:randomUUID(),cloudSyncEnabled:true}))._id);
const row=(id=new mongoose.Types.ObjectId().toString())=>({_id:id,task:'Local task',completed:false,priority:'normal',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
const put=(record:ReturnType<typeof row>):SyncOperation=>({id:randomUUID(),kind:'tasks',recordId:record._id,type:'put',baseVersion:0,create:true,record});
const sync=(id:string,operations:SyncOperation[]=[],cursor=0)=>syncWorkspace(id,operations,cursor,scheduleWindow());
test('lost responses and concurrent retries produce one record and one receipt',async()=>{
 const id=await account(),op=put(row());const [a,b]=await Promise.all([sync(id,[op]),sync(id,[op])]);
 assert.equal(a.acknowledgements[0]!.sequence,b.acknowledgements[0]!.sequence);
 assert.equal(await Task.countDocuments({accountId:id}),1);assert.equal(await SyncReceipt.countDocuments({accountId:id}),1);
 await assert.rejects(sync(id,[{...op,record:{...op.record!,task:'Different payload'}}]),/original contents/);
 assert.equal((await sync(await account(),[],0)).changes.length,0,'Other tenants cannot pull these rows');
});
test('stale updates cannot resurrect deleted tasks, including canonical replay beyond cursor',async()=>{
 const id=await account(),op=put(row());const initial=await sync(id,[op]);
 const deletion:SyncOperation={id:randomUUID(),kind:'tasks',recordId:op.recordId,type:'delete',baseVersion:initial.cursor};
 const deleted=await sync(id,[deletion],initial.cursor);
 const stale={...op,id:randomUUID(),create:false,baseVersion:initial.cursor};
 const result=await sync(id,[stale],deleted.cursor);assert.equal(result.changes.length,0);
 assert.equal(result.acknowledgements[0]!.change.deleted,true);assert.equal(await Task.countDocuments({accountId:id}),0);
 assert.equal((await sync(id,[stale],deleted.cursor)).acknowledgements[0]!.change.deleted,true);
});
test('conflicting notes preserve server text and a separate offline copy; receipts contain no note body',async()=>{
 const id=await account(),note=await tenantRepository(Note,id).create({title:'Plan',content:'Original'});
 const initial=await sync(id);await tenantRepository(Note,id).findOneAndUpdate({_id:note._id},{content:'Other device'});
 const snapshot={...JSON.parse(JSON.stringify(note.toObject())),content:'Offline writing'};delete snapshot.accountId;delete snapshot.__v;
 const op:SyncOperation={id:randomUUID(),kind:'notes',recordId:String(note._id),type:'put',baseVersion:initial.cursor,record:snapshot};
 const result=await sync(id,[op],initial.cursor);assert.ok(result.acknowledgements[0]!.conflictRecordId);
 assert.equal((await Note.findById(note._id))!.content,'Other device');
 assert.equal((await Note.findById(result.acknowledgements[0]!.conflictRecordId))!.content,'Offline writing');
 assert.equal('change' in (await SyncReceipt.findOne({accountId:id}))!.acknowledgement,false);
});
test('legacy CRUD and bulk clear log changes and tombstones in the same transaction',async()=>{
 const id=await account();await sync(id);
 await tenantRepository(Task,id).create({task:'AI or legacy task'});const first=await sync(id);
 assert.equal(first.changes[0]!.record?.task,'AI or legacy task');
 await tenantRepository(Task,id).deleteMany();const next=await sync(id,[],first.cursor);
 assert.equal(next.changes.length,1);assert.equal(next.changes[0]!.deleted,true);
 const old={...row(next.changes[0]!.recordId),task:'Stale import'};
 const snapshot=await cloudSnapshot(id);await setCloudStorage(id,true,snapshot.revision,{...emptyWorkspace(),tasks:[old]});
 assert.equal(await Task.countDocuments({accountId:id}),0,'Old snapshot imports cannot bypass tombstones');
});
test('incremental pagination respects the cache window without deleting cloud history',async()=>{
 const id=await account();
 const tasks=Array.from({length:205},(_,i)=>({...row(),task:`Task ${i}`}));
 await Task.insertMany(tasks.map(record=>({...record,accountId:id})));
 await Schedule.create({accountId:id,time:'09:00',topic:'Old event',date:'2000-01-01'});
 let cursor=0,total=0,more=true;while(more){const page=await sync(id,[],cursor);total+=page.changes.length;assert.ok(page.cursor>cursor);cursor=page.cursor;more=page.hasMore;if(!more)assert.ok(page.changes.some(change=>change.evicted));}
 assert.equal(total,206);assert.equal(await Schedule.countDocuments({accountId:id}),1);
 assert.equal((await sync(id,[],cursor)).changes.length,0);
 assert.equal(await SyncRecord.countDocuments({accountId:id}),206);
});
test('stale note deletion preserves the newer note without allocating quota-consuming copies',async()=>{
 const id=await account(),note=await tenantRepository(Note,id).create({title:'New writing',content:'Original'});const first=await sync(id);
 await tenantRepository(Note,id).findOneAndUpdate({_id:note._id},{content:'Newer writing'});
 const record=JSON.parse(JSON.stringify(note.toObject()));delete record.accountId;delete record.__v;
 const result=await sync(id,[{id:randomUUID(),kind:'notes',recordId:String(note._id),type:'delete',baseVersion:first.cursor,record}],first.cursor);
 assert.equal(result.acknowledgements[0]!.conflictRecordId,String(note._id));assert.equal(result.acknowledgements[0]!.change.record?.content,'Newer writing');
 assert.equal(await Note.countDocuments({accountId:id}),1);
});
test('opening a note on another device does not turn a subsequent content edit into a conflict',async()=>{
 const id=await account(),note=await tenantRepository(Note,id).create({title:'Plan',content:'Original'});const first=await sync(id);
 await tenantRepository(Note,id).findOneAndUpdate({_id:note._id},{lastOpenedAt:new Date()});
 const record=JSON.parse(JSON.stringify(note.toObject()));delete record.accountId;delete record.__v;record.content='My edit';
 const result=await sync(id,[{id:randomUUID(),kind:'notes',recordId:String(note._id),type:'put',baseVersion:first.cursor,record}],first.cursor);
 assert.equal(result.acknowledgements[0]!.conflictRecordId,undefined);assert.equal((await Note.findById(note._id))!.content,'My edit');
});
