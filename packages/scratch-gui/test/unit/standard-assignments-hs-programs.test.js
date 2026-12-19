/**
 * The programs of the worksheets of the high school units (assignments/src/hs-info1/) are typed
 * into the Japanese tab by the students, so each of them must be read and become blocks (#3690).
 * An array literal passed to a function (`heikin([2, 4, 6])`) or a condition that reads past the
 * end of an array is easy to write in the notation of the exam but does not work in Smalruby.
 */
import fs from 'fs';
import path from 'path';
import { dnclToRuby } from '../../src/lib/dncl/dncl-to-ruby';
import { makeConverter, makeSpriteTarget, setupRubyGenerator } from './helpers/ruby-roundtrip-helper';

// jsdom has no performance.mark / measure (scratch-vm calls them when it loads)
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

const SRC = path.join(__dirname, '..', '..', '..', '..', 'assignments', 'src', 'hs-info1');

// The text of each `<pre class="ja">`, with the filled-in examples of the teacher copy in the blanks
const programsOf = (html) =>
    [...html.matchAll(/<pre class="ja">([\s\S]*?)<\/pre>/g)].map((m) =>
        m[1]
            .replace(/<[^>]+>/g, '')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&'),
    );

describe('the programs of the high school worksheets (assignments/src/hs-info1/)', () => {
    const programs = programsOf(fs.readFileSync(path.join(SRC, 'algorithm', 'worksheet.html'), 'utf8'));

    test('the algorithm worksheet has the programs of every hour', () => {
        expect(programs.length).toBeGreaterThanOrEqual(8);
    });

    programs.forEach((source, n) => {
        test(`the program ${n + 1} of the algorithm worksheet becomes blocks`, async () => {
            const { ruby, errors } = dnclToRuby(source);
            expect(errors).toEqual([]);
            setupRubyGenerator();
            const { target, runtime } = makeSpriteTarget();
            const converter = makeConverter(target, runtime, { version: '2' });
            const ok = await converter.targetCodeToBlocks(target, ruby);
            expect(converter.errors).toEqual([]);
            expect(ok).toBe(true);
        });
    });
});
