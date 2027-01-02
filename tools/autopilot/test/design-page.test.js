'use strict';
/** design-page.test.js — モニターの枠の中で開く相談のページの HTML（#6128・EPIC #6012 の G5・e3・D11・D34）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { renderDesignPage } = require('../src/design-page');
const { emptyForm } = require('../src/design-answer');
const { MONITOR_HTML } = require('../src/monitor');
const { scriptOf } = require('./helpers/page-script');

const E = '無かった（探した言葉: 便り）';
const EVIL = '</script><img src=x onerror=alert(1)>"';
const story = { stage: 'story', summary: `まとめ ${EVIL}`, items: [{ id: 'T1', text: `先生が ${EVIL}`, earlier: '1 画面に収める（2026-12-10・#3141）' }],
    questions: [{ id: 'Q1', text: 'だれに見せますか', earlier: E, options: [`先生だけ${EVIL}`, '生徒にも'], recommend: 1 }] };
const criteria = { stage: 'criteria', summary: 'まとめ', items: [{ id: 'G1', text: '題が出る', earlier: E, now: '出ない', gone: '無し', check: '開いて見る' }], questions: [],
    decided: [{ id: 'E1', text: '色は変えない', earlier: E }], samples: [{ id: 'S1', text: '一覧の画面', html: '<script>let a = "1" && 2;</script><p>動く</p>' }] };
const html = (page, o = {}) => renderDesignPage({ page, form: emptyForm(1), repo: 'o/r', ...o });
const count = (s, part) => s.split(part).length - 1;

test('G5: 項目ごとに［違う］と言葉の欄、質問に選択肢、「ほかに伝えたいこと」と［答えを送る］が 1 つ', () => {
    const h = html(story);
    assert.match(h, /ストーリー（相談のページ）[\s\S]*違うものだけ押し、言葉で足してください。[\s\S]*ほかに伝えたいこと[\s\S]*答えを送る[\s\S]*1 回押すと、AI が続きを始めます/);
    assert.deepStrictEqual([count(h, 'data-testid="design-wrong"'), count(h, 'data-testid="design-send"'), count(h, 'type="radio" name="c-Q1"')], [1, 1, 3]);
    assert.match(h, /生徒にも[^<]*<[^>]*>おすすめ/);
    assert.match(h, /どれでもない/);
    assert.match(h, /もう一度見る[\s\S]*合意して、次で考えてもらう/);
});

test('AI が書いた文は、どこに入ってもタグにならない。#番号は GitHub へのリンクになる', () => {
    const h = html(story, { form: { ...emptyForm(1), free: EVIL } });
    assert.ok(!h.includes('<img'));
    assert.strictEqual(count(h, '</script>'), 1);
    assert.match(h, /href="https:\/\/github\.com\/o\/r\/issues\/3141" target="_blank" rel="noopener"/);
});

test('見本と基準: 見本は、さらに中の枠（スクリプトだけ）で開く。基準には、いまの動き・消えるもの・確かめ方が付く', () => {
    const h = html(criteria);
    assert.match(h, /見本と受け入れ基準（相談のページ）[\s\S]*一覧の画面[\s\S]*題が出る[\s\S]*いまの動き[\s\S]*出ない[\s\S]*消えるもの[\s\S]*確かめ方[\s\S]*開いて見る[\s\S]*色は変えない/);
    assert.strictEqual(count(h, '<iframe'), 1);
    assert.match(h, /<iframe [^>]*sandbox="allow-scripts" [^>]*srcdoc="&lt;script&gt;let a = &quot;1&quot; &amp;&amp; 2;/);
    assert.strictEqual(count(h, 'data-testid="design-wrong"'), 3, '見本・基準・AI が決めたことのどれにも［違う］を押せる');
    assert.match(html({ ...criteria, samples: [], noSample: '画面は変わらない' }), /画面は変わらない/);
});

test('ページのスクリプトは読める形で、通信の口を使わない。色はモニターと同じ値', () => {
    const h = html(criteria, { theme: 'dark' });
    const js = scriptOf(h);
    assert.doesNotThrow(() => new vm.Script(js));
    assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|EventSource|WebSocket|localStorage/);
    assert.match(h, /<html lang="ja" data-theme="dark">/);
    assert.match(html(criteria, { theme: '"><b>' }), /<html lang="ja">/);
    for (const m of h.matchAll(/(--ap-[\w-]+): ?(#[0-9a-f]{6})/g)) assert.ok(MONITOR_HTML.includes(`${m[1]}:${m[2]}`), m[0]);
});

test('広げた見本は、枠の中を押したあとの Esc でも戻せる。変換中の Esc では戻さない', () => {
    const js = scriptOf(html(criteria));
    assert.match(js, /e\.key === 'Escape' && !e\.isComposing[^;]*'design:narrow'/);
});

// ---- 検証の段のページ（#6131・G8・D3・D38） ----
const changes = { stage: 'verify', kind: 'changes', summary: '検証で、ここが変わります。これでよいですか？', questions: [], items: [
    { id: 'C1', target: 'A1', text: `2 人のとき ${EVIL}`, before: `題が出る${EVIL}`, after: '題は 1 回だけ出る', goneBefore: '無し', gone: '2 回めの題', why: '2 回出てしまう', earlier: E },
    { id: 'C2', target: 'S1', text: '一覧の画面', before: '一覧の画面', htmlBefore: '<p>前の絵</p>', html: '<p>後の絵</p>', why: '題が減る', earlier: E },
    { id: 'C3', target: 'A2', text: '数をやめる', before: '数が出る', drop: true, why: '使わない', earlier: E }] };

test('変わった所のページ: 前と後を並べ、わけを添える。絵も前と後の 2 つの枠で見せる（G8）', () => {
    const h = html(changes);
    assert.match(h, /検証で変わる所（相談のページ）[\s\S]*これでよいですか？[\s\S]*合意した文[\s\S]*題が出る[\s\S]*直したあと[\s\S]*題は 1 回だけ出る[\s\S]*消えるもの[\s\S]*無し[\s\S]*2 回めの題[\s\S]*わけ[\s\S]*2 回出てしまう/);
    assert.match(h, /合意した絵[\s\S]*前の絵[\s\S]*直したあとの絵[\s\S]*後の絵/);
    assert.match(h, /数が出る[\s\S]*この項目をやめる/);
    assert.deepStrictEqual([count(h, '<iframe'), count(h, 'data-testid="design-wrong"'), count(h, 'sandbox="allow-scripts"')], [2, 3, 2]);
    assert.ok(!h.includes('<img'));
});

test('合格しなかったページ: 合わなかった所を並べ、何も書かずに送るとどうなるかを出す。［違う］は無い（D3・D38）', () => {
    const h = html({ stage: 'verify', kind: 'failed', summary: '何も書かずに送ると、もう 3 回まで試します', items: [], questions: [], failed: [`場面「2 人」: ${EVIL}`] });
    assert.match(h, /検証に合格しませんでした（相談のページ）[\s\S]*もう 3 回まで[\s\S]*場面「2 人」[\s\S]*答えを送る/);
    assert.deepStrictEqual([count(h, 'data-testid="design-wrong"'), h.includes('<img')], [0, false]);
    assert.doesNotMatch(h, /違うものだけ押し/);
    assert.match(scriptOf(h), /"kind":"failed"/);
});

test('公開しないことのページには、「違う」を押す案内も項目も出さず、言葉ごとの選びだけを出す（#6136・D39）', () => {
    const page = { stage: 'handoff', kind: 'private', summary: 'まとめ', items: [], hits: [], questions: [{ id: 'Q1', text: '「あ」を書いてよいですか', earlier: '無かった（探した言葉: あ）', options: ['「い」に言い換える', 'この言葉は出してよい'], recommend: 0 }] };
    const h = renderDesignPage({ page, form: { run: 1, rev: 0, rows: {}, choices: {}, free: '', next: 'again' }, repo: 'o/r' });
    assert.match(h, /公開しないことかもしれない言葉（相談のページ）[\s\S]*言葉ごとに選んでください[\s\S]*この言葉は出してよい/);
    assert.doesNotMatch(h, /違うものだけ押し|data-wrong="/);
});
