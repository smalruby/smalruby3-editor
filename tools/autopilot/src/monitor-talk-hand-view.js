'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-talk-hand-view.js — 「新しいアイデアを話す」の窓のうち、人間の手に渡す所の見た目（#6138・EPIC #6013）。
 *
 * 定期タスク（GitHub の作成の画面を開く）と、ホストの Claude に貼る文。どちらも、ここからは GitHub に書かない。
 * 予定・入る文は talk-task.js、貼る文は talk-host.js が決める。窓の枠・押したときの共通の所は monitor-talk-view.js。
 * 話した言葉・AI の文は `esc` か `lr` を通してから HTML に入れる。
 */

const TALK_HAND_CSS = `
  .tk-paste { margin: 8px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; color: var(--ap-ink); background: var(--ap-surface); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: 10px 14px; }
  .tk-steps { margin: 6px 0 0; padding-left: 1.5em; }
  #talkscroll a.vbtn { display: inline-flex; align-items: center; text-decoration: none; }
`;

const TALK_HAND_SCRIPT = String.raw`
let tkCopied = {};         // コピーした話の id（ボタンの文字を替えるだけ。渡したかは daemon が覚える）
const tkIsTask = (t) => Boolean(talkTaskMake(t, Date.now()));
// 作る画面を開いたあと、文が変わっていないか
const tkOpened = (t) => { const d = t.opening && talkTaskPublic(t); return d && d.body === t.opening.body && d.title === t.opening.title ? t.opening : null; };
const tkPasteBox = (text, id) => '<pre class="tk-paste" tabindex="0" data-testid="' + id + '">' + esc(text) + '</pre>';

// ---- 定期タスク ----
function tkTaskHtml(t) {
  const last = talkLast(t);
  const o = tkOpened(t);
  const who = last && (last.who === 'host' ? 'ホストの Claude' : '人間');
  return (last ? '<div class="tk-form" data-testid="talk-last"><h4>だれがするか</h4><p><b>autopilot:</b> 予定が来たら、上の「何をする」の用意までをします</p><p><b>' + who + ':</b> ' + lr(last.what) + '（ここは、autopilot にはできません）</p>'
      + '<p class="tk-sub">用意ができると、作業机の人間の番に出ます。' + (last.who === 'host' ? 'ホストの Claude に貼る文も出ます。' : '') + '</p></div>' : '')
    + '<div class="tk-form" data-testid="talk-out"><h4 id="tkouthead" tabindex="-1">GitHub で作る画面に入る文（作ると公開されます）</h4><div id="tkout"></div></div>'
    + (o ? '<div class="tk-note" role="status" data-testid="talk-opened"><b>GitHub で作るのを待っています。</b>動くのは、人間が作ったものだけです。<ol class="tk-steps">'
        + '<li>' + (safeHref(o.url) === '#' ? '' : '<a href="' + esc(safeHref(o.url)) + '" target="_blank" rel="noopener" data-testid="talk-opened-link">開いた画面</a>で、') + (o.hasBody ? '題と本文を確かめて' : '下の本文を貼って') + '作ります（題は変えてもかまいません）</li>'
        + '<li>Project に入れて、Kind を Task にします（Status より先に）</li><li>autopilot が「動かしてよいか」を聞くので、GitHub で 🙋 を外します</li></ol>2 まで済むと、次の読み直しでここから消えます。本文の見えない印は消さないでください。</div>'
        + (o.hasBody ? '' : '<div class="tk-form"><h4>貼る本文</h4><p class="tk-sub">長くて、作る画面には入りませんでした。</p>' + tkPasteBox(o.body, 'talk-opened-body') + '<div class="tk-acts">' + tkBtn('tk-copybody', '本文をコピーする', { id: t.id }) + '</div></div>')
      : t.opening ? '<p class="tk-sub" data-testid="talk-opened-old">前に作る画面を開いたあとで、文が変わりました。まだ作っていなければ、もう一度開いてください。</p>' : '');
}
const tkTaskButton = (t) => tkBtn('tk-task', tkOpened(t) ? 'もう一度開く' : (talkFirst(t).text ? 'よい。この案で、' : '') + 'GitHub で作る画面を開く', { id: t.id, op: true, cls: 'vbtn a-check tk-main', attr: ' id="tktask" data-testid="talk-task"' });
// 新しいタブは、押したその場でしか開けない（あとから開くとブラウザが止める）。先に空のタブを開き、確かめが通ったら移す
async function openTaskNow(id) {
  const doc = tkOutDoc && tkOutDoc.id === id ? tkOutDoc : { title: '', body: '' };
  const tab = window.open('', '_blank');
  if (tab) try { tab.opener = null; tab.document.write('<meta charset="utf-8"><p>公開しないほうがよい言葉が無いかを確かめています。1〜2 分かかることがあります。</p>'); } catch (e) { /* 文が出ないだけ */ }
  await flushTalkFields();
  const t = getTalk(id);
  if (!t) { if (tab) tab.close(); return; }
  const had = (t.marks || []).filter((m) => m.state === 'open').length;
  putTalk(Object.assign({}, t, { making: true }));
  renderTalk();
  const r = await talkOp((o) => runOp({ op: 'talks/task', ...o }), id, { title: doc.title, text: doc.body }, { ok: (j) => (tab ? '作る画面を開きました' : '作る画面の用意ができました。リンクから開いてください') + (j.warn ? '。' + j.warn : '') });
  const url = r && r.talk.opening ? safeHref(r.talk.opening.url) : '#';
  if (tab) { if (url === '#') tab.close(); else tab.location.href = url; }
  const now = getTalk(id);
  if (r || !now) return;
  if (now.making && now.rev === t.rev) { putTalk(Object.assign({}, now, { making: false })); renderTalk(); }
  if (tkShown && tkOpen === id && (now.marks || []).filter((m) => m.state === 'open').length > had) tkEl('tkmarks').focus();
}

// ---- ホストの Claude に貼る文 ----
const tkPasteHtml = (t, live) => '<div class="tk-form" data-testid="talk-paste"><h4>ホストの Claude に貼る文</h4>' + tkPasteBox(t.paste, 'talk-paste-text')
  + '<p class="tk-sub">GitHub には書きません。' + (live ? '「渡した」を押すまで、ここに残ります。' : '') + '</p></div>';
const tkCopyButton = (t, main) => tkBtn('tk-copytext', tkCopied[t.id] ? 'もう一度コピーする' : '文をコピーする', { id: t.id, cls: main ? 'vbtn a-check tk-main' : 'ibtn' });
const tkHandButtons = (t) => tkCopyButton(t, true) + tkBtn('tk-handed', '渡した', { id: t.id, op: true });

// 済んだもの
const tkHandedHtml = (t) => (t.result.kind === 'host' ? '<p class="tk-note end" data-testid="talk-done">ホストの Claude に渡しました。</p>'
  : '<p class="tk-note ai" data-testid="talk-done">' + lr('#' + t.result.issue) + '（定期タスク）ができました。autopilot が「動かしてよいか」を聞くので、GitHub で 🙋 を外すと、予定どおりに動きます。</p>');

async function talkHandAction(act, b) {
  const id = b.dataset.talk;
  if (act === 'tk-task') { await openTaskNow(id); return; }
  const t = getTalk(id);
  if (!t) return;
  if (act === 'tk-copybody') { if (t.opening && await copyText(t.opening.body)) toast('本文をコピーしました'); return; }
  if (act === 'tk-copytext') {
    if (!t.paste || !await copyText(t.paste)) return;
    toast('コピーしました。ホストの Claude に貼ってください');
    tkCopied[id] = true;
    renderTalk();
    return;
  }
  if (act === 'tk-handed') await talkOp((o) => runOp({ op: 'talks/handed', ...o }), id, {}, { ok: (j) => '渡したことにしました。「前に話したこと」から、もう一度コピーできます' + (j.talk.adding ? '。#' + j.talk.adding + ' に足した文か、選んだ画像が、GitHub に残っているかもしれません' : '') });
}
`;

module.exports = { TALK_HAND_CSS, TALK_HAND_SCRIPT };
