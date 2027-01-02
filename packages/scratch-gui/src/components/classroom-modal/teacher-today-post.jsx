/**
 * 今日の課題を決めるボタンと、Google Classroom への配信の様子（EPIC #5480 の A2・A3・A14・A15）。
 * ストリームのカード・［授業］の 📌・課題の画面で同じ部品を使う。処理は containers/use-today-assignment.js、
 * 何を出すかは lib/classroom-today-post.js。画面の決まりは docs/classroom/screens/teacher-class-stream.md の「配信の様子」。
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import {
    canVerifyGoogleShare,
    googleShareBlockedMessage,
    googleShareVerdict,
    isGoogleShareBlocked,
} from '../../lib/classroom-google-share.js';
import {
    TODAY_POST,
    TODAY_POST_VIEW,
    isPostedToGoogle,
    todayPostView,
    usesGoogleClassroom,
} from '../../lib/classroom-today-post.js';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';

const messages = defineMessages({
    makeAndPost: {
        defaultMessage: "Make it today's assignment and post it",
        description: "Button that makes an assignment today's one and posts it to Google Classroom, in one press",
        id: 'gui.classroom.todayPost.makeAndPost',
    },
    make: {
        defaultMessage: "Make it today's assignment",
        description: "Accessible name of the 📌 button on an assignment row that makes it today's assignment",
        id: 'gui.classroom.board.pin',
    },
    unposted: {
        defaultMessage: 'Not posted to Google Classroom yet',
        description: "Red line: today's assignment is not on Google Classroom, so students do not see it there",
        id: 'gui.classroom.todayPost.unposted',
    },
    unknown: {
        defaultMessage: 'Could not check whether it was posted to Google Classroom',
        description: "The answer to posting today's assignment was lost, and nobody can tell whether it was posted",
        id: 'gui.classroom.todayPost.unknown',
    },
    stale: {
        defaultMessage:
            "Today's assignment had been changed on another screen, so nothing was posted. This is the current one.",
        description:
            "An old tab tried to post an assignment that is not today's any more; the screen was renewed instead",
        id: 'gui.classroom.todayPost.stale',
    },
});

/** `today` をまだ受け取っていない画面のための空の値（決めるボタンも配信の様子も出さない）。 */
const NO_TODAY = { posts: {} };

/**
 * この課題を今日の課題にしたら、配信もするか。
 * @param {object} today - `today`（`todayShape`）
 * @param {?object} group - クラス
 * @param {object} classroom - 課題
 * @returns {boolean} 配信もするなら true
 */
const postsWithToday = (today, group, classroom) =>
    usesGoogleClassroom(today.authProvider, group, classroom) &&
    !isPostedToGoogle(classroom) &&
    !isGoogleShareBlocked(today.googleCourseAccess, group);

/**
 * 決めるボタンの文字。配信もするときだけ「配信する」と書く。
 * @param {object} today - `today`（`todayShape`）
 * @param {?object} group - クラス
 * @param {object} classroom - 課題
 * @returns {object} 文言
 */
const makeTodayMessage = (today, group, classroom) =>
    postsWithToday(today, group, classroom) ? messages.makeAndPost : messages.make;

const MakeTodayButton = ({ className, classroom, dataTestId, disabled, group, today, variant }) => {
    const { onMakeToday } = today;
    const handleClick = useCallback(() => onMakeToday(classroom), [onMakeToday, classroom]);
    return (
        <ClassroomButton
            className={className}
            dataTestId={dataTestId}
            disabled={disabled}
            variant={variant}
            onClick={handleClick}
        >
            <FormattedMessage {...makeTodayMessage(today, group, classroom)} />
        </ClassroomButton>
    );
};

/**
 * The view for the assignment (see `todayPostView`), from what the screen has.
 * @param {object} today - `today` (`todayShape`)
 * @param {?object} group - the class
 * @param {object} classroom - today's assignment
 * @param {?string} previousDate - its lesson date, when it is of the last lesson
 * @returns {?string} one of `TODAY_POST_VIEW`, or null
 */
const viewOf = (today, group, classroom, previousDate) =>
    todayPostView({
        classroom,
        entry: today.posts[classroom.classroomId],
        usesGoogle: usesGoogleClassroom(today.authProvider, group, classroom),
        previousDate,
    });

/**
 * ［Google Classroom に配信する］が、いま押せる形で出ているか（出ていれば、それがその画面の主ボタン）。
 * @param {object} today - `today`（`todayShape`）
 * @param {?object} group - クラス
 * @param {object} classroom - 今日の課題
 * @param {?string} previousDate - 前回の課題なら、その授業日
 * @returns {boolean} 出ていれば true
 */
const showsPostButton = (today, group, classroom, previousDate) =>
    viewOf(today, group, classroom, previousDate) === TODAY_POST_VIEW.UNPOSTED &&
    !isGoogleShareBlocked(today.googleCourseAccess, group);

