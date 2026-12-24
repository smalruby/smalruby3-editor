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

    // The Japanese has no words for these: only a row of 0 of a number that is written is its zeros.
    ['[Array.new(n, 0)]', '[Array.new(3, 1)]', '[Array.new(3)]', '[Array.new(0, 0)]', '[Array.new(1001, 0)]'].forEach(
        (row) => {
            test(`${row} is not written`, async () => {
                const { errors } = rubyToJa(`n = 3\nA = ${row}`, { parse: await prism() });
                assert.deepEqual(
                    errors.map(({ code, name }) => [code, name]),
                    [['unknown-command', 'new']],
                );
            });
        },
    );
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
