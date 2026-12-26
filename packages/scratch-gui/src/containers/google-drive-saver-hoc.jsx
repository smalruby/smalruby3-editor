/* eslint-disable no-console */
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import analytics from '../lib/analytics';
import { googleAuthErrorKind } from '../lib/google-auth-error';
import { GOOGLE_DRIVE_ALERT, GOOGLE_DRIVE_SAVE_ALERT_IDS, showGoogleDriveError } from '../lib/google-drive-alerts';
import googleDriveAPI from '../lib/google-drive-api';
import intlShape from '../lib/intlShape.js';
import log from '../lib/log';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import { getSaveTargetController } from '../lib/save-target';
import { closeAlertsWithId, showAlertWithTimeout } from '../reducers/alerts';
import { setGoogleDriveFile } from '../reducers/google-drive-file';
import { closeFileMenu } from '../reducers/menus';
import { setProjectUnchanged } from '../reducers/project-changed';
import { projectTitleInitialState, setProjectTitle } from '../reducers/project-title';

/**
 * Higher Order Component to provide behavior for saving projects to Google Drive.
 * The mobile screen draws two of these at once: the MenuBar (hidden by CSS) and
 * the MobileDrawer. Only the one made for the current screen auto-saves, so the
 * same file is not written twice (#3827).
 * @param {React.Component} WrappedComponent the component to add Google Drive saving functionality to
 * @param {object} [options] - Options.
 * @param {boolean} [options.forMobileGui] - True when the component belongs to the mobile screen (MobileGui).
 * @returns {React.Component} WrappedComponent with Google Drive saving functionality added
 *
 * <GoogleDriveSaverHOC>
 *     <WrappedComponent />
 * </GoogleDriveSaverHOC>
 */
