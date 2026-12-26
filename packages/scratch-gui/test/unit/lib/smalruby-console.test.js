import { getStageDimensions } from '../../../src/lib/screen-utils';
import {
    defaultSmalrubyConsoleAction,
    hideDefaultSmalrubyConsoleForKoshien,
    hideSmalrubyConsole,
    loadSmalrubyConsoleExtension,
    shouldLoadSmalrubyConsoleExtension,
    shouldShowSmalrubyConsoleByDefault,
    showSmalrubyConsole,
    stageCanvasSize,
} from '../../../src/lib/smalruby-console';
import {
    BLOCKS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
    SOUNDS_TAB_INDEX,
} from '../../../src/reducers/editor-tab';
import smalrubyConsoleReducer, {
    hideDefaultSmalrubyConsole,
    resetSmalrubyConsole,
    showSmalrubyConsoleByDefault,
    smalrubyConsoleInitialState,
    toggleSmalrubyConsole,
} from '../../../src/reducers/smalruby-console';

describe('showSmalrubyConsole', () => {
    test('shows only the console, without the VM (the extension is not added here)', () => {
        const dispatch = jest.fn();

        // The extension is added by the conversion when the program prints or reads (#2372)
        expect(showSmalrubyConsole(dispatch)).toBeUndefined();

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith(showSmalrubyConsoleByDefault());
    });
});

describe('shouldShowSmalrubyConsoleByDefault', () => {
    test('shows the console in the Japanese tab of the Japanese mode', () => {
        expect(shouldShowSmalrubyConsoleByDefault({ dnclMode: true, activeTabIndex: JAPANESE_TAB_INDEX })).toBe(true);
    });

    test('shows the console in the other tabs of the Japanese mode (a reload in the Code tab, B31)', () => {
        expect(shouldShowSmalrubyConsoleByDefault({ dnclMode: true, activeTabIndex: BLOCKS_TAB_INDEX })).toBe(true);
        expect(shouldShowSmalrubyConsoleByDefault({ dnclMode: true, activeTabIndex: COSTUMES_TAB_INDEX })).toBe(true);
    });

    test('leaves the stage in the Ruby tab', () => {
        expect(shouldShowSmalrubyConsoleByDefault({ dnclMode: true, activeTabIndex: RUBY_TAB_INDEX })).toBe(false);
    });

    test('leaves the stage out of the Japanese mode', () => {
        expect(shouldShowSmalrubyConsoleByDefault({ dnclMode: false, activeTabIndex: BLOCKS_TAB_INDEX })).toBe(false);
        expect(shouldShowSmalrubyConsoleByDefault({ dnclMode: false, activeTabIndex: JAPANESE_TAB_INDEX })).toBe(
            false,
        );
    });

    test('leaves the stage in a lesson that does not allow the Japanese mode', () => {
        expect(
            shouldShowSmalrubyConsoleByDefault({
                dnclMode: true,
                dnclModeLocked: true,
                activeTabIndex: BLOCKS_TAB_INDEX,
            }),
        ).toBe(false);
    });
});

// The koshien practice game is the right column out of the Japanese tab: the console is shown by default only
// in the Japanese tab (#3741, docs/extension-koshien/README.md「タブ」).
describe('shouldShowSmalrubyConsoleByDefault with the koshien practice game', () => {
    test('shows the console in the Japanese tab', () => {
        expect(
            shouldShowSmalrubyConsoleByDefault({
                dnclMode: true,
                activeTabIndex: JAPANESE_TAB_INDEX,
                koshienGame: true,
            }),
        ).toBe(true);
    });

    test('leaves the practice game in the other tabs', () => {
        for (const activeTabIndex of [BLOCKS_TAB_INDEX, COSTUMES_TAB_INDEX, SOUNDS_TAB_INDEX, RUBY_TAB_INDEX]) {
            expect(shouldShowSmalrubyConsoleByDefault({ dnclMode: true, activeTabIndex, koshienGame: true })).toBe(
                false,
            );
        }
    });
});

