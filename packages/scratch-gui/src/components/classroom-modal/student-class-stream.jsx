import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { StatusBadge } from './student-class-assignments.jsx';
import styles from './student-class-stream.css';
import partStyles from './student-screen-parts.css';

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
 * 生徒のホーム「クラスのストリーム」（#3810）のカード。いちばん上に今日の課題。
 * - 今日の課題がいま開いている課題でなければ、大きなカードと［はじめる］（今日の課題へ移る）を出す（`full`）。
 * - いま開いている課題が今日の課題なら、その画面（参加の完了・おかえりなさい）の上に札の 1 行だけを出す
 *   （大きなボタンはその画面の［はじめる］［つづける］）。
 * 「前回」のカードは `StudentStreamPrevious` で、その画面の下に出す。
 * @param {object} props - component props
 * @param {object} props.today - classStreamOf の today
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onStart - 今日の課題を始める (assignment)
 * @returns {React.ReactElement} the card
 */
const StudentStreamToday = ({ today, isLoading, onStart }) => {
    const handleStart = useCallback(() => onStart(today.assignment), [onStart, today]);
    if (today.isCurrent) {
        return (
            <div className={styles.todayHead} data-testid="classroom-stream-today-head">
                <TodayLabel kind={today.kind} />
            </div>
        );
    }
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
 * 「前回」のカード（#3810）: 前回の課題の名前・授業日・自分の状態の札（提出済み・まだ・返却）。
 * まだなら［提出する］（前回の課題を開く。いま開いているのが前回の課題なら、その場で提出を始める）。
 * @param {object} props - component props
 * @param {object} props.previous - classStreamOf の previous
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onSubmit - ［提出する］ (previous)
 * @returns {React.ReactElement} the card
 */
const StudentStreamPrevious = ({ previous, isLoading, onSubmit }) => {
    const handleSubmit = useCallback(() => onSubmit(previous), [onSubmit, previous]);
    const { assignment } = previous;
    // 前回は「提出したか」だけを見せる: 取り組み中も「まだ」。
    const status = previous.needsSubmit ? 'todo' : assignment.status;
    return (
        <div className={`${styles.card} ${styles.previous}`} data-testid="classroom-stream-previous">
            <div className={styles.previousText}>
                <div className={styles.label}>
                    {previous.dateLabel ? (
                        <FormattedMessage
                            defaultMessage="Last time {date}"
                            description="Label of the previous assignment card on the student class stream, with its lesson date"
                            id="gui.classroom.stream.previousWithDate"
                            values={{ date: previous.dateLabel }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Last time"
                            description="Label of the previous assignment card on the student class stream"
                            id="gui.classroom.stream.previous"
                        />
                    )}
                </div>
                <div className={styles.previousName}>
                    <span className={styles.previousNameText} data-testid="classroom-stream-previous-name">
                        {assignment.name || ''}
                    </span>
                    <StatusBadge status={status} />
                </div>
            </div>
            {previous.needsSubmit && (
                <button
                    className={styles.previousButton}
                    data-testid="classroom-stream-previous-submit"
                    disabled={isLoading}
                    type="button"
                    onClick={handleSubmit}
                >
                    <FormattedMessage
                        defaultMessage="Submit"
                        description="Button on the previous assignment card of the student class stream: open it to submit"
                        id="gui.classroom.stream.submit"
                    />
                </button>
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
 * 「いまの課題」のカード（#3854）: いま開いている課題が今日の課題でも前回でもないときだけ、おかえりなさいに出す。
 * 「前回」のカードと同じ形（白地の控えめなボタン）。主ボタンは今日の課題の［はじめる］1 つのまま。
 * ［つづける］（レッスンの目標がまだならば［レッスンを続ける］）と、まだ出していなければ［提出する］（その場で提出を始める）。
 * @param {object} props - component props
 * @param {object} props.current - classStreamOf の current
 * @param {?string} props.fallbackName - 一覧に名前が無いときの課題名（セッションのもの）
 * @param {string} props.status - 自分の状態（todo / submitted / returned。セッションの提出の状態から）
 * @param {boolean} props.showStatus - 状態の札を出す（作品を出さないレッスンの課題では出さない。おかえりなさいと同じ）
 * @param {boolean} props.canSubmit - ［提出する］を出す
 * @param {boolean} props.lessonMain - レッスンの目標がまだ（［つづける］の代わりに［レッスンを続ける］）
 * @param {boolean} props.isLoading - 問い合わせ中
 * @param {Function} props.onContinue - ［つづける］: 何も読み込まずに閉じる
 * @param {Function} props.onStartLesson - ［レッスンを続ける］
 * @param {Function} props.onSubmit - ［提出する］ (current)
 * @returns {React.ReactElement} the card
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
        <div className={`${styles.card} ${styles.previous}`} data-testid="classroom-stream-current">
            <div className={styles.previousText}>
                <div className={styles.label}>
                    {current.dateLabel ? (
                        <FormattedMessage
                            defaultMessage="Current assignment {date}"
                            description="Label of the card of the open assignment on the student class stream (neither today's nor the last one), with its lesson date"
                            id="gui.classroom.stream.currentWithDate"
                            values={{ date: current.dateLabel }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Current assignment"
                            description="Label of the card of the open assignment on the student class stream (neither today's nor the last one)"
                            id="gui.classroom.stream.current"
                        />
                    )}
                </div>
                <div className={styles.previousName}>
                    <span className={styles.previousNameText} data-testid="classroom-stream-current-name">
                        {current.assignment.name || fallbackName || ''}
                    </span>
                    {showStatus && <StatusBadge status={status} />}
                </div>
            </div>
            <div className={styles.buttons}>
                <button
                    className={styles.previousButton}
                    data-testid="classroom-stream-current-continue"
                    disabled={isLoading}
                    type="button"
                    onClick={handleContinue}
                >
                    {lessonMain ? (
                        <FormattedMessage
                            defaultMessage="Continue the lesson"
                            description="Button on the open assignment card of the student class stream: open the lesson's challenges"
                            id="gui.classroom.stream.continueLesson"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Continue"
                            description="Button on the open assignment card of the student class stream: close and keep working on it"
                            id="gui.classroom.stream.continue"
                        />
                    )}
                </button>
                {canSubmit && (
                    <button
                        className={styles.previousButton}
                        data-testid="classroom-stream-current-submit"
                        disabled={isLoading}
                        type="button"
                        onClick={handleSubmit}
                    >
                        <FormattedMessage
                            defaultMessage="Submit"
                            description="Button on the previous assignment card of the student class stream: open it to submit"
                            id="gui.classroom.stream.submit"
                        />
                    </button>
                )}
            </div>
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

export { StudentStreamCurrent, StudentStreamPrevious, StudentStreamToday };
