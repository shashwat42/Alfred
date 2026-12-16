import 'fake-indexeddb/auto';
/** Existing audio/auth fixtures have no workspace mutations; sync succeeds without touching their provider stubs. */
export function emptySyncResponse(url:unknown,init?:RequestInit):Response|undefined {
 if(!String(url).endsWith('/api/sync'))return undefined;
 const body=JSON.parse(String(init?.body));
 if(body.operations.length)throw new Error('This fixture expects an empty workspace queue.');
 return Response.json({acknowledgements:[],changes:[],cursor:body.cursor,hasMore:false});
}
