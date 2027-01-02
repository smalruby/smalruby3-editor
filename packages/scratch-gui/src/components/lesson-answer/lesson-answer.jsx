// 答えを書く問題の、右の列のレッスンの欄（問い・答えを書く欄・答え合わせ・結果・表示の出力）。プログラムと「1 行ずつ見る」は、
// いつもの日本語タブのエディタに出す（lib/lessons/answer-problems/lesson-program.js で渡す）。▶ と旗は、日本語タブの ▶ と同じ道で
// 画面の VM を動かし、表示はいつものコンソール（components/smalruby-console/）を、この欄の中に出す。
// 種類ごとのちがい（欄・答え合わせ・まちがいの文）は answer-kinds.jsx。問題のデータだけで動き、コースの名前は書かない。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { ANSWER_RESULTS } from '../../lib/lessons/answer-problems/judge-answers';
import { limitsOf } from '../../lib/lessons/answer-problems/lesson-limits';
import { publishLessonProgram, runLessonProgram } from '../../lib/lessons/answer-problems/lesson-program';
import {
    fillBlanks,
    isOnlyComments,
    programOf,
    promisesOf,
    sourceOf,
} from '../../lib/lessons/answer-problems/problem-program';
import { formatValue } from '../../lib/lessons/answer-problems/read-answer';
import { SmalrubyConsoleSlot } from '../smalruby-console/smalruby-console-slot.jsx';
import KINDS from './answer-kinds.jsx';
import { answerMessage } from './answer-messages';
import { AnswerPanels, PANEL_PLACES } from './answer-panels.jsx';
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

