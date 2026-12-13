/* eslint-env jest */
// The practice game of the Smalruby Koshien in the right column (#3640): docs/design-system/code-tab.md
// 「甲子園の練習ゲームの右の列」.
import { JAPANESE_TAB_INDEX } from '../../../src/reducers/editor-tab';
import reducer, {
    closeKoshienMockPanel,
    isKoshienColumnActive,
    isKoshienGameAvailable,
    isKoshienGameInColumn,
    koshienMockPanelInitialState,
    openKoshienMockPanel,
    setKoshienLoaded,
    showKoshienGame,
} from '../../../src/reducers/koshien-mock-panel';
import consoleReducer, {
    smalrubyConsoleInitialState,
    toggleSmalrubyConsole,
} from '../../../src/reducers/smalruby-console';

const makeState = ({ koshien = {}, console = {}, tab = 0, mode = {}, studuinoMode } = {}) => ({
    scratchGui: {
        koshienMockPanel: { ...koshienMockPanelInitialState, ...koshien },
        smalrubyConsole: { ...smalrubyConsoleInitialState, ...console },
        editorTab: { activeTabIndex: tab },
        mode: { isFullScreen: false, isPlayerOnly: false, ...mode },
        studuinoMode,
    },
});

describe('koshien-mock-panel reducer', () => {
    test('starts without the extension, with the game shown first', () => {
        expect(reducer(undefined, { type: 'noop' })).toEqual(koshienMockPanelInitialState);
        expect(koshienMockPanelInitialState).toEqual({ loaded: false, stageShown: false });
    });

    test('the strip shows the stage, the button (open) brings the game back', () => {
        const stage = reducer(koshienMockPanelInitialState, closeKoshienMockPanel());
        expect(stage.stageShown).toBe(true);
        expect(reducer(stage, openKoshienMockPanel()).stageShown).toBe(false);
        expect(reducer(stage, showKoshienGame()).stageShown).toBe(false);
    });

    test('the `>_` button brings the game back (the game comes first)', () => {
        const stage = reducer(koshienMockPanelInitialState, closeKoshienMockPanel());
        expect(reducer(stage, toggleSmalrubyConsole()).stageShown).toBe(false);
    });

    test('loading the extension again shows the game first', () => {
        let state = reducer(koshienMockPanelInitialState, setKoshienLoaded(true));
        state = reducer(state, closeKoshienMockPanel());
        state = reducer(state, setKoshienLoaded(false));
        expect(state).toEqual({ loaded: false, stageShown: false });
        // the same value keeps the state as it is
        expect(reducer(state, setKoshienLoaded(false))).toBe(state);
    });

    test('the button and the menu hide the console', () => {
        const shown = { ...smalrubyConsoleInitialState, visible: true };
        expect(consoleReducer(shown, showKoshienGame())).toMatchObject({ visible: false, hiddenByUser: true });
        // the console is hidden already: nothing changes (the Japanese tab may show it by default)
        expect(consoleReducer(smalrubyConsoleInitialState, showKoshienGame())).toBe(smalrubyConsoleInitialState);
    });
});

describe('koshien-mock-panel selectors', () => {
    test('without the extension, the column is as usual', () => {
        const state = makeState();
        expect(isKoshienGameAvailable(state)).toBe(false);
        expect(isKoshienGameInColumn(state)).toBe(false);
    });

    test('with the extension, the game fills the column', () => {
        const state = makeState({ koshien: { loaded: true } });
        expect(isKoshienGameAvailable(state)).toBe(true);
        expect(isKoshienColumnActive(state)).toBe(true);
        expect(isKoshienGameInColumn(state)).toBe(true);
    });

    test('the strip showed the stage: not the game', () => {
        const state = makeState({ koshien: { loaded: true, stageShown: true } });
        expect(isKoshienColumnActive(state)).toBe(true);
        expect(isKoshienGameInColumn(state)).toBe(false);
    });

    test('the console shown: the console alone', () => {
        const state = makeState({ koshien: { loaded: true }, console: { visible: true } });
        expect(isKoshienGameAvailable(state)).toBe(true);
        expect(isKoshienGameInColumn(state)).toBe(false);
    });

    test('the Japanese tab, the full screen and the player keep their column', () => {
        expect(isKoshienGameInColumn(makeState({ koshien: { loaded: true }, tab: JAPANESE_TAB_INDEX }))).toBe(false);
        expect(isKoshienGameInColumn(makeState({ koshien: { loaded: true }, mode: { isFullScreen: true } }))).toBe(
            false,
        );
        expect(isKoshienGameInColumn(makeState({ koshien: { loaded: true }, mode: { isPlayerOnly: true } }))).toBe(
            false,
        );
    });

    test('every other tab shows the game', () => {
        [0, 1, 2, 3].forEach((tab) => {
            expect(isKoshienGameInColumn(makeState({ koshien: { loaded: true }, tab }))).toBe(true);
        });
    });
});
