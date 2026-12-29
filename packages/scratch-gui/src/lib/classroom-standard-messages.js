/**
 * 標準課題の言葉（#3036・#3037）。課題のページに書く言葉は、作るとき（「標準課題から作成」）と
 * ［新しい版の内容にする］で同じものを使うので、部品とフックの両方から読めるようにここに置く。
 */
import { defineMessages } from 'react-intl';
import { COURSES, courseLessons, lessonNumberOf } from './lessons/courses.js';

export const standardMessages = defineMessages({
    title: {
        defaultMessage: 'Create from a standard assignment',
        description: 'Title of the screen that creates assignments from the standard assignments (#3036)',
        id: 'gui.classroom.standard.title',
    },
    loadFailed: {
        defaultMessage: 'Could not load the standard assignments. Check the network and try again.',
        description: 'The standard assignments (index.json / assignment.json) could not be loaded',
        id: 'gui.classroom.standard.loadFailed',
    },
    crumb: {
        defaultMessage: 'Standard assignments',
        description: 'Breadcrumb and create-menu item of the standard assignments (#3036)',
        id: 'gui.classroom.standard.crumb',
    },
    schoolAll: {
        defaultMessage: 'All',
        description: 'School type filter of the standard assignments: every school',
        id: 'gui.classroom.standard.schoolAll',
    },
    schoolEs: {
        defaultMessage: 'Elementary school',
        description: 'School type of a standard assignment: elementary school',
        id: 'gui.classroom.standard.schoolEs',
    },
    schoolJhs: {
        defaultMessage: 'Junior high school',
        description: 'School type of a standard assignment: junior high school',
        id: 'gui.classroom.standard.schoolJhs',
    },
    schoolHs: {
        defaultMessage: 'High school',
        description: 'School type of a standard assignment: high school',
        id: 'gui.classroom.standard.schoolHs',
    },
    schoolYear: {
        defaultMessage: '{year} edition',
        description: 'The school year of a standard assignment, to tell its editions apart (#5550)',
        id: 'gui.classroom.standard.schoolYear',
    },
    seriesVersion: {
        defaultMessage: 'version {version}',
        description: 'The version of a standard assignment series',
        id: 'gui.classroom.standard.seriesVersion',
    },
    metaSeparator: {
        defaultMessage: ' · ',
        description: 'Between the school type, the school year and the version of a standard assignment',
        id: 'gui.classroom.standard.metaSeparator',
    },
    previousEditions: {
        defaultMessage: 'Previous editions',
        description: 'Group of the standard assignments that a newer school year edition replaced (#5550)',
        id: 'gui.classroom.standard.previousEditions',
    },
    goal: {
        defaultMessage: 'Goal',
        description: 'The goal of a standard assignment (also written on the page of the created assignment)',
        id: 'gui.classroom.standard.goal',
    },
    project: {
        defaultMessage: 'Name of the work',
        description: 'The name of the work to submit (also written on the page of the created assignment)',
        id: 'gui.classroom.standard.project',
    },
    materials: {
        defaultMessage: 'Materials',
        description: 'The materials (PDF) of a standard assignment',
        id: 'gui.classroom.standard.materials',
    },
    kindWorksheet: {
        defaultMessage: 'Worksheet',
        description: 'Kind of a material of a standard assignment: worksheet',
        id: 'gui.classroom.standard.kindWorksheet',
    },
    kindWorksheetTeacher: {
        defaultMessage: 'Worksheet (sample answers)',
        description:
            'Kind of a material of a standard assignment: the worksheet for the teacher, with the answers filled in (#3471)',
        id: 'gui.classroom.standard.kindWorksheetTeacher',
    },
    kindRubric: {
        defaultMessage: 'Rubric',
        description: 'Kind of a material of a standard assignment: rubric',
        id: 'gui.classroom.standard.kindRubric',
    },
    kindMap: {
        defaultMessage: 'Map of Smalruby',
        description: 'Kind of a material of a standard assignment: the map of the Smalruby screen',
        id: 'gui.classroom.standard.kindMap',
    },
    kindScript: {
        defaultMessage: 'Script of the lesson',
        description: 'Kind of a material of a standard assignment: the script of the lesson for the teacher',
        id: 'gui.classroom.standard.kindScript',
    },
    kindUnitPage: {
        defaultMessage: 'Page of the unit',
        description:
            "A line of the materials of a standard assignment: the students' entrance page of the unit, opened at this time (#3442)",
        id: 'gui.classroom.standard.kindUnitPage',
    },
    audienceTeacherNote: {
        defaultMessage: "Not shown on the students' screen, but a public material",
        description:
            'Note next to the tag of a teacher-only material of a standard assignment: it is public (CC0), only not shown to students (#3442)',
        id: 'gui.classroom.standard.audienceTeacherNote',
    },
    lessonLine: {
        defaultMessage: '"{course}" lesson {numbers}',
        description: 'The lessons of a standard assignment: the course and the lesson numbers',
        id: 'gui.classroom.standard.lessonLine',
    },
    lessonChallenges: {
        defaultMessage: '{lesson} (challenge {numbers})',
        description:
            'The lessons of a standard assignment: a lesson whose challenges are narrowed, and the challenge numbers',
        id: 'gui.classroom.standard.lessonChallenges',
    },
});

