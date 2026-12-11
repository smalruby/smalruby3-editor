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
    fetchStandardSeries,
    filterSeriesBySchool,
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
    standardTeacherFiles,
    standardTopicName,
} from '../../../src/lib/classroom-standard-assignments.js';
import { COURSES } from '../../../src/lib/lessons/courses.js';

const ROOT = path.resolve(__dirname, '../../../../../assignments');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const INDEX = readJson('index.json');
// 標準課題の版は直すたびに上がるので、テストに版を書かずに index.json から取る。
const CHAT_SERIES = INDEX.series.find((one) => one.id === 'jhs-tech-d2-chat');
const INTRO_VERSION = CHAT_SERIES.assignments.find((one) => one.id === 'jhs-tech-d2-chat-01-intro').version;
const BASE = 'https://smalruby.app/assignments/';
const MESSAGES = {
    goal: 'めあて',
    project: '作品の名前',
    materials: '資料',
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

    test('reads assignment.json and series.json of the fixed version', async () => {
        const fetchFn = okFetch({});
        await fetchStandardAssignment(BASE, 'jhs-tech-d2-chat-01-intro', '0.1.1', fetchFn);
        expect(fetchFn).toHaveBeenLastCalledWith(`${BASE}jhs-tech-d2-chat-01-intro/0.1.1/assignment.json`);
        await fetchStandardSeries(BASE, 'jhs-tech-d2-chat', '0.1.1', fetchFn);
        expect(fetchFn).toHaveBeenLastCalledWith(`${BASE}jhs-tech-d2-chat/0.1.1/series.json`);
    });

    test('rejects when the file is missing', async () => {
        const fetchFn = jest.fn(() => Promise.resolve({ ok: false, status: 404 }));
        await expect(fetchStandardIndex(BASE, fetchFn)).rejects.toThrow('404');
    });
});

describe('filterSeriesBySchool', () => {
    test('all, or only one school type', () => {
        expect(filterSeriesBySchool(INDEX, 'all')).toHaveLength(INDEX.series.length);
        const es = filterSeriesBySchool(INDEX, 'es');
        expect(es.length).toBeGreaterThan(0);
        expect(es.every((s) => s.schoolType === 'es')).toBe(true);
        expect(filterSeriesBySchool(null, 'all')).toEqual([]);
    });
});

describe('initialStandardSchool', () => {
    test('starts with the school type chosen last time (#3431)', () => {
        expect(initialStandardSchool(INDEX, 'jhs')).toBe('jhs');
        expect(initialStandardSchool(INDEX, 'es')).toBe('es');
        expect(initialStandardSchool(INDEX, 'all')).toBe('all');
    });

    test('back to all when the remembered type is not in the catalog', () => {
        expect(initialStandardSchool(INDEX, 'hs')).toBe('all');
        expect(initialStandardSchool({ series: [{ id: 'x', schoolType: 'es' }] }, 'jhs')).toBe('all');
        expect(initialStandardSchool(INDEX, null)).toBe('all');
        expect(initialStandardSchool(null, 'jhs')).toBe('all');
    });

    test('back to all when the remembered type has no assignments', () => {
        const index = {
            series: [
                { id: 'x', schoolType: 'jhs', assignments: [] },
                { id: 'y', schoolType: 'es' },
            ],
        };
        expect(initialStandardSchool(index, 'jhs')).toBe('all');
        expect(initialStandardSchool(index, 'es')).toBe('all');
    });
});

describe('orderStandardSelection', () => {
    test('series order of index.json, whatever order they were checked in', () => {
        const ids = [
            'jhs-tech-d2-chat-03-message',
            'es-pg-kyou-kara-programmer-01-first-step',
            'jhs-tech-d2-chat-01-intro',
        ];
        const ordered = orderStandardSelection(INDEX, ids);
        expect(ordered.map((x) => x.item.id)).toEqual([
            'es-pg-kyou-kara-programmer-01-first-step',
            'jhs-tech-d2-chat-01-intro',
            'jhs-tech-d2-chat-03-message',
        ]);
        expect(ordered[1].series.id).toBe('jhs-tech-d2-chat');
    });

    test('the assignments order of series.json wins when it is given', () => {
        const ids = ['jhs-tech-d2-chat-01-intro', 'jhs-tech-d2-chat-02-input-output'];
        const seriesById = {
            'jhs-tech-d2-chat': { assignments: ['jhs-tech-d2-chat-02-input-output', 'jhs-tech-d2-chat-01-intro'] },
        };
        expect(orderStandardSelection(INDEX, ids, seriesById).map((x) => x.item.id)).toEqual([
            'jhs-tech-d2-chat-02-input-output',
            'jhs-tech-d2-chat-01-intro',
        ]);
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
        for (const series of INDEX.series) {
            for (const item of series.assignments) {
                const a = readJson(`${item.id}/assignment.json`);
                if (!a.lessons || a.lessons.length === 0) continue;
                const lesson = standardLessonSetting(a.lessons, { submitProject: !!a.submit.project }, COURSES);
                expect(lesson).not.toBeNull();
                expect(lesson.challengeIds.length).toBeGreaterThan(0);
            }
        }
    });
});

