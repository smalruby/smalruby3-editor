/**
 * クラス一覧のカード（EPIC #1956 Q4・Q5・#1959）。Google Classroom のクラスのカードより低く、
 * 4 列 × 2 行で 8 クラスが 1300×600 の 1 画面に入る大きさ。
 *
 * - 上: クラスの色の帯（`classColorFor`）に名前と年度・セクション。
 * - 本文: 要約（課題の数・生徒の数）と今日の課題。今日の課題の授業日が過ぎていれば、
 *   日付に「前回」を付け（#5502）、その下に次の授業日（#5494）。共同管理・Google Classroom・生成 AI は小さな札。
 *   課題を読み終わるまでは、本文の 2 行を「大きなまとまり」の読みこみ中の形にする（「課題 0 件」と
 *   出さない・#3572・docs/design-system/components/loading.md）。
 * - 標準課題の割り当てが途中のクラスだけ: 「途中です。あと N 件」と［続きを作る］（#5416）。
 * - 下: ［採点］［⚙ 設定］と ⋮。アーカイブは ⋮ の中（取り消せる操作なので赤にしない・R4）。
 *   アーカイブ済みのクラスは［元に戻す］だけ。
 */
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { classColorStyle } from '../../lib/classroom-class-color.js';
import { formatClassLabel, formatSchoolYear } from '../../lib/classroom-class-label.js';
import { localDateKey } from '../../lib/classroom-class-list-summary.js';
import { previousLessonDate } from '../../lib/classroom-today-assignment.js';
import { joinMeta } from '../../lib/text-separator.js';
import { Skeleton } from '../loading/loading.jsx';
import BoardMenu, { BoardMenuItem } from './board-menu.jsx';
import ClassroomButton from './classroom-button.jsx';
import ClassroomConfirmDialog from './classroom-confirm-dialog.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';

const messages = defineMessages({
    archiveConfirmTitle: {
        defaultMessage: 'Archive "{name}"?',
        description: 'Title of the dialog that confirms archiving a class from its card menu',
        id: 'gui.classroom.classList.archiveConfirmTitle',
    },
    cardMenu: {
        defaultMessage: 'Class options',
        description: 'Accessible name of the ⋮ menu on a class card',
        id: 'gui.classroom.classList.cardMenu',
    },
    continueOf: {
        defaultMessage: 'Create the rest for {name}',
        description: 'Accessible name of the button that goes on with the standard assignments of a class',
        id: 'gui.classroom.classList.continueOf',
    },
});

// Brand names stay as they are in every language; only "other" is translated.
const GENAI_SERVICE_NAMES = { chatgpt: 'ChatGPT', gemini: 'Gemini' };

/**
 * Short name of the generative AI a class uses, for the card.
 * @param {object} intl - react-intl object
 * @param {?object} genai - the class's stored genai settings
 * @returns {?string} the name, or null when the class does not use one
 */
const genaiServiceName = (intl, genai) => {
    if (!genai || genai.enabled !== true || !genai.service) return null;
    return (
        GENAI_SERVICE_NAMES[genai.service] ||
        intl.formatMessage({
            defaultMessage: 'Other',
            description: 'Generative AI name on a class card when the school chose its own service',
            id: 'gui.classroom.classList.genaiOther',
        })
    );
};

/**
 * 「2026年度・1組」: 帯の 2 行目。セクションが無ければ年度だけ。
 * @param {object} intl - react-intl object
 * @param {object} group - the class
 * @returns {string} the line
 */
const yearSectionLine = (intl, group) => {
    const year = formatSchoolYear(intl, group.year);
    return group.section ? joinMeta(intl, [year, group.section]) : year;
};

/**
 * Small confirmation over the class list before archiving a class from its ⋮ menu (the
 * classroom confirmation dialog・#3000). The archive can be undone from 「アーカイブ済みのクラス」,
 * so the deciding button stays the blue main button, not red (R4).
 * @param {object} props - component props
 * @param {string} props.error - error of the last request (a failed archive is shown here)
 * @param {string} props.errorTitle - title of that error
 * @param {object} props.group - the class to archive
 * @param {boolean} props.isLoading - whether a request is in flight
 * @param {Function} props.onCancel - keeps the class
 * @param {Function} props.onConfirm - archives the class
 * @returns {React.ReactElement} the dialog
 */
