'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-view.js — モニターの中で開く確認の画面（#6075・EPIC #6006 の B1・B2）の判断の純粋関数。
 *
 * 画面の形は確認ページのテンプレート（templates/release-check/template.html）と同じものを使い、ここでは
 * 「観点ごとに、どの絵を並べるか・無いときに何と書くか」だけを決めて、データの `monitor` に載せる。
 * Issue の番号・観点・絵を渡せば作れる形にしてある（EPIC を作らない PR でも使うため）。
 * I/O・時計を持ち込まない。絵の置き場は release-shots-io.js、HTTP は release-view-http.js。
 */

const { shortVersion, sameVersion, changeText } = require('./release-version');
const { claudeHref } = require('./monitor-inbox');

/** 合意した絵の名前。フォルダの区切りを許さない（本文に書かれたパスを、そのまま開かないため） */
const PICTURE_NAME_RE = /^[A-Za-z0-9][\w.-]{0,79}\.(?:png|jpg|jpeg|webp)$/i;
/** 版（commit の頭 7 桁にそろえる。書く人によって長さが違うと、同じ版が 2 つに分かれる） */
const SHOT_VERSION_RE = /^[0-9a-f]{7}$/;
const SHOT_FILE_RE = /^(R\d{1,3})-[0-9a-f]{12}\.(?:png|jpg|webp)$/;
/** 板に無い EPIC の絵を残しておく日数（autopilot が止まっているあいだに閉じて、板から外れたもの） */
const SHOT_ORPHAN_DAYS = 30;

const isPictureName = (s) => PICTURE_NAME_RE.test(s) && !s.includes('..');

/**
 * 文の中の絵の名前。バッククォートで囲んだもの（無ければ、区切りで分けたもの）を読む。`screens/` は決まった置き場なので外す。
 * @param {string} text
 * @returns {string[]}
 */
