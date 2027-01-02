'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fixture = require('./fixtures/project-items-rest-vs-gh.json');
const {
    projectRestBasePath, projectItemFieldIds, projectItemsFirstPath, nextPagePath,
    readConditionalResponse, restItemToGhItem, restCacheTokenKey, PROJECT_ITEMS_TOKEN_CACHES,
} = require('../src/project-rest');
const { normalizeProjectItem, listItemsRest } = require('../src/project');

const FIELDS = [
    { id: 1, name: 'Title' }, { id: 16, name: 'Status' }, { id: 37, name: 'AI Status' },
    { id: 33, name: 'Kind' }, { id: 32, name: 'Size' }, { id: 64, name: 'Priority' }, { id: 31, name: 'HITL' },
];

const head = (status, extra = {}) => `HTTP/2.0 ${status} OK\n${Object.entries(extra).map(([k, v]) => `${k}: ${v}\n`).join('')}`
    + 'X-Ratelimit-Remaining: 4990\n\n';
const ok = (body, { etag, link } = {}) => head(200, { ...(etag ? { Etag: etag } : {}), ...(link ? { Link: link } : {}) }) + JSON.stringify(body);
const notModified = () => Object.assign(new Error('gh: HTTP 304'), { stdout: head(304) });

/** gh の偽物。path ごとに応答を決め、呼ばれた引数を残す */
function fakeGh(routes) {
    const calls = [];
    const gh = async (args, opts) => {
        calls.push({ args, opts });
        const path = args[args.length - 1];
        const etag = (args.find((a) => /^If-None-Match: /.test(a)) || '').replace('If-None-Match: ', '') || null;
        const r = routes[path];
        if (!r) throw Object.assign(new Error(`gh: Not Found (HTTP 404) ${path}`), { stdout: head(404) });
        return r(etag);
    };
    return { gh, calls };
}

test('project-rest: パスと Link の読み取り', () => {
    assert.strictEqual(projectRestBasePath('orgs', 'smalruby', 4), 'orgs/smalruby/projectsV2/4');
    assert.strictEqual(projectRestBasePath('users', 'me', 2), 'users/me/projectsV2/2');
    assert.deepStrictEqual(projectItemFieldIds(FIELDS), [16, 37, 33, 32, 64]);
    assert.strictEqual(projectItemsFirstPath('orgs/o/projectsV2/4', [16, 37]), 'orgs/o/projectsV2/4/items?per_page=100&fields=16,37');
    assert.strictEqual(nextPagePath('<https://api.github.com/organizations/5/projectsV2/4/items?per_page=100&after=X>; rel="next", <https://api.github.com/x>; rel="prev"'),
        'organizations/5/projectsV2/4/items?per_page=100&after=X');
    assert.strictEqual(nextPagePath('<https://api.github.com/x>; rel="prev"'), null);
    assert.strictEqual(nextPagePath(null), null);
    assert.strictEqual(nextPagePath('<https://api.github.com/o/items?fields=1,2&after=Z>; rel="next"'), 'o/items?fields=1,2&after=Z');
    const r = readConditionalResponse(`${head(200, { Etag: 'W/"a"', Link: '<https://api.github.com/n>; rel="next"' })}[1]`);
    assert.deepStrictEqual(r, { status: 200, etag: 'W/"a"', link: '<https://api.github.com/n>; rel="next"', body: '[1]' });
    assert.strictEqual(readConditionalResponse(head(304)).status, 304);
});

// gh の item-list は Issue の状態と閉じた時刻を返さない（REST だけが持つ・#2706）。置きかえの前後を比べるときは除く
const sansContent = (items) => items.map(({ contentState, closedAt, ...rest }) => rest);

test('restItemToGhItem: 置きかえの前後で正規化の結果が同じ（実際の Project から取った項目・#2698）', () => {
    const before = fixture.gh.filter((i) => i.content && typeof i.content.number === 'number').map(normalizeProjectItem);
    const after = fixture.rest.map(restItemToGhItem).filter(Boolean).map(normalizeProjectItem);
    assert.ok(before.length >= 5);
    assert.deepStrictEqual(sansContent(after), sansContent(before));
    assert.ok(after.some((i) => i.contentState === 'closed'), 'REST は Issue の状態を持つ');
    assert.ok(after.some((i) => i.hitlLabel), '🙋 のある項目を含む');
    assert.ok(after.some((i) => i.aiStatus && i.size), 'AI Status と Size のある項目を含む');
    assert.ok(after.some((i) => i.priority), 'Priority のある項目を含む');
});

