/**
 * Teacher classroom orchestrator hook.
 *
 * Composes {@link useTeacherAuth}, {@link useTeacherClassrooms},
 * {@link useTeacherSubmissions}, and {@link useGoogleClassroom} into
 * a single return object consumed by {@link ClassroomModal}.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import useGoogleClassImport from './use-google-class-import.js';
import useGoogleClassroom from './use-google-classroom.js';
import useSharedAssignments from './use-shared-assignments.js';
import useStandardAssign from './use-standard-assign.js';
import useStandardLeft from './use-standard-left.js';
import useTeacherAssignment from './use-teacher-assignment.js';
import useTeacherAuth, { getCachedTeacherIdToken, setCachedTeacherIdToken } from './use-teacher-auth.js';
import useTeacherClassrooms from './use-teacher-classrooms.js';
import useTeacherEvaluation from './use-teacher-evaluation.js';
import useTeacherGroups from './use-teacher-groups.js';
import useTeacherLogin from './use-teacher-login.js';
import useTeacherNotifications from './use-teacher-notifications.js';
import useTeacherSubmissions from './use-teacher-submissions.js';
import useTodayAssignment from './use-today-assignment.js';

export { getCachedTeacherIdToken, setCachedTeacherIdToken };

/**
 * @param {object} params - hook dependencies
 * @param {string} params.mode - 'student' | 'teacher'
 * @param {Function} params.dispatch - Redux dispatch
 * @param {object} params.intl - react-intl intl object
 * @param {string} params.phase - current UI phase
 * @param {Function} params.setPhase - phase setter
 * @param {Function} params.showError - error display helper
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showSessionExpiredError - session-expired error helper
 * @param {Function} params.setIsLoading - loading state setter
 * @param {object} params.vm - Scratch VM instance
 * @param {boolean} [params.visible] - class management is shown. It stays mounted while a
 *   work is open in the editor (#1990); the members refresh waits meanwhile
 * @param {boolean} [params.projectChanged] - the editor has changes not saved: opening a
 *   student's work asks first (#1983)
 * @param {string} [params.editorLocale] - the editor's own locale (Redux `locales.locale`): the
 *   lesson description follows it, not the ja the teacher screen is shown in (#3750)
 * @returns {object} merged teacher state and handler functions
 */
