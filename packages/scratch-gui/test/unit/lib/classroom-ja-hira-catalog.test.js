/**
 * ja-Hira のクラス管理のカタログの見張り（#3751）。
 *
 * クラス管理の先生の画面は、エディタが ja-Hira でも ja の文言で出す（ClassroomTeacherIntl・#3750）。
 * そのため ja-Hira.js に置く `gui.classroom*` の訳は、生徒の画面（包まない側）が使うものだけにする。
 *
 * 生徒の画面が使うキーは、アプリの入り口（containers/gui.jsx）から相対の import をたどって集める。
 * 先生の画面の入り口（ClassroomTeacherIntl で包んで置く部品）の先はたどらない。
 * - 消しすぎ: 生徒の画面が使うキーが ja-Hira に無いと、ひらがなの設定で英語が出る。
 * - 残しすぎ: 先生の画面だけが使うキーが ja-Hira にあると、使わない訳をまちがえて直してしまう。
 */
import fs from 'fs';
import path from 'path';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

const SRC = path.resolve(__dirname, '../../../src');

// 先生の画面の入り口。どれも ClassroomTeacherIntl で包んで置く（ja-Hira でも ja の文言で出る）。
const TEACHER_ROOTS = [
    'containers/classroom-teacher-modal-host.jsx',
    'containers/classroom-teacher-panel.jsx',
    'containers/classroom-teacher-kick-alerts.jsx',
    'containers/classroom-teacher-work-bar.jsx',
    'containers/classroom-teacher-menu.jsx',
].map((p) => path.join(SRC, p));

// 生徒の画面と同じファイルにあるが、先生の画面だけで出すキー（ClassroomTeacherIntl で包んで出す）。
// 先生のログイン切れの帯とその「もういちどログイン」（containers/alert.jsx が包む）。
const TEACHER_KEYS_IN_SHARED_FILES = ['gui.classroom.teacherSessionExpiredBanner', 'gui.classroom.alert.relogin'];

