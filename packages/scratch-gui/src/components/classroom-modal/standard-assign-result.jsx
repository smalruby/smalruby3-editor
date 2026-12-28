/**
 * After making the standard assignments: what each class got, or what is left when it stopped in the middle, or that
 * another tab is making them (EPIC #5413 P7・P8・P13).
 */
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, FormattedMessage } from 'react-intl';
import { standardTimesOf } from '../../lib/classroom-standard-assignments.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import { classNameOf, standardAssignMessages } from './standard-assign-messages.js';

const SEAT_MESSAGES = defineMessages({
    unknown: {
        defaultMessage:
            'The students could not be counted, so the class has 40 seats. You can change it in the class settings.',
        description: 'An imported class whose number of students could not be read',
        id: 'gui.classroom.standardAssign.seatsUnknown',
    },
    over: {
        defaultMessage: 'There are more than 50 students, so the class has 50 seats.',
        description: 'An imported class with more students than a class can have seats',
        id: 'gui.classroom.standardAssign.seatsOver',
    },
});

const ResultRow = ({ children, item }) => (
    <li data-testid={`classroom-standard-assign-item-${item.group.groupId}`}>
        <span className={styles.googleImportResultName}>{classNameOf(item.group)}</span>
        <div className={styles.standardAssignChoices}>{children}</div>
    </li>
);

ResultRow.propTypes = {
    children: PropTypes.node,
    item: PropTypes.object.isRequired,
};

const RetryButton = ({ onRetry }) => (
    <ClassroomButton dataTestId="classroom-standard-assign-retry" variant="primary" onClick={onRetry}>
        <FormattedMessage
            defaultMessage="Create the rest"
            description="Button that makes only the standard assignments that are left"
            id="gui.classroom.standardAssign.retry"
        />
    </ClassroomButton>
);

RetryButton.propTypes = {
    onRetry: PropTypes.func.isRequired,
};

const ToClassList = () => (
    <FormattedMessage
        defaultMessage="To the class list"
        description="Button that goes to the class list when the classes are ready"
        id="gui.classroom.standardAssign.finish"
    />
);

const StandardAssignStopped = ({ items, message, onLeave, onRetry }) => (
    <React.Fragment>
        <div role="alert">
            <ErrorDisplay error={message} />
        </div>
        <div className={styles.googleImportScroll}>
            <ul className={styles.googleImportResults}>
                {items
                    .filter((i) => i.units.length > 0)
                    .map((item) => (
                        <ResultRow key={item.group.groupId} item={item}>
                            {item.done >= item.total ? (
                                <FormattedMessage
                                    defaultMessage="✓ {count, plural, one {# assignment} other {# assignments}} created"
                                    description="A class whose standard assignments are all made"
                                    id="gui.classroom.standardAssign.itemDone"
                                    values={{ count: item.total }}
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="{left} left (of {total})"
                                    description="How many standard assignments of a class are not made yet"
                                    id="gui.classroom.standardAssign.itemLeft"
                                    values={{ left: item.total - item.done, total: item.total }}
                                />
                            )}
                        </ResultRow>
                    ))}
            </ul>
        </div>
        <div className={styles.googleImportFooter}>
            <ClassroomButton dataTestId="classroom-standard-assign-leave" onClick={onLeave}>
                <FormattedMessage
                    defaultMessage="Go on later"
                    description="Button that leaves the rest of the standard assignments for later"
                    id="gui.classroom.standardAssign.leave"
                />
            </ClassroomButton>
            <RetryButton onRetry={onRetry} />
        </div>
    </React.Fragment>
);

StandardAssignStopped.propTypes = {
    items: PropTypes.arrayOf(PropTypes.object).isRequired,
    message: PropTypes.string,
    onLeave: PropTypes.func.isRequired,
    onRetry: PropTypes.func.isRequired,
};

// Another tab is making them: nothing is wrong, and how many are left is not known here.
const StandardAssignBusy = ({ message, onLeave, onRetry }) => (
    <React.Fragment>
        <p className={styles.standardAssignNote} data-testid="classroom-standard-assign-busy" role="status">
            {message}
        </p>
        <div className={styles.googleImportFooter}>
            <ClassroomButton dataTestId="classroom-standard-assign-leave" onClick={onLeave}>
                <ToClassList />
            </ClassroomButton>
            <RetryButton onRetry={onRetry} />
        </div>
    </React.Fragment>
);

StandardAssignBusy.propTypes = {
    message: PropTypes.string,
    onLeave: PropTypes.func.isRequired,
    onRetry: PropTypes.func.isRequired,
};

const StandardAssignDone = ({ index, items, onFinish }) => (
    <React.Fragment>
        <p className={styles.standardAssignNote} data-testid="classroom-standard-assign-next">
            <FormattedMessage
                defaultMessage="Open the class on the day of the lesson."
                description="What to do next when the classes are ready"
                id="gui.classroom.standardAssign.next"
            />
        </p>
        <div className={styles.googleImportScroll}>
            <ul className={styles.googleImportResults}>
                {items.map((item) => (
                    <ResultRow key={item.group.groupId} item={item}>
                        {item.units.length === 0 ? <FormattedMessage {...standardAssignMessages.nothing} /> : null}
                        {item.units.map((name) => {
                            const unit = index.units.find((u) => u.name === name);
                            return (
                                <span key={name}>
                                    <FormattedMessage
                                        defaultMessage="{title} ({count, plural, one {# assignment} other {# assignments}})"
                                        description="A standard assignment that a class got, and how many assignments it is"
                                        id="gui.classroom.standardAssign.assigned"
                                        values={{ title: unit.title, count: standardTimesOf(unit).length }}
                                    />
                                </span>
                            );
                        })}
                        {item.seats ? (
                            <span className={styles.googleImportNote}>
                                <FormattedMessage {...SEAT_MESSAGES[item.seats]} />
                            </span>
                        ) : null}
                    </ResultRow>
                ))}
            </ul>
        </div>
        <div className={styles.googleImportFooter}>
            <ClassroomButton dataTestId="classroom-standard-assign-finish" variant="primary" onClick={onFinish}>
                <ToClassList />
            </ClassroomButton>
        </div>
    </React.Fragment>
);

StandardAssignDone.propTypes = {
    /** index.json */
    index: PropTypes.object.isRequired,
    items: PropTypes.arrayOf(PropTypes.object).isRequired,
    onFinish: PropTypes.func.isRequired,
};

export { StandardAssignBusy, StandardAssignDone, StandardAssignStopped };
