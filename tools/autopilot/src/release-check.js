'use strict';
/**
 * release-check.js — 分解済み EPIC（🧭 トラッカー）のリリース確認の判断（純粋関数・#2430）。
 *
 * 流れ: 子が全部済む → daemon が AI Status を Release Check にする（{@link releaseCheckEntryIntents}）→
 * release-check フェーズが確認の観点をトラッカーにまとめる（`<!-- autopilot-release-check round=N -->`）→
 * 🙋 で人間に渡す → 人間がプレビューで確かめ、モニターの「確認の結果を書く」で送る（daemon が
 * `<!-- autopilot-release-review round=N -->` を Bot で書き、🙋 を外す）→ release-check が結果を受け、
 * NG ごとに sub-issue を作る（`<!-- autopilot-release-result round=N -->`）。NG から作った sub-issue が
 * 全部済むと、次の round のリリース確認になる。全部 OK のあとの develop へのマージは人間が GitHub で Approve して行う
 * （モニターの「GitHub で Approve してマージする」は確かめてから PR を開くだけ。判断は release-merge.js・#2544・#3259）。
 *
 * どちらの段（観点をまとめる / 結果を受ける）かは、トラッカーの目印付きコメントだけで決める
 * （{@link releaseCheckMode}。時刻や daemon の状態ファイルを使わない・I5）。
 *
 * 人間が topic → develop の PR に直接書いたレビュー・コメント（#2459）も、結果を受ける段で読む
 * （{@link selectPrFeedback}）。受けたものは sub-issue の本文（`<!-- autopilot-release-pr epic=E ref=... -->`）か、
 * 直すことが無かったものは結果のコメント（`<!-- autopilot-release-pr-seen refs=... -->`）に残し、二重に受けない。
 * 段に入る合図は今と同じトラッカーの 🙋 を外したときだけ（I2）。PR の 🙋 は合図にしない: topic → develop の PR は
 * autopilot の head ブランチではないので daemon が 🙋 を投影せず、トラッカーのゲートの ctx も集めていないから。
 * I/O・時計を持ち込まない。phases.js を require する側（phases.js からは require しない・循環させない）。
 */

// AFTER_RELEASE_LABEL は人間待ちの理由（phases.js の humanWaitReason）でも使うので phases.js に置く
const {
    TRACKING_LABEL, HITL_LABEL, TERMINAL_STATUSES, isTaskItem, RELEASE_CHECK_AI_STATUS, AFTER_RELEASE_LABEL, INFRA_LABEL, extractPreviewUrl, isTrustedAuthor, isAutopilotMarkerComment,
    permissionOf, parseBaseBranch, toMs, sanitizeForSurface, escapeMarkers,
} = require('./phases');
const { previewStatusText, issueFromHeadBranch } = require('./epic-pr');
const { pointConsultationProblems } = require('./consultation');
const { MARKS_MAX, cleanMarks, marksLines } = require('./release-marks');
const { shortVersion, pendingRecheck } = require('./release-version');
const { pendingAsk } = require('./release-approve');

/**
 * リリース確認で AI が観点ごとに判定する 3 つの観点（人間の回では AI の結果として見せ、人間には押させない）（#3418・docs/personas/README.md の「3 つの観点」）。
 * 操作性は「分かる / 慣れる / 見つける」の 3 行を 1 つの判定にまとめる（観点ごとに 5 つ押させると多すぎる）。
 */
const PERSONA_ASPECTS = [
    { key: 'function', label: '機能性' },
    { key: 'safety', label: '安全性' },
    { key: 'usability', label: '操作性' },
];
/** 観点ごとの判定の値（`na` = この観点では当てはまらない） */
const PERSONA_VERDICTS = ['ok', 'ng', 'na'];
/** ペルソナの問いを付ける最初の round（1 回目は AI が通しで主に機能性を見る・人間の決め 2026-12-10） */
const PERSONA_MIN_ROUND = 2;
/**
 * autopilot が人間を待たずに確かめる round の上限（#3911・人間の決め 2026-12-17）。AI の回は決まった数にせず、
 * AI の結果の NG が 0 になるまで続け、この数に届いたら人間の回へ進む。round 1 は AI が通しで主に機能性を、
 * round 2 からは AI がペルソナの目で前の観点と直しと、その周りの状態を確かめ直す
 * （.claude/skills/release-check/SKILL.md の「回ごとの進め方」）。どこで終わったかは {@link aiReleaseEndRound}。
 */
const AI_RELEASE_MAX_ROUNDS = 4;
/** 観点 1 つに付ける問いの数（docs/personas/README.md の「2〜4 つ」） */
const PERSONA_MIN_QUESTIONS = 2;
const PERSONA_MAX_QUESTIONS = 4;
const WHO_LABELS = { teacher: '先生', student: '生徒' };

/**
 * ペルソナの問い（docs/personas/README.md の「3 つの観点」の表。表を直したら、ここも直す。#3913 で授業の場面の問いを足した）。
 * key は worker が選ぶときの名前、label は観点のコメントに書く名前。
 */
const PERSONA_QUESTIONS = [
    { key: 'function-teacher', aspect: 'function', label: '機能性', who: 'teacher', text: '授業の準備と授業中にしたいことが、この機能でできるか。教科書の単元の流れに合うか。授業の最初の数分で、全員を今日の課題に入れられるか（前回の未提出を先に出さない）。口で言った場所・名前（「上から 2 つ目」「第 3 時の課題」）が、生徒の画面と同じか。単元の途中で、使っているコース・レッスン・チャレンジが消えたり、増えたり、番号や並びが変わったりしないか。' },
    { key: 'function-student', aspect: 'function', label: '機能性', who: 'student', text: '課題に参加して、作って、出すまでに要るものがそろっているか。先生が口で言った場所・名前が、自分の画面で同じ並び・同じ名前で見つかるか。' },
    { key: 'safety-teacher', aspect: 'safety', label: '安全性', who: 'teacher', text: 'まちがって生徒の名前・成績・連絡先などを、生徒や外から見える所に書けてしまわないか。公開の範囲（自分だけ・クラス・みんな）が画面で分かるか。先生だけのものが生徒に返らないか。' },
    { key: 'safety-student', aspect: 'safety', label: '安全性', who: 'student', text: '作品の名前や自由な入力欄に、自分や友だちの本名を書くよう誘っていないか。他人の作品や情報に届かないか。' },
    { key: 'understand-teacher', aspect: 'usability', label: '操作性・分かる', who: 'teacher', text: '説明を読まずに、ボタンの言葉だけで何が起きるか分かるか。Windows の癖（右クリック・ダブルクリック）で迷わないか。札や状態を色だけで見分けさせていないか。' },
    { key: 'understand-student', aspect: 'usability', label: '操作性・分かる', who: 'student', text: '最初の 3 分で「できた」があるか。言葉が中 2 に分かるか。入力の遅い生徒でも止まらないか。札や状態を色だけで見分けさせていないか。' },
    { key: 'learn-teacher', aspect: 'usability', label: '操作性・慣れる', who: 'teacher', text: '2 回目・10 回目に、前より速くできるか。まとめて行う道（単元をまとめて作る など）に気づけるか。学期・年度をまたいだ課題や、保存期限が切れたあとの画面でも迷わないか。生徒が見る画面・操作と年度始めの設定が、変わっていないか（先生だけの画面は、いまある課題や設定がそのまま使えるか）。数年前のワークシートの絵と、トップ画面の見た目が合うか。' },
    { key: 'learn-student', aspect: 'usability', label: '操作性・慣れる', who: 'student', text: '2〜3 週あいても、次に何をするかが画面から分かるか。違うクラスに入った・違う課題へ移った・タブを閉じた・開き直したとき、先生を呼ばずに自分で戻れるか。' },
    { key: 'find-teacher', aspect: 'usability', label: '操作性・見つける', who: 'teacher', text: 'この機能があることを、どこで知るか（画面のお知らせ・研修・同僚・docs）。知ったあと、何回押せばたどり着くか。' },
    { key: 'find-student', aspect: 'usability', label: '操作性・見つける', who: 'student', text: '先生に言われなくても、次の一歩のボタンが目に入るか。' },
];

/**
 * 観点の本文の引き継ぎの行: `- 引き継ぎ: round N で OK`（#3888）。人間の回（AI の回が終わった次の round から）で、前の round で人間が OK と答え、
 * そのあとの直しが画面に触れていない観点に worker が書く。確認ページはこの観点の答えを初めから OK で埋める。
 */
const CARRY_OVER_LINE_RE = /^\s*[-*]\s*引き継ぎ\s*[:：]\s*round\s*(\d{1,3})\s*で\s*OK\b.*$/i;
/** 人間が「解決済み・次から聞かない」にした観点の引き継ぎの行の終わり（#4564・{@link carryOverLine}） */
const RESOLVED_CARRY_SUFFIX = '（解決済み・次から聞かない）';

/** 観点の本文の問いの行: `- 問い（先生・操作性・分かる）: <問い>` */
const PERSONA_LINE_RE = /^\s*[-*]\s*問い[（(]\s*(先生|生徒)\s*・\s*([^）)]+?)\s*[）)]\s*[:：]\s*(.+?)\s*$/;

/** 目印の正規表現（round を捕捉する） */
const CHECK_RE = /<!--\s*autopilot-release-check\s+round=(\d+)\s*-->/;
const REVIEW_RE = /<!--\s*autopilot-release-review\s+round=(\d+)\s*-->/;
// 全部 OK の結果は `allOk=1 pr=P head=SHA` を足す（#2544・{@link releaseResultMarker}）。属性があっても round を読む
const RESULT_RE = /<!--\s*autopilot-release-result\s+round=(\d+)(?:\s+[^>]*?)?\s*-->/;
/** 結果のコメントに埋める機械向けのデータ（人間向けの本文は別に書く） */
const REVIEW_DATA_RE = /<!--\s*autopilot-release-review-data\s+([\s\S]*?)\s*-->/;
/** 前の round の OK を引き継いだ答えのメモ（`release-page.js` の下書き）。後回しの候補にしない */
const CARRY_NOTE_RE = /^round \d+ で OK・引き継ぎ$/;
/** NG から作った sub-issue の本文に入れる目印（同じ round の同じ観点から二重に作らない） */
const NG_RE = /<!--\s*autopilot-release-ng\s+epic=(\d+)\s+round=(\d+)\s+point=(R\d+|D\d+|C)\s*-->/g;

/** topic → develop の PR のレビュー・コメントから作った sub-issue の本文に入れる目印（ref ごとに 1 つ） */
const PR_RE = /<!--\s*autopilot-release-pr\s+epic=(\d+)\s+ref=((?:review|review-comment|comment)-\d+)\s*-->/g;
/** 直すことが無かった PR のレビュー・コメント（感想・承認など）を、トラッカーの結果のコメントに残す目印 */
const PR_SEEN_RE = /<!--\s*autopilot-release-pr-seen\s+refs=([a-z0-9,-]*)\s*-->/g;

/**
 * AI の回からやり直す指示の目印（#3944）。`from` はやり直しの最初の AI の回の round。書くのは daemon
 * （`POST /release-check/ai-redo`・{@link planReleaseAiRedo}）。Bot が書いたものだけを読む（{@link roundsOf}）。
 */
const AI_REDO_RE = /<!--\s*autopilot-release-ai-redo\s+from=(\d+)\s*-->/;

/** 観点 1 つのメモと全体のコメントの上限（GitHub のコメントの上限より十分小さく） */
const MAX_RELEASE_NOTE = 2000;
const MAX_RELEASE_COMMENT = 4000;
/** 決定待ちの題・選んだ別の案の上限（#2474） */
const MAX_DECISION_TITLE = 300;
const MAX_DECISION_ALT = 500;
/**
 * 確認ページの答えに入れる「その回に出ていた決定待ちの題」の数の上限（#4569）。次の round で「🆕 新しい」の札を、
 * 前の回に出ていなかった決定待ちだけに付けるために使う。EPIC の決定待ちはふつう数十なので十分大きく取る。
 */
