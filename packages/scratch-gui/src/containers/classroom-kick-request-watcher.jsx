import { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { answerPendingKickRequest, loadPendingKickRequest } from '../lib/classroom-kick-request-storage.js';
import { resetClassroomStudentViews } from '../lib/classroom-student-analytics.js';
import { openClassroomModal } from '../reducers/classroom.js';
import useKickRequestPolling from './use-kick-request-polling.js';
import useSwitchKickRequestPolling from './use-switch-kick-request-polling.js';

/**
 * Keeps watching a pending kick request while the classroom modal is closed
 * (#1198). The pending banner tells the student they may use Smalruby while
 * waiting, so the answer must still reach them: when the teacher approves
 * (or rejects) the request, the modal is reopened and picks up from the
 * request saved in localStorage — joining the freed seat automatically.
 *
 * A request to move to another assignment of the class (`toClassroomId`, EPIC #2704) is
 * watched too, with the session of the joined assignment (#3580). The answer is kept with the
 * saved request, so the reopened modal moves (or shows the rejection) without asking again.
 * @returns {null} renders nothing.
 */
const ClassroomKickRequestWatcher = () => {
    const dispatch = useDispatch();
    // Always mounted (unlike the modal), so it must survive embeds that omit
    // the classroom reducer.
    const sessionToken = useSelector((state) => state.scratchGui.classroom?.sessionToken || null);
    const classroomId = useSelector((state) => state.scratchGui.classroom?.classroomId || null);
    const hasSession = !!sessionToken;
    const [pending, setPending] = useState(() => loadPendingKickRequest());
    // Mounted exactly while the classroom modal is closed (gui.jsx), so this is where the GA
    // forgets the screens shown in the last opening: the next opening counts them again (#1831).
    useEffect(() => {
        resetClassroomStudentViews();
    }, []);

    const handleResult = useCallback(
        (outcome) => {
            if (outcome === 'waiting') return;
            setPending(null);
            if (outcome !== 'expired') dispatch(openClassroomModal());
        },
        [dispatch],
    );

    // A request made before joining (join code) and a request to move (`toClassroomId`) are
    // watched in different ways: the first while not joined, the second while joined.
    useKickRequestPolling({ pending, enabled: !!(pending && pending.joinCode), hasSession, onResult: handleResult });

    const handleSwitchResult = useCallback(
        (outcome) => {
            const kept = !!pending && answerPendingKickRequest(pending.requestId, outcome);
            setPending(null);
            // The request saved here expired (1h) or was cleared in another tab: the reopened modal
            // would have nothing to show, so do not open it.
            if (kept) dispatch(openClassroomModal());
        },
        [dispatch, pending],
    );
    useSwitchKickRequestPolling({ pending, sessionToken, classroomId, onResult: handleSwitchResult });
    return null;
};

export default ClassroomKickRequestWatcher;
