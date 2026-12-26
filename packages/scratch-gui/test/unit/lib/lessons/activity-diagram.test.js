/**
 * 答えのプログラムから描くアクティビティ図（docs/lessons/design.md の「アクティビティ図」）の
 * 純粋関数を守る: ブロック → 図のモデル（`buildActivityModel`）と、モデル → 置き方（`layoutActivityDiagram`）。
 * ブロックは本物の Ruby → ブロック変換で作る（チャレンジの答えと同じ入り方）。
 */
import connectBlocks from '../../../../src/lib/blocks';
import { en, ja, jaHira } from '../../../../src/lib/lessons/activity-diagram/activity-diagram.locale';
import {
    activityDiagramLanes,
    challengeActivityDiagram,
    showsActivityDiagram,
} from '../../../../src/lib/lessons/activity-diagram/challenge-diagram';
import { createBlockLabeler, formatFromTable } from '../../../../src/lib/lessons/activity-diagram/labels';
import {
    DIAGRAM_SHAPES,
    diagramScaleFor,
    FONT_SIZE,
    layoutActivityDiagram,
    MIN_DIAGRAM_SCALE,
    RECEIVE_NOTCH,
    SMALL_FONT_SIZE,
    wrapText,
} from '../../../../src/lib/lessons/activity-diagram/layout';
import {
    buildActivityModel,
    describeActivityModel,
    NODE_KINDS,
    partnerLane,
} from '../../../../src/lib/lessons/activity-diagram/model';
import { defineChallenge, findChallenge, findCourse } from '../../../../src/lib/lessons/courses';
import { ROLES, challengeForRole } from '../../../../src/lib/lessons/role-swap';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';

const formatJa = formatFromTable(ja);
const formatEn = formatFromTable(en);

const toBlocks = async (code) => {
    const converter = new RubyToBlocksConverter(null, { version: '2' });
    const ok = await converter.targetCodeToBlocks(null, code);
    expect({ ok, errors: converter.errors }).toEqual({ ok: true, errors: [] });
    return converter.blocks;
};

const modelOf = async (code, { format = formatJa, blockName } = {}) =>
    buildActivityModel(
        { lanes: [{ id: 'own', label: null, targets: [{ name: null, blocks: await toBlocks(code) }] }] },
        {
            format,
            blockName,
        },
    );

const onlyScript = (model) => {
    expect(model.lanes).toHaveLength(1);
    expect(model.lanes[0].targets).toHaveLength(1);
    expect(model.lanes[0].targets[0].scripts).toHaveLength(1);
    return model.lanes[0].targets[0].scripts[0];
};

