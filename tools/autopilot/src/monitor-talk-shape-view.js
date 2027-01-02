'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-talk-shape-view.js — 「新しいアイデアを話す」の窓のうち、形を決める所の見た目（#6140・EPIC #6013）。
 *
 * 何のことかを聞く・案から選ぶ・頼みを分ける・作る前に案を見せる。何を出すかは monitor-talk.js と、受け口が足すもの（talk-split.js の family）が決める。
 * 窓の枠・押したときの共通の所は monitor-talk-view.js。話した言葉・AI の文は `esc` か `lr` を通してから HTML に入れる。
 */

const TALK_SHAPE_CSS = `
  :is(#talkscroll, #workscroll) .tk-options .ibtn { display: block; width: 100%; text-align: left; margin-top: 8px; background: var(--ap-surface); }
  .tk-options .tk-sub { display: block; font-weight: 400; }
  .tk-parts { margin: 6px 0 0; padding: 0; list-style: none; }
  .tk-parts li { border-top: 1px solid var(--ap-line); padding: 8px 0; overflow-wrap: anywhere; }
  .tk-parts li:last-child { padding-bottom: 0; }
  .tk-parts b, .tk-parts .tk-sub { display: block; }
  :is(#talkscroll, #workscroll) .tk-parts .ibtn { min-height: 28px; padding: 2px 10px; font-size: var(--ap-font-sm); }
  .tk-whole > summary { cursor: pointer; padding: 6px 0; color: var(--ap-muted); font-size: var(--ap-font-sm); }
  :is(#talkscroll, #workscroll) .tk-check { display: flex; align-items: center; gap: 10px; min-height: 40px; margin-top: 8px; font-weight: 700; width: fit-content; cursor: pointer; }
  .tk-check input { width: 20px; height: 20px; margin: 0; }
  @media (max-width: 899px) { :is(#talkscroll, #workscroll) .tk-parts .ibtn { min-height: 36px; } }
`;

