'use strict';
const test = require('node:test');
const assert = require('node:assert');

const { depsDriftStatus, depsDriftKey, DEPS_FIX_STEPS } = require('../src/deps-drift');

const lock = (pkgs) => ({ packages: { '': { name: 'root' }, ...pkgs } });

test('depsDriftStatus: 入っている版が lock と同じなら drift=false で札を出さない', () => {
    const l = lock({ 'node_modules/a': { version: '1.0.0' } });
    const s = depsDriftStatus({ installed: l, lock: l, checkedAt: 10, ref: 'origin/develop' });
    assert.strictEqual(s.drift, false);
    assert.strictEqual(s.count, 0);
    assert.strictEqual(s.checkedAt, 10);
    assert.strictEqual(s.error, null);
});

test('depsDriftStatus: 版が違えば drift=true・件数・理由（先頭だけ）・札の文字を返す', () => {
    const installed = lock({ 'node_modules/@ruby/prism': { version: '1.9.0' } });
    const want = lock({ 'node_modules/@ruby/prism': { version: '2.2.0' }, 'node_modules/b': { version: '1.0.0' } });
    const s = depsDriftStatus({ installed, lock: want, checkedAt: 20, ref: 'origin/develop' });
    assert.strictEqual(s.drift, true);
    assert.strictEqual(s.count, 2);
    assert.ok(s.reasons.some((r) => /@ruby\/prism: 1\.9\.0 != 2\.2\.0/.test(r)));
    assert.match(s.label, /依存のずれ（2 件）/);
    assert.match(s.title, /origin\/develop/);
    assert.deepStrictEqual(s.steps, DEPS_FIX_STEPS);
});

test('depsDriftStatus: 理由は 10 件までに切る（件数は全部）', () => {
    const want = {};
    for (let i = 0; i < 15; i++) want[`node_modules/p${i}`] = { version: '1.0.0' };
    const s = depsDriftStatus({ installed: lock({}), lock: lock(want), checkedAt: 1 });
    assert.strictEqual(s.count, 15);
    assert.strictEqual(s.reasons.length, 10);
});

test('depsDriftStatus: node_modules が無い（installed=null）のは、ずれとして扱う', () => {
    const s = depsDriftStatus({ installed: null, lock: lock({ 'node_modules/a': { version: '1.0.0' } }), checkedAt: 1 });
    assert.strictEqual(s.drift, true);
    assert.match(s.reasons[0], /node_modules/);
});

test('depsDriftStatus: lock が読めない（lock=null）のは error にして札を出さない', () => {
    const s = depsDriftStatus({ installed: lock({}), lock: null, checkedAt: 1, error: 'no lock' });
    assert.strictEqual(s.drift, false);
    assert.strictEqual(s.error, 'no lock');
});

test('DEPS_FIX_STEPS: 同時に走らせないことと npm ci を 1 回流すことを書く（自動では流さない）', () => {
    const text = DEPS_FIX_STEPS.join('\n');
    assert.match(text, /npm ci/);
    assert.match(text, /同時に走らせない|走っていない/);
    // npm ci は /app の作業ツリーの lock で入れるので、/app が origin/develop より古いと札は消えない（PR #4163 のレビュー M1）
    const pull = DEPS_FIX_STEPS.findIndex((t) => /git pull/.test(t));
    const ci = DEPS_FIX_STEPS.findIndex((t) => /で npm ci を 1 回流す/.test(t));
    assert.ok(pull >= 0 && pull < ci, '/app の lock を origin/develop にそろえる手順が npm ci より前にある');
    assert.match(DEPS_FIX_STEPS[pull], /origin\/develop -- package-lock\.json/);
});

test('depsDriftKey: lock の blob と入っている版の更新時刻が同じなら同じ鍵（比べ直さない）', () => {
    assert.strictEqual(depsDriftKey('abc', 5), depsDriftKey('abc', 5));
    assert.notStrictEqual(depsDriftKey('abc', 5), depsDriftKey('abd', 5));
    assert.notStrictEqual(depsDriftKey('abc', 5), depsDriftKey('abc', 6));
    assert.strictEqual(depsDriftKey(null, 5), null);
});

test('モニター: 下の帯に依存のずれの札があり、depsDrift を描く（#4088）', () => {
    const { MONITOR_HTML } = require('../src/monitor');
    assert.match(MONITOR_HTML, /id="depsbadge"/);
    assert.match(MONITOR_HTML, /d\.depsDrift/);
    assert.match(MONITOR_HTML, /openDepsModal/);
    // 更新のモーダルを借りるので、見出しを開くたびに替える（PR #4163 のレビュー FYI1）
    assert.match(MONITOR_HTML, /id="updtitle"/);
    assert.match(MONITOR_HTML, /updtitle'\)\.textContent = '📦 依存のずれ'/);
    assert.match(MONITOR_HTML, /updtitle'\)\.textContent = '⬆️ autopilot の更新'/);
});
