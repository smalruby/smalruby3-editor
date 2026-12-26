/* eslint-env jest */
// The practice game of the Smalruby Koshien in the right column (#3640): docs/design-system/code-tab.md
// 「甲子園の練習ゲームの右の列」.
import { JAPANESE_TAB_INDEX } from '../../../src/reducers/editor-tab';
import reducer, {
    showKoshienStage,
    isKoshienColumnActive,
    isKoshienGameAvailable,
    isKoshienGameInColumn,
    koshienMockPanelInitialState,
    hideKoshienStage,
    setKoshienLoaded,
    showKoshienGame,
} from '../../../src/reducers/koshien-mock-panel';
import consoleReducer, {
    setSmalrubyConsoleVisible,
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

    test('the strip shows the stage, hiding it brings the game back', () => {
        const stage = reducer(koshienMockPanelInitialState, showKoshienStage());
        expect(stage.stageShown).toBe(true);
        expect(reducer(stage, hideKoshienStage()).stageShown).toBe(false);
        expect(reducer(stage, showKoshienGame()).stageShown).toBe(false);
    });

    // the right column follows what the person did (#4435): `>_` does not choose between the game and the stage
    test('the `>_` button keeps the game or the stage the person chose', () => {
        const stage = reducer({ loaded: true, stageShown: false }, showKoshienStage());
        expect(reducer(stage, toggleSmalrubyConsole())).toBe(stage);
        const game = { loaded: true, stageShown: false };
        expect(reducer(game, toggleSmalrubyConsole())).toBe(game);
    });

    test('closing the game, then the console shows the stage, not the game (#4435)', () => {
        // the Japanese tab: the console, the button of the game, the strip under the game (the game closed)
        let panel = reducer(koshienMockPanelInitialState, setKoshienLoaded(true));
        let consoleState = { ...smalrubyConsoleInitialState, visible: true, shownByDefault: true };
        panel = reducer(panel, showKoshienGame());
        consoleState = consoleReducer(consoleState, showKoshienGame());
        panel = reducer(panel, showKoshienStage());
        // `>_` shows the console, `>_` closes it: the stage the person chose is back
        panel = reducer(panel, toggleSmalrubyConsole());
        consoleState = consoleReducer(consoleState, toggleSmalrubyConsole());
        panel = reducer(panel, toggleSmalrubyConsole());
        consoleState = consoleReducer(consoleState, toggleSmalrubyConsole());
        const state = makeState({ koshien: panel, console: consoleState, tab: JAPANESE_TAB_INDEX });
        expect(isKoshienColumnActive(state)).toBe(true);
        expect(isKoshienGameInColumn(state)).toBe(false);
        expect(consoleState).toMatchObject({ visible: false, hiddenByUser: true });
    });

    test('the strip under the console shows the stage, not the game (#4199)', () => {
        let panel = reducer(koshienMockPanelInitialState, setKoshienLoaded(true));
        // 「スプライトと背景を見る」 of the strip under the console: the console is closed for the stage and the sprites
        const action = setSmalrubyConsoleVisible(false, { koshienGame: true, showStage: true });
        panel = reducer(panel, action);
        expect(panel.stageShown).toBe(true);
        const consoleState = consoleReducer({ ...smalrubyConsoleInitialState, visible: true }, action);
        // the person closed the console: the Japanese tab does not show it again (#4435)
        expect(consoleState).toMatchObject({ visible: false, hiddenByUser: true });
        const state = makeState({ koshien: panel, console: consoleState });
        expect(isKoshienColumnActive(state)).toBe(true);
        expect(isKoshienGameInColumn(state)).toBe(false);
    });

    test('closing the console with `>_` brings the game back when the game was in the column (#4041)', () => {
        let panel = reducer({ loaded: true, stageShown: false }, toggleSmalrubyConsole());
        panel = reducer(panel, toggleSmalrubyConsole());
        expect(panel.stageShown).toBe(false);
        const state = makeState({ koshien: panel });
        expect(isKoshienGameInColumn(state)).toBe(true);
    });

    test('hiding the console otherwise keeps the column as it is', () => {
        const panel = { loaded: true, stageShown: false };
        // without the game (the Japanese tab) the strip does not show the stage of the koshien
        expect(reducer(panel, setSmalrubyConsoleVisible(false, { koshienGame: false, showStage: true }))).toBe(panel);
        // the close button of the console
        expect(reducer(panel, setSmalrubyConsoleVisible(false))).toBe(panel);
        expect(reducer(panel, setSmalrubyConsoleVisible(true, { koshienGame: true, showStage: true }))).toBe(panel);
    });

    test('loading the extension again shows the game first', () => {
        let state = reducer(koshienMockPanelInitialState, setKoshienLoaded(true));
        state = reducer(state, showKoshienStage());
        state = reducer(state, setKoshienLoaded(false));
        expect(state).toEqual({ loaded: false, stageShown: false });
        // the same value keeps the state as it is
        expect(reducer(state, setKoshienLoaded(false))).toBe(state);
    });

    test('the button and the menu hide the console', () => {
        const shown = { ...smalrubyConsoleInitialState, visible: true };
        // the person chose the game over the console: the Japanese tab does not show the console again (#4435)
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

    test('the Japanese tab can show the game too, the console first (#4208)', () => {
        // the Japanese tab shows the console first: the console alone
        const consoleShown = makeState({
            koshien: { loaded: true },
            console: { visible: true },
            tab: JAPANESE_TAB_INDEX,
        });
        expect(isKoshienGameAvailable(consoleShown)).toBe(true);
        expect(isKoshienColumnActive(consoleShown)).toBe(false);
        expect(isKoshienGameInColumn(consoleShown)).toBe(false);
        // the button next to `>_` hid the console: the game fills the column, as in the Code tab
        const game = makeState({ koshien: { loaded: true }, tab: JAPANESE_TAB_INDEX });
        expect(isKoshienGameAvailable(game)).toBe(true);
        expect(isKoshienColumnActive(game)).toBe(true);
        expect(isKoshienGameInColumn(game)).toBe(true);
        // without the extension the Japanese tab is as before
        expect(isKoshienGameAvailable(makeState({ tab: JAPANESE_TAB_INDEX }))).toBe(false);
    });

    test('the full screen and the player keep their column', () => {
        expect(isKoshienGameInColumn(makeState({ koshien: { loaded: true }, mode: { isFullScreen: true } }))).toBe(
            false,
        );
        expect(isKoshienGameInColumn(makeState({ koshien: { loaded: true }, mode: { isPlayerOnly: true } }))).toBe(
            false,
        );
    });

    test('every tab shows the game', () => {
        [0, 1, 2, 3, JAPANESE_TAB_INDEX].forEach((tab) => {
            expect(isKoshienGameInColumn(makeState({ koshien: { loaded: true }, tab }))).toBe(true);
        });
    });
});
