// アクティビティ図の箱に書く文（ブロックの文）を、VM 形式のブロック（Ruby → ブロック変換の出力
// `converter.blocks`）から作る純粋関数。文言は `format(id, values)` で引く（GUI では intl.formatMessage、
// テストでは locale の表）。対応していないブロックは `blockName(opcode)`（scratch-blocks の Msg の
// テンプレート「%1 歩動かす」など）に穴の値を入れる。拡張機能のブロックは Msg に無いので、VM が読みこんだ拡張機能の
// ブロックの JSON（`extensionBlock(opcode)`・extension-blocks.js）から文を作る。どれも無ければ opcode を書く。
import { dropdownText, extensionBlockText } from './extension-blocks';
import {
    isMethodBlock,
    isReturnValueBlock,
    methodCallsOf,
    methodNameOf,
    returnValueIdsIn,
    valueInputIds,
} from './method-calls';

const P = 'gui.lessons.activityDiagram.';
// 変換器（ruby-to-blocks-converter/operators.js）が `.to_i` の「切り下げ」に付ける注釈
const TO_I_MARKER = '@ruby:method:to_i';

/**
 * locale の表（`activity-diagram.locale.js` の ja など）から `format` を作る。`{name}` を値で置きかえる。
 * @param {object} table - id → 文言。
 * @returns {function(string, object=): string} format。
 */
export const formatFromTable =
    (table) =>
    (id, values = {}) =>
        String(Object.prototype.hasOwnProperty.call(table, id) ? table[id] : id).replace(
            /\{(\w+)\}/g,
            (match, key) => (Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match),
        );

// 数の穴のシャドウ（値をそのまま書く）
const NUMBER_SHADOWS = ['math_number', 'math_whole_number', 'math_positive_number', 'math_integer', 'math_angle'];

// キーの名前（▼の値）→ 文言
const KEY_MESSAGES = {
    space: 'key.space',
    'up arrow': 'key.upArrow',
    'down arrow': 'key.downArrow',
    'left arrow': 'key.leftArrow',
    'right arrow': 'key.rightArrow',
    any: 'key.any',
};

// 触れた の相手の特別な名前 → 文言
const OBJECT_MESSAGES = {
    _mouse_: 'mousePointer',
    _edge_: 'edge',
};

// 「(…) の (絶対値)」の ▼ の値 → 文言（言語で変わるものだけ）
const MATHOP_MESSAGES = {
    abs: 'mathop.abs',
    floor: 'mathop.floor',
    ceiling: 'mathop.ceiling',
    sqrt: 'mathop.sqrt',
};

// opcode を大文字にした名前と scratch-blocks の Msg の名前が違う、穴に値を入れるだけでよいブロック → Msg の名前
// （`blockName` は名前を大文字にして引くので、Msg の名前をそのまま渡せる・#3620）。▼の値を言葉にする要があるもの
// （数学の関数・番目の文字）は value の switch で書く
const MSG_NAMES = Object.freeze({
    operator_length: 'OPERATORS_LENGTH',
    operator_round: 'OPERATORS_ROUND',
    operator_contains: 'OPERATORS_CONTAINS',
    control_delete_this_clone: 'CONTROL_DELETETHISCLONE',
    control_create_clone_of: 'CONTROL_CREATECLONEOF',
    sound_seteffectto: 'SOUND_SETEFFECTO',
    // LOOKS_NEXTBACKDROP は「背景を (次の背景) にする」の ▼ の項目
    looks_nextbackdrop: 'LOOKS_NEXTBACKDROP_BLOCK',
});

// ▼ の値 → Msg の名前（値を大文字にして、記号を除いた名前のもの）
const msgNamesOf = (prefix, values) =>
    Object.fromEntries(values.map((value) => [value, `${prefix}_${value.replace(/[^A-Za-z]/g, '').toUpperCase()}`]));

const LOOKS_EFFECTS = msgNamesOf('LOOKS_EFFECT', [
    'COLOR',
    'FISHEYE',
    'WHIRL',
    'PIXELATE',
    'MOSAIC',
    'BRIGHTNESS',
    'GHOST',
]);
const SOUND_EFFECTS = msgNamesOf('SOUND_EFFECTS', ['PITCH', 'PAN']);
const NUMBER_NAMES = msgNamesOf('LOOKS_NUMBERNAME', ['number', 'name']);

