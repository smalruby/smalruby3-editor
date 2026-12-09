// Studuino モードの Ruby → ブロック（#2218・S3・#3155）。形の正は docs/studuino-mode/README.md の「Ruby」。
//
// - `studuino do ... end`（ステージの先頭に 1 つだけ）を読んで、ポートの設定と補正値を作る。
//   ブロックには出さず、ブロックを書きこむとき（applyTargetBlocks）に設定を置きかえ、
//   Studuino モードにする。
// - `studuino.<部品>` / `studuino.<部品>(:<ポート>)` の呼び出しを部品のブロックにする。ポートを書かないのは、
//   その部品が 1 つだけのとき。宣言していないポートの部品はエラー。宣言の無いコード（スプライト・通常モード）は、
//   いまの設定（通常モードは決まったポート）を宣言とみなす。
// - Studuino モードのコードでは、通常モードの呼び出し（`studuino.action(...)` など）はエラー。
import {
    MODE_STUDUINO,
    PORT_NAMES,
    getActiveStuduinoSettings,
    getStuduinoSettings,
    setStuduinoSettings,
} from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import { STUDUINO_IR_ERRORS, buildStuduinoIr } from '../studuino-ir/build-studuino-ir';
import { partMessages } from '../studuino-ruby/studuino-part-messages';
import {
    MENU_FORM,
    PART_CALIBRATIONS,
    PART_CALLS,
    PART_KINDS,
    MOVE_RESERVED_SERVO_MOTORS_METHOD,
    STUDUINO_DECLARATION_METHOD,
    STUDUINO_OPCODES,
    STUDUINO_RECEIVER,
    isPartAllowedAtPort,
    portsOfPart,
} from '../studuino-ruby/studuino-ruby';
import { messages } from './converter-errors';
import { RubyToBlocksConverterError } from './errors';
import { nodeTypeName } from './node-walk';

const unescapedOf = (unescaped) =>
    typeof unescaped === 'object' && unescaped !== null ? unescaped.value : unescaped;

/**
 * Whether a node is `studuino do ... end` (the port settings of Studuino mode).
 * @param {object} node - A prism node.
 * @returns {boolean} true for the declaration.
 */
const isStuduinoDeclarationNode = (node) =>
    nodeTypeName(node) === 'CallNode' &&
    !node.receiver &&
    String(node.name) === STUDUINO_DECLARATION_METHOD &&
    !node.arguments_ &&
    !!node.block &&
    nodeTypeName(node.block) === 'BlockNode';

/**
 * The value of an integer literal (`90`, `-5`), or null.
 * @param {object} node - A prism node.
 * @returns {?number} The integer.
 */
const integerOf = (node) => {
    const type = nodeTypeName(node);
    if (type === 'IntegerNode') return Number(node.value);
    if (type === 'CallNode' && String(node.name) === '-@' && node.receiver && !node.arguments_) {
        const inner = integerOf(node.receiver);
        return inner === null ? null : -inner;
    }
    return null;
};

/**
 * The methods mixed into RubyToBlocksConverter.prototype (stages.js).
 * @type {object}
 */
