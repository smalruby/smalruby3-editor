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
import { findCourse } from '../lib/lessons/courses.js';
import translateError from './classroom-error-utils.js';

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
    templateOverwriteConfirm: {
        defaultMessage: 'Replace the current pages with the template?',
        description: 'Confirm before a template replaces edited pages',
        id: 'gui.classroom.assignmentEditor.templateOverwriteConfirm',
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
}) => {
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
    const describe = useCallback(
        (draft) =>
            buildLessonDescription({ course: draft && findCourse(draft.courseId), draft, locale: intl.locale }),
        [intl.locale],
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
    useEffect(() => {
        if (phase === 'teacher-class-detail' && selectedClassroom) {
            loadAssignmentEditor();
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

    const hasUnsavedChanges = hasUnsavedAssignmentChanges({
        pages: editorPages,
        savedPages,
        starterMode,
        savedStarterMode,
        peerView,
        savedPeerView,
        meshGroupLimit,
        savedMeshGroupLimit: storedMeshGroupLimit,
        lessonChanged: lessonChanges(lessonDraft, savedLesson).any,
    });

    const handleAddPage = useCallback(() => {
        setEditorPages((pages) => (pages.length >= MAX_ASSIGNMENT_PAGES ? pages : [...pages, { text: '' }]));
    }, []);

    /**
     * Apply an official template: replaces the pages with the template's
     * pages (asks first when the editor already has content). The teacher
     * customizes the text afterwards and attaches a starter as usual.
     */
    const handleApplyTemplate = useCallback(
        (template) => {
            if (!template) return;
            setEditorPages((pages) => {
                const hasContent = pages.some((page) => (page.text || '').trim() || page.imageKey || page.previewUrl);
                if (hasContent) {
                    // eslint-disable-next-line no-alert
                    if (!window.confirm(intl.formatMessage(messages.templateOverwriteConfirm))) {
                        return pages;
                    }
                    releasePreviews(pages);
                }
                return template.pages.map((page) => ({ text: page.text }));
            });
        },
        [intl, releasePreviews],
    );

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
                } else {
                    try {
                        starterData = await vm.saveProjectSb3();
                    } catch {
                        showError(intl.formatMessage(messages.starterSaveFailed));
                        return;
                    }
                }
            }

            const payload = buildAssignmentPayload(editorPages, starterMode, peerView);
            if (lessonChanged) payload.lesson = buildLessonPayload(lessonDraft);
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
        handleApplyTemplate,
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