describe('buildActivityModel', () => {
    describe('Ruby method blocks and their return value (#4726)', () => {
        const bodyOf = async (code) => onlyScript(await modelOf(`when_flag_clicked do\n${code}\nend\n`)).body;

        test('a method block goes into the block that reads its return value', async () => {
            expect((await bodyOf('say("a:b".split(":")[1])')).map((node) => node.label)).toEqual([
                '「a:b」を「:」で分けた1番目と言う',
            ]);
            expect((await bodyOf('say("cd".reverse.upcase)')).map((node) => node.label)).toEqual([
                '「cd」.reverse.upcaseと言う',
            ]);
            expect((await bodyOf('say("cd".gsub("c", "d"))')).map((node) => node.label)).toEqual([
                '「cd」.gsub(「c」, 「d」)と言う',
            ]);
        });

        test('it goes into the condition of an if, too', async () => {
            const body = await bodyOf('if "3:4".split(":")[0].to_i == 3\n  move(10)\nend');
            expect(body).toHaveLength(1);
            expect(body[0].yesGuard).toBe('[「3:4」を「:」で分けた0番目を数にした値 = 3]');
        });

        test('to_i of any item of split is written as a number, not as the floor', async () => {
            expect((await bodyOf('say("3:4".split(":").first.to_i)')).map((node) => node.label)).toEqual([
                '「3:4」を「:」で分けたもの.firstを数にした値と言う',
            ]);
        });

        test('a method whose value is read again by a later block keeps its block', async () => {
            // パレットのブロックで組むと、1 つの「戻り値」をいくつものブロックが読める
            const blocks = await toBlocks('when_flag_clicked do\n  say("ab".reverse)\n  say("cd")\nend\n');
            const [first, second] = Object.values(blocks).filter((block) => block.opcode === 'looks_say');
            const reader = first.next === second.id ? first : second;
            const later = reader === first ? second : first;
            blocks.again = { ...blocks[reader.inputs.MESSAGE.block], id: 'again', parent: later.id };
            later.inputs.MESSAGE = { ...later.inputs.MESSAGE, block: 'again' };
            const model = buildActivityModel(
                { lanes: [{ id: 'own', label: null, targets: [{ name: null, blocks }] }] },
                { format: formatJa },
            );
            expect(model.lanes[0].targets[0].scripts[0].body.map((node) => node.label)).toEqual([
                '「ab」.reverse',
                '戻り値と言う',
                '戻り値と言う',
            ]);
        });

        test('the floor of a number is still written as the floor', async () => {
            expect((await bodyOf('say(3.7.floor)')).map((node) => node.label)).toEqual(['3.7の切り下げと言う']);
        });

        test('a loop whose body does not call the method again keeps the method block', async () => {
            const blocks = await toBlocks(
                'when_flag_clicked do\n  until "ab".reverse == "x"\n    move(10)\n  end\nend\n',
            );
            const loop = Object.values(blocks).find((block) => block.opcode === 'control_repeat_until');
            const first = blocks[loop.inputs.SUBSTACK.block];
            // 本体の終わりの、もう一度の呼び出しを外す
            expect(blocks[first.next].opcode).toBe('smalrubyRuby_stringMethod');
            first.next = null;
            const model = buildActivityModel(
                { lanes: [{ id: 'own', label: null, targets: [{ name: null, blocks }] }] },
                { format: formatJa },
            );
            // 外したブロックは親だけが残るので、帽子のスクリプトだけを見る
            const { body } = model.lanes[0].targets[0].scripts[0];
            expect(body[0].label).toBe('「ab」.reverse');
            expect(body[1].exitGuard).toBe('[戻り値 = 「x」]');
        });
    });

    test('the ArtecRobo blocks read like the textbook diagram (LED をつける, the sensor name) (#2170)', async () => {
        const code =
            'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:light) < 500\n' +
            '      studuino.turn_led_on(:left)\n    else\n      studuino.turn_led_off(:right)\n    end\n' +
            '    studuino.control_motor(:M1, :normal, 0.5)\n    studuino.bend_arm(90, 1)\n    studuino.action(:stop)\n' +
            '  end\nend\n';
        const labels = (model) => JSON.stringify(onlyScript(model).body);
        const ja = labels(await modelOf(code));
        [
            '光センサーの値 < 500',
            'LED (A0) をつける',
            'LED (A1) を消す',
            '0.5秒 DC モーター (M1) を正転させる',
            '1秒でアームを90度にする',
            '車を止める',
        ].forEach((text) => expect(ja).toContain(text));
        expect(ja).not.toContain('smalrubotS1_');
        const enText = labels(await modelOf(code, { format: formatEn }));
        [
            'light sensor value < 500',
            'turn LED (A0) on',
            'DC motor (M1) forward for 0.5 seconds',
            'stop the car',
        ].forEach((text) => expect(enText).toContain(text));
    });

    test('the AkaDako blocks read in words, not opcodes (#3771)', async () => {
        const code =
            'when_flag_clicked do\n  loop do\n    if akadako.motion_sensor_value == 1\n' +
            '      akadako.neopixel_fill_color("7", "0xff, 0, 0", 50)\n      akadako.neopixel_show\n' +
            '    else\n      akadako.neopixel_clear("7")\n    end\n' +
            '    if akadako.digital_high?("A")\n      akadako.neopixel_set_color("7", 2, "0, 0, 0xff", 50)\n    end\n' +
            '    if akadako.analog_brightness < 30\n      say(akadako.analog_level_b2)\n    end\n' +
            '  end\nend\n';
        const labels = (model) => JSON.stringify(onlyScript(model).body);
        const jaText = labels(await modelOf(code));
        [
            '人感センサーの値 = 1',
            'カラーLEDを赤にする',
            'カラーLEDを光らせる',
            'カラーLEDを消す',
            'Aボタンが1',
            'カラーLEDの2番を青にする',
            '明るさ < 30',
            'B2の値',
        ].forEach((text) => expect(jaText).toContain(text));
        expect(jaText).not.toContain('g2s_');
        const hiraText = labels(await modelOf(code, { format: formatFromTable(jaHira) }));
        ['じんかんセンサーの あたい = 1', 'カラーLEDを あかに する', 'カラーLEDを ひからせる'].forEach((text) =>
            expect(hiraText).toContain(text),
        );
        expect(hiraText).not.toContain('g2s_');
        const enText = labels(await modelOf(code, { format: formatEn }));
        [
            'motion sensor value = 1',
            'set the color LED to red',
            'light the color LED',
            'turn the color LED off',
            'button A is 1',
            'brightness < 30',
        ].forEach((text) => expect(enText).toContain(text));
        expect(enText).not.toContain('g2s_');
    });

    test('a hat becomes the start label and the stack becomes actions in order', async () => {
        const script = onlyScript(await modelOf('when_flag_clicked do\n  say("こんにちは！", 2)\n  sleep(1)\nend\n'));
        expect(script.start).toBe('旗が押されたとき');
        expect(script.receive).toBeNull();
        expect(script.body).toEqual([
            { kind: NODE_KINDS.ACTION, label: '「こんにちは！」と2秒言う' },
            { kind: NODE_KINDS.ACTION, label: '1秒待つ' },
        ]);
    });

    test('ask and if / else become an action and a decision with guards on the branches', async () => {
        const { challenge } = findChallenge('blocks-l1-quiz');
        const script = onlyScript(await modelOf(challenge.code.ja));
        expect(script.start).toBe('このスプライトが押されたとき');
        expect(script.body).toEqual([
            { kind: NODE_KINDS.ACTION, label: '「4+3=?」と聞いて待つ' },
            {
                kind: NODE_KINDS.DECISION,
                label: '答え = 7？',
                // 教科書と同じく、条件は枝に「[条件]」と書く
                yesGuard: '[答え = 7]',
                noGuard: '[それ以外]',
                yes: [{ kind: NODE_KINDS.ACTION, label: '「正解です」と2秒言う' }],
                no: [{ kind: NODE_KINDS.ACTION, label: '「ちがいます」と2秒言う' }],
            },
        ]);
    });

    test('forever and repeat become loops; if without else has an empty no branch', async () => {
        const script = onlyScript(
            await modelOf(
                'when_flag_clicked do\n  loop do\n    3.times do\n      if touching?("_mouse_")\n' +
                    '        say("くすぐったい！")\n      end\n    end\n  end\nend\n',
            ),
        );
        expect(script.body).toEqual([
            {
                kind: NODE_KINDS.LOOP,
                label: 'ずっとくり返す',
                forever: true,
                // ずっとは出口が無いので、ガードも無い
                continueGuard: null,
                exitGuard: null,
                body: [
                    {
                        kind: NODE_KINDS.LOOP,
                        label: '3回くり返す',
                        forever: false,
                        continueGuard: '[それ以外]',
                        exitGuard: '[3回くり返した]',
                        body: [
                            {
                                kind: NODE_KINDS.DECISION,
                                label: 'マウスのポインターに触れた？',
                                yesGuard: '[マウスのポインターに触れた]',
                                noGuard: '[それ以外]',
                                yes: [{ kind: NODE_KINDS.ACTION, label: '「くすぐったい！」と言う' }],
                                no: [],
                            },
                        ],
                    },
                ],
            },
        ]);
    });

    test('variables, messages and the mesh sensor value', async () => {
        const model = await modelOf(
            'when_flag_clicked do\n  $回数 = 0\n  $回数 += 1\n  broadcast("あいさつ")\n' +
                '  say(mesh.sensor_value("回数"))\nend\n\nwhen_receive("あいさつ") do\n  say("やあ！" + answer)\nend\n',
        );
        const [first, second] = model.lanes[0].targets[0].scripts;
        expect(first.body.map((n) => n.label)).toEqual([
            '回数を0にする',
            '回数を1ずつ変える',
            '「あいさつ」を送る',
            '「回数」のセンサー値と言う',
        ]);
        expect(second.start).toBe('「あいさつ」を受け取ったとき');
        expect(second.body.map((n) => n.label)).toEqual(['「やあ！」と答えと言う']);
        // 送る・受け取るは、教科書の送信・受信の記号で描くので、合図の名前を持つ
        expect(first.body[2]).toEqual({ kind: NODE_KINDS.SEND, label: '「あいさつ」を送る', message: 'あいさつ' });
        expect(first.receive).toBeNull();
        expect(second.receive).toBe('あいさつ');
    });

    test('broadcast and wait is a send too', async () => {
        const script = onlyScript(await modelOf('when_flag_clicked do\n  broadcast_and_wait("おくる")\nend\n'));
        expect(script.body).toEqual([{ kind: NODE_KINDS.SEND, label: '「おくる」を送って待つ', message: 'おくる' }]);
    });

    test('an unsupported block becomes an action with the block name', async () => {
        const script = onlyScript(
            await modelOf('when_flag_clicked do\n  move(10)\nend\n', {
                blockName: (opcode) => (opcode === 'motion_movesteps' ? '%1 歩動かす' : null),
            }),
        );
        expect(script.body).toEqual([{ kind: NODE_KINDS.ACTION, label: '10 歩動かす' }]);
        // 名前の引き方が無いときは opcode を書く（図が描けないよりよい）
        const plain = onlyScript(await modelOf('when_flag_clicked do\n  move(10)\nend\n'));
        expect(plain.body).toEqual([{ kind: NODE_KINDS.ACTION, label: 'motion_movesteps' }]);
    });

    test('usual blocks whose Msg name differs from the opcode read like the palette, too (#3620)', async () => {
        // eslint-disable-next-line global-require
        const ScratchBlocks = require('scratch-blocks');
        ScratchBlocks.ScratchMsgs.setLocale('ja');
        const msg = ScratchBlocks.Msg;
        try {
            const script = onlyScript(
                await modelOf(
                    'when_flag_clicked do\n  say("abc".length)\n  say(3.5.round)\n  say("abc".include?("b"))\n' +
                        '  delete_this_clone\nend\n',
                    { blockName: (opcode) => msg[opcode.toUpperCase()] || null },
                ),
            );
            expect(script.body.map((n) => n.label)).toEqual([
                '「abc」 の長さと言う',
                '3.5 を四捨五入と言う',
                '「abc」 に 「b」 が含まれると言う',
                'このクローンを削除する',
            ]);
        } finally {
            ScratchBlocks.ScratchMsgs.setLocale('en');
        }
    });

    test('making a clone and setting an effect read like the palette, not the opcode (#3629)', async () => {
        // eslint-disable-next-line global-require
        const ScratchBlocks = require('scratch-blocks');
        const code =
            'when_flag_clicked do\n  clone\n  create_clone("ネコ")\n  set_sound_effect("pitch", 50)\n' +
            '  change_sound_effect_by("pan", 10)\n  set_effect("ghost", 50)\n  change_effect_by("color", 25)\nend\n';
        const labelsIn = async (locale, format) => {
            ScratchBlocks.ScratchMsgs.setLocale(locale);
            const msg = ScratchBlocks.Msg;
            const script = onlyScript(
                await modelOf(code, { format, blockName: (name) => msg[name.toUpperCase()] || null }),
            );
            return script.body.map((n) => n.label);
        };
        try {
            const jaLabels = await labelsIn('ja', formatJa);
            expect(jaLabels).toEqual([
                '自分自身 のクローンを作る',
                '「ネコ」 のクローンを作る',
                'ピッチ の効果を 50 にする',
                '左右にパン の効果を 10 ずつ変える',
                '幽霊 の効果を 50 にする',
                '色 の効果を 25 ずつ変える',
            ]);
            const enLabels = await labelsIn('en', formatEn);
            expect(enLabels).toEqual([
                'create clone of myself',
                'create clone of "ネコ"',
                'set pitch effect to 50',
                'change pan left/right effect by 10',
                'set ghost effect to 50',
                'change color effect by 25',
            ]);
            for (const label of [...jaLabels, ...enLabels]) {
                expect(label).not.toMatch(/control_|sound_|looks_|_myself_|PITCH|PAN|GHOST|COLOR/);
            }
        } finally {
            ScratchBlocks.ScratchMsgs.setLocale('en');
        }
    });

    describe('blocks with a dropdown read like the palette (#3803)', () => {
        // eslint-disable-next-line global-require
        const ScratchBlocks = require('scratch-blocks');
        const blockName = (name) => ScratchBlocks.Msg[name.toUpperCase()] || null;

        // 「(…) の (…)」と ▼ のメニューの定義は scratch-gui（lib/blocks.js）が入れる。`selected` は「(…) の (…)」の相手
        let selected = '_stage_';
        beforeAll(() => {
            const block = {
                inputs: { OBJECT: { block: 'menu', shadow: 'menu' } },
                fields: {
                    OBJECT: {
                        get value() {
                            return selected;
                        },
                    },
                },
            };
            connectBlocks({
                editingTarget: { blocks: { getBlock: () => block }, isStage: false },
                runtime: {
                    flyoutBlocks: { _blocks: {} },
                    targets: [{ getCostumes: () => [{ name: '背景1' }] }],
                    getTargetForStage: () => ({ getAllVariableNamesInScopeByType: () => [] }),
                    getSpriteTargetByName: () => null,
                },
            });
        });

        afterEach(() => ScratchBlocks.ScratchMsgs.setLocale('en'));

        const code = [
            'when_flag_clicked do',
            '  go_layers(1, "forward")',
            '  go_layers(2, "backward")',
            '  go_to_layer("front")',
            '  self.rotation_style = "left-right"',
            '  self.drag_mode = "not draggable"',
            '  say(Time.now.hour)',
            '  say(costume_number)',
            '  say(backdrop_name)',
            '  say(stage.backdrop_number)',
            '  say(sprite("ネコ").x)',
            '  say(stage.variable("てんすう"))',
            '  go_to("_random_")',
            '  glide("_random_", secs: 1)',
            '  switch_backdrop("next backdrop")',
            '  next_backdrop',
            '  stop("other scripts in sprite")',
            'end',
            '',
        ].join('\n');

        const labelsIn = async (locale, format) => {
            ScratchBlocks.ScratchMsgs.setLocale(locale);
            return onlyScript(await modelOf(code, { format, blockName })).body.map((n) => n.label);
        };

        test('in Japanese', async () => {
            const labels = await labelsIn('ja', formatJa);
            expect(labels).toEqual([
                '1 層 手前に出す',
                '2 層 奥に下げる',
                '最前面 へ移動する',
                '回転方法を 左右のみ にする',
                'ドラッグ できない ようにする',
                '現在の 時と言う',
                'コスチュームの 番号と言う',
                '背景の 名前と言う',
                'ステージ の 背景 #と言う',
                '「ネコ」 の x座標と言う',
                'ステージ の てんすうと言う',
                'どこかの場所 へ行く',
                '1 秒で どこかの場所 へ行く',
                '背景を 次の背景 にする',
                '次の背景にする',
                'スプライトの他のスクリプトを止める',
            ]);
            // 英語の内部の値が残らない（x座標 の x だけが英字）
            for (const label of labels) expect(label.replace('x座標', '')).not.toMatch(/[A-Za-z_]/);
        });

        test('in English', async () => {
            const labels = await labelsIn('en', formatEn);
            expect(labels).toEqual([
                'go forward 1 layers',
                'go backward 2 layers',
                'go to front layer',
                'set rotation style left-right',
                'set drag mode not draggable',
                'say current hour',
                'say costume number',
                'say backdrop name',
                'say backdrop # of Stage',
                'say x position of "ネコ"',
                'say てんすう of Stage',
                'go to random position',
                'glide 1 secs to random position',
                'switch backdrop to next backdrop',
                'next backdrop',
                'stop other scripts in sprite',
            ]);
        });

        // ブロックの定義（穴の順と ▼ の項目）と、labels.js の表がずれていないこと
        const definitionOf = (opcode) => {
            let json = null;
            ScratchBlocks.Blocks[opcode].init.call({
                id: 'block',
                type: opcode,
                workspace: { options: { pathToMedia: '' } },
                jsonInit: (definition) => {
                    json = definition;
                },
                getField: () => ({ setValidator: () => {} }),
            });
            return json;
        };
        const optionsOf = (arg) => (typeof arg.options === 'function' ? arg.options() : arg.options);
        // 「(…) の (…)」の ▼ は、相手がステージかスプライトかで項目が変わる
        const allOptionsOf = (arg) =>
            ['_stage_', 'ネコ'].flatMap((name) => {
                selected = name;
                return optionsOf(arg);
            });
        // 向きの矢印の画像は、記号で書く
        const IMAGES = { 'rotate-right.svg': '↻', 'rotate-left.svg': '↺' };
        // 定義が JSON でないので、「止める」だけは別のテストで確かめる
        const NOT_JSON = ['control_stop'];
        // labels.js が自分の文で書くブロックと、パレットに出ない古いブロック
        const WRITTEN_BY_LABELS = [
            'data_changevariableby',
            'data_listcontents',
            'data_setvariableto',
            'data_variable',
            'event_whenbackdropswitchesto',
            'event_whenbroadcastreceived',
            'event_whenkeypressed',
            'looks_sayforsecs',
            'looks_thinkforsecs',
            'operator_mathop',
        ];
        const OBSOLETE = ['control_for_each', 'motion_align_scene'];
        const isMenu = (json) => json.message0 === '%1';
        const isDropdown = (arg) => arg.type === 'field_dropdown';
        const isField = (arg) => isDropdown(arg) || arg.type === 'field_variable';

        test.each([
            ['ja', formatJa],
            ['en', formatEn],
        ])('every such block of scratch-blocks follows its definition (%s)', (locale, format) => {
            ScratchBlocks.ScratchMsgs.setLocale(locale);
            const labeler = createBlockLabeler({ format, blockName });
            const checked = [];
            Object.keys(ScratchBlocks.Blocks)
                .filter((opcode) =>
                    /^(motion|looks|sound|event|control|sensing|data)_|^operator_(mathop|contains)$/.test(opcode),
                )
                .filter((opcode) => ![...WRITTEN_BY_LABELS, ...OBSOLETE, ...NOT_JSON].includes(opcode))
                .forEach((opcode) => {
                    const json = definitionOf(opcode);
                    if (!json.args0 || isMenu(json)) return;
                    if (json.args0.length < 2 && !json.args0.some(isField)) return;
                    const dropdown = json.args0.find(isDropdown);
                    const options = dropdown ? allOptionsOf(dropdown) : [[null, null]];
                    options.forEach(([text, raw]) => {
                        const blocks = { block: { opcode, inputs: {}, fields: {} } };
                        const { inputs, fields } = blocks.block;
                        const texts = json.args0.map((arg, i) => {
                            if (isDropdown(arg)) {
                                fields[arg.name] = { value: raw };
                                return text;
                            }
                            if (isField(arg)) {
                                fields[arg.name] = { value: 'リスト' };
                                return 'リスト';
                            }
                            return arg.type === 'field_image' ? IMAGES[arg.src] : String(i + 1);
                        });
                        // 入力の並びは、ブロックの作られ方で変わるので、わざと定義と逆にする
                        json.args0
                            .map((arg, i) => [arg, i])
                            .filter(([arg]) => arg.type === 'input_value')
                            .reverse()
                            .forEach(([arg, i]) => {
                                blocks[arg.name] = {
                                    opcode: 'math_number',
                                    shadow: true,
                                    fields: { NUM: { value: String(i + 1) } },
                                };
                                inputs[arg.name] = { block: arg.name, shadow: arg.name };
                            });
                        const expected = json.message0.replace(/%(\d+)/g, (match, n) => texts[Number(n) - 1]);
                        const label = labeler.hat(blocks, 'block') || labeler.statement(blocks, 'block');
                        expect(`${opcode}: ${label}`).toBe(`${opcode}: ${expected}`);
                    });
                    checked.push(opcode);
                });
            // 定義の形が変わって何も確かめなくなったら気づけるようにする
            expect(checked).toEqual(
                expect.arrayContaining([
                    'data_insertatlist',
                    'data_listcontainsitem',
                    'data_replaceitemoflist',
                    'event_whengreaterthan',
                    'looks_goforwardbackwardlayers',
                    'motion_glidesecstoxy',
                    'motion_turnleft',
                    'motion_turnright',
                    'sensing_current',
                    'sensing_of',
                    'sound_seteffectto',
                ]),
            );
        });

        test.each([
            ['ja', formatJa],
            ['en', formatEn],
        ])('the special items of the dropdown menus and "stop" read like the palette (%s)', (locale, format) => {
            ScratchBlocks.ScratchMsgs.setLocale(locale);
            const { statement, value } = createBlockLabeler({ format, blockName });
            const { Msg } = ScratchBlocks;
            const menus = {
                control_create_clone_of_menu: ['_myself_'],
                looks_backdrops: ['next backdrop', 'previous backdrop', 'random backdrop'],
                motion_glideto_menu: ['_random_'],
                motion_goto_menu: ['_random_'],
                sensing_of_object_menu: ['_stage_'],
            };
            for (const [opcode, raws] of Object.entries(menus)) {
                const [arg] = definitionOf(opcode).args0;
                const texts = new Map(optionsOf(arg).map(([text, raw]) => [raw, text]));
                for (const raw of raws) {
                    const blocks = { menu: { opcode, shadow: true, fields: { [arg.name]: { value: raw } } } };
                    expect(`${opcode}: ${value(blocks, 'menu')}`).toBe(`${opcode}: ${texts.get(raw)}`);
                }
            }
            for (const [raw, text] of [
                ['all', Msg.CONTROL_STOP_ALL],
                ['this script', Msg.CONTROL_STOP_THIS],
                ['other scripts in sprite', Msg.CONTROL_STOP_OTHER],
            ]) {
                const blocks = { block: { opcode: 'control_stop', fields: { STOP_OPTION: { value: raw } } } };
                expect(statement(blocks, 'block')).toBe(`${Msg.CONTROL_STOP} ${text}`.trim());
            }
        });

        test('a value that is not in the dropdown is written as it is', () => {
            const { statement } = createBlockLabeler({ format: formatEn, blockName });
            const blocks = {
                block: {
                    opcode: 'looks_gotofrontback',
                    inputs: {},
                    fields: { FRONT_BACK: { value: 'constructor' } },
                },
            };
            expect(statement(blocks, 'block')).toBe('go to constructor layer');
        });
    });

    test('an argument of a custom block is written by its name, and an empty hole is not wrapped twice (#3620)', () => {
        const { value } = createBlockLabeler({ format: formatEn });
        const blocks = {
            arg: { opcode: 'argument_reporter_string_number', fields: { VALUE: { value: 'steps' } } },
            abs: { opcode: 'operator_mathop', inputs: {}, fields: { OPERATOR: { value: 'abs' } } },
            letter: { opcode: 'operator_letter_of', inputs: { LETTER: { block: 'arg' } } },
        };
        expect(value(blocks, 'arg')).toBe('steps');
        expect(value(blocks, 'abs')).toBe('abs of ( )');
        expect(value(blocks, 'letter')).toBe('letter steps of ( )');
    });

    test('labels follow the locale', async () => {
        const script = onlyScript(
            await modelOf('when_key_pressed("space") do\n  ask("What?")\nend\n', { format: formatEn }),
        );
        expect(script.start).toBe('when space key pressed');
        expect(script.body).toEqual([{ kind: NODE_KINDS.ACTION, label: 'ask "What?" and wait' }]);
    });

    test('a stack without a hat starts without a label', async () => {
        const script = onlyScript(await modelOf('say("やあ")\n'));
        expect(script.start).toBeNull();
        expect(script.body).toHaveLength(1);
    });
});

