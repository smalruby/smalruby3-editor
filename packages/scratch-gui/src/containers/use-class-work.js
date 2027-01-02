/**
 * The long work of a class: making its standard assignments, or archiving it (#5912).
 *
 * While it goes on, the teacher cannot move to another screen of class management: the answer
 * changes the screen of that class, and would pull the teacher back or change another class.
 * 「← エディタに戻る」 can be pressed, and unmounts the screen, so whether it goes on and what
 * came of it are kept here, once, by the container that stays mounted.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** For a board shown without the container (a test of one screen): the work just runs. */
export const NO_CLASS_WORK = {
    lastStandard: null,
    running: null,
    clearLastStandard: () => {},
    dropToldStandard: () => {},
    isRunning: () => false,
    runArchive: (_groupId, job) => job(),
    runStandard: (_groupId, job) => job(),
    tellStandard: () => {},
};

/**
 * @param {?string} groupId - the class shown now
 * @returns {object} the work:
 *   `running`: the work of the class shown ('standard' / 'archive'), or null.
 *   `isRunning()`: the same, read at the time of the call.
 *   `runStandard(groupId, job)`: `job` resolves to `{made, found, firstId, skipped, busy, failed}`, kept in
 *   `lastStandard`.
 *   `runArchive(groupId, job, onSaved)`: `onSaved` runs only when `job` resolves to true and the teacher is still there.
 *   `lastStandard`: what came of the last `runStandard` of the class shown, until `clearLastStandard()`. `late`: the
 *   login expired in the middle, so the teacher may have moved: tell it, but do not move the screen.
 *   `tellStandard()`: the board shows the notice of `lastStandard` now. `dropToldStandard()`: that notice is gone.
 *   `stop()`: the login expired; nothing stays off, and what was made is still told: also when its notice was on
 *   the screen, which the login screen takes away.
 *   `forget()`: the teacher left; the answer on its way is not for the next one.
 */
const useClassWork = (groupId) => {
    const [work, setWork] = useState(null);
    const [lastStandard, setLastStandard] = useState(null);
    const workRef = useRef(null);
    const toldRef = useRef(null);
    const teacherRef = useRef(0);
    const groupIdRef = useRef(groupId);
    groupIdRef.current = groupId;

    const change = useCallback((next) => {
        workRef.current = next;
        setWork(next);
    }, []);
    // `onEnd` runs in the same turn as the end of the work, so the screen is never shown in between.
    const run = useCallback(
        async (kind, workGroupId, job, onEnd) => {
            if (workRef.current) return null;
            const mine = { kind, groupId: workGroupId };
            const teacher = teacherRef.current;
            change(mine);
            let result = null;
            try {
                result = await job();
                return result;
            } finally {
                const isCurrent = workRef.current === mine;
                if (isCurrent) change(null);
                if (result && teacher === teacherRef.current && groupIdRef.current === workGroupId) {
                    onEnd(result, isCurrent);
                }
            }
        },
        [change],
    );
    const runStandard = useCallback(
        (workGroupId, job) => {
            if (!workRef.current) setLastStandard(null);
            return run('standard', workGroupId, job, (result, isCurrent) => {
                // Late, and another work goes on already: that one is what the teacher waits for.
                if (isCurrent || !workRef.current) {
                    setLastStandard({ ...result, groupId: workGroupId, late: !isCurrent });
                }
            });
        },
        [run],
    );
    const runArchive = useCallback(
        (workGroupId, job, onSaved) =>
            run('archive', workGroupId, job, (_saved, isCurrent) => {
                if (isCurrent) onSaved();
            }),
        [run],
    );
    const dropToldStandard = useCallback(() => {
        toldRef.current = null;
    }, []);
    const clearLastStandard = useCallback(() => {
        dropToldStandard();
        setLastStandard(null);
    }, [dropToldStandard]);
    const tellStandard = useCallback(() => {
        toldRef.current = lastStandard;
        setLastStandard(null);
    }, [lastStandard]);
    const isRunning = useCallback(() => !!workRef.current && workRef.current.groupId === groupIdRef.current, []);
    const stop = useCallback(() => {
        change(null);
        if (toldRef.current) setLastStandard({ ...toldRef.current, late: true });
        dropToldStandard();
    }, [change, dropToldStandard]);
    const forget = useCallback(() => {
        teacherRef.current += 1;
        change(null);
        clearLastStandard();
    }, [change, clearLastStandard]);
    // Told on the class it was made in, right after; not when the teacher comes back to it much later.
    useEffect(() => clearLastStandard, [groupId, clearLastStandard]);

    const running = work && work.groupId === groupId ? work.kind : null;
    return useMemo(
        () => ({
            lastStandard,
            running,
            clearLastStandard,
            dropToldStandard,
            forget,
            isRunning,
            runArchive,
            runStandard,
            stop,
            tellStandard,
        }),
        [
            lastStandard,
            running,
            clearLastStandard,
            dropToldStandard,
            forget,
            isRunning,
            runArchive,
            runStandard,
            stop,
            tellStandard,
        ],
    );
};

export default useClassWork;
