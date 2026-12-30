/**
 * Student presence ("seated") for the classroom feature (issue #1197).
 *
 * `lastActiveAt` is refreshed only by join and verify-session (when the student
 * opens the page or the classroom modal, or shows the page again on another day) — there is deliberately no periodic heartbeat, to
 * keep API traffic down. "Seated" is therefore a rough hint: before approving a
 * seat-release (kick) request the teacher confirms in the classroom anyway.
 * The threshold lives here so every teacher view uses the same rule.
 */
import { localDateKey } from './classroom-class-list-summary.js';

/** The day of a lesson is the day in Japan, like the lesson date the server sets. */
const LESSON_TIME_ZONE = 'Asia/Tokyo';

/**
 * The day of a lesson a time falls on. The student's page uses it too, to tell that the day has changed.
 * @param {number} ms - time in ms epoch
 * @returns {string} the day in Japan (`YYYY-MM-DD`)
 */
const lessonDayKey = (ms) => localDateKey(ms, LESSON_TIME_ZONE);

/** How long after the last activity a member still counts as seated. */
const SEATED_THRESHOLD_MS = 60 * 60 * 1000;

/**
 * Whether a classroom member is currently at their seat.
 * A member who moved from this assignment to another one from the list carries
 * `movedAt` (issue #3855 / #4030). They are not seated here any more, even if an
 * old screen of this assignment refreshes `lastActiveAt` afterwards; the mark is
 * cleared when they move back or join again (the row is rewritten).
 * @param {?object} member - member row from the members API (`lastActiveAt` ISO string, optional `movedAt`)
 * @param {number} [now] - current time in ms epoch (defaults to Date.now())
 * @returns {boolean} true while the last activity is within SEATED_THRESHOLD_MS and the member has not moved away
 */
const isMemberSeated = (member, now = Date.now()) => {
    if (!member || !member.lastActiveAt) return false;
    if (member.movedAt) return false;
    const last = new Date(member.lastActiveAt).getTime();
    if (Number.isNaN(last)) return false;
    return now - last < SEATED_THRESHOLD_MS;
};

/**
 * Whether a member entered the assignment today (EPIC #5480 S2). In a following week the same assignment starts
 * from nobody: who joined last week counts again only after opening it. Opening it on the same device renews only
 * `lastActiveAt`, so `joinedAt` alone is not enough.
 * Who moved to another assignment on an earlier day is not here, even if an old screen of this one is still open
 * and renews `lastActiveAt`. Who entered and moved on today still counts as entered.
 * @param {?object} member - member row (`joinedAt`, `lastActiveAt`, optional `movedAt` and `left`)
 * @param {number} [now] - current time in ms epoch (defaults to Date.now())
 * @returns {boolean} true when the member entered today
 */
const isEnteredToday = (member, now = Date.now()) => {
    if (!member || member.left) return false;
    const today = lessonDayKey(now);
    const isToday = (iso) => {
        const ms = Date.parse(iso || '');
        return !Number.isNaN(ms) && lessonDayKey(ms) === today;
    };
    if (isToday(member.joinedAt)) return true;
    return isToday(member.lastActiveAt) && (!member.movedAt || isToday(member.movedAt));
};

export { SEATED_THRESHOLD_MS, isEnteredToday, isMemberSeated, lessonDayKey };
