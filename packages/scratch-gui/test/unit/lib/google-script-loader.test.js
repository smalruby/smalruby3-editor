/* eslint-env jest */
import { loadGoogleAPI } from '../../../src/lib/google-script-loader.js';

const ID = 'google-api-script';

describe('google-script-loader', () => {
    afterEach(() => document.head.replaceChildren());

    test('a script that failed to load is loaded again on the next try', async () => {
        const first = loadGoogleAPI();
        document.getElementById(ID).onerror();
        await expect(first).rejects.toMatchObject({ isScriptLoadError: true });
        expect(document.getElementById(ID)).toBeNull();

        const second = loadGoogleAPI();
        document.getElementById(ID).onload();
        await expect(second).resolves.toBeUndefined();
    });
});
