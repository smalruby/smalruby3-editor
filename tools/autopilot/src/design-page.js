'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-page.js — モニターの枠の中で開く相談のページ（#6128・EPIC #6012 の G5・e3）の HTML を作る純粋関数。
 *
 * 枠の守りは frame-page.js。案の文は AI が書いたものなので、どれも `escapeHtml` を通す。見本（AI が書いた HTML）は、このページの
 * 中のもう 1 つの枠（`sandbox="allow-scripts"` の srcdoc）で開く。起源が別なのでこのページの欄にも触れず、このページの CSP を
 * 引き継ぐので、通信も、ほかの所への移動もできない。
 *
 * このページは通信しない。書きかけと答えを `postMessage` でモニターに渡し、モニターが形を確かめて daemon に送る（monitor-design-view.js）。
 * 送れない理由と、送るとどうなるかの判断は design-answer.js の関数をそのまま埋め込む。
 */
const { escapeHtml } = require('./frame-page');
const { embedTemplateData } = require('./current-status');
const { hostAsksHtml, hostsForPage } = require('./design-host');
const { designRows, designLacks, answerNext, mergeDesignPatch } = require('./design-answer');

const TITLES = { story: 'ストーリー', criteria: '見本と受け入れ基準', changes: '検証で変わる所', failed: '検証に合格しませんでした', private: '公開しないことかもしれない言葉', host: 'ホストの手が要ります' };
const DATA_TOKEN = '__DESIGN_PAGE_DATA__';

// 色の値は monitor.js のトークンと同じ（design-page.test.js が見張る）
const LIGHT = '--ap-surface:#ffffff; --ap-surface-2:#f9fafb; --ap-ink:#17202a; --ap-muted:#5a6672; --ap-line:#d9dfe4; --ap-line-strong:#c3ccd3; '
    + '--ap-human:#5a44b4; --ap-human-wash:#ebe7fa; --ap-stop:#8a3b5c; --ap-act-check:#0b7a75; --ap-act-check-wash:#e3f4f2; --ap-act-hand:#9a5b00; --ap-on-solid:#ffffff; color-scheme: light;';
const DARK = '--ap-surface:#161d23; --ap-surface-2:#1b232a; --ap-ink:#e3e8ec; --ap-muted:#9aa6b1; --ap-line:#2a353e; --ap-line-strong:#36434d; '
    + '--ap-human:#b3a0f2; --ap-human-wash:#2a2543; --ap-stop:#e39ab6; --ap-act-check:#45c2bb; --ap-act-check-wash:#173230; --ap-act-hand:#f0b35a; --ap-on-solid:#15121f; color-scheme: dark;';
