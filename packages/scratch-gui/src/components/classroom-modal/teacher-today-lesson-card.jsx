/**
 * 先生の［ストリーム］のいちばん上の「今日の授業」のカード（EPIC #3811・#3815）。
 * 出す課題は `suggestTodayLesson`（📌・C1〜C6）で決め、選んだ理由を 1 行出す。［ほかの課題にする］で選び直せる。
 * ［今日の授業にする］は確かめのダイアログで、今日の課題（📌）にすることと授業日を今日にすることを
 * まとめて行う。Google でログインし、クラスが Google Classroom のクラスとつながっている先生には、
 * 「Google Classroom にも投稿する」を最初からチェックして出す（投稿済みなら「投稿済み」と出して送らない）。
 * ［⛶ 全画面で映す］は、生徒の「今日の課題」が別の課題のあいだは、同じダイアログで今日の授業にしてから映す。
 * Microsoft でログインした先生には、Google Classroom の言葉を出さない。
 * 画面の決まりは docs/classroom/ui-ux.md の「今日の授業にする」。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { lessonDateKey } from '../../lib/classroom-class-list-summary.js';
import {
    TODAY_LESSON_REASON,
    isPostedToGoogle,
    isTodayLessonApplied,
    projectsStudentToday,
    todayLessonDateChange,
} from '../../lib/classroom-today-lesson.js';
import ClassroomButton from './classroom-button.jsx';
import ClassroomConfirmDialog from './classroom-confirm-dialog.jsx';
import styles from './classroom-modal.css';
import useDismissMenu from './use-dismiss-menu.js';

const messages = defineMessages({
    title: {
        defaultMessage: "Today's lesson",
        description: "Title of the stream card that suggests today's lesson (#3815)",
        id: 'gui.classroom.todayLesson.title',
    },
    reasonToday: {
        defaultMessage: 'Lesson date today',
        description:
            "Why the today's lesson card shows the assignment: its lesson date is today (#3815). Keep it a short phrase: it must fit the narrow card even on 844×390 (#4349)",
        id: 'gui.classroom.todayLesson.reasonToday',
    },
    reasonTodayPosted: {
        defaultMessage: 'The lesson date is today, and it is posted to Google Classroom.',
        description:
            "Why the today's lesson card shows the assignment: dated today and posted to Google Classroom (#3815)",
        id: 'gui.classroom.todayLesson.reasonTodayPosted',
    },
    reasonNextUntaught: {
        defaultMessage: 'Next to teach',
        description:
            "Why the today's lesson card shows the assignment: the earliest session no student joined yet (#3815). Keep it a short phrase: it must fit the narrow card even on 844×390 (#4334)",
        id: 'gui.classroom.todayLesson.reasonNextUntaught',
    },
    reasonYesterdayUntaught: {
        defaultMessage: 'No one yesterday',
        description:
            "Why the today's lesson card shows yesterday's assignment: nobody joined it (#3815). Keep it a short phrase: it must fit the narrow card even on 844×390 (#4334)",
        id: 'gui.classroom.todayLesson.reasonYesterdayUntaught',
    },
    reasonUndecidedFirst: {
        defaultMessage: 'Earliest undated',
        description:
            "Why the today's lesson card shows the assignment: the earliest undecided session (#3815). Keep it a short phrase: it must fit the narrow card even on 844×390 (#4334)",
        id: 'gui.classroom.todayLesson.reasonUndecidedFirst',
    },
    reasonContinueLast: {
        defaultMessage: 'Continue last time',
        description:
            "Why the today's lesson card shows the assignment: only past ones, so the last taught one (#3815). Keep it a short phrase: it must fit the narrow card even on 844×390 (#4334)",
        id: 'gui.classroom.todayLesson.reasonContinueLast',
    },
    reasonChosen: {
        defaultMessage: 'You chose this',
        description:
            "Why the today's lesson card shows the assignment: the teacher picked it with [Choose another] (#3815). Keep it a short phrase: it must fit the narrow card even on 844×390 (#4349)",
        id: 'gui.classroom.todayLesson.reasonChosen',
    },
    reasonPinned: {
        defaultMessage: 'Pinned for today',
        description:
            "Why the today's lesson card shows the assignment: the teacher pinned it as today's assignment (📌) (#4099). Keep it a short phrase: it must fit the narrow card even on 844×390 (#4349)",
        id: 'gui.classroom.todayLesson.reasonPinned',
    },
    previous: {
        defaultMessage: 'Last time {date} {name}',
        description:
            "After the reason on the today's lesson card: the date and the name of the last taught assignment. " +
            'The date comes first so that it stays visible when the line is cut short (#3815・#4269)',
        id: 'gui.classroom.todayLesson.previous',
    },
    reasonWithPrevious: {
        defaultMessage: '{reason} — {previous}',
        description:
            "The reason line of the today's lesson card with the last lesson after it. " +
            'Put the separator that fits the language between them (#4269)',
        id: 'gui.classroom.todayLesson.reasonWithPrevious',
    },
    chooseOther: {
        defaultMessage: 'Choose another assignment',
        description: "Link on the today's lesson card that lists the other assignments to choose from (#3815)",
        id: 'gui.classroom.todayLesson.chooseOther',
    },
    chooseClose: {
        defaultMessage: 'Close the list',
        description: "Link on the today's lesson card that closes the list of assignments (#3815)",
        id: 'gui.classroom.todayLesson.chooseClose',
    },
    undecided: {
        defaultMessage: 'Undecided',
        description:
            "Lesson date of an assignment whose lesson date is not decided, in the today's lesson list (#3815)",
        id: 'gui.classroom.todayLesson.undecided',
    },
    make: {
        defaultMessage: "Make it today's lesson",
        description:
            "Button on the today's lesson card: pins the assignment and sets its lesson date to today (#3815)",
        id: 'gui.classroom.todayLesson.make',
    },
    postOnly: {
        defaultMessage: 'Post to Google Classroom',
        description: "Button on the today's lesson card when it is already today's lesson but not posted yet (#3815)",
        id: 'gui.classroom.todayLesson.postOnly',
    },
    applied: {
        defaultMessage: "✓ This is today's lesson.",
        description: "Line on the today's lesson card when the assignment is pinned and dated today (#3815)",
        id: 'gui.classroom.todayLesson.applied',
    },
    posted: {
        defaultMessage: 'Posted to Google Classroom',
        description: "Line on the today's lesson card when the assignment is posted to Google Classroom (#3815)",
        id: 'gui.classroom.todayLesson.posted',
    },
    appliedWithPosted: {
        defaultMessage: '{applied} — {posted}',
        description:
            'The line on the today\'s lesson card that says it is today\'s lesson, with "posted" after it. ' +
            'Put the separator that fits the language between them (#4269)',
        id: 'gui.classroom.todayLesson.appliedWithPosted',
    },
    fullscreen: {
        defaultMessage: 'Show on the full screen',
        description: 'Stream card button: shows the join code on the full screen for the class',
        id: 'gui.classroom.board.currentFullscreen',
    },
    confirmTitle: {
        defaultMessage: 'Make "{name}" today\'s lesson?',
        description: "Question of the dialog of [Make it today's lesson] (#3815)",
        id: 'gui.classroom.todayLesson.confirmTitle',
    },
    confirmPin: {
        defaultMessage: "It becomes today's assignment (📌).",
        description: "Line of the dialog of [Make it today's lesson]: it is pinned (#3815)",
        id: 'gui.classroom.todayLesson.confirmPin',
    },
    confirmDate: {
        defaultMessage: 'The lesson date changes from {from} to today, {to}.',
        description: "Line of the dialog of [Make it today's lesson]: the lesson date changes (#3815)",
        id: 'gui.classroom.todayLesson.confirmDate',
    },
    confirmDateUndecided: {
        defaultMessage: 'The lesson date is set to today, {to} (it is undecided now).',
        description: "Line of the dialog of [Make it today's lesson]: an undecided lesson date becomes today (#3815)",
        id: 'gui.classroom.todayLesson.confirmDateUndecided',
    },
    confirmDateSame: {
        defaultMessage: 'The lesson date stays today, {to}.',
        description: "Line of the dialog of [Make it today's lesson]: the lesson date is already today (#3815)",
        id: 'gui.classroom.todayLesson.confirmDateSame',
    },
    confirmPost: {
        defaultMessage: "Also post it to Google Classroom (it comes on top of the students' stream)",
        description: "Checkbox of the dialog of [Make it today's lesson] for a Google teacher (#3815)",
        id: 'gui.classroom.todayLesson.confirmPost',
    },
    confirmPosted: {
        defaultMessage: 'Already posted to Google Classroom (it is not posted again).',
        description: "Line of the dialog of [Make it today's lesson] when the assignment is posted already (#3815)",
        id: 'gui.classroom.todayLesson.confirmPosted',
    },
    makeAndShow: {
        defaultMessage: "Make it today's lesson and show it",
        description:
            "Button of the dialog of [Show on the full screen] while the students see another assignment on top: makes it today's lesson, then shows its join code on the full screen",
        id: 'gui.classroom.todayLesson.makeAndShow',
    },
    studentToday: {
        defaultMessage: 'The students see "{name}" on top now.',
        description:
            "Line of the dialog of [Show on the full screen]: the assignment on top of the students' list is another one",
        id: 'gui.classroom.todayLesson.studentToday',
    },
    cancel: {
        defaultMessage: 'Cancel',
        description: 'Cancel button of a confirmation dialog in class management',
        id: 'gui.classroom.todayLesson.cancel',
    },
    done: {
        defaultMessage: 'Made "{name}" today\'s lesson.',
        description: "Toast after [Make it today's lesson] (#3815)",
        id: 'gui.classroom.todayLesson.done',
    },
    donePosted: {
        defaultMessage: 'Made "{name}" today\'s lesson and posted it to Google Classroom.',
        description: "Toast after [Make it today's lesson] that also posted to Google Classroom (#3815)",
        id: 'gui.classroom.todayLesson.donePosted',
    },
    donePostedNoTopic: {
        defaultMessage:
            'Made "{name}" today\'s lesson and posted it to Google Classroom without a topic (no permission for Google Classroom topics).',
        description:
            "Toast after [Make it today's lesson] that posted to Google Classroom but could not put it in the topic (#3824)",
        id: 'gui.classroom.todayLesson.donePostedNoTopic',
    },
});

const REASON_MESSAGES = {
    [TODAY_LESSON_REASON.TODAY]: messages.reasonToday,
    [TODAY_LESSON_REASON.TODAY_POSTED]: messages.reasonTodayPosted,
    [TODAY_LESSON_REASON.NEXT_UNTAUGHT]: messages.reasonNextUntaught,
    [TODAY_LESSON_REASON.YESTERDAY_UNTAUGHT]: messages.reasonYesterdayUntaught,
    [TODAY_LESSON_REASON.UNDECIDED_FIRST]: messages.reasonUndecidedFirst,
    [TODAY_LESSON_REASON.CONTINUE_LAST]: messages.reasonContinueLast,
    [TODAY_LESSON_REASON.CHOSEN]: messages.reasonChosen,
    [TODAY_LESSON_REASON.PINNED]: messages.reasonPinned,
};

const nameOf = (classroom) => (classroom && (classroom.assignmentName || classroom.className)) || '';

/**
 * 「12/15」の形の日付（`YYYY-MM-DD` から）。
 * @param {object} intl - react-intl
 * @param {?string} key - 日付
 * @returns {string} 日付。無ければ空
 */
