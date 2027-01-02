'use strict';
/**
 * contract.js — autopilot 自律コントラクトの機械可読部分。
 * docs/autopilot/autonomous-contract.md の「シグナルとペイロード」を実装する。
 * 純粋関数のみ（I/O は呼び出し側）。
 */

const fs = require('fs');
const { designResultErrors } = require('./design-check');
const { questionEvaluationErrors, questionsAllKeepErrors } = require('./consultation');

/** pane に出る短い signal トークン（人間/補助用） */
const TOKENS = {
    DONE: 'AUTOPILOT_DONE',
    HITL: 'AUTOPILOT_HITL',
    ERROR: 'AUTOPILOT_ERROR',
};

/** 結果ペイロードの signal 値 */
const SIGNALS = ['done', 'hitl', 'error'];

const VALID_SIZES = ['small', 'middle', 'large'];
const VALID_KINDS = ['EPIC', 'Issue'];

/**
 * EPIC の流れ（#2385）の任意項目の値。epic-flow.js の HITL_KINDS / DECISION_KINDS と同じ
 * （contract.js は判断ロジックを持たないので、ここでは検証のために値の一覧だけを持つ）。
 */
const VALID_HITL_KINDS = ['diverge', 'must-exhausted', 'environment', 'design', 'assist', 'behavior', 'story', 'security'];
const VALID_DECISION_KINDS = ['question', 'not-adopted', 'ai-decision', 'two-way', 'diverge', 'must-exhausted', 'unexpected-hitl', 'follow-up', 'as-agreed'];

/**
 * EPIC の流れの任意項目（どの signal でも書ける）を検証する。
 * - `mustCount`: review が直せずに残した Must の数（0 以上の整数）
 * - `round`: review のまとめコメントの round（1 以上の整数）
 * - `hitlKind`: 🙋 の理由（signal=hitl のとき）
 * - `decisions`: EPIC の「決定待ち」に載せるもの（daemon が EPIC の Issue に書く）。評価 `evaluation` の不足はここで
 *   不正にしない（済んだ仕事ごと Blocked にしない・#5331）。worker は `bin/consult-check --result` で気づき、
 *   残ったものは確認ページの下書きを作る道具が止める
 * @param {object} obj
 * @param {string[]} errors
 */
function validateEpicFields(obj, errors) {
    if (obj.mustCount != null && !(Number.isInteger(obj.mustCount) && obj.mustCount >= 0)) {
        errors.push('mustCount must be a non-negative integer');
    }
    if (obj.round != null && !(Number.isInteger(obj.round) && obj.round >= 1)) {
        errors.push('round must be a positive integer');
    }
    if (obj.hitlKind != null && !VALID_HITL_KINDS.includes(obj.hitlKind)) {
        errors.push(`hitlKind must be one of ${VALID_HITL_KINDS.join('|')}`);
    }
    if (obj.decisions == null) return;
    if (!Array.isArray(obj.decisions)) {
        errors.push('decisions must be an array');
        return;
    }
    obj.decisions.forEach((d, i) => {
        if (typeof d !== 'object' || d === null) { errors.push(`decisions[${i}] must be an object`); return; }
        if (!VALID_DECISION_KINDS.includes(d.kind)) errors.push(`decisions[${i}].kind must be one of ${VALID_DECISION_KINDS.join('|')}`);
        if (typeof d.title !== 'string' || !d.title.trim()) errors.push(`decisions[${i}].title must be a non-empty string`);
        if (d.alternatives != null && !(Array.isArray(d.alternatives) && d.alternatives.every((a) => typeof a === 'string'))) {
            errors.push(`decisions[${i}].alternatives must be an array of strings`);
        }
        for (const k of ['issue', 'pr', 'altPr', 'followUp']) {
            if (d[k] != null && !(Number.isInteger(d[k]) && d[k] > 0)) errors.push(`decisions[${i}].${k} must be a positive integer`);
        }
    });
}

