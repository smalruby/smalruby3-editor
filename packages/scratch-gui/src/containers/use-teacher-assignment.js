/**
 * Teacher assignment editor hook.
 *
 * Loads / saves the assignment content (pages + starter project) of the
 * selected classroom. Editor pages carry either an existing image
 * ({imageKey, imageUrl}) or a newly attached one ({newImageBlob,
 * newImageType, previewUrl}); the starter is tracked as a mode:
 *   'none' — no starter after save
 *   'keep' — keep the server-side starter as-is
 *   'new'  — upload a new starter on save (from the open project or a file)
 */
import JSZip from 'jszip';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defineMessages } from 'react-intl';
import { answerMessage } from '../components/lesson-answer/answer-messages.js';
import classroomAPI from '../lib/classroom-api.js';
import {
    ASSIGNMENT_IMAGE_CONTENT_TYPES,
    MAX_ASSIGNMENT_PAGES,
    buildAssignmentPayload,
    canDescribeFromStarter,
    hasUnsavedAssignmentChanges,
    moveItem,
    normalizeMeshGroupLimit,
    normalizePeerView,
    pageOneHasText,
    pagesWithDraftDescription,
    validateEditorPages,
} from '../lib/classroom-assignment-utils.js';
import { buildStarterDescribeRequest } from '../lib/classroom-evaluation/grading-ai.js';
import { analyzeProject } from '../lib/classroom-evaluation/sb3-analyzer.js';
import {
    autoDescriptionPages,
    buildLessonDescription,
    firstLessonDraft,
    overwriteDescriptionPages,
    pagesAreEmpty,
    shouldAskOverwrite,
} from '../lib/classroom-lesson-description.js';
import {
    buildLessonPayload,
    lessonChanges,
    lessonDraftFromSaved,
    validateLessonDraft,
} from '../lib/classroom-lesson-settings.js';
import {
    pagesWithStandardContent,
    sameStandardSource,
    standardAssignmentContent,
    standardAssignmentDiff,
} from '../lib/classroom-standard-assignments.js';
import { standardLessonsText, standardTextMessages } from '../lib/classroom-standard-messages.js';
import { putLessonProgramInProject } from '../lib/lessons/answer-problems/lesson-program.js';
import { isSaveStopped } from '../lib/lessons/answer-problems/lesson-save-stop.js';
import { COURSES, findCourse } from '../lib/lessons/courses.js';
import translateError from './classroom-error-utils.js';
import useStandardSource from './use-standard-source.js';
import useTeacherLogin from './use-teacher-login.js';

const STARTER_DESCRIBE_IDLE = Object.freeze({ status: 'idle', message: '' });

const messages = defineMessages({
    textTooLong: {
        defaultMessage: 'Page {page} text is too long (max 500 characters)',
        description: 'Assignment editor error: page text too long',
        id: 'gui.classroom.assignmentEditor.errorTextTooLong',
    },
    tooManyPages: {
        defaultMessage: 'An assignment may have at most 10 pages',
        description: 'Assignment editor error: too many pages',
        id: 'gui.classroom.assignmentEditor.errorTooManyPages',
    },
    badImageType: {
        defaultMessage: 'Images must be PNG or JPEG',
        description: 'Assignment editor error: unsupported image type',
        id: 'gui.classroom.assignmentEditor.errorBadImageType',
    },
    starterSaveFailed: {
        defaultMessage: 'Failed to save the current project as starter',
        description: 'Assignment editor error: vm.saveProjectSb3 failed',
        id: 'gui.classroom.assignmentEditor.errorStarterSave',
    },
    lessonUnknownCourse: {
        defaultMessage: 'The course of the lesson is not available. Choose another course or "Don\'t use lessons".',
        description: 'Assignment editor error: the lesson course does not exist in this version',
        id: 'gui.classroom.assignmentEditor.errorLessonUnknownCourse',
    },
    lessonNoChallenges: {
        defaultMessage: 'Choose at least one challenge for the lesson.',
        description: 'Assignment editor error: a course is chosen but no challenge is selected',
        id: 'gui.classroom.assignmentEditor.errorLessonNoChallenges',
    },
    starterDescribeNoBlocks: {
        defaultMessage:
            'The starter project has no blocks, so there is nothing to describe. Add blocks to the starter and try again.',
        description: 'Assignment editor: the starter to draft the description from has no scripts (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribeNoBlocks',
    },
    starterDescribeReadFailed: {
        defaultMessage: 'The starter project could not be read. Choose the starter again and try again.',
        description: 'Assignment editor: reading the starter to draft the description failed (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribeReadFailed',
    },
    standardLoadFailed: {
        defaultMessage: 'Could not load the new version of the standard assignment. Try again later.',
        description:
            'Assignment editor error: the new version of the standard assignment could not be loaded (#3037)',
        id: 'gui.classroom.assignmentEditor.standardLoadFailed',
    },
});

