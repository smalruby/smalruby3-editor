import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkDefinition, toAppsScript } from '../lib/definition.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'definitions');

const valid = () => ({
    name: 'sample',
    title: 'タイトル',
    description: '',
    confirmationMessage: '',
    emailCollectionType: 'RESPONDER_INPUT',
    items: [
        { key: 'kind', id: 1, entry: '11', type: 'MULTIPLE_CHOICE', title: '種類', required: true, choices: ['a', 'b'], other: false },
        { key: 'body', type: 'PARAGRAPH_TEXT', title: '内容', required: false },
    ],
});

test('the definitions in the repository are valid', () => {
    for (const f of readdirSync(dir).filter(n => n.endsWith('.json'))) {
        const def = JSON.parse(readFileSync(join(dir, f), 'utf8'));
        assert.deepEqual(checkDefinition(def, f), []);
        assert.equal(`${def.name}.json`, f);
    }
});

test('the feedback form keeps the entry numbers that the editor fills in', () => {
    // packages/scratch-gui/src/lib/feedback-form.js fills in these two questions and the choice 機能要望.
    const def = JSON.parse(readFileSync(join(dir, 'feedback.json'), 'utf8'));
    const kind = def.items.find(i => i.entry === '366340186');
    const content = def.items.find(i => i.entry === '419674590');
    assert.ok(kind && kind.choices.includes('機能要望'));
    assert.ok(content);
});

test('the feedback form has no free-text other option (branches fail with it)', () => {
    const def = JSON.parse(readFileSync(join(dir, 'feedback.json'), 'utf8'));
    for (const item of def.items) assert.notEqual(item.other, true);
});

test('a valid definition has no problems', () => {
    assert.deepEqual(checkDefinition(valid()), []);
});

test('reports a missing title, a bad type and duplicate keys', () => {
    const def = valid();
    def.title = '';
    def.items[1].key = 'kind';
    def.items.push({ key: 'x', type: 'DATE', title: 't' });
    const errors = checkDefinition(def, 'f.json');
    assert.ok(errors.some(e => e.includes('title is required')));
    assert.ok(errors.some(e => e.includes('key is used twice')));
    assert.ok(errors.some(e => e.includes('type must be one of')));
});

test('a question needs required, and choices only on choice questions', () => {
    const def = valid();
    delete def.items[0].required;
    def.items[1].choices = ['a'];
    const errors = checkDefinition(def);
    assert.ok(errors.some(e => e.includes('required must be true or false')));
    assert.ok(errors.some(e => e.includes('PARAGRAPH_TEXT has no choices')));
});

test('rejects a form id or a form URL in a definition', () => {
    const def = valid();
    def.description = 'https://docs.google.com/forms/d/abc/edit';
    assert.ok(checkDefinition(def).some(e => e.includes('form id')));
    const def2 = valid();
    def2.about = 'x'.repeat(44);
    assert.ok(checkDefinition(def2).some(e => e.includes('form id')));
});

test('toAppsScript writes the definitions by name', () => {
    const src = toAppsScript([valid()]);
    const DEFINITIONS = new Function(`${src}; return DEFINITIONS;`)();
    assert.equal(DEFINITIONS.sample.title, 'タイトル');
});
