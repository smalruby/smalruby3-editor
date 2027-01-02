'use strict';
/**
 * release-page-template.test.js — 確認ページのテンプレート（templates/release-check/template.html）の振る舞いを、
 * 小さな偽の DOM と偽の db の上でスクリプトを丸ごと動かして確かめる（#3625）。
 * - 判定のボタンを押しても観点のカードを畳まない（畳むのは「たたむ」だけ）
 * - メモを書いてから判定のボタンを押しても、保存のあとにスナップショットが届いても、読み直しても、メモが残る
 * - 画面を押すと、ページの中で大きく出す（Esc・外側・閉じる・左右で送る）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const rp = require('../src/release-page');
const rc = require('../src/release-check');

const TPL = fs.readFileSync(path.join(__dirname, '..', 'templates', 'release-check', 'template.html'), 'utf8');

// ---- 偽の DOM（テンプレートが使うものだけ） ----
class FakeNode {
    constructor(tag, doc) {
        this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc;
        this.childNodes = []; this.parentNode = null; this.dataset = {}; this.attrs = {};
        this.className = ''; this.id = ''; this.hidden = false; this.disabled = false; this.value = '';
        this._text = '';
        this.style = { setProperty() {} };
        const self = this;
        this.classList = {
            add(c) { const s = new Set(self.className.split(/\s+/).filter(Boolean)); s.add(c); self.className = [...s].join(' '); },
            remove(c) { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
            contains(c) { return self.className.split(/\s+/).includes(c); },
        };
    }
    get firstChild() { return this.childNodes[0] || null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this.childNodes.map((c) => c.textContent).join('') || this._text; }
    set textContent(v) { this.childNodes = []; this._text = v == null ? '' : String(v); }
    append(...xs) {
        for (const x of xs) {
            const n = typeof x === 'string' ? this.ownerDocument.createTextNode(x) : x;
            if (this._text && this.tagName !== '#TEXT') { const t = this.ownerDocument.createTextNode(this._text); t.parentNode = this; this.childNodes.push(t); this._text = ''; }
            n.parentNode = this; this.childNodes.push(n);
        }
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    scrollIntoView() {}
    // 絵は 200 × 100 で、左から 10・上から 20 の所にあることにする（#6077 の印の位置）
    getBoundingClientRect() { return { left: 10, top: 20, width: 200, height: 100 }; }
    focus() { this.ownerDocument.activeElement = this; }
    // ブラウザと同じく、押したものから親へ順に伝える（重ねた地の「外側を押したら閉じる」を確かめるため）
    click() { if (this.disabled) return; for (let n = this; n; n = n.parentNode) if (n.onclick) n.onclick({ target: this }); }
    *walk() { yield this; for (const c of this.childNodes) yield* c.walk(); }
}
function makeDocument() {
    const listeners = {};
    const doc = {
        title: '', activeElement: null,
        createElement: (t) => new FakeNode(t, doc),
        createTextNode: (t) => { const n = new FakeNode('#text', doc); n._text = String(t); return n; },
        addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
        hidden: false,
        dispatchVisibility(hidden) { doc.hidden = hidden; for (const fn of listeners.visibilitychange || []) fn({}); },
        dispatchKey(key) { for (const fn of listeners.keydown || []) fn({ key, preventDefault() {} }); },
        getElementById: (id) => { for (const n of doc.body.walk()) if (n.id === id) return n; return null; },
        querySelector: (sel) => {
            const m = sel.match(/^\[data-id="(.+)"\]$/);
            if (!m) throw new Error('unsupported selector ' + sel);
            for (const n of doc.body.walk()) if (n.dataset.id === m[1]) return n;
            return null;
        },
    };
    doc.body = new FakeNode('body', doc);
    for (const [id, cls, hidden] of [['bar', 'bar'], ['app', 'wrap'], ['viewer', 'viewer', true]]) {
        const d = new FakeNode('div', doc); d.id = id; d.className = cls; d.hidden = Boolean(hidden); doc.body.append(d);
    }
    return doc;
}
// ---- 偽の db（docs をメモリに持ち、スナップショットはテストが届ける） ----
function makeDb(initial = {}) {
    const store = JSON.parse(JSON.stringify(initial)); const subs = {}; const writes = [];
    const snap = (v) => ({ exists: v !== undefined, data: () => JSON.parse(JSON.stringify(v)), metadata: { hasPendingWrites: false, fromCache: false } });
    return {
        store, writes,
        api: {
            doc: (name) => ({
                set: async (v) => { store[name] = JSON.parse(JSON.stringify(v)); writes.push(store[name]); },
                onSnapshot: (cb) => { (subs[name] = subs[name] || []).push(cb); },
            }),
        },
        emit(name, v = store[name]) { for (const cb of subs[name] || []) cb(snap(v)); },
    };
}
const tick = () => new Promise((r) => setImmediate(r));

async function openPage(data, db, clock = Date) {
    const doc = makeDocument(); const timers = [];
    const heard = {};
    const window = { matchMedia: () => ({ matches: true }), claude: { use: async () => db.api }, parent: db.parent, addEventListener: (t, fn) => { heard[t] = fn; } };
    const ctx = {
        document: doc, window, console, Date: clock, Promise, Object, Array, String, Number, Boolean, Set, Map, JSON, Math, RegExp, isNaN,
        encodeURIComponent,
        setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: (id) => { if (id) timers[id - 1] = null; },
    };
    const html = rp.renderReleasePageHtml(TPL, data);
    // テンプレートのスクリプトは 1 つだけ。正規表現で HTML を切らず、目印の位置で取り出す
    const open = '<script>';
    const from = html.indexOf(open);
    const to = html.indexOf('</script>', from);
    assert.ok(from >= 0 && to > from, 'template has one <script> block');
    const script = html.slice(from + open.length, to);
    vm.runInNewContext(script, ctx);
    await tick(); await tick();
    const page = {
        doc, db,
        hear: (data, source = db.parent) => heard.message({ source, data }),
        // 保存の時計を進める（scheduleSave の 1.2 秒）
        async flush() { const fns = timers.splice(0); for (const fn of fns) if (fn) await fn(); await tick(); },
        card(id) { return [...doc.getElementById('app').walk()].find((n) => n.dataset.testid === 'release-page-point' && n.dataset.id === id); },
        find(root, pred) { return [...root.walk()].find(pred); },
        buttons(root, label) { return [...root.walk()].filter((n) => n.tagName === 'BUTTON' && n.textContent === label); },
        textarea(id) { return page.find(page.card(id), (n) => n.tagName === 'TEXTAREA'); },
        type(id, v) { const t = page.textarea(id); t.value = v; t.oninput(); },
    };
    return page;
}

function personaData() {
    return {
        schema: rp.RELEASE_PAGE_SCHEMA, epic: 10, round: 3, title: 't', personaRound: true, aspects: rc.PERSONA_ASPECTS,
        points: [{ id: 'R1', title: '例題を動かせる' }, { id: 'R2', title: '行番号' }],
        decisions: [], answerDoc: 'answers/round-3', shotsDoc: 'shots/round-3',
    };
}
function round1Data() {
    return { ...personaData(), round: 1, personaRound: false, aspects: [], answerDoc: 'answers/round-1', shotsDoc: null };
}
function aspectButton(page, id, key, label) {
    const row = page.find(page.card(id), (n) => n.dataset.testid === 'release-page-aspect' && n.dataset.aspect === key);
    return page.buttons(row, label)[0];
}

test('テンプレート（ペルソナの回）: 3 つの観点に答えても、カードを畳まない。畳むのは「たたむ」だけ', async () => {
    const db = makeDb(); const page = await openPage(personaData(), db);
    db.emit('answers/round-3');
    for (const x of rc.PERSONA_ASPECTS) aspectButton(page, 'R1', x.key, '✅ OK').click();
    assert.ok(page.textarea('R1'), '判定のあともメモの欄が見えている（開いたまま）');
    assert.equal(page.buttons(page.card('R1'), 'たたむ').length, 1);
    page.buttons(page.card('R1'), 'たたむ')[0].click();
    assert.equal(page.textarea('R1'), undefined, '「たたむ」で畳む');
    assert.equal(page.buttons(page.card('R1'), '開く').length, 1);
});

test('テンプレート（1 回目の形）: OK / NG を押してもカードを畳まない', async () => {
    const db = makeDb(); const page = await openPage(round1Data(), db);
    db.emit('answers/round-1');
    page.buttons(page.card('R1'), '✅ OK')[0].click();
    assert.ok(page.textarea('R1'), 'OK のあとも開いたまま');
    page.buttons(page.card('R1'), '❌ NG')[0].click();
    assert.ok(page.textarea('R1'), 'NG に変えても開いたまま');
});

test('テンプレート: メモを書いてから判定のボタンを押しても、メモが残る（保存とスナップショットのあとも）', async () => {
    const db = makeDb(); const page = await openPage(personaData(), db);
    db.emit('answers/round-3');
    page.type('R1', '保存のボタンが分かりにくい');
    aspectButton(page, 'R1', 'function', '✅ OK').click();
    assert.equal(page.textarea('R1').value, '保存のボタンが分かりにくい', 'ボタンのあとの作り直しでも残る');
    await page.flush();
    const saved = db.store['answers/round-3'];
    assert.equal(saved.status, 'draft');
    assert.deepEqual(saved.results.find((r) => r.id === 'R1'), { id: 'R1', verdict: null, note: '保存のボタンが分かりにくい', aspects: { function: 'ok' } },
        '判定が決まる前の観点も、メモと途中の判定を下書きに残す');
    // 保存の前に届いた古いスナップショット（メモの無いもの）が、保存のあとに届いても上書きしない
    db.emit('answers/round-3', { schema: 1, round: 3, status: 'draft', results: [], decisions: [], comment: '', updatedAt: saved.updatedAt - 1 });
    db.emit('answers/round-3');
    aspectButton(page, 'R1', 'safety', '✅ OK').click();
    assert.equal(page.textarea('R1').value, '保存のボタンが分かりにくい');
    assert.equal(aspectButton(page, 'R1', 'function', '✅ OK').getAttribute('aria-pressed'), 'true', '押した判定も残る');
});

test('テンプレート: 人間が触ったあとでも、セッションの AI が写した新しい下書きは読み込み、次の保存で消さない', async () => {
    const db = makeDb(); const page = await openPage(personaData(), db);
    db.emit('answers/round-3');
    page.type('R1', 'ページで書いたメモ');
    await page.flush();
    const mine = db.store['answers/round-3'];
    // 人間がチャットで R2 に答え、AI が R1 のメモも残したまま下書きに写す（.claude/skills/release-check の 3 回目）
    const ai = JSON.parse(JSON.stringify(mine));
    ai.results.push({ id: 'R2', verdict: 'ok', note: 'チャットで OK', aspects: { function: 'ok', safety: 'ok', usability: 'ok' } });
    ai.updatedAt = mine.updatedAt + 1000;
    db.store['answers/round-3'] = ai; db.emit('answers/round-3');
    aspectButton(page, 'R1', 'function', '✅ OK').click();
    await page.flush();
    const after = db.store['answers/round-3'];
    assert.deepEqual(after.results.map((r) => [r.id, r.verdict, r.note]), [['R1', null, 'ページで書いたメモ'], ['R2', 'ok', 'チャットで OK']],
        'AI が写した R2 が、ページの次の保存のあとも残る');
});

test('テンプレート: 保存したあとに開き直しても、メモが残る（判定が決まる前のものも）', async () => {
    const db = makeDb(); const page = await openPage(personaData(), db);
    db.emit('answers/round-3');
    page.type('R1', '途中のメモ');
    aspectButton(page, 'R1', 'function', '❌ NG').click();
    page.type('R2', '判定の前のメモ');
    await page.flush();
    const again = await openPage(personaData(), makeDb(db.store));
    again.db.emit('answers/round-3');
    // R1 は NG なので開き直すと畳まれている。開くとメモがある
    again.buttons(again.card('R1'), '開く')[0].click();
    assert.equal(again.textarea('R1').value, '途中のメモ');
    assert.equal(again.textarea('R2').value, '判定の前のメモ');
});

test('テンプレート: 送る答えには、判定のある観点だけを入れる（下書きの途中のものは入れない）', async () => {
    const db = makeDb(); const page = await openPage(round1Data(), db);
    db.emit('answers/round-1');
    page.type('R2', 'まだ判定していない');
    page.buttons(page.card('R1'), '✅ OK')[0].click();
    page.buttons(page.card('R2'), '✅ OK')[0].click();
    page.buttons(page.card('R2'), '✅ OK')[0].click(); // 取り消す
    assert.equal(page.buttons(page.doc.getElementById('app'), '答えを送る')[0].disabled, true, 'R2 が未回答なので送れない');
    page.buttons(page.card('R2'), '❌ NG')[0].click();
    page.buttons(page.doc.getElementById('app'), '答えを送る')[0].click();
    page.buttons(page.doc.getElementById('app'), '送る（あとで変えられません）')[0].click();
    await page.flush();
    const sent = db.writes.find((w) => w.status === 'submitted');
    assert.deepEqual(sent.results, [{ id: 'R1', verdict: 'ok', note: '' }, { id: 'R2', verdict: 'ng', note: 'まだ判定していない' }]);
    assert.equal(rc.normalizeReleaseReviewBody(rp.answerToReviewBody(sent, { issue: 10, round: 1 })).ok, true);
});

test('テンプレート: 画面を押すと、ページの中で大きく出し、左右で送り、Esc・外側・閉じるで閉じる', async () => {
    const db = makeDb(); const page = await openPage(personaData(), db);
    db.emit('answers/round-3');
    db.emit('shots/round-3', { round: 3, points: { R1: { shots: [{ asset: 'a1', caption: '一枚目' }, { asset: 'a2', caption: '二枚目' }, { asset: '../x' }], aiNote: '' } } });
    const thumbs = [...page.card('R1').walk()].filter((n) => n.dataset.testid === 'release-page-shot');
    assert.equal(thumbs.length, 2, '決まった文字の id だけを出す');
    assert.ok(![...page.card('R1').walk()].some((n) => n.tagName === 'A'), '別のタブへのリンクにしない');
    const viewer = page.doc.getElementById('viewer');
    assert.equal(viewer.hidden, true);
    const img = () => page.find(viewer, (n) => n.tagName === 'IMG');
    thumbs[1].click();
    assert.equal(viewer.hidden, false);
    assert.equal(img().src, '/_blob/a2');
    assert.equal(viewer.getAttribute('role'), 'dialog');
    page.doc.dispatchKey('ArrowRight');
    assert.equal(img().src, '/_blob/a1', '最後から先頭へ回る');
    const nextBtn = () => page.find(viewer, (n) => n.dataset.testid === 'release-page-viewer-next');
    nextBtn().focus(); nextBtn().click();
    assert.equal(img().src, '/_blob/a2');
    assert.equal(page.doc.activeElement.dataset.testid, 'release-page-viewer-next', '「次へ」のあともフォーカスは「次へ」に残る（続けて Enter で送れる）');
    page.find(viewer, (n) => n.dataset.testid === 'release-page-viewer-prev').click();
    assert.equal(img().src, '/_blob/a1');
    page.doc.dispatchKey('Escape');
    assert.equal(viewer.hidden, true, 'Esc で閉じる');
    thumbs[0].click();
    page.find(viewer, (n) => n.tagName === 'FIGURE').click(); // 中を押しても閉じない
    assert.equal(viewer.hidden, false);
    viewer.click();
    assert.equal(viewer.hidden, true, '外側（重ねた地）を押すと閉じる');
    thumbs[0].click();
    page.find(viewer, (n) => n.dataset.testid === 'release-page-viewer-close').click();
    assert.equal(viewer.hidden, true, '閉じるで閉じる');
    assert.equal(page.doc.body.classList.contains('noscroll'), false);
});

// ---- 送るボタンが止まる理由（#3909） ----
function decisionData(decisions, pts = []) {
    return { ...round1Data(), points: pts, decisions };
}
function whyItems(page) {
    const why = page.doc.getElementById('why');
    return [...why.walk()].filter((n) => n.tagName === 'LI');
}
function decisionNode(page, id) {
    return [...page.doc.getElementById('app').walk()].find((n) => n.dataset.testid === 'release-page-decision' && n.dataset.id === id);
}

test('テンプレート: おまかせの群のコメントが空の決定待ちへ、開き直したあとでも送る欄の理由から 1 回で行ける（#3909）', async () => {
    const data = decisionData([{ id: 'D1', title: 'x', recommendation: 'r', tier: 'any' }, { id: 'D2', title: 'y', recommendation: 'r', tier: 'any' }]);
    const draft = { schema: 1, round: 1, status: 'draft', results: [], decisions: [{ id: 'D1', title: 'x', choice: 'comment', alternative: '', note: '' }], comment: '', updatedAt: 1 };
    const page = await openPage(data, makeDb({ 'answers/round-1': draft }));
    page.db.emit('answers/round-1');
    assert.equal(page.buttons(page.doc.getElementById('app'), '答えを送る')[0].disabled, true);
    const items = whyItems(page);
    assert.equal(items.length, 1);
    assert.match(items[0].textContent, /D1 のコメントを書いてください/);
    const jump = page.find(items[0], (n) => n.tagName === 'BUTTON');
    assert.ok(jump, '理由は押せる');
    jump.click();
    const fold = page.find(page.doc.getElementById('app'), (n) => n.tagName === 'DETAILS');
    assert.equal(fold.open, true, '閉じていた群を開く');
    const row = decisionNode(page, 'D1');
    const ta = page.find(row, (n) => n.tagName === 'TEXTAREA');
    assert.ok(ta, 'メモ欄が出る');
    assert.equal(page.doc.activeElement, ta, 'メモ欄へフォーカスする');
    assert.ok(row.classList.contains('need'), '問題のある行に印を付ける');
    assert.ok(page.find(row, (n) => n.dataset.testid === 'release-page-need' && !n.hidden), '「コメントが必要」の札');
    // 書くと送れるようになり、札が消える
    ta.value = 'こう直してほしい'; ta.oninput();
    assert.equal(whyItems(page).length, 0);
    assert.equal(decisionNode(page, 'D1').classList.contains('need'), false);
});

test('テンプレート: comment の答えは、行を開いていなくてもメモ欄を出す（#3909）', async () => {
    const data = decisionData([{ id: 'D1', title: 'x', recommendation: 'r', tier: 'soon' }]);
    const draft = { schema: 1, round: 1, status: 'draft', results: [], decisions: [{ id: 'D1', title: 'x', choice: 'comment', alternative: '', note: '' }], comment: '', updatedAt: 1 };
    const page = await openPage(data, makeDb({ 'answers/round-1': draft }));
    page.db.emit('answers/round-1');
    assert.ok(page.find(decisionNode(page, 'D1'), (n) => n.tagName === 'TEXTAREA'));
});

test('テンプレート: 理由が 2 件以上なら全部並べ、多ければ「ほか N 件」にする（#3909）', async () => {
    const ds = []; const answered = [];
    for (let i = 1; i <= 7; i++) { ds.push({ id: 'D' + i, title: 't' + i, recommendation: 'r', tier: 'soon' }); answered.push({ id: 'D' + i, title: 't' + i, choice: 'comment', alternative: '', note: '' }); }
    const draft = { schema: 1, round: 1, status: 'draft', results: [], decisions: answered.slice(0, 2), comment: '', updatedAt: 1 };
    const page = await openPage(decisionData(ds, [{ id: 'R1', title: 'p' }]), makeDb({ 'answers/round-1': draft }));
    page.db.emit('answers/round-1');
    const two = whyItems(page).map((n) => n.textContent);
    assert.equal(two.length, 3);
    assert.match(two[0], /あと 1 件/);
    assert.match(two[1], /D1 のコメント/);
    assert.match(two[2], /D2 のコメント/);
    // 観点の理由から、その観点へ飛べる
    const scrolled = [];
    const orig = FakeNode.prototype.scrollIntoView;
    FakeNode.prototype.scrollIntoView = function () { scrolled.push(this.dataset.id); };
    try { page.find(whyItems(page)[0], (n) => n.tagName === 'BUTTON').click(); } finally { FakeNode.prototype.scrollIntoView = orig; }
    assert.deepEqual(scrolled, ['R1'], 'いちばん上の未回答の観点へ動かす');
    const many = { ...draft, decisions: answered, updatedAt: 2 };
    const page2 = await openPage(decisionData(ds, [{ id: 'R1', title: 'p' }]), makeDb({ 'answers/round-1': many }));
    page2.db.emit('answers/round-1');
    const all = whyItems(page2).map((n) => n.textContent);
    assert.equal(all.length, 6, '5 件と「ほか N 件」');
    assert.match(all[5], /ほか 3 件/);
});

test('テンプレート: 外した AI の判断（hiddenAiDecisions）の数を 1 行で出し、無ければ出さない（#4281）', async () => {
    const note = (page) => page.find(page.doc.getElementById('app'), (n) => n.dataset.testid === 'release-page-hidden-ai-decisions');
    const p1 = await openPage({ ...round1Data(), hiddenAiDecisions: 7 }, makeDb());
    assert.ok(note(p1), '数の行がある');
    assert.match(note(p1).textContent, /7 件/);
    const p2 = await openPage(round1Data(), makeDb());
    assert.equal(note(p2), undefined);
});

test('テンプレート: 観点・決定待ちの本文の #N と PR #N を GitHub へのリンクにする（#4485）', async () => {
    const data = {
        ...round1Data(), repoUrl: 'https://github.com/o/r',
        points: [{ id: 'R1', title: '#12 の画面', rest: 'PR #34 で直した。色 #fff はそのまま' }],
        decisions: [{ id: 'D1', kind: 'question', title: '#56 の案', recommendation: 'PR #78 のとおり', tier: 'now' }],
    };
    const page = await openPage(data, makeDb());
    const links = [...page.doc.getElementById('app').walk()].filter((n) => n.tagName === 'A')
        .map((a) => [a.textContent, a.href, a.target, a.rel]);
    for (const [text, href] of [['#12', 'issues/12'], ['PR #34', 'pull/34'], ['#56', 'issues/56'], ['PR #78', 'pull/78']]) {
        assert.ok(links.some((l) => l[0] === text && l[1] === `https://github.com/o/r/${href}` && l[2] === '_blank' && l[3] === 'noopener'), `${text}: ${JSON.stringify(links)}`);
    }
    assert.ok(!links.some((l) => l[0].includes('#fff')));
});

test('テンプレート: 決定待ちに、先生と生徒への影響と根拠を出す。評価の無い古いデータでも崩れない（#5331）', async () => {
    const evaluation = [{ key: 'teacher', label: '先生への影響', text: '口での指示が通らない' }, { key: 'basis', label: 'おすすめの根拠', text: '授業が止まらない' }];
    const page = await openPage(decisionData([
        { id: 'D1', kind: 'question', title: 'x', recommendation: 'r', tier: 'now', evaluation },
        { id: 'D2', kind: 'two-way', title: 'y', recommendation: 'r', tier: 'any', evaluation },
        { id: 'D3', kind: 'question', title: 'z', recommendation: 'r', tier: 'now' },
    ]), makeDb());
    assert.match(decisionNode(page, 'D1').textContent, /先生への影響: 口での指示が通らない.*おすすめの根拠: 授業が止まらない/s);
    assert.doesNotMatch(decisionNode(page, 'D2').textContent, /先生への影響/, '1 行の群では、開くまで出さない');
    page.find(decisionNode(page, 'D2'), (n) => n.title === 'くわしく').click();
    assert.match(decisionNode(page, 'D2').textContent, /先生への影響: 口での指示が通らない/);
    assert.doesNotMatch(decisionNode(page, 'D3').textContent, /への影響/);
});

// ---- 前の人間の回の答えを引き継ぐ・解決済みの観点を分ける（#4564） ----
function carriedData() {
    return {
        ...round1Data(), round: 3, answerDoc: 'answers/round-3', previousRound: 2,
        points: [
            { id: 'R1', title: '例題を動かせる', carriedFrom: 2, resolved: true },
            { id: 'R2', title: '直しが効いた', carriedFrom: null, resolved: false },
        ],
        decisions: [
            { id: 'D1', title: '添字の始まり', recommendation: '0 から', tier: 'now', answeredRound: 2, isNew: false },
            { id: 'D2', title: 'あとから増えた問い', recommendation: 'A', tier: 'now', answeredRound: null, isNew: true },
        ],
        prefill: {
            results: { R1: { verdict: 'ok', note: 'round 2 で OK・引き継ぎ', resolved: true } },
            decisions: { D1: { choice: 'comment', alternative: '', note: '0 からでよいが説明を足す' } },
        },
    };
}
const textOf = (n) => (n ? n.textContent : '');

test('テンプレート: 前の round で答えた決定待ちは答え済みの値で埋まり、「答え済み」と「新しい」の札で分ける（#4564）', async () => {
    const db = makeDb(); const page = await openPage(carriedData(), db);
    db.emit('answers/round-3');
    const app = page.doc.getElementById('app');
    const d1 = [...app.walk()].find((n) => n.dataset.testid === 'release-page-decision' && n.dataset.id === 'D1');
    const d2 = [...app.walk()].find((n) => n.dataset.testid === 'release-page-decision' && n.dataset.id === 'D2');
    assert.match(textOf(d1), /round 2 で答え済み/);
    assert.doesNotMatch(textOf(d1), /新しい/);
    assert.match(textOf(d2), /新しい/);
    page.buttons(d2, '👍 推奨でよい')[0].click();
    page.buttons(page.card('R2'), '✅ OK')[0].click();
    page.buttons(app, '答えを送る')[0].click();
    page.buttons(page.doc.getElementById('app'), '送る（あとで変えられません）')[0].click();
    await page.flush();
    const sent = db.writes.find((w) => w.status === 'submitted');
    assert.deepEqual(sent.decisions.map((x) => [x.id, x.choice, x.note]), [['D1', 'comment', '0 からでよいが説明を足す'], ['D2', 'recommended', '']]);
    const r1 = sent.results.find((r) => r.id === 'R1');
    assert.equal(r1.resolved, true, '解決済みの印も引き継いで送る');
    assert.equal(rc.normalizeReleaseReviewBody(rp.answerToReviewBody(sent, { issue: 10, round: 3 })).ok, true);
});

test('テンプレート: 送る答えに、その回に出ていた決定待ちの題を全部入れる（答えていないものも・#4569）', async () => {
    // D2 は「どちらでもよい」の段（答えなくても送れる）
    const data = carriedData(); data.decisions[1].tier = 'any';
    const db = makeDb(); const page = await openPage(data, db);
    db.emit('answers/round-3');
    const app = page.doc.getElementById('app');
    page.buttons(page.card('R2'), '✅ OK')[0].click();
    page.buttons(app, '答えを送る')[0].click();
    page.buttons(page.doc.getElementById('app'), '送る（あとで変えられません）')[0].click();
    await page.flush();
    const sent = db.writes.find((w) => w.status === 'submitted');
    assert.deepEqual(sent.decisions.map((x) => x.id), ['D1'], 'D2 には答えていない');
    assert.deepEqual(sent.shownDecisions, ['添字の始まり', 'あとから増えた問い']);
    const n = rc.normalizeReleaseReviewBody(rp.answerToReviewBody(sent, { issue: 10, round: 3 }));
    assert.deepEqual(n.shownDecisions, ['添字の始まり', 'あとから増えた問い']);
});

test('テンプレート: 引き継いだ観点は「引き継ぎ・解決済み」の欄に畳み、確かめる観点と分ける（#4564）', async () => {
    const db = makeDb(); const page = await openPage(carriedData(), db);
    db.emit('answers/round-3');
    const app = page.doc.getElementById('app');
    const carried = [...app.walk()].find((n) => n.dataset.testid === 'release-page-carried');
    assert.ok(carried, '引き継ぎの欄がある');
    assert.equal(carried.tagName, 'DETAILS');
    assert.equal(carried.open, false, '初めは畳んである');
    assert.ok([...carried.walk()].some((n) => n.dataset.id === 'R1'), 'R1 は引き継ぎの欄');
    assert.ok(![...carried.walk()].some((n) => n.dataset.id === 'R2'), 'R2 は確かめる観点');
    assert.match(textOf(page.card('R1')), /解決済み/);
});

test('テンプレート: OK の観点は「解決済み・次から聞かない」にでき、NG にすると外れる（#4564）', async () => {
    const db = makeDb(); const page = await openPage(round1Data(), db);
    db.emit('answers/round-1');
    page.buttons(page.card('R1'), '✅ OK')[0].click();
    assert.equal(page.buttons(page.card('R2'), '🗂 解決済みにする（次から聞かない）').length, 0, 'OK でない観点には出さない');
    page.buttons(page.card('R1'), '🗂 解決済みにする（次から聞かない）')[0].click();
    assert.equal(page.buttons(page.card('R1'), '🗂 解決済み（次から聞かない）・外す').length, 1);
    page.buttons(page.card('R2'), '✅ OK')[0].click();
    page.buttons(page.card('R2'), '🗂 解決済みにする（次から聞かない）')[0].click();
    page.buttons(page.card('R2'), '❌ NG')[0].click();
    page.buttons(page.doc.getElementById('app'), '答えを送る')[0].click();
    page.buttons(page.doc.getElementById('app'), '送る（あとで変えられません）')[0].click();
    await page.flush();
    const sent = db.writes.find((w) => w.status === 'submitted');
    assert.deepEqual(sent.results, [{ id: 'R1', verdict: 'ok', note: '', resolved: true }, { id: 'R2', verdict: 'ng', note: '' }]);
    assert.equal(rc.normalizeReleaseReviewBody(rp.answerToReviewBody(sent, { issue: 10, round: 1 })).ok, true);
});

function humanData() {
    return {
        ...personaData(), humanRound: true, personaRound: false, aspects: null,
        points: [{ id: 'R1', title: '通し', do: '画面を開く', rest: '確かめた結果: OK' }, { id: 'R2', title: '選び直し', needsReal: 'Google のアカウント', do: '選び直す' },
            { id: 'R3', title: '相談', rest: '- 人間の判断: どちらにするか' }],
    };
}
const HUMAN_SHOTS = { round: 3, points: { R1: { shots: [{ asset: 'a1', caption: '一覧' }], aiNote: '先生は迷わない', aspects: { function: 'ok', safety: 'ok', usability: 'ok' } } } };
const labels = (page, id) => page.buttons2(id);

async function openHuman(db) {
    const page = await openPage(humanData(), db);
    page.buttons2 = (id) => [...page.card(id).walk()].filter((n) => n.tagName === 'BUTTON' && n.attrs['aria-pressed'] != null).map((n) => n.textContent);
    db.emit('answers/round-3'); db.emit('shots/round-3', HUMAN_SHOTS);
    return page;
}

test('テンプレート（人間の回）: 観点ごとに OK か「気になる」の 1 つだけ。本物が要る観点だけ「今回は確かめない」を選べる', async () => {
    const page = await openHuman(makeDb());
    assert.deepEqual(labels(page, 'R1'), ['✅ OK', '💬 気になる']);
    assert.deepEqual(labels(page, 'R2'), ['✅ OK', '💬 気になる', '⏭️ 今回は確かめない']);
    assert.equal(page.find(page.card('R1'), (n) => n.dataset.testid === 'release-page-aspect'), undefined);
    assert.equal(page.textarea('R1'), undefined, 'メモは「気になる」を選んだときだけ');
    page.buttons(page.card('R1'), '💬 気になる')[0].click();
    assert.ok(page.textarea('R1'));
});

test('テンプレート（人間の回）: AI の結果は 1 行で出し、くわしい中身は畳む。相談のある観点は畳まない', async () => {
    const page = await openHuman(makeDb());
    const line = (id) => page.find(page.card(id), (n) => n.dataset.testid === 'release-page-ai-line');
    const fold = (id) => page.find(page.card(id), (n) => n.dataset.testid === 'release-page-detail');
    assert.equal(line('R1').textContent, 'AI の確かめ: 機能性・安全性・操作性とも OK');
    for (const t of ['画面を開く', '先生は迷わない']) assert.ok(fold('R1').textContent.includes(t), t);
    assert.match(line('R2').textContent, /本物が要るため、AI では最後まで確かめていません（Google のアカウント）/);
    assert.equal(line('R3'), undefined, '結果が無い観点に OK と書かない');
    assert.equal(fold('R3'), undefined);
    assert.match(page.card('R3').textContent, /どちらにするか/);
});

test('テンプレート（人間の回）: 「今回は確かめない」の答えは検証を通り、OK や「気になる」に変えると印が外れる', async () => {
    const db = makeDb(); const page = await openHuman(db);
    page.buttons(page.card('R2'), '⏭️ 今回は確かめない')[0].click();
    await page.flush();
    const r = () => db.store['answers/round-3'].results.find((x) => x.id === 'R2');
    assert.deepEqual(r(), { id: 'R2', verdict: 'ok', note: '', unverified: true });
    assert.equal(rc.normalizeReleaseReviewBody({ issue: 10, round: 3, results: [r()], source: 'page' }).ok, true);
    page.buttons(page.card('R2'), '✅ OK')[0].click();
    await page.flush();
    assert.deepEqual(r(), { id: 'R2', verdict: 'ok', note: '' });
    page.buttons(page.card('R2'), '⏭️ 今回は確かめない')[0].click();
    page.buttons(page.card('R2'), '💬 気になる')[0].click();
    await page.flush();
    assert.deepEqual(r(), { id: 'R2', verdict: 'ng', note: '' });
});

test('テンプレート（人間の回）: 前の形で書いた下書きの 3 つの判定は、選び直すと送らない（検証で断られない）', async () => {
    const db = makeDb(); const page = await openHuman(db);
    db.emit('answers/round-3', { schema: 1, round: 3, status: 'draft', updatedAt: Date.now() + 1000, results: [{ id: 'R1', verdict: 'ng', note: 'a', aspects: { safety: 'ng' } }], decisions: [], comment: '' });
    page.buttons(page.card('R1'), '✅ OK')[0].click();
    await page.flush();
    assert.deepEqual(db.store['answers/round-3'].results[0], { id: 'R1', verdict: 'ok', note: 'a' });
});

// ---- 人間の回: はじめる・待っててね・続ける（時刻は自動で残す） ----
const MIN = 60000; const T0 = 1800000000000;
function makeClock() {
    const c = class extends Date { constructor(...a) { if (a.length) super(...a); else super(c.at); } static now() { return c.at; } };
    c.at = T0; return c;
}
const timedData = () => ({ ...humanData(), timingDoc: 'timing/round-3' });
async function openTimed(db, clock, data = timedData()) {
    const page = await openPage(data, db, clock);
    db.emit('answers/round-3'); db.emit('timing/round-3');
    page.id = (testid) => [...page.doc.body.walk()].find((n) => n.dataset.testid === testid && !n.hidden);
    page.barHidden = () => page.doc.getElementById('bar').hidden;
    return page;
}

test('テンプレート（人間の回）: はじめに件数と一覧だけを出し、「はじめる」で観点が開く。めやすは記録があるときだけ', async () => {
    const db = makeDb(); const clock = makeClock(); const page = await openTimed(db, clock);
    assert.match(page.id('release-page-start').textContent, /確認をお願いしたいのは 3 件です/);
    assert.doesNotMatch(page.id('release-page-start').textContent, /めやす/);
    assert.equal(page.card('R1'), undefined); assert.equal(page.barHidden(), true);
    page.id('release-page-start-button').click();
    assert.ok(page.card('R1')); assert.equal(page.barHidden(), false); assert.ok(page.id('release-page-pause'));
    assert.deepEqual(db.store['timing/round-3'].events, [{ type: 'start', at: T0 }]);
    const est = await openTimed(makeDb(), clock, { ...timedData(), estimateMinutes: 12 });
    assert.match(est.id('release-page-start').textContent, /めやすは 12 分ほど/);
});

test('テンプレート（人間の回）: 引き継いだ観点は、お願いする件数に入れない', async () => {
    const d = timedData(); d.points[0].carriedFrom = 2; d.prefill = { results: { R1: { verdict: 'ok' } } };
    const page = await openTimed(makeDb(), makeClock(), d);
    assert.match(page.id('release-page-start').textContent, /2 件です/);
    assert.equal(page.buttons(page.id('release-page-start'), 'はじめる（R2 を開く）').length, 1);
});

test('テンプレート（人間の回）: 待っててね → 開き直しても続きから。送る答えに時刻を写し、判断の時間から待ちを引ける', async () => {
    const { buildTimingRecord } = require('../src/release-timing');
    const db = makeDb(); const clock = makeClock(); let page = await openTimed(db, clock);
    page.id('release-page-start-button').click();
    clock.at += 2 * MIN; page.buttons(page.card('R1'), '✅ OK')[0].click();
    clock.at += MIN; page.id('release-page-pause').click(); await tick();
    assert.equal(db.store['answers/round-3'].results.length, 1, '待っててねで、すぐ保存する');
    assert.match(page.id('release-page-paused').textContent, /ここまで保存しました.*3 件のうち 1 件が済みました。次は R2 です/);
    const memo = page.doc.getElementById('memo'); memo.value = 'R2 は色を見る'; memo.oninput(); await page.flush();
    clock.at += 60 * MIN; page = await openTimed(makeDb(db.store), clock);
    assert.equal(page.card('R1'), undefined, '開き直しても、待っている画面のまま');
    page.id('release-page-resume').click();
    assert.match(page.id('release-page-back').textContent, /メモ: R2 は色を見る/);
    clock.at += 3 * MIN; page.buttons(page.card('R2'), '✅ OK')[0].click(); page.buttons(page.card('R3'), '💬 気になる')[0].click();
    page.buttons(page.doc.getElementById('app'), '答えを送る')[0].click();
    page.buttons(page.doc.getElementById('app'), '送る（あとで変えられません）')[0].click(); await tick();
    const sent = page.db.store['answers/round-3'];
    assert.equal(sent.status, 'submitted'); assert.equal(sent.timing.items, 3); assert.equal(sent.timing.memo, undefined, 'メモは送らない');
    assert.equal(page.id('release-page-pause'), undefined);
    assert.equal(rc.normalizeReleaseReviewBody(rp.answerToReviewBody(sent, { issue: 10, round: 3 })).ok, true);
    const r = buildTimingRecord({ epic: 10, round: 3, requestedAt: T0 - 10 * MIN, submittedAt: sent.submittedAt, timing: sent.timing, ng: 1 });
    assert.deepEqual([r.firstAnswerAt - T0, r.pausedMs, r.pauses, r.awayMs, r.workMs], [2 * MIN, 60 * MIN, 1, 0, 6 * MIN]);
});

test('テンプレート（人間の回）: 押し忘れて 15 分以上離れたら、戻ったときに続きを案内する。短い離れは何もしない', async () => {
    const db = makeDb(); const clock = makeClock(); const page = await openTimed(db, clock);
    page.id('release-page-start-button').click();
    page.doc.dispatchVisibility(true); clock.at += 14 * MIN; page.doc.dispatchVisibility(false);
    assert.equal(page.id('release-page-back'), undefined);
    page.doc.dispatchVisibility(true); clock.at += 30 * MIN; page.doc.dispatchVisibility(false);
    assert.match(page.id('release-page-back').textContent, /おかえりなさい。3 件のうち 0 件/);
    assert.deepEqual(db.store['timing/round-3'].events[1], { type: 'away', at: T0 + 44 * MIN, from: T0 + 14 * MIN });
    page.buttons(page.id('release-page-back'), 'R1 から続ける')[0].click();
    assert.equal(page.id('release-page-back'), undefined);
    // タブを閉じて離れたときも、開き直すと分かる
    page.doc.dispatchVisibility(true); await tick(); clock.at += 20 * MIN;
    const again = await openTimed(makeDb(db.store), clock);
    assert.ok(again.id('release-page-back')); assert.ok(again.card('R1'));
});

test('テンプレート（人間の回）: 保存先が使えない・時刻の文書が届かないときも、確認を止めない', async () => {
    const none = await openPage(timedData(), { api: null });
    assert.ok(none.card('R1'));
    const db = makeDb(); const page = await openPage(timedData(), db);
    db.emit('answers/round-3'); assert.equal(page.card('R1'), undefined);
    await page.flush();
    assert.ok([...page.doc.body.walk()].some((n) => n.dataset.testid === 'release-page-start'));
});

test('テンプレート（人間の回）: 待っててねで保存に失敗したら、保存したと言わない', async () => {
    const db = makeDb(); const clock = makeClock(); const doc0 = db.api.doc;
    db.api.doc = (n) => (n.startsWith('answers/') ? { ...doc0(n), set: async () => { throw new Error('x'); } } : doc0(n));
    const page = await openTimed(db, clock);
    page.id('release-page-start-button').click(); page.buttons(page.card('R1'), '✅ OK')[0].click();
    page.id('release-page-pause').click(); await tick();
    assert.match(page.doc.getElementById('paused-title').textContent, /保存できていません/);
});

// ---- モニターの中（#6075・B2） ----
const shotUrlOf = (n) => '/release-check/shot?issue=10&kind=now&file=' + n;
function monitorData(over = {}) {
    const pt = (o = {}) => ({ agreed: { shots: [{ src: shotUrlOf('a.png'), caption: '合意' }], why: '', look: '' }, now: { shots: [{ src: shotUrlOf('n.png'), caption: 'いま' }], version: '1234567', why: '' }, ...o });
    return {
        ...personaData(), personaRound: false, humanRound: true, aspects: null, timingDoc: 'timing/round-3',
        decisions: [{ id: 'D1', tier: 'now', title: '決めて', recommendation: '案 A', alternatives: ['案 B'] }, { id: 'D2', tier: 'any', title: '記録', recommendation: 'x' }],
        points: [{ id: 'R1', title: '例題', ok: '動く' }, { id: 'R2', title: '音', needsReal: '本物の音' }], hiddenAiDecisions: 3,
        monitor: { version: 'abcdef1', theme: 'dark', turn: { key: 'human', label: '人間の番', tone: 'human', note: '', open: true }, pageUrl: 'https://claude.ai/artifact/p1',
            points: { R1: pt(), R2: pt({ agreed: { shots: [], why: '合意した絵は無い', look: '音が鳴る' }, now: { shots: [], version: null, why: 'まだ撮れていません（音なので）' } }) } },
        ...over,
    };
}
test('テンプレート（モニターの中）: 2 枚が並び、版が出る。無いときは訳と見ることが出る', async () => {
    const page = await openPage(monitorData(), { api: null });
    const text = page.doc.body.textContent;
    for (const t of ['見ている版 abcdef1', '人間の番', '合意した絵は無い', '見ること: 音が鳴る', 'まだ撮れていません（音なので）', '決めて', '案 A', '本物が要るため、AI では最後まで確かめていません（本物の音）', 'AI が決めて入れたこと 3 件']) assert.ok(text.includes(t), t);
    const figs = [...page.card('R1').walk()].filter((n) => n.tagName === 'IMG').map((n) => n.src);
    assert.deepEqual(figs, [shotUrlOf('a.png'), shotUrlOf('n.png')]);
    assert.ok(page.card('R1').textContent.includes('撮った版 1234567'));
    assert.ok([...page.doc.body.walk()].some((n) => n.tagName === 'A' && n.href === 'https://claude.ai/artifact/p1'), 'claude.ai のページも残す');
});
// 観点 2 つ・先に答えてほしい決定待ち 1 つの画面を開き、親へ送ったものを集める
async function hosted(over = {}, answers = null, turn = null) {
    const sent = []; const d = monitorData(over);
    d.monitor.answers = answers; if (turn) d.monitor.turn = turn;
    const page = await openPage(d, { api: null, parent: { postMessage: (m) => sent.push(JSON.parse(JSON.stringify(m))) } });
    const box = (id) => page.find(page.doc.body, (n) => n.dataset.testid === id);
    return { ...page, sent, box, text: () => page.doc.body.textContent, press: (root, label) => page.buttons(root, label)[0].click(), of: (type) => sent.filter((m) => m.type === type) };
}
const areas = (root) => [...root.walk()].filter((n) => n.tagName === 'TEXTAREA');
const SHUT = { key: 'fixing', label: 'AI が直し中', tone: 'ai', note: 'AI が直しています（PR #1234）。', open: false };
test('モニターの中: ［よい］［気になる］と、［気になる］のときだけ言葉の欄。全部答えて言葉があるまで送れず、足りないものを書く（B3・D3）', async () => {
    const p = await hosted();
    const send = () => p.doc.getElementById('send');
    assert.equal(send().disabled, true);
    assert.match(p.box('release-page-why-box').textContent, /残り 3 つ/);
    assert.equal(areas(p.card('R1')).length, 0);
    p.press(p.card('R1'), 'よい'); p.press(p.card('R2'), '気になる');
    assert.deepEqual([areas(p.card('R1')).length, areas(p.card('R2')).length], [0, 1]);
    p.press(p.doc.body, '👍 推奨でよい');
    assert.match(p.box('release-page-why-box').textContent, /R2 .*言葉/);
    p.type('R2', '鳴らない');
    assert.equal(send().disabled, false);
    assert.match(p.box('release-page-why-box').textContent, /1 回押すと、AI に届きます/);
    send().click();
    const m = p.of('autopilot:send');
    assert.equal(m.length, 1);
    assert.deepEqual([m[0].round, m[0].seen.results.R1.verdict, m[0].seen.results.R2.note, m[0].seen.decisions.D1.choice], [3, 'ok', '鳴らない', 'recommended']);
    assert.equal(send().disabled, true, '送っているあいだは、もう一度押せない');
    send().click();
    assert.equal(p.of('autopilot:send').length, 1);
});
test('モニターの中: 変えた観点だけを、書きかけとして親に渡す。［よい］に変えると言葉は隠れ、戻すと出る（D15・B12）', async () => {
    const p = await hosted({}, { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '前の言葉' } }, decisions: {}, comment: '気づき' });
    assert.equal(p.textarea('R2').value, '前の言葉');
    assert.equal(p.buttons(p.card('R1'), 'よい')[0].getAttribute('aria-pressed'), 'true');
    assert.ok(areas(p.doc.body).some((t) => t.value === '気づき'));
    p.press(p.card('R2'), 'よい');
    assert.equal(areas(p.card('R2')).length, 0);
    p.press(p.card('R2'), '気になる');
    assert.equal(p.textarea('R2').value, '前の言葉');
    p.type('R2', '新しい');
    const d = p.of('autopilot:draft').map((m) => m.patch).filter((x) => x.results);
    assert.deepEqual(d.map((x) => Object.keys(x.results)), [['R2'], ['R2'], ['R2']]);
    assert.deepEqual([d[2].results.R2.note, d[2].results.R2.title, d[2].round], ['新しい', '音', 3]);
});
test('モニターの中: AI の番は、画面は見せ、答える所を閉じて理由を出す。書きかけは残っていると書く（B4）', async () => {
    const p = await hosted({}, { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '途中' } }, decisions: {}, comment: '' }, SHUT);
    for (const t of ['AI が直し中', 'AI が直しています（PR #1234）。', 'よいと答えた R1 は、そのまま残ります', '書きかけ']) assert.ok(p.text().includes(t), t);
    for (const label of ['よい', '気になる', '答えを送る', '👍', '👍 推奨でよい', '💬']) assert.equal(p.buttons(p.doc.body, label).length, 0, label);
    assert.equal(areas(p.doc.body).length, 0);
    assert.ok([...p.card('R1').walk()].some((n) => n.tagName === 'IMG'), '画面は見られる');
    // 済みは、観点も出さない
    const done = await hosted({ points: [], decisions: [], hiddenAiDecisions: 0 }, null, { key: 'done', label: '済み', tone: 'done', note: '本番に出ました。することはありません。', open: false });
    assert.ok(done.text().includes('本番に出ました') && !done.text().includes('観点はありません') && !done.text().includes('プレビュー'));
    // 本番に出たものは人間の番に戻らないので、「続きを書けます」と書かない
    const left = await hosted({ points: [], decisions: [], hiddenAiDecisions: 0 }, { results: {}, decisions: {}, comment: '途中' }, { key: 'done', label: '済み', tone: 'done', note: '本番に出ました。することはありません。', open: false });
    assert.ok(!left.text().includes('続きを書けます'));
});
test('モニターの中: 前の回の書きかけを、番号が同じだけの別の観点に重ねない', async () => {
    const p = await hosted();
    p.hear({ type: 'autopilot:pending', patch: { round: 2, results: { R1: { verdict: 'ng', note: '前の回' } } } });
    assert.ok(!p.card('R1').textContent.includes('前の回') && areas(p.card('R1')).length === 0);
    p.hear({ type: 'autopilot:pending', patch: { round: 3, results: { R1: { verdict: 'ng', note: 'この回' } } } });
    assert.equal(p.textarea('R1').value, 'この回');
});
test('モニターの中: 答えている途中でマージされたら、「続きを書けます」と言わない', async () => {
    const p = await hosted();
    p.press(p.card('R1'), '気になる'); p.type('R1', '途中');
    p.hear({ type: 'autopilot:turn', turn: { key: 'waiting', label: '本番へ出るのを待っています', tone: 'idle', note: 'マージに気づきました。', open: false } });
    assert.ok(p.text().includes('マージに気づきました') && !p.text().includes('続きを書けます'));
});
test('モニターの中: 開いているあいだに AI の番になったら閉じる。親でない窓の言うことは聞かない', async () => {
    const p = await hosted();
    p.hear({ type: 'autopilot:turn', turn: SHUT }, {});
    assert.equal(p.buttons(p.card('R1'), 'よい').length, 1);
    p.press(p.card('R1'), 'よい');
    p.hear({ type: 'autopilot:turn', turn: SHUT });
    assert.equal(p.buttons(p.card('R1'), 'よい').length, 0);
    assert.ok(p.text().includes('AI が直し中'));
});
test('モニターの中: 番が変わったら、前に断った理由（もう一度押してください）を消す', async () => {
    const p = await hosted();
    p.hear({ type: 'autopilot:sent', ok: false, message: 'いま GitHub を読めない。もう一度押してください' });
    assert.ok(p.text().includes('もう一度押してください'));
    p.hear({ type: 'autopilot:turn', turn: SHUT });
    assert.ok(!p.text().includes('もう一度押してください'));
});
test('モニターの中: 送った答えは欄から消える。断られたら理由を出し、言葉は残る。別の画面の中身が返ってきたら入れかえる（D20・D30）', async () => {
    const full = { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '鳴らない' } }, decisions: { D1: { choice: 'recommended' } }, comment: '' };
    const p = await hosted({}, full);
    p.doc.getElementById('send').click();
    p.hear({ type: 'autopilot:sent', ok: false, message: '別の画面で書きかえられていました', answers: { ...full, results: { ...full.results, R2: { verdict: 'ng', note: '別のタブ' } } } });
    assert.ok(p.text().includes('別の画面で書きかえられていました'));
    assert.deepEqual([p.textarea('R2').value, p.doc.getElementById('send').disabled], ['別のタブ', false]);
    p.doc.getElementById('send').click();
    assert.equal(p.of('autopilot:send')[1].seen.results.R2.note, '別のタブ');
    p.hear({ type: 'autopilot:sent', ok: true, turn: { key: 'reading', label: 'AI が答えを読んでいます', tone: 'ai', note: '答えは届いています。', open: false } });
    assert.ok(p.text().includes('答えは届いています') && !p.text().includes('書きかけ'));
});
test('モニターの中: 途中で失敗した回は［続きを送る］だけを出す。保存できないときは、そう書く', async () => {
    const p = await hosted({}, null, { key: 'answered', label: '人間の番', tone: 'human', note: '途中で止まっています。', open: false, resume: true });
    p.press(p.doc.body, '続きを送る');
    assert.deepEqual(p.of('autopilot:resume').map((m) => m.round), [3]);
    const q = await hosted();
    q.hear({ type: 'autopilot:saved', ok: false, message: '保存できませんでした' });
    assert.ok(q.text().includes('保存できませんでした'));
});
test('テンプレート（モニターの中）: 押すと大きく出て、左右で送れる。Esc は、まず大きい絵を閉じ、次に窓を閉じるよう伝える', async () => {
    const sent = [];
    const page = await openPage(monitorData(), { api: null, parent: { postMessage: (m) => { if (m.type === 'autopilot:close') sent.push(m); } } });
    const big = () => page.find(page.doc.getElementById('viewer'), (n) => n.tagName === 'IMG');
    page.find(page.card('R1'), (n) => n.dataset.testid === 'release-page-shot').click();
    assert.equal(big().src, shotUrlOf('a.png'));
    page.doc.dispatchKey('ArrowRight');
    assert.equal(big().src, shotUrlOf('n.png'));
    page.doc.dispatchKey('Escape');
    assert.deepEqual([page.doc.getElementById('viewer').hidden, sent.length], [true, 0]);
    page.doc.dispatchKey('Escape');
    assert.equal(sent[0].type, 'autopilot:close');
});
test('テンプレート（claude.ai のページ）: monitor が無ければ、いままでどおり答えられる。絵の口の URL は読まない', async () => {
    const db = makeDb(); const page = await openPage({ ...round1Data(), points: [{ id: 'R1', title: 't', agreed: 'a.png' }], decisions: [] }, db);
    db.emit('answers/round-1');
    assert.equal(page.buttons(page.card('R1'), '✅ OK').length, 1);
    assert.ok(page.card('R1').textContent.includes('合意した絵'));
    assert.ok(!page.doc.body.textContent.includes('見ている版'));
});

// ---- 絵の印（#6077・B7） ----
const SHOT = { round: 3, version: '1234567', file: 'R1-0123456789ab.png' };
const MARK = (o = {}) => ({ n: 1, ...SHOT, x: 50, y: 50, ...o });
function markable() {
    const pt = { agreed: { shots: [{ src: shotUrlOf('a.png'), caption: '合意' }], why: '', look: '' }, now: { shots: [{ src: shotUrlOf('n.png'), caption: 'いま', ...SHOT }], version: '1234567', why: '' } };
    const d = monitorData({ decisions: [] });
    return { ...d.monitor, marks: require('../src/release-marks').MARK_RULES, points: { ...d.monitor.points, R1: pt } };
}
const openMarks = (answers, turn) => hosted({ decisions: [], monitor: markable() }, answers, turn);
const all = (root, id) => [...root.walk()].filter((n) => n.dataset.testid === id);
const pics = (root) => all(root, 'release-page-shot');
const pins = (root) => all(root, 'release-page-mark');
const at = (b, x, y) => b.onclick({ clientX: x, clientY: y, detail: 1, target: b });
const key = (b, k, o = {}) => b.onkeydown({ key: k, preventDefault() {}, stopPropagation() {}, ...o });
const lastMarks = (p) => p.of('autopilot:draft').pop().patch.results.R1.marks;
const NG = (marks, note = '') => ({ results: { R1: { verdict: 'ng', note, marks }, R2: { verdict: 'ok', note: '' } }, decisions: {}, comment: '' });

test('印: ［気になる］を選ぶと、いまの画面の押した所に番号の付いた印が出る。印だけで送れる（D3・D16）', async () => {
    const p = await openMarks();
    const c = () => p.card('R1');
    p.press(p.card('R2'), 'よい'); p.press(c(), '気になる');
    assert.equal(p.doc.getElementById('send').disabled, true);
    at(pics(c())[1], 186, 62);
    at(pics(c())[1], 30, 110);
    assert.deepEqual(pins(c()).map((n) => [n.textContent, n.style.left, n.style.top]), [['1', '88%', '42%'], ['2', '10%', '90%']]);
    assert.deepEqual(lastMarks(p), [MARK({ x: 88, y: 42 }), MARK({ n: 2, x: 10, y: 90 })]);
    assert.equal(p.doc.getElementById('send').disabled, false);
    p.doc.getElementById('send').click();
    assert.equal(p.of('autopilot:send')[0].seen.results.R1.marks.length, 2);
});
test('印: 合意した絵と、絵の外には付かない。［気になる］でないとき・印を付けるのをやめたときは、押すと大きく出る', async () => {
    const p = await openMarks();
    const big = () => !p.doc.getElementById('viewer').hidden;
    at(pics(p.card('R1'))[1], 50, 50);
    assert.equal(big(), true); p.doc.dispatchKey('Escape');
    p.press(p.card('R1'), '気になる');
    for (const [x, y] of [[5, 50], [215, 50], [50, 10], [50, 125]]) at(pics(p.card('R1'))[1], x, y);
    assert.deepEqual([pins(p.card('R1')).length, big()], [0, false]);
    at(pics(p.card('R1'))[0], 50, 50);
    assert.deepEqual([pins(p.card('R1')).length, big()], [0, true]); p.doc.dispatchKey('Escape');
    p.press(p.card('R1'), '絵に印を付ける');
    at(pics(p.card('R1'))[1], 50, 50);
    assert.deepEqual([pins(p.card('R1')).length, big()], [0, true]);
    assert.equal(p.buttons(p.card('R2'), '絵に印を付ける').length, 0);
});
test('印: 一覧から取り消せる。残った印の番号は変わらない（言葉で「2 の所」と書けるように）', async () => {
    const p = await openMarks(NG([MARK(), MARK({ n: 2, x: 10 }), MARK({ n: 3, x: 90 })]));
    const off = all(p.card('R1'), 'release-page-mark-remove');
    assert.equal(off.length, 3);
    assert.match(off[0].getAttribute('aria-label'), /印 1（まん中）を取り消す/);
    off[0].click();
    assert.deepEqual(pins(p.card('R1')).map((n) => n.textContent), ['2', '3']);
    assert.deepEqual(lastMarks(p).map((x) => x.n), [2, 3]);
    p.press(p.card('R1'), '絵に印を付ける');
    at(pics(p.card('R1'))[1], 110, 70);
    assert.deepEqual(lastMarks(p).map((x) => x.n), [2, 3, 4]);
});
test('印: 絵の上の印を押すと取り消す。重なっていれば上のもの。続けて 2 度押しても、付けた印は消えない', async () => {
    const p = await openMarks(NG([MARK(), MARK({ n: 2, x: 52 }), MARK({ n: 3, x: 90 })]));
    p.press(p.card('R1'), '絵に印を付ける');
    const pic = () => pics(p.card('R1'))[1];
    const left = () => pins(p.card('R1')).map((n) => n.textContent);
    at(pic(), 112, 74);
    assert.deepEqual([left(), lastMarks(p).map((m) => m.n)], [['1', '3'], [1, 3]]);
    key(pic(), 'ArrowRight');
    pic().onclick({ detail: 0, target: pic() });
    assert.deepEqual(left(), ['3'], 'キーボードでも、照準を合わせて Enter で取り消せる');
    at(pic(), 30, 30);
    pic().onclick({ clientX: 30, clientY: 30, detail: 2, target: pic() });
    assert.deepEqual(left(), ['3', '4']);
});
test('印: 1 つの絵に 20 個まで。21 個目は付けず、そう知らせる', async () => {
    const p = await openMarks(NG(Array.from({ length: 20 }, (_, i) => MARK({ n: i + 1 }))));
    p.press(p.card('R1'), '絵に印を付ける');
    at(pics(p.card('R1'))[1], 30, 30);
    assert.equal(pins(p.card('R1')).length, 20);
    assert.match(p.card('R1').textContent, /20 個まで/);
});
test('印: キーボードだけで、矢印で場所を決めて Enter で付けられる', async () => {
    const p = await openMarks();
    p.press(p.card('R1'), '気になる');
    const b = pics(p.card('R1'))[1];
    for (let i = 0; i < 3; i++) key(b, 'ArrowRight');
    key(b, 'ArrowUp', { shiftKey: true });
    b.onclick({ detail: 0, clientX: 0, clientY: 0, target: b });
    assert.deepEqual(lastMarks(p).map((m) => [m.x, m.y]), [[56, 40]]);
    for (let i = 0; i < 80; i++) key(b, 'ArrowLeft');
    b.onclick({ detail: 0, target: b });
    assert.equal(lastMarks(p)[1].x, 0, '絵の外へは出ない');
});
test('印: ［よい］に替えると印と言葉が隠れ、戻すと出る（D15）。AI の番では付けられない', async () => {
    const p = await openMarks(NG([MARK()], '言葉'));
    p.press(p.card('R1'), 'よい');
    assert.deepEqual([pins(p.card('R1')).length, lastMarks(p).length, all(p.card('R1'), 'release-page-mark-remove').length], [0, 1, 0]);
    p.press(p.card('R1'), '気になる');
    assert.deepEqual([pins(p.card('R1')).length, p.textarea('R1').value], [1, '言葉']);
    const b = pics(p.card('R1'))[1];
    const before = p.of('autopilot:draft').length;
    p.hear({ type: 'autopilot:turn', turn: SHUT });
    at(b, 110, 70);
    assert.deepEqual([p.of('autopilot:draft').length, pins(p.card('R1')).length], [before, 0]);
    assert.ok(p.text().includes('書きかけは残しています'));
    // 止まった EPIC は人間の番のままなので、「人間の番に戻ると」と言わない（#6089）
    p.hear({ type: 'autopilot:turn', turn: { ...SHUT, key: 'halted', label: '人間の番', tone: 'human' } });
    assert.ok(p.text().includes('止まったのが解けると、続きから送れます'));
    assert.ok(!p.text().includes('人間の番に戻ると'));
});
test('印: 大きく出した絵でも、同じ割合の所に出て、付けられる', async () => {
    const p = await openMarks(NG([MARK({ x: 88, y: 42 })]));
    const v = p.doc.getElementById('viewer');
    pics(p.card('R1'))[1].onclick({ clientX: 50, clientY: 50, detail: 1 });
    assert.deepEqual(pins(v).map((n) => [n.style.left, n.style.top]), [['88%', '42%']]);
    p.press(v, '絵に印を付ける');
    at(p.find(v, (n) => n.dataset.testid === 'release-page-viewer-shot'), 30, 110);
    assert.deepEqual([pins(v).length, pins(p.card('R1')).length], [2, 2]);
    p.doc.dispatchKey('ArrowLeft');
    assert.equal(pins(v).length, 0, '合意した絵には出ない');
});
test('印: いま出ていない絵に付けた印も、一覧に出して取り消せる（D37。見えない印を送らない）', async () => {
    const p = await openMarks(NG([MARK({ version: 'aaaaaaa', file: 'R1-aaaaaaaaaaaa.png' })]));
    assert.equal(pins(p.card('R1')).length, 0);
    assert.match(p.card('R1').textContent, /前の絵（版 aaaaaaa）/);
    assert.equal(p.doc.getElementById('send').disabled, false);
});

// ---- 版が変わったとき（#6078） ----
const KEPT = { points: [{ id: 'R1', title: '例題', ok: '動く', carriedFrom: 2, carriedVersion: 'a1b2c3d' }, { id: 'R2', title: '音', sig: '12345678', before: { round: 2, verdict: 'ok', version: 'a1b2c3d' } }], decisions: [], hiddenAiDecisions: 0 };
test('モニターの中: 前の版で「よい」と答えた観点は、版を書いてたたみ、選び直せない。帯に何が変わったかが出る（B6・D9・D12）', async () => {
    const d = monitorData(KEPT); d.monitor.change = { text: '答えたあとで、関わる所が変わりました（a1b2c3d → abcdef1）。R2 だけ、もう一度見てください。' };
    const p = await hosted({ ...KEPT, monitor: d.monitor }, { results: { R1: { verdict: 'ok', note: '' } }, decisions: {}, comment: '' });
    const kept = p.box('release-page-kept');
    assert.match(kept.textContent, /前の版（a1b2c3d）で、よいと答えた/);
    assert.deepEqual([...kept.walk()].filter((n) => n.tagName === 'BUTTON' && /よい|気になる/.test(n.textContent)), []);
    assert.match(p.box('release-page-changed').textContent, /R2 だけ、もう一度/);
    assert.match(p.box('release-page-why-box').textContent, /残り 1 つ/);
    p.press(p.card('R2'), 'よい');
    assert.equal(p.of('autopilot:draft').pop().patch.results.R2.sig, '12345678');
    p.doc.getElementById('send').click();
    assert.equal(p.of('autopilot:send')[0].seen.version, 'abcdef1');
});
test('モニターの中: いまの絵に付けた印は、選んだ答えを取り消しても「前の版で書いたもの」と言わない（D6）', async () => {
    const p = await openMarks(NG([MARK()]));
    p.press(p.card('R1'), '気になる');
    assert.match(p.card('R1').textContent, /書いたもの: 印 1 つ/);
    assert.ok(!/前の版/.test(p.card('R1').textContent), p.card('R1').textContent);
    const q = await openMarks({ results: { R1: { verdict: null, note: '', marks: [MARK({ version: 'aaaaaaa', file: 'R1-aaaaaaaaaaaa.png' })] } }, decisions: {}, comment: '' });
    assert.match(q.card('R1').textContent, /前の版（aaaaaaa）で書いたもの: 印 1 つ/);
});
test('モニターの中: 前の版で書いた印と言葉は、いま書いたものと見分けられる。書き直すと印が消える（D6・D37）', async () => {
    const p = await hosted({ decisions: [] }, { results: { R2: { verdict: null, note: '鳴らない', wordsFrom: 'a1b2c3d' } }, decisions: {}, comment: '' });
    assert.match(p.card('R2').textContent, /前の版（a1b2c3d）で書いたもの: 「鳴らない」。［気になる］を押すと/);
    p.press(p.card('R2'), '気になる');
    assert.match(p.card('R2').textContent, /前の版（a1b2c3d）で書いた言葉です/);
    assert.equal(areas(p.card('R2'))[0].value, '鳴らない');
    p.type('R2', 'いまの言葉'); p.press(p.card('R1'), 'よい');
    assert.ok(!/前の版（a1b2c3d）/.test(p.card('R2').textContent));
});

// ---- AI の返事と、直す前・直したあと（#6079・B8・B9） ----
const PINNED = { src: shotUrlOf('m.png'), caption: '戻り先', version: 'a1b2c3d', pins: [{ n: 1, x: 88, y: 42 }, { n: 2, x: 10, y: 90 }] };
const SAID = { who: 'human', round: 2, text: '1 行が出ていない', version: 'a1b2c3d', wordsFrom: null, marks: 2, shots: [PINNED] };
const AI = (o = {}) => ({ who: 'ai', round: 2, kind: 'fix', text: '直します。', issue: 1234, pr: null, ...o });
function backed(r1 = {}, mon = {}) {
    const d = markable();
    return hosted({ decisions: [], monitor: { ...d, ...mon, points: { ...d.points, R1: { ...d.points.R1, chip: '直した所', fixed: true, before: { shots: [{ src: shotUrlOf('b.png'), caption: '前', round: 2, version: 'a1b2c3d' }], version: 'a1b2c3d', why: '' }, unchanged: false, talk: [SAID, AI()], ...r1 } } } });
}
test('戻ってきた観点: 合意した絵・直す前・直したあとが並び、印とやりとりが出る（B8・D10）', async () => {
    const p = await backed({}, { change: { text: 'R1 を直しました。R1 だけ、もう一度見てください。' } });
    const c = p.card('R1');
    assert.deepEqual([...c.walk()].filter((n) => n.tagName === 'IMG').map((n) => n.src), ['a.png', 'b.png', 'n.png'].map(shotUrlOf));
    for (const t of ['直した所', '直す前', '撮った版 a1b2c3d', '直したあと', '撮った版 1234567', '人間', '1 行が出ていない', 'AI', '直します。', '#1234']) assert.ok(c.textContent.includes(t), t);
    assert.ok(!c.textContent.includes('画面は変わっていません'));
    assert.match(p.box('release-page-changed').textContent, /R1 を直しました/);
    // 直す前の絵には印が付かず、直したあとの絵には付く
    p.press(c, '気になる');
    at(pics(p.card('R1'))[1], 50, 50);
    assert.equal(pins(p.card('R1')).length, 0);
    p.doc.dispatchKey('Escape');
    at(pics(p.card('R1'))[2], 50, 50);
    assert.equal(pins(p.card('R1')).length, 1);
    assert.equal(p.card('R2').textContent.includes('直す前'), false, 'まだ答えていない観点には出さない（D36）');
});
test('画面が変わっていなければ、そう書く（D42）。直していない観点の並びでは「直す前」と言わない', async () => {
    assert.match((await backed({ unchanged: true })).card('R1').textContent, /画面は変わっていません/);
    const t = (await backed({ chip: 'もう一度見る', fixed: false })).card('R1').textContent;
    assert.ok(t.includes('もう一度見る') && t.includes('前に答えたときの画面') && !t.includes('直す前'));
});
test('やりとり: 「印 2 つ」を押すと、印を付けた絵が開く。返事の種類と、返事の無い所が分かる（D18・D21・D39）', async () => {
    const p = await backed({ talk: [SAID, AI({ kind: 'later', text: '別の EPIC で直します。' }), { ...SAID, text: '', marks: 1, shots: [{ ...PINNED, src: null, pins: [PINNED.pins[0]] }] }, { who: 'none', round: 3, text: '' }] });
    const talk = () => all(p.card('R1'), 'release-page-talk')[0];
    for (const t of ['ここでは直さない', '別の EPIC で直します。', '印の所が気になる', 'まだ返事がありません', '絵は残っていません']) assert.ok(talk().textContent.includes(t), t);
    p.press(talk(), '印 2 つ');
    const big = p.doc.getElementById('viewer');
    assert.equal([...big.walk()].find((n) => n.tagName === 'IMG').src, shotUrlOf('m.png'));
    assert.deepEqual(pins(big).map((n) => [n.textContent, n.style.left]), [['1', '88%'], ['2', '10%']]);
    assert.match(big.textContent, /印 1: 右の中ほど/);
    p.doc.dispatchKey('Escape');
    assert.equal(big.hidden, true);
});
test('気づきへの返事と、いまは無い観点のやりとりは、AI の番・マージを待つあいだも読める（D4）', async () => {
    const more = [{ ...SAID, text: '戻ると遅い', marks: 0, shots: [] }, AI({ kind: 'answer', text: '読み直すためです。', issue: null })];
    for (const turn of [undefined, { key: 'approve', label: '人間の番', tone: 'human', note: '全部よい', open: false }]) {
        const d = markable();
        const p = await hosted({ decisions: [], monitor: { ...d, more, gone: [{ title: '前の観点', talk: [SAID] }], ...(turn ? { turn } : {}) } });
        for (const t of ['戻ると遅い', '読み直すためです。', '前の観点']) assert.ok(p.text().includes(t), t);
    }
});
test('まだ返事がありません: AI が読んでいるあいだは出さない（帯が「読んでいます」と書く）', async () => {
    const d = markable();
    const p = await hosted({ decisions: [], monitor: { ...d, points: { ...d.points, R1: { ...d.points.R1, talk: [SAID, { who: 'none', round: 3, text: '' }] } } } }, null, { key: 'reading', label: 'AI が答えを読んでいます', tone: 'ai', note: '読んでいます', open: false });
    assert.ok(p.card('R1').textContent.includes('1 行が出ていない'));
    assert.ok(!p.text().includes('まだ返事がありません'));
});
test('やりとり: 言葉も印も無い［気になる］（claude.ai のページから・D38）に、「印の所」と書かない', async () => {
    const t = (await backed({ talk: [{ ...SAID, text: '', marks: 0, shots: [] }] })).card('R1').textContent;
    assert.ok(t.includes('言葉はありません') && !t.includes('印の所が気になる'));
});

// ---- 認める（#6080・B10・B11） ----
const APPROVE = { key: 'approve', label: '人間の番', tone: 'human', note: '全部よい', open: false };
const THINKING = { key: 'thinking', label: 'AI が案を考え中', tone: 'ai', note: 'AI が理由を読んで、代わりの案を考えています。', open: false };
const WORDS = [{ k: '出すもの', v: 'PR #9（確かめた版 abcdef1）' }, { k: '押すと', v: 'GitHub が開きます。Approve してマージすると、授業の時間の外に、本番に出ます' }, { k: '元に戻せるか', v: '戻せます' }];
const approving = (o = {}, turn = APPROVE, more = {}) => hosted({ decisions: [], prNumber: 9, prUrl: 'https://github.com/o/r/pull/9', monitor: { ...monitorData().monitor, approve: { round: 3, pr: 9, version: 'abcdef1', words: WORDS, asks: [], dropped: false, reason: '', ...o }, leftover: '', ...more } }, null, turn);
const linksTo = (p, href) => [...p.doc.body.walk()].filter((n) => n.tagName === 'A' && n.href === href).length;
test('認める: 3 つの文と、GitHub を開く口が 1 つだけ。開いたら自動で確かめ、通るまで押せない（B10）', async () => {
    const p = await approving();
    for (const w of WORDS) assert.ok(p.text().includes(w.k) && p.text().includes(w.v), w.k);
    assert.equal(p.of('autopilot:check').length, 1);
    const go = () => p.box('release-page-github');
    assert.equal(go().disabled, true);
    assert.match(p.box('release-page-approve-why').textContent, /確かめています/);
    p.hear({ type: 'autopilot:approve', result: { ok: false, message: 'PR の CI が落ちています。', words: WORDS, version: 'abcdef1' } });
    assert.equal(go().disabled, true);
    assert.match(p.box('release-page-approve-why').textContent, /まだ押せません.*CI が落ちて/);
    p.hear({ type: 'autopilot:approve', result: { ok: true, notes: [{ code: 'draft', text: 'PR は draft です' }, { code: 'release-after-school', text: '分類' }], words: WORDS, version: 'abcdef1' } });
    assert.equal(go().disabled, false);
    assert.ok(p.text().includes('draft です') && !p.text().includes('分類'));
    assert.equal(linksTo(p, 'https://github.com/o/r/pull/9'), 0, 'ほかに PR を開く口が無い');
    go().click();
    assert.deepEqual([p.of('autopilot:github').length, go().disabled], [1, true]);
    p.hear({ type: 'autopilot:approve', blocked: true, result: { ok: true, notes: [], words: WORDS, version: 'abcdef1' } });
    assert.match(p.text(), /ポップアップを許して/);
});
test('認める（スマホの入口）: ボタンでなく、GitHub の PR へのリンクになる。リンクが https でなければボタンのまま（#6127・J6）', async () => {
    const p = await approving();
    const href = 'https://github.com/o/r/pull/9';
    const tell = (link) => p.hear({ type: 'autopilot:approve', result: { ok: true, link, notes: [{ code: 'phone', text: 'CI を確かめていません' }] } });
    tell(href);
    const go = () => p.box('release-page-github');
    assert.deepEqual([go().tagName, go().href, linksTo(p, href)], ['A', href, 1]);
    assert.ok(p.text().includes('CI を確かめていません'));
    assert.ok(WORDS.every((w) => p.text().includes(w.v)), '3 つの文は残る');
    tell('javascript:alert(1)');
    assert.equal(go().tagName, 'BUTTON');
});
test('認める: 押す直前に版が変わっていたら、押せなくなり、前の案は消える（B10・D24）', async () => {
    const p = await approving({ asks: [{ n: 1, reason: '早い', plan: { text: '来週に出す', issues: [] } }] });
    assert.match(p.box('release-page-plan').textContent, /人間早い.*AI来週に出す/);
    assert.match(p.text(), /案は読むだけです/);
    p.hear({ type: 'autopilot:approve', result: { ok: false, message: 'CI がまだ終わっていません', words: WORDS, version: 'bbbbbbb' } });
    assert.equal(p.box('release-page-plan'), null);
    assert.ok(p.box('release-page-plan-dropped'));
    assert.match(p.box('release-page-version').textContent, /bbbbbbb/);
    p.hear({ type: 'autopilot:approve', result: { ok: false, message: 'x', turn: { key: 'waiting', label: '本番へ出るのを待っています', tone: 'idle', note: 'マージに気づきました。', open: false } } });
    assert.equal(p.box('release-page-approve'), null);
    assert.match(p.text(), /マージに気づきました/);
});
test('まだ出さない: 理由があるときだけ送れる。CI が落ちていても送れる。断られたら理由は残り、送れたら考え中になる（B11・D23・D41）', async () => {
    const p = await approving();
    p.hear({ type: 'autopilot:approve', result: { ok: false, message: 'CI が落ちています', words: WORDS } });
    p.box('release-page-not-yet').click();
    const send = () => p.box('release-page-not-yet-send');
    assert.equal(send().disabled, true);
    const t = p.doc.getElementById('notyet'); t.value = 'まだ早い'; t.oninput();
    assert.equal(send().disabled, false);
    assert.deepEqual(p.of('autopilot:draft').pop().patch, { round: 3, notYet: 'まだ早い' });
    send().click();
    assert.deepEqual(p.of('autopilot:notyet'), [{ type: 'autopilot:notyet', round: 3, reason: 'まだ早い', version: 'abcdef1' }]);
    assert.equal(send().disabled, true, '続けて押しても、1 つだけ届く');
    p.hear({ type: 'autopilot:notyet-sent', ok: false, message: 'いま GitHub を読めない' });
    assert.ok(p.text().includes('いま GitHub を読めない'));
    assert.equal(p.doc.getElementById('notyet').value, 'まだ早い');
    send().click();
    p.hear({ type: 'autopilot:notyet-sent', ok: true, turn: THINKING });
    assert.match(p.box('release-page-band').textContent, /考えています/);
    assert.deepEqual([p.box('release-page-github').disabled, p.box('release-page-not-yet').disabled, p.doc.getElementById('notyet')], [true, true, null]);
    assert.match(p.box('release-page-plan').textContent, /まだ早い/);
});
test('認める: 観点に無い気づきへの返事と、送っていない書きかけが読める（D4・D29）', async () => {
    const more = [{ ...SAID, text: '戻ると遅い', marks: 0, shots: [] }, AI({ kind: 'answer', text: '読み直すためです。', issue: null })];
    const p = await approving({ reason: '書きかけの理由' }, APPROVE, { more, leftover: '「1 行が出る」: 色が濃い' });
    assert.ok(p.text().includes('読み直すためです。'));
    assert.match(p.box('release-page-leftover').textContent, /書きかけがあります/);
    assert.equal(areas(p.box('release-page-leftover'))[0].value, '「1 行が出る」: 色が濃い');
    assert.equal(p.doc.getElementById('notyet').value, '書きかけの理由');
});
test('マージされたあと: 送っていない書きかけを写せる。答えている途中で気づいたときも、打った言葉が出る（D34）', async () => {
    const WAIT = { key: 'waiting', label: '本番へ出るのを待っています', tone: 'idle', note: 'マージに気づきました。', open: false };
    const a = await hosted({ decisions: [], monitor: { ...monitorData().monitor, leftover: '戻ると遅い' } }, null, WAIT);
    assert.equal(areas(a.box('release-page-leftover'))[0].value, '戻ると遅い');
    const b = await hosted({ decisions: [] });
    b.press(b.card('R2'), '気になる'); b.type('R2', '鳴らない');
    b.hear({ type: 'autopilot:turn', turn: WAIT });
    assert.equal(areas(b.box('release-page-leftover'))[0].value, '「音」: 鳴らない');
    const none = await hosted({ decisions: [] }, null, WAIT);
    assert.equal(none.box('release-page-leftover'), null);
});

// ---- 送れなかったとき（R4・R10） ----
test('モニターの中: GitHub で閉じていて断られたら、理由と、書いた言葉が画面に残る', async () => {
    const p = await hosted({}, { results: { R1: { verdict: 'ok', note: '' }, R2: { verdict: 'ng', note: '鳴らない' } }, decisions: { D1: { choice: 'recommended' } }, comment: '' });
    p.doc.getElementById('send').click();
    p.hear({ type: 'autopilot:sent', ok: false, message: '送りませんでした。この Issue は閉じています。', turn: { key: 'closed', label: '終わり', tone: 'idle', note: 'この Issue は閉じています。答えは送れません。', open: false, boardAt: 1 } });
    assert.ok(p.box('release-page-notice').textContent.includes('送りませんでした'));
    assert.ok(areas(p.box('release-page-leftover'))[0].value.includes('鳴らない'));
});
test('モニターの中: 保存できない知らせは、画面を作り直しても消えず、保存できたら消える（R10）', async () => {
    const p = await hosted(); const long = 'x'.repeat(20001);
    p.press(p.card('R2'), '気になる'); p.type('R2', long);
    p.hear({ type: 'autopilot:saved', ok: false, message: 'R2 の言葉が長すぎて保存できません' });
    p.press(p.card('R1'), 'よい');
    assert.ok(p.text().includes('R2 の言葉が長すぎて保存できません'));
    assert.equal(p.textarea('R2').value, long);
    p.press(p.doc.body, '👍 推奨でよい');
    assert.match(p.box('release-page-why-box').textContent, /保存できるまで、送れません/);
    p.doc.getElementById('send').click();
    p.hear({ type: 'autopilot:sent', ok: false, message: '送りませんでした。R2 の言葉が長すぎて保存できません' });
    assert.equal(p.textarea('R2').value, long);
    p.type('R2', '短く'); p.hear({ type: 'autopilot:saved', ok: true });
    p.press(p.card('R1'), '気になる');
    assert.ok(!p.doc.getElementById('status').textContent.includes('長すぎて'));
});
test('モニターの中: ［よい］・［推奨でよい］で隠れた長すぎる言葉は、保存も送信も止めない。戻すとまた出る（R10・D15）', async () => {
    const p = await hosted(); const long = 'x'.repeat(20001);
    p.press(p.card('R1'), 'よい'); p.press(p.card('R2'), '気になる'); p.type('R2', long); p.press(p.card('R2'), 'よい');
    p.press(p.doc.body, '👍 推奨でよい');
    assert.equal(p.of('autopilot:draft').map((m) => m.patch).filter((x) => x.results && x.results.R2).pop().results.R2.note, '');
    p.doc.getElementById('send').click();
    assert.equal(p.of('autopilot:send')[0].seen.results.R2.note, '');
    p.hear({ type: 'autopilot:sent', ok: false, message: 'x' });
    p.press(p.card('R2'), '気になる');
    assert.equal(p.textarea('R2').value, long);
});
// ---- 長すぎて送れない欄を、畳んで隠さない（#6104） ----
const LIMITS = { note: 2000, alternative: 500 };
const longData = (d1 = {}) => { const d = monitorData(); return { decisions: [{ id: 'D1', tier: 'now', kind: 'diverge', title: '決めて', recommendation: '案 A', ...d1 }, d.decisions[1]], monitor: { ...d.monitor, sendMax: LIMITS, textMax: 20000 } }; };
const LONG_FIELDS = { 別の案: ['alternative', 'alternative', 500, 'INPUT'], メモ: ['alternative', 'note', 2000, 'TEXTAREA'], コメント: ['comment', 'note', 2000, 'TEXTAREA'] };
const fieldOf = (p, tag, id = 'D1') => p.find(decisionNode(p, id), (n) => n.tagName === tag);
const write = (f, v) => { f.value = v; f.oninput(); };
const opened = (p) => p.buttons(decisionNode(p, 'D1'), '開く').length === 0;
const REFUSED = { type: 'autopilot:sent', ok: false, message: '言葉が長すぎて送れません' };
test('モニターの中: 長すぎて断られた決定待ちのカードは畳まない。縮めると 1 回で送れて、次に畳まれる（B12・#6104）', async () => {
    for (const [name, [choice, , max, tag]] of Object.entries(LONG_FIELDS)) for (const size of [max + 1, 20001]) {
        const p = await hosted(longData()); const label = `${name} ${size} 字`;
        p.press(p.card('R1'), 'よい'); p.press(p.card('R2'), 'よい');
        p.press(decisionNode(p, 'D1'), choice === 'comment' ? '💬 コメント' : '🔀 別の案');
        write(fieldOf(p, tag), 'x'.repeat(size));
        p.doc.getElementById('send').click();
        assert.ok(opened(p), `${label}: 送っているあいだも開いている`);
        p.hear(REFUSED);
        assert.equal(fieldOf(p, tag).value.length, size, `${label}: 断られたあとも、直す欄が見える`);
        write(fieldOf(p, tag), ` ${'x'.repeat(max)} `); // 前後の空白は数えない（送る口と同じ）
        p.doc.getElementById('send').click();
        assert.equal(p.of('autopilot:send').length, 2, `${label}: 縮めて 1 回で送れる`);
        p.hear({ ...REFUSED, message: '別の訳' });
        assert.ok(!opened(p), `${label}: 送れる長さになったら、いままでどおり畳む`);
    }
});
test('モニターの中: 開き直しても、窓が持つ書きかけが戻っても、長すぎる欄のあるカードは開いている（#6104）', async () => {
    for (const [name, [choice, key, max, tag]] of Object.entries(LONG_FIELDS)) {
        const draft = (n) => ({ results: {}, decisions: { D1: { choice, alternative: '', note: '', [key]: 'x'.repeat(n) } }, comment: '' });
        assert.ok(fieldOf(await hosted(longData(), draft(max + 1)), tag), name);
        assert.ok(!opened(await hosted(longData(), draft(max))), `${name}: 送れる長さなら畳む`);
        const p = await hosted(longData());
        p.hear({ type: 'autopilot:pending', patch: { round: 3, ...draft(20001) } });
        assert.ok(fieldOf(p, tag), `${name}: 読み直し`);
    }
});
test('モニターの中: 隠れている長すぎる言葉と、答える所の無い番では、いままでどおり畳む（#6104）', async () => {
    const long = { alternative: 'x'.repeat(501), note: 'x'.repeat(2001) };
    const at = (choice, turn, o = long) => hosted(longData(), { results: {}, decisions: { D1: { choice, alternative: '', note: '', ...o } }, comment: '' }, turn);
    assert.ok(!opened(await at('recommended')));
    assert.ok(!opened(await at('comment', null, { alternative: long.alternative, note: '短い' })), 'コメントでは、別の案の欄は出ない');
    assert.ok(!opened(await at('alternative', SHUT)), '直す欄が無い');
});
test('モニターの中: ［たたむ］は、長すぎるあいだは出さず、縮めると 1 回で畳める。［開く］でまた開く（#6104）', async () => {
    const p = await hosted(longData(), { results: {}, decisions: { D1: { choice: 'comment', alternative: '', note: 'x'.repeat(2001) } }, comment: '' });
    const fold = () => p.buttons(decisionNode(p, 'D1'), 'たたむ')[0];
    assert.equal(fold().hidden, true);
    write(fieldOf(p, 'TEXTAREA'), '短い');
    assert.equal(fold().hidden, false, '打っているあいだに出る');
    fold().click();
    assert.ok(!opened(p));
    p.press(decisionNode(p, 'D1'), '開く');
    assert.equal(fieldOf(p, 'TEXTAREA').value, '短い');
    fold().click();
    assert.ok(!opened(p));
});
test('モニターの中: おまかせの群は、中に長すぎる欄があれば、開き直しても開いている（#6104）', async () => {
    const group = async (n) => { const p = await hosted(longData(), { results: {}, decisions: { D2: { choice: 'comment', alternative: '', note: 'x'.repeat(n) } }, comment: '' }); return p.find(p.box('release-page-tier-any'), (x) => x.tagName === 'DETAILS').open; };
    assert.deepEqual([await group(2001), await group(2000)], [true, false]);
});
test('認める: 理由を断られたあと、自動の確かめの結果が届いても、断った理由と言葉が消えない（R4）', async () => {
    const monitor = { ...monitorData().monitor, turn: { key: 'approve', label: '人間の番', tone: 'human', note: '', open: false }, approve: { round: 3, pr: 9, version: 'abcdef1', words: [], asks: [], dropped: false, reason: 'まだ早い' } };
    const p = await hosted({ monitor }, null, monitor.turn);
    p.press(p.doc.body, 'AI に伝える');
    p.hear({ type: 'autopilot:notyet-sent', ok: false, message: '送りませんでした。版が変わりました', version: 'bbbbbbb', turn: monitor.turn });
    p.hear({ type: 'autopilot:approve', result: { ok: false, message: 'CI がまだ', turn: monitor.turn } });
    assert.ok(p.text().includes('送りませんでした。版が変わりました'));
    assert.equal(p.doc.getElementById('notyet').value, 'まだ早い');
    p.hear({ type: 'autopilot:saved', ok: false, message: '理由が長すぎて保存できません' });
    assert.ok(p.text().includes('理由が長すぎて保存できません'));
});
test('認める: 書きかけが残っているときに閉じた・マージされたら、［まだ出さない］の理由もいっしょに写せる（R4・D34）', async () => {
    for (const key of ['closed', 'waiting']) {
        const p = await approving({ reason: 'まだ早い' }, APPROVE, { leftover: '「1 行が出る」: 色が濃い' });
        p.hear({ type: 'autopilot:notyet-sent', ok: false, message: '送りませんでした。', turn: { key, label: 'x', tone: 'idle', note: 'x', open: false, boardAt: 1 } });
        assert.equal(areas(p.box('release-page-leftover'))[0].value, '「1 行が出る」: 色が濃い\nまだ早い', key);
    }
});
test('認める: 保存できずに窓が持っている言葉も、「書きかけがあります」に出る（R10・D29）', async () => {
    const p = await approving({}, APPROVE, { leftover: '前の分' });
    p.hear({ type: 'autopilot:pending', patch: { round: 3, results: { R2: { verdict: 'ng', note: '長い言葉' } } } });
    assert.equal(areas(p.box('release-page-leftover'))[0].value, '前の分\n「音」: 長い言葉');
});

// ---- 終わった画面の長い言葉・絵を閉じたあと・撮った版（#6100） ----
const overData = (leftover) => ({ round: null, points: [], decisions: [], monitor: { ...monitorData().monitor, points: {}, leftover } });
const LONG = 'x'.repeat(20001);
test('終わったあとに開き直しても、窓が持っている長い言葉が、欄の種類によらず「書きかけがあります」に出る（R16・D34）', async () => {
    const patch = { round: 3, results: { R2: { verdict: 'ng', note: LONG, title: '音' }, R1: { verdict: 'ok', note: '隠れた言葉', title: '例題' } }, decisions: { D1: { choice: 'comment', alternative: '', note: LONG, title: '決めて' } }, comment: LONG, notYet: LONG };
    const all4 = `「音」: ${LONG}\n「決めて」: ${LONG}\n${LONG}\n${LONG}`;
    for (const key of ['waiting', 'done', 'closed']) {
        for (const leftover of ['', '「例題」: 短い言葉']) {
            const p = await hosted(overData(leftover), null, { key, label: 'x', tone: 'idle', note: 'x', open: false });
            p.hear({ type: 'autopilot:pending', patch });
            assert.equal(areas(p.box('release-page-leftover'))[0].value, (leftover ? leftover + '\n' : '') + all4, `${key} ${leftover}`);
        }
    }
    // 開いたときに、会話を読んでから終わりと分かった画面（回の番号がある）でも、理由まで出る
    const same = await hosted({ decisions: [] }, null, { key: 'waiting', label: 'x', tone: 'idle', note: 'x', open: false });
    same.hear({ type: 'autopilot:pending', patch: { round: 3, results: { R2: { verdict: 'ng', note: LONG, title: '音' } }, notYet: 'まだ早い' } });
    assert.equal(areas(same.box('release-page-leftover'))[0].value, `「音」: ${LONG}\nまだ早い`);
});
test('終わった画面の「書きかけがあります」に、窓が持っている言葉の印も、保存した書きかけと同じ文で出る（B12・D34）', async () => {
    const { wordsOf } = require('../src/release-draft'); const { MARK_RULES } = require('../src/release-marks');
    const other = { version: 'aaaaaaa', file: 'R1-aaaaaaaaaaaa.png' };
    const marks = [MARK({ n: 1, x: 10, y: 10 }), MARK({ n: 2, x: 50, y: 90 }), MARK({ n: 3, ...other })];
    const R1 = { verdict: 'ng', note: LONG, title: '例題', marks };
    const over = { key: 'waiting', label: 'x', tone: 'idle', note: 'x', open: false };
    const d = overData(''); d.monitor.marks = MARK_RULES;
    const fresh = await hosted(d, null, over);
    fresh.hear({ type: 'autopilot:pending', patch: { round: 3, results: { R1, R2: { verdict: 'ng', note: '', title: '音', marks } } } });
    assert.equal(areas(fresh.box('release-page-leftover'))[0].value, wordsOf(R1) + '\n' + wordsOf({ note: '', title: '音', marks }));
    // 開いたままマージされた画面では、この画面の答えから書く
    const open = await hosted({ monitor: { ...monitorData().monitor, marks: MARK_RULES } }, { results: { R1: { verdict: 'ng', note: '色が濃い', marks } }, decisions: {}, comment: '' });
    open.hear({ type: 'autopilot:turn', turn: over });
    assert.equal(areas(open.box('release-page-leftover'))[0].value, wordsOf({ note: '色が濃い', title: '例題', marks }));
});
test('答える所のある画面では、前の回の言葉を「書きかけがあります」にも重ねない', async () => {
    const p = await hosted({ decisions: [] });
    p.hear({ type: 'autopilot:pending', patch: { round: 2, results: { R1: { verdict: 'ng', note: '前の回', title: '例題' } }, notYet: '前の理由' } });
    p.hear({ type: 'autopilot:turn', turn: { key: 'waiting', label: 'x', tone: 'idle', note: 'x', open: false } });
    assert.equal(p.box('release-page-leftover'), null);
});
const CLOSERS = { Esc: (p) => p.doc.dispatchKey('Escape'), '✕ 閉じる': (p) => p.press(p.doc.getElementById('viewer'), '✕ 閉じる'), 外側: (p) => p.doc.getElementById('viewer').click() };
test('大きく出した絵は、どの閉じ方でも、開いた絵のボタンにフォーカスを戻す（R2）', async () => {
    for (const [name, close] of Object.entries(CLOSERS)) {
        for (const steps of [0, 1]) {
            const p = await hosted(); const shot = pics(p.card('R1'))[1];
            let opts = null; shot.focus = (o) => { opts = o; p.doc.activeElement = shot; };
            shot.click();
            for (let i = 0; i < steps; i++) p.doc.dispatchKey('ArrowRight');
            close(p);
            assert.equal(p.doc.activeElement, shot, `${name} ${steps}`);
            assert.equal(opts.preventScroll, true, '画面を動かさない');
        }
    }
});
test('開いているあいだに画面が作り直されても、同じ観点の同じ絵のボタンにフォーカスを戻す（R2）', async () => {
    const p = await hosted(); const old = pics(p.card('R1'))[1];
    old.click();
    p.hear({ type: 'autopilot:turn', turn: SHUT });
    p.doc.dispatchKey('Escape');
    const now = pics(p.card('R1'))[1];
    assert.notEqual(now, old);
    assert.equal(p.doc.activeElement, now);
});
test('印の付いた絵・claude.ai のページの絵も、閉じると開いたボタンに戻る（R2）', async () => {
    const b = await backed({ talk: [SAID] }); const mark = b.buttons(b.card('R1'), '印 2 つ')[0];
    mark.click(); b.doc.dispatchKey('Escape');
    assert.equal(b.doc.activeElement, mark);
    const db = makeDb(); const page = await openPage(personaData(), db);
    db.emit('answers/round-3'); db.emit('shots/round-3', HUMAN_SHOTS);
    const shot = pics(page.card('R1'))[0];
    shot.click(); page.doc.dispatchKey('Escape');
    assert.equal(page.doc.activeElement, shot);
});
// ---- 決定待ちのボタンをキーボードで押したあとのフォーカス（#6107） ----
// ブラウザと同じく、画面から外れたものはフォーカスを失う。キーボードで押すと click の detail は 0、マウスでは 1 以上
const press = (p, b, detail = 0) => { p.doc.activeElement = b; b.onclick({ target: b, detail }); };
const focused = (p) => { const f = p.doc.activeElement; return [...p.doc.body.walk()].includes(f) ? f : null; };
const where = (p) => { const f = focused(p); let n = f; while (n && !n.dataset.id) n = n.parentNode; return f && [n && n.dataset.id, f.tagName === 'BUTTON' ? f.textContent : f.tagName]; };
const pressIn = (p, id, label, detail) => press(p, p.buttons(decisionNode(p, id), label)[0], detail);
test('モニターの中: 大きいカードのボタンをキーボードで押すと、同じカードにフォーカスが残る（B3・#6107）', async () => {
    const p = await hosted();
    const steps = [['👍 推奨でよい', '開く'], ['開く', 'たたむ'], ['たたむ', '開く'], ['開く', 'たたむ'], ['👍 推奨でよい', '👍 推奨でよい'],
        ['💬 コメント', 'TEXTAREA'], ['💬 コメント', '💬 コメント'], ['🔀 別の案', 'SELECT'], ['たたむ', 'たたむ'], ['🔀 別の案', '🔀 別の案']];
    for (const [i, [label, next]] of steps.entries()) { pressIn(p, 'D1', label); assert.deepEqual(where(p), ['D1', next], `${i + 1}. ${label}`); }
});
test('モニターの中: 1 行で出る決定待ちと、おまかせの群の中でも、同じ行にフォーカスが残り、群は閉じない（#6107）', async () => {
    const d = monitorData().decisions[1];
    const p = await hosted({ decisions: [{ ...d, id: 'D2', tier: 'soon' }, { ...d, id: 'D3' }] });
    const group = () => p.find(p.box('release-page-tier-any'), (n) => n.tagName === 'DETAILS');
    group().open = true; group().ontoggle();
    for (const id of ['D2', 'D3']) {
        for (const [label, next] of [['👍', '👍'], ['👍', '👍'], ['▾', '▴'], ['▴', '▾'], ['💬', 'TEXTAREA'], ['▴', '▾'], ['💬', '💬']]) { pressIn(p, id, label); assert.deepEqual(where(p), [id, next], `${id} ${label}`); }
        assert.equal(group().open, true);
    }
});
test('モニターの中: 答える所の無い番で［開く］を押すと、カードそのものにフォーカスが残る（#6107）', async () => {
    const p = await hosted({}, { results: {}, decisions: { D1: { choice: 'recommended', alternative: '', note: '' } }, comment: '' }, SHUT);
    pressIn(p, 'D1', '開く');
    assert.deepEqual([where(p), focused(p).tabIndex], [['D1', 'DIV'], -1]);
});
test('モニターの中: まとめて 👍 を押すと、その群の見出しにフォーカスが残る（#6107）', async () => {
    const d = monitorData().decisions[1];
    const p = await hosted({ decisions: [{ ...d, tier: 'soon' }, { ...d, id: 'D3' }] });
    for (const k of ['soon', 'any']) {
        const sec = () => p.box('release-page-tier-' + k);
        press(p, p.buttons(sec(), '残り 1 件をまとめて 👍 推奨でよい')[0]);
        assert.ok(focused(p) && focused(p) === p.find(sec(), (n) => n.tagName === 'H2'), k);
        assert.equal(focused(p).tabIndex, -1);
    }
});
test('モニターの中: 足りないもののリンクを押しても、［まだ出さない］を閉じても、フォーカスが残る（#6107）', async () => {
    const p = await hosted();
    press(p, p.buttons(p.doc.body, '決定待ちの D1 に答える →')[0]);
    assert.deepEqual(where(p), ['D1', 'DIV']);
    const turn = { key: 'approve', label: '人間の番', tone: 'human', note: '', open: false };
    const a = await hosted({ monitor: { ...monitorData().monitor, turn, approve: { round: 3, pr: 9, version: 'abcdef1', words: [], asks: [], dropped: false, reason: '' } } });
    press(a, a.box('release-page-not-yet')); assert.equal(focused(a).id, 'notyet');
    press(a, a.box('release-page-not-yet')); assert.ok(focused(a) && focused(a) === a.box('release-page-not-yet'));
});
test('モニターの中: 足りないもののリンクにいるときに「保存しました」が届いても、フォーカスが残る（#6107）', async () => {
    const p = await hosted();
    for (const ok of [true, false]) {
        const b = p.buttons(p.doc.body, '決定待ちの D1 に答える →')[0]; p.doc.activeElement = b;
        p.hear({ type: 'autopilot:saved', ok, message: '保存できませんでした' }); assert.equal(focused(p), b, String(ok));
    }
    pressIn(p, 'D1', '👍 推奨でよい');
    assert.equal(p.buttons(p.doc.body, '決定待ちの D1 に答える →').length, 0);
});
test('モニターの中: フォーカスを戻すときは縦の位置を動かさない。マウスで押したとき・claude.ai のページでは、いままでどおり戻さない（#6107）', async () => {
    const p = await hosted(); const calls = [];
    const make = p.doc.createElement; p.doc.createElement = (t) => { const n = make(t); const f = n.focus; n.focus = (o) => { calls.push(o); f.call(n); }; return n; };
    pressIn(p, 'D1', '👍 推奨でよい'); pressIn(p, 'D1', '開く');
    assert.deepEqual(calls.map((o) => o && o.preventScroll), [true, true]);
    for (const label of ['💬 コメント', '👍 推奨でよい', '開く']) { pressIn(p, 'D1', label, 1); assert.ok(!focused(p), label); }
    const d = monitorData(); delete d.monitor; d.humanRound = false; d.timingDoc = null; const db = makeDb(); const page = await openPage(d, db);
    db.emit('answers/round-3');
    for (const label of ['👍 推奨でよい', '開く', 'たたむ']) { pressIn(page, 'D1', label); assert.ok(!focused(page), label); }
});
test('「撮った版」は、絵があるときだけ出す。訳だけのとき・何も無いときは出さない（R2）', async () => {
    const open = (now, before) => { const d = monitorData().monitor; d.points.R1 = { ...d.points.R1, now, before, fixed: Boolean(before) }; return hosted({ monitor: d }); };
    const why = 'まだ撮れていません（音なので）';
    for (const [now, shown] of [[{ shots: [], version: null, why }, false], [{ shots: [], version: '1234567', why }, false], [{ shots: [{ src: shotUrlOf('n.png'), caption: '' }], version: '1234567', why: '' }, true]]) {
        assert.equal((await open(now)).card('R1').textContent.includes('撮った版'), shown, JSON.stringify(now));
    }
    const gone = await open({ shots: [], version: null, why }, { shots: [], version: 'a1b2c3d', why: '答えたときの画面は、残っていません' });
    assert.ok(!gone.card('R1').textContent.includes('撮った版'), '直す前の絵が無いときも同じ');
});

// ---- iPhone の枠の中で、押すものの高さ（#6201・#6236・J5）。本当の高さは tools/playwright-verify/verify-release-page-touch.mjs で測る ----
test('テンプレート（モニターの中）: 700px 以下と、指で押す画面だけ、押すものの高さを 44px にする。Mac の広い幅と claude.ai のページは変えない', () => {
    const css = TPL.slice(TPL.indexOf('<style>'), TPL.indexOf('</style>'));
    const at = css.indexOf('.hosted { --ap-row-comfy: 44px; }');
    assert.ok(at > 0, '狭い幅の高さがある');
    assert.equal(css.slice(css.lastIndexOf('@media', at), at).trim(), '@media (max-width: 700px), (pointer: coarse) {', '横にした iPhone は 700px より広い');
    const block = css.slice(at, css.indexOf('\n}', at));
    for (const s of ['.linkish', '.mini', '.bulk', 'select', 'summary', '.links a']) assert.ok(block.includes(s), s);
    for (const line of block.split('\n')) for (const s of line.split('{')[0].split(',')) if (s.trim()) assert.match(s.trim(), /^\.hosted\b/, 'モニターと iPhone の枠の中だけ');
    assert.match(css, /--ap-row-comfy: 40px;/, '広い幅の高さは、そのまま');
});

// ---- 小さな PR（#6119） ----
function smallPr(over = {}) {
    const d = monitorData().monitor;
    return { decisions: [], points: [{ id: 'R1', title: '見出し' }, { id: 'R2', title: 'ボタン', carriedFrom: 1 }], monitor: { ...d, small: { reason: '1 行を足す', when: '授業の時間の外に本番に出る', side: '前の画面' }, ...over } };
}
test('小さな PR: 見る点に答えて送れる。前に［よい］と答えた点は、たたんで選び直せない', async () => {
    const p = await hosted(smallPr(), { results: { R2: { verdict: 'ok', note: '' } }, decisions: {}, comment: '' });
    const send = () => p.doc.getElementById('send');
    assert.match(p.box('release-page-kept').textContent, /ボタン[^]*で、よいと答えた/);
    assert.equal(p.buttons(p.doc.body, 'よい').length, 1);
    assert.equal(send().disabled, true);
    p.press(p.card('R1'), '気になる');
    assert.equal(send().disabled, true, '言葉か印が要る（D12）');
    const t = areas(p.card('R1'))[0]; t.value = '字が小さい'; t.oninput();
    assert.equal(send().disabled, false);
});
test('小さな PR: 「develop のプレビューで撮った」は、前の画面の絵が 1 枚でもあるときだけ書く。変わる理由と本番に出る時は、いつも書く（#6191）', async () => {
    const pic = { shots: [{ src: shotUrlOf('a.png'), caption: '' }], version: 'a1b2c3d', why: '' };
    const none = (why) => ({ shots: [], version: null, why });
    const fresh = none('前の画面は、もともとありません（新しい画面）'); const failed = none('前の画面は、撮れませんでした（ログインできない）'); const yet = none('まだ撮れていません（AI が、前の画面をまだ置いていない）');
    for (const [name, r1, r2, shown] of [['全部に絵', pic, pic, true], ['1 つ目だけ', pic, fresh, true], ['2 つ目だけ', failed, pic, true], ['もともと無い', fresh, fresh, false], ['撮れなかった', failed, failed, false], ['まだ', yet, yet, false], ['訳が混ざる', fresh, yet, false]]) {
        const o = smallPr(); o.monitor.points.R1.agreed = r1; o.monitor.points.R2.agreed = r2;
        const why = (await hosted(o)).box('release-page-small-why').textContent;
        assert.equal(why, '変わる理由: 1 行を足す（授業の時間の外に本番に出る）。' + (shown ? '前の画面は、develop のプレビューで撮ったものです。' : ''), name);
    }
    const epic = await hosted();
    assert.equal(epic.box('release-page-small-why'), undefined, 'EPIC の画面には出さない');
    assert.ok(!epic.text().includes('develop のプレビュー'));
});
test('小さな PR: 直したあとは、前の画面・直す前・直したあとの 3 つが並ぶ（D10）', async () => {
    const o = smallPr(); const shot = (n) => ({ src: shotUrlOf(n), caption: '', round: 1, version: 'a1b2c3d' });
    o.monitor.points.R1 = { ...o.monitor.points.R1, chip: '直した所', fixed: true, before: { shots: [shot('b.png')], version: 'a1b2c3d', why: '' }, talk: [SAID, AI()] };
    const p = await hosted(o);
    assert.deepEqual([...p.card('R1').walk()].filter((n) => n.tagName === 'IMG').map((n) => n.src), ['a.png', 'b.png', 'n.png'].map(shotUrlOf));
    for (const t of ['前の画面', '直す前', '直した所']) assert.ok(p.card('R1').textContent.includes(t), t);
});
test('小さな PR: 終わったあとに残った書きかけは、［新しい Issue にする］で渡せる。答える所は出ない（D42）', async () => {
    const p = await hosted(smallPr({ leftover: '字が小さい', newIssue: true }), null, { key: 'closed', label: '閉じた', tone: 'done', note: 'PR は閉じています。', open: false });
    assert.equal(p.buttons(p.doc.body, '気になる').length, 0);
    p.box('release-page-new-issue').click();
    assert.deepEqual(p.of('autopilot:newissue').map((m) => m.words), ['字が小さい']);
    assert.equal(p.box('release-page-new-issue').disabled, true, '2 度押せない');
});
test('EPIC の画面には、［新しい Issue にする］を出さない', async () => {
    const p = await hosted({ decisions: [], monitor: { ...monitorData().monitor, leftover: '字が小さい' } }, null, { key: 'done', label: '済み', tone: 'done', note: '', open: false });
    assert.equal(p.box('release-page-new-issue'), undefined);
});

test('小さな PR の「認める」: EPIC と同じ画面で、AI の一言と、PR に残る理由を出す（#6120）', async () => {
    const approve = { round: 2, pr: 9, version: 'abcdef1', words: WORDS, asks: [], dropped: true, reason: '', reply: '字を 14px にした' };
    const p = await hosted(smallPr({ approve, leftover: '' }), null, APPROVE);
    for (const w of WORDS) assert.ok(p.text().includes(w.v), w.k);
    assert.match(p.box('release-page-approve-reply').textContent, /AI の返事: 字を 14px にした/);
    assert.match(p.box('release-page-plan-dropped').textContent, /PR に残っています/);
    p.hear({ type: 'autopilot:approve', result: { ok: false, message: 'PR の CI が落ちています。AI が直して CI が通ると、押せるようになります', words: WORDS, version: 'abcdef1' } });
    assert.deepEqual([p.box('release-page-github').disabled, p.box('release-page-not-yet').disabled], [true, false]);
});

test('小さな PR の「認める」: 返事の無い理由は、開いたまま版が変わっても「まだ返事がありません」と残る。返事のあるものは消える（#6213）', async () => {
    const open = (asks, more = {}) => hosted(smallPr({ approve: { round: 2, pr: 9, version: 'abcdef1', words: WORDS, asks, dropped: false, reason: '', reply: '', ...more }, leftover: '' }), null, APPROVE);
    const waiting = { n: 2, reason: '色も薄く', plan: null }; const answered = { n: 1, reason: '名前を短く', plan: { text: '短くした', issues: [] } };
    const NEWS = { 'autopilot:approve': { result: { ok: false, message: 'x', words: WORDS, version: 'bbbbbbb' } }, 'autopilot:notyet-sent': { ok: false, message: 'x', version: 'bbbbbbb' } };
    for (const [type, body] of Object.entries(NEWS)) {
        let p = await open([answered, waiting], { reply: '字を 14px にした' });
        p.hear({ type, ...body });
        assert.match(p.box('release-page-plan').textContent, /^人間色も薄くAIまだ返事がありません$/, type);
        assert.ok(!p.box('release-page-plan-dropped'), type);
        assert.equal(p.box('release-page-approve-reply'), undefined, '前の一言を、返事の無い理由への返事のように並べない');
        p = await open([waiting, answered]);
        p.hear({ type, ...body });
        assert.ok(!p.box('release-page-plan') && p.box('release-page-plan-dropped'), type);
        // EPIC は、いままでどおり消す
        p = await approving({ asks: [waiting] });
        assert.match(p.box('release-page-plan').textContent, /まだ案がありません/);
        p.hear({ type, ...body });
        assert.ok(!p.box('release-page-plan') && p.box('release-page-plan-dropped'), type);
    }
});

const LAST_ASK = { round: 2, n: 2, reason: '「かかった時間」を「時間」にして', plan: { text: '「時間」にした', issues: [12] }, version: 'abcdef1' };
test('小さな PR: もう一度見る画面の上に、［まだ出さない］の理由と AI の返事が 1 組で出る。次の「認める」にも出る（#6192）', async () => {
    const said = (p) => p.box('release-page-last-ask');
    let p = await hosted(smallPr({ lastAsk: LAST_ASK, version: 'abcdef1' }));
    assert.match(said(p).textContent, /人間「かかった時間」を「時間」にして[^]*AI「時間」にした（#12）/);
    assert.doesNotMatch(said(p).textContent, /版/, '返事の版が、見ている版と同じなら書かない');
    const order = [...p.doc.body.walk()];
    assert.ok(order.indexOf(said(p)) < order.indexOf(p.card('R1')), '見る点より上');
    const approve = { round: 3, pr: 9, version: 'bbbbbbb', words: WORDS, asks: [], dropped: false, reason: '', reply: '' };
    p = await hosted(smallPr({ approve, leftover: '', lastAsk: LAST_ASK, version: 'bbbbbbb' }), null, APPROVE);
    assert.match(said(p).textContent, /「時間」にした[^]*前の版（abcdef1）/);
    // 新しい理由を送ると、そちらに替わる。返事は、AI が読んでいるあいだは「まだ」と書かない
    p.press(p.doc.body, 'まだ出さない');
    const t = areas(p.doc.body)[0]; t.value = 'やっぱりまだ'; t.oninput();
    p.press(p.doc.body, 'AI に伝える');
    p.hear({ type: 'autopilot:notyet-sent', ok: true, turn: SHUT });
    assert.match(said(p).textContent, /やっぱりまだ/);
    assert.doesNotMatch(said(p).textContent, /かかった時間|まだ返事/);
    p = await hosted(smallPr({ lastAsk: { ...LAST_ASK, plan: null, version: null, waits: true } }));
    assert.match(said(p).textContent, /まだ返事がありません/);
    p = await hosted(smallPr({ lastAsk: { ...LAST_ASK, plan: null, version: null, waits: false } }));
    assert.match(said(p).textContent, /「時間」にして/);
    assert.doesNotMatch(said(p).textContent, /まだ返事/, '答え直したあとは、もう返事は来ない');
    assert.equal((await hosted(smallPr())).box('release-page-last-ask'), undefined);
});
