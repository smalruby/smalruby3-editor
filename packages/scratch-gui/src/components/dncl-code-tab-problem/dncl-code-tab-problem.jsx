import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, injectIntl } from 'react-intl';
import { problemWords } from '../../lib/dncl/dncl-code-tab-problems';
import intlShape from '../../lib/intlShape.js';
import styles from './dncl-code-tab-problem.css';

// The row under the notice of the code tab that tells the blocks that cannot be written in Japanese
// (Issue #2654, docs/dncl/README.md "コードタブから日本語タブへ"). It speaks in the names of the
// blocks, not of the Ruby commands, and tells how to fix the block.
const messages = defineMessages({
    headingOne: {
        id: 'gui.dnclCodeTabProblem.headingOne',
        description: 'Heading of the row of the code tab when a block cannot be written in Japanese',
        defaultMessage: 'There is a block that cannot be written in Japanese',
    },
    headingMany: {
        id: 'gui.dnclCodeTabProblem.headingMany',
        description: 'Heading of the row of the code tab when some blocks cannot be written in Japanese',
        defaultMessage:
            '{count, plural, one {There is # block} other {There are # blocks}} that cannot be written in Japanese ({index} / {count})',
    },
    alone: {
        id: 'gui.dnclCodeTabProblem.alone',
        description: 'A value block (an input) is put alone in the script area',
        defaultMessage: 'The "{name}" block is put by itself.',
    },
    aloneValue: {
        id: 'gui.dnclCodeTabProblem.aloneValue',
        description: 'A value block (a reporter) is put alone in the script area',
        defaultMessage: 'A value block is put by itself.',
    },
    aloneVariable: {
        id: 'gui.dnclCodeTabProblem.aloneVariable',
        description: 'A variable block is put alone in the script area',
        defaultMessage: 'The variable "{name}" is put by itself.',
    },
    useVariable: {
        id: 'gui.dnclCodeTabProblem.useVariable',
        description: 'How to fix a variable block put alone',
        defaultMessage:
            'Use the value of the variable in a block, like "print ({name})". If you do not use it, delete it.',
    },
    argumentOutside: {
        id: 'gui.dnclCodeTabProblem.argumentOutside',
        description: 'An argument block of a function is put out of its definition',
        defaultMessage: 'The argument "{name}" is put out of the definition of its function.',
    },
    useArgument: {
        id: 'gui.dnclCodeTabProblem.useArgument',
        description: 'How to fix an argument block put out of its definition',
        defaultMessage: 'Use it in the blocks under the definition of the function. If you do not use it, delete it.',
    },
    callWithoutDefinition: {
        id: 'gui.dnclCodeTabProblem.callWithoutDefinition',
        description: 'A block of a function is used, but the function is not defined',
        defaultMessage: 'The function "{name}" is not defined.',
    },
    defineFunction: {
        id: 'gui.dnclCodeTabProblem.defineFunction',
        description: 'How to fix a call of a function that is not defined',
        defaultMessage: 'Make the block "{name}" again with "Make a Block", or delete this block.',
    },
    inputNotKept: {
        id: 'gui.dnclCodeTabProblem.inputNotKept',
        description: 'An input block is used in another block, not put in a variable',
        defaultMessage: 'The "{name}" block is used without putting it in a variable.',
    },
    keepInput: {
        id: 'gui.dnclCodeTabProblem.keepInput',
        description: 'How to fix an input block that is not put in a variable',
        defaultMessage: 'Put it in a variable, like "set (variable) to ({name})". If you do not use it, delete it.',
    },
    useValue: {
        id: 'gui.dnclCodeTabProblem.useValue',
        description: 'How to fix a value block put alone',
        defaultMessage: 'Put the value in a variable or use it with "print". If you do not use it, delete it.',
    },
    input: {
        id: 'gui.dnclCodeTabProblem.input',
        description: 'The name of the "input" block of the console',
        defaultMessage: 'input',
    },
    inputInteger: {
        id: 'gui.dnclCodeTabProblem.inputInteger',
        description: 'The name of the "input an integer" block of the console',
        defaultMessage: 'input an integer',
    },
    next: {
        id: 'gui.dnclCodeTabProblem.next',
        description: 'Button to go to the next block that cannot be written in Japanese',
        defaultMessage: 'Next',
    },
});

/**
 * What is wrong with a block and how to fix it.
 * @param {object} intl - react-intl.
 * @param {object} problem - The block (`kind`, `opcode`, `detail`).
 * @returns {string} The words.
 */
const detailOf = (intl, problem) => {
    const words = problemWords(problem);
    if (!words.what) return problem.detail || '';
    const values = { name: words.nameKey ? intl.formatMessage(messages[words.nameKey]) : words.nameText || '' };
    return `${intl.formatMessage(messages[words.what], values)} ${intl.formatMessage(messages[words.how], values)}`;
};

const DnclCodeTabProblem = ({ problems, index, onNext, intl }) => {
    if (!problems || problems.length === 0) return null;
    const current = Math.min(Math.max(index, 0), problems.length - 1);
    const heading =
        problems.length > 1
            ? intl.formatMessage(messages.headingMany, { count: problems.length, index: current + 1 })
            : intl.formatMessage(messages.headingOne);
    return (
        <div className={styles.problem} data-testid="dncl-code-tab-problem" role="alert">
            <span className={styles.text}>
                <span className={styles.heading} data-testid="dncl-code-tab-problem-heading">
                    {`⚠ ${heading}`}
                </span>
                <span data-testid="dncl-code-tab-problem-detail">{detailOf(intl, problems[current])}</span>
            </span>
            {problems.length > 1 && (
                <button className={styles.nextButton} data-testid="dncl-code-tab-problem-next" onClick={onNext}>
                    {intl.formatMessage(messages.next)}
                </button>
            )}
        </div>
    );
};

DnclCodeTabProblem.propTypes = {
    index: PropTypes.number,
    intl: intlShape.isRequired,
    onNext: PropTypes.func,
    problems: PropTypes.arrayOf(
        PropTypes.shape({
            blockId: PropTypes.string,
            detail: PropTypes.string,
            kind: PropTypes.string,
            name: PropTypes.string,
            opcode: PropTypes.string,
        }),
    ),
};

DnclCodeTabProblem.defaultProps = {
    index: 0,
};

export default injectIntl(DnclCodeTabProblem);
