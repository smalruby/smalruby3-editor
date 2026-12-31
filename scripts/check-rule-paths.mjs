// Keep the `paths:` of `.claude/rules/*.md` loading where they should, and keep the rules that
// load in every session under Claude Code's combined size limit.
//
// A rule with `paths:` loads only when Claude reads or edits a matching file. Claude Code does not
// warn about a pattern that matches nothing, and `dir/*` does not reach sub-folders. That is how
// `infra/development.md` (the CRITICAL infra rules) stopped loading for every file under
// `infra/<project>/` when its `infra/**` was dropped, and how `task-herder/development.md` never
// loaded for its `.ts` sources (`**/*.js` only). So this script checks:
//
//   1. frontmatter shape: `paths:` as a YAML list of quoted globs (plus an optional `description:`).
//      Broken YAML makes Claude Code ignore `paths:` and load the rule in every session.
//   2. every pattern matches a tracked file, a tracked directory or a path inside a submodule.
//   3. every scoped rule has samples in MUST_LOAD, every sample exists, and every sample matches
//      the rule's patterns. Add samples from the deepest places the rule is for (a file in a
//      sub-folder, each file type), not only the top of the directory.
//   4. CLAUDE.md + the rules without `paths:` stay under ALWAYS_LOADED_LIMIT characters.
//
// Globs are relative to the repository root (the folder that holds `.claude/`), not to the cwd.
// A session started in /app does not load them for files under `.autopilot-worktrees/<n>/`: start
// Claude Code in the worktree, or read the rule yourself.
//
// CLI: node scripts/check-rule-paths.mjs

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { matchesGlob } from 'node:path';
import { fileURLToPath } from 'node:url';

// Claude Code warns when the instruction files loaded at start pass 150,000 characters in total.
// The user's MEMORY.md and ~/.claude files count too, so the repository keeps its share lower.
const ALWAYS_LOADED_LIMIT = 125_000;

