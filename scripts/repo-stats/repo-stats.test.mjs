import assert from 'node:assert/strict';
import {test} from 'node:test';

import {
    emptyStore,
    formatSummary,
    mergePopular,
    mergeRepo,
    mergeTraffic,
    normalizeStore,
    shouldSnapshot,
    summarizeMonth,
} from './repo-stats.mjs';

const day = d => `${d}T00:00:00Z`;

test('mergeRepo keeps only the counts of the repository', () => {
    const store = mergeRepo(emptyStore(), '2026-12-13', {
        stargazers_count: 53,
        forks_count: 2,
        subscribers_count: 4,
        owner: {login: 'someone'},
    });
    assert.deepEqual(store.stars, {'2026-12-13': {stars: 53, forks: 2, watchers: 4}});
});

test('mergeTraffic keeps days older than the 14-day window of the API', () => {
    let store = emptyStore();
    store = mergeTraffic(store, '2026-12-01', {
        views: {views: [{timestamp: day('2026-11-20'), count: 10, uniques: 3}]},
        clones: {clones: [{timestamp: day('2026-11-20'), count: 2, uniques: 1}]},
    });
    store = mergeTraffic(store, '2026-12-13', {
        views: {views: [{timestamp: day('2026-12-12'), count: 5, uniques: 2}]},
        clones: {clones: []},
    });
    assert.deepEqual(store.traffic['2026-11-20'], {views: 10, viewsUniques: 3, clones: 2, clonesUniques: 1});
    assert.deepEqual(store.traffic['2026-12-12'], {views: 5, viewsUniques: 2, clones: 0, clonesUniques: 0});
});

test('mergeTraffic overwrites a day with the newer (more complete) value', () => {
    let store = emptyStore();
    const partial = {views: {views: [{timestamp: day('2026-12-13'), count: 1, uniques: 1}]}, clones: {clones: []}};
    const full = {views: {views: [{timestamp: day('2026-12-13'), count: 9, uniques: 4}]}, clones: {clones: []}};
    store = mergeTraffic(store, '2026-12-13', partial);
    store = mergeTraffic(store, '2026-12-14', full);
    assert.equal(store.traffic['2026-12-13'].views, 9);
    assert.equal(store.traffic['2026-12-13'].viewsUniques, 4);
});

test('mergeTraffic records zero for days of the window that the API left out', () => {
    const store = mergeTraffic(emptyStore(), '2026-12-14', {
        views: {views: [{timestamp: day('2026-12-14'), count: 1, uniques: 1}]},
        clones: {clones: []},
    });
    // 14 days: 2026-12-01 .. 2026-12-14
    assert.equal(Object.keys(store.traffic).length, 14);
    assert.deepEqual(store.traffic['2026-12-01'], {views: 0, viewsUniques: 0, clones: 0, clonesUniques: 0});
});

test('mergeTraffic does not overwrite a recorded day with a filled-in zero', () => {
    let store = emptyStore();
    store = mergeTraffic(store, '2026-12-10', {
        views: {views: [{timestamp: day('2026-12-01'), count: 7, uniques: 2}]},
        clones: {clones: []},
    });
    store = mergeTraffic(store, '2026-12-14', {views: {views: []}, clones: {clones: []}});
    assert.equal(store.traffic['2026-12-01'].views, 7);
});

test('shouldSnapshot takes a snapshot once a week', () => {
    assert.equal(shouldSnapshot({}, '2026-12-13'), true);
    assert.equal(shouldSnapshot({'2026-12-10': []}, '2026-12-13'), false);
    assert.equal(shouldSnapshot({'2026-12-06': []}, '2026-12-13'), true);
    assert.equal(shouldSnapshot({'2026-12-13': []}, '2026-12-13'), false);
});

test('mergePopular keeps only the counts, the referrer domain and the page path', () => {
    const store = mergePopular(emptyStore(), '2026-12-13', {
        referrers: [{referrer: 'google.com', count: 4, uniques: 2, extra: 'x'}],
        paths: [{path: '/smalruby/smalruby3-editor', title: 'smalruby3-editor', count: 8, uniques: 3, extra: 'x'}],
    });
    assert.deepEqual(store.referrers, {'2026-12-13': [{referrer: 'google.com', count: 4, uniques: 2}]});
    assert.deepEqual(store.paths, {
        '2026-12-13': [{path: '/smalruby/smalruby3-editor', title: 'smalruby3-editor', count: 8, uniques: 3}],
    });
});

