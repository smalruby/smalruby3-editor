'use strict';
/** bin/devc が、スマホの入口の中継（#6123）をホスト用の clone から起動し、自分のものだけを止めること。docker は偽物。 */
const test = require('node:test');
const assert = require('node:assert/strict'); // 緩い deepEqual は、物と null を同じとみなすことがある
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DEVC = path.join(__dirname, '..', '..', '..', 'bin', 'devc');

test('bin/devc phone: 起動し直しても 1 つ。status で見え、stop で止まる。共有の checkout のコードは動かさない', (t) => {
    const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devc-phone-')));
    const host = path.join(top, 'host');
    const put = (file, text, mode) => {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text, { mode });
    };
    const main = (mark) => `require('fs').appendFileSync(${JSON.stringify(path.join(top, 'ran'))}, '${mark}\\n');`
        + "process.stderr.write('「スマホの入口」: http://localhost:8790/\\n'); setInterval(() => {}, 1000);";
    put(path.join(host, 'bin', 'devc'), fs.readFileSync(DEVC), 0o755);
    put(path.join(host, 'tools/autopilot/phone-gate/main.js'), main('host'));
    put(path.join(top, 'smalruby3-editor/tools/autopilot/phone-gate/main.js'), main('shared'));
    fs.mkdirSync(path.join(top, 'smalruby3-editor/.devcontainer'));
    put(path.join(top, 'path/docker'), '#!/bin/sh\nexit 0\n', 0o755);
    const env = { ...process.env, HOME: path.join(top, 'home'), PATH: `${path.join(top, 'path')}:${process.env.PATH}`, NODE_OPTIONS: '' };
    const devc = (cmd, more = {}) => spawnSync('bash', [path.join(host, 'bin/devc'), cmd], { encoding: 'utf8', env: { ...env, ...more } });
    t.after(() => { devc('stop'); fs.rmSync(top, { recursive: true, force: true }); });

    assert.match(devc('status').stdout, /phone\tstopped/);
    assert.equal(devc('phone', { DEVC_PHONE: 'off' }).status, 0);
    assert.equal(fs.existsSync(path.join(top, 'ran')), false);
    assert.match(devc('phone').stdout, /http:\/\/localhost:8790\//);
    assert.match(devc('phone').stdout, /中継を止めた/);
    assert.match(devc('status').stdout, /phone\trunning/);
    assert.equal(fs.readFileSync(path.join(top, 'ran'), 'utf8'), 'host\nhost\n');
    assert.equal(devc('stop').status, 0);
    assert.match(devc('status').stdout, /phone\tstopped/);

    put(path.join(host, 'tools/autopilot/phone-gate/main.js'), 'process.exit(1)');
    const broken = devc('phone');
    assert.equal(broken.status, 0, '起動できなくても、開発のコンテナは止めない');
    assert.match(broken.stderr, /警告/);
});
