/**
 * Student presence ("seated") for the classroom feature (issue #1197).
 *
 * `lastActiveAt` is refreshed only by join and verify-session (when the student
 * opens the page or the classroom modal) — there is deliberately no periodic heartbeat, to
 * keep API traffic down. "Seated" is therefore a rough hint: before approving a
 * seat-release (kick) request the teacher confirms in the classroom anyway.
 * The threshold lives here so every teacher view uses the same rule.
 */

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

export { SEATED_THRESHOLD_MS, isMemberSeated };
