import assert from 'node:assert/strict';
import {offlineShell} from '../offline-shell.ts';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';

test('production shell falls back offline without caching account or API traffic',async()=>{
 let source='';
 const generate=offlineShell().generateBundle as (this:{emitFile:(asset:{source:string})=>void},options:unknown,bundle:unknown)=>void;
 generate.call({emitFile:asset=>{source=asset.source;}},{},{'assets/main.js':{},'assets/main.css':{}});
 const handlers=new Map<string,(event:unknown)=>void>();const cached:string[][]=[];const removed:string[]=[];
 runInNewContext(source,{URL,self:{location:{origin:'https://alfred.test'},clients:{claim:async()=>{}},addEventListener:(name:string,fn:(event:unknown)=>void)=>handlers.set(name,fn)},caches:{open:async()=>({addAll:async(items:string[])=>{cached.push(items);}}),keys:async()=>['alfred-shell-old','account-independent'],delete:async(key:string)=>{removed.push(key);},match:async(key:string|{url:string})=>key==='/index.html'?'offline-shell':typeof key!=='string'&&key.url.endsWith('.js')?'cached-script':undefined},fetch:async()=>{throw new Error('Disconnected');}});
 await new Promise<void>((resolve,reject)=>handlers.get('install')!({waitUntil:(p:Promise<void>)=>p.then(resolve,reject)}));
 assert.ok(cached[0].includes('/index.html'));assert.ok(cached[0].every(path=>path==='/'||path==='/index.html'||path.startsWith('/assets/')));
 await new Promise<void>((resolve,reject)=>handlers.get('activate')!({waitUntil:(p:Promise<void>)=>p.then(resolve,reject)}));assert.deepEqual(removed,['alfred-shell-old']);
 const fetchEvent=(url:string,mode='cors',method='GET')=>{let result:Promise<string>|undefined;handlers.get('fetch')!({request:{url,mode,method},respondWith:(p:Promise<string>)=>{result=p;}});return result;};
 assert.equal(await fetchEvent('https://alfred.test/','navigate'),'offline-shell');
 assert.equal(await fetchEvent('https://alfred.test/assets/main.js'),'cached-script');
 for(const url of ['https://alfred.test/api/sync','https://alfred.test/api/notes','https://backend.test/assets/secret.js','https://alfred.test/?ticket=private'])assert.equal(fetchEvent(url,'navigate'),undefined);
 assert.equal(fetchEvent('https://alfred.test/','navigate','POST'),undefined);
});
