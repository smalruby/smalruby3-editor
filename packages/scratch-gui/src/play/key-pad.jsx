import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { usePortraitOrientation } from '../lib/mobile-orientation-gate-state.js';
import styles from './controls.css';
import { scratchKeyOf } from './key-presses.js';
import MeshStatus, { meshShape } from './mesh-status.jsx';
import { KEYBOARD_ROWS } from './project-keys.js';

const messages = defineMessages({
    space: { id: 'gui.play.key.space', defaultMessage: 'Space', description: 'The space key on the phone page' },
    enter: { id: 'gui.play.key.enter', defaultMessage: 'Enter', description: 'The Enter key on the phone page' },
    'up arrow': {
        id: 'gui.play.key.up',
        defaultMessage: 'Up arrow',
        description: 'The up arrow key on the phone page',
    },
    'left arrow': {
        id: 'gui.play.key.left',
        defaultMessage: 'Left arrow',
        description: 'The left arrow key on the phone page',
    },
    'right arrow': {
        id: 'gui.play.key.right',
        defaultMessage: 'Right arrow',
        description: 'The right arrow key on the phone page',
    },
    'down arrow': {
        id: 'gui.play.key.down',
        defaultMessage: 'Down arrow',
        description: 'The down arrow key on the phone page',
    },
});
const ARROW_MARKS = { 'up arrow': '↑', 'left arrow': '←', 'right arrow': '→', 'down arrow': '↓' };
const ARROW_CLASSES = {
    'up arrow': styles.up,
    'left arrow': styles.left,
    'right arrow': styles.right,
    'down arrow': styles.down,
};

/** 列の行が、この数までなら、矢印と高さをそろえて置ける（最低の画面 667 x 320）。 */
const RAISED_ROWS = 3;

const preventDefault = (e) => e.preventDefault();

/**
 * 押しているあいだ、キーを押したままにするボタン。
 * @param {object} props - props。
 * @param {string} [props.className] - 置き方のクラス。
 * @param {boolean} props.isPortrait - スマホが縦か（ボタンは隠れている）。
 * @param {string} props.keyName - VM のキーの名前。
 * @param {object} props.presses - 押したキーの記録（key-presses.js）。
 * @returns {React.ReactElement} ボタン。
 */
const KeyButton = ({ className, isPortrait, keyName, presses }) => {
    const intl = useIntl();
    const fingers = useRef(new Set());
    const [down, setDown] = useState(false);
    const name = messages[keyName] ? intl.formatMessage(messages[keyName]) : keyName;

    const handleDown = useCallback(
        (e) => {
            e.preventDefault();
            // 指のイベントは、指が外へ出てもこのボタンに届き続ける。それをやめて、出たことが分かるようにする
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            fingers.current.add(e.pointerId);
            setDown(true);
            presses.press(e.pointerId, keyName);
        },
        [keyName, presses],
    );
    const handleUp = useCallback(
        (e) => {
            if (!fingers.current.delete(e.pointerId)) return;
            setDown(fingers.current.size > 0);
            presses.release(e.pointerId);
        },
        [presses],
    );
    // 縦にしたら `useKeyboardAndRelease` がキーを離すので、横に戻したときに、押した色を残さない
    useEffect(() => {
        if (!isPortrait) return;
        fingers.current.clear();
        setDown(false);
    }, [isPortrait]);
    // 押しているあいだにボタンが消えると、離したことが届かない
    useEffect(() => () => fingers.current.forEach((finger) => presses.release(finger)), [presses]);

    return (
        <button
            aria-label={name}
            className={classNames(styles.key, className, { [styles.keyDown]: down })}
            data-testid={`play-key-${keyName.replace(' ', '-')}`}
            // キーボードの人は、そのキーをじかに押せる
            tabIndex={-1}
            type="button"
            onContextMenu={preventDefault}
            onMouseDown={preventDefault}
            onPointerCancel={handleUp}
            onPointerDown={handleDown}
            onPointerLeave={handleUp}
            onPointerUp={handleUp}
        >
            {ARROW_MARKS[keyName] || name}
        </button>
    );
};

KeyButton.propTypes = {
    className: PropTypes.string,
    isPortrait: PropTypes.bool.isRequired,
    keyName: PropTypes.string.isRequired,
    presses: PropTypes.shape({ press: PropTypes.func, release: PropTypes.func }).isRequired,
};

/**
 * 本物のキーボードのキーと、画面を隠したとき・縦にしたときに全部のキーを離すこと。
 * @param {object} presses - 押したキーの記録（key-presses.js）。
 * @param {boolean} isPortrait - スマホが縦か。
 */
const useKeyboardAndRelease = (presses, isPortrait) => {
    // 縦のあいだはボタンが見えない。指を動かすまで、離したことが届かないので、ここで離す
    useEffect(() => {
        if (isPortrait) presses.releaseAll();
    }, [isPortrait, presses]);
    useEffect(() => {
        const handleKeyDown = (e) => {
            // 答える欄に打っている文字と、フォーカスのあるボタンを押すキーは、作品に渡さない
            if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, button')) return;
            const key = scratchKeyOf(e.key);
            if (!key) return;
            presses.press(e.code, key);
            e.preventDefault();
        };
        const handleKeyUp = (e) => presses.release(e.code);
        const handleVisibility = () => {
            if (document.hidden) presses.releaseAll();
        };
        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('keyup', handleKeyUp);
        document.addEventListener('visibilitychange', handleVisibility);
        window.addEventListener('blur', presses.releaseAll);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('keyup', handleKeyUp);
            document.removeEventListener('visibilitychange', handleVisibility);
            window.removeEventListener('blur', presses.releaseAll);
            presses.releaseAll();
        };
    }, [presses]);
};

