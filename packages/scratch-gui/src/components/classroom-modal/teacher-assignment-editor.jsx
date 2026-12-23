/**
 * Teacher assignment editor.
 *
 * Edits the assignment content of a classroom: pages of (short text +
 * optional image) plus one optional starter project, and how students start
 * (#1202: "start from the previous submission") and whether students may
 * see classmates' submission images (#1208: "peer view"), and the mesh
 * group size limit (#1257), and the lesson settings (#1598). Kept deliberately
 * simple — a constrained format the teacher can fill in minutes.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import {
    MAX_ASSIGNMENT_PAGES,
    MAX_ASSIGNMENT_PAGE_TEXT_LENGTH,
    canDescribeFromStarter,
    normalizeMeshGroupLimit,
} from '../../lib/classroom-assignment-utils.js';
import { assignmentStartKind } from '../../lib/classroom-continue-options.js';
import { effectiveScoring, lessonChanges } from '../../lib/classroom-lesson-settings.js';
import { sameStandardSource, standardFilesFor } from '../../lib/classroom-standard-assignments.js';
import { findCourse } from '../../lib/lessons/courses.js';
import { AskAiButton } from '../ask-ai/ask-ai.jsx';
import ClassroomConfirmDialog from './classroom-confirm-dialog.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import LessonScoringField, { lessonScoringMessages } from './lesson-scoring-field.jsx';
import LessonSettingsField from './lesson-settings-field.jsx';
import MeshGroupLimitField, { meshGroupLimitMessages } from './mesh-group-limit-field.jsx';
import PanelCloseButton from './panel-close-button.jsx';
import StandardFileList from './standard-file-list.jsx';
import useEscapeLayer from './use-escape-layer.js';

const messages = defineMessages({
    peerViewNone: {
        defaultMessage: "Don't show",
        description: "Assignment editor: peer view option — students cannot see classmates' work",
        id: 'gui.classroom.assignmentEditor.peerViewNone',
    },
    peerViewAlways: {
        defaultMessage: 'Anytime',
        description: "Assignment editor: peer view option — students can always see classmates' work",
        id: 'gui.classroom.assignmentEditor.peerViewAlways',
    },
    peerViewAfterSubmit: {
        defaultMessage: 'After submitting their own',
        description: "Assignment editor: peer view option — students see classmates' work once they submit",
        id: 'gui.classroom.assignmentEditor.peerViewAfterSubmit',
    },
    starterDescribe: {
        defaultMessage: 'Draft the description from the starter',
        description: 'Assignment editor: AI button that drafts page 1 from the starter project (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribe',
    },
    starterDescribeRunning: {
        defaultMessage: 'Drafting the description…',
        description: 'Assignment editor: the starter description button while the AI is working (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribeRunning',
    },
    starterDescribeNeedsStarter: {
        defaultMessage: 'Set a starter project to use this.',
        description: 'Assignment editor: why the starter description button cannot be pressed (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribeNeedsStarter',
    },
    starterDescribeConfirm: {
        defaultMessage: "Replace page 1's text with the AI's draft?",
        description: 'Assignment editor: asked before the AI draft replaces text already in page 1 (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribeConfirm',
    },
    starterDescribeReplace: {
        defaultMessage: 'Replace',
        description: "Assignment editor: replace page 1 with the AI's draft (#2517)",
        id: 'gui.classroom.assignmentEditor.starterDescribeReplace',
    },
    starterDescribeCancel: {
        defaultMessage: 'Cancel',
        description: 'Assignment editor: keep page 1 as it is (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribeCancel',
    },
    starterDescribeDrafted: {
        defaultMessage: "This is the AI's draft. Read it, fix it, and then save.",
        description: 'Assignment editor: shown after the AI draft is put into page 1 (#2517)',
        id: 'gui.classroom.assignmentEditor.starterDescribeDrafted',
    },
    advancedSummary: {
        defaultMessage: 'Peer view: {peerView} · Mesh: {mesh}',
        description: 'Assignment editor: current values shown on the folded advanced settings',
        id: 'gui.classroom.assignmentEditor.advancedSummary',
    },
    standardNewVersion: {
        defaultMessage:
            'A new version {version} of the standard assignment "{title}" is out. This assignment does not change by itself.',
        description:
            'Assignment editor: notice that the standard assignment the assignment was made from has a new version (#3037)',
        id: 'gui.classroom.assignmentEditor.standardNewVersion',
    },
    standardShowDiff: {
        defaultMessage: 'See the differences',
        description:
            'Assignment editor: button that shows what changed in the new version of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardShowDiff',
    },
    standardHideDiff: {
        defaultMessage: 'Hide the differences',
        description:
            'Assignment editor: button that hides the differences of the new version of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardHideDiff',
    },
    standardApply: {
        defaultMessage: 'Use the new version',
        description:
            'Assignment editor: button that puts the content of the new version of the standard assignment in the editor (not saved yet)',
        id: 'gui.classroom.assignmentEditor.standardApply',
    },
    standardApplyConfirmTitle: {
        defaultMessage: 'Replace the text of page 1 and the lesson with version {version}?',
        description:
            'Assignment editor: question of the dialog before the new version of the standard assignment replaces page 1 and the lesson (#3427)',
        id: 'gui.classroom.assignmentEditor.standardApplyConfirmTitle',
    },
    standardApplyConfirmNote: {
        defaultMessage:
            'The image of page 1 and the other pages stay. When the new version has a starter, the starter is replaced too. Nothing is saved until you press [Save Assignment].',
        description:
            'Assignment editor: what happens, in the dialog before the new version of the standard assignment is put in (#3427)',
        id: 'gui.classroom.assignmentEditor.standardApplyConfirmNote',
    },
    standardApplyConfirmOk: {
        defaultMessage: 'Replace',
        description:
            'Assignment editor: button of the dialog that puts the new version of the standard assignment in (#3427)',
        id: 'gui.classroom.assignmentEditor.standardApplyConfirmOk',
    },
    standardApplyConfirmCancel: {
        defaultMessage: 'Cancel',
        description: 'Assignment editor: button of the dialog that keeps the assignment as it is (#3427)',
        id: 'gui.classroom.assignmentEditor.standardApplyConfirmCancel',
    },
    standardDiffLoading: {
        defaultMessage: 'Loading the new version…',
        description:
            'Assignment editor: the new version of the standard assignment is being read for the differences',
        id: 'gui.classroom.assignmentEditor.standardDiffLoading',
    },
    standardDiffFailed: {
        defaultMessage: 'Could not load the new version. Try again later.',
        description:
            'Assignment editor: the new version of the standard assignment could not be read for the differences',
        id: 'gui.classroom.assignmentEditor.standardDiffFailed',
    },
    standardDiffNone: {
        defaultMessage:
            'The content of the assignment is the same (only the materials or the wording outside it changed).',
        description:
            'Assignment editor: the new version of the standard assignment changes nothing the assignment holds',
        id: 'gui.classroom.assignmentEditor.standardDiffNone',
    },
    standardDiffEmpty: {
        defaultMessage: '(none)',
        description: 'Assignment editor: an empty value in the differences of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardDiffEmpty',
    },
    standardDiffTitle: {
        defaultMessage: 'Title',
        description: 'Assignment editor: the title in the differences of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardDiffTitle',
    },
    standardDiffGoal: {
        defaultMessage: 'Goal',
        description: 'Assignment editor: the goal in the differences of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardDiffGoal',
    },
    standardDiffLessons: {
        defaultMessage: 'Lessons',
        description: 'Assignment editor: the lessons in the differences of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardDiffLessons',
    },
    standardDiffProject: {
        defaultMessage: 'Name of the work',
        description: 'Assignment editor: the name of the work in the differences of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardDiffProject',
    },
    standardDiffStarter: {
        defaultMessage: 'Starter',
        description: 'Assignment editor: the starter in the differences of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardDiffStarter',
    },
    standardDiffFiles: {
        defaultMessage: 'Materials',
        description: 'Assignment editor: the materials in the differences of the standard assignment',
        id: 'gui.classroom.assignmentEditor.standardDiffFiles',
    },
    standardApplied: {
        defaultMessage:
            'The content of version {version} is in page 1 and the lesson. Save with [Save Assignment] to keep it.',
        description:
            'Assignment editor: note after the new version of the standard assignment was put in (not saved yet)',
        id: 'gui.classroom.assignmentEditor.standardApplied',
    },
    standardAppliedStarter: {
        defaultMessage:
            'The content of version {version} is in page 1, the lesson and the starter. Save with [Save Assignment] to keep it.',
        description:
            'Assignment editor: note after the new version of the standard assignment, with its starter, was put in (not saved yet)',
        id: 'gui.classroom.assignmentEditor.standardAppliedStarter',
    },
    standardMaterials: {
        defaultMessage: 'Materials of the standard assignment',
        description:
            'Assignment editor: title of the materials of the standard assignment the assignment was made from',
        id: 'gui.classroom.assignmentEditor.standardMaterials',
    },
    standardSummary: {
        defaultMessage: 'Standard assignment: version {version}',
        description: 'Assignment editor: the version of the standard assignment on the folded advanced settings',
        id: 'gui.classroom.assignmentEditor.standardSummary',
    },
    standardSetting: {
        defaultMessage: 'Standard assignment it comes from: {id} version {version}',
        description: 'Assignment editor: the id and version of the standard assignment in the advanced settings',
        id: 'gui.classroom.assignmentEditor.standardSetting',
    },
});

const STANDARD_DIFF_LABELS = {
    title: messages.standardDiffTitle,
    goal: messages.standardDiffGoal,
    lessons: messages.standardDiffLessons,
    project: messages.standardDiffProject,
    starter: messages.standardDiffStarter,
    files: messages.standardDiffFiles,
};

/**
 * 標準課題の新しい版の知らせ（#3037）: お知らせの色で、［違いを見る］［新しい版の内容にする］を付ける。
 * 作った課題は自動では変えず、先生が押したときだけ編集中の内容に入れる（保存は［課題を保存］）。
 * 先生が直したページ 1 の文やレッスンを上書きするので、入れる前にいつも確認のダイアログを出す（#3427）。
 * 入れたら知らせごと消えるので、置きかわったページ 1 の文の欄へフォーカスを移す（#3475）。
 * @param {object} props - component props
 * @param {boolean} props.disabled - 保存中
 * @param {object} props.standard - useTeacherAssignment の standard
 * @param {Function} props.onApplied - 新しい版を入れられたときに呼ぶ
 * @returns {React.ReactElement} 知らせ
 */
