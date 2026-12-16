import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { Account } from '../../models/account.model.ts';
import { Task } from '../../models/task.model.ts';
import { Note } from '../../models/note.model.ts';
import { Schedule } from '../../models/schedule.model.ts';
import { withTenantWrite } from '../../security/tenantWrite.ts';
import { PolicyError } from '../../security/errors.ts';
import { SyncRecord, SyncReceipt } from './models.ts';
import { recordChange } from './changes.ts';
import { retained, type SyncOperation, type SyncAck, type SyncReply } from '../../workspace/sync.ts';
import type { WorkspaceRecord } from '../../workspace/data.ts';
const models = {tasks:Task,notes:Note,schedule:Schedule};
export async function syncWorkspace(accountId: string, operations: SyncOperation[], cursor: number, window: {from:string;to:string}): Promise<SyncReply> {
  const run = async (session: mongoose.ClientSession): Promise<SyncReply> => {
    const account = await Account.findById(accountId).session(session);
    if (!account || account.migratedTo) throw new PolicyError(401,'SESSION_EXPIRED','Sign in again to sync. Your device changes are safe.');
    if (!account.cloudSyncEnabled) throw new PolicyError(409,'CLOUD_SYNC_DISABLED','Cloud Sync is paused. Changes remain on this device.');
    if (!account.syncInitialized) {
      const kinds=['tasks','notes','schedule'] as const;
      let index=account.syncBootstrap?.kind??0,after=account.syncBootstrap?.after??'',remaining=200;
      while(index<kinds.length&&remaining>0){
        const kind=kinds[index]!;
        const model=models[kind] as unknown as mongoose.Model<Record<string,unknown>>;
        const rows=await model.find({accountId,guestId:{$exists:false},...(after?{_id:{$gt:new mongoose.Types.ObjectId(after)}}:{})}).sort({_id:1}).limit(remaining+1).session(session).lean();
        const page=rows.slice(0,remaining);remaining-=page.length;
        for(const row of page)if(!await SyncRecord.exists({accountId,kind,recordId:String(row._id)}).session(session))await recordChange(accountId,kind,String(row._id),row,session);
        if(rows.length===page.length){index++;after='';}else after=String(page.at(-1)!._id);
      }
      await Account.updateOne({_id:accountId},{$set:{syncInitialized:index===kinds.length,syncBootstrap:{kind:index,after}}},{session});
    }
    const acknowledgements: SyncAck[]=[];
    for (const op of operations) {
      const fingerprint=createHash('sha256').update(JSON.stringify({...op,sent:undefined})).digest('hex');
      const receipt=await SyncReceipt.findOne({accountId,operationId:op.id}).session(session);
      if (receipt) { if(receipt.fingerprint!==fingerprint) throw new PolicyError(409,'OPERATION_CHANGED','A retried operation must retain its original contents.'); const canonical=await SyncRecord.findOne({accountId,kind:op.kind,recordId:op.recordId}).session(session);
        acknowledgements.push({...receipt.acknowledgement,change:{kind:op.kind,recordId:op.recordId,sequence:canonical?.sequence??receipt.acknowledgement.sequence,deleted:canonical?.deleted??true,...(canonical?.record&&!canonical.deleted?{record:canonical.record}:{})}}); continue; }
      let previous=await SyncRecord.findOne({accountId,kind:op.kind,recordId:op.recordId}).session(session);
      const model=models[op.kind] as unknown as mongoose.Model<Record<string,unknown>>;
      const current=await model.findOne({_id:op.recordId,accountId,guestId:{$exists:false}}).session(session).lean();
      if(!previous&&current){await recordChange(accountId,op.kind,op.recordId,current,session);previous=await SyncRecord.findOne({accountId,kind:op.kind,recordId:op.recordId}).session(session);}

      let conflictRecordId: string | undefined;
      const conflictCopy=async (record: WorkspaceRecord) => {
        conflictRecordId=createHash('sha256').update(accountId+op.id).digest('hex').slice(0,24);
        const now=new Date().toISOString();
        const copy={...record,_id:conflictRecordId,title:`${String(record.title||'Untitled note').slice(0,160)} (conflict copy)`,createdAt:now,updatedAt:now};
        const doc=new Note({...copy,accountId});await doc.save({session,timestamps:false});
        await recordChange(accountId,'notes',conflictRecordId,doc.toObject(),session);
      };
      let sequence=previous?.sequence ?? 0;
      if (op.type==='delete') {
        if (op.kind==='notes' && current && op.baseVersion<(previous?.contentSequence??sequence) && (!op.record || current.content!==op.record.content || current.title!==op.record.title)) {
          // Preserve a newer note without allocating an extra copy: deletion must
          // remain recoverable even when cloud storage is at its quota limit.
          conflictRecordId=op.recordId;
        } else {
          await model.deleteOne({_id:op.recordId,accountId},{session});
          sequence=await recordChange(accountId,op.kind,op.recordId,null,session);
        }
      } else if (previous?.deleted || (!current && !op.create)) {
        // A stale offline edit can never resurrect a deleted original.
        if(op.kind==='notes' && op.record) await conflictCopy(op.record);
        if(!previous?.deleted) sequence=await recordChange(accountId,op.kind,op.recordId,null,session);
      } else if (op.kind==='notes' && current && op.baseVersion<(previous?.contentSequence??sequence) && (current.content!==op.record?.content || current.title!==op.record?.title)) {
        await conflictCopy(op.record!);
      } else {
        const now=new Date().toISOString();
        const row={...op.record,_id:op.recordId,accountId,createdAt:current?.createdAt ?? op.record!.createdAt,updatedAt:now};
        const doc=new model(row);await doc.validate();
        const saved=await model.findOneAndReplace({_id:op.recordId,accountId},doc.toObject(),{upsert:true,returnDocument:'after',session,timestamps:false,runValidators:true}).lean();
        sequence=await recordChange(accountId,op.kind,op.recordId,saved,session);
      }
      const canonical=await SyncRecord.findOne({accountId,kind:op.kind,recordId:op.recordId}).session(session);
      const change={kind:op.kind,recordId:op.recordId,sequence,deleted:canonical?.deleted ?? true,...(canonical?.record && !canonical.deleted ? {record:canonical.record} : {})};
      const acknowledgement: SyncAck={id:op.id,kind:op.kind,recordId:op.recordId,sequence,change,...(conflictRecordId ? {conflictRecordId} : {})};
      const receiptAck={id:acknowledgement.id,kind:acknowledgement.kind,recordId:acknowledgement.recordId,sequence:acknowledgement.sequence,...(acknowledgement.conflictRecordId?{conflictRecordId:acknowledgement.conflictRecordId}:{})};
      await SyncReceipt.create([{accountId,operationId:op.id,fingerprint,acknowledgement:receiptAck}],{session});acknowledgements.push(acknowledgement);
    }
    const latestAccount=await Account.findById(accountId).session(session);
    const highWater=latestAccount?.syncVersion ?? 0;
    if(cursor>highWater) throw new PolicyError(409,'SYNC_CURSOR_INVALID','Sync history changed. Reconcile this device again.');
    const changes=await SyncRecord.find({accountId,sequence:{$gt:cursor,$lte:highWater}}).sort({sequence:1}).limit(201).session(session).lean();
    const hasMore=changes.length>200 || !latestAccount?.syncInitialized,page=changes.slice(0,200);
    return {acknowledgements,changes:page.map(change=>({kind:change.kind,recordId:change.recordId,sequence:change.sequence,deleted:change.deleted,...(!change.deleted && change.record ? retained(change.kind,change.record,window) ? {record:change.record} : {evicted:true} : {})})),cursor:changes.length>200 ? page.at(-1)!.sequence : highWater,hasMore};
  };
  const account=await Account.findById(accountId).lean();
  if(operations.length || !account?.syncInitialized) return withTenantWrite(accountId,session=>run(session!),true);
  return mongoose.connection.transaction(run);
}
