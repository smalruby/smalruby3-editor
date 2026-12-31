import fs from 'fs';
import path from 'path';
import { EXTENSION_CHUNKS, extensionIdsOf, loadExtensionChunks } from '../../../src/play/extension-chunks.js';
import registry from '../../../src/play/extension-registry.js';

const SUPPORT = path.resolve(__dirname, '../../../../scratch-vm/src/extension-support');
const read = (file) => fs.readFileSync(path.join(SUPPORT, file), 'utf8');

describe('play extension chunks', () => {
    // VM に拡張機能を足したら、ここが落ちる。足りないと、その拡張機能を使う作品がスマホで開けない。
    test('has every extension of the VM', () => {
        const upstream = [
            ...read('extension-manager.js').matchAll(/(\w+): \(\) => require\('\.\.\/extensions\/([^']+)'\)/g),
        ];
        const smalruby = [
            ...read('smalruby-extensions.js').matchAll(
                /builtinExtensions\.(\w+) = [\s\S]*?require\('\.\.\/extensions\/([^']+)\/index\.js'\)/g,
            ),
        ];
        const expected = Object.fromEntries([...upstream, ...smalruby].map(([, id, folder]) => [id, folder]));
        const actual = Object.fromEntries(Object.entries(EXTENSION_CHUNKS).map(([id, { folder }]) => [id, folder]));
        expect(Object.keys(expected).length).toBeGreaterThan(15);
        expect(actual).toEqual(expected);
    });

    test('finds the extensions of a work in its list, blocks and monitors', () => {
        const ids = extensionIdsOf({
            extensions: ['pen'],
            targets: [
                {
                    blocks: {
                        a: { opcode: 'music_playDrumForBeats' },
                        b: { opcode: 'motion_movesteps' },
                        c: [12, 'v', 'id'],
                    },
                },
            ],
            monitors: [{ opcode: 'translate_getViewerLanguage' }],
        });
        expect(ids.sort()).toEqual(['music', 'pen', 'translate']);
    });

    test('reads the new mesh for a work of the old mesh', () => {
        expect(extensionIdsOf({ extensions: ['mesh'], targets: [] })).toEqual(['meshV2']);
    });

    test('ignores the names of the built-in properties of objects', () => {
        expect(extensionIdsOf({ extensions: ['constructor'], targets: [] })).toEqual([]);
    });

    test('gives the VM only what was loaded', async () => {
        const extension = function () {};
        await loadExtensionChunks(['a'], {
            a: { folder: 'folder_a', load: () => Promise.resolve({ default: extension }) },
        });
        expect(registry.get('folder_a')).toBe(extension);
        expect(() => registry.get('folder_b')).toThrow('folder_b');
    });

    // microbitMore と g2s。VM は `require(...).blockClass` を読む
    test('keeps blockClass of the extensions that export both default and blockClass', async () => {
        const extension = function () {};
        await loadExtensionChunks(['c'], {
            c: { folder: 'folder_c', load: () => Promise.resolve({ default: extension, blockClass: extension }) },
        });
        expect(registry.get('folder_c').blockClass).toBe(extension);
    });
});
