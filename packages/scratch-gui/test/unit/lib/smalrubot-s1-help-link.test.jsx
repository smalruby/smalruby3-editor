/* eslint-env jest */
import extensionLibraryContent from '../../../src/lib/libraries/extensions/index.jsx';
import {
    SMALRUBOT_S1_EXTENSION_ID,
    SMALRUBOT_S1_LEGACY_CARD_ID,
    withLegacyCards,
} from '../../../src/lib/libraries/extensions/smalrubot-s1/legacy-card.jsx';

// The help page moved from the archived smalruby3-gui wiki to docs/ (#3723), and is published on smalruby.app (#3729).
const GUIDE_URL = 'https://smalruby.app/guide/artec-robo/';

describe('ArtecRobo help link', () => {
    test('should open the published guide', () => {
        const card = extensionLibraryContent.find((item) => item.extensionId === SMALRUBOT_S1_EXTENSION_ID);
        expect(card.helpLink).toBe(GUIDE_URL);
    });

    test('should open the same guide from the old card', () => {
        const content = withLegacyCards(extensionLibraryContent, new Date(2026, 10, 19, 12, 0, 0));
        const legacy = content.find((item) => item.extensionId === SMALRUBOT_S1_LEGACY_CARD_ID);
        expect(legacy.helpLink).toBe(GUIDE_URL);
    });
});
