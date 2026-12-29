/* eslint-env jest */
/**
 * 標準課題（assignments/）から課題を作る部品（#3036・EPIC #2086）: JSON を読む・選んだものを並べる・
 * 課題の内容（ページ・レッスン・standardSource）に変える。
 */
import fs from 'fs';
import path from 'path';
import {
    MAX_TOPIC_NAME_LENGTH,
    buildStandardCreations,
    compareStandardVersions,
    fetchStandardAssignment,
    fetchStandardIndex,
    filterUnitsBySchool,
    findStandardTime,
    initialStandardSchool,
    isStandardTopicSection,
    newerStandardVersion,
    orderStandardSelection,
    pagesWithStandardContent,
    sameStandardSource,
    standardAssignmentContent,
    standardAssignmentDiff,
    standardAssignmentsBaseUrl,
    standardFileUrl,
    standardFilesFor,
    standardLessonSetting,
    standardMarkNumbers,
    standardPageText,
    standardTimeNumbers,
    standardTeacherFiles,
    standardTimeBaseUrl,
    standardTopicName,
    standardUnitEntryUrl,
} from '../../../src/lib/classroom-standard-assignments.js';
import {
    assignmentLibraryFocus,
    assignmentProgress,
    normalizeAssignmentLesson,
} from '../../../src/lib/lessons/assignment-progress.js';
import { COURSES } from '../../../src/lib/lessons/courses.js';

const ROOT = path.resolve(__dirname, '../../../../../assignments');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const INDEX = readJson('index.json');
// 標準課題の版は直すたびに上がるので、テストに版を書かずに index.json から取る。
const CHAT_UNIT = INDEX.units.find((one) => one.name === 'chat');
const CHAT_VERSION = CHAT_UNIT.version;
const BASE = 'https://smalruby.app/assignments/';
const MESSAGES = {
    goal: 'めあて',
    project: '作品の名前',
    materials: '資料',
    unitPage: '単元のページ',
    kinds: { worksheet: 'ワークシート', rubric: '評価規準', map: 'スモウルビーの地図', script: '台本' },
};

const okFetch = (body) => jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(body) }));

describe('standardAssignmentsBaseUrl', () => {
    test('resolves assignments/ against the page (the branch preview has a path)', () => {
        expect(standardAssignmentsBaseUrl('https://smalruby.app/')).toBe(BASE);
        expect(standardAssignmentsBaseUrl('https://preview.smalruby.app/foo/index.html?x=1')).toBe(
            'https://preview.smalruby.app/foo/assignments/',
        );
    });
});

describe('fetching', () => {
    test('reads index.json from the same origin', async () => {
        const fetchFn = okFetch(INDEX);
        await expect(fetchStandardIndex(BASE, fetchFn)).resolves.toBe(INDEX);
        expect(fetchFn).toHaveBeenCalledWith(`${BASE}index.json`);
    });

    test('reads assignment.json of the fixed version: <unit>/v<version>/<time>/', async () => {
        const fetchFn = okFetch({});
        await fetchStandardAssignment(BASE, { unit: 'chat', name: 'intro', version: '1.0.0' }, fetchFn);
        expect(fetchFn).toHaveBeenLastCalledWith(`${BASE}chat/v1.0.0/intro/assignment.json`);
        expect(standardTimeBaseUrl(BASE, { unit: 'chat', name: 'intro', version: '1.2.3' })).toBe(
            `${BASE}chat/v1.2.3/intro/`,
        );
    });

    test('rejects when the file is missing', async () => {
        const fetchFn = jest.fn(() => Promise.resolve({ ok: false, status: 404 }));
        await expect(fetchStandardIndex(BASE, fetchFn)).rejects.toThrow('404');
    });
});

describe('filterUnitsBySchool', () => {
    test('all, or only one school type', () => {
        expect(filterUnitsBySchool(INDEX, 'all')).toHaveLength(INDEX.units.length);
        const es = filterUnitsBySchool(INDEX, 'es');
        expect(es.length).toBeGreaterThan(0);
        expect(es.every((u) => u.schoolType === 'es')).toBe(true);
        expect(filterUnitsBySchool(null, 'all')).toEqual([]);
    });
});