test('restItemToGhItem: 番号の無いもの（下書き）は null', () => {
    assert.strictEqual(restItemToGhItem({ node_id: 'x', content: { title: 'd' } }), null);
    assert.strictEqual(restItemToGhItem({ node_id: 'x', content: null }), null);
});

function routes2Pages(state) {
    const base = 'orgs/smalruby/projectsV2/4';
    const p1 = `${base}/items?per_page=100&fields=16,37,33,32,64`;
    const p2 = 'organizations/5/projectsV2/4/items?per_page=100&fields=16,37,33,32,64&after=C1';
    return {
        p1, p2,
        routes: {
            [`${base}/fields`]: () => ok(FIELDS),
            [p1]: (etag) => {
                if (etag === state.e1) throw notModified();
                return ok(fixture.rest.slice(0, 3), { etag: state.e1, link: `<https://api.github.com/${p2}>; rel="next"` });
            },
            [p2]: (etag) => {
                if (etag === state.e2) throw notModified();
                return ok(fixture.rest.slice(3), { etag: state.e2 });
            },
        },
    };
}

test('listItemsRest: ページを送って全部読み、2 回目は If-None-Match で 304 なら前回の中身を使う（#2698）', async () => {
    const state = { e1: 'W/"p1"', e2: 'W/"p2"' };
    const { p1, p2, routes } = routes2Pages(state);
    const { gh, calls } = fakeGh(routes);
    const cache = new Map();
    const expected = fixture.gh.map(normalizeProjectItem);

    const first = await listItemsRest('smalruby', 4, 'TOKEN', { gh, cache });
    assert.deepStrictEqual(sansContent(first), sansContent(expected));
    assert.deepStrictEqual(calls.map((c) => c.args[c.args.length - 1]), ['orgs/smalruby/projectsV2/4/fields', p1, p2]);
    assert.ok(calls.every((c) => c.opts.token === 'TOKEN' && c.opts.caller));
    assert.ok(calls.every((c) => !c.args.some((a) => /^If-None-Match/.test(a))), '1 回目は ETag を送らない');

    calls.length = 0;
    const second = await listItemsRest('smalruby', 4, 'TOKEN', { gh, cache });
    assert.deepStrictEqual(sansContent(second), sansContent(expected));
    assert.deepStrictEqual(calls.map((c) => c.args[c.args.length - 1]), [p1, p2], 'フィールドは取り直さない');
    assert.ok(calls.every((c) => c.args.includes('--include')));
    assert.deepStrictEqual(calls.map((c) => c.args.find((a) => /^If-None-Match/.test(a))), ['If-None-Match: W/"p1"', 'If-None-Match: W/"p2"']);
});

test('listItemsRest: ETag はトークンごとに覚え、ほかのトークンの ETag を送らない（#2698 のレビュー）', async () => {
    const state = { e1: 'W/"p1"', e2: 'W/"p2"' };
    const { routes } = routes2Pages(state);
    const { gh, calls } = fakeGh(routes);
    const cache = new Map();
    await listItemsRest('smalruby', 4, 'READ', { gh, cache });
    calls.length = 0;
    await listItemsRest('smalruby', 4, 'BOT', { gh, cache });
    assert.ok(calls.every((c) => !c.args.some((a) => /^If-None-Match/.test(a))), 'はじめてのトークンは ETag を送らない');
    calls.length = 0;
    // BOT を流したあとでも READ の覚えは残り、READ の ETag で 304 になる
    const again = await listItemsRest('smalruby', 4, 'READ', { gh, cache });
    assert.deepStrictEqual(sansContent(again), sansContent(fixture.gh.map(normalizeProjectItem)));
    assert.deepStrictEqual(calls.map((c) => c.args.find((a) => /^If-None-Match/.test(a))), ['If-None-Match: W/"p1"', 'If-None-Match: W/"p2"']);
});