/**
 * 作品が使うキーのボタン（ステージの左右）と、画面の文字盤。メッシュの表示も、ボタンに重ならない所に置く。
 * @param {object} props - props。
 * @param {?object} [props.mesh] - 作った生徒の端末との接続（phone-mesh.js）。メッシュを使わない作品では null。
 * @param {object} props.pad - 何をどこに出すか（project-keys.js の `keyPadOf`）。
 * @param {object} props.presses - 押したキーの記録（key-presses.js）。
 * @param {?number} [props.questionId] - いまの質問の番号。質問が無ければ null。
 * @returns {React.ReactElement} ボタン。
 */
const KeyPad = ({ mesh = null, pad, presses, questionId = null }) => {
    const [keyboardOpen, setKeyboardOpen] = useState(false);
    const openKeyboard = useCallback(() => setKeyboardOpen(true), []);
    const closeKeyboard = useCallback(() => setKeyboardOpen(false), []);
    const isPortrait = usePortraitOrientation();
    useKeyboardAndRelease(presses, isPortrait);
    // 文字盤は、ステージの下の［おして こたえる］を隠すので、質問が来たら閉じる
    useEffect(() => {
        if (questionId !== null) setKeyboardOpen(false);
    }, [questionId]);

    const keyButton = (key, className) => (
        <KeyButton className={className} isPortrait={isPortrait} key={key} keyName={key} presses={presses} />
    );
    const columnClass = (keys, extraRows = 0) => {
        const wide = keys.filter((key) => key.length > 1).length;
        const rows = extraRows + wide + Math.ceil((keys.length - wide) / 2);
        return classNames(styles.column, { [styles.raisedColumn]: rows <= RAISED_ROWS });
    };
    const columnKey = (key) => keyButton(key, key.length > 1 ? styles.wideKey : null);
    const meshStatus = mesh ? (
        <MeshStatus hasArrows={pad.arrows.length > 0} isCovered={keyboardOpen} mesh={mesh} />
    ) : null;
    // 文字盤は左右のボタンに重なるので、開いているあいだは文字盤だけを出す
    if (keyboardOpen) {
        return (
            <>
                {meshStatus}
                <div className={styles.keyboard} data-testid="play-keyboard">
                    {KEYBOARD_ROWS.map((row, index) => (
                        <div className={styles.keyboardRow} key={row[0]}>
                            {row.map((key) => keyButton(key))}
                            {index === KEYBOARD_ROWS.length - 1 ? (
                                <>
                                    {keyButton('space', styles.keyboardWideKey)}
                                    {keyButton('enter', styles.keyboardWideKey)}
                                    <button
                                        className={classNames(styles.key, styles.keyboardWideKey, styles.closeKey)}
                                        data-testid="play-keyboard-close"
                                        type="button"
                                        onClick={closeKeyboard}
                                    >
                                        <FormattedMessage
                                            defaultMessage="Close"
                                            description="Button that hides the keyboard on the phone page"
                                            id="gui.play.closeKeyboard"
                                        />
                                    </button>
                                </>
                            ) : null}
                        </div>
                    ))}
                </div>
            </>
        );
    }
    return (
        <>
            {meshStatus}
            {pad.arrows.length > 0 ? (
                <div className={styles.arrows}>{pad.arrows.map((key) => keyButton(key, ARROW_CLASSES[key]))}</div>
            ) : null}
            {pad.left.length > 0 ? (
                <div className={classNames(columnClass(pad.left), styles.leftColumn)}>{pad.left.map(columnKey)}</div>
            ) : null}
            {pad.right.length > 0 || pad.keyboard ? (
                <div className={classNames(columnClass(pad.right, pad.keyboard ? 1 : 0), styles.rightColumn)}>
                    {pad.right.map(columnKey)}
                    {pad.keyboard ? (
                        <button
                            className={classNames(styles.key, styles.wideKey)}
                            data-testid="play-keyboard-open"
                            type="button"
                            onClick={openKeyboard}
                        >
                            <FormattedMessage
                                defaultMessage="Keyboard"
                                description="Button that shows a keyboard on the phone page"
                                id="gui.play.keyboard"
                            />
                        </button>
                    ) : null}
                </div>
            ) : null}
        </>
    );
};

KeyPad.propTypes = {
    mesh: meshShape,
    pad: PropTypes.shape({
        arrows: PropTypes.arrayOf(PropTypes.string),
        keyboard: PropTypes.bool,
        left: PropTypes.arrayOf(PropTypes.string),
        right: PropTypes.arrayOf(PropTypes.string),
    }).isRequired,
    presses: PropTypes.shape({
        press: PropTypes.func,
        release: PropTypes.func,
        releaseAll: PropTypes.func,
    }).isRequired,
    questionId: PropTypes.number,
};

export default KeyPad;
