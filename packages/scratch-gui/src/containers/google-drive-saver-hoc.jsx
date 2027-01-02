/* eslint-disable no-console */
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import analytics from '../lib/analytics';
import { ErrorNotices } from '../lib/error-notices';
import { googleAuthErrorKind } from '../lib/google-auth-error';
import { GOOGLE_DRIVE_ALERT, GOOGLE_DRIVE_SAVE_ALERT_IDS, showGoogleDriveError } from '../lib/google-drive-alerts';
import googleDriveAPI from '../lib/google-drive-api';
import intlShape from '../lib/intlShape.js';
import { isSaveStopped, stopSaveInLesson } from '../lib/lessons/answer-problems/lesson-save-stop';
import log from '../lib/log';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import {
    captureContent,
    convertBeforeReplace,
    registerSaveBeforeReplace,
    showConvertAlert,
} from '../lib/save-before-replace';
import { getSaveTargetController } from '../lib/save-target';
import { closeAlertsWithId, showAlertWithTimeout } from '../reducers/alerts';
import { setGoogleDriveFile } from '../reducers/google-drive-file';
import { closeFileMenu } from '../reducers/menus';
import { setProjectUnchanged } from '../reducers/project-changed';
import { projectTitleInitialState, setProjectTitle } from '../reducers/project-title';
import { getSaveTarget } from '../reducers/save-target';

// The save before a move waits for the write already on its way at most this long
const MAX_SENDING_WAIT_MS = 30 * 1000;

// What a failed save is about: another project or another file is told anew (#5953)
const noticeScope = (mark, fileId) => `${mark ? mark.generation : ''}:${fileId}`;

