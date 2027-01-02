// 答えを書く問題のあいだ、日本語タブのエディタ（Monaco）に足すもの: 行の印・空欄のドロップダウン・行番号を押す動きと、
// エディタの下の「1 行ずつ見る」。プログラムそのものは、いつものエディタに入っている（containers/ruby-tab.jsx）。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIntl } from 'react-intl';
import { promiseLineCount, toEditorLine, toProgramLine } from '../../lib/lessons/answer-problems/program-lines';
import { answerMessage } from './answer-messages';
import BlankSelect, { blankOptionText } from './blank-select.jsx';
import FollowPanel, { useFollow } from './follow-panel.jsx';
import styles from './lesson-answer.css';

const NO_BLANKS = [];
// 空欄の中の、矢印と枠の幅（px）
const SELECT_EXTRA = 26;
// 空欄の文字の大きさ（プログラムの文字に対して）。枠ごと 1 行の高さに収める
const SELECT_FONT = 0.875;
const isWide = (character) => character.charCodeAt(0) > 0xff;

/**
 * プログラムの中の空欄（`【ア】`）の場所。
 * @param {string} program - プログラム。
 * @param {?object} blanks - 記号 → 選択肢。
 * @returns {Array<{column: number, line: number, name: string, options: Array<string>}>} 空欄。`line` はエディタの行。
 */
export const findBlankPlaces = (program, blanks) => {
    if (!blanks) return NO_BLANKS;
    return program.split('\n').flatMap((text, index) =>
        [...text.matchAll(/【(.)】/g)]
            .filter(([, name]) => blanks[name])
            .map((match) => ({
                column: match.index + 1,
                line: index + 1,
                name: match[1],
                options: blanks[match[1]],
            })),
    );
};

/**
 * 空欄の幅と、`【ア】` の後ろに足す空白の数。
 * @param {Array<string>} texts - 中に出る文字（選択肢と「ア を選ぶ」）。
 * @param {{full: number, half: number}} char - 全角・半角の 1 文字の幅（px）。
 * @returns {{gap: number, width: number}} 幅（px）と空白の数。
 */
export const blankSize = (texts, { full, half }) => {
    const widthOf = (text) => [...text].reduce((sum, c) => sum + (isWide(c) ? full : half), 0);
    const width = Math.ceil(Math.max(...texts.map(widthOf)) * SELECT_FONT + SELECT_EXTRA);
    return { gap: Math.max(0, Math.ceil((width + half / 2 - 3 * full) / half)), width };
};

const stop = (event) => event.stopPropagation();

// 空欄 1 つを、エディタの中（content widget）に置く。同じ id を返し続けないと、Monaco が場所を見失う
const BlankWidget = ({
    column,
    editor,
    fontInfo,
    id,
    isLocked,
    line,
    name,
    onChange,
    options,
    program,
    showsName,
    value = '',
    width,
}) => {
    const node = useMemo(() => {
        const element = document.createElement('div');
        // 選ぶあいだのキーとマウスを、エディタ（カーソルを動かす）と VM（keyup の既定の動きを止める）に渡さない
        ['keydown', 'keyup', 'mousedown', 'wheel'].forEach((type) => element.addEventListener(type, stop));
        return element;
    }, []);
    useEffect(() => {
        const widget = {
            getId: () => id,
            getDomNode: () => node,
            getPosition: () => ({ position: { lineNumber: line, column }, preference: [0] }),
        };
        editor.addContentWidget(widget);
        return () => editor.removeContentWidget(widget);
    }, [column, editor, id, line, node]);
    Object.assign(node.style, {
        fontFamily: fontInfo.fontFamily,
        fontSize: `${fontInfo.fontSize * SELECT_FONT}px`,
        height: `${fontInfo.lineHeight}px`,
        width: `${width}px`,
    });
    return createPortal(
        <BlankSelect
            isLocked={isLocked}
            line={toProgramLine(program, line)}
            name={name}
            options={options}
            showsName={showsName}
            value={value}
            onChange={onChange}
        />,
        node,
    );
};