const IMPORT_RE =
    /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(?\s*['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)/g;
const KEY_RE = /['"`](gui\.classroom[A-Za-z0-9_.-]*)['"`]/g;
const CODE_RE = /\.(js|jsx|ts|tsx)$/;

const resolveImport = (from, spec) => {
    if (!spec.startsWith('.')) return null;
    const base = path.resolve(path.dirname(from), spec);
    const candidates = [base, ...['.js', '.jsx', '.ts', '.tsx'].map((e) => base + e)].concat(
        ['index.js', 'index.jsx', 'index.ts'].map((f) => path.join(base, f)),
    );
    return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) || null;
};

const importsOf = (file) =>
    [...fs.readFileSync(file, 'utf8').matchAll(IMPORT_RE)]
        .map((m) => resolveImport(file, m[1] || m[2] || m[3]))
        .filter(Boolean);

/**
 * Files reachable from the entry without going into the teacher roots.
 * @param {string} entry - entry file
 * @returns {Set<string>} reachable source files
 */
const studentFiles = (entry) => {
    const seen = new Set();
    const queue = [entry];
    while (queue.length) {
        const file = queue.pop();
        if (seen.has(file) || TEACHER_ROOTS.includes(file) || !CODE_RE.test(file)) continue;
        seen.add(file);
        queue.push(...importsOf(file));
    }
    return seen;
};

const keysIn = (files) => {
    const keys = new Set();
    for (const file of files) {
        if (file.includes(`${path.sep}locales${path.sep}`)) continue;
        for (const m of fs.readFileSync(file, 'utf8').matchAll(KEY_RE)) keys.add(m[1]);
    }
    return keys;
};

const files = studentFiles(path.join(SRC, 'containers/gui.jsx'));
const studentKeys = [...keysIn(files)].filter((k) => !TEACHER_KEYS_IN_SHARED_FILES.includes(k)).sort();
const jaHiraKeys = Object.keys(jaHira)
    .filter((k) => k.startsWith('gui.classroom'))
    .sort();

describe('ja-Hira classroom catalog (#3751)', () => {
    test('the student screens are found (the walk reaches them)', () => {
        const rel = [...files].map((f) => path.relative(SRC, f));
        expect(rel).toContain('components/classroom-modal/classroom-modal.jsx');
        expect(rel).toContain('components/classroom-peer-panel/classroom-peer-panel.jsx');
        expect(rel).toContain('components/classroom-modal/classroom-submit-reminder-balloon.jsx');
        // No teacher screen component is reached (shared libs such as lib/teacher-auth.js may be)
        expect(rel.filter((f) => /^components\/.*(\/teacher-|classroom-teacher-)/.test(f))).toEqual([]);
    });

    test('every file that places a teacher screen wraps it in ClassroomTeacherIntl', () => {
        const importers = [...files].filter((f) => importsOf(f).some((i) => TEACHER_ROOTS.includes(i)));
        expect(importers.length).toBeGreaterThan(0);
        for (const file of importers) {
            const text = fs.readFileSync(file, 'utf8');
            expect({ file: path.relative(SRC, file), wraps: text.includes('<ClassroomTeacherIntl>') }).toEqual({
                file: path.relative(SRC, file),
                wraps: true,
            });
        }
    });

    test('ja-Hira has every classroom key the student screens use (not too few)', () => {
        expect(studentKeys.filter((k) => !(k in jaHira))).toEqual([]);
    });

    test('ja-Hira has no classroom key only the teacher screens use (not too many)', () => {
        expect(jaHiraKeys.filter((k) => !studentKeys.includes(k))).toEqual([]);
    });

    test('the teacher keys kept out of ja-Hira are still in ja', () => {
        for (const key of TEACHER_KEYS_IN_SHARED_FILES) {
            expect(ja[key]).toEqual(expect.any(String));
        }
    });
});

// ⚙ 設定のメニューの「クラス管理...」は、生徒の画面のメニューにあるが先生の画面の入り口（押すと先生の
// ログインに入る）。upstream の settings-menu.jsx を変えずに、ja-Hira の訳を ja と同じ漢字にして、
// 右端の先生のメニュー（ClassroomTeacherIntl で包む）の「クラス管理」とそろえる（#4212）。
// ほかの gui.menuBar.classroom* は生徒の画面なので、ひらがなのまま（#3751）。
describe('ja-Hira teacher entry in the settings menu (#4212)', () => {
    test('the settings menu item uses the same kanji text as ja', () => {
        expect(jaHira['gui.menuBar.classroomManagement']).toEqual(ja['gui.menuBar.classroomManagement']);
    });

    test('the other menu bar classroom items stay in hiragana (differ from ja)', () => {
        const others = Object.keys(ja).filter(
            (k) => k.startsWith('gui.menuBar.classroom') && k !== 'gui.menuBar.classroomManagement' && k in jaHira,
        );
        expect(others.length).toBeGreaterThan(0);
        expect(others.filter((k) => jaHira[k] === ja[k] && /[一-鿿]/.test(ja[k]))).toEqual([]);
    });
});

// 訳を消しまちがえると、日本語の画面に英語（defaultMessage）が出る（#5374 で、状況のパネルに出た）。
describe('ja のカタログ', () => {
    test('クラス管理の画面が使う文は、どれも ja に訳がある', () => {
        const filesIn = (dir) =>
            fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
                const file = path.join(dir, entry.name);
                if (entry.isDirectory()) return entry.name === 'locales' ? [] : filesIn(file);
                return CODE_RE.test(file) ? [file] : [];
            });
        const used = filesIn(SRC).flatMap((file) =>
            [...fs.readFileSync(file, 'utf8').matchAll(/\bid[=:]\s*['"](gui\.classroom[\w.-]+)['"]/g)].map(
                (m) => m[1],
            ),
        );
        expect(used.length).toBeGreaterThan(500);
        expect([...new Set(used)].filter((key) => !ja[key])).toEqual([]);
    });
});
