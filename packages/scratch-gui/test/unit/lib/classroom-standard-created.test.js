/* eslint-env jest */
/**
 * 標準課題を選ぶ画面の「作成済み」（#3432）。このクラスで既に作った時間を数え、
 * 単元の見出しのチェックでまとめて選ぶときは、作成済みの時間を外す。
 */
import { standardCreatedCounts, standardUnitPick } from '../../../src/lib/classroom-standard-assignments.js';

const INDEX = {
    units: [
        {
            name: 'chat',
            version: '1.0.0',
            times: [
                { id: 'chat-intro', name: 'intro', number: 1 },
                { id: 'chat-io', name: 'io', number: 2 },
                { id: 'chat-message', name: 'message', number: 3 },
            ],
        },
    ],
    moved: [{ kind: 'time', from: 'chat-old-intro', to: 'chat-intro' }],
};
const CHAT = INDEX.units[0];

describe('standardCreatedCounts', () => {
    test('counts the assignments of the class by the time of their standardSource', () => {
        expect(
            standardCreatedCounts(
                [
                    { classroomId: 'a', standardSource: { id: 'chat-intro', version: '1.0.0' } },
                    { classroomId: 'b', standardSource: { id: 'chat-message', version: '0.9.0' } },
                    { classroomId: 'c', standardSource: { id: 'chat-message', version: '1.0.0' } },
                    { classroomId: 'd' },
                ],
                INDEX,
            ),
        ).toEqual({ 'chat-intro': 1, 'chat-message': 2 });
    });

    test('does not count one left without its content (it is filled in, not made again)', () => {
        const row = {
            classroomId: 'a',
            standardSource: { id: 'chat-intro' },
            hasAssignment: false,
            hasLesson: false,
        };
        expect(standardCreatedCounts([row], INDEX)).toEqual({});
        expect(standardCreatedCounts([{ ...row, hasLesson: true }], INDEX)).toEqual({ 'chat-intro': 1 });
    });

    test('follows moved ids of the catalog', () => {
        expect(
            standardCreatedCounts([{ classroomId: 'a', standardSource: { id: 'chat-old-intro' } }], INDEX),
        ).toEqual({ 'chat-intro': 1 });
    });

    test('ignores ids not in the catalog, and works without the catalog or assignments', () => {
        expect(standardCreatedCounts([{ classroomId: 'a', standardSource: { id: 'gone' } }], INDEX)).toEqual({});
        expect(standardCreatedCounts([{ classroomId: 'a', standardSource: { id: 'chat-intro' } }], null)).toEqual({});
        expect(standardCreatedCounts(null, INDEX)).toEqual({});
    });
});

describe('standardUnitPick', () => {
    test('picks the times not created yet and leaves out the created ones', () => {
        expect(standardUnitPick(CHAT, { 'chat-intro': 1 })).toEqual({
            pick: ['chat-io', 'chat-message'],
            skipped: ['chat-intro'],
        });
    });

    test('picks every time when nothing is created', () => {
        expect(standardUnitPick(CHAT, {})).toEqual({ pick: ['chat-intro', 'chat-io', 'chat-message'], skipped: [] });
    });

    test('picks every time when all are created (the check does something)', () => {
        expect(standardUnitPick(CHAT, { 'chat-intro': 1, 'chat-io': 1, 'chat-message': 2 })).toEqual({
            pick: ['chat-intro', 'chat-io', 'chat-message'],
            skipped: [],
        });
    });
});
