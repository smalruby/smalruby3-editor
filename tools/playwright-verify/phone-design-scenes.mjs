// iPhone の設計の相談（#6297）の場面。verify-phone-turns.mjs から呼ぶ。相談の受け口と記録は、本物の daemon。AI は動かさない（paused）。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const F = require('../autopilot/test/helpers/design-fixture');
const kinds = require('../autopilot/test/helpers/turn-kinds');
const {designStep} = require('../autopilot/src/design');
const {DOORS} = require('../autopilot/phone-gate/allow');

const EARLIER = '無かった（探した言葉: 直す所・印）';
const TITLE = 'スモウルビー甲子園のコースのヒントと練習ゲームの画面';
const STORY = {stage: 'story', summary: '先生と生徒が、ヒントを見て自分で直せるようにします。', items: [
    {id: 'T1', text: '生徒が、ヒントを押すと、直す所に印が付く', earlier: EARLIER}, {id: 'T2', text: '先生は、どのヒントを見たかを気にしなくてよい', earlier: EARLIER}
], questions: [{id: 'Q1', text: 'ヒントは、だれに見せますか', earlier: EARLIER, options: ['全部の生徒', '先生が選んだ生徒'], recommend: 0}]};
const SAMPLE = `<style>body{margin:0;font:16px sans-serif}header{background:#4c97ff;color:#fff;padding:12px;display:flex;gap:24px}main{display:grid;grid-template-columns:260px 1fr 320px;gap:12px;padding:12px}main>*{background:#eef1f6;padding:16px;min-height:300px}</style>
<header><b>ブロック</b><b>ルビー</b><b>日本語</b></header><main><div>命令の一覧</div><div><button onclick="this.textContent='印が付きました'">ヒントを見る</button></div><div>ステージ</div></main>`;
const CRITERIA = {stage: 'criteria', summary: '見本と、受け入れ基準の案です。', questions: [], items: [
    {id: 'A1', text: '押すと、直す所に印が付く', earlier: EARLIER, now: '印は無い', gone: '無し', check: 'ヒントを押して見る'},
    {id: 'A2', text: '幅 1024 の画面でも、字が読める', earlier: EARLIER, now: '字が小さい', gone: '無し', check: '幅 1024 で開いて見る'}
], decided: [{id: 'D1', text: '印の色は、いまの色を使う', earlier: EARLIER}], samples: [{id: 'S1', text: 'ヒントを押す前と後', html: SAMPLE}],
hosts: [{what: '本番の画面で、いまの字の大きさを測る', why: 'コンテナからは、本番を開けません', check: '数字が 1 つ戻る'}]};
const CHANGE = {id: 'C1', target: 'A1', text: '2 人のときの動きを決める', after: '題は 1 回だけ出る', gone: '2 回めの題', why: '2 人だと 2 回出てしまう', earlier: F.E};
const fix = (rec, o, i) => F.work(F.ran(rec, F.bad()), 'fix', o, {'proto.mjs': `p${i}`});
const named = rec => ({...rec, title: TITLE});

/**
 * @param {object} h verify-phone-turns.mjs の部品
 */