const MAX_SHOWN_DECISIONS = 200;
/**
 * その一覧の題の字数の合計の上限（#4569）。結果のコメント（GitHub は 1 件 65536 字まで）に収めるため。
 * 上限を超えた分は一覧に入れない（次の round で、その決定待ちは今までどおり「新しい」になるだけ）。
 */
const MAX_SHOWN_DECISIONS_CHARS = 20000;

/**
 * 決定待ちの答え（確認ページ・#2474）。recommended = 推奨でよい / alternative = 別の案 / comment = コメント。
 * 推奨でよい以外は、直しが要るかをプロンプトが読んで決める（{@link planReleaseResult} の `decisions`）。
 */
const DECISION_CHOICES = ['recommended', 'alternative', 'comment'];
/** 結果を送ったところ。monitor = モニターのダイアログ、page = 確認ページ（artifact） */
// ai: autopilot の worker が AI の回（{@link isAiReleaseRound}）で自分で確かめた結果
const REVIEW_SOURCES = ['monitor', 'page', 'ai'];

/** @param {number} from やり直しの最初の AI の回の round @returns {string} */
function releaseAiRedoMarker(from) { return `<!-- autopilot-release-ai-redo from=${from} -->`; }
/** @param {number} round @returns {string} */
function releaseCheckMarker(round) { return `<!-- autopilot-release-check round=${round} -->`; }
/** @param {number} round @returns {string} */
function releaseReviewMarker(round) { return `<!-- autopilot-release-review round=${round} -->`; }
/**
 * 結果を受けたことの目印。全部 OK のときは、モニターで確かめて PR を開くための印（#2544・#3259）を足す:
 * `allOk=1`・topic → develop の PR の番号・そのときの topic の head の SHA（確かめた中身と同じものだけを人間にマージしてもらう）。
 * @param {number} round
 * @param {{allOk?:boolean, pr?:number, head?:string}} [opts]
 * @returns {string}
 */
function releaseResultMarker(round, opts = {}) {
    if (!opts.allOk) return `<!-- autopilot-release-result round=${round} -->`;
    const attrs = [`round=${round}`, 'allOk=1'];
    if (Number.isInteger(opts.pr) && opts.pr > 0) attrs.push(`pr=${opts.pr}`);
    if (typeof opts.head === 'string' && /^[0-9a-f]{7,40}$/i.test(opts.head)) attrs.push(`head=${opts.head.toLowerCase()}`);
    return `<!-- autopilot-release-result ${attrs.join(' ')} -->`;
}

/**
 * 結果の目印を読む（純粋関数・{@link releaseResultMarker} の逆）。目印が無ければ null。
 * @param {string} body
 * @returns {{round:number, allOk:boolean, pr:(number|null), head:(string|null)}|null}
 */
function parseReleaseResultMarker(body) {
    const m = String(body || '').match(/<!--\s*autopilot-release-result\s+round=(\d+)((?:\s+[^>]*?)?)\s*-->/);
    if (!m) return null;
    const attr = (k) => { const x = m[2].match(new RegExp(`(?:^|\\s)${k}=([^\\s]+)`)); return x ? x[1] : null; };
    const pr = attr('pr');
    const head = attr('head');
    return {
        round: Number(m[1]), allOk: attr('allOk') === '1',
        pr: pr && /^\d+$/.test(pr) ? Number(pr) : null,
        head: head && /^[0-9a-f]{7,40}$/i.test(head) ? head.toLowerCase() : null,
    };
}

/**
 * NG から作る sub-issue の本文に入れる目印。
 * @param {{epic:number, round:number, point:string}} p point は `R1` など、全体のコメントは `C`
 * @returns {string}
 */
function releaseNgMarker({ epic, round, point }) {
    return `<!-- autopilot-release-ng epic=${epic} round=${round} point=${point} -->`;
}

/**
 * PR のレビュー・コメントから作る sub-issue の本文に入れる目印。
 * @param {{epic:number, ref:string}} p ref は {@link selectPrFeedback} の `ref`
 * @returns {string}
 */
function releasePrMarker({ epic, ref }) { return `<!-- autopilot-release-pr epic=${epic} ref=${ref} -->`; }

/**
 * 直すことが無かった PR のレビュー・コメントの目印（結果のコメントに入れる）。refs が空なら空文字。
 * @param {string[]} refs
 * @returns {string}
 */
function releasePrSeenMarker(refs) {
    const list = (refs || []).filter((r) => /^(?:review|review-comment|comment)-\d+$/.test(r));
    return list.length ? `<!-- autopilot-release-pr-seen refs=${list.join(',')} -->` : '';
}

/** REST のユーザーが bot か。user が無い形（daemon の listIssueComments）は目印だけで見る */
function isBotish(user) {
    if (user === undefined || user === null) return true;
    return user.type === 'Bot' || String(user.login || '').endsWith('[bot]');
}

/** 目印付きの bot コメントの round を集める（内部用） */
function roundsOf(comments, re) {
    const out = [];
    for (const c of comments || []) {
        if (!isAutopilotMarkerComment(c)) continue;
        const m = String(c.body || '').match(re);
        if (m) out.push({ round: Number(m[1]), comment: c });
    }
    return out;
}

/** 観点のコメント（Bot のものだけ）を、書いた順に集める */
const checksOf = (comments) => roundsOf(comments, CHECK_RE);

/**
 * 人間の回の、人間が送った答え（純粋関数・#6079）。AI の回の結果は入れない。同じ回に 2 つあれば、あとのもの。
 * @param {object[]} comments 会話の全部か、新しい何件か
 * @returns {Array<{round:number, review:object, at:number}>} at は書いた時刻（ms。分からなければ 0）
 */
function humanReviewsOf(comments) {
    return roundsOf(comments, REVIEW_RE).filter((x) => reviewSourceOf(x.comment.body) !== 'ai')
        .map((x) => ({ round: x.round, review: parseReleaseReview(x.comment.body), at: Date.parse(x.comment.createdAt || x.comment.created_at || '') || 0 }))
        .filter((x, i, all) => x.review && !all.slice(i + 1).some((y) => y.round === x.round && y.review));
}

function maxRound(list) { return list.reduce((a, x) => Math.max(a, x.round), 0); }

/**
 * トラッカーの観点・確認の結果・結果を受けたことの、いちばん新しい round（純粋関数・#2544）。
 * resultComment は、いちばん新しい round の結果を受けたことのコメント（同じ round が複数あれば後のもの）。
 * @param {Array<{body?:string, user?:object}>} comments
 * @returns {{check:number, review:number, result:number, resultComment:(object|null)}}
 */
function releaseCheckRounds(comments) {
    const results = roundsOf(comments, RESULT_RE);
    const result = maxRound(results);
    const last = results.filter((x) => x.round === result).pop();
    return {
        check: maxRound(roundsOf(comments, CHECK_RE)), review: maxRound(roundsOf(comments, REVIEW_RE)),
        result, resultComment: last ? last.comment : null,
    };
}

/**
 * item が「リリース後の作業」か（純粋関数）。🚀 after-release ラベルか、自分の親 EPIC を
 * `autopilot-after:` で待っている子（#2459。親が閉じるまで着手できないので、リリース後の作業でしかない）。
 * 本文は daemon が既に持っているキャッシュ（`afterOf`）だけで見る。無ければラベルだけで決める
 * （本文を読みに行かない・API 予算・github-api.md）。
 * @param {object} item { issue, labels }
 * @param {{trackerIssue?:number, afterOf?:function(number):(number[]|null|undefined)}} [opts]
 * @returns {boolean}
 */
function isAfterReleaseItem(item, opts = {}) {
    if (!item) return false;
    if (Array.isArray(item.labels) && item.labels.includes(AFTER_RELEASE_LABEL)) return true;
    if (!opts.trackerIssue || typeof opts.afterOf !== 'function') return false;
    const after = opts.afterOf(item.issue);
    return Array.isArray(after) && after.includes(opts.trackerIssue);
}

/**
 * トラッカーがリリース確認に入れるか（純粋関数）。
 * - 🧭 tracking・In Progress・AI Status=EPIC Decomposed（🙋 の有無は問わない）
 * - sub-issue が 1 件以上あり、済んだ数 + 開いている 🚀 after-release の数が全体に届く
 *
 * 🙋 を見ないのは、分解済みの EPIC は「子が全部済んだら人間が閉じる」番として 🙋 を付けたままにする
 * 決まりだから（`.claude/rules/human-wait.md`）。🙋 ありで入ると、そのまま人間の番（state-machine #16c）になり、
 * モニターの「確認の結果を書く」から AI に観点をまとめてもらう（🙋 を外す）。AI Status を変えるだけで
 * worker は起動しないので、人間が持っている 🙋 を勝手に外すことにはならない（I2〜I3）。
 *
 * 🚀 after-release の数はボードの item（親がこのトラッカーのもの）から数える。ボードに載らない子
 * （担当がほかの人）は数えられないので、そのときは入らない（早すぎるリリース確認より安全側）。
 * @param {object} tracker board item { issue, labels, status, aiStatus, subIssues:{total, completed} }
 * @param {object[]} boardItems 同じボードの item（parent: {number}）
 * @param {{afterOf?:function(number):(number[]|null|undefined)}} [opts] 子の `autopilot-after` のキャッシュ
 * @returns {boolean}
 */
function releaseCheckReady(tracker, boardItems, opts = {}) {
    if (!tracker || isTaskItem(tracker) || !Array.isArray(tracker.labels) || !tracker.labels.includes(TRACKING_LABEL)) return false;
    if (tracker.status !== 'In Progress' || tracker.aiStatus !== 'EPIC Decomposed') return false;
    const { total = 0, completed = 0 } = tracker.subIssues || {};
    if (!(total > 0)) return false;
    if (completed >= total) return true;
    const afterRelease = (boardItems || []).filter((it) => it && it.parent && it.parent.number === tracker.issue
        && !TERMINAL_STATUSES.has(it.status)
        && isAfterReleaseItem(it, { trackerIssue: tracker.issue, afterOf: opts.afterOf })).length;
    return afterRelease > 0 && completed + afterRelease >= total;
}

/**
 * リリース確認に入れるトラッカーを選び、書く意図を添える（純粋関数）。書くのは daemon（単一ライター）。
 * @param {object[]} boardItems
 * @param {{afterOf?:function(number):(number[]|null|undefined), held?:function(number):boolean}} [opts] afterOf は {@link releaseCheckReady} と同じ。held は、モニターで話したことがまだ済んでいない EPIC（#6274）
 * @returns {Array<{item:object, intents:Array<{field:string, value:string}>, releaseHitl:boolean}>} releaseHitl は 🙋 を外すか
 */
function selectReleaseCheckEntries(boardItems, opts = {}) {
    return (boardItems || []).filter((it) => it && it.itemId && releaseCheckReady(it, boardItems, opts) && !(opts.held && opts.held(it.issue)))
        .map((item) => ({
            item,
            intents: [{ field: 'AI Status', value: RELEASE_CHECK_AI_STATUS }],
            // 分解済みの EPIC は 🙋 を付けたまま子を待つ。AI の回は autopilot が人間を待たずに確かめるので、
            // 入れるときに 🙋 を外して release-check を起こす（人間の決め・2026-12-13。外すのは daemon）
            releaseHitl: Boolean(item.hitlLabel || item.hitl || (Array.isArray(item.labels) && item.labels.includes(HITL_LABEL))),
        }));
}

