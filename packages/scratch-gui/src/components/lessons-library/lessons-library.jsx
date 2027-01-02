// レッスン表（フルスクリーンのモーダル）。「スプライトを選ぶ」画面（components/library）と同じ形に
// そろえる（児童・生徒が見慣れているため・#1530）:
//   - 紫のヘッダー（← 戻る ／ レッスンを選ぶ）
//   - 薄い紫の帯に検索ボックス ＋ 区切り ＋ 言語のボタン（コースがある言語だけ。選んだものはオレンジ）。
//     ジャンルが 2 つ以上なら 2 段目にジャンル（カテゴリ）へのリンク（色の点＋名前。押すとそのジャンルまで
//     スクロール。いま見ているジャンルは白い地＋ジャンルの色の輪・#3286）。中学校の「チャット」「センサー」のコースを
//     始めていれば、その段の右に高校の「情報」の知らせ（high-school-joho-notice。ブロックの一覧だけ・EPIC #5970）
//   - カテゴリ = コースの上の小さな見出し（きほん／音と図形／アプリ・ゲーム／ハードウェア・#2792）。ジャンルごとに
//     ブロックのなかまの色を薄く敷いた地で囲む（#3286）。ジャンルの中のコースは学年の低い順
//   - コース = 大きい見出し（全部できたら名前の前に ✓、右に教科・学年の小さな印とプログレスバーと「5 / 11」）、
//     レッスン = 小さい見出し、チャレンジ = カード（左にブロックの色の帯・右に名前。できたら右上に ✓）
// 絞り込み・言語・ジャンルのリンクの判定は lib/lessons/library-filter.js（純粋関数）。
// コース・レッスンの見出しは押すと開閉できる。表を開いたときの開き方（いま進めているところだけ開く・#2148）は
// lib/lessons/library-fold.js（純粋関数）。開閉は覚えない（表を開くたびに決まりどおり）。
// メニューの「レッスン」で開き直したとき（いまやっているチャレンジがある・#3386）は、その言語で開き、そのコースと
// レッスンを開いて、カードに「いまやっている」（紫の枠と札）を付け、カードを表の上から 1/3 の高さに合わせる
// （lib/lessons/library-fold.js の currentCardScrollTop）。表のいちばん下には、お知らせのカード
// （lessons-library-announcements.jsx）と、表の高さの半分の余白を置く（いちばん下のチャレンジも上げられるように）。
// 状態（記録・開く・閉じる）は containers/lessons-library.jsx が渡す。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import TagButton from '../../containers/tag-button.jsx';
import { hasStartedHighSchoolJohoCourse } from '../../lib/high-school-joho.js';
import { ANNOUNCEMENTS } from '../../lib/lessons/announcements';
import { restrictCourseStatus } from '../../lib/lessons/assignment-progress';
import { COURSE_CATEGORIES, courseAudienceLabel, courseCategoryMessage, LANGUAGES } from '../../lib/lessons/courses';
import { currentChallengeFocus } from '../../lib/lessons/lesson-progress';
import {
    categoryNavItems,
    currentCategory,
    filterCourseStatuses,
    groupStatusesByCategory,
    libraryLanguages,
    matchesQuery,
    normalizeQuery,
    showCategoryNav,
    sortCoursesByCategory,
} from '../../lib/lessons/library-filter';
import {
    currentCardScrollTop,
    focusScrollTarget,
    focusedLessonScrollTop,
    initialFoldState,
    lessonDots,
} from '../../lib/lessons/library-fold';
import { DARK_MODE, DEFAULT_MODE, getColorsForMode } from '../../lib/settings/color-mode';
import Divider from '../divider/divider.jsx';
import Filter from '../filter/filter.jsx';
import HighSchoolJohoNotice from '../high-school-joho-notice/high-school-joho-notice.jsx';
import LessonMaterials from '../lesson-materials/lesson-materials.jsx';
import LessonsLibraryAnnouncements from './lessons-library-announcements.jsx';
import styles from './lessons-library.css';

const messages = defineMessages({
    categoryNav: {
        id: 'gui.lessonsLibrary.categoryNav',
        description: 'Label (for screen readers) of the row of links to the genres of courses in the lessons library',
        defaultMessage: 'Genres',
    },
    title: {
        id: 'gui.lessonsLibrary.title',
        description: 'Title of the lessons library modal',
        defaultMessage: 'Choose a Lesson',
    },
    search: {
        id: 'gui.lessonsLibrary.search',
        description: 'Placeholder of the search box of the lessons library (searches challenge names)',
        defaultMessage: 'Search',
    },
    noMatch: {
        id: 'gui.lessonsLibrary.noMatch',
        description: 'Shown when no challenge name contains the search text',
        defaultMessage: 'No challenges match "{query}"',
    },
    tabBlocks: {
        id: 'gui.lessonsLibrary.tab.blocks',
        description: 'Language button for block courses in the lessons library',
        defaultMessage: 'Blocks',
    },
    tabRuby: {
        id: 'gui.lessonsLibrary.tab.ruby',
        description: 'Language button for Ruby courses in the lessons library',
        defaultMessage: 'Ruby',
    },
    tabDncl: {
        id: 'gui.lessonsLibrary.tab.dncl',
        description: 'Language button for Japanese (DNCL) courses in the lessons library',
        defaultMessage: 'Japanese (DNCL)',
    },
    lessonNumber: {
        id: 'gui.lessonsLibrary.lessonNumber',
        description: 'Heading of a lesson: its number within the course',
        defaultMessage: 'Lesson {number}',
    },
    courseProgress: {
        id: 'gui.lessonsLibrary.courseProgress',
        description: 'How many challenges of a course are done, next to its progress bar',
        defaultMessage: '{completed} / {total}',
    },
    lessonProgress: {
        id: 'gui.lessonsLibrary.lessonProgress',
        description: 'How many challenges of a lesson are done, at the right of the lesson heading',
        defaultMessage: '{completed} / {total}',
    },
    openLesson: {
        id: 'gui.lessonsLibrary.openLesson',
        description: 'Tooltip of a closed lesson heading: pressing it shows the challenges of the lesson',
        defaultMessage: 'Show the challenges',
    },
    closeLesson: {
        id: 'gui.lessonsLibrary.closeLesson',
        description: 'Tooltip of an open lesson heading: pressing it hides the challenges of the lesson',
        defaultMessage: 'Hide the challenges',
    },
    openCourse: {
        id: 'gui.lessonsLibrary.openCourse',
        description: 'Tooltip of a closed course heading: pressing it shows the lessons of the course',
        defaultMessage: 'Show the lessons',
    },
    closeCourse: {
        id: 'gui.lessonsLibrary.closeCourse',
        description: 'Tooltip of an open course heading: pressing it hides the lessons of the course',
        defaultMessage: 'Hide the lessons',
    },
    done: {
        id: 'gui.lessonsLibrary.done',
        description: 'Label of the check on a completed challenge or course',
        defaultMessage: 'Done',
    },
    advanced: {
        id: 'gui.lessonsLibrary.advanced',
        description:
            'Label of the ☆ mark on an advanced challenge (not needed for the lesson check; for students who finish ' +
            'the required ones early)',
        defaultMessage: 'Advanced',
    },
    required: {
        id: 'gui.lessonsLibrary.required',
        description: 'Label of the ★ mark on a challenge the teacher made required for the class assignment',
        defaultMessage: 'Required',
    },
    recommended: {
        id: 'gui.lessonsLibrary.recommended',
        description:
            'Mark on a challenge that the readiness check recommends (the student missed its question). It goes ' +
            'away when the question is answered right later or the challenge is completed',
        defaultMessage: 'Recommended',
    },
    reviewTitle: {
        id: 'gui.lessons.review.title',
        description:
            'Heading of the section after the assignment challenges in a lesson library limited to a class ' +
            'assignment: the readiness check and the challenges it recommends, outside the assignment',
        defaultMessage: 'Review (outside the assignment)',
    },
    reviewNote: {
        id: 'gui.lessons.review.note',
        description:
            'Note under the heading of the review section: these challenges do not count toward the assignment',
        defaultMessage: 'The readiness check and what it recommends. These do not count toward the assignment.',
    },
    next: {
        id: 'gui.lessonsLibrary.next',
        description: 'Mark on the challenge to do next (opened from "Next challenge" on the completed toast)',
        defaultMessage: 'Next!',
    },
    current: {
        id: 'gui.lessonsLibrary.current',
        description:
            'Mark on the challenge the student is doing now (when the lessons library is opened again from the menu)',
        defaultMessage: 'Doing now',
    },
    categoryMotion: {
        id: 'gui.lessonsLibrary.category.motion',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Motion',
    },
    categoryLooks: {
        id: 'gui.lessonsLibrary.category.looks',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Looks',
    },
    categorySound: {
        id: 'gui.lessonsLibrary.category.sound',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Sound',
    },
    categoryEvents: {
        id: 'gui.lessonsLibrary.category.events',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Events',
    },
    categoryControl: {
        id: 'gui.lessonsLibrary.category.control',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Control',
    },
    categorySensing: {
        id: 'gui.lessonsLibrary.category.sensing',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Sensing',
    },
    categoryOperators: {
        id: 'gui.lessonsLibrary.category.operators',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Operators',
    },
    categoryVariables: {
        id: 'gui.lessonsLibrary.category.variables',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Variables',
    },
    categoryLists: {
        id: 'gui.lessonsLibrary.category.lists',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Lists',
    },
    categoryExtensions: {
        id: 'gui.lessonsLibrary.category.extensions',
        description: 'Block category name used as the label of the color band of a challenge card',
        defaultMessage: 'Extensions',
    },
});

