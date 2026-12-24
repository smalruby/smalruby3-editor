import bindAll from 'lodash.bindall';
import React from 'react';
import PropTypes from 'prop-types';
import {defineMessages, injectIntl} from 'react-intl';
import intlShape from './intlShape';
import {connect} from 'react-redux';
import log from '../lib/log';
import sharedMessages from './shared-messages';
// === Smalruby: Start of load project with checks ===
import {loadProjectWithChecks, meshV1MigrationAlert} from './project-loader-utils';
// === Smalruby: End of load project with checks ===

import {
    LoadingStates,
    getIsLoadingUpload,
    getIsShowingWithoutId,
    onLoadedProject,
    requestProjectUpload
} from '../reducers/project-state';
import {setProjectTitle} from '../reducers/project-title';
import {
    openLoadingProject,
    closeLoadingProject
} from '../reducers/modals';
import {
    closeFileMenu
} from '../reducers/menus';
// === Smalruby: Start of clear Google Drive state on file upload ===
import {clearGoogleDriveFile} from '../reducers/google-drive-file';
// === Smalruby: End of clear Google Drive state on file upload ===
import {getProjectTitleFromFilename} from './sb-file-uploader-utils';
// === Smalruby: Start of studuino lesson load guard ===
import {enterStuduinoGuard} from './studuino-lesson-guard';
import {askStuduinoLoad, confirmStuduinoProjectLoad, readFileAsArrayBuffer} from './studuino-load-guard';
// === Smalruby: End of studuino lesson load guard ===
// === Smalruby: Start of open computer file ===
import {openComputerFile} from './open-computer-file';
import {getSaveTargetController} from './save-target';
import {closeAlertWithId, showStandardAlert} from '../reducers/alerts';
// === Smalruby: End of open computer file ===

// === Smalruby: Start of shared file upload owner ===
// The small screen puts the drawer (mobile-drawer.jsx), with its own SBFileUploaderHOC, beside the
// <GUI> that has one too. Both see LOADING_VM_FILE_UPLOAD. Only the instance that requested the upload
// handles it; the other has no file to read and must not cancel it (#3670).
let fileUploadOwner = null;
// === Smalruby: End of shared file upload owner ===

const messages = defineMessages({
    loadError: {
        id: 'gui.projectLoader.loadError',
        defaultMessage: 'The project file that was selected failed to load.',
        description: 'An error that displays when a local project file fails to load.'
    }
});

/**
 * Higher Order Component to provide behavior for loading local project files into editor.
 * @param {React.Component} WrappedComponent the component to add project file loading functionality to
 * @returns {React.Component} WrappedComponent with project file loading functionality added
 *
 * <SBFileUploaderHOC>
 *     <WrappedComponent />
 * </SBFileUploaderHOC>
 */