function pictureTokens(text) {
    const s = String(text || '');
    const quoted = [...s.matchAll(/`([^`]{1,120})`/g)].map((m) => m[1]);
    return (quoted.length ? quoted : s.split(/[・,、\s]+/)).map((x) => x.trim().replace(/^screens\//, '')).filter(Boolean);
}

/**
 * Issue の本文の「## 合意した画面の絵」の表から、絵の名前と説明を取る。
 * @param {string} body
 * @returns {Array<{name:string, caption:string}>}
 */
function parseAgreedPictures(body) {
    const out = [];
    let inside = false;
    for (const raw of String(body || '').split('\n')) {
        const line = raw.trim();
        if (line.startsWith('## ')) { inside = line.slice(3).trim().startsWith('合意した画面の絵'); continue; }
        if (!inside || !line.startsWith('|')) continue;
        const cells = line.split('|').slice(1).map((c) => c.trim());
        for (const name of pictureTokens(cells[0]).filter(isPictureName)) {
            if (!out.some((p) => p.name === name)) out.push({ name, caption: (cells[1] || '').slice(0, 200) });
        }
    }
    return out;
}

/**
 * 観点の合意した絵。観点の「- 合意した絵: 」の行が指し、本文の表にあり、置き場にファイルがあるものだけを出す。
 * 無いときは、その訳と、何を見ればよいかの文を必ず付ける（D17）。
 * @param {object} point release-page.js の観点（agreed / look / ok / do / title）
 * @param {Array<{name:string, caption:string}>|null} pictures 本文の表（null は本文を読めなかった）
 * @param {function(string):boolean} hasPicture 置き場にあるか
 * @returns {{shots:Array<{name:string, caption:string}>, why:string, look:string}}
 */
function agreedOf(point, pictures, hasPicture) {
    const want = pictureTokens(point.agreed);
    const shots = [];
    const why = [];
    if (!want.length) why.push('合意した絵は無い');
    else if (!pictures) why.push('合意した絵は、いま読めません（GitHub から Issue の本文を読めなかった）');
    else {
        for (const name of want) {
            const hit = pictures.find((p) => p.name === name);
            if (!hit) why.push(`合意した絵 ${name.slice(0, 80)} は、Issue の本文の「合意した画面の絵」の表に無い`);
            else if (!hasPicture(name)) why.push(`合意した絵 ${name} が見つかりません`);
            else shots.push({ ...hit });
        }
    }
    return { shots, why: why.join('。'), look: shots.length ? '' : point.look || point.ok || point.do || point.title || '' };
}

/**
 * 観点のいまの画面。いちばん新しく撮った版のものだけを出し、撮った版を付ける（変更に関わらない観点は前の版のまま・D9）。
 * 観点の番号は回ごとに振り直すことがあるので、ほかの回の絵は混ぜない。OK を引き継いだ観点だけは、引き継いだ回の絵を使う。
 * @param {object} point
 * @param {object[]} records release-shots-io.js の listShots
 * @param {number} round
 * @returns {{shots:Array<{file:string, caption:string, round:number, version:string}>, version:(string|null), why:string}}
 */
function nowOf(point, records, round) {
    const mine = (records || []).filter((r) => r.point === point.id);
    let list = mine.filter((r) => r.round === round);
    if (!list.length && Number.isInteger(point.carriedFrom)) {
        const then = (((point.before || {}).trail || []).find((x) => x.round === point.carriedFrom) || point).id; // 番号は回ごとに振り直すので、そのときの番号で探す
        list = (records || []).filter((r) => r.point === then && r.round === point.carriedFrom);
    }
    if (!list.length) return { shots: [], version: null, why: 'まだ撮れていません（AI が、この観点の画面をまだ置いていない）' };
    return latestOf(list);
}

/** 見る点の題を、絵に付けて残す形にする。探す側も同じものを通す（長い題は切って残すので、そのまま比べると見つからない） */
const shotTitle = (title) => String(title || '').trim().slice(0, 400);

/** 撮ったもののうち、いちばん新しい版の絵 */
function latestOf(list) {
    const last = list.reduce((a, r) => (r.takenAt > a.takenAt ? r : a));
    const same = list.filter((r) => r.version === last.version && r.round === last.round);
    const shots = same.filter((r) => r.file).sort((a, b) => a.takenAt - b.takenAt)
        .map((r) => ({ file: r.file, caption: r.caption, round: r.round, version: r.version }));
    const missing = same.find((r) => r.missing);
    return { shots, version: last.version, why: shots.length ? '' : `まだ撮れていません（${missing ? missing.missing : '訳は書かれていない'}）` };
}

/**
 * 直す前の画面（#6079）。人間がいちばん最近に答えたときに見ていた絵で、答えたあとに撮ったものは使わない（D10・D42）。
 * @param {object} point before は release-page.js が付ける `{round, id, verdict, version, at, trail:[{round, id}]}`
 * @param {object[]} records
 * @returns {{shots:object[], version:(string|null), why:string}|null} まだ 1 度も答えていない観点は null（D36）
 */
function beforeOf(point, records) {
    const b = point.before;
    if (!b) return null;
    // 引き継いだ回には絵を置かないので、あれば前の回へさかのぼる
    for (const t of [...(b.trail || [])].filter((x) => x.round <= b.round).reverse()) {
        const list = (records || []).filter((r) => r.round === t.round && r.point === t.id && (!b.at || r.takenAt <= b.at));
        if (list.length) return latestOf(list);
    }
    return { shots: [], version: b.version || null, why: '答えたときの画面は、残っていません' };
}

/** いちばん新しい人間の言葉への返事（やりとりは release-reply.js の talkOf）。言葉が無ければ null */
function lastReply(talk) {
    const from = (talk || []).map((e) => e.who).lastIndexOf('human');
    if (from < 0) return null;
    const after = talk.slice(from + 1);
    return { kind: (after.find((e) => e.who === 'ai' && e.kind !== 'left') || { kind: 'none' }).kind, left: after.some((e) => e.kind === 'left') };
}

/**
 * 前に答えた言葉への返事。答えたあとの画面を出しているあいだは、やりとりにこの回の言葉と返事も入っている。それで決めると、
 * 「直す」と返しただけで、まだ直していない観点に「直した所」と出る。
 */
const replyBefore = (point, talk) => lastReply((talk || []).filter((e) => e.round <= point.before.round));

/** 同じ絵か。ファイル名が中身の sha256 なので、名前で比べる（観点の番号は回で変わるので除く） */
const pictureKeys = (x) => x.shots.map((s) => s.file.slice(s.file.indexOf('-'))).sort().join(' ');

/**
 * 観点に並べる絵と、題の横の印。
 * 直したものは、いつも直す前と直したあとを並べる（画面が同じなら、そう書く・D42）。ほかは、絵が変わったときだけ並べる
 * （直さないものに、変わっていない絵を 2 枚出さない・D35）。
 * @param {object} point
 * @param {object[]} records
 * @param {number} round
 * @param {object[]} [talk]
 * @returns {{now:object, before:(object|null), chip:string, fixed:boolean, unchanged:boolean}}
 */
function pairFor(point, records, round, talk) {
    return pairWith(point, nowOf(point, records, round), Number.isInteger(point.carriedFrom) ? null : beforeOf(point, records), talk);
}

/** 選んだ 2 つの画面の並べ方と、題の横の印（小さな PR は、絵を題で選んでここに渡す・#6119） */
function pairWith(point, now, before, talk) {
    if (!before) return { now, before: null, chip: '', fixed: false, unchanged: false };
    const r = point.before.verdict === 'ng' ? replyBefore(point, talk) : null;
    const fixed = Boolean(r && r.kind === 'fix');
    const same = Boolean(now.shots.length && before.shots.length) && pictureKeys(now) === pictureKeys(before);
    const changed = Boolean(now.shots.length && before.shots.length) && !same;
    return {
        // 直さないものは撮り直さないことがある。そのときは、答えたときの絵を、撮った版を付けて出す。
        // ほかの観点と、撮れていない訳を置いた観点（version がある）では、古い絵を「いまの画面」に見せない（D17）
        now: r && ['keep', 'later'].includes(r.kind) && !now.version && before.shots.length ? before : now,
        before: fixed || changed ? before : null,
        chip: !fixed ? 'もう一度見る' : r.left ? 'まだ直っていない所がある' : '直した所',
        fixed, unchanged: fixed && same,
    };
}

/**
 * 人間の番に戻ったときの帯の文。前の回に［気になる］があったときだけ。
 * @param {Array<{id:string, before:(object|null), carriedFrom:(number|null)}>} points
 * @param {Object<string, object[]>} talks 観点ごとのやりとり
 * @returns {string|null}
 */
function backText(points, talks) {
    const open = points.filter((p) => !Number.isInteger(p.carriedFrom));
    const was = (v) => open.filter((p) => p.before && p.before.verdict === v);
    const ng = was('ng').map((p) => ({ id: p.id, r: replyBefore(p, talks[p.id]) || { kind: 'none' } }));
    if (!ng.length) return null;
    const pick = (f) => ng.filter(f).map((x) => x.id).join('・');
    const names = (list) => list.map((p) => p.id).join('・');
    const say = (ids, text) => (ids ? text(ids) : '');
    return [
        say(pick((x) => x.r.kind === 'fix' && !x.r.left), (s) => `${s} を直しました。`),
        say(pick((x) => x.r.kind === 'fix' && x.r.left), (s) => `${s} には、まだ直っていない所があります。`),
        say(pick((x) => ['keep', 'later'].includes(x.r.kind)), (s) => `${s} は直していません（わけは、${s} のやりとりにあります）。`),
        say(pick((x) => x.r.kind === 'none'), (s) => `${s} には、まだ返事がありません。`),
        say(names(was('ok')), (s) => `${s} は、関わる所が変わりました。`),
        say(names(open.filter((p) => !p.before)), (s) => `${s} は、新しい観点です。`),
        `${names(open)} ${open.length < points.length ? 'だけ' : 'を'}、もう一度見てください。`,
    ].join('');
}

/**
 * 画面の上に出す、版が変わった知らせ。人間の番のあいだに変わったもの（note）が先。無ければ、前の回の答えのあとで変わったもの。
 * @param {object} data draftReleasePageData
 * @param {{from:string, to:string, points:string[]}|null} note release-version-io.js の覚え
 * @param {string|null} head
 * @returns {{from:string, to:string, points:string[], text:string}|null}
 */
function changeOf(data, note, head) {
    const active = data.points.filter((p) => !Number.isInteger(p.carriedFrom));
    const say = (c, sent) => ({ ...c, text: changeText(c, { sent }) });
    if (note) {
        const now = { ...note, points: note.points.filter((id) => data.points.some((p) => p.id === id)) };
        return say(now, now.points.some((id) => (data.points.find((p) => p.id === id) || {}).before));
    }
    const again = active.filter((p) => p.before && p.before.version);
    const from = again.length && again.reduce((a, p) => (p.before.round > a.before.round ? p : a)).before.version;
    return from && shortVersion(head) && !sameVersion(from, head) ? say({ from, to: shortVersion(head), points: again.map((p) => p.id) }, true) : null;
}

/**
 * 確認ページのデータに、モニターの中で出すための分（`monitor`）を足す。
 * @param {object} p `{data, issue, pictures, records, hasPicture, head, turn, answers, kept, pageUrl, theme}`。data は release-page.js の draftReleasePageData、
 *   turn は release-turn.js の番、answers は release-draft.js の visibleAnswers、
 *   kept はもう届いた答えで「よい」だった観点の番号、marks は印の決まり（release-marks.js の MARK_RULES）、textMax は 1 つの欄に置いておける長さ、
 *   sendMax は決定待ちの欄ごとの送れる長さ（release-draft.js の SEND_MAX）、
 *   talk は release-reply.js の talkOf、approve は release-approve.js の approveOf（「認める」のときだけ）、leftover は送っていない書きかけの文
 * @returns {object}
 */
function releaseViewData(p) {
    const src = (q) => '/release-check/shot?' + new URLSearchParams({ issue: String(p.issue), ...q }).toString();
    const shotSrc = (s) => src({ kind: 'now', round: String(s.round), version: s.version, file: s.file });
    const talks = p.talk || { points: {}, more: [], gone: [] };
    // 人間の言葉に、印を付けた絵を添える。もう無い絵は src を null にする（画面が「残っていません」と書く）
    const talkLine = (e) => {
        if (e.who !== 'human') return e;
        const byShot = new Map();
        for (const m of e.marks) {
            const key = `${m.round}/${m.version}/${m.file}`;
            const there = (p.records || []).find((r) => r.file && `${r.round}/${r.version}/${r.file}` === key);
            if (!byShot.has(key)) byShot.set(key, { src: there ? shotSrc(m) : null, caption: there ? there.caption : '', version: m.version, pins: [] });
            byShot.get(key).pins.push({ n: m.n, x: m.x, y: m.y });
        }
        return { who: e.who, round: e.round, text: e.text, version: e.version, wordsFrom: e.wordsFrom, marks: e.marks.length, shots: [...byShot.values()] };
    };
    const points = {};
    for (const pt of p.data.points) {
        const a = agreedOf(pt, p.pictures, p.hasPicture);
        const pair = pairFor(pt, p.records, p.data.round, talks.points[pt.id]);
        const n = pair.now;
        points[pt.id] = {
            chip: pair.chip, fixed: pair.fixed, unchanged: pair.unchanged, talk: (talks.points[pt.id] || []).map(talkLine),
            // file を渡さない（印は、いまの画面だけに付く）
            before: pair.before && { ...pair.before, shots: pair.before.shots.map((s) => ({ src: shotSrc(s), caption: s.caption, round: s.round, version: s.version })) },
            agreed: { ...a, shots: a.shots.map((s) => ({ src: src({ kind: 'agreed', file: s.name }), caption: s.caption })) },
            now: { ...n, shots: n.shots.map((s) => ({ src: shotSrc(s), caption: s.caption, round: s.round, version: s.version, file: s.file })) },
        };
    }
    const back = p.note ? null : backText(p.data.points, talks.points);
    return {
        ...p.data,
        monitor: {
            version: shortVersion(p.head), change: back ? { text: back } : changeOf(p.data, p.note, p.head),
            more: talks.more.map(talkLine), gone: talks.gone.map((g) => ({ title: g.title, talk: g.talk.map(talkLine) })),
            theme: p.theme === 'dark' || p.theme === 'light' ? p.theme : null,
            turn: p.turn, answers: p.answers || null, kept: p.kept || [], pageUrl: claudeHref(p.pageUrl) === '#' ? null : p.pageUrl, points, marks: p.marks || null, textMax: p.textMax || null, sendMax: p.sendMax || null,
            approve: p.approve || null, leftover: p.leftover || '',
        },
    };
}

/**
 * 消してよい絵の置き場。閉じた Issue のものと、板に無くなって 30 日たったもの。
 * @param {Array<{issue:number, at:number}>} dirs at は最後に変わった時刻（ms）
 * @param {object[]} items board の items（読めたときだけ呼ぶ）
 * @param {number} now ms
 * @returns {number[]}
 */
function shotDirsToDrop(dirs, items, now) {
    return dirs.filter((d) => {
        const it = (items || []).find((x) => x && x.issue === d.issue);
        return it ? it.status === 'Close' || it.status === 'Done' : now - d.at > SHOT_ORPHAN_DAYS * 86400000;
    }).map((d) => d.issue);
}

module.exports = {
    isPictureName, SHOT_VERSION_RE, SHOT_FILE_RE, parseAgreedPictures, agreedOf, shotTitle, latestOf, nowOf, beforeOf, lastReply, pairFor, pairWith, backText, changeOf, releaseViewData, shotDirsToDrop,
};