/**
 * release-check フェーズがどちらの段を走るか（純粋関数）。トラッカーの目印付きコメントだけで決める。
 * - 観点のコメントが無い → collect（round 1）
 * - いちばん新しい round の結果（review）があり、まだ受けていない（result が無い）→ result
 * - いちばん新しい round の結果をもう受けた → collect（次の round。NG の sub-issue が済んで戻ってきた）
 * - 観点はあるが結果が無い（人間が結果を書かずに 🙋 を外した）→ collect（同じ round を書き直す）
 * - AI の回（{@link isAiReleaseRound}・{@link aiReleaseEndRound}）で、観点はあるが結果が無い → verify（worker がプレビューで確かめて、結果を書く）。
 *   人間がモニターや確認ページで先に結果を書いていれば、上の result になる
 * - topic → develop の PR にまだ受けていない人間のレビュー・コメントがある（#2459）→ result（`prOnly`）。
 *   まだ受けていないモニターの結果があれば、その round で両方を受ける（`prOnly` は付かない）
 *
 * `prOnly` のとき、`round` は PR のレビューを受けたあとに続ける観点の round（上の collect と同じ値）。
 * PR のレビューだけを受けた段は `autopilot-release-result` の目印を書かない: 書くと、人間がその round の
 * モニターの結果をあとで書いても「もう受けた」と読まれて取りこぼす（受けた ref は sub-issue の本文と seen の目印に残る）。
 * @param {Array<{body?:string, user?:object}>} comments トラッカーの会話コメント
 * @param {{pendingPrFeedback?:number}} [opts] {@link selectPrFeedback} が選んだ数
 * @returns {{mode:'collect'|'verify'|'result', round:number, prOnly?:boolean}}
 */
function releaseCheckMode(comments, opts = {}) {
    const check = maxRound(roundsOf(comments, CHECK_RE));
    const review = maxRound(roundsOf(comments, REVIEW_RE));
    const result = maxRound(roundsOf(comments, RESULT_RE));
    if (check > 0 && review >= check && result < review) return { mode: 'result', round: review };
    let round = check;
    if (check === 0) round = 1;
    else if (result >= check) round = check + 1;
    // AI の回からのやり直し（#3944）: 人間の答えを待っていた round は使わず、やり直しの最初の round の観点をまとめる
    const start = aiReleaseStartRound(comments);
    if (start > round) round = start;
    // 全部 OK のあとの［まだ出さない］の理由に、代わりの案を返す（#6080）。PR のレビューより先（理由を置き去りにしない）
    const ask = check > 0 && result >= check && start <= result ? pendingAsk(comments, result) : null;
    if (ask) return { mode: 'plan', ...ask };
    if (opts.pendingPrFeedback > 0) return { mode: 'result', round, prOnly: true };
    if (check > 0 && round === check && isAiReleaseRound(check, aiReleaseEndRound(comments), start)) return { mode: 'verify', round };
    // 人間の回の途中で、観点に関わる所が変わった（#6078）。その観点だけを確かめて撮り直し、人間に返す
    const recheck = check > 0 && round === check ? pendingRecheck(comments, round) : null;
    if (recheck) return { mode: 'recheck', ...recheck };
    return { mode: 'collect', round };
}

/** 確認ページの答えが無いのに渡されたときにトラッカーへ書く文（#3267）。 */
const RELEASE_PAGE_UNANSWERED_TEXT = '確認ページの答えがまだありません。答えを送ってから、もう一度渡してください';

/**
 * 確認ページの答えを送る前に「AI に渡す」が押されたかを決める（純粋関数・#3267）。
 * 観点のコメント（round R）が既にあり、その round の結果も PR のまだ受けていないレビューも無く（{@link releaseCheckMode} が
 * 同じ round の collect）、確認ページの答えが送られていない（`release-page-answer.js` の action が `none`）とき。
 * このとき worker は観点をまとめ直さず、{@link RELEASE_PAGE_UNANSWERED_TEXT} をトラッカーに書いて 🙋 を戻す。
 * 確認ページの無い EPIC（pageAction が null）は対象外（モニターのダイアログの「まとめ直す」で観点を作り直す）。
 *
 * 観点のコメントを書いた（直した）あとに EPIC の子が足されていれば対象外（観点が古いので、これまでどおりまとめ直す）。
 * PR のレビューだけを受けた段（`prOnly`）は結果の目印を書かないので、直しの子が済んで戻ってきても同じ round の collect に
 * なる。このときページの答えは無いのが普通で、ここで止めると新しい観点をまとめられずに行き止まりになる。
 * @param {Array<{body:string, created_at?:string, updated_at?:string}>} comments トラッカーのコメント
 * @param {{pendingPrFeedback?:number, pageAction?:(string|null), subs?:Array<{created_at?:string}>}} [opts]
 *   pageAction は release-page-answer.js の action、subs は EPIC の sub-issue（`issues/<N>/sub_issues` の応答）
 * @returns {{unanswered:boolean, round:number}}
 */
function releasePageUnanswered(comments, opts = {}) {
    const checks = roundsOf(comments, CHECK_RE);
    const check = maxRound(checks);
    const mode = releaseCheckMode(comments, { pendingPrFeedback: opts.pendingPrFeedback || 0 });
    const checkedAt = checks.filter((x) => x.round === check)
        .reduce((a, x) => Math.max(a, toMs(x.comment.created_at), toMs(x.comment.updated_at)), 0);
    const kidsAfterCheck = (opts.subs || []).some((s) => s && toMs(s.created_at) > checkedAt);
    const unanswered = check > 0 && opts.pageAction === 'none' && mode.mode === 'collect' && mode.round === check
        && !kidsAfterCheck;
    return { unanswered, round: check };
}

/**
 * 観点のコメントから、番号付きの確認の観点を取り出す（純粋関数）。形は `### R1. <題>` の見出しと、
 * 次の見出しまでの本文（プロンプトの書き方と対）。
 * @param {string} body
 * @returns {Array<{id:string, title:string, body:string}>}
 */