const ArchiveClassDialog = ({ error, errorTitle, group, isLoading, onCancel, onConfirm }) => {
    const intl = useIntl();
    return (
        <ClassroomConfirmDialog
            cancelLabel={
                <FormattedMessage
                    defaultMessage="Keep the class"
                    description="Button that cancels archiving the class"
                    id="gui.classroom.classSettings.archiveConfirmNo"
                />
            }
            cancelTestId="classroom-class-archive-cancel"
            confirmLabel={
                <FormattedMessage
                    defaultMessage="Yes, archive"
                    description="Confirm button that actually archives the class"
                    id="gui.classroom.classSettings.archiveConfirmYes"
                />
            }
            confirmTestId="classroom-class-archive-confirm"
            isLoading={isLoading}
            testId="classroom-class-archive-dialog"
            title={intl.formatMessage(messages.archiveConfirmTitle, { name: formatClassLabel(group, intl) })}
            onCancel={onCancel}
            onConfirm={onConfirm}
        >
            <p data-testid="classroom-class-archive-confirm-message">
                <FormattedMessage
                    defaultMessage={
                        'It will be hidden from the class list, but you can restore it anytime from "Archived classes".'
                    }
                    description="Note in the dialog that confirms archiving a class from its card menu"
                    id="gui.classroom.classList.archiveConfirmNote"
                />
            </p>
            <ErrorDisplay error={error} errorTitle={errorTitle} />
        </ClassroomConfirmDialog>
    );
};

ArchiveClassDialog.propTypes = {
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    group: PropTypes.object.isRequired,
    isLoading: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
};

/**
 * The lines of a card body once the assignments arrived: the summary (assignments and students),
 * today's assignment (or why there is none) and, when its lesson is over, the next lesson.
 * @param {object} props - component props
 * @param {number} props.assignmentCount - assignments in the class
 * @param {string} props.id - the class id (for the test ids)
 * @param {object} props.intl - react-intl object
 * @param {?string} [props.nextLessonLine] - the next lesson line, when there is one to add
 * @param {React.ReactNode} props.nextLine - the line of today's assignment. A string (a line with the name of
 *   an assignment) can be cut with 「…」, so the whole of it is shown on hover
 * @param {?number} props.studentCount - students (seat numbers) of the class
 * @returns {React.ReactElement} the lines
 */
const ClassCardSummary = ({ assignmentCount, id, intl, nextLessonLine = null, nextLine, studentCount }) => (
    <React.Fragment>
        <span className={styles.classCardMeta} data-testid={`classroom-class-summary-${id}`}>
            {joinMeta(
                intl,
                [
                    intl.formatMessage(
                        {
                            defaultMessage: '{count, plural, one {# assignment} other {# assignments}}',
                            description: 'Assignment count on a class card',
                            id: 'gui.classroom.classList.assignmentCount',
                        },
                        { count: assignmentCount },
                    ),
                    typeof studentCount === 'number'
                        ? intl.formatMessage(
                              {
                                  defaultMessage: '{count, plural, one {# student} other {# students}}',
                                  description: 'Student count (seat numbers) on a class card',
                                  id: 'gui.classroom.classList.studentCount',
                              },
                              { count: studentCount },
                          )
                        : null,
                ].filter(Boolean),
            )}
        </span>
        <span
            className={styles.classCardNext}
            data-testid={`classroom-class-next-${id}`}
            title={typeof nextLine === 'string' ? nextLine : null}
        >
            {nextLine}
        </span>
        {nextLessonLine ? (
            <span
                className={styles.classCardNext}
                data-testid={`classroom-class-next-lesson-${id}`}
                title={nextLessonLine}
            >
                {nextLessonLine}
            </span>
        ) : null}
    </React.Fragment>
);

ClassCardSummary.propTypes = {
    assignmentCount: PropTypes.number.isRequired,
    id: PropTypes.string.isRequired,
    intl: PropTypes.object.isRequired,
    nextLessonLine: PropTypes.string,
    nextLine: PropTypes.node.isRequired,
    studentCount: PropTypes.number,
};