const StuduinoMode = {
    _studuinoError(node, message, values) {
        return new RubyToBlocksConverterError(node, this._translator(messages[message], values));
    },

    /**
     * The name of a part on the screen (「LED」「ブザー」), for the words of the messages (#3174). The
     * examples of Ruby in the messages keep the Ruby name (`led :A3`).
     * @param {string} kind - The part (its Ruby name).
     * @returns {string} The name in the language of the editor.
     */
    _studuinoPartName(kind) {
        return partMessages[kind] ? this._translator(partMessages[kind]) : kind;
    },

    /**
     * Read `studuino do ... end` of the code before converting, so that a call of a part anywhere in
     * the code knows the declarations. Without it, the declarations are the ports of the project that
     * the blocks use (the port settings in Studuino mode, the fixed ports in normal mode).
     * @param {object} root - The ProgramNode.
     */
    _analyzeStuduino(root) {
        const runtime = this.vm && this.vm.runtime;
        const current = getActiveStuduinoSettings(runtime);
        const statements = root && root.statements && Array.isArray(root.statements.body) ? root.statements.body : [];
        const declarationNodes = statements.filter(isStuduinoDeclarationNode);
        const studuino = {
            declared: false,
            declarationNode: null,
            mode: current.mode,
            ports: current.ports,
            calibration: current.calibration,
        };
        this._context.studuino = studuino;
        if (declarationNodes.length === 0) return;

        const target = this._context.target;
        if (!target || !target.isStage) {
            throw this._studuinoError(declarationNodes[0], 'studuinoDeclarationOnlyInStage');
        }
        if (declarationNodes.length > 1) {
            throw this._studuinoError(declarationNodes[1], 'studuinoDeclarationDuplicated');
        }
        const parsed = this._parseStuduinoDeclaration(declarationNodes[0]);
        Object.assign(studuino, parsed, {
            declared: true,
            declarationNode: declarationNodes[0],
            mode: MODE_STUDUINO,
        });
    },

    /**
     * The port settings that `studuino do ... end` declares.
     * @param {object} node - The CallNode of the declaration.
     * @returns {{ports: object, calibration: object}} The ports and the calibration.
     */
    _parseStuduinoDeclaration(node) {
        if (node.block.parameters) {
            throw this._studuinoError(node, 'studuinoWrongDeclaration', {
                SOURCE: this._firstLineSource(node),
            });
        }
        const body = node.block.body;
        if (body && nodeTypeName(body) !== 'StatementsNode') {
            throw this._studuinoError(node, 'studuinoWrongDeclaration', { SOURCE: this._firstLineSource(node) });
        }
        const ports = {};
        const calibration = { dcMotor: {}, servoMotor: {} };
        (body ? body.body : []).forEach((stmt) => {
            const source = this._truncateSource(this._getSource(stmt));
            const args = stmt.arguments_ ? stmt.arguments_.arguments_ : [];
            if (nodeTypeName(stmt) !== 'CallNode' || stmt.receiver || stmt.block || args.length === 0) {
                throw this._studuinoError(stmt, 'studuinoWrongDeclaration', { SOURCE: source });
            }
            const kind = String(stmt.name);
            if (!PART_KINDS.includes(kind)) {
                throw this._studuinoError(stmt, 'studuinoUnknownPart', {
                    SOURCE: source,
                    PARTS: PART_KINDS.join(', '),
                });
            }
            const [portNode, ...rest] = args;
            if (nodeTypeName(portNode) !== 'SymbolNode') {
                throw this._studuinoError(stmt, 'studuinoWrongDeclaration', { SOURCE: source });
            }
            const port = String(unescapedOf(portNode.unescaped));
            if (!PORT_NAMES.includes(port)) {
                throw this._studuinoError(stmt, 'studuinoUnknownPort', { PORT: port });
            }
            if (!isPartAllowedAtPort(kind, port)) {
                throw this._studuinoError(stmt, 'studuinoPartNotForPort', {
                    PART: this._studuinoPartName(kind),
                    PORT: port,
                });
            }
            if (ports[port]) {
                throw this._studuinoError(stmt, 'studuinoPortDuplicated', { PORT: port });
            }
            ports[port] = kind;

            if (rest.length === 0) return;
            const options = rest[0];
            const elements = nodeTypeName(options) === 'KeywordHashNode' ? options.elements : null;
            const cal = PART_CALIBRATIONS[kind];
            if (rest.length > 1 || !elements) {
                throw this._studuinoError(stmt, 'studuinoWrongDeclaration', { SOURCE: source });
            }
            elements.forEach((element) => {
                const keyOk =
                    nodeTypeName(element) === 'AssocNode' &&
                    nodeTypeName(element.key) === 'SymbolNode' &&
                    unescapedOf(element.key.unescaped) === 'calibration';
                if (!keyOk) {
                    throw this._studuinoError(stmt, 'studuinoWrongDeclaration', { SOURCE: source });
                }
                const value = integerOf(element.value);
                if (!cal) {
                    throw this._studuinoError(stmt, 'studuinoNoCalibration', { PART: this._studuinoPartName(kind) });
                }
                if (value === null || value < cal.range.min || value > cal.range.max) {
                    throw this._studuinoError(stmt, 'studuinoBadCalibration', {
                        PART: this._studuinoPartName(kind),
                        MIN: cal.range.min,
                        MAX: cal.range.max,
                    });
                }
                if (value !== cal.range.default) calibration[cal.key][port] = value;
            });
        });
        return { ports, calibration };
    },

    /**
     * `studuino do ... end` makes no blocks: it was read by `_analyzeStuduino`. A declaration that
     * it did not read (inside a class, a method or a block) is an error.
     * @param {object} node - The CallNode.
     * @returns {?Array} An empty list for the declaration that was read, or null for another call.
     */
    _visitStuduinoDeclaration(node) {
        if (!isStuduinoDeclarationNode(node)) return null;
        const studuino = this._context.studuino;
        if (!studuino || studuino.declarationNode !== node) {
            throw this._studuinoError(node, 'studuinoDeclarationNotAtTop');
        }
        return [];
    },

    /**
     * Whether the code is a program of Studuino mode: it has `studuino do ... end`, or the project is
     * in Studuino mode.
     * @returns {boolean} true in Studuino mode.
     */
    _isStuduinoModeCode() {
        const studuino = this._context.studuino;
        return !!studuino && studuino.mode === MODE_STUDUINO;
    },

    /**
     * The calls of block definitions that cannot be written into the board are errors of the conversion
     * (#3162): a recursive call, and a string to an argument. They are decided as the blocks decide them
     * (`buildStuduinoIr`), so only the definitions called from the flag are checked, and a string of a
     * number (`"2"`) is a number. The other blocks that cannot be used stay marks on the blocks, as before.
     * Only in the code of Studuino mode (the finish stage, after the top-level blocks are marked).
     */
    _rejectStuduinoProcedureCalls() {
        if (!this._isStuduinoModeCode()) return;
        const callNodes = this._context.procedureCallNodes;
        if (Object.keys(callNodes).length === 0) return;
        const studuino = this._context.studuino;
        const target = this._context.target;
        const { errors } = buildStuduinoIr({
            targets: [
                {
                    id: target && target.id ? target.id : 'target',
                    isStage: !!(target && target.isStage),
                    blocks: this._context.blocks,
                    variables: {},
                },
            ],
            settings: { mode: MODE_STUDUINO, ports: studuino.ports, calibration: studuino.calibration },
        });
        const error = (errors || []).find(
            (e) =>
                e.blockId &&
                callNodes[e.blockId] &&
                (e.reason === STUDUINO_IR_ERRORS.RECURSIVE_CALL || e.reason === STUDUINO_IR_ERRORS.STRING_VALUE),
        );
        if (!error) return;
        const node = callNodes[error.blockId];
        const values = {
            SOURCE: this._truncateSource(this._getSource(node)),
            NAME: String(node.name),
        };
        throw this._studuinoError(
            node,
            error.reason === STUDUINO_IR_ERRORS.RECURSIVE_CALL ? 'studuinoRecursiveCall' : 'studuinoStringArgument',
            values,
        );
    },

    /**
     * Write the port settings that `studuino do ... end` declared into the project (from
     * applyTargetBlocks). Without the declaration, the settings are left as they are.
     */
    _applyStuduinoSettings() {
        const studuino = this._context.studuino;
        const runtime = this.vm && this.vm.runtime;
        if (!studuino || !studuino.declared || !runtime) return;
        const current = getStuduinoSettings(runtime);
        setStuduinoSettings(runtime, {
            ...current,
            mode: MODE_STUDUINO,
            ports: { ...studuino.ports },
            calibration: {
                dcMotor: { ...studuino.calibration.dcMotor },
                servoMotor: { ...studuino.calibration.servoMotor },
            },
        });
    },
};

