'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-talk-make-view.js — 「新しいアイデアを話す」の窓のうち、GitHub に作る前に確かめる所の見た目（#6134・EPIC #6013）。
 *
 * 公開しないほうがよい言葉の印・画像の選び・「GitHub に出る文（公開されます）」・作るボタン・作っている途中と、できたあと。
 * 出る文・押せるかは talk-public.js が決める（daemon が書く文と同じ関数）。窓の枠・押したときの共通の所は monitor-talk-view.js。
 * 話した言葉・AI の文は `esc` か `lr` を通してから HTML に入れる。
 */

const TALK_MAKE_CSS = `
  .tk-marks { border-color: var(--ap-act-hand); }
  .tk-mark + .tk-mark { border-top: 1px solid var(--ap-line); margin-top: 12px; padding-top: 10px; }
  .tk-mark .tk-acts { margin-top: 6px; }
  :is(#talkscroll, #workscroll) .tk-mark input { flex: 1 1 200px; min-width: 0; min-height: 40px; box-sizing: border-box; font: inherit; color: var(--ap-ink); background: var(--ap-surface);
    border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: 6px 10px; }
  .tk-pub { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px; }
  .tk-pub > div { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
  .tk-pub img, #tkout img { display: block; height: 96px; max-width: 200px; object-fit: contain; background: var(--ap-surface); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-sm); }
  #tkout .tk-q { white-space: pre-wrap; border-left: 3px solid var(--ap-line); padding-left: 10px; margin: 4px 0; }
  #tkout h5 { margin: 10px 0 0; font-size: var(--ap-font-md); }
  #tkout .tk-title { font-weight: 700; }
`;

