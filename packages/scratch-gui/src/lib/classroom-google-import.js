/**
 * Importing Google Classroom classes (courses) together (EPIC #5413): which ones to show, how to
 * divide them, which ones 「全部選ぶ」 takes, and what class is made from each.
 * Google has no field for the grade or the school year, so both are read from the name and the section.
 */

/** Limits of the classroom API (infra/smalruby-classroom: MAX_GROUP_NAME_LENGTH / MAX_STUDENT_COUNT). */
const MAX_NAME_LENGTH = 50;
const MAX_SEATS = 50;

/** The seats when the number of students cannot be read. The server cannot make an assignment without seats. */
const DEFAULT_SEATS = 40;

/** The first year of Reiwa is 2019. */
const REIWA_OFFSET = 2018;

// Full width → half width, lower case, and one kind of hyphen between digits (「３ー２」 → 「3-2」).
const normalize = (text) =>
    String(text || '')
        .normalize('NFKC')
        .toLowerCase()
        .replace(/(\d)[‐‑‒–—−ー](?=\d)/g, '$1-');

const courseText = (course) => `${normalize(course.section)} ${normalize(course.name)}`;

/** 「令和9年度」「令和9年」「R9」: a year, not a grade. */
const ERA_YEAR = /(令和|(?:^|[^a-z])r)\s*(\d{1,2})(年度?)?/g;

/**
 * The grade in 「2年1組」 or 「2-1」, the section first. 「2026年度」 is not grade 6.
 * @param {object} course - `{name, section}`
 * @returns {?number} 1 to 9, or null when it cannot be read
 */
const courseGrade = (course) => {
    const text = courseText(course).replace(ERA_YEAR, ' ');
    const match = text.match(/(?:^|\D)([1-9])(?:年(?!度)|-\d{1,2}(?![\d年]))/);
    return match ? Number(match[1]) : null;
};

/**
 * Is the class named after an earlier school year (「技術2026」「令和8年度 技術」)?
 * @param {object} course - `{name, section}`
 * @param {number} year - this school year
 * @returns {boolean} true when the latest year in the name is before this year
 */
const isPastYearCourse = (course, year) => {
    const text = courseText(course);
    const years = [...text.matchAll(/(?:^|\D)(20\d\d)(?!\d)/g)].map((m) => Number(m[1]));
    for (const [, era, number, suffix] of text.matchAll(ERA_YEAR)) {
        // 「R2」 alone may be a room: read it as a year only with 年.
        if (era === '令和' || suffix) years.push(REIWA_OFFSET + Number(number));
    }
    return years.length > 0 && Math.max(...years) < year;
};

/**
 * The classes that have every word of the search box in the name or the section.
 * @param {Array<object>} courses - the classes of Google Classroom
 * @param {string} query - what is in the search box
 * @returns {{courses: Array<object>, fallback: boolean}} `fallback`: none matched, so all of them
 */
const matchCourses = (courses, query) => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const found = courses.filter((course) => {
        const text = `${normalize(course.name)}\n${normalize(course.section)}`.replace(/[^\S\n]/g, '');
        return words.every((word) => text.includes(word));
    });
    return found.length > 0 || courses.length === 0
        ? { courses: found, fallback: false }
        : { courses, fallback: true };
};

/**
 * The class already made from a course for this school year. A class moved to the next year counts too.
 * @param {Array<object>} groups - the teacher's classes, the co-managed ones included
 * @param {string} courseId - the course
 * @param {number} year - this school year
 * @returns {?object} the class, or null
 */
const findImportedGroup = (groups, courseId, year) =>
    groups.find((g) => g.googleClassroomCourseId === courseId && g.status !== 'archived' && g.year >= year) || null;

/**
 * How each class is shown and whether it can be chosen.
 * @param {Array<object>} courses - all the classes of Google Classroom
 * @param {object} context - what the choice depends on
 * @param {Array<object>} context.groups - the teacher's classes
 * @param {number} context.year - this school year
 * @returns {Array<object>} `{course, grade, past, imported, importedArchived, importedBefore, showCreated, selectable,
 *   auto}`; `importedArchived`: imported for this school year, and archived; `auto`: 「全部選ぶ」 takes it
 */
