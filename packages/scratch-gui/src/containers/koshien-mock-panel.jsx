// === Smalruby: This file is Smalruby-specific (Koshien practice game in the right column) ===
import PropTypes from 'prop-types';
import React from 'react';
import { connect } from 'react-redux';
import { hideKoshienStage, setKoshienLoaded } from '../reducers/koshien-mock-panel';

const EXTENSION_ID = 'koshien';
// the VM events after which the koshien extension may have come or gone
const LOAD_EVENTS = ['EXTENSION_ADDED', 'PROJECT_LOADED', 'workspaceUpdate'];

/**
 * Keeps the practice game of the right column (docs/design-system/code-tab.md「甲子園の練習ゲームの右の列」,
 * #3640) in step with the VM. It renders nothing: the game is drawn by components/koshien-right-column.
 *
 * - The koshien extension is loaded: the right column becomes the practice game.
 * - A run (the green flag, the AI connecting to a game) keeps the stage the person chose: the game the person
 *   closed is shown again by the person only (the button next to `>_` or the menu, #4435).
 */
class KoshienMockPanel extends React.Component {
    constructor(props) {
        super(props);
        this.timers = new Set();
        this.handleExtensionAdded = this.handleExtensionAdded.bind(this);
        this.updateLoaded = this.updateLoaded.bind(this);
    }

    componentDidMount() {
        const vm = this.props.vm;
        const runtime = vm && vm.runtime;
        if (!runtime) return;
        runtime.on('EXTENSION_ADDED', this.handleExtensionAdded);
        if (typeof vm.on === 'function') LOAD_EVENTS.forEach((name) => vm.on(name, this.updateLoaded));
        this.updateLoaded();
    }

    componentWillUnmount() {
        const vm = this.props.vm;
        const runtime = vm && vm.runtime;
        this.timers.forEach((timer) => clearTimeout(timer));
        this.timers.clear();
        if (!runtime) return;
        runtime.removeListener('EXTENSION_ADDED', this.handleExtensionAdded);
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

    handleExtensionAdded(categoryInfo) {
        if (categoryInfo && categoryInfo.id === EXTENSION_ID) {
            this.props.onSetLoaded(true);
            this.props.onShowGame();
        }
    }

    render() {
        return null;
    }
}

KoshienMockPanel.propTypes = {
    onSetLoaded: PropTypes.func.isRequired,
    onShowGame: PropTypes.func.isRequired,
    vm: PropTypes.shape({
        runtime: PropTypes.object,
        extensionManager: PropTypes.object,
        on: PropTypes.func,
        removeListener: PropTypes.func,
    }).isRequired,
};

const mapDispatchToProps = (dispatch) => ({
    onSetLoaded: (loaded) => dispatch(setKoshienLoaded(loaded)),
    onShowGame: () => dispatch(hideKoshienStage()),
});

export { KoshienMockPanel };

export default connect(null, mapDispatchToProps)(KoshienMockPanel);
