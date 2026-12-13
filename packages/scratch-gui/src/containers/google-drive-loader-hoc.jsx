/* eslint-disable no-console */
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import { alertGoogleAuthError } from '../lib/google-auth-error';
import googleDriveAPI from '../lib/google-drive-api';
import intlShape from '../lib/intlShape.js';
import log from '../lib/log';
import { loadProjectWithChecks } from '../lib/project-loader-utils';
import { enterStuduinoGuard } from '../lib/studuino-lesson-guard';
import { askStuduinoLoad, confirmStuduinoProjectLoad } from '../lib/studuino-load-guard';
import { setGoogleDriveFile } from '../reducers/google-drive-file';
import { closeFileMenu } from '../reducers/menus';
import { openLoadingProject, closeLoadingProject } from '../reducers/modals';
import { setProjectUnchanged } from '../reducers/project-changed';
import { LoadingStates, getIsLoadingUpload, onLoadedProject } from '../reducers/project-state';
import { setProjectTitle } from '../reducers/project-title';

const messages = defineMessages({
    loadError: {
        id: 'gui.googleDriveLoader.loadError',
        defaultMessage: 'Failed to load project from Google Drive.',
        description: 'An error that displays when a Google Drive project file fails to load.',
    },
    authError: {
        id: 'gui.googleDriveLoader.authError',
        defaultMessage: 'Failed to authenticate with Google Drive. Please try again.',
        description: 'An error that displays when Google Drive authentication fails.',
    },
    configError: {
        id: 'gui.googleDriveLoader.configError',
        defaultMessage: 'Google Drive is not configured. Please contact the administrator.',
        description: 'An error that displays when Google Drive API is not configured.',
    },
    pickerTitle: {
        id: 'gui.googleDriveLoader.pickerTitle',
        defaultMessage: 'Select a Scratch 3.0 project (.sb3) from Google Drive',
        description: 'Title for Google Drive file picker dialog.',
    },
});

/**
 * Higher Order Component to provide behavior for loading projects from Google Drive.
 * @param {React.Component} WrappedComponent the component to add Google Drive loading functionality to
 * @returns {React.Component} WrappedComponent with Google Drive loading functionality added
 *
 * <GoogleDriveLoaderHOC>
 *     <WrappedComponent />
 * </GoogleDriveLoaderHOC>
 */
