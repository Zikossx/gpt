#!/usr/bin/env node
/**
 * tv-playlist — serve a local folder of videos over the LAN and expose it
 * as an M3U playlist that IPTV / "Add TV Source" style TV apps can load.
 *
 * Usage:
 *   node tools/tv-playlist.js "/path/to/season/folder" [--port 8080] [--name "The Manipulated"]
 *
 * Then paste the printed playlist URL into the TV app's "PlayList URL" field.
 * Requires nothing but Node itself. Supports HTTP Range requests, so seeking
 * and fast-forward work in the player.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const VIDEO_EXT = new Set(['.mp4', '.mkv', '.m4v', '.mov', '.avi', '.ts', '.m2ts', '.webm', '.mpg', '.mpeg', '.wmv', '.flv']);

const MIME = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.ts': 'video/mp2t',
  '.m2ts': 'video/mp2t',
  '.webm': 'video/webm',
  '.mpg': 'video/mpeg',
  '.mpeg': 'video/mpeg',
  '.wmv': 'video/x-ms-wmv',
  '.flv': 'video/x-flv',
  '.srt': 'application/x-subrip',
  '.vtt': 'text/vtt',
  '.ass': 'text/plain',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

function parseArgs(argv) {
  const opts = { dir: null, port: 8080, name: null, host: null, base: null, write: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' || a === '-p') opts.port = Number(argv[++i]);
    else if (a === '--name' || a === '-n') opts.name = argv[++i];
    else if (a === '--host') opts.host = argv[++i];
    else if (a === '--base' || a === '-b') opts.base = argv[++i].replace(/\/+$/, '');
    else if (a === '--write' || a === '-w') opts.write = argv[++i];
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (!opts.dir) opts.dir = a;
  }
  return opts;
}

function lanAddress() {
  const preferred = ['en0', 'en1', 'eth0', 'wlan0'];
  const ifaces = os.networkInterfaces();
  const names = [...preferred.filter((n) => ifaces[n]), ...Object.keys(ifaces).filter((n) => !preferred.includes(n))];
  for (const name of names) {
    for (const addr of ifaces[name] || []) {
      if (addr.family === 'IPv4' && !addr.internal) return addr.address;
    }
  }
  return '127.0.0.1';
}

/** Walk the folder and collect video files, relative to root. */
function collect(root, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const childRel = rel ? path.join(rel, entry.name) : entry.name;
    if (entry.isDirectory()) out.push(...collect(root, childRel));
    else if (VIDEO_EXT.has(path.extname(entry.name).toLowerCase())) out.push(childRel);
  }
  return out;
}

/** Sort by season/episode when we can detect it, otherwise naturally by name. */
function episodeKey(relPath) {
  const base = path.basename(relPath);
  let m = base.match(/[Ss](\d{1,2})[\s._-]*[Ee](\d{1,3})/);
  if (m) return [Number(m[1]), Number(m[2])];
  m = base.match(/(\d{1,2})x(\d{1,3})/);
  if (m) return [Number(m[1]), Number(m[2])];
  m = base.match(/(?:^|[\s._-])[Ee]?[Pp](?:art|isode)?[\s._-]*(\d{1,3})(?:[\s._-]|$)/);
  if (m) return [0, Number(m[1])];
  return [Infinity, Infinity];
}

function sortEpisodes(files) {
  return files.sort((a, b) => {
    const [sa, ea] = episodeKey(a);
    const [sb, eb] = episodeKey(b);
    if (sa !== sb) return sa - sb;
    if (ea !== eb) return ea - eb;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });
}

