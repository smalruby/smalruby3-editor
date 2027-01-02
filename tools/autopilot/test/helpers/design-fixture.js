'use strict';
/** design-fixture.js — 設計の検証（#6131）のテストで使う、作った例の記録と操作。 */
const { designStep } = require('../../src/design');
const { emptyForm } = require('../../src/design-answer');
const { criteriaDigest, renderVerification } = require('../../src/epic-verify');

const E = '無かった（探した言葉: 便り）';
const STORY = `## ストーリー

### S1 先生: 便りを出す

| 項目 | 内容 |
|---|---|
| だれが | 技術の先生 |
| いつ・どんな場面で | 授業の始まり |
| 何をする | 便りを押す |
| どう気づく | 画面の上に見える |
| 何がうれしい | 板書しなくてよい |
| うまくいかないとき | もう一度押せる |

生徒は関わらない: 先生だけの画面
`;
const FILES = { 'story.md': STORY, 'ops.md': '- w.press(): 押す', 'proto.mjs': 'proto', 'scenes.mjs': 'scenes' };
const storyPage = { stage: 'story', summary: 'まとめ', items: [{ id: 'T1', text: '先生が便りを出せる', earlier: E }],
    questions: [{ id: 'Q1', text: 'だれに見せますか', earlier: E, options: ['先生だけ', '生徒にも'], recommend: 0 }] };
const criteriaPage = { stage: 'criteria', summary: 'まとめ', questions: [],
    items: [{ id: 'A1', text: '題が出る', earlier: E, now: 'いまは出ない', gone: '無し', check: '開いて見る' }, { id: 'A2', text: '数が出る', earlier: E, now: '無い', gone: '無し', check: '数える' }],
    decided: [{ id: 'D1', text: '色は変えない', earlier: E }], samples: [{ id: 'S1', text: '一覧の画面', html: '<p>前の絵</p>' }] };

const must = (r) => { if (!r.ok) throw new Error(r.why); return r.rec; };
const start = (rec) => must(designStep(rec, { type: 'start', at: 2 }));
const asked = () => must(designStep(null, { type: 'ask', epic: 5, title: '題', at: 1 }));
const page = (rec, draft) => { const s = start(rec); return must(designStep(s, { type: 'result', run: s.run, stage: s.stage, draft, at: 3 })); };
/** 書いて、送る */
function answer(rec, o = {}) {
    const { rows, choices, free, next } = { ...emptyForm(rec.run), ...o };
    const seen = { rows, choices, free, next };
    return must(designStep(must(designStep(rec, { type: 'save', run: rec.run, patch: seen, at: 4 })), { type: 'answer', run: rec.run, seen, key: `k${rec.run}`, at: 4 }));
}
const pick = { choices: { Q1: { choice: 0, words: '' } } };
const atStory = () => page(asked(), storyPage);
const atCriteria = () => page(answer(atStory(), pick), criteriaPage);
const atVerify = () => answer(atCriteria());
/** 検証の 1 区切りが済む */
function work(rec, step, o = {}, files) {
    const s = start(rec);
    const mine = { spec: ['story.md', 'ops.md'], scenes: ['scenes.mjs'], proto: ['proto.mjs'], fix: [] }[step];
    return must(designStep(s, { type: 'work', run: s.run, step, work: o, files: files || Object.fromEntries(mine.map((k) => [k, FILES[k]])), at: 5 }));
}
function ran(rec, outcome) { const s = start(rec); return must(designStep(s, { type: 'ran', run: s.run, outcome, at: 6 })); }
const toRun = () => work(work(work(atVerify(), 'spec'), 'scenes'), 'proto');
const good = () => ({ ok: true, scenes: 4, passed: 4, bugs: 2, found: 2, open: 0, opens: [], failed: [], missed: [], problems: [], section: '## 試作での検証' });
/** 分解の前の検査（epic-verify check）を通る、本物の形の節の付いた合格 */
function passedOutcome(o = {}) {
    const result = { criteria: criteriaDigest(criteriaPage.items), scenes: 4, passed: 4, bugs: 2, found: 2, open: 0, covered: ['S1', 'A1', 'A2'], screen: {}, ...o };
    return { ...good(), section: renderVerification(result, ['S1', 'A1', 'A2'].map((id) => ({ id, scenes: 1, passed: 1, screen: result.screen[id] || '' }))) };
}
const bad = () => ({ ...good(), ok: false, passed: 3, failed: [{ name: '2 人で押す', why: '2 回出た' }], problems: ['試作に合わない場面がある（3 / 4）'] });

module.exports = { E, FILES, STORY, storyPage, criteriaPage, start, asked, page, answer: (rec, o) => answer(rec, rec.stage === 'story' ? { ...pick, ...o } : o), atStory, atCriteria, atVerify, work, ran, toRun, good, bad, passedOutcome };