const GoogleDriveLoaderHOC = function (WrappedComponent) {
    class GoogleDriveLoaderComponent extends React.Component {
        constructor(props) {
            super(props);
            bindAll(this, [
                'handleStartSelectingGoogleDrive',
                'handlePickerCallback',
                'handleFinishedLoadingUpload',
                'getProjectTitleFromFilename',
                'loadDownloadedProject',
            ]);
        }

        componentDidMount() {
            // Eagerly initialize Google Drive API on mount so that the user
            // click that opens the picker doesn't have to await script loads
            // and gapi/GIS init. On iOS Safari those awaits consume the user
            // gesture, causing the OAuth popup that GIS opens during
            // tokenClient.requestAccessToken() to be blocked. Pre-initializing
            // means showPicker can call tokenClient.requestAccessToken()
            // synchronously inside the click handler's call stack.
            if (googleDriveAPI.constructor.isConfigured()) {
                googleDriveAPI.initialize().catch((error) => {
                    log.warn('Google Drive API pre-initialization failed; will retry on user click:', error);
                });
            }
        }

        componentDidUpdate(prevProps) {
            if (this.props.isLoadingUpload && !prevProps.isLoadingUpload) {
                this.handleFinishedLoadingUpload();
            }
        }

        /**
         * Start Google Drive file selection process
         */
        handleStartSelectingGoogleDrive() {
            // Check if Google Drive is configured
            if (!googleDriveAPI.constructor.isConfigured()) {
                alert(this.props.intl.formatMessage(messages.configError)); // eslint-disable-line no-alert
                log.warn('Google Drive API is not configured');
                return;
            }

            // Close file menu
            this.props.closeFileMenu();

            // Get localized title
            const title = this.props.intl.formatMessage(messages.pickerTitle);

            // Initialize and show Google Picker
            // Don't show loading modal yet - wait until user selects a file
            googleDriveAPI.showPicker(this.handlePickerCallback, this.props.locale, title).catch((error) => {
                log.error('Failed to show Google Picker:', error);
                if (alertGoogleAuthError(this.props.intl, error)) return;
                alert(this.props.intl.formatMessage(messages.authError)); // eslint-disable-line no-alert
            });
        }

        /**
         * Handle Google Picker callback
         * @param {object} result - Picker result
         */
        handlePickerCallback(result) {
            if (result.cancelled) {
                // User cancelled picker
                this.props.onCloseLoadingProject();
                return;
            }

            if (result.error) {
                // Error occurred
                log.error('Google Drive picker error:', result.error);
                this.props.onCloseLoadingProject();
                alert(result.error); // eslint-disable-line no-alert
                return;
            }

            if (result.selected) {
                // File selected - show loading modal immediately (before download)
                const { fileName } = result;

                // 読みこまないこともある（#3111）ので、もとの題名を覚えておく
                this.titleBeforeSelect = this.props.projectTitle;

                // Update project title
                const projectTitle = this.getProjectTitleFromFilename(fileName);
                this.props.onSetProjectTitle(projectTitle);

                // Show loading modal
                this.props.onLoadingStarted();
                return;
            }

            if (result.success) {
                // File downloaded successfully - load the project
                const { fileId, fileName, fileData } = result;

                // Convert ArrayBuffer to Uint8Array
                const content = new Uint8Array(fileData);

                // 計測と制御のコース（通常モード専用）の途中に Studuino モードの作品なら、読みこむ前に聞く（#3111）。
                // コースの外なら、これまでどおりすぐ読みこむ
                const courseId = this.props.studuinoLessonCourseId;
                if (!courseId) {
                    this.loadDownloadedProject(fileId, fileName, content);
                    return;
                }
                confirmStuduinoProjectLoad({
                    courseId,
                    readProjectData: () => content,
                    ask: (guard) => {
                        // 読みこみ中の画面はダイアログを覆うので、聞くあいだは閉じる
                        this.props.onCloseLoadingProject();
                        return this.props.onAskStuduinoLoad(guard).then((load) => {
                            if (load) this.props.onLoadingStarted();
                            return load;
                        });
                    },
                }).then((load) => {
                    if (load) {
                        this.loadDownloadedProject(fileId, fileName, content);
                        return;
                    }
                    // 読みこまない: 題名をもとにもどす（いまの作品とレッスンはそのまま）
                    if (typeof this.titleBeforeSelect === 'string') {
                        this.props.onSetProjectTitle(this.titleBeforeSelect);
                    }
                    this.props.onCloseLoadingProject();
                });
            }
        }

        /**
         * Load the downloaded project into the VM
         * @param {string} fileId - Google Drive file id
         * @param {string} fileName - File name
         * @param {Uint8Array} content - Project file content
         */
        loadDownloadedProject(fileId, fileName, content) {
            loadProjectWithChecks(this.props.vm, this.props.intl, content)
                .then(() => {
                    // Store Google Drive file metadata for direct save functionality
                    this.props.onSetGoogleDriveFile(fileId, fileName, null);
                    // Mark project as unchanged after loading from Google Drive
                    this.props.onSetProjectUnchanged();
                    this.props.onLoadingFinished(this.props.loadingState, true);
                    this.props.onCloseLoadingProject();
                })
                .catch((error) => {
                    console.error('[GoogleDriveLoader] Project load failed:', {
                        error: error,
                        errorType: typeof error,
                        errorMessage: error && error.message,
                        errorStack: error && error.stack,
                    });
                    log.error('Failed to load project from Google Drive:', error);
                    this.props.onCloseLoadingProject();
                    alert(this.props.intl.formatMessage(messages.loadError)); // eslint-disable-line no-alert
                });
        }

        /**
         * Extract project title from filename
         * @param {string} filename - File name
         * @returns {string} Project title
         */
        getProjectTitleFromFilename(filename) {
            return filename.replace(/\.sb3$/, '');
        }

        /**
         * Handle finished loading upload
         */
        handleFinishedLoadingUpload() {
            this.props.onLoadingFinished(this.props.loadingState, true);
        }

        render() {
            const {
                closeFileMenu: _closeFileMenuProp,
                intl,
                isLoadingUpload: _isLoadingUpload,
                loadingState: _loadingState,
                locale: _locale,
                onCloseLoadingProject: _onCloseLoadingProject,
                onLoadingFinished: _onLoadingFinished,
                onAskStuduinoLoad: _onAskStuduinoLoad,
                onLoadingStarted: _onLoadingStarted,
                onSetProjectTitle: _onSetProjectTitle,
                openUrlLoaderModal: _openUrlLoaderModal,
                projectTitle: _projectTitle,
                studuinoLessonCourseId: _studuinoLessonCourseId,
                vm: _vm,
                ...componentProps
            } = this.props;

            return (
                <WrappedComponent
                    intl={intl}
                    onStartSelectingGoogleDrive={this.handleStartSelectingGoogleDrive}
                    {...componentProps}
                />
            );
        }
    }

    GoogleDriveLoaderComponent.propTypes = {
        closeFileMenu: PropTypes.func,
        intl: intlShape.isRequired,
        isLoadingUpload: PropTypes.bool,
        loadingState: PropTypes.oneOf(LoadingStates),
        locale: PropTypes.string,
        onAskStuduinoLoad: PropTypes.func,
        onCloseLoadingProject: PropTypes.func,
        onLoadingFinished: PropTypes.func,
        onLoadingStarted: PropTypes.func,
        onSetGoogleDriveFile: PropTypes.func,
        onSetProjectTitle: PropTypes.func,
        onSetProjectUnchanged: PropTypes.func,
        openUrlLoaderModal: PropTypes.func,
        projectTitle: PropTypes.string,
        // 開いている通常モード専用のコースの id（#3111。無ければ null）
        studuinoLessonCourseId: PropTypes.string,
        vm: PropTypes.shape({
            loadProject: PropTypes.func,
            hasMeshV1Project: PropTypes.func,
        }),
    };

    const mapStateToProps = (state) => ({
        isLoadingUpload: getIsLoadingUpload(state.scratchGui.projectState.loadingState),
        loadingState: state.scratchGui.projectState.loadingState,
        locale: state.locales.locale,
        projectTitle: state.scratchGui.projectTitle,
        // lessonMode をそのまま渡さず文字列にする（レッスンが変わるたびに描き直さない）
        studuinoLessonCourseId: (enterStuduinoGuard(state.scratchGui.lessonMode) || {}).courseId || null,
        vm: state.scratchGui.vm,
    });

    const mapDispatchToProps = (dispatch) => ({
        closeFileMenu: () => dispatch(closeFileMenu()),
        onAskStuduinoLoad: (guard) => askStuduinoLoad(dispatch, guard),
        onCloseLoadingProject: () => dispatch(closeLoadingProject()),
        onLoadingFinished: (loadingState, success) => {
            dispatch(onLoadedProject(loadingState, false, success));
            dispatch(closeLoadingProject());
        },
        onLoadingStarted: () => dispatch(openLoadingProject()),
        onSetGoogleDriveFile: (fileId, fileName, folderId) =>
            dispatch(setGoogleDriveFile(fileId, fileName, folderId)),
        onSetProjectTitle: (title) => dispatch(setProjectTitle(title)),
        onSetProjectUnchanged: () => dispatch(setProjectUnchanged()),
    });

    return injectIntl(connect(mapStateToProps, mapDispatchToProps)(GoogleDriveLoaderComponent));
};

export { GoogleDriveLoaderHOC as default };
