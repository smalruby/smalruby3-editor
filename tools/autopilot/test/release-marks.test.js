'use strict';
/** release-marks.test.js — 絵に付けた印の形・上限・書き方（#6077・EPIC #6006 の B7・D3・D16・D37）と、絵のファイルをたどる道具。 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const m = require('../src/release-marks');
const rc = require('../src/release-check');
const io = require('../src/release-shots-io');

const mark = (o = {}) => ({ n: 1, round: 5, version: 'abcdef1', file: 'R2-0123456789ab.png', x: 88, y: 42, ...o });
const many = (k, o = () => ({})) => Array.from({ length: k }, (_, i) => mark({ n: i + 1, ...o(i) }));

test('印の形: 割合は小数 1 桁にそろえ、知らない項目は落とす。無いときは空', () => {
    assert.deepStrictEqual(m.cleanMarks([mark({ x: 88.1234, y: 0, html: '<b>' })]), [mark({ x: 88.1, y: 0 })]);
    assert.deepStrictEqual(m.cleanMarks(undefined), []);
    assert.deepStrictEqual(m.cleanMarks([mark({ x: 0 }), mark({ n: 2, x: 100, y: 100 })]).length, 2, '絵の端は付く');
});
test('印の形: 絵の外・番号の重なり・絵の名前でないもの・合意した絵は受けない', () => {
    for (const bad of [{}, 'x', [null], [mark({ x: -0.1 })], [mark({ y: 100.1 })], [mark({ x: '5' })], [mark({ x: NaN })], [mark({ n: 0 })], [mark({ n: 1000 })], [mark(), mark()],
        [mark({ file: 'human-pc.png' })], [mark({ file: '../R2-0123456789ab.png' })], [mark({ version: '..' })], [mark({ round: 0 })]]) assert.strictEqual(m.cleanMarks(bad), null, JSON.stringify(bad));
});
test('印の数: 1 つの絵に 20 個まで。絵が違えば、それぞれ 20 個（D16）', () => {
    assert.strictEqual(m.cleanMarks(many(20)).length, 20);
    assert.strictEqual(m.cleanMarks(many(21)), null);
    assert.strictEqual(m.cleanMarks(many(40, (i) => (i < 20 ? {} : { file: 'R2-ffffffffffff.png' }))).length, 40);
    assert.strictEqual(m.cleanMarks(many(m.MARKS_MAX + 1, (i) => ({ round: 1 + i }))), null);
});
test('場所の言葉: 9 つの場所に分ける', () => {
    assert.deepStrictEqual([[5, 5], [50, 5], [95, 5], [5, 50], [50, 50], [88, 42], [5, 95], [50, 95], [95, 95]].map(([x, y]) => m.markPlace({ x, y })),
        ['左上', '上の中央', '右上', '左の中ほど', 'まん中', '右の中ほど', '左下', '下の中央', '右下']);
});
test('知らない絵: 置き場に無い絵の印だけを挙げる。撮り直しで外れた絵も同じ', () => {
    const recs = [{ round: 5, version: 'abcdef1', file: 'R2-0123456789ab.png' }, { round: 5, version: 'abcdef1', file: '', missing: 'x' }];
    assert.deepStrictEqual(m.unknownMarks([mark(), mark({ n: 2, version: '1111111' }), mark({ n: 3, round: 4 })], recs).map((x) => x.n), [2, 3]);
});

const body = (o) => ({ issue: 7, round: 5, results: [{ id: 'R1', verdict: 'ok' }, { id: 'R2', verdict: 'ng', note: '', marks: [mark(), mark({ n: 2, x: 10, y: 90 })], ...o }] });
test('答え: 印だけの［気になる］が届き、コメントから同じ印を読み戻せる。人間にも、どの絵のどこかが読める', () => {
    const n = rc.normalizeReleaseReviewBody(body());
    assert.ok(n.ok, n.error);
    const text = rc.renderReleaseReviewComment({ round: 5, results: n.results, comment: '', source: 'monitor' });
    assert.deepStrictEqual(rc.parseReleaseReview(text).results[1].marks, body().results[1].marks);
    assert.ok(text.includes('`round-5/abcdef1/R2-0123456789ab.png`'));
    assert.match(text, /印 1: 左から 88%・上から 42%（右の中ほど）/);
    assert.match(text, /印 2: 左から 10%・上から 90%（左下）/);
    const plan = rc.planReleaseResult({ epic: 7, round: 5, review: rc.parseReleaseReview(text), points: [], existingBodies: [] });
    assert.deepStrictEqual(plan.create.map((c) => [c.point, c.marks.length]), [['R2', 2]]);
});
test('答え: ［よい］の印・形の悪い印は断る。モニターの画面でない所から来た印は使わない', () => {
    assert.strictEqual(rc.normalizeReleaseReviewBody(body({ verdict: 'ok' })).ok, false);
    assert.strictEqual(rc.normalizeReleaseReviewBody(body({ marks: [mark({ x: 101 })] })).ok, false);
    assert.strictEqual(rc.normalizeReleaseReviewBody({ ...body({ note: 'a' }), source: 'page' }).results[1].marks, undefined);
});
test('答え: 印の総数は、観点をまたいで 100 個まで', () => {
    const full = (k) => many(k, (i) => ({ round: 1 + Math.floor(i / 20) }));
    const sent = (a, b) => rc.normalizeReleaseReviewBody({ issue: 7, round: 5, results: [{ id: 'R1', verdict: 'ng', marks: full(a) }, { id: 'R2', verdict: 'ng', marks: full(b) }] });
    assert.deepStrictEqual([sent(60, 40).ok, sent(60, 41).ok], [true, false]);
});
test('いちばん多い印と、いちばん長い言葉でも、GitHub のコメントの上限（65536 字）に収まる', () => {
    const all = many(m.MARKS_MAX, (i) => ({ file: `R2-${String(i % 6).repeat(12)}.png`, x: 88.8, y: 42.2 }));
    const results = ['R1', 'R2', 'R3', 'R4', 'R5'].map((id) => ({ id, verdict: 'ng', note: 'あ'.repeat(2000), ...(id === 'R2' ? { marks: all } : {}) }));
    const n = rc.normalizeReleaseReviewBody({ issue: 7, round: 5, results, comment: 'い'.repeat(4000) });
    assert.ok(n.ok, n.error);
    assert.ok(rc.renderReleaseReviewComment({ round: 5, results: n.results, comment: n.comment, shownDecisions: ['う'.repeat(200)] }).length < 60000);
});

test('絵をたどる: 印から、ファイルの場所と画素の位置が分かる。無い絵・外の場所は null', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-marks-'));
    const src = path.join(dir, 'a.png');
    const png = Buffer.alloc(32); Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(png); png.writeUInt32BE(1400, 16); png.writeUInt32BE(700, 20);
    fs.writeFileSync(src, png);
    const root = path.join(dir, 'shots');
    const file = io.addShot({ root, issue: 7, round: 5, version: 'abcdef1', point: 'R2', file: src, now: 1 });
    const at = io.locateMark(root, 7, mark({ file }));
    assert.deepStrictEqual([at.px, at.width, at.height, at.place], [{ x: 1232, y: 294 }, 1400, 700, '右の中ほど']);
    assert.ok(fs.readFileSync(at.path).equals(png));
    assert.strictEqual(io.locateMark(root, 7, mark()), null);
    assert.strictEqual(io.locateMark(root, 7, mark({ file, version: '..' })), null);
});
