/**
 * クラスの［いまの様子］のタブ（EPIC #2704・#2989）。座席（出席番号）を格子に並べ、席ごとに
 * いま開いている課題（1 時間以内に参加か verify-session した課題のうち、いちばん新しいもの）を
 * 課題ごとの色で塗る。色だけで伝えないよう、席には課題名の文字を入れ、凡例を格子の下に置く（R5）。
 * メッシュを使っている課題では、つながっていない席に「未接続」の札を付け、右上に数を出す（#5764）。
 * ニックネームは出さない（出席番号だけ）。画面の決まりは docs/classroom/ui-ux.md の「クラスの課題を選ぶ」。
 */
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useClassroomsMesh } from '../../containers/use-classroom-mesh-status.js';
import { summarizeGridMesh } from '../../lib/classroom-mesh-status.js';
import { presenceGrid, presenceLegend } from '../../lib/classroom-today-assignment.js';
import styles from './classroom-modal.css';

/** 開いている間に読み直す間隔（課題詳細の自動更新と同じ 30 秒）。 */
const PRESENCE_REFRESH_MS = 30 * 1000;

const nameOf = (classroom) => classroom.assignmentName || classroom.className || '';

const MeshOffTag = () => (
    <span className={styles.presenceMeshOff}>
        <FormattedMessage
            defaultMessage="Off mesh"
            description="Short tag on a seat of the Now tab: this student is not on the mesh yet (#5764)"
            id="gui.classroom.board.nowMeshOff"
        />
    </span>
);

/**
 * 席の番号。「出席番号01」と札が 1 行に並ばない幅では、番号だけを見せる（どちらを見せるかは CSS）。
 * 読み上げは、どの幅でも「出席番号01」。
 * @param {object} props The props.
 * @param {string} props.label The seat in words.
 * @param {number} props.seatNumber The seat number.
 * @returns {React.ReactElement} The number.
 */
const SeatNumber = ({ label, seatNumber }) => (
    <>
        <span className={styles.presenceSeatLabel}>{label}</span>
        <span aria-hidden="true" className={styles.presenceSeatShort}>
            {seatNumber}
        </span>
    </>
);

SeatNumber.propTypes = {
    label: PropTypes.string.isRequired,
    seatNumber: PropTypes.number.isRequired,
};

