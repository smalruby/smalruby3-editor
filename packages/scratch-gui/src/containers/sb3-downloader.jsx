import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
// === Smalruby: Start of ruby to blocks before download ===
import {injectIntl} from 'react-intl';
import intlShape from '../lib/intlShape.js';
// === Smalruby: End of ruby to blocks before download ===
import {connect} from 'react-redux';
import {projectTitleInitialState} from '../reducers/project-title';
import downloadBlob from '../lib/download-blob';

// === Smalruby: Start of ruby to blocks before download ===
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
// === Smalruby: End of ruby to blocks before download ===
// === Smalruby: Start of save to computer file ===
import {saveProjectToComputer} from '../lib/save-project-to-computer';
// === Smalruby: End of save to computer file ===
// === Smalruby: Start of lesson save stop ===
import {stopSaveInLesson} from '../lib/lessons/answer-problems/lesson-save-stop';
// === Smalruby: End of lesson save stop ===

/**
 * Project saver component passes a downloadProject function to its child.
 * It expects this child to be a function with the signature
 *     function (downloadProject, props) {}
 * The component can then be used to attach project saving functionality
 * to any other component:
 *
 * <SB3Downloader>{(downloadProject, props) => (
 *     <MyCoolComponent
 *         onClick={downloadProject}
 *         {...props}
 *     />
 * )}</SB3Downloader>
 */
class SB3Downloader extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'downloadProject'
        ]);
    }
    // === Smalruby: Start of ruby to blocks before download ===
    // Upstream: downloadProject () saves the sb3 and downloads it without converting Ruby.
    // === Smalruby: Start of save to computer file ===
    // Where File System Access works, this asks where to save and connects the file (#3511).
    // With {overwrite: true} (Ctrl+S), it writes to the connected file instead.
    // Callers pass an event or nothing; only a plain options object with overwrite counts.
    async downloadProject (options) {
        // === Smalruby: Start of lesson save stop ===
        // No saving while the time of a practice is measured.
        if (this.props.onStopSaveInLesson()) return;
        // === Smalruby: End of lesson save stop ===
        const overwrite = Boolean(options && options.overwrite === true);
        // === Smalruby: End of save to computer file ===
        const converter = await this.props.targetCodeToBlocks(this.props.intl);
        if (!converter.result) {
            return;
        }
        converter.apply().then(() =>
            // === Smalruby: Start of save to computer file ===
            // Upstream: saveProjectSb3().then(content => { onSaveFinished(); downloadBlob(...) })
            saveProjectToComputer({
                vm: this.props.vm,
                projectFilename: this.props.projectFilename,
                getContent: this.props.saveProjectSb3,
                download: downloadBlob,
                overwrite
            }).then(result => {
                if (result.saved && this.props.onSaveFinished) {
                    this.props.onSaveFinished();
                }
            })
            // === Smalruby: End of save to computer file ===
        )
            .catch(error => {
                // apply() failed and rolled the target's blocks back
                // (issue #710); log instead of an unhandled rejection.
                // eslint-disable-next-line no-console
                console.error('[SB3Downloader] Ruby to blocks apply error:', error);
            });
    }
    // === Smalruby: End of ruby to blocks before download ===
    render () {
        const {
            children
        } = this.props;
        return children(
            this.props.className,
            this.downloadProject
        );
    }
}

const getProjectFilename = (curTitle, defaultTitle) => {
    let filenameTitle = curTitle;
    if (!filenameTitle || filenameTitle.length === 0) {
        filenameTitle = defaultTitle;
    }
    return `${filenameTitle.substring(0, 100)}.sb3`;
};

SB3Downloader.propTypes = {
    children: PropTypes.func,
    className: PropTypes.string,
    // === Smalruby: Start of ruby to blocks before download ===
    intl: intlShape.isRequired,
    // === Smalruby: End of ruby to blocks before download ===
    onSaveFinished: PropTypes.func,
    // === Smalruby: Start of lesson save stop ===
    onStopSaveInLesson: PropTypes.func,
    // === Smalruby: End of lesson save stop ===
    projectFilename: PropTypes.string,
    saveProjectSb3: PropTypes.func,
    // === Smalruby: Start of ruby to blocks before download ===
    targetCodeToBlocks: PropTypes.func,
    // === Smalruby: End of ruby to blocks before download ===
    // === Smalruby: Start of save to computer file ===
    vm: PropTypes.object
    // === Smalruby: End of save to computer file ===
};
SB3Downloader.defaultProps = {
    className: ''
};

const mapStateToProps = state => ({
    saveProjectSb3: state.scratchGui.vm.saveProjectSb3.bind(state.scratchGui.vm),
    projectFilename: getProjectFilename(state.scratchGui.projectTitle, projectTitleInitialState),
    // === Smalruby: Start of save to computer file ===
    vm: state.scratchGui.vm
    // === Smalruby: End of save to computer file ===
});

// === Smalruby: Start of ruby to blocks before download ===
// Upstream: export default connect(mapStateToProps, () => ({}))(SB3Downloader);
export default RubyToBlocksConverterHOC(injectIntl(connect(
    mapStateToProps,
    // === Smalruby: Start of lesson save stop ===
    // Upstream: () => ({}) // omit dispatch prop
    dispatch => ({onStopSaveInLesson: () => stopSaveInLesson(dispatch)})
    // === Smalruby: End of lesson save stop ===
)(SB3Downloader)));
// === Smalruby: End of ruby to blocks before download ===