const CSS = `
:root { ${LIGHT} }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${DARK} } }
:root[data-theme="dark"] { ${DARK} }
* { box-sizing: border-box; min-width: 0; }
body { margin: 0; padding: 14px 16px 16px; background: var(--ap-surface-2); color: var(--ap-ink); overflow-wrap: anywhere;
  font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Segoe UI", Meiryo, sans-serif; }
h1 { font-size: 15px; margin: 0 0 6px; }
p { margin: 0; }
a { color: inherit; }
.small { font-size: 13px; color: var(--ap-muted); }
.sum { margin-top: 6px; }
.it { border: 0; border-top: 1px solid var(--ap-line); margin: 0; padding: 10px 0; }
h1 ~ .it:first-of-type { margin-top: 10px; }
/* legend は枠線の上に重なるので、線を引かない */
#next { border-top: 0; margin-top: 8px; }
.it strong { display: block; font-weight: 600; }
.it .id { color: var(--ap-muted); font-weight: 400; margin-right: 6px; }
dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 12px; margin: 4px 0 0; font-size: 13px; }
dt { color: var(--ap-muted); } dd { margin: 0; }
button, textarea, input { font: inherit; color: inherit; }
.btn { border: 1px solid var(--ap-line); background: var(--ap-surface); border-radius: 6px; padding: 6px 16px; min-height: 40px; margin-top: 8px; font-weight: 700; cursor: pointer; }
.btn[aria-pressed="true"] { color: var(--ap-on-solid); background: var(--ap-act-hand); border-color: var(--ap-act-hand); }
.btn:disabled { opacity: .45; cursor: default; }
.main { color: var(--ap-act-check); background: var(--ap-act-check-wash); border-color: currentColor; font-size: 15px; min-height: 44px; padding: 8px 22px; margin: 0; }
:focus-visible { outline: 3px solid var(--ap-act-check); outline-offset: 2px; }
textarea { display: block; width: 100%; min-height: 64px; margin-top: 8px; padding: 8px 10px; border: 1px solid var(--ap-line-strong); border-radius: 6px; background: var(--ap-surface-2); resize: vertical; }
label.opt { display: flex; gap: 8px; align-items: center; min-height: 40px; cursor: pointer; }
.opt input { width: 18px; height: 18px; flex: none; margin: 0; accent-color: var(--ap-act-check); }
.rec { border-radius: 999px; padding: 0 8px; font-size: 12px; font-weight: 700; color: var(--ap-human); background: var(--ap-human-wash); white-space: nowrap; }
#hosts h2 { font-size: 14px; margin: 12px 0 2px; }
.ask { border-top: 1px solid var(--ap-line); margin-top: 8px; padding: 10px 0 4px; }
.ask strong { display: block; font-weight: 600; }
.ask .id { color: var(--ap-muted); font-weight: 400; margin-right: 6px; }
.ask .st { font-size: 13px; font-weight: 700; margin-top: 6px; color: var(--ap-human); }
.ask[data-state="refused"] .st { color: var(--ap-stop); }
.ask[data-state="waiting"] .st, .ask[data-state="withdrawn"] .st { color: var(--ap-muted); }
.res { white-space: pre-wrap; margin-top: 4px; padding: 8px 10px; border: 1px solid var(--ap-line-strong); border-radius: 6px; background: var(--ap-surface); max-height: 320px; overflow: auto; }
.free { display: block; font-weight: 700; margin-top: 12px; }
.free textarea { font-weight: 400; }
.act { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 12px; }
.why { color: var(--ap-stop); font-size: 13px; margin-top: 8px; }
.fails { margin: 8px 0 0; padding-left: 20px; font-size: 13px; }
.cap { margin-top: 10px; font-size: 13px; font-weight: 700; }
.sample { display: block; width: 100%; height: 480px; margin-top: 8px; border: 1px solid var(--ap-line-strong); border-radius: 6px; background: #fff; resize: vertical; overflow: auto; }
[hidden] { display: none !important; }
/* iPhone（#6297）。押すものは 44px 以上。Mac の枠には data-phone が付かないので、大きさも位置も変わらない */
[data-phone] .btn, [data-phone] label.opt { min-height: 44px; }
.stages { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; padding: 0; list-style: none; font-size: 13px; }
.stages li { padding: 4px 10px; border: 1px solid var(--ap-line); border-radius: 6px; background: var(--ap-surface); color: var(--ap-muted); }
.stages li[aria-current] { border-color: var(--ap-human); background: var(--ap-human-wash); color: var(--ap-human); font-weight: 700; }
.redo { margin-bottom: 12px; padding: 8px 12px; border-radius: 6px; background: var(--ap-human-wash); color: var(--ap-human); font-size: 13px; }
.on-mac { margin-top: 8px; font-size: 13px; color: var(--ap-muted); }
.hist { margin-top: 16px; border-top: 1px solid var(--ap-line); padding-top: 10px; font-size: 13px; }
.hist h2 { font-size: 14px; margin: 0 0 2px; }
.hist ul { margin: 0; padding-left: 20px; }
/* ［大きくする］: 画面いっぱいに、パソコンの幅で出す。横に動かして見る */
.pic.big { position: fixed; inset: 0; z-index: 9; display: flex; flex-direction: column; gap: 8px; padding: 8px; background: var(--ap-surface-2); }
.pic.big .btn { align-self: flex-start; margin: 0; }
.pic.big .pan { flex: 1 1 auto; min-height: 0; overflow: auto hidden; -webkit-overflow-scrolling: touch; }
.pic.big .sample { width: max(100%, 1024px); height: 100%; margin: 0; resize: none; }
`;

