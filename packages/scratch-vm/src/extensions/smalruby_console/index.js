const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const Cast = require('../../util/cast');
const Variable = require('../../engine/variable');
const { histogramData, seriesData } = require('./chart-data');
let formatMessage = require('format-message');
const translations = require('./translations.json');
const blockIconURI = require('./console-icon-uri');

/**
 * The event the console emits for each line it shows (`runtime.emit(PRINT_EVENT, text)`).
 * The GUI keeps the lines and draws the console (it is not in the VM, so the
 * lines are not saved with the project).
 * @type {string}
 */
const PRINT_EVENT = 'SMALRUBY_CONSOLE_PRINT';

/**
 * The event the console emits for each chart it draws (`runtime.emit(CHART_EVENT, chart)`):
 * the data of `chart-data.js` with `type` (`histogram`, `line` or `bar`) and `name` (the list).
 * The GUI draws it as a row of the console, which is not saved either.
 * @type {string}
 */
const CHART_EVENT = 'SMALRUBY_CONSOLE_CHART';

/** The charts of the chart menu that need no more than the list (the first is the default). */
const CHART_TYPES = ['line', 'bar'];

/**
 * The full-width characters the IME types for a number, and their half-width ones
 * (`ー` and `−` (U+2212) are the minus the IME often types for `-`; U+3000 is the space).
 * @type {RegExp}
 */
const FULL_WIDTH_NUMBER_CHARS = /[０-９＋－．ー\u2212\u3000]/g;

/**
 * Turn the full-width characters of a number into the half-width ones.
 * @param {string} text - The text.
 * @returns {string} The text with the half-width characters.
 */
const toHalfWidth = (text) =>
    text.replace(FULL_WIDTH_NUMBER_CHARS, (c) => {
        if (c === 'ー' || c === '\u2212') return '-';
        if (c === '\u3000') return ' ';
        return String.fromCharCode(c.charCodeAt(0) - 0xfee0);
    });

// The digits at the start of a text (after spaces and a sign), as Ruby's `String#to_i` reads them.
const INTEGER_AT_START = /^\s*([+-]?\d+(?:_\d+)*)/;

/**
 * Read a text as an integer as Ruby's `String#to_i`: the digits at the start (after
 * spaces and a sign), 0 when there are none. Full-width digits and signs are read as
 * the half-width ones: the students often type numbers with the IME on, and the
 * Japanese mode takes both widths when it reads (docs/dncl/policy.md).
 * @param {string} text - The text.
 * @returns {number} The integer.
 */
const toInteger = (text) => {
    const match = INTEGER_AT_START.exec(toHalfWidth(Cast.toString(text)));
    if (!match) return 0;
    const n = Number(match[1].replace(/_/g, ''));
    return n === 0 ? 0 : n;
};

/**
 * Whether `toInteger` finds digits at the start of a text (it gives 0 when there are none).
 * @param {string} text - The text.
 * @returns {boolean} True when the text starts with an integer.
 */
const hasInteger = (text) => INTEGER_AT_START.test(toHalfWidth(Cast.toString(text)));

const setupTranslations = () => {
    const localeSetup = formatMessage.setup();
    if (localeSetup && localeSetup.translations[localeSetup.locale]) {
        Object.assign(localeSetup.translations[localeSetup.locale], translations[localeSetup.locale]);
    }
};

/**
 * The console: `表示する` (print a line) and `入力する` (take an answer) of the
 * Japanese mode (docs/dncl/design.md, chapter 5). The only extension the
 * Japanese mode adds: the rest of a Japanese program is the usual blocks.
 *
 * The input is the question of the sensing blocks (`聞いて待つ`) with no words,
 * so the questions of both wait in the one queue, and the GUI answers them in
 * the console while it is shown (on the stage otherwise).
 */
// The extension of each runtime, for `tableSizeOf`.
const instances = new WeakMap();

class SmalrubyConsoleBlocks {
    static get EXTENSION_ID() {
        return 'smalrubyConsole';
    }

    static get PRINT_EVENT() {
        return PRINT_EVENT;
    }

    static get CHART_EVENT() {
        return CHART_EVENT;
    }

    /**
     * Read a text as an integer as Ruby's `String#to_i` (full-width digits too).
     * @param {string} text - The text.
     * @returns {number} The integer.
     */
    static toInteger(text) {
        return toInteger(text);
    }