// Files that must load each scoped rule (the rule's purpose, not a copy of its patterns).
const MUST_LOAD = {
    '.claude/rules/autopilot/development.md': ['tools/autopilot/src/phases.js', 'tools/autopilot/test/state-machine.test.js', 'bin/autopilot-push', 'docs/autopilot/README.md'],
    '.claude/rules/autopilot/github-api.md': ['tools/autopilot/src/project.js', 'tools/autopilot/src/daemon.js', 'tools/autopilot/src/ci-failures-io.js', 'tools/autopilot/bin/epic-topic', 'bin/bot-gh'],
    '.claude/rules/autopilot/prompts.md': ['tools/autopilot/prompts/autopilot-review.md', 'tools/autopilot/prompts/parts/ask-human.md', 'tools/autopilot/src/worker-rules.js', 'bin/autopilot-worktree', '.claude/skills/check-autopilot/SKILL.md'],
    '.claude/rules/autopilot/state-and-labels.md': ['tools/autopilot/src/phases.js', 'docs/autopilot/state-machine.md', '.claude/skills/autopilot/SKILL.md'],
    '.claude/rules/infra/development.md': ['infra/Dockerfile', 'infra/smalruby-api/lib/smalruby-api-stack.ts', 'infra/smalruby-mesh-v2/lib/mesh-v2-stack.ts', 'infra/smalruby-web-hosting/lib/functions/preview-viewer-request.js'],
    '.claude/rules/infra/smalruby-admin.md': ['infra/smalruby-admin/lib/admin-stack.ts'],
    '.claude/rules/infra/smalruby-api.md': ['infra/smalruby-api/lambda/mesh-zone-get.ts'],
    '.claude/rules/infra/smalruby-bug-report.md': ['infra/smalruby-bug-report/lib/smalruby-bug-report-stack.ts'],
    '.claude/rules/infra/smalruby-classroom.md': ['infra/smalruby-classroom/lib/classroom-stack.ts'],
    '.claude/rules/infra/smalruby-mesh-v2.md': ['infra/smalruby-mesh-v2/lib/appsync-code.ts'],
    '.claude/rules/infra/smalruby-rubytee-relay.md': ['infra/smalruby-rubytee-relay/lib/rubytee-relay-stack.ts'],
    '.claude/rules/infra/smalruby-web-hosting.md': ['infra/smalruby-web-hosting/lib/functions/preview-viewer-response.js'],
    '.claude/rules/ruby/ruby-sdl2.md': ['ruby/ruby-sdl2/ext/sdl2_ext/main.c'],
    '.claude/rules/ruby/smalruby3.md': ['ruby/smalruby3/lib/smalruby3.rb', 'ruby/smalruby3/Gemfile'],
    '.claude/rules/scratch-gui/classroom-ui.md': ['packages/scratch-gui/src/containers/classroom-modal.jsx', 'docs/classroom/ui-ux.md'],
    '.claude/rules/scratch-gui/classroom.md': ['packages/scratch-gui/src/lib/classroom-api.js', 'packages/scratch-gui/src/reducers/classroom.js'],
    '.claude/rules/scratch-gui/development.md': ['packages/scratch-gui/package.json', 'packages/scratch-gui/src/components/modal/modal.jsx'],
    '.claude/rules/scratch-gui/e2e-test.md': ['packages/scratch-gui/test/integration/auto-correct.test.js', 'tools/playwright-verify/README.md', 'tools/autopilot/src/pw-check.js', 'docs/classroom/testing.md'],
    '.claude/rules/scratch-gui/extension-ruby-policy.md': ['packages/scratch-gui/src/lib/ruby-generator/index.js', 'packages/scratch-gui/src/locales/ja.js'],
    '.claude/rules/scratch-gui/japanese-mode.md': ['packages/scratch-gui/src/lib/dncl/dncl-block-check.js', 'packages/scratch-gui/src/containers/ruby-tab/dncl-mode.js', 'packages/scratch-gui/src/lib/genai-dncl-prompt.js', 'packages/scratch-gui/src/components/japanese-right-column/japanese-right-column.jsx', 'packages/scratch-gui/src/components/problem-settings-modal/problem-settings-modal.jsx', 'packages/scratch-gui/test/unit/lib/dncl/japanese-tab-url-params.test.js', 'packages/ja-notation/src/index.js', 'docs/dncl/policy.md', 'docs/smalruby-dncl-spec.ja.md'],
    '.claude/rules/scratch-gui/lessons.md': ['packages/scratch-gui/src/lib/lessons/courses.js', 'packages/scratch-gui/test/unit/lib/lessons/published-courses.json', 'docs/lessons/design.md'],
    '.claude/rules/scratch-gui/mesh.md': ['packages/scratch-vm/src/extensions/scratch3_mesh_v2/mesh-service.js', 'packages/scratch-vm/test/unit/extension_mesh_v2.js', 'packages/scratch-gui/src/reducers/mesh-v2.js', 'packages/scratch-gui/src/lib/mesh-practice/partner.js', 'packages/scratch-gui/src/components/connection-modal/mesh-v2-initial-step.jsx', 'packages/scratch-gui/src/components/mesh-status-popup/mesh-status-popup.jsx', 'packages/scratch-gui/src/lib/classroom-mesh-connect.js', 'infra/smalruby-mesh-v2/lib/mesh-v2-stack.ts', 'docs/mesh-v2/cost.md'],
    '.claude/rules/scratch-gui/mobile-ui.md': ['packages/scratch-gui/src/components/mobile-bottom-tabs/index.js', 'packages/scratch-gui/src/lib/use-is-mobile-gui.js', 'packages/scratch-gui/src/lib/mobile-orientation-gate-state.js', 'docs/mobile-ui/playwright.md'],
    '.claude/rules/scratch-gui/modals.md': ['packages/scratch-gui/src/components/modal/modal.css', 'packages/scratch-gui/src/components/bug-report-modal/bug-report-modal.css', 'packages/scratch-gui/src/components/connection-modal/mesh-v2-initial-step.jsx', 'packages/scratch-gui/src/containers/classroom-modal.jsx'],
    '.claude/rules/scratch-gui/ruby-mode.md': ['packages/scratch-gui/src/lib/ruby-to-blocks-converter/index.js', 'packages/scratch-gui/src/containers/ruby-tab.jsx'],
    '.claude/rules/scratch-gui/stable-ui.md': ['packages/scratch-vm/src/extensions/scratch3_mesh_v2/index.js', 'packages/scratch-gui/src/components/menu-bar/menu-bar.jsx', 'packages/scratch-gui/src/containers/gui.jsx', 'packages/scratch-gui/src/css/colors.css', 'packages/scratch-gui/src/locales/ja.js', 'docs/design-system/components/buttons.md'],
    '.claude/rules/scratch-gui/testing.md': ['packages/scratch-gui/test/integration/auto-correct.test.js', 'packages/scratch-gui/src/lib/url-params.js'],
    '.claude/rules/scratch-render/development.md': ['packages/scratch-render/src/Drawable.js'],
    '.claude/rules/scratch-svg-renderer/development.md': ['packages/scratch-svg-renderer/src/bitmap-adapter.js'],
    '.claude/rules/scratch-vm/development.md': ['packages/scratch-vm/src/virtual-machine.js', 'packages/scratch-vm/package.json'],
    '.claude/rules/task-herder/development.md': ['packages/task-herder/src/CancelReason.ts', 'packages/task-herder/package.json'],
    '.claude/rules/upstream-cherry-pick.md': ['.upstream-merge-history.json', '.claude/skills/upstream-merge/SKILL.md'],
    '.claude/rules/upstream-tracking.md': ['.upstream-merge-history.json', '.claude/skills/upstream-merge/SKILL.md'],
};

