#!/usr/bin/env node
// devc-tunnel: forward TCP ports between the host and a dev container over a
// single `docker exec -i` stream, without publishing ports and without ssh.
//
//   node devc-tunnel.mjs --workspace-folder <dir> [-L port]... [-R port]...
//   node devc-tunnel.mjs --container <id> ...
//
//   -L [hostPort:]port       host 127.0.0.1:hostPort -> container 127.0.0.1:port (dev server)
//   -R [containerPort:]port  container 127.0.0.1:containerPort -> host 127.0.0.1:port (host MCP)
//
// The container side is this same multiplexer, run with the container's node
// (`node -e`), so nothing is installed in the container. Everything listens on
// 127.0.0.1 only. When the container goes away (stop, recreate) the tunnel
// looks it up again by its devcontainer.local_folder label and reconnects.

import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';

// The multiplexer. Its source is also sent to the container, so it must not
// use anything from the enclosing module.
function mux(input, output, opts) {
  const net = opts.net;
  const OPEN = 1, DATA = 2, CLOSE = 3;
  const MAX_FRAME = 1024 * 1024;
  const socks = new Map();
  let nextId = opts.idBase;
  let paused = false;
  const log = (...a) => process.stderr.write(`[${opts.name}] ${a.join(' ')}\n`);

  function send(type, id, payload) {
    const head = Buffer.alloc(9);
    head.writeUInt8(type, 0);
    head.writeUInt32BE(id, 1);
    head.writeUInt32BE(payload ? payload.length : 0, 5);
    const ok = output.write(payload ? Buffer.concat([head, payload]) : head);
    if (!ok && !paused) {
      paused = true;
      for (const s of socks.values()) s.pause();
      output.once('drain', () => { paused = false; for (const s of socks.values()) s.resume(); });
    }
  }

  function attach(id, sock) {
    socks.set(id, sock);
    if (paused) sock.pause();
    sock.on('data', (d) => send(DATA, id, d));
    const done = () => {
      if (socks.delete(id)) send(CLOSE, id);
    };
    sock.on('end', done);
    sock.on('close', done);
    sock.on('error', () => sock.destroy());
  }

  function openTo(target, sock) {
    const id = nextId; nextId += 2;
    const p = Buffer.alloc(2); p.writeUInt16BE(target, 0);
    send(OPEN, id, p);
    attach(id, sock);
  }

  const servers = [];
  for (const { port, target } of opts.listen) {
    const srv = net.createServer((sock) => openTo(target, sock));
    srv.on('error', (e) => { log(`cannot listen on 127.0.0.1:${port}: ${e.code}`); process.exit(3); });
    srv.listen(port, '127.0.0.1', () => log(`listening on 127.0.0.1:${port} -> ${target}`));
    servers.push(srv);
  }

  let buf = Buffer.alloc(0);
  input.on('data', (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    while (buf.length >= 9) {
      const len = buf.readUInt32BE(5);
      // DATA frames carry one socket chunk (64 KiB or so). A hostile peer could
      // announce a huge length and keep sending, growing this buffer forever.
      if (len > MAX_FRAME) {
        log(`frame too large (${len} bytes); dropping the stream`);
        buf = Buffer.alloc(0);
        for (const s of socks.values()) s.destroy();
        socks.clear();
        opts.onBadPeer();
        return;
      }
      if (buf.length < 9 + len) break;
      const type = buf.readUInt8(0), id = buf.readUInt32BE(1);
      const payload = buf.subarray(9, 9 + len);
      buf = buf.subarray(9 + len);
      if (type === OPEN) {
        const port = payload.length >= 2 ? payload.readUInt16BE(0) : 0;
        // The peer may only open the ports this side was told to serve, and only
        // with fresh ids of the peer's parity. The container is assumed to be
        // hostile: without this, it could reach any port on the host's 127.0.0.1.
        if (!opts.allow.includes(port) || socks.has(id) || id % 2 === opts.idBase % 2) {
          log(`refused to open port ${port} (id ${id})`);
          send(CLOSE, id);
          continue;
        }
        const sock = net.connect(port, '127.0.0.1');
        attach(id, sock);
      } else if (type === DATA) {
        const s = socks.get(id);
        if (s) s.write(payload);
      } else if (type === CLOSE) {
        const s = socks.get(id);
        if (s) { socks.delete(id); s.end(); setTimeout(() => s.destroy(), 30000).unref(); }
      }
    }
  });

  return {
    openTo,
    closeAll() {
      for (const s of socks.values()) s.destroy();
      socks.clear();
    },
    stopListening() { for (const s of servers) s.close(); },
  };
}

