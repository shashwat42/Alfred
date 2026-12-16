import mongoose, { Schema } from 'mongoose';
import type { WorkspaceKind, SyncAck } from '../../workspace/sync.ts';
import type { WorkspaceRecord } from '../../workspace/data.ts';
export interface Change { accountId: mongoose.Types.ObjectId; kind: WorkspaceKind; recordId: string; sequence: number; contentSequence?: number; deleted: boolean; record?: WorkspaceRecord }
const change = new Schema<Change>({ accountId: { type: Schema.Types.ObjectId, required:true }, kind:{type:String,enum:['tasks','notes','schedule'],required:true}, recordId:{type:String,required:true}, sequence:{type:Number,required:true}, contentSequence:Number, deleted:{type:Boolean,required:true}, record:Schema.Types.Mixed });
change.index({accountId:1,kind:1,recordId:1},{unique:true});
change.index({accountId:1,sequence:1},{unique:true});
export const SyncRecord = mongoose.model<Change>('SyncRecord',change);
export interface Receipt { accountId: mongoose.Types.ObjectId; operationId: string; fingerprint: string; acknowledgement: Omit<SyncAck,'change'> }
const receipt = new Schema<Receipt>({ accountId:{type:Schema.Types.ObjectId,required:true},operationId:{type:String,required:true},fingerprint:{type:String,required:true},acknowledgement:{type:Schema.Types.Mixed,required:true} });
receipt.index({accountId:1,operationId:1},{unique:true});
export const SyncReceipt = mongoose.model<Receipt>('SyncReceipt',receipt);
