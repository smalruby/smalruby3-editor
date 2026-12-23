import reducer, {
    dnclModeInitialState,
    setDnclMode,
    requestExternalExitDnclMode,
    clearExternalExitDnclModeRequest,
    setJapaneseEditError,
    setCodeTabProblems,
    requestPaletteRestore,
    clearPaletteRestoreRequest,
} from '../../../src/reducers/dncl-mode';

describe('dncl-mode reducer', () => {
    describe('initial state', () => {
        test('should have dnclMode as false by default', () => {
            expect(dnclModeInitialState.dnclMode).toBe(false);
        });

        test('should have exitDnclModeExternallyRequested as false', () => {
            expect(dnclModeInitialState.exitDnclModeExternallyRequested).toBe(false);
        });
    });

    describe('setDnclMode', () => {
        test('should set dnclMode to true', () => {
            const state = reducer(dnclModeInitialState, setDnclMode(true));
            expect(state.dnclMode).toBe(true);
        });

        test('should set dnclMode to false', () => {
            const state = reducer({ ...dnclModeInitialState, dnclMode: true }, setDnclMode(false));
            expect(state.dnclMode).toBe(false);
        });

        test('should not affect exitDnclModeExternallyRequested', () => {
            const state = reducer(dnclModeInitialState, setDnclMode(true));
            expect(state.exitDnclModeExternallyRequested).toBe(false);
        });
    });

    describe('requestExternalExitDnclMode', () => {
        test('should set exitDnclModeExternallyRequested to true', () => {
            const state = reducer(dnclModeInitialState, requestExternalExitDnclMode());
            expect(state.exitDnclModeExternallyRequested).toBe(true);
        });

        test('should not affect dnclMode', () => {
            const state = reducer({ ...dnclModeInitialState, dnclMode: true }, requestExternalExitDnclMode());
            expect(state.dnclMode).toBe(true);
        });
    });

    describe('clearExternalExitDnclModeRequest', () => {
        test('should reset exitDnclModeExternallyRequested to false', () => {
            const active = reducer(dnclModeInitialState, requestExternalExitDnclMode());
            expect(active.exitDnclModeExternallyRequested).toBe(true);

            const cleared = reducer(active, clearExternalExitDnclModeRequest());
            expect(cleared.exitDnclModeExternallyRequested).toBe(false);
        });

        test('should not affect dnclMode', () => {
            const active = { ...dnclModeInitialState, dnclMode: true, exitDnclModeExternallyRequested: true };
            const state = reducer(active, clearExternalExitDnclModeRequest());
            expect(state.dnclMode).toBe(true);
        });
    });

    // Issue #2560: the HOC must know that the editor holds Japanese lines that make no Ruby.
    describe('setJapaneseEditError', () => {
        test('should have japaneseEditError as false by default', () => {
            expect(dnclModeInitialState.japaneseEditError).toBe(false);
        });

        test('should set and clear japaneseEditError', () => {
            const state = reducer(dnclModeInitialState, setJapaneseEditError(true));
            expect(state.japaneseEditError).toBe(true);
            expect(reducer(state, setJapaneseEditError(false)).japaneseEditError).toBe(false);
        });

        test('should not affect dnclMode', () => {
            const state = reducer({ ...dnclModeInitialState, dnclMode: true }, setJapaneseEditError(true));
            expect(state.dnclMode).toBe(true);
        });
    });

    // Issue #2654: the blocks that kept the code tab from opening the Japanese tab.
    describe('setCodeTabProblems', () => {
        test('should have no problem by default', () => {
            expect(dnclModeInitialState.codeTabProblems).toEqual([]);
        });

        test('should set and clear the problems', () => {
            const problems = [{ blockId: 'a', targetId: 't', kind: 'alone', opcode: 'smalrubyConsole_input' }];
            const state = reducer(dnclModeInitialState, setCodeTabProblems(problems));
            expect(state.codeTabProblems).toBe(problems);
            expect(reducer(state, setCodeTabProblems(null)).codeTabProblems).toEqual([]);
        });

        test('should not affect dnclMode', () => {
            const state = reducer({ ...dnclModeInitialState, dnclMode: true }, setCodeTabProblems([]));
            expect(state.dnclMode).toBe(true);
        });
    });

    // The Japanese tab left without making anything puts the palette back (textbook-layout.md).
    describe('requestPaletteRestore', () => {
        test('should not ask by default', () => {
            expect(dnclModeInitialState.paletteRestoreRequested).toBe(false);
        });

        test('should ask and clear the asking', () => {
            const state = reducer(dnclModeInitialState, requestPaletteRestore());
            expect(state.paletteRestoreRequested).toBe(true);
            expect(reducer(state, clearPaletteRestoreRequest()).paletteRestoreRequested).toBe(false);
        });
    });

    describe('unknown action', () => {
        test('should return state unchanged', () => {
            const state = reducer(dnclModeInitialState, { type: 'UNKNOWN' });
            expect(state).toEqual(dnclModeInitialState);
        });
    });
});
