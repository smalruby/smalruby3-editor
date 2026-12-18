// node --test scripts/devc-push-files.test.mjs
// tools/devc-push-files.mjs（ホストに書かれたファイルを docker exec でコンテナへ写す）を検査する。
// 本物の docker の代わりに、`docker ps` には偽のコンテナの id を返し、`docker exec -i <c> <cmd...>` を
// 手元で <cmd...> として動かす偽の docker を PATH の先頭に置く。--to には一時ディレクトリを渡す。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {safeRelative} from '../tools/devc-push-files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUSH = path.join(ROOT, 'tools', 'devc-push-files.mjs');

const waitFor = async (check, ms = 10000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        if (check()) return true;
        await new Promise((r) => setTimeout(r, 100));
    }
    return false;
};

const setup = (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'devc-push-'));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const bin = path.join(dir, 'bin');
    const from = path.join(dir, 'from');
    const to = path.join(dir, 'to');
    mkdirSync(bin);
    mkdirSync(from);
    const docker = path.join(bin, 'docker');
    writeFileSync(
        docker,
        '#!/bin/sh\n' +
            'if [ "$1" = ps ]; then echo fakecid; exit 0; fi\n' +
            '[ "$1" = exec ] || exit 1\n' +
            '[ "$3" = fakecid ] || exit 1\n' +
            'shift; shift; shift\nexec "$@"\n',
    );
    chmodSync(docker, 0o755);
    const start = () => {
        const child = spawn(process.execPath, [PUSH, '--workspace-folder', dir, '--from', from, '--to', to], {
            env: {...process.env, PATH: `${bin}:${process.env.PATH}`},
            stdio: ['ignore', 'ignore', 'pipe'],
        });
        let log = '';
        child.stderr.on('data', (d) => (log += d));
        t.after(() => child.kill());
        return {child, log: () => log};
    };
    return {dir, from, to, start};
};

test('safeRelative: 普通の名前だけを通す', () => {
    assert.equal(safeRelative('page-2026-12-18.png'), true);
    assert.equal(safeRelative(path.join('sub', 'a.yml')), true);
    assert.equal(safeRelative(path.join('..', 'a.png')), false);
    assert.equal(safeRelative('a b.png'), false);
    assert.equal(safeRelative('$(x).png'), false);
    assert.equal(safeRelative(''), false);
});

test('書かれたファイルを、同じ相対パスでコンテナ側へ写す', async (t) => {
    const {from, to, start} = setup(t);
    const p = start();
    writeFileSync(path.join(from, 'shot.png'), 'PNG-1');
    mkdirSync(path.join(from, 'sub'));
    writeFileSync(path.join(from, 'sub', 'page.yml'), 'yaml');
    assert.ok(await waitFor(() => existsSync(path.join(to, 'sub', 'page.yml'))), p.log());
    assert.ok(await waitFor(() => existsSync(path.join(to, 'shot.png'))), p.log());
    assert.equal(readFileSync(path.join(to, 'shot.png'), 'utf8'), 'PNG-1');
    assert.equal(readFileSync(path.join(to, 'sub', 'page.yml'), 'utf8'), 'yaml');
    assert.equal(existsSync(path.join(to, 'shot.png.part')), false);

    // 書きかえたら、写し直す
    writeFileSync(path.join(from, 'shot.png'), 'PNG-2-longer');
    assert.ok(
        await waitFor(() => readFileSync(path.join(to, 'shot.png'), 'utf8') === 'PNG-2-longer'),
        p.log(),
    );
});

test('シンボリックリンクと、変わった名前のファイルは写さない', async (t) => {
    const {dir, from, to, start} = setup(t);
    const secret = path.join(dir, 'secret.txt');
    writeFileSync(secret, 'SECRET');
    symlinkSync(secret, path.join(from, 'link.png'));
    writeFileSync(path.join(from, 'bad name.png'), 'x');
    const p = start();
    writeFileSync(path.join(from, 'ok.png'), 'ok');
    assert.ok(await waitFor(() => existsSync(path.join(to, 'ok.png'))), p.log());
    // ok.png が写るまでに 2 回以上走査しているので、ほかのものはもう判断済み
    assert.equal(existsSync(path.join(to, 'link.png')), false);
    assert.equal(existsSync(path.join(to, 'bad name.png')), false);
    assert.match(p.log(), /skipped \(unsafe name\)/);
});

test('引数が足りないと止まる', async () => {
    const child = spawn(process.execPath, [PUSH, '--from', '/nonexistent'], {stdio: ['ignore', 'ignore', 'pipe']});
    const code = await new Promise((r) => child.on('exit', r));
    assert.equal(code, 2);
});
