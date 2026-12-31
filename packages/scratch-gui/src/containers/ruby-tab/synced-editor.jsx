// === Smalruby: This file is Smalruby-specific (the Monaco editor that keeps the letters being typed) ===
import Editor from '@monaco-editor/react';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { editorTextOf } from './editor-text';

/**
 * The Monaco editor of `@monaco-editor/react` whose `value` never takes back what is being typed.
 *
 * The `value` of the original replaces the whole text whenever it differs from the editor, and moves the cursor to the
 * end. The text typed comes back as `value` only after React has drawn it: on a slow computer the next letter is typed
 * before that, the text of the letter before replaced it, the letter was lost and the rest was typed at the end of the
 * program. Here a `value` the editor itself has just told is only an echo and is not put. The same props are taken.
 * @param {object} props - The props of the original.
 * @param {string} props.value - The text to show.
 * @param {string} props.place - The program the text is of (./editor-text.js).
 * @param {Map} props.places - Where the person was in each program (`placesOf`).
 * @param {Function} props.onChange - (text, event) when the text is changed in the editor.
 * @param {Function} props.onMount - (editor, monaco) when the editor was made.
 * @returns {React.ReactElement} The editor.
 */
const SyncedEditor = ({ value, place, places, onChange, onMount, ...props }) => {
    const mountedRef = useRef(null);
    const valueRef = useRef(value);
    valueRef.current = value;
    const placeRef = useRef(place);
    placeRef.current = place;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const isPuttingRef = useRef(false);
    // The texts the editor told and React has not drawn yet
    const toldRef = useRef(new Set());

    const put = useCallback((text, ofPlace) => {
        if (!mountedRef.current) return;
        const { editor, monaco } = mountedRef.current;
        const editorText = editorTextOf(editor);
        // The text of a letter before: the newest one comes next
        if (ofPlace === editorText.place && text !== editor.getValue() && toldRef.current.has(text)) return;
        toldRef.current.clear();
        const isReadOnly = editor.getOption(monaco.editor.EditorOption.readOnly);
        // A text put in an editor which is only read is told as a change, as `@monaco-editor/react` does
        isPuttingRef.current = !isReadOnly;
        try {
            editorText.show(text, { place: ofPlace, isNew: isReadOnly });
        } finally {
            isPuttingRef.current = false;
        }
    }, []);

    const handleChange = useCallback((text, event) => {
        if (isPuttingRef.current) return;
        toldRef.current.add(text);
        onChangeRef.current(text, event);
    }, []);

    const handleMount = useCallback((editor, monaco) => {
        mountedRef.current = { editor, monaco };
        editorTextOf(editor).open(placeRef.current, places);
        // The text may have changed while the editor was being made
        put(valueRef.current, placeRef.current);
        onMount(editor, monaco);
    }, []);

    useEffect(() => put(value, place), [value, place, put]);
    // Before the editor goes away (the screen of a phone, another display language)
    useLayoutEffect(
        () => () => {
            if (mountedRef.current) editorTextOf(mountedRef.current.editor).remember();
        },
        [],
    );

    return <Editor {...props} defaultValue={value} onChange={handleChange} onMount={handleMount} />;
};

SyncedEditor.propTypes = {
    onChange: PropTypes.func.isRequired,
    onMount: PropTypes.func.isRequired,
    place: PropTypes.string.isRequired,
    places: PropTypes.instanceOf(Map).isRequired,
    value: PropTypes.string,
};

export default SyncedEditor;
