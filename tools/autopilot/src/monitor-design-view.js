'use strict';
/**
 * monitor-design-view.js — 作業机の「設計中」の枠・［設計を頼む］・相談のページの枠とのやりとり（#6126・#6128・EPIC #6012）。
 *
 * monitor.js の HTML に差しこむ CSS と、ページのスクリプトの断片（文字列）。だれの番か・段・いまの様子の文は design.js の
 * `designView` が決め、板の item の `design` に載って届く。ここでは HTML にするだけ（番を決め直さない）。
 * 案の文は AI が書いたものなので、別の起源の枠（design-page.js）の中だけに出す。答えと言葉は、どれも `esc` を通してから HTML に入れる（#2903）。
 * 枠から受けるのは、design-answer.js の `cleanDesignMessage` を通ったものだけ。どの EPIC・どの回への答えかは、枠から決める。
 */
const { FRAME_SANDBOX } = require('./frame-page');

const DESIGN_CSS = `
  /* ---- 作業机: 設計中の EPIC（#6126・docs/autopilot/design-system.md） ---- */
  .dsg { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--ap-line); min-width: 0; }
  .dk-note[data-testid="design-both"] .ibtn { margin: 4px 0 0 8px; }
  .dsg-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; font-size: var(--ap-font-md); }
  .dsg-head .dk-title { min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
  .dsg-stages { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .dsg-stages li { padding: 5px 12px; border: 1px solid var(--ap-line); border-radius: 6px; font-size: var(--ap-font-sm); color: var(--ap-ink-2); background: var(--ap-surface); }
  .dsg-stages li[data-state="now"] { border-color: var(--ap-human); background: var(--ap-human-wash); color: var(--ap-human); font-weight: 700; }
  .dsg-stages li[data-state="done"] { color: var(--ap-done); }
  .dsg-note { padding: 8px 12px; border-radius: 6px; font-size: var(--ap-font-sm); background: var(--ap-ai-wash); color: var(--ap-ai); overflow-wrap: anywhere; }
  .dsg-note.human { background: var(--ap-human-wash); color: var(--ap-human); }
  .dsg-note.done { background: var(--ap-done-wash); color: var(--ap-done); }
  .dsg-frame { border: 2px solid var(--ap-line); border-radius: 8px; background: var(--ap-surface-2); min-width: 0; overflow: hidden; }
  .dsg-frame iframe { display: block; width: 100%; height: 420px; border: 0; }
  .dsg-bar { display: flex; justify-content: flex-end; padding: 6px 8px; border-bottom: 1px solid var(--ap-line); background: var(--ap-surface); }
  .dsg-frame.wide { position: fixed; inset: 0; z-index: 55; display: flex; flex-direction: column; border: 0; border-radius: 0; }
  .dsg-frame.wide iframe { flex: 1 1 auto; min-height: 0; height: auto !important; }
  .dsg-hist { border-top: 1px solid var(--ap-line); padding-top: 10px; font-size: var(--ap-font-md); overflow-wrap: anywhere; }
  .dsg-hist h4 { margin: 0 0 4px; font-size: var(--ap-font-md); }
  .dsg-hist ul { margin: 0; padding-left: 20px; }
  .dsg-ans, .dsg-left .w { white-space: pre-wrap; }
  .dsg-ans.undone { color: var(--ap-muted); }
  .dsg-ans .ibtn { margin-left: 8px; white-space: nowrap; }
  .dsg-hist .fy-confirm { margin: 6px 0 10px; }
  .dsg-hint { font-size: var(--ap-font-sm); color: var(--ap-ink-2); overflow-wrap: anywhere; }
  .dsg-asks { border-top: 1px solid var(--ap-line); padding-top: 10px; font-size: var(--ap-font-sm); overflow-wrap: anywhere; }
  .dsg-asks h4 { margin: 0 0 4px; font-size: var(--ap-font-md); }
  .dsg-ask { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; padding: 4px 0; }
  .dsg-ask > span { flex: 1 1 240px; min-width: 0; }
  .dsg-stop { border-top: 1px solid var(--ap-line); padding-top: 10px; }
  .dsg-left { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--ap-line); border-radius: 6px; font-size: var(--ap-font-sm); overflow-wrap: anywhere; }
  .dsg-head > .ilink, .dsg-note .ilink { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .dq .dk-meta .vbtn.a-check { font-size: var(--ap-font-md); min-height: 36px; padding: 6px 16px; }
`;