const REMOTE = `
${mux.toString()}
const cfg = JSON.parse(process.argv[1]);
const m = mux(process.stdin, process.stdout, { net: require('node:net'), listen: cfg.listen, allow: cfg.allow, idBase: 1, name: 'container', onBadPeer: () => process.exit(1) });
process.stdin.on('end', () => process.exit(0));
process.stdout.on('error', () => process.exit(0));
`;

function parseArgs(argv) {
  const a = { L: [], R: [], container: '', folder: '' };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    const num = (x) => {
      const n = Number(x);
      if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`bad port: ${v}`);
      return n;
    };
    const port = () => {
      i++;
      const [a, b] = String(v).split(':');
      return b === undefined ? { port: num(a), target: num(a) } : { port: num(a), target: num(b) };
    };
    if (k === '-L') a.L.push(port());
    else if (k === '-R') a.R.push(port());
    else if (k === '--container') { a.container = v; i++; }
    else if (k === '--workspace-folder') { a.folder = path.resolve(v); i++; }
    else throw new Error(`unknown argument: ${k}`);
  }
  if (!a.container && !a.folder) throw new Error('give --workspace-folder or --container');
  if (!a.L.length && !a.R.length) throw new Error('give at least one -L or -R');
  return a;
}

function findContainer(a) {
  if (a.container) return a.container;
  const out = execFileSync('docker', ['ps', '-q', '--filter', `label=devcontainer.local_folder=${a.folder}`],
    { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  if (out.length > 1) throw new Error(`more than one running dev container for ${a.folder}: ${out.join(' ')}`);
  return out[0] || '';
}

const log = (...a) => process.stderr.write(`[host] ${a.join(' ')}\n`);
const args = parseArgs(process.argv.slice(2));

// Host side: -L listeners live for the whole run; connections are only
// accepted while a container stream is up.
let current = null; // { child, m }
const pendingWhileDown = (sock) => sock.destroy();

const hostServers = [];
function connect() {
  let cid;
  try { cid = findContainer(args); } catch (e) { log(e.message); }
  if (!cid) { log('no running container; retrying in 5s'); setTimeout(connect, 5000); return; }
  // The container side listens for -R and may open only the -L targets; the host
  // side may open only the -R targets (see the OPEN check in mux).
  const remoteCfg = { listen: args.R, allow: args.L.map((l) => l.target) };
  const child = spawn('docker', ['exec', '-i', cid, 'node', '-e', REMOTE, JSON.stringify(remoteCfg)],
    { stdio: ['pipe', 'pipe', 'inherit'] });
  const m = mux(child.stdout, child.stdin, { net, listen: [], allow: args.R.map((r) => r.target), idBase: 2, name: 'host', onBadPeer: () => child.kill() });
  current = { child, m };
  log(`connected to ${cid.slice(0, 12)}`);
  child.stdin.on('error', () => {});
  child.on('exit', (code) => {
    if (code === 3) { log('the container side could not listen; stopping'); process.exit(1); }
    log(`container stream ended (exit ${code}); reconnecting in 5s`);
    m.closeAll();
    current = null;
    setTimeout(connect, 5000);
  });
}

// -L listeners on the host hand each connection to the current stream.
for (const { port, target } of args.L) {
  const srv = net.createServer((sock) => {
    if (!current) return pendingWhileDown(sock);
    current.m.openTo(target, sock);
  });
  srv.on('error', (e) => { log(`cannot listen on 127.0.0.1:${port}: ${e.code}`); process.exit(1); });
  srv.listen(port, '127.0.0.1', () => log(`listening on 127.0.0.1:${port} -> container ${target}`));
  hostServers.push(srv);
}

process.on('SIGINT', () => { if (current) current.child.kill(); process.exit(0); });
process.on('SIGTERM', () => { if (current) current.child.kill(); process.exit(0); });
connect();
