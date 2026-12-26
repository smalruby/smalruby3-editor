import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { StatusBadge } from './student-class-assignments.jsx';
import styles from './student-class-stream.css';
import partStyles from './student-screen-parts.css';
import StudentTextLink from './student-text-link.jsx';

/**
 * 「新しい課題」「前回のつづき」の札。
 * @param {object} props - component props
 * @param {string} props.kind - new / continue
 * @returns {React.ReactElement} the badge
 */
const KindBadge = ({ kind }) => (
    <span className={styles.kind} data-kind={kind} data-testid="classroom-stream-today-kind">
        {kind === 'new' ? (
            <FormattedMessage
                defaultMessage="New assignment"
                description="Badge on today's assignment card of the student class stream: not started yet"
                id="gui.classroom.stream.kindNew"
            />
        ) : (
            <FormattedMessage
                defaultMessage="Continued from last time"
                description="Badge on today's assignment card of the student class stream: already worked on"
                id="gui.classroom.stream.kindContinue"
            />
        )}
    </span>
);

KindBadge.propTypes = { kind: PropTypes.oneOf(['new', 'continue']).isRequired };

const TodayLabel = ({ kind }) => (
    <div className={styles.label}>
        <FormattedMessage
            defaultMessage="Today's assignment"
            description="Label of today's assignment card on the student class stream"
            id="gui.classroom.stream.today"
        />
        <KindBadge kind={kind} />
    </div>
);

TodayLabel.propTypes = { kind: PropTypes.string.isRequired };

/**
 * 今日の課題がいま開いている課題のときに、その画面の見出し（おかえりなさい・クラスの行）に添える札（#3864）。
 * 行を足さない（1300×600 に収めるため）。
 * @param {object} props - component props
 * @param {string} props.kind - new / continue
 * @returns {React.ReactElement} the badge
 */
const StudentStreamTodayBadge = ({ kind }) => (
    <span className={styles.todayHead} data-testid="classroom-stream-today-head">
        <KindBadge kind={kind} />
    </span>
);

StudentStreamTodayBadge.propTypes = { kind: PropTypes.string.isRequired };

/**
 * 生徒のホーム「クラスのストリーム」（#3810）の今日の課題の大きなカード。今日の課題がいま開いている課題でない
 * ときだけ出す（いま開いている課題なら、その画面の主ボタンが今日の課題の主ボタン。札は `StudentStreamTodayBadge`）。
 * @param {object} props - component props
 * @param {object} props.today - classStreamOf の today
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onStart - 今日の課題を始める (assignment)
 * @returns {React.ReactElement} the card
 */
const StudentStreamToday = ({ today, isLoading, onStart }) => {
    const handleStart = useCallback(() => onStart(today.assignment), [onStart, today]);
    return (
        <div className={`${styles.card} ${styles.todayCard}`} data-testid="classroom-stream-today">
            <TodayLabel kind={today.kind} />
            <div className={styles.name} data-testid="classroom-stream-today-name">
                {today.assignment.name || ''}
            </div>
            <button
                autoFocus
                className={`${partStyles.mainButton} ${styles.todayStart}`}
                data-testid="classroom-stream-today-start"
                disabled={isLoading}
                type="button"
                onClick={handleStart}
            >
                <FormattedMessage
                    defaultMessage="Start"
                    description="Main button on today's assignment card of the student class stream: move to today's assignment"
                    id="gui.classroom.stream.start"
                />
            </button>
        </div>
    );
};

StudentStreamToday.propTypes = {
    today: PropTypes.shape({
        assignment: PropTypes.object.isRequired,
        kind: PropTypes.string.isRequired,
        isCurrent: PropTypes.bool,
    }).isRequired,
    isLoading: PropTypes.bool,
    onStart: PropTypes.func.isRequired,
};

/**
 * 「前回」の 1 行（#3810・#3864 の案 C）: 前回の授業日・課題名・自分の状態の札と、まだ出していなければ
 * 文字リンク「前回の作品を出す」（前回の課題を開く。いま開いているのが前回の課題なら、その場で提出を始める）。
 * カードにもボタンにもしない: 主ボタンは今日の課題の 1 つだけ（今日の授業の前に前回を出させない）。
 * @param {object} props - component props
 * @param {object} props.previous - classStreamOf の previous
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onSubmit - 「前回の作品を出す」 (previous)
 * @returns {React.ReactElement} the line
 */