// #4208: the Japanese tab can show the practice game too. Choosing another sprite (the editing target changes)
// must not bring the console back over the game the person chose with its button.
describe('defaultSmalrubyConsoleAction', () => {
    test('shows the console when the Japanese tab is opened, with the practice game too', () => {
        expect(defaultSmalrubyConsoleAction({ showsConsoleByDefault: true, shownBefore: false })).toBe('show');
        expect(
            defaultSmalrubyConsoleAction({ showsConsoleByDefault: true, shownBefore: false, koshienGame: true }),
        ).toBe('show');
    });

    test('shows the console again after a project is loaded, without the practice game', () => {
        expect(defaultSmalrubyConsoleAction({ showsConsoleByDefault: true, shownBefore: true })).toBe('show');
    });

    test('leaves the practice game when another sprite is chosen in the Japanese tab', () => {
        expect(
            defaultSmalrubyConsoleAction({ showsConsoleByDefault: true, shownBefore: true, koshienGame: true }),
        ).toBeNull();
    });

    test('hides the console the Japanese tab showed when it is left, with the practice game', () => {
        expect(
            defaultSmalrubyConsoleAction({ showsConsoleByDefault: false, shownBefore: true, koshienGame: true }),
        ).toBe('hideDefault');
        expect(defaultSmalrubyConsoleAction({ showsConsoleByDefault: false, shownBefore: true })).toBeNull();
    });
});

describe('hideDefaultSmalrubyConsoleForKoshien', () => {
    test('hides the console the Japanese tab showed', () => {
        const dispatch = jest.fn();
        hideDefaultSmalrubyConsoleForKoshien(dispatch);
        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith(hideDefaultSmalrubyConsole());
    });
});

describe('shouldLoadSmalrubyConsoleExtension', () => {
    test('loads the console extension in the Japanese mode, so that the palette has the console (B32)', () => {
        expect(shouldLoadSmalrubyConsoleExtension({ dnclMode: true })).toBe(true);
    });

    test('does not load it out of the Japanese mode', () => {
        expect(shouldLoadSmalrubyConsoleExtension({ dnclMode: false })).toBe(false);
    });

    test('does not load it in a lesson that does not allow the Japanese mode', () => {
        expect(shouldLoadSmalrubyConsoleExtension({ dnclMode: true, dnclModeLocked: true })).toBe(false);
    });
});

describe('loadSmalrubyConsoleExtension', () => {
    const makeVm = (loaded) => ({
        extensionManager: {
            isExtensionLoaded: jest.fn(() => loaded),
            loadExtensionURL: jest.fn(() => Promise.resolve()),
        },
    });

    test('loads the console extension when it is not loaded yet', async () => {
        const vm = makeVm(false);
        await loadSmalrubyConsoleExtension(vm);
        expect(vm.extensionManager.isExtensionLoaded).toHaveBeenCalledWith('smalrubyConsole');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('smalrubyConsole');
    });

    test('does nothing when it is loaded already', async () => {
        const vm = makeVm(true);
        await loadSmalrubyConsoleExtension(vm);
        expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalled();
    });

    test('does nothing without the extension manager', async () => {
        await expect(loadSmalrubyConsoleExtension(null)).resolves.toBeUndefined();
        await expect(loadSmalrubyConsoleExtension({})).resolves.toBeUndefined();
    });
});

describe('hideSmalrubyConsole', () => {
    test('shows the stage again, and forgets that the user hid the console', () => {
        const dispatch = jest.fn();
        hideSmalrubyConsole(dispatch);
        expect(dispatch).toHaveBeenCalledWith(resetSmalrubyConsole());
    });

    test('with the koshien practice game, hides only the console the Japanese tab showed (#4732)', () => {
        const dispatch = jest.fn();
        hideSmalrubyConsole(dispatch, { koshienGame: true });
        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith(hideDefaultSmalrubyConsole());
    });
});

// The Japanese tab left without making anything (docs/design-system/textbook-layout.md) gives the usual mode back.
// With the koshien practice game, the console the person showed or closed is kept (docs/design-system/code-tab.md).
describe('hideSmalrubyConsole when the Japanese tab is left without making anything', () => {
    const leave = (state, options) => {
        let next = state;
        hideSmalrubyConsole((action) => {
            next = smalrubyConsoleReducer(next, action);
        }, options);
        return next;
    };
    const reduce = (...actions) => actions.reduce(smalrubyConsoleReducer, smalrubyConsoleInitialState);
    const openedByPerson = () => reduce(toggleSmalrubyConsole(), showSmalrubyConsoleByDefault());
    const closedByPerson = () => reduce(showSmalrubyConsoleByDefault(), toggleSmalrubyConsole());

    test('hides the console and forgets what the person did, without the practice game', () => {
        expect(leave(openedByPerson())).toMatchObject({ visible: false, hiddenByUser: false });
        expect(leave(closedByPerson())).toMatchObject({ visible: false, hiddenByUser: false });
    });

    test('hides the console the Japanese tab showed, with the practice game', () => {
        const state = leave(reduce(showSmalrubyConsoleByDefault()), { koshienGame: true });
        expect(state).toMatchObject({ visible: false, hiddenByUser: false });
    });

    test('keeps the console the person opened with `>_`, with the practice game (#3741)', () => {
        expect(leave(openedByPerson(), { koshienGame: true }).visible).toBe(true);
    });

    test('keeps the console the person closed closed in the next Japanese tab, with the practice game (#4435)', () => {
        const state = leave(closedByPerson(), { koshienGame: true });
        expect(smalrubyConsoleReducer(state, showSmalrubyConsoleByDefault()).visible).toBe(false);
    });
});

