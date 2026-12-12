// === Smalruby: This file is Smalruby-specific (DNCL completion snippets) ===
import { DNCL_SNIPPETS } from '../../lib/dncl/dncl-snippets';

/**
 * DNCL completion provider for Monaco editor.
 */
class DnclSnippetsCompleter {
    /**
     * Provide completion items for DNCL mode.
     * @param {object} model - Monaco text model.
     * @param {object} position - Cursor position.
     * @param {object} _context - Completion context (unused).
     * @param {object} _token - Cancellation token (unused).
     * @param {object} monaco - Monaco namespace.
     * @returns {object} Completion list.
     */
    provideCompletionItems(model, position, _context, _token, monaco) {
        const word = model.getWordUntilPosition(position);
        const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
        };

        const suggestions = DNCL_SNIPPETS.map((snippet) => ({
            label: snippet.label,
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: snippet.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: snippet.documentation,
            range,
        }));

        return { suggestions };
    }
}

export { DnclSnippetsCompleter };
