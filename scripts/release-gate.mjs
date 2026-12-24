// Release gate: decide, from the changed files and the time, when a change may go to production.
//
// Categories (from the changed files):
//   A  nothing deploys. Every file is in the `paths-ignore` of `.github/workflows/ci-cd.yml`
//      (read from the workflow itself, so the list is kept in one place).
//   B  infra only. No update notice in the editor. The infra used in lessons
//      (`PROTECTED_INFRA_DIRS`: the mesh, the hosting, the classroom, the general API with the
//      mesh domain, and Rubytee) is "protected": it must not go out during class hours.
//   C  the editor changes (CI/CD deploys and the editor shows the update notice). Must not go
//      out during class hours.
//
// Class hours come only from the environment variable `CLASS_HOURS` ("days times", e.g.
// `mon-fri 08:00-17:00`), the same format as the editor's `packages/scratch-gui/src/lib/class-hours.js`.
// Unset or unreadable: the default `mon-fri 08:00-17:00`. CI runs in UTC, so the time is read on
// the Asia/Tokyo wall clock. There is no lunch window, and holidays count as weekdays (safe side).
// The scheduled run of the `release-gate` job runs `release-gate.test.mjs` before it deploys, so that
// test must not depend on the editor's files; the comparison with `class-hours.js` lives in
// `release-gate-editor.test.mjs` (run only by `npm run test:ci-scripts`).
//
// CLI:
//   node scripts/release-gate.mjs [--now <ISO time>] [--workflow <ci-cd.yml>]
//       [--listed-files <n> --changed-files <m>] [<file>...]
//   (no files as arguments: newline-separated files from stdin; an empty list is an error)
// Prints the decision as JSON (see `releaseDecision`). With `--listed-files <n> --changed-files <m>`
// (a PR: the files listed by the API, old paths not counted, and `changed_files`), fewer listed than
// changed means the list was cut short, and the PR waits for after school.
//   node scripts/release-gate.mjs --window [--now <ISO time>] [--projects <name>,...]
// The deploy side (#4296): no files, only whether now is in class hours and when they end
// (see `classWindow`). With --projects, also which infra projects go now and which wait.
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const DEFAULT_CLASS_HOURS = 'mon-fri 08:00-17:00';
export const TIME_ZONE = 'Asia/Tokyo';
export const PROTECTED_INFRA_DIRS = [
    'infra/smalruby-mesh-v2/',
    'infra/smalruby-web-hosting/',
    'infra/smalruby-classroom/',
    'infra/smalruby-api/',
    'infra/smalruby-rubytee-relay/'
];
// The CDK project names (`infra/<name>/`) of the protected directories.
export const PROTECTED_INFRA_PROJECTS = PROTECTED_INFRA_DIRS.map(d => d.split('/')[1]);

const INFRA_DIR = 'infra/';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_WORKFLOW = path.join(ROOT, '.github/workflows/ci-cd.yml');

// ---- paths-ignore -------------------------------------------------------------------------

const indentOf = line => line.length - line.trimStart().length;