function parseReleaseCheckPoints(body) {
    const out = [];
    let cur = null;
    for (const line of String(body || '').replace(/\r\n?/g, '\n').split('\n')) {
        const m = line.match(/^#{2,4}\s+(R\d+)[.:：)]?\s*(.*)$/);
        if (m) {
            if (cur) out.push(cur);
            cur = { id: m[1], title: m[2].trim(), lines: [] };
            continue;
        }
        if (cur && /^#{1,4}\s/.test(line)) { out.push(cur); cur = null; continue; }
        if (cur) cur.lines.push(line);
    }
    if (cur) out.push(cur);
    return out.map((p) => ({ id: p.id, title: p.title, body: p.lines.join('\n').trim() }));
}

/**
 * ペルソナの問いを付ける round か（純粋関数・#3418）。1 回目は付けない。
 * @param {*} round
 * @returns {boolean}
 */
function isPersonaRound(round) { return Number.isInteger(round) && round >= PERSONA_MIN_ROUND; }

/**
 * 確認の結果のコメントの書き手の種類（内部用）。データの `source` が無い古いコメントはモニター（人間）。
 * @param {string} body
 * @returns {string}
 */
function reviewSourceOf(body) {
    const dm = String(body || '').match(REVIEW_DATA_RE);
    if (!dm) return 'monitor';
    try {
        const d = JSON.parse(dm[1]);
        return REVIEW_SOURCES.includes(d.source) ? d.source : 'monitor';
    } catch (e) {
        return 'monitor';
    }
}

/**
 * AI の回が終わった round（純粋関数・#3911）。round 1 から順に、その round の確認の結果を見る:
 * - AI の結果で NG が 0 → その round で終わり（次の round から人間の回）
 * - AI の結果で、上限（{@link AI_RELEASE_MAX_ROUNDS}）の round → その round で終わり（NG が残っていても人間の回へ進む）
 * - 人間の結果（モニター・確認ページ）→ その前の round で終わり（人間がもう確かめ始めた。AI の回の 2 回だった
 *   ころの EPIC も、round 3 からの人間の結果でここに当たり、人間の回のまま読める。ただし round 2 の AI の結果に NG があり、
 *   round 3 の観点がまだ人間の結果を待っている EPIC は、新しい決まりどおり round 3 も AI の回（verify）として読む）
 * - 結果がまだ無い → まだ終わっていない（null）
 * 数えるのは観点ごとの NG（`results` の `ng`）だけ。AI は気になる点も NG にする（プロンプトの 1.5）。
 * @param {Array<{body?:string, user?:object}>} comments トラッカーの会話コメント
 * @returns {number|null} 最後の AI の回の round（0 は AI の回が無かった）。まだ終わっていなければ null
 */
function aiReleaseEndRound(comments) {
    const reviews = roundsOf(comments, REVIEW_RE);
    // AI の回からやり直したとき（#3944）は、やり直しの最初の round から数え直す（それより前の結果は見ない）
    const start = aiReleaseStartRound(comments);
    const last = aiReleaseLastRound(start);
    for (let r = start; r <= last; r++) {
        const same = reviews.filter((x) => x.round === r);
        if (!same.length) return null;
        const c = same[same.length - 1].comment;
        if (reviewSourceOf(c.body) !== 'ai') return r - 1;
        const review = parseReleaseReview(c.body);
        const ng = review ? review.results.filter((x) => x && x.verdict === 'ng').length : 0;
        if (ng === 0 || r === last) return r;
    }
    return last;
}

/**
 * AI の回からやり直す指示の round（純粋関数・#3944）。Bot が書いた目印のうち、いちばん大きい `from`。無ければ null。
 * @param {Array<{body?:string, user?:object}>} comments トラッカーの会話コメント
 * @returns {number|null}
 */
function aiReleaseRedoFrom(comments) {
    const from = maxRound(roundsOf(comments, AI_REDO_RE));
    return from > 0 ? from : null;
}

/**
 * AI の回の最初の round（純粋関数・#3944）。やり直しの指示が無ければ 1。
 * @param {Array<{body?:string, user?:object}>} comments
 * @returns {number}
 */
function aiReleaseStartRound(comments) { return aiReleaseRedoFrom(comments) || 1; }

/**
 * AI の回の上限の round（純粋関数・#3944）。最初の round から数えて {@link AI_RELEASE_MAX_ROUNDS} 回まで。
 * @param {number} [startRound] {@link aiReleaseStartRound}
 * @returns {number}
 */
function aiReleaseLastRound(startRound = 1) {
    const start = Number.isInteger(startRound) && startRound >= 1 ? startRound : 1;
    return start + AI_RELEASE_MAX_ROUNDS - 1;
}

/**
 * AI の回からやり直す指示の目印を書くか（純粋関数・#3944）。やり直しの最初の round は、いちばん新しい観点の round の次
 * （人間の答えを待っていた round は使わない。まだ受けていない人間の結果は、先に結果を受けてから次の round へ進む）。
 * 同じ `from` の目印がもうあれば書かない（押し直しても重ねない）。観点がまだ無い EPIC は、もともと AI の回から始まるので書かない。
 * いまが AI の回（終わっていない）なら、やり直す要が無いので書かない。
 * @param {Array<{body?:string, user?:object}>} comments トラッカーの会話コメント
 * @returns {{action:'post'|'skip', from:(number|null), reason?:string}}
 */
function planReleaseAiRedo(comments) {
    const check = maxRound(roundsOf(comments, CHECK_RE));
    if (!check) return { action: 'skip', from: null, reason: 'no-check' };
    const start = aiReleaseStartRound(comments);
    const end = aiReleaseEndRound(comments);
    if (check >= start && isAiReleaseRound(check, end, start)) return { action: 'skip', from: start, reason: 'ai-round' };
    const from = check + 1;
    if (aiReleaseRedoFrom(comments) === from) return { action: 'skip', from, reason: 'already' };
    return { action: 'post', from };
}

/**
 * AI の回の終わり方のまとめ（純粋関数・#3911）。上限に届いて NG が残ったまま人間の回へ進んだとき、最初の人間の回の
 * 観点のコメントの冒頭に、残っている NG（最後の AI の回の NG）を書くために使う。
 * @param {Array<{body?:string, user?:object}>} comments
 * @returns {{endRound:(number|null), reachedLimit:boolean, remainingNg:Array<{id:string, note:string}>}}
 */
function aiReleaseSummary(comments) {
    const endRound = aiReleaseEndRound(comments);
    if (!endRound) return { endRound, reachedLimit: false, remainingNg: [] };
    const c = roundsOf(comments, REVIEW_RE).filter((x) => x.round === endRound).pop();
    const review = c && reviewSourceOf(c.comment.body) === 'ai' ? parseReleaseReview(c.comment.body) : null;
    const remainingNg = review ? review.results.filter((x) => x && x.verdict === 'ng')
        .map((x) => ({ id: String(x.id), note: String(x.note || '') })) : [];
    const last = aiReleaseLastRound(aiReleaseStartRound(comments));
    return { endRound, reachedLimit: endRound >= last && remainingNg.length > 0, remainingNg };
}

/**
 * autopilot が人間を待たずに確かめる round か（純粋関数・#3911）。AI の回は {@link aiReleaseEndRound} まで。
 * まだ終わっていなければ（null・省略）上限（最初の round から {@link AI_RELEASE_MAX_ROUNDS} 回）まで。
 * AI の回からやり直したとき（#3944）は、やり直しの最初の round（{@link aiReleaseStartRound}）から。
 * @param {number} round
 * @param {number|null} [endRound] {@link aiReleaseEndRound}
 * @param {number} [startRound] {@link aiReleaseStartRound}
 * @returns {boolean}
 */
function isAiReleaseRound(round, endRound = null, startRound = 1) {
    const start = Number.isInteger(startRound) && startRound >= 1 ? startRound : 1;
    const last = Number.isInteger(endRound) ? endRound : aiReleaseLastRound(start);
    return Number.isInteger(round) && round >= start && round <= last;
}

/**
 * 人間の回か（純粋関数・#3888・#3911）。AI の回が終わった次の round から。前の round の OK を引き継げるのはこの回だけ
 * （AI の回は全部を確かめ直してよい）。
 * @param {*} round
 * @param {number|null} [endRound] {@link aiReleaseEndRound}
 * @param {number} [startRound] {@link aiReleaseStartRound}
 * @returns {boolean}
 */
function isHumanReleaseRound(round, endRound = null, startRound = 1) {
    const start = Number.isInteger(startRound) && startRound >= 1 ? startRound : 1;
    const last = Number.isInteger(endRound) ? endRound : aiReleaseLastRound(start);
    // やり直しのあと（#3944）は、やり直しの AI の回が終わった次の round から。やり直す前の人間の回は数えない
    return Number.isInteger(round) && round >= 1 && round > last && round >= start;
}

/** 観点の本文の「- 関わるファイル: 」の行の中身（#6078）。無ければ空 */
function pointFiles(body) {
    const m = String(body || '').match(/^\s*[-*]\s*関わるファイル\s*[:：](.*)$/m);
    return m ? m[1].trim() : '';
}

/**
 * 引き継ぎの行を作る（純粋関数・#3888）。worker は手で書かずにこれで作る。
 * @param {number} fromRound 人間が OK と答えた round
 * @returns {string}
 */
function carryOverLine(fromRound, opts = {}) {
    return `- 引き継ぎ: round ${fromRound} で OK${opts && opts.resolved ? RESOLVED_CARRY_SUFFIX : ''}`;
}

/**
 * 引き継ぎの行が、人間が「解決済み・次から聞かない」にした観点か（純粋関数・#4564）。
 * worker は、前の round で人間が解決済みにした観点（{@link previousHumanAnswers} の `resolved`）に
 * `carryOverLine(R, {resolved:true})` を書く。確認ページはこの観点を「引き継ぎ・解決済み」の欄に畳む。
 * @param {string} body 観点の本文（行 1 つでもよい）
 * @returns {boolean}
 */
function isResolvedCarryOver(body) {
    return String(body || '').split('\n').some((line) => CARRY_OVER_LINE_RE.test(line) && line.includes(RESOLVED_CARRY_SUFFIX));
}

/**
 * 観点の本文の引き継ぎの行を読む（純粋関数・#3888）。無ければ null。
 * @param {string} body 観点の本文（行 1 つでもよい）
 * @returns {number|null} OK と答えた round
 */
function parseCarryOver(body) {
    for (const line of String(body || '').split('\n')) {
        const m = line.match(CARRY_OVER_LINE_RE);
        if (m) return Number(m[1]);
    }
    return null;
}

/**
 * 引き継いでよい行か（純粋関数・#3888）。人間の回で、それより前の人間の回の OK だけを引き継ぐ。
 * AI の回の OK は人間がまだ見ていないので引き継がない。
 * @param {number|null} fromRound {@link parseCarryOver}
 * @param {number|null} round いまの観点の round
 * @param {number|null} [endRound] {@link aiReleaseEndRound}
 * @param {number} [startRound] {@link aiReleaseStartRound}（やり直す前の人間の回の OK は、AI が確かめ直したので引き継がない・#3944）
 * @returns {boolean}
 */
function isValidCarryOver(fromRound, round, endRound = null, startRound = 1) {
    return isHumanReleaseRound(round, endRound, startRound) && isHumanReleaseRound(fromRound, endRound, startRound) && fromRound < round;
}

/**
 * 選んだ問いを観点の本文の行にする（純粋関数・#3418）。worker は観点ごとに {@link PERSONA_QUESTIONS} の key を 2〜4 つ選んで渡す。
 * @param {string[]} keys
 * @returns {{ok:boolean, lines?:string[], error?:string}}
 */
function personaQuestionLines(keys) {
    const list = Array.isArray(keys) ? keys : [];
    if (list.length < PERSONA_MIN_QUESTIONS || list.length > PERSONA_MAX_QUESTIONS) {
        return { ok: false, error: `choose ${PERSONA_MIN_QUESTIONS}-${PERSONA_MAX_QUESTIONS} questions` };
    }
    if (new Set(list).size !== list.length) return { ok: false, error: 'questions are duplicated' };
    const lines = [];
    for (const k of list) {
        const q = PERSONA_QUESTIONS.find((x) => x.key === k);
        if (!q) return { ok: false, error: `unknown question: ${String(k).slice(0, 40)}` };
        lines.push(`- 問い（${WHO_LABELS[q.who]}・${q.label}）: ${q.text}`);
    }
    return { ok: true, lines };
}

/**
 * 観点の本文からペルソナの問いの行を読む（純粋関数・#3418）。観点の名前が分からない行は読まない。
 * @param {string} body
 * @returns {Array<{who:'teacher'|'student', aspect:string, label:string, text:string}>}
 */
function parsePersonaQuestions(body) {
    const out = [];
    for (const line of String(body || '').split('\n')) {
        const m = line.match(PERSONA_LINE_RE);
        if (!m) continue;
        const label = m[2].replace(/\s+/g, '');
        const aspect = PERSONA_ASPECTS.find((a) => label === a.label || label.startsWith(`${a.label}・`));
        if (!aspect) continue;
        out.push({ who: m[1] === '先生' ? 'teacher' : 'student', aspect: aspect.key, label, text: m[3] });
    }
    return out;
}

/**
 * round が 2 以上の観点のうち、ペルソナの問いが 2〜4 つ付いていないものの番号（純粋関数・#3418）。
 * worker は観点のコメントを書く前にこれで確かめ、空になるまで直す。1 回目はいつも空。
 * @param {Array<{id:string, body:string}>} points {@link parseReleaseCheckPoints} の結果
 * @param {number} round
 * @returns {string[]}
 */
function missingPersonaQuestions(points, round) {
    if (!isPersonaRound(round)) return [];
    return (points || []).filter((p) => {
        const n = parsePersonaQuestions(p.body).length;
        return n < PERSONA_MIN_QUESTIONS || n > PERSONA_MAX_QUESTIONS;
    }).map((p) => p.id);
}

/**
 * 観点ごとの 3 つの観点の判定を検証する（内部用）。無ければ null（今までと同じ形）。
 * @param {*} v
 * @param {'ok'|'ng'} verdict
 * @returns {{value:(object|null), error?:string}}
 */
function normalizeAspects(v, verdict) {
    if (v == null) return { value: null };
    if (typeof v !== 'object' || Array.isArray(v)) return { value: null, error: 'results[].aspects must be an object' };
    const out = {};
    for (const [k, x] of Object.entries(v)) {
        if (!PERSONA_ASPECTS.some((a) => a.key === k)) return { value: null, error: 'results[].aspects has an unknown key' };
        if (!PERSONA_VERDICTS.includes(x)) return { value: null, error: `results[].aspects values must be ${PERSONA_VERDICTS.join('|')}` };
        out[k] = x;
    }
    if (verdict === 'ok' && Object.values(out).includes('ng')) return { value: null, error: 'results[].verdict must be ng when an aspect is ng' };
    return { value: Object.keys(out).length ? out : null };
}

/** NG になった観点の名前（{@link PERSONA_ASPECTS} の順） */
function ngAspectLabels(aspects) {
    if (!aspects || typeof aspects !== 'object') return [];
    return PERSONA_ASPECTS.filter((a) => aspects[a.key] === 'ng').map((a) => a.label);
}

/**
 * 観点のコメントからプレビューの URL を取る（純粋関数）。`**プレビュー**: <URL>` の行を先に見て、
 * 無ければ CI が貼るプレビューの URL の形（phases.js の extractPreviewUrl）で探す。
 * @param {string} body
 * @returns {string|null}
 */
function releasePreviewUrl(body) {
    const text = String(body || '');
    const m = text.match(/\*\*プレビュー\*\*\s*[:：]\s*<?(https?:\/\/[^\s<>)]+)/);
    if (m) return m[1];
    // 「**プレビュー**: まだありません / 無し」と書いた観点（#2485）では、本文のほかの URL を拾わない
    if (/\*\*プレビュー\*\*\s*[:：]\s*(?:まだ|無し|なし)/.test(text)) return null;
    return extractPreviewUrl([{ body: text }]);
}

/** プレビューが無い理由（epic-pr.js の previewStatus の state のうち ready でないもの・#3599） */
const VERIFY_BLOCKED_STATES = ['conflict', 'failed', 'no-ci', 'building', 'missing', 'no-pr', 'stale'];
/** @param {string} state @returns {string} 知らない state は `missing` にまとめる（目印の形を崩さない） */
function verifyBlockedState(state) { return VERIFY_BLOCKED_STATES.includes(state) ? state : 'missing'; }
/**
 * AI の回（verify）でプレビューが無くて 🙋 で返すときの理由の目印（#3599）。理由（preview-status の state）ごとに分け、
 * 同じ round・同じ理由では 1 回だけ書く。
 * @param {{round:number, state:string}} p
 * @returns {string}
 */
function releaseVerifyBlockedMarker({ round, state }) {
    return `<!-- autopilot-release-verify-blocked round=${round} state=${verifyBlockedState(state)} -->`;
}

/**
 * 人間がすれば先へ進むこと（内部用）。
 * @param {string} state
 * @param {{syncPr:(number|null), base:string, waitedMinutes:(number|null)}} p
 * @returns {string[]}
 */
function verifyBlockedNextSteps(state, { syncPr, base, waitedMinutes }) {
    switch (state) {
    case 'conflict':
        return syncPr
            ? [`#${syncPr}（${base} を topic に取りこむ PR）の競合を直して topic にマージする。`,
                'topic → develop の PR の CI が通り、プレビューができたら、このトラッカーの 🙋 を外す。']
            : [`${base} を topic に取りこむ PR はまだありません。autopilot が作るのを待つか、topic に ${base} を取りこむ。`,
                'topic → develop の PR の競合が消え、プレビューができたら、このトラッカーの 🙋 を外す。'];
    case 'failed':
        return ['topic → develop の PR の CI（preview-deploy）が落ちた理由を見て、直すか流し直す。',
            'プレビューができたら、このトラッカーの 🙋 を外す。'];
    case 'stale':
        return ['topic → develop の PR の head の commit でプレビューが作られていません（CI がプレビューを飛ばしました）。',
            'topic に空の commit を push するか、Actions の CI/CD を topic のブランチで Run workflow（preview_only）する。',
            'プレビューができたら、このトラッカーの 🙋 を外す。'];
    case 'no-ci':
    case 'no-pr':
        return ['topic → develop の PR があり、CI が動いているかを確かめる（無ければ PR を作る・CI を流し直す）。',
            'プレビューができたら、このトラッカーの 🙋 を外す。'];
    default: {
        const waited = Number.isInteger(waitedMinutes) && waitedMinutes > 0 ? `${waitedMinutes} 分待ってもできませんでした。` : '';
        return [`${waited}CI（preview-deploy）が終わるのを待つ。`,
            'プレビューができたら、このトラッカーの 🙋 を外す。'];
    }
    }
}

/**
 * AI の回（verify）でプレビューが無くて 🙋 で返すときに、トラッカーへ書く理由のコメント（純粋関数・#3599）。
 * 人間がトラッカーを見て、なぜ止まったのか・何をすれば先へ進むのかが分かるようにする。
 * @param {{round:number, state:string, text?:string, pr?:(number|null), syncPr?:(number|null), base?:string,
 *   waitedMinutes?:(number|null)}} p text は preview-status の text
 * @returns {string}
 */
function renderReleaseVerifyBlockedComment({ round, state, text, pr = null, syncPr = null, base = 'develop', waitedMinutes = null }) {
    const st = verifyBlockedState(state);
    const reason = sanitizeForSurface(String(text || previewStatusText({ state: st }, base)), 300);
    const lines = [
        releaseVerifyBlockedMarker({ round, state: st }),
        `## ⏸️ リリース確認（round ${round}）: プレビューが無いので、AI の確認を止めました`,
        '',
        `**理由**: ${reason}`,
        `**topic → ${base} の PR**: ${Number.isInteger(pr) && pr > 0 ? `#${pr}` : '無し'}`,
    ];
    if (st === 'conflict') {
        lines.push(`**${base} を topic に取りこむ PR**: ${Number.isInteger(syncPr) && syncPr > 0 ? `#${syncPr}` : 'まだありません'}`);
    }
    lines.push('', '**人間がすれば先へ進むこと**:');
    verifyBlockedNextSteps(st, { syncPr: Number.isInteger(syncPr) && syncPr > 0 ? syncPr : null, base, waitedMinutes })
        .forEach((s, i) => lines.push(`${i + 1}. ${s}`));
    lines.push('', '🙋 を外すと、AI がプレビューを確かめるところからやり直します。');
    return lines.join('\n');
}

/**
 * 理由のコメントを書くかの計画（純粋関数・#3599）。同じ round・同じ理由の autopilot の Bot のコメントがあれば書かない
 * （何度 🙋 で返しても重ねない）。目印は Bot が書いたものだけを信じる（#2900）。取り直したプレビューができていた
 * （state が `ready`）ときは書かない（`ready`。🙋 で返さずに確かめへ進む）。
 * @param {Array<{id?:(number|string), body?:string, user?:object}>} comments トラッカーの会話コメント
 * @param {{round:number, state:string}} p
 * @returns {{action:'post'}|{action:'ready'}|{action:'skip', id:(number|string|undefined)}}
 */
function planReleaseVerifyBlockedPost(comments, { round, state }) {
    if (state === 'ready') return { action: 'ready' };
    const marker = releaseVerifyBlockedMarker({ round, state });
    const found = (comments || []).find((c) => isAutopilotMarkerComment(c) && String(c.body || '').includes(marker));
    return found ? { action: 'skip', id: found.id } : { action: 'post' };
}

/**
 * 観点のコメントの `**プレビュー**:` の行（純粋関数・#2485）。プレビューができていなければ URL を書かず、
 * 理由を書く（人間に開けない URL を「確かめる場所」として渡さない）。
 * @param {{ready:boolean, state:string}|null} status epic-pr.js の previewStatus の結果
 * @param {string|null} url
 * @param {string} [base]
 * @returns {string}
 */
function releasePreviewLine(status, url, base = 'develop') {
    if (status && status.ready && url) return `**プレビュー**: ${url}`;
    return `**プレビュー**: まだありません — ${previewStatusText(status || { state: 'no-pr' }, base)}`;
}

/**
 * モニターのダイアログに見せるもの（純粋関数）。いちばん新しい round の観点のコメントと、その round の
 * 結果を送ってあるか。観点のコメントが無ければ check は null。
 * @param {Array<{id:(number|string), body?:string, user?:object}>} comments トラッカーの会話コメント
 * @returns {{check:({round:number, id:(number|string|null), body:string,
 *   points:Array<{id:string, title:string, body:string, carriedFrom:(number|null)}>, previewUrl:(string|null)}|null),
 *   reviewed:boolean, aiEndRound?:(number|null), aiStartRound?:number}} aiEndRound は {@link aiReleaseEndRound}、
 *   aiStartRound は {@link aiReleaseStartRound}（どちらも観点のコメントがあるときだけ）
 */
function releaseCheckView(comments) {
    const checks = roundsOf(comments, CHECK_RE);
    const round = maxRound(checks);
    if (!round) return { check: null, reviewed: false };
    const c = checks.filter((x) => x.round === round).pop().comment;
    const body = String(c.body || '');
    const reviewed = roundsOf(comments, REVIEW_RE).some((x) => x.round === round);
    const endRound = aiReleaseEndRound(comments);
    const startRound = aiReleaseStartRound(comments);
    // 引き継いだ観点（#3888）は、モニターの「確認の結果を書く」でも初めから OK にできるよう、正しい引き継ぎだけを carriedFrom に読む
    const points = parseReleaseCheckPoints(body).map((pt) => {
        const from = parseCarryOver(pt.body);
        return { ...pt, carriedFrom: isValidCarryOver(from, round, endRound, startRound) ? from : null };
    });
    return {
        check: { round, id: c.id == null ? null : c.id, body, points, previewUrl: releasePreviewUrl(body) },
        reviewed, aiEndRound: endRound, aiStartRound: startRound,
    };
}

/**
 * `POST /release-check/review` の body（と確認ページの答え・#2474）を検証する（純粋関数）。
 * body: `{issue, round, results:[{id:'R1', verdict:'ok'|'ng', note?, aspects?:{function|safety|usability: 'ok'|'ng'|'na'}, resolved?, unverified?, marks?}], comment?,
 *   decisions?:[{id:'D1', title?, choice:'recommended'|'alternative'|'comment', alternative?, note?}], shownDecisions?:string[], source?}`。
 * `marks` はモニターの確認の画面で絵に付けた印（release-marks.js・#6077）。［気になる］（ng）だけに付く。ほかの所から来たものは使わない。
 * `shownDecisions` はその回の確認ページに出ていた決定待ちの題（答えていないものも・#4569）。無ければ結果に `shownDecisions` を入れない。
 * 観点の結果・決定待ちの答え・全体のコメントのどれかは要る。別の案は案かメモ、コメントはメモが要る。
 * 確認ページの答えは閲覧者が書いた信用できない値なので、モニターと同じここで形を確かめてから使う。
 * @param {object} body
 * @returns {{ok:boolean, error?:string, issue?:number, round?:number,
 *   results?:Array<{id:string, verdict:'ok'|'ng', note:string, aspects?:object}>, comment?:string,
 *   decisions?:Array<{id:string, title:string, choice:string, alternative:string, note:string}>, shownDecisions?:string[],
 *   source?:string}}
 */
function normalizeReleaseReviewBody(body) {
    if (!body || typeof body !== 'object') return { ok: false, error: 'body must be an object' };
    const num = (v) => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v);
    const issue = num(body.issue);
    if (!Number.isInteger(issue) || issue <= 0) return { ok: false, error: 'issue (positive integer) required' };
    const round = num(body.round);
    if (!Number.isInteger(round) || round <= 0) return { ok: false, error: 'round (positive integer) required' };
    if (body.results != null && !Array.isArray(body.results)) return { ok: false, error: 'results must be an array' };
    const seen = new Set();
    const results = [];
    for (const r of body.results || []) {
        if (!r || typeof r.id !== 'string' || !/^R\d+$/.test(r.id)) return { ok: false, error: 'results[].id must be like R1' };
        if (seen.has(r.id)) return { ok: false, error: `results[].id ${r.id} is duplicated` };
        seen.add(r.id);
        if (r.verdict !== 'ok' && r.verdict !== 'ng') return { ok: false, error: 'results[].verdict must be ok or ng' };
        if (r.note != null && typeof r.note !== 'string') return { ok: false, error: 'results[].note must be a string' };
        const note = String(r.note || '').replace(/\r\n?/g, '\n').trim();
        if (note.length > MAX_RELEASE_NOTE) return { ok: false, error: `results[].note is too long (max ${MAX_RELEASE_NOTE})` };
        // 2 回目からの確認ページは、観点ごとに 3 つの観点（機能性・安全性・操作性）でも判定する（#3418）
        const aspects = normalizeAspects(r.aspects, r.verdict);
        if (aspects.error) return { ok: false, error: aspects.error };
        // 人間が「解決済み・次から聞かない」にした観点（#4564）。OK の観点だけに付けられる
        if (r.resolved != null && typeof r.resolved !== 'boolean') return { ok: false, error: 'results[].resolved must be a boolean' };
        if (r.resolved && r.verdict !== 'ok') return { ok: false, error: 'results[].resolved needs verdict ok' };
        // 人間が「今回は確かめない」にした観点（本物のアカウントが要るものなど）。リリースは止めないので verdict は ok のまま、
        // 印で OK と分けて記録する（リリースのあとに不具合が出たとき、疑う所が分かるように）
        if (r.unverified != null && typeof r.unverified !== 'boolean') return { ok: false, error: 'results[].unverified must be a boolean' };
        if (r.unverified && (r.verdict !== 'ok' || r.resolved)) return { ok: false, error: 'results[].unverified needs verdict ok and not resolved' };
        const out = aspects.value ? { id: r.id, verdict: r.verdict, note, aspects: aspects.value } : { id: r.id, verdict: r.verdict, note };
        if (r.resolved) out.resolved = true;
        if (r.unverified) out.unverified = true;
        // 前の版で書いた言葉（D37）。AI が、どの版を見て書いたかを読めるように残す
        if (r.wordsFrom != null && !shortVersion(r.wordsFrom)) return { ok: false, error: 'results[].wordsFrom must be a commit' };
        if (r.wordsFrom && note) out.wordsFrom = shortVersion(r.wordsFrom);
        const marks = (body.source || 'monitor') === 'monitor' ? cleanMarks(r.marks) : [];
        if (!marks) return { ok: false, error: 'results[].marks is malformed' };
        if (marks.length && r.verdict !== 'ng') return { ok: false, error: 'results[].marks needs verdict ng' };
        if (marks.length) out.marks = marks;
        results.push(out);
    }
    if (results.reduce((n, r) => n + (r.marks ? r.marks.length : 0), 0) > MARKS_MAX) return { ok: false, error: `too many marks (max ${MARKS_MAX})` };
    if (body.comment != null && typeof body.comment !== 'string') return { ok: false, error: 'comment must be a string' };
    const comment = String(body.comment || '').replace(/\r\n?/g, '\n').trim();
    if (comment.length > MAX_RELEASE_COMMENT) return { ok: false, error: `comment is too long (max ${MAX_RELEASE_COMMENT})` };
    const d = normalizeDecisionAnswers(body.decisions);
    if (d.error) return { ok: false, error: d.error };
    const shown = normalizeShownDecisions(body.shownDecisions);
    if (shown.error) return { ok: false, error: shown.error };
    const source = body.source == null ? 'monitor' : body.source;
    if (!REVIEW_SOURCES.includes(source)) return { ok: false, error: `source must be one of ${REVIEW_SOURCES.join('|')}` };
    if (!results.length && !comment && !d.list.length) return { ok: false, error: 'results, decisions or comment required' };
    const out = { ok: true, issue, round, results, comment, decisions: d.list, source };
    if (shown.list) out.shownDecisions = shown.list;
    // 答えた人が見ていた版（#6078）。前からあるページ・ダイアログは持たない
    if (body.version != null && !shortVersion(body.version)) return { ok: false, error: 'version must be a commit' };
    if (body.version) out.version = shortVersion(body.version);
    return out;
}

/** 決定待ちの題を比べる形にする（空白の違いを同じに見る・#4564 / #4569） */
function normalizeDecisionTitle(t) {
    return String(t || '').replace(/\s+/g, ' ').trim();
}

/**
 * その回の確認ページに出ていた決定待ちの題の一覧を検証する（内部用・#4569）。無ければ null（古い答え・モニターの答え。
 * 次の round は今までどおり「答えの無いもの = 新しい」で扱う）。空白をそろえ、空と重なりを除く。
 * 一覧は「🆕 新しい」の札にだけ使う付けたしなので、長さでは答えを断らない（決定待ちの題には上限が無く、長い題が 1 つあるだけで
 * 人間の答え全体が書かれなくなるため）。長すぎる題・数や字数の上限を超えた分は一覧に入れない（その決定待ちは次の round で
 * 今までどおり「新しい」になるだけ）。型が違うもの（ページの外で作った値）だけを断る。
 * @param {*} list
 * @returns {{list:(string[]|null), error?:string}}
 */
function normalizeShownDecisions(list) {
    if (list == null) return { list: null };
    if (!Array.isArray(list)) return { list: null, error: 'shownDecisions must be an array' };
    const out = [];
    let chars = 0;
    for (const t of list) {
        if (typeof t !== 'string') return { list: null, error: 'shownDecisions[] must be a string' };
        if (out.length >= MAX_SHOWN_DECISIONS) continue;
        const title = normalizeDecisionTitle(t);
        if (!title || title.length > MAX_DECISION_TITLE || out.includes(title)) continue;
        if (chars + title.length > MAX_SHOWN_DECISIONS_CHARS) continue;
        chars += title.length;
        out.push(title);
    }
    return { list: out };
}

/** 文字列の項目を整える（内部用）。型が違えば null */
function cleanText(v, max) {
    if (v == null) return '';
    if (typeof v !== 'string') return null;
    const t = v.replace(/\r\n?/g, '\n').trim();
    return t.length > max ? null : t;
}

/**
 * 決定待ちの答えを検証する（内部用・{@link normalizeReleaseReviewBody}）。
 * @param {*} list
 * @returns {{list:object[], error?:string}}
 */
function normalizeDecisionAnswers(list) {
    if (list == null) return { list: [] };
    if (!Array.isArray(list)) return { list: [], error: 'decisions must be an array' };
    const seen = new Set();
    const out = [];
    for (const a of list) {
        if (!a || typeof a.id !== 'string' || !/^D\d+$/.test(a.id)) return { list: [], error: 'decisions[].id must be like D1' };
        if (seen.has(a.id)) return { list: [], error: `decisions[].id ${a.id} is duplicated` };
        seen.add(a.id);
        if (!DECISION_CHOICES.includes(a.choice)) return { list: [], error: `decisions[].choice must be one of ${DECISION_CHOICES.join('|')}` };
        const title = cleanText(a.title, MAX_DECISION_TITLE);
        const alternative = cleanText(a.alternative, MAX_DECISION_ALT);
        const note = cleanText(a.note, MAX_RELEASE_NOTE);
        if (title === null || alternative === null || note === null) return { list: [], error: `decisions[] ${a.id} has a bad or too long text` };
        if (a.choice === 'alternative' && !alternative && !note) return { list: [], error: `decisions[] ${a.id}: alternative or note required` };
        if (a.choice === 'comment' && !note) return { list: [], error: `decisions[] ${a.id}: note required` };
        out.push({ id: a.id, title, choice: a.choice, alternative: a.choice === 'alternative' ? alternative : '', note });
    }
    return { list: out };
}

/** HTML コメントの中に JSON を埋めても閉じないように `--` を崩す（JSON としては同じ値に戻る） */
function encodeData(obj) {
    return JSON.stringify(obj).replace(/-/g, '\\u002d').replace(/>/g, '\\u003e');
}

/**
 * 確認の結果のコメント（daemon が Bot で書く・純粋関数）。人間向けの本文と、機械向けのデータを両方持つ。
 * 決定待ちの答え（#2474）はデータに入れ、無いときは今までと同じ形にする（古いコメントと同じに読める）。
 * 目印は頭の 2 行だけ。人間向けの本文は {@link escapeMarkers} を通し、言葉の中の目印で段が変わらないようにする（#6106）。
 * @param {{round:number, results:object[], comment:string, login?:(string|null), decisions?:object[], source?:string,
 *   shownDecisions?:(string[]|null)}} p
 * @returns {string}
 */
function renderReleaseReviewComment({ round, results, comment, login, decisions, source, shownDecisions, version }) {
    const who = login ? '`@' + String(login).replace(/^@/, '') + '`' : '人間';
    const ng = (results || []).filter((r) => r.verdict === 'ng').length;
    const unverified = (results || []).filter((r) => r.unverified).length;
    const ok = (results || []).length - ng - unverified;
    const ds = decisions || [];
    const data = { round, results: results || [], comment: comment || '' };
    if (ds.length) data.decisions = ds;
    // その回の確認ページに出ていた決定待ちの題（#4569）。人間向けの本文には出さない（次の round の「🆕 新しい」の札にだけ使う）
    if (Array.isArray(shownDecisions)) data.shownDecisions = shownDecisions;
    if (source === 'page' || source === 'ai') data.source = source;
    if (source !== 'ai') data.reply = 1; // AI の返事を待つ答え（#6079）。印の無い前の答えは待たない
    if (shortVersion(version)) data.version = shortVersion(version);
    const from = source === 'page' ? '📄 確認ページから' : source === 'ai' ? '🤖' : '🖥️ モニターから';
    const lines = [
        releaseReviewMarker(round),
        `<!-- autopilot-release-review-data ${encodeData(data)} -->`,
        source === 'ai' ? `${from} AI（autopilot）がプレビューで確かめたリリース確認の結果（round ${round}・人間はまだ見ていません）`
            : `${from} ${who} のリリース確認の結果（round ${round}・autopilot が代わりに投稿しています）`,
        '',
        `OK **${ok}** / NG **${ng}**${unverified ? ` / 確かめていない **${unverified}**` : ''}` + (ds.length ? ` ・決定待ち **${ds.length}**（推奨でよい ${ds.filter((x) => x.choice === 'recommended').length}）` : '')
            + (data.version ? ` ・見た版: \`${data.version}\`` : ''),
        '',
    ];
    for (const r of results || []) {
        const mark = { ok: '✅', ng: '❌', na: '—' };
        const as = r.aspects ? PERSONA_ASPECTS.filter((a) => r.aspects[a.key]).map((a) => `${a.label} ${mark[r.aspects[a.key]] || ''}`) : [];
        lines.push(`- **${r.id}**: ${r.verdict === 'ng' ? '❌ NG' : r.unverified ? '⏭️ 今回は確かめない（リリースは止めない）' : '✅ OK'}${as.length ? `（${as.join('・')}）` : ''}`
            + (r.resolved ? ' 🗂 解決済み（次から聞かない）' : ''));
        if (r.note) for (const l of r.note.split('\n')) lines.push(`  > ${l}`);
        if (r.note && r.wordsFrom) lines.push(`  - この言葉は、${r.wordsFrom} の版で書いたもの`);
        for (const l of marksLines(r.marks)) lines.push(`  - ${l}`);
    }
    if (ds.length) {
        const label = { recommended: '👍 推奨でよい', alternative: '🔀 別の案', comment: '💬 コメント' };
        lines.push('', '**決定待ち**', '');
        for (const x of ds) {
            lines.push(`- **${x.id}**${x.title ? ` ${x.title.replace(/\s+/g, ' ')}` : ''}: ${label[x.choice] || x.choice}`);
            if (x.alternative) for (const l of x.alternative.split('\n')) lines.push(`  > 案: ${l}`);
            if (x.note) for (const l of x.note.split('\n')) lines.push(`  > ${l}`);
        }
    }
    if (comment) {
        lines.push('', '**全体のコメント**', '');
        for (const l of comment.split('\n')) lines.push(`> ${l}`);
    }
    return [...lines.slice(0, 2), ...lines.slice(2).map(escapeMarkers)].join('\n');
}

/**
 * 確認の結果のコメントを読み戻す（純粋関数）。{@link renderReleaseReviewComment} の逆。
 * @param {string} body
 * @returns {{round:number, results:object[], comment:string, decisions?:object[], source?:string, shownDecisions?:string[]}|null}
 *   shownDecisions は一覧を書いた答えのときだけ（#4569）。decisions は答えが
 *   あったときだけ。source は確認ページ（`page`）か AI の回（`ai`）のときだけ
 */
function parseReleaseReview(body) {
    const s = String(body || '');
    const rm = s.match(REVIEW_RE);
    const dm = s.match(REVIEW_DATA_RE);
    if (!rm || !dm) return null;
    try {
        const d = JSON.parse(dm[1]);
        const out = { round: Number(rm[1]), results: Array.isArray(d.results) ? d.results : [], comment: String(d.comment || '') };
        if (Array.isArray(d.decisions) && d.decisions.length) out.decisions = d.decisions;
        if (Array.isArray(d.shownDecisions)) out.shownDecisions = d.shownDecisions.filter((t) => typeof t === 'string');
        if (d.source === 'page' || d.source === 'ai') out.source = d.source;
        if (d.reply === 1) out.reply = true;
        if (shortVersion(d.version)) out.version = shortVersion(d.version);
        return out;
    } catch (e) {
        return null;
    }
}

/**
 * 前の人間の回の答え（純粋関数・#4564）。いまの round より前の人間の回（{@link isHumanReleaseRound}）の、人間の結果
 * （モニター・確認ページ。AI の回の結果は入れない）を round の順に読む。同じ round に結果が 2 つあれば新しいほう。
 * - `decisions`: 決定待ちの番号ごとの、いちばん新しい答え（確認ページの初めの値にする・{@link draftReleasePageData}）
 * - `points`: 観点ごとの答え（題はその round の観点のコメントから）。worker は観点の本文を書く前に、`note` で決まった小問を読む
 * - `shownDecisions`: いちばん新しい人間の回の確認ページに出ていた決定待ちの題（#4569。答えていないものも入る）。
 *   一覧の無い答え（古い答え・モニター）なら null。確認ページの「🆕 新しい」の札は、ここに無い題だけに付ける
 * - `resolved`: 人間が「解決済み・次から聞かない」にした観点（観点の題ごとに、いちばん新しい人間の答えで決める。
 *   あとの round で解決済みを外したものは入れない）。次の round では {@link carryOverLine} の `resolved` で引き継ぐ
 * @param {Array<object>} comments トラッカーの会話コメント
 * @param {number} round いまの round
 * @returns {{rounds:number[], lastRound:(number|null),
 *   points:Array<{round:number, id:string, title:string, verdict:string, note:string, resolved:boolean, unverified?:true}>,
 *   decisions:Object<string, {round:number, title:string, choice:string, alternative:string, note:string}>,
 *   resolved:Array<{round:number, id:string, title:string, note:string}>, shownDecisions:(string[]|null)}}
 */
function previousHumanAnswers(comments, round) {
    const endRound = aiReleaseEndRound(comments);
    const startRound = aiReleaseStartRound(comments);
    const checks = roundsOf(comments, CHECK_RE);
    const byRound = new Map();
    for (const x of roundsOf(comments, REVIEW_RE)) {
        if (!(x.round < round) || !isHumanReleaseRound(x.round, endRound, startRound)) continue;
        if (reviewSourceOf(x.comment.body) === 'ai') continue;
        const review = parseReleaseReview(x.comment.body);
        if (review) byRound.set(x.round, { ...review, at: Date.parse(x.comment.createdAt || x.comment.created_at || '') || null });
    }
    const rounds = [...byRound.keys()].sort((a, b) => a - b);
    const lastRound = rounds.length ? rounds[rounds.length - 1] : null;
    // いちばん新しい人間の回の確認ページに出ていた決定待ちの題（#4569）。一覧の無い答え（古い答え・モニター）なら null
    const lastShown = lastRound != null ? byRound.get(lastRound).shownDecisions : null;
    const shownDecisions = Array.isArray(lastShown) ? [...new Set(lastShown.map(normalizeDecisionTitle).filter(Boolean))] : null;
    const out = { rounds, lastRound, points: [], decisions: {}, resolved: [], shownDecisions };
    for (const r of rounds) {
        const review = byRound.get(r);
        const c = checks.filter((x) => x.round === r).pop();
        const asked = new Map(c ? parseReleaseCheckPoints(c.comment.body).map((p) => [p.id, p]) : []);
        for (const x of review.results) {
            if (!x || typeof x.id !== 'string') continue;
            const p = { round: r, id: x.id, title: (asked.get(x.id) || {}).title || '', verdict: String(x.verdict || ''), note: String(x.note || ''),
                resolved: x.resolved === true && x.verdict === 'ok' };
            // 「今回は確かめない」の観点。OK ではないので、次の round に引き継がない（指示書の 1.）
            if (x.unverified === true) p.unverified = true;
            // 引き継ぐかを、変えたファイルで決めるための材料（release-version.js の carryPlan・#6078）
            if (review.version) p.version = review.version;
            if (review.at) p.at = review.at; // 直す前の絵を、答えたときまでに撮ったものから選ぶため（#6079）
            const files = pointFiles((asked.get(x.id) || {}).body);
            if (files) p.files = files;
            out.points.push(p);
        }
        for (const d of review.decisions || []) {
            if (!d || typeof d.id !== 'string' || !/^D\d+$/.test(d.id) || !DECISION_CHOICES.includes(d.choice)) continue;
            out.decisions[d.id] = { round: r, title: String(d.title || ''), choice: d.choice,
                alternative: String(d.alternative || ''), note: String(d.note || '') };
        }
    }
    // 解決済みは、観点ごと（題で見る。題が無ければ番号）にいちばん新しい人間の答えで決める。
    // あとの round で人間が「解決済み」を外したら、前の round の解決済みを残さない
    const latest = new Map();
    for (const p of out.points) latest.set(p.title ? `t:${p.title.replace(/\s+/g, ' ').trim()}` : `r${p.round}:${p.id}`, p);
    for (const p of latest.values()) if (p.resolved) out.resolved.push({ round: p.round, id: p.id, title: p.title, note: p.note });
    out.resolved.sort((a, b) => a.round - b.round || Number(a.id.slice(1)) - Number(b.id.slice(1)));
    return out;
}

/** 観点の本文で人間に判断を求める言い方（{@link carryOverProblems}） */
const ASK_AGAIN_RE = /(決めて|選んで|答えて)(ください|ほしい)|人間の判断\s*[:：]/;

/**
 * 観点のコメントを書く前の検査（純粋関数・#4564）。前の人間の回で決まったことを、次の round で聞き直していないかを見る。
 * - `resolvedNotCarried`: 人間が「解決済み・次から聞かない」にした観点（題が同じもの）に、引き継ぎの行が無い
 * - `reaskedDecisions`: 前の人間の回で答えた決定待ち（D<n>）を、引き継いでいない観点の行で、判断を求める言い方で聞いている
 * worker は観点のコメントを書く前にこれで確かめ、どちらも空になるまで直す（決まったことは `- 決まったこと:` の行で短く書く）。
 * @param {Array<{id:string, title:string, body:string}>} points {@link parseReleaseCheckPoints} の結果
 * @param {({resolved?:object[], decisions?:object}|null)} prev {@link previousHumanAnswers}
 * @returns {{resolvedNotCarried:Array<{id:string, title:string, round:number}>,
 *   reaskedDecisions:Array<{id:string, decision:string, round:number}>}}
 */
function carryOverProblems(points, prev) {
    const out = { resolvedNotCarried: [], reaskedDecisions: [] };
    if (!prev) return out;
    const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
    const resolved = new Map((prev.resolved || []).map((r) => [norm(r.title), r]));
    for (const p of points || []) {
        const carried = parseCarryOver(p.body) != null;
        const r = resolved.get(norm(p.title));
        if (r && norm(p.title) && !carried) out.resolvedNotCarried.push({ id: p.id, title: p.title, round: r.round });
        if (carried) continue;
        for (const line of String(p.body || '').split('\n')) {
            if (!ASK_AGAIN_RE.test(line)) continue;
            for (const m of line.matchAll(/\bD(\d+)\b/g)) {
                const a = prev.decisions && prev.decisions[`D${m[1]}`];
                if (a) out.reaskedDecisions.push({ id: p.id, decision: `D${m[1]}`, round: a.round });
            }
        }
    }
    return out;
}

/**
 * 観点の中の相談に、AI の評価がそろっているかの検査（純粋関数・#5319）。前の人間の回から引き継いだ観点は、もう聞かないので見ない。
 * {@link releaseCheckView} の観点は、正しい引き継ぎだけを読んだ `carriedFrom` で見分ける（引き継ぎの行を足すだけで評価を飛ばせないように）。
 * worker は観点のコメントを書く前に `bin/consult-check --points` で確かめる。確認ページの下書きを作る道具も、空でなければ止まる。
 * @param {Array<{id:string, title:string, body:string, carriedFrom?:(number|null)}>} points {@link parseReleaseCheckPoints} か {@link releaseCheckView} の結果
 * @returns {string[]} 足りないこと。空なら出してよい
 */
function consultationProblems(points) {
    return pointConsultationProblems((points || [])
        .filter((p) => (p.carriedFrom === undefined ? parseCarryOver(p.body) : p.carriedFrom) == null));
}

/**
 * 結果のコメントを書くか（純粋関数）。押し直し（🙋 を外すのに失敗したなど）で、同じ round の結果を
 * 二重に書かない。
 * @param {Array<object>} comments トラッカーの会話コメント
 * @param {number} round
 * @returns {{action:'post'|'skip', existingId?:(number|string)}}
 */
function planReleaseReviewPost(comments, round) {
    const same = roundsOf(comments, REVIEW_RE).find((x) => x.round === round);
    return same ? { action: 'skip', existingId: same.comment.id } : { action: 'post' };
}

/**
 * 結果を受ける段の計画（純粋関数）。NG の観点ごとに sub-issue を作る。全体のコメントは、直してほしい
 * ことか（sub-issue にするか）をプロンプトが読んで決める（`comment` で渡す）。既にその目印の sub-issue が
 * あれば作らない（冪等）。
 *
 * PR のレビュー・コメント（`prFeedback`・{@link selectPrFeedback} が選んだまだ受けていないもの）は、直してほしい
 * ことか、どうまとめて sub-issue にするかをプロンプトが読んで決める。ここでは目印を添えて返すだけ。
 *
 * 決定待ちの答え（確認ページ・#2474）で「推奨でよい」以外のものも、直しが要るかをプロンプトが読んで決める
 * （`decisions`。point は `D1` など。`made` はもうその目印の sub-issue があるか）。
 *
 * OK にメモのある観点（`later`・#3905）は「OK・気になる点は後回しの Issue にする」（スキルの `Rn: ok (a)`）の候補。
 * 後で直してほしいことかをプロンプトが読んで決め、そうなら「<EPIC> のフォローアップ」の EPIC の子にする
 * （`bin/epic-followup add`）。この EPIC の確認は止めないので `allOk` には数えない。AI の回の答え（`source:"ai"`）と
 * 前の round からの引き継ぎのメモは観察の記録なので入れない。目印は NG と同じ形（観点ごとに OK か NG のどちらか）で、
 * `existingBodies` にフォローアップの EPIC の子の本文も入れれば `made` が分かる。
 * @param {{epic:number, round:number, review:({results:object[], comment:string, decisions?:object[]}|null), points?:object[],
 *   existingBodies?:string[], prFeedback?:object[]}} p existingBodies は EPIC の sub-issue の本文
 * @returns {{allOk:boolean, create:Array<{point:string, title:string, note:string, marks?:object[], ngAspects:string[], marker:string}>,
 *   existing:string[], comment:string, commentDone:boolean, prFeedback:object[],
 *   later:Array<{point:string, title:string, note:string, marker:string, made:boolean}>,
 *   decisions:Array<{point:string, title:string, choice:string, alternative:string, note:string, marker:string, made:boolean}>}}
 *   unverified は人間が「今回は確かめない」にした観点（結果のコメントに書く。リリースは止めない）。commentDone は全体のコメントから作った sub-issue（point=C）があるか
 */
function planReleaseResult({ epic, round, review, points, existingBodies, prFeedback }) {
    const made = new Set();
    for (const b of existingBodies || []) {
        for (const m of String(b || '').matchAll(NG_RE)) {
            if (Number(m[1]) === epic && Number(m[2]) === round) made.add(m[3]);
        }
    }
    const titleOf = {};
    for (const p of points || []) titleOf[p.id] = p.title;
    const create = [];
    const existing = [];
    for (const r of (review && review.results) || []) {
        if (r.verdict !== 'ng') continue;
        if (made.has(r.id)) { existing.push(r.id); continue; }
        create.push({ point: r.id, title: titleOf[r.id] || r.id, note: r.note || '', ...(r.marks ? { marks: r.marks } : {}), ngAspects: ngAspectLabels(r.aspects),
            marker: releaseNgMarker({ epic, round, point: r.id }) });
    }
    const comment = String((review && review.comment) || '');
    const ngCount = create.length + existing.length;
    const pr = (prFeedback || []).map((f) => ({ ...f, marker: releasePrMarker({ epic, ref: f.ref }) }));
    const decisions = ((review && review.decisions) || []).filter((d) => d && d.choice !== 'recommended').map((d) => ({
        point: d.id, title: d.title || d.id, choice: d.choice, alternative: d.alternative || '', note: d.note || '',
        marker: releaseNgMarker({ epic, round, point: d.id }), made: made.has(d.id),
    }));
    const later = [];
    if (review && review.source !== 'ai') {
        for (const r of review.results || []) {
            const note = String((r && r.note) || '').trim();
            if (!r || r.verdict !== 'ok' || r.unverified || !note || CARRY_NOTE_RE.test(note)) continue;
            later.push({ point: r.id, title: titleOf[r.id] || r.id, note,
                marker: releaseNgMarker({ epic, round, point: r.id }), made: made.has(r.id) });
        }
    }
    const unverified = ((review && review.results) || []).filter((r) => r && r.unverified)
        .map((r) => ({ point: r.id, title: titleOf[r.id] || r.id, note: r.note || '' }));
    return {
        allOk: ngCount === 0 && !comment && !pr.length && !decisions.length,
        create, existing, comment, commentDone: made.has('C'), prFeedback: pr, decisions, later, unverified,
    };
}

/** 2 案のときの別案のブランチ（`epic-flow.js` の `altBranchName`。`topic/<stem>-alt-<N>`）。EPIC の topic には選ばない */
const ALT_BRANCH_RE = /-alt-\d+$/;

/**
 * topic の無い EPIC に作る topic ブランチの名前（純粋関数・#3003）。
 * 題の Conventional Commits の範囲（`feat(dncl): ...` の `dncl`）を短い名前にし、`topic/<範囲>-<EPIC>` にする
 * （`topic/japanese-mode-1731` などの既存の形）。範囲が無ければ `topic/epic-<EPIC>`。
 * 範囲が `autopilot` だと `topic/autopilot-<EPIC>` が子の head（`topic/autopilot-<N>`・{@link issueFromHeadBranch}）と
 * 同じ形になり、EPIC の番号の Issue の PR と取り違えるので、そのときは `-epic-` をはさむ。
 * @param {number} epic
 * @param {string} title EPIC の題
 * @returns {string}
 */
function releaseTopicBranchName(epic, title) {
    const m = String(title || '').match(/^\s*[a-z]+\(([^)]*)\)/i);
    const scope = m ? m[1].split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) : '';
    if (!scope) return `topic/epic-${epic}`;
    const name = `topic/${scope}-${epic}`;
    return issueFromHeadBranch(name) == null ? name : `topic/${scope}-epic-${epic}`;
}

