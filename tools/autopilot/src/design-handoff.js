'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-handoff.js — 検証に合格した設計を autopilot に渡す段の純粋関数（#6136・EPIC #6012 の G8・G10、D5〜D9・D22・D39・D40・D44）。
 *
 * 区切りは 2 つ。書く文の全体を worker が確かめる（check）→ daemon が GitHub に書く（write）。書くのはこの段の 1 回だけ（D8）で、worker は書かない。
 * 手順の正は .claude/skills/epic-design/SKILL.md の「6. autopilot に渡す」。段の移り方を決めるのは design.js の `designStep` で、ここはその中身の判断。
 * I/O・時計を持ち込まない。GitHub への書きこみは design-handoff-io.js。
 */
const crypto = require('crypto');
const { MAX_ROWS, MAX_TEXT, str, isObject, textProblems } = require('./design-check');
const { newVerify, agreedOf, privateAnswers, swapWords, oneLine, decidedByHuman, verifyWork, passedLine } = require('./design-verify');
const { isBack } = require('./design-host');
const { checkEpicStory } = require('./epic-story');
const { checkEpicVerification } = require('./epic-verify');
const { hasAgreementLine } = require('./epic-design-gate');
const { escapeMarkers, sanitizeForSurface } = require('./phases');

/** 公開しないことの種類（D7）。中身の一覧は、どこにも置かない */
const PRIVATE_KINDS = ['値段', '相手', '時期', '人や学校の名前'];
/** 書けなかったときに、次に書き直すまでの間（D9・D40）。3 回めからは人間の番に出し、いちばん長い間でくり返す */
const RETRY_GAPS_MS = [60_000, 300_000, 900_000];
/** 確かめてから書くまでに、これより長くたったら確かめ直す（D44。そのあいだに、ほかの EPIC の決めが変わりうる） */
const CHECK_FRESH_MS = 60 * 60_000;
/** GitHub の Issue の本文の上限 */
const MAX_BODY = 65_536;
const CHECK_KEYS = ['compared', 'apart', 'hits', 'changes', 'questions', 'summary'];
const EARLIER = '公開のリポジトリに、公開しないことを書かない（2027-01-01・#6012 の D5・D7）';
/** 組み立てる節の見出し。人間の原文に同じ見出しがあると、機械がどちらを読むか決まらないので、原文のほうの名前を替えて残す */
const HEADINGS = ['ストーリー', '人間が決めたこと', '画面の見本', '受け入れ基準', 'AI が決めたこと', '検証で決めたこと', '試作での検証', 'ほかの設計との照らし合わせ'];
const HEADING_RE = new RegExp(`^(#{1,2})\\s+(?=(?:${HEADINGS.join('|')})(?:\\s*$|（))`);
/** 本文の行頭に書くと autopilot が指示として読む行 */
const DIRECTIVE_RE = /^\s*(?:autopilot-|合意\s*[:：]|検証を省く\s*[:：])/;

const newHandoff = (o = {}) => ({ step: 'check', reply: false, swapped: false, compared: [], apart: [], base: null, checkedAt: null, fails: 0, error: '', nextAt: null, sent: false, ...o });
const isHandoff = (h) => isObject(h) && ['check', 'write'].includes(h.step) && Number.isInteger(h.fails);

const normalize = (body) => String(body || '').replace(/\r\n?/g, '\n');
/** 本文の版。読んでから書くまでに変わったかを見る */
const bodyKey = (body) => crypto.createHash('sha256').update(normalize(body).trimEnd()).digest('hex').slice(0, 16);

/**
 * 渡すのを待つ理由。ホストの結果を待つあいだも、戻った結果を人間が見るまでも渡さない（D22・D46）。
 * @param {object} rec { hosts?: [{state:'waiting'|…, seen?}] }（design-host.js）
 * @returns {string|null}
 */
