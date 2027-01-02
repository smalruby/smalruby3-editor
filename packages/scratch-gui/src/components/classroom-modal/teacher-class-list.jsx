/**
 * Class list — the teacher's post-login landing view (Google Classroom
 * style): one card per class (学級) with a short summary. Hosts the small
 * "Create a class" dialog (same shape as Google Classroom's: the class fields
 * only — assignments are made inside the class) and the class settings screen
 * (name / year / section / student count / class-level co-teachers /
 * generative AI and Rubytee / showing works on a phone / archive).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { useStandardIndex } from '../../containers/use-standard-source.js';
import { nextLessonFor, undecidedLessonCountFor } from '../../lib/classroom-class-list-summary.js';
import {
    buildAiSettingsUpdate,
    changedAiSettings,
    draftFromGroup,
    isDraftSavable,
    isRubyteeUnconfirmed,
    missingAiConfirmation,
} from '../../lib/classroom-genai-settings.js';
import { hasClassOfYear } from '../../lib/classroom-google-import.js';
import { currentSchoolYear } from '../../lib/classroom-school-year.js';
import { standardTimeNumbers } from '../../lib/classroom-standard-assignments.js';
import { streamTodayAssignment } from '../../lib/classroom-today-assignment.js';
import { useHideStore, useKeptState } from '../../lib/kept-state.js';
import { LoadingStatus, LoadingWhole } from '../loading/loading.jsx';
import ClassAiSettings from './class-ai-settings.jsx';
import ClassAiStudentPreview from './class-ai-student-preview.jsx';
import ClassPlayShareSetting from './class-play-share-setting.jsx';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import { googleImportMessages } from './google-import-messages.js';
import { standardAssignMessages } from './standard-assign-messages.js';
import SuggestionBanner from './suggestion-banner.jsx';
import { breadcrumbMessages, classCrumb } from './teacher-breadcrumbs.jsx';
import ClassCard, { ArchiveClassDialog } from './teacher-class-card.jsx';
import { classTabMessages } from './teacher-class-tabs.jsx';
import { closeRowMessages } from './teacher-close-row.jsx';
import TeacherReviewBand from './teacher-review-band.jsx';
import { TeacherScreen, TeacherSubView } from './teacher-view-layout.jsx';
import useEscapeLayer from './use-escape-layer.js';

// Shared by the create dialog and the class settings: every field has a
// visible label, and the placeholder only shows an example (R1).
const fieldMessages = defineMessages({
    nameLabel: {
        defaultMessage: 'Class name (required)',
        description: 'Label of the class name field (create dialog and class settings)',
        id: 'gui.classroom.classForm.nameLabel',
    },
    namePlaceholder: {
        defaultMessage: 'e.g. Technology',
        description: 'Example shown in the empty class name field',
        id: 'gui.classroom.classForm.namePlaceholder',
    },
    sectionLabel: {
        defaultMessage: 'Section',
        description: 'Label of the class section field (same word as Google Classroom)',
        id: 'gui.classroom.classForm.sectionLabel',
    },
    sectionPlaceholder: {
        defaultMessage: 'e.g. Class 1, Course A (optional)',
        description: 'Example shown in the empty class section field',
        id: 'gui.classroom.classForm.sectionPlaceholder',
    },
    yearLabel: {
        defaultMessage: 'School year',
        description: 'Label of the class school year field',
        id: 'gui.classroom.classForm.yearLabel',
    },
    countLabel: {
        defaultMessage: 'Number of students (seat numbers)',
        description: 'Label of the class student count field (how many seat numbers the class has)',
        id: 'gui.classroom.classForm.countLabel',
    },
    countPlaceholder: {
        defaultMessage: 'e.g. 40',
        description: 'Example shown in the empty class student count field',
        id: 'gui.classroom.classForm.countPlaceholder',
    },
});

// 「読み込み中…」: 見出しの横（操作の待ち）と、クラスがまだ届いていないときの全体の形（#3572）。
const loadingMessages = defineMessages({
    list: {
        defaultMessage: 'Loading…',
        description:
            'Shown next to the create button while the class list is busy, and under the ring while the class list has not arrived yet',
        id: 'gui.classroom.classList.loading',
    },
});

/**
 * The class's basic fields: name, section, school year and student count.
 * @param {object} props - component props
 * @param {string} props.testIdPrefix - data-testid prefix (`<prefix>-name` etc.)
 * @param {object} props.values - {name, section, year, studentCount} as strings
 * @param {Function} props.onNameChange - change handler of the name input
 * @param {Function} props.onSectionChange - change handler of the section input
 * @param {Function} props.onYearChange - change handler of the year input
 * @param {Function} props.onCountChange - change handler of the student count input
 * @param {boolean} props.disabled - whether the inputs are disabled
 * @param {boolean} props.compact - put all four fields in one row (the settings screen, which
 *     must not grow taller); the small create dialog gives the name and section their own rows
 * @param {boolean} props.countRequired - whether the student count is required
 * @param {object} props.nameRef - optional ref to the name input (for focus)
 * @returns {React.ReactElement} the labelled fields
 */
