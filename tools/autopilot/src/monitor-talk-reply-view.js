'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-talk-reply-view.js — 「新しいアイデアを話す」の窓のうち、その場で答える所と、いまの作業に送る所の見た目（#6275・EPIC #6098）。
 *
 * 答え（`inquiry`）の様子は talk-inquiry.js、送る先の候補（`sendTo`）は talk-send.js が決める。窓の枠・押したときの共通の所は monitor-talk-view.js。
 * 答えの中身の形と、見たことの残し方は、作業の所の窓（monitor-work-view.js）と同じものを使う。話した言葉・AI の文は `esc` か `lr` を通す。
 */

const TALK_REPLY_CSS = `
  .tk-sendto { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin-top: 10px; }
  :is(#talkscroll, #workscroll) .tk-sendto button { display: block; max-width: 100%; text-align: left; overflow-wrap: anywhere; margin-top: 0; }
  .tk-sendto button .tk-sub { font-weight: 400; color: inherit; }
  #tkother { flex: 1 1 260px; min-width: 0; max-width: 100%; min-height: 40px; box-sizing: border-box; font: inherit; color: var(--ap-ink); background: var(--ap-surface); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: 6px 10px; }
`;

const TALK_REPLY_SCRIPT = String.raw`
let tkOther = null;        // 「ほかの作業」で選んでいるもの { id, to }
let tkLookTimer = null;
// 送る前に、ボタンのそばに出す。相手の様子・書いた言葉で変えない（D86）
const TK_STOP_NOTE = '<p class="tk-sub" data-testid="talk-stop-note">送っても作業は止まりません。止めたいときは、送ったあとで、その作業の所の［設計に戻す］（小さなタスクでは［EPIC にする］）を選びます。これまでどおり GitHub で止めることもできます（Status と 🙋）。</p>';

// ---- その場で答える ----
function tkInquiryHtml(t) {
  const q = t.inquiry;
  if (!q) return '';
  const clock = esc(talkClock(q.etaAt, Date.now()));
  if (q.phase === 'reading') return '<p class="tk-note ai" role="status" data-testid="talk-inquiry-reading">AI が調べています。<b>' + clock + ' ごろ</b>までに、ここに答えます（めやす）。過ぎたら、作業机に出ます。'
    + (lastBoard && lastBoard.paused ? 'いまは一時停止中なので、再開してから調べます。' : '') + '</p>';
  if (q.phase === 'late') return '<p class="tk-note" role="status" data-testid="talk-inquiry-late">めやす（' + clock + '）を過ぎても、答えが付いていません。' + (q.error ? 'わけ: ' + lr(q.error) + '。' : '') + 'もう一度頼むか、分かった所までをホストに貼る文にできます。</p>';
  const r = q.reply;
  if (!r) return '';
  const end = workUnseen(t) ? '<i data-wk-end="' + t.id + '"></i>' : '';
  if (r.kind !== 'answer') return end; // 分かった所までは、下の「ホストの Claude に貼る文」に全部入っている
  return '<div class="tk-form" data-testid="talk-inquiry-answer"><h4>答え' + (workUnseen(t) ? ' <span class="kind c-done">新しい答え</span>' : '') + '</h4>'
    + (r.text ? '<p class="tk-words">' + lr(r.text) + '</p>' : '') + wkListHtml('分かったこと', r.found, 'talk-inquiry-found')
    + wkListHtml('見た所', r.saw, 'talk-inquiry-saw') + wkListHtml('確かめていません', r.unsure, 'talk-inquiry-unsure') + '</div>' + end;
}
function tkInquiryButtons(t) {
  const q = t.inquiry || {};
  if (q.phase === 'late') return tkBtn('tk-again', 'もう一度頼む', { id: t.id, op: true, cls: 'vbtn a-check tk-main' }) + tkBtn('tk-pick', 'ホストに貼る文にする', { id: t.id, to: 'host', op: true }) + tkEnd(t);
  if (q.phase !== 'read') return tkEnd(t);
  const make = talkChoices(t).some((c) => c.key === 'small' && c.ok) ? 'small' : 'epic'; // autopilot ではできない見こみなら、小さなタスクは選べない
  return tkBtn('tk-got', '分かった', { id: t.id, op: true, cls: 'vbtn a-check tk-main' }) + tkBtn('tk-pick', 'ここから、作ってもらう', { id: t.id, to: make, op: true })
    + tkBtn('tk-pick', 'もっとくわしく、ホストで調べる', { id: t.id, to: 'host', op: true }) + tkBtn('tk-redo', '言い直す', { id: t.id, op: true });
}

// ---- いまの作業に送る ----
const tkSendLabel = (x) => x.label + (x.spokeAt ? ' · ' + talkClock(x.spokeAt, Date.now()) + ' に話した' : '');
function tkSendHtml(t) {
  const s = t.sendTo;
  if (!s) return '';
  const first = s.first.map((x, i) => '<button type="button" class="' + (i ? 'ibtn' : 'vbtn a-check tk-main') + '" data-act="tk-sendto" data-fk="tk-sendto' + Number(x.to) + '" data-talk="' + t.id + '" data-op-key="' + opKey('talks', t.id) + '" data-to="' + Number(x.to) + '">#' + Number(x.issue) + ' ' + esc(x.title)
    + ' <span class="tk-sub">（' + esc(tkSendLabel(x)) + '）</span></button>').join('');
  return '<div class="tk-form" data-testid="talk-sendto"><h4>どの作業への言葉ですか</h4><p class="tk-sub">選ぶと、その作業の所に届き、そこに返事が付きます。' + (s.first.length ? '' : 'AI には、どの作業か分かりませんでした。') + '</p>' + TK_STOP_NOTE
    + (first ? '<div class="tk-sendto">' + first + '</div>' : '')
    + (s.others.length ? '<div class="tk-acts"><select id="tkother" data-act="tk-other" data-fk="tk-other" data-talk="' + t.id + '" aria-label="ほかの作業" data-testid="talk-send-other"><option value="">ほかの作業を選ぶ</option>'
        + s.others.map((x) => '<option value="' + Number(x.to) + '">#' + Number(x.issue) + ' ' + esc(x.title) + '（' + esc(tkSendLabel(x)) + '）</option>').join('') + '</select>' + tkBtn('tk-sendother', '選んだ作業に送る', { id: t.id, op: true }) + '</div>' : '')
    + '</div>';
}
const tkSendButtons = (t) => tkBtn('tk-pick', '新しいアイデアとして話す', { id: t.id, to: 'epic', op: true }) + tkEnd(t);
// 似ている EPIC が合意ずみのとき（k10）。本文に足すのとは違い、頼みとして届く
const tkNearSendHtml = (t, s) => (s.send ? '<p class="tk-sub">合意ずみなので、本文には足さず、作っている AI に頼みとして届きます。新しく作ることもできます。</p>' + TK_STOP_NOTE + tkBtn('tk-sendto', '#' + s.issue + ' に足す', { id: t.id, to: String(Number(s.issue)), op: true, attr: ' data-testid="talk-near-send"' }) : '');
// 送ったあと。話は、その作業の所に移っている
const tkSentHtml = (t) => '<p class="tk-note ai" data-testid="talk-sent">' + lr('#' + t.issue) + ' に送りました。その作業の所に、返事が付きます。作業は止めていません。</p><div class="tk-acts">' + tkBtn('tk-show', '#' + t.issue + ' の所を開く', { id: t.id, cls: 'vbtn a-check' }) + '</div>';
function paintTalkSend(t) {
  const el = tkEl('tkother');
  if (el && tkOther && tkOther.id === t.id && el.value !== tkOther.to) el.value = tkOther.to;
}
async function sendTalkTo(id, issue) {
  const r = await talkOp((o) => runOp({ op: 'talks/send', ...o }), id, { issue }, { ok: (j) => '#' + j.talk.issue + ' に送りました。その作業の所に、返事が付きます' });
  if (r) tkSaveUnsent(id);
}

/** 扱ったら true */
async function talkReplyAction(act, b) {
  const id = b.dataset.talk;
  if (act === 'tk-got') { await talkOp((o) => runOp({ op: 'talks/got', ...o }), id, {}, { ok: () => '答えを読みました。話したことは、あとから探せます' }); return true; }
  if (act === 'tk-sendto') { await sendTalkTo(id, Number(b.dataset.to)); return true; }
  if (act === 'tk-other') return true;
  if (act !== 'tk-sendother') return false;
  const to = Number(tkEl('tkother').value);
  if (to) await sendTalkTo(id, to);
  else { toast('どの作業に送るかを選んでください', true, { list: false }); tkEl('tkother').focus(); }
  return true;
}
`;

module.exports = { TALK_REPLY_CSS, TALK_REPLY_SCRIPT };
