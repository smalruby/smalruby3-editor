/**
 * Where the teacher is: 「クラス管理 › クラス名 › 課題名」 (#1956 Q2).
 *
 * The path is shown in the purple header of the class management screen, not
 * in a row of its own. Each screen still says its own path (it knows its sub
 * views), and this component carries it up to the header through a portal
 * (`BreadcrumbSlotContext`). Items with an onClick render as links that go
 * back up; the last item is the current place (bold).
 *
 * With the class tabs in the header (#5832) the path ends at the class, so the tabs stay
 * in the same place on every screen. What is below the class is read out but not drawn
 * (the screen shows it as its heading), except a place that can be pressed: it goes
 * after the tabs (`AfterTabsSlotContext`).
 *
 * Outside the header (no provider, e.g. a unit test of one screen) the path is
 * drawn in place, so every screen keeps working on its own.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useContext } from 'react';
import ReactDOM from 'react-dom';
import { defineMessages, useIntl } from 'react-intl';
import { formatClassLabel, headerClassLabelParts } from '../../lib/classroom-class-label.js';
import styles from './classroom-modal.css';

/**
 * The header's slot element. `false` = no header (draw in place),
 * `null` = the header is not mounted yet (draw nothing for now).
 */
export const BreadcrumbSlotContext = React.createContext(false);

/** The place after the class tabs in the header. `null` = the tabs are not in the header. */
export const AfterTabsSlotContext = React.createContext(null);

/**
 * The class in the path: 「技術 2年1組」, with the whole name (and the year) in the tooltip.
 * @param {object} group - class summary ({name, year, section})
 * @param {object} intl - react-intl object
 * @returns {object} an item for `TeacherBreadcrumbs` (without its link)
 */
export const classCrumb = (group, intl) => {
    const { name, detail } = headerClassLabelParts(group, intl);
    return {
        isClass: true,
        label: (
            <>
                <span className={styles.breadcrumbClassName}>{name}</span>{' '}
                <span className={styles.breadcrumbClassDetail}>{detail}</span>
            </>
        ),
        title: formatClassLabel(group, intl),
    };
};

/** 「クラス管理 › クラス名」: what stays before the tabs. */
const PLACES_BEFORE_TABS = 2;

export const breadcrumbMessages = defineMessages({
    // The top of the path. The same descriptor as the modal's title.
    top: {
        defaultMessage: 'Class Management',
        description: 'Title for the teacher class management modal',
        id: 'gui.classroom.management.title',
    },
    label: {
        defaultMessage: 'You are here',
        description: 'Accessible name of the path in the class management header (クラス管理 › クラス名 › 課題名)',
        id: 'gui.classroom.breadcrumbs.label',
    },
});

const BreadcrumbList = ({ items }) => {
    const intl = useIntl();
    const afterTabsSlot = useContext(AfterTabsSlotContext);
    return (
        <nav
            aria-label={intl.formatMessage(breadcrumbMessages.label)}
            className={classNames(styles.breadcrumbs, afterTabsSlot && styles.breadcrumbsBeforeTabs)}
            data-testid="classroom-breadcrumbs"
        >
            {items.map((item, index) => {
                const handleItemClick = item.onClick;
                // A long class / assignment name is cut with「…」: the whole name is in the tooltip.
                const title = item.title || (typeof item.label === 'string' ? item.label : null);
                const isBelowClass = !!afterTabsSlot && index >= PLACES_BEFORE_TABS;
                const place = (
                    // label は node (FormattedMessage) のこともあり key にすると
                    // "[object Object]" で衝突するため、位置を key にする
                    // (パンくずは 1 レンダリング内で並べ替わらない)。
                    <React.Fragment key={index}>
                        {index > 0 ? (
                            <span
                                aria-hidden="true"
                                className={classNames(
                                    styles.breadcrumbSeparator,
                                    isBelowClass && !handleItemClick && styles.visuallyHidden,
                                )}
                            >
                                {'›'}
                            </span>
                        ) : null}
                        {handleItemClick ? (
                            <button
                                className={classNames(styles.breadcrumbLink, item.isClass && styles.breadcrumbClass)}
                                data-testid={item.testId}
                                disabled={item.disabled}
                                title={title}
                                type="button"
                                onClick={handleItemClick}
                            >
                                {item.label}
                            </button>
                        ) : (
                            <span
                                aria-current="page"
                                className={classNames(
                                    styles.breadcrumbCurrent,
                                    item.isClass && styles.breadcrumbClass,
                                    isBelowClass && styles.visuallyHidden,
                                )}
                                data-testid={item.testId}
                                title={title}
                            >
                                {item.label}
                            </span>
                        )}
                    </React.Fragment>
                );
                return isBelowClass && handleItemClick ? ReactDOM.createPortal(place, afterTabsSlot, index) : place;
            })}
        </nav>
    );
};

const itemsShape = PropTypes.arrayOf(
    PropTypes.shape({
        /** The link stays, but cannot be pressed now (#5912). */
        disabled: PropTypes.bool,
        /** The class (`classCrumb`): its name is cut before its section. */
        isClass: PropTypes.bool,
        label: PropTypes.node.isRequired,
        onClick: PropTypes.func,
        testId: PropTypes.string,
        /** The tooltip, when the label is not plain text. */
        title: PropTypes.string,
    }),
);

BreadcrumbList.propTypes = {
    items: itemsShape.isRequired,
};

const TeacherBreadcrumbs = ({ items }) => {
    const slot = useContext(BreadcrumbSlotContext);
    if (slot === false) return <BreadcrumbList items={items} />;
    if (!slot) return null;
    return ReactDOM.createPortal(<BreadcrumbList items={items} />, slot);
};

TeacherBreadcrumbs.propTypes = {
    items: itemsShape.isRequired,
};

export default TeacherBreadcrumbs;
