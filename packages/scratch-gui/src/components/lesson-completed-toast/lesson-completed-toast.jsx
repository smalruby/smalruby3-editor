import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import intlShape from '../../lib/intlShape.js';
import { COMPLETED_ACTIONS } from '../../lib/lessons/lesson-progress.js';
import { messages as bandMessages } from '../lesson-assignment-band/lesson-assignment-band.jsx';
import LessonMaterials from '../lesson-materials/lesson-materials.jsx';
import LessonCompletedQuiz from './lesson-completed-quiz.jsx';
import styles from './lesson-completed-toast.css';

const messages = defineMessages({
    title: {
        id: 'gui.lessons.completed.title',
        defaultMessage: 'You did it!',
        description: 'Title of the toast shown when a lesson challenge is completed (the lesson is not done yet)',
    },
    remaining: {
        id: 'gui.lessons.completed.remaining',
        defaultMessage: '{count} more in this lesson',
        description: 'Shown on the completed toast under the dots: how many challenges of the lesson are left',
    },
    lessonTitle: {
        id: 'gui.lessons.completed.lessonTitle',
        defaultMessage: 'Lesson {number} complete!',
        description: 'Title of the completed toast when every challenge of the lesson is done',
    },
    lessonDetail: {
        id: 'gui.lessons.completed.lessonDetail',
        defaultMessage:
            '{count, plural, one {You finished the challenge of "{name}".} other {You finished all # challenges of "{name}".}}',
        description:
            'Second line of the completed toast when every challenge of the lesson is done and the course has ' +
            'another lesson to do. {name} is the lesson name, {count} the number of its challenges',
    },
    lessonTitleSome: {
        id: 'gui.lessons.completed.lessonTitleSome',
        defaultMessage: 'Lesson {number} cleared!',
        description:
            'Title of the completed toast when a lesson needs only some of its challenges (the themes to choose ' +
            'from) and that many are done, but not all',
    },
    lessonDetailSome: {
        id: 'gui.lessons.completed.lessonDetailSome',
        defaultMessage: 'You finished {count} of the challenges of "{name}". That is enough for this lesson.',
        description:
            'Second line of the completed toast when a lesson needs only some of its challenges (the themes to ' +
            'choose from) and that many are done. {name} is the lesson name, {count} the number done',
    },
    lessonTitleAdvanced: {
        id: 'gui.lessons.completed.lessonTitleAdvanced',
        defaultMessage: 'Lesson {number}: advanced ones done too!',
        description:
            'Title of the completed toast when the required challenges of the lesson and its advanced (optional) ' +
            'challenges are all done',
    },
    advancedInvite: {
        id: 'gui.lessons.completed.advancedInvite',
        defaultMessage:
            '☆ You can also try {count, plural, one {# advanced challenge} other {the # advanced challenges}}.',
        description:
            'Line on the completed toast when the required challenges of the lesson are done and some advanced ' +
            '(optional, marked ☆) challenges are left. {count} is the number of advanced challenges not done',
    },
    advancedDone: {
        id: 'gui.lessons.completed.advancedDone',
        defaultMessage:
            '☆ You did the {count, plural, one {advanced challenge} other {# advanced challenges}} too. Amazing!',
        description:
            'Line on the completed toast when the advanced (optional, marked ☆) challenges of the lesson are done ' +
            'too. {count} is the number of advanced challenges',
    },
    courseDetail: {
        id: 'gui.lessons.completed.courseDetail',
        defaultMessage: 'That was every lesson in "{course}".',
        description:
            'Second line of the completed toast when every challenge of the lesson is done and no lesson of ' +
            'the course is left. {course} is the course name',
    },
    highSchool: {
        id: 'gui.lessons.completed.highSchool',
        defaultMessage:
            'You can learn more of this in "Informatics" at high school. Tell your brothers, sisters and older friends too.',
        description:
            'Line of the completed toast when every lesson of a course for junior high school students is done. ' +
            '"Informatics" is the high school subject',
    },
    highSchoolOpen: {
        id: 'gui.lessons.completed.highSchoolOpen',
        defaultMessage: 'Take a look',
        description: 'Link after the line about high school; opens the lessons library at the high school course',
    },
    next: {
        id: 'gui.lessons.completed.next',
        defaultMessage: 'Next challenge',
        description: 'Button on the completed toast that opens the lessons library at the current lesson',
    },
    nextLesson: {
        id: 'gui.lessons.completed.nextLesson',
        defaultMessage: 'Next lesson',
        description:
            'Button on the completed toast when every challenge of the lesson is done and the course has a next ' +
            'lesson; opens the lessons library at the next lesson',
    },
    library: {
        id: 'gui.lessons.completed.library',
        defaultMessage: 'Go to the lessons',
        description:
            'Button on the completed toast when every challenge of the lesson is done and there is no next ' +
            'lesson; opens the lessons library',
    },
    assignmentTitle: {
        id: 'gui.lessons.completed.assignmentTitle',
        defaultMessage: 'Assignment cleared!',
        description:
            'Title of the completed toast when this challenge met the completion condition of the class assignment ' +
            '(shown once, instead of "Lesson n complete!")',
    },
    assignmentDetail: {
        id: 'gui.lessons.completed.assignmentDetail',
        defaultMessage: 'You met the goal of "{name}".',
        description:
            'Second line of the completed toast when the class assignment is cleared (no work to submit). ' +
            '{name} is the assignment name',
    },
    assignmentDetailNoName: {
        id: 'gui.lessons.completed.assignmentDetailNoName',
        defaultMessage: 'You met the goal of the assignment.',
        description: 'Second line of the completed toast when the class assignment (without a name) is cleared',
    },
    skipDetail: {
        id: 'gui.lessons.completed.skipDetail',
        defaultMessage:
            'All correct without a single mistake! If you already know the screen, you can go on to lesson {number}.',
        description:
            'Line of the completed toast of the "where is it?" quiz of lesson 0 when every question was answered ' +
            'right on the first click: the student may skip the rest of the lesson. {number} is the next lesson',
    },
    skipLesson: {
        id: 'gui.lessons.completed.skipLesson',
        defaultMessage: 'Go to lesson {number}',
        description:
            'Button on the completed toast of a perfect "where is it?" quiz: skips the rest of lesson 0 and starts ' +
            'the next lesson. {number} is the next lesson',
    },
    continueLesson: {
        id: 'gui.lessons.completed.continueLesson',
        defaultMessage: 'Keep going with lesson {number}',
        description:
            'Main button on the completed toast of a perfect "where is it?" quiz (instead of "Next challenge"): ' +
            'goes on with the current lesson. {number} is the current lesson',
    },
    readinessOk: {
        id: 'gui.lessons.readiness.ok',
        defaultMessage: 'Ready to go!',
        description: 'Result of the readiness check when every question was answered right on the first try',
    },
    readinessOkDetail: {
        id: 'gui.lessons.readiness.okDetail',
        defaultMessage: 'All {count} right on the first try. You know the basics of this course.',
        description: 'Line under "Ready to go!" of the readiness check. {count} is the number of questions',
    },
    readinessDoneTitle: {
        id: 'gui.lessons.readiness.doneTitle',
        defaultMessage: 'Readiness check done',
        description:
            'Title of the completed toast of the readiness check when some questions were missed (instead of ' +
            '"Lesson n complete!": the score and the recommended challenges are the main part)',
    },
    readinessScore: {
        id: 'gui.lessons.readiness.score',
        defaultMessage: '{correct} of {count} right',
        description: 'Score of the readiness check: questions answered right on the first try / all questions',
    },
    readinessRecommended: {
        id: 'gui.lessons.readiness.recommended',
        defaultMessage: 'Recommended',
        description:
            'Heading of the challenges recommended by the readiness check (the questions the student missed)',
    },
    readinessRecommendedDetail: {
        id: 'gui.lessons.readiness.recommendedDetail',
        defaultMessage: 'You can practice what you missed in these challenges. It is up to you to do them.',
        description: 'Line under the "Recommended" heading of the readiness check result',
    },
    close: {
        id: 'gui.lessons.completed.close',
        defaultMessage: 'Keep looking',
        description: 'Second button on the completed toast; just closes it',
    },
});

