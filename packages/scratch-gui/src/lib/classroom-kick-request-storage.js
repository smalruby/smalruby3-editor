/**
 * Pending kick request persistence (student side).
 *
 * The student may submit a request to free up an occupied seat, then close
 * the tab or reload before the teacher acts. We persist {joinCode,
 * seatNumber, requestId, createdAt} to localStorage so the seat-selection
 * screen can keep showing the "依頼中" banner across reloads.
 *
 * The record expires after KICK_REQUEST_FRESH_WINDOW_MS (default 1 hour) to
 * match the backend KICK_REQUEST_TTL_SECONDS. After that, the seat may
 * still be occupied but the local record is no longer useful — drop it.
 */

const STORAGE_KEY = 'smalruby:classroom:kickRequest';
const KICK_REQUEST_FRESH_WINDOW_MS = 60 * 60 * 1000;
const KICK_REQUEST_ANSWERS = ['approved', 'rejected'];

const hasLocalStorage = () => typeof window !== 'undefined' && !!window.localStorage;

const loadPendingKickRequest = () => {
    if (!hasLocalStorage()) return null;
    let raw;
    try {
        raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
    if (!raw) return null;
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        try {
            window.localStorage.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
        return null;
    }
    // A request for the assignment to move to (EPIC #2704) carries toClassroomId instead of joinCode.
    if (!data || !data.requestId || !(data.joinCode || data.toClassroomId) || !data.seatNumber || !data.createdAt) {
        return null;
    }
    const age = Date.now() - new Date(data.createdAt).getTime();
    if (Number.isNaN(age) || age > KICK_REQUEST_FRESH_WINDOW_MS || age < 0) {
        // Stale beyond the backend TTL — drop it.
        try {
            window.localStorage.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
        return null;
    }
    return data;
};

const savePendingKickRequest = (request) => {
    if (!hasLocalStorage()) return;
    if (!request || !request.requestId || !(request.joinCode || request.toClassroomId) || !request.seatNumber) return;
    const payload = {
        requestId: request.requestId,
        ...(request.joinCode
            ? { joinCode: request.joinCode }
            : { toClassroomId: request.toClassroomId, toName: request.toName || null }),
        // Asked from the look back screen (EPIC #5514): how to go on once the seat is free.
        ...(request.reflection ? { reflection: request.reflection } : {}),
        // Asked from the submit confirmation (#6019): go on to submit there once the seat is free.
        ...(request.submit ? { submit: true } : {}),
        seatNumber: request.seatNumber,
        reason: request.reason || null,
        createdAt: request.createdAt || new Date().toISOString(),
        // The teacher's answer seen while the classroom modal was closed (#3580): the reopened
        // modal acts on it without asking the server again.
        ...(KICK_REQUEST_ANSWERS.includes(request.answer) ? { answer: request.answer } : {}),
    };
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
        // ignore quota errors etc.
    }
};

/**
 * Keep the teacher's answer with the saved request (#3580). Only the request still saved is
 * answered: a request cleared or replaced meanwhile is left alone.
 * @param {string} requestId - the request that was answered
 * @param {string} answer - `approved` or `rejected`
 * @returns {boolean} whether the answer was kept (false: no such request is saved any more).
 */
const answerPendingKickRequest = (requestId, answer) => {
    if (!KICK_REQUEST_ANSWERS.includes(answer)) return false;
    const pending = loadPendingKickRequest();
    if (!pending || pending.requestId !== requestId) return false;
    savePendingKickRequest({ ...pending, answer });
    return true;
};

const clearPendingKickRequest = () => {
    if (!hasLocalStorage()) return;
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
        // ignore
    }
};

export {
    STORAGE_KEY as KICK_REQUEST_STORAGE_KEY,
    KICK_REQUEST_FRESH_WINDOW_MS,
    loadPendingKickRequest,
    savePendingKickRequest,
    answerPendingKickRequest,
    clearPendingKickRequest,
};
