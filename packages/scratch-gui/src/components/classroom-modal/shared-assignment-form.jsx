/**
 * Share form for みんなの課題 (EPIC #1066, S2): publishes the currently open
 * assignment (pages + starter) to the nationwide shared library. Collects
 * the school attributes (D5), the supplement URL with explicit guidance on
 * what belongs there (D4), the minimal author profile (D6), and the CC BY
 * 4.0 consent (D2).
 *
 * Layout (#2791): every field has a visible label (R1) and the placeholders
 * are only examples. The fields a teacher rarely changes (lesson count, tags,
 * supplement URL, author profile) are folded into「詳しい設定」, which shows
 * their current values on one line while closed (R3), so［共有する］stays
 * visible at 1300×600 (R6).
 */
import PropTypes from 'prop-types';
import React, { useCallback, useId, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { SCHOOL_LEVELS, SUBJECTS_BY_LEVEL, gradesForLevel, parseTags } from '../../lib/shared-assignment-taxonomy.js';
import { detectSharedAuthorProfile, persistSharedAuthorProfile } from '../../lib/shared-author-profile.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';

const schoolLevelMessages = {
    elementary: {
        defaultMessage: 'Elementary school',
        description: 'School level choice: elementary',
        id: 'gui.classroom.shared.levelElementary',
    },
    'junior-high': {
        defaultMessage: 'Junior high school',
        description: 'School level choice: junior high',
        id: 'gui.classroom.shared.levelJuniorHigh',
    },
    high: {
        defaultMessage: 'High school',
        description: 'School level choice: high school',
        id: 'gui.classroom.shared.levelHigh',
    },
    other: {
        defaultMessage: 'Other',
        description: 'School level choice: other',
        id: 'gui.classroom.shared.levelOther',
    },
};

const messages = defineMessages({
    none: {
        defaultMessage: 'none',
        description: 'Value shown on the folded advanced settings when a field is empty',
        id: 'gui.classroom.shared.noneValue',
    },
    authorMissing: {
        defaultMessage: 'please enter',
        description: 'Value shown on the folded advanced settings when the required display name is empty',
        id: 'gui.classroom.shared.authorMissing',
    },
    urlSet: {
        defaultMessage: 'set',
        description: 'Value shown on the folded advanced settings when a supplement URL is entered',
        id: 'gui.classroom.shared.urlSet',
    },
    urlError: {
        defaultMessage: 'The URL must start with https://',
        description: 'Error when the supplement URL is not https',
        id: 'gui.classroom.shared.urlError',
    },
});

/* 欄の名前（R1）。任意の欄には「（なくてもよい）」を添える。 */
const FieldLabel = ({ children, optional }) => (
    <span className={styles.sharedFormLabel}>
        {children}
        {optional ? (
            <span className={styles.sharedFormOptional}>
                <FormattedMessage
                    defaultMessage="(optional)"
                    description="Marker after the label of an optional field of the share form"
                    id="gui.classroom.shared.optional"
                />
            </span>
        ) : null}
    </span>
);

FieldLabel.propTypes = {
    children: PropTypes.node,
    optional: PropTypes.bool,
};

const SharedAssignmentForm = ({
    selectedClassroom,
    initialValues,
    heading,
    isLoading,
    onCancel,
    onShare,
    submitLabel,
}) => {
    const intl = useIntl();
    const gradesLabelId = useId();
    const savedProfile = detectSharedAuthorProfile();
    // 編集モード (#1110: 限定公開 → 全体公開に広げる) では既存項目の値を
    // 初期値にする。新規共有では対象課題の名前から始める。
    const initial = initialValues || {};
    const [title, setTitle] = useState(
        initial.title || selectedClassroom?.assignmentName || selectedClassroom?.className || '',
    );
    const [summary, setSummary] = useState(initial.summary || '');
    const [schoolLevel, setSchoolLevel] = useState(initial.schoolLevel || 'junior-high');
    const [grades, setGrades] = useState(initial.grades || []);
    const [subject, setSubject] = useState(initial.subject || '');
    const [tagsText, setTagsText] = useState((initial.tags || []).join(', '));
    const [lessonCount, setLessonCount] = useState(initial.lessonCount ? String(initial.lessonCount) : '');
    const [supplementUrl, setSupplementUrl] = useState(initial.supplementUrl || '');
    const [authorName, setAuthorName] = useState(initial.authorName || savedProfile.authorName);
    const [authorAffiliation, setAuthorAffiliation] = useState(
        initial.authorAffiliation || savedProfile.authorAffiliation,
    );
    const [consent, setConsent] = useState(false);
    // 表示名は必須なので、まだ無いときは「詳しい設定」を開いて始める（閉じたままだと
    // ［共有する］が押せない理由が見えない）。
    const [advancedOpen, setAdvancedOpen] = useState(() => !(initial.authorName || savedProfile.authorName));

    const handleTitleChange = useCallback((e) => setTitle(e.target.value), []);
    const handleSummaryChange = useCallback((e) => setSummary(e.target.value), []);
    const handleLevelChange = useCallback((e) => {
        setSchoolLevel(e.target.value);
        // Grades and the subject vocabulary depend on the level.
        setGrades([]);
        setSubject('');
    }, []);
    const handleGradeToggle = useCallback((e) => {
        const grade = parseInt(e.target.value, 10);
        setGrades((prev) => (prev.includes(grade) ? prev.filter((g) => g !== grade) : [...prev, grade]));
    }, []);
    const handleSubjectChange = useCallback((e) => setSubject(e.target.value), []);
    const handleTagsChange = useCallback((e) => setTagsText(e.target.value), []);
    const handleLessonCountChange = useCallback((e) => setLessonCount(e.target.value), []);
    const handleUrlChange = useCallback((e) => setSupplementUrl(e.target.value), []);
    const handleAuthorNameChange = useCallback((e) => setAuthorName(e.target.value), []);
    const handleAffiliationChange = useCallback((e) => setAuthorAffiliation(e.target.value), []);
    const handleConsentChange = useCallback((e) => setConsent(e.target.checked), []);
    const handleAdvancedToggle = useCallback((e) => setAdvancedOpen(e.currentTarget.open), []);

    const subjects = SUBJECTS_BY_LEVEL[schoolLevel] || [];
    const urlLooksValid = supplementUrl.trim() === '' || supplementUrl.trim().startsWith('https://');
    const canSubmit =
        title.trim().length > 0 &&
        subject.trim().length > 0 &&
        authorName.trim().length > 0 &&
        urlLooksValid &&
        consent &&
        !isLoading;

    const handleSubmit = useCallback(
        (e) => {
            e.preventDefault();
            if (!canSubmit) return;
            persistSharedAuthorProfile({
                authorName: authorName.trim(),
                authorAffiliation: authorAffiliation.trim(),
            });
            onShare({
                // 編集モード (selectedClassroom なし) では classroomId を送らない。
                ...(selectedClassroom ? { classroomId: selectedClassroom.classroomId } : {}),
                title: title.trim(),
                summary: summary.trim() || null,
                schoolLevel,
                grades: [...grades].sort((a, b) => a - b),
                subject: subject.trim(),
                tags: parseTags(tagsText),
                lessonCount: lessonCount ? parseInt(lessonCount, 10) : null,
                supplementUrl: supplementUrl.trim() || null,
                authorName: authorName.trim(),
                authorAffiliation: authorAffiliation.trim() || null,
                licenseConsent: true,
            });
        },
        [
            canSubmit,
            onShare,
            selectedClassroom,
            title,
            summary,
            schoolLevel,
            grades,
            subject,
            tagsText,
            lessonCount,
            supplementUrl,
            authorName,
            authorAffiliation,
        ],
    );

    const noneValue = intl.formatMessage(messages.none);
    const parsedTags = parseTags(tagsText);
    const advancedSummary = intl.formatMessage(
        {
            defaultMessage: 'Lessons: {lessons} · Tags: {tags} · Supplement: {url} · Display name: {author}',
            description: 'Current values shown on the folded advanced settings of the share form (R3)',
            id: 'gui.classroom.shared.advancedSummary',
        },
        {
            lessons: lessonCount || noneValue,
            tags: parsedTags.length > 0 ? parsedTags.join(', ') : noneValue,
            // 閉じたままでも、https でない URL が入っていることが分かるようにする。
            url: urlLooksValid
                ? supplementUrl.trim()
                    ? intl.formatMessage(messages.urlSet)
                    : noneValue
                : intl.formatMessage(messages.urlError),
            author: authorName.trim()
                ? [authorName.trim(), authorAffiliation.trim()].filter(Boolean).join(' / ')
                : intl.formatMessage(messages.authorMissing),
        },
    );

    return (
        <form className={styles.sharedForm} data-testid="shared-form" onSubmit={handleSubmit}>
            {/* 共有の手順（teacher-share-step）は ✕ の行が見出しを持つので、見出しは渡されたときだけ出す。 */}
            {heading ? <h3 className={styles.sharedFormTitle}>{heading}</h3> : null}
            <p className={styles.sharedFormHint}>
                <FormattedMessage
                    defaultMessage="The assignment pages and starter project are published as a snapshot. Submissions and student data are never shared."
                    description="Explanation of what sharing publishes"
                    id="gui.classroom.shared.formHint"
                />
            </p>

            <div className={styles.sharedFormGrid}>
                <label className={styles.sharedFormField}>
                    <FieldLabel>
                        <FormattedMessage
                            defaultMessage="Title"
                            description="Label of the shared assignment title"
                            id="gui.classroom.shared.titleLabel"
                        />
                    </FieldLabel>
                    <input
                        data-testid="shared-form-title"
                        disabled={isLoading}
                        maxLength={50}
                        placeholder={intl.formatMessage({
                            defaultMessage: 'e.g. Cat collector for beginners',
                            description: 'Placeholder (an example) of the shared assignment title',
                            id: 'gui.classroom.shared.titlePlaceholder',
                        })}
                        type="text"
                        value={title}
                        onChange={handleTitleChange}
                    />
                </label>
                <label className={styles.sharedFormField}>
                    <FieldLabel optional>
                        <FormattedMessage
                            defaultMessage="Description"
                            description="Label of the shared assignment summary"
                            id="gui.classroom.shared.summaryLabel"
                        />
                    </FieldLabel>
                    <input
                        data-testid="shared-form-summary"
                        disabled={isLoading}
                        maxLength={100}
                        placeholder={intl.formatMessage({
                            defaultMessage: 'e.g. A first game-making lesson',
                            description: 'Placeholder (an example) of the shared assignment summary',
                            id: 'gui.classroom.shared.summaryPlaceholder',
                        })}
                        type="text"
                        value={summary}
                        onChange={handleSummaryChange}
                    />
                </label>
                <label className={styles.sharedFormField}>
                    <FieldLabel>
                        <FormattedMessage
                            defaultMessage="School level"
                            description="Label of the school level selector"
                            id="gui.classroom.shared.levelLabel"
                        />
                    </FieldLabel>
                    <select
                        data-testid="shared-form-level"
                        disabled={isLoading}
                        value={schoolLevel}
                        onChange={handleLevelChange}
                    >
                        {SCHOOL_LEVELS.map((level) => (
                            <option key={level.value} value={level.value}>
                                {intl.formatMessage(schoolLevelMessages[level.value])}
                            </option>
                        ))}
                    </select>
                </label>
                <label className={styles.sharedFormField}>
                    <FieldLabel>
                        <FormattedMessage
                            defaultMessage="Subject"
                            description="Label of the subject selector"
                            id="gui.classroom.shared.subjectLabel"
                        />
                    </FieldLabel>
                    {subjects.length > 0 ? (
                        <select
                            data-testid="shared-form-subject"
                            disabled={isLoading}
                            value={subject}
                            onChange={handleSubjectChange}
                        >
                            <option value="">
                                {intl.formatMessage({
                                    defaultMessage: 'Choose…',
                                    description: 'Empty option of the subject selector',
                                    id: 'gui.classroom.shared.subjectChoose',
                                })}
                            </option>
                            {subjects.map((s) => (
                                <option key={s} value={s}>
                                    {s}
                                </option>
                            ))}
                        </select>
                    ) : (
                        <input
                            data-testid="shared-form-subject-free"
                            disabled={isLoading}
                            maxLength={20}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'e.g. Integrated studies',
                                description: 'Placeholder (an example) of the free subject input',
                                id: 'gui.classroom.shared.subjectPlaceholder',
                            })}
                            type="text"
                            value={subject}
                            onChange={handleSubjectChange}
                        />
                    )}
                </label>
            </div>

            <div aria-labelledby={gradesLabelId} className={styles.sharedFormGrades} role="group">
                <span id={gradesLabelId}>
                    <FieldLabel optional>
                        <FormattedMessage
                            defaultMessage="Grades"
                            description="Label of the grade checkboxes"
                            id="gui.classroom.shared.gradesLabel"
                        />
                    </FieldLabel>
                </span>
                {gradesForLevel(schoolLevel).map((grade) => (
                    <label key={grade} className={styles.sharedFormGrade}>
                        <input
                            checked={grades.includes(grade)}
                            data-testid={`shared-form-grade-${grade}`}
                            disabled={isLoading}
                            type="checkbox"
                            value={grade}
                            onChange={handleGradeToggle}
                        />
                        {intl.formatMessage(
                            {
                                defaultMessage: 'Grade {grade}',
                                description: 'Grade checkbox label',
                                id: 'gui.classroom.shared.gradeN',
                            },
                            { grade },
                        )}
                    </label>
                ))}
            </div>

            <details
                className={styles.sharedFormAdvanced}
                data-testid="shared-form-advanced"
                open={advancedOpen}
                onToggle={handleAdvancedToggle}
            >
                <summary className={styles.sharedFormAdvancedToggle} data-testid="shared-form-advanced-toggle">
                    <FormattedMessage
                        defaultMessage="Advanced settings"
                        description="Toggle of the folded advanced settings of the share form"
                        id="gui.classroom.shared.advanced"
                    />
                    <span className={styles.sharedFormAdvancedValues} data-testid="shared-form-advanced-summary">
                        {advancedSummary}
                    </span>
                </summary>
                <div className={styles.sharedFormGrid}>
                    <label className={styles.sharedFormField}>
                        <FieldLabel optional>
                            <FormattedMessage
                                defaultMessage="Lessons"
                                description="Label of the expected lesson count"
                                id="gui.classroom.shared.lessonCountLabel"
                            />
                        </FieldLabel>
                        <input
                            data-testid="shared-form-lesson-count"
                            disabled={isLoading}
                            max={20}
                            min={1}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'e.g. 2',
                                description: 'Placeholder (an example) of the expected lesson count',
                                id: 'gui.classroom.shared.lessonCountPlaceholder',
                            })}
                            type="number"
                            value={lessonCount}
                            onChange={handleLessonCountChange}
                        />
                    </label>
                    <label className={styles.sharedFormField}>
                        <FieldLabel optional>
                            <FormattedMessage
                                defaultMessage="Tags (comma separated, up to 5)"
                                description="Label of the tags input"
                                id="gui.classroom.shared.tagsLabel"
                            />
                        </FieldLabel>
                        <input
                            data-testid="shared-form-tags"
                            disabled={isLoading}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'e.g. 甲子園, メッシュ',
                                description: 'Placeholder (an example) of the tags input',
                                id: 'gui.classroom.shared.tagsPlaceholder',
                            })}
                            type="text"
                            value={tagsText}
                            onChange={handleTagsChange}
                        />
                    </label>
                    <label className={`${styles.sharedFormField} ${styles.sharedFormFieldWide}`}>
                        <FieldLabel optional>
                            <FormattedMessage
                                defaultMessage="Supplement URL (https only)"
                                description="Label of the supplement URL input"
                                id="gui.classroom.shared.urlLabel"
                            />
                        </FieldLabel>
                        <input
                            data-testid="shared-form-url"
                            disabled={isLoading}
                            maxLength={500}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'e.g. https://docs.google.com/…',
                                description: 'Placeholder (an example) of the supplement URL input',
                                id: 'gui.classroom.shared.urlPlaceholder',
                            })}
                            type="url"
                            value={supplementUrl}
                            onChange={handleUrlChange}
                        />
                        <span className={styles.sharedFormUrlHint} data-testid="shared-form-url-hint">
                            <FormattedMessage
                                defaultMessage="Link to material that shows how to run the lesson — a lesson plan, slides, or a study report. We recommend a Google Drive / Google Docs link set to “anyone with the link can view”."
                                description="Guidance describing what the supplement URL should contain (D4)"
                                id="gui.classroom.shared.urlHint"
                            />
                        </span>
                        {urlLooksValid ? null : (
                            <span className={styles.sharedFormUrlError} data-testid="shared-form-url-error">
                                {intl.formatMessage(messages.urlError)}
                            </span>
                        )}
                    </label>
                    <label className={styles.sharedFormField}>
                        <FieldLabel>
                            <FormattedMessage
                                defaultMessage="Display name (shown as the author credit)"
                                description="Label of the author display name"
                                id="gui.classroom.shared.authorNameLabel"
                            />
                        </FieldLabel>
                        <input
                            data-testid="shared-form-author-name"
                            disabled={isLoading}
                            maxLength={30}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'e.g. Rubio',
                                description: 'Placeholder (an example) of the author display name',
                                id: 'gui.classroom.shared.authorNamePlaceholder',
                            })}
                            type="text"
                            value={authorName}
                            onChange={handleAuthorNameChange}
                        />
                    </label>
                    <label className={styles.sharedFormField}>
                        <FieldLabel optional>
                            <FormattedMessage
                                defaultMessage="Affiliation"
                                description="Label of the author affiliation"
                                id="gui.classroom.shared.affiliationLabel"
                            />
                        </FieldLabel>
                        <input
                            data-testid="shared-form-author-affiliation"
                            disabled={isLoading}
                            maxLength={50}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'e.g. Shimane / public junior high',
                                description: 'Placeholder (an example) of the author affiliation',
                                id: 'gui.classroom.shared.affiliationPlaceholder',
                            })}
                            type="text"
                            value={authorAffiliation}
                            onChange={handleAffiliationChange}
                        />
                    </label>
                </div>
            </details>

            {/* CC BY の同意はふつうのチェックボックスと説明（注意の色を使わない・R4）。 */}
            <label className={styles.sharedFormConsent}>
                <input
                    checked={consent}
                    data-testid="shared-form-consent"
                    disabled={isLoading}
                    type="checkbox"
                    onChange={handleConsentChange}
                />
                <FormattedMessage
                    defaultMessage="I publish this assignment under the CC BY 4.0 license and allow other teachers to use and adapt it in their lessons (credited to my display name)."
                    description="CC BY 4.0 consent checkbox (D2)"
                    id="gui.classroom.shared.consent"
                />
            </label>

            <div className={styles.formFooter}>
                <ClassroomButton dataTestId="shared-form-cancel" disabled={isLoading} onClick={onCancel}>
                    <FormattedMessage
                        defaultMessage="Cancel"
                        description="Cancel button of the share form"
                        id="gui.classroom.shared.cancel"
                    />
                </ClassroomButton>
                <ClassroomButton
                    dataTestId="shared-form-submit"
                    disabled={!canSubmit}
                    type="submit"
                    variant="primary"
                >
                    {submitLabel || (
                        <FormattedMessage
                            defaultMessage="Share"
                            description="Submit button of the share form"
                            id="gui.classroom.shared.submit"
                        />
                    )}
                </ClassroomButton>
            </div>
        </form>
    );
};

SharedAssignmentForm.propTypes = {
    heading: PropTypes.node,
    initialValues: PropTypes.object,
    isLoading: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    onShare: PropTypes.func.isRequired,
    selectedClassroom: PropTypes.object,
    submitLabel: PropTypes.node,
};

export default SharedAssignmentForm;
