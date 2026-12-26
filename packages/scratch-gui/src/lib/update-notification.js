// === Smalruby: This file is Smalruby-specific (version update notification) ===

/**
 * Whether a student is taking part in a class (the same condition that hides
 * the welcome tooltip). A teacher's login is not counted here: it holds the
 * notification by itself (see nextUpdateNotification).
 * @param {object} props - Menu bar props.
 * @param {?string} props.classroomClassName - Class name while in a class.
 * @param {?number} props.classroomSeatNumber - Seat number while in a class.
 * @param {boolean} [props.classroomTeacherLoggedIn] - Whether a teacher is logged in.
 * @returns {boolean} True while a student is in a class.
 */
const isStudentInClass = ({ classroomClassName, classroomSeatNumber, classroomTeacherLoggedIn }) =>
    !!(classroomClassName && classroomSeatNumber) && !classroomTeacherLoggedIn;

/**
 * Decide the next state of the version update notification (the hatched logo
 * and the label after the tabs). While a student is in a class, the notification is held
 * back, so that a student does not reload in the middle of a lesson. While a
 * teacher is logged in, it is held back too: nothing should pop up on the screen
 * a teacher uses in class. During class hours (CLASS_HOURS, see
 * lib/class-hours.js) it is held back as well, so it does not cover what the
 * textbook shows (docs/design-system/textbook-layout.md). A held notification is
 * shown once nothing holds it back: no student is in a class, no teacher is
 * logged in, it is outside class hours, and the project has no unsaved changes.
 * @param {object} state - The current state.
 * @param {boolean} state.shown - Whether the notification is shown.
 * @param {boolean} state.pending - Whether a found update waits to be shown.
 * @param {boolean} state.projectChanged - Whether the project has unsaved changes.
 * @param {boolean} state.studentInClass - Whether a student is in a class.
 * @param {boolean} [state.teacherLoggedIn] - Whether a teacher is logged in.
 * @param {boolean} [state.classHours] - Whether it is class hours.
 * @returns {{shown: boolean, pending: boolean}} The next state.
 */
const nextUpdateNotification = ({ shown, pending, projectChanged, studentInClass, teacherLoggedIn, classHours }) => {
    if (studentInClass || teacherLoggedIn || classHours) {
        return { shown: false, pending: shown || pending };
    }
    if (pending && !projectChanged) {
        return { shown: true, pending: false };
    }
    return { shown, pending };
};

/**
 * Decide the state when the version checker finds a newer version.
 * @param {object} state - The current state (see nextUpdateNotification).
 * @returns {{shown: boolean, pending: boolean}} The next state.
 */
const updateNotificationOnFound = (state) =>
    nextUpdateNotification({ ...state, pending: state.pending || !state.shown });

export { isStudentInClass, nextUpdateNotification, updateNotificationOnFound };