describe('findStandardTime', () => {
    test('the unit and the time of an id <unit>-<time> (a unit name has hyphens too)', () => {
        const found = findStandardTime(INDEX, 'sensor-control-auto-light');
        expect(found.unit.name).toBe('sensor-control');
        expect(found.time.name).toBe('auto-light');
        expect(findStandardTime(INDEX, 'chat-message').time.number).toBe(3);
    });

    test('follows moved: a time id, or a unit name', () => {
        const index = {
            ...INDEX,
            moved: [
                { kind: 'time', from: 'chat-hello', to: 'chat-intro' },
                { kind: 'unit', from: 'talk', to: 'chat' },
            ],
        };
        expect(findStandardTime(index, 'chat-hello').time.id).toBe('chat-intro');
        expect(findStandardTime(index, 'talk-message').time.id).toBe('chat-message');
        expect(findStandardTime(index, 'talk-hello').time.id).toBe('chat-intro');
    });

    test('null for an unknown id (an old id of the former catalog), or a loop of moved', () => {
        expect(findStandardTime(INDEX, 'jhs-tech-d2-chat-01-intro')).toBeNull();
        expect(findStandardTime(null, 'chat-intro')).toBeNull();
        const loop = {
            units: [],
            moved: [
                { kind: 'time', from: 'a-x', to: 'a-y' },
                { kind: 'time', from: 'a-y', to: 'a-x' },
            ],
        };
        expect(findStandardTime(loop, 'a-x')).toBeNull();
    });
});

describe('initialStandardSchool', () => {
    test('starts with the school type chosen last time (#3431)', () => {
        expect(initialStandardSchool(INDEX, 'jhs')).toBe('jhs');
        expect(initialStandardSchool(INDEX, 'es')).toBe('es');
        expect(initialStandardSchool(INDEX, 'all')).toBe('all');
    });

    test('back to all when the remembered type is not in the catalog', () => {
        // 高校の単元（koshien）が入ったので、高校の単元を除いた一覧で確かめる
        const noHighSchool = { ...INDEX, units: INDEX.units.filter((u) => u.schoolType !== 'hs') };
        expect(initialStandardSchool(noHighSchool, 'hs')).toBe('all');
        expect(initialStandardSchool(INDEX, 'hs')).toBe('hs');
        expect(initialStandardSchool({ units: [{ name: 'x', schoolType: 'es' }] }, 'jhs')).toBe('all');
        expect(initialStandardSchool(INDEX, null)).toBe('all');
        expect(initialStandardSchool(null, 'jhs')).toBe('all');
    });

    test('back to all when the remembered type has no assignments', () => {
        const index = {
            units: [
                { name: 'x', schoolType: 'jhs', times: [] },
                { name: 'y', schoolType: 'es' },
            ],
        };
        expect(initialStandardSchool(index, 'jhs')).toBe('all');
        expect(initialStandardSchool(index, 'es')).toBe('all');
    });
});

describe('orderStandardSelection', () => {
    test('unit order of index.json and time order of the unit, whatever order they were checked in', () => {
        const ordered = orderStandardSelection(INDEX, [
            'chat-message',
            'kyou-kara-programmer-first-step',
            'chat-intro',
        ]);
        expect(ordered.map((x) => x.time.id)).toEqual([
            'kyou-kara-programmer-first-step',
            'chat-intro',
            'chat-message',
        ]);
        expect(ordered[1].unit.name).toBe('chat');
    });

    test('unknown ids are dropped', () => {
        expect(orderStandardSelection(INDEX, ['nope'])).toEqual([]);
    });
});