const shortDate = (intl, key) =>
    key ? intl.formatDate(new Date(`${key}T00:00:00`), { month: 'numeric', day: 'numeric' }) : '';

/**
 * 理由の行の部品を、句（縮めない）と、そのほかの文字（区切りと前回。まとめて省ける span）に分ける（#4349）。
 * @param {Array<React.ReactNode>} parts - `formatMessage` に句の要素を渡して返った部品
 * @param {React.ReactElement} phrase - 句の要素（部品の中の要素の代わりに置く）
 * @returns {Array<React.ReactNode>} 句と、省ける span の並び
 */
const groupAroundPhrase = (parts, phrase) => {
    const nodes = [];
    let run = '';
    const flush = () => {
        if (!run) return;
        nodes.push(
            <span
                className={styles.todayLessonReasonPrevious}
                data-testid="classroom-today-lesson-reason-previous"
                key={`previous-${nodes.length}`}
            >
                {run}
            </span>,
        );
        run = '';
    };
    for (const part of parts) {
        // react-intl は要素の key を付け直して返すので、要素かどうかで句を見分ける（渡す要素は句だけ）。
        if (React.isValidElement(part)) {
            flush();
            nodes.push(phrase);
        } else {
            run += String(part);
        }
    }
    flush();
    return nodes;
};

