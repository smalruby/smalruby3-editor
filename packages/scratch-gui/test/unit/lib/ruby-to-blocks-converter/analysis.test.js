/**
 * The analysis stage (`analysis.js`, docs/ruby-editor/converter-stages.md): Ruby -> `Analysis`.
 *
 * The converter reads these tables in place of the pre-passes it had before (how each variable is
 * used, the units of the locals, the calls whose value is used), so the converter and round-trip
 * tests also hold the tables in place. Before the pre-passes were removed, the tables were compared
 * with them for the Ruby of the existing tests, and all agreed.
 */
import dedent from 'dedent';
import fs from 'fs';
import path from 'path';
import { loadPrism } from '../../../../src/lib/prism-parser';
import RubyToBlocksConverter from '../../../../src/lib/ruby-to-blocks-converter';
import { analyze } from '../../../../src/lib/ruby-to-blocks-converter/analysis';
import { forEachNode, nodeTypeName, parentIndexOf } from '../../../../src/lib/ruby-to-blocks-converter/node-walk';

let prism;

beforeAll(async () => {
    prism = await loadPrism();
});

const parse = (source) => prism.parse(source).value;
const analyzeRuby = (source) => analyze(parse(source), { source });

/**
 * The value of a single-quoted JavaScript string (the escapes that the tests use).
 * @param {string} text - The text between the quotes.
 * @returns {string} The value.
 */
const unescapeJs = (text) => text.replace(/\\(.)/g, (_m, c) => ({ n: '\n', t: '\t' })[c] || c);

/**
 * The Ruby of the existing tests: the template literals of the converter and round-trip tests that
 * prism parses without errors.
 * @returns {Array<{file: string, source: string}>} The sources.
 */
