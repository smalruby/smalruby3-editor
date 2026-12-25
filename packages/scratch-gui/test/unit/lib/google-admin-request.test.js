/**
 * The text a teacher hands to the school's Google Workspace administrator (#3494).
 */
import { createIntl } from 'react-intl';
import { ADMIN_REQUEST_SCOPES, buildAdminRequestText } from '../../../src/lib/google-admin-request';
import { CLASSROOM_SCOPE_LIST } from '../../../src/lib/google-classroom-auth';
import { DRIVE_SCOPE_LIST } from '../../../src/lib/google-drive-api';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const CLIENT_ID = '123-test.apps.googleusercontent.com';

describe('buildAdminRequestText', () => {
    test('the scopes are the ones the code asks Google for', () => {
        expect(ADMIN_REQUEST_SCOPES).toEqual([...DRIVE_SCOPE_LIST, ...CLASSROOM_SCOPE_LIST]);
        expect(ADMIN_REQUEST_SCOPES).toEqual([
            'https://www.googleapis.com/auth/drive.file',
            'https://www.googleapis.com/auth/classroom.courses.readonly',
            'https://www.googleapis.com/auth/classroom.rosters.readonly',
            'https://www.googleapis.com/auth/classroom.coursework.students',
            'https://www.googleapis.com/auth/classroom.topics',
        ]);
    });

    test.each([
        ['en', en, 'App access control'],
        ['ja', ja, 'アプリのアクセス制御'],
        ['ja-Hira', jaHira, 'アプリのアクセス制御'],
    ])('%s: has the app, the URL, the client ID, the scopes and the steps', (locale, messages, step) => {
        const onError = jest.fn();
        const intl = createIntl({ locale: locale === 'ja-Hira' ? 'ja' : locale, messages, onError });
        const text = buildAdminRequestText(intl, CLIENT_ID);

        expect(text).toContain('Smalruby');
        expect(text).toContain('https://smalruby.app');
        expect(text).toContain(CLIENT_ID);
        ADMIN_REQUEST_SCOPES.forEach((scope) => expect(text).toContain(`- ${scope}`));
        expect(text).toContain(step);
        // Every message is in the locale file.
        expect(onError).not.toHaveBeenCalled();
    });
});
