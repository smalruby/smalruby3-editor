/* eslint-env jest */
/**
 * ログアウトの前に頼んだ Microsoft のログインの更新が、あとから先生の情報をタブに書き戻さない（#5461）。
 */
const mockSilent = jest.fn();
const mockPopup = jest.fn();
const mockClearCache = jest.fn();
jest.mock('@azure/msal-browser', () => ({
    PublicClientApplication: jest.fn(() => ({
        initialize: async () => {},
        getAllAccounts: () => [{ username: 'b@example.com' }],
        acquireTokenSilent: (...args) => mockSilent(...args),
        loginPopup: (...args) => mockPopup(...args),
        clearCache: (...args) => mockClearCache(...args),
    })),
}));

describe('refreshMicrosoftIdToken', () => {
    let auth;
    beforeEach(() => {
        jest.resetModules();
        window.sessionStorage.clear();
        process.env.MICROSOFT_CLIENT_ID = 'client';
        auth = require('../../../src/lib/microsoft-auth.js');
    });
    afterEach(() => {
        delete process.env.MICROSOFT_CLIENT_ID;
    });

    const answerAfter = (between) =>
        mockSilent.mockImplementationOnce(async () => {
            between();
            // MSAL keeps the account (name and mail address) before it answers.
            window.sessionStorage.setItem('msal.3|account', 'b@example.com');
            return { idToken: 'fresh' };
        });

    test('gives the renewed token', async () => {
        answerAfter(() => {});
        await expect(auth.refreshMicrosoftIdToken()).resolves.toBe('fresh');
        expect(window.sessionStorage.getItem('msal.3|account')).not.toBeNull();
    });

    test('leaves nothing when the teacher logged out meanwhile', async () => {
        answerAfter(() => auth.clearMicrosoftAuth());
        await expect(auth.refreshMicrosoftIdToken()).rejects.toThrow();
        expect(window.sessionStorage.length).toBe(0);
    });

    test('takes back only the account of the teacher who left when the next one is logging in', async () => {
        const account = { username: 'b@example.com' };
        mockClearCache.mockResolvedValue();
        answerAfter(() => {
            auth.clearMicrosoftAuth();
            window.sessionStorage.setItem('msal.interaction.status', 'next');
            mockSilent.mockRejectedValue(new Error('x'));
            mockPopup.mockReturnValue(new Promise(() => {}));
            auth.requestMicrosoftIdToken();
        });
        await expect(auth.refreshMicrosoftIdToken()).rejects.toThrow('Logged out');
        expect(mockClearCache).toHaveBeenCalledWith({ account });
        expect(window.sessionStorage.getItem('msal.interaction.status')).toBe('next');
    });
});