describe('standardLessonSetting', () => {
    test('the challenges of the listed lessons, every one to clear', () => {
        const lesson = standardLessonSetting(
            [{ course: 'chat-wo-tsukurou', lessons: ['chat-l1'] }],
            { submitProject: true },
            COURSES,
        );
        const course = COURSES.find((c) => c.id === 'chat-wo-tsukurou');
        const l1 = course.lessons.find((l) => l.id === 'chat-l1');
        expect(lesson).toEqual({
            courseId: 'chat-wo-tsukurou',
            challengeIds: l1.challenges.map((c) => c.id),
            requiredChallengeIds: [],
            completion: { type: 'all', count: null },
            submitWork: true,
            scoring: null,
        });
    });

    test('challenges narrow their lesson; the other lessons come whole', () => {
        const lesson = standardLessonSetting(
            [{ course: 'chat-wo-tsukurou', lessons: ['chat-l3', 'chat-l4'], challenges: ['chat-l3-mesh-signal'] }],
            {},
            COURSES,
        );
        const course = COURSES.find((c) => c.id === 'chat-wo-tsukurou');
        const l4 = course.lessons.find((l) => l.id === 'chat-l4');
        expect(lesson.challengeIds).toEqual(['chat-l3-mesh-signal', ...l4.challenges.map((c) => c.id)]);
    });

    test('required: only those are needed to clear, the other challenges are for early finishers', () => {
        const lesson = standardLessonSetting(
            [
                {
                    course: 'chat-wo-tsukurou',
                    lessons: ['chat-l1'],
                    challenges: ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch'],
                    required: ['chat-l1-sequence', 'not-in-the-challenges'],
                },
            ],
            { submitProject: true },
            COURSES,
        );
        expect(lesson).toMatchObject({
            challengeIds: ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch'],
            requiredChallengeIds: ['chat-l1-sequence'],
            completion: { type: 'count', count: 1 },
        });
        // 必須だけできれば課題クリア（作品を提出できる）。早い人向けだけでは、ならない
        const cleared = (id) =>
            assignmentProgress(normalizeAssignmentLesson(lesson), { challenges: { [id]: { completedAt: 'x' } } })
                .cleared;
        expect(cleared('chat-l1-sequence')).toBe(true);
        expect(cleared('chat-l1-repeat')).toBe(false);
    });

    // 生徒の「次はこれ！」（assignmentLibraryFocus）は challengeIds の並び順に進む
    const nextOrder = (lessons) => {
        const lesson = normalizeAssignmentLesson(standardLessonSetting(lessons, {}, COURSES));
        const progress = { challenges: {} };
        const order = [];
        let after = null;
        for (let i = 0; i < lesson.challengeIds.length; i++) {
            after = assignmentLibraryFocus(lesson, progress, after).nextChallengeId;
            order.push(after);
            progress.challenges[after] = { completedAt: 'x' };
        }
        return order;
    };

    test('the students are guided through the required challenges before the ones for early finishers', () => {
        expect(
            nextOrder([
                {
                    course: 'chat-wo-tsukurou',
                    lessons: ['chat-l1', 'chat-l3'],
                    challenges: ['chat-l1-sequence', 'chat-l1-repeat', 'chat-l1-branch', 'chat-l3-local-message'],
                    required: ['chat-l1-sequence', 'chat-l3-local-message'],
                },
            ]),
        ).toEqual(['chat-l1-sequence', 'chat-l3-local-message', 'chat-l1-repeat', 'chat-l1-branch']);
    });

    test('the students are guided in the order the lessons are listed, not in the order of the course', () => {
        expect(
            nextOrder([
                {
                    course: 'chat-wo-tsukurou',
                    lessons: ['chat-l4', 'chat-l1'],
                    challenges: ['chat-l4-send-repeat', 'chat-l4-both-ways', 'chat-l1-read-diagram'],
                },
            ]),
        ).toEqual(['chat-l4-send-repeat', 'chat-l4-both-ways', 'chat-l1-read-diagram']);
    });

    test('the assignments of the 2026 units keep the order of the course', () => {
        const order = COURSES.flatMap((c) => c.lessons.flatMap((l) => l.challenges.map((ch) => ch.id)));
        INDEX.units
            .filter((unit) => unit.schoolYear === 2026)
            .flatMap((unit) => unit.times.map((time) => readJson(`${unit.name}/${time.name}/assignment.json`)))
            .map((a) => standardLessonSetting(a.lessons, {}, COURSES))
            .filter(Boolean)
            .forEach(({ challengeIds }) =>
                expect(challengeIds).toEqual(order.filter((id) => challengeIds.includes(id))),
            );
    });

    test('the warm-up lesson (lesson 0) is not a lesson setting', () => {
        const lesson = standardLessonSetting(
            [{ course: 'kyou-kara-programmer', lessons: ['blocks-l0', 'blocks-l1'] }],
            { submitProject: false },
            COURSES,
        );
        expect(lesson.challengeIds.some((id) => id.startsWith('blocks-l0'))).toBe(false);
        expect(lesson.challengeIds.length).toBeGreaterThan(0);
        expect(lesson.submitWork).toBe(false);
    });

    test('null without lessons, or for a course this editor does not know', () => {
        expect(standardLessonSetting(undefined, {}, COURSES)).toBeNull();
        expect(standardLessonSetting([], {}, COURSES)).toBeNull();
        expect(standardLessonSetting([{ course: 'nope', lessons: ['x'] }], {}, COURSES)).toBeNull();
    });

    test('every lessons of the published standard assignments become a lesson setting', () => {
        for (const unit of INDEX.units) {
            for (const time of unit.times) {
                const a = readJson(`${unit.name}/${time.name}/assignment.json`);
                if (!a.lessons || a.lessons.length === 0) continue;
                const lesson = standardLessonSetting(a.lessons, { submitProject: !!a.submit.project }, COURSES);
                expect(lesson).not.toBeNull();
                expect(lesson.challengeIds.length).toBeGreaterThan(0);
            }
        }
    });
});

