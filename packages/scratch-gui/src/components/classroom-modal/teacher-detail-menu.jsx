/**
 * 課題の画面の上の 1 行の右端の ⋮（#6320・EPIC #5787 の C2・D11）。授業日・今日の課題・配信の様子・コピー・
 * ふだんの保存期限・まれな操作を入れる。いま対処が要るものは、下の 1 段（teacher-detail-notices.jsx）に出す。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import BoardMenu, { BoardMenuItem } from './board-menu.jsx';
import styles from './classroom-modal.css';
import TodayPostStatus, { makeTodayMessage, todayShape } from './teacher-today-post.jsx';

const COPIED_SHOWN_MS = 2000;

const messages = defineMessages({
    menu: {
        defaultMessage: 'More actions',
        description: 'Accessible name of the ⋮ menu of the assignment detail',
        id: 'gui.classroom.teacherDetail.moreMenu',
    },
    copyLink: {
        defaultMessage: 'Copy invite link',
        description: 'Button to copy classroom invite link',
        id: 'gui.classroom.codeDisplay.copyLink',
    },
    copyCode: {
        defaultMessage: 'Copy the join code',
        description: '⋮ menu of the assignment detail: copies the join code',
        id: 'gui.classroom.teacherDetail.copyCode',
    },
    copied: {
        defaultMessage: 'Copied',
        description: 'Confirmation after copying invite link',
        id: 'gui.classroom.codeDisplay.copied',
    },
    copyFailed: {
        defaultMessage: "Couldn't copy",
        description: '⋮ menu of the assignment detail: the invite link or the join code could not be copied',
        id: 'gui.classroom.codeDisplay.copyFailed',
    },
});

const RESULT_MESSAGES = { copied: messages.copied, failed: messages.copyFailed };

/**
 * コピーの項目。押しても ⋮ を閉じず、その場で「コピーしました」か「コピーできませんでした」と出す
 * （閉じると、できたか分からない）。
 * @param {object} props - props
 * @param {object} props.message - 項目の文言
 * @param {Function} props.onCopy - コピーする。できなかったら false を返す（Promise でもよい）
 * @param {string} props.testId - data-testid
 * @returns {React.ReactElement} 項目
 */
const CopyItem = ({ message, onCopy, testId }) => {
    const [result, setResult] = useState(null); // null | 'copied' | 'failed'
    const timerRef = useRef(null);
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            clearTimeout(timerRef.current);
        };
    }, []);
    const handleClick = useCallback(async () => {
        const ok = (await onCopy()) !== false;
        if (!mountedRef.current) return;
        setResult(ok ? 'copied' : 'failed');
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setResult(null), COPIED_SHOWN_MS);
    }, [onCopy]);
    return (
        <button
            className={styles.boardMenuItem}
            data-testid={testId}
            role="menuitem"
            type="button"
            onClick={handleClick}
        >
            <span aria-live="polite">
                {result === 'copied' ? '✓ ' : ''}
                <FormattedMessage {...(RESULT_MESSAGES[result] || message)} />
            </span>
        </button>
    );
};

CopyItem.propTypes = {
    message: PropTypes.object.isRequired,
    onCopy: PropTypes.func.isRequired,
    testId: PropTypes.string.isRequired,
};

