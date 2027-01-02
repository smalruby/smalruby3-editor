import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { canDescribeFromStarter } from '../../lib/classroom-assignment-utils.js';
import {
    isAssignmentExpired,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
} from '../../lib/classroom-class-list-summary.js';
import { assignmentStartKind, lessonForStart } from '../../lib/classroom-continue-options.js';
import { sanitizeEntryName } from '../../lib/classroom-download-utils.js';
import {
    canVerifyGoogleShare,
    googleShareBlockedMessage,
    googleShareVerdict,
    isGoogleShareBlocked,
} from '../../lib/classroom-google-share.js';
import {
    SEAT_STATES,
    buildLessonProgressCsv,
    clearedSummary,
    lessonProgressContext,
    progressRowsByMember,
    progressTableRows,
    seatMemberId,
    seatTile,
} from '../../lib/classroom-lesson-progress.js';
import { seatChallengeDetails } from '../../lib/classroom-lesson-summary.js';
import { isMemberSeated } from '../../lib/classroom-presence.js';
import { retentionLevel } from '../../lib/classroom-retention.js';
import { standardTeacherFiles } from '../../lib/classroom-standard-assignments.js';
import isImeComposing from '../../lib/ime-composing.js';
import { findCourse } from '../../lib/lessons/courses.js';
import googleClassroomIcon from '../classroom-teacher-modal/google-classroom-icon.png';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import Spinner from '../spinner/spinner.jsx';
import AssignmentPageText from './assignment-page-text.jsx';
import BoardMenu, { BoardMenuItem } from './board-menu.jsx';
import ClassroomButton from './classroom-button.jsx';
import classroomIconMessages from './classroom-icon-messages.js';
import styles from './classroom-modal.css';
import ClassroomStatusIcon, {
    ClassroomStatusIcons,
    ClassroomStatusLegend,
    getPresenceStatus,
    getSubmissionStatus,
} from './classroom-status-icon.jsx';
import ClassroomStudentIntl from './classroom-student-intl.jsx';
import ClassroomTab from './classroom-tab.jsx';
import ErrorDisplay from './error-display.jsx';
import LessonSeatTile, { lessonSeatMessages } from './lesson-seat-tile.jsx';
import { HourglassIcon } from './retention-icons.jsx';
import SeatColorLegend, {
    LESSON_SEAT_COLOR_ITEMS,
    MEMBER_SEAT_COLOR_ITEMS,
    memberSeatColorKind,
    seatColorClass,
} from './seat-color-legend.jsx';
import StudentAssignmentGoal from './student-assignment-goal.jsx';
import TeacherAssignmentEditor from './teacher-assignment-editor.jsx';
import TeacherCloseRow, { closeRowMessages } from './teacher-close-row.jsx';
import TeacherLessonProgress from './teacher-lesson-progress.jsx';
import TeacherMemberDetail from './teacher-member-detail.jsx';
import TeacherProjectionView, { projectionMessages } from './teacher-projection-view.jsx';
import TodayPostStatus, { MakeTodayButton, NO_TODAY, todayShape } from './teacher-today-post.jsx';

// Lesson assignments (#1602): the seat colour shows the lesson progress, so
// the legend lists presence and leave requests (+ submission when work is
// submitted too); 「未参加」 is in the colour legend.
const LESSON_LEGEND_STATUSES = ['seated', 'notSeated', 'kickRequested'];
const LESSON_SUBMIT_LEGEND_STATUSES = [
    'seated',
    'notSeated',
    'submitted',
    'notSubmitted',
    'returned',
    'kickRequested',
];

const LESSON_TILE_CLASSES = {
    [SEAT_STATES.NOT_JOINED]: 'lessonSeatNotJoined',
    [SEAT_STATES.NOT_STARTED]: 'lessonSeatNotStarted',
    [SEAT_STATES.IN_PROGRESS]: 'lessonSeatInProgress',
    [SEAT_STATES.CLEARED]: 'lessonSeatCleared',
};

/**
 * Save a CSV text as a file.
 * @param {string} text - CSV text
 * @param {string} fileName - file name
 */
const downloadCsv = (text, fileName) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

const MEMBER_LEGEND_STATUSES = [
    'seated',
    'notSeated',
    'notJoined',
    'submitted',
    'notSubmitted',
    'returned',
    'kickRequested',
];

/**
 * Whether no page has anything students would see yet (#1303 E3).
 * @param {Array<object>} pages - editor pages ({text, imageUrl, previewUrl})
 * @returns {boolean} true when every page is blank
 */
const isAssignmentPreviewEmpty = (pages) =>
    pages.every((p) => !(p.text || '').trim() && !p.previewUrl && !p.imageUrl);

