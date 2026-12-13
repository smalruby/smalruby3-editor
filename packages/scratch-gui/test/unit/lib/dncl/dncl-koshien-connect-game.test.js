// === Smalruby: This file is Smalruby-specific (the koshien connect HAT from the Japanese, #2728) ===
import VM from '@smalruby/scratch-vm';
import { japaneseScriptsToStart, koshienGameToRestart } from '../../../../src/containers/ruby-tab/dncl-green-flag';
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { targetCodeToBlocks } from '../../../../src/lib/ruby-to-blocks-converter';

if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const BEFORE_MESSAGE = '「ゲームに接続する」より前に命令は書けません。「ゲームに接続する」を 1 行目に書いてください';
const PLACE_MESSAGE = '「ゲームに接続する」は、プログラムの 1 行目に 1 回だけ書いてください';

/**
 * The Japanese line of each Ruby line.
 * @param {object} result - The result of `dnclToRuby`.
 * @returns {Array<number>} The Japanese lines.
 */
const jaLinesOf = (result) =>
    result.ruby.split('\n').map((_, index) => result.sourceMap.rubyLineToDnclLine(index + 1));

describe('dnclToRuby: the koshien connect HAT (#2728)', () => {
    test('the lines below `ゲームに接続する` go into the connect HAT', () => {
        const result = dnclToRuby(
            ['ゲームに接続する("player1")', 'まわり = 1', 'もし まわり > 0 ならば:', '    表示する(まわり)'].join(
                '\n',
            ),
        );
        expect(result.errors).toEqual([]);
        expect(result.ruby).toBe(
            [
                'koshien.when_connect_game(name: "player1") do',
                '  @まわり = 1',
                '  if @まわり > 0',
                '    console.puts(@まわり)',
                '  end',
                'end',
            ].join('\n'),
        );
    });

    test('each Ruby line keeps the Japanese line it is made from', () => {
        const ja = ['ゲームに接続する("player1")', 'a = 1', 'a < 3 の間繰り返す:', '    a = a + 1'].join('\n');
        const result = dnclToRuby(ja);
        expect(jaLinesOf(result)).toEqual([1, 2, 3, 4, 4, 4]);
        expect(result.sourceMap.dnclLineToRubyLine(1)).toBe(1);
        expect(result.sourceMap.dnclLineToRubyLine(2)).toBe(2);
        expect(result.sourceMap.dnclLineToRubyLine(4)).toBe(4);
    });

    test('blank lines at the end stay after the HAT', () => {
        const result = dnclToRuby('ゲームに接続する("player1")\na = 1\n\n');
        expect(result.ruby).toBe('koshien.when_connect_game(name: "player1") do\n  @a = 1\nend\n\n');
        expect(jaLinesOf(result)).toEqual([1, 2, 2, 3, 4]);
    });

    test('only the connect line makes an empty HAT', () => {
        expect(dnclToRuby('ゲームに接続する("player1")').ruby).toBe(
            'koshien.when_connect_game(name: "player1") do\nend',
        );
    });

    test('the name may be a value other than a string', () => {
        expect(dnclToRuby('ゲームに接続する(名前)').ruby).toBe('koshien.when_connect_game(name: @名前) do\nend');
    });

    test('the comment at the end of the connect line stays on the HAT line', () => {
        expect(dnclToRuby('ゲームに接続する("player1")  # はじめ\na = 1').ruby).toBe(
            'koshien.when_connect_game(name: "player1") do # はじめ\n  @a = 1\nend',
        );
    });

    test('comments (the sentences of the problem settings) may come before it', () => {
        const ja = ['# すべての配列の添字は 1 から始まる。', '', 'ゲームに接続する("player1")', 'a = 1'].join('\n');
        const result = dnclToRuby(ja);
        expect(result.errors).toEqual([]);
        expect(result.ruby).toBe(
            [
                '# すべての配列の添字は 1 から始まる。',
                '',
                'koshien.when_connect_game(name: "player1") do',
                '  @a = 1',
                'end',
            ].join('\n'),
        );
        expect(jaLinesOf(result)).toEqual([1, 2, 3, 4, 4]);
    });

    test('a function defined after it goes after the HAT, and its calls stay in the HAT', () => {
        const ja = [
            'ゲームに接続する("player1")',
            '一歩進む()',
            '',
            '# 1 歩だけ進む',
            '関数 一歩進む():',
            '    表示する("進む")',
            '一歩進む()',
        ].join('\n');
        const result = dnclToRuby(ja);
        expect(result.errors).toEqual([]);
        expect(result.ruby).toBe(
            [
                'koshien.when_connect_game(name: "player1") do',
                '  一歩進む()',
                '',
                '  一歩進む()',
                'end',
                '# 1 歩だけ進む',
                'def 一歩進む()',
                '  console.puts("進む")',
                'end',
            ].join('\n'),
        );
        expect(jaLinesOf(result)).toEqual([1, 2, 3, 7, 7, 4, 5, 6, 6]);
    });

    test('the comment lines after the last statement go after the HAT (#2751)', () => {
        const ja = ['ゲームに接続する("player1")', 'a = 1', '# あとのコメント'].join('\n');
        const result = dnclToRuby(ja);
        expect(result.errors).toEqual([]);
        expect(result.ruby).toBe(
            ['koshien.when_connect_game(name: "player1") do', '  @a = 1', 'end', '# あとのコメント'].join('\n'),
        );
        expect(jaLinesOf(result)).toEqual([1, 2, 2, 3]);
    });

    test('the blank lines and the comment lines at the end stay in their order after the HAT (#2751)', () => {
        const ja = ['ゲームに接続する("player1")', 'a = 1', '', '# あと 1', '# あと 2', ''].join('\n');
        expect(dnclToRuby(ja).ruby).toBe(
            ['koshien.when_connect_game(name: "player1") do', '  @a = 1', 'end', '', '# あと 1', '# あと 2', ''].join(
                '\n',
            ),
        );
    });

    test('a comment line between the statements stays in the HAT (#2751)', () => {
        expect(dnclToRuby(['ゲームに接続する("player1")', '# a に 1', 'a = 1', '# おわり'].join('\n')).ruby).toBe(
            ['koshien.when_connect_game(name: "player1") do', '  # a に 1', '  @a = 1', 'end', '# おわり'].join('\n'),
        );
    });

    test('a comment line at the end of a block in the HAT stays in the block (#2751)', () => {
        const ja = ['ゲームに接続する("player1")', 'もし 真 ならば:', '    a = 1', '    # おわり'].join('\n');
        expect(dnclToRuby(ja).ruby).toBe(
            [
                'koshien.when_connect_game(name: "player1") do',
                '  if true',
                '    @a = 1',
                '    # おわり',
                '  end',
                'end',
            ].join('\n'),
        );
    });

    test('a comment line after the last statement and before a function goes after the HAT (#2751)', () => {
        const ja = [
            'ゲームに接続する("player1")',
            '一歩進む()',
            '# あと',
            '',
            '# 1 歩だけ進む',
            '関数 一歩進む():',
            '    表示する("進む")',
        ].join('\n');
        expect(dnclToRuby(ja).ruby).toBe(
            [
                'koshien.when_connect_game(name: "player1") do',
                '  一歩進む()',
                'end',
                '# あと',
                '',
                '# 1 歩だけ進む',
                'def 一歩進む()',
                '  console.puts("進む")',
                'end',
            ].join('\n'),
        );
    });

    test('with only comment lines below it the HAT is empty and the comments follow it (#2751)', () => {
        expect(dnclToRuby('ゲームに接続する("player1")\n# まだ書いていない').ruby).toBe(
            'koshien.when_connect_game(name: "player1") do\nend\n# まだ書いていない',
        );
    });

    test('a call of a function whose name starts with `def` stays in the HAT', () => {
        const ja = ['関数 def処理():', '    表示する(1)', 'ゲームに接続する("player1")', 'def処理()', 'a = 1'].join(
            '\n',
        );
        expect(dnclToRuby(ja).ruby).toBe(
            [
                'def def処理()',
                '  console.puts(1)',
                'end',
                'koshien.when_connect_game(name: "player1") do',
                '  def処理()',
                '  @a = 1',
                'end',
            ].join('\n'),
        );
    });

    test('a function may be defined before it', () => {
        const ja = ['関数 一歩進む():', '    表示する("進む")', 'ゲームに接続する("player1")', '一歩進む()'].join(
            '\n',
        );
        const result = dnclToRuby(ja);
        expect(result.errors).toEqual([]);
        expect(result.ruby).toBe(
            [
                'def 一歩進む()',
                '  console.puts("進む")',
                'end',
                'koshien.when_connect_game(name: "player1") do',
                '  一歩進む()',
                'end',
            ].join('\n'),
        );
    });

    test('a statement before it is an error on its line', () => {
        const result = dnclToRuby(['a = 1', 'ゲームに接続する("player1")', 'b = 2'].join('\n'));
        expect(result.ruby).toBeNull();
        expect(result.sourceMap).toBeNull();
        expect(result.errors).toEqual([{ line: 1, column: 1, message: BEFORE_MESSAGE }]);
    });

    test('every statement before it is told', () => {
        const ja = ['a = 1', 'もし a > 0 ならば:', '    表示する(a)', 'ゲームに接続する("player1")'].join('\n');
        expect(dnclToRuby(ja).errors).toEqual([
            { line: 1, column: 1, message: BEFORE_MESSAGE },
            { line: 2, column: 1, message: BEFORE_MESSAGE },
        ]);
    });

    test('in a block it is an error', () => {
        const ja = ['a = 0', 'a < 3 の間繰り返す:', '    ゲームに接続する("player1")'].join('\n');
        const result = dnclToRuby(ja);
        expect(result.ruby).toBeNull();
        expect(result.errors).toEqual([{ line: 3, column: 1, message: PLACE_MESSAGE }]);
    });

    test('a line that cannot be read does not make it an unknown function', () => {
        const ja = ['ゲームに接続する("player1")', 'a が 3 より小さい間繰り返す:', '    a = a + 1'].join('\n');
        const { errors } = dnclToRuby(ja);
        expect(errors.length).toBeGreaterThan(0);
        expect(errors.filter((error) => error.name === 'ゲームに接続する')).toEqual([]);
    });

    test('a second one is an error', () => {
        const ja = ['ゲームに接続する("player1")', 'ゲームに接続する("player2")'].join('\n');
        expect(dnclToRuby(ja).errors).toEqual([{ line: 2, column: 1, message: PLACE_MESSAGE }]);
    });

    test('as a value it is an error', () => {
        const ja = ['ゲームに接続する("player1")', 'a = ゲームに接続する("player2")'].join('\n');
        expect(dnclToRuby(ja).errors).toEqual([{ line: 2, column: 1, message: PLACE_MESSAGE }]);
    });

    test('the number of its arguments is checked', () => {
        const result = dnclToRuby('ゲームに接続する()');
        expect(result.ruby).toBeNull();
        expect(result.errors).toHaveLength(1);
    });

    test('a program without it is not changed', () => {
        expect(dnclToRuby('a = 1\n表示する(a)').ruby).toBe('@a = 1\nconsole.puts(@a)');
    });
});