const TALK_MAKE_SCRIPT = String.raw`
let tkAdd = null;          // 「#N に足す」を選んで、足す文を見ているとき { id, issue }
let tkWords = {};          // 言い換えの書きかけ: 話の id → { もとの言葉: 代わりの言葉 }
let tkOutHtml = '';        // 前に描いた「GitHub に出る文」
let tkOutDoc = null;       // そのときの題と本文 { id, title, body }
const tkImgSrc = (t, n) => '="/talks/image?id=' + encodeURIComponent(t.id) + '&n=' + Number(n) + '"'; // 自分の daemon の画像（外は読まない）
const tkWordOf = (t, m) => { const typed = (tkWords[t.id] || {})[m.words]; return typed === undefined ? m.to || m.instead || '' : typed; };

function tkMarksHtml(t) {
  const marks = t.marks || [];
  if (!marks.length) return '';
  const open = marks.filter((m) => m.state === 'open').length;
  const words = (m) => ' data-words="' + esc(m.words) + '"';
  return '<div class="tk-form' + (open ? ' tk-marks' : '') + '" data-testid="talk-marks"><h4 id="tkmarks" tabindex="-1">' + (open ? '公開しないほうがよい言葉があります' : '公開しないほうがよい言葉は、全部決めました') + '</h4>'
    + marks.map((m, i) => '<div class="tk-mark" data-testid="talk-mark" data-state="' + esc(m.state) + '"><p><b>「' + esc(m.words) + '」</b> ' + (m.state === 'open' ? '<span class="kind a-hand">決めてください</span>' : '<span class="kind a-idle">' + (m.state === 'ok' ? '出してよい' : '「' + esc(m.to) + '」に言い換える') + '</span>') + '</p>'
      + '<p class="tk-sub">' + esc(m.why) + '</p><div class="tk-acts">'
      + '<input type="text" maxlength="200" aria-label="「' + esc(m.words) + '」の代わりの言葉" placeholder="代わりの言葉" data-act="tk-word" data-fk="w' + i + '" data-talk="' + esc(t.id) + '"' + words(m) + ' value="' + esc(m.to || m.instead || '') + '">'
      + tkBtn('tk-reword', '言い換える', { id: t.id, op: true, attr: words(m) }) + (m.state === 'ok' ? '' : tkBtn('tk-okword', '出してよい', { id: t.id, op: true, attr: words(m) })) + '</div></div>').join('') + '</div>';
}
function tkPubImagesHtml(t) {
  if (!t.images.length) return '';
  return '<div class="tk-form" data-testid="talk-publish"><h4>画像を公開しますか</h4><p class="tk-sub">選ぶまで出しません。写っている名前などを、1 枚ずつ確かめてください。</p><div class="tk-pub">' + t.images.map((im) => {
    const on = (t.publish || []).indexOf(im.n) >= 0;
    const n = Number(im.n);
    return '<div><a target="_blank" rel="noopener" href' + tkImgSrc(t, n) + '><img alt="画像 ' + n + ' を大きく見る" src' + tkImgSrc(t, n) + '></a><span class="kind ' + (on ? 'a-hand' : 'a-idle') + '">' + (on ? '公開する' : '公開しない') + '</span>'
      + tkBtn('tk-image', on ? '画像 ' + n + ' を出さない' : '画像 ' + n + ' を出す', { id: t.id, to: String(n), op: true, attr: ' data-n="' + n + '"' + (on ? '' : ' data-on="1"') }) + '</div>';
  }).join('') + '</div></div>';
}
// いま足す文を見ている EPIC。ほかの話を開いた・足せなくなったら null（ふつうの形に戻る）
const tkAddOf = (t) => (tkAdd && tkAdd.id === t.id && talkAdds(t).find((x) => x.issue === tkAdd.issue)) || null;
// 作れる行き先の、欄の下。「出る文」の中身とボタンの押せるかは paintTalkMake が入れる
function tkMakeHtml(t) {
  const add = tkAddOf(t);
  return tkPubImagesHtml(t) + '<div class="tk-form" data-testid="talk-out"><h4 id="tkouthead" tabindex="-1">' + (add ? lr('#' + add.issue) + ' に足す文（公開されます）' : 'GitHub に出る文（公開されます）') + '</h4>'
    + (add ? '<p class="tk-sub">' + lr('#' + add.issue) + ' の本文のうしろに入ります。もとの本文は変わりません。欄は空のままでも足せます。</p>' : '') + '<div id="tkout"></div></div>';
}
function tkMakeButtons(t) {
  const add = tkAddOf(t);
  if (add) return tkBtn('tk-add', 'この文を #' + add.issue + ' に足す', { id: t.id, to: String(add.issue), op: true, cls: 'vbtn a-check tk-main', attr: ' id="tkadd" data-testid="talk-add"' }) + tkBtn('tk-addback', '足さずに戻る', { id: t.id });
  const f = talkFirst(t);
  const asking = Boolean(talkAskWhy(t));
  // 案を待たせているあいだは、作るボタンの代わりに、案のボタンだけを出す。先に聞いていることがあれば、案はそのあと
  return (f.ready || asking ? (tkIsTask(t) ? tkTaskButton(t) : tkMakeButton(t)) : '') + (asking ? '' : tkFirstButtons(t)) + talkAdds(t).map((x) => tkBtn('tk-addto', '#' + x.issue + ' に足す', { id: t.id, to: String(x.issue), attr: ' data-testid="talk-addto"' })).join('');
}
const tkMakeButton = (t) => (talkMake(t) ? tkBtn('tk-make', talkMake(t).label, { id: t.id, op: true, cls: 'vbtn a-check tk-main', attr: ' id="tkmake" data-testid="talk-make"' }) : '');
/** now は、書きかけの欄を重ねた話。task は、定期タスクの作る画面に入る文のとき */
function tkOutOf(now, doc, task) {
  const publish = task ? [] : now.publish || [];
  const shown = (now.images || []).filter((im) => publish.indexOf(im.n) >= 0);
  let at = 0;
  return (doc.title ? '<p class="tk-title">' + lr(doc.title) + '</p>' : '') + talkBodyView(doc.body).map((r) => {
    if (r.kind === 'head') return '<h5>' + esc(r.text) + '</h5>';
    if (r.kind === 'quote') return '<p class="tk-q">' + lr(r.text) + '</p>';
    const im = r.kind === 'image' ? shown[at++] : null;
    return (im ? '<img alt="" src' + tkImgSrc(now, im.n) + '>' : '') + '<p>' + lr(r.text) + '</p>';
  }).join('')
    + '<p class="tk-sub">' + ((now.marks || []).some((m) => m.state === 'open') ? '印の付いた言葉が入っています。選ぶまで、GitHub には出しません。' : '押すと、公開しないほうがよい言葉が無いかを AI がもう一度見てから' + (task ? '作る画面を開きます。見つかったら、開かずにお知らせします。' : '書きます。見つかったら、書かずにお知らせします。'))
    + (shown.length ? '画像は ' + shown.length + ' 枚出します（撮った場所などの情報は落とします）。' : '画像は出しません。') + 'ほかに、' + (task ? 'この話と結ぶ' : '二重に作らない') + 'ための見えない印が 1 行入ります。</p>';
}
function paintTalkMake(now) {
  for (const el of Array.from(tkEl('talkbody').querySelectorAll('[data-act="tk-word"]'))) {
    const typed = (tkWords[now.id] || {})[el.dataset.words];
    if (typed !== undefined && el.value !== typed) el.value = typed;
  }
  const task = talkTaskMake(now, Date.now());
  const mk = talkMake(now) || task;
  const when = tkEl('tkwhen');
  if (when) { when.hidden = !(task && task.when); when.textContent = task && task.when ? '予定: ' + task.when + '（日本時間）' : ''; }
  const out = tkEl('tkout');
  const add = tkAddOf(now);
  if (!(add || mk) || !out) return;
  const doc = add ? talkAddition(now) : task ? talkTaskPublic(now) : talkPublic(now);
  tkOutDoc = { id: now.id, title: doc.title || '', body: doc.body, issue: add ? add.issue : null };
  const html = tkOutOf(now, doc, Boolean(task && !add));
  if (html !== tkOutHtml || !out.innerHTML) { out.innerHTML = html; tkOutHtml = html; }
  const b = tkEl(add ? 'tkadd' : task ? 'tktask' : 'tkmake');
  // 通信中の印（op-busy）が付いているあいだは、押せるかを触らない
  if (b && !b.classList.contains('op-busy')) b.disabled = !(add || mk).ok;
}
function talkWordInput(el) {
  const id = el.dataset.talk;
  (tkWords[id] || (tkWords[id] = {}))[el.dataset.words] = el.value;
}
const tkMadeWords = (made) => '#' + made.issue + (made.kind === 'epic' ? '（EPIC）' : '（小さなタスク）');
const tkAddedHtml = (made) => '<p class="tk-note ai" data-testid="talk-done">' + lr('#' + made.issue) + ' に足しました。設計するときに、ストーリーに入れるかを決めます。まだ作り始めません。</p>';
const tkMakingHtml = (t) => tkIsTask(t) ? '<p class="tk-note ai" role="status" data-testid="talk-making">公開しないほうがよい言葉が無いかを見ています。1〜2 分かかることがあります。</p>' : '<p class="tk-note ai" role="status" data-testid="talk-making">GitHub に書いています。公開しないほうがよい言葉が無いかを見てから書くので、1〜2 分かかることがあります。窓を閉じても続きます。</p>';
// Issue はできたが、並びに入れる所で止まったもの
const tkMadeHtml = (t) => '<p class="tk-note" role="status" data-testid="talk-made">' + lr(tkMadeWords(t.made)) + ' はできましたが、並びに入れる所で止まっています。続きをすると、そこから進みます（もう 1 つできることはありません）。</p>'
  + '<div class="tk-acts">' + tkBtn('tk-make', '続きをする', { id: t.id, op: true, cls: 'vbtn a-check tk-main' }) + tkBtn('tk-stop', 'やめる', { id: t.id, op: true }) + '</div>';
const tkDoneHtml = (made) => made.kind === 'added' ? tkAddedHtml(made) : '<p class="tk-note ai" data-testid="talk-done">' + lr(tkMadeWords(made)) + ' を作りました。' + (made.kind === 'epic' ? '設計を待つ並びのいちばん下に入りました。まだ作り始めません。'
  : 'autopilot がすぐ作り始めます。' + (lastBoard && lastBoard.paused ? 'いまは一時停止中なので、再開してから始めます。' : '')) + '</p>';

// issue があれば、その EPIC に足す。無ければ新しく作る
async function makeTalkNow(id, issue) {
  // 押したときに見えていた文を送る。daemon は、いまの文と違えば書かない（D11）。書きかけを送った応答には、ほかの画面の変更が混ざるので、送る前のものを使う
  const doc = tkOutDoc && tkOutDoc.id === id && tkOutDoc.issue === (issue || null) ? tkOutDoc : { title: '', body: '' };
  await flushTalkFields();
  const t = getTalk(id);
  if (!t) return;
  putTalk(Object.assign({}, t, { making: true }));
  renderTalk();
  const had = (t.marks || []).filter((m) => m.state === 'open').length;
  const r = issue
    ? await talkOp((o) => runOp({ op: 'talks/add', ...o }), id, { issue, text: doc.body }, { ok: (j) => '#' + j.talk.result.issue + ' に足しました' + (j.warn ? '。' + j.warn : '') })
    : await talkOp((o) => runOp({ op: 'talks/make', ...o }), id, { title: doc.title, text: doc.body }, { ok: (j) => tkMadeWords(j.talk.result) + ' を作りました' + (j.warn ? '。' + j.warn : '') });
  const now = getTalk(id);
  if (r || !now) return;
  // 返事が無かったとき。まだ作っている最中なら、次の読み直しでそう見える
  if (now.making && now.rev === t.rev) { putTalk(Object.assign({}, now, { making: false })); renderTalk(); }
  if (tkShown && tkOpen === id && (now.marks || []).filter((m) => m.state === 'open').length > had) tkEl('tkmarks').focus();
}
async function talkMakeAction(act, b) {
  const id = b.dataset.talk;
  const words = b.dataset.words;
  if (act === 'tk-make') { await makeTalkNow(id); return; }
  if (act === 'tk-add') { await makeTalkNow(id, Number(b.dataset.to)); return; }
  if (act === 'tk-addto') { tkAdd = { id, issue: Number(b.dataset.to) }; renderTalk(); if (tkEl('tkouthead')) tkEl('tkouthead').focus(); return; }
  if (act === 'tk-addback') { const to = tkAdd && tkAdd.issue; tkAdd = null; renderTalk(); tkFocus('tk-addto' + to); return; }
  if (act === 'tk-image') { await talkOp((o) => runOp({ op: 'talks/images', ...o }), id, { n: Number(b.dataset.n), on: b.dataset.on === '1' }, { ok: () => '' }, 'tk-image' + b.dataset.n); return; }
  if (act !== 'tk-reword' && act !== 'tk-okword') return;
  const t = getTalk(id);
  const m = t && (t.marks || []).find((x) => x.words === words);
  if (!m) return;
  if (await talkOp((o) => runOp({ op: 'talks/mark', ...o }), id, act === 'tk-reword' ? { words, to: tkWordOf(t, m) } : { words }, { ok: () => '' }, 'tkmarks') && tkWords[id]) delete tkWords[id][words];
}
`;

module.exports = { TALK_MAKE_CSS, TALK_MAKE_SCRIPT };
