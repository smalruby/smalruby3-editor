import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, FormattedMessage, injectIntl } from 'react-intl';
import { connect } from 'react-redux';
import Modal from '../../containers/modal.jsx';
import {
    GOOGLE_DRIVE_ALERT,
    GOOGLE_DRIVE_SAVE_DIALOG_ALERT_IDS,
    showGoogleDriveError,
} from '../../lib/google-drive-alerts';
import googleDriveAPI from '../../lib/google-drive-api';
import intlShape from '../../lib/intlShape.js';
import log from '../../lib/log';
import { closeAlertsWithId, showAlertWithTimeout } from '../../reducers/alerts';
import Box from '../box/box.jsx';
import styles from './google-drive-save-dialog.css';

const messages = defineMessages({
    folderPickerTitle: {
        id: 'gui.googleDriveSaveDialog.folderPickerTitle',
        defaultMessage: 'Select a folder in Google Drive',
        description: 'Title for Google Drive folder picker dialog.',
    },
    title: {
        id: 'gui.googleDriveSaveDialog.title',
        defaultMessage: 'Save a copy to Google Drive',
        description: 'Title for save a copy to Google Drive dialog.',
    },
});

class GoogleDriveSaveDialog extends React.Component {
    constructor(props) {
        super(props);
        bindAll(this, [
            'handleFilenameChange',
            'handleLocationChange',
            'handleSelectFolder',
            'handleFolderPickerCallback',
            'handleReset',
            'handleSave',
            'handleCancel',
        ]);

        this.state = {
            filename: props.defaultFilename || '',
            saveLocation: 'my-drive', // 'my-drive' | 'select-folder'
            selectedFolderId: null,
            selectedFolderName: null,
        };
    }

    componentDidUpdate(prevProps) {
        // The folder picker is drawn by Google outside React. When this dialog closes while it is open
        // (on a phone, a back swipe closes the modal), close it too: a folder picked there would reach
        // a dialog that is gone, and nothing would be saved (#3779).
        if (!this.props.isVisible && prevProps.isVisible) {
            googleDriveAPI.closeFolderPicker();
            this.props.onCloseAlerts(GOOGLE_DRIVE_SAVE_DIALOG_ALERT_IDS);
        }
        // Reset state when dialog is shown
        if (this.props.isVisible && !prevProps.isVisible) {
            this.setState({
                filename: this.props.defaultFilename || '',
                saveLocation: 'my-drive',
                selectedFolderId: null,
                selectedFolderName: null,
            });
        }
    }

    componentWillUnmount() {
        // The phone's drawer unmounts this dialog instead of hiding it
        if (this.props.isVisible) {
            googleDriveAPI.closeFolderPicker();
            this.props.onCloseAlerts(GOOGLE_DRIVE_SAVE_DIALOG_ALERT_IDS);
        }
    }

    handleFilenameChange(e) {
        this.setState({ filename: e.target.value });
        // On a phone the alert covers this field, so close it as soon as the name is being typed
        if (e.target.value.trim()) this.props.onCloseAlerts([GOOGLE_DRIVE_ALERT.FILENAME_REQUIRED]);
    }

    handleLocationChange(e) {
        const value = e.target.value;
        this.setState({ saveLocation: value });

        // If user selects "select-folder", show folder picker
        if (value === 'select-folder') {
            this.handleSelectFolder();
        }
    }

    async handleSelectFolder() {
        try {
            const title = this.props.intl.formatMessage(messages.folderPickerTitle);
            await googleDriveAPI.showFolderPicker(this.handleFolderPickerCallback, this.props.locale, title);
        } catch (error) {
            log.error('Failed to show folder picker:', error);
            showGoogleDriveError(error, GOOGLE_DRIVE_ALERT.OPEN_FAILED, this.props.onShowAlert);
            // Reset to my-drive if folder picker fails
            this.setState({ saveLocation: 'my-drive' });
        }
    }

    handleFolderPickerCallback(result) {
        if (result.cancelled) {
            // User cancelled folder picker
            // If there's already a selected folder, keep it; otherwise reset to my-drive
            if (this.state.selectedFolderId) {
                this.setState({ saveLocation: 'selected-folder' });
            } else {
                this.setState({ saveLocation: 'my-drive' });
            }
            return;
        }

        if (result.error) {
            log.error('Folder picker error:', result.error);
            this.props.onShowAlert(GOOGLE_DRIVE_ALERT.OPEN_FAILED);
            // If there's already a selected folder, keep it; otherwise reset to my-drive
            if (this.state.selectedFolderId) {
                this.setState({ saveLocation: 'selected-folder' });
            } else {
                this.setState({ saveLocation: 'my-drive' });
            }
            return;
        }

        if (result.success) {
            const { folderId, folderName } = result;
            this.setState({
                saveLocation: 'selected-folder',
                selectedFolderId: folderId,
                selectedFolderName: folderName,
            });
        }
    }

