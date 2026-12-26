// SPDX-License-Identifier: MIT
// ja-notation: the tables (2-dimensional arrays) of a program. See ../LICENSE.
//
// A program makes an array a table with an array of a row (`A = [[0, 0, 0]]`). The Japanese
// writes an element of a table as `A[i,j]` (the Ruby is `A[i][j]`), and it is an error for
// an array that is not a table. `buildRuby` and `writeJa` both ask here which arrays are
// tables, so what is written can always be read back.
import { walkStatements } from './walk-statements.js';

/**
 * The names of the arrays the program makes a table, anywhere in it.
 * @param {object} program - The JaAST.
 * @returns {Set<string>} The names.
 */
const tableNamesOf = (program) => {
    const names = new Set();
    walkStatements(program.body, (s) => {
        const makesTable =
            s.type === 'Assign' &&
            s.target.type === 'Name' &&
            s.value.type === 'ArrayLiteral' &&
            s.value.elements.some((e) => e.type === 'ArrayLiteral');
        if (makesTable) names.add(s.target.name);
    });
    return names;
};

export { tableNamesOf };
