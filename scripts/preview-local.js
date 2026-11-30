import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { projectRoot, releaseApiOrigin } from "./release-config.js";

export const previewOrigin = "http://127.0.0.1:4173";
const root = path.join(projectRoot,".deployment/pc-preview");
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml",".woff2":"font/woff2",".png":"image/png",".ico":"image/x-icon",".json":"application/json"};
export function allowedPreviewRequest(host,origin) {
  return ["127.0.0.1:4173","localhost:4173"].includes(host)
    && (!origin || [previewOrigin,"http://localhost:4173"].includes(origin));
}
export function previewApiPath(pathname) {
  const prefix="/preview-api";
  if (!pathname.startsWith(prefix+"/")) return null;
  const target=pathname.slice(prefix.length);
  return /^\/(auth|api)(\/|$)/.test(target)||["/ready","/health"].includes(target) ? target : null;
}
export function createPreviewServer(upstream=releaseApiOrigin) {
  const origin=new URL(upstream);
  if(origin.protocol!=="https:")throw Error("The preview API must use HTTPS.");
  return http.createServer((req,res)=>{
    if(!allowedPreviewRequest(req.headers.host,req.headers.origin)){res.writeHead(403).end("Local preview requests only");return;}
    let url;
    try {url=new URL(req.url,previewOrigin);}catch{res.writeHead(400).end();return;}
    const apiPath=previewApiPath(url.pathname);
    if(url.pathname.startsWith("/preview-api/")){
      if(!apiPath){res.writeHead(404).end();return;}
      const headers={accept:req.headers.accept||"application/json"};
      for(const key of ["authorization","content-type","ngrok-skip-browser-warning"])if(req.headers[key])headers[key]=req.headers[key];
      // A fixed upstream and exact loopback Host/Origin checks keep this local
      // development proxy from becoming an arbitrary forward proxy. CORS policy
      // and authentication on the deployed API are unchanged.
      const request=https.request(new URL(apiPath+url.search,origin),{method:req.method,headers,timeout:120000},response=>{
        const output={"cache-control":"no-store"};
        for(const key of ["content-type","retry-after"])if(response.headers[key])output[key]=response.headers[key];
        res.writeHead(response.statusCode||502,output);response.pipe(res);
      });
      request.on("error",()=>{if(!res.headersSent)res.writeHead(502,{"content-type":"application/json"});res.end(JSON.stringify({error:"The Alfred API could not be reached. Please retry."}));});
      request.on("timeout",()=>request.destroy());
      req.on("aborted",()=>request.destroy());
      let bytes=0;req.on("data",chunk=>{bytes+=chunk.length;if(bytes>20*1024*1024){res.writeHead(413).end();request.destroy();req.destroy();}});
      req.pipe(request);return;
    }
    if(!["GET","HEAD"].includes(req.method)){res.writeHead(405).end();return;}
    let file;
    try{file=path.resolve(root,"."+decodeURIComponent(url.pathname));}catch{res.writeHead(400).end();return;}
    if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
    if(!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(root,"index.html");
    if(!fs.existsSync(file)){res.writeHead(503).end("Build the preview first: npm run build:pc-preview");return;}
    res.writeHead(200,{"content-type":types[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});
    if(req.method==="HEAD")res.end();else fs.createReadStream(file).pipe(res);
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const server=createPreviewServer();
  server.listen(4173,"127.0.0.1",()=>console.log(`Alfred PC preview: ${previewOrigin} (API: ${releaseApiOrigin})`));
  server.on("error",error=>{console.error(error.message);process.exitCode=1;});
}
