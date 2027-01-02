/**
 * Assignment board — the main view inside a class (Google Classroom style):
 * the［ストリーム］［授業］tabs, the［＋ 作成 ▾］menu, and the assignments under
 * topic headings ("no topic" first, then the class's topics), newest
 * (sortDate) first. Pressing a row shows the assignment on the right of the list (#6002); on a
 * narrow window the row opens in place (one at a time). The ⋮ of a row edits the
 * topic / sort date, and a topic heading's ⋮ renames or removes the topic
 * (cascading to the assignments on the server).
 *
 * The stream (#1960・Q8・EPIC #5480・#6001): on the left the card of the class and 「確かめること」 (the
 * deadlines and the assignments not returned), on the right the one card of today's assignment (the join
 * code to show the class, with the full-screen display) and the record of the class. A narrow window has
 * one column, with today's assignment on top.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { NO_CLASS_WORK } from '../../containers/use-class-work.js';
import useDocumentVisible from '../../containers/use-document-visible.js';
import { useStandardIndex } from '../../containers/use-standard-source.js';
import { DEFAULT_MESH_GROUP_LIMIT } from '../../lib/classroom-assignment-utils.js';
import { classColorFor } from '../../lib/classroom-class-color.js';
import { formatClassLabel } from '../../lib/classroom-class-label.js';
import {
    currentEmptyReason,
    isAssignmentExpired,
    isLessonDateUndecided,
    lessonDateKey,
    localDateKey,
} from '../../lib/classroom-class-list-summary.js';
import { buildAssignmentSections } from '../../lib/classroom-group-utils.js';
import { retentionLevel } from '../../lib/classroom-retention.js';
import {
    isStandardTopicSection,
    standardMarkNumbers,
    standardTimeNumbers,
    standardUnitNames,
} from '../../lib/classroom-standard-assignments.js';
import { buildStreamEvents, classCheckSummary } from '../../lib/classroom-stream.js';
import {
    boardSummaryTargets,
    nextLessonFrom,
    nowCountsByAssignment,
    pinnedTodayAssignment,
    previousLessonDate,
    shownBoardAssignment,
    streamTodayAssignment,
    suggestFirstAssignment,
} from '../../lib/classroom-today-assignment.js';
import { isPostedToGoogle, usesGoogleClassroom } from '../../lib/classroom-today-post.js';
import isImeComposing from '../../lib/ime-composing.js';
import { useHideStore, useKeptState } from '../../lib/kept-state.js';
import { joinMeta } from '../../lib/text-separator.js';
import useMediaQuery from '../../lib/use-media-query.js';
import ClassroomToast from '../classroom-toast/classroom-toast.jsx';
import { LoadingStatus, Skeleton } from '../loading/loading.jsx';
import BoardMenu, { BoardMenuItem } from './board-menu.jsx';
import ClassroomButton from './classroom-button.jsx';
import ClassroomConfirmDialog from './classroom-confirm-dialog.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import { HourglassIcon, WarningIcon } from './retention-icons.jsx';
import SharedAssignmentCatalog from './shared-assignment-catalog.jsx';
import { breadcrumbMessages, classCrumb } from './teacher-breadcrumbs.jsx';
import { yearSectionLine } from './teacher-class-card.jsx';
import { ClassSettingsForm } from './teacher-class-list.jsx';
import { classTabMessages } from './teacher-class-tabs.jsx';
import { closeRowMessages } from './teacher-close-row.jsx';
import TeacherPasscodeImport from './teacher-passcode-import.jsx';
import TeacherPresenceTab, { PRESENCE_REFRESH_MS } from './teacher-presence-tab.jsx';
import TeacherShareStep from './teacher-share-step.jsx';
import TeacherStandardAssignments, { standardMessages } from './teacher-standard-assignments.jsx';
import TodayPostStatus, {
    MakeTodayButton,
    NO_TODAY,
    makeTodayMessage,
    postsWithToday,
    showsPostButton,
    todayShape,
} from './teacher-today-post.jsx';
import { TeacherScreen, TeacherSubView } from './teacher-view-layout.jsx';
import useEscapeLayer from './use-escape-layer.js';
import useReturnFocus from './use-return-focus.js';
import useRevealOnExpand from './use-reveal-on-expand.js';

// The buttons that open the board's screens: they get the focus back on［キャンセル］(#5482).
const CREATE_MENU_TEST_ID = 'classroom-board-create-menu';
const rowMenuTestId = (classroomId) => `classroom-board-row-menu-${classroomId}`;

/**
 * The heading of 「これからの課題（N）」 in a topic section of the board (#3809): the
 * assignments whose lesson date is after today or undecided. Same words and order as the
 * student's list of the class's assignments; open on the teacher's board (preparing the unit
 * means touching them), and the teacher can close it.
 * @param {object} props - props
 * @param {number} props.count - number of the upcoming assignments
 * @param {boolean} props.isOpen - the rows are shown
 * @param {string} props.topicKey - the topic ('' = no topic)
 * @param {Function} props.onToggle - toggles (reads `data-topic-key`)
 * @returns {React.ReactElement} the heading
 */
const LaterHeading = ({ count, isOpen, topicKey, onToggle }) => {
    const intl = useIntl();
    const testKey = topicKey || 'none';
    return (
        <button
            aria-expanded={isOpen}
            className={styles.boardLaterToggle}
            data-testid={`classroom-board-later-toggle-${testKey}`}
            data-topic-key={topicKey}
            type="button"
            onClick={onToggle}
        >
            {isOpen ? '▼ ' : '▶ '}
            {intl.formatMessage(
                {
                    defaultMessage: 'Upcoming assignments ({count})',
                    description:
                        'Heading of the assignments whose lesson date is after today or undecided, on the board (#3809)',
                    id: 'gui.classroom.board.laterToggle',
                },
                { count },
            )}
        </button>
    );
};

LaterHeading.propTypes = {
    count: PropTypes.number.isRequired,
    isOpen: PropTypes.bool.isRequired,
    topicKey: PropTypes.string.isRequired,
    onToggle: PropTypes.func.isRequired,
};

/**
 * Heading of a topic section. Named topics have a ⋮ menu to rename (inline)
 * or remove the topic (Google Classroom keeps these on the topic heading).
 * @param {object} props - component props
 * @param {boolean} props.isLoading - disable while a request runs
 * @param {Function} props.onRemove - (topic) => void
 * @param {Function} props.onRename - (topic, newName) => void
 * @param {boolean} [props.standard] - every assignment of the topic comes from the standard assignments
 * @param {?string} props.topic - topic name; null for "no topic"
 * @returns {React.ReactElement} the heading
 */
const TopicHeading = ({ topic, isLoading, standard, onRename, onRemove }) => {
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(topic || '');
    // Escape drops the change; the field's blur that follows must not save it (#3484).
    const cancelledRef = useRef(false);

    const handleStartEdit = useCallback(() => {
        cancelledRef.current = false;
        setName(topic);
        setEditing(true);
    }, [topic]);
    const handleChange = useCallback((e) => setName(e.target.value), []);
    const handleCommit = useCallback(() => {
        if (cancelledRef.current) return;
        setEditing(false);
        const trimmed = name.trim();
        if (trimmed && trimmed !== topic) {
            onRename(topic, trimmed);
        }
    }, [name, topic, onRename]);
    const handleKeyDown = useCallback(
        (e) => {
            // The Enter that commits an IME conversion must not end the inline edit.
            // Escape drops the change (#3484, use-escape-layer.js).
            if (isImeComposing(e)) return;
            if (e.key === 'Enter') handleCommit();
        },
        [handleCommit],
    );
    const handleCancelEdit = useCallback(() => {
        cancelledRef.current = true;
        setEditing(false);
        setName(topic || '');
    }, [topic]);
    // The focus goes back to the heading's ⋮ that started the edit: the field took
    // its place, so the ⋮ drawn again is found in the heading.
    const headingRef = useRef(null);
    const findMenuButton = useCallback(
        () => (headingRef.current ? headingRef.current.querySelector('[aria-haspopup]') : null),
        [],
    );
    useEscapeLayer(editing, handleCancelEdit, { opener: findMenuButton });
    const handleRemove = useCallback(() => onRemove(topic), [onRemove, topic]);
    const key = topic || 'none';

    if (editing) {
        // R1: the field keeps a visible label while the name is being edited.
        return (
            <div className={styles.boardSectionHeading} ref={headingRef}>
                <label className={styles.boardRowMetaLabel} htmlFor={`classroom-topic-rename-input-${topic}`}>
                    <FormattedMessage
                        defaultMessage="Topic"
                        description="Label of the topic selector on an assignment row"
                        id="gui.classroom.board.topicLabel"
                    />
                </label>
                <input
                    autoFocus
                    className={styles.topicRenameInput}
                    data-testid={`classroom-topic-rename-input-${topic}`}
                    id={`classroom-topic-rename-input-${topic}`}
                    maxLength={50}
                    type="text"
                    value={name}
                    onBlur={handleCommit}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                />
            </div>
        );
    }
    return (
        <div className={styles.boardSectionHeading} ref={headingRef}>
            <h3 className={styles.boardSectionTitle} data-testid={`classroom-board-section-title-${key}`}>
                {topic || (
                    <FormattedMessage
                        defaultMessage="No topic"
                        description="Heading of the section of assignments without a topic"
                        id="gui.classroom.board.noTopicSection"
                    />
                )}
                {standard ? (
                    <span
                        className={styles.boardSectionStandardMark}
                        data-testid={`classroom-board-section-standard-${key}`}
                    >
                        <FormattedMessage
                            defaultMessage="📘 From the standard assignments"
                            description="Mark on a topic heading whose assignments were all created from the standard assignments (#3036)"
                            id="gui.classroom.board.standardTopicMark"
                        />
                    </span>
                ) : null}
            </h3>
            {topic ? (
                <BoardMenu
                    alignRight
                    ariaLabel={topic}
                    buttonClassName={styles.boardKebab}
                    disabled={isLoading}
                    label="⋮"
                    testId={`classroom-topic-menu-${topic}`}
                >
                    {(close) => (
                        <React.Fragment>
                            <BoardMenuItem
                                close={close}
                                testId={`classroom-topic-rename-${topic}`}
                                onSelect={handleStartEdit}
                            >
                                <FormattedMessage
                                    defaultMessage="Rename"
                                    description="Topic heading menu: rename the topic"
                                    id="gui.classroom.board.topicRename"
                                />
                            </BoardMenuItem>
                            <BoardMenuItem
                                close={close}
                                testId={`classroom-topic-remove-${topic}`}
                                onSelect={handleRemove}
                            >
                                <FormattedMessage
                                    defaultMessage="Delete"
                                    description="Topic heading menu: delete the topic (assignments stay, without a topic)"
                                    id="gui.classroom.board.topicRemove"
                                />
                            </BoardMenuItem>
                        </React.Fragment>
                    )}
                </BoardMenu>
            ) : null}
        </div>
    );
};

TopicHeading.propTypes = {
    isLoading: PropTypes.bool,
    standard: PropTypes.bool,
    onRemove: PropTypes.func.isRequired,
    onRename: PropTypes.func.isRequired,
    topic: PropTypes.string,
};

/**
 * "Add topic" dialog of the［＋ 作成 ▾］menu: one name, Cancel and Add.
 * @param {object} props - component props
 * @param {boolean} props.isLoading - disable while a request runs
 * @param {Function} props.onAdd - (name) => void
 * @param {Function} props.onCancel - closes the dialog
 * @returns {React.ReactElement} the dialog
 */
const TopicAddDialog = ({ isLoading, onAdd, onCancel }) => {
    const intl = useIntl();
    const [name, setName] = useState('');
    const handleChange = useCallback((e) => setName(e.target.value), []);
    // Escape is［キャンセル］(#3484); both give the focus back to［＋ 作成 ▾］(#5482).
    const handleCancel = useEscapeLayer(true, onCancel);
    const handleSubmit = useCallback(
        (e) => {
            e.preventDefault();
            const trimmed = name.trim();
            if (trimmed) onAdd(trimmed);
        },
        [name, onAdd],
    );
    const title = intl.formatMessage({
        defaultMessage: 'Add topic',
        description: 'Title of the add-topic dialog',
        id: 'gui.classroom.board.topicDialogTitle',
    });
    return (
        <div className={styles.boardDialogOverlay}>
            <form
                aria-label={title}
                aria-modal="true"
                className={styles.boardDialog}
                data-testid="classroom-topic-add-dialog"
                role="dialog"
                onSubmit={handleSubmit}
            >
                <h3 className={styles.boardDialogTitle}>{title}</h3>
                <label className={styles.label} htmlFor="classroom-topic-add-input">
                    <FormattedMessage
                        defaultMessage="Topic"
                        description="Label of the topic selector on an assignment row"
                        id="gui.classroom.board.topicLabel"
                    />
                </label>
                <input
                    autoFocus
                    className={styles.input}
                    data-testid="classroom-topic-add-input"
                    disabled={isLoading}
                    id="classroom-topic-add-input"
                    maxLength={50}
                    placeholder={intl.formatMessage({
                        defaultMessage: 'e.g. Unit 1: Animation',
                        description: 'Placeholder (an example) of the topic name in the add-topic dialog',
                        id: 'gui.classroom.board.topicNamePlaceholder',
                    })}
                    type="text"
                    value={name}
                    onChange={handleChange}
                />
                <div className={styles.boardDialogFooter}>
                    <ClassroomButton dataTestId="classroom-topic-add-cancel" onClick={handleCancel}>
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel button of the assignment create screen"
                            id="gui.classroom.board.createCancel"
                        />
                    </ClassroomButton>
                    <ClassroomButton
                        dataTestId="classroom-topic-add"
                        disabled={isLoading || name.trim().length === 0}
                        type="submit"
                        variant="primary"
                    >
                        <FormattedMessage
                            defaultMessage="Add"
                            description="Button to add a topic to the class"
                            id="gui.classroom.board.addTopic"
                        />
                    </ClassroomButton>
                </div>
            </form>
        </div>
    );
};

TopicAddDialog.propTypes = {
    isLoading: PropTypes.bool,
    onAdd: PropTypes.func.isRequired,
    onCancel: PropTypes.func.isRequired,
};

/**
 * The loaded summary of a row with the seats of the assignment as the list has them now (#3584):
 * the class size can change after the counts were read, and the list is read again then.
 * Today's assignment counts who entered today, like the full screen (#5489): in a following week it starts from 0.
 * The other rows are the record of the whole unit.
 * @param {object} classroom - the assignment (from the list)
 * @param {?object} data - the loaded summary
 * @param {boolean} isCurrent - it is today's assignment
 * @returns {?object} the summary to show
 */
const countsToShow = (classroom, data, isCurrent) =>
    data && {
        ...data,
        capacity: typeof classroom.studentCount === 'number' ? classroom.studentCount : data.capacity,
        joined: isCurrent ? data.joinedToday : data.joined,
    };

const formatShortDate = (intl, iso) => intl.formatDate(new Date(iso), { month: 'numeric', day: 'numeric' });
// 開いた中の保存期限の 1 行は、課題詳細と同じ文なので、課題詳細と同じ年つきの書式（画面の言葉に従う）で書く
// （#4138）。期限まで 8 日より先の灰色の 1 行も、年をまたぐ期限の年が読めるように同じ書式にする（#4193）。
// アーカイブ済みの行の保存期限も同じ書式にする（ブラウザの言葉の toLocaleDateString に従わない）。
// ［ストリーム］の保存期限カードの「次の保存期限」も同じ書式にする（#4362）。
// 閉じた行の札は幅が狭いので formatShortDate の月/日のまま。
const formatRetentionDate = (intl, iso) => intl.formatDate(new Date(iso));
// A lesson date key (`YYYY-MM-DD`, the user's time zone) as「11/5」. Read as local midnight, so
// the day does not move in Japan time (#1960).
const formatDateKey = (intl, key) => formatShortDate(intl, `${key}T00:00:00`);

// 数の札の言葉と色。行・右の中身で同じものを使う。
const tagMessages = defineMessages({
    now: {
        defaultMessage: 'Now {count}',
        description: 'Count tag on an assignment row: students who have the assignment open now (within an hour)',
        id: 'gui.classroom.board.tagNow',
    },
    joined: {
        defaultMessage: 'Joined {joined}/{capacity}',
        description: 'Count tag on an assignment row: students who joined, of the seats',
        id: 'gui.classroom.board.tagJoined',
    },
    cleared: {
        defaultMessage: 'Cleared {cleared}',
        description: 'Count tag on a lesson assignment row: students who cleared it',
        id: 'gui.classroom.board.tagCleared',
    },
    submitted: {
        defaultMessage: 'Submitted {submitted}',
        description: 'Count tag on an assignment row: students who submitted',
        id: 'gui.classroom.board.tagSubmitted',
    },
    unreturned: {
        defaultMessage: 'Not returned {count}',
        description: 'Count tag on an assignment row: submissions not returned yet',
        id: 'gui.classroom.board.tagUnreturned',
    },
});

/**
 * How many submissions are not returned: from the list, or, when the list does not know (an assignment made before
 * the server counted it), as just counted from the submissions (D8).
 * @param {object} classroom - the assignment
 * @param {?object} data - the counts (`countsToShow`)
 * @returns {?number} the count; null when it is not known, and for a lesson (nothing is returned there)
 */
const unreturnedOf = (classroom, data) => {
    if (Number.isInteger(classroom.unreturnedCount)) return classroom.unreturnedCount;
    return !classroom.hasLesson && data && Number.isInteger(data.unreturned) ? data.unreturned : null;
};

/**
 * The count tags of an assignment (#1960), in their order: who has it open now (［いまの様子］・#2989), joined /
 * submitted / cleared once its summary was loaded, and the not-returned count (`unreturnedOf`). A number that is not known has no tag.
 * @param {object} classroom - the assignment
 * @param {?object} data - the counts (`countsToShow`)
 * @param {number} [nowCount] - students who have it open now
 * @returns {Array<{kind: string, className: string, message: object, values: object}>} the tags
 */
const countTagsOf = (classroom, data, nowCount) => {
    const tags = [];
    const add = (kind, className, values) => tags.push({ kind, className, message: tagMessages[kind], values });
    if (nowCount > 0) add('now', styles.boardRowTagNow, { count: nowCount });
    if (data) {
        add('joined', styles.boardRowTagJoined, { joined: data.joined, capacity: data.capacity });
        if (!classroom.hasLesson) add('submitted', styles.boardRowTagDone, { submitted: data.submitted });
        else if (typeof data.lessonCleared === 'number') {
            add('cleared', styles.boardRowTagDone, { cleared: data.lessonCleared });
        }
    }
    const unreturned = unreturnedOf(classroom, data);
    if (unreturned > 0) add('unreturned', styles.boardRowTagUnreturned, { count: unreturned });
    return tags;
};

/**
 * The count tags of a row. Beside the chosen assignment there is room for one (EPIC #5786 B3): who has it open
 * now, or else not returned. Who has it open now is never cut (#6157); when not returned does not fit, CSS shows「…」
 * in its place, and `title` says it.
 * @param {object} props - component props
 * @param {object} props.classroom - the assignment
 * @param {?object} props.data - the counts (`countsToShow`)
 * @param {number} [props.nowCount] - students who have it open now
 * @param {boolean} [props.single] - only one tag
 * @returns {?React.ReactElement} the tags, or null when there is nothing to show
 */