const TeacherClassDetail = ({
    selectedClassroom,
    members,
    messagesByLocale,
    selectedMember,
    isLoading,
    error,
    errorActionLabel,
    errorActionHandler,
    errorTitle,
    noBackButton,
    onBack,
    onSelectMember,
    onDeleteMember,
    onDeleteClassroom,
    onOpenSubmission,
    onRefresh,
    onReturnSubmission,
    onSetHiddenFromPeers,
    onDownloadAll,
    downloadProgress,
    onCopyInviteLink,
    onShowPostAssignment,
    onUpdateAssignmentName,
    onUpdateAssignmentMeta,
    kickRequestsBySeat,
    lessonProgress,
    onApproveKickRequest,
    onRejectKickRequest,
    onDetailTabChange,
    currentTab = null,
    memberCommentDrafts = null,
    onChangeMemberCommentDraft = null,
    memberReturnDrafts = null,
    onChangeMemberResubmit = null,
    replacedSubmissionIds = null,
    detailEntry,
    onBackToBoard,
    onProjectEntryUsed,
    onOpenShareSuggestion,
    assignmentEditor,
    group,
    googleCourseAccess,
    isVerifyingGoogleCourseAccess,
    onVerifyGoogleCourseAccess,
    onClose,
    discardQuestion = null,
    today = NO_TODAY,
}) => {
    // Destructured with handle-prefixed names for the embedded editor
    // (react/jsx-handler-names requires handler props to look like handlers).
    const descEditor = assignmentEditor || {};
    const handleDescAddPage = descEditor.onAddPage;
    const handleDescAttachPageImage = descEditor.onAttachPageImage;
    const handleDescChangePageText = descEditor.onChangePageText;
    const handleDescMovePage = descEditor.onMovePage;
    const handleDescRemovePage = descEditor.onRemovePage;
    const handleDescRemovePageImage = descEditor.onRemovePageImage;
    const handleDescRemoveStarter = descEditor.onRemoveStarter;
    const handleDescChangePeerView = descEditor.onChangePeerView;
    const handleDescChangeMeshGroupLimit = descEditor.onChangeMeshGroupLimit;
    const handleDescChangeLesson = descEditor.onChangeLesson;
    const handleDescLessonPanelClose = descEditor.onLessonPanelClose;
    const handleDescLessonPanelAutoOpened = descEditor.onLessonPanelAutoOpened;
    const handleDescAnswerDescriptionQuestion = descEditor.onAnswerDescriptionQuestion;
    const handleDescDescribeFromStarter = descEditor.onDescribeFromStarter;
    const handleDescCancelDescribeFromStarter = descEditor.onCancelDescribeFromStarter;
    const handleDescSave = descEditor.onSave;
    const handleDescUseCurrentProject = descEditor.onUseCurrentProject;
    const handleDescUseFile = descEditor.onUseFile;
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const deleteConfirmRef = useRef(null);
    // The［⛶ 映す］screen (#1961): drawn over the page while this detail stays
    // mounted, so the members refresh keeps changing its seats. `projection` is
    // where it was opened from, which is where closing goes back to: 'detail'
    // (［⛶ 映す］/［⛶ 全画面］here) or 'stream' (the stream's［⛶ 全画面で映す］opens the
    // detail with detailEntry.project, used once — see the entry effect).
    const [projection, setProjection] = useState(null); // null | 'detail' | 'stream'
    // The button that opened it here, to give the focus back on close.
    const projectButtonRef = useRef(null);
    // The members tab is the entry view; the description tab only on the
    // first open of a just-created assignment (pickDetailEntryTab, #1199).
    const entryTab = (detailEntry && detailEntry.tab) || 'members';
    // Mounted again on the same assignment (back from an opened work, #1990, or from
    // posting to Google Classroom): the tab the teacher was on (`currentTab`, kept by
    // the container) instead of the entry tab.
    const [activeTab, setActiveTab] = useState(currentTab || entryTab);
    const entryAppliedRef = useRef(Boolean(currentTab));
    const [previewPage, setPreviewPage] = useState(0);
    const nameInputId = `classroom-detail-assignment-name-${selectedClassroom.classroomId}`;
    const [editAssignmentName, setEditAssignmentName] = useState(selectedClassroom.assignmentName || '');
    // Save feedback for the assignment name (#1388): how it is saved while the
    // field is focused, then whether it was saved.
    const [nameFocused, setNameFocused] = useState(false);
    const [nameSaveStatus, setNameSaveStatus] = useState(null); // null | 'saved' | 'error'
    const nameSavedTimerRef = useRef(null);
    // Bumped whenever the shown result becomes stale (new edit, another
    // assignment, unmount), so a save that resolves late does not show it.
    const nameSaveSeqRef = useRef(0);
    const clearNameSavedTimer = useCallback(() => {
        nameSaveSeqRef.current += 1;
        if (nameSavedTimerRef.current) {
            clearTimeout(nameSavedTimerRef.current);
            nameSavedTimerRef.current = null;
        }
    }, []);
    useEffect(() => clearNameSavedTimer, [clearNameSavedTimer]);

    // Sync local state when a different classroom is selected
    useEffect(() => {
        setEditAssignmentName(selectedClassroom.assignmentName || '');
        clearNameSavedTimer();
        setNameSaveStatus(null);
        setShowDeleteConfirm(false);
        // The stream's request is used once: the container forgets it, so the detail
        // mounted again later (e.g. back from posting to Google Classroom) does not
        // reopen the screen.
        const fromStream = Boolean(detailEntry && detailEntry.project);
        setProjection(fromStream ? 'stream' : null);
        if (fromStream && onProjectEntryUsed) onProjectEntryUsed();
        setPreviewPage(0);
        if (entryAppliedRef.current) {
            // The first run after mounting again keeps the tab it was on.
            entryAppliedRef.current = false;
            return;
        }
        setActiveTab(entryTab);
        if (onDetailTabChange) onDetailTabChange(entryTab);
    }, [selectedClassroom.classroomId, detailEntry && detailEntry.seq]);

    const handleTabClick = useCallback(
        (e) => {
            const tab = e.currentTarget.dataset.tab;
            setActiveTab(tab);
            // Attendance/submission polling runs only while the members tab
            // is visible (cost control — teacher review).
            if (onDetailTabChange) onDetailTabChange(tab);
        },
        [onDetailTabChange],
    );
    const handlePreviewPrev = useCallback(() => setPreviewPage((i) => Math.max(0, i - 1)), []);
    const handlePreviewNext = useCallback(() => setPreviewPage((i) => i + 1), []);

    const memberMap = React.useMemo(() => {
        const map = {};
        for (const m of members) {
            map[m.memberId] = m;
        }
        return map;
    }, [members]);

    const handleCellClick = useCallback(
        (e) => {
            const memberId = e.currentTarget.dataset.memberId;
            if (memberId) {
                onSelectMember(memberId);
            }
        },
        [onSelectMember],
    );

    // The focus is on ⋮ when its item runs (board-menu.jsx).［キャンセル］goes away with the
    // question, so it gives the focus back there (#5482).
    const deleteOpenerRef = useRef(null);
    const handleDeleteClick = useCallback(() => {
        deleteOpenerRef.current = document.activeElement;
        setShowDeleteConfirm(true);
    }, []);

    // The confirm box appears under the seat grid — bring it into view so the
    // teacher notices it (review round 3). The ref is on the footer around the
    // box: the box opens from scaleY(0.5) (.confirm-note), so scrolling to the box
    // right after it appears stops half its height short and leaves its buttons
    // under the bottom of the frame at 1300x600 (#3465).
    useEffect(() => {
        if (showDeleteConfirm && deleteConfirmRef.current) {
            deleteConfirmRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
    }, [showDeleteConfirm]);

    const handleDeleteConfirm = useCallback(() => {
        setShowDeleteConfirm(false);
        onDeleteClassroom(selectedClassroom.classroomId);
    }, [onDeleteClassroom, selectedClassroom]);

    const handleDeleteCancel = useCallback(() => {
        setShowDeleteConfirm(false);
        if (deleteOpenerRef.current) deleteOpenerRef.current.focus();
    }, []);

    const handleAssignmentNameChange = useCallback(
        (e) => {
            setEditAssignmentName(e.target.value);
            // A new edit makes the previous result stale.
            clearNameSavedTimer();
            setNameSaveStatus(null);
        },
        [clearNameSavedTimer],
    );

    const handleAssignmentNameFocus = useCallback(() => {
        setNameFocused(true);
    }, []);

    // Enter saves and leaves the name field (the value is saved on blur).
    const handleAssignmentNameKeyDown = useCallback((e) => {
        // The Enter that commits an IME conversion must not end the edit.
        if (isImeComposing(e)) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            e.target.blur();
        }
    }, []);

    const handleAssignmentNameBlur = useCallback(() => {
        setNameFocused(false);
        const trimmed = editAssignmentName.trim();
        // An unchanged name is not saved, so nothing is shown (#1388).
        if (!trimmed || trimmed === (selectedClassroom.assignmentName || '') || !onUpdateAssignmentName) {
            return;
        }
        clearNameSavedTimer();
        setNameSaveStatus(null);
        const seq = nameSaveSeqRef.current;
        // The handler resolves false when the save failed; anything else is a save.
        Promise.resolve(onUpdateAssignmentName(trimmed)).then(
            (ok) => {
                if (seq !== nameSaveSeqRef.current) return;
                if (ok === false) {
                    setNameSaveStatus('error');
                    return;
                }
                setNameSaveStatus('saved');
                nameSavedTimerRef.current = setTimeout(() => {
                    nameSavedTimerRef.current = null;
                    setNameSaveStatus(null);
                }, 2000);
            },
            () => {
                if (seq === nameSaveSeqRef.current) setNameSaveStatus('error');
            },
        );
    }, [editAssignmentName, selectedClassroom, onUpdateAssignmentName, clearNameSavedTimer]);

    const intl = useIntl();

    // 授業日が未定の課題（標準課題から作ったもの・#3470）: 授業をする日に、ここで 1 回押して今日にする。
    // 日付は利用者の時間帯の 0 時で保存する（課題の行の ⋮ の日付の欄と同じ）。未定はサーバーでも外れる。
    // 保存期限の切れた課題は、今日にしても今日の課題に選ばれず、生徒の一覧にも出ないので、
    // ［今日にする］と日付の欄を出さない（#4194）。
    const lessonDateUndecided =
        isLessonDateUndecided(selectedClassroom) && !isAssignmentExpired(selectedClassroom, Date.now());
    const saveLessonDate = useCallback(
        (dateKey) => {
            if (!dateKey || !onUpdateAssignmentMeta) return;
            onUpdateAssignmentMeta(selectedClassroom.classroomId, {
                sortDate: new Date(`${dateKey}T00:00:00`).toISOString(),
                lessonDateUndecided: false,
            });
        },
        [onUpdateAssignmentMeta, selectedClassroom.classroomId],
    );
    // 今日の課題にする（EPIC #5480 の A14）: ストリーム・📌 と同じ処理。もう今日の課題で授業日も今日なら出さない。
    const isPinnedToday = !!group && group.todayAssignmentId === selectedClassroom.classroomId;
    const canMakeToday =
        !!today.onMakeToday &&
        !!group &&
        !isAssignmentExpired(selectedClassroom, Date.now()) &&
        !(isPinnedToday && lessonDateKey(selectedClassroom) === localDateKey(Date.now()));
    const showTodayPost = isPinnedToday && !!today.posts[selectedClassroom.classroomId];
    const handleLessonDateToday = useCallback(() => saveLessonDate(localDateKey(Date.now())), [saveLessonDate]);
    const handleLessonDatePick = useCallback((e) => saveLessonDate(e.target.value), [saveLessonDate]);

    // Retention (issue #1052/#1049): red only within 7 days (R4 — same as the
    // board rows, #1301 B4). Further out the deadline is a small grey line.
    const retentionUrgent = retentionLevel(selectedClassroom && selectedClassroom.expiresAt) === 'warning';
    // 期限の切れた課題（#4059）: もう対処できないので赤にせず、ボードの開いた中（#4043）と同じ
    // 灰色の地と砂時計の 1 行にする。過ぎた日付を「期限を過ぎると」の未来の形で書かない。
    const retentionExpired = retentionUrgent && isAssignmentExpired(selectedClassroom, Date.now());
    // 日付は利用者の言葉（intl）の書式にそろえる（ボードと同じ。ブラウザのロケールを使わない）。
    const expiresAtLabel = selectedClassroom.expiresAt ? intl.formatDate(new Date(selectedClassroom.expiresAt)) : '';

    // Google Classroom share is posted with this teacher's own Google account,
    // so a class co-teacher who is not a teacher of the linked course cannot
    // share it — and a co-teacher on a personal Google account never can.
    // Block by default and let a genuine GC co-teacher lift it themselves,
    // instead of letting Google answer with an opaque error (#1184).
    //
    // Only meaningful where the share button itself is: a class linked to a GC
    // course whose assignment has not been posted yet. Once posted the button
    // becomes an "open it" link, and telling the teacher to ask someone to
    // share what is already shared would just confuse them.
    const gcShareAvailable = Boolean(
        (selectedClassroom.googleClassroomCourseId || (group && group.googleClassroomCourseId)) &&
        !selectedClassroom.googleClassroomAlternateLink,
    );
    const gcVerdict = googleShareVerdict(googleCourseAccess, group);
    const gcShareBlocked = gcShareAvailable && isGoogleShareBlocked(googleCourseAccess, group);
    const gcShareBlockedText = gcShareBlocked
        ? googleShareBlockedMessage(
              intl,
              (gcVerdict && gcVerdict.linkedByEmail) || (group && group.googleClassroomLinkedByEmail) || null,
              Boolean(gcVerdict && gcVerdict.verifyFailed),
          )
        : '';
    // The way out for a teacher who is in the course but has not proven it yet
    // (they have granted Google access to nothing so far). Asking costs a
    // consent popup, so it only ever happens when they press it.
    const gcCanVerify = Boolean(
        gcShareBlocked && onVerifyGoogleCourseAccess && canVerifyGoogleShare(googleCourseAccess, group),
    );

    const handleVerifyGcAccess = useCallback(() => {
        if (onVerifyGoogleCourseAccess) onVerifyGoogleCourseAccess(group);
    }, [onVerifyGoogleCourseAccess, group]);

    // The seats come from the refresh that runs on the members / progress tabs (every 30 s).
    // The tab shown underneath stays as it was; only the refresh is asked for while
    // projecting from the description tab, and given back on close.
    const handleProject = useCallback(
        (e) => {
            projectButtonRef.current = e && e.currentTarget ? e.currentTarget : null;
            if (onDetailTabChange && activeTab === 'description') onDetailTabChange('members');
            setProjection('detail');
        },
        [onDetailTabChange, activeTab],
    );
    const handleCloseProjection = useCallback(() => {
        if (projection === 'stream' && onBackToBoard) {
            // Opened from the stream's「今日の課題」card: back to the stream.
            setProjection(null);
            onBackToBoard();
            return;
        }
        setProjection(null);
        if (onDetailTabChange && activeTab === 'description') onDetailTabChange(activeTab);
        const button = projectButtonRef.current;
        projectButtonRef.current = null;
        // After the screen is gone, so the focus lands on the page again.
        if (button) setTimeout(() => button.isConnected && button.focus(), 0);
    }, [projection, onBackToBoard, onDetailTabChange, activeTab]);

    const [inviteCopied, setInviteCopied] = useState(false);
    const handleCopyInvite = useCallback(() => {
        onCopyInviteLink(selectedClassroom);
        setInviteCopied(true);
        setTimeout(() => setInviteCopied(false), 2000);
    }, [onCopyInviteLink, selectedClassroom]);

    const isSeated = useCallback((member) => isMemberSeated(member), []);

    const joinedCount = members.filter((m) => !m.left).length;
    const totalCount = selectedClassroom.studentCount;

    // Lesson progress (#1602). The fetched response carries the assignment's
    // current lesson settings; before it arrives, the stored ones of the
    // description editor tell whether this is a lesson assignment.
    const fetchedProgress =
        lessonProgress && lessonProgress.classroomId === selectedClassroom.classroomId ? lessonProgress : null;
    // The first fetch failed: there is no progress to show yet (#1767 M2).
    const progressError = Boolean(fetchedProgress && fetchedProgress.error);
    const progressData = fetchedProgress && !progressError ? fetchedProgress : null;
    const lesson = (progressData ? progressData.lesson : descEditor.savedLesson) || null;
    // Until the first fetch, show 読み込み中 instead of grey 「0 / n」 seats.
    const progressLoading = Boolean(lesson) && !fetchedProgress;
    // Each refresh returns a new `lesson` object: rebuild the context only
    // when its contents change (#1767 FYI1).
    const lessonKey = lesson ? JSON.stringify(lesson) : '';
    const lessonCtx = React.useMemo(
        () => (lesson ? lessonProgressContext(lesson, findCourse(lesson.courseId)) : null),
        [lessonKey],
    );
    const rowsByMember = React.useMemo(() => progressRowsByMember(progressData), [progressData]);
    // Recomputed on each refresh (every 30 s), so ▶ / ! follow the clock.
    const progressNow = React.useMemo(() => Date.now(), [fetchedProgress, members]);
    const lessonTiles = React.useMemo(() => {
        if (!lessonCtx || !progressData) return null;
        return Array.from({ length: totalCount }, (_, i) => {
            const memberId = seatMemberId(i + 1);
            return seatTile(memberMap[memberId] || null, rowsByMember[memberId] || null, lessonCtx, progressNow);
        });
    }, [lessonCtx, progressData, totalCount, memberMap, rowsByMember, progressNow]);
    const lessonSummary = lessonTiles ? clearedSummary(lessonTiles) : null;
    const submitsWork = Boolean(lesson && lesson.submitWork);
    // 出した作品の一覧（#5722）は［メンバー］だけに出す。作品を出さないレッスンの課題と、
    // レッスンの設定がまだ分からないあいだは出さない。
    const collectsWork = lesson ? submitsWork : !selectedClassroom.hasLesson || Boolean(fetchedProgress);
    // The seat detail on the right (#1603): one row per challenge of the setting.
    const lessonDetail =
        lessonCtx && progressData && !progressError && selectedMember
            ? seatChallengeDetails(rowsByMember[selectedMember] || null, lessonCtx, progressNow)
            : null;
    const showProgressTab = Boolean(lesson);
    // The progress tab needs the height for the table (#1767 M1): the
    // assignment name (editable in the description tab) and the retention
    // line fold away, the join code becomes one small line.
    const compactHeader = activeTab === 'progress' && showProgressTab;

    // 授業日が未定の行があれば、その右に並べる（1 行にして、座席の場所を狭くしない）。
    const makeTodayButton =
        canMakeToday && !compactHeader ? (
            <MakeTodayButton
                classroom={selectedClassroom}
                dataTestId="classroom-detail-make-today"
                disabled={isLoading}
                group={group}
                today={today}
                variant="secondary"
            />
        ) : null;

    const handleDownloadProgressCsv = useCallback(() => {
        if (!lessonCtx || !progressData) return;
        const now = Date.now();
        const rows = progressTableRows(members, rowsByMember, totalCount, lessonCtx, now);
        const names = lessonCtx.columns.map((c) => intl.formatMessage(c.challenge.name));
        const name = sanitizeEntryName(selectedClassroom.assignmentName || selectedClassroom.className);
        downloadCsv(buildLessonProgressCsv(rows, rowsByMember, lessonCtx, names, now), `進み具合_${name}.csv`);
    }, [lessonCtx, progressData, members, rowsByMember, totalCount, intl, selectedClassroom]);

    return (
        <div className={styles.detailLayout} data-testid="classroom-phase-teacher-detail">
            {/* The ⛶ screen covers the ✕ row: step aside while the row asks about the changes. */}
            {projection && !discardQuestion ? (
                <TeacherProjectionView
                    classroom={selectedClassroom}
                    group={group}
                    lessonStatus={lesson ? (progressError ? 'error' : progressData ? 'ready' : 'loading') : null}
                    lessonTiles={lessonTiles}
                    members={members}
                    submitsWork={submitsWork}
                    onClose={handleCloseProjection}
                />
            ) : null}
            {!noBackButton && (
                <button className={styles.backLink} data-testid="classroom-back" onClick={onBack}>
                    {'<'} <FormattedMessage defaultMessage="Back" description="Back button" id="gui.classroom.back" />
                </button>
            )}
            {/* 「✕ ＋ 見出し」の行（#2089・Google Classroom の編集の画面と同じ）: ✕ で［授業］へ戻る。
                課題名の欄・参加コード・［課題を保存］をこの 1 行にまとめ、1300×600 で本文を広くする。 */}
            <TeacherCloseRow
                closeLabel={intl.formatMessage(closeRowMessages.backToAssignments)}
                heading={
                    <div className={styles.nameCol}>
                        <label className={styles.assignmentNameLabel} htmlFor={nameInputId}>
                            <FormattedMessage
                                defaultMessage="Assignment Name"
                                description="Assignment name label in class detail"
                                id="gui.classroom.teacherDetail.assignmentNameLabel"
                            />
                            {': '}
                        </label>
                        <div className={styles.assignmentNameField}>
                            <input
                                className={styles.assignmentNameInput}
                                data-testid="classroom-detail-assignment-name"
                                id={nameInputId}
                                maxLength={50}
                                type="text"
                                value={editAssignmentName}
                                onBlur={handleAssignmentNameBlur}
                                onChange={handleAssignmentNameChange}
                                onFocus={handleAssignmentNameFocus}
                                onKeyDown={handleAssignmentNameKeyDown}
                            />
                            {nameFocused && (
                                <div
                                    className={styles.assignmentNameSaveHint}
                                    data-testid="classroom-detail-assignment-name-save-hint"
                                >
                                    <FormattedMessage
                                        defaultMessage="Press Enter or click outside the field to save"
                                        description="Shown under the assignment name field while it is focused: how the name is saved"
                                        id="gui.classroom.teacherDetail.assignmentNameSaveHint"
                                    />
                                </div>
                            )}
                        </div>
                        {nameSaveStatus === 'saved' && (
                            <span
                                className={styles.assignmentNameSaved}
                                data-testid="classroom-detail-assignment-name-saved"
                                role="status"
                            >
                                {'✓ '}
                                <FormattedMessage
                                    defaultMessage="Saved"
                                    description="Shown next to the assignment name for a moment after it was saved"
                                    id="gui.classroom.teacherDetail.assignmentNameSaved"
                                />
                            </span>
                        )}
                        {nameSaveStatus === 'error' && (
                            <span
                                className={styles.assignmentNameSaveError}
                                data-testid="classroom-detail-assignment-name-save-error"
                                role="alert"
                            >
                                <FormattedMessage
                                    defaultMessage="Couldn't save"
                                    description="Shown next to the assignment name when saving it failed"
                                    id="gui.classroom.teacherDetail.assignmentNameSaveFailed"
                                />
                            </span>
                        )}
                    </div>
                }
                discardQuestion={discardQuestion}
                onClose={onClose}
            >
                <div className={styles.joinCodeCard}>
                    <span className={styles.joinCodeCodePart}>
                        <span className={styles.joinCodeLabel}>
                            <FormattedMessage
                                defaultMessage="Join Code"
                                description="Join code label"
                                id="gui.classroom.joinCode.label"
                            />
                            {': '}
                        </span>
                        <span className={styles.joinCodeValue} data-testid="classroom-detail-join-code">
                            {selectedClassroom.joinCode.toLowerCase()}
                        </span>
                    </span>
                    {/* 全画面表示: アイコンの横に「全画面」の文字（#1924 C11） */}
                    <button
                        className={styles.joinCodeAction}
                        data-testid="classroom-detail-expand-code"
                        title={intl.formatMessage({
                            id: 'gui.classroom.joinCode.fullscreen',
                            defaultMessage: 'Show fullscreen',
                            description: 'Fullscreen the join code',
                        })}
                        type="button"
                        onClick={handleProject}
                    >
                        <span aria-hidden="true" className={styles.joinCodeIcon}>
                            {'⛶'}
                        </span>
                        {intl.formatMessage(classroomIconMessages.fullscreen)}
                    </button>
                    {/* 招待リンクをコピー: アイコンのみ。クリックすると
                                    アイコンがチェックに変わり、コピー完了を示す。 */}
                    <button
                        className={classNames(styles.joinCodeAction, {
                            [styles.joinCodeActionCopied]: inviteCopied,
                        })}
                        data-testid="classroom-detail-copy-link"
                        title={intl.formatMessage(
                            inviteCopied
                                ? {
                                      id: 'gui.classroom.codeDisplay.copied',
                                      defaultMessage: 'Copied',
                                      description: 'Confirmation after copying invite link',
                                  }
                                : {
                                      id: 'gui.classroom.codeDisplay.copyLink',
                                      defaultMessage: 'Copy invite link',
                                      description: 'Button to copy classroom invite link',
                                  },
                        )}
                        type="button"
                        onClick={handleCopyInvite}
                    >
                        {inviteCopied ? (
                            <svg
                                className={styles.joinCodeIcon}
                                fill="none"
                                height="15"
                                stroke="currentColor"
                                strokeWidth="2.5"
                                viewBox="0 0 24 24"
                                width="15"
                            >
                                <path d="M20 6L9 17l-5-5" />
                            </svg>
                        ) : (
                            <svg
                                className={styles.joinCodeIcon}
                                fill="none"
                                height="15"
                                stroke="currentColor"
                                strokeWidth="2"
                                viewBox="0 0 24 24"
                                width="15"
                            >
                                <rect height="13" rx="2" ry="2" width="13" x="9" y="9" />
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                        )}
                    </button>
                    {/* Google Classroom linkage lives on the class
                                    (group), so an assignment posts to the group's
                                    course even without its own courseId. ボタンは
                                    幅に関わらず "[アイコン]に共有" の短縮表示で固定。 */}
                    {(selectedClassroom.googleClassroomCourseId || (group && group.googleClassroomCourseId)) &&
                        (selectedClassroom.googleClassroomAlternateLink ? (
                            <a
                                className={classNames(styles.joinCodeAction, styles.joinCodeActionGc)}
                                data-testid="classroom-view-assignment"
                                href={selectedClassroom.googleClassroomAlternateLink}
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                <img alt="" className={styles.gcImportIcon} src={googleClassroomIcon} />
                                <span className={styles.joinCodeGcLabel}>
                                    <FormattedMessage
                                        defaultMessage="Open"
                                        description="Short label (icon shows Google Classroom) to open the assignment"
                                        id="gui.classroom.joinCode.openInGcShort"
                                    />
                                </span>
                                <ExternalLinkIcon />
                            </a>
                        ) : (
                            <button
                                className={classNames(styles.joinCodeAction, styles.joinCodeActionGc)}
                                data-testid="classroom-post-assignment"
                                disabled={gcShareBlocked}
                                title={gcShareBlockedText || null}
                                type="button"
                                onClick={onShowPostAssignment}
                            >
                                <img alt="" className={styles.gcImportIcon} src={googleClassroomIcon} />
                                <span className={styles.joinCodeGcLabel}>
                                    <FormattedMessage
                                        defaultMessage="Share join code"
                                        description="Short label (icon shows Google Classroom) to share the join code"
                                        id="gui.classroom.joinCode.shareToGcShort"
                                    />
                                </span>
                            </button>
                        ))}
                    {/* 共有できない理由（GC コースの教師ではない共同担当）
                                をボタンの近くに出す。本当に GC の共同教師である
                                先生だけが「確認する」で自分で解除できる。#1184 */}
                    {gcShareBlocked && (
                        <div className={styles.joinCodeGcBlockedNote} data-testid="classroom-post-assignment-blocked">
                            {gcShareBlockedText}
                            {gcCanVerify && (
                                <button
                                    className={styles.joinCodeGcVerifyButton}
                                    data-testid="classroom-post-assignment-verify"
                                    disabled={isVerifyingGoogleCourseAccess}
                                    type="button"
                                    onClick={handleVerifyGcAccess}
                                >
                                    {isVerifyingGoogleCourseAccess ? (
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
                            )}
                        </div>
                    )}
                </div>
                {activeTab === 'description' && assignmentEditor ? (
                    <button
                        className={styles.primaryButton}
                        data-testid="classroom-assignment-save"
                        disabled={descEditor.isSaving}
                        onClick={handleDescSave}
                    >
                        {descEditor.isSaving ? (
                            <Spinner className={styles.buttonSpinner} small />
                        ) : (
                            <FormattedMessage
                                defaultMessage="Save Assignment"
                                description="Assignment editor: save"
                                id="gui.classroom.assignmentEditor.save"
                            />
                        )}
                    </button>
                ) : null}
            </TeacherCloseRow>
            {/* ［説明］: the area under the ✕ row is the one frame that scrolls (#3434). */}
            <div
                className={classNames(
                    styles.detailTwoPaneLayout,
                    activeTab === 'description' && assignmentEditor && styles.detailSingleScroll,
                )}
                data-testid="classroom-detail-two-pane"
            >
                {/* Left pane */}
                <div className={styles.detailLeftPane}>
                    {lessonDateUndecided && onUpdateAssignmentMeta ? (
                        <div className={styles.detailLessonDate} data-testid="classroom-detail-lesson-date-undecided">
                            <span className={styles.boardRowMeta}>
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Lesson date"
                                        description="Label of the lesson date on an assignment row"
                                        id="gui.classroom.board.lessonDateLabel"
                                    />
                                </span>
                                <FormattedMessage
                                    defaultMessage="Undecided"
                                    description="Lesson date of an assignment row whose lesson date is not decided yet (#3470)"
                                    id="gui.classroom.board.lessonDateUndecided"
                                />
                            </span>
                            <ClassroomButton
                                dataTestId="classroom-detail-lesson-date-today"
                                disabled={isLoading}
                                variant="secondary"
                                onClick={handleLessonDateToday}
                            >
                                <FormattedMessage
                                    defaultMessage="Set to today"
                                    description="Button on the assignment screen that sets an undecided lesson date to today (#3470)"
                                    id="gui.classroom.teacherDetail.lessonDateToday"
                                />
                            </ClassroomButton>
                            <label className={styles.boardRowMeta}>
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Pick a date"
                                        description="Label of the date field next to [Set to today] on the assignment screen (#3470)"
                                        id="gui.classroom.teacherDetail.lessonDatePick"
                                    />
                                </span>
                                <input
                                    className={styles.boardRowDate}
                                    data-testid="classroom-detail-lesson-date-input"
                                    disabled={isLoading}
                                    type="date"
                                    value=""
                                    onChange={handleLessonDatePick}
                                />
                            </label>
                            {makeTodayButton}
                        </div>
                    ) : null}
                    {makeTodayButton && !(lessonDateUndecided && onUpdateAssignmentMeta) ? (
                        <div className={styles.detailLessonDate}>{makeTodayButton}</div>
                    ) : null}
                    {showTodayPost ? (
                        <TodayPostStatus
                            classroom={selectedClassroom}
                            disabled={isLoading}
                            group={group}
                            today={today}
                        />
                    ) : null}
                    {/* 保存期限（#1303 D1・R4）: ふだんは灰色の小さな 1 行。
                                残り 7 日以内のときだけ赤い警告と「全作品ダウンロード」を
                                日付の右に出す（課題一覧の行と同じ扱い）。期限が切れたら
                                赤にせず、灰色の地と砂時計の 1 行にする（#4059）。狭い幅では
                                「ダウンロードして保存してください」を省略する。 */}
                    {selectedClassroom.expiresAt && (!compactHeader || retentionUrgent) && (
                        <div
                            className={classNames(styles.expiresAtText, {
                                [styles.expiresAtWarning]: retentionUrgent && !retentionExpired,
                                [styles.expiresAtExpired]: retentionExpired,
                            })}
                            data-expiry={retentionExpired ? 'expired' : retentionUrgent ? 'near' : null}
                            data-testid="classroom-detail-expires-at"
                        >
                            {retentionExpired ? null : (
                                <span className={styles.expiresAtDate}>
                                    <FormattedMessage
                                        defaultMessage="Kept until {date}"
                                        description="Retention deadline in assignment detail"
                                        id="gui.classroom.teacherDetail.expiresAt"
                                        values={{ date: expiresAtLabel }}
                                    />
                                </span>
                            )}
                            {retentionUrgent && (
                                <span className={styles.expiresAtAlert} data-testid="classroom-retention-banner">
                                    <span className={styles.retentionLead}>
                                        {retentionExpired ? (
                                            <span className={styles.retentionLeadHourglass}>
                                                <HourglassIcon />
                                            </span>
                                        ) : (
                                            <span className={styles.retentionLeadMark}>{'⚠'}</span>
                                        )}
                                        <span className={styles.retentionLeadText}>
                                            {retentionExpired ? (
                                                <FormattedMessage
                                                    defaultMessage="Past retention date ({date}). It will be deleted automatically soon."
                                                    description="Line in assignment detail whose retention date has passed (#4059)"
                                                    id="gui.classroom.teacherDetail.retentionExpiredInline"
                                                    values={{ date: expiresAtLabel }}
                                                />
                                            ) : (
                                                <FormattedMessage
                                                    defaultMessage={
                                                        'Once the deadline passes, this assignment ' +
                                                        'and its submissions are deleted automatically.'
                                                    }
                                                    description="Inline retention warning next to the deadline"
                                                    id="gui.classroom.teacherDetail.retentionInline"
                                                />
                                            )}
                                        </span>
                                    </span>
                                    <span className={styles.expiresAtHint}>
                                        <FormattedMessage
                                            defaultMessage="Download them to keep a copy."
                                            description="Retention hint omitted on narrow widths"
                                            id="gui.classroom.teacherDetail.retentionInlineHint"
                                        />
                                    </span>
                                    {/* 先生の提出の一覧は ttl で絞らないので、行が消えるまではダウンロードできる（#4043）。 */}
                                    <button
                                        className={styles.expiresAtDownload}
                                        data-testid="classroom-retention-banner-download"
                                        disabled={isLoading || !!downloadProgress}
                                        type="button"
                                        onClick={onDownloadAll}
                                    >
                                        <FormattedMessage
                                            defaultMessage="Download All"
                                            description="Download all submissions button"
                                            id="gui.classroom.teacherDetail.downloadAll"
                                        />
                                    </button>
                                </span>
                            )}
                        </div>
                    )}

                    {/* 共有推奨バナー (#1106): 運営が「みんなの課題に
                                共有する価値がある」と判断した課題。公開は
                                CC BY 同意を伴う先生本人の共有フローのみ。
                                hasAssignment ゲートはボード行の共有ボタンと同じ
                                (中身が無いと共有 API がエラーになる — 推奨後に
                                先生が説明を空にしたケースもここで吸収)。 */}
                    {selectedClassroom.recommendedForSharing &&
                        selectedClassroom.hasAssignment &&
                        onOpenShareSuggestion && (
                            <div
                                className={styles.shareSuggestionBanner}
                                data-testid="classroom-share-suggestion-banner"
                            >
                                <span className={styles.shareSuggestionText}>
                                    <FormattedMessage
                                        defaultMessage="Why not share this assignment to みんなの課題? Operators picked it as worth sharing with teachers nationwide."
                                        description="Banner prompting the teacher to share an operator-recommended assignment (#1106)"
                                        id="gui.classroom.teacherDetail.shareSuggestion"
                                    />
                                </span>
                                <button
                                    className={styles.shareSuggestionButton}
                                    data-testid="classroom-share-suggestion-open"
                                    type="button"
                                    onClick={onOpenShareSuggestion}
                                >
                                    <FormattedMessage
                                        defaultMessage="Open the share form"
                                        description="Banner CTA that opens the existing share flow (#1106)"
                                        id="gui.classroom.teacherDetail.shareSuggestionOpen"
                                    />
                                </button>
                            </div>
                        )}

                    {/* Tabs: Description / Members (/ Progress). ［⛶ 映す］and ⋮ are
                        buttons, not tabs: same row, outside the tablist (#1958 Q3). */}
                    <div className={styles.classTabsRow}>
                        <div className={styles.tabList} role="tablist">
                            <ClassroomTab
                                dataTab="description"
                                dataTestId="classroom-tab-description"
                                selected={activeTab === 'description'}
                                onClick={handleTabClick}
                            >
                                <FormattedMessage
                                    defaultMessage="Description"
                                    description="Assignment description tab label"
                                    id="gui.classroom.teacherDetail.descriptionTab"
                                />
                            </ClassroomTab>
                            <ClassroomTab
                                dataTab="members"
                                dataTestId="classroom-tab-members"
                                selected={activeTab === 'members'}
                                onClick={handleTabClick}
                            >
                                <FormattedMessage
                                    defaultMessage="Members"
                                    description="Members list title"
                                    id="gui.classroom.members.title"
                                />
                            </ClassroomTab>
                            {showProgressTab && (
                                <ClassroomTab
                                    dataTab="progress"
                                    dataTestId="classroom-tab-progress"
                                    selected={activeTab === 'progress'}
                                    onClick={handleTabClick}
                                >
                                    <FormattedMessage
                                        defaultMessage="Progress"
                                        description="Tab of a lesson assignment: the seat × challenge progress table"
                                        id="gui.classroom.teacherDetail.progressTab"
                                    />
                                </ClassroomTab>
                            )}
                        </div>
                        {/* まれな操作は⋮の中（R2・#1303 D1）。ダウンロード中は
                                    メニューが閉じるので、進み具合は⋮の横に出す。 */}
                        <span className={classNames(styles.tabListEnd, styles.detailTabsMore)}>
                            <ClassroomButton
                                dataTestId="classroom-detail-project"
                                variant="text"
                                onClick={handleProject}
                            >
                                <span aria-hidden="true">{'⛶'}</span>
                                <FormattedMessage {...projectionMessages.open} />
                            </ClassroomButton>
                            {downloadProgress ? (
                                <span
                                    className={styles.detailDownloadProgress}
                                    data-testid="classroom-download-progress"
                                >
                                    {`${downloadProgress.current}/${downloadProgress.total}`}
                                </span>
                            ) : null}
                            <BoardMenu
                                alignRight
                                ariaLabel={intl.formatMessage({
                                    defaultMessage: 'More actions',
                                    description: 'Accessible name of the ⋮ menu of the assignment detail',
                                    id: 'gui.classroom.teacherDetail.moreMenu',
                                })}
                                buttonClassName={styles.boardKebab}
                                label="⋮"
                                testId="classroom-detail-more-menu"
                            >
                                {(close) => (
                                    <React.Fragment>
                                        {activeTab === 'progress' && lessonCtx && progressData ? (
                                            <BoardMenuItem
                                                close={close}
                                                testId="classroom-lesson-progress-csv"
                                                onSelect={handleDownloadProgressCsv}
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
                                            disabled={isLoading || !!downloadProgress}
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
                                            disabled={isLoading}
                                            testId="classroom-delete-classroom"
                                            onSelect={handleDeleteClick}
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
                        </span>
                        {/* 共有導線はボード（課題一覧）の各行「共有」に一本化した
                                    （#1109）。課題詳細タブ行の共有ボタンは廃止。 */}
                    </div>

                    {/* Description tab: the student-facing pages editor.
                                Changes reach students only on save. */}
                    {activeTab === 'description' && assignmentEditor && (
                        <TeacherAssignmentEditor
                            editorPages={descEditor.editorPages}
                            error={null}
                            errorTitle={null}
                            hasExistingStarter={descEditor.hasExistingStarter}
                            isSaving={descEditor.isSaving}
                            savedSettings={descEditor.savedSettings}
                            starterMode={descEditor.starterMode}
                            starterSource={descEditor.starterSource}
                            peerView={descEditor.peerView || 'none'}
                            meshGroupLimit={descEditor.meshGroupLimit}
                            lessonDraft={descEditor.lessonDraft || null}
                            savedLesson={descEditor.savedLesson || null}
                            standard={descEditor.standard || null}
                            descriptionQuestion={!!descEditor.descriptionQuestion}
                            lessonPanelAutoOpen={!!descEditor.lessonPanelAutoOpen}
                            onAnswerDescriptionQuestion={handleDescAnswerDescriptionQuestion}
                            starterDescribe={descEditor.starterDescribe}
                            onCancelDescribeFromStarter={handleDescCancelDescribeFromStarter}
                            onDescribeFromStarter={handleDescDescribeFromStarter}
                            onChangeLesson={handleDescChangeLesson}
                            onLessonPanelAutoOpened={handleDescLessonPanelAutoOpened}
                            onLessonPanelClose={handleDescLessonPanelClose}
                            onAddPage={handleDescAddPage}
                            onAttachPageImage={handleDescAttachPageImage}
                            onChangePageText={handleDescChangePageText}
                            onMovePage={handleDescMovePage}
                            onRemovePage={handleDescRemovePage}
                            onRemovePageImage={handleDescRemovePageImage}
                            onChangePeerView={handleDescChangePeerView}
                            onChangeMeshGroupLimit={handleDescChangeMeshGroupLimit}
                            onRemoveStarter={handleDescRemoveStarter}
                            onUseCurrentProject={handleDescUseCurrentProject}
                            onUseFile={handleDescUseFile}
                        />
                    )}

                    {/* Members tab: legend + count/refresh + seat grid */}
                    {activeTab === 'members' && (
                        <React.Fragment>
                            <div className={styles.membersHeader}>
                                <div className={styles.membersLegends}>
                                    {/* 座席の色の意味（R5・#1303 D2）。アイコンの凡例より先に出す。
                                                レッスンの課題では色は進み具合（#1602）。 */}
                                    {lessonTiles ? (
                                        <SeatColorLegend
                                            items={LESSON_SEAT_COLOR_ITEMS}
                                            testId="classroom-lesson-seat-legend"
                                        >
                                            <span className={styles.statusLegendItem}>
                                                <span className={styles.lessonSeatStuckLegend}>{'!'}</span>
                                                {intl.formatMessage(lessonSeatMessages.stuck)}
                                            </span>
                                        </SeatColorLegend>
                                    ) : (
                                        <SeatColorLegend
                                            items={MEMBER_SEAT_COLOR_ITEMS}
                                            testId="classroom-seat-color-legend"
                                        />
                                    )}
                                    <ClassroomStatusLegend
                                        className={styles.membersLegend}
                                        statuses={
                                            lessonTiles
                                                ? submitsWork
                                                    ? LESSON_SUBMIT_LEGEND_STATUSES
                                                    : LESSON_LEGEND_STATUSES
                                                : MEMBER_LEGEND_STATUSES
                                        }
                                    />
                                </div>
                                <div className={styles.membersHeaderRight}>
                                    {lessonSummary ? (
                                        <span
                                            className={styles.lessonClearedSummary}
                                            data-testid="classroom-lesson-cleared-summary"
                                        >
                                            {intl.formatMessage(lessonSeatMessages.clearedSummary, {
                                                cleared: lessonSummary.cleared,
                                                joined: lessonSummary.joined,
                                            })}
                                        </span>
                                    ) : null}
                                    <span className={styles.membersCount} data-testid="classroom-members-count">
                                        {joinedCount}
                                        {' / '}
                                        {totalCount}
                                    </span>
                                    <button
                                        aria-label={intl.formatMessage(classroomIconMessages.refresh)}
                                        className={styles.refreshButton}
                                        data-testid="classroom-refresh"
                                        disabled={isLoading}
                                        title={intl.formatMessage(classroomIconMessages.refresh)}
                                        onClick={onRefresh}
                                    >
                                        {'↻'}
                                    </button>
                                </div>
                            </div>
                            {progressError ? (
                                <p
                                    className={styles.lessonProgressNotice}
                                    data-testid="classroom-lesson-progress-error"
                                >
                                    {intl.formatMessage(lessonSeatMessages.loadError)}
                                </p>
                            ) : null}
                            {progressLoading ? (
                                <p
                                    className={styles.lessonProgressNotice}
                                    data-testid="classroom-lesson-progress-loading"
                                >
                                    {intl.formatMessage(lessonSeatMessages.loading)}
                                </p>
                            ) : (
                                <div className={styles.membersGrid} data-testid="classroom-members-grid">
                                    {Array.from({ length: totalCount }, (_, i) => {
                                        const seatNum = i + 1;
                                        const memberId = `seat-${String(seatNum).padStart(2, '0')}`;
                                        const member = memberMap[memberId];
                                        const isSelected = selectedMember === memberId;
                                        const seated = member && isSeated(member);
                                        const tile = lessonTiles ? lessonTiles[i] : null;
                                        const seatColor = memberSeatColorKind(member);
                                        const cellColorClass = tile
                                            ? classNames(styles.lessonSeat, styles[LESSON_TILE_CLASSES[tile.state]])
                                            : seatColorClass(styles, 'memberCell', seatColor);
                                        const cellClass = classNames(
                                            styles.memberCell,
                                            cellColorClass,
                                            isSelected && styles.memberCellSelected,
                                            seated && styles.memberCellSeated,
                                        );
                                        const seatKickRequests =
                                            (kickRequestsBySeat && kickRequestsBySeat[seatNum]) || [];
                                        return (
                                            <button
                                                className={cellClass}
                                                data-lesson-state={tile ? tile.state : null}
                                                data-member-id={memberId}
                                                data-seat-color={tile ? null : seatColor}
                                                data-testid={`classroom-member-${memberId}`}
                                                key={memberId}
                                                onClick={handleCellClick}
                                            >
                                                {tile ? (
                                                    <LessonSeatTile
                                                        presence={getPresenceStatus(member, seated)}
                                                        seatNumber={seatNum}
                                                        submission={submitsWork ? getSubmissionStatus(member) : null}
                                                        tile={tile}
                                                    />
                                                ) : (
                                                    <React.Fragment>
                                                        <span className={styles.memberCellNumber}>{seatNum}</span>
                                                        <ClassroomStatusIcons
                                                            className={styles.memberCellIcons}
                                                            presence={getPresenceStatus(member, seated)}
                                                            size={10}
                                                            submission={getSubmissionStatus(member)}
                                                        />
                                                    </React.Fragment>
                                                )}
                                                {seatKickRequests.length > 0 && (
                                                    <span
                                                        className={styles.seatKickRequestBadge}
                                                        data-testid={`classroom-seat-kick-request-${seatNum}`}
                                                    >
                                                        <ClassroomStatusIcon size={14} status="kickRequested" />
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </React.Fragment>
                    )}

                    {/* Progress tab (#1602): seat × challenge table of a lesson assignment. */}
                    {activeTab === 'progress' && showProgressTab && (
                        <TeacherLessonProgress
                            ctx={lessonCtx}
                            status={progressLoading ? 'loading' : progressError ? 'error' : 'ready'}
                            members={members}
                            now={progressNow}
                            rowsByMember={rowsByMember}
                            selectedMember={selectedMember}
                            studentCount={totalCount}
                            onSelectSeat={onSelectMember}
                        />
                    )}

                    {/* Archive confirmation (soft-delete, restorable — issue #1051).
                                The action itself is in the ⋮ menu (#1303 D1).
                                data-testids keep the historical "delete" names for E2E stability. */}
                    {(error || showDeleteConfirm) && (
                        <div
                            className={styles.detailFooter}
                            data-testid="classroom-detail-footer"
                            ref={deleteConfirmRef}
                        >
                            <ErrorDisplay
                                actionLabel={errorActionLabel}
                                error={error}
                                errorTitle={errorTitle}
                                onAction={errorActionHandler}
                            />
                            {showDeleteConfirm ? (
                                <div className={classNames(styles.confirmNote, styles.deleteConfirmBox)}>
                                    <div className={styles.deleteConfirmMessage}>
                                        <FormattedMessage
                                            defaultMessage="Archive this assignment? It disappears from the board and from the students' look-back, but you can restore it anytime from the archived assignments section."
                                            description="Archive assignment confirmation message"
                                            id="gui.classroom.teacherDetail.archiveConfirm"
                                        />
                                    </div>
                                    <div className={styles.buttonRow}>
                                        <button
                                            className={styles.secondaryButton}
                                            data-testid="classroom-delete-cancel"
                                            onClick={handleDeleteCancel}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Cancel"
                                                description="Cancel archiving the assignment"
                                                id="gui.classroom.teacherDetail.archiveCancel"
                                            />
                                        </button>
                                        {/* 戻せる操作なので赤にしない（R4・#1923 C2）。 */}
                                        <button
                                            className={styles.primaryButton}
                                            data-testid="classroom-delete-confirm"
                                            onClick={handleDeleteConfirm}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Archive"
                                                description="Confirm archive assignment button"
                                                id="gui.classroom.teacherDetail.archive"
                                            />
                                        </button>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    )}
                </div>

                {/* Right pane - member detail */}
                <div className={styles.detailRightPane}>
                    {activeTab === 'description' && assignmentEditor ? (
                        <div className={styles.assignmentPreview} data-testid="classroom-description-preview">
                            {(() => {
                                const pages = descEditor.editorPages || [];
                                // E3 (#1303): nothing written yet → one line, not an empty box.
                                if (isAssignmentPreviewEmpty(pages)) {
                                    return (
                                        <p
                                            className={styles.assignmentPreviewEmpty}
                                            data-testid="classroom-description-preview-empty"
                                        >
                                            <FormattedMessage
                                                defaultMessage="Write a page and it shows up here"
                                                description="Student-view preview while no page has text or an image"
                                                id="gui.classroom.teacherDetail.previewEmpty"
                                            />
                                        </p>
                                    );
                                }
                                const index = Math.min(previewPage, Math.max(0, pages.length - 1));
                                const goalLesson = lessonForStart(descEditor.lessonDraft, descEditor.savedLesson);
                                const page = pages[index];
                                return (
                                    <React.Fragment>
                                        {/* Pager on top so it is visible without scrolling
                                                    past a tall preview (review round 3). */}
                                        <div className={styles.assignmentPreviewHeader}>
                                            <div className={styles.assignmentPreviewTitle}>
                                                <FormattedMessage
                                                    defaultMessage="Student view preview"
                                                    description="Title of the student-view preview pane"
                                                    id="gui.classroom.teacherDetail.previewTitle"
                                                />
                                            </div>
                                            {pages.length > 1 ? (
                                                <div className={styles.assignmentPreviewPager}>
                                                    <button
                                                        data-testid="classroom-description-preview-prev"
                                                        disabled={index === 0}
                                                        type="button"
                                                        onClick={handlePreviewPrev}
                                                    >
                                                        {'←'}
                                                    </button>
                                                    <span>{`${index + 1} / ${pages.length}`}</span>
                                                    <button
                                                        data-testid="classroom-description-preview-next"
                                                        disabled={index >= pages.length - 1}
                                                        type="button"
                                                        onClick={handlePreviewNext}
                                                    >
                                                        {'→'}
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                        <div
                                            className={styles.assignmentPreviewBody}
                                            data-testid="classroom-description-preview-body"
                                        >
                                            {/* Image above text — matches the student panel. */}
                                            {page && (page.previewUrl || page.imageUrl) ? (
                                                <img
                                                    alt=""
                                                    className={styles.assignmentPreviewImage}
                                                    src={page.previewUrl || page.imageUrl}
                                                />
                                            ) : null}
                                            <AssignmentPageText
                                                className={styles.assignmentPreviewText}
                                                dataTestId="classroom-description-preview-text"
                                                standardLinks
                                                text={page ? page.text : ''}
                                            />
                                        </div>
                                        {/* How the student starts on join (#1202). */}
                                        <div
                                            className={styles.assignmentPreviewStart}
                                            data-testid="classroom-description-preview-start"
                                        >
                                            {(() => {
                                                // Same decision as the hint above the pages (#4685).
                                                const startKind = assignmentStartKind({
                                                    hasStarter: canDescribeFromStarter(descEditor.starterMode),
                                                    lesson: descEditor.lessonDraft,
                                                    savedLesson: descEditor.savedLesson,
                                                });
                                                if (startKind === 'lessonWithStarter') {
                                                    return (
                                                        <FormattedMessage
                                                            defaultMessage={
                                                                'On join: students open the lesson list with the "Start" button (the starter is under "Other ways to start")'
                                                            }
                                                            description="Student-view preview: the assignment has a lesson and a starter"
                                                            id="gui.classroom.teacherDetail.previewStartLessonStarter"
                                                        />
                                                    );
                                                }
                                                if (startKind === 'lesson') {
                                                    return (
                                                        <FormattedMessage
                                                            defaultMessage={
                                                                'On join: students open the lesson list with the "Start" button'
                                                            }
                                                            description="Student-view preview: the assignment has a lesson"
                                                            id="gui.classroom.teacherDetail.previewStartLesson"
                                                        />
                                                    );
                                                }
                                                if (startKind === 'starter') {
                                                    return (
                                                        <FormattedMessage
                                                            defaultMessage="On join: students start from the starter with a button (students with an earlier submission choose where to start)"
                                                            description="Student-view preview: the assignment has a starter"
                                                            id="gui.classroom.teacherDetail.previewStartStarter"
                                                        />
                                                    );
                                                }
                                                return (
                                                    <FormattedMessage
                                                        defaultMessage="On join: students start with the open project (students with an earlier submission choose where to start)"
                                                        description="Student-view preview: the assignment has no starter"
                                                        id="gui.classroom.teacherDetail.previewStartNone"
                                                    />
                                                );
                                            })()}
                                        </div>
                                        {/* #3037: the teacher-only materials of the standard assignment
                                                    are not in the pages, so students never see them. */}
                                        {descEditor.standard &&
                                        standardTeacherFiles(descEditor.standard.assignment).length > 0 ? (
                                            <div
                                                className={styles.assignmentPreviewStart}
                                                data-testid="classroom-description-preview-teacher-files"
                                            >
                                                <FormattedMessage
                                                    defaultMessage="The teacher-only materials of the standard assignment are not shown to students."
                                                    description="Student-view preview: the teacher-only materials of the standard assignment are left out (#3037)"
                                                    id="gui.classroom.teacherDetail.previewTeacherFiles"
                                                />
                                            </div>
                                        ) : null}
                                        {/* The goal card students see on the last page of a lesson
                                                    assignment: how many challenges to clear (★ = required).
                                                    Same lesson as the start sentences (#4697). */}
                                        {goalLesson && goalLesson.challengeIds.length > 0 ? (
                                            <div
                                                className={styles.assignmentPreviewStart}
                                                data-testid="classroom-description-preview-lesson"
                                            >
                                                {/* #4211: in the student's own language (ja-Hira stays
                                                    ja-Hira even though the teacher's screen is ja). */}
                                                <ClassroomStudentIntl>
                                                    <StudentAssignmentGoal
                                                        dataTestId="classroom-description-preview-goal"
                                                        lesson={goalLesson}
                                                    />
                                                </ClassroomStudentIntl>
                                            </div>
                                        ) : null}
                                    </React.Fragment>
                                );
                            })()}
                        </div>
                    ) : (
                        <TeacherMemberDetail
                            assignmentName={selectedClassroom.assignmentName || selectedClassroom.className}
                            isLoading={isLoading}
                            kickRequestsForSelectedSeat={(() => {
                                if (!selectedMember || !kickRequestsBySeat) return [];
                                const match = selectedMember.match(/^seat-(\d+)$/);
                                if (!match) return [];
                                return kickRequestsBySeat[parseInt(match[1], 10)] || [];
                            })()}
                            lessonDetail={lessonDetail}
                            lessonNow={progressNow}
                            commentDrafts={memberCommentDrafts}
                            memberMap={memberMap}
                            members={members}
                            messagesByLocale={messagesByLocale}
                            selectedMember={selectedMember}
                            showSubmission={!lessonCtx || submitsWork}
                            showWorkList={activeTab === 'members' && collectsWork}
                            onApproveKickRequest={onApproveKickRequest}
                            replacedSubmissionIds={replacedSubmissionIds}
                            returnDrafts={memberReturnDrafts}
                            onChangeCommentDraft={onChangeMemberCommentDraft}
                            onChangeResubmit={onChangeMemberResubmit}
                            onDeleteMember={onDeleteMember}
                            onOpenSubmission={onOpenSubmission}
                            onRejectKickRequest={onRejectKickRequest}
                            onReturnSubmission={onReturnSubmission}
                            onSelectMember={onSelectMember}
                            onSetHiddenFromPeers={onSetHiddenFromPeers}
                            onShowNewSubmission={onRefresh}
                        />
                    )}
                </div>
            </div>
        </div>
    );
};

TeacherClassDetail.propTypes = {
    downloadProgress: PropTypes.shape({
        current: PropTypes.number,
        total: PropTypes.number,
    }),
    error: PropTypes.string,
    errorActionLabel: PropTypes.string,
    errorActionHandler: PropTypes.func,
    errorTitle: PropTypes.string,
    isLoading: PropTypes.bool,
    members: PropTypes.arrayOf(PropTypes.object).isRequired,
    messagesByLocale: PropTypes.objectOf(PropTypes.object),
    noBackButton: PropTypes.bool,
    onBack: PropTypes.func,
    onCopyInviteLink: PropTypes.func.isRequired,
    onDeleteClassroom: PropTypes.func.isRequired,
    onDeleteMember: PropTypes.func.isRequired,
    onDownloadAll: PropTypes.func.isRequired,
    onOpenSubmission: PropTypes.func.isRequired,
    onRefresh: PropTypes.func.isRequired,
    onReturnSubmission: PropTypes.func.isRequired,
    onSetHiddenFromPeers: PropTypes.func,
    onSelectMember: PropTypes.func.isRequired,
    onShowPostAssignment: PropTypes.func,
    onUpdateAssignmentName: PropTypes.func,
    onUpdateAssignmentMeta: PropTypes.func,
    kickRequestsBySeat: PropTypes.object,
    // GET lesson-progress of the selected assignment (+ its classroomId), #1602
    lessonProgress: PropTypes.shape({
        classroomId: PropTypes.string,
        lesson: PropTypes.object,
        progress: PropTypes.arrayOf(PropTypes.object),
    }),
    onApproveKickRequest: PropTypes.func,
    onRejectKickRequest: PropTypes.func,
    onDetailTabChange: PropTypes.func,
    /** The tab the teacher is on, kept by the container: a detail mounted again opens on it (#1990). */
    currentTab: PropTypes.oneOf(['members', 'description', 'progress']),
    /** memberId → comment typed and kept by the container (#1990). */
    memberCommentDrafts: PropTypes.objectOf(PropTypes.string),
    onChangeMemberCommentDraft: PropTypes.func,
    memberReturnDrafts: PropTypes.object,
    onChangeMemberResubmit: PropTypes.func,
    replacedSubmissionIds: PropTypes.arrayOf(PropTypes.string),
    detailEntry: PropTypes.shape({
        tab: PropTypes.oneOf(['members', 'description', 'progress']),
        seq: PropTypes.number,
        /** Open on the［⛶ 映す］screen (the stream's［⛶ 全画面で映す］); used once. */
        project: PropTypes.bool,
    }),
    /** Back to the class (the stream): closing the［⛶ 映す］screen opened from the stream. */
    onBackToBoard: PropTypes.func,
    /** ✕ of the「✕ ＋ 課題名」row (#2089): back to［授業］. Without it, no ✕. */
    onClose: PropTypes.func,
    /** Asked in the ✕ row before leaving with changes not saved (TeacherCloseRow). */
    discardQuestion: PropTypes.shape({
        id: PropTypes.number.isRequired,
        onCancel: PropTypes.func.isRequired,
        onDiscard: PropTypes.func.isRequired,
    }),
    /** Called when `detailEntry.project` was used, so the container forgets it. */
    onProjectEntryUsed: PropTypes.func,
    onOpenShareSuggestion: PropTypes.func,
    assignmentEditor: PropTypes.object,
    group: PropTypes.object,
    today: todayShape,
    googleCourseAccess: PropTypes.shape({
        groupId: PropTypes.string,
        status: PropTypes.string,
        linkedByEmail: PropTypes.string,
        linkedByMe: PropTypes.bool,
        verifyFailed: PropTypes.bool,
    }),
    isVerifyingGoogleCourseAccess: PropTypes.bool,
    onVerifyGoogleCourseAccess: PropTypes.func,
    selectedClassroom: PropTypes.object.isRequired,
    selectedMember: PropTypes.string,
};

export default TeacherClassDetail;