// The writes of each VM, shared by the two components on the mobile screen (#5854).
//   sending: the last write to Google Drive (a promise), copying: the copy being saved,
//   moves: how many times the project was saved before a move,
//   notices: the failures told and not recovered yet (#5953)
const driveWrites = new WeakMap();
const driveWritesOf = (vm) => {
    if (!driveWrites.has(vm)) {
        driveWrites.set(vm, { sending: null, copying: null, moves: 0, notices: new ErrorNotices() });
    }
    return driveWrites.get(vm);
};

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
                'saveBeforeReplace',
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
            };
            // Not in the state: two reasons to schedule can come in one update
            this.autoSaveTimeoutId = null;
            // The generation of the project whose unreadable lines the auto-save has told about
            this.toldUnreadableOf = null;
            this.autoSaveIntervalSecs = 30; // Auto-save interval: 30 seconds
            // DEBUG: Counter for simulating auth errors (0 = disabled, >0 = number of errors to simulate)
            this.simulateAuthErrorCount = 0;
        }

        componentDidMount() {
            this.unregisterSaveBeforeReplace = registerSaveBeforeReplace(this.props.vm, this.saveBeforeReplace);
        }

        componentDidUpdate(prevProps) {
            // Schedule auto-save when project changes. Changing between the
            // mobile and desktop screens makes the GUI again and drops the
            // waiting timer, so the new owner takes over the unsaved change (#3827).
            const becameOwner = this.ownsAutoSave() && !this.ownsAutoSave(prevProps);
            // An auto-save that failed or was skipped leaves projectChanged true:
            // the next change starts the timer again (#5854).
            const changedAgain = this.props.changeCount > prevProps.changeCount;
            if (this.props.projectChanged && (!prevProps.projectChanged || becameOwner || changedAgain)) {
                this.scheduleAutoSave();
            }
        }

        componentWillUnmount() {
            // Clear auto-save timeout when component unmounts
            this.clearAutoSaveTimeout();
            this.unregisterSaveBeforeReplace();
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
            if (this.autoSaveTimeoutId !== null) clearTimeout(this.autoSaveTimeoutId);
            this.autoSaveTimeoutId = null;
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
         * Whether another project is being loaded into the VM. The VM may
         * already be empty, while the file is still the one of the project
         * before (#5854).
         * @returns {boolean} True while loading.
         */
        isLoadingProject() {
            const controller = getSaveTargetController(this.props.vm);
            return Boolean(controller) && controller.isLoadingProject();
        }

        /**
         * Remember for which project a save was decided.
         * @returns {{mark: ?object, moves: number}} What canStillWrite needs.
         */
        decideSave() {
            return { mark: this.markChanges(), moves: driveWritesOf(this.props.vm).moves };
        }

        /**
         * Whether the project on the screen is still the one the save was
         * decided for. Converting, making the data and signing in take time,
         * and the file must not get another project (#5854).
         * @param {{mark: ?object, moves: ?number}} decided - What decideSave returned (moves: null to
         *   write also after a save before a move).
         * @returns {boolean} False when the save must not be written.
         */
        canStillWrite(decided) {
            return (
                !this.isLoadingProject() &&
                !this.projectReplacedSince(decided.mark) &&
                (decided.moves === null || driveWritesOf(this.props.vm).moves === decided.moves)
            );
        }

        /**
         * Send the project data to a file, and remember that it is on its way.
         * @param {string} fileId - Google Drive file ID
         * @param {string} fileName - File name
         * @param {*} content - The project data
         * @returns {Promise<void>} Resolves when it is written.
         */
        async sendFile(fileId, fileName, content) {
            const sending = googleDriveAPI.updateFile(fileId, fileName, content);
            driveWritesOf(this.props.vm).sending = sending;
            await sending;
        }

        /**
         * Schedule the auto-save again after a save that failed, when the
         * project was changed after the save was decided. Without a change the
         * next edit starts it: a failing save is not repeated by itself (#5854).
         * @param {{mark: ?object}} decided - What decideSave returned.
         */
        resumeAutoSaveIfChanged(decided) {
            if (decided.mark && !this.savedAllChanges(decided.mark)) this.resumeAutoSave();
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
         * Tell the user about a failed save of a copy.
         * @param {*} error - The thrown value.
         */
        showSaveError(error) {
            showGoogleDriveError(error, GOOGLE_DRIVE_ALERT.SAVE_FAILED, this.props.onShowGoogleDriveAlert);
        }

        /**
         * Tell the user about a failed save to the file of the project. The
         * auto-save tells the same failure once until a save goes through; a
         * save by the user tells it every time (#5953).
         * @param {*} error - The thrown value.
         * @param {object} options - The save.
         * @param {string} options.scope - What noticeScope returned.
         * @param {boolean} options.byUser - True if the user clicked the save button.
         */
        showFileSaveError(error, { scope, byUser }) {
            const { notices } = driveWritesOf(this.props.vm);
            showGoogleDriveError(error, GOOGLE_DRIVE_ALERT.SAVE_FAILED, (alertId) =>
                notices.failed(alertId, { scope, byUser, show: this.props.onShowGoogleDriveAlert }),
            );
        }

        /**
         * The auto-save stopped because the Google sign-in ran out. It never
         * opens the sign-in window. The menu bar tells it with its save button,
         * and the mobile screen, which has no such button, with an alert (#5967).
         * @param {string} scope - What noticeScope returned.
         * @param {Function} onStatusSet - Called after the status is set.
         */
        tellSignInExpired(scope, onStatusSet) {
            this.setState({ saveDirectStatus: 'auth_error' }, onStatusSet);
            if (!forMobileGui) return;
            driveWritesOf(this.props.vm).notices.failed(GOOGLE_DRIVE_ALERT.SIGN_IN_EXPIRED, {
                scope,
                show: this.props.onShowGoogleDriveAlert,
            });
        }

        /**
         * A save went through: close the alerts of the failed ones, and forget
         * that they were told. It may be a late save of the project before, and
         * its success closes the alert of this one too, so forget them all:
         * the next failure is told again (#5953).
         */
        closeSaveAlerts() {
            driveWritesOf(this.props.vm).notices.recovered();
            this.props.onCloseGoogleDriveSaveAlerts();
        }

        /**
         * Perform save to Google Drive and update UI
         * @param {string} fileId - Google Drive file ID
         * @param {string} fileName - File name
         * @param {object} decided - What decideSave returned when the save was decided
         * @returns {Promise<void>} Promise that resolves when save is complete
         */
        async performSaveToGoogleDrive(fileId, fileName, decided) {
            const skip = () => this.setState({ saveDirectStatus: 'idle' }, this.resumeAutoSave);
            if (!this.canStillWrite(decided)) {
                skip();
                return;
            }

            // Generate project data
            const mark = this.markChanges();
            const content = await this.props.saveProjectSb3();
            if (!this.canStillWrite(decided)) {
                skip();
                return;
            }

            // Update existing file in Google Drive
            await this.sendFile(fileId, fileName, content);
            this.closeSaveAlerts();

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
                this.autoSaveTimeoutId === null &&
                this.state.saveDirectStatus !== 'saving' &&
                this.state.saveStatus !== 'saving'
            ) {
                this.startAutoSaveTimer();
            }
        }

        startAutoSaveTimer() {
            this.autoSaveTimeoutId = setTimeout(this.tryToAutoSave, this.autoSaveIntervalSecs * 1000);
        }

        /**
         * Try to auto-save if conditions are met
         */
        tryToAutoSave() {
            // The timer has fired, so free its slot even when there is nothing
            // to save (e.g. a copy was saved meanwhile). Otherwise the stale id
            // blocks scheduleAutoSave for every later edit (#3744).
            this.autoSaveTimeoutId = null;
            // The VM may be empty until the load ends. Look again later: then
            // either the loaded project or, after a failed load, the project
            // before is on the screen with its own file (#5854).
            // While the time of a practice is measured, nothing is saved: look again later too.
            if (this.isLoadingProject() || isSaveStopped()) {
                this.startAutoSaveTimer();
                return;
            }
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
         * While the time of a practice is measured, tell why the project
         * cannot be saved.
         * @returns {boolean} True when nothing must be saved.
         */
        stopInLesson() {
            if (!isSaveStopped()) return false;
            this.props.closeFileMenu();
            this.setState({ showSaveDialog: false });
            this.props.onStopSaveInLesson();
            return true;
        }

        /**
         * Start Google Drive save process
         */
        handleStartSavingToGoogleDrive() {
            if (this.stopInLesson()) return;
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
            if (this.stopInLesson()) return;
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

            // Another project is taking the place of the one of this file (#5854)
            if (this.isLoadingProject()) return;

            const { fileId, fileName } = this.props.googleDriveFile;
            const decided = this.decideSave();

            // Close file menu if open
            this.props.closeFileMenu();

            // Clear auto-save timeout before saving
            this.clearAutoSaveTimeout();

            // Set status to saving
            this.setState({ saveDirectStatus: 'saving' });
            const notice = { scope: noticeScope(decided.mark, fileId), byUser: isUserInitiated };
            const resumeIfChanged = () => this.resumeAutoSaveIfChanged(decided);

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
                const converter = await this.convertForSave(isUserInitiated, decided);
                if (!this.canStillWrite(decided)) {
                    // Let the next conversion go on (#3664)
                    if (converter.release) converter.release();
                    this.setState({ saveDirectStatus: 'idle' }, this.resumeAutoSave);
                    return;
                }
                if (!converter.result) {
                    this.setState({ saveDirectStatus: 'idle' }, resumeIfChanged);
                    return;
                }

                await converter.apply();

                // Save to Google Drive and update UI
                await this.performSaveToGoogleDrive(fileId, fileName, decided);
            } catch (error) {
                console.error('[GoogleDriveSaver] Direct save failed:', error);
                log.error('Failed to save project to Google Drive:', error);

                // The Google sign-in itself failed: asking for a token again
                // would fail the same way, so say what to do instead (#3456).
                // Auto-save does not say which: the user's own save does.
                if (googleAuthErrorKind(error)) {
                    if (isUserInitiated) {
                        this.setState({ saveDirectStatus: 'idle' }, resumeIfChanged);
                        this.showFileSaveError(error, notice);
                    } else {
                        this.tellSignInExpired(notice.scope, resumeIfChanged);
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
                            await this.performSaveToGoogleDrive(fileId, fileName, decided);
                        } catch (reAuthError) {
                            console.error('[GoogleDriveSaver] Re-authentication or retry save failed:', reAuthError);
                            log.error('Failed to re-authenticate or save:', reAuthError);
                            this.setState({ saveDirectStatus: 'idle' }, resumeIfChanged);
                            this.showFileSaveError(reAuthError, notice);
                        }
                    } else {
                        // Auto-save - don't show auth dialog, just tell it
                        this.tellSignInExpired(notice.scope, resumeIfChanged);
                    }
                } else {
                    // Regular error - show the alert and reset to idle
                    this.setState({ saveDirectStatus: 'idle' }, resumeIfChanged);
                    this.showFileSaveError(error, notice);
                }
            }
        }

        /**
         * Convert the Ruby (or the Japanese) being written to blocks for a save.
         * The auto-save only tells that there are lines that cannot be read, once
         * for a project (it is tried again after the next change, #5854): opening
         * the tab and going to the line, as a save by the user does, would take
         * the cursor away from the person who is writing.
         * @param {boolean} isUserInitiated - True if the user clicked the save button
         * @param {{mark: ?object}} decided - What decideSave returned
         * @returns {Promise<object>} The converter
         */
        async convertForSave(isUserInitiated, decided) {
            const { intl, japanese, onShowConvertAlert, targetCodeToBlocks } = this.props;
            if (isUserInitiated) return await targetCodeToBlocks(intl);
            const converter = await targetCodeToBlocks(intl, { silent: true });
            const generation = decided.mark ? decided.mark.generation : null;
            const isTold = generation !== null && this.toldUnreadableOf === generation;
            if (!converter.result && !isTold && this.canStillWrite(decided)) {
                onShowConvertAlert(japanese ? 'convertJapaneseError' : 'convertRubyToBlocksError');
            }
            this.toldUnreadableOf = converter.result ? null : generation;
            return converter;
        }

        /**
         * Save the changes left before another project takes the place of
         * this one: the next challenge of a lesson (lib/save-before-replace.js,
         * #5854). No sign-in is asked; a failure is told with the alert.
         * @returns {?Promise<void>} Resolves when the data was taken (the upload
         *   goes on), or null when there is nothing to save.
         */
        saveBeforeReplace() {
            const { googleDriveFile, projectChanged, vm } = this.props;
            if (isSaveStopped()) return null;
            if (!this.ownsAutoSave() || !projectChanged || this.isLoadingProject()) return null;
            const file = googleDriveFile && googleDriveFile.isGoogleDriveFile ? googleDriveFile : null;
            const writes = driveWritesOf(vm);
            const { copying } = writes;
            if (!file && !copying) return null;
            // The copy on its way already holds every change
            if (copying && copying.mark && this.savedAllChanges(copying.mark)) return null;
            this.clearAutoSaveTimeout();
            return this.captureBeforeReplace({ copying, file, writes });
        }

        async captureBeforeReplace({ copying, file, writes }) {
            const decided = this.decideSave();
            const ready = await convertBeforeReplace({
                intl: this.props.intl,
                isCurrent: () => this.canStillWrite(decided),
                japanese: this.props.japanese,
                onShowAlert: this.props.onShowConvertAlert,
                targetCodeToBlocks: this.props.targetCodeToBlocks,
            });
            if (!ready) {
                this.props.onShowGoogleDriveAlert(GOOGLE_DRIVE_ALERT.SAVE_FAILED);
                return;
            }
            // What is in the VM now is decided at this call; making the file goes on
            const content = captureContent(this.props.saveProjectSb3);
            // A save that has not been sent yet holds older data
            writes.moves += 1;
            this.sendCaptured({ content, copying, file, sending: writes.sending });
        }

        async sendCaptured({ content, copying, file, sending }) {
            try {
                const data = await content;
                // Changes made while a copy is uploaded belong to the copy
                const target = (copying && (await copying.saved)) || file;
                if (!target) return; // the failed copy has been told already
                // Keep the order, so that the newest data is left in the file
                await Promise.race([
                    Promise.allSettled([sending]),
                    new Promise((resolve) => setTimeout(resolve, MAX_SENDING_WAIT_MS)),
                ]);
                await this.sendFile(target.fileId, target.fileName, data);
                this.closeSaveAlerts();
            } catch (error) {
                log.error('Failed to save project to Google Drive before the move:', error);
                this.props.onShowGoogleDriveAlert(GOOGLE_DRIVE_ALERT.SAVE_FAILED);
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
            if (this.stopInLesson()) return;
            // A pending auto-save would overwrite the original file while the
            // copy is uploaded (#3754). The copy resumes it when it ends.
            this.clearAutoSaveTimeout();

            // Close dialog and set status to saving
            this.setState({ showSaveDialog: false, saveStatus: 'saving' });

            // Let a move to the next challenge add the changes made meanwhile to the copy (#5854)
            const writes = driveWritesOf(this.props.vm);
            let endCopy;
            const copying = { mark: null, saved: new Promise((resolve) => (endCopy = resolve)) };
            writes.copying = copying;
            // A move does not stop the copy: the user asked for this file
            const decided = { ...this.decideSave(), moves: null };

            try {
                // Convert Ruby code to blocks
                const converter = await this.props.targetCodeToBlocks(this.props.intl);
                if (!this.canStillWrite(decided)) {
                    if (converter.release) converter.release();
                    this.setState({ saveStatus: 'idle' }, this.resumeAutoSave);
                    return;
                }
                if (!converter.result) {
                    this.setState({ saveStatus: 'idle' }, this.resumeAutoSave);
                    return;
                }

                await converter.apply();

                // Generate project data
                if (!this.canStillWrite(decided)) {
                    this.setState({ saveStatus: 'idle' }, this.resumeAutoSave);
                    return;
                }
                const mark = this.markChanges();
                copying.mark = mark;
                const content = await this.props.saveProjectSb3();

                // Upload to Google Drive
                const response = await googleDriveAPI.uploadFile(filename, content, folderId);
                endCopy({ fileId: response.id, fileName: filename });
                this.closeSaveAlerts();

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
            } finally {
                endCopy(null); // does nothing after the copy was saved
                if (writes.copying === copying) writes.copying = null;
            }
        }

        render() {
            const {
                changeCount: _changeCount,
                closeFileMenu: _closeFileMenuProp,
                intl,
                japanese: _japanese,
                locale: _locale,
                mobileGui: _mobileGui,
                onCloseGoogleDriveSaveAlerts: _onCloseGoogleDriveSaveAlerts,
                onShowConvertAlert: _onShowConvertAlert,
                onShowGoogleDriveAlert: _onShowGoogleDriveAlert,
                onStopSaveInLesson: _onStopSaveInLesson,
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
        // The changes counted since the project was loaded (reducers/save-target.js)
        changeCount: PropTypes.number,
        closeFileMenu: PropTypes.func,
        googleDriveFile: PropTypes.shape({
            fileId: PropTypes.string,
            fileName: PropTypes.string,
            folderId: PropTypes.string,
            isGoogleDriveFile: PropTypes.bool,
        }),
        intl: intlShape.isRequired,
        japanese: PropTypes.bool,
        locale: PropTypes.string,
        mobileGui: PropTypes.bool,
        onCloseGoogleDriveSaveAlerts: PropTypes.func,
        onSetGoogleDriveFile: PropTypes.func,
        onSetProjectTitle: PropTypes.func,
        onSetProjectUnchanged: PropTypes.func,
        onShowConvertAlert: PropTypes.func,
        onShowGoogleDriveAlert: PropTypes.func,
        onStopSaveInLesson: PropTypes.func,
        projectChanged: PropTypes.bool,
        projectTitle: PropTypes.string,
        saveProjectSb3: PropTypes.func,
        targetCodeToBlocks: PropTypes.func,
        vm: PropTypes.shape({
            saveProjectSb3: PropTypes.func,
        }),
    };

    const mapStateToProps = (state) => ({
        changeCount: getSaveTarget(state).dirtyCount,
        googleDriveFile: state.scratchGui.googleDriveFile,
        japanese: Boolean(state.scratchGui.dnclMode?.dnclMode),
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
        onShowConvertAlert: showConvertAlert(dispatch),
        onShowGoogleDriveAlert: (alertId) => showAlertWithTimeout(dispatch, alertId),
        onStopSaveInLesson: () => stopSaveInLesson(dispatch),
    });

    return RubyToBlocksConverterHOC(
        injectIntl(connect(mapStateToProps, mapDispatchToProps)(GoogleDriveSaverComponent)),
    );
};

export { GoogleDriveSaverHOC as default };