export async function designScenes(h) {
    const {mine, plain, ok, shot, fits, tall, row, look, startDaemon, gateUrl, monitorUrl, errors, seen} = h;
    const phone = () => h.phone();
    const view = () => phone().frameLocator('#relviewframe');
    const inner = async () => (await phone().locator('#relviewframe').elementHandle()).contentFrame();
    const bar = () => phone().locator('#relviewoff');
    const title = t => phone().locator('#title', {hasText: t}).waitFor();
    const send = () => view().getByTestId('design-send');
    let state;
    const rec = () => state.designs[5];
    const begin = async r => {
        state = kinds.daemonState({items: [{...kinds.designKinds().items[0], issue: 5, title: TITLE}], designs: [named(r)]}, Date.now());
        state.paused = true;
        await startDaemon(state);
        await look();
        await row(5).getByText('設計の番が来ています').waitFor();
    };
    const open = async () => {
        await row(5).getByRole('button', {name: '答える'}).tap();
        await view().getByTestId('design-send').waitFor();
        await phone().waitForTimeout(300); // 枠と窓の、はじめのやりとり
    };
    const mac = async (at, body) => (await fetch(`${monitorUrl()}${at}`, {method: 'POST', headers: {'content-type': 'application/json', 'x-autopilot-token': h.token}, body: JSON.stringify({issue: 5, run: rec().run, ...body})})).status;
    const answerOnMac = async free => {
        const patch = {rows: {}, choices: {Q1: {choice: 0, words: ''}}, free, next: 'again'};
        assert.equal(await mac('/design/draft', {patch}), 200);
        assert.equal(await mac('/design/answer', {seen: patch, hosts: [], key: `mac-${rec().run}`}), 200);
    };
    const nextPage = draft => {
        const s = designStep(rec(), {type: 'start', at: Date.now()}).rec;
        const r = designStep(s, {type: 'result', run: s.run, stage: s.stage, draft, at: Date.now()});
        assert.ok(r.ok, r.why);
        state.designs = {5: r.rec};
    };
    const received = () => phone().getByText('答えを受け取りました。AI が続きを始めます。').waitFor();

    // ---- 4 つの回を、読んで・選んで・送る ----
    const pages = {
        'ストーリー': F.page(F.asked(), STORY), '受け入れ基準': F.page(F.answer(F.page(F.asked(), STORY)), CRITERIA),
        '検証で変わる所': fix(F.toRun(), {changes: [CHANGE]}, 1), '検証に合格しなかった': F.ran(fix(fix(F.toRun(), {}, 1), {}, 2), F.bad())
    };
    for (const [name, r] of Object.entries(pages)) {
        await begin(r);
        const before = rec().answers.length;
        await title('人間の番 1 件');
        await open();
        await tall(view().locator('body'), `相談のページ（${name}）`);
        if (name === '受け入れ基準') await criteriaLook();
        if (name === 'ストーリー') await view().locator('label', {hasText: '全部の生徒'}).tap();
        else if (name !== '検証に合格しなかった') {
            const wrong = view().getByTestId('design-wrong').last();
            await wrong.tap();
            await view().locator('textarea[data-row]:visible').fill('ここが違う');
        }
        await view().getByTestId('design-free').fill(`${name}の言葉`);
        await view().getByText('保存しました').first().waitFor();
        await send().tap();
        await received();
        const last = rec().answers.at(-1);
        assert.deepEqual([rec().answers.length, rec().turn, last.form.free], [before + 1, 'ai', `${name}の言葉`]);
        await phone().getByRole('button', {name: /番の一覧へ/}).tap();
        await title('人間の番 0 件');
        const desk = await plain.newPage();
        await desk.goto(monitorUrl());
        await desk.waitForFunction(() => !/^\(\d/.test(document.title) && document.body.textContent.includes('設計'));
        await desk.close();
    }
    ok('設計の相談: ストーリー・受け入れ基準・変わる所・合格しなかった、の 4 つの回で、読んで・選んで・送れる。AI の番になり、Mac のタブの件数も 0 になる');

    /** 合意した絵と同じ並び・大きさ・［大きくする］・枠の守り */
    async function criteriaLook() {
        for (const t of ['見本と基準', 'ホストに頼むこと', 'ほかに伝えたいこと', 'ここまでの答え', 'Mac でします']) assert.ok(await view().getByText(t).count(), t);
        for (const [width, height] of [[390, 760], [320, 640], [844, 390]]) {
            await phone().setViewportSize({width, height});
            await tall(view().locator('body'), `相談のページ（幅 ${width}）`);
            await tall(phone().locator('body'), `相談の窓の上の帯（幅 ${width}）`);
            await shot(`design-${width}`, false);
            const big = view().getByTestId('design-big').first();
            await big.tap();
            const pan = view().locator('.pic.big .pan');
            const moved = await pan.evaluate(e => { e.scrollLeft = 9999; return [e.scrollLeft, e.querySelector('iframe').getBoundingClientRect().width]; });
            assert.ok(moved[0] > 0 && moved[1] >= 1024, `横に動かして読める: ${moved}`);
            await pan.evaluate(e => { e.scrollLeft = 0; });
            await shot(`design-big-${width}`, false);
            await fits(big);
            await big.tap();
        }
        await phone().setViewportSize({width: 390, height: 760});
        const sample = view().frameLocator('iframe.sample').first();
        await sample.getByText('ヒントを見る').tap();
        await view().getByTestId('design-big').first().tap();
        await sample.getByText('印が付きました').waitFor();
        await view().getByTestId('design-big').first().tap();
        // 長い全体の絵は、合意した絵と並べて比べるために撮る
        await phone().setViewportSize({width: 390, height: 2600});
        await shot('design-full', false);
        await phone().setViewportSize({width: 390, height: 760});
        for (const f of [await inner(), (await (await inner()).$('iframe.sample')) && await (await (await inner()).$('iframe.sample')).contentFrame()]) {
            const reach = await f.evaluate(async url => ({
                origin: self.origin,
                keys: await new Promise(done => { try { const r = indexedDB.open('autopilot-phone'); r.onsuccess = () => done('open'); r.onerror = () => done('no'); } catch { done('no'); } }),
                store: (() => { try { return String(localStorage.length); } catch { return 'no'; } })(),
                net: await fetch(`${url}api/nonce`).then(() => 'through', () => 'no'),
                top: (() => { try { return window.top.document.title; } catch { return 'no'; } })()
            }), gateUrl());
            assert.deepEqual(reach, {origin: 'null', keys: 'no', store: 'no', net: 'no', top: 'no'});
        }
        // 枠の中から、ほかの操作・ほかの EPIC を頼んでも、何も届かない
        const before = seen.length;
        await (await inner()).evaluate(() => {
            for (const m of [{type: 'design:quit'}, {type: 'design:back', n: 1}, {type: 'design:host', n: 1}, {type: 'phone:shot', src: '/release-check/shot?issue=6021'}, {type: 'autopilot:send', round: 1, seen: {}}]) window.parent.postMessage(m, '*');
        });
        await phone().waitForTimeout(800);
        assert.deepEqual(seen.slice(before), []);
        ok('相談のページ: 幅 390・320・844×390 で 44px 以上・はみ出し 0。見本は大きくして横に動かせ、中の動きも残る。枠と見本から、鍵・保存・通信・外側に届かない');
    }

    // ---- 切る → 送る → 閉じる → 開き直す → つなぐ ----
    await begin(pages['ストーリー']);
    await open();
    await mine.setOffline(true);
    await view().locator('label', {hasText: '全部の生徒'}).tap();
    await view().getByTestId('design-free').fill('切れているあいだの言葉');
    await send().tap();
    await bar().getByText('まだ送れていません').waitFor({timeout: 20000});
    await shot('design-off', false);
    await phone().close();
    await mine.setOffline(false);
    assert.equal(rec().answers.length, 0);
    await h.reopen();
    await title('人間の番 0 件');
    assert.deepEqual(rec().answers.map(a => a.form.free), ['切れているあいだの言葉']);
    ok('設計の答え: 切る → 送る → 閉じる → 開き直す → つなぐ、で 1 回だけ届く');

    // ---- 届いたのに返事だけ来ない・2 度押し ----
    await begin(pages['ストーリー']);
    await open();
    await view().locator('label', {hasText: '全部の生徒'}).tap();
    await view().getByTestId('design-free').fill('返事が来ない');
    h.loseReply('/design/answer');
    await send().evaluate(b => { b.click(); b.click(); });
    await bar().getByText('まだ送れていません').waitFor({timeout: 20000});
    assert.equal(rec().answers.length, 1);
    h.up();
    await look();
    await received();
    assert.equal(rec().answers.length, 1);
    await phone().getByRole('button', {name: /番の一覧へ/}).tap();
    ok('設計の答え: 2 度押し・返事だけが届かないときも 1 回。つながると「受け取りました」になる');

    // ---- Mac で先に答えた・回が替わった ----
    await begin(pages['ストーリー']);
    await open();
    await view().locator('label', {hasText: '全部の生徒'}).tap();
    await view().getByTestId('design-free').fill('iPhone の言葉');
    await view().getByText('保存しました').first().waitFor();
    await answerOnMac('Mac の言葉');
    await Promise.race([send().tap({timeout: 3000}).catch(() => {}), phone().waitForTimeout(3000)]);
    await phone().getByText('ほかで答えずみです。この答えは送っていません。').waitFor();
    await phone().getByText('iPhone の言葉').waitFor();
    assert.equal(await phone().getByRole('button', {name: 'ページを開く'}).count(), 0, '新しいページは、まだ無い');
    await tall(phone().locator('#desk'), 'ほかで答えずみの画面');
    nextPage(STORY);
    await look();
    await phone().getByText('ページが新しくなりました。この答えは送っていません。').waitFor();
    await phone().getByRole('button', {name: '新しいページを開く'}).waitFor();
    await tall(phone().locator('#desk'), '残った言葉の画面');
    await shot('design-moved');
    await phone().setViewportSize({width: 320, height: 640});
    await shot('design-moved-320');
    await phone().setViewportSize({width: 390, height: 760});
    await phone().getByRole('button', {name: '新しいページを開く'}).tap();
    await send().waitFor();
    assert.deepEqual(rec().answers.map(a => a.form.free), ['Mac の言葉']);
    // 開いたまま、切れて送った答え。つながる前に、回がもう 1 つ進む
    await mine.setOffline(true);
    await view().locator('label', {hasText: '全部の生徒'}).tap();
    await view().getByTestId('design-free').fill('前の回への言葉');
    await send().tap();
    await bar().getByText('まだ送れていません').waitFor({timeout: 20000});
    await answerOnMac('Mac の 2 つめ');
    nextPage(STORY);
    await mine.setOffline(false);
    await phone().getByText('ページが新しくなりました').waitFor({timeout: 20000});
    await phone().getByText('前の回への言葉').waitFor();
    assert.deepEqual(rec().answers.map(a => a.form.free), ['Mac の言葉', 'Mac の 2 つめ']);
    assert.ok(!JSON.stringify(rec().form || {}).includes('前の回への言葉'), '新しいページに、前の答えを入れない');
    await phone().getByRole('button', {name: '消す'}).tap();
    ok('設計の答え: Mac で先に答えた・回が替わったときは、そう出て言葉が残る。前の答えを新しいページに当てない');

    // ---- Mac で書いたものが、開いたままの iPhone に出る ----
    await open();
    assert.equal(await mac('/design/draft', {patch: {free: 'Mac で足した言葉'}}), 200);
    await look();
    await (async () => { for (let i = 0; i < 100 && await view().getByTestId('design-free').inputValue() !== 'Mac で足した言葉'; i++) await phone().waitForTimeout(100); })();
    assert.equal(await view().getByTestId('design-free').inputValue(), 'Mac で足した言葉');
    await phone().locator('#relviewback').tap();
    ok('設計の書きかけ: Mac で書いたものが、開いたままの iPhone にも出る');

    // ---- 開いているあいだに、Mac で設計をやめた ----
    await open();
    state.designs = {5: designStep(rec(), {type: 'quit', at: Date.now()}).rec};
    await look();
    await phone().getByText('もう答えを待っていません。この答えは送っていません。').waitFor();
    assert.equal(await phone().getByText('ページが新しくなりました').count(), 0);
    await shot('design-gone');
    await phone().getByRole('button', {name: '番の一覧へ'}).tap();
    ok('設計の相談: 開いているあいだに Mac でやめたら、「もう答えを待っていません」と出る');

    // ---- ほかの /design の口は、iPhone の鍵でじかに送っても断る ----
    const before = seen.length;
    const refused = await phone().evaluate(async list => {
        const r = [];
        for (const door of list) { const x = await askMonitor(door, {data: {issue: 5}}, 'act'); r.push(x.state); }
        return r;
    }, ['POST /design/ask', 'POST /design/back', 'POST /design/quit', 'POST /design/seen', 'POST /design/withdraw', 'POST /design/host', 'POST /design-order/sync']);
    assert.deepEqual([...new Set(refused)], ['not-allowed']);
    assert.deepEqual(seen.slice(before).filter(x => x.startsWith('/design')), []);
    assert.deepEqual(Object.keys(DOORS).filter(d => d.includes('/design')).sort(), ['GET /design/page', 'POST /design/answer', 'POST /design/draft']);
    ok('設計のほかの口（頼む・やめる・戻す・取り下げる・順番）は、じかに送っても断る');
    assert.deepEqual(errors, []);
}