BlankWidget.propTypes = {
    column: PropTypes.number.isRequired,
    editor: PropTypes.object.isRequired,
    fontInfo: PropTypes.object.isRequired,
    id: PropTypes.string.isRequired,
    isLocked: PropTypes.bool.isRequired,
    line: PropTypes.number.isRequired,
    name: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    options: PropTypes.arrayOf(PropTypes.string).isRequired,
    program: PropTypes.string.isRequired,
    showsName: PropTypes.bool.isRequired,
    value: PropTypes.string,
    width: PropTypes.number.isRequired,
};

const LessonEditor = ({ editor, lesson, monaco, onHeightChange, onOpen }) => {
    const intl = useIntl();
    const {
        blanks,
        follow,
        id,
        isEditable,
        markedLine,
        onBlank,
        onMove,
        program,
        showsNames = false,
        values,
    } = lesson;
    const { currentLine, goToLine, lastLine, move } = useFollow(follow, onMove);

    // 問題を開いたら、元に戻す記録ごと入れかえる（前の問題や作品が、元に戻すで出てこないように）。
    // 下の印より先に行う（本文を入れかえると、印が消えるため）
    // program は、開いたときのものだけを使う（書くたびには入れない）
    useEffect(() => onOpen(program), [editor, id, onOpen]);

    const { fontInfo: fontOption } = monaco.editor.EditorOption;
    const [fontInfo, setFontInfo] = useState(() => editor.getOption(fontOption));
    useEffect(() => {
        setFontInfo(editor.getOption(fontOption));
        const listener = editor.onDidChangeConfiguration((e) => {
            if (e.hasChanged(fontOption)) setFontInfo(editor.getOption(fontOption));
        });
        return () => listener.dispose();
    }, [editor, fontOption]);

    const places = useMemo(() => {
        const char = { full: fontInfo.typicalFullwidthCharacterWidth, half: fontInfo.typicalHalfwidthCharacterWidth };
        return findBlankPlaces(program, blanks).map((place) => {
            const choose = intl.formatMessage(answerMessage('chooseBlank'), { name: place.name });
            const texts = place.options.map((option) => blankOptionText(place.name, option, showsNames));
            return { ...place, ...blankSize([choose, ...texts], char) };
        });
    }, [blanks, fontInfo, intl, program, showsNames]);

    const collectionRef = useRef(null);
    useEffect(() => {
        const wholeLine = (line, name) => ({
            range: new monaco.Range(toEditorLine(program, line), 1, toEditorLine(program, line), 1),
            options: { isWholeLine: true, className: name, marginClassName: name },
        });
        const spaces = places.map(({ column, gap, line }) => ({
            range: new monaco.Range(line, column, line, column + 3),
            options: {
                inlineClassName: 'lesson-blank-text',
                after: { content: '\u00a0'.repeat(gap), inlineClassName: 'lesson-blank-text' },
            },
        }));
        const numbers = follow
            ? [
                  {
                      range: new monaco.Range(promiseLineCount(program) + 1, 1, program.split('\n').length, 1),
                      options: { isWholeLine: true, lineNumberClassName: 'lesson-line-number' },
                  },
              ]
            : [];
        const collection = editor.createDecorationsCollection([
            ...(markedLine && markedLine !== currentLine ? [wholeLine(markedLine, 'lesson-marked-line')] : []),
            ...(currentLine ? [wholeLine(currentLine, 'lesson-current-line')] : []),
            ...spaces,
            ...numbers,
        ]);
        collectionRef.current = collection;
        return () => collection.clear();
    }, [currentLine, editor, follow, id, markedLine, monaco, places, program]);

    // 光る行を見せる。「1 行ずつ見る」が出てエディタが低くなったあとにも、もう一度送る
    useEffect(() => {
        if (!currentLine) return () => {};
        const reveal = () => editor.revealLineInCenterIfOutsideViewport(toEditorLine(program, currentLine), 1);
        reveal();
        const listener = editor.onDidLayoutChange(reveal);
        return () => listener.dispose();
    }, [currentLine, editor, follow, program]);

    // 行番号を押すと、次にその行が動く所まで進む
    useEffect(() => {
        const listener = editor.onMouseDown(({ target }) => {
            if (target.type !== monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS || !target.position) return;
            const line = toProgramLine(program, target.position.lineNumber);
            if (line !== null) goToLine(line);
        });
        return () => listener.dispose();
    }, [editor, goToLine, monaco, program]);

    // 書きかえでは Tab が字下げになるので、Esc のあとの Tab と Shift + Tab は、エディタに渡さずに外へ出る
    useEffect(() => {
        const node = editor.getDomNode();
        if (!isEditable || !node) return () => {};
        let isLeaving = false;
        const handleKeyDown = (e) => {
            if (e.isComposing) return;
            if (e.key === 'Escape') isLeaving = true;
            else if (e.key === 'Tab' && isLeaving) e.stopPropagation();
            else if (e.key !== 'Shift') isLeaving = false;
        };
        const handleBlur = () => {
            isLeaving = false;
        };
        node.addEventListener('keydown', handleKeyDown, true);
        node.addEventListener('focusout', handleBlur);
        return () => {
            node.removeEventListener('keydown', handleKeyDown, true);
            node.removeEventListener('focusout', handleBlur);
        };
    }, [editor, isEditable]);

    const footRef = useRef(null);
    useEffect(() => {
        const foot = footRef.current;
        const tell = () => onHeightChange(foot.offsetHeight);
        tell();
        if (typeof ResizeObserver === 'undefined') return () => onHeightChange(0);
        const observer = new ResizeObserver(tell);
        observer.observe(foot);
        return () => {
            observer.disconnect();
            onHeightChange(0);
        };
    }, [onHeightChange]);
    // エディタは keyup の既定の動きを止める（lib/vm-listener-hoc.jsx）。ボタンを Space でも押せるように届けない
    const stopKeyUp = useCallback((e) => e.stopPropagation(), []);

    return (
        <>
            {places.map(({ column, line, name, options, width }, index) => (
                <BlankWidget
                    column={column}
                    editor={editor}
                    fontInfo={fontInfo}
                    id={`lesson-blank-${index}`}
                    isLocked={Boolean(lesson.isLocked)}
                    key={index}
                    line={line}
                    name={name}
                    options={options}
                    program={program}
                    showsName={showsNames}
                    value={values[name]}
                    width={width}
                    onChange={onBlank}
                />
            ))}
            <div className={styles.programFoot} data-testid="lesson-answer-foot" ref={footRef} onKeyUp={stopKeyUp}>
                {isEditable && <p className={styles.editorHelp}>{intl.formatMessage(answerMessage('editorHelp'))}</p>}
                {follow && (
                    <FollowPanel
                        lastLine={lastLine}
                        lineCount={program.split('\n').length - promiseLineCount(program)}
                        position={follow.position}
                        record={follow.record}
                        onGoToLine={goToLine}
                        onMove={move}
                    />
                )}
            </div>
        </>
    );
};

LessonEditor.propTypes = {
    editor: PropTypes.object.isRequired,
    // 見せるプログラム（lesson-answer.jsx の `shown`）
    lesson: PropTypes.shape({
        blanks: PropTypes.objectOf(PropTypes.arrayOf(PropTypes.string)),
        follow: PropTypes.shape({ position: PropTypes.number.isRequired, record: PropTypes.object.isRequired }),
        id: PropTypes.string.isRequired,
        isEditable: PropTypes.bool.isRequired,
        // 空欄も選べないか（通し練習の結果）
        isLocked: PropTypes.bool,
        markedLine: PropTypes.number,
        onBlank: PropTypes.func.isRequired,
        onMove: PropTypes.func.isRequired,
        program: PropTypes.string.isRequired,
        // 選んだあとも、空欄の記号を見せるか
        showsNames: PropTypes.bool,
        values: PropTypes.objectOf(PropTypes.string).isRequired,
    }).isRequired,
    monaco: PropTypes.object.isRequired,
    // 下の端の高さが変わった（エディタをその分だけ縮める）
    onHeightChange: PropTypes.func.isRequired,
    // 問題を開いた（エディタの本文を入れかえる）
    onOpen: PropTypes.func.isRequired,
};

export default LessonEditor;