const StandardVersionNotice = ({ disabled, standard, onApplied }) => {
    const intl = useIntl();
    const { diff, onToggleDiff: handleToggleDiff, onApplyNewVersion } = standard;
    const empty = intl.formatMessage(messages.standardDiffEmpty);
    // Always asked (not only when the teacher changed page 1 or the lesson): a dialog that
    // shows up only sometimes is harder to understand (#3427).
    const [confirming, setConfirming] = useState(false);
    const handleAskApply = useCallback(() => setConfirming(true), []);
    const handleCancelApply = useCallback(() => setConfirming(false), []);
    const handleConfirmApply = useCallback(() => {
        setConfirming(false);
        // The notice goes away once the new version is in, which would drop the focus to the
        // top of the page: move it to page 1's text, which was just replaced (#3475). When it
        // could not be put in, the focus stays on this notice's button.
        Promise.resolve(onApplyNewVersion()).then((applied) => {
            if (applied) onApplied();
        });
    }, [onApplyNewVersion, onApplied]);
    return (
        <React.Fragment>
            <div className={styles.standardNotice} data-testid="classroom-standard-new-version" role="status">
                <div className={styles.standardNoticeRow}>
                    <span className={styles.standardNoticeText}>
                        {'📘 '}
                        {intl.formatMessage(messages.standardNewVersion, {
                            title: standard.assignment ? standard.assignment.title : standard.source.id,
                            version: standard.newerVersion,
                        })}
                    </span>
                    {/* The differences need the kept version too: no button when it could not be read. */}
                    {standard.assignment && (
                        <button
                            aria-expanded={!!diff}
                            className={styles.standardNoticeButton}
                            data-testid="classroom-standard-diff-toggle"
                            disabled={disabled}
                            type="button"
                            onClick={handleToggleDiff}
                        >
                            {intl.formatMessage(diff ? messages.standardHideDiff : messages.standardShowDiff)}
                        </button>
                    )}
                    <button
                        className={styles.standardNoticeButton}
                        data-testid="classroom-standard-apply"
                        disabled={disabled}
                        type="button"
                        onClick={handleAskApply}
                    >
                        {intl.formatMessage(messages.standardApply)}
                    </button>
                </div>
                {diff && diff.status === 'loading' && (
                    <p className={styles.standardNoticeDetail}>{intl.formatMessage(messages.standardDiffLoading)}</p>
                )}
                {diff && diff.status === 'failed' && (
                    <p className={styles.standardNoticeDetail}>{intl.formatMessage(messages.standardDiffFailed)}</p>
                )}
                {diff && diff.status === 'ready' && diff.items.length === 0 && (
                    <p className={styles.standardNoticeDetail} data-testid="classroom-standard-diff-none">
                        {intl.formatMessage(messages.standardDiffNone)}
                    </p>
                )}
                {diff && diff.status === 'ready' && diff.items.length > 0 && (
                    <dl className={styles.standardDiff} data-testid="classroom-standard-diff">
                        {diff.items.map((item) => (
                            <React.Fragment key={item.key}>
                                <dt>{intl.formatMessage(STANDARD_DIFF_LABELS[item.key])}</dt>
                                <dd data-testid={`classroom-standard-diff-${item.key}`}>
                                    <del>{item.before || empty}</del>
                                    {' → '}
                                    <ins>{item.after || empty}</ins>
                                </dd>
                            </React.Fragment>
                        ))}
                    </dl>
                )}
            </div>
            {/* Outside the notice: the notice is a live region (role="status"), and the dialog
                is a modal of its own, so it is not read out again as a status (#3427). */}
            {confirming && (
                <ClassroomConfirmDialog
                    cancelLabel={intl.formatMessage(messages.standardApplyConfirmCancel)}
                    cancelTestId="classroom-standard-apply-cancel"
                    confirmLabel={intl.formatMessage(messages.standardApplyConfirmOk)}
                    confirmTestId="classroom-standard-apply-ok"
                    testId="classroom-standard-apply-confirm"
                    title={intl.formatMessage(messages.standardApplyConfirmTitle, {
                        version: standard.newerVersion,
                    })}
                    onCancel={handleCancelApply}
                    onConfirm={handleConfirmApply}
                >
                    <p>{intl.formatMessage(messages.standardApplyConfirmNote)}</p>
                </ClassroomConfirmDialog>
            )}
        </React.Fragment>
    );
};

