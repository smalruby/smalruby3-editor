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
    setStuduinoModeSettings,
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
});
