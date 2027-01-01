/* eslint-disable no-console */
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import { GOOGLE_DRIVE_ALERT, GOOGLE_DRIVE_ALERT_IDS, showGoogleDriveError } from '../lib/google-drive-alerts';
import googleDriveAPI from '../lib/google-drive-api';
import intlShape from '../lib/intlShape.js';
import log from '../lib/log';
import { loadProjectWithChecks, meshV1MigrationAlert } from '../lib/project-loader-utils';
import { enterStuduinoGuard } from '../lib/studuino-lesson-guard';
import { askStuduinoLoad, confirmStuduinoProjectLoad } from '../lib/studuino-load-guard';
import { closeAlertsWithId, showAlertWithTimeout } from '../reducers/alerts';
import { setGoogleDriveFile } from '../reducers/google-drive-file';
import { closeFileMenu } from '../reducers/menus';
import { openLoadingProject, closeLoadingProject } from '../reducers/modals';
import { setProjectUnchanged } from '../reducers/project-changed';
import { LoadingStates, onLoadedProject } from '../reducers/project-state';
import { setProjectTitle } from '../reducers/project-title';

const messages = defineMessages({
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
                'getProjectTitleFromFilename',
                'loadDownloadedProject',
                'restoreTitleBeforeSelect',
            ]);
            // ファイルを選んでから読みこみが終わるまでだけ、もとの題名が入る
            this.titleBeforeSelect = null;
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

        // A Google Drive load does not go through LOADING_VM_FILE_UPLOAD. That state belongs to
        // SBFileUploaderHOC, so this HOC must not treat it as finished: doing so marked the project
        // as shown before the file was read, which left it "changed" and dropped the previous
        // project id when the file could not be loaded (#3670).

        /**
         * Start Google Drive file selection process
         */
        handleStartSelectingGoogleDrive() {
            // Check if Google Drive is configured
            if (!googleDriveAPI.constructor.isConfigured()) {
                this.props.onShowGoogleDriveAlert(GOOGLE_DRIVE_ALERT.NOT_CONFIGURED);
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
                showGoogleDriveError(error, GOOGLE_DRIVE_ALERT.OPEN_FAILED, this.props.onShowGoogleDriveAlert);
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
                this.restoreTitleBeforeSelect();
                this.props.onCloseLoadingProject();
                this.props.onShowGoogleDriveAlert(
                    result.invalidFile ? GOOGLE_DRIVE_ALERT.INVALID_FILE : GOOGLE_DRIVE_ALERT.DOWNLOAD_FAILED,
                );
                return;
            }

            if (result.selected) {
                // File selected - show loading modal immediately (before download)
                const { fileName } = result;

                // 読みこまない・読みこめないこともある（#3111・#5952）ので、もとの題名を覚えておく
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
                    this.restoreTitleBeforeSelect();
                    this.props.onCloseLoadingProject();
                });
            }
        }

        /**
         * ファイルを選んだときに変えた題名を、もとにもどす（いまの作品が残るとき）。
         * ファイルを選んでいなければ、何もしない。
         */
        restoreTitleBeforeSelect() {
            if (this.titleBeforeSelect === null) return;
            this.props.onSetProjectTitle(this.titleBeforeSelect);
            this.titleBeforeSelect = null;
        }

        /**
         * Load the downloaded project into the VM
         * @param {string} fileId - Google Drive file id
         * @param {string} fileName - File name
         * @param {Uint8Array} content - Project file content
         */
        loadDownloadedProject(fileId, fileName, content) {
            loadProjectWithChecks(this.props.vm, this.props.onMeshV1Checked, content)
                .then(() => {
                    // 作品が替わったので、もとの題名にはもうもどさない
                    this.titleBeforeSelect = null;
                    this.props.onCloseGoogleDriveAlerts();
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
                    this.restoreTitleBeforeSelect();
                    this.props.onCloseLoadingProject();
                    this.props.onShowGoogleDriveAlert(GOOGLE_DRIVE_ALERT.INVALID_FILE);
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

        render() {
            const {
                closeFileMenu: _closeFileMenuProp,
                intl,
                loadingState: _loadingState,
                locale: _locale,
                onCloseGoogleDriveAlerts: _onCloseGoogleDriveAlerts,
                onCloseLoadingProject: _onCloseLoadingProject,
                onLoadingFinished: _onLoadingFinished,
                onAskStuduinoLoad: _onAskStuduinoLoad,
                onLoadingStarted: _onLoadingStarted,
                onMeshV1Checked: _onMeshV1Checked,
                onSetProjectTitle: _onSetProjectTitle,
                onShowGoogleDriveAlert: _onShowGoogleDriveAlert,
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
        loadingState: PropTypes.oneOf(LoadingStates),
        locale: PropTypes.string,
        onAskStuduinoLoad: PropTypes.func,
        onCloseGoogleDriveAlerts: PropTypes.func,
        onCloseLoadingProject: PropTypes.func,
        onLoadingFinished: PropTypes.func,
        onLoadingStarted: PropTypes.func,
        onMeshV1Checked: PropTypes.func,
        onSetGoogleDriveFile: PropTypes.func,
        onSetProjectTitle: PropTypes.func,
        onSetProjectUnchanged: PropTypes.func,
        onShowGoogleDriveAlert: PropTypes.func,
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
        onCloseGoogleDriveAlerts: () => GOOGLE_DRIVE_ALERT_IDS.forEach((id) => dispatch(closeAlertsWithId(id))),
        onCloseLoadingProject: () => dispatch(closeLoadingProject()),
        onLoadingFinished: (loadingState, success) => {
            dispatch(onLoadedProject(loadingState, false, success));
            dispatch(closeLoadingProject());
        },
        onLoadingStarted: () => dispatch(openLoadingProject()),
        onMeshV1Checked: (hasMeshV1) => dispatch(meshV1MigrationAlert(hasMeshV1)),
        onSetGoogleDriveFile: (fileId, fileName, folderId) =>
            dispatch(setGoogleDriveFile(fileId, fileName, folderId)),
        onSetProjectTitle: (title) => dispatch(setProjectTitle(title)),
        onSetProjectUnchanged: () => dispatch(setProjectUnchanged()),
        onShowGoogleDriveAlert: (alertId) => showAlertWithTimeout(dispatch, alertId),
    });

    return injectIntl(connect(mapStateToProps, mapDispatchToProps)(GoogleDriveLoaderComponent));
};

export { GoogleDriveLoaderHOC as default };
