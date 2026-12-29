// 左のプログラムに答えを書く種類（空欄・書きかえ）。形は answer-kinds.jsx。
import { EDIT_REASONS, judgeEdit, planEdit } from '../../lib/lessons/answer-problems/edit-judge';
import { ANSWER_RESULTS } from '../../lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../lib/lessons/answer-problems/judge-blanks';
import { goalOf, tableOf } from '../../lib/lessons/answer-problems/problem-program';
import { runEditPlan } from '../../lib/lessons/answer-problems/run-program';
import { TRACE_ERRORS } from '../../lib/lessons/answer-problems/trace-program';
import { answerMessage, lineLabel } from './answer-messages';

const translate = (intl) => (key, params) => intl.formatMessage(answerMessage(key), params);

/**
 * 止まったときの文（`(04) 行目で止まりました` と、その理由）。
 * @param {function(string, object): string} t - 文言の関数。
 * @param {{kind: string, line: ?number, message: string}} error - 誤り（trace-program.js）。
 * @returns {{title: string, message: string}} 文。
 */
const describeError = (t, { kind, line, message }) => {
    const isUnreadable = [TRACE_ERRORS.SYNTAX, TRACE_ERRORS.UNSUPPORTED].includes(kind);
    if (line === null) return { title: t(isUnreadable ? 'unreadable' : 'stopped'), message };
    return { title: t(isUnreadable ? 'unreadableAt' : 'stoppedAt', { line: lineLabel(line) }), message };
};

// --- 空欄を選ぶ ---

const checkBlanks = ({ course, intl, step, values }) => {
    const t = translate(intl);
    const { keys, reasons, trace, wrongCount, ...judged } = judgeBlanks(course, step, values);
    if (judged.kind === ANSWER_RESULTS.EMPTY) {
        const names = keys.join(t('blankSeparator'));
        return { ...judged, keys, title: t('emptyBlanks', { names }), notes: [t('emptyNote')] };
    }
    if (judged.kind === ANSWER_RESULTS.RIGHT) return { ...judged, trace };
    const error = trace.error && describeError(t, trace.error);
    return {
        ...judged,
        trace,
        title: t('wrongBlanks', { count: wrongCount }),
        notes: [...(error ? [`${error.title}${t('sentenceEnd')}${error.message}`] : []), ...reasons],
    };
};

export const blankKind = {
    runsProgram: true,
    checkLabel: 'checkBlanks',
    runLocked: 'runLockedBlanks',
    prepare: (course, step) => ({
        blanks: step.blanks,
        fields: Object.keys(step.blanks).map((key) => ({ key, expected: step.key[key] })),
        filledTable: tableOf(course, step),
        goal: goalOf(course, step),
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

const checkEdit = async ({ course, intl, step, values }) => {
    const t = translate(intl);
    const program = typeof values[PROGRAM_KEY] === 'string' ? values[PROGRAM_KEY] : step.src;
    const plan = planEdit(course, step, program);
    const results = await runEditPlan(plan);
    const { ok, rows, ...judged } = judgeEdit(plan, results);
    const [{ trace }] = results;
    // 実行器で追えない書き方（VM では動く）は、「1 行ずつ見る」を出せない
    const canFollow = !(trace.error && trace.error.kind === TRACE_ERRORS.UNSUPPORTED) && trace.steps.length > 0;
    const shared = { rows, trace: canFollow ? trace : null };
    if (ok) return { ...shared, kind: ANSWER_RESULTS.RIGHT };
    return { ...shared, kind: ANSWER_RESULTS.WRONG, ...describeEdit(t, judged) };
};

export const editKind = {
    runsProgram: true,
    isEditable: true,
    checkLabel: 'runProgram',
    prepare: (course, step) => ({
        answer: step.answer,
        fields: [],
        filledTable: tableOf(course, step),
        goal: goalOf(course, step),
    }),
    check: checkEdit,
};
