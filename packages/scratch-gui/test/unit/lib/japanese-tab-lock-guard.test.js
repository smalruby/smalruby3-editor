import {
    JAPANESE_TAB_LOCKED_ALERT_ID,
    activateTabUnlessJapaneseLocked,
    switchToJapaneseAnyway,
} from '../../../src/lib/japanese-tab-lock-guard.js';
import { UNUSABLE_AT_KEY, USABLE_AT_KEY } from '../../../src/lib/japanese-tab-lock.js';
import { BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../../../src/reducers/editor-tab';

const NOW = 1_800_000_000_000;
const MINUTE = 60 * 1000;

const types = (dispatch) => dispatch.mock.calls.map(([action]) => action);

describe('japanese-tab-lock-guard', () => {
    beforeEach(() => {
        window.localStorage.clear();
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('switches to the Japanese tab when it is not locked', () => {
        const dispatch = jest.fn();
        expect(activateTabUnlessJapaneseLocked(dispatch, JAPANESE_TAB_INDEX, BLOCKS_TAB_INDEX, NOW)).toBe(true);
        expect(types(dispatch)).toEqual([expect.objectContaining({ activeTabIndex: JAPANESE_TAB_INDEX })]);
    });

    test('shows the notice instead of the Japanese tab while it is locked, and closes it in 10 seconds', () => {
        window.localStorage.setItem(UNUSABLE_AT_KEY, String(NOW - MINUTE));
        const dispatch = jest.fn();
        expect(activateTabUnlessJapaneseLocked(dispatch, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX, NOW)).toBe(false);
        expect(types(dispatch)).toEqual([expect.objectContaining({ alertId: JAPANESE_TAB_LOCKED_ALERT_ID })]);
        expect(types(dispatch).some((a) => a.activeTabIndex === JAPANESE_TAB_INDEX)).toBe(false);
        jest.advanceTimersByTime(10 * 1000);
        expect(types(dispatch)).toHaveLength(2);
    });

    test('does not stop the other tabs, nor the Japanese tab pressed again', () => {
        window.localStorage.setItem(UNUSABLE_AT_KEY, String(NOW - MINUTE));
        const dispatch = jest.fn();
        expect(activateTabUnlessJapaneseLocked(dispatch, RUBY_TAB_INDEX, BLOCKS_TAB_INDEX, NOW)).toBe(true);
        expect(activateTabUnlessJapaneseLocked(dispatch, JAPANESE_TAB_INDEX, JAPANESE_TAB_INDEX, NOW)).toBe(true);
        expect(types(dispatch).map((a) => a.activeTabIndex)).toEqual([RUBY_TAB_INDEX, JAPANESE_TAB_INDEX]);
    });

    test('"switch anyway" keeps the tab usable, closes the notice and opens the Japanese tab', () => {
        window.localStorage.setItem(UNUSABLE_AT_KEY, String(NOW - MINUTE));
        const dispatch = jest.fn();
        switchToJapaneseAnyway(dispatch, NOW);
        expect(window.localStorage.getItem(USABLE_AT_KEY)).toBe(String(NOW));
        expect(types(dispatch)).toEqual([
            expect.objectContaining({ alertId: JAPANESE_TAB_LOCKED_ALERT_ID }),
            expect.objectContaining({ activeTabIndex: JAPANESE_TAB_INDEX }),
        ]);
        expect(activateTabUnlessJapaneseLocked(jest.fn(), JAPANESE_TAB_INDEX, BLOCKS_TAB_INDEX, NOW + MINUTE)).toBe(
            true,
        );
    });
});
