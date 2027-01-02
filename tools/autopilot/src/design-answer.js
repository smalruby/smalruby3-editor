'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-answer.js — 相談のページ（設計）の答えと書きかけの判断の純粋関数（#6128・EPIC #6012 の D10・D11・D20・D21・D34・D35・D36）。
 *
 * 書きかけは EPIC ごとに 1 つで、設計の記録（design.js の rec.form）に入る。どの画面で開いても同じものが出る。
 * 形: `{ run, rev, rows: {T1: {bad, words}}, choices: {Q1: {choice: 番号|'other'|null, words}}, free, next: 'again'|'agree' }`。
 * 受け入れ確認の書きかけ（release-draft.js）は、観点の OK / NG・絵の印・版・回の引き継ぎと結びついているので、使い回さない。
 *
 * `DESIGN_ANSWER_CLIENT_FNS` は、相談のページとモニターへ `fn.toString()` で埋め込むので、**モジュールの外を参照しない**
 * （埋め込む関数どうしの呼び出しはよい）。I/O・時計を持ち込まない。
 */

const { cleanHostMarks, hostLines } = require('./design-host');

const emptyForm = (run) => ({ run, rev: 0, rows: {}, choices: {}, free: '', next: 'again' });

// ---- ここから、画面にも埋め込む関数 ----

/** ページの中で［違う］を押せるもの（見本・項目・AI が決めたこと）。並びは画面に出る順 */
function designRows(page) { return [].concat(page.samples || [], page.items || [], page.decided || []); }

/** 送れない理由（D11・D34）。空なら送れる */
function designLacks(page, form, hosts) {
    const MAX_SEND = 4000;
    const out = [];
    const long = (id, t) => { if (t.length > MAX_SEND) out.push(id + ' の言葉が長すぎます（' + MAX_SEND + ' 字まで。いま ' + t.length + ' 字）。'); };
    for (const row of designRows(page)) {
        const r = form.rows[row.id];
        if (!r || !r.bad) continue;
        if (!r.words.trim()) out.push(row.id + ' の「違う」に、どう違うかを書いてください。');
        long(row.id, r.words);
    }
    for (const q of page.questions || []) {
        const c = form.choices[q.id] || {};
        if (c.choice === 'other') {
            if (!(c.words || '').trim()) out.push(q.id + ' に、どうしたいかを書いてください。');
            long(q.id, c.words || '');
        } else if (!Number.isInteger(c.choice) || c.choice >= q.options.length) out.push(q.id + ' に答えてください。');
    }
    long('「ほかに伝えたいこと」', form.free);
    // 頼みだけのページは、全部戻るか、取り下げるか、言葉を書くと送れる（D22・D46）
    const left = page.kind === 'host' && !form.free.trim() ? (hosts || []).filter((h) => h.state === 'waiting').map((h) => '頼み ' + h.n) : [];
    if (left.length) out.push('ホストの結果がまだ戻っていません（' + left.join('・') + '）。');
    return out;
}

/** 送ると、同じ段をもう一度見るか（again）、合意して次へ進むか（agree）。言葉だけのときは、人間が選んだほう（D10・D34） */
function answerNext(page, form) {
    if (designRows(page).some((x) => (form.rows[x.id] || {}).bad)) return 'again';
    if ((page.questions || []).some((q) => (form.choices[q.id] || {}).choice === 'other')) return 'again';
    // 検証に合格しなかったページでは、言葉があれば見本と基準に戻る（D38）。頼みだけのページの言葉は、合意とみなさない
    return form.free.trim() && (page.kind === 'failed' || page.kind === 'host' || form.next !== 'agree') ? 'again' : 'agree';
}

/** 画面から届いた書きかけの変更（欄ごと）。形が違えば null。知らない欄は捨てる */
function cleanDesignPatch(p) {
    const MAX_KEEP = 20000;
    const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
    const isText = (v) => typeof v === 'string' && v.length <= MAX_KEEP;
    if (!isMap(p)) return null;
    const out = {};
    for (const name of ['rows', 'choices']) {
        if (p[name] === undefined) continue;
        if (!isMap(p[name]) || Object.keys(p[name]).length > 100) return null;
        out[name] = {};
        for (const id of Object.keys(p[name])) {
            const v = p[name][id];
            if (!/^[A-Za-z]\d{1,3}$/.test(id) || !isMap(v)) return null;
            const words = v.words === undefined ? '' : v.words;
            if (!isText(words)) return null;
            if (name === 'rows') {
                if (typeof v.bad !== 'boolean') return null;
                out.rows[id] = { bad: v.bad, words };
            } else {
                if (!(v.choice === null || v.choice === 'other' || (Number.isInteger(v.choice) && v.choice >= 0 && v.choice < 10))) return null;
                out.choices[id] = { choice: v.choice, words };
            }
        }
    }
    if (p.free !== undefined) { if (!isText(p.free)) return null; out.free = p.free; }
    if (p.next !== undefined) { if (p.next !== 'again' && p.next !== 'agree') return null; out.next = p.next; }
    return out;
}