/** 質問・選択肢の ID に使える文字（Issue のコメントのマーカーに入るので、`-->` などを入れさせない） */
const QUESTION_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const OPTION_KEY_RE = /^[A-Za-z0-9_-]{1,16}$/;
/** 1 回の hitl で出せる質問の数・1 問の選択肢の数の上限（モニターの 1 画面に収まる量） */
const MAX_QUESTIONS = 10;
const MAX_OPTIONS = 10;
/**
 * 選択肢の `recheck`（「Icebox に置き、N 日後に確かめ直す」・#4299）の日数の上限と、確かめ方の長さの上限。
 * 長さは本文の `autopilot-recheck-what:` を読む側（recheck.js の parseRecheckDirective）と同じ 500 字。
 */
const RECHECK_OPTION_MAX_DAYS = 90;
const RECHECK_OPTION_MAX_WHAT = 500;

/**
 * 選択肢の任意項目 `recheck: {days, what?}` を検証する（#4299）。選ぶと daemon が本文に
 * `autopilot-recheck:`（今日から days 日後・JST）と `autopilot-recheck-what:`（what）を書き、Status を Icebox にする。
 * what は本文の 1 行になるので改行を許さない。
 * @param {*} r
 * @param {string} at
 * @param {string[]} errors
 */
function recheckOptionErrors(r, at, errors) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) { errors.push(`${at} must be an object {days, what?}`); return; }
    if (!Number.isInteger(r.days) || r.days < 1 || r.days > RECHECK_OPTION_MAX_DAYS) {
        errors.push(`${at}.days must be an integer 1..${RECHECK_OPTION_MAX_DAYS}`);
    }
    if (r.what != null && (typeof r.what !== 'string' || !r.what.trim() || /[\r\n]/.test(r.what)
        || r.what.length > RECHECK_OPTION_MAX_WHAT)) {
        errors.push(`${at}.what must be a non-empty single-line string (max ${RECHECK_OPTION_MAX_WHAT})`);
    }
}

/**
 * `signal=hitl` の任意項目 `questions`（モニターで人間が選んで答える質問）を検証する。
 * 形: `[{id, text, options: [{key, label, desc?}], recommended?}]`。新しい signal は作らない
 * （hitl の結果に足すだけ）。`recommended` は options の key のどれか。
 * 質問ごとに相談の評価 `evaluation`（人間にしかできない作業の頼みなら `request`）も要る（consultation.js・#5331）。
 * @param {object} obj
 * @param {string[]} errors
 */
function validateQuestions(obj, errors) {
    if (obj.questions == null) return;
    if (obj.signal !== 'hitl') { errors.push('questions is allowed only when signal=hitl'); return; }
    const shape = questionListErrors(obj.questions);
    // レビューの相談の評価は求めない（人間に出さずに後続の EPIC へ回すことがあり、不足で Blocked にしないため・#5391）
    const reviewing = obj.phase === 'review' || obj.phase === 'address-review';
    errors.push(...(shape.length || reviewing ? shape : questionEvaluationErrors(obj.questions)));
}

/**
 * 質問の一覧（`questions`）そのものの検証。worker の結果と `bin/autopilot-ask`（#2565）が同じ形を通るように、
 * 形の検証はここ 1 か所に置く。
 * @param {*} qs
 * @returns {string[]} エラー（空なら正しい）
 */
