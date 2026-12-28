/**
 * The classes of Google Classroom to choose from: tiles with a check box, divided by grade (EPIC #5413 P4).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedDate, FormattedMessage, useIntl } from 'react-intl';
import { MAX_SEATS } from '../../lib/classroom-google-import.js';
import styles from './classroom-modal.css';

const messages = defineMessages({
    grade: {
        defaultMessage: 'Grade {grade}',
        description: 'Heading over the Google Classroom classes of one grade on the import screen',
        id: 'gui.classroom.googleImport.grade',
    },
    other: {
        defaultMessage: 'Others',
        description: 'Heading over the Google Classroom classes whose grade cannot be read, below the grades',
        id: 'gui.classroom.googleImport.otherGrade',
    },
    past: {
        defaultMessage: 'Classes named after an earlier school year',
        description: 'Heading over the Google Classroom classes whose name has an earlier school year',
        id: 'gui.classroom.googleImport.pastYear',
    },
    students: {
        defaultMessage: '{count, plural, one {# student} other {# students}}',
        description: 'Number of students on the tile of a Google Classroom class to import',
        id: 'gui.classroom.googleImport.students',
    },
    defaultSeats: {
        defaultMessage: '40 seats (students unknown)',
        description: 'On the tile of a Google Classroom class to import whose students cannot be counted',
        id: 'gui.classroom.googleImport.defaultSeats',
    },
    maxSeats: {
        defaultMessage: '50 seats ({count, plural, one {# student} other {# students}})',
        description:
            'On the tile of a Google Classroom class to import with more students than the 50 seats a class can have',
        id: 'gui.classroom.googleImport.maxSeats',
    },
    sectionAndSeats: {
        defaultMessage: '{section}, {seats}',
        description:
            'The section and the number of students (or seats) on the tile of a Google Classroom class to import',
        id: 'gui.classroom.googleImport.sectionAndSeats',
    },
});

const headingOf = (key) => {
    if (key === 'all') return null;
    if (key === 'past') return <FormattedMessage {...messages.past} />;
    if (key === 'other') return <FormattedMessage {...messages.other} />;
    return <FormattedMessage {...messages.grade} values={{ grade: key }} />;
};

// The seats are the students, except when they are unknown (40) or more than a class can have (50).
const seatsMessageOf = (studentCount) => {
    if (!(studentCount > 0)) return messages.defaultSeats;
    return studentCount > MAX_SEATS ? messages.maxSeats : messages.students;
};

const CourseTile = ({ item, selected, onToggle }) => {
    const { course, imported, importedArchived, importedBefore, selectable, showCreated } = item;
    const { courseId, name, section, studentCount, creationTime } = course;
    const handleChange = useCallback(() => onToggle(courseId), [courseId, onToggle]);
    const intl = useIntl();
    const seats = intl.formatMessage(seatsMessageOf(studentCount), { count: studentCount });
    const detail = section ? intl.formatMessage(messages.sectionAndSeats, { section, seats }) : seats;
    return (
        <label
            className={classNames(styles.courseTile, {
                [styles.courseTileSelected]: selected,
                [styles.courseTileDisabled]: !selectable,
            })}
            data-course-id={courseId}
            data-testid={`classroom-google-course-${courseId}`}
        >
            <input
                checked={selected}
                data-testid={`classroom-google-course-check-${courseId}`}
                disabled={!selectable}
                type="checkbox"
                onChange={handleChange}
            />
            <span className={styles.courseTileBody}>
                <span className={styles.courseTileName} title={name}>
                    {name}
                </span>
                {/* Only a long section is cut, never the seats: the whole of it is in the tooltip.
                    formatMessage, as FormattedMessage wraps its parts in one more span, which would not shrink. */}
                <span className={styles.courseTileDetail} title={detail}>
                    {section
                        ? intl.formatMessage(messages.sectionAndSeats, {
                              section: <span className={styles.courseTileSection}>{section}</span>,
                              seats: <span className={styles.courseTileSeats}>{seats}</span>,
                          })
                        : seats}
                </span>
                {showCreated ? (
                    <span className={styles.courseTileCreated}>
                        <FormattedMessage
                            defaultMessage="Made in Classroom in {month}"
                            description="When a Google Classroom class was made, to tell two classes of the same name apart"
                            id="gui.classroom.googleImport.created"
                            values={{ month: <FormattedDate month="long" value={creationTime} year="numeric" /> }}
                        />
                    </span>
                ) : null}
                {imported ? (
                    <span
                        className={styles.courseTileImported}
                        data-testid={`classroom-google-course-imported-${courseId}`}
                    >
                        <FormattedMessage
                            defaultMessage="Imported"
                            description="Badge on a Google Classroom course that was already imported"
                            id="gui.classroom.management.importedBadge"
                        />
                    </span>
                ) : null}
                {importedArchived ? (
                    <span
                        className={styles.courseTileImported}
                        data-testid={`classroom-google-course-archived-${courseId}`}
                    >
                        <FormattedMessage
                            defaultMessage="Imported and archived"
                            description="Badge on a Google Classroom class imported this school year whose class was archived; it can be imported again"
                            id="gui.classroom.googleImport.importedArchived"
                        />
                    </span>
                ) : null}
                {importedBefore ? (
                    <span className={styles.courseTileImported}>
                        <FormattedMessage
                            defaultMessage="Imported in an earlier school year"
                            description="Badge on a Google Classroom class imported in an earlier school year; it can be imported again"
                            id="gui.classroom.googleImport.importedBefore"
                        />
                    </span>
                ) : null}
            </span>
        </label>
    );
};

CourseTile.propTypes = {
    item: PropTypes.shape({
        course: PropTypes.shape({
            courseId: PropTypes.string,
            creationTime: PropTypes.string,
            name: PropTypes.string,
            section: PropTypes.string,
            studentCount: PropTypes.number,
        }),
        imported: PropTypes.bool,
        importedArchived: PropTypes.bool,
        importedBefore: PropTypes.bool,
        selectable: PropTypes.bool,
        showCreated: PropTypes.bool,
    }).isRequired,
    onToggle: PropTypes.func.isRequired,
    selected: PropTypes.bool,
};

const GoogleCourseList = ({ sections, selectedIds, onToggle }) => (
    <React.Fragment>
        {sections.map(({ key, items }) => {
            const heading = headingOf(key);
            return (
                <section key={key}>
                    {heading ? <h3 className={styles.courseGroupHeading}>{heading}</h3> : null}
                    <div className={styles.courseTileGrid}>
                        {items.map((item) => (
                            <CourseTile
                                key={item.course.courseId}
                                item={item}
                                selected={selectedIds.has(item.course.courseId)}
                                onToggle={onToggle}
                            />
                        ))}
                    </div>
                </section>
            );
        })}
    </React.Fragment>
);

GoogleCourseList.propTypes = {
    onToggle: PropTypes.func.isRequired,
    /** From groupCourses (lib/classroom-google-import.js). */
    sections: PropTypes.arrayOf(PropTypes.object).isRequired,
    selectedIds: PropTypes.instanceOf(Set).isRequired,
};

export default GoogleCourseList;
