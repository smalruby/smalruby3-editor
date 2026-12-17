// node --test scripts/devc-tunnel.test.mjs
// tools/devc-tunnel.mjs（docker exec 1 本でホストとコンテナのポートをつなぐ）を検査する。
// 本物の docker の代わりに、`docker exec -i <c> <cmd...>` を手元で <cmd...> として動かす偽の docker を
// PATH の先頭に置く。コンテナの側も同じマシンで動くので、ポートは両側で別の番号にする。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chmodSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TUNNEL = path.join(ROOT, 'tools', 'devc-tunnel.mjs');

const freePort = () =>
    new Promise((resolve) => {
        const s = net.createServer().listen(0, '127.0.0.1', () => {
            const {port} = s.address();
            s.close(() => resolve(port));
        });
    });

const listen = (handler) =>
    new Promise((resolve) => {
        const s = http.createServer(handler).listen(0, '127.0.0.1', () => resolve(s));
    });

const get = (port, body) =>
    new Promise((resolve, reject) => {
        const req = http.request({host: '127.0.0.1', port, method: body ? 'POST' : 'GET', path: '/'}, (res) => {
            let s = '';
            res.on('data', (d) => (s += d));
            res.on('end', () => resolve(s));
        });
        req.on('error', reject);
        req.end(body);
    });

const retry = async (fn, tries = 50) => {
    for (let i = 0; ; i++) {
        try {
            return await fn();
        } catch (e) {
            if (i >= tries) throw e;
            await new Promise((r) => setTimeout(r, 100));
        }
    }
};

const echoServer = () =>
    listen((q, r) => {
        let n = 0;
        q.on('data', (d) => (n += d.length));
        q.on('end', () => r.end(`got ${n}`));
    });

const startTunnel = (args) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-tunnel-'));
    const docker = path.join(dir, 'docker');
    // exec -i <container> <cmd...> だけを受ける
    writeFileSync(docker, '#!/bin/sh\n[ "$1" = exec ] || exit 1\nshift; shift; shift\nexec "$@"\n');
    chmodSync(docker, 0o755);
    const child = spawn(process.execPath, [TUNNEL, '--container', 'c-test', ...args], {
        env: {...process.env, PATH: `${dir}:${process.env.PATH}`},
        stdio: ['ignore', 'ignore', 'pipe'],
    });
    let log = '';
    child.stderr.on('data', (d) => (log += d));
    return {
        child,
        log: () => log,
        stop: () => {
            child.kill();
            rmSync(dir, {recursive: true, force: true});
        },
    };
};

test('-L forwards a host port to the container port, with large bodies and many connections', async () => {
    const server = await echoServer();
    const hostPort = await freePort();
    const t = startTunnel(['-L', `${hostPort}:${server.address().port}`]);
    try {
        assert.equal(await retry(() => get(hostPort)), 'got 0');
        assert.equal(await get(hostPort, Buffer.alloc(3_000_000, 1)), 'got 3000000');
        const all = await Promise.all(Array.from({length: 30}, () => get(hostPort, 'abc')));
        assert.deepEqual(new Set(all), new Set(['got 3']));
    } finally {
        t.stop();
        server.close();
    }
});

test('-R forwards a container port to a host port, including a long stream', async () => {
    const server = await listen((q, r) => {
        r.writeHead(200, {'content-type': 'text/event-stream'});
        let i = 0;
        const timer = setInterval(() => {
            r.write(`data: ${i}\n\n`);
            if (++i === 3) {
                clearInterval(timer);
                r.end();
            }
        }, 100);
    });
    const containerPort = await freePort();
    const t = startTunnel(['-R', `${containerPort}:${server.address().port}`]);
    try {
        const out = await retry(() => get(containerPort));
        assert.equal(out, 'data: 0\n\ndata: 1\n\ndata: 2\n\n');
    } finally {
        t.stop();
        server.close();
    }
});

