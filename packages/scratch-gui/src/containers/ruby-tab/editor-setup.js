// === Smalruby: This file is Smalruby-specific (Monaco editor setup for Ruby tab) ===
import CompletionProviderManager from './completion-provider-manager';
import { dnclLanguage, dnclLanguageConfiguration } from './dncl-mode';
import { DnclSnippetsCompleter } from './dncl-snippets';
import { smalrubyLanguage, smalrubyLanguageConfiguration } from './smalruby-mode';
import SnippetsCompleter from './snippets-completer';

/**
 * Register a custom paste action that uses the Clipboard API.
 * Monaco Editor v0.55.1 standalone has a broken built-in paste action.
 * @param {object} editor - Monaco editor instance.
 * @param {string} pasteLabel - Localized label for the paste action.
 * @param {function(string): string} [transformText] - Rewrites the pasted
 *   text before it is inserted (e.g. tidying DNCL code, Issue #1192).
 */
const registerCustomPasteAction = (editor, pasteLabel, transformText = (text) => text) => {
    editor.addAction({
        id: 'smalruby.paste',
        label: pasteLabel,
        contextMenuGroupId: '9_cutcopypaste',
        contextMenuOrder: 4,
        precondition: '!editorReadonly',
        run: async (ed) => {
            try {
                const text = await navigator.clipboard.readText();
                if (text) {
                    // `paste` (not `type`) so that `onDidPaste` fires, as it
                    // does for Ctrl+V (Issue #1366).
                    ed.trigger('keyboard', 'paste', {
                        text: transformText(text),
                        pasteOnNewLine: false,
                        multicursorText: null,
                    });
                }
            } catch (err) {
                // eslint-disable-next-line no-console
                console.error('Smalruby custom paste error:', err);
            }
        },
    });
};

/**
 * Rewrite text pasted with the keyboard (Ctrl+V / ⌘V) before Monaco inserts
 * it. The DOM `paste` event is caught in the capture phase, ahead of
 * Monaco's own handler on its hidden textarea; when the text changes, the
 * rewritten text is inserted through Monaco's `paste` command instead, so
 * it is still a single undo step.
 * @param {object} editor - Monaco editor instance.
 * @param {function(string): string} transformText - Rewrites the pasted text.
 * @returns {function(): void} Removes the listener.
 */
const setupPasteTransform = (editor, transformText) => {
    const domNode = editor.getDomNode();
    if (!domNode) return () => {};
    const handlePaste = (event) => {
        // The find/replace widget lives inside the editor DOM too; only
        // rewrite pastes into the editor text itself.
        if (!event.clipboardData || !editor.hasTextFocus() || editor.getRawOptions().readOnly) return;
        const text = event.clipboardData.getData('text/plain');
        if (!text) return;
        const transformed = transformText(text);
        if (transformed === text) return;
        event.preventDefault();
        event.stopPropagation();
        editor.trigger('keyboard', 'paste', { text: transformed, pasteOnNewLine: false, multicursorText: null });
    };
    domNode.addEventListener('paste', handlePaste, true);
    return () => domNode.removeEventListener('paste', handlePaste, true);
};

/**
 * Give the editor's context menu the colors of the theme (Issue #2608).
 * With fixedOverflowWidgets, Monaco puts the menu in a Shadow DOM (`.shadow-root-host`) in the
 * container of the editor, out of `.monaco-editor`. The theme sets its colors (`--vscode-menu-*`)
 * as variables on `.monaco-editor` / `.monaco-component` only, so the menu had no background and
 * its text lay on the code. CSS variables go into a Shadow DOM from its host, so the container
 * takes `.monaco-component`. We keep the Shadow DOM: without it, the menu is in the container
 * (overflow: hidden) and is cut at the edge of the editor.
 * @param {object} editor - The Monaco editor instance.
 */
const shareThemeColorsWithContextMenu = (editor) => {
    const container = editor.getContainerDomNode();
    if (container) container.classList.add('monaco-component');
};

/**
 * Hide the original (broken) Paste action in Monaco Editor v0.55.1 context menu.
 * Monaco renders context menus in a Shadow DOM (.shadow-root-host).
 * Returns MutationObserver references for cleanup.
 * @returns {object} Observer refs for cleanup:
 *   { pasteMutationObserver: MutationObserver|null, bodyMutationObserver: MutationObserver|null }.
 */