function questionListErrors(qs) {
    const errors = [];
    if (!Array.isArray(qs) || qs.length === 0 || qs.length > MAX_QUESTIONS) {
        errors.push(`questions must be an array of 1..${MAX_QUESTIONS} items`);
        return errors;
    }
    const ids = new Set();
    qs.forEach((q, i) => {
        const at = `questions[${i}]`;
        if (typeof q !== 'object' || q === null) { errors.push(`${at} must be an object`); return; }
        if (typeof q.id !== 'string' || !QUESTION_ID_RE.test(q.id)) errors.push(`${at}.id must match ${QUESTION_ID_RE}`);
        else if (ids.has(q.id)) errors.push(`${at}.id is duplicated`);
        else ids.add(q.id);
        if (typeof q.text !== 'string' || !q.text.trim()) errors.push(`${at}.text must be a non-empty string`);
        if (!Array.isArray(q.options) || q.options.length === 0 || q.options.length > MAX_OPTIONS) {
            errors.push(`${at}.options must be an array of 1..${MAX_OPTIONS} items`);
            return;
        }
        const keys = new Set();
        let rechecks = 0;
        q.options.forEach((o, j) => {
            const oat = `${at}.options[${j}]`;
            if (typeof o !== 'object' || o === null) { errors.push(`${oat} must be an object`); return; }
            if (typeof o.key !== 'string' || !OPTION_KEY_RE.test(o.key)) errors.push(`${oat}.key must match ${OPTION_KEY_RE}`);
            else if (keys.has(o.key)) errors.push(`${oat}.key is duplicated`);
            else keys.add(o.key);
            if (typeof o.label !== 'string' || !o.label.trim()) errors.push(`${oat}.label must be a non-empty string`);
            if (o.desc != null && typeof o.desc !== 'string') errors.push(`${oat}.desc must be a string`);
            if (o.recheck != null) { rechecks += 1; recheckOptionErrors(o.recheck, `${oat}.recheck`, errors); }
        });
        if (rechecks > 1) errors.push(`${at}.options: at most one option may have recheck`);
        if (q.recommended != null && !keys.has(q.recommended)) errors.push(`${at}.recommended must be one of the option keys`);
    });
    return errors;
}

/**
 * 頼み（`assist`）の種類: human = 人間にしかできない短い操作 / session = 人間と対話するセッションの AI と一緒に（#3821）/
 * host = コンテナだけではやらないほうがよい作業を、指示書でホストの Claude に頼む（#4239・`.claude/rules/host-handoff.md`）
 */
const VALID_ASSIST_KINDS = ['human', 'session', 'host'];
/**
 * ホストへの指示書のパス（共有の checkout の中・git の外の `notes/`）。名前は推測できない 16 進（`openssl rand -hex 8` 以上）。
 * 決まった形だけを通すのは、Issue のコメントとホストへのプロンプトに worker の書いたパスをそのまま出すため。
 */
const HOST_INSTRUCTIONS_RE = /^notes\/host-handoff\/[0-9a-f]{16,64}\/INSTRUCTIONS\.md$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
/** 頼みの文の上限（モニターの 1 行と Issue のコメントに出す量） */
const MAX_ASSIST_TEXT = 1000;
const MAX_ASSIST_STEPS = 10;

/**
 * `signal=hitl` の任意項目 `assist`（worker が人間のサポートやセッションでの共同作業を頼む・#3821）を検証する。
 * 形: `{kind:'human'|'session'|'host', what, steps?:string[], verify?, doneSay?, estimateMin?, aheadDone?, fallback?,
 *   instructions?, sha256?}`。`instructions`（指示書のパス）と `sha256` は `kind:'host'` のときだけ書け、そのときは必須。
 * 状態は増やさない（Blocked + 🙋 のまま）ので、`hitlKind:"assist"` と対で書く（片方だけは不正）。
 * 質問（`questions`）とは一緒に出さない（モニターの札が 1 つに決まるように）。
 * @param {object} obj
 * @param {string[]} errors
 */
