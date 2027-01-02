/**
 * BoardMenu — a small dropdown (toggle + list) used by the assignment board
 * and the assignment detail's ⋮ menu (#1303: own file so the detail view
 * does not import from the board).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useRef, useState } from 'react';
import styles from './classroom-modal.css';
import useDismissMenu from './use-dismiss-menu.js';
import useMenuPlacement from './use-menu-placement.js';

/**
 * A small dropdown: a toggle button and a list shown under it. Closes on an
 * outside click and after an item runs (items call `close`). In the teacher's
 * class management, Escape closes it too (#3484, use-dismiss-menu.js).
 * Running an item also puts the focus back on the toggle (#3018).
 * Where the frame around it would cut the list, it opens above or to the other side (#6319,
 * use-menu-placement.js).
 * @param {object} props - component props
 * @param {Function} props.children - (close) => menu items
 * @param {string} props.buttonClassName - class of the toggle button
 * @param {React.ReactNode} props.label - contents of the toggle button
 * @param {string} props.ariaLabel - accessible name of the toggle (icon-only buttons)
 * @param {boolean} props.alignRight - open the list toward the left edge of the button
 * @param {boolean} props.disabled - disable the toggle
 * @param {string} props.testId - data-testid of the toggle; the list gets `${testId}-list`
 * @returns {React.ReactElement} the menu
 */
const BoardMenu = ({ alignRight, ariaLabel, buttonClassName, children, disabled, label, testId }) => {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    const buttonRef = useRef(null);
    const listRef = useRef(null);
    // An item's button goes away with the list, so the focus moves to the toggle (WAI-ARIA menu
    // button): a dialog the item opens then remembers ⋮ as its opener and gives the focus back to it
    // on close. An item that moves the focus itself wins, since it runs after `close` (#3018).
    const close = useCallback(() => {
        setOpen(false);
        if (buttonRef.current) buttonRef.current.focus();
    }, []);
    const handleToggle = useCallback(() => setOpen((v) => !v), []);
    useDismissMenu(open, setOpen, ref);
    const placement = useMenuPlacement(open, alignRight, ref, listRef);
    return (
        <div className={styles.boardMenu} ref={ref}>
            <button
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label={ariaLabel}
                className={buttonClassName}
                data-testid={testId}
                disabled={disabled}
                ref={buttonRef}
                type="button"
                onClick={handleToggle}
            >
                {label}
            </button>
            {open ? (
                <div
                    className={classNames(placement.alignRight ? styles.boardMenuListRight : styles.boardMenuList, {
                        [styles.boardMenuListAbove]: placement.above,
                    })}
                    data-placement={`${placement.above ? 'above' : 'below'}-${placement.alignRight ? 'left' : 'right'}`}
                    data-testid={`${testId}-list`}
                    ref={listRef}
                    role="menu"
                >
                    {children(close)}
                </div>
            ) : null}
        </div>
    );
};

BoardMenu.propTypes = {
    alignRight: PropTypes.bool,
    ariaLabel: PropTypes.string,
    buttonClassName: PropTypes.string,
    children: PropTypes.func.isRequired,
    disabled: PropTypes.bool,
    label: PropTypes.node.isRequired,
    testId: PropTypes.string.isRequired,
};

/**
 * One item of a BoardMenu: closes the menu (the focus goes to the toggle) and runs the action.
 * @param {object} props - component props
 * @param {React.ReactNode} props.children - item label
 * @param {Function} props.close - closes the menu
 * @param {boolean} props.disabled - disable the item
 * @param {Function} props.onSelect - action of the item
 * @param {string} props.testId - data-testid
 * @returns {React.ReactElement} the item
 */
const BoardMenuItem = ({ children, close, disabled, onSelect, testId }) => {
    const handleClick = useCallback(() => {
        close();
        onSelect();
    }, [close, onSelect]);
    return (
        <button
            className={styles.boardMenuItem}
            data-testid={testId}
            disabled={disabled}
            role="menuitem"
            type="button"
            onClick={handleClick}
        >
            {children}
        </button>
    );
};

BoardMenuItem.propTypes = {
    children: PropTypes.node.isRequired,
    close: PropTypes.func.isRequired,
    disabled: PropTypes.bool,
    onSelect: PropTypes.func.isRequired,
    testId: PropTypes.string.isRequired,
};

export { BoardMenuItem };
export default BoardMenu;
