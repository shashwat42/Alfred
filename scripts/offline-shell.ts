import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
/** Cache only public application files, never API, auth, account data or audio. */
export function offlineShell():Plugin {
 return {name:'alfred-offline-shell',apply:'build',generateBundle(_options,bundle){
  const assets=Object.keys(bundle).filter(name=>name.startsWith('assets/')).map(name=>'/'+name);
  const cache='alfred-shell-'+createHash('sha256').update(assets.join('|')).digest('hex').slice(0,12);
  this.emitFile({type:'asset',fileName:'sw.js',source:`
const CACHE=${JSON.stringify(cache)},ASSETS=${JSON.stringify(['/','/index.html',...assets])};
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('alfred-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||url.searchParams.has('ticket')||url.searchParams.has('code'))return;
 if(event.request.mode==='navigate'&&(url.pathname==='/'||url.pathname==='/index.html'))event.respondWith(fetch(event.request).catch(()=>caches.match('/index.html')));
 else if(url.pathname.startsWith('/assets/'))event.respondWith(caches.match(event.request).then(saved=>saved||fetch(event.request)));
});
`});
 }};
}