const LANGUAGE_LABELS = {
    [LANGUAGES.BLOCKS]: messages.tabBlocks,
    [LANGUAGES.RUBY]: messages.tabRuby,
    [LANGUAGES.DNCL]: messages.tabDncl,
};

// なかま（カテゴリ id）→ カードの帯の色（いまの色のモードのブロックの色。lib/settings/color-mode の
// キー）と名前。拡張機能は拡張の緑（ペンなどの拡張と同じ pen の色）
const CATEGORY_STYLES = {
    motion: { colorKey: 'motion', label: messages.categoryMotion },
    looks: { colorKey: 'looks', label: messages.categoryLooks },
    sound: { colorKey: 'sounds', label: messages.categorySound },
    events: { colorKey: 'event', label: messages.categoryEvents },
    control: { colorKey: 'control', label: messages.categoryControl },
    sensing: { colorKey: 'sensing', label: messages.categorySensing },
    operators: { colorKey: 'operators', label: messages.categoryOperators },
    variables: { colorKey: 'data', label: messages.categoryVariables },
    lists: { colorKey: 'data_lists', label: messages.categoryLists },
    extensions: { colorKey: 'pen', label: messages.categoryExtensions },
};

// ジャンル（コースのカテゴリ）→ その色にするブロックのなかま（lib/settings/color-mode のキー・#3286）。
// 同意したモックアップの値: きほん＝動き、音と図形＝音、アプリ・ゲーム＝イベント、ハードウェア＝拡張（ペン）
const GENRE_COLOR_KEYS = {
    [COURSE_CATEGORIES.BASICS]: 'motion',
    [COURSE_CATEGORIES.SOUND_AND_SHAPES]: 'sounds',
    [COURSE_CATEGORIES.APPS_AND_GAMES]: 'event',
    [COURSE_CATEGORIES.HARDWARE]: 'pen',
};

// 白っぽい地の上に置くブロックの色。ダークのブロックは地（colourPrimary）がほぼ黒なので、縁（colourTertiary）を使う
// （docs/design-system/blocks.md・カードの帯と同じ）
const blockColorOnLight = (colorMode, colorKey) => {
    const colors = getColorsForMode(colorMode)[colorKey];
    if (!colors) return null;
    return colorMode === DARK_MODE ? colors.colourTertiary : colors.colourPrimary;
};

// ジャンルの色。色の無いジャンルは null
const genreColor = (colorMode, category) =>
    GENRE_COLOR_KEYS[category] ? blockColorOnLight(colorMode, GENRE_COLOR_KEYS[category]) : null;

// ジャンルの色を CSS の変数（--genre-color）と data-genre-color で渡す
const genreColorProps = (color) => (color ? { style: { '--genre-color': color }, 'data-genre-color': color } : {});

// 見せたいところへスクロールする（jsdom には scrollIntoView が無い）
const scrollToElement = (element) => {
    if (element && typeof element.scrollIntoView === 'function') element.scrollIntoView({ block: 'start' });
};

// 見せたいレッスンへスクロールする（#4610）。コースの見出しも見えるように、見出しの位置から決める
// （lib/lessons/library-fold.js の focusedLessonScrollTop）
const scrollToFocusedLesson = (section) => {
    if (!section) return;
    const content = section.closest('[data-testid="lessons-library-content"]');
    const course = section.closest('[data-course-section]');
    const header = course ? course.querySelector('[data-course-header]') : null;
    if (!content || !header) {
        scrollToElement(section);
        return;
    }
    const base = content.getBoundingClientRect().top - content.scrollTop;
    const sectionTop = section.getBoundingClientRect().top;
    const heading = section.querySelector('h3');
    content.scrollTop = focusedLessonScrollTop({
        headerTop: header.getBoundingClientRect().top - base,
        lessonTop: sectionTop - base,
        // 囲み（.lesson-focused）の上の余白も入れて、レッスンの上端から見出しの下端まで
        lessonHeadingHeight: heading ? Math.max(0, heading.getBoundingClientRect().bottom - sectionTop) : 0,
        viewportHeight: content.clientHeight,
        scrollHeight: content.scrollHeight,
    });
};

