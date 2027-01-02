// レッスンモードでメニューバーの下に画面の幅いっぱいで出す課題バー（1 行）。
// 「何個め / 全部で何個」・課題の 1 行・ガイド・ヒント・ほかのチャレンジへ・レッスンをおえる。見た目の高さは 40px に収め、
// 1300×600 の授業のパソコンでコードエリアを圧迫しない。
// 課題の全文（チャレンジの定義の改行つき・アクティビティ図や画像があればそれも）は、バーにマウスを乗せているあいだ
// バーの下に大きめの字で出す（先生がプロジェクターに映して説明する場面のため。課題が短くても出す。
// 横切っただけでちらつかないよう、乗せてから少し待って出す）。
// タッチ（SP）では課題の文のタップで開き、もう一度のタップで閉じる。パネルは absolute なので、
// エディタの列・ステージの列の幅も高さも変えない。
// 動かしたのに「できた！」が出ないときは［どこがまだ？］を出し（#5858）、押すと同じパネルに、「まだ」の印を付けた課題の全文を出す。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { diagramScaleFor } from '../../lib/lessons/activity-diagram/layout';
import { isReadDiagram } from '../../lib/lessons/read-diagram';
import { formatRoleMessage } from '../../lib/lessons/role-swap';
import { firstUnfinishedPart, splitTaskText } from '../../lib/lessons/task-parts';
import { releaseButtonFocus } from '../../lib/release-button-focus.js';
import LessonActivityDiagram from '../lesson-activity-diagram/lesson-activity-diagram.jsx';
import LessonRolePicker from './lesson-role-picker.jsx';
import styles from './lesson-task-bar.css';

const messages = defineMessages({
    ariaLabel: {
        id: 'gui.lessonTaskBar.ariaLabel',
        description: 'Accessible name of the bar that shows the current lesson task',
        defaultMessage: 'Lesson task',
    },
    position: {
        id: 'gui.lessonTaskBar.position',
        description: 'Which challenge this is out of how many in the lesson',
        defaultMessage: '{number} of {count}',
    },
    hint: {
        id: 'gui.lessonTaskBar.hint',
        description: 'Button that shows a hint for the current challenge',
        defaultMessage: 'Hint',
    },
    partNames: {
        id: 'gui.lessonTaskBar.partNames',
        description:
            'Button in the lesson task bar (left of Hint) that shows or hides the guide: the names of the ' +
            'parts of the editor (tabs, palette, code area, stage, ...)',
        defaultMessage: 'Guide',
    },
    another: {
        id: 'gui.lessonTaskBar.another',
        description: 'Button that ends the current challenge and opens the lessons library to choose another one',
        defaultMessage: 'Try another challenge',
    },
    end: {
        id: 'gui.lessonTaskBar.end',
        description:
            'Button at the right end of the lesson task bar that leaves the lesson and goes back to the usual ' +
            'editor (the program stays, every block can be used again)',
        defaultMessage: 'End lesson',
    },
    readDiagram: {
        id: 'gui.lessonTaskBar.readDiagram',
        description:
            'Tag in the lesson task bar for a challenge that is given only by an explanation and an activity ' +
            'diagram (the student reads them and makes the program)',
        defaultMessage: 'Read and build',
    },
});

const notYetMessages = defineMessages({
    button: {
        id: 'gui.lessonTaskBar.notYet',
        description:
            'Button in the lesson task bar, shown when the student ran the program but the challenge is not done. ' +
            'It opens the task text with a mark on the part that is not done yet',
        defaultMessage: "What's left?",
    },
    tag: {
        id: 'gui.lessonTaskBar.notYetTag',
        description: 'Tag right after the part of the task text that is not done yet',
        defaultMessage: 'Not yet',
    },
    done: {
        id: 'gui.lessonTaskBar.done',
        description: 'Accessible name of the check mark after a part of the task text that is done',
        defaultMessage: 'Done',
    },
    help: {
        id: 'gui.lessonTaskBar.notYetHelp',
        description: 'Under the task text with the "Not yet" mark: what to do next',
        defaultMessage: 'Read the part marked "Not yet". If you already made it, try it once more.',
    },
    partner: {
        id: 'gui.lessonTaskBar.notYetPartner',
        description:
            'Under the task text, when the part marked "Not yet" waits for a message from the other computer ' +
            '(the pair, or the practice partner on the screen)',
        defaultMessage: 'Have the other side (or the practice partner) send it.',
    },
    hint: {
        id: 'gui.lessonTaskBar.notYetHint',
        description: 'Button under the task text with the "Not yet" mark that opens the hint at the page read last',
        defaultMessage: 'See the hint',
    },
});