function validateAssist(obj, errors) {
    const has = obj.assist != null;
    if (!has && obj.hitlKind !== 'assist') return;
    if (obj.signal !== 'hitl') { errors.push('assist is allowed only when signal=hitl'); return; }
    if (!has) { errors.push('hitlKind=assist needs assist'); return; }
    if (obj.hitlKind !== 'assist') errors.push('assist needs hitlKind=assist');
    if (obj.questions != null) errors.push('assist and questions cannot be used together');
    const a = obj.assist;
    if (typeof a !== 'object' || Array.isArray(a)) { errors.push('assist must be an object'); return; }
    if (!VALID_ASSIST_KINDS.includes(a.kind)) errors.push(`assist.kind must be one of ${VALID_ASSIST_KINDS.join('|')}`);
    if (typeof a.what !== 'string' || !a.what.trim() || a.what.length > MAX_ASSIST_TEXT) {
        errors.push(`assist.what must be a non-empty string (max ${MAX_ASSIST_TEXT})`);
    }
    if (a.steps != null && !(Array.isArray(a.steps) && a.steps.length <= MAX_ASSIST_STEPS
        && a.steps.every((x) => typeof x === 'string' && x.trim() && x.length <= MAX_ASSIST_TEXT))) {
        errors.push(`assist.steps must be an array of up to ${MAX_ASSIST_STEPS} non-empty strings`);
    }
    for (const k of ['verify', 'doneSay', 'aheadDone', 'fallback']) {
        if (a[k] != null && !(typeof a[k] === 'string' && a[k].length <= MAX_ASSIST_TEXT)) {
            errors.push(`assist.${k} must be a string (max ${MAX_ASSIST_TEXT})`);
        }
    }
    if (a.estimateMin != null && !(Number.isInteger(a.estimateMin) && a.estimateMin > 0)) {
        errors.push('assist.estimateMin must be a positive integer');
    }
    if (a.kind === 'host') {
        if (typeof a.instructions !== 'string' || !HOST_INSTRUCTIONS_RE.test(a.instructions)) {
            errors.push(`assist.instructions must match ${HOST_INSTRUCTIONS_RE} when kind=host`);
        }
        if (typeof a.sha256 !== 'string' || !SHA256_RE.test(a.sha256)) errors.push('assist.sha256 must be 64 lowercase hex chars when kind=host');
    } else {
        if (a.instructions != null) errors.push('assist.instructions is allowed only when kind=host');
        if (a.sha256 != null) errors.push('assist.sha256 is allowed only when kind=host');
    }
}

/** follow-up の扱い（phases.js の FOLLOW_UP_MODES と同じ。contract.js は判断を持たないので値の一覧だけ持つ） */
const VALID_FOLLOW_UP_MODES = ['autopilot', 'ask', 'human-task', 'epic', 'deferred'];

/**
 * 任意項目 `followUps`（worker が作った follow-up の Issue。daemon が Project に入れる・#3785）を検証する。
 * どの signal でも書ける（address-review の出口 (c) は hitl）。decompose 専用の `createdSubIssues` とは分ける。
 * 形: `[{number, mode?, size?, sameCode?, questions?, reason?}]`。`mode:"ask"` は `questions` が必須で、
 * `questions` は `ask` のときだけ書ける。`ask` の質問には相談の評価（consultation.js）も要る。
 * @param {object} obj
 * @param {string[]} errors
 */
function validateFollowUps(obj, errors) {
    if (obj.followUps == null) return;
    if (!Array.isArray(obj.followUps)) { errors.push('followUps must be an array'); return; }
    const asked = [];
    obj.followUps.forEach((f, i) => {
        const at = `followUps[${i}]`;
        if (typeof f !== 'object' || f === null || Array.isArray(f)) { errors.push(`${at} must be an object`); return; }
        if (!(Number.isInteger(f.number) && f.number > 0)) errors.push(`${at}.number must be a positive integer`);
        if (f.mode != null && !VALID_FOLLOW_UP_MODES.includes(f.mode)) {
            errors.push(`${at}.mode must be one of ${VALID_FOLLOW_UP_MODES.join('|')}`);
        }
        if (f.size != null && !VALID_SIZES.includes(f.size)) errors.push(`${at}.size must be one of ${VALID_SIZES.join('|')}`);
        if (f.sameCode != null && typeof f.sameCode !== 'boolean') errors.push(`${at}.sameCode must be boolean`);
        if (f.reason != null && typeof f.reason !== 'string') errors.push(`${at}.reason must be a string`);
        if (f.mode === 'ask') {
            if (f.questions == null) errors.push(`${at}.questions is required when mode=ask`);
            else {
                const shape = questionListErrors(f.questions);
                // 評価の無い相談を受け付けない（#5319）。全部「このまま」は、相談の子をまたいで下でまとめて見る
                const list = shape.length ? shape : questionEvaluationErrors(f.questions, { reviewAll: false });
                errors.push(...list.map((e) => `${at}.${e}`));
                if (!shape.length) asked.push(...f.questions);
            }
        } else if (f.questions != null) {
            errors.push(`${at}.questions is allowed only when mode=ask`);
        }
    });
    errors.push(...questionsAllKeepErrors(asked).map((e) => `followUps: ${e}`));
}

