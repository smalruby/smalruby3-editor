// iPhone で新しいアイデアを話す（#6298）場面。verify-phone-turns.mjs から呼ぶ。話の置き場と受け口は本物の daemon。AI の返事と GitHub だけを差しかえる。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const kinds = require('../autopilot/test/helpers/turn-kinds');
const io = require('../autopilot/src/talk-io');
const T = require('../autopilot/src/talk');
const {makeTalk} = require('../autopilot/src/talk-make');

const WORDS = '授業の終わりに、だれがどこで止まったかを見たい';
const SCHOOL = '見本中学校';
const STORY = {who: '先生', when: '授業の終わりの 5 分', what: '一覧を開いて、止まった人を見る', joy: null};

/**
 * @param {object} h verify-phone-turns.mjs の部品
 */
export async function talkScenes(h) {
    const {ok, shot, look, startDaemon, monitorUrl, errors} = h;
    const phone = () => h.phone();
    const dir = path.join(h.home, 'talks');
    const state = kinds.daemonState({items: [{issue: 5822, title: 'epic(classroom): 授業の一覧を見やすくする', url: 'https://github.com/o/r/issues/5822', kind: 'EPIC', status: 'Icebox', hitl: false, agreed: false, designBlock: 5822, labels: [], prs: []}]}, Date.now());
    state.talkStore = io.createTalkStore({dir});
    state.paused = true;
    const store = state.talkStore;
    const made = [];
    const cfg = {repo: 'smalruby/smalruby3-editor', owner: 'o', project: 1, assignee: 'me', now: Date.now, settings: {}};
    const deps = {
        check: async (_c, text) => text.includes(SCHOOL) ? [{words: SCHOOL, why: '学校の名前です。', instead: 'ある中学校'}] : [],
        findSimilar: async () => ({similar: [], seen: []}), botToken: async () => 'dummy', createIssue: async (r, x) => { made.push(x); return 7000 + made.length; }, listOpenIssuesByLabel: async () => [],
        putImagesOnBranch: async () => {}, deleteBranch: async () => {}, updateIssueText: async () => {}, editLabels: async () => {}, addIssue: async () => 'item', applyIntents: async () => {}, addAssignees: async () => {}
    };
    h.onMake(body => makeTalk({cfg, state, log: () => {}}, body, deps));
    await startDaemon(state);
    await look();

    const button = name => phone().locator('#desk').getByRole('button', {name, exact: true});
    const box = () => phone().locator('[data-field="idea"]');
    const at = name => phone().locator(`[data-field="${name}"]`);
    const see = text => phone().locator('#desk').getByText(text).first().waitFor();
    const last = () => store.list().at(-1);
    const reply = (r, id = last().id) => {
        const c = T.checkReply(r);
        assert.deepEqual(c.errors, []);
        const t = store.get(id);
        store.put(T.takeReply(t, {no: t.try, reply: c.reply, now: Date.now(), searched: true}));
    };
    const tell = async words => { await box().fill(words); await button('AI に渡す').tap(); await see('ごろまでに読み終わります'); };
    const toList = async () => { await button('番の一覧へ').tap(); await box().waitFor(); };
    const mac = async (op, body) => { const r = await fetch(`${monitorUrl()}/talks/${op}`, {method: 'POST', headers: {'content-type': 'application/json', 'x-autopilot-token': h.token}, body: JSON.stringify(body)}); assert.equal(r.status, 200, op); };
    /** 3 つの大きさで、はみ出さず、押すものが 44px 以上 */
    const sizes = async name => {
        for (const [width, height] of [[390, 760], [320, 640], [844, 390]]) {
            await phone().setViewportSize({width, height});
            const wide = await phone().evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            assert.ok(wide <= 0, `${name} 幅 ${width}: 横にはみ出さない（${wide}）`);
            await h.tall(phone().locator('#desk'), `${name}（幅 ${width}）`);
            const small = await phone().locator('#desk').locator('textarea, input').evaluateAll(l => l.filter(e => e.getClientRects().length).map(e => [e.dataset.field, e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).fontSize)]).filter(x => x[1] < 44 || x[2] < 16));
            assert.deepEqual(small, [], `${name}（幅 ${width}）: 書く欄は 44px・16px 以上`);
            await shot(`${name}-${width}`);
        }
        await phone().setViewportSize({width: 390, height: 760});
    };

    // ---- 渡す → 聞き返し → 欄 → 公開される文 → 作る ----
    await box().waitFor();
    await sizes('talk-list');
    const order = await phone().locator('#desk h2').allTextContents();
    assert.ok(order.indexOf('いま動けるもの') < order.indexOf('新しいアイデアを話す') && order.indexOf('新しいアイデアを話す') < order.indexOf('スマホでは出さないもの'), order.join());
    await tell(WORDS);
    await sizes('talk-reading');
    reply({kind: 'which', ask: 'どの画面のことですか'});
    await toList();
    await look();
    await see('話したことについて、AI が聞いています');
    await shot('talk-row');
    await button('答える').tap();
    await at('answer').fill('クラス管理の、課題の詳細');
    await sizes('talk-ask');
    await button('答えを渡す').tap();
    await see('ごろまでに読み終わります');
    reply({kind: 'epic', title: '授業の終わりに、止まった人を見る', fields: STORY, similar: [{issue: 5822, why: '同じ一覧の話です'}]});
    await look();
    await see('GitHub に出る文（公開されます）');
    assert.equal(await button('EPIC にして、設計を待つ').isDisabled(), true, 'そろうまで押せない');
    await sizes('talk-idea');
    // 書いている途中で読み直しても、カーソルもフォーカスも消えない
    await at('joy').tap();
    await at('joy').pressSequentially('すぐ声を');
    await look();
    await phone().waitForTimeout(1500);
    assert.equal(await phone().evaluate(() => document.activeElement.dataset.field), 'joy', 'フォーカスが残る');
    await phone().keyboard.type('かけられる');
    assert.equal(await at('joy').inputValue(), 'すぐ声をかけられる');
    await see('すぐ声をかけられる');
    if (await button('#5822 に足す').count()) {
        await button('#5822 に足す').tap();
        await see('#5822 に足す文（公開されます）');
        await sizes('talk-add');
        await button('足さずに戻る').tap();
    } else assert.fail('足せる EPIC に［#5822 に足す］が出る');
    await button('EPIC にして、設計を待つ').tap();
    await see('#7001（EPIC）を作りました');
    await shot('talk-made');
    assert.equal(made.length, 1);
    assert.match(made[0].body, /すぐ声をかけられる/);
    ok('新しいアイデア: 欄に書いて渡す → 聞き返しに答える → 欄を書く → 公開される文を見る → 作る、が iPhone だけで通り、1 つだけできる');

    // ---- 公開しない言葉 ----
    await toList();
    await tell(`${SCHOOL}の授業で、音を小さくしたい`);
    reply({kind: 'small', title: '音を小さくする', fields: {...STORY, joy: '静かになる'}});
    await look();
    await button('小さなタスクにして、作ってもらう').tap();
    await see('公開しないほうがよい言葉があります');
    assert.equal(await button('小さなタスクにして、作ってもらう').isDisabled(), true);
    assert.equal(made.length, 1);
    await sizes('talk-marks');
    await button('言い換える').tap();
    await see('全部決めました');
    await button('小さなタスクにして、作ってもらう').tap();
    await see('#7002（小さなタスク）を作りました');
    assert.ok(!JSON.stringify(made).includes(SCHOOL));
    ok('公開しない言葉: 印が付いたら、言い換えるか選ぶまで作れない');

    // ---- 分ける・案・Mac でします ----
    await toList();
    await tell('色を変えたい。音も直したい');
    const part = (text, title) => ({text, title, kind: 'small', after: null, reply: {kind: 'small', title, fields: {...STORY, joy: '分かる'}}});
    reply({kind: 'split', title: '2 つの頼み', parts: [part('色を変えたい', '色を変える'), part('音も直したい', '音を直す')]});
    await look();
    await see('分けるとこうなります');
    await sizes('talk-split');
    await button('分けて、1 つずつ進める').tap();
    await see('feat: 色を変える');
    await button('やめる').tap();
    await see('やめました');
    await toList();
    await tell('もっと楽しくしたい');
    reply({kind: 'vague', title: '題', options: [{title: '色で見せる', what: '止まった人の色を変える', kind: 'small'}, {title: '音で知らせる', what: '音を鳴らす', kind: 'epic'}]});
    await look();
    await see('たとえば、どれが近いですか');
    await sizes('talk-vague');
    await phone().locator('#desk button.op', {hasText: '色で見せる'}).tap();
    await see('教えてください');
    await button('種類を替える').tap();
    await sizes('talk-choices');
    await phone().locator('#desk button.op', {hasText: 'ホストに相談'}).tap();
    await see('Mac でします');
    await sizes('talk-host');
    await button('やめる').tap();
    await see('やめました');
    ok('分ける・案から選ぶ・種類を替える。ホストに貼る文は「Mac でします」');

    // ---- Issue はできたが、並びに入れる所で止まった ----
    const stopHalf = async words => {
        await toList();
        await tell(words);
        reply({kind: 'small', title: words, fields: {...STORY, joy: '分かる'}});
        const t = store.list().find(x => x.text === words);
        store.put({...t, made: {issue: 7050, kind: 'small'}});
        await toList();
        await look();
        await see('#7050 はできましたが、途中で止まっています');
        await see('開いて［続きをする］を押すと、並びに入ります');
    };
    const already = made.length;
    await stopHalf('字を大きくしたい');
    await sizes('talk-half');
    await phone().getByTestId('phone-turn').filter({hasText: '#7050'}).getByRole('button', {name: '開く'}).tap();
    await button('続きをする').tap();
    await see('#7050（小さなタスク）を作りました');
    await stopHalf('行の間を広げたい');
    await phone().getByTestId('phone-turn').filter({hasText: '#7050'}).getByRole('button', {name: '開く'}).tap();
    await button('やめる').tap();
    await see('#7050 は GitHub に残っています。');
    await phone().getByRole('link', {name: '#7050 を GitHub で見る'}).waitFor();
    await sizes('talk-left');
    assert.equal(made.length, already, '続きをしても、Issue は増えない');
    ok('途中で止まった話: 行に「#N はできました」と出る。続きをすると並びに入り、やめると GitHub に残るものを伝える');

    // ---- 切れる・閉じる・返事だけが届かない・Mac と同時 ----
    await toList();
    for (const t of store.list()) if (!T.ENDS.includes(t.state)) store.put(T.endTalk(t, 'stopped', Date.now()));
    let count = store.list().length;
    h.setDown(true);
    await look();
    await see('Mac につながりません');
    await box().fill('切れて書いた言葉');
    await shot('talk-off');
    await button('AI に渡す').tap();
    await see('まだ渡せていません。言葉は、このスマホに残っています。');
    await sizes('talk-off-wait');
    await phone().close();
    h.setDown(false);
    await h.reopen();
    for (let i = 0; i < 100 && store.list().length === count; i++) await phone().waitForTimeout(100);
    await see('渡しました');
    assert.deepEqual([store.list().length, last().text], [count + 1, '切れて書いた言葉']);
    count = store.list().length;
    h.loseReply('/talks');
    await box().fill('返事が来ない言葉');
    await button('AI に渡す').tap();
    await see('まだ渡せていません');
    h.setDown(false);
    await look();
    await see('渡しました');
    assert.equal(store.list().length, count + 1, '返事だけが届かなくても、話は 1 つ');
    const {id} = last();
    reply({kind: 'small', title: '題', fields: {...STORY, joy: '分かる'}}, id);
    await look();
    await phone().locator('[data-testid="phone-turn"]', {hasText: '返事が来ない言葉'}).getByRole('button', {name: '開く'}).tap();
    await at('who').fill('iPhone で書いた先生');
    for (let i = 0; i < 50 && store.get(id).fields.who !== 'iPhone で書いた先生'; i++) await phone().waitForTimeout(100);
    assert.equal(store.get(id).fields.who, 'iPhone で書いた先生', 'Mac にも写る');
    await mac('draft', {id, fields: {who: 'Mac で書いた先生'}});
    await look();
    for (let i = 0; i < 50 && await at('who').inputValue() !== 'Mac で書いた先生'; i++) await phone().waitForTimeout(100);
    assert.equal(await at('who').inputValue(), 'Mac で書いた先生', 'iPhone にも出る');
    const before = made.length;
    h.loseReply('/talks/make');
    await button('小さなタスクにして、作ってもらう').tap();
    await see('返事がありません');
    await shot('talk-make-lost');
    h.setDown(false);
    await look();
    await see('を作りました');
    assert.equal(made.length, before + 1, '返事だけが届かなくても、Issue は 1 つ');
    await toList();
    const keys = await phone().evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('autopilot:talk')));
    assert.deepEqual(keys, [], '届いた言葉は、スマホに残らない');
    assert.deepEqual(errors, []);
    fs.rmSync(dir, {recursive: true, force: true});
    ok('切れる・閉じる・返事だけが届かない、のどれでも言葉が残り、1 回だけ届く。Mac で書いた新しい欄が、両方に出る');
}