/**
 * The confirmation of［今日の授業にする］.
 * @param {object} props - component props
 * @param {boolean} props.applied - it is today's lesson already: the dialog only posts to Google Classroom
 * @param {object} props.classroom - the assignment
 * @param {boolean} props.canPostToGoogle - a Google teacher whose class is linked to a Google Classroom course
 * @param {boolean} props.isLoading - a request is in flight
 * @param {number} props.now - the current time (ms epoch)
 * @param {Function} props.onCancel - closes the dialog
 * @param {Function} props.onConfirm - ({postToGoogle}) => void
 * @param {boolean} [props.showAfter] - opened from［⛶ 全画面で映す］: the assignment is shown after it is made
 * @param {?object} [props.studentToday] - the assignment on top of the students' list now
 * @returns {React.ReactElement} the dialog
 */
const TodayLessonDialog = ({
    applied = false,
    canPostToGoogle,
    classroom,
    isLoading,
    now,
    onCancel,
    onConfirm,
    showAfter = false,
    studentToday = null,
}) => {
    const intl = useIntl();
    const posted = isPostedToGoogle(classroom);
    const [post, setPost] = useState(canPostToGoogle && !posted);
    const handleChange = useCallback((e) => setPost(e.target.checked), []);
    // もう今日の授業なら、押したのは［Google Classroom に投稿する］なので、投稿はいつもする（外すチェックを出さない）。
    const handleConfirm = useCallback(
        () => onConfirm({ postToGoogle: canPostToGoogle && !posted && (applied || post) }),
        [onConfirm, canPostToGoogle, posted, applied, post],
    );
    const change = todayLessonDateChange(classroom, now);
    const to = shortDate(intl, change.to);
    let confirmMessage = messages.make;
    if (applied) confirmMessage = messages.postOnly;
    else if (showAfter) confirmMessage = messages.makeAndShow;
    let dateLine;
    if (!change.changes) dateLine = intl.formatMessage(messages.confirmDateSame, { to });
    else if (change.from)
        dateLine = intl.formatMessage(messages.confirmDate, { from: shortDate(intl, change.from), to });
    else dateLine = intl.formatMessage(messages.confirmDateUndecided, { to });
    return (
        <ClassroomConfirmDialog
            cancelLabel={intl.formatMessage(messages.cancel)}
            cancelTestId="classroom-today-lesson-cancel"
            confirmLabel={intl.formatMessage(confirmMessage)}
            confirmTestId="classroom-today-lesson-confirm"
            isLoading={isLoading}
            testId="classroom-today-lesson-dialog"
            title={intl.formatMessage(messages.confirmTitle, { name: nameOf(classroom) })}
            onCancel={onCancel}
            onConfirm={handleConfirm}
        >
            <ul className={styles.todayLessonDialogList}>
                {showAfter && studentToday ? (
                    <li data-testid="classroom-today-lesson-student-today">
                        {intl.formatMessage(messages.studentToday, { name: nameOf(studentToday) })}
                    </li>
                ) : null}
                <li>{intl.formatMessage(messages.confirmPin)}</li>
                <li data-testid="classroom-today-lesson-date-change">{dateLine}</li>
                {canPostToGoogle && posted ? (
                    <li data-testid="classroom-today-lesson-posted">{intl.formatMessage(messages.confirmPosted)}</li>
                ) : null}
                {canPostToGoogle && !posted && applied ? (
                    <li data-testid="classroom-today-lesson-post-line">{intl.formatMessage(messages.confirmPost)}</li>
                ) : null}
                {canPostToGoogle && !posted && !applied ? (
                    <li>
                        <label className={styles.todayLessonCheck}>
                            <input
                                checked={post}
                                data-testid="classroom-today-lesson-post"
                                type="checkbox"
                                onChange={handleChange}
                            />
                            {intl.formatMessage(messages.confirmPost)}
                        </label>
                    </li>
                ) : null}
            </ul>
        </ClassroomConfirmDialog>
    );
};