/** `learningDrafts[].ref` の形（learnings.js の LEARNING_DRAFT_REF_RE と同じ） */
const LEARNING_DRAFT_REF_RE = /^(?:review|comment):\d{1,20}$/;

/**
 * 任意項目 `learningDrafts`（address-review が扱った人間の指摘を、下書きの学びとしてためる・#4512）を検証する。
 * 形: `[{ref:'review:<id>'|'comment:<id>', text, areas?, reason?}]`。daemon が出どころ `address-review` でためる。
 * @param {object} obj
 * @param {string[]} errors
 */
function validateLearningDrafts(obj, errors) {
    if (obj.learningDrafts == null) return;
    if (!Array.isArray(obj.learningDrafts)) { errors.push('learningDrafts must be an array'); return; }
    obj.learningDrafts.forEach((d, i) => {
        const at = `learningDrafts[${i}]`;
        if (typeof d !== 'object' || d === null || Array.isArray(d)) { errors.push(`${at} must be an object`); return; }
        if (typeof d.ref !== 'string' || !LEARNING_DRAFT_REF_RE.test(d.ref)) errors.push(`${at}.ref must be like review:<id> or comment:<id>`);
        if (typeof d.text !== 'string' || !d.text.trim()) errors.push(`${at}.text must be a non-empty string`);
        if (d.reason != null && typeof d.reason !== 'string') errors.push(`${at}.reason must be a string`);
        if (d.areas != null && !(Array.isArray(d.areas) && d.areas.every((a) => typeof a === 'string'))) {
            errors.push(`${at}.areas must be an array of strings`);
        }
    });
}

/** 画面の確認の分け（screen-sort.js の SORT_LABELS と同じ） */
const VALID_SCREEN_SORTS = ['human', 'ai', 'none'];
/** 理由と見る点の題の上限（作業机の 1 行に出す量） */
const MAX_SORT_TEXT = 120;

/**
 * 任意項目 `screenSort`（review / address-review が返す、画面の確認の分け・#6117）の形を確かめる。
 * 形: `{kind:'human'|'ai'|'none', adds, fixes, student, reason, points:[{title, files?}]}`。
 * validateResult では不正にしない（済んだ仕事ごと Blocked にしない）。daemon は、形が違えば「人間が先に見る」にする。
 * @param {*} s
 * @returns {string[]} エラー（空なら正しい）
 */
function screenSortErrors(s) {
    if (typeof s !== 'object' || s === null || Array.isArray(s)) return ['screenSort must be an object'];
    const errors = [];
    const line = (v) => typeof v === 'string' && Boolean(v.trim()) && !/[\r\n]/.test(v) && v.length <= MAX_SORT_TEXT;
    if (!VALID_SCREEN_SORTS.includes(s.kind)) errors.push(`screenSort.kind must be one of ${VALID_SCREEN_SORTS.join('|')}`);
    for (const k of ['adds', 'fixes', 'student']) if (typeof s[k] !== 'boolean') errors.push(`screenSort.${k} must be boolean`);
    if (!line(s.reason)) errors.push(`screenSort.reason must be a non-empty single-line string (max ${MAX_SORT_TEXT})`);
    if (s.points != null && !Array.isArray(s.points)) errors.push('screenSort.points must be an array');
    (Array.isArray(s.points) ? s.points : []).forEach((p, i) => {
        const at = `screenSort.points[${i}]`;
        if (typeof p !== 'object' || p === null) { errors.push(`${at} must be an object`); return; }
        if (!line(p.title)) errors.push(`${at}.title must be a non-empty single-line string (max ${MAX_SORT_TEXT})`);
        if (p.files != null && !(Array.isArray(p.files) && p.files.every((f) => typeof f === 'string' && f))) errors.push(`${at}.files must be an array of strings`);
    });
    return errors;
}

