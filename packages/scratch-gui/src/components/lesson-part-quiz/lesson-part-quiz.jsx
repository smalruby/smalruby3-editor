// 「どこでしょう？」のクイズ（#2134）。画面の部分の名前（Scratch Wiki の名前）で「パレットはどこ？」と聞き、
// 生徒が画面をクリックして答える。クイズのあいだは画面全体に透明な受け皿を重ねてクリックを受け、下の部品（ブロック・
// タブ・旗など）は動かさない。課題バー・ヒントの吹き出し・小さくしたヒントの札・「できた！」は受け皿より上の層なので
// 押せる。まちがえたら「ちがうよ。もう一度」と出し、正しい場所を数秒光らせる。全部答えたら受け皿を外す。
// 判定（クリックした点が部分の中か）は lib/lessons/part-quiz.js、正しく答えた数は Redux（lesson-mode の
// partQuizSolved）に持ち、goal の `partQuiz` が「できた」を決める。document.body への portal で出す。
// Ruby のコースの「読む」段（#3046）では、同じ形で「「10 歩動かす」は何行目？」と聞き、ルビータブのエディタの行を
// クリックして答える（行の当たり判定は hint-targets.js の findRubyLineAtPoint）。受け皿がホイールを受けるので、その分を
// エディタのスクロールに渡す（下のほうの行・問いの札に隠れた行も見られるように）。指でも同じく動かせるように、
// 行を聞く問いの指のタッチは、はなしたときに答え合わせし、動かしたらスクロールにする（#4944）。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defineMessages, useIntl } from 'react-intl';
import {
    HINT_TARGETS,
    findHintTargetRect,
    findRubyLineRowRect,
    hintViewport,
    scrollRubyEditorBy,
} from '../../lib/lessons/hint-targets';
import {
    PART_QUIZ_REVEAL_MS,
    isPartQuizAnswer,
    isRubyLineQuestion,
    partQuizPanelPlace,
    partQuizRevealRect,
    partQuizSideRect,
} from '../../lib/lessons/part-quiz';
import styles from './lesson-part-quiz.css';

const messages = defineMessages({
    title: {
        id: 'gui.lessonPartQuiz.title',
        description: 'Title of the "where is it?" quiz in lesson 0, with the question number and the count',
        defaultMessage: 'Where is it? {number} / {count}',
    },
    question: {
        id: 'gui.lessonPartQuiz.question',
        description: 'Question of the quiz: asks to click the named part of the screen',
        defaultMessage: 'Where is the "{name}"? Click it.',
    },
    correct: {
        id: 'gui.lessonPartQuiz.correct',
        description: 'Shown when the student clicked the right part',
        defaultMessage: 'Correct!',
    },
    wrong: {
        id: 'gui.lessonPartQuiz.wrong',
        description: 'Shown when the student clicked another part (the right part glows)',
        defaultMessage: 'Not there. Look at the glowing part and try again.',
    },
    lineTitle: {
        id: 'gui.lessonPartQuiz.lineTitle',
        description: 'Title of the quiz that asks which line of the Ruby tab a block is in, with the question number',
        defaultMessage: 'Which line? {number} / {count}',
    },
    lineQuestion: {
        id: 'gui.lessonPartQuiz.lineQuestion',
        description: 'Question of the quiz: asks to click the line of the Ruby editor that is the named block',
        defaultMessage: 'Which line is "{name}"? Click the line in the Ruby tab.',
    },
    done: {
        id: 'gui.lessonPartQuiz.done',
        description: 'Shown when all the questions are answered',
        defaultMessage: 'All {count} correct!',
    },
});

