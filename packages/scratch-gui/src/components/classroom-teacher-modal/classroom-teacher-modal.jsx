/**
 * Teacher fullscreen class management modal.
 *
 * Separate from the student ClassroomModal. Renders a fullscreen overlay
 * with a sidebar (class list) and a main area that shows phase content.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, useIntl, FormattedMessage } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { NO_CLASS_WORK } from '../../containers/use-class-work.js';
import { createEscapeLayers } from '../../lib/classroom-escape-layers.js';
import {
    describeFocus,
    findFocusTarget,
    isHideButton,
    leaveFocus,
    rememberFocus,
} from '../../lib/classroom-teacher-escape.js';
import { pickShareSuggestionGroup } from '../../lib/share-suggestion-group.js';
import useMediaQuery from '../../lib/use-media-query.js';
import ClassroomButton from '../classroom-modal/classroom-button.jsx';
import classroomStyles from '../classroom-modal/classroom-modal.css';
import TeacherAssignmentBoard from '../classroom-modal/teacher-assignment-board.jsx';
import TeacherBreadcrumbs, {
    AfterTabsSlotContext,
    BreadcrumbSlotContext,
    breadcrumbMessages,
    classCrumb,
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
import TeacherStandardAssignPhase from './teacher-standard-assign-phase.jsx';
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

// Below this width the class tabs do not fit in the header: they are a row above the screen (#5832).
const NARROW_TABS_QUERY = '(max-width: 1023px)';

// Buttons that are gone once pressed: they move to another screen, or close the last important notice (the focus
// goes to main).
const MOVE_TEST_IDS = [
    'classroom-breadcrumb-assignment-detail',
    'classroom-board-class-settings',
    'classroom-close-row-discard',
    'classroom-important-band-close',
];

const PHASES_OUTSIDE_CLASS = [
    'teacher-login',
    'teacher-class-list',
    'teacher-notifications',
    'teacher-google-courses',
    'teacher-standard-assign',
];

/**
 * Which kind of screen of a class is shown (the ones with the class tabs).
 * @param {object} state - the container's state
 * @param {?object} state.evaluation - the grading screen's state
 * @param {string} state.phase - the screen
 * @param {?object} state.selectedClassroom - the open assignment
 * @returns {?string} 'grading' | 'assignment' | 'board', or null outside a class
 */
const classScreenOf = ({ evaluation, phase, selectedClassroom }) => {
    if (PHASES_OUTSIDE_CLASS.includes(phase)) return null;
    if (phase === 'teacher-evaluation' && evaluation) return 'grading';
    if (phase === 'teacher-post-assignment') return 'assignment';
    return phase === 'teacher-class-detail' && selectedClassroom ? 'assignment' : 'board';
};