TodayLessonDialog.propTypes = {
    applied: PropTypes.bool,
    canPostToGoogle: PropTypes.bool,
    classroom: PropTypes.object.isRequired,
    isLoading: PropTypes.bool,
    now: PropTypes.number.isRequired,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
    showAfter: PropTypes.bool,
    studentToday: PropTypes.object,
};

/**
 * The「今日の授業」card at the top of the stream.
 * @param {object} props - component props
 * @param {?{classroom: object, reason: string, previous: ?object}} props.suggestion - from `suggestTodayLesson`
 * @param {Array<object>} props.choices - the assignments the teacher can choose instead (board order)
 * @param {?object} props.studentToday - the assignment on top of the students' list now (`streamTodayAssignment`)
 * @param {?string} props.todayId - the class's 📌
 * @param {boolean} props.canPostToGoogle - offer posting to Google Classroom
 * @param {boolean} props.showGoogleWords - the teacher signed in with Google (else no Google Classroom words)
 * @param {boolean} props.isLoading - a request is in flight
 * @param {number} props.now - the current time (ms epoch)
 * @param {Function} props.onChoose - (classroomId|null) => void; null goes back to the suggestion
 * @param {Function} props.onOpen - (classroomId) => void, opens the assignment
 * @param {?Function} props.onShowFullscreen - (classroom) => void
 * @param {?Function} props.onMakeTodayLesson - (classroom, {postToGoogle}) => Promise<?{posted}>
 * @param {Function} props.onDone - (message) => void, the toast after it was made
 * @returns {?React.ReactElement} the card, or nothing when the class has no assignment
 */