const corpus = () => {
    const dirs = [__dirname, path.join(__dirname, '..', 'ruby-roundtrip')];
    const seen = new Set();
    const sources = [];
    dirs.forEach((dir) => {
        fs.readdirSync(dir)
            .filter((file) => file.endsWith('.test.js') && file !== 'analysis.test.js')
            .sort()
            .forEach((file) => {
                const text = fs.readFileSync(path.join(dir, file), 'utf8');
                const add = (source) => {
                    if (!source.trim() || seen.has(source)) return;
                    seen.add(source);
                    sources.push({ file, source });
                };
                for (const match of text.matchAll(/`([^`\\$]*)`/g)) add(dedent(match[1]));
                // One-line strings such as `ruby: 'move(10)'` and `'3.times do\n  say("hi")\nend'`.
                for (const match of text.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) add(unescapeJs(match[1]));
            });
    });
    return sources;
};

describe('RubyToBlocksConverter/Analysis', () => {
    describe('the Ruby of the existing tests', () => {
        const sources = corpus();

        test('has enough Ruby to mean something', () => {
            expect(sources.length).toBeGreaterThan(3000);
        });

        test('is analyzed without an error into a frozen table', () => {
            const failures = [];
            sources.forEach(({ file, source }) => {
                const parsed = prism.parse(source);
                if (parsed.errors.length > 0) return;
                try {
                    const analysis = analyze(parsed.value, { source });
                    if (!Object.isFrozen(analysis) || !Object.isFrozen(analysis.variables.uses)) {
                        failures.push({ file, source, error: 'not frozen' });
                    }
                } catch (e) {
                    failures.push({ file, source, error: e.message });
                }
            });
            expect(failures).toEqual([]);
        });
    });

    describe('variables', () => {
        test('decides `@a.length` before `@a = "abc"` from the whole code', () => {
            const analysis = analyzeRuby(dedent`
                when_flag_clicked do
                  say(@a.length)
                end
                @a = "abc"
                @b = []
                @c = {}
            `);
            expect(analysis.variables.uses['@a']).toEqual({
                list: false,
                arrayLiteral: false,
                scalar: true,
                hash: false,
                string: true,
                notString: false,
                symbol: false,
                notSymbol: true,
            });
            expect(analysis.variables.uses['@b']).toMatchObject({ list: true, arrayLiteral: true });
            expect(analysis.variables.uses['@c'].hash).toBe(true);
            expect(analysis.variables.rubyNames).toEqual(['@a', '@b', '@c']);
            expect(analysis.variables.firstUses['@a'].scalar.line).toBe(4);
        });

        test('tells the variables that only get symbols', () => {
            const { uses } = analyzeRuby(dedent`
                @a = :a
                @b = :a
                @b = 5
                @c = "c"
                @e = :a
                @e += 1
            `).variables;
            const symbolUse = (name) => ({ symbol: uses[name].symbol, notSymbol: uses[name].notSymbol });
            expect(symbolUse('@a')).toEqual({ symbol: true, notSymbol: false });
            expect(symbolUse('@b')).toEqual({ symbol: true, notSymbol: true });
            expect(symbolUse('@c')).toEqual({ symbol: false, notSymbol: true });
            expect(symbolUse('@e')).toEqual({ symbol: true, notSymbol: true });
        });

        test('tells the variables that are set only to the keys or the values of one hash', () => {
            const { hashLists } = analyzeRuby(dedent`
                @a = @h.keys
                @a = @h.keys
                b = $h.values
                @c = @h.keys
                @c = @h.values
                @d = @h.keys
                @d += 1
                @e = [1]
                @e = @h.keys
                f = @h.keys
                3.times { |f| say(f) }
                @g = @h.keys.first
                i = @h.keys
                for i in 1..3
                end
                j = @h.keys
                @k = @h.keys
                @k, l = 1, 2
                def foo(j)
                end
            `).variables;
            expect({ ...hashLists }).toEqual({
                '@a': { hash: '@h', method: 'keys' },
                b: { hash: '$h', method: 'values' },
                '@c': null,
                '@d': null,
                '@e': null,
                f: null,
                '@g': null,
                i: null,
                j: null,
                '@k': null,
                l: null,
            });
        });

        test('keeps `self.s = ...` apart: it sets `@s` only with attr_accessor', () => {
            const { uses, selfSetters } = analyzeRuby('self.s = :a\nself.x = 1\nself.x = :a\nself.x == 1').variables;
            expect({ ...selfSetters }).toEqual({
                s: { symbol: true, notSymbol: false },
                x: { symbol: true, notSymbol: true },
            });
            expect(uses['@x']).toBeUndefined();
        });

        test('keeps the numbers of def initialize of a class apart: each can be the place of a symbol', () => {
            const { uses, initialNumbers } = analyzeRuby(dedent`
                class Sprite1 < ::Smalruby3::Sprite
                  def initialize
                    @a = 2
                    @a = 1
                    @b = -1
                    @c = 1.5
                    @d = "1"
                    @e = 0
                  end

                  def foo
                    @a = :a
                    @e = 3
                  end
                end
            `).variables;
            expect({ ...initialNumbers }).toEqual({ '@a': 2, '@e': 0 });
            expect(uses['@a']).toMatchObject({ scalar: true, notString: true, symbol: true, notSymbol: false });
            ['@b', '@c', '@d', '@e'].forEach((name) => expect(uses[name].notSymbol).toBe(true));
        });

        test('def initialize outside a class is a method like any other', () => {
            const { uses, initialNumbers } = analyzeRuby('def initialize\n  @a = 1\nend').variables;
            expect({ ...initialNumbers }).toEqual({});
            expect(uses['@a'].notSymbol).toBe(true);
        });

        test('counts a block parameter as another value than a symbol, and not as a use of its own', () => {
            const { locals } = analyzeRuby(dedent`
                when_flag_clicked do
                  s = :a
                  3.times do |s|
                    say(s)
                  end
                end
                when_flag_clicked do
                  s = []
                end
                when_flag_clicked do
                  @l.each do |t|
                    say(t)
                  end
                end
                when_flag_clicked do
                  t = []
                end
            `);
            expect(locals.uses[1].s).toMatchObject({ symbol: true, notSymbol: true });
            // `s` is a variable and a list. `t` is only a list: the parameter does not make two kinds of it
            expect(locals.splitNames).toEqual(['s']);
        });

        test('reports one `@a` used as both a variable and a list', () => {
            const analysis = analyzeRuby('@a = []\n@a = 0\n@a.push(1)\n');
            expect(analysis.errors).toHaveLength(1);
            expect(analysis.errors[0]).toMatchObject({
                kind: 'variableAndList',
                name: '@a',
                listLine: 1,
                variableLine: 2,
            });
        });
    });

    describe('locals', () => {
        test('splits a local that the blocks of the script use as different things', () => {
            const analysis = analyzeRuby(dedent`
                when_flag_clicked do
                  a = "x"
                end
                when_clicked do
                  a = []
                end
                def foo
                  b = 1
                end
            `);
            expect(analysis.locals.splitNames).toEqual(['a']);
            expect(analysis.locals.unitOfNode.size).toBe(3);
            const units = Object.keys(analysis.locals.groups).map(Number);
            expect(units.filter((u) => analysis.locals.groups[u] === u && u !== 0)).toHaveLength(1);
        });

        // The scope indexes (the `2` of `_a_2_`), in the order in which the conversion makes them (issue #2092)
        const scopeIndexesOf = (source) => {
            const root = parse(source);
            const { scopeIndexOfDef, scopeIndexOfUnit, unitOfNode, lastScopeIndex } = analyze(root, {
                source,
            }).locals;
            const indexes = [];
            forEachNode(root, {
                enter(node, type) {
                    if (type === 'DefNode') {
                        indexes.push([
                            `def ${node.name}`,
                            scopeIndexOfDef.has(node) ? scopeIndexOfDef.get(node) : null,
                        ]);
                    } else if (unitOfNode.has(node)) {
                        const unit = unitOfNode.get(node);
                        indexes.push([`block ${unit}`, unit in scopeIndexOfUnit ? scopeIndexOfUnit[unit] : null]);
                    }
                },
            });
            return { indexes, lastScopeIndex };
        };

        test('numbers the methods and the blocks that split a local, in the order of the code', () => {
            expect(
                scopeIndexesOf(dedent`
                    when_flag_clicked do
                      a = "x"
                    end
                    def foo
                      b = 1
                    end
                    when_clicked do
                      move(10)
                    end
                    when_key_pressed("space") do
                      a = []
                    end
                    def bar
                      b = 2
                    end
                `),
            ).toEqual({
                indexes: [
                    ['block 1', 2],
                    ['def foo', 3],
                    ['block 3', null],
                    ['block 4', 4],
                    ['def bar', 5],
                ],
                lastScopeIndex: 5,
            });
        });

        test('numbers the methods of a module where a class includes it, and not def initialize', () => {
            expect(
                scopeIndexesOf(dedent`
                    module Greet
                      def hello
                        x = 1
                      end
                    end

                    def top
                      y = 1
                    end

                    class Cat < ::Smalruby3::Sprite
                      include Greet

                      def initialize
                        super
                      end

                      def walk
                        z = 1
                      end
                    end

                    def other.foo
                    end
                `),
            ).toEqual({
                indexes: [
                    ['def hello', 3],
                    ['def top', 2],
                    ['def initialize', null],
                    ['def walk', 4],
                    ['def foo', null],
                ],
                lastScopeIndex: 4,
            });
        });
    });

    describe('procedures', () => {
        test('counts the calls whose value is used, also in a `case` (issue #2014)', async () => {
            const source = dedent`
                def foo(a)
                  return a * 2
                end

                when_flag_clicked do
                  case @x
                  when 1
                    say(foo(1) + foo(2))
                  else
                    say(foo(3))
                  end
                end
            `;
            const analysis = analyzeRuby(source);
            expect(analysis.procedures.valueCallCounts.foo).toBe(3);
            // The converter keeps the table it reads.
            const converter = new RubyToBlocksConverter(null, { version: '2' });
            expect(await converter.targetCodeToBlocks(null, source)).toBe(true);
            expect(converter._context.analysis.procedures.valueCallCounts.foo).toBe(3);
        });

        test('collects the methods made with `def`', () => {
            const analysis = analyzeRuby(dedent`
                def foo(a, b = 1)
                  return a + b
                end

                def bar
                  say("hi")
                end
            `);
            expect(analysis.procedures.definitions.map(({ node, ...d }) => d)).toEqual([
                {
                    name: 'foo',
                    line: 1,
                    onSelf: false,
                    requireds: ['a'],
                    optionals: ['b'],
                    returnsValue: true,
                    hasReturn: true,
                    usesSuper: false,
                },
                {
                    name: 'bar',
                    line: 5,
                    onSelf: false,
                    requireds: [],
                    optionals: [],
                    returnsValue: false,
                    hasReturn: false,
                    usesSuper: false,
                },
            ]);
            analysis.procedures.definitions.forEach((d) => expect(analysis.procedures.ofNode.get(d.node)).toBe(d));
        });

        test('a bare `return` and a `return` in a block are returns of the method', () => {
            const analysis = analyzeRuby(dedent`
                def foo
                  return
                end

                def bar(n)
                  3.times do
                    return n if n > 1
                  end
                end

                def foo_bar
                  def baz
                    return 1
                  end
                end
            `);
            expect(analysis.procedures.definitions.map((d) => [d.name, d.hasReturn, d.returnsValue])).toEqual([
                ['foo', true, false],
                ['bar', true, true],
                ['foo_bar', false, false],
                ['baz', true, true],
            ]);
        });
    });

    describe('classes', () => {
        test('collects what is directly in the body of a class and a module', () => {
            const analysis = analyzeRuby(dedent`
                module Greet
                  def hello
                    say("hello")
                  end
                end

                class Cat < ::Smalruby3::Sprite
                  include Greet
                  attr_accessor :speed
                  attr_reader :name

                  def initialize
                    super
                  end

                  def hello
                    super
                  end
                end
            `);
            const [cat] = analysis.classes.classes;
            expect(cat).toMatchObject({
                name: 'Cat',
                superclass: '::Smalruby3::Sprite',
                line: 7,
                attrs: { speed: 'accessor', name: 'reader' },
                includes: ['Greet'],
                methods: ['initialize', 'hello'],
                hasInitialize: true,
            });
            expect(analysis.classes.modules.map((m) => [m.name, m.methods])).toEqual([['Greet', ['hello']]]);
            expect(analysis.procedures.definitions.filter((d) => d.usesSuper).map((d) => d.name)).toEqual([
                'initialize',
                'hello',
            ]);
        });
    });

    describe('the structure of a class (`class-analysis.js`)', () => {
        const structureOf = (source) => {
            const analysis = analyzeRuby(source);
            const [entry] = analysis.classes.classes;
            expect(analysis.classes.ofNode.get(entry.node)).toBe(entry);
            return entry.structure;
        };

        test('decides the comment, the attributes and the lines left to convert', () => {
            const structure = structureOf(dedent`
                class Cat < ::Smalruby3::Sprite
                  attr_accessor :hp
                  set_x 10
                  set_costumes ["costume1"]
                  include Walk

                  def initialize(a)
                    super(a)
                    @hp = 1
                    @items = [1, 2]
                  end

                  def walk
                    super
                  end

                  when_flag_clicked do
                  end
                end
            `);
            expect(structure.comment).toBe(
                '@ruby:class:<=//Smalruby3/Sprite,name=Cat,x,costumes,attr_accessor=hp,include=Walk',
            );
            expect({ ...structure.classInfo }).toEqual({ x: 10, costumes: ['costume1'], name: 'Cat' });
            expect(structure.attrVariables).toEqual(['hp']);
            expect(structure.includeStatements.map((s) => [s.kind, s.name])).toEqual([['include', 'Walk']]);
            // Every method with super, as before (initialize renames a method of the module named initialize)
            expect(structure.superMethods).toEqual(['initialize', 'walk']);
            expect(structure.bodyStatements.map((s) => nodeTypeName(s))).toEqual(['DefNode', 'CallNode']);
            const [initialize] = structure.initializes;
            expect(initialize.hasSuper).toBe(true);
            expect(initialize.superArgs).toHaveLength(1);
            expect(initialize.attrNames).toEqual(['hp']);
            expect(initialize.statements.map((s) => [s.rubyName, s.value, s.isList])).toEqual([
                ['@hp', 1, false],
                ['@items', [1, 2], true],
            ]);
            expect(Object.isFrozen(structure)).toBe(true);
        });

        test.each([
            ['class Stage < Foo\nend', 'superclassError', 'invalidStageSuperclass'],
            ['class Stage\n  set_x 10\nend', 'setError', 'spriteMethodInStageClass'],
            ['class Sprite1\n  set_current_backdrop "a"\nend', 'setError', 'stageMethodInSpriteClass'],
            ['class Sprite1\n  set_lists []\nend', 'setError', 'setVariablesListsNotSupported'],
            [
                'class Sprite1\n  set_sprite "Cat"\n  set_sounds ["pop"]\nend',
                'assetError',
                'spriteAndCostumesSoundsExclusive',
            ],
            ['class Sprite1\n  set_costumes ["no such costume"]\nend', 'assetError', 'invalidCostumeName'],
        ])('keeps the error of %j to be thrown while converting', (source, key, message) => {
            expect(structureOf(source)[key].message).toBe(message);
        });

        test('keeps the error of each line of def initialize', () => {
            const [initialize] = structureOf(
                'class Stage\n  def initialize\n    @a = 1\n    $b = foo\n    move(1)\n  end\nend',
            ).initializes;
            expect(initialize.statements.map((s) => s.error && s.error.message)).toEqual([
                'wrongVariableScopeInInitialize',
                'invalidInitializeBody',
                'invalidInitializeBody',
            ]);
        });

        test.each([
            ['ClassNode', 'class Sprite1\nend'],
            ['ModuleNode', 'module Walk\nend'],
        ])('a %s that is not in the analysis is an error of the converter', async (type, source) => {
            const converter = new RubyToBlocksConverter(null, { version: '2' });
            await converter.targetCodeToBlocks(null, 'move(10)');
            const [node] = parse(source).statements.body;
            expect(() => converter.visit(node)).toThrow(`the analysis stage has no ${type} here`);
        });

        test('keeps the lines of the body of a module', () => {
            const analysis = analyzeRuby('module Walk\n  def walk\n  end\n  move(1)\nend');
            const [walk] = analysis.classes.modules;
            expect(analysis.classes.ofNode.get(walk.node)).toBe(walk);
            expect(walk.structure.statements.map((s) => nodeTypeName(s))).toEqual(['DefNode', 'CallNode']);
        });
    });

    describe('symbols', () => {
        test('lists every symbol of the code once', () => {
            const analysis = analyzeRuby('@a = :b\nsay(:a)\nsay(:b)\n');
            expect(analysis.symbols).toEqual([':a', ':b']);
        });

        test.each([
            ['@a = :b\nsay(@a)\nsay(:c)\n'],
            ['think(:a, 2)\nputs(:b, :c)\nprint(:d)\np(:e)'],
            ['say(@a == :a)\nsay(:b != @a)\nsay(:c.to_s)'],
            ['case :b\nwhen :a\n  say(:c)\nwhen @a\n  say(1)\nwhen :d\n  say(2)\nend'],
            ['@h = {k: :a}\n@h[:l] = :b\nsay(@h[:m])'],
            ['self.when(:key_pressed, "a") do\n  $a = :a\nend'],
            ['class Sprite1 < ::Smalruby3::Sprite\n  attr_accessor :x\n\n  def foo\n    self.x = :a\n  end\nend'],
        ])('has the symbols that the converter puts in `$_symbols_`, and no other: %j', async (source) => {
            const converter = new RubyToBlocksConverter(null, { version: '2' });
            await converter.targetCodeToBlocks(null, source);
            expect(converter.errors).toEqual([]);
            const collected = [...converter._context.symbols].sort();
            expect(collected.length).toBeGreaterThan(0);
            expect(analyzeRuby(source).symbols).toEqual(collected);
        });
    });

    describe('the table', () => {
        test('is frozen', () => {
            const analysis = analyzeRuby('@a = 1\n');
            expect(Object.isFrozen(analysis)).toBe(true);
            expect(Object.isFrozen(analysis.variables.uses['@a'])).toBe(true);
            expect(() => {
                'use strict';
                analysis.variables.uses['@b'] = {};
            }).toThrow();
            expect(analysis.locals.unitOfNode.set).toBeUndefined();
        });
    });
});

describe('forEachNode', () => {
    test('visits every node once, a node before its children and in the order of the source', () => {
        const root = parse(dedent`
            case @x
            when foo(1)
              say(bar(2))
            else
              say(baz(3))
            end
        `);
        const entered = [];
        const left = [];
        forEachNode(root, {
            enter: (node, type) => {
                if (type === 'CallNode') entered.push(String(node.name));
            },
            leave: (node, type) => {
                if (type === 'CallNode') left.push(String(node.name));
            },
        });
        expect(entered).toEqual(['foo', 'say', 'bar', 'say', 'baz']);
        expect(left).toEqual(['foo', 'bar', 'say', 'baz', 'say']);
    });

    test('finds the type name of a node once for each class', () => {
        const root = parse('say(1)\nsay(2)\n');
        const calls = root.statements.body;
        expect(nodeTypeName(calls[0])).toBe('CallNode');
        expect(nodeTypeName(calls[1])).toBe('CallNode');
        expect(nodeTypeName({})).toBeNull();
    });
});

describe('parentIndexOf', () => {
    test('has the parent of every node but the root, in the order of the walk', () => {
        const root = parse(dedent`
            case @x
            when foo(1)
              say(bar(2))
            end
        `);
        const parents = parentIndexOf(root);
        const walked = [];
        forEachNode(root, {
            enter: (node, _type, parent) => {
                if (parent) walked.push([node, parent]);
            },
        });
        expect(parents.has(root)).toBe(false);
        expect([...parents.entries()]).toEqual(walked);
        const bar = walked.map(([node]) => node).find((node) => node.name === 'bar');
        const chain = [];
        for (let node = bar; node; node = parents.get(node)) chain.push(nodeTypeName(node));
        expect(chain).toEqual([
            'CallNode',
            'ArgumentsNode',
            'CallNode',
            'StatementsNode',
            'WhenNode',
            'CaseNode',
            'StatementsNode',
            'ProgramNode',
        ]);
    });
});
