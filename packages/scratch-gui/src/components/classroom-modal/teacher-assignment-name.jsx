/**
 * 課題の画面の上の 1 行の課題名（#6320・EPIC #5787 の D10）。見出しの形で、押すと直せる。
 * 欄を離れるか Enter で保存し、Esc で元に戻す。空なら元の名前に戻す。直している途中で課題や画面が替わっても、
 * 打った名前で保存する。保存に失敗したら、打った字を残して知らせる。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import isImeComposing from '../../lib/ime-composing.js';
import styles from './classroom-modal.css';
import useEscapeLayer from './use-escape-layer.js';

const SAVED_SHOWN_MS = 2000;

const TeacherAssignmentName = ({ classroomId, name, onSave }) => {
    const inputId = `classroom-detail-assignment-name-${classroomId}`;
    const [value, setValue] = useState(name);
    const [focused, setFocused] = useState(false);
    const [status, setStatus] = useState(null); // null | 'saved' | 'error'
    const savedTimerRef = useRef(null);
    // Bumped whenever the shown result becomes stale (new edit, another
    // assignment, unmount), so a save that resolves late does not show it.
    const saveSeqRef = useRef(0);
    // Typed since the focus came or the last save: what is still to be saved.
    const editingRef = useRef(false);

    const clearStatus = useCallback(() => {
        saveSeqRef.current += 1;
        clearTimeout(savedTimerRef.current);
        setStatus(null);
    }, []);

    const save = useCallback(() => {
        if (!editingRef.current) return;
        editingRef.current = false;
        const trimmed = value.trim();
        if (!trimmed || trimmed === name || !onSave) {
            // An unchanged name is not saved, so nothing is shown (#1388).
            setValue(name);
            clearStatus();
            return;
        }
        setValue(trimmed);
        clearStatus();
        const seq = saveSeqRef.current;
        const showResult = (ok) => {
            if (seq !== saveSeqRef.current) return;
            // The handler resolves false when the save failed; anything else is a save.
            setStatus(ok === false ? 'error' : 'saved');
            if (ok !== false) savedTimerRef.current = setTimeout(() => setStatus(null), SAVED_SHOWN_MS);
        };
        Promise.resolve(onSave(trimmed)).then(showResult, () => showResult(false));
    }, [value, name, onSave, clearStatus]);

    // The assignment changes or the screen goes away while typing, without leaving the field: save with the
    // handler of the assignment the name was typed for. The cleanup runs before the next effect replaces it.
    const saveRef = useRef(save);
    useEffect(() => {
        saveRef.current = save;
    }, [save]);
    const firstRef = useRef(true);
    useEffect(() => {
        if (!firstRef.current) setValue(name);
        firstRef.current = false;
        return () => {
            saveRef.current();
            clearStatus();
        };
    }, [classroomId]);

    const handleChange = useCallback(
        (e) => {
            editingRef.current = true;
            setValue(e.target.value);
            clearStatus();
        },
        [clearStatus],
    );
    const handleFocus = useCallback(() => {
        // A name that could not be saved is still in the field: leaving the field tries again.
        editingRef.current = true;
        setFocused(true);
    }, []);
    const handleBlur = useCallback(() => {
        setFocused(false);
        save();
    }, [save]);
    const handleKeyDown = useCallback((e) => {
        // The Enter that commits an IME conversion must not end the edit.
        if (isImeComposing(e)) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            e.target.blur();
        }
    }, []);
    const handleCancel = useCallback(() => {
        setValue(name);
        clearStatus();
    }, [name, clearStatus]);
    useEscapeLayer(focused && value !== name, handleCancel);

    return (
        <div className={styles.detailName}>
            <label className={styles.visuallyHidden} htmlFor={inputId}>
                <FormattedMessage
                    defaultMessage="Assignment Name"
                    description="Assignment name label in class detail"
                    id="gui.classroom.teacherDetail.assignmentNameLabel"
                />
            </label>
            <input
                className={styles.detailNameInput}
                data-testid="classroom-detail-assignment-name"
                id={inputId}
                maxLength={50}
                title={value}
                type="text"
                value={value}
                onBlur={handleBlur}
                onChange={handleChange}
                onFocus={handleFocus}
                onKeyDown={handleKeyDown}
            />
            {/* 行の下に重ねて出す（流れに入れると、フォーカスのたびに下が動く）。 */}
            <div className={styles.detailNameNote}>
                {status === 'saved' && (
                    <span
                        className={styles.assignmentNameSaved}
                        data-testid="classroom-detail-assignment-name-saved"
                        role="status"
                    >
                        {'✓ '}
                        <FormattedMessage
                            defaultMessage="Saved"
                            description="Shown next to the assignment name for a moment after it was saved"
                            id="gui.classroom.teacherDetail.assignmentNameSaved"
                        />
                    </span>
                )}
                {status === 'error' && (
                    <span
                        className={styles.assignmentNameSaveError}
                        data-testid="classroom-detail-assignment-name-save-error"
                        role="alert"
                    >
                        <FormattedMessage
                            defaultMessage="Couldn't save"
                            description="Shown next to the assignment name when saving it failed"
                            id="gui.classroom.teacherDetail.assignmentNameSaveFailed"
                        />
                    </span>
                )}
                {focused && (
                    <span className={styles.detailNameHint} data-testid="classroom-detail-assignment-name-save-hint">
                        <FormattedMessage
                            defaultMessage="Press Enter or click outside the field to save"
                            description="Shown under the assignment name field while it is focused: how the name is saved"
                            id="gui.classroom.teacherDetail.assignmentNameSaveHint"
                        />
                    </span>
                )}
            </div>
        </div>
    );
};

TeacherAssignmentName.propTypes = {
    classroomId: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    /** (name) => a promise; resolves false when it was not saved. */
    onSave: PropTypes.func,
};

export default TeacherAssignmentName;