// 問いの部分の名前（Scratch Wiki「Scratchユーザーインターフェース (3.0)」の名前・#2134）。label は lib/lessons/part-names.js の
// PART_NAMES の label。名前の札（「ガイド」）の文言（gui.lessonPartNames.*）と同じ名前にそろえる。札は「スプライトペイン
// （スプライトをえらぶところ）」のように短い説明を付けることがあるので、問いの名前は別に持つ（#2142）
const partNameMessages = defineMessages({
    taskBar: {
        id: 'gui.lessonPartQuiz.part.taskBar',
        description: 'Name of the lesson task bar in the "where is it?" quiz',
        defaultMessage: 'Task bar',
    },
    hint: {
        id: 'gui.lessonPartQuiz.part.hint',
        description: 'Name of the Hint button of the task bar in the "where is it?" quiz',
        defaultMessage: 'Hint',
    },
    codeTab: {
        id: 'gui.lessonPartQuiz.part.codeTab',
        description: 'Name of the Code tab in the "where is it?" quiz',
        defaultMessage: 'Code tab',
    },
    costumesTab: {
        id: 'gui.lessonPartQuiz.part.costumesTab',
        description: 'Name of the Costumes tab in the "where is it?" quiz',
        defaultMessage: 'Costumes tab',
    },
    soundsTab: {
        id: 'gui.lessonPartQuiz.part.soundsTab',
        description: 'Name of the Sounds tab in the "where is it?" quiz',
        defaultMessage: 'Sounds tab',
    },
    rubyTab: {
        id: 'gui.lessonPartQuiz.part.rubyTab',
        description: 'Name of the Ruby tab in the "where is it?" quiz',
        defaultMessage: 'Ruby tab',
    },
    greenFlag: {
        id: 'gui.lessonPartQuiz.part.greenFlag',
        description: 'Name of the green flag button in the "where is it?" quiz',
        defaultMessage: 'Green Flag',
    },
    stop: {
        id: 'gui.lessonPartQuiz.part.stop',
        description: 'Name of the stop button in the "where is it?" quiz',
        defaultMessage: 'Stop Button',
    },
    palette: {
        id: 'gui.lessonPartQuiz.part.palette',
        description: 'Name of the block palette in the "where is it?" quiz',
        defaultMessage: 'Block Palette',
    },
    codeArea: {
        id: 'gui.lessonPartQuiz.part.codeArea',
        description: 'Name of the code area (script area) in the "where is it?" quiz',
        defaultMessage: 'Code Area',
    },
    stage: {
        id: 'gui.lessonPartQuiz.part.stage',
        description: 'Name of the stage in the "where is it?" quiz',
        defaultMessage: 'Stage',
    },
    spriteList: {
        id: 'gui.lessonPartQuiz.part.spriteList',
        description: 'Name of the sprite pane in the "where is it?" quiz',
        defaultMessage: 'Sprite Pane',
    },
    backdrop: {
        id: 'gui.lessonPartQuiz.part.backdrop',
        description: 'Name of the backdrop (stage) selector in the "where is it?" quiz',
        defaultMessage: 'Backdrop',
    },
});

// SP のサイドレールは受け皿より上の層にあるので、レールの中のクリックは document で先に受ける。☰（メニュー）は、
// PC のメニューバーと同じくクイズのあいだも押せるようにする
const RAIL_SELECTOR = '[data-testid="mobile-side-rail"]';
const RAIL_MENU_SELECTOR = '[data-testid="mobile-side-rail-menu"]';
const isOnRail = (target) =>
    Boolean(target && target.closest && target.closest(RAIL_SELECTOR) && !target.closest(RAIL_MENU_SELECTOR));

const CATCHER_SELECTOR = '[data-testid="lesson-part-quiz-catcher"]';

/** 指をこの長さ（px）より動かしたら、押したのではなくスクロールにする（横に動かしたときも、答えにしない）。 */
const TOUCH_SLOP = 10;

