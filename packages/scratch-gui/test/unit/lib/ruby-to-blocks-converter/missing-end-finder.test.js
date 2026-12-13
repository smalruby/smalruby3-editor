import { findMissingEnd } from '../../../../src/lib/ruby-to-blocks-converter/missing-end-finder';

describe('findMissingEnd', () => {
    test('finds the do with no end at the end of the code', () => {
        expect(findMissingEnd('when_flag_clicked do\n  move(10)\n')).toEqual({
            line: 1,
            column: 18,
            keyword: 'do',
        });
    });

    test('finds the inner if whose end is missing, by the indent', () => {
        const code = 'when_flag_clicked do\n  if touching?("_edge_")\n    bounce_if_on_edge\nend\n';
        expect(findMissingEnd(code)).toEqual({ line: 2, column: 2, keyword: 'if' });
    });

    test('finds the inner do whose end is missing, by the indent', () => {
        const code = 'when_flag_clicked do\n  10.times do\n    move(10)\nend\nwhen_clicked do\n  say("hi")\nend\n';
        expect(findMissingEnd(code)).toEqual({ line: 2, column: 11, keyword: 'do' });
    });

    test('finds the innermost do when two ends are missing at the end of the code', () => {
        const code = 'when_flag_clicked do\n  loop do\n    move(10)\n';
        expect(findMissingEnd(code)).toEqual({ line: 2, column: 7, keyword: 'do' });
    });

    test('reads a do with block parameters', () => {
        const code = 'when_flag_clicked do\n  [1, 2].each do |i|\n    move(i)\nend\n';
        expect(findMissingEnd(code)).toEqual({ line: 2, column: 14, keyword: 'do' });
    });

    test('reads while, until, def and unless', () => {
        expect(findMissingEnd('def walk\n  move(10)\n')).toEqual({ line: 1, column: 0, keyword: 'def' });
        expect(findMissingEnd('while x < 3\n  x += 1\n')).toEqual({ line: 1, column: 0, keyword: 'while' });
        expect(findMissingEnd('until x > 3\n  x += 1\n')).toEqual({ line: 1, column: 0, keyword: 'until' });
        expect(findMissingEnd('unless x\n  move(10)\n')).toEqual({ line: 1, column: 0, keyword: 'unless' });
    });

    test('reads for, so the end of a for does not close the part around it', () => {
        const code = 'when_flag_clicked do\n  for i in [1, 2]\n    move(i)\nend\n';
        expect(findMissingEnd(code)).toEqual({ line: 2, column: 2, keyword: 'for' });
    });

    test('does not take a modifier if or a one-line block as an opener', () => {
        const code = 'when_flag_clicked do\n  move(10) if x > 1\n  3.times do move(1) end\n  loop { move(1) }\n';
        expect(findMissingEnd(code)).toEqual({ line: 1, column: 18, keyword: 'do' });
    });

    test('does not read do or if in a string or a comment', () => {
        const code = 'when_flag_clicked do\n  say("if do")\n  # do\nend\n';
        expect(findMissingEnd(code)).toBeNull();
    });

    test('keeps else and elsif in the if', () => {
        const code = 'when_flag_clicked do\n  if x\n    move(1)\n  elsif y\n    move(2)\n  else\n    move(3)\nend\n';
        expect(findMissingEnd(code)).toEqual({ line: 2, column: 2, keyword: 'if' });
    });

    test('returns null when every opener has its end', () => {
        expect(findMissingEnd('when_flag_clicked do\n  if x\n    move(1)\n  end\nend\n')).toBeNull();
    });
});
