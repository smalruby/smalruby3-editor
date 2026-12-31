// scratch-l10n の訳（70 の言語で約 5MB）を、スマホのページ（`/play/`）が使う日本語だけに縮める webpack の loader。
// 使う所は webpack.play.config.js だけ。
const vm = require('vm');

module.exports = function (source) {
    const context = { messages: null };
    vm.runInNewContext(source.replace(/^\s*export default/m, 'messages ='), context);
    if (!context.messages || !context.messages.ja) throw new Error('scratch-l10n has no Japanese messages');
    return `export default ${JSON.stringify({ ja: context.messages.ja })};`;
};
