import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import { GUIStoragePropType } from '../gui-config';
import log from '../lib/log';
import { closeFileMenu } from '../reducers/menus';
import { openLoadingProject, closeLoadingProject, openUrlLoaderModal, closeUrlLoaderModal } from '../reducers/modals';
import {
    LoadingStates,
    getIsLoadingUpload,
    getIsShowingWithoutId,
    onLoadedProject,
    restoreProjectState,
    setProjectId,
} from '../reducers/project-state';
import { setProjectTitle } from '../reducers/project-title';
import intlShape from './intlShape';
import { loadProjectWithChecks } from './project-loader-utils';
import sharedMessages from './shared-messages';
import { enterStuduinoGuard } from './studuino-lesson-guard';
import { askStuduinoLoad, confirmStuduinoProjectLoad } from './studuino-load-guard';
import { UrlLoaderError, fetchProjectInfo, formatLoadError, urlLoaderMessages } from './url-loader';
import { extractScratchProjectId, isValidScratchProjectUrl } from './url-parser';

const SCRATCH_API_PROXY_ENDPOINT = (process.env.SCRATCH_API_PROXY_ENDPOINT || 'https://api.smalruby.app').replace(
    /\/+$/,
    '',
);

// 読みこまないと決めたこと（失敗ではないので、知らせは出さない・#3123）
const STUDUINO_LOAD_CANCELLED = new Error('Loading a Studuino mode project was cancelled');