// カードの左の帯。色はそのチャレンジで多く使うブロックのなかまの色（challenge.card.category・
// 決め方は lib/lessons/card-color.js）。無ければ色無し
const CardBand = ({ challenge, colorMode }) => {
    const intl = useIntl();
    const categoryId = challenge.card ? challenge.card.category : null;
    const category = categoryId ? CATEGORY_STYLES[categoryId] : null;
    const label = category ? intl.formatMessage(category.label) : null;
    // ダークのブロックは地（colourPrimary）がほぼ黒で、なかまの色は縁（colourTertiary）に出る。
    // 白いカードの帯では地の色だとどれも黒く見えるので、縁の色を使う
    const bandColor = category ? blockColorOnLight(colorMode, category.colorKey) : null;
    return (
        <span
            className={classNames(styles.cardBand, { [styles.cardBandNone]: !bandColor })}
            data-testid="lessons-library-card-band"
            data-category={categoryId || ''}
            {...(bandColor ? { style: { backgroundColor: bandColor } } : {})}
            {...(label ? { role: 'img', 'aria-label': label, title: label } : { 'aria-hidden': true })}
        />
    );
};

CardBand.propTypes = {
    challenge: PropTypes.shape({
        card: PropTypes.shape({ category: PropTypes.string, main: PropTypes.string }),
    }).isRequired,
    colorMode: PropTypes.string.isRequired,
};

const ChallengeCard = ({
    challenge,
    colorMode,
    completed,
    current = false,
    next,
    pulse = false,
    recommended = false,
    required = false,
    onCurrentMount = null,
    onPulseEnd = null,
    onSelect,
}) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onSelect(challenge.id), [challenge.id, onSelect]);
    const buttonRef = useRef(null);
    useEffect(() => {
        if (current && onCurrentMount) onCurrentMount(buttonRef.current);
    }, [current, onCurrentMount]);
    // 発展（#2793）は ☆ と点線の枠。先生が課題で必須（★）にしたときは ★ を出す（先生の設定が優先）
    const advanced = Boolean(challenge.advanced) && !required;
    return (
        <li className={styles.cardItem}>
            <button
                ref={buttonRef}
                type="button"
                className={classNames(styles.card, {
                    [styles.cardDone]: completed,
                    [styles.cardNext]: next,
                    [styles.cardCurrent]: current,
                    [styles.cardPulse]: current && pulse,
                    [styles.cardRequired]: required,
                    [styles.cardAdvanced]: advanced,
                    [styles.cardRecommended]: recommended,
                })}
                data-testid={`lessons-library-challenge-${challenge.id}`}
                data-completed={completed ? 'true' : 'false'}
                data-next={next ? 'true' : 'false'}
                data-current={current ? 'true' : 'false'}
                data-pulse={current && pulse ? 'true' : 'false'}
                data-required={required ? 'true' : 'false'}
                data-advanced={advanced ? 'true' : 'false'}
                data-recommended={recommended ? 'true' : 'false'}
                onClick={handleClick}
                {...(current && pulse && onPulseEnd ? { onAnimationEnd: onPulseEnd } : {})}
            >
                <CardBand challenge={challenge} colorMode={colorMode} />
                <span className={styles.cardName}>{intl.formatMessage(challenge.name)}</span>
                {current ? (
                    <span className={styles.currentMark} data-testid="lessons-library-challenge-current">
                        {intl.formatMessage(messages.current)}
                    </span>
                ) : null}
                {next ? (
                    <span className={styles.nextMark} data-testid="lessons-library-challenge-next">
                        {intl.formatMessage(messages.next)}
                    </span>
                ) : null}
                {recommended ? (
                    <span
                        className={classNames(styles.recommendedMark, {
                            [styles.recommendedMarkWithNext]: next,
                            // 「いまやっている」は「次はこれ！」より長いので、もっと左に寄せる（#3386）
                            [styles.recommendedMarkWithCurrent]: current,
                        })}
                        data-testid="lessons-library-challenge-recommended"
                    >
                        {intl.formatMessage(messages.recommended)}
                    </span>
                ) : null}
                {required ? (
                    <span
                        className={styles.requiredMark}
                        data-testid="lessons-library-challenge-required"
                        role="img"
                        aria-label={intl.formatMessage(messages.required)}
                        title={intl.formatMessage(messages.required)}
                    >
                        {'★'}
                    </span>
                ) : null}
                {advanced ? (
                    <span
                        className={styles.advancedMark}
                        data-testid="lessons-library-challenge-advanced"
                        role="img"
                        aria-label={intl.formatMessage(messages.advanced)}
                        title={intl.formatMessage(messages.advanced)}
                    >
                        {'☆'}
                    </span>
                ) : null}
                {completed ? (
                    <span
                        className={styles.cardCheck}
                        data-testid="lessons-library-challenge-done"
                        role="img"
                        aria-label={intl.formatMessage(messages.done)}
                    >
                        {'✓'}
                    </span>
                ) : null}
            </button>
        </li>
    );
};

ChallengeCard.propTypes = {
    challenge: PropTypes.shape({
        id: PropTypes.string.isRequired,
        number: PropTypes.number.isRequired,
        name: PropTypes.object.isRequired,
        card: PropTypes.object,
        // 発展のチャレンジ（☆ と点線の枠・#2793）
        advanced: PropTypes.bool,
    }).isRequired,
    colorMode: PropTypes.string.isRequired,
    completed: PropTypes.bool.isRequired,
    // いまやっているチャレンジ（紫の枠と「いまやっている」の札・#3386）。「次はこれ！」と重なるときは呼ぶ側でこちらだけにする
    current: PropTypes.bool,
    next: PropTypes.bool,
    // 開いたときの短い強調（2 回の広がる輪）を付けるか。終わったら onPulseEnd
    pulse: PropTypes.bool,
    // いまのカードが描かれたとき（ボタンの要素を渡す）。レッスン表がスクロールの位置を合わせる
    onCurrentMount: PropTypes.func,
    onPulseEnd: PropTypes.func,
    // じゅんびチェックで「おすすめ」になったチャレンジ（「おすすめ」をカードの右下に出す・#2299）
    recommended: PropTypes.bool,
    // クラスの課題で先生が必須にしたチャレンジ（★ をカードの右に出す・課題に紐付いたときだけ）
    required: PropTypes.bool,
    onSelect: PropTypes.func.isRequired,
};

// 見出しのボタンを Space で開閉する。ボタンは Space を離したときに押される（click）が、GUI の
// vm-listener-hoc.jsx がボタンの上の keyup を preventDefault するため、Space では click が起きない
// （Enter は keydown で click が起きるので押せる）。ここで keyup を止めて自分で開閉する（click と二重にならない）
const handleSpaceKeyUp = (event, toggle) => {
    if (event.key !== ' ') return;
    event.preventDefault();
    toggle();
};

// 見出しの左の開閉の印（▶。開いているときは下に向ける。▼ と ▶ は字の大きさがそろわないので回す）
const FoldMark = ({ expanded }) => (
    <span className={classNames(styles.foldMark, { [styles.foldMarkOpen]: expanded })} aria-hidden="true">
        {'▶'}
    </span>
);

FoldMark.propTypes = {
    expanded: PropTypes.bool.isRequired,
};