const TeacherDetailMenu = ({
    canMakeToday,
    classroom,
    disabled,
    downloading,
    expiresAtLabel,
    group,
    showTodayPost,
    today,
    onArchive,
    onCopyInviteLink,
    onDownloadAll,
    onDownloadProgressCsv,
    onPickLessonDate,
    onSetLessonDateToday,
}) => {
    const intl = useIntl();
    const { onMakeToday } = today;
    const handleMakeToday = useCallback(() => onMakeToday(classroom), [onMakeToday, classroom]);
    const handleCopyLink = useCallback(() => onCopyInviteLink(classroom), [onCopyInviteLink, classroom]);
    const handleCopyCode = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(classroom.joinCode.toLowerCase());
            return true;
        } catch {
            return false;
        }
    }, [classroom.joinCode]);

    return (
        <BoardMenu
            alignRight
            ariaLabel={intl.formatMessage(messages.menu)}
            buttonClassName={styles.boardKebab}
            label="⋮"
            testId="classroom-detail-more-menu"
        >
            {(close) => (
                <React.Fragment>
                    {onPickLessonDate ? (
                        <React.Fragment>
                            <div
                                className={styles.detailMenuNote}
                                data-testid="classroom-detail-lesson-date-undecided"
                                role="none"
                            >
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Lesson date"
                                        description="Label of the lesson date on an assignment row"
                                        id="gui.classroom.board.lessonDateLabel"
                                    />
                                </span>{' '}
                                <FormattedMessage
                                    defaultMessage="Undecided"
                                    description="Lesson date of an assignment row whose lesson date is not decided yet (#3470)"
                                    id="gui.classroom.board.lessonDateUndecided"
                                />
                            </div>
                            <BoardMenuItem
                                close={close}
                                disabled={disabled}
                                testId="classroom-detail-lesson-date-today"
                                onSelect={onSetLessonDateToday}
                            >
                                <FormattedMessage
                                    defaultMessage="Set to today"
                                    description="Button on the assignment screen that sets an undecided lesson date to today (#3470)"
                                    id="gui.classroom.teacherDetail.lessonDateToday"
                                />
                            </BoardMenuItem>
                            <label className={styles.detailMenuNote}>
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Pick a date"
                                        description="Label of the date field next to [Set to today] on the assignment screen (#3470)"
                                        id="gui.classroom.teacherDetail.lessonDatePick"
                                    />
                                </span>{' '}
                                <input
                                    className={styles.boardRowDate}
                                    data-testid="classroom-detail-lesson-date-input"
                                    disabled={disabled}
                                    type="date"
                                    value=""
                                    onChange={onPickLessonDate}
                                />
                            </label>
                        </React.Fragment>
                    ) : null}
                    {canMakeToday ? (
                        <BoardMenuItem
                            close={close}
                            disabled={disabled}
                            testId="classroom-detail-make-today"
                            onSelect={handleMakeToday}
                        >
                            <FormattedMessage {...makeTodayMessage(today, group, classroom)} />
                        </BoardMenuItem>
                    ) : null}
                    {showTodayPost ? (
                        <div className={styles.detailMenuNote} role="none">
                            <TodayPostStatus brief classroom={classroom} group={group} today={today} />
                        </div>
                    ) : null}
                    {classroom.googleClassroomAlternateLink ? (
                        <a
                            className={styles.boardMenuItem}
                            data-testid="classroom-view-assignment"
                            href={classroom.googleClassroomAlternateLink}
                            rel="noopener noreferrer"
                            role="menuitem"
                            target="_blank"
                        >
                            <FormattedMessage
                                defaultMessage="View on Google Classroom"
                                description="Link to open the posted assignment in Google Classroom"
                                id="gui.classroom.postAssignment.viewOnGC"
                            />{' '}
                            <ExternalLinkIcon />
                        </a>
                    ) : null}
                    {onPickLessonDate || canMakeToday || showTodayPost || classroom.googleClassroomAlternateLink ? (
                        <hr className={styles.boardMenuSeparator} />
                    ) : null}
                    <CopyItem
                        message={messages.copyLink}
                        testId="classroom-detail-copy-link"
                        onCopy={handleCopyLink}
                    />
                    <CopyItem
                        message={messages.copyCode}
                        testId="classroom-detail-copy-code"
                        onCopy={handleCopyCode}
                    />
                    <hr className={styles.boardMenuSeparator} />
                    {expiresAtLabel ? (
                        <div className={styles.detailMenuNote} data-testid="classroom-detail-expires-at" role="none">
                            <FormattedMessage
                                defaultMessage="Kept until {date}"
                                description="Retention deadline in assignment detail"
                                id="gui.classroom.teacherDetail.expiresAt"
                                values={{ date: expiresAtLabel }}
                            />
                        </div>
                    ) : null}
                    {onDownloadProgressCsv ? (
                        <BoardMenuItem
                            close={close}
                            testId="classroom-lesson-progress-csv"
                            onSelect={onDownloadProgressCsv}
                        >
                            <FormattedMessage
                                defaultMessage="Download the progress (CSV)"
                                description="… menu of the progress tab: save the seat × challenge table as CSV"
                                id="gui.classroom.teacherDetail.progressCsv"
                            />
                        </BoardMenuItem>
                    ) : null}
                    <BoardMenuItem
                        close={close}
                        disabled={disabled || downloading}
                        testId="classroom-download-all"
                        onSelect={onDownloadAll}
                    >
                        <FormattedMessage
                            defaultMessage="Download All"
                            description="Download all submissions button"
                            id="gui.classroom.teacherDetail.downloadAll"
                        />
                    </BoardMenuItem>
                    <BoardMenuItem
                        close={close}
                        disabled={disabled}
                        testId="classroom-delete-classroom"
                        onSelect={onArchive}
                    >
                        <FormattedMessage
                            defaultMessage="Archive the assignment"
                            description="Archive assignment button (soft-delete, restorable)"
                            id="gui.classroom.teacherDetail.archiveClassroom"
                        />
                    </BoardMenuItem>
                </React.Fragment>
            )}
        </BoardMenu>
    );
};

TeacherDetailMenu.propTypes = {
    canMakeToday: PropTypes.bool.isRequired,
    classroom: PropTypes.object.isRequired,
    disabled: PropTypes.bool,
    /** 全作品ダウンロードの途中。 */
    downloading: PropTypes.bool,
    /** ふだんの保存期限の日付。下の 1 段に出しているときは渡さない。 */
    expiresAtLabel: PropTypes.string,
    group: PropTypes.object,
    /** 配信の様子（配信中・配信ずみ・今日の課題にした）をここに出すか。 */
    showTodayPost: PropTypes.bool.isRequired,
    today: todayShape.isRequired,
    onArchive: PropTypes.func.isRequired,
    /** (classroom) => a promise; resolves false when it was not copied. */
    onCopyInviteLink: PropTypes.func.isRequired,
    onDownloadAll: PropTypes.func.isRequired,
    /** ［進み具合］のタブで、表が読めているときだけ。 */
    onDownloadProgressCsv: PropTypes.func,
    /** 授業日が未定のときだけ渡す。 */
    onPickLessonDate: PropTypes.func,
    onSetLessonDateToday: PropTypes.func,
};

export default TeacherDetailMenu;
