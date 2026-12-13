/* eslint-env jest */
import extensionLibraryContent from '../../../src/lib/libraries/extensions/index.jsx';
import {
    SMALRUBOT_S1_EXTENSION_ID,
    SMALRUBOT_S1_LEGACY_CARD_ID,
    withLegacyCards,
} from '../../../src/lib/libraries/extensions/smalrubot-s1/legacy-card.jsx';

// The help page moved from the archived smalruby3-gui wiki to docs/ in smalruby3-editor (#3723).
const GUIDE_URL = 'https://github.com/smalruby/smalruby3-editor/blob/develop/docs/extension-smalrubot-s1/guide.ja.md';

describe('ArtecRobo help link', () => {
    test('should open the guide in docs/', () => {
        const card = extensionLibraryContent.find((item) => item.extensionId === SMALRUBOT_S1_EXTENSION_ID);
        expect(card.helpLink).toBe(GUIDE_URL);
    });

    test('should not point the old card to the wiki', () => {
        const content = withLegacyCards(extensionLibraryContent, new Date(2026, 10, 19, 12, 0, 0));
        const legacy = content.find((item) => item.extensionId === SMALRUBOT_S1_LEGACY_CARD_ID);
        expect(legacy.helpLink || GUIDE_URL).toBe(GUIDE_URL);
    });
});