const StudentStreamPrevious = ({ previous, isLoading, onSubmit }) => {
    const handleSubmit = useCallback(() => onSubmit(previous), [onSubmit, previous]);
    const { assignment } = previous;
    // 札は課題の一覧と同じ状態（取り組み中・提出済み・返却済み）にする（#4195）。前回はその席で取り組んだ課題なので、
    // 状態が無いときだけ「取り組み中」とする。
    const status = assignment.status || 'inProgress';
    return (
        <div className={styles.line} data-testid="classroom-stream-previous">
            <span className={styles.lineLabel}>
                {previous.dateLabel ? (
                    <FormattedMessage
                        defaultMessage="Last time {date}"
                        description="Label of the previous assignment line on the student class stream, with its lesson date"
                        id="gui.classroom.stream.previousWithDate"
                        values={{ date: previous.dateLabel }}
                    />
                ) : (
                    <FormattedMessage
                        defaultMessage="Last time"
                        description="Label of the previous assignment line on the student class stream"
                        id="gui.classroom.stream.previous"
                    />
                )}
            </span>
            <span className={styles.lineName} data-testid="classroom-stream-previous-name">
                {assignment.name || ''}
            </span>
            <StatusBadge status={status} />
            {previous.needsSubmit && (
                <StudentTextLink
                    dataTestId="classroom-stream-previous-submit"
                    disabled={isLoading}
                    onClick={handleSubmit}
                >
                    <FormattedMessage
                        defaultMessage="Submit the last work"
                        description="Small link on the previous assignment line of the student class stream: open it to submit"
                        id="gui.classroom.stream.submitPrevious"
                    />
                </StudentTextLink>
            )}
        </div>
    );
};

StudentStreamPrevious.propTypes = {
    previous: PropTypes.shape({
        assignment: PropTypes.object.isRequired,
        dateLabel: PropTypes.string,
        needsSubmit: PropTypes.bool,
    }).isRequired,
    isLoading: PropTypes.bool,
    onSubmit: PropTypes.func.isRequired,
};

/**
 * 「いまの課題」の 1 行（#3854・#3864）: いま開いている課題が今日の課題でも前回でもないときだけ、おかえりなさいに出す。
 * 「前回」と同じ 1 行の形で、操作は文字リンク。主ボタンは今日の課題の［はじめる］1 つのまま。
 * 「このまま つづける」（レッスンの目標がまだならば「レッスンを続ける」）と、まだ出していなければ「この作品を出す」
 * （その場で提出を始める）。
 * @param {object} props - component props
 * @param {object} props.current - classStreamOf の current
 * @param {?string} props.fallbackName - 一覧に名前が無いときの課題名（セッションのもの）
 * @param {string} props.status - 自分の状態（inProgress / submitted / returned。セッションの提出の状態から）
 * @param {boolean} props.showStatus - 状態の札を出す（作品を出さないレッスンの課題では出さない。おかえりなさいと同じ）
 * @param {boolean} props.canSubmit - 「この作品を出す」を出す
 * @param {boolean} props.lessonMain - レッスンの目標がまだ（「このまま つづける」の代わりに「レッスンを続ける」）
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onContinue - 「このまま つづける」: 何も読み込まずに閉じる
 * @param {Function} props.onStartLesson - 「レッスンを続ける」
 * @param {Function} props.onSubmit - 「この作品を出す」 (current)
 * @returns {React.ReactElement} the line
 */
