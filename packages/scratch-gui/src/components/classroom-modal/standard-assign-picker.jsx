/**
 * Choose standard assignments for each class (EPIC #5413 P5・P9・P12). Nothing is chosen at first.
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import useStandardEditions from '../../containers/use-standard-editions.js';
import { standardTimesOf } from '../../lib/classroom-standard-assignments.js';
import { standardMessages } from '../../lib/classroom-standard-messages.js';
import { isUnitCreated } from '../../lib/classroom-standard-plan.js';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import { classNameOf, standardAssignMessages } from './standard-assign-messages.js';

const messages = defineMessages({
    second: {
        defaultMessage: 'Second standard assignment of {name}',
        description: 'Accessible name of the select of the second standard assignment of a class',
        id: 'gui.classroom.standardAssign.second',
    },
    choose: {
        defaultMessage: 'Choose one',
        description: 'The added second standard assignment of a class is not chosen yet',
        id: 'gui.classroom.standardAssign.choose',
    },
    edition: {
        defaultMessage: '{title} ({year})',
        description: 'A standard assignment to choose for a class, with its school year ("2026 edition")',
        id: 'gui.classroom.standardAssign.edition',
    },
    created: {
        defaultMessage: '{title} (already created)',
        description: 'A standard assignment that the class already has; it cannot be chosen',
        id: 'gui.classroom.standardAssign.created',
    },
});

const SCHOOLS = [
    ['es', standardMessages.schoolEs],
    ['jhs', standardMessages.schoolJhs],
    ['hs', standardMessages.schoolHs],
];

const hasTimes = (unit) => standardTimesOf(unit).length > 0;

// The title with the school year. A new edition has the year in its title already: do not say it twice.
const editionTitle = (intl, { schoolYear, title }) => {
    if (!schoolYear) return title;
    const year = intl.formatMessage(standardMessages.schoolYear, { year: schoolYear });
    return title.includes(year) ? title : intl.formatMessage(messages.edition, { title, year });
};

const UnitSelect = ({ createdUnits, editions, invalid, item, slot, onChoose }) => {
    const intl = useIntl();
    const { groupId } = item.group;
    const value = item.units[slot];
    const handleChange = useCallback((e) => onChoose(groupId, slot, e.target.value), [groupId, slot, onChoose]);
    const waiting = value === null;
    const id = `classroom-standard-assign-select-${groupId}-${slot + 1}`;
    const groups = [
        ...SCHOOLS.map(([school, label]) => [school, label, editions.front.filter((u) => u.schoolType === school)]),
        ['previous', standardMessages.previousEditions, editions.previous],
    ];
    return (
        <select
            aria-describedby={invalid ? `${id}-error` : null}
            aria-invalid={invalid || null}
            aria-label={slot > 0 ? intl.formatMessage(messages.second, { name: classNameOf(item.group) }) : null}
            className={styles.input}
            data-testid={id}
            id={id}
            value={waiting ? 'waiting' : value || ''}
            onChange={handleChange}
        >
            {waiting ? (
                <option disabled value="waiting">
                    {intl.formatMessage(messages.choose)}
                </option>
            ) : null}
            <option value="">{intl.formatMessage(standardAssignMessages.nothing)}</option>
            {groups.map(([key, label, units]) =>
                units.length > 0 ? (
                    <optgroup key={key} label={intl.formatMessage(label)}>
                        {units.map((unit) => {
                            const created = createdUnits.includes(unit.name);
                            const inOther = item.units.some((name, i) => i !== slot && name === unit.name);
                            const title = editionTitle(intl, unit);
                            return (
                                <option key={unit.name} disabled={created || inOther} value={unit.name}>
                                    {created ? intl.formatMessage(messages.created, { title }) : title}
                                </option>
                            );
                        })}
                    </optgroup>
                ) : null,
            )}
        </select>
    );
};

const editionsShape = PropTypes.shape({
    front: PropTypes.arrayOf(PropTypes.object).isRequired,
    previous: PropTypes.arrayOf(PropTypes.object).isRequired,
});

UnitSelect.propTypes = {
    createdUnits: PropTypes.arrayOf(PropTypes.string).isRequired,
    editions: editionsShape.isRequired,
    invalid: PropTypes.bool,
    item: PropTypes.object.isRequired,
    slot: PropTypes.number.isRequired,
    onChoose: PropTypes.func.isRequired,
};

const ClassRow = ({ asked, classrooms, editions, index, item, onAdd, onChoose }) => {
    const { groupId } = item.group;
    const units = [...editions.front, ...editions.previous];
    const mine = classrooms.filter((c) => c.groupId === groupId);
    const createdUnits = units.filter((u) => isUnitCreated(index, u, mine)).map((u) => u.name);
    const left = units.filter((u) => !createdUnits.includes(u.name) && !item.units.includes(u.name));
    const invalid = asked && item.units.includes(null);
    const handleAdd = useCallback(() => onAdd(groupId), [groupId, onAdd]);
    const select = { createdUnits, editions, item, onChoose };
    return (
        <li className={styles.standardAssignRow}>
            <label
                className={styles.googleImportResultName}
                htmlFor={`classroom-standard-assign-select-${groupId}-1`}
            >
                {classNameOf(item.group)}
            </label>
            <div className={styles.standardAssignChoices}>
                <UnitSelect {...select} slot={0} />
                {item.units.length > 1 ? <UnitSelect {...select} invalid={invalid} slot={1} /> : null}
                {invalid ? (
                    <p
                        className={styles.standardAssignMissing}
                        id={`classroom-standard-assign-select-${groupId}-2-error`}
                        role="alert"
                    >
                        <FormattedMessage
                            defaultMessage='Choose the second standard assignment. To leave it out, choose "Do nothing".'
                            description="The teacher added a second standard assignment to a class and did not choose it"
                            id="gui.classroom.standardAssign.secondMissing"
                        />
                    </p>
                ) : null}
                {item.units.length === 1 && left.length > 0 ? (
                    <ClassroomButton
                        className={styles.standardAssignAdd}
                        dataTestId={`classroom-standard-assign-add-${groupId}`}
                        variant="text"
                        onClick={handleAdd}
                    >
                        <FormattedMessage
                            defaultMessage="＋ Add a second standard assignment"
                            description="Button that adds a second standard assignment to a class"
                            id="gui.classroom.standardAssign.add"
                        />
                    </ClassroomButton>
                ) : null}
            </div>
        </li>
    );
};

ClassRow.propTypes = {
    asked: PropTypes.bool,
    classrooms: PropTypes.arrayOf(PropTypes.object).isRequired,
    editions: editionsShape.isRequired,
    index: PropTypes.object.isRequired,
    item: PropTypes.object.isRequired,
    onAdd: PropTypes.func.isRequired,
    onChoose: PropTypes.func.isRequired,
};

const StandardAssignPicker = ({ asked, classrooms, index, items, onAdd, onAssign, onChoose, onLater }) => {
    const count = items.filter((i) => i.units.length > 0).length;
    const { front, previous } = useStandardEditions(index);
    const editions = { front: front.filter(hasTimes), previous: previous.filter(hasTimes) };
    const listRef = useRef(null);
    // To the first one left open; again when pressed again (the list may have been scrolled meanwhile).
    const goToMissing = useCallback(() => {
        const missing = asked && listRef.current.querySelector('[aria-invalid="true"]');
        if (missing) missing.focus();
    }, [asked]);
    useEffect(goToMissing, [goToMissing]);
    const handleSubmit = useCallback(() => {
        onAssign();
        goToMissing();
    }, [goToMissing, onAssign]);
    return (
        <React.Fragment>
            {/* The number of classes is not ours to decide: only this frame scrolls (R6). */}
            <div className={styles.googleImportScroll} data-testid="classroom-standard-assign-scroll">
                <ul className={styles.googleImportResults} ref={listRef}>
                    {items.map((item) => (
                        <ClassRow
                            key={item.group.groupId}
                            asked={asked}
                            classrooms={classrooms}
                            editions={editions}
                            index={index}
                            item={item}
                            onAdd={onAdd}
                            onChoose={onChoose}
                        />
                    ))}
                </ul>
            </div>
            <div className={styles.googleImportFooter}>
                <ClassroomButton dataTestId="classroom-standard-assign-later" onClick={onLater}>
                    <FormattedMessage {...standardAssignMessages.later} />
                </ClassroomButton>
                <ClassroomButton
                    dataTestId="classroom-standard-assign-submit"
                    disabled={count === 0}
                    variant="primary"
                    onClick={handleSubmit}
                >
                    {count > 0 ? (
                        <FormattedMessage
                            defaultMessage="Create assignments in {count, plural, one {# class} other {# classes}}"
                            description="Button that makes the chosen standard assignments in the classes"
                            id="gui.classroom.standardAssign.submit"
                            values={{ count }}
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Create assignments"
                            description="Button that makes the chosen standard assignments, while none is chosen"
                            id="gui.classroom.standardAssign.submitNone"
                        />
                    )}
                </ClassroomButton>
            </div>
        </React.Fragment>
    );
};

StandardAssignPicker.propTypes = {
    asked: PropTypes.bool,
    /** The assignments of the teacher: what a class already has cannot be chosen. */
    classrooms: PropTypes.arrayOf(PropTypes.object).isRequired,
    /** index.json */
    index: PropTypes.object.isRequired,
    items: PropTypes.arrayOf(PropTypes.object).isRequired,
    onAdd: PropTypes.func.isRequired,
    onAssign: PropTypes.func.isRequired,
    onChoose: PropTypes.func.isRequired,
    onLater: PropTypes.func.isRequired,
};

export default StandardAssignPicker;
