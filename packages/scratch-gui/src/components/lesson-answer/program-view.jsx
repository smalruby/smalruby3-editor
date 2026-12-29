// 左の列: プログラム（見るだけ・空欄を選ぶ・書きかえる）と、「1 行ずつ見る」。行番号は問題文と同じ (01) から。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { changedNames, isCutOff, nextStepAtLine } from '../../lib/lessons/answer-problems/follow-steps';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import codeIcon from '../gui/icon--code.svg';
import costumesIcon from '../gui/icon--costumes.svg';
import japaneseIcon from '../gui/icon--japanese.svg';
import rubyIcon from '../gui/icon--ruby.svg';
import soundsIcon from '../gui/icon--sounds.svg';
import iconPlay from '../ruby-toolbar/icon--play.svg';
import { answerMessage, lineLabel } from './answer-messages';
import styles from './lesson-answer.css';
import { ValueButton } from './line-number.jsx';
import ProgramEditor, { applyEdit } from './program-editor.jsx';
import ProgramLines from './program-lines.jsx';

// エディタのタブの絵（押せない）。日本語タブのプログラムだと分かるように見せるだけで、文言はエディタのものを使う
const TABS = [
    { id: 'gui.gui.codeTab', defaultMessage: 'Code', icon: codeIcon },
    { id: 'gui.gui.costumesTab', defaultMessage: 'Costumes', icon: costumesIcon },
    { id: 'gui.gui.soundsTab', defaultMessage: 'Sounds', icon: soundsIcon },
    { id: 'gui.smalruby3.gui.rubyTab', defaultMessage: 'Ruby', icon: rubyIcon },
    { id: 'gui.smalruby3.gui.japaneseTab', defaultMessage: 'Japanese', icon: japaneseIcon, isCurrent: true },
];

// 行番号を押しても進む先が無いときの文（文言のキー）
const noteOf = (trace, position, line) => {
    if (isCutOff(trace, line)) return 'goesOn';
    return trace.steps[position].line === line ? 'lastTime' : 'noMore';
};

const FollowPanel = ({ lastLine = null, onMove, position, trace }) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const last = trace.steps.length - 1;
    const { line, out, vars } = trace.steps[position];
    const changed = changedNames(trace.steps, position);
    const place = { now: position + 1, total: last + 1, line: line === null ? '' : lineLabel(line) };
    const note = lastLine === null ? null : t(noteOf(trace, position, lastLine), { line: lineLabel(lastLine) });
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
                        {t('printed', { text: trace.out.slice(0, out).join(' / ') })}
                    </span>
                )}
            </div>
        </section>
    );
};

FollowPanel.propTypes = {
    // 行番号を押したが、進む先が無い行
    lastLine: PropTypes.number,
    onMove: PropTypes.func.isRequired,
    position: PropTypes.number.isRequired,
    trace: PropTypes.shape({ out: PropTypes.array.isRequired, steps: PropTypes.array.isRequired }).isRequired,
};

const EDITOR_HELP_ID = 'lesson-answer-editor-help';

