import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useEscapeLayer from '../classroom-modal/use-escape-layer.js';
import styles from './truncated-text.css';

/** The room (px) kept between the whole text and the edges of the window. */
const WINDOW_MARGIN = 8;

/**
 * Where the whole text goes: right under the cut text, from its left; above it when there is no room under it.
 * It never leaves the window.
 * @param {{left: number, top: number, bottom: number}} anchor - The place of the cut text in the window.
 * @param {{width: number, height: number}} size - The size of the whole text.
 * @param {{width: number, height: number}} viewport - The size of the window.
 * @returns {{left: number, top: number}} The place of the whole text in the window.
 */
const tooltipPosition = (anchor, size, viewport) => {
    const maxLeft = viewport.width - size.width - WINDOW_MARGIN;
    const maxTop = viewport.height - size.height - WINDOW_MARGIN;
    const above = anchor.top - size.height;
    let top = anchor.bottom;
    if (top > maxTop) top = above >= WINDOW_MARGIN ? above : Math.max(WINDOW_MARGIN, maxTop);
    return { left: Math.max(WINDOW_MARGIN, Math.min(anchor.left, maxLeft)), top };
};

/**
 * Keeps the focus on the cut text when the whole text is pressed: the blur would hide it.
 * @param {Event} e - The mousedown event (a tap sends it too).
 */
const keepFocus = (e) => e.preventDefault();

const isCut = (element) => Boolean(element) && element.scrollWidth > element.clientWidth;

/**
 * Whether the focus came from the keyboard: a tap moves the focus too, and must not open the text by itself
 * (the click that follows would close it).
 * @param {Element} element - The focused element.
 * @returns {boolean} Whether the focus is shown.
 */
const isKeyboardFocus = (element) => {
    try {
        return element.matches(':focus-visible');
    } catch {
        return true;
    }
};

/**
 * A text on one line, cut with "…" by the `className` of the caller, that shows all of it right under it with the
 * mouse on it, a tap, or the focus of the keyboard (docs/design-system/components/truncated-text.md). Nothing is
 * shown while the text is not cut. For texts that do nothing when pressed: do not put it in a button.
 *
 * A screen reader reads the whole text from the text itself ("…" is only drawn), so the tooltip is hidden from it.
 * @param {object} props - The props. The other ones (`data-testid`) go to the element.
 * @param {string} props.as - The tag of the element.
 * @param {React.ReactNode} props.children - The text.
 * @param {string} props.className - The class that cuts the text (`overflow: hidden; text-overflow: ellipsis;`).
 * @returns {React.ReactElement} The text.
 */
const TruncatedText = ({ as: Tag = 'span', children, className = null, ...rest }) => {
    const textRef = useRef(null);
    const tooltipRef = useRef(null);
    const pointerTypeRef = useRef('');
    const [cut, setCut] = useState(false);
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState(null);
    const shown = open && cut;

    const measure = useCallback(() => {
        const next = isCut(textRef.current);
        setCut(next);
        if (!next) setOpen(false);
        return next;
    }, []);

    const show = useCallback(() => {
        if (measure()) setOpen(true);
    }, [measure]);
    const hide = useCallback(() => setOpen(false), []);
    // class management takes every Escape on window, before handleKeyDown; elsewhere this does nothing (#5598)
    useEscapeLayer(shown, hide);

    // the keyboard stops on the text only while it is cut, so it is known before anyone points at it
    useLayoutEffect(() => {
        measure();
    }, [children, className, measure]);
    useEffect(() => {
        if (typeof ResizeObserver === 'undefined') return () => {};
        const observer = new ResizeObserver(measure);
        observer.observe(textRef.current);
        return () => observer.disconnect();
    }, [measure]);

    useLayoutEffect(() => {
        if (!shown) {
            setPosition(null);
            return;
        }
        setPosition(
            tooltipPosition(textRef.current.getBoundingClientRect(), tooltipRef.current.getBoundingClientRect(), {
                width: window.innerWidth,
                height: window.innerHeight,
            }),
        );
    }, [shown, children]);

    useEffect(() => {
        if (!shown) return () => {};
        // capture: the block workspace stops the events it handles
        const handlePointerDown = (e) => {
            if (!textRef.current.contains(e.target) && !tooltipRef.current.contains(e.target)) hide();
        };
        // only what holds the text moves it (the journal of the practice game scrolls by itself while it runs)
        const handleScroll = (e) => {
            if (e.target.contains(textRef.current)) hide();
        };
        document.addEventListener('pointerdown', handlePointerDown, true);
        document.addEventListener('scroll', handleScroll, true);
        window.addEventListener('resize', hide);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown, true);
            document.removeEventListener('scroll', handleScroll, true);
            window.removeEventListener('resize', hide);
        };
    }, [shown, hide]);

    const handlePointerDown = useCallback((e) => {
        pointerTypeRef.current = e.pointerType;
    }, []);
    const handleClick = useCallback(
        (e) => {
            // the mouse already shows it by being on the text; a click on the tooltip comes here through React
            if (pointerTypeRef.current === 'mouse' || !textRef.current.contains(e.target)) return;
            if (shown) hide();
            else show();
        },
        [shown, hide, show],
    );
    // the tooltip is a child for React, so moving the mouse onto it does not leave the text
    const handlePointerEnter = useCallback(
        (e) => {
            if (e.pointerType === 'mouse') show();
        },
        [show],
    );
    const handlePointerLeave = useCallback(
        (e) => {
            if (e.pointerType === 'mouse') hide();
        },
        [hide],
    );
    const handleFocus = useCallback(
        (e) => {
            if (isKeyboardFocus(e.currentTarget)) show();
        },
        [show],
    );
    const handleKeyDown = useCallback(
        (e) => {
            if (e.key !== 'Escape' || !shown) return;
            // Escape hides the tooltip only, not the modal the text is in
            e.stopPropagation();
            hide();
        },
        [shown, hide],
    );

    return (
        <Tag
            {...rest}
            className={className}
            ref={textRef}
            tabIndex={cut ? 0 : null}
            onBlur={hide}
            onClick={handleClick}
            onFocus={handleFocus}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
        >
            {children}
            {shown
                ? createPortal(
                      <span
                          aria-hidden="true"
                          className={styles.tooltip}
                          data-testid="truncated-text-tooltip"
                          ref={tooltipRef}
                          style={position || { visibility: 'hidden' }}
                          onMouseDown={keepFocus}
                      >
                          <span className={styles.text}>{children}</span>
                      </span>,
                      document.body,
                  )
                : null}
        </Tag>
    );
};

TruncatedText.propTypes = {
    as: PropTypes.string,
    children: PropTypes.node,
    className: PropTypes.string,
};

export { tooltipPosition };
export default TruncatedText;
