'use strict';
/**
 * consultation.js — 人間に出す相談の評価の検査（純粋関数・#5319）。
 *
 * 人間に相談を出す前に、AI が評価を済ませる。評価の無い相談は、ここの検査で出せないようにする。出口は 3 つ:
 * - モニターの質問（`bin/autopilot-ask`・`POST /questions`）: phases.js の normalizeAskInput
 * - 結果の `followUps` の `mode:"ask"`: contract.js の validateFollowUps
 * - リリース確認の観点の相談: release-check.js の consultationProblems（確認ページの下書きを作る道具が呼ぶ）
 * 書き方の正は `docs/autopilot/README.md` の「相談の評価」。
 *
 * contract.js・phases.js・release-check.js から読まれるので、ここからそれらを読まない（循環する）。
 */

/** 相談 1 つに必ず書く欄。`key` は質問の JSON の `evaluation` のキー、`label` は観点の行とエラーの文に使う名前 */
const EVALUATION_FIELDS = Object.freeze([
    { key: 'teacher', label: '先生への影響' },
    { key: 'student', label: '生徒への影響' },
    { key: 'options', label: '案の評価' },
    { key: 'basis', label: 'おすすめの根拠' },
    { key: 'learned', label: '当たる学びと決まり' },
    { key: 'humanOnly', label: '人間にしか決められない理由' },
]);
/** おすすめが全部「このまま」だったときに、見直した結果を書く欄 */
const REVIEWED_LABEL = 'おすすめの見直し';

/** 文の欄の長さの下限。「影響なし」「まれ」だけの答えを、評価と数えない */
const MIN_TEXT = 10;
const MIN_OPTION_TEXT = 5;
const MAX_TEXT = 1000;
/** コメントの 1 行の上限（欄の名前の分を足す）。検査を通った評価を、人間に見せるところで切らない */
const MAX_EVALUATION_LINE = MAX_TEXT + 100;

/** 当たる学びと決まり: 文書の名前（docs/・.claude/・*.md）か「無い」 */
const LEARNED_RE = /docs\/|\.claude\/|\.md\b|^(無い|無し|ない|なし)/;
/** 作る側の都合の言葉。「まれ」は「含まれる」「生まれる」と読みちがえないよう、前後を見る */
const MAKER_RE = /ぶつか|競合|コンフリクト|手間|工数|範囲の?外|EPIC の外|本家のファイル|差分が(?:大き|増え)|(?:^|[\s、。（(はがもでくてり])まれ(?=$|[\s、。）)でなに])/;
/** 使う人のことを書いているか */
const USER_RE = /先生|生徒|授業|教室|利用者|子ども/;
/** おすすめが「いまのまま変えない」か（選択肢の名前で見る） */
const KEEP_RE = /このまま|そのまま|(?:いま|今)のまま|直さない|変えない|見送|何もしない|対応しない/;

/** 作業の頼み（`request`）で使える選択肢の key。案を選ばせる質問を、頼みと言って評価を飛ばせないようにする */
const REQUEST_OPTION_KEYS = Object.freeze(['done', 'cannot']);

function text(v) { return typeof v === 'string' ? v.trim() : ''; }

/**
 * 相談 1 つの評価の検査（純粋関数）。
 * @param {{keys:string[], recommended:(string|null), evaluation:object}} c keys は選択肢の key
 * @returns {string[]} 足りないこと（空なら出してよい）
 */
function evaluationProblems(c) {
    const e = c.evaluation || {};
    const keys = c.keys || [];
    const out = [];
    if (keys.length < 2) out.push('案が 2 つ以上要る（選べないなら相談ではない）');
    if (!c.recommended) out.push('AI のおすすめが無い');
    for (const { key, label } of EVALUATION_FIELDS) {
        if (key === 'options') {
            const missing = keys.filter((k) => text(e.options && e.options[k]).length < MIN_OPTION_TEXT);
            if (missing.length) out.push(`「${label}」が無い案がある: ${missing.join(', ')}`);
            const long = keys.filter((k) => text(e.options && e.options[k]).length > MAX_TEXT);
            if (long.length) out.push(`「${label}」が長すぎる（${MAX_TEXT} 字まで）: ${long.join(', ')}`);
            continue;
        }
        const v = text(e[key]);
        if (key === 'learned') {
            if (!LEARNED_RE.test(v)) out.push(`「${label}」に、当たる文書（docs/personas/README.md・docs/autopilot/learned/・.claude/rules/）と項目を書く。無ければ「無い」と書く`);
        } else if (v.length < MIN_TEXT) {
            out.push(`「${label}」が無いか短すぎる（${MIN_TEXT} 字以上。影響が無いなら、無いと言える理由を書く）`);
        }
        if (v.length > MAX_TEXT) out.push(`「${label}」が長すぎる（${MAX_TEXT} 字まで）`);
    }
    const basis = text(e.basis);
    if (MAKER_RE.test(basis) && !USER_RE.test(basis)) {
        out.push('「おすすめの根拠」が作る側の都合だけになっている。先生と生徒への影響から評価し直す');
    }
    return out;
}