const GoogleDriveSaverHOC = function (WrappedComponent, { forMobileGui = false } = {}) {
    class GoogleDriveSaverComponent extends React.Component {
        constructor(props) {
            super(props);
            bindAll(this, [
                'handleStartSavingToGoogleDrive',
                'handleSaveToGoogleDrive',
                'handleSaveDirectlyToGoogleDrive',
                'handleCancelGoogleDriveSave',
                'getProjectFilename',
                'ownsAutoSave',
                'scheduleAutoSave',
                'clearAutoSaveTimeout',
                'tryToAutoSave',
                'performSaveToGoogleDrive',
                'markChanges',
                'savedAllChanges',
                'projectReplacedSince',
                'resumeAutoSave',
            ]);
            this.state = {
                showSaveDialog: false,
                saveStatus: 'idle', // 'idle' | 'saving' | 'saved'
                saveDirectStatus: 'idle', // 'idle' | 'saving' | 'saved' | 'auth_error'
                autoSaveTimeoutId: null,
            };
            this.autoSaveIntervalSecs = 30; // Auto-save interval: 30 seconds
            // DEBUG: Counter for simulating auth errors (0 = disabled, >0 = number of errors to simulate)
            this.simulateAuthErrorCount = 0;
        }

        componentDidUpdate(prevProps) {
            // Schedule auto-save when project changes. Changing between the
            // mobile and desktop screens makes the GUI again and drops the
            // waiting timer, so the new owner takes over the unsaved change (#3827).
            const becameOwner = this.ownsAutoSave() && !this.ownsAutoSave(prevProps);
            if (this.props.projectChanged && (!prevProps.projectChanged || becameOwner)) {
                this.scheduleAutoSave();
            }
        }

        componentWillUnmount() {
            // Clear auto-save timeout when component unmounts
            this.clearAutoSaveTimeout();
        }

        /**
         * Get project filename from title
         * @returns {string} Filename with .sb3 extension
         */
        getProjectFilename() {
            let filenameTitle = this.props.projectTitle;
            if (!filenameTitle || filenameTitle.length === 0) {
                filenameTitle = projectTitleInitialState;
            }
            return `${filenameTitle.substring(0, 100)}.sb3`;
        }

        /**
         * Clear auto-save timeout
         */
        clearAutoSaveTimeout() {
            if (this.state.autoSaveTimeoutId !== null) {
                clearTimeout(this.state.autoSaveTimeoutId);
                this.setState({ autoSaveTimeoutId: null });
            }
        }

        /**
         * Take a mark of the changes counted so far, just before the project
         * data is made (#3754).
         * @returns {?object} The mark, or null when changes are not counted.
         */
        markChanges() {
            const controller = getSaveTargetController(this.props.vm);
            return controller ? controller.changeMark() : null;
        }

        /**
         * Whether the saved data holds every change: nothing changed after
         * the mark was taken. A change made while uploading is not in the
         * data, so the project must stay changed (#3754).
         * @param {?object} mark - The mark from markChanges.
         * @returns {boolean} True when no change was made after the mark.
         */
        savedAllChanges(mark) {
            if (!mark) return true;
            const controller = getSaveTargetController(this.props.vm);
            return !controller || !controller.changedSince(mark);
        }

        /**
         * Whether another project was loaded after the mark was taken. The
         * saved data then holds the project shown before it (#3754).
         * @param {?object} mark - The mark from markChanges.
         * @returns {boolean} True when the project was replaced after the mark.
         */
        projectReplacedSince(mark) {
            if (!mark) return false;
            const controller = getSaveTargetController(this.props.vm);
            return Boolean(controller) && controller.replacedSince(mark);
        }

        /**
         * Schedule the auto-save again after a save that left changes unsaved.
         * Auto-save is scheduled only when projectChanged turns false -> true,
         * so a change kept through a save would otherwise wait for the next edit.
         */
        resumeAutoSave() {
            if (this.props.projectChanged) this.scheduleAutoSave();
        }

        /**
         * Tell the user about a failed save.
         * @param {*} error - The thrown value.
         */
        showSaveError(error) {
            showGoogleDriveError(error, GOOGLE_DRIVE_ALERT.SAVE_FAILED, this.props.onShowGoogleDriveAlert);
        }

        /**
         * Perform save to Google Drive and update UI
         * @param {string} fileId - Google Drive file ID
         * @param {string} fileName - File name
         * @returns {Promise<void>} Promise that resolves when save is complete
         */
        async performSaveToGoogleDrive(fileId, fileName) {
            // Generate project data
            const mark = this.markChanges();
            const content = await this.props.saveProjectSb3();

            // Update existing file in Google Drive
            await googleDriveAPI.updateFile(fileId, fileName, content);
            this.props.onCloseGoogleDriveSaveAlerts();

            // Mark project as unchanged after successful save, unless it was
            // changed while uploading (#3754)
            if (this.savedAllChanges(mark)) this.props.onSetProjectUnchanged();

            // Set status to saved; auto-save the changes made while uploading
            this.setState({ saveDirectStatus: 'saved' }, this.resumeAutoSave);

            try {
                analytics.event({
                    category: 'google_drive',
                    action: 'save',
                    label: 'overwrite',
                });
            } catch (_e) {
                // Swallow analytics failures so the editor never breaks.
            }

            // Reset status to idle after 3 seconds
            setTimeout(() => {
                this.setState({ saveDirectStatus: 'idle' });
            }, 3000);
        }

        /**
         * Whether this component is the one that auto-saves on the current
         * screen (#3827).
         * @param {object} [props] - The props to look at (the current ones by default).
         * @returns {boolean} True when this component auto-saves.
         */
        ownsAutoSave(props = this.props) {
            return Boolean(props.mobileGui) === forMobileGui;
        }

        /**
         * Schedule auto-save after interval
         */
        scheduleAutoSave() {
            // Only auto-save if file is from Google Drive and not already saving
            const isGoogleDriveFile = this.props.googleDriveFile && this.props.googleDriveFile.isGoogleDriveFile;
            if (
                this.ownsAutoSave() &&
                isGoogleDriveFile &&
                this.state.autoSaveTimeoutId === null &&
                this.state.saveDirectStatus !== 'saving' &&
                this.state.saveStatus !== 'saving'
            ) {
                const timeoutId = setTimeout(this.tryToAutoSave, this.autoSaveIntervalSecs * 1000);
                this.setState({ autoSaveTimeoutId: timeoutId });
            }
        }

        /**
         * Try to auto-save if conditions are met
         */
        tryToAutoSave() {
            // The timer has fired, so free its slot even when there is nothing
            // to save (e.g. a copy was saved meanwhile). Otherwise the stale id
            // blocks scheduleAutoSave for every later edit (#3744).
            this.setState({ autoSaveTimeoutId: null });
            // While a copy is saved, googleDriveFile still points to the
            // original file. The copy schedules the auto-save again when it
            // ends with changes left (#3754).
            if (this.state.saveStatus === 'saving') return;
            const isGoogleDriveFile = this.props.googleDriveFile && this.props.googleDriveFile.isGoogleDriveFile;
            if (this.props.projectChanged && isGoogleDriveFile) {
                this.handleSaveDirectlyToGoogleDrive(false); // Auto-save: don't show auth dialog
            }
        }

        /**
         * Start Google Drive save process
         */
        handleStartSavingToGoogleDrive() {
            // Check if Google Drive is configured
            if (!googleDriveAPI.constructor.isConfigured()) {
                this.props.onShowGoogleDriveAlert(GOOGLE_DRIVE_ALERT.NOT_CONFIGURED);
                log.warn('Google Drive API is not configured');
                return;
            }

            // Close file menu
            this.props.closeFileMenu();

            // Show save dialog
            this.setState({ showSaveDialog: true });
        }

        /**
         * Handle save directly to current Google Drive file (without dialog)
         * @param {boolean} isUserInitiated - True if user explicitly clicked save button, false for auto-save
         */
        async handleSaveDirectlyToGoogleDrive(isUserInitiated = true) {
            // Check if Google Drive file info exists
            if (!this.props.googleDriveFile || !this.props.googleDriveFile.isGoogleDriveFile) {
                log.warn('No Google Drive file info available for direct save');
                return;
            }

            // Check if Google Drive is configured
            if (!googleDriveAPI.constructor.isConfigured()) {
                this.props.onShowGoogleDriveAlert(GOOGLE_DRIVE_ALERT.NOT_CONFIGURED);
                log.warn('Google Drive API is not configured');
                return;
            }

            const { fileId, fileName } = this.props.googleDriveFile;

            // Close file menu if open
            this.props.closeFileMenu();

            // Clear auto-save timeout before saving
            this.clearAutoSaveTimeout();

            // Set status to saving
            this.setState({ saveDirectStatus: 'saving' });

            try {
                // DEBUG: Simulate authentication error for testing
                if (this.simulateAuthErrorCount > 0) {
                    this.simulateAuthErrorCount--;
                    console.warn(`[DEBUG] Simulating auth error (remaining: ${this.simulateAuthErrorCount})`);
                    const simulatedError = new Error('Simulated authentication error for testing');
                    simulatedError.status = 401;
                    throw simulatedError;
                }

                // Convert Ruby code to blocks
                const converter = await this.props.targetCodeToBlocks(this.props.intl);
                if (!converter.result) {
                    this.setState({ saveDirectStatus: 'idle' });
                    return;
                }

                await converter.apply();

                // Save to Google Drive and update UI
                await this.performSaveToGoogleDrive(fileId, fileName);
            } catch (error) {
                console.error('[GoogleDriveSaver] Direct save failed:', error);
                log.error('Failed to save project to Google Drive:', error);

                // The Google sign-in itself failed: asking for a token again
                // would fail the same way, so say what to do instead (#3456).
                // Auto-save stays quiet and shows the auth error status.
                if (googleAuthErrorKind(error)) {
                    if (isUserInitiated) {
                        this.setState({ saveDirectStatus: 'idle' });
                        this.showSaveError(error);
                    } else {
                        this.setState({ saveDirectStatus: 'auth_error' });
                    }
                    return;
                }

                // Check if error is authentication related
                const isAuthError =
                    (error && error.status === 401) ||
                    (error &&
                        error.message &&
                        (error.message.toLowerCase().includes('auth') ||
                            error.message.toLowerCase().includes('unauthorized')));

                if (isAuthError) {
                    if (isUserInitiated) {
                        // User clicked save button - attempt re-authentication
                        try {
                            // Request new access token (will show OAuth dialog)
                            await googleDriveAPI.requestAccessToken();

                            // Re-authentication successful - retry save
                            await this.performSaveToGoogleDrive(fileId, fileName);
                        } catch (reAuthError) {
                            console.error('[GoogleDriveSaver] Re-authentication or retry save failed:', reAuthError);
                            log.error('Failed to re-authenticate or save:', reAuthError);
                            this.setState({ saveDirectStatus: 'idle' });
                            this.showSaveError(reAuthError);
                        }
                    } else {
                        // Auto-save - don't show auth dialog, just set auth error status
                        this.setState({ saveDirectStatus: 'auth_error' });
                    }
                } else {
                    // Regular error - show the alert and reset to idle
                    this.setState({ saveDirectStatus: 'idle' });
                    this.showSaveError(error);
                }
            }
        }

        /**
         * Handle cancel Google Drive save dialog
         */
        handleCancelGoogleDriveSave() {
            this.setState({ showSaveDialog: false });
        }

        /**
         * Handle save to Google Drive
         * @param {string} filename - File name
         * @param {string} folderId - Google Drive folder ID (null for My Drive root)
         */
        async handleSaveToGoogleDrive(filename, folderId) {
            // A pending auto-save would overwrite the original file while the
            // copy is uploaded (#3754). The copy resumes it when it ends.
            this.clearAutoSaveTimeout();

            // Close dialog and set status to saving
            this.setState({ showSaveDialog: false, saveStatus: 'saving' });

            try {
                // Convert Ruby code to blocks
                const converter = await this.props.targetCodeToBlocks(this.props.intl);
                if (!converter.result) {
                    this.setState({ saveStatus: 'idle' }, this.resumeAutoSave);
                    return;
                }

                await converter.apply();

                // Generate project data
                const mark = this.markChanges();
                const content = await this.props.saveProjectSb3();

                // Upload to Google Drive
                const response = await googleDriveAPI.uploadFile(filename, content, folderId);
                this.props.onCloseGoogleDriveSaveAlerts();

                // Another project loaded while uploading is not in the copy:
                // connecting it to the copy would make the auto-save overwrite
                // the copy with it (#3754).
                if (!this.projectReplacedSince(mark)) {
                    // Store Google Drive file metadata for direct save functionality
                    this.props.onSetGoogleDriveFile(response.id, filename, folderId);

                    // === Smalruby: Start of sync project title on copy save ===
                    // Update project title to match the saved filename (without .sb3 extension)
                    this.props.onSetProjectTitle(filename.replace(/\.sb3$/, ''));
                    // === Smalruby: End of sync project title on copy save ===
                }

                // The copy holds every change, so the project is unchanged now.
                // Auto-save is scheduled only when projectChanged turns
                // false -> true, so leaving it true would skip the first
                // auto-save after the copy (#3744). A change made while
                // uploading is not in the copy, so it stays changed (#3754).
                if (this.savedAllChanges(mark)) this.props.onSetProjectUnchanged();

                // Set status to saved; auto-save the changes made while uploading
                this.setState({ saveStatus: 'saved' }, this.resumeAutoSave);

                try {
                    analytics.event({
                        category: 'google_drive',
                        action: 'save',
                        label: 'new_file',
                    });
                } catch (_e) {
                    // Swallow analytics failures so the editor never breaks.
                }

                // Reset status to idle after 3 seconds
                setTimeout(() => {
                    this.setState({ saveStatus: 'idle' });
                }, 3000);
            } catch (error) {
                console.error('[GoogleDriveSaver] Upload failed:', error);
                log.error('Failed to upload project to Google Drive:', error);
                this.setState({ saveStatus: 'idle' }, this.resumeAutoSave);
                this.showSaveError(error);
            }
        }

        render() {
            const {
                closeFileMenu: _closeFileMenuProp,
                intl,
                locale: _locale,
                mobileGui: _mobileGui,
                onCloseGoogleDriveSaveAlerts: _onCloseGoogleDriveSaveAlerts,
                onShowGoogleDriveAlert: _onShowGoogleDriveAlert,
                projectTitle: _projectTitle,
                saveProjectSb3: _saveProjectSb3,
                targetCodeToBlocks: _targetCodeToBlocks,
                ...componentProps
            } = this.props;

            return (
                <WrappedComponent
                    googleDriveSaveDialogVisible={this.state.showSaveDialog}
                    googleDriveSaveDirectStatus={this.state.saveDirectStatus}
                    googleDriveSaveStatus={this.state.saveStatus}
                    intl={intl}
                    projectFilename={this.getProjectFilename()}
                    onCancelGoogleDriveSave={this.handleCancelGoogleDriveSave}
                    onSaveDirectlyToGoogleDrive={this.handleSaveDirectlyToGoogleDrive}
                    onSaveToGoogleDrive={this.handleSaveToGoogleDrive}
                    onStartSavingToGoogleDrive={this.handleStartSavingToGoogleDrive}
                    {...componentProps}
                />
            );
        }
    }

    GoogleDriveSaverComponent.propTypes = {
        closeFileMenu: PropTypes.func,
        googleDriveFile: PropTypes.shape({
            fileId: PropTypes.string,
            fileName: PropTypes.string,
            folderId: PropTypes.string,
            isGoogleDriveFile: PropTypes.bool,
        }),
        intl: intlShape.isRequired,
        locale: PropTypes.string,
        mobileGui: PropTypes.bool,
        onCloseGoogleDriveSaveAlerts: PropTypes.func,
        onSetGoogleDriveFile: PropTypes.func,
        onSetProjectTitle: PropTypes.func,
        onSetProjectUnchanged: PropTypes.func,
        onShowGoogleDriveAlert: PropTypes.func,
        projectChanged: PropTypes.bool,
        projectTitle: PropTypes.string,
        saveProjectSb3: PropTypes.func,
        targetCodeToBlocks: PropTypes.func,
        vm: PropTypes.shape({
            saveProjectSb3: PropTypes.func,
        }),
    };

    const mapStateToProps = (state) => ({
        googleDriveFile: state.scratchGui.googleDriveFile,
        locale: state.locales.locale,
        mobileGui: Boolean(state.scratchGui.textbookLayout && state.scratchGui.textbookLayout.mobileGui),
        projectChanged: state.scratchGui.projectChanged,
        projectTitle: state.scratchGui.projectTitle,
        saveProjectSb3: state.scratchGui.vm.saveProjectSb3.bind(state.scratchGui.vm),
        vm: state.scratchGui.vm,
    });

    const mapDispatchToProps = (dispatch) => ({
        closeFileMenu: () => dispatch(closeFileMenu()),
        onCloseGoogleDriveSaveAlerts: () =>
            GOOGLE_DRIVE_SAVE_ALERT_IDS.forEach((id) => dispatch(closeAlertsWithId(id))),
        onSetGoogleDriveFile: (fileId, fileName, folderId) =>
            dispatch(setGoogleDriveFile(fileId, fileName, folderId)),
        // === Smalruby: Start of sync project title on copy save ===
        onSetProjectTitle: (title) => dispatch(setProjectTitle(title)),
        // === Smalruby: End of sync project title on copy save ===
        onSetProjectUnchanged: () => dispatch(setProjectUnchanged()),
        onShowGoogleDriveAlert: (alertId) => showAlertWithTimeout(dispatch, alertId),
    });

    return RubyToBlocksConverterHOC(
        injectIntl(connect(mapStateToProps, mapDispatchToProps)(GoogleDriveSaverComponent)),
    );
};

export { GoogleDriveSaverHOC as default };
