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
const BUILD = path.join(ROOT, 'src/build.mjs');
// build.mjs は ESM なので、node で呼んで結果を JSON で受け取る
const callBuild = (expr) =>
    JSON.parse(
        execFileSync(
            'node',
            [
                '--input-type=module',
                '-e',
                `import * as b from ${JSON.stringify(BUILD)}; console.log(JSON.stringify(${expr}));`,
            ],
            { encoding: 'utf8' },
        ),
    );

// HTML の文字だけを取り出す（タグを正規表現で消すと、CodeQL が不完全な取りのぞきと見るので DOM に読ませる）
const textOf = (html) => {
    const el = document.createElement('div');
    el.innerHTML = html;
    return el.textContent;
};

// 印刷の CSS（@media print{...} の中身）を取り出す
const printCss = (html) => {
    const start = html.indexOf('@media print{');
    if (start < 0) return '';
    let depth = 0;
    for (let i = start + '@media print'.length; i < html.length; i++) {
        if (html[i] === '{') depth++;
        if (html[i] === '}' && --depth === 0) return html.slice(start + '@media print{'.length, i);
    }
    return '';
};
// 印刷で隠すセレクター（display:none の規則に並ぶもの）
const hiddenInPrint = (html) =>
    [...printCss(html).matchAll(/([^{}]+)\{display:none\}/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
// 長いホスト名は、ドットの後ろで折り返せるように区切ってある（<code class="host wrap"><span>a.</span><wbr><span>b</span></code>）。
// 区切りを外して、コピーしたときの文字に戻す
const plainHosts = (html) =>
    html.replace(
        /<code class="host(?: wrap)?">(.*?)<\/code>/g,
        (_m, inner) => `<code>${inner.replace(/<\/?span>|<wbr>/g, '')}</code>`,
    );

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
            expect(html).toMatch(
                /<a data-ga="to_setup" data-ga-from="crumb" href="\.\.\/">学校で導入する<\/a> › <b>メッシュ<\/b>/,
            );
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
            expect(plainHosts(html)).toContain('<code>graphql.api.smalruby.app</code>');
            expect(plainHosts(html)).toContain('<code>api.smalruby.app</code>');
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

    describe('the setup page (/school/)', () => {
        const html = readPage('index.html');

        test('uses the same look as the other school pages', () => {
            expect(html).toContain('<header class="head">');
            expect(html).toContain('<nav class="crumb" aria-label="パンくずリスト"><b>学校で導入する</b></nav>');
            expect(html).toContain('<link rel="canonical" href="https://smalruby.app/school/">');
            expect(hrefs(html)).toContain('mesh/');
        });

        test('has the sections', () => {
            [
                '1. 使う機能を選ぶ',
                '2. ネットワーク（通信を許可する宛先）',
                '3. Google の管理コンソール（Google Workspace for Education）',
                '4. Chromebook・Chrome のポリシー',
                '5. Microsoft のアカウント',
                '6. 管理者へ伝える',
                '7. 導入について問い合わせる',
            ].forEach((h) => expect(html).toContain(`>${h}</h2>`));
        });

        test('lets the teacher pick the features, the editor cannot be unchecked', () => {
            expect(html).toMatch(/<input type="checkbox" name="feature" value="base" checked disabled>/);
            ['mesh', 'drive', 'classroom', 'rubytee', 'device', 'camera', 'other'].forEach((f) =>
                expect(html).toContain(`name="feature" value="${f}"`),
            );
        });

        test('lists every host of the setup table', () => {
            [
                'smalruby.app',
                'api.smalruby.app',
                'assets.scratch.mit.edu',
                'cdn.assets.scratch.mit.edu',
                'graphql.api.smalruby.app',
                'accounts.google.com',
                'apis.google.com',
                'www.googleapis.com',
                'classroom.api.smalruby.app',
                'smalruby-classroom-submissions.s3.ap-northeast-1.amazonaws.com',
                'smalruby-shared-assignments.s3.ap-northeast-1.amazonaws.com',
                'login.microsoftonline.com',
                'rubytee.api.smalruby.app',
                'bug-report.api.smalruby.app',
                'smalruby-bug-report.s3.ap-northeast-1.amazonaws.com',
                'cdn.jsdelivr.net',
                'device-manager.scratch.mit.edu',
            ].forEach((h) => expect(plainHosts(html)).toContain(`<code>${h}</code>`));
        });

        test('has the copy button, the mailto link and the hint when the mail app does not open', () => {
            expect(html).toContain('id="copy"');
            expect(html).toMatch(/id="mailto" href="mailto:\?subject=/);
            expect(html).toContain('「本文をコピー」を押して、メールに貼りつけてください');
        });

        test('the hint after opening the mail tells how to notice that the body was cut', () => {
            expect(html).toContain(
                'メールの本文が最後（「よろしくお願いいたします。」）まで入っているかを確かめてください。' +
                    '開かないとき・途中で切れているときは、「本文をコピー」を押して、メールに貼りつけてください。',
            );
            expect(html).not.toContain('メールのアプリが開かないときは、本文をコピーしてください。');
        });

        test('links to the same form as the feedback of the editor', () => {
            expect(hrefs(html)).toContain(
                'https://docs.google.com/forms/d/e/1FAIpQLSemSOgv8TlJXF6vmFzVm5yUdcNZVMEKBcBcsKHnbW0RFmU3sg/viewform',
            );
            expect(html).toContain('導入について問い合わせる');
        });

        test('does not hold the client ids, the build puts them in', () => {
            expect(html).toContain('__SMALRUBY_GOOGLE_CLIENT_ID__');
            expect(html).toContain('__SMALRUBY_MICROSOFT_CLIENT_ID__');
        });
    });

    describe('the mail to the administrator (mailBody)', () => {
        const ids = { google: 'g-id.apps.googleusercontent.com', microsoft: 'ms-id' };

        test('has only the editor when nothing else is picked', () => {
            const body = callBuild(`b.mailBody(['base'], ${JSON.stringify(ids)})`);
            expect(body).toContain('使う機能: エディター');
            expect(body).toContain('・smalruby.app');
            expect(body).not.toContain('graphql.api.smalruby.app');
            expect(body).not.toContain('Google の管理コンソール');
            expect(body).not.toContain('Microsoft');
            expect(body).toContain('https://smalruby.app/school/');
        });

        test('ends with the line that the hint after opening the mail names as the mark', () => {
            const body = callBuild(`b.mailBody(['base', 'mesh'], ${JSON.stringify(ids)})`);
            expect(body.split('\n').pop()).toBe('よろしくお願いいたします。');
        });

        test('adds the hosts and the settings of the picked features', () => {
            const body = callBuild(`b.mailBody(['base', 'mesh', 'classroom'], ${JSON.stringify(ids)})`);
            expect(body).toContain('・graphql.api.smalruby.app（HTTPS・WebSocket（wss）・443）');
            expect(body).toContain('・classroom.api.smalruby.app');
            expect(body).toContain('・login.microsoftonline.com');
            expect(body).toContain('■ Google の管理コンソール');
            expect(body).toContain('g-id.apps.googleusercontent.com');
            expect(body).toContain('■ Microsoft のアカウント');
            expect(body).toContain('ms-id');
            expect(body).not.toContain('rubytee.api.smalruby.app');
            expect(body).not.toContain('Drive SDK');
        });

        test('writes a host only once even when two features need it', () => {
            const body = callBuild(`b.mailBody(['base', 'drive', 'classroom'], ${JSON.stringify(ids)})`);
            expect(body.split('・accounts.google.com').length - 1).toBe(1);
        });

        test('does not write an empty client id', () => {
            const body = callBuild(`b.mailBody(['base', 'drive'], {google: '', microsoft: ''})`);
            expect(body).not.toMatch(/クライアント ID: *\n/);
            expect(body).toContain('問い合わせ');
        });

        test('the mailto URL holds the subject and the body', () => {
            const url = callBuild(`b.mailtoUrl('件名', 'a b\\nc')`);
            expect(url).toBe('mailto:?subject=%E4%BB%B6%E5%90%8D&body=a%20b%0Ac');
        });
    });

    describe('the notice under the mail head (#copied)', () => {
        const html = readPage('index.html');

        test('the class follows the kind of the notice: green only when it went well', () => {
            expect(callBuild(`b.noticeClass('ok')`)).toBe('copied');
            expect(callBuild(`b.noticeClass('warn')`)).toBe('copied warn');
        });

        test('a warning has the colors of the note of the standard assignments', () => {
            expect(html).toContain('.copied{font-size:12px;font-weight:700;color:#0A8562;');
            expect(html).toMatch(/\.copied\.warn\{[^}]*background:#FEF3E5;color:#7A4D1F;font-weight:400/);
        });

        test('the failure of the copy and the hint after opening the mail are warnings, the copy is ok', () => {
            expect(html).toContain("say('コピーしました', 'ok')");
            expect(html).toContain("say('コピーできませんでした。本文を選んでコピーしてください。', 'warn')");
            expect(html).toMatch(/say\('メールの本文が最後[^']*', 'warn'\)/);
        });

        test('there is still one live region', () => {
            expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
            expect(html).toContain('<p class="copied" id="copied" aria-live="polite"></p>');
        });
    });

    describe('the GA events (gaEvent, category school_setup)', () => {
        const KEYS = ['event', 'action', 'school_page', 'depth', 'feature', 'checked', 'features', 'from', 'result'];

        test('always has every item of the category, unused items are left out of the values', () => {
            const ev = callBuild(`b.gaEvent('open', {school_page: 'mesh'})`);
            // JSON に undefined は残らないので、値のある項目だけが返る
            expect(ev).toEqual({ event: 'school_setup', action: 'open', school_page: 'mesh' });
            const keys = callBuild(`Object.keys(b.gaEvent('open', {school_page: 'mesh'}))`);
            expect(keys).toEqual(KEYS);
        });

        test('sends the picked feature and whether it is checked', () => {
            expect(
                callBuild(`b.gaEvent('feature', {school_page: 'setup', feature: 'drive', checked: false})`),
            ).toEqual({
                event: 'school_setup',
                action: 'feature',
                school_page: 'setup',
                feature: 'drive',
                checked: false,
            });
        });

        test('sends the picked features of the mail in a fixed order, without the editor', () => {
            const ev = callBuild(
                `b.gaEvent('copy', {school_page: 'setup', features: ['classroom', 'base', 'mesh'], result: 'ok'})`,
            );
            expect(ev.features).toBe('mesh-classroom');
            expect(ev.result).toBe('ok');
            expect(callBuild(`b.gaEvent('mailto', {school_page: 'setup', features: ['base']})`).features).toBe(
                'base',
            );
        });

        test('sends the scroll depth and where the link to the setup page was', () => {
            expect(callBuild(`b.gaEvent('scroll', {school_page: 'setup', depth: 50})`).depth).toBe(50);
            expect(callBuild(`b.gaEvent('to_setup', {school_page: 'mesh', from: 'entry'})`).from).toBe('entry');
        });

        test('passes only the decided values (nothing that could tell the school)', () => {
            expect(callBuild(`b.gaEvent('copy', {features: ['mesh', 'my school']})`).features).toBe('mesh');
            const ev = callBuild(
                `b.gaEvent('scroll', {school_page: 'x', depth: 33, feature: 'x', checked: 'yes', from: 'x', result: 'x', mail: 'a'})`,
            );
            expect(ev).toEqual({ event: 'school_setup', action: 'scroll' });
            expect(callBuild(`b.gaEvent('unknown', {})`)).toBeNull();
        });

        test('the pages send the events', () => {
            const setup = readPage('index.html');
            const mesh = readPage('mesh', 'index.html');
            [setup, mesh].forEach((html) => {
                expect(html).toContain('window.dataLayer.push(');
                expect(html).toContain("track('open')");
            });
            expect(setup).toContain('"school_page":"setup"');
            expect(mesh).toContain('"school_page":"mesh"');
            // 問い合わせのリンク・メッシュのページから導入のページへのリンク
            expect(setup).toMatch(/<a data-ga="ask" [^>]*href="https:\/\/docs\.google\.com\/forms\//);
            expect(mesh).toContain('<a class="btn primary" data-ga="to_setup" data-ga-from="entry" href="../">');
            expect(mesh).toContain('<a data-ga="to_setup" data-ga-from="network" href="../">');
            expect(mesh).toContain('<a data-ga="to_setup" data-ga-from="crumb" href="../">');
        });
    });

    describe('putting GTM in at the build (school/src/gtm.cjs)', () => {
        // eslint-disable-next-line global-require
        const { injectGtm, PLACEHOLDER } = require('../../../../school/src/gtm.cjs');

        test('the pages hold the place of GTM at the top of the head', () => {
            [readPage('index.html'), readPage('mesh', 'index.html')].forEach((html) =>
                expect(html).toContain(`<head>\n${PLACEHOLDER}\n`),
            );
        });

        test('puts the GTM snippet of the build in', () => {
            const out = injectGtm(`<head>${PLACEHOLDER}</head>`, { GTM_ID: 'GTM-ABC123' });
            expect(out).toContain("'dataLayer','GTM-ABC123'");
            expect(out).toContain('https://www.googletagmanager.com/gtm.js?id=');
            expect(out).not.toContain(PLACEHOLDER);
        });

        test('adds the env and auth of the build', () => {
            const out = injectGtm(PLACEHOLDER, {
                GTM_ID: 'GTM-ABC123',
                GTM_ENV_AUTH: '&gtm_auth=x1&gtm_preview=env-2',
            });
            expect(out).toContain("+'&gtm_auth=x1&gtm_preview=env-2'");
        });

        test('leaves nothing when the build has no GTM or a strange value', () => {
            expect(injectGtm(`[${PLACEHOLDER}]`, {})).toBe('[]');
            expect(injectGtm(`[${PLACEHOLDER}]`, { GTM_ID: "GTM-1');alert(1)//" })).toBe('[]');
            expect(injectGtm(`[${PLACEHOLDER}]`, { GTM_ID: 'GTM-1', GTM_ENV_AUTH: "'</script>" })).toBe('[]');
        });
    });

    describe('putting the client ids in at the build (school/src/client-ids.cjs)', () => {
        // eslint-disable-next-line global-require
        const { injectClientIds } = require('../../../../school/src/client-ids.cjs');

        test('puts the ids in the setup page', () => {
            const out = injectClientIds('a __SMALRUBY_GOOGLE_CLIENT_ID__ b __SMALRUBY_MICROSOFT_CLIENT_ID__', {
                GOOGLE_CLIENT_ID: '123-abc.apps.googleusercontent.com',
                MICROSOFT_CLIENT_ID: '0000-1111',
            });
            expect(out).toBe('a 123-abc.apps.googleusercontent.com b 0000-1111');
        });

        test('leaves them empty when the build has no value or a strange value', () => {
            const out = injectClientIds('[__SMALRUBY_GOOGLE_CLIENT_ID__][__SMALRUBY_MICROSOFT_CLIENT_ID__]', {
                MICROSOFT_CLIENT_ID: '<script>',
            });
            expect(out).toBe('[][]');
        });
    });

    describe('printing (@media print)', () => {
        const pages = [
            ['the setup page', readPage('index.html')],
            ['the mesh page', readPage('mesh', 'index.html')],
        ];

        test.each(pages)('%s hides the buttons and the button-like links', (_name, html) => {
            const hidden = hiddenInPrint(html);
            expect(hidden).toEqual(expect.arrayContaining(['button', 'a.btn', '.mail-btns', '.copied']));
        });

        test.each(pages)('%s hides the bands that hold only a link to another page', (_name, html) => {
            expect(hiddenInPrint(html)).toEqual(expect.arrayContaining(['.entry', '.card-foot']));
        });

        test.each(pages)('%s still prints the picked features, the table and the mail', (_name, html) => {
            const hidden = hiddenInPrint(html);
            ['.mail', '.mail pre', '.chips', '.hosts', 'table', '.cards', '.card'].forEach((sel) =>
                expect(hidden).not.toContain(sel),
            );
            expect(printCss(html)).toContain('.mail pre{max-height:none}');
        });

        // 印刷では表を横に動かせないので、紙の幅（A4 縦で約 620px）に収める。宛先の表は min-width:780px で、
        // 全部の機能を選ぶと約 973px あり、右の列（「何に使うか」「要るとき」）が切れていた
        test.each(pages)('%s fits the wide tables in the width of the paper', (_name, html) => {
            const css = printCss(html);
            expect(css).toContain('.scroll{overflow:visible}');
            expect(css).toContain('table.net,.hosts{min-width:0}');
            expect(css).not.toContain('@page');
        });

        test.each(pages)('%s lets the method and the port wrap only between words in print', (_name, html) => {
            const css = printCss(html);
            // 折り返してよいのは wordsHtml で語を包んだセルだけ。Google の権限の表の 1 列目（td.nowrap）は印刷でも
            // 折り返さない（「（先生だ／け）」と割れないように）
            expect(css).toContain('.hosts td.nowrap:has(.word){white-space:normal}');
            expect(css).not.toContain('.hosts td.nowrap{white-space:normal}');
            expect(css).toContain('.hosts .word{white-space:nowrap}');
            // 画面では 1 行のまま（印刷の CSS の外で .nowrap を外さない）
            expect(html).toContain('.nowrap{white-space:nowrap}');
            const rows = [...html.matchAll(/<tr[^>]*><td><code class="host[^"]*">[\s\S]*?<\/tr>/g)].map((m) => m[0]);
            expect(rows.length).toBeGreaterThan(0);
            rows.forEach((row) => {
                const cells = [...row.matchAll(/<td class="nowrap">(.*?)<\/td>/g)].map((m) => m[1]);
                expect(cells).toHaveLength(2);
                cells.forEach((inner) =>
                    expect(inner).toMatch(
                        /^<span class="word">[^<]+<\/span>(<wbr><span class="word">[^<]+<\/span>)*$/,
                    ),
                );
            });
        });

        // Chromium は white-space:nowrap の中でも <wbr> で折り返すので、画面では「方式」「ポート」のセルの <wbr> を消す。
        // 長いホスト名（code.wrap）の <wbr> は画面でも効かせるので、td.nowrap の中だけにする
        test.each(pages)('%s does not let the <wbr> in the method and the port wrap on the screen', (_name, html) => {
            expect(html).toContain('@media screen{.hosts td.nowrap wbr{display:none}}');
            expect(html).not.toMatch(/\.hosts code[^{]*wbr\{display:none\}/);
            expect(printCss(html)).not.toContain('wbr{display:none}');
        });

        test('the method and the port are split after a 「・」 and before a 「（」, keeping the letters', () => {
            const out = callBuild(
                "['HTTPS', 'HTTPS・WebSocket（wss）', '20110・20111', 'WebSocket（パソコンの中だけ）'].map(b.wordsHtml)",
            );
            expect(out).toEqual([
                '<span class="word">HTTPS</span>',
                '<span class="word">HTTPS・</span><wbr><span class="word">WebSocket</span><wbr><span class="word">（wss）</span>',
                '<span class="word">20110・</span><wbr><span class="word">20111</span>',
                '<span class="word">WebSocket</span><wbr><span class="word">（パソコンの中だけ）</span>',
            ]);
            expect(out.map(textOf)).toEqual([
                'HTTPS',
                'HTTPS・WebSocket（wss）',
                '20110・20111',
                'WebSocket（パソコンの中だけ）',
            ]);
        });

        test('the setup page keeps the words of the inquiry when the button is not printed', () => {
            const html = readPage('index.html');
            expect(html).toContain(
                '<div class="info"><span>分からないこと・うまくつながらないときは、フォームから問い合わせてください。</span>',
            );
            ['.info', '.info span', 'span'].forEach((sel) => expect(hiddenInPrint(html)).not.toContain(sel));
        });
    });

    describe('the tables that scroll sideways on a phone', () => {
        const pages = [
            ['the setup page', readPage('index.html'), 2],
            ['the mesh page', readPage('mesh', 'index.html'), 1],
        ];
        const HINT = '<p class="lbl swipe" hidden>表は横に動かせます →</p>';

        test.each(pages)('%s puts the hint just above each wide table', (_name, html, count) => {
            const wide = [...html.matchAll(/<div class="scroll"><table class="hosts/g)];
            expect(wide).toHaveLength(count);
            wide.forEach((m) => expect(html.slice(m.index - HINT.length - 1, m.index)).toBe(`${HINT}\n`));
        });

        test.each(pages)('%s shows the hint only while the table moves sideways, and not in print', (_name, html) => {
            // 幅を決め打ちにしない（iPad の縦向きでも、宛先の表 780px は横に動く）。表の幅を測って出す
            expect(html).toContain('var swipeHintHidden = ');
            expect(html).toContain("document.querySelectorAll('.swipe + .scroll')");
            expect(html).toContain('new ResizeObserver(');
            expect(html).toContain('.swipe{margin:8px 0 4px}');
            expect(html).not.toMatch(/@media \(max-width:\d+px\)\{\.swipe/);
            expect(hiddenInPrint(html)).toContain('.swipe');
        });

        test('the hint is hidden only when the table fits in its box', () => {
            expect(
                callBuild('[b.swipeHintHidden(780, 356), b.swipeHintHidden(780, 670), b.swipeHintHidden(802, 802)]'),
            ).toEqual([false, false, true]);
        });

        test.each(pages)('%s keeps the headings of the wide tables on one line', (_name, html) => {
            expect(html).toContain('.hosts th{white-space:nowrap}');
        });

        // 表が横に動く前提なので、短い語は 1 語の途中で割らない（「メッシ／ュ」「HT／TP／S」「WebSoc／ket」が出ていた）
        test.each(pages)(
            '%s does not break the method, the port and the labels in the middle of a word',
            (_name, html) => {
                expect(html).toContain('.nowrap{white-space:nowrap}');
                expect(html).toContain('.pill{white-space:nowrap}');
                const rows = [...html.matchAll(/<tr[^>]*><td><code class="host[^"]*">[\s\S]*?<\/tr>/g)].map(
                    (m) => m[0],
                );
                expect(rows.length).toBeGreaterThan(0);
                rows.forEach((row) => {
                    const cells = [...row.matchAll(/<td([^>]*)>/g)].map((m) => m[1]);
                    // 宛先・方式・ポート・何に使うか（・要るとき）
                    expect(cells[1]).toBe(' class="nowrap"');
                    expect(cells[2]).toBe(' class="nowrap"');
                    expect(cells[3]).toBe(' class="use"');
                });
            },
        );

        test.each(pages)('%s lets only a long host name wrap, and only after a dot', (_name, html) => {
            // 区切りの中（ハイフンの後ろなど）では折り返さない。区切りの間（<wbr>）でだけ折り返す
            expect(html).toContain(
                '.hosts code.wrap{display:inline-block;white-space:normal;padding:0 3px 0 calc(1.5em + 3px);text-indent:-1.5em}.host span{white-space:nowrap}',
            );
            // 行ごとに地を付けると、2 行目（「ap-northeast-1.amazonaws.com」）が別のホストの札に見えた。
            // 1 つの箱にして 2 行目から字下げし、1 つのセルに 2 つのホストを並べた行（左端がそろう）と見分ける
            expect(html).not.toContain('box-decoration-break');
            // 短いホスト名は折り返さない（区切ると宛先の列が細くなり、「assets.scratch.mit.」／「edu」と割れた）
            const short = [...html.matchAll(/<code class="host">(.*?)<\/code>/g)].map((m) => m[1]);
            expect(short.length).toBeGreaterThan(0);
            short.forEach((inner) => {
                expect(inner).toMatch(/^[^<]+$/);
                expect(inner.length).toBeLessThanOrEqual(40);
            });
            const long = [...html.matchAll(/<code class="host wrap">(.*?)<\/code>/g)].map((m) => m[1]);
            long.forEach((inner) => expect(inner).toMatch(/^<span>[^<.]+(\.<\/span><wbr><span>[^<.]+)*<\/span>$/));
        });

        test('the setup page splits the long host names of the S3 buckets', () => {
            expect(readPage('index.html')).toMatch(
                /<code class="host wrap"><span>smalruby-bug-report\.<\/span><wbr>/,
            );
        });

        test('the table of the permissions keeps its headings and its first column on one line', () => {
            // 390px で「スモウルビーが求め／る権限」「読み込／み」と割れた。横に動く表（.hosts）にする
            const html = readPage('index.html');
            const at = html.indexOf('<table class="hosts scopes">');
            expect(at).toBeGreaterThan(0);
            const before = html.slice(0, at);
            expect(before.slice(before.lastIndexOf('<p class="lbl swipe"'))).toMatch(
                /^<p class="lbl swipe" hidden>表は横に動かせます →<\/p>\n<div class="scroll" data-f="drive classroom"[^>]*>$/,
            );
            const table = html.slice(at, html.indexOf('</table>', at));
            const rows = [...table.matchAll(/<tr[^>]*><td([^>]*)>/g)];
            expect(rows.length).toBe(3);
            rows.forEach((m) => expect(m[1]).toBe(' class="nowrap"'));
        });

        test('the label of "the others" is short, so the table fits on a wide screen when every feature is picked', () => {
            const html = readPage('index.html');
            expect(html).toContain('<span class="pill opt">そのほか</span>');
            expect(html).not.toContain('<span class="pill opt">そのほか（');
            expect(html).toContain('<span>そのほか（チュートリアルの動画・不具合の報告など）</span>');
        });

        test('the column of what the host is for keeps a width to read in', () => {
            expect(readPage('index.html')).toContain('.hosts .use{min-width:12em}');
        });

        test('a short host name is not split', () => {
            expect(
                callBuild("[b.hostCode('assets.scratch.mit.edu'), b.hostCode('teachablemachine.withgoogle.com')]"),
            ).toEqual([
                '<code class="host">assets.scratch.mit.edu</code>',
                '<code class="host">teachablemachine.withgoogle.com</code>',
            ]);
        });

        test('a long host name is split only after its dots', () => {
            expect(callBuild("b.hostCode('smalruby-bug-report.s3.ap-northeast-1.amazonaws.com')")).toBe(
                '<code class="host wrap"><span>smalruby-bug-report.</span><wbr><span>s3.</span><wbr><span>ap-northeast-1.</span><wbr><span>amazonaws.</span><wbr><span>com</span></code>',
            );
        });
    });

    test('the help link of the mesh extension opens the mesh page', () => {
        const mesh = extensions.find((e) => e.extensionId === 'meshV2');
        expect(mesh.helpLink).toBe('https://smalruby.app/school/mesh/');
    });
});