/**
 * おすすめが全部「このまま」なのに、評価を見直していないときの知らせ（純粋関数）。1 度見直して結果を書けば通る。
 * @param {Array<{label:string, reviewed:*}>} list 相談ごとの、おすすめの案の名前と見直しの結果
 * @returns {string[]}
 */
function allKeepProblems(list) {
    if (!list.length || !list.every((x) => KEEP_RE.test(text(x.label)))) return [];
    if (list.some((x) => text(x.reviewed).length >= MIN_TEXT)) return [];
    return [`おすすめが全部「このまま」になっている。先生と生徒の場面から 1 度だけ評価を見直し、分かったことを「${REVIEWED_LABEL}」（evaluation.reviewed）に書く`];
}

/** おすすめの案の名前（{@link allKeepProblems} に渡す形） */
function recommendedOf(q) {
    const o = (q.options || []).find((x) => x.key === q.recommended);
    return { label: o ? o.label : '', reviewed: q.evaluation && q.evaluation.reviewed };
}

/**
 * 質問の一覧（形は contract.js の questionListErrors が確かめたもの）の評価の検査（純粋関数）。
 * `request`（人間にしかできない作業の頼み）の質問は、選択肢の key が done / cannot だけのときに限り、評価を求めない。
 * @param {object[]} questions
 * @param {{reviewAll?:boolean}} [opts] reviewAll=false なら全部「このまま」の検査を呼び出し元がまとめて行う
 * @returns {string[]}
 */
function questionEvaluationErrors(questions, opts = {}) {
    const errors = [];
    (questions || []).forEach((q, i) => {
        const at = `questions[${i}]`;
        if (q.request != null) {
            if (!text(q.request)) errors.push(`${at}.request must say why only a human can do it`);
            if (!q.options.every((o) => REQUEST_OPTION_KEYS.includes(o.key))) {
                errors.push(`${at}.request: 作業の頼みの選択肢の key は ${REQUEST_OPTION_KEYS.join(' / ')} だけ。案を選んでもらうなら evaluation を書く`);
            }
            return;
        }
        if (typeof q.evaluation !== 'object' || q.evaluation === null || Array.isArray(q.evaluation)) {
            errors.push(`${at}.evaluation が無い。相談の前に評価を済ませる（${EVALUATION_FIELDS.map((f) => `${f.key}=${f.label}`).join('・')}）`);
            return;
        }
        errors.push(...evaluationProblems({ keys: q.options.map((o) => o.key), recommended: q.recommended, evaluation: q.evaluation })
            .map((e) => `${at}.evaluation: ${e}`));
    });
    if (opts.reviewAll !== false) errors.push(...questionsAllKeepErrors(questions));
    return errors;
}

/**
 * 相談（作業の頼みを除く）のおすすめが全部「このまま」のときの検査（純粋関数）。
 * @param {object[]} questions
 * @returns {string[]}
 */
function questionsAllKeepErrors(questions) {
    return allKeepProblems((questions || []).filter((q) => q && q.request == null).map(recommendedOf));
}

/**
 * 質問の評価を、Issue のコメントの行にする（純粋関数）。評価が無ければ空。呼び出し元が伏せ字を通す
 * （{@link MAX_EVALUATION_LINE} まで切らない）。改行は空白にする（箇条書きと見出しを崩さないため）。
 * @param {object} q
 * @returns {string[]}
 */
function evaluationLines(q) {
    const e = q && q.evaluation;
    if (!e || typeof e !== 'object') return [];
    const oneLine = (v) => text(v).replace(/\s*\n\s*/g, ' ');
    const lines = [];
    for (const { key, label } of EVALUATION_FIELDS) {
        if (key === 'options') {
            lines.push(`- ${label}:`);
            for (const o of q.options || []) lines.push(`  - \`${o.key}\` ${oneLine(e.options && e.options[o.key])}`);
        } else {
            lines.push(`- ${label}: ${oneLine(e[key])}`);
        }
    }
    if (text(e.reviewed)) lines.push(`- ${REVIEWED_LABEL}: ${oneLine(e.reviewed)}`);
    return lines;
}

