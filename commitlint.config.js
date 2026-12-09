module.exports = {
    extends: ['@commitlint/config-conventional'],
    ignores: [message => message.startsWith('chore(release):')]
};
// === Smalruby: Start of Dependabot commit ignore ===
// Dependabot の本文はリリースノートの長い行を含み body-max-line-length に必ず掛かる。
// 人が trailer だけ真似てすり抜けないよう、件名の形も合わせて見る。
// コミットのフックの scripts/check-commit-msg.mjs も、この ignores を読む。
module.exports.ignores.push(
    message =>
        /^ci(\(deps\))?: bump /.test(message) &&
        /^Signed-off-by: dependabot\[bot\]/m.test(message)
);
// === Smalruby: End of Dependabot commit ignore ===