// パレットの文のテンプレートの %1・%2・… に入る穴（scratch-blocks の定義の args0 の順・#3629・#3803）。
// 文字列は入力かフィールドの名前、`[フィールドの名前, 表]` は ▼ の値 → Msg の名前（表に無い値はそのまま書く）、
// `{ text }` は決まった文字（向きの矢印の画像の代わり）。
// ここに無いブロックは、入力 → フィールドの順で埋める。入力の並びはブロックの作られ方で変わるので、
// 穴が 2 つ以上あるブロックか、▼ の値を言葉にするブロックは、ここに書く
const TEMPLATE_ARGS = Object.freeze({
    motion_turnright: [{ text: '↻' }, 'DEGREES'],
    motion_turnleft: [{ text: '↺' }, 'DEGREES'],
    motion_gotoxy: ['X', 'Y'],
    motion_glidesecstoxy: ['SECS', 'X', 'Y'],
    motion_glideto: ['SECS', 'TO'],
    motion_setrotationstyle: [
        ['STYLE', msgNamesOf('MOTION_SETROTATIONSTYLE', ['left-right', "don't rotate", 'all around'])],
    ],
    looks_seteffectto: [['EFFECT', LOOKS_EFFECTS], 'VALUE'],
    looks_changeeffectby: [['EFFECT', LOOKS_EFFECTS], 'CHANGE'],
    looks_gotofrontback: [['FRONT_BACK', msgNamesOf('LOOKS_GOTOFRONTBACK', ['front', 'back'])]],
    looks_goforwardbackwardlayers: [
        ['FORWARD_BACKWARD', msgNamesOf('LOOKS_GOFORWARDBACKWARDLAYERS', ['forward', 'backward'])],
        'NUM',
    ],
    looks_costumenumbername: [['NUMBER_NAME', NUMBER_NAMES]],
    looks_backdropnumbername: [['NUMBER_NAME', NUMBER_NAMES]],
    sound_seteffectto: [['EFFECT', SOUND_EFFECTS], 'VALUE'],
    sound_changeeffectby: [['EFFECT', SOUND_EFFECTS], 'VALUE'],
    event_whengreaterthan: [
        ['WHENGREATERTHANMENU', msgNamesOf('EVENT_WHENGREATERTHAN', ['LOUDNESS', 'TIMER'])],
        'VALUE',
    ],
    control_stop: [
        [
            'STOP_OPTION',
            {
                all: 'CONTROL_STOP_ALL',
                'this script': 'CONTROL_STOP_THIS',
                'other scripts in sprite': 'CONTROL_STOP_OTHER',
            },
        ],
    ],
    sensing_coloristouchingcolor: ['COLOR', 'COLOR2'],
    sensing_setdragmode: [['DRAG_MODE', msgNamesOf('SENSING_SETDRAGMODE', ['draggable', 'not draggable'])]],
    sensing_current: [
        [
            'CURRENTMENU',
            msgNamesOf('SENSING_CURRENT', ['YEAR', 'MONTH', 'DATE', 'DAYOFWEEK', 'HOUR', 'MINUTE', 'SECOND']),
        ],
    ],
    // ▼ には、相手の変数の名前も入る（表に無いので、そのまま書く）
    sensing_of: [
        [
            'PROPERTY',
            {
                ...msgNamesOf('SENSING_OF', [
                    'x position',
                    'y position',
                    'direction',
                    'costume name',
                    'size',
                    'volume',
                    'backdrop name',
                ]),
                'costume #': 'SENSING_OF_COSTUMENUMBER',
                'backdrop #': 'SENSING_OF_BACKDROPNUMBER',
            },
        ],
        'OBJECT',
    ],
    operator_contains: ['STRING1', 'STRING2'],
    data_addtolist: ['ITEM', 'LIST'],
    data_deleteoflist: ['INDEX', 'LIST'],
    data_insertatlist: ['ITEM', 'INDEX', 'LIST'],
    data_replaceitemoflist: ['INDEX', 'LIST', 'ITEM'],
    data_itemoflist: ['INDEX', 'LIST'],
    data_itemnumoflist: ['ITEM', 'LIST'],
    data_listcontainsitem: ['LIST', 'ITEM'],
});