const StudentStreamCurrent = ({
    current,
    fallbackName = null,
    status,
    showStatus = true,
    canSubmit = false,
    lessonMain = false,
    isLoading = false,
    onContinue,
    onStartLesson,
    onSubmit,
}) => {
    const handleSubmit = useCallback(() => onSubmit(current), [onSubmit, current]);
    const handleContinue = useCallback(
        () => (lessonMain ? onStartLesson() : onContinue()),
        [lessonMain, onStartLesson, onContinue],
    );
    return (
        <div className={styles.line} data-testid="classroom-stream-current">
            <span className={styles.lineLabel}>
                {current.dateLabel ? (
                    <FormattedMessage
                        defaultMessage="Current assignment {date}"
                        description="Label of the line of the open assignment on the student class stream (neither today's nor the last one), with its lesson date"
                        id="gui.classroom.stream.currentWithDate"
                        values={{ date: current.dateLabel }}
                    />
                ) : (
                    <FormattedMessage
                        defaultMessage="Current assignment"
                        description="Label of the line of the open assignment on the student class stream (neither today's nor the last one)"
                        id="gui.classroom.stream.current"
                    />
                )}
            </span>
            <span className={styles.lineName} data-testid="classroom-stream-current-name">
                {current.assignment.name || fallbackName || ''}
            </span>
            {showStatus && <StatusBadge status={status} />}
            <StudentTextLink
                dataTestId="classroom-stream-current-continue"
                disabled={isLoading}
                onClick={handleContinue}
            >
                {lessonMain ? (
                    <FormattedMessage
                        defaultMessage="Continue the lesson"
                        description="Small link on the open assignment line of the student class stream: open the lesson's challenges"
                        id="gui.classroom.stream.continueLesson"
                    />
                ) : (
                    <FormattedMessage
                        defaultMessage="Keep working as is"
                        description="Small link on the open assignment line of the student class stream: close and keep working on it"
                        id="gui.classroom.stream.continueAsIs"
                    />
                )}
            </StudentTextLink>
            {canSubmit && (
                <StudentTextLink
                    dataTestId="classroom-stream-current-submit"
                    disabled={isLoading}
                    onClick={handleSubmit}
                >
                    <FormattedMessage
                        defaultMessage="Submit this work"
                        description="Small link on the open assignment line of the student class stream: start submitting it"
                        id="gui.classroom.stream.submitCurrent"
                    />
                </StudentTextLink>
            )}
        </div>
    );
};

StudentStreamCurrent.propTypes = {
    current: PropTypes.shape({
        assignment: PropTypes.object.isRequired,
        dateLabel: PropTypes.string,
    }).isRequired,
    fallbackName: PropTypes.string,
    status: PropTypes.string.isRequired,
    showStatus: PropTypes.bool,
    canSubmit: PropTypes.bool,
    lessonMain: PropTypes.bool,
    isLoading: PropTypes.bool,
    onContinue: PropTypes.func.isRequired,
    onStartLesson: PropTypes.func.isRequired,
    onSubmit: PropTypes.func.isRequired,
};

/**
 * 小さなリンク「課題の一覧」（EPIC #2704・#3864）。導線の行の左（画面を移るものの先頭）に置く。
 * おかえりなさい・参加完了・ストリーム・参加した直後の課題パネルで同じものを使う。
 * @param {object} props - component props
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onClick - 課題の一覧を開く
 * @returns {React.ReactElement} the link
 */
const StudentClassListLink = ({ isLoading, onClick }) => (
    <StudentTextLink dataTestId="classroom-open-class-assignments" disabled={isLoading} onClick={onClick}>
        <FormattedMessage
            defaultMessage="Assignment list"
            description="Link to the list of the class's assignments on the student screens"
            id="gui.classroom.classAssignments.open"
        />
    </StudentTextLink>
);

StudentClassListLink.propTypes = {
    isLoading: PropTypes.bool,
    onClick: PropTypes.func.isRequired,
};

/**
 * 導線の行（#3864・docs/classroom/ui-ux.md の「置き場をそろえる」）: 主ボタンの下の 1 行。左から順に並べ、
 * `end`（「クラスから出る」）だけ右端に離す。
 * @param {object} props - component props
 * @param {React.ReactNode} props.children - 文字リンク
 * @param {React.ReactNode} [props.end] - 右端に離すもの
 * @returns {React.ReactElement} the row
 */
const StudentLinkRow = ({ children, end = null }) => (
    <div className={partStyles.welcomeLinks}>
        {children}
        {end && <span className={partStyles.linkRowEnd}>{end}</span>}
    </div>
);

StudentLinkRow.propTypes = {
    children: PropTypes.node,
    end: PropTypes.node,
};

export {
    StudentClassListLink,
    StudentLinkRow,
    StudentStreamCurrent,
    StudentStreamPrevious,
    StudentStreamToday,
    StudentStreamTodayBadge,
};
