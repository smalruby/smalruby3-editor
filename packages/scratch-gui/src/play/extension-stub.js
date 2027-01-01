// 拡張機能の本体の代わりに読まれる（webpack.play.config.js が `?<フォルダの名前>` を付けて差しかえる）。
// 理由は extension-registry.js。
/* global __resourceQuery */
module.exports = require('./extension-registry.js').get(__resourceQuery.slice(1));
