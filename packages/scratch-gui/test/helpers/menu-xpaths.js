/*
 * Menu Xpaths
 */
// Settings shows only an icon (textbook layout: docs/design-system/textbook-layout.md),
// so find it by its test id, which works in any language.
export const SETTINGS_MENU_XPATH = '//div[@data-testid="settings-menu"]';
export const FILE_MENU_XPATH =
    '//div[contains(@class, "menu-bar_menu-bar-item")]' +
    '[*[contains(@class, "menu-bar_collapsible-label")]//*[text()="File"]]';
export const EDIT_MENU_XPATH =
    '//div[contains(@class, "menu-bar_menu-bar-item")]' +
    '[*[contains(@class, "menu-bar_collapsible-label")]//*[text()="Edit"]]';
