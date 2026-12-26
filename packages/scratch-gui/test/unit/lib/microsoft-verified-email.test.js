/* eslint-env jest */
import { lacksVerifiedMicrosoftEmail } from '../../../src/lib/microsoft-verified-email';

const token = (claims) =>
    ['{}', JSON.stringify(claims)]
        .map((part) => Buffer.from(part).toString('base64url'))
        .concat('sig')
        .join('.');

describe('lacksVerifiedMicrosoftEmail', () => {
    test.each([[true], ['true'], ['1'], [1]])('is false for a Microsoft login whose xms_edov is %p', (edov) => {
        const idToken = token({ name: '山田', email: 't@example.com', xms_edov: edov });
        expect(lacksVerifiedMicrosoftEmail('microsoft', idToken)).toBe(false);
    });

    test.each([
        ['no email', { preferred_username: 't@example.com', xms_edov: true }],
        ['no xms_edov', { email: 't@example.com' }],
        ['a false xms_edov', { email: 't@example.com', xms_edov: false }],
        ['a "0" xms_edov', { email: 't@example.com', xms_edov: '0' }],
        ['an email without @', { email: 'teacher', xms_edov: true }],
    ])('is true for a Microsoft login with %s', (_name, claims) => {
        expect(lacksVerifiedMicrosoftEmail('microsoft', token(claims))).toBe(true);
    });

    test('is false for other logins, no token and an unreadable token', () => {
        expect(lacksVerifiedMicrosoftEmail('google', token({}))).toBe(false);
        expect(lacksVerifiedMicrosoftEmail(null, null)).toBe(false);
        expect(lacksVerifiedMicrosoftEmail('microsoft', null)).toBe(false);
        expect(lacksVerifiedMicrosoftEmail('microsoft', 'expired.token.stub')).toBe(false);
    });
});