describe('files', () => {
    const a = readJson('chat/intro/assignment.json');

    test('the student files only, or every file', () => {
        expect(standardFilesFor(a, 'student').map((f) => f.file)).toEqual(['student/worksheet.pdf']);
        expect(standardFilesFor(a, 'all').map((f) => f.file)).toEqual([
            'student/worksheet.pdf',
            'teacher/worksheet.pdf',
        ]);
        expect(standardFilesFor({}, 'all')).toEqual([]);
    });

    test('the URL of a file keeps the version: <unit>/v<version>/<time>/<file>', () => {
        expect(standardFileUrl(BASE, a, 'student/worksheet.pdf')).toBe(
            `${BASE}chat/v${a.version}/intro/student/worksheet.pdf`,
        );
    });

    test("the students' entrance of the unit opens the time as today", () => {
        expect(standardUnitEntryUrl(BASE, a)).toBe(`${BASE}chat/#intro`);
    });
});

describe('standardPageText', () => {
    test('title, goal, the name of the work, the student materials and the entrance of the unit', () => {
        const a = readJson('chat/intro/assignment.json');
        const text = standardPageText(a, { baseUrl: BASE, messages: MESSAGES });
        expect(text.split('\n')).toEqual([
            a.title,
            `*めあて*: ${a.goal}`,
            `作品の名前: 【${a.submit.project}】`,
            '資料:',
            `・ワークシート ${BASE}chat/v${a.version}/intro/student/worksheet.pdf`,
            `・単元のページ ${BASE}chat/#intro`,
        ]);
        // 先生用の資料は生徒にも返る課題の内容に入れない。
        expect(text).not.toContain('teacher/');
    });

    test('no line for the work when nothing is submitted', () => {
        const a = readJson('kyou-kara-programmer/first-step/assignment.json');
        const text = standardPageText(a, { baseUrl: BASE, messages: MESSAGES });
        expect(text).not.toContain('作品の名前');
        expect(text).toContain('・スモウルビーの地図 ');
        expect(text).not.toContain('script.pdf');
    });

    test('fits the 500 characters of a page by shortening the goal', () => {
        const a = { ...readJson('chat/intro/assignment.json'), goal: 'あ'.repeat(600) };
        const text = standardPageText(a, { baseUrl: BASE, messages: MESSAGES });
        expect(text.length).toBeLessThanOrEqual(500);
        expect(text).toContain('…');
        expect(text).toContain('worksheet.pdf');
        expect(text).toContain(`${BASE}chat/#intro`);
    });
});