StandardVersionNotice.propTypes = {
    disabled: PropTypes.bool,
    onApplied: PropTypes.func.isRequired,
    standard: PropTypes.shape({
        source: PropTypes.shape({ id: PropTypes.string, version: PropTypes.string }).isRequired,
        assignment: PropTypes.object,
        newerVersion: PropTypes.string,
        diff: PropTypes.shape({
            status: PropTypes.oneOf(['loading', 'ready', 'failed']),
            items: PropTypes.arrayOf(PropTypes.object),
        }),
        onToggleDiff: PropTypes.func.isRequired,
        onApplyNewVersion: PropTypes.func.isRequired,
    }).isRequired,
};

const PEER_VIEW_MESSAGES = {
    none: messages.peerViewNone,
    always: messages.peerViewAlways,
    afterSubmit: messages.peerViewAfterSubmit,
};

const AssignmentPageEditor = ({
    index,
    page,
    pageCount,
    textRef,
    onAttachImage,
    onChangeText,
    onMove,
    onRemove,
    onRemoveImage,
}) => {
    const intl = useIntl();
    const fileInputRef = useRef(null);
    const imageUrl = page.previewUrl || page.imageUrl;

    const handleMoveUp = useCallback(() => onMove(index, -1), [onMove, index]);
    const handleMoveDown = useCallback(() => onMove(index, 1), [onMove, index]);
    const handleRemove = useCallback(() => onRemove(index), [onRemove, index]);
    const handleChangeText = useCallback((e) => onChangeText(index, e.target.value), [onChangeText, index]);
    const handleRemoveImage = useCallback(() => onRemoveImage(index), [onRemoveImage, index]);
    const handleAttachClick = useCallback(() => fileInputRef.current?.click(), []);
    const handleFileChange = useCallback(
        (e) => {
            onAttachImage(index, e.target.files?.[0]);
            e.target.value = '';
        },
        [onAttachImage, index],
    );

    return (
        <div className={styles.assignmentPage} data-testid={`classroom-assignment-page-${index}`}>
            <div className={styles.assignmentPageHeader}>
                <span className={styles.assignmentPageNumber}>
                    <FormattedMessage
                        defaultMessage="Page {number}"
                        description="Assignment editor page number label"
                        id="gui.classroom.assignmentEditor.pageNumber"
                        values={{ number: index + 1 }}
                    />
                </span>
                <span className={styles.assignmentPageActions}>
                    <button
                        className={styles.assignmentIconButton}
                        data-testid={`classroom-assignment-page-up-${index}`}
                        disabled={index === 0}
                        title={intl.formatMessage({
                            defaultMessage: 'Move up',
                            description: 'Assignment editor: move page up',
                            id: 'gui.classroom.assignmentEditor.moveUp',
                        })}
                        onClick={handleMoveUp}
                    >
                        {'↑'}
                    </button>
                    <button
                        className={styles.assignmentIconButton}
                        data-testid={`classroom-assignment-page-down-${index}`}
                        disabled={index === pageCount - 1}
                        title={intl.formatMessage({
                            defaultMessage: 'Move down',
                            description: 'Assignment editor: move page down',
                            id: 'gui.classroom.assignmentEditor.moveDown',
                        })}
                        onClick={handleMoveDown}
                    >
                        {'↓'}
                    </button>
                    <button
                        className={styles.assignmentIconButton}
                        data-testid={`classroom-assignment-page-remove-${index}`}
                        title={intl.formatMessage({
                            defaultMessage: 'Delete page',
                            description: 'Assignment editor: delete page',
                            id: 'gui.classroom.assignmentEditor.removePage',
                        })}
                        onClick={handleRemove}
                    >
                        {'×'}
                    </button>
                </span>
            </div>
            <div className={styles.assignmentPageImageRow}>
                {imageUrl ? (
                    <>
                        <img
                            alt=""
                            className={styles.assignmentPageImagePreview}
                            data-testid={`classroom-assignment-page-image-${index}`}
                            src={imageUrl}
                        />
                        <button
                            className={styles.secondaryButton}
                            data-testid={`classroom-assignment-page-image-remove-${index}`}
                            onClick={handleRemoveImage}
                        >
                            <FormattedMessage
                                defaultMessage="Remove Image"
                                description="Assignment editor: remove page image"
                                id="gui.classroom.assignmentEditor.removeImage"
                            />
                        </button>
                    </>
                ) : (
                    <button
                        className={styles.secondaryButton}
                        data-testid={`classroom-assignment-page-image-attach-${index}`}
                        onClick={handleAttachClick}
                    >
                        <FormattedMessage
                            defaultMessage="Add Image (1 per page)"
                            description="Assignment editor: attach page image"
                            id="gui.classroom.assignmentEditor.attachImage"
                        />
                    </button>
                )}
                <input
                    accept="image/png,image/jpeg"
                    hidden
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileChange}
                />
            </div>
            <textarea
                ref={textRef}
                className={styles.assignmentPageTextarea}
                data-testid={`classroom-assignment-page-text-${index}`}
                maxLength={MAX_ASSIGNMENT_PAGE_TEXT_LENGTH}
                placeholder={intl.formatMessage({
                    defaultMessage: 'Write instructions for this page (a few lines)',
                    description: 'Assignment editor page text placeholder',
                    id: 'gui.classroom.assignmentEditor.pageTextPlaceholder',
                })}
                rows={4}
                value={page.text}
                onChange={handleChangeText}
            />
            <div className={styles.assignmentPageTextFooter}>
                {/* The marks of AssignmentPageText; the student-view preview on the right shows the result. */}
                <span
                    className={styles.assignmentPageFormatHint}
                    data-testid={`classroom-assignment-page-hint-${index}`}
                >
                    <FormattedMessage
                        defaultMessage="1st line = heading · *word* = marker · lines starting with 1. or ・ = list · 【 】 = label · blank line = new paragraph"
                        description="Assignment editor: the short rules of the page text formatting, under the textarea"
                        id="gui.classroom.assignmentEditor.formatHint"
                    />
                </span>
                <span className={styles.assignmentPageCharCount}>
                    {`${(page.text || '').length} / ${MAX_ASSIGNMENT_PAGE_TEXT_LENGTH}`}
                </span>
            </div>
        </div>
    );
};