const TeacherPresenceTab = ({ classrooms, failed, seats, studentCount, onOpenSeat }) => {
    const intl = useIntl();
    const handleClick = useCallback(
        (e) => onOpenSeat(e.currentTarget.dataset.classroomId, Number(e.currentTarget.dataset.seat)),
        [onOpenSeat],
    );
    const legend = presenceLegend(seats, classrooms);
    const colorById = new Map(legend.map((entry) => [entry.classroom.classroomId, entry.colorIndex]));
    const grid = presenceGrid(seats, classrooms, studentCount);
    const loaded = Array.isArray(seats);
    const meshById = useClassroomsMesh(legend.map((entry) => entry.classroom));
    const mesh = summarizeGridMesh({ grid, meshById, now: Date.now() });

    return (
        <div className={styles.presenceScreen} data-testid="classroom-board-now">
            <div className={styles.presenceHead}>
                <p className={styles.presenceLead}>
                    <FormattedMessage
                        defaultMessage="Which assignment each seat has open now (within an hour). Press a seat to see it."
                        description="One line at the top of the Now tab of a class"
                        id="gui.classroom.board.nowLead"
                    />
                </p>
                {mesh && mesh.failed ? (
                    <span className={styles.presenceMeshFailed} data-testid="classroom-board-now-mesh-failed">
                        <FormattedMessage
                            defaultMessage="Could not read the mesh status"
                            description="Teacher status panel: the last read of the mesh failed; the old numbers stay (#5763)"
                            id="gui.classroomTeacherPanel.meshFailed"
                        />
                    </span>
                ) : null}
                {mesh ? (
                    <span className={styles.presenceMeshCount} data-testid="classroom-board-now-mesh">
                        <FormattedMessage
                            defaultMessage="Mesh {connected} / {total}"
                            description="Teacher status panel: students on the mesh / seated students (#5763)"
                            id="gui.classroomTeacherPanel.mesh"
                            values={{
                                connected: mesh.counts ? mesh.counts.connected : '-',
                                total: mesh.counts ? mesh.counts.total : '-',
                            }}
                        />
                    </span>
                ) : null}
            </div>
            {failed ? (
                <p className={styles.presenceNotice} data-testid="classroom-board-now-failed">
                    <FormattedMessage
                        defaultMessage="Could not read where the students are. It is read again in 30 seconds."
                        description="One line on the Now tab when reading the presence failed"
                        id="gui.classroom.board.nowFailed"
                    />
                </p>
            ) : null}
            {!loaded && !failed ? (
                <p className={styles.presenceNotice} data-testid="classroom-board-now-loading">
                    <FormattedMessage
                        defaultMessage="Loading…"
                        description="Shown while the counts of an opened assignment row load"
                        id="gui.classroom.board.rowLoading"
                    />
                </p>
            ) : null}
            {loaded ? (
                // R6 の例外（座席の数で長さが変わる）: この枠の中だけスクロールする。
                <div className={styles.presenceGridFrame}>
                    <ul className={styles.presenceGrid} data-testid="classroom-board-now-grid">
                        {grid.map(({ seatNumber, classroom }) => {
                            const seatLabel = intl.formatMessage(
                                {
                                    defaultMessage: 'Seat {seat}',
                                    description: 'Seat number on a seat of the Now tab',
                                    id: 'gui.classroom.board.nowSeat',
                                },
                                { seat: String(seatNumber).padStart(2, '0') },
                            );
                            if (!classroom) {
                                return (
                                    <li
                                        key={seatNumber}
                                        className={styles.presenceSeatEmpty}
                                        data-testid={`classroom-board-now-seat-${seatNumber}`}
                                        title={seatLabel}
                                    >
                                        <span className={styles.presenceSeatNumber}>
                                            <SeatNumber label={seatLabel} seatNumber={seatNumber} />
                                        </span>
                                        <span className={styles.presenceSeatName}>{'—'}</span>
                                    </li>
                                );
                            }
                            const name = nameOf(classroom);
                            return (
                                <li key={seatNumber}>
                                    <button
                                        className={`${styles.presenceSeat} ${
                                            styles[`presenceColor${colorById.get(classroom.classroomId) || 0}`]
                                        }`}
                                        data-classroom-id={classroom.classroomId}
                                        data-seat={seatNumber}
                                        data-testid={`classroom-board-now-seat-${seatNumber}`}
                                        title={`${seatLabel} ${name}`}
                                        type="button"
                                        onClick={handleClick}
                                    >
                                        <span className={styles.presenceSeatNumber}>
                                            <SeatNumber label={seatLabel} seatNumber={seatNumber} />
                                            {mesh && mesh.missing.has(seatNumber) ? <MeshOffTag /> : null}
                                        </span>
                                        <span className={styles.presenceSeatName}>{name}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : null}
            {loaded ? (
                <ul className={styles.presenceLegend} data-testid="classroom-board-now-legend">
                    {legend.map((entry) => (
                        <li
                            key={entry.classroom.classroomId}
                            className={styles.presenceLegendItem}
                            data-testid={`classroom-board-now-legend-${entry.classroom.classroomId}`}
                        >
                            <span
                                aria-hidden="true"
                                className={`${styles.presenceSwatch} ${styles[`presenceColor${entry.colorIndex}`]}`}
                            />
                            <FormattedMessage
                                defaultMessage="{name} ({count})"
                                description="Legend entry of the Now tab: an assignment and how many seats have it open"
                                id="gui.classroom.board.nowLegendEntry"
                                values={{ name: nameOf(entry.classroom), count: entry.count }}
                            />
                        </li>
                    ))}
                    <li className={styles.presenceLegendItem}>
                        <FormattedMessage
                            defaultMessage="— = not open"
                            description="Legend entry of the Now tab: what a seat with a dash means"
                            id="gui.classroom.board.nowLegendNone"
                        />
                    </li>
                    {mesh ? (
                        <li className={styles.presenceLegendItem} data-testid="classroom-board-now-legend-mesh">
                            <MeshOffTag />
                            <FormattedMessage
                                defaultMessage="= not connected to mesh yet"
                                description="Legend entry of the Now tab, after the tag (nowMeshOff): what the tag means (#5764)"
                                id="gui.classroom.board.nowLegendMeshOff"
                            />
                        </li>
                    ) : null}
                </ul>
            ) : null}
        </div>
    );
};

TeacherPresenceTab.propTypes = {
    /** そのクラスのアクティブな課題（［授業］の並び。色の順もこの並び）。 */
    classrooms: PropTypes.arrayOf(PropTypes.object).isRequired,
    /** 直前の読み込みに失敗したか（前に読んだ席は残して出す）。 */
    failed: PropTypes.bool,
    /** `GET /classroom-groups/{groupId}/presence` の `seats`。まだ読んでいなければ null。 */
    seats: PropTypes.arrayOf(
        PropTypes.shape({
            classroomId: PropTypes.string,
            lastActiveAt: PropTypes.string,
            seatNumber: PropTypes.number,
        }),
    ),
    /** クラスの人数（出席番号の数）。無ければ読んだ席だけを並べる。 */
    studentCount: PropTypes.number,
    /** 席を押したとき `(classroomId, seatNumber)`。その課題のメンバータブでその席を開く。 */
    onOpenSeat: PropTypes.func.isRequired,
};

export default TeacherPresenceTab;
export { PRESENCE_REFRESH_MS };
