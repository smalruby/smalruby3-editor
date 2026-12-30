/** Words that several parts of assigning standard assignments share (EPIC #5413). */
import { defineMessages } from 'react-intl';

const standardAssignMessages = defineMessages({
    crumb: {
        defaultMessage: 'Assign standard assignments',
        description: 'Breadcrumb, and title for several classes, of the screen that assigns standard assignments',
        id: 'gui.classroom.standardAssign.crumb',
    },
    titleImported: {
        defaultMessage:
            'Imported {count, plural, one {# class} other {# classes}}. Do you want to assign standard assignments?',
        description: 'Title of the screen that assigns standard assignments, right after the import',
        id: 'gui.classroom.standardAssign.titleImported',
    },
    titleOne: {
        defaultMessage: 'Assign standard assignments to {name}',
        description: 'Title of the screen that assigns standard assignments, for one class',
        id: 'gui.classroom.standardAssign.titleOne',
    },
    titleStopped: {
        defaultMessage: 'Creating the assignments stopped in the middle',
        description: 'Title when making the standard assignments stopped in the middle',
        id: 'gui.classroom.standardAssign.titleStopped',
    },
    titleDone: {
        defaultMessage: '✓ Your classes are ready',
        description: 'Title when the classes and their standard assignments are ready',
        id: 'gui.classroom.standardAssign.titleDone',
    },
    nothing: {
        defaultMessage: 'Do nothing',
        description: 'No standard assignment for this class',
        id: 'gui.classroom.standardAssign.nothing',
    },
    later: {
        defaultMessage: 'Decide later',
        description: 'Button that leaves the screen without assigning standard assignments now',
        id: 'gui.classroom.standardAssign.later',
    },
});

/**
 * @param {{name: string, section: ?string}} group - the class
 * @returns {string} its name with the section, as on the screen before (the import)
 */
const classNameOf = (group) => [group.name, group.section].filter(Boolean).join(' ');

export { classNameOf, standardAssignMessages };