const ClassFields = ({
    compact,
    countRequired,
    disabled,
    nameRef,
    testIdPrefix,
    values,
    onCountChange,
    onNameChange,
    onSectionChange,
    onYearChange,
}) => {
    const intl = useIntl();
    const nameField = (
        <label className={classNames(styles.classField, compact && styles.classFieldWide)}>
            <span className={styles.classFieldLabel}>{intl.formatMessage(fieldMessages.nameLabel)}</span>
            <input
                ref={nameRef}
                data-testid={`${testIdPrefix}-name`}
                disabled={disabled}
                maxLength={50}
                placeholder={intl.formatMessage(fieldMessages.namePlaceholder)}
                required
                type="text"
                value={values.name}
                onChange={onNameChange}
            />
        </label>
    );
    const sectionField = (
        <label className={styles.classField}>
            <span className={styles.classFieldLabel}>{intl.formatMessage(fieldMessages.sectionLabel)}</span>
            <input
                data-testid={`${testIdPrefix}-section`}
                disabled={disabled}
                maxLength={50}
                placeholder={intl.formatMessage(fieldMessages.sectionPlaceholder)}
                type="text"
                value={values.section}
                onChange={onSectionChange}
            />
        </label>
    );
    return (
        <React.Fragment>
            {compact ? null : nameField}
            {compact ? null : sectionField}
            <div className={styles.classSettingsRow}>
                {compact ? nameField : null}
                {compact ? sectionField : null}
                <label className={styles.classField}>
                    <span className={styles.classFieldLabel}>{intl.formatMessage(fieldMessages.yearLabel)}</span>
                    <input
                        data-testid={`${testIdPrefix}-year`}
                        disabled={disabled}
                        max={2100}
                        min={2000}
                        type="number"
                        value={values.year}
                        onChange={onYearChange}
                    />
                </label>
                <label className={styles.classField}>
                    <span className={styles.classFieldLabel}>{intl.formatMessage(fieldMessages.countLabel)}</span>
                    <input
                        data-testid={`${testIdPrefix}-count`}
                        disabled={disabled}
                        max={50}
                        min={1}
                        placeholder={intl.formatMessage(fieldMessages.countPlaceholder)}
                        required={countRequired}
                        type="number"
                        value={values.studentCount}
                        onChange={onCountChange}
                    />
                </label>
            </div>
        </React.Fragment>
    );
};

ClassFields.propTypes = {
    compact: PropTypes.bool,
    countRequired: PropTypes.bool,
    disabled: PropTypes.bool,
    nameRef: PropTypes.object,
    testIdPrefix: PropTypes.string.isRequired,
    values: PropTypes.shape({
        name: PropTypes.string,
        section: PropTypes.string,
        studentCount: PropTypes.string,
        year: PropTypes.string,
    }).isRequired,
    onCountChange: PropTypes.func.isRequired,
    onNameChange: PropTypes.func.isRequired,
    onSectionChange: PropTypes.func.isRequired,
    onYearChange: PropTypes.func.isRequired,
};

