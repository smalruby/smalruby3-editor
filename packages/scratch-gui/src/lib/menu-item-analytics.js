// メニューバーのメニューの項目を押した数を GA4 で測る（category `menu_item`）。
//
// 「?」と、メニューバーのメニュー（設定・ファイル・編集・レッスン・クラス）の全部の項目について、
// 押した数を数える。数を見て、使われていない項目をあとで消す（消す基準は人間が決める・
// docs/design-system/textbook-layout.md）。
//
// - action は項目の決まった名前（`<メニュー>_<項目>`）、label はメニューの名前。追加の項目は送らない。
// - 決めた名前（MENU_ITEMS）のほかは送らない。個人を特定する値（作品名・選んだ値）は送らない。
// - 先生がクラス管理にログインしているあいだは送らない（授業の準備で数がゆがむため）。
// - 計測の失敗は握りつぶし、メニューの動きを止めない。
// 一覧と意味は docs/analytics/README.md と docs/menu-bar/README.md の「GA の計測」。
import React from 'react';
import analytics from './analytics';

const MENU_ITEM_CATEGORY = 'menu_item';

// 項目の名前 → メニューの名前。項目を足す・消すときは、ここと docs の表を直す。
const MENU_ITEMS = Object.freeze({
    // 「?」（lib/help-menu.js の id から helpMenuItemId で引く）
    help_tutorials: 'help',
    help_debug: 'help',
    help_bug_report: 'help',
    help_feedback: 'help',
    help_welcome: 'help',
    help_about: 'help',
    help_privacy: 'help',
    help_version: 'help',
    // 設定（言語・テーマなどのサブメニューは、どれかを選んだときに数える。選んだ値は送らない）
    settings_language: 'settings',
    settings_theme: 'settings',
    settings_color_mode: 'settings',
    settings_ruby_version: 'settings',
    settings_display_mode: 'settings',
    settings_block_display: 'settings',
    settings_classroom_management: 'settings',
    settings_handy_features: 'settings',
    settings_join_classroom: 'settings',
    settings_reset_display: 'settings',
    settings_reset_all: 'settings',
    // ファイル
    file_new: 'file',
    file_save_now: 'file',
    file_save_as_copy: 'file',
    file_remix: 'file',
    file_load_from_computer: 'file',
    file_save_to_computer: 'file',
    file_load_from_scratch: 'file',
    file_load_from_google_drive: 'file',
    file_save_directly_to_google_drive: 'file',
    file_save_copy_to_google_drive: 'file',
    file_show_on_phone: 'file',
    // 編集
    edit_restore: 'edit',
    edit_turbo_mode: 'edit',
    edit_generate_ruby_from_code: 'edit',
    // レッスン・クラス（メニューを開かずに、押すとすぐ画面が開くボタン）
    lessons_open: 'lessons',
    classroom_open: 'classroom',
});

// 「?」の項目の id（menu-bar.jsx・gui.jsx が付ける）→ 項目の名前
const HELP_MENU_ITEM_IDS = Object.freeze({
    tutorials: 'help_tutorials',
    debug: 'help_debug',
    bugReport: 'help_bug_report',
    feedback: 'help_feedback',
    welcome: 'help_welcome',
    about: 'help_about',
    privacy: 'help_privacy',
    version: 'help_version',
});

/**
 * 「?」の項目の id から、計測に使う項目の名前を引く。
 * @param {string} [id] - 「?」の項目の id（`tutorials`・`bugReport` など）。
 * @returns {?string} 項目の名前。知らない id は null（送らない）。
 */
const helpMenuItemId = (id) =>
    Object.prototype.hasOwnProperty.call(HELP_MENU_ITEM_IDS, id) ? HELP_MENU_ITEM_IDS[id] : null;

/**
 * 項目を押したときに送るイベントを作る。
 * @param {string} itemId - 項目の名前（MENU_ITEMS のキー）。
 * @returns {?{category: string, action: string, label: string}} イベント。知らない名前は null。
 */
const menuItemEvent = (itemId) => {
    if (typeof itemId !== 'string' || !Object.prototype.hasOwnProperty.call(MENU_ITEMS, itemId)) return null;
    return { category: MENU_ITEM_CATEGORY, action: itemId, label: MENU_ITEMS[itemId] };
};

/**
 * 項目を押したことを送る。
 * @param {string} itemId - 項目の名前（MENU_ITEMS のキー）。
 * @param {object} [options] - 送り方。
 * @param {boolean} [options.teacherLoggedIn] - 先生がクラス管理にログイン中か（そのときは送らない）。
 * @param {Function} [options.send] - 送る関数（テスト用。既定は analytics.event）。
 */
const trackMenuItem = (itemId, { teacherLoggedIn = false, send = analytics.event } = {}) => {
    if (teacherLoggedIn) return;
    const event = menuItemEvent(itemId);
    if (!event) return;
    try {
        send(event);
    } catch (e) {
        // 計測の失敗で、メニューの動きを止めない
    }
};

// メニューの項目（components/menu/menu.jsx の MenuItem）に「先生がログイン中か」を渡す。
// メニューバー（menu-bar.jsx）が値を入れる。既定は false（送る）。
const MenuItemAnalyticsContext = React.createContext(false);

export {
    HELP_MENU_ITEM_IDS,
    MENU_ITEM_CATEGORY,
    MENU_ITEMS,
    MenuItemAnalyticsContext,
    helpMenuItemId,
    menuItemEvent,
    trackMenuItem,
};
