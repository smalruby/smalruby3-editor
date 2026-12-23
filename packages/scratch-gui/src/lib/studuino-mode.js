// Studuino モード（#2213・M5・S1）。拡張機能「アーテックロボ」（smalrubotS1）の中の「動かし方」の 1 つで、
// プログラムを hex にして Studuino に書きこむ。状態の正は VM の studuino-settings.js（extensionStorage・#2212）。
// ここは GUI が使う判断（パレットに出すブロック・モードの切り替え）を 1 か所に集める。設計の正は
// docs/studuino-mode/README.md。
import {
    DEFAULTS as STUDUINO_PART_DEFAULTS,
    paletteBlocks as studuinoPaletteBlocks,
    STUDUINO_PART_BLOCKS,
} from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-blocks';
import {
    getStuduinoSettings,
    MODE_NORMAL,
    MODE_STUDUINO,
    setStuduinoSettings,
} from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';

/** 拡張機能の ID（Studuino モードはこの拡張機能の中の動かし方）。 */
const STUDUINO_EXTENSION_ID = 'smalrubotS1';

/** パレットの「入出力の設定」ボタンの callbackKey（#2215・S4）。 */
const STUDUINO_PORT_SETTINGS_CALLBACK = 'STUDUINO_PORT_SETTINGS';

/**
 * Studuino モードで使える標準のブロック（第 1 弾・S1。docs の「標準のブロック」）。
 * パレットに出すのも、使えないブロックの印（#2214）を決めるのも、この一覧を使う。
 * 部品のブロック（#2216）はここに足す。
 */
const STUDUINO_STANDARD_BLOCKS = Object.freeze([
    // イベント: 旗が押されたときだけ（電源を入れたときに動くのは 1 つだけ・M4）
    'event_whenflagclicked',
    // 制御（クローン・すべてを止めるは使えない）
    'control_wait',
    'control_repeat',
    'control_forever',
    'control_if',
    'control_if_else',
    'control_wait_until',
    'control_repeat_until',
    // 演算（文字列の演算・数学の関数は使えない）
    'operator_add',
    'operator_subtract',
    'operator_multiply',
    'operator_divide',
    'operator_random',
    'operator_gt',
    'operator_lt',
    'operator_equals',
    'operator_and',
    'operator_or',
    'operator_not',
    'operator_mod',
    'operator_round',
    // 調べる: タイマーだけ
    'sensing_timer',
    'sensing_resettimer',
    // 変数（数値だけ。表示・非表示とリストは使えない）
    'data_variable',
    'data_setvariableto',
    'data_changevariableby',
    // ブロック定義（#3162）。「ブロックを作る」の画面は Scratch のものをそのまま使う。
    // 引数は数（「数か文字」の入力）と真偽だけ（文字の値は使えない）・再帰は使えない
    'procedures_definition',
    'procedures_prototype',
    'procedures_call',
    'argument_reporter_string_number',
    'argument_reporter_boolean',
]);

/**
 * Studuino モードで使えるブロックの opcode の一覧。
 * @type {ReadonlyArray<string>}
 */
const STUDUINO_ALLOWED_BLOCKS = Object.freeze([
    ...STUDUINO_STANDARD_BLOCKS,
    // 部品のブロック（#2216）
    ...STUDUINO_PART_BLOCKS.map((b) => `${STUDUINO_EXTENSION_ID}_${b.opcode}`),
]);

/**
 * Studuino モードで使えるブロックか。
 * @param {string} opcode - ブロックの opcode。
 * @returns {boolean} 使えるなら true。
 */
const isStuduinoAllowedBlock = (opcode) => STUDUINO_ALLOWED_BLOCKS.includes(opcode);

/**
 * 設定が Studuino モードか。
 * @param {?object} settings - getStuduinoSettings の戻り値。
 * @returns {boolean} Studuino モードなら true。
 */
const isStuduinoModeSettings = (settings) => Boolean(settings && settings.mode === MODE_STUDUINO);

