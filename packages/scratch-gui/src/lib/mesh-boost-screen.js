// What the screen decides about the mesh boost mode (#5222). The VM decides the rest
// (docs/mesh-v2/README.md「メッシュブーストモード」).

const MINUTE_MS = 60 * 1000;
const MAX_MINUTES = 3;

/**
 * The number shown next to the rocket: 3 for 2:59-2:00 left, 2 for 1:59-1:00, 1 for 0:59-0:00.
 * @param {number} remainingMs - time left of the boost.
 * @returns {number} 3, 2 or 1.
 */
const meshBoostMinutesLeft = (remainingMs) =>
    Math.min(MAX_MINUTES, Math.floor(Math.max(0, remainingMs) / MINUTE_MS) + 1);

/**
 * What the VM has to know from the screen. The play view of the phone (MobileGui) is always in
 * full screen and does not show the rocket, so it does not count as the full screen.
 * @param {object} state - the redux state.
 * @returns {{inAssignment: boolean, fullScreen: boolean}} the argument of `setBoostContext`.
 */
const meshBoostContextOf = (state) => {
    const { classroom, mode, textbookLayout } = state.scratchGui;
    return {
        inAssignment: !!(
            classroom &&
            classroom.role === 'student' &&
            classroom.classroomId &&
            classroom.sessionToken
        ),
        fullScreen: !!(mode && mode.isFullScreen) && !(textbookLayout && textbookLayout.mobileGui),
    };
};

export { meshBoostContextOf, meshBoostMinutesLeft };
