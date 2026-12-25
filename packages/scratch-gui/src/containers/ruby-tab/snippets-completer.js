import BaseCompleter from './base-completer';
import { detectContext, CONTEXT_TOP_LEVEL, CONTEXT_INSIDE_BLOCK, CONTEXT_ALLOWED_TYPES } from './context-detector';
import ControlSnippets from './control-snippets.json';
import EventsSnippets from './events-snippets.json';
import GdxForSnippets from './gdx_for-snippets.json';
import KoshienSnippets from './koshien-snippets.json';
import LooksSnippets from './looks-snippets.json';
import MakeySnippets from './makey-snippets.json';
import MicrobitMoreSnippets from './microbit-more-snippets.json';
import MicrobitSnippets from './microbit-snippets.json';
import MotionSnippets from './motion-snippets.json';
import MusicSnippets from './music-snippets.json';
import OperatorsSnippets from './operators-snippets.json';
import PenSnippets from './pen-snippets.json';
import ProcedureSnippets from './procedure-snippets.json';
import SensingSnippets from './sensing-snippets.json';
import SmalrubotS1Snippets from './smalrubot-s1-snippets.json';
import SmalrubyConsoleSnippets from './smalruby-console-snippets.json';
import SoundSnippets from './sound-snippets.json';
import TextToSpeechSnippets from './text-to-speech-snippets.json';
import TranslateSnippets from './translate-snippets.json';
import VariablesSnippets from './variables-snippets.json';
import VideoSensingSnippets from './video-sensing-snippets.json';

// Regex to detect Japanese characters (hiragana, katakana, kanji)
const JAPANESE_CHAR_PATTERN = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/;

class SnippetsCompleter extends BaseCompleter {
    #coreCompletions = [];
    #extensionCompletions = [];
    #vm;

    constructor(vm) {
        super();
        this.#vm = vm;

        const coreSnippetsList = [
            { snippets: MotionSnippets, category: '01' },
            { snippets: LooksSnippets, category: '02' },
            { snippets: SoundSnippets, category: '03' },
            { snippets: EventsSnippets, category: '04' },
            { snippets: ControlSnippets, category: '05' },
            { snippets: SensingSnippets, category: '06' },
            { snippets: OperatorsSnippets, category: '07' },
            { snippets: VariablesSnippets, category: '08' },
            { snippets: ProcedureSnippets, category: '09' },
        ];

        const extensionSnippetsList = [
            { snippets: MusicSnippets, category: '10', extensionId: 'music' },
            { snippets: PenSnippets, category: '11', extensionId: 'pen' },
            { snippets: VideoSensingSnippets, category: '12', extensionId: 'videoSensing' },
            { snippets: TextToSpeechSnippets, category: '13', extensionId: 'text2speech' },
            { snippets: TranslateSnippets, category: '14', extensionId: 'translate' },
            { snippets: MicrobitSnippets, category: '15', extensionId: 'microbit' },
            { snippets: SmalrubotS1Snippets, category: '17', extensionId: 'smalrubotS1' },
            { snippets: MicrobitMoreSnippets, category: '18', extensionId: 'microbitMore' },
            { snippets: KoshienSnippets, category: '19', extensionId: 'koshien' },
            { snippets: MakeySnippets, category: '20', extensionId: 'makeymakey' },
            { snippets: GdxForSnippets, category: '21', extensionId: 'gdxfor' },
            { snippets: SmalrubyConsoleSnippets, category: '22', extensionId: 'smalrubyConsole' },
        ];

        const processSnippets = (list, target) => {
            list.forEach(({ snippets, category, extensionId }) => {
                for (const [caption, item] of Object.entries(snippets)) {
                    item.caption = caption;
                    item.type = item.type || 'snippet';
                    if (!item.sortText) {
                        item.sortText = `${category}_${caption}`;
                    }
                    if (extensionId) {
                        item.extensionId = extensionId;
                    }
                    target.push(item);
                }
            });
        };

        processSnippets(coreSnippetsList, this.#coreCompletions);
        processSnippets(extensionSnippetsList, this.#extensionCompletions);
    }

    /**
     * Provide completion items for Monaco Editor.
     * @param {object} model - Monaco text model.
     * @param {object} position - Current cursor position.
     * @param {object} context - Completion context.
     * @param {object} token - Cancellation token.
     * @param {object} monaco - The monaco instance.
     * @returns {object} Completion items.
     */
    provideCompletionItems(model, position, context, token, monaco) {
        const word = model.getWordUntilPosition(position);

        // Allow single Japanese character to trigger completions (e.g. "動"),
        // but require at least 3 characters for ASCII input to avoid noise.
        const isJapanese = JAPANESE_CHAR_PATTERN.test(word.word);
        const minLength = isJapanese ? 1 : 3;
        if (word.word.length < minLength) {
            return { suggestions: [] };
        }

        const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
        };

        const extensionCompletions = this.#extensionCompletions.filter((item) =>
            this.#isExtensionActive(item.extensionId),
        );
        // `puts` is the console, not "say", in a work with the console extension (issue #2378).
        const isConsoleActive = extensionCompletions.some((item) => item.extensionId === 'smalrubyConsole');
        const activeCompletions = this.#coreCompletions
            .filter((item) => !(isConsoleActive && item.caption === 'puts'))
            .concat(extensionCompletions);

        const detectedContext = detectContext(model, position);
        const filteredCompletions = this.#filterByContext(activeCompletions, detectedContext);

        const suggestions = filteredCompletions.map((item) => this.toCompletionItem(item, range, monaco));

        return {
            suggestions: suggestions,
        };
    }

    /**
     * Filter completions based on the detected context.
     * @param {Array} completions - Array of snippet items.
     * @param {string} detectedContext - The detected context type.
     * @returns {Array} Filtered completions.
     */
    #filterByContext(completions, detectedContext) {
        const allowedTypes = CONTEXT_ALLOWED_TYPES[detectedContext];
        if (!allowedTypes) {
            return completions;
        }

        return completions.filter((item) => {
            const type = item.type || 'snippet';

            // Special handling for 'snippet' type based on context
            if (type === 'snippet') {
                if (detectedContext === CONTEXT_TOP_LEVEL) {
                    // At top level, only 'def' snippet is allowed
                    return item.caption === 'def';
                }
                if (detectedContext === CONTEXT_INSIDE_BLOCK) {
                    // Inside block, all snippets except 'def' are allowed
                    return item.caption !== 'def';
                }
                // For expression_expected, snippets are not allowed
                return false;
            }

            return allowedTypes.has(type);
        });
    }

    #isExtensionActive(extensionId) {
        if (!this.#vm || !this.#vm.extensionManager) {
            return true;
        }
        if (Array.isArray(extensionId)) {
            return extensionId.some((id) => this.#vm.extensionManager.isExtensionLoaded(id));
        }
        return this.#vm.extensionManager.isExtensionLoaded(extensionId);
    }
}

export default SnippetsCompleter;