describe('files', () => {
    const a = readJson('jhs-tech-d2-chat-01-intro/assignment.json');

    test('the student files only, or every file', () => {
        expect(standardFilesFor(a, 'student').map((f) => f.file)).toEqual(['worksheet.pdf']);
        expect(standardFilesFor(a, 'all').map((f) => f.file)).toEqual(['worksheet.pdf', 'worksheet-teacher.pdf']);
        expect(standardFilesFor({}, 'all')).toEqual([]);
    });

    test('the URL of a file keeps the version', () => {
        expect(standardFileUrl(BASE, a, 'worksheet.pdf')).toBe(
            `${BASE}jhs-tech-d2-chat-01-intro/${a.version}/worksheet.pdf`,
        );
    });
});

describe('standardPageText', () => {
    test('title, goal, the name of the work and the student materials', () => {
        const a = readJson('jhs-tech-d2-chat-01-intro/assignment.json');
        const text = standardPageText(a, { baseUrl: BASE, messages: MESSAGES });
        expect(text.split('\n')).toEqual([
            '双方向性のあるコンテンツとスモウルビー',
            `*めあて*: ${a.goal}`,
            '作品の名前: 【01_れんしゅう】',
            '資料:',
            `・ワークシート ${BASE}jhs-tech-d2-chat-01-intro/${a.version}/worksheet.pdf`,
        ]);
        // 先生用の資料は生徒にも返る課題の内容に入れない。
        expect(text).not.toContain('worksheet-teacher.pdf');
    });

    test('no line for the work when nothing is submitted', () => {
        const a = readJson('es-pg-kyou-kara-programmer-01-first-step/assignment.json');
        const text = standardPageText(a, { baseUrl: BASE, messages: MESSAGES });
        expect(text).not.toContain('作品の名前');
        expect(text).toContain('・スモウルビーの地図 ');
        expect(text).not.toContain('script.pdf');
    });

    test('fits the 500 characters of a page by shortening the goal', () => {
        const a = { ...readJson('jhs-tech-d2-chat-01-intro/assignment.json'), goal: 'あ'.repeat(600) };
        const text = standardPageText(a, { baseUrl: BASE, messages: MESSAGES });
        expect(text.length).toBeLessThanOrEqual(500);
        expect(text).toContain('…');
        expect(text).toContain('worksheet.pdf');
    });
});