/** 観点の本文で、人間に選んでもらう行の頭 */
const ASK_LINE_RE = /^[-*]\s*(?:選んでほしいこと|決めてほしいこと|決めてください|人間の判断)/;
/** 頭の名前が違っても、おすすめの付いた案が並んでいれば相談とみなす */
const RECOMMENDED_OPTION_RE = /[(（][a-z][)）]\s*[（(]おすすめ/;
/** おすすめの付いた案が書いてあっても相談ではない行（決まったことの記録・出どころ） */
const RECORD_LINE_RE = /^[-*]\s*(?:決まったこと|出どころ|確かめた結果)/;

/** 評価の欄の行か（内部用） */
function isEvaluationLine(line) {
    const v = line.replace(/^[-*]\s*/, '');
    return v.startsWith(REVIEWED_LABEL) || EVALUATION_FIELDS.some((f) => v.startsWith(f.label));
}

/** 人間に選んでもらう項目か（内部用） */
function isAskItem(item) {
    if (ASK_LINE_RE.test(item)) return true;
    return RECOMMENDED_OPTION_RE.test(item) && !RECORD_LINE_RE.test(item) && !isEvaluationLine(item);
}

/**
 * 観点の本文を、頭の `- <名前>: ` の行と、その下の字下げの行にまとめる（内部用）。太字の印は外して読む。
 * 字下げしてあっても、選んでもらう行と評価の欄の行は 1 つの項目にする（ほかの項目の続きに紛れて、検査から漏れないように）。
 * @param {string} body
 * @returns {string[]} 1 項目 1 つの文
 */
function bodyItems(body) {
    const items = [];
    let open = false;
    for (const raw of String(body || '').replace(/\*\*/g, '').split('\n')) {
        const line = raw.trim();
        if (/^[-*]\s/.test(raw) || ASK_LINE_RE.test(line) || (/^[-*]\s/.test(line) && isEvaluationLine(line))) {
            items.push(line);
            open = true;
        } else if (open && line && /^\s/.test(raw)) {
            items[items.length - 1] += `\n${line}`;
        } else {
            open = false;
        }
    }
    return items;
}

/** 項目の「:」より後ろ（内部用） */
function itemValue(item) { return item.replace(/^[-*]\s*[^:：\n]*[:：]?\s*/, ''); }

/** `(a) … (b) …` を key ごとの文に分ける（内部用）。同じ key が文の中にもう一度出たら、先のものを残す */
function splitOptions(value) {
    const out = {};
    const parts = value.split(/[(（]([a-z])[)）]/);
    for (let i = 1; i < parts.length; i += 2) {
        if (!(parts[i] in out)) out[parts[i]] = parts[i + 1].replace(/\n[-*]\s*$/, '').trim();
    }
    return out;
}

/**
 * 観点 1 つから相談を読む（純粋関数）。相談でなければ null。
 * 相談は、題が「相談」で始まるか、本文に「選んでほしいこと」などの行か、おすすめの付いた案の行があるもの。
 * @param {{id:string, title:string, body:string}} point
 * @returns {{asks:number, keys:string[], recommended:(string|null), label:string, evaluation:object}|null}
 */
function pointConsultation(point) {
    const items = bodyItems(point.body);
    const asks = items.filter(isAskItem);
    if (!asks.length && !/^\**相談/.test(String(point.title || '').trim())) return null;
    const options = splitOptions(asks.length ? itemValue(asks[0]) : '');
    const keys = Object.keys(options);
    const recommended = keys.find((k) => /^[（(]おすすめ/.test(options[k])) || null;
    const valueOf = (label) => {
        const hit = items.find((x) => x.replace(/^[-*]\s*/, '').startsWith(label));
        return hit ? itemValue(hit) : '';
    };
    const evaluation = { reviewed: valueOf(REVIEWED_LABEL) };
    for (const { key, label } of EVALUATION_FIELDS) evaluation[key] = key === 'options' ? splitOptions(valueOf(label)) : valueOf(label);
    // 案の名前は、おすすめの印を外した 1 文目だけ（うしろの説明の「このまま」に引かれない）
    const label = recommended ? options[recommended].replace(/^[（(][^）)]*[）)]\s*/, '').split(/[。（(]/)[0] : '';
    return { asks: asks.length, keys, recommended, label, evaluation };
}

/**
 * リリース確認の観点の相談の検査（純粋関数）。引き継いだ観点は、呼び出し元（release-check.js）が除いて渡す。
 * @param {Array<{id:string, title:string, body:string}>} points
 * @returns {string[]} `R5: <足りないこと>`。空なら出してよい
 */
function pointConsultationProblems(points) {
    const found = (points || []).map((p) => ({ id: p.id, c: pointConsultation(p) })).filter((x) => x.c);
    const out = [];
    for (const { id, c } of found) {
        if (!c.asks) { out.push(`${id}: 相談なのに「選んでほしいこと」の行が無い`); continue; }
        if (c.asks > 1) out.push(`${id}: 1 つの観点に書ける相談は 1 つ（いま ${c.asks} つ）。観点を分けて、1 つずつ評価する`);
        out.push(...evaluationProblems(c).map((e) => `${id}: ${e}`));
    }
    out.push(...allKeepProblems(found.filter((x) => x.c.asks).map(({ c }) => ({ label: c.label, reviewed: c.evaluation.reviewed }))));
    return out;
}

module.exports = {
    EVALUATION_FIELDS,
    REVIEWED_LABEL,
    MAX_EVALUATION_LINE,
    REQUEST_OPTION_KEYS,
    evaluationProblems,
    questionEvaluationErrors,
    questionsAllKeepErrors,
    evaluationLines,
    pointConsultation,
    pointConsultationProblems,
};