describe('partnerLane', () => {
    test('buttons and automatic replies become scripts of the partner lane', () => {
        const lane = partnerLane(
            {
                name: 'ロボ',
                buttons: [
                    {
                        label: 'あいさつ',
                        set: { variable: 'メッセージ', value: 'こんにちは' },
                        broadcast: 'とどいた',
                    },
                    { label: '3 にする', set: { variable: '点数', value: 3 } },
                ],
                replies: [{ onBroadcast: 'こんにちは', broadcast: 'やあ' }],
            },
            { format: formatJa },
        );
        expect(lane.label).toBe('ロボ');
        const scripts = lane.targets[0].scripts;
        expect(scripts).toEqual([
            {
                // set（共有する変数を変える）→ broadcast（合図を送る）の順
                start: '「あいさつ」ボタンを押したとき',
                receive: null,
                body: [
                    { kind: NODE_KINDS.ACTION, label: 'メッセージを「こんにちは」にする' },
                    { kind: NODE_KINDS.SEND, label: '「とどいた」を送る', message: 'とどいた' },
                ],
            },
            {
                start: '「3 にする」ボタンを押したとき',
                receive: null,
                body: [{ kind: NODE_KINDS.ACTION, label: '点数を3にする' }],
            },
            {
                // 自動の返事は受信で始まる
                start: '「こんにちは」を受け取ったとき',
                receive: 'こんにちは',
                body: [{ kind: NODE_KINDS.SEND, label: '「やあ」を送る', message: 'やあ' }],
            },
        ]);
    });

    test('a reply can change a shared variable too', () => {
        const lane = partnerLane(
            { name: 'ロボ', replies: [{ onBroadcast: 'ping', set: [{ variable: 'へんじ', value: 'pong' }] }] },
            { format: formatJa },
        );
        expect(lane.targets[0].scripts).toEqual([
            {
                start: '「ping」を受け取ったとき',
                receive: 'ping',
                body: [{ kind: NODE_KINDS.ACTION, label: 'へんじを「pong」にする' }],
            },
        ]);
    });

    test('a value from a variable of the student is drawn as "(name の値)" (D4)', () => {
        const partner = {
            name: 'シマネコ',
            buttons: [
                {
                    label: 'あなたに DM',
                    set: [
                        { variable: 'あて先', value: { fromVariable: { ja: '名前', en: 'name' } } },
                        { variable: 'x', value: { fromVariable: '' } },
                    ],
                },
            ],
        };
        const ja = partnerLane(partner, { format: formatJa, locale: 'ja' });
        // 名前の無い fromVariable の行は、動かすとき（normalizePartner）と同じく描かない
        expect(ja.targets[0].scripts[0].body.map((n) => n.label)).toEqual(['あて先を(名前の値)にする']);
        const enLane = partnerLane(partner, { format: formatEn, locale: 'en' });
        expect(enLane.targets[0].scripts[0].body[0].label).toBe('set あて先 to (value of name)');
    });

    test('names, labels, variables and messages may be written per locale, read like the practice panel (Q3)', () => {
        const partner = {
            name: { ja: 'シマネコ', en: 'Shimacat' },
            buttons: [
                {
                    label: { ja: 'こんにちは', en: 'Hello' },
                    set: { variable: { ja: 'シマネコのメッセージ', en: 'shimacat_message' }, value: { ja: 'x' } },
                    broadcast: { ja: 'シマネコのメッセージ', en: 'shimacat_message' },
                },
            ],
            replies: [{ onBroadcast: { ja: 'シマラビのメッセージ', en: 'shimaraby_message' }, broadcast: 'ok' }],
        };
        const enLane = partnerLane(partner, { format: formatEn, locale: 'en' });
        expect(enLane.label).toBe('Shimacat');
        expect(enLane.targets[0].scripts.map((s) => s.start)).toEqual([
            'when the "Hello" button is pressed',
            expect.stringContaining('shimaraby_message'),
        ]);
        // 値も locale ごとに書ける（#1643。キーが無ければ en → ja）。動かすときと同じく描く
        expect(enLane.targets[0].scripts[0].body.map((n) => n.label)).toEqual([
            expect.stringMatching(/shimacat_message.*x/),
            expect.stringContaining('shimacat_message'),
        ]);
        // locale のキーが無いときは、動かすときと同じく en → ja の順
        const jaHira = partnerLane(partner, { format: formatJa, locale: 'ja-Hira' });
        expect(jaHira.label).toBe('Shimacat');
        // 何もしない返事は、動かすときと同じく描かない
        expect(partnerLane({ name: 'ロボ', replies: [{ onBroadcast: 'x' }] }, { format: formatJa })).toBeNull();
    });

    test('no partner (or a partner without anything to draw) gives no lane', () => {
        expect(partnerLane(null, { format: formatJa })).toBeNull();
        expect(partnerLane(undefined, { format: formatJa })).toBeNull();
        expect(partnerLane({ name: 'ロボ' }, { format: formatJa })).toBeNull();
        // 形の合わない項目（ラベルの無いボタン・onBroadcast の無い返事）は描かない
        expect(
            partnerLane({ name: 'ロボ', buttons: [{}], replies: [{ broadcast: 'x' }] }, { format: formatJa }),
        ).toBeNull();
    });
});

