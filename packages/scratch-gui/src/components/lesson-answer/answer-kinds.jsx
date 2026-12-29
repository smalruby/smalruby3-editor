// 問題の種類（データの `kind`）ごとの部品。種類を足すときは、ここに 1 つ足し、
// lib/lessons/answer-problems/problem-lessons.js の READY_KINDS に入れる。
//
// 種類の形:
//   prepare(course, step) → {fields, table, …}   答え合わせに使うもの。fields は judge-answers.js の欄
//   Fields                                        答えを書く欄の部品
//   describe(intl, model, result, values) → {title, notes}   空・数でない・まちがいの文（正解の値は出さない）
//   startOf(model, trace, result) → number        まちがえたとき、「1 行ずつ見る」を始める時点
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { startOfRow } from '../../lib/lessons/answer-problems/follow-steps';
import { ANSWER_RESULTS, countFields, tableFields } from '../../lib/lessons/answer-problems/judge-answers';
import { PROBLEM_KINDS } from '../../lib/lessons/answer-problems/problem-kinds';
import { countAnswers, tableOf } from '../../lib/lessons/answer-problems/problem-program';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import AnswerInput from './answer-input.jsx';
import { answerMessage, lineLabel } from './answer-messages';
import AnswerTable from './answer-table.jsx';
import styles from './lesson-answer.css';

const fieldsPropTypes = {
    model: PropTypes.object.isRequired,
    onChange: PropTypes.func.isRequired,
    values: PropTypes.objectOf(PropTypes.string).isRequired,
    wrongKeys: PropTypes.arrayOf(PropTypes.string).isRequired,
};

const written = (values, key) => values[key].trim();

// --- 表を埋める ---

const TableFields = ({ model, onChange, values, wrongKeys }) => (
    <AnswerTable
        fields={model.fields}
        names={model.table.names}
        rows={model.table.rows}
        values={values}
        wrongKey={wrongKeys[0] || null}
        onChange={onChange}
    />
);
TableFields.propTypes = fieldsPropTypes;

const describeTable = (intl, { fields, table }, { kind, keys }, values) => {
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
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

// --- 回数を数える ---

const CountFields = ({ model, onChange, values, wrongKeys }) => {
    const intl = useIntl();
    return model.questions.map(({ text }, index) => {
        const key = String(index);
        return (
            <div className={styles.question} key={key}>
                <p className={styles.questionText}>{text}</p>
                <AnswerInput
                    fieldKey={key}
                    isNumeric
                    isWrong={wrongKeys.includes(key)}
                    label={text}
                    value={values[key]}
                    onChange={onChange}
                />{' '}
                {intl.formatMessage(answerMessage('times'))}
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
    const line = lineLabel(questions[keys[0]].line);
    return { title: t('wrongCount', { numbers }), notes: [t('followCount', { line })] };
};

const KINDS = {
    [PROBLEM_KINDS.TABLE]: {
        prepare: (course, step) => {
            const table = tableOf(course, step);
            return { fields: tableFields(table), table };
        },
        Fields: TableFields,
        describe: describeTable,
        startOf: ({ fields }, trace, { keys }) => startOfRow(trace, fields.find(({ key }) => key === keys[0]).row),
    },
    [PROBLEM_KINDS.COUNT]: {
        prepare: (course, step) => ({
            fields: countFields(countAnswers(course, step)),
            questions: step.questions,
            // 問いの上にいつも見せる、正しく埋まった表
            filledTable: tableOf(course, step),
        }),
        Fields: CountFields,
        describe: describeCount,
        startOf: () => 0,
    },
};

export default KINDS;