// 閉じたレッスンの行の丸（チャレンジの数だけ。できた＝塗り・つぎ＝オレンジ）。数は右の「n / m」で読めるので
// 読み上げには出さない
const LessonDots = ({ lessonStatus, nextChallengeId }) => (
    <span className={styles.dots} data-testid="lessons-library-lesson-dots" aria-hidden="true">
        {lessonDots(lessonStatus, nextChallengeId).map((dot) => (
            <span
                key={dot.id}
                className={classNames(styles.dot, styles[`dot-${dot.state}`], {
                    [styles.dotAdvanced]: dot.advanced,
                })}
                data-testid="lessons-library-lesson-dot"
                data-state={dot.state}
                data-advanced={dot.advanced ? 'true' : 'false'}
            />
        ))}
    </span>
);

LessonDots.propTypes = {
    lessonStatus: PropTypes.shape({ challenges: PropTypes.array.isRequired }).isRequired,
    nextChallengeId: PropTypes.string,
};

const LessonSection = ({
    lessonStatus,
    colorMode,
    currentChallengeId = null,
    expanded,
    focused,
    nextChallengeId,
    pulse = false,
    recommendedChallengeIds = [],
    requiredChallengeIds = [],
    scrollToFocus = true,
    onCurrentMount = null,
    onPulseEnd = null,
    onSelectChallenge,
    onToggle,
}) => {
    const { lesson, number, completedCount, checkCount, allCompleted } = lessonStatus;
    const intl = useIntl();
    const sectionRef = useRef(null);
    useEffect(() => {
        if (focused && scrollToFocus) scrollToFocusedLesson(sectionRef.current);
    }, [focused, scrollToFocus]);
    const handleToggle = useCallback(() => onToggle(lesson.id), [lesson.id, onToggle]);
    const handleKeyUp = useCallback((event) => handleSpaceKeyUp(event, handleToggle), [handleToggle]);
    const cardsId = `lessons-library-lesson-cards-${lesson.id}`;
    return (
        <section
            ref={sectionRef}
            className={classNames(styles.lesson, {
                [styles.lessonFocused]: focused,
                [styles.lessonClosed]: !expanded,
            })}
            data-testid={`lessons-library-lesson-${lesson.id}`}
            data-focused={focused ? 'true' : 'false'}
            data-expanded={expanded ? 'true' : 'false'}
        >
            <h3 className={styles.lessonTitle}>
                <button
                    type="button"
                    className={styles.lessonToggle}
                    aria-expanded={expanded}
                    aria-controls={cardsId}
                    title={intl.formatMessage(expanded ? messages.closeLesson : messages.openLesson)}
                    data-testid={`lessons-library-lesson-toggle-${lesson.id}`}
                    onClick={handleToggle}
                    onKeyUp={handleKeyUp}
                >
                    <FoldMark expanded={expanded} />
                    {allCompleted ? (
                        <span
                            className={styles.lessonCheck}
                            data-testid="lessons-library-lesson-done"
                            role="img"
                            aria-label={intl.formatMessage(messages.done)}
                        >
                            {'✓'}
                        </span>
                    ) : null}
                    <span className={styles.lessonNumber}>
                        {intl.formatMessage(messages.lessonNumber, { number })}
                    </span>
                    <span className={styles.lessonName}>{intl.formatMessage(lesson.name)}</span>
                    {expanded ? null : <LessonDots lessonStatus={lessonStatus} nextChallengeId={nextChallengeId} />}
                    <span className={styles.lessonProgress} data-testid="lessons-library-lesson-progress-text">
                        {intl.formatMessage(messages.lessonProgress, {
                            completed: Math.min(completedCount, checkCount),
                            total: checkCount,
                        })}
                    </span>
                </button>
            </h3>
            {/* 閉じていてもカードは残す（隠すだけ）。aria-controls の先が無くならないように */}
            <ul className={styles.cards} id={cardsId} hidden={!expanded}>
                {lessonStatus.challenges.map(({ challenge, completed }) => (
                    <ChallengeCard
                        key={challenge.id}
                        challenge={challenge}
                        colorMode={colorMode}
                        completed={completed}
                        // 「次はこれ！」と「いまやっている」が同じカードなら「いまやっている」だけ（#3386）
                        current={challenge.id === currentChallengeId}
                        next={challenge.id === nextChallengeId && challenge.id !== currentChallengeId}
                        pulse={pulse}
                        recommended={recommendedChallengeIds.includes(challenge.id)}
                        required={requiredChallengeIds.includes(challenge.id)}
                        onCurrentMount={onCurrentMount}
                        onPulseEnd={onPulseEnd}
                        onSelect={onSelectChallenge}
                    />
                ))}
            </ul>
        </section>
    );
};

LessonSection.propTypes = {
    // lesson-progress.js の courseProgress が返す lessons の 1 つ（検索で challenges を絞ったもの）
    lessonStatus: PropTypes.shape({
        lesson: PropTypes.shape({
            id: PropTypes.string.isRequired,
            name: PropTypes.object.isRequired,
        }).isRequired,
        number: PropTypes.number.isRequired,
        completedCount: PropTypes.number.isRequired,
        checkCount: PropTypes.number.isRequired,
        allCompleted: PropTypes.bool.isRequired,
        challenges: PropTypes.arrayOf(
            PropTypes.shape({ challenge: PropTypes.object.isRequired, completed: PropTypes.bool.isRequired }),
        ).isRequired,
    }).isRequired,
    colorMode: PropTypes.string.isRequired,
    currentChallengeId: PropTypes.string,
    // カードを見せているか（見出しを押すと切りかわる）
    expanded: PropTypes.bool.isRequired,
    focused: PropTypes.bool,
    nextChallengeId: PropTypes.string,
    pulse: PropTypes.bool,
    onCurrentMount: PropTypes.func,
    onPulseEnd: PropTypes.func,
    recommendedChallengeIds: PropTypes.arrayOf(PropTypes.string),
    requiredChallengeIds: PropTypes.arrayOf(PropTypes.string),
    // 見せるレッスンのとき、そこへスクロールするか（URL でコースを開いたときはコースへスクロールするので false・#4613）
    scrollToFocus: PropTypes.bool,
    onSelectChallenge: PropTypes.func.isRequired,
    onToggle: PropTypes.func.isRequired,
};

/**
 * 課題だけのレッスン表の「おさらい（課題の外）」（#2300）。課題のチャレンジのあとに、じゅんびチェックとそのおすすめだけを出す。
 * 課題の数には入らない（開くと課題バーに「おさらい中」）。
 * @param {object} props - props。
 * @param {Array<{challenge: object, completed: boolean}>} props.challenges - 出すチャレンジ。
 * @param {string} props.colorMode - 色のモード。
 * @param {Array<string>} props.recommendedChallengeIds - 「おすすめ」の印を付けるチャレンジ id。
 * @param {function(string): void} props.onSelectChallenge - カードを押した。
 * @returns {React.ReactElement} 区切り。
 */
