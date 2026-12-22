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
