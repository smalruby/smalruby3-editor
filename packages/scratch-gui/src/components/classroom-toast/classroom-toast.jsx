import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { defineMessages, useIntl } from 'react-intl';
import { classroomToastDurationMs } from '../../lib/classroom-toast.js';
import styles from './classroom-toast.css';

const CLASSROOM_TOAST_REGION_ID = 'classroom-toast-region';

const messages = defineMessages({
    close: {
        defaultMessage: 'Close',
        description: 'Accessible name of the ✕ button of a class management toast (#3011)',
        id: 'gui.classroom.toast.close',
    },
});

// react-modal's default portalClassName (the overlay and the content are `ReactModal__*`,
// but the portal is not). No modal of the GUI passes its own portalClassName.
const MODAL_PORTAL_CLASS = 'ReactModalPortal';

/**
 * The content of the open react-modal on top, or null (#3022). react-modal keeps the
 * Tab key inside this element (scopeTab), and on the phone screen the modal is raised
 * to 10000 (mobile-gui.css), so a toast outside it can be neither reached nor seen.
 * @param {Document} doc - the document
 * @returns {HTMLElement|null} the modal content
 */
const findOpenModalContent = (doc) => {
    const contents = doc.querySelectorAll(`.${MODAL_PORTAL_CLASS} > .ReactModal__Overlay > .ReactModal__Content`);
    return contents.length ? contents[contents.length - 1] : null;
};

/**
 * Puts the region where the toasts can be reached: inside the open modal, or in <body>.
 * Keeps the focus when it was inside a toast (moving a node takes the focus away).
 * @param {HTMLElement} region - the region
 */
const placeClassroomToastRegion = (region) => {
    const target = findOpenModalContent(document) || document.body;
    if (region.parentNode === target) return;
    const active = document.activeElement;
    const hadFocus = !!active && active !== document.body && region.contains(active);
    target.appendChild(region);
    if (hadFocus && typeof active.focus === 'function') active.focus();
};

let regionObserver = null;
let classroomToastRegion = null;

/**
 * Follows modals opening and closing. react-modal puts one portal (`.ReactModalPortal`)
 * per modal in <body> and renders the overlay into it only while open, so watching the
 * children of <body> and of each portal is enough (no subtree watching of the editor).
 * When a modal closes, the region (detached with the overlay) goes back to <body>.
 * @param {HTMLElement} region - the region
 */
const watchModals = (region) => {
    if (regionObserver || typeof MutationObserver === 'undefined') return;
    const observePortals = () => {
        regionObserver.observe(document.body, { childList: true });
        document.querySelectorAll(`.${MODAL_PORTAL_CLASS}`).forEach((portal) => {
            regionObserver.observe(portal, { childList: true });
        });
    };
    regionObserver = new MutationObserver(() => {
        if (typeof document === 'undefined' || !document.body) return;
        observePortals();
        placeClassroomToastRegion(region);
    });
    observePortals();
};

/**
 * The one place at the bottom left where the class management toasts appear (#3011).
 * Toasts shown at the same time (the kick-request toast and a result toast) line up
 * instead of overlapping. It is a child of <body>, but while a modal is open it moves
 * into the modal content (#3022), so the Tab key reaches the toast's buttons and it
 * shows above the modal on the phone screen too. The region is `position: fixed` and
 * the modal content has no transform, so it stays at the bottom left of the screen.
 * @returns {HTMLElement|null} the region, or null without a DOM
 */
const getClassroomToastRegion = () => {
    if (typeof document === 'undefined' || !document.body) return null;
    // Keep the region itself: right after a modal closes it is out of the document (until
    // the observer puts it back), and getElementById alone would make a second one.
    let region = classroomToastRegion || document.getElementById(CLASSROOM_TOAST_REGION_ID);
    if (!region) {
        region = document.createElement('div');
        region.id = CLASSROOM_TOAST_REGION_ID;
        region.className = styles.region;
        document.body.appendChild(region);
    }
    classroomToastRegion = region;
    watchModals(region);
    placeClassroomToastRegion(region);
    return region;
};

/**
 * Puts a toast into the bottom-left region.
 * @param {React.ReactElement} element - the toast
 * @returns {React.ReactElement} the portal (or the element itself without a DOM)
 */
const inClassroomToastRegion = (element) => {
    const region = getClassroomToastRegion();
    return region ? ReactDOM.createPortal(element, region) : element;
};

/**
 * The result of an operation (「〜しました」) at the bottom left, like Google Classroom's
 * snackbar (#3011). It goes away after 5 seconds (10 with a button), but not while the
 * mouse is over it or the focus is inside it. Confirmations and errors stay in place
 * instead (docs/design-system/components/alerts.md). Give a new `key` to replace it.
 * @param {object} props - component props
 * @param {React.ReactNode} props.message - what happened
 * @param {object} [props.action] - a button: { label, onClick, testId }
 * @param {Function} props.onClose - called when it goes away (time, ✕ or the button)
 * @param {string} props.testId - data-testid of the toast (✕ is `<testId>-close`)
 * @returns {React.ReactElement} the toast
 */
const ClassroomToast = ({ message, action, onClose, testId }) => {
    const intl = useIntl();
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    // The latest onClose, so a new function from the parent does not restart the time.
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const duration = classroomToastDurationMs({ hasAction: !!action });

    useEffect(() => {
        if (hovered || focused) return;
        const timer = setTimeout(() => onCloseRef.current(), duration);
        return () => clearTimeout(timer);
    }, [hovered, focused, duration]);

    const handleMouseEnter = useCallback(() => setHovered(true), []);
    const handleMouseLeave = useCallback(() => setHovered(false), []);
    const handleFocus = useCallback(() => setFocused(true), []);
    const handleBlur = useCallback((event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }, []);
    const handleClose = useCallback(() => onCloseRef.current(), []);
    const handleAction = useCallback(() => {
        action.onClick();
        onCloseRef.current();
    }, [action]);

    return inClassroomToastRegion(
        <div
            aria-live="polite"
            className={styles.toast}
            data-testid={testId}
            role="status"
            onBlur={handleBlur}
            onFocus={handleFocus}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            <span className={styles.message}>{message}</span>
            {action ? (
                <button className={styles.action} data-testid={action.testId} type="button" onClick={handleAction}>
                    {action.label}
                </button>
            ) : null}
            <button
                aria-label={intl.formatMessage(messages.close)}
                className={styles.close}
                data-testid={`${testId}-close`}
                type="button"
                onClick={handleClose}
            >
                {'✕'}
            </button>
        </div>,
    );
};

ClassroomToast.propTypes = {
    action: PropTypes.shape({
        label: PropTypes.node.isRequired,
        onClick: PropTypes.func.isRequired,
        testId: PropTypes.string,
    }),
    message: PropTypes.node.isRequired,
    onClose: PropTypes.func.isRequired,
    testId: PropTypes.string.isRequired,
};

export default ClassroomToast;
export { CLASSROOM_TOAST_REGION_ID, getClassroomToastRegion, inClassroomToastRegion };
