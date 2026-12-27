import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { useStandardIndex } from '../../containers/use-standard-source.js';
import {
    classAssignmentGroups,
    isClassAssignmentDateUndecided,
    lessonDateLabel,
} from '../../lib/classroom-class-assignments.js';
import {
    classAssignmentsClassNameOf,
    classAssignmentsYearOf,
    formatStudentClassName,
} from '../../lib/classroom-class-label.js';
import { standardTimeNumbers } from '../../lib/classroom-standard-assignments.js';
import useIsMobileGui from '../../lib/use-is-mobile-gui.js';
import styles from './student-class-assignments.css';
import partStyles from './student-screen-parts.css';
import StudentTextLink from './student-text-link.jsx';
import useCallTeacher from './use-call-teacher.js';

const messages = defineMessages({
    todo: {
        defaultMessage: 'Not yet',
        description: 'Status badge of an assignment in the student class assignment list: not started',
        id: 'gui.classroom.classAssignments.status.todo',
    },
    inProgress: {
        defaultMessage: 'Working',
        description: 'Status badge of an assignment in the student class assignment list: joined, not submitted',
        id: 'gui.classroom.classAssignments.status.inProgress',
    },
    submitted: {
        defaultMessage: 'Submitted',
        description: 'Status badge of an assignment in the student class assignment list: submitted',
        id: 'gui.classroom.classAssignments.status.submitted',
    },
    returned: {
        defaultMessage: 'Returned',
        description: 'Status badge of an assignment in the student class assignment list: returned by the teacher',
        id: 'gui.classroom.classAssignments.status.returned',
    },
    notSubmitted: {
        defaultMessage: 'Not submitted',
        description:
            'Status badge in the student reflection (#4270): the student did not submit the work of this lesson (gray)',
        id: 'gui.classroom.classAssignments.status.notSubmitted',
    },
    noTopic: {
        defaultMessage: 'No topic',
        description: 'Heading of the assignments without a topic in the student class assignment list',
        id: 'gui.classroom.classAssignments.noTopic',
    },
});

// 課題の一覧の状態（凡例に並べる）。札は、ふりかえりの見出しだけで使う「未提出」も描ける（#4270）。
const LIST_STATUS_KEYS = ['todo', 'inProgress', 'submitted', 'returned'];
const STATUS_KEYS = [...LIST_STATUS_KEYS, 'notSubmitted'];

/**
 * 状態の札（色だけで伝えないよう文字を入れる）。
 * @param {object} props - component props
 * @param {?string} [props.dataTestId] - data-testid（null なら付けない。ふりかえりの場所を取るだけの札・#4820）
 * @param {string} props.status - todo / inProgress / submitted / returned / notSubmitted（ふりかえりだけ・#4270）
 * @returns {React.ReactElement} the badge
 */
const StatusBadge = ({ dataTestId = 'class-assignment-status', status }) => {
    const intl = useIntl();
    const key = STATUS_KEYS.includes(status) ? status : 'todo';
    return (
        <span className={styles.statusBadge} data-status={key} data-testid={dataTestId}>
            {intl.formatMessage(messages[key])}
        </span>
    );
};

StatusBadge.propTypes = { dataTestId: PropTypes.string, status: PropTypes.string };

