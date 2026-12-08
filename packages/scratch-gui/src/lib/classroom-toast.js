/**
 * How long a class management toast stays up (#3011).
 *
 * The result of an operation (「〜しました」) is told in a toast at the bottom left,
 * like Google Classroom's snackbar. A plain toast goes away after 5 seconds; one
 * with a button (「課題を開く」) stays 10 seconds so the teacher has time to press it.
 * The toast does not go away while the mouse is over it or the focus is inside it.
 * The rule is in docs/design-system/components/alerts.md.
 */

const CLASSROOM_TOAST_DURATION_MS = 5 * 1000;
const CLASSROOM_TOAST_ACTION_DURATION_MS = 10 * 1000;

/**
 * @param {object} params - inputs
 * @param {boolean} params.hasAction - the toast has a button (「課題を開く」 etc.)
 * @returns {number} milliseconds the toast stays up when nobody touches it
 */
const classroomToastDurationMs = ({ hasAction }) =>
    hasAction ? CLASSROOM_TOAST_ACTION_DURATION_MS : CLASSROOM_TOAST_DURATION_MS;

export { CLASSROOM_TOAST_ACTION_DURATION_MS, CLASSROOM_TOAST_DURATION_MS, classroomToastDurationMs };