test('the listening ports are on 127.0.0.1 only', async () => {
    const server = await echoServer();
    const hostPort = await freePort();
    const t = startTunnel(['-L', `${hostPort}:${server.address().port}`]);
    try {
        await retry(() => get(hostPort));
        assert.match(t.log(), new RegExp(`listening on 127\\.0\\.0\\.1:${hostPort} `));
    } finally {
        t.stop();
        server.close();
    }
});

test('it refuses bad arguments', async () => {
    const t = startTunnel(['-L', 'not-a-port']);
    const code = await new Promise((r) => t.child.on('exit', r));
    t.stop();
    assert.notEqual(code, 0);
});

test('the host refuses to open a port that was not given with -R (the container is not trusted)', async () => {
    let reached = false;
    const secret = await listen((q, r) => {
        reached = true;
        r.end('secret');
    });
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-tunnel-'));
    // A hostile container side: ask the host to open the secret port, then report what came back.
    const evil = path.join(dir, 'evil.mjs');
    writeFileSync(
        evil,
        `const port = ${secret.address().port};
const f = Buffer.alloc(11); f.writeUInt8(1, 0); f.writeUInt32BE(1, 1); f.writeUInt32BE(2, 5); f.writeUInt16BE(port, 9);
process.stdout.write(f);
let got = Buffer.alloc(0);
process.stdin.on('data', (d) => { got = Buffer.concat([got, d]); });
setTimeout(() => { process.stderr.write('REPLY ' + got.toString('hex') + '\\n'); process.exit(0); }, 1000);
`,
    );
    const docker = path.join(dir, 'docker');
    writeFileSync(docker, `#!/bin/sh\nexec "${process.execPath}" "${evil}"\n`);
    chmodSync(docker, 0o755);
    const allowed = await freePort();
    const child = spawn(process.execPath, [TUNNEL, '--container', 'c-test', '-R', `${allowed}`], {
        env: {...process.env, PATH: `${dir}:${process.env.PATH}`},
        stdio: ['ignore', 'ignore', 'pipe'],
    });
    let log = '';
    child.stderr.on('data', (d) => (log += d));
    try {
        await retry(() => (/REPLY /.test(log) ? Promise.resolve() : Promise.reject(new Error('wait'))), 40);
        assert.match(log, /refused to open port/);
        // the host answers with CLOSE (type 3) for id 1
        assert.match(log, /REPLY 030000000100000000/);
        assert.equal(reached, false);
    } finally {
        child.kill();
        rmSync(dir, {recursive: true, force: true});
        secret.close();
    }
});

test('the host drops the stream when the container announces a frame larger than 1 MiB', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-tunnel-'));
    const evil = path.join(dir, 'evil.mjs');
    writeFileSync(
        evil,
        `const f = Buffer.alloc(9); f.writeUInt8(2, 0); f.writeUInt32BE(1, 1); f.writeUInt32BE(0xffffffff, 5);
process.stdout.write(f);
process.stdout.write(Buffer.alloc(65536));
setInterval(() => {}, 1000);
`,
    );
    const docker = path.join(dir, 'docker');
    writeFileSync(docker, `#!/bin/sh\nexec "${process.execPath}" "${evil}"\n`);
    chmodSync(docker, 0o755);
    const child = spawn(process.execPath, [TUNNEL, '--container', 'c-test', '-R', `${await freePort()}`], {
        env: {...process.env, PATH: `${dir}:${process.env.PATH}`},
        stdio: ['ignore', 'ignore', 'pipe'],
    });
    let log = '';
    child.stderr.on('data', (d) => (log += d));
    try {
        await retry(() => (/reconnecting/.test(log) ? Promise.resolve() : Promise.reject(new Error('wait'))), 40);
        assert.match(log, /frame too large \(4294967295 bytes\)/);
    } finally {
        child.kill();
        rmSync(dir, {recursive: true, force: true});
    }
});
