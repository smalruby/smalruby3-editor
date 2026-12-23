import {
    HELP_MENU_ITEM_IDS,
    MENU_ITEMS,
    helpMenuItemId,
    menuItemEvent,
    trackMenuItem,
} from '../../../src/lib/menu-item-analytics';

describe('menu-item-analytics', () => {
    test('every item belongs to one of the measured menus and starts with its name', () => {
        const menus = ['help', 'settings', 'file', 'edit', 'lessons', 'classroom'];
        Object.entries(MENU_ITEMS).forEach(([itemId, menu]) => {
            expect(menus).toContain(menu);
            expect(itemId.startsWith(`${menu}_`)).toBe(true);
            expect(itemId).toMatch(/^[a-z_]+$/);
        });
    });

    test('builds the menu_item event with the item as action and the menu as label', () => {
        expect(menuItemEvent('file_new')).toEqual({ category: 'menu_item', action: 'file_new', label: 'file' });
        expect(menuItemEvent('help_tutorials')).toEqual({
            category: 'menu_item',
            action: 'help_tutorials',
            label: 'help',
        });
    });

    test('does not build an event for a name that is not in the list', () => {
        expect(menuItemEvent('file_unknown')).toBeNull();
        expect(menuItemEvent('toString')).toBeNull();
        expect(menuItemEvent()).toBeNull();
        expect(menuItemEvent(42)).toBeNull();
    });

    test('maps every "?" menu id to a listed item', () => {
        Object.values(HELP_MENU_ITEM_IDS).forEach((itemId) => {
            expect(MENU_ITEMS[itemId]).toBe('help');
        });
        expect(helpMenuItemId('bugReport')).toBe('help_bug_report');
        expect(helpMenuItemId('unknown')).toBeNull();
        expect(helpMenuItemId()).toBeNull();
    });

    test('sends the event', () => {
        const send = jest.fn();
        trackMenuItem('edit_turbo_mode', { send });
        expect(send).toHaveBeenCalledWith({ category: 'menu_item', action: 'edit_turbo_mode', label: 'edit' });
    });

    test('does not send while a teacher is logged in', () => {
        const send = jest.fn();
        trackMenuItem('edit_turbo_mode', { send, teacherLoggedIn: true });
        expect(send).not.toHaveBeenCalled();
    });

    test('does not send a name that is not in the list', () => {
        const send = jest.fn();
        trackMenuItem('file_project_title', { send });
        expect(send).not.toHaveBeenCalled();
    });

    test('swallows a failure to send', () => {
        const send = jest.fn(() => {
            throw new Error('blocked');
        });
        expect(() => trackMenuItem('file_new', { send })).not.toThrow();
    });
});
