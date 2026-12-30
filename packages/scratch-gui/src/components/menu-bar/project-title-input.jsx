import classNames from 'classnames';
import {connect} from 'react-redux';
import PropTypes from 'prop-types';
import React, {useCallback} from 'react';
import {defineMessages, useIntl} from 'react-intl';
import {setProjectTitle} from '../../reducers/project-title';
// === Smalruby: Start of classroom work name ===
import {setStudentWorkName} from '../../reducers/classroom.js';
// === Smalruby: End of classroom work name ===

import BufferedInputHOC from '../forms/buffered-input-hoc.jsx';
import Input from '../forms/input.jsx';
const BufferedInput = BufferedInputHOC(Input);

import styles from './project-title-input.css';

const messages = defineMessages({
    projectTitlePlaceholder: {
        id: 'gui.gui.projectTitlePlaceholder',
        description: 'Placeholder for project title when blank',
        defaultMessage: 'Project title here'
    }
});

const ProjectTitleInput = ({
    className,
    // === Smalruby: Start of read-only project title for Google Drive ===
    disabled,
    // === Smalruby: End of read-only project title for Google Drive ===
    onSubmit,
    // === Smalruby: Start of classroom work name ===
    onWriteWorkName,
    // === Smalruby: End of classroom work name ===
    projectTitle
}) => {
    const intl = useIntl();
    // === Smalruby: Start of classroom work name ===
    // Written by the user, unlike the title taken from an opened file (lib/classroom-work-name.js).
    const handleSubmit = useCallback(title => {
        if (title !== projectTitle) onWriteWorkName(title);
        onSubmit(title);
    }, [onSubmit, onWriteWorkName, projectTitle]);
    // === Smalruby: End of classroom work name ===
    return (
        <BufferedInput
            className={classNames(styles.titleField, className)}
            // === Smalruby: Start of read-only project title for Google Drive ===
            disabled={disabled}
            title={disabled ? projectTitle : null}
            // === Smalruby: End of read-only project title for Google Drive ===
            maxLength="100"
            placeholder={intl.formatMessage(messages.projectTitlePlaceholder)}
            tabIndex="0"
            type="text"
            value={projectTitle}
            // === Smalruby: Start of classroom work name ===
            onSubmit={handleSubmit}
            // === Smalruby: End of classroom work name ===
        />
    );
};

ProjectTitleInput.propTypes = {
    className: PropTypes.string,
    // === Smalruby: Start of read-only project title for Google Drive ===
    disabled: PropTypes.bool,
    // === Smalruby: End of read-only project title for Google Drive ===
    onSubmit: PropTypes.func,
    // === Smalruby: Start of classroom work name ===
    onWriteWorkName: PropTypes.func,
    // === Smalruby: End of classroom work name ===
    projectTitle: PropTypes.string
};

const mapStateToProps = state => ({
    // === Smalruby: Start of read-only project title for Google Drive ===
    disabled: state.scratchGui.googleDriveFile && state.scratchGui.googleDriveFile.isGoogleDriveFile,
    // === Smalruby: End of read-only project title for Google Drive ===
    projectTitle: state.scratchGui.projectTitle
});

const mapDispatchToProps = dispatch => ({
    onSubmit: title => dispatch(setProjectTitle(title)),
    // === Smalruby: Start of classroom work name ===
    onWriteWorkName: title => dispatch(setStudentWorkName(title))
    // === Smalruby: End of classroom work name ===
});

export default connect(mapStateToProps, mapDispatchToProps)(ProjectTitleInput);