/**
 * Read the frontmatter of a rule.
 * @param {string} text the rule file
 * @returns {{paths: string[]|null, errors: string[]}} paths (null without frontmatter) and shape errors
 */
const parseFrontmatter = (text) => {
    const m = text.match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) return { paths: null, errors: text.startsWith('---') ? ['frontmatter is not closed by ---'] : [] };
    const errors = [];
    const paths = [];
    let inPaths = false;
    for (const line of m[1].split('\n')) {
        if (line === 'paths:') {
            inPaths = true;
        } else if (/^description: /.test(line)) {
            inPaths = false;
        } else if (inPaths && /^ {2}- "[^"]+"$/.test(line)) {
            paths.push(line.slice(5, -1));
        } else {
            errors.push(`unexpected frontmatter line: ${line}`);
        }
    }
    if (paths.length === 0) errors.push('frontmatter has no paths');
    return { paths, errors };
};

/**
 * Whether a pattern points at something in the repository.
 * @param {string} pattern a glob from `paths:`
 * @param {{files: string[], dirs: string[], submodules: string[]}} repo tracked files, their folders, submodule paths
 * @returns {boolean} true when it matches a file, a folder or a path inside a submodule
 */
const patternHits = (pattern, repo) => {
    const glob = pattern.replace(/\/$/, '');
    if (repo.submodules.some((s) => glob === s || glob.startsWith(`${s}/`))) return true;
    return repo.files.some((f) => matchesGlob(f, glob)) || repo.dirs.some((d) => matchesGlob(d, glob));
};

/**
 * Check the rules.
 * @param {{files: string[], submodules: string[], read: (path: string) => string}} repo the repository
 * @param {object} mustLoad rule path -> files that must load it
 * @returns {string[]} problems, one per line
 */
const checkRules = (repo, mustLoad = MUST_LOAD) => {
    const dirs = [...new Set(repo.files.flatMap((f) => f.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))))];
    const ctx = { ...repo, dirs };
    const problems = [];
    let alwaysLoaded = 0;
    const always = [];
    const rules = repo.files.filter((f) => f.startsWith('.claude/rules/') && f.endsWith('.md'));
    for (const rule of rules) {
        const text = repo.read(rule);
        const { paths, errors } = parseFrontmatter(text);
        errors.forEach((e) => problems.push(`${rule}: ${e}`));
        if (!paths) {
            alwaysLoaded += text.length;
            always.push([text.length, rule]);
            if (mustLoad[rule]) problems.push(`${rule}: has samples in MUST_LOAD but no paths`);
            continue;
        }
        for (const p of paths) {
            if (!patternHits(p, ctx)) problems.push(`${rule}: "${p}" matches nothing in the repository`);
        }
        const samples = mustLoad[rule];
        if (!samples) {
            problems.push(`${rule}: add the files that must load it to MUST_LOAD in scripts/check-rule-paths.mjs`);
            continue;
        }
        for (const s of samples) {
            const inSubmodule = repo.submodules.some((m) => s.startsWith(`${m}/`));
            if (!inSubmodule && !repo.files.includes(s)) problems.push(`${rule}: sample ${s} does not exist (moved?)`);
            if (!paths.some((p) => matchesGlob(s, p))) problems.push(`${rule}: does not load for ${s}`);
        }
    }
    for (const rule of Object.keys(mustLoad)) {
        if (!rules.includes(rule)) problems.push(`${rule}: in MUST_LOAD but the rule does not exist`);
    }
    if (repo.files.includes('CLAUDE.md')) alwaysLoaded += repo.read('CLAUDE.md').length;
    if (alwaysLoaded > ALWAYS_LOADED_LIMIT) {
        const top = always.sort((a, b) => b[0] - a[0]).slice(0, 5).map(([n, r]) => `${r} (${n})`).join(', ');
        problems.push(`CLAUDE.md + rules without paths: ${alwaysLoaded} characters > ${ALWAYS_LOADED_LIMIT}. Scope a rule with paths or move text to docs/. Largest: ${top}`);
    }
    return problems;
};

const git = (args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const main = () => {
    const staged = git(['-c', 'core.quotePath=false', 'ls-files', '-s', '-z']).split('\0').filter(Boolean);
    const submodules = staged.filter((l) => l.startsWith('160000 ')).map((l) => l.split('\t')[1]);
    const files = staged.map((l) => l.split('\t')[1]).filter((f) => !submodules.includes(f));
    const problems = checkRules({ files, submodules, read: (p) => readFileSync(p, 'utf8') });
    if (problems.length > 0) {
        console.error(`check-rule-paths: ${problems.length} problem(s)\n${problems.map((p) => `  ${p}`).join('\n')}`);
        process.exit(1);
    }
    console.log('check-rule-paths: ok');
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

export { ALWAYS_LOADED_LIMIT, MUST_LOAD, checkRules, parseFrontmatter, patternHits };