/**
 * 課題の画面で、配信の様子をどこに出すか（#6320）。困っているもの（配信できなかった・できたか分からない・
 * ほかの画面で替わっていた）は下の 1 段、配信中と済んだものは ⋮ の中。
 * @param {object} today - `today`（`todayShape`）
 * @param {?object} group - クラス
 * @param {object} classroom - 今日の課題
 * @returns {?string} 'notice' | 'menu'。出すものが無ければ null
 */
const todayPostPlace = (today, group, classroom) => {
    const entry = today.posts[classroom.classroomId];
    if (!entry) return null;
    const view = viewOf(today, group, classroom, null);
    const isProblem = view === TODAY_POST_VIEW.UNPOSTED || view === TODAY_POST_VIEW.UNKNOWN;
    if (isProblem || entry.status === TODAY_POST.STALE) return 'notice';
    return view ? 'menu' : null;
};

/**
 * 下の 1 段に出す、配信で困っていることの文（1 段で切れたときに、全部を読むため）。
 * @param {object} intl - react-intl の intl
 * @param {object} today - `today`（`todayShape`）
 * @param {?object} group - クラス
 * @param {object} classroom - 今日の課題
 * @returns {string} 文
 */
const todayPostProblemText = (intl, today, group, classroom) => {
    const entry = today.posts[classroom.classroomId];
    const view = viewOf(today, group, classroom, null);
    return [
        view === TODAY_POST_VIEW.UNKNOWN && intl.formatMessage(messages.unknown),
        view === TODAY_POST_VIEW.UNPOSTED && intl.formatMessage(messages.unposted),
        view === TODAY_POST_VIEW.UNPOSTED && entry.message,
        entry.status === TODAY_POST.STALE && intl.formatMessage(messages.stale),
    ]
        .filter(Boolean)
        .join(' ');
};

