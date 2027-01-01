// レッスンモードでメニューバーの下に画面の幅いっぱいで出す課題バー（1 行）。
// 「何個め / 全部で何個」・課題の 1 行・ガイド・ヒント・ほかのチャレンジへ・レッスンをおえる。見た目の高さは 40px に収め、
// 1300×600 の授業のパソコンでコードエリアを圧迫しない。
// 課題の全文（チャレンジの定義の改行つき・アクティビティ図や画像があればそれも）は、バーにマウスを乗せているあいだ
// バーの下に大きめの字で出す（先生がプロジェクターに映して説明する場面のため。課題が短くても出す。
// 横切っただけでちらつかないよう、乗せてから少し待って出す）。
// タッチ（SP）では課題の文のタップで開き、もう一度のタップで閉じる。パネルは absolute なので、
// エディタの列・ステージの列の幅も高さも変えない。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { diagramScaleFor } from '../../lib/lessons/activity-diagram/layout';
import { isReadDiagram } from '../../lib/lessons/read-diagram';
import { formatRoleMessage } from '../../lib/lessons/role-swap';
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

const LessonTaskBar = ({
    activityDiagram = null,
    assignmentBand = null,
    challenge,
    challengeCount,
    hintAvailable,
    hintNudge = false,
    hintVisible,
    menuOpen,
    onEnd,
    onCloseFullText,
    onHint,
    onOpenFullText,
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
    const pinnedStyle = partNamesVisible ? styles.fullTextPinnedOverNames : styles.fullTextPinned;

    // 全文の文の高さを測り、残りを図に使う（図が入るかは文の行数で変わる）。開いたとき・課題が変わったときに測る
    const textRef = useRef(null);
    const [textHeight, setTextHeight] = useState(null);
    const measureText = Boolean(open && activityDiagram);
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

    // タップで開いているあいだ、外を押す・Esc で閉じる
    useEffect(() => {
        if (!pinned) return () => {};
        const handlePointer = (e) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setPinned(false);
        };
        const handleKey = (e) => {
            if (e.key === 'Escape') setPinned(false);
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
    }, [pinned]);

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
        <div className={styles.wrapper} ref={wrapperRef}>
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
                    className={pinOpen ? pinnedStyle : styles.fullText}
                    data-testid="lesson-task-bar-full-text"
                    id={FULL_TEXT_ID}
                >
                    <p className={styles.fullTextText} data-testid="lesson-task-bar-full-text-text" ref={textRef}>
                        {task}
                    </p>
                    {activityDiagram && <FullTextDiagram layout={activityDiagram} textHeight={textHeight} />}
                    {image && (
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
