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

    // the console the person closed stays closed until the person shows it, with the koshien practice game too
    // (#4435, in place of #4041): the Japanese tab does not show it again
    test('with the koshien practice game, closing the console with `>_` keeps it hidden', () => {
        let state = reducer(undefined, toggleSmalrubyConsole());
        expect(state.visible).toBe(true);
        state = reducer(state, toggleSmalrubyConsole());
        expect(state).toMatchObject({ visible: false, hiddenByUser: true });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(false);
        // `>_` again: the person shows it, and the Japanese tab shows it again
        state = reducer(state, toggleSmalrubyConsole());
        expect(state).toMatchObject({ visible: true, hiddenByUser: false });
    });

    test('hiding the console from the strip keeps it hidden, with the koshien practice game too (#4435)', () => {
        let state = reducer(undefined, setSmalrubyConsoleVisible(true));
        state = reducer(state, setSmalrubyConsoleVisible(false, { koshienGame: true, showStage: true }));
        expect(state).toMatchObject({ visible: false, hiddenByUser: true });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(false);
        state = reducer(undefined, setSmalrubyConsoleVisible(true));
        state = reducer(state, setSmalrubyConsoleVisible(false, { koshienGame: false }));
        expect(state.hiddenByUser).toBe(true);
    });

    test('the Japanese tab console the person did not close comes back (#3741)', () => {
        let state = reducer(undefined, showSmalrubyConsoleByDefault());
        expect(state).toMatchObject({ visible: true, shownByDefault: true });
        state = reducer(state, hideDefaultSmalrubyConsole());
        expect(state).toMatchObject({ visible: false, hiddenByUser: false });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(true);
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

    // with the koshien practice game, the Ruby tab is one of the tabs of the game: the console the person closed
    // stays closed in the next Japanese tab (#4435)
    test('with the koshien practice game, the Ruby tab keeps the hiding by the user', () => {
        let state = reducer(undefined, showSmalrubyConsoleByDefault());
        state = reducer(state, toggleSmalrubyConsole());
        state = reducer(state, resetSmalrubyConsole({ keepHiddenByUser: true }));
        expect(state).toMatchObject({ visible: false, hiddenByUser: true });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(false);
        // the console the person opened with `>_` is hidden, as before, and the Japanese tab shows it again
        state = reducer(undefined, toggleSmalrubyConsole());
        state = reducer(state, resetSmalrubyConsole({ keepHiddenByUser: true }));
        expect(state).toMatchObject({ visible: false, hiddenByUser: false, shownByDefault: false });
        expect(reducer(state, showSmalrubyConsoleByDefault()).visible).toBe(true);
        // nothing to hide or forget: nothing changes
        const hidden = reducer(undefined, setSmalrubyConsoleVisible(false));
        expect(reducer(hidden, resetSmalrubyConsole({ keepHiddenByUser: true }))).toBe(hidden);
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