/**
 * Put the value of a menu argument on a block, in the form of `MENU_FORM` (a field now; a menu
 * block when #2216 makes the menus shadows).
 * @param {object} converter - The converter.
 * @param {object} block - The block.
 * @param {string} name - The name of the argument.
 * @param {string} value - The value.
 */
const putMenu = (converter, block, name, value) => {
    const opcode = MENU_FORM.opcodes[name];
    if (MENU_FORM.form === 'shadow' && opcode) {
        converter.addFieldInput(block, name, opcode, name, value, value);
    } else {
        converter.addField(block, name, value);
    }
};

/**
 * The Ruby of a call of a part (`studuino.led(:A0)`), for the messages.
 * @param {string} kind - The part.
 * @param {string} port - The port.
 * @returns {string} The Ruby.
 */
const callSource = (kind, port) => `${STUDUINO_RECEIVER}.${kind}(:${port})`;

/**
 * The error of a part that is not on the fixed ports of normal mode (#3160). The port settings are not
 * used in normal mode, so the message shows the fixed ports, or says that the part needs Studuino mode,
 * instead of asking for studuino do ... end or the port settings.
 * @param {object} converter - The converter.
 * @param {object} node - The node of the call.
 * @param {string} kind - The part.
 * @param {object} ports - The fixed ports of normal mode.
 * @returns {Error} The error of the conversion.
 */
