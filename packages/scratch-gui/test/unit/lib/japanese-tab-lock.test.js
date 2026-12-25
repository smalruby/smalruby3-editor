import {
    DEFAULT_LOCK_MINUTES,
    UNUSABLE_AT_KEY,
    USABLE_AT_KEY,
    createJapaneseUnusableBlockListener,
    hasJapaneseUnusableBlocks,
    isJapaneseTabLocked,
    isJapaneseTabLockedNow,
    isJapaneseUnusableExtension,
    japaneseTabLockMinutes,
    markJapaneseUnusable,
    markJapaneseUsable,
    noteJapaneseProjectLoaded,
    parseLockMinutes,
    projectHasJapaneseUnusableBlocks,
    projectMadeInJapanese,
} from '../../../src/lib/japanese-tab-lock.js';
import { parseUrlParams } from '../../../src/lib/url-params.js';

const MINUTE = 60 * 1000;
const NOW = 1_800_000_000_000;
const ago = (minutes) => NOW - minutes * MINUTE;

const setUrl = (search) => window.history.replaceState({}, '', `/${search}`);

describe('japanese-tab-lock', () => {
    describe('isJapaneseTabLocked', () => {
        const locked = (usableAt, unusableAt) => isJapaneseTabLocked({ usableAt, unusableAt, now: NOW, minutes: 35 });

        // 使える時刻: 無い / N 分の中 / N 分の外。使えない時刻: 無い / N 分の中 / N 分の外。の 9 通り
        test.each([
            ['no usable, no unusable', null, null, false],
            ['no usable, unusable within', null, ago(10), true],
            ['no usable, unusable past', null, ago(40), false],
            ['usable within, no unusable', ago(10), null, false],
            ['usable within, unusable within (later)', ago(20), ago(5), false],
            ['usable within, unusable within (earlier)', ago(5), ago(20), false],
            ['usable within, unusable past', ago(10), ago(40), false],
            ['usable past, no unusable', ago(40), null, false],
            ['usable past, unusable within', ago(40), ago(10), true],
            ['usable past, unusable past', ago(50), ago(40), false],
        ])('%s', (_name, usableAt, unusableAt, expected) => {
            expect(locked(usableAt, unusableAt)).toBe(expected);
        });

        test('is locked until just before N minutes pass, and usable at N minutes', () => {
            expect(locked(null, NOW - 35 * MINUTE + 1)).toBe(true);
            expect(locked(null, ago(35))).toBe(false);
        });

        test('is usable while the usable time is just under N minutes old', () => {
            expect(locked(NOW - 35 * MINUTE + 1, ago(1))).toBe(false);
            expect(locked(ago(35), ago(1))).toBe(true);
        });

        test('does not count a time after now (the clock was put back)', () => {
            expect(locked(null, NOW + MINUTE)).toBe(false);
            expect(locked(NOW + MINUTE, ago(1))).toBe(true);
        });

        test('is never locked with 0 minutes', () => {
            expect(isJapaneseTabLocked({ usableAt: null, unusableAt: NOW, now: NOW, minutes: 0 })).toBe(false);
        });
    });

    describe('parseLockMinutes', () => {
        test.each([
            ['35', 35],
            [' 10 ', 10],
            ['0', 0],
            ['1.5', 1.5],
            [20, 20],
            ['', null],
            ['-1', null],
            ['abc', null],
            [null, null],
            [undefined, null],
        ])('%p → %p', (value, expected) => {
            expect(parseLockMinutes(value)).toBe(expected);
        });
    });

    describe('with the URL and localStorage', () => {
        const env = process.env.JAPANESE_TAB_LOCK_MINUTES;

        beforeEach(() => {
            window.localStorage.clear();
            setUrl('');
            delete process.env.JAPANESE_TAB_LOCK_MINUTES;
        });

        afterAll(() => {
            setUrl('');
            if (env === undefined) delete process.env.JAPANESE_TAB_LOCK_MINUTES;
            else process.env.JAPANESE_TAB_LOCK_MINUTES = env;
        });

        test('the URL param japanese_tab_lock_minutes is parsed', () => {
            setUrl('?japanese_tab_lock_minutes=5');
            expect(parseUrlParams().japaneseTabLockMinutes).toBe('5');
            setUrl('');
            expect(parseUrlParams().japaneseTabLockMinutes).toBeNull();
        });

        test('the minutes are the URL, the build value and the default in order', () => {
            expect(japaneseTabLockMinutes()).toBe(DEFAULT_LOCK_MINUTES);
            process.env.JAPANESE_TAB_LOCK_MINUTES = '20';
            expect(japaneseTabLockMinutes()).toBe(20);
            setUrl('?japanese_tab_lock_minutes=5');
            expect(japaneseTabLockMinutes()).toBe(5);
            setUrl('?japanese_tab_lock_minutes=abc');
            expect(japaneseTabLockMinutes()).toBe(20);
            process.env.JAPANESE_TAB_LOCK_MINUTES = 'abc';
            expect(japaneseTabLockMinutes()).toBe(DEFAULT_LOCK_MINUTES);
        });

        test('the default is 35 minutes', () => {
            expect(DEFAULT_LOCK_MINUTES).toBe(35);
        });

        test('marking the times writes localStorage and decides the lock', () => {
            expect(isJapaneseTabLockedNow(NOW)).toBe(false);
            markJapaneseUnusable(ago(1));
            expect(window.localStorage.getItem(UNUSABLE_AT_KEY)).toBe(String(ago(1)));
            expect(isJapaneseTabLockedNow(NOW)).toBe(true);
            markJapaneseUsable(NOW);
            expect(window.localStorage.getItem(USABLE_AT_KEY)).toBe(String(NOW));
            expect(isJapaneseTabLockedNow(NOW)).toBe(false);
        });

        test('the URL param makes the lock shorter for this screen', () => {
            markJapaneseUnusable(ago(10));
            expect(isJapaneseTabLockedNow(NOW)).toBe(true);
            setUrl('?japanese_tab_lock_minutes=5');
            expect(isJapaneseTabLockedNow(NOW)).toBe(false);
        });

        test('a broken value in localStorage is not counted', () => {
            window.localStorage.setItem(UNUSABLE_AT_KEY, 'abc');
            expect(isJapaneseTabLockedNow(NOW)).toBe(false);
        });
    });

    describe('blocks and extensions', () => {
        test('finds a block that the Japanese cannot write, not counting the shadows', () => {
            expect(hasJapaneseUnusableBlocks({})).toBe(false);
            expect(hasJapaneseUnusableBlocks(null)).toBe(false);
            expect(
                hasJapaneseUnusableBlocks({
                    a: { opcode: 'control_repeat', shadow: false },
                    f: { opcode: 'control_forever', shadow: false },
                    b: { opcode: 'math_whole_number', shadow: true },
                    c: { opcode: 'smalrubyConsole_print', shadow: false },
                    d: { opcode: 'looks_costume', shadow: true },
                }),
            ).toBe(false);
            expect(hasJapaneseUnusableBlocks({ a: { opcode: 'motion_movesteps', shadow: false } })).toBe(true);
            expect(hasJapaneseUnusableBlocks({ a: { opcode: 'event_whenflagclicked', shadow: false } })).toBe(true);
        });

        test('looks at the original targets of the project', () => {
            const target = (blocks, isOriginal = true) => ({ isOriginal, blocks: { _blocks: blocks } });
            const vm = (targets) => ({ runtime: { targets } });
            expect(projectHasJapaneseUnusableBlocks(vm([target({ a: { opcode: 'control_if' } })]))).toBe(false);
            expect(projectHasJapaneseUnusableBlocks(vm([target({}), target({ a: { opcode: 'looks_say' } })]))).toBe(
                true,
            );
            expect(projectHasJapaneseUnusableBlocks(vm([target({ a: { opcode: 'looks_say' } }, false)]))).toBe(false);
            expect(projectHasJapaneseUnusableBlocks(null)).toBe(false);
        });

        // 日本語モードで作った作品の印（#4397 が作品の extensionStorage.smalrubyJapaneseMode に書く）
        const project = ({ extensionStorage, blocks = {} } = {}) => ({
            runtime: { extensionStorage, targets: [{ isOriginal: true, blocks: { _blocks: blocks } }] },
        });

        test('a project with the mark of the Japanese mode is made in Japanese', () => {
            expect(
                projectMadeInJapanese(project({ extensionStorage: { smalrubyJapaneseMode: { written: true } } })),
            ).toBe(true);
            expect(projectMadeInJapanese(project({ extensionStorage: {} }))).toBe(false);
            expect(
                projectMadeInJapanese(project({ extensionStorage: { smalrubyJapaneseMode: { written: false } } })),
            ).toBe(false);
            expect(projectMadeInJapanese(project({ extensionStorage: { smalrubyJapaneseMode: true } }))).toBe(false);
            expect(projectMadeInJapanese(project())).toBe(false);
            expect(projectMadeInJapanese(null)).toBe(false);
        });

        test('opening a project made in Japanese writes the usable time, even with a block the Japanese cannot write', () => {
            window.localStorage.clear();
            const made = noteJapaneseProjectLoaded(
                project({
                    extensionStorage: { smalrubyJapaneseMode: { written: true } },
                    blocks: { a: { opcode: 'looks_say', shadow: false } },
                }),
                NOW,
            );
            expect(made).toBe(true);
            expect(window.localStorage.getItem(USABLE_AT_KEY)).toBe(String(NOW));
            expect(window.localStorage.getItem(UNUSABLE_AT_KEY)).toBeNull();
        });

        test('opening a project without the mark writes the unusable time only for a block the Japanese cannot write', () => {
            window.localStorage.clear();
            expect(noteJapaneseProjectLoaded(project({ blocks: { a: { opcode: 'control_if' } } }), NOW)).toBe(false);
            expect(window.localStorage.getItem(USABLE_AT_KEY)).toBeNull();
            expect(window.localStorage.getItem(UNUSABLE_AT_KEY)).toBeNull();

            expect(noteJapaneseProjectLoaded(project({ blocks: { a: { opcode: 'looks_say' } } }), NOW)).toBe(false);
            expect(window.localStorage.getItem(USABLE_AT_KEY)).toBeNull();
            expect(window.localStorage.getItem(UNUSABLE_AT_KEY)).toBe(String(NOW));
        });

        test('the console and koshien are not unusable extensions', () => {
            expect(isJapaneseUnusableExtension('smalrubyConsole')).toBe(false);
            expect(isJapaneseUnusableExtension('koshien')).toBe(false);
            expect(isJapaneseUnusableExtension('pen')).toBe(true);
            expect(isJapaneseUnusableExtension('microbitMore')).toBe(true);
        });
    });
});

