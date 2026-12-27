import { useEffect, useState } from 'react';
import { SEAT_CALL_TEACHER_MS, seatWaitRemaining } from '../../lib/classroom-seat-selection.js';

/**
 * 席を待って 1 分たったか（たったら、先生を呼ぶように伝える）。
 * 開き直しても数え直さないように、依頼を送った時刻から数える。
 * @param {?string} createdAt - 依頼を送った時刻（ISO 8601）。待っていなければ null
 * @returns {boolean} 1 分たったら true
 */
const useCallTeacher = (createdAt) => {
    const [callTeacher, setCallTeacher] = useState(
        () => !!createdAt && seatWaitRemaining(createdAt, Date.now()) <= 0,
    );
    useEffect(() => {
        const remaining = createdAt ? seatWaitRemaining(createdAt, Date.now()) : SEAT_CALL_TEACHER_MS;
        setCallTeacher(remaining <= 0);
        if (!createdAt || remaining <= 0) return () => {};
        const timer = setTimeout(() => setCallTeacher(true), remaining);
        return () => clearTimeout(timer);
    }, [createdAt]);
    return callTeacher;
};

export default useCallTeacher;