const ReviewSection = ({ challenges, colorMode, recommendedChallengeIds, onSelectChallenge }) => {
    const intl = useIntl();
    return (
        <section className={styles.review} data-testid="lessons-library-review">
            <h3 className={styles.reviewTitle}>{intl.formatMessage(messages.reviewTitle)}</h3>
            <p className={styles.reviewNote}>{intl.formatMessage(messages.reviewNote)}</p>
            <ul className={styles.cards}>
                {challenges.map(({ challenge, completed }) => (
                    <ChallengeCard
                        key={challenge.id}
                        challenge={challenge}
                        colorMode={colorMode}
                        completed={completed}
                        next={false}
                        recommended={recommendedChallengeIds.includes(challenge.id)}
                        onSelect={onSelectChallenge}
                    />
                ))}
            </ul>
        </section>
    );
};

ReviewSection.propTypes = {
    challenges: PropTypes.arrayOf(
        PropTypes.shape({ challenge: PropTypes.object.isRequired, completed: PropTypes.bool.isRequired }),
    ).isRequired,
    colorMode: PropTypes.string.isRequired,
    recommendedChallengeIds: PropTypes.arrayOf(PropTypes.string).isRequired,
    onSelectChallenge: PropTypes.func.isRequired,
};

const CourseSection = ({
    status,
    colorMode,
    currentChallengeId = null,
    expanded,
    focused = false,
    isLessonExpanded,
    focusLessonId,
    nextChallengeId,
    pulse = false,
    recommendedChallengeIds,
    requiredChallengeIds,
    showProgress = true,
    onCurrentMount = null,
    onOpenMaterial = null,
    onPulseEnd = null,
    onSelectChallenge,
    onToggleCourse,
    onToggleLesson,
}) => {
    const intl = useIntl();
    const { course, completedCount, total, allCompleted } = status;
    const handleOpenMaterial = useCallback(
        (materialId) => {
            if (onOpenMaterial) onOpenMaterial(course.id, materialId);
        },
        [course.id, onOpenMaterial],
    );
    const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0;
    const handleToggle = useCallback(() => onToggleCourse(course.id), [course.id, onToggleCourse]);
    const handleKeyUp = useCallback((event) => handleSpaceKeyUp(event, handleToggle), [handleToggle]);
    const lessonsId = `lessons-library-course-lessons-${course.id}`;
    const audience = courseAudienceLabel(course, intl);
    // URL でコースを開いたとき（#4613）: コース名と印が表の上の端で切れないよう、コースの見出しへスクロールする
    const sectionRef = useRef(null);
    useEffect(() => {
        if (focused) scrollToElement(sectionRef.current);
    }, [focused]);
    return (
        <section
            ref={sectionRef}
            className={classNames(styles.course, { [styles.courseClosed]: !expanded })}
            data-testid={`lessons-library-course-${course.id}`}
            data-course-section
            data-expanded={expanded ? 'true' : 'false'}
            data-focused={focused ? 'true' : 'false'}
        >
            <div className={styles.courseHeader} data-course-header>
                <h2 className={styles.courseTitle}>
                    <button
                        type="button"
                        className={styles.courseToggle}
                        aria-expanded={expanded}
                        aria-controls={lessonsId}
                        title={intl.formatMessage(expanded ? messages.closeCourse : messages.openCourse)}
                        data-testid={`lessons-library-course-toggle-${course.id}`}
                        onClick={handleToggle}
                        onKeyUp={handleKeyUp}
                    >
                        <FoldMark expanded={expanded} />
                        {allCompleted ? (
                            <span
                                className={styles.courseCheck}
                                data-testid="lessons-library-course-done"
                                role="img"
                                aria-label={intl.formatMessage(messages.done)}
                            >
                                {'✓'}
                            </span>
                        ) : null}
                        {intl.formatMessage(course.name)}
                    </button>
                </h2>
                {audience ? (
                    <span className={styles.courseAudience} data-testid="lessons-library-course-audience">
                        {audience}
                    </span>
                ) : null}
                {/* 課題のチャレンジだけのレッスン表では、課題の帯がコースの進み具合の役目をする（#1771） */}
                {showProgress ? (
                    <div className={styles.courseProgress} data-testid="lessons-library-course-progress">
                        <div
                            className={styles.progressBar}
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={total}
                            aria-valuenow={completedCount}
                            aria-label={intl.formatMessage(course.name)}
                        >
                            <div className={styles.progressBarValue} style={{ width: `${percent}%` }} />
                        </div>
                        <span className={styles.progressText} data-testid="lessons-library-course-progress-text">
                            {intl.formatMessage(messages.courseProgress, { completed: completedCount, total })}
                        </span>
                    </div>
                ) : null}
            </div>
            {/* 関連する教材（#2795）: 開いたコースの名前の下に 1 行。課題だけのレッスン表でも出す */}
            {expanded && course.materials && course.materials.length > 0 ? (
                <LessonMaterials
                    key={course.id}
                    className={styles.courseMaterials}
                    materials={course.materials}
                    onOpen={handleOpenMaterial}
                />
            ) : null}
            {/* たたんだコースは見出しとバーだけ。レッスンは残して隠す */}
            <div
                id={lessonsId}
                className={styles.courseLessons}
                data-testid={`lessons-library-course-lessons-${course.id}`}
                hidden={!expanded}
            >
                {status.lessons.map((lessonStatus) => (
                    <LessonSection
                        key={lessonStatus.lesson.id}
                        lessonStatus={lessonStatus}
                        colorMode={colorMode}
                        currentChallengeId={currentChallengeId}
                        expanded={isLessonExpanded(lessonStatus.lesson.id)}
                        focused={lessonStatus.lesson.id === focusLessonId}
                        nextChallengeId={nextChallengeId}
                        pulse={pulse}
                        recommendedChallengeIds={recommendedChallengeIds}
                        requiredChallengeIds={requiredChallengeIds}
                        scrollToFocus={!focused}
                        onCurrentMount={onCurrentMount}
                        onPulseEnd={onPulseEnd}
                        onSelectChallenge={onSelectChallenge}
                        onToggle={onToggleLesson}
                    />
                ))}
            </div>
        </section>
    );
};