const insideBox = (shape, layout) =>
    shape.x >= 0 &&
    shape.y >= 0 &&
    shape.x + shape.w <= layout.width + 0.01 &&
    shape.y + shape.h <= layout.height + 0.01;

// 線分が、両はしの記号のほかの記号の内側を通るか（M3）。縦・横の線分だけ（置き方はそれしか作らない）。
// 開始の黒丸は横の文まで含める。字（ガード・見出し）も記号として見る
const crossings = (layout) => {
    const rects = layout.shapes
        .filter((s) => s.type !== DIAGRAM_SHAPES.LANE && s.type !== DIAGRAM_SHAPES.CAPTION)
        .map((s) => {
            if (s.type === DIAGRAM_SHAPES.START && s.lines && s.lines.length > 0) {
                const label = Math.max(...s.lines.map((l) => Array.from(l).length)) * SMALL_FONT_SIZE;
                return { s, x: s.x, y: s.y, w: s.w + 6 + label * 0.6, h: s.h };
            }
            return { s, x: s.x, y: s.y, w: s.w, h: s.h };
        });
    const near = ([px, py], r) =>
        px >= r.x - 0.5 && px <= r.x + r.w + 0.5 && py >= r.y - 0.5 && py <= r.y + r.h + 0.5;
    const hits = [];
    layout.edges.forEach((edge, ei) => {
        const ends = [edge.points[0], edge.points[edge.points.length - 1]];
        rects
            .filter((r) => !ends.some((p) => near(p, r)))
            .forEach((r) => {
                edge.points.slice(1).forEach((b, i) => {
                    const a = edge.points[i];
                    const inside =
                        Math.max(a[0], b[0]) > r.x + 1 &&
                        Math.min(a[0], b[0]) < r.x + r.w - 1 &&
                        Math.max(a[1], b[1]) > r.y + 1 &&
                        Math.min(a[1], b[1]) < r.y + r.h - 1;
                    if (inside) hits.push(`edge ${ei}${edge.message ? ' (message)' : ''} × ${r.s.type} ${r.s.label}`);
                });
            });
    });
    return [...new Set(hits)];
};

const spritesModel = async (codes) =>
    buildActivityModel(
        {
            lanes: [
                {
                    id: 'own',
                    label: null,
                    targets: await Promise.all(
                        codes.map(async (code, i) => ({ name: `S${i}`, blocks: await toBlocks(code) })),
                    ),
                },
            ],
        },
        { format: formatJa },
    );

describe('message arrows do not pass through any symbol (M3)', () => {
    test.each([
        [
            'one send to two receivers on the right',
            [
                'when_flag_clicked do\n  broadcast("go")\nend\n',
                'when_receive("go") do\n  say("b")\nend\n',
                'when_receive("go") do\n  say("c")\nend\n',
            ],
            2,
        ],
        [
            'an unrelated sprite between the send and the receive',
            [
                'when_flag_clicked do\n  broadcast("go")\nend\n',
                'when_flag_clicked do\n  say("mid")\n  say("mid2")\nend\n',
                'when_receive("go") do\n  say("c")\nend\n',
            ],
            1,
        ],
        [
            'two senders on the same side',
            [
                'when_flag_clicked do\n  broadcast("x")\nend\n\nwhen_clicked do\n  broadcast("y")\nend\n',
                'when_receive("x") do\n  say("1")\nend\n\nwhen_receive("y") do\n  say("2")\nend\n',
            ],
            2,
        ],
        [
            'a sender in the middle (receivers on both sides)',
            [
                'when_receive("go") do\n  say("a")\nend\n',
                'when_flag_clicked do\n  broadcast("go")\nend\n',
                'when_receive("go") do\n  say("c")\nend\n',
            ],
            2,
        ],
        [
            'a receiver with senders on both sides',
            [
                'when_flag_clicked do\n  broadcast("go")\nend\n',
                'when_receive("go") do\n  say("b")\nend\n',
                'when_clicked do\n  say("z")\n  say("z")\n  broadcast("go")\nend\n',
            ],
            2,
        ],
    ])('%s', async (name, codes, arrows) => {
        const layout = layoutActivityDiagram(await spritesModel(codes));
        const messages = layout.edges.filter((e) => e.message);
        expect(messages).toHaveLength(arrows);
        expect(crossings(layout)).toEqual([]);
        // 矢印は送信の、相手のいる側の辺から出る
        const sends = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.SEND);
        messages.forEach((edge) => {
            const [[x0, y0], [x1]] = edge.points;
            const send = sends.find((s) => Math.abs(s.y + s.h / 2 - y0) < 0.01 && (s.x === x0 || s.x + s.w === x0));
            expect(send).toBeDefined();
            expect(x0 === send.x ? x1 < x0 : x1 > x0).toBe(true);
        });
        layout.shapes.forEach((s) => expect(insideBox(s, layout)).toBe(true));
    });

    test('a send with receivers on both sides points both ways', async () => {
        const layout = layoutActivityDiagram(
            await spritesModel([
                'when_receive("go") do\n  say("a")\nend\n',
                'when_flag_clicked do\n  broadcast("go")\nend\n',
                'when_receive("go") do\n  say("c")\nend\n',
            ]),
        );
        expect(layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.SEND).direction).toBe('both');
        expect(layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.RECEIVE).map((s) => s.notch)).toEqual([
            'right',
            'left',
        ]);
    });

    test('the chat answer with a partner has no crossings either', async () => {
        const own = (
            await modelOf(
                'when_flag_clicked do\n  ask("メッセージを入力")\n  loop do\n    $メッセージ = answer\n' +
                    '    broadcast("メッセージ")\n    ask($メッセージ)\n  end\nend\n\n' +
                    'when_receive("へんじ") do\n  say(mesh.sensor_value("へんじ"))\nend\n',
            )
        ).lanes[0];
        const partner = partnerLane(
            {
                name: 'ロボ',
                buttons: [{ label: 'あいさつ', broadcast: 'へんじ' }],
                replies: [
                    { onBroadcast: 'メッセージ', set: { variable: 'へんじ', value: 'x' }, broadcast: 'へんじ' },
                ],
            },
            { format: formatJa },
        );
        const layout = layoutActivityDiagram({ lanes: [{ ...own, label: 'あなた' }, partner] });
        expect(layout.edges.filter((e) => e.message)).toHaveLength(3);
        expect(crossings(layout)).toEqual([]);
        // レーンの境目の線に重ねて通さない
        const borders = layout.shapes
            .filter((sh) => sh.type === DIAGRAM_SHAPES.LANE)
            .flatMap((lane) => [lane.x, lane.x + lane.w]);
        layout.edges
            .filter((e) => e.message)
            .forEach((e) =>
                e.points.slice(1).forEach(([x, y], i) => {
                    const [px, py] = e.points[i];
                    if (px === x && py !== y) borders.forEach((b) => expect(Math.abs(x - b)).toBeGreaterThan(2));
                }),
            );
    });
});

