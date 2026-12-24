// メッシュの変更のお知らせのページ（/mesh-self-sensor.html）から、スモウルビー・レッスン・学校の案内へ進めることを確かめる。
// 検索から来た人が、読んだあとにスモウルビーを試せるようにする（docs/seo/README.md）。
import fs from 'fs';
import path from 'path';
import { PUBLISHED_LESSON_IDS } from '../../src/lib/lessons/lesson-ids.js';

const REPO = path.resolve(__dirname, '../../../..');
const html = fs.readFileSync(path.join(REPO, 'packages/scratch-gui/pages/mesh-self-sensor.html'), 'utf8');

// <a ... href="..."> の href を並べる
const hrefs = [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]);

describe('the page of the mesh change (pages/mesh-self-sensor.html)', () => {
    test('links to the editor', () => {
        expect(hrefs).toContain('./');
    });

    test('links to the mesh lesson by its fixed URL', () => {
        expect(hrefs).toContain('./?lesson=chat-wo-tsukurou');
        expect(PUBLISHED_LESSON_IDS.courses).toContain('chat-wo-tsukurou');
    });

    test('links to the guide for using the mesh at school, which exists', () => {
        expect(hrefs).toContain('school/mesh/');
        expect(fs.existsSync(path.join(REPO, 'school/mesh/index.html'))).toBe(true);
    });

    test('tells that the lesson starts on a PC or a tablet', () => {
        expect(html).toContain('パソコンかタブレットで開くと、レッスンが始まります');
    });
});

// お知らせ（バナー）はいまは出さない（docs/extension-mesh-v2/README.md）。ページもそれに合わせる。
describe('the notice section of the mesh change page', () => {
    const section4 = html.match(/<h2><span class="num">4<\/span>([\s\S]*?)<\/section>/);

    test('has a section 4 about the notice', () => {
        expect(section4).not.toBeNull();
        expect(section4[1]).toContain('「お知らせ」について');
    });

    test('says that the banner is no longer shown', () => {
        expect(section4[1]).toContain('いまは出していません');
    });

    test('does not describe the banner as still shown', () => {
        expect(html).not.toContain('最初の一回だけ');
        expect(html).not.toContain('「お知らせ」が出たときは');
        expect(html).not.toContain('次からは表示されません');
        // 冒頭・説明文は「以前のお知らせ」と書き、いまもあるお知らせとして紹介しない
        expect(html).not.toMatch(/(?<!以前の)お知らせについて/);
    });
});