const SBFileUploaderHOC = function (WrappedComponent) {
    class SBFileUploaderComponent extends React.Component {
        constructor (props) {
            super(props);
            bindAll(this, [
                'createFileObjects',
                'handleFinishedLoadingUpload',
                'handleStartSelectingFileUpload',
                'handleChange',
                // === Smalruby: Start of studuino lesson load guard ===
                'uploadUnlessStuduinoGuarded',
                // === Smalruby: End of studuino lesson load guard ===
                // === Smalruby: Start of open computer file ===
                'handlePickedComputerFile',
                // === Smalruby: End of open computer file ===
                'onload',
                'removeFileObjects'
            ]);
        }
        componentDidUpdate (prevProps) {
            if (this.props.isLoadingUpload && !prevProps.isLoadingUpload) {
                this.handleFinishedLoadingUpload(); // cue step 5 below
            }
        }
        componentWillUnmount () {
            this.removeFileObjects();
        }
        // step 1: this is where the upload process begins
        handleStartSelectingFileUpload () {
            // === Smalruby: Start of open computer file ===
            // Where File System Access works, open the file with showOpenFilePicker and keep the
            // file to save back to it (#3511). Otherwise (and in test mode) use the <input> below.
            if (!this.props.isTest && openComputerFile({
                onPicked: this.handlePickedComputerFile,
                onFallback: this.createFileObjects,
                onRetry: this.props.onAskToOpenAgain,
                onCloseRetry: this.props.onCloseAskToOpenAgain
            })) {
                return;
            }
            // === Smalruby: End of open computer file ===
            this.createFileObjects(); // go to step 2
        }
        // === Smalruby: Start of open computer file ===
        // The file was picked with showOpenFilePicker: go on from step 3 as if the <input> changed.
        // handle is null for .sb/.sb2 files, which are opened but not connected (A9).
        handlePickedComputerFile (file, handle, writePermission) {
            this.removeFileObjects();
            this.fileReader = new FileReader();
            this.fileReader.onload = this.onload;
            this.fileHandle = handle;
            this.fileWritePermission = writePermission;
            this.handleChange({target: {files: [file]}});
        }
        // === Smalruby: End of open computer file ===
        // step 2: create a FileReader and an <input> element, and issue a
        // pseudo-click to it. That will open the file chooser dialog.
        createFileObjects () {
            // redo step 7, in case it got skipped last time and its objects are
            // still in memory
            this.removeFileObjects();
            // create fileReader
            this.fileReader = new FileReader();
            this.fileReader.onload = this.onload;
            // create <input> element and add it to DOM
            this.inputElement = document.createElement('input');
            this.inputElement.accept = '.sb,.sb2,.sb3';
            this.inputElement.style = 'display: none;';
            this.inputElement.type = 'file';
            this.inputElement.onchange = this.handleChange; // connects to step 3
            document.body.appendChild(this.inputElement);
            // simulate a click to open file chooser dialog
            // === Smalruby: Start of skip file dialog in test mode ===
            // Upstream: this.inputElement.click();
            if (!this.props.isTest) {
                this.inputElement.click();
            }
            // === Smalruby: End of skip file dialog in test mode ===
        }
        // step 3: user has picked a file using the file chooser dialog.
        // We don't actually load the file here, we only decide whether to do so.
        handleChange (e) {
            const {
                intl,
                isShowingWithoutId,
                loadingState,
                projectChanged,
                userOwnsProject
            } = this.props;
            const thisFileInput = e.target;
            if (thisFileInput.files) { // Don't attempt to load if no file was selected
                this.fileToUpload = thisFileInput.files[0];

                // If user owns the project, or user has changed the project,
                // we must confirm with the user that they really intend to
                // replace it. (If they don't own the project and haven't
                // changed it, no need to confirm.)
                let uploadAllowed = true;
                if (userOwnsProject || (projectChanged && isShowingWithoutId)) {
                    uploadAllowed = confirm( // eslint-disable-line no-alert
                        intl.formatMessage(sharedMessages.replaceProjectWarning)
                    );
                }
                if (uploadAllowed) {
                    // === Smalruby: Start of studuino lesson load guard ===
                    // Upstream: the two calls below ran here directly
                    this.uploadUnlessStuduinoGuarded(() => {
                    // === Smalruby: End of studuino lesson load guard ===
                        // === Smalruby: Start of clear Google Drive state on file upload ===
                        this.props.clearGoogleDriveFile();
                        // === Smalruby: End of clear Google Drive state on file upload ===
                        // === Smalruby: Start of shared file upload owner ===
                        fileUploadOwner = this;
                        // === Smalruby: End of shared file upload owner ===
                        // cues step 4
                        this.props.requestProjectUpload(loadingState);
                    // === Smalruby: Start of studuino lesson load guard ===
                    });
                    // === Smalruby: End of studuino lesson load guard ===
                } else {
                    // skips ahead to step 7
                    this.removeFileObjects();
                }
                this.props.closeFileMenu();
            }
        }
        // === Smalruby: Start of studuino lesson load guard ===
        // During a course for the normal mode, a Studuino mode project asks to end the lesson before it
        // replaces the project (#3111). This runs after the replace confirmation, so cancelling either
        // leaves the project, the lesson and the Google Drive file as they are. Outside the course,
        // upload runs synchronously as before.
        uploadUnlessStuduinoGuarded (upload) {
            const courseId = this.props.studuinoLessonCourseId;
            if (!courseId) {
                upload();
                return;
            }
            const file = this.fileToUpload;
            confirmStuduinoProjectLoad({
                courseId,
                readProjectData: () => readFileAsArrayBuffer(file),
                ask: this.props.onAskStuduinoLoad
            }).then(load => {
                if (load) {
                    upload();
                } else {
                    // skips ahead to step 7
                    this.removeFileObjects();
                }
            });
        }
        // === Smalruby: End of studuino lesson load guard ===
        // step 4 is below, in mapDispatchToProps

        // step 5: called from componentDidUpdate when project state shows
        // that project data has finished "uploading" into the browser
        handleFinishedLoadingUpload () {
            // === Smalruby: Start of shared file upload owner ===
            if (fileUploadOwner && fileUploadOwner !== this) return;
            // === Smalruby: End of shared file upload owner ===
            if (this.fileToUpload && this.fileReader) {
                // begin to read data from the file. When finished,
                // cues step 6 using the reader's onload callback
                this.fileReader.readAsArrayBuffer(this.fileToUpload);
            } else {
                this.props.cancelFileUpload(this.props.loadingState);
                // skip ahead to step 7
                this.removeFileObjects();
            }
        }
        // step 6: attached as a handler on our FileReader object; called when
        // file upload raw data is available in the reader
        onload () {
            if (this.fileReader) {
                this.props.onLoadingStarted();
                const filename = this.fileToUpload && this.fileToUpload.name;
                let loadingSuccess = false;
                // === Smalruby: Start of open computer file ===
                // Claim this load before the VM replaces the project, so the opened file is connected
                // only when this load is the one that replaced it (docs/computer-file/README.md)
                const fileHandle = this.fileHandle;
                const fileWritePermission = this.fileWritePermission;
                // The time of the opened file: autosave does not write when it changed elsewhere (#3512)
                const fileLastModified = this.fileToUpload && this.fileToUpload.lastModified;
                const saveTarget = fileHandle ? getSaveTargetController(this.props.vm) : null;
                const loadTicket = saveTarget ? saveTarget.claimLoad() : null;
                // === Smalruby: End of open computer file ===

                // === Smalruby: Start of load project with checks ===
                // Upstream: this.props.vm.loadProject(this.fileReader.result)
                loadProjectWithChecks(
                    this.props.vm,
                    this.props.onMeshV1Checked,
                    this.fileReader.result
                )
                // === Smalruby: End of load project with checks ===
                    .then(() => {
                        if (filename) {
                            const uploadedProjectTitle = getProjectTitleFromFilename(filename);
                            this.props.onSetProjectTitle(uploadedProjectTitle);
                        }
                        // === Smalruby: Start of open computer file ===
                        if (loadTicket) {
                            saveTarget.connectLoadedComputerFile(
                                loadTicket, fileHandle, filename, fileWritePermission, fileLastModified);
                        }
                        // === Smalruby: End of open computer file ===
                        loadingSuccess = true;
                    })
                    .catch(error => {
                        log.warn(error);
                        alert(this.props.intl.formatMessage(messages.loadError)); // eslint-disable-line no-alert
                    })
                    .then(() => {
                        this.props.onLoadingFinished(this.props.loadingState, loadingSuccess);
                        // go back to step 7: whether project loading succeeded
                        // or failed, reset file objects
                        this.removeFileObjects();
                    });
            }
        }
        // step 7: remove the <input> element from the DOM and clear reader and
        // fileToUpload reference, so those objects can be garbage collected
        removeFileObjects () {
            if (this.inputElement) {
                this.inputElement.value = null;
                document.body.removeChild(this.inputElement);
            }
            this.inputElement = null;
            this.fileReader = null;
            this.fileToUpload = null;
            // === Smalruby: Start of open computer file ===
            this.fileHandle = null;
            this.fileWritePermission = null;
            // === Smalruby: End of open computer file ===
            // === Smalruby: Start of shared file upload owner ===
            if (fileUploadOwner === this) fileUploadOwner = null;
            // === Smalruby: End of shared file upload owner ===
        }
        render () {
            const {

                cancelFileUpload,
                // === Smalruby: Start of clear Google Drive state on file upload ===
                clearGoogleDriveFile: clearGoogleDriveFileProp,
                // === Smalruby: End of clear Google Drive state on file upload ===
                closeFileMenu: closeFileMenuProp,
                isLoadingUpload,
                isShowingWithoutId,
                loadingState,
                // === Smalruby: Start of studuino lesson load guard ===
                onAskStuduinoLoad,
                studuinoLessonCourseId,
                // === Smalruby: End of studuino lesson load guard ===
                onLoadingFinished,
                onLoadingStarted,
                // === Smalruby: Start of open computer file ===
                onAskToOpenAgain,
                onCloseAskToOpenAgain,
                // === Smalruby: End of open computer file ===
                // === Smalruby: Start of load project with checks ===
                onMeshV1Checked,
                // === Smalruby: End of load project with checks ===
                onSetProjectTitle,
                projectChanged,
                requestProjectUpload: requestProjectUploadProp,


                // Intentionally propagating this one as well, since it's used in MenuBar
                // userOwnsProject,

                ...componentProps
            } = this.props;
            return (
                <React.Fragment>
                    <WrappedComponent
                        onStartSelectingFileUpload={this.handleStartSelectingFileUpload}
                        {...componentProps}
                    />
                </React.Fragment>
            );
        }
    }

    SBFileUploaderComponent.propTypes = {
        canSave: PropTypes.bool,
        cancelFileUpload: PropTypes.func,
        // === Smalruby: Start of studuino lesson load guard ===
        onAskStuduinoLoad: PropTypes.func,
        studuinoLessonCourseId: PropTypes.string,
        // === Smalruby: End of studuino lesson load guard ===
        // === Smalruby: Start of clear Google Drive state on file upload ===
        clearGoogleDriveFile: PropTypes.func,
        // === Smalruby: End of clear Google Drive state on file upload ===
        closeFileMenu: PropTypes.func,
        intl: intlShape.isRequired,
        isLoadingUpload: PropTypes.bool,
        isShowingWithoutId: PropTypes.bool,
        // === Smalruby: Start of skip file dialog in test mode ===
        isTest: PropTypes.bool,
        // === Smalruby: End of skip file dialog in test mode ===
        loadingState: PropTypes.oneOf(LoadingStates),
        onLoadingFinished: PropTypes.func,
        onLoadingStarted: PropTypes.func,
        // === Smalruby: Start of open computer file ===
        onAskToOpenAgain: PropTypes.func,
        onCloseAskToOpenAgain: PropTypes.func,
        // === Smalruby: End of open computer file ===
        // === Smalruby: Start of load project with checks ===
        onMeshV1Checked: PropTypes.func,
        // === Smalruby: End of load project with checks ===
        onSetProjectTitle: PropTypes.func,
        projectChanged: PropTypes.bool,
        requestProjectUpload: PropTypes.func,
        userOwnsProject: PropTypes.bool,
        vm: PropTypes.shape({
            loadProject: PropTypes.func,
            // === Smalruby: Start of load project with checks ===
            hasMeshV1Project: PropTypes.func
            // === Smalruby: End of load project with checks ===
        })
    };
    const mapStateToProps = (state, ownProps) => {
        const loadingState = state.scratchGui.projectState.loadingState;
        const user = state.session && state.session.session && state.session.session.user;
        return {
            isLoadingUpload: getIsLoadingUpload(loadingState),
            isShowingWithoutId: getIsShowingWithoutId(loadingState),
            // === Smalruby: Start of skip file dialog in test mode ===
            isTest: state.scratchGui.test.isTest,
            // === Smalruby: End of skip file dialog in test mode ===
            loadingState: loadingState,
            projectChanged: state.scratchGui.projectChanged,
            // === Smalruby: Start of studuino lesson load guard ===
            // A string, not the lesson state, so this does not render again on every lesson change
            studuinoLessonCourseId: (enterStuduinoGuard(state.scratchGui.lessonMode) || {}).courseId || null,
            // === Smalruby: End of studuino lesson load guard ===
            userOwnsProject: ownProps.userOwnsProject ?? (
                ownProps.authorUsername && user &&
                    (ownProps.authorUsername === user.username)
            ),
            vm: state.scratchGui.vm
        };
    };
    const mapDispatchToProps = (dispatch, ownProps) => ({
        cancelFileUpload: loadingState => dispatch(onLoadedProject(loadingState, false, false)),
        // === Smalruby: Start of clear Google Drive state on file upload ===
        clearGoogleDriveFile: () => dispatch(clearGoogleDriveFile()),
        // === Smalruby: End of clear Google Drive state on file upload ===
        closeFileMenu: () => dispatch(closeFileMenu()),
        // === Smalruby: Start of studuino lesson load guard ===
        onAskStuduinoLoad: guard => askStuduinoLoad(dispatch, guard),
        // === Smalruby: End of studuino lesson load guard ===
        // === Smalruby: Start of open computer file ===
        // The file chooser could not be shown after the picker was blocked or failed (#3548)
        onAskToOpenAgain: () => dispatch(showStandardAlert('computerFileOpenRetry')),
        onCloseAskToOpenAgain: () => dispatch(closeAlertWithId('computerFileOpenRetry')),
        // === Smalruby: End of open computer file ===
        // transition project state from loading to regular, and close
        // loading screen and file menu
        onLoadingFinished: (loadingState, success) => {
            dispatch(onLoadedProject(loadingState, ownProps.canSave, success));
            dispatch(closeLoadingProject());
            dispatch(closeFileMenu());
        },
        // show project loading screen
        onLoadingStarted: () => dispatch(openLoadingProject()),
        // === Smalruby: Start of load project with checks ===
        onMeshV1Checked: hasMeshV1 => dispatch(meshV1MigrationAlert(hasMeshV1)),
        // === Smalruby: End of load project with checks ===
        onSetProjectTitle: title => dispatch(setProjectTitle(title)),
        // step 4: transition the project state so we're ready to handle the new
        // project data. When this is done, the project state transition will be
        // noticed by componentDidUpdate()
        requestProjectUpload: loadingState => dispatch(requestProjectUpload(loadingState))
    });
    // Allow incoming props to override redux-provided props. Used to mock in tests.
    const mergeProps = (stateProps, dispatchProps, ownProps) => Object.assign(
        {}, stateProps, dispatchProps, ownProps
    );
    return injectIntl(connect(
        mapStateToProps,
        mapDispatchToProps,
        mergeProps
    )(SBFileUploaderComponent));
};

export {
    SBFileUploaderHOC as default
};
