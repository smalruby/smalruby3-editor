/**
 * Student submission hook.
 *
 * Manages the submit-confirm flow: thumbnail capture, block screenshots,
 * project upload, and progress tracking.
 */
import { useCallback, useRef, useState } from 'react';
import analytics from '../lib/analytics';
import { renderBlocksToCanvas } from '../lib/blocks-screenshot.js';
import classroomAPI from '../lib/classroom-api.js';
import { workMarkOf } from '../lib/classroom-open-work.js';
import { CLASSROOM_STUDENT_EVENTS, secondsSince } from '../lib/classroom-student-analytics.js';
import { submittedWorkMarkOf } from '../lib/classroom-unsent-changes.js';
import { captureStage } from '../lib/classroom-work-images.js';
import { stopSaveInLesson } from '../lib/lessons/answer-problems/lesson-save-stop.js';
import { activeNow } from '../lib/lessons/lesson-analytics.js';
import { getProjectThumbnail } from '../lib/store-project-thumbnail.js';
import { isMobileGuiNow } from '../lib/use-is-mobile-gui.js';
import {
    clearClassroomSession,
    clearSubmissionThumbnail,
    closeClassroomModal,
    setPendingSubmission,
    setStudentSubmitting,
    setStudentWork,
    setSubmissionStatus,
    setSubmittedWorkMark,
} from '../reducers/classroom.js';
import { extractKickReason, logSessionCleared, translateStudentError } from './classroom-error-utils.js';

// Server-side limit of each screenshotLabels entry (#1239).
const MAX_SCREENSHOT_LABEL_LENGTH = 100;

// How long after the failure is known a submission may still be confirmed by the server (its clock is not ours).
const ANSWER_MARGIN_MS = 5000;

const noTrack = () => {};

/**
 * @param {object} params - hook dependencies
 * @param {object} params.classroomState - Redux classroom state
 * @param {object} params.vm - Scratch VM instance
 * @param {object|null} params.scratchBlocks - scratchBlocks instance
 * @param {{name: string, written: boolean}} params.workName - the name of the work, and whether the student wrote it
 *   (use-student-work-name.js)
 * @param {Function} params.dispatch - Redux dispatch
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.showError - error display helper
 * @param {Function} params.showSessionExpiredError - session-expired error helper
 * @param {Function} params.returnToSeats - (joinCode) => Promise<boolean>: show the seat numbers
 *   again after the session was lost; false when it could not
 * @param {object} params.intl - react-intl intl object
 * @param {Function} params.setIsLoading - loading state setter
 * @param {Function} params.setPhase - phase setter
 * @param {Function} [params.targetCodeToBlocks] - converts the edited Ruby code to blocks
 *     (from RubyToBlocksConverterHOC)
 * @param {Function} [params.onSubmitted] - called when the confirmation submitted the work; answers whether it
 *     showed the next screen by itself (EPIC #5514: back to the round of the look back screen)
 * @param {Function} [params.track] - sends a classroom_student GA event (#1831)
 * @returns {object} submit state and handler functions
 */