describe('layoutActivityDiagram', () => {
    test('places start, actions and end top to bottom, connected by arrows', async () => {
        const layout = layoutActivityDiagram(await modelOf('when_flag_clicked do\n  say("a")\n  say("b")\nend\n'));
        const kinds = layout.shapes.map((s) => s.type);
        expect(kinds).toEqual([
            DIAGRAM_SHAPES.START,
            DIAGRAM_SHAPES.ACTION,
            DIAGRAM_SHAPES.ACTION,
            DIAGRAM_SHAPES.END,
        ]);
        const [start, a, b, end] = layout.shapes;
        expect(start.y).toBeLessThan(a.y);
        expect(a.y + a.h).toBeLessThan(b.y);
        expect(b.y + b.h).toBeLessThan(end.y);
        // 開始 → a → b → 終了 の 3 本の矢印
        expect(layout.edges).toHaveLength(3);
        layout.shapes.forEach((s) => expect(insideBox(s, layout)).toBe(true));
        expect(start.label).toBe('旗が押されたとき');
    });

    test('a decision is an empty diamond: the yes branch goes left, the no branch right, guards on the branches', async () => {
        const { challenge } = findChallenge('blocks-l1-quiz');
        const layout = layoutActivityDiagram(await modelOf(challenge.code.ja));
        const decision = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.DECISION);
        const merge = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.MERGE);
        const yes = layout.shapes.find((s) => s.label === '「正解です」と2秒言う');
        const no = layout.shapes.find((s) => s.label === '「ちがいます」と2秒言う');
        const cx = decision.x + decision.w / 2;
        expect(yes.x + yes.w).toBeLessThanOrEqual(no.x);
        expect(yes.x + yes.w / 2).toBeLessThan(cx);
        expect(no.x + no.w / 2).toBeGreaterThan(cx);
        expect(merge.y).toBeGreaterThan(Math.max(yes.y + yes.h, no.y + no.h));
        expect(merge.x + merge.w / 2).toBeCloseTo(cx);
        // 分岐と合流は同じ大きさのひし形で、中に字を書かない（教科書の形）
        expect([merge.w, merge.h]).toEqual([decision.w, decision.h]);
        expect(decision.lines).toBeUndefined();
        const guards = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.GUARD);
        expect(guards.map((s) => s.label)).toEqual(['[答え = 7]', '[それ以外]']);
        // ガードはひし形の左右（条件に合う枝が左）
        expect(guards[0].x + guards[0].w).toBeLessThanOrEqual(decision.x);
        expect(guards[1].x).toBeGreaterThanOrEqual(decision.x + decision.w);
        layout.shapes.forEach((s) => expect(insideBox(s, layout)).toBe(true));
    });

    test('forever is a merge diamond with a line that goes back from the bottom of its body (no exit)', async () => {
        const layout = layoutActivityDiagram(
            await modelOf('when_flag_clicked do\n  loop do\n    say("a")\n  end\nend\n'),
        );
        const merge = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.MERGE);
        const action = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.ACTION);
        expect(merge.label).toBe('ずっとくり返す');
        expect(merge.y + merge.h).toBeLessThan(action.y);
        // 戻る線: 本体の下から出て、ひし形の左のかどへ矢印で入る
        const back = layout.edges[layout.edges.length - 1];
        const [first] = back.points;
        const last = back.points[back.points.length - 1];
        expect(first[1]).toBeCloseTo(action.y + action.h);
        expect(last).toEqual([merge.x, merge.y + merge.h / 2]);
        expect(back.arrow).toBe(true);
        expect(Math.min(...back.points.map(([x]) => x))).toBeLessThan(action.x);
        // 出口のガードも枠も無い
        expect(layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.GUARD)).toHaveLength(0);
    });

    test('repeat is a diamond that merges and branches: continue below, exit to the right and back to the middle', async () => {
        const layout = layoutActivityDiagram(
            await modelOf('when_flag_clicked do\n  3.times do\n    say("a")\n  end\n  say("b")\nend\n'),
        );
        const diamond = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.DECISION);
        const [a, b] = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.ACTION);
        const cx = diamond.x + diamond.w / 2;
        const vy = diamond.y + diamond.h / 2;
        expect(diamond.label).toBe('3回くり返す');
        const guards = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.GUARD);
        expect(guards.map((s) => s.label)).toEqual(['[それ以外]', '[3回くり返した]']);
        // 戻る線は左のかどへ、ぬける線は右のかどから出て、本体より下を通って真ん中へ戻る
        const back = layout.edges.find((e) => e.points[e.points.length - 1][0] === diamond.x);
        expect(back.points[back.points.length - 1]).toEqual([diamond.x, vy]);
        const exit = layout.edges.find((e) => e.points[0][0] === diamond.x + diamond.w && e.points[0][1] === vy);
        const exitEnd = exit.points[exit.points.length - 1];
        expect(exitEnd[0]).toBeCloseTo(cx);
        expect(exitEnd[1]).toBeGreaterThan(a.y + a.h);
        expect(exitEnd[1]).toBeLessThan(b.y);
        expect(Math.max(...exit.points.map(([x]) => x))).toBeGreaterThan(a.x + a.w);
        // 線や字がほかの記号と重ならない（ガードはひし形・箱の外）
        guards.forEach((g) => {
            expect(g.y + g.h <= a.y || g.x >= a.x + a.w || g.x + g.w <= a.x).toBe(true);
        });
        layout.shapes.forEach((s) => expect(insideBox(s, layout)).toBe(true));
    });

    test('send is a pentagon and a script started by receiving starts with the receive symbol', async () => {
        const layout = layoutActivityDiagram(
            await modelOf(
                'when_flag_clicked do\n  broadcast("あいさつ")\nend\n\nwhen_receive("あいさつ") do\n  say("やあ")\nend\n',
            ),
        );
        expect(layout.shapes.map((s) => s.type)).toEqual([
            DIAGRAM_SHAPES.START,
            DIAGRAM_SHAPES.SEND,
            DIAGRAM_SHAPES.END,
            DIAGRAM_SHAPES.RECEIVE,
            DIAGRAM_SHAPES.ACTION,
            DIAGRAM_SHAPES.END,
        ]);
        const receive = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.RECEIVE);
        expect(receive.label).toBe('「あいさつ」を受け取ったとき');
        expect(receive.lines.join('')).toBe('「あいさつ」を受け取ったとき');
        // 同じスプライトの中の合図には矢印を引かない（スクリプトが横に並ぶので、ほかの記号を横切るため）
        expect(layout.edges.some((e) => e.message)).toBe(false);
    });

    test('long labels wrap so the boxes stay narrow', async () => {
        const long = 'とても長いセリフをネコに言わせて、みんなに読んでもらうためのテストの文です';
        const layout = layoutActivityDiagram(await modelOf(`when_flag_clicked do\n  say("${long}")\nend\n`));
        const action = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.ACTION);
        expect(action.lines.length).toBeGreaterThan(1);
        expect(action.lines.join('')).toBe(`「${long}」と言う`);
        expect(action.w).toBeLessThanOrEqual(212);
    });

    test('scripts sit side by side; lanes get a header and a separator only when there are 2 or more', async () => {
        const own = (await modelOf('when_flag_clicked do\n  say("a")\nend\n\nwhen_clicked do\n  say("b")\nend\n'))
            .lanes[0];
        const single = layoutActivityDiagram({ lanes: [own] });
        const starts = single.shapes.filter((s) => s.type === DIAGRAM_SHAPES.START);
        expect(starts).toHaveLength(2);
        expect(starts[0].y).toBe(starts[1].y);
        expect(starts[0].x).toBeLessThan(starts[1].x);
        expect(single.shapes.filter((s) => s.type === DIAGRAM_SHAPES.LANE)).toHaveLength(0);

        const partner = partnerLane(
            { name: 'ロボ', replies: [{ onBroadcast: 'あいさつ', broadcast: 'やあ' }] },
            { format: formatJa },
        );
        const swim = layoutActivityDiagram({ lanes: [{ ...own, label: 'あなた' }, partner] });
        const lanes = swim.shapes.filter((s) => s.type === DIAGRAM_SHAPES.LANE);
        expect(lanes.map((l) => l.label)).toEqual(['あなた', 'ロボ']);
        expect(lanes[0].x + lanes[0].w).toBeLessThanOrEqual(lanes[1].x);
        swim.shapes.forEach((s) => expect(insideBox(s, swim)).toBe(true));
    });

    test('a send in one lane points to the receive of the same message in the other lane, at the same height', async () => {
        const own = (
            await modelOf(
                'when_flag_clicked do\n  ask("メッセージは？")\n  $メッセージ = answer\n  broadcast("メッセージ")\nend\n\n' +
                    'when_receive("へんじ") do\n  say("とどいた")\nend\n',
            )
        ).lanes[0];
        const partner = partnerLane(
            {
                name: 'ロボ',
                replies: [{ onBroadcast: 'メッセージ', set: { variable: 'x', value: 1 }, broadcast: 'へんじ' }],
            },
            { format: formatJa },
        );
        const layout = layoutActivityDiagram({ lanes: [{ ...own, label: 'あなた' }, partner] });
        const [laneOwn, lanePartner] = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.LANE);
        const within = (lane, s) => s.x >= lane.x && s.x + s.w <= lane.x + lane.w;
        const sends = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.SEND);
        const receives = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.RECEIVE);
        const ownSend = sends.find((s) => s.message === 'メッセージ');
        const partnerSend = sends.find((s) => s.message === 'へんじ');
        const partnerReceive = receives.find((s) => s.message === 'メッセージ');
        const ownReceive = receives.find((s) => s.message === 'へんじ');
        expect(within(laneOwn, ownSend) && within(laneOwn, ownReceive)).toBe(true);
        expect(within(lanePartner, partnerSend) && within(lanePartner, partnerReceive)).toBe(true);
        // 送信は相手の向きがとがり、受信は送り手の向きがへこむ
        expect([ownSend.direction, partnerReceive.notch]).toEqual(['right', 'left']);
        expect([partnerSend.direction, ownReceive.notch]).toEqual(['left', 'right']);
        // 受信は送信と同じ高さまで下がり、矢印はまっすぐ横に引く
        const cy = (s) => s.y + s.h / 2;
        expect(cy(partnerReceive)).toBeCloseTo(cy(ownSend));
        expect(cy(ownReceive)).toBeCloseTo(cy(partnerSend));
        const messages = layout.edges.filter((e) => e.message);
        expect(messages).toHaveLength(2);
        expect(messages[0].points).toEqual([
            [ownSend.x + ownSend.w, cy(ownSend)],
            [partnerReceive.x + RECEIVE_NOTCH, cy(partnerReceive)],
        ]);
        expect(messages[1].points).toEqual([
            [partnerSend.x, cy(partnerSend)],
            [ownReceive.x + ownReceive.w - RECEIVE_NOTCH, cy(ownReceive)],
        ]);
        expect(messages.every((e) => e.arrow)).toBe(true);
        // 下げたぶん、レーンも高くなって、どの記号もレーンの中
        layout.shapes
            .filter((s) => s.type !== DIAGRAM_SHAPES.LANE)
            .forEach((s) => expect(s.y + s.h).toBeLessThanOrEqual(laneOwn.y + laneOwn.h));
        layout.shapes.forEach((s) => expect(insideBox(s, layout)).toBe(true));
    });

    test('scripts that talk to the other lane sit on the side of that lane', async () => {
        const own = (
            await modelOf('when_receive("へんじ") do\n  say("a")\nend\n\nwhen_clicked do\n  say("b")\nend\n')
        ).lanes[0];
        const partner = partnerLane(
            { name: 'ロボ', buttons: [{ label: 'おす', broadcast: 'へんじ' }] },
            { format: formatJa },
        );
        const layout = layoutActivityDiagram({ lanes: [{ ...own, label: 'あなた' }, partner] });
        const receive = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.RECEIVE);
        const other = layout.shapes.find((s) => s.label === '「b」と言う');
        expect(other.x + other.w).toBeLessThan(receive.x);
    });

    test('sprites in one lane are connected too, and a receive lower than its send turns in the gap', async () => {
        const blocksA = await toBlocks(
            'when_clicked do\n  say("a")\n  say("b")\n  say("c")\n  broadcast("あいさつ")\nend\n',
        );
        const blocksB = await toBlocks('when_receive("あいさつ") do\n  say("やあ！", 2)\nend\n');
        const blocksC = await toBlocks('when_flag_clicked do\n  broadcast("あいさつ")\nend\n');
        const model = buildActivityModel(
            {
                lanes: [
                    {
                        id: 'own',
                        label: null,
                        targets: [
                            { name: 'ネコ', blocks: blocksA },
                            { name: 'Penguin', blocks: blocksB },
                            { name: 'Owl', blocks: blocksC },
                        ],
                    },
                ],
            },
            { format: formatJa },
        );
        const layout = layoutActivityDiagram(model);
        const receive = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.RECEIVE);
        const [catSend, owlSend] = layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.SEND);
        const cy = (s) => s.y + s.h / 2;
        const messages = layout.edges.filter((e) => e.message);
        expect(messages).toHaveLength(2);
        // いちばん上の送信（ここではフクロウ）の高さにそろえ、もう一方は相手の手前で曲げる
        expect(cy(receive)).toBeCloseTo(Math.min(cy(catSend), cy(owlSend)));
        const bent = messages.find((e) => e.points.length === 4);
        expect(bent).toBeDefined();
        expect(owlSend.direction).toBe('left');
        // 送り手が左（ネコ）と右（フクロウ）の両側にいるので、受信は両側がへこむ
        expect(receive.notch).toBe('both');
        // 矢印は、相手のいる側の辺から出て、相手のいる側の辺へ入る
        const owlEdge = messages.find((e) => e.points[0][0] === owlSend.x);
        expect(owlEdge.points[owlEdge.points.length - 1][0]).toBe(receive.x + receive.w - RECEIVE_NOTCH);
        expect(crossings(layout)).toEqual([]);
    });

    test('target captions are drawn when the lane has programs of 2 or more sprites', async () => {
        const blocksA = await toBlocks('when_clicked do\n  broadcast("あいさつ")\nend\n');
        const blocksB = await toBlocks('when_receive("あいさつ") do\n  say("やあ！", 2)\nend\n');
        const model = buildActivityModel(
            {
                lanes: [
                    {
                        id: 'own',
                        label: null,
                        targets: [
                            { name: 'ネコ', blocks: blocksA },
                            { name: 'Penguin', blocks: blocksB },
                        ],
                    },
                ],
            },
            { format: formatJa },
        );
        const layout = layoutActivityDiagram(model);
        expect(layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.CAPTION).map((s) => s.label)).toEqual([
            'ネコ',
            'Penguin',
        ]);
    });
});

