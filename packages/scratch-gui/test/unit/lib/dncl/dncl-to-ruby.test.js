import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';

describe('dnclToRuby', () => {
    const convert = (code) => dnclToRuby(code).ruby;

    describe('variable assignment', () => {
        test('lowercase variable', () => {
            expect(convert('a = 3')).toBe('@a = 3');
        });

        test('uppercase variable (scalar)', () => {
            expect(convert('A = 3')).toBe('@_var_A_ = 3');
        });

        test('uppercase variable with arrow assignment', () => {
            expect(convert('A ← 3')).toBe('@_var_A_ = 3');
        });

        test('lowercase variable with arrow assignment', () => {
            expect(convert('a ← 3')).toBe('@a = 3');
        });

        test('uppercase array variable', () => {
            expect(convert('Kouka = [1, 5, 10]')).toBe('@_array_Kouka_ = [1, 5, 10]');
        });

        test('lowercase array variable stays as-is', () => {
            expect(convert('data = [1, 2, 3]')).toBe('@data = [1, 2, 3]');
        });

        test('compound assignment', () => {
            expect(convert('a = a + 1')).toBe('@a = @a + 1');
        });

        test('uppercase variable reference in expression', () => {
            expect(convert('a = A + 1')).toBe('@a = @_var_A_ + 1');
        });
    });

    describe('operators', () => {
        // 共通テスト用プログラム表記: `÷` is the integer quotient (and `//`
        // is Smalruby's alias for it); `/` is the ordinary division.
        // (Issue #1701)
        test('division with ÷', () => {
            expect(convert('a = 10 ÷ 3')).toBe('@a = (10 / 3).to_i');
        });

        test('division with /', () => {
            expect(convert('a = 10 / 3')).toBe('@a = 10 / 3');
        });

        test('integer division with //', () => {
            expect(convert('a = 10 // 3')).toBe('@a = (10 / 3).to_i');
        });

        test('comparison ≦', () => {
            expect(convert('a = x ≦ 10')).toBe('@a = @x <= 10');
        });

        test('comparison ≧', () => {
            expect(convert('a = x ≧ 10')).toBe('@a = @x >= 10');
        });

        test('logical かつ', () => {
            expect(convert('a = x かつ y')).toBe('@a = @x && @y');
        });

        test('logical または', () => {
            expect(convert('a = x または y')).toBe('@a = @x || @y');
        });

        test('logical でない', () => {
            expect(convert('a = x でない')).toBe('@a = !@x');
        });

        test('boolean 真', () => {
            expect(convert('a = 真')).toBe('@a = true');
        });

        test('boolean 偽', () => {
            expect(convert('a = 偽')).toBe('@a = false');
        });
    });

    describe('表示する (display)', () => {
        test('single argument', () => {
            expect(convert('表示する(a)')).toBe('console.puts(@a)');
        });

        test('multiple arguments concatenate with `+` and wrap non-strings with `.to_s`', () => {
            expect(convert('表示する(a, b, c)')).toBe('console.puts(@a.to_s + @b.to_s + @c.to_s)');
        });

        test('string argument', () => {
            expect(convert('表示する("hello")')).toBe('console.puts("hello")');
        });

        test('expression argument', () => {
            expect(convert('表示する(a + 1)')).toBe('console.puts(@a + 1)');
        });

        test('multi-arg with mixed strings and variables', () => {
            expect(convert('表示する(a, "は", b, "番目")')).toBe('console.puts(@a.to_s + "は" + @b.to_s + "番目")');
        });
    });

    describe('入力 (input)', () => {
        test('input assigned to lowercase variable', () => {
            expect(convert('a = 【外部からの入力】')).toBe('@a = console.gets');
        });

        test('input assigned to uppercase variable', () => {
            expect(convert('A = 【外部からの入力】')).toBe('@_var_A_ = console.gets');
        });
    });

    describe('array operations', () => {
        test('array element access with uppercase name', () => {
            expect(convert('a = Kouka[0]')).toBe('@a = @_array_Kouka_[0]');
        });

        test('array element assignment', () => {
            expect(convert('Kouka[0] = 100')).toBe('@_array_Kouka_[0] = 100');
        });

        test('要素数 (element count)', () => {
            expect(convert('a = 要素数(Kouka)')).toBe('@a = @_array_Kouka_.length');
        });
    });

    describe('string literals', () => {
        test('preserves string content', () => {
            expect(convert('a = "hello world"')).toBe('@a = "hello world"');
        });

        test('Japanese bracket strings', () => {
            expect(convert('a = 「テスト」')).toBe('@a = "テスト"');
        });
    });

    describe('built-in functions', () => {
        test('整数 (integer cast)', () => {
            expect(convert('a = 整数(x)')).toBe('@a = @x.to_i');
        });

        test('文字列 (string cast)', () => {
            expect(convert('a = 文字列(x)')).toBe('@a = @x.to_s');
        });

        // `foo (1)` could be the call or a value and a value in parentheses: a call is written `foo(1)`.
        test.each([
            ['a = 乱数 (1, 6)', 5, '乱数'],
            ['a = 乱数\u3000(1, 6)', 5, '乱数'],
            ['表示する ("a")', 1, '表示する'],
            ['a = 整数(乱数 (6))', 8, '乱数'],
            ['関数 bai(n):\n    n * 2 を返す\na = bai (3)', 5, 'bai'],
        ])('a space before the ( of a call is an error: %s', (source, column, name) => {
            const { ruby, errors } = dnclToRuby(source);
            expect(ruby).toBeNull();
            expect(errors).toEqual([
                {
                    line: source.split('\n').length,
                    column,
                    message: `「${name}」と「(」の間の空白を消してください。「${name}(…)」と書きます`,
                },
            ]);
        });

        test('a space before a ( that is not of a call is read', () => {
            expect(dnclToRuby('もし (a > 1) and (b > 1) ならば:\n    c = 2 * (a + 1)').errors).toEqual([]);
            expect(dnclToRuby('もし not (a > 1) ならば:\n    c = 1').errors).toEqual([]);
        });

        test('乱数 (random)', () => {
            expect(convert('a = 乱数(10)')).toBe('@a = rand(10)');
        });

        test('四捨五入 (round)', () => {
            expect(convert('a = 四捨五入(x)')).toBe('@a = @x.round');
        });

        test('切り捨て (floor)', () => {
            expect(convert('a = 切り捨て(x)')).toBe('@a = @x.floor');
        });

        test('切り上げ (ceil)', () => {
            expect(convert('a = 切り上げ(x)')).toBe('@a = @x.ceil');
        });

        test('絶対値 (abs)', () => {
            expect(convert('a = 絶対値(x)')).toBe('@a = @x.abs');
        });

        test('平方根 (sqrt)', () => {
            expect(convert('a = 平方根(x)')).toBe('@a = Math.sqrt(@x)');
        });

        test('含む (contains)', () => {
            expect(convert('a = 含む("hello", "ell")')).toBe('@a = "hello".include?("ell")');
        });
    });

    describe('nested function calls', () => {
        test('表示する(乱数(1..10)) keeps closing parens balanced', () => {
            expect(convert('表示する(乱数(1..10))')).toBe('console.puts(rand(1..10))');
        });

        test('表示する(整数(x)) places .to_i inside puts argument', () => {
            expect(convert('表示する(整数(x))')).toBe('console.puts(@x.to_i)');
        });

        test('表示する(絶対値(x)) places .abs inside puts argument', () => {
            expect(convert('表示する(絶対値(x))')).toBe('console.puts(@x.abs)');
        });

        test('表示する(要素数(A)) keeps array conversion inside puts', () => {
            expect(convert('表示する(要素数(Kouka))')).toBe('console.puts(@_array_Kouka_.length)');
        });

        test('表示する with expression containing 乱数', () => {
            expect(convert('表示する(乱数(1..10) + 5)')).toBe('console.puts(rand(1..10) + 5)');
        });

        test('含む with 乱数 as second argument', () => {
            expect(convert('a = 含む(s, 乱数(1..10))')).toBe('@a = @s.include?(rand(1..10))');
        });

        test('含む with 3 args is an error (only the 2-arg form is valid)', () => {
            const { ruby, errors } = dnclToRuby('含む(s, a, b)');
            expect(ruby).toBeNull();
            expect(errors).toEqual([{ line: 1, column: 1, message: '「含む」の引数の数が違います' }]);
        });

        test('an error of the arguments does not hide the other errors (Issue #5025)', () => {
            const { errors } = dnclToRuby('含む(s, a, b)\nx = 乱数');
            expect(errors.map((e) => e.line)).toEqual([1, 2]);
        });

        test('same-name nesting: 表示する(乱数(乱数(1..10)))', () => {
            expect(convert('表示する(乱数(乱数(1..10)))')).toBe('console.puts(rand(rand(1..10)))');
        });

        test('same-name nesting: 含む(s, 含む(a, b))', () => {
            expect(convert('含む(s, 含む(a, b))')).toBe('@s.include?(@a.include?(@b))');
        });
    });

    describe('user-defined function calls', () => {
        test('bare function call after definition keeps name without @', () => {
            const dncl = '関数 myfunc(x)\n  返す 5\nと定義する\nmyfunc(3)';
            const ruby = 'def myfunc(x)\n  return 5\nend\nmyfunc(3)';
            expect(convert(dncl)).toBe(ruby);
        });

        test('function call in assignment', () => {
            expect(convert('関数 myfunc(x)\n  返す 5\nと定義する\na = myfunc(3)')).toBe(
                'def myfunc(x)\n  return 5\nend\n@a = myfunc(3)',
            );
        });

        test('function call inside 表示する', () => {
            expect(convert('関数 myfunc(x)\n  返す 5\nと定義する\n表示する(myfunc(3))')).toBe(
                'def myfunc(x)\n  return 5\nend\nconsole.puts(myfunc(3))',
            );
        });

        test('function called before definition (forward reference)', () => {
            // detectFunctionNames runs before line conversion, so order should not matter.
            expect(convert('myfunc(3)\n関数 myfunc(x)\n  返す 5\nと定義する')).toBe(
                'myfunc(3)\ndef myfunc(x)\n  return 5\nend',
            );
        });
    });

    describe('multiline', () => {
        test('multiple statements', () => {
            expect(convert('a = 1\nb = 2')).toBe('@a = 1\n@b = 2');
        });

        test('preserves blank lines', () => {
            expect(convert('a = 1\n\nb = 2')).toBe('@a = 1\n\n@b = 2');
        });

        test('indents by block depth, not by the source indent (Issue #1718)', () => {
            expect(convert('  a = 1')).toBe('@a = 1');
        });
    });

    describe('comments', () => {
        test('line comment with #', () => {
            expect(convert('# これはコメント')).toBe('# これはコメント');
        });

        test('inline comment', () => {
            expect(convert('a = 1 # コメント')).toBe('@a = 1 # コメント');
        });
    });

    describe('validation', () => {
        test('@ in variable name returns errors', () => {
            const result = dnclToRuby('@a = 10');
            expect(result.ruby).toBeNull();
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0].line).toBe(1);
            expect(result.errors[0].column).toBe(1);
        });

        test('$ in variable name returns errors', () => {
            const result = dnclToRuby('$a = 10');
            expect(result.ruby).toBeNull();
            expect(result.errors).toHaveLength(1);
        });

        test('@ inside string is allowed', () => {
            const result = dnclToRuby('a = "user@example.com"');
            expect(result.ruby).toBe('@a = "user@example.com"');
            expect(result.errors).toHaveLength(0);
        });

        test('@ in comment is allowed', () => {
            const result = dnclToRuby('a = 1 # @todo');
            expect(result.ruby).toBe('@a = 1 # @todo');
            expect(result.errors).toHaveLength(0);
        });
    });

    describe('control flow: if', () => {
        test('simple if', () => {
            expect(convert('もし a > 0 なら\n  a = 1\nを実行する')).toBe('if @a > 0\n  @a = 1\nend');
        });

        test('if-else', () => {
            expect(convert('もし a > 0 なら\n  a = 1\nそうでなければ\n  a = 2\nを実行する')).toBe(
                'if @a > 0\n  @a = 1\nelse\n  @a = 2\nend',
            );
        });

        test('if-elsif-else', () => {
            expect(
                convert(
                    'もし a > 0 なら\n  a = 1\nそうでなくもし a > 5 なら\n  a = 2\nそうでなければ\n  a = 3\nを実行する',
                ),
            ).toBe('if @a > 0\n  @a = 1\nelsif @a > 5\n  @a = 2\nelse\n  @a = 3\nend');
        });

        test('if with ならば variant', () => {
            expect(convert('もし a > 0 ならば\n  a = 1\nを実行する')).toBe('if @a > 0\n  @a = 1\nend');
        });
    });

    describe('control flow: for loop', () => {
        test('ascending for loop', () => {
            expect(convert('i を 1 から 10 まで 1 ずつ増やしながら\n  表示する(i)\nを繰り返す')).toBe(
                '@i = 1\nwhile @i <= 10\n  console.puts(@i)\n  @i += 1\nend',
            );
        });

        test('descending for loop', () => {
            expect(convert('i を 10 から 0 まで 1 ずつ減らしながら\n  表示する(i)\nを繰り返す')).toBe(
                '@i = 10\nwhile @i >= 0\n  console.puts(@i)\n  @i += -1\nend',
            );
        });

        test('for loop with expression bounds', () => {
            expect(convert('i を 0 から n まで 2 ずつ増やしながら\n  表示する(i)\nを繰り返す')).toBe(
                '@i = 0\nwhile @i <= @n\n  console.puts(@i)\n  @i += 2\nend',
            );
        });

        test('nested for loops', () => {
            const dncl = [
                'i を 1 から 3 まで 1 ずつ増やしながら',
                '  j を 1 から 3 まで 1 ずつ増やしながら',
                '    表示する(i)',
                '  を繰り返す',
                'を繰り返す',
            ].join('\n');
            const ruby = [
                '@i = 1',
                'while @i <= 3',
                '  @j = 1',
                '  while @j <= 3',
                '    console.puts(@i)',
                '    @j += 1',
                '  end',
                '  @i += 1',
                'end',
            ].join('\n');
            expect(convert(dncl)).toBe(ruby);
        });
    });

    describe('control flow: while loop', () => {
        test('while loop', () => {
            expect(convert('a > 0 の間\n  a = a - 1\nを繰り返す')).toBe('while @a > 0\n  @a = @a - 1\nend');
        });

        test('while loop with complex condition', () => {
            expect(convert('a > 0 かつ b < 10 の間\n  a = a - 1\nを繰り返す')).toBe(
                'while @a > 0 && @b < 10\n  @a = @a - 1\nend',
            );
        });
    });

    describe('control flow: function', () => {
        test('function definition: param stays as local Ruby variable', () => {
            // Issue #642: previously the body would emit `return @x * 2`,
            // wrongly referencing the sprite's instance variable instead of
            // the function parameter `x`. Now the param-scope tracker keeps
            // it as `return x * 2`.
            expect(convert('関数 f(x)\n  返す x * 2\nと定義する')).toBe('def f(x)\n  return x * 2\nend');
        });

        test('function with multiple params: each param stays as local', () => {
            expect(convert('関数 add(a, b)\n  返す a + b\nと定義する')).toBe('def add(a, b)\n  return a + b\nend');
        });
    });
});
