// === Smalruby: This file is Smalruby-specific (Koshien practice game in the right column) ===
import PropTypes from 'prop-types';
import React from 'react';
import { connect } from 'react-redux';
import { hideKoshienStage, setKoshienLoaded } from '../reducers/koshien-mock-panel';

// Runtime event the koshien VM extension emits on every mock state change
// (KoshienBlocks.MOCK_STATE_EVENT). The latest snapshot is also kept on
// vm.runtime.koshienMockState.
const MOCK_STATE_EVENT = 'KOSHIEN_MOCK_STATE';
const EXTENSION_ID = 'koshien';
// the VM events after which the koshien extension may have come or gone
const LOAD_EVENTS = ['EXTENSION_ADDED', 'PROJECT_LOADED', 'workspaceUpdate'];

/**
 * Keeps the practice game of the right column (docs/design-system/code-tab.md「甲子園の練習ゲームの右の列」,
 * #3640) in step with the VM. It renders nothing: the game is drawn by components/koshien-right-column.
 *
 * - The koshien extension is loaded: the right column becomes the practice game.
 * - The AI connects to a game (the connect-game block ran) while the stage is shown: the game is shown.
 * - The green flag is pressed while the stage is shown: the game is shown, then the program runs.
 */
class KoshienMockPanel extends React.Component {
    constructor(props) {
        super(props);
        const runtime = props.vm && props.vm.runtime;
        this.connected = Boolean(runtime && runtime.koshienMockState && runtime.koshienMockState.connected);
        this.timers = new Set();
        this.handleMockState = this.handleMockState.bind(this);
        this.handleExtensionAdded = this.handleExtensionAdded.bind(this);
        this.handleGreenFlag = this.handleGreenFlag.bind(this);
        this.updateLoaded = this.updateLoaded.bind(this);
    }

    componentDidMount() {
        const vm = this.props.vm;
        const runtime = vm && vm.runtime;
        if (!runtime) return;
        runtime.on(MOCK_STATE_EVENT, this.handleMockState);
        runtime.on('EXTENSION_ADDED', this.handleExtensionAdded);
        runtime.on('PROJECT_START', this.handleGreenFlag);
        if (typeof vm.on === 'function') LOAD_EVENTS.forEach((name) => vm.on(name, this.updateLoaded));
        this.updateLoaded();
    }

    componentWillUnmount() {
        const vm = this.props.vm;
        const runtime = vm && vm.runtime;
        this.timers.forEach((timer) => clearTimeout(timer));
        this.timers.clear();
        if (!runtime) return;
        runtime.removeListener(MOCK_STATE_EVENT, this.handleMockState);
        runtime.removeListener('EXTENSION_ADDED', this.handleExtensionAdded);
        runtime.removeListener('PROJECT_START', this.handleGreenFlag);
        if (typeof vm.removeListener === 'function') {
            LOAD_EVENTS.forEach((name) => vm.removeListener(name, this.updateLoaded));
        }
    }

    readLoaded() {
        const manager = this.props.vm && this.props.vm.extensionManager;
        return Boolean(manager && manager.isExtensionLoaded(EXTENSION_ID));
    }

    // EXTENSION_ADDED comes before isExtensionLoaded() turns true: read again after the task
    // (as the `>_` button does: smalruby-console-button.jsx).
    updateLoaded() {
        this.props.onSetLoaded(this.readLoaded());
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            this.props.onSetLoaded(this.readLoaded());
        }, 0);
        this.timers.add(timer);
    }

    handleMockState(snapshot) {
        const wasConnected = this.connected;
        this.connected = Boolean(snapshot && snapshot.connected);
        // A fresh connect (the connect-game block ran) shows the game again.
        if (this.connected && !wasConnected && this.props.loaded) this.props.onShowGame();
    }

    handleExtensionAdded(categoryInfo) {
        if (categoryInfo && categoryInfo.id === EXTENSION_ID) {
            this.props.onSetLoaded(true);
            this.props.onShowGame();
        }
    }

    // The green flag starts the game: show where its result is seen (only when the stage is shown;
    // the console the person opened stays).
    handleGreenFlag() {
        if (this.props.loaded && this.props.stageShown) this.props.onShowGame();
    }

    render() {
        return null;
    }
}

KoshienMockPanel.propTypes = {
    loaded: PropTypes.bool.isRequired,
    stageShown: PropTypes.bool.isRequired,
    onSetLoaded: PropTypes.func.isRequired,
    onShowGame: PropTypes.func.isRequired,
    vm: PropTypes.shape({
        runtime: PropTypes.object,
        extensionManager: PropTypes.object,
        on: PropTypes.func,
        removeListener: PropTypes.func,
    }).isRequired,
};

const mapStateToProps = (state) => ({
    loaded: Boolean(state.scratchGui.koshienMockPanel.loaded),
    stageShown: Boolean(state.scratchGui.koshienMockPanel.stageShown),
});

const mapDispatchToProps = (dispatch) => ({
    onSetLoaded: (loaded) => dispatch(setKoshienLoaded(loaded)),
    onShowGame: () => dispatch(hideKoshienStage()),
});

export { KoshienMockPanel };

export default connect(mapStateToProps, mapDispatchToProps)(KoshienMockPanel);
