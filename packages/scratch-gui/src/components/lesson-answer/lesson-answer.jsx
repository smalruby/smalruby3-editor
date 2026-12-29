// 答えを書く問題の画面。左にプログラムと「1 行ずつ見る」、右に答えを書く欄。課題バーの下のエディタの上に重ねる。
// 種類ごとのちがい（欄・まちがいの文）は answer-kinds.jsx。問題のデータだけで動き、コースの名前は書かない。
import { settingsSentences } from '@smalruby/ja-notation';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { ANSWER_RESULTS, judgeFields } from '../../lib/lessons/answer-problems/judge-answers';
import { programOf, sourceOf } from '../../lib/lessons/answer-problems/problem-program';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import { traceProgram } from '../../lib/lessons/answer-problems/trace-program';
import KINDS from './answer-kinds.jsx';
import { answerMessage } from './answer-messages';
import AnswerTable from './answer-table.jsx';
import styles from './lesson-answer.css';
import ProgramView from './program-view.jsx';

/** 答えを見たときの結果（judge-answers.js の結果に足す）。 */
const SEEN = 'seen';

const scrollTo = (element) => {
    if (element && element.scrollIntoView) element.scrollIntoView({ block: 'nearest' });
};

/**
 * 重ねているあいだ、下のエディタとステージ（となりの要素）を、キーボードと読み上げから外す。
 * @param {object} ref - 重ねる要素の ref。
 */
const useCoverSiblings = (ref) => {
    useLayoutEffect(() => {
        const covered = [...ref.current.parentElement.children].filter(
            (element) => element !== ref.current && !element.hasAttribute('inert'),
        );
        covered.forEach((element) => element.setAttribute('inert', ''));
        return () => covered.forEach((element) => element.removeAttribute('inert'));
    }, [ref]);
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
    onNext,
    onSetAnswers,
    step,
}) => {
    const intl = useIntl();
    const t = useCallback((key, params) => intl.formatMessage(answerMessage(key), params), [intl]);
    const kind = KINDS[step.kind];
    const model = useMemo(() => kind.prepare(course, step), [kind, course, step]);
    const program = useMemo(() => programOf(course, step), [course, step]);
    const trace = useMemo(
        () => traceProgram(sourceOf(course, program), { probe: step.probe || null }),
        [course, program, step],
    );
    const promises = useMemo(
        () => settingsSentences(course.settings || {}).map((sentence) => sentence.replace(/^#\s*/, '')),
        [course],
    );

    const screenRef = useRef(null);
    const messageRef = useRef(null);
    const footRef = useRef(null);
    const consoleRef = useRef(null);
    // 答え合わせの結果。`{kind, keys, title, notes}`。kind は ANSWER_RESULTS か SEEN
    const [result, setResult] = useState(null);
    // まちがえた欄の印。書き直した欄から外す
    const [wrongKeys, setWrongKeys] = useState([]);
    const [position, setPosition] = useState(null);
    const [consoleShown, setConsoleShown] = useState(false);
    // 「できた」を伝えるのは、チャレンジを開くごとに 1 回だけ（ほかのコースの判定と同じ）
    const completedRef = useRef(false);

    useCoverSiblings(screenRef);
    useEffect(() => screenRef.current.focus({ preventScroll: true }), []);

    const isSolved = Boolean(result) && [ANSWER_RESULTS.RIGHT, SEEN].includes(result.kind);
    const focusField = useCallback((key) => {
        const input = screenRef.current.querySelector(`[data-field="${key}"]`);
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
        (nextResult) => {
            setResult(nextResult);
            setWrongKeys([]);
            setPosition(0);
            setConsoleShown(trace.out.length > 0);
            onAnswered();
            if (completedRef.current) return;
            completedRef.current = true;
            onCompleted();
        },
        [onAnswered, onCompleted, trace],
    );

    const handleCheck = useCallback(() => {
        const judged = judgeFields(model.fields, answer.values);
        if (judged.kind === ANSWER_RESULTS.RIGHT) {
            solve({ ...judged, title: t('right'), notes: [step.note] });
            return;
        }
        setResult({ ...judged, ...kind.describe(intl, model, judged, answer.values) });
        setConsoleShown(false);
        const isWrong = judged.kind === ANSWER_RESULTS.WRONG;
        setWrongKeys(isWrong ? judged.keys : []);
        // 空と数でないものは、答えた回数に数えない
        setPosition(isWrong ? kind.startOf(model, trace, judged) : null);
        if (isWrong) onAnswered();
    }, [answer, intl, kind, model, onAnswered, solve, step, t, trace]);

    const handleReveal = useCallback(() => {
        onSetAnswers(Object.fromEntries(model.fields.map(({ key, expected }) => [key, formatValue(expected)])));
        solve({ kind: SEEN, title: t('seen'), notes: [t('seenFilled'), step.note, t('seenNext')] });
    }, [model, onSetAnswers, solve, step, t]);

    const clearResult = useCallback(() => {
        setResult(null);
        setWrongKeys([]);
        setPosition(null);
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
            // 正解のあとで書きかえたら、その結果はもう合わない
            if (isSolved) clearResult();
            else setWrongKeys((keys) => keys.filter((wrong) => wrong !== key));
        },
        [clearResult, isSolved, onAnswer],
    );

    const handleRun = useCallback(() => {
        setPosition(0);
        setConsoleShown(true);
    }, []);
    useEffect(() => {
        if (consoleShown && !isSolved) scrollTo(consoleRef.current);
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

    const { Fields } = kind;
    const hasValues = Object.values(answer.values).some((value) => value !== '');
    return (
        <div
            // 開いたときにフォーカスを置くので、課題の 1 行を読み上げの名前にする
            aria-label={step.task}
            className={styles.screen}
            data-testid="lesson-answer-screen"
            ref={screenRef}
            role="region"
            tabIndex={-1}
            onKeyUp={stopKeyUp}
        >
            <ProgramView
                canRun={answer.answered || completed}
                markedLine={step.probe ? step.probe.line : null}
                position={position}
                program={program}
                promises={promises}
                trace={trace}
                onMove={setPosition}
                onRun={handleRun}
            />
            <section aria-label={t('panel')} className={styles.panel} data-testid="lesson-answer-panel">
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
                    <Fields model={model} values={answer.values} wrongKeys={wrongKeys} onChange={handleChange} />
                    <button
                        className={styles.primaryButton}
                        data-check
                        data-testid="lesson-answer-check"
                        type="button"
                        onClick={handleCheck}
                    >
                        {t('check')}
                    </button>
                </div>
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
                {consoleShown && (
                    <div
                        aria-label={t('console')}
                        className={styles.console}
                        data-testid="lesson-answer-console"
                        ref={consoleRef}
                        role="group"
                    >
                        {trace.out.join('\n') || t('consoleEmpty')}
                    </div>
                )}
                {!isSolved && <p className={styles.lead}>{t(isFirst ? 'leadFirst' : 'lead')}</p>}
                <div className={styles.foot} ref={footRef}>
                    {!isSolved && (
                        <button
                            className={styles.secondaryButton}
                            data-testid="lesson-answer-reveal"
                            type="button"
                            onClick={handleReveal}
                        >
                            {t('reveal')}
                        </button>
                    )}
                    {completed && (isSolved || hasValues) && (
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
        </div>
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
