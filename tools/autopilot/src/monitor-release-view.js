'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-release-view.js — 作業机の［確かめる］で開く、確認の画面の窓（#6075・EPIC #6006 の B1）。
 *
 * monitor.js の HTML に差しこむ CSS・窓の枠・ページのスクリプトの断片（文字列）。中身は `GET /release-check/page`
 * （確認ページのテンプレート）を iframe に出す。iframe は `allow-same-origin` を付けず、モニターの合言葉に届かないようにする。
 *
 * 中の画面は通信できないので、書きかけと答えを `postMessage` でこの窓に渡し、この窓が daemon に送る（#6076）。中の文は GitHub から来るので、
 * 自分の iframe からの決めた操作だけを通し、Issue の番号は中から受け取らない。
 */

const { FRAME_SANDBOX } = require('./frame-page');

const RELEASE_VIEW_CSS = `
  /* ---- 確認の画面の窓（#6075・docs/autopilot/design-system.md） ---- */
  #relview { position: fixed; inset: 0; z-index: 55; display: none; flex-direction: column; background: var(--ap-bg); }
  #relview.open { display: flex; }
  #relview .rv-top { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; justify-content: space-between; padding: 8px 12px;
    background: var(--ap-surface); border-bottom: 1px solid var(--ap-line); }
  #relview .rv-top .ibtn { min-height: 32px; padding: 4px 12px; font-size: var(--ap-font-sm); }
  #relview .rv-top a { color: var(--ap-link); font-size: var(--ap-font-sm); }
  #relviewframe { flex: 1 1 auto; width: 100%; min-height: 0; border: 0; background: var(--ap-bg); }
`;

const RELEASE_VIEW_HTML = `<div id="relview" role="dialog" aria-modal="true" aria-label="確認の画面" data-testid="release-view">
  <div class="rv-top"><button type="button" class="ibtn" id="relviewback" data-testid="release-view-close">← 作業机に戻る</button>
    <a id="relviewpage" target="_blank" rel="noopener" data-testid="release-view-page" hidden>claude.ai の確認ページを開く ↗</a>
    <button type="button" class="ibtn" data-act="tk-open" data-testid="release-view-talk">新しいアイデアを話す</button></div>
  <iframe id="relviewframe" title="確認の画面" sandbox="${FRAME_SANDBOX}" referrerpolicy="no-referrer" src="about:blank"></iframe>
</div>`;

/**
 * 窓のスクリプトのうち、モニターと iPhone のページ（phone-gate/web/desk.js・#6127）の両方で使う部分。
 * 外から使うもの: findItem・safeHref・runOp・refresh・answerTurn・lastBoard と、ページごとに違う loadReleaseView・askMergeCheck・openMergePr・noteMergeCheck。
 */