/**
 * One class card.
 * @param {object} props - component props
 * @param {number} props.assignmentCount - assignments in the class
 * @param {boolean} [props.assignmentsLoading] - the assignments have not arrived yet: the body
 *     shows the loading shape instead of a count that would read 0 (#3572)
 * @param {object} props.group - the class
 * @param {Array<object>} props.groups - every class of the teacher (for the color)
 * @param {boolean} props.isLoading - whether a request is in flight
 * @param {number} [props.leftCount] - standard assignments left when the assigning stopped in the middle (#5416)
 * @param {?{classroom: object, date: string}} props.nextLesson - the next lesson of the class (`nextLessonFor`)
 * @param {?{classroom: object, date: string}} props.todayAssignment - today's assignment (`streamTodayAssignment`)
 * @param {number} [props.undecidedCount] - assignments of the class whose lesson date is undecided (#3470)
 * @param {Function} [props.onContinueStandard] - makes the standard assignments that are left
 * @param {Function} props.onRequestArchive - asks to archive the class (opens the confirmation)
 * @param {Function} props.onRestoreGroup - restores an archived class
 * @param {Function} props.onSelectGroup - opens the class
 * @param {?Function} props.onShowEvaluation - opens grading (null when grading is not available)
 * @param {Function} props.onShowSettings - opens the class settings
 * @returns {React.ReactElement} the card
 */
