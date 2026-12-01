// Static server for the harness: / -> harness/www, /public/plugins/flowcharting-react-panel/ -> dist, /fixtures/ -> fixtures
const http = require('http');
const fs = require('fs');
const path = require('path');
const port = Number(process.env.PORT || 3999);
const roots = [
  ['/public/plugins/flowcharting-react-panel/', path.resolve(__dirname, '../dist')],
  ['/fixtures/', path.resolve(__dirname, 'fixtures')],
  ['/public/build/img/', path.resolve(__dirname, '../node_modules/@grafana/ui/dist/public/img')],
  ['/', path.resolve(__dirname, 'www')],
];
const types = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.json': 'application/json', '.drawio': 'text/plain', '.csv': 'text/plain', '.map': 'application/json' };
http
  .createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    for (const [prefix, dir] of roots) {
      if (url.startsWith(prefix)) {
        let file = path.join(dir, url.substring(prefix.length) || 'index.html');
        if (!file.startsWith(dir)) {
          break;
        }
        if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
          file = path.join(file, 'index.html');
        }
        if (fs.existsSync(file)) {
          res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' });
          fs.createReadStream(file).pipe(res);
          return;
        }
        break;
      }
    }
    res.writeHead(404);
    res.end('not found');
  })
  .listen(port, () => console.log(`harness on http://localhost:${port}`));