CourseSection.propTypes = {
    // library-filter.js の filterCourseStatuses が返す 1 つ
    status: PropTypes.shape({
        course: PropTypes.shape({
            id: PropTypes.string.isRequired,
            name: PropTypes.object.isRequired,
            // 対象（courses.js の defineCourse）。コース名の横の「教科・学年」の印にする
            audience: PropTypes.shape({
                grades: PropTypes.arrayOf(PropTypes.number).isRequired,
                subject: PropTypes.string.isRequired,
            }),
            // 関連する教材（courses.js の defineCourse・#2795）。開いたコースの名前の下に 1 行で紹介する
            materials: PropTypes.arrayOf(PropTypes.object),
        }).isRequired,
        completedCount: PropTypes.number.isRequired,
        total: PropTypes.number.isRequired,
        allCompleted: PropTypes.bool.isRequired,
        lessons: PropTypes.array.isRequired,
    }).isRequired,
    colorMode: PropTypes.string.isRequired,
    currentChallengeId: PropTypes.string,
    // レッスンを見せているか（たたむと見出しとバーだけ）
    expanded: PropTypes.bool.isRequired,
    // URL で開いたコースか（コースの見出しへスクロールする・#4613）
    focused: PropTypes.bool,
    // レッスンの id → カードを見せているか
    isLessonExpanded: PropTypes.func.isRequired,
    focusLessonId: PropTypes.string,
    nextChallengeId: PropTypes.string,
    recommendedChallengeIds: PropTypes.arrayOf(PropTypes.string),
    requiredChallengeIds: PropTypes.arrayOf(PropTypes.string),
    // コース名の横の進み具合（バーと「n / 全部」）を出すか。課題のチャレンジだけのときは出さない
    showProgress: PropTypes.bool,
    // 関連する教材のリンクを押したとき（コース id と教材の id を渡す。GA の計測）
    onOpenMaterial: PropTypes.func,
    pulse: PropTypes.bool,
    onCurrentMount: PropTypes.func,
    onPulseEnd: PropTypes.func,
    onSelectChallenge: PropTypes.func.isRequired,
    onToggleCourse: PropTypes.func.isRequired,
    onToggleLesson: PropTypes.func.isRequired,
};

// ジャンルへのリンク 1 つ（色の点＋名前）
const CategoryNavLink = ({ category, color, current, onSelect }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onSelect(category), [category, onSelect]);
    return (
        <button
            type="button"
            className={classNames(styles.categoryNavLink, { [styles.categoryNavLinkCurrent]: current })}
            data-testid={`lessons-library-category-nav-${category}`}
            {...(current ? { 'aria-current': 'true' } : {})}
            {...genreColorProps(color)}
            onClick={handleClick}
        >
            <span className={styles.categoryNavDot} aria-hidden="true" />
            {intl.formatMessage(courseCategoryMessage(category))}
        </button>
    );
};

CategoryNavLink.propTypes = {
    category: PropTypes.string.isRequired,
    color: PropTypes.string,
    current: PropTypes.bool.isRequired,
    onSelect: PropTypes.func.isRequired,
};

/**
 * 上の段のジャンル（カテゴリ）へのリンク（#3286）。色の点＋名前。押すとそのジャンルまでスクロールする。
 * いま見ているジャンルは白い地＋ジャンルの色の輪（aria-current）。
 * @param {object} props - props。
 * @param {Array<string>} props.categories - リンクにするカテゴリ（`categoryNavItems`）。
 * @param {?string} props.current - いま見ているカテゴリ。
 * @param {string} props.colorMode - 色のモード。
 * @param {function(string): void} props.onSelect - リンクを押した（カテゴリを渡す）。
 * @returns {React.ReactElement} リンクの段。
 */
const CategoryNav = ({ categories, current, colorMode, onSelect }) => {
    const intl = useIntl();
    return (
        <nav
            className={styles.categoryNav}
            aria-label={intl.formatMessage(messages.categoryNav)}
            data-testid="lessons-library-category-nav"
        >
            {categories.map((category) => (
                <CategoryNavLink
                    key={category}
                    category={category}
                    color={genreColor(colorMode, category)}
                    current={category === current}
                    onSelect={onSelect}
                />
            ))}
        </nav>
    );
};

CategoryNav.propTypes = {
    categories: PropTypes.arrayOf(PropTypes.string).isRequired,
    current: PropTypes.string,
    colorMode: PropTypes.string.isRequired,
    onSelect: PropTypes.func.isRequired,
};

const NO_REVIEW_CHALLENGES = [];

// 「いまやっている」の強調の長さ（lessons-library.css の .card-pulse: 0.35 秒待って 1.2 秒を 2 回）・#3386
const PULSE_DURATION_MS = 2750;