const unquote = s => {
    const t = s.replace(/\s+#.*$/, '').trim();
    const m = /^(['"])(.*)\1$/.exec(t);
    return m ? m[2] : t;
};

/**
 * Read `on.push.paths-ignore` from the text of a workflow file.
 * Only the block list form (`- 'pattern'`) that ci-cd.yml uses is supported.
 * @param {string} yaml - The workflow file.
 * @returns {Array<string>} The patterns.
 */
export const readPathsIgnore = yaml => {
    const lines = yaml.split(/\r?\n/);
    const on = lines.findIndex(l => /^on:\s*$/.test(l));
    // The `on:` block ends at the next top-level key (`jobs:` etc.); look for `push:` only inside it.
    let onEnd = on < 0 ? -1 : lines.findIndex((l, i) => i > on && /^\S/.test(l) && !l.startsWith('#'));
    if (onEnd < 0) onEnd = lines.length;
    const push = on < 0 ? -1 : lines.findIndex((l, i) => i > on && i < onEnd && /^\s+push:\s*$/.test(l));
    if (push < 0) throw new Error('release-gate: no on.push in the workflow (paths-ignore not found)');
    const pushIndent = indentOf(lines[push]);
    const patterns = [];
    let inList = false;
    let listIndent = -1;
    for (let i = push + 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() === '' || line.trim().startsWith('#')) continue;
        const indent = indentOf(line);
        if (indent <= pushIndent) break;
        if (!inList) {
            if (/^\s+paths-ignore:\s*$/.test(line)) {
                inList = true;
                listIndent = indent;
            }
            continue;
        }
        const item = /^\s+-\s+(.*)$/.exec(line);
        // The list ends at the next key (`branches:` etc.) or at a shallower line.
        if (!item || indent < listIndent) break;
        patterns.push(unquote(item[1]));
    }
    if (!inList || patterns.length === 0) {
        throw new Error('release-gate: on.push.paths-ignore is missing or empty in the workflow');
    }
    if (patterns.some(p => p.startsWith('!'))) {
        throw new Error('release-gate: negated patterns (!) in paths-ignore are not supported');
    }
    // `?` and `+` (zero-or-one / one-or-more of the preceding character) and `[...]` are not
    // supported by matchesGlob. Fail loudly rather than sort a deploying file into A.
    const unsupported = patterns.find(p => /[?+[\]]/.test(p));
    if (unsupported) {
        throw new Error(`release-gate: unsupported pattern in paths-ignore: ${unsupported}`);
    }
    return patterns;
};

const escapeRegExp = s => s.replace(/[.+^${}()|[\]\\]/g, '\\$&');

/**
 * Whether a path matches a GitHub Actions filter pattern (`*` = any characters but `/`,
 * `**` = any characters, `**` followed by `/` = any directories including none).
 * `?`, `+` and `[...]` are not supported (readPathsIgnore rejects them).
 * @param {string} file - Path from the repository root.
 * @param {string} pattern - The filter pattern.
 * @returns {boolean} True when it matches.
 */
export const matchesGlob = (file, pattern) => {
    let re = '';
    for (let i = 0; i < pattern.length; i++) {
        const c = pattern[i];
        if (c === '*' && pattern[i + 1] === '*' && pattern[i + 2] === '/') {
            // `**/README.md` also matches `README.md` at the root.
            re += '(?:.*/)?';
            i += 2;
        } else if (c === '*' && pattern[i + 1] === '*') {
            re += '.*';
            i++;
        } else if (c === '*') {
            re += '[^/]*';
        } else {
            re += escapeRegExp(c);
        }
    }
    return new RegExp(`^${re}$`).test(file);
};

const normalizeFiles = files =>
    files.map(f => String(f).trim().replace(/^\.\//, '')).filter(f => f !== '');

/**
 * Sort the changed files into A / B / C.
 * @param {Array<string>} files - Changed files from the repository root.
 * @param {Array<string>} pathsIgnore - `paths-ignore` of ci-cd.yml.
 * @returns {{category: string, deployedFiles: Array<string>, infraFiles: Array<string>,
 *     protectedInfraFiles: Array<string>}} The category and the files that decided it.
 */
export const classifyFiles = (files, pathsIgnore) => {
    const list = normalizeFiles(files);
    const deployedFiles = list.filter(f => !pathsIgnore.some(p => matchesGlob(f, p)));
    const infraFiles = list.filter(f => f.startsWith(INFRA_DIR));
    const protectedInfraFiles = infraFiles.filter(f => PROTECTED_INFRA_DIRS.some(d => f.startsWith(d)));
    let category = 'A';
    if (deployedFiles.length > 0) category = 'C';
    else if (infraFiles.length > 0) category = 'B';
    return {category, deployedFiles, infraFiles, protectedInfraFiles};
};

// ---- CLASS_HOURS (keep in step with packages/scratch-gui/src/lib/class-hours.js) -----------

const toMinutes = hhmm => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
    if (!m) return null;
    const hours = Number(m[1]);
    const minutes = Number(m[2]);
    if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return null;
    return (hours * 60) + minutes;
};

/**
 * Read a `CLASS_HOURS` value.
 * @param {string} text - E.g. `mon-fri 08:00-17:00`.
 * @returns {?{days: Array<number>, start: number, end: number}} Days (0 is Sunday) and minutes
 *     from midnight; null when it cannot be read.
 */
export const parseClassHours = text => {
    if (typeof text !== 'string') return null;
    const m = /^\s*([a-z]{3})(?:-([a-z]{3}))?\s+(\d{1,2}:\d{2})-(\d{1,2}:\d{2})\s*$/i.exec(text);
    if (!m) return null;
    const from = DAYS.indexOf(m[1].toLowerCase());
    const to = DAYS.indexOf((m[2] || m[1]).toLowerCase());
    const start = toMinutes(m[3]);
    const end = toMinutes(m[4]);
    if (from < 0 || to < 0 || start === null || end === null || start >= end) return null;
    const days = [];
    for (let d = from; ; d = (d + 1) % 7) {
        days.push(d);
        if (d === to) break;
    }
    return {days, start, end};
};

/**
 * The `CLASS_HOURS` value that is used: the given one if it can be read, else the default.
 * @param {string} [text] - The `CLASS_HOURS` value.
 * @returns {string} The setting in use.
 */
export const effectiveClassHours = text => (parseClassHours(text) ? text.trim() : DEFAULT_CLASS_HOURS);

/**
 * The day of the week and the minutes from midnight on a wall clock.
 * @param {Date} date - The time.
 * @param {string} [timeZone] - IANA time zone.
 * @returns {{day: number, minutes: number}} Day (0 is Sunday) and minutes from midnight.
 */
export const wallClock = (date, timeZone = TIME_ZONE) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date).map(p => [p.type, p.value]));
    return {
        day: DAYS.indexOf(parts.weekday.toLowerCase()),
        minutes: (Number(parts.hour) * 60) + Number(parts.minute)
    };
};