const setupPasteDuplicateHider = () => {
    let pasteMutationObserver = null;
    let bodyMutationObserver = null;

    const hideDuplicatePaste = (shadowRoot) => {
        const pasteLabels = Array.from(
            shadowRoot.querySelectorAll('.action-label[aria-label="Paste"], .action-label[aria-label="貼り付け"]'),
        );
        if (pasteLabels.length >= 2) {
            const firstPasteItem = pasteLabels[0].closest('.action-item');
            if (firstPasteItem) {
                firstPasteItem.style.display = 'none';
            }
        }
    };

    const setupObserver = (host) => {
        if (pasteMutationObserver) return;

        pasteMutationObserver = new MutationObserver(() => {
            hideDuplicatePaste(host.shadowRoot);
        });
        pasteMutationObserver.observe(host.shadowRoot, {
            childList: true,
            subtree: true,
        });
        hideDuplicatePaste(host.shadowRoot);
    };

    const shadowRootHost = document.querySelector('.shadow-root-host');
    if (shadowRootHost && shadowRootHost.shadowRoot) {
        setupObserver(shadowRootHost);
    } else {
        bodyMutationObserver = new MutationObserver(() => {
            const host = document.querySelector('.shadow-root-host');
            if (host && host.shadowRoot) {
                setupObserver(host);
                bodyMutationObserver.disconnect();
                bodyMutationObserver = null;
            }
        });
        bodyMutationObserver.observe(document.body, {
            childList: true,
            subtree: true,
        });
    }

    return { pasteMutationObserver, bodyMutationObserver };
};

/**
 * Register the Smalruby language mode, completion provider, and quick fix provider.
 * @param {object} monaco - Monaco namespace.
 * @param {object} editor - Monaco editor instance.
 * @param {object} vm - Scratch VM instance.
 * @param {object} quickFixProvider - QuickFixProvider instance.
 * @param {object|null} existingManager - Existing CompletionProviderManager to reuse.
 * @returns {object} CompletionProviderManager instance.
 */
const registerLanguageAndProviders = (monaco, editor, vm, quickFixProvider, existingManager) => {
    // Register Smalruby language
    monaco.languages.register({ id: 'smalruby' });
    monaco.languages.setMonarchTokensProvider('smalruby', smalrubyLanguage);
    monaco.languages.setLanguageConfiguration('smalruby', smalrubyLanguageConfiguration);

    // === Smalruby: Start of DNCL language registration ===
    // Register DNCL language mode
    monaco.languages.register({ id: 'dncl' });
    monaco.languages.setMonarchTokensProvider('dncl', dnclLanguage);
    monaco.languages.setLanguageConfiguration('dncl', dnclLanguageConfiguration);
    // === Smalruby: End of DNCL language registration ===

    // Set up completion provider
    let completionProviderManager = existingManager;
    if (!completionProviderManager) {
        completionProviderManager = new CompletionProviderManager();
        const completer = new SnippetsCompleter(vm);
        completionProviderManager.register(monaco, 'smalruby', {
            provideCompletionItems: (model, position, context, token) =>
                completer.provideCompletionItems(model, position, context, token, monaco),
        });

        // === Smalruby: Start of DNCL completion provider ===
        const dnclCompleter = new DnclSnippetsCompleter();
        completionProviderManager.register(monaco, 'dncl', {
            provideCompletionItems: (model, position, context, token) =>
                dnclCompleter.provideCompletionItems(model, position, context, token, monaco),
        });
        // === Smalruby: End of DNCL completion provider ===
    }

    // Register quick fix provider for conversion errors
    quickFixProvider.setVM(vm);
    monaco.languages.registerCodeActionProvider('smalruby', {
        provideCodeActions: (model, range, ctx, token) =>
            quickFixProvider.provideCodeActions(model, range, ctx, token),
    });

    return completionProviderManager;
};

export {
    registerCustomPasteAction,
    setupPasteTransform,
    shareThemeColorsWithContextMenu,
    setupPasteDuplicateHider,
    registerLanguageAndProviders,
};