const DESIGN_SCRIPT = String.raw`
let designAsking = null; // 「ほかで設計が進んでいます」と知らせている行 { issue, owner }
function designAskBtn(issue, strong, label, why) {
  const fresh = !label || label === '設計を頼む';
  const key = opKey('design/ask', issue);
  return '<button type="button" class="' + (strong ? 'vbtn a-check' : 'ibtn') + '" data-act="design-ask" data-issue="' + issue + '" data-op-key="' + key + '" data-testid="design-ask"'
    + (why || busyOps.has(key) ? ' disabled' : '') + ' title="' + (why ? esc(why) : label === 'ストーリーの案まで頼む' ? 'いまの相談を待つあいだに、コンテナの AI がストーリーの案までを作っておく' : !fresh ? '答えと作りかけを残したまま、続きから始める' : 'コンテナの AI と、ストーリーから設計を始める。GitHub の Issue は書きかえない') + '">' + esc(label || '設計を頼む') + '</button>';
}
// 頼む前の知らせ（D29）。だれが進めているかを見てから、頼むかを選ぶ
function designAskConfirm(issue) {
  if (!designAsking || designAsking.issue !== issue) return '';
  return '<div class="fy-confirm" role="status" data-testid="design-ask-confirm"><span>' + lr(designAsking.owner) + '。ここで頼むと、別に設計を始めます。</span><span class="cbtns">'
    + '<button type="button" class="vbtn a-start" data-act="design-ask-seen" data-issue="' + issue + '" data-op-key="' + opKey('design/ask', issue) + '">それでも頼む</button>'
    + '<button type="button" class="ibtn" data-act="design-ask-cancel">やめる</button></span></div>';
}
// 相談のページ（#6128）。案の文は AI が書いたものなので、ここには入れず、別の起源の枠の中だけに出す（e3）。
// data-keep が同じあいだは、作業机を描き直しても枠を作り直さない（patchKeep）
function designFrameHtml(issue, v) {
  const theme = (document.documentElement.dataset || {}).theme;
  return '<div class="dsg-frame" data-keep="design:' + issue + ':' + v.run + '" data-testid="design-page">'
    + (v.samples ? '<div class="dsg-bar"><button type="button" class="ibtn" data-act="design-wide" aria-pressed="false" data-testid="design-wide">見本を広げて見る</button></div>' : '')
    + '<iframe title="#' + issue + ' の相談のページ" data-design-frame="' + issue + '" data-run="' + v.run + '" sandbox="${FRAME_SANDBOX}" referrerpolicy="no-referrer"'
    + ' src="/design/page?issue=' + issue + '&amp;run=' + v.run + (theme ? '&amp;theme=' + encodeURIComponent(theme) : '') + '"></iframe></div>';
}
// ここまでの答え（G6）と、先に送られたので届かなかった言葉（D20）
let designBacking = null; // ［ここまで戻す］の確かめを出している行 { issue, run }
function designHistoryHtml(issue, v) {
  const btn = (h) => h.canBack ? '<button type="button" class="ibtn" data-act="design-back" data-issue="' + issue + '" data-run="' + h.run + '" data-testid="design-back" aria-label="' + esc(h.label) + 'の答えまで戻す"'
    + ' title="この答えと、あとの答えを取り消して、このときのページをもう一度出す">ここまで戻す</button>' : '';
  const row = (h) => '<div class="dsg-ans' + (h.undone ? ' undone' : '') + '">' + (h.undone ? '<span class="kind c-idle">取り消した</span> ' : '') + esc(h.label) + ': '
    + (h.lines.length === 1 ? lr(h.lines[0]) + btn(h) : btn(h) + '<ul>' + h.lines.map((l) => '<li>' + lr(l) + '</li>').join('') + '</ul>') + '</div>' + (h.canBack ? designBackConfirm(issue, v, h) : '');
  return (v.left ? '<div class="dsg-left" role="status" data-testid="design-left"><b>まだ送っていない言葉</b><span class="small">先に答えが送られていたので、次のページに残します</span><div class="w">' + lr(v.left) + '</div></div>' : '')
    + (v.history && v.history.length ? '<div class="dsg-hist" data-testid="design-history"><h4>ここまでの答え</h4>' + v.history.map(row).join('') + '</div>' : '');
}
// 戻すと、あとの答えと検証も取り消しになるので、何が起きるかを見せてから行う（D13）
function designBackConfirm(issue, v, h) {
  if (!designBacking || designBacking.issue !== issue || designBacking.run !== h.run) return '';
  const after = v.history.filter((x) => x.canBack && x.run > h.run).length;
  return '<div class="fy-confirm" role="status" data-testid="design-back-confirm"><span>' + esc(h.label) + 'への答え' + (after ? 'と、そのあとの答え ' + after + ' つ' : '') + 'を取り消し、そのときのページを、書いた中身の入った形でもう一度出します。'
    + (v.turn === 'ai' ? 'AI の作業は止まり、途中の結果は使いません。' : '') + '</span><span class="cbtns">'
    + '<button type="button" class="vbtn a-answer" data-act="design-back-do" data-issue="' + issue + '" data-run="' + h.run + '" data-op-key="' + opKey('design/back', issue) + '" data-testid="design-back-do">戻す</button>'
    + '<button type="button" class="ibtn" data-act="design-back-cancel">やめる</button></span></div>';
}
// 続けて止まったときの、もう 1 つの道（D19）
function designHostHtml(issue, v) {
  const key = opKey('design/host', issue);
  return v.canHost ? '<div class="fy-confirm" data-testid="design-host"><span>' + v.stalls + ' 回続けて止まりました。続きを、ホストの Claude に頼むこともできます。ここまでの答えを入れた指示書を作り、結果はこのページに戻ります。</span>'
    + '<span class="cbtns"><button type="button" class="ibtn" data-act="design-host-continue" data-issue="' + issue + '" data-op-key="' + key + '" data-testid="design-host-continue"' + (busyOps.has(key) ? ' disabled' : '') + '>ホストで続ける</button></span></div>' : '';
}
// ページが出ていないあいだの、ホストへの頼み（#6139）。ページがあるときは、枠の中に出る
function designAsksHtml(issue, v) {
  if (v.page || v.turn === 'done' || !(v.hosts || []).length) return '';
  const now = { waiting: '結果を待っています', done: '結果が戻りました。次のページに出ます', refused: '断られました。わけは次のページに出ます', withdrawn: '取り下げました' };
  return '<div class="dsg-asks" data-testid="design-hosts"><h4>ホストに頼むこと</h4>' + v.hosts.map((h) => '<div class="dsg-ask"><span>頼み ' + h.n + ': ' + lr(h.what) + ' <span class="small">' + now[h.state] + '</span></span>'
    + (h.state === 'waiting' ? '<button type="button" class="ibtn" data-act="hg-open" data-issue="' + issue + '" data-ask="' + h.n + '">手順を見る</button>' : '') + '</div>').join('') + '</div>';
}
// やめる・あとで（G12）。渡したあとは、代わりにどうすればよいかを出す（D1）
function designStopHtml(issue, v) {
  if (!v.canQuit) return v.locked ? '<div class="dsg-hint" data-testid="design-locked">' + esc(v.locked) + '。</div>' : '';
  return '<div class="dk-acts dsg-stop">' + designStopBtns(issue) + '</div>';
}
function designStopBtns(issue) {
  const key = opKey('design/quit', issue);
  const btn = (act, label, title) => '<button type="button" class="ibtn" data-act="' + act + '" data-issue="' + issue + '" data-op-key="' + key + '" data-testid="' + act + '"' + (busyOps.has(key) ? ' disabled' : '') + ' title="' + title + '">' + label + '</button>';
  return btn('design-quit', '設計をやめる', '設計の順番の並びに戻す。作りかけは残り、続きから頼める')
    + btn('design-later', 'あとで', '設計を止めて、並びからも外し、「いまはやらない」に移す。作りかけは残る');
}
// 設計中に GitHub で閉じられた EPIC（D28）。板に出なくなったものもあるので、daemon の記録から出す
function designClosedHtml(d) {
  const label = (x) => x.ask ? x.ask.label : '続きから頼む';
  const row = (x) => '<section class="dsg" data-testid="design-closed" data-issue="' + x.epic + '" aria-label="閉じられた設計 #' + x.epic + '"><div class="dsg-head"><span class="kind c-idle">止めた</span>'
    + ilink(x.epic) + '<span class="dk-title">' + esc(shortTitle(x.title)) + '</span></div>'
    + '<div class="dsg-note human" role="status">設計中に EPIC が GitHub で閉じられたので、AI を止めました。作りかけ（' + esc(x.label) + '）は残してあります。続けるなら、GitHub で開き直してから［' + label(x) + '］を押してください。' + (x.ask && x.ask.why ? esc(x.ask.why) + '。' : '') + '</div>'
    + '<div class="dk-acts">' + designAskBtn(x.epic, false, label(x), x.ask && x.ask.why)
    + '<button type="button" class="ibtn" data-act="design-seen" data-issue="' + x.epic + '" data-op-key="' + opKey('design/seen', x.epic) + '" data-testid="design-seen" title="この知らせをたたむ。作りかけは 30 日残る">分かった</button></div>' + designAskConfirm(x.epic) + '</section>';
  return (d.designClosed || []).filter((x) => !x.seen).map(row).join('');
}
// 知らせを見たあとも、開き直したときに続きを頼めるように、たたんで残す（D48）
function designClosedSeenHtml(d) {
  const row = (x) => '<div class="dk-row" data-issue="' + x.epic + '"><div class="dk-title">' + esc(shortTitle(x.title)) + '</div><div class="dk-meta">' + ilink(x.epic) + '<span class="kind c-idle">作りかけあり（' + esc(x.label) + '）</span>'
    + '<span class="acts-r">' + designAskBtn(x.epic, false, x.ask ? x.ask.label : '続きから頼む', x.ask && x.ask.why) + '</span></div>' + (x.ask && x.ask.why ? '<div class="dk-hint">' + esc(x.ask.why) + '</div>' : '') + designAskConfirm(x.epic) + '</div>';
  const seen = (d.designClosed || []).filter((x) => x.seen);
  return seen.length ? '<details class="fy-fold" data-fold="designClosed" data-testid="design-closed-seen"' + (deskFolds.designClosed ? ' open' : '') + '><summary>閉じられた設計 · ' + seen.length + '</summary><div class="dk-hint">続けるなら、GitHub で開き直してから、行のボタンで頼んでください。閉じてから 30 日で消えます</div>' + seen.map(row).join('') + '</details>' : '';
}
// 設計中の EPIC を 1 つずつ。人間の番 → AI の番 → 渡したもの。渡した次の日からは、場所を取らないようにたたむ（#6136）
function designCardsHtml(d) {
  const read = deskReadNote(d, deskOffline);
  if (read && read.blind) return '';
  const finding = String(findQuery() || '').trim();
  const list = (d.items || []).filter((it) => it.design && (!finding || matchesQuery(it, findQuery())));
  const rank = { human: 0, ai: 1, done: 2 };
  const old = (it) => it.design.turn === 'done' && it.design.doneOn !== deskToday();
  const card = (it) => {
    const v = it.design;
    const tone = { human: 'c-human', ai: 'c-ai', done: 'c-done' }[v.turn];
    return '<section class="dsg" id="design-' + it.issue + '" tabindex="-1" data-testid="design-card" data-issue="' + it.issue + '" data-turn="' + v.turn + '" aria-label="設計中の EPIC #' + it.issue + '">'
      + '<div class="dsg-head"><span class="kind ' + tone + '" data-testid="design-who">' + esc(v.who) + '</span>' + ilink(it.issue, it.url)
      + '<span class="dk-title">' + tipTitle('span', 'd:' + it.issue, { issue: it.issue, title: it.title, status: it.status, note: '' }, shortTitle(it.title)) + '</span></div>'
      + '<ol class="dsg-stages" aria-label="設計の段">' + v.stages.map((s) => '<li data-stage="' + s.key + '" data-state="' + s.state + '"' + (s.state === 'now' ? ' aria-current="step"' : '') + '>'
        + (s.state === 'done' ? '✓ ' : '') + esc(s.label) + '</li>').join('') + '</ol>'
      // ページが出ているあいだは、札とページで足りる（合意した絵と同じ）
      + (v.page ? '' : '<div class="dsg-note' + ({ human: ' human', done: ' done' }[v.turn] || '') + '" role="status" data-testid="design-note">' + lr(v.note) + '</div>')
      + (v.again ? '<div class="dk-acts">' + designAskBtn(it.issue, true, 'もう一度頼む') + '</div>' : '') + designHostHtml(it.issue, v)
      + (v.redo ? '<div class="dsg-note human" role="status" data-testid="design-redo">答えを取り消して、ページを出し直しました。前に送った中身が入っています。直して、もう一度送ってください。</div>' : '')
      + (v.page ? designFrameHtml(it.issue, v) : '') + designAsksHtml(it.issue, v) + designHistoryHtml(it.issue, v) + designStopHtml(it.issue, v) + '</section>';
  };
  list.sort((a, b) => rank[a.design.turn] - rank[b.design.turn] || a.issue - b.issue);
  const past = list.filter(old);
  // 2 つとも人間の番なら、どちらのページに答えているかを見失わないようにする（D33）
  const pages = list.filter((it) => it.design.page);
  const both = pages.length > 1 ? '<div class="dk-note" role="status" data-testid="design-both">相談のページが ' + pages.length + ' つあります。答えは、番号を確かめてから、それぞれのページで送ってください。'
    + pages.map((it) => '<button type="button" class="ibtn" data-act="design-open" data-issue="' + it.issue + '">#' + it.issue + ' のページへ</button>').join('') + '</div>' : '';
  return both + list.filter((it) => !old(it)).map(card).join('')
    + (past.length ? '<details class="fy-fold" data-fold="designHanded" data-testid="design-handed"' + (deskFolds.designHanded || finding ? ' open' : '') + '><summary>渡した設計 · ' + past.length + '</summary>' + past.map(card).join('') + '</details>' : '');
}
async function askDesign(issue, btn, seen) {
  let opened = false; // 案がもうできていれば、すぐページへ移る（D15）
  const body = seen ? { issue, seen } : { issue };
  // ほかで設計が進んでいるときは失敗ではない。行の中の知らせだけを出す
  const run = () => opPost(opUrl('design/ask', { issue }), body).catch((e) => {
    if (e && e.body && e.body.code === 'owner') return { owner: e.body.owner };
    throw e;
  });
  await runOp({ op: 'design/ask', issue, btn, run,
    ok: (j) => j.owner ? '' : j.ahead ? '#' + issue + (j.ready ? ' のストーリーの案は、もうできています。いまの相談のあとで開けます' : ' のストーリーの案までを頼みました。いまの相談のあとで開けます')
      : j.page ? '#' + issue + (j.opened ? ' の相談のページを出しました' : ' の設計の続きです。答える途中だったページを出しました') : '#' + issue + ' の設計を頼みました。' + (j.waiting ? 'AI の手が空くと、自動で始まります' : 'AI が始めます'),
    onOk: (j) => { opened = Boolean(j.page); designAsking = j.owner ? { issue, owner: j.owner } : null; },
    err: (m) => '#' + issue + ' の設計を頼めませんでした: ' + m });
  rerender();
  await refresh();
  if (opened) openDesign(issue);
}
function askDesignSeen(issue, btn) { return askDesign(issue, btn, designAsking && designAsking.issue === issue ? designAsking.owner : null); }
function cancelDesignAsk() { designAsking = null; rerender(); }
function askDesignBack(issue, run) { designBacking = issue ? { issue, run } : null; rerender(); }
const designOf = (issue) => (findItem(issue) || {}).design || {};
async function backDesign(issue, run, btn) {
  // 書いている途中の言葉を、先に残す（D20）
  const v = designOf(issue);
  if (v.page) await flushDesign(issue, v.run);
  await runOp({ op: 'design/back', issue, btn, body: { issue, run, count: v.answered },
    ok: () => '#' + issue + ' の設計を戻しました。そのときのページを、もう一度出しています',
    err: (m) => '#' + issue + ' の設計を戻せませんでした: ' + m });
  designBacking = null;
  rerender();
  await refresh();
}
async function quitDesign(issue, later, btn) {
  const v = designOf(issue);
  if (v.page) await flushDesign(issue, v.run);
  await runOp({ op: 'design/quit', issue, btn, body: { issue, later },
    ok: (j) => '#' + issue + (!later ? ' の設計をやめて、並びに戻しました。作りかけは残っていて、続きから頼めます'
      : j.aside ? ' の設計を止めて、「いまはやらない」に移しました。作りかけは残っています' : ' の設計を止めました。ほかにすることがあるので、作業机には残っています'),
    err: (m) => '#' + issue + ' の設計をやめられませんでした: ' + m });
  await refresh();
}
async function seenDesign(issue, btn) {
  await runOp({ op: 'design/seen', issue, btn, body: { issue }, ok: () => '#' + issue + ' の知らせをたたみました。作りかけは「閉じられた設計」に残っています', err: (m) => '#' + issue + ' の知らせを消せませんでした: ' + m });
  await refresh();
}
async function continueDesignOnHost(issue, btn) {
  await runOp({ op: 'design/host', issue, btn, body: { issue }, ok: () => '#' + issue + ' の続きの指示書を作りました。「ホストに頼むこと」の［手順を見る］から、ホストの Claude に貼ってください',
    err: (m) => '#' + issue + ' の続きをホストに頼めませんでした: ' + m });
  await refresh();
}
function openDesign(issue) {
  const el = document.getElementById('design-' + issue);
  if (el) { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); }
}

// ---- 相談のページの枠とのやりとり（#6128） ----
// 鍵はどれも「<EPIC>:<回>」。前の回に書いた言葉を、次の回のページに混ぜない
const dsgPending = {}; // まだ保存していない書きかけの変更（保存に失敗したものも持ち続ける）
const dsgRev = {};     // 枠に出ている書きかけの番号
const dsgTimers = {};
const dsgChain = {};   // 保存の順番
const dsgKeys = {};    // 送る 1 回の印。返事を受け取れずに押し直しても、2 度届かない
const dsgHosts = {};   // 枠に出ている、ホストへの頼みの様子
const dsgSending = new Set();
const dsgId = (issue, run) => issue + ':' + run;
const designFrames = () => Array.from(document.querySelectorAll('iframe[data-design-frame]'));
function tellDesign(issue, run, m) {
  const f = designFrames().find((x) => Number(x.dataset.designFrame) === issue && Number(x.dataset.run) === run);
  if (f && f.contentWindow) f.contentWindow.postMessage(m, '*');
}
// daemon にあるいまの書きかけを、枠にそろえる。ほかの画面で書いたものがあれば出す
function showDesignForm(issue, run, form) {
  dsgRev[dsgId(issue, run)] = form.rev;
  tellDesign(issue, run, { type: 'monitor:form', form });
}
// ホストの結果が戻ったら、枠を作り直さずに中だけを替える（書いている途中を壊さない）
function showDesignHosts(issue, run, v) {
  const hosts = ((v && v.hosts) || []).map((h) => ({ n: h.n, state: h.state, what: h.what, why: h.why, check: h.check, text: h.text }));
  const key = JSON.stringify(hosts);
  const id = dsgId(issue, run);
  if ((dsgHosts[id] || '[]') === key) return;
  dsgHosts[id] = key;
  tellDesign(issue, run, { type: 'monitor:hosts', hosts });
}
function flushDesign(issue, run) {
  const id = dsgId(issue, run);
  clearTimeout(dsgTimers[id]);
  dsgChain[issue] = (dsgChain[issue] || Promise.resolve()).then(() => saveDesign(issue, run)).catch(() => ({ ok: false, message: '書きかけを保存できません。' }));
  return dsgChain[issue];
}
async function saveDesign(issue, run) {
  const id = dsgId(issue, run);
  const patch = dsgPending[id];
  if (!patch) return { ok: true };
  delete dsgPending[id];
  let r = { ok: false, message: '書きかけを保存できません。' };
  await runOp({ op: 'design/draft', issue, body: { issue, run, patch }, ok: () => '', err: () => null,
    onOk: (j) => {
      r = { ok: true, late: Boolean(j.late), message: j.message };
      if (j.late) return;
      const gap = j.form && j.form.rev > (dsgRev[id] || 0) + 1;
      // 続きを書いている途中なら、番号を進めずにおき、次の保存のあとに出す
      if (gap) { if (!dsgPending[id]) showDesignForm(issue, run, j.form); } else if (j.form) dsgRev[id] = j.form.rev;
    },
    onErr: (e) => {
      r = { ok: false, message: e && e.status ? e.message : 'autopilot とつながりません。書いたものはこの画面に残っています。' };
      // 新しいページになったもの（409）は、送り直しても入らない
      if (!(e && e.status === 409)) dsgPending[id] = dsgPending[id] ? mergeDesignPatch(patch, dsgPending[id]) : patch;
    } });
  tellDesign(issue, run, { type: 'monitor:saved', ok: r.ok && !r.late, message: r.message });
  return r;
}
async function sendDesign(issue, run, seen, hosts) {
  const id = dsgId(issue, run);
  if (dsgSending.has(id)) return;
  dsgSending.add(id);
  const reply = (m) => tellDesign(issue, run, Object.assign({ type: 'monitor:sent' }, m));
  try {
    const saved = await flushDesign(issue, run);
    if (!saved.ok || saved.late) { reply({ ok: false, over: Boolean(saved.late), message: '送りませんでした。' + saved.message }); return; }
    if (!dsgKeys[id]) dsgKeys[id] = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    await runOp({ op: 'design/answer', issue, body: Object.assign({ issue, run, seen, key: dsgKeys[id] }, hosts && hosts.length ? { hosts } : {}),
      ok: () => '#' + issue + ' の答えが届きました。AI が続きを始めます', err: () => null,
      onOk: () => reply({ ok: true }),
      onErr: (e) => {
        const b = (e && e.body) || {};
        if (b.form) dsgRev[id] = b.form.rev;
        reply({ ok: false, over: b.code === 'sent' || b.code === 'moved', message: e && e.status ? e.message : 'autopilot とつながりません。送れたか分かりません。もう一度押しても、二重には届きません。', form: b.form || undefined });
      } });
  } finally { dsgSending.delete(id); }
  refresh();
}
// 枠からの知らせ。自分の枠の、決めた形のものだけを聞く
function designMessage(ev) {
  const f = designFrames().find((x) => x.contentWindow === ev.source);
  const m = f ? cleanDesignMessage(ev.data) : null;
  if (!m) return;
  const issue = Number(f.dataset.designFrame);
  const run = Number(f.dataset.run);
  const id = dsgId(issue, run);
  if (m.type === 'design:height') f.style.height = m.height + 'px';
  else if (m.type === 'design:narrow') closeDesignWide();
  else if (m.type === 'design:host') openHostAsk(issue, m.n, f);
  else if (m.type === 'design:ready') {
    dsgRev[id] = m.rev;
    const v = designOf(issue);
    delete dsgHosts[id]; // 枠を読みこむあいだに戻った結果も渡す
    if (v.run === run) showDesignHosts(issue, run, v);
    // 前に保存できなかった書きかけを、画面に戻す
    if (dsgPending[id]) { tellDesign(issue, run, { type: 'monitor:pending', patch: dsgPending[id] }); flushDesign(issue, run); }
  } else if (m.type === 'design:draft') {
    dsgPending[id] = dsgPending[id] ? mergeDesignPatch(dsgPending[id], m.patch) : m.patch;
    clearTimeout(dsgTimers[id]);
    dsgTimers[id] = setTimeout(() => flushDesign(issue, run), 500);
  } else sendDesign(issue, run, m.seen, m.hosts);
}
// 板を読み直したら、もう片方の画面で書いたものを出す。まだ送っていない書きかけがあるあいだは、上書きしない
function syncDesignPages(d) {
  for (const f of designFrames()) {
    const issue = Number(f.dataset.designFrame);
    const run = Number(f.dataset.run);
    const id = dsgId(issue, run);
    const v = ((d.items || []).find((x) => x && x.issue === issue) || {}).design;
    if (v && v.run === run && v.page) showDesignHosts(issue, run, v);
    if (!v || v.run !== run || !v.form || dsgPending[id] || dsgSending.has(id) || dsgRev[id] === undefined) continue;
    if (v.form.rev > dsgRev[id]) showDesignForm(issue, run, v.form);
  }
}
function flushAllDesigns() { for (const id of Object.keys(dsgPending)) { const [issue, run] = id.split(':').map(Number); flushDesign(issue, run); } }
// 見本は、作業机の幅では狭い。枠を作り直さずに、画面いっぱいに広げる
function toggleDesignWide(btn) {
  const box = btn.closest('.dsg-frame');
  const on = box.classList.toggle('wide');
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '元の大きさに戻す' : '見本を広げて見る';
  btn.focus();
}
function closeDesignWide() { const b = document.querySelector('.dsg-frame.wide [data-act="design-wide"]'); if (b) toggleDesignWide(b); }
`;

/** ページのイベントの断片（起動の所に差しこむ） */
const DESIGN_EVENTS = String.raw`
window.addEventListener('message', designMessage);
window.addEventListener('pagehide', flushAllDesigns);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushAllDesigns(); });
`;

module.exports = { DESIGN_CSS, DESIGN_SCRIPT, DESIGN_EVENTS };
