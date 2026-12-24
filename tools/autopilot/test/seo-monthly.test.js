'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/seo-monthly');
const P = require('../src/phases');

const bot = () => ({ login: P.getAutopilotBot().login, type: 'Bot' });

test('seoMonthKey: JST の月（UTC では前の月の 15:00 からが次の月）', () => {
    assert.equal(S.seoMonthKey(Date.parse('2026-12-31T14:59:00Z')), '2026-12');
    assert.equal(S.seoMonthKey(Date.parse('2026-12-31T15:00:00Z')), '2027-01');
    assert.equal(S.seoMonthKey(Date.parse('2027-01-01T00:00:00Z'), 0), '2027-01');
});

test('previousMonthKey: 年をまたぐ', () => {
    assert.equal(S.previousMonthKey('2027-01'), '2026-12');
    assert.equal(S.previousMonthKey('2026-12'), '2026-11');
    assert.equal(S.previousMonthKey('nope'), null);
});

test('seoMonthlyMarker / seoMonthlyTitle: 月を入れる', () => {
    assert.equal(S.seoMonthlyMarker('2026-12'), '<!-- autopilot-seo-monthly month=2026-12 -->');
    assert.equal(S.seoMonthlyTitle('2026-12'), 'chore(seo): SEO の月次（2026-12）');
});

test('renderSeoMonthlyIssue: 1 行目が目印で、測る・読む・決める・直すのチェックリストと公開の決まりを書く', () => {
    const { title, body } = S.renderSeoMonthlyIssue('2027-01', { prevIssue: 4300 });
    assert.equal(title, 'chore(seo): SEO の月次（2027-01）');
    const lines = body.split('\n');
    assert.equal(lines[0], '<!-- autopilot-seo-monthly month=2027-01 -->');
    for (const h of ['## 測る', '## 読む', '## 決める', '## 直す']) assert.ok(lines.includes(h), h);
    assert.match(body, /- \[ \] /);
    assert.match(body, /Search Console/);
    assert.match(body, /GA4/);
    assert.match(body, /smalruby\.jp/);
    assert.match(body, /smalruby\.app/);
    assert.match(body, /smalruby\.github\.com/);
    assert.match(body, /ホストの Claude/);
    assert.match(body, /先月（2026-12）の月次: #4300/);
    assert.match(body, /公開の Issue に書いてよい/);
    assert.match(body, /個人を特定する値は書かない/);
    // 行頭のディレクティブを書かない（daemon が誤って読む）
    assert.ok(!/^(?:<!--\s*)?autopilot-(?:base|after|assignee|weight):/im.test(body));
});

test('renderSeoMonthlyIssue: 先月の Issue が分からなければ、題で探すよう書く', () => {
    const { body } = S.renderSeoMonthlyIssue('2027-01', {});
    assert.match(body, /先月（2026-12）の月次の Issue は見つかりませんでした/);
    assert.match(body, /chore\(seo\): SEO の月次（2026-12）/);
});

test('findSeoMonthlyIssue: Bot が作った、その月の目印か題のものだけ', () => {
    const month = '2026-12';
    const issues = [
        { number: 10, firstLine: S.seoMonthlyMarker(month), title: 'x', user: bot() },
        { number: 11, firstLine: S.seoMonthlyMarker('2026-11'), title: S.seoMonthlyTitle('2026-11'), user: bot() },
        { number: 12, firstLine: S.seoMonthlyMarker(month), title: S.seoMonthlyTitle(month), user: { login: 'someone', type: 'User' } },
        { number: 13, firstLine: 'hello', title: S.seoMonthlyTitle(month), user: bot() },
    ];
    assert.equal(S.findSeoMonthlyIssue(issues, month), 13);
    assert.equal(S.findSeoMonthlyIssue(issues.slice(0, 1), month), 10);
    assert.equal(S.findSeoMonthlyIssue(issues.slice(1, 3), month), null);
    assert.equal(S.findSeoMonthlyIssue(null, month), null);
});

test('seoMonthlyPlan: 記録もその月の開いた Issue も無ければ作る。先月の Issue を本文に入れる', () => {
    const now = Date.parse('2026-12-31T15:00:00Z'); // 2027-01-01 0:00 JST
    const plan = S.seoMonthlyPlan(now, { issues: { '2026-12': 4300 } }, {});
    assert.equal(plan.action, 'create');
    assert.equal(plan.month, '2027-01');
    assert.equal(plan.prevIssue, 4300);
    assert.equal(plan.title, 'chore(seo): SEO の月次（2027-01）');
    assert.match(plan.body, /#4300/);
    assert.deepEqual(plan.record, { issues: { '2026-12': 4300 } });
});

test('seoMonthlyPlan: 先月の記録が無ければ、見つけた先月の Issue（閉じていても）を使う', () => {
    const now = Date.parse('2027-01-01T00:00:00Z');
    const plan = S.seoMonthlyPlan(now, null, { prevIssue: 4301 });
    assert.equal(plan.action, 'create');
    assert.equal(plan.prevIssue, 4301);
});

test('seoMonthlyPlan: その月にもう作っていれば（閉じていても）作らない', () => {
    const now = Date.parse('2027-01-10T00:00:00Z');
    const plan = S.seoMonthlyPlan(now, { issues: { '2027-01': 4400 } }, {});
    assert.equal(plan.action, 'none');
    assert.equal(plan.issue, 4400);
    assert.deepEqual(plan.record, { issues: { '2027-01': 4400 } });
});

test('seoMonthlyPlan: 記録が無くても、その月の Issue（閉じた・🙋 を外したものも）があれば作らず記録する', () => {
    const now = Date.parse('2027-01-10T00:00:00Z');
    const plan = S.seoMonthlyPlan(now, {}, { issue: 4401 });
    assert.equal(plan.action, 'none');
    assert.equal(plan.issue, 4401);
    assert.deepEqual(plan.record, { issues: { '2027-01': 4401 } });
});

test('recordSeoMonthlyIssue: 月ごとに足し、古いものは 13 か月で捨てる', () => {
    let rec = null;
    for (let m = 1; m <= 12; m++) rec = S.recordSeoMonthlyIssue(rec, `2026-${String(m).padStart(2, '0')}`, m);
    rec = S.recordSeoMonthlyIssue(rec, '2027-01', 13);
    rec = S.recordSeoMonthlyIssue(rec, '2027-02', 14);
    assert.equal(Object.keys(rec.issues).length, 13);
    assert.equal(rec.issues['2026-01'], undefined);
    assert.equal(rec.issues['2027-02'], 14);
});

test('seoMonthlyIntents: 人間がする作業の形（Backlog・Issue）', () => {
    assert.deepEqual(S.seoMonthlyIntents(), [{ field: 'Status', value: 'Backlog' }, { field: 'Kind', value: 'Issue' }]);
});

test('SEO_MONTHLY_SEARCH_PHRASE: どの月の題にも入る句（search API で閉じた Issue も探す）', () => {
    assert.ok(S.seoMonthlyTitle('2027-01').includes(S.SEO_MONTHLY_SEARCH_PHRASE));
    assert.ok(S.seoMonthlyTitle('2027-12').includes(S.SEO_MONTHLY_SEARCH_PHRASE));
});
