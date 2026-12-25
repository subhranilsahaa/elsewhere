import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const root=resolve('public'), mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp'};
createServer(async(req,res)=>{try{let path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!path.startsWith(root+'/')&&path!==root){res.writeHead(403).end();return}if(req.url.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'}).end(JSON.stringify({error:'Local mock mode'}));return}if(path===root || !(await stat(path).catch(()=>null))?.isFile())path=resolve(root,'index.html');res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'}).end(await readFile(path))}catch{res.writeHead(500).end('Error')}}).listen(Number(process.env.PORT||4173),'0.0.0.0',()=>console.log('Elsewhere local UI http://localhost:4173'));
