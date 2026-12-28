/**
 * The import of Google Classroom classes going on, stopped in the middle, or not started because another tab is
 * importing (EPIC #5413 P7).
 */
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import { LoadingWhole } from '../loading/loading.jsx';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';

const GoogleImportProgress = ({ googleImport, onGoOn, onLeave, onRetry }) => {
    const { status, items, message } = googleImport;
    const doneCount = items.filter((i) => i.group).length;
    if (status === 'running') {
        return (
            <LoadingWhole
                label={
                    <FormattedMessage
                        defaultMessage="Importing… {done} / {total}"
                        description="While Google Classroom classes are imported one by one"
                        id="gui.classroom.googleImport.importing"
                        values={{ done: doneCount, total: items.length }}
                    />
                }
                testId="classroom-google-importing"
            />
        );
    }
    return (
        <React.Fragment>
            {status === 'busy' ? (
                // Nothing is wrong, and which classes are left is not known here.
                <p className={styles.standardAssignNote} data-testid="classroom-google-import-busy" role="status">
                    {message}
                </p>
            ) : (
                <React.Fragment>
                    <div role="alert">
                        <ErrorDisplay error={message} />
                    </div>
                    <div className={styles.googleImportScroll}>
                        <ul className={styles.googleImportResults}>
                            {items.map(({ course, group }) => (
                                <li
                                    key={course.courseId}
                                    data-testid={`classroom-google-import-item-${course.courseId}`}
                                >
                                    <span className={styles.googleImportResultName}>
                                        {[course.name, course.section].filter(Boolean).join(' ')}
                                    </span>
                                    {group ? (
                                        <FormattedMessage
                                            defaultMessage="✓ Imported"
                                            description="A Google Classroom class that was imported before the import stopped"
                                            id="gui.classroom.googleImport.itemDone"
                                        />
                                    ) : (
                                        <FormattedMessage
                                            defaultMessage="Not yet"
                                            description="A Google Classroom class that is not imported yet because the import stopped"
                                            id="gui.classroom.googleImport.itemLeft"
                                        />
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                </React.Fragment>
            )}
            <div className={styles.googleImportFooter}>
                <ClassroomButton
                    dataTestId="classroom-google-import-leave"
                    onClick={doneCount > 0 ? onGoOn : onLeave}
                >
                    {doneCount > 0 ? (
                        <FormattedMessage
                            defaultMessage="Go on with the imported ones"
                            description="Leave a stopped import and use the classes imported so far"
                            id="gui.classroom.googleImport.goOn"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Back to the class list"
                            description="Leave a stopped import when no class was imported"
                            id="gui.classroom.googleImport.backToList"
                        />
                    )}
                </ClassroomButton>
                <ClassroomButton dataTestId="classroom-google-import-retry" variant="primary" onClick={onRetry}>
                    <FormattedMessage
                        defaultMessage="Import the rest"
                        description="Import only the classes that were left when the import stopped"
                        id="gui.classroom.googleImport.importRest"
                    />
                </ClassroomButton>
            </div>
        </React.Fragment>
    );
};

GoogleImportProgress.propTypes = {
    /** From use-google-class-import.js, not idle. */
    googleImport: PropTypes.shape({
        items: PropTypes.arrayOf(PropTypes.object),
        message: PropTypes.string,
        status: PropTypes.oneOf(['running', 'busy', 'stopped']),
    }).isRequired,
    /** Go on to the next screen with the classes imported so far. */
    onGoOn: PropTypes.func.isRequired,
    onLeave: PropTypes.func.isRequired,
    onRetry: PropTypes.func.isRequired,
};

export default GoogleImportProgress;
