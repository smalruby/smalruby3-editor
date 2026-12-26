import VM from '@smalruby/scratch-vm';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MenuBar from '../../../src/components/menu-bar/menu-bar';
import { PLATFORM } from '../../../src/lib/platform';
import { DEFAULT_MODE } from '../../../src/lib/settings/color-mode';
import { JAPANESE_TAB_INDEX } from '../../../src/reducers/editor-tab';
import { showKoshienGame } from '../../../src/reducers/koshien-mock-panel';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import { menuInitialState } from '../../../src/reducers/menus';
import { LoadingState } from '../../../src/reducers/project-state';
import { tutorialOnboardingInitialState } from '../../../src/reducers/tutorial-onboarding';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/classroom-api', () => ({
    __esModule: true,
    default: {},
    isClassroomConfigured: () => false,
}));

// The menu of the Smalruby Koshien (#3640): "Show the practice game" is only where the right column can show
// the game. The Japanese tab can show it too (its column is the console first, #4208).
const buildStore = ({ activeTabIndex = 0 } = {}) => {
    const vm = new VM();
    vm.extensionManager.isExtensionLoaded = (id) => id === 'koshien';
    return configureStore()({
        locales: { isRtl: false, locale: 'en-US' },
        scratchGui: {
            menus: { ...menuInitialState, koshienMenu: true },
            projectState: { loadingState: LoadingState.NOT_LOADED },
            settings: { colorMode: DEFAULT_MODE },
            timeTravel: { year: 'NOW' },
            vm,
            platform: { platform: PLATFORM.WEB },
            targets: { editingTarget: 'target-id' },
            rubyCode: { target: null, code: '', modified: false, errors: [], markers: [], fontSize: 16 },
            koshienFile: { extensionLoadCounter: 0, aiSaveStatus: {} },
            koshienMockPanel: { loaded: true, stageShown: true },
            editorTab: { activeTabIndex },
            mode: { isFullScreen: false, isPlayerOnly: false },
            googleDriveFile: { isGoogleDriveFile: false },
            meshV2: { domain: null },
            cards: { visible: false, activeDeckId: null, step: 0 },
            tutorialOnboarding: tutorialOnboardingInitialState,
            lessonMode: lessonModeInitialState,
            classroom: { className: null, seatNumber: null, teacherLoggedIn: false },
            projectChanged: false,
            projectTitle: 'Untitled',
        },
        session: {
            session: { user: { username: 'test-user', membership_avatar_badge: null, thumbnailUrl: '' } },
            permissions: { educator: false, student: false },
        },
    });
};

const renderMenuBar = (storeOptions) => {
    const store = buildStore(storeOptions);
    const rendered = renderWithIntl(
        <Provider store={store}>
            <MenuBar onClickAbout={[]} />
        </Provider>,
    );
    return { store, ...rendered };
};

describe('MenuBar koshien menu', () => {
    test('"Show the practice game" shows the game in the right column', () => {
        const { container, store } = renderMenuBar();
        const item = container.querySelector('[data-testid="menu-bar-koshien-practice-game"]');
        expect(item).toBeTruthy();
        item.click();
        expect(store.getActions()).toContainEqual(showKoshienGame());
    });

    test('has "Show the practice game" in the Japanese tab too (#4208)', () => {
        const { container, store } = renderMenuBar({ activeTabIndex: JAPANESE_TAB_INDEX });
        const item = container.querySelector('[data-testid="menu-bar-koshien-practice-game"]');
        expect(item).toBeTruthy();
        item.click();
        expect(store.getActions()).toContainEqual(showKoshienGame());
    });
});
