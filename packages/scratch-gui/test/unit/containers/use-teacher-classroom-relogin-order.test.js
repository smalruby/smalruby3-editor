/* eslint-env jest */
/**
 * 先生 A → ログアウト → 先生 B → ログアウト → 先生 A と入れかわったとき、クラスの一覧の返事がどの順に届いても、
 * いまの先生のクラスだけが全部出る。返事が届く前に「クラスが無い」と言わない（EPIC #5413 の S1）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherClassroom from '../../../src/containers/use-teacher-classroom.js';
import classroomAPI from '../../../src/lib/classroom-api.js';

jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: Object.fromEntries(
        ['listClassrooms', 'listGroups', 'listNotifications', 'migrateGroups'].map((name) => [name, jest.fn()]),
    ),
}));
jest.mock('../../../src/lib/log.js', () => ({ error: jest.fn(), warn: jest.fn() }));

const token = (sub, n) => `h.${btoa(JSON.stringify({ sub, n }))}.s`;
const classesOf = (who, count) =>
    Array.from({ length: count }, (_, i) => ({ groupId: `${who}${i}`, name: '技術', schemaVersion: 2 }));
const CLASSES = { A: classesOf('A', 8), B: classesOf('B', 3) };

// 頼んだ順（0: はじめの A・1: B・2: 入り直した A）に、返事が届く順を全部
const ORDERS = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
];

let hook;
const render = () => {
    const props = {
        clearError: jest.fn(),
        dispatch: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage || '' },
        mode: 'teacher',
        phase: 'teacher-class-list',
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        showError: jest.fn(),
        showSessionExpiredError: jest.fn(),
        vm: {},
    };
    hook = renderHook(() => useTeacherClassroom(props));
    return hook;
};

let asked;
beforeEach(() => {
    window.localStorage.clear();
    asked = [];
    for (const mock of Object.values(classroomAPI)) mock.mockReset().mockResolvedValue({});
    classroomAPI.listGroups.mockImplementation(
        () => new Promise((resolve, reject) => asked.push({ resolve, reject })),
    );
});

// ログインは画面の外にも覚えられている。次のテストに残さない
afterEach(() => act(async () => hook.result.current.handleTeacherLogout()));

describe.each([
    ['the login has a new token', token('a', 2)],
    ['the login has the same token as before', token('a', 1)],
])('A → B → A, %s', (_name, again) => {
    test.each(
        ORDERS.flatMap((order) => [
            [order, false],
            [order, true],
        ]),
    )(
        'answers in the order %j (old ones fail: %s): only the classes of the teacher on the screen',
        async (order, oldFail) => {
            const { result } = render();
            const shown = () => result.current.groups.map((g) => g.groupId);
            const mine = CLASSES.A.map((g) => g.groupId);
            const logins = [token('a', 1), token('b', 1), again];
            for (const [i, idToken] of logins.entries()) {
                await act(async () => result.current.setIdToken(idToken));
                expect(asked).toHaveLength(i + 1);
                // 頼んだだけで、まだ何も届いていない: 「クラスが無い」と言わない
                expect([shown(), result.current.groupsLoaded, result.current.groupsKnown]).toEqual([
                    [],
                    false,
                    false,
                ]);
                if (i < 2) await act(async () => result.current.handleTeacherLogout());
            }
            let arrived = false;
            for (const n of order) {
                await act(async () => {
                    if (oldFail && n !== 2) asked[n].reject(new Error('x'));
                    else asked[n].resolve({ groups: n === 1 ? CLASSES.B : CLASSES.A });
                });
                arrived = arrived || n === 2;
                expect([shown(), result.current.groupsKnown]).toEqual([arrived ? mine : [], arrived]);
                if (!arrived) expect(result.current.groupsLoaded).toBe(false);
            }
        },
    );

    test('each answer comes before the logout: the classes of B are not left, and A does not look empty', async () => {
        const { result } = render();
        for (const [i, [idToken, who]] of [
            [token('a', 1), 'A'],
            [token('b', 1), 'B'],
            [again, 'A'],
        ].entries()) {
            await act(async () => result.current.setIdToken(idToken));
            expect([result.current.groups, result.current.groupsLoaded]).toEqual([[], false]);
            await act(async () => asked[i].resolve({ groups: CLASSES[who] }));
            expect(result.current.groups).toEqual(CLASSES[who]);
            if (i < 2) await act(async () => result.current.handleTeacherLogout());
        }
    });
});