describe('createJapaneseUnusableBlockListener', () => {
    const block = (type, { shadow = false, root = null, descendants = null } = {}) => {
        const b = { type, isShadow: () => shadow };
        b.getRootBlock = () => root || b;
        b.getDescendants = () => descendants || [b];
        return b;
    };
    const workspaceOf = (blocks) => ({ getBlockById: (id) => blocks[id] || null });

    test('a block put that the Japanese cannot write is counted', () => {
        const onUnusable = jest.fn();
        const listener = createJapaneseUnusableBlockListener(
            workspaceOf({ a: block('motion_movesteps'), b: block('math_number', { shadow: true }) }),
            { onUnusable },
        );
        listener({ type: 'create', blockId: 'a', ids: ['a', 'b'] });
        expect(onUnusable).toHaveBeenCalledTimes(1);
    });

    test('a block put that the Japanese can write is not counted', () => {
        const onUnusable = jest.fn();
        const listener = createJapaneseUnusableBlockListener(
            workspaceOf({ a: block('control_repeat'), b: block('looks_costume', { shadow: true }) }),
            { onUnusable },
        );
        listener({ type: 'create', blockId: 'a', ids: ['a', 'b'] });
        listener({ type: 'move', blockId: 'a' });
        expect(onUnusable).not.toHaveBeenCalled();
    });

    test('clicking a script with a block the Japanese cannot write is counted', () => {
        const onUnusable = jest.fn();
        const say = block('looks_say');
        const top = block('control_repeat', { descendants: null });
        top.getDescendants = () => [top, say];
        const inner = block('operator_add', { root: top });
        const listener = createJapaneseUnusableBlockListener(workspaceOf({ top, inner }), { onUnusable });
        listener({ type: 'click', targetType: 'block', blockId: 'inner' });
        expect(onUnusable).toHaveBeenCalledTimes(1);
    });

    test('clicking a script the Japanese can write, or the workspace, is not counted', () => {
        const onUnusable = jest.fn();
        const listener = createJapaneseUnusableBlockListener(workspaceOf({ a: block('control_if') }), { onUnusable });
        listener({ type: 'click', targetType: 'block', blockId: 'a' });
        listener({ type: 'click', targetType: 'workspace' });
        expect(onUnusable).not.toHaveBeenCalled();
    });

    test('putting or clicking the "forever" block is not counted (#4982)', () => {
        const onUnusable = jest.fn();
        const listener = createJapaneseUnusableBlockListener(workspaceOf({ a: block('control_forever') }), {
            onUnusable,
        });
        listener({ type: 'create', blockId: 'a', ids: ['a'] });
        listener({ type: 'click', targetType: 'block', blockId: 'a' });
        expect(onUnusable).not.toHaveBeenCalled();
    });

    test('the palette counts the clicks only, not the blocks it draws', () => {
        const onUnusable = jest.fn();
        const listener = createJapaneseUnusableBlockListener(workspaceOf({ a: block('motion_movesteps') }), {
            clicksOnly: true,
            onUnusable,
        });
        listener({ type: 'create', blockId: 'a', ids: ['a'] });
        expect(onUnusable).not.toHaveBeenCalled();
        listener({ type: 'click', targetType: 'block', blockId: 'a' });
        expect(onUnusable).toHaveBeenCalledTimes(1);
    });
});