test('listItemsRest: 覚えるトークンは上限まで。古いものから捨てる', async () => {
    const { routes } = routes2Pages({ e1: 'W/"p1"', e2: 'W/"p2"' });
    const { gh } = fakeGh(routes);
    const cache = new Map();
    for (let i = 0; i <= PROJECT_ITEMS_TOKEN_CACHES; i++) await listItemsRest('smalruby', 4, `T${i}`, { gh, cache });
    const byToken = cache.get('smalruby/4').byToken;
    assert.strictEqual(byToken.size, PROJECT_ITEMS_TOKEN_CACHES);
    assert.ok(!byToken.has(restCacheTokenKey('T0')));
    assert.ok(byToken.has(restCacheTokenKey(`T${PROJECT_ITEMS_TOKEN_CACHES}`)));
    assert.ok(![...byToken.keys()].some((k) => k.includes('T')), 'トークンそのものを覚えに置かない');
});

test('listItemsRest: 変わったページだけ取り直す', async () => {
    const state = { e1: 'W/"p1"', e2: 'W/"p2"' };
    const { routes } = routes2Pages(state);
    const { gh } = fakeGh(routes);
    const cache = new Map();
    await listItemsRest('smalruby', 4, 'T', { gh, cache });
    // 1 ページ目の 1 件目の Status が変わった
    state.e1 = 'W/"p1b"';
    const changed = JSON.parse(JSON.stringify(fixture.rest.slice(0, 3)));
    changed[0].fields.find((f) => f.name === 'Status').value.name = { raw: 'Review', html: 'Review' };
    const orig = routes[Object.keys(routes)[1]];
    routes[Object.keys(routes)[1]] = (etag) => (etag === state.e1 ? orig(etag)
        : ok(changed, { etag: state.e1, link: '<https://api.github.com/organizations/5/projectsV2/4/items?per_page=100&fields=16,37,33,32,64&after=C1>; rel="next"' }));
    const items = await listItemsRest('smalruby', 4, 'T', { gh, cache });
    assert.strictEqual(items[0].status, 'Review');
    assert.deepStrictEqual(sansContent(items.slice(1)), sansContent(fixture.gh.map(normalizeProjectItem).slice(1)));
});

test('listItemsRest: orgs に無ければ users の Project を読む', async () => {
    const base = 'users/me/projectsV2/2';
    const { gh, calls } = fakeGh({
        [`${base}/fields`]: () => ok(FIELDS.slice(0, 2)),
        [`${base}/items?per_page=100&fields=16`]: () => ok(fixture.rest.slice(0, 1), { etag: 'W/"u"' }),
    });
    const items = await listItemsRest('me', 2, 'T', { gh, cache: new Map() });
    assert.strictEqual(items.length, 1);
    assert.strictEqual(calls[0].args[calls[0].args.length - 1], 'orgs/me/projectsV2/2/fields');
});

test('listItemsRest: 304 以外の失敗は投げる', async () => {
    const { gh } = fakeGh({
        'orgs/o/projectsV2/4/fields': () => ok(FIELDS),
        'orgs/o/projectsV2/4/items?per_page=100&fields=16,37,33,32,64': () => {
            throw Object.assign(new Error('gh: HTTP 502'), { stdout: head(502) });
        },
    });
    await assert.rejects(listItemsRest('o', 4, 'T', { gh, cache: new Map() }), /502/);
});

test('restItemToGhItem: 「次に見る日」を YYYY-MM-DD で読む。無ければ null（#6028）', () => {
    const raw = (value) => ({ node_id: 'x', content: { number: 1, title: 't' }, fields: [{ name: '次に見る日', data_type: 'date', value }] });
    assert.strictEqual(normalizeProjectItem(restItemToGhItem(raw('2027-01-08T00:00:00+00:00'))).lookDate, '2027-01-08');
    assert.strictEqual(normalizeProjectItem(restItemToGhItem(raw(null))).lookDate, null);
    assert.deepStrictEqual(projectItemFieldIds([{ id: 9, name: '次に見る日' }]), [9]);
});
