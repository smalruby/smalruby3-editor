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

/**
 * The one place at the bottom left where the class management toasts appear (#3011).
 * It is a child of <body>, so a toast shows above the class management modal and
 * outside any transformed box, and toasts shown at the same time (the kick-request
 * toast and a result toast) line up instead of overlapping.
 * @returns {HTMLElement|null} the region, or null without a DOM
 */
const getClassroomToastRegion = () => {
    if (typeof document === 'undefined' || !document.body) return null;
    let region = document.getElementById(CLASSROOM_TOAST_REGION_ID);
    if (!region) {
        region = document.createElement('div');
        region.id = CLASSROOM_TOAST_REGION_ID;
        region.className = styles.region;
        document.body.appendChild(region);
    }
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
