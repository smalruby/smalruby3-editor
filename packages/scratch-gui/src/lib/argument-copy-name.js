// === Smalruby: This file is Smalruby-specific (the variable an error tells to copy an argument to) ===

const NAMES = ['x', 'y', 'z'];

/**
 * The variable to copy an argument to, for the example of the error of a change of an argument
 * (`x = a`). It is one the program does not use: `x = x` would be the same error again, and a
 * variable in use would lose its value (issue #4907).
 * @param {function(string): boolean} isUsed - Whether the program uses a name, or the name is not one
 *     of a variable (`x = a` moves the sprite in the Ruby tab).
 * @returns {string} `x`, `y`, `z`, or the first of `x2`, `x3`, ... that is not used.
 */
const argumentCopyName = (isUsed) => {
    const name = NAMES.find((candidate) => !isUsed(candidate));
    if (name) return name;
    let number = 2;
    while (isUsed(`x${number}`)) number++;
    return `x${number}`;
};

export { argumentCopyName };