const RowCountTags = ({ classroom, data, nowCount, single = false }) => {
    const intl = useIntl();
    const id = classroom.classroomId;
    const all = countTagsOf(classroom, data, nowCount);
    const tags = single ? all.filter(({ kind }) => kind === 'now' || kind === 'unreturned').slice(0, 1) : all;
    if (tags.length === 0) return null;
    return (
        <span
            className={
                single
                    ? classNames(styles.boardRowTag, tags[0].kind === 'now' && styles.boardRowTagNowWhole)
                    : styles.boardRowTags
            }
            data-testid={`classroom-board-row-tags-${id}`}
            title={single ? intl.formatMessage(tags[0].message, tags[0].values) : null}
        >
            {tags.map(({ className, kind, message, values }) => (
                <span key={kind} className={className} data-testid={`classroom-board-row-tag-${kind}-${id}`}>
                    <FormattedMessage {...message} values={values} />
                </span>
            ))}
        </span>
    );
};

const countsShape = PropTypes.shape({
    capacity: PropTypes.number,
    descriptionLine: PropTypes.string,
    joined: PropTypes.number,
    lessonCleared: PropTypes.number,
    submitted: PropTypes.number,
    unreturned: PropTypes.number,
});

RowCountTags.propTypes = {
    classroom: PropTypes.object.isRequired,
    data: countsShape,
    nowCount: PropTypes.number,
    single: PropTypes.bool,
};

// 📌（今日の課題・#2989）の言葉。行のボタン・凡例・トーストで使う。
const pinMessages = defineMessages({
    pin: {
        defaultMessage: "Make it today's assignment",
        description: "Accessible name of the 📌 button on an assignment row that makes it today's assignment",
        id: 'gui.classroom.board.pin',
    },
    unpin: {
        defaultMessage: "Stop making it today's assignment",
        description: "Accessible name of the 📌 button on today's assignment row (pressing it again unsets it)",
        id: 'gui.classroom.board.unpin',
    },
    expired: {
        defaultMessage: "An assignment past its retention date cannot be today's assignment",
        description:
            'Tooltip of the disabled 📌 button on a row whose retention date has passed (students no longer see it)',
        id: 'gui.classroom.board.pinExpired',
    },
    legendPin: {
        defaultMessage: "📌 = today's assignment (press to set, press again to unset)",
        description: 'Legend under the assignment list of the classwork tab: what the 📌 button means',
        id: 'gui.classroom.board.legendPin',
    },
    legendNow: {
        defaultMessage: 'Now N = students who have the assignment open (within an hour)',
        description: 'Legend under the assignment list of the classwork tab: what the "Now N" tag means',
        id: 'gui.classroom.board.legendNow',
    },
    pinned: {
        defaultMessage: 'Today\'s assignment is now "{name}"',
        description: "Toast after the teacher made an assignment today's assignment with the 📌 button",
        id: 'gui.classroom.board.pinnedToast',
    },
    unpinned: {
        defaultMessage: "Today's assignment is no longer set",
        description: "Toast after the teacher unset today's assignment with the 📌 button",
        id: 'gui.classroom.board.unpinnedToast',
    },
});

// 今日の課題の言葉。ストリームのカードと［授業］の行で同じ言葉にする（EPIC #5480 の A13）。
const todayMessages = defineMessages({
    title: {
        defaultMessage: "Today's assignment",
        description:
            "Title of the stream card with today's assignment, and the mark on its row of the classwork list",
        id: 'gui.classroom.board.todayTitle',
    },
    chooseOther: {
        defaultMessage: 'Choose another assignment',
        description: "Link on the stream card that suggests today's assignment: goes to the list of assignments",
        id: 'gui.classroom.board.chooseOther',
    },
});

const rowLoadingMessage = defineMessages({
    loading: {
        defaultMessage: 'Loading…',
        description: 'Shown while the counts of an opened assignment row load',
        id: 'gui.classroom.board.rowLoading',
    },
}).loading;

// 「共有おすすめ」（#1106）: 行の印と、右の枠の題の横で同じ言葉を使う。
const shareSuggestedMessage = defineMessages({
    mark: {
        defaultMessage: 'Sharing recommended',
        description: 'Mark on an assignment the operators recommended sharing (#1106)',
        id: 'gui.classroom.board.shareSuggested',
    },
}).mark;

const undecidedMessage = defineMessages({
    undecided: {
        defaultMessage: 'Undecided',
        description: 'Lesson date of an assignment row whose lesson date is not decided yet (#3470)',
        id: 'gui.classroom.board.lessonDateUndecided',
    },
}).undecided;

// 行の、期限が近い課題の札。
const nearExpiryMessage = defineMessages({
    near: {
        defaultMessage: 'Kept until {date}',
        description: 'Retention deadline shown on an archived assignment row',
        id: 'gui.classroom.board.archivedExpires',
    },
}).near;

// 標準課題から作った課題の「📘 第 N 時」。
const standardMarkMessage = defineMessages({
    mark: {
        defaultMessage: '📘 Session {number}',
        description:
            'Per-row label on an assignment created from a standard assignment: which session of the unit (#3036, #3424)',
        id: 'gui.classroom.board.standardMark',
    },
}).mark;

const FullscreenLabel = () => (
    <>
        <span aria-hidden="true">{'⛶ '}</span>
        <FormattedMessage
            defaultMessage="Show on the full screen"
            description="Stream card button: shows the join code on the full screen for the class"
            id="gui.classroom.board.currentFullscreen"
        />
    </>
);

/**
 * The counts of the assignment on the right: all the tags that the rows have no room for.
 * @param {object} props - component props
 * @param {object} props.classroom - the assignment
 * @param {?object} props.counts - the counts (`countsToShow`)
 * @param {boolean} props.failed - the last read failed
 * @param {number} [props.nowCount] - students who have it open now
 * @returns {React.ReactElement} the tags
 */
const PaneCounts = ({ classroom, counts, failed, nowCount }) => {
    if (!counts && !failed) return <FormattedMessage {...rowLoadingMessage} />;
    const tags = countTagsOf(classroom, counts, nowCount);
    // 分からない数は、「無い」と読まれないように「-」と書く（B7・D8）。レッスンには返却が無く、クリアの数がある。
    const addUnknown = (kind, values) =>
        tags.push({ kind, className: styles.boardRowTagUnknown, message: tagMessages[kind], values });
    if (!classroom.hasLesson && unreturnedOf(classroom, counts) === null) addUnknown('unreturned', { count: '-' });
    if (classroom.hasLesson && counts && typeof counts.lessonCleared !== 'number') {
        addUnknown('cleared', { cleared: '-' });
    }
    return (
        <span className={styles.boardPaneTags}>
            {counts ? null : '-'}
            {tags.map(({ className, kind, message, values }) => (
                <span
                    key={kind}
                    className={className}
                    data-testid={`classroom-board-pane-tag-${kind}-${classroom.classroomId}`}
                >
                    <FormattedMessage {...message} values={values} />
                </span>
            ))}
        </span>
    );
};

PaneCounts.propTypes = {
    classroom: PropTypes.object.isRequired,
    counts: countsShape,
    failed: PropTypes.bool,
    nowCount: PropTypes.number,
};

/**
 * What an assignment shows once it is chosen: on the right of the list (`inPane`), or inside the opened row on a
 * narrow window.
 * @param {object} props - component props
 * @param {object} props.classroom - the assignment
 * @param {?{current: number, total: number}} [props.downloadProgress] - a download runs
 * @param {?string} [props.downloadingId] - the assignment being downloaded
 * @param {boolean} [props.inPane] - on the right of the list: each value has its label in front
 * @param {boolean} [props.isCurrent] - it is today's assignment
 * @param {boolean} [props.isLoading] - a request runs: the download waits
 * @param {number} [props.nowCount] - students who have it open now
 * @param {Function} props.onDownloadAssignment - (classroom) => void
 * @param {Function} props.onSelectClassroom - (classroomId, options) => void, opens the assignment
 * @param {?Function} [props.onShowGrading] - (classroomId) => void; null hides［採点］
 * @param {Function} props.onShowFullscreen - (classroom) => void
 * @param {?object} [props.summary] - its summary (`{data}` / `{failed}` / `{loading}`)
 * @returns {React.ReactElement} the contents
 */