/** 変更を重ねる。届いた欄だけを置きかえるので、ほかの画面で書いた欄は消えない */
function mergeDesignPatch(a, b) {
    return Object.assign({}, a, b, { rows: Object.assign({}, a.rows, b.rows), choices: Object.assign({}, a.choices, b.choices) });
}

/**
 * 枠の中のページから届いた知らせ（e3）。決めた 6 つだけを、形を確かめて通す。ほかは null。
 * EPIC の番号は受け取らない（どの枠から来たかで決める）。高さは、枠を中身に合わせるためだけに使う数。
 */
function cleanDesignMessage(m) {
    if (!m || typeof m !== 'object') return null;
    if (m.type === 'design:height') return Number.isFinite(m.height) && m.height > 0 && m.height <= 30000 ? { type: m.type, height: Math.ceil(m.height) } : null;
    if (m.type === 'design:ready') return Number.isInteger(m.rev) && m.rev >= 0 ? { type: m.type, rev: m.rev } : null;
    if (m.type === 'design:narrow') return { type: m.type };
    if (m.type === 'design:host') return Number.isInteger(m.n) && m.n > 0 ? { type: m.type, n: m.n } : null;
    if (m.type !== 'design:draft' && m.type !== 'design:send') return null;
    const name = m.type === 'design:draft' ? 'patch' : 'seen';
    const v = cleanDesignPatch(m[name]);
    if (!v || (name === 'seen' && !(v.rows && v.choices && v.free !== undefined && v.next))) return null;
    if (name === 'patch' || m.hosts === undefined) return { type: m.type, [name]: v };
    const hosts = cleanHostMarks(m.hosts);
    return hosts && { type: m.type, seen: v, hosts };
}

const DESIGN_ANSWER_CLIENT_FNS = [designRows, designLacks, answerNext, cleanDesignPatch, mergeDesignPatch, cleanHostMarks, cleanDesignMessage];

// ---- ここから、daemon だけで使う関数 ----

/** 欄ごとに、書いてから何ミリ秒たったか（iPhone があとから届けるとき）。形が違えば null */
function cleanAges(v) {
    if (v === undefined) return {};
    const ok = v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 300
        && Object.entries(v).every(([id, ms]) => /^([A-Za-z]\d{1,3}|free|next)$/.test(id) && Number.isFinite(ms) && ms >= 0);
    return ok ? { ...v } : null;
}

/**
 * 切れているあいだに書いた言葉が、あとから Mac で書いた新しい言葉を消さないように、古い欄を外す（#6297・#6007 の D27）。
 * 比べる相手は、じかに届いたもの（ages の無いもの）だけ。あとから届けたものどうしは、届いた順にする（通信の遅れで前後が逆に見えるため）。
 * @param {object} patch cleanDesignPatch の形
 * @param {object} ages 欄 → 書いてからのミリ秒。無い欄は、いま書いたもの
 * @param {object} direct 欄 → Mac で最後に書いた時刻
 * @param {number} at いま
 * @returns {{patch:object, direct:object}}
 */
function newerPatch(patch, ages, direct, at) {
    const out = { ...patch };
    const last = { ...direct };
    const keep = (id) => {
        if (ages[id] === undefined) { last[id] = at; return true; }
        if (last[id] > at - ages[id]) return false;
        delete last[id];
        return true;
    };
    for (const name of ['rows', 'choices']) if (patch[name]) out[name] = Object.fromEntries(Object.entries(patch[name]).filter(([id]) => keep(id)));
    for (const name of ['free', 'next']) if (patch[name] !== undefined && !keep(name)) delete out[name];
    return { patch: out, direct: last };
}

/** 送る中身。閉じた「違う」の言葉と、選んでいない「どれでもない」の言葉は、画面に見えていないので入れない */
function sentForm(page, form) {
    const rows = {};
    for (const { id } of designRows(page)) if ((form.rows[id] || {}).bad) rows[id] = { bad: true, words: form.rows[id].words };
    const choices = {};
    for (const { id } of page.questions || []) {
        const c = form.choices[id];
        if (c && c.choice !== null) choices[id] = { choice: c.choice, words: c.choice === 'other' ? c.words : '' };
    }
    return { rows, choices, free: form.free, next: answerNext(page, form) };
}

/** 画面に見えていたものと、いまの書きかけが同じか（D35） */
function sameForm(page, seen, form) { return JSON.stringify(sentForm(page, seen)) === JSON.stringify(sentForm(page, form)); }

/** 書いた言葉に、何への言葉かを付けた行。ページが分からなければ番号だけ */
function wordLines(form, page) {
    const textOf = (id) => { const x = page && [...designRows(page), ...(page.questions || [])].find((r) => r.id === id); return x ? `「${x.text}」` : ''; };
    const line = (id, words) => (words.trim() ? [`${id}${textOf(id)}: ${words.trim()}`] : []);
    return [...Object.entries(form.rows).flatMap(([id, r]) => (r.bad ? line(id, r.words) : [])),
        ...Object.entries(form.choices).flatMap(([id, c]) => (c.choice === 'other' ? line(id, c.words) : []))];
}