const useTeacherClassroom = ({
    mode,
    dispatch,
    intl,
    phase,
    setPhase,
    showError,
    clearError,
    showSessionExpiredError,
    setIsLoading,
    vm,
    visible = true,
    projectChanged = false,
    editorLocale,
}) => {
    // --- Sub-hooks ---

    const auth = useTeacherAuth({
        mode,
        clearError,
        setPhase,
        showSessionExpiredError,
    });

    // What the hooks below do on the screen once an answer has come. When the teacher who asked is not logged in
    // any more, it does nothing: the screen is of the next teacher (EPIC #5413 S1).
    const { login, isCurrentLogin } = useTeacherLogin(auth.idToken);
    const ofThisLogin = useCallback(
        (change) =>
            (...args) => {
                if (isCurrentLogin(login)) change(...args);
            },
        [login, isCurrentLogin],
    );
    const showErrorOfLogin = useMemo(() => ofThisLogin(showError), [ofThisLogin, showError]);
    const setPhaseOfLogin = useMemo(() => ofThisLogin(setPhase), [ofThisLogin, setPhase]);

    const classrooms = useTeacherClassrooms({
        idToken: auth.idToken,
        handleTeacher401: auth.handleTeacher401,
        mode,
        phase,
        setPhase: setPhaseOfLogin,
        clearError,
        showError: showErrorOfLogin,
        intl,
        setIsLoading,
        visible,
    });
    const { setClassrooms, setAssignedClassrooms, setSelectedClassroom } = classrooms;
    const setClassroomsOfLogin = useMemo(() => ofThisLogin(setClassrooms), [ofThisLogin, setClassrooms]);
    const setAssignedClassroomsOfLogin = useMemo(
        () => ofThisLogin(setAssignedClassrooms),
        [ofThisLogin, setAssignedClassrooms],
    );
    const setSelectedClassroomOfLogin = useMemo(
        () => ofThisLogin(setSelectedClassroom),
        [ofThisLogin, setSelectedClassroom],
    );

    const submissions = useTeacherSubmissions({
        idToken: auth.idToken,
        selectedClassroom: classrooms.selectedClassroom,
        members: classrooms.members,
        handleTeacher401: auth.handleTeacher401,
        loadClassroomDetail: classrooms.loadClassroomDetail,
        clearError,
        showError: showErrorOfLogin,
        intl,
        setIsLoading,
        vm,
        dispatch,
        projectChanged,
    });

    const shared = useSharedAssignments({
        idToken: auth.idToken,
        handleTeacher401: auth.handleTeacher401,
        loadClassrooms: classrooms.loadClassrooms,
        clearError,
        showError: showErrorOfLogin,
        intl,
        setIsLoading,
    });

    const groups = useTeacherGroups({
        idToken: auth.idToken,
        handleTeacher401: auth.handleTeacher401,
        waitForRenewal: auth.waitForRenewal,
        setClassrooms: setClassroomsOfLogin,
        setAssignedClassrooms: setAssignedClassroomsOfLogin,
        setSelectedClassroom: setSelectedClassroomOfLogin,
        loadClassrooms: classrooms.loadClassrooms,
        clearError,
        showError: showErrorOfLogin,
        intl,
        setIsLoading,
        setPhase: setPhaseOfLogin,
        markClassroomCreated: classrooms.markClassroomCreated,
        onLeaveClass: shared.closeSharedScreens,
    });

    const standardAssign = useStandardAssign({
        idToken: auth.idToken,
        handleTeacher401: auth.handleTeacher401,
        clearError,
        intl,
        markClassroomCreated: classrooms.markClassroomCreated,
        setClassrooms: classrooms.setAssignedClassrooms,
        setGroups: groups.setGroups,
        setIsLoading,
        setPhase,
    });

    const { handleContinueStandardAssign, handleOpenStandardAssign } = standardAssign;
    const { standardLeft, standardLeftIndex, unassignedGroups, forgetArchived } = useStandardLeft({
        idToken: auth.idToken,
        phase,
        classrooms: classrooms.classrooms,
        archivedClassrooms: classrooms.archivedClassrooms,
        classroomsListed: classrooms.classroomsListed,
        groups: groups.groups,
        groupsKnown: groups.groupsKnown,
    });
    const handleAssignUnassigned = useCallback(
        (list) => handleOpenStandardAssign(list.map((group) => ({ group }))),
        [handleOpenStandardAssign],
    );
    const handleContinueStandard = useCallback(
        (group) => handleContinueStandardAssign(group, standardLeft[group.groupId].units, standardLeftIndex),
        [handleContinueStandardAssign, standardLeft, standardLeftIndex],
    );
    const { handleDeleteClassroom: archiveClassroom } = classrooms;
    const handleDeleteClassroom = useCallback(
        async (classroomId) => {
            if (await archiveClassroom(classroomId)) forgetArchived(classroomId);
        },
        [archiveClassroom, forgetArchived],
    );
    const handleImported = useCallback(
        (classes) => handleOpenStandardAssign(classes, { imported: true }),
        [handleOpenStandardAssign],
    );
    const googleClassImport = useGoogleClassImport({
        idToken: auth.idToken,
        handleTeacher401: auth.handleTeacher401,
        clearError,
        intl,
        loadGroups: groups.loadGroups,
        onImported: handleImported,
        phase,
        setGroups: groups.setGroups,
        setIsLoading,
        setPhase,
    });

    const google = useGoogleClassroom({
        idToken: auth.idToken,
        handleTeacher401: auth.handleTeacher401,
        loadGroups: groups.loadGroups,
        selectedClassroom: classrooms.selectedClassroom,
        setSelectedClassroom: setSelectedClassroomOfLogin,
        setClassrooms: setClassroomsOfLogin,
        clearError,
        showError: showErrorOfLogin,
        intl,
        setIsLoading,
        setPhase: setPhaseOfLogin,
    });

    // Deciding today's assignment and posting it: the stream, 📌 and the assignment screen (EPIC #5480).
    const todayAssignment = useTodayAssignment({
        idToken: auth.idToken,
        authProvider: auth.authProvider,
        group: groups.selectedGroup,
        googleCourseAccess: google.googleCourseAccess,
        askGoogleAccess: google.askGoogleAccess,
        forgetGoogleAccess: google.forgetGoogleAccess,
        handleTeacher401: auth.handleTeacher401,
        patchGroup: groups.patchGroup,
        setClassrooms: classrooms.setAssignedClassrooms,
        setSelectedClassroom: classrooms.setSelectedClassroom,
        loadClassrooms: classrooms.loadClassrooms,
        clearError,
        showError: showErrorOfLogin,
        intl,
        setIsLoading,
    });

    const assignment = useTeacherAssignment({
        idToken: auth.idToken,
        selectedClassroom: classrooms.selectedClassroom,
        handleTeacher401: auth.handleTeacher401,
        phase,
        clearError,
        showError: showErrorOfLogin,
        intl,
        setIsLoading,
        setPhase: setPhaseOfLogin,
        vm,
        setSelectedClassroom: setSelectedClassroomOfLogin,
        setClassrooms: setClassroomsOfLogin,
        editorLocale,
    });

    // Re-run the Google Classroom share pre-flight whenever the selected class
    // changes, so the share button in its assignments is already disabled (with
    // the reason) for a co-teacher who is not a teacher of the linked GC course
    // (#1184). Silent — it only uses an access token the teacher already granted.
    const { handleCheckGoogleCourseAccess } = google;
    const selectedGroupId = groups.selectedGroup && groups.selectedGroup.groupId;
    useEffect(() => {
        handleCheckGoogleCourseAccess(groups.selectedGroup);
        // groups.selectedGroup is intentionally not a dependency: it is a fresh
        // object on every list refresh, and keying on its id keeps this to one
        // probe per class selection.
    }, [selectedGroupId, handleCheckGoogleCourseAccess]);

    const evaluation = useTeacherEvaluation({
        idToken: auth.idToken,
        classrooms: classrooms.classrooms,
        handleTeacher401: auth.handleTeacher401,
        clearError,
        showError,
        intl,
        setPhase,
        openSubmission: submissions.handleOpenSubmission,
        groups: groups.groups,
    });

    // お知らせセンター (EPIC #1111)
    const notifications = useTeacherNotifications({
        idToken: auth.idToken,
        handleTeacher401: auth.handleTeacher401,
    });

    // Hiding class management closes the panel (cancelled, #3220): Escape,
    // 「← エディタに戻る」and opening a work all hide it. The panel's state lives
    // here, not in the screen, so it would still be open when shown again (#3231).
    const { handleCloseNotifications } = notifications;
    useEffect(() => {
        if (!visible) handleCloseNotifications();
    }, [visible, handleCloseNotifications]);

    // --- Composed handlers ---

    const { resetClassrooms } = classrooms;
    const { resetGroups } = groups;
    const { resetGoogle } = google;
    const { resetSharedAssignments } = shared;
    const { resetNotifications } = notifications;
    const { clearGoogleImport } = googleClassImport;
    const { clearStandardAssign } = standardAssign;
    /** Forget all that was read or opened by the teacher who leaves: nothing of it is for the next one. */
    const forgetTeacher = useCallback(() => {
        resetClassrooms();
        resetGroups();
        resetGoogle();
        resetSharedAssignments();
        resetNotifications();
        clearGoogleImport();
        clearStandardAssign();
    }, [
        resetClassrooms,
        resetGroups,
        resetGoogle,
        resetSharedAssignments,
        resetNotifications,
        clearGoogleImport,
        clearStandardAssign,
    ]);
    const handleTeacherLogout = useCallback(() => {
        auth.logoutAuth();
        forgetTeacher();
        clearError();
        setPhase(mode === 'teacher' ? 'teacher-login' : 'student-join');
    }, [auth, forgetTeacher, mode, clearError, setPhase]);

    // クラスの一覧を読めなかったときの［もう一度読み込む］。課題の一覧も読めていなければ、一緒に読む（#5483）。
    const { retryGroups } = groups;
    const { classroomsListed, loadClassrooms } = classrooms;
    const handleReloadGroups = useCallback(async () => {
        clearError();
        await Promise.all([retryGroups(), classroomsListed ? null : loadClassrooms()]);
    }, [clearError, retryGroups, classroomsListed, loadClassrooms]);

    // みんなの課題の「自分の投稿」を開くよう頼まれ、クラスの一覧を待っているログイン（#5483）。
    const [catalogWaitsFor, setCatalogWaitsFor] = useState(null);

    /** Open「自分の投稿」of みんなの課題. The class list has to be read: the catalog is shown in a class. */
    const openCatalogMine = useCallback(() => {
        // カタログはボード内サブビューなので、課題詳細など別フェーズに
        // いても必ず handleSelectGroup でボード (teacher-dashboard) へ
        // 戻してから開く（レビュー指摘: phase を戻さないと無反応になる）。
        const target = groups.selectedGroup || (groups.groups || []).find((g) => g.status !== 'archived');
        if (target) {
            groups.handleSelectGroup(target);
            shared.handleOpenCatalogMine();
        } else if (groups.groupsKnown) {
            // クラスが 1 つも無いとカタログを載せる場所が無い。黙って
            // 何も起きないのが最悪なので理由を表示する。
            showError(
                intl.formatMessage({
                    defaultMessage: 'Create a class first to open みんなの課題.',
                    description: 'Error when a notification link needs a class but the teacher has none (#1110)',
                    id: 'gui.classroom.shared.noClassForCatalog',
                }),
            );
        }
        // Not read: the class list, where the teacher waited, says so with［もう一度読み込む］.
    }, [groups, shared, showError, intl]);

    useEffect(() => {
        if (catalogWaitsFor === null) return;
        if (catalogWaitsFor !== login || phase !== 'teacher-class-list') {
            // The teacher went somewhere else meanwhile: do not take them away from there.
            setCatalogWaitsFor(null);
        } else if (groups.groupsLoaded) {
            setCatalogWaitsFor(null);
            openCatalogMine();
        }
    }, [catalogWaitsFor, login, phase, groups.groupsLoaded, openCatalogMine]);

    /**
     * Open the view an お知らせ links to. Kinds are a small whitelist the
     * admin side also enforces; unknown kinds just close the panel (a newer
     * server may send kinds this build doesn't know yet).
     * @param {object|null} link - {kind, ...} from the notification item
     */
    const handleOpenNotificationLink = useCallback(
        (link) => {
            notifications.handleCloseNotifications();
            setCatalogWaitsFor(null);
            if (!link || !link.kind) return;
            if (link.kind === 'classroom') {
                // Scope the board to the owning class first (breadcrumbs and
                // back-navigation then behave as if opened from the board),
                // then open the assignment detail itself.
                const all = [...(classrooms.classrooms || []), ...(classrooms.archivedClassrooms || [])];
                const target = all.find((c) => c.classroomId === link.classroomId);
                // The API answers 401 for an assignment that is gone or that this teacher can
                // no longer manage, which reads as an expired login (#3860). With the list
                // read, say what happened instead of calling it. Before it has been read (or
                // when reading it failed), open through the API as before.
                if (classrooms.classroomsListed) {
                    if (!target) {
                        showError(
                            intl.formatMessage({
                                defaultMessage:
                                    'The assignment in this notification could not be found. ' +
                                    'It may have been deleted, or you may no longer manage it.',
                                description:
                                    'Error when a notification links to an assignment the teacher does not have (#3860)',
                                id: 'gui.classroom.notifications.classroomNotFound',
                            }),
                        );
                        return;
                    }
                    if ((classrooms.archivedClassrooms || []).includes(target)) {
                        showError(
                            intl.formatMessage({
                                defaultMessage:
                                    'The assignment in this notification is archived. ' +
                                    'Restore it from the archive to open it.',
                                description: 'Error when a notification links to an archived assignment (#3860)',
                                id: 'gui.classroom.notifications.classroomArchived',
                            }),
                        );
                        return;
                    }
                }
                if (target && target.groupId) {
                    const group = (groups.groups || []).find((g) => g.groupId === target.groupId);
                    if (group) groups.handleSelectGroup(group);
                }
                classrooms.handleSelectClassroom(link.classroomId);
            } else if (link.kind === 'shared-mine') {
                // 推薦通知 (#1110) のジャンプ先: みんなの課題の「自分の投稿」。
                if (groups.selectedGroup || groups.groupsKnown) {
                    openCatalogMine();
                    return;
                }
                // クラスの一覧をまだ読めていない: クラスが無いとは言わず、クラスの一覧
                // （読み込み中か、読めなかったことが出る）で待つ（#5483）。
                groups.handleShowClassList();
                setCatalogWaitsFor(login);
                if (groups.groupsLoaded) handleReloadGroups();
            }
        },
        [notifications, classrooms, groups, openCatalogMine, handleReloadGroups, login, showError, intl],
    );

    /**
     * Whether opening this link moves to another screen (#5831). A notification without a link
     * (or of a kind this build does not know) only closes the panel, and one whose assignment is
     * gone or archived only says so: nothing on the screen is lost, so there is nothing to ask.
     * Keep it in step with handleOpenNotificationLink above.
     * @param {object|null} link - {kind, ...} from the notification item
     * @returns {boolean} true when the screen changes
     */
    const notificationLinkLeaves = useCallback(
        (link) => {
            if (!link) return false;
            if (link.kind === 'classroom') {
                return (
                    !classrooms.classroomsListed ||
                    (classrooms.classrooms || []).some((c) => c.classroomId === link.classroomId)
                );
            }
            if (link.kind === 'shared-mine') {
                return (
                    !!groups.selectedGroup ||
                    !groups.groupsKnown ||
                    (groups.groups || []).some((g) => g.status !== 'archived')
                );
            }
            return false;
        },
        [classrooms, groups],
    );

    // お知らせパネルの「すべて見る」→ 全件一覧ページ（#1111 レビュー）。
    const handleShowAllNotifications = useCallback(() => {
        notifications.handleCloseNotifications();
        setPhase('teacher-notifications');
    }, [notifications, setPhase]);

    const handleBackToDashboard = useCallback(() => {
        classrooms.handleBackToDashboard();
    }, [classrooms]);

    // ［＋ 作成 ▾］→「レッスン」(#1780): created like「課題」, then opened on the
    // description tab with the first lesson chosen and the lesson panel open.
    const { handleCreateAssignmentInClass: createAssignmentInClass } = groups;
    const { requestLessonStart } = assignment;
    const { handleSelectClassroom } = classrooms;
    const handleCreateAssignmentInClass = useCallback(
        async (group, assignmentName, options = {}) => {
            const { lesson, ...rest } = options;
            const created = await createAssignmentInClass(group, assignmentName, rest);
            if (lesson && created && created.classroomId) {
                requestLessonStart(created.classroomId);
                const opened = await handleSelectClassroom(created.classroomId, { tab: 'description' });
                // Not opened: drop the request so opening it later from the
                // list is a plain open (#1785 FYI3).
                if (!opened) requestLessonStart(null);
            }
            return created;
        },
        [createAssignmentInClass, requestLessonStart, handleSelectClassroom],
    );

    // Opening the import starts a new one: a stopped import is not shown again.
    const { handleShowGoogleCourses: showGoogleCourses } = google;
    const handleShowGoogleCourses = useCallback(() => {
        clearGoogleImport();
        showGoogleCourses();
    }, [clearGoogleImport, showGoogleCourses]);

    return {
        // Auth
        idToken: auth.idToken,
        authProvider: auth.authProvider,
        isMicrosoftAuthAvailable: auth.isMicrosoftAuthAvailable,
        googleSignInRef: auth.googleSignInRef,
        googleButtonShown: auth.googleButtonShown,
        handleGoogleLogin: auth.handleGoogleLogin,
        handleMicrosoftLogin: auth.handleMicrosoftLogin,
        handleTeacherLogout,
        forgetTeacher,

        // Setters (needed by the container for going to the login screen and the restored login)
        setIdToken: auth.setIdToken,
        setAuthProvider: auth.setAuthProvider,

        // Classrooms
        classrooms: classrooms.classrooms,
        classroomsLoaded: classrooms.classroomsLoaded,
        classroomsListed: classrooms.classroomsListed,
        archivedClassrooms: classrooms.archivedClassrooms,
        handleRestoreClassroom: classrooms.handleRestoreClassroom,
        selectedClassroom: classrooms.selectedClassroom,
        members: classrooms.members,
        selectedMember: classrooms.selectedMember,
        handleCreateClassroom: classrooms.handleCreateClassroom,
        handleDeleteClassroom,
        handleSelectClassroom: classrooms.handleSelectClassroom,
        handleBackToDashboard,
        handleRefreshDetail: classrooms.handleRefreshDetail,
        loadClassroomDetail: classrooms.loadClassroomDetail,
        handleDeleteMember: classrooms.handleDeleteMember,
        handleSelectMember: classrooms.handleSelectMember,
        handleUpdateAssignmentName: classrooms.handleUpdateAssignmentName,
        handleUpdateAssignmentMeta: classrooms.handleUpdateAssignmentMeta,
        loadAssignmentSummary: classrooms.loadAssignmentSummary,
        setDetailTab: classrooms.setDetailTab,
        detailTab: classrooms.detailTab,
        detailEntry: classrooms.detailEntry,
        consumeDetailProject: classrooms.consumeDetailProject,

        // Kick requests (Phase 4-6)
        kickRequestsBySeat: classrooms.kickRequestsBySeat,
        lessonProgress: classrooms.lessonProgress,
        handleApproveKickRequest: classrooms.handleApproveKickRequest,
        handleRejectKickRequest: classrooms.handleRejectKickRequest,

        // Co-teachers (shared classroom management)

        // Submissions
        downloadProgress: submissions.downloadProgress,
        handleOpenSubmission: submissions.handleOpenSubmission,
        openWorkConfirm: submissions.openWorkConfirm,
        handleConfirmOpenWork: submissions.handleConfirmOpenWork,
        handleCancelOpenWork: submissions.handleCancelOpenWork,
        handleCopyInviteLink: submissions.handleCopyInviteLink,
        handleReturnSubmission: submissions.handleReturnSubmission,
        replacedSubmissionIds: submissions.replacedSubmissionIds,
        handleSetHiddenFromPeers: submissions.handleSetHiddenFromPeers,
        handleDownloadAll: submissions.handleDownloadAll,
        handleDownloadClassAll: submissions.handleDownloadClassAll,

        // Assignment content editor
        assignmentEditorPages: assignment.editorPages,
        assignmentStarterMode: assignment.starterMode,
        assignmentStarterSource: assignment.starterSource,
        assignmentHasExistingStarter: assignment.hasExistingStarter,
        assignmentIsSaving: assignment.isSaving,
        assignmentPeerView: assignment.peerView,
        assignmentMeshGroupLimit: assignment.meshGroupLimit,
        assignmentSavedSettings: assignment.savedSettings,
        assignmentLessonDraft: assignment.lessonDraft,
        assignmentSavedLesson: assignment.savedLesson,
        assignmentStandard: assignment.standard,
        assignmentHasUnsavedChanges: assignment.hasUnsavedChanges,
        handleAssignmentAddPage: assignment.handleAddPage,
        handleAssignmentRemovePage: assignment.handleRemovePage,
        handleAssignmentMovePage: assignment.handleMovePage,
        handleAssignmentChangePageText: assignment.handleChangePageText,
        handleAssignmentAttachPageImage: assignment.handleAttachPageImage,
        handleAssignmentRemovePageImage: assignment.handleRemovePageImage,
        handleAssignmentUseCurrentProject: assignment.handleUseCurrentProjectAsStarter,
        handleAssignmentUseFile: assignment.handleUseFileAsStarter,
        handleAssignmentRemoveStarter: assignment.handleRemoveStarter,
        handleAssignmentChangePeerView: assignment.handleChangePeerView,
        handleAssignmentChangeMeshGroupLimit: assignment.handleChangeMeshGroupLimit,
        handleAssignmentChangeLesson: assignment.handleChangeLesson,
        handleAssignmentSave: assignment.handleSaveAssignment,
        assignmentLessonPanelAutoOpen: assignment.lessonPanelAutoOpen,
        assignmentDescriptionQuestion: assignment.descriptionQuestion,
        handleAssignmentLessonPanelClose: assignment.handleLessonPanelClose,
        handleAssignmentLessonPanelAutoOpened: assignment.handleLessonPanelAutoOpened,
        handleAssignmentAnswerDescriptionQuestion: assignment.handleAnswerDescriptionQuestion,
        assignmentStarterDescribe: assignment.starterDescribe,
        handleAssignmentDescribeFromStarter: assignment.handleDescribeFromStarter,
        handleAssignmentCancelDescribeFromStarter: assignment.handleCancelDescribeFromStarter,

        // Evaluation (期末評価)
        evaluation,
        shared,

        // お知らせセンター (#1111)
        notificationsCenter: {
            notifications: notifications.notifications,
            unreadCount: notifications.unreadCount,
            isOpen: notifications.isOpen,
            handleToggleNotifications: notifications.handleToggleNotifications,
            // Hiding class management closes the panel (#3220, #3231).
            handleCloseNotifications: notifications.handleCloseNotifications,
            handleMarkAllRead: notifications.handleMarkAllRead,
            handleOpenLink: handleOpenNotificationLink,
            linkLeaves: notificationLinkLeaves,
            handleShowAll: handleShowAllNotifications,
        },

        // Groups (組)
        groups: groups.groups,
        groupsKnown: groups.groupsKnown,
        groupsLoaded: groups.groupsLoaded,
        handleReloadGroups,
        selectedGroup: groups.selectedGroup,
        handleSelectGroup: groups.handleSelectGroup,
        handleShowClassList: groups.handleShowClassList,
        handleCreateClassWithAssignment: groups.handleCreateClassWithAssignment,
        handleUpdateGroupTopics: groups.handleUpdateGroupTopics,
        handleCreateAssignmentInClass,
        handleReuseAssignment: groups.handleReuseAssignment,
        handleCreateFromStandard: groups.handleCreateFromStandard,
        handleUpdateGroup: groups.handleUpdateGroup,
        loadGroupPresence: groups.loadGroupPresence,

        // Google Classroom
        googleCourses: google.googleCourses,
        googleCourseAccess: google.googleCourseAccess,
        isVerifyingGoogleCourseAccess: google.isVerifyingGoogleCourseAccess,
        handleVerifyGoogleCourseAccess: google.handleVerifyGoogleCourseAccess,
        today: {
            authProvider: auth.authProvider,
            googleCourseAccess: google.googleCourseAccess,
            isVerifying: google.isVerifyingGoogleCourseAccess,
            posts: todayAssignment.posts,
            onMakeToday: todayAssignment.handleMakeToday,
            onPostToday: todayAssignment.handlePostToday,
            onVerifyAccess: google.handleVerifyGoogleCourseAccess,
        },
        googleCoursesStatus: google.googleCoursesStatus,
        googleImport: googleClassImport.googleImport,
        handleGoOnImport: googleClassImport.handleGoOnImport,
        handleImportCourses: googleClassImport.handleImportCourses,
        handleLeaveImport: googleClassImport.handleLeaveImport,
        handleRetryImport: googleClassImport.handleRetryImport,
        ...standardAssign,
        standardLeft,
        unassignedGroups,
        handleAssignUnassigned,
        handleContinueStandard,
        handleShowGoogleCourses,
        handleLoadGoogleCourses: google.handleLoadGoogleCourses,
        handleChooseGoogleAccount: google.handleChooseGoogleAccount,
        handleShowPostAssignment: google.handleShowPostAssignment,
        handleBackToDetail: google.handleBackToDetail,
        handlePostAssignment: google.handlePostAssignment,
    };
};

export default useTeacherClassroom;
