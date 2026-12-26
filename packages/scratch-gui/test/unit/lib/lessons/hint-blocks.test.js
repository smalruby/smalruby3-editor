/**
 * rubyToBlocksXml: ヒントの `blocks`（Ruby）を本物のブロックの XML にする。
 * 変換はいまの code と同じ ruby-to-blocks-converter（prism）を使う。
 */
import { COURSES, courseLessons, localizeCode } from '../../../../src/lib/lessons/courses';
import { procedureNamesInCode, rubyToBlocksXml } from '../../../../src/lib/lessons/hint-blocks';
import {
    makeConverter,
    makeSpriteTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

// code / blocks は locale ごとに持てる（courses.js の localizeCode）ので、UI の 3 つの locale で確かめる
const LOCALES = ['ja', 'ja-Hira', 'en'];

const allSteps = () =>
    COURSES.flatMap((course) =>
        course.lessons.flatMap((lesson) =>
            lesson.challenges.flatMap((challenge) =>
                challenge.steps.filter((step) => step.blocks).map((step) => ({ challenge, step })),
            ),
        ),
    );

describe('rubyToBlocksXml', () => {
    test('converts a hat block with a stack into Blockly XML', async () => {
        const { xml, errors } = await rubyToBlocksXml(null, null, 'when_clicked do\n  say("こんにちは！", 2)\nend\n');
        expect(errors).toEqual([]);
        expect(xml).toMatch(/<block id="[^"]+" type="event_whenthisspriteclicked">/);
        expect(xml).toContain('type="looks_sayforsecs"');
        expect(xml).toContain('<field name="TEXT">こんにちは！</field>');
        expect(xml).toContain('<field name="NUM">2</field>');
    });

    // 「ことばを予想する AI」（#2108）: ヒントの Ruby は作品にある定義ブロックを名前だけで呼ぶ
    test('draws a call of a procedure of the project without drawing its definition', async () => {
        const code = 'when_clicked do\n  文をつくる\n  say(@文)\nend\n';
        const failed = await rubyToBlocksXml(null, null, code);
        expect(failed.xml).toBeNull();
        const { xml, errors } = await rubyToBlocksXml(null, null, code, null, {
            version: '2',
            procedures: ['文をつくる', '学習する'],
        });
        expect(errors).toEqual([]);
        expect(xml).toContain('type="procedures_call"');
        expect(xml).toContain('proccode="文をつくる"');
        expect(xml).not.toContain('procedures_definition');
        expect(xml).not.toContain('学習する');
        // 作品の target の定義ブロックからも名前を取る
        const target = {
            blocks: {
                _blocks: {
                    p: { opcode: 'procedures_prototype', mutation: { proccode: '文をつくる' } },
                    q: { opcode: 'procedures_prototype', mutation: { proccode: 'with arg %s' } },
                    // 空白のある名前（Ruby の名前にできない）は足さない（足すと変換ごと失敗する）
                    r: { opcode: 'procedures_prototype', mutation: { proccode: 'my block' } },
                },
            },
        };
        const fromTarget = await rubyToBlocksXml(null, target, code);
        expect(fromTarget.errors).toEqual([]);
        expect(fromTarget.xml).toContain('proccode="文をつくる"');
    });

    // 3-3 の「Ruby で読む」（#2110）: 定義の中で作品にある別の定義ブロックを呼んでも、ヒントの定義そのものは描く
    test('draws the definition of the hint even when it calls other procedures of the project', async () => {
        const code = 'without_screen_refresh def 文をつくる\n  @文 = ""\n  こうほを集める\nend\n';
        const { xml, errors } = await rubyToBlocksXml(null, null, code, null, {
            version: '2',
            procedures: ['こうほを集める', '文をつくる'],
        });
        expect(errors).toEqual([]);
        expect(xml.match(/type="procedures_definition"/g)).toHaveLength(1);
        expect(xml).toContain('proccode="文をつくる"');
        expect(xml).toContain('type="procedures_call"');
        expect(xml).toContain('proccode="こうほを集める"');
        expect(xml).toContain('type="data_setvariableto"');
    });

    test('a single block without a hat is also a script', async () => {
        const { xml } = await rubyToBlocksXml(null, null, 'next_costume\n');
        expect(xml).toMatch(/^<xml[^>]*><block id="[^"]+" type="looks_nextcostume"><\/block><\/xml>$/);
    });

    test('self.y += -10 becomes "change y by -10" (challenge 2 duplicates the up script with -10)', async () => {
        const { xml, errors } = await rubyToBlocksXml(null, null, 'self.y += -10\n');
        expect(errors).toEqual([]);
        expect(xml).toContain('type="motion_changeyby"');
        expect(xml).toContain('<field name="NUM">-10</field>');
    });

    test('"3.times" without a block draws an empty "repeat 3" C block (challenge 4 hint)', async () => {
        // `3.times do ... end` は中身が無いと変換できないので、ヒントは中身の無い `3.times` で描く
        const { xml, errors } = await rubyToBlocksXml(null, null, '3.times\n');
        expect(errors).toEqual([]);
        expect(xml).toMatch(/<block id="[^"]+" type="control_repeat">/);
        expect(xml).toContain('<field name="NUM">3</field>');
    });

    test('draws sound and backdrop blocks even when the project does not have the asset yet', async () => {
        // ヒントは「Owl の音を鳴らす」のように、これから足すものを描く。作品にその音・背景が
        // 無くてもエラーにしない（code を入れるときの変換は従来どおり確かめる）
        const target = { id: 't', isStage: false, getSounds: () => [{ name: 'Meow' }], getCostumes: () => [] };
        const vm = { runtime: { getTargetForStage: () => ({ getCostumes: () => [{ name: 'backdrop1' }] }) } };
        const sound = await rubyToBlocksXml(vm, target, 'play("Owl")\n');
        expect(sound.errors).toEqual([]);
        expect(sound.xml).toContain('type="sound_play"');
        expect(sound.xml).toContain('<field name="SOUND_MENU">Owl</field>');
        const backdrop = await rubyToBlocksXml(vm, target, 'switch_backdrop("Arctic")\n');
        expect(backdrop.errors).toEqual([]);
        expect(backdrop.xml).toContain('type="looks_switchbackdropto"');
        expect(backdrop.xml).toContain('<field name="BACKDROP">Arctic</field>');
    });

    test('with validateAssets: true, a sound the project does not have is an error (checked before inserting)', async () => {
        const target = { id: 't', isStage: false, getSounds: () => [{ name: 'Meow' }], getCostumes: () => [] };
        const { xml, errors } = await rubyToBlocksXml(null, target, 'play("Owl")\n', null, {
            version: '2',
            validateAssets: true,
        });
        expect(xml).toBeNull();
        expect(errors).toHaveLength(1);
        expect(errors[0].text).toContain('Owl');
    });

    test('returns errors instead of xml for Ruby that does not parse', async () => {
        const { xml, errors } = await rubyToBlocksXml(null, null, 'when_clicked do\n');
        expect(xml).toBeNull();
        expect(errors.length).toBeGreaterThan(0);
    });

    test('"if false" draws "if <  > then else" with an empty hole (challenge 5 hint)', async () => {
        // ブロック → Ruby は空の穴を `if false` と書くので、Ruby → ブロックでも条件の穴の `false` は空の穴になる
        const { xml, errors } = await rubyToBlocksXml(null, null, 'if false\nelse\nend\n');
        expect(errors).toEqual([]);
        expect(xml).toMatch(/^<xml[^>]*><block id="[^"]+" type="control_if_else"><\/block><\/xml>$/);
    });

    test('a condition that is not the false literal stays in the hole', async () => {
        const { xml } = await rubyToBlocksXml(null, null, 'if 0 < 1\nend\n');
        expect(xml).toContain('<value name="CONDITION"><block id=');
        expect(xml).toContain('type="operator_lt"');
        const touching = await rubyToBlocksXml(null, null, 'if touching?("_mouse_")\nend\n');
        expect(touching.xml).toContain('type="sensing_touchingobject"');
    });

    test('"timer.value + text" draws one join block (challenge 6 hint)', async () => {
        const { xml, errors } = await rubyToBlocksXml(null, null, 'timer.value + "秒でした"\n');
        expect(errors).toEqual([]);
        expect(xml.match(/type="operator_join"/g)).toHaveLength(1);
        expect(xml).toContain('type="sensing_timer"');
        expect(xml).toContain('<field name="TEXT">秒でした</field>');
    });

    test('a Japanese global variable name draws the stage variable blocks (challenge 8 hints)', async () => {
        const set = await rubyToBlocksXml(null, null, '$回数 = 0\n');
        expect(set.errors).toEqual([]);
        expect(set.xml).toContain('type="data_setvariableto"');
        expect(set.xml).toMatch(/<field name="VARIABLE" id="[^"]+" variabletype="">回数<\/field>/);
        const change = await rubyToBlocksXml(null, null, '$回数 += 1\n');
        expect(change.xml).toContain('type="data_changevariableby"');
        expect(change.xml).toContain('>回数</field>');
    });

    test('every hint block in the courses converts to blocks', async () => {
        const steps = allSteps();
        expect(steps.length).toBeGreaterThan(0);
        for (const { challenge, step } of steps) {
            for (const locale of LOCALES) {
                const blocks = localizeCode(step.blocks, locale);
                // 作品に最初からある定義ブロック（setup.code の def）は、ヒントの Ruby から呼べる
                const procedures = procedureNamesInCode(
                    localizeCode(challenge.setup && challenge.setup.code, locale),
                );
                const { xml, errors } = await rubyToBlocksXml(null, null, blocks, null, { version: '2', procedures });
                expect({ id: challenge.id, locale, blocks, errors }).toEqual({
                    id: challenge.id,
                    locale,
                    blocks,
                    errors: [],
                });
                expect(xml).toMatch(/<block /);
            }
        }
    });

    test('every challenge code converts to blocks', async () => {
        const challenges = COURSES.flatMap(courseLessons)
            .flatMap((l) => l.challenges)
            .filter((c) => c.code);
        expect(challenges.length).toBeGreaterThan(0);
        for (const challenge of challenges) {
            for (const locale of LOCALES) {
                const { errors } = await rubyToBlocksXml(null, null, localizeCode(challenge.code, locale));
                expect({ id: challenge.id, locale, errors }).toEqual({ id: challenge.id, locale, errors: [] });
            }
        }
    });

    // 始めのプログラム（setup）は、変換できないと注意を出すだけで、ブロックの無い作品で始まってしまう
    // （challenge-start.js の insertCode）。答えの code が無いチャレンジ（0-7 タブをめぐろう・#3288）もここで確かめる
    test('every starting program (setup.code / stageCode / spriteCodes) converts to blocks', async () => {
        // レッスン 0 のような warmup は course.lessons に入らないので、courseLessons で見る
        const lessons = COURSES.flatMap(courseLessons);
        const entries = lessons
            .flatMap((l) => l.challenges)
            .flatMap((c) => {
                const setup = c.setup || {};
                return [
                    { id: c.id, code: setup.code },
                    { id: c.id, code: setup.stageCode },
                    ...(setup.spriteCodes || []).map((entry) => ({ id: c.id, code: entry.code })),
                ].filter((entry) => entry.code);
            });
        expect(entries.map((e) => e.id)).toContain('blocks-l0-tabs');
        for (const { id, code } of entries) {
            for (const locale of LOCALES) {
                const { errors } = await rubyToBlocksXml(null, null, localizeCode(code, locale));
                expect({ id, locale, errors }).toEqual({ id, locale, errors: [] });
            }
        }
    });

    test('every program for another sprite (spriteCodes) converts to blocks (challenge 9 penguin)', async () => {
        const entries = COURSES.flatMap(courseLessons)
            .flatMap((l) => l.challenges)
            .flatMap((c) => c.spriteCodes.map((entry) => ({ id: c.id, ...entry })));
        expect(entries.map((e) => e.sprite)).toContain('Penguin');
        for (const { id, sprite, code } of entries) {
            for (const locale of LOCALES) {
                const { errors } = await rubyToBlocksXml(null, null, localizeCode(code, locale));
                expect({ id, sprite, locale, errors }).toEqual({ id, sprite, locale, errors: [] });
            }
        }
    });

    // 「ことばを予想する AI」の「文をつくる」は、文に文字を「(文) と (文字)」（operator_join）でつなぐ。書き出し（答え・変数
    // 「書き出し」）から始める 4-3・レッスン 5 で、`@文 = answer` のあとの `@文 = @文 + @文字` が数の足し算
    // （operator_add）になり、ロボットが「0」と言っていた（#3614）。始めの作品・答え・ヒントの絵のどれでも足し算にしない
    test('"make a sentence" of the AI that predicts words joins the letters, not adds them (#3614)', async () => {
        const MAKE = { ja: '文をつくる', 'ja-Hira': 'ぶんをつくる', en: 'make_sentence' };
        const course = COURSES.find((c) => c.id === 'kotoba-yosou-ai');
        const entries = course.lessons
            .flatMap((l) => l.challenges)
            .flatMap((c) => [
                { id: c.id, what: 'code', code: c.code, setupCode: c.setup && c.setup.code },
                { id: c.id, what: 'setup', code: c.setup && c.setup.code, setupCode: c.setup && c.setup.code },
                ...c.steps
                    .filter((step) => step.blocks)
                    .map((step, i) => ({
                        id: c.id,
                        what: `step ${i + 1}`,
                        code: step.blocks,
                        setupCode: c.setup && c.setup.code,
                    })),
            ])
            .filter((entry) => entry.code);
        const checked = [];
        for (const { id, what, code, setupCode } of entries) {
            for (const locale of LOCALES) {
                const ruby = localizeCode(code, locale);
                if (!ruby.includes(`def ${MAKE[locale]}`)) continue;
                const procedures = procedureNamesInCode(localizeCode(setupCode, locale));
                const { xml } = await rubyToBlocksXml(null, null, ruby, null, { version: '2', procedures });
                const doc = new DOMParser().parseFromString(xml, 'text/xml');
                const definition = [...doc.querySelectorAll('block[type="procedures_definition"]')].find(
                    (block) => block.querySelector('mutation').getAttribute('proccode') === MAKE[locale],
                );
                const body = [...definition.children].find((child) => child.tagName === 'next');
                const opcodes = body
                    ? [...body.querySelectorAll('block')].map((block) => block.getAttribute('type'))
                    : [];
                const fromStart = /@\S+ = (answer|@\S+)\n/.test(
                    ruby.split(`def ${MAKE[locale]}`)[1].split('\nend\n')[0],
                );
                expect({ id, what, locale, add: opcodes.includes('operator_add') }).toEqual({
                    id,
                    what,
                    locale,
                    add: false,
                });
                checked.push({ id, locale, join: opcodes.includes('operator_join'), fromStart });
            }
        }
        // 書き出しから作る 4-3・レッスン 5 の「文をつくる」も確かめ、つなぐブロックがある
        const fromStart = checked.filter((entry) => entry.fromStart);
        expect(new Set(fromStart.map((entry) => entry.id))).toEqual(
            new Set(['lm-l4-continue', 'lm-l5-measure', 'lm-l5-reply', 'lm-l5-mine', 'lm-l5-review']),
        );
        expect(fromStart.filter((entry) => !entry.join)).toEqual([]);
    });

    // パレットに「( ) と ( )」（operator_join）があり「( ) + ( )」（operator_add）が無いチャレンジでは、ヒントの絵に足し算を
    // 描かない（絵と文とパレットが食いちがう）。「ことばを予想する AI」3-3・4-1 のヒントの途中の形（`@文 = @文 + @文字`
    // だけ）は、文字と分かる値が前に無いので足し算で描かれていた（#3633）。前提の Ruby（`given`）で型を伝える
    test('a hint picture draws no number + where the palette has only the join (#3633)', async () => {
        const entries = COURSES.flatMap((course) => course.lessons)
            .flatMap((lesson) => lesson.challenges)
            .filter((c) => {
                const operators = c.allowedBlocks && c.allowedBlocks.operators;
                return (
                    Array.isArray(operators) &&
                    operators.includes('operator_join') &&
                    !operators.includes('operator_add')
                );
            })
            .flatMap((c) =>
                c.steps
                    .map((step, i) => ({ challenge: c, step, what: `step ${i + 1}` }))
                    .filter(({ step }) => step.blocks),
            );
        const drawn = [];
        for (const { challenge, step, what } of entries) {
            for (const locale of LOCALES) {
                const setupCode = localizeCode(challenge.setup && challenge.setup.code, locale);
                const { xml, errors } = await rubyToBlocksXml(null, null, localizeCode(step.blocks, locale), null, {
                    version: '2',
                    procedures: procedureNamesInCode(setupCode),
                    given: localizeCode(step.given, locale),
                });
                expect({ id: challenge.id, what, locale, errors }).toEqual({
                    id: challenge.id,
                    what,
                    locale,
                    errors: [],
                });
                expect({ id: challenge.id, what, locale, add: xml.includes('type="operator_add"') }).toEqual({
                    id: challenge.id,
                    what,
                    locale,
                    add: false,
                });
                drawn.push({ id: challenge.id, what, locale, join: xml.includes('type="operator_join"') });
            }
        }
        // 3-3 のヒント 2・3 枚め、4-1 のヒント 3 枚め、5-2 のヒント 2・3 枚めは「( ) と ( )」で描く
        const joined = (id, what) => drawn.filter((d) => d.id === id && d.what === what).every((d) => d.join);
        expect([
            joined('lm-l3-make', 'step 2'),
            joined('lm-l3-make', 'step 3'),
            joined('lm-l4-two', 'step 3'),
            joined('lm-l5-reply', 'step 2'),
            joined('lm-l5-reply', 'step 3'),
        ]).toEqual([true, true, true, true, true]);
    });

    // 「ことばを予想する AI」5-2 の答えのプログラムと、5-3・5-4 の始めの状態の b キーのスクリプトは、質問と返事を
    // 「(質問) と (答え)」でつないで教科書に足す。`@質問 = answer` のあとの `@質問 + answer` は数の足し算に変換され、
    // 教科書に「0」が足されていた（#3621）
    test('the b key of the AI that predicts words joins the question and the reply (#3621)', async () => {
        const all = COURSES.flatMap((course) => course.lessons).flatMap((lesson) => lesson.challenges);
        const byId = (id) => all.find((c) => c.id === id);
        const codes = [
            { id: 'lm-l5-reply', what: 'code', code: byId('lm-l5-reply').code },
            { id: 'lm-l5-mine', what: 'setup', code: byId('lm-l5-mine').setup.code },
            { id: 'lm-l5-review', what: 'setup', code: byId('lm-l5-review').setup.code },
        ];
        for (const { id, what, code } of codes) {
            for (const locale of LOCALES) {
                const ruby = localizeCode(code, locale);
                const bKey = ruby.slice(ruby.indexOf('when_key_pressed("b") do'));
                const script = bKey.slice(0, bKey.indexOf('\nend\n') + 5);
                const { xml, errors } = await rubyToBlocksXml(null, null, script, null, {
                    version: '2',
                    procedures: procedureNamesInCode(ruby),
                });
                expect({ id, what, locale, errors, add: xml && xml.includes('type="operator_add"') }).toEqual({
                    id,
                    what,
                    locale,
                    errors: [],
                    add: false,
                });
                expect({ id, what, locale, push: /data_addtolist[\s\S]*operator_join/.test(xml) }).toEqual({
                    id,
                    what,
                    locale,
                    push: true,
                });
            }
        }
    });

    // en の 5-2 は質問と返事のあいだに空白をはさむ（「Favorite food? Curry.」）。ヒントの絵は「((question) と ( )) と
    // (answer)」で描き、ja / ja-Hira は「(質問) と (答え)」のまま（#4010）
    test('the hint of 5-2 of the AI that predicts words puts a space between the question and the reply in en (#4010)', async () => {
        const reply = COURSES.flatMap((course) => course.lessons)
            .flatMap((lesson) => lesson.challenges)
            .find((c) => c.id === 'lm-l5-reply');
        const step = reply.steps[1];
        const joins = {};
        for (const locale of LOCALES) {
            const { xml, errors } = await rubyToBlocksXml(null, null, localizeCode(step.blocks, locale), null, {
                version: '2',
                procedures: procedureNamesInCode(localizeCode(reply.setup.code, locale)),
                given: localizeCode(step.given, locale),
            });
            expect(errors).toEqual([]);
            joins[locale] = {
                joins: (xml.match(/type="operator_join"/g) || []).length,
                space: />\s<\/field>/.test(xml),
            };
        }
        expect(joins).toEqual({
            ja: { joins: 1, space: false },
            'ja-Hira': { joins: 1, space: false },
            en: { joins: 2, space: true },
        });
    });

    // 生徒が 5-2 でブロックから作った「(質問) と (答え)」は、Ruby タブを開いて戻しても「( ) と ( )」のまま。
    // 「質問」を `answer.to_s` で入れていれば、生成した Ruby に `.to_s` が残り、変換し直しても足し算にならない（#3621）
    test('the join of the b key of the AI that predicts words survives the Ruby tab (#3621)', async () => {
        const reply = COURSES.flatMap((course) => course.lessons)
            .flatMap((lesson) => lesson.challenges)
            .find((c) => c.id === 'lm-l5-reply');
        for (const locale of LOCALES) {
            const ruby = localizeCode(reply.code, locale);
            const bKey = ruby.slice(ruby.indexOf('when_key_pressed("b") do'));
            // 「学習する」（自作ブロック）の呼び出しは定義が無いと変換できないので、push までを往復させる
            const lines = bKey.slice(0, bKey.indexOf('\nend\n')).split('\n');
            const script = [...lines.slice(0, lines.findIndex((line) => line.includes('.push(')) + 1), 'end'].join(
                '\n',
            );
            const { target, runtime } = makeSpriteTarget();
            setupRubyGenerator();
            const converter = makeConverter(target, runtime, { version: 2 });
            const back = await rubyToBlocksToRuby(converter, target, script);
            const opcodes = Object.values(target.blocks._blocks).map((block) => block.opcode);
            expect({ locale, back, add: opcodes.includes('operator_add') }).toEqual({
                locale,
                back: script,
                add: false,
            });
        }
    });

    // ヒントの絵の前提の Ruby（`given`）は、型を伝えるだけで絵には描かない
    test('the given Ruby tells the type of a variable without being drawn (#3633)', async () => {
        const code = 'until @こうほ.length == 0\n  @文 = @文 + @文字\nend\n';
        const without = await rubyToBlocksXml(null, null, code);
        expect(without.xml).toContain('type="operator_add"');
        const { xml, errors } = await rubyToBlocksXml(null, null, code, null, {
            version: '2',
            given: '@文 = ""\n@文字 = ""\n',
        });
        expect(errors).toEqual([]);
        expect(xml).toContain('type="operator_join"');
        expect(xml).not.toContain('type="operator_add"');
        expect(xml).not.toContain('procedures_definition');
        expect(xml).not.toContain('<field name="VALUE"></field>');
        // 描くのは、くり返しの 1 つだけ（前提の「文 を "" にする」は描かない）
        expect(xml.match(/type="data_setvariableto"/g)).toHaveLength(1);
        expect(xml.match(/type="control_repeat_until"/g)).toHaveLength(1);
    });

    test('a Japanese list name draws the list blocks (challenge 11 hints)', async () => {
        const clear = await rubyToBlocksXml(null, null, '$トーク.clear\n');
        expect(clear.errors).toEqual([]);
        expect(clear.xml).toContain('type="data_deletealloflist"');
        expect(clear.xml).toMatch(/<field name="LIST" id="[^"]+" variabletype="list">トーク<\/field>/);
        const push = await rubyToBlocksXml(null, null, '$トーク.push(answer)\n');
        expect(push.xml).toContain('type="data_addtolist"');
        expect(push.xml).toContain('type="sensing_answer"');
    });

    test('the Text to Speech block converts without the extension loaded (challenge 10 hint)', async () => {
        const { xml, errors } = await rubyToBlocksXml(null, null, 'text2speech.speak("ボタンが押されました")\n');
        expect(errors).toEqual([]);
        expect(xml).toContain('type="text2speech_speakAndWait"');
        expect(xml).toContain('>ボタンが押されました</field>');
    });
});
