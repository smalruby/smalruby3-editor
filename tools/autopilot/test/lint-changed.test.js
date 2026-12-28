'use strict';
const test = require('node:test');
const assert = require('node:assert');
const lc = require('../src/lint-changed');

const VM_LINT =
    'eslint && format-message lint -e customrules -c .format-message-lint.json src/**/*.js && prettier --check .';
const GUI_LINT = 'eslint --max-warnings 0 && prettier --check .';

test('packageDirOf: packages / infra / tools/autopilot だけをパッケージにする', () => {
    assert.equal(lc.packageDirOf('packages/scratch-gui/src/a.jsx'), 'packages/scratch-gui');
    assert.equal(lc.packageDirOf('infra/smalruby-api/lambda/x.ts'), 'infra/smalruby-api');
    assert.equal(lc.packageDirOf('tools/autopilot/src/phases.js'), 'tools/autopilot');
    assert.equal(lc.packageDirOf('docs/autopilot/README.md'), null);
    assert.equal(lc.packageDirOf('packages/README.md'), null);
    assert.equal(lc.packageDirOf('bin/lint-changed'), null);
});

test('groupByPackage: パッケージごとに相対パスへ分け、重複を除く', () => {
    const g = lc.groupByPackage([
        'packages/scratch-gui/src/a.jsx',
        'packages/scratch-gui/src/a.jsx',
        'packages/scratch-vm/src/b.js',
        'docs/x.md',
    ]);
    assert.deepEqual(g.packages, {
        'packages/scratch-gui': ['src/a.jsx'],
        'packages/scratch-vm': ['src/b.js'],
    });
    assert.deepEqual(g.root, ['docs/x.md']);
});

test('formatMessageArgs: lint スクリプトから glob を除いた format-message lint の引数を取る', () => {
    assert.deepEqual(lc.formatMessageArgs(VM_LINT), ['-e', 'customrules', '-c', '.format-message-lint.json']);
    assert.equal(lc.formatMessageArgs(GUI_LINT), null);
    assert.equal(lc.formatMessageArgs(''), null);
});

test('packageCommands: eslint は lint 対象の拡張子だけ・設定の無いパッケージは飛ばす', () => {
    const cmds = lc.packageCommands('packages/scratch-gui', ['src/a.jsx', 'src/b.css', 'README.md'], {
        hasEslintConfig: true,
        lintScript: GUI_LINT,
    });
    assert.deepEqual(cmds, [
        {
            cwd: 'packages/scratch-gui',
            args: ['npx', 'eslint', '--max-warnings', '0', '--no-warn-ignored', 'src/a.jsx'],
        },
        {
            cwd: 'packages/scratch-gui',
            args: [
                'npx',
                'prettier',
                '--check',
                '--ignore-unknown',
                '--no-error-on-unmatched-pattern',
                'src/a.jsx',
                'src/b.css',
                'README.md',
            ],
        },
    ]);
    assert.deepEqual(
        lc.packageCommands('infra/smalruby-api', ['lambda/x.ts'], { hasEslintConfig: false, lintScript: '' }),
        [],
    );
});

test('packageCommands: scratch-vm の format-message は src/**/*.js を変えたときだけ', () => {
    const info = { hasEslintConfig: true, lintScript: VM_LINT };
    const withSrc = lc.packageCommands('packages/scratch-vm', ['src/engine/x.js', 'test/unit/y.js'], info);
    assert.deepEqual(
        withSrc.map(c => c.args.slice(0, 3)),
        [
            ['npx', 'eslint', '--no-warn-ignored'],
            ['npx', 'format-message', 'lint'],
            ['npx', 'prettier', '--check'],
        ],
    );
    assert.deepEqual(withSrc[1].args.slice(-1), ['src/engine/x.js']);
    const testOnly = lc.packageCommands('packages/scratch-vm', ['test/unit/y.js'], info);
    assert.equal(
        testOnly.some(c => c.args[1] === 'format-message'),
        false,
    );
});

test('packageCommands: format-message は全体の lint と同じく sh の glob に合うファイルだけ', () => {
    const info = { hasEslintConfig: true, lintScript: VM_LINT };
    const deep = lc.packageCommands(
        'packages/scratch-vm',
        ['src/index.js', 'src/extensions/scratch3_mesh_v2/index.js', 'src/engine/runtime.js'],
        info,
    );
    const fm = deep.find(c => c.args[1] === 'format-message');
    assert.deepEqual(fm.args.slice(-1), ['src/engine/runtime.js']);
    const onlyDeep = lc.packageCommands('packages/scratch-vm', ['src/extensions/scratch3_mesh_v2/index.js'], info);
    assert.equal(
        onlyDeep.some(c => c.args[1] === 'format-message'),
        false,
    );
});

