import React from 'react';
import PropTypes from 'prop-types';
import {connect} from 'react-redux';

import {
    closeAlert,
    filterPopupAlerts
} from '../reducers/alerts';

import AlertsComponent from '../components/alerts/alerts.jsx';

const Alerts = ({
    alertsList,
    className,
    isClassManagementOpen, // === Smalruby: alerts in class management ===
    inClassManagement, // === Smalruby: alerts in class management ===
    onCloseAlert
}) => {
    // === Smalruby: Start of alerts in class management ===
    // While the teacher's class management is open, the alerts are in its band (above the screen, not over it),
    // not over the editor behind it (#5833).
    if (isClassManagementOpen && !inClassManagement) return null;
    // === Smalruby: End of alerts in class management ===
    return (
        <AlertsComponent
            // only display standard and extension alerts here
            alertsList={filterPopupAlerts(alertsList)}
            className={className}
            onCloseAlert={onCloseAlert}
        />
    );
};

Alerts.propTypes = {
    alertsList: PropTypes.arrayOf(PropTypes.object),
    className: PropTypes.string,
    inClassManagement: PropTypes.bool, // === Smalruby: alerts in class management ===
    isClassManagementOpen: PropTypes.bool, // === Smalruby: alerts in class management ===
    onCloseAlert: PropTypes.func
};

const mapStateToProps = state => ({
    // === Smalruby: Start of alerts in class management ===
    isClassManagementOpen: Boolean(state.scratchGui.classroom?.teacherModalVisible),
    // === Smalruby: End of alerts in class management ===
    alertsList: state.scratchGui.alerts.alertsList
});

const mapDispatchToProps = dispatch => ({
    onCloseAlert: index => dispatch(closeAlert(index))
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(Alerts);