const AssignmentDetail = ({
    classroom,
    downloadProgress,
    downloadingId,
    inPane = false,
    isCurrent,
    isLoading,
    nowCount,
    onDownloadAssignment,
    onSelectClassroom,
    onShowFullscreen,
    onShowGrading,
    summary,
}) => {
    const intl = useIntl();
    const id = classroom.classroomId;
    const handleOpen = useCallback(() => onSelectClassroom(id), [onSelectClassroom, id]);
    const handleEditDescription = useCallback(
        () => onSelectClassroom(id, { tab: 'description' }),
        [onSelectClassroom, id],
    );
    const handleFullscreen = useCallback(() => onShowFullscreen(classroom), [onShowFullscreen, classroom]);
    const handleGrading = useCallback(() => onShowGrading(id), [onShowGrading, id]);
    const handleDownload = useCallback(() => onDownloadAssignment(classroom), [onDownloadAssignment, classroom]);
    const urgent = retentionLevel(classroom.expiresAt) === 'warning';
    const expired = isAssignmentExpired(classroom, Date.now());
    const isDownloading = downloadingId === id && !!downloadProgress;
    const loaded = summary && summary.data;
    const failed = !!(summary && summary.failed);
    const counts = countsToShow(classroom, loaded, isCurrent);
    const description = loaded && loaded.descriptionLine;
    const warning = urgent ? (
        // 期限の切れた課題は、もう対処できないので赤にしない（R4・#4043）。閉じた行の札と同じ
        // 灰色と砂時計にし、過ぎた日付を「削除されます」の未来の形で書かない。DynamoDB の TTL で
        // 行が消えるまでは提出の一覧を読めるので、［全作品ダウンロード］は残す。
        <div
            className={expired ? styles.boardRowRetentionExpired : styles.boardRowRetentionWarning}
            data-expiry={expired ? 'expired' : 'near'}
            data-testid={`classroom-board-expiry-${id}`}
        >
            <span className={styles.retentionLead}>
                {expired ? (
                    <span className={styles.retentionLeadHourglass}>
                        <HourglassIcon />
                    </span>
                ) : (
                    <span className={styles.retentionLeadMark}>{'⚠'}</span>
                )}
                <span className={styles.retentionLeadText}>
                    {expired ? (
                        <FormattedMessage
                            defaultMessage={
                                'Past retention date ({date}). It will be deleted automatically soon. ' +
                                'Download them to keep a copy.'
                            }
                            description="Line inside an opened assignment row whose retention date has passed (#4043)"
                            id="gui.classroom.board.retentionExpiredBanner"
                            values={{ date: formatRetentionDate(intl, classroom.expiresAt) }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage={
                                'This assignment and its submissions will be deleted ' +
                                'automatically on {date}. Download them to keep a copy.'
                            }
                            description="Inline retention warning on an assignment row"
                            id="gui.classroom.teacherDetail.retentionBanner"
                            values={{ date: formatRetentionDate(intl, classroom.expiresAt) }}
                        />
                    )}
                </span>
            </span>
            <button
                className={styles.boardRowRetentionDownload}
                data-testid={`classroom-board-download-${id}`}
                disabled={isLoading || !!downloadProgress}
                type="button"
                onClick={handleDownload}
            >
                {isDownloading ? (
                    `${downloadProgress.current}/${downloadProgress.total}`
                ) : (
                    <FormattedMessage
                        defaultMessage="Download All"
                        description="Download all submissions button"
                        id="gui.classroom.teacherDetail.downloadAll"
                    />
                )}
            </button>
        </div>
    ) : null;
    const facts = (
        <>
            <div className={inPane ? styles.boardPaneFact : styles.boardRowDetailCode}>
                <span className={styles.boardRowMeta} data-testid={`classroom-board-row-code-${id}`}>
                    <span className={styles.boardRowMetaLabel}>
                        <FormattedMessage
                            defaultMessage="Join code"
                            description="Label of the join code inside an opened assignment row"
                            id="gui.classroom.board.joinCodeLabel"
                        />
                    </span>
                    <span className={inPane ? styles.boardPaneCode : styles.boardRowCode}>{classroom.joinCode}</span>
                </span>
                <ClassroomButton dataTestId={`classroom-board-row-fullscreen-${id}`} onClick={handleFullscreen}>
                    <FullscreenLabel />
                </ClassroomButton>
            </div>
            {inPane ? (
                <div className={styles.boardPaneFact}>
                    <span className={styles.boardRowMetaLabel}>
                        <FormattedMessage
                            defaultMessage="Counts"
                            description="Label of the counts of the assignment shown on the right of the classwork list"
                            id="gui.classroom.board.countsLabel"
                        />
                    </span>
                    <span data-testid={`classroom-board-row-counts-${id}`}>
                        <PaneCounts classroom={classroom} counts={counts} failed={failed} nowCount={nowCount} />
                    </span>
                </div>
            ) : (
                <>
                    {!urgent && classroom.expiresAt ? (
                        <span
                            className={styles.boardRowRetentionGrey}
                            data-testid={`classroom-board-retention-${id}`}
                        >
                            <FormattedMessage
                                defaultMessage="Kept until {date}"
                                description="Retention deadline shown on an archived assignment row"
                                id="gui.classroom.board.archivedExpires"
                                values={{ date: formatRetentionDate(intl, classroom.expiresAt) }}
                            />
                        </span>
                    ) : null}
                    <span className={styles.boardRowMeta} data-testid={`classroom-board-row-counts-${id}`}>
                        {loaded ? (
                            <FormattedMessage
                                defaultMessage="Submitted {submitted} · Joined {joined} of {capacity}"
                                description="Counts inside an opened assignment row"
                                id="gui.classroom.board.rowCounts"
                                values={{
                                    submitted: counts.submitted,
                                    joined: counts.joined,
                                    capacity: counts.capacity,
                                }}
                            />
                        ) : failed ? (
                            '-'
                        ) : (
                            <FormattedMessage {...rowLoadingMessage} />
                        )}
                    </span>
                    {loaded && classroom.hasLesson ? (
                        <span
                            className={styles.boardRowMeta}
                            data-testid={`classroom-board-row-lesson-cleared-${id}`}
                        >
                            <FormattedMessage
                                defaultMessage="Cleared {cleared}"
                                description="Opened row of a lesson assignment: how many students cleared it (EPIC #1592)"
                                id="gui.classroom.board.rowLessonCleared"
                                values={{
                                    cleared: typeof loaded.lessonCleared === 'number' ? loaded.lessonCleared : '-',
                                }}
                            />
                        </span>
                    ) : null}
                </>
            )}
        </>
    );
    return (
        <div
            className={inPane ? styles.boardPaneDetail : styles.boardRowDetail}
            data-testid={`classroom-board-row-detail-${id}`}
        >
            <div className={inPane ? styles.boardPaneScroll : styles.boardRowDetailBody}>
                <div className={inPane ? styles.boardPaneFacts : styles.boardRowDetailMeta}>{facts}</div>
                {inPane && failed ? (
                    <p className={styles.boardPaneFailed} data-testid="classroom-board-pane-failed" role="status">
                        <FormattedMessage
                            defaultMessage="The counts could not be read. Press the row in the list again to read them again."
                            description="Under the counts of the assignment shown on the right of the classwork list: the last read failed"
                            id="gui.classroom.board.countsFailed"
                        />
                    </p>
                ) : null}
                {!inPane && failed ? (
                    <p
                        className={styles.boardPaneFailed}
                        data-testid={`classroom-board-row-failed-${id}`}
                        role="status"
                    >
                        <FormattedMessage
                            defaultMessage="The counts could not be read. Close the row and open it again to read them again."
                            description="Under the counts of an opened assignment row (narrow window): the last read failed"
                            id="gui.classroom.board.countsFailedInRow"
                        />
                    </p>
                ) : null}
                {description ? (
                    <div className={inPane ? styles.boardPaneFact : null}>
                        {inPane ? (
                            <span className={styles.boardRowMetaLabel}>
                                <FormattedMessage
                                    defaultMessage="Description"
                                    description="Label of the first line of the description of the assignment shown on the right of the classwork list"
                                    id="gui.classroom.board.descriptionLabel"
                                />
                            </span>
                        ) : null}
                        <p
                            className={inPane ? styles.boardPaneDescription : styles.boardRowDescription}
                            data-testid={`classroom-board-row-description-${id}`}
                        >
                            {description}
                        </p>
                    </div>
                ) : null}
                {inPane && !urgent && classroom.expiresAt ? (
                    <div className={styles.boardPaneFact} data-testid={`classroom-board-retention-${id}`}>
                        <span className={styles.boardRowMetaLabel}>
                            <FormattedMessage
                                defaultMessage="Kept until"
                                description="Label of the retention deadline of the assignment shown on the right of the classwork list"
                                id="gui.classroom.board.retentionLabel"
                            />
                        </span>
                        <span>{formatRetentionDate(intl, classroom.expiresAt)}</span>
                    </div>
                ) : null}
                {warning}
            </div>
            <div className={inPane ? styles.boardPaneFooter : styles.boardRowDetailFooter}>
                <ClassroomButton
                    dataTestId={`classroom-board-edit-description-${id}`}
                    onClick={handleEditDescription}
                >
                    <FormattedMessage
                        defaultMessage="Edit the description"
                        description="Button of the chosen assignment on the classwork tab: opens its description to edit"
                        id="gui.classroom.board.editDescription"
                    />
                </ClassroomButton>
                <ClassroomButton dataTestId={`classroom-board-open-${id}`} variant="primary" onClick={handleOpen}>
                    <FormattedMessage
                        defaultMessage="Open assignment"
                        description="Button inside an opened assignment row that goes to the assignment detail"
                        id="gui.classroom.board.openAssignment"
                    />
                </ClassroomButton>
                {onShowGrading ? (
                    <ClassroomButton dataTestId={`classroom-board-open-grading-${id}`} onClick={handleGrading}>
                        <FormattedMessage {...classTabMessages.grading} />
                    </ClassroomButton>
                ) : null}
            </div>
        </div>
    );
};

AssignmentDetail.propTypes = {
    classroom: PropTypes.object.isRequired,
    downloadingId: PropTypes.string,
    downloadProgress: PropTypes.shape({ current: PropTypes.number, total: PropTypes.number }),
    inPane: PropTypes.bool,
    isCurrent: PropTypes.bool,
    isLoading: PropTypes.bool,
    nowCount: PropTypes.number,
    onDownloadAssignment: PropTypes.func.isRequired,
    onSelectClassroom: PropTypes.func.isRequired,
    onShowFullscreen: PropTypes.func.isRequired,
    onShowGrading: PropTypes.func,
    summary: PropTypes.shape({ data: countsShape, failed: PropTypes.bool }),
};

const AssignmentRow = ({
    children,
    classroom,
    topics,
    isCurrent,
    isLoading,
    isOpen,
    isSelected = false,
    isToday,
    nowCount,
    paneId,
    summary,
    onToggle,
    onTogglePin,
    onUpdateAssignmentMeta,
    onShare,
    standardNumber,
}) => {
    const intl = useIntl();
    // 行を人が開いたら、行の見出しを枠の上へ寄せる（#3014）。
    const reveal = useRevealOnExpand();
    const handleToggle = useCallback(
        (e) => {
            if (!isOpen && !paneId) {
                const row = e.currentTarget.closest('li');
                reveal(e.currentTarget, row);
            }
            onToggle(classroom);
        },
        [onToggle, classroom, isOpen, paneId, reveal],
    );
    const handleShare = useCallback(() => onShare(classroom), [onShare, classroom]);
    const handlePin = useCallback(() => onTogglePin(classroom), [onTogglePin, classroom]);
    const handleTopicChange = useCallback(
        (e) => {
            onUpdateAssignmentMeta(classroom.classroomId, { topic: e.target.value || null });
        },
        [onUpdateAssignmentMeta, classroom.classroomId],
    );
    const handleDateChange = useCallback(
        (e) => {
            if (e.target.value) {
                // 未定の授業日を決めたら未定を外す（#3470。サーバーも sortDate で外すが、一覧の値もそろえる）。
                // ふつうの課題には送らない（送る中身を変えない）。
                onUpdateAssignmentMeta(classroom.classroomId, {
                    sortDate: new Date(`${e.target.value}T00:00:00`).toISOString(),
                    ...(isLessonDateUndecided(classroom) ? { lessonDateUndecided: false } : {}),
                });
            }
        },
        [onUpdateAssignmentMeta, classroom],
    );

    // 標準課題から作った課題は、授業日を未定に戻せる（#3470）。並べる鍵（sortDate）はそのまま。
    const handleMakeUndecided = useCallback(
        () => onUpdateAssignmentMeta(classroom.classroomId, { lessonDateUndecided: true }),
        [onUpdateAssignmentMeta, classroom.classroomId],
    );

    const id = classroom.classroomId;
    const undecided = isLessonDateUndecided(classroom);
    // The lesson date in the user's time zone: a lesson stored as local midnight would be the
    // day before in UTC, so the first 10 characters of the ISO time are not used (#1960).
    const dateValue = lessonDateKey(classroom) || '';
    // Red only when the teacher must act now (R4・B4): 7 days or less left.
    // Further deadlines are a grey line inside the opened row.
    const urgent = retentionLevel(classroom.expiresAt) === 'warning';
    // 保存期限の切れた課題は生徒の一覧に出ないので、📌 で今日の課題にできない（#3875）。
    const expired = isAssignmentExpired(classroom, Date.now());
    const pinLabel = intl.formatMessage(
        expired ? pinMessages.expired : isToday ? pinMessages.unpin : pinMessages.pin,
    );
    const counts = countsToShow(classroom, summary && summary.data, isCurrent);
    // 標準課題から作った課題の印 (#3036): 単元の第何時か（R5: 文字のラベル）。
    // 単元の時間が 2 種類以上あるときだけ（#3424・standardMarkNumbers）。
    // 左の列では、どの行でも同じ位置で読めるように、名前の前に置く（#6046）。
    const standardMark = standardNumber ? (
        <span
            key="standard"
            className={styles.boardRowStandardMark}
            data-testid={`classroom-board-standard-mark-${id}`}
        >
            <FormattedMessage {...standardMarkMessage} values={{ number: standardNumber }} />
        </span>
    ) : null;
    // 左の列の札は 1 つ（B3）: 保存期限があればそれだけ。
    const showTags = !(paneId && urgent);
    // 左の列の札が「いま N 人」の行。この札は縮めないので（#6157）、代わりにほかのものが場所をゆずる。
    const showsNow = !!paneId && showTags && nowCount > 0;
    // 「第 N 時」「レッスン」も並ぶと、「共有おすすめ」は「共…」まで縮めても入らないので、行には出さない。
    // 今日の課題の行は 2 段になってよいので残す。
    const hidesShareMark = showsNow && !!standardNumber && !!classroom.hasLesson && !isCurrent;
    const marks = [
        // 今日の課題の印 (#4364・EPIC #5480): 生徒の一覧の帯に出る課題（R5: 文字のラベル）。
        // 📌 で決めたときも決めていないときも、同じ言葉で分かる。
        isCurrent ? (
            <span
                key="current"
                className={styles.boardRowCurrentMark}
                data-testid={`classroom-board-current-mark-${id}`}
            >
                <FormattedMessage {...todayMessages.title} />
            </span>
        ) : null,
        // レッスンの課題の印 (#1603): 文字のラベル（R5）。
        classroom.hasLesson ? (
            <span
                key="lesson"
                className={styles.boardRowLessonMark}
                data-testid={`classroom-board-lesson-mark-${id}`}
            >
                <FormattedMessage
                    defaultMessage="Lesson"
                    description="Per-row label on an assignment that uses a lesson (EPIC #1592)"
                    id="gui.classroom.board.lessonMark"
                />
            </span>
        ) : null,
        paneId ? null : standardMark,
        // 共有推奨マーク (#1106): 運営が共有をおすすめした課題。
        // 左の列では、入りきらなければ「…」まで縮む（#6058）。全文は title と右の枠で読める。
        classroom.recommendedForSharing && !hidesShareMark ? (
            <span
                key="share"
                className={styles.boardRowShareSuggested}
                data-testid={`classroom-board-share-suggested-${id}`}
                title={paneId ? intl.formatMessage(shareSuggestedMessage) : null}
            >
                <FormattedMessage {...shareSuggestedMessage} />
            </span>
        ) : null,
    ].filter(Boolean);
    // 左の列では、期限が近い札は「⚠ …」まで縮む（#6046）。「保存期限切れ」は縮めない。
    const shrinks = !!paneId && urgent && !expired;
    // 期限が近い札と「共有おすすめ」が並ぶ行（#6058）と、「いま N 人」の行（#6157）では、未定の授業日も縮む
    // （英語の「Undecided」が長いため）。日付は縮めない。
    const shrinkableUndecided = !dateValue && undecided;
    const undecidedShrinksNear = shrinkableUndecided && shrinks && !!classroom.recommendedForSharing;
    const undecidedShrinksNow = shrinkableUndecided && showsNow;
    const nearText = urgent
        ? intl.formatMessage(nearExpiryMessage, { date: formatShortDate(intl, classroom.expiresAt) })
        : null;
    // R5: the mark carries a visible label, not only a tooltip.
    // 近い札は淡い赤の地と ⚠（いま対処が要る・R4）、切れた札は灰色の地と砂時計
    // （もう対処できない）。言葉を読まなくても色と印で見分ける（#3903・案 A）。
    const expiryMark = urgent ? (
        <span
            className={expired ? styles.boardRowExpiryMarkExpired : styles.boardRowExpiryMark}
            data-expiry={expired ? 'expired' : 'near'}
            data-testid={`classroom-board-expiry-mark-${id}`}
        >
            {expired ? <HourglassIcon /> : <WarningIcon />}
            {/* 期限が切れた課題は、日付ではなく切れたことを出す（#3896）。
                📌 が押せない理由が、行を見ただけで分かるようにする。 */}
            {expired ? (
                <FormattedMessage
                    defaultMessage="Past retention date"
                    description="Row mark on an assignment whose retention date has passed (#3896)"
                    id="gui.classroom.board.retentionExpired"
                />
            ) : (
                nearText
            )}
        </span>
    ) : null;

    return (
        <li
            className={classNames(
                isOpen ? styles.boardRowItemOpen : styles.boardRowItem,
                paneId && styles.boardRowInList,
                paneId && isSelected && styles.boardRowSelected,
                expired && styles.boardRowExpired,
            )}
            data-expired={expired ? 'true' : null}
            data-testid={`classroom-board-row-${id}`}
        >
            <div className={styles.boardRowControls}>
                {/* 今日の課題（#2989）: 押すと決める、もう一度押すと外す。凡例は一覧の下（R5）。 */}
                {onTogglePin ? (
                    <button
                        aria-label={pinLabel}
                        aria-pressed={!!isToday}
                        className={classNames(
                            isToday ? styles.boardRowPinOn : styles.boardRowPin,
                            expired && styles.boardRowPinExpired,
                        )}
                        data-testid={`classroom-board-pin-${id}`}
                        disabled={isLoading || expired}
                        title={pinLabel}
                        type="button"
                        onClick={handlePin}
                    >
                        <span aria-hidden="true">{'📌'}</span>
                    </button>
                ) : null}
                <button
                    aria-controls={paneId}
                    aria-expanded={paneId ? null : isOpen}
                    aria-pressed={paneId ? isSelected : null}
                    className={styles.boardRowMain}
                    data-testid={`classroom-board-row-toggle-${id}`}
                    type="button"
                    onClick={handleToggle}
                >
                    {paneId ? standardMark : null}
                    {/* 札が並ぶと名前は縮んで切れるので、全文を title で出す（#4627）。 */}
                    <span
                        className={styles.boardRowName}
                        data-testid={`classroom-board-name-${id}`}
                        title={classroom.assignmentName || classroom.className}
                    >
                        {classroom.assignmentName || classroom.className}
                    </span>
                    {/* 左の列では、まず「共有おすすめ」と札が縮む。それでも入りきらないものは、消さずに、後ろの方から 2 行目へ回る。 */}
                    {marks}
                    {/* 数の札は右端のすぐ前。幅が足りないときは名前より先に札を丸ごと隠す（#4627）。 */}
                    {showTags ? (
                        <RowCountTags classroom={classroom} data={counts} nowCount={nowCount} single={!!paneId} />
                    ) : null}
                    {/* Trailing items stay at the right end whether or not the red
                        mark is shown, so the lesson date does not jump between rows. */}
                    <span
                        className={classNames(
                            styles.boardRowTrailing,
                            shrinks && styles.boardRowTrailingNear,
                            undecidedShrinksNear && styles.boardRowTrailingUndecided,
                            undecidedShrinksNow && styles.boardRowTrailingUndecidedNow,
                        )}
                    >
                        {shrinks ? (
                            <span className={styles.boardRowExpirySlot} title={nearText}>
                                <span aria-hidden="true" className={styles.boardRowExpiryShort}>
                                    <WarningIcon />
                                </span>
                                {expiryMark}
                            </span>
                        ) : (
                            expiryMark
                        )}
                        {dateValue ? (
                            <span className={styles.boardRowMeta} data-testid={`classroom-board-row-date-${id}`}>
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Lesson date"
                                        description="Label of the lesson date on an assignment row"
                                        id="gui.classroom.board.lessonDateLabel"
                                    />
                                </span>
                                {formatDateKey(intl, dateValue)}
                            </span>
                        ) : undecided ? (
                            <span
                                className={styles.boardRowMeta}
                                data-testid={`classroom-board-row-date-undecided-${id}`}
                                title={
                                    undecidedShrinksNear || undecidedShrinksNow
                                        ? intl.formatMessage(undecidedMessage)
                                        : null
                                }
                            >
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Lesson date"
                                        description="Label of the lesson date on an assignment row"
                                        id="gui.classroom.board.lessonDateLabel"
                                    />
                                </span>
                                <FormattedMessage {...undecidedMessage} />
                            </span>
                        ) : null}
                    </span>
                </button>
                <BoardMenu
                    alignRight
                    ariaLabel={intl.formatMessage({
                        defaultMessage: 'Assignment options',
                        description: 'Accessible name of the ⋮ menu on an assignment row',
                        id: 'gui.classroom.board.rowMenu',
                    })}
                    buttonClassName={styles.boardKebab}
                    disabled={isLoading}
                    label="⋮"
                    testId={rowMenuTestId(id)}
                >
                    {(close) => (
                        <div className={styles.boardRowMenuBody}>
                            <label className={styles.boardRowMenuField}>
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Topic"
                                        description="Label of the topic selector on an assignment row"
                                        id="gui.classroom.board.topicLabel"
                                    />
                                </span>
                                <select
                                    className={styles.boardRowTopic}
                                    data-testid={`classroom-board-topic-${id}`}
                                    disabled={isLoading}
                                    value={classroom.topic || ''}
                                    onChange={handleTopicChange}
                                >
                                    <option value="">
                                        {intl.formatMessage({
                                            defaultMessage: '(no topic)',
                                            description: 'Option for an assignment without a topic',
                                            id: 'gui.classroom.board.noTopic',
                                        })}
                                    </option>
                                    {topics.map((t) => (
                                        <option key={t} value={t}>
                                            {t}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className={styles.boardRowMenuField}>
                                <span className={styles.boardRowMetaLabel}>
                                    <FormattedMessage
                                        defaultMessage="Lesson date"
                                        description="Label of the lesson date on an assignment row"
                                        id="gui.classroom.board.lessonDateLabel"
                                    />
                                </span>
                                <input
                                    className={styles.boardRowDate}
                                    data-testid={`classroom-board-date-${id}`}
                                    disabled={isLoading}
                                    type="date"
                                    value={dateValue}
                                    onChange={handleDateChange}
                                />
                            </label>
                            {classroom.standardSource && !undecided ? (
                                <BoardMenuItem
                                    close={close}
                                    disabled={isLoading}
                                    testId={`classroom-board-date-undecide-${id}`}
                                    onSelect={handleMakeUndecided}
                                >
                                    <FormattedMessage
                                        defaultMessage="Make the lesson date undecided"
                                        description="Item of the ⋮ menu on a row made from a standard assignment: leave its lesson date undecided again (#3470)"
                                        id="gui.classroom.board.makeLessonDateUndecided"
                                    />
                                </BoardMenuItem>
                            ) : null}
                            {/* 共有導線はボード各行（の ⋮）に一本化（#1109）。中身（説明ページ or
                                スターター）がある課題だけ（無いと共有APIがエラーになるため）。 */}
                            {onShare && classroom.hasAssignment ? (
                                <BoardMenuItem
                                    close={close}
                                    disabled={isLoading}
                                    testId={`classroom-board-share-${id}`}
                                    onSelect={handleShare}
                                >
                                    <FormattedMessage
                                        defaultMessage="Share"
                                        description="Per-row button that opens the share settings step"
                                        id="gui.classroom.shared.shareRow"
                                    />
                                </BoardMenuItem>
                            ) : null}
                        </div>
                    )}
                </BoardMenu>
            </div>
            {isOpen ? children : null}
        </li>
    );
};

AssignmentRow.propTypes = {
    /** What the row opens (`AssignmentDetail`), on a narrow window. */
    children: PropTypes.node,
    classroom: PropTypes.object.isRequired,
    /** 今日の課題か（📌 が無いときも。生徒の一覧の帯に出る課題・#4364）。 */
    isCurrent: PropTypes.bool,
    isLoading: PropTypes.bool,
    isOpen: PropTypes.bool,
    /** Its assignment is on the right of the list. */
    isSelected: PropTypes.bool,
    /** 先生が 📌 で決めた今日の課題か（#2989）。 */
    isToday: PropTypes.bool,
    /** いまこの課題を開いている生徒の数（［いまの様子］と同じ読み込み）。 */
    nowCount: PropTypes.number,
    /** The id of the region on the right that the row changes. Without it the row opens in place. */
    paneId: PropTypes.string,
    onShare: PropTypes.func,
    onToggle: PropTypes.func.isRequired,
    /** 📌 を押したとき。渡さなければ 📌 を出さない。 */
    onTogglePin: PropTypes.func,
    onUpdateAssignmentMeta: PropTypes.func.isRequired,
    standardNumber: PropTypes.number,
    summary: PropTypes.shape({ data: countsShape, failed: PropTypes.bool }),
    topics: PropTypes.arrayOf(PropTypes.string).isRequired,
};

/**
 * One entry of the stream (B5). The whole entry is a button that opens the
 * assignment: on［授業］, or in the archived section (with［復元］) when the
 * assignment is archived.
 * @param {object} props - component props
 * @param {object} props.event - entry from buildStreamEvents
 * @param {Function} props.onOpen - (event) => void
 * @returns {React.ReactElement} the entry
 */
const StreamItem = ({ event, onOpen }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onOpen(event), [onOpen, event]);
    const name = event.classroom.assignmentName || event.classroom.className;
    // An undated "created" entry (#4363) shows "-" in place of the date.
    const date = event.date ? formatShortDate(intl, event.date) : '-';
    let text;
    if (event.type === 'expiring') {
        text = (
            <FormattedMessage
                defaultMessage={'The assignment "{name}" will be deleted automatically on {date}'}
                description="Stream entry: an assignment is auto-deleted within 7 days"
                id="gui.classroom.board.streamExpiring"
                values={{ name, date }}
            />
        );
    } else if (event.type === 'archived') {
        text = (
            <FormattedMessage
                defaultMessage={'Archived the assignment "{name}"'}
                description="Stream entry: the teacher archived an assignment"
                id="gui.classroom.board.streamArchived"
                values={{ name }}
            />
        );
    } else {
        text = (
            <FormattedMessage
                defaultMessage={'Created the assignment "{name}"'}
                description="Stream entry: the teacher created an assignment"
                id="gui.classroom.board.streamCreated"
                values={{ name }}
            />
        );
    }
    return (
        <li>
            <button
                className={styles.streamItem}
                data-testid={`classroom-board-stream-item-${event.key}`}
                type="button"
                onClick={handleClick}
            >
                {/* The warning itself is on the deadline card at the left (#1960, R4): the
                    expiring entry stays in the record in the record's own grey. */}
                <span className={styles.streamItemText}>{text}</span>
                {/* R1: the date says what it is (the expiring entry has it in its text). */}
                {event.type === 'expiring' ? null : (
                    <span className={styles.streamItemDate} data-testid={`classroom-board-stream-date-${event.key}`}>
                        <span className={styles.boardRowMetaLabel}>
                            {event.type === 'archived' ? (
                                <FormattedMessage
                                    defaultMessage="Archived"
                                    description="Label of the date on a stream entry: the day the assignment was archived"
                                    id="gui.classroom.board.streamArchivedDateLabel"
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="Created"
                                    description="Label of the date on a stream entry: the day the assignment was created"
                                    id="gui.classroom.board.streamCreatedDateLabel"
                                />
                            )}
                        </span>
                        {date}
                    </span>
                )}
            </button>
        </li>
    );
};

StreamItem.propTypes = {
    event: PropTypes.shape({
        classroom: PropTypes.object.isRequired,
        date: PropTypes.string.isRequired,
        key: PropTypes.string.isRequired,
        type: PropTypes.oneOf(['created', 'archived', 'expiring']).isRequired,
    }).isRequired,
    onOpen: PropTypes.func.isRequired,
};

/**
 * The way to the standard assignments under an empty text (#3430): a class with no assignment
 * says that a whole unit can be made at once, with a secondary button (R2: the primary one stays
 * ［＋ 作成 ▾］). The same screen as［＋ 作成 ▾］→「📘 標準課題」 opens.
 * @param {object} props - component props
 * @param {string} props.testId - data-testid of the block; the button gets `${testId}-open`
 * @param {boolean} props.isLoading - disable while a request runs (as［＋ 作成 ▾］)
 * @param {Function} props.onOpen - opens the standard assignments
 * @returns {React.ReactElement} the hint and the button
 */
const EmptyStandardHint = ({ testId, isLoading, onOpen }) => (
    <div data-testid={testId}>
        <p className={styles.boardEmptyStandardText}>
            <FormattedMessage
                defaultMessage="📘 You can create a whole unit of assignments at once from the standard assignments."
                description="Hint under the empty text of a class with no assignment: the standard assignments (#3430)"
                id="gui.classroom.board.emptyStandardHint"
            />
        </p>
        <ClassroomButton dataTestId={`${testId}-open`} disabled={isLoading} variant="secondary" onClick={onOpen}>
            <FormattedMessage
                defaultMessage="📘 Create from standard assignments"
                description="Button under the empty text of a class: opens the standard assignments (#3430)"
                id="gui.classroom.board.emptyStandardButton"
            />
        </ClassroomButton>
    </div>
);

EmptyStandardHint.propTypes = {
    testId: PropTypes.string.isRequired,
    isLoading: PropTypes.bool,
    onOpen: PropTypes.func.isRequired,
};

/**
 * The assignments of the class have not arrived yet (#3572): the big-part loading shape — a few
 * grey lines where the list comes — instead of 「まだ課題がありません」
 * (docs/design-system/components/loading.md).
 * @param {object} props - component props
 * @param {number} [props.lines] - how many lines
 * @param {boolean} [props.status] - also say 「課題を読み込み中」 to screen readers (once per screen)
 * @param {string} props.testId - data-testid
 * @returns {React.ReactElement} the shape
 */
const BoardLoading = ({ lines = 3, status = false, testId }) => (
    <div aria-busy="true" className={styles.boardLoading} data-testid={testId}>
        {Array.from({ length: lines }, (_, i) => (
            <Skeleton key={i} variant="line" width={['90%', '70%', '80%'][i % 3]} />
        ))}
        {status ? (
            <LoadingStatus>
                <FormattedMessage
                    defaultMessage="Loading assignments…"
                    description="Said to screen readers while the class cards wait for their assignments (#3572)"
                    id="gui.classroom.classList.loadingAssignments"
                />
            </LoadingStatus>
        ) : null}
    </div>
);

BoardLoading.propTypes = {
    lines: PropTypes.number,
    status: PropTypes.bool,
    testId: PropTypes.string.isRequired,
};

/**
 * The bottom line of today's card some days after its lesson (EPIC #5480 A6・#5489): the next lesson of the unit
 * with the button that goes on to it, or, at the end of the unit, where to choose. A teacher who continues the
 * same assignment ignores it, so its buttons are never the main one of the card.
 * @param {object} props - component props
 * @param {boolean} props.disabled - a request runs
 * @param {object} props.group - the class
 * @param {{classroom: ?object, hasOthers: boolean}} props.next - from `nextLessonFrom`
 * @param {number} [props.standardNumber] - which session of the unit the next one is
 * @param {object} props.today - deciding and posting (`todayShape`)
 * @param {Function} props.onChooseOther - goes to the list where any assignment can be made today's
 * @param {?Function} props.onChooseStandard - opens the standard assignments
 * @returns {React.ReactElement} the line
 */
const NextLesson = ({ disabled, group, next, standardNumber, today, onChooseOther, onChooseStandard }) => {
    if (next.classroom) {
        const name = <strong>{next.classroom.assignmentName || next.classroom.className}</strong>;
        return (
            <div className={classNames(styles.todayPost, styles.nextLesson)} data-testid="classroom-board-next">
                <span className={styles.nextLessonName}>
                    {standardNumber ? (
                        <FormattedMessage
                            defaultMessage="Next lesson: {name} (Session {number})"
                            description="On the stream card some days after a lesson: the next lesson of the unit and its number"
                            id="gui.classroom.board.nextLessonNumbered"
                            values={{ name, number: standardNumber }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Next lesson: {name}"
                            description="On the stream card some days after a lesson: the next lesson of the unit"
                            id="gui.classroom.board.nextLesson"
                            values={{ name }}
                        />
                    )}
                </span>
                <MakeTodayButton
                    className={styles.streamCardButton}
                    classroom={next.classroom}
                    dataTestId="classroom-board-next-today"
                    disabled={disabled}
                    group={group}
                    today={today}
                    variant="secondary"
                />
            </div>
        );
    }
    return (
        <div className={classNames(styles.todayPost, styles.nextLesson)} data-testid="classroom-board-next">
            <span data-testid="classroom-board-next-end">
                <FormattedMessage
                    defaultMessage="This is the last lesson of the unit."
                    description="On the stream card some days after the last lesson of a unit"
                    id="gui.classroom.board.unitEnd"
                />
            </span>
            {next.hasOthers ? (
                <button
                    className={styles.streamCardLink}
                    data-testid="classroom-board-next-other"
                    type="button"
                    onClick={onChooseOther}
                >
                    <FormattedMessage {...todayMessages.chooseOther} />
                </button>
            ) : null}
            {onChooseStandard ? (
                <ClassroomButton
                    className={styles.streamCardButton}
                    dataTestId="classroom-board-next-choose"
                    disabled={disabled}
                    variant="secondary"
                    onClick={onChooseStandard}
                >
                    <FormattedMessage
                        defaultMessage="Choose the next standard assignment"
                        description="Button on the stream card at the end of a unit: opens the standard assignments"
                        id="gui.classroom.board.chooseNextStandard"
                    />
                </ClassroomButton>
            ) : null}
        </div>
    );
};

const nextLessonShape = PropTypes.shape({ classroom: PropTypes.object, hasOthers: PropTypes.bool.isRequired });

NextLesson.propTypes = {
    disabled: PropTypes.bool.isRequired,
    group: PropTypes.object.isRequired,
    next: nextLessonShape.isRequired,
    standardNumber: PropTypes.number,
    today: todayShape.isRequired,
    onChooseOther: PropTypes.func.isRequired,
    onChooseStandard: PropTypes.func,
};

/**
 * The one card of today's assignment on the stream (#1960・Q8・EPIC #5480): the assignment the
 * teacher set with 📌, otherwise the one of the nearest lesson date (`streamTodayAssignment`). From
 * the day after its lesson it is marked as the last lesson's (`previousLessonDate`). Its join code is large, so the teacher
 * can read it out or put it on the projector with［⛶ 全画面で映す］(the assignment's［⛶ 映す］
 * screen: join code, seats and counts). Joined / submitted come from the same summary as the opened row.
 * @param {object} props - component props
 * @param {?{classroom: object, date: string}} props.current - today's assignment (`streamTodayAssignment`)
 * @param {Function} props.onOpen - (classroomId) => void, opens the assignment
 * @param {?Function} props.onShowFullscreen - (classroom) => void; null hides the button
 * @param {?{classroom: ?object, hasOthers: boolean}} [props.next] - the lesson to go on to (`nextLessonFrom`・#5489)
 * @param {number} [props.nextNumber] - which session of the unit the next one is
 * @param {?object} props.suggested - nothing is decided and no lesson date is near: the first one of the unit
 *     (`suggestFirstAssignment`・#5488)
 * @param {object} props.today - deciding and posting (`todayShape`)
 * @param {?object} props.summary - its summary (`{data}` / `{failed}` / `{loading}`)
 * @param {'expired'|'none'} [props.emptyReason] - why there is no assignment to suggest either
 *     (`currentEmptyReason`: all past retention #3918 / none)
 * @param {object} props.group - the class
 * @param {boolean} [props.isLoading] - a request runs: the buttons wait
 * @param {?Function} props.onChooseStandard - opens the standard assignments, when there is nothing to suggest
 * @param {Function} props.onChooseOther - goes to the list where any assignment can be made today's
 * @param {boolean} [props.loading] - the assignments have not arrived yet (#3572)
 * @param {number} [props.standardNumber] - which session of the unit it is (`standardMarkNumbers`)
 * @returns {React.ReactElement} the card
 */
const TodayAssignmentCard = ({
    current,
    emptyReason = 'none',
    group,
    isLoading = false,
    loading = false,
    next = null,
    nextNumber,
    onChooseOther,
    onChooseStandard,
    onOpen,
    onShowFullscreen,
    standardNumber,
    suggested = null,
    summary,
    today,
}) => {
    const intl = useIntl();
    const classroom = current ? current.classroom : null;
    const shownId = (classroom || suggested || {}).classroomId;
    const handleOpen = useCallback(() => onOpen(shownId), [onOpen, shownId]);
    const handleFullscreen = useCallback(() => onShowFullscreen(classroom), [onShowFullscreen, classroom]);
    // 📌 で決めたときも決めていないときも、同じ「今日の課題」（EPIC #5480）。
    const title = (
        <h3 className={styles.streamCardTitle} data-testid="classroom-board-current-title">
            <FormattedMessage {...todayMessages.title} />
        </h3>
    );
    if (!classroom && loading) {
        return (
            <section className={styles.streamCard} data-testid="classroom-board-current">
                {title}
                <BoardLoading lines={2} testId="classroom-board-current-loading" />
            </section>
        );
    }
    const standardChip = standardNumber ? (
        <span className={styles.streamCardChip} data-testid="classroom-board-current-standard">
            <FormattedMessage {...standardMarkMessage} values={{ number: standardNumber }} />
        </span>
    ) : null;
    if (!classroom && suggested) {
        // まだ決まっていないとき（A1）: 単元のいちばん前の時間を、1 回押すだけで今日の課題にできる。
        return (
            <section className={styles.streamCard} data-testid="classroom-board-current">
                <div className={styles.streamCardRow}>
                    {title}
                    <span className={styles.streamCardChip} data-testid="classroom-board-suggest-chip">
                        <FormattedMessage
                            defaultMessage="Not decided yet"
                            description="Mark on the stream card while today's assignment is not decided; the card suggests one"
                            id="gui.classroom.board.todayNotDecided"
                        />
                    </span>
                </div>
                <div className={styles.streamCardRow}>
                    <button
                        className={styles.streamCardName}
                        data-testid="classroom-board-suggest-name"
                        title={suggested.assignmentName || suggested.className}
                        type="button"
                        onClick={handleOpen}
                    >
                        {suggested.assignmentName || suggested.className}
                    </button>
                    {standardChip}
                </div>
                <div className={styles.streamCardRow}>
                    <MakeTodayButton
                        classroom={suggested}
                        dataTestId="classroom-board-suggest-today"
                        disabled={isLoading}
                        group={group}
                        today={today}
                        variant="primary"
                    />
                    <button
                        className={styles.streamCardLink}
                        data-testid="classroom-board-suggest-other"
                        type="button"
                        onClick={onChooseOther}
                    >
                        <FormattedMessage {...todayMessages.chooseOther} />
                    </button>
                </div>
            </section>
        );
    }
    if (!classroom) {
        return (
            <section className={styles.streamCard} data-testid="classroom-board-current">
                {title}
                {emptyReason === 'expired' ? (
                    // 保存期限の切れた課題しか無いとき（#3918）: 課題はあるので「まだ課題がありません」とは言わない。
                    <p className={styles.streamCardMuted} data-testid="classroom-board-current-expired">
                        <FormattedMessage
                            defaultMessage={
                                'All assignments are past their retention date. Create a new one with ' +
                                '"+ Create" on the Classwork tab.'
                            }
                            description="Stream card when every assignment of the class is past its retention date (#3918)"
                            id="gui.classroom.board.currentExpired"
                        />
                    </p>
                ) : (
                    <p className={styles.streamCardMuted} data-testid="classroom-board-current-empty">
                        <FormattedMessage
                            defaultMessage={'No assignments yet. Create one with "+ Create" on the Classwork tab.'}
                            description="Stream card when the class has no assignment"
                            id="gui.classroom.board.currentEmpty"
                        />
                    </p>
                )}
                {onChooseStandard ? (
                    <ClassroomButton
                        dataTestId="classroom-board-current-choose"
                        disabled={isLoading}
                        variant="primary"
                        onClick={onChooseStandard}
                    >
                        <FormattedMessage
                            defaultMessage="Choose today's assignment"
                            description="Button on the stream card when the class has no assignment to use: opens the standard assignments"
                            id="gui.classroom.board.chooseToday"
                        />
                    </ClassroomButton>
                ) : null}
            </section>
        );
    }
    const id = classroom.classroomId;
    const previousDate = previousLessonDate(current, Date.now());
    const data = countsToShow(classroom, summary && summary.data, true);
    let counts;
    if (data) {
        counts = classroom.hasLesson ? (
            <FormattedMessage
                defaultMessage="Joined {joined} of {capacity} · Cleared {cleared}"
                description="Counts on the stream card of a lesson assignment"
                id="gui.classroom.board.currentCountsLesson"
                values={{
                    joined: data.joined,
                    capacity: data.capacity,
                    cleared: typeof data.lessonCleared === 'number' ? data.lessonCleared : '-',
                }}
            />
        ) : (
            <FormattedMessage
                defaultMessage="Joined {joined} of {capacity} · Submitted {submitted}"
                description="Counts on the stream card: students who joined (of the seats) and submitted"
                id="gui.classroom.board.currentCounts"
                values={{ joined: data.joined, capacity: data.capacity, submitted: data.submitted }}
            />
        );
    } else if (summary && summary.failed) {
        counts = '-';
    } else {
        counts = <FormattedMessage {...rowLoadingMessage} />;
    }
    return (
        <section className={styles.streamCard} data-testid="classroom-board-current">
            <div className={styles.streamCardRow}>
                {title}
                {previousDate ? (
                    // 授業日の翌日から: 前回の授業の課題だと分かる印（生徒の画面には出さない・EPIC #5480 の A5）。
                    <span className={styles.streamCardChip} data-testid="classroom-board-current-previous">
                        <FormattedMessage
                            defaultMessage="From the lesson on {date}"
                            description="Mark on today's assignment of the stream from the day after its lesson: it is the assignment of the last lesson"
                            id="gui.classroom.board.previousLesson"
                            values={{ date: formatDateKey(intl, previousDate) }}
                        />
                    </span>
                ) : null}
                {onShowFullscreen ? (
                    <ClassroomButton
                        className={styles.streamCardButton}
                        dataTestId="classroom-board-current-fullscreen"
                        variant={showsPostButton(today, group, classroom, previousDate) ? 'secondary' : 'primary'}
                        onClick={handleFullscreen}
                    >
                        <FullscreenLabel />
                    </ClassroomButton>
                ) : null}
            </div>
            <div className={styles.streamCardRow}>
                <button
                    className={styles.streamCardName}
                    data-testid="classroom-board-current-name"
                    title={classroom.assignmentName || classroom.className}
                    type="button"
                    onClick={handleOpen}
                >
                    {classroom.assignmentName || classroom.className}
                </button>
                {standardChip}
                {/* 前回の印に日付があるときは、授業日を重ねて出さない。 */}
                {previousDate ? null : (
                    <span className={styles.boardRowMeta} data-testid="classroom-board-current-date">
                        <span className={styles.boardRowMetaLabel}>
                            <FormattedMessage
                                defaultMessage="Lesson date"
                                description="Label of the lesson date on an assignment row"
                                id="gui.classroom.board.lessonDateLabel"
                            />
                        </span>
                        {current.date ? formatDateKey(intl, current.date) : '-'}
                    </span>
                )}
            </div>
            <div className={styles.streamCardRow}>
                <span className={styles.boardRowMetaLabel}>
                    <FormattedMessage
                        defaultMessage="Join code"
                        description="Label of the join code inside an opened assignment row"
                        id="gui.classroom.board.joinCodeLabel"
                    />
                </span>
                <span className={styles.streamCardCode} data-testid="classroom-board-current-code">
                    {String(classroom.joinCode || '').toLowerCase()}
                </span>
                <span className={styles.streamCardCounts} data-testid={`classroom-board-current-counts-${id}`}>
                    {counts}
                </span>
            </div>
            <TodayPostStatus
                classroom={classroom}
                disabled={isLoading}
                group={group}
                previousDate={previousDate}
                primary
                today={today}
            />
            {next ? (
                <NextLesson
                    disabled={isLoading}
                    group={group}
                    next={next}
                    standardNumber={nextNumber}
                    today={today}
                    onChooseOther={onChooseOther}
                    onChooseStandard={onChooseStandard}
                />
            ) : null}
        </section>
    );
};

TodayAssignmentCard.propTypes = {
    current: PropTypes.shape({
        classroom: PropTypes.object.isRequired,
        date: PropTypes.string.isRequired,
        pinned: PropTypes.bool,
    }),
    emptyReason: PropTypes.oneOf(['expired', 'none']),
    group: PropTypes.object.isRequired,
    isLoading: PropTypes.bool,
    /** The assignments have not arrived yet (#3572): the loading shape, not 「まだ課題がありません」. */
    loading: PropTypes.bool,
    next: nextLessonShape,
    nextNumber: PropTypes.number,
    onChooseOther: PropTypes.func.isRequired,
    onChooseStandard: PropTypes.func,
    onOpen: PropTypes.func.isRequired,
    onShowFullscreen: PropTypes.func,
    standardNumber: PropTypes.number,
    suggested: PropTypes.object,
    summary: PropTypes.object,
    today: todayShape.isRequired,
};

// 1023px 以下は左右に並べない（CSS の `.list-detail` と同じ幅）。
const ONE_COLUMN_QUERY = '(max-width: 1023px)';
const PANE_ID = 'classroom-board-pane';
const PANE_TITLE_ID = 'classroom-board-pane-title';

/**
 * 「確かめること」 of the stream (#1960・R4・#6001): the assignments deleted automatically within 7 days, then
 * the ones with submissions not returned. All of them are listed; one with both is listed twice.
 * @param {object} props - component props
 * @param {object} props.check - from `classCheckSummary`
 * @param {boolean} [props.loading] - the assignments have not arrived yet: says nothing about them
 * @param {Function} props.onOpenExpiring - ({classroom, archived}) => void, opens it on［授業］
 * @param {Function} props.onOpenUnreturned - (classroomId) => void, opens its［メンバー］
 * @param {object} props.standardNumbers - classroomId → which session of the unit it is (`standardMarkNumbers`)
 * @returns {React.ReactElement} the card
 */
const ClassCheckCard = ({ check, loading = false, onOpenExpiring, onOpenUnreturned, standardNumbers }) => {
    const intl = useIntl();
    const { expiring, hasUnknown, next, unreturned } = check;
    const handleOpenExpiring = useCallback(
        (e) => onOpenExpiring(expiring[Number(e.currentTarget.dataset.index)]),
        [onOpenExpiring, expiring],
    );
    const handleOpenUnreturned = useCallback(
        (e) => onOpenUnreturned(e.currentTarget.dataset.classroomId),
        [onOpenUnreturned],
    );
    const nameOf = (classroom) => {
        const name = classroom.assignmentName || classroom.className || '';
        const number = standardNumbers[classroom.classroomId];
        if (!number) return name;
        return intl.formatMessage(
            {
                defaultMessage: 'Session {number}: {name}',
                description: 'Assignment in the "To check" card of the stream, with its session of the unit',
                id: 'gui.classroom.board.checkName',
            },
            { name, number },
        );
    };
    const isEmpty = expiring.length + unreturned.length === 0;
    return (
        <section
            className={styles.streamCard}
            data-testid="classroom-board-retention-card"
            data-urgent={expiring.length > 0 ? 'true' : 'false'}
        >
            <h3 className={styles.streamCardTitle}>
                <FormattedMessage
                    defaultMessage="To check"
                    description="Title of the stream card listing the assignments to be deleted soon and the ones not returned"
                    id="gui.classroom.board.checkTitle"
                />
            </h3>
            {isEmpty ? null : (
                <ul className={styles.checkList}>
                    {expiring.map(({ classroom }, index) => (
                        <li key={`expiring-${classroom.classroomId}`}>
                            <button
                                className={styles.checkItem}
                                data-index={index}
                                data-testid={`classroom-board-retention-card-item-${classroom.classroomId}`}
                                title={intl.formatMessage(
                                    {
                                        defaultMessage: '"{name}" is deleted on {date}',
                                        description:
                                            'Stream deadline card: an assignment deleted automatically within 7 days',
                                        id: 'gui.classroom.board.retentionItem',
                                    },
                                    {
                                        name: classroom.assignmentName || classroom.className,
                                        date: formatShortDate(intl, classroom.expiresAt),
                                    },
                                )}
                                type="button"
                                onClick={handleOpenExpiring}
                            >
                                <span className={styles.boardRowExpiryMark}>
                                    <WarningIcon />
                                    <FormattedMessage
                                        defaultMessage="Kept until {date}"
                                        description="Retention deadline shown on an archived assignment row"
                                        id="gui.classroom.board.archivedExpires"
                                        values={{ date: formatShortDate(intl, classroom.expiresAt) }}
                                    />
                                </span>
                                <span className={styles.checkItemName}>{nameOf(classroom)}</span>
                            </button>
                        </li>
                    ))}
                    {unreturned.map(({ classroom, count }) => (
                        <li key={`unreturned-${classroom.classroomId}`}>
                            <button
                                className={styles.checkItem}
                                data-classroom-id={classroom.classroomId}
                                data-testid={`classroom-board-check-unreturned-${classroom.classroomId}`}
                                title={nameOf(classroom)}
                                type="button"
                                onClick={handleOpenUnreturned}
                            >
                                <span className={styles.reviewBandCount}>
                                    <FormattedMessage
                                        defaultMessage="Not returned {count}"
                                        description="Number of submissions not returned yet, in the needs-review band of the class list"
                                        id="gui.classroom.classList.reviewUnreturned"
                                        values={{ count }}
                                    />
                                </span>
                                <span className={styles.checkItemName}>{nameOf(classroom)}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {loading && isEmpty ? <BoardLoading lines={1} testId="classroom-board-check-loading" /> : null}
            {isEmpty && !hasUnknown && !loading ? (
                <p className={styles.streamCardMuted} data-testid="classroom-board-retention-card-none">
                    <FormattedMessage
                        defaultMessage="Nothing to check."
                        description="Stream card when no assignment is deleted soon and every submission has been returned"
                        id="gui.classroom.board.checkNone"
                    />
                </p>
            ) : null}
            {hasUnknown ? (
                <p className={styles.checkUnknown} data-testid="classroom-board-check-unknown">
                    <FormattedMessage
                        defaultMessage="Some assignments have an unknown number."
                        description="Stream card when the number of submissions not returned is unknown for some assignments"
                        id="gui.classroom.board.checkUnknown"
                    />
                </p>
            ) : null}
            {next && expiring.length === 0 ? (
                <p className={styles.streamCardMuted} data-testid="classroom-board-retention-card-next">
                    <FormattedMessage
                        defaultMessage={'Next: "{name}" on {date}'}
                        description="Stream deadline card: the next assignment deleted automatically (grey)"
                        id="gui.classroom.board.retentionNext"
                        values={{
                            name: next.classroom.assignmentName || next.classroom.className,
                            // 次の保存期限は何か月も先のことがあるので、［授業］の行と同じ年つきにする（#4362）。
                            date: formatRetentionDate(intl, next.classroom.expiresAt),
                        }}
                    />
                </p>
            ) : null}
        </section>
    );
};

ClassCheckCard.propTypes = {
    check: PropTypes.shape({
        expiring: PropTypes.arrayOf(PropTypes.object).isRequired,
        hasUnknown: PropTypes.bool.isRequired,
        next: PropTypes.object,
        unreturned: PropTypes.arrayOf(PropTypes.object).isRequired,
    }).isRequired,
    loading: PropTypes.bool,
    onOpenExpiring: PropTypes.func.isRequired,
    onOpenUnreturned: PropTypes.func.isRequired,
    standardNumbers: PropTypes.object.isRequired,
};

const TeacherAssignmentBoard = ({
    allClassrooms,
    allGroups,
    archivedClassrooms,
    classrooms,
    classWork = NO_CLASS_WORK,
    classroomsListed = true,
    classroomsLoaded = true,
    downloadProgress,
    error,
    errorTitle,
    group,
    initialOpenId,
    initialTab,
    isLoading,
    navRef,
    onCreateAssignmentInClass,
    onCreateFromStandard,
    onDownloadClassAll,
    onLoadAssignmentSummary,
    onLoadGroupPresence,
    onRestoreClassroom,
    onReuseAssignment,
    onSelectClassroom,
    onShowAssignmentGrading,
    onShowClassList,
    onShowGrading,
    onInitialOpenUsed,
    onPlaceChange,
    onTabChange,
    onUpdateAssignmentMeta,
    onUpdateGroup,
    onUpdateGroupTopics,
    rowMemory,
    screenMemory,
    shared,
    tabs = null,
    today = NO_TODAY,
}) => {
    const intl = useIntl();
    // ［ストリーム］［授業］(Google Classroom). A class opens on the stream (B5);
    // the parent passes initialTab to come back to［授業］after an assignment.
    const [tab, setTabState] = useState(initialTab || 'stream');
    const setTab = useCallback(
        (next) => {
            setTabState(next);
            if (onTabChange) onTabChange(next);
        },
        [onTabChange],
    );
    // Making the standard assignments and archiving the class go on when class management is hidden: the
    // container keeps that they go on, and what came of them (#5912, use-class-work.js).
    const { clearLastStandard, dropToldStandard, lastStandard, runArchive, runStandard, tellStandard } = classWork;
    const { isRunning: isClassWorkRunning } = classWork;
    const classWorkRunning = !!classWork.running;
    const [showTopicDialog, setShowTopicDialog] = useState(false);
    // The open screen (create, reuse, settings) and what was typed in it come back after a
    // hide of class management, which unmounts the board (#3243). Another class starts anew.
    const keptScreen = useHideStore(screenMemory, `board:${group.groupId}`);
    const [showInlineCreate, setShowInlineCreate] = useKeptState(keptScreen, 'showInlineCreate', false);
    // 「レッスン」(#1780) uses the same create screen; the new assignment then
    // opens with the first lesson chosen.
    const [createLesson, setCreateLesson] = useKeptState(keptScreen, 'createLesson', false);
    const [newAssignmentName, setNewAssignmentName] = useKeptState(keptScreen, 'newAssignmentName', '');
    const [showReuse, setShowReuse] = useKeptState(keptScreen, 'showReuse', false);
    // ［＋ 作成 ▾］→「📘 標準課題」(#3036) と、作ったあとの成功の知らせ（作った数）。
    const [showStandard, setShowStandard] = useKeptState(keptScreen, 'showStandard', false);
    const [standardCreated, setStandardCreated] = useState(0);
    // 作らなかった作成済みの時間の数（#3432。作ったあとの知らせに出す）: 単元の見出しのチェックで外したものと、
    // 選んだあとで、もうあると分かったもの（#5416）。
    const [standardSkipped, setStandardSkipped] = useState(0);
    const [reuseFilterGroupId, setReuseFilterGroupId] = useKeptState(keptScreen, 'reuseFilterGroupId', '');
    const [showArchived, setShowArchived] = useState(false);
    // ［⚙ クラスの設定］ at the right of the tabs opens the settings inside the class.
    const [showSettings, setShowSettings] = useKeptState(keptScreen, 'showSettings', false);
    const topics = Array.isArray(group.topics) ? group.topics : [];
    // 「📘 第 N 時」は、課題の standardSource の id を目録で引いて決める（標準課題の課題があるときだけ読む）。
    const standardIndex = useStandardIndex((classrooms || []).some((c) => c && c.standardSource));
    const standardMarks = standardMarkNumbers(classrooms, standardIndex);
    // 📌 で決めた今日の課題（#2989）。
    const pinned = pinnedTodayAssignment(group, classrooms);
    const pinnedId = pinned ? pinned.classroomId : null;
    // 並びは生徒の課題の一覧と同じ（#3809）: 今日 → 過ぎた課題の新しい順 →「これからの課題」。
    // 同じ日の課題と授業日が未定の課題は、何時間目の順（#3470）。
    // 同じ日の課題の並びと今日の課題は、どちらも標準課題の第何時で決める（#3470・#3920）。
    const timeNumbers = standardTimeNumbers(classrooms, standardIndex);
    // 今日の課題（［ストリーム］のカード・生徒の一覧の帯と同じ決め方）をいちばん上に置き、
    // 行に「今日の課題」の札を付ける。今日の授業日の課題が無い日も、同じ日の課題の上下が
    // 生徒の一覧とそろう（#4364）。
    // ［ストリーム］のカードも同じ課題を出す（`current`）。
    const boardToday = streamTodayAssignment(group, classrooms, Date.now(), { numberOf: timeNumbers });
    const boardCurrentId = boardToday ? boardToday.classroom.classroomId : null;
    const sections = buildAssignmentSections(classrooms, topics, {
        numberOf: timeNumbers,
        todayId: pinnedId,
        currentId: boardCurrentId,
    });
    // 「これからの課題」は先生の画面では開いておく（準備で触るため・#3809）。閉じたトピックだけを覚える。
    const [closedLater, setClosedLater] = useState({});
    const handleToggleLater = useCallback((e) => {
        const key = e.currentTarget.dataset.topicKey;
        setClosedLater((prev) => ({ ...prev, [key]: !prev[key] }));
    }, []);
    // Archived assignments of this class (issue #1051), newest first. Shown
    // in a collapsed section so an accidental archive is always recoverable.
    const archivedRows = (archivedClassrooms || [])
        .slice()
        .sort((a, b) =>
            String(b.sortDate || b.createdAt || '').localeCompare(String(a.sortDate || a.createdAt || '')),
        );

    const handleToggleArchived = useCallback(() => setShowArchived((v) => !v), []);
    const handleRestore = useCallback(
        (e) => onRestoreClassroom(e.currentTarget.dataset.classroomId),
        [onRestoreClassroom],
    );
    // Class-wide bulk download (issue #1055): active + archived assignments —
    // both are TTL-bound, and the point is saving everything before expiry.
    const handleDownloadClassAll = useCallback(
        () => onDownloadClassAll(group, [...classrooms, ...(archivedClassrooms || [])]),
        [onDownloadClassAll, group, classrooms, archivedClassrooms],
    );
    // Per-assignment download from a near-deadline row (issue #1052): reuse the
    // class-wide zipper with a single assignment. Track which row is downloading
    // so only that row's button shows progress (download runs one at a time).
    const [downloadingId, setDownloadingId] = useState(null);
    useEffect(() => {
        if (!downloadProgress) setDownloadingId(null);
    }, [downloadProgress]);
    const handleDownloadAssignment = useCallback(
        (classroom) => {
            setDownloadingId(classroom.classroomId);
            onDownloadClassAll(group, [classroom]);
        },
        [onDownloadClassAll, group],
    );

    // 作成・再利用の画面は、開くとき・閉じるとき（キャンセル・作成・コピー・パンくず・
    // 画面の切り替え）のどちらでも入力を既定値に戻す。次に開いたときに前回の値が残らないように。
    const resetSubViewForms = useCallback(() => {
        setNewAssignmentName('');
        setReuseFilterGroupId('');
        // The success alert of the standard assignments is for the list right after creating.
        setStandardCreated(0);
        setStandardSkipped(0);
        dropToldStandard();
    }, [dropToldStandard]);
    // Leaving the board takes the notice away too.
    useEffect(() => dropToldStandard, [dropToldStandard]);
    const handleToggleInlineCreate = useCallback(() => {
        resetSubViewForms();
        setShowReuse(false);
        setShowStandard(false);
        setCreateLesson(false);
        setShowInlineCreate((v) => !v);
    }, [resetSubViewForms]);
    const handleOpenLessonCreate = useCallback(() => {
        resetSubViewForms();
        setShowReuse(false);
        setShowStandard(false);
        setCreateLesson(true);
        setShowInlineCreate(true);
    }, [resetSubViewForms]);
    const handleNewAssignmentNameChange = useCallback((e) => setNewAssignmentName(e.target.value), []);
    const handleSubmitInlineCreate = useCallback(
        (e) => {
            e.preventDefault();
            const trimmed = newAssignmentName.trim();
            if (!trimmed || isLoading) return;
            // C1 (#1303): the create screen asks only the name. New assignments
            // get the default mesh group size; it is changed later in the
            // description tab's advanced settings.
            onCreateAssignmentInClass(group, trimmed, {
                meshGroupLimit: DEFAULT_MESH_GROUP_LIMIT,
                ...(createLesson ? { lesson: true } : {}),
            });
            resetSubViewForms();
            setCreateLesson(false);
            setShowInlineCreate(false);
        },
        [newAssignmentName, isLoading, onCreateAssignmentInClass, group, resetSubViewForms, createLesson],
    );
    const handleToggleReuse = useCallback(() => {
        resetSubViewForms();
        setShowInlineCreate(false);
        setShowStandard(false);
        setShowReuse((v) => !v);
    }, [resetSubViewForms]);
    const handleOpenStandard = useCallback(() => {
        resetSubViewForms();
        clearLastStandard();
        setShowInlineCreate(false);
        setShowReuse(false);
        setShowStandard(true);
    }, [resetSubViewForms, clearLastStandard]);
    // From the empty stream (#3430): the standard assignments are a screen of［授業］, so closing
    // it comes back to［授業］, where the created assignments are listed.
    const handleOpenStandardFromStream = useCallback(() => {
        setTab('classwork');
        handleOpenStandard();
    }, [setTab, handleOpenStandard]);
    const handleCloseStandard = useCallback(() => setShowStandard(false), []);
    const handleRunStandard = useCallback((job) => runStandard(group.groupId, job), [runStandard, group.groupId]);
    const handleCreateFromStandard = useCallback(
        async (creations, { skipped = 0, ...options } = {}) => ({
            ...(await onCreateFromStandard(group, creations, options)),
            skipped,
        }),
        [onCreateFromStandard, group],
    );
    const handleReuseFilterChange = useCallback((e) => setReuseFilterGroupId(e.target.value), []);
    const handleReuseCopy = useCallback(
        (e) => {
            const sourceId = e.currentTarget.dataset.classroomId;
            const source = (allClassrooms || []).find((c) => c.classroomId === sourceId);
            if (source) {
                onReuseAssignment(source, group);
                resetSubViewForms();
                setShowReuse(false);
            }
        },
        [allClassrooms, onReuseAssignment, group, resetSubViewForms],
    );

    // 再利用の対象はアクティブなクラス・課題のみ（レビュー指摘）。アーカイブ済みの
    // クラス（組）に属する課題や、アーカイブ済みの課題は候補・フィルタから除外する。
    const activeGroupIds = new Set((allGroups || []).filter((g) => g.status !== 'archived').map((g) => g.groupId));
    const reuseGroups = (allGroups || []).filter((g) => g.status !== 'archived');
    // Reuse picker: active assignments (of active classes), newest first, filterable.
    const reuseCandidates = (allClassrooms || [])
        .filter((c) => c.status !== 'archived' && activeGroupIds.has(c.groupId))
        .filter((c) => !reuseFilterGroupId || c.groupId === reuseFilterGroupId)
        .sort((a, b) =>
            String(b.sortDate || b.createdAt || '').localeCompare(String(a.sortDate || a.createdAt || '')),
        );
    const groupLabelFor = (groupId) => {
        const g = (allGroups || []).find((x) => x.groupId === groupId);
        return g ? formatClassLabel(g, intl) : '';
    };

    const handleOpenTopicDialog = useCallback(() => setShowTopicDialog(true), []);
    const handleCloseTopicDialog = useCallback(() => setShowTopicDialog(false), []);
    const handleAddTopic = useCallback(
        (name) => {
            onUpdateGroupTopics(group.groupId, { action: 'add', name });
            setShowTopicDialog(false);
        },
        [onUpdateGroupTopics, group.groupId],
    );
    const handleOpenSettings = useCallback(() => setShowSettings(true), []);
    // While an archive is on its way the settings stay open (their buttons are off while
    // loading), so nothing on the board can be pressed until the API answers (#1958 M1).
    const handleCloseSettings = useCallback(() => {
        if (!isClassWorkRunning()) setShowSettings(false);
    }, [isClassWorkRunning]);
    // Archiving the class leaves it: back to the class list, where archived classes are
    // listed — only when it was saved. A failure keeps the settings and their error.
    const handleUpdateGroupInClass = useCallback(
        (groupId, updates) => {
            const save = () => onUpdateGroup(groupId, updates);
            if (!updates || updates.status !== 'archived') return save();
            return runArchive(groupId, save, onShowClassList);
        },
        [onUpdateGroup, onShowClassList, runArchive],
    );

    // The assignment the teacher chose: on a wide window it is on the right of the list (EPIC #5786), on a narrow
    // one its row is open (one at a time, B7). `folded`: on a narrow window the row was closed again; the choice
    // stays for when the window is widened. Nothing chosen (`id: null`) is kept apart from what is shown by itself
    // (`shown`), which follows 📌.
    // The choice and the counts already read are kept in the container's `rowMemory`: while class management is
    // hidden (#3254), and through the other screens of the class. The modal forgets them when the class is left.
    const isOneColumn = useMediaQuery(ONE_COLUMN_QUERY);
    const kept = rowMemory && rowMemory.rows && rowMemory.rows.groupId === group.groupId ? rowMemory.rows : null;
    const [chosen, setChosen] = useState(() =>
        initialOpenId
            ? { id: initialOpenId, folded: false }
            : { id: kept ? kept.openId : null, folded: !!kept && kept.folded && isOneColumn },
    );
    const rows = sections.flatMap((section) => [...section.current, ...section.later]);
    const chosenRow = chosen.id ? rows.find((c) => c.classroomId === chosen.id) : null;
    const openRow = isOneColumn && !chosen.folded ? chosenRow : null;
    const openId = openRow ? openRow.classroomId : null;
    const shown = shownBoardAssignment(group, rows, Date.now(), { chosenId: chosen.id, numberOf: timeNumbers });
    const shownId = shown ? shown.classroomId : null;
    const hasPane = !isOneColumn && !!shown;
    const chooseRow = useCallback((id) => setChosen({ id, folded: false }), []);
    // Archived, or deleted on another device: it is not chosen any more, so bringing it back does not choose it.
    const isChosenGone = !!chosen.id && !chosenRow && classroomsLoaded && classroomsListed;
    useEffect(() => {
        if (isChosenGone) setChosen({ id: null, folded: false });
    }, [isChosenGone]);
    // A load still on its way when the board was hidden never lands here: drop it so it is read
    // again, or, when it was a re-read, keep the counts read before it (#3584).
    const [summaries, setSummaries] = useState(() =>
        kept
            ? Object.fromEntries(
                  Object.entries(kept.summaries)
                      .filter(([, v]) => !v.loading || v.data)
                      .map(([k, v]) => [k, v.loading ? { data: v.data } : v]),
              )
            : {},
    );
    useEffect(() => {
        if (rowMemory) {
            rowMemory.rows = { groupId: group.groupId, openId: chosen.id, folded: chosen.folded, summaries };
        }
    }, [rowMemory, group.groupId, chosen, summaries]);
    useEffect(
        () => () => {
            // Left for another screen of the class: the counts are read again on coming back.
            if (rowMemory && rowMemory.rows) rowMemory.rows.isLeft = !rowMemory.hidden;
        },
        [rowMemory],
    );
    const summariesRef = useRef(summaries);
    summariesRef.current = summaries;
    // Load a row's summary (the opened row and the stream card share it). A failed one ("-") is
    // always read again. With `refresh` (opening a row, showing the stream card) one already read
    // is read again too, so joins and a new class size show (#3584); the old counts stay shown
    // until the new ones land, and a failed re-read keeps them (and says that it failed).
    const ensureSummary = useCallback(
        (classroom, { refresh = false } = {}) => {
            const id = classroom.classroomId;
            const known = summariesRef.current[id];
            if (!onLoadAssignmentSummary) return;
            if (known && (known.loading || (known.data && !refresh))) return;
            const old = known && known.data;
            const loading = old ? { data: old, loading: true } : { loading: true };
            summariesRef.current = { ...summariesRef.current, [id]: loading };
            setSummaries((prev) => ({ ...prev, [id]: loading }));
            const settle = (data) => {
                let next;
                if (data) next = { data };
                else next = old ? { data: old, failed: true } : { failed: true };
                summariesRef.current = { ...summariesRef.current, [id]: next };
                setSummaries((prev) => ({ ...prev, [id]: next }));
            };
            Promise.resolve(onLoadAssignmentSummary(classroom))
                .then(settle)
                .catch(() => settle(null));
        },
        [onLoadAssignmentSummary],
    );
    const paneTitleRef = useRef(null);
    // react-modal moves the focus on Tab by itself in Safari, from the list of what Tab stops at. The title is not
    // on it, so the focus would go to the top of the screen: from the title, go to the first button on the right.
    const handlePaneTitleKeyDown = useCallback((e) => {
        if (e.key !== 'Tab') return;
        e.stopPropagation();
        const button = !e.shiftKey && e.currentTarget.closest('[role="region"]').querySelector('button');
        if (!button) return;
        e.preventDefault();
        button.focus();
    }, []);
    const openIdRef = useRef(openId);
    openIdRef.current = openId;
    const handleToggleRow = useCallback(
        (classroom) => {
            const id = classroom.classroomId;
            if (hasPane) {
                chooseRow(id);
                // Another row: read below, when it comes on the right. The same one: read again, and go to it.
                if (id !== shownId) return;
                ensureSummary(classroom, { refresh: true });
                if (paneTitleRef.current) paneTitleRef.current.focus();
                return;
            }
            const opening = openIdRef.current !== id;
            openIdRef.current = opening ? id : null;
            setChosen({ id, folded: !opening });
            if (opening) ensureSummary(classroom, { refresh: true });
        },
        [ensureSummary, chooseRow, hasPane, shownId],
    );
    // Stream entries open their assignment on［授業］: an active one as the open
    // row, an archived one in the expanded archived section (its［復元］).
    const streamEvents = tab === 'stream' ? buildStreamEvents(classrooms, archivedClassrooms) : [];
    // The stream's cards (#1960): today's assignment and the deadlines.
    const current = tab === 'stream' ? boardToday : null;
    const currentId = current ? current.classroom.classroomId : null;
    const suggested =
        tab === 'stream' && !current && today.onMakeToday
            ? suggestFirstAssignment(group, classrooms, Date.now(), { numberOf: timeNumbers })
            : null;
    // 続きの週（授業日から 5 日以上）: 次の時間へ 1 回で進める（EPIC #5480 の A6・A7）。
    const next =
        current && today.onMakeToday
            ? nextLessonFrom(group, classrooms, current, Date.now(), {
                  numberOf: timeNumbers,
                  unitOf: standardUnitNames(classrooms, standardIndex),
              })
            : null;
    const cardId = suggested ? suggested.classroomId : currentId;
    // Left open until another day (the PC sleeps until the next lesson): coming back to the page draws the board
    // again, and the counts of who entered that day are read again (#5489). The day goes on only while the page is
    // seen, because nothing is read while it is hidden.
    const pageVisible = useDocumentVisible();
    const dayRef = useRef(null);
    if (pageVisible || !dayRef.current) dayRef.current = localDateKey(Date.now());
    const dayKey = dayRef.current;
    const handleChooseOther = useCallback(() => setTab('classwork'), [setTab]);
    const check = tab === 'stream' ? classCheckSummary(group, classrooms, archivedClassrooms) : null;
    // 返却は［メンバー］で行う（クラス一覧の「確認が必要な課題」と同じ行き先）。
    const handleOpenUnreturned = useCallback(
        (classroomId) => onSelectClassroom(classroomId, { tab: 'members' }),
        [onSelectClassroom],
    );
    useEffect(() => {
        if (current) ensureSummary(current.classroom, { refresh: true });
        // Only when the current assignment or the day changes (or the stream is shown again), not on every render.
    }, [currentId, dayKey, ensureSummary]);
    // Back from［⚙ クラスの設定］(the board stayed while they were shown): a new class size or
    // joins in the meantime are not in the counts shown, so the open row and the stream card
    // are read again (#3584).
    const settingsShownRef = useRef(showSettings);
    useEffect(() => {
        const wasShown = settingsShownRef.current;
        settingsShownRef.current = showSettings;
        if (!wasShown || showSettings) return;
        const open = hasPane ? tab === 'classwork' && shown : openRow;
        if (open) ensureSummary(open, { refresh: true });
        if (current && current.classroom.classroomId !== openId) {
            ensureSummary(current.classroom, { refresh: true });
        }
        // Only when the settings close.
    }, [showSettings]);
    // ［⛶ 全画面で映す］opens the assignment on its［⛶ 映す］screen (join code + seats + counts,
    // #1961): the same screen as the assignment detail's, not a join-code-only one.
    // It becomes the chosen one, so after closing the screen［授業］does not show the join code of another (D3).
    const handleProjectCurrent = useCallback(
        (classroom) => {
            chooseRow(classroom.classroomId);
            onSelectClassroom(classroom.classroomId, { project: true });
        },
        [chooseRow, onSelectClassroom],
    );
    const [scrollTargetId, setScrollTargetId] = useState(null);
    // A row in a closed「これからの課題」is not drawn, so it could not be brought into view.
    const revealRow = useCallback(
        (id) => {
            const closed = sections.find((s) => s.later.some((c) => c.classroomId === id));
            if (closed) setClosedLater((prev) => ({ ...prev, [closed.topic || '']: false }));
            setScrollTargetId(`classroom-board-row-${id}`);
        },
        [sections],
    );
    const handleOpenStreamEvent = useCallback(
        (event) => {
            const target = event.classroom;
            setTab('classwork');
            if (event.archived) {
                setShowArchived(true);
                setScrollTargetId(`classroom-board-archived-row-${target.classroomId}`);
            } else {
                revealRow(target.classroomId);
                if (hasPane) chooseRow(target.classroomId);
                else if (openId !== target.classroomId) handleToggleRow(target);
            }
        },
        [setTab, openId, handleToggleRow, revealRow, chooseRow, hasPane],
    );
    // 作れた・もうあったなら、授業の一覧に戻って知らせ、作った中のいちばん前の時間の行を開く（#6000）。
    // 1 つも作れなければ画面とエラーを残す。
    // Also when it ended while hidden: before the paint, so the screen of the choices is not shown first.
    useLayoutEffect(() => {
        if (!lastStandard || lastStandard.groupId !== group.groupId) return;
        const { made = 0, found = 0, firstId, late, skipped = 0 } = lastStandard;
        if (made + found === 0) return;
        tellStandard();
        setStandardCreated(made);
        setStandardSkipped(made > 0 ? skipped + found : found);
        if (late) return;
        setShowStandard(false);
        const first = firstId && classrooms.find((c) => c.classroomId === firstId);
        if (first) handleOpenStreamEvent({ classroom: first });
        else setTab('classwork');
    }, [lastStandard, group.groupId, tellStandard, setTab]);
    const handleOpenRetentionEntry = useCallback(
        (entry) => handleOpenStreamEvent({ classroom: entry.classroom, archived: entry.archived }),
        [handleOpenStreamEvent],
    );
    useEffect(() => {
        if (!scrollTargetId) return;
        const el = document.querySelector(`[data-testid="${scrollTargetId}"]`);
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
        setScrollTargetId(null);
    }, [scrollTargetId]);
    // Once on mount: tell the parent that the row was opened (so the next visit from elsewhere does not open it
    // again), and on a narrow window bring it into view.
    useEffect(() => {
        if (initialOpenId && onInitialOpenUsed) onInitialOpenUsed();
        if (openRow && initialOpenId) setScrollTargetId(`classroom-board-row-${openId}`);
        // Mount only, not again when the props change.
    }, []);
    // On a narrow window, the row that was already open on mount is read when［授業］is first shown, not on the
    // stream (B10). After a hide (#3254) the counts already read are used as they are.
    const unreadRowRef = useRef(openRow ? { id: openId, refresh: !!initialOpenId || !!(kept && kept.isLeft) } : null);
    useEffect(() => {
        const unread = unreadRowRef.current;
        if (tab !== 'classwork' || !unread) return;
        unreadRowRef.current = null;
        if (openId === unread.id) ensureSummary(openRow, { refresh: unread.refresh });
        // Only when the tab changes: a row pressed later is read by the press.
    }, [tab]);
    // The one on the right is read when it comes there, and when［授業］is opened again (D3・D4).
    // Back from the editor (#3254), the counts already read are used as they are.
    const isPaneTab = hasPane && tab === 'classwork';
    const isShownAgainRef = useRef(!!kept && !kept.isLeft && !initialOpenId);
    useEffect(() => {
        if (isPaneTab) ensureSummary(shown, { refresh: !isShownAgainRef.current });
        isShownAgainRef.current = false;
    }, [isPaneTab, shownId, dayKey, ensureSummary]);
    // The window crossed the width of one column (D7): what is on the right becomes the open row, also when it
    // was shown by itself; a row that was closed comes back on the right.
    const wasOneColumnRef = useRef(isOneColumn);
    useLayoutEffect(() => {
        if (wasOneColumnRef.current === isOneColumn) return;
        wasOneColumnRef.current = isOneColumn;
        if (!isOneColumn) setChosen((prev) => ({ ...prev, folded: false }));
        else if (tab === 'classwork' && shownId) {
            chooseRow(shownId);
            setScrollTargetId(`classroom-board-row-${shownId}`);
        }
    }, [isOneColumn]);
    const handleRenameTopic = useCallback(
        (name, to) => onUpdateGroupTopics(group.groupId, { action: 'rename', name, to }),
        [onUpdateGroupTopics, group.groupId],
    );
    const handleRemoveTopic = useCallback(
        (name) => onUpdateGroupTopics(group.groupId, { action: 'remove', name }),
        [onUpdateGroupTopics, group.groupId],
    );

    // ［いまの様子］と［授業］の「いま N 人」（#2989）: どちらかのタブを開いたときに読み、
    // ［いまの様子］を開いている間（タブが見えている間）は 30 秒ごとに読み直す。
    // 読めなかったときは前に読んだ値を残す（［いまの様子］は読めなかったことを 1 行で出す）。
    // `readFor` は読んだときのタブ。［授業］で読んだときだけ、下で行の数も読む（#3849）。
    const [presence, setPresence] = useState({ seats: null, failed: false, readFor: null });
    const presenceTab = onLoadGroupPresence && (tab === 'now' || tab === 'classwork') ? tab : null;
    useEffect(() => {
        let cancelled = false;
        let timer = null;
        const read = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            Promise.resolve(onLoadGroupPresence(group.groupId))
                .then((seats) => {
                    if (cancelled) return;
                    setPresence((prev) =>
                        seats
                            ? { seats, failed: false, readFor: presenceTab }
                            : { seats: prev.seats, failed: true, readFor: presenceTab },
                    );
                })
                .catch(() => {
                    if (!cancelled)
                        setPresence((prev) => ({ seats: prev.seats, failed: true, readFor: presenceTab }));
                });
        };
        if (presenceTab) {
            read();
            if (presenceTab === 'now') timer = setInterval(read, PRESENCE_REFRESH_MS);
        }
        return () => {
            cancelled = true;
            if (timer) clearInterval(timer);
        };
    }, [presenceTab, onLoadGroupPresence, group.groupId, dayKey]);
    const nowCounts = nowCountsByAssignment(presence.seats);
    // ［授業］を開いた・読み直したとき（presence を読んだとき）、生徒がいる課題の行の数を読む（#3849）:
    // 今日の課題と、いま開いている生徒がいる課題を、合わせて BOARD_SUMMARY_MAX 件まで。
    // 一覧のほかの行は、これまでどおり開いたときに読む。［いまの様子］の 30 秒ごとの読み直しでは読まない。
    useEffect(() => {
        // 右に 1 件を出す広い画面では、その 1 件だけを読む（上）。行に出す「いま N 人」は presence の値。
        if (hasPane || presence.readFor !== 'classwork' || tab !== 'classwork') return;
        boardSummaryTargets(classrooms, presence.seats, boardToday ? boardToday.classroom : null).forEach(
            (classroom) => ensureSummary(classroom, { refresh: true }),
        );
        // Only when a presence read lands, not on every render.
    }, [presence]);
    const handleOpenSeat = useCallback(
        (classroomId, seatNumber) => onSelectClassroom(classroomId, { seatNumber }),
        [onSelectClassroom],
    );

    // 📌 で今日の課題を決める・外す（#2989）。決めるときは、授業日と配信も一緒に変わり、並んだ行の小さな印を
    // まちがえて押しやすいので、1 回だけ確かめる（EPIC #5480 の A14）。外すときは印だけなので確かめない。
    const [pinToast, setPinToast] = useState(null);
    const [pinTarget, setPinTarget] = useState(null);
    // ここで 📌 を押して決めた課題。配信の様子を、タブを移らなくても分かるように［授業］にも出す。
    const [pinnedHereId, setPinnedHereId] = useState(null);
    useEffect(() => setPinnedHereId(null), [tab]);
    const handleTogglePin = useCallback(
        async (classroom) => {
            if (pinnedId !== classroom.classroomId) {
                setPinTarget(classroom);
                return;
            }
            const saved = await onUpdateGroup(group.groupId, { todayAssignmentId: null });
            if (saved) setPinToast(intl.formatMessage(pinMessages.unpinned));
        },
        [onUpdateGroup, group.groupId, pinnedId, intl],
    );
    const handleCancelPin = useCallback(() => setPinTarget(null), []);
    const { onMakeToday } = today;
    const handleConfirmPin = useCallback(async () => {
        const saved = await onMakeToday(pinTarget);
        setPinTarget(null);
        if (!saved) return;
        setPinnedHereId(pinTarget.classroomId);
        setPinToast(
            intl.formatMessage(pinMessages.pinned, { name: pinTarget.assignmentName || pinTarget.className }),
        );
    }, [onMakeToday, pinTarget, intl]);
    const handleClosePinToast = useCallback(() => setPinToast(null), []);

    // 画面遷移サブビュー（#1108）: 作成/再利用/共有/合言葉/カタログ。開いている間は
    // 上部アクションバーを隠し、パンくずに現在地を出す。「課題一覧」で元に戻る。
    const subView = showInlineCreate
        ? 'create'
        : showStandard
          ? 'standard'
          : showReuse
            ? 'reuse'
            : shared && shared.shareTarget
              ? 'share'
              : shared && shared.showPasscodeImport
                ? 'passcode'
                : shared && shared.showCatalog
                  ? 'catalog'
                  : null;
    // ［キャンセル］・✕ で閉じたら、開いたメニューのボタンへフォーカスを戻す（#5482）。
    // 決める方のボタン（作成・取り込みなど）とパンくずでは動かさない。
    const returnFocusTo = useReturnFocus(!!subView);
    const handleCancelInlineCreate = useCallback(() => {
        returnFocusTo(CREATE_MENU_TEST_ID);
        handleToggleInlineCreate();
    }, [returnFocusTo, handleToggleInlineCreate]);
    const handleCancelReuse = useCallback(() => {
        returnFocusTo(CREATE_MENU_TEST_ID);
        handleToggleReuse();
    }, [returnFocusTo, handleToggleReuse]);
    const handleCancelStandard = useCallback(() => {
        returnFocusTo(CREATE_MENU_TEST_ID);
        handleCloseStandard();
    }, [returnFocusTo, handleCloseStandard]);
    const handleCancelShare = useCallback(() => {
        returnFocusTo(rowMenuTestId(shared.shareTarget.classroomId));
        shared.handleCloseShareForm();
    }, [returnFocusTo, shared]);
    const handleCancelPasscodeImport = useCallback(() => {
        returnFocusTo(CREATE_MENU_TEST_ID);
        shared.handleClosePasscodeImport();
    }, [returnFocusTo, shared]);
    const handleCancelCatalog = useCallback(() => {
        returnFocusTo(CREATE_MENU_TEST_ID);
        shared.handleCloseCatalog();
    }, [returnFocusTo, shared]);
    // 各 id の descriptor は元の使用箇所と一致させる（react-intl は同一 id で
    // defaultMessage/description の不一致を許さない）。
    const subViewMessages = {
        create: {
            defaultMessage: 'Create an assignment',
            description: 'Button on the board to create a new assignment',
            id: 'gui.classroom.board.create',
        },
        standard: standardMessages.crumb,
        reuse: {
            defaultMessage: 'Reuse an assignment',
            description: 'Button on the board to reuse (duplicate) an existing assignment',
            id: 'gui.classroom.board.reuse',
        },
        share: {
            defaultMessage: 'Share this assignment',
            description: 'Share step title',
            id: 'gui.classroom.shared.shareStepTitle',
        },
        passcode: {
            defaultMessage: 'Import by passcode',
            description: 'Passcode import step title',
            id: 'gui.classroom.shared.passcodeImportTitle',
        },
        catalog: {
            defaultMessage: 'みんなの課題',
            description: 'Breadcrumb of the shared assignment catalog (list and detail)',
            id: 'gui.classroom.shared.catalogCrumb',
        },
    };
    const lastImportedId = shared && shared.lastImported ? shared.lastImported.classroomId : null;
    const handleOpenImported = useCallback(() => {
        if (lastImportedId) onSelectClassroom(lastImportedId);
    }, [onSelectClassroom, lastImportedId]);
    const handleDismissImported = shared && shared.handleDismissImported;
    const handleCloseImportToast = useCallback(() => {
        if (handleDismissImported) handleDismissImported();
    }, [handleDismissImported]);
    // After an import the board goes back to［授業］, where the imported assignment is
    // listed (docs/classroom/ui-ux.md 「取り込んだあと」・#3011).
    const lastImported = shared ? shared.lastImported : null;
    useEffect(() => {
        if (lastImported) setTab('classwork');
        // Only when a new import arrives, not when setTab changes.
    }, [lastImported]);
    const handleBoardHome = useCallback(() => {
        resetSubViewForms();
        setShowInlineCreate(false);
        setShowStandard(false);
        setShowReuse(false);
        if (shared) {
            if (shared.shareTarget) shared.handleCloseShareForm();
            if (shared.showPasscodeImport) shared.handleClosePasscodeImport();
            if (shared.showCatalog) shared.handleCloseCatalog();
        }
    }, [shared, resetSubViewForms]);

    // The class tabs and［⚙ クラスの設定］are drawn by the modal, in the header (#5832). It is told
    // which screen is open here, and moves with `navRef`.
    const settingsShown = showSettings && !!onUpdateGroup;
    const place = settingsShown ? 'settings' : subView;
    useLayoutEffect(() => {
        if (onPlaceChange) onPlaceChange({ place });
    }, [onPlaceChange, place]);
    // The row of the one on the right is brought into sight when it changes or the list is shown again (D6);
    // not when the teacher closes「これからの課題」or scrolls.
    const isPaneDrawn = isPaneTab && !place;
    useEffect(() => {
        if (isPaneDrawn) revealRow(shownId);
    }, [isPaneDrawn, shownId]);
    useImperativeHandle(
        navRef,
        () => ({
            openSettings: handleOpenSettings,
            // A tab closes the open screen (the settings, create, share…) and goes to its first screen.
            // ［採点］ opens the grading screen (another phase); the other tabs stay on this board.
            selectTab: (nextTab) => {
                if (subView) handleBoardHome();
                handleCloseSettings();
                if (nextTab !== 'grading') setTab(nextTab);
                else if (onShowGrading) onShowGrading(group);
            },
        }),
        [subView, handleBoardHome, handleCloseSettings, handleOpenSettings, setTab, onShowGrading, group],
    );

    // The header path (#1956 Q2): 「クラス管理 › クラス名」. In a sub view the class
    // name goes back to the board (the testid ...-assignments is kept from the old path).
    const topCrumb = {
        disabled: classWorkRunning,
        label: intl.formatMessage(breadcrumbMessages.top),
        onClick: onShowClassList,
        testId: 'classroom-breadcrumb-class-list',
    };
    const classPlace = classCrumb(group, intl);
    const classCrumbLink = {
        ...classPlace,
        disabled: classWorkRunning,
        onClick: showSettings ? handleCloseSettings : handleBoardHome,
        testId: 'classroom-breadcrumb-assignments',
    };

    if (settingsShown) {
        return (
            <TeacherScreen
                breadcrumbs={[topCrumb, classCrumbLink, { label: intl.formatMessage(classTabMessages.settings) }]}
                className={`${styles.classList} ${styles.classSettingsScreen}`}
                error={error}
                errorTitle={errorTitle}
                tabs={tabs}
                testId="classroom-board-settings-view"
            >
                <TeacherSubView
                    closeDisabled={classWorkRunning}
                    closeLabel={intl.formatMessage(closeRowMessages.backToClass)}
                    title={intl.formatMessage(classTabMessages.settings)}
                    onClose={handleCloseSettings}
                >
                    <ClassSettingsForm
                        group={group}
                        isLoading={isLoading || classWorkRunning}
                        onCancel={handleCloseSettings}
                        onUpdateGroup={handleUpdateGroupInClass}
                        screenMemory={screenMemory}
                    />
                </TeacherSubView>
            </TeacherScreen>
        );
    }

    const renderDetail = (classroom) => (
        <AssignmentDetail
            classroom={classroom}
            downloadingId={downloadingId}
            downloadProgress={downloadProgress}
            inPane={hasPane}
            isCurrent={boardCurrentId === classroom.classroomId}
            isLoading={isLoading}
            nowCount={nowCounts[classroom.classroomId] || 0}
            summary={summaries[classroom.classroomId]}
            onDownloadAssignment={handleDownloadAssignment}
            onSelectClassroom={onSelectClassroom}
            onShowFullscreen={handleProjectCurrent}
            onShowGrading={onShowAssignmentGrading}
        />
    );

    // 課題の行（今日・過ぎた課題と「これからの課題」の両方で使う）。
    const renderRow = (classroom) => (
        <AssignmentRow
            key={classroom.classroomId}
            classroom={classroom}
            isLoading={isLoading}
            isOpen={openId === classroom.classroomId}
            isSelected={shownId === classroom.classroomId}
            isCurrent={boardCurrentId === classroom.classroomId}
            isToday={pinnedId === classroom.classroomId}
            nowCount={nowCounts[classroom.classroomId] || 0}
            summary={summaries[classroom.classroomId]}
            topics={topics}
            paneId={hasPane ? PANE_ID : null}
            onShare={shared ? shared.handleOpenShareFor : null}
            onToggle={handleToggleRow}
            onTogglePin={onUpdateGroup && onMakeToday ? handleTogglePin : null}
            onUpdateAssignmentMeta={onUpdateAssignmentMeta}
            standardNumber={standardMarks[classroom.classroomId]}
        >
            {openId === classroom.classroomId ? renderDetail(classroom) : null}
        </AssignmentRow>
    );

    const renderStream = () => {
        // クラスの札（Q8・Q5・#6001）: クラスの色の線と、名前・年度・セクション・人数。
        const classCard = (
            <div
                className={styles.streamClass}
                data-testid="classroom-board-stream-band"
                style={{
                    borderLeftColor: classColorFor(
                        group.groupId,
                        allGroups && allGroups.length ? allGroups : [group],
                    ),
                }}
            >
                <span className={styles.streamBandName}>{group.name}</span>
                <span className={styles.streamBandLine}>
                    {joinMeta(
                        intl,
                        [
                            yearSectionLine(intl, group),
                            typeof group.studentCount === 'number'
                                ? intl.formatMessage(
                                      {
                                          defaultMessage: '{count, plural, one {# student} other {# students}}',
                                          description: 'Student count (seat numbers) on a class card',
                                          id: 'gui.classroom.classList.studentCount',
                                      },
                                      { count: group.studentCount },
                                  )
                                : null,
                        ].filter(Boolean),
                    )}
                </span>
            </div>
        );
        const checkCard = (
            <ClassCheckCard
                // 一覧を読めなかったときは、数が分からないので「ありません」と言わない。
                check={classroomsLoaded && !classroomsListed ? { ...check, hasUnknown: true } : check}
                loading={!classroomsLoaded}
                standardNumbers={standardMarks}
                onOpenExpiring={handleOpenRetentionEntry}
                onOpenUnreturned={handleOpenUnreturned}
            />
        );
        const todayCard = (
            <TodayAssignmentCard
                current={current}
                emptyReason={
                    !current && currentEmptyReason(classrooms, Date.now()) === 'expired' ? 'expired' : 'none'
                }
                group={group}
                isLoading={isLoading}
                loading={!classroomsLoaded}
                next={next}
                nextNumber={next && next.classroom ? standardMarks[next.classroom.classroomId] : null}
                standardNumber={cardId ? standardMarks[cardId] : null}
                suggested={suggested}
                summary={current ? summaries[currentId] : null}
                today={today}
                onChooseOther={handleChooseOther}
                onChooseStandard={onCreateFromStandard ? handleOpenStandardFromStream : null}
                onOpen={onSelectClassroom}
                onShowFullscreen={handleProjectCurrent}
            />
        );
        // R6 exception: no main action here, so only this frame scrolls when the class has many entries.
        const record = (
            <div className={classNames(styles.boardList, styles.streamRecord)} data-testid="classroom-board-stream">
                {!classroomsLoaded && streamEvents.length === 0 ? (
                    <BoardLoading status testId="classroom-board-stream-loading" />
                ) : streamEvents.length === 0 ? (
                    <div className={styles.boardEmptyBox}>
                        <p className={styles.boardEmpty} data-testid="classroom-board-stream-empty">
                            <FormattedMessage
                                defaultMessage="Nothing here yet. Assignments you create are listed here."
                                description="Empty state of the stream tab of a class"
                                id="gui.classroom.board.streamEmpty"
                            />
                        </p>
                        {onCreateFromStandard ? (
                            <EmptyStandardHint
                                isLoading={isLoading}
                                testId="classroom-board-stream-empty-standard"
                                onOpen={handleOpenStandardFromStream}
                            />
                        ) : null}
                    </div>
                ) : (
                    <ul className={styles.streamItems}>
                        {streamEvents.map((event) => (
                            <StreamItem key={event.key} event={event} onOpen={handleOpenStreamEvent} />
                        ))}
                    </ul>
                )}
            </div>
        );
        // The order of the elements is the order on the screen, so the keyboard moves in it too.
        return isOneColumn ? (
            <div className={styles.streamOneColumn}>
                {todayCard}
                {classCard}
                {checkCard}
                {record}
            </div>
        ) : (
            <div className={styles.listDetail}>
                <div className={styles.streamSide}>
                    {classCard}
                    {checkCard}
                </div>
                <div className={styles.streamMain}>
                    {todayCard}
                    {record}
                </div>
            </div>
        );
    };

    // R2: 主ボタンは［＋ 作成 ▾］1 つ。作り方は毎回選んでもらう（先生ごとに
    // 使う作り方が違うため決め打ちしない）。まれな一括 DL は⋮へ。
    const renderHeader = () => (
        <div className={styles.boardHeader}>
            <BoardMenu
                buttonClassName={styles.primaryButton}
                disabled={isLoading}
                label={
                    <FormattedMessage
                        defaultMessage="+ Create ▾"
                        description="Create menu button on the classwork tab (Google Classroom style)"
                        id="gui.classroom.board.createMenu"
                    />
                }
                testId={CREATE_MENU_TEST_ID}
            >
                {(close) => (
                    <React.Fragment>
                        <BoardMenuItem
                            close={close}
                            testId="classroom-board-create"
                            onSelect={handleToggleInlineCreate}
                        >
                            <span aria-hidden="true" className={styles.boardMenuIcon}>
                                {'✎'}
                            </span>
                            <FormattedMessage
                                defaultMessage="Assignment"
                                description="Create menu item: a new assignment"
                                id="gui.classroom.board.createAssignmentItem"
                            />
                        </BoardMenuItem>
                        <BoardMenuItem
                            close={close}
                            testId="classroom-board-create-lesson"
                            onSelect={handleOpenLessonCreate}
                        >
                            <span aria-hidden="true" className={styles.boardMenuIcon}>
                                {'★'}
                            </span>
                            <FormattedMessage
                                defaultMessage="Lesson"
                                description="Create menu item: a new assignment with a lesson (the lesson panel opens)"
                                id="gui.classroom.board.createLessonItem"
                            />
                        </BoardMenuItem>
                        {onCreateFromStandard ? (
                            <BoardMenuItem
                                close={close}
                                testId="classroom-board-create-standard"
                                onSelect={handleOpenStandard}
                            >
                                <span aria-hidden="true" className={styles.boardMenuIcon}>
                                    {'📘'}
                                </span>
                                {intl.formatMessage(standardMessages.crumb)}
                            </BoardMenuItem>
                        ) : null}
                        <BoardMenuItem close={close} testId="classroom-board-reuse" onSelect={handleToggleReuse}>
                            <span aria-hidden="true" className={styles.boardMenuIcon}>
                                {'⇄'}
                            </span>
                            <FormattedMessage
                                defaultMessage="Reuse an assignment"
                                description="Button on the board to reuse (duplicate) an existing assignment"
                                id="gui.classroom.board.reuse"
                            />
                        </BoardMenuItem>
                        {shared ? (
                            <BoardMenuItem
                                close={close}
                                testId="classroom-board-shared-catalog"
                                onSelect={shared.handleOpenCatalog}
                            >
                                <span aria-hidden="true" className={styles.boardMenuIcon}>
                                    {'⌕'}
                                </span>
                                <FormattedMessage
                                    defaultMessage="Find in みんなの課題"
                                    description="Button that opens the shared assignment catalog"
                                    id="gui.classroom.shared.openCatalog"
                                />
                            </BoardMenuItem>
                        ) : null}
                        {shared ? (
                            <BoardMenuItem
                                close={close}
                                testId="classroom-board-passcode-import"
                                onSelect={shared.handleOpenPasscodeImport}
                            >
                                <span aria-hidden="true" className={styles.boardMenuIcon}>
                                    {'#'}
                                </span>
                                <FormattedMessage
                                    defaultMessage="Import by passcode"
                                    description="Button that opens the passcode import step"
                                    id="gui.classroom.shared.passcodeImport"
                                />
                            </BoardMenuItem>
                        ) : null}
                        {/* 作り方｜トピック を線で 2 つに分ける（Q8・#1960）。 */}
                        <hr className={styles.boardMenuSeparator} />
                        <BoardMenuItem
                            close={close}
                            testId="classroom-board-create-topic"
                            onSelect={handleOpenTopicDialog}
                        >
                            <span aria-hidden="true" className={styles.boardMenuIcon}>
                                {'≡'}
                            </span>
                            <FormattedMessage
                                defaultMessage="Topic"
                                description="Label of the topic selector on an assignment row"
                                id="gui.classroom.board.topicLabel"
                            />
                        </BoardMenuItem>
                    </React.Fragment>
                )}
            </BoardMenu>
            {hasPane ? (
                // 行の授業日の見出し（R1）。行の中の見えないラベルと重ねて読まない。
                <span aria-hidden="true" className={styles.boardHeaderDate}>
                    <FormattedMessage
                        defaultMessage="Lesson date"
                        description="Label of the lesson date on an assignment row"
                        id="gui.classroom.board.lessonDateLabel"
                    />
                </span>
            ) : null}
            {onDownloadClassAll ? (
                <div className={styles.boardHeaderEnd}>
                    <BoardMenu
                        alignRight
                        ariaLabel={intl.formatMessage({
                            defaultMessage: 'More',
                            description: 'Accessible name of the ⋮ menu on the classwork tab',
                            id: 'gui.classroom.board.moreMenu',
                        })}
                        buttonClassName={styles.boardKebab}
                        label="⋮"
                        testId="classroom-board-more-menu"
                    >
                        {(close) => (
                            <BoardMenuItem
                                close={close}
                                disabled={isLoading || !!downloadProgress}
                                testId="classroom-board-download-class"
                                onSelect={handleDownloadClassAll}
                            >
                                {downloadProgress ? (
                                    `${downloadProgress.current}/${downloadProgress.total}`
                                ) : (
                                    <FormattedMessage
                                        defaultMessage="Download all submissions"
                                        description="Button that downloads every assignment's submissions as one zip"
                                        id="gui.classroom.board.downloadClass"
                                    />
                                )}
                            </BoardMenuItem>
                        )}
                    </BoardMenu>
                </div>
            ) : null}
        </div>
    );

    // R6: only this list frame scrolls (its length follows the number of
    // assignments); the tabs and［＋ 作成 ▾］stay visible above it, and the
    // legend stays visible below it, outside the frame (#3582).
    const renderList = () => (
        <>
            <div className={styles.boardList} data-testid="classroom-board-list">
                {/* No assignment yet (#3430): a class with only topics has empty topic sections,
                and is still empty. */}
                {!classroomsLoaded && classrooms.length === 0 ? (
                    <BoardLoading status testId="classroom-board-list-loading" />
                ) : classrooms.length === 0 ? (
                    <div className={styles.boardEmptyBox}>
                        <p className={styles.boardEmpty} data-testid="classroom-board-empty">
                            <FormattedMessage
                                defaultMessage={'No assignments yet. Choose "+ Create" → "Assignment" to add one.'}
                                description="Empty state of the assignment board"
                                id="gui.classroom.board.empty"
                            />
                        </p>
                        {onCreateFromStandard ? (
                            <EmptyStandardHint
                                isLoading={isLoading}
                                testId="classroom-board-empty-standard"
                                onOpen={handleOpenStandard}
                            />
                        ) : null}
                    </div>
                ) : null}
                {sections.map((section) => (
                    <div
                        key={section.topic || '__none__'}
                        className={styles.boardSection}
                        data-testid={`classroom-board-section-${section.topic || 'none'}`}
                    >
                        <TopicHeading
                            isLoading={isLoading}
                            standard={isStandardTopicSection(section)}
                            topic={section.topic}
                            onRemove={handleRemoveTopic}
                            onRename={handleRenameTopic}
                        />
                        {section.current.length > 0 ? (
                            <ul className={styles.boardRows}>{section.current.map(renderRow)}</ul>
                        ) : null}
                        {section.later.length > 0 ? (
                            <LaterHeading
                                count={section.later.length}
                                isOpen={!closedLater[section.topic || '']}
                                topicKey={section.topic || ''}
                                onToggle={handleToggleLater}
                            />
                        ) : null}
                        {section.later.length > 0 && !closedLater[section.topic || ''] ? (
                            <ul
                                className={styles.boardRows}
                                data-testid={`classroom-board-later-list-${section.topic || 'none'}`}
                            >
                                {section.later.map(renderRow)}
                            </ul>
                        ) : null}
                    </div>
                ))}
                {archivedRows.length > 0 ? (
                    <div className={styles.boardSection} data-testid="classroom-board-archived-section">
                        <button
                            className={styles.archivedToggle}
                            data-testid="classroom-board-archived-toggle"
                            type="button"
                            onClick={handleToggleArchived}
                        >
                            {showArchived ? '▼ ' : '▶ '}
                            {intl.formatMessage(
                                {
                                    defaultMessage: 'Archived assignments ({count})',
                                    description: 'Toggle of the archived assignments section on the board',
                                    id: 'gui.classroom.board.archivedToggle',
                                },
                                { count: archivedRows.length },
                            )}
                        </button>
                        {showArchived ? (
                            <ul className={styles.boardRows} data-testid="classroom-board-archived-list">
                                {archivedRows.map((classroom) => (
                                    <li
                                        key={classroom.classroomId}
                                        className={styles.boardRow}
                                        data-testid={`classroom-board-archived-row-${classroom.classroomId}`}
                                    >
                                        <span className={styles.boardRowMain}>
                                            <span className={styles.boardRowName}>
                                                {classroom.assignmentName || classroom.className}
                                            </span>
                                            <span className={styles.boardRowCode}>
                                                {classroom.expiresAt
                                                    ? intl.formatMessage(
                                                          {
                                                              defaultMessage: 'Kept until {date}',
                                                              description:
                                                                  'Retention deadline shown on an archived assignment row',
                                                              id: 'gui.classroom.board.archivedExpires',
                                                          },
                                                          {
                                                              date: formatRetentionDate(intl, classroom.expiresAt),
                                                          },
                                                      )
                                                    : null}
                                            </span>
                                        </span>
                                        <button
                                            className={styles.reuseRowCopy}
                                            data-classroom-id={classroom.classroomId}
                                            data-testid={`classroom-board-restore-${classroom.classroomId}`}
                                            disabled={isLoading}
                                            type="button"
                                            onClick={handleRestore}
                                        >
                                            <FormattedMessage
                                                defaultMessage="Restore"
                                                description="Button that restores an archived assignment"
                                                id="gui.classroom.board.restore"
                                            />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </div>
                ) : null}
            </div>
            {sections.length > 0 && (onUpdateGroup || onLoadGroupPresence) ? (
                // R5: 📌 と「いま N 人」の意味を一覧の下に書く（#2989）。枠の外に置き、
                // 一覧がスクロールしても見えたままにする（#3582）。
                <p className={styles.boardLegend} data-testid="classroom-board-legend">
                    {onUpdateGroup ? (
                        <span>
                            <FormattedMessage {...pinMessages.legendPin} />
                        </span>
                    ) : null}
                    {onLoadGroupPresence ? (
                        <span>
                            <FormattedMessage {...pinMessages.legendNow} />
                        </span>
                    ) : null}
                </p>
            ) : null}
        </>
    );

    const renderPane = () => (
        <div
            aria-labelledby={PANE_TITLE_ID}
            className={classNames(styles.listDetailBody, styles.boardPane)}
            data-testid="classroom-board-pane"
            id={PANE_ID}
            key={shownId}
            role="region"
        >
            <div className={styles.boardPaneHeading}>
                <h3
                    className={styles.boardPaneTitle}
                    data-testid="classroom-board-pane-title"
                    id={PANE_TITLE_ID}
                    ref={paneTitleRef}
                    tabIndex={-1}
                    onKeyDown={handlePaneTitleKeyDown}
                >
                    {shown.assignmentName || shown.className}
                </h3>
                {boardCurrentId === shownId ? (
                    <span className={styles.boardRowCurrentMark} data-testid="classroom-board-pane-current-mark">
                        <FormattedMessage {...todayMessages.title} />
                    </span>
                ) : null}
                {/* 行の「共有おすすめ」は縮むので、全文をここで読めるようにする（#6058）。 */}
                {shown.recommendedForSharing ? (
                    <span
                        className={styles.boardRowShareSuggested}
                        data-testid="classroom-board-pane-share-suggested"
                    >
                        <FormattedMessage {...shareSuggestedMessage} />
                    </span>
                ) : null}
            </div>
            {renderDetail(shown)}
        </div>
    );

    return (
        <TeacherScreen
            breadcrumbs={
                subView
                    ? [topCrumb, classCrumbLink, { label: intl.formatMessage(subViewMessages[subView]) }]
                    : [topCrumb, classPlace]
            }
            className={classNames(styles.boardScreen, tabs && subView && styles.boardScreenUnderTabs)}
            tabs={tabs}
            testId="classroom-board"
        >
            {!subView && tab === 'classwork' && !hasPane ? renderHeader() : null}
            {!subView && tab === 'stream' ? renderStream() : null}
            {showTopicDialog ? (
                <TopicAddDialog isLoading={isLoading} onAdd={handleAddTopic} onCancel={handleCloseTopicDialog} />
            ) : null}
            <ErrorDisplay error={error} errorTitle={errorTitle} />
            {!subView && tab === 'classwork' && pinnedHereId && boardCurrentId === pinnedHereId ? (
                <TodayPostStatus classroom={boardToday.classroom} disabled={isLoading} group={group} today={today} />
            ) : null}
            {pinTarget ? (
                <ClassroomConfirmDialog
                    cancelLabel={
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel posting and go back"
                            id="gui.classroom.postAssignment.cancel"
                        />
                    }
                    cancelTestId="classroom-board-pin-confirm-cancel"
                    confirmLabel={<FormattedMessage {...makeTodayMessage(today, group, pinTarget)} />}
                    confirmTestId="classroom-board-pin-confirm-ok"
                    isLoading={isLoading}
                    testId="classroom-board-pin-confirm"
                    title={
                        <FormattedMessage
                            defaultMessage={'Make "{name}" today\'s assignment?'}
                            description="Question after pressing 📌 on an assignment row"
                            id="gui.classroom.board.pinConfirmTitle"
                            values={{ name: pinTarget.assignmentName || pinTarget.className }}
                        />
                    }
                    onCancel={handleCancelPin}
                    onConfirm={handleConfirmPin}
                >
                    <p>
                        <FormattedMessage
                            defaultMessage="Its lesson date becomes today."
                            description="What 📌 does, in the question before it"
                            id="gui.classroom.board.pinConfirmDate"
                        />
                        <br />
                        {postsWithToday(today, group, pinTarget) ? (
                            <FormattedMessage
                                defaultMessage="It is also posted to Google Classroom."
                                description="What 📌 does, in the question before it: the assignment is posted"
                                id="gui.classroom.board.pinConfirmPost"
                            />
                        ) : usesGoogleClassroom(today.authProvider, group, pinTarget) &&
                          isPostedToGoogle(pinTarget) ? (
                            <FormattedMessage
                                defaultMessage="It is already on Google Classroom, so it is not posted again."
                                description="What 📌 does, in the question before it: the assignment was posted before"
                                id="gui.classroom.board.pinConfirmPosted"
                            />
                        ) : null}
                    </p>
                </ClassroomConfirmDialog>
            ) : null}
            {pinToast ? (
                <ClassroomToast message={pinToast} testId="classroom-board-pin-toast" onClose={handleClosePinToast} />
            ) : null}
            {!subView && tab === 'classwork' && standardCreated + standardSkipped > 0 ? (
                <div className={styles.sharedAlertSuccess} data-testid="classroom-standard-success" role="status">
                    <span className={styles.sharedAlertText}>
                        {standardCreated > 0 ? (
                            <FormattedMessage
                                defaultMessage={
                                    '✓ Created {count, plural, =1 {1 assignment} other {# assignments (in the order of the unit)}}. ' +
                                    '{skipped, plural, =0 {} =1 {1 already created was not created again. } ' +
                                    'other {# already created were not created again. }}' +
                                    'The lesson date is left undecided (on the day of the lesson, set it with ' +
                                    '[Set to today] on the assignment screen). ' +
                                    'The join code is shown on each assignment.'
                                }
                                description="Success alert after creating assignments from the standard assignments (#3036), with the already created hours left out (#3432) and the lesson date left undecided (#3470)"
                                id="gui.classroom.board.standardCreated"
                                values={{ count: standardCreated, skipped: standardSkipped }}
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="✓ {count, plural, one {The assignment you chose is} other {The # assignments you chose are}} already created."
                                description="Alert after pressing create on the standard assignments when everything chosen turned out to be in the class already, so nothing was made (#5416)"
                                id="gui.classroom.board.standardFound"
                                values={{ count: standardSkipped }}
                            />
                        )}
                    </span>
                </div>
            ) : null}
            {shared && shared.lastImported ? (
                // A13: the result of the import is a toast at the bottom left (#3011), with
                // a button that opens the imported assignment. A new import replaces it.
                <ClassroomToast
                    action={
                        shared.lastImported.classroomId
                            ? {
                                  label: (
                                      <FormattedMessage
                                          defaultMessage="Open the assignment"
                                          description="Link in the import success alert that opens the imported assignment"
                                          id="gui.classroom.shared.importedOpen"
                                      />
                                  ),
                                  onClick: handleOpenImported,
                                  testId: 'shared-import-open',
                              }
                            : null
                    }
                    key={`import-${shared.lastImported.classroomId || shared.lastImported.assignmentName}`}
                    message={
                        <FormattedMessage
                            defaultMessage={'Imported "{name}" into this class. A new join code was issued.'}
                            description="Confirmation after importing a shared assignment"
                            id="gui.classroom.shared.imported"
                            values={{ name: shared.lastImported.assignmentName }}
                        />
                    }
                    testId="shared-import-success"
                    onClose={handleCloseImportToast}
                />
            ) : null}
            {shared && shared.shareTarget ? (
                <TeacherShareStep
                    classroom={shared.shareTarget}
                    draft={shared.shareDraft}
                    isLoading={isLoading}
                    lastShared={shared.lastShared}
                    previousProfile={shared.ownAuthorProfile}
                    onCancel={handleCancelShare}
                    onShare={shared.handleShareAssignment}
                />
            ) : shared && shared.showPasscodeImport ? (
                <TeacherPasscodeImport
                    error={shared.passcodeError}
                    group={group}
                    isLoading={isLoading}
                    lookup={shared.passcodeLookup}
                    onCancel={handleCancelPasscodeImport}
                    onImport={shared.handleImportByPasscode}
                    onLookup={shared.handleLookupPasscode}
                    screenMemory={screenMemory}
                />
            ) : shared && shared.showCatalog ? (
                <SharedAssignmentCatalog
                    group={group}
                    isLoading={isLoading}
                    shared={shared}
                    onClose={handleCancelCatalog}
                />
            ) : showStandard ? (
                <TeacherStandardAssignments
                    classrooms={classrooms}
                    groupId={group.groupId}
                    isLoading={isLoading}
                    isMaking={classWorkRunning}
                    lastResult={lastStandard}
                    screenMemory={screenMemory}
                    onCancel={handleCancelStandard}
                    onClearLastResult={clearLastStandard}
                    onCreate={handleCreateFromStandard}
                    onRun={handleRunStandard}
                />
            ) : showInlineCreate ? (
                // 課題を作る（#1108: popover → 画面遷移。フッター キャンセル左/作成右）
                <TeacherSubView
                    as="form"
                    isForm
                    footer={
                        <>
                            <ClassroomButton
                                dataTestId="classroom-board-create-cancel"
                                onClick={handleCancelInlineCreate}
                            >
                                <FormattedMessage
                                    defaultMessage="Cancel"
                                    description="Cancel button of the assignment create screen"
                                    id="gui.classroom.board.createCancel"
                                />
                            </ClassroomButton>
                            <ClassroomButton
                                dataTestId="classroom-board-create-submit"
                                disabled={isLoading || newAssignmentName.trim().length === 0}
                                type="submit"
                                variant="primary"
                            >
                                <FormattedMessage
                                    defaultMessage="Create"
                                    description="Submit button of the assignment create screen"
                                    id="gui.classroom.board.createSubmit"
                                />
                            </ClassroomButton>
                        </>
                    }
                    closeLabel={intl.formatMessage(closeRowMessages.backToAssignments)}
                    testId="classroom-board-create-view"
                    title={
                        createLesson ? (
                            <FormattedMessage
                                defaultMessage="Create a lesson assignment"
                                description="Title of the create screen opened from the create menu's「Lesson」"
                                id="gui.classroom.board.createLessonTitle"
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="Create an assignment"
                                description="Button on the board to create a new assignment"
                                id="gui.classroom.board.create"
                            />
                        )
                    }
                    onClose={handleCancelInlineCreate}
                    onSubmit={handleSubmitInlineCreate}
                >
                    <div className={styles.formGroup}>
                        <label className={styles.label}>
                            <FormattedMessage
                                defaultMessage="Assignment name:"
                                description="Label for the assignment name on the create screen"
                                id="gui.classroom.board.createNameLabel"
                            />
                        </label>
                        <input
                            autoFocus
                            className={styles.input}
                            data-testid="classroom-board-create-name"
                            disabled={isLoading}
                            maxLength={50}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'Assignment name (e.g. Move the cat)',
                                description: 'Placeholder of the assignment name input',
                                id: 'gui.classroom.board.createNamePlaceholder',
                            })}
                            type="text"
                            value={newAssignmentName}
                            onChange={handleNewAssignmentNameChange}
                        />
                    </div>
                </TeacherSubView>
            ) : showReuse ? (
                // 課題を再利用（#1108: popover → 画面遷移。コピーは候補ごと、キャンセル左）
                <TeacherSubView
                    footer={
                        <>
                            <ClassroomButton dataTestId="classroom-board-reuse-cancel" onClick={handleCancelReuse}>
                                <FormattedMessage
                                    defaultMessage="Cancel"
                                    description="Close the reuse picker without copying"
                                    id="gui.classroom.board.reuseCancel"
                                />
                            </ClassroomButton>
                            <span />
                        </>
                    }
                    hint={
                        <FormattedMessage
                            defaultMessage="Copy an existing assignment into this class:"
                            description="Explanation above the reuse picker"
                            id="gui.classroom.board.reuseHint"
                        />
                    }
                    closeLabel={intl.formatMessage(closeRowMessages.backToAssignments)}
                    testId="classroom-board-reuse-view"
                    title={
                        <FormattedMessage
                            defaultMessage="Reuse an assignment"
                            description="Button on the board to reuse (duplicate) an existing assignment"
                            id="gui.classroom.board.reuse"
                        />
                    }
                    onClose={handleCancelReuse}
                >
                    <div className={styles.formGroup}>
                        <select
                            className={styles.input}
                            data-testid="classroom-board-reuse-filter"
                            disabled={isLoading}
                            value={reuseFilterGroupId}
                            onChange={handleReuseFilterChange}
                        >
                            <option value="">
                                {intl.formatMessage({
                                    defaultMessage: 'All classes',
                                    description: 'Reuse filter option showing every class',
                                    id: 'gui.classroom.board.reuseFilterAll',
                                })}
                            </option>
                            {reuseGroups.map((g) => (
                                <option key={g.groupId} value={g.groupId}>
                                    {formatClassLabel(g, intl)}
                                </option>
                            ))}
                        </select>
                    </div>
                    <ul className={styles.boardRows}>
                        {reuseCandidates.map((c) => (
                            <li key={c.classroomId} className={styles.boardRow}>
                                <span className={styles.boardRowMain}>
                                    <span className={styles.boardRowName}>{c.assignmentName || c.className}</span>
                                    <span className={styles.boardRowCode}>{groupLabelFor(c.groupId)}</span>
                                </span>
                                <button
                                    className={styles.reuseRowCopy}
                                    data-classroom-id={c.classroomId}
                                    data-testid={`classroom-board-reuse-copy-${c.classroomId}`}
                                    disabled={isLoading}
                                    type="button"
                                    onClick={handleReuseCopy}
                                >
                                    <FormattedMessage
                                        defaultMessage="Copy into this class"
                                        description="Button that duplicates the assignment into the current class"
                                        id="gui.classroom.board.reuseCopy"
                                    />
                                </button>
                            </li>
                        ))}
                    </ul>
                </TeacherSubView>
            ) : tab === 'stream' ? null : tab === 'now' ? (
                <TeacherPresenceTab
                    classrooms={classrooms}
                    failed={presence.failed}
                    seats={presence.seats}
                    studentCount={group.studentCount}
                    onOpenSeat={handleOpenSeat}
                />
            ) : hasPane ? (
                // The list on the left, the chosen assignment on the right (EPIC #5786). Without an
                // assignment, and on a narrow window, only the list.
                <div className={styles.listDetail}>
                    <div className={styles.boardSide}>
                        {renderHeader()}
                        {renderList()}
                    </div>
                    {renderPane()}
                </div>
            ) : (
                renderList()
            )}
        </TeacherScreen>
    );
};

TeacherAssignmentBoard.propTypes = {
    allClassrooms: PropTypes.arrayOf(PropTypes.object),
    allGroups: PropTypes.arrayOf(PropTypes.object),
    archivedClassrooms: PropTypes.arrayOf(PropTypes.object),
    /** The assignment list has arrived (#3572). Until then the loading shape, not 「まだ課題がありません」. */
    classroomsLoaded: PropTypes.bool,
    /** The list was read. False with `classroomsLoaded` means it failed: nothing is known about the assignments. */
    classroomsListed: PropTypes.bool,
    classrooms: PropTypes.arrayOf(PropTypes.object).isRequired,
    /** Making the standard assignments / archiving the class (`useClassWork`), kept by the container. */
    classWork: PropTypes.shape({
        lastStandard: PropTypes.object,
        running: PropTypes.oneOf(['archive', 'standard']),
        clearLastStandard: PropTypes.func,
        dropToldStandard: PropTypes.func,
        isRunning: PropTypes.func,
        runArchive: PropTypes.func,
        runStandard: PropTypes.func,
        tellStandard: PropTypes.func,
    }),
    downloadProgress: PropTypes.shape({
        current: PropTypes.number,
        total: PropTypes.number,
    }),
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    group: PropTypes.object.isRequired,
    /** The assignment row to open when the board mounts (back from its detail with ✕). */
    initialOpenId: PropTypes.string,
    initialTab: PropTypes.oneOf(['stream', 'classwork', 'now']),
    isLoading: PropTypes.bool,
    /** Receives `{selectTab, openSettings}`: the class tabs outside this board move it with them. */
    navRef: PropTypes.shape({ current: PropTypes.object }),
    onCreateAssignmentInClass: PropTypes.func.isRequired,
    /** 標準課題から作る (#3036): (group, creations) => Promise<number>。渡さなければメニューに出さない。 */
    onCreateFromStandard: PropTypes.func,
    onDownloadClassAll: PropTypes.func,
    onLoadAssignmentSummary: PropTypes.func,
    /**
     * ［いまの様子］と「いま N 人」の読み込み（#2989）: `(groupId) => Promise<?Array>`（席の一覧。
     * 読めなければ null）。渡さなければ［いまの様子］のタブを出さない。
     */
    onLoadGroupPresence: PropTypes.func,
    onRestoreClassroom: PropTypes.func,
    onReuseAssignment: PropTypes.func.isRequired,
    onSelectClassroom: PropTypes.func.isRequired,
    onShowClassList: PropTypes.func.isRequired,
    /** ［採点］ of the assignment on the right: `(classroomId)`. Without it there is no such button. */
    onShowAssignmentGrading: PropTypes.func,
    /** ［採点］のタブ。このクラスの採点の画面を開く。 */
    onShowGrading: PropTypes.func,
    /**
     * The chosen assignment and the counts read, kept by the container while class management is
     * hidden (#3254) or another screen of the class is open: `hidden` is set by the container
     * before the screen unmounts.
     */
    rowMemory: PropTypes.shape({ hidden: PropTypes.bool, rows: PropTypes.object }),
    /** Which screen was open and what was typed in it, kept while hidden (#3243, `useHideStore`). */
    screenMemory: PropTypes.shape({ hidden: PropTypes.bool, stores: PropTypes.instanceOf(Map) }),
    /** Called once the row of `initialOpenId` was opened. */
    onInitialOpenUsed: PropTypes.func,
    /**
     * `({place})`: the screen open over the tab ('settings', 'create', 'standard', …; null = the
     * tab itself).
     */
    onPlaceChange: PropTypes.func,
    onTabChange: PropTypes.func,
    onUpdateAssignmentMeta: PropTypes.func.isRequired,
    /** ［⚙ クラスの設定］と 📌（今日の課題）で保存する。渡さなければどちらも出さない。 */
    onUpdateGroup: PropTypes.func,
    onUpdateGroupTopics: PropTypes.func.isRequired,
    shared: PropTypes.object,
    /** The class tabs, drawn on top of the board on a window narrower than 1024px. */
    tabs: PropTypes.node,
    today: todayShape,
};

export default TeacherAssignmentBoard;