const classifyCourses = (courses, { groups, year }) => {
    const labelOf = (course) => `${normalize(course.name).trim()}\n${normalize(course.section).trim()}`;
    const sameLabel = new Map();
    for (const course of courses) {
        const label = labelOf(course);
        sameLabel.set(label, [...(sameLabel.get(label) || []), course]);
    }
    const createdAt = (course) => Date.parse(course.creationTime) || 0;
    return courses.map((course) => {
        const twins = sameLabel.get(labelOf(course)).filter((c) => c.courseId !== course.courseId);
        const past = isPastYearCourse(course, year);
        const imported = !!findImportedGroup(groups, course.courseId, year);
        // The rest are archived or of an earlier year: chosen by hand only, so as not to make a second one unknowingly.
        const others = imported ? [] : groups.filter((g) => g.googleClassroomCourseId === course.courseId);
        const importedArchived = others.some((g) => g.year >= year);
        const importedBefore = others.length > 0 && !importedArchived;
        const older = twins.some((c) => createdAt(c) > createdAt(course));
        return {
            course,
            grade: courseGrade(course),
            past,
            imported,
            importedArchived,
            importedBefore,
            showCreated: twins.length > 0 && createdAt(course) > 0,
            selectable: !imported,
            auto: !imported && !past && others.length === 0 && !older,
        };
    });
};

/**
 * Divide the classes by grade, with the ones of earlier years at the end.
 * @param {Array<object>} items - from classifyCourses
 * @returns {Array<{key: (number|string), items: Array<object>}>} the key is a grade, `'other'` (no grade
 *   while others have one), `'all'` (no grade could be read) or `'past'`
 */
const groupCourses = (items) => {
    const current = items.filter((i) => !i.past);
    const grades = [...new Set(current.map((i) => i.grade).filter(Boolean))].sort((a, b) => a - b);
    return [
        ...grades.map((grade) => ({ key: grade, items: current.filter((i) => i.grade === grade) })),
        { key: grades.length > 0 ? 'other' : 'all', items: current.filter((i) => !i.grade) },
        { key: 'past', items: items.filter((i) => i.past) },
    ].filter((section) => section.items.length > 0);
};

// Cut without leaving half of a surrogate pair (an emoji) at the end.
const cut = (text) =>
    String(text || '')
        .trim()
        .slice(0, MAX_NAME_LENGTH)
        .replace(/[\uD800-\uDBFF]$/, '')
        .trim();

/**
 * What to send to make a class from a course.
 * @param {object} course - `{courseId, name, section, studentCount}`
 * @param {number} year - this school year
 * @returns {{name: string, year: number, options: object}} arguments of classroomAPI.createGroup
 */
const buildImportRequest = (course, year) => {
    const section = cut(course.section);
    return {
        name: cut(course.name),
        year,
        options: {
            googleClassroomCourseId: course.courseId,
            studentCount: Math.min(course.studentCount > 0 ? course.studentCount : DEFAULT_SEATS, MAX_SEATS),
            ...(section ? { section } : {}),
        },
    };
};

/**
 * Why the number of seats of an imported class is not the number of its students (P13).
 * @param {object} course - `{studentCount}`
 * @param {object} group - the class made from it
 * @returns {?string} 'unknown' (the students could not be counted), 'over' (more than the seats), or null
 */
const seatNoteOf = (course, group) => {
    if (!(course.studentCount > 0)) return group.studentCount === DEFAULT_SEATS ? 'unknown' : null;
    return course.studentCount > MAX_SEATS && group.studentCount === MAX_SEATS ? 'over' : null;
};

/**
 * Is the note of the import still true? The teacher may have changed the seats in the class settings since.
 * @param {?string} note - from seatNoteOf
 * @param {object} group - the class now
 * @returns {?string} the note, or null
 */
const seatNoteNow = (note, group) =>
    note && group.studentCount === (note === 'over' ? MAX_SEATS : DEFAULT_SEATS) ? note : null;

/**
 * Does the teacher have a usable class of the year, co-managed ones included?
 * @param {Array<object>} groups - the teacher's classes
 * @param {number} year - the school year
 * @returns {boolean} false: the class list leads with the import
 */
const hasClassOfYear = (groups, year) => groups.some((g) => g.status !== 'archived' && g.year === year);

export {
    DEFAULT_SEATS,
    MAX_SEATS,
    buildImportRequest,
    classifyCourses,
    courseGrade,
    findImportedGroup,
    groupCourses,
    hasClassOfYear,
    isPastYearCourse,
    matchCourses,
    seatNoteNow,
    seatNoteOf,
};