function handoffHold(rec) {
    return (rec.hosts || []).some((h) => h && h.state === 'waiting') ? 'ホストの結果を待っています。戻ってきて確かめ終わるまで、autopilot には渡しません。'
        : (rec.hosts || []).some((h) => h && isBack(h)) ? 'ホストの結果が戻っています。見て送るまで、autopilot には渡しません。' : null;
}

/** いま書いてよい時刻か。人間の番に出したあとも、時刻が来たら自動で書き直す（D40） */
function writeDue(rec, now) {
    const h = rec.handoff;
    if (rec.stage !== 'handoff' || !h || h.step !== 'write' || handoffHold(rec)) return false;
    return rec.turn === 'ai' ? !(h.nextAt > now) : rec.turn === 'human' && Boolean(h.nextAt) && h.nextAt <= now;
}

// ---- 書く文 ----

/** 検証の結果の節。印の中は、画面で確かめるものの言葉だけを言い換える（印の数や基準の印を壊さない） */
function verifiedSection(section, swaps) {
    return String(section || '').split('\n').map((line) => {
        const m = line.match(/^<!-- epic-verify (\{.*\}) -->$/);
        if (!m) return escapeMarkers(swapWords(line, swaps));
        let r = null;
        try { r = JSON.parse(m[1]); } catch { return ''; }
        const screen = Object.fromEntries(Object.entries(isObject(r.screen) ? r.screen : {}).map(([k, v]) => [k, swapWords(v, swaps)]));
        return `<!-- epic-verify ${JSON.stringify({ ...r, screen }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')} -->`;
    }).join('\n').trim();
}

/** ストーリーの節。autopilot への指示に読める行は落とす */
function storySection(storyMd, swaps) {
    return escapeMarkers(swapWords(normalize(storyMd), swaps)).split('\n').filter((l) => !DIRECTIVE_RE.test(l)).join('\n').trim();
}

/**
 * EPIC の本文に足す節の全部。人間が書いた言葉（「違う」・どれでもない・ほかに伝えたいこと）は入れない（D6・G10）。
 * @param {object} rec 設計の記録
 * @param {string} storyMd 検証で使った「## ストーリー」の節
 * @param {{compared?:object[], apart?:number[]}} check ほかの設計との照らし合わせ
 * @returns {string}
 */
function newSections(rec, storyMd, check) {
    const g = agreedOf(rec.answers);
    const s = (t) => oneLine(swapWords(t, g.swaps));
    const row = (...cells) => `| ${cells.map(s).join(' | ')} |`;
    const list = (head, rows, lead) => (rows.length ? [`## ${head}`, '', ...(lead ? [lead, ''] : []), ...rows, ''] : []);
    const { compared = [], apart = [] } = check || {};
    const matched = [...compared.map((c) => row(`#${c.epic}`, c.touch, c.result)), ...apart.map((n) => row(`#${n}`, '無し', '同じ所に触らない'))];
    return [
        storySection(storyMd, g.swaps), '',
        ...list('人間が決めたこと', decidedByHuman(g, storyMd)),
        ...list('画面の見本', g.samples.map((x) => `- ${x.id} ${s(x.text)}: \`notes/epic-${rec.epic}/samples/${x.id}.html\``),
            '人間と合意した見本は、共有の checkout（コンテナでは `/app/`）の次の場所にある（git には入れない。作業用の worktree には無い）。**最初の画面ができた子で、見本と並べて比べる。** 形が違えば、続きの子を始めずに人間に見せる。'),
        '## 受け入れ基準', '', '| 番号 | 基準 | いまの動き | 消えるもの | 確かめ方 |', '|---|---|---|---|---|', ...g.criteria.map((c) => row(c.id, c.text, c.now, c.gone, c.check)), '',
        ...list('AI が決めたこと', g.decided.map((d) => `- **${d.id}** ${s(d.text)}`)),
        ...list('検証で決めたこと', rec.verify.decided.map((d) => `- **${d.id}** ${s(d.text)}`)),
        verifiedSection(rec.verify.result.section, g.swaps), '',
        '## ほかの設計との照らし合わせ', '',
        ...(matched.length ? ['| 比べた EPIC | 同じ所 | 結果 |', '|---|---|---|', ...matched] : ['進行中のほかの EPIC は無かった。']), '',
    ].join('\n');
}

