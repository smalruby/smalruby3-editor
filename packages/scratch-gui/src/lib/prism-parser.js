import { forEachNode } from './ruby-to-blocks-converter/node-walk';

let prismInstance = null;
let prismLoadingPromise = null;

/**
 * Get the cached prism instance synchronously (returns null if not yet loaded).
 * @returns {object|null} The cached prism instance, or null if not loaded yet.
 */
export const getPrism = () => prismInstance;

// The texts of the integers that prism gives as a BigInt (2^32 and more, -2^31 and less): 10 digits
// or more (decimal, octal and binary) or 8 hexadecimal digits. A source without any of them has no
// BigInt, and the tree is not walked.
const LONG_INTEGER_PATTERN = /\d[\d_]{9}|0[xX][\da-fA-F_]{8}/;

/**
 * Make the BigInt values of the integers of a prism tree numbers. A BigInt cannot be in the JSON of
 * a project, and the numbers of Scratch are floating point numbers: a value beyond
 * `Number.MAX_SAFE_INTEGER` is the nearest number.
 * @param {object} root - The root node of the prism tree (`parseResult.value`).
 * @param {string} source - The source that was parsed.
 */
const numberIntegers = (root, source) => {
    if (!root || !LONG_INTEGER_PATTERN.test(source)) return;
    forEachNode(root, {
        enter(node, type) {
            if (type === 'IntegerNode' && typeof node.value === 'bigint') node.value = Number(node.value);
        },
    });
};

/**
 * Make the parse function of prism, which takes the source as a string.
 * `parsePrism` of `@ruby/prism` 2.x takes the UTF-8 bytes of the source (a string gives an empty
 * tree without errors). The offsets of the locations are of these bytes, as in 1.x.
 * @param {function(object, Uint8Array, object): object} parsePrismFn - `parsePrism` of `@ruby/prism`.
 * @param {object} exports - The exports of the prism wasm instance.
 * @returns {function(string, object): object} The parse function.
 */
const makeParse = (parsePrismFn, exports) => {
    const encoder = new TextEncoder();
    return (source, options = {}) => {
        const result = parsePrismFn(exports, encoder.encode(source), options);
        if (result) numberIntegers(result.value, source);
        return result;
    };
};

const _doLoadPrism = async () => {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
        // Node.js environment (for tests)
        const { WASI: NodeWASI } = require('wasi');
        const fs = require('fs').promises;
        const path = require('path');
        const parsePrismModule = require('@ruby/prism/src/parsePrism.js');
        const parsePrismFn =
            parsePrismModule.parsePrism ||
            (parsePrismModule.default && parsePrismModule.default.parsePrism) ||
            parsePrismModule.default;

        if (typeof parsePrismFn !== 'function') {
            throw new Error(`parsePrism is not a function. Module: ${JSON.stringify(parsePrismModule)}`);
        }

        // prism.wasm is next to parsePrism.js in node_modules.
        const prismWasmPath = path.join(path.dirname(require.resolve('@ruby/prism/src/parsePrism.js')), 'prism.wasm');
        const wasmBuffer = await fs.readFile(prismWasmPath);
        const wasm = await WebAssembly.compile(wasmBuffer);
        const wasi = new NodeWASI({ version: 'preview1' });
        const instance = await WebAssembly.instantiate(wasm, wasi.getImportObject());
        wasi.initialize(instance);
        return { parse: makeParse(parsePrismFn, instance.exports) };
    }

    // Browser environment
    const { WASI } = await import('@bjorn3/browser_wasi_shim');
    const { parsePrism } = await import('@ruby/prism/src/parsePrism.js');
    // prism.wasm loading strategy depends on the build:
    //   - asset/inline (data: URL): used for file:// protocol (integration tests).
    //     fetch() and XHR are blocked by CORS on file://, so we decode Base64 via atob().
    //   - asset/resource (https: URL): used for production (smalruby.app) and dev server.
    //     Use instantiateStreaming() for streaming compile — faster and no buffer copy.
    const prismWasmUrl = (await import('@ruby/prism/src/prism.wasm')).default;
    const wasi = new WASI([], [], []);
    const importObject = { wasi_snapshot_preview1: wasi.wasiImport };

    let instance;
    if (typeof prismWasmUrl === 'string' && prismWasmUrl.startsWith('data:')) {
        // data: URL from asset/inline: decode Base64 (fetch() doesn't support data: in Chrome)
        const base64 = prismWasmUrl.split(',')[1];
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        const wasm = await WebAssembly.compile(bytes.buffer);
        instance = await WebAssembly.instantiate(wasm, importObject);
    } else {
        // Regular URL (production HTTPS or dev server): use instantiateStreaming()
        ({ instance } = await WebAssembly.instantiateStreaming(fetch(prismWasmUrl), importObject));
    }
    wasi.initialize(instance);

    return { parse: makeParse(parsePrism, instance.exports) };
};

/**
 * Load the prism wasm module and return a parse function.
 * Multiple concurrent calls share the same loading promise (singleton pattern).
 * @returns {Promise<object>} An object with a parse function.
 */
export const loadPrism = () => {
    if (prismInstance) {
        return Promise.resolve(prismInstance);
    }
    if (!prismLoadingPromise) {
        prismLoadingPromise = _doLoadPrism().then((instance) => {
            prismInstance = instance;
            return instance;
        });
    }
    return prismLoadingPromise;
};
