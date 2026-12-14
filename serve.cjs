const http = require('node:http');
const {readFile} = require('node:fs/promises');
const path = require('node:path');

const staticDir = path.join(__dirname,'dist');
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};

http.createServer(async(req,res) => {
  try {
    const url = new URL(req.url,'http://localhost');
    const name = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(staticDir,'.'+name);
    const contentType = types[path.extname(file)];
    if(!file.startsWith(staticDir+path.sep)||!contentType) {
      res.writeHead(404).end('Not found');
      return;
    }
    const body = await readFile(file);
    res.writeHead(200,{'Content-Type':contentType,'X-Content-Type-Options':'nosniff'}).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(Number(process.env.PORT||4173),'127.0.0.1',function () {
  console.log('Roster Desk at http://127.0.0.1:'+this.address().port);
});