// The console while the person moves between the tabs, as containers/ruby-tab.jsx does it: the console shown by
// default follows the tab, and the Ruby tab hides the console (docs/design-system/code-tab.md「タブを移ったとき」).
describe('the console when the person moves between the tabs', () => {
    const makeEditor = ({ koshienGame }) => {
        let state = smalrubyConsoleInitialState;
        let shownBefore = false;
        let dnclMode = false;
        const dispatch = (action) => {
            state = smalrubyConsoleReducer(state, action);
        };
        return {
            pressButton: () => dispatch(toggleSmalrubyConsole()),
            openTab: (activeTabIndex) => {
                if (activeTabIndex === JAPANESE_TAB_INDEX) dnclMode = true;
                if (activeTabIndex === RUBY_TAB_INDEX) dnclMode = false;
                const showsConsoleByDefault = shouldShowSmalrubyConsoleByDefault({
                    dnclMode,
                    activeTabIndex,
                    koshienGame,
                });
                const action = defaultSmalrubyConsoleAction({ showsConsoleByDefault, shownBefore, koshienGame });
                shownBefore = showsConsoleByDefault;
                if (action === 'show') showSmalrubyConsole(dispatch);
                if (action === 'hideDefault') hideDefaultSmalrubyConsoleForKoshien(dispatch);
                if (activeTabIndex === RUBY_TAB_INDEX) hideSmalrubyConsole(dispatch, { koshienGame });
                return state.visible;
            },
        };
    };

    test('with the practice game, the console opened with `>_` stays in every tab (#4732)', () => {
        const editor = makeEditor({ koshienGame: true });
        editor.openTab(BLOCKS_TAB_INDEX);
        editor.pressButton();
        const tabs = [RUBY_TAB_INDEX, BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX, COSTUMES_TAB_INDEX];
        expect(tabs.map(editor.openTab)).toEqual([true, true, true, true, true]);
    });

    test('with the practice game, the Ruby tab hides the console the Japanese tab showed', () => {
        const editor = makeEditor({ koshienGame: true });
        const tabs = [JAPANESE_TAB_INDEX, RUBY_TAB_INDEX, JAPANESE_TAB_INDEX];
        expect(tabs.map(editor.openTab)).toEqual([true, false, true]);
    });

    test('with the practice game, the console the person closed stays closed through the Ruby tab (#4435)', () => {
        const editor = makeEditor({ koshienGame: true });
        editor.openTab(JAPANESE_TAB_INDEX);
        editor.pressButton();
        const tabs = [RUBY_TAB_INDEX, BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX];
        expect(tabs.map(editor.openTab)).toEqual([false, false, false]);
    });

    test('without the practice game, the Ruby tab gives the stage back and forgets what the person did', () => {
        const editor = makeEditor({ koshienGame: false });
        editor.openTab(BLOCKS_TAB_INDEX);
        editor.pressButton();
        expect([RUBY_TAB_INDEX, BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX].map(editor.openTab)).toEqual([
            false,
            false,
            true,
        ]);
        editor.pressButton();
        expect([RUBY_TAB_INDEX, JAPANESE_TAB_INDEX].map(editor.openTab)).toEqual([false, true]);
    });
});

describe('stageCanvasSize', () => {
    test('keeps the measured size of a shown stage', () => {
        expect(stageCanvasSize({ width: 360, height: 270 }, 'middle')).toEqual({ width: 360, height: 270 });
    });

    test('keeps the size of the stage while the console hides it (a 0×0 canvas has no thumbnail)', () => {
        const { width, height } = getStageDimensions('middle', false);
        expect(stageCanvasSize({ width: 0, height: 0 }, 'middle')).toEqual({ width, height });
        expect(width).toBeGreaterThan(0);
        expect(height).toBeGreaterThan(0);
    });
});
