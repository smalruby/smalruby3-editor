// 標準課題（リポジトリの assignments/）の決まりごとを確かめる。
// assignments/ は smalruby.app/assignments/ に公開され、クラス管理が目録（index.json）を読むので、
// 形が崩れたり、最新（<単元>/）と固定の版（<単元>/v<版>/）の中身がずれたり、URL の決まりが破れたりしないようにする。
// 決まりの正は docs/standard-assignments/README.md。
import { execFileSync } from 'child_process';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { aliasFolders } from '../../../../assignments/src/editions.cjs';
import {
    lessonTarget,
    readLessonNames,
    readUnitLessons,
    renderUnitPage,
} from '../../../../assignments/src/unit-page.mjs';
import { findStandardTime, standardLessonSetting } from '../../src/lib/classroom-standard-assignments.js';
import { ASSIGNMENTS_URL, COURSES, courseLessons, MATERIAL_KINDS } from '../../src/lib/lessons/courses.js';
import { PUBLISHED_LESSON_IDS } from '../../src/lib/lessons/lesson-ids.js';
import { ja as lessonsJa } from '../../src/lib/lessons/lessons.locale.js';
import { materialUrl } from '../../src/lib/lessons/material-url.js';
import {
    arrangeUnits,
    catalogProblems,
    currentUnitName,
    editionLinks,
    resolveUnitName,
    unitAlias,
} from '../../src/lib/standard-assignment-editions.js';
import guiJa from '../../src/locales/ja.js';

const ROOT = path.resolve(__dirname, '../../../../assignments');
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'));
const exists = (...p) => fs.existsSync(path.join(ROOT, ...p));

const SCHEMA_VERSION = 2;
const VERSION_RE = /^\d+\.\d+\.\d+$/;
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SCHOOL_TYPES = ['es', 'jhs', 'hs'];
// 単元・時間に使えない名前: 版のフォルダ（v で始まり数字が続く）・student/teacher・index・原本の src・学校の種類のページ
const RESERVED = ['student', 'teacher', 'index', 'src', ...SCHOOL_TYPES];
const VERSION_DIR_RE = /^v\d/;
const KINDS = ['worksheet', 'rubric', 'map', 'script', 'lesson-plan'];
// 資料の別の形（files の alternates）。いまは Google スライドに直せる PowerPoint だけ
const FORMATS = ['pptx'];
// 先生向けのページ（assignments/src/pages/build.mjs が目録から作る）。版のフォルダには入れない
const TEACHER_PAGE = 'teacher/index.html';
const readPage = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
// 1 行に詰めた CSS から、セレクターの最初の規則の中身を取り出す（無ければ空の文字列）
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cssRule = (css, selector) =>
    (css.match(new RegExp(`(?:^|[{}\\n])${escapeRegExp(selector)}\\{([^}]*)\\}`)) || [])[1] || '';

// 2027年度版のチャットの単元（10 時間）: 時間の名前と、ワークシートの紙面（0 から数えた位置。「困りごとカード」が 2）
const CHAT_2027_HOURS = [
    ['find-someone', [0, 1, 2]],
    ['first-lessons', [3]],
    ['input-message', [4, 5]],
    ['mesh-connect', [6]],
    ['mesh-chat', [6, 7]],
    ['design', [8, 9]],
    ['build', [10]],
    ['debug', [10]],
    ['evaluate', [11, 12]],
    ['improve', [12, 13]],
];

const index = readJson('index.json');
const site = readJson('src', 'pages', 'site.json');
const units = index.units.map((u) => readJson(u.name, 'unit.json'));
const times = units.flatMap((u) => u.times.map((name) => readJson(u.name, name, 'assignment.json')));

// ディレクトリの中のファイルを、相対パスで並べる（skip に当たる名前のディレクトリは見ない）
const listFiles = (dir, skip = () => false, prefix = '') =>
    fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((d) => !skip(d.name))
        .flatMap((d) =>
            d.isDirectory()
                ? listFiles(path.join(dir, d.name), () => false, `${prefix}${d.name}/`)
                : [`${prefix}${d.name}`],
        )
        .sort();

const versionDirs = (unitName) =>
    fs
        .readdirSync(path.join(ROOT, unitName), { withFileTypes: true })
        .filter((d) => d.isDirectory() && VERSION_DIR_RE.test(d.name))
        .map((d) => d.name.slice(1));

const compareVersions = (a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) {
        if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
};

const expectUsableName = (name) => {
    expect({ name, ok: NAME_RE.test(name) }).toEqual({ name, ok: true });
    expect({ name, reserved: RESERVED.includes(name) || VERSION_DIR_RE.test(name) }).toEqual({
        name,
        reserved: false,
    });
};

const expectFile = (f) => {
    expect(KINDS).toContain(f.kind);
    expect(['student', 'teacher']).toContain(f.audience);
    // 生徒の画面には student/ だけを出す。資料は聞き手のフォルダに置く
    expect(f.file.startsWith(`${f.audience}/`)).toBe(true);
    // 別の形は、同じ聞き手のフォルダに、同じ名前で拡張子だけを変えて置く
    (f.alternates || []).forEach((alt) => {
        expect(Object.keys(alt).sort()).toEqual(['file', 'format']);
        expect(FORMATS).toContain(alt.format);
        expect(alt.file).toBe(f.file.replace(/\.[a-z]+$/, `.${alt.format}`));
    });
};