/**
 * 結果ペイロード（AUTOPILOT_RESULT_FILE の中身）を検証する。
 * @param {object} obj パース済み JSON
 * @returns {{ok: boolean, errors: string[]}}
 */
function validateResult(obj) {
    const errors = [];
    if (typeof obj !== 'object' || obj === null) {
        return { ok: false, errors: ['result is not an object'] };
    }
    if (!Number.isInteger(obj.issue)) errors.push('issue must be an integer');
    if (typeof obj.phase !== 'string' || !obj.phase) errors.push('phase must be a non-empty string');
    if (!SIGNALS.includes(obj.signal)) errors.push(`signal must be one of ${SIGNALS.join('|')}`);
    if (typeof obj.summary !== 'string') errors.push('summary must be a string');

    if (obj.signal === 'done') {
        if (typeof obj.hitl !== 'boolean') errors.push('done: hitl must be boolean');
        if (obj.size != null && !VALID_SIZES.includes(obj.size)) {
            errors.push(`done: size must be one of ${VALID_SIZES.join('|')} or null`);
        }
        if (obj.kind != null && !VALID_KINDS.includes(obj.kind)) {
            errors.push(`done: kind must be one of ${VALID_KINDS.join('|')} or null`);
        }
        if (obj.createdSubIssues != null && !Array.isArray(obj.createdSubIssues)) {
            errors.push('done: createdSubIssues must be an array');
        }
        if (obj.subIssueSizes != null) {
            if (typeof obj.subIssueSizes !== 'object' || Array.isArray(obj.subIssueSizes)) {
                errors.push('done: subIssueSizes must be an object');
            } else {
                for (const [num, size] of Object.entries(obj.subIssueSizes)) {
                    if (!VALID_SIZES.includes(size)) {
                        errors.push(`done: subIssueSizes.${num} must be one of ${VALID_SIZES.join('|')}`);
                    }
                }
            }
        }
    }
    if (obj.signal === 'hitl') {
        if (typeof obj.reason !== 'string' || !obj.reason) errors.push('hitl: reason must be a non-empty string');
    }
    if (obj.signal === 'error') {
        if (typeof obj.error !== 'string' || !obj.error) errors.push('error: error must be a non-empty string');
    }
    validateEpicFields(obj, errors);
    validateQuestions(obj, errors);
    validateAssist(obj, errors);
    validateFollowUps(obj, errors);
    validateLearningDrafts(obj, errors);
    // モニターから頼む設計（#6126）。中身は design.js・design-verify.js が見て、足りなければ AI に差し戻す
    if (['design', 'design-scenes'].includes(obj.phase) && obj.signal === 'done') errors.push(...designResultErrors(obj.design));
    return { ok: errors.length === 0, errors };
}

/**
 * 「ほかの案」1 件を人間に見せる文字にする。文字にできないもの（数・空のオブジェクトなど）は null。
 * @param {*} a 文字列か、選択肢の形（`{title|label|name, desc|description}`）
 * @returns {string|null}
 */
function alternativeText(a) {
    const first = (...vs) => (vs.find((v) => typeof v === 'string' && v.trim()) || '').trim();
    if (typeof a === 'string') return a.trim() || null;
    if (typeof a !== 'object' || a === null) return null;
    return [first(a.title, a.label, a.name), first(a.desc, a.description)].filter(Boolean).join(' — ') || null;
}

/**
 * decisions の `alternatives` を文字列の配列に寄せる（#4769）。人間に見せる文で、流れの判断には使わないので、
 * 形が違うだけで済んだ仕事を Blocked にしない。kind と title は validateResult が見る。
 * @param {object} obj
 * @returns {object} 寄せるものが無ければ同じオブジェクト
 */
