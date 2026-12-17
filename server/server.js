
// Tennis Edge secure API proxy. Provider secrets stay on the server.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.LIVETENNIS_API_KEY || '';
const BASE = 'https://api.livetennisapi.com/api/public/v1';
const PUBLIC = path.join(__dirname, '..', 'public');

const ALLOWED = new Set([
  'matches',
  'fixtures',
  'players',
  'tournaments',
  'usage'
]);

function send(res, status, body, type='application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

async function provider(pathname, search) {
  if (!API_KEY) {
    throw Object.assign(
      new Error('LIVETENNIS_API_KEY is not configured on the server.'),
      {status:503}
    );
  }

  const url = new URL(BASE + '/' + pathname);

  for (const [k,v] of search.entries()) {
    url.searchParams.set(k,v);
  }

  const response = await fetch(url, {
    headers: {'X-API-Key':API_KEY},
    signal: AbortSignal.timeout(15000)
  });

  const text = await response.text();
  let data;

  try {
    data = JSON.parse(text);
  } catch {
    data = {raw:text};
  }

  if (!response.ok) {
    throw Object.assign(
      new Error(data.message || data.error || `Provider returned HTTP ${response.status}`),
      {status:response.status, detail:data}
    );
  }

  return data;
}

const server = http.createServer(async (req,res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return send(res,200,{
      ok:true,
      provider:'Live Tennis API',
      providerConfigured:!!API_KEY,
      message:API_KEY
        ? 'Server key configured.'
        : 'Add LIVETENNIS_API_KEY as a server environment variable.'
    });
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/tennis/')) {
    const route = url.pathname.slice('/api/tennis/'.length);
    const parts = route.split('/').filter(Boolean);
    const endpoint = parts[0];

    let providerPath = endpoint;

    // Allow individual player profiles and match details
if (
  ['players', 'matches'].includes(endpoint) &&
  parts.length === 2 &&
  /^\d+$/.test(parts[1])
) {
  providerPath = `${endpoint}/${parts[1]}`;
} else if (parts.length !== 1 || !ALLOWED.has(endpoint)) {
  return send(res, 404, {error:'Endpoint not allowed'});
}
      return send(res,404,{error:'Endpoint not allowed'});
    }

    try {
      const data = await provider(providerPath,url.searchParams);
      return send(res,200,data);
    } catch(e) {
      return send(res,e.status || 502,{
        error:e.message,
        providerDetail:e.detail || null
      });
    }
  }

  let file = url.pathname === '/'
    ? 'index.html'
    : path.normalize(url.pathname).replace(/^[/\\]+/,'');

  const full = path.join(PUBLIC,file);

  if (!full.startsWith(PUBLIC)) {
    return send(res,403,{error:'Forbidden'});
  }

  fs.readFile(full,(err,buf) => {
    if (err) return send(res,404,{error:'Not found'});

    const ext = path.extname(full);
    const types = {
      '.html':'text/html; charset=utf-8',
      '.js':'text/javascript; charset=utf-8',
      '.webmanifest':'application/manifest+json',
      '.css':'text/css'
    };

    send(res,200,buf,types[ext] || 'application/octet-stream');
  });
});

server.listen(PORT,() => console.log(`Tennis Edge listening on ${PORT}`));
