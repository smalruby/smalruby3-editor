// === Smalruby: This file is Smalruby-specific (answer problems: what the practice keeps in this browser) ===
// 通し練習の、生徒のブラウザだけに残すもの: 初めて計って解いた点と日時・計っている途中（1 回分）・見ている結果。どこにも送らない。
// できた印（smalruby:lessonProgress）には入れない。読むときに知らない項目を捨てるので点が消え、先生の画面へ送る元でもある。
//
// 保存の形: {version, createdAt, scores: {<レッスン id>: {total, max, finishedAt}}, current}
//   current は途中か結果の 1 つだけ（無ければ null）。{lessonId, form, startedAt, isOpen, mode, at, answers, ms, result, finishedAt}
//
// 消したあとに、開いたままの別のタブが前の人のものを書き戻さないように、次の 2 つでは書かない:
//   - 記録の createdAt より前に始めたもの（「自分の記録ではない」で、記録を作り直した）
//   - 前に書いたのに、キーごと無くなっているもの（「すべての設定と記録をリセット」）
import { findChallenge } from '../courses';
import { shortHash } from '../lesson-progress-sync';
import { practiceLessonOf } from './practice';

export const LESSON_PRACTICE_STORAGE_KEY = 'smalruby:lessonPractice';
const PROBE_KEY = `${LESSON_PRACTICE_STORAGE_KEY}Probe`;
const VERSION = 1;
const TIMED = 'timed';
const RESULT = 'result';

// このページで最後に書いたか読んだものの startedAt
let knownAttempt = null;
// 残せなかった点。ページを開いているあいだは、くらべられる
let unkeptScores = {};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCount = (value) => Number.isFinite(value) && value >= 0;
const isText = (value) => typeof value === 'string';

const storage = () => {
    try {
        return (typeof window !== 'undefined' && window.localStorage) || null;
    } catch {
        return null;
    }
};

const emptyStore = (createdAt) => ({ version: VERSION, createdAt, scores: {}, current: null });

const isScore = (score) => isObject(score) && isCount(score.total) && isCount(score.max) && isText(score.finishedAt);

// 無い・読めないときは null。こわれていれば、空の記録
const read = () => {
    try {
        const text = storage().getItem(LESSON_PRACTICE_STORAGE_KEY);
        if (text === null) return null;
        try {
            const store = JSON.parse(text);
            if (!isObject(store) || store.version !== VERSION) return emptyStore('');
            return {
                version: VERSION,
                createdAt: isText(store.createdAt) ? store.createdAt : '',
                scores: Object.fromEntries(
                    Object.entries(isObject(store.scores) ? store.scores : {}).filter(([, score]) => isScore(score)),
                ),
                current: isObject(store.current) ? store.current : null,
            };
        } catch {
            return emptyStore('');
        }
    } catch {
        return null;
    }
};

const write = (store) => {
    try {
        storage().setItem(LESSON_PRACTICE_STORAGE_KEY, JSON.stringify(store));
        return true;
    } catch {
        return false;
    }
};

// この 1 回分を書いてよい記録。書いてはいけないときは null
const storeFor = ({ startedAt }) => {
    const store = read();
    if (!store) return knownAttempt === startedAt ? null : emptyStore(startedAt);
    return startedAt < store.createdAt ? null : store;
};

/**
 * 欄の形の印。欄・点・選択肢が変わると変わる（問題の文だけの直しでは変わらない）。
 * @param {{steps: Array<object>}} lesson - 1 回分。
 * @returns {string} 印。
 */
const formOf = ({ steps }) =>
    shortHash(
        JSON.stringify(
            steps.map(({ blanks, carried, given, id, points, questions = [] }) => [
                id,
                given,
                points,
                blanks,
                carried,
                questions.map(({ key, options }) => [key, options]),
            ]),
        ),
    );

const isResult = (result, { steps }) =>
    isObject(result) &&
    isCount(result.total) &&
    isCount(result.max) &&
    Array.isArray(result.parts) &&
    result.parts.length === steps.length &&
    result.parts.every(
        (part, index) =>
            isObject(part) &&
            (!part.similar || part.similar === steps[index].similar) &&
            [part.number, part.points, part.max].every(isCount) &&
            Array.isArray(part.wrong) &&
            part.wrong.every((row) => isObject(row) && [row.label, row.own, row.expected].every(isText)),
    );

const isAnswers = (answers, ids) =>
    isObject(answers) &&
    Object.entries(answers).every(
        ([id, entry]) =>
            ids.includes(id) &&
            isObject(entry) &&
            isObject(entry.values) &&
            Object.values(entry.values).every(isText),
    );