// Inline settings editor shown in place of a card (recommended UX: no nested modal).
export const ClassSettingsForm = ({ group, isLoading, onCancel, onUpdateGroup, screenMemory }) => {
    const intl = useIntl();
    // The fields live through a hide of class management (#3243): the screen unmounts then.
    // The confirmations below close at a hide, like the other confirmations.
    const kept = useHideStore(screenMemory, `class-settings:${group.groupId}`);
    const [name, setName] = useKeptState(kept, 'name', group.name);
    const [year, setYear] = useKeptState(kept, 'year', String(group.year));
    const [section, setSection] = useKeptState(kept, 'section', group.section || '');
    const [studentCount, setStudentCount] = useKeptState(kept, 'studentCount', () =>
        typeof group.studentCount === 'number' ? String(group.studentCount) : '',
    );
    const [coTeachers, setCoTeachers] = useKeptState(kept, 'coTeachers', group.coTeacherEmails || []);
    const [newCoTeacher, setNewCoTeacher] = useKeptState(kept, 'newCoTeacher', '');
    // Only the owner can change this list: the API refuses the whole save when a co-teacher sends it,
    // even unchanged, and the refusal signs them out.
    const coTeachersLocked = group.role === 'co-teacher';
    const [aiDraft, setAiDraft] = useKeptState(kept, 'aiDraft', () => draftFromGroup(group));
    // 「作品をスマホで見せる」 (EPIC #5707). A class without it reads as off.
    const storedPlayShare = group.playShare?.enabled === true;
    const [playShare, setPlayShare] = useKeptState(kept, 'playShare', storedPlayShare);
    // Archiving asks for confirmation (issue #1051: an accidental one-click
    // archive was the original support inquiry). Unarchiving stays immediate.
    const [confirmingArchive, setConfirmingArchive] = useState(false);
    // Lowering the seat count drops seats from every assignment, so submissions
    // on the removed seats stop showing — warn before that. Raising is silent.
    const [confirmingDecrease, setConfirmingDecrease] = useState(false);
    const originalCount = typeof group.studentCount === 'number' ? group.studentCount : 0;

    const handleNameChange = useCallback((e) => setName(e.target.value), []);
    const handleYearChange = useCallback((e) => setYear(e.target.value), []);
    const handleSectionChange = useCallback((e) => setSection(e.target.value), []);
    // The decrease warning is worded from the count it was asked for; editing the count
    // closes it, and [Save] asks again with the new numbers if it is still a decrease (#3585).
    const handleCountChange = useCallback((e) => {
        setStudentCount(e.target.value);
        setConfirmingDecrease(false);
    }, []);
    const handleNewCoTeacherChange = useCallback((e) => setNewCoTeacher(e.target.value), []);
    const handleAddCoTeacher = useCallback(() => {
        const email = newCoTeacher.trim().toLowerCase();
        if (!email || coTeachers.includes(email)) return;
        setCoTeachers((prev) => [...prev, email]);
        setNewCoTeacher('');
    }, [newCoTeacher, coTeachers]);
    const handleRemoveCoTeacher = useCallback((e) => {
        const email = e.currentTarget.dataset.email;
        setCoTeachers((prev) => prev.filter((x) => x !== email));
    }, []);
    const handleToggleArchive = useCallback(() => {
        if (group.status !== 'archived' && !confirmingArchive) {
            setConfirmingArchive(true);
            return;
        }
        onUpdateGroup(group.groupId, {
            status: group.status === 'archived' ? 'active' : 'archived',
        });
        onCancel();
    }, [group, confirmingArchive, onUpdateGroup, onCancel]);
    const handleCancelArchive = useCallback(() => setConfirmingArchive(false), []);

    const canSave = name.trim().length > 0 && parseInt(year, 10) >= 2000 && isDraftSavable(aiDraft);
    // [Save] is off until the required checks are in; say which one, and take the teacher to it (#1427).
    const missingConfirmation = missingAiConfirmation(aiDraft);
    const formRef = useRef(null);
    const handleGoToConfirmation = useCallback(() => {
        const input =
            formRef.current && formRef.current.querySelector(`input[name="${missingConfirmation}Confirmed"]`);
        if (!input) return;
        input.scrollIntoView({ block: 'center' });
        input.focus();
    }, [missingConfirmation]);
    const newCount = parseInt(studentCount, 10);
    const isDecrease = newCount > 0 && originalCount > 0 && newCount < originalCount;

    const doSave = useCallback(() => {
        const updates = {
            name: name.trim(),
            year: parseInt(year, 10),
            section: section.trim() || null,
            ...(coTeachersLocked ? {} : { coTeacherEmails: coTeachers }),
            ...buildAiSettingsUpdate(group, aiDraft),
        };
        const count = parseInt(studentCount, 10);
        if (count > 0) {
            updates.studentCount = count;
        }
        if (playShare !== storedPlayShare) updates.playShare = { enabled: playShare };
        onUpdateGroup(group.groupId, updates);
        onCancel();
    }, [
        name,
        year,
        section,
        studentCount,
        coTeachers,
        coTeachersLocked,
        aiDraft,
        playShare,
        storedPlayShare,
        onUpdateGroup,
        group,
        onCancel,
    ]);

    const handleSave = useCallback(
        (e) => {
            e.preventDefault();
            if (!canSave || isLoading) return;
            // Decreasing the seat count needs an explicit confirmation first.
            if (isDecrease && !confirmingDecrease) {
                setConfirmingDecrease(true);
                return;
            }
            doSave();
        },
        [canSave, isLoading, isDecrease, confirmingDecrease, doSave],
    );
    const handleCancelDecrease = useCallback(() => setConfirmingDecrease(false), []);

    return (
        <div className={styles.classSettingsLayout}>
            <form
                className={styles.classSettingsForm}
                ref={formRef}
                data-testid={`classroom-class-settings-${group.groupId}`}
                onSubmit={handleSave}
            >
                <ClassFields
                    compact
                    disabled={isLoading}
                    testIdPrefix="classroom-class-settings"
                    values={{ name, section, year, studentCount }}
                    onCountChange={handleCountChange}
                    onNameChange={handleNameChange}
                    onSectionChange={handleSectionChange}
                    onYearChange={handleYearChange}
                />
                <div className={styles.classSettingsCoTeachers}>
                    <span className={styles.classSettingsLabel}>
                        <FormattedMessage
                            defaultMessage="Co-teachers (class-wide)"
                            description="Label of the class-level co-teacher list"
                            id="gui.classroom.classSettings.coTeachersLabel"
                        />
                    </span>
                    {coTeachers.map((email) => (
                        <span key={email} className={styles.topicChip}>
                            <span className={styles.coTeacherChipEmail}>{email}</span>
                            <button
                                aria-label="remove"
                                className={styles.topicChipRemove}
                                data-email={email}
                                data-testid={`classroom-class-settings-remove-co-teacher-${email}`}
                                disabled={isLoading || coTeachersLocked}
                                type="button"
                                onClick={handleRemoveCoTeacher}
                            >
                                {'×'}
                            </button>
                        </span>
                    ))}
                    <input
                        aria-describedby={`co-teacher-hint-${group.groupId}`}
                        data-testid="classroom-class-settings-co-teacher-input"
                        disabled={isLoading || coTeachersLocked}
                        placeholder={intl.formatMessage({
                            defaultMessage: 'Co-teacher email',
                            description: 'Placeholder for the co-teacher email input',
                            id: 'gui.classroom.classSettings.coTeacherPlaceholder',
                        })}
                        type="email"
                        value={newCoTeacher}
                        onChange={handleNewCoTeacherChange}
                    />
                    <button
                        className={styles.topicAddButton}
                        data-testid="classroom-class-settings-add-co-teacher"
                        disabled={isLoading || coTeachersLocked || newCoTeacher.trim().length === 0}
                        type="button"
                        onClick={handleAddCoTeacher}
                    >
                        <FormattedMessage
                            defaultMessage="Add"
                            description="Button to add a co-teacher email"
                            id="gui.classroom.classSettings.addCoTeacher"
                        />
                    </button>
                    <p
                        className={styles.classSettingsCoTeacherHint}
                        data-testid="classroom-class-settings-co-teacher-hint"
                        id={`co-teacher-hint-${group.groupId}`}
                    >
                        <FormattedMessage
                            defaultMessage="A teacher with a Microsoft account can join as a co-teacher only when the account has an email address."
                            description="Hint under the co-teacher email input of the class settings"
                            id="gui.classroom.classSettings.coTeacherHint"
                        />
                    </p>
                </div>
                <ClassAiSettings
                    changed={changedAiSettings(group, aiDraft)}
                    draft={aiDraft}
                    isLoading={isLoading}
                    rubyteeUnconfirmed={isRubyteeUnconfirmed(group)}
                    onChange={setAiDraft}
                />
                <ClassPlayShareSetting
                    changed={playShare !== storedPlayShare}
                    enabled={playShare}
                    isLoading={isLoading}
                    onChange={setPlayShare}
                />
                {confirmingArchive ? (
                    <p
                        className={classNames(styles.confirmNote, styles.classSettingsArchiveConfirm)}
                        data-testid="classroom-class-settings-archive-confirm-message"
                    >
                        <FormattedMessage
                            defaultMessage="Archive this class? It will be hidden from the class list, but you can restore it anytime from the archived section."
                            description="Confirmation message before archiving a class"
                            id="gui.classroom.classSettings.archiveConfirmMessage"
                        />
                    </p>
                ) : null}
                {confirmingDecrease ? (
                    <p
                        className={classNames(styles.confirmNote, styles.classSettingsArchiveConfirm)}
                        data-testid="classroom-class-settings-decrease-confirm-message"
                    >
                        <FormattedMessage
                            defaultMessage="Reduce the class to {count, plural, one {# student} other {# students}}? Seats {from}–{to} are removed from every assignment in this class, and any work submitted on those seats will no longer be shown."
                            description="Warning before decreasing a class's student count"
                            id="gui.classroom.classSettings.decreaseConfirmMessage"
                            values={{
                                count: newCount,
                                from: newCount + 1,
                                to: originalCount,
                            }}
                        />
                    </p>
                ) : null}
                {/* フッター（レビュー指摘）: 通常は キャンセル左 / アーカイブ・保存 右
                    （アーカイブは保存の左）。アーカイブ押下中は キャンセル・保存を隠し
                    「アーカイブしない / アーカイブする」のみ表示。 */}
                <div className={classNames(styles.formFooter, styles.classSettingsFooter)}>
                    {confirmingArchive ? (
                        <React.Fragment>
                            <ClassroomButton
                                dataTestId="classroom-class-settings-archive-cancel"
                                disabled={isLoading}
                                onClick={handleCancelArchive}
                            >
                                <FormattedMessage
                                    defaultMessage="Keep the class"
                                    description="Button that cancels archiving the class"
                                    id="gui.classroom.classSettings.archiveConfirmNo"
                                />
                            </ClassroomButton>
                            <ClassroomButton
                                dataTestId="classroom-class-settings-archive"
                                disabled={isLoading}
                                variant="primary"
                                onClick={handleToggleArchive}
                            >
                                <FormattedMessage
                                    defaultMessage="Yes, archive"
                                    description="Confirm button that actually archives the class"
                                    id="gui.classroom.classSettings.archiveConfirmYes"
                                />
                            </ClassroomButton>
                        </React.Fragment>
                    ) : (
                        <React.Fragment>
                            <ClassroomButton
                                dataTestId="classroom-class-settings-cancel"
                                disabled={isLoading}
                                onClick={confirmingDecrease ? handleCancelDecrease : onCancel}
                            >
                                {confirmingDecrease ? (
                                    <FormattedMessage
                                        defaultMessage="Keep the count"
                                        description="Button that cancels decreasing the student count"
                                        id="gui.classroom.classSettings.decreaseConfirmNo"
                                    />
                                ) : (
                                    <FormattedMessage
                                        defaultMessage="Cancel"
                                        description="Cancel button of the class settings form"
                                        id="gui.classroom.classSettings.cancel"
                                    />
                                )}
                            </ClassroomButton>
                            <div className={styles.footerRightGroup}>
                                {missingConfirmation ? (
                                    <button
                                        className={styles.classSettingsSaveHint}
                                        data-testid="classroom-class-settings-save-hint"
                                        type="button"
                                        onClick={handleGoToConfirmation}
                                    >
                                        {missingConfirmation === 'genai' ? (
                                            <FormattedMessage
                                                defaultMessage="Check the generative AI's conditions to save"
                                                description="Shown beside the disabled Save button when the generative AI's required check is missing; jumps to it"
                                                id="gui.classroom.classSettings.saveHintGenai"
                                            />
                                        ) : (
                                            <FormattedMessage
                                                defaultMessage="Check Rubytee's conditions to save"
                                                description="Shown beside the disabled Save button when Rubytee's required check is missing; jumps to it"
                                                id="gui.classroom.classSettings.saveHintRubytee"
                                            />
                                        )}
                                    </button>
                                ) : null}
                                <ClassroomButton
                                    dataTestId="classroom-class-settings-archive"
                                    disabled={isLoading}
                                    onClick={handleToggleArchive}
                                >
                                    {group.status === 'archived' ? (
                                        <FormattedMessage
                                            defaultMessage="Unarchive"
                                            description="Button to unarchive a class"
                                            id="gui.classroom.classSettings.unarchive"
                                        />
                                    ) : (
                                        <FormattedMessage
                                            defaultMessage="Archive"
                                            description="Button to archive a class"
                                            id="gui.classroom.classSettings.archive"
                                        />
                                    )}
                                </ClassroomButton>
                                <ClassroomButton
                                    dataTestId="classroom-class-settings-save"
                                    disabled={!canSave || isLoading}
                                    type="submit"
                                    variant="primary"
                                >
                                    {confirmingDecrease ? (
                                        <FormattedMessage
                                            defaultMessage="Reduce and save"
                                            description="Confirm button that decreases the student count and saves"
                                            id="gui.classroom.classSettings.decreaseConfirmYes"
                                        />
                                    ) : (
                                        <FormattedMessage
                                            defaultMessage="Save"
                                            description="Save button of the class settings form"
                                            id="gui.classroom.classSettings.save"
                                        />
                                    )}
                                </ClassroomButton>
                            </div>
                        </React.Fragment>
                    )}
                </div>
            </form>
            {/* The students' screen preview uses the room right of the form (#1290). */}
            <ClassAiStudentPreview genai={aiDraft.use} rubytee={aiDraft.rubytee} />
        </div>
    );
};