const RELEASE_VIEW_CORE = String.raw`
let relViewIssue = null;
function openReleaseView(issue) {
  const it = findItem(issue) || {};
  const page = it.releasePageUrl ? safeHref(it.releasePageUrl) : '#';
  const link = document.getElementById('relviewpage');
  link.hidden = page === '#';
  link.href = page;
  relViewIssue = issue;
  relPageTurn = null;
  relReply = replySeen(lastBoard, issue);
  relDraftRound = null;
  relSig = approveSig(lastBoard, issue);
  loadReleaseView(issue, true); // 人間が開いた（ほかの所からは、自動の読み直し）
  document.getElementById('relview').classList.add('open');
  document.getElementById('relviewback').focus();
}
// ---- 書きかけと答え（#6076） ----
let relDrafts = {};      // まだ daemon に保存していない書きかけの変更（Issue ごと。保存に失敗したものも持ち続ける）
let relSaving = Promise.resolve(true); // 保存の順番
let relTimer = null;
let relSaveError = '書きかけを保存できません。'; // 書きかけを保存できなかった訳（送らなかった理由に書く）
let relSaveLost = false; // 保存できなかったのは、つながらなかったからか
let relPageTurn = null;  // 中の画面に出ている番
let relSending = false;
let relDraftRound = null; // 中の画面の回（開いたときに届く）
let relCheckTimer = null; // 「認める」が押せないあいだの、次の確かめ（#6080）
let relSig = null;       // 板で見た、マージ待ちの様子（番・確かめた版・PR の版）
let relReply = null;     // 中の画面に出ている、AI の返事の様子（#6079）
function replySeen(d, issue) { const it = ((d && d.items) || []).find((x) => x && x.issue === issue); return JSON.stringify((it && it.releaseReply && [it.releaseReply.round, it.releaseReply.left, it.releaseReply.fix]) || null); }
function tellReleaseView(m) { const w = document.getElementById('relviewframe').contentWindow; if (relViewIssue != null && w) w.postMessage(m, '*'); }
function mergeReleaseDraft(a, b) {
  if (!a || a.round !== b.round) return b;
  return Object.assign({}, a, b, { results: Object.assign({}, a.results, b.results), decisions: Object.assign({}, a.decisions, b.decisions), wrote: Object.assign({}, a.wrote, b.wrote) });
}
// 欄ごとに、いつ書いたかを付ける。2 つの画面で違えば、daemon が新しいほうを残す（#6129・D27）
function stampRelease(patch) {
  const wrote = {};
  Object.keys(patch.results || {}).concat(Object.keys(patch.decisions || {})).forEach((id) => { wrote[id] = Date.now(); });
  ['comment', 'notYet'].forEach((k) => { if (patch[k] != null) wrote[k] = Date.now(); });
  return Object.assign({}, patch, { wrote: wrote });
}
// 長すぎて断られた欄だけを持ち続ける（ほかは保存できている。もう一度送ると、別の画面の新しい答えを上書きしてしまう）
function keepLong(patch, long) {
  const only = (m) => Object.fromEntries(Object.entries(m || {}).filter(([id]) => long.indexOf(id) >= 0));
  const out = { round: patch.round, results: only(patch.results), decisions: only(patch.decisions), wrote: patch.wrote };
  ['comment', 'notYet'].forEach((k) => { if (long.indexOf(k) >= 0) out[k] = patch[k]; });
  return out;
}
// 書きかけを保存する。入力のたびには送らず、少し待ってまとめる。1 つずつ順に送り、済んだら true
function flushReleaseDraft(issue) {
  clearTimeout(relTimer);
  relSaving = relSaving.then(() => saveReleaseDraft(issue)).catch(() => false);
  return relSaving;
}
async function saveReleaseDraft(issue) {
  const patch = relDrafts[issue];
  if (!patch) return true;
  delete relDrafts[issue];
  let ok = false;
  const ages = {};
  Object.keys(patch.wrote || {}).forEach((id) => { ages[id] = Math.max(0, Date.now() - patch.wrote[id]); });
  // 前の回の言葉が残っていることがあるので、いま開いている回も渡す（書きかけが無いと、受け口には回が変わったと分からない）
  const current = relViewIssue === issue && relDraftRound ? { current: relDraftRound } : {};
  await runOp({ op: 'release-check/draft', issue, body: Object.assign({}, patch, { issue, wrote: undefined }, Object.keys(ages).length ? { ages } : {}, current), ok: () => '', err: () => null,
    onOk: (j) => { ok = true; if (relViewIssue === issue) { if (!relDrafts[issue]) tellReleaseView({ type: 'autopilot:saved', ok: true }); if (j.turn && !j.turn.open) showReleaseTurn(j.turn); else if (j.kept && !relDrafts[issue]) loadReleaseView(issue); } },
    onErr: (e) => {
      // 回が変わった・板に無いものは、送り直しても通らない（回が変わった言葉は daemon が残している）。
      // 断られた言葉（400）は持ち続ける。捨てると、次の保存が通って、送ったときに欄から消える
      const giveUp = e && [404, 409].indexOf(e.status) >= 0;
      const long = e && e.body && e.body.code === 'too-long' ? e.body.long || [] : null;
      const rest = long ? keepLong(patch, long) : patch;
      if (!giveUp) relDrafts[issue] = relDrafts[issue] ? mergeReleaseDraft(rest, relDrafts[issue]) : rest;
      // 前の回の言葉が、気づきの欄に移った。もう新しい回の画面を開いているので、読み直して見せる（そのまま書くと、移った言葉を上書きする）
      if (e && e.body && e.body.code === 'stale-round' && current.current && current.current !== patch.round) { if (relViewIssue === issue) loadReleaseView(issue); return; }
      relSaveLost = !(e && e.status);
      relSaveError = e && e.status ? e.message : 'autopilot とつながりません。書いたものはこの画面に残っています。';
      if (relViewIssue === issue) tellReleaseView({ type: 'autopilot:saved', ok: false, message: relSaveError });
    } });
  keepRelease(issue);
  return ok;
}
async function sendReleaseView(issue, m) {
  if (relSending) return;
  relSending = true;
  const body = releaseBody(issue, m.type === 'autopilot:resume' ? { issue, round: m.round, resume: true } : { issue, round: m.round, seen: m.seen });
  let answered = false;
  let stale = false; // 前の版の画面から送った（小さな PR・#6119）。断った文は知らせに出し、新しい絵で作り直す
  const reply = (r) => { answered = true; if (relViewIssue === issue) { if (r.turn) relPageTurn = r.turn; tellReleaseView(Object.assign({ type: 'autopilot:sent' }, r)); } };
  try {
    // ［続きを送る］は、もう届いている答えで進むので、保存できない言葉があっても止めない
    if (!(await flushReleaseDraft(issue)) && m.type !== 'autopilot:resume') { reply({ ok: false, message: releaseOutcome(issue, body, relSaveLost ? { status: 0 } : { status: 400, message: relSaveError }) || '送りませんでした。' + relSaveError }); return; }
    await runOp({ op: 'release-check/review', issue, body,
      ok: (j) => '#' + issue + (j && j.allOk ? ' の答えが届きました。［GitHub を開く］で Approve してマージできます' : ' の答えが AI に届きました'), err: (m, e) => (e && e.body && e.body.reload ? m : null),
      onOk: (j) => { releaseOutcome(issue, body, null); reply({ ok: true, turn: j.turn }); },
      onErr: (e) => { const b = (e && e.body) || {}; stale = Boolean(b.reload); const kept = releaseOutcome(issue, body, e || {}); reply({ ok: false, turn: b.turn, answers: b.answers, version: b.version, change: b.change, message: kept || (e && e.status ? e.message : 'autopilot とつながりません。送れたか分かりません。もう一度押しても、二重には書きません。') }); } });
  } finally {
    relSending = false;
    if (!answered) reply({ ok: false, message: 'いま、ほかの所から送っています。少し待ってください。' });
  }
  if (stale && relViewIssue === issue) loadReleaseView(issue);
  refresh();
}
// 終わったあとに残った書きかけを、新しい Issue にする（小さな PR・#6119）
async function makeIssueFromWords(issue, words) {
  // 先に保存しきる。あとから保存が届くと、作ったあとに書きかけが戻る
  await flushReleaseDraft(issue);
  let done = { ok: false, message: 'いま、ほかの所から送っています。少し待ってください。' };
  await runOp({ op: 'screen-check/new-issue', issue, body: { issue, words }, ok: (j) => '#' + j.number + ' を作りました', err: () => null,
    onOk: (j) => { done = { ok: true, number: j.number, url: j.url }; delete relDrafts[issue]; },
    onErr: (e) => { done = { ok: false, message: e && e.status ? e.message : 'autopilot とつながりません。作れたか分かりません。もう一度押しても、二重には作りません。' }; } });
  if (relViewIssue === issue) tellReleaseView(Object.assign({ type: 'autopilot:newissue-done' }, done));
}
function showReleaseTurn(turn) {
  if (relPageTurn && JSON.stringify([relPageTurn.key, relPageTurn.open, relPageTurn.note]) === JSON.stringify([turn.key, turn.open, turn.note])) return;
  relPageTurn = turn;
  tellReleaseView({ type: 'autopilot:turn', turn });
}
// ---- 認める（#6080） ----
const MERGE_RECHECK_MS = 120000;
async function checkReleaseApprove(issue) {
  clearTimeout(relCheckTimer);
  if (relViewIssue !== issue || seenOnGithub()) return;
  // 見ていないあいだは、GitHub を読まない
  if (!document.hidden) {
    const r = await askMergeCheck(issue, null, true);
    // 押せない理由を、小さな PR の行にも出す（#6120・D17）。前に開いたときの「開きました」も、これで消える
    if (!r.ok && r.code && (findItem(issue) || {}).screenSort) { noteMergeCheck(issue, r); rerender(); }
    tellApprove(issue, r);
  } else relCheckTimer = setTimeout(() => checkReleaseApprove(issue), MERGE_RECHECK_MS);
}
function tellApprove(issue, r, blocked) {
  // 先に頼んだ確かめの結果が、あとから届いても、GitHub を読んで分かった番を古い板の番に戻さない
  if (relViewIssue !== issue || seenOnGithub()) return;
  if (r.turn) relPageTurn = r.turn;
  tellReleaseView({ type: 'autopilot:approve', result: r, blocked: Boolean(blocked) });
  clearTimeout(relCheckTimer);
  if (!r.ok && (!r.turn || r.turn.key === 'approve')) relCheckTimer = setTimeout(() => checkReleaseApprove(issue), MERGE_RECHECK_MS);
}
async function sendNotYet(issue, m) {
  const reply = (r) => { if (relViewIssue === issue) { if (r.turn) relPageTurn = r.turn; tellReleaseView(Object.assign({ type: 'autopilot:notyet-sent' }, r)); } };
  const body = releaseBody(issue, { issue, round: m.round, notYet: { reason: m.reason, version: m.version } });
  // 止めるのは、理由を保存できないときだけ。「認める」には観点の言葉を直す欄が無いので、そちらで止めると送る道が無くなる（D41）
  if (!(await flushReleaseDraft(issue)) && (relDrafts[issue] || {}).notYet != null) { reply({ ok: false, message: releaseOutcome(issue, body, relSaveLost ? { status: 0 } : { status: 400, message: relSaveError }) || '送りませんでした。' + relSaveError }); return; }
  let answered = false;
  await runOp({ op: 'release-check/review', issue, body,
    ok: () => '#' + issue + ' の理由が AI に届きました', err: () => null,
    onOk: (j) => { answered = true; releaseOutcome(issue, body, null); reply({ ok: true, turn: j.turn }); },
    onErr: (e) => { answered = true; const b = (e && e.body) || {}; const kept = releaseOutcome(issue, body, e || {}); reply({ ok: false, turn: b.turn, version: b.version, message: kept || (e && e.status ? b.message || e.message : 'autopilot とつながりません。送れたか分かりません。もう一度押しても、二重には書きません。') }); } });
  if (!answered) reply({ ok: false, message: 'いま、ほかの所から送っています。少し待ってください。' });
  refresh();
}
// 中の画面の番が、GitHub を読んで分かったものか（release-turn.js の githubTurn。板より新しい）
function seenOnGithub() { return Boolean(relPageTurn && relPageTurn.boardAt != null); }
function approveSig(d, issue) {
  const it = ((d && d.items) || []).find((x) => x && x.issue === issue) || null;
  const run = ((d && d.running) || []).find((r) => r.issue === issue);
  const turn = answerTurn(it, { running: run ? run.phase : null, finished: ((d && d.finished) || []).find((f) => f.issue === issue) || null });
  // 小さな PR は、確かめた版を画面の確認の分け（撮った版）で見る（#6120）
  const s = it && it.screenSort;
  const m = it && (it.releaseMerge || (s && s.check && s.check.state === 'ok' ? { pr: s.pr, head: s.shot } : null));
  const pr = m ? [it.topicPr].concat(it.prs || []).find((p) => p && p.number === m.pr) || {} : {};
  return JSON.stringify([turn.key, m ? [m.head, pr.head, pr.state] : null, pr.mergeable || null]);
}
// 「認める」・案を考えている・マージのあとは、画面ごと作り直す（案・書きかけ・3 つの文が変わる）。板の様子が変わったときに 1 回だけ
function reloadForApprove(d, turn) {
  const sig = approveSig(d, relViewIssue);
  if (sig === relSig) return false;
  const same = (x) => JSON.stringify(JSON.parse(x || '[]').slice(0, 2));
  const onlyMergeable = same(sig) === same(relSig);
  relSig = sig;
  // コンフリクトの様子は develop が進むたびに変わる。作り直すと、打っている理由からフォーカスが外れるので、確かめ直すだけにする
  if (onlyMergeable && turn.key === 'approve') { checkReleaseApprove(relViewIssue); return false; }
  if (['approve', 'thinking', 'waiting', 'done', 'closed'].indexOf(turn.key) < 0) return false;
  // 板が追いついただけ。もう同じ番を出しているので、断った理由と言葉を消さない
  if (['waiting', 'done', 'closed'].indexOf(turn.key) >= 0 && relPageTurn.key === turn.key && relPageTurn.note === turn.note) return false;
  const issue = relViewIssue;
  flushReleaseDraft(issue).then((ok) => { if (relViewIssue !== issue) return; if (ok) loadReleaseView(issue); else showReleaseTurn(turn); });
  return true;
}
// 板が変わったら、中の画面の番もそろえる。人間の番に戻ったら、新しい画面を読み直す
function syncReleaseView(d) {
  if (relViewIssue == null || !relPageTurn || relSending) return;
  const run = (d.running || []).find((r) => r.issue === relViewIssue);
  const turn = answerTurn((d.items || []).find((x) => x && x.issue === relViewIssue) || null, { running: run ? run.phase : null, finished: (d.finished || []).find((f) => f.issue === relViewIssue) || null });
  const reply = replySeen(d, relViewIssue);
  // GitHub を読んで分かった番は、そのときの板が読み直されるまで、古い板の番で戻さない。新しい板でも人間の番なら、画面を読み直す（その画面も GitHub を読んで番を決める）
  if (seenOnGithub() && turn.tone === 'human') {
    if ((d.updatedAt || 0) <= relPageTurn.boardAt) return;
    relPageTurn = null;
    relReply = reply;
    relSig = approveSig(d, relViewIssue);
    loadReleaseView(relViewIssue);
    return;
  }
  // 画面を撮り終えた（#6118）。絵が増えているので読み直す
  if (relPageTurn.key === 'shooting' && (turn.key === 'screen' || turn.key === 'checked')) { relPageTurn = null; loadReleaseView(relViewIssue); return; }
  if (reloadForApprove(d, turn)) { relReply = reply; return; }
  // 画面のほうが先にマージに気づいていることがある（GitHub を読み直した結果）。板が追いつくまで戻さない
  if (relPageTurn.key === 'waiting' && ['waiting', 'done', 'closed'].indexOf(turn.key) < 0) return;
  if (!turn.open) {
    // 送った言葉と返事は、書き足されるたびに読み直して見せる（AI の番は打っているものが無い・D18・D20）
    if (reply !== relReply) { relReply = reply; loadReleaseView(relViewIssue); }
    showReleaseTurn(turn);
    return;
  }
  // 会話を読んで分かった番（AI の回・もう答えが届いている回）は、板からは分からないので変えない
  if (relPageTurn.open || relPageTurn.key === 'answered' || relPageTurn.key === 'ai-round') return;
  relPageTurn = null;
  relReply = reply;
  loadReleaseView(relViewIssue);
}
// 確認にかかった時間から、閉じているあいだを除くための印（時刻は daemon の手元だけ）
function markReleaseClosed(issue) {
  if (relPageTurn && relPageTurn.open && relDraftRound) relDrafts[issue] = mergeReleaseDraft(relDrafts[issue], { round: relDraftRound, event: 'close' });
}
function closeReleaseView() {
  if (relViewIssue == null) return;
  const issue = relViewIssue;
  markReleaseClosed(issue);
  flushReleaseDraft(issue);
  relViewIssue = null;
  relPageTurn = null;
  clearTimeout(relCheckTimer);
  document.getElementById('relview').classList.remove('open');
  document.getElementById('relviewframe').src = 'about:blank';
  // 開いた行に戻る。行が描き直されていることがあるので、番号で探す
  const back = document.querySelector('#inbox-wait [data-testid="inbox-action"][data-issue="' + issue + '"]') || document.querySelector('#inbox-wait [data-act="rowmenu"][data-issue="' + issue + '"]');
  if (back) back.focus();
}
// 中の画面からの知らせ。ほかの窓からのもの・知らない操作は聞かない
function releaseViewMessage(ev) {
  if (relViewIssue == null || ev.source !== document.getElementById('relviewframe').contentWindow || !ev.data) return;
  const m = ev.data;
  const issue = relViewIssue;
  if (m.type === 'autopilot:close') closeReleaseView();
  else if (m.type === 'autopilot:ready') {
    relPageTurn = m.turn || null;
    if (m.round) relDraftRound = m.round;
    // 前に保存できなかった書きかけを、画面に戻す
    if (relDrafts[issue]) { tellReleaseView({ type: 'autopilot:pending', patch: relDrafts[issue] }); flushReleaseDraft(issue); }
  } else if (m.type === 'autopilot:draft' && m.patch) {
    relDraftRound = m.patch.round;
    relDrafts[issue] = mergeReleaseDraft(relDrafts[issue], stampRelease(m.patch));
    keepRelease(issue, m.patch);
    clearTimeout(relTimer);
    relTimer = setTimeout(() => flushReleaseDraft(issue), 500);
  } else if (m.type === 'autopilot:check') checkReleaseApprove(issue);
  else if (m.type === 'autopilot:github') openMergePr(issue).then((x) => { noteMergeCheck(issue, x.result); tellApprove(issue, x.result, x.blocked); });
  else if (m.type === 'autopilot:notyet') sendNotYet(issue, m);
  else if (m.type === 'autopilot:newissue' && typeof m.words === 'string') makeIssueFromWords(issue, m.words);
  else if (m.type === 'autopilot:send' || m.type === 'autopilot:resume') sendReleaseView(issue, m);
}
`;