/**
 * 動かし方を変える（ポートの設定・補正値はそのまま）。保存は VM の extensionStorage。
 * @param {object} vm - VM。
 * @param {boolean} studuino - Studuino モードにするなら true、通常モードにもどすなら false。
 * @returns {?object} 書いたあとの設定（VM が無ければ null）。
 */
const setStuduinoMode = (vm, studuino) => {
    if (!vm || !vm.runtime) return null;
    const settings = getStuduinoSettings(vm.runtime);
    return setStuduinoSettings(vm.runtime, {
        ...settings,
        mode: studuino ? MODE_STUDUINO : MODE_NORMAL,
    });
};

/**
 * 日本語モードと Studuino モードが重なっているか（#3084）。最初のリリースでは、Studuino モードの間は日本語モード
 * （日本語タブと、コードタブでも日本語で書いている状態）を使わない。基板には画面が無く、日本語モードのコンソールが使えないため。
 * この重なりのガードで止めるのは Studuino モードだけ。通常モード（つないで動かす）でも、アーテックロボを足すと
 * しばらく日本語のタブを押せなくなるが、それは別の決まり（docs/design-system/textbook-layout.md の「日本語のタブを押せなくする」）。
 * @param {object} state - いまの状態。
 * @param {boolean} state.studuinoMode - Studuino モードか。
 * @param {boolean} state.dnclMode - 日本語モード（プログラムを日本語で書いている）か。
 * @param {boolean} state.japaneseTabActive - 日本語タブを開いているか。
 * @returns {boolean} 重なっていれば true。
 */
const conflictsWithJapanese = ({ studuinoMode, dnclMode, japaneseTabActive }) =>
    Boolean(studuinoMode) && (Boolean(dnclMode) || Boolean(japaneseTabActive));

const xmlEscape = (text) =>
    String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

/**
 * Studuino モードのパレットの先頭に置くカテゴリ（アーテックロボ）の XML。先頭に「入出力の設定」ボタン
 * （「変数を作る」と同じ形のボタン・S4）を置く。部品のブロック（#2216）はこのカテゴリに足す。
 * @param {object} options - 表示の文言と色。
 * @param {string} options.name - カテゴリの名前。
 * @param {string} options.buttonText - ボタンの文言。
 * @param {{colourPrimary: string, colourTertiary: string}} options.colors - カテゴリの色（拡張機能の色）。
 * @param {string} [options.blocksXml] - ボタンのあとに並べる部品のブロックの XML（#2216）。
 * @returns {string} category の XML。
 */
const makeStuduinoCategoryXml = ({ name, buttonText, colors, blocksXml = '' }) =>
    `<category name="${xmlEscape(name)}" id="${STUDUINO_EXTENSION_ID}" toolboxitemid="${STUDUINO_EXTENSION_ID}" ` +
    `colour="${xmlEscape(colors.colourPrimary)}" secondaryColour="${xmlEscape(colors.colourTertiary)}">` +
    `<button text="${xmlEscape(buttonText)}" callbackKey="${STUDUINO_PORT_SETTINGS_CALLBACK}"></button>` +
    `${blocksXml}</category>`;

const numberXml = (name, value) =>
    `<value name="${name}"><shadow type="math_number"><field name="NUM">${value}</field></shadow></value>`;
const fieldXml = (name, value) => `<field name="${name}">${xmlEscape(value)}</field>`;

/** 部品のブロックの、ポート以外の引数の既定（パレットに並べるときの値）。 */
const PART_BLOCK_ARGUMENTS = Object.freeze({
    studuinoDcMotorSpeed: () => numberXml('SPEED', STUDUINO_PART_DEFAULTS.SPEED),
    studuinoDcMotorDirection: () => fieldXml('DIRECTION', 'normal'),
    studuinoDcMotorStop: () => fieldXml('MODE', 'brake'),
    studuinoServo: () => numberXml('ANGLE', STUDUINO_PART_DEFAULTS.ANGLE),
    studuinoServoReserve: () => numberXml('ANGLE', STUDUINO_PART_DEFAULTS.ANGLE),
    studuinoServoMoveReservedIn: () => numberXml('SECS', STUDUINO_PART_DEFAULTS.SECS),
    studuinoLed: () => fieldXml('STATE', 'on'),
    studuinoBuzzerOn: () => numberXml('PITCH', STUDUINO_PART_DEFAULTS.PITCH),
});