/** Human label for the player's channel list: "S01E03 - Episode Title". */
function label(relPath) {
  const base = path.basename(relPath, path.extname(relPath));
  const [season, ep] = episodeKey(relPath);
  const cleaned = base
    .replace(/\b(1080p|720p|2160p|480p|4k|web[-.]?dl|webrip|web|bluray|bdrip|hdtv|x264|x265|h\.?264|h\.?265|hevc|aac\d?(\.\d)?|ac3|ddp?5\.1|dts|10bit|amzn|nf|hmax|dsnp|repack|proper|internal)\b/gi, ' ')
    .replace(/[._]+/g, ' ')
    .replace(/-\s*[A-Za-z0-9]+\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (Number.isFinite(season) && Number.isFinite(ep)) {
    const tag = season > 0
      ? `S${String(season).padStart(2, '0')}E${String(ep).padStart(2, '0')}`
      : `E${String(ep).padStart(2, '0')}`;
    const rest = cleaned.replace(new RegExp(`^.*?${tag}\\s*`, 'i'), '').trim();
    return rest ? `${tag} - ${rest}` : tag;
  }
  return cleaned || base;
}

function encodePath(relPath) {
  return relPath.split(path.sep).map(encodeURIComponent).join('/');
}

function buildM3U(files, base, groupName, prefix = '/media') {
  const lines = ['#EXTM3U'];
  for (const file of files) {
    const title = label(file);
    lines.push(`#EXTINF:-1 tvg-name="${title}" group-title="${groupName}",${title}`);
    lines.push(`${base}${prefix}/${encodePath(file)}`);
  }
  return lines.join('\n') + '\n';
}

function serveFile(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('Not found');
  }
  if (!stat.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('Not found');
  }

  const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes' };
  const range = req.headers.range;

  // Range support is what makes seeking work on the TV player.
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      let start = m[1] === '' ? null : Number(m[1]);
      let end = m[2] === '' ? null : Number(m[2]);
      if (start === null && end !== null) {
        start = Math.max(0, stat.size - end); // suffix range
        end = stat.size - 1;
      } else {
        if (start === null) start = 0;
        if (end === null || end >= stat.size) end = stat.size - 1;
      }
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
      headers['Content-Length'] = end - start + 1;
      res.writeHead(206, headers);
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
  }

  headers['Content-Length'] = stat.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  return fs.createReadStream(filePath).pipe(res);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.dir) {
    console.log('Usage:');
    console.log('  Serve over your LAN:');
    console.log('    node tools/tv-playlist.js "/path/to/folder" [--port 8080] [--name "Show Name"]');
    console.log('');
    console.log('  Generate a playlist for files already hosted elsewhere (no server run):');
    console.log('    node tools/tv-playlist.js "/path/to/folder" --base https://media.example.com --write playlist.m3u');
    console.log('');
    console.log('Options:');
    console.log('  --port, -p   Port to listen on (default 8080)');
    console.log('  --name, -n   Group name shown in the TV app (default: folder name)');
    console.log('  --host       Override the auto-detected LAN IP');
    console.log('  --base, -b   Public URL prefix where the files are hosted');
    console.log('  --write, -w  Write the playlist to this file and exit (no server)');
    process.exit(opts.help ? 0 : 1);
  }

  const root = path.resolve(opts.dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error(`Not a folder: ${root}`);
    process.exit(1);
  }

  const groupName = opts.name || path.basename(root);

  // Offline mode: the files live on some other host (object storage, a VPS,
  // a NAS), so just emit a playlist pointing at them and exit.
  if (opts.write || opts.base) {
    if (!opts.base) {
      console.error('--write needs --base <url> so the playlist knows where the files are hosted.');
      process.exit(1);
    }
    const files = sortEpisodes(collect(root));
    if (!files.length) {
      console.error(`No video files found under ${root}`);
      process.exit(1);
    }
    const body = buildM3U(files, opts.base, groupName, '');
    if (opts.write) {
      fs.writeFileSync(opts.write, body);
      console.log(`Wrote ${files.length} entrie(s) to ${path.resolve(opts.write)}`);
      console.log('Upload these files to your host, keeping the same names and folder layout:');
      for (const f of files) console.log(`  ${f}`);
      console.log(`\nThen upload the playlist too, and give the TV app its URL.`);
    } else {
      process.stdout.write(body);
    }
    return;
  }

  const host = opts.host || lanAddress();
  const base = `http://${host}:${opts.port}`;

  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain' });
      return res.end('Method not allowed');
    }

    const url = new URL(req.url, base);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/' || pathname === '/playlist.m3u' || pathname === '/playlist.m3u8') {
      const files = sortEpisodes(collect(root));
      const body = buildM3U(files, base, groupName);
      res.writeHead(200, {
        'Content-Type': 'audio/x-mpegurl',
        'Content-Length': Buffer.byteLength(body),
        'Content-Disposition': 'inline; filename="playlist.m3u"',
      });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }

    if (pathname.startsWith('/media/')) {
      const target = path.resolve(root, '.' + pathname.slice('/media'.length));
      // Refuse anything that escapes the served folder.
      if (target !== root && !target.startsWith(root + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        return res.end('Forbidden');
      }
      return serveFile(req, res, target);
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });

  server.listen(opts.port, '0.0.0.0', () => {
    const files = sortEpisodes(collect(root));
    console.log(`\nServing: ${root}`);
    console.log(`Found ${files.length} video file(s):`);
    for (const f of files) console.log(`  ${label(f)}   (${f})`);
    console.log(`\n=====================================================`);
    console.log(`  Paste this into the TV app's "PlayList URL":`);
    console.log(`  ${base}/playlist.m3u`);
    console.log(`=====================================================`);
    console.log(`\nKeep this Mac awake and on the same Wi-Fi as the TV.`);
    console.log(`Press Ctrl+C to stop.\n`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`Port ${opts.port} is already in use — try --port 8081`);
    else console.error(err.message);
    process.exit(1);
  });
}

main();
