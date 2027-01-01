/**
 * @jest-environment node
 */
// 独自の画面の文字リンクの色と形（#3121）。決まりは docs/design-system/components/links.md。
// webpack と同じ postcss のプラグインで変数を解決してから、色・下線・ホバー・フォーカスを読む。
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssSimpleVars from 'postcss-simple-vars';

const COMPONENTS = path.resolve(__dirname, '../../../src/components');

const compile = async (css, from) => (await postcss([postcssImport, postcssSimpleVars]).process(css, { from })).root;

/** セレクターが一致する規則（カンマで並べたものを含む）の宣言を、書いた順に重ねる。 */
const declsOf = (root, selector) => {
    const decls = {};
    root.walkRules((rule) => {
        if (!rule.selectors.includes(selector)) return;
        rule.walkDecls((decl) => {
            decls[decl.prop] = decl.value;
        });
    });
    return decls;
};

const roots = {};
const load = async (file) => {
    if (!roots[file]) {
        const from = path.join(COMPONENTS, file);
        roots[file] = await compile(fs.readFileSync(from, 'utf8'), from);
    }
    return roots[file];
};

let action;
let actionDark;
beforeAll(async () => {
    const root = await compile(
        "@import '../css/smalruby-tokens.css'; .t { color: $color-action; background: $color-action-dark; }",
        path.join(COMPONENTS, 'probe.css'),
    );
    const decls = declsOf(root, '.t');
    action = decls.color;
    actionDark = decls.background;
});

// 白い地の上のリンク
const LINKS = [
    ['bug-report-consent/bug-report-consent.css', '.guardian-note a'],
    ['classroom-modal/classroom-modal.css', '.assignment-text-link'],
    ['classroom-modal/classroom-modal.css', '.error-action-link'],
    ['classroom-modal/classroom-modal.css', '.eval-hint-toggle'],
    ['classroom-modal/classroom-modal.css', '.lesson-progress-seat-button'],
    ['classroom-modal/classroom-modal.css', '.link-button'],
    ['classroom-modal/classroom-modal.css', '.standard-detail a'],
    ['classroom-modal/classroom-modal.css', '.standard-materials a'],
    ['classroom-modal/student-screen-parts.css', '.text-link'],
    ['classroom-modal/teacher-overall-grade.css', '.text-button'],
    ['classroom-teacher-kick-toast/classroom-teacher-kick-toast.css', '.link'],
    ['classroom-teacher-panel/classroom-teacher-panel.css', '.reauth-link'],
    ['connection-modal/smalrubot-s1-initial-step.css', '.teacherLink'],
    ['dncl-paste-report/dncl-paste-report.css', '.link'],
    ['genai-concierge/genai-concierge.css', '.link'],
    ['high-school-joho-notice/high-school-joho-notice.css', '.link'],
    ['japanese-right-column/japanese-right-column.css', '.link'],
    ['problem-settings-modal/problem-settings-modal.css', '.request-link'],
    ['smalrubot-firmware-modal/smalrubot-firmware-modal.css', '.app-store-link'],
    ['studuino-write-modal/studuino-write-modal.css', '.link'],
    ['welcome-modal/welcome-modal.css', '.link-button'],
];

// 淡い色の地の上のリンク（$color-action では 4.5:1 に足りないので、はじめから濃いほう）
const LINKS_ON_TINT = [
    ['classroom-modal/class-ai-settings.css', '.link-button'],
    ['classroom-modal/class-ai-settings.css', '.links a'],
    ['classroom-modal/class-ai-settings.css', '.try-link'],
    ['classroom-modal/classroom-modal.css', '.gradebook-col-name'],
    ['classroom-modal/student-screen-parts.css', '.join-teacher-link'],
];

describe('text links of the Smalruby screens (#3121)', () => {
    test.each([...LINKS, ...LINKS_ON_TINT])('%s %s is always underlined', async (file, selector) => {
        expect(declsOf(await load(file), selector)['text-decoration']).toBe('underline');
    });

    test.each(LINKS)('%s %s is $color-action, and darker on hover', async (file, selector) => {
        const root = await load(file);
        expect(declsOf(root, selector).color).toBe(action);
        expect(declsOf(root, `${selector}:hover`).color).toBe(actionDark);
    });

    test.each(LINKS_ON_TINT)('%s %s on a tint is $color-action-dark', async (file, selector) => {
        expect(declsOf(await load(file), selector).color).toBe(actionDark);
    });

    test.each([
        ['genai-concierge/genai-concierge.css', '.ok .link'],
        ['classroom-modal/classroom-modal.css', '.error-box .error-action-link'],
        ['classroom-modal/classroom-modal.css', '.lesson-progress-selected .lesson-progress-seat-button'],
        ['classroom-modal/student-screen-parts.css', '.text-link-on-tint'],
        ['high-school-joho-notice/high-school-joho-notice.css', '.link-on-tint'],
    ])('%s %s (the same link on a tint) is $color-action-dark', async (file, selector) => {
        expect(declsOf(await load(file), selector).color).toBe(actionDark);
    });

    test.each([...LINKS, ...LINKS_ON_TINT])('%s %s has the blue focus line', async (file, selector) => {
        const focus = declsOf(await load(file), `${selector}:focus-visible`);
        expect(focus.outline).toBe(`2px solid ${action}`);
        expect(focus['outline-offset']).toBe('2px');
    });
});

// クラスの無い <a> は、ブラウザの既定の青になる。
describe('every <a> has the link class', () => {
    test.each([
        'genai-concierge/genai-copy-step.jsx',
        'genai-concierge/genai-answer-steps.jsx',
        'studuino-write-modal/studuino-write-modal.jsx',
    ])('%s', (file) => {
        const source = fs.readFileSync(path.join(COMPONENTS, file), 'utf8');
        const tags = source.match(/<a\s[^>]*>/g);
        // 直した行のリンク（data-index）は、まわりの色を引き継ぐ決まり（.changes a）
        const links = tags.filter((tag) => !tag.includes('data-index'));
        expect(links.length).toBeGreaterThan(0);
        links.forEach((tag) => expect(tag).toContain('className={styles.link}'));
    });
});
