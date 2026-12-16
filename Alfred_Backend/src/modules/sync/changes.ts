import mongoose from 'mongoose';
import { Account } from '../../models/account.model.ts';
import { SyncRecord } from './models.ts';
import type { WorkspaceKind } from '../../workspace/sync.ts';
import type { WorkspaceRecord } from '../../workspace/data.ts';
export const modelKind = (name: string): WorkspaceKind | null => name === 'Task' ? 'tasks' : name === 'Note' ? 'notes' : name === 'Schedule' ? 'schedule' : null;
export function cleanRecord(value: unknown): WorkspaceRecord {
  const record = JSON.parse(JSON.stringify(value)) as WorkspaceRecord;
  delete record.accountId; delete record.__v; return record;
}
/** Content and its latest-state change/tombstone always commit in the same transaction. */
export async function recordChange(accountId: string, kind: WorkspaceKind, id: string, value: unknown | null, session: mongoose.ClientSession) {
  const account = await Account.findByIdAndUpdate(accountId,{$inc:{syncVersion:1}},{returnDocument:'after',session});
  if (!account) throw new Error('Account no longer exists');
  const sequence = account.syncVersion!;
  const record=value===null?null:cleanRecord(value);
  const previous=kind==='notes'?await SyncRecord.findOne({accountId,kind,recordId:id}).session(session):null;
  const contentSequence=kind==='notes'&&record&&previous?.record&&previous.record.title===record.title&&previous.record.content===record.content ? previous.contentSequence??previous.sequence : sequence;
  await SyncRecord.findOneAndUpdate({accountId,kind,recordId:id},{$set:{sequence,contentSequence,deleted:value===null,...(value===null ? {} : {record:record!})},...(value===null ? {$unset:{record:1}} : {})},{upsert:true,session});
  return sequence;
}
