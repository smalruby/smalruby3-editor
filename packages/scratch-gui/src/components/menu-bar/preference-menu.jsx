import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, {useCallback, useMemo} from 'react';
import {FormattedMessage} from 'react-intl';
import {connect} from 'react-redux';

import check from './check.svg';
import {MenuItem, Submenu} from '../menu/menu.jsx';

import styles from './settings-menu.css';

import dropdownCaret from './dropdown-caret.svg';

const intlMessageShape = PropTypes.shape({
    defaultMessage: PropTypes.string,
    description: PropTypes.string,
    id: PropTypes.string
});

const PreferenceItem = props => {
    const item = props.item;

    return (
        <MenuItem
            // === Smalruby: Start of menu item analytics ===
            analyticsId={props.analyticsId}
            // === Smalruby: End of menu item analytics ===
            onClick={props.onClick}
        >
            <div className={styles.option}>
                <img
                    className={classNames(styles.check, {[styles.selected]: props.isSelected})}
                    src={check}
                />
                {item.icon && <img
                    className={styles.icon}
                    src={item.icon}
                />}
                <FormattedMessage {...item.label} />
            </div>
        </MenuItem>);
};

PreferenceItem.propTypes = {
    // === Smalruby: Start of menu item analytics ===
    analyticsId: PropTypes.string,
    // === Smalruby: End of menu item analytics ===
    isSelected: PropTypes.bool,
    onClick: PropTypes.func,
    item: PropTypes.shape({
        icon: PropTypes.string,
        label: intlMessageShape.isRequired
    })
};

const PreferenceMenu = ({
    // === Smalruby: Start of menu item analytics ===
    // Counted when a value is chosen (not when the submenu opens). The value itself is not sent.
    analyticsId,
    // === Smalruby: End of menu item analytics ===
    // === Smalruby: Start of settings menu order ===
    // MenuSection puts the divider class on the first item of a section; pass it to the <li>.
    className,
    // === Smalruby: End of settings menu order ===
    itemsMap,
    open,
    onChange,
    onRequestOpen,
    defaultMenuIconSrc,
    submenuLabel,
    selectedItemKey,
    isRtl
}) => {
    const itemKeys = useMemo(() => Object.keys(itemsMap), [itemsMap]);
    const selectedItem = useMemo(() => itemsMap[selectedItemKey], [itemsMap, selectedItemKey]);
    const handleClick = useCallback(e => {
        e.stopPropagation();
        onRequestOpen();
    }, [onRequestOpen]);
    return (
        <MenuItem
            // === Smalruby: Start of settings menu order ===
            className={className}
            // === Smalruby: End of settings menu order ===
            expanded={open}
            closeOnClick={false}
        >
            <div
                className={styles.option}
                onClick={handleClick}
            >
                <img
                    src={selectedItem.icon || defaultMenuIconSrc}
                    style={{width: 24}}
                />
                <span className={styles.submenuLabel}>
                    <FormattedMessage {...submenuLabel} />
                </span>
                <img
                    className={styles.expandCaret}
                    src={dropdownCaret}
                />
            </div>
            <Submenu place={isRtl ? 'left' : 'right'}>
                {itemKeys.map(itemKey => (
                    <PreferenceItem
                        key={itemKey}
                        // === Smalruby: Start of menu item analytics ===
                        analyticsId={analyticsId}
                        // === Smalruby: End of menu item analytics ===
                        isSelected={itemKey === selectedItemKey}
                        // eslint-disable-next-line react/jsx-no-bind
                        onClick={() => onChange(itemKey)}
                        item={itemsMap[itemKey]}
                    />)
                )}
            </Submenu>
        </MenuItem>
    );
};

PreferenceMenu.propTypes = {
    // === Smalruby: Start of menu item analytics ===
    analyticsId: PropTypes.string,
    // === Smalruby: End of menu item analytics ===
    // === Smalruby: Start of settings menu order ===
    className: PropTypes.string,
    // === Smalruby: End of settings menu order ===
    itemsMap: PropTypes.objectOf(PropTypes.shape({
        icon: PropTypes.string,
        label: intlMessageShape.isRequired
    })).isRequired,
    open: PropTypes.bool,
    onChange: PropTypes.func,
    onRequestCloseSettings: PropTypes.func,
    onRequestOpen: PropTypes.func,
    defaultMenuIconSrc: PropTypes.string,
    submenuLabel: intlMessageShape.isRequired,
    selectedItemKey: PropTypes.string,
    isRtl: PropTypes.bool
};

const mapStateToProps = state => ({
    isRtl: state.locales.isRtl
});

export default connect(
    mapStateToProps
)(PreferenceMenu);
