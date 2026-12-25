import { isHeaderAsHighAsTabs, isStudentJoined } from '../../../src/containers/stage-header.jsx';
import reducer, { setStuduinoModeSettings, setStuduinoStageShown } from '../../../src/reducers/studuino-mode';

describe('stage-header classroom gating (isStudentJoined)', () => {
    test('returns false when classroom state is missing', () => {
        expect(isStudentJoined(undefined)).toBe(false);
        expect(isStudentJoined(null)).toBe(false);
    });

    test('returns false when no student session', () => {
        expect(isStudentJoined({ role: null, classroomId: null, sessionToken: null })).toBe(false);
    });

    test('returns false for a teacher session', () => {
        expect(isStudentJoined({ role: 'teacher', classroomId: 'class-1', sessionToken: 'tok' })).toBe(false);
    });

    test('returns false when the student session is incomplete', () => {
        // joinCode entered but not yet joined (no classroomId / sessionToken)
        expect(isStudentJoined({ role: 'student', classroomId: null, sessionToken: null })).toBe(false);
        expect(isStudentJoined({ role: 'student', classroomId: 'class-1', sessionToken: null })).toBe(false);
    });

    test('returns true only when a student is fully joined', () => {
        expect(isStudentJoined({ role: 'student', classroomId: 'class-1', sessionToken: 'tok' })).toBe(true);
    });
});

// The stage header of the editor is as high as the tabs on the left (#3197): the right column (the practice
// board, the practice game of the Koshien or the console) starts at the top of the script area, and the
// buttons next to the green flag stay where they are when the column shows the stage again (#4040).
describe('stage-header as high as the tabs (isHeaderAsHighAsTabs)', () => {
    const studuino = {
        mode: 'studuino',
        ports: {},
        calibration: { dcMotor: {}, servoMotor: {} },
        unknownVersion: null,
    };
    const stateOf = (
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
    const normal = reducer(undefined, { type: 'anything' });
    const board = reducer(undefined, setStuduinoModeSettings(studuino));

    test('with the practice board of the Studuino mode', () => {
        expect(isHeaderAsHighAsTabs(stateOf(board))).toBe(true);
    });

    test('with the console', () => {
        expect(isHeaderAsHighAsTabs(stateOf(normal, { consoleVisible: true }))).toBe(true);
        expect(isHeaderAsHighAsTabs(stateOf(board, { consoleVisible: true }))).toBe(true);
    });

    test('while the stage is shown, too: the buttons do not move when the column changes (#4040)', () => {
        expect(isHeaderAsHighAsTabs(stateOf(normal))).toBe(true);
        expect(isHeaderAsHighAsTabs(stateOf(reducer(board, setStuduinoStageShown(true))))).toBe(true);
        expect(isHeaderAsHighAsTabs({ scratchGui: { mode: {} } })).toBe(true);
    });

    test('not in the full screen and in the player', () => {
        expect(isHeaderAsHighAsTabs(stateOf(board, { isFullScreen: true }))).toBe(false);
        expect(isHeaderAsHighAsTabs(stateOf(normal, { consoleVisible: true, isPlayerOnly: true }))).toBe(false);
    });
});
