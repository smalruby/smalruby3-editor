/* eslint-env jest */
/**
 * 着席判定 (issue #1197) — 先生の画面はすべてこの 1 か所のしきい値で判定する。
 */
import { SEATED_THRESHOLD_MS, isEnteredToday, isMemberSeated } from '../../../src/lib/classroom-presence.js';

const NOW = Date.parse('2026-10-25T10:00:00.000Z');
const ago = (ms) => new Date(NOW - ms).toISOString();

describe('classroom presence (issue #1197)', () => {
    test('しきい値は 1 時間（定期通信をしないので従来どおり）', () => {
        expect(SEATED_THRESHOLD_MS).toBe(60 * 60 * 1000);
    });

    test('しきい値以内なら着席中', () => {
        expect(isMemberSeated({ lastActiveAt: ago(30 * 60 * 1000) }, NOW)).toBe(true);
    });

    test('しきい値を過ぎたら離席', () => {
        expect(isMemberSeated({ lastActiveAt: ago(SEATED_THRESHOLD_MS) }, NOW)).toBe(false);
        expect(isMemberSeated({ lastActiveAt: ago(2 * 60 * 60 * 1000) }, NOW)).toBe(false);
    });

    test('lastActiveAt が無い / メンバーが無いときは離席', () => {
        expect(isMemberSeated({}, NOW)).toBe(false);
        expect(isMemberSeated(null, NOW)).toBe(false);
        expect(isMemberSeated({ lastActiveAt: 'not-a-date' }, NOW)).toBe(false);
    });

    test('一覧から別の課題へ移った行（movedAt あり）は、その課題では離席 (#3855)', () => {
        expect(isMemberSeated({ lastActiveAt: ago(5 * 60 * 1000), movedAt: ago(5 * 60 * 1000) }, NOW)).toBe(false);
        // 移ったあとに前の画面の verify-session で lastActiveAt が新しくなっても離席のまま
        expect(isMemberSeated({ lastActiveAt: ago(0), movedAt: ago(10 * 60 * 1000) }, NOW)).toBe(false);
    });

    test('movedAt が null（移っていない・古い API）なら従来どおり', () => {
        expect(isMemberSeated({ lastActiveAt: ago(30 * 60 * 1000), movedAt: null }, NOW)).toBe(true);
    });

    test('now を省略したら現在時刻で判定する', () => {
        expect(isMemberSeated({ lastActiveAt: new Date().toISOString() })).toBe(true);
    });
});

describe('isEnteredToday: その日に入った生徒 (#5489)', () => {
    // 日本時間の 2026-11-21 08:50
    const MORNING = Date.parse('2026-11-20T23:50:00.000Z');
    const lastWeek = '2026-11-14T00:00:00.000Z';

    test('今日はじめて入った生徒', () => {
        expect(isEnteredToday({ joinedAt: '2026-11-20T23:45:00.000Z' }, MORNING)).toBe(true);
    });

    test('先週入った生徒は、今日ひらくまで数えない', () => {
        expect(isEnteredToday({ joinedAt: lastWeek, lastActiveAt: lastWeek }, MORNING)).toBe(false);
        // 同じ端末でひらくと lastActiveAt だけが新しくなり、joinedAt は先週のまま。
        expect(isEnteredToday({ joinedAt: lastWeek, lastActiveAt: '2026-11-20T23:45:00.000Z' }, MORNING)).toBe(true);
    });

    test('日付は日本時間で比べる', () => {
        // 日本時間の 11/20 23:59 と 11/21 00:00
        expect(isEnteredToday({ joinedAt: '2026-11-20T14:59:59.000Z' }, MORNING)).toBe(false);
        expect(isEnteredToday({ joinedAt: '2026-11-20T15:00:00.000Z' }, MORNING)).toBe(true);
    });

    test('前の日までに別の課題へ移った生徒は、古い画面が残っていても数えない', () => {
        const member = { joinedAt: lastWeek, lastActiveAt: '2026-11-20T23:45:00.000Z', movedAt: lastWeek };
        expect(isEnteredToday(member, MORNING)).toBe(false);
    });

    test('今日入ってから別の課題へ移った生徒は、入ったままに数える', () => {
        const at = '2026-11-20T23:45:00.000Z';
        expect(isEnteredToday({ joinedAt: lastWeek, lastActiveAt: at, movedAt: at }, MORNING)).toBe(true);
    });

    test('退室した・時刻が読めない・記録が無い', () => {
        const at = '2026-11-20T23:45:00.000Z';
        expect(isEnteredToday({ joinedAt: at, left: true }, MORNING)).toBe(false);
        expect(isEnteredToday({ joinedAt: 'x', lastActiveAt: null }, MORNING)).toBe(false);
        expect(isEnteredToday(null, MORNING)).toBe(false);
    });
});