/**
 * @param {object} params - hook dependencies
 * @param {string} params.idToken - teacher ID token
 * @param {object|null} params.selectedClassroom - currently selected classroom
 * @param {Function} params.handleTeacher401 - 401 handler (session expiry)
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @param {string} params.phase - current UI phase (drives the auto-load)
 * @param {Function} params.setPhase - phase setter
 * @param {object} params.vm - Scratch VM instance (for "use open project")
 * @param {Function} [params.setSelectedClassroom] - selected classroom setter
 *     (reflects a saved meshGroupLimit)
 * @param {Function} [params.setClassrooms] - classroom list setter
 * @param {string} [params.editorLocale] - the editor's own locale (Redux `locales.locale`). The teacher
 *     screen is shown in ja even when the editor is ja-Hira (#3750), but the lesson description is
 *     read by students, so it follows the editor's locale (hiragana with ja-Hira)
 * @returns {object} assignment editor state and handlers
 */
const useTeacherAssignment = ({
    idToken,
    selectedClassroom,
    handleTeacher401,
    clearError,
    showError,
    intl,
    setIsLoading,
    phase,
    setPhase,
    vm,
    setSelectedClassroom,
    setClassrooms,
    editorLocale,
}) => {
    const { login, isCurrentLogin } = useTeacherLogin(idToken);
    const [editorPages, setEditorPages] = useState([]);
    // 'none' | 'keep' | 'new'
    const [starterMode, setStarterMode] = useState('none');
    // For 'new': where the sb3 bytes come from on save
    // {source: 'current-project'} | {source: 'file', blob, name}
    const [starterSource, setStarterSource] = useState(null);
    const [hasExistingStarter, setHasExistingStarter] = useState(false);
    // "Peer view" (#1208): 'none' | 'always' | 'afterSubmit'.
    const [peerView, setPeerView] = useState('none');
    // Mesh group size limit (#1257): lives on the classroom item (PATCH
    // /classrooms/{id}), not the assignment content, but is saved with it.
    const [meshGroupLimit, setMeshGroupLimit] = useState(
        normalizeMeshGroupLimit(selectedClassroom && selectedClassroom.meshGroupLimit),
    );
    const [isSaving, setIsSaving] = useState(false);
    // The stored peer view, so the editor can mark an
    // unsaved choice (#1303 review Q1). Updated on each (re)load, i.e. also
    // right after a save.
    const [savedPeerView, setSavedPeerView] = useState('none');
    // Lesson settings (#1598): the editor draft (null = no lesson) and the
    // stored `lesson` field, to mark unsaved changes and to send `lesson`
    // only when it changed (an unchanged one — even of a course this version
    // does not know — is kept by omitting it).
    const [lessonDraft, setLessonDraft] = useState(null);
    const [savedLesson, setSavedLesson] = useState(null);
    // The standard assignment it comes from (#3037): the stored `{id, version}` and
    // the one the editor holds (another version after［新しい版の内容にする］, until
    // ［課題を保存］stores it). The new version is put in only when the teacher asks.
    const [standardSource, setStandardSource] = useState(null);
    const [savedStandardSource, setSavedStandardSource] = useState(null);
    // ［違いを見る］: null (closed) | {status: 'loading' | 'ready' | 'failed', version, items}
    const [standardDiff, setStandardDiff] = useState(null);
    // What［新しい版の内容にする］put in (not saved yet), for the note:
    // null | {version, starter} (starter: the new version's starter replaced the editor's).
    const [standardApplied, setStandardApplied] = useState(null);
    const standardInfo = useStandardSource(standardSource);
    // The pages and the starter as loaded (or last saved), so the ✕ of the
    // detail can tell whether leaving loses a change (#2089 N3).
    const [savedPages, setSavedPages] = useState([]);
    const [savedStarterMode, setSavedStarterMode] = useState('none');
    // The lesson description (#1780): the assignment created with
    // ［＋ 作成 ▾］→「レッスン」 (its id until its editor is loaded), whether the
    // lesson panel should open by itself, whether the lesson was changed while
    // the panel was open, and the in-page「上書きしますか？」question.
    const lessonStartIdRef = useRef(null);
    const [lessonPanelAutoOpen, setLessonPanelAutoOpen] = useState(false);
    const lessonTouchedRef = useRef(false);
    // The description the teacher answered［いいえ］to: not asked again.
    const declinedDescriptionRef = useRef(null);
    const [descriptionQuestion, setDescriptionQuestion] = useState(false);
    // ［スターターから説明を作る］(#2517): 'idle' | 'confirm' (page 1 has text: asked
    // before the AI is called, so a［やめる］costs nothing) | 'running' | 'drafted' | 'failed'.
    const [starterDescribe, setStarterDescribe] = useState(STARTER_DESCRIBE_IDLE);
    // Bumped by each press and each reset (another assignment loaded, the starter
    // changed or removed): a draft that comes back after that is dropped instead of
    // landing in the wrong page 1.
    const starterDescribeRunRef = useRef(0);
    const resetStarterDescribe = useCallback(() => {
        starterDescribeRunRef.current += 1;
        setStarterDescribe(STARTER_DESCRIBE_IDLE);
    }, []);
    // Another starter chosen: drop a draft still on its way (it is of the old starter)
    // and the question, but keep the note on a draft already in page 1.
    const dropStarterDescribeRun = useCallback(() => {
        starterDescribeRunRef.current += 1;
        setStarterDescribe((s) => (s.status === 'running' || s.status === 'confirm' ? STARTER_DESCRIBE_IDLE : s));
    }, []);
    const descriptionLocale = editorLocale || intl.locale;
    const describe = useCallback(
        (draft) =>
            buildLessonDescription({ course: draft && findCourse(draft.courseId), draft, locale: descriptionLocale }),
        [descriptionLocale],
    );

    /** Release blob preview URLs to avoid leaking object URLs. */
    const releasePreviews = useCallback((pages) => {
        for (const page of pages) {
            if (page.previewUrl) URL.revokeObjectURL(page.previewUrl);
        }
    }, []);

    /** Load the saved assignment content into the editor state (no phase change). */
    const loadAssignmentEditor = useCallback(async () => {
        if (!selectedClassroom) return;
        // ［＋ 作成 ▾］→「レッスン」is used by the first load of that assignment
        // only; any load (another assignment, or one that fails) drops it so
        // it never fires later by surprise (#1785 FYI3).
        const startLesson = lessonStartIdRef.current === selectedClassroom.classroomId;
        lessonStartIdRef.current = null;
        clearError();
        setIsLoading(true);
        try {
            const data = await classroomAPI.getAssignment(idToken, selectedClassroom.classroomId);
            if (!isCurrentLogin(login)) return;
            const assignment = data.assignment;
            const pages = (assignment?.pages || []).map((page) => ({
                text: page.text,
                imageKey: page.imageKey || null,
                imageUrl: page.imageUrl || null,
            }));
            let loadedPages = pages.length > 0 ? pages : [{ text: '' }];
            // Before the lesson description below: that text is not saved yet.
            setSavedPages(loadedPages);
            const hasStarter = !!assignment?.starterKey;
            setHasExistingStarter(hasStarter);
            setStarterMode(hasStarter ? 'keep' : 'none');
            setSavedStarterMode(hasStarter ? 'keep' : 'none');
            setStarterSource(null);
            setPeerView(normalizePeerView(data.peerView));
            setSavedPeerView(normalizePeerView(data.peerView));
            setSavedLesson(data.lesson || null);
            setSavedStandardSource(data.standardSource || null);
            setStandardSource(data.standardSource || null);
            setStandardDiff(null);
            setStandardApplied(null);
            // Challenges the course no longer has are left out (#1765 FYI2).
            let draft = lessonDraftFromSaved(data.lesson || null, data.lesson && findCourse(data.lesson.courseId));
            // ［＋ 作成 ▾］→「レッスン」(#1780): the new assignment starts with the
            // first lesson chosen (not saved yet) and its description in the
            // empty page, and the lesson panel opens.
            if (startLesson && !draft) {
                draft = firstLessonDraft();
                if (draft && pagesAreEmpty(loadedPages)) {
                    loadedPages = overwriteDescriptionPages(loadedPages, describe(draft));
                }
            }
            setEditorPages(loadedPages);
            setLessonDraft(draft);
            setLessonPanelAutoOpen(startLesson && Boolean(draft));
            lessonTouchedRef.current = false;
            declinedDescriptionRef.current = null;
            setDescriptionQuestion(false);
            resetStarterDescribe();
        } catch (err) {
            if (!isCurrentLogin(login)) return;
            if (err.status === 401) {
                handleTeacher401();
                return;
            }
            showError(translateError(intl, err));
        } finally {
            setIsLoading(false);
        }
    }, [
        idToken,
        login,
        isCurrentLogin,
        selectedClassroom,
        clearError,
        showError,
        intl,
        setIsLoading,
        setPhase,
        handleTeacher401,
        describe,
        resetStarterDescribe,
    ]);

    // The description tab is the detail view's default — keep the editor
    // in sync with the opened assignment.
    // Until the opened assignment is read, the editor still holds the one before it: those
    // changes were already given up, so they do not count as not saved (#5831).
    const [isOpening, setIsOpening] = useState(false);
    const openingRunRef = useRef(0);
    useEffect(() => {
        if (phase === 'teacher-class-detail' && selectedClassroom) {
            openingRunRef.current += 1;
            const run = openingRunRef.current;
            setIsOpening(true);
            loadAssignmentEditor().finally(() => {
                if (openingRunRef.current === run) setIsOpening(false);
            });
        }
        // loadAssignmentEditor identity changes with the classroom — the two
        // deps below are the actual triggers.
    }, [phase === 'teacher-class-detail', selectedClassroom && selectedClassroom.classroomId]);

    // Follow the opened classroom's stored value (also after a save updates
    // it). Not part of loadAssignmentEditor: its post-save reload closes over
    // the pre-save classroom and would put the old value back. Re-entering the
    // detail view also resets it, so an unsaved choice does not come back when
    // the same assignment is opened again.
    const storedMeshGroupLimit = normalizeMeshGroupLimit(selectedClassroom && selectedClassroom.meshGroupLimit);
    useEffect(() => {
        setMeshGroupLimit(storedMeshGroupLimit);
    }, [phase === 'teacher-class-detail', selectedClassroom && selectedClassroom.classroomId, storedMeshGroupLimit]);

    const savedSettings = useMemo(
        () => ({
            peerView: savedPeerView,
            meshGroupLimit: storedMeshGroupLimit,
        }),
        [savedPeerView, storedMeshGroupLimit],
    );

    const hasUnsavedChanges =
        !isOpening &&
        hasUnsavedAssignmentChanges({
            pages: editorPages,
            savedPages,
            starterMode,
            savedStarterMode,
            peerView,
            savedPeerView,
            meshGroupLimit,
            savedMeshGroupLimit: storedMeshGroupLimit,
            lessonChanged: lessonChanges(lessonDraft, savedLesson).any,
            standardSourceChanged: !sameStandardSource(standardSource, savedStandardSource),
        });

    const { newerVersion: standardNewerVersion, loadVersion: loadStandardVersion } = standardInfo;

    /** ［違いを見る］: opens (reads the new version) or closes the list of differences. */
    const handleToggleStandardDiff = useCallback(async () => {
        if (standardDiff || !standardNewerVersion || !standardInfo.assignment) {
            setStandardDiff(null);
            return;
        }
        const version = standardNewerVersion;
        const current = standardInfo.assignment;
        setStandardDiff({ status: 'loading', version, items: [] });
        try {
            const next = await loadStandardVersion(version);
            setStandardDiff((d) =>
                d && d.version === version
                    ? {
                          status: 'ready',
                          version,
                          items: standardAssignmentDiff(current, next, {
                              lessonsText: (lessons) => standardLessonsText(intl, lessons),
                          }),
                      }
                    : d,
            );
        } catch {
            setStandardDiff((d) => (d && d.version === version ? { status: 'failed', version, items: [] } : d));
        }
    }, [standardDiff, standardNewerVersion, standardInfo.assignment, loadStandardVersion, intl]);

    /**
     * ［新しい版の内容にする］: page 1, the lesson, the starter (when the new version has one)
     * and the kept version become those of the new version in the editor. Nothing is saved:
     * the teacher reads it and saves with［課題を保存］. A version without a starter leaves
     * the editor's starter as it is (the teacher may have put it in).
     * @returns {Promise<boolean>} true once the new version is in the editor (the editor then
     *     moves the focus to page 1's text, #3475), false when nothing changed
     */
    const handleApplyStandardVersion = useCallback(async () => {
        if (!standardNewerVersion) return false;
        const version = standardNewerVersion;
        try {
            const next = await loadStandardVersion(version);
            const content = standardAssignmentContent(next, {
                baseUrl: standardInfo.baseUrl,
                messages: standardTextMessages(intl),
                courses: COURSES,
            });
            // Read the starter before changing anything, so a failure changes nothing.
            let starterFile = null;
            if (content.starterUrl) {
                const response = await fetch(content.starterUrl);
                if (!response.ok) throw new Error(`Failed to load ${content.starterUrl}`);
                const blob = await response.blob();
                starterFile = { blob, name: String(next.starter).split('/').pop() };
            }
            setEditorPages((pages) => pagesWithStandardContent(pages, content));
            setLessonDraft(
                content.lesson ? lessonDraftFromSaved(content.lesson, findCourse(content.lesson.courseId)) : null,
            );
            if (starterFile) {
                setStarterMode('new');
                setStarterSource({ source: 'file', blob: starterFile.blob, name: starterFile.name });
                dropStarterDescribeRun();
            }
            setStandardSource(content.standardSource);
            setStandardApplied({ version, starter: !!starterFile });
            setStandardDiff(null);
            return true;
        } catch {
            showError(intl.formatMessage(messages.standardLoadFailed));
            return false;
        }
    }, [standardNewerVersion, loadStandardVersion, standardInfo.baseUrl, intl, showError, dropStarterDescribeRun]);

    const standard = useMemo(
        () =>
            standardSource
                ? {
                      source: standardSource,
                      savedSource: savedStandardSource,
                      status: standardInfo.status,
                      assignment: standardInfo.assignment,
                      baseUrl: standardInfo.baseUrl,
                      newerVersion: standardNewerVersion,
                      appliedVersion: standardApplied ? standardApplied.version : null,
                      appliedStarter: !!(standardApplied && standardApplied.starter),
                      diff: standardDiff,
                      onToggleDiff: handleToggleStandardDiff,
                      onApplyNewVersion: handleApplyStandardVersion,
                  }
                : null,
        [
            standardSource,
            savedStandardSource,
            standardInfo.status,
            standardInfo.assignment,
            standardInfo.baseUrl,
            standardNewerVersion,
            standardApplied,
            standardDiff,
            handleToggleStandardDiff,
            handleApplyStandardVersion,
        ],
    );

    const handleAddPage = useCallback(() => {
        setEditorPages((pages) => (pages.length >= MAX_ASSIGNMENT_PAGES ? pages : [...pages, { text: '' }]));
    }, []);

    const handleRemovePage = useCallback((index) => {
        setEditorPages((pages) => {
            const removed = pages[index];
            if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
            return pages.filter((_, i) => i !== index);
        });
    }, []);

    const handleMovePage = useCallback((index, delta) => {
        setEditorPages((pages) => moveItem(pages, index, index + delta));
    }, []);

    const handleChangePageText = useCallback((index, text) => {
        setEditorPages((pages) => pages.map((page, i) => (i === index ? { ...page, text } : page)));
    }, []);

    const handleAttachPageImage = useCallback(
        (index, file) => {
            if (!file) return;
            if (!ASSIGNMENT_IMAGE_CONTENT_TYPES.includes(file.type)) {
                showError(intl.formatMessage(messages.badImageType));
                return;
            }
            clearError();
            setEditorPages((pages) =>
                pages.map((page, i) => {
                    if (i !== index) return page;
                    if (page.previewUrl) URL.revokeObjectURL(page.previewUrl);
                    return {
                        text: page.text,
                        newImageBlob: file,
                        newImageType: file.type,
                        previewUrl: URL.createObjectURL(file),
                    };
                }),
            );
        },
        [clearError, showError, intl],
    );

    const handleRemovePageImage = useCallback((index) => {
        setEditorPages((pages) =>
            pages.map((page, i) => {
                if (i !== index) return page;
                if (page.previewUrl) URL.revokeObjectURL(page.previewUrl);
                return { text: page.text };
            }),
        );
    }, []);

    const handleUseCurrentProjectAsStarter = useCallback(() => {
        clearError();
        setStarterMode('new');
        setStarterSource({ source: 'current-project' });
        dropStarterDescribeRun();
    }, [clearError, dropStarterDescribeRun]);

    const handleUseFileAsStarter = useCallback(
        (file) => {
            if (!file) return;
            clearError();
            setStarterMode('new');
            setStarterSource({ source: 'file', blob: file, name: file.name });
            dropStarterDescribeRun();
        },
        [clearError, dropStarterDescribeRun],
    );

    const handleChangePeerView = useCallback((value) => {
        setPeerView(normalizePeerView(value));
    }, []);

    const handleChangeMeshGroupLimit = useCallback((value) => {
        setMeshGroupLimit(normalizeMeshGroupLimit(value));
    }, []);

    // The description in the page follows the lesson while the page is empty
    // or still holds the generated text; pages the teacher wrote are only
    // replaced after［はい］(handleLessonPanelClose).
    const handleChangeLesson = useCallback(
        (draft) => {
            const next = draft || null;
            const previousText = describe(lessonDraft);
            const nextText = describe(next);
            setEditorPages((pages) => autoDescriptionPages(pages, previousText, nextText) || pages);
            setLessonDraft(next);
            // Only a change of the description itself is worth asking about
            // (scoring etc. does not change it · #1785 Q2).
            if (previousText !== nextText) lessonTouchedRef.current = true;
            setDescriptionQuestion(false);
        },
        [describe, lessonDraft],
    );

    /** Closing the lesson panel (✕・外・Escape) asks about overwriting the page. */
    const handleLessonPanelClose = useCallback(() => {
        const touched = lessonTouchedRef.current;
        lessonTouchedRef.current = false;
        if (touched && shouldAskOverwrite(editorPages, describe(lessonDraft), declinedDescriptionRef.current)) {
            setDescriptionQuestion(true);
        }
    }, [editorPages, describe, lessonDraft]);

    const handleAnswerDescriptionQuestion = useCallback(
        (overwrite) => {
            setDescriptionQuestion(false);
            const text = describe(lessonDraft);
            if (!overwrite) {
                declinedDescriptionRef.current = text;
                return;
            }
            if (text) setEditorPages((pages) => overwriteDescriptionPages(pages, text));
        },
        [describe, lessonDraft],
    );

    const handleLessonPanelAutoOpened = useCallback(() => setLessonPanelAutoOpen(false), []);

    /**
     * ［＋ 作成 ▾］→「レッスン」: remember the new assignment so its editor
     * starts with the first lesson when it is loaded.
     * @param {string} classroomId - the new assignment
     */
    const requestLessonStart = useCallback((classroomId) => {
        lessonStartIdRef.current = classroomId || null;
    }, []);

    const handleRemoveStarter = useCallback(() => {
        setStarterMode('none');
        setStarterSource(null);
        resetStarterDescribe();
    }, [resetStarterDescribe]);

    /**
     * The project.json of the starter as it is now in the editor: the chosen file, the
     * open project, or the saved starter (downloaded).
     * @returns {Promise<?object>} the parsed project, or null when there is none
     */
    const readStarterProject = useCallback(async () => {
        const fromZip = async (bytes) => {
            const zip = await JSZip.loadAsync(bytes);
            const file = zip.file('project.json');
            return file ? JSON.parse(await file.async('string')) : null;
        };
        if (starterMode === 'new') {
            if (starterSource?.source === 'file') return fromZip(starterSource.blob);
            if (!(await putLessonProgramInProject())) throw new Error('the program cannot be converted');
            return JSON.parse(vm.toJSON());
        }
        if (starterMode === 'keep' && selectedClassroom) {
            const data = await classroomAPI.getAssignment(idToken, selectedClassroom.classroomId);
            const url = data && data.assignment && data.assignment.starterUrl;
            if (!url) return null;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`download ${response.status}`);
            return fromZip(await response.arrayBuffer());
        }
        return null;
    }, [starterMode, starterSource, vm, selectedClassroom, idToken]);

    /**
     * ［スターターから説明を作る］(#2517): the AI drafts the description from the starter
     * (`describe` with no works) into page 1. When page 1 already has text, the first
     * press only asks; `{confirmed: true}` (［置きかえる］) goes on. Nothing is saved.
     * @param {{confirmed: boolean}} [options] - the teacher agreed to replace page 1
     */
    const handleDescribeFromStarter = useCallback(
        async ({ confirmed = false } = {}) => {
            if (!selectedClassroom || !canDescribeFromStarter(starterMode)) return;
            if (starterDescribe.status === 'running') return;
            if (!confirmed && pageOneHasText(editorPages)) {
                setStarterDescribe({ status: 'confirm', message: '' });
                return;
            }
            const run = ++starterDescribeRunRef.current;
            const stale = () => run !== starterDescribeRunRef.current;
            const failWith = (message) => setStarterDescribe({ status: 'failed', message });
            setStarterDescribe({ status: 'running', message: '' });
            let starterPseudocode = '';
            try {
                const project = await readStarterProject();
                starterPseudocode = project ? analyzeProject(project).pseudocode || '' : '';
            } catch (err) {
                if (err && err.status === 401) {
                    if (!stale()) setStarterDescribe(STARTER_DESCRIBE_IDLE);
                    handleTeacher401();
                    return;
                }
                if (stale()) return;
                failWith(intl.formatMessage(messages.starterDescribeReadFailed));
                return;
            }
            if (stale()) return;
            const payload = buildStarterDescribeRequest({
                assignmentName: selectedClassroom.assignmentName,
                starterPseudocode,
            });
            if (!payload) {
                failWith(intl.formatMessage(messages.starterDescribeNoBlocks));
                return;
            }
            try {
                const data = await classroomAPI.evaluateSubmissions(idToken, selectedClassroom.classroomId, payload);
                if (stale()) return;
                const text = String((data && data.description) || '').trim();
                // An empty answer would only wipe page 1: keep it and say so.
                if (!text) {
                    failWith(translateError(intl, {}));
                    return;
                }
                setEditorPages((pages) => pagesWithDraftDescription(pages, text));
                setStarterDescribe({ status: 'drafted', message: '' });
            } catch (err) {
                if (err && err.status === 401) {
                    if (!stale()) setStarterDescribe(STARTER_DESCRIBE_IDLE);
                    handleTeacher401();
                    return;
                }
                if (stale()) return;
                failWith(translateError(intl, err));
            }
        },
        [
            selectedClassroom,
            starterMode,
            starterDescribe.status,
            editorPages,
            readStarterProject,
            idToken,
            intl,
            handleTeacher401,
        ],
    );

    /** ［やめる］on the question before replacing page 1. */
    const handleCancelDescribeFromStarter = useCallback(() => setStarterDescribe(STARTER_DESCRIBE_IDLE), []);

    const handleSaveAssignment = useCallback(async () => {
        if (!selectedClassroom) return;
        const validation = validateEditorPages(editorPages);
        if (validation) {
            showError(
                intl.formatMessage(messages[validation.error], {
                    page: (validation.pageIndex ?? 0) + 1,
                }),
            );
            return;
        }
        const lessonChanged = lessonChanges(lessonDraft, savedLesson).any;
        const lessonError = lessonChanged
            ? validateLessonDraft(lessonDraft, lessonDraft && findCourse(lessonDraft.courseId))
            : null;
        if (lessonError) {
            showError(
                intl.formatMessage(
                    lessonError === 'unknownCourse' ? messages.lessonUnknownCourse : messages.lessonNoChallenges,
                ),
            );
            return;
        }
        clearError();
        setIsSaving(true);
        try {
            // Resolve the starter bytes first so a broken project fails fast
            // before the server-side assignment is replaced.
            let starterData = null;
            if (starterMode === 'new') {
                if (starterSource?.source === 'file') {
                    starterData = starterSource.blob;
                } else if (isSaveStopped()) {
                    // 通し練習で時間を計っているあいだは、いまの作品をひな形にしない
                    showError(intl.formatMessage(answerMessage('practice.saveStopped')));
                    return;
                } else {
                    try {
                        // 答えを書く問題のレッスンのあいだは、見えているプログラムを作品に入れてから
                        if (!(await putLessonProgramInProject())) throw new Error('the program cannot be converted');
                        starterData = await vm.saveProjectSb3();
                    } catch {
                        showError(intl.formatMessage(messages.starterSaveFailed));
                        return;
                    }
                }
            }

            const payload = buildAssignmentPayload(editorPages, starterMode, peerView);
            if (lessonChanged) payload.lesson = buildLessonPayload(lessonDraft);
            const standardChanged = !sameStandardSource(standardSource, savedStandardSource);
            if (standardChanged) payload.standardSource = standardSource;
            const result = await classroomAPI.setAssignment(idToken, selectedClassroom.classroomId, payload);

            // Upload newly attached images / starter to the presigned URLs.
            const uploads = [];
            (result.imageUploadUrls || []).forEach((url, i) => {
                if (url && editorPages[i]?.newImageBlob) {
                    uploads.push(
                        classroomAPI.uploadToPresignedUrl(
                            url,
                            editorPages[i].newImageBlob,
                            editorPages[i].newImageType,
                        ),
                    );
                }
            });
            if (result.starterUploadUrl && starterData) {
                uploads.push(
                    classroomAPI.uploadToPresignedUrl(
                        result.starterUploadUrl,
                        starterData,
                        'application/octet-stream',
                    ),
                );
            }
            await Promise.all(uploads);

            // The members / progress tabs fetch lesson progress only for lesson
            // assignments (#1602): follow a lesson that was just added or removed.
            if (lessonChanged && setSelectedClassroom) {
                const hasLesson = Boolean(payload.lesson);
                const { classroomId } = selectedClassroom;
                setSelectedClassroom((c) => (c && c.classroomId === classroomId ? { ...c, hasLesson } : c));
            }

            // The board shows「📘 第 N 時」from the classroom's standardSource.
            if (standardChanged) {
                const { classroomId } = selectedClassroom;
                const apply = (c) => (c && c.classroomId === classroomId ? { ...c, standardSource } : c);
                if (setSelectedClassroom) setSelectedClassroom(apply);
                if (setClassrooms) setClassrooms((prev) => prev.map(apply));
            }

            if (meshGroupLimit !== normalizeMeshGroupLimit(selectedClassroom.meshGroupLimit)) {
                const { classroomId } = selectedClassroom;
                await classroomAPI.updateClassroom(idToken, classroomId, { meshGroupLimit });
                const apply = (c) => (c && c.classroomId === classroomId ? { ...c, meshGroupLimit } : c);
                if (setSelectedClassroom) setSelectedClassroom(apply);
                if (setClassrooms) setClassrooms((prev) => prev.map(apply));
            }

            releasePreviews(editorPages);
            setStarterSource(null);
            // Embedded in the description tab: reload the saved content so
            // image previews point at fresh signed URLs.
            await loadAssignmentEditor();
        } catch (err) {
            if (err.status === 401) {
                handleTeacher401();
                return;
            }
            showError(translateError(intl, err));
        } finally {
            setIsSaving(false);
        }
    }, [
        idToken,
        selectedClassroom,
        editorPages,
        starterMode,
        starterSource,
        peerView,
        meshGroupLimit,
        lessonDraft,
        savedLesson,
        standardSource,
        savedStandardSource,
        vm,
        clearError,
        showError,
        intl,
        setPhase,
        handleTeacher401,
        releasePreviews,
        setSelectedClassroom,
        setClassrooms,
    ]);

    return {
        editorPages,
        starterMode,
        starterSource,
        hasExistingStarter,
        isSaving,
        peerView,
        meshGroupLimit,
        savedSettings,
        lessonDraft,
        savedLesson,
        standard,
        hasUnsavedChanges,
        loadAssignmentEditor,
        handleAddPage,
        handleRemovePage,
        handleMovePage,
        handleChangePageText,
        handleAttachPageImage,
        handleRemovePageImage,
        handleUseCurrentProjectAsStarter,
        handleUseFileAsStarter,
        handleRemoveStarter,
        handleChangePeerView,
        handleChangeMeshGroupLimit,
        handleChangeLesson,
        handleSaveAssignment,
        lessonPanelAutoOpen,
        descriptionQuestion,
        handleLessonPanelClose,
        handleLessonPanelAutoOpened,
        handleAnswerDescriptionQuestion,
        requestLessonStart,
        starterDescribe,
        handleDescribeFromStarter,
        handleCancelDescribeFromStarter,
    };
};

export default useTeacherAssignment;