/**
 * 生徒の「課題の一覧」（クラスの課題を選ぶ・EPIC #2704）。同じクラス（学級）の課題を、上から「今日の課題」の帯 →
 * 過ぎた課題（授業日の新しい順）→ 閉じた「これからの課題（N）」（授業日が先・未定）に並べ（#3808）、行を押すと
 * その課題へ移る。どちらもトピックの見出しの下に並べる。同じ授業日の課題は先生の［授業］と同じく第何時の順（#3874）。今日の課題は帯に出すだけ（強制で切りかえない）。
 * 画面の決まりは docs/classroom/ui-ux.md の「クラスの課題を選ぶ」。
 * @param {object} props - component props
 * @param {?object} props.classAssignments - GET /classrooms/{id}/class-assignments の応答
 * @param {?string} props.classDisplayName - クラスの名前（ストリーム・おかえりなさいと同じ値）。一覧の応答に名前があればそちらを使う（#4196）
 * @param {?number} props.classYear - クラスの年度（参加したときの値）。一覧の応答に年度があればそちらを使う（#3915）
 * @param {?string} props.currentClassroomId - いま開いている課題
 * @param {?string} props.currentName - いま開いている課題の名前（保存期限が切れたことを知らせる 1 行に出す・#3877）
 * @param {?string} props.error - エラーの文
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {?React.ReactNode} props.notice - 1 行のお知らせ
 * @param {number} props.now - いまの時刻（ms epoch）
 * @param {?number} props.seatNumber - 出席番号
 * @param {?object} props.switchConfirm - 移る前の確認 {to, fromName, fromSubmitted, fromExpired}
 * @param {?object} props.switchKickPending - 送った退室依頼 {seatNumber, toName}
 * @param {Function} props.onBack - もどる
 * @param {Function} props.onCancelSwitch - 確認で［やめる］
 * @param {?Function} props.onOpenReflection - ［▶ ふりかえり］（#3816）。無ければ出さない
 * @param {Function} props.onSelect - 課題を選ぶ (assignment)
 * @param {Function} props.onStopSwitchWaiting - 移る先の席を待つのをやめる
 * @param {Function} props.onSubmitThenSwitch - 確認で［提出してから移る］
 * @param {Function} props.onSwitchWithoutSubmit - 確認で［提出しないで移る］
 * @returns {React.ReactElement} the screen
 */