const FULL_TEXT_ID = 'lesson-task-bar-full-text';

const diagramMessages = defineMessages({
    seeHint: {
        id: 'gui.lessons.activityDiagram.seeHint',
        description:
            'Shown in the full task text instead of the activity diagram when the diagram is too tall to read there',
        defaultMessage: 'See the diagram on page 1 of the hint',
    },
});

// 全文のパネルの中で図に使える大きさ（px）。パネルは最大 60vh で、マウスで乗せて出すときは中をスクロール
// できない。課題の文の高さ（測れないうちは 2 行ぶんの 6.25rem）と、上下の余白・すき間・枠（2.25rem）を
// 引いた残りを図に使う
const REM = 16;
const FALLBACK_TEXT_HEIGHT = 6.25 * REM;
const PANEL_CHROME = 2.25 * REM;
const fullTextDiagramBox = (textHeight) => ({
    maxWidth: (typeof window === 'undefined' ? 1300 : window.innerWidth) - PANEL_CHROME,
    maxHeight:
        (typeof window === 'undefined' ? 600 : window.innerHeight) * 0.6 -
        (textHeight || FALLBACK_TEXT_HEIGHT) -
        PANEL_CHROME,
});

// マウスを乗せてから全文を出すまでの間（ms）。バーはタブとコードエリアのあいだにあるので、
// タブへ動かす途中にバーを横切っただけで大きなパネルがちらつかないようにする。離したらすぐ消す
export const HOVER_DELAY_MS = 300;

// 改行の前後が両方とも半角（英語など）なら空白でつなぎ、それ以外（日本語）は空白を入れずにつなぐ
const HALF_WIDTH = /[\x21-\x7e]/;
const toOneLine = (text) =>
    text.replace(/[ \t]*\n+[ \t]*/g, (match, offset, whole) =>
        HALF_WIDTH.test(whole.charAt(offset - 1)) && HALF_WIDTH.test(whole.charAt(offset + match.length)) ? ' ' : '',
    );

// 全文の中のアクティビティ図。字が読める下限まで縮めても入らないときは、図の代わりに「ヒントの 1 ページ目で
// 見られます」を出す（ヒントの吹き出しの中は図の枠をスクロールできる）
const FullTextDiagram = ({ layout, textHeight }) => {
    const intl = useIntl();
    const { scale, fits } = diagramScaleFor(layout, fullTextDiagramBox(textHeight));
    return (
        <div className={styles.fullTextDiagram} data-testid="lesson-task-bar-full-text-diagram">
            {fits ? (
                <LessonActivityDiagram layout={layout} scale={scale} />
            ) : (
                <p className={styles.fullTextDiagramNote} data-testid="lesson-task-bar-full-text-diagram-note">
                    {intl.formatMessage(diagramMessages.seeHint)}
                </p>
            )}
        </div>
    );
};

FullTextDiagram.propTypes = {
    layout: PropTypes.shape({ width: PropTypes.number.isRequired, height: PropTypes.number.isRequired }).isRequired,
    // 課題の文の高さ（px）。測れていなければ null（2 行ぶんとみなす）
    textHeight: PropTypes.number,
};

// 「ガイド」のアイコン。札を出しているときは開いた目、隠しているときは斜めの線で消した目（字と同じ色）
const GuideIcon = ({ open }) => (
    <svg
        className={styles.buttonIcon}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        data-testid="lesson-task-bar-part-names-icon"
        data-open={open ? 'true' : 'false'}
    >
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {!open && <path d="M4 4l16 16" />}
    </svg>
);

GuideIcon.propTypes = {
    open: PropTypes.bool,
};

// 前の言葉と印のあいだで行を折り返さないための、幅の無い文字（WORD JOINER）
const NO_BREAK = '\u2060';

