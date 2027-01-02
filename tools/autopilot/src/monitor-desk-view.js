'use strict';
/**
 * monitor-desk-view.js — 作業机の「次の 1 件」と「そのあと」の見た目（#6028・EPIC #5985）。
 *
 * monitor.js の HTML に差しこむ CSS と、ページのスクリプトの断片（文字列）。何をどの順に出すかは monitor-desk.js の
 * 純粋関数（`deskModel`）が決め、ここでは HTML にするだけ。ボタンの動き（`doForYou`・`assistAction` など）は monitor.js。
 * 題名・本文は `esc` / `linkIssueRefs` / `tipTitle` を通してから HTML に入れる（#2903）。
 */

const DESK_CSS = `
  /* ---- 作業机: 次の 1 件とそのあと（#6028・docs/autopilot/design-system.md） ---- */
  .dk-count b { font-size: var(--ap-font-lg); color: var(--ap-ink); margin-left: 2px; }
  .dk-note { padding: 6px 16px; font-size: var(--ap-font-sm); color: var(--ap-notice); background: var(--ap-notice-wash); border-bottom: 1px solid var(--ap-line-soft); }
  .dk-next { padding: 14px 16px 16px; background: var(--ap-surface-2); border-bottom: 1px solid var(--ap-line); }
  .dk-next > div { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .dk-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: var(--ap-font-md); }
  .dk-next .dk-title { font-size: var(--ap-font-lg); font-weight: 700; line-height: 1.5; overflow-wrap: anywhere; }
  .dk-next .dk-title .tt { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; }
  .dk-sub, .dk-why { font-size: var(--ap-font-sm); color: var(--ap-ink-2); overflow-wrap: anywhere; }
  .dk-why b, .dk-sub b { color: var(--ap-ink); }
  .dk-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .dk-next .dk-acts .vbtn { font-size: var(--ap-font-md); min-height: 40px; padding: 6px 18px; }
  .dk-next .dk-acts .ibtn { min-height: 34px; }
  .dk-h { padding: 8px 16px; font-size: var(--ap-font-sm); font-weight: 600; color: var(--ap-muted); border-bottom: 1px solid var(--ap-line-soft); }
  .dk-row { display: flex; flex-direction: column; gap: 4px; padding: 10px 16px; min-width: 0; border-bottom: 1px solid var(--ap-line-soft); }
  .dk-row .dk-title { min-width: 0; font-size: var(--ap-font-md); font-weight: 600; display: flex; }
  .dk-row .dk-title .tt { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dk-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; font-size: var(--ap-font-sm); color: var(--ap-ink-2); }
  .dk-meta > .kind, .dk-meta > .epicchip, .dk-meta > .ilink, .dk-meta > .gprio { flex: none; white-space: nowrap; margin-right: 0; }
  .dk-meta .dk-now { overflow-wrap: anywhere; min-width: 0; }
  .dk-meta .acts-r { flex-wrap: wrap; justify-content: flex-end; }
  .dk-meta .vbtn { font-size: var(--ap-font-sm); min-height: 28px; }
  .dk-meta > .ilink, .dk-now .ilink, .dk-sub .ilink, .dk-ask .ilink { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .dk-sort { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
  .dk-sort > span:first-child { min-width: 0; }
  .dk-plan { min-width: 0; }
  .dk-row .dk-plan { flex: 1 1 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dk-draft { margin: 0; padding-left: 1.2em; font-size: var(--ap-font-sm); overflow-wrap: anywhere; }
  .dk-aside { display: inline-flex; align-items: center; justify-content: center; min-width: 28px; padding: 4px; }
  .dk-empty { padding: 48px 16px; text-align: center; }
  .dk-empty b { display: block; font-size: var(--ap-font-lg); }
  .dk-ask { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 8px 16px; font-size: var(--ap-font-sm); border-bottom: 1px solid var(--ap-line-soft); }
  .dk-hint { padding: 0 16px 8px; font-size: var(--ap-font-xs); color: var(--ap-muted); }
  .dk-row + .dk-hint { padding-top: 8px; }
  @media (max-width: 899px) {
    .dk-row .dk-title .tt { white-space: normal; overflow-wrap: anywhere; }
    .dk-row .dk-plan { flex-basis: 100%; white-space: normal; overflow-wrap: anywhere; }
    .dk-next .dk-title .tt { -webkit-line-clamp: 6; }
    .dk-row .vbtn, .dk-row .ibtn, .dk-sort .ibtn, .dk-sort + .fy-confirm button { min-height: 36px; }
  }
`;