/** モニターだけの部分: 中の画面を daemon からじかに開く・版と CI を確かめてから GitHub の PR を開く */
const RELEASE_VIEW_SCRIPT = RELEASE_VIEW_CORE + String.raw`
// 手元に残す・つながったら送り直すのは、iPhone のページだけ（phone-gate/web/desk.js・#6129）。モニターは daemon と同じ Mac で開く
const keepRelease = () => {};
const releaseBody = (issue, body) => body;
const releaseOutcome = () => '';
function loadReleaseView(issue) {
  // 手で固定した色だけを渡す。ふだんは、中の画面も OS の色に従う
  const theme = (document.documentElement.dataset || {}).theme;
  document.getElementById('relviewframe').src = '/release-check/page?issue=' + issue + (theme ? '&theme=' + encodeURIComponent(theme) : '');
}
// 確かめ（POST /release-check/merge-check。読むだけ）。結果は画面と作業机の行で同じものを使う。通らない理由も、中身として返す
// auto は、画面を開いているあいだの自動の確かめ（#6214）
async function askMergeCheck(issue, btn, auto) {
  let r = null;
  await runOp({ op: 'release-check/merge-check', issue, btn, query: auto ? { issue, auto: 1 } : { issue }, body: {}, ok: () => null, err: () => null,
    onOk: (j) => { r = j; },
    onErr: (e) => { r = Object.assign({}, e && e.body, { ok: false, message: (e && e.body && e.body.message) || (e && e.status ? e.message : 'autopilot とつながりません。つながると、もう一度確かめます。') }); } });
  return r || { ok: false, message: 'いま確かめています。終わるまで待ってください。' };
}
// 確かめてから、GitHub の PR を新しいタブで開く。確かめを待つとブラウザがタブを止めるので、押したその場で空のタブを開いておく
async function openMergePr(issue, btn) {
  const tab = window.open('', '_blank');
  if (tab) { try { tab.opener = null; tab.document.title = '確かめています'; tab.document.body.textContent = '版と CI を確かめています。通ると、ここに GitHub の PR が開きます。'; } catch (e) { /* 文は無くてもよい */ } }
  const r = await askMergeCheck(issue, btn);
  const href = r.ok && r.url ? safeHref(r.url) : '#';
  if (tab) { if (href !== '#') tab.location.href = href; else tab.close(); }
  return { result: r, blocked: !tab && href !== '#' };
}
`;

/** ページのイベントの断片（起動の所に差しこむ） */
const RELEASE_VIEW_EVENTS = String.raw`
document.getElementById('relviewback').onclick = closeReleaseView;
window.addEventListener('message', releaseViewMessage);
// タブを閉じる・隠すときは、待たずに保存する
window.addEventListener('pagehide', () => { if (relViewIssue != null) { markReleaseClosed(relViewIssue); flushReleaseDraft(relViewIssue); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && relViewIssue != null) flushReleaseDraft(relViewIssue); });
`;

module.exports = { RELEASE_VIEW_CSS, RELEASE_VIEW_HTML, RELEASE_VIEW_CORE, RELEASE_VIEW_SCRIPT, RELEASE_VIEW_EVENTS };
