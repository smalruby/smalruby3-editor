/**
 * Teacher fullscreen class management modal.
 *
 * Separate from the student ClassroomModal. Renders a fullscreen overlay
 * with a sidebar (class list) and a main area that shows phase content.
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, useIntl, FormattedMessage } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { formatClassLabel } from '../../lib/classroom-class-label.js';
import { createEscapeLayers } from '../../lib/classroom-escape-layers.js';
import { isGoogleShareBlocked } from '../../lib/classroom-google-share.js';
import {
    describeFocus,
    findFocusTarget,
    isHideButton,
    leaveFocus,
    rememberFocus,
} from '../../lib/classroom-teacher-escape.js';
import ClassroomButton from '../classroom-modal/classroom-button.jsx';
import TeacherAssignmentBoard from '../classroom-modal/teacher-assignment-board.jsx';
import TeacherBreadcrumbs, {
    BreadcrumbSlotContext,
    breadcrumbMessages,
} from '../classroom-modal/teacher-breadcrumbs.jsx';
import TeacherClassDetail from '../classroom-modal/teacher-class-detail.jsx';
import TeacherClassList from '../classroom-modal/teacher-class-list.jsx';
import TeacherClassTabs from '../classroom-modal/teacher-class-tabs.jsx';
import TeacherEvaluation from '../classroom-modal/teacher-evaluation.jsx';
import TeacherPostAssignment from '../classroom-modal/teacher-post-assignment.jsx';
import { EscapeLayersContext } from '../classroom-modal/use-escape-layer.js';
import ClassroomTutorial from '../classroom-tutorial/classroom-tutorial.jsx';
import Spinner from '../spinner/spinner.jsx';
import styles from './classroom-teacher-modal.css';
import TeacherAvatarMenu from './teacher-avatar-menu.jsx';
import TeacherGoogleCoursesPhase from './teacher-google-courses-phase.jsx';
import TeacherHeader from './teacher-header.jsx';
import TeacherLoginPhase from './teacher-login-phase.jsx';
import TeacherLogoutConfirm from './teacher-logout-confirm.jsx';
import TeacherNotificationsList from './teacher-notifications-list.jsx';
import TeacherNotifications from './teacher-notifications.jsx';
import TeacherOpenWorkConfirm from './teacher-open-work-confirm.jsx';
import useEscapeToClose from './use-escape-to-close.js';

const messagesBreadcrumbs = defineMessages({
    assignments: {
        defaultMessage: 'Assignments',
        description: 'Breadcrumb link back to the assignment board',
        id: 'gui.classroom.breadcrumbs.assignments',
    },
    shareGc: {
        defaultMessage: 'Share to Google Classroom',
        description: 'Breadcrumb label of the Google Classroom share view',
        id: 'gui.classroom.breadcrumbs.shareGc',
    },
});

const messages = { title: breadcrumbMessages.top };

/**
 * The assignment chosen for「今日の授業」that the board of `groupId` starts from (#4268): only the
 * class it was chosen in gets it back.
 * @param {{groupId: ?string, chosenTodayId: ?string}} boardTab - the kept tab of the class
 * @param {?string} groupId - the class shown
 * @returns {?string} the chosen assignment's id, or null
 */
const keptChosenToday = (boardTab, groupId) =>
    (boardTab && boardTab.groupId === groupId && boardTab.chosenTodayId) || null;

/**
 * 共有ステップ (#1106 バナー CTA) を載せるボードのグループを選ぶ。
 * 優先順: この課題の所属グループ → 現在選択中 → 先頭のアクティブグループ。
 * @param {object} selectedClassroom - 対象の課題 (classroom summary)
 * @param {object|null} selectedGroup - 現在選択中のグループ
 * @param {Array<object>} groups - 先生の全グループ
 * @returns {object|null} 選ばれたグループ (無ければ null)
 */
export const pickShareSuggestionGroup = (selectedClassroom, selectedGroup, groups) =>
    (groups || []).find((g) => g.groupId === selectedClassroom?.groupId) ||
    selectedGroup ||
    (groups || []).find((g) => g.status !== 'archived') ||
    null;

