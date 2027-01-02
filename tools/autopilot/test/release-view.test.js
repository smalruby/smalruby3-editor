'use strict';
/** release-view.test.js — モニターの中の確認の画面: 合意した絵・いまの画面・版の決め方と、絵の置き場の守り（#6075）。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const v = require('../src/release-view');
const io = require('../src/release-shots-io');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'release-view-'));
const BODY = ['## ほかの節', '| `no.png` | 表ではない |', '## 合意した画面の絵', '置き場は `notes/epic-7/`。', '',
    '| 絵（`screens/`） | 中身 |', '|---|---|', '| `human-pc.png` | 人間の番 |', '| `bad-pc.png`・`screens/bad-dark.png` | 気になる |',
    '| `../secret.png`・`/etc/a.png`・`a.svg`・`x/y.png` | だめ |', '## 次', '| `after.png` | 外 |'].join('\n');

test('合意した絵の名前は、本文の「合意した画面の絵」の表からだけ取り、フォルダをまたぐ名前・画像でない名前は捨てる', () => {
    assert.deepStrictEqual(v.parseAgreedPictures(BODY), [
        { name: 'human-pc.png', caption: '人間の番' }, { name: 'bad-pc.png', caption: '気になる' }, { name: 'bad-dark.png', caption: '気になる' }]);
    assert.deepStrictEqual(v.parseAgreedPictures(''), []);
});

const pictures = v.parseAgreedPictures(BODY);
const point = (o = {}) => ({ id: 'R1', title: '題', open: '', do: 'する', ok: '1 行が出る', agreed: '', look: '', carriedFrom: null, ...o });
test('合意した絵: ある・決めていない・表に無い・ファイルが無い。無いときは訳と、何を見ればよいかを必ず出す（D17）', () => {
    const all = () => true;
    assert.deepStrictEqual(v.agreedOf(point({ agreed: '`human-pc.png`' }), pictures, all), { shots: [{ name: 'human-pc.png', caption: '人間の番' }], why: '', look: '' });
    assert.deepStrictEqual(v.agreedOf(point(), pictures, all), { shots: [], why: '合意した絵は無い', look: '1 行が出る' });
    assert.strictEqual(v.agreedOf(point({ look: '音が鳴る' }), pictures, all).look, '音が鳴る');
    assert.match(v.agreedOf(point({ agreed: 'other.png' }), pictures, all).why, /other\.png.*表に無い/);
    assert.match(v.agreedOf(point({ agreed: 'human-pc.png' }), pictures, () => false).why, /human-pc\.png.*見つかりません/);
    assert.strictEqual(v.agreedOf(point({ ok: '', do: '', agreed: '' }), [], all).look, '題');
    assert.match(v.agreedOf(point({ agreed: 'human-pc.png' }), null, all).why, /読めません/);
});

const rec = (o = {}) => ({ round: 2, version: 'aaaaaaa', point: 'R1', file: 'R1-000000000001.png', caption: '', takenAt: 1, missing: '', ...o });
test('いまの画面: いちばん新しく撮った版だけを出し、撮った版が付く。関わらない観点は前の版のまま（D9）', () => {
    const recs = [rec(), rec({ version: 'bbbbbbb', file: 'R1-000000000002.png', takenAt: 5 }), rec({ point: 'R2', takenAt: 9 })];
    const now = v.nowOf(point(), recs, 2);
    assert.deepStrictEqual([now.version, now.shots.map((s) => s.file), now.why], ['bbbbbbb', ['R1-000000000002.png'], '']);
    assert.strictEqual(v.nowOf(point({ id: 'R2' }), recs, 2).version, 'aaaaaaa');
});
test('いまの画面: 撮れていないときは訳を出す。ほかの回の同じ番号の絵は混ぜず、引き継いだ観点だけ前の回の絵を使う', () => {
    assert.match(v.nowOf(point(), [], 2).why, /まだ撮れていません/);
    assert.match(v.nowOf(point(), [rec({ file: '', missing: '音なので絵にできない' })], 2).why, /まだ撮れていません（音なので絵にできない）/);
    assert.strictEqual(v.nowOf(point(), [rec({ round: 1 })], 2).shots.length, 0);
    assert.strictEqual(v.nowOf(point({ carriedFrom: 1 }), [rec({ round: 1 })], 2).shots.length, 1);
    // 新しい版で撮れなかったときに、前の版の絵を「いま」として出さない
    const r = v.nowOf(point(), [rec(), rec({ version: 'bbbbbbb', file: '', missing: 'CI が落ちた', takenAt: 9 })], 2);
    assert.deepStrictEqual([r.shots.length, /CI が落ちた/.test(r.why)], [0, true]);
});

// ---- 直す前と直したあと（#6079・B8） ----
const before = (o = {}) => ({ round: 1, id: 'R3', verdict: 'ng', version: 'aaaaaaa', at: 10, trail: [{ round: 1, id: 'R3' }], ...o });
const old = (o = {}) => rec({ round: 1, point: 'R3', file: 'R3-000000000001.png', ...o });
test('直す前の絵: 答えたときに見ていた版。回で番号が変わっても、前の番号で探す。答えたあとに撮ったものは使わない', () => {
    const recs = [old({ version: '9999999', takenAt: 1 }), old({ takenAt: 5, file: 'R3-000000000002.png' }), old({ version: 'ccccccc', takenAt: 20 }), rec({ round: 1, point: 'R1', takenAt: 6 })];
    const b = v.beforeOf(point({ before: before() }), recs);
    assert.deepStrictEqual([b.version, b.shots.map((s) => s.file), b.why], ['aaaaaaa', ['R3-000000000002.png'], '']);
    assert.strictEqual(v.beforeOf(point({ before: null }), recs), null, 'まだ答えていない観点には無い（D36）');
    assert.match(v.beforeOf(point({ before: before({ trail: [{ round: 1, id: 'R9' }] }) }), recs).why, /残っていません/);
    // 引き継いだ回には絵が無いので、その前の回の絵を使う
    assert.strictEqual(v.beforeOf(point({ before: before({ round: 2, id: 'R1', trail: [{ round: 1, id: 'R3' }, { round: 2, id: 'R1' }] }) }), recs).shots.length, 1);
});
test('引き継いだ観点の絵: 引き継いだ回のときの番号で探す', () => {
    assert.strictEqual(v.nowOf(point({ carriedFrom: 1, before: before({ verdict: 'ok' }) }), [old()], 2).shots.length, 1);
});
const talkTo = (kind, more = []) => [{ who: 'human', round: 1, text: 'x', version: 'aaaaaaa', marks: [] }, kind === 'none' ? { who: 'none', round: 1, text: '' } : { who: 'ai', round: 1, kind, text: 'y', issue: null, pr: null }, ...more];
const NEW = rec({ version: 'bbbbbbb', file: 'R1-00000000000a.png', takenAt: 30 });
const SAME = rec({ version: 'bbbbbbb', file: 'R1-000000000001.png', takenAt: 30 });
// [名前, 返事, いまの絵, 3 枚並べるか, 印, 画面は変わっていませんと書くか]
const SHOWN = [
    ['直した', 'fix', [NEW], true, '直した所', false],
    ['直したのに、画面が変わらない（D42）', 'fix', [SAME], true, '直した所', true],
    ['直したが、まだ撮れていない', 'fix', [], true, '直した所', false],
    ['直さない・画面も同じ（D35）', 'keep', [SAME], false, 'もう一度見る', false],
    ['直さない・いまの絵は撮っていない', 'keep', [], false, 'もう一度見る', false],
    ['ここでは直さないが、ほかの直しで変わった', 'later', [NEW], true, 'もう一度見る', false],
    ['返事が無いまま戻った', 'none', [SAME], false, 'もう一度見る', false],
];
test('並べ方: 返事 × いまの絵。直したものはいつも 3 枚、ほかは絵が変わったときだけ 3 枚', () => {
    for (const [name, kind, now, three, chip, unchanged] of SHOWN) {
        const r = v.pairFor(point({ before: before() }), [old(), ...now], 2, talkTo(kind));
        assert.deepStrictEqual([Boolean(r.before), r.chip, r.unchanged], [three, chip, unchanged], name);
    }
    const kept = v.pairFor(point({ before: before() }), [old()], 2, talkTo('keep'));
    assert.deepStrictEqual([kept.now.version, kept.now.shots.length], ['aaaaaaa', 1], '撮り直していなければ、前の絵を、撮った版を付けて出す');
    const left = v.pairFor(point({ before: before() }), [old(), NEW], 2, talkTo('fix', [{ who: 'ai', round: 1, kind: 'left', text: 'z' }]));
    assert.strictEqual(left.chip, 'まだ直っていない所がある');
    // まだ答えていない・前の版でよいと答えて引き継いだ観点には、印も直す前も出さない（D36）
    for (const pt of [point({ before: null }), point({ carriedFrom: 1, before: before({ verdict: 'ok' }) })]) {
        const r = v.pairFor(pt, [old(), NEW], 2, undefined);
        assert.deepStrictEqual([r.before, r.chip], [null, '']);
    }
    // よいと答えたが、関わる所が変わった観点
    const again = v.pairFor(point({ before: before({ verdict: 'ok' }) }), [old(), NEW], 2, undefined);
    assert.deepStrictEqual([Boolean(again.before), again.chip, again.fixed], [true, 'もう一度見る', false]);
});
test('並べ方: 同じ回に送った言葉への返事では、まだ直していないのに「直した所」と言わない（2 回めの［気になる］・言い返したとき）', () => {
    const now = (round, kind) => [{ who: 'human', round, text: 'まだ' }, { who: kind === 'none' ? 'none' : 'ai', round, kind, text: 'y' }];
    // 前の回は「直さない」。言い返したら「直す」と返ってきた（直しはこれから）
    const keep = v.pairFor(point({ before: before() }), [old(), SAME], 2, talkTo('keep', now(2, 'fix')));
    assert.deepStrictEqual([keep.chip, keep.fixed, keep.unchanged, keep.before], ['もう一度見る', false, false, null]);
    // 前の回に直した。また［気になる］を送った直後
    const fix = v.pairFor(point({ before: before() }), [old(), NEW], 2, talkTo('fix', now(2, 'none')));
    assert.deepStrictEqual([fix.chip, fix.fixed], ['直した所', true]);
    assert.match(v.backText([{ id: 'R1', before: before(), carriedFrom: null }], { R1: talkTo('fix', now(2, 'none')) }), /^R1 を直しました。/);
});
test('いまの画面: 撮り直していない前の絵を「いまの画面」に出すのは、直さないと返したものだけ。訳が置いてあれば訳を出す（D17）', () => {
    const show = (b, recs, talk) => { const r = v.pairFor(point({ before: before(b) }), [old(), ...recs], 2, talk); return [r.now.shots.length, r.now.why]; };
    const WHY = rec({ version: 'bbbbbbb', file: '', missing: 'CI が落ちた', takenAt: 30 });
    assert.match(show({ verdict: 'ok' }, [], undefined).join(), /^0,まだ撮れていません/, '関わる所が変わったのに、前の版の絵を見せない');
    assert.match(show({}, [], talkTo('none')).join(), /^0,まだ撮れていません/);
    assert.match(show({}, [WHY], talkTo('keep')).join(), /^0,.*CI が落ちた/);
    assert.deepStrictEqual(show({}, [], talkTo('later')), [1, '']);
});
test('人間の番に戻ったときの帯: 直したもの・直していないもの・返事の無いものを分けて書く', () => {
    const pts = (o) => Object.entries(o).map(([id, [verdict, carried]]) => ({ id, before: verdict ? before({ verdict }) : null, carriedFrom: carried ? 1 : null }));
    const say = (points, talks) => v.backText(points, talks);
    assert.strictEqual(say(pts({ R1: ['ok', true], R2: ['ng'], R3: ['ok', true] }), { R2: talkTo('fix') }), 'R2 を直しました。R2 だけ、もう一度見てください。');
    assert.strictEqual(say(pts({ R1: ['ng'], R2: ['ng'] }), { R1: talkTo('fix'), R2: talkTo('keep') }), 'R1 を直しました。R2 は直していません（わけは、R2 のやりとりにあります）。R1・R2 を、もう一度見てください。');
    assert.match(say(pts({ R1: ['ng'], R2: ['ng'] }), { R1: talkTo('none'), R2: talkTo('fix', [{ who: 'ai', round: 1, kind: 'left', text: 'z' }]) }), /R2 には、まだ直っていない所があります。.*R1 には、まだ返事がありません。/);
    assert.match(say(pts({ R1: ['ng'], R2: ['ok'], R3: [null] }), { R1: talkTo('fix') }), /R2 は、関わる所が変わりました。R3 は、新しい観点です。/);
    assert.strictEqual(say(pts({ R1: ['ok'], R2: ['ok', true] }), {}), null, '［気になる］が無ければ、版の知らせに任せる');
});

test('置き場: 足す → 一覧 → 読む。版ごとに分かれ、前の版も残る。同じ絵を 2 回足しても増えない。撮れていない訳は、撮れたら消える', () => {
    const dir = tmp();
    const root = path.join(dir, 'shots');
    const src = path.join(dir, 'a.png');
    fs.writeFileSync(src, PNG);
    const add = (o = {}) => io.addShot({ root, issue: 7, round: 2, version: 'AAAAAAA0123', point: 'R1', file: src, caption: 'c', now: 1, ...o });
    io.addMissing({ root, issue: 7, round: 2, version: 'aaaaaaa', point: 'R1', reason: 'CI 待ち', now: 0 });
    assert.strictEqual(io.listShots(root, 7)[0].missing, 'CI 待ち');
    add(); add();
    add({ version: 'bbbbbbb', now: 2 });
    const list = io.listShots(root, 7);
    assert.deepStrictEqual(list.map((r) => [r.round, r.version, r.point, r.missing]), [[2, 'aaaaaaa', 'R1', ''], [2, 'bbbbbbb', 'R1', '']]);
    assert.deepStrictEqual(io.readShot(root, { issue: 7, round: 2, version: 'aaaaaaa', file: list[0].file }), { type: 'image/png', data: PNG });
    assert.deepStrictEqual(io.listShots(root, 8), []);
    // 撮り直し: 同じ版・同じ観点の前の絵を外す
    fs.writeFileSync(src, Buffer.concat([PNG, Buffer.from('2')]));
    add({ version: 'bbbbbbb', now: 3, replace: true });
    assert.strictEqual(io.listShots(root, 7).filter((r) => r.version === 'bbbbbbb').length, 1);
});

test('置き場に足すとき: 画像でない・大きすぎる・版や観点の形が違う・枚数の上限は断る', () => {
    const dir = tmp();
    const src = path.join(dir, 'a.png');
    fs.writeFileSync(src, '<svg onload=alert(1)>');
    const base = { root: path.join(dir, 's'), issue: 7, round: 1, version: 'aaaaaaa', point: 'R1', file: src, now: 1 };
    assert.throws(() => io.addShot(base), /画像/);
    fs.writeFileSync(src, Buffer.concat([PNG, Buffer.alloc(io.SHOT_BYTES_MAX)]));
    assert.throws(() => io.addShot(base), /大きすぎ/);
    fs.writeFileSync(src, PNG);
    for (const bad of [{ version: '../x' }, { version: 'zzzzzzz' }, { point: '../R1' }, { issue: 0 }, { round: '1/..' }]) assert.throws(() => io.addShot({ ...base, ...bad }));
    for (let i = 0; i < 12; i++) { fs.writeFileSync(src, Buffer.concat([PNG, Buffer.from([i])])); io.addShot(base); }
    fs.writeFileSync(src, Buffer.concat([PNG, Buffer.from('zz')]));
    assert.throws(() => io.addShot(base), /12 枚/);
});

test('絵を読む口: 決めた場所の外・シンボリックリンク・絶対パス・画像でないもの・大きすぎるものは読まない', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'secret.png'), PNG);
    const pics = path.join(dir, 'notes', 'epic-7');
    fs.mkdirSync(path.join(pics, 'screens'), { recursive: true });
    fs.writeFileSync(path.join(pics, 'screens', 'ok.png'), PNG);
    fs.writeFileSync(path.join(pics, 'top.png'), PNG);
    fs.writeFileSync(path.join(pics, 'text.png'), 'DEV=1');
    fs.writeFileSync(path.join(pics, 'big.png'), Buffer.concat([PNG, Buffer.alloc(io.SHOT_BYTES_MAX)]));
    fs.symlinkSync(path.join(dir, 'secret.png'), path.join(pics, 'link.png'));
    const read = (file, issue = 7) => io.readAgreed(dir, { issue, file });
    assert.strictEqual(read('ok.png').type, 'image/png');
    assert.strictEqual(read('top.png').type, 'image/png');
    for (const f of ['../../secret.png', path.join(dir, 'secret.png'), 'link.png', 'text.png', 'big.png', 'none.png', '', null, 'screens/ok.png', '..']) assert.strictEqual(read(f), null, String(f));
    // フォルダごと外を指すリンクも断る
    fs.mkdirSync(path.join(dir, 'out', 'screens'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'out', 'screens', 'x.png'), PNG);
    fs.symlinkSync(path.join(dir, 'out'), path.join(dir, 'notes', 'epic-8'));
    assert.strictEqual(read('x.png', 8), null);
    assert.strictEqual(io.readShot(path.join(dir, 'none'), { issue: 7, round: 1, version: 'aaaaaaa', file: '../../secret.png' }), null);
});

test('片づけ: 閉じた EPIC の絵だけを消す。板に無いものは、30 日たつまで残す', () => {
    const day = 86400000;
    const dirs = [{ issue: 1, at: 99 * day }, { issue: 2, at: 99 * day }, { issue: 3, at: 99 * day }, { issue: 4, at: 1 * day }];
    const items = [{ issue: 1, status: 'Close' }, { issue: 2, status: 'In Progress' }];
    assert.deepStrictEqual(v.shotDirsToDrop(dirs, items, 100 * day), [1, 4]);
    const root = path.join(tmp(), 's');
    for (const n of [1, 2]) io.addMissing({ root, issue: n, round: 1, version: 'aaaaaaa', point: 'R1', reason: 'x', now: 1 });
    assert.deepStrictEqual(io.sweepShots({ root, items, now: Date.now() }), [1]);
    assert.deepStrictEqual(fs.readdirSync(root), ['2']);
    assert.deepStrictEqual(io.sweepShots({ root: path.join(root, 'none'), items, now: 1 }), []);
    // 板に無くても、回のフォルダに新しい版を足したばかりなら残す
    const old = new Date(Date.now() - 40 * day);
    fs.utimesSync(path.join(root, '2'), old, old);
    assert.deepStrictEqual(io.sweepShots({ root, items: [], now: Date.now() }), []);
    fs.utimesSync(path.join(root, '2', 'round-1'), old, old);
    assert.deepStrictEqual(io.sweepShots({ root, items: [], now: Date.now() }), [2]);
});
