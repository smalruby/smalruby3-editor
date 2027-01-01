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
    if (!list.length && Number.isInteger(point.carriedFrom)) list = mine.filter((r) => r.round === point.carriedFrom);
    if (!list.length) return { shots: [], version: null, why: 'まだ撮れていません（AI が、この観点の画面をまだ置いていない）' };
    const last = list.reduce((a, r) => (r.takenAt > a.takenAt ? r : a));
    const same = list.filter((r) => r.version === last.version && r.round === last.round);
    const shots = same.filter((r) => r.file).sort((a, b) => a.takenAt - b.takenAt)
        .map((r) => ({ file: r.file, caption: r.caption, round: r.round, version: r.version }));
    const missing = same.find((r) => r.missing);
    return { shots, version: last.version, why: shots.length ? '' : `まだ撮れていません（${missing ? missing.missing : '訳は書かれていない'}）` };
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
        const now = { from: note.from, to: note.to, points: note.points.filter((id) => data.points.some((p) => p.id === id)) };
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
 *   kept はもう届いた答えで「よい」だった観点の番号、marks は印の決まり（release-marks.js の MARK_RULES）
 * @returns {object}
 */
function releaseViewData(p) {
    const src = (q) => '/release-check/shot?' + new URLSearchParams({ issue: String(p.issue), ...q }).toString();
    const points = {};
    for (const pt of p.data.points) {
        const a = agreedOf(pt, p.pictures, p.hasPicture);
        const n = nowOf(pt, p.records, p.data.round);
        points[pt.id] = {
            agreed: { ...a, shots: a.shots.map((s) => ({ src: src({ kind: 'agreed', file: s.name }), caption: s.caption })) },
            now: { ...n, shots: n.shots.map((s) => ({ src: src({ kind: 'now', round: String(s.round), version: s.version, file: s.file }), caption: s.caption, round: s.round, version: s.version, file: s.file })) },
        };
    }
    return {
        ...p.data,
        monitor: {
            version: shortVersion(p.head), change: changeOf(p.data, p.note, p.head),
            theme: p.theme === 'dark' || p.theme === 'light' ? p.theme : null,
            turn: p.turn, answers: p.answers || null, kept: p.kept || [], pageUrl: p.pageUrl || null, points, marks: p.marks || null,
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
    isPictureName, SHOT_VERSION_RE, SHOT_FILE_RE, parseAgreedPictures, agreedOf, nowOf, changeOf, releaseViewData, shotDirsToDrop,
};