const capitalize = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/**
 * 標準課題の資料の名前。目録の `kind` と `audience` から決める（課題ごとに文を書かない）。
 * 先生用（`audience` が `student` でない）の資料に、先生用の名前（`kind<Kind>Teacher`）があればそれを使う。
 * 生徒用と同じ種類の先生用の資料（ワークシートの記入例）を、名前で見分けられるようにする（#3471）。
 * @param {object} intl - react-intl
 * @param {object} file - 目録の資料（`kind`・`audience`）
 * @returns {string} 資料の名前（知らない種類は `kind` のまま）
 */
export const standardFileLabel = (intl, file) => {
    const key = `kind${capitalize(String(file.kind))}`;
    const teacherKey = `${key}Teacher`;
    if (file.audience !== 'student' && standardMessages[teacherKey]) {
        return intl.formatMessage(standardMessages[teacherKey]);
    }
    return standardMessages[key] ? intl.formatMessage(standardMessages[key]) : file.kind;
};

/**
 * 課題のページに書く言葉。渡された `intl` の言語で書く。
 * 先生の画面の `intl` を渡す（`ClassroomTeacherIntl` の中。言語はそこで決まる）。
 * @param {object} intl - react-intl（先生の画面のもの）
 * @returns {object} standardPageText の messages（課題のページに書く言葉）
 */
export const standardTextMessages = (intl) => {
    const format = (descriptor) => intl.formatMessage(descriptor);
    return {
        goal: format(standardMessages.goal),
        project: format(standardMessages.project),
        materials: format(standardMessages.materials),
        unitPage: format(standardMessages.kindUnitPage),
        kinds: {
            worksheet: format(standardMessages.kindWorksheet),
            rubric: format(standardMessages.kindRubric),
            map: format(standardMessages.kindMap),
            script: format(standardMessages.kindScript),
        },
    };
};

/**
 * 標準課題の `lessons` の 1 つのコースを、選ぶ画面の「レッスン」と同じ書き方にする
 * （「「チャットをつくろう」のレッスン 3」）。チャレンジを絞っているレッスンには、そのレッスンの中の
 * チャレンジの番号を付ける（「レッスン 3（チャレンジ 1）」）。名前が引けないものだけ id のまま出す。
 * @param {object} intl - react-intl
 * @param {object} entry - `lessons` の 1 つ（`course`・`lessons`・`challenges`）
 * @param {Array<object>} courses - コース（`lib/lessons/courses.js` の COURSES）
 * @returns {string} 表示する文
 */
const lessonEntryText = (intl, entry, courses) => {
    const lessonIds = entry.lessons || [];
    const challengeIds = entry.challenges || [];
    const course = courses.find((c) => c.id === entry.course);
    if (!course) return `${entry.course}: ${[...lessonIds, ...challengeIds].join(', ')}`;
    const picked = new Set(challengeIds);
    const known = new Set();
    const parts = [];
    // コースの中の順に並べる。チャレンジだけを挙げたレッスンも出す（standardLessonSetting と同じ）。
    for (const lesson of courseLessons(course)) {
        const ids = lesson.challenges.map((c) => c.id);
        const narrowed = ids.filter((id) => picked.has(id));
        narrowed.forEach((id) => known.add(id));
        if (lessonIds.includes(lesson.id)) known.add(lesson.id);
        if (narrowed.length === 0 && !lessonIds.includes(lesson.id)) continue;
        const number = String(lessonNumberOf(course, lesson));
        if (narrowed.length === 0 || narrowed.length === ids.length) {
            parts.push(number);
        } else {
            const numbers = narrowed.map((id) => ids.indexOf(id) + 1).join('・');
            parts.push(intl.formatMessage(standardMessages.lessonChallenges, { lesson: number, numbers }));
        }
    }
    const unknown = [...lessonIds, ...challengeIds].filter((id) => !known.has(id));
    return intl.formatMessage(standardMessages.lessonLine, {
        course: intl.formatMessage(course.name),
        numbers: [...parts, ...unknown].join('・'),
    });
};

/**
 * 標準課題の `lessons` を、選ぶ画面の「レッスン」と同じ書き方の文にする（［違いを見る］・#3413）。
 * @param {object} intl - react-intl
 * @param {?Array<object>} lessons - assignment.json の `lessons`
 * @param {Array<object>} [courses] - コース（テスト用）
 * @returns {string} 表示する文。レッスンが無ければ空
 */
export const standardLessonsText = (intl, lessons, courses = COURSES) =>
    (Array.isArray(lessons) ? lessons : [])
        .filter((entry) => entry && entry.course)
        .map((entry) => lessonEntryText(intl, entry, courses))
        .join(' / ');
