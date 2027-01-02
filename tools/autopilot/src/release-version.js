'use strict';
// SPDX-License-Identifier: MIT
/**
 * release-version.js — 版が変わったとき、どの観点を見直すかの判断の純粋関数（#6078・EPIC #6006 の B5・B6・D6〜D14・D28・D36）。
 *
 * 版は topic → develop の PR の先頭の commit（頭 7 桁）。撮った絵の版・「見ている版」・全部 OK の目印の head と同じもの。
 * 観点ごとの「- 関わるファイル: 」の行と、版と版のあいだに変わったファイルを突き合わせる。画面・受け口・次の回への引き継ぎが、
 * 同じ {@link touchedPoints} を使う（決め方を 2 つ持たない）。決められないものは、見直す側に入れる。
 * EPIC だけの作りにしない（Issue の番号・観点・版があれば使える）。I/O・時計を持ち込まない。git は release-version-io.js。
 */
const { isAutopilotMarkerComment } = require('./phases');

const VERSION_RE = /^[0-9a-f]{7,40}$/;
const shortVersion = (v) => (typeof v === 'string' && VERSION_RE.test(v) ? v.slice(0, 7) : null);
const sameVersion = (a, b) => Boolean(shortVersion(a)) && shortVersion(a) === shortVersion(b);

/** ファイルの書き方として読めるか。`なし`・`x.{js,jsx}`・文は読めない（どのファイルにも当たらず、黙って見直さない側に倒れる） */
const readable = (p) => /[/.]/.test(p) && !/[{}[\]?!（）\s]/.test(p);

/**
 * 観点の「- 関わるファイル: 」の行から、書き方の一覧を取る。バッククォートで囲んだもの（無ければ、区切りで分けたもの）。
 * 読めない書き方が 1 つでもあれば空にして、行が無いのと同じに扱う（決められないものは見直す側・e3）。
 */
