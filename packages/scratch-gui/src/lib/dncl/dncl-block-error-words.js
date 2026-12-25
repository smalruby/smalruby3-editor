// === Smalruby: This file is Smalruby-specific (the words of the errors on the Japanese lines) ===
//
// The converter tells its errors in the words of Ruby, with names the student did not write
// (`@_array_A_`) and Ruby to write instead (`push`). The Japanese tab tells them in its own words.
// The conversion of the Code tab, the check of the blocks while writing (ruby-tab.jsx) and the check
// of an answer of 生成AI に相談 (genai-dncl-answer.js) all use this, so they say the same words
// (issue #4719).
import { defineMessages } from 'react-intl';
import {
    ARGUMENT_CHANGE_ERROR_ID,
    ARRAY_ADD_ERROR_ID,
    ELEMENT_CALCULATE_ERROR_ID,
    LIST_PLUS_ASSIGN_ERROR_ID,
    MULTIPLE_ASSIGNMENT_ERROR_ID,
    RANDOM_LITERAL_ERROR_ID,
    STRING_PLUS_NUMBER_ERROR_ID,
    VARIABLE_AND_ARRAY_ERROR_ID,
    WHOLE_ARRAY_ERROR_ID,
    withJapaneseErrorIds,
} from './dncl-block-check';
import { withDoubleSlashHint } from './dncl-paste-tidy';

const messages = defineMessages({
    stringPlusNumber: {
        id: 'gui.rubyTab.dnclStringPlusNumberError',
        defaultMessage:
            'To join a string and a number with "+", make the number a string like "文字列({number})" (e.g. {fixed}). You may also write the number in the string, like {inline}.',
    },
    multipleAssignment: {
        id: 'gui.rubyTab.dnclMultipleAssignmentError',
        defaultMessage:
            'Several variables cannot be assigned at once with ",". Assign them one by one (e.g. {example}).',
    },
    multipleAssignmentNoExample: {
        id: 'gui.rubyTab.dnclMultipleAssignmentErrorNoExample',
        defaultMessage: 'Several variables cannot be assigned at once with ",". Assign them one by one.',
    },
    randomLiteral: {
        id: 'gui.rubyTab.dnclRandomLiteralError',
        defaultMessage:
            '乱数({n}) cannot be used. The n of 乱数(n) must be an integer of 1 or more.{decimal, select, yes { To get a decimal, write 乱数().} other {}}',
    },
    listPlusAssign: {
        id: 'gui.rubyTab.dnclListPlusAssignError',
        defaultMessage:
            'An array cannot be added to an array with "+=". To add an element, add the elements one by one with "を追加する" (e.g. {example}).',
    },
    arrayAdd: {
        id: 'gui.rubyTab.dnclArrayAddError',
        defaultMessage:
            '"{name}" is an array, so "+" and "+=" cannot add an element to it. Add the elements one by one with "を追加する" (e.g. {example}).',
    },
    variableAndArray: {
        id: 'gui.rubyTab.dnclVariableAndArrayError',
        defaultMessage:
            '"{name}" is used as an array on line {arrayLine} and as a variable on line {variableLine}.\nOne name cannot be both an array and a variable. Rename one of them.',
    },
    wholeArray: {
        id: 'gui.rubyTab.dnclWholeArrayError',
        defaultMessage: 'A whole array cannot be calculated or compared. Use its elements one by one, like A[i].',
    },
    elementCalculate: {
        id: 'gui.rubyTab.dnclElementCalculateError',
        defaultMessage: 'To change the value of an element, write it like {example}.',
    },
    argumentChange: {
        id: 'gui.smalruby3.rubyToBlocksConverter.cannotChangeArgument',
        defaultMessage:
            '"{NAME}" is an argument, so it cannot be changed.\nCopy it to another variable and change that one (e.g. {COPY} = {NAME}).',
    },
    doubleSlashHint: {
        id: 'gui.rubyTab.dnclDoubleSlashHint',
        defaultMessage: 'In Smalruby, // is not a comment (it is integer division). Use # for comments.',
    },
});

/** The message and its values of each id of `withJapaneseErrorIds`. */
const WORDS = {
    // The example is the expression the student wrote (B21 of #1731).
    [STRING_PLUS_NUMBER_ERROR_ID]: ({ example }) => [messages.stringPlusNumber, example],
    // `a, b = b, a` is told to assign one by one, not in the words of the blocks.
    [MULTIPLE_ASSIGNMENT_ERROR_ID]: ({ example }) =>
        example ? [messages.multipleAssignment, { example }] : [messages.multipleAssignmentNoExample],
    // `乱数(0)` is told with `乱数`, not with the `rand(0)` of the converter (issue #4105).
    [RANDOM_LITERAL_ERROR_ID]: ({ random: { n, decimal } }) => [
        messages.randomLiteral,
        { n, decimal: decimal ? 'yes' : 'no' },
    ],
    // `Data += [3]` is told with `を追加する`, not with the `push` of the converter (issue #4107).
    [LIST_PLUS_ASSIGN_ERROR_ID]: ({ example }) => [messages.listPlusAssign, { example }],
    // `A = A + [3]` too, not with the `@_array_A_` of the converter (issue #4705).
    [ARRAY_ADD_ERROR_ID]: ({ name, example }) => [messages.arrayAdd, { name, example }],
    [VARIABLE_AND_ARRAY_ERROR_ID]: ({ name, arrayLine, variableLine }) => [
        messages.variableAndArray,
        { name, arrayLine, variableLine },
    ],
    // `整数(A)` with an array A, not with the `@_array_A_[0].to_i` of the converter (issue #4909).
    [WHOLE_ARRAY_ERROR_ID]: () => [messages.wholeArray],
    // `A[i] += 5`, not with the `@_array_A_[@i - 1]` of the converter (issue #4922).
    [ELEMENT_CALCULATE_ERROR_ID]: ({ example }) => [messages.elementCalculate, { example }],
    // The words of the converter, with the name as written (`A`, not `_A`).
    [ARGUMENT_CHANGE_ERROR_ID]: ({ name, copy }) => [messages.argumentChange, { NAME: name, COPY: copy }],
};

/**
 * Put the errors on the Japanese lines in the words of the Japanese tab: the ones
 * `withJapaneseErrorIds` finds say how to write them, and a line with `//` tells to use `#`
 * (Issue #1192). The others keep the words of the converter.
 * @param {Array<object>} errors - Errors with `row` from 0 on the Japanese lines and `text`
 *   (`DnclSourceMap#rubyErrorsToDncl`).
 * @param {Array<string>} lines - The lines of the Japanese.
 * @param {object} intl - react-intl, in the language of the editor.
 * @param {object} [options] - Options.
 * @param {Array<number>} [options.hintedRows] - The rows already told to use `#`: the hint is not
 *   said again there.
 * @returns {Array<object>} The errors, with the words in `text`.
 */
const withJapaneseErrorWords = (errors, lines, intl, { hintedRows = [] } = {}) => {
    if (errors.length === 0) return [];
    const hint = intl.formatMessage(messages.doubleSlashHint);
    return withJapaneseErrorIds(errors, lines).map((err) => {
        const words = WORDS[err.id];
        const worded = words ? { ...err, text: intl.formatMessage(...words(err)) } : err;
        return hintedRows.includes(err.row) ? worded : withDoubleSlashHint([worded], lines, hint)[0];
    });
};

export { withJapaneseErrorWords };