test('shGlobMatch: ** も * と同じで / をまたがない（globstar の無い sh）', () => {
    assert.equal(lc.shGlobMatch('src/**/*.js', 'src/engine/runtime.js'), true);
    assert.equal(lc.shGlobMatch('src/**/*.js', 'src/index.js'), false);
    assert.equal(lc.shGlobMatch('src/**/*.js', 'src/a/b/c.js'), false);
    assert.equal(lc.shGlobMatch('src/**/*.js', 'src/engine/runtime.jsx'), false);
    assert.deepEqual(lc.formatMessageGlobs(VM_LINT), ['src/**/*.js']);
    assert.deepEqual(lc.formatMessageGlobs(GUI_LINT), []);
});

test('eslintMaxWarnings: パッケージの lint の eslint に合わせ、lint に eslint が無ければ 0', () => {
    assert.equal(lc.eslintMaxWarnings(GUI_LINT), '0');
    assert.equal(lc.eslintMaxWarnings(VM_LINT), null);
    assert.equal(lc.eslintMaxWarnings('eslint'), null);
    assert.equal(lc.eslintMaxWarnings(''), '0');
    assert.equal(lc.eslintMaxWarnings('eslint --max-warnings=3 .'), '3');
    // upstream の scratch-render は警告を許す（lint は `eslint` だけ）ので付けない
    const render = lc.packageCommands('packages/scratch-render', ['src/a.js'], {
        hasEslintConfig: true,
        lintScript: 'eslint',
    });
    assert.deepEqual(render[0].args, ['npx', 'eslint', '--no-warn-ignored', 'src/a.js']);
});

test('rootCommands: 秘密の検査と rules の paths の検査はいつも・hosting のテストは対象を変えたときだけ', () => {
    assert.deepEqual(
        lc.rootCommands(['docs/x.md']).map(c => c.args),
        [
            ['npm', 'run', 'lint:secrets'],
            ['npm', 'run', 'lint:rules'],
        ],
    );
    assert.deepEqual(
        lc.rootCommands(['scripts/hosting/dns-compare.mjs']).map(c => c.args),
        [
            ['npm', 'run', 'lint:secrets'],
            ['npm', 'run', 'lint:rules'],
            ['npm', 'run', 'test:hosting-scripts'],
        ],
    );
    assert.equal(
        lc.rootCommands(['scripts/precompress-assets.mjs']).length,
        3,
    );
});

test('rootCommands: コミットのフックまわりを変えたときだけ、そのテストを node --test で直接流す', () => {
    const hooks = ['node', '--test', 'scripts/githooks.test.mjs'];
    for (const f of [
        '.githooks/pre-commit',
        '.husky/pre-commit',
        'scripts/githooks.test.mjs',
    ]) {
        assert.deepEqual(lc.rootCommands([f]).map(c => c.args).at(-1), hooks, f);
    }
    for (const f of ['scripts/check-dev-bypass-token.mjs', 'commitlint.config.js']) {
        assert.equal(lc.rootCommands([f]).length, 2, f);
    }
});

test('rootCommands: scratch-gui の CSS・z-index の検査を変えたときだけ、scratch-gui で lint:z-index を流す（#3781）', () => {
    for (const f of [
        'packages/scratch-gui/src/components/mobile-gui/mobile-gui.css',
        'packages/scratch-gui/src/css/smalruby-z-index.css',
        'packages/scratch-gui/scripts/check-z-index.mjs',
        'packages/scratch-gui/.prettierignore',
    ]) {
        assert.deepEqual(lc.rootCommands([f]).at(-1), {
            cwd: 'packages/scratch-gui',
            args: ['npm', 'run', 'lint:z-index'],
        }, f);
    }
    for (const f of ['packages/scratch-gui/src/lib/a.js', 'packages/scratch-vm/src/a.css', 'docs/x.css']) {
        assert.ok(!lc.rootCommands([f]).some(c => c.args.includes('lint:z-index')), f);
    }
});

