import reducer, {
    addSmalrubyConsoleLine,
    addSmalrubyConsoleWarning,
    clearSmalrubyConsole,
    hideDefaultSmalrubyConsole,
    MAX_CONSOLE_LINES,
    mergePropsWithKoshienGame,
    resetSmalrubyConsole,
    setSmalrubyConsoleVisible,
    showSmalrubyConsoleByDefault,
    smalrubyConsoleInitialState,
    toggleSmalrubyConsole,
} from '../../../src/reducers/smalruby-console';

describe('smalruby-console reducer', () => {
    test('is hidden with no lines at first', () => {
        expect(reducer(undefined, { type: 'anything' })).toEqual(smalrubyConsoleInitialState);
        expect(smalrubyConsoleInitialState).toEqual({
            visible: false,
            hiddenByUser: false,
            shownByDefault: false,
            lines: [],
            unread: 0,
        });
    });

    test('counts the lines printed while hidden, and forgets the count when shown', () => {
        let state = reducer(undefined, addSmalrubyConsoleLine('a'));
        state = reducer(state, addSmalrubyConsoleLine(2));
        expect(state.lines).toEqual([
            { text: 'a', kind: 'output' },
            { text: '2', kind: 'output' },
        ]);
        expect(state.unread).toBe(2);
        state = reducer(state, setSmalrubyConsoleVisible(true));
        expect(state).toMatchObject({ visible: true, unread: 0 });
        state = reducer(state, addSmalrubyConsoleLine('b', 'input'));
        expect(state.unread).toBe(0);
        expect(state.lines[2]).toEqual({ text: 'b', kind: 'input' });
    });

    test('toggles', () => {
        let state = reducer(undefined, toggleSmalrubyConsole());
        expect(state.visible).toBe(true);
        state = reducer(state, toggleSmalrubyConsole());
        expect(state.visible).toBe(false);
    });

    test('keeps the console hidden by the user when the Japanese tab shows it again (B08)', () => {
        let state = reducer(undefined, showSmalrubyConsoleByDefault());
        expect(state.visible).toBe(true);
        state = reducer(state, toggleSmalrubyConsole());
        expect(state).toMatchObject({ visible: false, hiddenByUser: true });
        state = reducer(state, showSmalrubyConsoleByDefault());
        expect(state.visible).toBe(false);
        state = reducer(state, toggleSmalrubyConsole());
        expect(state).toMatchObject({ visible: true, hiddenByUser: false });
    });

    test('with the koshien practice game, closing the console with `>_` does not keep it hidden (#4041)', () => {
        // the Code tab: `>_` shows the console, `>_` again brings the practice game back
        let state = reducer(undefined, toggleSmalrubyConsole({ koshienGame: true }));
        expect(state.visible).toBe(true);
        state = reducer(state, toggleSmalrubyConsole({ koshienGame: true }));
        expect(state).toMatchObject({ visible: false, hiddenByUser: false });
        // the Japanese tab shows the console, and leaving it brings the game back
        state = reducer(state, showSmalrubyConsoleByDefault());
        expect(state).toMatchObject({ visible: true, shownByDefault: true });
        expect(reducer(state, hideDefaultSmalrubyConsole()).visible).toBe(false);
    });

    test('with the koshien practice game, closing forgets that the Japanese tab console was hidden (#4041)', () => {
        let state = reducer(undefined, showSmalrubyConsoleByDefault());
        state = reducer(state, toggleSmalrubyConsole());
        expect(state.hiddenByUser).toBe(true);
        state = reducer(state, toggleSmalrubyConsole({ koshienGame: true }));
        state = reducer(state, toggleSmalrubyConsole({ koshienGame: true }));
        expect(state.hiddenByUser).toBe(false);
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(true);
    });

    test('with the koshien practice game, hiding the console from the strip does not keep it hidden (#4041)', () => {
        let state = reducer(undefined, toggleSmalrubyConsole({ koshienGame: true }));
        state = reducer(state, setSmalrubyConsoleVisible(false, { koshienGame: true }));
        expect(state).toMatchObject({ visible: false, hiddenByUser: false });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(true);
        // without the game (the Japanese tab, or no koshien), the strip hides it as the user (B08)
        state = reducer(undefined, setSmalrubyConsoleVisible(true));
        state = reducer(state, setSmalrubyConsoleVisible(false, { koshienGame: false }));
        expect(state.hiddenByUser).toBe(true);
    });

    test('without the koshien practice game, closing with `>_` keeps it hidden in the Japanese tab (B08)', () => {
        let state = reducer(undefined, toggleSmalrubyConsole({ koshienGame: false }));
        state = reducer(state, toggleSmalrubyConsole({ koshienGame: false }));
        expect(state).toMatchObject({ visible: false, hiddenByUser: true });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(false);
    });

    test('takes hiding with the close button as the user hiding it', () => {
        let state = reducer(undefined, setSmalrubyConsoleVisible(true));
        state = reducer(state, setSmalrubyConsoleVisible(false));
        expect(state.hiddenByUser).toBe(true);
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(false);
    });

    test('forgets the hiding by the user when the Ruby tab gives the stage back', () => {
        let state = reducer(undefined, toggleSmalrubyConsole());
        state = reducer(state, toggleSmalrubyConsole());
        state = reducer(state, resetSmalrubyConsole());
        expect(state).toMatchObject({ visible: false, hiddenByUser: false });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(true);
    });

    // The koshien practice game comes back when the Japanese tab is left (#3741): the console the Japanese
    // tab showed is hidden, the console the user showed with `>_` stays.
    test('hides the console the Japanese tab showed, as if it had not been shown', () => {
        const shown = reducer(undefined, showSmalrubyConsoleByDefault());
        expect(shown).toMatchObject({ visible: true, shownByDefault: true });
        const state = reducer(shown, hideDefaultSmalrubyConsole());
        expect(state).toMatchObject({ visible: false, hiddenByUser: false, shownByDefault: false });
        // the next Japanese tab shows it again
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(true);
    });

    test('keeps the console the user showed when the Japanese tab is left', () => {
        const byButton = reducer(undefined, toggleSmalrubyConsole());
        expect(byButton.shownByDefault).toBe(false);
        // the Japanese tab does not take it over
        const inJapaneseTab = reducer(byButton, showSmalrubyConsoleByDefault());
        expect(inJapaneseTab).toBe(byButton);
        expect(reducer(inJapaneseTab, hideDefaultSmalrubyConsole())).toBe(byButton);
        // closed and opened again by the user: the user's console
        let state = reducer(undefined, showSmalrubyConsoleByDefault());
        state = reducer(state, toggleSmalrubyConsole());
        state = reducer(state, toggleSmalrubyConsole());
        expect(reducer(state, hideDefaultSmalrubyConsole()).visible).toBe(true);
        // shown again for the program waiting for an answer, after the user closed it
        state = reducer(undefined, showSmalrubyConsoleByDefault());
        state = reducer(state, setSmalrubyConsoleVisible(false));
        state = reducer(state, setSmalrubyConsoleVisible(true));
        expect(reducer(state, hideDefaultSmalrubyConsole()).visible).toBe(true);
    });

    test('leaves a hidden console as it is when the Japanese tab is left', () => {
        const hidden = reducer(reducer(undefined, toggleSmalrubyConsole()), toggleSmalrubyConsole());
        expect(reducer(hidden, hideDefaultSmalrubyConsole())).toBe(hidden);
        expect(reducer(undefined, hideDefaultSmalrubyConsole())).toEqual(smalrubyConsoleInitialState);
    });

    test('keeps the newest lines only', () => {
        let state = smalrubyConsoleInitialState;
        for (let i = 0; i < MAX_CONSOLE_LINES + 5; i++) state = reducer(state, addSmalrubyConsoleLine(i));
        expect(state.lines).toHaveLength(MAX_CONSOLE_LINES);
        expect(state.lines[0].text).toBe('5');
    });

    test('clears', () => {
        let state = reducer(undefined, addSmalrubyConsoleLine('a'));
        state = reducer(state, clearSmalrubyConsole());
        expect(state).toMatchObject({ lines: [], unread: 0 });
        expect(reducer(state, clearSmalrubyConsole())).toBe(state);
    });
    // The runtime warnings of the Japanese mode (#2782, D3): one row for a key, with a count.
    test('adds a warning row once for its key and counts it again', () => {
        const warning = { key: 'C1:line:4', text: '言う内容[-1]: ...', line: 4, label: '(4)' };
        let state = reducer(undefined, addSmalrubyConsoleLine('a'));
        state = reducer(state, addSmalrubyConsoleWarning(warning));
        state = reducer(state, addSmalrubyConsoleLine('b'));
        state = reducer(state, addSmalrubyConsoleWarning({ ...warning, text: 'another index' }));
        state = reducer(state, addSmalrubyConsoleWarning(warning));
        state = reducer(state, addSmalrubyConsoleWarning({ ...warning, count: 2 }));
        expect(state.lines).toEqual([
            { text: 'a', kind: 'output' },
            { text: '言う内容[-1]: ...', kind: 'warning', key: 'C1:line:4', line: 4, label: '(4)', count: 5 },
            { text: 'b', kind: 'output' },
        ]);
        // A count does not make a new unread line.
        expect(state.unread).toBe(3);
    });

    test('keeps a warning without a line', () => {
        const state = reducer(undefined, addSmalrubyConsoleWarning({ key: 'C1:block:x', text: 'w' }));
        expect(state.lines).toEqual([
            { text: 'w', kind: 'warning', key: 'C1:block:x', line: null, label: null, count: 1 },
        ]);
    });
});

// the console button and the strip of the Japanese tab tell their handler whether the koshien practice game is
// the right column, with the same mergeProps (#4041, #4094)
describe('mergePropsWithKoshienGame', () => {
    test('passes koshienGame to the handler and drops it from the props', () => {
        const onHide = jest.fn();
        const mergeProps = mergePropsWithKoshienGame('onHide');
        const props = mergeProps({ isOpen: true, koshienGame: true }, { onHide }, { vm: null });
        expect(props).not.toHaveProperty('koshienGame');
        expect(props).toMatchObject({ isOpen: true, vm: null });
        props.onHide();
        expect(onHide).toHaveBeenCalledWith(true);
        mergeProps({ koshienGame: false }, { onHide }, {}).onHide();
        expect(onHide).toHaveBeenLastCalledWith(false);
    });
});
