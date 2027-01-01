'use strict';
/* ============================================================
   Local test server: serves the site AND the email endpoint,
   so the letter form works on your computer. Run with: npm start
   Reads RESEND_API_KEY and RESEND_FROM from the .env file.
   ============================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');   // only this folder is served on the web
const PORT = Number(process.env.PORT) || 3000;

// Load .env (no extra packages needed)
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} else {
  console.log('No .env file found. Copy .env.example to .env and fill it in to send real emails.');
}

const handler = require(path.join(ROOT, 'api', 'send-letter.js'));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml' };

http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];
  if (urlPath === '/api/send-letter') return handler(req, res);

  const rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`\nThe Enchanted Letter Garden is running at http://localhost:${PORT}`);
  console.log(process.env.RESEND_API_KEY && process.env.RESEND_FROM
    ? 'Email: configured. Letters will be sent through Resend.'
    : 'Email: NOT configured. Letters will show an error until .env is filled in.');
  console.log('Press Ctrl+C to stop.\n');
});
