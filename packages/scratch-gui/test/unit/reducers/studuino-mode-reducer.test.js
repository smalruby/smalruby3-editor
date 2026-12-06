import { JAPANESE_TAB_INDEX } from '../../../src/reducers/editor-tab';
import reducer, {
    closeStuduinoLessonGuard,
    closeStuduinoPortSettings,
    getStuduinoLessonGuard,
    openStuduinoLessonGuard,
    getStuduinoModeSettings,
    hideStuduinoNormalModeMarks,
    isStuduinoNormalModeMarksVisible,
    isStuduinoPortSettingsVisible,
    openStuduinoSwitchDialog,
    showStuduinoNormalModeMarks,
    openStuduinoPortSettings,
    isStuduinoMode,
    isStuduinoBackStripVisible,
    isStuduinoBoardInColumn,
    isStuduinoStageShown,
    setStuduinoModeSettings,
    setStuduinoStageShown,
    studuinoModeInitialState,
} from '../../../src/reducers/studuino-mode';

const wrap = (studuinoMode) => ({ scratchGui: { studuinoMode } });

describe('studuino-mode reducer', () => {
    test('starts in the normal mode', () => {
        const state = reducer(undefined, { type: 'anything' });
        expect(state).toEqual(studuinoModeInitialState);
        expect(isStuduinoMode(wrap(state))).toBe(false);
    });

    test('keeps the copy of the VM settings', () => {
        const settings = {
            mode: 'studuino',
            ports: { A6: 'light_sensor' },
            calibration: { dcMotor: {}, servoMotor: {} },
            unknownVersion: null,
        };
        const state = reducer(undefined, setStuduinoModeSettings(settings));
        expect(isStuduinoMode(wrap(state))).toBe(true);
        expect(getStuduinoModeSettings(wrap(state))).toBe(settings);
    });

    test('falls back to the default settings', () => {
        const state = reducer(undefined, setStuduinoModeSettings(null));
        expect(isStuduinoMode(wrap(state))).toBe(false);
        expect(state.settings.mode).toBe('normal');
    });

    test('opens and closes the port settings', () => {
        let state = reducer(undefined, openStuduinoPortSettings());
        expect(isStuduinoPortSettingsVisible(wrap(state))).toBe(true);
        state = reducer(state, closeStuduinoPortSettings());
        expect(isStuduinoPortSettingsVisible(wrap(state))).toBe(false);
    });

    test('opens and closes the lesson guard (#3094)', () => {
        expect(getStuduinoLessonGuard(wrap(reducer(undefined, { type: 'anything' })))).toBeNull();
        let state = reducer(undefined, openStuduinoLessonGuard({ kind: 'start', courseId: 'jidou-sensor-motor' }));
        expect(getStuduinoLessonGuard(wrap(state))).toEqual({ kind: 'start', courseId: 'jidou-sensor-motor' });
        state = reducer(state, closeStuduinoLessonGuard());
        expect(getStuduinoLessonGuard(wrap(state))).toBeNull();
    });

    describe('the marks in the normal mode (#3085)', () => {
        test('are hidden at first, shown and hidden again', () => {
            expect(isStuduinoNormalModeMarksVisible(wrap(reducer(undefined, { type: 'anything' })))).toBe(false);
            let state = reducer(undefined, showStuduinoNormalModeMarks());
            expect(isStuduinoNormalModeMarksVisible(wrap(state))).toBe(true);
            state = reducer(state, hideStuduinoNormalModeMarks());
            expect(isStuduinoNormalModeMarksVisible(wrap(state))).toBe(false);
        });

        test('are hidden when the switch dialog opens again', () => {
            let state = reducer(undefined, showStuduinoNormalModeMarks());
            state = reducer(state, openStuduinoSwitchDialog(true, []));
            expect(isStuduinoNormalModeMarksVisible(wrap(state))).toBe(false);
        });

        test('are hidden when the mode is switched to the Studuino mode', () => {
            let state = reducer(undefined, showStuduinoNormalModeMarks());
            state = reducer(state, setStuduinoModeSettings({ mode: 'normal', ports: {} }));
            expect(isStuduinoNormalModeMarksVisible(wrap(state))).toBe(true);
            state = reducer(state, setStuduinoModeSettings({ mode: 'studuino', ports: {} }));
            expect(isStuduinoNormalModeMarksVisible(wrap(state))).toBe(false);
        });
    });

    describe('the practice board in the right column (#3103)', () => {
        const studuino = {
            mode: 'studuino',
            ports: {},
            calibration: { dcMotor: {}, servoMotor: {} },
            unknownVersion: null,
        };
        const full = (
            studuinoMode,
            { consoleVisible = false, isFullScreen = false, isPlayerOnly = false, activeTabIndex = 0 } = {},
        ) => ({
            scratchGui: {
                studuinoMode,
                smalrubyConsole: { visible: consoleVisible },
                mode: { isFullScreen, isPlayerOnly },
                editorTab: { activeTabIndex },
            },
        });

        test('is in the right column in the Studuino mode', () => {
            const state = reducer(undefined, setStuduinoModeSettings(studuino));
            expect(isStuduinoStageShown(wrap(state))).toBe(false);
            expect(isStuduinoBoardInColumn(full(state))).toBe(true);
        });

        test('is not in the right column in the normal mode', () => {
            const state = reducer(undefined, { type: 'anything' });
            expect(isStuduinoBoardInColumn(full(state))).toBe(false);
        });

        test('gives the place to the stage and the sprites while they are shown', () => {
            let state = reducer(undefined, setStuduinoModeSettings(studuino));
            state = reducer(state, setStuduinoStageShown(true));
            expect(isStuduinoStageShown(wrap(state))).toBe(true);
            expect(isStuduinoBoardInColumn(full(state))).toBe(false);
            expect(isStuduinoBackStripVisible(full(state))).toBe(true);
            state = reducer(state, setStuduinoStageShown(false));
            expect(isStuduinoBoardInColumn(full(state))).toBe(true);
            expect(isStuduinoBackStripVisible(full(state))).toBe(false);
        });

        test('leaves the column of the Japanese tab as it is (the guard moves out of it)', () => {
            let state = reducer(undefined, setStuduinoModeSettings(studuino));
            expect(isStuduinoBoardInColumn(full(state, { activeTabIndex: JAPANESE_TAB_INDEX }))).toBe(false);
            state = reducer(state, setStuduinoStageShown(true));
            expect(isStuduinoBackStripVisible(full(state, { activeTabIndex: JAPANESE_TAB_INDEX }))).toBe(false);
        });

        test('gives the place to the console, the full screen and the player', () => {
            const state = reducer(undefined, setStuduinoModeSettings(studuino));
            expect(isStuduinoBoardInColumn(full(state, { consoleVisible: true }))).toBe(false);
            expect(isStuduinoBoardInColumn(full(state, { isFullScreen: true }))).toBe(false);
            expect(isStuduinoBoardInColumn(full(state, { isPlayerOnly: true }))).toBe(false);
            const shown = reducer(state, setStuduinoStageShown(true));
            expect(isStuduinoBackStripVisible(full(shown, { consoleVisible: true }))).toBe(false);
            expect(isStuduinoBackStripVisible(full(shown, { isFullScreen: true }))).toBe(false);
        });

        test('shows the board again after going back to the normal mode and to the Studuino mode', () => {
            let state = reducer(undefined, setStuduinoModeSettings(studuino));
            state = reducer(state, setStuduinoStageShown(true));
            state = reducer(state, setStuduinoModeSettings(null));
            state = reducer(state, setStuduinoModeSettings(studuino));
            expect(isStuduinoStageShown(wrap(state))).toBe(false);
        });

        test('does not fail on a partial state', () => {
            expect(isStuduinoBoardInColumn({ scratchGui: {} })).toBe(false);
            expect(isStuduinoBackStripVisible({ scratchGui: {} })).toBe(false);
        });
    });
});