test('rootCommands: クラス管理の画面かカタログを変えたときだけ、data-testid のずれを知らせる（#5383）', () => {
    const check = ['bin/screen-catalog', 'check'];
    for (const f of [
        'docs/classroom/screens/student-seat.md',
        'packages/scratch-gui/src/components/classroom-modal/student-seat-selector.jsx',
        'packages/scratch-gui/src/components/classroom-teacher-modal/teacher-avatar-menu.jsx',
    ]) {
        assert.deepEqual(lc.rootCommands([f]).slice(2).map(c => c.args), [check], f);
    }
    assert.deepEqual(lc.rootCommands(['tools/screen-catalog/catalog.mjs']).slice(2).map(c => c.args), [
        ['node', '--test', 'tools/screen-catalog/test/catalog.test.mjs'],
        check,
    ]);
    for (const f of ['docs/classroom/README.md', 'packages/scratch-gui/src/components/gui/gui.jsx']) {
        assert.equal(lc.rootCommands([f]).length, 2, f);
    }
});

test('planCommands: 変えたファイルが無ければ空', () => {
    assert.deepEqual(lc.planCommands([], {}), []);
});

test('planCommands: scratch-gui のファイルだけなら scratch-vm の lint は走らない', () => {
    const infos = {
        'packages/scratch-gui': { hasEslintConfig: true, lintScript: GUI_LINT },
        'packages/scratch-vm': { hasEslintConfig: true, lintScript: VM_LINT },
    };
    const cmds = lc.planCommands(['packages/scratch-gui/src/a.jsx'], infos);
    assert.equal(
        cmds.some(c => c.cwd === 'packages/scratch-vm'),
        false,
    );
    assert.deepEqual(
        cmds.map(c => c.cwd),
        ['.', '.', 'packages/scratch-gui', 'packages/scratch-gui'],
    );
});

test('formatCommand: dry-run 用の 1 行', () => {
    assert.equal(lc.formatCommand({ cwd: '.', args: ['npm', 'run', 'lint:secrets'] }), 'npm run lint:secrets');
    assert.equal(
        lc.formatCommand({ cwd: 'packages/x', args: ['npx', 'eslint', 'a b.js'] }),
        "(cd packages/x && npx eslint 'a b.js')",
    );
});

test('parseArgs: --base と --dry-run', () => {
    assert.deepEqual(lc.parseArgs(['--base', 'topic/x', '--dry-run']), { base: 'topic/x', dryRun: true, help: false });
    assert.deepEqual(lc.parseArgs([]), { base: null, dryRun: false, help: false });
    assert.throws(() => lc.parseArgs(['--base']));
    assert.throws(() => lc.parseArgs(['--nope']));
});

test('baseCandidates: origin/ を先に試す', () => {
    assert.deepEqual(lc.baseCandidates(null, {}), ['origin/develop']);
    assert.deepEqual(lc.baseCandidates(null, { AUTOPILOT_BASE_BRANCH: 'topic/a' }), ['origin/topic/a']);
    assert.deepEqual(lc.baseCandidates('topic/a', {}), ['origin/topic/a', 'topic/a']);
    assert.deepEqual(lc.baseCandidates('origin/develop', {}), ['origin/develop']);
});

test('main: 失敗したコマンドがあれば 1 を返し、失敗したものを出す', () => {
    const out = [];
    const ran = [];
    const deps = {
        changedFiles: () => ['packages/scratch-gui/src/a.jsx'],
        packageInfo: () => ({ hasEslintConfig: true, lintScript: GUI_LINT }),
        run: cmd => {
            ran.push(cmd);
            return cmd.args[1] === 'eslint' ? 1 : 0;
        },
        log: s => out.push(s),
    };
    assert.equal(lc.main([], deps), 1);
    assert.equal(ran.length, 4);
    assert.ok(out.some(s => s.includes('failed') && s.includes('eslint')));
});

test('main: --dry-run は実行せず、変えたファイルが無ければ 0', () => {
    const out = [];
    const deps = {
        changedFiles: () => ['packages/scratch-gui/src/a.jsx'],
        packageInfo: () => ({ hasEslintConfig: true, lintScript: GUI_LINT }),
        run: () => {
            throw new Error('should not run');
        },
        log: s => out.push(s),
    };
    assert.equal(lc.main(['--dry-run'], deps), 0);
    assert.ok(out.includes('npm run lint:secrets'));
    assert.equal(lc.main([], { ...deps, changedFiles: () => [] }), 0);
});

test('assignmentUnitDirs: assignments/src/<単元>/ の中のファイルから単元のディレクトリを取る（#4307）', () => {
    assert.deepEqual(
        lc.assignmentUnitDirs([
            'assignments/src/hs-info1-worksheet/index.html',
            'assignments/src/hs-info1-worksheet/check.test.mjs',
            'assignments/src/first-step/pages/a.html',
            'assignments/src/check-public.mjs',
            'assignments/README.md',
            'docs/x.md',
        ]),
        ['assignments/src/first-step', 'assignments/src/hs-info1-worksheet'],
    );
    assert.deepEqual(lc.assignmentUnitDirs(['docs/x.md']), []);
});