/**
 * Whether a time is in class hours (on the Asia/Tokyo wall clock).
 * @param {Date} now - The time.
 * @param {string} [text] - The `CLASS_HOURS` value; unset or unreadable means the default.
 * @returns {boolean} True in class hours.
 */
export const isClassHours = (now, text) => {
    const hours = parseClassHours(effectiveClassHours(text));
    const {day, minutes} = wallClock(now);
    return hours.days.includes(day) && minutes >= hours.start && minutes < hours.end;
};

// ---- the deploy side (#4296) -------------------------------------------------------------

const pad2 = n => String(n).padStart(2, '0');

/**
 * A time as `YYYY-MM-DD HH:MM` on the Asia/Tokyo wall clock.
 * @param {Date} date - The time.
 * @returns {string} The local time.
 */
const formatLocal = date => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(date).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day} ${pad2(parts.hour)}:${parts.minute}`;
};

/**
 * Whether production may be deployed now, and when class hours end. Class hours never span
 * midnight (start < end), so in class hours they end later on the same day.
 * @param {Date} now - The time.
 * @param {string} [classHours] - The `CLASS_HOURS` value; unset or unreadable means the default.
 * @returns {{classHours: boolean, canReleaseNow: boolean, opensAt: ?string, opensAtLocal: ?string,
 *     now: string, classHoursSetting: string, timeZone: string}} `opensAt` (ISO) and
 *     `opensAtLocal` (Asia/Tokyo) are null outside class hours.
 */
export const classWindow = (now, classHours) => {
    const setting = effectiveClassHours(classHours);
    const inClass = isClassHours(now, classHours);
    let opensAt = null;
    if (inClass) {
        const {end} = parseClassHours(setting);
        const {minutes} = wallClock(now);
        // Asia/Tokyo is a whole number of hours from UTC, so whole minutes line up.
        opensAt = new Date((Math.floor(now.getTime() / 60000) + (end - minutes)) * 60000);
    }
    return {
        classHours: inClass,
        canReleaseNow: !inClass,
        opensAt: opensAt ? opensAt.toISOString() : null,
        opensAtLocal: opensAt ? formatLocal(opensAt) : null,
        now: now.toISOString(),
        classHoursSetting: setting,
        timeZone: TIME_ZONE
    };
};

/**
 * Split the infra projects to deploy to production into those that go now and those that
 * wait for after school (mesh-v2 and web-hosting in class hours).
 * @param {Array<string>} names - CDK project names (`infra/<name>/`).
 * @param {boolean} inClass - Whether now is in class hours.
 * @returns {{now: Array<string>, deferred: Array<string>}} The two lists, in the given order.
 */
export const splitInfraProjects = (names, inClass) => {
    const list = names.map(n => String(n).trim()).filter(n => n !== '');
    const held = n => inClass && PROTECTED_INFRA_PROJECTS.includes(n);
    return {now: list.filter(n => !held(n)), deferred: list.filter(held)};
};

// ---- decision -----------------------------------------------------------------------------

/**
 * Decide whether the changed files may go to production now.
 * @param {object} options - Options.
 * @param {Array<string>} options.files - Changed files.
 * @param {Date} options.now - The time.
 * @param {string} [options.classHours] - The `CLASS_HOURS` value.
 * @param {Array<string>} options.pathsIgnore - `paths-ignore` of ci-cd.yml.
 * @param {{listed: number, changed: number}} [options.fileCount] - How many files of the PR were
 *     listed (old paths of renamed files not counted) and how many the PR changed
 *     (`changed_files`). GitHub lists at most 3000 files of a PR; with fewer listed than changed,
 *     the files past the cut may change the editor, so the PR waits for after school.
 * @returns {object} `category` (A / B / C), `timing` (`anytime` / `after-school`),
 *     `classHours` (now is in class hours), `canReleaseNow`, `reason`, `now`,
 *     `classHoursSetting`, `filesIncomplete` (`{listed, changed}` or null), and the files that
 *     decided the category.
 */
export const releaseDecision = ({files, now, classHours, pathsIgnore, fileCount}) => {
    const c = classifyFiles(files, pathsIgnore);
    const filesIncomplete = fileCount && fileCount.listed < fileCount.changed ?
        {listed: fileCount.listed, changed: fileCount.changed} :
        null;
    const afterSchool = c.category === 'C' || c.protectedInfraFiles.length > 0 || filesIncomplete !== null;
    const inClass = isClassHours(now, classHours);
    const canReleaseNow = !afterSchool || !inClass;
    let reason;
    if (filesIncomplete) {
        reason = inClass ?
            'ファイルが多すぎて全部を読めなかったので、授業の時間には出さない（授業の時間の外まで待つ）' :
            'ファイルが多すぎて全部を読めなかったが、いまは授業の時間の外なので出してよい';
    } else if (c.category === 'A') reason = 'デプロイされない変更だけなので、いつでも出してよい';
    else if (!afterSchool) reason = 'infra だけ（授業で使う infra を含まない）なので、いつでも出してよい';
    else {
        const what = c.category === 'C' ? 'エディタが変わる' : '授業で使う infra を変える';
        reason = inClass ?
            `${what}ので、授業の時間には出さない（授業の時間の外まで待つ）` :
            `${what}が、いまは授業の時間の外なので出してよい`;
    }
    return {
        category: c.category,
        timing: afterSchool ? 'after-school' : 'anytime',
        classHours: inClass,
        canReleaseNow,
        reason,
        now: now.toISOString(),
        classHoursSetting: effectiveClassHours(classHours),
        timeZone: TIME_ZONE,
        filesIncomplete,
        deployedFiles: c.deployedFiles,
        infraFiles: c.infraFiles,
        protectedInfraFiles: c.protectedInfraFiles
    };
};

// ---- CLI ----------------------------------------------------------------------------------

const optionValue = (argv, i) => {
    const v = argv[i + 1];
    if (v === undefined || v === '') throw new Error(`release-gate: ${argv[i]} needs a value`);
    return v;
};

const countValue = (argv, i) => {
    const v = optionValue(argv, i);
    if (!/^\d+$/.test(v)) throw new Error(`release-gate: ${argv[i]} needs a count, not ${v}`);
    return Number(v);
};

const parseArgs = argv => {
    const files = [];
    let now = null;
    let listed = null;
    let changed = null;
    let workflow = DEFAULT_WORKFLOW;
    let window = false;
    let projects = null;
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--window') window = true;
        else if (a === '--projects') projects = optionValue(argv, i++);
        else if (a === '--now') now = optionValue(argv, i++);
        else if (a === '--workflow') workflow = optionValue(argv, i++);
        else if (a === '--listed-files') listed = countValue(argv, i++);
        else if (a === '--changed-files') changed = countValue(argv, i++);
        else if (a === '--') {
            files.push(...argv.slice(i + 1));
            break;
        } else files.push(a);
    }
    if (projects !== null && !window) throw new Error('release-gate: --projects needs --window');
    if ((listed === null) !== (changed === null)) {
        throw new Error('release-gate: --listed-files and --changed-files go together');
    }
    const fileCount = listed === null ? null : {listed, changed};
    return {files, now, workflow, window, projects, fileCount};
};

const main = () => {
    const args = parseArgs(process.argv.slice(2));
    const now = args.now ? new Date(args.now) : new Date();
    if (Number.isNaN(now.getTime())) throw new Error(`release-gate: cannot read --now ${args.now}`);
    if (args.window) {
        const out = classWindow(now, process.env.CLASS_HOURS);
        if (args.projects !== null) out.projects = splitInfraProjects(args.projects.split(','), out.classHours);
        process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
        return;
    }
    const files = args.files.length > 0 ? args.files : readFileSync(0, 'utf8').split(/\r?\n/);
    // An empty list would be A ("any time"). From the CLI it most likely means that the caller
    // failed to list the changed files, so fail rather than allow a release during class hours.
    if (files.every(f => String(f).trim() === '')) {
        throw new Error('release-gate: no changed files were given');
    }
    const pathsIgnore = readPathsIgnore(readFileSync(args.workflow, 'utf8'));
    const decision = releaseDecision({
        files, now, classHours: process.env.CLASS_HOURS, pathsIgnore, fileCount: args.fileCount
    });
    process.stdout.write(`${JSON.stringify(decision, null, 2)}\n`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        main();
    } catch (e) {
        process.stderr.write(`${e.message}\n`);
        process.exitCode = 1;
    }
}
