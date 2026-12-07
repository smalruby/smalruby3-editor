import { autoCorrect, defaultSettings } from '../../../src/lib/auto-correct';

describe('autoCorrect', () => {
    const allOn = defaultSettings;
    const allOff = {
        fullwidthNumbers: false,
        fullwidthAlpha: false,
        fullwidthSymbols: false,
        fullwidthSpace: false,
    };

    describe('fullwidth numbers', () => {
        test('should convert fullwidth digits to halfwidth', () => {
            expect(autoCorrect('０１２３４５６７８９', allOn)).toBe('0123456789');
        });

        test('should not convert when fullwidthNumbers is off', () => {
            const settings = { ...allOn, fullwidthNumbers: false };
            expect(autoCorrect('ｘ = ０', settings)).toBe('x = ０');
        });
    });

    describe('fullwidth alphabet', () => {
        test('should convert fullwidth uppercase to halfwidth', () => {
            expect(autoCorrect('ＡＢＣＸＹＺ', allOn)).toBe('ABCXYZ');
        });

        test('should convert fullwidth lowercase to halfwidth', () => {
            expect(autoCorrect('ａｂｃｘｙｚ', allOn)).toBe('abcxyz');
        });

        test('should not convert when fullwidthAlpha is off', () => {
            const settings = { ...allOn, fullwidthAlpha: false };
            expect(autoCorrect('ｘ = 1', settings)).toBe('ｘ = 1');
        });
    });

    describe('fullwidth symbols', () => {
        test('should convert fullwidth double quote', () => {
            expect(autoCorrect('＂hello＂', allOn)).toBe('"hello"');
        });

        test('should convert fullwidth single quote', () => {
            expect(autoCorrect('＇hello＇', allOn)).toBe("'hello'");
        });

        test('should convert fullwidth parentheses', () => {
            expect(autoCorrect('（１＋２）', allOn)).toBe('(1+2)');
        });

        test('should convert fullwidth brackets and braces', () => {
            expect(autoCorrect('［１，２，３］', allOn)).toBe('[1,2,3]');
            expect(autoCorrect('｛ａ：１｝', allOn)).toBe('{a:1}');
        });

        test('should convert fullwidth arithmetic operators', () => {
            expect(autoCorrect('１＋２－３＊４／５', allOn)).toBe('1+2-3*4/5');
        });

        test('should convert fullwidth comparison operators', () => {
            expect(autoCorrect('ｘ＜１０', allOn)).toBe('x<10');
            expect(autoCorrect('ｘ＞＝５', allOn)).toBe('x>=5');
            expect(autoCorrect('ｘ＝＝１', allOn)).toBe('x==1');
        });

        test('should convert fullwidth miscellaneous symbols', () => {
            // `＃` starts a comment, so it is the last (see "comments" below).
            expect(autoCorrect('！＠＄％＾＆＿～｜＃', allOn)).toBe('!@$%^&_~|#');
        });

        test('should convert fullwidth dot, comma, colon, semicolon', () => {
            expect(autoCorrect('ａ．ｂ，ｃ：ｄ；ｅ', allOn)).toBe('a.b,c:d;e');
        });

        test('should convert fullwidth backslash and backtick', () => {
            expect(autoCorrect('＼ｎ', allOn)).toBe('\\n');
            expect(autoCorrect('｀ｈｅｌｌｏ｀', allOn)).toBe('`hello`');
        });

        test('should convert fullwidth question mark and exclamation', () => {
            expect(autoCorrect('ｐｕｔｓ？', allOn)).toBe('puts?');
        });

        test('should not convert when fullwidthSymbols is off', () => {
            const settings = { ...allOn, fullwidthSymbols: false };
            expect(autoCorrect('（１）', settings)).toBe('（1）');
        });

        test('should convert smart double quotes to halfwidth', () => {
            expect(autoCorrect('puts \u201Cハロー\u201D', allOn)).toBe('puts "ハロー"');
        });

        test('should convert smart single quotes to halfwidth', () => {
            expect(autoCorrect('puts \u2018hello\u2019', allOn)).toBe("puts 'hello'");
        });

        test('should convert minus sign U+2212 to halfwidth hyphen', () => {
            expect(autoCorrect('x = 10 \u2212 5', allOn)).toBe('x = 10 - 5');
        });

        test('should not convert smart quotes when fullwidthSymbols is off', () => {
            const settings = { ...allOn, fullwidthSymbols: false };
            expect(autoCorrect('puts \u201Cハロー\u201D', settings)).toBe('puts \u201Cハロー\u201D');
        });
    });

    describe('fullwidth space', () => {
        test('should convert fullwidth space to halfwidth', () => {
            expect(autoCorrect('ｘ　＝　１', allOn)).toBe('x = 1');
        });

        test('should not convert when fullwidthSpace is off', () => {
            const settings = { ...allOn, fullwidthSpace: false };
            expect(autoCorrect('x　= 1', settings)).toBe('x　= 1');
        });
    });

    describe('strings (kept as they are written)', () => {
        test('should keep what is written in a double-quoted string', () => {
            expect(autoCorrect('x = "ＡＢＣ"', allOn)).toBe('x = "ＡＢＣ"');
        });

        test('should keep what is written in a single-quoted string', () => {
            expect(autoCorrect("x = '１２３'", allOn)).toBe("x = '１２３'");
        });

        test('should still correct the code outside strings', () => {
            expect(autoCorrect('ｘ = "ＡＢＣ"', allOn)).toBe('x = "ＡＢＣ"');
        });

        test('should keep a full-width ! in a string (Issue #2621)', () => {
            expect(autoCorrect('puts("こんにちは！ＡＢＣ")', allOn)).toBe('puts("こんにちは！ＡＢＣ")');
        });

        test('should take full-width quotes as the ends of a string and make them half-width', () => {
            expect(autoCorrect('puts（＂こんにちは！＂）', allOn)).toBe('puts("こんにちは！")');
            expect(autoCorrect('puts（＇Ａ！＇）', allOn)).toBe("puts('Ａ！')");
        });

        test('should take smart quotes as the ends of a string and make them half-width', () => {
            expect(autoCorrect('puts（\u201CＡ！\u201D）', allOn)).toBe('puts("Ａ！")');
            expect(autoCorrect('puts（\u201DＡ！\u201D）', allOn)).toBe('puts("Ａ！")');
            expect(autoCorrect('puts（\u2018Ａ！\u2019）', allOn)).toBe("puts('Ａ！')");
        });

        test('should end a string at a quote of the same kind, half-width or full-width', () => {
            expect(autoCorrect('puts（＂Ａ"）＋ｘ', allOn)).toBe('puts("Ａ")+x');
            expect(autoCorrect('puts（"Ａ＂）＋ｘ', allOn)).toBe('puts("Ａ")+x');
        });

        test('should not end a double-quoted string at a single quote', () => {
            expect(autoCorrect('puts("Ａ＇Ｂ")', allOn)).toBe('puts("Ａ＇Ｂ")');
        });

        test('should keep the strings of the Japanese tab', () => {
            expect(autoCorrect('表示する（"こんにちは！ＡＢＣ"）', allOn, { japanese: true })).toBe(
                '表示する("こんにちは！ＡＢＣ")',
            );
            expect(autoCorrect('表示する（「こんにちは！ＡＢＣ」）', allOn, { japanese: true })).toBe(
                '表示する(「こんにちは！ＡＢＣ」)',
            );
            expect(autoCorrect("表示する（'Ａ！'）", allOn, { japanese: true })).toBe("表示する('Ａ！')");
        });

        test('should ignore an old saved replaceInStrings setting', () => {
            const settings = { ...allOn, replaceInStrings: true };
            expect(autoCorrect('x = "ＡＢＣ"', settings)).toBe('x = "ＡＢＣ"');
        });

        test('should correct the code of a #{} in a double-quoted string', () => {
            expect(autoCorrect('puts("ｘは#{ｘ ＋ １}！")', allOn)).toBe('puts("ｘは#{x + 1}！")');
            expect(autoCorrect('puts("#｛ｎａｍｅ｝さん！")', allOn)).toBe('puts("#{name}さん！")');
            expect(autoCorrect('puts("＃｛ｎａｍｅ｝さん！")', allOn)).toBe('puts("#{name}さん！")');
        });

        test('should end a #{} at its own } and keep the string after it', () => {
            expect(autoCorrect('puts("#{ｈ[{ａ: １}]}ＡＢ")', allOn)).toBe('puts("#{h[{a: 1}]}ＡＢ")');
        });

        test('should not take #{} as code in single quotes, after a \\ or in the Japanese tab', () => {
            expect(autoCorrect("puts('#{ｘ}')", allOn)).toBe("puts('#{ｘ}')");
            expect(autoCorrect('puts("\\#{ｘ}")', allOn)).toBe('puts("\\#{ｘ}")');
            expect(autoCorrect('表示する("#{ｘ}")', allOn, { japanese: true })).toBe('表示する("#{ｘ}")');
        });
    });

    describe('multiline code', () => {
        test('should handle multiline Ruby code', () => {
            const input = 'ｘ　＝　１０\nｐｕｔｓ（ｘ）';
            const expected = 'x = 10\nputs(x)';
            expect(autoCorrect(input, allOn)).toBe(expected);
        });

        test('should handle string spanning context with code around it', () => {
            const input = 'ｘ = "ＡＢＣ"\nｙ = １';
            const expected = 'x = "ＡＢＣ"\ny = 1';
            expect(autoCorrect(input, allOn)).toBe(expected);
        });

        test('should not change the strings of the next lines while a quote is being typed', () => {
            expect(autoCorrect('ｙ = \u201D\nputs("ＡＢＣ")', allOn)).toBe('y = "\nputs("ＡＢＣ")');
            expect(autoCorrect("ｙ = '\nputs('ＡＢＣ')", allOn)).toBe("y = '\nputs('ＡＢＣ')");
        });

        test('should end a string with its line also after a \\ at the end of the line', () => {
            expect(autoCorrect('puts("ａ\\\nputs("ＡＢＣ")', allOn)).toBe('puts("ａ\\\nputs("ＡＢＣ")');
        });

        test('should end a #{} that is not closed on its line with the line', () => {
            expect(autoCorrect('puts("#{ｘ\nputs("ＡＢＣ")', allOn)).toBe('puts("#{x\nputs("ＡＢＣ")');
        });
    });

    describe('no-op cases', () => {
        test('should return unchanged text when no fullwidth chars', () => {
            const input = 'x = 10\nputs(x)';
            expect(autoCorrect(input, allOn)).toBe(input);
        });

        test('should return empty string unchanged', () => {
            expect(autoCorrect('', allOn)).toBe('');
        });

        test('should not affect Japanese characters (hiragana, katakana, kanji)', () => {
            const input = 'puts "こんにちは世界"';
            expect(autoCorrect(input, allOn)).toBe(input);
        });

        test('should return unchanged when all settings are off', () => {
            const input = 'ｘ　＝　１０';
            expect(autoCorrect(input, allOff)).toBe(input);
        });
    });

    describe('edge cases', () => {
        test('should handle unclosed string at end of input', () => {
            // Unclosed string - treat rest as string, don't replace inside
            const input = 'x = "ＡＢＣ';
            expect(autoCorrect(input, allOn)).toBe('x = "ＡＢＣ');
        });

        test('should handle escaped quote inside string', () => {
            const input = 'x = "hello\\"ＡＢＣ"';
            expect(autoCorrect(input, allOn)).toBe('x = "hello\\"ＡＢＣ"');
        });

        test('should handle mixed fullwidth and halfwidth', () => {
            expect(autoCorrect('x = １0 + ２0', allOn)).toBe('x = 10 + 20');
        });
    });

    describe('comments (kept as they are written)', () => {
        test('should keep what is written in a Ruby comment', () => {
            expect(autoCorrect('# ＡＢＣ１２３，（注）', allOn)).toBe('# ＡＢＣ１２３，（注）');
        });

        test('should correct the code before a comment on the same line', () => {
            expect(autoCorrect('x = １　# 値は１，２', allOn)).toBe('x = 1 # 値は１，２');
        });

        test('should make the full-width mark of a comment half-width and keep the rest', () => {
            expect(autoCorrect('＃ 説明，です', allOn)).toBe('# 説明，です');
        });

        test('should correct the next line after a comment', () => {
            expect(autoCorrect('# 説明，です\nx（１）', allOn)).toBe('# 説明，です\nx(1)');
        });

        test('should not take a # in a string as a comment', () => {
            expect(autoCorrect('puts("#１")　＋ １', allOn)).toBe('puts("#１") + 1');
        });

        test('should keep both a string and a comment on the same line', () => {
            expect(autoCorrect('"ＡＢ" ＋ １ # ，', allOn)).toBe('"ＡＢ" + 1 # ，');
        });

        test('should not take // as a comment in Ruby', () => {
            expect(autoCorrect('x = 7 // ２', allOn)).toBe('x = 7 // 2');
        });

        test('should keep the sentences at the top of the Japanese tab', () => {
            const code = ['# 「and」は「かつ」を意味する論理演算子であり，', '表示する（Ａ［１］）'].join('\n');
            expect(autoCorrect(code, allOn, { japanese: true })).toBe(
                ['# 「and」は「かつ」を意味する論理演算子であり，', '表示する(A[1])'].join('\n'),
            );
        });

        test('should keep a // comment of the Japanese tab when its settings say so', () => {
            const options = { japanese: true, slashComments: true };
            expect(autoCorrect('x ＝ １ // 値，１', allOn, options)).toBe('x = 1 // 値，１');
            expect(autoCorrect('x ＝ １ ／／ 値，１', allOn, options)).toBe('x = 1 // 値，１');
        });

        test('should not take a # in a 「…」 of the Japanese tab as a comment', () => {
            expect(autoCorrect('表示する（「#１」）', allOn, { japanese: true })).toBe('表示する(「#１」)');
        });

        test('should keep ％ in the Japanese tab, as the Japanese tab writes it (B17-1)', () => {
            expect(autoCorrect('a ← ｂ ％ ２', allOn, { japanese: true })).toBe('a ← b ％ 2');
            expect(autoCorrect('a ← b % 2', allOn, { japanese: true })).toBe('a ← b % 2');
        });

        test('should make ％ half-width in Ruby', () => {
            expect(autoCorrect('a = b ％ 2', allOn)).toBe('a = b % 2');
        });

        test('should end a string of the Japanese tab at the end of its line', () => {
            expect(autoCorrect('表示する（「あ\n# 説明，', allOn, { japanese: true })).toBe(
                '表示する(「あ\n# 説明，',
            );
        });
    });

    describe('Japanese punctuation (、 and 。) in Ruby', () => {
        test('should make 、 a comma between the arguments', () => {
            expect(autoCorrect('go_to([10、 20])', allOn)).toBe('go_to([10, 20])');
        });

        test('should make 。 a dot before a method', () => {
            expect(autoCorrect('x。to_s', allOn)).toBe('x.to_s');
        });

        test('should keep 、 and 。 in a string', () => {
            expect(autoCorrect('say("あ、い。")', allOn)).toBe('say("あ、い。")');
        });

        test('should keep 、 and 。 in a comment', () => {
            expect(autoCorrect('move(10) # すすむ、まわる。', allOn)).toBe('move(10) # すすむ、まわる。');
        });

        test('should keep 、 and 。 when the symbols are not corrected', () => {
            expect(autoCorrect('go_to([10、20])', { ...allOn, fullwidthSymbols: false })).toBe('go_to([10、20])');
        });

        test('should keep 、 and 。 in the Japanese tab (they are its punctuation)', () => {
            expect(autoCorrect('x を 1 ずつ増やしながら、繰り返す:', allOn, { japanese: true })).toBe(
                'x を 1 ずつ増やしながら、繰り返す:',
            );
        });
    });

    describe('here documents (kept as they are written, Issue #3070)', () => {
        test('should keep what is written in a <<~ here document', () => {
            const code = 'x = <<~EOS\n  あ、い。！\nEOS\nｘ。to_s';
            expect(autoCorrect(code, allOn)).toBe('x = <<~EOS\n  あ、い。！\nEOS\nx.to_s');
        });

        test('should keep what is written in a <<- and a << here document', () => {
            expect(autoCorrect('say(<<-EOS)\nあ、い。\n  EOS\nｙ', allOn)).toBe('say(<<-EOS)\nあ、い。\n  EOS\ny');
            expect(autoCorrect('say(<<EOS)\nあ、い。\nEOS\nｙ', allOn)).toBe('say(<<EOS)\nあ、い。\nEOS\ny');
        });

        test('should not end a << here document at a terminator with spaces before it', () => {
            const code = 'say(<<EOS)\n  EOS\nあ、い。\nEOS\nｙ';
            expect(autoCorrect(code, allOn)).toBe('say(<<EOS)\n  EOS\nあ、い。\nEOS\ny');
        });

        test('should keep what is written in a here document with a quoted terminator', () => {
            expect(autoCorrect("x = <<~'EOS'\nあ、#{い}。\nEOS", allOn)).toBe("x = <<~'EOS'\nあ、#{い}。\nEOS");
            expect(autoCorrect('x = <<~"EOS"\nあ、い。\nEOS', allOn)).toBe('x = <<~"EOS"\nあ、い。\nEOS');
        });

        test('should correct the rest of the line that opens a here document', () => {
            expect(autoCorrect('say(<<~EOS，１０)\nあ、い。\nEOS', allOn)).toBe('say(<<~EOS,10)\nあ、い。\nEOS');
        });

        test('should keep the bodies of two here documents opened on one line', () => {
            const code = 'say(<<~A, <<~B)\nあ、\nA\nい。\nB\nｚ';
            expect(autoCorrect(code, allOn)).toBe('say(<<~A, <<~B)\nあ、\nA\nい。\nB\nz');
        });

        test('should correct the code of a #{} in a here document', () => {
            const code = 'x = <<~EOS\n  あ、#{ｘ ＋ １}。\nEOS';
            expect(autoCorrect(code, allOn)).toBe('x = <<~EOS\n  あ、#{x + 1}。\nEOS');
        });

        test('should read a here document written in full-width and make its marks half-width', () => {
            const code = 'x = ＜＜～ＥＯＳ\nあ、い。\nＥＯＳ';
            expect(autoCorrect(code, allOn)).toBe('x = <<~EOS\nあ、い。\nEOS');
        });

        test('should keep the lines below while the terminator of a <<~ is not written yet', () => {
            expect(autoCorrect('x = <<~EOS\nあ、い。\n', allOn)).toBe('x = <<~EOS\nあ、い。\n');
        });

        test('should not take << with a space or a lower-case name as a here document', () => {
            expect(autoCorrect('a << b\nｃ。to_s', allOn)).toBe('a << b\nc.to_s');
            expect(autoCorrect('a<<b\nｃ。to_s\nb', allOn)).toBe('a<<b\nc.to_s\nb');
            expect(autoCorrect('class << self\nｃ', allOn)).toBe('class << self\nc');
        });

        test('should not take a << with no terminator after it as a here document', () => {
            expect(autoCorrect('a<<B\nｃ。to_s', allOn)).toBe('a<<B\nc.to_s');
        });

        test('should not take << in a string or a comment as a here document', () => {
            expect(autoCorrect('say("<<~EOS")\nｃ。to_s\nEOS', allOn)).toBe('say("<<~EOS")\nc.to_s\nEOS');
            expect(autoCorrect('# <<~EOS\nｃ。to_s\nEOS', allOn)).toBe('# <<~EOS\nc.to_s\nEOS');
        });

        test('should not read a here document in the Japanese tab', () => {
            expect(autoCorrect('x = <<~EOS\nｙ\nEOS', allOn, { japanese: true })).toBe('x = <<~EOS\ny\nEOS');
        });
    });

    describe('percent literals (kept as they are written, Issue #3070)', () => {
        test('should keep what is written in %w[] and %W[]', () => {
            expect(autoCorrect('a = %w[あ、 い。 ！]', allOn)).toBe('a = %w[あ、 い。 ！]');
            expect(autoCorrect('a = %W[あ、 い。]', allOn)).toBe('a = %W[あ、 い。]');
        });

        test('should correct the names in %i[] as it does :ａ', () => {
            expect(autoCorrect('a = %i[ａ ｂ]\nb = :ａ', allOn)).toBe('a = %i[a b]\nb = :a');
        });

        test('should take a full-width bracket in a half-width percent literal as text', () => {
            expect(autoCorrect('say(%q(笑）)，１', allOn)).toBe('say(%q(笑）),1');
            expect(autoCorrect('say(%q(あ＼)，１', allOn)).toBe('say(%q(あ＼),1');
        });

        test('should keep what is written in %q() and %Q{} with nested brackets', () => {
            expect(autoCorrect('say(%q(あ（、）(い。)))', allOn)).toBe('say(%q(あ（、）(い。)))');
            expect(autoCorrect('say(%Q{あ{、}い。})，１', allOn)).toBe('say(%Q{あ{、}い。}),1');
        });

        test('should keep what is written in a percent literal closed by the same mark', () => {
            expect(autoCorrect('say(%q|あ、い。|)，１', allOn)).toBe('say(%q|あ、い。|),1');
        });

        test('should keep a percent literal that goes on to the next lines', () => {
            const code = 'a = %w[\n  あ、\n  い。\n]\nｂ';
            expect(autoCorrect(code, allOn)).toBe('a = %w[\n  あ、\n  い。\n]\nb');
        });

        test('should end a percent literal that is not closed with its line', () => {
            expect(autoCorrect('a = %w[あ、\nｂ。to_s', allOn)).toBe('a = %w[あ、\nb.to_s');
        });

        test('should not close a percent literal in a comment or a string on a line below', () => {
            expect(autoCorrect('x = ％ｑ（\n# 1) まず、ｘを\nｙ', allOn)).toBe('x = %q(\n# 1) まず、ｘを\ny');
            expect(autoCorrect('x = %w[\nputs("a]、b")\nｙ', allOn)).toBe('x = %w[\nputs("a]、b")\ny');
        });

        test('should correct the code of a #{} in %Q and %W but not in %q', () => {
            expect(autoCorrect('say(%Q(あ、#{ｘ}。))', allOn)).toBe('say(%Q(あ、#{x}。))');
            expect(autoCorrect('say(%q(あ、#{ｘ}。))', allOn)).toBe('say(%q(あ、#{ｘ}。))');
        });

        test('should read a percent literal written in full-width', () => {
            expect(autoCorrect('a = ％ｗ［あ、い。］', allOn)).toBe('a = %w[あ、い。]');
        });

        test('should still take % as the remainder', () => {
            expect(autoCorrect('x = ｙ ％ ２', allOn)).toBe('x = y % 2');
            expect(autoCorrect('x = y%w', allOn)).toBe('x = y%w');
            expect(autoCorrect('x = y % (２)', allOn)).toBe('x = y % (2)');
        });
    });

    describe('defaultSettings', () => {
        test('should have all options enabled by default', () => {
            expect(defaultSettings).toEqual({
                fullwidthNumbers: true,
                fullwidthAlpha: true,
                fullwidthSymbols: true,
                fullwidthSpace: true,
            });
        });
    });
});
