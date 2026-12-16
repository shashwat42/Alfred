import { useEffect } from 'react';
import { checkAssistantAvailability, setAssistantAvailability, useAssistantAvailability } from '../../lib/assistantAvailability.ts';
/** Connection state never blocks access to the device workspace. */
export function ConnectionStatus(){
 useEffect(()=>{
  const check=()=>{if(!document.hidden)void checkAssistantAvailability();};
  const offline=()=>setAssistantAvailability('offline');
  check();const timer=setInterval(check,60_000);
  window.addEventListener('online',check);window.addEventListener('offline',offline);window.addEventListener('focus',check);window.addEventListener('alfred:server-unavailable',offline);
  return()=>{clearInterval(timer);window.removeEventListener('online',check);window.removeEventListener('offline',offline);window.removeEventListener('focus',check);window.removeEventListener('alfred:server-unavailable',offline);};
 },[]);return null;
}
export function AssistantConnectionNotice(){
 const availability=useAssistantAvailability();
 if(availability!=='offline')return null;
 return <section className="assistant-connection-notice" role="status"><strong>Assistant is offline</strong><p>Connect to the internet to chat with Alfred. Your tasks, notes, and schedule are still available on this device.</p><button type="button" onClick={()=>void checkAssistantAvailability()}>Check connection</button></section>;
}