    /**
     * Whether `toInteger` finds digits at the start of a text (`"abc"` has none: 0).
     * @param {string} text - The text.
     * @returns {boolean} True when the text starts with an integer.
     */
    static hasInteger(text) {
        return hasInteger(text);
    }

    /**
     * The size of the table a table block names (for the runtime checks of the Japanese mode).
     * @param {object} args - The arguments of the block (`LIST`).
     * @param {object} util - The block utility.
     * @returns {?{name: string, length: number, columns: number}} The name and the number of items of
     *     the list and its columns (0 before `makeTable`), or null when there is no such list.
     */
    static tableSizeOf(args, util) {
        const blocks = instances.get(util.runtime);
        const list = blocks ? blocks._list(args, util) : null;
        if (!list) return null;
        return { name: list.name, length: list.value.length, columns: blocks._columns.get(list.id) || 0 };
    }

    constructor(runtime) {
        this.runtime = runtime;
        if (runtime) instances.set(runtime, this);
        if (runtime && runtime.formatMessage) formatMessage = runtime.formatMessage;
        setupTranslations();
        // The number of columns of each list made a table (`makeTable`), by the id of the list.
        // It is not saved with the project: a program makes its table before it reads it.
        this._columns = new Map();
        if (runtime && runtime.on) runtime.on('PROJECT_LOADED', () => this._columns.clear());
    }

