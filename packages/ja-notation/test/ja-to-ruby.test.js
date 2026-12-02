// SPDX-License-Identifier: MIT
// Japanese → Ruby (parse, buildRuby and writeRuby) with the tables the data
// names (data: ./data/ja-to-ruby.json).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { jaToRuby } from '../src/index.js';
import { plain, readData, TABLES } from './helpers.js';

const data = readData('ja-to-ruby.json');

describe('jaToRuby', () => {
    data.cases.forEach(({ title, table, ja, ruby, jaLines, errors }) => {
        test(`${title} (table: ${table})`, () => {
            const result = jaToRuby(ja, TABLES[table]);
            if (errors) {
                assert.equal(result.ruby, null);
                assert.deepEqual(plain(result.errors), errors);
                return;
            }
            assert.deepEqual(plain(result.errors), []);
            assert.equal(result.ruby, ruby);
            assert.deepEqual(result.jaLines, jaLines);
        });
    });
});

// The keywords a table gives (`ruby.keywords`) are Ruby labels: a table that
// gives another one is a mistake of the table, not of the program.
describe('RUBY.keywords', () => {
    test('a keyword that is not a Ruby label is not written', () => {
        const table = {
            functions: {
                記録する: { build: (args, ruby) => ruby.send(null, 'record', [ruby.keywords({ 'a b': args[0] })]) },
            },
        };
        assert.throws(() => jaToRuby('記録する(1)', table), /cannot write the keyword "a b"/);
    });
});