// 課題の全文に、できた言葉の ✓ と、上から見て初めてまだの 1 か所の「まだ」を付けたもの。印（data-mark）を除くと元の文と同じ
const MarkedTask = ({ done, marked, parts, task }) => {
    const intl = useIntl();
    // 文が長くてパネルの中がスクロールになるときも、印の所を見せる
    const markRef = useRef(null);
    useEffect(() => {
        if (markRef.current && markRef.current.scrollIntoView) markRef.current.scrollIntoView({ block: 'nearest' });
    }, [marked]);
    return splitTaskText(parts, task, intl.locale).map(({ text, index }, i) => {
        if (index !== null && index === marked) {
            return (
                <React.Fragment key={i}>
                    <mark className={styles.notYetWords} data-testid="lesson-task-bar-not-yet-mark" ref={markRef}>
                        {text}
                    </mark>
                    <span data-mark="">
                        {NO_BREAK}
                        <span className={styles.notYetTag} data-testid="lesson-task-bar-not-yet-tag">
                            {intl.formatMessage(notYetMessages.tag)}
                        </span>
                    </span>
                </React.Fragment>
            );
        }
        if (index !== null && done[index]) {
            return (
                <React.Fragment key={i}>
                    {text}
                    <span data-mark="">
                        {NO_BREAK}
                        <span
                            aria-label={intl.formatMessage(notYetMessages.done)}
                            className={styles.doneMark}
                            data-testid="lesson-task-bar-done"
                            data-words={text}
                            role="img"
                        >
                            {'✓'}
                        </span>
                    </span>
                </React.Fragment>
            );
        }
        return text;
    });
};

MarkedTask.propTypes = {
    // 言葉ごとの「できた」（parts の順）
    done: PropTypes.arrayOf(PropTypes.bool).isRequired,
    // 「まだ」の印を付ける言葉の番号（parts の何番めか）
    marked: PropTypes.number,
    parts: PropTypes.arrayOf(PropTypes.object).isRequired,
    task: PropTypes.string.isRequired,
};

