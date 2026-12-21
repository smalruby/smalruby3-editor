import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
// === Smalruby: Start of menu item analytics ===
import {MenuItemAnalyticsContext, trackMenuItem} from '../../lib/menu-item-analytics';
// === Smalruby: End of menu item analytics ===

import styles from './menu.css';

const MenuComponent = ({
    className = '',
    children,
    componentRef,
    place = 'right'
}) => (
    <ul
        className={classNames(
            styles.menu,
            className,
            {
                [styles.left]: place === 'left',
                [styles.right]: place === 'right'
            }
        )}
        ref={componentRef}
    >
        {children}
    </ul>
);

MenuComponent.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string,
    componentRef: PropTypes.func,
    place: PropTypes.oneOf(['left', 'right'])
};


const Submenu = ({children, className, place, ...props}) => (
    <ul
        className={classNames(
            styles.submenu,
            className,
            {
                [styles.left]: place === 'left',
                [styles.right]: place === 'right'
            }
        )}
    >
        <MenuComponent
            place={place}
            {...props}
        >
            {children}
        </MenuComponent>
    </ul>
);

Submenu.propTypes = {
    children: PropTypes.node,
    className: PropTypes.string,
    place: PropTypes.oneOf(['left', 'right'])
};

const MenuItem = ({
    // === Smalruby: Start of menu item analytics ===
    // The name of the item counted in GA4 (lib/menu-item-analytics.js). Items without it are not counted.
    analyticsId,
    // === Smalruby: End of menu item analytics ===
    children,
    className,
    closeOnClick = true,
    // === Smalruby: Start of menu item data-testid ===
    // Let callers put a data-testid on the <li> itself so integration tests
    // and Playwright can target menu items without wrapping their children.
    'data-testid': dataTestId,
    // === Smalruby: End of menu item data-testid ===
    expanded = false,
    onClick,
    // === Smalruby: Start of menu item disabled attributes ===
    // A disabled item puts the reason (title) and aria-disabled on the <li> itself, so the
    // tooltip shows on the whole item, including its side padding.
    title,
    'aria-disabled': ariaDisabled
    // === Smalruby: End of menu item disabled attributes ===
}) => {
    // === Smalruby: Start of menu item analytics ===
    const teacherLoggedIn = React.useContext(MenuItemAnalyticsContext);
    const handleTrackedClick = React.useCallback(e => {
        trackMenuItem(analyticsId, {teacherLoggedIn});
        if (onClick) onClick(e);
    }, [analyticsId, teacherLoggedIn, onClick]);
    const handleClick = analyticsId ? handleTrackedClick : onClick;
    // === Smalruby: End of menu item analytics ===
    return (<li
        className={classNames(
            styles.menuItem,
            styles.hoverable,
            className,
            {[styles.expanded]: expanded}
        )}
        data-close-on-click={closeOnClick}
        // === Smalruby: Start of menu item data-testid ===
        data-testid={dataTestId}
        // === Smalruby: End of menu item data-testid ===
        // === Smalruby: Start of menu item disabled attributes ===
        title={title}
        aria-disabled={ariaDisabled}
        // === Smalruby: End of menu item disabled attributes ===
        // === Smalruby: Start of menu item analytics ===
        onClick={handleClick}
        // === Smalruby: End of menu item analytics ===
    >
        {children}
    </li>);
};

MenuItem.propTypes = {
    // === Smalruby: Start of menu item analytics ===
    analyticsId: PropTypes.string,
    // === Smalruby: End of menu item analytics ===
    children: PropTypes.node,
    className: PropTypes.string,
    closeOnClick: PropTypes.bool,
    // === Smalruby: Start of menu item data-testid ===
    'data-testid': PropTypes.string,
    // === Smalruby: End of menu item data-testid ===
    expanded: PropTypes.bool,
    onClick: PropTypes.func,
    // === Smalruby: Start of menu item disabled attributes ===
    title: PropTypes.string,
    'aria-disabled': PropTypes.bool
    // === Smalruby: End of menu item disabled attributes ===
};


const addDividerClassToFirstChild = (child, id) => (
    child && React.cloneElement(child, {
        className: classNames(
            child.props.className,
            {[styles.menuSection]: id === 0}
        ),
        key: id
    })
);

const MenuSection = ({children}) => (
    <React.Fragment>{
        React.Children.map(children, addDividerClassToFirstChild)
    }</React.Fragment>
);

MenuSection.propTypes = {
    children: PropTypes.node
};

export {
    MenuComponent as default,
    MenuItem,
    MenuSection,
    Submenu
};
