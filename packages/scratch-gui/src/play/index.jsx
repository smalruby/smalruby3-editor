import React from 'react';
import { createRoot } from 'react-dom/client';
import { IntlProvider } from 'react-intl';
import log from '../lib/log.js';
import { trackPlayShare } from '../lib/play-share-analytics.js';
import { loadPlayMessages, playLocale } from './messages.js';
import { PlayError, openPlayShare, startPlayShare } from './play-api.js';
import PlayPage from './play-page.jsx';

const locale = playLocale(window.location.search, window.navigator.language);
document.documentElement.lang = locale;
const messagesLoading = loadPlayMessages(locale).catch((error) => {
    // 訳が読めなくても、英語の文で使える
    log.error('Failed to load the messages:', error);
    return {};
});

let player = null;
const loadPlayer = async () => {
    if (player) return player;
    try {
        const [{ default: createPlayer }, messages] = await Promise.all([
            import(/* webpackChunkName: "play-player" */ './player.jsx'),
            messagesLoading,
        ]);
        if (!player) player = createPlayer({ locale, messages });
    } catch (error) {
        throw new PlayError('network', error);
    }
    return player;
};
// 題を読むのと同時に取り始める（失敗は、使うときにもう一度取って知らせる）
loadPlayer().catch(() => {});

// QR コードの値は、page-setup.js が `#` から history.state に移してある
const share = (window.history.state && window.history.state.playShare) || null;
const rememberShare = (playShare) => window.history.replaceState({ playShare }, '');

messagesLoading.then((messages) => {
    // index.ejs の題は日本語なので、英語の画面では替える
    document.title = messages['gui.play.title'] || document.title;
    createRoot(document.getElementById('play')).render(
        <IntlProvider defaultLocale="en" locale={locale} messages={messages}>
            <PlayPage
                loadPlayer={loadPlayer}
                open={openPlayShare}
                share={share}
                start={startPlayShare}
                track={trackPlayShare}
                onShareChange={rememberShare}
            />
        </IntlProvider>,
    );
});