/**
 * 本文のはじめに並ぶ、autopilot への指示か、1 行に収まる目印の行か。
 * 目印は HTML を取りのぞく正規表現に見えない形（文字の始まりと終わり）で見分ける（CodeQL の js/bad-tag-filter）。
 * @param {string} line 本文の 1 行
 * @returns {boolean}
 */
function isLeadMark(line) {
    const t = line.trimEnd();
    // 長さも見るのは、`<!-->` のように始まりと終わりが重なる行を目印にしないため
    return /^autopilot-[\w-]+\s*:/.test(line) || (t.length >= '<!---->'.length && t.startsWith('<!--') && t.endsWith('-->'));
}

/**
 * 書く本文の全体。人間の原文は 1 行も消さず、そのあとに節を足す。合意の行は行頭に書く（これがあると、autopilot が分解を始められる）。
 * @param {string} body いまの本文
 * @param {string} sections {@link newSections}
 * @param {string} day 最後に合意した日（日本の日付）
 * @returns {string}
 */
function composeBody(body, sections, day) {
    const lines = normalize(body).split('\n').map((l) => l.replace(HEADING_RE, '$1 設計の前の'));
    // はじめに並ぶ autopilot への指示と目印のすぐあと。目印は 1 行目にあることで見分けるものがある
    let at = 0;
    for (let i = 0; i < lines.length && (!lines[i].trim() || isLeadMark(lines[i])); i++) if (lines[i].trim()) at = i + 1;
    const rest = lines.slice(at).join('\n').trim();
    return `${[...lines.slice(0, at), `合意: モニターの相談のページ（${day}）`].join('\n')}\n\n${rest ? `${rest}\n\n` : ''}${sections.trim()}\n`;
}

/** 書く前の最後の検査。分解の前に autopilot が見るもの（epic-story・epic-verify）と同じ関数を通す */
function bodyProblems(body) {
    const story = checkEpicStory({ body });
    const out = [...(story.ok ? [] : story.problems), ...checkEpicVerification({ body }).problems];
    if (body.length > MAX_BODY) out.push(`本文が GitHub の上限（${MAX_BODY} 字）を超える（${body.length} 字）`);
    return out;
}

