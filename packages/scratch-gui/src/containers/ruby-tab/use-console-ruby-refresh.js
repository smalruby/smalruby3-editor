// === Smalruby: This file is Smalruby-specific (the Ruby tab when the console extension is added) ===
import { useEffect, useRef } from 'react';
import { SMALRUBY_CONSOLE_EXTENSION_ID } from '../../lib/smalruby-console-loaded.js';

/**
 * Generate the Ruby of the open Ruby tab again when the console extension is added (issue #2378).
 * `puts` / `gets` are the console from then on, so the text of the say blocks (`puts` until then)
 * would become console blocks at the next conversion. Text the user has changed is left as it is.
 * @param {object} params - The parameters.
 * @param {object} params.vm - The VM.
 * @param {boolean} params.active - Whether the Ruby tab shows Ruby the user has not changed.
 * @param {Function} params.onRefresh - Generates the Ruby again.
 */
const useConsoleRubyRefresh = ({ vm, active, onRefresh }) => {
    const latestRef = useRef({ active, onRefresh });
    latestRef.current = { active, onRefresh };
    useEffect(() => {
        if (!vm || typeof vm.on !== 'function') return () => {};
        const handleAdded = (info) => {
            if (!info || info.id !== SMALRUBY_CONSOLE_EXTENSION_ID) return;
            if (latestRef.current.active) latestRef.current.onRefresh();
        };
        vm.on('EXTENSION_ADDED', handleAdded);
        return () => vm.removeListener('EXTENSION_ADDED', handleAdded);
    }, [vm]);
};

export { useConsoleRubyRefresh };