const ClassroomTeacherModal = ({
    boardRowMemory,
    boardTabMemoryRef,
    containerProps,
    focusMemoryRef,
    navPending,
    onClose,
    screenMemory,
}) => {
    const intl = useIntl();
    const {
        phase,
        classrooms,
        classroomsLoaded,
        archivedClassrooms,
        onRestoreClassroom,
        selectedClassroom,
        members,
        error,
        errorTitle,
        errorActionLabel,
        errorActionHandler,
        isLoading,
        selectedMember,
        downloadProgress,
        googleCourses,
        googleCourseAccess,
        isVerifyingGoogleCourseAccess,
        onVerifyGoogleCourseAccess,
        selectedGoogleCourse,
        googleSignInRef,
        googleButtonShown,
        onGoogleLogin,
        onMicrosoftLogin,
        isMicrosoftAuthAvailable,
        authProvider,
        lacksEmail,
        onTeacherLogout,
        onSelectClassroom,
        onBackToDashboard,
        onDeleteClassroom,
        onDeleteMember,
        onRefreshDetail,
        onSelectMember,
        onOpenSubmission,
        onReturnSubmission,
        onSetHiddenFromPeers,
        onDownloadAll,
        onDownloadClassAll,
        onCopyInviteLink,
        onShowPostAssignment,
        onBackToDetail,
        onPostAssignment,
        onShowGoogleCourses,
        onLoadGoogleCourses,
        onSelectGoogleCourse,
        onConfirmGoogleImport,
        onUpdateAssignmentName,
        kickRequestsBySeat,
        lessonProgress,
        onApproveKickRequest,
        onRejectKickRequest,
        assignmentEditorPages,
        assignmentStarterMode,
        assignmentStarterSource,
        assignmentHasExistingStarter,
        assignmentIsSaving,
        assignmentPeerView,
        assignmentMeshGroupLimit,
        assignmentSavedSettings,
        assignmentLessonDraft,
        assignmentSavedLesson,
        assignmentStandard,
        assignmentHasUnsavedChanges,
        onAssignmentAddPage,
        onAssignmentRemovePage,
        onAssignmentMovePage,
        onAssignmentChangePageText,
        onAssignmentAttachPageImage,
        onAssignmentRemovePageImage,
        onAssignmentUseCurrentProject,
        onAssignmentUseFile,
        onAssignmentRemoveStarter,
        onAssignmentChangePeerView,
        onAssignmentChangeMeshGroupLimit,
        onAssignmentChangeLesson,
        assignmentLessonPanelAutoOpen,
        assignmentDescriptionQuestion,
        onAssignmentLessonPanelClose,
        onAssignmentLessonPanelAutoOpened,
        onAssignmentAnswerDescriptionQuestion,
        assignmentStarterDescribe,
        onAssignmentDescribeFromStarter,
        onAssignmentCancelDescribeFromStarter,
        onAssignmentSave,
        groups,
        groupsLoaded,
        teacherEmail,
        selectedGroup,
        onSelectGroup,
        onShowClassList,
        onCreateClassWithAssignment,
        onUpdateGroupTopics,
        onUpdateAssignmentMeta,
        onLoadAssignmentSummary,
        onLoadGroupPresence,
        onCreateAssignmentInClass,
        onReuseAssignment,
        onCreateFromStandard,
        onDetailTabChange,
        detailTab,
        detailEntry,
        onProjectEntryUsed,
        onBackFromGroupManage,
        onCreateGroup,
        onUpdateGroup,
        onMakeTodayLesson,
        evaluation,
        shared,
        notificationsCenter,
        memberCommentDrafts,
        onChangeMemberCommentDraft,
        logoutConfirm,
        onConfirmLogout,
        onCancelLogout,
        openWorkConfirm,
        onConfirmOpenWork,
        onCancelOpenWork,
    } = containerProps;

    // 共有推奨バナー (#1106) の CTA: 共有ステップはボード内サブビュー
    // (= selectedGroup が必須) なので、必ずグループを選んでから開く。
    // 未グループの課題 (レガシー) や selectedGroup が無い経路でも、この課題の
    // 所属グループ → 現在のグループ → 先頭のアクティブグループの順で拾う
    // (#1110 レビューと同型の「phase を戻さず無反応」欠陥への対処)。
    const handleOpenShareSuggestion = useCallback(() => {
        if (!selectedClassroom || !shared) return;
        const group = pickShareSuggestionGroup(selectedClassroom, selectedGroup, groups);
        if (!group) return; // クラスが無い = 共有ステップを出す場所が無い
        onSelectGroup(group);
        shared.handleOpenShareFor(selectedClassroom);
    }, [selectedClassroom, selectedGroup, groups, shared, onSelectGroup]);

    // A class opens on［ストリーム］(B5). Coming back from an assignment of the
    // same class returns to the tab the teacher left (e.g.［授業］); another
    // class or the class list starts on the stream again.
    // `openId`: the assignment row to open once when the board mounts — the ✕ of the
    // assignment detail comes back to［授業］with that assignment's row open (#2089).
    // Hiding class management (Esc,「← エディタに戻る」) unmounts this screen, so the
    // tab is also kept in the container's ref and read back when it is shown again (#3232).
    // `chosenTodayId`: the assignment chosen with［ほかの課題にする］on the「今日の授業」card. Projecting
    // it (［⛶ 全画面で映す］) opens the assignment's screen and unmounts the board, so it is kept here
    // for the class, not in the board (#4268). Leaving the class or opening another forgets it.
    const [boardTab, setBoardTab] = useState(
        () =>
            (boardTabMemoryRef && boardTabMemoryRef.current) || {
                groupId: null,
                tab: 'stream',
                openId: null,
                chosenTodayId: null,
            },
    );
    useEffect(() => {
        if (boardTabMemoryRef) boardTabMemoryRef.current = boardTab;
    }, [boardTabMemoryRef, boardTab]);
    const selectedGroupId = selectedGroup ? selectedGroup.groupId : null;
    const selectedClassroomId = selectedClassroom ? selectedClassroom.classroomId : null;
    const handleCloseDetail = useCallback(() => {
        // Opened from a seat of［いまの様子］(#2989): back to that tab, not to［授業］.
        setBoardTab((prev) => {
            const chosenTodayId = keptChosenToday(prev, selectedGroupId);
            return prev.groupId === selectedGroupId && prev.tab === 'now'
                ? { groupId: selectedGroupId, tab: 'now', openId: null, chosenTodayId }
                : { groupId: selectedGroupId, tab: 'classwork', openId: selectedClassroomId, chosenTodayId };
        });
        onBackToDashboard();
    }, [selectedGroupId, selectedClassroomId, onBackToDashboard]);
    const handleBoardOpenRowUsed = useCallback(() => setBoardTab((prev) => ({ ...prev, openId: null })), []);
    const handleBoardTabChange = useCallback(
        (tab) =>
            setBoardTab((prev) => ({
                groupId: selectedGroupId,
                tab,
                openId: null,
                chosenTodayId: keptChosenToday(prev, selectedGroupId),
            })),
        [selectedGroupId],
    );
    // ［ほかの課題にする］on the「今日の授業」card (on the stream), or back to the suggestion (null).
    const handleChosenTodayChange = useCallback(
        (chosenTodayId) =>
            setBoardTab((prev) =>
                prev.groupId === selectedGroupId
                    ? { ...prev, chosenTodayId: chosenTodayId || null }
                    : { groupId: selectedGroupId, tab: 'stream', openId: null, chosenTodayId: chosenTodayId || null },
            ),
        [selectedGroupId],
    );
    // Leaving the class (the class list clears selectedGroup) forgets the tab. Another class
    // forgets the chosen assignment (the tab is already read only for the same class).
    useEffect(() => {
        if (selectedGroupId) {
            setBoardTab((prev) =>
                prev.chosenTodayId && prev.groupId !== selectedGroupId ? { ...prev, chosenTodayId: null } : prev,
            );
        } else {
            setBoardTab({ groupId: null, tab: 'stream', openId: null, chosenTodayId: null });
        }
    }, [selectedGroupId]);

    // Opening a class scopes the board to its assignments (GC style).
    const scopedClassrooms = selectedGroup
        ? classrooms.filter((c) => c.groupId === selectedGroup.groupId)
        : classrooms;
    const scopedArchivedClassrooms = selectedGroup
        ? (archivedClassrooms || []).filter((c) => c.groupId === selectedGroup.groupId)
        : archivedClassrooms || [];

    // パンくずでボードへ戻る crumb はクラス名（ボードは［ストリーム］［授業］のタブを持つ
    // クラスの画面）。クラスに属さない古い課題だけ従来の「課題一覧」。
    const classCrumbLabel = selectedGroup
        ? formatClassLabel(selectedGroup, intl)
        : intl.formatMessage(messagesBreadcrumbs.assignments);
    // The assignment's own name in the header path (#1956 Q12:「課題詳細」→ 課題名).
    const assignmentCrumbLabel = selectedClassroom
        ? selectedClassroom.assignmentName || selectedClassroom.className || ''
        : '';
    // The header path starts at 「クラス管理」, which always goes back to the class cards.
    const topCrumb = {
        label: intl.formatMessage(messages.title),
        onClick: onShowClassList,
        testId: 'classroom-breadcrumb-class-list',
    };

    // ［ストリーム］［授業］ from the grading screen: back to this class's board on that tab.
    // Leaving the grading screen asks first when work would be lost (#1948).
    const evalGroup = evaluation ? evaluation.evalGroup : null;
    const handleEvaluationTab = useCallback(
        (tab) => {
            if (!evaluation || !evalGroup) return;
            // ［採点］ again from an assignment's grading: back to the gradebook (#2424).
            if (tab === 'grading') {
                if (evaluation.handleShowGradebook) evaluation.handleShowGradebook();
                return;
            }
            evaluation.handleRequestLeave(() => {
                evaluation.handleBackFromEvaluation();
                setBoardTab((prev) => ({
                    groupId: evalGroup.groupId,
                    tab,
                    openId: null,
                    chosenTodayId: keptChosenToday(prev, evalGroup.groupId),
                }));
                onSelectGroup(evalGroup);
            }, 'leave');
        },
        [evaluation, evalGroup, onSelectGroup],
    );
    // The grading screen's cancel goes back to where it was opened (#1958 Q1): the class
    // when it was opened from the class's［採点］tab, the class cards from a card.
    const [gradingOpenedFrom, setGradingOpenedFrom] = useState('list');
    const handleShowGradingFromClass = useCallback(
        (group) => {
            setGradingOpenedFrom('class');
            evaluation.handleShowEvaluation(group);
        },
        [evaluation],
    );
    const handleShowGradingFromList = useCallback(
        (group) => {
            setGradingOpenedFrom('list');
            evaluation.handleShowEvaluation(group);
        },
        [evaluation],
    );
    const handleBackFromEvaluation = useCallback(() => {
        if (!evaluation) return;
        evaluation.handleBackFromEvaluation();
        if (gradingOpenedFrom === 'class' && evalGroup) onSelectGroup(evalGroup);
    }, [evaluation, gradingOpenedFrom, evalGroup, onSelectGroup]);
    const handleShowClassListFromEvaluation = useCallback(() => {
        if (evaluation) evaluation.handleBackFromEvaluation();
        onShowClassList();
    }, [evaluation, onShowClassList]);

    // The header's slot that the screens' paths are carried to (portal target).
    const [crumbSlot, setCrumbSlot] = useState(null);

    // After a link in the header path or the［採点］tab moves to another screen, the
    // pressed button is gone: put the focus on the new screen (main) instead of the
    // page (#1958 FYI1). When the button is still there (e.g. the grading screen asks
    // first), the focus stays where that screen put it.
    const mainRef = useRef(null);
    const handleNavClickCapture = useCallback((event) => {
        const button = event.target && event.target.closest ? event.target.closest('button') : null;
        if (!button) return;
        const isPathLink = !!button.closest('[data-testid="classroom-breadcrumbs"]');
        const isGradingTab = button.getAttribute('data-tab') === 'grading';
        if (!isPathLink && !isGradingTab) return;
        setTimeout(() => {
            if (button.isConnected && document.activeElement !== document.body) return;
            if (mainRef.current) mainRef.current.focus({ preventScroll: true });
        }, 0);
    }, []);

    // Hiding class management (#3220) remembers where the focus
    // was; showing it again from the teacher menu's「クラス管理に戻る」puts the focus
    // back there, or on the screen (main) when that element is gone (a dialog that
    // closed with it). A jump from the menu (navPending) goes to another screen: it
    // does not put the focus back. The root comes after react-modal opens (a second
    // render), and react-modal focuses its content then: the effect runs after that.
    const rootRef = useRef(null);
    const [rootEl, setRootEl] = useState(null);
    const setRoot = useCallback((el) => {
        rootRef.current = el;
        setRootEl(el);
    }, []);
    const [restoreFocusOnOpen] = useState(() => !navPending);
    // 「← エディタに戻る」takes the focus before it hides the screen (#3281): keep the
    // last element focused in the screen, so hiding with it remembers the same place
    // as Escape does (the row's ▼ the teacher was on). Where it was is kept too, for
    // when the element is gone by the time the button is pressed (a ⋮ menu's item).
    const lastFocusedRef = useRef(null);
    useEffect(() => {
        if (!rootEl) return;
        const handleFocusIn = (event) => {
            if (isHideButton(event.target)) return;
            lastFocusedRef.current = { element: event.target, memory: describeFocus(rootEl, event.target) };
        };
        rootEl.addEventListener('focusin', handleFocusIn);
        return () => rootEl.removeEventListener('focusin', handleFocusIn);
    }, [rootEl]);
    const handleHide = useCallback(() => {
        if (focusMemoryRef) {
            focusMemoryRef.current = rememberFocus(rootRef.current, document.activeElement, lastFocusedRef.current);
        }
        // A field that saves on blur keeps what was typed (as with「← エディタに戻る」).
        leaveFocus(rootRef.current, document.activeElement);
        onClose();
    }, [focusMemoryRef, onClose]);
    // Escape closes only the innermost part open over the screen, and does not hide
    // class management (#3484): the parts add themselves to this list while open.
    const [escapeLayers] = useState(createEscapeLayers);
    useEscapeToClose(rootRef, escapeLayers);
    useEffect(() => {
        if (!rootEl || !focusMemoryRef) return;
        const memory = focusMemoryRef.current;
        focusMemoryRef.current = null;
        if (!memory || !restoreFocusOnOpen) return;
        const target = findFocusTarget(rootEl, memory);
        if (target) target.focus({ preventScroll: true });
        if ((!target || document.activeElement !== target) && mainRef.current) {
            mainRef.current.focus({ preventScroll: true });
        }
        // Once, when the shown screen is there.
    }, [rootEl]);

    const renderMain = () => {
        if (phase === 'teacher-login') {
            return (
                <TeacherLoginPhase
                    error={error}
                    errorTitle={errorTitle}
                    googleButtonShown={googleButtonShown}
                    googleSignInRef={googleSignInRef}
                    isMicrosoftAuthAvailable={isMicrosoftAuthAvailable}
                    onGoogleLogin={onGoogleLogin}
                    onMicrosoftLogin={onMicrosoftLogin}
                />
            );
        }

        if (phase === 'teacher-notifications' && notificationsCenter) {
            return (
                <div className={styles.mainRelative}>
                    {/* ポリシー: ヘッダーの「クラス管理」でいつでもトップ
                        （クラス一覧）へ戻れる（#1111 レビュー）。 */}
                    <TeacherBreadcrumbs
                        items={[
                            {
                                label: intl.formatMessage(messages.title),
                                onClick: onShowClassList,
                                testId: 'classroom-breadcrumb-top',
                            },
                            {
                                label: intl.formatMessage({
                                    defaultMessage: 'Notifications',
                                    description: 'Breadcrumb label of the notification list page',
                                    id: 'gui.classroom.notifications.title',
                                }),
                            },
                        ]}
                    />
                    <TeacherNotificationsList
                        notifications={notificationsCenter.notifications}
                        onBack={onShowClassList}
                        onOpenLink={notificationsCenter.handleOpenLink}
                    />
                </div>
            );
        }

        if (phase === 'teacher-class-list') {
            return (
                <div className={styles.mainRelative}>
                    <TeacherClassList
                        classrooms={classrooms}
                        classroomsLoaded={classroomsLoaded !== false}
                        error={error}
                        errorTitle={errorTitle}
                        groups={groups || []}
                        groupsLoaded={groupsLoaded !== false}
                        isLoading={isLoading}
                        lacksEmail={lacksEmail}
                        onCreateClassWithAssignment={onCreateClassWithAssignment}
                        onOpenUngrouped={onSelectClassroom}
                        onSelectGroup={onSelectGroup}
                        onShowEvaluation={evaluation ? handleShowGradingFromList : null}
                        onShowGoogleCourses={authProvider === 'google' ? onShowGoogleCourses : null}
                        onUpdateGroup={onUpdateGroup}
                        screenMemory={screenMemory}
                    />
                </div>
            );
        }

        if (phase === 'teacher-evaluation' && evaluation) {
            return (
                <div className={styles.mainRelative}>
                    <TeacherEvaluation
                        aiQuota={evaluation.aiQuota}
                        chosenCell={evaluation.chosenCell}
                        comments={evaluation.comments}
                        currentId={evaluation.currentId}
                        error={error}
                        errorTitle={errorTitle}
                        evalGroup={evaluation.evalGroup}
                        evalLessons={evaluation.evalLessons}
                        evalProgress={evaluation.evalProgress}
                        evalResult={evaluation.evalResult}
                        getCell={evaluation.getCell}
                        gradeSaveState={evaluation.gradeSaveState}
                        gradings={evaluation.gradings}
                        onImportGrading={evaluation.handleImportGrading}
                        innerTab={evaluation.innerTab}
                        leaveRequest={evaluation.leaveRequest}
                        lessonScores={evaluation.lessonScores}
                        loaded={evaluation.loaded}
                        openingWork={evaluation.openingWork}
                        rubricDone={evaluation.rubricDone}
                        rubricTools={evaluation.rubricTools}
                        scoringChecked={evaluation.scoringChecked}
                        scoringSavingId={evaluation.scoringSavingId}
                        seats={evaluation.seats}
                        tabs={
                            evaluation.evalGroup ? (
                                <TeacherClassTabs
                                    selected="grading"
                                    showNow={!!onLoadGroupPresence}
                                    onSelect={handleEvaluationTab}
                                />
                            ) : null
                        }
                        unconfirmedByEdit={evaluation.unconfirmedByEdit}
                        unsavedWork={evaluation.unsavedWork}
                        view={evaluation.view}
                        onBack={handleBackFromEvaluation}
                        onShowClassList={handleShowClassListFromEvaluation}
                        onCancelLeave={evaluation.handleCancelLeave}
                        onConfirmGrades={evaluation.handleConfirmGrades}
                        onConfirmLeave={evaluation.handleConfirmLeave}
                        onRequestLeave={evaluation.handleRequestLeave}
                        onChangeLessonScoring={evaluation.handleChangeLessonScoring}
                        onCheckScoring={evaluation.handleCheckScoring}
                        onChooseCell={evaluation.handleChooseCell}
                        onExportAuditCsv={evaluation.handleExportAuditCsv}
                        onExportEvaluationCsv={evaluation.handleExportEvaluationCsv}
                        onLoadSubmissions={evaluation.handleLoadSubmissions}
                        onOpenAssignment={evaluation.handleOpenAssignment}
                        onOpenWork={evaluation.handleOpenWork}
                        onReturnComments={evaluation.handleReturnComments}
                        onRunAi={evaluation.handleRunAi}
                        onSetCellGrade={evaluation.handleSetCellGrade}
                        onSetSeatsGrade={evaluation.handleSetSeatsGrade}
                        onSetCellReason={evaluation.handleSetCellReason}
                        onSetComment={evaluation.handleSetComment}
                        onSetInnerTab={evaluation.handleSetInnerTab}
                        onShowGradebook={evaluation.handleShowGradebook}
                        onShowOverall={evaluation.handleShowOverall}
                        onVisitRubric={evaluation.handleVisitRubric}
                    />
                </div>
            );
        }

        if (phase === 'teacher-class-detail' && selectedClassroom) {
            return (
                <div className={styles.mainFill}>
                    <TeacherBreadcrumbs
                        items={[
                            topCrumb,
                            {
                                label: classCrumbLabel,
                                onClick: onBackToDashboard,
                                testId: 'classroom-breadcrumb-assignments',
                            },
                            { label: assignmentCrumbLabel, testId: 'classroom-breadcrumb-assignment-name' },
                        ]}
                    />
                    <TeacherClassDetail
                        assignmentEditor={{
                            editorPages: assignmentEditorPages,
                            starterMode: assignmentStarterMode,
                            starterSource: assignmentStarterSource,
                            hasExistingStarter: assignmentHasExistingStarter,
                            isSaving: assignmentIsSaving,
                            peerView: assignmentPeerView,
                            meshGroupLimit: assignmentMeshGroupLimit,
                            savedSettings: assignmentSavedSettings,
                            lessonDraft: assignmentLessonDraft,
                            savedLesson: assignmentSavedLesson,
                            standard: assignmentStandard,
                            onAddPage: onAssignmentAddPage,
                            onAttachPageImage: onAssignmentAttachPageImage,
                            onChangePageText: onAssignmentChangePageText,
                            onMovePage: onAssignmentMovePage,
                            onRemovePage: onAssignmentRemovePage,
                            onRemovePageImage: onAssignmentRemovePageImage,
                            onRemoveStarter: onAssignmentRemoveStarter,
                            onChangePeerView: onAssignmentChangePeerView,
                            onChangeMeshGroupLimit: onAssignmentChangeMeshGroupLimit,
                            onChangeLesson: onAssignmentChangeLesson,
                            lessonPanelAutoOpen: assignmentLessonPanelAutoOpen,
                            descriptionQuestion: assignmentDescriptionQuestion,
                            onLessonPanelClose: onAssignmentLessonPanelClose,
                            onLessonPanelAutoOpened: onAssignmentLessonPanelAutoOpened,
                            onAnswerDescriptionQuestion: onAssignmentAnswerDescriptionQuestion,
                            starterDescribe: assignmentStarterDescribe,
                            onDescribeFromStarter: onAssignmentDescribeFromStarter,
                            onCancelDescribeFromStarter: onAssignmentCancelDescribeFromStarter,
                            onSave: onAssignmentSave,
                            onUseCurrentProject: onAssignmentUseCurrentProject,
                            onUseFile: onAssignmentUseFile,
                        }}
                        downloadProgress={downloadProgress}
                        error={error}
                        errorActionHandler={errorActionHandler}
                        errorActionLabel={errorActionLabel}
                        errorTitle={errorTitle}
                        googleCourseAccess={googleCourseAccess}
                        group={selectedGroup}
                        hasUnsavedChanges={Boolean(assignmentHasUnsavedChanges)}
                        isLoading={isLoading}
                        isVerifyingGoogleCourseAccess={isVerifyingGoogleCourseAccess}
                        kickRequestsBySeat={kickRequestsBySeat}
                        lessonProgress={lessonProgress}
                        members={members}
                        noBackButton
                        selectedClassroom={selectedClassroom}
                        selectedMember={selectedMember}
                        onApproveKickRequest={onApproveKickRequest}
                        onCopyInviteLink={onCopyInviteLink}
                        onDeleteClassroom={onDeleteClassroom}
                        onDeleteMember={onDeleteMember}
                        currentTab={detailTab}
                        detailEntry={detailEntry}
                        memberCommentDrafts={memberCommentDrafts}
                        onChangeMemberCommentDraft={onChangeMemberCommentDraft}
                        onBackToBoard={onBackToDashboard}
                        onClose={handleCloseDetail}
                        onProjectEntryUsed={onProjectEntryUsed}
                        onDetailTabChange={onDetailTabChange}
                        onDownloadAll={onDownloadAll}
                        onOpenSubmission={onOpenSubmission}
                        onRefresh={onRefreshDetail}
                        onRejectKickRequest={onRejectKickRequest}
                        onReturnSubmission={onReturnSubmission}
                        onSetHiddenFromPeers={onSetHiddenFromPeers}
                        onSelectMember={onSelectMember}
                        shared={shared}
                        onOpenShareSuggestion={handleOpenShareSuggestion}
                        onShowPostAssignment={authProvider === 'google' ? onShowPostAssignment : null}
                        onVerifyGoogleCourseAccess={authProvider === 'google' ? onVerifyGoogleCourseAccess : null}
                        onUpdateAssignmentName={onUpdateAssignmentName}
                        onUpdateAssignmentMeta={onUpdateAssignmentMeta}
                    />
                </div>
            );
        }

        if (phase === 'teacher-google-courses') {
            return (
                <TeacherGoogleCoursesPhase
                    error={error}
                    errorTitle={errorTitle}
                    googleCourses={googleCourses}
                    importedCourseIds={(groups || [])
                        .filter((g) => g.status !== 'archived')
                        .map((g) => g.googleClassroomCourseId)
                        .filter(Boolean)}
                    isLoading={isLoading}
                    selectedGoogleCourse={selectedGoogleCourse}
                    onBack={onShowClassList}
                    onConfirmGoogleImport={onConfirmGoogleImport}
                    onLoadGoogleCourses={onLoadGoogleCourses}
                    onSelectGoogleCourse={onSelectGoogleCourse}
                />
            );
        }

        if (phase === 'teacher-post-assignment') {
            return (
                <div className={styles.mainRelative}>
                    <TeacherBreadcrumbs
                        items={[
                            topCrumb,
                            {
                                label: classCrumbLabel,
                                onClick: onBackToDashboard,
                                testId: 'classroom-breadcrumb-assignments',
                            },
                            {
                                label: assignmentCrumbLabel,
                                onClick: onBackToDetail,
                                testId: 'classroom-breadcrumb-assignment-detail',
                            },
                            { label: intl.formatMessage(messagesBreadcrumbs.shareGc) },
                        ]}
                    />
                    <TeacherPostAssignment
                        error={error}
                        errorTitle={errorTitle}
                        group={selectedGroup}
                        isLoading={isLoading}
                        selectedClassroom={selectedClassroom}
                        onBack={onBackToDetail}
                        onPostAssignment={onPostAssignment}
                    />
                </div>
            );
        }

        // Default: dashboard. Inside a class this is the assignment board
        // (topic sections, newest first); without a class it stays the
        // legacy empty prompt.
        if (selectedGroup) {
            return (
                <div className={styles.mainRelative}>
                    <TeacherAssignmentBoard
                        key={selectedGroup.groupId}
                        allClassrooms={classrooms}
                        allGroups={groups || []}
                        archivedClassrooms={scopedArchivedClassrooms}
                        classrooms={scopedClassrooms}
                        classroomsLoaded={classroomsLoaded !== false}
                        downloadProgress={downloadProgress}
                        error={error}
                        errorTitle={errorTitle}
                        group={selectedGroup}
                        initialOpenId={boardTab.groupId === selectedGroup.groupId ? boardTab.openId : null}
                        initialTab={boardTab.groupId === selectedGroup.groupId ? boardTab.tab : 'stream'}
                        initialChosenTodayId={keptChosenToday(boardTab, selectedGroup.groupId)}
                        isLoading={isLoading}
                        shared={shared}
                        onCreateAssignmentInClass={onCreateAssignmentInClass}
                        onDownloadClassAll={onDownloadClassAll}
                        onLoadAssignmentSummary={onLoadAssignmentSummary}
                        onLoadGroupPresence={onLoadGroupPresence}
                        onRestoreClassroom={onRestoreClassroom}
                        onReuseAssignment={onReuseAssignment}
                        onCreateFromStandard={onCreateFromStandard}
                        onSelectClassroom={onSelectClassroom}
                        onShowClassList={onShowClassList}
                        onShowGrading={evaluation ? handleShowGradingFromClass : null}
                        onInitialOpenUsed={handleBoardOpenRowUsed}
                        onTabChange={handleBoardTabChange}
                        onChosenTodayChange={handleChosenTodayChange}
                        onUpdateAssignmentMeta={onUpdateAssignmentMeta}
                        onUpdateGroup={onUpdateGroup}
                        onUpdateGroupTopics={onUpdateGroupTopics}
                        onMakeTodayLesson={onMakeTodayLesson}
                        canPostToGoogle={
                            authProvider === 'google' &&
                            !!selectedGroup.googleClassroomCourseId &&
                            !isGoogleShareBlocked(googleCourseAccess, selectedGroup)
                        }
                        showGoogleWords={authProvider === 'google'}
                        rowMemory={boardRowMemory}
                        screenMemory={screenMemory}
                    />
                </div>
            );
        }
        if (isLoading) {
            return (
                <div className={styles.mainEmpty} data-testid="classroom-phase-teacher-dashboard">
                    <Spinner large level="primary" />
                </div>
            );
        }
        return (
            <div className={styles.mainEmpty} data-testid="classroom-phase-teacher-dashboard">
                <ClassroomTutorial name="classCreation">
                    <FormattedMessage
                        defaultMessage={
                            'Let\'s start by creating a "Class"!\nCreate one class per lesson, e.g. "Lesson 3: Make a Chat App".\nClick the "Create a class" button.'
                        }
                        description="Tutorial: class creation onboarding after first login"
                        id="gui.classroom.tutorial.classCreation"
                    />
                </ClassroomTutorial>
                {/* There is no sidebar any more: send the teacher to the class list. */}
                <FormattedMessage
                    defaultMessage="Choose a class from the class list"
                    description="Prompt to select a classroom in teacher management"
                    id="gui.classroom.teacherDetail.selectClassroom"
                />
                <ClassroomButton dataTestId="classroom-teacher-empty-class-list" onClick={onShowClassList}>
                    <FormattedMessage
                        defaultMessage="Go to the class list"
                        description="Button on the empty teacher screen that opens the class list"
                        id="gui.classroom.teacherDetail.goToClassList"
                    />
                </ClassroomButton>
            </div>
        );
    };

    return (
        <Modal
            contentLabel={intl.formatMessage(messages.title)}
            fullScreen
            headerClassName={styles.modalHeaderHidden}
            id="classroomTeacherModal"
            onRequestClose={handleHide}
        >
            <EscapeLayersContext.Provider value={escapeLayers}>
                <div
                    className={styles.layout}
                    data-testid="classroom-teacher-modal"
                    ref={setRoot}
                    onClickCapture={handleNavClickCapture}
                >
                    {/* 紫のヘッダー（#1956 Q2）:「← エディタに戻る｜クラス管理 › クラス名 › 課題名」。
                    右は通知ベル → アバターメニュー（#1111 レビュー）。共有 Modal のヘッダーは
                    隠し、この画面のヘッダーを置く（upstream の Modal を変えないため）。 */}
                    <TeacherHeader slotRef={setCrumbSlot} onBackToEditor={handleHide}>
                        {phase !== 'teacher-login' && notificationsCenter && (
                            <TeacherNotifications
                                isOpen={notificationsCenter.isOpen}
                                notifications={notificationsCenter.notifications}
                                unreadCount={notificationsCenter.unreadCount}
                                onClose={notificationsCenter.handleCloseNotifications}
                                onMarkAllRead={notificationsCenter.handleMarkAllRead}
                                onOpenLink={notificationsCenter.handleOpenLink}
                                onShowAll={notificationsCenter.handleShowAll}
                                onToggle={notificationsCenter.handleToggleNotifications}
                            />
                        )}
                        {phase !== 'teacher-login' && (
                            <TeacherAvatarMenu email={teacherEmail} onLogout={onTeacherLogout} />
                        )}
                    </TeacherHeader>
                    {logoutConfirm && <TeacherLogoutConfirm onCancel={onCancelLogout} onConfirm={onConfirmLogout} />}
                    {openWorkConfirm && !logoutConfirm && (
                        <TeacherOpenWorkConfirm
                            kind={openWorkConfirm}
                            onCancel={onCancelOpenWork}
                            onConfirm={onConfirmOpenWork}
                        />
                    )}
                    <BreadcrumbSlotContext.Provider value={crumbSlot}>
                        <main className={styles.main} ref={mainRef} tabIndex={-1}>
                            {renderMain()}
                        </main>
                    </BreadcrumbSlotContext.Provider>
                </div>
            </EscapeLayersContext.Provider>
        </Modal>
    );
};

ClassroomTeacherModal.propTypes = {
    // The open row of［授業］and its counts, kept by the container while hidden (#3254).
    boardRowMemory: PropTypes.shape({ hidden: PropTypes.bool, rows: PropTypes.object }),
    // The class's tab (［ストリーム］［授業］) kept by the container while hidden (#3232).
    boardTabMemoryRef: PropTypes.shape({ current: PropTypes.object }),
    containerProps: PropTypes.object.isRequired,
    // Where the focus was when class management was hidden (#3220), kept by the container.
    focusMemoryRef: PropTypes.shape({ current: PropTypes.object }),
    // Shown for a jump from the teacher menu (not「クラス管理に戻る」): no focus to put back.
    navPending: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    // Which screen was open and what was typed in it, kept while hidden (#3243, `useHideStore`).
    screenMemory: PropTypes.shape({ hidden: PropTypes.bool, stores: PropTypes.instanceOf(Map) }),
};

export default ClassroomTeacherModal;
