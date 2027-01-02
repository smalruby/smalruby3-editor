'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-work-view.js — EPIC・小さなタスクの所で「聞く・頼む」窓の見た目と、「新しい答え」の印（#6273・EPIC #6098）。
 *
 * monitor.js の HTML に差しこむ CSS・窓の枠・ページのスクリプトの断片（文字列）。所の決め方・印・様子は monitor-work.js が決める。
 * 話の中身の部品（画像・貼る文・ボタン）と 1 つの話への操作は「新しいアイデアを話す」の窓（monitor-talk-view.js）のものを使う。
 * 書く欄（#workbox）は枠に置いたまま描き直さず、#workbody だけを入れかえる。言葉・AI の文は `esc` か `lr` を通す。
 */

const WORK_CSS = `
  /* ---- 作業の所で聞く・頼む（#6273・docs/autopilot/design-system.md） ---- */
  #workmodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 65; }
  #workmodal.open { display: flex; }
  #workmodal .mbox { width: min(94vw, 860px); max-height: 96vh; }
  #worktitle { font-size: var(--ap-font-lg); display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0; overflow-wrap: anywhere; }
  #worktitle .kind { font-size: var(--ap-font-sm); }
  #workscroll { padding: 0 16px 16px; overflow: auto; font-size: var(--ap-font-md); line-height: 1.6; }
  #workscroll p { margin: 0; overflow-wrap: anywhere; }
  #workscroll .vbtn, #workscroll .ibtn { min-height: 40px; padding: 6px 16px; font-size: var(--ap-font-md); font-weight: 700; white-space: normal; }
  #workscroll [hidden] { display: none; }
  #workbox { width: 100%; box-sizing: border-box; display: block; font: inherit; color: var(--ap-ink); background: var(--ap-surface-2); margin-top: 8px;
    border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: 8px 10px; min-height: 84px; max-height: 40vh; resize: vertical; field-sizing: content; }
  .wk-h { display: inline-flex; align-items: center; min-height: 40px; box-sizing: border-box; margin: 0 0 8px; padding: 6px 16px; border-radius: var(--ap-radius-md);
    background: var(--ap-act-check); color: var(--ap-on-solid); font-size: var(--ap-font-md); font-weight: 700; }
  #workscroll .vbtn#worksend { min-height: 44px; padding: 8px 22px; }
  .wk-one { padding: 10px 0; border-bottom: 1px solid var(--ap-line); }
  .wk-one > .tk-acts { margin-top: 8px; }
  .wk-sub { margin: 12px 0 0; font-size: var(--ap-font-md); }
  .wk-list { margin: 4px 0 0; padding-left: 20px; overflow-wrap: anywhere; }
  .wk-ans { margin-top: 10px; }
  .wk-text { margin: 8px 0 0; padding: 8px 10px; background: var(--ap-surface-2); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
  .fl-cd .wk-hold { margin: 6px 0 0; font-size: var(--ap-font-sm); overflow-wrap: anywhere; }
  #workask { padding-top: 12px; }
  .wk-new { border: 0; font: inherit; font-size: var(--ap-font-sm); cursor: pointer; }
  button.wk-new { min-height: 26px; }
  .fl-cd .wk-ask { margin-top: 6px; }
  @media (max-width: 899px) { #workscroll { padding: 0 14px 14px; } button.wk-new, .fl-cd .wk-ask { min-height: 36px; } }
`;

const WORK_MODAL_HTML = `<div id="workmodal" data-testid="work-window"><div class="mbox" role="dialog" aria-modal="true" aria-labelledby="worktitle">
  <div class="mbox-h"><h3 id="worktitle">聞く・頼む</h3><button type="button" class="ibtn" data-act="wk-close" data-testid="work-close">✕ 閉じる</button></div>
  <div id="workscroll">
    <div id="workbody" data-testid="work-body"></div>
    <div id="workask"><h4 class="wk-h">聞く・頼む</h4>
      <p class="tk-sub" id="worknote" data-testid="work-note">作業は止まりません。答えは、ここに付きます。</p>
      <textarea id="workbox" data-testid="work-box" aria-label="聞く・頼む" aria-describedby="worknote" maxlength="20000" placeholder="例: この数字の出どころを教えて"></textarea>
      <div id="workimgs" class="tk-imgs" data-testid="work-images"></div>
      <div class="tk-acts"><button type="button" class="vbtn a-check" id="worksend" data-act="wk-send" data-op-key="talks/ask" data-testid="work-send">聞く</button>
        <button type="button" class="ibtn" id="workattach" data-act="wk-attach" data-testid="work-attach">画像を付ける</button>
        <input type="file" id="workfile" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden></div>
      <p class="tk-sub" id="workstop" data-testid="work-stop-note">止めたいときは、頼みを送ってから［設計に戻す］を選びます。これまでどおり GitHub で止めることもできます（Status と 🙋）。</p></div>
  </div>
</div></div>`;

