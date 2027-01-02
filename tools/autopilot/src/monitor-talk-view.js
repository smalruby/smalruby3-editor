'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-talk-view.js — 「新しいアイデアを話す」の窓の見た目（#6133・EPIC #6013）。
 *
 * monitor.js の HTML に差しこむ CSS・入口・窓の枠・ページのスクリプトの断片（文字列）。行き先・欄・そろったかは monitor-talk.js が決める。GitHub に作る前に確かめる所は monitor-talk-make-view.js、定期タスクとホストに貼る文は monitor-talk-hand-view.js、聞く・案から選ぶ・分ける・案を先に見るは monitor-talk-shape-view.js、その場で答える・いまの作業に送るは monitor-talk-reply-view.js。
 * 書く欄（#talkbox）と探す欄は枠に置いたまま描き直さず、読み直しで変わる所（#talkbody・#talkrows）だけを入れかえる。
 * 話した言葉・AI の文は `esc` か `lr`（linkIssueRefs）を通してから HTML に入れる。
 */

const { TALK_MAKE_CSS, TALK_MAKE_SCRIPT } = require('./monitor-talk-make-view');
const { TALK_HAND_CSS, TALK_HAND_SCRIPT } = require('./monitor-talk-hand-view');
const { TALK_SHAPE_CSS, TALK_SHAPE_SCRIPT } = require('./monitor-talk-shape-view');
const { TALK_REPLY_CSS, TALK_REPLY_SCRIPT } = require('./monitor-talk-reply-view');

const TALK_CSS = `
  /* ---- 新しいアイデアを話す（#6133・docs/autopilot/design-system.md） ---- */
  #talkopen { min-height: 26px; white-space: nowrap; }
  #talkfloat { position: fixed; left: 16px; bottom: 16px; z-index: 64; display: none; min-height: 36px; align-items: center; box-shadow: 0 6px 24px var(--ap-shadow-menu); }
  @media (min-width: 900px) {
    body:has(#drawer:not([hidden]), #modal.open, #updmodal.open, #apimodal.open, #failmodal.open, #fixmodal.open, #relmodal.open, #hostmodal.open, #tasklastmodal.open):not(:has(#talkmodal.open)) #talkfloat { display: inline-flex; }
  }
  #talkmodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 65; }
  #talkmodal.open { display: flex; }
  #talkmodal .mbox { width: min(94vw, 860px); max-height: 96vh; }
  #talkmodal .mbox-h h3 { font-size: var(--ap-font-lg); }
  #talkscroll { padding: 12px 16px 16px; overflow: auto; font-size: var(--ap-font-md); line-height: 1.6; }
  #talkscroll p { margin: 0; overflow-wrap: anywhere; }
  :is(#talkscroll, #workscroll) textarea, #talkq { width: 100%; box-sizing: border-box; display: block; font: inherit; color: var(--ap-ink); background: var(--ap-surface-2);
    border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: 8px 10px; }
  #talkbox { min-height: 84px; max-height: 40vh; resize: vertical; field-sizing: content; }
  #talkscroll .vbtn, #talkscroll .ibtn { min-height: 40px; padding: 6px 16px; font-size: var(--ap-font-md); font-weight: 700; white-space: normal; }
  #talkscroll .vbtn#talksend, :is(#talkscroll, #workscroll) .vbtn.tk-main { min-height: 44px; padding: 8px 22px; }
  .tk-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
  .tk-sub { color: var(--ap-muted); font-size: var(--ap-font-sm); }
  #talkscroll p.tk-sub { margin-top: 6px; }
  .tk-intro { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 4px 0 0; padding: 0; list-style: none; }
  .tk-intro li { background: var(--ap-surface-2); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: 8px 12px; }
  .tk-intro b, .tk-intro span { display: block; }
  .tk-intro span { color: var(--ap-muted); font-size: var(--ap-font-sm); }
  #talkbody > .tk-one { border-top: 1px solid var(--ap-line); margin-top: 12px; padding-top: 10px; }
  .tk-words { white-space: pre-wrap; }
  .tk-words b { margin-right: 8px; }
  .tk-imgs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .tk-imgs:empty { display: none; }
  .tk-imgs figure { margin: 0; position: relative; }
  .tk-imgs img { display: block; height: 72px; max-width: 160px; object-fit: cover; border: 1px solid var(--ap-line); border-radius: var(--ap-radius-sm); }
  :is(#talkscroll, #workscroll) .tk-imgs .ibtn { display: block; width: 100%; min-height: 28px; padding: 2px 8px; margin-top: 4px; font-size: var(--ap-font-xs); }
  .tk-place { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
  #talkhead { background: var(--ap-act-check); color: var(--ap-on-solid); border-radius: var(--ap-radius-md); padding: 6px 16px; min-height: 40px; box-sizing: border-box; font-size: var(--ap-font-md); font-weight: 700; margin: 0; display: inline-flex; align-items: center; }
  .tk-note { margin-top: 8px !important; padding: 8px 14px; border-radius: var(--ap-radius-md); color: var(--ap-act-hand); background: var(--ap-act-hand-wash); }
  .tk-note.ai { color: var(--ap-ai); background: var(--ap-ai-wash); }
  .tk-note.end { color: var(--ap-idle); background: var(--ap-idle-wash); }
  .tk-form { border: 2px solid var(--ap-line); border-radius: var(--ap-radius-md); background: var(--ap-surface-2); padding: 12px 16px 14px; margin-top: 12px; }
  .tk-similar { margin-top: 12px; }
  .tk-form h4, .tk-similar h4 { margin: 0 0 4px; font-size: var(--ap-font-md); }
  .tk-form .tk-l { display: block; margin-top: 8px; font-weight: 700; }
  :is(#talkscroll, #workscroll) .tk-form textarea { min-height: 40px; resize: vertical; field-sizing: content; margin-top: 4px; background: var(--ap-surface); font-weight: 600; }
  :is(#talkscroll, #workscroll) .tk-form .ibtn { margin-top: 4px; }
  .tk-form dl { margin: 4px 0 0; } .tk-form dt { font-weight: 700; margin-top: 6px; } .tk-form dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  #talklog { margin-top: 16px; border-top: 1px solid var(--ap-line); padding-top: 4px; }
  #talklog > summary { cursor: pointer; padding: 8px 0; color: var(--ap-muted); font-size: var(--ap-font-sm); }
  .tk-row { border-top: 1px solid var(--ap-line-soft); padding: 8px 0; }
  .tk-row .tk-t { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
  .tk-row .tk-m { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 4px; font-size: var(--ap-font-sm); color: var(--ap-muted); }
  :is(#talkscroll, #workscroll) .tk-row .ibtn, :is(#talkscroll, #workscroll) .tk-row .vbtn { min-height: 28px; padding: 2px 10px; font-size: var(--ap-font-sm); }
  #talkscroll [hidden] { display: none; }
${TALK_MAKE_CSS}${TALK_HAND_CSS}${TALK_SHAPE_CSS}${TALK_REPLY_CSS}  .tk-near { margin: 2px 0 0; padding: 0; list-style: none; }
  .tk-near li { margin-top: 6px; overflow-wrap: anywhere; }
  .tk-near .tk-why { display: block; }
  :is(#talkscroll, #workscroll) .tk-near .ibtn { min-height: 28px; padding: 2px 10px; font-size: var(--ap-font-sm); }
  @media (max-width: 899px) {
    .tl-right { flex-wrap: wrap; }
    .tk-intro { grid-template-columns: 1fr 1fr; }
    #talkscroll { padding: 12px 14px; }
    :is(#talkscroll, #workscroll) .tk-row .ibtn, :is(#talkscroll, #workscroll) .tk-row .vbtn, :is(#talkscroll, #workscroll) .tk-near .ibtn { min-height: 36px; }
  }
`;

