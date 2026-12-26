'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const prompt = fs.readFileSync(path.join(__dirname, '../prompts/autopilot-task.md'), 'utf8');

// 素の gh が失敗し、数が空のまま「済んだ」と報告したことがある（#5083）。どちらの決まりも消さない。
test('タスクの指示書: GitHub は読むだけのときも bin/bot-gh で呼ばせる', () => {
    assert.match(prompt, /読むだけのときも `bin\/bot-gh/);
});

test('タスクの指示書: 値を確かめてから結果を書かせ、取れなければ done にさせない', () => {
    const result = prompt.slice(prompt.indexOf('## 結果'));
    assert.match(result, /1 つにまとめない/);
    assert.match(result, /取れなかった値があれば `done` にしない/);
});
