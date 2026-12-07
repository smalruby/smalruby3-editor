/**
 * 標準課題の言葉（#3036・#3037）。課題のページに書く言葉は、作るとき（「標準課題から作成」）と
 * ［新しい版の内容にする］で同じものを使うので、部品とフックの両方から読めるようにここに置く。
 */
import { defineMessages } from 'react-intl';

export const standardMessages = defineMessages({
    title: {
        defaultMessage: 'Create from a standard assignment',
        description: 'Title of the screen that creates assignments from the standard assignments (#3036)',
        id: 'gui.classroom.standard.title',
    },
    crumb: {
        defaultMessage: 'Standard assignments',
        description: 'Breadcrumb and create-menu item of the standard assignments (#3036)',
        id: 'gui.classroom.standard.crumb',
    },
    schoolAll: {
        defaultMessage: 'All',
        description: 'School type filter of the standard assignments: every school',
        id: 'gui.classroom.standard.schoolAll',
    },
    schoolEs: {
        defaultMessage: 'Elementary school',
        description: 'School type of a standard assignment: elementary school',
        id: 'gui.classroom.standard.schoolEs',
    },
    schoolJhs: {
        defaultMessage: 'Junior high school',
        description: 'School type of a standard assignment: junior high school',
        id: 'gui.classroom.standard.schoolJhs',
    },
    goal: {
        defaultMessage: 'Goal',
        description: 'The goal of a standard assignment (also written on the page of the created assignment)',
        id: 'gui.classroom.standard.goal',
    },
    project: {
        defaultMessage: 'Name of the work',
        description: 'The name of the work to submit (also written on the page of the created assignment)',
        id: 'gui.classroom.standard.project',
    },
    materials: {
        defaultMessage: 'Materials',
        description: 'The materials (PDF) of a standard assignment',
        id: 'gui.classroom.standard.materials',
    },
    kindWorksheet: {
        defaultMessage: 'Worksheet',
        description: 'Kind of a material of a standard assignment: worksheet',
        id: 'gui.classroom.standard.kindWorksheet',
    },
    kindRubric: {
        defaultMessage: 'Rubric',
        description: 'Kind of a material of a standard assignment: rubric',
        id: 'gui.classroom.standard.kindRubric',
    },
    kindMap: {
        defaultMessage: 'Map of Smalruby',
        description: 'Kind of a material of a standard assignment: the map of the Smalruby screen',
        id: 'gui.classroom.standard.kindMap',
    },
    kindScript: {
        defaultMessage: 'Script of the lesson',
        description: 'Kind of a material of a standard assignment: the script of the lesson for the teacher',
        id: 'gui.classroom.standard.kindScript',
    },
});

/**
 * @param {object} intl - react-intl
 * @returns {object} standardPageText の messages（課題のページに書く言葉）
 */
export const standardTextMessages = (intl) => ({
    goal: intl.formatMessage(standardMessages.goal),
    project: intl.formatMessage(standardMessages.project),
    materials: intl.formatMessage(standardMessages.materials),
    kinds: {
        worksheet: intl.formatMessage(standardMessages.kindWorksheet),
        rubric: intl.formatMessage(standardMessages.kindRubric),
        map: intl.formatMessage(standardMessages.kindMap),
        script: intl.formatMessage(standardMessages.kindScript),
    },
});
