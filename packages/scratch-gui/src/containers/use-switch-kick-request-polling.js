import { useEffect, useRef } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { evaluateSwitchKickPoll } from '../lib/classroom-class-assignments.js';
import { KICK_REQUEST_POLL_INTERVAL_MS } from '../lib/classroom-seat-selection.js';
import useDocumentVisible from './use-document-visible.js';

/**
 * Watch a kick request for the assignment to move to (EPIC #2704,
 * `GET /classrooms/{id}/switch/kick-request/{requestId}`) every 5 seconds and report the
 * teacher's answer. Shared by the classroom modal and the background watcher that runs while
 * the modal is closed (#3580).
 *
 * The student stays joined to the current assignment meanwhile, so this runs only with a
 * session (unlike the request made before joining). It stops while the tab is hidden and
 * checks right away when the tab comes back. A request that already carries an answer is
 * not asked again.
 * @param {object} args - arguments.
 * @param {?object} args.pending - the saved request ({requestId, toClassroomId, ...}).
 * @param {?string} args.sessionToken - the session of the joined assignment.
 * @param {?string} args.classroomId - the joined assignment.
 * @param {Function} args.onResult - called once with `approved` or `rejected`.
 */
const useSwitchKickRequestPolling = ({ pending, sessionToken, classroomId, onResult }) => {
    const visible = useDocumentVisible();
    const onResultRef = useRef(onResult);
    onResultRef.current = onResult;

    const active = !!(pending && pending.toClassroomId && !pending.answer && sessionToken && classroomId && visible);

    const wasHiddenRef = useRef(false);
    useEffect(() => {
        if (!visible) wasHiddenRef.current = true;
    }, [visible]);

    useEffect(() => {
        if (!active) return () => {};
        const firstDelay = wasHiddenRef.current ? 0 : KICK_REQUEST_POLL_INTERVAL_MS;
        wasHiddenRef.current = false;
        let cancelled = false;
        let timer = null;
        const tick = async () => {
            let result;
            try {
                result = await classroomAPI.getSwitchKickRequest(
                    sessionToken,
                    classroomId,
                    pending.requestId,
                    pending.toClassroomId,
                );
            } catch {
                result = null;
            }
            if (cancelled) return;
            const outcome = evaluateSwitchKickPoll(result);
            if (outcome === 'approved' || outcome === 'rejected') {
                onResultRef.current(outcome);
                return;
            }
            // Waiting, or a network blip: ask again on the next tick.
            timer = setTimeout(tick, KICK_REQUEST_POLL_INTERVAL_MS);
        };
        timer = setTimeout(tick, firstDelay);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [active, pending, sessionToken, classroomId]);
};

export default useSwitchKickRequestPolling;
