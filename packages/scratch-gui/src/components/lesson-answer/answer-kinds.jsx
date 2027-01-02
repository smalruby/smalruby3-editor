// 問題の種類（データの `kind`）ごとの部品。種類を足すときは、ここに 1 つ足す。左のプログラムに答えを書く種類（空欄・書きかえ）は
// program-kinds.js。
//
// 種類の形:
//   prepare(course, step) → Promise<model>   答え合わせと描くのに使うもの（プログラムを VM で動かして求める）:
//     fields       答えの欄（judge-answers.js の形。［もう一度、自分で解く］で初めの欄へ移る）。`label` は欄の記号（ア）
//     asked        表や空欄といっしょに出す問い（データの `questions`）の欄。`fields` の終わりにも入れる
//     filledTable  問いの上にいつも見せる、正しく埋まった表
//     goal         めざす表示。あれば、いまの表示と並べた表（compare-table.jsx）を出す
//     answer       答えのプログラム（［答えを見て、まねる］で、欄に入れずに見せる）
//     record       はじめのプログラムを動かした記録（run-program.js の runProgram。表と回数）
//   check({course, intl, model, step, values}) → outcome   答え合わせ。動かすものは Promise を返す:
//     kind          ANSWER_RESULTS
//     title, notes  空・数でない・まちがいの文（表と回数では、正解の値を出さない）
//     keys          あてはまる欄。まちがいでは印を付ける欄（表は、文が知らせる初めの 1 欄だけ）
//     record, start 「1 行ずつ見る」の記録と、始める時点。無ければ出さない
//     rows          表示の比べ
//   Fields        右に出す、答えを書く欄の部品（左のプログラムに書く種類には無い）
//   checkLabel, runLocked   確かめるボタンの文言と、▶ を押せない理由（省くと［答え合わせ］）
//   runsProgram   ▶ でも確かめる。書き直したら、前の結果を消す
//   isEditable    プログラムを書きかえられるか
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { startOfRow } from '../../lib/lessons/answer-problems/follow-steps';
import {
    ANSWER_RESULTS,
    countFields,
    judgeFields,
    tableFields,
} from '../../lib/lessons/answer-problems/judge-answers';
import { PROBLEM_KINDS } from '../../lib/lessons/answer-problems/problem-kinds';
import { answerQuestions, askedAnswers, tableOf } from '../../lib/lessons/answer-problems/problem-program';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import AnswerChoice from './answer-choice.jsx';
import AnswerInput from './answer-input.jsx';
import { answerMessage, lineLabel } from './answer-messages';
import AnswerTable from './answer-table.jsx';
import styles from './lesson-answer.css';
import { blankKind, describeUnread, editKind } from './program-kinds';

const fieldsPropTypes = {
    model: PropTypes.object.isRequired,
    onChange: PropTypes.func.isRequired,
    values: PropTypes.objectOf(PropTypes.string).isRequired,
    wrongKeys: PropTypes.arrayOf(PropTypes.string).isRequired,
};

const written = (values, key) => values[key].trim();

// --- 表や空欄といっしょに出す問い ---

const AskedFields = ({ model, onChange, values, wrongKeys }) => {
    const intl = useIntl();
    return model.asked.map(({ key, label, expected }, index) => {
        const { options = null, text, unit = '' } = model.questions[index];
        const shared = {
            fieldKey: key,
            isWrong: wrongKeys.includes(key),
            label: `${label} ${text}`,
            onChange,
            value: values[key],
        };
        return (
            <div className={styles.question} key={key}>
                <p className={styles.questionText}>{`${label}\u3000${text}`}</p>
                {options ? (
                    <AnswerChoice
                        {...shared}
                        options={options}
                        prompt={intl.formatMessage(answerMessage('chooseBlank'), { name: label })}
                    />
                ) : (
                    <>
                        <AnswerInput {...shared} isNumeric={typeof expected === 'number'} /> {unit}
                    </>
                )}
            </div>
        );
    });
};
AskedFields.propTypes = fieldsPropTypes;

// --- 表を埋める ---

const TableFields = ({ model, onChange, values, wrongKeys }) => (
    <>
        <AnswerTable
            fields={model.cells}
            names={model.table.names}
            rows={model.table.rows}
            values={values}
            wrongKey={wrongKeys[0] || null}
            onChange={onChange}
        />
        <AskedFields model={model} values={values} wrongKeys={wrongKeys} onChange={onChange} />
    </>
);
TableFields.propTypes = fieldsPropTypes;

// 記号の付いた表と問い。初めにまちがえた 1 か所だけを知らせる
const describeLabelled = (t, { asked, fields }, judged, values) => {
    const unread = describeUnread(t, fields, judged, values);
    if (unread) return unread;
    const { key, label: name } = fields.find((field) => field.key === judged.keys[0]);
    if (asked.some((field) => field.key === key)) {
        return { title: t('wrongLabels', { names: name }), notes: [t('tableRight')] };
    }
    const wrote = t(key === fields[0].key ? 'wroteFirst' : 'wrote', { value: written(values, key) });
    return { title: t('wrongFirstLabel', { name }), notes: [wrote, t('readAgain')] };
};