const LessonsLibrary = ({
    announcements = ANNOUNCEMENTS,
    assignmentBand = null,
    assignmentChallengeIds = null,
    courses,
    progress,
    colorMode = DEFAULT_MODE,
    currentChallengeId = null,
    inClass = false,
    initialLanguage = LANGUAGES.BLOCKS,
    focusCourseId = null,
    focusLessonId = null,
    nextChallengeId = null,
    recommendedChallengeIds = [],
    requiredChallengeIds = [],
    reviewChallenges = NO_REVIEW_CHALLENGES,
    onOpenMaterial = null,
    onRequestClose,
    onSelectChallenge,
}) => {
    const intl = useIntl();
    const languages = useMemo(() => libraryLanguages(courses), [courses]);
    const [language, setLanguage] = useState(() =>
        languages.includes(initialLanguage) ? initialLanguage : languages[0] || initialLanguage,
    );
    const [query, setQuery] = useState('');
    const contentRef = useRef(null);
    // お知らせのメッセージの窓を開いているあいだだけ、その窓を閉じる関数が入る（#5183）。共有のモーダルは、重ねて
    // 開いていてもそれぞれがブラウザの「戻る」で閉じようとするので、窓があるときは窓だけを閉じ、レッスン表は残す
    const closeMessageRef = useRef(null);
    const handleRequestClose = useCallback(
        (...args) => {
            if (closeMessageRef.current) {
                closeMessageRef.current();
                return;
            }
            onRequestClose(...args);
        },
        [onRequestClose],
    );

    // カテゴリの見出しの順、ジャンルの中は学年の低い順に並べる（はじめに開くコースも、見出しで区切った表と同じ順に・
    // #2792・#3286）
    const languageCourses = useMemo(
        () => sortCoursesByCategory(courses.filter((course) => course.language === language)),
        [courses, language],
    );
    const nameOf = useCallback((challenge) => intl.formatMessage(challenge.name), [intl]);
    const statuses = useMemo(() => {
        const filtered = filterCourseStatuses(languageCourses, progress, query, nameOf);
        // 課題から開いたときは、課題のチャレンジだけを出す（課題の外は出さない・#1599）
        if (!assignmentChallengeIds) return filtered;
        return filtered
            .map((status) => restrictCourseStatus(status, assignmentChallengeIds))
            .filter((status) => status.lessons.length > 0);
    }, [languageCourses, progress, query, nameOf, assignmentChallengeIds]);

    // 「おさらい（課題の外）」は課題だけのときだけ。検索中は名前で絞る。課題の言語のタブのときだけ出す
    const reviewItems = useMemo(
        () =>
            assignmentChallengeIds
                ? reviewChallenges
                      .filter(
                          (found) =>
                              found.course.language === language && matchesQuery(nameOf(found.challenge), query),
                      )
                      .map(({ challenge }) => ({ challenge, completed: Boolean(progress.challenges[challenge.id]) }))
                : [],
        [assignmentChallengeIds, reviewChallenges, language, nameOf, query, progress],
    );

    // 開き方: 表を開いたときの決まり（initialFoldState）に、見出しを押して変えた分（toggled）を重ねる。
    // いまやっているチャレンジ（#3386）があれば、そのレッスン（とコース）を開く。「次のチャレンジ」などで見せる
    // レッスン（focusLessonId）があればそちらが先
    const current = useMemo(() => currentChallengeFocus(currentChallengeId, courses), [currentChallengeId, courses]);
    const foldLessonId = focusLessonId || (current ? current.lessonId : null);
    const searching = Boolean(normalizeQuery(query));
    const fold = useMemo(
        () =>
            initialFoldState(statuses, progress, {
                searching,
                assignmentOnly: Boolean(assignmentChallengeIds),
                focusLessonId: foldLessonId,
            }),
        [statuses, progress, searching, assignmentChallengeIds, foldLessonId],
    );
    const [toggled, setToggled] = useState({ searching, courses: {}, lessons: {} });
    // 検索を始めた・やめたときは押した分を捨てる（検索中は全部開く・やめたら決まりどおりに戻す）。
    // 描画中に state を合わせる React の形で、この描画では空の重ねを使う
    if (toggled.searching !== searching) setToggled({ searching, courses: {}, lessons: {} });
    const overrides = toggled.searching === searching ? toggled : { courses: {}, lessons: {} };
    const isCourseExpanded = useCallback(
        (courseId) => (courseId in overrides.courses ? overrides.courses[courseId] : Boolean(fold.courses[courseId])),
        [overrides, fold],
    );
    const isLessonExpanded = useCallback(
        (lessonId) => (lessonId in overrides.lessons ? overrides.lessons[lessonId] : Boolean(fold.lessons[lessonId])),
        [overrides, fold],
    );
    const setExpanded = useCallback(
        (kind, id, value) =>
            setToggled((prev) => {
                const base = prev.searching === searching ? prev : { searching, courses: {}, lessons: {} };
                return { ...base, searching, [kind]: { ...base[kind], [id]: value } };
            }),
        [searching],
    );
    const handleToggleCourse = useCallback(
        (courseId) => setExpanded('courses', courseId, !isCourseExpanded(courseId)),
        [setExpanded, isCourseExpanded],
    );
    const handleToggleLesson = useCallback(
        (lessonId) => setExpanded('lessons', lessonId, !isLessonExpanded(lessonId)),
        [setExpanded, isLessonExpanded],
    );

    const handleQueryChange = useCallback((event) => setQuery(event.target.value), []);
    const handleQueryClear = useCallback(() => setQuery(''), []);
    const handleLanguage = useCallback((tag) => setLanguage(tag), []);

    // カテゴリの見出しで区切る（チップで絞らない・#2792）。課題のチャレンジだけの表は課題のコースだけなので、
    // 見出しで区切らない
    const groups = useMemo(
        () => (assignmentChallengeIds ? [{ category: null, statuses }] : groupStatusesByCategory(statuses)),
        [assignmentChallengeIds, statuses],
    );
    // 上の段のジャンルへのリンク（#3286）。いま見ているジャンルは、表のスクロールに合わせて変える
    const navCategories = useMemo(() => categoryNavItems(groups), [groups]);
    const [viewedCategory, setViewedCategory] = useState(null);
    const currentGenre = navCategories.includes(viewedCategory) ? viewedCategory : navCategories[0] || null;
    // リンクで選んだジャンル。いちばん下に着いても、見えているあいだは印を残す（スクロールで別のジャンルになったら忘れる）
    const navTargetRef = useRef(null);
    const handleContentScroll = useCallback(() => {
        const content = contentRef.current;
        if (!content) return;
        const top = content.getBoundingClientRect().top;
        const sections = Array.from(content.querySelectorAll('[data-genre-section]')).map((el) => ({
            category: el.dataset.genreSection,
            top: el.getBoundingClientRect().top - top,
        }));
        const atBottom =
            content.scrollTop > 0 && content.scrollTop + content.clientHeight >= content.scrollHeight - 2;
        const found = currentCategory(sections, {
            atBottom,
            preferred: navTargetRef.current,
            viewportHeight: content.clientHeight,
        });
        if (found !== navTargetRef.current) navTargetRef.current = null;
        if (found) setViewedCategory(found);
    }, []);
    // ジャンルのリンク: そのジャンルの見出しまでスクロールする（印はすぐ付ける。スクロールで決め直す）
    const handleCategoryNav = useCallback((category) => {
        navTargetRef.current = category;
        setViewedCategory(category);
        const content = contentRef.current;
        if (!content) return;
        scrollToElement(content.querySelector(`[data-testid="lessons-library-category-${category}"]`));
    }, []);

    // 開き直したとき（#3386）: いまのカードを表の上から 1/3 に合わせる。「次のチャレンジ」などで見せるレッスンがあれば
    // そちら（コースの見出しが上の端に見える位置・scrollToFocusedLesson）が先。開いたときに 1 度だけ（開くたびにこのコンポーネントが作られる）
    // モーダル（react-modal）は中身をあとから描くので、カードの側（ChallengeCard の effect）から呼ぶ
    const [pulse, setPulse] = useState(true);
    const handlePulseEnd = useCallback(() => setPulse(false), []);
    // 強調は開いたときだけ。カードが開いたときに描かれていない（言語やレッスンを切りかえてからはじめて出る）・途中で
    // 描き直されたときに、あとから光らないよう、強調の長さ（0.35 秒待って 1.2 秒を 2 回）が過ぎたら終える
    useEffect(() => {
        const timer = setTimeout(handlePulseEnd, PULSE_DURATION_MS);
        return () => clearTimeout(timer);
    }, [handlePulseEnd]);
    // 開いたときにスクロールする先（URL でコースを開いたときはコースの見出し・#4613）
    const scrollTarget = useMemo(
        () => focusScrollTarget({ focusCourseId, focusLessonId }),
        [focusCourseId, focusLessonId],
    );
    const placedRef = useRef(false);
    const handleCurrentMount = useCallback(
        (card) => {
            // 開いたときだけ（言語・開閉を変えてカードが描き直されても動かさない）
            if (placedRef.current || focusLessonId) return;
            placedRef.current = true;
            const content = contentRef.current;
            if (!content || !card) return;
            const cardTop =
                card.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop;
            content.scrollTop = currentCardScrollTop({
                cardTop,
                viewportHeight: content.clientHeight,
                scrollHeight: content.scrollHeight,
            });
        },
        [focusLessonId],
    );

    return (
        <Modal
            fullScreen
            className={styles.modal}
            contentLabel={intl.formatMessage(messages.title)}
            id="lessonsLibrary"
            onRequestClose={handleRequestClose}
        >
            <div className={styles.body} data-testid="lessons-library">
                <div className={styles.filterBar}>
                    <div className={styles.search} data-testid="lessons-library-search">
                        <Filter
                            className={styles.filter}
                            filterQuery={query}
                            inputClassName={styles.filterInput}
                            placeholderText={intl.formatMessage(messages.search)}
                            onChange={handleQueryChange}
                            onClear={handleQueryClear}
                        />
                    </div>
                    <Divider className={styles.divider} />
                    {languages.map((lang) => (
                        <TagButton
                            key={lang}
                            tag={lang}
                            intlLabel={LANGUAGE_LABELS[lang]}
                            active={lang === language}
                            aria-pressed={lang === language}
                            className={styles.tagButton}
                            data-testid={`lessons-library-tab-${lang}`}
                            onClick={handleLanguage}
                        />
                    ))}
                </div>
                {showCategoryNav(navCategories) ? (
                    <div className={styles.categoryRow}>
                        <CategoryNav
                            categories={navCategories}
                            current={currentGenre}
                            colorMode={colorMode}
                            onSelect={handleCategoryNav}
                        />
                        {language === LANGUAGES.BLOCKS && hasStartedHighSchoolJohoCourse(progress) ? (
                            <HighSchoolJohoNotice onTint from="lessons" />
                        ) : null}
                    </div>
                ) : null}
                {assignmentBand}
                <div
                    className={styles.content}
                    data-testid="lessons-library-content"
                    ref={contentRef}
                    onScroll={handleContentScroll}
                >
                    {statuses.length === 0 && reviewItems.length === 0 && query.trim() ? (
                        <p className={styles.noMatch} data-testid="lessons-library-no-match">
                            {intl.formatMessage(messages.noMatch, { query: query.trim() })}
                        </p>
                    ) : (
                        // カテゴリの無いコースは見出し無しで最後に
                        groups.map((group) => {
                            const courseSections = group.statuses.map((status) => (
                                <CourseSection
                                    key={status.course.id}
                                    status={status}
                                    colorMode={colorMode}
                                    currentChallengeId={currentChallengeId}
                                    expanded={isCourseExpanded(status.course.id)}
                                    focused={
                                        scrollTarget !== null &&
                                        scrollTarget.kind === 'course' &&
                                        scrollTarget.id === status.course.id
                                    }
                                    isLessonExpanded={isLessonExpanded}
                                    focusLessonId={focusLessonId}
                                    nextChallengeId={nextChallengeId}
                                    pulse={pulse}
                                    onCurrentMount={handleCurrentMount}
                                    onPulseEnd={handlePulseEnd}
                                    recommendedChallengeIds={recommendedChallengeIds}
                                    requiredChallengeIds={requiredChallengeIds}
                                    showProgress={!assignmentChallengeIds}
                                    onOpenMaterial={onOpenMaterial}
                                    onSelectChallenge={onSelectChallenge}
                                    onToggleCourse={handleToggleCourse}
                                    onToggleLesson={handleToggleLesson}
                                />
                            ));
                            if (!group.category) return <React.Fragment key="none">{courseSections}</React.Fragment>;
                            const headingId = `lessons-library-category-heading-${group.category}`;
                            return (
                                <section
                                    key={group.category}
                                    className={classNames(styles.category, {
                                        [styles.categoryGenre]: Boolean(genreColor(colorMode, group.category)),
                                    })}
                                    data-testid={`lessons-library-category-${group.category}`}
                                    data-genre-section={group.category}
                                    aria-labelledby={headingId}
                                    {...genreColorProps(genreColor(colorMode, group.category))}
                                >
                                    {/* コースの見出し（h2）より小さく目立たない区切り。見出しの段は増やさない */}
                                    <div id={headingId} className={styles.categoryHeading} data-testid={headingId}>
                                        <span className={styles.categorySwatch} aria-hidden="true" />
                                        {intl.formatMessage(courseCategoryMessage(group.category))}
                                    </div>
                                    {courseSections}
                                </section>
                            );
                        })
                    )}
                    {reviewItems.length > 0 ? (
                        <ReviewSection
                            challenges={reviewItems}
                            colorMode={colorMode}
                            recommendedChallengeIds={recommendedChallengeIds}
                            onSelectChallenge={onSelectChallenge}
                        />
                    ) : null}
                    {/* お知らせ（#3386）。課題のチャレンジだけの表では、課題に集中できるよう出さない */}
                    {assignmentChallengeIds ? null : (
                        <LessonsLibraryAnnouncements
                            announcements={announcements}
                            closeMessageRef={closeMessageRef}
                            inClass={inClass}
                        />
                    )}
                    {/* 表の高さの半分の余白（#3386）。いちばん下のチャレンジも上から 1/3 あたりまで上げられるように */}
                    <div
                        className={styles.bottomSpace}
                        data-testid="lessons-library-bottom-space"
                        aria-hidden="true"
                    />
                </div>
            </div>
        </Modal>
    );
};