const ClassCard = ({
    assignmentCount,
    assignmentsLoading = false,
    group,
    groups,
    isLoading,
    leftCount = 0,
    nextLesson,
    onContinueStandard,
    onRequestArchive,
    onRestoreGroup,
    onSelectGroup,
    onShowEvaluation,
    onShowSettings,
    todayAssignment,
    undecidedCount = 0,
}) => {
    const intl = useIntl();
    const handleOpen = useCallback(() => onSelectGroup(group), [onSelectGroup, group]);
    const handleEvaluate = useCallback(() => onShowEvaluation(group), [onShowEvaluation, group]);
    const handleSettings = useCallback(() => onShowSettings(group.groupId), [onShowSettings, group.groupId]);
    const handleRestore = useCallback(() => onRestoreGroup(group.groupId), [onRestoreGroup, group.groupId]);
    const handleArchive = useCallback(() => onRequestArchive(group.groupId), [onRequestArchive, group.groupId]);
    const handleContinue = useCallback(() => onContinueStandard(group), [onContinueStandard, group]);
    const isArchived = group.status === 'archived';
    const genaiName = genaiServiceName(intl, group.genai);
    const label = formatClassLabel(group, intl);
    const id = group.groupId;
    const now = Date.now();
    const monthDay = (key) => intl.formatDate(new Date(`${key}T00:00:00`), { month: 'numeric', day: 'numeric' });

    let nextLine;
    let nextLessonLine = null;
    if (assignmentCount === 0) {
        nextLine = (
            <FormattedMessage
                defaultMessage="No assignments yet"
                description="Class card line when the class has no assignment"
                id="gui.classroom.classList.noAssignments"
            />
        );
    } else if (todayAssignment) {
        // 今日の課題（ストリーム・授業・生徒の画面と同じ 1 つ・EPIC #5480）。
        const name = todayAssignment.classroom.assignmentName || todayAssignment.classroom.className || '';
        // 授業日が過ぎていれば「前回」と日付（ストリームの印と同じ決まり・#5502）、これからなら日付だけ。
        const previousDate = previousLessonDate(todayAssignment, now);
        const isToday = todayAssignment.date === localDateKey(now);
        if (previousDate) {
            nextLine = intl.formatMessage(
                {
                    defaultMessage: "Today's assignment (last lesson {date}): {name}",
                    description:
                        "Class card line: today's assignment of the class from the day after its lesson: it is the assignment of the last lesson, on this date",
                    id: 'gui.classroom.classList.todayAssignmentPrevious',
                },
                {
                    date: monthDay(previousDate),
                    name,
                },
            );
        } else if (todayAssignment.date && !isToday) {
            nextLine = intl.formatMessage(
                {
                    defaultMessage: "Today's assignment ({date}): {name}",
                    description:
                        "Class card line: today's assignment of the class and its lesson date, when the lesson is still ahead",
                    id: 'gui.classroom.classList.todayAssignmentWithDate',
                },
                {
                    date: monthDay(todayAssignment.date),
                    name,
                },
            );
        } else {
            nextLine = intl.formatMessage(
                {
                    defaultMessage: "Today's assignment: {name}",
                    description: "Class card line: today's assignment of the class",
                    id: 'gui.classroom.classList.todayAssignment',
                },
                { name },
            );
        }
        // 今日の課題の授業日が過ぎている（または授業日が無い）ときだけ、次の授業日も出す（#5494）。
        // 今日かこれからなら、それが次の授業日なので足さない。
        if (nextLesson && (!todayAssignment.date || previousDate)) {
            nextLessonLine = intl.formatMessage(
                {
                    defaultMessage: 'Next lesson {date}: {name}',
                    description: 'Class card line: the next lesson date and its assignment',
                    id: 'gui.classroom.classList.nextLesson',
                },
                {
                    date: monthDay(nextLesson.date),
                    name: nextLesson.classroom.assignmentName || nextLesson.classroom.className || '',
                },
            );
        }
    } else if (undecidedCount > 0) {
        // 標準課題から作って授業日をまだ決めていない課題だけが残っているとき（#3470）。
        nextLine = (
            <span data-testid={`classroom-class-next-undecided-${group.groupId}`}>
                <FormattedMessage
                    defaultMessage="Next lesson undecided ({count, plural, one {# assignment} other {# assignments}} without a lesson date)"
                    description="Class card line when there is no assignment for today but some assignments have their lesson date undecided (#3470)"
                    id="gui.classroom.classList.nextLessonUndecided"
                    values={{ count: undecidedCount }}
                />
            </span>
        );
    } else {
        nextLine = (
            <FormattedMessage
                defaultMessage="No upcoming lesson"
                description="Class card line when the class has assignments but none can be today's (e.g. all past their retention date)"
                id="gui.classroom.classList.noNextLesson"
            />
        );
    }

    return (
        <li className={styles.classCard} data-testid={`classroom-class-card-${id}`}>
            <button
                className={styles.classCardMain}
                data-testid={`classroom-class-open-${id}`}
                disabled={isLoading}
                title={label}
                type="button"
                onClick={handleOpen}
            >
                <span
                    className={styles.classCardBand}
                    data-testid={`classroom-class-band-${id}`}
                    style={classColorStyle(id, groups)}
                >
                    <span className={styles.classCardName}>{group.name}</span>
                    <span className={styles.classCardSection}>{yearSectionLine(intl, group)}</span>
                </span>
                <span aria-busy={assignmentsLoading ? true : null} className={styles.classCardBody}>
                    {assignmentsLoading ? (
                        <span className={styles.classCardLoading} data-testid={`classroom-class-loading-${id}`}>
                            <Skeleton className={styles.classCardLoadingMeta} variant="line" width="50%" />
                            <Skeleton variant="line" width="60%" />
                        </span>
                    ) : (
                        <ClassCardSummary
                            assignmentCount={assignmentCount}
                            id={id}
                            intl={intl}
                            nextLessonLine={nextLessonLine}
                            nextLine={nextLine}
                            studentCount={group.studentCount}
                        />
                    )}
                    <span className={styles.classCardBadges}>
                        {isArchived ? (
                            <span className={styles.classCardBadge}>
                                <FormattedMessage
                                    defaultMessage="Archived"
                                    description="Badge for an archived class"
                                    id="gui.classroom.classList.archivedBadge"
                                />
                            </span>
                        ) : null}
                        {group.role === 'co-teacher' ? (
                            <span className={styles.classCardBadge}>
                                <FormattedMessage
                                    defaultMessage="Co-managed"
                                    description="Badge shown when the teacher co-manages this class"
                                    id="gui.classroom.classList.coTeacherBadge"
                                />
                            </span>
                        ) : null}
                        {group.googleClassroomCourseId ? (
                            <span className={styles.classCardBadge}>
                                <FormattedMessage
                                    defaultMessage="Google Classroom"
                                    description="Badge shown when a class is linked to a Google Classroom course"
                                    id="gui.classroom.classList.gcBadge"
                                />
                            </span>
                        ) : null}
                        {genaiName ? (
                            <span className={styles.classCardBadge} data-testid={`classroom-class-genai-${id}`}>
                                {intl.formatMessage(
                                    {
                                        defaultMessage: 'Generative AI: {service}',
                                        description: 'Generative AI used in the class, on a class card',
                                        id: 'gui.classroom.classList.genaiSummary',
                                    },
                                    { service: genaiName },
                                )}
                            </span>
                        ) : null}
                    </span>
                </span>
            </button>
            {leftCount > 0 && !isArchived ? (
                <div className={styles.classCardLeft} data-testid={`classroom-class-left-${id}`}>
                    <span className={styles.classCardLeftText}>
                        <FormattedMessage
                            defaultMessage="Not finished: {count} left"
                            description="Class card: making the standard assignments of the class stopped in the middle"
                            id="gui.classroom.classList.standardLeft"
                            values={{ count: leftCount }}
                        />
                    </span>
                    <ClassroomButton
                        ariaLabel={intl.formatMessage(messages.continueOf, { name: label })}
                        className={styles.classCardFooterButton}
                        dataTestId={`classroom-class-continue-${id}`}
                        disabled={isLoading}
                        onClick={handleContinue}
                    >
                        <FormattedMessage
                            defaultMessage="Create the rest"
                            description="Button on a class card that makes the standard assignments that are left"
                            id="gui.classroom.classList.continue"
                        />
                    </ClassroomButton>
                </div>
            ) : null}
            <div className={styles.classCardFooter}>
                {isArchived ? (
                    <ClassroomButton
                        className={styles.classCardFooterButton}
                        dataTestId={`classroom-class-restore-${id}`}
                        disabled={isLoading}
                        variant="text"
                        onClick={handleRestore}
                    >
                        <FormattedMessage
                            defaultMessage="Restore"
                            description="Button on an archived class card to restore it"
                            id="gui.classroom.classList.restore"
                        />
                    </ClassroomButton>
                ) : (
                    <React.Fragment>
                        {onShowEvaluation ? (
                            <ClassroomButton
                                className={styles.classCardFooterButton}
                                dataTestId={`classroom-class-evaluate-${id}`}
                                disabled={isLoading}
                                variant="text"
                                onClick={handleEvaluate}
                            >
                                <FormattedMessage
                                    defaultMessage="Grade"
                                    description="Button on a class card to open term-end evaluation"
                                    id="gui.classroom.classList.evaluate"
                                />
                            </ClassroomButton>
                        ) : null}
                        <ClassroomButton
                            className={styles.classCardFooterButton}
                            dataTestId={`classroom-class-settings-open-${id}`}
                            disabled={isLoading}
                            variant="text"
                            onClick={handleSettings}
                        >
                            <span aria-hidden="true">{'⚙'}</span>
                            <FormattedMessage
                                defaultMessage="Settings"
                                description="Button on a class card to open its settings"
                                id="gui.classroom.classList.settings"
                            />
                        </ClassroomButton>
                        <span className={styles.classCardFooterSpacer} />
                        <BoardMenu
                            alignRight
                            ariaLabel={intl.formatMessage(messages.cardMenu)}
                            buttonClassName={styles.boardKebab}
                            disabled={isLoading}
                            label="⋮"
                            testId={`classroom-class-menu-${id}`}
                        >
                            {(close) => (
                                <BoardMenuItem
                                    close={close}
                                    disabled={isLoading}
                                    testId={`classroom-class-archive-${id}`}
                                    onSelect={handleArchive}
                                >
                                    <FormattedMessage
                                        defaultMessage="Archive"
                                        description="Button to archive (hide) the class"
                                        id="gui.classroom.classSettings.archive"
                                    />
                                </BoardMenuItem>
                            )}
                        </BoardMenu>
                    </React.Fragment>
                )}
            </div>
        </li>
    );
};

ClassCard.propTypes = {
    assignmentCount: PropTypes.number.isRequired,
    assignmentsLoading: PropTypes.bool,
    group: PropTypes.object.isRequired,
    groups: PropTypes.arrayOf(PropTypes.object).isRequired,
    isLoading: PropTypes.bool,
    leftCount: PropTypes.number,
    nextLesson: PropTypes.shape({
        classroom: PropTypes.object.isRequired,
        date: PropTypes.string.isRequired,
    }),
    onContinueStandard: PropTypes.func,
    onRequestArchive: PropTypes.func,
    onRestoreGroup: PropTypes.func,
    onSelectGroup: PropTypes.func.isRequired,
    onShowEvaluation: PropTypes.func,
    onShowSettings: PropTypes.func.isRequired,
    todayAssignment: PropTypes.shape({
        classroom: PropTypes.object.isRequired,
        date: PropTypes.string.isRequired,
    }),
    undecidedCount: PropTypes.number,
};

export { ArchiveClassDialog, yearSectionLine };
export default ClassCard;
