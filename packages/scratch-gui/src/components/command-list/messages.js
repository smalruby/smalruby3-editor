import { defineMessages } from 'react-intl';

const messages = defineMessages({
    title: {
        id: 'gui.commandList.title',
        defaultMessage: 'Commands',
        description: 'Heading of the list of commands beside the editor',
    },
    close: {
        id: 'gui.commandList.close',
        defaultMessage: 'Close the commands',
        description: 'Label of the button that closes the list of commands (a drawer on a phone)',
    },
    search: {
        id: 'gui.commandList.search',
        defaultMessage: 'Find a command (e.g. repeat, display)',
        description: 'Placeholder of the box that narrows the list of commands',
    },
    empty: {
        id: 'gui.commandList.empty',
        defaultMessage: 'No command matches. Try other words.',
        description: 'Shown in the list of commands when no command matches what was typed',
    },
    statement: {
        id: 'gui.commandList.statement',
        defaultMessage: 'stmt',
        description: 'Mark of a command that is a statement (a line of its own)',
    },
    value: {
        id: 'gui.commandList.value',
        defaultMessage: 'value',
        description: 'Mark of a command that is a value (goes in an expression)',
    },
    categoryControl: {
        id: 'gui.commandList.category.control',
        defaultMessage: 'Control',
        description: 'Category of the commands that branch and repeat',
    },
    categoryOperators: {
        id: 'gui.commandList.category.operators',
        defaultMessage: 'Operators',
        description: 'Category of the commands that compute',
    },
    categoryVariables: {
        id: 'gui.commandList.category.variables',
        defaultMessage: 'Variables',
        description: 'Category of the commands of the variables',
    },
    categoryLists: {
        id: 'gui.commandList.category.lists',
        defaultMessage: 'Arrays',
        description: 'Category of the commands of the arrays (lists)',
    },
    categoryFunctions: {
        id: 'gui.commandList.category.functions',
        defaultMessage: 'Functions',
        description: 'Category of the commands that define and return from a function',
    },
    categoryConsole: {
        id: 'gui.commandList.category.console',
        defaultMessage: 'Display and input',
        description: 'Category of the commands that display and take an input',
    },
    categoryMotion: {
        id: 'gui.commandList.category.motion',
        defaultMessage: 'Motion',
        description: 'Category of the commands that moves a sprite (the Ruby tab, as the block palette)',
    },
    categoryLooks: {
        id: 'gui.commandList.category.looks',
        defaultMessage: 'Looks',
        description:
            'Category of the commands that change how a sprite looks and talk (the Ruby tab, as the block palette)',
    },
    categorySound: {
        id: 'gui.commandList.category.sound',
        defaultMessage: 'Sound',
        description: 'Category of the commands that play a sound (the Ruby tab, as the block palette)',
    },
    categoryEvents: {
        id: 'gui.commandList.category.events',
        defaultMessage: 'Events',
        description: 'Category of the commands that start a script (the Ruby tab, as the block palette)',
    },
    categorySensing: {
        id: 'gui.commandList.category.sensing',
        defaultMessage: 'Sensing',
        description: 'Category of the commands that ask and sense (the Ruby tab, as the block palette)',
    },
    lessonNote: {
        id: 'gui.commandList.lessonNote',
        defaultMessage: 'Only the commands of this challenge are shown.',
        description: 'Under the list of commands in a lesson, which shows only the commands the challenge uses',
    },
    categoryKoshien: {
        id: 'gui.commandList.category.koshien',
        defaultMessage: 'Smalruby Koshien',
        description: 'Category of the commands of the Smalruby Koshien extension',
    },
    categoryMusic: {
        id: 'gui.commandList.category.music',
        defaultMessage: 'Music',
        description: 'Category of the commands of the Music extension (the Ruby tab, as the block palette)',
    },
    categoryPen: {
        id: 'gui.commandList.category.pen',
        defaultMessage: 'Pen',
        description: 'Category of the commands of the Pen extension (the Ruby tab, as the block palette)',
    },
});

/** The message of each category of COMMAND_CATEGORIES. */
const CATEGORY_MESSAGES = {
    control: messages.categoryControl,
    operators: messages.categoryOperators,
    variables: messages.categoryVariables,
    lists: messages.categoryLists,
    functions: messages.categoryFunctions,
    console: messages.categoryConsole,
    motion: messages.categoryMotion,
    looks: messages.categoryLooks,
    sound: messages.categorySound,
    events: messages.categoryEvents,
    sensing: messages.categorySensing,
    koshien: messages.categoryKoshien,
    music: messages.categoryMusic,
    pen: messages.categoryPen,
};

export { CATEGORY_MESSAGES };
export default messages;
