/* eslint-env jest */
import {
    GOOGLE_DRIVE_SAVE_ALERT_CLOSE_SAVING,
    GOOGLE_DRIVE_SAVE_ALERT_SAVED,
    GOOGLE_DRIVE_SAVE_ALERT_SAVING,
    decideGoogleDriveSaveAlert,
    mergeGoogleDriveSaveStatus,
} from '../../../src/lib/google-drive-save-alert';

describe('mergeGoogleDriveSaveStatus', () => {
    test('is saving when either save is saving', () => {
        expect(mergeGoogleDriveSaveStatus('saving', 'idle')).toBe('saving');
        expect(mergeGoogleDriveSaveStatus('idle', 'saving')).toBe('saving');
        expect(mergeGoogleDriveSaveStatus('saved', 'saving')).toBe('saving');
    });

    test('is saved when either save is saved and none is saving', () => {
        expect(mergeGoogleDriveSaveStatus('saved', 'idle')).toBe('saved');
        expect(mergeGoogleDriveSaveStatus('idle', 'saved')).toBe('saved');
    });

    test('is idle otherwise (auth_error and unknown values count as idle)', () => {
        expect(mergeGoogleDriveSaveStatus('idle', 'idle')).toBe('idle');
        expect(mergeGoogleDriveSaveStatus('idle', 'auth_error')).toBe('idle');
        expect(mergeGoogleDriveSaveStatus(undefined, undefined)).toBe('idle');
    });
});

describe('decideGoogleDriveSaveAlert', () => {
    test('shows the saving alert when the save starts', () => {
        expect(decideGoogleDriveSaveAlert('idle', 'saving')).toBe(GOOGLE_DRIVE_SAVE_ALERT_SAVING);
        expect(decideGoogleDriveSaveAlert('saved', 'saving')).toBe(GOOGLE_DRIVE_SAVE_ALERT_SAVING);
    });

    test('shows the saved alert when the save ends', () => {
        expect(decideGoogleDriveSaveAlert('saving', 'saved')).toBe(GOOGLE_DRIVE_SAVE_ALERT_SAVED);
        expect(decideGoogleDriveSaveAlert('idle', 'saved')).toBe(GOOGLE_DRIVE_SAVE_ALERT_SAVED);
    });

    test('closes the saving alert when the save stops without saving (error, cancel)', () => {
        expect(decideGoogleDriveSaveAlert('saving', 'idle')).toBe(GOOGLE_DRIVE_SAVE_ALERT_CLOSE_SAVING);
    });

    test('does nothing when the status does not change, or the saved notice goes back to idle', () => {
        expect(decideGoogleDriveSaveAlert('idle', 'idle')).toBeNull();
        expect(decideGoogleDriveSaveAlert('saving', 'saving')).toBeNull();
        expect(decideGoogleDriveSaveAlert('saved', 'saved')).toBeNull();
        // 「保存しました」のアラートは自分で消えるので、idle に戻っても何もしない
        expect(decideGoogleDriveSaveAlert('saved', 'idle')).toBeNull();
    });
});
