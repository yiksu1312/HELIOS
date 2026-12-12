import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const types={html:'text/html',mjs:'text/javascript',css:'text/css'};
let port=Number(process.env.PORT||4173);
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    const file=path==='/'?'index.html':path.slice(1);
    if(!/^[a-z]+\.(mjs|html|css)$/.test(file))throw Error();
    const bytes=await readFile(new URL('../dist/'+file,import.meta.url));
    res.writeHead(200,{'Content-Type':types[file.split('.')[1]]+'; charset=utf-8','Cache-Control':'no-store'}).end(bytes);
  }catch{res.writeHead(404).end('File not found')}
});
server.on('error',error=>{
  if(error.code==='EADDRINUSE'&&port===4173&&!process.env.PORT){
    port=0;
    server.listen(port,'127.0.0.1');
  }else throw error;
});
server.on('listening',()=>console.log('Local: http://127.0.0.1:'+server.address().port+'/'));
server.listen(port,'127.0.0.1');
