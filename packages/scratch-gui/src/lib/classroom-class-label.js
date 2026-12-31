/**
 * Shared display format for a class (学級), spec'd by the teacher review:
 * 「%クラス名% %年度%年度 / %セクション%」 — the section part only when set.
 * Students see the same without the section. Truncation of long names is
 * the caller's job (CSS ellipsis), not this function's.
 * The school year goes through the same message as the class card
 * (「2026年度」/「2026ねんど」/「2026 school year」), so it follows the locale (#3536).
 */

const yearMessage = {
    defaultMessage: '{year} school year',
    description: 'School year label of a class',
    id: 'gui.classroom.classList.yearLabel',
};

/**
 * The school year in the current locale.
 * @param {object} intl - react-intl object
 * @param {number} year - school year
 * @returns {string} e.g. 2026年度
 */
const formatSchoolYear = (intl, year) => intl.formatMessage(yearMessage, { year });

/**
 * Teacher-facing label for a class.
 * @param {object} group - class summary ({name, year, section})
 * @param {object} intl - react-intl object
 * @returns {string} e.g. 技術 2026年度 / 2年1組
 */
const formatClassLabel = (group, intl) => {
    if (!group) return '';
    const base = `${group.name} ${formatSchoolYear(intl, group.year)}`;
    return group.section ? `${base} / ${group.section}` : base;
};

/**
 * The class in the purple header of class management (#5832): the name, and the part that tells the classes
 * apart — the section, or the school year for a class without one. Only the name may be cut when it is long.
 * @param {object} group - class summary ({name, year, section})
 * @param {object} intl - react-intl object
 * @returns {{name: string, detail: string}} e.g. {name: '技術', detail: '2年1組'}
 */
const headerClassLabelParts = (group, intl) => ({
    name: group.name,
    detail: group.section || formatSchoolYear(intl, group.year),
});

/**
 * Student-facing class name. Pre-v2 (develop) sessions have no classYear —
 * show the stored className unchanged for compatibility.
 * @param {string} className - class name from join/lookup
 * @param {number|null} classYear - school year from join/lookup (v2 only)
 * @param {object} intl - react-intl object
 * @returns {string} e.g. 技術 2026年度
 */
const formatStudentClassName = (className, classYear, intl) => {
    if (!className) return '';
    return typeof classYear === 'number' ? `${className} ${formatSchoolYear(intl, classYear)}` : className;
};

/**
 * The school year of a student session (the reducer, ClassroomModal → the class assignment list, #3583).
 * Pre-v2 (develop) sessions and broken values have no numeric classYear: null (show the class name alone).
 * @param {?object} source - the student session (stored or classroom state), a SET_SESSION action or a join/lookup response
 * @returns {?number} the school year, or null
 */
const studentClassYearOf = (source) => (typeof source?.classYear === 'number' ? source.classYear : null);

/**
 * The school year for the heading of the student's class assignment list (#3915). The list API returns the class's
 * current year, so a year the teacher changed after the student joined shows up; `null` there means the class has no
 * year. Older APIs (or a list not loaded yet) have no classYear: fall back to the year from joining.
 * @param {?object} classAssignments - GET /classrooms/{id}/class-assignments response
 * @param {?number} fallbackYear - the school year from joining (the session)
 * @returns {?number} the school year, or null
 */
const classAssignmentsYearOf = (classAssignments, fallbackYear) =>
    classAssignments && Object.prototype.hasOwnProperty.call(classAssignments, 'classYear')
        ? studentClassYearOf(classAssignments)
        : fallbackYear;

/**
 * The class name for the student's screens (the stream, welcome back) after the class assignment list is read (#4142).
 * Like the school year (`classAssignmentsYearOf`), the list API returns the class's current name, so a name the
 * teacher changed after the student joined shows up and matches the list heading. Older APIs, a broken value or a
 * list not loaded yet have no name: fall back to the name from joining.
 * @param {?object} classAssignments - GET /classrooms/{id}/class-assignments response
 * @param {?string} fallbackName - the class name from joining (the session)
 * @returns {string} the class name ('' when neither has one)
 */
const classAssignmentsClassNameOf = (classAssignments, fallbackName) => {
    const name = classAssignments?.className;
    if (typeof name === 'string' && name) return name;
    return fallbackName || '';
};

const claimsOf = (idToken) => {
    if (typeof idToken !== 'string') return {};
    const parts = idToken.split('.');
    if (parts.length !== 3) return {};
    try {
        return JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) || {};
    } catch (_e) {
        return {};
    }
};

/**
 * Best-effort teacher email from an OIDC ID token (Google/Microsoft JWT).
 * Dev-bypass tokens are opaque strings — returns null, callers hide the
 * label.
 * @param {string} idToken - raw ID token
 * @returns {string|null} email claim or null
 */
const teacherEmailFromToken = (idToken) => {
    const { email } = claimsOf(idToken);
    return typeof email === 'string' ? email : null;
};

/**
 * The teacher's opaque account id in an OIDC ID token: tells apart what each teacher left on a shared PC.
 * @param {string} idToken - raw ID token
 * @returns {string|null} sub claim, or null for a dev-bypass token
 */
const teacherIdFromToken = (idToken) => {
    const { sub } = claimsOf(idToken);
    return typeof sub === 'string' ? sub : null;
};

export {
    classAssignmentsClassNameOf,
    classAssignmentsYearOf,
    formatClassLabel,
    formatSchoolYear,
    formatStudentClassName,
    headerClassLabelParts,
    studentClassYearOf,
    teacherEmailFromToken,
    teacherIdFromToken,
};
