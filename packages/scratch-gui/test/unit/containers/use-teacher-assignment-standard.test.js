/* eslint-env jest */
/**
 * 標準課題から作った課題の［説明］（#3037）: もとの標準課題を読み、新しい版を知らせ、
 * 先生が選んだときだけ新しい版の内容を編集中の課題に入れて、［課題を保存］で版を残す。
 */
import { act, renderHook } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { resetStandardIndexCache } from '../../../src/containers/use-standard-source.js';
import useTeacherAssignment from '../../../src/containers/use-teacher-assignment.js';

const mockGetAssignment = jest.fn();
const mockSetAssignment = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getAssignment: (...args) => mockGetAssignment(...args),
        setAssignment: (...args) => mockSetAssignment(...args),
        updateClassroom: jest.fn(),
        uploadToPresignedUrl: jest.fn(),
    },
}));

// 同じオリジンの assignments/ の代わりに、単元の版が 1.1.0 まで上がった目録を返す（リポジトリの chat の
// 時間をもとにする）。intro は 1.1.0 で中身が変わり（レッスンが変わった）、message は 1.0.0 のまま変わっていない。
const ROOT = path.resolve(__dirname, '../../../../../assignments');
const BASE = new URL('assignments/', document.baseURI).href;
const real = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const INTRO = real('chat/intro/assignment.json');
const MESSAGE = real('chat/message/assignment.json');
const OLD_LESSONS = [{ course: 'kyou-kara-programmer', lessons: ['blocks-l1'] }];
const FILES = {
    'index.json': {
        schemaVersion: 2,
        units: [
            {
                name: 'chat',
                version: '1.1.0',
                title: 'chat',
                schoolType: 'jhs',
                times: [
                    { id: 'chat-intro', name: 'intro', number: 1, contentVersion: '1.1.0' },
                    { id: 'chat-message', name: 'message', number: 3, contentVersion: '1.0.0' },
                ],
            },
        ],
        moved: [],
    },
    'chat/v1.0.0/intro/assignment.json': { ...INTRO, version: '1.0.0', lessons: OLD_LESSONS },
    'chat/v1.1.0/intro/assignment.json': { ...INTRO, version: '1.1.0' },
    'chat/v1.0.0/message/assignment.json': { ...MESSAGE, version: '1.0.0' },
    'chat/v1.1.0/message/assignment.json': { ...MESSAGE, version: '1.1.0' },
};
const fetched = [];
const okFetch = (url) => {
    fetched.push(url);
    const body = url.startsWith(BASE) ? FILES[url.slice(BASE.length)] : null;
    if (!body) return Promise.resolve({ ok: false, status: 404 });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
};

const ID = 'chat-intro';
const OLD = '1.0.0';
const NEW = '1.1.0';

const setup = (overrides = {}) => {
    const deps = {
        idToken: 'id-token',
        selectedClassroom: { classroomId: 'c1' },
        handleTeacher401: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        // Fills the values in, so that the lessons written by their names still differ (#3413).
        intl: {
            formatMessage: (m, values = {}) =>
                String(m.defaultMessage).replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all)),
        },
        setIsLoading: jest.fn(),
        phase: 'teacher-class-detail',
        setPhase: jest.fn(),
        vm: {},
        setSelectedClassroom: jest.fn(),
        setClassrooms: jest.fn(),
        ...overrides,
    };
    return { deps, hook: renderHook(() => useTeacherAssignment(deps)) };
};

const settle = () => act(async () => {});

beforeEach(() => {
    resetStandardIndexCache();
    fetched.length = 0;
    global.fetch = jest.fn(okFetch);
    mockGetAssignment.mockReset();
    mockSetAssignment.mockReset();
    mockSetAssignment.mockResolvedValue({ imageUploadUrls: [], starterUploadUrl: null });
});

afterEach(() => {
    delete global.fetch;
});