const ClassroomTeacherModal = ({
    band = null,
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
        today,
        onVerifyGoogleCourseAccess,
        googleCoursesStatus,
        idToken,
        googleImport,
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
        messagesByLocale,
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
        onChooseGoogleAccount,
        onGoOnImport,
        onImportCourses,
        onLeaveImport,
        onRetryImport,
        standardAssign,
        standardIndex,
        standardLeft,
        unassignedGroups,
        onAssignUnassigned,
        onContinueStandard,
        onAddStandardUnit,
        onAssignStandard,
        onChooseStandardUnit,
        onLeaveStandardAssign,
        onLoadStandardIndex,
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
        groupsKnown,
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
        onReloadGroups,
        onUpdateGroup,
        classWork = NO_CLASS_WORK,
        evaluation,
        shared,
        notificationsCenter,
        memberCommentDrafts,
        onChangeMemberCommentDraft,
        memberReturnDrafts,
        onChangeMemberResubmit,
        replacedSubmissionIds,
        logoutConfirm,
        onConfirmLogout,
        onCancelLogout,
        openWorkConfirm,
        onConfirmOpenWork,
        onCancelOpenWork,
        leaveQuestionId = null,
        onRequestLeave,
        onCancelLeave,
        onConfirmLeave,
    } = containerProps;

    // Every way out of a screen that may hold changes not saved goes through the
    // container's `guardLeave` (#5831): it asks when something would be lost, or goes at
    // once. The screens only say where the button goes. (The grading screen's own ways
    // out call `evaluation.handleRequestLeave`, which `guardLeave` uses there too.)
    const requestLeave = useCallback(
        (action) => (onRequestLeave ? onRequestLeave(action) : action()),
        [onRequestLeave],
    );
    const handleLeaveToClass = useCallback(() => requestLeave(onBackToDashboard), [requestLeave, onBackToDashboard]);
    const handleLeaveToClassList = useCallback(() => requestLeave(onShowClassList), [requestLeave, onShowClassList]);
    // Coming back from this screen reads the assignment again, so it is a way out too.
    const handleLeaveToPostAssignment = useCallback(
        () => requestLeave(onShowPostAssignment),
        [requestLeave, onShowPostAssignment],
    );

    // 共有推奨バナー (#1106) の CTA: 共有ステップはボード内サブビュー
    // (= selectedGroup が必須) なので、必ずグループを選んでから開く。
    // 未グループの課題 (レガシー) や selectedGroup が無い経路でも、この課題の
    // 所属グループ → 現在のグループ → 先頭のアクティブグループの順で拾う
    // (#1110 レビューと同型の「phase を戻さず無反応」欠陥への対処)。
    const handleOpenShareSuggestion = useCallback(() => {
        if (!selectedClassroom || !shared) return;
        const group = pickShareSuggestionGroup(selectedClassroom, selectedGroup, groups);
        if (!group) return; // クラスが無い = 共有ステップを出す場所が無い
        requestLeave(() => {
            onSelectGroup(group);
            shared.handleOpenShareFor(selectedClassroom);
        });
    }, [selectedClassroom, selectedGroup, groups, shared, onSelectGroup, requestLeave]);

    // ［自分でクラスを作成する］ of the import screen: the class list opens with the create dialog.
    const [openCreateForm, setOpenCreateForm] = useState(false);
    const handleCreateOwnClass = useCallback(() => {
        setOpenCreateForm(true);
        onShowClassList();
    }, [onShowClassList]);
    const handleCreateFormOpened = useCallback(() => setOpenCreateForm(false), []);

    // A class opens on［ストリーム］(B5). Coming back from an assignment of the
    // same class returns to the tab the teacher left (e.g.［授業］); another
    // class or the class list starts on the stream again.
    // `openId`: the assignment row to open once when the board mounts — the ✕ of the
    // assignment detail comes back to［授業］with that assignment's row open (#2089).
    // Hiding class management (Esc,「← エディタに戻る」) unmounts this screen, so the
    // tab is also kept in the container's ref and read back when it is shown again (#3232).
    const [boardTab, setBoardTab] = useState(
        () => (boardTabMemoryRef && boardTabMemoryRef.current) || { groupId: null, tab: 'stream', openId: null },
    );
    useEffect(() => {
        if (boardTabMemoryRef) boardTabMemoryRef.current = boardTab;
    }, [boardTabMemoryRef, boardTab]);
    const selectedGroupId = selectedGroup ? selectedGroup.groupId : null;
    const selectedClassroomId = selectedClassroom ? selectedClassroom.classroomId : null;
    const handleCloseDetail = useCallback(() => {
        // Opened from a seat of［いまの様子］(#2989): back to that tab, not to［授業］.
        setBoardTab((prev) =>
            prev.groupId === selectedGroupId && prev.tab === 'now'
                ? { groupId: selectedGroupId, tab: 'now', openId: null }
                : { groupId: selectedGroupId, tab: 'classwork', openId: selectedClassroomId },
        );
        onBackToDashboard();
    }, [selectedGroupId, selectedClassroomId, onBackToDashboard]);
    const handleLeaveDetail = useCallback(() => requestLeave(handleCloseDetail), [requestLeave, handleCloseDetail]);
    const handleBoardOpenRowUsed = useCallback(() => setBoardTab((prev) => ({ ...prev, openId: null })), []);
    const selectedGroupIdRef = useRef(selectedGroupId);
    selectedGroupIdRef.current = selectedGroupId;
    const handleBoardTabChange = useCallback(
        (tab) => {
            // An answer that comes after the teacher moved to another class does not change its tab (#5912).
            if (selectedGroupId !== selectedGroupIdRef.current) return;
            setBoardTab({ groupId: selectedGroupId, tab, openId: null });
        },
        [selectedGroupId],
    );
    // Leaving the class (the class list clears selectedGroup) forgets the tab.
    useEffect(() => {
        if (!selectedGroupId) setBoardTab({ groupId: null, tab: 'stream', openId: null });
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
    const classPlace = selectedGroup
        ? classCrumb(selectedGroup, intl)
        : { label: intl.formatMessage(messagesBreadcrumbs.assignments) };
    // The assignment's own name in the header path (#1956 Q12:「課題詳細」→ 課題名).
    const assignmentCrumbLabel = selectedClassroom
        ? selectedClassroom.assignmentName || selectedClassroom.className || ''
        : '';
    // The header path starts at 「クラス管理」, which always goes back to the class cards.
    const topCrumb = {
        label: intl.formatMessage(messages.title),
        onClick: handleLeaveToClassList,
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
                setBoardTab({ groupId: evalGroup.groupId, tab, openId: null });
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

    // The class tabs (#5832): drawn once, here, on every screen of a class.
    // `boardPlace`: the screen open over the board's tab, told by the board.
    const boardNavRef = useRef(null);
    const [boardPlace, setBoardPlace] = useState({ place: null });
    const classScreen = classScreenOf({ evaluation, phase, selectedClassroom });
    const tabsGroup = classScreen === 'grading' ? evalGroup : classScreen ? selectedGroup : null;
    let tabsPlace = { selected: 'classwork', atTop: false };
    if (classScreen === 'grading') {
        tabsPlace = { selected: 'grading', atTop: evaluation.view !== 'assignment' && evaluation.view !== 'overall' };
    } else if (classScreen === 'board' && boardPlace.place === 'settings') {
        tabsPlace = { selected: null, atTop: false };
    } else if (classScreen === 'board' && !boardPlace.place) {
        tabsPlace = { selected: boardTab.groupId === selectedGroupId ? boardTab.tab : 'stream', atTop: true };
    }
    const handleSelectClassTab = useCallback(
        (tab) => {
            if (classScreen === 'grading') {
                handleEvaluationTab(tab);
            } else if (classScreen === 'board') {
                if (boardNavRef.current) boardNavRef.current.selectTab(tab);
            } else {
                // An assignment:［授業］goes back to the list with its row open (as ✕ does, #2089).
                requestLeave(() => {
                    if (tab !== 'grading') {
                        const openId = tab === 'classwork' ? selectedClassroomId : null;
                        setBoardTab({ groupId: selectedGroupId, tab, openId });
                    }
                    onBackToDashboard();
                    if (tab === 'grading') handleShowGradingFromClass(selectedGroup);
                });
            }
        },
        [
            classScreen,
            handleEvaluationTab,
            requestLeave,
            selectedClassroomId,
            selectedGroup,
            selectedGroupId,
            onBackToDashboard,
            handleShowGradingFromClass,
        ],
    );
    const handleOpenClassSettings = useCallback(() => {
        if (boardNavRef.current) boardNavRef.current.openSettings();
    }, []);
    const isNarrow = useMediaQuery(NARROW_TABS_QUERY);
    const [afterTabsSlot, setAfterTabsSlot] = useState(null);
    const classTabs = tabsGroup ? (
        <TeacherClassTabs
            {...tabsPlace}
            afterTabsRef={setAfterTabsSlot}
            disabled={!!classWork.running}
            inHeader={!isNarrow}
            showGrading={!!evaluation}
            showNow={!!onLoadGroupPresence}
            onOpenSettings={
                classScreen === 'board' && !boardPlace.place && onUpdateGroup ? handleOpenClassSettings : null
            }
            onSelect={handleSelectClassTab}
        />
    ) : null;
    // Narrow windows: each screen has one place for the row, above what it shows.
    const rowTabs = isNarrow ? classTabs : null;

    // The header's slot that the screens' paths are carried to (portal target).
    const [crumbSlot, setCrumbSlot] = useState(null);

    // After a link in the header path,［破棄］, a class tab or［⚙ クラスの設定］moves to another screen, the
    // pressed button is gone: put the focus on the new screen (main) instead of the
    // page (#1958 FYI1). When the button is still there (e.g. the grading screen asks
    // first), the focus stays where that screen put it.
    const mainRef = useRef(null);
    const handleNavClickCapture = useCallback((event) => {
        const button = event.target && event.target.closest ? event.target.closest('button') : null;
        if (!button) return;
        const isPathLink = !!button.closest('[data-testid="classroom-breadcrumbs"]');
        const isClassTab = !!button.closest('[data-testid="classroom-class-tabs"]');
        const isMove = MOVE_TEST_IDS.includes(button.getAttribute('data-testid'));
        if (!isPathLink && !isClassTab && !isMove) return;
        setTimeout(() => {
            if (button.isConnected && document.activeElement !== document.body) return;
            if (mainRef.current) mainRef.current.focus({ preventScroll: true });
        }, 0);
    }, []);

    // The blue button of a notification: once it has moved, the button is gone with its panel or page. Put the
    // focus on the new screen, unless that screen (or the question before leaving) took it.
    const goToNotificationTarget = useCallback(
        async (notification, where) => {
            await notificationsCenter.handleGo(notification, where);
            setTimeout(() => {
                if (document.activeElement === document.body && mainRef.current) {
                    mainRef.current.focus({ preventScroll: true });
                }
            }, 0);
        },
        [notificationsCenter],
    );
    const handleGoFromPanel = useCallback(
        (notification) => goToNotificationTarget(notification, 'panel'),
        [goToNotificationTarget],
    );
    const handleGoFromPage = useCallback(
        (notification) => goToNotificationTarget(notification, 'page'),
        [goToNotificationTarget],
    );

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
                        disabled={!!classWork.running}
                        failed={notificationsCenter.failed}
                        going={notificationsCenter.going}
                        loading={notificationsCenter.loading}
                        notifications={notificationsCenter.notifications}
                        opened={notificationsCenter.pageOpened}
                        page={notificationsCenter.page}
                        target={notificationsCenter.pageTarget}
                        onBack={onShowClassList}
                        onBackToList={notificationsCenter.handleBackToPage}
                        onGo={handleGoFromPage}
                        onOpenNotification={notificationsCenter.handleOpenOnPage}
                        onPageChange={notificationsCenter.handlePageChange}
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
                        groupsKnown={groupsKnown !== false}
                        groupsLoaded={groupsLoaded !== false}
                        isLoading={isLoading}
                        lacksEmail={lacksEmail}
                        openCreateForm={openCreateForm}
                        standardLeft={standardLeft}
                        unassignedGroups={unassignedGroups}
                        onAssignStandard={authProvider === 'google' ? onAssignUnassigned : null}
                        onContinueStandard={onContinueStandard}
                        onCreateClassWithAssignment={onCreateClassWithAssignment}
                        onCreateFormOpened={handleCreateFormOpened}
                        onOpenUngrouped={onSelectClassroom}
                        onSelectGroup={onSelectGroup}
                        onShowEvaluation={evaluation ? handleShowGradingFromList : null}
                        onShowGoogleCourses={authProvider === 'google' ? onShowGoogleCourses : null}
                        onReloadGroups={onReloadGroups}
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
                        tabs={rowTabs}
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
                <div className={classNames(styles.mainFill, rowTabs && styles.mainFillUnderTabs)}>
                    {rowTabs && <div className={styles.rowTabs}>{rowTabs}</div>}
                    <TeacherBreadcrumbs
                        items={[
                            topCrumb,
                            {
                                ...classPlace,
                                onClick: handleLeaveToClass,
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
                        discardQuestion={
                            leaveQuestionId === null
                                ? null
                                : { id: leaveQuestionId, onCancel: onCancelLeave, onDiscard: onConfirmLeave }
                        }
                        isLoading={isLoading}
                        isVerifyingGoogleCourseAccess={isVerifyingGoogleCourseAccess}
                        today={today}
                        kickRequestsBySeat={kickRequestsBySeat}
                        lessonProgress={lessonProgress}
                        members={members}
                        messagesByLocale={messagesByLocale}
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
                        memberReturnDrafts={memberReturnDrafts}
                        replacedSubmissionIds={replacedSubmissionIds}
                        onChangeMemberResubmit={onChangeMemberResubmit}
                        onBackToBoard={onBackToDashboard}
                        onClose={handleLeaveDetail}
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
                        onShowPostAssignment={authProvider === 'google' ? handleLeaveToPostAssignment : null}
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
                    googleCoursesStatus={googleCoursesStatus}
                    googleImport={googleImport}
                    groups={groups || []}
                    idToken={idToken}
                    onBack={onShowClassList}
                    onCreateOwnClass={handleCreateOwnClass}
                    onGoOnImport={onGoOnImport}
                    onImportCourses={onImportCourses}
                    onLeaveImport={onLeaveImport}
                    onChooseGoogleAccount={onChooseGoogleAccount}
                    onLoadGoogleCourses={onLoadGoogleCourses}
                    onRetryImport={onRetryImport}
                />
            );
        }

        if (phase === 'teacher-standard-assign') {
            return (
                <TeacherStandardAssignPhase
                    classrooms={classrooms}
                    standardAssign={standardAssign}
                    standardIndex={standardIndex}
                    onAddUnit={onAddStandardUnit}
                    onAssign={onAssignStandard}
                    onChooseUnit={onChooseStandardUnit}
                    onLeave={onLeaveStandardAssign}
                    onLoadIndex={onLoadStandardIndex}
                />
            );
        }

        if (phase === 'teacher-post-assignment') {
            return (
                <div className={styles.mainRelative}>
                    {rowTabs && <div className={styles.rowTabs}>{rowTabs}</div>}
                    <TeacherBreadcrumbs
                        items={[
                            topCrumb,
                            {
                                ...classPlace,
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
                        classWork={classWork}
                        downloadProgress={downloadProgress}
                        error={error}
                        errorTitle={errorTitle}
                        group={selectedGroup}
                        initialOpenId={boardTab.groupId === selectedGroup.groupId ? boardTab.openId : null}
                        initialTab={boardTab.groupId === selectedGroup.groupId ? boardTab.tab : 'stream'}
                        isLoading={isLoading}
                        navRef={boardNavRef}
                        shared={shared}
                        tabs={rowTabs}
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
                        onPlaceChange={setBoardPlace}
                        onTabChange={handleBoardTabChange}
                        onUpdateAssignmentMeta={onUpdateAssignmentMeta}
                        onUpdateGroup={onUpdateGroup}
                        onUpdateGroupTopics={onUpdateGroupTopics}
                        today={today}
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
                    <TeacherHeader
                        slotRef={setCrumbSlot}
                        tabs={isNarrow ? null : classTabs}
                        onBackToEditor={handleHide}
                    >
                        {phase !== 'teacher-login' && notificationsCenter && (
                            <TeacherNotifications
                                disabled={!!classWork.running}
                                failed={notificationsCenter.failed}
                                going={notificationsCenter.going}
                                isOpen={notificationsCenter.isOpen}
                                loading={notificationsCenter.loading}
                                notifications={notificationsCenter.notifications}
                                opened={notificationsCenter.opened}
                                openerRef={notificationsCenter.openerRef}
                                target={notificationsCenter.target}
                                unreadCount={notificationsCenter.unreadCount}
                                onBackToList={notificationsCenter.handleBackToList}
                                onClose={notificationsCenter.handleCloseNotifications}
                                onGo={handleGoFromPanel}
                                onMarkAllRead={notificationsCenter.handleMarkAllRead}
                                onOpenNotification={notificationsCenter.handleOpenNotification}
                                onShowAll={notificationsCenter.handleShowAll}
                                onToggle={notificationsCenter.handleToggleNotifications}
                            />
                        )}
                        {phase !== 'teacher-login' && (
                            <TeacherAvatarMenu email={teacherEmail} onLogout={onTeacherLogout} />
                        )}
                    </TeacherHeader>
                    {/* 知らせの帯の場所（#5833）。空なら高さ 0。帯が出ると、本文がその分だけ下がる。 */}
                    <div className={styles.band} data-testid="classroom-teacher-band">
                        {band}
                    </div>
                    {logoutConfirm && <TeacherLogoutConfirm onCancel={onCancelLogout} onConfirm={onConfirmLogout} />}
                    {openWorkConfirm && !logoutConfirm && (
                        <TeacherOpenWorkConfirm
                            kind={openWorkConfirm}
                            onCancel={onCancelOpenWork}
                            onConfirm={onConfirmOpenWork}
                        />
                    )}
                    <BreadcrumbSlotContext.Provider value={crumbSlot}>
                        <AfterTabsSlotContext.Provider value={afterTabsSlot}>
                            <main
                                className={classNames(styles.main, classroomStyles.teacherContent)}
                                ref={mainRef}
                                tabIndex={-1}
                            >
                                {renderMain()}
                            </main>
                        </AfterTabsSlotContext.Provider>
                    </BreadcrumbSlotContext.Provider>
                </div>
            </EscapeLayersContext.Provider>
        </Modal>
    );
};

ClassroomTeacherModal.propTypes = {
    // What is shown between the header and the screen (#5833): the alerts, the notices to every teacher.
    band: PropTypes.node,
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
