// === Smalruby: This file is Smalruby-specific (whether a work has the console extension) ===

/** The id of the console extension (scratch-vm `smalrubyConsole`). */
const SMALRUBY_CONSOLE_EXTENSION_ID = 'smalrubyConsole';

/**
 * Whether the work has the console extension. Ruby's own `puts` / `gets` are the console there, and
 * "say" / "ask and wait" in the other works (docs/extension-smalruby-console/README.md).
 *
 * The generator has only the target, not the VM, so this reads the runtime instead of the extension
 * manager; the generator, the converter and the Japanese must all give the same answer.
 * @param {?object} runtime - The runtime of the VM (`target.runtime`).
 * @returns {boolean} True if the console extension is loaded.
 */
const isSmalrubyConsoleLoaded = (runtime) =>
    Boolean(
        runtime &&
        Array.isArray(runtime._blockInfo) &&
        runtime._blockInfo.some((info) => info.id === SMALRUBY_CONSOLE_EXTENSION_ID),
    );

export { SMALRUBY_CONSOLE_EXTENSION_ID, isSmalrubyConsoleLoaded };
