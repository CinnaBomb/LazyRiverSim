import {createServer} from 'node:http';
import {readFile,readdir,stat,writeFile,mkdir} from 'node:fs/promises';
import {extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

// Local development server: serves the sim and dev tools, and accepts GLB imports.
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const port=Number(process.env.PORT)||8080;
const host='127.0.0.1';
const resortDir=join(root,'assets','resort');
const maxUpload=80*1024*1024;
const nameRule=/^[a-z0-9][a-z0-9_-]{0,63}$/;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream','.hdr':'application/octet-stream','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.md':'text/markdown; charset=utf-8'};

function send(res,status,body,type='application/json; charset=utf-8'){
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});
 res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body));
}

const layoutFile=join(root,'scene-layout.json');
const assetRule=/^resort\/[a-z0-9][a-z0-9_-]{0,63}\.glb$/i;

async function readLayout(){
 try{return JSON.parse(await readFile(layoutFile,'utf8'));}
 catch(e){if(e.code==='ENOENT')return {placements:[]};throw e;}
}

async function saveLayout(req){
 let data;
 try{data=JSON.parse((await readBody(req)).toString('utf8'));}catch{return {status:400,body:{error:'Body must be JSON'}};}
 const list=data?.placements;
 if(!Array.isArray(list)||list.length>500)return {status:400,body:{error:'placements must be an array of at most 500 entries'}};
 for(const p of list){
  const valid=p&&typeof p.asset==='string'&&assetRule.test(p.asset)&&Number.isFinite(p.u)&&p.u>=0&&p.u<1&&Number.isFinite(p.offset)&&Number.isFinite(p.rotation)&&Number.isFinite(p.height)&&p.height>0&&p.height<=60;
  if(!valid)return {status:400,body:{error:'Invalid placement: '+JSON.stringify(p).slice(0,120)}};
  if(!await stat(join(root,'assets',p.asset)).catch(()=>null))return {status:400,body:{error:'Asset not found: assets/'+p.asset}};
 }
 const placements=list.map(({asset,u,offset,rotation,height})=>({asset,u,offset,rotation,height}));
 await writeFile(layoutFile,JSON.stringify({placements},null,2)+'\n');
 return {status:200,body:{ok:true,count:placements.length}};
}

async function listAssets(){
 const names=(await readdir(resortDir).catch(()=>[])).filter(f=>f.endsWith('.glb'));
 return Promise.all(names.map(async f=>({name:f.slice(0,-4),bytes:(await stat(join(resortDir,f))).size})));
}

async function readBody(req){
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>maxUpload)throw Object.assign(Error('File exceeds 80 MB limit'),{status:413});chunks.push(chunk);}
 return Buffer.concat(chunks);
}

async function importGlb(req,url){
 const name=url.searchParams.get('name')||'';
 if(!nameRule.test(name))return {status:400,body:{error:'Name must be lowercase letters, digits, - or _ (max 64 chars)'}};
 const overwrite=url.searchParams.get('overwrite')==='1';
 const bytes=await readBody(req);
 if(bytes.length<12||bytes.subarray(0,4).toString('latin1')!=='glTF')return {status:400,body:{error:'Not a binary glTF (.glb) file'}};
 if(bytes.readUInt32LE(4)!==2)return {status:400,body:{error:'Only glTF 2.0 is supported'}};
 const target=join(resortDir,name+'.glb');
 const exists=await stat(target).then(()=>true,()=>false);
 if(exists&&!overwrite)return {status:409,body:{error:'assets/resort/'+name+'.glb already exists; confirm overwrite to replace it'}};
 await mkdir(resortDir,{recursive:true});
 await writeFile(target,bytes);
 return {status:200,body:{ok:true,path:'assets/resort/'+name+'.glb',bytes:bytes.length,overwritten:exists}};
}

async function serveStatic(url,res){
 let rel;
 try{rel=decodeURIComponent(url.pathname);}catch{return send(res,400,'Bad path','text/plain');}
 if(rel.endsWith('/'))rel+='index.html';
 const segments=rel.split('/').filter(Boolean);
 // Hide dotfiles such as .git from the dev server.
 if(segments.some(s=>s.startsWith('.')))return send(res,404,'Not found','text/plain');
 const file=resolve(root,'.'+rel);
 if(file!==root&&!file.startsWith(root+sep))return send(res,403,'Forbidden','text/plain');
 try{
  const info=await stat(file);
  if(info.isDirectory())return serveStatic(new URL(rel+'/index.html',url),res);
  return send(res,200,await readFile(file),types[extname(file).toLowerCase()]||'application/octet-stream');
 }catch{return send(res,404,'Not found','text/plain');}
}

const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,`http://${host}`);
  if(url.pathname==='/api/assets'&&req.method==='GET')return send(res,200,{assets:await listAssets()});
  if(url.pathname==='/api/import'&&req.method==='POST'){const r=await importGlb(req,url);return send(res,r.status,r.body);}
  if(url.pathname==='/api/layout'&&req.method==='GET')return send(res,200,await readLayout());
  if(url.pathname==='/api/layout'&&req.method==='PUT'){const r=await saveLayout(req);return send(res,r.status,r.body);}
  if(url.pathname.startsWith('/api/'))return send(res,404,{error:'Unknown API route'});
  if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,'Method not allowed','text/plain');
  return serveStatic(url,res);
 }catch(e){
  send(res,e.status||500,{error:e.message});
 }
});

server.listen(port,host,()=>{
 console.log(`Lazy River dev server running`);
 console.log(`  Sim:            http://${host}:${port}/`);
 console.log(`  Asset importer: http://${host}:${port}/tools/importer.html`);
 console.log(`  Map viewer:     http://${host}:${port}/tools/map.html`);
});
