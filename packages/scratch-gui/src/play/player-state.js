import { combineReducers, createStore } from 'redux';
import colorPicker from '../reducers/color-picker';
import editorTab from '../reducers/editor-tab';
import hoveredTarget from '../reducers/hovered-target';
import koshienMockPanel from '../reducers/koshien-mock-panel';
import micIndicator, { updateMicIndicator } from '../reducers/mic-indicator';
import mode, { modeInitialState } from '../reducers/mode';
import monitorLayout from '../reducers/monitor-layout';
import monitors, { updateMonitors } from '../reducers/monitors';
import smalrubyConsole from '../reducers/smalruby-console';
import studuinoMode from '../reducers/studuino-mode';
import targets from '../reducers/targets';
import vmStatus, { setRunningState, setStartedState } from '../reducers/vm-status';

/**
 * ステージ（containers/stage.jsx）が読む分だけの state。エディタの state（reducers/gui.ts）は、
 * クラス・レッスン・設定まで読み、localStorage も使うので、ここでは使わない。
 * @param {object} vm - VM。
 * @returns {object} Redux の store。
 */
const createPlayerStore = (vm) => {
    const store = createStore(
        combineReducers({
            // このページの言葉（日本語と英語）は、どちらも左から右
            locales: (state = { isRtl: false }) => state,
            scratchGui: combineReducers({
                colorPicker,
                editorTab,
                hoveredTarget,
                koshienMockPanel,
                micIndicator,
                mode,
                monitorLayout,
                monitors,
                settings: (state = { colorMode: 'default' }) => state,
                smalrubyConsole,
                studuinoMode,
                targets,
                // ツールボックスの reducer は scratch-blocks を丸ごと読む。ステージは、変わったかを見るだけ
                toolbox: (state = { toolboxXML: '' }) => state,
                vm: (state = vm) => state,
                vmStatus,
            }),
        }),
        { scratchGui: { mode: { ...modeInitialState, isPlayerOnly: true, hasEverEnteredEditor: false } } },
    );
    vm.on('MONITORS_UPDATE', (list) => store.dispatch(updateMonitors(list)));
    vm.on('MIC_LISTENING', (listening) => store.dispatch(updateMicIndicator(listening)));
    vm.on('PROJECT_RUN_START', () => store.dispatch(setRunningState(true)));
    vm.on('PROJECT_RUN_STOP', () => store.dispatch(setRunningState(false)));
    vm.on('RUNTIME_STARTED', () => store.dispatch(setStartedState(true)));
    return store;
};

export { createPlayerStore };