describe('standardAssignmentContent', () => {
    test('name, one page, the lesson and where it came from', () => {
        const a = readJson('chat/input-output/assignment.json');
        const content = standardAssignmentContent(a, { baseUrl: BASE, messages: MESSAGES, courses: COURSES });
        expect(content.assignmentName).toBe(a.title);
        expect(content.pages).toHaveLength(1);
        expect(content.pages[0].text).toContain(a.goal);
        expect(content.lesson.courseId).toBe('chat-wo-tsukurou');
        expect(content.standardSource).toEqual({ id: a.id, version: a.version });
        expect(content.starterUrl).toBeNull();
    });

    test('a starter of the standard assignment is the starter of the assignment', () => {
        const a = { ...readJson('chat/intro/assignment.json'), starter: 'student/starter.sb3' };
        const content = standardAssignmentContent(a, { baseUrl: BASE, messages: MESSAGES, courses: COURSES });
        expect(content.starterUrl).toBe(`${BASE}chat/v${a.version}/intro/student/starter.sb3`);
    });

    test('a long title is cut to the 50 characters of an assignment name', () => {
        const a = { ...readJson('chat/intro/assignment.json'), title: 'あ'.repeat(60) };
        expect(
            standardAssignmentContent(a, { baseUrl: BASE, messages: MESSAGES, courses: COURSES }).assignmentName,
        ).toHaveLength(50);
    });
});

describe('topics and marks', () => {
    test('the topic of a series is its title, at most 50 characters', () => {
        expect(standardTopicName({ title: '双方向性' })).toBe('双方向性');
        expect(standardTopicName({ title: 'あ'.repeat(60) })).toHaveLength(MAX_TOPIC_NAME_LENGTH);
    });

    describe('which rows carry the mark (#3424)', () => {
        const std = (classroomId, id) => ({ classroomId, standardSource: { id, version: '1.0.0' } });
        const marks = (classrooms) => standardMarkNumbers(classrooms, INDEX);

        test('one assignment of a unit: no mark', () => {
            expect(marks([std('a', 'kyou-kara-programmer-first-step')])).toEqual({});
        });

        test('only the same time of a unit: no mark', () => {
            expect(marks([std('a', 'chat-intro'), std('b', 'chat-intro'), { classroomId: 'c' }])).toEqual({});
        });

        test('two times or more of a unit: the numbers of the catalog', () => {
            expect(
                marks([
                    std('a', 'chat-intro'),
                    std('b', 'chat-input-output'),
                    std('c', 'chat-input-output'),
                    { classroomId: 'd', standardSource: null },
                ]),
            ).toEqual({ a: 1, b: 2, c: 2 });
        });

        test('two units mixed: only the unit with two times or more', () => {
            expect(
                marks([
                    std('a', 'kyou-kara-programmer-first-step'),
                    std('b', 'chat-intro'),
                    std('c', 'chat-message'),
                    std('d', 'weird'),
                ]),
            ).toEqual({ b: 1, c: 3 });
        });

        test('a unit name with hyphens is one unit', () => {
            expect(marks([std('a', 'sensor-control-intro'), std('b', 'sensor-control-auto-light')])).toEqual({
                a: 1,
                b: 3,
            });
        });

        test('standardTimeNumbers: the number of every assignment made from the catalog (#3470)', () => {
            expect(
                standardTimeNumbers(
                    [
                        std('a', 'kyou-kara-programmer-first-step'),
                        std('b', 'chat-input-output'),
                        { classroomId: 'c' },
                    ],
                    INDEX,
                ),
            ).toEqual({ a: 1, b: 2 });
            expect(standardTimeNumbers([std('a', 'chat-intro')], null)).toEqual({});
        });

        test('no marks without the catalog, or without assignments', () => {
            expect(standardMarkNumbers([std('a', 'chat-intro'), std('b', 'chat-message')], null)).toEqual({});
            expect(standardMarkNumbers(null, INDEX)).toEqual({});
        });
    });

    test('a topic section is from the standard assignments when all of its assignments are', () => {
        const std = { standardSource: { id: 'a-01-x', version: '1.0.0' } };
        expect(isStandardTopicSection({ topic: 't', classrooms: [std, std] })).toBe(true);
        expect(isStandardTopicSection({ topic: 't', classrooms: [std, {}] })).toBe(false);
        expect(isStandardTopicSection({ topic: null, classrooms: [std] })).toBe(false);
        expect(isStandardTopicSection({ topic: 't', classrooms: [] })).toBe(false);
    });
});