LessonsLibrary.propTypes = {
    // いちばん下のお知らせ（lib/lessons/announcements.js の ANNOUNCEMENTS・テストで差しかえる）
    announcements: PropTypes.arrayOf(PropTypes.object),
    // 生徒としてクラスに参加中か（お知らせの出す相手を絞る・#5150）
    inClass: PropTypes.bool,
    // クラスの課題の帯（components/lesson-assignment-band）。検索の帯の下に出す。課題に参加していなければ null
    assignmentBand: PropTypes.node,
    // 課題のチャレンジだけを出すときの id（「はじめる」で開いたとき）。null ならコース全体
    assignmentChallengeIds: PropTypes.arrayOf(PropTypes.string),
    // courses.js の defineCourse が返す形
    courses: PropTypes.arrayOf(PropTypes.object).isRequired,
    // lesson-progress.js の記録
    progress: PropTypes.shape({ challenges: PropTypes.object.isRequired }).isRequired,
    // 色のモード（lib/settings/color-mode）。カードの帯をブロックと同じ色にする
    colorMode: PropTypes.string,
    // いまやっているチャレンジ（レッスンの中で開いているもの・#3386）。カードに「いまやっている」を付ける。無ければ null
    currentChallengeId: PropTypes.string,
    initialLanguage: PropTypes.oneOf(Object.values(LANGUAGES)),
    // 開いたときに見せるレッスン（そこへスクロールして囲む）と、次として目立たせるチャレンジ。
    // 「できた！」の「次のチャレンジ」で開いたとき（lesson-progress.js の lessonsLibraryFocus）
    // URL（?lesson=<コース>）で開いたコース。そのコースの見出しへスクロールする（#4613）
    focusCourseId: PropTypes.string,
    focusLessonId: PropTypes.string,
    nextChallengeId: PropTypes.string,
    // 課題で先生が必須にしたチャレンジ（★）
    recommendedChallengeIds: PropTypes.arrayOf(PropTypes.string),
    requiredChallengeIds: PropTypes.arrayOf(PropTypes.string),
    // 課題だけのときに、課題のチャレンジのあとに出す「おさらい（課題の外）」のチャレンジ（readiness.js の
    // assignmentReviewChallenges の結果）。課題だけでないときは出さない
    reviewChallenges: PropTypes.arrayOf(
        PropTypes.shape({ course: PropTypes.object.isRequired, challenge: PropTypes.object.isRequired }),
    ),
    // 関連する教材のリンクを押したとき（コース id と教材の id。GA の計測・#2795）
    onOpenMaterial: PropTypes.func,
    onRequestClose: PropTypes.func.isRequired,
    onSelectChallenge: PropTypes.func.isRequired,
};

export default LessonsLibrary;
