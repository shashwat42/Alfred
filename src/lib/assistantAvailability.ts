import { useSyncExternalStore } from 'react';
import { API_BASE_URL } from '../auth/auth.ts';
export type Availability='checking'|'available'|'offline';
let state:Availability=typeof navigator!=='undefined'&&navigator.onLine===false?'offline':'checking';
const listeners=new Set<()=>void>();
let pending:Promise<boolean>|undefined;
export function setAssistantAvailability(next:Availability){if(state!==next){state=next;listeners.forEach(fn=>fn());}}
export function checkAssistantAvailability():Promise<boolean>{
 if(pending)return pending;
 if(navigator.onLine===false){setAssistantAvailability('offline');return Promise.resolve(false);}
 pending=(async()=>{try{
  const response=await fetch(`${API_BASE_URL}/ready`,{cache:'no-store',signal:AbortSignal.timeout(5000),headers:{'ngrok-skip-browser-warning':'true'}});
  const data=await response.json();const available=navigator.onLine!==false&&response.ok&&data.status==='ok';setAssistantAvailability(available?'available':'offline');return available;
 }catch{setAssistantAvailability('offline');return false;}})().finally(()=>{pending=undefined;});return pending;
}
export function useAssistantAvailability(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn);},()=>state);}
