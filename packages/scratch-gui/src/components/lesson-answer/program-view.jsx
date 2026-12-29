// 左の列: 書きかえられないプログラムと、「1 行ずつ見る」。行番号は問題文と同じ (01) から。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { changedNames, nextStepAtLine } from '../../lib/lessons/answer-problems/follow-steps';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import codeIcon from '../gui/icon--code.svg';
import costumesIcon from '../gui/icon--costumes.svg';
import japaneseIcon from '../gui/icon--japanese.svg';
import rubyIcon from '../gui/icon--ruby.svg';
import soundsIcon from '../gui/icon--sounds.svg';
import iconPlay from '../ruby-toolbar/icon--play.svg';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';

// エディタのタブの絵（押せない）。日本語タブのプログラムだと分かるように見せるだけで、文言はエディタのものを使う
const TABS = [
    { id: 'gui.gui.codeTab', defaultMessage: 'Code', icon: codeIcon },
    { id: 'gui.gui.costumesTab', defaultMessage: 'Costumes', icon: costumesIcon },
    { id: 'gui.gui.soundsTab', defaultMessage: 'Sounds', icon: soundsIcon },
    { id: 'gui.smalruby3.gui.rubyTab', defaultMessage: 'Ruby', icon: rubyIcon },
    { id: 'gui.smalruby3.gui.japaneseTab', defaultMessage: 'Japanese', icon: japaneseIcon, isCurrent: true },
];

// 押すと onPress(value) を呼ぶボタン（並べて描くときに使う）
const ValueButton = ({ children, onPress, value, ...props }) => {
    const handleClick = useCallback(() => onPress(value), [onPress, value]);
    return (
        <button type="button" {...props} onClick={handleClick}>
            {children}
        </button>
    );
};

ValueButton.propTypes = {
    children: PropTypes.node.isRequired,
    onPress: PropTypes.func.isRequired,
    value: PropTypes.number.isRequired,
};

const FollowPanel = ({ missingLine = null, onMove, position, trace }) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const last = trace.steps.length - 1;
    const { line, out, vars } = trace.steps[position];
    const changed = changedNames(trace.steps, position);
    const place = { now: position + 1, total: last + 1, line: line === null ? '' : lineLabel(line) };
    let status = t(line === null ? 'finished' : 'position', place);
    if (missingLine !== null) status = t('noMore', { line: lineLabel(missingLine) });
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
                        key={name}
                        value={to}
                        onPress={onMove}
                    >
                        {t(label)}
                    </ValueButton>
                ))}
                <span className={styles.followPosition} data-testid="lesson-answer-follow-position" role="status">
                    {status}
                </span>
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
                        {t('printed', { text: trace.out.slice(0, out).join(' / ') })}
                    </span>
                )}
            </div>
        </section>
    );
};

FollowPanel.propTypes = {
    // 行番号を押したが、この先は動かない行
    missingLine: PropTypes.number,
    onMove: PropTypes.func.isRequired,
    position: PropTypes.number.isRequired,
    trace: PropTypes.shape({ out: PropTypes.array.isRequired, steps: PropTypes.array.isRequired }).isRequired,
};

const ProgramView = ({
    canRun,
    markedLine = null,
    onMove,
    onRun,
    position = null,
    program,
    promises = [],
    trace,
}) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const [missingLine, setMissingLine] = useState(null);
    useEffect(() => setMissingLine(null), [position]);
    const currentLine = position === null ? null : trace.steps[position].line;
    const currentRef = useRef(null);
    useEffect(() => {
        const element = currentRef.current;
        if (element && element.scrollIntoView) element.scrollIntoView({ block: 'nearest' });
    }, [currentLine, position]);
    const handleMove = useCallback(
        (to) => {
            setMissingLine(null);
            onMove(to);
        },
        [onMove],
    );
    const goToLine = useCallback(
        (line) => {
            const to = nextStepAtLine(trace.steps, position, line);
            if (to === null) setMissingLine(line);
            else onMove(to);
        },
        [onMove, position, trace],
    );
    return (
        <section aria-label={t('program')} className={styles.program}>
            <div aria-hidden="true" className={styles.tabs}>
                {TABS.map(({ icon, isCurrent, ...message }) => (
                    <span className={classNames(styles.tab, { [styles.currentTab]: isCurrent })} key={message.id}>
                        <img alt="" draggable={false} src={icon} />
                        <FormattedMessage {...message} />
                    </span>
                ))}
            </div>
            <div className={styles.editor}>
                <div className={styles.toolbar}>
                    {/* 押せないあいだもフォーカスとツールチップが届くように、disabled ではなく aria-disabled にする */}
                    <button
                        aria-disabled={!canRun}
                        aria-label={t('run')}
                        className={styles.runButton}
                        data-testid="lesson-answer-run"
                        title={t(canRun ? 'run' : 'runLocked')}
                        type="button"
                        onClick={canRun ? onRun : null}
                    >
                        <img alt="" draggable={false} src={iconPlay} />
                    </button>
                    <span>{t('readOnly')}</span>
                    {promises.length > 0 && (
                        <span className={styles.promise} data-testid="lesson-answer-promise">
                            {t('promise', { text: promises.join(' ') })}
                        </span>
                    )}
                </div>
                <div className={styles.languageBand}>
                    <FormattedMessage
                        defaultMessage="Japanese (the notation of the Common Test)"
                        id="gui.rubyTab.japaneseLanguageBand"
                    />
                </div>
                {/* はみ出したときに、キーボードでも送れるように tabIndex を付ける */}
                <div
                    aria-label={t('program')}
                    className={styles.code}
                    data-testid="lesson-answer-program"
                    role="group"
                    tabIndex={0}
                >
                    {program.split('\n').map((text, index) => {
                        const line = index + 1;
                        const isCurrent = line === currentLine;
                        return (
                            <div
                                aria-current={isCurrent ? 'step' : null}
                                className={styles.line}
                                data-marked={line === markedLine}
                                data-testid={`lesson-answer-line-${line}`}
                                key={line}
                                ref={isCurrent ? currentRef : null}
                            >
                                {position === null ? (
                                    <span className={styles.lineNumber}>{lineLabel(line)}</span>
                                ) : (
                                    <ValueButton
                                        aria-label={t('goToLine', { line: lineLabel(line) })}
                                        className={styles.lineNumber}
                                        data-testid={`lesson-answer-line-number-${line}`}
                                        value={line}
                                        onPress={goToLine}
                                    >
                                        {lineLabel(line)}
                                    </ValueButton>
                                )}
                                <span className={styles.lineText}>{text}</span>
                            </div>
                        );
                    })}
                </div>
                {position !== null && (
                    <FollowPanel missingLine={missingLine} position={position} trace={trace} onMove={handleMove} />
                )}
            </div>
        </section>
    );
};

ProgramView.propTypes = {
    // 動かせるか（1 回答えるか、答えを見るまで動かせない）
    canRun: PropTypes.bool.isRequired,
    // 問題文で指す行（色を付ける）
    markedLine: PropTypes.number,
    onMove: PropTypes.func.isRequired,
    onRun: PropTypes.func.isRequired,
    // 「1 行ずつ見る」で見ている時点。null なら出さない
    position: PropTypes.number,
    program: PropTypes.string.isRequired,
    // 問題の約束（「すべての配列の添字は 1 から始まる。」など）
    promises: PropTypes.arrayOf(PropTypes.string),
    trace: PropTypes.shape({ steps: PropTypes.array.isRequired }).isRequired,
};

export default ProgramView;
