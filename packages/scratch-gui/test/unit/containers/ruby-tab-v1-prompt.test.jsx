// Ruby タブで v1 の書き方を見つけたときの確認（共通の確認のモーダル・#3118）。
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ConnectedRubyTab from '../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../src/legacy-config';
import { askConfirm } from '../../../src/lib/confirm-dialog';
import alertsReducer from '../../../src/reducers/alerts';
import editorTabReducer, {
    activateTab,
    BLOCKS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    RUBY_TAB_INDEX,
} from '../../../src/reducers/editor-tab';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import { updateRubyCodeTarget } from '../../../src/reducers/ruby-code';
import settingsReducer from '../../../src/reducers/settings';

jest.mock('../../../src/lib/confirm-dialog', () => ({ askConfirm: jest.fn() }));
jest.mock('@monaco-editor/react', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (C) => C);
jest.mock('../../../src/containers/genai-concierge.jsx', () => () => null);
jest.mock('../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/containers/ruby-downloader.jsx', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/containers/ruby-tab/debug-globals', () => jest.fn());
jest.mock('../../../src/lib/prism-parser', () => ({
    getPrism: jest.fn(),
    loadPrism: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../src/lib/monaco-i18n-helper', () => ({ loadMonacoLocale: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../src/lib/ruby-generator', () => ({
    __esModule: true,
    default: { targetToCode: jest.fn(() => ''), targetsToCode: jest.fn(() => '') },
}));

const V1_CODE = 'self.when(:flag_clicked) do\n  move(10)\nend';
const PATCH = 'test/PATCH';
const UPDATE_TARGET = updateRubyCodeTarget({ id: 'x' }, '2', '').type;

const makeStore = () => {
    const target = { id: 'target-1', isStage: false };
    const vm = {
        runtime: {
            targets: [],
            getTargetById: () => target,
            getTargetForStage: () => null,
            on: jest.fn(),
            off: jest.fn(),
            prependListener: jest.fn(),
            removeListener: jest.fn(),
        },
        editingTarget: target,
        on: jest.fn(),
        off: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
    };
    const shownTargets = [];
    const initial = {
        scratchGui: {
            config: legacyConfig,
            projectChanged: false,
            editorTab: { activeTabIndex: RUBY_TAB_INDEX },
            targets: { editingTarget: 'target-1' },
            rubyCode: { target, code: V1_CODE, modified: true, errors: [], markers: [], fontSize: 16 },
            settings: { rubyVersion: '2', v1PromptDismissed: false },
            vm,
            projectTitle: 'Test Project',
            menus: {},
            alerts: { visible: true, alertsList: [] },
            tutorialOnboarding: { rubyTabUsed: true },
            koshienFile: { aiSaveStatus: null },
            dnclMode: { dnclMode: false, exitDnclModeExternallyRequested: false },
            lessonMode: lessonModeInitialState,
        },
        locales: { locale: 'en' },
    };
    const store = createStore((state = initial, action) => {
        if (action.type === UPDATE_TARGET) shownTargets.push(action.target.id);
        return {
            ...state,
            scratchGui: {
                ...state.scratchGui,
                alerts: alertsReducer(state.scratchGui.alerts, action),
                editorTab: editorTabReducer(state.scratchGui.editorTab, action),
                settings: settingsReducer(state.scratchGui.settings, action),
                ...(action.type === PATCH ? action.patch(state.scratchGui) : {}),
            },
        };
    });
    return { shownTargets, store, vm };
};

const flush = () =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });

const setup = async () => {
    const { shownTargets, store, vm } = makeStore();
    let answer;
    askConfirm.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    // 変換が済むと、ルビーは「変更なし」になる（本物の apply は rubyCode を更新する）
    const setConverted = () =>
        store.dispatch({ type: PATCH, patch: (gui) => ({ rubyCode: { ...gui.rubyCode, modified: false } }) });
    const targetCodeToBlocks = jest.fn(() =>
        Promise.resolve({
            result: true,
            errors: [],
            apply: () => {
                setConverted();
                return Promise.resolve();
            },
        }),
    );
    const View = () => {
        const [, update] = React.useState(0);
        React.useEffect(() => store.subscribe(() => update((n) => n + 1)), []);
        return (
            <ConnectedRubyTab
                isVisible={store.getState().scratchGui.editorTab.activeTabIndex === RUBY_TAB_INDEX}
                targetCodeToBlocks={targetCodeToBlocks}
            />
        );
    };
    render(
        <Provider store={store}>
            <IntlProvider locale="en" onError={() => {}}>
                <View />
            </IntlProvider>
        </Provider>,
    );
    await flush();
    return {
        activeTab: () => store.getState().scratchGui.editorTab.activeTabIndex,
        answer: async (value) => {
            await act(async () => answer(value));
            await flush();
            await flush();
        },
        openTab: async (index) => {
            act(() => {
                store.dispatch(activateTab(index));
            });
            await flush();
        },
        shownTargets: () => shownTargets,
        settings: () => store.getState().scratchGui.settings,
        setConverted,
        store,
        targetCodeToBlocks,
        vm,
    };
};

describe('the question about the v1 code in the Ruby tab (#3118)', () => {
    beforeEach(() => {
        askConfirm.mockReset();
        window.confirm = jest.fn(() => true);
    });

    test('asks once with the dialog on the screen and waits on the Ruby tab', async () => {
        const tab = await setup();
        await tab.openTab(BLOCKS_TAB_INDEX);
        expect(askConfirm).toHaveBeenCalledTimes(1);
        expect(askConfirm.mock.calls[0][0].confirm.id).toBe('gui.rubyTab.v1Confirm.confirm');
        expect(window.confirm).not.toHaveBeenCalled();
        // 答えるまでは変換しない・タブも移らない
        expect(tab.targetCodeToBlocks).not.toHaveBeenCalled();
        expect(tab.activeTab()).toBe(RUBY_TAB_INDEX);
        // ほかの更新で描き直しても、二度は聞かない
        act(() => {
            tab.store.dispatch({ type: PATCH, patch: () => ({ projectTitle: 'Other' }) });
        });
        expect(askConfirm).toHaveBeenCalledTimes(1);
    });

    test('"Keep it" converts as v2 and goes to the tab the user chose', async () => {
        const tab = await setup();
        await tab.openTab(COSTUMES_TAB_INDEX);
        await tab.answer(false);
        expect(tab.settings()).toMatchObject({ rubyVersion: '2', v1PromptDismissed: true });
        expect(tab.targetCodeToBlocks).toHaveBeenCalledTimes(1);
        expect(tab.activeTab()).toBe(COSTUMES_TAB_INDEX);
    });

    test('"Switch to v1" changes the version and stays on the Ruby tab', async () => {
        const tab = await setup();
        await tab.openTab(BLOCKS_TAB_INDEX);
        await tab.answer(true);
        expect(tab.settings()).toMatchObject({ rubyVersion: '1', v1PromptDismissed: false });
        expect(tab.activeTab()).toBe(RUBY_TAB_INDEX);
        // 切りかえたあとも、もう聞かない
        expect(askConfirm).toHaveBeenCalledTimes(1);
    });

    test('goes to the chosen tab when the code was made into blocks elsewhere while asking', async () => {
        const tab = await setup();
        await tab.openTab(BLOCKS_TAB_INDEX);
        act(() => {
            tab.setConverted();
        });
        await tab.answer(false);
        expect(tab.targetCodeToBlocks).not.toHaveBeenCalled();
        expect(tab.activeTab()).toBe(BLOCKS_TAB_INDEX);
    });

    test('shows the code of the sprite the user chose after "Keep it"', async () => {
        const tab = await setup();
        const other = { id: 'target-2', isStage: false };
        act(() => {
            tab.vm.editingTarget = other;
            tab.store.dispatch({ type: PATCH, patch: () => ({ targets: { editingTarget: 'target-2' } }) });
        });
        await flush();
        expect(askConfirm).toHaveBeenCalledTimes(1);
        await tab.answer(false);
        expect(tab.targetCodeToBlocks).toHaveBeenCalledTimes(1);
        expect(tab.shownTargets()).toContain('target-2');
    });
});
