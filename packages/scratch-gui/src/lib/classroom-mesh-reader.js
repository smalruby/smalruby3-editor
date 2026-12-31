/**
 * Reads who is on the mesh for the teacher's screens (#5763). One reader for each assignment, shared by all
 * screens that show it: however many are open, an assignment is read once in 30 seconds, and only while a
 * screen shows it and the tab is visible (cost).
 */
import { fetchConnectedNodes } from './classroom-mesh-nodes.js';
import { onTeacherLoginEnded } from './classroom-teacher-session.js';

// Same interval as the members (TEACHER_PANEL_POLL_INTERVAL_MS).
const MESH_READ_INTERVAL_MS = 30 * 1000;

const EMPTY = Object.freeze({ nodes: null, readAt: null, failed: false });

/**
 * @param {object} options - options
 * @param {Function} options.read - reads the nodes of a domain, all or none: `(domain) => Promise<Array>`
 * @param {number} [options.intervalMs] - interval (tests)
 * @returns {{subscribe: Function, getSnapshot: Function, refresh: Function, reset: Function}} the reader
 */
const createMeshReader = ({ read, intervalMs = MESH_READ_INTERVAL_MS }) => {
    // domain -> {listeners, snapshot, timer, reading, lastReadAt}
    const entries = new Map();

    const isWatched = (entry) => entry.listeners.size > 0 && document.visibilityState !== 'hidden';

    const publish = (entry, snapshot) => {
        entry.snapshot = snapshot;
        for (const listener of [...entry.listeners]) listener();
    };

    const readNow = (domain, entry) => {
        clearTimeout(entry.timer);
        const readAt = Date.now();
        entry.lastReadAt = readAt;
        const reading = Promise.resolve()
            .then(() => read(domain))
            .then(
                (nodes) => ({ nodes, readAt, failed: false }),
                () => ({ ...entry.snapshot, failed: true }),
            )
            .then((snapshot) => {
                // Forgotten meanwhile (logout): this answer is of the teacher before.
                if (entry.reading !== reading) return;
                entry.reading = null;
                publish(entry, snapshot);
                schedule(domain, entry);
            });
        entry.reading = reading;
        return reading;
    };

    const schedule = (domain, entry) => {
        clearTimeout(entry.timer);
        if (entry.reading || !isWatched(entry)) return;
        // Within 0..interval even when the clock of this PC is set back.
        const passed = entry.lastReadAt === null ? intervalMs : Math.max(0, Date.now() - entry.lastReadAt);
        if (passed >= intervalMs) readNow(domain, entry);
        else entry.timer = setTimeout(() => readNow(domain, entry), intervalMs - passed);
    };

    const handleVisibility = () => {
        for (const [domain, entry] of entries) schedule(domain, entry);
    };
    let watchingVisibility = false;
    const watchVisibility = () => {
        const wanted = [...entries.values()].some((entry) => entry.listeners.size > 0);
        if (wanted === watchingVisibility) return;
        watchingVisibility = wanted;
        if (wanted) document.addEventListener('visibilitychange', handleVisibility);
        else document.removeEventListener('visibilitychange', handleVisibility);
    };

    return {
        /**
         * A screen shows this assignment: read it from now on.
         * @param {string} domain - mesh domain of the assignment
         * @param {Function} listener - called when the snapshot changes
         * @returns {Function} call it when the screen closes
         */
        subscribe: (domain, listener) => {
            if (!entries.has(domain)) {
                entries.set(domain, {
                    listeners: new Set(),
                    snapshot: EMPTY,
                    timer: null,
                    reading: null,
                    lastReadAt: null,
                });
            }
            const entry = entries.get(domain);
            // One screen may pass the same function twice; each call has its own end.
            const own = () => listener();
            entry.listeners.add(own);
            watchVisibility();
            schedule(domain, entry);
            return () => {
                entry.listeners.delete(own);
                watchVisibility();
                schedule(domain, entry);
            };
        },

        /**
         * @param {?string} domain - mesh domain of the assignment
         * @returns {{nodes: ?Array<object>, readAt: ?number, failed: boolean}} the last nodes read (null: none
         *   yet), when they were asked for (ms epoch), and whether the last read failed. They stay after the
         *   screens close, so they can be old. The same object until it changes.
         */
        getSnapshot: (domain) => (entries.get(domain) || { snapshot: EMPTY }).snapshot,

        /**
         * Read now (the ↻ button), or wait for the read that goes on.
         * @param {?string} domain - mesh domain of the assignment
         * @returns {Promise<void>} settled when the read is over, also when it failed
         */
        refresh: (domain) => {
            const entry = entries.get(domain);
            if (!entry || !isWatched(entry)) return Promise.resolve();
            return entry.reading || readNow(domain, entry);
        },

        /** Forget all and stop. Screens still open read again only after they subscribe again. */
        reset: () => {
            for (const [domain, entry] of [...entries]) {
                clearTimeout(entry.timer);
                entry.reading = null;
                entries.delete(domain);
                publish(entry, EMPTY);
                entry.listeners.clear();
            }
            watchVisibility();
        },
    };
};

const meshReader = createMeshReader({ read: (domain) => fetchConnectedNodes(domain) });
onTeacherLoginEnded(() => meshReader.reset());

export { MESH_READ_INTERVAL_MS, createMeshReader };
export default meshReader;
