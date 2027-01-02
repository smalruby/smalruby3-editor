// 答えを書く問題の、右の列の画面（lesson-answer.jsx・practice-*.jsx）が共有する部品。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useIntl } from 'react-intl';
import { publishLessonProgram } from '../../lib/lessons/answer-problems/lesson-program';
import KINDS from './answer-kinds.jsx';
import { answerMessage } from './answer-messages';
import AnswerTable from './answer-table.jsx';
import styles from './lesson-answer.css';

/** 右の列の幅（px）。ステージの「大」と同じ。レッスンのあいだだけこの幅にする。 */
const COLUMN_WIDTH = 480;
/** ステージの左右の枠の太さ（コンソールの場所と同じ。smalruby-console-slot.jsx）。 */
const STAGE_BORDERS = '0.125rem';

// 問題 → 答え合わせに使うもの（はじめのプログラムを VM で動かして求める）。ほかへ移って戻ったときに、もう一度動かさない
const models = new WeakMap();
/**
 * 答え合わせと描くのに使うもの。
 * @param {object} course - 問題のコース。
 * @param {object} step - 問題。
 * @returns {Promise<object>} answer-kinds.jsx の model。
 */
export const prepareModel = (course, step) => {
    if (!models.has(step)) {
        const prepared = KINDS[step.kind].prepare(course, step);
        models.set(step, prepared);
        prepared.catch(() => models.delete(step));
    }
    return models.get(step);
};

/**
 * 日本語タブのエディタに見せる。部品が消えたら、おわる。
 * @param {object} shown - 見せるもの（形は lesson-answer.jsx の `shown`）。描くたびに作り直さないこと。
 */
export const usePublishedProgram = (shown) => {
    useLayoutEffect(() => publishLessonProgram(shown), [shown]);
    useLayoutEffect(() => () => publishLessonProgram(null), []);
};

/**
 * Enter で次の欄へ。最後の欄からは、`data-check` の付いたボタンへ（変換を決める Enter では動かない）。
 * @param {React.KeyboardEvent} e - keydown。
 */
export const moveToNextField = (e) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229 || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    const inputs = [...e.currentTarget.querySelectorAll('[data-field]')];
    const next = inputs[inputs.indexOf(e.target) + 1] || e.currentTarget.querySelector('[data-check]');
    if (next) next.focus();
};

/**
 * いっしょに見せる表に、生徒が書いた値を入れる。正しい値は残さない。
 * @param {{given: Array<Array<?number>>, rows: Array<Array>}} table - 表（problem-program.js の tableOf）。
 * @param {object} values - 欄の key → 書いた文字。
 * @returns {Array<Array>} 行。書いていない欄は null。
 */
const writtenRows = ({ given, rows }, values) =>
    rows.map((cells, row) =>
        cells.map((value, col) => (given[row][col] === 0 ? values[`${row}-${col}`] || null : value)),
    );

// 右の列の箱。開いたときにフォーカスを置くので、`label` を読み上げの名前にする。
// `isScored`（点の付く問題）は、低い画面で余白をもう少し詰める目印。`showsFocus` は、箱にフォーカスがあるときに枠を見せるか
export const AnswerPanel = ({ children, isScored = false, label, showsFocus = false, testId }) => {
    const ref = useRef(null);
    useEffect(() => ref.current.focus({ preventScroll: true }), []);
    // エディタは keyup の既定の動きを止める（lib/vm-listener-hoc.jsx）。この画面のボタンは Space でも押せるように届けない
    const stopKeyUp = useCallback((e) => e.stopPropagation(), []);
    return (
        <section
            aria-label={label}
            className={styles.panel}
            data-scored={isScored}
            data-shows-focus={showsFocus}
            data-testid={testId}
            ref={ref}
            style={{ width: `calc(${COLUMN_WIDTH}px + ${STAGE_BORDERS})` }}
            tabIndex={-1}
            onKeyUp={stopKeyUp}
        >
            {children}
        </section>
    );
};

AnswerPanel.propTypes = {
    children: PropTypes.node,
    isScored: PropTypes.bool,
    label: PropTypes.string.isRequired,
    showsFocus: PropTypes.bool,
    testId: PropTypes.string.isRequired,
};

// 問題の文（題材の文はたたんで出す）
export const ProblemText = ({ step }) => {
    const intl = useIntl();
    return (
        <>
            {step.story && (
                <details className={styles.story} data-testid="lesson-answer-story">
                    <summary>{intl.formatMessage(answerMessage('story'))}</summary>
                    {step.story.map((text, index) => (
                        <p className={styles.text} key={index}>
                            {text}
                        </p>
                    ))}
                </details>
            )}
            {step.text.map((text, index) => (
                <p className={styles.text} key={index}>
                    {text}
                </p>
            ))}
        </>
    );
};

ProblemText.propTypes = {
    step: PropTypes.shape({
        // 題材の文（たたんで出す）
        story: PropTypes.arrayOf(PropTypes.string),
        text: PropTypes.arrayOf(PropTypes.string).isRequired,
    }).isRequired,
};

// 問いの上にいつも見せる、前の問題の表
export const EarlierTable = ({ table, tableValues = null, title = null }) => {
    const intl = useIntl();
    const shown = title || intl.formatMessage(answerMessage('filledTable'));
    return (
        <div className={styles.filledTable}>
            <h2 className={styles.heading}>
                {tableValues ? intl.formatMessage(answerMessage('yourTable'), { title: shown }) : shown}
            </h2>
            <AnswerTable names={table.names} rows={tableValues ? writtenRows(table, tableValues) : table.rows} />
        </div>
    );
};

EarlierTable.propTypes = {
    table: PropTypes.shape({
        given: PropTypes.arrayOf(PropTypes.array).isRequired,
        names: PropTypes.arrayOf(PropTypes.string).isRequired,
        rows: PropTypes.arrayOf(PropTypes.array).isRequired,
    }).isRequired,
    // 生徒が書いた値（earlier-answers.js）。null なら正しい表を出す
    tableValues: PropTypes.objectOf(PropTypes.string),
    // 省くと「埋めた表」
    title: PropTypes.string,
};