// 残っている途中か結果。欄が合わない・こわれているものは、無いことにする
const readCurrent = () => {
    const store = read();
    const current = store && store.current;
    if (!current || !isText(current.at)) return null;
    const found = findChallenge(current.at);
    const problem = found && found.challenge.answerProblem;
    const lesson = problem && practiceLessonOf(problem.course, current.at);
    if (!lesson || lesson.id !== current.lessonId || current.form !== formOf(lesson)) return null;
    const { answers, mode, ms, result, startedAt } = current;
    if (
        !isCount(ms) ||
        !isText(startedAt) ||
        !isAnswers(
            answers,
            lesson.steps.map(({ id }) => id),
        )
    )
        return null;
    if (mode === TIMED) return current;
    return mode === RESULT && isResult(result, lesson) && isText(current.finishedAt) ? current : null;
};

const currentOf = ({ answers, at, finishedAt = null, lessonId, mode, ms, result = null, startedAt }) => ({
    lessonId,
    form: formOf(practiceLessonOf(findChallenge(at).challenge.answerProblem.course, at)),
    startedAt,
    isOpen: true,
    mode,
    at,
    answers,
    ms,
    result,
    finishedAt,
});

/**
 * 計っている途中か結果を残す（前のものは置きかえる）。
 * @param {object} attempt - reducers/lesson-practice.js の状態（mode は timed か result）。
 * @returns {boolean} 残せたら true。
 */
export const keepAttempt = (attempt) => {
    const store = storeFor(attempt);
    const isKept = Boolean(store) && write({ ...store, current: currentOf(attempt) });
    if (isKept) knownAttempt = attempt.startedAt;
    return isKept;
};

/**
 * いま分かっている点。
 * @param {string} lessonId - レッスン。
 * @returns {{isKept: boolean, scores: object}} isKept: このレッスンの点がブラウザに残っているか。
 *   scores: レッスンの id → 初めて計って解いた点（`{total, max, finishedAt}`）。
 */
export const practiceScores = (lessonId) => {
    const store = read();
    const scores = store ? store.scores : {};
    return { isKept: lessonId in scores, scores: { ...unkeptScores, ...scores } };
};

/**
 * 解き終えたものを残す。点は、そのレッスンで初めてのときだけ残る。
 * @param {object} attempt - reducers/lesson-practice.js の状態（mode は result）。
 * @returns {{isKept: boolean, scores: object}} practiceScores と同じ。
 */
export const finishAttempt = (attempt) => {
    const { finishedAt, lessonId, result } = attempt;
    const score = { total: result.total, max: result.max, finishedAt };
    const store = storeFor(attempt);
    const done = store && { ...store, scores: { [lessonId]: score, ...store.scores } };
    // 結果まで入らないときは、点だけでも残す
    const isKept =
        Boolean(done) && (write({ ...done, current: currentOf(attempt) }) || write({ ...done, current: null }));
    if (isKept) knownAttempt = attempt.startedAt;
    else unkeptScores = { [lessonId]: score, ...unkeptScores };
    return practiceScores(lessonId);
};

/**
 * 残っている、計っている途中か結果。
 * @param {{id: string}} lesson - 1 回分。
 * @returns {?object} 状態の一部。このレッスンのものが無ければ null。
 */
export const loadAttempt = (lesson) => {
    const current = readCurrent();
    if (!current || current.lessonId !== lesson.id) return null;
    knownAttempt = current.startedAt;
    const { answers, at, finishedAt, lessonId, mode, ms, result, startedAt } = current;
    return { answers, at, finishedAt, lessonId, mode, ms, result, startedAt };
};

/**
 * ページを開いたときに、続きを開くためのもの。
 * @returns {?{lessonId: string, at: string, isOpen: boolean}} at は問題の id。isOpen は、ほかの作品などでレッスンを
 *   はなれずに、ページを閉じたか。
 */
export const keptAttempt = () => {
    const current = readCurrent();
    return current && { lessonId: current.lessonId, at: current.at, isOpen: current.isOpen === true };
};

/** ほかの作品などでレッスンをはなれた。途中は残し、ページを開いたときに自分では開かないようにする。 */
export const shelveAttempt = () => {
    const store = read();
    if (store && store.current && store.current.isOpen) {
        write({ ...store, current: { ...store.current, isOpen: false } });
    }
};

/**
 * 途中か結果を消す。別のタブが書いたものは消さない。
 * @param {string} startedAt - 消すものの startedAt。
 */
export const dropAttempt = (startedAt) => {
    const store = read();
    if (store && store.current && store.current.startedAt === startedAt) write({ ...store, current: null });
};

/**
 * 点も途中も全部消す（「自分の記録ではない」と答えたとき）。
 * @param {string} clearedAt - 消した日時。これより前に始めたものは、別のタブからも書けなくなる。
 */
export const clearPracticeRecords = (clearedAt) => {
    knownAttempt = null;
    unkeptScores = {};
    if (read()) write(emptyStore(clearedAt));
};

/** @returns {boolean} このブラウザに残せるか。 */
export const canKeepPractice = () => {
    try {
        storage().setItem(PROBE_KEY, '1');
        storage().removeItem(PROBE_KEY);
        return true;
    } catch {
        return false;
    }
};
