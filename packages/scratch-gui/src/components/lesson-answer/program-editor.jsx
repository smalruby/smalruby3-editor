// プログラムを書きかえる欄。左に行番号（問題文と同じ (01) から。「問題の約束」の行には付けない）。
// Tab は字下げ。Esc のあとの Tab と Shift + Tab は、ふつうに欄の外へ出る（キーボードだけで使えるように）。
import PropTypes from 'prop-types';
import React, { useCallback, useRef } from 'react';
import { useIntl } from 'react-intl';
import { editForKey } from '../../lib/lessons/answer-problems/edit-keys';
import { promiseLineCount } from '../../lib/lessons/answer-problems/program-lines';
import { answerMessage } from './answer-messages';
import styles from './lesson-answer.css';
import LineNumber from './line-number.jsx';

/**
 * 欄の一部を書きかえる。ブラウザの「元に戻す」（Ctrl + Z）で戻せるように、文字を打ったときと同じ道で入れる。
 * @param {HTMLTextAreaElement} field - 欄。
 * @param {{from: number, to: number, insert: string, start: number, end: number}} edit - 直し方（edit-keys.js）。
 */
export const applyEdit = (field, { from, to, insert, start, end }) => {
    field.focus();
    field.setSelectionRange(from, to);
    const command = insert === '' ? 'delete' : 'insertText';
    if (!document.execCommand || !document.execCommand(command, false, insert)) {
        field.setRangeText(insert, from, to);
        field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    field.setSelectionRange(start, end);
};

const ProgramEditor = ({
    currentLine = null,
    currentRef = null,
    fieldRef,
    helpId,
    onChange,
    onLine = null,
    program,
}) => {
    const intl = useIntl();
    // Esc を押したので、次の Tab で欄の外へ出る
    const isLeavingRef = useRef(false);
    const handleChange = useCallback((e) => onChange(e.target.value), [onChange]);
    const handleFocus = useCallback(() => {
        isLeavingRef.current = false;
    }, []);
    const handleKeyDown = useCallback((e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Escape') {
            isLeavingRef.current = true;
            return;
        }
        if (e.key === 'Tab' && (e.shiftKey || isLeavingRef.current)) return;
        if (e.key !== 'Shift') isLeavingRef.current = false;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const { selectionEnd: end, selectionStart: start, value: text } = e.target;
        const edit = editForKey(e.key, { text, start, end });
        if (!edit) return;
        e.preventDefault();
        applyEdit(e.target, edit);
    }, []);
    const rows = program.split('\n');
    const promiseRows = promiseLineCount(program);
    return (
        <div className={styles.programEditor}>
            <div className={styles.gutter}>
                {rows.map((_row, index) => {
                    const line = index + 1 - promiseRows;
                    if (line < 1) return <div className={styles.line} key={index} />;
                    const isCurrent = line === currentLine;
                    return (
                        <div
                            aria-current={isCurrent ? 'step' : null}
                            className={styles.line}
                            data-testid={`lesson-answer-line-${line}`}
                            key={index}
                            ref={isCurrent ? currentRef : null}
                        >
                            <LineNumber line={line} onPress={onLine} />
                        </div>
                    );
                })}
            </div>
            <textarea
                aria-describedby={helpId}
                aria-label={intl.formatMessage(answerMessage('program'))}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                className={styles.programField}
                data-testid="lesson-answer-editor"
                ref={fieldRef}
                // 縦は欄ごと伸ばして、行番号といっしょに送る。1 行ぶんは、横に送る帯の場所
                rows={rows.length + 1}
                spellCheck={false}
                value={program}
                wrap="off"
                onChange={handleChange}
                onFocus={handleFocus}
                onKeyDown={handleKeyDown}
            />
        </div>
    );
};

ProgramEditor.propTypes = {
    currentLine: PropTypes.number,
    currentRef: PropTypes.object,
    fieldRef: PropTypes.object.isRequired,
    // キーの使い方の説明の要素の id
    helpId: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    onLine: PropTypes.func,
    program: PropTypes.string.isRequired,
};

export default ProgramEditor;