/**
 * リリース確認の NG から直しの sub-issue を作るときの topic ブランチ（純粋関数・#3003）。
 * - `existing`: EPIC の sub-issue の本文の行頭の `autopilot-base: topic/...`（いちばん多いもの。daemon の
 *   `epicTopicBranch` と同じ選び方）。
 * - `remote`: 子に無いが、作る名前のブランチがもうリモートにある（前の実行が sub-issue を作る前に止まった）。作らずに使う。
 * - `create`: どちらも無い（子が develop へ直接入った EPIC）。`from`（develop）から作る。I/O（push）は worker が行う。
 * @param {{epic:number, title?:string, existingBodies?:string[], remoteBranches?:string[], base?:string}} p
 *   remoteBranches は `git ls-remote --heads origin 'topic/*'` のブランチ名（`refs/heads/` 付きでもよい）
 * @returns {{action:'existing'|'remote'|'create', topic:string, from:(string|null)}}
 */
function releaseTopicPlan({ epic, title, existingBodies, remoteBranches, base = 'develop' }) {
    const count = new Map();
    for (const b of existingBodies || []) {
        const t = parseBaseBranch(String(b || ''));
        if (typeof t === 'string' && /^topic\//.test(t) && !ALT_BRANCH_RE.test(t)) count.set(t, (count.get(t) || 0) + 1);
    }
    let best = null;
    for (const [t, n] of count) if (!best || n > count.get(best)) best = t;
    if (best) return { action: 'existing', topic: best, from: null };
    const topic = releaseTopicBranchName(epic, title);
    const remote = new Set((remoteBranches || []).map((r) => String(r || '').trim().replace(/^refs\/heads\//, '')));
    if (remote.has(topic)) return { action: 'remote', topic, from: null };
    return { action: 'create', topic, from: base };
}

/**
 * decompose が EPIC の子を集める topic ブランチ（純粋関数）。EPIC の子は**いつも** topic 宛てにする
 * （人間の確認を EPIC ごとに 1 回にまとめる・`.claude/rules/topic-branches.md`）。
 * 以前は EPIC の本文に `autopilot-base:` があるときだけ子へ書き写し、無ければ worker の判断まかせだったので、
 * 子が develop 宛てになり、人間が sub-issue ごとに develop へのマージを頼まれた EPIC があった。
 * - `inherit`: EPIC の本文の行頭に `autopilot-base: topic/...` がある（親の EPIC の topic を継ぐ子の EPIC）。そのまま使う。
 * - それ以外は {@link releaseTopicPlan} と同じ（`existing` = 子の本文にある・`remote` = リモートにある・`create` = develop から作る）。
 * @param {{epic:number, title?:string, epicBody?:string, existingBodies?:string[], remoteBranches?:string[], base?:string}} p
 * @returns {{action:'inherit'|'existing'|'remote'|'create', topic:string, from:(string|null)}}
 */
function decomposeTopicPlan({ epic, title, epicBody, existingBodies, remoteBranches, base = 'develop' }) {
    const own = parseBaseBranch(String(epicBody || ''));
    if (typeof own === 'string' && /^topic\//.test(own) && !ALT_BRANCH_RE.test(own)) {
        return { action: 'inherit', topic: own, from: null };
    }
    return releaseTopicPlan({ epic, title, existingBodies, remoteBranches, base });
}

/** ラベルの配列（名前の文字列か `{name}`）を名前の配列にする */
function labelNames(labels) {
    return (Array.isArray(labels) ? labels : []).map((l) => (typeof l === 'string' ? l : l && l.name)).filter(Boolean);
}

/**
 * EPIC の子のうち、topic 宛てになっていないもの（純粋関数）。decompose が sub-issue を作ったあとの確かめに使う。
 * 🧱 infra（develop へ先に出す）と 🚀 after-release（develop に出してからする作業）の子は develop 宛てが正しいので数えない。
 * 閉じた子も数えない（もう直せない）。sub-issue を持つ子（分解済みの子の EPIC）も数えない（その子が topic 宛てなら足りる）。
 * @param {{topic:string, children:Array<{number:number, body?:string, labels?:Array, state?:string, subIssues?:number}>}} p
 * @returns {number[]} 本文の行頭の `autopilot-base:` が `topic` でない子の番号
 */
function childrenMissingTopicBase({ topic, children }) {
    const out = [];
    for (const c of children || []) {
        if (!c || /^closed$/i.test(String(c.state || '')) || Number(c.subIssues) > 0) continue;
        const names = labelNames(c.labels);
        if (names.includes(INFRA_LABEL) || names.includes(AFTER_RELEASE_LABEL)) continue;
        if (parseBaseBranch(String(c.body || '')) !== topic) out.push(c.number);
    }
    return out;
}

/** 人間のもの（bot でない・user がある）か。PR の REST はいつも user を返す */
function isHuman(user) { return Boolean(user) && !isBotish(user); }

/**
 * 受けた PR のレビュー・コメントの ref を集める（純粋関数）。EPIC の sub-issue の本文の目印と、
 * トラッカーの bot のコメントの「直すことが無かった」目印から。時刻や状態ファイルを使わない（I5）。
 * @param {{epic:number, existingBodies?:string[], comments?:object[]}} p comments はトラッカーの会話コメント
 * @returns {Set<string>}
 */
function handledPrFeedbackRefs({ epic, existingBodies, comments }) {
    const out = new Set();
    for (const b of existingBodies || []) {
        for (const m of String(b || '').matchAll(PR_RE)) if (Number(m[1]) === epic) out.add(m[2]);
    }
    for (const c of comments || []) {
        if (!isAutopilotMarkerComment(c)) continue;
        for (const m of String(c.body || '').matchAll(PR_SEEN_RE)) {
            for (const r of m[1].split(',')) if (r) out.add(r);
        }
    }
    return out;
}

/**
 * topic → develop の PR の、人間のレビュー・行コメント・PR のコメントのうち、まだ受けていないものを選ぶ（純粋関数）。
 * - レビュー（`/pulls/N/reviews`）: 本文のあるもの。下書き（PENDING）と取り下げたもの（DISMISSED）は除く。
 *   本文の無い承認は直してほしいことではない
 * - 行コメント（`/pulls/N/comments`）と PR のコメント（`/issues/N/comments`）: 本文のあるもの
 * - Bot のもの（autopilot のまとめ・CI のプレビューのコメントなど）は読まない
 * - 書きこみの権限が無い人（外部の人・権限が分からない人）のものは読まない（直しの sub-issue にしない・#2900）
 * @param {{reviews?:object[], reviewComments?:object[], issueComments?:object[], handled?:Set<string>,
 *   permissions?:(Object<string,string>|Map<string,string>)}} p GitHub REST の形。permissions は login → リポジトリの権限
 * @returns {Array<{ref:string, kind:'review'|'review-comment'|'comment', author:string, body:string,
 *   state:(string|null), path:(string|null), line:(number|null), url:(string|null)}>}
 */
function selectPrFeedback({ reviews, reviewComments, issueComments, handled, permissions }) {
    return prFeedbackCandidates({ reviews, reviewComments, issueComments, handled })
        .filter((f) => isTrustedAuthor(f.user, permissions))
        .map(({ user, ...f }) => f);
}

/**
 * 人間のまだ受けていないレビュー・コメントのうち、書いた人の権限が分からないもの（純粋関数・#2900）。
 * 権限の問い合わせが一時的に失敗する（null を 5 分覚える）と、人間のコメントが {@link selectPrFeedback} から
 * 黙って落ちる。そのままではマージの準備ができたように見えるので、これが 1 件でもあればマージを待たせる
 * （epic の自動マージの unknownAuthorRequestedReviews と同じ考え）。外部の人は権限が `read` と分かるので、ここには入らない。
 * @param {{reviews?:object[], reviewComments?:object[], issueComments?:object[], handled?:Set<string>,
 *   permissions?:(Object<string,string>|Map<string,string>)}} p {@link selectPrFeedback} と同じ
 * @returns {Array<{ref:string, author:string}>}
 */
function unknownPrFeedbackAuthors({ reviews, reviewComments, issueComments, handled, permissions }) {
    return prFeedbackCandidates({ reviews, reviewComments, issueComments, handled })
        .filter((f) => permissionOf(permissions, f.user.login) === null)
        .map((f) => ({ ref: f.ref, author: f.author }));
}

/** 人間（bot でない）の、本文があってまだ受けていないレビュー・行コメント・PR のコメント。書いた人の権限はまだ見ない */
function prFeedbackCandidates({ reviews, reviewComments, issueComments, handled }) {
    const seen = handled || new Set();
    const out = [];
    const push = (kind, x, extra = {}) => {
        if (!x || x.id == null || !isHuman(x.user)) return;
        const body = String(x.body || '').trim();
        if (!body) return;
        const ref = `${kind}-${x.id}`;
        if (seen.has(ref)) return;
        out.push({
            ref, kind, author: String(x.user.login || ''), body, state: null, path: null, line: null,
            url: x.html_url || null, ...extra, user: x.user,
        });
    };
    for (const r of reviews || []) {
        // 承認（APPROVED）は本文があっても（「LGTM」など）直してほしいことではない。数えると、人間が Approve した
        // とたんにリリース確認の round がやり直しになり、マージの前で止まる（#3259）
        if (!r || r.state === 'PENDING' || r.state === 'DISMISSED' || r.state === 'APPROVED') continue;
        push('review', r, { state: r.state || null });
    }
    for (const c of reviewComments || []) {
        push('review-comment', c, { path: (c && c.path) || null, line: (c && (c.line != null ? c.line : c.original_line)) ?? null });
    }
    for (const c of issueComments || []) push('comment', c);
    return out;
}

module.exports = {
    PERSONA_ASPECTS,
    normalizeAspects,
    PERSONA_VERDICTS,
    PERSONA_MIN_ROUND,
    AI_RELEASE_MAX_ROUNDS,
    PERSONA_QUESTIONS,
    isPersonaRound,
    isAiReleaseRound,
    AI_REDO_RE,
    releaseAiRedoMarker,
    aiReleaseRedoFrom,
    aiReleaseStartRound,
    aiReleaseLastRound,
    planReleaseAiRedo,
    isHumanReleaseRound,
    aiReleaseEndRound,
    aiReleaseSummary,
    carryOverLine, pointFiles,
    isResolvedCarryOver,
    RESOLVED_CARRY_SUFFIX,
    previousHumanAnswers, humanReviewsOf, checksOf, encodeData,
    carryOverProblems,
    consultationProblems,
    parseCarryOver,
    isValidCarryOver,
    CARRY_OVER_LINE_RE,
    personaQuestionLines,
    parsePersonaQuestions,
    missingPersonaQuestions,
    releasePreviewLine,
    releaseVerifyBlockedMarker,
    renderReleaseVerifyBlockedComment,
    planReleaseVerifyBlockedPost,
    RELEASE_PAGE_UNANSWERED_TEXT,
    releasePageUnanswered,
    AFTER_RELEASE_LABEL,
    MAX_RELEASE_NOTE,
    MAX_RELEASE_COMMENT,
    MAX_DECISION_TITLE,
    MAX_SHOWN_DECISIONS,
    MAX_SHOWN_DECISIONS_CHARS,
    normalizeDecisionTitle,
    DECISION_CHOICES,
    releaseCheckMarker,
    releaseReviewMarker,
    releaseResultMarker,
    parseReleaseResultMarker,
    releaseCheckRounds,
    releaseNgMarker,
    releasePrMarker,
    releasePrSeenMarker,
    isAfterReleaseItem,
    releaseCheckReady,
    selectReleaseCheckEntries,
    releaseCheckMode,
    parseReleaseCheckPoints,
    releasePreviewUrl,
    releaseCheckView,
    normalizeReleaseReviewBody,
    renderReleaseReviewComment,
    parseReleaseReview,
    planReleaseReviewPost,
    planReleaseResult,
    releaseTopicBranchName,
    releaseTopicPlan,
    decomposeTopicPlan,
    childrenMissingTopicBase,
    handledPrFeedbackRefs,
    selectPrFeedback,
    unknownPrFeedbackAuthors,
};