const LessonTaskBar = ({
    activityDiagram = null,
    assignmentBand = null,
    challenge,
    challengeCount,
    hintAvailable,
    hintNudge = false,
    hintVisible,
    menuOpen,
    notYetDone = null,
    onEnd,
    onCloseFullText,
    onHint,
    onOpenFullText,
    onOpenNotYet,
    onChooseRole,
    onTogglePartNames,
    partNamesVisible = false,
    onQuit,
    overQuiz = false,
    role = null,
    toastVisible,
}) => {
    const intl = useIntl();
    // 課題の 1 行が無いチャレンジ（中身がまだのもの）は名前を出す。シマネコの役では名前を入れかえて出す
    const task = formatRoleMessage(intl, challenge.task || challenge.name);
    const image = challenge.image || null;
    const readDiagram = isReadDiagram(challenge);
    const wrapperRef = useRef(null);
    // マウスを乗せているあいだだけ開く（hovered）と、タップ・キーボードで開いたまま（pinned）
    const [hovered, setHovered] = useState(false);
    const [pinned, setPinned] = useState(false);
    const hoverTimerRef = useRef(null);
    const clearHoverTimer = useCallback(() => {
        if (hoverTimerRef.current !== null) {
            clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
        }
    }, []);
    useEffect(() => clearHoverTimer, [clearHoverTimer]);
    // 直前に課題の文を押したポインタの種類（マウスの click では開いたままにしない）
    const pointerTypeRef = useRef(null);
    // マウスで乗せて出す全文は、ヒントの吹き出しが出ていても出す（チャレンジを始めるとヒントが
    // 自動で開くので、止めると吹き出しを閉じるまで課題が読めない）。乗せているあいだだけの一時的な
    // ものなので、吹き出しの状態（ページ・ドラッグした位置）は変えずに上へ重ねる（CSS の z-index）。
    // 「できた！」の toast が出ているあいだは出さない。メニューバーのメニューが開いているあいだも出さない
    // （パネルはメニューバーと同じ z-index で DOM では後ろにあるので、重なるとメニューの項目を隠す）
    const hoverOpen = hovered && !toastVisible && !menuOpen;
    // タップで開いたままにするパネルは、吹き出し・toast と重ねない（開くときは onOpenFullText で閉じる）
    const pinCovered = Boolean(hintVisible || toastVisible);
    const pinOpen = pinned && !pinCovered;
    const open = pinOpen || hoverOpen;
    // ［どこがまだ？］で開いたか。ボタンが無くなったら（「できた！」・始めなおし）閉じる
    const parts = challenge.taskParts || null;
    const notYetOffered = Boolean(notYetDone && parts);
    const [showsNotYet, setShowsNotYet] = useState(false);
    const notYetOpen = pinOpen && showsNotYet && notYetOffered;
    const markedPart = notYetOffered ? firstUnfinishedPart(parts, notYetDone, task, intl.locale) : null;
    const notYetButtonRef = useRef(null);
    const panelRef = useRef(null);
    const pinnedStyle = partNamesVisible ? styles.fullTextPinnedOverNames : styles.fullTextPinned;

    // 全文の文の高さを測り、残りを図に使う（図が入るかは文の行数で変わる）。開いたとき・課題が変わったときに測る
    const textRef = useRef(null);
    const [textHeight, setTextHeight] = useState(null);
    const measureText = Boolean(open && activityDiagram && !notYetOpen);
    useLayoutEffect(() => {
        if (measureText && textRef.current) setTextHeight(textRef.current.offsetHeight || null);
    }, [measureText, task]);

    useEffect(() => {
        if (pinCovered) setPinned(false);
    }, [pinCovered]);
    // バーの「ヒント」を押して吹き出しを出したときは、乗せたままでもホバーのパネルを引っ込める
    // （出したばかりの吹き出しを隠さない）。もう一度乗せ直せば出る
    const prevHintVisibleRef = useRef(Boolean(hintVisible));
    useEffect(() => {
        if (hintVisible && !prevHintVisibleRef.current) {
            clearHoverTimer();
            setHovered(false);
        }
        prevHintVisibleRef.current = Boolean(hintVisible);
    }, [hintVisible, clearHoverTimer]);
    // 「ガイド」を押して名前の札を出したときも同じく引っこめる（押したマウスはバーの上にあるので、
    // そのままだと全文のパネルが課題バー・タブの札を隠す）
    const prevPartNamesVisibleRef = useRef(Boolean(partNamesVisible));
    useEffect(() => {
        if (partNamesVisible && !prevPartNamesVisibleRef.current) {
            clearHoverTimer();
            setHovered(false);
        }
        prevPartNamesVisibleRef.current = Boolean(partNamesVisible);
    }, [partNamesVisible, clearHoverTimer]);
    useEffect(() => setPinned(false), [task]);
    // 次のチャレンジでは、横に動かしたバー（スマホ）を始めにもどして、課題の文から見せる
    const barRef = useRef(null);
    useEffect(() => {
        if (barRef.current) barRef.current.scrollLeft = 0;
    }, [task]);
    // タップで開いた全文が閉じたら知らせる（どう閉じても。隠していた「できた！」を出し直すため・#1639）
    const prevPinnedRef = useRef(pinned);
    const onCloseFullTextRef = useRef(onCloseFullText);
    onCloseFullTextRef.current = onCloseFullText;
    useEffect(() => {
        if (prevPinnedRef.current && !pinned && onCloseFullTextRef.current) onCloseFullTextRef.current();
        prevPinnedRef.current = pinned;
    }, [pinned]);

    // ［どこがまだ？］のパネルを閉じる。ボタンを押したマウスはバーの上にあるので、乗せて出す全文も引っこめる
    // （残すと、印の無い全文に替わるだけで閉じない）。パネルの中のフォーカスは、消える前にボタンへ戻す
    const closeNotYet = useCallback(() => {
        clearHoverTimer();
        setHovered(false);
        setPinned(false);
        if (panelRef.current && panelRef.current.contains(document.activeElement) && notYetButtonRef.current) {
            notYetButtonRef.current.focus({ preventScroll: true });
        }
    }, [clearHoverTimer]);
    const handleNotYetClick = useCallback(() => {
        if (notYetOpen) {
            closeNotYet();
            return;
        }
        clearHoverTimer();
        setHovered(false);
        if (onOpenNotYet) onOpenNotYet(markedPart);
        setShowsNotYet(true);
        setPinned(true);
    }, [clearHoverTimer, closeNotYet, markedPart, notYetOpen, onOpenNotYet]);
    const handleNotYetHint = useCallback(
        (e) => {
            // マウス・タッチで押したときは、closeNotYet がボタンへフォーカスを戻す前に外し、次のキーを作品に届ける
            releaseButtonFocus(e);
            closeNotYet();
            onHint();
        },
        [closeNotYet, onHint],
    );
    useEffect(() => {
        if (!pinned) setShowsNotYet(false);
    }, [pinned]);
    useEffect(() => {
        if (showsNotYet && !notYetOffered) closeNotYet();
    }, [closeNotYet, notYetOffered, showsNotYet]);

    // タップで開いているあいだ、外を押す・Esc で閉じる
    useEffect(() => {
        if (!pinned) return () => {};
        const close = showsNotYet ? closeNotYet : () => setPinned(false);
        const handlePointer = (e) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target)) close();
        };
        const handleKey = (e) => {
            if (e.key === 'Escape') close();
        };
        // mousedown ではなく pointerdown（capture）で見る。Blockly のコードエリアは pointerdown を
        // preventDefault するので、互換の mousedown が来ず、コードエリアを押しても閉じなかった。
        // pointerdown はタッチも含む
        document.addEventListener('pointerdown', handlePointer, true);
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('pointerdown', handlePointer, true);
            document.removeEventListener('keydown', handleKey);
        };
    }, [closeNotYet, pinned, showsNotYet]);

    // タッチでも pointerover が来るので、マウスのときだけ見る
    const handlePointerEnter = useCallback(
        (e) => {
            if (e.pointerType !== 'mouse') return;
            clearHoverTimer();
            hoverTimerRef.current = setTimeout(() => {
                hoverTimerRef.current = null;
                setHovered(true);
            }, HOVER_DELAY_MS);
        },
        [clearHoverTimer],
    );
    const handlePointerLeave = useCallback(
        (e) => {
            if (e.pointerType !== 'mouse') return;
            clearHoverTimer();
            setHovered(false);
        },
        [clearHoverTimer],
    );

    const handleTaskPointerDown = useCallback((e) => {
        pointerTypeRef.current = e.pointerType || null;
    }, []);
    // タップ（とキーボード）で開閉する。マウスは乗せれば出ているので、押しても変えない
    const handleTaskClick = useCallback(() => {
        const pointerType = pointerTypeRef.current;
        pointerTypeRef.current = null;
        if (pointerType === 'mouse') return;
        if (!pinned && onOpenFullText) onOpenFullText();
        setPinned(!pinned);
    }, [pinned, onOpenFullText]);

    return (
        // マウス・タッチで押したボタンにフォーカスを残さない（残ると、次のスペースキー・矢印キーが作品に届かない・#5921）
        <div className={styles.wrapper} ref={wrapperRef} onClick={releaseButtonFocus}>
            <div
                className={overQuiz ? styles.barOverQuiz : styles.bar}
                ref={barRef}
                data-testid="lesson-task-bar"
                role="region"
                aria-label={intl.formatMessage(messages.ariaLabel)}
                onPointerEnter={handlePointerEnter}
                onPointerLeave={handlePointerLeave}
            >
                <span className={styles.position} data-testid="lesson-task-bar-position">
                    {intl.formatMessage(messages.position, { number: challenge.number, count: challengeCount })}
                </span>
                {assignmentBand}
                {/* 読んで作るチャレンジの印（説明と図だけで指示する形だと、始める前にわかるように） */}
                {readDiagram && (
                    <span className={styles.mode} data-testid="lesson-task-bar-read-diagram">
                        {intl.formatMessage(messages.readDiagram)}
                    </span>
                )}
                <button
                    type="button"
                    className={styles.task}
                    data-testid="lesson-task-bar-task"
                    aria-expanded={open}
                    aria-controls={FULL_TEXT_ID}
                    onPointerDown={handleTaskPointerDown}
                    onClick={handleTaskClick}
                >
                    {toOneLine(task)}
                </button>
                {/* ペアでやるチャレンジの役（役のあるチャレンジだけ） */}
                {role && onChooseRole && (
                    <LessonRolePicker role={role.role} source={role.source} onChoose={onChooseRole} />
                )}
                {/* ［どこがまだ？］: 動かしたのに「できた！」が出ないときだけ出し、「できた！」まで残す（#5858） */}
                {notYetOffered && (
                    <button
                        type="button"
                        className={styles.buttonNotYet}
                        data-testid="lesson-task-bar-not-yet"
                        ref={notYetButtonRef}
                        aria-expanded={notYetOpen}
                        aria-controls={FULL_TEXT_ID}
                        onClick={handleNotYetClick}
                    >
                        {intl.formatMessage(notYetMessages.button)}
                    </button>
                )}
                {/* 「ガイド」: 画面の部分の名前の札を出す・消す（#2133）。「ヒント」と同じ大きさで、目のアイコンで出し入れの状態を見せる */}
                {onTogglePartNames && (
                    <button
                        type="button"
                        className={styles.buttonGuide}
                        data-testid="lesson-task-bar-part-names"
                        aria-pressed={partNamesVisible}
                        onClick={onTogglePartNames}
                    >
                        <GuideIcon open={partNamesVisible} />
                        {intl.formatMessage(messages.partNames)}
                    </button>
                )}
                {onHint && (
                    <button
                        type="button"
                        className={hintNudge ? styles.buttonNudge : styles.button}
                        data-testid="lesson-task-bar-hint"
                        data-nudge={hintNudge ? 'true' : 'false'}
                        disabled={!hintAvailable}
                        onClick={onHint}
                    >
                        {intl.formatMessage(messages.hint)}
                    </button>
                )}
                <button
                    type="button"
                    className={styles.buttonPrimary}
                    data-testid="lesson-task-bar-quit"
                    onClick={onQuit}
                >
                    {intl.formatMessage(messages.another)}
                </button>
                {onEnd && (
                    <button
                        type="button"
                        className={styles.buttonEnd}
                        data-testid="lesson-task-bar-end"
                        onClick={onEnd}
                    >
                        {intl.formatMessage(messages.end)}
                    </button>
                )}
            </div>
            {open && (
                <div
                    className={classNames(pinOpen ? pinnedStyle : styles.fullText, {
                        [styles.notYetPanel]: notYetOpen,
                    })}
                    data-testid="lesson-task-bar-full-text"
                    id={FULL_TEXT_ID}
                    ref={panelRef}
                >
                    <p
                        className={notYetOpen ? styles.fullTextTextMarked : styles.fullTextText}
                        data-testid="lesson-task-bar-full-text-text"
                        ref={textRef}
                    >
                        {notYetOpen ? (
                            <MarkedTask done={notYetDone} marked={markedPart} parts={parts} task={task} />
                        ) : (
                            task
                        )}
                    </p>
                    {/* 図は答えのプログラムから描くので、［どこがまだ？］では出さない（答えを見せない） */}
                    {notYetOpen && (
                        <div className={styles.notYetHelp}>
                            {markedPart !== null && parts[markedPart].waitsForPartner && (
                                <span className={styles.notYetPartner} data-testid="lesson-task-bar-not-yet-partner">
                                    {intl.formatMessage(notYetMessages.partner)}
                                </span>
                            )}
                            <span>{intl.formatMessage(notYetMessages.help)}</span>
                            {onHint && hintAvailable && (
                                <button
                                    type="button"
                                    className={styles.notYetHint}
                                    data-testid="lesson-task-bar-not-yet-hint"
                                    onClick={handleNotYetHint}
                                >
                                    {intl.formatMessage(notYetMessages.hint)}
                                </button>
                            )}
                        </div>
                    )}
                    {activityDiagram && !notYetOpen && (
                        <FullTextDiagram layout={activityDiagram} textHeight={textHeight} />
                    )}
                    {image && !notYetOpen && (
                        <img
                            className={styles.fullTextImage}
                            data-testid="lesson-task-bar-full-text-image"
                            src={image.src}
                            alt={image.alt ? intl.formatMessage(image.alt) : ''}
                        />
                    )}
                </div>
            )}
        </div>
    );
};