// ▼ のメニューのシャドウの、内部の値のままでは読めない項目 → Msg の名前
const MENU_MSG_NAMES = Object.freeze({
    motion_goto_menu: { _random_: 'MOTION_GOTO_RANDOM' },
    motion_glideto_menu: { _random_: 'MOTION_GLIDETO_RANDOM' },
    motion_pointtowards_menu: { _random_: 'MOTION_POINTTOWARDS_RANDOM' },
    sensing_of_object_menu: { _stage_: 'SENSING_OF_STAGE' },
    looks_backdrops: {
        'next backdrop': 'LOOKS_NEXTBACKDROP',
        'previous backdrop': 'LOOKS_PREVIOUSBACKDROP',
        'random backdrop': 'LOOKS_RANDOMBACKDROP',
    },
});

const ownValue = (table, key) => (table && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null);

// 「自分自身 のクローンを作る」の ▼ の値
const CLONE_MYSELF = '_myself_';

// 記号で書く演算（どの locale でも同じ）
// アーテックロボの LED・DC モーターの ▼（左・右）が指すポート
const STUDUINO_LED_PORTS = Object.freeze({ left: 'A0', right: 'A1' });
const STUDUINO_MOTOR_PORTS = Object.freeze({ left: 'M1', right: 'M2' });

// AkaDako（g2s）の ▼ の値: 接続先（ボタン・人感センサーは文言、ピンはその名前）と、カラー LED の色
const G2S_CONNECTOR_MESSAGES = Object.freeze({ A: 'buttonA', B: 'buttonB', PIR: 'motionSensor' });
const G2S_PINS = Object.freeze({ 10: 'A1', 11: 'A2', 6: 'B1', 9: 'B2' });
const G2S_COLORS = Object.freeze({
    '0xff, 0, 0': 'red',
    '0xff, 0xa5, 0': 'orange',
    '0xff, 0xff, 0': 'yellow',
    '0, 0xff, 0': 'green',
    '0, 0, 0xff': 'blue',
    '0x4b, 0, 0x82': 'indigo',
    '0xee, 0x82, 0xee': 'violet',
    '0x80, 0, 0x80': 'purple',
    '0xff, 0xff, 0xff': 'white',
    '0, 0, 0': 'black',
    rainbow: 'rainbow',
});
// 「B2 の値」のように読むピンの値（`g2s_analogLevelB2` など）
const G2S_PIN_LEVEL = /^g2s_(?:analog|digital)Level([AB][12])$/;

// opcode → [記号, 左の穴, 右の穴]
const SYMBOL_OPERATORS = {
    operator_equals: ['=', 'OPERAND1', 'OPERAND2'],
    operator_lt: ['<', 'OPERAND1', 'OPERAND2'],
    operator_gt: ['>', 'OPERAND1', 'OPERAND2'],
    operator_add: ['+', 'NUM1', 'NUM2'],
    operator_subtract: ['-', 'NUM1', 'NUM2'],
    operator_multiply: ['×', 'NUM1', 'NUM2'],
    operator_divide: ['÷', 'NUM1', 'NUM2'],
    operator_mod: ['mod', 'NUM1', 'NUM2'],
};

// 比べる・計算する記号（文では前後に空白を入れて書く。layout.js が記号の直後で折らないために使う）
export const OPERATOR_SYMBOLS = Object.freeze(Object.values(SYMBOL_OPERATORS).map(([symbol]) => symbol));

/**
 * 帽子のブロックか（スクリプトの始まりのきっかけ）。
 * @param {string} opcode - opcode。
 * @returns {boolean} 帽子か。
 */
export const isHatOpcode = (opcode) =>
    /^event_when/.test(opcode) || opcode === 'control_start_as_clone' || opcode === 'procedures_definition';

const firstFieldValue = (block) => {
    const names = Object.keys(block.fields || {});
    return names.length > 0 ? block.fields[names[0]].value : '';
};

