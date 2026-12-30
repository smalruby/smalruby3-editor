// 左のプログラムに答えを書く種類（空欄・書きかえ）。形は answer-kinds.jsx。
import { EDIT_REASONS, checkEdit } from '../../lib/lessons/answer-problems/edit-judge';
import { ANSWER_RESULTS } from '../../lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../lib/lessons/answer-problems/judge-blanks';
import { goalOf, tableOf } from '../../lib/lessons/answer-problems/problem-program';
import { RUN_ERRORS } from '../../lib/lessons/answer-problems/run-program';
import { answerMessage, lineLabel } from './answer-messages';

const translate = (intl) => (key, params) => intl.formatMessage(answerMessage(key), params);

/**
 * 止まったときの文（`(04) 行目で止まりました` と、その理由）。
 * @param {function(string, object): string} t - 文言の関数。
 * @param {object} error - 誤り（run-program.js）。
 * @param {string} error.kind - 種類（`RUN_ERRORS`）。
 * @param {?number} error.line - 行番号。
 * @param {string} [error.message] - 読めない行の理由（日本語タブと同じ文）。
 * @param {{key: string, values: object}} [error.reason] - 読めない行のほかの理由。
 * @returns {{title: string, message: string}} 文。
 */
const describeError = (t, { kind, line, message: unreadable, reason }) => {
    const message = reason ? t(reason.key, reason.values) : unreadable;
    const isUnreadable = [RUN_ERRORS.SYNTAX, RUN_ERRORS.UNSUPPORTED].includes(kind);
    if (line === null) return { title: t(isUnreadable ? 'unreadable' : 'stopped'), message };
    return { title: t(isUnreadable ? 'unreadableAt' : 'stoppedAt', { line: lineLabel(line) }), message };
};

// --- 空欄を選ぶ ---

const checkBlanks = async ({ course, intl, step, values }) => {
    const t = translate(intl);
    const { keys, reasons, record, wrongCount, ...judged } = await judgeBlanks(course, step, values);
    if (judged.kind === ANSWER_RESULTS.EMPTY) {
        const names = keys.join(t('blankSeparator'));
        return { ...judged, keys, title: t('emptyBlanks', { names }), notes: [t('emptyNote')] };
    }
    if (judged.kind === ANSWER_RESULTS.RIGHT) return { ...judged, record };
    const error = record.error && describeError(t, record.error);
    return {
        ...judged,
        record,
        title: t('wrongBlanks', { count: wrongCount }),
        notes: [...(error ? [`${error.title}${t('sentenceEnd')}${error.message}`] : []), ...reasons],
    };
};

export const blankKind = {
    runsProgram: true,
    checkLabel: 'checkBlanks',
    runLocked: 'runLockedBlanks',
    prepare: async (course, step) => ({
        fields: Object.keys(step.blanks).map((key) => ({ key, expected: step.key[key] })),
        filledTable: await tableOf(course, step),
        goal: await goalOf(course, step),
    }),
    check: checkBlanks,
};

// --- 書きかえる ---

/** 書いたプログラムの、答えの欄の key。 */
export const PROGRAM_KEY = 'program';

/**
 * ほかの数で合わなかった 1 組の文。変えた所と、いまの表示とめざす表示（止まったときは、止まった行と理由）。
 * @param {function(string, object): string} t - 文言の関数。
 * @param {object} counterexample - 合わなかった 1 組（edit-judge.js の `counterexampleOf`）。
 * @param {string} counterexample.change - 数を替えた所（初めの 1 か所）。
 * @param {number} counterexample.places - 数を替えた所の数。
 * @param {?object} counterexample.error - 止まったときの誤り。
 * @param {?object} counterexample.row - 初めてちがう表示の行。
 * @returns {string} 文。
 */
const describeCounterexample = (t, { change, places, error, row }) => {
    // 1 か所だけ替えたと読むと、いまの表示が合わない
    const alteration = places > 1 ? t('changedPlaces', { change, count: places }) : t('changedPlace', { change });
    if (error) {
        const { title, message } = describeError(t, error);
        return t('otherNumbersStopped', { alteration, stopped: `${title}${t('sentenceEnd')}${message}` });
    }
    const shown = (text) => (text === null ? t('noLine') : t('shownText', { text }));
    const params = { alteration, now: shown(row.now), goal: shown(row.goal) };
    if (row.line === null) return t('otherNumbersShown', params);
    return t('otherNumbersShownAt', { ...params, line: row.line });
};

/**
 * 書きかえが正解でないときの文。
 * @param {function(string, object): string} t - 文言の関数。
 * @param {object} judged - 判定（edit-judge.js の `judgeEdit`）。
 * @param {?object} judged.counterexample - ほかの数で合わなかった 1 組。
 * @param {?object} judged.error - 止まったときの誤り。
 * @param {?string} judged.missingLine - 消えている元の行。
 * @param {string} judged.reason - 理由（`EDIT_REASONS`）。
 * @returns {{title: string, notes: Array<string>}} 文。
 */
export const describeEdit = (t, { counterexample, error, missingLine, reason }) => {
    if (reason === EDIT_REASONS.ERROR) {
        const { title, message } = describeError(t, error);
        return { title, notes: [message] };
    }
    if (reason === EDIT_REASONS.MISSING_LINE) {
        return { title: t('missingLine'), notes: [t('missingLineNote', { line: missingLine })] };
    }
    if (reason === EDIT_REASONS.OTHER_NUMBERS) {
        return {
            title: t('otherNumbers'),
            notes: [describeCounterexample(t, counterexample), t('otherNumbersNote')],
        };
    }
    return { title: t('wrongOutput'), notes: [t('wrongOutputNote')] };
};

const checkProgram = async ({ course, intl, step, values }) => {
    const t = translate(intl);
    const program = typeof values[PROGRAM_KEY] === 'string' ? values[PROGRAM_KEY] : step.src;
    const { ok, record, rows, ...judged } = await checkEdit(course, step, program);
    // 読めないプログラムは動かないので、「1 行ずつ見る」を出せない
    const shared = { rows, record: record.steps.length > 0 ? record : null };
    if (ok) return { ...shared, kind: ANSWER_RESULTS.RIGHT };
    return { ...shared, kind: ANSWER_RESULTS.WRONG, ...describeEdit(t, judged) };
};

export const editKind = {
    runsProgram: true,
    isEditable: true,
    checkLabel: 'runProgram',
    prepare: async (course, step) => ({
        answer: step.answer,
        fields: [],
        filledTable: await tableOf(course, step),
        goal: await goalOf(course, step),
    }),
    check: checkProgram,
};