const ProgramView = ({
    blanks = null,
    canRun,
    firstProgram = null,
    follow = null,
    markedLine = null,
    onBlank = null,
    onMove,
    onRun,
    onWrite = null,
    program,
    promises = [],
    runLocked = 'runLocked',
    values = {},
}) => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    const { position, trace } = follow || { position: null, trace: null };
    const [lastLine, setLastLine] = useState(null);
    useEffect(() => setLastLine(null), [position]);
    const currentLine = trace ? trace.steps[position].line : null;
    const currentRef = useRef(null);
    useEffect(() => {
        const element = currentRef.current;
        if (element && element.scrollIntoView) element.scrollIntoView({ block: 'nearest' });
        // 足した文の分だけプログラムの欄が低くなるので、文が出たときも光る行を見せる
    }, [currentLine, lastLine, position]);
    const handleMove = useCallback(
        (to) => {
            setLastLine(null);
            onMove(to);
        },
        [onMove],
    );
    const goToLine = useCallback(
        (line) => {
            const to = nextStepAtLine(trace.steps, position, line);
            if (to === null) setLastLine(line);
            else onMove(to);
        },
        [onMove, position, trace],
    );
    const fieldRef = useRef(null);
    const handleReset = useCallback(() => {
        applyEdit(fieldRef.current, {
            from: 0,
            to: fieldRef.current.value.length,
            insert: firstProgram,
            start: 0,
            end: 0,
        });
    }, [firstProgram]);
    const shared = { currentLine, currentRef, onLine: trace ? goToLine : null, program };
    return (
        <section aria-label={t('program')} className={styles.program} data-testid="lesson-answer-program-area">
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
                        title={t(canRun ? 'run' : runLocked)}
                        type="button"
                        onClick={canRun ? onRun : null}
                    >
                        <img alt="" draggable={false} src={iconPlay} />
                    </button>
                    {onWrite ? (
                        <>
                            <button
                                className={styles.smallButton}
                                data-testid="lesson-answer-reset"
                                type="button"
                                onClick={handleReset}
                            >
                                {t('reset')}
                            </button>
                            <span id={EDITOR_HELP_ID}>{t('editorHelp')}</span>
                        </>
                    ) : (
                        <span>{t('readOnly')}</span>
                    )}
                </div>
                <div className={styles.languageBand}>
                    <FormattedMessage
                        defaultMessage="Japanese (the notation of the Common Test)"
                        id="gui.rubyTab.japaneseLanguageBand"
                    />
                    {promises.length > 0 && (
                        <span className={styles.promise} data-testid="lesson-answer-promise">
                            {t('promise', { text: promises.join(' ') })}
                        </span>
                    )}
                </div>
                {/* はみ出したときに、キーボードでも送れるように tabIndex を付ける（書きかえでは、中の欄に止まれる） */}
                <div
                    aria-label={t('program')}
                    className={styles.code}
                    data-testid="lesson-answer-program"
                    role="group"
                    tabIndex={onWrite ? null : 0}
                >
                    {onWrite ? (
                        <ProgramEditor {...shared} fieldRef={fieldRef} helpId={EDITOR_HELP_ID} onChange={onWrite} />
                    ) : (
                        <ProgramLines
                            {...shared}
                            blanks={blanks}
                            markedLine={markedLine}
                            values={values}
                            onBlank={onBlank}
                        />
                    )}
                </div>
                {trace && <FollowPanel lastLine={lastLine} position={position} trace={trace} onMove={handleMove} />}
            </div>
        </section>
    );
};

ProgramView.propTypes = {
    // プログラムの中の空欄の選択肢（記号 → 選択肢）
    blanks: PropTypes.objectOf(PropTypes.arrayOf(PropTypes.string)),
    // 動かせるか（1 回答えるか、答えを見るまで動かせない）
    canRun: PropTypes.bool.isRequired,
    // ［はじめに戻す］で入れるプログラム（書きかえられるときだけ）
    firstProgram: PropTypes.string,
    // 「1 行ずつ見る」の記録と、見ている時点。null なら出さない
    follow: PropTypes.shape({
        position: PropTypes.number.isRequired,
        trace: PropTypes.shape({ steps: PropTypes.array.isRequired }).isRequired,
    }),
    // 問題文で指す行（色を付ける）
    markedLine: PropTypes.number,
    onBlank: PropTypes.func,
    onMove: PropTypes.func.isRequired,
    onRun: PropTypes.func.isRequired,
    // プログラムを書きかえた。無ければ、書きかえられない
    onWrite: PropTypes.func,
    program: PropTypes.string.isRequired,
    // 問題の約束（「すべての配列の添字は 1 から始まる。」など）
    promises: PropTypes.arrayOf(PropTypes.string),
    // ▶ を押せない理由（文言のキー）
    runLocked: PropTypes.string,
    // 選んだもの（記号 → 選択肢）
    values: PropTypes.objectOf(PropTypes.string),
};

export default ProgramView;
