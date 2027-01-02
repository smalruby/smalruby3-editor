'use strict';
// 状態ファイルの置き場: コンテナを作り直しても、モニターの質問・確認ページの URL・人間の一時停止を失わない。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { stateDir, migrateStateDir } = require('../src/current-status-job');
const { createAnswerStore } = require('../src/monitor-answers');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ap-state-'));

test('stateDir: 既定は checkout の tmp/autopilot-state（コンテナだけのホームに置かない）。env が勝つ', () => {
    assert.equal(stateDir({}), path.join(__dirname, '..', '..', '..', 'tmp', 'autopilot-state'));
    assert.equal(stateDir({ AUTOPILOT_STATE_DIR: '/x' }), '/x');
});

test('migrateStateDir: 前の置き場の記録を写し、質問がそのまま読める。settings.json は写さない', () => {
    const root = tmp();
    const from = path.join(root, 'home');
    const to = path.join(root, 'tmp', 'autopilot-state');
    fs.mkdirSync(from);
    createAnswerStore({ file: path.join(from, 'monitor-answers.json') })
        .setQuestions(5213, { round: 1, questions: [{ id: 'q1', text: 't', options: [] }] });
    fs.writeFileSync(path.join(from, 'human-pause-8787.json'), '{}');
    fs.writeFileSync(path.join(from, 'settings.json'), '{}');
    assert.deepEqual(migrateStateDir({ from, to }).sort(), ['human-pause-8787.json', 'monitor-answers-delivered.json', 'monitor-answers.json']);
    assert.deepEqual(createAnswerStore({ file: path.join(to, 'monitor-answers.json') }).issues(), [5213]);
    assert.ok(!fs.existsSync(path.join(to, 'settings.json')));
    assert.ok(fs.existsSync(path.join(from, 'monitor-answers.json'))); // 前の置き場は消さない
    fs.rmSync(root, { recursive: true, force: true });
});

test('migrateStateDir: 写すのは 1 回だけ（再開して消した一時停止を、次の起動で戻さない）', () => {
    const root = tmp();
    const from = path.join(root, 'home');
    const to = path.join(root, 'state');
    fs.mkdirSync(from);
    fs.writeFileSync(path.join(from, 'human-pause-8787.json'), '{}');
    migrateStateDir({ from, to });
    fs.rmSync(path.join(to, 'human-pause-8787.json'));
    assert.deepEqual(migrateStateDir({ from, to }), []);
    assert.ok(!fs.existsSync(path.join(to, 'human-pause-8787.json')));
    fs.rmSync(root, { recursive: true, force: true });
});

test('migrateStateDir: 前の置き場が無い・env で場所を決めたときは何もしない', () => {
    const root = tmp();
    const to = path.join(root, 'state');
    assert.deepEqual(migrateStateDir({ from: path.join(root, 'none'), to }), []);
    assert.deepEqual(migrateStateDir({ from: root, to, env: { AUTOPILOT_STATE_DIR: to } }), []);
    assert.ok(!fs.existsSync(to));
    fs.rmSync(root, { recursive: true, force: true });
});
