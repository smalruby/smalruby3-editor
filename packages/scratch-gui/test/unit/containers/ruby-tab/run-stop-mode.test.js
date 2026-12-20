import {
    checksAfterLeavingRubyTab,
    endsStopModeAtRunStart,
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

    describe('endsStopModeAtRunStart', () => {
        test('a run that starts on the Code tab (a block clicked, a key) runs as Scratch does', () => {
            expect(endsStopModeAtRunStart({ activeTabIndex: BLOCKS_TAB_INDEX, japaneseRunContinues: false })).toBe(
                true,
            );
        });

        test('a run that starts on the Ruby tab or the Japanese tab keeps the stop mode', () => {
            expect(endsStopModeAtRunStart({ activeTabIndex: RUBY_TAB_INDEX, japaneseRunContinues: false })).toBe(
                false,
            );
            expect(endsStopModeAtRunStart({ activeTabIndex: JAPANESE_TAB_INDEX, japaneseRunContinues: false })).toBe(
                false,
            );
        });

        test('the next script of the Japanese program is not a new run', () => {
            expect(endsStopModeAtRunStart({ activeTabIndex: BLOCKS_TAB_INDEX, japaneseRunContinues: true })).toBe(
                false,
            );
        });
    });
});