test('mergePopular skips the snapshot when the last one is newer than a week', () => {
    let store = mergePopular(emptyStore(), '2026-12-10', {referrers: [], paths: []});
    store = mergePopular(store, '2026-12-13', {referrers: [{referrer: 'a.example', count: 1, uniques: 1}], paths: []});
    assert.deepEqual(Object.keys(store.referrers), ['2026-12-10']);
});

test('normalizeStore fills the missing sections of an old or empty file', () => {
    assert.deepEqual(normalizeStore(null), emptyStore());
    assert.deepEqual(normalizeStore({stars: {'2026-12-01': {stars: 1, forks: 0, watchers: 0}}}).traffic, {});
});

const sample = () => {
    let store = emptyStore();
    store = mergeRepo(store, '2026-11-30', {stargazers_count: 50, forks_count: 2, subscribers_count: 1});
    store = mergeRepo(store, '2026-12-01', {stargazers_count: 51, forks_count: 2, subscribers_count: 1});
    store = mergeRepo(store, '2026-12-13', {stargazers_count: 53, forks_count: 3, subscribers_count: 1});
    store.traffic = {
        '2026-11-30': {views: 100, viewsUniques: 10, clones: 1, clonesUniques: 1},
        '2026-12-01': {views: 10, viewsUniques: 3, clones: 2, clonesUniques: 1},
        '2026-12-02': {views: 20, viewsUniques: 5, clones: 0, clonesUniques: 0},
    };
    store = mergePopular(store, '2026-12-06', {
        referrers: [{referrer: 'old.example', count: 1, uniques: 1}],
        paths: [],
    });
    store = mergePopular(store, '2026-12-13', {
        referrers: [{referrer: 'github.com', count: 6, uniques: 2}],
        paths: [{path: '/smalruby/smalruby3-editor', title: 'smalruby3-editor', count: 8, uniques: 3}],
    });
    return store;
};

test('summarizeMonth adds up the days of the month and compares stars with the last month', () => {
    const s = summarizeMonth(sample(), '2026-12');
    assert.equal(s.month, '2026-12');
    assert.equal(s.stars, 53);
    assert.equal(s.starsGained, 3);
    assert.equal(s.forks, 3);
    assert.equal(s.views, 30);
    assert.equal(s.viewsUniques, 8);
    assert.equal(s.clones, 2);
    assert.equal(s.clonesUniques, 1);
    assert.equal(s.trafficDays, 2);
    assert.equal(s.daysInMonth, 31);
    assert.equal(s.popularDate, '2026-12-13');
    assert.deepEqual(s.referrers, [{referrer: 'github.com', count: 6, uniques: 2}]);
});

test('summarizeMonth compares with the first record of the month when there is no last month', () => {
    const s = summarizeMonth(sample(), '2026-11');
    assert.equal(s.stars, 50);
    assert.equal(s.starsGained, null);
});

test('formatSummary writes the newest month first in markdown', () => {
    const md = formatSummary(sample());
    assert.match(md, /^# /);
    assert.ok(md.indexOf('## 2026-12') < md.indexOf('## 2026-11'));
    assert.match(md, /star \| 53（\+3）/);
    assert.match(md, /github\.com/);
    assert.match(md, /2026-12-13 までの 14 日/);
});

test('formatSummary limits the output to the months asked for', () => {
    const md = formatSummary(sample(), ['2026-11']);
    assert.ok(!md.includes('## 2026-12'));
    assert.ok(md.includes('## 2026-11'));
});

test('formatSummary escapes the backslash and the pipe in a table cell', () => {
    let store = emptyStore();
    store = mergePopular(store, '2026-12-13', {
        referrers: [{referrer: 'a|b', count: 1, uniques: 1}],
        paths: [{path: '/x\\|y', title: 't', count: 2, uniques: 1}],
    });
    const md = formatSummary(store, ['2026-12']);
    assert.ok(md.includes('| a\\|b | 1 | 1 |'));
    assert.ok(md.includes('| /x\\\\\\|y | 2 | 1 |'));
});
