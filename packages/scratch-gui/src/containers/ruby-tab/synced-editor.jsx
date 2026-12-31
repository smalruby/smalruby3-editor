// === Smalruby: This file is Smalruby-specific (the Monaco editor that keeps the letters being typed) ===
import Editor from '@monaco-editor/react';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef } from 'react';

/**
 * The Monaco editor of `@monaco-editor/react` whose `value` never takes back what is being typed.
 *
 * The `value` of the original replaces the whole text whenever it differs from the editor, and moves the cursor to the
 * end. The text typed comes back as `value` only after React has drawn it: on a slow computer the next letter is typed
 * before that, the text of the letter before replaced it, the letter was lost and the rest was typed at the end of the
 * program. Here a `value` the editor itself has just told is only an echo and is not put. The same props are taken.
 * @param {object} props - The props of the original.
 * @param {string} props.value - The text to show.
 * @param {Function} props.onChange - (text, event) when the text is changed in the editor.
 * @param {Function} props.onMount - (editor, monaco) when the editor was made.
 * @returns {React.ReactElement} The editor.
 */
const SyncedEditor = ({ value, onChange, onMount, ...props }) => {
    const mountedRef = useRef(null);
    const valueRef = useRef(value);
    valueRef.current = value;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const isPuttingRef = useRef(false);
    // The texts the editor told and React has not drawn yet
    const toldRef = useRef(new Set());

    const put = useCallback((text) => {
        if (!mountedRef.current) return;
        const { editor, monaco } = mountedRef.current;
        if (text === editor.getValue()) {
            toldRef.current.clear();
            return;
        }
        // The text of a letter before: the newest one comes next
        if (toldRef.current.has(text)) return;
        toldRef.current.clear();
        if (editor.getOption(monaco.editor.EditorOption.readOnly)) {
            editor.setValue(text);
            return;
        }
        const position = editor.hasTextFocus() ? editor.getPosition() : null;
        isPuttingRef.current = true;
        try {
            editor.executeEdits('', [{ range: editor.getModel().getFullModelRange(), text, forceMoveMarkers: true }]);
            editor.pushUndoStop();
        } finally {
            isPuttingRef.current = false;
        }
        // The person is writing: the cursor stays on its line
        if (position) editor.setPosition(editor.getModel().validatePosition(position));
    }, []);

    const handleChange = useCallback((text, event) => {
        if (isPuttingRef.current) return;
        toldRef.current.add(text);
        onChangeRef.current(text, event);
    }, []);

    const handleMount = useCallback((editor, monaco) => {
        mountedRef.current = { editor, monaco };
        // The text may have changed while the editor was being made
        put(valueRef.current);
        onMount(editor, monaco);
    }, []);

    useEffect(() => put(value), [value, put]);

    return <Editor {...props} defaultValue={value} onChange={handleChange} onMount={handleMount} />;
};

SyncedEditor.propTypes = {
    onChange: PropTypes.func.isRequired,
    onMount: PropTypes.func.isRequired,
    value: PropTypes.string,
};

export default SyncedEditor;
