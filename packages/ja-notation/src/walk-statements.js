// SPDX-License-Identifier: MIT
// ja-notation: walk the statements of a JaAST. See ../LICENSE.

/**
 * Walk the statements of a JaAST (into blocks), calling `visit` on each. The
 * blocks are followed with a stack of their own, so blocks in blocks of any
 * depth do not run out of the call stack (./run.js).
 * @param {Array<object>} body - The statements.
 * @param {function(object): void} visit - Called with each statement.
 */
const walkStatements = (body, visit) => {
    const bodies = [body];
    while (bodies.length > 0) {
        bodies.pop().forEach((statement) => {
            visit(statement);
            if (statement.type === 'If') {
                statement.branches.forEach((branch) => bodies.push(branch.body));
                if (statement.elseBody) bodies.push(statement.elseBody);
            } else if (statement.body) {
                bodies.push(statement.body);
            }
        });
    }
};

export { walkStatements };
