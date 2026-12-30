import React from 'react';
import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';
import SB3Downloader from './sb3-downloader.jsx';
import AlertComponent from '../components/alerts/alert.jsx';
import {openConnectionModal} from '../reducers/modals';
import {setConnectionModalExtensionId} from '../reducers/connection-modal';
import {manualUpdateProject} from '../reducers/project-state';
// === Smalruby: Start of classroom session expired ===
import {openClassroomModal, openTeacherModal, requestRelogin} from '../reducers/classroom';
import {closeAlertsWithId} from '../reducers/alerts';
import ClassroomTeacherIntl from './classroom-teacher-intl.jsx';
// === Smalruby: End of classroom session expired ===
// === Smalruby: Start of Japanese tab lock ===
import {switchToJapaneseAnyway} from '../lib/japanese-tab-lock-guard.js';
// === Smalruby: End of Japanese tab lock ===

class Alert extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleOnCloseAlert',
            'handleOnReconnect',
            'handleOnRejoin', // === Smalruby: classroom session expired ===
            'handleOnSwitchToJapanese' // === Smalruby: Japanese tab lock ===
        ]);
    }
    handleOnCloseAlert () {
        this.props.onCloseAlert(this.props.index);
    }
    handleOnReconnect () {
        this.props.onOpenConnectionModal(this.props.extensionId);
        // === Smalruby: Start of close connection lost alerts ===
        // Upstream closes the alert here. Keep it: vm-listener-hoc closes it when the extension is connected,
        // so it stays when the connection fails.
        // === Smalruby: End of close connection lost alerts ===
    }
    // === Smalruby: Start of classroom session expired ===
    handleOnRejoin () {
        this.props.onRejoinClassroom(this.props.showRejoin === 'teacher');
        this.handleOnCloseAlert();
    }
    // === Smalruby: End of classroom session expired ===
    // === Smalruby: Start of Japanese tab lock ===
    handleOnSwitchToJapanese () {
        // switchToJapaneseAnyway closes this notice with its id
        this.props.onSwitchToJapanese();
    }
    // === Smalruby: End of Japanese tab lock ===
    render () {
        const {
            closeButton,
            content,
            extensionName,
            index,
            level,
            iconSpinner,
            iconURL,
            message,
            onSaveNow,
            showDownload,
            showReconnect,
            showRejoin, // === Smalruby: classroom session expired ===
            showSaveNow,
            showSwitchToJapanese // === Smalruby: Japanese tab lock ===
        } = this.props;
        // === Smalruby: Start of close connection lost alerts ===
        // Alerts are drawn above modals. Do not cover the modal which is opened to connect this extension again;
        // the alert comes back when the modal is closed without connecting.
        if (this.props.isBehindConnectionModal) return null;
        // === Smalruby: End of close connection lost alerts ===
        // === Smalruby: Start of classroom session expired ===
        // The teacher's login-expired alert is part of the teacher screen: shown in ja even when the
        // editor is ja-Hira, like the other teacher screens (ClassroomTeacherIntl, #3750).
        if (showRejoin === 'teacher' && !this.props.inTeacherIntl) {
            return (
                <ClassroomTeacherIntl>
                    <Alert
                        {...this.props}
                        inTeacherIntl
                    />
                </ClassroomTeacherIntl>
            );
        }
        // === Smalruby: End of classroom session expired ===
        return (
            <SB3Downloader>{(_, downloadProject) => (
                <AlertComponent
                    closeButton={closeButton}
                    content={content}
                    extensionName={extensionName}
                    iconSpinner={iconSpinner}
                    iconURL={iconURL}
                    level={level}
                    message={message}
                    showDownload={showDownload}
                    showReconnect={showReconnect}
                    showRejoin={showRejoin}
                    showSaveNow={showSaveNow}
                    /* === Smalruby: Start of Japanese tab lock === */
                    showSwitchToJapanese={showSwitchToJapanese}
                    onSwitchToJapanese={this.handleOnSwitchToJapanese}
                    /* === Smalruby: End of Japanese tab lock === */
                    onCloseAlert={this.handleOnCloseAlert}
                    onDownload={downloadProject}
                    onReconnect={this.handleOnReconnect}
                    onRejoin={this.handleOnRejoin}
                    onSaveNow={onSaveNow}
                />
            )}</SB3Downloader>
        );
    }
}

// === Smalruby: Start of close connection lost alerts ===
const mapStateToProps = (state, {extensionId}) => ({
    isBehindConnectionModal: Boolean(extensionId) &&
        state.scratchGui.modals.connectionModal &&
        state.scratchGui.connectionModal.extensionId === extensionId &&
        state.scratchGui.alerts.alertsList.some(alert => (
            alert.extensionId === extensionId && alert.behindConnectionModal
        ))
});
// === Smalruby: End of close connection lost alerts ===

const mapDispatchToProps = dispatch => ({
    onOpenConnectionModal: id => {
        dispatch(setConnectionModalExtensionId(id));
        dispatch(openConnectionModal());
    },
    onSaveNow: () => {
        dispatch(manualUpdateProject());
    },
    // === Smalruby: Start of classroom session expired ===
    onRejoinClassroom: isTeacher => {
        dispatch(closeAlertsWithId('classroomSessionExpired'));
        dispatch(closeAlertsWithId('classroomTeacherSessionExpired'));
        dispatch(requestRelogin());
        if (isTeacher) {
            dispatch(openTeacherModal());
        } else {
            dispatch(openClassroomModal());
        }
    },
    // === Smalruby: End of classroom session expired ===
    // === Smalruby: Start of Japanese tab lock ===
    onSwitchToJapanese: () => switchToJapaneseAnyway(dispatch)
    // === Smalruby: End of Japanese tab lock ===
});

Alert.propTypes = {
    closeButton: PropTypes.bool,
    content: PropTypes.element,
    extensionId: PropTypes.string,
    extensionName: PropTypes.oneOfType([PropTypes.string, PropTypes.element]),
    iconSpinner: PropTypes.bool,
    iconURL: PropTypes.string,
    inTeacherIntl: PropTypes.bool, // === Smalruby: classroom session expired === (already in ClassroomTeacherIntl)
    index: PropTypes.number,
    isBehindConnectionModal: PropTypes.bool, // === Smalruby: close connection lost alerts ===
    level: PropTypes.string.isRequired,
    message: PropTypes.string,
    onCloseAlert: PropTypes.func.isRequired,
    onOpenConnectionModal: PropTypes.func,
    onRejoinClassroom: PropTypes.func, // === Smalruby: classroom session expired ===
    onSaveNow: PropTypes.func,
    showDownload: PropTypes.bool,
    showReconnect: PropTypes.bool,
    showRejoin: PropTypes.string, // === Smalruby: classroom session expired === ('student' | 'teacher')
    showSaveNow: PropTypes.bool,
    // === Smalruby: Start of Japanese tab lock ===
    onSwitchToJapanese: PropTypes.func,
    showSwitchToJapanese: PropTypes.bool
    // === Smalruby: End of Japanese tab lock ===
};

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(Alert);