const describeTable = (intl, model, judged, values) => {
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const { fields, table } = model;
    if (table.labels) return describeLabelled(t, model, judged, values);
    const { kind, keys } = judged;
    // 上から見て、初めの 1 か所だけを知らせる
    const { key, row, col } = fields.find((field) => field.key === keys[0]);
    const place = { row: row + 1, name: table.names[col] };
    if (kind === ANSWER_RESULTS.EMPTY) return { title: t('emptyCell', place), notes: [t('emptyNote')] };
    const value = written(values, key);
    if (kind === ANSWER_RESULTS.NOT_NUMBER) {
        return { title: t('notNumberCell', place), notes: [t('notNumberNote', { value })] };
    }
    // どの行かが分かるように、はじめから埋まっている列の値を添える（生徒が書く列の値は出さない）
    const givens = table.names
        .map((name, i) => ({ name, i }))
        .filter(({ i }) => table.given[row][i])
        .map(({ name, i }) => t('rowIs', { name, value: formatValue(table.rows[row][i]) }));
    const wrote = t(key === fields[0].key ? 'wroteFirst' : 'wrote', { value });
    return { title: t('wrongCell', place), notes: [[...givens, wrote].join(''), t('followCell')] };
};

// --- 回数を数える・途中の値を読む ---

const CountFields = ({ model, onChange, values, wrongKeys }) => {
    const intl = useIntl();
    return model.fields.map(({ key, expected }, index) => {
        const { of, text, unit } = model.questions[index];
        return (
            <div className={styles.question} key={key}>
                <p className={styles.questionText}>{text}</p>
                <AnswerInput
                    fieldKey={key}
                    isNumeric={typeof expected === 'number'}
                    isWrong={wrongKeys.includes(key)}
                    label={text}
                    value={values[key]}
                    onChange={onChange}
                />{' '}
                {of === 'value' ? unit : intl.formatMessage(answerMessage('times'))}
            </div>
        );
    });
};
CountFields.propTypes = fieldsPropTypes;

const describeCount = (intl, { questions }, { kind, keys }, values) => {
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const number = Number(keys[0]) + 1;
    if (kind === ANSWER_RESULTS.EMPTY) return { title: t('emptyCount', { number }), notes: [t('emptyNote')] };
    if (kind === ANSWER_RESULTS.NOT_NUMBER) {
        const value = written(values, keys[0]);
        return { title: t('notNumberCount', { number }), notes: [t('notNumberNote', { value })] };
    }
    const numbers = keys.map((key) => t('number', { number: Number(key) + 1 })).join(t('and'));
    // 数え方と、値の読み方は、それぞれ初めの 1 問の分だけを出す
    const wrong = keys.map((key) => questions[key]);
    const count = wrong.find(({ of }) => of !== 'value');
    const value = wrong.find(({ of }) => of === 'value');
    return {
        title: t('wrongCount', { numbers }),
        notes: [
            ...(count ? [t('followCount', { line: lineLabel(count.line) })] : []),
            ...(value ? [t('followValue', { name: value.col })] : []),
        ],
    };
};

/**
 * 右の欄に答えを書く種類（表・回数）の、答え合わせ。
 * @param {function(object, object, object, object): object} describe - まちがいの文。
 * @param {function(object, object): number} startOf - まちがえたとき、「1 行ずつ見る」を始める時点。
 * @returns {function(object): object} 種類の `check`。
 */
const checkFields =
    (describe, startOf) =>
    ({ intl, model, values }) => {
        const { record } = model;
        const judged = judgeFields(model.fields, values);
        if (judged.kind === ANSWER_RESULTS.RIGHT) return { ...judged, record };
        const outcome = { ...judged, ...describe(intl, model, judged, values) };
        // 空と数でないものは、答えた回数に数えない
        return judged.kind === ANSWER_RESULTS.WRONG ? { ...outcome, record, start: startOf(model, judged) } : outcome;
    };

const checkTable = checkFields(describeTable, ({ fields, record }, { keys }) =>
    record ? startOfRow(record, fields.find(({ key }) => key === keys[0]).row) : 0,
);

/**
 * 表の答え合わせ。文が知らせる初めの 1 欄だけを `keys` に残す（ほかのまちがいも渡すと、書き直したときに印がそこへ移る）。
 * @param {object} given - 種類の `check` に渡るもの。
 * @returns {object} 結果。
 */
const checkFirstCell = (given) => {
    const { keys, ...outcome } = checkTable(given);
    return keys ? { ...outcome, keys: keys.slice(0, 1) } : outcome;
};

const KINDS = {
    [PROBLEM_KINDS.TABLE]: {
        prepare: async (course, step) => {
            const table = await tableOf(course, step);
            const cells = tableFields(table);
            const asked = await askedAnswers(course, step);
            return {
                asked,
                cells,
                fields: [...cells, ...asked],
                questions: step.questions,
                table,
                record: table.record,
            };
        },
        Fields: TableFields,
        check: checkFirstCell,
    },
    [PROBLEM_KINDS.COUNT]: {
        prepare: async (course, step) => {
            const filledTable = await tableOf(course, step);
            const { answers, record } = await answerQuestions(course, step);
            return { fields: countFields(answers), questions: step.questions, filledTable, record };
        },
        Fields: CountFields,
        check: checkFields(describeCount, () => 0),
    },
    [PROBLEM_KINDS.BLANK]: { ...blankKind, Fields: AskedFields },
    [PROBLEM_KINDS.EDIT]: editKind,
};

export default KINDS;
