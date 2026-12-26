// The table to predict of the Japanese tab is of the project open now (Issue #4989).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ConnectedRubyTab from '../../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../../src/legacy-config';
import { lessonModeInitialState } from '../../../../src/reducers/lesson-mode';

jest.mock('../../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => {
    const Mock = () => null;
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

let vm = null;

const makeVM = () => {
    const made = new EventEmitter();
    made.runtime = Object.assign(new EventEmitter(), {
        targets: [],
        threads: [],
        getTargetForStage: () => null,
        getTargetById: () => null,
    });
    made.editingTarget = { id: 'target-1', blocks: { getTopLevelScript: (id) => id, getBlock: () => null } };
    return made;
};

const choiceOf = (value) => screen.getByTestId(`dncl-trace-fill-${value}`);
const phase = () => screen.getByTestId('dncl-trace-prediction').getAttribute('data-phase');
const openProject = () => act(() => void vm.runtime.emit('PROJECT_LOADED'));

beforeEach(async () => {
    window.localStorage.setItem('smalruby:dnclTraceShown', 'true');
    window.localStorage.setItem('smalruby:dnclMode', 'true');
    vm = makeVM();
    const store = configureStore()({
        scratchGui: {
            config: legacyConfig,
            projectChanged: false,
            editorTab: { activeTabIndex: 4 },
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
            vm,
            projectTitle: 'Test Project',
            menus: {},
            alerts: { alertsList: [] },
            tutorialOnboarding: { rubyTabUsed: true },
            koshienFile: { aiSaveStatus: null },
            dnclMode: { dnclMode: true, exitDnclModeExternallyRequested: false },
            lessonMode: lessonModeInitialState,
        },
        locales: { locale: 'ja' },
    });
    render(
        <Provider store={store}>
            <IntlProvider locale="ja" onError={() => {}}>
                <ConnectedRubyTab targetCodeToBlocks={jest.fn()} vm={vm} />
            </IntlProvider>
        </Provider>,
    );
    // The parser of Ruby is loaded.
    await act(async () => {});
});

afterEach(() => window.localStorage.clear());

describe('The table to predict when a project is opened', () => {
    test('goes back to the start of the first step', () => {
        fireEvent.click(choiceOf('output'));
        fireEvent.click(screen.getByTestId('dncl-trace-make'));
        fireEvent.click(screen.getByTestId('dncl-trace-to-run'));
        expect(phase()).toBe('run');

        openProject();

        expect(phase()).toBe('predict');
        expect(screen.getByTestId('dncl-trace-make')).toBeTruthy();
        expect(screen.queryByTestId('dncl-trace-to-run')).toBeNull();
        expect(choiceOf('all').checked).toBe(true);
    });

    test('what to predict goes back to the first choice before the table is made', () => {
        fireEvent.click(choiceOf('output'));
        expect(choiceOf('output').checked).toBe(true);

        openProject();

        expect(choiceOf('all').checked).toBe(true);
    });
});
