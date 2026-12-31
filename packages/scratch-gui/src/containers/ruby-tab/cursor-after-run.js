// === Smalruby: This file is Smalruby-specific (the cursor stays where the person writes after a run) ===

const indentOf = (line) => line.length - line.trimStart().length;

/**
 * The place of the cursor in the program written again from the blocks after a run (`move 10` → `move(10)`, a module
 * brought in from another sprite), so that the person goes on writing where they were: at the same letter of the line
 * with the same text (the nearest one), or in the line at the same place when its text changed.
 * @param {string} before - The text in the editor.
 * @param {{lineNumber: number, column: number}} position - The cursor in it.
 * @param {string} after - The text written again.
 * @returns {{lineNumber: number, column: number}} The cursor in the new text.
 */
const cursorAfterRun = (before, position, after) => {
    const line = before.split('\n')[position.lineNumber - 1] || '';
    const lines = after.split('\n');
    const text = line.trim();
    let same = -1;
    if (text !== '') {
        lines.forEach((candidate, i) => {
            if (candidate.trim() !== text) return;
            const isNearer = Math.abs(i + 1 - position.lineNumber) < Math.abs(same + 1 - position.lineNumber);
            if (same === -1 || isNearer) same = i;
        });
    }
    if (same !== -1) {
        const column = position.column - indentOf(line) + indentOf(lines[same]);
        return { lineNumber: same + 1, column: Math.min(Math.max(column, 1), lines[same].length + 1) };
    }
    const lineNumber = Math.min(position.lineNumber, lines.length);
    const end = lines[lineNumber - 1].length + 1;
    const isAtEnd = position.column > line.trimEnd().length;
    return { lineNumber, column: isAtEnd ? end : Math.min(position.column, end) };
};

export { cursorAfterRun };
