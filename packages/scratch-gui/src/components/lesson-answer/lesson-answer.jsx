// 答えを書く問題の、右の列のレッスンの欄（問い・答えを書く欄・答え合わせ・結果・表示の出力）。プログラムと「1 行ずつ見る」は、
// いつもの日本語タブのエディタに出す（lib/lessons/answer-problems/lesson-program.js で渡す）。
// 種類ごとのちがい（欄・答え合わせ・まちがいの文）は answer-kinds.jsx。問題のデータだけで動き、コースの名前は書かない。
import { settingsSentences } from '@smalruby/ja-notation';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { ANSWER_RESULTS } from '../../lib/lessons/answer-problems/judge-answers';
import { publishLessonProgram } from '../../lib/lessons/answer-problems/lesson-program';
import { fillBlanks, programOf, sourceOf } from '../../lib/lessons/answer-problems/problem-program';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import KINDS from './answer-kinds.jsx';
import { answerMessage } from './answer-messages';
import AnswerProgram from './answer-program.jsx';
import AnswerTable from './answer-table.jsx';
import CompareTable from './compare-table.jsx';
import styles from './lesson-answer.css';
import { PROGRAM_KEY } from './program-kinds';

/** 答えを見たときの結果（judge-answers.js の結果に足す）。 */
const SEEN = 'seen';
/** 動かす道具の側の失敗。答えたことにしない。 */
const FAILED = 'failed';

/** 右の列の幅（px）。ステージの「大」と同じ。レッスンのあいだだけこの幅にする。 */
const COLUMN_WIDTH = 480;
/** ステージの左右の枠の太さ（コンソールの場所と同じ。smalruby-console-slot.jsx）。 */
const STAGE_BORDERS = '0.125rem';

const scrollTo = (element) => {
    if (element && element.scrollIntoView) element.scrollIntoView({ block: 'nearest' });
};

