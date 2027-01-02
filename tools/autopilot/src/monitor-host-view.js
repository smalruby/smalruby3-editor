'use strict';
/**
 * monitor-host-view.js — 「🖥 ホストですること」の手順の案内の見た目（#6032・EPIC #5985 の M9）。
 *
 * monitor.js の HTML に差しこむ CSS・窓の枠・ページのスクリプトの断片（文字列）。どの手順が済んだか・何をコピーするかは
 * monitor-host.js の純粋関数（`hostGuide`）が決める。外の人の文は出さない（だれが・どこに書いたかだけ）。
 * Issue のコメントは人間が GitHub で送る。ここからは送らない（Bot の名義のコメントは、人間の頼みとして読まれない）。
 */

const HOST_CSS = `
  /* ---- ホストですること: 手順の案内（#6032・docs/autopilot/design-system.md） ---- */
  #hostmodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 55; }
  #hostmodal.open { display: flex; }
  #hostmodal .mbox { width: min(94vw, 660px); max-height: 96vh; }
  #hostbody { padding: 12px 18px 14px; overflow: auto; font-size: var(--ap-font-sm); line-height: 1.55; }
  #hostbody h3 { margin: 4px 0 2px; font-size: var(--ap-font-lg); line-height: 1.4; }
  #hostbody p { margin: 0; overflow-wrap: anywhere; }
  #hostbody .hg-notice { margin-top: 8px; padding: 6px 10px; color: var(--ap-notice); background: var(--ap-notice-wash); border-radius: var(--ap-radius-md); }
  #hostbody .hg-step { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 0 12px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--ap-line-soft); }
  #hostbody .hg-n { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; color: var(--ap-act-hand); background: var(--ap-act-hand-wash); }
  #hostbody .hg-step[data-done="1"] .hg-n { color: var(--ap-on-solid); background: var(--ap-done); }
  #hostbody .hg-step h4 { margin: 0; font-size: var(--ap-font-md); line-height: 28px; }
  #hostbody .hg-step h4 small { color: var(--ap-done); font-weight: 600; margin-left: 6px; }
  #hostbody .hg-acts { display: flex; flex-wrap: wrap; gap: 6px 8px; margin: 6px 0 0; }
  #hostbody .hg-acts .vbtn, #hostbody .hg-acts .ibtn, #hostbody .hg-acts .go { min-height: 32px; padding: 4px 12px; font-size: var(--ap-font-sm); white-space: normal; }
  #hostbody button:disabled { opacity: .5; cursor: not-allowed; }
  #hostbody textarea { display: block; width: 100%; min-height: 56px; margin-top: 6px; border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); background: var(--ap-surface-2);
    color: var(--ap-ink); padding: 6px 10px; font: inherit; font-size: var(--ap-font-md); resize: vertical; box-sizing: border-box; }
  #hostbody .hg-line { margin: 6px 0 0; padding: 6px 10px; white-space: pre-wrap; overflow-wrap: anywhere; font: var(--ap-font-sm)/1.5 var(--ap-font-mono, ui-monospace, monospace);
    background: var(--ap-surface-2); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); }
  #hostbody .hg-doc { max-height: 40vh; overflow: auto; }
  #hostbody .hg-sent { margin-top: 4px; padding-left: 10px; border-left: 3px solid var(--ap-line); color: var(--ap-ink-2); white-space: pre-wrap;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; }
  #hostbody .hg-end { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--ap-line-soft); }
  #hostbody a { color: var(--ap-link); }
  @media (max-width: 899px) {
    #hostbody { padding: 12px 14px; }
    #hostbody .hg-acts .vbtn, #hostbody .hg-acts .ibtn, #hostbody .hg-acts .go { min-height: 40px; }
  }
`;

const HOST_MODAL_HTML = `<div id="hostmodal" data-testid="host-guide"><div class="mbox" role="dialog" aria-modal="true" aria-label="ホストですることの手順">
  <div id="hostbody"></div>
</div></div>`;