const TodayPostStatus = ({
    brief = false,
    classroom,
    disabled = false,
    group,
    previousDate = null,
    primary = false,
    today,
}) => {
    const intl = useIntl();
    const { onPostToday, onVerifyAccess, googleCourseAccess, isVerifying } = today;
    const handlePost = useCallback(() => onPostToday(classroom), [onPostToday, classroom]);
    const handleVerify = useCallback(() => onVerifyAccess(group), [onVerifyAccess, group]);
    const entry = today.posts[classroom.classroomId];
    const view = viewOf(today, group, classroom, previousDate);
    const stale = !!entry && entry.status === TODAY_POST.STALE;
    if (!view && !stale) return null;
    const blocked = view === TODAY_POST_VIEW.UNPOSTED && isGoogleShareBlocked(googleCourseAccess, group);
    const verdict = googleShareVerdict(googleCourseAccess, group);
    return (
        <div
            className={classNames(styles.todayPost, brief && styles.todayPostBrief)}
            data-testid="classroom-today-post"
        >
            <div aria-live="polite" className={styles.streamCardRow}>
                {view === TODAY_POST_VIEW.POSTING ? (
                    <span data-testid="classroom-today-post-posting">
                        <FormattedMessage
                            defaultMessage="Posting to Google Classroom…"
                            description="While today's assignment is being posted to Google Classroom"
                            id="gui.classroom.todayPost.posting"
                        />
                    </span>
                ) : null}
                {view === TODAY_POST_VIEW.POSTED ? (
                    <React.Fragment>
                        <span className={styles.todayPostDone} data-testid="classroom-today-post-posted">
                            {'✓ '}
                            <FormattedMessage
                                defaultMessage="Posted to Google Classroom"
                                description="Today's assignment is on Google Classroom"
                                id="gui.classroom.todayPost.posted"
                            />
                        </span>
                        {classroom.googleClassroomAlternateLink && !brief ? (
                            <a
                                className={styles.todayPostOpen}
                                data-testid="classroom-today-post-open"
                                href={classroom.googleClassroomAlternateLink}
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                <FormattedMessage
                                    defaultMessage="Open Classroom"
                                    description="Link that opens the posted assignment on Google Classroom in another tab"
                                    id="gui.classroom.todayPost.open"
                                />
                                <ExternalLinkIcon />
                            </a>
                        ) : null}
                    </React.Fragment>
                ) : null}
                {view === TODAY_POST_VIEW.DECIDED ? (
                    <span className={styles.todayPostDone} data-testid="classroom-today-post-decided">
                        {'✓ '}
                        <FormattedMessage
                            defaultMessage="This is now today's assignment"
                            description="After deciding today's assignment of a class that is not posted to Google Classroom"
                            id="gui.classroom.todayPost.decided"
                        />
                    </span>
                ) : null}
                {view === TODAY_POST_VIEW.UNKNOWN ? (
                    <React.Fragment>
                        <span data-testid="classroom-today-post-unknown">
                            <FormattedMessage {...messages.unknown} />
                        </span>
                        <ClassroomButton
                            className={styles.streamCardButton}
                            dataTestId="classroom-today-post-check"
                            disabled={disabled}
                            variant="secondary"
                            onClick={handlePost}
                        >
                            <FormattedMessage
                                defaultMessage="Check"
                                description="Button that checks whether today's assignment was posted to Google Classroom"
                                id="gui.classroom.todayPost.check"
                            />
                        </ClassroomButton>
                    </React.Fragment>
                ) : null}
                {view === TODAY_POST_VIEW.UNPOSTED ? (
                    <React.Fragment>
                        <span className={styles.todayPostAlert} data-testid="classroom-today-post-unposted">
                            <FormattedMessage {...messages.unposted} />
                        </span>
                        <ClassroomButton
                            className={styles.streamCardButton}
                            dataTestId="classroom-today-post-submit"
                            disabled={disabled || blocked}
                            variant={primary ? 'primary' : 'secondary'}
                            onClick={handlePost}
                        >
                            <FormattedMessage
                                defaultMessage="Post to Google Classroom"
                                description="Post assignment button"
                                id="gui.classroom.postAssignment.post"
                            />
                        </ClassroomButton>
                    </React.Fragment>
                ) : null}
            </div>
            {view === TODAY_POST_VIEW.UNPOSTED && entry && entry.message ? (
                <p className={styles.streamCardMuted} data-testid="classroom-today-post-message">
                    {entry.message}
                </p>
            ) : null}
            {stale ? (
                <p className={styles.streamCardMuted} data-testid="classroom-today-post-stale">
                    <FormattedMessage {...messages.stale} />
                </p>
            ) : null}
            {/* 共有できるかの決まりは、課題の画面の classroom-post-assignment-blocked と同じ（#1184）。 */}
            {blocked && !brief ? (
                <p className={styles.streamCardMuted} data-testid="classroom-today-post-blocked">
                    {googleShareBlockedMessage(
                        intl,
                        (verdict && verdict.linkedByEmail) || group.googleClassroomLinkedByEmail || null,
                        Boolean(verdict && verdict.verifyFailed),
                    )}{' '}
                    {onVerifyAccess && canVerifyGoogleShare(googleCourseAccess, group) ? (
                        <button
                            className={styles.joinCodeGcVerifyButton}
                            data-testid="classroom-today-post-verify"
                            disabled={isVerifying}
                            type="button"
                            onClick={handleVerify}
                        >
                            {isVerifying ? (
                                <FormattedMessage
                                    defaultMessage="Checking…"
                                    description="Label while checking the teacher's Google Classroom access"
                                    id="gui.classroom.googleShare.verifying"
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="I am a teacher of this Google Classroom class (check)"
                                    description="Button that lets a Google Classroom co-teacher prove their access and share"
                                    id="gui.classroom.googleShare.verify"
                                />
                            )}
                        </button>
                    ) : null}
                </p>
            ) : null}
        </div>
    );
};

/** 今日の課題を決めて配信するための値と操作（containers/use-teacher-classroom.js の `today`）。 */
const todayShape = PropTypes.shape({
    authProvider: PropTypes.string,
    googleCourseAccess: PropTypes.object,
    isVerifying: PropTypes.bool,
    posts: PropTypes.objectOf(PropTypes.shape({ status: PropTypes.string.isRequired, message: PropTypes.string }))
        .isRequired,
    onMakeToday: PropTypes.func,
    onPostToday: PropTypes.func,
    onVerifyAccess: PropTypes.func,
});

MakeTodayButton.propTypes = {
    className: PropTypes.string,
    classroom: PropTypes.object.isRequired,
    dataTestId: PropTypes.string.isRequired,
    disabled: PropTypes.bool,
    group: PropTypes.object,
    today: todayShape.isRequired,
    variant: PropTypes.string,
};

TodayPostStatus.propTypes = {
    /** 課題の画面（#6320）: Classroom を開くリンクと共有できない理由は、同じ画面の別の所にあるので出さない。 */
    brief: PropTypes.bool,
    classroom: PropTypes.object.isRequired,
    disabled: PropTypes.bool,
    group: PropTypes.object,
    previousDate: PropTypes.string,
    /** 配信のボタンを主ボタンにする（ほかに主ボタンの無い画面だけ・R2）。 */
    primary: PropTypes.bool,
    today: todayShape.isRequired,
};

export {
    MakeTodayButton,
    NO_TODAY,
    makeTodayMessage,
    postsWithToday,
    showsPostButton,
    todayPostPlace,
    todayPostProblemText,
    todayShape,
};
export default TodayPostStatus;
