// 左のプログラムに答えを書く種類（空欄・書きかえ）。形は answer-kinds.jsx。
import { EDIT_REASONS, checkEdit } from '../../lib/lessons/answer-problems/edit-judge';
import { ANSWER_RESULTS, judgeFields } from '../../lib/lessons/answer-problems/judge-answers';
import { judgeBlanks } from '../../lib/lessons/answer-problems/judge-blanks';
import { askedAnswers, goalOf, tableOf } from '../../lib/lessons/answer-problems/problem-program';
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

/**
 * 記号の付いた欄が、空いている・数でないときの文。
 * @param {function(string, object): string} t - 文言の関数。
 * @param {Array<{key: string, label: string}>} fields - 欄。
 * @param {{kind: string, keys: Array<string>}} judged - 結果と、あてはまる欄。
 * @param {object} values - 書いた答え。
 * @returns {?{title: string, notes: Array<string>}} 文。ほかの結果なら null。
 */
export const describeUnread = (t, fields, { kind, keys }, values) => {
    const names = fields.filter(({ key }) => keys.includes(key)).map(({ label }) => label);
    if (kind === ANSWER_RESULTS.EMPTY) {
        return { title: t('emptyLabels', { names: names.join(t('blankSeparator')) }), notes: [t('emptyNote')] };
    }
    if (kind === ANSWER_RESULTS.NOT_NUMBER) {
        const note = t('notNumberNote', { value: values[keys[0]].trim() });
        return { title: t('notNumberLabel', { name: names[0] }), notes: [note] };
    }
    return null;
};

// --- 空欄を選ぶ ---

const checkBlanks = async ({ course, intl, model, step, values }) => {
    const t = translate(intl);
    const join = (names) => names.join(t('blankSeparator'));
    const asked = judgeFields(model.asked, values);
    const { keys, isByChance, isCarriedWrong, reasons, record, wrongCount, ...judged } = await judgeBlanks(
        course,
        step,
        values,
    );
    const empty = [
        ...(judged.kind === ANSWER_RESULTS.EMPTY ? keys : []),
        ...(asked.kind === ANSWER_RESULTS.EMPTY ? asked.keys : []),
    ];
    if (empty.length > 0) {
        const outcome = { kind: ANSWER_RESULTS.EMPTY, keys: empty };
        if (model.asked.length > 0) return { ...outcome, ...describeUnread(t, model.fields, outcome, values) };
        return { ...outcome, title: t('emptyBlanks', { names: join(empty) }), notes: [t('emptyNote')] };
    }
    if (asked.kind === ANSWER_RESULTS.NOT_NUMBER) {
        return { ...asked, ...describeUnread(t, model.fields, asked, values) };
    }
    const wrongAsked = asked.keys || [];
    if (judged.kind === ANSWER_RESULTS.RIGHT && wrongAsked.length === 0) return { ...judged, record };
    const askedWrong = t('wrongLabels', { names: join(wrongAsked) });
    // 印を付けるのは問いだけ。空欄は、いくつちがうかだけを知らせる
    const wrong = { ...judged, kind: ANSWER_RESULTS.WRONG, keys: wrongAsked, record };
    if (wrongCount === 0) return { ...wrong, title: askedWrong, notes: [t('blanksRight')] };
    const error = record.error && describeError(t, record.error);
    return {
        ...wrong,
        title: t('wrongBlanks', { count: wrongCount + wrongAsked.length }),
        notes: [
            ...(error ? [`${error.title}${t('sentenceEnd')}${error.message}`] : []),
            ...(isByChance ? [t('goalByChance')] : []),
            ...(isCarriedWrong ? [t('wrongCarried', { names: join(step.carried.names) })] : []),
            ...reasons,
            ...(wrongAsked.length > 0 ? [`${askedWrong}${t('sentenceEnd')}`] : []),
        ],
    };
};

export const blankKind = {
    runsProgram: true,
    checkLabel: 'checkBlanks',
    runLocked: 'runLockedBlanks',
    prepare: async (course, step) => {
        const asked = await askedAnswers(course, step);
        return {
            asked,
            fields: [
                ...Object.keys(step.blanks).map((key) => ({ key, label: key, expected: step.key[key] })),
                ...asked,
            ],
            filledTable: await tableOf(course, step),
            goal: await goalOf(course, step),
            questions: step.questions,
        };
    },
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