const LessonAnswer = ({
    answer,
    completed,
    course,
    isFirst = false,
    nextLabel,
    onAnswer,
    onAnswered,
    onCompleted,
    onJudged = null,
    onNext,
    onSetAnswers,
    step,
}) => {
    const intl = useIntl();
    const t = useCallback((key, params) => intl.formatMessage(answerMessage(key), params), [intl]);
    const kind = KINDS[step.kind];
    const model = useMemo(() => kind.prepare(course, step), [kind, course, step]);
    const firstProgram = useMemo(() => programOf(course, step), [course, step]);
    const written = kind.isEditable ? answer.values[PROGRAM_KEY] : null;
    const program = typeof written === 'string' ? written : firstProgram;
    const promises = useMemo(
        () => settingsSentences(course.settings || {}).map((sentence) => sentence.replace(/^#\s*/, '')),
        [course],
    );

    const screenRef = useRef(null);
    const messageRef = useRef(null);
    const footRef = useRef(null);
    const consoleRef = useRef(null);
    const answerProgramRef = useRef(null);
    // 答え合わせの結果。`{kind, keys, title, notes, rows}`。kind は ANSWER_RESULTS か SEEN
    const [result, setResult] = useState(null);
    // まちがえた欄の印。書き直した欄から外す
    const [wrongKeys, setWrongKeys] = useState([]);
    // 「1 行ずつ見る」の記録と、見ている時点
    const [follow, setFollow] = useState(null);
    const [consoleShown, setConsoleShown] = useState(false);
    // 答えのプログラムを見せるよう頼んだ回数。0 なら出さない（もう一度押したら、またそこまで送る）
    const [answerProgramAsked, setAnswerProgramAsked] = useState(0);
    // 「できた」を伝えるのは、チャレンジを開くごとに 1 回だけ（ほかのコースの判定と同じ）
    const completedRef = useRef(false);
    // いま動かしているもの。書き直した・ほかへ移ったあとに終わった結果は、使わない
    const runningRef = useRef(null);
    useEffect(
        () => () => {
            runningRef.current = null;
        },
        [],
    );

    useEffect(() => screenRef.current.focus({ preventScroll: true }), []);

    const isSolved = Boolean(result) && [ANSWER_RESULTS.RIGHT, SEEN].includes(result.kind);
    const focusField = useCallback((key) => {
        // 空欄は、エディタの中にある
        const input = document.querySelector(`[data-field="${key}"]`);
        if (input) input.focus();
    }, []);

    // 結果が出たら、文と、その下のボタンが見える所まで送る。直す所が決まっているときは、その欄へ移る
    useEffect(() => {
        if (!result) return;
        scrollTo(messageRef.current);
        scrollTo(footRef.current);
        if ([ANSWER_RESULTS.EMPTY, ANSWER_RESULTS.NOT_NUMBER].includes(result.kind)) focusField(result.keys[0]);
        else messageRef.current.focus({ preventScroll: true });
    }, [result, focusField]);

    const solve = useCallback(
        (solved, trace) => {
            setResult(solved);
            setWrongKeys([]);
            setFollow(trace ? { trace, position: 0 } : null);
            setConsoleShown(!solved.rows && trace.out.length > 0);
            setAnswerProgramAsked(0);
            onAnswered();
            if (completedRef.current) return;
            completedRef.current = true;
            onCompleted();
        },
        [onAnswered, onCompleted],
    );

    const show = useCallback(
        ({ start = 0, trace = null, ...outcome }) => {
            // 書きかえで、もとのまま動かした・全部消したものは、答えに数えない
            const isAnswer = !kind.isEditable || ![firstProgram.trim(), ''].includes(program.trim());
            if (onJudged && isAnswer && [ANSWER_RESULTS.RIGHT, ANSWER_RESULTS.WRONG].includes(outcome.kind)) {
                onJudged(outcome.kind === ANSWER_RESULTS.RIGHT);
            }
            if (outcome.kind === ANSWER_RESULTS.RIGHT) {
                solve({ ...outcome, title: t('right'), notes: [step.note] }, trace);
                return;
            }
            const isWrong = outcome.kind === ANSWER_RESULTS.WRONG;
            setResult(outcome);
            setConsoleShown(false);
            setWrongKeys(isWrong && outcome.keys ? outcome.keys : []);
            setFollow(trace ? { trace, position: start } : null);
            // 空と数でないものは、答えた回数に数えない
            if (isWrong) onAnswered();
        },
        [firstProgram, kind, onAnswered, onJudged, program, solve, step, t],
    );

    const handleCheck = useCallback(() => {
        // 動かしているあいだに、もう一度押したとき
        if (runningRef.current) return;
        const outcome = kind.check({ course, intl, model, step, values: answer.values });
        if (!(outcome instanceof Promise)) {
            show(outcome);
            return;
        }
        const running = {};
        runningRef.current = running;
        outcome
            .catch((error) => {
                // eslint-disable-next-line no-console
                console.error('[lesson-answer] the program could not be run:', error);
                return { kind: FAILED, title: t('runFailed'), notes: [t('runFailedNote')] };
            })
            .then((finished) => {
                if (runningRef.current !== running) return;
                runningRef.current = null;
                show(finished);
            });
    }, [answer, course, intl, kind, model, show, step, t]);

    const handleReveal = useCallback(() => {
        if (onJudged) onJudged(null);
        if (model.answer) {
            setAnswerProgramAsked((count) => count + 1);
            return;
        }
        const values = Object.fromEntries(model.fields.map(({ key, expected }) => [key, formatValue(expected)]));
        const { rows, trace } = kind.check({ course, intl, model, step, values });
        onSetAnswers(values);
        solve({ kind: SEEN, rows, title: t('seen'), notes: [t('seenFilled'), step.note, t('seenNext')] }, trace);
    }, [course, intl, kind, model, onJudged, onSetAnswers, solve, step, t]);
    useEffect(() => {
        if (answerProgramAsked === 0) return;
        scrollTo(answerProgramRef.current);
        answerProgramRef.current.focus({ preventScroll: true });
    }, [answerProgramAsked]);

    const clearResult = useCallback(() => {
        runningRef.current = null;
        setResult(null);
        setWrongKeys([]);
        setFollow(null);
        setConsoleShown(false);
    }, []);

    const handleAgain = useCallback(() => {
        onSetAnswers({});
        clearResult();
        focusField(model.fields[0].key);
    }, [clearResult, focusField, model, onSetAnswers]);

    const handleChange = useCallback(
        (key, value) => {
            onAnswer(key, value);
            // 正解のあと・プログラムを変えたあとは、前の結果はもう合わない
            if (isSolved || kind.runsProgram) clearResult();
            else setWrongKeys((keys) => keys.filter((wrong) => wrong !== key));
        },
        [clearResult, isSolved, kind, onAnswer],
    );
    const handleWrite = useCallback((value) => handleChange(PROGRAM_KEY, value), [handleChange]);

    const handleRun = useCallback(() => {
        if (kind.runsProgram) {
            handleCheck();
            return;
        }
        setFollow({ trace: model.trace, position: 0 });
        setConsoleShown(true);
    }, [handleCheck, kind, model]);
    const handleMove = useCallback((position) => setFollow((shown) => ({ ...shown, position })), []);
    // 解けたあとは、コンソールのすぐ下の［次のチャレンジ］まで送る（コンソールが増えた分、下に隠れるため）
    useEffect(() => {
        if (consoleShown) scrollTo(isSolved ? footRef.current : consoleRef.current);
    }, [consoleShown, isSolved]);

    // Enter で次の欄へ。最後の欄からは［答え合わせ］へ（変換を決める Enter では動かない）
    const handleKeyDown = useCallback((e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229 || e.target.tagName !== 'INPUT')
            return;
        e.preventDefault();
        const inputs = [...e.currentTarget.querySelectorAll('input')];
        const next = inputs[inputs.indexOf(e.target) + 1] || e.currentTarget.querySelector('[data-check]');
        next.focus();
    }, []);
    // エディタは keyup の既定の動きを止める（lib/vm-listener-hoc.jsx）。この画面のボタンは Space でも押せるように届けない
    const stopKeyUp = useCallback((e) => e.stopPropagation(), []);

    // 日本語タブのエディタに見せるもの
    const id = useId();
    const canRun = Boolean(kind.isEditable || answer.answered || completed);
    const shown = useMemo(() => {
        const picks = Object.fromEntries(Object.entries(answer.values).filter(([, value]) => value));
        return {
            blanks: model.blanks || null,
            canRun,
            // おえたあとに、日本語タブに残す本文（約束の行・選んだもの・書いたものが入る）
            finalSource: sourceOf(course, model.blanks ? fillBlanks(program, picks) : program),
            firstProgram,
            follow,
            id,
            isEditable: Boolean(kind.isEditable),
            markedLine: step.probe ? step.probe.line : null,
            onBlank: handleChange,
            onMove: handleMove,
            onRun: handleRun,
            onWrite: handleWrite,
            program,
            promises,
            runLocked: kind.runLocked || 'runLocked',
            values: answer.values,
        };
    }, [
        answer,
        canRun,
        course,
        firstProgram,
        follow,
        handleChange,
        handleMove,
        handleRun,
        handleWrite,
        id,
        kind,
        model,
        program,
        promises,
        step,
    ]);
    useLayoutEffect(() => publishLessonProgram(shown), [shown]);
    useLayoutEffect(() => () => publishLessonProgram(null), []);

    const { Fields = null } = kind;
    const hasValues = model.fields.some(({ key }) => answer.values[key]);
    const compareTable = model.goal && <CompareTable goal={model.goal} rows={(result && result.rows) || null} />;
    return (
        <section
            // 開いたときにフォーカスを置くので、課題の 1 行を読み上げの名前にする
            aria-label={step.task}
            className={styles.panel}
            data-testid="lesson-answer-panel"
            ref={screenRef}
            style={{ width: `calc(${COLUMN_WIDTH}px + ${STAGE_BORDERS})` }}
            tabIndex={-1}
            onKeyUp={stopKeyUp}
        >
            {step.text.map((text, index) => (
                <p className={styles.text} key={index}>
                    {text}
                </p>
            ))}
            {model.filledTable && (
                <div className={styles.filledTable}>
                    <h2 className={styles.heading}>{t('filledTable')}</h2>
                    <AnswerTable names={model.filledTable.names} rows={model.filledTable.rows} />
                </div>
            )}
            <div onKeyDown={handleKeyDown}>
                {Fields && (
                    <Fields model={model} values={answer.values} wrongKeys={wrongKeys} onChange={handleChange} />
                )}
                <button
                    className={styles.primaryButton}
                    data-check
                    data-testid="lesson-answer-check"
                    type="button"
                    onClick={handleCheck}
                >
                    {t(kind.checkLabel || 'check')}
                </button>
            </div>
            {/* 書きかえでは、動かす前から、めざす表示を見せる */}
            {kind.isEditable && compareTable}
            {result && (
                <div
                    className={classNames(styles.message, { [styles.messageOk]: isSolved })}
                    data-testid="lesson-answer-message"
                    ref={messageRef}
                    role="status"
                    tabIndex={-1}
                >
                    <strong>{result.title}</strong>
                    {result.notes.map((note, index) => (
                        <p key={index}>{note}</p>
                    ))}
                </div>
            )}
            {!kind.isEditable && result && result.rows && compareTable}
            {consoleShown && (
                <div
                    aria-label={t('console')}
                    className={styles.console}
                    data-testid="lesson-answer-console"
                    ref={consoleRef}
                    role="group"
                >
                    {model.trace.out.join('\n') || t('consoleEmpty')}
                </div>
            )}
            {answerProgramAsked > 0 && (
                <AnswerProgram answer={model.answer} program={firstProgram} ref={answerProgramRef} />
            )}
            {!isSolved && answerProgramAsked === 0 && (
                <p className={styles.lead}>{t(isFirst ? 'leadFirst' : 'lead')}</p>
            )}
            <div className={styles.foot} ref={footRef}>
                {(!isSolved || model.answer) && (
                    <button
                        className={styles.secondaryButton}
                        data-testid="lesson-answer-reveal"
                        type="button"
                        onClick={handleReveal}
                    >
                        {t('reveal')}
                    </button>
                )}
                {completed && (isSolved || hasValues) && model.fields.length > 0 && (
                    <button
                        className={styles.secondaryButton}
                        data-testid="lesson-answer-again"
                        type="button"
                        onClick={handleAgain}
                    >
                        {t('again')}
                    </button>
                )}
                {completed && (
                    <button
                        className={isSolved ? styles.primaryButton : styles.secondaryButton}
                        data-testid="lesson-answer-next"
                        type="button"
                        onClick={onNext}
                    >
                        {nextLabel}
                    </button>
                )}
            </div>
        </section>
    );
};

LessonAnswer.propTypes = {
    // 書いた答え（reducers/answer-problem.js）
    answer: PropTypes.shape({
        answered: PropTypes.bool.isRequired,
        values: PropTypes.objectOf(PropTypes.string).isRequired,
    }).isRequired,
    // できた印が付いているか
    completed: PropTypes.bool.isRequired,
    // 問題のコースと問題（lib/lessons/answer-problems/ のデータ）
    course: PropTypes.shape({ settings: PropTypes.object }).isRequired,
    // レッスンの 1 問めか（まちがえても大丈夫なことを、くわしく書く）
    isFirst: PropTypes.bool,
    nextLabel: PropTypes.string.isRequired,
    onAnswer: PropTypes.func.isRequired,
    // 1 回答えた・答えを見た
    onAnswered: PropTypes.func.isRequired,
    onCompleted: PropTypes.func.isRequired,
    // 答え合わせをした（合ったか）・答えを見た（null）
    onJudged: PropTypes.func,
    onNext: PropTypes.func.isRequired,
    onSetAnswers: PropTypes.func.isRequired,
    step: PropTypes.shape({
        kind: PropTypes.string.isRequired,
        note: PropTypes.string.isRequired,
        probe: PropTypes.shape({ line: PropTypes.number.isRequired }),
        task: PropTypes.string.isRequired,
        text: PropTypes.arrayOf(PropTypes.string).isRequired,
    }).isRequired,
};

export default LessonAnswer;
