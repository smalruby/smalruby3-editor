/**
 * The course list of an assignment's lesson settings (#2794): the teacher
 * narrows the courses by audience (school grades) and category, and each row
 * shows the subject, grades, the number of challenges and the equipment.
 * Showing that a course is for elementary school happens here, not in the
 * students' lessons library (#2792).
 *
 * Pure functions only; the view is components/classroom-modal/lesson-settings-field.jsx.
 */
import { COURSE_CATEGORY_ORDER } from './lessons/courses.js';
import { HINT_TARGETS } from './lessons/hint-targets.js';

/**
 * The audience chips. `grades` is the range in the continuous numbering of
 * courses.js (小 1 = 1 … 中 3 = 9); a course matches when its range overlaps.
 */
export const AUDIENCE_FILTERS = Object.freeze([
    { id: 'all', grades: null },
    { id: 'elementary-middle', grades: [3, 4] },
    { id: 'elementary-upper', grades: [5, 6] },
    { id: 'junior-high', grades: [7, 9] },
]);

/** The category chips (null = すべて), in the order of the lessons library headings. */
export const CATEGORY_FILTERS = Object.freeze([null, ...COURSE_CATEGORY_ORDER]);

/**
 * Extensions that need a board on the desk. Other extensions (text to speech,
 * mesh) run in the browser, so they are not equipment.
 */
const EQUIPMENT_BY_EXTENSION = Object.freeze({
    microbit: 'microbit',
    microbitMore: 'microbit',
    smalrubotS1: 'studuino',
    g2s: 'akadako',
});

/**
 * @param {object} course - course
 * @param {string} audienceId - id of AUDIENCE_FILTERS
 * @returns {boolean} whether the course is for the chosen grades
 */
export const matchesAudience = (course, audienceId) => {
    const filter = AUDIENCE_FILTERS.find((f) => f.id === audienceId);
    if (!filter || !filter.grades) return true;
    const audience = course.audience;
    if (!audience) return false;
    const [from, to] = audience.grades;
    return from <= filter.grades[1] && to >= filter.grades[0];
};

/**
 * @param {Array<object>} courses - courses
 * @param {{audience: string, category: ?string}} filter - chosen chips
 * @returns {Array<object>} the courses that match both
 */
export const filterCourses = (courses, { audience, category }) =>
    courses.filter((course) => matchesAudience(course, audience) && (!category || course.category === category));

/**
 * The courses a teacher can give in a class: those with a challenge counted in the course. Lesson 0
 * (`warmupLessons`) is not given in a class, so a course with lesson 0 only (a new course whose lessons
 * come later, like the Ruby course R1 for now・#3045) has nothing to choose and is not listed.
 * @param {Array<object>} courses - courses
 * @returns {Array<object>} the courses with a counted challenge
 */
export const assignableCourses = (courses) => courses.filter((course) => courseChallengeCounts(course).total > 0);

/**
 * The rows of the list: the chosen course stays on top even when the chips
 * would hide it, so the teacher always sees what is chosen.
 * @param {Array<object>} courses - courses
 * @param {{audience: string, category: ?string}} filter - chosen chips
 * @param {?string} selectedId - the chosen course id
 * @returns {Array<object>} rows
 */
export const pickerCourses = (courses, filter, selectedId) => {
    const selected = selectedId ? courses.find((c) => c.id === selectedId) : null;
    const rows = filterCourses(courses, filter).filter((c) => c !== selected);
    return selected ? [selected, ...rows] : rows;
};

/**
 * @param {object} course - course
 * @returns {{total: number, required: number, advanced: number}} the challenges of the course by default mark
 */
export const courseChallengeCounts = (course) => {
    const challenges = course.lessons.flatMap((lesson) => lesson.challenges);
    const advanced = challenges.filter((c) => c.advanced).length;
    return { total: challenges.length, required: challenges.length - advanced, advanced };
};

/**
 * @param {*} goal - a goal (the conditions)
 * @returns {Array<object>} the conditions, with those inside the options of `anyOf` too
 */
const goalConditions = (goal) =>
    (Array.isArray(goal) ? goal : []).flatMap((g) =>
        g && g.type === 'anyOf' && Array.isArray(g.options) ? g.options.flatMap(goalConditions) : [g],
    );

/**
 * @param {object} challenge - challenge
 * @returns {Array<string>} extension ids the challenge starts with or asks to add
 */
const challengeExtensions = (challenge) => [
    ...((challenge.setup && challenge.setup.extensions) || []),
    ...goalConditions(challenge.goal)
        .filter((g) => g && g.type === 'extension')
        .map((g) => g.id),
];

/**
 * The equipment the course needs (「micro:bit が要る」 on the row).
 * @param {object} course - course
 * @returns {Array<string>} equipment keys ('microbit' | 'studuino' | 'akadako'), without duplicates
 */
export const courseEquipment = (course) => {
    const found = new Set();
    for (const lesson of course.lessons) {
        for (const challenge of lesson.challenges) {
            for (const id of challengeExtensions(challenge)) {
                if (EQUIPMENT_BY_EXTENSION[id]) found.add(EQUIPMENT_BY_EXTENSION[id]);
            }
        }
    }
    return [...found];
};

/**
 * Whether the course uses「生成AI に相談」(the row shows「生成AI を使う」next to the equipment・#4357). The
 * face (「AI に相談」) shows only in a class that uses generative AI, so the teacher must know it before
 * giving the course. A course uses it when a hint of its challenges points at the consult panel.
 * @param {object} course - course
 * @returns {boolean} whether a hint of the course points at「生成AI に相談」
 */
export const courseUsesGenai = (course) =>
    course.lessons.some((lesson) =>
        lesson.challenges.some((challenge) =>
            (challenge.steps || []).some((step) => step && step.target === HINT_TARGETS.GENAI),
        ),
    );