/** 書きかけの言葉を、読める 1 つの文にする。無ければ空 */
function formWords(form, page) { return form ? [...wordLines(form, page), form.free.trim()].filter(Boolean).join('\n') : ''; }

/**
 * ページが出し直されたときに、書きかけを新しいページに合わせる（D21・D36）。同じ段の同じ番号の項目に残し、
 * 当てる所の無い言葉は「ほかに伝えたいこと」に移す（押し直して閉じた「違う」の言葉は、取り下げたものなので移さない）。
 * 「合意して、次へ」の選びは引き継がない。前のページへの選びで、見ていないページに合意したことにしないため（D10・D34）。
 * @param {object} from 書きかけ
 * @param {object|null} was それを書いたページ
 * @param {object} page いまのページ
 * @param {number} run いまの回
 * @param {object|null} [onto] いまのページに、もう書いてあるもの。上書きしない
 * @returns {object}
 */
function carryForm(from, was, page, run, onto) {
    const out = onto ? { ...onto, rows: { ...onto.rows }, choices: { ...onto.choices } } : emptyForm(run);
    const sameStage = !was || was.stage === page.stage;
    // 変わる所（C1…）は、ページごとに付け直す番号。指すものが違えば、別の項目とみなす
    const sameRow = (id) => { const now = designRows(page).find((x) => x.id === id); const old = was && designRows(was).find((x) => x.id === id); return Boolean(now) && (!old || old.target === now.target); };
    const lost = { rows: {}, choices: {} };
    for (const [id, r] of Object.entries(from.rows)) {
        if (!r.bad && !r.words.trim()) continue;
        const here = out.rows[id];
        if (sameStage && sameRow(id) && !(here && here.words.trim())) out.rows[id] = r;
        else if (!here || here.words !== r.words) lost.rows[id] = r;
    }
    for (const [id, c] of Object.entries(from.choices)) {
        const q = sameStage && (page.questions || []).find((x) => x.id === id);
        const old = was && (was.questions || []).find((x) => x.id === id);
        const choice = !q ? null : c.choice === 'other' ? 'other' : old && old.options[c.choice] !== undefined ? q.options.indexOf(old.options[c.choice]) : -1;
        const here = out.choices[id];
        if (choice !== null && choice !== -1 && !(here && here.choice !== null)) out.choices[id] = { choice, words: c.words };
        else if (!here || here.words !== c.words) lost.choices[id] = c;
    }
    out.free = [out.free, ...wordLines(lost, was), from.free].filter((s) => s.trim()).filter((s, i, all) => all.indexOf(s) === i).join('\n');
    return { ...out, run, rev: out.rev + 1 };
}

/** 「ここまでの答え」に出す行（G6） */
function answerLines(a) {
    const hosts = hostLines(a.hosts);
    if (a.page.kind === 'host') return [...hosts, ...(a.form.free.trim() ? [`ほかに: ${a.form.free.trim()}`] : [])];
    const choices = (a.page.questions || []).flatMap((q) => {
        const c = a.form.choices[q.id];
        return !c ? [] : c.choice === 'other' ? [`${q.id} はどれでもない: ${c.words.trim()}`] : [`${q.id}: ${q.options[c.choice]}`];
    });
    const wrong = Object.entries(a.form.rows).map(([id, r]) => `${id} は違う: ${r.words.trim()}`);
    const free = a.form.free.trim();
    if (a.page.kind === 'failed' && !free) return ['合格しなかったので、もう一度試してもらう', ...hosts];
    // 公開しないことのページには、「違う」を付ける項目が無い
    if (a.page.kind === 'private') return [...choices, ...(free ? [`ほかに: ${free}`] : []), ...hosts];
    return [...(wrong.length || free ? wrong : ['違う所は無し']), ...choices, ...(free ? [`ほかに: ${free}${a.next === 'agree' ? '（合意して、次へ）' : ''}`] : []), ...hosts];
}

/** worker に渡す、これまでの答え。人間の言葉は、どの項目への言葉かが分かるデータにする。見本の HTML は重いので、最後の答えの分だけ */
function answersForWorker(answers) {
    const light = (rows) => rows.map(({ html, htmlBefore, ...s }) => s);
    const old = (page) => ({ ...page, ...(page.samples ? { samples: light(page.samples) } : {}), ...(page.items ? { items: light(page.items) } : {}) });
    return answers.map((a, i) => ({
        stage: a.stage, next: a.next,
        page: i < answers.length - 1 ? old(a.page) : a.page,
        wrong: Object.entries(a.form.rows).map(([id, r]) => ({ id, words: r.words })),
        choices: Object.entries(a.form.choices).map(([id, c]) => ({
            id, choice: c.choice === 'other' ? 'どれでもない' : ((a.page.questions || []).find((q) => q.id === id) || { options: [] }).options[c.choice], words: c.words,
        })),
        free: a.form.free,
    }));
}

module.exports = {
    DESIGN_ANSWER_CLIENT_FNS, emptyForm, designRows, designLacks, answerNext, cleanDesignPatch, mergeDesignPatch, cleanDesignMessage,
    cleanAges, newerPatch, sentForm, sameForm, formWords, carryForm, answerLines, answersForWorker,
};
