// === Smalruby: This file is Smalruby-specific (whether an extension is loaded, kept up to date) ===
import { useEffect, useState } from 'react';

const EVENTS = ['EXTENSION_ADDED', 'PROJECT_LOADED'];

/**
 * Whether the extension is loaded in the VM.
 * @param {?object} vm - The VM.
 * @param {string} extensionId - The id of the extension.
 * @returns {boolean} True if it is loaded.
 */
const isExtensionLoaded = (vm, extensionId) =>
    Boolean(vm && vm.extensionManager && vm.extensionManager.isExtensionLoaded(extensionId));

/**
 * Whether the extension is loaded, kept up to date from the VM (re-rendered on change).
 * @param {?object} vm - The VM.
 * @param {string} extensionId - The id of the extension.
 * @returns {boolean} True if it is loaded.
 */
const useExtensionLoaded = (vm, extensionId) => {
    const [loaded, setLoaded] = useState(() => isExtensionLoaded(vm, extensionId));
    useEffect(() => {
        if (!vm || typeof vm.on !== 'function') return () => {};
        // EXTENSION_ADDED comes before isExtensionLoaded() turns true: read again after the task.
        const timers = new Set();
        const update = () => {
            setLoaded(isExtensionLoaded(vm, extensionId));
            const timer = setTimeout(() => {
                timers.delete(timer);
                setLoaded(isExtensionLoaded(vm, extensionId));
            }, 0);
            timers.add(timer);
        };
        EVENTS.forEach((name) => vm.on(name, update));
        update();
        return () => {
            EVENTS.forEach((name) => vm.removeListener(name, update));
            timers.forEach((timer) => clearTimeout(timer));
        };
    }, [vm, extensionId]);
    return loaded;
};

export { isExtensionLoaded, useExtensionLoaded };