describe('standard assignments (assignments/)', () => {
    test('index.json has the schema version, the units, the upcoming units and the moved names', () => {
        expect(index.schemaVersion).toBe(SCHEMA_VERSION);
        expect(index.license).toBe('CC0-1.0');
        expect(index.units.length).toBeGreaterThan(0);
        expect(Array.isArray(index.upcoming)).toBe(true);
        expect(Array.isArray(index.moved)).toBe(true);
    });

    test('index.json lists every unit and time as in unit.json and assignment.json', () => {
        index.units.forEach((entry, i) => {
            const unit = units[i];
            [
                'name',
                'version',
                'title',
                'schoolType',
                'grade',
                'subject',
                'curriculum',
                'order',
                'hours',
                'files',
            ].forEach((key) =>
                expect({ unit: unit.name, key, value: entry[key] }).toEqual({
                    unit: unit.name,
                    key,
                    value: unit[key],
                }),
            );
            expect(entry.times.map((t) => t.name)).toEqual(unit.times);
            entry.times.forEach((t) => {
                const meta = readJson(unit.name, t.name, 'assignment.json');
                expect(t).toEqual({
                    id: meta.id,
                    name: meta.name,
                    number: meta.number,
                    title: meta.title,
                    hours: meta.hours,
                    files: meta.files,
                    contentVersion: t.contentVersion,
                });
            });
        });
    });

    // 年度と「どの単元の代わりに、いつから前に出るか」の誤り（決まりは standard-assignment-editions.js）
    test('every unit has its school year and the editions are written without mistakes', () => {
        expect(catalogProblems(index)).toEqual([]);
        expect(
            Object.fromEntries(
                index.units
                    .filter((u) => ['kyou-kara-programmer', 'chat', 'sensor-control', 'koshien'].includes(u.name))
                    .map((u) => [u.name, [u.schoolYear, u.replaces]]),
            ),
        ).toEqual({
            'kyou-kara-programmer': [2026, undefined],
            chat: [2026, undefined],
            'sensor-control': [2026, undefined],
            koshien: [2026, undefined],
        });
    });

    describe('the publish scripts write the catalog', () => {
        const python = (code, ...args) =>
            execFileSync('python3', ['-B', '-c', code, path.join(ROOT, 'src'), ...args], {
                encoding: 'utf8',
                stdio: 'pipe',
            });

        test('publishing a unit again writes the same item, with the school year', () => {
            const items = JSON.parse(
                python(
                    `
import glob, importlib.util, json, os, sys
src, index = sys.argv[1], json.loads(sys.argv[2])
sys.path.insert(0, src)
import publish_unit as p
out = []
for path in sorted(glob.glob(os.path.join(src, '*', 'publish*.py'))):
    spec = importlib.util.spec_from_file_location('unit_script', path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    now = next((u for u in index['units'] if u['name'] == m.UNIT['name']), None)
    if now:
        out.append(p.index_entry(m.UNIT, now['version'], {t['name']: t['contentVersion'] for t in now['times']}))
print(json.dumps(out))
`,
                    JSON.stringify(index),
                ),
            );
            const byName = (a, b) => a.name.localeCompare(b.name);
            expect(items.sort(byName)).toEqual([...index.units].sort(byName));
        });

        const UNIT = {
            name: 'chat-2027',
            title: '題',
            description: '説明',
            schoolType: 'jhs',
            grade: 2,
            subject: '技術',
            curriculum: [],
            order: 1,
            files: [],
            times: [],
            schoolYear: 2027,
            replaces: { unit: 'chat', from: '2027-04-01' },
        };
        const ENTRY =
            'import json,sys; sys.path.insert(0, sys.argv[1]); import publish_unit as p; ' +
            "u = json.loads(sys.argv[2]); print(json.dumps([p.index_entry(u, '1.0.0'), p.unit_meta(u, '1.0.0')]))";

        test('only the catalog has the school year and the unit it replaces', () => {
            const [entry, meta] = JSON.parse(python(ENTRY, JSON.stringify(UNIT)));
            expect(entry).toMatchObject({ schoolYear: 2027, replaces: UNIT.replaces });
            // 版のフォルダの unit.json は変えないので、年度は目録だけに書く
            expect(Object.keys(meta)).not.toEqual(expect.arrayContaining(['schoolYear']));
            expect(Object.keys(meta)).not.toEqual(expect.arrayContaining(['replaces']));
        });

        test('a unit without its school year stops before anything is written', () => {
            const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'standard-year-'));
            try {
                expect(() =>
                    python(
                        'import json,sys; sys.path.insert(0, sys.argv[1]); import publish_unit as p; ' +
                            "p.publish(sys.argv[2], json.loads(sys.argv[3]), '1.0.0', sys.argv[2])",
                        tmp,
                        JSON.stringify({ ...UNIT, schoolYear: undefined }),
                    ),
                ).toThrow(/schoolYear/);
                expect(fs.readdirSync(tmp)).toEqual([]);
            } finally {
                fs.rmSync(tmp, { recursive: true, force: true });
            }
        });

        test('the editions of one order are listed from the oldest, whichever is published last', () => {
            const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'standard-year-'));
            try {
                const old = { ...UNIT, name: 'chat', schoolYear: 2026, replaces: undefined };
                const sensor = { ...old, name: 'sensor-control', order: 2 };
                python(
                    'import json,sys; sys.path.insert(0, sys.argv[1]); import publish_unit as p; ' +
                        "[p.update_index(sys.argv[2], u, '1.0.0') for u in json.loads(sys.argv[3])]",
                    tmp,
                    JSON.stringify([sensor, UNIT, old]),
                );
                const written = JSON.parse(fs.readFileSync(path.join(tmp, 'index.json'), 'utf8'));
                expect(written.units.map((u) => u.name)).toEqual(['chat', 'chat-2027', 'sensor-control']);
            } finally {
                fs.rmSync(tmp, { recursive: true, force: true });
            }
        });
    });

    // 時間の中身が最後に変わった単元の版（contentVersion）。クラス管理は、これが作った課題の版より新しいときだけ
    // 「新しい版」の知らせを出す（単元の版が上がっても、中身の変わっていない時間には出さない）。
    test('contentVersion of a time: a published version whose time has the same content', () => {
        const timeContent = (unitName, version, timeName) => {
            const dir = path.join(ROOT, unitName, `v${version}`, timeName);
            return listFiles(dir).map((f) => {
                if (f !== 'assignment.json') return [f, fs.readFileSync(path.join(dir, f)).toString('base64')];
                const { version: omitted, ...meta } = readJson(unitName, `v${version}`, timeName, f); // eslint-disable-line no-unused-vars
                return [f, meta];
            });
        };
        index.units.forEach((entry) => {
            entry.times.forEach((t) => {
                expect({ id: t.id, contentVersion: VERSION_RE.test(t.contentVersion || '') }).toEqual({
                    id: t.id,
                    contentVersion: true,
                });
                expect(compareVersions(t.contentVersion, entry.version)).toBeLessThanOrEqual(0);
                expect(versionDirs(entry.name)).toContain(t.contentVersion);
                expect({ id: t.id, content: timeContent(entry.name, t.contentVersion, t.name) }).toEqual({
                    id: t.id,
                    content: timeContent(entry.name, entry.version, t.name),
                });
            });
        });
    });

    test('units are ordered by school type and then by order', () => {
        const keys = index.units.map((u) => [SCHOOL_TYPES.indexOf(u.schoolType), u.order]);
        const sorted = [...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        expect(keys).toEqual(sorted);
    });

    test('unit and time names can be used in URLs', () => {
        units.forEach((u) => {
            expectUsableName(u.name);
            u.times.forEach(expectUsableName);
        });
    });

    test('time ids are <unit>-<time> and unique', () => {
        times.forEach((t) => {
            expect(t.id).toBe(`${t.unit}-${t.name}`);
            // infra の standardSource の id の決まり（英小文字・数字・ハイフン）
            expect(t.id).toMatch(NAME_RE);
        });
        const ids = times.map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(new Set(units.map((u) => u.name)).size).toBe(units.length);
    });

    test('a name used once is not used for another thing (moved)', () => {
        const unitNames = units.map((u) => u.name);
        const ids = times.map((t) => t.id);
        index.moved.forEach((m) => {
            expect(['unit', 'time']).toContain(m.kind);
            const current = m.kind === 'unit' ? unitNames : ids;
            // 移った先は、いまある名前。移る前の名前は、もう使わない
            expect(current).toContain(m.to);
            expect(current).not.toContain(m.from);
        });
        const froms = index.moved.map((m) => `${m.kind}:${m.from}`);
        expect(new Set(froms).size).toBe(froms.length);
    });

    test('the unit directory holds only the unit, its times and version folders', () => {
        units.forEach((u) => {
            const entries = fs.readdirSync(path.join(ROOT, u.name));
            const allowed = [
                'unit.json',
                // 生徒向けの単元の入口（最新だけに置く。版のフォルダには置かない）
                'index.html',
                ...new Set(u.files.map((f) => f.file.split('/')[0])),
                // 先生向けの単元のページ（teacher/index.html）
                'teacher',
                ...u.times,
                ...versionDirs(u.name).map((v) => `v${v}`),
            ];
            entries.forEach((e) =>
                expect({ unit: u.name, entry: e, ok: allowed.includes(e) }).toEqual({
                    unit: u.name,
                    entry: e,
                    ok: true,
                }),
            );
        });
        // assignments/ の直下は、目録・ページ・原本・学校の種類のページ・単元だけ
        // （名前を変えた単元の古い名前のフォルダは、版のフォルダを消さないので残る）
        const oldUnitNames = index.moved.filter((m) => m.kind === 'unit').map((m) => m.from);
        const top = fs
            .readdirSync(ROOT)
            .filter(
                (e) =>
                    ![
                        'index.html',
                        'index.json',
                        'LICENSE',
                        'README.md',
                        'src',
                        ...SCHOOL_TYPES,
                        ...oldUnitNames.filter((n) => fs.existsSync(path.join(ROOT, n))),
                    ].includes(e),
            );
        expect(top.sort()).toEqual(units.map((u) => u.name).sort());
    });

    test('each unit: latest has the same contents as the newest version folder', () => {
        units.forEach((u) => {
            const versions = versionDirs(u.name);
            expect(versions.length).toBeGreaterThan(0);
            versions.forEach((v) => expect(v).toMatch(VERSION_RE));
            const newest = [...versions].sort(compareVersions).pop();
            expect(u.version).toBe(newest);
            const latestDir = path.join(ROOT, u.name);
            const fixedDir = path.join(latestDir, `v${newest}`);
            // 先生向けのページは目録から作るもので、版の中身ではない。
            // 単元の入口（index.html）は最新だけに置くページなので、版と比べない
            const latestFiles = listFiles(
                latestDir,
                (name) => VERSION_DIR_RE.test(name) || name === 'index.html',
            ).filter((f) => f !== TEACHER_PAGE);
            expect(latestFiles).toEqual(listFiles(fixedDir));
            expect(exists(u.name, `v${newest}`, TEACHER_PAGE)).toBe(false);
            latestFiles.forEach((f) => {
                const same = fs.readFileSync(path.join(latestDir, f)).equals(fs.readFileSync(path.join(fixedDir, f)));
                expect({ unit: u.name, file: f, same }).toEqual({ unit: u.name, file: f, same: true });
            });
            // 固定の版の説明は、その版の番号を持つ
            versions.forEach((v) => {
                expect(readJson(u.name, `v${v}`, 'unit.json').version).toBe(v);
                readJson(u.name, `v${v}`, 'unit.json').times.forEach((name) => {
                    expect(readJson(u.name, `v${v}`, name, 'assignment.json').version).toBe(v);
                });
            });
        });
    });

    test('each unit: required fields', () => {
        units.forEach((u) => {
            expect(u.schemaVersion).toBe(SCHEMA_VERSION);
            expect(u.license).toBe('CC0-1.0');
            expect(SCHOOL_TYPES).toContain(u.schoolType);
            expect(Number.isInteger(u.grade)).toBe(true);
            expect(Number.isInteger(u.order)).toBe(true);
            expect(typeof u.title).toBe('string');
            expect(typeof u.description).toBe('string');
            u.files.forEach((f) => {
                expectFile(f);
                expect(exists(u.name, f.file)).toBe(true);
            });
        });
    });

    test('curriculum is a list of the course of study items with their edition', () => {
        [...units, ...index.upcoming].forEach((m) => {
            expect(Array.isArray(m.curriculum)).toBe(true);
            m.curriculum.forEach((c) => {
                expect(c.edition).toMatch(/^\d{4}$/);
                expect(typeof c.item).toBe('string');
                expect(typeof c.title).toBe('string');
            });
        });
        units.forEach((u) => expect(u.curriculum.length).toBeGreaterThan(0));
    });

    test('upcoming units have a title, school type, grade and subject but no URL', () => {
        index.upcoming.forEach((m) => {
            expect(typeof m.title).toBe('string');
            expect(SCHOOL_TYPES).toContain(m.schoolType);
            expect(Number.isInteger(m.grade)).toBe(true);
            expect(typeof m.subject).toBe('string');
            expect(Number.isInteger(m.order)).toBe(true);
            expect(m.name).toBeUndefined();
        });
    });

    test('each time: required fields, whole hours, no starter yet, same unit fields', () => {
        times.forEach((t) => {
            const unit = units.find((u) => u.name === t.unit);
            expect(t.schemaVersion).toBe(SCHEMA_VERSION);
            expect(t.version).toBe(unit.version);
            expect(t.license).toBe('CC0-1.0');
            ['schoolType', 'grade', 'subject', 'curriculum'].forEach((key) => expect(t[key]).toEqual(unit[key]));
            // ふつうは 1 時間 = 1 課題。問題解決のように何時間も同じものを作る課題だけ、2 時間以上にする
            expect({ id: t.id, hours: Number.isInteger(t.hours) && t.hours >= 1 }).toEqual({ id: t.id, hours: true });
            expect(t.starter).toBeNull();
            expect(typeof t.title).toBe('string');
            expect(typeof t.goal).toBe('string');
            expect(t.number).toBe(unit.times.indexOf(t.name) + 1);
            t.files.forEach((f) => {
                expectFile(f);
                expect(exists(t.unit, t.name, f.file)).toBe(true);
            });
        });
    });

    // ワークシートには、Google スライドに直せる PowerPoint（.pptx）も添える。Google Classroom の「生徒ごとにコピーを作成」で
    // 配り、生徒が Chromebook で書きこめるように。1 ページ = 1 枚のスライド（assignments/src/worksheet-slides.mjs）
    // 生徒用の .pptx の欄は、原本の書く所と合わせる。Google スライドで開いて見つけたもの:
    // 枠の中の罫線に行間がそろわない・表の案内文に文字が重なる・全角の空きに欄が無い
    test('the writing boxes of the student PowerPoint follow the worksheet', async () => {
        const slideXml = async (id, page) => {
            const t = times.find((x) => x.id === id);
            const file = path.join(ROOT, t.unit, t.name, 'student/worksheet.pptx');
            const zip = await JSZip.loadAsync(fs.readFileSync(file));
            return zip.file(`ppt/slides/slide${page}.xml`).async('string');
        };
        const boxes = (xml) =>
            (xml.match(/<p:sp>.*?<\/p:sp>/g) || []).map((b) => {
                const [, x, y] = b.match(/<a:off x="(\d+)" y="(\d+)"/);
                const [, w, h] = b.match(/<a:ext cx="(\d+)" cy="(\d+)"/);
                return { ruled: b.includes('<a:lnSpc>'), ...mm({ x, y, w, h }) };
            });
        const mm = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Number(v) / 36000]));

        // 罫線のある欄は、枠の中のものも全部、行の間を罫線にそろえる
        for (const [unit, dir] of [
            ['chat', 'd2-bidirectional-content-8h'],
            ['sensor-control', 'd3-keisoku-seigyo-10h'],
        ]) {
            const html = fs.readFileSync(path.join(ROOT, 'src', dir, 'worksheet.html'), 'utf8');
            const ruled = [];
            for (const t of times.filter((x) => x.unit === unit)) {
                for (let i = 1; i <= t.worksheetPages.length; i++) {
                    ruled.push(...boxes(await slideXml(t.id, i)).filter((b) => b.ruled));
                }
            }
            expect({ unit, ruled: ruled.length }).toEqual({ unit, ruled: html.match(/class="rules/g).length });
        }

        // 「相手の班（　班／　さん）　自分が使ったチャットの名前（　）」の 3 か所
        const review = boxes(await slideXml('chat-evaluate-improve', 1));
        expect(review.filter((b) => b.y > 182 && b.y < 187 && b.h < 8)).toHaveLength(3);
        // 「□ そのほか」も、ほかの条件と同じく ✓ を付けられる
        const design = boxes(await slideXml('chat-design', 1));
        expect(design.filter((b) => b.w < 4 && b.y > 90 && b.y < 110)).toHaveLength(4);
        // 「どのセンサーで何をはかる？」の 2 行の案内（下の端 ≒ 118mm）の下から書く
        const spec = boxes(await slideXml('sensor-control-problem-solving', 2));
        expect(spec.filter((b) => b.y > 117 && b.y < 121 && b.h > 8)).toHaveLength(3);
        // 欄どうしは重ならない
        [review, design, spec].forEach((list) =>
            list.forEach((a, i) =>
                list.slice(i + 1).forEach((b) => {
                    const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
                    const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
                    expect(Math.min(dx, dy)).toBeLessThan(0.5);
                }),
            ),
        );
    });

    test('each worksheet has the PowerPoint with one slide per worksheet page', async () => {
        const worksheets = times.flatMap((t) => t.files.filter((f) => f.kind === 'worksheet').map((f) => [t, f]));
        expect(worksheets.length).toBeGreaterThan(0);
        for (const [t, f] of worksheets) {
            expect({ id: t.id, file: f.file, formats: (f.alternates || []).map((a) => a.format) }).toEqual({
                id: t.id,
                file: f.file,
                formats: ['pptx'],
            });
            const file = path.join(ROOT, t.unit, t.name, f.alternates[0].file);
            const zip = await JSZip.loadAsync(fs.readFileSync(file), { checkCRC32: true });
            const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
            expect({ file, slides: slides.length }).toEqual({ file, slides: t.worksheetPages.length });
            // 生徒用は書きこむ欄（空のテキストボックス）があり、先生用（記入例）は紙面だけ
            const xml = (await Promise.all(slides.map((n) => zip.file(n).async('string')))).join('');
            expect({ file, boxes: xml.includes('txBox="1"') }).toEqual({ file, boxes: f.audience === 'student' });
        }
    });

    // 2 時間以上の課題は、時間ごとの流れ（`schedule`。1 時間に 1 つ）を持つ。1 時間の課題には `schedule` を書かない
    test('an assignment of 2 hours or more has the flow of each hour', () => {
        times.forEach((t) => {
            if (t.hours === 1) {
                expect({ id: t.id, schedule: t.schedule }).toEqual({ id: t.id, schedule: undefined });
                return;
            }
            expect({ id: t.id, length: t.schedule.length }).toEqual({ id: t.id, length: t.hours });
            t.schedule.forEach((step) => {
                // 時間ごとの流れは title・goal・worksheetPages だけ（資料は課題の files に書く）
                expect({ id: t.id, keys: Object.keys(step).sort() }).toEqual({
                    id: t.id,
                    keys: ['goal', 'title', 'worksheetPages'],
                });
                expect(typeof step.title).toBe('string');
                expect(typeof step.goal).toBe('string');
                expect(step.worksheetPages.length).toBeGreaterThan(0);
            });
            expect([...new Set(t.schedule.flatMap((step) => step.worksheetPages))]).toEqual(t.worksheetPages);
        });
    });

    test('a unit takes as many hours as its times', () => {
        units.forEach((u) => {
            const sum = u.times.reduce((total, name) => total + readJson(u.name, name, 'assignment.json').hours, 0);
            expect({ unit: u.name, hours: sum }).toEqual({ unit: u.name, hours: u.hours });
        });
    });

    // 計測・制御の後半（ワークシート 8〜12 ページ）は 1 つの課題
    test('the sensor control unit does its problem solving in one assignment of 5 hours', () => {
        const unit = readJson('sensor-control', 'unit.json');
        expect(unit.hours).toBe(10);
        expect(unit.times).toEqual(['intro', 'sensor-led', 'auto-light', 'motor', 'iot', 'problem-solving']);
        const t = readJson('sensor-control', 'problem-solving', 'assignment.json');
        expect(t.id).toBe('sensor-control-problem-solving');
        expect(t.number).toBe(6);
        expect(t.hours).toBe(5);
        expect(t.worksheetPages).toEqual([8, 9, 10, 11, 12]);
        expect(t.schedule.map((step) => step.worksheetPages)).toEqual([[8], [9], [10], [10], [11, 12]]);
        expect(t.submit).toEqual({ project: '06_◯◯システム', worksheet: true });
    });

    test('the units and times decided for the first version', () => {
        expect(units.map((u) => [u.name, u.times])).toEqual([
            ['kyou-kara-programmer', ['first-step']],
            [
                'chat',
                [
                    'intro',
                    'input-output',
                    'message',
                    'mesh',
                    'find-problems',
                    'design',
                    'build-debug',
                    'evaluate-improve',
                ],
            ],
            ['chat-2027', CHAT_2027_HOURS.map(([name]) => name)],
            ['sensor-control', ['intro', 'sensor-led', 'auto-light', 'motor', 'iot', 'problem-solving']],
            ['koshien', ['search-goal', 'strategy']],
        ]);
    });

    describe('the 2027 edition of the chat unit (10 hours)', () => {
        const entry = index.units.find((u) => u.name === 'chat-2027');
        const timeOf = (name) => readJson('chat-2027', name, 'assignment.json');

        test('replaces the 8-hour unit from April 1, 2027 with a title of its own', () => {
            expect(entry).toMatchObject({
                version: '1.0.1',
                title: '双方向性のあるコンテンツ（だれかのためのチャット・2027年度版）',
                schoolYear: 2027,
                replaces: { unit: 'chat', from: '2027-04-01' },
                hours: 10,
            });
        });

        // 8 時間の単元（chat）の原本から作ったので、下の行が前の単元を指したままになりやすい
        test('the rubric leads to this unit, not to the 8-hour one', () => {
            const html = fs.readFileSync(
                path.join(ROOT, 'src/d2-bidirectional-content-10h-2027/rubric.html'),
                'utf8',
            );
            expect(html.match(/smalruby\.app\/assignments\/[\w-]+\//g)).toEqual([
                'smalruby.app/assignments/chat-2027/',
                'smalruby.app/assignments/chat-2027/',
            ]);
        });

        test('each hour has the agreed pages of the worksheet', () => {
            expect(entry.times.map((t) => [t.name, timeOf(t.name).worksheetPages])).toEqual(CHAT_2027_HOURS);
            entry.times.forEach((t) => expect(t.hours).toBe(1));
        });

        // ワークシートの各ページに書いてあるレッスン。「早く終わったら」のものは必須にしない
        test('the lessons are those written on the worksheet, and the ones for early finishers are not required', () => {
            const settings = Object.fromEntries(
                entry.times.map((t) => {
                    const lesson = standardLessonSetting(timeOf(t.name).lessons, {}, COURSES);
                    return [t.name, lesson && [lesson.challengeIds, lesson.requiredChallengeIds]];
                }),
            );
            expect(settings).toEqual({
                'find-someone': null,
                // 並びは生徒の「次はこれ！」の順: 必須が先、残りはワークシートの「早く終わったら」の順
                'first-lessons': [
                    [
                        'blocks-l1-click-say',
                        'blocks-l1-if',
                        'blocks-l1-ask-answer',
                        'blocks-l1-count',
                        'blocks-l1-broadcast',
                        'blocks-l1-repeat',
                        'blocks-l1-quiz',
                        'blocks-l3-catch',
                        'blocks-l1-speak',
                        'blocks-l1-message-list',
                    ],
                    [
                        'blocks-l1-click-say',
                        'blocks-l1-if',
                        'blocks-l1-ask-answer',
                        'blocks-l1-count',
                        'blocks-l1-broadcast',
                    ],
                ],
                'input-message': [
                    ['chat-l1-sequence', 'chat-l3-local-message', 'chat-l1-repeat', 'chat-l1-branch'],
                    ['chat-l1-sequence', 'chat-l3-local-message'],
                ],
                'mesh-connect': [['chat-l3-mesh-signal', 'chat-l3-mesh-variable', 'chat-l4-send-once'], []],
                'mesh-chat': [['chat-l4-send-repeat', 'chat-l4-both-ways', 'chat-l1-read-diagram'], []],
                design: null,
                build: null,
                debug: null,
                evaluate: null,
                improve: null,
            });
        });

        // この紙面だけの形の記入欄（assignments/src/d2-bidirectional-content-10h-2027/render-assignments.mjs の FIELDS）
        test('the student PowerPoint has the writing boxes that only this worksheet has', async () => {
            const boxesOf = async (name, page) => {
                const file = path.join(ROOT, 'chat-2027', name, 'student/worksheet.pptx');
                const zip = await JSZip.loadAsync(fs.readFileSync(file));
                const xml = await zip.file(`ppt/slides/slide${page}.xml`).async('string');
                return (xml.match(/<p:sp>/g) || []).length;
            };
            // 1 ページ: 名前の欄 5・困りごとの枠 4・なぜなぜ図 3・ブレスト 4・ふりかえり 1
            expect(await boxesOf('find-someone', 2)).toBe(17);
            // 困りごとカード 2 枚: 年・組・番・氏名 4・どこで見つけた 3・表 4
            expect(await boxesOf('find-someone', 3)).toBe(22);
            // 7 ページ: 名前の欄 5・問題 6・クラスの問題 1・出た考え 1・課題の文 3・機能 2・ふりかえり 1
            expect(await boxesOf('design', 1)).toBe(19);
            // 8 ページ: 名前の欄 5・だれの何のため 1・班 1・解決したい問題 1・課題 1・制約条件の □ 4 とそのほか 1（説明の「□ に ✓」には
            // 置かない）・機能 3・メディア 1・図 2・友達の意見 2・ふりかえり 1
            expect(await boxesOf('design', 2)).toBe(23);
        });

        test('the students are told to write for whom and what for in the name of the work, not a name of a person', () => {
            expect(timeOf('build').goal).toContain('だれの・何のため');
            expect(timeOf('build').goal).toContain('人の名前は書かない');
        });

        // 作品の名前は先生の画面に一覧で出るので、個人情報を入れさせない（文は人間と同意したもの。一字も変えない）
        test('the notes for teachers on pages 9 and 11 tell to keep personal information out of the name of the work', () => {
            const html = fs.readFileSync(
                path.join(ROOT, 'src/d2-bidirectional-content-10h-2027/worksheet.html'),
                'utf8',
            );
            // 紙面の HTML は大きいので、メモの所だけを取り出してから DOM に入れて、文を読む
            const noteOf = (number) => {
                const [, note] = html.match(
                    new RegExp(`<div class="teacher-note">\\s*<b>教員用メモ｜${number} ページ([\\s\\S]*?)</div>`),
                );
                const { body } = new DOMParser().parseFromString(note, 'text/html');
                return body.textContent.replace(/\n\s*/g, '');
            };
            const note9 = noteOf(9);
            const note11 = noteOf(11);
            expect(note9).toContain(
                '・作品の名前に、個人情報を入れさせない。 「だれの」は、名前ではなく年や立場で書く（例：60 代の人のためのチャット）。名前・学校・連絡先は書かない。アプリは止めてくれないので、出す前に声をかける。' +
                    '・作品の名前は、先生の画面に一覧で出る。教室に映すときは、先に目を通す。' +
                    '・「なぜ書かないのか」を生徒に言わせるとよい。生成 AI に個人情報を入れないのと同じ理由だと気づかせる。' +
                    '・机の間を回るときは、',
            );
            expect(note11).toMatch(/・作品の名前を書き直すときも、個人情報を入れないことを、もう一度確かめる。\s*$/);
        });

        // クラス管理の「新しい版」の知らせは、紙面が変わった時間（9 ページと 11 ページを使う時間）だけに出す
        test('only the hours whose pages changed in 1.0.1 have the new content version', () => {
            const changed = entry.times.filter((t) => t.contentVersion === '1.0.1').map((t) => t.name);
            expect(changed).toEqual(['build', 'debug', 'evaluate', 'improve']);
        });

        test('only the page for teachers has the plan: the flow of each hour and what to do when stuck', () => {
            const plan = site.plans.find((p) => p.unit === 'chat-2027');
            expect(Object.keys(plan.flows)).toEqual(entry.times.map((t) => t.name));
            const html = readPage('chat-2027', TEACHER_PAGE);
            const table = html.match(/<section class="panel" id="times"[\s\S]*?<\/section>/)[0];
            entry.times.forEach((t) => {
                const row = table.match(new RegExp(`<tr data-time="${t.id}">.*</tr>`))[0];
                expect(row).toContain(`<div class="flow">${plan.flows[t.name]}</div>`);
            });
            plan.tips.forEach((tip) => {
                expect(table).toContain(`<dt>${tip.title}</dt><dd>${tip.text}</dd>`);
                expect(readPage('chat-2027', 'index.html')).not.toContain(tip.text);
            });
            const tips = JSON.stringify(plan.tips);
            expect(tips).toContain('困っている人が見つからない');
            expect(tips).toContain('時間が足りない');
            expect(tips).toContain('第9時のロールプレイだけでも');
            // 進め方を書いていない単元には出さない
            units
                .filter((u) => !site.plans.some((p) => p.unit === u.name))
                .forEach((u) => expect(readPage(u.name, TEACHER_PAGE)).not.toContain('授業の進め方で困ったとき'));
        });
    });

    test('lessons referenced by an assignment exist in the lesson courses', () => {
        times.forEach((t) => {
            t.lessons.forEach((ref) => {
                const course = COURSES.find((c) => c.id === ref.course);
                expect(course).toBeDefined();
                (ref.lessons || []).forEach((lessonId) => {
                    // レッスン 0（warmup。コースの数に入れない）も課題から指してよい
                    expect(courseLessons(course).map((l) => l.id)).toContain(lessonId);
                });
                const challengeIds = courseLessons(course).flatMap((l) => l.challenges.map((c) => c.id));
                (ref.challenges || []).forEach((challengeId) => {
                    expect(challengeIds).toContain(challengeId);
                });
                // 必須は、挙げたチャレンジの中から選ぶ
                (ref.required || []).forEach((challengeId) => {
                    expect(ref.challenges).toContain(challengeId);
                });
            });
        });
    });

    describe('pages for teachers (assignments/src/pages/build.mjs)', () => {
        const SCHOOL_NAMES = { es: '小学校', jhs: '中学校', hs: '高校' };

        test('the pages on disk are built from the catalog', () => {
            // 目録を直したら node assignments/src/pages/build.mjs で作り直す
            expect(() =>
                execFileSync('node', [path.join(ROOT, 'src/pages/build.mjs'), '--check'], { stdio: 'pipe' }),
            ).not.toThrow();
        });

        test('the entrance links each school type and tells what Smalruby can do', () => {
            const html = readPage('index.html');
            SCHOOL_TYPES.forEach((type) => {
                expect(hrefs(html)).toContain(`${type}/`);
                expect(html).toContain(`data-school="${type}"`);
            });
            expect(html).toContain('スモウルビーでできること');
            // 入口は紹介のページ。資料の PDF へは学校の種類と単元のページから進む
            expect(hrefs(html).filter((h) => h.endsWith('.pdf'))).toEqual([]);
        });

        test('each school type page lists its units, its upcoming units and the other materials', () => {
            SCHOOL_TYPES.forEach((type) => {
                const html = readPage(type, 'index.html');
                expect(html).toContain(`<h1>${SCHOOL_NAMES[type]}</h1>`);
                const own = index.units.filter((u) => u.schoolType === type);
                own.forEach((u) => {
                    expect(html).toContain(`data-unit="${u.name}"`);
                    expect(hrefs(html)).toContain(`../${u.name}/teacher/`);
                    expect(hrefs(html)).toContain(`../${u.name}/teacher/#share`);
                    u.curriculum.forEach((c) => expect(html).toContain(c.item));
                });
                // ほかの学校の種類の単元は出さない
                index.units
                    .filter((u) => u.schoolType !== type)
                    .forEach((u) => expect(html).not.toContain(`data-unit="${u.name}"`));
                index.upcoming.filter((u) => u.schoolType === type).forEach((u) => expect(html).toContain(u.title));
                expect(html).toContain('ほかの教材との比べ');
                expect(html).toContain('調べた時点');
            });
        });

        test('the high school page shows the two upcoming units of 情報I and the koshien special class', () => {
            const hs = index.upcoming.filter((u) => u.schoolType === 'hs');
            // プログラミングの単元は (3) の細かい項目まで書く。メッシュの単元は、データを集めて分析する活動・
            // つながりを設計する活動を足すまでは (3) と (4) の両方を書く（#3617 の Q8・Q10）
            expect(hs.map((u) => u.curriculum.map((c) => c.item))).toEqual([
                ['情報I (3) ア(イ)・イ(イ)'],
                ['情報I (3) ア(イ)', '情報I (4)'],
            ]);
            expect(index.units.filter((u) => u.schoolType === 'hs').map((u) => u.name)).toEqual(['koshien']);
        });

        test('the pages call the exam notation 共通テスト用プログラム表記, not DNCL', () => {
            // 「DNCL」は旧課程の情報関係基礎の言語。情報I の試験の表記は「共通テスト用プログラム表記」（#3617 の Q5）
            expect(readPage('index.html')).not.toContain('DNCL');
            SCHOOL_TYPES.forEach((type) => {
                const html = readPage(type, 'index.html');
                expect(html).not.toContain('DNCL');
                expect(html).toContain('共通テスト用プログラム表記');
            });
        });

        test('the comparison shows only the materials for the school type', () => {
            // 小学校だけの教材（ビスケット）は中学校・高校に出さない。高校だけの教材（なでしこ）は小学校に出さない
            expect(readPage('es', 'index.html')).toContain('ビスケット');
            expect(readPage('jhs', 'index.html')).not.toContain('ビスケット');
            expect(readPage('hs', 'index.html')).toContain('なでしこ');
            expect(readPage('es', 'index.html')).not.toContain('なでしこ');
            // 教材の名前は文字だけ（ロゴ・画面の写しを使わない）
            SCHOOL_TYPES.forEach((type) => expect(readPage(type, 'index.html')).not.toMatch(/<img/));
        });

        test('each unit page links every file of the unit and the student entrance', () => {
            units.forEach((u) => {
                const html = readPage(u.name, TEACHER_PAGE);
                const links = hrefs(html);
                u.files.forEach((f) => expect(links).toContain(`../${f.file}`));
                times
                    .filter((t) => t.unit === u.name)
                    .forEach((t) =>
                        t.files.forEach((f) => {
                            expect(links).toContain(`../${t.name}/${f.file}`);
                            expect(fs.existsSync(path.join(ROOT, u.name, t.name, f.file))).toBe(true);
                            (f.alternates || []).forEach((alt) => {
                                expect(links).toContain(`../${t.name}/${alt.file}`);
                                expect(fs.existsSync(path.join(ROOT, u.name, t.name, alt.file))).toBe(true);
                                // 先生用のスライドは記入例（答え入り）。生徒用と取り違えて配らないよう、名前でそう分かる
                                const label = html.split(`href="../${t.name}/${alt.file}"`)[1].match(/>([^<]*)</)[1];
                                expect({ file: alt.file, label }).toEqual({
                                    file: alt.file,
                                    label:
                                        f.audience === 'teacher' ? '記入例のスライド（.pptx）' : 'スライド（.pptx）',
                                });
                            });
                        }),
                    );
                // 生徒の入口（/assignments/<単元>/）と、その URL の QR コード
                expect(html).toMatch(/<a href="\.\.\/" data-student-entrance>/);
                expect(html).toContain(`https://smalruby.app/assignments/${u.name}/`);
                expect(html).toContain(`aria-label="https://smalruby.app/assignments/${u.name}/ のQRコード"`);
                ['時間ごとの資料', '評価規準', '生徒に配る'].forEach((tab) => expect(html).toContain(`>${tab}</a>`));
                // PowerPoint があれば、Google スライドで使う手順を添える
                const hasSlides = times.some((t) => t.unit === u.name && t.files.some((f) => f.alternates));
                expect({ unit: u.name, howTo: html.includes('「Google スライドとして保存」') }).toEqual({
                    unit: u.name,
                    howTo: hasSlides,
                });
                // 主ボタンは 1 画面に 1 つ
                expect(html.match(/class="btn primary"/g)).toHaveLength(1);
            });
        });

        // ほかのサイトから来た先生に、使い方・ほかの単元・作り手を伝える枠（タブの下）
        describe('the sections for teachers from other sites', () => {
            const section = (html, id) =>
                (html.match(new RegExp(`<section[^>]* id="${id}">[\\s\\S]*?</section>`)) || [''])[0];
            const cardOf = (html, unit) =>
                (html.match(new RegExp(`<div class="card" data-unit="${unit}">.*`)) || [''])[0];

            test('each unit page tells how to use the materials', () => {
                units.forEach((u) => {
                    const html = readPage(u.name, TEACHER_PAGE);
                    const use = section(html, 'use');
                    [
                        'この資料の使い方',
                        '自由に使えます',
                        'CC0 1.0',
                        '版を固定したリンク',
                        '生徒に見せるもの',
                    ].forEach((w) =>
                        expect({ unit: u.name, w, has: use.includes(w) }).toEqual({ unit: u.name, w, has: true }),
                    );
                    expect(use).toContain(`/assignments/${u.name}/v${u.version}/`);
                    // 作り手の決まりの文は、先生に見せない
                    expect(html).not.toContain('先生用の資料も公開の資料です');
                });
            });

            test('the link to the fixed version opens a file of that version', () => {
                // 版のフォルダ（v<版>/）には index.html が無く、フォルダの URL は 404 になる。資料の URL を案内する
                units.forEach((u) => {
                    const use = section(readPage(u.name, TEACHER_PAGE), 'use');
                    const links = hrefs(use).filter((h) => h.startsWith(`../v${u.version}/`));
                    expect(links).toHaveLength(1);
                    expect(exists(u.name, 'teacher', links[0])).toBe(true);
                    expect(links[0]).toMatch(/\.pdf$/);
                    expect(use).toContain(`https://smalruby.app/assignments/${u.name}/${links[0].slice(3)}`);
                    // ページの URL（<単元>/teacher/ など）に版を足しても開けないので、PDF の URL に足すと書く
                    expect(use).toContain(`PDFのURLの <code>/${u.name}/</code> の後ろに`);
                });
            });

            test('each unit page lists the other units of the same school type with the cards of that page', () => {
                units.forEach((u) => {
                    const html = readPage(u.name, TEACHER_PAGE);
                    const others = index.units.filter((o) => o.schoolType === u.schoolType && o.name !== u.name);
                    const shown = [...html.matchAll(/data-unit="([^"]*)"/g)].map((m) => m[1]);
                    expect({ unit: u.name, shown }).toEqual({ unit: u.name, shown: others.map((o) => o.name) });
                    const frame = section(html, 'other-units');
                    if (!others.length) {
                        // ほかの単元が無い学校の種類では、枠を出さない
                        expect(frame).toBe('');
                        return;
                    }
                    expect(frame).toContain(`${SCHOOL_NAMES[u.schoolType]}のほかの単元`);
                    expect(hrefs(frame)).toContain(`../../${u.schoolType}/`);
                    // 学校の種類のページと同じカード（ページの深さの分だけリンクが違う）
                    const school = readPage(u.schoolType, 'index.html');
                    others.forEach((o) => {
                        expect(cardOf(frame, o.name)).not.toBe('');
                        expect(cardOf(frame, o.name).replaceAll('href="../', 'href="')).toBe(cardOf(school, o.name));
                    });
                });
                // いまの単元: 中学校の 2 つは互いに出し、小学校は 1 つなので枠が無い
                expect(section(readPage('chat', TEACHER_PAGE), 'other-units')).toContain(
                    'data-unit="sensor-control"',
                );
                expect(section(readPage('sensor-control', TEACHER_PAGE), 'other-units')).toContain(
                    'data-unit="chat"',
                );
                expect(section(readPage('kyou-kara-programmer', TEACHER_PAGE), 'other-units')).toBe('');
            });

            test('each unit page tells what to do first: the order of use and a label on every area', () => {
                units.forEach((u) => {
                    const html = readPage(u.name, TEACHER_PAGE);
                    // 題名の下の 1 行: 試す → 印刷する → 見せる。リンクは同じページのタブへ
                    const way = html.match(/<p class="way">.*?<\/p>/)[0];
                    expect(way).toContain('授業での使い方');
                    expect(hrefs(way)).toEqual(['#times', '#share']);
                    // ボタンの上のラベル（何をするときのボタンか）
                    expect(html).toContain('<span class="cap">先生が試すとき</span><a class="btn secondary"');
                    expect(html).toContain(
                        '<span class="cap">スモウルビーで課題を配り、提出を集めるとき</span><a class="btn primary"',
                    );
                    expect(html).toContain('<p class="lead"><b>学ぶこと:</b> ');
                    // タブの見出しは tablist の外に置く（タブでないものをタブの並びに混ぜない）
                    expect(html).toContain(
                        '<div class="tab-row"><h2>授業で使う資料</h2><div class="tabs" role="tablist">',
                    );
                    // 資料の名前は単元で違う（小学校はワークシートでなく地図、記入例でなく台本）
                    const worksheet = u.name !== 'kyou-kara-programmer';
                    expect(way).toContain(worksheet ? '① 記入例を見ながら' : '① 最初の5分の台本を読んで');
                    expect(way).toContain(
                        worksheet ? '>ワークシート</a>を印刷' : '>スモウルビーの地図</a>を映すか、印刷する',
                    );
                    expect(html).toContain(
                        `生徒用<span class="use-for">（${worksheet ? '印刷して配る' : '映すか、印刷して配る'}）</span>`,
                    );
                    expect(html.includes('（答えの見本）')).toBe(worksheet);
                    // 参考の区切りは、タブの中身のあと・使い方の前
                    const order = ['id="share"', 'class="refs"', 'id="use"'].map((w) => html.indexOf(w));
                    expect(order).toEqual([...order].sort((a, b) => a - b));
                    expect(order).not.toContain(-1);
                });
            });

            test('each unit page tells what Smalruby is with the words of the catalog', () => {
                const { about } = site;
                units.forEach((u) => {
                    const html = readPage(u.name, TEACHER_PAGE);
                    const frame = section(html, 'about');
                    expect(frame).toContain('スモウルビーについて');
                    [about.text, ...about.facts, about.record, about.support].forEach((w) =>
                        expect(frame).toContain(w),
                    );
                    expect(hrefs(frame)).toEqual(['https://smalruby.jp/teachers/#support', '../../../']);
                    // 並び: タブの中身 → 使い方 → ほかの単元 → スモウルビーについて → footer
                    const order = ['id="share"', 'id="use"', 'id="other-units"', 'id="about"', '<footer>']
                        .map((w) => html.indexOf(w))
                        .filter((i) => i !== -1);
                    expect(order).toEqual([...order].sort((a, b) => a - b));
                });
                // 実績の年数は 1 か所だけで直せる
                expect(JSON.stringify(site).match(/年目/g)).toHaveLength(1);
            });

            test('the footer of every page for teachers tells the license and who makes the materials', () => {
                [
                    ['index.html'],
                    ...SCHOOL_TYPES.map((type) => [type, 'index.html']),
                    ...units.map((u) => [u.name, TEACHER_PAGE]),
                ].forEach((p) => {
                    const footer = readPage(...p).match(/<footer>.*<\/footer>/)[0];
                    expect(footer).toContain('CC0 1.0');
                    expect(footer).toContain('NPO 法人 Rubyプログラミング少年団');
                    expect(hrefs(footer)).toEqual(['https://smalruby.jp/']);
                    expect(footer).not.toContain('生徒の入口');
                });
            });

            test('the student entrance shows neither the fixed version nor the frame about Smalruby', () => {
                units.forEach((u) => {
                    const html = readPage(u.name, 'index.html');
                    expect(html).not.toContain(`/v${u.version}/`);
                    expect(html).not.toContain('版を固定');
                    expect(html).not.toContain('スモウルビーについて');
                    expect(html).not.toContain('smalruby.jp');
                });
            });

            test('the list of how to use stacks on a phone width', () => {
                const style = readPage('chat', TEACHER_PAGE).match(/<style>([\s\S]*?)<\/style>/)[1];
                expect(style).toContain('@media (max-width:620px){.use dl{grid-template-columns:1fr}');
            });
        });

        // 学習指導要領とのつながり（assignments/src/pages/course-of-study.json）。版の中身ではなく、ページだけが読む（#5188）
        describe('the course of study (course-of-study.json)', () => {
            const cos = readJson('src', 'pages', 'course-of-study.json');
            const entryOf = (unitName) => cos.units.find((c) => c.unit === unitName);
            const panelOf = (html) =>
                (html.match(/<section[^>]* id="course-of-study"[^>]*>[\s\S]*?<\/section>/) || [''])[0];
            const mapUrl = (type) => `https://smalruby.jp/teachers/course-of-study/#${type}-now`;
            const styleOf = (html) => html.match(/<style>([\s\S]*?)<\/style>/)[1];

            test('every unit has its data, and no data is left for a unit that is gone', () => {
                // 単元を足したら course-of-study.json にも書く（書き忘れをここで見つける）
                expect(cos.units.map((c) => c.unit).sort()).toEqual(units.map((u) => u.name).sort());
                const filled = (v) => typeof v === 'string' && v.trim() !== '';
                units.forEach((u) => {
                    const c = entryOf(u.name);
                    // 単元のカードに出す項目の名前は、目録の記号と 1 対 1
                    expect(Object.keys(c.names)).toEqual(u.curriculum.map((i) => i.item));
                    [...Object.values(c.names), c.source, c.supplement].forEach((v) => expect(filled(v)).toBe(true));
                    [
                        [c.items, ['item', 'learn', 'times']],
                        [c.kokuji, ['item', 'text']],
                        [c.next, ['grade', 'learn', 'status']],
                    ].forEach(([rows, keys]) => {
                        expect(rows.length).toBeGreaterThan(0);
                        rows.forEach((r) =>
                            keys.forEach((k) =>
                                expect({ unit: u.name, k, ok: filled(r[k]) }).toEqual({ unit: u.name, k, ok: true }),
                            ),
                        );
                    });
                    // 「第N時」は、その単元の時間数をこえない
                    c.items
                        .flatMap((r) => r.times.match(/\d+/g) || [])
                        .forEach((n) => expect(Number(n)).toBeLessThanOrEqual(u.hours));
                });
            });

            test('the build stops with the name of the unit without data', async () => {
                // jest は .mjs の build.mjs を読めないので、node で流す
                const messageOf = (data) => {
                    const u = { name: 'new-unit', curriculum: [{ item: 'D(9)' }] };
                    const script = `
                    import { courseOfStudyOf } from ${JSON.stringify(path.join(ROOT, 'src/pages/build.mjs'))};
                    try { courseOfStudyOf(${JSON.stringify(data)}, ${JSON.stringify(u)}); } catch (e) { console.log(e.message); }`;
                    return execFileSync('node', ['--input-type=module', '-e', script], { encoding: 'utf8' });
                };
                const noUnit = messageOf({ units: [] });
                expect(noUnit).toContain('new-unit');
                expect(noUnit).toContain('course-of-study.json');
                // 項目の名前が無いと、カードに「undefined」と出てしまう
                const noName = messageOf({ units: [{ unit: 'new-unit', names: {} }] });
                expect(noName).toContain('new-unit');
                expect(noName).toContain('D(9)');
                expect(messageOf({ units: [{ unit: 'new-unit', names: { 'D(9)': '名前' } }] })).toBe('');
            });

            test('each unit page has the tab as the last one, with the sentences of the data in order', () => {
                units.forEach((u) => {
                    const html = readPage(u.name, TEACHER_PAGE);
                    const c = entryOf(u.name);
                    const tabs = [...html.matchAll(/role="tab" href="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [
                        m[1],
                        m[2],
                    ]);
                    expect(tabs).toEqual([
                        ['#times', '時間ごとの資料'],
                        ['#rubric', '評価規準'],
                        ['#share', '生徒に配る'],
                        ['#course-of-study', '学習指導要領'],
                    ]);
                    const panel = panelOf(html);
                    expect(panel).toContain('role="tabpanel"');
                    let at = 0;
                    [
                        '学習指導要領とのつながり',
                        c.source,
                        ...c.items.flatMap((r) => [r.item, r.learn, r.times]),
                        '<b>補ってほしいこと:</b>',
                        c.supplement,
                        '<details><summary>告示の文を見る</summary>',
                        ...c.kokuji.flatMap((k) => [k.item, k.text]),
                        '次の学習指導要領（2026年12月の答申）では',
                        '答申にある学習の例と見くらべました。告示で変わることがあります。',
                        ...c.next.flatMap((n) => [n.grade, n.learn, n.status]),
                        `href="${mapUrl(u.schoolType)}" target="_blank" rel="noopener"`,
                        `${SCHOOL_NAMES[u.schoolType]}のほかの項目と、足りないところを見る（smalruby.jp）`,
                    ].forEach((w) => {
                        const next = panel.indexOf(w, at);
                        expect({ unit: u.name, w, found: next !== -1 }).toEqual({ unit: u.name, w, found: true });
                        at = next + w.length;
                    });
                    expect(panel.match(/一部だけ<\/b>/g) || []).toHaveLength(c.items.filter((r) => r.partial).length);
                    // 教科書会社などへのリンクは足さない
                    expect(hrefs(panel)).toEqual([mapUrl(u.schoolType)]);
                });
            });

            test('the line under the title links to the tab', () => {
                units.forEach((u) => {
                    const html = readPage(u.name, TEACHER_PAGE);
                    const items = u.curriculum.map((c) => c.item).join('・');
                    expect(html.slice(0, html.indexOf('role="tablist"'))).toContain(
                        `<a href="#course-of-study" data-to-tab>学習指導要領 ${items}</a>`,
                    );
                    // 隠れていたタブへは、ブラウザがスクロールしないので、タブの行まで動かす
                    expect(html).toContain("querySelectorAll('.way a, [data-to-tab]')");
                });
            });

            test('each school type page tells where to see the whole course of study', () => {
                SCHOOL_TYPES.forEach((type) => {
                    const html = readPage(type, 'index.html');
                    const info = (html.match(/<div class="info" data-course-of-study>.*?<\/div>/) || [''])[0];
                    expect(info).toContain('<b>学習指導要領とのつながり</b>');
                    expect(info).toContain('どの項目を学べて、どこが足りないかを、項目ごとにまとめています。');
                    expect(info).toContain(`${SCHOOL_NAMES[type]}の対応を見る（smalruby.jp）`);
                    expect(hrefs(info)).toEqual([mapUrl(type)]);
                    // 学習指導要領の行のすぐ下
                    const { courseOfStudy, subjects } = site.schools.find((s) => s.type === type);
                    expect(html).toContain(
                        `${courseOfStudy} ${subjects}</p>\n<div class="info" data-course-of-study>`,
                    );
                });
            });

            test('the unit card tells the name of the item after its number', () => {
                const expected = {
                    chat: 'D(2) ネットワークを利用した双方向性のあるコンテンツ',
                    'sensor-control': 'D(3) 計測・制御',
                    'kyou-kara-programmer': '総則 第3の1(3)イ プログラミングを体験し、論理的に考える',
                    koshien: '情報I (3) コンピュータとプログラミング（一部だけ）',
                };
                Object.entries(expected).forEach(([name, text]) => {
                    const { schoolType } = units.find((u) => u.name === name);
                    expect(readPage(schoolType, 'index.html')).toContain(`学習指導要領: ${text}</p>`);
                });
            });

            test('the tables stack and the long links wrap on a phone width', () => {
                units.forEach((u) => {
                    const style = styleOf(readPage(u.name, TEACHER_PAGE));
                    expect(style).toContain('.cos table,.cos tbody,.cos tr,.cos td{display:block}');
                    expect(cssRule(style, '.cos .ext,.info .ext')).toContain('white-space:normal');
                });
                SCHOOL_TYPES.forEach((type) =>
                    expect(cssRule(styleOf(readPage(type, 'index.html')), '.info .ext')).toContain(
                        'white-space:normal',
                    ),
                );
            });
        });

        test('the tables of the unit pages fit a phone width', () => {
            // スマホの幅（375px）で、先生用のページの表が横にはみ出さないように（EPIC #4603 の R8）
            units.forEach((u) => {
                const html = readPage(u.name, TEACHER_PAGE);
                const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
                const rule = (selector, css = style) => cssRule(css, selector);
                // 狭い幅では、時間ごとの資料の表を行ごとに積む（時間と題の下に、生徒用・先生用のリンクを並べる）。
                // リンクの名前の長さで列が広がらず、題の列が 1 文字ずつに潰れない。PC の幅は表のまま
                const start = style.indexOf('@media (max-width:620px){#times');
                expect(start).toBeGreaterThan(-1);
                const narrow = style.slice(start);
                expect(narrow).toMatch(/#times table,#times tbody,#times tr,#times td\{display:block\}/);
                expect(narrow).toMatch(/#times tr:first-child\{display:none\}/);
                expect(rule('#times tr', narrow)).toContain('display:grid');
                expect(narrow).toContain('#times td:nth-child(3)::before{content:"生徒用 "');
                expect(narrow).toContain('#times td:nth-child(4)::before{content:"先生用 "');
                // 表の箱は位置の基準になる。リンクの中の読み上げ用の文字（.vh、position:absolute）が
                // 箱の外で位置を決めて、ページ全体を横に広げないように
                expect(rule('.scroll')).toContain('position:relative');
                expect(rule('.scroll')).toContain('overflow-x:auto');
                expect(html).toMatch(/<div class="scroll"><table>/);
            });
        });

        test('the lesson notes and the lesson buttons fit a phone width', () => {
            // スマホの幅で、添え書きが 1 文字だけの行にならず、ボタンがページを横に広げない（EPIC #4603 の R8・#4639）
            const pages = [
                ['index.html'],
                ...SCHOOL_TYPES.map((type) => [type, 'index.html']),
                ...units.map((u) => [u.name, TEACHER_PAGE]),
            ];
            pages.forEach((p) => {
                const style = readPage(...p).match(/<style>([\s\S]*?)<\/style>/)[1];
                const rule = (selector, css = style) => cssRule(css, selector);
                // 添え書きもボタンも、折り返すときに最後の行を 1 文字だけ（「す。」）にしない（.lesson から受けつぐ）
                expect(rule('.lesson')).toContain('text-wrap:pretty');
                // 「レッスンですぐ試す」の見出しの下の添え書きは .lesson の外にあるので、別に付ける
                expect(rule('.try .lbl')).toContain('text-wrap:pretty');
                // 単元カードの添え書き: 右の余白を取らない（375px で 1 行に収まる）
                expect(rule('.card-foot .lesson .lbl')).toContain('padding:0 0 4px .625rem');
                // 入口のレッスンのボタン: 狭い幅では折り返す（320px で横にはみ出さない）。ほかのボタンは nowrap のまま
                const start = style.indexOf('@media (max-width:620px){.actions .lesson .btn');
                expect(start).toBeGreaterThan(-1);
                const narrow = style.slice(start);
                expect(rule('.actions .lesson .btn', narrow)).toContain('white-space:normal');
                expect(rule('.btn')).toContain('white-space:nowrap');
            });
            // 小学校・中学校のページの添え書きは、上の規則が当たる場所（.try の中の .lbl）にある
            ['es', 'jhs'].forEach((type) => {
                expect(readPage(type, 'index.html')).toMatch(
                    /<section class="try" id="lessons"><h2>[^<]*<\/h2>\n<p class="lbl">/,
                );
            });
            // 生徒向けの単元の入口の添え書きも同じ
            units.forEach((u) => {
                expect(readPage(u.name, 'index.html')).toMatch(/\.lesson-unit \{[^}]*text-wrap: pretty;/);
            });
        });

        test('生徒向けの単元の入口: 単元のレッスンは新しいタブで開き、今日の箱があるときは重ねて出さない', () => {
            site.lessons.forEach((lesson) => {
                const page = readPage(lesson.unit, 'index.html');
                expect(page).toContain(
                    `<a href="../../?lesson=${lesson.course}" target="_blank" rel="noopener">レッスンでスモウルビーを試す</a>`,
                );
                expect(page).toContain('.has-today .lesson-unit { display: none; }');
            });
        });

        test('生徒向けの単元の入口: スマホでは行の右のボタンを指で押せる高さ（44px）にする', () => {
            units.forEach((u) => {
                const page = readPage(u.name, 'index.html');
                const phone = page.slice(page.indexOf('@media (max-width: 43.75rem), (max-height: 30rem)'));
                expect(phone).toMatch(/^[^@]*@media[^@]*\.open, \.has-today \.open \{[^}]*min-height: 2\.75rem;/);
            });
        });

        test('生徒向けの単元の入口: スマホではボタンを題名と同じ段に置き、横向きでは時間を 2 列に並べる', () => {
            units.forEach((u) => {
                const page = readPage(u.name, 'index.html');
                const phone = page.slice(page.indexOf('@media (max-width: 43.75rem), (max-height: 30rem)'));
                // 「第 N 時」を題の上に置く（題の下にボタンだけの段を作らない）
                expect(phone).toMatch(/\.row-link \{[^}]*flex-direction: column;/);
                expect(page).not.toMatch(/\.row \{[^}]*flex-wrap: wrap;/);
                const landscape = phone.slice(
                    phone.indexOf('@media (max-height: 30rem) and (min-width: 35rem) and (orientation: landscape)'),
                );
                expect(landscape).toMatch(
                    /^@media[^@]*\.hours \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
                );
            });
        });

        test('生徒向けの単元の入口: 単元のレッスンのボタンは、時間の一覧の下に置く（今日の時間より先に押させない）', () => {
            units.forEach((u) => {
                const page = readPage(u.name, 'index.html');
                if (!page.includes('class="lesson-unit"')) return;
                expect(page.indexOf('class="lesson-unit"')).toBeGreaterThan(page.indexOf('</ol>'));
            });
        });

        test('生徒向けの単元の入口: 行の右のボタンは、文言が違っても幅をそろえて同じ位置に並べる', () => {
            units.forEach((u) => {
                expect(readPage(u.name, 'index.html')).toMatch(/ \.open \{[^}]*width: 10rem;/);
            });
        });

        // 単元の案内（assignments/src/pages/site.json の notes）。版の中身ではないので、目録の unit.json に入れない
        describe('the notes of a unit (site.json notes)', () => {
            const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/pages/site.json'), 'utf8'));
            const RENTAL_URL = 'https://www.artec-kk.co.jp/special/school_programming/pdf/artecrobo1.pdf';
            const externalLinks = (html) =>
                [...html.matchAll(/<a([^>]*)href="(https?:[^"]*)"([^>]*)>/g)].map((m) => ({
                    href: m[2],
                    attrs: `${m[1]} ${m[3]}`,
                }));

            test('each note points at a unit of the catalog', () => {
                expect(site.notes.length).toBeGreaterThan(0);
                site.notes.forEach((n) => {
                    [n.unit].flat().forEach((unit) => expect(index.units.map((u) => u.name)).toContain(unit));
                    // リンクは 1 つ（link）か、教科書会社ごとの表（textbooks）のどちらか
                    expect(Boolean(n.link)).toBe(!n.textbooks);
                    // 教科書の表はリンクを持たない（会社・教科書名・章・ページだけ）
                    const links = n.textbooks ? [] : [n.link];
                    expect(links.length + (n.textbooks || []).length).toBeGreaterThan(0);
                    links.forEach((l) => expect(l.href).toMatch(/^https:\/\//));
                    // 欄が欠けると build.mjs が「undefined」をページに書くので、全部の欄に文字があるかを見る
                    [
                        n.id,
                        n.title,
                        n.text,
                        n.short,
                        ...links.map((l) => l.text),
                        ...(n.textbooks || []).flatMap((t) => [t.publisher, t.book, t.chapter, t.pages]),
                    ].forEach((v) => {
                        expect(typeof v).toBe('string');
                        expect(v.trim()).not.toBe('');
                    });
                });
                const ids = site.notes.map((n) => n.id);
                expect(new Set(ids).size).toBe(ids.length);
            });

            test('the sensor control unit tells teachers where to rent the robots', () => {
                const html = readPage('sensor-control', TEACHER_PAGE);
                expect(html).toContain('data-note="robot-rental"');
                expect(html).toContain('ロボットが学校に無いとき');
                const link = externalLinks(html).find((l) => l.href === RENTAL_URL);
                expect(link).toBeDefined();
                expect(link.attrs).toContain('rel="noopener"');
                expect(link.attrs).toContain('target="_blank"');
                // 価格は 1 人あたり。1 台の価格と読まれないように、条件といつの価格かを一緒に出す
                expect(html).toContain('生徒1人あたり約1,000円〜（税込）');
                expect(html).toContain('4人で1台を3か月借りる場合');
                expect(html).toContain('2027年1月時点');
                expect(html).toContain('1か月の無料レンタル');
                // 案内の PDF はアーテック社のソフトを紹介しているので、この単元で使うものを書いておく
                expect(html).toContain('この単元ではスモウルビーを使います');
                // 案内の枠は、ほかの単元のページには出さない（ほかの単元のカードの 1 行には出る）
                expect(readPage('chat', TEACHER_PAGE)).not.toContain('<div class="info" data-note="robot-rental">');
            });

            test('the junior high school page has a one-line note on the unit card', () => {
                const html = readPage('jhs', 'index.html');
                const card = html.match(/<div class="card" data-unit="sensor-control">.*?<\/div><\/div>/s)[0];
                expect(card).toContain('data-note="robot-rental"');
                const link = externalLinks(card).find((l) => l.href === RENTAL_URL);
                expect(link.attrs).toContain('rel="noopener"');
                expect(readPage('es', 'index.html')).not.toContain(RENTAL_URL);
            });

            test('the student entrance does not show the note', () => {
                // 生徒の入口は生徒用の資料だけを並べる（下の student entrance のテスト）
                expect(fs.readFileSync(path.join(ROOT, 'sensor-control', 'index.html'), 'utf8')).not.toContain(
                    RENTAL_URL,
                );
            });

            // 教科書会社 3 社の紹介（1 つの表に五十音順。どれも同じ見た目にする）
            describe('the textbooks of the chat unit', () => {
                const TEXTBOOKS = [
                    [
                        '開隆堂出版',
                        '技術・家庭 技術分野 テクノロジーに希望をのせて',
                        'D 情報の技術 2-1 双方向性のあるコンテンツのプログラミングによる問題解決',
                        'p.248〜263',
                    ],
                    [
                        '教育図書',
                        '新 技術・家庭 技術分野 明日を創造する',
                        'D編 情報の技術 2章 技術を生かそう①',
                        'p.194〜219',
                    ],
                    [
                        '東京書籍',
                        '新編 新しい技術・家庭 技術分野 未来を創るTechnology',
                        '4編2章 双方向性のあるコンテンツのプログラミングによる問題解決',
                        'p.220〜237',
                    ],
                ];
                const BOX = /<div class="textbooks" data-note="chat-textbooks">.*?<\/table><\/div>/s;
                const cardOf = (html) => html.match(/<div class="card" data-unit="chat">.*?<\/div><\/div>/s)[0];

                // 前の年度版と新しい年度版の、どちらを使う先生にも同じ表を出す
                test.each(['chat', 'chat-2027'])(
                    '%s lists the three textbooks in one table, in the same form',
                    (unit) => {
                        const [box] = readPage(unit, TEACHER_PAGE).match(BOX);
                        expect(box).toContain('<b>教科書とあわせて使う</b>');
                        expect(box).toContain(
                            'この単元と同じ「双方向性のあるコンテンツのプログラミング」を扱っています。',
                        );
                        const ROW =
                            /<tr><th scope="row">(.*?)<span>(.*?)<\/span><\/th><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g;
                        const rows = [...box.matchAll(ROW)].map(([, ...cells]) => cells);
                        expect(rows).toEqual(TEXTBOOKS);
                    },
                );

                // 単元のページには、教科書会社のページへのリンクを足していない（リンク先ごとの決まりは .claude/rules/education-content.md）
                test('no page links to the publishers', () => {
                    const [box] = readPage('chat', TEACHER_PAGE).match(BOX);
                    expect(box).not.toMatch(/<a |https?:/);
                    const pages = [
                        readPage('chat', TEACHER_PAGE),
                        readPage('chat-2027', TEACHER_PAGE),
                        readPage('sensor-control', TEACHER_PAGE),
                        readPage('jhs', 'index.html'),
                        JSON.stringify(site),
                    ];
                    pages.forEach((text) => {
                        expect(text).not.toMatch(/tsho\.jp|tokyo-shoseki|kairyudo|kyoiku-tosho/);
                    });
                });

                test('the table is only on the pages of the chat units', () => {
                    expect(readPage('sensor-control', TEACHER_PAGE)).not.toMatch(BOX);
                    expect(readPage('jhs', 'index.html')).not.toMatch(BOX);
                });

                test.each([
                    ['the junior high school page', ['jhs', 'index.html']],
                    ['the page of another unit', ['sensor-control', TEACHER_PAGE]],
                ])('the chat card on %s does not point at one publisher', (_name, page) => {
                    const card = cardOf(readPage(...page));
                    expect(card).toContain(
                        '<p class="lbl" data-note="chat-textbooks">この単元の題材がある教科書を、単元のページで紹介しています。</p>',
                    );
                    expect(externalLinks(card)).toEqual([]);
                    TEXTBOOKS.forEach(([publisher]) => expect(card).not.toContain(publisher));
                });

                test.each(['chat', 'chat-2027'])('the student entrance of %s does not show the textbooks', (unit) => {
                    const html = fs.readFileSync(path.join(ROOT, unit, 'index.html'), 'utf8');
                    TEXTBOOKS.forEach(([publisher]) => expect(html).not.toContain(publisher));
                });
            });
        });
    });

    // 単元のページからレッスンを開くリンク（site.json の lessons）。行き先は変わらない URL の ?lesson=<コース id>（#4600）
    describe('the lesson of a unit (site.json lessons)', () => {
        const LESSON_NOTE = 'パソコンかタブレットで開くと、レッスンが始まります';
        const lessonOf = (unitName) => (site.lessons || []).find((l) => l.unit === unitName);

        test('each unit maps to a published lesson course', () => {
            expect(site.lessons.map((l) => [l.unit, l.course])).toEqual([
                ['kyou-kara-programmer', 'kyou-kara-programmer'],
                ['chat', 'chat-wo-tsukurou'],
                ['chat-2027', 'chat-wo-tsukurou'],
                ['sensor-control', 'jidou-sensor-motor'],
                ['koshien', 'koshien-ni-chousen'],
            ]);
            site.lessons.forEach((l) => {
                expect(index.units.map((u) => u.name)).toContain(l.unit);
                expect(COURSES.map((c) => c.id)).toContain(l.course);
                // 紙や検索結果から来る URL なので、公開した（変えない）コースの id だけを使う
                expect(PUBLISHED_LESSON_IDS.courses).toContain(l.course);
            });
            const unitNames = site.lessons.map((l) => l.unit);
            expect(new Set(unitNames).size).toBe(unitNames.length);
        });

        test('the unit page for teachers links the lesson near the title', () => {
            index.units.forEach((u) => {
                const html = readPage(u.name, TEACHER_PAGE);
                const lesson = lessonOf(u.name);
                if (!lesson) {
                    expect(html).not.toContain('?lesson=');
                    return;
                }
                const title = html.match(/<div class="title">.*?<\/div>\n/s)[0];
                expect(title).toContain(
                    `<a class="btn secondary" href="../../../?lesson=${lesson.course}" data-lesson="${lesson.course}">`,
                );
                expect(html).toContain(LESSON_NOTE);
            });
        });

        // 主ボタンの補足も、タッチで読めるように見える文で出す（title だけにしない・#4638）
        test('the main button on the unit page for teachers has a visible note for phones', () => {
            const ASSIGN_NOTE = 'エディタを開き、設定の「クラス管理」から課題を作ります。';
            expect(site.assignNote).toBe(ASSIGN_NOTE);
            index.units.forEach((u) => {
                const html = readPage(u.name, TEACHER_PAGE);
                const title = html.match(/<div class="title">.*?<\/div>\n/s)[0];
                expect(title).toContain(
                    `<a class="btn primary" href="../../../">＋ クラス管理でこの単元を課題にする</a><span class="lbl">${ASSIGN_NOTE}</span></div>`,
                );
                // 同じ文を 2 度読ませないので、ボタンの title は外す
                expect(title).not.toMatch(/<a [^>]*title=/);
            });
        });

        test('the school type page links the lesson on the unit card', () => {
            index.units.forEach((u) => {
                const html = readPage(u.schoolType, 'index.html');
                const card = html.match(
                    new RegExp(`<div class="card" data-unit="${u.name}">.*?</div></div>`, 's'),
                )[0];
                const lesson = lessonOf(u.name);
                if (lesson) {
                    expect(hrefs(card)).toContain(`../../?lesson=${lesson.course}`);
                } else {
                    expect(card).not.toContain('?lesson=');
                }
            });
        });

        // タッチではホバーの title が見えないので、ボタンのすぐ下に見える添え書きを出す（#4616）
        test('the lesson button on the unit card has a visible note for phones', () => {
            index.units.forEach((u) => {
                const html = readPage(u.schoolType, 'index.html');
                const card = html.match(
                    new RegExp(`<div class="card" data-unit="${u.name}">.*?</div></div>\\n`, 's'),
                )[0];
                const lesson = lessonOf(u.name);
                if (!lesson) {
                    expect(card).not.toContain(LESSON_NOTE);
                    return;
                }
                expect(card).toMatch(
                    new RegExp(
                        `<div class="lesson"><a class="btn text" href="\\.\\./\\.\\./\\?lesson=${lesson.course}"[^>]*>レッスンを開く</a><span class="lbl">${LESSON_NOTE}`,
                    ),
                );
                // 同じ文を 2 度読ませないので、ボタンの title は外す
                expect(card).not.toMatch(/<a [^>]*\?lesson=[^>]*title=/);
            });
        });

        // 同じページの中で、同じコースへのリンクの言葉は 1 つ（単元のカードとコースのカードで言葉を変えない・#4615）
        test('the links to the same course on a school type page use the same words', () => {
            SCHOOL_TYPES.forEach((type) => {
                const html = readPage(type, 'index.html');
                const texts = {};
                [...html.matchAll(/<a [^>]*href="\.\.\/\.\.\/\?lesson=([^"]+)"[^>]*>(.*?)<\/a>/gs)].forEach(
                    ([, course, text]) => {
                        texts[course] = [...new Set([...(texts[course] || []), text])];
                    },
                );
                Object.entries(texts).forEach(([course, words]) => {
                    expect({ type, course, words }).toEqual({ type, course, words: ['レッスンを開く'] });
                });
            });
        });

        test('the student entrance links the lesson with the note for phones', () => {
            index.units.forEach((u) => {
                const html = readPage(u.name, 'index.html');
                const lesson = lessonOf(u.name);
                if (!lesson) {
                    expect(html).not.toContain('?lesson=');
                    expect(html).not.toContain(LESSON_NOTE);
                    return;
                }
                expect(html).toContain(`href="../../?lesson=${lesson.course}"`);
                expect(html).toContain(LESSON_NOTE);
            });
        });

        test('a unit without a lesson shows no lesson link', () => {
            const u = index.units[0];
            const html = renderUnitPage(u, { ...site, lessons: [] });
            expect(html).not.toContain('?lesson=');
            expect(html).not.toContain(LESSON_NOTE);
        });
    });

    // 学校の種類のページと入口から、レッスン・エディタを開くリンク（site.json の courses・entranceLesson・editorLinks）（#4601）
    describe('the lesson courses of the school type pages (site.json courses)', () => {
        const LESSON_NOTE = 'パソコンかタブレットで開くと、レッスンが始まります';
        const LANGUAGE_NAMES = { blocks: 'ブロック', ruby: 'Ruby', dncl: '日本語' };
        // 学年は通しの数（courses.js の audience.grades）。3〜6 は小学校、7〜9 は中学校、10〜12 は高校
        const SCHOOL_GRADES = { es: [3, 6], jhs: [7, 9], hs: [10, 12] };
        const overlaps = ([a, b], [c, d]) => a <= d && c <= b;
        const lessonSection = (html) => {
            const m = html.match(/<section class="try" id="lessons">.*?<\/section>/s);
            return m ? m[0] : '';
        };

        test('each course of the catalog is a published course with the name of the editor', () => {
            expect(site.courses.length).toBeGreaterThan(0);
            site.courses.forEach((c) => {
                const course = COURSES.find((one) => one.id === c.course);
                expect({ course: c.course, known: !!course }).toEqual({ course: c.course, known: true });
                // 紙や検索結果から来る URL なので、公開した（変えない）コースの id だけを使う
                expect(PUBLISHED_LESSON_IDS.courses).toContain(c.course);
                // 表示名・言語・教科・学年は、エディタのレッスン表と同じ
                expect({ course: c.course, name: c.name }).toEqual({
                    course: c.course,
                    name: lessonsJa[`gui.lessons.course.${c.course}.name`],
                });
                expect({ course: c.course, language: c.language }).toEqual({
                    course: c.course,
                    language: LANGUAGE_NAMES[course.language],
                });
                expect({ course: c.course, subject: c.subject }).toEqual({
                    course: c.course,
                    subject: lessonsJa[`gui.lessons.subject.${course.audience.subject}`],
                });
                expect({ course: c.course, grades: c.grades }).toEqual({
                    course: c.course,
                    grades: course.audience.grades,
                });
            });
            const ids = site.courses.map((c) => c.course);
            expect(new Set(ids).size).toBe(ids.length);
            // 入口のレッスンも公開したコース
            expect(PUBLISHED_LESSON_IDS.courses).toContain(site.entranceLesson);
            expect(ids).toContain(site.entranceLesson);
        });

        // 「通し練習」は、ほかの 4 コースを終えた人のまとめ。時間を計る画面がそろってから紹介する
        const NOT_SHOWN_YET = ['full-practice'];

        test('the catalog has every published course for elementary, junior high and high school', () => {
            const forSchools = COURSES.filter(
                (c) =>
                    PUBLISHED_LESSON_IDS.courses.includes(c.id) &&
                    !NOT_SHOWN_YET.includes(c.id) &&
                    c.audience &&
                    SCHOOL_TYPES.some((type) => overlaps(c.audience.grades, SCHOOL_GRADES[type])),
            ).map((c) => c.id);
            expect(site.courses.map((c) => c.course).sort()).toEqual([...forSchools].sort());
        });

        test('each school type page lists the courses of its grades', () => {
            const expected = {
                es: [
                    'kyou-kara-programmer',
                    'rizumu-wo-tsukurou',
                    'seitakakkei-wo-kakou',
                    'manpokei-wo-tsukurou',
                    'chihou-quiz-wo-tsukurou',
                    'catch-game-wo-tsukurou',
                    'kyou-kara-programmer-ruby',
                    'seitakakkei-wo-kakou-ruby',
                    'chihou-quiz-wo-tsukurou-ruby',
                    'rizumu-wo-tsukurou-ruby',
                    'catch-game-wo-tsukurou-ruby',
                    'koshien-ni-chousen',
                    'koshien-ni-chousen-ruby',
                ],
                jhs: [
                    'kyou-kara-programmer',
                    'chat-wo-tsukurou',
                    'jidou-sensor-motor',
                    'kyou-kara-programmer-ruby',
                    'koshien-ni-chousen',
                    'koshien-ni-chousen-ruby',
                ],
                hs: [
                    'koshien-ni-chousen',
                    'koshien-ni-chousen-ruby',
                    'trace-table',
                    'array-index',
                    'nested-loops',
                    'time-model',
                ],
            };
            SCHOOL_TYPES.forEach((type) => {
                const section = lessonSection(readPage(type, 'index.html'));
                const shown = [...section.matchAll(/data-lesson="([^"]+)"/g)].map((m) => m[1]);
                expect({ type, shown: [...shown].sort() }).toEqual({ type, shown: [...expected[type]].sort() });
                site.courses
                    .filter((c) => overlaps(c.grades, SCHOOL_GRADES[type]))
                    .forEach((c) => {
                        expect(hrefs(section)).toContain(`../../?lesson=${c.course}`);
                        expect(section).toContain(c.name);
                    });
                if (shown.length) expect(section).toContain(LESSON_NOTE);
            });
        });

        test('the course card tells the language, the subject and the grades', () => {
            const section = lessonSection(readPage('es', 'index.html'));
            const card = section.match(/<div class="card" data-course="rizumu-wo-tsukurou">.*?<\/div><\/div>/s)[0];
            expect(card).toContain('リズムをつくろう');
            expect(card).toContain('ブロック・音楽・小3');
            const ruby = section.match(
                /<div class="card" data-course="kyou-kara-programmer-ruby">.*?<\/div><\/div>/s,
            )[0];
            expect(ruby).toContain('Ruby・各教科・小5〜中3');
        });

        // 合うコースの無い学校の種類だけに、エディタを開くボタン（ルビー・日本語の表記も）を代わりに出す
        test('a school type page without a course opens the editor instead (Ruby and the Japanese notation too)', () => {
            SCHOOL_TYPES.forEach((type) => {
                const html = readPage(type, 'index.html');
                const m = html.match(/<section class="try" id="editor">.*?<\/section>/s);
                const hasCourse = site.courses.some((c) => overlaps(c.grades, SCHOOL_GRADES[type]));
                expect({ type, editor: !!m }).toEqual({ type, editor: !hasCourse });
                if (!m) return;
                expect(hrefs(m[0])).toEqual(site.editorLinks.map((l) => `../../${l.query}`));
                expect(html).not.toContain('?lesson=');
            });
        });

        test('the entrance opens the editor and the first lesson', () => {
            const html = readPage('index.html');
            const m = html.match(/<section class="try" id="try">.*?<\/section>/s);
            expect(m).not.toBeNull();
            expect(hrefs(m[0])).toContain('../');
            expect(hrefs(m[0])).toContain(`../?lesson=${site.entranceLesson}`);
            expect(m[0]).toContain(LESSON_NOTE);
        });
    });

    // 年度の札・前の年度版・前後の案内（#5551）。ページは 1 つのままで、開いた日（日本時間）で変わる
    describe('the school year editions on the pages for teachers', () => {
        const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
        const TEACHER_PAGES = units.map((u) => [u.name, TEACHER_PAGE]);
        const SCHOOL_PAGES = SCHOOL_TYPES.map((type) => [type, 'index.html']);
        // テストの jsdom の document にページを入れ、日付を指定してページのスクリプトを動かす（JSON-LD は動かさない）
        const open = (p, date) => {
            const doc = parse(readPage(...p));
            window.history.replaceState(null, '', `/assignments/${p.join('/')}?assignments_date=${date}`);
            document.head.innerHTML = '';
            document.body.innerHTML = doc.body.innerHTML;
            doc.querySelectorAll('script:not([type])').forEach((script) => {
                // eslint-disable-next-line no-new-func
                new Function(script.textContent)();
            });
            return document;
        };
        const names = (root) => [...root.querySelectorAll('[data-unit]')].map((c) => c.dataset.unit);
        const shown = (doc) => {
            const previous = doc.querySelector('[data-previous]');
            return {
                front: names(doc.querySelector('[data-editions] > .cards')),
                previous: previous && !previous.hidden ? names(previous) : [],
            };
        };

        test('every card and every unit page has the school year', () => {
            [...SCHOOL_PAGES, ...TEACHER_PAGES].forEach((p) => {
                parse(readPage(...p))
                    .querySelectorAll('[data-unit]')
                    .forEach((card) => {
                        const { schoolYear } = index.units.find((u) => u.name === card.dataset.unit);
                        expect(card.querySelector('.year').textContent).toBe(`${schoolYear}年度版`);
                    });
            });
            index.units.forEach((u) => {
                const title = parse(readPage(u.name, TEACHER_PAGE)).querySelector('.title');
                expect(title.querySelector('.pill').textContent).toBe(`${u.schoolYear}年度版`);
            });
        });

        test('the junior high school page puts the new edition in front on April 1, 2027', () => {
            const before = shown(open(['jhs', 'index.html'], '2027-03-31'));
            expect(before).toEqual({ front: ['chat', 'chat-2027', 'sensor-control'], previous: [] });
            const doc = open(['jhs', 'index.html'], '2027-04-01');
            expect(shown(doc)).toEqual({ front: ['chat-2027', 'sensor-control'], previous: ['chat'] });
            const details = doc.querySelector('[data-previous]');
            expect(details.open).toBe(false);
            expect(details.querySelector('summary').textContent).toBe('前の年度版（1）');
        });

        test('without the script every unit is in the list', () => {
            const doc = parse(readPage('jhs', 'index.html'));
            expect(shown(doc)).toEqual({ front: ['chat', 'chat-2027', 'sensor-control'], previous: [] });
        });

        test('every page follows the rules shared with the classroom, on every day an edition starts', () => {
            const starts = index.units.filter((u) => u.replaces).map((u) => u.replaces.from);
            expect(starts).toContain('2027-04-01');
            ['2026-12-29', ...starts].forEach((date) => {
                const arranged = arrangeUnits(index, date);
                const expected = (schoolType, self) => {
                    const own = (list) =>
                        list.filter((u) => u.schoolType === schoolType && u.name !== self).map((u) => u.name);
                    return { front: own(arranged.front), previous: own(arranged.previous) };
                };
                SCHOOL_TYPES.forEach((type) =>
                    expect({ type, ...shown(open([type, 'index.html'], date)) }).toEqual({
                        type,
                        ...expected(type, null),
                    }),
                );
                index.units.forEach((u) => {
                    const doc = open([u.name, TEACHER_PAGE], date);
                    if (doc.querySelector('[data-editions]')) {
                        expect({ unit: u.name, ...shown(doc) }).toEqual({
                            unit: u.name,
                            ...expected(u.schoolType, u.name),
                        });
                    }
                    // 案内: 新しい年度版へは、その日が来てから。前の年度版へは、いつも
                    const { newer, older } = editionLinks(index, u.name, date);
                    const href = (selector) => {
                        const box = doc.querySelector(selector);
                        return box && !box.hidden ? box.querySelector('a').getAttribute('href') : null;
                    };
                    expect({ unit: u.name, date, newer: href('[data-newer]'), older: href('[data-older]') }).toEqual({
                        unit: u.name,
                        date,
                        newer: newer && `../../${newer}/teacher/`,
                        older: older && `../../${older}/teacher/`,
                    });
                });
            });
        });

        test('the words of the guides between the editions', () => {
            const older = open(['chat-2027', TEACHER_PAGE], '2026-12-29').querySelector('[data-older]');
            expect(older.textContent).toBe('8時間の2026年度版は、こちらにあります。2026年度版のページを見る');
            expect(open(['chat', TEACHER_PAGE], '2027-03-31').querySelector('[data-newer]').hidden).toBe(true);
            const newer = open(['chat', TEACHER_PAGE], '2027-04-01').querySelector('[data-newer]');
            expect(newer.textContent).toBe('これは2026年度版です。2027年度版のページを見る');
        });

        // ページの属性から読んだ名前を href に入れると、CodeQL が「DOM text reinterpreted as HTML」と警告し、develop への PR が落ちる
        test('the address of the guide comes from the catalog in the page, not from an attribute of the page', () => {
            const addresses = [...SCHOOL_PAGES, ...TEACHER_PAGES].flatMap((p) =>
                [...parse(readPage(...p)).querySelectorAll('script:not([type])')].flatMap((script) =>
                    [...script.textContent.matchAll(/\.href = (.*);/g)].map((m) => m[1]),
                ),
            );
            expect(addresses.length).toBeGreaterThan(0);
            expect([...new Set(addresses)]).toEqual(["'../../' + unit.name + '/teacher/'"]);
        });

        test('the student entrance has no guide and no school year', () => {
            index.units.forEach((u) => {
                const doc = parse(readPage(u.name, 'index.html'));
                expect(doc.querySelector('[data-newer], [data-older], [data-editions], .year')).toBeNull();
            });
        });
    });

    // 別名の URL（/assignments/chat-2026/ など・#5551）: ビルドが同じ中身をもう 1 か所に置く
    describe('the URLs with the school year (aliases)', () => {
        test('every unit whose name has no school year is copied to <unit>-<year>/', () => {
            expect(aliasFolders()).toEqual(
                index.units.filter(unitAlias).map((u) => ({ unit: u.name, alias: unitAlias(u) })),
            );
            expect(aliasFolders().map((a) => a.alias)).toEqual([
                'kyou-kara-programmer-2026',
                'chat-2026',
                'sensor-control-2026',
                'koshien-2026',
            ]);
            aliasFolders().forEach(({ unit, alias }) => {
                expect(resolveUnitName(index, alias)).toBe(unit);
                // 置き場がぶつからない
                expect(exists(alias)).toBe(false);
                expectUsableName(alias);
            });
        });

        test('the build copies the folders, and the pages keep the URL without the year for the search', () => {
            const config = fs.readFileSync(path.resolve(__dirname, '../../webpack.config.js'), 'utf8');
            expect(config).toContain("require('../../assignments/src/editions.cjs').aliasFolders()");
            aliasFolders().forEach(({ unit }) => {
                ['', 'teacher/'].forEach((dir) => {
                    const doc = new DOMParser().parseFromString(readPage(unit, dir, 'index.html'), 'text/html');
                    expect(doc.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(
                        `${ASSIGNMENTS_URL}${unit}/${dir}`,
                    );
                });
            });
        });
    });

    test('the worksheets of the lesson courses open the newest edition of the unit on every day', () => {
        const worksheets = COURSES.flatMap((c) => c.materials).filter((m) => m.kind === MATERIAL_KINDS.WORKSHEET);
        const starts = index.units.filter((u) => u.replaces).map((u) => u.replaces.from);
        ['2026-12-29', '2027-03-31', ...starts, '2099-12-31'].forEach((date) => {
            worksheets.forEach((m) => {
                const base = m.url.slice(ASSIGNMENTS_URL.length, -1);
                expect({ id: m.id, date, url: materialUrl(m, date) }).toEqual({
                    id: m.id,
                    date,
                    url: `${ASSIGNMENTS_URL}${currentUnitName(index, base, date)}/`,
                });
            });
        });
        const chat = worksheets.find((m) => m.id === 'worksheet-d2-chat');
        expect(materialUrl(chat, '2027-03-31')).toBe(`${ASSIGNMENTS_URL}chat/`);
        expect(materialUrl(chat, '2027-04-01')).toBe(`${ASSIGNMENTS_URL}chat-2027/`);
    });

    test('the worksheets of the lesson courses link to the unit URL', () => {
        const worksheets = COURSES.flatMap((c) => c.materials).filter((m) => m.kind === MATERIAL_KINDS.WORKSHEET);
        expect(worksheets.length).toBeGreaterThan(0);
        worksheets.forEach((m) => {
            expect(m.url.slice(0, ASSIGNMENTS_URL.length)).toBe(ASSIGNMENTS_URL);
            expect(m.url.slice(ASSIGNMENTS_URL.length)).toMatch(/^[a-z0-9-]+\/$/);
            const unitName = m.url.slice(ASSIGNMENTS_URL.length, -1);
            expect(units.map((u) => u.name)).toContain(unitName);
        });
    });

    describe('the student entrance of each unit (<unit>/index.html)', () => {
        const page = (name) => fs.readFileSync(path.join(ROOT, name, 'index.html'), 'utf8');
        // ページの中の a の href を、単元のフォルダから見たパスで並べる
        const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
        const hrefs = (html) => [...parse(html).querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
        // テストの jsdom の document にページを入れ、URL の # を付けてページのスクリプトを動かす
        const open = (name, hash = '') => {
            const doc = parse(page(name));
            window.history.replaceState(null, '', `/assignments/${name}/${hash}`);
            document.head.innerHTML = '';
            document.body.innerHTML = doc.body.innerHTML;
            doc.querySelectorAll('script').forEach((script) => {
                // eslint-disable-next-line no-new-func
                new Function(script.textContent)();
            });
            return window;
        };

        test('is made from the catalog (run node assignments/src/unit-page.mjs assignments)', () => {
            index.units.forEach((u) => {
                const same =
                    page(u.name) ===
                    renderUnitPage(u, site, readUnitLessons(ROOT, u), readLessonNames(path.join(ROOT, 'src')));
                expect({ unit: u.name, same }).toEqual({
                    unit: u.name,
                    same: true,
                });
            });
        });

        test('links every student file of the unit and nothing for teachers or other units', () => {
            index.units.forEach((u) => {
                const links = hrefs(page(u.name));
                const studentFiles = u.times.flatMap((t) =>
                    t.files.filter((f) => f.audience === 'student').map((f) => `${t.name}/${f.file}`),
                );
                studentFiles.forEach((f) =>
                    expect({ unit: u.name, links }).toEqual({ unit: u.name, links: expect.arrayContaining([f]) }),
                );
                // エディタ（../../）と、その単元・その時間のレッスン（../../?lesson=...）へは行ってよい
                const unitLesson = (site.lessons || []).find((l) => l.unit === u.name);
                const lessonLinks = u.times
                    .map((t) => lessonTarget(readUnitLessons(ROOT, u)[t.name]))
                    .filter(Boolean)
                    .map((target) => `../../?lesson=${target.path}`)
                    .concat(unitLesson ? [`../../?lesson=${unitLesson.course}`] : []);
                links
                    .filter((href) => href !== '../../' && !lessonLinks.includes(href))
                    .forEach((href) => {
                        // 生徒用の資料だけ（先生用・ほかの単元・先生向けの入口へは行かない）
                        expect({ unit: u.name, href, ok: studentFiles.includes(href) }).toEqual({
                            unit: u.name,
                            href,
                            ok: true,
                        });
                    });
                expect(page(u.name)).not.toContain('teacher/');
                // PowerPoint は先生が Google Classroom で配るもの。生徒の入口には出さない
                expect(page(u.name)).not.toContain('.pptx');
            });
        });

        test('shows every time as a row that opens its student file', () => {
            const w = open('chat');
            const rows = [...w.document.querySelectorAll('[data-time]')];
            expect(rows.map((r) => r.getAttribute('data-time'))).toEqual(units.find((u) => u.name === 'chat').times);
            expect(rows.map((r) => r.querySelector('.number').textContent)).toEqual(
                [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `第 ${n} 時`),
            );
            expect(rows[2].querySelector('a').getAttribute('href')).toBe('message/student/worksheet.pdf');
            expect(rows.every((r) => !r.hidden)).toBe(true);
            expect(w.document.getElementById('today').hidden).toBe(true);
        });

        test('counts the hours of an assignment of 2 hours or more', () => {
            const w = open('sensor-control');
            const last = [...w.document.querySelectorAll('[data-time]')].pop();
            expect(last.querySelector('.number').textContent).toBe('第 6〜10 時');
        });

        test('#<time> shows the time as today with the button to open its worksheet', () => {
            const w = open('chat', '#message');
            const today = w.document.getElementById('today');
            expect(today.hidden).toBe(false);
            expect(today.querySelector('.today-title').textContent).toBe('第 3 時 メッセージで 2 人がやりとりする');
            // 主ボタンはレッスン（新しいタブ）、副ボタンはワークシート
            const lesson = today.querySelector('a.primary');
            expect(lesson.getAttribute('href')).toBe('../../?lesson=chat-wo-tsukurou/chat-l3/chat-l3-local-message');
            expect(lesson.textContent).toBe('やってみる');
            expect(lesson.getAttribute('target')).toBe('_blank');
            expect(lesson.getAttribute('rel')).toBe('noopener');
            expect(today.querySelector('.today-lesson').textContent).toBe(
                'レッスン: チャットをつくろう › メッシュでつながろう › メッセージと変数を分けて送ろう（同じコンピューターの中）',
            );
            expect(today.querySelector('.today-lesson').hidden).toBe(false);
            const button = today.querySelector('a.secondary');
            expect(button.getAttribute('href')).toBe('message/student/worksheet.pdf');
            expect(button.textContent).toBe('ワークシートを開く');
            expect(button.hasAttribute('target')).toBe(false);
            // 今日の時間は「ほかの時間」の列から外す
            const rows = [...w.document.querySelectorAll('[data-time]')];
            expect(rows.filter((r) => !r.hidden).map((r) => r.getAttribute('data-time'))).not.toContain('message');
            expect(rows.filter((r) => !r.hidden)).toHaveLength(7);
            expect(w.document.getElementById('others-label').hidden).toBe(false);
            // 右に 1 ページ目の見本
            expect(w.document.getElementById('preview').hidden).toBe(false);
            expect(w.document.querySelector('#preview object').getAttribute('data')).toBe(
                'message/student/worksheet.pdf#page=1&view=FitH',
            );
        });

        test('an unknown #<time> shows the list only', () => {
            const w = open('chat', '#%3Cimg%20src%3Dx%3E');
            expect(w.document.getElementById('today').hidden).toBe(true);
            expect([...w.document.querySelectorAll('[data-time]')].every((r) => !r.hidden)).toBe(true);
            expect(w.document.querySelector('img')).toBeNull();
        });

        test('the map of the first step opens with its own label', () => {
            const w = open('kyou-kara-programmer', '#first-step');
            expect(w.document.querySelector('#today a.secondary').textContent).toBe('スモウルビーの地図を開く');
            expect(w.document.querySelector('#today a.primary').getAttribute('href')).toBe(
                '../../?lesson=kyou-kara-programmer/blocks-l0',
            );
        });

        test('each row has the worksheet and lesson buttons, and a time without lessons opens the editor', () => {
            const w = open('chat');
            const row = (name) => w.document.querySelector(`[data-time="${name}"]`);
            const ws = row('message').querySelector('a.open.ws');
            expect(ws.getAttribute('href')).toBe('message/student/worksheet.pdf');
            expect(ws.textContent).toBe('ワークシートを開く');
            // 行の左と同じ所なので、Tab と読み上げでは飛ばす
            expect(ws.getAttribute('tabindex')).toBe('-1');
            expect(ws.getAttribute('aria-hidden')).toBe('true');
            const lesson = row('message').querySelector('a.open.lesson');
            expect(lesson.getAttribute('href')).toBe('../../?lesson=chat-wo-tsukurou/chat-l3/chat-l3-local-message');
            expect(lesson.textContent).toBe('やってみる');
            expect(lesson.getAttribute('target')).toBe('_blank');
            // レッスンの無い時間（設計）は、エディタだけを開く
            const editor = row('design').querySelector('a.open.lesson');
            expect(editor.getAttribute('href')).toBe('../../');
            expect(editor.textContent).toBe('やってみる');
            expect(editor.getAttribute('target')).toBe('_blank');
            // レッスンが 2 つ以上なら最初のレッスン（チャレンジが無ければレッスンまで）
            expect(row('intro').querySelector('a.open.lesson').getAttribute('href')).toBe(
                '../../?lesson=kyou-kara-programmer/blocks-l1',
            );
        });

        test('#<time> without lessons shows the button to open the editor', () => {
            const w = open('chat', '#design');
            const today = w.document.getElementById('today');
            const main = today.querySelector('a.primary');
            expect(main.getAttribute('href')).toBe('../../');
            expect(main.textContent).toBe('やってみる');
            expect(main.getAttribute('target')).toBe('_blank');
            expect(today.querySelector('.today-lesson').hidden).toBe(true);
            expect(today.querySelector('a.secondary').getAttribute('href')).toBe('design/student/worksheet.pdf');
        });

        test('the lesson of a time is the first lesson (or its first challenge) and its names are the lesson names', () => {
            const names = readLessonNames(path.join(ROOT, 'src'));
            index.units.forEach((u) => {
                const lessons = readUnitLessons(ROOT, u);
                u.times.forEach((t) => {
                    const target = lessonTarget(lessons[t.name]);
                    if (!target) return;
                    const course = COURSES.find((c) => c.id === target.course);
                    const lesson = courseLessons(course).find((l) => l.id === target.lesson);
                    if (target.challenge) {
                        // 最初のチャレンジは最初のレッスンのもの（URL の 2 つ目と合う）
                        expect({
                            time: t.name,
                            ok: lesson.challenges.some((c) => c.id === target.challenge),
                        }).toEqual({
                            time: t.name,
                            ok: true,
                        });
                    }
                    // 名前の表（lesson-names.json）は、レッスンの文言（lessons.locale.js の ja）と同じ
                    expect({ time: t.name, course: names.courses[target.course] }).toEqual({
                        time: t.name,
                        course: lessonsJa[`gui.lessons.course.${target.course}.name`],
                    });
                    expect({ time: t.name, lesson: names.lessons[target.lesson] }).toEqual({
                        time: t.name,
                        lesson: lessonsJa[`gui.lessons.lesson.${target.lesson}.name`],
                    });
                    if (target.challenge) {
                        expect({ time: t.name, challenge: names.challenges[target.challenge] }).toEqual({
                            time: t.name,
                            challenge: lessonsJa[`gui.lessons.challenge.${target.challenge}.name`],
                        });
                    }
                });
            });
        });
    });

    // 高校の 2 単元の原本（ワークシート・記入例・評価規準・指導計画）。コースのレッスンができるまでは
    // 目録の upcoming に置いたまま、原本だけを assignments/src/hs-info1/ に置く（#3690）
    describe('the sources of the high school units (assignments/src/hs-info1/)', () => {
        const SRC = path.join(ROOT, 'src', 'hs-info1');
        const HS_UNITS = [
            { dir: 'algorithm', upcoming: 'アルゴリズムとプログラミング（日本語の表記とRuby）', hours: 8 },
            { dir: 'network', upcoming: 'ネットワークとデータ（メッシュ）', hours: 6 },
        ];
        const read = (...p) => fs.readFileSync(path.join(SRC, ...p), 'utf8');

        test('the two units are the two upcoming high school units', () => {
            expect(index.upcoming.filter((u) => u.schoolType === 'hs').map((u) => u.title)).toEqual(
                HS_UNITS.map((u) => u.upcoming),
            );
        });

        HS_UNITS.forEach((u) => {
            describe(u.dir, () => {
                test('has a worksheet and a rubric with the title of the unit', () => {
                    expect(read(u.dir, 'worksheet.html')).toContain(`<title>${u.upcoming}`);
                    expect(read(u.dir, 'rubric.html')).toContain(`<title>${u.upcoming}`);
                });

                test('the worksheet turns into the teacher copy with the filled-in examples', () => {
                    const html = read(u.dir, 'worksheet.html');
                    expect(html).toContain('id="tg"');
                    expect(html).toContain('href="../worksheet.css"');
                    expect((html.match(/class="ans/g) || []).length).toBeGreaterThan(10);
                    expect(html).toContain('class="teacher-note"');
                });

                test('the worksheet has one page for each hour and a page for the plan of the unit', () => {
                    const html = read(u.dir, 'worksheet.html');
                    const pages = (html.match(/<section class="sheet/g) || []).length;
                    expect(pages).toBe(u.hours + 1);
                    for (let h = 1; h <= u.hours; h++) expect(html).toContain(`第 ${h} 時`);
                });

                test('the rubric has the three viewpoints, the rubric and the teaching plan for every hour', () => {
                    const html = read(u.dir, 'rubric.html');
                    [
                        '知識・技能',
                        '思考・判断・表現',
                        '主体的に学習に取り組む態度',
                        'ルーブリック',
                        '指導計画',
                    ].forEach((w) => expect(html).toContain(w));
                    expect((html.match(/<tr class="plan">/g) || []).length).toBe(u.hours);
                });

                test('the sources call the exam notation 共通テスト用プログラム表記, not DNCL', () => {
                    ['worksheet.html', 'rubric.html'].forEach((f) => expect(read(u.dir, f)).not.toMatch(/DNCL/));
                });
            });
        });
    });

    // 先生が検索の箱に打つ言葉（学校の種類・教科・学習指導要領の項目・ワークシート・無料）を題名と説明に入れる（#4577）
    describe('search words and structured data (assignments/src/search.mjs)', () => {
        const metaContent = (html, name) => {
            const m = html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`));
            return (
                m &&
                // &amp; を最後に戻す（先に戻すと &amp;quot; が " になり、二重に戻してしまう）
                m[1]
                    .replace(/&quot;/g, '"')
                    .replace(/&#39;/g, "'")
                    .replace(/&amp;/g, '&')
            );
        };
        const titleOf = (html) => html.match(/<title>([^<]*)<\/title>/)[1].replace(/&amp;/g, '&');
        const textOf = (html) => `${titleOf(html)}\n${metaContent(html, 'description')}`;
        const jsonLd = (html) =>
            [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)].map((m) =>
                JSON.parse(m[1]),
            );
        const schoolOf = (u) => site.schools.find((s) => s.type === u.schoolType);
        const page = (name) => readPage(name, 'index.html');

        test('the entrance has the words for every school type', () => {
            const text = textOf(readPage('index.html'));
            ['小学校', '中学校', '高校', 'プログラミング', '教材', 'ワークシート', '無料'].forEach((w) =>
                expect({ w, has: text.includes(w) }).toEqual({ w, has: true }),
            );
            expect(titleOf(readPage('index.html'))).toMatch(/ \| スモウルビー標準課題$/);
        });

        test('each school type page has the words teachers search with', () => {
            const words = {
                es: ['小学校', 'プログラミング', '教材', '授業'],
                jhs: [
                    '中学校',
                    '技術',
                    '計測・制御',
                    'ネットワーク',
                    '双方向性のあるコンテンツ',
                    'ワークシート',
                    '授業',
                ],
                hs: ['高校', '情報I', 'プログラミング', '教材'],
            };
            SCHOOL_TYPES.forEach((type) => {
                const html = readPage(type, 'index.html');
                const title = titleOf(html);
                expect(title).toMatch(/ \| スモウルビー標準課題$/);
                expect(title).toContain(site.schools.find((s) => s.type === type).name);
                words[type].forEach((w) =>
                    expect({ type, w, has: textOf(html).includes(w) }).toEqual({ type, w, has: true }),
                );
            });
        });

        test('each unit page for teachers tells the school type, the subject, the item, the hours and free', () => {
            index.units.forEach((u) => {
                const school = schoolOf(u);
                const html = readPage(u.name, TEACHER_PAGE);
                const title = titleOf(html);
                expect(title).toContain(school.name);
                expect(title).toContain(u.title);
                expect(title).toMatch(/（先生用） \| スモウルビー標準課題$/);
                const description = metaContent(html, 'description');
                [school.name, `全${u.hours}時間`, '無料', '授業', ...u.curriculum.map((c) => c.item)].forEach((w) =>
                    expect({ unit: u.name, w, has: description.includes(w) }).toEqual({ unit: u.name, w, has: true }),
                );
            });
            const jhs = index.units.filter((u) => u.schoolType === 'jhs');
            const text = jhs.map((u) => textOf(readPage(u.name, TEACHER_PAGE))).join('\n');
            ['技術', 'ワークシート', '計測・制御', 'ネットワーク', '双方向性のあるコンテンツ'].forEach((w) =>
                expect({ w, has: text.includes(w) }).toEqual({ w, has: true }),
            );
        });

        test('each unit page for teachers has a LearningResource in JSON-LD made from the catalog', () => {
            index.units.forEach((u) => {
                const school = schoolOf(u);
                const html = readPage(u.name, TEACHER_PAGE);
                const data = jsonLd(html);
                expect(data).toHaveLength(1);
                const minutes = u.hours * school.minutesPerHour;
                const duration = `PT${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}H` : ''}${
                    minutes % 60 ? `${minutes % 60}M` : ''
                }`;
                expect(data[0]).toEqual(
                    expect.objectContaining({
                        '@context': 'https://schema.org',
                        '@type': 'LearningResource',
                        name: u.title,
                        description: metaContent(html, 'description'),
                        educationalLevel: school.name,
                        timeRequired: duration,
                        inLanguage: 'ja',
                        isAccessibleForFree: true,
                        license: 'https://creativecommons.org/publicdomain/zero/1.0/',
                        url: `https://smalruby.app/assignments/${u.name}/teacher/`,
                    }),
                );
                expect(data[0].learningResourceType).toEqual(expect.arrayContaining([expect.any(String)]));
                expect(data[0].educationalAlignment.map((a) => a.targetName)).toEqual(
                    u.curriculum.map((c) => expect.stringContaining(c.item)),
                );
            });
            const chat = jsonLd(readPage('chat', TEACHER_PAGE))[0];
            expect(chat.learningResourceType).toContain('ワークシート');
            expect(chat.timeRequired).toBe('PT6H40M');
        });

        test('the student entrance tells a teacher what it is from the search result', () => {
            index.units.forEach((u) => {
                const school = schoolOf(u);
                const html = page(u.name);
                const description = metaContent(html, 'description');
                [school.name, `全${u.hours}時間`, '生徒用', ...u.curriculum.map((c) => c.item)].forEach((w) =>
                    expect({ unit: u.name, w, has: description.includes(w) }).toEqual({ unit: u.name, w, has: true }),
                );
                expect(titleOf(html)).toContain(school.name);
                // 検索の着地は先生用のページ。構造化データは先生用のページだけに入れる
                expect(jsonLd(html)).toEqual([]);
            });
        });
    });

    // 名前を変えたら、古い名前の置き場にある版のフォルダを、新しい名前の置き場へも写す（#3454）。
    // クラス管理は課題に残した id を目録の `moved` でたどり、新しい名前の置き場の残した版を読むため。
    describe('renamed names (moved)', () => {
        // 置き場（root）の、古い名前の版のフォルダの時間ごとに、新しい名前の置き場の写しを確かめる
        // 古い版の時間の id は、クラス管理と同じ findStandardTime で `moved` をたどる
        const expectCarried = (root, idx) => {
            const ids = idx.units.flatMap((u) => u.times.map((t) => t.id));
            const oldUnits = fs
                .readdirSync(root, { withFileTypes: true })
                .filter((d) => d.isDirectory() && d.name !== 'src' && !SCHOOL_TYPES.includes(d.name))
                .map((d) => d.name);
            const checked = [];
            oldUnits.forEach((unitName) => {
                fs.readdirSync(path.join(root, unitName), { withFileTypes: true })
                    .filter((d) => d.isDirectory() && VERSION_DIR_RE.test(d.name))
                    .forEach((v) => {
                        const vDir = path.join(root, unitName, v.name);
                        fs.readdirSync(vDir, { withFileTypes: true })
                            .filter(
                                (d) => d.isDirectory() && fs.existsSync(path.join(vDir, d.name, 'assignment.json')),
                            )
                            .forEach((d) => {
                                const meta = JSON.parse(
                                    fs.readFileSync(path.join(vDir, d.name, 'assignment.json'), 'utf8'),
                                );
                                if (ids.includes(meta.id)) return;
                                const found = findStandardTime(idx, meta.id);
                                if (!found) return;
                                const to = found.time.id;
                                const { unit, name } = { unit: found.unit.name, name: found.time.name };
                                const copy = path.join(root, unit, v.name, name);
                                expect({ from: meta.id, to, version: v.name, copied: fs.existsSync(copy) }).toEqual({
                                    from: meta.id,
                                    to,
                                    version: v.name,
                                    copied: true,
                                });
                                const copied = JSON.parse(
                                    fs.readFileSync(path.join(copy, 'assignment.json'), 'utf8'),
                                );
                                const { id, unit: u, name: n, ...rest } = copied;
                                const { id: oid, unit: ou, name: on, ...orest } = meta; // eslint-disable-line no-unused-vars
                                // 写しは新しい名前を持ち、ほかの中身（版を含む）は古い版のまま
                                expect({ id, unit: u, name: n }).toEqual({ id: to, unit, name });
                                expect(rest).toEqual(orest);
                                listFiles(path.join(vDir, d.name))
                                    .filter((f) => f !== 'assignment.json')
                                    .forEach((f) =>
                                        expect(
                                            fs
                                                .readFileSync(path.join(copy, f))
                                                .equals(fs.readFileSync(path.join(vDir, d.name, f))),
                                        ).toBe(true),
                                    );
                                checked.push(`${to}@${v.name}`);
                            });
                    });
            });
            return checked;
        };

        test('old versions under the old names are copied to the new names', () => {
            expectCarried(ROOT, index);
        });

        // 公開スクリプトと同じく、写せるかを確かめて（plan_moved_versions）から写す
        const runCarry = (root, unit, version) =>
            execFileSync(
                'python3',
                [
                    '-c',
                    'import json,sys; sys.path.insert(0, sys.argv[1]); import publish_unit as p; ' +
                        'u = json.loads(sys.argv[3]); ' +
                        'p.carry_moved_versions(sys.argv[2], u, p.plan_moved_versions(sys.argv[2], u, sys.argv[4]))',
                    path.join(ROOT, 'src'),
                    root,
                    JSON.stringify(unit),
                    version,
                ],
                { stdio: 'pipe' },
            );
        const time = (unit, name, version, title = name) => ({
            schemaVersion: 2,
            id: `${unit}-${name}`,
            unit,
            name,
            version,
            title,
            files: [{ file: 'student/worksheet.pdf', kind: 'worksheet', audience: 'student' }],
        });
        const withTmp = (fn) => {
            const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'standard-moved-'));
            const write = (rel, data) => {
                fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
                fs.writeFileSync(path.join(tmp, rel), typeof data === 'string' ? data : `${JSON.stringify(data)}\n`);
            };
            try {
                fn(tmp, write);
            } finally {
                fs.rmSync(tmp, { recursive: true, force: true });
            }
        };
        // 単元 old-unit の名前を new-unit に変えた目録
        const renamedUnitIndex = (times) => ({
            schemaVersion: 2,
            units: [
                { name: 'new-unit', version: '1.1.0', times: times.map((n) => ({ id: `new-unit-${n}`, name: n })) },
            ],
            upcoming: [],
            moved: [{ kind: 'unit', from: 'old-unit', to: 'new-unit' }],
        });

        test('the publish script copies old versions to the renamed unit and time', () => {
            withTmp((tmp, write) => {
                // 単元 old-unit（時間 a・b）を new-unit に、時間 new-unit-b を new-unit-c に名前を変えた
                write('old-unit/v1.0.0/unit.json', {
                    schemaVersion: 2,
                    name: 'old-unit',
                    version: '1.0.0',
                    times: ['a', 'b'],
                    files: [{ file: 'teacher/rubric.pdf', kind: 'rubric', audience: 'teacher' }],
                });
                write('old-unit/v1.0.0/teacher/rubric.pdf', 'rubric 1.0.0');
                write('old-unit/v1.0.0/a/assignment.json', time('old-unit', 'a', '1.0.0'));
                write('old-unit/v1.0.0/a/student/worksheet.pdf', 'a 1.0.0');
                write('old-unit/v1.0.0/b/assignment.json', time('old-unit', 'b', '1.0.0'));
                write('old-unit/v1.0.0/b/student/worksheet.pdf', 'b 1.0.0');
                // 名前を変えたあとの版（v1.1.0）は、新しい名前の置き場にある
                write('new-unit/v1.1.0/a/assignment.json', time('new-unit', 'a', '1.1.0'));
                write('new-unit/v1.1.0/a/student/worksheet.pdf', 'a 1.1.0');
                const idx = {
                    schemaVersion: 2,
                    units: [
                        {
                            name: 'new-unit',
                            version: '1.1.0',
                            times: [
                                { id: 'new-unit-a', name: 'a' },
                                { id: 'new-unit-c', name: 'c' },
                            ],
                        },
                    ],
                    upcoming: [],
                    moved: [
                        { kind: 'unit', from: 'old-unit', to: 'new-unit' },
                        { kind: 'time', from: 'new-unit-b', to: 'new-unit-c' },
                    ],
                };
                write('index.json', idx);
                const unit = { name: 'new-unit', times: [{ name: 'a' }, { name: 'c' }] };
                runCarry(tmp, unit, '1.1.0');
                expect(expectCarried(tmp, idx).sort()).toEqual(['new-unit-a@v1.0.0', 'new-unit-c@v1.0.0']);
                // 単元の資料と unit.json も写し、unit.json は新しい名前を持つ
                const unitJson = JSON.parse(fs.readFileSync(path.join(tmp, 'new-unit/v1.0.0/unit.json'), 'utf8'));
                expect(unitJson).toMatchObject({ name: 'new-unit', version: '1.0.0', times: ['a', 'c'] });
                expect(fs.readFileSync(path.join(tmp, 'new-unit/v1.0.0/teacher/rubric.pdf'), 'utf8')).toBe(
                    'rubric 1.0.0',
                );
                // 名前を変えたあとの版は変えない。古い名前の置き場も変えない・消さない
                expect(fs.readFileSync(path.join(tmp, 'new-unit/v1.1.0/a/student/worksheet.pdf'), 'utf8')).toBe(
                    'a 1.1.0',
                );
                expect(fs.readdirSync(path.join(tmp, 'new-unit/v1.1.0'))).toEqual(['a']);
                expect(
                    JSON.parse(fs.readFileSync(path.join(tmp, 'old-unit/v1.0.0/a/assignment.json'), 'utf8')).id,
                ).toBe('old-unit-a');
                // もう一度流しても、置いた写しを変えない
                fs.writeFileSync(path.join(tmp, 'new-unit/v1.0.0/a/student/worksheet.pdf'), 'kept');
                runCarry(tmp, unit, '1.1.0');
                expect(fs.readFileSync(path.join(tmp, 'new-unit/v1.0.0/a/student/worksheet.pdf'), 'utf8')).toBe(
                    'kept',
                );
            });
        });

        // 版の番号がぶつかるときは、何も置かずに止まる（黙って飛ばすと、古い課題が別の中身を読む）
        test('the publish script stops when the new name starts over with the same version', () => {
            withTmp((tmp, write) => {
                write('old-unit/v1.0.0/a/assignment.json', time('old-unit', 'a', '1.0.0'));
                write('old-unit/v1.0.0/a/student/worksheet.pdf', 'a 1.0.0');
                write('index.json', renamedUnitIndex(['a']));
                const unit = { name: 'new-unit', times: [{ name: 'a' }] };
                expect(() => runCarry(tmp, unit, '1.0.0')).toThrow(/version newer than 1\.0\.0/);
                expect(fs.existsSync(path.join(tmp, 'new-unit'))).toBe(false);
            });
        });

        test('the publish script stops when the place of the copy has other contents', () => {
            withTmp((tmp, write) => {
                write('old-unit/v1.0.0/a/assignment.json', time('old-unit', 'a', '1.0.0'));
                write('old-unit/v1.0.0/a/student/worksheet.pdf', 'a 1.0.0');
                write('new-unit/v1.0.0/a/assignment.json', time('new-unit', 'a', '1.0.0', 'other'));
                write('index.json', renamedUnitIndex(['a']));
                const unit = { name: 'new-unit', times: [{ name: 'a' }] };
                expect(() => runCarry(tmp, unit, '1.1.0')).toThrow(/already has other contents/);
                expect(
                    JSON.parse(fs.readFileSync(path.join(tmp, 'new-unit/v1.0.0/a/assignment.json'), 'utf8')).title,
                ).toBe('other');
            });
        });
    });

    // 高校生向け・2 時間の甲子園の特別授業（#3329）。1 時間 = 1 課題で、ワークシートは 3〜6 ページの「便利な道具」
    test('the koshien special class for high school takes 2 hours with 3 to 6 worksheet pages', () => {
        const unit = readJson('koshien', 'unit.json');
        expect(unit.schoolType).toBe('hs');
        expect(unit.hours).toBe(2);
        expect(unit.times).toEqual(['search-goal', 'strategy']);
        const [first, second] = unit.times.map((name) => readJson('koshien', name, 'assignment.json'));
        expect(first.lessons).toEqual([
            {
                course: 'koshien-ni-chousen',
                lessons: ['koshien-l1', 'koshien-l2', 'koshien-l3', 'koshien-l4', 'koshien-l5', 'koshien-l6'],
            },
        ]);
        expect(second.lessons).toEqual([
            {
                course: 'koshien-ni-chousen',
                lessons: ['koshien-l7', 'koshien-l8', 'koshien-l9', 'koshien-l10', 'koshien-l11'],
            },
        ]);
        const pages = [...first.worksheetPages, ...second.worksheetPages];
        expect(new Set(pages).size).toBe(pages.length);
        expect(pages.length).toBeGreaterThanOrEqual(3);
        expect(pages.length).toBeLessThanOrEqual(6);
        // 2 時間目に作戦シートを提出し、作品は「AI を保存」の .rb
        expect(second.submit.worksheet).toBe(true);
        expect(second.submit.project.endsWith('.rb')).toBe(true);
    });

    // 生徒はワークシートを手もとで見ながら練習設定を操作するので、対戦相手の AI は画面の見出しと同じ言葉で書く
    test('the koshien worksheet calls the rival by the label of the practice settings', () => {
        const label = guiJa['gui.koshienSettingsModal.rival'];
        const names = readPage('src', 'hs-koshien-2h', 'worksheet.html').match(/相手\s*の?\s*AI/g);
        expect([...new Set(names)]).toEqual([label]);
    });

    // 座標の方眼（2 ページ）は、地形・経路・アイテムを鉛筆で書き込む。マスが 6mm より小さいと書き込めない
    test('the cells of the koshien grid to write in are 6mm or larger', () => {
        const html = readPage('src', 'hs-koshien-2h', 'worksheet.html');
        const [, width, height] = html.match(/\.grid\.big td\{ width:([\d.]+)mm; height:([\d.]+)mm;/);
        expect(Number(width)).toBeGreaterThanOrEqual(6);
        expect(Number(height)).toBe(Number(width));
        // そうげんと白紙の両方が、この大きさで描かれる
        expect(html).toContain("draw(document.getElementById('map-meadow'), find('meadow'), 'big', ROUTE);");
        expect(html).toContain("draw(document.getElementById('map-blank'), null, 'big');");
    });

    test('the koshien courses link to the worksheet of the special class', () => {
        ['koshien-ni-chousen', 'koshien-ni-chousen-ruby'].forEach((id) => {
            const course = COURSES.find((c) => c.id === id);
            expect(course.materials.map((m) => m.url)).toContain(`${ASSIGNMENTS_URL}koshien/`);
        });
    });

    test('files stay small enough to ship with the editor', () => {
        const LIMIT = 3 * 1024 * 1024;
        units.forEach((u) => {
            listFiles(path.join(ROOT, u.name)).forEach((f) => {
                expect(fs.statSync(path.join(ROOT, u.name, f)).size).toBeLessThan(LIMIT);
            });
        });
    });
});
