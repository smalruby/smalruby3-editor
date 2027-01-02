import RubyGenerator from '../../../../src/lib/ruby-generator';

describe('RubyGenerator/SmalrubyRuby', () => {
    beforeEach(() => {
        RubyGenerator.getFieldValue = (block, name) => {
            if (block.fields && block.fields[name]) {
                return block.fields[name].value;
            }
            return '';
        };
        RubyGenerator.getBlock = () => null;
        RubyGenerator._smalrubyLastMethodExpr = null;
        RubyGenerator.requires_ = {};
        RubyGenerator.definitions_ = {};
        RubyGenerator.prepares_ = {};
    });

    describe('stringMethod', () => {
        test('should generate reverse as statement', () => {
            RubyGenerator.valueToCode = (block, name, _order) => {
                const map = { RECEIVER: '"hello"' };
                return map[name] || '';
            };
            const block = {
                opcode: 'smalrubyRuby_stringMethod',
                fields: { METHOD: { value: 'reverse' } },
                next: null,
            };
            const result = RubyGenerator.smalrubyRuby_stringMethod(block);
            expect(result).toEqual('"hello".reverse\n');
        });

        test('should generate delete with args', () => {
            RubyGenerator.valueToCode = (block, name, _order) => {
                const map = { RECEIVER: '"hello"', ARG1: '"l"' };
                return map[name] || '';
            };
            const block = {
                opcode: 'smalrubyRuby_stringMethod',
                fields: { METHOD: { value: 'delete' } },
                inputs: { ARG1: {} },
                next: null,
            };
            const result = RubyGenerator.smalrubyRuby_stringMethod(block);
            expect(result).toEqual('"hello".delete("l")\n');
        });

        test('should generate gsub with 2 args', () => {
            RubyGenerator.valueToCode = (block, name, _order) => {
                const map = {
                    RECEIVER: '"hello"',
                    ARG1: '"l"',
                    ARG2: '"r"',
                };
                return map[name] || '';
            };
            const block = {
                opcode: 'smalrubyRuby_stringMethod',
                fields: { METHOD: { value: 'gsub' } },
                inputs: { ARG1: {}, ARG2: {} },
                next: null,
            };
            const result = RubyGenerator.smalrubyRuby_stringMethod(block);
            expect(result).toEqual('"hello".gsub("l", "r")\n');
        });

        test('should generate bang method with variable receiver', () => {
            RubyGenerator.variableNameByName = (name) => name;
            RubyGenerator.valueToCode = () => '';
            const block = {
                opcode: 'smalrubyRuby_stringMethod',
                fields: {
                    METHOD: { value: 'reverse!' },
                    RECEIVER: { value: 'name' },
                },
                next: null,
            };
            const result = RubyGenerator.smalrubyRuby_stringMethod(block);
            expect(result).toEqual('name.reverse!\n');
        });

        test('should generate * operator as infix', () => {
            RubyGenerator.valueToCode = (block, name, _order) => {
                const map = { RECEIVER: '"Jimmy"', ARG1: '5' };
                return map[name] || '';
            };
            const block = {
                opcode: 'smalrubyRuby_stringMethod',
                fields: { METHOD: { value: '*' } },
                inputs: { ARG1: {} },
                next: null,
            };
            const result = RubyGenerator.smalrubyRuby_stringMethod(block);
            expect(result).toEqual('"Jimmy" * 5\n');
        });
    });

    describe('return value after a method block', () => {
        const method = {
            id: 'method',
            opcode: 'smalrubyRuby_stringMethod',
            fields: { METHOD: { value: 'reverse' } },
            next: 'reader',
        };
        const reader = { id: 'reader', opcode: 'looks_say', parent: 'method' };

        beforeEach(() => {
            RubyGenerator.returnSources_ = new Map();
            RubyGenerator.getBlock = (id) => ({ method, reader })[id] || null;
        });

        test('returnValue should return the _rv_ placeholder with the number of the method block', () => {
            const block = { opcode: 'smalrubyRuby_returnValue', parent: 'reader' };
            expect(RubyGenerator.smalrubyRuby_returnValue(block)[0]).toEqual('_rv_1_\uE000');
        });

        test('returnValueTruthy should return the _rv_truthy_ placeholder with the number of the method block', () => {
            const block = { opcode: 'smalrubyRuby_returnValueTruthy', parent: 'reader' };
            expect(RubyGenerator.smalrubyRuby_returnValueTruthy(block)[0]).toEqual('_rv_truthy_1_\uE000');
        });
    });

    describe('finishTargets (post-processing)', () => {
        test('should inline _rv_ with preceding method call', () => {
            const input = '  "Jimmy".reverse\n  say(_rv_, 2)\n';
            const result = RubyGenerator.finishTargets(input, {});
            expect(result).toEqual('  say("Jimmy".reverse, 2)\n');
        });

        test('should inline _rv_ with gsub (args)', () => {
            const input = '  "hello".gsub("l", "r")\n  say(_rv_, 2)\n';
            const result = RubyGenerator.finishTargets(input, {});
            expect(result).toEqual('  say("hello".gsub("l", "r"), 2)\n');
        });

        test('should inline _rv_truthy_ with empty?', () => {
            const input = '  name.empty?\n  if _rv_truthy_\n';
            const result = RubyGenerator.finishTargets(input, {});
            expect(result).toEqual('  if name.empty?\n');
        });

        test('should not inline when no _rv_ reference follows', () => {
            const input = '  "hello".reverse\n  say("world")\n';
            const result = RubyGenerator.finishTargets(input, {});
            expect(result).toEqual('  "hello".reverse\n  say("world")\n');
        });

        test('should handle array method max', () => {
            const input = '  ticket.max\n  say(_rv_, 2)\n';
            const result = RubyGenerator.finishTargets(input, {});
            expect(result).toEqual('  say(ticket.max, 2)\n');
        });

        test('should handle hash method keys', () => {
            const input = '  books.keys\n  say(_rv_)\n';
            const result = RubyGenerator.finishTargets(input, {});
            expect(result).toEqual('  say(books.keys)\n');
        });

        test('should inline * operator', () => {
            const input = '  "Jimmy" * 5\n  say(_rv_, 2)\n';
            const result = RubyGenerator.finishTargets(input, {});
            expect(result).toEqual('  say("Jimmy" * 5, 2)\n');
        });

        test.each(['say("Jimmy (1)" * 5)', 'list("@a").push(("a" * 2).length * 5)', 'say("a * b")'])(
            'should not inline a line whose * is in a call: %s',
            (line) => {
                const input = `  ${line}\n  say(_rv_)\n`;
                expect(RubyGenerator.finishTargets(input, {})).toEqual(input);
            },
        );

        test('should inline * after and before parentheses', () => {
            const input = '  ("a" * 2) * (1 + 2)\n  say(_rv_)\n';
            expect(RubyGenerator.finishTargets(input, {})).toEqual('  say(("a" * 2) * (1 + 2))\n');
        });
    });
});