/** どの画面からでも押せる入口。上の帯と、窓・右の欄が開いているあいだの左下 */
const TALK_OPEN_HTML = '<button type="button" class="vbtn a-check" id="talkopen" data-act="tk-open" title="新しいアイデアを話す（n）" data-testid="talk-open">新しいアイデアを話す</button>';
const TALK_FLOAT_HTML = '<button type="button" class="vbtn a-check" id="talkfloat" data-act="tk-open" title="新しいアイデアを話す（n）" data-testid="talk-float">新しいアイデアを話す</button>';

const TALK_MODAL_HTML = `${TALK_FLOAT_HTML}
<div id="talkmodal" data-testid="talk-window"><div class="mbox" role="dialog" aria-modal="true" aria-labelledby="talktitle">
  <div class="mbox-h"><h3 id="talktitle">新しいアイデアを話す</h3><button type="button" class="ibtn" data-act="tk-close" data-testid="talk-close">✕ 閉じる</button></div>
  <div id="talkscroll">
    <textarea id="talkbox" data-testid="talk-box" aria-label="新しいアイデア" maxlength="20000" placeholder="こうなるといいな、を、ふつうの言葉で書いてください"></textarea>
    <div id="talkimgs" class="tk-imgs" data-testid="talk-images"></div>
    <div class="tk-acts"><button type="button" class="vbtn a-check" id="talksend" data-act="tk-send" data-op-key="talks" data-testid="talk-send">AI に渡す</button>
      <button type="button" class="ibtn" id="talkattach" data-act="tk-attach" data-testid="talk-attach">画像を付ける</button>
      <input type="file" id="talkfile" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden>
      <span class="tk-sub">画像は、貼り付けでも付けられます</span></div>
    <div id="talkbody" data-testid="talk-body"></div>
    <details id="talklog" data-testid="talk-log"><summary id="talklogsum">前に話したこと</summary>
      <input id="talkq" type="search" autocomplete="off" placeholder="言葉・#番号 で探す" aria-label="前に話したことを探す" data-testid="talk-find">
      <div id="talkrows" data-testid="talk-rows"></div></details>
  </div>
</div></div>`;