/** ページのスクリプト。モニターとは postMessage だけで話す */
const SCRIPT = String.raw`
const DATA = ${DATA_TOKEN};
const escapeHtml = ${escapeHtml.toString()};
${[designRows, designLacks, answerNext, mergeDesignPatch, hostAsksHtml].map((f) => f.toString()).join('\n')}
const page = DATA.page;
let form = DATA.form;
let hosts = DATA.hosts;
let sending = false;
let sent = false;
const el = (id) => document.getElementById(id);
const all = (q) => Array.from(document.querySelectorAll(q));
const tell = (m) => window.parent.postMessage(m, '*');
const rowOf = (id) => form.rows[id] || { bad: false, words: '' };
const choiceOf = (id) => form.choices[id] || { choice: null, words: '' };
// 書いている欄のカーソルを動かさないよう、違うときだけ入れる
function put(t, v) { if (t.value !== v) t.value = v; }
function paint() {
  all('button[data-wrong]').forEach((b) => {
    const r = rowOf(b.dataset.wrong);
    b.setAttribute('aria-pressed', String(r.bad));
    b.setAttribute('aria-expanded', String(r.bad));
    const t = el('w-' + b.dataset.wrong);
    t.hidden = !r.bad;
    put(t, r.words);
  });
  all('input[data-q]').forEach((i) => { const c = choiceOf(i.dataset.q).choice; i.checked = c !== null && String(c) === i.value; });
  all('textarea[data-other]').forEach((t) => { const c = choiceOf(t.dataset.other); t.hidden = c.choice !== 'other'; put(t, c.words); });
  put(el('free'), form.free);
  all('input[name="next"]').forEach((i) => { i.checked = i.value === form.next; });
  // 言葉だけを書いたときだけ、どちらにするかを選べる（D34）。合意にしてみて、どちらに進むかで見分ける
  el('next').hidden = !(form.free.trim() && answerNext(page, Object.assign({}, form, { next: 'agree' })) === 'agree');
  const lacks = designLacks(page, form, hosts);
  el('why').textContent = sent ? '' : lacks.join(' ');
  el('send').disabled = sending || sent || lacks.length > 0;
}
function change(patch) {
  form = mergeDesignPatch(form, patch);
  say('');
  tell({ type: 'design:draft', patch });
  paint();
}
function say(text, bad) { const s = el('say'); s.textContent = text; s.className = bad ? 'why' : 'small'; }
all('button[data-wrong]').forEach((b) => { b.onclick = () => {
  const id = b.dataset.wrong;
  const bad = !rowOf(id).bad;
  change({ rows: { [id]: { bad, words: rowOf(id).words } } });
  if (bad) el('w-' + id).focus();
}; });
all('textarea[data-row]').forEach((t) => { t.oninput = () => change({ rows: { [t.dataset.row]: { bad: rowOf(t.dataset.row).bad, words: t.value } } }); });
all('input[data-q]').forEach((i) => { i.onchange = () => change({ choices: { [i.dataset.q]: { choice: i.value === 'other' ? 'other' : Number(i.value), words: choiceOf(i.dataset.q).words } } }); });
all('textarea[data-other]').forEach((t) => { t.oninput = () => change({ choices: { [t.dataset.other]: { choice: choiceOf(t.dataset.other).choice, words: t.value } } }); });
el('free').oninput = (e) => change({ free: e.target.value });
all('input[name="next"]').forEach((i) => { i.onchange = () => change({ next: i.value }); });
el('send').onclick = () => {
  if (sending || sent || designLacks(page, form, hosts).length) return;
  sending = true;
  say('送っています…');
  paint();
  tell({ type: 'design:send', hosts: hosts.map((h) => ({ n: h.n, state: h.state })), seen: { rows: form.rows, choices: form.choices, free: form.free, next: form.next } });
};
// ホストへの頼み。案内はモニターの側で開く（このページから送れるのは答えだけ）
el('hosts').addEventListener('click', (e) => { const b = e.target.closest('[data-host]'); if (b) tell({ type: 'design:host', n: Number(b.dataset.host) }); });
// 見本を大きくする（iPhone だけ）。枠を作り直さないので、見本の動きは消えない
all('button[data-big]').forEach((b) => { b.onclick = () => {
  const on = b.parentNode.classList.toggle('big');
  b.textContent = on ? '元の大きさに戻す' : '大きくする';
  b.setAttribute('aria-label', b.dataset.big + 'を' + b.textContent);
  document.body.style.overflow = on ? 'hidden' : '';
}; });
// 結果が戻ったら、ここだけを描き直す。書いている途中の言葉とカーソルは、そのまま
function showHosts(next) {
  if (JSON.stringify(next) === JSON.stringify(hosts)) return;
  const was = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.host : null;
  const back = next.some((h) => ['done', 'refused'].includes(h.state) && !hosts.some((x) => x.n === h.n && x.state === h.state));
  hosts = next;
  el('hosts').innerHTML = hostAsksHtml(hosts, escapeHtml, page.kind === 'host', DATA.phone);
  const b = was && document.querySelector('[data-host="' + was + '"]');
  if (b) b.focus();
  if (back) say('ホストの結果が戻りました。「ホストに頼むこと」を見てください');
}
// 枠の中を押したあとは、キーがモニターに届かない。広げた見本を Esc で戻せるように知らせる（変換をやめる Esc は除く）
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) tell({ type: 'design:narrow' }); });
window.addEventListener('message', (e) => {
  // 見本の枠からの知らせは聞かない
  if (e.source !== window.parent || !e.data) return;
  const m = e.data;
  if (m.type === 'monitor:form') form = m.form;
  else if (m.type === 'monitor:pending') form = mergeDesignPatch(form, m.patch);
  else if (m.type === 'monitor:hosts') showHosts(m.hosts);
  else if (m.type === 'monitor:saved') say(m.ok ? '書きかけを保存しました' : m.message, !m.ok);
  else if (m.type === 'monitor:sent') {
    sending = false;
    sent = Boolean(m.ok || m.over);
    // 断られても、書いた言葉は消さない。別の画面で書きかえられていたときだけ、いまの書きかけを出す
    if (m.form) form = m.form;
    say(m.ok ? '答えが届きました。AI が続きを始めます。' : m.message, !m.ok);
  } else return;
  paint();
});
new ResizeObserver(() => tell({ type: 'design:height', height: Math.ceil(document.body.getBoundingClientRect().height) })).observe(document.body);
paint();
tell({ type: 'design:ready', rev: form.rev });
`;

