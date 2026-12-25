import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {examples} from './fixtures/personas.js';
const root=resolve('public'), mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp'};
createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/status'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({demo:true,database:false,inference:false,admin:false}));return}
 if(url.pathname==='/api/demo-fixtures'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({characters:examples}));return}
 if(url.pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'}).end(JSON.stringify({error:'Local demo only'}));return}
 let path=resolve(root,'.'+url.pathname);if(!path.startsWith(root+'/')&&path!==root){res.writeHead(403).end();return}
 if(path===root || !(await stat(path).catch(()=>null))?.isFile())path=resolve(root,'index.html');
 res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'}).end(await readFile(path))
}catch{res.writeHead(500).end('Error')}}).listen(Number(process.env.PORT||4173),'0.0.0.0',()=>console.log('Elsewhere local UI http://localhost:4173'));