const normalModePartError = (converter, node, kind, ports) => {
    const source = converter._truncateSource(converter._getSource(node));
    const connected = portsOfPart(ports, kind);
    if (connected.length === 0) {
        return converter._studuinoError(node, 'studuinoNormalPartUnavailable', {
            SOURCE: source,
            PART: converter._studuinoPartName(kind),
        });
    }
    return converter._studuinoError(node, 'studuinoNormalPartPorts', {
        SOURCE: source,
        PART: converter._studuinoPartName(kind),
        PORTS: connected.join(', '),
        EXAMPLE: callSource(kind, connected[0]),
    });
};

/**
 * Check that a part is declared at a port, or throw the error of the conversion.
 * @param {object} converter - The converter.
 * @param {object} node - The node of the call.
 * @param {string} kind - The part.
 * @param {string} port - The port.
 */
const checkDeclared = (converter, node, kind, port) => {
    if (!PORT_NAMES.includes(port)) {
        throw converter._studuinoError(node, 'studuinoUnknownPort', { PORT: port });
    }
    if (!isPartAllowedAtPort(kind, port)) {
        throw converter._studuinoError(node, 'studuinoPartNotForPort', {
            PART: converter._studuinoPartName(kind),
            PORT: port,
        });
    }
    const studuino = converter._context.studuino;
    const ports = (studuino && studuino.ports) || {};
    if (ports[port] !== kind) {
        if (!converter._isStuduinoModeCode()) throw normalModePartError(converter, node, kind, ports);
        throw converter._studuinoError(node, 'studuinoPartNotDeclared', {
            SOURCE: converter._truncateSource(converter._getSource(node)),
            PART: converter._studuinoPartName(kind),
            PORT: port,
            DECLARATION: `${kind} :${port}`,
        });
    }
};

/**
 * The port of a call of a part: the symbol argument (`studuino.led(:A0)`), or the only port of the part
 * (`studuino.light_sensor`). Throws the error of the conversion when the port is not clear.
 * @param {object} converter - The converter.
 * @param {object} node - The node of the call.
 * @param {string} kind - The part.
 * @param {Array} args - The arguments of the call (none or one).
 * @returns {string} The port.
 */
const portOfCall = (converter, node, kind, args) => {
    const studuino = converter._context.studuino;
    const ports = (studuino && studuino.ports) || {};
    const connected = portsOfPart(ports, kind);
    if (args.length === 1) {
        if (!converter._isSymbol(args[0])) {
            throw converter._studuinoError(node, 'studuinoPortNotSymbol', {
                SOURCE: converter._truncateSource(converter._getSource(node)),
                EXAMPLE: callSource(kind, connected[0] || 'A0'),
            });
        }
        const port = String(args[0].value);
        checkDeclared(converter, node, kind, port);
        return port;
    }
    if (connected.length === 1) return connected[0];
    if (connected.length === 0) {
        if (!converter._isStuduinoModeCode()) throw normalModePartError(converter, node, kind, ports);
        throw converter._studuinoError(node, 'studuinoPartNotConnected', {
            SOURCE: converter._truncateSource(converter._getSource(node)),
            PART: converter._studuinoPartName(kind),
            RUBY_PART: kind,
        });
    }
    throw converter._studuinoError(node, 'studuinoPortNeeded', {
        SOURCE: converter._truncateSource(converter._getSource(node)),
        PART: converter._studuinoPartName(kind),
        PORTS: connected.join(', '),
        EXAMPLE: callSource(kind, connected[0]),
    });
};