describe('standardAssignmentContent', () => {
    test('name, one page, the lesson and where it came from', () => {
        const a = readJson('jhs-tech-d2-chat-02-input-output/assignment.json');
        const content = standardAssignmentContent(a, { baseUrl: BASE, messages: MESSAGES, courses: COURSES });
        expect(content.assignmentName).toBe(a.title);
        expect(content.pages).toHaveLength(1);
        expect(content.pages[0].text).toContain(a.goal);
        expect(content.lesson.courseId).toBe('chat-wo-tsukurou');
        expect(content.standardSource).toEqual({ id: a.id, version: a.version });
        expect(content.starterUrl).toBeNull();
    });

    test('a starter of the standard assignment is the starter of the assignment', () => {
        const a = { ...readJson('jhs-tech-d2-chat-01-intro/assignment.json'), starter: 'starter.sb3' };
        const content = standardAssignmentContent(a, { baseUrl: BASE, messages: MESSAGES, courses: COURSES });
        expect(content.starterUrl).toBe(`${BASE}jhs-tech-d2-chat-01-intro/${a.version}/starter.sb3`);
    });

    test('a long title is cut to the 50 characters of an assignment name', () => {
        const a = { ...readJson('jhs-tech-d2-chat-01-intro/assignment.json'), title: 'あ'.repeat(60) };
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
        const std = (classroomId, id) => ({ classroomId, standardSource: { id, version: '0.1.1' } });

        test('one assignment of a series: no mark', () => {
            expect(standardMarkNumbers([std('a', 'es-pg-kyou-kara-programmer-01-first-step')])).toEqual({});
        });

        test('only the same number of a series: no mark', () => {
            expect(
                standardMarkNumbers([
                    std('a', 'jhs-tech-d2-chat-01-intro'),
                    std('b', 'jhs-tech-d2-chat-01-intro'),
                    { classroomId: 'c' },
                ]),
            ).toEqual({});
        });

        test('two numbers or more of a series: the marks of that series', () => {
            expect(
                standardMarkNumbers([
                    std('a', 'jhs-tech-d2-chat-01-intro'),
                    std('b', 'jhs-tech-d2-chat-02-input-output'),
                    std('c', 'jhs-tech-d2-chat-02-input-output'),
                    { classroomId: 'd', standardSource: null },
                ]),
            ).toEqual({ a: 1, b: 2, c: 2 });
        });

        test('two series mixed: only the series with two numbers or more', () => {
            expect(
                standardMarkNumbers([
                    std('a', 'es-pg-kyou-kara-programmer-01-first-step'),
                    std('b', 'jhs-tech-d2-chat-01-intro'),
                    std('c', 'jhs-tech-d2-chat-03-message'),
                    std('d', 'weird'),
                ]),
            ).toEqual({ b: 1, c: 3 });
        });

        test('the number is the leftmost two digits of the ID', () => {
            expect(standardMarkNumbers([std('a', 's-01-step-02-x'), std('b', 's-02-y')])).toEqual({ a: 1, b: 2 });
        });

        test('no assignments', () => {
            expect(standardMarkNumbers(null)).toEqual({});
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
            const rel = url.slice(BASE.length).replace(/\/\d+\.\d+\.\d+\//, '/');
            return Promise.resolve({ ok: true, json: () => Promise.resolve(readJson(rel)) });
        });

    test('a whole series: the series order, the series topic, the first one on top', async () => {
        const ids = ['jhs-tech-d2-chat-02-input-output', 'jhs-tech-d2-chat-01-intro'];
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
        expect(fetchFn).toHaveBeenCalledWith(`${BASE}jhs-tech-d2-chat/${CHAT_SERIES.version}/series.json`);
        expect(list.map((c) => c.standardSource.id)).toEqual(ids.slice().reverse());
        expect(list.map((c) => c.topic)).toEqual([INDEX.series[1].title, INDEX.series[1].title]);
        expect(list.map((c) => c.number)).toEqual([1, 2]);
        // 一覧は新しい順なので、1 時間めの授業日をいちばん新しくする。
        expect(list[0].sortDate > list[1].sortDate).toBe(true);
    });

    test('one assignment goes without a topic', async () => {
        const list = await buildStandardCreations({
            index: INDEX,
            ids: ['jhs-tech-d2-chat-01-intro'],
            baseUrl: BASE,
            messages: MESSAGES,
            courses: COURSES,
            fetchFn: fileFetch(),
        });
        expect(list).toHaveLength(1);
        expect(list[0].topic).toBeNull();
    });

    test('fails when an assignment.json cannot be read', async () => {
        const fetchFn = jest.fn((url) =>
            Promise.resolve(
                url.endsWith('assignment.json')
                    ? { ok: false, status: 404 }
                    : { ok: true, json: () => Promise.resolve({}) },
            ),
        );
        await expect(
            buildStandardCreations({
                index: INDEX,
                ids: ['jhs-tech-d2-chat-01-intro'],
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
    const source = { id: 'jhs-tech-d2-chat-01-intro', version: '0.1.0' };
    test('the version of index.json when it is newer than the kept one', () => {
        expect(newerStandardVersion(source, INDEX)).toBe(INTRO_VERSION);
    });
    test('null when the kept version is the latest, or newer', () => {
        expect(newerStandardVersion({ ...source, version: INTRO_VERSION }, INDEX)).toBeNull();
        expect(newerStandardVersion({ ...source, version: '0.2.0' }, INDEX)).toBeNull();
    });
    test('null without a standard source, without index.json, or for an id index.json does not have', () => {
        expect(newerStandardVersion(null, INDEX)).toBeNull();
        expect(newerStandardVersion(source, null)).toBeNull();
        expect(newerStandardVersion({ id: 'gone', version: '0.0.1' }, INDEX)).toBeNull();
    });
});

describe('standardTeacherFiles', () => {
    test('only the materials that are not shown to students', () => {
        const a = readJson('es-pg-kyou-kara-programmer-01-first-step/0.1.2/assignment.json');
        expect(standardTeacherFiles(a).map((f) => f.file)).toEqual(['script.pdf']);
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
    test('the published versions of the first standard assignment differ in their lessons', () => {
        const v0 = readJson('es-pg-kyou-kara-programmer-01-first-step/0.1.0/assignment.json');
        const v2 = readJson('es-pg-kyou-kara-programmer-01-first-step/0.1.2/assignment.json');
        expect(standardAssignmentDiff(v0, v2).map((d) => d.key)).toContain('lessons');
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