LessonTaskBar.propTypes = {
    // 答えのプログラムから描いたアクティビティ図の置き方（lib/lessons/activity-diagram の layout）。全文の文の下に
    // 描く。図を出さないチャレンジでは null
    activityDiagram: PropTypes.shape({
        width: PropTypes.number.isRequired,
        height: PropTypes.number.isRequired,
        shapes: PropTypes.arrayOf(PropTypes.object).isRequired,
        edges: PropTypes.arrayOf(PropTypes.object).isRequired,
    }),
    // クラスの課題の小さな帯（lesson-assignment-band の compact）。位置の右に出す。課題のチャレンジでなければ null
    assignmentBand: PropTypes.node,
    // courses.js の defineChallenge が返す形（number / name / task / image / mode）
    challenge: PropTypes.shape({
        // 'readDiagram' = 読んで作るチャレンジ（バーに印を出す）
        mode: PropTypes.string,
        number: PropTypes.number.isRequired,
        name: PropTypes.object.isRequired,
        task: PropTypes.object,
        // 課題の文の言葉と条件の組（lib/lessons/task-parts.js）
        taskParts: PropTypes.arrayOf(PropTypes.object),
        image: PropTypes.shape({
            src: PropTypes.string.isRequired,
            alt: PropTypes.object,
        }),
    }).isRequired,
    challengeCount: PropTypes.number.isRequired,
    hintAvailable: PropTypes.bool,
    // 手が止まっているので「ヒント」をゆっくり光らせるか（containers/lesson-mode.jsx の useIdleNudge・#2132）
    hintNudge: PropTypes.bool,
    // ヒントの吹き出しが出ているか（出ているあいだはタップで全文を開いたままにしない。ホバーでは出す）
    hintVisible: PropTypes.bool,
    // メニューバーのメニュー（ファイル・編集など）が開いているか（開いているあいだはホバーで全文を出さない）
    menuOpen: PropTypes.bool,
    // 課題の文の言葉ごとの「できた」（taskParts の順）。［どこがまだ？］を出すときだけ渡す（ほかは null）
    notYetDone: PropTypes.arrayOf(PropTypes.bool),
    // ［どこがまだ？］を開いた（「まだ」の印を付けた言葉の番号。ヒントの吹き出しを小さくする・計測を送る）
    onOpenNotYet: PropTypes.func,
    // レッスンをおえる（レッスンから出て、いつもの画面にもどる。レッスン表は開かない）。無ければボタンを出さない
    onEnd: PropTypes.func,
    // ヒントの吹き出しを出す・閉じる。無ければボタンを出さない（答えを書く問題）
    onHint: PropTypes.func,
    // タップで開いた全文のパネルが閉じたとき（クイズのある「できた！」を出し直す）
    onCloseFullText: PropTypes.func,
    // タップで全文のパネルを開くとき（ヒントの吹き出し・「できた！」を閉じる）
    onOpenFullText: PropTypes.func,
    // ペアでやるチャレンジの役を選びなおした（役のあるチャレンジだけ。lib/lessons/role-swap.js の ROLES）
    onChooseRole: PropTypes.func,
    // ほかのチャレンジへ（いまのチャレンジを終えてレッスン表を開く）
    onQuit: PropTypes.func.isRequired,
    // 「どこでしょう？」のクイズのチャレンジか（画面に重ねる受け皿より上に出して、押せるようにする）
    overQuiz: PropTypes.bool,
    // 「ガイド」（画面の部分の名前の札を出す・消す）。無ければボタンを出さない
    onTogglePartNames: PropTypes.func,
    // 名前の札が出ているか
    partNamesVisible: PropTypes.bool,
    // いまの役（役のあるチャレンジだけ・reducers/lesson-mode.js の getCurrentRole）。無ければ役のボタンを出さない
    role: PropTypes.shape({
        role: PropTypes.string.isRequired,
        source: PropTypes.string,
    }),
    // 「できた！」の toast が出ているか（出ているあいだは全文のパネルを出さない。ホバーでも）
    toastVisible: PropTypes.bool,
};

export default LessonTaskBar;
