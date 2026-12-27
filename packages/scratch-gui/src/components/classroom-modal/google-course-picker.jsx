/**
 * Search the classes of Google Classroom and choose the ones to import together (EPIC #5413 P2・P3・P4).
 */
import PropTypes from 'prop-types';
import React, { useCallback, useMemo, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { loadGoogleImportSearch, saveGoogleImportSearch } from '../../lib/classroom-google-import-storage.js';
import { classifyCourses, groupCourses, matchCourses } from '../../lib/classroom-google-import.js';
import { currentSchoolYear } from '../../lib/classroom-school-year.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import GoogleCourseList from './google-course-list.jsx';
import { googleImportMessages } from './google-import-messages.js';

const messages = defineMessages({
    defaultSearch: {
        defaultMessage: 'Technology',
        description: 'Word in the search box of the Google Classroom import at first: the name of the subject',
        id: 'gui.classroom.googleImport.defaultSearch',
    },
    matching: {
        defaultMessage: 'Showing only the classes that match "{query}". Clear the box to see all the classes.',
        description: 'Under the search box of the Google Classroom import',
        id: 'gui.classroom.googleImport.matching',
    },
    noMatch: {
        defaultMessage: 'No class matches "{query}", so all the classes are shown.',
        description: 'Under the search box of the Google Classroom import when nothing matches',
        id: 'gui.classroom.googleImport.noMatch',
    },
    all: {
        defaultMessage: 'Showing all the classes.',
        description: 'Under the search box of the Google Classroom import when the box is empty',
        id: 'gui.classroom.googleImport.showingAll',
    },
});

const GoogleCoursePicker = ({ courses, groups, idToken, onCancel, onImport }) => {
    const intl = useIntl();
    const [query, setQuery] = useState(
        () => loadGoogleImportSearch(idToken) ?? intl.formatMessage(messages.defaultSearch),
    );
    const [selectedIds, setSelectedIds] = useState(() => new Set());

    const handleQueryChange = useCallback(
        (e) => {
            setQuery(e.target.value);
            saveGoogleImportSearch(idToken, e.target.value);
        },
        [idToken],
    );
    const handleToggle = useCallback((courseId) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (!next.delete(courseId)) next.add(courseId);
            return next;
        });
    }, []);

    const items = useMemo(() => classifyCourses(courses, { groups, year: currentSchoolYear() }), [courses, groups]);
    const { courses: matched, fallback } = useMemo(() => matchCourses(courses, query), [courses, query]);
    const shownIds = new Set(matched.map((c) => c.courseId));
    const shown = items.filter((i) => shownIds.has(i.course.courseId));
    // A class that turned out to be imported already (the class list was read again) is not chosen any more.
    const chosen = items.filter((i) => i.selectable && selectedIds.has(i.course.courseId));
    const chosenIds = new Set(chosen.map((i) => i.course.courseId));
    const hiddenCount = chosen.filter((i) => !shownIds.has(i.course.courseId)).length;
    const autoIds = shown.filter((i) => i.auto).map((i) => i.course.courseId);
    const allSelected = autoIds.every((id) => chosenIds.has(id));

    const handleToggleAll = useCallback(() => {
        const next = new Set(chosenIds);
        for (const id of autoIds) {
            if (allSelected) next.delete(id);
            else next.add(id);
        }
        setSelectedIds(next);
    }, [allSelected, autoIds, chosenIds]);
    const handleImport = useCallback(() => onImport(chosen.map((i) => i.course)), [chosen, onImport]);

    let note = messages.all;
    if (fallback) note = messages.noMatch;
    else if (query.trim()) note = messages.matching;

    return (
        <React.Fragment>
            <div className={styles.googleImportSearch}>
                <label className={styles.googleImportSearchField}>
                    <span className={styles.classFieldLabel}>
                        <FormattedMessage
                            defaultMessage="Find a class"
                            description="Label of the search box of the Google Classroom import"
                            id="gui.classroom.googleImport.searchLabel"
                        />
                    </span>
                    <input
                        className={styles.input}
                        data-testid="classroom-google-search"
                        type="text"
                        value={query}
                        onChange={handleQueryChange}
                    />
                </label>
                <p className={styles.googleImportNote} data-testid="classroom-google-search-note" role="status">
                    {intl.formatMessage(note, { query: query.trim() })}
                </p>
            </div>
            {autoIds.length > 0 ? (
                <label className={styles.googleImportAll}>
                    <input
                        checked={allSelected}
                        data-testid="classroom-google-select-all"
                        type="checkbox"
                        onChange={handleToggleAll}
                    />
                    <FormattedMessage
                        defaultMessage="Select all ({count, plural, one {# class} other {# classes}})"
                        description="Check box that chooses every shown Google Classroom class of this school year"
                        id="gui.classroom.googleImport.selectAll"
                        values={{ count: autoIds.length }}
                    />
                </label>
            ) : null}
            {/* The number of classes is not ours to decide: only this frame scrolls (R6). */}
            <div className={styles.googleImportScroll} data-testid="classroom-google-course-scroll">
                <GoogleCourseList sections={groupCourses(shown)} selectedIds={chosenIds} onToggle={handleToggle} />
            </div>
            <div className={styles.googleImportFooter}>
                <ClassroomButton dataTestId="classroom-google-import-cancel" onClick={onCancel}>
                    <FormattedMessage {...googleImportMessages.cancel} />
                </ClassroomButton>
                {hiddenCount > 0 ? (
                    <span
                        className={styles.googleImportNote}
                        data-testid="classroom-google-hidden-selected"
                        role="status"
                    >
                        <FormattedMessage
                            defaultMessage="{count, plural, one {# class} other {# classes}} not shown now {count, plural, one {is} other {are}} also selected."
                            description="Next to the import button: chosen classes that the search box hides"
                            id="gui.classroom.googleImport.hiddenSelected"
                            values={{ count: hiddenCount }}
                        />
                    </span>
                ) : null}
                <ClassroomButton
                    dataTestId="classroom-google-import-confirm"
                    disabled={chosen.length === 0}
                    variant="primary"
                    onClick={handleImport}
                >
                    {chosen.length > 0 ? (
                        <FormattedMessage
                            defaultMessage="Import {count, plural, one {# class} other {# classes}}"
                            description="Button that imports the chosen Google Classroom classes"
                            id="gui.classroom.googleImport.importCount"
                            values={{ count: chosen.length }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Import classes"
                            description="Button that imports the chosen Google Classroom classes, while none is chosen"
                            id="gui.classroom.googleImport.importNone"
                        />
                    )}
                </ClassroomButton>
            </div>
        </React.Fragment>
    );
};

GoogleCoursePicker.propTypes = {
    courses: PropTypes.arrayOf(PropTypes.object).isRequired,
    groups: PropTypes.arrayOf(PropTypes.object).isRequired,
    idToken: PropTypes.string,
    onCancel: PropTypes.func.isRequired,
    onImport: PropTypes.func.isRequired,
};

export default GoogleCoursePicker;