/**
 * Studuino モードのパレットに並べる部品のブロックの XML（#2216・S2）。割り当てた部品のブロックだけを、
 * その部品の最初のポートを選んだ形で並べる（予約したサーボモーターを動かすブロックはポートを持たない）。
 * @param {object} settings - getStuduinoSettings の戻り値（redux の写しでもよい）。
 * @returns {string} block の XML を並べたもの。
 */
const makeStuduinoPartBlocksXml = (settings) =>
    studuinoPaletteBlocks(settings)
        .map(({ opcode, ports, hasPort }) => {
            const type = `${STUDUINO_EXTENSION_ID}_${opcode}`;
            const port = hasPort ? fieldXml('PORT', ports[0]) : '';
            const rest = PART_BLOCK_ARGUMENTS[opcode] ? PART_BLOCK_ARGUMENTS[opcode]() : '';
            return `<block type="${type}">${port}${rest}</block>`;
        })
        .join('');

/**
 * toolbox の XML の先頭（最初のカテゴリの前）にカテゴリを入れる。
 * @param {?string} toolboxXML - makeToolboxXML の戻り値。
 * @param {string} categoryXML - 入れるカテゴリ。
 * @returns {?string} 入れたあとの XML（toolboxXML が無ければそのまま）。
 */
const prependToolboxCategory = (toolboxXML, categoryXML) => {
    if (!toolboxXML) return toolboxXML;
    const match = toolboxXML.match(/^\s*<xml[^>]*>/);
    if (!match) return toolboxXML;
    const head = match[0];
    return `${head}\n${categoryXML}\n<sep gap="36"/>${toolboxXML.slice(head.length)}`;
};

/**
 * パレットの「入出力の設定」ボタンのコールバックを登録する。
 * scratch-blocks v2 の FlyoutButton は、押されたときにメインのワークスペース（targetWorkspace）の
 * コールバックを引くので、パレット（flyout）のワークスペースではなくメインのワークスペースに登録する。
 * 開くのはクリックが済んでから（scratch-blocks の「変数を作る」と同じ）。同じクリックでモーダルを開くと、
 * そのクリックがモーダルの外側の押下として受け取られて、すぐ閉じてしまう。
 * @param {object} workspace - メインのワークスペース。
 * @param {function(): void} onOpen - 入出力の設定を開く。
 */
const registerStuduinoPaletteButtons = (workspace, onOpen) => {
    workspace.registerButtonCallback(STUDUINO_PORT_SETTINGS_CALLBACK, () => {
        requestAnimationFrame(() => {
            setTimeout(() => onOpen());
        });
    });
};

/**
 * 通常モード（つないで動かす）が Web Serial のポートを開いていれば閉じる（#4539）。Studuino への書きこみは
 * 同じポートを開くので、開いたままだと書きこめない。拡張機能を読みこんでいなければ何もしない。
 * @param {object} vm - VM。
 * @returns {Promise} ポートを閉じ終えたら（閉じなくてよいときはすぐ）解決する。
 */
const closeNormalModePort = (vm) => {
    const extensions = vm && vm.runtime && vm.runtime.peripheralExtensions;
    const ext = extensions && extensions[STUDUINO_EXTENSION_ID];
    if (!ext || typeof ext.isPortOpen !== 'function' || !ext.isPortOpen()) return Promise.resolve();
    return Promise.resolve(ext.closePort());
};

export {
    closeNormalModePort,
    conflictsWithJapanese,
    makeStuduinoPartBlocksXml,
    STUDUINO_ALLOWED_BLOCKS,
    STUDUINO_EXTENSION_ID,
    STUDUINO_PORT_SETTINGS_CALLBACK,
    makeStuduinoCategoryXml,
    prependToolboxCategory,
    registerStuduinoPaletteButtons,
    STUDUINO_STANDARD_BLOCKS,
    isStuduinoAllowedBlock,
    isStuduinoModeSettings,
    setStuduinoMode,
};