const TeacherTodayLessonCard = ({
    canPostToGoogle = false,
    choices,
    isLoading = false,
    now,
    showGoogleWords = false,
    studentToday = null,
    suggestion,
    todayId,
    onChoose,
    onDone,
    onMakeTodayLesson,
    onOpen,
    onShowFullscreen,
}) => {
    const intl = useIntl();
    const [listOpen, setListOpen] = useState(false);
    // 確かめのダイアログ: null（閉じている）・'make'（［今日の授業にする］）・'show'（［⛶ 全画面で映す］）。
    const [confirming, setConfirming] = useState(null);
    const classroom = suggestion ? suggestion.classroom : null;
    const handleToggleList = useCallback(() => setListOpen((open) => !open), []);
    // ほかのメニューと同じく、Esc と一覧の外のクリックで閉じる（#4098）。閉じ方は use-dismiss-menu.js に
    // まとめてある。［ほかの課題にする］と一覧は離れているので、両方の ref を渡す（［ほかの課題にする］の上の
    // クリックは外に数えない。数えると、閉じたあとの click でまた開く）。
    const chooseRef = useRef(null);
    const choicesRef = useRef(null);
    // 一覧を開いたまま課題が無くなると、カードは何も出さない。そのとき Esc と外側のクリックを取らない
    // （取ると、次の Esc がクラスの画面を閉じず、見えない一覧を閉じるだけになる）。
    const listShown = listOpen && !!classroom;
    useDismissMenu(listShown, setListOpen, [chooseRef, choicesRef], { opener: chooseRef });
    const handlePick = useCallback(
        (e) => {
            setListOpen(false);
            onChoose(e.currentTarget.dataset.classroomId);
        },
        [onChoose],
    );
    const handleOpen = useCallback(() => onOpen(classroom.classroomId), [onOpen, classroom]);
    // 生徒は題名を読まずにいちばん上を押すので、映す課題と生徒のいちばん上が違うままでは映さない。
    const askBeforeShow = !!onMakeTodayLesson && !projectsStudentToday(classroom, studentToday);
    const handleFullscreen = useCallback(() => {
        if (askBeforeShow) setConfirming('show');
        else onShowFullscreen(classroom);
    }, [askBeforeShow, onShowFullscreen, classroom]);
    const handleAsk = useCallback(() => setConfirming('make'), []);
    const handleCancel = useCallback(() => setConfirming(null), []);
    const handleConfirm = useCallback(
        async ({ postToGoogle }) => {
            const result = await onMakeTodayLesson(classroom, { postToGoogle });
            setConfirming(null);
            if (!result) return;
            onChoose(null);
            let message = messages.done;
            if (result.posted)
                message = result.topicApplied === false ? messages.donePostedNoTopic : messages.donePosted;
            onDone(intl.formatMessage(message, { name: nameOf(classroom) }));
            // 投稿だけ失敗したときは、エラーが読めるように映さずに残す（もう一度押せば、そのまま映る）。
            if (confirming === 'show' && result.posted !== false) onShowFullscreen(classroom);
        },
        [onMakeTodayLesson, onChoose, onDone, onShowFullscreen, confirming, classroom, intl],
    );
    if (!classroom) return null;
    const applied = isTodayLessonApplied(classroom, todayId, now);
    const posted = isPostedToGoogle(classroom);
    // Microsoft の先生には Google Classroom の言葉を出さない（C1 の理由も「授業日が今日」にする）。
    let reason = suggestion.reason;
    if (reason === TODAY_LESSON_REASON.TODAY_POSTED && !showGoogleWords) reason = TODAY_LESSON_REASON.TODAY;
    const previous = suggestion.previous;
    const canMake = !!onMakeTodayLesson && (!applied || (canPostToGoogle && !posted));
    const date = lessonDateKey(classroom);
    const reasonPhrase = intl.formatMessage(REASON_MESSAGES[reason]);
    let reasonText = reasonPhrase;
    const phraseNode = (
        <span
            className={styles.todayLessonReasonPhrase}
            data-testid="classroom-today-lesson-reason-phrase"
            key="reason"
        >
            {reasonPhrase}
        </span>
    );
    let reasonNodes = [phraseNode];
    if (previous && reason !== TODAY_LESSON_REASON.CHOSEN) {
        const last = intl.formatMessage(messages.previous, {
            name: nameOf(previous),
            date: shortDate(intl, lessonDateKey(previous)),
        });
        // 区切りは言語ごとに違うので、翻訳の文に入れる（英語に全角の「・」を混ぜない・#4269）。
        reasonText = intl.formatMessage(messages.reasonWithPrevious, { reason: reasonPhrase, previous: last });
        // 狭い画面でも理由の句は切らず、句の外（区切りと前回）だけを「…」で省く（#4349）。句は要素で渡し、
        // 翻訳の文の残りの文字をまとめて省ける span に入れる（区切りだけが句の後ろに残らないように）。
        reasonNodes = groupAroundPhrase(
            [].concat(intl.formatMessage(messages.reasonWithPrevious, { reason: phraseNode, previous: last })),
            phraseNode,
        );
    }
    let appliedText = intl.formatMessage(messages.applied);
    if (date) appliedText = `${appliedText} ${shortDate(intl, date)}`;
    if (showGoogleWords && posted) {
        // 理由の行と同じく、区切りを翻訳の文に入れる（#4269 のレビュー）。
        appliedText = intl.formatMessage(messages.appliedWithPosted, {
            applied: appliedText,
            posted: intl.formatMessage(messages.posted),
        });
    }
    return (
        <section className={styles.todayLessonCard} data-testid="classroom-today-lesson">
            {/* 1300×600 でストリームの左の列を押し出さないよう、題・名前・今日の授業の印を 1 行にする（R6）。 */}
            <div className={styles.todayLessonHead}>
                <h3 className={styles.todayLessonTitle}>{intl.formatMessage(messages.title)}</h3>
                <button
                    className={styles.todayLessonName}
                    data-testid="classroom-today-lesson-name"
                    title={nameOf(classroom)}
                    type="button"
                    onClick={handleOpen}
                >
                    {nameOf(classroom)}
                </button>
                {applied ? (
                    <span className={styles.todayLessonApplied} data-testid="classroom-today-lesson-applied">
                        {appliedText}
                    </span>
                ) : null}
            </div>
            {/* 理由の行は 1 行に収める（#4100）: 文は省略して title に全文を入れ、［ほかの課題にする］は文の外の右に置いて
                折り返さない。1300×600 でカードを低く（およそ 65px）保つため。 */}
            <div className={styles.todayLessonReasonRow}>
                <p
                    className={styles.todayLessonReason}
                    data-reason={reason}
                    data-testid="classroom-today-lesson-reason"
                    title={reasonText}
                >
                    {reasonNodes}
                </p>
                {choices.length > 1 ? (
                    <button
                        aria-expanded={listOpen}
                        className={styles.todayLessonLink}
                        data-testid="classroom-today-lesson-choose"
                        ref={chooseRef}
                        type="button"
                        onClick={handleToggleList}
                    >
                        {intl.formatMessage(listOpen ? messages.chooseClose : messages.chooseOther)}
                    </button>
                ) : null}
            </div>
            {listOpen ? (
                <ul
                    className={styles.todayLessonChoices}
                    data-testid="classroom-today-lesson-choices"
                    ref={choicesRef}
                >
                    {choices.map((c) => {
                        const key = lessonDateKey(c);
                        return (
                            <li key={c.classroomId}>
                                <button
                                    aria-current={c.classroomId === classroom.classroomId ? 'true' : null}
                                    className={styles.todayLessonChoice}
                                    data-classroom-id={c.classroomId}
                                    data-testid={`classroom-today-lesson-choice-${c.classroomId}`}
                                    type="button"
                                    onClick={handlePick}
                                >
                                    <span className={styles.todayLessonChoiceName}>{nameOf(c)}</span>
                                    <span className={styles.todayLessonChoiceDate}>
                                        {key ? shortDate(intl, key) : intl.formatMessage(messages.undecided)}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            ) : null}
            <div className={styles.todayLessonButtons}>
                {canMake ? (
                    <ClassroomButton
                        dataTestId="classroom-today-lesson-make"
                        disabled={isLoading}
                        variant="primary"
                        onClick={handleAsk}
                    >
                        {intl.formatMessage(applied ? messages.postOnly : messages.make)}
                    </ClassroomButton>
                ) : null}
                {onShowFullscreen ? (
                    <ClassroomButton
                        dataTestId="classroom-today-lesson-fullscreen"
                        variant={canMake ? 'secondary' : 'primary'}
                        onClick={handleFullscreen}
                    >
                        <span aria-hidden="true">{'⛶ '}</span>
                        <FormattedMessage {...messages.fullscreen} />
                    </ClassroomButton>
                ) : null}
            </div>
            {confirming ? (
                <TodayLessonDialog
                    applied={applied}
                    canPostToGoogle={canPostToGoogle}
                    classroom={classroom}
                    isLoading={isLoading}
                    now={now}
                    showAfter={confirming === 'show'}
                    studentToday={studentToday}
                    onCancel={handleCancel}
                    onConfirm={handleConfirm}
                />
            ) : null}
        </section>
    );
};

TeacherTodayLessonCard.propTypes = {
    canPostToGoogle: PropTypes.bool,
    choices: PropTypes.arrayOf(PropTypes.object).isRequired,
    isLoading: PropTypes.bool,
    now: PropTypes.number.isRequired,
    showGoogleWords: PropTypes.bool,
    suggestion: PropTypes.shape({
        classroom: PropTypes.object.isRequired,
        previous: PropTypes.object,
        reason: PropTypes.string.isRequired,
    }),
    studentToday: PropTypes.object,
    todayId: PropTypes.string,
    onChoose: PropTypes.func.isRequired,
    onDone: PropTypes.func.isRequired,
    onMakeTodayLesson: PropTypes.func,
    onOpen: PropTypes.func.isRequired,
    onShowFullscreen: PropTypes.func,
};

export default TeacherTodayLessonCard;