const WORK_SCRIPT = String.raw`
const WORK_BOX_KEY = 'autopilot:workBox'; // 送る前の言葉。{ 所の番号: 文 }
let wkShown = false;
let wkAsked = null;     // 開いた番号（子の所なら、子の番号のまま送る）
let wkPlace = null;     // どこの話か（workPlace）
let wkTalks = [];       // その所の話（アイデアの話も）
let wkLoaded = false;
let wkFailed = false;
let wkGone = null;      // 消すかを確かめている話の id
let wkImages = [];      // 送る前の画像
let wkHtml = '';
let wkBack = null;
let wkTimer = null;
let wkSeen = {};        // 見えている答え: 話の id → 見え始めた時刻（送ったら true）
let wkBoxes = {};
try { wkBoxes = JSON.parse(localStorage.getItem(WORK_BOX_KEY) || '{}') || {}; } catch (e) { /* storage 不可でも動く */ }

function wkKeepBox() {
  const v = document.getElementById('workbox').value;
  if (v) wkBoxes[wkPlace.issue] = v; else delete wkBoxes[wkPlace.issue];
  try { localStorage.setItem(WORK_BOX_KEY, JSON.stringify(wkBoxes)); } catch (e) { /* storage 不可でも動く */ }
}
const wkKeepImages = (n, list) => tkDb('readwrite', (s) => s.put(list, 'work-' + n));
function wkPaintImages() {
  document.getElementById('workimgs').innerHTML = wkImages.map((im, i) => '<figure><img alt="付けた画像 ' + (i + 1) + '" src="data:' + esc(im.type) + ';base64,' + esc(im.data) + '">'
    + '<button type="button" class="ibtn" data-act="wk-unattach" data-i="' + i + '" aria-label="画像 ' + (i + 1) + ' を外す">外す</button></figure>').join('');
}
async function wkAddImages(files) {
  const list = wkImages;
  const n = wkPlace.issue;
  await tkReadImages(files, () => list);
  wkKeepImages(n, list);
  wkPaintImages();
}

// ---- 印と入口（作業机・流れ・表から呼ぶ） ----
const workNewsOf = (issue) => workNews(lastTalks).find((x) => x.issue === issue) || null;
const workMark = (issue) => (workNewsOf(issue) ? '<button type="button" class="kind c-done wk-new" data-act="wk-open" data-issue="' + Number(issue) + '" data-testid="work-new">新しい答え</button>' : '');
const workBtn = (issue, label) => '<button type="button" class="ibtn wk-ask" data-act="wk-open" data-issue="' + Number(issue) + '" data-testid="work-open">' + (label || '聞く・頼む') + '</button>';
// 確かめがこれからある所か。済んだもの・設計待ち・設計に戻したものには、進む先の確かめが無い（#6327）
const wkAhead = (issue) => ['going', 'stopped'].indexOf(flowNow((lastBoard || {}).items, issue, (lastBoard || {}).finished)) >= 0;
// 確かめに進まないわけ（D87）。本文に足すのを待つもの（設計待ち）は数えない
const workHoldHtml = (issue, talks, more) => { const text = wkAhead(issue) ? workHoldText(workHold(talks || lastTalks, issue, (lastBoard || {}).items).filter((t) => t.phase !== 'add')) : ''; return text ? '<p class="tk-sub wk-hold" data-testid="work-hold">⏳ ' + esc(text + (more || '')) + '</p>' : ''; };
// 人間の番ではないので、作業机の数に入れない（D48）
function workNewsHtml() {
  const rows = workNews(lastTalks);
  return rows.length ? '<div data-testid="desk-news"><div class="dk-h">新しい答え · ' + rows.length + '</div>' + rows.map((r) => '<div class="dk-row" data-testid="desk-news-row" data-issue="' + (r.issue || '') + '"><div class="dk-title"><span class="tt">' + esc(r.text) + '</span></div>'
    + '<div class="dk-meta">' + (r.issue ? ilink(r.issue) : '') + '<span class="dk-now">' + (r.issue ? esc((findItem(r.issue) || {}).title || '') : '「新しいアイデアを話す」で聞いたこと') + (r.n > 1 ? '（' + r.n + ' つ）' : '') + '</span><span class="acts-r">' + (r.issue ? workBtn(r.issue, '答えを見る') : tkBtn('tk-show', '答えを見る', { id: r.talk })) + '</span></div></div>').join('') + '</div>' : '';
}
// 済んで板から外れた EPIC も、番号で探すと開ける
function workFindHtml() {
  const m = /^#?([1-9][0-9]{0,8})$/.exec(String(findQuery() || '').trim());
  return m ? '<div class="dk-ask" data-testid="desk-work-find"><span>#' + m[1] + ' のことを、作業を止めずに聞けます</span>' + workBtn(m[1]) + '</div>' : '';
}
const workMenuEntry = (it) => (it.kind === 'Task' ? { label: '💬 聞く・頼む', note: '定期タスクは GitHub で直す', disabled: true }
  : { label: '💬 聞く・頼む', note: '作業は止まらない', act: () => openWork(it.issue) });

// ---- 描く ----
// 小さなタスクの所では、EPIC の言葉を使わない（#6277）。EPIC にして止めているあいだも同じ
const wkSmall = () => Boolean(wkPlace.returned ? wkPlace.returned.small : wkPlace.small);
const WK_STOP = (small) => '止めたいときは、頼みを送ってから［' + (small ? 'EPIC にする' : '設計に戻す') + '］を選びます。これまでどおり GitHub で止めることもできます（Status と 🙋）。';
const wkTime = (ms) => esc(talkClock(ms, Date.now()));
const wkListHtml = (title, rows, id) => (rows && rows.length ? '<div class="tk-sub" data-testid="' + id + '"><b>' + title + '</b><ul class="wk-list">' + rows.map((x) => '<li>' + lr(x) + '</li>').join('') + '</ul></div>' : '');
function wkReplyHtml(t) {
  const r = t.reply;
  const before = t.before ? '<p class="tk-words" data-testid="work-before"><b>AI</b>' + lr(t.before) + '</p>' : '';
  if (t.way === 'design' && t.phase === 'reading') return before + '<p class="tk-note ai" role="status" data-testid="work-summing">' + (t.small ? 'EPIC にした' : '設計に戻した') + 'ので、合意の何が変わるかを、AI がまとめています。<b>' + wkTime(t.etaAt) + ' ごろ</b>までにできます（めやす）。できたら見せるので、本文に足すかを決めてください。</p>';
  if (t.way === 'design' && t.phase === 'late') return before + '<p class="tk-note" role="status" data-testid="work-late">めやす（' + wkTime(t.etaAt) + '）を過ぎても、まとめができていません。作業は止まったままです。' + (t.error ? 'わけ: ' + lr(t.error) : '') + '</p>';
  if (t.phase === 'reading') return '<p class="tk-note ai" role="status" data-testid="work-reading">読みました。<b>' + wkTime(t.etaAt) + ' ごろ</b>までに答えます（めやす）。過ぎたら、作業机に出ます。'
    + (lastBoard && lastBoard.paused ? 'いまは一時停止中なので、再開してから読みます。' : '') + '</p>';
  if (t.phase === 'late' && !t.fix) return '<p class="tk-note" role="status" data-testid="work-late">めやす（' + wkTime(t.etaAt) + '）を過ぎても、答えが付いていません。' + (t.error ? 'わけ: ' + lr(t.error) : '') + '</p>';
  if (!r) return t.paste ? '<p class="tk-note">答えを待たずに、ホストに貼る文にしました。</p>' : '';
  return before + '<div class="wk-ans" data-testid="work-answer">'
    + (r.text ? '<p class="tk-words"><b>AI</b>' + lr(r.text) + '</p>' : '')
    + (r.request ? '<p class="tk-words"><b>AI</b>' + (r.kind === 'maker' ? '作っている AI に聞きます: ' : '頼みを受け取りました: ') + lr(r.request) + '</p>' : '')
    + (r.kind === 'host' ? '<p class="tk-words"><b>AI</b>ここでは答えられませんでした。分かった所までを、ホストの Claude に貼る文にしました。</p>' : '')
    + wkListHtml('見た所', r.saw, 'work-saw') + wkListHtml('確かめていません', r.unsure, 'work-unsure') + wkFixHtml(t) + '</div>';
}
// 頼んだことのいま（talk-fix.js）。作業は止めず、切れ目で直す
function wkFixHtml(t) {
  const f = t.fix;
  if (!f) return '';
  const ask = t.reply.kind === 'maker';
  if (f.said) return '<p class="tk-words" data-testid="work-fixed"><b>AI</b>' + (f.did === 'fixed' ? '直しました: ' : '') + lr(f.said) + '</p>' + (t.result && t.result.by ? '<p class="tk-sub">' + lr('直した所: #' + t.result.by) + '</p>' : '');
  if (t.phase === 'add') return '<div class="tk-form" data-testid="work-add"><h4>' + lr('#' + t.issue) + ' の本文に足す文（公開されます）</h4><p class="tk-sub">設計待ちなので、設計のときに読みます。もとの本文は変わりません。</p><div class="wk-text" data-testid="work-add-text">' + esc(t.addText || '') + '</div></div>' + tkMarksHtml(t) + tkPubImagesHtml(t);
  if (t.phase === 'changes') return '<div class="tk-note" role="status" data-testid="work-changes"><b>合意した内容を変えます。</b>まだ直していません。<p>変わること: ' + lr(t.reply.changes || '') + '</p><p class="tk-sub">' + wkChooseHtml(t) + '</p></div>';
  if (wkPlace.returned && !f.error && f.state !== 'given' && ['fixing', 'late'].indexOf(t.phase) >= 0) return '<p class="tk-note" role="status" data-testid="work-waiting-design">' + lr('#' + wkPlace.returned.epic) + (wkPlace.returned.small ? ' を EPIC にした' : ' を設計に戻した') + 'ので、もう一度合意するまで待ってから' + (ask ? '答えます' : '直します') + '。</p>';
  if (t.phase === 'late') return '<p class="tk-note" role="status" data-testid="work-late">' + (f.error ? (ask ? '答えられませんでした。' : '直せませんでした。') + 'わけ: ' + lr(f.error) : 'めやす（' + wkTime(f.etaAt) + '）を過ぎても、' + (ask ? '答えが付いていません。' : '直っていません。')) + (f.to ? lr('#' + f.to) + ' の AI には渡してあります。' : '') + '</p>';
  if (t.phase !== 'fixing') return '';
  return '<p class="tk-note ai" role="status" data-testid="work-fixing">' + (f.state === 'given' ? lr('#' + f.to) + ' を作っている AI に渡しました。' : '作業は止めずに、いまの作業の切れ目で、作っている AI に渡します。') + '<b>' + wkTime(f.etaAt) + ' ごろ</b>までに' + (ask ? '答えます' : '直します') + '（めやす）。過ぎたら、作業机に出ます。</p>';
}
// 選べる道の名前だけを並べる。選べない道を、文や見出しに出さない
function wkWayNames(t, design, later) {
  const w = t.ways || {};
  return [w.design ? design : '', w.later ? later : ''].filter(Boolean);
}
// 合意を変える頼みで、人間に決めてもらう文。設計しなおした頼み（redone）のように道が 1 つも無いときは、いつも出ている 2 つのボタンを案内する
function wkChooseHtml(t) {
  const w = t.ways || {};
  // 済んだ小さなタスクでは、道は 1 つだけ（D90）
  if (!wkPlace.returned && t.small && w.later && !w.design) return lr('#' + t.issue) + ' はもう済んでいるので、別の小さなタスクにするかを決めてください。';
  const names = (w.sumText ? ['まとめを本文に足すか'] : []).concat(wkWayNames(t, t.small ? 'EPIC にするか' : '設計に戻すか', t.small ? '別の小さなタスクにするか' : 'あとの EPIC に入れるか'));
  return (wkPlace.returned ? (t.small ? 'もう EPIC にしてあります。' : 'もう設計に戻してあります。') : '') + (names.length ? names : ['言い直すか', 'ホストに貼る文にするか']).join('、') + 'を選んでください。' + (wkPlace.returned || !wkAhead(t.issue) ? '' : '選ぶまで、確かめには進みません。');
}
// 合意を変えるときの 2 つの道（#6276）。公開される文と、押すと起きることを、押す前に見せる
function wkWaysHtml(t) {
  const w = t.ways;
  if (!w) return '';
  const text = (s) => '<h4>GitHub に出る文（公開されます）</h4><div class="wk-text">' + esc(s) + '</div>';
  const small = Boolean(t.small);
  const back = small ? 'EPIC にする' : '設計に戻す';
  const design = w.design ? '<div class="tk-form" data-testid="work-return"><p><b>' + back + '</b></p><p class="tk-sub">' + lr('#' + t.issue) + ' の作業はすぐ止まります。' + (small ? 'この Issue が、そのまま EPIC になります。' : '') + 'できている所は残ります。設計の並びのいちばん下に入り、もう一度合意するまで始まりません。設計の相談が始まるまでは［続きから動かす］で取り消せます。</p>'
    + text(w.designText) + (w.marks ? '<p class="tk-sub">すぐ止まります。まとめは、印の付いた言葉をどうするか決めてから足します。</p>' : '')
    + '<div class="tk-acts">' + tkBtn('wk-return', back, { id: t.id, to: t.id, op: true, cls: 'vbtn a-hand' }) + '</div></div>' : '';
  const later = w.later && small ? '<div class="tk-form" data-testid="work-later"><p><b>別の小さなタスクにする</b></p><p class="tk-sub">' + (w.now === 'going' ? workNowText(w.now, t.issue) : '') + '下のまとめを入れた、新しいアイデアが開きます。まだ GitHub には出ません。足りない欄を書き、公開される文を見てから作ります。</p>'
    + '<h4>新しいアイデアに入る文</h4><div class="wk-text">' + esc(w.laterText) + '</div><div class="tk-acts">' + tkBtn('wk-later', '別の小さなタスクにする', { id: t.id, to: t.id, op: true, cls: 'vbtn a-check' }) + '</div></div>'
    : w.later ? '<div class="tk-form" data-testid="work-later"><p><b>あとの EPIC に入れる</b></p><p class="tk-sub">' + lr(workNowText(w.now, t.issue)) + '頼みは、' + lr('#' + t.issue) + ' のあとの EPIC の子になります。</p>'
    + text(w.laterText) + '<div class="tk-acts">' + tkBtn('wk-later', 'あとの EPIC に入れる', { id: t.id, to: t.id, op: true, off: w.marks, tip: w.marks ? '先に、公開しないほうがよい言葉をどうするか決めてください' : '', cls: 'vbtn a-check' }) + '</div></div>' : '';
  const sum = w.sumText ? '<div class="tk-form" data-testid="work-summary"><h4>' + lr('#' + t.issue) + ' の本文に足すまとめ（公開されます）</h4><div class="wk-text">' + esc(w.sumText) + '</div><div class="tk-acts">'
    + tkBtn('wk-summary', 'まとめを本文に足す', { id: t.id, to: t.id, op: true, off: w.marks, tip: w.marks ? '先に、公開しないほうがよい言葉をどうするか決めてください' : '', cls: 'vbtn a-check' }) + '</div></div>' : '';
  const all = design + later + sum;
  if (!all) return '';
  const marks = t.phase === 'add' ? '' : tkMarksHtml(t);
  // 済んだ小さなタスクでは、道が 1 つしか無いので、たたまない（D90）
  return t.phase === 'changes' || t.phase === 'returned' || workOver(t) ? marks + all : '<details class="fy-fold" data-testid="work-ways" data-wk-fold="' + t.id + '"><summary>' + wkWayNames(t, '作業を止めて' + back, small ? '別の小さなタスクにする' : 'あとの EPIC に入れる').join('・') + '</summary>' + marks + all + '</details>';
}
// 止まった EPIC の帯。子の所でも同じものが出る
function wkReturnedHtml(r) {
  if (!r) return '';
  return '<div class="tk-note" role="status" data-testid="work-returned"><b>' + lr('#' + r.epic) + (r.small ? ' は EPIC にした' : ' は設計に戻した') + 'ので、作業は止まっています。</b>できている所は残っています。'
    + (r.wrote ? '' : 'まだ GitHub に書けていません（あとで自動で書きます）。') + (r.undo ? '<div class="tk-acts"><button type="button" class="vbtn a-check" data-act="wk-go-on" data-issue="' + Number(r.epic) + '" data-fk="wk-go-on" data-op-key="' + esc(opKey('talks/go-on', r.epic)) + '" data-testid="work-go-on">続きから動かす</button></div><p class="tk-sub">' + (r.small ? 'EPIC にするのを取り消し、小さなタスクのまま、止めたところから続けます。' : '合意した内容は、戻す前のままになります。') + '足した文は、消さずに「取り消しました」と書き足します。</p>'
      : r.broken ? '<p class="tk-sub">止めた記録が壊れています。GitHub で本文の「前の合意:」を「合意:」に直し（小さなタスクを EPIC にしていたものは、Project の Kind を Issue に戻し、🧭 tracking が付いていれば外し）、一覧が新しくなると［続きから動かす］が出ます。</p>' : '<p class="tk-sub">設計の相談が始まっています。相談で合意すると、続きが動きます。</p>') + '</div>';
}
// 済んだ話の結果。言葉は「前に話したこと」の札と同じ（workState）。答えと直したものは、その文がもう出ている（#6327）
function wkResultHtml(t) {
  if (t.state !== 'done' || !t.result || ['answer', 'fixed'].indexOf(t.result.kind) >= 0) return '';
  const s = workState(t);
  return '<div class="tk-note end" data-testid="work-result"><p><span class="kind c-' + s.tone + '">' + esc(s.label) + '</span> ' + lr(workWent(t)) + '</p>'
    + (t.result.kind === 'small' ? '<div class="tk-acts">' + tkBtn('tk-show', '新しいアイデアを開く', { id: t.result.talk, to: t.id }) + '</div>' : '') + '</div>';
}
function wkTalkHtml(t) {
  const ended = ['stopped', 'closed'].indexOf(t.state) >= 0;
  const waiting = ['reading', 'late', 'fixing', 'changes', 'add'].indexOf(t.phase) >= 0;
  const openMark = (t.marks || []).some((m) => m.state === 'open');
  const open = t.state !== 'done' && !ended;
  const gone = wkGone === t.id ? '<span class="tk-sub">消すと、戻せません。GitHub に出したものは変わりません。</span>' + tkBtn('wk-remove', '消す', { id: t.id, to: t.id, op: true, cls: 'vbtn a-hand' }) + tkBtn('wk-keep', '消さない', { id: t.id, to: t.id })
    : tkBtn('wk-ask-remove', '消す', { id: t.id, to: t.id });
  return '<section class="wk-one" data-testid="work-talk" data-wk="' + t.id + '" data-phase="' + esc(t.phase || t.state) + '"><p class="tk-words"><b>人間</b>' + esc(t.text.trim() || '（画像だけ）') + '</p>' + tkImgs(t)
    + '<p class="tk-sub">' + wkTime(t.at) + (t.about ? ' · ' + lr('#' + t.about) + ' のこと' : '') + (workUnseen(t) ? ' <span class="kind c-done">新しい答え</span>' : '') + (ended ? ' · ' + esc(workState(t).label) : '') + '</p>'
    + (ended ? '' : wkReplyHtml(t)) + (workUnseen(t) ? '<i data-wk-end="' + t.id + '"></i>' : '')
    + wkResultHtml(t)
    + (t.paste ? tkPasteHtml(t, open) : '') + (ended ? '' : wkWaysHtml(t))
    + '<div class="tk-acts">' + (t.phase === 'add' ? tkBtn('wk-add', 'この文を #' + t.issue + ' に足す', { id: t.id, to: t.id, op: true, off: openMark, tip: openMark ? '先に、公開しないほうがよい言葉をどうするか決めてください' : '', cls: 'vbtn a-check' }) : '')
    + (t.phase === 'late' && !workOver(t) ? tkBtn('tk-again', 'もう一度頼む', { id: t.id, to: t.id, op: true, cls: 'vbtn a-check' }) : '') + (t.phase === 'late' || t.phase === 'changes' ? tkBtn('wk-pick', 'ホストに貼る文にする', { id: t.id, to: t.id, op: true }) : '')
    + (t.paste ? tkCopyButton(t, open) + (open ? tkBtn('tk-handed', '渡した', { id: t.id, op: true }) : '') : '')
    + (waiting ? tkBtn('wk-redo', '言い直す', { id: t.id, to: t.id, op: true }) + tkBtn('tk-stop', 'やめる', { id: t.id, op: true }) : '') + gone + '</div></section>';
}
const wkIdeaHtml = (t) => '<section class="wk-one" data-testid="work-idea"><p class="tk-words"><b>人間</b>' + esc(t.text.trim() || '（画像だけ）') + '</p>' + tkImgs(t)
  + (t.answers || []).map((a) => '<p class="tk-words"><b>AI</b>' + lr(a.ask) + '</p><p class="tk-words"><b>人間</b>' + esc(a.text.trim() || '（画像だけ）') + '</p>').join('')
  + '<div class="tk-acts"><span class="tk-sub">' + wkTime(t.at) + '</span>' + tkBtn('tk-show', 'この話を開く', { id: t.id, to: t.id }) + '</div></section>';
function workBodyHtml() {
  const p = wkPlace;
  if (!p.ok) return '<p class="tk-note" data-testid="work-cannot">' + esc(p.why) + '</p><p class="tk-sub">' + lr('#' + wkAsked) + '</p>';
  const at = workTalks(wkTalks, p.issue);
  return wkReturnedHtml(p.returned) + (p.about ? '<p class="tk-sub" data-testid="work-about">' + lr('#' + p.about + ' は #' + p.issue + ' の子なので、話は #' + p.issue + ' にまとめて残します。') + '</p>' : '')
    + (p.known ? '' : '<p class="tk-sub" data-testid="work-unknown">' + lr('#' + (p.about || p.issue)) + ' は、いまの一覧にありません。済んだ EPIC・小さなタスクなら、そのまま聞けます（送るときに GitHub で確かめます）。</p>')
    + (wkFailed ? '<p class="tk-note">前に話したことを読めませんでした。つながったら、読み直します。</p>' : wkLoaded ? '' : '<p class="tk-sub">読んでいます…</p>')
    + (at.idea.length ? '<h4 class="wk-sub">アイデアのときに話したこと</h4>' + at.idea.map(wkIdeaHtml).join('') + (at.here.length ? '<h4 class="wk-sub">ここで話したこと</h4>' : '') : '')
    + at.here.map(wkTalkHtml).join('') + (p.returned ? '' : workHoldHtml(p.issue, at.here, '直したものが入るか、やめる・ホストに貼る文にすると進みます。'));
}
// 題の行。番の札は決め直さず、表・流れと同じもの（boardTurns）を写す
function wkTitleHtml() {
  const turn = lastTurns[wkPlace.issue];
  const who = turn && (FLOW_WHO[turn.key] || [turn.label, turn.human ? 'c-human' : 'c-idle']);
  return (who ? '<span class="kind ' + who[1] + '">' + esc(who[0]) + '</span>' : '') + ilink(wkPlace.issue) + '<span>' + esc(shortTitle(wkPlace.title || (findItem(wkPlace.issue) || {}).title || '')) + '</span>';
}
function renderWork() {
  if (!wkShown) return;
  const title = document.getElementById('worktitle');
  const head = wkTitleHtml();
  if (title.dataset.html !== head) { title.innerHTML = head; title.dataset.html = head; }
  document.getElementById('workask').hidden = !wkPlace.ok;
  document.getElementById('workstop').textContent = WK_STOP(wkSmall());
  const html = workBodyHtml();
  if (html === wkHtml) return;
  const el = document.getElementById('workbody');
  const a = document.activeElement;
  const fk = a && el.contains(a) && a.dataset ? a.dataset.fk : null;
  const inside = Boolean(a && el.contains(a));
  // 読み直しで描き直しても、人間が開いた欄は開いたままにする
  const opened = Array.from(el.querySelectorAll('details[open][data-wk-fold]')).map((x) => x.dataset.wkFold);
  el.innerHTML = html;
  wkHtml = html;
  for (const x of Array.from(el.querySelectorAll('details[data-wk-fold]'))) x.open = opened.indexOf(x.dataset.wkFold) >= 0;
  applyBusy();
  if (inside) (Array.from(el.querySelectorAll('[data-fk]')).find((x) => x.dataset.fk === fk && !x.disabled) || document.getElementById('workbox')).focus();
}
async function loadWork() {
  const n = wkAsked;
  const r = await fetch('/talks?issue=' + n).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!wkShown || wkAsked !== n) return;
  wkFailed = !r;
  if (r) {
    wkLoaded = true;
    if (r.place.issue !== wkPlace.issue) wkMoveBox(r.place); else wkPlace = r.place;
    wkTalks = takeTalks(r.talks);
  }
  renderWork();
}
// どの EPIC の子かが、あとで分かったとき。書いた言葉と画像を親の所へ移し、親の所の書きかけも残す
function wkMoveBox(place) {
  const box = document.getElementById('workbox');
  const old = wkPlace.issue;
  const at = place.issue;
  delete wkBoxes[old];
  wkPlace = place;
  box.value = [wkBoxes[at], box.value].filter((x) => x && x.trim()).join('\n\n');
  wkKeepBox();
  const read = (n) => tkDb('readonly', (s) => s.get('work-' + n)).then((list) => (Array.isArray(list) ? list : []));
  Promise.all([read(at), read(old)]).then(([there, here]) => {
    if (!wkShown || wkPlace.issue !== at) return;
    const all = there.concat(wkImages.length ? wkImages : here).slice(0, TALK_IMAGES_MAX);
    if (!all.length) return;
    wkImages = all;
    wkPaintImages();
    wkKeepImages(at, all).then(() => wkKeepImages(old, []));
  });
}
const syncWork = () => { if (wkShown) return loadWork(); };

// ---- 見たこと。答えの終わりが画面に 1 秒入ったら、daemon に残す（ほかの画面でも消える） ----
// 「新しいアイデアを話す」の窓（#6275）でも同じ
function lookAtAnswers(scroll, body) {
  const box = document.getElementById(scroll).getBoundingClientRect();
  const now = Date.now();
  for (const el of document.querySelectorAll(body + ' [data-wk-end]')) {
    const id = el.dataset.wkEnd;
    if (wkSeen[id] === true) continue;
    const rect = el.getBoundingClientRect();
    if (document.visibilityState !== 'visible' || !workShown(rect, box, 1000)) { delete wkSeen[id]; continue; }
    if (!wkSeen[id]) wkSeen[id] = now;
    if (!workShown(rect, box, now - wkSeen[id])) continue;
    wkSeen[id] = true;
    runOp({ op: 'talks/seen', key: opKey('talks/seen', id), body: { id }, ok: () => '', err: () => null, onOk: (j) => { putTalk(j.talk); delete wkSeen[id]; rerender(); renderTalk(); }, // 聞き直すと、同じ話に次の答えが付く
      onErr: () => setTimeout(() => { if (wkSeen[id] === true) delete wkSeen[id]; }, 60000) });
  }
}

// ---- 押したとき ----
async function openWork(issue, from) {
  const n = Number(issue);
  if (wkShown && wkAsked === n) return;
  const a = from || document.activeElement;
  if (tkShown) closeTalk();
  if (wkShown) wkKeepBox();
  else wkBack = a && a !== document.body ? { el: a, act: a.dataset && a.dataset.act, issue: a.dataset && a.dataset.issue } : null;
  wkShown = true;
  wkAsked = n;
  wkPlace = workPlace((lastBoard || {}).items || [], n);
  wkTalks = lastTalks.filter((t) => t.purpose === 'work' && t.issue === wkPlace.issue);
  wkLoaded = false; wkFailed = false; wkGone = null; wkHtml = ''; wkSeen = {}; wkImages = [];
  const box = document.getElementById('workbox');
  box.value = wkBoxes[wkPlace.issue] || '';
  wkPaintImages();
  const at = wkPlace.issue;
  tkDb('readonly', (s) => s.get('work-' + at)).then((list) => { if (Array.isArray(list) && wkShown && wkPlace.issue === at && !wkImages.length) { wkImages = list; wkPaintImages(); } });
  document.getElementById('workmodal').classList.add('open');
  renderWork();
  clearInterval(wkTimer);
  wkTimer = setInterval(() => lookAtAnswers('workscroll', '#workbody'), 300);
  if (wkPlace.ok) box.focus(); else document.querySelector('#workmodal [data-act="wk-close"]').focus();
  await loadWork();
  if (!wkShown || wkAsked !== n) return;
  // 新しい答えがあれば、いちばん古いものから見せる
  const end = document.querySelectorAll('#workbody [data-wk-end]')[0];
  if (end) end.closest('.wk-one').scrollIntoView({ block: 'start' });
}
function closeWork() {
  if (!wkShown) return;
  wkKeepBox();
  wkShown = false;
  clearInterval(wkTimer);
  document.getElementById('workmodal').classList.remove('open');
  rerender();
  const b = wkBack;
  const same = b && !b.el.isConnected && b.issue ? Array.from(document.querySelectorAll('[data-act="' + b.act + '"]')).find((x) => x.dataset.issue === b.issue) : null;
  (b && b.el.isConnected && !b.el.disabled ? b.el : same || document.querySelector('[data-act="rowmenu"][data-issue="' + wkAsked + '"]') || document.getElementById('talkopen')).focus();
}
async function sendWork(btn) {
  const box = document.getElementById('workbox');
  if (!box.value.trim() && !wkImages.length) { toast('言葉か画像を入れてください', true, { list: false }); box.focus(); return; }
  const sent = wkImages.slice();
  const text = box.value;
  const n = wkAsked;
  const at = wkPlace.issue;
  box.readOnly = true;
  const r = await runOp({ op: 'talks/ask', btn, key: 'talks/ask', body: { issue: n, text, images: sent.map((im) => ({ data: im.data })) },
    ok: (j) => '読みました。' + talkClock(j.talk.etaAt, Date.now()) + ' ごろまでに、ここに答えが付きます', err: (m) => m });
  box.readOnly = false;
  if (!r) { if (wkShown) box.focus(); return; }
  // 送っているあいだに、ほかの所を開いていることがある
  const here = wkShown && wkAsked === n;
  if (here) {
    box.value = '';
    wkImages = wkImages.filter((im) => sent.indexOf(im) < 0);
    wkKeepBox(); wkKeepImages(wkPlace.issue, wkImages); wkPaintImages();
    wkTalks.push(r.talk);
  } else {
    if (wkBoxes[at] === text) { delete wkBoxes[at]; try { localStorage.setItem(WORK_BOX_KEY, JSON.stringify(wkBoxes)); } catch (e) { /* storage 不可でも動く */ } }
    wkKeepImages(at, []);
  }
  putTalk(r.talk);
  rerender();
  if (!here) return;
  await loadWork();
  if (wkShown) box.focus();
}
// 言葉と画像を、書く欄に戻す。書きかけは下に残す
async function wkToBox(t) {
  const n = wkAsked;
  const box = document.getElementById('workbox');
  box.value = [t.text, box.value].filter((x) => x.trim()).join('\n\n');
  wkKeepBox();
  box.focus();
  const back = await tkFetchImages(t);
  if (!wkShown || wkAsked !== n || !back.length) return;
  wkImages = back.concat(wkImages).slice(0, TALK_IMAGES_MAX);
  wkKeepImages(wkPlace.issue, wkImages);
  wkPaintImages();
}
async function workAction(act, b) {
  const id = b.dataset.talk;
  if (act === 'wk-open') { await openWork(b.id === 'relviewask' ? relViewIssue : b.dataset.issue, b); return; }
  if (act === 'wk-close') { closeWork(); return; }
  if (act === 'wk-send') { await sendWork(b); return; }
  if (act === 'wk-attach') { document.getElementById('workfile').click(); return; }
  if (act === 'wk-unattach') { wkImages.splice(Number(b.dataset.i), 1); wkPaintImages(); wkKeepImages(wkPlace.issue, wkImages); document.getElementById('workattach').focus(); return; }
  if (act === 'wk-add') {
    const t = getTalk(id);
    if (t) await talkOp((o) => runOp({ op: 'talks/add', ...o }), id, { issue: t.issue, text: t.addText }, { ok: (j) => j.warn || '#' + t.issue + ' の本文に足しました' });
    await loadWork();
    return;
  }
  const ways = (getTalk(id) || {}).ways;
  if (['wk-return', 'wk-later', 'wk-summary'].indexOf(act) >= 0) {
    const small = Boolean(getTalk(id).small);
    if (ways && act === 'wk-return') await talkOp((o) => runOp({ op: 'talks/return', ...o }), id, { text: ways.designText }, { ok: (j) => j.warn || (small ? 'EPIC にしました。作業を止めました' : '設計に戻しました。作業を止めました') });
    if (ways && act === 'wk-later') {
      const r = await talkOp((o) => runOp({ op: 'talks/later', ...o }), id, { text: ways.laterText }, { ok: () => (small ? '別の小さなタスクにします。足りない欄を書いてください' : 'あとの EPIC に入れました') });
      if (r && r.open) { putTalk(r.opened); await openTalk(r.open); refresh(); return; }
    }
    if (ways && act === 'wk-summary') await talkOp((o) => runOp({ op: 'talks/summary', ...o }), id, { text: ways.sumText }, { ok: (j) => j.warn || 'まとめを本文に足しました' });
    await loadWork();
    refresh(); // 後ろの作業机と流れも、すぐ新しくする
    return;
  }
  if (act === 'wk-go-on') {
    const issue = Number(b.dataset.issue);
    await runOp({ op: 'talks/go-on', issue, btn: b, body: { issue }, ok: () => '#' + issue + ' を続きから動かします', err: (m) => m });
    await loadWork();
    refresh();
    return;
  }
  if (act === 'wk-pick') { await talkOp((o) => runOp({ op: 'talks/pick', ...o }), id, { to: 'host' }, { ok: () => '分かった所までを、ホストに貼る文にしました' }); return; }
  if (act === 'wk-redo') {
    const t = getTalk(id);
    if (await talkOp((o) => runOp({ op: 'talks/close', ...o }), id, {}, { ok: () => '書いた言葉を戻しました。直して、もう一度送ってください' })) await wkToBox(t);
    return;
  }
  if (act === 'wk-ask-remove' || act === 'wk-keep') {
    wkGone = act === 'wk-keep' ? null : id;
    renderWork();
    const to = (wkGone ? 'wk-keep' : 'wk-ask-remove') + id;
    const el = Array.from(document.querySelectorAll('#workbody [data-fk]')).find((x) => x.dataset.fk === to);
    if (el) el.focus();
    return;
  }
  if (act === 'wk-remove') {
    const r = await talkOp((o) => runOp({ op: 'talks/remove', ...o }), id, {}, { ok: () => '消しました' });
    wkGone = null;
    if (r) { lastTalks = lastTalks.filter((t) => t.id !== id); talkAll = talkAll && talkAll.filter((t) => t.id !== id); wkTalks = wkTalks.filter((t) => t.id !== id); }
    rerender();
    await loadWork();
    if (wkShown) document.getElementById('workbox').focus();
  }
}
`;

