import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { submittedWorkName } from '../../lib/classroom-work-name.js';
import styles from './classroom-modal.css';
import { getSubmissionStatus, statusIconMessages } from './classroom-status-icon.jsx';
import { SEAT_COLOR_MARKS, seatColorClass } from './seat-color-legend.jsx';

// 「seat-04」→ 4（「出席番号 4」と読む）。
const seatNumberOf = (memberId) => {
    const n = parseInt(String(memberId || '').replace('seat-', ''), 10);
    return Number.isNaN(n) ? memberId : n;
};

/**
 * 出した作品の名前の一覧（EPIC #5545 の A5）。先生が 1 人ずつ開かなくても、だれの・何のための作品かを見くらべて選べる。
 * メンバーの記録（`enrichMembers`）だけで出し、API は呼ばない。
 * @param {object} props - component props
 * @param {string} props.assignmentName - いまの課題名（印の無い古い提出の名前と見くらべる）
 * @param {?string} props.focusMemberId - 作品から戻ってきたときの席。その行（提出が無い席なら見出し）にフォーカスを置く
 * @param {Array<object>} props.members - メンバーの記録。退室した生徒（`left`）の提出も出す
 * @param {object} [props.messagesByLocale] - 言語ごとの訳（生徒と先生の画面の言語が違っても、はじめの題名を見分ける）
 * @param {Function} props.onSelect - (memberId) → その生徒の作品を開く
 * @returns {React.ReactElement} the list
 */
const TeacherWorkList = ({ assignmentName, focusMemberId = null, members, messagesByLocale, onSelect }) => {
    const intl = useIntl();
    const panelRef = useRef(null);
    const works = useMemo(
        () =>
            members
                .filter((m) => m.hasSubmission)
                .sort((a, b) => seatNumberOf(a.memberId) - seatNumberOf(b.memberId))
                .map((m) => ({
                    memberId: m.memberId,
                    name: submittedWorkName(m, assignmentName, messagesByLocale),
                    status: getSubmissionStatus(m),
                })),
        [members, assignmentName, messagesByLocale],
    );

    // 戻ってきたときだけ（一覧が出たとき 1 回）。はじめに開いたときは、フォーカスを取らない。
    useEffect(() => {
        if (!focusMemberId) return;
        const row = panelRef.current.querySelector(`button[data-member-id="${focusMemberId}"]`);
        (row || panelRef.current.querySelector('h4')).focus();
    }, []);

    const handleClick = useCallback((e) => onSelect(e.currentTarget.dataset.memberId), [onSelect]);

    return (
        <div className={styles.workList} data-testid="classroom-work-list" ref={panelRef}>
            <h4 className={styles.workListTitle} data-testid="classroom-work-list-title" tabIndex={-1}>
                <FormattedMessage
                    defaultMessage="Submitted work ({count})"
                    description="Members tab: title of the list of the submitted works with their names (#5722)"
                    id="gui.classroom.workList.title"
                    values={{ count: works.length }}
                />
            </h4>
            {works.length === 0 ? (
                <p className={styles.workListNote} data-testid="classroom-work-list-empty">
                    <FormattedMessage
                        defaultMessage="No work has been submitted yet. Click a seat number to view student details."
                        description="Members tab: the list of the submitted works is empty (#5722)"
                        id="gui.classroom.workList.empty"
                    />
                </p>
            ) : (
                <React.Fragment>
                    <ul className={styles.workListRows} data-testid="classroom-work-list-rows">
                        {works.map(({ memberId, name, status }) => (
                            <li key={memberId}>
                                <button
                                    className={styles.workListRow}
                                    data-member-id={memberId}
                                    data-testid={`classroom-work-list-${memberId}`}
                                    type="button"
                                    onClick={handleClick}
                                >
                                    <span
                                        className={`${styles.workListSeat} ${seatColorClass(styles, 'seatSwatch', status)}`}
                                        data-seat-color={status}
                                    >
                                        {seatNumberOf(memberId)}
                                        {/* 色だけで分けない（R5）。印は座席の凡例と同じ */}
                                        {status === 'returned' && (
                                            <span
                                                aria-label={intl.formatMessage(statusIconMessages.returned)}
                                                role="img"
                                            >
                                                {SEAT_COLOR_MARKS.returned}
                                            </span>
                                        )}
                                    </span>
                                    <span
                                        className={name ? styles.workListName : styles.workListNoName}
                                        data-testid="classroom-work-list-name"
                                    >
                                        {name || (
                                            <FormattedMessage
                                                defaultMessage="Name not changed"
                                                description="Members tab: the student submitted the work without writing its name (#5722)"
                                                id="gui.classroom.workList.noName"
                                            />
                                        )}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <p className={styles.workListNote} data-testid="classroom-work-list-hint">
                        <FormattedMessage
                            defaultMessage="Click one to open the work and the comment field."
                            description="Members tab: note under the list of the submitted works (#5722)"
                            id="gui.classroom.workList.hint"
                        />
                    </p>
                </React.Fragment>
            )}
        </div>
    );
};

TeacherWorkList.propTypes = {
    assignmentName: PropTypes.string,
    focusMemberId: PropTypes.string,
    members: PropTypes.arrayOf(PropTypes.object).isRequired,
    messagesByLocale: PropTypes.objectOf(PropTypes.object),
    onSelect: PropTypes.func.isRequired,
};

export { seatNumberOf };
export default TeacherWorkList;