const TALK_SHAPE_SCRIPT = String.raw`
const TALK_ANSWERS_KEY = 'autopilot:talkAnswers'; // 渡す前の答え: 話の id → 文
let tkAnswers = {};
let tkAnswerImages = {};   // 渡す前の、答えに付けた画像（ページを閉じると消える）: 話の id → [{ type, data }]
try { tkAnswers = JSON.parse(localStorage.getItem(TALK_ANSWERS_KEY) || '{}') || {}; } catch (e) { /* storage 不可でも動く */ }
function tkKeepAnswer(id, text) {
  if (text) tkAnswers[id] = text; else delete tkAnswers[id];
  try { localStorage.setItem(TALK_ANSWERS_KEY, JSON.stringify(tkAnswers)); } catch (e) { /* storage 不可でも動く */ }
}

// 終えた・消した話の、渡す前の答えを残さない
function tkDropAnswer(id) { tkKeepAnswer(id, ''); delete tkAnswerImages[id]; }
// 画像を付ける所。答えを渡し終えて欄が無くなっていたら、上の書く欄に付ける（黙って消さない）
function tkImagesFor(to) {
  const t = to && getTalk(to);
  return t && talkAsk(t) ? tkAnswerImages[to] || (tkAnswerImages[to] = []) : tkImages;
}

// 答えを渡さないまま話を終えたとき。書きかけを黙って消さず、上の書く欄に残す
function tkSaveUnsent(id) {
  const text = (tkAnswers[id] || '').trim();
  const images = tkAnswerImages[id] || [];
  tkDropAnswer(id);
  if (!text && !images.length) return;
  const box = tkEl('talkbox');
  box.value = [box.value, text].filter((x) => x.trim()).join('\n\n');
  tkImages = tkImages.concat(images);
  tkSaveBox(); paintImages(); tkSaveImages();
  toast('書きかけの答えは、渡していません。上の欄に残しました', true, { list: false });
}

// 人間の言葉の下に出すもの: 分ける前の言葉の全部・聞かれて答えたこと
function tkMoreWordsHtml(t) {
  return (t.split ? '<details class="tk-whole" data-testid="talk-whole"><summary>もとの言葉の全部（' + Number(t.split.of) + ' つに分けた ' + Number(t.split.n) + ' つめ）</summary><p class="tk-words">' + esc(t.split.whole) + '</p></details>' : '')
    + (t.answers || []).map((a) => '<p class="tk-sub" data-testid="talk-answered">AI が聞いたこと: ' + lr(a.ask) + '</p><p class="tk-words"><b>答え</b>' + esc(a.text.trim() || '（画像だけ）') + '</p>').join('');
}
// いっしょに分けたもの。もとのもの・分けたもののどれからも、ほかへ行ける
function tkFamilyHtml(t) {
  if (!t.family) return '';
  return '<div class="tk-form" data-testid="talk-family"><h4>' + (t.result && t.result.kind === 'split' ? '分けたもの' : 'いっしょに分けたもの') + '</h4>' + (t.afterNote ? '<p class="tk-sub" data-testid="talk-after">' + lr(t.afterNote) + '</p>' : '')
    + '<ul class="tk-parts">' + t.family.map((x) => '<li><b>' + Number(x.n) + '. ' + lr(x.title) + '</b><span class="tk-sub">' + esc(x.label) + ' · ' + (x.id === t.id ? 'いま見ているもの' : esc(x.state) + (x.issue ? ' ' + lr('#' + x.issue) : '')) + '</span>'
      + (x.id === t.id ? '' : tkBtn('tk-show', '開く', { id: x.id })) + '</li>').join('') + '</ul></div>';
}

// ---- AI が聞いたことに答える（何のことですか・欄を書く前に知りたいこと） ----
function tkAnswerHtml(t) {
  const images = tkAnswerImages[t.id] || [];
  return '<div class="tk-form" data-testid="talk-answer"><label class="tk-l" for="tkans">' + lr(t.reply.ask) + '</label>'
    + '<textarea id="tkans" rows="2" maxlength="20000" data-act="tk-anstext" data-fk="ans" data-talk="' + esc(t.id) + '">' + esc(tkAnswers[t.id] || '') + '</textarea>'
    + '<div class="tk-imgs">' + images.map((im, i) => '<figure><img alt="答えに付けた画像 ' + (i + 1) + '" src="data:' + esc(im.type) + ';base64,' + esc(im.data) + '">'
      + tkBtn('tk-ansdrop', '外す', { id: t.id, to: String(i), attr: ' aria-label="画像 ' + (i + 1) + ' を外す"' }) + '</figure>').join('') + '</div>'
    + '<div class="tk-acts">' + tkBtn('tk-answer', '答えを渡す', { id: t.id, op: true, cls: 'vbtn a-check tk-main' }) + tkBtn('tk-ansattach', '画像を付ける', { id: t.id }) + '</div>'
    + '<p class="tk-sub">答えると、AI がもう一度読みます。答えは GitHub に出しません。' + (talkPlace(t).kind === 'epic' ? '答えなくても作れます（設計で決めます）。' : '') + '</p></div>';
}

// ---- 案から選ぶ・分ける ----
const tkOptionsHtml = (t) => '<div class="tk-form tk-options" data-testid="talk-options"><h4>たとえば、どれが近いですか</h4>' + talkOptions(t).map((o) =>
  '<button type="button" class="ibtn" data-act="tk-choose" data-fk="tk-choose' + o.n + '" data-talk="' + esc(t.id) + '" data-to="' + o.n + '" data-op-key="' + esc(opKey('talks', t.id)) + '"' + (o.ok ? '' : ' disabled') + '>' + esc(o.title)
    + '<span class="tk-sub">' + esc(o.label) + ' · ' + esc(o.what) + (o.ok ? '' : '（' + esc(o.why) + '）') + '</span></button>').join('')
  + tkBtn('tk-redo', 'どれも違う。言い直す', { id: t.id, op: true }) + tkBtn('tk-pick', 'どれも違う。ホストに相談する', { id: t.id, to: 'host', op: true }) + '</div>';
const tkSplitHtml = (t) => '<div class="tk-form" data-testid="talk-split"><h4>分けるとこうなります</h4><ul class="tk-parts">' + t.reply.parts.map((p, i) => '<li><b>' + (i + 1) + '. ' + lr(p.title) + '</b><span class="tk-sub">'
  + esc(talkPlaceWords({ kind: p.kind, form: p.reply ? p.reply.form : null }).label) + (p.after ? ' · ' + Number(p.after) + ' つめのあとで' : '') + '</span><p class="tk-words tk-sub">「' + esc(p.text) + '」</p></li>').join('') + '</ul>'
  + '<p class="tk-sub">1 つずつ、別のアイデアになります。GitHub に出るのは、それぞれの分の言葉だけです。</p></div>';
const tkSplitButtons = (t) => tkBtn('tk-split', '分けて、1 つずつ進める', { id: t.id, op: true, cls: 'vbtn a-check tk-main' }) + tkBtn('tk-pick', '1 つの EPIC にする', { id: t.id, to: 'epic', op: true });

// ---- 作る前に案を見せる ----
const tkFirstNote = (t) => (typeof t.first === 'boolean' ? '' : '「意見して」とあるので、') + '先に案を見せます。「よい」と答えると、' + (tkIsTask(t) ? 'GitHub で作る画面を開きます。' : '作り始めます。');
function tkFirstHtml(t) {
  const f = talkFirst(t);
  if (!f.can) return '';
  const p = t.proposal || {};
  const clock = (ms) => esc(talkClock(ms, Date.now()));
  return '<label class="tk-check"><input type="checkbox" data-act="tk-first" data-fk="tk-first" data-talk="' + esc(t.id) + '" data-testid="talk-first"' + (f.on ? ' checked' : '') + '>作る前に、案を見せてもらう</label>'
    + (f.state === 'reading' ? '<p class="tk-note ai" role="status" data-testid="talk-proposing">AI が案を書いています。<b>' + clock(p.etaAt) + ' ごろ</b>までに返ります（めやす）。過ぎたら、作業机に出ます。'
        + (lastBoard && lastBoard.paused ? 'いまは一時停止中なので、再開してから書きます。' : '') + '</p>'
      : f.state === 'late' ? '<p class="tk-note" role="status" data-testid="talk-proposal-late">めやす（' + clock(p.etaAt) + '）を過ぎても、案が返ってきません。' + (p.error ? 'わけ: ' + lr(p.error) : '') + '</p>'
      : f.state === 'read' ? '<div class="tk-form" data-testid="talk-proposal"><h4 id="tkproposal" tabindex="-1">AI の案</h4><p class="tk-words">' + lr(f.text) + '</p>'
        + ((p.outside || []).length ? '<p class="tk-sub">外の人が書いた文が関わっていそうです（中身は写していません）: ' + lr(p.outside.map((n) => '#' + n).join('・')) + '</p>' : '')
        + '<p class="tk-sub" id="tkedited" role="status" hidden>この案のあとで、欄を直しました。このまま「よい」にすると、違う所は欄のほうで作ります。</p>'
        + '<p class="tk-sub">違うときは、欄を直して［案をもう一度頼む］か、［言い直す］を選んでください。</p></div>' : '');
}
// 作るボタンの代わりか、隣に出すもの。案を待たせていないときは空
function tkFirstButtons(t) {
  const f = talkFirst(t);
  const skip = tkBtn('tk-nowait', '案を待たない', { id: t.id, op: true });
  return !f.on ? '' : f.state === 'none' ? tkBtn('tk-propose', '案を見せてもらう', { id: t.id, op: true, cls: 'vbtn a-check tk-main' })
    : f.state === 'late' ? tkBtn('tk-again', 'もう一度頼む', { id: t.id, op: true, cls: 'vbtn a-check tk-main' }) + skip
    : f.state === 'reading' ? skip : tkBtn('tk-propose', '案をもう一度頼む', { id: t.id, op: true });
}
function paintTalkFirst(now) {
  const el = tkEl('tkedited');
  if (el) el.hidden = !talkFirst(now).edited;
}

/** 扱ったら true */
async function talkShapeAction(act, b) {
  const id = b.dataset.talk;
  if (act === 'tk-anstext') return true;
  if (act === 'tk-answer') {
    const box = tkEl('tkans');
    const sent = (tkAnswerImages[id] || []).slice();
    if (!box.value.trim() && !sent.length) { toast('答えか画像を入れてください', true, { list: false }); box.focus(); return true; }
    box.readOnly = true;
    const r = await talkOp((x) => runOp({ op: 'talks/answer', ...x }), id, { text: box.value, images: sent.map((im) => ({ data: im.data })) }, { ok: (j) => '読みました。' + talkClock(j.talk.etaAt, Date.now()) + ' ごろまでに、行き先をお知らせします' });
    box.readOnly = false;
    if (!r) return true;
    // 渡しているあいだに足したものは残す
    const more = (tkAnswerImages[id] || []).filter((im) => sent.indexOf(im) < 0);
    tkDropAnswer(id);
    if (more.length) { tkImages = tkImages.concat(more); paintImages(); tkSaveImages(); toast('あとから足した画像は、渡していません。上の欄に残しました', true, { list: false }); }
    return true;
  }
  if (act === 'tk-ansattach') { tkAttachTo = id; tkEl('talkfile').click(); return true; }
  if (act === 'tk-ansdrop') { tkAnswerImages[id].splice(Number(b.dataset.to), 1); renderTalk(); tkFocus('tk-ansattach'); return true; }
  if (act === 'tk-choose') { await talkOp((x) => runOp({ op: 'talks/choose', ...x }), id, { n: Number(b.dataset.to) }, { ok: () => '案を選びました。足りない所を書いてください' }); return true; }
  if (act === 'tk-split') {
    const r = await talkOp((x) => runOp({ op: 'talks/split', ...x }), id, {}, { ok: (j) => j.talks.length + ' つに分けました。1 つめから決めてください' });
    if (r) { r.talks.forEach(putTalk); await openTalk(r.talks[0].id); rerender(); }
    return true;
  }
  if (act === 'tk-first' || act === 'tk-nowait') {
    await talkOp((x) => runOp({ op: 'talks/first', ...x }), id, { on: act === 'tk-first' && Boolean(b.checked) }, { ok: () => '' }, act === 'tk-nowait' ? 'tk-first' : null);
    // 受けられなかったときに、押した印だけが残らないように描き直す
    tkHtml = '';
    renderTalk();
    return true;
  }
  if (act === 'tk-propose') { await talkOp((x) => runOp({ op: 'talks/propose', ...x }), id, {}, { ok: (j) => '案を頼みました。めやすは ' + talkClock(j.talk.proposal.etaAt, Date.now()) + ' ごろです' }); return true; }
  return false;
}
`;

module.exports = { TALK_SHAPE_CSS, TALK_SHAPE_SCRIPT };
