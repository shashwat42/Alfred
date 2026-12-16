import type { WorkspaceData, WorkspaceRecord } from './data.ts';
export type WorkspaceKind = keyof WorkspaceData;
export interface SyncOperation { id: string; kind: WorkspaceKind; recordId: string; type: 'put' | 'delete'; baseVersion: number; create?: boolean; record?: WorkspaceRecord; sent?: boolean }
export interface SyncChange { kind: WorkspaceKind; recordId: string; sequence: number; deleted: boolean; record?: WorkspaceRecord; evicted?: boolean }
export interface SyncAck { id: string; kind: WorkspaceKind; recordId: string; sequence: number; change: SyncChange; conflictRecordId?: string }
export interface SyncReply { acknowledgements: SyncAck[]; changes: SyncChange[]; cursor: number; hasMore: boolean }
export interface SyncState { outbox: Array<SyncOperation & {rejected?:boolean}>; versions: Record<string, number>; cursor: number; bootstrapped: boolean; bootstrapBaseline?: string[]; window?: string; lastSyncedAt?: string; error?: string; authRequired?: boolean; lease?: { owner: string; until: number } }
export const emptySyncState = (): SyncState => ({ outbox: [], versions: {}, cursor: 0, bootstrapped: false });
export const recordKey = (kind: WorkspaceKind, id: string) => `${kind}:${id}`;
export function scheduleWindow(now = new Date()) {
  const date = (offset: number) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()+offset,12); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  return { from: date(-30), to: date(90) };
}
export function retained(kind: WorkspaceKind, row: WorkspaceRecord, window: { from: string; to: string }) {
  return kind === 'notes' || (kind === 'tasks' ? !row.completed : String(row.date) >= window.from && String(row.date) <= window.to);
}