describe('the koshien connect HAT made from the Japanese, as blocks (#2728)', () => {
    let vm;

    afterEach(() => {
        if (vm) {
            vm.stopAll();
            vm.runtime.quit();
            vm = null;
        }
    });

    const costume = {
        name: 'costume1',
        assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
        md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
        dataFormat: 'svg',
        rotationCenterX: 0,
        rotationCenterY: 0,
    };
    const targetJson = (isStage, name) => ({
        isStage,
        name,
        variables: {},
        lists: {},
        broadcasts: {},
        blocks: {},
        comments: {},
        costumes: [costume],
        sounds: [],
        currentCostume: 0,
        volume: 100,
        layerOrder: isStage ? 0 : 1,
        ...(isStage
            ? {}
            : { visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' }),
    });

    test('the green flag starts the HAT once, and the Japanese run does not start it again', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        await vm.extensionManager.loadExtensionURL('koshien');
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);

        const { ruby, errors } = dnclToRuby(
            ['ゲームに接続する("player1")', '関数 待つ():', '    a = 1', '待つ()'].join('\n'),
        );
        expect(errors).toEqual([]);
        const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version: '2' });
        expect(converter.errors).toEqual([]);
        await converter.apply();

        const { blocks } = sprite;
        const hats = blocks.getScripts().filter((id) => blocks.getBlock(id).opcode === 'koshien_connectGame');
        expect(hats).toHaveLength(1);
        expect(blocks.getBlock(blocks.getBlock(hats[0]).next).opcode).toBe('procedures_call');

        // The Japanese run of the green flag leaves the HAT to the green flag itself.
        expect(japaneseScriptsToStart(blocks, vm.runtime)).toEqual([]);
        vm.runtime.getKoshienMockConfig = () => ({
            mapId: 'meadow',
            side: 1,
            rival: 'stop',
            turnInterval: 0,
            seed: 1,
        });
        vm.greenFlag();
        expect(vm.runtime.threads.filter((thread) => thread.topBlock === hats[0])).toHaveLength(1);
    });

    test('the Japanese run of the green flag starts the game over after making the blocks again', async () => {
        vm = new VM();
        await vm.loadProject({
            targets: [targetJson(true, 'Stage'), targetJson(false, 'Sprite1')],
            monitors: [],
            extensions: [],
            meta: { semver: '3.0.0' },
        });
        await vm.extensionManager.loadExtensionURL('koshien');
        const sprite = vm.runtime.targets.find((t) => t.isOriginal && !t.isStage);
        vm.setEditingTarget(sprite.id);
        vm.runtime.getKoshienMockConfig = () => ({
            mapId: 'meadow',
            side: 1,
            rival: 'stop',
            turnInterval: 0,
            seed: 1,
        });

        const { ruby } = dnclToRuby(['ゲームに接続する("player1")', 'a = 1'].join('\n'));
        const apply = async () => {
            const converter = await targetCodeToBlocks(vm, sprite, ruby, null, { version: '2' });
            expect(converter.errors).toEqual([]);
            await converter.apply();
        };
        const connectHat = () =>
            sprite.blocks.getScripts().find((id) => sprite.blocks.getBlock(id).opcode === 'koshien_connectGame');
        const hatThreads = () =>
            vm.runtime.threads.filter((thread) => thread.topBlock === connectHat() && thread.status !== 4);
        await apply();

        // The green flag starts the HAT first; the Japanese run then makes the blocks again.
        vm.greenFlag();
        expect(hatThreads()).toHaveLength(1);
        expect(koshienGameToRestart(sprite.blocks, vm.runtime)).toBe(false);
        vm.runtime.threads.forEach((thread) => {
            thread.status = 4;
        });
        await apply();
        expect(koshienGameToRestart(sprite.blocks, vm.runtime)).toBe(true);

        vm.runtime.emit('KOSHIEN_RESTART_GAME');
        expect(hatThreads()).toHaveLength(1);
        expect(koshienGameToRestart(sprite.blocks, vm.runtime)).toBe(false);
    });
});