// ボタンの文言（COMPLETED_ACTIONS ごと）
const BUTTON_MESSAGES = {
    [COMPLETED_ACTIONS.NEXT]: messages.next,
    [COMPLETED_ACTIONS.OTHER_LESSONS]: messages.nextLesson,
    [COMPLETED_ACTIONS.LIBRARY]: messages.library,
};

/**
 * 「できた！」の表示（#1589）。場面は 3 つ（`action` で決まる）。クラスの課題の条件をはじめて満たしたときは、
 * それより優先して「課題クリア！」（#1599。作品も提出する課題では案内と「課題を提出する」）:
 *   - next: チャレンジができた（レッスンの途中）。「できた！」＋レッスンの中のできた数の丸＋「あと n こ」（青）
 *   - otherLessons: レッスンのチャレンジが全部できた。「レッスン n ぜんぶできた！」＋レッスン名の行（オレンジ・🏆）
 *   - library: 全部できて、後ろに残っているレッスンが無い。2 行目はコース名の行（コースが全部できたとき。
 *     前のレッスンを飛ばしているときはレッスン名の行）（オレンジ・🏆）
 * 発展のチャレンジ（`advanced`・#2793）はレッスンの ✓ に数えない（「あと n こ」も必須だけ）。必須が全部できたら
 * レッスンの場面にし、発展が残っていれば「☆ 発展の n こにも挑戦できます」、発展もできたらタイトルを「発展まで
 * ぜんぶできた！」にして「☆ 発展の n こもできました。すごい！」を出す（課題クリアのときは出さない）。
 * チャレンジの名前は出さない（課題バーに出ている）。「もう少し見る」は閉じるだけ。
 * レッスンを飛ばせるとき（`skipLesson`。「どこでしょう？」を 1 回もまちがえずに全部答えた・lesson-progress.js の
 * lessonSkipOffer）は、「できた！」の場面だけ、そのことを書いた行と「レッスン n へ進む」を足し、主ボタンを
 * 「続けてレッスン n をやる」にする（主ボタンの動きは「次のチャレンジへ」と同じ）。
 * @param {object} props - props。
 * @param {string} props.action - 場面（lesson-progress.js の COMPLETED_ACTIONS）。
 * @param {Array<object>} props.assignmentChallenges - 課題クリアのときの、課題のチャレンジ（丸）。
 * @param {boolean} props.assignmentCleared - この「できた」ではじめて課題クリアになったか（「課題クリア！」）。
 * @param {?string} props.assignmentName - 課題の名前。
 * @param {?Function} props.onSubmitAssignment - 作品も提出する課題の「課題を提出する」。
 * @param {string} props.challengeId - できたチャレンジ id（`data-challenge-id`。テストが見る）。
 * @param {Array<{id: string, completed: boolean, advanced: boolean}>} props.challenges - レッスンのチャレンジ
 *   （並び順。`advanced` は発展）。
 * @param {boolean} props.courseCompleted - コースのチャレンジが全部できたか（library の 2 行目を決める）。
 * @param {object} props.courseName - コース名（message descriptor）。
 * @param {number} props.lessonNumber - コースの中のレッスンの番号。
 * @param {object} props.lessonName - レッスン名（message descriptor）。
 * @param {Function} props.onClose - 「もう少し見る」（閉じる）。
 * @param {Function} props.onNextChallenge - 「次のチャレンジへ」など（レッスン表を開く）。
 * @param {boolean} props.hidden - いっとき隠すか（描いたまま見えなくする。クイズで選んだものを残す・#1639）。
 * @param {?object} props.quiz - できたチャレンジのふりかえりのクイズ（#1639。無ければ出さない）。
 * @param {?{lessonNumber: number}} props.skipLesson - 飛ばして進めるレッスン（無ければ出さない）。
 * @param {?Function} props.onSkipLesson - 「レッスン n へ進む」。
 * @param {?object} props.readiness - じゅんびチェックの結果（#2299。じゅんびチェックの「できた！」だけ）。全部 1 回で
 *   正解なら「じゅんび OK！」、ほかは正解の数と「おすすめ」のチャレンジ（押すとそのチャレンジを開く）。
 * @param {?Function} props.onOpenRecommended - 「おすすめ」のチャレンジを開く（チャレンジ id を渡す）。
 * @param {?{left: number, maxWidth: number}} props.placement - 置く場所（練習用の基板のパネル・サイドレールを避けるとき）。
 *   無ければ CSS の既定の場所（画面の上の真ん中）。
 * @param {Array<object>} props.materials - コースの関連する教材（#2795）。レッスンの必須が全部できたとき（課題クリアも）
 *   だけ 1 行のカルーセルで出す。
 * @param {?Function} props.onOpenMaterial - 関連する教材のリンクを押したとき（教材の id を渡す。GA の計測）。
 * @param {?Function} props.onOpenHighSchool - 高校の「情報」の行の「見てみる」。渡したときだけ行を出す
 *   （出すかは lib/lessons/high-school-invite.js が決める）。
 * @param {object} props.intl - react-intl。
 * @returns {React.ReactElement} toast。
 */