/**
 * Change the text of the Ruby expression block of the receiver (`studuino` → `studuino.led(:A0)`),
 * so that the method after it (`.on`) finds the part by the receiver name.
 * @param {object} converter - The converter.
 * @param {object} receiver - The Ruby expression block of `studuino`.
 * @param {string} text - The new text.
 * @returns {object} The block.
 */
const renameExpression = (converter, receiver, text) => {
    const textBlock = converter._context.blocks[receiver.inputs.EXPRESSION.block];
    textBlock.fields.TEXT.value = text;
    return receiver;
};

/**
 * Register the calls of the parts on `studuino`.
 * @param {object} converter - The converter.
 */
const registerStuduinoParts = (converter) => {
    const valueCalls = new Map(PART_CALLS.filter((c) => !c.method).map((c) => [c.kind, c]));

    // `studuino.<part>` / `studuino.<part>(:<port>)`: a sensor is a value block; another part is the
    // receiver of a method, named with its port (`studuino.led(:A0)`) whether the port was written or not
    PART_KINDS.forEach((kind) => {
        [0, 1].forEach((numArgs) => {
            converter.registerOnSend(STUDUINO_RECEIVER, kind, numArgs, (params) => {
                const { receiver, node, args } = params;
                const port = portOfCall(converter, node, kind, args);
                const valueCall = valueCalls.get(kind);
                if (valueCall) {
                    const block = converter.changeRubyExpressionBlock(receiver, valueCall.opcode, valueCall.type);
                    putMenu(converter, block, 'PORT', port);
                    return block;
                }
                return renameExpression(converter, receiver, callSource(kind, port));
            });
        });
    });

    // `studuino.<part>(:<port>).<method>`
    PART_CALLS.filter((c) => c.method).forEach((call) => {
        PORT_NAMES.filter((port) => isPartAllowedAtPort(call.kind, port)).forEach((port) => {
            converter.registerOnSend(callSource(call.kind, port), call.method, call.arg ? 1 : 0, (params) => {
                const { receiver, args } = params;
                if (call.arg && !converter.isNumberOrBlock(args[0])) return null;
                const block = converter.changeRubyExpressionBlock(receiver, call.opcode, call.type || 'statement');
                putMenu(converter, block, 'PORT', port);
                if (call.fields) {
                    Object.entries(call.fields).forEach(([field, value]) => putMenu(converter, block, field, value));
                }
                if (call.arg) {
                    converter.addNumberInput(block, call.arg.name, 'math_number', args[0], call.arg.default);
                }
                return block;
            });
        });
    });

    // `studuino.move_reserved_servo_motors` / `studuino.move_reserved_servo_motors(1)`: move the
    // reserved servo motors together, at once or in some seconds (#2352). No port, so nothing to declare
    converter.registerOnSend(STUDUINO_RECEIVER, MOVE_RESERVED_SERVO_MOTORS_METHOD, 0, (params) =>
        converter.changeRubyExpressionBlock(params.receiver, STUDUINO_OPCODES.servoMoveReserved, 'statement'),
    );
    converter.registerOnSend(STUDUINO_RECEIVER, MOVE_RESERVED_SERVO_MOTORS_METHOD, 1, (params) => {
        const { receiver, args } = params;
        if (!converter.isNumberOrBlock(args[0])) return null;
        const block = converter.changeRubyExpressionBlock(
            receiver,
            STUDUINO_OPCODES.servoMoveReservedIn,
            'statement',
        );
        converter.addNumberInput(block, 'SECS', 'math_number', args[0], 1);
        return block;
    });
};

export { StuduinoMode as default, registerStuduinoParts, isStuduinoDeclarationNode };