function filePatterns(text) {
    const s = String(text || '');
    const quoted = [...s.matchAll(/`([^`]{1,300})`/g)].map((m) => m[1]);
    const list = (quoted.length ? quoted : s.split(/[・,、\s]+/)).map((x) => x.trim().replace(/^\.?\//, '')).filter(Boolean);
    return list.every(readable) ? list : [];
}

/** 1 つのフォルダ・ファイルの名前に当たるか。`*` は、その名前の中だけ。書かれた文から正規表現を組み立てない */
function matchesName(pattern, name) {
    const parts = pattern.split('*');
    if (parts.length === 1) return pattern === name;
    const last = parts.pop();
    const first = parts.shift();
    if (!name.startsWith(first) || name.length < first.length + last.length || !name.endsWith(last)) return false;
    let at = first.length;
    for (const p of parts) {
        const i = name.indexOf(p, at);
        if (i < 0) return false;
        at = i + p.length;
    }
    return at <= name.length - last.length;
}

/** ファイルが書き方に当たるか。フォルダだけを書いたものは、その中の全部に当たる。`**` はフォルダをいくつでもまたぐ */
function matchesFile(pattern, file) {
    const ps = pattern.split('/').filter(Boolean);
    const fs = file.split('/');
    const walk = (i, j) => {
        if (i === ps.length) return true;
        if (ps[i] === '**') {
            if (i === ps.length - 1) return j < fs.length;
            for (let k = j; k < fs.length; k++) if (walk(i + 1, k)) return true;
            return false;
        }
        return j < fs.length && matchesName(ps[i], fs[j]) && walk(i + 1, j + 1);
    };
    return ps.length > 0 && walk(0, 0);
}

/** 画面の動きを変えないファイル（文書・テスト・画面の確かめのスクリプト・AI への決まり・CI）。観点が名指ししていれば、そちらが勝つ */
function isQuietFile(file) {
    const dirs = file.split('/');
    const name = dirs.pop();
    return ['docs', '.claude', '.github'].includes(dirs[0]) || file.startsWith('tools/playwright-verify/') || dirs.some((d) => ['test', 'tests', '__tests__'].includes(d))
        || name.endsWith('.md') || /\.test\.[a-z]+$/.test(name) || ['.prettierignore', '.gitignore', '.eslintrc.js'].includes(name);
}

/**
 * 変わったファイルを、topic の変更と、develop を取りこんだだけの変更に分ける。
 * develop の変更は develop の側で確かめてあるので、観点のファイルに当たらなければ見直さない（毎回、全部が戻るのを防ぐ）。
 * @param {string[]} files 版と版のあいだで変わったファイル
 * @param {Set<string>} ownBefore 前の版で、topic が develop から変えていたファイル
 * @param {Set<string>} ownAfter いまの版で、同じもの。前だけにあるもの（元に戻した）も topic の変更（D14）
 * @returns {{own:string[], develop:string[]}}
 */
function splitChange(files, ownBefore, ownAfter) {
    const mine = (f) => ownBefore.has(f) || ownAfter.has(f);
    return { own: files.filter(mine), develop: files.filter((f) => !mine(f)) };
}

/** 差分の、足した行と消した行だけ（行番号と commit の印は、前に何かが入ると変わるので比べない）。画像などは commit の印で比べる */
function patchLines(diff) {
    const lines = String(diff).split('\n');
    return lines.filter((l) => (lines.some((x) => x.startsWith('Binary files ')) ? l.startsWith('index ') : /^[+-]/.test(l))).join('\n');
}

/**
 * 変わった所に関わる観点。
 * - どれかの観点のファイルに当たる → その観点
 * - 画面に出ない文書・テスト → どれにも関わらない
 * - どの観点にも当たらない topic の変更・変えたファイルが分からない → 全部（決められない・e3）
 * - 「関わるファイル」の行が無い観点 → 画面に出る変更があれば、見直す
 * @param {Array<{id:string, files?:string}>} points
 * @param {{own:string[], develop:string[]}|null} change null は、変えたファイルが分からない
 * @returns {{ids:string[], unknown:string[]}} unknown は、どの観点にも当たらなかった topic の変更
 */
function touchedPoints(points, change) {
    if (!change) return { ids: points.map((p) => p.id), unknown: [] };
    const list = points.map((p) => ({ id: p.id, patterns: filePatterns(p.files) }));
    const hit = new Set();
    const unknown = [];
    const loud = (f) => !isQuietFile(f);
    const all = [...change.own, ...change.develop];
    for (const f of all) {
        const to = list.filter((p) => p.patterns.some((x) => matchesFile(x, f)));
        to.forEach((p) => hit.add(p.id));
        if (!to.length && loud(f) && change.own.includes(f)) unknown.push(f);
    }
    if (all.some(loud)) list.filter((p) => !p.patterns.length).forEach((p) => hit.add(p.id));
    return { ids: points.filter((p) => unknown.length || hit.has(p.id)).map((p) => p.id), unknown };
}

/** 「- 関わるファイル: 」の行が無い・読めない観点の番号（書く前に、空になることを確かめる） */
const pointsWithoutFiles = (points) => points.filter((p) => !filePatterns(p.files).length).map((p) => p.id);

const pointList = (s) => s.split(',').filter((x) => /^R\d{1,3}$/.test(x));
const byNumber = (a, b) => Number(a.slice(1)) - Number(b.slice(1));
/** 確かめ直しの頼み（daemon だけが書く）と、済んだ目印（確かめた AI が書く） */
const recheckMarker = ({ round, from, to, points }) => `<!-- autopilot-release-recheck round=${round} from=${shortVersion(from)} to=${shortVersion(to)} points=${points.join(',')} -->`;
const recheckedMarker = ({ round, to }) => `<!-- autopilot-release-rechecked round=${round} to=${shortVersion(to)} -->`;
const RECHECK_RE = /^<!-- autopilot-release-recheck round=(\d+) from=([0-9a-f]{7}) to=([0-9a-f]{7}) points=([R\d,]+) -->/;
const RECHECKED_RE = /^<!-- autopilot-release-rechecked round=(\d+) to=([0-9a-f]{7}) -->/;

/**
 * まだ済んでいない確かめ直し。済む前にまた変わったら、観点を合わせる。
 * @param {object[]} comments Issue の会話（autopilot の目印だけを読む）
 * @param {number} round
 * @returns {{round:number, from:string, to:string, points:string[]}|null}
 */
function pendingRecheck(comments, round) {
    let open = [];
    for (const c of comments || []) {
        if (!isAutopilotMarkerComment(c)) continue;
        const body = String(c.body || '');
        const m = body.match(RECHECK_RE);
        if (m && Number(m[1]) === round) open.push({ from: m[2], to: m[3], points: pointList(m[4]) });
        const d = body.match(RECHECKED_RE);
        if (d && Number(d[1]) === round) open = open.slice(open.map((x) => x.to).lastIndexOf(d[2]) + 1);
    }
    if (!open.length) return null;
    return { round, from: open[0].from, to: open[open.length - 1].to, points: [...new Set(open.flatMap((x) => x.points))].sort(byNumber) };
}

/**
 * 前の人間の回の答えを、観点（題）ごとにいちばん新しいものだけにする。答えたときの版と、関わるファイルが付く。
 * @returns {Array<{round:number, id:string, title:string, verdict:string, resolved:boolean, unverified?:boolean, version?:string, files?:string}>}
 */
function priorAnswers(comments, round) {
    // release-check.js が、この部品（段の決め方）を読み込むので、ここで読む
    const { previousHumanAnswers } = require('./release-check');
    const out = new Map();
    for (const p of previousHumanAnswers(comments, round).points) out.set(titleKey(p.title) || `${p.round}:${p.id}`, p);
    return [...out.values()];
}
const titleKey = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const versionsOf = (prior) => [...new Set(prior.map((p) => p.version).filter(Boolean))];

/**
 * 次の回へ、前の答えを引き継いでよいか（B6）。「よい」で、変わった所に関わらないものだけ。人間が「解決済み」にしたものは、いつも引き継ぐ。
 * @param {object[]} prior {@link priorAnswers}
 * @param {Object<string, object|null>} changes 答えた版 → いまの版までの変更（無い・null は分からない）
 * @returns {Array<object & {carry:boolean, why:string}>}
 */
function carryPlan(prior, changes) {
    return prior.map((p) => {
        const say = (carry, why) => ({ ...p, carry, why });
        if (p.resolved) return say(true, '人間が解決済みにした');
        if (p.verdict !== 'ok') return say(false, '［気になる］だった');
        if (p.unverified) return say(false, '「今回は確かめない」だった');
        if (!p.version) return say(false, '答えたときの版が分からない');
        const change = changes[p.version] || null;
        if (!change) return say(false, '変えたファイルが分からない');
        const t = touchedPoints(prior.map((x, i) => ({ id: `R${i + 1}`, files: x.files })), change);
        if (!t.ids.includes(`R${prior.indexOf(p) + 1}`)) return say(true, '変わった所に関わらない');
        return say(false, t.unknown.length ? `どの観点に関わるか決められない変更がある（${t.unknown.slice(0, 3).join('・')}）` : '関わる所が変わった');
    });
}

/**
 * 画面の帯に出す知らせ。
 * @param {{from:string, to:string, points:string[], reset?:string[], words?:string[]}} c reset は選んだ答えを戻した観点、words は印か言葉が残っている観点
 * @param {{sent:boolean}} o sent は、見直す観点に、前に答えを送ってあるか。送っていなければ「もう一度」と言わない（D36）
 * @returns {string}
 */
function changeText(c, { sent }) {
    // 行って戻った版（D14）は、矢印で書くと変わっていないように見える
    const span = c.from === c.to ? `（いまは ${c.to}）` : `（${c.from} → ${c.to}）`;
    const ids = c.points.join('・');
    if (!c.points.length) return `版が変わりました${span}。答えに関わる所は変わっていないので、見直すものはありません。`;
    if (sent) return `答えたあとで、関わる所が変わりました${span}。${ids} だけ、もう一度見てください。`;
    const reset = c.points.filter((id) => (c.reset || []).includes(id));
    const words = c.points.filter((id) => (c.words || []).includes(id));
    return [`版が変わりました${span}。`, reset.length < c.points.length ? `${ids} に関わる所が変わりました。` : '', reset.length ? `${reset.join('・')} の選んだ答えを戻しました。` : '',
        words.length ? `${words.join('・')} の印と言葉は残しています。` : '', 'いまの画面を見て、選んでください。'].join('');
}

/** 確かめ直しを頼むコメント */
function recheckComment(p) {
    return [recheckMarker(p), `🔁 人間の確認のあいだに、版が変わりました（${shortVersion(p.from)} → ${shortVersion(p.to)}）。${p.points.join('・')} に関わるので、AI が確かめて、画面を撮り直します。`,
        '', '済むまで、答える所は閉じています。書きかけの印と言葉は残っています。'].join('\n');
}

/**
 * 板の行から、確認の版を見る PR（topic → develop）を選ぶ（#6142）。EPIC を閉じない PR なので `prs` には出ず、daemon が覚えた番号で読んだ
 * `topicPr` を先に見る。マージされずに閉じたものは使わない。
 * @param {object} item 板の行
 * @returns {{number:number, state?:(string|null), head?:string}|null} 分からなければ null
 */
function topicPrOf(item) {
    const own = item.topicPr;
    if (own && own.state !== 'CLOSED') return own;
    return (item.prs || []).find((p) => p && p.state === 'OPEN') || (item.releaseMerge && item.releaseMerge.pr ? { number: item.releaseMerge.pr } : null);
}

/** 板で読めた、いまの版（開いている PR の先頭の commit）。分からなければ null */
function boardHead(item) {
    const pr = topicPrOf(item);
    return (pr && pr.state === 'OPEN' && pr.head) || null;
}

module.exports = {
    topicPrOf, boardHead,
    shortVersion, sameVersion, filePatterns, matchesFile, isQuietFile, splitChange, patchLines, touchedPoints, pointsWithoutFiles,
    recheckMarker, recheckedMarker, pendingRecheck, recheckComment, priorAnswers, versionsOf, carryPlan, changeText,
};