const LessonPartQuiz = ({ editingAnswerSprite = true, questions, solved, onMiss = null, onSolve }) => {
    const intl = useIntl();
    const [feedback, setFeedback] = useState(null);
    const [reveal, setReveal] = useState(null);
    // まちがえた問い（まちがえるたびに新しいオブジェクト。結果の文が出たあとの札を測って光らせるため）
    const [miss, setMiss] = useState(null);
    const revealTimerRef = useRef(null);
    const panelRef = useRef(null);
    const finished = solved >= questions.length;
    const label = finished ? null : questions[solved];
    // ルビータブの行を聞く問い（Ruby のコースの「読む」段・#3046）
    const asksLine = isRubyLineQuestion(label) || (finished && questions.some(isRubyLineQuestion));

    useEffect(
        () => () => {
            if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
        },
        [],
    );

    // 問いはコードエリアの下のほう（真ん中）に出す。パレット・タブ・旗・スプライトリストを隠さないため。
    // 行を聞く問いは、右の列（スプライトの一覧）の下に出す。エディタの下に出すと札が行を覆い、答えの行が見えない
    // （#3352。クイズのあいだはスプライトの一覧を使わない）。ステージの小サイズでは背景の列まで合わせた幅に置く（#5216）。
    // 右の列が無い・狭いとき（スマホの画面など）はエディタの下のほう。見つからないときは CSS の既定（画面の下の真ん中）。
    // 札の幅は問いと結果の文で変わるので、文が変わるたびに測って、画面の端（スマホ）からはみ出さないように置き直す
    const [place, setPlace] = useState(null);
    const maxWidth = place ? place.maxWidth : null;
    useLayoutEffect(() => {
        const update = () => {
            // offsetWidth は端数を丸めるので、幅が 407.3px のとき右の余白が足りなくなる。切り上げて測る
            const panelRect = panelRef.current ? panelRef.current.getBoundingClientRect() : null;
            setPlace(
                partQuizPanelPlace({
                    viewport: hintViewport(document, window),
                    panelWidth: panelRect ? Math.ceil(panelRect.width) : 0,
                    side: asksLine ? partQuizSideRect(document) : null,
                    fallback: findHintTargetRect(
                        asksLine ? HINT_TARGETS.RUBY_EDITOR : HINT_TARGETS.CODE_AREA,
                        document,
                    ),
                    viewportHeight: window.innerHeight,
                }),
            );
        };
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
        // 最大の幅が変わると札の幅も変わる（スマホの向きを変えたとき）ので、測り直す
    }, [asksLine, feedback, intl, maxWidth, solved]);

    // 正しい場所を光らせる。問いの札は結果の文（「ちがうよ」）が出ると高くなるので、出たあとの札を測ってよける（#4944）
    useLayoutEffect(() => {
        if (!miss) return;
        const rect = partQuizRevealRect(
            miss.question,
            document,
            panelRef.current ? panelRef.current.getBoundingClientRect() : null,
        );
        if (!rect) return;
        setReveal(rect);
        revealTimerRef.current = setTimeout(() => setReveal(null), PART_QUIZ_REVEAL_MS);
    }, [miss]);

    const judge = useCallback(
        (point) => {
            if (label === null) return;
            // ほかのスプライト（ネズミ）のプログラムがルビータブに出ているあいだは、行を答え合わせしない（行の番号が
            // 同じでも、聞いているプログラムの行ではない・#3316）。lesson-mode が答えのスプライトにもどすまでの間だけ
            if (isRubyLineQuestion(label) && !editingAnswerSprite) return;
            if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
            setReveal(null);
            if (isPartQuizAnswer(label, point, document)) {
                setFeedback('correct');
                onSolve(solved);
                return;
            }
            setFeedback('wrong');
            setMiss({ question: label });
            if (onMiss) onMiss(solved);
        },
        [editingAnswerSprite, label, onMiss, onSolve, solved],
    );
    const handlePointerDown = useCallback(
        (event) => {
            // 下の部品へ届けない（ドラッグ・フォーカスも始めない）
            event.preventDefault();
            event.stopPropagation();
            judge({ x: event.clientX, y: event.clientY });
        },
        [judge],
    );
    // レールを押した pointerdown で答え合わせをし、その押しのつづき（mousedown・click）もレールに届けない
    // （答えの「音タブ」を押してタブが切りかわらないように。最後の問いに答えて受け皿が外れたあとの click も止める）。
    // 受け皿を押したときも、つづきの click を止める。最後の行に答えると、命令一覧がエディタに重なる画面では、受け皿が
    // 外れた所に命令一覧がもどり、click がその命令を押してプログラムに入れてしまうため（#4944）
    const railHandlerRef = useRef(null);
    railHandlerRef.current = finished ? null : handlePointerDown;
    useEffect(() => {
        let pressed = false;
        let catcherPressed = false;
        const handlePressStart = (event) => {
            catcherPressed = Boolean(event.target.closest && event.target.closest(CATCHER_SELECTOR));
            pressed = Boolean(railHandlerRef.current) && isOnRail(event.target);
            if (pressed) railHandlerRef.current(event);
        };
        const handlePressRest = (event) => {
            // キーボードと element.click() の click（detail が 0）は、押しのつづきではない
            const afterCatcher = catcherPressed && event.detail > 0;
            if (!afterCatcher && !(pressed && isOnRail(event.target))) return;
            event.preventDefault();
            event.stopPropagation();
            // click で 1 回の押しが終わる。キーボードの Enter は pointerdown の無い click なので、次からは止めない
            if (event.type === 'click') {
                pressed = false;
                catcherPressed = false;
            }
        };
        document.addEventListener('pointerdown', handlePressStart, true);
        document.addEventListener('mousedown', handlePressRest, true);
        document.addEventListener('click', handlePressRest, true);
        return () => {
            document.removeEventListener('pointerdown', handlePressStart, true);
            document.removeEventListener('mousedown', handlePressRest, true);
            document.removeEventListener('click', handlePressRest, true);
        };
    }, []);
    // 行を聞く問いのあいだは、ホイールと指でルビータブのエディタをスクロールする（受け皿が上に重なっているため）。
    // 光らせている行があれば、枠も行といっしょに動かす（エディタの外に出たら消す）
    const scrollEditor = useCallback(
        (deltaY) => {
            if (!scrollRubyEditorBy(document, deltaY) || !isRubyLineQuestion(label)) return;
            setReveal((prev) => (prev ? findRubyLineRowRect(document, label.rubyLine) : prev));
        },
        [label],
    );
    const handleWheel = useCallback(
        (event) => {
            // deltaMode: 0 = px、1 = 行、2 = ページ
            const unit = [1, 16, window.innerHeight][event.deltaMode] || 1;
            scrollEditor(event.deltaY * unit);
        },
        [scrollEditor],
    );
    // 行を聞く問いの指のタッチ（はじめの 1 本だけ）。はなすまで、押したのかスクロールなのか決めない
    const touchRef = useRef(null);
    const handleCatcherPointerDown = useCallback(
        (event) => {
            if (!asksLine || event.pointerType !== 'touch') {
                handlePointerDown(event);
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (touchRef.current) return;
            touchRef.current = {
                id: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                y: event.clientY,
                scrolling: false,
            };
        },
        [asksLine, handlePointerDown],
    );
    const handleCatcherPointerMove = useCallback(
        (event) => {
            const touch = touchRef.current;
            if (!touch || touch.id !== event.pointerId) return;
            const moved = Math.hypot(event.clientX - touch.startX, event.clientY - touch.startY);
            if (!touch.scrolling && moved <= TOUCH_SLOP) return;
            touch.scrolling = true;
            scrollEditor(touch.y - event.clientY);
            touch.y = event.clientY;
        },
        [scrollEditor],
    );
    const handleCatcherPointerUp = useCallback(
        (event) => {
            const touch = touchRef.current;
            if (!touch || touch.id !== event.pointerId) return;
            touchRef.current = null;
            if (!touch.scrolling) judge({ x: event.clientX, y: event.clientY });
        },
        [judge],
    );
    const handleCatcherPointerCancel = useCallback((event) => {
        if (touchRef.current && touchRef.current.id === event.pointerId) touchRef.current = null;
    }, []);
    // クリック・右クリックのメニューも下の部品へ届けない
    const swallow = useCallback((event) => {
        event.preventDefault();
        event.stopPropagation();
    }, []);

    if (typeof document === 'undefined') return null;
    const panel = (
        <div
            className={asksLine ? styles.linePanel : styles.panel}
            ref={panelRef}
            data-testid="lesson-part-quiz-panel"
            role="status"
            aria-live="polite"
            style={place ? { left: place.left, bottom: place.bottom, maxWidth: place.maxWidth } : null}
        >
            <div className={styles.title} data-testid="lesson-part-quiz-title">
                {intl.formatMessage(asksLine ? messages.lineTitle : messages.title, {
                    number: Math.min(solved + 1, questions.length),
                    count: questions.length,
                })}
            </div>
            {finished ? (
                <div className={styles.question} data-testid="lesson-part-quiz-done">
                    {intl.formatMessage(messages.done, { count: questions.length })}
                </div>
            ) : (
                <div
                    className={styles.question}
                    data-testid="lesson-part-quiz-question"
                    data-part={isRubyLineQuestion(label) ? null : label}
                    data-ruby-line={isRubyLineQuestion(label) ? label.rubyLine : null}
                >
                    {isRubyLineQuestion(label)
                        ? intl.formatMessage(messages.lineQuestion, { name: intl.formatMessage(label.name) })
                        : intl.formatMessage(messages.question, {
                              name: intl.formatMessage(partNameMessages[label]),
                          })}
                </div>
            )}
            {feedback && !finished ? (
                <div
                    className={feedback === 'correct' ? styles.correct : styles.wrong}
                    data-testid="lesson-part-quiz-feedback"
                    data-result={feedback}
                >
                    {intl.formatMessage(feedback === 'correct' ? messages.correct : messages.wrong)}
                </div>
            ) : null}
        </div>
    );
    // サイドレールの中を光らせるときは、レールの上の層に出す
    const revealOnRail = Boolean(reveal) && reveal.right <= hintViewport(document, window).left;
    const revealBox = reveal ? (
        <div
            className={revealOnRail ? styles.revealOnRail : styles.reveal}
            data-testid="lesson-part-quiz-reveal"
            style={{
                left: reveal.left,
                top: reveal.top,
                width: reveal.right - reveal.left,
                height: reveal.bottom - reveal.top,
            }}
        />
    ) : null;
    const quiz = (
        <div className={styles.root} data-testid="lesson-part-quiz">
            {finished ? null : (
                <div
                    className={asksLine ? styles.lineCatcher : styles.catcher}
                    data-testid="lesson-part-quiz-catcher"
                    onPointerCancel={handleCatcherPointerCancel}
                    onPointerDown={handleCatcherPointerDown}
                    onPointerMove={handleCatcherPointerMove}
                    onPointerUp={handleCatcherPointerUp}
                    onWheel={asksLine ? handleWheel : null}
                    onMouseDown={swallow}
                    onClick={swallow}
                    onContextMenu={swallow}
                />
            )}
            {revealOnRail ? null : revealBox}
            {panel}
        </div>
    );
    return createPortal(
        <>
            {quiz}
            {revealOnRail ? revealBox : null}
        </>,
        document.body,
    );
};

LessonPartQuiz.propTypes = {
    // 行を聞く問いが聞いているプログラムのスプライト（lib/lessons/part-quiz.js の partQuizAnswerSprite）を編集中か。
    // false のあいだは、行を押しても答え合わせしない（#3316）
    editingAnswerSprite: PropTypes.bool,
    // 問いの部分の名前（lib/lessons/part-names.js の PART_NAMES の label）か、ルビータブの行を聞く問い
    // （`{rubyLine, name}`。name は聞くブロックの名前の message descriptor・#3046）。並び順に聞く
    questions: PropTypes.arrayOf(
        PropTypes.oneOfType([
            PropTypes.string,
            PropTypes.shape({
                rubyLine: PropTypes.number.isRequired,
                name: PropTypes.shape({ id: PropTypes.string.isRequired }).isRequired,
            }),
        ]),
    ).isRequired,
    // 正しく答えた数（いまの問いの番号）
    solved: PropTypes.number.isRequired,
    // `index` 番めの問いでまちがえた（1 回もまちがえずに全部答えたかを見る・lesson-progress.js の lessonSkipOffer）
    onMiss: PropTypes.func,
    // `index` 番めの問いに正しく答えた
    onSolve: PropTypes.func.isRequired,
};

export default LessonPartQuiz;