test('rootCommands: 単元の検査のテストがあれば node --test で流す・無ければ流さない（#4307）', () => {
    const tests = ['assignments/src/hs-info1-worksheet/check.test.mjs'];
    assert.deepEqual(lc.rootCommands(['assignments/src/hs-info1-worksheet/index.html'], tests).at(-1), {
        cwd: '.',
        args: ['node', '--test', ...tests],
    });
    assert.equal(lc.rootCommands(['assignments/src/first-step/a.html'], []).length, 2);
    assert.equal(lc.rootCommands(['assignments/src/first-step/a.html']).length, 2);
});

test('main: 変えた単元のディレクトリの *.test.mjs を探して流す（#4307）', () => {
    const asked = [];
    const out = [];
    const deps = {
        changedFiles: () => ['assignments/src/hs-info1-worksheet/index.html', 'assignments/src/first-step/a.html'],
        packageInfo: () => ({ hasEslintConfig: false, lintScript: '' }),
        assignmentTestFiles: dir => {
            asked.push(dir);
            return dir.endsWith('hs-info1-worksheet') ? [`${dir}/check.test.mjs`] : [];
        },
        run: () => 0,
        log: s => out.push(s),
    };
    assert.equal(lc.main(['--dry-run'], deps), 0);
    assert.deepEqual(asked, ['assignments/src/first-step', 'assignments/src/hs-info1-worksheet']);
    assert.ok(out.includes('node --test assignments/src/hs-info1-worksheet/check.test.mjs'));
});

test('readAssignmentTestFiles: ディレクトリの直下の *.test.mjs を並べる・無いディレクトリは空（#4307）', () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-assign-'));
    const dir = path.join(root, 'assignments/src/u1');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'b.test.mjs'), '');
    fs.writeFileSync(path.join(dir, 'a.test.mjs'), '');
    fs.writeFileSync(path.join(dir, 'check.mjs'), '');
    try {
        assert.deepEqual(lc.readAssignmentTestFiles(root, 'assignments/src/u1'), [
            'assignments/src/u1/a.test.mjs',
            'assignments/src/u1/b.test.mjs',
        ]);
        assert.deepEqual(lc.readAssignmentTestFiles(root, 'assignments/src/none'), []);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('assignmentUnitDirs: assignments/src/ の直下の共有のファイルを変えたら全部の単元を返す（#4307）', () => {
    const all = ['assignments/src/first-step', 'assignments/src/hs-info1-worksheet'];
    assert.deepEqual(lc.assignmentUnitDirs(['assignments/src/check-public.mjs'], all), all);
    assert.deepEqual(lc.assignmentUnitDirs(['assignments/src/check-public.mjs']), []);
    assert.deepEqual(lc.assignmentUnitDirs(['assignments/README.md', 'assignments/src/first-step/a.html'], all), [
        'assignments/src/first-step',
    ]);
});

test('main: 共有のファイルを変えたときだけ単元の一覧を読む（#4307）', () => {
    let listed = 0;
    const out = [];
    const deps = {
        changedFiles: () => ['assignments/src/check-public.mjs'],
        packageInfo: () => ({ hasEslintConfig: false, lintScript: '' }),
        assignmentUnits: () => {
            listed += 1;
            return ['assignments/src/hs-info1-worksheet'];
        },
        assignmentTestFiles: dir => [`${dir}/check.test.mjs`],
        run: () => 0,
        log: s => out.push(s),
    };
    assert.equal(lc.main(['--dry-run'], deps), 0);
    assert.equal(listed, 1);
    assert.ok(out.includes('node --test assignments/src/hs-info1-worksheet/check.test.mjs'));
    assert.equal(lc.main(['--dry-run'], { ...deps, changedFiles: () => ['docs/x.md'] }), 0);
    assert.equal(listed, 1);
});

test('readAssignmentUnits: assignments/src/ の直下のディレクトリだけを並べる・無ければ空（#4307）', () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-units-'));
    try {
        assert.deepEqual(lc.readAssignmentUnits(root), []);
        fs.mkdirSync(path.join(root, 'assignments/src/b-unit'), { recursive: true });
        fs.mkdirSync(path.join(root, 'assignments/src/a-unit'), { recursive: true });
        fs.writeFileSync(path.join(root, 'assignments/src/check-public.mjs'), '');
        assert.deepEqual(lc.readAssignmentUnits(root), ['assignments/src/a-unit', 'assignments/src/b-unit']);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
