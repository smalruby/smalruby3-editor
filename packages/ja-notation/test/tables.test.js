// SPDX-License-Identifier: MIT
// The tables (2-dimensional arrays) both ways: `A[i,j]` ⇔ `A[i][j]` (data: ./data/tables.json).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { jaToRuby, rubyToJa } from '../src/index.js';
import { plain, prism, readData } from './helpers.js';

const data = readData('tables.json');

const assertRuby = (ja, ruby) => {
    const result = jaToRuby(ja, {});
    assert.deepEqual(plain(result.errors), []);
    assert.equal(result.ruby, ruby);
};

const assertJa = (ruby, ja, parse) => {
    const result = rubyToJa(ruby, { parse });
    assert.deepEqual(plain(result.errors), []);
    assert.equal(result.ja, ja);
};

describe('tables: Japanese ⇔ Ruby', () => {
    data.roundtrip.forEach(({ title, ja, ruby }) => {
        test(`${title} (to Ruby)`, () => assertRuby(ja, ruby));
        test(`${title} (to Japanese)`, async () => assertJa(ruby, ja, await prism()));
    });
});

describe('tables: other ways of writing', () => {
    data.read.forEach(({ title, ja, ruby }) => {
        test(title, () => assertRuby(ja, ruby));
    });
});

describe('tables: written Japanese', () => {
    data.write.forEach(({ title, ruby, ja }) => {
        test(title, async () => assertJa(ruby, ja, await prism()));
    });

    const errorsOf = async (ruby) =>
        rubyToJa(ruby, { parse: await prism() }).errors.map(({ code, name = null, line, column }) => [
            code,
            name,
            line,
            column,
        ]);

    // The Japanese has no words for these: only a row of 0 of a number that is written is its zeros.
    ['[Array.new(3, 1)]', '[Array.new(3)]', 'Array.new(n, 0)', '[Array.new(n, 0), 1]'].forEach((row) => {
        test(`${row} is not written`, async () => {
            const column = `A = ${row}`.indexOf('new');
            assert.deepEqual(await errorsOf(`n = 3\nA = ${row}`), [['unknown-command', 'new', 2, column]]);
        });
    });

    // The ends of the numbers the error of the columns tells (1 to 1000) are written with their zeros.
    [1, 1000].forEach((columns) => {
        test(`[Array.new(${columns}, 0)] is written`, async () => {
            const zeros = new Array(columns).fill('0').join(', ');
            assertJa(`A = [Array.new(${columns}, 0)]`, `A = [[${zeros}]]`, await prism());
        });
    });

    // A table whose number of columns is not a number that can be written: told once, at the number (#4774).
    ['n', 'n + 1', 'rand(1..3)', 'move(2)', '$n', '0', '1001', '2.5'].forEach((columns) => {
        test(`[Array.new(${columns}, 0)] tells the number of columns`, async () => {
            assert.deepEqual(await errorsOf(`n = 3\nA = [Array.new(${columns}, 0)]`), [
                ['table-columns', null, 2, 15],
            ]);
        });
    });
});

describe('tables: errors', () => {
    data.errors.forEach(({ title, ja, errors }) => {
        test(title, () => {
            const result = jaToRuby(ja, {});
            assert.equal(result.ruby, null);
            assert.deepEqual(plain(result.errors), errors);
        });
    });
});