const HOST_SCRIPT = String.raw`
const HOST_GUIDE_KEY = 'autopilot:hostGuide';
let hgOpen = null;         // 手順の案内を開いている Issue
let hgAsk = null;          // 相談のページからの頼みの番号（#6139）。ふつうの案内では null
let hgDoc = false;         // 指示書の全部を出している
let hgDrop = false;        // 取り下げの確かめを出している
let hgHtml = '';           // 前に描いた案内（書いている文を除く）。変わらなければ描き直さない
let hgRewrite = false;     // 送ったあとに、もう一度書いている
let hgComposing = false;   // 日本語を変換している途中
let hgFailed = false;      // 直前の見直しで GitHub を読めなかった
let hgCheckedAt = 0;
let hgBack = null;         // 閉じたときに戻す行のボタン
function hostStore() { try { return JSON.parse(localStorage.getItem(HOST_GUIDE_KEY) || '{}') || {}; } catch (e) { return {}; } }
function hostSave(issue, h, patch) {
  const all = hostStore();
  all[issue] = Object.assign({}, hostLocal(all, issue, h), patch);
  // 済んだものがたまらないように、止まった時刻の新しい 20 件だけを残す
  const keep = Object.keys(all).sort((a, b) => (a === String(issue) ? -1 : b === String(issue) ? 1 : (all[b].at || 0) - (all[a].at || 0))).slice(0, 20);
  try { localStorage.setItem(HOST_GUIDE_KEY, JSON.stringify(Object.fromEntries(keep.map((k) => [k, all[k]])))); } catch (e) { /* storage 不可でも動く */ }
}
const hostEntry = (issue) => { const q = assistEntry(issue); return q && q.assist && q.assist.kind === 'host' ? q : null; };
const hostOf = (issue) => { const it = findItem(issue); return it ? hostRowOf(it, hostEntry(issue)) || planHost(it) : null; };
// 人間の作業のうち、ホストの Claude がするもの（#6182）。きょうまでに来ている分を、1 回でまとめて頼む
function planHost(it) {
  const h = planHostOf(it, deskToday());
  if (!h) return null;
  const all = planBatch([lastDeskAll.next].concat(lastDeskAll.after).filter(Boolean), it.issue);
  return Object.assign(h, { batch: h.batch.concat(all.filter((b) => b.issue !== it.issue)) });
}
const hostIssueUrl = (issue) => { const it = findItem(issue); const u = it && it.url ? safeHref(it.url) : '#'; return u === '#' ? repoUrl + '/issues/' + issue : u; };
// 原文のある所（番号と URL）。番号が無いものは、その Issue
function hostPlaces(issue, h) {
  const out = [];
  for (const f of h.findings || []) {
    const n = f.number || issue;
    const label = (f.pr ? 'PR #' : '#') + n;
    if (!out.some((x) => x.n === n)) out.push({ n, label, url: n === issue ? hostIssueUrl(issue) : repoUrl + (f.pr ? '/pull/' : '/issues/') + n });
  }
  return out.length ? out : [{ n: issue, label: '#' + issue, url: hostIssueUrl(issue) }];
}
const hostExample = (issue, h) => {
  const pr = (h.findings || []).find((f) => f.pr);
  return pr ? 'PR #' + pr.number + ' と同じ部品を、出てから 3 日以上たった版に上げる PR を作ってください。' : '#' + issue + ' の目的に合う直し方を、外の人の文を使わずに、自分で調べて PR にしてください。';
};
function hostReadHtml(issue, h, entry) {
  if (h.kind === 'outside') {
    const who = (h.findings || []).map((f) => '<li>書いたのは <code>' + esc(f.login || '（分からない人）') + '</code>。' + lr((f.pr ? 'PR #' : '#') + (f.number || issue)) + ' の' + esc(f.what) + '</li>');
    return (who.length ? '<ul style="margin:0;padding-left:1.2em">' + who.join('') + '</ul>' : '<p>だれが・どこに書いたかは、' + lr('#' + issue) + ' の Bot のコメントにあります。</p>')
      + '<div class="hg-acts">' + hostPlaces(issue, h).map((p, i) => '<button type="button" class="vbtn a-hand" data-act="hg-read" data-i="' + i + '" data-issue="' + issue + '">' + esc(p.label) + ' を GitHub で開く</button>').join('') + '</div>';
  }
  if (h.kind === 'plan') {
    return '<ul style="margin:0;padding-left:1.2em" data-testid="host-plan-list">' + h.batch.map((b) => '<li>' + ilink(b.issue, hostIssueUrl(b.issue)) + ' ' + esc(planDateWords(b.at, deskToday())) + 'の分: ' + lr(b.what) + '</li>').join('') + '</ul>'
      + '<div class="hg-acts"><button type="button" class="vbtn a-hand" data-act="hg-read" data-issue="' + issue + '">#' + issue + ' を GitHub で開く</button></div>';
  }
  const open = '<div class="hg-acts"><button type="button" class="vbtn a-hand" data-act="hg-read" data-issue="' + issue + '">'
    + (h.kind === 'push' ? '差分を GitHub で見る' : '頼みのコメントを GitHub で開く') + '</button></div>';
  if (entry) { const p = assistParts(entry, true); return '<p>' + esc(entry.assist.what || '') + '</p>' + p.ahead + p.detail + open; }
  return '<p>' + (h.kind === 'push' ? '変えたい中身は、Issue の Bot のコメントにあります。' : '頼む中身は、Issue の Bot のコメントにあります。') + '</p>' + open;
}
function hostWriteHtml(issue, h, local) {
  const sent = h.comment ? '<p>送ったコメント（<a href="' + esc(safeHref(h.comment.url)) + '" target="_blank" rel="noopener">GitHub で見る</a>）</p><div class="hg-sent">' + esc(h.comment.text) + '</div>' : '';
  if (sent && !hgRewrite) return sent + '<div class="hg-acts"><button type="button" class="ibtn" data-act="hg-rewrite" data-issue="' + issue + '">足して書く</button></div>';
  const text = local.text || '';
  return sent + '<p id="hg-note">原文は写さないでください。AI は、ここに書いたことだけを頼りに進めます。</p>'
    + '<textarea id="hostnote" data-testid="host-note" aria-labelledby="hg-write-h" aria-describedby="hg-note" placeholder="' + esc('例: ' + hostExample(issue, h)) + '">' + esc(text) + '</textarea>'
    + '<div class="hg-acts"><button type="button" class="ibtn" data-act="hg-example" data-issue="' + issue + '"' + (text.trim() ? ' disabled' : '') + '>例を入れる</button>'
    + '<button type="button" class="vbtn a-hand" id="hostcomment" data-act="hg-comment" data-issue="' + issue + '"' + (text.trim() ? '' : ' disabled') + '>コピーして、#' + issue + ' のコメント欄を開く</button>'
    + '<button type="button" class="ibtn" data-act="hg-check" data-issue="' + issue + '">送ったか確かめる</button></div>'
    + '<p class="small">コメント欄に貼って、送ります。送ったことは、モニターが自分で気づきます。</p>';
}
// 相談のページからの頼み（#6139）。見て送ったあと・設計が終わったあとは、もう無い
const hostAsk = (issue, n) => ((((findItem(issue) || {}).design) || {}).hosts || []).find((h) => h.n === n) || null;
const hostAskKey = (issue, n) => issue + ':' + n;
function hostAskHtml(issue, n, head, close) {
  const a = hostAsk(issue, n);
  const shut = '<div class="hg-end hg-acts">' + close('閉じる') + '</div>';
  if (!a) return head('もうホストですることはありません', '<p>結果を見て送ったか、この設計が先に進みました。</p>' + shut);
  const what = '<p>' + lr(a.what) + '</p><p><b>なぜ:</b> ' + lr(a.why) + '</p><p><b>どう確かめるか:</b> ' + lr(a.check) + '</p>';
  if (a.state === 'withdrawn') return head('この頼みは取り下げました', what + shut);
  if (a.state !== 'waiting') return head(a.state === 'refused' ? 'ホストで断られました' : 'ホストの結果が戻りました', what + '<div class="hg-line">' + esc(a.text || '（中身は書かれていません）') + '</div>'
    + '<p>ホストの Claude の報告と同じかを確かめて、相談のページから送ってください。見て送るまで、先へは進みません。</p>' + shut);
  const host = Object.assign({ kind: 'design' }, a, { state: 'stopped' });
  const g = hostGuide({ issue, host }, hostLocal(hostStore(), hostAskKey(issue, n), host));
  const label = { read: '頼みの中身を見る', paste: 'ホストの Claude に貼る' };
  const body = {
    read: () => what + '<div class="hg-acts"><button type="button" class="vbtn a-hand" data-act="hg-read" data-issue="' + issue + '" aria-expanded="' + hgDoc + '"' + (a.ready ? '' : ' disabled') + '>' + (hgDoc ? '指示書をたたむ' : '指示書を全部見る') + '</button></div>'
      + (hgDoc ? '<div class="hg-line hg-doc" tabindex="0" role="region" aria-label="指示書" data-testid="host-doc">' + esc(a.doc || '') + '</div>' : ''),
    paste: () => '<p>' + (a.ready ? '指示書の場所と、中身が変わっていないかを確かめる値の入った文です。' : 'いま指示書を用意しています。少し待ってください。') + '</p>' + (a.ready ? '<div class="hg-line">' + esc(g.paste) + '</div>' : '')
      + '<div class="hg-acts"><button type="button" class="vbtn a-hand" data-act="hg-paste" data-issue="' + issue + '"' + (g.canPaste ? '' : ' disabled') + '>' + (g.steps[1].done ? 'もう一度コピーする' : 'コピーする') + '</button></div>'
      + '<p class="small">ここで押しても、ホストの作業を認めたことにはなりません。認めるのは、ホストの Claude が、すること・コマンドを見せたときです。</p>',
  };
  const steps = g.steps.map((s, i) => hostStepHtml(s, i, label[s.key], body[s.key]())).join('');
  const drop = hgDrop ? '<div class="fy-confirm" role="status" data-testid="host-drop-confirm"><span>取り下げると指示書が消え、あとから届いた結果は使いません。ホストでもう始めていたら、そちらにも伝えてください。</span><span class="cbtns">'
      + '<button type="button" class="vbtn a-hand" data-act="hg-drop-do" data-issue="' + issue + '">取り下げる</button><button type="button" class="ibtn" data-act="hg-drop-cancel" data-issue="' + issue + '">やめる</button></span></div>'
    : '<div class="hg-acts"><button type="button" class="ibtn" data-act="hg-drop" data-issue="' + issue + '" data-testid="host-drop">この頼みを取り下げる</button>' + close('あとで続ける') + '</div>';
  return head(g.title, '<p>' + esc(g.lead) + '<b>' + esc(g.strong) + '</b></p>') + steps + '<div class="hg-end"><p><b>このあと:</b> ' + esc(g.after) + '</p>' + drop + '</div>';
}
const hostStepHtml = (s, i, label, body) => '<div class="hg-step" data-step="' + s.key + '" data-done="' + (s.done ? 1 : 0) + '"><span class="hg-n" aria-hidden="true">' + (s.done ? '✓' : i + 1) + '</span><div><h4'
  + (s.key === 'write' ? ' id="hg-write-h"' : '') + '>' + label + (s.done ? '<small>済み</small>' : '') + '</h4>' + body + '</div></div>';
// 案内の中身。だれの番かが変わっても、開いている案内は閉じず、いまの様子を伝える（D16）
function hostGuideHtml(issue) {
  const it = findItem(issue) || { title: '' };
  const entry = hostEntry(issue);
  const h = hostOf(issue);
  const head = (title, body) => '<span class="kind a-hand">🖥 ホストですること</span><h3 id="hosttitle" tabindex="-1">' + esc(title) + '</h3>'
    + '<p>' + ilink(issue, hostIssueUrl(issue)) + '　' + esc(shortTitle(it.title || '')) + '</p>' + body;
  const failed = hgFailed ? '<div class="hg-notice" role="status">いま GitHub を読み直せません。前に読めた中身で出しています。手順は、このまま進められます。</div>' : '';
  const close = (t) => '<button type="button" class="ibtn" data-act="hg-close" data-testid="host-guide-close">' + t + '</button>';
  if (hgAsk != null) return hostAskHtml(issue, hgAsk, head, close);
  const p = entry ? assistParts(entry, true) : null;
  // 頼みの「済んだ」「AI のおすすめで進めて」「引き継ぎの文の全部」は、どの様子でも使える
  const more = p ? p.act + '<div class="hg-acts">' + p.btn + close('あとで続ける') + '</div>' : '<div class="hg-acts">' + close('あとで続ける') + '</div>';
  if (!h) return head('もうホストですることはありません', failed + '<p>済んだか、ほかの番に変わりました。</p><div class="hg-end hg-acts">' + close('閉じる') + '</div>');
  if (h.state === 'working') return head('ホストで進めています', failed + '<p>ホストの AI が引き取りました。人間の番から外れています。動きが長いあいだ無ければ、もう一度ここに出ます。</p><div class="hg-end">' + more + '</div>');
  if (h.state === 'review') {
    const url = h.pr ? repoUrl + '/pull/' + h.pr : hostIssueUrl(issue);
    return head('ホストの AI の作業が、確かめ待ちになりました', failed + '<div class="hg-end hg-acts"><a class="vbtn a-check" href="' + esc(safeHref(url)) + '" target="_blank" rel="noopener">' + (h.pr ? 'PR #' + h.pr + ' を見る' : 'Issue を開く') + '</a>' + close('閉じる') + '</div>');
  }
  const local = hostLocal(hostStore(), issue, h);
  const g = hostGuide({ issue, host: h }, local);
  const label = { read: h.kind === 'outside' ? '原文を読む' : '頼みの中身を見る', decide: '続けるかを決める', write: 'してほしいことを、自分の言葉で書く', paste: 'ホストの Claude に貼る' };
  const body = {
    read: () => hostReadHtml(issue, h, entry),
    decide: () => '<p>あやしい・要らないと思ったら、ここで終わりです。</p><div class="hg-acts"><button type="button" class="ibtn" data-act="hg-stop" data-issue="' + issue + '">続けない（Issue を閉じに行く）</button></div>',
    write: () => hostWriteHtml(issue, h, local),
    paste: () => '<p>' + (h.kind === 'plan' ? (h.batch.length > 1 ? 'きょうまでに来ているホストの作業 ' + h.batch.length + ' 件を、1 回で頼めます。' : 'この 1 行だけです。') : '頼む中身はもう Issue にあるので、この 1 行だけです。') + '</p><div class="hg-line">' + esc(g.paste) + '</div><div class="hg-acts"><button type="button" class="vbtn a-hand" data-act="hg-paste" data-issue="' + issue + '"'
      + (g.canPaste ? '' : ' disabled title="先に、してほしいことをコメントで送ってください"') + '>' + (g.steps[g.steps.length - 1].done ? 'もう一度コピーする' : 'コピーする') + '</button></div>',
  };
  const steps = g.steps.map((s, i) => hostStepHtml(s, i, label[s.key], body[s.key]())).join('');
  return head(g.title, '<p>' + esc(g.lead) + '<b>' + esc(g.strong) + '</b></p>' + (g.notice ? '<div class="hg-notice" role="status" data-testid="host-notice">' + esc(g.notice) + '</div>' : '') + failed)
    + steps + '<div class="hg-end"><p><b>このあと:</b> ' + esc(g.after) + '</p>' + more + '</div>';
}
function renderHostGuide() {
  if (hgOpen == null || hgComposing) return;
  const html = hostGuideHtml(hgOpen);
  // 1 文字ごとに欄を作り直すと、元に戻す操作（Ctrl+Z）が効かなくなる
  const key = html.replace(/(<textarea[^>]*>)[^<]*/, '$1');
  if (key === hgHtml) return;
  const el = document.getElementById('hostbody');
  const a = document.activeElement;
  // 書いている途中の読み直しで、カーソルの場所・押していたボタンを失わない
  const note = a && a.id === 'hostnote' ? [a.selectionStart, a.selectionEnd] : null;
  const act = !note && a && el.contains(a) && a.dataset ? a.dataset.act : null;
  const inside = Boolean(a && a.id !== 'hostbody' && el.contains(a));
  const top = el.scrollTop;
  el.innerHTML = html;
  hgHtml = key;
  el.scrollTop = top;
  if (!inside) return;
  const next = note ? document.getElementById('hostnote') : act ? el.querySelector('[data-act="' + act + '"]:not(:disabled)') : null;
  (next || document.getElementById('hosttitle')).focus();
  if (note && next) next.setSelectionRange(note[0], note[1]);
}
function closeHostGuide() {
  if (hgOpen == null) return;
  document.getElementById('hostmodal').classList.remove('open');
  const back = document.querySelector('[data-act="hg-open"][data-issue="' + hgOpen + '"]' + (hgAsk == null ? '' : '[data-ask="' + hgAsk + '"]')) || hgBack;
  hgAsk = null; hgDoc = false; hgDrop = false;
  hgOpen = null; hgHtml = ''; hgRewrite = false;
  if (back && back.focus) back.focus();
}
// その 1 件だけ GitHub を見直す（D1）。say は、人間が「送ったか確かめる」を押したとき
async function checkHost(issue, btn, say) {
  // 予定の案内（#6182）には、コメントを探す手順が無い。GitHub を読まない
  if ((hostOf(issue) || {}).kind === 'plan') return;
  hgCheckedAt = Date.now();
  await runOp({ op: 'host-turn/check', issue, btn, key: opKey('host-turn/check', issue), query: { issue }, body: {},
    ok: (j) => (!say ? '' : j.host && j.host.comment ? 'コメントを見つけました' : 'まだ、コメントは見つかりません'),
    err: (m) => (say ? 'GitHub を見直せませんでした: ' + m : ''),
    onOk: (j) => { hgFailed = false; const it = findItem(issue); if (it && j && 'host' in j) it.host = j.host; if (it && j && j.closed) it.status = 'Close'; },
    onErr: () => { hgFailed = true; } });
  renderHostGuide();
  refresh();
}
// 手順の案内を開いているあいだに、GitHub の画面から戻ってきたら見直す（送ったコメントに自分で気づく）
function hostReturn() {
  if (hgOpen != null && hgAsk == null && document.visibilityState === 'visible' && Date.now() - hgCheckedAt > 3000) checkHost(hgOpen);
}
function hostInput(text) {
  const h = hgOpen == null ? null : hostOf(hgOpen);
  if (!h) return;
  hostSave(hgOpen, h, { text });
  renderHostGuide();
}
// 相談のページの［手順を見る］（枠からの知らせ・カードのボタン）。案内を開くだけで、何も始めない
function openHostAsk(issue, n, from) {
  hgOpen = issue; hgAsk = n; hgHtml = ''; hgDoc = false; hgDrop = false; hgFailed = false; hgBack = from;
  renderHostGuide();
  document.getElementById('hostmodal').classList.add('open');
  document.getElementById('hosttitle').focus();
}
async function hostAskAction(act, issue, t) {
  const a = hostAsk(issue, hgAsk);
  if (!a || a.state !== 'waiting') { renderHostGuide(); return; }
  const host = Object.assign({ kind: 'design' }, a, { state: 'stopped' });
  const key = hostAskKey(issue, a.n);
  if (act === 'hg-read') { hgDoc = !hgDoc; hostSave(key, host, { read: 0 }); }
  else if (act === 'hg-drop' || act === 'hg-drop-cancel') hgDrop = act === 'hg-drop';
  else if (act === 'hg-drop-do') {
    await runOp({ op: 'design/withdraw', issue, btn: t, body: { issue, n: a.n }, ok: () => '#' + issue + ' の頼み ' + a.n + ' を取り下げました', err: (m) => '取り下げられませんでした: ' + m });
    hgDrop = false;
    await refresh();
  } else if (act === 'hg-paste') {
    const g = hostGuide({ issue, host }, {});
    if (!g.canPaste) return;
    if (await copyText(g.paste)) toast('コピーしました。ホストの Claude に貼ってください');
    hostSave(key, host, { paste: g.pasteKey });
  }
  renderHostGuide();
}
async function hostAction(act, issue, t) {
  if (act === 'hg-close') { closeHostGuide(); return; }
  if (act === 'hg-open' && t && t.dataset && t.dataset.ask) { openHostAsk(issue, Number(t.dataset.ask), t); return; }
  if (act !== 'hg-open' && hgAsk != null) { await hostAskAction(act, issue, t); return; }
  if (act === 'hg-open') {
    hgAsk = null; hgOpen = issue; hgHtml = ''; hgRewrite = false; hgFailed = false; hgBack = t;
    renderHostGuide();
    document.getElementById('hostmodal').classList.add('open');
    document.getElementById('hosttitle').focus();
    await checkHost(issue);
    return;
  }
  if (act === 'hg-check') { await checkHost(issue, t, true); return; }
  if (act === 'hg-rewrite') { hgRewrite = true; renderHostGuide(); document.getElementById('hostnote').focus(); return; }
  const h = hostOf(issue);
  if (!h) { renderHostGuide(); return; }
  const openTab = (u) => { if (u && safeHref(u) !== '#') window.open(safeHref(u), '_blank', 'noopener'); };
  if (act === 'hg-read') {
    openTab(h.kind === 'outside' ? hostPlaces(issue, h)[Number(t.dataset.i) || 0].url : h.readUrl || hostIssueUrl(issue));
    hostSave(issue, h, { read: h.outsideAt || 0 });
  } else if (act === 'hg-stop') openTab(hostIssueUrl(issue));
  else if (act === 'hg-example') {
    hostSave(issue, h, { text: hostExample(issue, h) });
    renderHostGuide();
    document.getElementById('hostnote').focus();
  } else if (act === 'hg-comment') {
    const text = hostLocal(hostStore(), issue, h).text || '';
    if (await copyText(text)) toast('コピーしました。コメント欄に貼って、送ってください');
    openTab(hostIssueUrl(issue) + '#new_comment_field');
  } else if (act === 'hg-paste') {
    const g = hostGuide({ issue, host: h }, {});
    if (!g.canPaste) return;
    if (await copyText(g.paste)) toast('コピーしました。ホストの Claude に貼ってください');
    hostSave(issue, h, { paste: g.pasteKey });
  }
  renderHostGuide();
}
`;

/** ページのイベントの断片（起動の所に差しこむ） */
const HOST_EVENTS = String.raw`
document.addEventListener('visibilitychange', hostReturn);
window.addEventListener('focus', hostReturn);
document.getElementById('hostmodal').addEventListener('input', (ev) => { if (ev.target.id === 'hostnote') hostInput(ev.target.value); });
document.getElementById('hostmodal').addEventListener('compositionstart', () => { hgComposing = true; });
document.getElementById('hostmodal').addEventListener('compositionend', () => { hgComposing = false; renderHostGuide(); });
document.getElementById('hostmodal').addEventListener('click', (ev) => { if (ev.target.id === 'hostmodal') closeHostGuide(); });
`;

module.exports = { HOST_CSS, HOST_MODAL_HTML, HOST_SCRIPT, HOST_EVENTS };
