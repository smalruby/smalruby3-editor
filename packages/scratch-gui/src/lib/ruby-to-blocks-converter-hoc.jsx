import VM from '@smalruby/scratch-vm';
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { connect } from 'react-redux';
import { emitRubyEditApplied } from '../lib/lessons/goal-monitor';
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
            // The conversion running now, until its blocks are applied (or it ends without
            // blocks). The green flag, a tab switch, saving and a press of a key or the stage
            // each call the HOC; a call that comes meanwhile waits for it (Issue #3068).
            this.runningConversion = null;
            // The Ruby whose blocks were applied last: `rubyCode.modified` in the props may
            // still be true just after the apply, before the store reaches this component.
            this.appliedRuby = null;
        }

        async targetCodeToBlocks(intl) {
            let waited = false;
            // Check and take the place with no `await` in between, so that only one call
            // converts. Two calls of the same Ruby applied it twice, and the second apply made
            // all the blocks again: the scripts that the first one let start stopped.
            while (this.runningConversion) {
                waited = true;
                await this.runningConversion;
            }
            if (this.props.dnclMode && this.props.japaneseEditError) {
                return this.stopOnJapaneseEditError();
            }
            if (!this.props.rubyCode.modified || (waited && this.isAppliedRuby())) {
                return NullRubyToBlocksConverter;
            }
            let finish;
            const running = new Promise((resolve) => {
                finish = () => {
                    if (this.runningConversion === running) this.runningConversion = null;
                    resolve();
                };
            });
            this.runningConversion = running;
            // Forget the Ruby applied before: when this conversion or its apply fails, the blocks
            // may not be that Ruby any more, and a call waiting for this one must convert again.
            this.appliedRuby = null;
            try {
                const converter = await this.convertModifiedRuby(intl, finish);
                if (!converter.result) finish();
                return converter;
            } catch (error) {
                finish();
                throw error;
            }
        }

        /**
         * Whether the Ruby of the editor is the one whose blocks were applied last.
         * @returns {boolean} True when converting it again would only make the same blocks.
         */
        isAppliedRuby() {
            const { target, code } = this.props.rubyCode;
            return Boolean(this.appliedRuby) && this.appliedRuby.target === target && this.appliedRuby.code === code;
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
         * Converts the modified Ruby. The caller applies the converter when its result is true:
         * the next call of the HOC waits until then.
         * @param {object} intl - The intl to convert with.
         * @param {function(): void} finish - Lets the next call of the HOC go on; the apply calls it.
         * @returns {Promise<object>} The converter.
         */
        async convertModifiedRuby(intl, finish) {
            const { target, code } = this.props.rubyCode;
            const converter = await targetCodeToBlocks(this.props.vm, target, code, intl, {
                version: this.props.rubyVersion,
            });
            if (!converter.result) {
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
            this.props.updateRubyCodeErrorsState(converter.errors);
            // Clear the modified flag only after the blocks were actually
            // applied. Clearing it here (before apply) would skip
            // re-conversion on the next tab switch when apply fails and
            // silently lose the user's edits (issue #710).
            const originalApply = converter.apply;
            converter.apply = async (...args) => {
                try {
                    const applied = await originalApply(...args);
                    this.appliedRuby = { target, code };
                    this.props.convertedRubyCodeState();
                    // The lessons count "edited in the Ruby tab and run" (Issue #3042): the
                    // program written in Japanese is not the Ruby tab.
                    if (!this.props.dnclMode) emitRubyEditApplied(this.props.vm);
                    return applied;
                } finally {
                    finish();
                }
            };
            return converter;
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
        convertedRubyCodeState: () => dispatch(convertedRubyCode()),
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
