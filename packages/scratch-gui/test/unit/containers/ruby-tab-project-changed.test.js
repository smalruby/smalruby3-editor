import { act, render } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import ConnectedRubyTab from '../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../src/legacy-config';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';

// Capture the onChange callback passed to Monaco Editor
let capturedOnChange = null;
jest.mock('@monaco-editor/react', () => {
    const MockEditor = (props) => {
        capturedOnChange = props.onChange;
        return <div data-testid="mock-editor" />;
    };
    MockEditor.displayName = 'MockEditor';
    return { __esModule: true, default: MockEditor };
});
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (C) => C);
jest.mock('../../../src/containers/genai-concierge.jsx', () => () => null);
// The props of the toolbar, such as whether its button stops the run (`isRunning`)
let mockToolbarProps = null;
jest.mock('../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => {
    const Mock = (props) => {
        mockToolbarProps = props;
        return null;
    };
    return { __esModule: true, default: Mock };
});
jest.mock('../../../src/components/auto-correct-modal/auto-correct-modal.jsx', () => {
    const Mock = () => null;
    return { __esModule: true, default: Mock };
});
jest.mock('../../../src/components/ruby-script-preview/ruby-script-preview.jsx', () => {
    const Mock = () => null;
    return { __esModule: true, default: Mock };
});
jest.mock('../../../src/containers/ruby-tab/furigana-renderer', () => {
    const MockFuriganaRenderer = jest.fn().mockImplementation(() => ({
        renderFurigana: jest.fn(),
        clearFurigana: jest.fn(),
    }));
    return { __esModule: true, default: MockFuriganaRenderer };
});
jest.mock('../../../src/containers/ruby-tab/editor-setup', () => ({
    registerCustomPasteAction: jest.fn(),
    setupPasteDuplicateHider: jest.fn(() => ({
        pasteMutationObserver: null,
        bodyMutationObserver: null,
    })),
    registerLanguageAndProviders: jest.fn(() => ({ dispose: jest.fn() })),
}));
jest.mock('../../../src/containers/ruby-tab/quick-fix-provider', () => ({
    __esModule: true,
    default: class {
        dispose() {}
    },
}));
jest.mock('../../../src/containers/ruby-tab/debug-globals', () => jest.fn());
jest.mock('../../../src/containers/ruby-tab/execution-highlighter', () => ({
    clearDecoration: jest.fn(),
    highlightLine: jest.fn(),
    highlightLineRange: jest.fn(),
    findExecutableLine: jest.fn(),
}));
jest.mock('../../../src/containers/ruby-tab/visual-report-bubble', () => ({
    showBubble: jest.fn(),
    dismissBubble: jest.fn(),
    removeBubble: jest.fn(),
}));
jest.mock('../../../src/lib/prism-parser', () => ({
    getPrism: jest.fn(),
    loadPrism: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../src/lib/monaco-i18n-helper', () => ({
    loadMonacoLocale: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../src/lib/collect-metadata.js', () => jest.fn(() => ({})));
jest.mock('../../../src/lib/insert-class', () => ({
    wrapCurrentCodeWithClass: jest.fn(),
}));
jest.mock('../../../src/lib/auto-correct', () => ({
    autoCorrect: jest.fn((v) => v),
    defaultSettings: {},
}));
jest.mock('../../../src/lib/ruby-script-preview', () => ({
    generatePreviewCode: jest.fn(() => ''),
}));
jest.mock('../../../src/containers/ruby-downloader.jsx', () => {
    const Mock = () => null;
    return { __esModule: true, default: Mock };
});
jest.mock('../../../src/lib/ruby-generator', () => ({
    targetToCode: jest.fn(() => ''),
    targetsToCode: jest.fn(() => ''),
}));
jest.mock('../../../src/containers/ruby-tab/ruby-tab.css', () => ({}));

describe('Ruby tab projectChanged on edit', () => {
    const mockStore = configureStore();

    const createStore = () =>
        mockStore({
            scratchGui: {
                config: legacyConfig,
                projectChanged: false,
                editorTab: { activeTabIndex: 3 },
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
                vm: {
                    runtime: { targets: [], on: jest.fn(), prependListener: jest.fn(), removeListener: jest.fn() },
                    on: jest.fn(),
                    off: jest.fn(),
                    addListener: jest.fn(),
                    removeListener: jest.fn(),
                },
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

    beforeEach(() => {
        capturedOnChange = null;
    });

    test('editing Ruby code should dispatch setProjectChanged', () => {
        const store = createStore();
        render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ConnectedRubyTab
                        targetCodeToBlocks={jest.fn()}
                        vm={{
                            runtime: {
                                targets: [],
                                on: jest.fn(),
                                prependListener: jest.fn(),
                                removeListener: jest.fn(),
                            },
                            on: jest.fn(),
                            off: jest.fn(),
                            addListener: jest.fn(),
                            removeListener: jest.fn(),
                        }}
                    />
                </IntlProvider>
            </Provider>,
        );

        // Monaco editor's onChange should have been captured
        expect(capturedOnChange).toBeTruthy();

        // Clear any actions dispatched during mount
        store.clearActions();

        // Simulate user editing code in Monaco editor
        capturedOnChange('move(20)');

        const actions = store.getActions();

        // updateRubyCode should be dispatched
        expect(actions).toContainEqual(
            expect.objectContaining({
                type: 'smalruby3-gui/ruby-code/UPDATE_RUBYCODE',
                code: 'move(20)',
            }),
        );

        // setProjectChanged should ALSO be dispatched
        expect(actions).toContainEqual(
            expect.objectContaining({
                type: 'scratch-gui/project-changed/SET_PROJECT_CHANGED',
                changed: true,
            }),
        );
    });
});

// The mocks above are shared: the Ruby tab mounted with a VM whose keys and clicks go through the gate.
describe('Ruby tab converts the edited Ruby before a key or a click (Issue #3043)', () => {
    const mockStore = configureStore();
    const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

    const renderWith = ({ modified }) => {
        const posted = [];
        const vm = {
            runtime: { targets: [], on: jest.fn(), prependListener: jest.fn(), removeListener: jest.fn() },
            on: jest.fn(),
            off: jest.fn(),
            addListener: jest.fn(),
            removeListener: jest.fn(),
            postIOData: (device, data) => posted.push([device, data]),
        };
        const apply = jest.fn(() => Promise.resolve());
        const targetCodeToBlocks = jest.fn(() => Promise.resolve({ result: true, errors: [], apply }));
        const store = mockStore({
            scratchGui: {
                config: legacyConfig,
                projectChanged: false,
                editorTab: { activeTabIndex: 3 },
                targets: { editingTarget: 'target-1' },
                rubyCode: {
                    target: { id: 'target-1', isStage: false },
                    code: 'when_key_pressed("space") do\n  move(20)\nend',
                    modified,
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
        const view = render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <ConnectedRubyTab targetCodeToBlocks={targetCodeToBlocks} vm={vm} />
                </IntlProvider>
            </Provider>,
        );
        const press = (device, data) => vm.postIOData(device, data);
        return { vm, posted, apply, targetCodeToBlocks, view, press };
    };

    test('a key press applies the edited Ruby before it reaches the VM', async () => {
        const { posted, apply, targetCodeToBlocks, press } = renderWith({ modified: true });

        press('keyboard', { key: ' ', isDown: true });
        expect(posted).toEqual([]);

        await flushPromises();
        expect(targetCodeToBlocks).toHaveBeenCalledTimes(1);
        expect(apply).toHaveBeenCalledTimes(1);
        expect(posted).toEqual([['keyboard', { key: ' ', isDown: true }]]);
    });

    test('a click on the stage passes as it is when the Ruby has no change', () => {
        const { posted, targetCodeToBlocks, press } = renderWith({ modified: false });

        press('mouse', { isDown: true, x: 1, y: 2 });

        expect(targetCodeToBlocks).not.toHaveBeenCalled();
        expect(posted).toEqual([['mouse', { isDown: true, x: 1, y: 2 }]]);
    });

    test('unmounting gives the VM its own postIOData back', () => {
        const { vm, view } = renderWith({ modified: true });
        const gated = vm.postIOData;

        view.unmount();

        expect(vm.postIOData).not.toBe(gated);
    });
});

// The button of the toolbar follows the glows, and the threads when a glow does not go off (Issue #4803).
describe('Ruby tab run button', () => {
    const mockStore = configureStore();
    const target = {
        blocks: { getTopLevelScript: (id) => ({ loop: 'main', body: 'method' })[id] || null },
    };
    const threadAt = (blockGlowInFrame) => ({ topBlock: 'main', blockGlowInFrame, status: 0, target });

    const renderTab = () => {
        const runtime = Object.assign(new EventEmitter(), { targets: [], threads: [] });
        const vm = Object.assign(new EventEmitter(), { runtime, postIOData: jest.fn() });
        const store = mockStore({
            scratchGui: {
                config: legacyConfig,
                projectChanged: false,
                editorTab: { activeTabIndex: 3 },
                targets: { editingTarget: 'target-1' },
                rubyCode: {
                    target: { id: 'target-1', isStage: false },
                    code: '',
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
                <IntlProvider locale="en">
                    <ConnectedRubyTab targetCodeToBlocks={jest.fn()} vm={vm} />
                </IntlProvider>
            </Provider>,
        );
        return vm;
    };

    test('goes back to running when the run is gone with no SCRIPT_GLOW_OFF', () => {
        const vm = renderTab();
        vm.runtime.threads = [threadAt('loop')];
        act(() => {
            vm.emit('SCRIPT_GLOW_ON', { id: 'main' });
        });
        act(() => {
            vm.runtime.emit('BEFORE_STEP');
        });
        expect(mockToolbarProps.isRunning).toBe(true);

        vm.runtime.threads = [];
        act(() => {
            vm.runtime.emit('BEFORE_STEP');
        });
        expect(mockToolbarProps.isRunning).toBe(false);
    });

    test('still stops the run when the next step comes before the new glow is rendered', () => {
        const vm = renderTab();
        vm.runtime.threads = [threadAt('body')];
        act(() => {
            vm.emit('SCRIPT_GLOW_ON', { id: 'method' });
        });
        // The method ends: the glow goes back to the script that called it. React renders later.
        vm.runtime.threads = [threadAt('loop')];
        act(() => {
            vm.emit('SCRIPT_GLOW_OFF', { id: 'method' });
            vm.emit('SCRIPT_GLOW_ON', { id: 'main' });
            vm.runtime.emit('BEFORE_STEP');
        });
        expect(mockToolbarProps.isRunning).toBe(true);
    });

    // Another run is in the method already, so its script glows on and no SCRIPT_GLOW_ON comes (Issue #4829).
    test('still stops the run that goes into a method that glows already', () => {
        const vm = renderTab();
        const run = threadAt('loop');
        vm.runtime.threads = [{ ...threadAt('body'), topBlock: 'other' }, run];
        act(() => {
            vm.emit('SCRIPT_GLOW_ON', { id: 'method' });
            vm.emit('SCRIPT_GLOW_ON', { id: 'main' });
        });
        run.blockGlowInFrame = 'body';
        act(() => {
            vm.emit('SCRIPT_GLOW_OFF', { id: 'main' });
        });
        expect(mockToolbarProps.isRunning).toBe(true);

        vm.runtime.threads = [];
        act(() => {
            vm.emit('SCRIPT_GLOW_OFF', { id: 'method' });
        });
        expect(mockToolbarProps.isRunning).toBe(false);
    });

    // Leaving the tab makes the blocks again, and the answer is still waited for in the method (Issue #4829).
    test('still stops the run that waits in a method whose blocks are made again', () => {
        const vm = renderTab();
        const tops = { ask: 'method' };
        const waiting = {
            topBlock: 'main',
            blockGlowInFrame: 'ask',
            status: 1,
            target: { blocks: { getTopLevelScript: (id) => tops[id] || null } },
        };
        vm.runtime.threads = [waiting];
        act(() => {
            vm.emit('SCRIPT_GLOW_ON', { id: 'method' });
        });
        delete tops.ask;
        act(() => {
            vm.runtime.emit('BEFORE_STEP');
        });
        expect(mockToolbarProps.isRunning).toBe(true);

        waiting.isKilled = true;
        act(() => {
            vm.runtime.emit('BEFORE_STEP');
        });
        expect(mockToolbarProps.isRunning).toBe(false);
    });
});