/** ページのイベントの断片。話す窓（TALK_EVENTS）より前に差しこむ（キーを先に受けるため） */
const WORK_EVENTS = String.raw`
document.getElementById('workbox').addEventListener('input', wkKeepBox);
document.getElementById('workfile').addEventListener('change', (e) => { wkAddImages(Array.from(e.target.files)).then(() => document.getElementById('workattach').focus()); e.target.value = ''; });
document.getElementById('workmodal').addEventListener('paste', (e) => {
  const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
  if (files.length && wkPlace.ok) { e.preventDefault(); wkAddImages(files); }
});
let wkDownOutside = false;
document.getElementById('workmodal').addEventListener('pointerdown', (e) => { wkDownOutside = e.target.id === 'workmodal'; });
document.getElementById('workmodal').addEventListener('click', (e) => { if (e.target.id === 'workmodal' && wkDownOutside) closeWork(); });
// 窓を開いているあいだは、下の画面のキー（n・数字・/・Esc）を動かさない
window.addEventListener('keydown', (e) => {
  if (!wkShown || tkShown) return;
  e.stopImmediatePropagation();
  if (e.isComposing) return;
  if (e.key === 'Escape') { e.preventDefault(); closeWork(); return; }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.id === 'workbox') { e.preventDefault(); if (!busyOps.has('talks/ask')) sendWork(document.getElementById('worksend')); return; }
  if (e.key !== 'Tab') return;
  const box = document.getElementById('workmodal');
  const list = Array.from(box.querySelectorAll('button, a[href], textarea, summary')).filter((x) => !x.disabled && x.getClientRects().length);
  const at = list.indexOf(document.activeElement);
  if (at < 0 && !box.contains(document.activeElement)) { e.preventDefault(); list[0].focus(); return; }
  if (e.shiftKey ? at === 0 : at === list.length - 1) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); }
}, true);
`;

module.exports = { WORK_CSS, WORK_MODAL_HTML, WORK_SCRIPT, WORK_EVENTS };
