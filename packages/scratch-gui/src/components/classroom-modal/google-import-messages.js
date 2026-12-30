/** Words that several parts of the Google Classroom import share (EPIC #5413). */
import { defineMessages } from 'react-intl';

const googleImportMessages = defineMessages({
    crumb: {
        defaultMessage: 'Import from Google Classroom',
        description: 'Breadcrumb of the GC import view, and its title while the classes are imported',
        id: 'gui.classroom.breadcrumbs.importGc',
    },
    title: {
        defaultMessage: 'Choose the classes to import',
        description: 'Title of the screen to choose Google Classroom classes to import',
        id: 'gui.classroom.googleImport.title',
    },
    stoppedTitle: {
        defaultMessage: 'The import stopped in the middle',
        description: 'Title when the import of Google Classroom classes stopped in the middle',
        id: 'gui.classroom.googleImport.stoppedTitle',
    },
    cancel: {
        defaultMessage: 'Cancel',
        description: 'Cancel the Google Classroom import and go back to the class list',
        id: 'gui.classroom.management.importCancel',
    },
    createOwn: {
        defaultMessage: 'Create a class yourself',
        description: 'Button to make a class by hand instead of importing it from Google Classroom',
        id: 'gui.classroom.googleImport.createOwn',
    },
    lead: {
        defaultMessage: 'Import your classes of the {year} school year from Google Classroom.',
        description: 'On the class list when the teacher has no class of this school year',
        id: 'gui.classroom.googleImport.lead',
    },
    leadButton: {
        defaultMessage: 'Import classes from Google Classroom',
        description: 'Main button of the class list when the teacher has no class of this school year',
        id: 'gui.classroom.googleImport.leadButton',
    },
});

export { googleImportMessages };
