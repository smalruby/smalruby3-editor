import { isRightColumnInUse, isStudentJoined } from '../../../src/containers/stage-header.jsx';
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

// The stage header is as high as the tabs while the board or the console fills the right column (#3197).
describe('stage-header in the right column (isRightColumnInUse)', () => {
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

    test('is in use with the practice board of the Studuino mode', () => {
        expect(isRightColumnInUse(stateOf(board))).toBe(true);
    });

    test('is in use with the console', () => {
        expect(isRightColumnInUse(stateOf(normal, { consoleVisible: true }))).toBe(true);
        expect(isRightColumnInUse(stateOf(board, { consoleVisible: true }))).toBe(true);
    });

    test('is not in use while the stage is shown', () => {
        expect(isRightColumnInUse(stateOf(normal))).toBe(false);
        expect(isRightColumnInUse(stateOf(reducer(board, setStuduinoStageShown(true))))).toBe(false);
    });

    test('is not in use in the full screen and in the player', () => {
        expect(isRightColumnInUse(stateOf(board, { isFullScreen: true }))).toBe(false);
        expect(isRightColumnInUse(stateOf(normal, { consoleVisible: true, isPlayerOnly: true }))).toBe(false);
    });

    test('is not in use without the state of the console and the Studuino mode', () => {
        expect(isRightColumnInUse({ scratchGui: { mode: {} } })).toBe(false);
    });
});