ClassSettingsForm.propTypes = {
    group: PropTypes.object.isRequired,
    isLoading: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    onUpdateGroup: PropTypes.func.isRequired,
    /** Kept by the container while class management is hidden (#3243, `useHideStore`). */
    screenMemory: PropTypes.shape({ hidden: PropTypes.bool, stores: PropTypes.instanceOf(Map) }),
};

/**
 * "Create a class" — a small dialog over the class list, the same shape as
 * Google Classroom's: the class fields only, with fixed Cancel / Create
 * buttons. Assignments are created inside the class (［＋ 作成 ▾］).
 * @param {object} props - component props
 * @param {string} props.error - error of the last request (shown in the dialog, not behind it)
 * @param {string} props.errorTitle - title of that error
 * @param {boolean} props.isLoading - whether a request is in flight
 * @param {Function} props.onCancel - closes the dialog
 * @param {Function} props.onCreate - called with {name, year, section, studentCount}
 * @returns {React.ReactElement} the dialog
 */
const CreateClassDialog = ({ error, errorTitle, isLoading, onCancel, onCreate }) => {
    const [name, setName] = useState('');
    const [year, setYear] = useState(String(currentSchoolYear()));
    const [section, setSection] = useState('');
    const [studentCount, setStudentCount] = useState('');
    const nameRef = useRef(null);
    useEffect(() => {
        if (nameRef.current) nameRef.current.focus();
    }, []);
    // Escape is［キャンセル］(#3484); both give the focus back to［クラスを作成］(#5482).
    const handleCancel = useEscapeLayer(true, onCancel);

    const handleNameChange = useCallback((e) => setName(e.target.value), []);
    const handleYearChange = useCallback((e) => setYear(e.target.value), []);
    const handleSectionChange = useCallback((e) => setSection(e.target.value), []);
    const handleStudentCountChange = useCallback((e) => setStudentCount(e.target.value), []);

    const canSubmit = name.trim().length > 0 && parseInt(studentCount, 10) > 0 && parseInt(year, 10) >= 2000;
    const handleSubmit = useCallback(
        (e) => {
            e.preventDefault();
            if (!canSubmit || isLoading) return;
            onCreate({
                name: name.trim(),
                year: parseInt(year, 10),
                section: section.trim() || null,
                studentCount: parseInt(studentCount, 10),
            });
        },
        [canSubmit, isLoading, onCreate, name, year, section, studentCount],
    );

    return (
        <div className={styles.createClassBackdrop}>
            <form
                aria-labelledby="classroom-class-create-title"
                aria-modal="true"
                className={styles.createClassDialog}
                data-testid="classroom-class-create-dialog"
                role="dialog"
                onSubmit={handleSubmit}
            >
                <h3 className={styles.createClassTitle} id="classroom-class-create-title">
                    <FormattedMessage
                        defaultMessage="Create a class"
                        description="Button that opens the class creation dialog"
                        id="gui.classroom.classList.create"
                    />
                </h3>
                <ClassFields
                    countRequired
                    disabled={isLoading}
                    nameRef={nameRef}
                    testIdPrefix="classroom-class-create"
                    values={{ name, section, year, studentCount }}
                    onCountChange={handleStudentCountChange}
                    onNameChange={handleNameChange}
                    onSectionChange={handleSectionChange}
                    onYearChange={handleYearChange}
                />
                <ErrorDisplay error={error} errorTitle={errorTitle} />
                <div className={styles.createClassButtons}>
                    <ClassroomButton dataTestId="classroom-class-create-cancel" onClick={handleCancel}>
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel button of the class creation form"
                            id="gui.classroom.classList.createCancel"
                        />
                    </ClassroomButton>
                    <ClassroomButton
                        dataTestId="classroom-class-create-submit"
                        disabled={!canSubmit || isLoading}
                        type="submit"
                        variant="primary"
                    >
                        <FormattedMessage
                            defaultMessage="Create"
                            description="Submit button of the class creation dialog"
                            id="gui.classroom.classList.createDialogSubmit"
                        />
                    </ClassroomButton>
                </div>
            </form>
        </div>
    );
};