describe('buildStandardCreations', () => {
    const fileFetch = () =>
        jest.fn((url) => {
            const rel = url.slice(BASE.length).replace(/\/v\d+\.\d+\.\d+\//, '/');
            return Promise.resolve({ ok: true, json: () => Promise.resolve(readJson(rel)) });
        });

    test('a whole unit: the unit order, the unit topic, the first one on top', async () => {
        const ids = ['chat-input-output', 'chat-intro'];
        const fetchFn = fileFetch();
        const now = Date.parse('2026-12-07T03:00:00.000Z');
        const list = await buildStandardCreations({
            index: INDEX,
            ids,
            baseUrl: BASE,
            messages: MESSAGES,
            courses: COURSES,
            fetchFn,
            now,
        });
        expect(fetchFn).toHaveBeenCalledWith(`${BASE}chat/v${CHAT_VERSION}/intro/assignment.json`);
        expect(list.map((c) => c.standardSource)).toEqual([
            { id: 'chat-intro', version: CHAT_VERSION },
            { id: 'chat-input-output', version: CHAT_VERSION },
        ]);
        expect(list.map((c) => c.topic)).toEqual([CHAT_UNIT.title, CHAT_UNIT.title]);
        expect(list.map((c) => c.number)).toEqual([1, 2]);
        // 授業日は未定（#3470）。未定の課題は sortDate の古い順に並ぶので、1 時間めをいちばん古くする。
        expect(list.map((c) => c.lessonDateUndecided)).toEqual([true, true]);
        expect(list[0].sortDate < list[1].sortDate).toBe(true);
    });

    test('one assignment goes without a topic', async () => {
        const list = await buildStandardCreations({
            index: INDEX,
            ids: ['chat-intro'],
            baseUrl: BASE,
            messages: MESSAGES,
            courses: COURSES,
            fetchFn: fileFetch(),
        });
        expect(list).toHaveLength(1);
        expect(list[0].topic).toBeNull();
    });

    test('fails when an assignment.json cannot be read', async () => {
        const fetchFn = jest.fn(() => Promise.resolve({ ok: false, status: 404 }));
        await expect(
            buildStandardCreations({
                index: INDEX,
                ids: ['chat-intro'],
                baseUrl: BASE,
                messages: MESSAGES,
                courses: COURSES,
                fetchFn,
            }),
        ).rejects.toThrow('404');
    });
});

// ---- #3037: 先生用の資料と新しい版の知らせ ----

describe('compareStandardVersions', () => {
    test('compares x.y.z as numbers', () => {
        expect(compareStandardVersions('0.1.2', '0.1.10')).toBeLessThan(0);
        expect(compareStandardVersions('1.0.0', '0.9.9')).toBeGreaterThan(0);
        expect(compareStandardVersions('0.1.1', '0.1.1')).toBe(0);
        expect(compareStandardVersions('0.2', '0.2.0')).toBe(0);
    });
});

describe('newerStandardVersion', () => {
    // 単元の版が 1.2.0 まで上がった目録: intro は 1.1.0 で変わり、message は 1.0.0 のまま変わっていない。
    const index = {
        units: [
            {
                name: 'chat',
                version: '1.2.0',
                times: [
                    { id: 'chat-intro', name: 'intro', number: 1, contentVersion: '1.1.0' },
                    { id: 'chat-message', name: 'message', number: 3, contentVersion: '1.0.0' },
                    { id: 'chat-mesh', name: 'mesh', number: 4 },
                ],
            },
        ],
        moved: [],
    };
    test('the version of the unit when the content of the time changed after the kept version', () => {
        expect(newerStandardVersion({ id: 'chat-intro', version: '1.0.0' }, index)).toBe('1.2.0');
    });
    test('null when the unit version went up but the time did not change (#3442)', () => {
        expect(newerStandardVersion({ id: 'chat-message', version: '1.0.0' }, index)).toBeNull();
        expect(newerStandardVersion({ id: 'chat-intro', version: '1.1.0' }, index)).toBeNull();
    });
    test('without contentVersion, the version of the unit decides', () => {
        expect(newerStandardVersion({ id: 'chat-mesh', version: '1.0.0' }, index)).toBe('1.2.0');
        expect(newerStandardVersion({ id: 'chat-mesh', version: '1.2.0' }, index)).toBeNull();
    });
    test('the published catalog has nothing newer than its own versions', () => {
        expect(newerStandardVersion({ id: 'chat-intro', version: CHAT_VERSION }, INDEX)).toBeNull();
    });
    test('null without a standard source, without index.json, or for an id index.json does not have', () => {
        expect(newerStandardVersion(null, index)).toBeNull();
        expect(newerStandardVersion({ id: 'chat-intro', version: '1.0.0' }, null)).toBeNull();
        expect(newerStandardVersion({ id: 'jhs-tech-d2-chat-01-intro', version: '0.1.0' }, INDEX)).toBeNull();
    });
});

describe('standardTeacherFiles', () => {
    test('only the materials that are not shown to students', () => {
        const a = readJson('kyou-kara-programmer/first-step/assignment.json');
        expect(standardTeacherFiles(a).map((f) => f.file)).toEqual(['teacher/script.pdf']);
        expect(standardTeacherFiles(null)).toEqual([]);
    });
});

describe('standardAssignmentDiff', () => {
    const before = {
        id: 'x',
        version: '0.1.0',
        title: 'A',
        goal: 'g1',
        starter: null,
        lessons: [{ course: 'c', lessons: ['l1'] }],
        submit: { project: 'p1' },
        files: [{ file: 'worksheet.pdf', kind: 'worksheet', audience: 'student' }],
    };
    test('nothing when only the version changed', () => {
        expect(standardAssignmentDiff(before, { ...before, version: '0.1.1' })).toEqual([]);
    });
    test('each changed part, before and after', () => {
        const after = {
            ...before,
            version: '0.1.1',
            goal: 'g2',
            lessons: [{ course: 'c', lessons: ['l1', 'l2'] }],
            submit: { project: null },
            files: [
                { file: 'worksheet.pdf', kind: 'worksheet', audience: 'student' },
                { file: 'worksheet-teacher.pdf', kind: 'worksheet', audience: 'teacher' },
            ],
        };
        expect(standardAssignmentDiff(before, after)).toEqual([
            { key: 'goal', before: 'g1', after: 'g2' },
            { key: 'lessons', before: 'c: l1', after: 'c: l1, l2' },
            { key: 'project', before: 'p1', after: '' },
            { key: 'files', before: 'worksheet.pdf', after: 'worksheet.pdf, worksheet-teacher.pdf' },
        ]);
    });
    test('the screen writes the lessons by their names (#3413)', () => {
        const after = { ...before, version: '0.1.1', lessons: [{ course: 'c', lessons: ['l2'] }] };
        const lessonsText = (lessons) => `named ${lessons[0].lessons.join('+')}`;
        expect(standardAssignmentDiff(before, after, { lessonsText })).toEqual([
            { key: 'lessons', before: 'named l1', after: 'named l2' },
        ]);
    });
});

describe('pagesWithStandardContent', () => {
    test('page 1 gets the text of the new version; its image and the other pages stay', () => {
        const pages = [{ text: 'old', imageKey: 'k', imageUrl: 'u' }, { text: 'page 2' }];
        expect(pagesWithStandardContent(pages, { pages: [{ text: 'new' }] })).toEqual([
            { text: 'new', imageKey: 'k', imageUrl: 'u' },
            { text: 'page 2' },
        ]);
    });
    test('an empty editor gets one page', () => {
        expect(pagesWithStandardContent([], { pages: [{ text: 'new' }] })).toEqual([{ text: 'new' }]);
    });
});

describe('sameStandardSource', () => {
    test('the same id and version, or neither', () => {
        expect(sameStandardSource({ id: 'a', version: '1' }, { id: 'a', version: '1' })).toBe(true);
        expect(sameStandardSource({ id: 'a', version: '1' }, { id: 'a', version: '2' })).toBe(false);
        expect(sameStandardSource(null, undefined)).toBe(true);
        expect(sameStandardSource(null, { id: 'a', version: '1' })).toBe(false);
    });
});