const TALK_SCRIPT = TALK_MAKE_SCRIPT + TALK_HAND_SCRIPT + TALK_SHAPE_SCRIPT + TALK_REPLY_SCRIPT + String.raw`
const TALK_BOX_KEY = 'autopilot:talkBox';       // 渡す前の言葉
const TALK_FIELDS_KEY = 'autopilot:talkFields'; // まだ daemon に届いていない欄の書きかけ
const TALK_IMAGES_MAX = 6;
const TALK_IMAGE_BYTES_MAX = 5 * 1024 * 1024;
let lastTalks = [];        // 終えていないもの（5 秒ごとに読む）
let talkAll = null;        // 終えたものも入れた全部（「前に話したこと」を開いたときに読む）
let talkBroken = [];
let tkShown = false;
let tkOpen = null;         // 窓で開いている話の id。null なら書く前の説明
let tkMore = null;         // 「種類を替える」を開いている話の id（閉じたものは '-id'）
let tkGone = null;         // 消すかを確かめている話の id
let tkImages = [];         // 渡す前の画像 { type, data（base64） }
let tkAttachTo = null;     // 選んだ画像を付ける先。null は上の書く欄、id なら、その話への答え
let tkHtml = '';           // 前に描いた中身（書いている文を除く）
let tkRowsHtml = '';
let tkComposing = false;
let tkBack = null;         // 閉じたときにフォーカスを戻す所
let tkDirty = {};          // 書きかけ: 話の id → { 欄: 文 }
let tkSaving = null;
let tkUnsaved = false;     // 書きかけを daemon に置けなかった（つながってはいる）
let tkTimer = null;
try { tkDirty = JSON.parse(localStorage.getItem(TALK_FIELDS_KEY) || '{}') || {}; } catch (e) { /* storage 不可でも動く */ }

const tkEl = (id) => document.getElementById(id);
const tkSeq = (t) => t.seq || 0;
// 同じ話が 2 つ以上の一覧にあれば、いちばん新しいもの。同じ新しさなら、いま見えている窓のもの
const tkLists = () => (wkShown ? [wkTalks, lastTalks, talkAll || []] : [lastTalks, talkAll || [], wkTalks]);
const getTalk = (id) => tkLists().reduce((best, list) => { const t = list.find((x) => x.id === id); return t && (!best || tkSeq(t) > tkSeq(best)) ? t : best; }, null);
// 届いた中身を当てる。押したあとに、先に頼んだ古い一覧が届いても戻さない
function tkPut(list, t) { const i = list.findIndex((x) => x.id === t.id); if (i < 0) list.push(t); else if (tkSeq(t) >= tkSeq(list[i])) list[i] = t; }
function putTalk(t) {
  tkPut(lastTalks, t);
  if (talkAll) tkPut(talkAll, t);
  if (wkTalks.some((x) => x.id === t.id)) tkPut(wkTalks, t);
}
// 読んだ一覧を受け取る。返すのは、話ごとに新しいほう。前より新しい中身は、ほかの一覧にも当てて、すぐ描き直す
// （古い姿を見せたまま新しい番号を送ると、見ていない様子に押したことになる）
function takeTalks(list) {
  let newer = false;
  const out = list.map((t) => {
    const mine = getTalk(t.id);
    if (!mine || tkSeq(mine) === tkSeq(t)) return t;
    if (tkSeq(mine) > tkSeq(t)) return mine;
    newer = true;
    for (const l of tkLists()) { const i = l.findIndex((x) => x.id === t.id); if (i >= 0) l[i] = t; }
    return t;
  });
  if (newer) { rerender(); renderTalk(); }
  return out;
}
function setTalks(r) {
  if (!r || !Array.isArray(r.talks)) return;
  lastTalks = takeTalks(r.talks);
  if (talkAll) lastTalks.forEach((t) => tkPut(talkAll, t));
}
async function loadTalkLog() {
  const r = await fetch('/talks').then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!r) return false;
  talkAll = takeTalks(r.talks);
  talkBroken = r.broken || [];
  return true;
}

// ---- 渡す前の言葉と画像。閉じても、ページを開き直しても残す（画像は localStorage に入りきらないので IndexedDB） ----
function tkDb(mode, run) {
  return new Promise((done) => {
    try {
      const open = indexedDB.open('autopilot-talk', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('box');
      open.onerror = () => done(null);
      open.onsuccess = () => {
        const tx = open.result.transaction('box', mode);
        const q = run(tx.objectStore('box'));
        tx.oncomplete = () => { open.result.close(); done(q.result); };
        tx.onerror = tx.onabort = () => { open.result.close(); done(null); };
      };
    } catch (e) { done(null); } // 使えないブラウザでも、渡すことはできる
  });
}
const tkSaveImages = () => tkDb('readwrite', (s) => s.put(tkImages, 'images'));
function tkSaveBox() { try { localStorage.setItem(TALK_BOX_KEY, tkEl('talkbox').value); } catch (e) { /* storage 不可でも動く */ } }
function paintImages() {
  tkEl('talkimgs').innerHTML = tkImages.map((im, i) => '<figure><img alt="付けた画像 ' + (i + 1) + '" src="data:' + esc(im.type) + ';base64,' + esc(im.data) + '">'
    + '<button type="button" class="ibtn" data-act="tk-unattach" data-i="' + i + '" aria-label="画像 ' + (i + 1) + ' を外す">外す</button></figure>').join('');
}
const tkBase64 = (blob) => new Promise((done) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).slice(String(r.result).indexOf(',') + 1));
  r.onerror = () => done(null);
  r.readAsDataURL(blob);
});
// 選んだ・貼り付けた画像を読んで足す。足せなかったわけは、まとめて 1 回だけ出す
async function tkReadImages(files, listOf) {
  const no = [];
  for (const f of files) {
    if (['image/png', 'image/jpeg', 'image/gif', 'image/webp'].indexOf(f.type) < 0) { no.push('PNG・JPEG・GIF・WebP の画像だけ付けられます'); continue; }
    if (f.size > TALK_IMAGE_BYTES_MAX) { no.push('画像が大きすぎます（1 枚 5 MB まで）'); continue; }
    const data = await tkBase64(f);
    if (!data) { no.push('画像を読めませんでした'); continue; }
    const list = listOf(); // 読んでいるあいだに、答えを渡し終えていることがある
    if (list.length >= TALK_IMAGES_MAX) { no.push('画像は ' + TALK_IMAGES_MAX + ' 枚までです'); break; }
    list.push({ type: f.type, data });
  }
  if (no.length) toast(no.filter((x, i) => no.indexOf(x) === i).join('。'), true, { list: false });
}
async function addTalkImages(files, to) {
  await tkReadImages(files, () => tkImagesFor(to));
  if (to) renderTalk();
  paintImages();
  tkSaveImages();
}

// ---- 描く ----
const tkImgs = (t) => (t.images.length ? '<div class="tk-imgs">' + t.images.map((im) => {
  const to = '="/talks/image?id=' + encodeURIComponent(t.id) + '&n=' + Number(im.n) + '"'; // 自分の daemon の画像（外は読まない）
  return '<a target="_blank" rel="noopener" href' + to + '><img alt="画像 ' + Number(im.n) + '" src' + to + '></a>';
}).join('') + '</div>' : '');
// id は、似ているものでは AI の返事の文がそのまま来るので esc を通す
const tkBtn = (act, label, o) => {
  const x = o || {};
  return '<button type="button" class="' + (x.cls || 'ibtn') + '" data-act="' + act + '" data-fk="' + act + (x.to || '') + '"' + (x.id ? ' data-talk="' + esc(x.id) + '"' : '') + (x.to ? ' data-to="' + x.to + '"' : '')
    + (x.op ? ' data-op-key="' + esc(opKey('talks', x.id)) + '"' : '') + (x.off ? ' disabled' : '') + (x.tip ? ' title="' + esc(x.tip) + '"' : '') + (x.attr || '') + '>' + esc(label) + '</button>';
};
// 替える先。迷ったときは、はじめから開いておく（D41）
const tkMoreOpen = (t) => (tkMore === t.id ? true : tkMore === '-' + t.id ? false : t.phase === 'read' && Boolean(talkDoubt(t)));
function tkChoicesHtml(t) {
  const list = talkChoices(t);
  const off = list.filter((c) => !c.ok);
  return '<div class="tk-acts" role="group" aria-label="種類を替える" data-testid="talk-choices">' + list.map((c) => tkBtn('tk-pick', c.label, { id: t.id, to: c.key, op: true, off: !c.ok, tip: c.why })).join('') + '</div>'
    + (off.length ? '<p class="tk-sub" data-testid="talk-cannot">' + esc(off.map((c) => c.label).join('・')) + 'は、' + lr(off[0].why) + '</p>' : '');
}
const tkEnd = (t) => tkBtn('tk-redo', '言い直す', { id: t.id, op: true }) + tkBtn('tk-stop', 'やめる', { id: t.id, op: true });
const TK_READY = '<p class="tk-sub" id="talkready" role="status" data-testid="talk-ready"></p>';
function tkFormHtml(t) {
  const place = talkPlace(t);
  const fields = talkFields(t);
  const title = place.kind === 'task' ? '予定を決めてください' : (place.form === 'bug' ? '不具合のこと' : 'ストーリー') + (fields.some((f) => f.value && talkAiFields(t)[f.name]) ? '（AI の案。違う所を書きかえてください）' : '');
  return '<div class="tk-form" data-testid="talk-form"><h4>' + title + '</h4>' + fields.map((f) => '<label class="tk-l" for="tkf-' + f.name + '">' + f.label
    + ' <span class="kind" data-tag="' + f.name + '"></span></label><textarea id="tkf-' + f.name + '" rows="1" maxlength="20000" data-act="tk-field" data-fk="f-' + f.name + '" data-talk="' + t.id + '" data-field="' + f.name
    + '" placeholder="' + esc(f.hint) + '">' + esc(f.value) + '</textarea>'
    + (place.kind === 'epic' ? tkBtn('tk-unknown', 'まだ分からない（設計で決める）', { id: t.id, to: f.name, op: true }) : '')).join('') + (place.kind === 'task' ? '<p class="tk-sub" id="tkwhen" role="status" data-testid="talk-when"></p>' : '') + '</div>';
}
// 似ているもの（D7・D75）。様子と足せるかは daemon が決めて near に入れる（talk-similar.js）。探せなかった・まだ探していないことも隠さない
function tkSimilarHtml(t) {
  if (!talkReady(t).makes) return '';
  const rows = (t.near || []).map((s) => '<li data-testid="talk-near"><span class="kind a-idle">' + esc(s.label) + '</span> ' + (s.issue ? lr('#' + s.issue) + ' ' + lr(s.title) : '前に話したこと「' + lr(s.title) + '」 ' + tkBtn('tk-show', '見る', { id: s.talk }))
    + '<span class="tk-why">' + lr(s.why) + (s.note ? '（' + esc(s.note) + '新しく作ることはできます）' : '') + '</span>' + tkNearSendHtml(t, s) + '</li>');
  const list = rows.length ? '<ul class="tk-near tk-sub" data-testid="talk-similar">' + rows.join('') + '</ul>' : '';
  const note = t.searched === false ? '<p class="tk-sub" data-testid="talk-not-searched">GitHub を読めなかったので、似たものを探せませんでした。作る直前に、もう一度探します</p>'
    : t.picked && !t.reply && !t.searched ? '<p class="tk-sub" data-testid="talk-not-searched">' + (t.from ? '' : 'AI を待たずに種類を選んだので、') + '似たものはまだ探していません。作る直前に探します</p>' : '';
  return list || note ? '<div class="tk-similar"><h4>似ているもの</h4>' + list + note + '</div>' : '';
}
function tkOneHtml(t) {
  const words = '<p class="tk-words" data-testid="talk-words"><b>' + (t.from ? 'AI のまとめ' : '人間') + '</b>' + esc(talkText(t)) + '</p>' + (t.from ? '<p class="tk-sub" data-testid="talk-from">' + lr('#' + t.from.issue) + ' の所で頼んだことから開きました。</p>' : '') + tkMoreWordsHtml(t) + tkImgs(t);
  const head = (label) => '<h4 id="talkhead" tabindex="-1" data-testid="talk-place">' + esc(label) + '</h4>';
  const clock = (ms) => esc(talkClock(ms, Date.now()));
  const wrap = (body) => '<div class="tk-one" data-testid="talk-one" data-phase="' + esc(t.phase || t.state) + '">' + words + body + tkFamilyHtml(t)
    + '<div class="tk-acts">' + tkBtn('tk-new', '閉じて、ほかのことを話す') + '</div></div>';
  const made = t.result && t.result.issue ? t.result : null;
  if (t.purpose === 'work') return wrap(tkSentHtml(t));
  if (['done', 'stopped', 'closed'].indexOf(t.state) >= 0) {
    const place = talkPlace(t);
    return wrap('<div class="tk-place"><b>様子:</b>' + head(talkState(t).label) + '</div>' + (place ? '<p class="tk-sub">行き先: ' + esc(talkPlaceWords(place).label) + '</p>' : '')
      + (place && talkReady(t).makes ? '<div class="tk-form"><dl>' + talkFields(t).map((f) => '<dt>' + f.label + '</dt><dd>' + (f.value.trim() ? esc(f.value) : '（書いていません）') + '</dd>').join('') + '</dl></div>' : '')
      + (t.result && t.result.kind === 'split' ? '<p class="tk-note end" data-testid="talk-done">分けました。それぞれを開いて、1 つずつ決めてください。</p>' : t.result && ['host', 'task'].indexOf(t.result.kind) >= 0 ? tkHandedHtml(t) : made ? tkDoneHtml(made) : t.result && t.result.kind === 'answer' ? tkInquiryHtml(t) : '<p class="tk-note end">' + (t.made ? lr('#' + t.made.issue) + ' は GitHub に残っています。' : '') + 'ここからは、もう作れません。同じことを話すときは、言葉を写してから渡してください。</p>') + '<div class="tk-acts">' + tkBtn('tk-copy', '言葉を写して、書き直す', { id: t.id }) + (t.paste ? tkCopyButton(t) : '') + '</div>' + (t.paste ? tkPasteHtml(t) : ''));
  }
  if (t.making) return wrap(tkMakingHtml(t));
  if (t.made) return wrap(tkMadeHtml(t));
  if (t.phase === 'reading' || t.phase === 'late') {
    const late = t.phase === 'late';
    const note = late ? '<p class="tk-note" role="status" data-testid="talk-late">めやす（' + clock(t.etaAt) + '）を過ぎても、読み終わっていません。' + (t.error ? 'わけ: ' + lr(t.error) : '') + '</p>'
      : '<p class="tk-note ai" role="status" data-testid="talk-reading">AI が、行き先と、同じ話がもう無いかを調べています。<b>' + clock(t.etaAt) + ' ごろ</b>までに読み終わります（めやす）。過ぎたら、作業机に出ます。'
        + (lastBoard && lastBoard.paused ? 'いまは一時停止中なので、再開してから読みます。' : '') + '</p>';
    return wrap('<div class="tk-place">' + head(late ? 'まだ読み終わっていません' : '読みました') + '</div>' + note + '<div class="tk-acts">'
      + (late ? tkBtn('tk-again', 'もう一度頼む', { id: t.id, op: true, cls: 'vbtn a-check tk-main' }) : '') + tkBtn('tk-more', tkMoreOpen(t) ? '種類を選ばない' : '待たずに、種類を自分で選ぶ', { id: t.id, attr: ' aria-expanded="' + tkMoreOpen(t) + '"' }) + tkEnd(t) + '</div>'
      + (tkMoreOpen(t) ? tkChoicesHtml(t) : ''));
  }
  const place = talkPlace(t);
  const w = talkPlaceWords(place);
  const r = t.reply || {};
  const open = tkMoreOpen(t);
  const makes = talkReady(t).makes;
  const line = (text, id) => (text ? '<p class="tk-note" data-testid="' + id + '">' + lr(text) + '</p>' : '');
  const mine = place.by === 'human';
  return wrap('<div class="tk-place"><b>種類:</b>' + head(w.label) + tkBtn('tk-more', open ? '替えない' : '種類を替える', { id: t.id, attr: ' aria-expanded="' + open + '"' }) + '</div>'
    + (talkDoubt(t) ? '<p class="tk-sub" data-testid="talk-doubt">' + esc(talkDoubt(t)) + '</p>' : '') + (open ? tkChoicesHtml(t) : '')
    + '<p class="tk-sub">' + esc(talkFirst(t).on ? tkFirstNote(t) : w.note) + '</p>'
    // 言葉と大きさの食い違い・できないという見立ては、AI の選んだ行き先についての言葉。人間が替えたあとは、食い違いを出さない
    + (mine ? '' : line(r.mismatch, 'talk-mismatch')) + (!open && r.cannot ? line('autopilot だけではできない見こみです: ' + r.cannot, 'talk-cannot-note') : '')
    + (talkAsk(t) ? tkAnswerHtml(t) : r.ask && (makes || !mine) ? line((makes ? 'AI が知りたいこと: ' : '') + r.ask, 'talk-ask') : '')
    + (place.kind === 'send' ? tkSendHtml(t) : place.kind === 'answer' || (place.kind === 'host' && t.inquiry && t.inquiry.reply) ? tkInquiryHtml(t) : '')
    + (place.kind === 'vague' ? tkOptionsHtml(t) : place.kind === 'split' ? tkSplitHtml(t) + tkMarksHtml(t) : '')
    + tkSimilarHtml(t)
    + (makes ? tkFormHtml(t) + tkFirstHtml(t) + tkMarksHtml(t) + (talkMake(t) || tkAddOf(t) ? tkMakeHtml(t) : tkTaskHtml(t)) : t.paste ? tkPasteHtml(t, true) : '')
    + '<div class="tk-acts">' + (place.kind === 'answer' ? tkInquiryButtons(t) : place.kind === 'send' ? tkSendButtons(t) : t.paste ? tkHandButtons(t) : place.kind === 'split' ? tkSplitButtons(t) : tkMakeButtons(t)) + (['answer', 'send'].indexOf(place.kind) >= 0 ? '' : place.kind === 'vague' ? tkBtn('tk-stop', 'やめる', { id: t.id, op: true }) : tkEnd(t)) + '</div>' + (makes ? TK_READY : ''));
}
const tkIntroHtml = () => '<p class="tk-sub">このあと、AI が種類を見分けて、足りないことだけを聞きます。質問や、困っていることも書けます。</p><ul class="tk-intro" data-testid="talk-intro">'
  + talkIntro().map((x) => '<li><b>' + x.title + '</b><span>' + x.how + '</span><span>→ ' + x.to + '</span></li>').join('') + '</ul>';

// 書いた文にあわせて変わる所（札・「まだ分からない」・そろったか）だけを直す。欄を作り直すと、元に戻す操作（Ctrl+Z）が効かなくなる
function paintTalkForm(t) {
  const typed = tkDirty[t.id] || {};
  const now = Object.assign({}, t, { fields: Object.assign({}, t.fields, typed) });
  for (const f of talkFields(now)) {
    const el = tkEl('tkf-' + f.name);
    if (!el) continue;
    if (el !== document.activeElement && el.value !== f.value) el.value = f.value;
    const tag = document.querySelector('[data-tag="' + f.name + '"]');
    tag.hidden = !f.unknown && !f.missing;
    tag.className = 'kind ' + (f.unknown ? 'a-idle' : 'a-hand');
    tag.textContent = f.unknown ? '設計で決める' : f.missing ? '教えてください' : '';
    const unk = document.querySelector('[data-fk="tk-unknown' + f.name + '"]');
    if (unk) unk.hidden = !f.missing;
  }
  paintTalkMake(now);
  paintTalkFirst(now);
  paintTalkSend(now);
  const line = tkEl('talkready');
  if (!line) return;
  const text = (tkAddOf(now) || talkMake(now) || talkTaskMake(now, Date.now()) || { why: '' }).why
    + (!Object.keys(typed).length || tkSaving ? '' : deskOffline ? '（autopilot につながらないので、このブラウザにだけ残しています）' : tkUnsaved ? '（保存できなかったので、このブラウザにだけ残しています）' : '');
  if (line.textContent !== text) line.textContent = text;
}
function tkFocus(key, sel) {
  const el = key && Array.from(tkEl('talkbody').querySelectorAll('[data-fk]')).find((x) => x.dataset.fk === key && !x.disabled && !x.hidden);
  const to = el || tkEl('talkhead') || tkEl('talkbox');
  to.focus();
  if (el && sel && el.setSelectionRange) el.setSelectionRange(sel[0], sel[1]);
}
function renderTalk() {
  if (!tkShown || tkComposing) return;
  const t = tkOpen && getTalk(tkOpen);
  const html = t ? tkOneHtml(t) : tkIntroHtml();
  const key = html.replace(/(<textarea[^>]*>)[^<]*/g, '$1');
  if (key !== tkHtml) {
    const el = tkEl('talkbody');
    const a = document.activeElement;
    const inside = Boolean(a && el.contains(a));
    const fk = inside && a.dataset ? a.dataset.fk : null;
    const sel = inside && (a.tagName === 'TEXTAREA' || a.type === 'text') ? [a.selectionStart, a.selectionEnd] : null;
    el.innerHTML = html;
    tkHtml = key;
    // 欄の文を先に入れてから、カーソルの場所を戻す
    if (t) paintTalkForm(t);
    if (inside) tkFocus(fk, sel);
  }
  if (t) paintTalkForm(t);
  renderTalkRows();
}
function renderTalkRows() {
  tkEl('talklogsum').textContent = '前に話したこと' + (lastTalks.some((t) => talkState(t).tone === 'human') ? '（決めるのを待っているもの ' + lastTalks.filter((t) => talkState(t).tone === 'human').length + '）' : '');
  if (!tkEl('talklog').open) return;
  const list = talkSearch(talkAll || lastTalks, tkEl('talkq').value);
  const gone = (id) => (tkGone === id ? '<span>消すと、戻せません。GitHub に出したものは変わりません。</span>' + tkBtn('tk-remove', '消す', { id, op: true, cls: 'vbtn a-hand' }) + tkBtn('tk-keep', '消さない', { id }) : tkBtn('tk-ask-remove', '消す', { id }));
  const html = (talkAll ? '' : '<p class="tk-sub">読んでいます…</p>') + list.map((t) => {
    const s = talkState(t);
    const place = t.purpose === 'work' ? null : talkPlace(t);
    return '<div class="tk-row" data-testid="talk-row" data-talk="' + t.id + '"><div class="tk-t">' + esc(talkText(t)) + '</div><div class="tk-m"><span class="kind c-' + s.tone + '">' + esc(s.label) + '</span>'
      + '<span>' + esc(talkClock(t.at, Date.now())) + '</span>' + (place ? '<span>' + esc(talkPlaceWords(place).label) + '</span>' : '') + (t.issue ? lr('#' + t.issue) : '') + (t.purpose === 'work' && workWent(t) && workWent(t) !== '#' + t.issue ? '<span>' + lr(workWent(t)) + '</span>' : '') + (t.made ? lr('#' + t.made.issue) : '') + tkBtn('tk-show', '開く', { id: t.id }) + gone(t.id) + '</div></div>';
  }).join('') + (tkEl('talkq').value.trim() ? '' : talkBroken.map((id) => '<div class="tk-row" data-testid="talk-broken"><div class="tk-t">壊れていて読めないものがあります（' + esc(id) + '）</div><div class="tk-m">' + gone(id) + '</div></div>').join(''))
    + (talkAll && !list.length && !talkBroken.length ? '<p class="tk-sub">当たるものはありません</p>' : '');
  if (html === tkRowsHtml) return;
  const a = document.activeElement;
  const el = tkEl('talkrows');
  const back = a && el.contains(a) ? [a.dataset.act, a.dataset.talk] : null;
  el.innerHTML = html;
  tkRowsHtml = html;
  if (!back) return;
  // 押したボタンが消えたら、同じ行の、次に押すものへ
  const pick = (act) => Array.from(el.querySelectorAll('button')).find((b) => b.dataset.talk === back[1] && b.dataset.act === act);
  (pick(back[0]) || pick(back[0] === 'tk-ask-remove' ? 'tk-keep' : 'tk-ask-remove') || tkEl('talkq')).focus();
}
// 5 秒ごとの読み直しのあと。開いている話が一覧から消えていたら、終えたものの中を見る。
// 前に読んだ全部（talkAll）に、もう一覧に無いものが終えていない姿で残っていたら、ほかの画面で変わっているので読み直す
async function syncTalk() {
  flushTalkFields();
  if (!tkShown) return;
  const old = (talkAll || []).some((t) => ['done', 'stopped', 'closed'].indexOf(t.state) < 0 && !lastTalks.some((x) => x.id === t.id));
  if (((tkOpen && !getTalk(tkOpen)) || old) && await loadTalkLog() && tkOpen && !getTalk(tkOpen)) { tkOpen = null; toast('開いていた話は、もうありません', true, { list: false }); }
  renderTalk();
}

// ---- 欄の書きかけ。打つ手が止まると daemon に置く。届くまではこのブラウザに残す ----
function tkKeepDirty() { try { localStorage.setItem(TALK_FIELDS_KEY, JSON.stringify(tkDirty)); } catch (e) { /* storage 不可でも動く */ } }
function talkFieldInput(el) {
  const id = el.dataset.talk;
  (tkDirty[id] || (tkDirty[id] = {}))[el.dataset.field] = el.value;
  tkKeepDirty();
  const t = getTalk(id);
  if (t) paintTalkForm(t);
  clearTimeout(tkTimer);
  tkTimer = setTimeout(flushTalkFields, 500);
}
function flushTalkFields() {
  if (tkSaving) return tkSaving;
  if (deskOffline || !Object.keys(tkDirty).length) return Promise.resolve();
  tkSaving = (async () => {
    for (const id of Object.keys(tkDirty)) {
      const sent = Object.assign({}, tkDirty[id]);
      const drop = () => {
        for (const k of Object.keys(sent)) if (tkDirty[id] && tkDirty[id][k] === sent[k]) delete tkDirty[id][k];
        if (tkDirty[id] && !Object.keys(tkDirty[id]).length) delete tkDirty[id];
        tkKeepDirty();
      };
      await runOp({ op: 'talks/draft', key: opKey('talks/draft', id), body: { id, fields: sent }, ok: () => '',
        err: (m, e) => (e && (e.status === 404 || e.status === 409) && !(e.body && e.body.talk && e.body.talk.making) ? '書いた所は入りませんでした: ' + m : null),
        onOk: (j) => { tkUnsaved = false; putTalk(j.talk); drop(); },
        // 終えた・消えたものには、もう書けない
        onErr: (e) => { if (e && e.body && e.body.talk && e.body.talk.making) return; // 作り終わったら、もう一度置いてみる
          if (e && [400, 404, 409].indexOf(e.status) >= 0) { drop(); if (e.body && e.body.talk) putTalk(e.body.talk); } else tkUnsaved = true; } });
    }
  })().finally(() => { tkSaving = null; if (tkShown) renderTalk(); });
  return tkSaving;
}

// ---- 押したとき ----
async function openTalk(id, from) {
  // 作業の所で聞いたこと（#6273）は、その所の窓で見る
  const known = id && getTalk(id);
  if (known && known.purpose === 'work') { const back = tkShown && tkBack ? tkBack.el : from; if (tkShown) closeTalk(); await openWork(known.about || known.issue, back); return; }
  if (wkShown) closeWork();
  if (!tkShown) {
    const a = from || document.activeElement;
    tkBack = a && a !== document.body ? { el: a, act: a.dataset && a.dataset.act, talk: a.dataset && a.dataset.talk } : null;
    tkShown = true;
    const box = tkEl('talkbox');
    try { if (!box.value) box.value = localStorage.getItem(TALK_BOX_KEY) || ''; } catch (e) { /* storage 不可でも動く */ }
    if (!tkImages.length) tkDb('readonly', (s) => s.get('images')).then((list) => { if (Array.isArray(list) && !tkImages.length) { tkImages = list; paintImages(); } });
    tkEl('talkmodal').classList.add('open');
    clearInterval(tkLookTimer);
    tkLookTimer = setInterval(() => lookAtAnswers('talkscroll', '#talkbody'), 300);
  }
  tkOpen = id || null; tkMore = null; tkGone = null; tkAdd = null; tkHtml = ''; tkRowsHtml = '';
  renderTalk();
  if (tkEl('talklog').open) loadTalkLog().then(renderTalkRows);
  if (id) tkFocus(); else tkEl('talkbox').focus();
  // 終えた話（似ているものの［見る］など）は、5 秒ごとの一覧に無い。次の読み直しを待たずに読む
  if (id && !getTalk(id)) { await syncTalk(); if (tkShown && tkOpen === id) tkFocus(); }
  // 分けたものの様子と順番は、ほかの分を作ると変わる。1 つずつ続けて開くので、次の読み直しを待たない
  else if (id && getTalk(id).family && await loadTalkLog()) { talkAll.forEach(putTalk); renderTalk(); }
}
function closeTalk() {
  if (!tkShown) return;
  flushTalkFields();
  tkShown = false;
  clearInterval(tkLookTimer);
  tkEl('talkmodal').classList.remove('open');
  rerender();
  // 左下の入口は、窓が閉じてからまた出る。行のボタンは描き直しで別の要素になっている
  const b = tkBack;
  const same = b && !b.el.isConnected && b.talk ? Array.from(document.querySelectorAll('#inbox-wait [data-talk]')).find((x) => x.dataset.talk === b.talk) : null;
  const to = b && b.el.isConnected && !b.el.disabled ? b.el : same || tkEl('talkopen');
  to.focus();
}
// 1 つの話への操作。押した画面で見ていた番号（rev）を送り、先に押されていたら、いまの中身を見せる（D64）
// focus は、通ったあとにフォーカスを置く所（data-fk か id）。無ければ行き先の見出し
async function talkOp(op, id, extra, o, focus) {
  const fk = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fk : null;
  await flushTalkFields();
  const t = getTalk(id);
  let changed = false;
  const send = { body: Object.assign({ id }, t ? { rev: t.rev || 0 } : {}, extra), key: opKey('talks', id), err: (m) => m,
    onOk: (j) => { if (j.talk) putTalk(j.talk); },
    onErr: (e) => { if (e && e.body && e.body.talk) { putTalk(e.body.talk); changed = true; } } };
  const r = await op(Object.assign(send, o));
  if (r || changed) tkMore = null;
  if (r && r.talk && r.talk.state === 'done') tkSaveUnsent(id); // 答えなくても作れる・渡せるもの
  rerender();
  if (tkShown) {
    renderTalk();
    const a = document.activeElement;
    if (!a || a === document.body || a.disabled) { if (r && focus && tkEl(focus)) tkEl(focus).focus(); else tkFocus(r ? focus || null : fk); }
  }
  return r;
}
async function sendTalk(btn) {
  const box = tkEl('talkbox');
  if (!box.value.trim() && !tkImages.length) { toast('言葉か画像を入れてください', true, { list: false }); box.focus(); return; }
  box.readOnly = true;
  const sent = tkImages.slice();
  const r = await runOp({ op: 'talks', btn, key: 'talks', body: { text: box.value, images: sent.map((im) => ({ data: im.data })) },
    ok: (j) => '読みました。' + talkClock(j.talk.etaAt, Date.now()) + ' ごろまでに、行き先をお知らせします', err: (m) => m });
  box.readOnly = false;
  if (!r) { box.focus(); return; }
  box.value = '';
  tkImages = tkImages.filter((im) => sent.indexOf(im) < 0); // 渡しているあいだに足したものは残す
  tkSaveBox(); tkSaveImages(); paintImages();
  putTalk(r.talk);
  tkOpen = r.talk.id; tkMore = null;
  rerender();
  renderTalk();
  if (tkShown) tkFocus();
}
// 渡した画像を読み戻す
async function tkFetchImages(t) {
  const back = [];
  for (const im of t.images) {
    const blob = await fetch('/talks/image?id=' + encodeURIComponent(t.id) + '&n=' + im.n).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    const data = blob && await tkBase64(blob);
    if (data) back.push({ type: blob.type, data });
  }
  if (back.length < t.images.length) toast('前の画像を読めませんでした。もう一度付けてください', true, { list: false });
  return back;
}
// 言葉と画像を、書く欄に戻す。書きかけがあれば消さずに下へ残す
async function talkToBox(t) {
  const box = tkEl('talkbox');
  box.value = [t.text, box.value].filter((x) => x.trim()).join('\n\n');
  const back = await tkFetchImages(t);
  const all = back.concat(tkImages);
  if (all.length > TALK_IMAGES_MAX) toast('画像は ' + TALK_IMAGES_MAX + ' 枚までなので、入りきらないものを外しました', true, { list: false });
  tkImages = all.slice(0, TALK_IMAGES_MAX);
  tkSaveBox(); tkSaveImages(); paintImages();
  tkOpen = null;
  renderTalk();
  box.focus();
}
async function talkAction(act, b) {
  const id = b.dataset.talk;
  if (act === 'tk-open') { openTalk(null, b); return; }
  if (act === 'tk-show') { await openTalk(id, b); return; }
  if (act === 'tk-close') { closeTalk(); return; }
  if (act === 'tk-send') { sendTalk(b); return; }
  if (act === 'tk-attach') { tkAttachTo = null; tkEl('talkfile').click(); return; }
  if (act === 'tk-unattach') { tkImages.splice(Number(b.dataset.i), 1); paintImages(); tkSaveImages(); tkEl('talkattach').focus(); return; }
  if (act === 'tk-new') { tkOpen = null; renderTalk(); tkEl('talkbox').focus(); return; }
  if (act === 'tk-more') { tkMore = tkMoreOpen(getTalk(id)) ? '-' + id : id; renderTalk(); return; }
  if (act === 'tk-copy') { talkToBox(getTalk(id)); return; }
  if (act === 'tk-ask-remove' || act === 'tk-keep') { tkGone = act === 'tk-keep' ? null : id; renderTalkRows(); return; }
  if (act === 'tk-pick') { await talkOp((o) => runOp({ op: 'talks/pick', ...o }), id, { to: b.dataset.to }, { ok: () => '種類を替えました' }); return; }
  if (act === 'tk-unknown') {
    if (await talkOp((o) => runOp({ op: 'talks/unknown', ...o }), id, { field: b.dataset.to }, { ok: () => '' })) tkFocus('f-' + b.dataset.to);
    return;
  }
  if (act === 'tk-again') { await talkOp((o) => runOp({ op: 'talks/again', ...o }), id, {}, { ok: (j) => 'もう一度頼みました。めやすは ' + talkClock((j.talk.proposal || ((talkPlace(j.talk) || {}).kind === 'answer' && j.talk.inquiry) || j.talk).etaAt, Date.now()) + ' ごろです' }); return; }
  if (act === 'tk-stop') { if (await talkOp((o) => runOp({ op: 'talks/stop', ...o }), id, {}, { ok: (j) => 'やめました。' + (j.talk.made ? '#' + j.talk.made.issue + ' は GitHub に残っています。' : (j.talk.adding ? '#' + j.talk.adding + ' に足した文か、選んだ画像が、GitHub に残っているかもしれません。' : 'GitHub には何も書いていません。')) + '前に話したことから探せます' })) tkDropAnswer(id); return; }
  if (act === 'tk-redo') {
    const r = await talkOp((o) => runOp({ op: 'talks/close', ...o }), id, {}, { ok: () => '書いた言葉を戻しました。直して、もう一度渡してください' });
    if (r) { tkDropAnswer(id); talkToBox(r.talk); }
    return;
  }
  if (act === 'tk-remove') {
    const r = await talkOp((o) => runOp({ op: 'talks/remove', ...o }), id, {}, { ok: () => '消しました' });
    tkGone = null;
    if (r) {
      tkDropAnswer(id);
      lastTalks = lastTalks.filter((t) => t.id !== id);
      talkAll = (talkAll || []).filter((t) => t.id !== id);
      talkBroken = talkBroken.filter((x) => x !== id);
      if (tkOpen === id) tkOpen = null;
    } else await loadTalkLog(); // ほかの画面で、もう消していた・変わっていた
    rerender();
    renderTalk();
    tkEl('talkq').focus();
    return;
  }
  if (['tk-task', 'tk-copytext', 'tk-copybody', 'tk-handed'].indexOf(act) >= 0) { await talkHandAction(act, b); return; }
  if (await talkReplyAction(act, b) || await talkShapeAction(act, b)) return;
  await talkMakeAction(act, b);
}
`;

