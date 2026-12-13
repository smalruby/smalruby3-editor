// 学校の導入のページ（リポジトリの school/。smalruby.app/school/ に公開する）の決まりごとを確かめる。
// ページは school/src/build.mjs が作る。決まりの正は docs/school-setup/README.md。
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import extensions from '../../src/lib/libraries/extensions/index.jsx';

const ROOT = path.resolve(__dirname, '../../../../school');
const readPage = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const srcs = (html) => [...html.matchAll(/src="([^"]*)"/g)].map((m) => m[1]);

describe('school pages (school/src/build.mjs)', () => {
    test('the pages on disk are built from the sources', () => {
        // 原本を直したら node school/src/build.mjs で作り直す
        expect(() =>
            execFileSync('node', [path.join(ROOT, 'src/build.mjs'), '--check'], { stdio: 'pipe' }),
        ).not.toThrow();
    });

    describe('the mesh page (/school/mesh/)', () => {
        const html = readPage('mesh', 'index.html');

        test('uses the same look as the teachers pages of the standard assignments', () => {
            expect(html).toContain('<header class="head">');
            expect(html).toContain('background:#855CD6');
            // パンくずは「学校で導入する › メッシュ」
            expect(html).toMatch(/<a href="\.\.\/">学校で導入する<\/a> › <b>メッシュ<\/b>/);
            expect(html).toContain('<link rel="canonical" href="https://smalruby.app/school/mesh/">');
            expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
        });

        test('has the sections of the old wiki page', () => {
            [
                'センサーの値',
                'メッセージを送る',
                '1 秒ごとの更新',
                'ドメインの設定',
                '授業で使う',
                '通信の要件',
                '技術',
            ].forEach((h) => expect(html).toContain(`>${h}</h2>`));
        });

        test('leads to the setup page at the top and in the network section', () => {
            const toSetup = hrefs(html).filter((h) => h === '../');
            // パンくず・上の帯・通信の要件の一文
            expect(toSetup.length).toBeGreaterThanOrEqual(3);
            expect(html).toContain('学校で使うときの設定');
            expect(html).toContain('詳しくはこちら');
        });

        test('lists the hosts the mesh talks to', () => {
            expect(html).toContain('<code>graphql.api.smalruby.app</code>');
            expect(html).toContain('<code>api.smalruby.app</code>');
            expect(html).toContain('WebSocket');
        });

        test('points the lesson to the chat unit of the standard assignments', () => {
            expect(hrefs(html)).toContain('../../assignments/chat/teacher/');
            expect(fs.existsSync(path.resolve(ROOT, '../assignments/chat/teacher/index.html'))).toBe(true);
        });

        test('every image exists and has a text alternative', () => {
            const images = srcs(html);
            expect(images.length).toBeGreaterThan(0);
            images.forEach((src) => expect(fs.existsSync(path.join(ROOT, 'mesh', src))).toBe(true));
            [...html.matchAll(/<img [^>]*>/g)].forEach((m) => expect(m[0]).toMatch(/ alt="[^"]+"/));
        });

        test('does not link to the old wiki', () => {
            expect(html).not.toContain('github.com/smalruby/smalruby.app/wiki');
        });
    });

    test('the help link of the mesh extension opens the mesh page', () => {
        const mesh = extensions.find((e) => e.extensionId === 'meshV2');
        expect(mesh.helpLink).toBe('https://smalruby.app/school/mesh/');
    });
});