describe('challenge definition', () => {
    test('the diagram is off unless the challenge asks for it', () => {
        expect(defineChallenge({ id: 'x' }).activityDiagram).toBe(false);
        expect(showsActivityDiagram(defineChallenge({ id: 'x' }))).toBe(false);
        expect(showsActivityDiagram(defineChallenge({ id: 'x', activityDiagram: true, code: 'say("a")\n' }))).toBe(
            true,
        );
        // 答えが無ければ描けない
        expect(showsActivityDiagram(defineChallenge({ id: 'x', activityDiagram: true }))).toBe(false);
        expect(showsActivityDiagram(null)).toBe(false);
    });

    test('lanes come from code and spriteCodes, plus the partner when there is one', () => {
        const { challenge } = findChallenge('blocks-l1-broadcast');
        const sources = activityDiagramLanes({ ...challenge, activityDiagram: true }, 'ja');
        expect(sources).toEqual([
            {
                id: 'own',
                sources: [
                    { name: null, code: challenge.code.ja, target: 'code' },
                    { name: 'Penguin', code: challenge.spriteCodes[0].code.ja, target: 'Penguin' },
                ],
            },
        ]);
    });

    test('builds the diagram of a challenge from its answer', async () => {
        const { challenge } = findChallenge('blocks-l1-if');
        const diagram = await challengeActivityDiagram(
            { ...challenge, activityDiagram: true },
            {
                locale: 'ja',
                format: formatJa,
                toBlocks: (source) => toBlocks(source.code),
            },
        );
        expect(diagram.model.lanes).toHaveLength(1);
        expect(diagram.layout.shapes.some((s) => s.type === DIAGRAM_SHAPES.MERGE)).toBe(true);
        expect(diagram.layout.shapes.some((s) => s.type === DIAGRAM_SHAPES.DECISION)).toBe(true);
        expect(diagram.layout.width).toBeGreaterThan(0);
    });

    test('the diagrams of the sensor course read in words in every locale (#3771)', async () => {
        const course = findCourse('sensor-robot-wo-ugokasou');
        const challenges = course.lessons
            .flatMap((lesson) => lesson.challenges)
            .filter((challenge) => showsActivityDiagram(challenge));
        expect(challenges.length).toBeGreaterThan(0);
        for (const challenge of challenges) {
            for (const [locale, format] of [
                ['ja', formatJa],
                ['ja-Hira', formatFromTable(jaHira)],
                ['en', formatEn],
            ]) {
                const diagram = await challengeActivityDiagram(challenge, {
                    locale,
                    format,
                    toBlocks: (source) => toBlocks(source.code),
                });
                const text = JSON.stringify(diagram.model);
                expect({ id: challenge.id, locale, opcode: /g2s_|microbitMore_/.test(text) }).toEqual({
                    id: challenge.id,
                    locale,
                    opcode: false,
                });
            }
        }
    });

    test('names the sprites when the answer has programs of 2 or more sprites', async () => {
        const { challenge } = findChallenge('blocks-l1-broadcast');
        const diagram = await challengeActivityDiagram(
            { ...challenge, activityDiagram: true },
            { locale: 'ja', format: formatJa, toBlocks: (source) => toBlocks(source.code) },
        );
        expect(diagram.model.lanes[0].targets.map((t) => t.name)).toEqual(['ネコ', 'Penguin']);
        expect(diagram.layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.CAPTION).map((s) => s.label)).toEqual([
            'ネコ',
            'Penguin',
        ]);
    });

    test('names the code sprite after setup.sprites, in the words of the locale for the characters', async () => {
        const { challenge } = findChallenge('blocks-l1-broadcast');
        const started = {
            ...challenge,
            activityDiagram: true,
            setup: { sprites: ['Shimaraby', 'Shimacat'] },
            spriteCodes: [{ sprite: 'Shimacat', code: challenge.spriteCodes[0].code }],
        };
        const ja = await challengeActivityDiagram(started, {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect(ja.model.lanes[0].targets.map((t) => t.name)).toEqual(['シマラビ', 'シマネコ']);
        const enDiagram = await challengeActivityDiagram(started, {
            locale: 'en',
            format: formatEn,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect(enDiagram.model.lanes[0].targets.map((t) => t.name)).toEqual(['Shimaraby', 'Shimacat']);
        // 訳の無いスプライトは名前のまま
        const owl = await challengeActivityDiagram(
            { ...challenge, activityDiagram: true, setup: { sprites: ['Owl'] } },
            { locale: 'ja', format: formatJa, toBlocks: (source) => toBlocks(source.code) },
        );
        expect(owl.model.lanes[0].targets.map((t) => t.name)).toEqual(['Owl', 'Penguin']);
    });

    test('a partner adds its own lane and names the student lane', async () => {
        const challenge = defineChallenge({
            id: 'x',
            activityDiagram: true,
            code: 'when_flag_clicked do\n  broadcast("あいさつ")\nend\n',
            partner: { name: 'ロボ', replies: [{ onBroadcast: 'あいさつ', broadcast: 'やあ' }] },
        });
        const diagram = await challengeActivityDiagram(challenge, {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect(diagram.model.lanes.map((l) => l.label)).toEqual(['あなた', 'ロボ']);
    });

    test('returns null when the diagram is not shown or the answer does not convert', async () => {
        const { challenge } = findChallenge('blocks-l1-if');
        expect(await challengeActivityDiagram(challenge, { locale: 'ja', format: formatJa, toBlocks })).toBeNull();
        const broken = await challengeActivityDiagram(
            { ...challenge, activityDiagram: true },
            { locale: 'ja', format: formatJa, toBlocks: () => Promise.resolve(null) },
        );
        expect(broken).toBeNull();
    });
});

describe('more shapes', () => {
    test('repeat until is a loop with its condition', async () => {
        const script = onlyScript(
            await modelOf('when_flag_clicked do\n  until answer == "おわり"\n    ask("なに？")\n  end\nend\n'),
        );
        expect(script.body).toEqual([
            {
                kind: NODE_KINDS.LOOP,
                label: '答え = 「おわり」までくり返す',
                forever: false,
                // 条件に合うまで続け、合ったらぬける
                continueGuard: '[それ以外]',
                exitGuard: '[答え = 「おわり」]',
                body: [{ kind: NODE_KINDS.ACTION, label: '「なに？」と聞いて待つ' }],
            },
        ]);
    });

    test('nested if / else in a loop and a loop in a branch do not overlap', async () => {
        const model = await modelOf(
            'when_flag_clicked do\n  loop do\n    if answer == 1\n      3.times do\n        say("とても長いセリフを言います")\n' +
                '      end\n    else\n      if answer == 2\n        say("に")\n      else\n        say("ほか")\n      end\n' +
                '    end\n  end\nend\n',
        );
        const [outer] = onlyScript(model).body;
        expect(outer.kind).toBe(NODE_KINDS.LOOP);
        const [decision] = outer.body;
        expect(decision.kind).toBe(NODE_KINDS.DECISION);
        expect(decision.yes[0].kind).toBe(NODE_KINDS.LOOP);
        expect(decision.no[0].kind).toBe(NODE_KINDS.DECISION);
        const layout = layoutActivityDiagram(model);
        const said = (label) => layout.shapes.find((s) => s.label === label);
        const innerLoop = said('3回くり返す');
        // はいの枝のくり返しの線（ぬける線の右はし）が、いいえの枝（入れ子の分岐とその箱）より左にあって重ならない
        const innerExit = layout.edges.find(
            (e) => e.points[0][0] === innerLoop.x + innerLoop.w && e.points[0][1] === innerLoop.y + innerLoop.h / 2,
        );
        const innerRight = Math.max(...innerExit.points.map(([x]) => x));
        const noShapes = [said('「に」と言う'), said('「ほか」と言う')];
        noShapes.forEach((shape) => expect(innerRight).toBeLessThan(shape.x));
        // 記号どうしが重ならない（ガードを含む）
        const boxes = layout.shapes.filter((s) => s.type !== DIAGRAM_SHAPES.START);
        boxes.forEach((p, i) =>
            boxes.slice(i + 1).forEach((q) => {
                const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
                expect({ p: p.label, q: q.label, apart }).toEqual({ p: p.label, q: q.label, apart: true });
            }),
        );
        // 外のずっとの戻る線が、いちばん左にある
        const outerMerge = said('ずっとくり返す');
        const outerBack = layout.edges.find(
            (e) =>
                e.points[e.points.length - 1][0] === outerMerge.x &&
                e.points[e.points.length - 1][1] === outerMerge.y + 9,
        );
        const leftMost = Math.min(...layout.edges.flatMap((e) => e.points.map(([x]) => x)));
        expect(Math.min(...outerBack.points.map(([x]) => x))).toBe(leftMost);
    });

    test('a script that ends with forever has no end symbol', async () => {
        const layout = layoutActivityDiagram(
            await modelOf('when_flag_clicked do\n  loop do\n    say("a")\n  end\nend\n'),
        );
        expect(layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.END)).toHaveLength(0);
        const action = layout.shapes.find((s) => s.type === DIAGRAM_SHAPES.ACTION);
        // 戻る線より下へ出る矢印も無い
        expect(layout.edges.every((e) => e.points.every(([, y]) => y <= action.y + action.h + 10))).toBe(true);
        // ずっとのあとに続きがあるとき（ずっとが最後でない）は終了を描く
        const repeat = layoutActivityDiagram(
            await modelOf('when_flag_clicked do\n  3.times do\n    say("a")\n  end\nend\n'),
        );
        expect(repeat.shapes.filter((s) => s.type === DIAGRAM_SHAPES.END)).toHaveLength(1);
    });

    test('stop all / this script ends the script: no end symbol, and nothing drawn after it', async () => {
        const script = onlyScript(await modelOf('when_flag_clicked do\n  say("a")\n  stop("all")\nend\n'));
        expect(script.body[1]).toEqual({ kind: NODE_KINDS.ACTION, label: expect.any(String), stops: true });
        const layout = layoutActivityDiagram(
            await modelOf('when_flag_clicked do\n  say("a")\n  stop("this script")\nend\n'),
        );
        expect(layout.shapes.filter((s) => s.type === DIAGRAM_SHAPES.END)).toHaveLength(0);
        // ほかのスクリプトを止めるだけなら、そのスクリプトは続く
        const others = layoutActivityDiagram(
            await modelOf('when_flag_clicked do\n  stop("other scripts in sprite")\nend\n'),
        );
        expect(others.shapes.filter((s) => s.type === DIAGRAM_SHAPES.END)).toHaveLength(1);
    });

    test('a branch that stops does not go to the merge; when both branches end, nothing follows', async () => {
        const one = layoutActivityDiagram(
            await modelOf(
                'when_flag_clicked do\n  if touching?("_edge_")\n    stop("all")\n  end\n  say("x")\nend\n',
            ),
        );
        const merge = one.shapes.find((s) => s.type === DIAGRAM_SHAPES.MERGE);
        // 合流へ入るのは、いいえの枝（右）だけ
        const intoMerge = one.edges.filter((e) => {
            const [x, y] = e.points[e.points.length - 1];
            return Math.abs(y - (merge.y + merge.h / 2)) < 0.01 && (x === merge.x || x === merge.x + merge.w);
        });
        expect(intoMerge).toHaveLength(1);
        expect(one.shapes.filter((s) => s.type === DIAGRAM_SHAPES.END)).toHaveLength(1);
        const both = layoutActivityDiagram(
            await modelOf(
                'when_flag_clicked do\n  if touching?("_edge_")\n    stop("all")\n  else\n    loop do\n      say("a")\n' +
                    '    end\n  end\n  say("never")\nend\n',
            ),
        );
        expect(both.shapes.filter((s) => s.type === DIAGRAM_SHAPES.MERGE)).toHaveLength(1); // ずっとの合流だけ
        expect(both.shapes.filter((s) => s.type === DIAGRAM_SHAPES.END)).toHaveLength(0);
        expect(both.shapes.some((s) => s.label === '「never」と言う')).toBe(false);
        both.shapes.forEach((s) => expect(insideBox(s, both)).toBe(true));
    });

    test('mesh broadcast with value is a send too', () => {
        // topic にはまだブロックが無いので、VM 形式のブロックを直接書く
        const blocks = {
            hat: { opcode: 'event_whenflagclicked', topLevel: true, next: 's', inputs: {}, fields: {} },
            s: {
                opcode: 'meshV2_broadcastWithValue',
                next: null,
                inputs: { BROADCAST_INPUT: { block: 'm', shadow: 'm' }, VALUE: { block: 'v', shadow: 'v' } },
                fields: {},
            },
            m: { opcode: 'event_broadcast_menu', shadow: true, fields: { BROADCAST_OPTION: { value: 'あいさつ' } } },
            v: { opcode: 'text', shadow: true, fields: { TEXT: { value: 'やあ' } } },
        };
        const model = buildActivityModel(
            { lanes: [{ id: 'own', label: null, targets: [{ name: null, blocks }] }] },
            { format: formatJa, blockName: () => '%1 を %2 で送る' },
        );
        expect(onlyScript(model).body).toEqual([
            { kind: NODE_KINDS.SEND, label: '「あいさつ」 を 「やあ」 で送る', message: 'あいさつ' },
        ]);
    });

    test('message names match regardless of upper and lower case', async () => {
        const layout = layoutActivityDiagram(
            await spritesModel([
                'when_flag_clicked do\n  broadcast("Go")\nend\n',
                'when_receive("go") do\n  say("b")\nend\n',
            ]),
        );
        expect(layout.edges.filter((e) => e.message)).toHaveLength(1);
    });

    test('an answer without scripts gives no diagram', async () => {
        const diagram = await challengeActivityDiagram(
            defineChallenge({ id: 'x', activityDiagram: true, code: '# メモだけ\n' }),
            { locale: 'ja', format: formatJa, toBlocks: (source) => toBlocks(source.code) },
        );
        expect(diagram).toBeNull();
    });
});

describe('describeActivityModel', () => {
    test('writes the flow as text (for screen readers)', async () => {
        const { challenge } = findChallenge('blocks-l1-quiz');
        const text = describeActivityModel(await modelOf(challenge.code.ja), formatJa);
        // 分岐の枝は図と同じガードで書く
        expect(text).toBe(
            'このスプライトが押されたとき → 「4+3=?」と聞いて待つ → 答え = 7？' +
                '（[答え = 7]: 「正解です」と2秒言う / [それ以外]: 「ちがいます」と2秒言う）',
        );
    });

    test('the diagram of a challenge carries the text', async () => {
        const challenge = defineChallenge({
            id: 'x',
            activityDiagram: true,
            code: 'when_flag_clicked do\n  loop do\n    say("a")\n  end\nend\n',
            partner: { name: 'ロボ', replies: [{ onBroadcast: 'あ', broadcast: 'い' }] },
        });
        const diagram = await challengeActivityDiagram(challenge, {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect(diagram.layout.description.split('\n')).toEqual([
            'あなた: 旗が押されたとき → ずっとくり返す（「a」と言う）',
            'ロボ: 「あ」を受け取ったとき → 「い」を送る',
        ]);
    });

    test('a send and a receive name the sprites or lanes on the other end (as the arrows do)', async () => {
        const challenge = defineChallenge({
            id: 'x',
            activityDiagram: true,
            code: 'when_flag_clicked do\n  broadcast("Hello")\nend\n\nwhen_receive("やあ") do\n  say("a")\nend\n',
            // 合図の名前は大文字と小文字を区別しない（Scratch と同じ）
            partner: { name: 'ロボ', replies: [{ onBroadcast: 'hello', broadcast: 'やあ' }] },
        });
        const diagram = await challengeActivityDiagram(challenge, {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect(diagram.layout.description.split('\n')).toEqual([
            'あなた: 旗が押されたとき → 「Hello」を送る（受け取る: ロボ）',
            'あなた: 「やあ」を受け取ったとき（送る: ロボ） → 「a」と言う',
            'ロボ: 「hello」を受け取ったとき（送る: あなた） → 「やあ」を送る（受け取る: あなた）',
        ]);
        expect(diagram.layout.edges.filter((e) => e.message)).toHaveLength(2);
    });
});

describe('the diagram of a pair challenge with roles (#2063)', () => {
    const laneLines = (diagram) => diagram.layout.description.split('\n').map((line) => line.split(':')[0]);

    test('the Shimaraby role: you are Shimaraby, the partner plays Shimacat', async () => {
        const { challenge } = findChallenge('chat-l3-mesh-variable');
        const diagram = await challengeActivityDiagram(challengeForRole(challenge, ROLES.SHIMARABY), {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect([...new Set(laneLines(diagram))]).toEqual([
            'あなた（シマラビの役） / シマラビ',
            'あなた（シマラビの役） / シマネコ',
            '相手（シマネコの役）',
        ]);
        expect(diagram.layout.description).toContain('シマラビのきぶんを「うれしい」にする');
    });

    test('the Shimacat role draws the swapped answer and the partner as the Shimaraby role', async () => {
        const { challenge } = findChallenge('chat-l3-mesh-variable');
        const diagram = await challengeActivityDiagram(challengeForRole(challenge, ROLES.SHIMACAT), {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect([...new Set(laneLines(diagram))]).toEqual([
            'あなた（シマネコの役） / シマネコ',
            'あなた（シマネコの役） / シマラビ',
            '相手（シマラビの役）',
        ]);
        expect(diagram.layout.description).toContain('シマネコのきぶんを「うれしい」にする');
        expect(diagram.layout.description).toContain('シマラビのきぶんを「うれしい」にする');
    });

    test('a challenge without roles keeps "you" and the name of the practice partner', async () => {
        const { challenge } = findChallenge('chat-l3-mesh-signal');
        const diagram = await challengeActivityDiagram(challenge, {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect(laneLines(diagram)).toContain('シマネコ');
        expect(laneLines(diagram).some((line) => line.startsWith('あなた /'))).toBe(true);
    });

    // 4-4・4-5 はみんなが同じ名前を使う（役が無い）ので、見出しに役を書かない
    test.each(['chat-l4-group', 'chat-l4-dm'])('%s (no roles) does not name a role in the headings', async (id) => {
        const { challenge } = findChallenge(id);
        expect(challenge.roles).toBeFalsy();
        const diagram = await challengeActivityDiagram(challengeForRole(challenge, ROLES.SHIMACAT), {
            locale: 'ja',
            format: formatJa,
            toBlocks: (source) => toBlocks(source.code),
        });
        expect(laneLines(diagram).some((line) => line.includes('の役'))).toBe(false);
        expect(laneLines(diagram).some((line) => line.startsWith('あなた /'))).toBe(true);
    });
});

describe('diagramScaleFor (the smallest scale keeps the text readable)', () => {
    // 1300×600 の課題の全文のパネルで図に使える大きさ（lesson-task-bar.jsx と同じ式）
    const FULL_TEXT = { maxWidth: 1300 - 36, maxHeight: 600 * 0.6 - 136 };

    test('the smallest scale keeps every text 10px or larger', () => {
        expect(SMALL_FONT_SIZE * MIN_DIAGRAM_SCALE).toBeGreaterThanOrEqual(10);
        expect(FONT_SIZE * MIN_DIAGRAM_SCALE).toBeGreaterThanOrEqual(10);
    });

    test('a small diagram is drawn as it is', () => {
        expect(diagramScaleFor({ width: 200, height: 100 }, FULL_TEXT)).toEqual({ scale: 1, fits: true });
    });

    test('a diagram a little too tall shrinks, down to the smallest scale', () => {
        const { scale, fits } = diagramScaleFor({ width: 200, height: 240 }, FULL_TEXT);
        expect(fits).toBe(true);
        expect(scale).toBeCloseTo(224 / 240);
    });

    test('a diagram too tall even at the smallest scale does not fit and stays at the smallest scale', () => {
        expect(diagramScaleFor({ width: 200, height: 600 }, FULL_TEXT)).toEqual({
            scale: MIN_DIAGRAM_SCALE,
            fits: false,
        });
    });

    test('a chat answer of about 8 blocks does not fit the full text at 1300×600 (it shows on the hint instead)', async () => {
        const layout = layoutActivityDiagram(
            await modelOf(
                'when_receive("とどいた") do\n  ask("メッセージは？")\n  $メッセージ = answer\n  broadcast("おくる")\n' +
                    '  say($メッセージ, 2)\n  $回数 += 1\n  sleep(1)\n  say("おくったよ")\nend\n',
            ),
        );
        expect(diagramScaleFor(layout, FULL_TEXT).fits).toBe(false);
        // 1 本の短い答え（4 ブロック）は入る
        const { challenge } = findChallenge('blocks-l1-quiz');
        expect(diagramScaleFor(layoutActivityDiagram(await modelOf(challenge.code.ja)), FULL_TEXT).fits).toBe(true);
    });
});

describe('wrapText (a comparison is not cut after its symbol)', () => {
    // 枝のガードと同じ幅と字の大きさ（layout.js の GUARD_MAX_TEXT）
    const GUARD = 110;

    test('ja: the symbol and the value stay together', () => {
        expect(wrapText('[人感センサーの値 = 1]', GUARD, SMALL_FONT_SIZE)).toEqual(['[人感センサーの値', '= 1]']);
    });

    test('ja-Hira: breaks at a space between words, and the next line does not start with a space', () => {
        expect(wrapText('[じんかんセンサーの あたい = 1]', GUARD, SMALL_FONT_SIZE)).toEqual([
            '[じんかんセンサーの',
            'あたい = 1]',
        ]);
    });

    test('en: breaks between words', () => {
        expect(wrapText('[motion sensor value = 1]', GUARD, SMALL_FONT_SIZE)).toEqual([
            '[motion sensor',
            'value = 1]',
        ]);
    });

    test.each(['=', '<', '>', '+', '-', '×', '÷', 'mod'])('never ends a line with "%s"', (symbol) => {
        for (let width = 30; width <= 200; width += 5) {
            const lines = wrapText(`[abcdefgh ${symbol} 12345]`, width, SMALL_FONT_SIZE);
            lines.forEach((line) => {
                expect(line.endsWith(` ${symbol}`)).toBe(false);
                expect(line.startsWith(' ')).toBe(false);
            });
        }
    });

    test('a label that fits stays on one line', () => {
        expect(wrapText('[A = 1]', GUARD, SMALL_FONT_SIZE)).toEqual(['[A = 1]']);
    });
});

describe('wrapText (characters that do not start a line)', () => {
    const GUARD = 110;
    // 行の頭に置かない字（行頭禁則）
    const NO_START = [
        'ー',
        '々',
        'ぁ',
        'っ',
        'ゃ',
        'ょ',
        'ァ',
        'ッ',
        'ャ',
        'ョ',
        'ヶ',
        '、',
        '。',
        '）',
        '」',
        '』',
        '】',
        ']',
    ];

    test('ja-Hira ctrl-l1-threshold: the long-vowel mark does not start a line', () => {
        expect(wrapText('[せきがいせんセンサー (A4)の あたい > 250]', GUARD, SMALL_FONT_SIZE)).toEqual([
            '[せきがいせんセン',
            'サー (A4)の あたい',
            '> 250]',
        ]);
    });

    test.each(NO_START)('never starts a line with "%s"', (ch) => {
        for (let width = 30; width <= 200; width += 5) {
            const lines = wrapText(`[あいうえおかきくけこ${ch}さしすせそ${ch}たちつてと]`, width, SMALL_FONT_SIZE);
            expect(lines.join('')).toBe(`[あいうえおかきくけこ${ch}さしすせそ${ch}たちつてと]`);
            lines.slice(1).forEach((line) => {
                expect(line.startsWith(ch)).toBe(false);
                expect(line.startsWith(' ')).toBe(false);
            });
        }
    });

    test('a run of characters that do not start a line moves together', () => {
        // 「ッー」の前で折る（どちらも行の頭に置かない）
        const lines = wrapText('[あいうえおかきくけッーさし]', GUARD, SMALL_FONT_SIZE);
        lines.slice(1).forEach((line) => {
            expect(NO_START.includes(Array.from(line)[0])).toBe(false);
        });
        expect(lines.join('')).toBe('[あいうえおかきくけッーさし]');
    });
});
