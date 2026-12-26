// === Smalruby: This file is Smalruby-specific (badges of the runtime warnings of the Ruby tab) ===
//
// The badge "⚠ count" on a sprite on the stage and on its item in the sprite list (Issue #2920,
// docs/design-system/components/runtime-warnings.md "ステージの上の印").
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { badgeText } from '../../lib/ruby-runtime-warning-badges';
import styles from './runtime-warning-badge.css';

const messages = defineMessages({
    label: {
        id: 'gui.rubyRuntimeWarnings.badge',
        defaultMessage: '{count, plural, one {# runtime warning} other {# runtime warnings}}',
        description:
            'What the badge on a sprite on the stage and in the sprite list says to a screen reader: how many times the runtime checks of the Ruby tab warned about the sprite',
    },
});

// The stage takes the mouse to drag the sprite under the badge.
const stopPropagation = (event) => event.stopPropagation();

const RuntimeWarningBadge = ({ className, corner, count, style, targetId, onClick }) => {
    const intl = useIntl();
    const handleClick = useCallback(
        (event) => {
            event.stopPropagation();
            // A press with the mouse or a finger (detail > 0) lets go of the focus: the keys of a
            // running game go to the stage only when nothing has the focus (Issue #4054). A press
            // with the keyboard (detail 0) keeps it, so the keyboard does not lose its place.
            if (event.detail > 0) event.currentTarget.blur();
            onClick(targetId);
        },
        [onClick, targetId],
    );
    if (!count) return null;
    const label = intl.formatMessage(messages.label, { count });
    const content = (
        <>
            <span aria-hidden="true">⚠</span> {badgeText(count)}
        </>
    );
    if (!onClick) {
        return (
            <span
                className={classNames(styles.badge, { [styles.corner]: corner }, className)}
                data-testid="stage-runtime-warning-badge"
                style={style}
                aria-label={label}
                title={label}
            >
                {content}
            </span>
        );
    }
    return (
        <button
            type="button"
            className={classNames(styles.badge, styles.button, className)}
            data-testid="stage-runtime-warning-badge"
            style={style}
            aria-label={label}
            title={label}
            onClick={handleClick}
            onMouseDown={stopPropagation}
            onTouchStart={stopPropagation}
        >
            {content}
        </button>
    );
};

RuntimeWarningBadge.propTypes = {
    className: PropTypes.string,
    /** Put on the top left corner of an item of the sprite list. */
    corner: PropTypes.bool,
    count: PropTypes.number,
    style: PropTypes.object,
    /** What `onClick` is called with. */
    targetId: PropTypes.string,
    /** Makes the badge a button: called with `targetId`. */
    onClick: PropTypes.func,
};

export default RuntimeWarningBadge;
