/**
 * Lets only one tab of the browser make a teacher's classes or assignments at a time (EPIC #5413 P7).
 *
 * Making reads what the server has and then makes what is not there. Two tabs doing it together both see the same
 * ones missing, and make each of them twice. The browser lets a Web Lock go by itself when the tab is closed or
 * crashes, so no old mark can keep the teacher out. Another browser or PC is not kept out.
 */
import { defineMessages } from 'react-intl';
import { teacherIdFromToken } from './classroom-class-label.js';

const tabLockMessages = defineMessages({
    busy: {
        defaultMessage: 'They are being created in another tab. When it has finished, press the button again.',
        description:
            'Classes or assignments are not created, because another tab of the browser is creating them now',
        id: 'gui.classroom.tabLock.busy',
    },
});

/**
 * @param {Error} error - what withTabLock threw
 * @returns {boolean} the work was not started, because another tab is doing it
 */
const isBusyInAnotherTab = (error) => !!(error && error.isBusyInAnotherTab);

/**
 * Do the work unless another tab is doing the same kind for the same teacher. The work has to read what the server
 * has by itself: what this tab read before may be from before the other tab made something.
 * @param {string} idToken - teacher ID token
 * @param {string} kind - what is made: `class` or `assignment`
 * @param {Function} work - `() => Promise`
 * @returns {Promise<*>} the result of the work; rejects with an error for isBusyInAnotherTab when it was not started
 */
const withTabLock = async (idToken, kind, work) => {
    const { locks } = window.navigator;
    if (!locks) return work();
    let answered = false;
    try {
        return await locks.request(
            // The login for development has no id.
            `smalruby:classroomMaking:${kind}:${teacherIdFromToken(idToken) || 'unknown'}`,
            { ifAvailable: true },
            (lock) => {
                answered = true;
                if (!lock) throw Object.assign(new Error('Busy in another tab'), { isBusyInAnotherTab: true });
                return work();
            },
        );
    } catch (err) {
        if (answered) throw err;
        // The browser does not let this page use locks: work as in one without them.
        return work();
    }
};

export { isBusyInAnotherTab, tabLockMessages, withTabLock };