/** エスケープして、`#番号` を GitHub へのリンクにする（内部用） */
function textHtml(s, repo) {
    return escapeHtml(s).replace(/#(\d{1,6})\b/g, (m, n) => `<a href="https://github.com/${escapeHtml(repo)}/issues/${n}" target="_blank" rel="noopener">${m}</a>`);
}

/**
 * 相談のページを作る。
 * @param {{page:object, form:object, hosts?:object[], theme?:string, repo:string, epic?:{issue:number, title:string}, phone?:{stages:object[], history:object[], redo:boolean}}} o phone は、iPhone で開くときだけ（モニターでは枠の外に出る、段・ここまでの答えを、ページの中に出す）。epic は、ページが 2 つ出ているときに、どちらに答えているかを見せるため（D33）。page は検査を通った案（design.js の designDraftProblems）、form はいまの書きかけ、hosts はホストへの頼み
 * @returns {string} HTML
 */
function renderDesignPage({ page, form, hosts, theme, repo, epic, phone }) {
    const asks = hostsForPage(hosts);
    const t = (s) => textHtml(s, repo);
    const title = (x) => `<strong id="t-${x.id}"><span class="id">${x.id}</span>${t(x.text)}</strong>`;
    const earlier = (x) => `<p class="small">前の決め: ${t(x.earlier)}</p>`;
    const row = (x, more) => `<section class="it" data-testid="design-item" data-id="${x.id}">${title(x)}${more}`
        + `<button type="button" class="btn" data-wrong="${x.id}" aria-pressed="false" aria-controls="w-${x.id}" aria-describedby="t-${x.id}" data-testid="design-wrong">違う</button>`
        + `<textarea id="w-${x.id}" data-row="${x.id}" aria-label="${x.id} は、どう違うか" placeholder="どう違うか・こうしたい" hidden></textarea></section>`;
    const sampleFrame = (name, source) => `<iframe class="sample" title="${name}" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${escapeHtml(source)}"></iframe>`;
    const frame = (name, source) => (phone ? `<div class="pic"><button type="button" class="btn" data-big="${name}" aria-label="${name}を大きくする" data-testid="design-big">大きくする</button><div class="pan">${sampleFrame(name, source)}</div></div>` : sampleFrame(name, source));
    const sample = (x) => row(x, frame(`見本 ${x.id}`, x.html));
    // 検証で変わる所（#6131）。どこが変わったかが、前と後で分かるようにする
    const pair = (name, before, after) => `<dt>${name[0]}</dt><dd>${t(before)}</dd><dt>${name[1]}</dt><dd><b>${after}</b></dd>`;
    const change = (x) => {
        const picture = x.htmlBefore !== undefined;
        const text = picture && !x.drop ? '' : pair(['合意した文', '直したあと'], x.before, x.drop ? 'この項目をやめる' : t(x.after));
        const gone = x.gone === undefined ? '' : pair(['消えるもの（合意）', '消えるもの（直したあと）'], x.goneBefore, t(x.gone));
        return `<p class="small">変わる所: ${t(x.target)}</p><dl>${text}${gone}<dt>わけ</dt><dd>${t(x.why)}</dd></dl>`
            + (picture ? `<p class="cap">合意した絵</p>${frame(`${x.id} の合意した絵`, x.htmlBefore)}` : '')
            + (picture && !x.drop ? `<p class="cap">直したあとの絵</p>${frame(`${x.id} の直したあとの絵`, x.html)}` : '') + earlier(x);
    };
    const detail = (x) => page.kind === 'changes' ? change(x) : (page.stage === 'criteria' ? `<dl><dt>いまの動き</dt><dd>${t(x.now)}</dd><dt>消えるもの</dt><dd>${t(x.gone)}</dd><dt>確かめ方</dt><dd>${t(x.check)}</dd></dl>` : '') + earlier(x);
    const option = (q, value, label) => `<label class="opt"><input type="radio" name="c-${q.id}" data-q="${q.id}" value="${value}"><span>${label}</span></label>`;
    const question = (q) => `<fieldset class="it" data-testid="design-question" data-id="${q.id}" aria-labelledby="t-${q.id}">${title(q)}${earlier(q)}`
        + q.options.map((o, i) => option(q, i, `${t(o)}${i === q.recommend ? ' <span class="rec">おすすめ</span>' : ''}`)).join('')
        + option(q, 'other', 'どれでもない（言葉で書く）')
        + `<textarea data-other="${q.id}" aria-label="${q.id} は、どうしたいか" placeholder="どうしたいか" hidden></textarea></fieldset>`;
    const stages = phone ? `<ol class="stages" aria-label="設計の段">${phone.stages.map((s) => `<li${s.state === 'now' ? ' aria-current="step"' : ''}>${s.state === 'done' ? '✓ ' : ''}${escapeHtml(s.label)}</li>`).join('')}</ol>`
        + (phone.redo ? '<p class="redo">答えを取り消して、ページを出し直しました。前に送った中身が入っています。直して、もう一度送ってください。</p>' : '') : '';
    const history = phone && phone.history.length ? `<section class="hist" data-testid="design-page-history"><h2>ここまでの答え</h2>${phone.history.map((h) => `<p>${escapeHtml(h.label)}</p><ul>${h.lines.map((l) => `<li>${t(l)}</li>`).join('')}</ul>`).join('')}</section>` : '';
    const body = `${stages}${epic ? `<p class="small" data-testid="design-page-epic">#${epic.issue} ${escapeHtml(epic.title || '')}</p>` : ''}<h1>${TITLES[page.kind || page.stage]}（相談のページ）</h1>${page.kind === 'failed' || page.kind === 'host' ? '' : `<p class="small">${page.kind === 'private' ? '言葉ごとに選んでください。' : '違うものだけ押し、言葉で足してください。'}</p>`}<p class="sum">${t(page.summary)}</p>`
        + (page.failed ? `<ul class="fails">${page.failed.map((f) => `<li>${t(f)}</li>`).join('')}</ul>` : '')
        + (page.noSample && !(page.samples || []).length ? `<p class="small sum">見本は無し: ${t(page.noSample)}</p>` : '')
        + (page.samples || []).map(sample).join('') + page.items.map((x) => row(x, detail(x))).join('') + (page.decided || []).map((x) => row(x, `<p class="small">AI が決めたこと</p>${earlier(x)}`)).join('')
        + (page.questions || []).map(question).join('')
        + `<section id="hosts" data-testid="design-page-hosts">${hostAsksHtml(asks, escapeHtml, page.kind === 'host', Boolean(phone))}</section>`
        + '<label class="free">ほかに伝えたいこと<textarea id="free" data-testid="design-free"></textarea></label>'
        + '<fieldset class="it" id="next" data-testid="design-next" hidden><legend class="small">「違う」は無く、言葉だけがあります。どちらにしますか</legend>'
        + '<label class="opt"><input type="radio" name="next" value="again"><span>この段でもう一度見る</span></label>'
        + '<label class="opt"><input type="radio" name="next" value="agree"><span>合意して、次で考えてもらう</span></label></fieldset>'
        + '<p class="why" id="why" role="status" data-testid="design-why"></p>'
        + '<div class="act"><button type="button" class="btn main" id="send" aria-describedby="why" data-testid="design-send" disabled>答えを送る</button><span class="small">1 回押すと、AI が' + (epic ? ` #${epic.issue} の` : '') + '続きを始めます</span></div>'
        + '<p class="small" id="say" role="status" data-testid="design-say"></p>' + history;
    // 判断に要るものだけを渡す（文と見本は、上の HTML にある）
    const ids = (list) => (list || []).map((x) => ({ id: x.id }));
    const data = { page: { kind: page.kind, samples: ids(page.samples), items: ids(page.items), decided: ids(page.decided), questions: (page.questions || []).map((q) => ({ id: q.id, options: q.options.map(() => '') })) }, form, hosts: asks, phone: Boolean(phone) };
    return `<!doctype html><html lang="ja"${['light', 'dark'].includes(theme) ? ` data-theme="${theme}"` : ''}${phone ? ' data-phone' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
        + `<title>相談のページ</title><style>${CSS}</style></head><body>${body}<script>${embedTemplateData(SCRIPT, DATA_TOKEN, data)}</script></body></html>`;
}

module.exports = { renderDesignPage };
