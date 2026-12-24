import {
    checksAfterLeavingRubyTab,
    endsStopModeAtStep,
    isProgramRunning,
    japaneseStopModeAfterLeaving,
} from '../../../../src/containers/ruby-tab/run-stop-mode';
import { BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../../../../src/reducers/editor-tab';

const DONE = 4;

describe('run-stop-mode', () => {
    describe('isProgramRunning', () => {
        test('a script thread that is not done runs the program', () => {
            expect(isProgramRunning([{ status: 0 }])).toBe(true);
        });

        test('monitor threads, done threads and killed threads do not', () => {
            expect(
                isProgramRunning([
                    { status: 0, updateMonitor: true },
                    { status: DONE },
                    { status: 0, isKilled: true },
                ]),
            ).toBe(false);
            expect(isProgramRunning([])).toBe(false);
        });

        test('a script started by a block clicked on the Code tab is not of the run (Issue #4706)', () => {
            expect(isProgramRunning([{ status: 0, startedByBlockClick: true }])).toBe(false);
            expect(isProgramRunning([{ status: 0, startedByBlockClick: true }, { status: 0 }])).toBe(true);
        });

        test('the Japanese program run in the written order runs between its scripts', () => {
            expect(isProgramRunning([], { isRunning: () => true })).toBe(true);
            expect(isProgramRunning([], { isRunning: () => false })).toBe(false);
        });
    });

    describe('checksAfterLeavingRubyTab', () => {
        test('the Ruby tab keeps watching', () => {
            expect(
                checksAfterLeavingRubyTab({ dnclMode: false, activeTabIndex: RUBY_TAB_INDEX, programRunning: false }),
            ).toBe('keep');
        });

        test('a run started on the Ruby tab that still runs keeps its rule on the other tabs', () => {
            expect(
                checksAfterLeavingRubyTab({
                    dnclMode: false,
                    activeTabIndex: BLOCKS_TAB_INDEX,
                    programRunning: true,
                }),
            ).toBe('keep');
        });

        test('with nothing running the other tabs run as Scratch does', () => {
            expect(
                checksAfterLeavingRubyTab({
                    dnclMode: false,
                    activeTabIndex: BLOCKS_TAB_INDEX,
                    programRunning: false,
                }),
            ).toBe('stop');
        });

        test('the Japanese mode forgets the run of the Ruby tab', () => {
            expect(
                checksAfterLeavingRubyTab({
                    dnclMode: true,
                    activeTabIndex: JAPANESE_TAB_INDEX,
                    programRunning: true,
                }),
            ).toBe('forget');
        });
    });

    describe('japaneseStopModeAfterLeaving', () => {
        test('keeps the stop mode on the Japanese tab and while the program runs', () => {
            expect(japaneseStopModeAfterLeaving({ activeTabIndex: JAPANESE_TAB_INDEX, programRunning: false })).toBe(
                true,
            );
            expect(japaneseStopModeAfterLeaving({ activeTabIndex: BLOCKS_TAB_INDEX, programRunning: true })).toBe(
                true,
            );
        });

        test('ends it on another tab with nothing running', () => {
            expect(japaneseStopModeAfterLeaving({ activeTabIndex: BLOCKS_TAB_INDEX, programRunning: false })).toBe(
                false,
            );
        });
    });

    describe('endsStopModeAtStep', () => {
        test('nothing runs on the Code tab: the next run there (a block clicked, a key) runs as Scratch does', () => {
            expect(endsStopModeAtStep({ activeTabIndex: BLOCKS_TAB_INDEX, programRunning: false })).toBe(true);
        });

        test('a run started on the Ruby tab or the Japanese tab that still runs keeps the stop mode', () => {
            expect(endsStopModeAtStep({ activeTabIndex: BLOCKS_TAB_INDEX, programRunning: true })).toBe(false);
        });

        test('the Ruby tab and the Japanese tab keep the stop mode with nothing running', () => {
            expect(endsStopModeAtStep({ activeTabIndex: RUBY_TAB_INDEX, programRunning: false })).toBe(false);
            expect(endsStopModeAtStep({ activeTabIndex: JAPANESE_TAB_INDEX, programRunning: false })).toBe(false);
        });

        test('between two scripts of the Japanese program run in the written order, it still runs', () => {
            expect(
                endsStopModeAtStep({
                    activeTabIndex: BLOCKS_TAB_INDEX,
                    programRunning: isProgramRunning([], { isRunning: () => true }),
                }),
            ).toBe(false);
        });
    });
});
