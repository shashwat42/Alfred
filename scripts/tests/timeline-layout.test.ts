import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutTimedEvents, eventTimeLabel } from '../../src/utils/timelineLayout.ts';
import { emptyWorkspace, workspaceRequest } from '../../Alfred_Backend/src/workspace/data.ts';
import { workspaceSchema } from '../../Alfred_Backend/src/workspace/schema.ts';
const event = (time: string, endTime?: string) => ({ topic: 'Review', date: '2026-12-16', time, ...(endTime ? { endTime } : {}) });
test('timeline uses minute positions and separate lanes for overlapping events', () => {
  const placements = layoutTimedEvents([event('14:50', '15:50'), event('15:00', '15:30'), event('16:00', '17:00')]);
  assert.deepEqual(placements.map(({ start, end, lane, lanes }) => [start, end, lane, lanes]), [[890,950,0,2],[900,930,1,2],[960,1020,0,1]]);
  assert.equal(eventTimeLabel(event('14:50','15:50')), '2:50 – 3:50 PM');
  assert.equal(eventTimeLabel(event('11:30','12:30')), '11:30 AM – 12:30 PM');
  assert.equal(eventTimeLabel(event('16:00')), '4:00 PM');
});
test('minimum-size cards cannot obscure their near neighbours', () => {
  assert.deepEqual(layoutTimedEvents([event('09:00'), event('09:05')]).map(p=>p.lanes), [2,2]);
});
test('optional event fields survive edits and cloud snapshots; invalid ends leave saved data intact', () => {
  const data=emptyWorkspace();
  const create=workspaceRequest(data,new URL('http://local/api/schedule'),'POST',{schedule:event('10:00')});
  assert.equal(create.status,201);
  const id=data.schedule[0]._id;
  assert.equal(workspaceSchema.safeParse(data).success,true,'Legacy events require neither optional field');
  const url=new URL(`http://local/api/schedule/${id}`);
  assert.equal(workspaceRequest(data,url,'PATCH',{endTime:'11:00',description:'Bring notes'}).status,200);
  assert.equal(workspaceSchema.safeParse(data).success,true);
  assert.equal(data.schedule[0].description,'Bring notes');
  assert.equal(workspaceRequest(data,url,'PATCH',{time:'12:00'}).status,400);
  assert.equal(data.schedule[0].time,'10:00');
  assert.equal(workspaceRequest(data,url,'PATCH',{description:'x'.repeat(5001)}).status,400);
  assert.equal(workspaceRequest(data,url,'PATCH',{endTime:'',description:''}).status,200);
  assert.equal(workspaceSchema.safeParse(data).success,true,'Optional fields can be cleared');
});
