import { applySetup, FURIGANA_SETTING_EVENT } from '../../../../src/lib/lessons/apply-setup';
import { SET_DNCL_MODE } from '../../../../src/reducers/dncl-mode';

const ACTIVATE_TAB = 'scratch-gui/navigation/ACTIVATE_TAB';
const SET_RUBY_VERSION = 'scratch-gui/settings/SET_RUBY_VERSION';
const RUBY_VERSION_KEY = 'smalruby:rubyVersion';

const BLOCKS_TAB_INDEX = 0;
const COSTUMES_TAB_INDEX = 1;
const SOUNDS_TAB_INDEX = 2;
const RUBY_TAB_INDEX = 3;
const JAPANESE_TAB_INDEX = 4;

const FURIGANA_KEY = 'smalruby:furiganaEnabled';

const makeDispatch = () => {
    const calls = [];
    const dispatch = (action) => calls.push(action);
    dispatch.calls = calls;
    return dispatch;
};

const makeVM = ({ alreadyLoaded = [], failOn = [] } = {}) => {
    const loaded = new Set(alreadyLoaded);
    return {
        extensionManager: {
            isExtensionLoaded: (id) => loaded.has(id),
            loadExtensionURL: jest.fn(async (id) => {
                if (failOn.includes(id)) throw new Error(`load failed: ${id}`);
                loaded.add(id);
            }),
        },
        loaded,
    };
};