    getInfo() {
        setupTranslations();
        return {
            id: SmalrubyConsoleBlocks.EXTENSION_ID,
            name: formatMessage({
                id: 'smalrubyConsole.categoryName',
                default: 'Console',
                description: 'Label for the console extension category',
            }),
            color1: '#5C6B73',
            color2: '#4D5A61',
            color3: '#3F4A50',
            blockIconURI,
            blocks: [
                {
                    opcode: 'print',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'smalrubyConsole.print',
                        default: 'print [TEXT]',
                        description: 'show a line in the console',
                    }),
                    arguments: {
                        TEXT: {
                            type: ArgumentType.STRING,
                            defaultValue: formatMessage({
                                id: 'smalrubyConsole.print.defaultText',
                                default: 'Hello!',
                                description: 'the default text of the print block',
                            }),
                        },
                    },
                },
                {
                    opcode: 'input',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'smalrubyConsole.input',
                        default: 'input',
                        description: 'wait for an answer in the console and report it',
                    }),
                    disableMonitor: true,
                },
                {
                    opcode: 'inputInteger',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'smalrubyConsole.inputInteger',
                        default: 'input an integer',
                        description: 'wait for an answer in the console and report it as an integer',
                    }),
                    disableMonitor: true,
                },
                {
                    opcode: 'makeTable',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'smalrubyConsole.makeTable',
                        default: 'make [LIST] a table of [COLUMNS] columns',
                        description: 'empty a list and make it a table of a number of columns (one row of 0)',
                    }),
                    arguments: {
                        LIST: { type: ArgumentType.STRING, menu: 'lists' },
                        COLUMNS: { type: ArgumentType.NUMBER, defaultValue: 3 },
                    },
                },
                {
                    opcode: 'tableItem',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'smalrubyConsole.tableItem',
                        default: 'row [ROW] column [COLUMN] of [LIST]',
                        description: 'report an item of a list made a table',
                    }),
                    arguments: {
                        LIST: { type: ArgumentType.STRING, menu: 'lists' },
                        ROW: { type: ArgumentType.NUMBER, defaultValue: 1 },
                        COLUMN: { type: ArgumentType.NUMBER, defaultValue: 1 },
                    },
                    disableMonitor: true,
                },
                {
                    opcode: 'setTableItem',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'smalrubyConsole.setTableItem',
                        default: 'set row [ROW] column [COLUMN] of [LIST] to [VALUE]',
                        description: 'set an item of a list made a table',
                    }),
                    arguments: {
                        LIST: { type: ArgumentType.STRING, menu: 'lists' },
                        ROW: { type: ArgumentType.NUMBER, defaultValue: 1 },
                        COLUMN: { type: ArgumentType.NUMBER, defaultValue: 1 },
                        VALUE: { type: ArgumentType.STRING, defaultValue: '0' },
                    },
                },
                {
                    opcode: 'tableColumns',
                    blockType: BlockType.REPORTER,
                    text: formatMessage({
                        id: 'smalrubyConsole.tableColumns',
                        default: 'number of columns of [LIST]',
                        description: 'report the number of columns of a list made a table',
                    }),
                    arguments: {
                        LIST: { type: ArgumentType.STRING, menu: 'lists' },
                    },
                    disableMonitor: true,
                },
                '---',
                {
                    opcode: 'histogram',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'smalrubyConsole.histogram',
                        default: 'show frequency distribution of [LIST_NAME] (class width [WIDTH])',
                        description: 'draw the frequency distribution of a list in the console',
                    }),
                    arguments: {
                        LIST_NAME: { type: ArgumentType.STRING, menu: 'listNames', defaultValue: ' ' },
                        WIDTH: { type: ArgumentType.NUMBER, defaultValue: 1 },
                    },
                },
                {
                    opcode: 'chart',
                    blockType: BlockType.COMMAND,
                    text: formatMessage({
                        id: 'smalrubyConsole.chart',
                        default: 'show [LIST_NAME] as [CHART]',
                        description: 'draw the values of a list as a chart (line or bar) in the console',
                    }),
                    arguments: {
                        LIST_NAME: { type: ArgumentType.STRING, menu: 'listNames', defaultValue: ' ' },
                        CHART: { type: ArgumentType.STRING, menu: 'chartTypes', defaultValue: CHART_TYPES[0] },
                    },
                },
            ],
            menus: {
                listNames: {
                    acceptReporters: false,
                    items: 'getListNamesMenuItems',
                },
                chartTypes: {
                    acceptReporters: false,
                    items: [
                        {
                            text: formatMessage({
                                id: 'smalrubyConsole.chartTypes.line',
                                default: 'line chart',
                                description: 'the line chart of the chart menu',
                            }),
                            value: 'line',
                        },
                        {
                            text: formatMessage({
                                id: 'smalrubyConsole.chartTypes.bar',
                                default: 'bar chart',
                                description: 'the bar chart of the chart menu',
                            }),
                            value: 'bar',
                        },
                    ],
                },
                lists: { acceptReporters: false, items: 'getListMenu' },
            },
            translationMap: translations,
        };
    }

    /**
     * The names of the lists the editing sprite can use (its own and the stage's), for the
     * list menu of the chart blocks. A blank item when there is none.
     * @returns {Array<string>} The names.
     */
    getListNamesMenuItems() {
        const target = this.runtime.getEditingTarget && this.runtime.getEditingTarget();
        const names = target ? target.getAllVariableNamesInScopeByType(Variable.LIST_TYPE) : [];
        return names.length > 0 ? names : [' '];
    }

    /**
     * The values of a list by its name (the sprite's, then the stage's), [] when there is none.
     * @param {string} name - The name of the list.
     * @param {object} util - The block utility.
     * @returns {Array} The values.
     */
    _listValues(name, util) {
        const target = util && util.target;
        if (!target || typeof target.lookupVariableByNameAndType !== 'function') return [];
        const list = target.lookupVariableByNameAndType(Cast.toString(name), Variable.LIST_TYPE);
        return list && Array.isArray(list.value) ? list.value : [];
    }

    /**
     * Draw the frequency distribution of a list in the console (`console.histogram(@a, 1)`).
     * @param {object} args - The arguments (`LIST_NAME`, `WIDTH`).
     * @param {object} util - The block utility.
     */
    histogram(args, util) {
        const name = Cast.toString(args.LIST_NAME);
        const data = histogramData(this._listValues(name, util), args.WIDTH);
        this.runtime.emit(CHART_EVENT, { type: 'histogram', name, ...data });
    }

    /**
     * Draw the values of a list in their order as a line or bar chart in the console
     * (`console.line_chart(@a)` / `console.bar_chart(@a)`).
     * @param {object} args - The arguments (`LIST_NAME`, `CHART`).
     * @param {object} util - The block utility.
     */
    chart(args, util) {
        const name = Cast.toString(args.LIST_NAME);
        const type = CHART_TYPES.includes(args.CHART) ? args.CHART : CHART_TYPES[0];
        this.runtime.emit(CHART_EVENT, { type, name, ...seriesData(this._listValues(name, util)) });
    }

    /**
     * The names of the lists that the editing sprite can use (its own and the stage's).
     * @returns {Array<string>} The names, sorted; `['']` when there is no list.
     */
    getListMenu() {
        const names = new Set();
        const targets = [
            this.runtime.getEditingTarget && this.runtime.getEditingTarget(),
            this.runtime.getTargetForStage && this.runtime.getTargetForStage(),
        ];
        targets.forEach((target) => {
            if (!target) return;
            Object.values(target.variables).forEach((v) => {
                if (v.type === 'list') names.add(v.name);
            });
        });
        const sorted = [...names].sort();
        return sorted.length > 0 ? sorted : [''];
    }

    /**
     * The list of a name that the target can use (its own or the stage's).
     * @param {object} args - The arguments (`LIST`).
     * @param {object} util - The block utility.
     * @returns {?object} The list variable.
     */
    _list(args, util) {
        if (!util || !util.target) return null;
        return util.target.lookupVariableByNameAndType(Cast.toString(args.LIST), 'list') || null;
    }

    /**
     * The place in the list of a row and a column of a table, from 0.
     * @param {object} list - The list variable.
     * @param {object} args - The arguments (`ROW`, `COLUMN`).
     * @returns {number} The place, or -1 out of the table (or before `makeTable`).
     */
    _place(list, args) {
        const columns = this._columns.get(list.id);
        if (!columns) return -1;
        const row = Cast.toNumber(args.ROW);
        const column = Cast.toNumber(args.COLUMN);
        if (!Number.isInteger(row) || !Number.isInteger(column)) return -1;
        if (row < 1 || column < 1 || column > columns) return -1;
        const place = (row - 1) * columns + (column - 1);
        return place < list.value.length ? place : -1;
    }

    /**
     * Empty a list and make it a table of a number of columns: one row of 0 (Ruby `@a = [[0, 0, 0]]`).
     * @param {object} args - The arguments (`LIST`, `COLUMNS`).
     * @param {object} util - The block utility.
     */
    makeTable(args, util) {
        const list = this._list(args, util);
        if (!list) return;
        const columns = Math.max(1, Math.min(200000, Math.floor(Cast.toNumber(args.COLUMNS))));
        list.value = new Array(columns).fill(0);
        list._monitorUpToDate = false;
        this._columns.set(list.id, columns);
    }

    /**
     * Report an item of a table (Ruby `@a[row - 1][column - 1]`): empty out of the table.
     * @param {object} args - The arguments (`LIST`, `ROW`, `COLUMN`).
     * @param {object} util - The block utility.
     * @returns {*} The item, or an empty string.
     */
    tableItem(args, util) {
        const list = this._list(args, util);
        if (!list) return '';
        const place = this._place(list, args);
        return place < 0 ? '' : list.value[place];
    }

    /**
     * Set an item of a table (Ruby `@a[row - 1][column - 1] = value`): nothing out of the table.
     * @param {object} args - The arguments (`LIST`, `ROW`, `COLUMN`, `VALUE`).
     * @param {object} util - The block utility.
     */
    setTableItem(args, util) {
        const list = this._list(args, util);
        if (!list) return;
        const place = this._place(list, args);
        if (place < 0) return;
        list.value[place] = args.VALUE;
        list._monitorUpToDate = false;
    }

    /**
     * Report the number of columns of a table (Ruby `@a[0].length`): 0 before `makeTable`.
     * @param {object} args - The arguments (`LIST`).
     * @param {object} util - The block utility.
     * @returns {number} The number of columns.
     */
    tableColumns(args, util) {
        const list = this._list(args, util);
        if (!list) return 0;
        return this._columns.get(list.id) || 0;
    }

    /**
     * Show a line in the console.
     * @param {object} args - The arguments (`TEXT`).
     */
    print(args) {
        this.runtime.emit(PRINT_EVENT, Cast.toString(args.TEXT));
    }

    /**
     * Wait for an answer and report it. The question is the one of `聞いて待つ`
     * with no words (`sensing_askandwait`), so its answer is also `答え`.
     * @param {object} args - The arguments (none).
     * @param {object} util - The block utility.
     * @returns {Promise<string>} The answer.
     */
    input(args, util) {
        const ask = this.runtime._primitives.sensing_askandwait;
        const answer = this.runtime._primitives.sensing_answer;
        if (!ask || !answer) return '';
        return Promise.resolve(ask({ QUESTION: '' }, util)).then(() => Cast.toString(answer()));
    }

    /**
     * Wait for an answer and report it as an integer (`【整数を入力】`, Ruby's
     * `console.gets.to_i`). The answer (`答え`) stays as typed.
     * @param {object} args - The arguments (none).
     * @param {object} util - The block utility.
     * @returns {Promise<number>} The integer.
     */
    inputInteger(args, util) {
        return Promise.resolve(this.input(args, util)).then(toInteger);
    }
}

module.exports = SmalrubyConsoleBlocks;