const LessonCompletedToast = ({
    action = COMPLETED_ACTIONS.NEXT,
    assignmentChallenges = [],
    assignmentCleared = false,
    assignmentName = null,
    onSubmitAssignment = null,
    challengeId,
    challenges = [],
    courseCompleted = false,
    courseName,
    hidden = false,
    lessonName,
    lessonNumber,
    onClose,
    onNextChallenge,
    quiz = null,
    skipLesson = null,
    onSkipLesson = null,
    readiness = null,
    onOpenRecommended = null,
    placement = null,
    materials = [],
    onOpenMaterial = null,
    onOpenHighSchool = null,
    intl,
}) => {
    const handleOpenRecommended = useCallback(
        (event) => {
            if (onOpenRecommended) onOpenRecommended(event.currentTarget.dataset.challengeId);
        },
        [onOpenRecommended],
    );
    // 課題クリア（#1599）: 段 1 の「レッスン n ぜんぶできた！」より優先。同じお祝いの形で、丸は課題のチャレンジ
    const lessonDone = assignmentCleared || action !== COMPLETED_ACTIONS.NEXT;
    // じゅんびチェックでまちがえた問いがある（#4006）: 「ぜんぶできた！」と 🏆・お祝いの色を出さず、
    // 「じゅんびチェック おわり」＋正解の数とおすすめを主にする（生徒がおすすめを読まずに先へ進まないように）。
    // 課題クリアは先生の決めた課題の話なので、そちらを優先する
    const readinessMissed = Boolean(readiness && !readiness.allCorrect && !assignmentCleared);
    const celebrate = lessonDone && !readinessMissed;
    const dots = assignmentCleared ? assignmentChallenges : challenges;
    const total = dots.length;
    // 「あと n こ」と「全部できた」は必須だけで数える（印の無いレッスンは全部が必須）
    const required = challenges.filter((c) => !c.advanced);
    const remaining = required.filter((c) => !c.completed).length;
    const advanced = challenges.filter((c) => c.advanced);
    const advancedRemaining = advanced.filter((c) => !c.completed).length;
    // 発展の行は、レッスンの場面（必須が全部できた）でだけ出す。課題クリアは先生の決めた課題の話なので出さない
    const showAdvanced = lessonDone && !assignmentCleared && advanced.length > 0;
    const advancedAllDone = showAdvanced && advancedRemaining === 0;
    // タイトルの「発展まで ぜんぶできた！」は必須も全部できたときだけ（テーマを選ぶレッスンで必須が残っていれば
    // 「クリア！」のまま。発展の行は「もできました」）
    const titleAdvanced = advancedAllDone && remaining === 0;
    // 「できた！」の場面（レッスンの途中・課題クリアでない）でだけ、レッスンを飛ばす道を出す
    const skip = !lessonDone && skipLesson && onSkipLesson && onNextChallenge ? skipLesson : null;
    let detail = null;
    // 「これで全部です」はコースのチャレンジが全部できたときだけ。library は「後ろに残っているレッスンが無い」
    // だけなので、前のレッスンを飛ばした生徒には出さず、レッスン名の行にする
    if (assignmentCleared) {
        if (onSubmitAssignment) detail = intl.formatMessage(bandMessages.submitGuide);
        else if (assignmentName) detail = intl.formatMessage(messages.assignmentDetail, { name: assignmentName });
        else detail = intl.formatMessage(messages.assignmentDetailNoName);
    } else if (action === COMPLETED_ACTIONS.LIBRARY && courseCompleted && courseName) {
        detail = intl.formatMessage(messages.courseDetail, { course: intl.formatMessage(courseName) });
    } else if (lessonDone && lessonName && (remaining > 0 || advancedRemaining > 0)) {
        // テーマを選ぶレッスン（checkCount が必須の数より少ない）と、発展が残っているレッスン: できた数だけ書く
        // （「全部」と言わない）
        detail = intl.formatMessage(messages.lessonDetailSome, {
            name: intl.formatMessage(lessonName),
            count: required.length - remaining,
        });
    } else if (lessonDone && lessonName) {
        detail = intl.formatMessage(messages.lessonDetail, {
            name: intl.formatMessage(lessonName),
            count: required.length,
        });
    }
    let titleMessage = messages.title;
    if (titleAdvanced) titleMessage = messages.lessonTitleAdvanced;
    // テーマを選ぶレッスン・発展が残っているレッスンは「ぜんぶ」と言わない
    else if (lessonDone)
        titleMessage = remaining > 0 || advancedRemaining > 0 ? messages.lessonTitleSome : messages.lessonTitle;
    // クイズ・じゅんびチェックの帯は幅を決め、中をスクロールし、ボタンの行を帯の下に固定する（CSS の .with-quiz）
    const withQuiz = Boolean(quiz || readiness);
    const withHighSchool = Boolean(celebrate && onOpenHighSchool);
    return (
        <div
            className={classNames(styles.toast, {
                [styles.lessonDone]: celebrate,
                [styles.withQuiz]: withQuiz,
                [styles.withHighSchool]: withHighSchool,
            })}
            role="status"
            hidden={hidden}
            style={placement ? { left: `${placement.left}px`, maxWidth: `${placement.maxWidth}px` } : null}
            data-testid="lesson-completed-toast"
            data-action={action}
            data-assignment-cleared={assignmentCleared ? 'true' : 'false'}
            data-challenge-id={challengeId}
            data-has-quiz={quiz ? 'true' : 'false'}
            data-lesson-done={celebrate ? 'true' : 'false'}
            data-readiness-missed={readinessMissed ? 'true' : 'false'}
        >
            <span className={styles.icon} aria-hidden="true">
                {readinessMissed ? '📝' : celebrate ? '🏆' : '🎉'}
            </span>
            <div className={styles.body}>
                <div className={styles.title} data-testid="lesson-completed-toast-title">
                    {assignmentCleared
                        ? intl.formatMessage(messages.assignmentTitle)
                        : readinessMissed
                          ? intl.formatMessage(messages.readinessDoneTitle)
                          : intl.formatMessage(titleMessage, { number: lessonNumber })}
                </div>
                {/* まちがえたときは説明の行を出さないので、丸だけが「できた」の印に見えないよう丸も出さない（#4280）。
                    中の無い行で題の下に余白だけが残らないよう、行ごと出さない */}
                {!readinessMissed && (
                    <div className={styles.progress}>
                        {total > 0 && (
                            <span
                                className={styles.dots}
                                data-testid="lesson-completed-toast-dots"
                                aria-hidden="true"
                            >
                                {dots.map((c) => (
                                    <span
                                        key={c.id}
                                        className={classNames(styles.dot, {
                                            [styles.dotRequired]: c.required,
                                            [styles.dotAdvanced]: c.advanced && !c.required,
                                            [styles.dotCompleted]: c.completed,
                                            [styles.dotCurrent]: c.id === challengeId,
                                        })}
                                        data-testid="lesson-completed-toast-dot"
                                        data-completed={c.completed ? 'true' : 'false'}
                                        data-current={c.id === challengeId ? 'true' : 'false'}
                                        data-advanced={c.advanced ? 'true' : 'false'}
                                    >
                                        {c.required ? '★' : null}
                                    </span>
                                ))}
                            </span>
                        )}
                        {lessonDone
                            ? detail && (
                                  <span className={styles.detail} data-testid="lesson-completed-toast-detail">
                                      {detail}
                                  </span>
                              )
                            : total > 0 && (
                                  <span className={styles.detail} data-testid="lesson-completed-toast-remaining">
                                      {intl.formatMessage(messages.remaining, { count: remaining })}
                                  </span>
                              )}
                    </div>
                )}
                {withHighSchool && (
                    <div className={styles.highSchool} data-testid="lesson-completed-toast-high-school">
                        {intl.formatMessage(messages.highSchool)}{' '}
                        <button
                            type="button"
                            className={styles.highSchoolOpen}
                            onClick={onOpenHighSchool}
                            data-testid="lesson-completed-toast-high-school-open"
                        >
                            {intl.formatMessage(messages.highSchoolOpen)}
                        </button>
                    </div>
                )}
                {showAdvanced && (
                    <div
                        className={styles.advancedLine}
                        data-testid="lesson-completed-toast-advanced"
                        data-all-done={advancedAllDone ? 'true' : 'false'}
                    >
                        {advancedAllDone
                            ? intl.formatMessage(messages.advancedDone, { count: advanced.length })
                            : intl.formatMessage(messages.advancedInvite, { count: advancedRemaining })}
                    </div>
                )}
                {/* ふりかえりのクイズ（#1639）: どの場面（できた！／レッスン n ぜんぶできた！／課題クリア！）でも出す。
                    答えなくてもボタンで先へ進める。チャレンジが変わったら選んだものを消す（key） */}
                {quiz && <LessonCompletedQuiz key={challengeId} quiz={quiz} />}
                {readiness && (
                    <div
                        className={styles.readiness}
                        data-testid="lesson-readiness-result"
                        data-all-correct={readiness.allCorrect ? 'true' : 'false'}
                    >
                        {readiness.allCorrect ? (
                            <>
                                <div className={styles.readinessTitle} data-testid="lesson-readiness-result-ok">
                                    {intl.formatMessage(messages.readinessOk)}
                                </div>
                                <div className={styles.readinessDetail}>
                                    {intl.formatMessage(messages.readinessOkDetail, { count: readiness.total })}
                                </div>
                            </>
                        ) : (
                            <>
                                <div className={styles.readinessDetail} data-testid="lesson-readiness-result-score">
                                    {intl.formatMessage(messages.readinessScore, {
                                        correct: readiness.correctCount,
                                        count: readiness.total,
                                    })}
                                </div>
                                {readiness.recommended.length > 0 && (
                                    <>
                                        <div className={styles.readinessTitle}>
                                            {intl.formatMessage(messages.readinessRecommended)}
                                        </div>
                                        <div className={styles.readinessDetail}>
                                            {intl.formatMessage(messages.readinessRecommendedDetail)}
                                        </div>
                                        <ul className={styles.recommendedList}>
                                            {readiness.recommended.map((r) => (
                                                <li key={r.id}>
                                                    <button
                                                        type="button"
                                                        className={styles.recommended}
                                                        onClick={handleOpenRecommended}
                                                        disabled={!onOpenRecommended}
                                                        data-testid="lesson-readiness-recommended"
                                                        data-challenge-id={r.id}
                                                    >
                                                        <span className={styles.recommendedName}>
                                                            {intl.formatMessage(r.name)}
                                                        </span>
                                                        <span className={styles.recommendedWhere}>
                                                            {`${intl.formatMessage(r.courseName)} ${r.lessonNumber}-${r.number}`}
                                                        </span>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    </>
                                )}
                            </>
                        )}
                    </div>
                )}
                {/* 関連する教材（#2795）: レッスンの必須が全部できたとき（課題クリアも）だけ。チャレンジの途中には出さない */}
                {lessonDone && materials.length > 0 && (
                    <LessonMaterials
                        className={styles.materials}
                        materials={materials}
                        onOpen={onOpenMaterial}
                        compact
                    />
                )}
                {skip && (
                    <div className={styles.skipDetail} data-testid="lesson-completed-toast-skip-detail">
                        {intl.formatMessage(messages.skipDetail, { number: skip.lessonNumber })}
                    </div>
                )}
                {/* クイズ・じゅんびチェックの帯は中がスクロールする。ボタンの行は帯の下に固定し、まちがいが多くて帯が
                    伸びても「次のレッスンへ」「もう少し見る」が初めから見えるようにする（#4278・CSS の .with-quiz .actions） */}
                <div
                    className={styles.actions}
                    data-testid="lesson-completed-toast-actions"
                    data-pinned={withQuiz ? 'true' : 'false'}
                >
                    {assignmentCleared && onSubmitAssignment ? (
                        <button
                            type="button"
                            className={styles.next}
                            onClick={onSubmitAssignment}
                            data-testid="lesson-completed-toast-submit"
                        >
                            {intl.formatMessage(bandMessages.submit)}
                        </button>
                    ) : onNextChallenge ? (
                        <button
                            type="button"
                            className={styles.next}
                            onClick={onNextChallenge}
                            data-testid="lesson-completed-toast-next"
                            data-action={action}
                        >
                            {skip
                                ? intl.formatMessage(messages.continueLesson, { number: lessonNumber })
                                : intl.formatMessage(BUTTON_MESSAGES[action])}
                        </button>
                    ) : null}
                    {skip && (
                        <button
                            type="button"
                            className={styles.close}
                            onClick={onSkipLesson}
                            data-testid="lesson-completed-toast-skip"
                            data-lesson-number={skip.lessonNumber}
                        >
                            {intl.formatMessage(messages.skipLesson, { number: skip.lessonNumber })}
                        </button>
                    )}
                    <button
                        type="button"
                        className={styles.close}
                        onClick={onClose}
                        data-testid="lesson-completed-toast-close"
                    >
                        {intl.formatMessage(messages.close)}
                    </button>
                </div>
            </div>
        </div>
    );
};

LessonCompletedToast.propTypes = {
    // 場面。next =「できた！」、otherLessons / library はレッスンのチャレンジが全部できたとき。
    // 決め方は lesson-progress.js の completedAction
    action: PropTypes.oneOf(Object.values(COMPLETED_ACTIONS)),
    // 課題クリアのとき（#1599）の、課題のチャレンジ（丸。★ は必須）
    assignmentChallenges: PropTypes.arrayOf(
        PropTypes.shape({
            id: PropTypes.string.isRequired,
            completed: PropTypes.bool.isRequired,
            required: PropTypes.bool,
        }),
    ),
    // この「できた」ではじめてクラスの課題の条件を満たしたか（「課題クリア！」を出す）
    assignmentCleared: PropTypes.bool,
    assignmentName: PropTypes.string,
    // 作品も提出する課題の「課題を提出する」。課題クリアのときだけ主ボタンにする
    onSubmitAssignment: PropTypes.func,
    challengeId: PropTypes.string,
    // レッスンのチャレンジ（丸の数と塗り。いまできた `challengeId` は強調。`advanced` は発展で、点線の丸・
    // 「あと n こ」と「全部できた」に数えない）
    challenges: PropTypes.arrayOf(
        PropTypes.shape({
            id: PropTypes.string.isRequired,
            completed: PropTypes.bool.isRequired,
            advanced: PropTypes.bool,
        }),
    ),
    // コースのチャレンジが全部できたか。library のとき、true なら「これで全部です」、false ならレッスン名の行
    courseCompleted: PropTypes.bool,
    courseName: PropTypes.object,
    // いっとき隠す（課題バーの全文を開いているあいだ）。閉じたのとちがい、クイズで選んだものは残る
    hidden: PropTypes.bool,
    intl: intlShape.isRequired,
    lessonName: PropTypes.object,
    lessonNumber: PropTypes.number,
    onClose: PropTypes.func.isRequired,
    // 「次のチャレンジへ」など。レッスン表を開く。無ければボタンを出さない
    onNextChallenge: PropTypes.func,
    // 「レッスン n へ進む」（レッスンを飛ばす）。skipLesson と onNextChallenge もあるときだけ出す
    onSkipLesson: PropTypes.func,
    // 飛ばして進めるレッスン（lesson-progress.js の lessonSkipOffer）。無ければ出さない
    skipLesson: PropTypes.shape({ lessonNumber: PropTypes.number.isRequired }),
    // 「おすすめ」のチャレンジを開く（チャレンジ id）。readiness があるときだけ
    onOpenRecommended: PropTypes.func,
    // 置く場所（練習用の基板のパネル・サイドレールを避けるとき）。無ければ画面の上の真ん中
    placement: PropTypes.shape({
        left: PropTypes.number.isRequired,
        maxWidth: PropTypes.number.isRequired,
    }),
    // じゅんびチェックの結果（containers/lesson-goal-watcher.jsx が lib/lessons/readiness.js から作る）
    readiness: PropTypes.shape({
        allCorrect: PropTypes.bool.isRequired,
        correctCount: PropTypes.number.isRequired,
        total: PropTypes.number.isRequired,
        recommended: PropTypes.arrayOf(
            PropTypes.shape({
                id: PropTypes.string.isRequired,
                name: PropTypes.object.isRequired,
                courseName: PropTypes.object.isRequired,
                lessonNumber: PropTypes.number.isRequired,
                number: PropTypes.number.isRequired,
            }),
        ).isRequired,
    }),
    // 関連する教材（courses.js の defineCourse の materials・#2795）
    materials: PropTypes.arrayOf(PropTypes.object),
    onOpenMaterial: PropTypes.func,
    // 高校の「情報」の行の「見てみる」。渡したときだけ行を出す
    onOpenHighSchool: PropTypes.func,
    // ふりかえりのクイズ（courses.js の challengeQuiz の形）。無ければ出さない
    quiz: PropTypes.shape({
        question: PropTypes.object.isRequired,
        choices: PropTypes.arrayOf(PropTypes.object).isRequired,
        answer: PropTypes.number.isRequired,
        explanation: PropTypes.object.isRequired,
    }),
};

export { messages };
export default injectIntl(LessonCompletedToast);