describe('useTeacherAssignment — the standard assignment it comes from (#3037)', () => {
    test('no standard assignment: nothing is read and nothing is sent', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] } });
        const { hook } = setup();
        await settle();
        expect(hook.result.current.standard).toBeNull();
        expect(global.fetch).not.toHaveBeenCalled();
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment.mock.calls[0][2]).not.toHaveProperty('standardSource');
    });

    test('reads the kept version and index.json; tells the newer version', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'old' }] },
            standardSource: { id: ID, version: OLD },
        });
        const { hook } = setup();
        await settle();
        await settle();
        const { standard } = hook.result.current;
        expect(fetched).toEqual([`${BASE}index.json`, `${BASE}chat/v${OLD}/intro/assignment.json`]);
        expect(standard.status).toBe('ready');
        expect(standard.assignment.version).toBe(OLD);
        expect(standard.newerVersion).toBe(NEW);
        expect(hook.result.current.hasUnsavedChanges).toBe(false);
    });

    test('the unit version went up but this time did not change: no notice (#3442)', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'p' }] },
            standardSource: { id: 'chat-message', version: OLD },
        });
        const { hook } = setup();
        await settle();
        await settle();
        expect(hook.result.current.standard.status).toBe('ready');
        expect(hook.result.current.standard.newerVersion).toBeNull();
    });

    test('the kept version cannot be read: the notice still shows the new version', async () => {
        global.fetch = jest.fn((url) =>
            url.endsWith(`/chat/v${OLD}/intro/assignment.json`)
                ? Promise.resolve({ ok: false, status: 404 })
                : okFetch(url),
        );
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'p' }] },
            standardSource: { id: ID, version: OLD },
        });
        const { hook } = setup();
        await settle();
        await settle();
        expect(hook.result.current.standard.status).toBe('failed');
        expect(hook.result.current.standard.assignment).toBeNull();
        expect(hook.result.current.standard.newerVersion).toBe(NEW);
    });

    test('an id that is not in the catalog (made with the former catalog) cannot be read', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'p' }] },
            standardSource: { id: 'jhs-tech-d2-chat-01-intro', version: '0.1.0' },
        });
        const { hook } = setup();
        await settle();
        await settle();
        expect(hook.result.current.standard.status).toBe('failed');
        expect(hook.result.current.standard.newerVersion).toBeNull();
        expect(fetched).toEqual([`${BASE}index.json`]);
    });

    test('the latest version: no notice', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'p' }] },
            standardSource: { id: ID, version: NEW },
        });
        const { hook } = setup();
        await settle();
        await settle();
        expect(hook.result.current.standard.status).toBe('ready');
        expect(hook.result.current.standard.newerVersion).toBeNull();
    });

    test('［違いを見る］reads the new version and lists what changed; pressed again, it closes', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'old' }] },
            standardSource: { id: ID, version: OLD },
        });
        const { hook } = setup();
        await settle();
        await settle();
        await act(async () => {
            await hook.result.current.standard.onToggleDiff();
        });
        const { diff } = hook.result.current.standard;
        expect(diff.status).toBe('ready');
        expect(diff.items.map((d) => d.key)).toContain('lessons');
        await act(async () => {
            await hook.result.current.standard.onToggleDiff();
        });
        expect(hook.result.current.standard.diff).toBeNull();
    });

    test('［新しい版の内容にする］changes the editor only; ［課題を保存］keeps the new version', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'old' }, { text: 'mine' }] },
            standardSource: { id: ID, version: OLD },
        });
        const { deps, hook } = setup();
        await settle();
        await settle();
        let applied;
        await act(async () => {
            applied = await hook.result.current.standard.onApplyNewVersion();
        });
        expect(applied).toBe(true);
        await settle();
        const current = hook.result.current;
        expect(mockSetAssignment).not.toHaveBeenCalled();
        expect(current.editorPages[0].text).toContain(INTRO.title);
        expect(current.editorPages[0].text).toContain(`${BASE}chat/v${NEW}/intro/student/worksheet.pdf`);
        expect(current.editorPages[1].text).toBe('mine');
        expect(current.lessonDraft.courseId).toBe('kyou-kara-programmer');
        expect(current.standard.source).toEqual({ id: ID, version: NEW });
        expect(current.standard.appliedVersion).toBe(NEW);
        expect(current.hasUnsavedChanges).toBe(true);

        mockGetAssignment.mockResolvedValue({
            assignment: { pages: current.editorPages },
            standardSource: { id: ID, version: NEW },
        });
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        const payload = mockSetAssignment.mock.calls[0][2];
        expect(payload.standardSource).toEqual({ id: ID, version: NEW });
        expect(payload.lesson.courseId).toBe('kyou-kara-programmer');
        expect(deps.setClassrooms).toHaveBeenCalled();
        const apply = deps.setClassrooms.mock.calls[0][0];
        expect(apply([{ classroomId: 'c1' }, { classroomId: 'c2' }])).toEqual([
            { classroomId: 'c1', standardSource: { id: ID, version: NEW } },
            { classroomId: 'c2' },
        ]);
        await settle();
        expect(hook.result.current.standard.appliedVersion).toBeNull();
    });

    test('［新しい版の内容にする］with a starter: the starter of the new version is put in too', async () => {
        const starterUrl = `${BASE}chat/v${NEW}/intro/student/starter.sb3`;
        const blob = { size: 3 };
        global.fetch = jest.fn((url) => {
            if (url === starterUrl) return Promise.resolve({ ok: true, blob: () => Promise.resolve(blob) });
            if (url === `${BASE}chat/v${NEW}/intro/assignment.json`) {
                return okFetch(url).then((r) => ({
                    ok: true,
                    json: () => r.json().then((a) => ({ ...a, starter: 'student/starter.sb3' })),
                }));
            }
            return okFetch(url);
        });
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'old' }] },
            standardSource: { id: ID, version: OLD },
        });
        const { hook } = setup();
        await settle();
        await settle();
        await act(async () => {
            await hook.result.current.standard.onApplyNewVersion();
        });
        await settle();
        const current = hook.result.current;
        expect(current.starterMode).toBe('new');
        expect(current.starterSource).toEqual({ source: 'file', blob, name: 'starter.sb3' });
        expect(current.standard.appliedVersion).toBe(NEW);
        expect(current.standard.appliedStarter).toBe(true);
    });

    test('a starter of the new version that cannot be read is an error, and nothing changes', async () => {
        global.fetch = jest.fn((url) => {
            if (url.endsWith('/starter.sb3')) return Promise.resolve({ ok: false, status: 404 });
            if (url === `${BASE}chat/v${NEW}/intro/assignment.json`) {
                return okFetch(url).then((r) => ({
                    ok: true,
                    json: () => r.json().then((a) => ({ ...a, starter: 'student/starter.sb3' })),
                }));
            }
            return okFetch(url);
        });
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'old' }] },
            standardSource: { id: ID, version: OLD },
        });
        const { deps, hook } = setup();
        await settle();
        await settle();
        let applied;
        await act(async () => {
            applied = await hook.result.current.standard.onApplyNewVersion();
        });
        expect(applied).toBe(false);
        expect(deps.showError).toHaveBeenCalledTimes(1);
        expect(hook.result.current.editorPages[0].text).toBe('old');
        expect(hook.result.current.starterMode).toBe('none');
        expect(hook.result.current.standard.source.version).toBe(OLD);
    });

    test('a new version that cannot be read is an error, and nothing changes', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'old' }] },
            standardSource: { id: ID, version: OLD },
        });
        const { deps, hook } = setup();
        await settle();
        await settle();
        global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 500 }));
        let applied;
        await act(async () => {
            applied = await hook.result.current.standard.onApplyNewVersion();
        });
        expect(applied).toBe(false);
        expect(deps.showError).toHaveBeenCalledTimes(1);
        expect(hook.result.current.editorPages[0].text).toBe('old');
        expect(hook.result.current.standard.source.version).toBe(OLD);
    });
});
