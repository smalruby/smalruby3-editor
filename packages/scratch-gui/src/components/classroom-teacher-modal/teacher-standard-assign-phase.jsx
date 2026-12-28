/**
 * Assign standard assignments to the classes it is given (EPIC #5413 S2): choose for each class, see the making
 * through, and what to do next. Opened after the import; other ways in only give it other classes.
 */
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { standardMessages } from '../../lib/classroom-standard-messages.js';
import ClassroomButton from '../classroom-modal/classroom-button.jsx';
import classroomStyles from '../classroom-modal/classroom-modal.css';
import ErrorDisplay from '../classroom-modal/error-display.jsx';
import { classNameOf, standardAssignMessages } from '../classroom-modal/standard-assign-messages.js';
import StandardAssignPicker from '../classroom-modal/standard-assign-picker.jsx';
import {
    StandardAssignBusy,
    StandardAssignDone,
    StandardAssignStopped,
} from '../classroom-modal/standard-assign-result.jsx';
import { breadcrumbMessages } from '../classroom-modal/teacher-breadcrumbs.jsx';
import { TeacherScreen } from '../classroom-modal/teacher-view-layout.jsx';
import { LoadingWhole } from '../loading/loading.jsx';
import styles from './classroom-teacher-modal.css';

const titleOf = ({ status, imported, items }) => {
    if (status === 'stopped') return <FormattedMessage {...standardAssignMessages.titleStopped} />;
    if (status === 'done') return <FormattedMessage {...standardAssignMessages.titleDone} />;
    // While making, the teacher has answered already: do not ask again.
    if (imported && status === 'choosing') {
        return <FormattedMessage {...standardAssignMessages.titleImported} values={{ count: items.length }} />;
    }
    return items.length === 1 ? (
        <FormattedMessage {...standardAssignMessages.titleOne} values={{ name: classNameOf(items[0].group) }} />
    ) : (
        <FormattedMessage {...standardAssignMessages.crumb} />
    );
};

const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);

const TeacherStandardAssignPhase = ({
    classrooms,
    standardAssign,
    standardIndex,
    onAddUnit,
    onAssign,
    onChooseUnit,
    onLeave,
    onLoadIndex,
}) => {
    const intl = useIntl();
    const { status, items, message, asked } = standardAssign;
    const { index } = standardIndex;

    const renderChoosing = () => {
        if (standardIndex.status === 'loading') {
            return (
                <LoadingWhole
                    label={
                        <FormattedMessage
                            defaultMessage="Reading the standard assignments…"
                            description="While the list of the standard assignments is read"
                            id="gui.classroom.standardAssign.loading"
                        />
                    }
                    testId="classroom-standard-assign-loading"
                />
            );
        }
        if (standardIndex.status === 'failed') {
            return (
                <React.Fragment>
                    <div role="alert">
                        <ErrorDisplay error={intl.formatMessage(standardMessages.loadFailed)} />
                    </div>
                    <div className={classroomStyles.googleImportFooter}>
                        <ClassroomButton dataTestId="classroom-standard-assign-later" onClick={onLeave}>
                            <FormattedMessage {...standardAssignMessages.later} />
                        </ClassroomButton>
                        <ClassroomButton
                            dataTestId="classroom-standard-assign-reload"
                            variant="primary"
                            onClick={onLoadIndex}
                        >
                            <FormattedMessage
                                defaultMessage="Read again"
                                description="Button that reads the list of the standard assignments again after a failure"
                                id="gui.classroom.standardAssign.reload"
                            />
                        </ClassroomButton>
                    </div>
                </React.Fragment>
            );
        }
        return (
            <StandardAssignPicker
                asked={asked}
                classrooms={classrooms}
                index={index}
                items={items}
                onAdd={onAddUnit}
                onAssign={onAssign}
                onChoose={onChooseUnit}
                onLater={onLeave}
            />
        );
    };

    return (
        <div className={styles.mainRelative} data-testid="classroom-phase-teacher-standard-assign">
            <TeacherScreen
                breadcrumbs={[
                    {
                        label: <FormattedMessage {...breadcrumbMessages.top} />,
                        onClick: status === 'running' ? null : onLeave,
                        testId: 'classroom-breadcrumb-class-list',
                    },
                    { label: <FormattedMessage {...standardAssignMessages.crumb} /> },
                ]}
                className={classroomStyles.googleImportScreen}
                title={titleOf(standardAssign)}
            >
                {status === 'choosing' ? (
                    <p
                        className={classroomStyles.standardAssignNote}
                        data-testid="classroom-standard-assign-later-note"
                    >
                        <FormattedMessage
                            defaultMessage="<b>You do not have to decide everything now.</b> You can assign them later too, on the screen of the class."
                            description="On the screen that assigns standard assignments: the teacher does not need to finish it now"
                            id="gui.classroom.standardAssign.laterNote"
                            values={{ b: (chunks) => <strong>{chunks}</strong> }}
                        />
                    </p>
                ) : null}
                {status === 'choosing' ? renderChoosing() : null}
                {status === 'running' ? (
                    <LoadingWhole
                        label={
                            <FormattedMessage
                                defaultMessage="Creating the assignments… {done} / {total}"
                                description="While the standard assignments are made one by one"
                                id="gui.classroom.standardAssign.running"
                                values={{ done: sum(items, 'done'), total: sum(items, 'total') }}
                            />
                        }
                        testId="classroom-standard-assign-running"
                    />
                ) : null}
                {status === 'busy' ? (
                    <StandardAssignBusy message={message} onLeave={onLeave} onRetry={onAssign} />
                ) : null}
                {status === 'stopped' ? (
                    <StandardAssignStopped items={items} message={message} onLeave={onLeave} onRetry={onAssign} />
                ) : null}
                {status === 'done' ? <StandardAssignDone index={index} items={items} onFinish={onLeave} /> : null}
            </TeacherScreen>
        </div>
    );
};

TeacherStandardAssignPhase.propTypes = {
    classrooms: PropTypes.arrayOf(PropTypes.object).isRequired,
    /** From use-standard-assign.js. */
    standardAssign: PropTypes.shape({
        asked: PropTypes.bool,
        imported: PropTypes.bool,
        items: PropTypes.arrayOf(PropTypes.object),
        message: PropTypes.string,
        status: PropTypes.oneOf(['idle', 'choosing', 'running', 'stopped', 'busy', 'done']),
    }).isRequired,
    standardIndex: PropTypes.shape({
        index: PropTypes.object,
        status: PropTypes.oneOf(['loading', 'ready', 'failed']),
    }).isRequired,
    onAddUnit: PropTypes.func.isRequired,
    onAssign: PropTypes.func.isRequired,
    onChooseUnit: PropTypes.func.isRequired,
    onLeave: PropTypes.func.isRequired,
    onLoadIndex: PropTypes.func.isRequired,
};

export default TeacherStandardAssignPhase;
