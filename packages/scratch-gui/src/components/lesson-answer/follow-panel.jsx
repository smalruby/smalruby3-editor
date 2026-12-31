// 「1 行ずつ見る」。日本語タブのエディタの下の端に出す（lesson-editor.jsx）。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useState } from 'react';
import { useIntl } from 'react-intl';
import { changedNames, isCutOff, nextStepAtLine } from '../../lib/lessons/answer-problems/follow-steps';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';
import ValueButton from './value-button.jsx';

/**
 * 行番号を押したとき・ボタンを押したときの動き。
 * @param {?{position: number, record: object}} follow - 記録と、見ている時点。
 * @param {function(number): void} onMove - 見る時点を替える。
 * @returns {{currentLine: ?number, goToLine: function(number): void, lastLine: ?number, move: function(number): void}}
 *   次に動く行・行番号を押したとき・進む先が無かった行・ボタンを押したとき。
 */
export const useFollow = (follow, onMove) => {
    const { position, record } = follow || { position: null, record: null };
    const [lastLine, setLastLine] = useState(null);
    useEffect(() => setLastLine(null), [position, record]);
    const move = useCallback(
        (to) => {
            setLastLine(null);
            onMove(to);
        },
        [onMove],
    );
    const goToLine = useCallback(
        (line) => {
            if (!record) return;
            const to = nextStepAtLine(record.steps, position, line);
            if (to === null) setLastLine(line);
            else onMove(to);
        },
        [onMove, position, record],
    );
    return { currentLine: record ? record.steps[position].line : null, goToLine, lastLine, move };
};

// 行番号を押しても進む先が無いときの文（文言のキー）
const noteOf = (record, position, line) => {
    if (isCutOff(record, line)) return 'goesOn';
    return record.steps[position].line === line ? 'lastTime' : 'noMore';
};

const FollowPanel = ({ lastLine = null, lineCount, onGoToLine, onMove, position, record }) => {
    const intl = useIntl();
    const [chosenLine, setChosenLine] = useState(1);
    const handleChooseLine = useCallback((e) => setChosenLine(Number(e.target.value)), []);
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const last = record.steps.length - 1;
    const { line, out, vars } = record.steps[position];
    const changed = changedNames(record.steps, position);
    const place = { now: position + 1, total: last + 1, line: line === null ? '' : lineLabel(line) };
    const note = lastLine === null ? null : t(noteOf(record, position, lastLine), { line: lineLabel(lastLine) });
    const moves = [
        ['first', 'followFirst', 0],
        ['back', 'followBack', Math.max(0, position - 1)],
        ['forward', 'followForward', Math.min(last, position + 1)],
        ['last', 'followLast', last],
    ];
    const names = Object.keys(vars);
    return (
        <section aria-label={t('followTitle')} className={styles.follow} data-testid="lesson-answer-follow">
            <div className={styles.followBar}>
                <strong>{t('followTitle')}</strong>
                {moves.map(([name, label, to]) => (
                    <ValueButton
                        className={styles.smallButton}
                        data-testid={`lesson-answer-follow-${name}`}
                        isLocked={to === position}
                        key={name}
                        value={to}
                        onPress={onMove}
                    >
                        <span>{t(label)}</span>
                    </ValueButton>
                ))}
                <span className={styles.followPosition} data-testid="lesson-answer-follow-position" role="status">
                    {t(line === null ? 'finished' : 'position', place)}
                </span>
                {/* 行番号を押すのと同じことを、キーボードでする所。フォーカスが来たときだけ見える */}
                <span className={styles.followJump}>
                    <select
                        aria-label={t('followLine')}
                        data-testid="lesson-answer-follow-line"
                        value={Math.min(chosenLine, lineCount)}
                        onChange={handleChooseLine}
                    >
                        {Array.from({ length: lineCount }, (_, index) => (
                            <option key={index} value={index + 1}>
                                {lineLabel(index + 1)}
                            </option>
                        ))}
                    </select>
                    <ValueButton
                        className={styles.smallButton}
                        data-testid="lesson-answer-follow-go"
                        value={Math.min(chosenLine, lineCount)}
                        onPress={onGoToLine}
                    >
                        <span>{t('followGo')}</span>
                    </ValueButton>
                </span>
            </div>
            {/* 読み上げに届くように、文が無いあいだも置いておく */}
            <div className={styles.followNote} data-testid="lesson-answer-follow-note" role="status">
                {note}
            </div>
            <div className={styles.variables} data-testid="lesson-answer-follow-variables">
                {names.length === 0 && t('noVariables')}
                {names.map((name) => (
                    <span className={styles.variable} data-changed={changed.includes(name)} key={name}>
                        {`${name} = ${formatValue(vars[name])}`}
                    </span>
                ))}
                {out > 0 && (
                    <span className={styles.variable}>
                        {t('printed', { text: record.out.slice(0, out).join(' / ') })}
                    </span>
                )}
            </div>
        </section>
    );
};

FollowPanel.propTypes = {
    // 行番号を押したが、進む先が無い行
    lastLine: PropTypes.number,
    // プログラムの行の数（約束の行は数えない）
    lineCount: PropTypes.number.isRequired,
    // 次にその行が動く所まで進む
    onGoToLine: PropTypes.func.isRequired,
    onMove: PropTypes.func.isRequired,
    position: PropTypes.number.isRequired,
    record: PropTypes.shape({ out: PropTypes.array.isRequired, steps: PropTypes.array.isRequired }).isRequired,
};

export default FollowPanel;
