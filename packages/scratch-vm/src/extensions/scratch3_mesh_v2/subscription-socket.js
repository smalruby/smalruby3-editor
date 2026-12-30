const {
    AppSyncRealTimeSubscriptionHandshakeLink,
} = require('aws-appsync-subscription-link/lib/realtime-subscription-handshake-link');

/**
 * Make a socket report its closing at once, and only once, when we close it.
 *
 * issue #5543: 購読のライブラリは、どのソケットの onclose でも「いまの接続が切れた」と
 * みなして、全部の購読を切り、いまのソケットを閉じる。ブラウザの close は、閉じてから
 * 1〜2 秒遅れて届くことがあるので、そのあいだにつないだ新しい購読が切られ、張り直した
 * 購読もまた、切られたソケットの close で切られる。自分で閉じたときはその場で知らせ、
 * あとから届く close を新しい接続に届かせない。サーバーや回線が切った close は変えない。
 * @param {WebSocket} socket - The socket to change.
 * @returns {WebSocket} The same socket.
 */
const reportOwnCloseAtOnce = (socket) => {
    const nativeClose = socket.close.bind(socket);
    socket.close = (...args) => {
        const { onclose } = socket;
        // 知らせの中でもう一度 close が呼ばれても、2 回は知らせない
        socket.onclose = null;
        socket.onerror = null;
        nativeClose(...args);
        if (onclose) onclose.call(socket, { type: 'close', code: args[0], reason: 'closed by the client' });
    };
    return socket;
};

/**
 * Apply `reportOwnCloseAtOnce` to every socket of the subscription library.
 */
const installSubscriptionSocket = () => {
    AppSyncRealTimeSubscriptionHandshakeLink.createWebSocket = (url, protocol) =>
        reportOwnCloseAtOnce(new WebSocket(url, protocol));
};

module.exports = { installSubscriptionSocket, reportOwnCloseAtOnce };