describe('applySetup', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    test('returns immediately for missing or non-object setup', async () => {
        const dispatch = makeDispatch();
        await applySetup(undefined, dispatch, makeVM());
        await applySetup(null, dispatch, makeVM());
        await applySetup('not-an-object', dispatch, makeVM());
        expect(dispatch.calls).toEqual([]);
    });

    test('dispatches activateTab for each supported tab name', async () => {
        const cases = [
            ['code', BLOCKS_TAB_INDEX],
            ['blocks', BLOCKS_TAB_INDEX],
            ['costumes', COSTUMES_TAB_INDEX],
            ['sounds', SOUNDS_TAB_INDEX],
            ['ruby', RUBY_TAB_INDEX],
            ['japanese', JAPANESE_TAB_INDEX],
        ];
        for (const [tab, expectedIndex] of cases) {
            const dispatch = makeDispatch();
            await applySetup({ tab }, dispatch, makeVM());
            expect(dispatch.calls).toContainEqual({
                type: ACTIVATE_TAB,
                activeTabIndex: expectedIndex,
            });
        }
    });

    test('ignores unknown tab names without dispatching', async () => {
        const dispatch = makeDispatch();
        await applySetup({ tab: 'unknown-tab' }, dispatch, makeVM());
        expect(dispatch.calls.filter((a) => a.type === ACTIVATE_TAB)).toEqual([]);
    });

    test('rubyMode dispatches setDnclMode and updates furigana localStorage', async () => {
        // dncl: SET_DNCL_MODE true, the furigana of the Ruby tab is left as it is
        let dispatch = makeDispatch();
        window.localStorage.setItem(FURIGANA_KEY, 'true');
        await applySetup({ rubyMode: 'dncl' }, dispatch, makeVM());
        expect(dispatch.calls).toContainEqual({
            type: SET_DNCL_MODE,
            dnclMode: true,
        });
        expect(window.localStorage.getItem(FURIGANA_KEY)).toBe('true');

        // furigana: SET_DNCL_MODE false, furigana=true
        dispatch = makeDispatch();
        window.localStorage.clear();
        await applySetup({ rubyMode: 'furigana' }, dispatch, makeVM());
        expect(dispatch.calls).toContainEqual({
            type: SET_DNCL_MODE,
            dnclMode: false,
        });
        expect(window.localStorage.getItem(FURIGANA_KEY)).toBe('true');

        // ruby: SET_DNCL_MODE false, furigana=false
        dispatch = makeDispatch();
        window.localStorage.clear();
        await applySetup({ rubyMode: 'ruby' }, dispatch, makeVM());
        expect(dispatch.calls).toContainEqual({
            type: SET_DNCL_MODE,
            dnclMode: false,
        });
        expect(window.localStorage.getItem(FURIGANA_KEY)).toBe('false');
    });

    test('rubyMode tells the Ruby tab that is already there to follow the new furigana setting', async () => {
        // The Ruby tab stays mounted and reads localStorage only when it is made: it listens to this event
        const heard = [];
        const listener = (e) => heard.push(e.detail);
        window.addEventListener(FURIGANA_SETTING_EVENT, listener);
        try {
            await applySetup({ rubyMode: 'furigana' }, makeDispatch(), makeVM());
            await applySetup({ rubyMode: 'ruby' }, makeDispatch(), makeVM());
            // Japanese leaves the furigana of the Ruby tab as it is
            await applySetup({ rubyMode: 'dncl' }, makeDispatch(), makeVM());
            await applySetup({ tab: 'code' }, makeDispatch(), makeVM());
        } finally {
            window.removeEventListener(FURIGANA_SETTING_EVENT, listener);
        }
        expect(heard).toEqual([{ enabled: true }, { enabled: false }]);
    });

    test('invalid rubyMode value is ignored', async () => {
        const dispatch = makeDispatch();
        await applySetup({ rubyMode: 'bogus' }, dispatch, makeVM());
        expect(dispatch.calls.filter((a) => a.type === SET_DNCL_MODE)).toEqual([]);
    });

    test('rubyVersion (number) dispatches setRubyVersion and persists to localStorage', async () => {
        for (const [input, expected] of [
            [1, '1'],
            [2, '2'],
        ]) {
            const dispatch = makeDispatch();
            window.localStorage.clear();
            await applySetup({ rubyVersion: input }, dispatch, makeVM());
            expect(dispatch.calls).toContainEqual({
                type: SET_RUBY_VERSION,
                rubyVersion: expected,
            });
            expect(window.localStorage.getItem(RUBY_VERSION_KEY)).toBe(expected);
        }
    });

    test('rubyVersion (string) is accepted as well', async () => {
        const dispatch = makeDispatch();
        await applySetup({ rubyVersion: '1' }, dispatch, makeVM());
        expect(dispatch.calls).toContainEqual({
            type: SET_RUBY_VERSION,
            rubyVersion: '1',
        });
        expect(window.localStorage.getItem(RUBY_VERSION_KEY)).toBe('1');
    });

    test('invalid or omitted rubyVersion is ignored', async () => {
        for (const rubyVersion of [undefined, 3, 0, '9', 'bogus', null]) {
            const dispatch = makeDispatch();
            window.localStorage.clear();
            await applySetup({ rubyVersion }, dispatch, makeVM());
            expect(dispatch.calls.filter((a) => a.type === SET_RUBY_VERSION)).toEqual([]);
            expect(window.localStorage.getItem(RUBY_VERSION_KEY)).toBeNull();
        }
    });

    test('loads required extensions sequentially', async () => {
        const dispatch = makeDispatch();
        const vm = makeVM();
        await applySetup({ extensions: ['pen', 'microbitMore'] }, dispatch, vm);
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('pen');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('microbitMore');
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledTimes(2);
    });

    test('skips already-loaded extensions (idempotent)', async () => {
        const dispatch = makeDispatch();
        const vm = makeVM({ alreadyLoaded: ['pen'] });
        await applySetup({ extensions: ['pen', 'microbitMore'] }, dispatch, vm);
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('microbitMore');
        expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalledWith('pen');
    });

    test('extension load failure is logged but not thrown', async () => {
        const dispatch = makeDispatch();
        const vm = makeVM({ failOn: ['broken'] });
        const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        await expect(applySetup({ extensions: ['broken', 'pen'] }, dispatch, vm)).resolves.toBeUndefined();
        // pen should still be loaded after broken fails
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('pen');
        expect(consoleWarn).toHaveBeenCalled();
        consoleWarn.mockRestore();
    });

    test('combines tab + rubyMode + extensions in one call', async () => {
        const dispatch = makeDispatch();
        const vm = makeVM();
        await applySetup(
            {
                tab: 'ruby',
                rubyMode: 'dncl',
                extensions: ['pen'],
            },
            dispatch,
            vm,
        );
        // A setup made before the Japanese tab: Japanese is written in the Japanese tab
        expect(dispatch.calls).toContainEqual({
            type: ACTIVATE_TAB,
            activeTabIndex: JAPANESE_TAB_INDEX,
        });
        expect(dispatch.calls).toContainEqual({
            type: SET_DNCL_MODE,
            dnclMode: true,
        });
        expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('pen');
    });

    test('missing vm with extensions does not throw', async () => {
        const dispatch = makeDispatch();
        await expect(applySetup({ extensions: ['pen'] }, dispatch, undefined)).resolves.toBeUndefined();
    });

    describe('koshien（練習設定）', () => {
        const KOSHIEN_KEY = 'smalruby:koshienMockConfig';
        const saved = () => JSON.parse(window.localStorage.getItem(KOSHIEN_KEY));

        test('練習設定を保存し、甲子園の拡張機能を読み込む', async () => {
            const vm = makeVM();
            await applySetup(
                { koshien: { mapId: 'maze', side: 2, rival: 'stop', turnInterval: 0 } },
                makeDispatch(),
                vm,
            );
            expect(saved()).toEqual({ mapId: 'maze', side: 2, rival: 'stop', turnInterval: 0 });
            expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('koshien');
        });

        test('書いていない項目は、いまの設定のまま', async () => {
            window.localStorage.setItem(
                KOSHIEN_KEY,
                JSON.stringify({ mapId: 'canal', side: 2, rival: 'item', turnInterval: 1 }),
            );
            await applySetup({ koshien: { mapId: 'meadow', rival: undefined } }, makeDispatch(), makeVM());
            expect(saved()).toEqual({ mapId: 'meadow', side: 2, rival: 'item', turnInterval: 1 });
        });

        test('extensions に koshien があっても、2 回は読み込まない', async () => {
            const vm = makeVM();
            await applySetup({ extensions: ['koshien'], koshien: { mapId: 'vault' } }, makeDispatch(), vm);
            expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledTimes(1);
        });

        test('koshien が無ければ練習設定を変えない', async () => {
            const vm = makeVM();
            await applySetup({ extensions: ['pen'] }, makeDispatch(), vm);
            expect(window.localStorage.getItem(KOSHIEN_KEY)).toBeNull();
            expect(vm.extensionManager.loadExtensionURL).not.toHaveBeenCalledWith('koshien');
        });
    });
});