const DESK_SCRIPT = String.raw`
let openQuestion = null;   // いま開いている質問の Issue
let lastQuestionsHtml = ''; // 前に描いた作業机。中身が変わらなければ描き直さない（'' にすると必ず描き直す）
let lastInbox = { questions: [], assists: [], answered: [], learn: [], waits: [] };
let lastDesk = { next: null, after: [], hosting: [], handed: [], answered: [], notYet: [], design: [], idle: [], start: [], small: [], aside: [], blocked: 0, count: 0, total: 0 };
let lastDeskAll = lastDesk; // 探す欄で絞る前の作業机。右の表が、だれの番かを見る（#6060）
let deskBlocked = window.__apBlocked || []; // 止まっている worker（blocked-panel.js が ap-blocked で知らせる）
let deskOffline = false;   // daemon につながらない
let fyConfirm = null;      // 「これを行います」と確かめている行の Issue
let fyHandOver = null;     // 人間の作業を AI に渡すかを確かめている行の Issue（⋯ の「AI に始めてもらう」・#3167）
let fySwitch = null;       // 画面の確認に替えるかを確かめている行の Issue（取り消せないので、押してすぐには送らない・#6121）
let asidePending = {};     // 「いまはやらない」の、板に映るまでの見た目: 鍵 → { desired, doneAt }
const deskFolds = {};      // たたんだ欄を開いているか（描き直しで閉じないように覚える）
const UNDATED_KEY = 'autopilot:undatedNotice';
window.addEventListener('ap-blocked', (ev) => { deskBlocked = ev.detail || []; rerender(); });
const deskToday = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
const lr = (t) => linkIssueRefs(t, repoUrl);

// 「日を決めてください」を出すか（D11）。見えている画面で出した日だけを覚える
function undatedNotice() {
  let prev = null;
  try { prev = localStorage.getItem(UNDATED_KEY); } catch (e) { /* storage 不可でも動く */ }
  const plan = undatedNoticePlan(prev, deskToday());
  if (plan.save && document.visibilityState === 'visible') {
    try { localStorage.setItem(UNDATED_KEY, plan.save); } catch (e) { /* storage 不可でも動く */ }
  }
  return plan.show;
}
// 外す行の鍵。Issue の番号・'learn'・話の id（t-…。#6133）
const asideKey = (k) => (/^\d+$/.test(k) ? Number(k) : k);
// 外した鍵。押したばかりのものは、板が追いつくまで手元の向きに合わせる
function asideList(d) {
  const keys = (d.aside || []).filter((k) => !(asidePending[k] && !asidePending[k].desired));
  for (const k of Object.keys(asidePending)) {
    const key = asideKey(k);
    if (asidePending[k].desired && keys.indexOf(key) < 0) keys.push(key);
  }
  return keys;
}
// 押したあとに頼んだ板が来たら、その板に従う（あいだに新しい用が来ていれば、出し直す）
function settleAside(askedAt) {
  for (const k of Object.keys(asidePending)) if (asidePending[k].doneAt && askedAt >= asidePending[k].doneAt) delete asidePending[k];
}
async function setAside(raw, aside) {
  const key = asideKey(raw);
  if (asidePending[key] && !asidePending[key].doneAt) return;
  const needs = ((lastBoard && lastBoard.deskNeeds) || {})[key] || [];
  const mine = asidePending[key] = { desired: aside, doneAt: 0 };
  const name = key === 'learn' ? '学びの行' : typeof key === 'string' ? '話したこと' : '#' + key;
  rerender();
  await runOp({ op: 'aside', key: opKey('aside', key), body: aside ? { key, aside, needs } : { key, aside },
    ok: () => name + (aside ? ' を「いまはやらない」に移しました。優先度は変わりません' : ' を戻しました'),
    err: (m) => name + (aside ? ' を「いまはやらない」に移せませんでした: ' : ' を戻せませんでした: ') + m,
    onOk: () => { mine.doneAt = Date.now(); }, onErr: () => { delete asidePending[key]; } });
  if (!mine.doneAt) delete asidePending[key];
  rerender();
}
const ICON_ASIDE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
// 「いまはやらない」と［戻す］。where は 'next'（文字のボタン）/ 'row'（↓）/ 'aside'（外した行）
function asideBtn(r, where) {
  if (!lastBoard || !Array.isArray(lastBoard.aside)) return ''; // 更新前の daemon
  const key = r.type === 'learn' ? 'learn' : r.type === 'talk' ? r.talk.id : r.issue;
  const head = '<button type="button" class="' + (where === 'row' ? 'ibtn dk-aside' : 'ibtn') + '" data-act="' + (where === 'aside' ? 'aside-back' : 'aside') + '" data-key="' + key
    + '" data-op-key="' + opKey('aside', key) + '" data-testid="' + (where === 'aside' ? 'desk-aside-back' : 'desk-aside-btn') + '"';
  // 設計を待つ並びの行（#6137）。外せる用が無いとき（ほかで設計が進んでいる など）は出さない
  if (where === 'queue') return (lastBoard.deskNeeds || {})[key] ? head + ' title="設計の順番の並びから外して、「いまはやらない」に移す。優先度と GitHub の順番は変わらない">あとで</button>' : '';
  if (where === 'aside') return head + ' title="作業机に戻す">戻す</button>';
  return where === 'next' ? head + ' title="作業机から外す。優先度は変わらない">いまはやらない</button>'
    : head + ' aria-label="いまはやらない" title="いまはやらない">' + ICON_ASIDE + '</button>';
}
// 人間の作業（🙋 付きの Backlog）を AI に渡す確かめ（#3167）。「AI に渡す」で初めて送る
const handOverHtml = (w) => fyHandOver === w.issue
    ? '<div class="fy-confirm" role="status" data-testid="inbox-handover-confirm"><span>これを行います: 人間が行う作業 ' + lr('#' + w.issue)
      + ' を AI に渡す。Status を Sprint Backlog へ動かして 🙋 を外し、AI が実装を始めます</span><span class="cbtns">'
      + '<button type="button" class="vbtn a-start" data-act="fy-handover" data-issue="' + w.issue + '" data-op-key="delegate:' + w.issue + '" data-testid="inbox-handover-do">AI に渡す</button>'
      + '<button type="button" class="ibtn" data-act="fy-handover-cancel" data-testid="inbox-handover-cancel">やめる</button></span></div>' : '';
// 人間の作業の予定のボタン（#6182）。済みと案は、その行に出ている予定の印を送る（前の行から押したものを受けないため）
function planBtn(act, label, r, id, main) {
  const key = opKey('human-plan/' + act, r.issue);
  return '<button type="button" class="' + (main ? 'vbtn a-hand' : 'ibtn') + '" data-act="hp-' + act + '" data-issue="' + r.issue + '"' + (id ? ' data-id="' + esc(id) + '"' : '')
    + ' data-op-key="' + key + '" data-testid="desk-plan-' + act + '"' + (busyOps.has(key) ? ' disabled' : '') + '>' + label + '</button>';
}
function planParts(r) {
  const p = r.plan;
  const w = r.w;
  const open = (main) => '<button type="button" class="' + (main ? 'vbtn a-hand' : 'ibtn') + '" data-act="fy-do" data-issue="' + w.issue + '" data-testid="inbox-action" title="Issue を GitHub で開く">Issue を開く</button>';
  const done = p.state === 'due' && p.show ? planBtn('done', '今回の分は済んだ', r, p.entry.id) : '';
  const hp = (findItem(r.issue) || {}).humanPlan || {};
  if (p.state === 'due' && p.host && p.show) {
    return { btn: '<button type="button" class="vbtn a-hand" data-act="hg-open" data-issue="' + r.issue + '" data-testid="host-open">手順を見て進める</button>' + done, below: '' };
  }
  if (p.state === 'empty') {
    return { btn: planBtn('draft', 'AI に書いてもらう', r, null, true) + open(), below: hp.draftFailed ? '<div class="fy-state" data-testid="desk-plan-failed">AI は案を書けませんでした' + (hp.draftWhy ? '（' + lr(hp.draftWhy) + '）' : '') + '。もう一度頼むか、Issue の本文に自分で書いてください</div>' : '' };
  }
  if (p.state === 'draft') {
    return { btn: planBtn('accept', 'これでよい', r, hp.draftId, true) + planBtn('reject', '違う', r, hp.draftId) + open(),
      below: '<div class="fy-state" data-testid="desk-plan-draft"><b>AI の案</b>（まだ予定ではありません。［これでよい］を押すと、Issue の本文に書きます）<ul class="dk-draft">'
        + p.draft.map((e) => '<li>' + esc(e.at) + ' ' + (e.who === 'host' ? 'ホスト' : '人間') + ': ' + lr(e.what) + '</li>').join('') + '</ul></div>' };
  }
  return { btn: p.state === 'drafting' ? open() : open(true) + done, below: '' };
}
async function planAction(act, issue, t) {
  const n = '#' + issue;
  const o = { issue, btn: t, query: { issue }, body: t.dataset.id ? { id: t.dataset.id } : {}, err: (m) => n + ': ' + m };
  await {
    done: () => runOp({ op: 'human-plan/done', ...o, ok: (j) => n + (j.next ? ' の今回の分を済みにしました。次は ' + deskDateLabel(j.next, deskToday()) + ' です' : ' の予定は全部済みました。Issue を閉じてください') }),
    draft: () => runOp({ op: 'human-plan/draft', ...o, ok: () => n + ' のすることの案を、AI が書いています' }),
    accept: () => runOp({ op: 'human-plan/accept', ...o, ok: () => n + ' の案を、Issue の本文に書きました' }),
    reject: () => runOp({ op: 'human-plan/reject', ...o, ok: () => n + ' の案を捨てました' }),
  }[act]();
  await refresh();
}
// 行のボタンと、行の下に出すもの（確かめ・質問の欄・頼みの中身）
function deskParts(r, isNext) {
  if (r.type === 'question') {
    const open = openQuestion === r.issue;
    return { btn: '<button type="button" class="vbtn a-answer" data-act="q-open" data-issue="' + r.issue + '" aria-expanded="' + open + '" data-testid="inbox-question-open">'
      + (open ? '閉じる' : '答える') + '</button>' + moreBtn(r.issue), below: open ? questionCard(r.entry) : '' };
  }
  if (r.type === 'host') {
    // 進めているあいだも開ける（頼みの「済んだ」を押せるように）。button があるのは、人間の番のとき
    return { btn: '<button type="button" class="' + (r.button ? 'vbtn a-hand' : 'ibtn') + '" data-act="hg-open" data-issue="' + r.issue + '" data-testid="host-open">' + esc(r.button || '手順を見る') + '</button>'
      + moreBtn(r.issue), below: '' };
  }
  if (r.type === 'assist') {
    const p = assistParts(r.entry, asOpen[r.issue] != null ? asOpen[r.issue] : isNext);
    return { btn: p.btn + moreBtn(r.issue), below: p.below };
  }
  if (r.type === 'learn') {
    return { btn: '<button type="button" class="vbtn a-check" data-act="learn-act"' + (r.learn.disabled ? ' disabled' : '') + '>' + esc(r.button) + '</button>'
      + '<button type="button" class="ibtn" data-drawer="tasks">中身を見る</button>',
    below: r.learn.error ? '<div class="fy-state">前回の失敗: ' + esc(r.learn.error) + '</div>' : '' };
  }
  if (r.type === 'talk') {
    const t = r.talk;
    const open = (cls, label) => '<button type="button" class="' + cls + '" data-act="tk-show" data-talk="' + t.id + '" data-testid="desk-talk-open">' + label + '</button>';
    // 読むのが遅れたときも、作る前の案が遅れたときも（行の言葉は talkDeskRow）、その場でもう一度頼める
    return { btn: (talkDeskRow(t) || {}).late ? '<button type="button" class="vbtn a-check" data-act="tk-again" data-talk="' + t.id + '" data-op-key="' + opKey('talks', t.id) + '" data-testid="desk-talk-again">' + esc(r.button) + '</button>' + open('ibtn', '開く')
      : open('vbtn a-' + r.tag.key, esc(r.button)), below: '' };
  }
  if (r.type === 'last') {
    return { btn: '<button type="button" class="vbtn a-hand" data-act="tl-open" data-issue="' + r.issue + '" data-testid="desk-last-open">' + esc(r.button) + '</button>' + moreBtn(r.issue), below: '' };
  }
  const w = r.w;
  if (!w) return { btn: moreBtn(r.issue), below: '' };
  const handOver = handOverHtml(w);
  if (r.plan) { const p = planParts(r); return { btn: p.btn + moreBtn(w.issue), below: p.below + handOver }; }
  // 「GitHub で Approve してマージする」の確かめの結果（#3259）。通らなければ理由を出す。押すたびに確かめ直すので、押せるままにする（#6080）
  const mc = w.act === 'merge-epic' || (w.secondary && w.secondary.act === 'merge-epic') ? mergeCheckOf(w) : null;
  const refused = Boolean(mc && !mc.ok);
  // ページを開くだけのボタンは、確かめを挟まずに開く（D26）。🙋 や Status を動かすものは、行の中で確かめてから行う
  const opens = w.act === 'open' || w.act === 'review' || w.act === 'screen' || w.act === 'screen-pr' || w.act === 'release' || w.act === 'answer' || w.act === 'merge-epic';
  const btn = w.act === 'design-ask' ? designAskBtn(w.issue, true, r.button)
    : w.act === 'design-open' ? '<button type="button" class="vbtn a-answer" data-act="design-open" data-issue="' + w.issue + '" data-testid="inbox-action" title="' + esc('押すと: ' + w.happens) + '">' + esc(r.button) + '</button>'
    : r.button ? '<button type="button" class="vbtn a-' + r.tag.key + '" data-act="' + (opens ? 'fy-do' : 'fy-ask') + '" data-issue="' + w.issue + '" data-testid="inbox-action"'
    + ' title="' + esc('押すと: ' + w.happens) + '">' + esc(r.button) + '</button>' : '';
  // 2 つ目のボタン: 「答えた」（設計の相談・#6030）と「渡すのを取り消す」。押すとすぐ送る。案が返った行の「GitHub で Approve してマージする」は、確かめてから PR を開く（#6101）
  const secOp = w.secondary ? { 'turn-answered': 'epic-turn/answered', 'undo-handover': 'release-check/undo' }[w.secondary.act] : null;
  // 確認の画面を開くだけのもの（「認める」・#6080）
  const sec = w.secondary && w.secondary.act === 'open-review' ? '<button type="button" class="ibtn" data-act="open-review" data-issue="' + w.issue + '" data-testid="inbox-secondary" title="' + esc('押すと: ' + w.secondary.happens) + '">' + esc(w.secondary.button) + '</button>'
    : w.secondary && w.secondary.act === 'merge-epic' ? '<button type="button" class="ibtn" data-act="merge-check" data-issue="' + w.issue + '" data-op-key="' + opKey('release-check/merge-check', w.issue) + '" data-testid="inbox-secondary" title="' + esc('押すと: ' + w.secondary.happens) + '">' + esc(w.secondary.button) + '</button>'
    : secOp
    ? '<button type="button" class="ibtn" data-act="' + w.secondary.act + '" data-issue="' + w.issue + '" data-op-key="' + opKey(secOp, w.issue) + '" data-testid="inbox-secondary"'
      + (busyOps.has(opKey(secOp, w.issue)) ? ' disabled' : '')
      + ' title="' + esc('押すと: ' + w.secondary.happens) + '">' + esc(w.secondary.button) + '</button>' : '';
  const refusedNote = refused
    ? '<div class="fy-state" data-testid="inbox-merge-refused">⛔ まだ GitHub を開けません: ' + esc(mc.reason) + '（もう一度押すと、確かめ直します）</div>'
    // 確かめが通って、GitHub を開いた。Approve とマージは GitHub で
    : mc ? '<div class="fy-state" data-testid="inbox-merge-opened">' + lr('GitHub で PR #' + mc.pr + ' を開きました（確かめた' + (w.small ? '版 ' : ' topic ')) + '<code data-testid="inbox-merge-sha">' + esc(mc.sha) + '</code>'
      + lr('）。Approve とマージは GitHub で行う。' + (w.small ? 'マージされると、#' + w.issue + ' は終わる' : 'マージされたら EPIC #' + w.issue + ' は autopilot が閉じる'))
      + mergeNotesHtml(mc.notes, esc) + '</div>' : ''; // 分類の案内には ⚠️ を付けない（mergeNoteIcon）
  // 押すとすぐ行わず、行の中で「これを行います」と確かめる
  const confirm = fyConfirm === w.issue && r.button
    ? '<div class="fy-confirm" role="status" data-testid="inbox-confirm"><span>これを行います: ' + lr(w.happens) + '</span><span class="cbtns">'
      + '<button type="button" class="vbtn a-' + r.tag.key + '" data-act="fy-do" data-issue="' + w.issue + '" data-testid="inbox-confirm-do">行う</button>'
      + '<button type="button" class="ibtn" data-act="fy-cancel" data-testid="inbox-confirm-cancel">やめる</button></span></div>' : '';
  return { btn: btn + sec + moreBtn(w.issue), below: refusedNote + confirm + handOver };
}
// 「AI が確かめる」の行の、前と後の画面を見る口と、画面の確認に替える口（#6121）。替えられるのは、エディタかページを変えた PR だけ
function sortBtns(r) {
  const key = opKey('screen-check/switch', r.issue);
  return (r.sort.shown ? '<button type="button" class="ibtn" data-act="sort-view" data-issue="' + r.issue + '" data-testid="desk-sort-view" title="AI が確かめた、前の画面とあとの画面を並べて見る">前と後を見る</button>' : '')
    + (r.sort.swap === 'yes' ? '<button type="button" class="ibtn" data-act="sort-switch" data-issue="' + r.issue + '" data-op-key="' + key + '" data-testid="desk-sort-switch"' + (busyOps.has(key) ? ' disabled' : '')
      + ' title="自分で画面を見て答える形に替える">画面の確認に替える</button>' : '');
}
function switchConfirm(r) {
  return fySwitch !== r.issue || r.sort.swap !== 'yes' ? '' : '<div class="fy-confirm" role="status" data-testid="desk-sort-confirm"><span>これを行います: この PR を、人間が画面を見て答える形に替える。PR が閉じるまで効き、取り消せない。'
    + (r.sort.shown ? '' : '画面がまだ無いので、AI が撮り終えてから、ここに戻る') + '</span><span class="cbtns">'
    + '<button type="button" class="vbtn a-check" data-act="sort-switch-do" data-issue="' + r.issue + '" data-op-key="' + opKey('screen-check/switch', r.issue) + '" data-testid="desk-sort-switch-do">替える</button>'
    + '<button type="button" class="ibtn" data-act="sort-switch-cancel" data-testid="desk-sort-switch-cancel">やめる</button></span></div>';
}
const DESK_TESTID = { host: 'inbox-host', question: 'inbox-question', assist: 'inbox-assist', learn: 'inbox-learning', talk: 'inbox-talk', last: 'inbox-last', wait: 'inbox-wait' };
// 1 件の行。isNext は「次の 1 件」の大きい形。quiet はたたんだ欄の行（札の代わりに、いつ出るかを書く）
function deskRow(r, isNext, quiet, aside) {
  const w = r.w || {};
  const p = deskParts(r, isNext);
  if (aside) p.btn = asideBtn(r, 'aside') + (r.issue == null ? '' : moreBtn(r.issue));
  else if (isNext) {
    // 次の 1 件では、⋯ の手前（ボタンの並びの中）に置く
    const more = r.issue == null ? '' : moreBtn(r.issue);
    const at = more ? p.btn.lastIndexOf(more) : -1;
    p.btn = at < 0 ? p.btn + asideBtn(r, 'next') : p.btn.slice(0, at) + asideBtn(r, 'next') + p.btn.slice(at);
  } else if (!quiet) p.btn += asideBtn(r, 'row');
  const attrs = ' data-testid="' + DESK_TESTID[r.type] + '"' + (r.issue != null ? ' data-issue="' + r.issue + '"' : '')
    + (w.kind ? ' data-kind="' + w.kind + '"' : '') + (w.epicPhase ? ' data-epic-phase="' + esc(w.epicPhase) + '"' : '')
    + (w.reminder ? ' data-reminder="1"' : '') // 答えたのに 🙋 が付いたまま（#2719）
    + (r.type === 'assist' ? ' data-assist-kind="' + esc((r.entry.assist || {}).kind || '') + '"' : '');
  const tag = r.tag && r.tag.label ? '<span class="kind a-' + r.tag.key + '" data-testid="desk-tag">' + esc(r.tag.label) + '</span>' : '';
  const size = r.size ? '<span class="epicchip" data-testid="desk-size">' + lr(r.size.label) + '</span>' : '';
  const later = r.later ? '<span class="small">💤 あとで</span>' : '';
  const tip = { issue: r.issue, title: r.title, status: r.status, tag: r.tag && r.tag.label ? r.tag : null, note: w.happens && r.button ? '押すと: ' + w.happens : '' };
  const title = '<div class="dk-title" data-testid="inbox-wait-title">' + (r.issue == null ? '<span class="tt">' + esc(r.title) + '</span>'
    : tipTitle('span', 'i:' + r.issue, tip, shortTitle(r.title))) + '</div>';
  const link = r.issue != null ? ilink(r.issue, r.url) + busyBadge(r.issue) : '';
  const now = r.when || r.now;
  // 画面をだれが確かめるかと、いつ本番に出るか（#6117）
  const btns = r.sort && !aside ? sortBtns(r) : '';
  const sortText = r.sort ? '<b>' + esc(r.sort.label) + '</b> ' + lr(r.sort.reason) + ' · ' + esc(r.sort.when) : '';
  const sort = r.sort ? '<div class="dk-sub' + (btns ? ' dk-sort' : '') + '" data-testid="desk-sort" data-sort="' + esc(r.sort.kind) + '">' + (btns ? '<span>' + sortText + '</span>' + btns : sortText) + '</div>' + switchConfirm(r) : '';
  // CI・develop とのぶつかりの理由（C1・#6175）
  const why = w.why && !aside ? '<div class="dk-sub" data-testid="desk-pr-why">' + lr(w.why) + '</div>' : '';
  if (isNext) {
    return '<div' + attrs + '><div class="dk-head"><b>次の 1 件</b>' + tag + size + later + '</div>' + title
      + '<div class="dk-sub">' + link + (link ? '　' : '') + lr(now) + '</div>' + why + sort
      + (r.plan && r.plan.why ? '<div class="dk-why" data-testid="desk-plan-why"><b>いま出たわけ:</b> ' + esc(r.plan.why) + '</div>' : '')
      + '<div class="dk-why" data-testid="desk-reason"><b>先にする理由:</b> ' + esc(r.reason) + '</div>'
      + '<div class="dk-acts">' + p.btn + '</div>' + p.below + '</div>';
  }
  return '<div class="dk-row"' + attrs + '>' + title
    + '<div class="dk-meta" data-testid="inbox-wait-meta">' + (quiet ? '' : tag) + size + link
    + '<span class="gprio ' + r.priority.toLowerCase() + '">' + r.priority + '</span>' + later
    + (now && r.plan && !r.when ? '<span class="dk-now dk-plan" title="' + esc(now) + '">' + lr(now) + '</span>' : now ? '<span class="dk-now">' + lr(now) + '</span>' : '') + (r.plan && r.plan.why ? '<span class="small" data-testid="desk-plan-why">' + esc(r.plan.why) + '</span>' : '') + '<span class="acts-r">' + p.btn + '</span></div>' + why + sort + p.below + '</div>';
}
function deskFold(key, testid, label, rows, hint) {
  return rows.length ? '<details class="fy-fold" data-fold="' + key + '" data-testid="' + testid + '"' + (deskFolds[key] ? ' open' : '') + '><summary>'
    + esc(label) + ' · ' + rows.length + '</summary>' + (hint ? '<div class="dk-hint">' + esc(hint) + '</div>' : '')
    + rows.map((r) => deskRow(r, false, true, key === 'aside')).join('') + '</details>' : '';
}
// 小さなタスクのいま（#6031・M14）。はじめから開いておく
function deskSmall(rows, gone) {
  const row = (r) => {
    const who = FLOW_WHO[r.who];
    return '<div class="dk-row" data-testid="desk-small-row" data-issue="' + r.issue + '" data-who="' + r.who + '"><div class="dk-title">'
      + tipTitle('span', 's:' + r.issue, { issue: r.issue, title: r.title, status: r.status, note: '' }, shortTitle(r.title)) + '</div>'
      + '<div class="dk-meta"><span class="kind ' + who[1] + '">' + who[0] + '</span>' + ilink(r.issue, r.url) + busyBadge(r.issue)
      + '<span class="dk-now">' + lr(r.now) + deployLinks(r) + '</span>' + (r.active ? '<span class="acts-r">' + moreBtn(r.issue) + '</span>' : '') + '</div></div>';
  };
  return rows.length ? '<details class="fy-fold" data-fold="small" data-testid="desk-small"' + (deskFolds.small === false ? '' : ' open') + '><summary>小さなタスクのいま · '
    + rows.length + '</summary>' + rows.map(row).join('') + (gone ? '<div class="dk-hint" data-testid="desk-small-gone">' + esc(gone) + '</div>' : '') + '</details>' : '';
}
function deskEmpty(m, items, note) {
  if (m.filtered) return '<div class="empty" data-testid="desk-empty">当たるものはありません</div>';
  // 読めていないあいだは「することはありません」と言わない（D26）
  if (note) return '<div class="empty" data-testid="desk-empty">いま読めていないので、することがあるかは分かりません</div>';
  // 外したものがあるのに「することはありません」と言わない（D27）
  if (m.aside.length) {
    return '<div class="dk-empty" data-testid="desk-empty"><b>いま出しているものはありません</b><span class="small">「いまはやらない」が ' + m.aside.length + ' 件あります</span></div>';
  }
  const ai = deskAiCount(items);
  const what = [ai.epics ? 'EPIC ' + ai.epics + ' つ' : '', ai.small ? '小さなタスク ' + ai.small + ' 件' : ''].filter(Boolean).join('と');
  return '<div class="dk-empty" data-testid="desk-empty"><b>いま、人間がすることはありません</b><span class="small">'
    + (what ? 'AI が' + (ai.epics ? ' ' : '') + what + 'を進めています' : 'AI が進めているものもありません') + '</span></div>';
}
// 中身を入れかえるが、data-keep の付いた要素（開いている枠）と、それを入れている所は作り直さない。枠は、DOM から 1 度でも外すと
// 読み直されて、書いている途中の欄と見本の動きが消えるため。next に同じ data-keep が無ければ、ふつうに消える
function patchKeep(live, next) {
  const keepOf = (n) => { if (n.nodeType !== 1) return null; if (n.dataset.keep) return n.dataset.keep; const k = n.querySelector('[data-keep]'); return k ? k.dataset.keep : null; };
  let at = live.firstChild;
  for (const n of Array.from(next.childNodes)) {
    const key = keepOf(n);
    let old = key ? at : null;
    while (old && keepOf(old) !== key) old = old.nextSibling;
    if (!old) { live.insertBefore(n, at); continue; }
    while (at !== old) { const gone = at; at = at.nextSibling; gone.remove(); }
    at = old.nextSibling;
    if (n.dataset.keep) continue;
    for (const a of Array.from(n.attributes)) old.setAttribute(a.name, a.value);
    patchKeep(old, n);
  }
  while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
}
function setDeskHtml(el, html) {
  if (!el.querySelector || !el.querySelector('[data-keep]')) { el.innerHTML = html; return; }
  const t = document.createElement('template');
  t.innerHTML = html;
  patchKeep(el, t.content);
}
function renderInbox(d) {
  const items = (d.items || []).map((it) => Object.assign({}, it, { later: effectiveLater(it, laterPending) }));
  const withLater = Object.assign({}, d, { items });
  const note = deskReadNote(d, deskOffline);
  // 板を一度も読めていないあいだは、質問・学び・タスクの行も出さない（D76・#6166）。マージずみのものがまざっているかもしれない
  const blind = Boolean(note && note.blind);
  lastInbox = blind ? inboxModel({}, null) : inboxModel(withLater, lastLearn);
  const desk = { board: withLater, inbox: lastInbox, forYou: forYouModel(withLater, { repoUrl, now: Date.now() }),
    blocked: deskBlocked, tasks: blind ? null : lastTasks, today: deskToday(), query: findQuery(), aside: asideList(d), talks: lastTalks };
  const m = deskModel(desk);
  lastDeskAll = m.filtered ? deskModel(Object.assign({}, desk, { query: '' })) : m;
  const small = smallModel({ board: withLater, desk: m, blocked: deskBlocked, today: deskToday(), query: findQuery() });
  m.small = small.rows;
  m.smallNote = small.note;
  m.idle = small.idle;
  lastDesk = m;
  const rows = deskRows(m);
  if (openQuestion != null && !lastInbox.questions.some((q) => q.issue === openQuestion)) openQuestion = null;
  if (fyConfirm != null && !rows.some((r) => r.issue === fyConfirm && r.button)) fyConfirm = null;
  if (fySwitch != null && !rows.some((r) => r.issue === fySwitch && r.sort && r.sort.swap === 'yes')) fySwitch = null;
  if (fyHandOver != null && !rows.some((r) => r.issue === fyHandOver)) fyHandOver = null;
  renderRail();
  renderHostGuide();
  renderTaskLast();
  const noteEl = document.getElementById('desknote');
  noteEl.textContent = note ? note.text : '';
  noteEl.hidden = !note;
  document.getElementById('inboxcount').innerHTML = (m.filtered ? '当たったもの ' : 'いま動けるもの ')
    + '<b data-testid="desk-count">' + (blind ? '—' : m.count) + '</b>';
  const el = document.getElementById('inbox-wait');
  // メモを書いている途中は描き直さない（5 秒ごとの読み直しでカーソルが飛ぶのを防ぐ）
  const a = document.activeElement;
  if (a && a.tagName === 'TEXTAREA' && el.contains(a)) return;
  clearTipInfos(false);
  const undated = m.undated && !m.filtered && !note && undatedNotice()
    ? '<div class="dk-ask" data-testid="desk-undated"><span>日を決めていない作業が ' + m.undated + ' 件あります。日を決めてください</span>'
      + '<button type="button" class="ibtn" data-act="desk-undated">見る</button></div>' : '';
  // 人間のマージを受け取った知らせ（M1・#6166）。行は消えているので、ここで 1 行だけ伝える。数には入れない
  // 閉じられないもの（D27）と、サーバーの本番への作業が失敗したもの（D73）は、文を替える。後者の見に行く先は「EPIC の流れ」と「小さなタスクのいま」に出る
  const got = (state, id, words) => {
    const list = m.filtered || blind ? [] : (d.merged || []).filter((x) => (x.stuck ? 'stuck' : x.stopped ? 'stopped' : '') === state).map((x) => '#' + x.issue);
    return list.length ? '<div class="dk-ask" role="status" data-testid="' + id + '"><span>' + lr(list.join('・') + words) + '</span></div>' : '';
  };
  const merged = got('stuck', 'desk-merged-stuck', ' を閉じられません。GitHub で閉じてください')
    + got('stopped', 'desk-merged-stopped', ' は、本番へのデプロイが止まっているかもしれません')
    + got('', 'desk-merged', ' のマージを受け取りました。することはありません');
  const designing = designCardsHtml(d);
  const queue = designing + designQueueHtml(d);
  const html = merged + (m.next ? '<div class="dk-next" data-testid="desk-next">' + deskRow(m.next, true) + '</div>' : '')
    + (!m.next && !m.after.length && (m.filtered ? !queue : !m.blocked) ? deskEmpty(m, items, note) : '')
    + undated
    + (m.after.length ? '<div class="dk-h" data-testid="desk-after-head">' + (m.filtered ? '当たったもの' : 'そのあと') + ' · ' + m.after.length + '</div>'
      + '<div data-testid="desk-after">' + m.after.map((r) => deskRow(r, false)).join('') + '</div>' : '')
    // ホストの AI が引き取ったもの（#6032）。数に入れない
    + (m.hosting.length ? '<div data-testid="desk-hosting"><div class="dk-h">ホストで進めています · ' + m.hosting.length + '</div>' + m.hosting.map((r) => deskRow(r, false, true)).join('') + '</div>' : '')
    // 渡した答え（#5614）と、答えた質問。人間の番ではないので数えないが、取り消せるようにたたまずに出す
    + (m.handed.length ? '<div class="dk-h">AI に渡した · ' + m.handed.length + '</div>' + m.handed.map((r) => deskRow(r, false, true)).join('') : '')
    + (m.filtered ? '' : m.answered.map((q) => '<div class="fi"><span class="kind c-done">答えた</span><span class="t">' + ilink(q.issue)
      + ' <span class="small">worker が答えを読んで先へ進めるのを待っています</span></span></div>').join(''))
    // 設計中の EPIC（#6126）と、次に設計する EPIC（#6124）。数に入れない。［同期］と並べかえの入口があるので、たたまない
    + designClosedHtml(d) + queue + designClosedSeenHtml(d)
    // 人間が外したもの（#6033）。数に入れない
    + deskFold('aside', 'desk-aside', 'いまはやらない', m.aside, '新しい質問や確認が来たら、作業机に出し直します')
    + deskSmall(m.small, m.smallNote)
    + deskFold('notYet', 'desk-not-yet', 'まだ出さない作業', m.notYet, '日は、Issue の本文の「人間がすること」か、GitHub の Project の「次に見る日」で決めます')
    + deskFold('design', 'desk-design', '設計ずみで、まだ始めていない EPIC', m.design)
    + deskFold('idle', 'inbox-idle', '人間の番ではない', m.idle)
    // 🙋 なしの Backlog の Issue（#3167）。人間の番ではないので数えず、たたんでおく。始めてよければ AI に渡す
    + deskFold('start', 'inbox-backlog-start', 'AI に始めてもらえる（Backlog）', m.start, 'いまは進めないと置いたもの。始めてよければ AI に渡す');
  if (html === lastQuestionsHtml) return;
  const focusTip = focusedTipKey();
  setDeskHtml(el, html);
  lastQuestionsHtml = html;
  restoreTipFocus(focusTip);
}
// GitHub の画面から戻ったら、次の 1 件の PR だけを読み直してもらう（M5・#6166）。番が変わったら、次の 1 件も続けて見る（5 件まで）。
// 読む間隔（同じ PR は 30 秒に 1 回）と、読まないほうがよいときは daemon が決める
let deskReturning = false;
async function deskReturn() {
  if (deskReturning || document.visibilityState !== 'visible' || deskOffline || !lastBoard) return;
  deskReturning = true;
  try {
    const seen = [];
    while (seen.length < 5) {
      const n = deskRereadTarget(lastDeskAll, lastBoard);
      if (n == null || seen.indexOf(n) >= 0) break;
      seen.push(n);
      const j = await runOp({ op: 'desk/reread', key: opKey('desk/reread', n), query: { issue: n }, body: {}, ok: () => null, err: () => null });
      if (!j || !j.read) break;
      await refresh();
    }
  } finally { deskReturning = false; }
}
// いま画面に出ている行（たたんだ欄の中も）
const deskRows = (m) => [m.next].concat(m.after, m.hosting, m.handed, m.aside, m.notYet, m.design, m.idle, m.start).filter(Boolean);
`;

/** ページのイベントの断片（起動の所に差しこむ） */
const DESK_EVENTS = String.raw`
document.addEventListener('visibilitychange', deskReturn);
window.addEventListener('focus', deskReturn);
`;

module.exports = { DESK_CSS, DESK_SCRIPT, DESK_EVENTS };