/** トークンや鍵に見えるものがあるか。URL の `?…` は伏せる対象になるので、ただの文として見る */
function hasSecret(text) {
    const flat = text.replace(/(https?:\/\/[^\s?"'<>]+)\?/g, '$1 ');
    return sanitizeForSurface(flat, flat.length * 2 + 100) !== flat;
}

/**
 * 読んだ本文に対して、何をするか。読んでから書くまでに人間が GitHub で直していたら、重ねて消さずに確かめ直す。
 * @param {{body:string, sections:string, handoff:object, day:string, now:number}} o
 * @returns {{act:'write', text:string}|{act:'moved'}|{act:'landed'}|{act:'agreed'}|{act:'bad', why:string}}
 *   landed は自分の書きこみが届いていた（もう一度書かない）・agreed は会話の設計で合意の行が書かれた
 */
function bodyPlan({ body, sections, handoff, day, now }) {
    if (hasAgreementLine(body)) {
        if (!handoff.sent) return { act: 'agreed' };
        const problems = bodyProblems(normalize(body));
        return problems.length ? { act: 'bad', why: `EPIC の本文が、書いたあとで変わっています: ${problems.join('。')}` } : { act: 'landed' };
    }
    if (bodyKey(body) !== handoff.base || now - handoff.checkedAt > CHECK_FRESH_MS) return { act: 'moved' };
    const text = composeBody(body, sections, day);
    const problems = bodyProblems(text);
    if (hasSecret(sections)) problems.push('書く文に、トークンや鍵に見えるものがある');
    return problems.length ? { act: 'bad', why: `EPIC に書く文がそろっていません: ${problems.join('。')}` } : { act: 'write', text };
}

// ---- 渡す前の確かめ（worker） ----

/** 当たり 1 つの検査（内部用）。言い換えは機械が全部の文に当てるので、表や印を壊さない形だけを通す */
function hitProblems(h, text, storyMd) {
    if (!isObject(h)) return ['hits は {word, where, kind, say} の並びにする'];
    const word = str(h.word);
    const say = str(h.say);
    const name = `hits の「${word.slice(0, 40)}」`;
    const out = [...textProblems(`${name}: where`, h.where)];
    if (word.length < 2 || word.length > 200 || /^[A-Za-z]?\d+$/.test(word)) out.push(`${name}: word は 2〜200 字の言葉にする（数字・番号だけにせず、前後の語も入れる）`);
    else if (!text.includes(word)) out.push(`${name}: 書く文（text）に無い`);
    if (!PRIVATE_KINDS.includes(h.kind)) out.push(`${name}: kind は ${PRIVATE_KINDS.join('・')} のどれか`);
    if (!say || say.length > 200 || /["\\<>|\n]/.test(say) || (word && say.includes(word))) out.push(`${name}: say（言い換え）は、前の言葉を含まない 1 行にする（" \\ < > | は使わない）`);
    else if (word && !checkEpicStory({ body: swapWords(storyMd, [{ word, say }]) }).ok) out.push(`${name}: 言い換えると、ストーリーの見出しか項目の名前が壊れる。前後の語も入れる`);
    return out;
}

/** 公開しないことに当たりそうな言葉を聞くページ（D5・D39） */
function privatePage(hits) {
    return {
        stage: 'handoff', kind: 'private', items: [], hits: hits.map((h, i) => ({ id: `Q${i + 1}`, word: str(h.word), say: str(h.say) })),
        summary: 'EPIC の本文は、だれでも読めます。公開しないことかもしれない言葉があったので、まだ書いていません。言い換えると、もう一度検証してから渡します。',
        questions: hits.map((h, i) => ({ id: `Q${i + 1}`, text: `「${str(h.word)}」（${h.kind}・${oneLine(h.where)}）を、GitHub に書いてよいですか`, earlier: EARLIER,
            options: [`「${str(h.say)}」に言い換える`, 'この言葉は出してよい'], recommend: 0 })),
    };
}

/**
 * 確かめた結果を読む（D5・D44）。
 * @param {object} rec
 * @param {{work:object, story:string, others:Array<{issue:number}>, base:string, at:number}} ev others は、進行中のほかの EPIC
 * @returns {{problems:string[]}|{stage:string, handoff?:object, verify?:object, page?:object}} page があれば人間に見せる
 */
function handoffWork(rec, ev) {
    const w = ev.work;
    if (!isObject(w)) return { problems: ['work が無い'] };
    const out = [];
    const extra = Object.keys(w).filter((k) => !CHECK_KEYS.includes(k));
    if (extra.length) out.push(`この区切りの結果に入れられない欄がある: ${extra.join('・').slice(0, 200)}`);
    const lists = {};
    for (const [k, max] of [['compared', 200], ['apart', 200], ['hits', MAX_ROWS], ['changes', MAX_ROWS], ['questions', MAX_ROWS]]) {
        lists[k] = w[k] === undefined ? [] : w[k];
        if (!Array.isArray(lists[k]) || lists[k].length > max) { out.push(`${k} は ${max} 個までの並びにする`); lists[k] = []; }
    }
    const epics = ev.others.map((o) => o.issue);
    const compared = lists.compared.filter(isObject).map((c) => ({ epic: c.epic, touch: str(c.touch), result: str(c.result) }));
    for (const c of compared) out.push(...textProblems(`compared の #${c.epic}: touch`, c.touch), ...textProblems(`compared の #${c.epic}: result`, c.result));
    const told = [...compared.map((c) => c.epic), ...lists.apart];
    for (const n of told) if (!epics.includes(n)) out.push(`#${String(n).slice(0, 12)} は、比べる EPIC（others）に無い`);
    for (const n of epics) if (!told.includes(n)) out.push(`進行中の #${n} と比べていない（compared か apart に入れる）`);
    const text = newSections(rec, ev.story, { compared });
    for (const h of lists.hits) out.push(...hitProblems(h, text, ev.story));
    if (out.length) return { problems: out };

    // 言葉を読んで出し直すページでは、「出してよい」と答えた言葉も落とさない。落とすと出すものが無くなり、差し戻しをくり返して止まる
    const allowed = rec.handoff.reply ? [] : privateAnswers(rec.answers).allowed;
    const hits = lists.hits.filter((h, i, all) => !allowed.includes(str(h.word)) && all.findIndex((x) => str(x.word) === str(h.word)) === i);
    if (lists.changes.length || lists.questions.length) {
        // 食い違い。合意した内容が変わるので、検証で変わる所と同じページで聞き、合意のあとで検証し直す
        const r = verifyWork({ ...rec.verify, step: 'fix', reply: false }, agreedOf(rec.answers), { work: { changes: lists.changes, questions: lists.questions, summary: w.summary } });
        if (r.problems) return r;
        return { stage: 'verify', verify: r.verify, page: { ...r.page, clash: true, summary: str(w.summary).slice(0, MAX_TEXT) || '進行中のほかの設計と食い違う所がありました。どうしますか？' } };
    }
    if (rec.handoff.reply && !hits.length) return { problems: ['人間が言い換えではなく言葉を書いた。読んで、前のページの言葉を hits に入れ直す（言い換えると決まった言葉は、いまの言い方を word にする）か、changes・questions のページを出す'] };
    const handoff = { ...rec.handoff, reply: false, compared, apart: lists.apart.filter((n) => !compared.some((c) => c.epic === n)), base: ev.base, checkedAt: ev.at, error: '', nextAt: null };
    if (hits.length) return { stage: 'handoff', handoff, page: privatePage(hits) };
    return { stage: 'handoff', handoff: { ...handoff, step: 'write' } };
}

/**
 * 公開しないことのページへの答え（D39）。言い換えは合意した文が変わるので、仕様書から検証し直す。
 * ホストの結果を見たときも、もう一度検証する（D22）。頼みを全部取り下げただけなら、渡す前の確かめへ進む（D46）。
 * @param {boolean} [results] この答えで、ホストの結果か断りを見たか
 * @returns {{stage:string, verify?:object, handoff:(object|undefined)}}
 */
function handoffAnswer(rec, page, said, results) {
    const h = rec.handoff;
    const redo = { ...newVerify(), fresh: true, opens: rec.verify.opens, decided: rec.verify.decided };
    if (page.kind === 'host') {
        const words = said.next !== 'agree';
        // 前のページに書いた言葉にまだ応えていなければ、検証に戻っても応えてもらう（D10）
        return words || results ? { stage: 'verify', verify: { ...redo, reply: words || Boolean(h.reply) }, handoff: undefined } : { stage: 'handoff', handoff: { ...h, step: 'check' } };
    }
    // 言葉を書いてページがもう一度出るときも、検証し直すことを覚えておく。結果は次のページには出ないので、ここで忘れると、そのまま渡る
    const swapped = h.swapped || Boolean(results) || page.questions.some((q) => (said.choices[q.id] || {}).choice === 0);
    if (said.next !== 'agree') return { stage: 'handoff', handoff: { ...h, step: 'check', reply: true, swapped } };
    if (swapped) return { stage: 'verify', verify: redo, handoff: undefined };
    return { stage: 'handoff', handoff: { ...h, step: 'write' } };
}

// ---- 書いたあと（daemon） ----

/**
 * 書いた結果で、次を決める（D9・D40）。書けなかった回では回の番号を進めない（「いまはやらない」に外したものを、書き直すたびに出し直さないため）。
 * @param {object} rec
 * @param {{done?:boolean, moved?:boolean, bad?:string, error?:string, at:number}} ev
 * @returns {object} 変わる欄
 */
function handoffWrote(rec, ev) {
    const h = rec.handoff;
    const idle = { startedAt: null, aiAt: ev.at };
    if (ev.done) return { ...idle, turn: 'done', stopped: null, doneAt: ev.at, handoff: { ...h, error: '', nextAt: null } };
    // 書けなかった回数は残す。落ちているあいだに確かめ直すたびに、人間の番が消えないように
    if (ev.moved) return { ...idle, turn: 'ai', stopped: null, tries: 0, problems: [], run: rec.run + 1, handoff: { ...h, step: 'check', error: '', nextAt: null } };
    // くり返しても同じ失敗は、自動では書き直さない
    if (ev.bad) return { ...idle, turn: 'human', stopped: { at: ev.at, reason: str(ev.bad).slice(0, MAX_TEXT) }, handoff: { ...h, error: '', nextAt: null } };
    const fails = h.fails + 1;
    const error = (str(ev.error) || '理由は分かりません').slice(0, MAX_TEXT);
    const over = fails >= RETRY_GAPS_MS.length;
    return { ...idle, turn: over ? 'human' : 'ai', stopped: over ? { at: ev.at, reason: error } : null,
        handoff: { ...h, fails, error, nextAt: ev.at + RETRY_GAPS_MS[Math.min(fails, RETRY_GAPS_MS.length) - 1] } };
}

/** 日本の日付（YYYY-MM-DD） */
const dayOf = (at) => new Date(at + 9 * 3600_000).toISOString().slice(0, 10);

/** 渡す段の、いまの様子の文 */
function handoffNote(rec, o) {
    const h = rec.handoff;
    const passed = rec.verify && rec.verify.result ? passedLine(rec.verify) : '検証が全部合格しました。';
    if (rec.turn === 'done') return `設計は完了しました。実装に渡しました${rec.doneAt ? `（${dayOf(rec.doneAt)}）` : ''}。${passed}このあとの進み具合は、#${rec.epic} と「EPIC の流れ」で見られます。`;
    const hold = handoffHold(rec);
    if (hold) return `${passed}${hold}`;
    if (rec.stopped) {
        if (h && h.nextAt) return `GitHub に書けませんでした（${h.fails} 回め）。${rec.stopped.reason}。書けるようになったら、自動で渡します。すぐに試すなら「もう一度頼む」を押してください。`;
        return `autopilot に渡せませんでした。${rec.stopped.reason}`;
    }
    if (rec.turn === 'human') return rec.draft ? '公開しないことかもしれない言葉があるので、まだ渡していません。' : `${passed}もう一度頼むと、autopilot に渡します。`;
    const write = h && h.step === 'write';
    if (rec.startedAt) return write ? 'AI が autopilot に渡しています。' : `${passed}AI が、渡す前に、書く文とほかの設計を確かめています。`;
    if (write && h.fails && h.nextAt > o.now) return `GitHub に書けませんでした（${h.fails} 回め）。${Math.ceil((h.nextAt - o.now) / 60_000)} 分ほどあとに、自動でもう一度書きます。${o.paused ? 'いまは autopilot を一時停止しているので、再開してからになります。' : ''}`;
    return `${passed}${o.paused ? 'autopilot を再開すると、自動で渡します。' : o.wait || 'AI の手が空くと、自動で渡します。'}`;
}

module.exports = {
    PRIVATE_KINDS, RETRY_GAPS_MS, CHECK_FRESH_MS, newHandoff, isHandoff, handoffHold, writeDue, newSections, composeBody, bodyPlan, bodyKey, handoffWork, handoffAnswer, handoffWrote, handoffNote, dayOf,
};
