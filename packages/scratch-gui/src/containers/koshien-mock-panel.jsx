// === Smalruby: This file is Smalruby-specific (Koshien practice game panel) ===
import PropTypes from 'prop-types';
import React from 'react';
import { injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import KoshienMockPanelComponent from '../components/koshien-mock-panel/koshien-mock-panel.jsx';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import { runGreenFlagWithChangedCode } from '../lib/run-green-flag.js';
import { BLOCKS_TAB_INDEX, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../reducers/editor-tab';
import { closeKoshienMockPanel, openKoshienMockPanel } from '../reducers/koshien-mock-panel';

// Runtime event the koshien VM extension emits on every mock state change
// (KoshienBlocks.MOCK_STATE_EVENT). The latest snapshot is also kept on
// vm.runtime.koshienMockState.
const MOCK_STATE_EVENT = 'KOSHIEN_MOCK_STATE';

/**
 * The editing mode of a tab, for the advice of the practice game's errors
 * (EditorMode of the koshien extension's ruby-type-check.js). The costumes
 * and sounds tabs keep the mode of the code tab before them.
 * @param {number} tabIndex - The active tab.
 * @param {?string} previous - The mode before.
 * @returns {string} 'blocks', 'ruby' or 'japanese'.
 */
const editorModeOfTab = (tabIndex, previous) => {
    if (tabIndex === RUBY_TAB_INDEX) return 'ruby';
    if (tabIndex === JAPANESE_TAB_INDEX) return 'japanese';
    if (tabIndex === BLOCKS_TAB_INDEX) return 'blocks';
    return previous || 'blocks';
};

/**
 * Container keeping the Koshien practice game panel in sync with the VM.
 *
 * It is always mounted (so its listeners exist before the extension loads)
 * and renders nothing while hidden. The panel opens itself when the koshien
 * extension is added and whenever the AI connects to (starts) a practice
 * game; the koshien menu can reopen it after it was closed.
 */
class KoshienMockPanel extends React.Component {
    constructor(props) {
        super(props);
        this.state = {
            snapshot: (props.vm && props.vm.runtime && props.vm.runtime.koshienMockState) || null,
        };
        this.handleMockState = this.handleMockState.bind(this);
        this.handleExtensionAdded = this.handleExtensionAdded.bind(this);
        this.handleGreenFlag = this.handleGreenFlag.bind(this);
        this.handleStopAll = this.handleStopAll.bind(this);
        this.getEditorMode = this.getEditorMode.bind(this);
        this.editorMode = editorModeOfTab(props.activeTabIndex, null);
    }

    componentDidMount() {
        const runtime = this.props.vm && this.props.vm.runtime;
        if (!runtime) return;
        runtime.on(MOCK_STATE_EVENT, this.handleMockState);
        runtime.on('EXTENSION_ADDED', this.handleExtensionAdded);
        // The koshien extension reads the mode when a run starts, to tell how
        // to fix an error in that mode (blocks, Ruby or Japanese).
        runtime.getKoshienEditorMode = this.getEditorMode;
    }

    componentDidUpdate(prevProps) {
        if (prevProps.activeTabIndex !== this.props.activeTabIndex) {
            this.editorMode = editorModeOfTab(this.props.activeTabIndex, this.editorMode);
        }
    }

    componentWillUnmount() {
        const runtime = this.props.vm && this.props.vm.runtime;
        if (!runtime) return;
        if (runtime.getKoshienEditorMode === this.getEditorMode) {
            delete runtime.getKoshienEditorMode;
        }
        runtime.removeListener(MOCK_STATE_EVENT, this.handleMockState);
        runtime.removeListener('EXTENSION_ADDED', this.handleExtensionAdded);
    }

    getEditorMode() {
        return this.editorMode;
    }

    handleMockState(snapshot) {
        const wasConnected = this.state.snapshot && this.state.snapshot.connected;
        this.setState({ snapshot });
        // A fresh connect (the connect-game block ran) shows the panel again.
        if (snapshot && snapshot.connected && !wasConnected) {
            this.props.onOpen();
        }
    }

    handleExtensionAdded(categoryInfo) {
        if (categoryInfo && categoryInfo.id === 'koshien') {
            this.props.onOpen();
        }
    }

    // Same behavior as the stage's green flag / stop buttons (the stage may
    // be hidden behind the panel while debugging a koshien AI): the changed
    // Ruby (Japanese) program is turned into blocks first, and nothing runs
    // when it has an error (the HOC shows it on the Ruby (Japanese) tab).
    handleGreenFlag() {
        const { intl, targetCodeToBlocks, vm } = this.props;
        if (!vm) return;
        runGreenFlagWithChangedCode({ intl, label: 'KoshienMockPanel', targetCodeToBlocks, vm }).catch((error) => {
            // eslint-disable-next-line no-console
            console.error('[KoshienMockPanel] run error:', error);
        });
    }

    handleStopAll() {
        const vm = this.props.vm;
        if (!vm) return;
        vm.stopAll();
    }

    render() {
        if (!this.props.visible) return null;
        return (
            <KoshienMockPanelComponent
                snapshot={this.state.snapshot}
                onClose={this.props.onClose}
                onGreenFlag={this.handleGreenFlag}
                onStopAll={this.handleStopAll}
            />
        );
    }
}

KoshienMockPanel.propTypes = {
    activeTabIndex: PropTypes.number,
    intl: PropTypes.object,
    onClose: PropTypes.func.isRequired,
    onOpen: PropTypes.func.isRequired,
    targetCodeToBlocks: PropTypes.func,
    visible: PropTypes.bool.isRequired,
    vm: PropTypes.shape({
        runtime: PropTypes.object,
        start: PropTypes.func,
        greenFlag: PropTypes.func,
        stopAll: PropTypes.func,
    }).isRequired,
};

const mapStateToProps = (state) => ({
    activeTabIndex: state.scratchGui.editorTab.activeTabIndex,
    visible: state.scratchGui.koshienMockPanel.visible,
});

const mapDispatchToProps = (dispatch) => ({
    onOpen: () => dispatch(openKoshienMockPanel()),
    onClose: () => dispatch(closeKoshienMockPanel()),
});

export { KoshienMockPanel, editorModeOfTab };

export default RubyToBlocksConverterHOC(injectIntl(connect(mapStateToProps, mapDispatchToProps)(KoshienMockPanel)));
