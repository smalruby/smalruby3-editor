// === Smalruby: This file is Smalruby-specific (commitlint config for CI) ===
// CI の commitlint（.github/workflows/commitlint.yml の wagoid/commitlint-github-action）は
// ./commitlint.config.mjs だけを読み、.js の設定は受けつけない。無いと素の
// @commitlint/config-conventional で検査し、commitlint.config.js の ignores が効かない。
// 決まりは upstream の commitlint.config.js にだけ書き、ここではそれを読んで渡す。
import config from './commitlint.config.js';

export default config;
