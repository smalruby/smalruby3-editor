import VM from '@smalruby/scratch-vm';
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { connect } from 'react-redux';
import { hasJapaneseUnusableBlocks, markJapaneseUnusable } from '../lib/japanese-tab-lock';
import { emitRubyEditApplied } from '../lib/lessons/goal-monitor';
import log from '../lib/log';
import { syncModules } from '../lib/module-sync';
import { NullRubyToBlocksConverter, targetCodeToBlocks } from '../lib/ruby-to-blocks-converter';
import { showAlertWithTimeout } from '../reducers/alerts';
import { activateTab, JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../reducers/editor-tab';
import { rubyCodeShape, updateRubyCodeErrors, convertedRubyCode } from '../reducers/ruby-code';
import { highlightTarget } from '../reducers/targets';

// What the HOC answers while the Japanese tab has lines with an error: nothing to apply.
const JapaneseEditErrorConverter = {
    result: false,
    errors: [],
    apply: () => Promise.resolve(),
};

// The conversion running now (until its blocks are applied, or it ends without blocks) and the
// Ruby whose blocks were applied last, for each VM (Issue #3068). `rubyCode.modified` in the props
// may still be true just after the apply, before the store reaches the HOC.
const conversionStates = new WeakMap();

/**
 * Higher Order Component to provide behavior for converting Ruby to Code.
 * @param {React.Component} WrappedComponent the component to add Ruby to Code converting functionality to
 * @returns {React.Component} WrappedComponent with Ruby to Code converting functionality added
 *
 * <ProjectSaverHOC>
 *     <WrappedComponent />
 * </ProjectSaverHOC>
 */
const RubyToBlocksConverterHOC = function (WrappedComponent) {
    class RubyToBlocksConverterComponent extends React.Component {
        constructor(props) {
            super(props);
            bindAll(this, ['targetCodeToBlocks']);
        }

        /**
         * The conversion state shared by every HOC on the same VM: the Ruby tab (a tab switch, a
         * key or a press of the stage), the green flag, saving and submitting are each wrapped by
         * their own HOC, and a call from one must wait for a conversion started by another.
         * @returns {{running: ?Promise<void>, applied: ?object}} The state of the VM.
         */
        conversionState() {
            const key = this.props.vm || this;
            let state = conversionStates.get(key);
            if (!state) {
                state = { running: null, applied: null };
                conversionStates.set(key, state);
            }
            return state;
        }

        /**
         * Converts the edited Ruby of the target to blocks.
         * @param {object} intl - The intl for the messages of the conversion.
         * @param {object} [options] - How to convert.
         * @param {boolean} [options.silent] - On an error, only answer a converter with no result:
         *   do not open the tab or show an alert (autosave to a computer file, Issue #3512).
         * @returns {Promise<object>} The converter. Apply it when its result is true, or call its
         *   `release()` (when it has one) to end the conversion without the apply.
         */
        async targetCodeToBlocks(intl, options) {
            const silent = Boolean(options && options.silent);
            const state = this.conversionState();
            let waited = false;
            // Check and take the place with no `await` in between, so that only one call
            // converts. Two calls of the same Ruby applied it twice, and the second apply made
            // all the blocks again: the scripts that the first one let start stopped.
            while (state.running) {
                waited = true;
                await state.running;
            }
            if (this.props.dnclMode && this.props.japaneseEditError) {
                return silent ? JapaneseEditErrorConverter : this.stopOnJapaneseEditError();
            }
            if (!this.props.rubyCode.modified || (waited && this.isAppliedRuby(state))) {
                return NullRubyToBlocksConverter;
            }
            let finish;
            const running = new Promise((resolve) => {
                finish = () => {
                    if (state.running === running) state.running = null;
                    resolve();
                };
            });
            state.running = running;
            // Forget the Ruby applied before: when this conversion or its apply fails, the blocks
            // may not be that Ruby any more, and a call waiting for this one must convert again.
            state.applied = null;
            const { target, code } = this.props.rubyCode;
            try {
                // Await the conversion here and nowhere else: one more async step (an async
                // helper) gives the result to the caller a microtask later, and the Ruby tab then
                // misses a tab switch that comes meanwhile (adding a sprite opens the Code tab).
                const converter = await targetCodeToBlocks(this.props.vm, target, code, intl, {
                    version: this.props.rubyVersion,
                });
                if (!converter.result) {
                    finish();
                    return silent ? converter : this.showConversionErrors(converter, target);
                }
                return this.applyLater(converter, { target, code, intl }, state, finish);
            } catch (error) {
                finish();
                throw error;
            }
        }

        /**
         * Whether the Ruby of the editor is the one whose blocks were applied last.
         * @param {{applied: ?object}} state - The conversion state of the VM.
         * @returns {boolean} True when converting it again would only make the same blocks.
         */
        isAppliedRuby(state) {
            const { target, code } = this.props.rubyCode;
            return Boolean(state.applied) && state.applied.target === target && state.applied.code === code;
        }

        /**
         * Japanese lines that make no Ruby are only in the editor: the blocks (and the Ruby) lack
         * them whether or not the code is modified. Stop as on a Ruby error, so that saving,
         * submitting or running does not drop the lines without a word (Issue #2560).
         * @returns {object} A converter with nothing to apply.
         */
        stopOnJapaneseEditError() {
            const target = this.props.rubyCode.target;
            if (target) {
                this.props.vm.setEditingTarget(target.id);
                if (!target.isStage) this.props.onHighlightTarget(target.id);
            }
            this.props.onActivateRubyTab(true);
            this.props.onShowConvertJapaneseErrorAlert();
            return JapaneseEditErrorConverter;
        }

        /**
         * Shows the errors of a conversion that made no blocks.
         * @param {object} converter - The converter with the errors.
         * @param {object} target - The target the Ruby is for.
         * @returns {object} The converter.
         */
        showConversionErrors(converter, target) {
            this.props.vm.setEditingTarget(target.id);
            if (!target.isStage) {
                this.props.onHighlightTarget(target.id);
            }
            // Show the errors in the language the program is written in: a program
            // written in Japanese goes back to the Japanese tab, not to the Ruby tab.
            this.props.onActivateRubyTab(this.props.dnclMode);
            this.props.onShowConvertRubyToBlocksErrorAlert();
            this.props.updateRubyCodeErrorsState(converter.errors);
            return converter;
        }

        /**
         * Makes the apply of the converter end the conversion. The caller applies the converter
         * when its result is true: the next call of the HOC waits until then. A caller that
         * decides not to apply it calls `converter.release()` instead (Issue #3664: autosave to a
         * computer file when the project was replaced during the conversion). Otherwise the next
         * conversion on the VM waits until the page is loaded again.
         * @param {object} converter - The converter whose result is true.
         * @param {{target: object, code: string, intl: object}} ruby - The Ruby it was made from,
         *   and the intl for the messages of the module sync.
         * @param {{applied: ?object}} state - The conversion state of the VM.
         * @param {function(): void} finish - Lets the next call of the HOC go on.
         * @returns {object} The converter.
         */
        applyLater(converter, ruby, state, finish) {
            this.props.updateRubyCodeErrorsState(converter.errors);
            // Clear the modified flag only after the blocks were actually
            // applied. Clearing it here (before apply) would skip
            // re-conversion on the next tab switch when apply fails and
            // silently lose the user's edits (issue #710).
            const originalApply = converter.apply;
            // Ends the conversion without the apply. The Ruby stays modified and is not the applied
            // one, so a waiting call converts it again. `finish` does nothing for a later conversion.
            converter.release = finish;
            converter.apply = async (...args) => {
                try {
                    const applied = await originalApply(...args);
                    state.applied = { target: ruby.target, code: ruby.code };
                    this.props.convertedRubyCodeState(ruby.code);
                    // The lessons count "edited in the Ruby tab and run" (Issue #3042): the
                    // program written in Japanese is not the Ruby tab.
                    if (!this.props.dnclMode) emitRubyEditApplied(this.props.vm);
                    // A command of the Ruby tab that the Japanese cannot write locks the Japanese tab
                    // for a while (lib/japanese-tab-lock.js)
                    if (!this.props.dnclMode && hasJapaneseUnusableBlocks(converter.blocks)) {
                        markJapaneseUnusable();
                    }
                    await this.syncModulesOf(ruby);
                    return applied;
                } finally {
                    finish();
                }
            };
            return converter;
        }

        /**
         * Copies the modules of the applied Ruby to the other sprites that include them, as the
         * Ruby tab does when it is left (v2). The apply cleared the modified flag, so leaving the
         * Ruby tab after saving or the green flag converts nothing and would not sync (Issue
         * #3562). The Ruby tab, the autosave and the other callers leave the sync to this. Runs
         * before the next call of the HOC goes on; a failed sync does not fail the apply.
         * @param {{target: object, intl: object}} ruby - The applied Ruby.
         * @returns {Promise<void>} Resolves when the modules were synced.
         */
        async syncModulesOf({ target, intl }) {
            const version = this.props.rubyVersion;
            if (!target || String(version) !== '2') return;
            try {
                await syncModules(this.props.vm, target, intl, version);
            } catch (error) {
                log.warn('[RubyToBlocksConverterHOC] module sync failed:', error);
            }
        }

        render() {
            const {
                editingTarget: _editingTarget,
                convertedRubyCodeState: _convertedRubyCodeState,
                dnclMode: _dnclMode,
                japaneseEditError: _japaneseEditError,
                onActivateRubyTab: _onActivateRubyTab,
                onHighlightTarget: _onHighlightTarget,
                onShowConvertRubyToBlocksErrorAlert: _onShowConvertRubyToBlocksErrorAlert,
                onShowConvertJapaneseErrorAlert: _onShowConvertJapaneseErrorAlert,
                rubyCode: _rubyCode,
                updateRubyCodeErrorsState: _updateRubyCodeErrorsState,
                ...componentProps
            } = this.props;
            return <WrappedComponent targetCodeToBlocks={this.targetCodeToBlocks} {...componentProps} />;
        }
    }

    RubyToBlocksConverterComponent.propTypes = {
        convertedRubyCodeState: PropTypes.func,
        dnclMode: PropTypes.bool,
        editingTarget: PropTypes.string,
        japaneseEditError: PropTypes.bool,
        onActivateRubyTab: PropTypes.func,
        onHighlightTarget: PropTypes.func,
        onShowConvertJapaneseErrorAlert: PropTypes.func,
        onShowConvertRubyToBlocksErrorAlert: PropTypes.func,
        rubyCode: rubyCodeShape,
        rubyVersion: PropTypes.string,
        updateRubyCodeErrorsState: PropTypes.func,
        vm: PropTypes.instanceOf(VM),
    };

    const mapStateToProps = (state) => ({
        dnclMode: Boolean(state.scratchGui.dnclMode?.dnclMode),
        editingTarget: state.scratchGui.targets.editingTarget,
        japaneseEditError: Boolean(state.scratchGui.dnclMode?.japaneseEditError),
        rubyCode: state.scratchGui.rubyCode,
        rubyVersion: state.scratchGui.settings.rubyVersion,
        vm: state.scratchGui.vm,
    });

    const mapDispatchToProps = (dispatch) => ({
        convertedRubyCodeState: (code) => dispatch(convertedRubyCode(code)),
        onActivateRubyTab: (japanese) => dispatch(activateTab(japanese ? JAPANESE_TAB_INDEX : RUBY_TAB_INDEX)),
        onHighlightTarget: (id) => dispatch(highlightTarget(id)),
        onShowConvertJapaneseErrorAlert: () => showAlertWithTimeout(dispatch, 'convertJapaneseError'),
        onShowConvertRubyToBlocksErrorAlert: () => showAlertWithTimeout(dispatch, 'convertRubyToBlocksError'),
        updateRubyCodeErrorsState: (errors) => dispatch(updateRubyCodeErrors(errors)),
    });

    // Allow incoming props to override redux-provided props. Used to mock in tests.
    const mergeProps = (stateProps, dispatchProps, ownProps) =>
        Object.assign({}, stateProps, dispatchProps, ownProps);

    return connect(mapStateToProps, mapDispatchToProps, mergeProps)(RubyToBlocksConverterComponent);
};

export { RubyToBlocksConverterHOC as default };