function normalizeAlternatives(obj) {
    if (!Array.isArray(obj.decisions)) return obj;
    let changed = false;
    const decisions = obj.decisions.map((d) => {
        if (typeof d !== 'object' || d === null || d.alternatives == null) return d;
        const list = Array.isArray(d.alternatives) ? d.alternatives : [d.alternatives];
        if (list === d.alternatives && list.every((a) => typeof a === 'string')) return d;
        changed = true;
        return { ...d, alternatives: list.map(alternativeText).filter(Boolean) };
    });
    return changed ? { ...obj, decisions } : obj;
}

/**
 * 合意したストーリーが成り立たないという相談（`hitlKind:"story"`）に選択肢が無ければ、既定の質問を付ける（#5391）。
 * 選択肢の無い 🙋 はモニターの「答える」に出ず、人間が何をすればよいか分からないため。おすすめは、決め方の約束の既定
 * （決まらなければ、入れずに後続へ出す）に合わせる。
 * @param {object} obj
 * @returns {object}
 */
function withStoryQuestion(obj) {
    if (obj.hitlKind !== 'story' || obj.questions != null || typeof obj.reason !== 'string' || !obj.reason.trim()) return obj;
    return {
        ...obj,
        questions: [{
            id: 'story',
            text: `合意したストーリーのとおりに作れないと分かりました。どうしますか？ ${obj.reason.trim()}`,
            options: [
                { key: 'keep', label: '合意は変えず、できる所まで作る', desc: 'できない所は入れずに、後続の EPIC へ出す' },
                { key: 'change', label: '合意を変えて作る', desc: 'どう変えるかを、メモに書く' },
            ],
            recommended: 'keep',
            evaluation: {
                earlier: '無かった（探した言葉: 無い。worker が質問を書かなかったので、本体は探していない。合意したことは EPIC の本文にある）',
                teacher: 'worker が影響を書かなかった。上の理由と Issue を見て決める',
                student: 'worker が影響を書かなかった。上の理由と Issue を見て決める',
                options: { keep: '合意した一部が、この EPIC では使えないまま出る', change: '合意した使い方が変わる' },
                basis: '決め方の約束の既定（決まらなければ、入れずに後続へ出す）。worker が案を書かなかったので、本体が付けた',
                learned: 'docs/autopilot/decision-promises.md の「合意を変えたくなったとき」',
                humanOnly: '授業での使い方が変わるため',
            },
        }],
    };
}

/**
 * 結果ペイロードの小さな書き漏れを、検証の前に補う（#2632）。
 * - `signal=hitl` で `reason` が無い（空）が `summary` があるときは、`summary` を理由として受ける。
 *   worker は人間に返そうとしているのに、理由の書き漏れだけで Blocked にすると、人間がモニターで
 *   「止まった」と見て、何をすればよいか分からなくなる（Bot のトークンが取れない review の
 *   worker で実際に起きた）。`summary` も空なら補わず、validateResult が不正とする。
 * - `decisions[].alternatives` が文字列の配列でないときは、文字列の配列に寄せる（normalizeAlternatives・#4769）。
 * - ストーリーの相談に選択肢が無いときは、既定の質問を付ける（withStoryQuestion・#5391）。
 * 入力は変えず、補ったときだけ新しいオブジェクトを返す。
 * @param {object} input パース済み JSON
 * @returns {object}
 */
function normalizeResult(input) {
    if (typeof input !== 'object' || input === null) return input;
    const obj = normalizeAlternatives(input);
    if (obj.signal !== 'hitl') return obj;
    // 文字列でない reason は書き漏れではないので補わない（validateResult が不正とする）
    if (obj.reason != null && typeof obj.reason !== 'string') return obj;
    if (typeof obj.reason === 'string' && obj.reason.trim()) return withStoryQuestion(obj);
    if (typeof obj.summary !== 'string' || !obj.summary.trim()) return obj;
    return withStoryQuestion({ ...obj, reason: obj.summary });
}

