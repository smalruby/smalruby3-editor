import { useEffect, useState } from 'react';
import { meshBoostMinutesLeft } from './mesh-boost-screen.js';
import { useMeshV2Presence } from './use-mesh-v2-presence.js';

// BOOST_CHANGED_EVENT of scratch-vm (extensions/scratch3_mesh_v2/boost.js)
const BOOST_CHANGED_EVENT = 'MESH_V2_BOOST_CHANGED';
const TICK_MS = 1000;
const IDLE = { state: 'idle', minutes: 0 };

const getMesh = (vm) => vm?.runtime?.peripheralExtensions?.meshV2;

const readStatus = (vm) => {
    const mesh = getMesh(vm);
    if (!mesh || typeof mesh.getBoostStatus !== 'function') return IDLE;
    const { state, remainingMs } = mesh.getBoostStatus();
    return { state, minutes: state === 'boosting' ? meshBoostMinutesLeft(remainingMs) : 0 };
};

/**
 * @param {?object} vm - the VM.
 * @returns {{state: string, minutes: number}} state is 'idle' (also while not connected), 'boosting'
 *   or 'resting'; minutes is the number to show while boosting. Re-rendered when one of them changes.
 */
const useMeshBoostStatus = (vm) => {
    const { connected } = useMeshV2Presence(vm);
    const [status, setStatus] = useState(() => readStatus(vm));
    const isBoosting = status.state === 'boosting';
    useEffect(() => {
        const runtime = vm && vm.runtime;
        if (!connected || !runtime || typeof runtime.on !== 'function') {
            // forget the last group, or its rocket is drawn once after connecting again
            setStatus((prev) => (prev.state === IDLE.state ? prev : IDLE));
            return () => {};
        }
        const update = () => {
            const next = readStatus(vm);
            setStatus((prev) => (prev.state === next.state && prev.minutes === next.minutes ? prev : next));
        };
        update();
        runtime.on(BOOST_CHANGED_EVENT, update);
        // The VM tells only when the state changes, so read the time left while boosting. It may also
        // get shorter on the way (another node knows the end better), so do not count it here.
        const timer = isBoosting ? setInterval(update, TICK_MS) : null;
        return () => {
            runtime.removeListener(BOOST_CHANGED_EVENT, update);
            clearInterval(timer);
        };
    }, [vm, connected, isBoosting]);
    return connected ? status : IDLE;
};

export { getMesh, useMeshBoostStatus };