const URLLoaderHOC = function (WrappedComponent) {
    class URLLoaderComponent extends React.Component {
        constructor(props) {
            super(props);
            bindAll(this, [
                'handleStartSelectingUrlLoad',
                'handleUrlSubmit',
                'loadScratchProjectFromUrl',
                'handleFinishedLoadingUpload',
                'clearLoadingReferences',
                'confirmStuduinoLoad',
            ]);
            this.urlLoaderErrorCallback = null;
            // Synchronous re-entry guard. Instance flag (not React state) because
            // rapid "Open" clicks fire in the same tick, before a setState-based
            // flag would flush, so a state flag cannot stop the double submit that
            // kicked off vm.loadProject() multiple times (#972).
            this.loadInFlight = false;
            // Drives the modal's loading UX (spinner + disabled controls). Mirrors
            // loadInFlight but goes through setState so the modal re-renders.
            this.state = { loading: false };
        }

        componentDidUpdate(prevProps) {
            // A URL load no longer goes through LOADING_VM_FILE_UPLOAD (#3667), so
            // this only reacts to the other loaders' uploads, as before.
            if (this.props.isLoadingUpload && !prevProps.isLoadingUpload && !this.loadInFlight) {
                this.handleFinishedLoadingUpload();
            }
        }

        handleStartSelectingUrlLoad() {
            this.props.openUrlLoaderModal();
            this.props.closeFileMenu();
        }

        handleUrlSubmit(url, errorCallback) {
            const { intl, isShowingWithoutId, projectChanged, userOwnsProject } = this.props;

            // Ignore repeated submits while a load is in flight. The modal also
            // disables its controls, but this guards the programmatic path (e.g.
            // Enter key) so a project is only ever loaded once per request (#972).
            if (this.loadInFlight) {
                return;
            }

            if (!isValidScratchProjectUrl(url)) {
                if (errorCallback) {
                    errorCallback(intl.formatMessage(urlLoaderMessages.invalidUrl));
                }
                return;
            }

            this.projectIdToLoad = extractScratchProjectId(url);
            this.projectUrlToLoad = url;
            this.urlLoaderErrorCallback = errorCallback || null;

            let uploadAllowed = true;
            if (userOwnsProject || (projectChanged && isShowingWithoutId)) {
                // eslint-disable-next-line no-alert
                uploadAllowed = confirm(intl.formatMessage(sharedMessages.replaceProjectWarning));
            }

            if (uploadAllowed) {
                // Mark the load in flight *before* kicking it off so the modal
                // shows its loading state and disables its controls, and so a
                // second submit is rejected by the guard above (#972).
                this.loadInFlight = true;
                this.setState({ loading: true });
                // Keep the modal open during the fetch so that the errorCallback
                // can post the error back into the *same* modal instance on
                // failure. The modal is closed in `loadScratchProjectFromUrl`
                // only after the project has loaded successfully.
                //
                // Start the load here instead of waiting for LOADING_VM_FILE_UPLOAD
                // in componentDidUpdate. SBFileUploaderHOC wraps this HOC in gui.jsx
                // and sees that state first: with no file to read, it cancels the
                // upload in the same update, so this HOC never saw the change and the
                // modal stayed on "Loading..." without fetching anything (#3667).
                this.loadScratchProjectFromUrl(this.projectIdToLoad);
            } else {
                this.props.closeUrlLoaderModal();
                this.projectIdToLoad = null;
                this.projectUrlToLoad = null;
                this.urlLoaderErrorCallback = null;
            }
        }

        handleFinishedLoadingUpload() {
            this.props.cancelFileUpload(this.props.loadingState);
        }

        loadScratchProjectFromUrl(projectId) {
            // Capture the project id we are showing *before* setProjectId() moves
            // it to the target id. If the load fails, loadProjectWithChecks
            // restores the VM to this previous project, so we must restore redux
            // to the same id to keep app state and VM content consistent (#972).
            const previousProjectId = this.props.reduxProjectId;
            this.props.onLoadingStarted();
            this.props.setProjectId(projectId.toString());

            fetchProjectInfo(SCRATCH_API_PROXY_ENDPOINT, projectId)
                .then((data) => {
                    const projectToken = data.project_token;
                    const storage = this.props.storage;
                    storage.setProjectToken?.(projectToken);

                    return storage.scratchStorage.load(
                        storage.scratchStorage.AssetType.Project,
                        projectId,
                        storage.scratchStorage.DataFormat.JSON,
                    );
                })
                .then((projectAsset) => {
                    if (projectAsset) {
                        return this.confirmStuduinoLoad(projectAsset.data).then((load) => {
                            if (!load) throw STUDUINO_LOAD_CANCELLED;
                            return loadProjectWithChecks(this.props.vm, this.props.intl, projectAsset.data);
                        });
                    }
                    throw new UrlLoaderError('Could not find project', 404);
                })
                .then(() => {
                    const projectTitle = `Project ${this.projectIdToLoad}`;
                    this.props.onSetProjectTitle(projectTitle);
                    this.props.onLoadedProject(this.props.loadingState, true, true);
                    // Close the modal only after a successful load.
                    this.props.closeUrlLoaderModal();
                })
                .catch((error) => {
                    if (error === STUDUINO_LOAD_CANCELLED) {
                        // 読みこまない: いまの作品とレッスンはそのまま。VM は変えていないので、redux だけもどす
                        this.props.restorePreviousProjectState(previousProjectId);
                        this.props.closeUrlLoaderModal();
                        return;
                    }
                    log.warn('URL loader error:', error);
                    // vm.loadProject() disposes the current project before it
                    // deserializes, so a failed load empties the runtime.
                    // loadProjectWithChecks has already restored the previous
                    // project into the VM; restore redux to that same project
                    // (id + showing state) instead of leaving the failed target
                    // id in a fatal ERROR / mismatched state, which would make
                    // gui.jsx throw and reset the whole editor (#972).
                    this.props.restorePreviousProjectState(previousProjectId);
                    const message = formatLoadError(error, this.props.intl);
                    if (this.urlLoaderErrorCallback) {
                        // The modal is still mounted (we did not close it on
                        // submit), so the callback can put the error back into
                        // the same modal instance for the user to retry.
                        this.urlLoaderErrorCallback(message);
                    } else {
                        // eslint-disable-next-line no-alert
                        alert(message);
                    }
                })
                .then(() => {
                    this.props.onLoadingFinished();
                    this.clearLoadingReferences();
                });
        }

        /**
         * 計測と制御のコース（通常モード専用）の途中に Studuino モードの作品を開こうとしたら、読みこむ前に聞く
         * （#3123。ファイルからの入口と同じ・lib/studuino-load-guard.js）。コースの外なら作品を読まずにすぐ進める。
         * @param {ArrayBuffer|Uint8Array|string|object} projectData - 読みこもうとしている作品。
         * @returns {Promise<boolean>} 読みこむなら true。
         */
        confirmStuduinoLoad(projectData) {
            return confirmStuduinoProjectLoad({
                courseId: this.props.studuinoLessonCourseId,
                readProjectData: () => projectData,
                ask: (guard) => {
                    // 読みこみ中の画面はダイアログを覆うので、聞くあいだは閉じる
                    this.props.onLoadingFinished();
                    return this.props.onAskStuduinoLoad(guard).then((load) => {
                        if (load) this.props.onLoadingStarted();
                        return load;
                    });
                },
            });
        }

        clearLoadingReferences() {
            this.projectIdToLoad = null;
            this.projectUrlToLoad = null;
            this.urlLoaderErrorCallback = null;
            // Load finished (success closed the modal, failure re-enables it):
            // clear both the re-entry guard and the modal's loading UX (#972).
            this.loadInFlight = false;
            this.setState({ loading: false });
        }

        render() {
            const {
                cancelFileUpload: _cancelFileUpload,
                closeFileMenu: _closeFileMenuProp,
                closeUrlLoaderModal: _closeUrlLoaderModalProp,
                intl: _intl,
                isLoadingUpload: _isLoadingUpload,
                isShowingWithoutId: _isShowingWithoutId,
                loadingState: _loadingState,
                onAskStuduinoLoad: _onAskStuduinoLoad,
                onLoadedProject: _onLoadedProjectProp,
                onLoadingFinished: _onLoadingFinished,
                onLoadingStarted: _onLoadingStarted,
                onSetProjectTitle: _onSetProjectTitle,
                openUrlLoaderModal: _openUrlLoaderModalProp,
                projectChanged: _projectChanged,
                reduxProjectId: _reduxProjectId,
                restorePreviousProjectState: _restorePreviousProjectStateProp,
                setProjectId: _setProjectIdProp,
                studuinoLessonCourseId: _studuinoLessonCourseId,
                userOwnsProject: _userOwnsProject,
                vm,
                onStartSelectingUrlLoad: _onStartSelectingUrlLoadProp,
                ...componentProps
            } = this.props;
            return (
                <React.Fragment>
                    <WrappedComponent
                        onStartSelectingUrlLoad={this.handleStartSelectingUrlLoad}
                        onUrlLoaderSubmit={this.handleUrlSubmit}
                        urlLoaderLoading={this.state.loading}
                        vm={vm}
                        {...componentProps}
                    />
                </React.Fragment>
            );
        }
    }

    URLLoaderComponent.propTypes = {
        canSave: PropTypes.bool,
        cancelFileUpload: PropTypes.func,
        closeFileMenu: PropTypes.func,
        closeUrlLoaderModal: PropTypes.func,
        intl: intlShape.isRequired,
        isLoadingUpload: PropTypes.bool,
        isShowingWithoutId: PropTypes.bool,
        loadingState: PropTypes.oneOf(LoadingStates),
        onAskStuduinoLoad: PropTypes.func,
        onLoadedProject: PropTypes.func,
        onLoadingFinished: PropTypes.func,
        onLoadingStarted: PropTypes.func,
        onSetProjectTitle: PropTypes.func,
        onStartSelectingUrlLoad: PropTypes.func,
        openUrlLoaderModal: PropTypes.func,
        projectChanged: PropTypes.bool,
        reduxProjectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        restorePreviousProjectState: PropTypes.func,
        setProjectId: PropTypes.func,
        storage: GUIStoragePropType,
        studuinoLessonCourseId: PropTypes.string,
        userOwnsProject: PropTypes.bool,
        vm: PropTypes.shape({
            loadProject: PropTypes.func,
            hasMeshV1Project: PropTypes.func,
            runtime: PropTypes.shape({
                storage: PropTypes.shape({}),
            }),
        }),
    };

    const mapStateToProps = (state, ownProps) => {
        const loadingState = state.scratchGui.projectState.loadingState;
        const user = state.session && state.session.session && state.session.session.user;
        return {
            isLoadingUpload: getIsLoadingUpload(loadingState),
            isShowingWithoutId: getIsShowingWithoutId(loadingState),
            loadingState: loadingState,
            projectChanged: state.scratchGui.projectChanged,
            reduxProjectId: state.scratchGui.projectState.projectId,
            storage: state.scratchGui.config.storage,
            // レッスンの状態そのものではなく文字列にして、レッスンが動くたびに描き直さない
            studuinoLessonCourseId: (enterStuduinoGuard(state.scratchGui.lessonMode) || {}).courseId || null,
            userOwnsProject: ownProps.authorUsername && user && ownProps.authorUsername === user.username,
            vm: state.scratchGui.vm,
        };
    };

    const mapDispatchToProps = (dispatch) => ({
        cancelFileUpload: (loadingState) => dispatch(onLoadedProject(loadingState, false, false)),
        closeFileMenu: () => dispatch(closeFileMenu()),
        closeUrlLoaderModal: () => dispatch(closeUrlLoaderModal()),
        onAskStuduinoLoad: (guard) => askStuduinoLoad(dispatch, guard),
        onLoadedProject: (loadingState, canSave, success) =>
            dispatch(onLoadedProject(loadingState, canSave, success)),
        onLoadingFinished: () => {
            dispatch(closeLoadingProject());
            dispatch(closeFileMenu());
        },
        onLoadingStarted: () => dispatch(openLoadingProject()),
        onSetProjectTitle: (title) => dispatch(setProjectTitle(title)),
        openUrlLoaderModal: () => dispatch(openUrlLoaderModal()),
        restorePreviousProjectState: (projectId) => dispatch(restoreProjectState(projectId)),
        setProjectId: (projectId) => dispatch(setProjectId(projectId)),
    });

    const mergeProps = (stateProps, dispatchProps, ownProps) =>
        Object.assign({}, stateProps, dispatchProps, ownProps);

    return injectIntl(connect(mapStateToProps, mapDispatchToProps, mergeProps)(URLLoaderComponent));
};

export { URLLoaderHOC as default };