/**
 * worker が書き忘れた `issue` と `phase` を、動かしたもので補う（#6240）。長い作業を済ませた worker が
 * この 2 つを落としただけで、済んだ仕事が Blocked になったため。無い（null を含む）ときだけ補い、値は直さない。
 * @param {object} obj パース済み JSON
 * @param {{issue: number, phase: string}} run daemon が動かした Issue と段
 * @returns {{obj: object, filled: string[]}} filled は補った欄の名前
 */
function fillRunFields(obj, run) {
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return { obj, filled: [] };
    const filled = ['issue', 'phase'].filter((k) => obj[k] == null);
    return { obj: filled.reduce((o, k) => ({ ...o, [k]: run[k] }), obj), filled };
}

/**
 * 形は正しいが、動かした Issue・段と違う値を見つける（別の Issue・別の段の結果を取りちがえない・#6240）。
 * 形の不正は validateResult が知らせるので、ここでは重ねない。
 * @param {object} obj
 * @param {{issue: number, phase: string}} run
 * @returns {string[]}
 */
function runMismatchErrors(obj, run) {
    const errors = [];
    if (Number.isInteger(obj.issue) && obj.issue !== run.issue) errors.push(`issue must be ${run.issue} (got ${obj.issue})`);
    if (typeof obj.phase === 'string' && obj.phase && obj.phase !== run.phase) {
        errors.push(`phase must be ${run.phase} (got ${obj.phase.slice(0, 40)})`);
    }
    return errors;
}

/**
 * 結果ファイルを読んで検証して返す。書き漏れは normalizeResult で補ってから検証する。
 * @param {string} filePath
 * @param {{issue: number, phase: string}} [run] 動かした Issue と段。渡すと、無い `issue`・`phase` を補い（`filled`）、
 *   違う値は不正にする
 * @returns {{ok: boolean, result?: object, errors: string[], filled?: string[]}}
 */
function readResultFile(filePath, run) {
    let raw;
    try {
        raw = fs.readFileSync(filePath, 'utf8');
    } catch (e) {
        return { ok: false, errors: [`cannot read result file: ${e.message}`] };
    }
    let obj;
    try {
        obj = JSON.parse(raw);
    } catch (e) {
        return { ok: false, errors: [`result file is not valid JSON: ${e.message}`] };
    }
    let filled = [];
    if (run) ({ obj, filled } = fillRunFields(obj, run));
    obj = normalizeResult(obj);
    const errors = validateResult(obj).errors;
    if (run && obj) errors.push(...runMismatchErrors(obj, run));
    return errors.length ? { ok: false, errors } : { ok: true, result: obj, errors: [], filled };
}

/**
 * pane テキストから最後に現れた signal トークンを返す（補助的な検出）。
 * 完了の権威は結果ファイル。これは人間観測・フォールバック用。
 * @param {string} paneText
 * @returns {string|null} 'AUTOPILOT_DONE' | 'AUTOPILOT_HITL' | 'AUTOPILOT_ERROR' | null
 */
function detectToken(paneText) {
    if (typeof paneText !== 'string') return null;
    let found = null;
    let lastIdx = -1;
    for (const tok of Object.values(TOKENS)) {
        const idx = paneText.lastIndexOf(tok);
        if (idx > lastIdx) {
            lastIdx = idx;
            found = tok;
        }
    }
    return found;
}

module.exports = {
    TOKENS, SIGNALS, QUESTION_ID_RE, OPTION_KEY_RE, MAX_QUESTIONS, MAX_OPTIONS, RECHECK_OPTION_MAX_DAYS, VALID_SIZES, VALID_KINDS, VALID_HITL_KINDS, VALID_DECISION_KINDS, VALID_ASSIST_KINDS, HOST_INSTRUCTIONS_RE, VALID_FOLLOW_UP_MODES, VALID_SCREEN_SORTS, screenSortErrors, validateResult, normalizeResult, questionListErrors, readResultFile, detectToken,
};
