'use strict';
/**
 * turns.js — iPhone のページの、番の一覧・質問・マージのリンクの判断の**純粋関数**（#6127・EPIC #6007 の J5・J6・D21）。
 *
 * 番の並びと数は、モニターの作業机と同じ関数（src/monitor-desk.js の `deskModel`）で決め、ここでは「iPhone でどこへ進むか・
 * どの言葉か」だけを決める。コードは、中継と同じホスト用の clone のもの（コンテナから来たものは動かさない）。
 * iPhone のページへ `fn.toString()` で渡すので、どの関数も**モジュールの外を参照しない**（一緒に渡す関数は呼んでよい）。
 *
 * License: MIT（tools/autopilot/LICENSE）
 */
const { INBOX_CLIENT_FNS, inboxModel, shortTitle, safeHref, claudeHref } = require('../src/monitor-inbox');
const { ASSIST_CLIENT_FNS } = require('../src/monitor-assist');
const { HOST_CLIENT_FNS } = require('../src/monitor-host');
const { HUMAN_ACTION_CLIENT_FNS, forYouModel } = require('../src/human-action');
const { DESK_CLIENT_FNS, deskModel } = require('../src/monitor-desk');
// 作業机の計算（deskModel）が呼ぶ。無いと、番の一覧を開いたときに落ちる
const { TALK_CLIENT_FNS } = require('../src/monitor-talk');
const { TALK_PUBLIC_CLIENT_FNS } = require('../src/talk-public');
const { TASK_LAST_CLIENT_FNS } = require('../src/monitor-task-last');
const { DEFAULT_LIMITS } = require('./rules');
const { TURN_CLIENT_FNS } = require('../src/release-turn');
const { ANSWER_CLIENT_FNS } = require('../src/answer-draft');
const { DESIGN_ANSWER_CLIENT_FNS } = require('../src/design-answer');
const { RELEASE_VIEW_CORE } = require('../src/monitor-release-view');

/**
 * このリポジトリの Issue・PR のページ。GitHub へのリンクは、届いた URL をそのまま使わず、番号からここで組み立てる（#6351）。
 * @param {string} kind pull = PR・ほかは Issue
 * @param {number|string} n 番号
 * @param {string} [at] ページの中の場所（`#issuecomment-123` など）
 * @returns {string}
 */
function phoneGitHub(kind, n, at) {
    return 'https://github.com/smalruby/smalruby3-editor/' + (kind === 'pull' ? 'pull' : 'issues') + '/' + Number(n) + (at || '');
}

/**
 * 番の行き先。GitHub のものは、種類・番号・コメントの番号だけを取り出して組み立て直す（読めない形なら、その行の Issue）。
 * ほかに開くのは、相談のページ（claude.ai）とプレビューだけ。
 * @param {*} url 板で届いた URL
 * @param {number|null} issue その行の Issue
 * @returns {string} URL か `#`（リンクを出さない）
 */