    handleReset() {
        this.setState({
            filename: this.props.defaultFilename || '',
            saveLocation: 'my-drive',
            selectedFolderId: null,
            selectedFolderName: null,
        });
    }

    handleSave() {
        let filename = this.state.filename.trim();

        // Validate filename
        if (!filename) {
            this.props.onShowAlert(GOOGLE_DRIVE_ALERT.FILENAME_REQUIRED);
            return;
        }

        // Ensure .sb3 extension
        if (!filename.endsWith('.sb3')) {
            filename = `${filename}.sb3`;
        }

        // Determine folder ID
        const folderId = this.state.saveLocation === 'selected-folder' ? this.state.selectedFolderId : null;

        // Call save handler
        this.props.onSave(filename, folderId);
    }

    handleCancel() {
        this.props.onCancel();
    }

    render() {
        if (!this.props.isVisible) {
            return null;
        }

        return (
            <Modal
                className={styles.modalContent}
                // The marks to wrap at (U+200B) are for the header only, not for the name of the dialog
                contentLabel={this.props.intl.formatMessage(messages.title).replace(/\u200B/g, '')}
                headerTitle={
                    <span className={styles.title}>
                        <FormattedMessage {...messages.title} />
                    </span>
                }
                id="google-drive-save-dialog"
                onRequestClose={this.handleCancel}
            >
                <Box className={styles.body}>
                    <Box className={styles.content}>
                        <Box className={styles.formRow}>
                            <label className={styles.label} htmlFor="filename">
                                <FormattedMessage
                                    defaultMessage="Save as:"
                                    description="Label for filename input"
                                    id="gui.googleDriveSaveDialog.filenameLabel"
                                />
                            </label>
                            <input
                                className={styles.input}
                                id="filename"
                                type="text"
                                value={this.state.filename}
                                onChange={this.handleFilenameChange}
                            />
                        </Box>

                        <Box className={styles.formRow}>
                            <label className={styles.label} htmlFor="location">
                                <FormattedMessage
                                    defaultMessage="Folder:"
                                    description="Label for save location"
                                    id="gui.googleDriveSaveDialog.whereLabel"
                                />
                            </label>
                            <select
                                className={styles.select}
                                id="location"
                                value={this.state.saveLocation}
                                onChange={this.handleLocationChange}
                            >
                                {this.state.selectedFolderName && (
                                    <option value="selected-folder">{this.state.selectedFolderName}</option>
                                )}
                                <option value="my-drive">
                                    {this.props.intl.formatMessage({
                                        defaultMessage: 'My Drive',
                                        description: 'Option for saving to My Drive root',
                                        id: 'gui.googleDriveSaveDialog.myDrive',
                                    })}
                                </option>
                                <option value="select-folder">
                                    {this.props.intl.formatMessage({
                                        defaultMessage: 'Select folder...',
                                        description: 'Option for selecting a folder',
                                        id: 'gui.googleDriveSaveDialog.selectFolder',
                                    })}
                                </option>
                            </select>
                        </Box>
                    </Box>

                    <Box className={styles.footer}>
                        <button className={styles.cancelButton} onClick={this.handleCancel}>
                            <FormattedMessage
                                defaultMessage="Cancel"
                                description="Cancel button"
                                id="gui.googleDriveSaveDialog.cancel"
                            />
                        </button>
                        <button className={styles.resetButton} onClick={this.handleReset}>
                            <FormattedMessage
                                defaultMessage="Reset"
                                description="Reset button"
                                id="gui.googleDriveSaveDialog.reset"
                            />
                        </button>
                        <button className={styles.saveButton} onClick={this.handleSave}>
                            <FormattedMessage
                                defaultMessage="Save"
                                description="Save button"
                                id="gui.googleDriveSaveDialog.save"
                            />
                        </button>
                    </Box>
                </Box>
            </Modal>
        );
    }
}

GoogleDriveSaveDialog.propTypes = {
    defaultFilename: PropTypes.string,
    intl: intlShape.isRequired,
    isVisible: PropTypes.bool,
    locale: PropTypes.string,
    onCancel: PropTypes.func.isRequired,
    onCloseAlerts: PropTypes.func.isRequired,
    onSave: PropTypes.func.isRequired,
    onShowAlert: PropTypes.func.isRequired,
};

GoogleDriveSaveDialog.defaultProps = {
    defaultFilename: 'project.sb3',
    isVisible: false,
    locale: 'en',
};

const mapDispatchToProps = (dispatch) => ({
    onCloseAlerts: (alertIds) => alertIds.forEach((id) => dispatch(closeAlertsWithId(id))),
    onShowAlert: (alertId) => showAlertWithTimeout(dispatch, alertId),
});

export default connect(null, mapDispatchToProps)(injectIntl(GoogleDriveSaveDialog));