// 問題 → 答え合わせに使うもの（はじめのプログラムを VM で動かして求める）。ほかへ移って戻ったときに、もう一度動かさない
const models = new WeakMap();
const prepareModel = (kind, course, step) => {
    if (!models.has(step)) {
        const prepared = kind.prepare(course, step);
        models.set(step, prepared);
        prepared.catch(() => models.delete(step));
    }
    return models.get(step);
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
    tableValues = null,
}) => {
    const intl = useIntl();
    const t = useCallback((key, params) => intl.formatMessage(answerMessage(key), params), [intl]);
    const kind = KINDS[step.kind];
    const firstProgram = useMemo(() => programOf(course, step), [course, step]);
    const written = kind.isEditable ? answer.values[PROGRAM_KEY] : null;
    const program = typeof written === 'string' ? written : firstProgram;
    // 手で調べる問題では、題材の文だけを出し、動かすものが無い
    const hasProgram = useMemo(() => !isOnlyComments(firstProgram), [firstProgram]);
    const promises = useMemo(() => promisesOf(course, step), [course, step]);

    const screenRef = useRef(null);
    const messageRef = useRef(null);
    const footRef = useRef(null);
    const consoleRef = useRef(null);
    const answerProgramRef = useRef(null);
    // 答え合わせと描くのに使うもの（answer-kinds.jsx の model）。動かし終わるまでは null
    const [model, setModel] = useState(null);
    // 答え合わせの結果。`{kind, keys, title, notes, rows}`。kind は ANSWER_RESULTS か SEEN
    const [result, setResult] = useState(null);
    // まちがえた欄の印。書き直した欄から外す
    const [wrongKeys, setWrongKeys] = useState([]);
    // 「1 行ずつ見る」の記録と、見ている時点
    const [follow, setFollow] = useState(null);
    const [consoleShown, setConsoleShown] = useState(false);
    // 画面の VM で動かすよう頼んだ回数
    const [runAsked, setRunAsked] = useState(0);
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

    // 動かす道具の側の失敗
    const failed = useCallback(
        (error) => {
            // eslint-disable-next-line no-console
            console.error('[lesson-answer] the program could not be run:', error);
            return { kind: FAILED, title: t('runFailed'), notes: [t('runFailedNote')] };
        },
        [t],
    );
    useEffect(() => {
        let isOpen = true;
        prepareModel(kind, course, step).then(
            (prepared) => isOpen && setModel(prepared),
            (error) => isOpen && setResult(failed(error)),
        );
        return () => {
            isOpen = false;
        };
    }, [course, failed, kind, step]);
    // 答えを欄に入れてすぐに頼んでも、入れたあとのプログラムを動かすように、描いたあとに動かす
    useEffect(() => {
        if (runAsked > 0) runLessonProgram();
    }, [runAsked]);
    const runOnScreen = useCallback(() => {
        setConsoleShown(true);
        setRunAsked((count) => count + 1);
    }, []);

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
        (solved, record) => {
            setResult(solved);
            setWrongKeys([]);
            setFollow(record ? { record, position: 0 } : null);
            setConsoleShown(false);
            // 何も表示しないプログラムは、▶ を押したときだけ動かす
            if (record && (kind.runsProgram || record.out.length > 0)) runOnScreen();
            setAnswerProgramAsked(0);
            onAnswered();
            if (completedRef.current) return;
            completedRef.current = true;
            onCompleted();
        },
        [kind, onAnswered, onCompleted, runOnScreen],
    );

    const show = useCallback(
        ({ start = 0, record = null, ...outcome }) => {
            // 書きかえで、もとのまま動かした・全部消したものは、答えに数えない（まず動かすのが、正しい使い方）
            const isAnswer = !kind.isEditable || ![firstProgram.trim(), ''].includes(program.trim());
            if (onJudged && isAnswer && [ANSWER_RESULTS.RIGHT, ANSWER_RESULTS.WRONG].includes(outcome.kind)) {
                onJudged(outcome.kind === ANSWER_RESULTS.RIGHT);
            }
            if (outcome.kind === ANSWER_RESULTS.RIGHT) {
                solve({ ...outcome, title: t('right'), notes: [step.note] }, record);
                return;
            }
            const isWrong = outcome.kind === ANSWER_RESULTS.WRONG;
            setResult(outcome);
            setConsoleShown(false);
            setWrongKeys(isWrong && outcome.keys ? outcome.keys : []);
            setFollow(record ? { record, position: start } : null);
            // 空と数でないものは、答えた回数に数えない
            if (isWrong) onAnswered();
            if (isWrong && record && kind.runsProgram) runOnScreen();
        },
        [firstProgram, kind, onAnswered, onJudged, program, runOnScreen, solve, step, t],
    );

    // 答え合わせをして、結果を渡す。動かすものは、終わってから渡す
    const check = useCallback(
        (values, onChecked) => {
            // 動かしているあいだに、もう一度押したとき
            if (runningRef.current) return;
            const outcome = kind.check({ course, intl, model, step, values });
            if (!(outcome instanceof Promise)) {
                onChecked(outcome);
                return;
            }
            const running = {};
            runningRef.current = running;
            const finish = (onFinished) => (finished) => {
                if (runningRef.current !== running) return;
                runningRef.current = null;
                onFinished(finished);
            };
            outcome.then(
                finish(onChecked),
                finish((error) => show(failed(error))),
            );
        },
        [course, failed, intl, kind, model, show, step],
    );

    const handleCheck = useCallback(() => check(answer.values, show), [answer, check, show]);

    const handleReveal = useCallback(() => {
        if (onJudged) onJudged(null);
        if (model.answer) {
            setAnswerProgramAsked((count) => count + 1);
            return;
        }
        const values = Object.fromEntries(model.fields.map(({ key, expected }) => [key, formatValue(expected)]));
        check(values, ({ rows, record }) => {
            onSetAnswers(values);
            solve({ kind: SEEN, rows, title: t('seen'), notes: [t('seenFilled'), step.note, t('seenNext')] }, record);
        });
    }, [check, model, onJudged, onSetAnswers, solve, step, t]);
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

    // 前の問から引き継いだ空欄は、初めから入っている
    const ownFields = useMemo(() => {
        const carried = step.carried ? step.carried.names : [];
        return model ? model.fields.filter(({ key }) => !carried.includes(key)) : [];
    }, [model, step]);
    const handleAgain = useCallback(() => {
        onSetAnswers({});
        clearResult();
        focusField(ownFields[0].key);
    }, [clearResult, focusField, onSetAnswers, ownFields]);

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
        setFollow({ record: model.record, position: 0 });
        runOnScreen();
    }, [handleCheck, kind, model, runOnScreen]);
    const handleMove = useCallback((position) => setFollow((shown) => ({ ...shown, position })), []);
    // 解けたあとは、コンソールのすぐ下の［次のチャレンジ］まで送る（コンソールが増えた分、下に隠れるため）
    useEffect(() => {
        if (!consoleShown) return () => {};
        const reveal = () => scrollTo(isSolved ? footRef.current : consoleRef.current);
        reveal();
        if (typeof ResizeObserver === 'undefined') return () => {};
        // 表示は、動いてから届く
        const observer = new ResizeObserver(reveal);
        observer.observe(consoleRef.current);
        return () => observer.disconnect();
    }, [consoleShown, isSolved]);

    // Enter で次の欄へ。最後の欄からは［答え合わせ］へ（変換を決める Enter では動かない）
    const handleKeyDown = useCallback((e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229 || e.target.tagName !== 'INPUT')
            return;
        e.preventDefault();
        const inputs = [...e.currentTarget.querySelectorAll('[data-field]')];
        const next = inputs[inputs.indexOf(e.target) + 1] || e.currentTarget.querySelector('[data-check]');
        next.focus();
    }, []);
    // エディタは keyup の既定の動きを止める（lib/vm-listener-hoc.jsx）。この画面のボタンは Space でも押せるように届けない
    const stopKeyUp = useCallback((e) => e.stopPropagation(), []);

    // 日本語タブのエディタに見せるもの
    const id = useId();
    const canRun = Boolean(hasProgram && model && (kind.isEditable || answer.answered || completed));
    const shown = useMemo(() => {
        const picks = Object.fromEntries(Object.entries(answer.values).filter(([, value]) => value));
        const { blanks = null } = step;
        return {
            blanks,
            canRun,
            // おえたあとに、日本語タブに残す本文（約束の行・選んだもの・書いたものが入る。選んでいない空欄は正しい答え）。
            // 途中で保存・提出した作品にも、これが入る
            finalSource: sourceOf(course, blanks ? fillBlanks(program, { ...step.key, ...picks }) : program),
            // 選んでいない空欄に、正しい答えを入れてあるか（おえたときに知らせる）
            fillsBlanks: Boolean(blanks) && Object.keys(blanks).some((name) => !picks[name]),
            firstProgram,
            follow,
            hasProgram,
            id,
            isEditable: Boolean(kind.isEditable),
            // このあいだ使えるタブなど（問題のデータに書く）
            limits: limitsOf(course, step),
            markedLine: step.probe && !step.probeOf ? step.probe.line : null,
            onBlank: handleChange,
            onMove: handleMove,
            onRun: handleRun,
            onWrite: handleWrite,
            program,
            promises,
            runLocked: hasProgram ? kind.runLocked || 'runLocked' : 'nothingToRun',
            // 点の付く問題は、ほかの問や結果が空欄を記号で呼ぶので、選んだあとも記号を見せる
            showsNames: Boolean(step.points),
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
        hasProgram,
        id,
        kind,
        program,
        promises,
        step,
    ]);
    useLayoutEffect(() => publishLessonProgram(shown), [shown]);
    useLayoutEffect(() => () => publishLessonProgram(null), []);

    const { Fields = null } = kind;
    const hasValues = ownFields.some(({ key }) => answer.values[key]);
    const tableTitle = step.tableTitle || t('filledTable');
    const compareTable = model && model.goal && (
        <CompareTable goal={model.goal} rows={(result && result.rows) || null} />
    );
    const panelProps = { model, panels: step.panels, values: answer.values, wrongKeys, onGoToField: focusField };
    return (
        <section
            // 開いたときにフォーカスを置くので、課題の 1 行を読み上げの名前にする
            aria-label={step.task}
            className={styles.panel}
            data-scored={Boolean(step.points)}
            data-testid="lesson-answer-panel"
            ref={screenRef}
            style={{ width: `calc(${COLUMN_WIDTH}px + ${STAGE_BORDERS})` }}
            tabIndex={-1}
            onKeyUp={stopKeyUp}
        >
            {step.story && (
                <details className={styles.story} data-testid="lesson-answer-story">
                    <summary>{t('story')}</summary>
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
            {!model && !result && <p className={styles.lead}>{t('preparing')}</p>}
            {model && <AnswerPanels {...panelProps} place={PANEL_PLACES.TOP} />}
            {model && model.filledTable && (
                <div className={styles.filledTable}>
                    <h2 className={styles.heading}>
                        {tableValues ? t('yourTable', { title: tableTitle }) : tableTitle}
                    </h2>
                    <AnswerTable
                        names={model.filledTable.names}
                        rows={tableValues ? writtenRows(model.filledTable, tableValues) : model.filledTable.rows}
                    />
                </div>
            )}
            {model && (
                <div onKeyDown={handleKeyDown}>
                    {Fields && (
                        <Fields model={model} values={answer.values} wrongKeys={wrongKeys} onChange={handleChange} />
                    )}
                    <AnswerPanels {...panelProps} place={PANEL_PLACES.FIELDS} />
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
            )}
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
                <div className={styles.console} data-testid="lesson-answer-console" ref={consoleRef}>
                    <SmalrubyConsoleSlot />
                    {follow && follow.record.out.length === 0 && !follow.record.error && (
                        <p className={styles.lead}>{t('consoleEmpty')}</p>
                    )}
                </div>
            )}
            {answerProgramAsked > 0 && (
                <AnswerProgram answer={model.answer} program={firstProgram} ref={answerProgramRef} />
            )}
            {model && !isSolved && answerProgramAsked === 0 && (
                <p className={styles.lead}>{t(isFirst ? 'leadFirst' : 'lead')}</p>
            )}
            <div className={styles.foot} ref={footRef}>
                {model && (!isSolved || model.answer) && (
                    <button
                        className={styles.secondaryButton}
                        data-testid="lesson-answer-reveal"
                        type="button"
                        onClick={handleReveal}
                    >
                        {t('reveal')}
                    </button>
                )}
                {completed && (isSolved || hasValues) && model && model.fields.length > 0 && (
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
    // 答えを判定した（合ったか。答えを見たときは null）
    onJudged: PropTypes.func,
    onNext: PropTypes.func.isRequired,
    onSetAnswers: PropTypes.func.isRequired,
    step: PropTypes.shape({
        blanks: PropTypes.objectOf(PropTypes.arrayOf(PropTypes.string)),
        // 前の問と同じ空欄（earlier-answers.js）
        carried: PropTypes.shape({
            from: PropTypes.string.isRequired,
            names: PropTypes.arrayOf(PropTypes.string).isRequired,
        }),
        // 空欄の正しい答え
        key: PropTypes.objectOf(PropTypes.string),
        kind: PropTypes.string.isRequired,
        note: PropTypes.string.isRequired,
        // 右の列に足す図や道具（answer-panels.jsx）
        panels: PropTypes.arrayOf(PropTypes.shape({ kind: PropTypes.string.isRequired })),
        // 欄の記号ごとの点
        points: PropTypes.objectOf(PropTypes.number),
        probe: PropTypes.shape({ line: PropTypes.number.isRequired }),
        probeOf: PropTypes.string,
        // 題材の文（たたんで出す）
        story: PropTypes.arrayOf(PropTypes.string),
        // いっしょに見せる表の見出し。省くと「埋めた表」
        tableTitle: PropTypes.string,
        task: PropTypes.string.isRequired,
        text: PropTypes.arrayOf(PropTypes.string).isRequired,
    }).isRequired,
    // いっしょに見せる表に出す、生徒が書いた値（earlier-answers.js）。null なら正しい表を出す
    tableValues: PropTypes.objectOf(PropTypes.string),
};

export default LessonAnswer;