function phoneHref(url, issue) {
    const to = safeHref(url);
    if (to.indexOf('https://github.com/') !== 0) return to.indexOf('https://preview.smalruby.app/') === 0 ? to : claudeHref(to);
    const m = to.match(/^https:\/\/github\.com\/[^/]+\/[^/]+\/(issues|pull)\/(\d+)(#(?:issuecomment-|pullrequestreview-|discussion_r)\d+$)?/);
    if (m) return phoneGitHub(m[1], m[2], m[3]);
    return issue == null ? '#' : phoneGitHub('issues', issue);
}

/**
 * マージ待ちの PR へのリンク。Approve とマージは GitHub で人間が行う。
 * EPIC の PR は、EPIC を閉じないので `prs` に出ず `topicPr` に載る。モニターの `approveSig` と同じく、先に見る。
 * 確かめた版と CI の確かめ（モニターの merge-check）は通さないので、板で分かる版のずれだけを見て、残りは言葉で伝える。
 * @param {object|null} item 板の item
 * @returns {{ok:boolean, link?:string, notes?:object[], message?:string}}
 */
function phoneMergeLink(item) {
    const rm = item && item.releaseMerge;
    const pr = rm && [item.topicPr].concat(item.prs || []).find((p) => p && p.number === rm.pr);
    if (!pr || pr.state !== 'OPEN') return { ok: false, message: 'マージする PR が見つかりません。Mac のモニターで確かめてください。' };
    const a = String(rm.head || '').toLowerCase();
    const b = String(pr.head || '').toLowerCase();
    if (a && b && a.indexOf(b) !== 0 && b.indexOf(a) !== 0) return { ok: false, message: '確かめたあとに、PR が変わりました。Mac のモニターで、もう一度確かめてください。' };
    return { ok: true, link: phoneGitHub('pull', pr.number), notes: [{ code: 'phone', text: 'スマホでは CI を確かめていません。GitHub で、CI が全部通っているかを見てから、Approve とマージをしてください。' }] };
}

/**
 * 作業机の 1 行を、iPhone の 1 行にする。
 * @param {object} r deskModel の行
 * @param {object} item 板の item（無ければ空）
 * @returns {{issue:(number|null), name:string, title:string, sub:string, go:('ask'|'look'|'design'|'talk'|'link'|'mac'), label:string, url:(string|null), look:boolean, clip:boolean, talk:(string|undefined)}}
 *   go は行き先: ask = 質問の画面・look = 確認の画面・design = 設計の相談のページ・talk = 話したことの画面（#6298。talk は話の id）・link = 別のページ・mac = iPhone ではできない。
 *   clip は、sub が頼みの文（長さが決まらない）で、途中で切ってよいか。ほかの文は、次にすることが最後に来るので切らない
 */
function phoneRow(r, item) {
    const w = r.w || {};
    const n = r.issue;
    const row = (go, title, sub, more) => Object.assign({ issue: n, name: n == null ? '' : shortTitle(r.title), title, sub, go, label: '', url: null, look: false, clip: false }, more);
    const mac = (title, sub, more) => row('mac', title, sub, Object.assign({ label: 'Mac でします' }, more));
    const link = (url, title, sub, more) => {
        const to = phoneHref(url, n);
        if (to === '#') return mac(title, sub);
        return row('link', title, sub, Object.assign({ url: to, label: to.indexOf('https://github.com/') === 0 ? 'GitHub' : '開く' }, more));
    };
    const MERGE = 'Approve とマージは、GitHub で人間が行います';
    const now = String(r.now || '').replace(/。$/, '');
    if (r.type === 'question') return row('ask', '質問が ' + r.entry.questions.length + ' つあります', '答えると、作業が続きます', { label: '答える' });
    if (r.type === 'assist') return row('ask', '手伝ってほしいことがあります', r.now, { label: '答える', clip: true });
    // iPhone ではまだできない番。Mac のモニターで押すものを、そのままの名前で書く（#6296）
    const press = (button) => 'Mac のモニターで［' + button + '］を押します';
    if (r.type === 'talk') {
        const t = r.talk.row || {};
        const more = { name: r.title, talk: r.talk.id };
        const go = (title, sub, label) => row('talk', title, sub, Object.assign({ label }, more));
        const late = '話したことの返事が、AI から来ていません';
        // Issue はもうある。並びに入れる所だけが残っている（Mac の talkDeskRow と同じく、ほかの用より先に見る）
        if (t.made && !t.late) return go('#' + t.made + ' はできましたが、途中で止まっています', '開いて［続きをする］を押すと、並びに入ります', '開く');
        // 予定を決めるところと、GitHub で作るのを待つところの、どちらでもある
        if (t.task && !t.asks) return mac(t.late ? late : '定期タスクを作る番です', press(r.button), more);
        if (t.late) return go(late, 'もう一度頼むか、種類を自分で選べます', '開く');
        if (t.host) return mac('ホストの Claude に渡す文があります', press(r.button), more);
        if (t.asks) return go('話したことについて、AI が聞いています', '答えると、AI がもう一度読みます', '答える');
        return go('話したことを決める番です', '中を見て、作るかを決めます', '開く');
    }
    if (r.type === 'last') return mac(r.tag.label === '人間の作業' ? '人間の作業があります' : 'ホストに渡すものがあります', press(r.button) + '。' + r.now, { clip: true });
    if (w.act === 'design-open' && item.design && item.design.page) return row('design', '設計の番が来ています', '相談のページを読んで答えると、AI が続きを始めます', { label: '答える' });
    if (w.act === 'design-open') return mac('設計の番が来ています', press(r.button));
    if (w.act === 'design-ask') return mac(item.design ? '設計が止まっています' : '設計の案ができています', press(r.button));
    // 小さな PR の画面の確認は、Mac の画面で前と後を見る。確かめる前のマージへ誘わないように、GitHub へのリンクも出さない。
    // 答えたあとに 🙋 が残った番（reminder）は、GitHub で 🙋 を外すだけなので、下の行にまかせる
    if (w.act === 'screen' || w.act === 'screen-pr' || w.small || (w.beforeLook && !w.reminder)) return mac(r.button, r.now);
    if (r.type === 'learn') return mac(r.title, 'Mac のモニターで進めます');
    if (r.type === 'host') return mac('ホストの作業があります', 'Mac の前で進めます。' + r.now, { clip: true });
    if (w.act === 'review' || w.act === 'release') return row('look', w.planBack ? '代わりの案を読む' : '画面を確かめる', r.now, { label: '見る' });
    if (w.act === 'merge-epic') {
        const m = phoneMergeLink(item);
        return m.ok ? link(m.link, 'マージを待っています', MERGE, { look: true }) : Object.assign(mac('マージを待っています', m.message), { look: true });
    }
    // PR を開く番のうち、Approve を待つものだけ。動作の確認・プレビュー・答えたあとの 🙋 の番を、確かめる前のマージへ誘わない
    const approving = r.host || (r.status === 'Review' && !w.epicPhase && !w.reminder);
    if (w.act === 'open' && approving && /\/pull\/\d+$/.test(w.url || '')) return link(w.url, 'マージを待っています', MERGE);
    const title = { go: '返事を待っています', answer: '答えを待っています', hand: '人間の作業があります' }[(r.tag || {}).key] || '確かめることがあります';
    // 設計の相談。答えたことを知らせる口は、まだ iPhone に無い
    const told = w.secondary && w.secondary.act === 'turn-answered' ? '。答えたら、Mac のモニターで［答えた］を押します' : '';
    if (w.act === 'open') return link(w.url, title, now + told);
    // 🙋 を外すと AI が始める。子の 🙋 をまとめて外すものは、1 つずつ外すことになるので Mac でする
    if (w.act === 'delegate' && (w.targets || []).length <= 1) {
        const to = (w.targets || [])[0] || n;
        return link(phoneGitHub('issues', to), title,
            now + '。よければ、GitHub で' + (to === n ? '' : '子 #' + to + ' の') + ' 🙋 を外すと始まります');
    }
    return mac(title, r.now);
}

/**
 * iPhone の番の一覧。
 * @param {object} board GET /board の返事（allow.js が選んだもの）
 * @param {{today:string, now:number}} o 今日の日付（YYYY-MM-DD）と時刻
 * @returns {{count:number, rows:object[]}} count は作業机の「いま動けるもの」と同じ数
 */
function phoneTurns(board, o) {
    const b = board || {};
    const d = b.desk || {};
    const blocked = d.blocked || [];
    const m = deskModel({
        board: b, inbox: inboxModel(b, d.learn || null), forYou: forYouModel(b, { now: o.now }), blocked, tasks: d.tasks || null, talks: d.talks || [], today: o.today, aside: b.aside || [],
    });
    const items = {};
    for (const it of b.items || []) if (it) items[it.issue] = it;
    const rows = [m.next].concat(m.after).filter(Boolean).map((r) => phoneRow(r, items[r.issue] || {}));
    const stopped = blocked.map((x) => ({ issue: x.issue || null, name: shortTitle((items[x.issue] || {}).title), title: '作業が止まっています',
        sub: 'Mac のモニターで答えます', go: 'mac', label: 'Mac でします', url: null, look: false, clip: false }));
    return { count: m.total, rows: rows.concat(stopped) };
}

/**
 * 送る答え。選ぶものがある質問は、選ぶまで送れない。選ぶものが無い質問は、言葉があれば送れる（D21）。
 * @param {object} entry monitorQuestions の 1 件
 * @param {object} picks 質問の番号 → 選んだもの
 * @param {object} notes 質問の番号 → ひとこと
 * @returns {{ok:boolean, answers:object[], left:number}} left は、まだ答えていない質問の数
 */
function phoneAnswer(entry, picks, notes) {
    const qs = (entry && entry.questions) || [];
    const answers = qs.map((q) => ({ q: q.id, key: picks[q.id] || null, note: String(notes[q.id] || '').trim() || null }));
    const left = qs.filter((q, i) => !((q.options || []).length ? q.options.some((o) => o.key === answers[i].key) : answers[i].note)).length;
    const ok = qs.length > 0 && left === 0;
    return { ok, answers: ok ? answers : [], left };
}

const PHONE_CLIENT_FNS = [phoneGitHub, phoneHref, phoneMergeLink, phoneRow, phoneTurns, phoneAnswer];

/** iPhone のページに渡すスクリプト（`/shared.js`）。モニターと同じ判断の関数と、確認の画面の窓の共通の部分 */
function sharedScript(limits = DEFAULT_LIMITS) {
    return [...INBOX_CLIENT_FNS, ...ASSIST_CLIENT_FNS, ...HOST_CLIENT_FNS, ...HUMAN_ACTION_CLIENT_FNS, ...TALK_CLIENT_FNS, ...TALK_PUBLIC_CLIENT_FNS, ...TASK_LAST_CLIENT_FNS, ...DESK_CLIENT_FNS, ...TURN_CLIENT_FNS, ...ANSWER_CLIENT_FNS, ...DESIGN_ANSWER_CLIENT_FNS, ...PHONE_CLIENT_FNS]
        .map(String).concat(`const ASK_AGAIN_MS = ${Number(limits.askAgainMs)};`, RELEASE_VIEW_CORE).join('\n');
}

module.exports = { phoneTurns, phoneRow, phoneAnswer, phoneMergeLink, sharedScript };