const useStudentSubmit = ({
    classroomState,
    vm,
    scratchBlocks,
    workName,
    dispatch,
    clearError,
    showError,
    showSessionExpiredError,
    returnToSeats,
    intl,
    setIsLoading,
    setPhase,
    targetCodeToBlocks,
    onSubmitted = null,
    track = noTrack,
}) => {
    // When the confirmation was opened (activeNow clock), for the GA seconds (#1831).
    const openedAtRef = useRef(null);
    const trackResult = useCallback(
        (result) =>
            track(CLASSROOM_STUDENT_EVENTS.SUBMIT_RESULT, {
                result,
                seconds: secondsSince(openedAtRef.current, activeNow()),
            }),
        [track],
    );
    const [thumbnailDataUrl, setThumbnailDataUrl] = useState(null);
    const [submitProgress, setSubmitProgress] = useState(null);
    // Sending the submission (#1795). Kept apart from the modal's isLoading,
    // which verify-session also sets: the confirmation opened from the menu bar
    // must not read 「提出中...」 before the student has confirmed.
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Where 「やめる」 goes: null closes the modal (the menu bar's 「提出する」, #1795); a phase goes back
    // to it (「提出してから移る」 goes back to where the move was asked, #3848); a function goes back by itself.
    const cancelToRef = useRef(null);

    /**
     * Open the submit confirmation.
     * @param {object} [options] - options
     * @param {?(string|Function)} [options.cancelTo] - the phase 「やめる」 goes back to (default: close the modal)
     */
    const handleStartSubmit = useCallback(
        ({ cancelTo = null } = {}) => {
            cancelToRef.current = cancelTo;
            clearError();
            // If the student manually picked a submission thumbnail (stage-header button),
            // reuse it; otherwise auto-capture the current stage frame as before (#631).
            if (classroomState.submissionThumbnail) {
                setThumbnailDataUrl(classroomState.submissionThumbnail);
            } else {
                setThumbnailDataUrl(null);
                if (vm && vm.renderer) {
                    getProjectThumbnail(vm, (dataUrl) => {
                        setThumbnailDataUrl(dataUrl);
                    });
                }
            }
            openedAtRef.current = activeNow();
            setPhase('student-submit-confirm');
        },
        [vm, clearError, setPhase, classroomState.submissionThumbnail],
    );

    const captureBlockScreenshots = useCallback(async () => {
        // Sprite names travel with the images (#1208) so the peer viewer can
        // tell which sprite each block image belongs to.
        const empty = { blobs: [], labels: [] };
        if (!vm || !scratchBlocks) return empty;
        const workspace = scratchBlocks.getMainWorkspace();
        if (!workspace) return empty;

        const originalTargetId = vm.editingTarget?.id;
        const allTargets = vm.runtime.targets.filter((t) => !t.isOriginal === false || t.isOriginal);
        const targetsWithBlocks = allTargets.filter((t) => {
            const blocks = t.blocks._blocks;
            return blocks && Object.keys(blocks).length > 0;
        });

        const blobs = [];
        const labels = [];
        for (let i = 0; i < targetsWithBlocks.length; i++) {
            const target = targetsWithBlocks[i];
            setSubmitProgress({
                current: i + 1,
                total: targetsWithBlocks.length,
                label: target.sprite.name,
            });

            vm.setEditingTarget(target.id);
            await new Promise((resolve) => {
                setTimeout(() => requestAnimationFrame(resolve), 100);
            });

            try {
                const costumeDataUri = target.sprite.costumes[target.currentCostume]?.asset?.encodeDataURI();
                const canvas = await renderBlocksToCanvas(workspace, costumeDataUri);
                if (!canvas) continue;

                const blob = await new Promise((resolve) => {
                    canvas.toBlob(resolve, 'image/png');
                });
                if (blob) {
                    blobs.push(blob);
                    labels.push(String(target.sprite.name || '').slice(0, MAX_SCREENSHOT_LABEL_LENGTH));
                }
            } catch {
                // Skip sprites that fail to capture
            }
        }

        if (originalTargetId) {
            vm.setEditingTarget(originalTargetId);
        }
        setSubmitProgress(null);
        return { blobs, labels };
    }, [vm, scratchBlocks]);

    // `thumbnail`: the image of the stage, or a function that takes it. `onDone` shows the next screen;
    // `onFailed` runs after the error is shown, before the buttons can be pressed again.
    const send = useCallback(
        async ({ thumbnail, onDone, onFailed = null }) => {
            if (!classroomState.sessionToken || !classroomState.classroomId) return;
            // 通し練習で時間を計っているあいだは、提出しない。お知らせが見えるように、窓を閉じる
            if (stopSaveInLesson(dispatch)) {
                dispatch(closeClassroomModal());
                return;
            }
            clearError();
            setIsLoading(true);
            setIsSubmitting(true);
            // The menu bar's button is disabled meanwhile: no second, concurrent submit.
            dispatch(setStudentSubmitting(true));
            // Set while the answer of the last request, which makes the submission count, is waited for.
            let completing = null;
            try {
                // Code edited in the Ruby tab is not blocks yet; submitting it as-is
                // sent a project without those blocks (#1449). Convert first, like
                // saving and running do.
                if (targetCodeToBlocks) {
                    const converter = await targetCodeToBlocks(intl);
                    if (!converter.result) {
                        // The HOC already opened the Ruby tab with the error; close
                        // the modal so the student can see it.
                        trackResult('convert_error');
                        dispatch(setStudentSubmitting(false));
                        dispatch(closeClassroomModal());
                        return;
                    }
                    await converter.apply();
                }

                const { blobs: screenshotBlobs, labels: screenshotLabels } = await captureBlockScreenshots();

                // Save and check the size before the server has a record (#2855):
                // a too-large project must not leave a submission behind.
                setSubmitProgress({ current: 0, total: 1, label: 'project' });
                const sb3Data = await vm.saveProjectSb3();
                const MAX_FILE_SIZE = 10 * 1024 * 1024;
                if (sb3Data.byteLength > MAX_FILE_SIZE) {
                    const sizeMB = (sb3Data.byteLength / (1024 * 1024)).toFixed(1);
                    throw new Error(
                        intl.formatMessage(
                            {
                                defaultMessage: 'Project is too large ({size}MB). Maximum size is 10MB.',
                                description: 'File too large error',
                                id: 'gui.classroom.error.fileTooLarge',
                            },
                            { size: sizeMB },
                        ),
                    );
                }

                // `confirm`: the server keeps the previous submission until the
                // upload is confirmed below, so a failed upload leaves no submission
                // the teacher cannot open (#2855).
                const submissionData = await classroomAPI.createSubmission(
                    classroomState.sessionToken,
                    classroomState.classroomId,
                    workName.name,
                    screenshotBlobs.length,
                    screenshotLabels,
                    { confirm: true, projectNameWritten: workName.written },
                );

                const createdAt = Date.now();

                await classroomAPI.uploadToPresignedUrl(
                    submissionData.uploadUrl,
                    sb3Data,
                    'application/octet-stream',
                );

                const thumbnailUrl = typeof thumbnail === 'function' ? await thumbnail() : thumbnail;
                if (thumbnailUrl) {
                    const thumbnailBlob = await fetch(thumbnailUrl).then((r) => r.blob());
                    await classroomAPI.uploadToPresignedUrl(
                        submissionData.thumbnailUploadUrl,
                        thumbnailBlob,
                        'image/png',
                    );
                }

                if (screenshotBlobs.length > 0 && submissionData.screenshotUploadUrls) {
                    await Promise.all(
                        screenshotBlobs.map((blob, i) =>
                            classroomAPI.uploadToPresignedUrl(
                                submissionData.screenshotUploadUrls[i],
                                blob,
                                'image/png',
                            ),
                        ),
                    );
                }

                completing = { from: Date.parse(submissionData.submittedAt), createdAt };
                const completed = await classroomAPI.completeSubmission(
                    classroomState.sessionToken,
                    classroomState.classroomId,
                    submissionData.submissionId,
                );

                completing = null;

                setSubmitProgress(null);
                const submittedAt = completed?.submittedAt || submissionData.submittedAt;
                dispatch(setSubmissionStatus('submitted', submittedAt));
                // What changes from here is not submitted (#5301). Marked now rather than when the project was
                // saved above: taking the block images switches the sprite, and its redraw can report a change
                // late. The student cannot edit meanwhile (this modal stays open while submitting).
                // projectChanged stays: the work is not saved to the computer or Google Drive.
                dispatch(setSubmittedWorkMark(submittedWorkMarkOf(vm)));
                dispatch(
                    setStudentWork({ mark: workMarkOf(vm), classroomId: classroomState.classroomId, submittedAt }),
                );
                // The manually picked thumbnail is consumed by this submission. Clear it so a
                // later submit auto-captures the then-current stage frame unless re-picked (#631).
                dispatch(clearSubmissionThumbnail());
                await onDone({
                    submittedAt,
                    thumbnailUrl,
                    projectName: workName.name,
                    projectNameWritten: workName.written,
                });
                trackResult('done');
                try {
                    analytics.event({
                        category: 'classroom',
                        action: 'submit',
                        label: screenshotBlobs && screenshotBlobs.length > 0 ? 'with_screenshots' : 'no_screenshots',
                    });
                } catch (_e) {
                    // Swallow analytics failures so the editor never breaks.
                }
            } catch (err) {
                setSubmitProgress(null);
                const kick = extractKickReason(err);
                const sessionLost = err.status === 401 || !!kick;
                if (completing && !sessionLost && (!err.status || err.status >= 500)) {
                    // It may have arrived (EPIC #5514): the look back screen tells by the time of the submission.
                    dispatch(
                        setPendingSubmission({
                            mark: workMarkOf(vm),
                            classroomId: classroomState.classroomId,
                            from: completing.from,
                            to: completing.from + (Date.now() - completing.createdAt) + ANSWER_MARGIN_MS,
                        }),
                    );
                }
                trackResult(sessionLost ? 'expired' : 'error');
                if (sessionLost) {
                    logSessionCleared('the submit answered', err);
                    dispatch(clearClassroomSession({ keepWorkName: true }));
                    // Another device may have taken the seat over (#5374): back to the seat numbers. The
                    // work stays open, so joining again and submitting it is all the student has to do.
                    if (!(await returnToSeats((kick && kick.joinCode) || classroomState.joinCode))) {
                        showSessionExpiredError(translateStudentError(intl, err, 'session'));
                        // Without a session the confirmation has nothing to submit to.
                        setPhase('student-join');
                    }
                } else {
                    showError(translateStudentError(intl, err, 'submit', { narrowScreen: isMobileGuiNow() }));
                    if (onFailed) await onFailed();
                }
            } finally {
                setIsLoading(false);
                setIsSubmitting(false);
                dispatch(setStudentSubmitting(false));
            }
        },
        [
            classroomState,
            vm,
            workName.name,
            workName.written,
            captureBlockScreenshots,
            targetCodeToBlocks,
            dispatch,
            clearError,
            showError,
            showSessionExpiredError,
            returnToSeats,
            intl,
            setIsLoading,
            setPhase,
            trackResult,
        ],
    );

    const handleConfirmSubmit = useCallback(
        () =>
            send({
                thumbnail: thumbnailDataUrl,
                onDone: (submission) => {
                    if (onSubmitted && onSubmitted(submission)) return;
                    // A big 「提出できました ✓」 (#1795); the menu bar turns green 「提出済み ✓」.
                    setPhase('student-submit-done');
                },
            }),
        [send, thumbnailDataUrl, onSubmitted, setPhase],
    );

    /**
     * Submit from the round of the look back screen (EPIC #5514), without the confirmation.
     * @param {object} options - {onDone, onFailed} of `send`
     * @returns {Promise<void>} settles when it is done
     */
    const submitHere = useCallback(
        (options) => {
            openedAtRef.current = activeNow();
            return send({ thumbnail: classroomState.submissionThumbnail || (() => captureStage(vm)), ...options });
        },
        [send, classroomState.submissionThumbnail, vm],
    );

    // The confirmation is opened from the menu bar's 「提出する」 (#1795), so
    // 「やめる」 goes back to the work rather than to the status view.
    // Opened by 「提出してから移る」, it goes back to where the move was asked (#3848); opened by
    // 「前回の作品を出す」 or 「この作品を出す」 on the class stream, back to that stream (#3870).
    const handleCancelSubmit = useCallback(() => {
        trackResult('cancel');
        const cancelTo = cancelToRef.current;
        cancelToRef.current = null;
        if (typeof cancelTo === 'function') {
            cancelTo();
            return;
        }
        if (cancelTo) {
            setPhase(cancelTo);
            return;
        }
        dispatch(closeClassroomModal());
    }, [dispatch, setPhase, trackResult]);

    // ［つくる］ of a work with nothing made yet (#6019): always back to the editor.
    const handleMakeWork = useCallback(() => {
        trackResult('cancel');
        dispatch(closeClassroomModal());
    }, [dispatch, trackResult]);

    return {
        thumbnailDataUrl,
        submitProgress,
        isSubmitting,
        handleStartSubmit,
        handleConfirmSubmit,
        handleCancelSubmit,
        handleMakeWork,
        submitHere,
    };
};

export default useStudentSubmit;