CreateClassDialog.propTypes = {
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    isLoading: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    onCreate: PropTypes.func.isRequired,
};

const TeacherClassList = ({
    classrooms,
    classroomsLoaded = true,
    error,
    errorTitle,
    groups,
    groupsKnown = true,
    groupsLoaded = true,
    isLoading,
    lacksEmail = false,
    openCreateForm = false,
    standardLeft = {},
    unassignedGroups = [],
    onAssignStandard,
    onContinueStandard,
    onCreateClassWithAssignment,
    onCreateFormOpened,
    onOpenUngrouped,
    onReloadGroups,
    onSelectGroup,
    onShowEvaluation,
    onShowGoogleCourses,
    onUpdateGroup,
    screenMemory,
}) => {
    const intl = useIntl();
    const [showCreateForm, setShowCreateForm] = useState(openCreateForm);
    useEffect(() => {
        if (openCreateForm && onCreateFormOpened) onCreateFormOpened();
    }, [openCreateForm, onCreateFormOpened]);
    // The open settings of a class come back after a hide of class management (#3243).
    const kept = useHideStore(screenMemory, 'class-list');
    const [settingsGroupId, setSettingsGroupId] = useKeptState(kept, 'settingsGroupId', null);
    const [showArchived, setShowArchived] = useState(false);
    const [archivingGroupId, setArchivingGroupId] = useState(null);
    // 今日の課題は、クラスの中（ストリーム・授業）と同じ決め方・同じ「今日」にする。クラス管理は隠して
    // 何日も残ることがあるので、開いたときの日付を覚えない（EPIC #5480 の A11）。
    const now = Date.now();
    const standardIndex = useStandardIndex(classrooms.some((c) => c && c.standardSource));
    const timeNumbers = standardTimeNumbers(classrooms, standardIndex);
    const todayAssignmentFor = (group) =>
        streamTodayAssignment(
            group,
            classrooms.filter((c) => c.groupId === group.groupId),
            now,
            { numberOf: timeNumbers },
        );

    // The dialog unmounts when closed, so it opens with the defaults again.
    const handleOpenCreate = useCallback(() => setShowCreateForm(true), []);
    const handleCloseCreate = useCallback(() => setShowCreateForm(false), []);
    const handleShowSettings = useCallback((groupId) => setSettingsGroupId(groupId), []);
    const handleOpenUngrouped = useCallback(
        (e) => onOpenUngrouped(e.currentTarget.dataset.classroomId),
        [onOpenUngrouped],
    );
    const handleCloseSettings = useCallback(() => setSettingsGroupId(null), []);
    // The class name in the header path opens that class.
    const handleOpenSettingsGroup = useCallback(() => {
        const group = groups.find((g) => g.groupId === settingsGroupId);
        if (group) onSelectGroup(group);
    }, [groups, settingsGroupId, onSelectGroup]);
    const handleToggleArchived = useCallback(() => setShowArchived((v) => !v), []);
    const handleRestoreGroup = useCallback(
        (groupId) => onUpdateGroup(groupId, { status: 'active' }),
        [onUpdateGroup],
    );
    const [archiving, setArchiving] = useState(false);
    const titleRef = useRef(null);
    // The button goes away while the classes are read again: the focus stays on the screen.
    const handleReloadGroups = useCallback(() => {
        if (titleRef.current) titleRef.current.focus();
        onReloadGroups();
    }, [onReloadGroups]);
    // Where the focus goes when the archive confirmation closes: back to the card's ⋮ when
    // it was cancelled, to the title when the class was archived (its card is gone).
    const focusAfterArchiveRef = useRef(null);
    const handleRequestArchive = useCallback((groupId) => setArchivingGroupId(groupId), []);
    const handleCancelArchive = useCallback(() => {
        focusAfterArchiveRef.current = `classroom-class-menu-${archivingGroupId}`;
        setArchivingGroupId(null);
    }, [archivingGroupId]);
    // Close only when the archive went through; a failure stays in the dialog with its error.
    const handleConfirmArchive = useCallback(async () => {
        if (!archivingGroupId) return;
        setArchiving(true);
        const ok = await onUpdateGroup(archivingGroupId, { status: 'archived' });
        setArchiving(false);
        if (ok === false) return;
        focusAfterArchiveRef.current = 'title';
        setArchivingGroupId(null);
    }, [archivingGroupId, onUpdateGroup]);
    useEffect(() => {
        if (archivingGroupId || !focusAfterArchiveRef.current) return;
        const target = focusAfterArchiveRef.current;
        focusAfterArchiveRef.current = null;
        const el = target === 'title' ? titleRef.current : document.querySelector(`[data-testid="${target}"]`);
        if (el) el.focus();
    }, [archivingGroupId]);
    // Open an assignment of the 「確認が必要な課題」 band on its members (where submissions are returned).
    const handleOpenReviewAssignment = useCallback(
        (classroomId) => onOpenUngrouped(classroomId, { tab: 'members' }),
        [onOpenUngrouped],
    );

    const handleAssignStandard = useCallback(
        () => onAssignStandard(unassignedGroups),
        [onAssignStandard, unassignedGroups],
    );

    const activeGroups = groups.filter((g) => g.status !== 'archived');
    // Archived classes stay reachable (issue #1051): 「アーカイブ済みのクラス」 next to the
    // title switches the cards to them, each with a restore button, so an accidental
    // archive is self-recoverable instead of a support inquiry.
    const archivedGroups = groups.filter((g) => g.status === 'archived');
    const listingArchived = showArchived && archivedGroups.length > 0;
    // The last archived class was restored: go back to the classes.
    const hasArchived = archivedGroups.length > 0;
    useEffect(() => {
        if (!hasArchived) setShowArchived(false);
    }, [hasArchived]);
    const countFor = (groupId) => classrooms.filter((c) => c.groupId === groupId).length;
    // develop-compat safety net: assignments that do not belong to any class
    // yet (e.g. a co-teacher logs in before the owner's account migrated, or
    // migration failed). They must never be hidden — list them directly.
    const knownGroupIds = new Set(groups.map((g) => g.groupId));
    const ungrouped = classrooms.filter((c) => !c.groupId || !knownGroupIds.has(c.groupId));
    const settingsGroup = groups.find((g) => g.groupId === settingsGroupId);
    const archivingGroup = groups.find((g) => g.groupId === archivingGroupId);

    // A Google teacher without a class of this school year starts with the import (EPIC #5413 P1).
    const schoolYear = currentSchoolYear();
    const leadsWithImport =
        !!onShowGoogleCourses &&
        groupsLoaded &&
        groupsKnown &&
        !listingArchived &&
        !hasClassOfYear(groups, schoolYear);

    // The header path starts at 「クラス管理」 (#1956 Q2): here it goes back to the cards.
    const classListCrumb = {
        label: intl.formatMessage(breadcrumbMessages.top),
        onClick: handleCloseSettings,
        testId: 'classroom-breadcrumb-class-list',
    };

    // クラス設定（#1108: インラインカード → 画面遷移）
    if (settingsGroup) {
        return (
            <TeacherScreen
                breadcrumbs={[
                    classListCrumb,
                    {
                        ...classCrumb(settingsGroup, intl),
                        onClick: handleOpenSettingsGroup,
                        testId: 'classroom-breadcrumb-assignments',
                    },
                    { label: intl.formatMessage(classTabMessages.settings) },
                ]}
                className={`${styles.classList} ${styles.classSettingsScreen}`}
                error={error}
                errorTitle={errorTitle}
                testId="classroom-phase-teacher-class-list"
            >
                <TeacherSubView
                    closeLabel={intl.formatMessage(closeRowMessages.backToClassList)}
                    title={intl.formatMessage(classTabMessages.settings)}
                    onClose={handleCloseSettings}
                >
                    <ClassSettingsForm
                        group={settingsGroup}
                        isLoading={isLoading}
                        onCancel={handleCloseSettings}
                        onUpdateGroup={onUpdateGroup}
                        screenMemory={screenMemory}
                    />
                </TeacherSubView>
            </TeacherScreen>
        );
    }

    const renderCard = (group) => (
        <ClassCard
            key={group.groupId}
            assignmentCount={countFor(group.groupId)}
            assignmentsLoading={!classroomsLoaded}
            group={group}
            groups={groups}
            isLoading={isLoading}
            leftCount={standardLeft[group.groupId] ? standardLeft[group.groupId].left : 0}
            nextLesson={nextLessonFor(classrooms, group.groupId, now)}
            todayAssignment={todayAssignmentFor(group)}
            undecidedCount={undecidedLessonCountFor(classrooms, group.groupId, now)}
            onContinueStandard={onContinueStandard}
            onRequestArchive={handleRequestArchive}
            onRestoreGroup={handleRestoreGroup}
            onSelectGroup={onSelectGroup}
            onShowEvaluation={onShowEvaluation}
            onShowSettings={handleShowSettings}
        />
    );

    return (
        <TeacherScreen
            breadcrumbs={[{ label: intl.formatMessage(breadcrumbMessages.top) }]}
            className={`${styles.classList} ${styles.classListLanding}`}
            // A failed "Create" must be readable in the dialog, not dimmed behind it.
            error={showCreateForm || archivingGroup ? null : error}
            errorTitle={errorTitle}
            testId="classroom-phase-teacher-class-list"
        >
            {/* 見出しの行: 見出し「クラス」・アーカイブ済み・インポート・主ボタン（L1・R2: 主ボタンは 1 つ）。 */}
            <div className={styles.classListHeading}>
                <h2 className={styles.classListTitle} ref={titleRef} tabIndex={-1}>
                    <FormattedMessage
                        defaultMessage="Classes"
                        description="Title of the class list (post-login landing view)"
                        id="gui.classroom.classList.title"
                    />
                </h2>
                {isLoading && groupsLoaded ? (
                    <span
                        className={styles.classListLoading}
                        data-testid="classroom-class-list-loading"
                        role="status"
                    >
                        <FormattedMessage {...loadingMessages.list} />
                    </span>
                ) : null}
                <span className={styles.classListHeadingSpacer} />
                {archivedGroups.length > 0 ? (
                    <ClassroomButton
                        ariaExpanded={listingArchived}
                        dataTestId="classroom-show-archived"
                        variant="text"
                        onClick={handleToggleArchived}
                    >
                        {listingArchived ? (
                            <FormattedMessage
                                defaultMessage="Back to classes"
                                description="Button that leaves the archived classes and shows the active ones again"
                                id="gui.classroom.classList.hideArchived"
                            />
                        ) : (
                            intl.formatMessage(
                                {
                                    defaultMessage: 'Archived classes ({count})',
                                    description: 'Toggle of the archived classes section in the class list',
                                    id: 'gui.classroom.classList.showArchived',
                                },
                                { count: archivedGroups.length },
                            )
                        )}
                    </ClassroomButton>
                ) : null}
                {onShowGoogleCourses && !leadsWithImport ? (
                    <ClassroomButton
                        dataTestId="classroom-class-import-gc"
                        disabled={isLoading}
                        onClick={onShowGoogleCourses}
                    >
                        <FormattedMessage
                            defaultMessage="Import from Google Classroom"
                            description="Button on the class list to import a GC course as a class"
                            id="gui.classroom.classList.importGc"
                        />
                    </ClassroomButton>
                ) : null}
                {leadsWithImport ? null : (
                    <ClassroomButton
                        dataTestId="classroom-class-create"
                        disabled={isLoading}
                        variant="primary"
                        onClick={handleOpenCreate}
                    >
                        <span aria-hidden="true">{'＋'}</span>
                        <FormattedMessage
                            defaultMessage="Create a class"
                            description="Button that opens the class creation dialog"
                            id="gui.classroom.classList.create"
                        />
                    </ClassroomButton>
                )}
            </div>
            {lacksEmail ? (
                <p className={styles.classListNoEmail} data-testid="classroom-class-list-no-email">
                    <FormattedMessage
                        defaultMessage="We cannot confirm an email address from your Microsoft account, so you cannot join other teachers' classes as a co-teacher. You can still use your own classes."
                        description="Note on the class list for a teacher whose Microsoft account has no confirmed email"
                        id="gui.classroom.classList.noEmail"
                    />
                </p>
            ) : null}
            {leadsWithImport ? (
                <div className={styles.classListLead} data-testid="classroom-class-import-hero">
                    <p className={styles.classListLeadText}>
                        <FormattedMessage {...googleImportMessages.lead} values={{ year: String(schoolYear) }} />
                    </p>
                    <ClassroomButton
                        className={styles.classListLeadButton}
                        dataTestId="classroom-class-import-gc"
                        disabled={isLoading}
                        variant="primary"
                        onClick={onShowGoogleCourses}
                    >
                        <FormattedMessage {...googleImportMessages.leadButton} />
                    </ClassroomButton>
                    <ClassroomButton
                        dataTestId="classroom-class-create"
                        disabled={isLoading}
                        variant="text"
                        onClick={handleOpenCreate}
                    >
                        <FormattedMessage {...googleImportMessages.createOwn} />
                    </ClassroomButton>
                </div>
            ) : null}
            {onAssignStandard && unassignedGroups.length > 0 && !listingArchived ? (
                <SuggestionBanner
                    actionDisabled={isLoading}
                    actionLabel={<FormattedMessage {...standardAssignMessages.crumb} />}
                    actionVariant="secondary"
                    heading={
                        <FormattedMessage
                            defaultMessage="{count, plural, one {# class has} other {# classes have}} no standard assignment yet."
                            description="Band on the class list: imported classes without any assignment, with a button that assigns standard assignments to them together"
                            id="gui.classroom.classList.unassigned"
                            values={{ count: unassignedGroups.length }}
                        />
                    }
                    testId="classroom-class-unassigned"
                    onAction={handleAssignStandard}
                />
            ) : null}
            {listingArchived ? null : (
                <TeacherReviewBand
                    classrooms={classrooms}
                    groups={groups}
                    isLoading={isLoading}
                    onOpenAssignment={handleOpenReviewAssignment}
                />
            )}
            {/* 件数で長さが変わる一覧は、この枠の中だけでスクロールする（R6）。
                「クラスを作成」は枠の外なので常に見える。 */}
            <div className={styles.classListScroll} data-testid="classroom-class-list-scroll">
                {listingArchived ? (
                    <div>
                        <h3 className={styles.archivedHeading}>
                            {intl.formatMessage(
                                {
                                    defaultMessage: 'Archived classes ({count})',
                                    description: 'Toggle of the archived classes section in the class list',
                                    id: 'gui.classroom.classList.showArchived',
                                },
                                { count: archivedGroups.length },
                            )}
                        </h3>
                        <ul className={styles.classCards} data-testid="classroom-archived-class-list">
                            {archivedGroups.map(renderCard)}
                        </ul>
                    </div>
                ) : groupsLoaded ? (
                    <React.Fragment>
                        {groupsKnown ? null : (
                            // 読めなかった: クラスが無いのかは分からないので、「まだクラスがありません」と言わない（#5483）。
                            <div
                                className={styles.classListFailed}
                                data-testid="classroom-class-list-failed"
                                role="alert"
                            >
                                <p className={styles.classListEmpty}>
                                    <FormattedMessage
                                        defaultMessage="Could not load your classes."
                                        description="On the class list, in place of the classes, when they could not be read (#5483)"
                                        id="gui.classroom.classList.loadFailed"
                                    />
                                </p>
                                <ClassroomButton
                                    dataTestId="classroom-class-list-reload"
                                    onClick={handleReloadGroups}
                                >
                                    <FormattedMessage
                                        defaultMessage="Load again"
                                        description="Button that reads the classes again after they could not be read (#5483)"
                                        id="gui.classroom.classList.reload"
                                    />
                                </ClassroomButton>
                            </div>
                        )}
                        {groupsKnown && activeGroups.length === 0 && !leadsWithImport ? (
                            <p className={styles.classListEmpty} data-testid="classroom-class-list-empty">
                                <FormattedMessage
                                    defaultMessage={'No classes yet. Press "Create a class" to get started.'}
                                    description="Empty state of the class list"
                                    id="gui.classroom.classList.empty"
                                />
                            </p>
                        ) : null}
                        {groupsKnown && ungrouped.length > 0 ? (
                            <div className={styles.ungroupedSection} data-testid="classroom-ungrouped-list">
                                <p className={styles.teacherViewHint}>
                                    <FormattedMessage
                                        defaultMessage="Assignments not in any of your classes (shared with you or not yet migrated):"
                                        description="Heading of the ungrouped assignments fallback list"
                                        id="gui.classroom.classList.ungroupedHint"
                                    />
                                </p>
                                <ul className={styles.ungroupedCards}>
                                    {ungrouped.map((c) => (
                                        <li key={c.classroomId}>
                                            <button
                                                className={styles.ungroupedCard}
                                                data-classroom-id={c.classroomId}
                                                data-testid={`classroom-ungrouped-open-${c.classroomId}`}
                                                disabled={isLoading}
                                                type="button"
                                                onClick={handleOpenUngrouped}
                                            >
                                                <span className={styles.ungroupedCardName}>
                                                    {c.assignmentName || c.className}
                                                </span>
                                                <span className={styles.ungroupedCardMeta}>{c.className}</span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ) : null}
                        {activeGroups.length > 0 ? (
                            <ul className={styles.classCards} data-testid="classroom-class-list">
                                {activeGroups.map(renderCard)}
                            </ul>
                        ) : null}
                        {activeGroups.length > 0 && !classroomsLoaded ? (
                            <LoadingStatus testId="classroom-class-list-assignments-loading">
                                <FormattedMessage
                                    defaultMessage="Loading assignments…"
                                    description="Said to screen readers while the class cards wait for their assignments (#3572)"
                                    id="gui.classroom.classList.loadingAssignments"
                                />
                            </LoadingStatus>
                        ) : null}
                    </React.Fragment>
                ) : (
                    // クラスがまだ 1 つも届いていない: 「まだクラスがありません」と出さずに全体の形（#3572）。
                    <LoadingWhole
                        label={<FormattedMessage {...loadingMessages.list} />}
                        testId="classroom-class-list-loading-whole"
                    />
                )}
            </div>
            {showCreateForm ? (
                <CreateClassDialog
                    error={error}
                    errorTitle={errorTitle}
                    isLoading={isLoading}
                    onCancel={handleCloseCreate}
                    onCreate={onCreateClassWithAssignment}
                />
            ) : null}
            {archivingGroup ? (
                <ArchiveClassDialog
                    error={error}
                    errorTitle={errorTitle}
                    group={archivingGroup}
                    isLoading={isLoading || archiving}
                    onCancel={handleCancelArchive}
                    onConfirm={handleConfirmArchive}
                />
            ) : null}
        </TeacherScreen>
    );
};

TeacherClassList.propTypes = {
    classrooms: PropTypes.arrayOf(PropTypes.object).isRequired,
    /** The assignment list has arrived (#3572). Until then the cards show the loading shape, not 0. */
    classroomsLoaded: PropTypes.bool,
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    groups: PropTypes.arrayOf(PropTypes.object).isRequired,
    /** The class list was read. When it failed, 「今年度のクラスが無い」 cannot be said (#5414). */
    groupsKnown: PropTypes.bool,
    /** The class list has arrived (#3572). Until then the whole loading shape, not 「まだクラスがありません」. */
    groupsLoaded: PropTypes.bool,
    isLoading: PropTypes.bool,
    /** The teacher's Microsoft account has no email that co-teachers are matched by. */
    lacksEmail: PropTypes.bool,
    onCreateClassWithAssignment: PropTypes.func.isRequired,
    /** The dialog asked for by `openCreateForm` is open: the next visit starts without it. */
    onCreateFormOpened: PropTypes.func,
    onOpenUngrouped: PropTypes.func.isRequired,
    /** Reads the classes again after a failure (`groupsKnown` is false). */
    onReloadGroups: PropTypes.func,
    onSelectGroup: PropTypes.func.isRequired,
    onShowEvaluation: PropTypes.func,
    onShowGoogleCourses: PropTypes.func,
    onUpdateGroup: PropTypes.func.isRequired,
    /** Open with the create dialog (［自分でクラスを作成する］ of the Google Classroom import). */
    openCreateForm: PropTypes.bool,
    /** The classes whose standard assignments stopped in the middle: `{[groupId]: {left}}` (use-standard-left.js). */
    standardLeft: PropTypes.objectOf(PropTypes.shape({ left: PropTypes.number.isRequired })),
    /** The imported classes without any assignment (use-standard-left.js). */
    unassignedGroups: PropTypes.arrayOf(PropTypes.object),
    /** Opens the assigning for these classes. Without it (a Microsoft teacher) the band is not shown. */
    onAssignStandard: PropTypes.func,
    onContinueStandard: PropTypes.func,
    /** Kept by the container while class management is hidden (#3243, `useHideStore`). */
    screenMemory: PropTypes.shape({ hidden: PropTypes.bool, stores: PropTypes.instanceOf(Map) }),
};

export default TeacherClassList;
