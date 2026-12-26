/**
 * The course list of the「レッスン」section (#2794): chips for the audience
 * (school grades) and the category on one line, and the courses as rows
 * (subject・grades, the number of challenges, the equipment). The chosen
 * course stays on top of the list, and only the list scrolls, because the
 * lesson panel is short (R6 list exception).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import {
    AUDIENCE_FILTERS,
    CATEGORY_FILTERS,
    assignableCourses,
    courseChallengeCounts,
    courseEquipment,
    courseUsesGenai,
    pickerCourses,
} from '../../lib/classroom-course-picker.js';
import { COURSES, courseAudienceLabel, courseCategoryMessage } from '../../lib/lessons/courses.js';
import styles from './classroom-modal.css';

const messages = defineMessages({
    audience: {
        defaultMessage: 'Grades',
        description: 'Assignment editor: label of the chips that narrow the courses by school grades',
        id: 'gui.classroom.lessonCourses.audience',
    },
    category: {
        defaultMessage: 'Category',
        description: 'Assignment editor: label of the chips that narrow the courses by category',
        id: 'gui.classroom.lessonCourses.category',
    },
    all: {
        defaultMessage: 'All',
        description: 'Assignment editor: chip that does not narrow the courses',
        id: 'gui.classroom.lessonCourses.all',
    },
    'elementary-middle': {
        defaultMessage: 'Grades 3–4',
        description: 'Assignment editor: chip for courses of elementary school grades 3 and 4',
        id: 'gui.classroom.lessonCourses.elementaryMiddle',
    },
    'elementary-upper': {
        defaultMessage: 'Grades 5–6',
        description: 'Assignment editor: chip for courses of elementary school grades 5 and 6',
        id: 'gui.classroom.lessonCourses.elementaryUpper',
    },
    'junior-high': {
        defaultMessage: 'Junior high',
        description: 'Assignment editor: chip for courses of junior high school',
        id: 'gui.classroom.lessonCourses.juniorHigh',
    },
    challenges: {
        defaultMessage: '{total} challenges',
        description: 'Assignment editor: number of challenges of a course in the course list',
        id: 'gui.classroom.lessonCourses.challenges',
    },
    challengesAdvanced: {
        defaultMessage: '{total} challenges ({required} required · {advanced} advanced)',
        description: 'Assignment editor: number of challenges of a course with required and advanced ones',
        id: 'gui.classroom.lessonCourses.challengesAdvanced',
    },
    microbit: {
        defaultMessage: 'Needs a micro:bit',
        description: 'Assignment editor: the course needs a micro:bit',
        id: 'gui.classroom.lessonCourses.equipment.microbit',
    },
    studuino: {
        defaultMessage: 'Needs a Studuino',
        description: 'Assignment editor: the course needs a Studuino board (Artec robot)',
        id: 'gui.classroom.lessonCourses.equipment.studuino',
    },
    akadako: {
        defaultMessage: 'Needs an AkaDako',
        description: 'Assignment editor: the course needs an AkaDako board',
        id: 'gui.classroom.lessonCourses.equipment.akadako',
    },
    genai: {
        defaultMessage: 'Uses generative AI',
        description:
            'Assignment editor: the course uses "Ask generative AI" (the class must be set to use generative AI)',
        id: 'gui.classroom.lessonCourses.genai',
    },
    metaSeparator: {
        defaultMessage: ' · ',
        description:
            'Assignment editor: separator between the audience, equipment and generative AI marks on a course row',
        id: 'gui.classroom.lessonCourses.metaSeparator',
    },
    empty: {
        defaultMessage: 'No course matches. Choose "All" to see every course.',
        description: 'Assignment editor: no course matches the chips',
        id: 'gui.classroom.lessonCourses.empty',
    },
});

const Chip = ({ disabled, label, pressed, testId, value, onClick }) => (
    <button
        aria-pressed={pressed}
        className={classNames(styles.lessonCourseChip, { [styles.lessonCourseChipOn]: pressed })}
        data-testid={testId}
        disabled={disabled}
        type="button"
        value={value}
        onClick={onClick}
    >
        {label}
    </button>
);

Chip.propTypes = {
    disabled: PropTypes.bool,
    label: PropTypes.node.isRequired,
    pressed: PropTypes.bool.isRequired,
    testId: PropTypes.string.isRequired,
    value: PropTypes.string.isRequired,
    onClick: PropTypes.func.isRequired,
};

const ALL = 'all';

const LessonCoursePicker = ({ disabled, label, noneLabel, selectedId, unknownLabel, onSelect }) => {
    const intl = useIntl();
    const [audience, setAudience] = useState(ALL);
    const [category, setCategory] = useState(null);
    const handleAudience = useCallback((e) => setAudience(e.currentTarget.value), []);
    const handleCategory = useCallback(
        (e) => setCategory(e.currentTarget.value === ALL ? null : e.currentTarget.value),
        [],
    );
    const handleSelect = useCallback((e) => onSelect(e.currentTarget.value), [onSelect]);
    const handleNone = useCallback(() => onSelect(null), [onSelect]);

    const rows = pickerCourses(assignableCourses(COURSES), { audience, category }, selectedId);
    const unknown = selectedId && !COURSES.some((c) => c.id === selectedId);

    const countText = (course) => {
        const counts = courseChallengeCounts(course);
        return counts.advanced > 0
            ? intl.formatMessage(messages.challengesAdvanced, counts)
            : intl.formatMessage(messages.challenges, counts);
    };
    const metaText = (course) =>
        [
            courseAudienceLabel(course, intl),
            ...courseEquipment(course).map((key) => intl.formatMessage(messages[key])),
            courseUsesGenai(course) && intl.formatMessage(messages.genai),
        ]
            .filter(Boolean)
            // 学年の文（gui.lessons.audience.label）と同じ区切り（en「 · 」・ja「・」）にそろえる（#4386）
            .join(intl.formatMessage(messages.metaSeparator));

    return (
        <div className={styles.lessonCoursePicker} data-testid="classroom-lesson-course">
            {/* 「レッスンを使わない」 sits on the label's line so the chips fit on one line at 1300px. */}
            <div className={styles.lessonCourseHead}>
                {label}
                <Chip
                    disabled={disabled}
                    label={noneLabel}
                    pressed={!selectedId}
                    testId="classroom-lesson-course-none"
                    value=""
                    onClick={handleNone}
                />
            </div>
            <div className={styles.lessonCourseFilters}>
                <span className={styles.lessonCourseFilterLabel}>{intl.formatMessage(messages.audience)}</span>
                {AUDIENCE_FILTERS.map((f) => (
                    <Chip
                        key={f.id}
                        label={intl.formatMessage(f.id === ALL ? messages.all : messages[f.id])}
                        pressed={audience === f.id}
                        testId={`classroom-lesson-course-audience-${f.id}`}
                        value={f.id}
                        onClick={handleAudience}
                    />
                ))}
                <span className={styles.lessonCourseFilterLabel}>{intl.formatMessage(messages.category)}</span>
                {CATEGORY_FILTERS.map((c) => (
                    <Chip
                        key={c || ALL}
                        label={intl.formatMessage(c ? courseCategoryMessage(c) : messages.all)}
                        pressed={category === c}
                        testId={`classroom-lesson-course-category-${c || ALL}`}
                        value={c || ALL}
                        onClick={handleCategory}
                    />
                ))}
            </div>
            {/* Only this frame scrolls (the courses are a list: R6 exception). */}
            <div className={styles.lessonCourseList} data-testid="classroom-lesson-course-list" role="list">
                {unknown && (
                    <div
                        aria-current="true"
                        className={classNames(styles.lessonCourseRow, styles.lessonCourseRowOn)}
                        data-testid="classroom-lesson-course-unknown"
                        role="listitem"
                    >
                        <span className={styles.lessonCourseName}>{unknownLabel}</span>
                    </div>
                )}
                {rows.map((course) => {
                    const pressed = course.id === selectedId;
                    return (
                        <div key={course.id} role="listitem">
                            <button
                                aria-pressed={pressed}
                                className={classNames(styles.lessonCourseRow, {
                                    [styles.lessonCourseRowOn]: pressed,
                                })}
                                data-testid={`classroom-lesson-course-${course.id}`}
                                disabled={disabled}
                                type="button"
                                value={course.id}
                                onClick={handleSelect}
                            >
                                <span className={styles.lessonCourseName}>{intl.formatMessage(course.name)}</span>
                                <span className={styles.lessonCourseCount}>{countText(course)}</span>
                                <span className={styles.lessonCourseMeta}>{metaText(course)}</span>
                            </button>
                        </div>
                    );
                })}
            </div>
            {rows.length === 0 && !unknown && (
                <p className={styles.lessonHint} data-testid="classroom-lesson-course-empty">
                    {intl.formatMessage(messages.empty)}
                </p>
            )}
        </div>
    );
};

LessonCoursePicker.propTypes = {
    disabled: PropTypes.bool,
    // The「コース」label, shown on the same line as「レッスンを使わない」
    label: PropTypes.node,
    // 「レッスンを使わない」
    noneLabel: PropTypes.string.isRequired,
    // The draft's course id (null = no lesson).
    selectedId: PropTypes.string,
    // The name shown for a course this version does not have.
    unknownLabel: PropTypes.string.isRequired,
    // Called with the course id, or null for「レッスンを使わない」.
    onSelect: PropTypes.func.isRequired,
};

export default LessonCoursePicker;
