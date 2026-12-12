// 標準課題（リポジトリの assignments/）の決まりごとを確かめる。
// assignments/ は smalruby.app/assignments/ に公開され、クラス管理が目録（index.json）を読むので、
// 形が崩れたり、最新（<単元>/）と固定の版（<単元>/v<版>/）の中身がずれたり、URL の決まりが破れたりしないようにする。
// 決まりの正は docs/standard-assignments/README.md。
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { renderUnitPage } from '../../../../assignments/src/unit-page.mjs';
import { ASSIGNMENTS_URL, COURSES, courseLessons, MATERIAL_KINDS } from '../../src/lib/lessons/courses.js';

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
// 先生向けのページ（assignments/src/pages/build.mjs が目録から作る）。版のフォルダには入れない
const TEACHER_PAGE = 'teacher/index.html';
const readPage = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

const index = readJson('index.json');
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
        const top = fs
            .readdirSync(ROOT)
            .filter((e) => !['index.html', 'index.json', 'LICENSE', 'README.md', 'src', ...SCHOOL_TYPES].includes(e));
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
            ['sensor-control', ['intro', 'sensor-led', 'auto-light', 'motor', 'iot', 'problem-solving']],
        ]);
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

        test('the high school page shows the two upcoming units of 情報I', () => {
            const hs = index.upcoming.filter((u) => u.schoolType === 'hs');
            expect(hs.map((u) => u.curriculum.map((c) => c.item))).toEqual([['情報I (3)'], ['情報I (4)']]);
            expect(index.units.filter((u) => u.schoolType === 'hs')).toEqual([]);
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
                        }),
                    );
                // 生徒の入口（/assignments/<単元>/）と、その URL の QR コード
                expect(html).toMatch(/<a href="\.\.\/" data-student-entrance>/);
                expect(html).toContain(`https://smalruby.app/assignments/${u.name}/`);
                expect(html).toContain(`aria-label="https://smalruby.app/assignments/${u.name}/ のQRコード"`);
                // 版を固定した URL と、先生用の資料が公開の資料であること
                expect(html).toContain(`/assignments/${u.name}/v${u.version}/`);
                expect(html).toContain('先生用の資料も公開の資料です。生徒の入口には出しません。');
                ['時間ごとの資料', '評価規準', '生徒に配る'].forEach((tab) => expect(html).toContain(`>${tab}</a>`));
                // 主ボタンは 1 画面に 1 つ
                expect(html.match(/class="btn primary"/g)).toHaveLength(1);
            });
        });
    });

    test('the worksheets of the lesson courses link to the unit URL', () => {
        const worksheets = COURSES.flatMap((c) => c.materials).filter((m) => m.kind === MATERIAL_KINDS.WORKSHEET);
        expect(worksheets.length).toBeGreaterThan(0);
        worksheets.forEach((m) => {
            expect(m.url).toMatch(new RegExp(`^${ASSIGNMENTS_URL}[a-z0-9-]+/$`));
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
                expect({ unit: u.name, same: page(u.name) === renderUnitPage(u) }).toEqual({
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
                links
                    .filter((href) => href !== '../../')
                    .forEach((href) => {
                        // 生徒用の資料だけ（先生用・ほかの単元・先生向けの入口へは行かない）
                        expect({ unit: u.name, href, ok: studentFiles.includes(href) }).toEqual({
                            unit: u.name,
                            href,
                            ok: true,
                        });
                    });
                expect(page(u.name)).not.toContain('teacher/');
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
            const button = today.querySelector('a.primary');
            expect(button.getAttribute('href')).toBe('message/student/worksheet.pdf');
            expect(button.textContent).toBe('ワークシートを開く');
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
            expect(w.document.querySelector('#today a.primary').textContent).toBe('スモウルビーの地図を開く');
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