AssignmentPageEditor.propTypes = {
    index: PropTypes.number.isRequired,
    page: PropTypes.shape({
        text: PropTypes.string,
        imageUrl: PropTypes.string,
        previewUrl: PropTypes.string,
    }).isRequired,
    pageCount: PropTypes.number.isRequired,
    textRef: PropTypes.oneOfType([PropTypes.func, PropTypes.shape({ current: PropTypes.any })]),
    onAttachImage: PropTypes.func.isRequired,
    onChangeText: PropTypes.func.isRequired,
    onMove: PropTypes.func.isRequired,
    onRemove: PropTypes.func.isRequired,
    onRemoveImage: PropTypes.func.isRequired,
};

const TeacherAssignmentEditor = ({
    editorPages,
    error,
    errorTitle,
    hasExistingStarter,
    isSaving,
    savedSettings,
    starterMode,
    starterSource,
    peerView,
    meshGroupLimit,
    lessonDraft,
    savedLesson,
    standard,
    lessonPanelAutoOpen,
    descriptionQuestion,
    onAnswerDescriptionQuestion,
    starterDescribe,
    onCancelDescribeFromStarter,
    onDescribeFromStarter,
    onLessonPanelAutoOpened,
    onLessonPanelClose,
    onAddPage,
    onAttachPageImage,
    onChangePageText,
    onChangeLesson,
    onChangeMeshGroupLimit,
    onChangePeerView,
    onMovePage,
    onRemovePage,
    onRemovePageImage,
    onRemoveStarter,
    onUseCurrentProject,
    onUseFile,
}) => {
    const intl = useIntl();
    const starterFileInputRef = useRef(null);
    // E2 (#1303): rarely changed settings are folded; the summary on the
    // toggle shows the current (unsaved included) values (R3).
    const [showAdvanced, setShowAdvanced] = useState(false);
    const advancedRef = useRef(null);
    const advancedToggleRef = useRef(null);
    // #3475: after the new version of the standard assignment replaced page 1's text.
    const firstPageTextRef = useRef(null);
    const handleStandardApplied = useCallback(() => {
        if (firstPageTextRef.current) firstPageTextRef.current.focus();
    }, []);
    const advancedPanelRef = useRef(null);
    // ［説明］scrolls in one frame (#3434): the panel opens upward from the
    // toggle, so bring all of it into the frame's view when the toggle is near the top.
    useEffect(() => {
        const panel = advancedPanelRef.current;
        if (showAdvanced && panel && panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest' });
    }, [showAdvanced]);
    const handleToggleAdvanced = useCallback(() => setShowAdvanced((v) => !v), []);
    // ✕ (#1770): the panel unmounts, so keep the keyboard user on the toggle.
    const handleCloseAdvanced = useCallback(() => {
        setShowAdvanced(false);
        if (advancedToggleRef.current) advancedToggleRef.current.focus();
    }, []);
    // The open panel floats over the pages, so a click elsewhere closes it.
    // Escape closes it the same as ✕ (#3484).
    useEffect(() => {
        if (!showAdvanced) return () => {};
        const handleDown = (e) => {
            if (advancedRef.current && !advancedRef.current.contains(e.target)) setShowAdvanced(false);
        };
        document.addEventListener('mousedown', handleDown);
        return () => document.removeEventListener('mousedown', handleDown);
    }, [showAdvanced]);
    useEscapeLayer(showAdvanced, handleCloseAdvanced);
    const hasAdvanced = Boolean(onChangePeerView || onChangeMeshGroupLimit);
    // With many settings it is easy to lose track of which values are still
    // unsaved, so a value that differs from the saved one is coloured (in the
    // summary and in the panel) until［課題を保存］stores it (#1303 review Q1).
    // Lesson points sit in the advanced settings (D10), only for a lesson of
    // a course this version knows.
    const hasLessonScoring = Boolean(onChangeLesson && lessonDraft && findCourse(lessonDraft.courseId));
    const changed = savedSettings
        ? {
              peerView: (peerView || 'none') !== (savedSettings.peerView || 'none'),
              mesh: normalizeMeshGroupLimit(meshGroupLimit) !== normalizeMeshGroupLimit(savedSettings.meshGroupLimit),
              scoring: hasLessonScoring && lessonChanges(lessonDraft, savedLesson).scoring,
              standard: !!standard && !sameStandardSource(standard.source, standard.savedSource),
          }
        : { peerView: false, mesh: false, scoring: false, standard: false };
    const hasUnsaved = changed.peerView || changed.mesh || changed.scoring || changed.standard;
    const lessonScoring = hasLessonScoring ? effectiveScoring(lessonDraft) : null;
    const summaryValue = (key, text) => (
        <span
            className={changed[key] ? styles.assignmentAdvancedChanged : null}
            data-changed={changed[key] ? 'true' : null}
            data-testid={`classroom-assignment-advanced-summary-${key}`}
        >
            {text}
        </span>
    );
    const advancedSummary = (
        <FormattedMessage
            {...messages.advancedSummary}
            values={{
                peerView: summaryValue(
                    'peerView',
                    intl.formatMessage(PEER_VIEW_MESSAGES[peerView] || messages.peerViewNone),
                ),
                mesh: summaryValue(
                    'mesh',
                    intl.formatMessage(
                        normalizeMeshGroupLimit(meshGroupLimit) === 0
                            ? meshGroupLimitMessages.noLimit
                            : meshGroupLimitMessages.upToSix,
                    ),
                ),
            }}
        />
    );
    const settingClass = (key) => (changed[key] ? styles.assignmentAdvancedSettingChanged : null);

    const handlePeerViewChange = useCallback(
        (e) => onChangePeerView && onChangePeerView(e.target.value),
        [onChangePeerView],
    );

    const handleDescriptionYes = useCallback(() => onAnswerDescriptionQuestion(true), [onAnswerDescriptionQuestion]);
    const handleDescriptionNo = useCallback(() => onAnswerDescriptionQuestion(false), [onAnswerDescriptionQuestion]);

    // ［スターターから説明を作る］(#2517): the AI drafts page 1 from the starter. Nothing
    // is saved; the teacher reads the draft and saves with［課題を保存］.
    const describeStatus = (starterDescribe && starterDescribe.status) || 'idle';
    const describeRunning = describeStatus === 'running';
    const hasStarter = canDescribeFromStarter(starterMode);
    const startKind = assignmentStartKind({ hasStarter, lesson: lessonDraft, savedLesson });
    const handleDescribeFromStarter = useCallback(
        () => onDescribeFromStarter && onDescribeFromStarter(),
        [onDescribeFromStarter],
    );
    const handleConfirmDescribeFromStarter = useCallback(
        () => onDescribeFromStarter && onDescribeFromStarter({ confirmed: true }),
        [onDescribeFromStarter],
    );

    const handleStarterFileClick = useCallback(() => starterFileInputRef.current?.click(), []);
    const handleStarterFileChange = useCallback(
        (e) => {
            onUseFile(e.target.files?.[0]);
            e.target.value = '';
        },
        [onUseFile],
    );

    const renderStarterStatus = () => {
        if (starterMode === 'new' && starterSource?.source === 'file') {
            return (
                <FormattedMessage
                    defaultMessage="New starter: {name}"
                    description="Assignment editor: starter from file status"
                    id="gui.classroom.assignmentEditor.starterFromFile"
                    values={{ name: starterSource.name }}
                />
            );
        }
        if (starterMode === 'new') {
            return (
                <FormattedMessage
                    defaultMessage="New starter: the currently open project (saved when you save the assignment)"
                    description="Assignment editor: starter from open project status"
                    id="gui.classroom.assignmentEditor.starterFromProject"
                />
            );
        }
        if (starterMode === 'keep') {
            return (
                <FormattedMessage
                    defaultMessage="Starter project: set (kept as-is)"
                    description="Assignment editor: existing starter kept"
                    id="gui.classroom.assignmentEditor.starterKept"
                />
            );
        }
        return (
            <FormattedMessage
                defaultMessage="Starter project: none"
                description="Assignment editor: no starter"
                id="gui.classroom.assignmentEditor.starterNone"
            />
        );
    };

    return (
        <div className={styles.assignmentEditor} data-testid="classroom-description-editor">
            {/* E1 (#1303): the save button sits at the top (like Google
                Classroom's "Assign"), in the「✕ ＋ 課題名」row above the tabs (#2089). */}
            <p className={styles.assignmentEditorHint} data-testid="classroom-assignment-editor-hint">
                {/* Says the same start as "On join: …" under the student-view preview (#4360, #4685). */}
                {(startKind === 'lesson' || startKind === 'lessonWithStarter') && (
                    <FormattedMessage
                        defaultMessage={
                            'Students see these pages when they join with the class code, and open the lesson list with the "Start" button.'
                        }
                        description="Assignment editor explanation: the assignment has a lesson"
                        id="gui.classroom.assignmentEditor.hintLesson"
                    />
                )}
                {startKind === 'starter' && (
                    <FormattedMessage
                        defaultMessage="Students see these pages when they join with the class code, and start from the starter project with a button."
                        description="Assignment editor explanation: the assignment has a starter"
                        id="gui.classroom.assignmentEditor.hint"
                    />
                )}
                {startKind === 'keep' && (
                    <FormattedMessage
                        defaultMessage="Students see these pages when they join with the class code, and start with the open project."
                        description="Assignment editor explanation: the assignment has no starter"
                        id="gui.classroom.assignmentEditor.hintNoStarter"
                    />
                )}
            </p>

            <ErrorDisplay error={error} errorTitle={errorTitle} />

            <div className={styles.assignmentEditorColumns}>
                <div className={styles.assignmentEditorMain}>
                    {/* #3037: the new version of the standard assignment, above everything it
                        would change (page 1 and the lesson). */}
                    {standard && standard.newerVersion && (
                        <StandardVersionNotice
                            disabled={isSaving}
                            standard={standard}
                            onApplied={handleStandardApplied}
                        />
                    )}
                    {standard && standard.appliedVersion && changed.standard && (
                        <p
                            className={classNames(styles.starterDescribeNotice, styles.starterDescribeDrafted)}
                            data-testid="classroom-standard-applied"
                            role="status"
                        >
                            {intl.formatMessage(
                                standard.appliedStarter ? messages.standardAppliedStarter : messages.standardApplied,
                                { version: standard.appliedVersion },
                            )}
                        </p>
                    )}
                    {/* The lesson row sits above the pages: the side column has
                        no room left at 1300x600 (R6). */}
                    {onChangeLesson && (
                        <LessonSettingsField
                            autoOpen={!!lessonPanelAutoOpen}
                            disabled={isSaving}
                            draft={lessonDraft}
                            saved={savedLesson}
                            onAutoOpened={onLessonPanelAutoOpened}
                            onChange={onChangeLesson}
                            onClose={onLessonPanelClose}
                        />
                    )}
                    {/* #1780: asked in the page (no confirm()) when the lesson
                        changed and page 1 holds other text. */}
                    {descriptionQuestion && onAnswerDescriptionQuestion && (
                        <div
                            className={styles.lessonDescriptionQuestion}
                            data-testid="classroom-lesson-description-question"
                            role="group"
                        >
                            <span>
                                <FormattedMessage
                                    defaultMessage="Replace the page text with the lesson description?"
                                    description="Assignment editor: asked after the lesson panel closes when page 1 already has text"
                                    id="gui.classroom.lessonSettings.descriptionQuestion"
                                />
                            </span>
                            <button
                                className={styles.lessonDescriptionAnswer}
                                data-testid="classroom-lesson-description-yes"
                                type="button"
                                onClick={handleDescriptionYes}
                            >
                                <FormattedMessage
                                    defaultMessage="Yes"
                                    description="Assignment editor: replace the page text with the lesson description"
                                    id="gui.classroom.lessonSettings.descriptionYes"
                                />
                            </button>
                            <button
                                className={styles.lessonDescriptionAnswer}
                                data-testid="classroom-lesson-description-no"
                                type="button"
                                onClick={handleDescriptionNo}
                            >
                                <FormattedMessage
                                    defaultMessage="No"
                                    description="Assignment editor: keep the page text as it is"
                                    id="gui.classroom.lessonSettings.descriptionNo"
                                />
                            </button>
                        </div>
                    )}
                    {/* #2517: the question, the note and the failure of［スターターから説明を作る］
                        sit above the pages (like the lesson question): the side column has no
                        room left at 1300x600 (R6). */}
                    {describeStatus === 'confirm' && (
                        <div
                            className={classNames(styles.confirmNote, styles.starterDescribeNotice)}
                            data-testid="classroom-assignment-describe-starter-confirm"
                            role="group"
                        >
                            <span className={styles.starterDescribeNoticeText}>
                                {intl.formatMessage(messages.starterDescribeConfirm)}
                            </span>
                            <button
                                autoFocus
                                className={styles.lessonDescriptionAnswer}
                                data-testid="classroom-assignment-describe-starter-cancel"
                                type="button"
                                onClick={onCancelDescribeFromStarter}
                            >
                                {intl.formatMessage(messages.starterDescribeCancel)}
                            </button>
                            <button
                                className={styles.lessonDescriptionAnswer}
                                data-testid="classroom-assignment-describe-starter-replace"
                                type="button"
                                onClick={handleConfirmDescribeFromStarter}
                            >
                                {intl.formatMessage(messages.starterDescribeReplace)}
                            </button>
                        </div>
                    )}
                    {describeStatus === 'drafted' && (
                        <p
                            className={classNames(styles.starterDescribeNotice, styles.starterDescribeDrafted)}
                            data-testid="classroom-assignment-describe-starter-drafted"
                            role="status"
                        >
                            {intl.formatMessage(messages.starterDescribeDrafted)}
                        </p>
                    )}
                    {describeStatus === 'failed' && (
                        <p
                            className={classNames(styles.confirmNote, styles.starterDescribeNotice)}
                            data-testid="classroom-assignment-describe-starter-error"
                            role="alert"
                        >
                            {starterDescribe.message}
                        </p>
                    )}
                    {/* The pages are a list whose length the teacher decides (up
                    to 10), so only this frame scrolls (R6 exception). */}
                    <div className={styles.assignmentEditorPages} data-testid="classroom-assignment-pages">
                        {/* #3037: the materials of the standard assignment, the teacher's ones
                            tagged「先生だけ」. They are not in the pages, so students never get them. */}
                        {standard &&
                            standard.assignment &&
                            standardFilesFor(standard.assignment, 'all').length > 0 && (
                                <div className={styles.standardMaterials} data-testid="classroom-standard-materials">
                                    <span className={styles.standardMaterialsTitle}>
                                        {'📘 '}
                                        {intl.formatMessage(messages.standardMaterials)}
                                    </span>
                                    <StandardFileList
                                        assignment={standard.assignment}
                                        baseUrl={standard.baseUrl}
                                        files={standardFilesFor(standard.assignment, 'all')}
                                        testId="classroom-standard-materials-files"
                                    />
                                </div>
                            )}
                        {editorPages.map((page, i) => (
                            <AssignmentPageEditor
                                index={i}
                                key={i}
                                page={page}
                                pageCount={editorPages.length}
                                textRef={i === 0 ? firstPageTextRef : null}
                                onAttachImage={onAttachPageImage}
                                onChangeText={onChangePageText}
                                onMove={onMovePage}
                                onRemove={onRemovePage}
                                onRemoveImage={onRemovePageImage}
                            />
                        ))}

                        <div className={styles.buttonRow}>
                            <button
                                className={styles.secondaryButton}
                                data-testid="classroom-assignment-add-page"
                                disabled={editorPages.length >= MAX_ASSIGNMENT_PAGES}
                                onClick={onAddPage}
                            >
                                <FormattedMessage
                                    defaultMessage="+ Add Page"
                                    description="Assignment editor: add page"
                                    id="gui.classroom.assignmentEditor.addPage"
                                />
                            </button>
                        </div>
                        <p className={styles.assignmentEditorLimits}>
                            <FormattedMessage
                                defaultMessage="Up to 10 pages, 500 characters and one image per page, one starter project."
                                description="Assignment editor limits note"
                                id="gui.classroom.assignmentEditor.limitsNote"
                            />
                        </p>
                    </div>
                </div>

                <div className={styles.assignmentEditorSide}>
                    <div className={styles.assignmentStarterSection}>
                        <h3 className={styles.assignmentStarterTitle}>
                            <FormattedMessage
                                defaultMessage="Starter Project"
                                description="Assignment editor: starter section title"
                                id="gui.classroom.assignmentEditor.starterTitle"
                            />
                        </h3>
                        <div
                            className={styles.assignmentStarterStatus}
                            data-testid="classroom-assignment-starter-status"
                        >
                            {renderStarterStatus()}
                        </div>
                        <div className={styles.assignmentStarterButtons}>
                            <button
                                className={styles.secondaryButton}
                                data-testid="classroom-assignment-starter-current"
                                onClick={onUseCurrentProject}
                            >
                                <FormattedMessage
                                    defaultMessage="Use the Open Project"
                                    description="Assignment editor: set open project as starter"
                                    id="gui.classroom.assignmentEditor.useCurrentProject"
                                />
                            </button>
                            <button
                                className={styles.secondaryButton}
                                data-testid="classroom-assignment-starter-file"
                                onClick={handleStarterFileClick}
                            >
                                <FormattedMessage
                                    defaultMessage="Choose .sb3 File"
                                    description="Assignment editor: set starter from file"
                                    id="gui.classroom.assignmentEditor.useFile"
                                />
                            </button>
                            {starterMode !== 'none' && (
                                <button
                                    className={styles.dangerButton}
                                    data-testid="classroom-assignment-starter-remove"
                                    onClick={onRemoveStarter}
                                >
                                    <FormattedMessage
                                        defaultMessage="Remove Starter"
                                        description="Assignment editor: remove starter"
                                        id="gui.classroom.assignmentEditor.removeStarter"
                                    />
                                </button>
                            )}
                            <input
                                accept=".sb3"
                                hidden
                                ref={starterFileInputRef}
                                type="file"
                                onChange={handleStarterFileChange}
                            />
                        </div>
                        {onDescribeFromStarter && (
                            <div
                                className={styles.assignmentStarterDescribe}
                                data-testid="classroom-assignment-describe-starter-section"
                            >
                                <AskAiButton
                                    busy={describeRunning}
                                    className={styles.assignmentStarterDescribeButton}
                                    disabled={!hasStarter || describeRunning || isSaving}
                                    testId="classroom-assignment-describe-starter"
                                    onClick={handleDescribeFromStarter}
                                >
                                    {intl.formatMessage(
                                        describeRunning ? messages.starterDescribeRunning : messages.starterDescribe,
                                    )}
                                </AskAiButton>
                                {!hasStarter && (
                                    <p
                                        className={styles.assignmentStarterDescribeLine}
                                        data-testid="classroom-assignment-describe-starter-reason"
                                    >
                                        {intl.formatMessage(messages.starterDescribeNeedsStarter)}
                                    </p>
                                )}
                            </div>
                        )}
                        {hasExistingStarter && starterMode === 'none' && (
                            <p className={styles.assignmentStarterWarning}>
                                <FormattedMessage
                                    defaultMessage="The existing starter project will be deleted when you save."
                                    description="Assignment editor: warning that saving removes the existing starter"
                                    id="gui.classroom.assignmentEditor.starterRemoveWarning"
                                />
                            </p>
                        )}
                    </div>

                    {hasAdvanced && (
                        <div className={styles.assignmentAdvanced} ref={advancedRef}>
                            <button
                                aria-expanded={showAdvanced}
                                className={styles.assignmentAdvancedToggle}
                                data-testid="classroom-assignment-advanced-toggle"
                                ref={advancedToggleRef}
                                type="button"
                                onClick={handleToggleAdvanced}
                            >
                                <span className={styles.assignmentAdvancedTitle}>
                                    {showAdvanced ? '▾ ' : '▸ '}
                                    <FormattedMessage
                                        defaultMessage="Advanced settings"
                                        description="Assignment editor: toggle of the folded advanced settings"
                                        id="gui.classroom.assignmentEditor.advanced"
                                    />
                                    {hasUnsaved && (
                                        <span
                                            className={styles.assignmentAdvancedUnsaved}
                                            data-testid="classroom-assignment-advanced-unsaved"
                                        >
                                            <FormattedMessage
                                                defaultMessage="Not saved yet"
                                                description="Assignment editor: mark on the advanced settings when a coloured value is not saved yet"
                                                id="gui.classroom.assignmentEditor.advancedUnsaved"
                                            />
                                        </span>
                                    )}
                                </span>
                                <span
                                    className={styles.assignmentAdvancedSummary}
                                    data-testid="classroom-assignment-advanced-summary"
                                >
                                    {advancedSummary}
                                    {lessonScoring && (
                                        <React.Fragment>
                                            {' · '}
                                            {summaryValue(
                                                'scoring',
                                                intl.formatMessage(lessonScoringMessages.summary, {
                                                    total: lessonScoring.total,
                                                    required: lessonScoring.requiredPoints,
                                                }),
                                            )}
                                        </React.Fragment>
                                    )}
                                    {standard && (
                                        <React.Fragment>
                                            {' · '}
                                            {summaryValue(
                                                'standard',
                                                intl.formatMessage(messages.standardSummary, {
                                                    version: standard.source.version,
                                                }),
                                            )}
                                        </React.Fragment>
                                    )}
                                </span>
                            </button>
                            {showAdvanced && (
                                <div
                                    className={styles.assignmentAdvancedPanel}
                                    data-testid="classroom-assignment-advanced-panel"
                                    ref={advancedPanelRef}
                                >
                                    <PanelCloseButton
                                        testId="classroom-assignment-advanced-close"
                                        onClick={handleCloseAdvanced}
                                    />
                                    {/* Peer view (#1208): students see classmates' submission
                                        images (never the .sb3) to learn from each other. */}
                                    {onChangePeerView && (
                                        <div
                                            className={classNames(
                                                styles.assignmentPeerView,
                                                settingClass('peerView'),
                                            )}
                                        >
                                            <label className={styles.assignmentPeerViewRow}>
                                                <span className={styles.assignmentOptionLabel}>
                                                    <FormattedMessage
                                                        defaultMessage="Let students see classmates' work"
                                                        description="Assignment editor: label of the peer view setting"
                                                        id="gui.classroom.assignmentEditor.peerView"
                                                    />
                                                </span>
                                                <select
                                                    className={styles.assignmentPeerViewSelect}
                                                    data-testid="classroom-assignment-peer-view"
                                                    disabled={isSaving}
                                                    value={peerView || 'none'}
                                                    onChange={handlePeerViewChange}
                                                >
                                                    <option value="none">
                                                        {intl.formatMessage(messages.peerViewNone)}
                                                    </option>
                                                    <option value="always">
                                                        {intl.formatMessage(messages.peerViewAlways)}
                                                    </option>
                                                    <option value="afterSubmit">
                                                        {intl.formatMessage(messages.peerViewAfterSubmit)}
                                                    </option>
                                                </select>
                                            </label>
                                            <span className={styles.assignmentOptionHint}>
                                                <FormattedMessage
                                                    defaultMessage="Students see only the stage image and block images of classmates' submissions (not the project file, names or your comments). Choose after submitting to have them try on their own first."
                                                    description="Assignment editor: explanation of the peer view setting"
                                                    id="gui.classroom.assignmentEditor.peerViewHint"
                                                />
                                            </span>
                                        </div>
                                    )}
                                    {onChangeMeshGroupLimit && (
                                        <div className={settingClass('mesh')}>
                                            <MeshGroupLimitField
                                                disabled={isSaving}
                                                testId="classroom-assignment-mesh-group-limit"
                                                value={meshGroupLimit}
                                                onChange={onChangeMeshGroupLimit}
                                            />
                                        </div>
                                    )}
                                    {hasLessonScoring && (
                                        <div className={settingClass('scoring')}>
                                            <LessonScoringField
                                                disabled={isSaving}
                                                draft={lessonDraft}
                                                onChange={onChangeLesson}
                                            />
                                        </div>
                                    )}
                                    {/* #3037: which standard assignment and version the assignment
                                        comes from (read only; another version comes with the notice). */}
                                    {standard && (
                                        <p
                                            className={classNames(
                                                styles.assignmentOptionHint,
                                                settingClass('standard'),
                                            )}
                                            data-testid="classroom-assignment-standard-source"
                                        >
                                            {intl.formatMessage(messages.standardSetting, {
                                                id: <code key="id">{standard.source.id}</code>,
                                                // Plain text: the version folder has no page of its own
                                                // (its materials are linked above the pages).
                                                version: <code key="version">{standard.source.version}</code>,
                                            })}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

TeacherAssignmentEditor.propTypes = {
    editorPages: PropTypes.arrayOf(PropTypes.object).isRequired,
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    hasExistingStarter: PropTypes.bool,
    isSaving: PropTypes.bool,
    // The stored values of the advanced settings; a different current value
    // is shown as unsaved. Omit to show no unsaved marks.
    savedSettings: PropTypes.shape({
        peerView: PropTypes.oneOf(['none', 'always', 'afterSubmit']),
        meshGroupLimit: PropTypes.number,
    }),
    starterMode: PropTypes.oneOf(['none', 'keep', 'new']).isRequired,
    starterSource: PropTypes.object,
    peerView: PropTypes.oneOf(['none', 'always', 'afterSubmit']),
    meshGroupLimit: PropTypes.number,
    // Lesson settings (#1598): the draft (null = no lesson) and the stored value.
    lessonDraft: PropTypes.object,
    savedLesson: PropTypes.object,
    // #3037: the standard assignment it comes from (useTeacherAssignment's `standard`; null = none)
    standard: PropTypes.shape({
        source: PropTypes.shape({ id: PropTypes.string, version: PropTypes.string }).isRequired,
        savedSource: PropTypes.shape({ id: PropTypes.string, version: PropTypes.string }),
        assignment: PropTypes.object,
        baseUrl: PropTypes.string,
        newerVersion: PropTypes.string,
        appliedVersion: PropTypes.string,
        appliedStarter: PropTypes.bool,
        diff: PropTypes.object,
        onToggleDiff: PropTypes.func,
        onApplyNewVersion: PropTypes.func,
    }),
    // #1780: open the lesson panel by itself once (［＋ 作成 ▾］→「レッスン」)
    lessonPanelAutoOpen: PropTypes.bool,
    // #1780: show「ページの説明をレッスンの説明で上書きしますか？」
    descriptionQuestion: PropTypes.bool,
    onAnswerDescriptionQuestion: PropTypes.func,
    // #2517:［スターターから説明を作る］. Omit onDescribeFromStarter to hide the button.
    starterDescribe: PropTypes.shape({
        status: PropTypes.oneOf(['idle', 'confirm', 'running', 'drafted', 'failed']),
        message: PropTypes.string,
    }),
    onCancelDescribeFromStarter: PropTypes.func,
    onDescribeFromStarter: PropTypes.func,
    onLessonPanelAutoOpened: PropTypes.func,
    onLessonPanelClose: PropTypes.func,
    onAddPage: PropTypes.func.isRequired,
    onAttachPageImage: PropTypes.func.isRequired,
    onChangePageText: PropTypes.func.isRequired,
    onChangeLesson: PropTypes.func,
    onChangeMeshGroupLimit: PropTypes.func,
    onChangePeerView: PropTypes.func,
    onMovePage: PropTypes.func.isRequired,
    onRemovePage: PropTypes.func.isRequired,
    onRemovePageImage: PropTypes.func.isRequired,
    onRemoveStarter: PropTypes.func.isRequired,
    onUseCurrentProject: PropTypes.func.isRequired,
    onUseFile: PropTypes.func.isRequired,
};

export default TeacherAssignmentEditor;
