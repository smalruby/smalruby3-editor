import { clearGoogleDriveFile, setGoogleDriveFile } from '../../../src/reducers/google-drive-file';
import reducer, {
    connectComputerSaveTarget,
    disconnectSaveTarget,
    saveTargetInitialState,
    saveTargetProjectLoaded,
    setSaveTargetDirtyCount,
    setSaveTargetProblem,
    setSaveTargetStatus,
} from '../../../src/reducers/save-target';

describe('save-target reducer', () => {
    test('starts with no target', () => {
        expect(reducer(undefined, { type: 'anything' })).toEqual({
            kind: 'none',
            name: null,
            generation: 0,
            status: 'idle',
            dirtyCount: 0,
            problem: null,
        });
    });

    test('PROJECT_LOADED resets to none with the new generation', () => {
        const connected = reducer(saveTargetInitialState, connectComputerSaveTarget('a.sb3', 2));
        const next = reducer({ ...connected, status: 'error' }, saveTargetProjectLoaded(3));
        expect(next).toEqual({ ...saveTargetInitialState, generation: 3 });
    });

    test('PROJECT_LOADED tells when the previous project was read again after a failed load', () => {
        expect(saveTargetProjectLoaded(3).restored).toBeUndefined();
        expect(saveTargetProjectLoaded(3, { restored: true })).toMatchObject({ generation: 3, restored: true });
    });

    test('connecting to a computer file keeps the generation', () => {
        const state = { ...saveTargetInitialState, generation: 5, dirtyCount: 1 };
        expect(reducer(state, connectComputerSaveTarget('a.sb3'))).toEqual({
            ...state,
            kind: 'computer',
            name: 'a.sb3',
        });
        expect(reducer(state, connectComputerSaveTarget('a.sb3', 0)).dirtyCount).toBe(0);
    });

    test('disconnect goes back to none', () => {
        const state = reducer(saveTargetInitialState, connectComputerSaveTarget('a.sb3'));
        expect(reducer(state, disconnectSaveTarget()).kind).toBe('none');
    });

    test('status and dirty count', () => {
        let state = reducer(saveTargetInitialState, setSaveTargetStatus('saving'));
        state = reducer(state, setSaveTargetDirtyCount(4));
        expect(state.status).toBe('saving');
        expect(state.dirtyCount).toBe(4);
    });

    test('follows the Google Drive connection (only one target at a time)', () => {
        const computer = reducer(saveTargetInitialState, connectComputerSaveTarget('a.sb3'));
        const drive = reducer(computer, setGoogleDriveFile('id1', 'drive.sb3', null));
        expect(drive.kind).toBe('googleDrive');
        expect(drive.name).toBe('drive.sb3');
        expect(reducer(drive, clearGoogleDriveFile()).kind).toBe('none');
    });

    test('clearing Google Drive does not drop a computer file', () => {
        const computer = reducer(saveTargetInitialState, connectComputerSaveTarget('a.sb3'));
        expect(reducer(computer, clearGoogleDriveFile())).toBe(computer);
    });

    test('#3512: the problem that stopped autosave is kept until the target changes', () => {
        const connected = reducer(saveTargetInitialState, connectComputerSaveTarget('a.sb3'));
        const stopped = reducer(connected, setSaveTargetProblem('conflict'));
        expect(stopped.problem).toBe('conflict');
        expect(reducer(stopped, setSaveTargetStatus('saving')).problem).toBe('conflict');
        expect(reducer(stopped, setSaveTargetProblem(null)).problem).toBeNull();
        expect(reducer(stopped, connectComputerSaveTarget('b.sb3')).problem).toBeNull();
        expect(reducer(stopped, disconnectSaveTarget()).problem).toBeNull();
        expect(reducer(stopped, saveTargetProjectLoaded(2)).problem).toBeNull();
        expect(reducer(stopped, setGoogleDriveFile('id1', 'drive.sb3', null)).problem).toBeNull();
    });
});