/**
 * ブロックの文を作る道具をまとめて作る。
 * @param {object} options - 作り方。
 * @param {function(string, object=): string} options.format - 文言を引く関数（id は接頭辞を除いた名前でなく完全な id）。
 * @param {?function(string): ?string} [options.blockName] - 対応していないブロックの名前のテンプレート（%1 などの穴つき）。
 *   引数は opcode（Msg の名前が opcode と違うブロックは Msg の名前）で、大文字にして scratch-blocks の Msg を引く。
 * @param {?function(object): ?string} [options.blockText] - 対応していないブロックの文（ワークスペースに出ている
 *   ブロックの文そのもの。右クリックで描く図・#1647）。あればテンプレートより先に使う（拡張機能のブロックの文は
 *   scratch-blocks の Msg に無いため）。null を返せばテンプレートを使う。
 * @param {?function(object): boolean} [options.isHat] - opcode では帽子と分からないブロック（拡張機能の
 *   「〜とき」など）を帽子として扱うか（右クリックで描く図では、上につながらないブロックを帽子とみなす）。
 * @param {?function(string): ?{json: object, hat: boolean}} [options.extensionBlock] - 拡張機能のブロックの JSON
 *   （`extensionBlocksOf` の戻り値）。あれば Msg のテンプレートより先に使い、`hat` のブロックは帽子として扱う。
 * @param {?function(object): ?string} [options.commentText] - ブロックに付いた注釈の文。Ruby の `.to_i` と `.floor` は
 *   同じ「切り下げ」のブロックで、ちがいは変換器が `.to_i` に付ける注釈だけなので、これで見分ける。
 * @returns {object} `{hat, statement, value, condition, isFolded}`。どれも `(blocks, id)` を受ける。`isFolded` は、
 *   次のブロックの文にまとめたので図に出さないブロック（値を返すメソッドのブロック）か。
 */
