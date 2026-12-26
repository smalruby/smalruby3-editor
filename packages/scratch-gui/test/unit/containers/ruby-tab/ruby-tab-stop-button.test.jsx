// The button of the toolbar follows the scripts that glow (Issue #4803, #4902).
import { act, render } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ConnectedRubyTab from '../../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../../src/legacy-config';
import { lessonModeInitialState } from '../../../../src/reducers/lesson-mode';

// Whether the button says 「実行を停止」.
let stops = null;
jest.mock('../../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => {
    const Mock = (props) => {
        stops = props.isRunning;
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

const THREAD_STATUS_RUNNING = 0;
const THREAD_STATUS_DONE = 4;

let vm = null;

const makeVM = () => {
    const made = new EventEmitter();
    made.runtime = Object.assign(new EventEmitter(), { targets: [], threads: [] });
    made.editingTarget = { id: 'target-1', blocks: { getTopLevelScript: (id) => id, getBlock: () => null } };
    return made;
};

const startThread = (id) => {
    const thread = {
        topBlock: id,
        blockGlowInFrame: id,
        target: vm.editingTarget,
        status: THREAD_STATUS_RUNNING,
        requestScriptGlowInFrame: true,
    };
    vm.runtime.threads.push(thread);
    return thread;
};
const glowOn = (id) => vm.emit('SCRIPT_GLOW_ON', { id });
const end = (thread) => {
    thread.status = THREAD_STATUS_DONE;
    vm.runtime.threads = vm.runtime.threads.filter((it) => it !== thread);
    vm.emit('SCRIPT_GLOW_OFF', { id: thread.topBlock });
};
const nextStep = () => act(() => void vm.runtime.emit('BEFORE_STEP'));

beforeEach(async () => {
    stops = null;
    vm = makeVM();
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
            vm,
            projectTitle: 'Test Project',
            menus: {},
            alerts: { alertsList: [] },
            tutorialOnboarding: { rubyTabUsed: true },
            koshienFile: { aiSaveStatus: null },
            dnclMode: { dnclMode: false, exitDnclModeExternallyRequested: false },
            lessonMode: lessonModeInitialState,
        },
        locales: { locale: 'en' },
    });
    render(
        <Provider store={store}>
            <IntlProvider locale="en" onError={() => {}}>
                <ConnectedRubyTab targetCodeToBlocks={jest.fn()} vm={vm} />
            </IntlProvider>
        </Provider>,
    );
    // The parser of Ruby is loaded.
    await act(async () => {});
});

describe('The button of the toolbar when the script that glowed last is over', () => {
    test('stops on while another script of the sprite runs, and runs when all are over', () => {
        const loop = startThread('loop');
        const flag = startThread('flag');
        act(() => {
            glowOn('loop');
            glowOn('flag');
        });
        act(() => end(flag));
        nextStep();
        expect(stops).toBe(true);

        act(() => end(loop));
        nextStep();
        expect(stops).toBe(false);
    });

    // React renders some time after the event: a script of one frame can be over before that.
    test('stops on when the script is over before the tab is rendered', () => {
        startThread('loop');
        act(() => glowOn('loop'));
        const flag = startThread('flag');
        act(() => {
            glowOn('flag');
            end(flag);
        });
        nextStep();
        expect(stops).toBe(true);
    });
});