const StudentClassAssignments = ({
    classAssignments,
    classDisplayName = null,
    classYear = null,
    currentClassroomId,
    currentName = null,
    error = null,
    isLoading = false,
    notice = null,
    now,
    seatNumber,
    switchConfirm = null,
    switchKickPending = null,
    onBack,
    onCancelSwitch,
    onOpenReflection = null,
    onSelect,
    onStopSwitchWaiting,
    onSubmitThenSwitch,
    onSwitchWithoutSubmit,
}) => {
    const intl = useIntl();
    // The phone screen has no [Save to your computer]: name the menu of that screen (#4630).
    const isMobileGui = useIsMobileGui();
    const callTeacher = useCallTeacher(switchKickPending ? switchKickPending.createdAt : null);
    const kickPendingValues = switchKickPending && {
        seat: String(switchKickPending.seatNumber).padStart(2, '0'),
        name: switchKickPending.toName || '',
    };
    // 同じ授業日の課題は、先生の［授業］と同じく標準課題の第何時で並べる（#3874）。第何時は目録（index.json）で
    // 引く（先生と同じ）。標準課題の課題が無ければ読まない。読めないあいだ・読めなかったときは作った順のまま。
    const assignmentItems =
        (classAssignments && Array.isArray(classAssignments.assignments) && classAssignments.assignments) || [];
    const standardIndex = useStandardIndex(assignmentItems.some((a) => a && a.standardSource));
    const { today, past, later, laterCount } = classAssignmentGroups(classAssignments, now, null, {
        numberOf: standardTimeNumbers(assignmentItems, standardIndex),
    });
    const seatLabel = String(seatNumber || '').padStart(2, '0');
    const handleSelectToday = useCallback(() => today && onSelect(today.assignment), [today, onSelect]);
    // 「これまでの課題」も閉じておく。行が並ぶと、押してほしい「この課題に取り組む」がかすむ。
    const [pastOpen, setPastOpen] = useState(false);
    const handleTogglePast = useCallback(() => setPastOpen((open) => !open), []);
    const pastCount = past.reduce((count, section) => count + section.assignments.length, 0);
    // 「これからの課題」は閉じておく（生徒はいちばん上を押すので、先の課題を押せる位置に出さない）。
    const [laterOpen, setLaterOpen] = useState(false);
    const handleToggleLater = useCallback(() => setLaterOpen((open) => !open), []);
    // 選んだら閉じる。移れずにこの画面へ戻ったとき（席を待つなど）も、今日の課題が目に入るように。
    const handleSelectRow = useCallback(
        (item) => {
            setPastOpen(false);
            setLaterOpen(false);
            onSelect(item);
        },
        [onSelect],
    );
    // 一覧の枠に並ぶ行（トピックの見出し・課題・「これまで」「これからの課題」の行）の数。3 行以上あるときだけ、
    // 低い窓で縮めても 2 行ほどは見えるよう min-height を付ける（#3863）。少ないときに付けると、PC でも枠の中に空白ができる。
    const sectionLines = (sections) =>
        sections.reduce((n, section) => n + (section.topic ? 1 : 0) + section.assignments.length, 0);
    const foldedLines = (count, open, sections) => (count > 0 ? 1 + (open ? sectionLines(sections) : 0) : 0);
    const listLines = foldedLines(pastCount, pastOpen, past) + foldedLines(laterCount, laterOpen, later);
    const renderSections = (sections) =>
        sections.map((section) => (
            <section className={styles.section} key={section.topic || ''}>
                {section.topic && <h3 className={styles.topic}>{section.topic}</h3>}
                <ul className={styles.rows}>
                    {section.assignments.map((item) => (
                        <ClassAssignmentRow
                            current={item.classroomId === currentClassroomId}
                            disabled={isLoading}
                            item={item}
                            key={item.classroomId}
                            onSelect={handleSelectRow}
                        />
                    ))}
                </ul>
            </section>
        ));

    if (switchConfirm) {
        // The list read after the confirmation was made (a move from a URL or an approved request to
        // free the seat) may be the one that says the current assignment expired (#3877).
        const fromExpired = !!(switchConfirm.fromExpired || classAssignments?.currentExpired);
        return (
            <div className={styles.confirm} data-testid="class-assignment-switch-confirm" role="alertdialog">
                <h3 className={styles.confirmTitle}>
                    <FormattedMessage
                        defaultMessage="Move to “{name}”?"
                        description="Question of the confirmation before moving to another assignment of the class"
                        id="gui.classroom.classAssignments.confirm.title"
                        values={{ name: switchConfirm.to.name || '' }}
                    />
                </h3>
                <p className={styles.confirmBody} data-testid="class-assignment-switch-confirm-body">
                    {/* 保存期限の切れた課題には提出できないので、提出を勧めず、手元に残す道を案内する（#3877）。
                        提出済み・返却済みの課題では「まだ提出していません」と言わない（提出が消えたと迷う・#3869） */}
                    {fromExpired && isMobileGui ? (
                        <FormattedMessage
                            defaultMessage="The work for “{name}” cannot be submitted because its storage period has ended. To keep it, save it with [File] → [Save As...] before you move. If you move, your current work will be closed."
                            description="Explanation of the confirmation before moving to another assignment of the class, when the current assignment is past its storage period, on the phone screen; [File] → [Save As...] are the menu names of the phone screen"
                            id="gui.classroom.classAssignments.confirm.bodyExpiredMobile"
                            values={{ name: switchConfirm.fromName || '' }}
                        />
                    ) : fromExpired ? (
                        <FormattedMessage
                            defaultMessage="The work for “{name}” cannot be submitted because its storage period has ended. To keep it, save it with [File] → [Save to your computer] before you move. If you move, your current work will be closed."
                            description="Explanation of the confirmation before moving to another assignment of the class, when the current assignment is past its storage period"
                            id="gui.classroom.classAssignments.confirm.bodyExpired"
                            values={{ name: switchConfirm.fromName || '' }}
                        />
                    ) : switchConfirm.fromSubmitted ? (
                        <FormattedMessage
                            defaultMessage="The changes to your work for “{name}” since you submitted it are not submitted yet. If you move, your current work will be closed."
                            description="Explanation of the confirmation before moving to another assignment of the class, when the current assignment was already submitted or returned"
                            id="gui.classroom.classAssignments.confirm.bodySubmitted"
                            values={{ name: switchConfirm.fromName || '' }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="You have not submitted your work for “{name}”. If you move, your current work will be closed."
                            description="Explanation of the confirmation before moving to another assignment of the class"
                            id="gui.classroom.classAssignments.confirm.body"
                            values={{ name: switchConfirm.fromName || '' }}
                        />
                    )}
                </p>
                <div className={styles.confirmButtons}>
                    <StudentTextLink
                        onTint
                        dataTestId="class-assignment-switch-cancel"
                        disabled={isLoading}
                        onClick={onCancelSwitch}
                    >
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel the move to another assignment"
                            id="gui.classroom.classAssignments.confirm.cancel"
                        />
                    </StudentTextLink>
                    {fromExpired ? (
                        <button
                            autoFocus
                            className={`${partStyles.mainButton} ${styles.confirmMain}`}
                            data-testid="class-assignment-switch-move"
                            disabled={isLoading}
                            type="button"
                            onClick={onSwitchWithoutSubmit}
                        >
                            <FormattedMessage
                                defaultMessage="Move"
                                description="Main button: move to another assignment when the current one is past its storage period and cannot be submitted"
                                id="gui.classroom.classAssignments.confirm.move"
                            />
                        </button>
                    ) : (
                        <>
                            <StudentTextLink
                                onTint
                                dataTestId="class-assignment-switch-without-submit"
                                disabled={isLoading}
                                onClick={onSwitchWithoutSubmit}
                            >
                                <FormattedMessage
                                    defaultMessage="Move without submitting"
                                    description="Move to another assignment without submitting the current work"
                                    id="gui.classroom.classAssignments.confirm.withoutSubmit"
                                />
                            </StudentTextLink>
                            <button
                                autoFocus
                                className={`${partStyles.mainButton} ${styles.confirmMain}`}
                                data-testid="class-assignment-submit-then-switch"
                                disabled={isLoading}
                                type="button"
                                onClick={onSubmitThenSwitch}
                            >
                                <FormattedMessage
                                    defaultMessage="Submit, then move"
                                    description="Main button: submit the current work and then move to another assignment"
                                    id="gui.classroom.classAssignments.confirm.submitThenSwitch"
                                />
                            </button>
                        </>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className={styles.screen} data-testid="student-class-assignments">
            <div className={partStyles.welcomeInfo}>
                <span className={partStyles.welcomeInfoText}>
                    {/* 一覧の応答に名前が無いとき（古い API・壊れた値）は、ストリーム・おかえりなさいと同じく
                        参加したときの名前に戻す（見出しを空にしない・#4196） */}
                    {formatStudentClassName(
                        classAssignmentsClassNameOf(classAssignments, classDisplayName),
                        classAssignmentsYearOf(classAssignments, classYear),
                        intl,
                    )}
                </span>
                <span className={partStyles.welcomeInfoSeparator}>・</span>
                <span className={partStyles.welcomeInfoFixed}>
                    <FormattedMessage
                        defaultMessage="Seat No.{seat}"
                        description="Seat number on the student class assignment list"
                        id="gui.classroom.classAssignments.seat"
                        values={{ seat: seatLabel }}
                    />
                </span>
                {/* ふりかえり（#3816）: 一覧の右上。自分の作品を第 1 時から 1 枚ずつ見る。主ボタンと並べないので文字のリンク。
                    いまの課題の保存期限が切れたとき（#3877）は、口（my-class-submissions）がいまの課題から読めないので出さない */}
                {onOpenReflection && assignmentItems.length > 0 && !classAssignments?.currentExpired && (
                    <span className={styles.reflectionLink}>
                        <StudentTextLink
                            dataTestId="class-assignments-reflection"
                            disabled={isLoading}
                            onClick={onOpenReflection}
                        >
                            <FormattedMessage
                                defaultMessage="▶ Reflection"
                                description="Link at the top right of the student class assignment list: look back at your own work of the lessons one by one (#3816)"
                                id="gui.classroom.classAssignments.reflection"
                            />
                        </StudentTextLink>
                    </span>
                )}
            </div>
            {/* いまの課題の保存期限が切れた（#3877）: 理由を 1 行出し、下のいつもの一覧から期限内の課題を選んでもらう */}
            {classAssignments?.currentExpired && (
                <div
                    className={`${styles.notice} ${styles.expiredNotice}`}
                    data-testid="class-assignments-expired"
                    role="status"
                    title={currentName || null}
                >
                    {currentName ? (
                        <FormattedMessage
                            defaultMessage="The storage period of your current assignment “{name}” has ended. Choose another assignment."
                            description="One-line notice above the student class assignment list when the current assignment is past its storage period"
                            id="gui.classroom.classAssignments.currentExpired"
                            values={{
                                name: <span className={styles.expiredNoticeName}>{currentName}</span>,
                            }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="The storage period of your current assignment has ended. Choose another assignment."
                            description="One-line notice above the student class assignment list when the current assignment (its name unknown) is past its storage period"
                            id="gui.classroom.classAssignments.currentExpiredNoName"
                        />
                    )}
                </div>
            )}
            {notice && (
                <div className={styles.notice} data-testid="class-assignments-notice" role="status">
                    {notice}
                </div>
            )}
            {switchKickPending && (
                <div className={styles.notice} data-testid="class-assignments-kick-pending" role="status">
                    {callTeacher ? (
                        <FormattedMessage
                            defaultMessage="Raise your hand and call your teacher. You are waiting for seat {seat} of “{name}”."
                            description="One-line notice when the teacher has not freed the seat of the assignment to move to for one minute"
                            id="gui.classroom.classAssignments.kickPendingCall"
                            values={kickPendingValues}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Your teacher is getting seat {seat} of “{name}” ready. You can keep working while you wait."
                            description="One-line notice while the kick request for the assignment to move to is pending"
                            id="gui.classroom.classAssignments.kickPending"
                            values={kickPendingValues}
                        />
                    )}{' '}
                    <StudentTextLink dataTestId="class-assignments-kick-stop" onClick={onStopSwitchWaiting}>
                        <FormattedMessage
                            defaultMessage="Stop waiting"
                            description="Link that stops waiting for the seat of the assignment to move to"
                            id="gui.classroom.classAssignments.kickStop"
                        />
                    </StudentTextLink>
                </div>
            )}
            {error && (
                <div className={styles.error} data-testid="class-assignments-error" role="alert">
                    {error}
                </div>
            )}
            {today && (
                <div className={styles.today} data-testid="class-assignments-today">
                    <div className={styles.todayText}>
                        <span className={styles.todayLabel}>
                            {/* 📌 は帯にだけ出す（今日の課題は一覧の行に出さない・#3808）。凡例の 📌 と対 */}
                            {today.pinned && (
                                <span aria-hidden="true" className={styles.pin}>
                                    📌
                                </span>
                            )}
                            {today.pinned ? (
                                <FormattedMessage
                                    defaultMessage="Today's assignment set by the teacher"
                                    description="Small label of the band of today's assignment pinned by the teacher"
                                    id="gui.classroom.classAssignments.todayPinned"
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="Today's assignment"
                                    description="Small label of the band of today's assignment decided by the lesson date"
                                    id="gui.classroom.classAssignments.today"
                                />
                            )}
                        </span>
                        <span className={styles.todayName}>{today.assignment.name}</span>
                        {/* 授業日が今日でない課題（今日の授業日の課題が無い日・📌 で別の日の課題にしたとき）は、
                            一覧の行と同じ書き方で授業日を添える（#4364） */}
                        {today.dateLabel && (
                            <span className={styles.rowDate} data-testid="class-assignments-today-date">
                                <FormattedMessage
                                    defaultMessage="Lesson date {date}"
                                    description="Lesson date of a row in the student class assignment list (e.g. 10/27)"
                                    id="gui.classroom.classAssignments.lessonDate"
                                    values={{ date: today.dateLabel }}
                                />
                            </span>
                        )}
                        <StatusBadge status={today.assignment.status} />
                    </div>
                    {today.assignment.classroomId === currentClassroomId ? (
                        <span className={styles.todayCurrent} data-testid="class-assignments-today-current">
                            <FormattedMessage
                                defaultMessage="You are working on it now"
                                description="Shown instead of the main button when the current assignment is today's"
                                id="gui.classroom.classAssignments.todayCurrent"
                            />
                        </span>
                    ) : (
                        <button
                            className={`${partStyles.mainButton} ${styles.todayButton}`}
                            data-testid="class-assignments-today-open"
                            disabled={isLoading}
                            type="button"
                            onClick={handleSelectToday}
                        >
                            <FormattedMessage
                                defaultMessage="Work on this assignment"
                                description="Main button: move to today's assignment"
                                id="gui.classroom.classAssignments.todayOpen"
                            />
                        </button>
                    )}
                </div>
            )}
            <div
                className={styles.list}
                data-shrink-guard={listLines >= 3 ? 'true' : null}
                data-testid="class-assignments-list"
            >
                {pastCount > 0 && (
                    <button
                        aria-controls={pastOpen ? 'class-assignments-past-rows' : null}
                        aria-expanded={pastOpen}
                        className={styles.laterToggle}
                        data-testid="class-assignments-past-toggle"
                        type="button"
                        onClick={handleTogglePast}
                    >
                        <span aria-hidden="true" className={styles.laterMark}>
                            {pastOpen ? '▾' : '▸'}
                        </span>
                        <FormattedMessage
                            defaultMessage="Past assignments ({count})"
                            description="Folded group under today's assignment in the student class assignment list: assignments already taught"
                            id="gui.classroom.classAssignments.past"
                            values={{ count: pastCount }}
                        />
                    </button>
                )}
                {pastOpen && (
                    <div data-testid="class-assignments-past" id="class-assignments-past-rows">
                        {renderSections(past)}
                    </div>
                )}
                {laterCount > 0 && (
                    <div className={styles.later}>
                        <button
                            aria-controls={laterOpen ? 'class-assignments-later-rows' : null}
                            aria-expanded={laterOpen}
                            className={styles.laterToggle}
                            data-testid="class-assignments-later-toggle"
                            type="button"
                            onClick={handleToggleLater}
                        >
                            <span aria-hidden="true" className={styles.laterMark}>
                                {laterOpen ? '▾' : '▸'}
                            </span>
                            <FormattedMessage
                                defaultMessage="Upcoming assignments ({count})"
                                description="Folded group at the bottom of the student class assignment list: assignments whose lesson date is later or undecided"
                                id="gui.classroom.classAssignments.later"
                                values={{ count: laterCount }}
                            />
                        </button>
                        {laterOpen && (
                            <div data-testid="class-assignments-later" id="class-assignments-later-rows">
                                {renderSections(later)}
                            </div>
                        )}
                    </div>
                )}
            </div>
            {/* 凡例は、状態の札が並ぶ行を開いているときだけ */}
            {(pastOpen || laterOpen) && (
                <div className={styles.legend} data-testid="class-assignments-legend">
                    <FormattedMessage
                        defaultMessage="Your status:"
                        description="Label of the legend of the status badges in the student class assignment list"
                        id="gui.classroom.classAssignments.legend"
                    />
                    {LIST_STATUS_KEYS.map((key) => (
                        <StatusBadge key={key} status={key} />
                    ))}
                    <span>
                        <FormattedMessage
                            defaultMessage="📌 = today's assignment set by the teacher"
                            description="Legend of the pin mark in the student class assignment list"
                            id="gui.classroom.classAssignments.legendPin"
                        />
                    </span>
                </div>
            )}
            <div className={partStyles.welcomeLinks}>
                <StudentTextLink dataTestId="class-assignments-back" disabled={isLoading} onClick={onBack}>
                    <FormattedMessage
                        defaultMessage="Back"
                        description="Link back from the student class assignment list"
                        id="gui.classroom.classAssignments.back"
                    />
                </StudentTextLink>
            </div>
        </div>
    );
};

/**
 * 一覧の 1 行。押すとその課題へ移る（いま開いている課題は押せない）。
 * @param {object} props - component props
 * @param {boolean} props.current - いま開いている課題
 * @param {boolean} props.disabled - 押せない
 * @param {object} props.item - 課題
 * @param {Function} props.onSelect - 押したとき (item)
 * @returns {React.ReactElement} the row
 */
const ClassAssignmentRow = ({ current, disabled, item, onSelect }) => {
    const handleClick = useCallback(() => onSelect(item), [item, onSelect]);
    const undecided = isClassAssignmentDateUndecided(item);
    const date = undecided ? null : lessonDateLabel(item.sortDate);
    return (
        <li>
            <button
                aria-current={current ? 'true' : null}
                className={styles.row}
                data-current={String(current)}
                data-testid={`class-assignment-row-${item.classroomId}`}
                disabled={disabled || current}
                type="button"
                onClick={handleClick}
            >
                <span className={styles.rowName}>{item.name}</span>
                {undecided ? (
                    <span className={styles.rowDate}>
                        <FormattedMessage
                            defaultMessage="Lesson date undecided"
                            description="Lesson date of a row in the student class assignment list when the teacher has not decided it yet"
                            id="gui.classroom.classAssignments.lessonDateUndecided"
                        />
                    </span>
                ) : (
                    date && (
                        <span className={styles.rowDate}>
                            <FormattedMessage
                                defaultMessage="Lesson date {date}"
                                description="Lesson date of a row in the student class assignment list (e.g. 10/27)"
                                id="gui.classroom.classAssignments.lessonDate"
                                values={{ date }}
                            />
                        </span>
                    )
                )}
                <StatusBadge status={item.status} />
            </button>
        </li>
    );
};

ClassAssignmentRow.propTypes = {
    current: PropTypes.bool,
    disabled: PropTypes.bool,
    item: PropTypes.shape({
        classroomId: PropTypes.string.isRequired,
        name: PropTypes.string,
        sortDate: PropTypes.string,
        status: PropTypes.string,
    }).isRequired,
    onSelect: PropTypes.func.isRequired,
};

StudentClassAssignments.propTypes = {
    // GET /classrooms/{id}/class-assignments の応答
    classAssignments: PropTypes.shape({
        className: PropTypes.string,
        // いまの課題の保存期限が切れた（一覧は期限内の課題だけ・#3877）
        currentExpired: PropTypes.bool,
        todayAssignmentId: PropTypes.string,
        topics: PropTypes.arrayOf(PropTypes.string),
        assignments: PropTypes.arrayOf(PropTypes.object),
    }),
    // クラスの名前（ストリーム・おかえりなさいと同じ値。一覧の応答に名前が無いときに使う・#4196）
    classDisplayName: PropTypes.string,
    // クラスの年度（ほかの生徒の画面と同じく、クラス名の後ろに「2026年度」と付ける）
    classYear: PropTypes.number,
    currentClassroomId: PropTypes.string,
    // いま開いている課題の名前（保存期限が切れたことを知らせる 1 行・#3877）
    currentName: PropTypes.string,
    error: PropTypes.string,
    isLoading: PropTypes.bool,
    // 1 行のお知らせ（移る先に番号の席が無い・退室依頼が受理されなかった）
    notice: PropTypes.node,
    now: PropTypes.number.isRequired,
    seatNumber: PropTypes.number,
    // 移る前の確認: {to, fromName, fromSubmitted, fromExpired}（fromSubmitted = いまの課題が提出済み・返却済み、
    // fromExpired = いまの課題の保存期限が切れて提出できない）
    switchConfirm: PropTypes.shape({
        to: PropTypes.object,
        fromName: PropTypes.string,
        fromSubmitted: PropTypes.bool,
        fromExpired: PropTypes.bool,
    }),
    // 送った退室依頼: {seatNumber, toName}
    switchKickPending: PropTypes.shape({
        createdAt: PropTypes.string,
        seatNumber: PropTypes.number,
        toName: PropTypes.string,
    }),
    onBack: PropTypes.func.isRequired,
    onCancelSwitch: PropTypes.func.isRequired,
    // ［▶ ふりかえり］（#3816）。無ければ出さない
    onOpenReflection: PropTypes.func,
    onSelect: PropTypes.func.isRequired,
    onStopSwitchWaiting: PropTypes.func,
    onSubmitThenSwitch: PropTypes.func.isRequired,
    onSwitchWithoutSubmit: PropTypes.func.isRequired,
};

export { StatusBadge };
export default StudentClassAssignments;