export const createBlockLabeler = ({
    format,
    blockName = null,
    blockText = null,
    isHat = null,
    extensionBlock = null,
    commentText = null,
}) => {
    const f = (key, values) => format(`${P}${key}`, values);
    const empty = () => f('empty');
    const literal = (text) => f('literal', { text });

    // メソッドのブロックと「戻り値」の組（ブロックの集合ごとに 1 回だけ調べる）
    const callsCache = new WeakMap();
    const callsOf = (blocks) => {
        if (!callsCache.has(blocks)) callsCache.set(blocks, methodCallsOf(blocks));
        return callsCache.get(blocks);
    };

    // Ruby タブで `.to_i` と書いて作った「切り下げ」か（注釈は変換器が付ける）
    const isMarkedToI = (block) =>
        Boolean(
            commentText &&
            block.opcode === 'operator_mathop' &&
            fieldValue(block, 'OPERATOR') === 'floor' &&
            commentText(block) === TO_I_MARKER,
        );
    const hasMarkedToI = (blocks, block) =>
        valueInputIds(block).some(
            (id) => blocks[id] && (isMarkedToI(blocks[id]) || hasMarkedToI(blocks, blocks[id])),
        );

    // ワークスペースに出ている文。`.to_i` を読むブロックの文には「切り下げ」と出るので使わない。まとめたメソッドを読むブロックの文には「戻り値」としか出ず、何の値か分からないので使わない
    const workspaceText = (blocks, block) => {
        if (!blockText || hasMarkedToI(blocks, block)) return null;
        if (returnValueIdsIn(blocks, block).some((id) => callsOf(blocks).sources.has(id))) return null;
        return blockText(block);
    };

    // 値の穴（ブロック・シャドウ）の文
    const value = (blocks, id) => {
        const block = id ? blocks[id] : null;
        if (!block) return empty();
        const { opcode } = block;
        if (NUMBER_SHADOWS.includes(opcode)) return String(firstFieldValue(block));
        if (opcode === 'text') {
            const text = String(firstFieldValue(block));
            if (text === '') return empty();
            // 文字の穴に入った数（「答え = 7」の 7）は数として書く
            return /^-?\d+(\.\d+)?$/.test(text) ? text : literal(text);
        }
        const input = (name) => inputValue(blocks, block, name);
        if (isReturnValueBlock(block)) {
            const source = callsOf(blocks).sources.get(id);
            if (source) return methodText(blocks, blocks[source]);
            return (blockText && blockText(block)) || f('returnValue');
        }
        if (SYMBOL_OPERATORS[opcode]) {
            const [symbol, left, right] = SYMBOL_OPERATORS[opcode];
            return `${input(left)} ${symbol} ${input(right)}`;
        }
        switch (opcode) {
            case 'data_variable':
            case 'data_listcontents':
                return String(firstFieldValue(block));
            // 自分で作ったブロックの引数（定義の中で使う）は、変数と同じく名前で書く
            case 'argument_reporter_string_number':
            case 'argument_reporter_boolean':
                return fieldValue(block, 'VALUE');
            case 'sensing_answer':
                return f('answer');
            case 'sensing_timer':
                return f('timer');
            case 'operator_and':
                return f('and', { a: input('OPERAND1'), b: input('OPERAND2') });
            case 'operator_or':
                return f('or', { a: input('OPERAND1'), b: input('OPERAND2') });
            case 'operator_not':
                return f('not', { a: input('OPERAND') });
            case 'operator_join':
                return f('join', { a: input('STRING1'), b: input('STRING2') });
            case 'operator_random':
                return f('random', { from: input('FROM'), to: input('TO') });
            // opcode と scratch-blocks の Msg の名前が違うので、Msg のテンプレートでは引けない（#3620）
            case 'operator_mathop':
                if (isTextToNumber(blocks, block)) return f('toNumber', { value: input('NUM') });
                return f('mathop', { num: grouped(input('NUM')), op: mathopName(fieldValue(block, 'OPERATOR')) });
            case 'operator_letter_of':
                return f('letterOf', { letter: grouped(input('LETTER')), string: grouped(input('STRING')) });
            case 'meshV2_getSensorValue':
                return f('sensorValue', { name: input('NAME') });
            case 'smalrubotS1_getSensorValue':
                return f('studuino.sensor', { sensor: studuinoName('sensor', fieldValue(block, 'POSITION')) });
            // AkaDako（g2s）のセンサーは「人感センサーの値」「Aボタンが1」のように書く（#3771）
            case 'g2s_motionSensorValue':
                return f('g2s.motionSensorValue');
            case 'g2s_getAnalogBrightness':
            case 'g2s_getBrightness':
                return f('g2s.brightness');
            case 'g2s_digitalIsHigh':
                return f('g2s.isHigh', { connector: g2sConnector(blocks, block) });
            case 'sensing_touchingobject':
                return f('touching', { object: input('TOUCHINGOBJECTMENU') });
            case 'sensing_keypressed':
                return f('keyPressed', { key: input('KEY_OPTION') });
            case 'procedures_prototype':
                return procedureText(blocks, block, 'argumentnames');
            default:
                break;
        }
        if (G2S_PIN_LEVEL.test(opcode)) return f('g2s.pinValue', { pin: G2S_PIN_LEVEL.exec(opcode)[1] });
        if (block.shadow) {
            const extension = extensionBlock ? extensionBlock(opcode) : null;
            const raw = String(firstFieldValue(block));
            // 拡張機能の ▼ のメニュー（`<拡張機能>_menu_<名前>`）は、項目の文（いまの言語）を、組みこみの ▼ と同じく
            // 「」で囲んで書く。ブロック自身のフィールドの ▼（「ゴール の 座標」）は、組みこみの効果などと同じく囲まない
            const text = extension ? dropdownText((extension.json.args0 || [])[0], raw) : null;
            return text ? literal(text) : menuValue(opcode, raw);
        }
        return generic(blocks, block);
    };

    // `"10:3".split(":")[0]` の `[0]` のように、`split` で分けたもののメソッドなら、`split` のブロック。ほかは null
    const splitOfReceiver = (blocks, block) => {
        const receiver = block.inputs && block.inputs.RECEIVER;
        const split = receiver ? blocks[callsOf(blocks).sources.get(receiver.block)] : null;
        return split && methodNameOf(split) === 'split' ? split : null;
    };

    // `.to_i` の注釈のある「切り下げ」と、文字列を返すメソッドの値の「切り下げ」は `.to_i`（Ruby の文字列に floor は無い）なので、数にすると書く
    const isTextToNumber = (blocks, block) => {
        if (fieldValue(block, 'OPERATOR') !== 'floor' || !block.inputs || !block.inputs.NUM) return false;
        if (isMarkedToI(block)) return true;
        const source = blocks[callsOf(blocks).sources.get(block.inputs.NUM.block)];
        if (!source) return false;
        return source.opcode === 'smalrubyRuby_stringMethod' || splitOfReceiver(blocks, source) !== null;
    };

    // メソッドのブロックの文。`split` と、分けたものの `[n]` は言葉で、ほかは Ruby の書き方（「〜.reverse」）で書く
    const methodText = (blocks, block) => {
        const method = methodNameOf(block);
        const split = method === '[]' ? splitOfReceiver(blocks, block) : null;
        if (split) {
            return f('splitItem', {
                string: inputValue(blocks, split, 'RECEIVER'),
                separator: inputValue(blocks, split, 'ARG1'),
                index: inputValue(blocks, block, 'ARG1'),
            });
        }
        // `reverse!` のように変数を変えるメソッドは、変数の名前をフィールドに持つ
        const receiver = fieldValue(block, 'RECEIVER') || inputValue(blocks, block, 'RECEIVER');
        if (method === 'split') return f('split', { string: receiver, separator: inputValue(blocks, block, 'ARG1') });
        const args = ['ARG1', 'ARG2']
            .filter((name) => block.inputs && block.inputs[name])
            .map((name) => inputValue(blocks, block, name));
        if (method === '[]') return `${receiver}[${args.join(', ')}]`;
        if (method === '*') return `${receiver} × ${args.join(', ')}`;
        return `${receiver}.${method}${args.length > 0 ? `(${args.join(', ')})` : ''}`;
    };

    // ▼のメニューのシャドウの値（メッセージ・キー・触れる相手など）
    const menuValue = (opcode, raw) => {
        if (OBJECT_MESSAGES[raw]) return f(OBJECT_MESSAGES[raw]);
        if (raw === CLONE_MYSELF) return msgText('CONTROL_CREATECLONEOF_MYSELF', raw);
        const msgName = ownValue(MENU_MSG_NAMES[opcode], raw);
        if (msgName) return msgText(msgName, raw);
        if (/key/i.test(opcode) && KEY_MESSAGES[raw]) return f(KEY_MESSAGES[raw]);
        if (raw === '') return empty();
        return literal(raw);
    };

    const inputValue = (blocks, block, name) => {
        const input = block.inputs && block.inputs[name];
        if (!input) return empty();
        return value(blocks, input.block || input.shadow);
    };

    // 自分で作ったブロック（定義の見本・呼び出し）の文: proccode「ジャンプ %s」の穴に、呼び出しなら入っている値、
    // 見本なら引数の名前を入れる。mutation の argumentids / argumentnames は JSON の文字列
    const procedureText = (blocks, block, argsKey) => {
        const mutation = block.mutation || {};
        let args = [];
        try {
            args = JSON.parse(mutation[argsKey] || '[]');
        } catch (e) {
            args = [];
        }
        let i = 0;
        return String(mutation.proccode || block.opcode)
            .replace(/%[snb]/g, () => {
                const arg = args[i++];
                if (typeof arg !== 'string') return empty();
                return argsKey === 'argumentids' ? inputValue(blocks, block, arg) : `(${arg})`;
            })
            .replace(/\s+/g, ' ')
            .trim();
    };

    // アーテックロボの ▼ の値の名前（知らない値はそのまま）
    const studuinoName = (kind, raw) => {
        const key = `${P}studuino.${kind}.${raw}`;
        const text = format(key);
        return text && text !== key ? text : raw;
    };

    // AkaDako の接続先の ▼（ブロックのフィールド。古い変換器ではメニューのブロック）の名前
    const g2sConnector = (blocks, block) => {
        const input = block.inputs && block.inputs.CONNECTOR;
        const menu = input ? blocks[input.block || input.shadow] : null;
        const raw = fieldValue(block, 'CONNECTOR') || (menu ? String(firstFieldValue(menu)) : '');
        if (G2S_CONNECTOR_MESSAGES[raw]) return f(`g2s.connector.${G2S_CONNECTOR_MESSAGES[raw]}`);
        return G2S_PINS[raw] || raw;
    };

    // カラー LED の色の穴: ▼ の色は名前で、ほかのブロックはその文で書く
    const g2sColor = (blocks, block) => {
        const input = block.inputs && block.inputs.COLOR;
        const inner = input ? blocks[input.block || input.shadow] : null;
        if (inner && inner.shadow && /^g2s_menu_/.test(inner.opcode)) {
            const name = G2S_COLORS[String(firstFieldValue(inner))];
            if (name) return f(`g2s.color.${name}`);
        }
        return inputValue(blocks, block, 'COLOR');
    };

    // 式（「x - y」など空白を含む値）を、どこまでが穴の中かが分かるように ( ) で囲む
    // （空の穴の文「( )」は、もう囲んであるので囲まない）
    const grouped = (text) => (text !== empty() && /\s/.test(text) ? `(${text})` : text);

    // 「(…) の (絶対値)」の ▼ の値の名前（sin・log など、どの言語でも同じものはそのまま）
    const mathopName = (raw) => {
        const key = MATHOP_MESSAGES[raw];
        return key ? f(key) : raw;
    };

    // scratch-blocks の Msg の文（▼ の値の言葉など）。引けなければ fallback
    const msgText = (name, fallback) => (blockName && blockName(name)) || fallback;

    // テンプレートの %n に args を入れる
    const fillTemplate = (template, args) =>
        template
            .replace(/%(\d+)/g, (match, n) => (Number(n) > args.length ? empty() : args[Number(n) - 1]))
            .replace(/\s+/g, ' ')
            .trim();

    // テンプレートの穴に入れる文を、%1 から順に並べる
    const templateArgs = (blocks, block) => {
        const names = TEMPLATE_ARGS[block.opcode];
        if (!names) {
            return [
                ...Object.keys(block.inputs || {})
                    .filter((name) => !/^SUBSTACK/.test(name))
                    .map((name) => inputValue(blocks, block, name)),
                ...Object.keys(block.fields || {}).map((name) => fieldValue(block, name)),
            ];
        }
        return names.map((entry) => {
            if (Array.isArray(entry)) {
                const raw = fieldValue(block, entry[0]);
                const msgName = ownValue(entry[1], raw);
                return msgName ? msgText(msgName, raw) : raw;
            }
            if (entry.text) return entry.text;
            return ownValue(block.fields, entry) ? fieldValue(block, entry) : inputValue(blocks, block, entry);
        });
    };

    // ブロックの文のテンプレート。「止める」は定義が JSON でなく、文言（en は「stop」、ja は空白）の後ろに ▼ が付く
    const templateOf = (opcode) => {
        const template = blockName ? blockName(MSG_NAMES[opcode] || opcode) : null;
        return template && opcode === 'control_stop' ? `${template} %1` : template;
    };

    const keyName = (raw) => (KEY_MESSAGES[raw] ? f(KEY_MESSAGES[raw]) : raw);

    // 対応していないブロック: ブロックの文（blockText）があればそれを、無ければテンプレートの %n に
    // 穴の値を入れる
    const generic = (blocks, block) => {
        const text = workspaceText(blocks, block);
        if (text) return text;
        const extension = extensionBlock ? extensionBlock(block.opcode) : null;
        if (extension) {
            return extensionBlockText(extension.json, (arg) => {
                if (arg.type === 'input_value') return inputValue(blocks, block, arg.name);
                const raw = fieldValue(block, arg.name);
                if (arg.type === 'field_dropdown') return dropdownText(arg, raw) || raw;
                return raw;
            });
        }
        const template = templateOf(block.opcode);
        if (!template) return (blockText && blockText(block)) || block.opcode;
        return fillTemplate(template, templateArgs(blocks, block));
    };

    const fieldValue = (block, name) => {
        const field = block.fields && block.fields[name];
        return field ? String(field.value) : '';
    };

    // 帽子のブロックの文。帽子でなければ null
    const hat = (blocks, id) => {
        const block = blocks[id];
        if (!block) return null;
        const extension = extensionBlock ? extensionBlock(block.opcode) : null;
        if (!(isHatOpcode(block.opcode) || (isHat && isHat(block)) || (extension && extension.hat))) return null;
        switch (block.opcode) {
            case 'event_whenflagclicked':
                return f('hat.flag');
            case 'event_whenkeypressed':
                return f('hat.key', { key: keyName(fieldValue(block, 'KEY_OPTION')) });
            case 'event_whenthisspriteclicked':
                return f('hat.spriteClicked');
            case 'event_whenstageclicked':
                return f('hat.stageClicked');
            case 'event_whenbroadcastreceived':
                return f('hat.receive', { name: literal(fieldValue(block, 'BROADCAST_OPTION')) });
            case 'control_start_as_clone':
                return f('hat.clone');
            case 'procedures_definition':
                return f('hat.define', { name: inputValue(blocks, block, 'custom_block') });
            case 'event_whenbackdropswitchesto':
                return f('hat.backdrop', { name: literal(fieldValue(block, 'BACKDROP')) });
            default:
                return generic(blocks, block);
        }
    };

    // 「処理」の箱に書くブロックの文
    const statement = (blocks, id) => {
        const block = blocks[id];
        const input = (name) => inputValue(blocks, block, name);
        switch (block.opcode) {
            case 'looks_say':
                return f('say', { message: input('MESSAGE') });
            case 'looks_sayforsecs':
                return f('sayForSecs', { message: input('MESSAGE'), secs: input('SECS') });
            case 'looks_think':
                return f('think', { message: input('MESSAGE') });
            case 'looks_thinkforsecs':
                return f('thinkForSecs', { message: input('MESSAGE'), secs: input('SECS') });
            case 'sensing_askandwait':
                return f('ask', { question: input('QUESTION') });
            case 'event_broadcast':
                return f('broadcast', { name: input('BROADCAST_INPUT') });
            case 'event_broadcastandwait':
                return f('broadcastAndWait', { name: input('BROADCAST_INPUT') });
            case 'data_setvariableto':
                return f('setVariable', { variable: fieldValue(block, 'VARIABLE'), value: input('VALUE') });
            case 'data_changevariableby':
                return f('changeVariable', { variable: fieldValue(block, 'VARIABLE'), value: input('VALUE') });
            case 'control_wait':
                return f('wait', { secs: input('DURATION') });
            case 'control_wait_until':
                return f('waitUntil', { condition: input('CONDITION') });
            case 'procedures_call':
                return procedureText(blocks, block, 'argumentids');
            // アーテックロボ（Studuino）のブロックは、教科書の図のように「LED をつける」と書く（#2170）
            case 'smalrubotS1_turnLedOn':
                return f('studuino.ledOn', { port: STUDUINO_LED_PORTS[fieldValue(block, 'POSITION')] || '?' });
            case 'smalrubotS1_turnLedOff':
                return f('studuino.ledOff', { port: STUDUINO_LED_PORTS[fieldValue(block, 'POSITION')] || '?' });
            case 'smalrubotS1_controlMotor':
                return f('studuino.motor', {
                    motor: fieldValue(block, 'MOTOR'),
                    direction: studuinoName('direction', fieldValue(block, 'DIRECTION')),
                });
            case 'smalrubotS1_controlMotorAndStopAfter':
                return f('studuino.motorSecs', {
                    secs: input('SECS'),
                    motor: fieldValue(block, 'MOTOR'),
                    direction: studuinoName('direction', fieldValue(block, 'DIRECTION')),
                });
            case 'smalrubotS1_setMotorSpeed':
                return f('studuino.motorSpeed', {
                    motor: STUDUINO_MOTOR_PORTS[fieldValue(block, 'POSITION')] || '?',
                    speed: input('SPEED'),
                });
            case 'smalrubotS1_bendArm':
                return f('studuino.arm', { secs: input('SECS'), degree: input('DEGREE') });
            case 'smalrubotS1_action':
                return f('studuino.action', { action: studuinoName('action', fieldValue(block, 'ACTION')) });
            case 'smalrubotS1_actionAndStopAfter':
                return f('studuino.actionSecs', {
                    secs: input('SECS'),
                    action: studuinoName('action', fieldValue(block, 'ACTION')),
                });
            // AkaDako（g2s）のカラー LED（#3771）
            case 'g2s_neoPixelFillColor':
                return f('g2s.ledFill', { color: g2sColor(blocks, block) });
            case 'g2s_neoPixelSetColor':
                return f('g2s.ledSetColor', { position: input('POSITION'), color: g2sColor(blocks, block) });
            case 'g2s_neoPixelShow':
                return f('g2s.ledShow');
            case 'g2s_neoPixelClear':
                return f('g2s.ledClear');
            default:
                if (isMethodBlock(block)) return workspaceText(blocks, block) || methodText(blocks, block);
                return generic(blocks, block);
        }
    };

    // 分岐・くり返しの条件の文
    const condition = (blocks, id) => inputValue(blocks, blocks[id], 'CONDITION');

    const isFolded = (blocks, id) => callsOf(blocks).folded.has(id);

    return { hat, statement, value, condition, isFolded, format: f };
};