/** ページのイベントの断片（起動の所に差しこむ） */
const TALK_EVENTS = String.raw`
tkEl('talkbox').addEventListener('input', tkSaveBox);
tkEl('talkfile').addEventListener('change', (e) => { const to = tkAttachTo; addTalkImages(Array.from(e.target.files), to).then(() => { if (to) tkFocus('tk-ansattach'); else tkEl('talkattach').focus(); }); e.target.value = ''; });
tkEl('talkmodal').addEventListener('paste', (e) => {
  const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
  if (files.length) { e.preventDefault(); addTalkImages(files, e.target.id === 'tkans' ? e.target.dataset.talk : null); }
});
tkEl('talkbody').addEventListener('input', (e) => { if (e.target.dataset.act === 'tk-field') talkFieldInput(e.target); else if (e.target.dataset.act === 'tk-word') talkWordInput(e.target); else if (e.target.dataset.act === 'tk-anstext') tkKeepAnswer(e.target.dataset.talk, e.target.value); });
tkEl('talkbody').addEventListener('change', (e) => { if (e.target.dataset.act === 'tk-other') tkOther = { id: e.target.dataset.talk, to: e.target.value }; });
tkEl('talkbody').addEventListener('compositionstart', () => { tkComposing = true; });
tkEl('talkbody').addEventListener('compositionend', () => { tkComposing = false; renderTalk(); });
tkEl('talkq').addEventListener('input', renderTalkRows);
tkEl('talklog').addEventListener('toggle', () => { if (tkEl('talklog').open) { renderTalkRows(); loadTalkLog().then(renderTalkRows); } });
// 外を押しても閉じる。欄の中から引きずって外で離したときは閉じない
let tkDownOutside = false;
tkEl('talkmodal').addEventListener('pointerdown', (e) => { tkDownOutside = e.target.id === 'talkmodal'; });
tkEl('talkmodal').addEventListener('click', (e) => { if (e.target.id === 'talkmodal' && tkDownOutside) closeTalk(); });
// 窓を開いているあいだは、下の画面のキー（数字・/・[・Esc）を動かさない。ほかの窓の上に重ねて開けるので、Esc で閉じるのもこの窓だけ
window.addEventListener('keydown', (e) => {
  if (tkShown) {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); closeTalk(); return; }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.id === 'talkbox') { e.preventDefault(); if (!busyOps.has('talks')) sendTalk(tkEl('talksend')); return; }
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.act === 'tk-word') { e.preventDefault(); e.target.nextElementSibling.click(); return; }
    if (e.key !== 'Tab') return;
    const list = Array.from(tkEl('talkmodal').querySelectorAll('button, a[href], textarea, select, summary, input:not([type=file])')).filter((x) => !x.disabled && x.getClientRects().length
      && (x.tagName === 'SUMMARY' || !x.closest('details:not([open])'))); // たたんだ中のものにも大きさがある
    const at = list.indexOf(document.activeElement);
    if (at < 0 && !tkEl('talkmodal').contains(document.activeElement)) { e.preventDefault(); list[0].focus(); return; }
    if (e.shiftKey ? at === 0 : at === list.length - 1) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); }
    return;
  }
  const tag = (e.target.tagName || '').toLowerCase();
  if (e.key !== 'n' || e.metaKey || e.ctrlKey || e.altKey || ['input', 'textarea', 'select'].indexOf(tag) >= 0 || e.target.isContentEditable) return;
  e.preventDefault();
  openTalk(null);
}, true);
`;

module.exports = { TALK_CSS, TALK_OPEN_HTML, TALK_FLOAT_HTML, TALK_MODAL_HTML, TALK_SCRIPT, TALK_EVENTS };
