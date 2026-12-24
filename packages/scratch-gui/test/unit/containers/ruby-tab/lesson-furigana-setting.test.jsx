// レッスンの setup がふりがなの設定を変えたら、もう出ているルビータブもそれに従う（#3288）。
// ルビータブはずっと出たままで、localStorage を読むのは作られたときだけなので、apply-setup のイベントを聞く。
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ConnectedRubyTab from '../../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../../src/legacy-config';
import { applySetup } from '../../../../src/lib/lessons/apply-setup';
import { lessonModeInitialState } from '../../../../src/reducers/lesson-mode';

// ツールバーに渡る furiganaEnabled（ふりがなのボタンの状態）を見る
let toolbarFurigana = null;
jest.mock('../../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => {
    const Mock = (props) => {
        toolbarFurigana = props.furiganaEnabled;
        return null;
    };
    return { __esModule: true, default: Mock };
});
jest.mock('@monaco-editor/react', () => {
    const MockEditor = () => {
        return <div data-testid="mock-editor" />;
    };
    MockEditor.displayName = 'MockEditor';
    return { __esModule: true, default: MockEditor };
});
jest.mock('../../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (C) => C);
jest.mock('../../../../src/containers/genai-concierge.jsx', () => () => null);
jest.mock('../../../../src/components/auto-correct-modal/auto-correct-modal.jsx', () => {
    const Mock = () => null;
    return { __esModule: true, default: Mock };
});
jest.mock('../../../../src/components/ruby-script-preview/ruby-script-preview.jsx', () => {
    const Mock = () => null;
    return { __esModule: true, default: Mock };
});
jest.mock('../../../../src/containers/ruby-tab/furigana-renderer', () => {
    const MockFuriganaRenderer = jest.fn().mockImplementation(() => ({
        renderFurigana: jest.fn(),
        clearFurigana: jest.fn(),
    }));
    return { __esModule: true, default: MockFuriganaRenderer };
});
jest.mock('../../../../src/containers/ruby-tab/editor-setup', () => ({
    registerCustomPasteAction: jest.fn(),
    setupPasteDuplicateHider: jest.fn(() => ({
        pasteMutationObserver: null,
        bodyMutationObserver: null,
    })),
    registerLanguageAndProviders: jest.fn(() => ({ dispose: jest.fn() })),
}));
jest.mock('../../../../src/containers/ruby-tab/quick-fix-provider', () => ({
    __esModule: true,
    default: class {
        dispose() {}
    },
}));
jest.mock('../../../../src/containers/ruby-tab/debug-globals', () => jest.fn());
jest.mock('../../../../src/containers/ruby-tab/execution-highlighter', () => ({
    clearDecoration: jest.fn(),
    highlightLine: jest.fn(),
    highlightLineRange: jest.fn(),
    findExecutableLine: jest.fn(),
}));
jest.mock('../../../../src/containers/ruby-tab/visual-report-bubble', () => ({
    showBubble: jest.fn(),
    dismissBubble: jest.fn(),
    removeBubble: jest.fn(),
}));
jest.mock('../../../../src/lib/prism-parser', () => ({
    getPrism: jest.fn(),
    loadPrism: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../../src/lib/monaco-i18n-helper', () => ({
    loadMonacoLocale: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../../src/lib/collect-metadata.js', () => jest.fn(() => ({})));
jest.mock('../../../../src/lib/insert-class', () => ({
    wrapCurrentCodeWithClass: jest.fn(),
}));
jest.mock('../../../../src/lib/auto-correct', () => ({
    autoCorrect: jest.fn((v) => v),
    defaultSettings: {},
}));
jest.mock('../../../../src/lib/ruby-script-preview', () => ({
    generatePreviewCode: jest.fn(() => ''),
}));
jest.mock('../../../../src/containers/ruby-downloader.jsx', () => {
    const Mock = () => null;
    return { __esModule: true, default: Mock };
});
jest.mock('../../../../src/lib/ruby-generator', () => ({
    targetToCode: jest.fn(() => ''),
    targetsToCode: jest.fn(() => ''),
}));
jest.mock('../../../../src/containers/ruby-tab/ruby-tab.css', () => ({}));

const FURIGANA_KEY = 'smalruby:furiganaEnabled';

const makeVM = () => ({
    runtime: { targets: [], on: jest.fn(), prependListener: jest.fn(), removeListener: jest.fn() },
    on: jest.fn(),
    off: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
});

const renderRubyTab = (locale) => {
    const store = configureStore()({
        scratchGui: {
            config: legacyConfig,
            projectChanged: false,
            editorTab: { activeTabIndex: 0 },
            targets: { editingTarget: 'target-1' },
            rubyCode: {
                target: { id: 'target-1', isStage: false },
                code: 'move(10)',
                modified: false,
                errors: [],
                markers: [],
                fontSize: 16,
            },
            settings: { rubyVersion: '2' },
            vm: makeVM(),
            projectTitle: 'Test Project',
            menus: {},
            alerts: { alertsList: [] },
            tutorialOnboarding: { rubyTabUsed: true },
            koshienFile: { aiSaveStatus: null },
            dnclMode: { dnclMode: false, exitDnclModeExternallyRequested: false },
            lessonMode: lessonModeInitialState,
        },
        locales: { locale },
    });
    return render(
        <Provider store={store}>
            {/* ja の訳はテストでは読み込まないので、訳が無いことの知らせは出さない */}
            <IntlProvider locale={locale} onError={() => {}}>
                <ConnectedRubyTab targetCodeToBlocks={jest.fn()} vm={makeVM()} />
            </IntlProvider>
        </Provider>,
    );
};

describe('Ruby tab follows the furigana setting of a lesson setup (#3288)', () => {
    beforeEach(() => {
        toolbarFurigana = null;
        window.localStorage.clear();
    });

    test('a Ruby tab made with furigana off turns it on when the setup says furigana', async () => {
        // 前にルビーのツールバーでふりがなを切った人
        window.localStorage.setItem(FURIGANA_KEY, 'false');
        renderRubyTab('ja');
        expect(toolbarFurigana).toBe(false);

        // 0-7「タブをめぐろう」の setup（タブはコードのまま）
        await act(() => applySetup({ rubyMode: 'furigana' }, jest.fn(), makeVM()));
        expect(toolbarFurigana).toBe(true);

        await act(() => applySetup({ rubyMode: 'ruby' }, jest.fn(), makeVM()));
        expect(toolbarFurigana).toBe(false);
    });

    test('outside Japanese the Ruby tab stays without furigana', async () => {
        renderRubyTab('en');
        expect(toolbarFurigana).toBe(false);
        await act(() => applySetup({ rubyMode: 'furigana' }, jest.fn(), makeVM()));
        expect(toolbarFurigana).toBe(false);
    });
});
