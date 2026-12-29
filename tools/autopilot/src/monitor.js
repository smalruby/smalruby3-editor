'use strict';
/**
 * monitor.js — autopilot daemon が配信する Web ステータスモニタ（自己完結 HTML）。
 *
 * daemon の HTTP サーバが `GET /` で本 HTML を返す。ページは `/board`（daemon の手元のキャッシュ）を
 * 5 秒ごとに読むだけで、GitHub には触らない（`.claude/rules/autopilot/github-api.md`）。
 * 外部依存なし（インライン CSS/JS）。並べ方は人間と同意した D「作業机＋表」（#2404。名前と仕切りは #2681）。
 *
 * - 上の 1 行: 動いている / 一時停止中・worker の数・Claude の使用量・GitHub API の残り・更新からの経過・
 *   「実行履歴 N」「タスク N」の件数バッジ（押すと右から開く）・一時停止 / 再開・⋯（更新 / tick / 現在地を作る）
 * - 左「作業机」（ゆったり）: 答えが要る（`POST /answer`）・止まっている worker（blocked-panel.js）・
 *   学び・確かめてほしい・人間待ち（「AI に任せる」= `POST /delegate`、⋯ に GitHub で開く・コピー・あとで など）
 * - 右「Issues」（詰めた表）: EPIC ごとの行と、開くと sub-issue の行。絞り込みの文字とチップ
 * - 幅の広い画面ではページ自体はスクロールせず、各列の中だけ動く。900px 未満はタブにする
 * - 左右の間の仕切りをドラッグして作業机の幅を変える（ダブルクリックで既定・左端まで引くと閉じる・#2681）。
 *   開け閉めと幅はブラウザに覚える。各ペインの見出しに「更新中…」か「HH:MM 時点」を出す
 * - 数字キー 1〜4（入力欄の外・⌘/Ctrl なし）で欄へ移る / 横の欄を開く
 * - 判断（意味の色・作業机の組み立て・行の絞り込み・答えの組み立て・仕切りの幅）は monitor-inbox.js・monitor-split.js と
 *   phases.js の純粋関数を `fn.toString()` で埋め込んで共有する（二重定義しない）
 */

const { BLOCKED_PANEL_HTML } = require('./blocked-panel');
const {
    canToggleLater, effectiveLater, splitLaterBoard, laterPendingReducer, splitPrsForTitle, issueCopyText,
    canResolveConflict,
    HUMAN_WAIT_REASONS,
} = require('./phases');
// 学び・タスクの欄（EPIC #2384）。部品は monitor-learn-tasks.js にまとめ、ここは横の欄に埋め込むだけ
const { LEARN_TASKS_CSS, LEARN_TASKS_HTML, LEARN_TASKS_SCRIPT } = require('./monitor-learn-tasks');
const { TASK_ISSUE_CLIENT_FNS } = require('./monitor-task-issues');
// D「作業机＋表」の判断（#2404）
const { INBOX_CLIENT_FNS, NOW_MODES } = require('./monitor-inbox');
// 作業机と Issues の仕切りの幅・見出しの「時点」の印（#2681）
const { SPLIT_CLIENT_FNS } = require('./monitor-split');
// 作業机の「人間がすること」（#2466）
const { HUMAN_ACTION_CLIENT_FNS } = require('./human-action');
// 虹色の ∞ + A のアイコン（#2413）。assets/make-icon.py が作る PNG の data URI（自己完結のまま埋める）
const { ICON_FAVICON_64, ICON_HEADING_40 } = require('./icon-data');
// 下の帯に流す daemon の動作ログ（#2668）
const { daemonLogClock } = require('./daemon-log');
const { renderApiUsageHtml } = require('./api-ledger');
// 操作の一覧と「押したらすぐ反応してトーストで知らせる」部品の判断（#2874）
const { OPS_CLIENT_FNS, OP_LABELS, TOAST_OK_MS, TOAST_ERR_MS, OP_FLASH_MS } = require('./monitor-ops');
// 上の帯を 1 行にする札の文字とツールチップ（#2935）
const { TOPLINE_CLIENT_FNS } = require('./monitor-topline');
// 失敗の一覧と「AI に調べてもらう」の依頼文（#2875）
const { FAILURE_CLIENT_FNS } = require('./monitor-failures');
// 優先度を変えたあと、読み直さずに帯と ⋯ の値を変える（#3025）
const { PRIORITY_CLIENT_FNS } = require('./scheduler');
// worker の頼み（🤝 手伝ってほしい）の札と引き継ぎの文（#3821）
const { ASSIST_CLIENT_FNS } = require('./monitor-assist');
// 確かめが通ったマージの行の注意の印（#4529）
const { RELEASE_MERGE_CLIENT_FNS } = require('./release-merge');

// ブラウザへ埋め込むクライアント共有の純粋関数（自己完結。later.test.js / spike.test.js / monitor-inbox.test.js で単独評価を担保）
const SHARED_CLIENT_FNS = [
    canToggleLater, effectiveLater, splitLaterBoard, laterPendingReducer, splitPrsForTitle, issueCopyText,
    canResolveConflict,
    ...INBOX_CLIENT_FNS, ...SPLIT_CLIENT_FNS, ...HUMAN_ACTION_CLIENT_FNS, daemonLogClock, renderApiUsageHtml, ...OPS_CLIENT_FNS, ...TOPLINE_CLIENT_FNS,
    ...FAILURE_CLIENT_FNS, ...PRIORITY_CLIENT_FNS, ...ASSIST_CLIENT_FNS, ...TASK_ISSUE_CLIENT_FNS, ...RELEASE_MERGE_CLIENT_FNS,
]
    .map(String).join('\n');

/** 合言葉の入れ物（素の HTML は空。daemon が配信するときに monitorHtmlWithToken で埋める） */
const TOKEN_META_EMPTY = '<meta name="autopilot-token" content="">';

/** 「AI に任せる」のキラキラ（虹色のグラデーション #goGrad で塗る） */
const ICON_SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="url(#goGrad)" d="M12 1.5c.5 4.9 2.6 8 7.6 9.2.5.1.5.8 0 .9-5 1.2-7.1 4.3-7.6 9.2-.1.6-.9.6-1 0-.5-4.9-2.6-8-7.6-9.2-.5-.1-.5-.8 0-.9 5-1.2 7.1-4.3 7.6-9.2.1-.6.9-.6 1 0Z"/>'
    + '<path fill="url(#goGrad)" d="M19.5 1.8c.2 1.6.9 2.4 2.4 2.7.2 0 .2.3 0 .3-1.5.3-2.2 1.1-2.4 2.7 0 .2-.3.2-.3 0-.2-1.6-.9-2.4-2.4-2.7-.2 0-.2-.3 0-.3 1.5-.3 2.2-1.1 2.4-2.7 0-.2.3-.2.3 0Z"/></svg>';
/** ⋯（ほかの操作） */
// 「作業机」の開け閉め: 左に列のある四角（サイドバーの切りかえの形として広く見かける形）
const ICON_SIDEBAR = '<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4">'
    + '<rect x="1.7" y="2.7" width="12.6" height="10.6" rx="2"/><path d="M6 2.9v10.2"/></g></svg>';
const ICON_MORE = '<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="13" cy="8" r="1.5"/></g></svg>';
/** 外部サイトへのリンク（箱から矢印が出る形・#2471）。Issues の表の「Issue」「PR」の後ろに付ける */
const ICON_EXT = '<svg class="ext" viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" focusable="false"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// 作業机（机の形）と Issues（行の並び）のアイコン。同意したモックアップの ICONS.desk / ICONS.list（#2681）
const ICON_DESK = '<svg class="i pico" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M1.5 6.5h13M3 6.5v7M13 6.5v7M9.5 6.5v4h3.5"/><path d="M5 6.5 6.4 2.5h3.2"/></g></svg>';
const ICON_LIST = '<svg class="i pico" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M5.5 4h8.5M5.5 8h8.5M5.5 12h8.5"/><circle cx="2.5" cy="4" r=".6" fill="currentColor"/><circle cx="2.5" cy="8" r=".6" fill="currentColor"/>'
    + '<circle cx="2.5" cy="12" r=".6" fill="currentColor"/></g></svg>';
// 実行履歴（時計）とタスク（チェックの並び）の小さなボタン（#2935）
const ICON_HISTORY = '<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.3 1.5"/></g></svg>';
const ICON_TASKS = '<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4.2 3.3 5.5 5.6 3M2 10.2l1.3 1.3L5.6 9M8 4.5h6M8 10.5h6"/></g></svg>';

const MONITOR_HTML = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
${TOKEN_META_EMPTY}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>autopilot monitor</title>
<link rel="icon" type="image/png" href="${ICON_FAVICON_64}">
<style>
  /* ---- トークン（docs/autopilot/design-system.md が正。値は同意したモックアップの D から） ----
     色の意味は 6 つだけ（ai / human / done / idle / stop / notice）。細かい名前のトークンは
     どれかの意味の色の別名にしてある（同じ意味なら同じ色。新しい色の値を足さない）。
     ライトが既定。ダークは OS に従い、data-theme="light" / "dark" で手で固定もできる。 */
  :root {
    color-scheme: light;
    /* 意味の色（本体。ダークでは下で値を差しかえる） */
    --ap-bg:#f4f6f7; --ap-surface:#ffffff; --ap-surface-2:#f9fafb; --ap-code-bg:#eef1f3;
    --ap-ink:#17202a; --ap-ink-2:#2b3640; --ap-ink-soft:#3f4b56; --ap-muted:#5a6672; --ap-faint:#8a949e;
    --ap-line:#d9dfe4; --ap-line-soft:#e9edf0; --ap-line-strong:#c3ccd3;
    --ap-ai:#0e6e7c; --ap-ai-wash:#dcf0f2;
    --ap-human:#5a44b4; --ap-human-wash:#ebe7fa;
    --ap-done:#2e7553; --ap-done-wash:#e0f0e7;
    --ap-idle:#6b7785; --ap-idle-wash:#eceff2;
    --ap-stop:#8a3b5c; --ap-stop-wash:#f4e4ea;
    --ap-notice:#7c6514; --ap-notice-wash:#f4eed9;
    /* 「AI に任せる」の虹色の輪（このボタンだけに使う） */
    --ap-go-1:#7b6cf0; --ap-go-2:#3fa9e6; --ap-go-3:#3cc59a; --ap-go-4:#e9b93c; --ap-go-5:#ee7f8c; --ap-go-6:#b77ad9;
    --ap-go-wash:#f4f1ff;
    /* 地の上に載る文字・影・半透明 */
    --ap-on-solid:#ffffff;
    --ap-tint-1:rgba(23,32,42,.04); --ap-tint-2:rgba(23,32,42,.07); --ap-count-wash:rgba(90,102,114,.16);
    --ap-overlay:rgba(15,20,24,.55); --ap-shadow-menu:rgba(20,30,40,.14); --ap-shadow-pop:rgba(15,20,24,.35);
    --ap-term-bg:#0f1418; --ap-term-ink:#e3e8ec;

    /* ---- 別名（意味の色へ寄せる） ---- */
    --ap-link:var(--ap-ink-soft); --ap-primary:var(--ap-human); --ap-primary-line:var(--ap-human);
    --ap-selected:var(--ap-ink); --ap-focus:var(--ap-ai); --ap-flash:var(--ap-ai-wash);
    --ap-progress:var(--ap-done); --ap-track:var(--ap-line-soft);
    /* 上の帯（状態の 1 行）: 暗い帯をやめ、表と同じ地にする */
    --ap-chrome-1:var(--ap-surface); --ap-chrome-2:var(--ap-surface); --ap-chrome-3:var(--ap-surface);
    --ap-chrome-surface:var(--ap-surface); --ap-chrome-line:var(--ap-line); --ap-chrome-track:var(--ap-line);
    --ap-chrome-btn:var(--ap-surface); --ap-chrome-btn-hover:var(--ap-surface-2); --ap-chrome-code-bg:var(--ap-code-bg);
    --ap-chrome-ink:var(--ap-ink); --ap-chrome-ink-2:var(--ap-ink-2); --ap-chrome-dim:var(--ap-muted);
    --ap-chrome-muted:var(--ap-faint); --ap-chrome-notice:var(--ap-notice);
    /* 使用量の計り: ふだんは灰色、少なくなったら注意の色（文字と細い棒だけ） */
    --ap-usage-ok:var(--ap-muted); --ap-usage-warn:var(--ap-notice); --ap-usage-warn-ink:var(--ap-notice);
    --ap-usage-ink:var(--ap-notice); --ap-usage-wash:var(--ap-notice-wash);
    --ap-usage-state:var(--ap-notice); --ap-usage-state-wash:var(--ap-notice-wash);
    /* 更新の知らせ: 押すのは人間なので人間の色（オレンジの面はやめる） */
    --ap-update:var(--ap-human); --ap-update-line:var(--ap-human);
    --ap-update-hover:color-mix(in oklab, var(--ap-human) 85%, var(--ap-ink));
    /* AI が動いている。行の地に塗るのは、worker が動いている sub-issue の行だけ（#3263・淡い地。design-system §3） */
    --ap-ai-row:color-mix(in oklab, var(--ap-ai-wash) 30%, var(--ap-surface-2)); --ap-ai-phase:var(--ap-ai); --ap-ai-phase-wash:var(--ap-ai-wash);
    --ap-ai-chip:var(--ap-ai); --ap-ai-state:var(--ap-ai); --ap-ai-state-wash:var(--ap-ai-wash);
    /* 人間の番（Review・DoD・人間待ちは同じ色） */
    --ap-human-dod:var(--ap-human); --ap-human-dod-wash:var(--ap-human-wash); --ap-human-chip:var(--ap-human);
    /* 終わった（PR の ready / merged）。閉じた PR は止まったではなく待っている側の灰色 */
    --ap-done-line:color-mix(in oklab, var(--ap-done) 40%, var(--ap-surface));
    --ap-merged:var(--ap-done); --ap-merged-wash:var(--ap-done-wash); --ap-merged-line:var(--ap-done-line);
    --ap-closed:var(--ap-idle); --ap-closed-wash:var(--ap-idle-wash);
    /* 待っている（New Item / Backlog / Sprint Backlog・draft の PR） */
    --ap-idle-line:var(--ap-line-strong);
    --ap-idle-backlog:var(--ap-idle); --ap-idle-backlog-wash:var(--ap-idle-wash);
    --ap-idle-sprint:var(--ap-idle); --ap-idle-sprint-wash:var(--ap-idle-wash);
    /* 止まった（Blocked・一時停止・コンフリクト）。小さな札と文字・細い線だけ。行の地には塗らない */
    --ap-stop-wash-2:var(--ap-stop-wash); --ap-stop-row:var(--ap-surface);
    --ap-conflict:var(--ap-stop); --ap-conflict-strong:var(--ap-stop);
    --ap-conflict-line:color-mix(in oklab, var(--ap-stop) 45%, var(--ap-surface)); --ap-conflict-wash:var(--ap-stop-wash);
    /* 注意（認証・使用量・あとでやるの警告）。失敗の文字は止まったの色 */
    --ap-notice-state-wash:var(--ap-notice-wash); --ap-notice-tab:var(--ap-notice); --ap-notice-tab-wash:var(--ap-notice-wash);
    --ap-notice-err:var(--ap-stop);
    /* Size・優先度は状態ではないので意味の色を使わない（灰色の濃さと文字の濃さだけ） */
    --ap-size-s:var(--ap-ink-2); --ap-size-s-wash:var(--ap-surface-2);
    --ap-size-m:var(--ap-ink-2); --ap-size-m-wash:var(--ap-idle-wash);
    --ap-size-l:var(--ap-ink-2); --ap-size-l-wash:var(--ap-line);
    --ap-prio:var(--ap-muted); --ap-prio-wash:transparent;
    --ap-prio0:var(--ap-ink); --ap-prio0-wash:transparent; --ap-prio1:var(--ap-ink); --ap-prio1-wash:transparent;
    /* Issues の行の左端の優先度の帯（#2934）。灰色の濃さだけで分ける（P0 がいちばん濃い）。新しい色の値は足さない */
    --ap-band-p0:var(--ap-ink); --ap-band-p1:var(--ap-muted); --ap-band-p2:var(--ap-faint); --ap-band-p3:var(--ap-line-strong);
    /* 作業机の「すること」（#2466・同意したモックアップの値）。確かめる / ゴーサイン / 人間の作業 */
    --ap-act-check:#0b7a75; --ap-act-check-wash:#e3f4f2; --ap-act-go:#2f6fd6; --ap-act-go-wash:#e7effc;
    --ap-act-hand:#9a5b00; --ap-act-hand-wash:#fbf0dd;

    /* ---- 大きさ・間隔・角・動き ---- */
    --ap-font-xs:12px; --ap-font-sm:13px; --ap-font-md:14px; --ap-font-lg:16px; --ap-font-xl:20px;
    --ap-row-dense:30px; --ap-row-two:44px; --ap-row-comfy:40px; --ap-human-font:15px; --ap-human-gap:16px;
    --ap-space-1:2px; --ap-space-2:4px; --ap-space-3:8px; --ap-space-4:12px; --ap-space-5:16px; --ap-space-6:24px;
    --ap-radius-sm:4px; --ap-radius-md:6px; --ap-radius-pill:999px; --ap-dot:8px;
    --ap-motion-pulse:2s; --ap-motion-go:5s; --ap-motion-pane:150ms; --ap-motion-sweep:3s;
    --ap-rail-w:44px;
    --ap-font-ui:-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Segoe UI", Meiryo, sans-serif;
    --ap-font-mono:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
    color-scheme: dark;
    --ap-bg:#0f1418; --ap-surface:#161d23; --ap-surface-2:#1b232a; --ap-code-bg:#1f2830;
    --ap-ink:#e3e8ec; --ap-ink-2:#cfd6dc; --ap-ink-soft:#b6c0c8; --ap-muted:#9aa6b1; --ap-faint:#6f7b86;
    --ap-line:#2a353e; --ap-line-soft:#212a32; --ap-line-strong:#36434d;
    --ap-ai:#5cc3cf; --ap-ai-wash:#163238; --ap-human:#b3a0f2; --ap-human-wash:#2a2543;
    --ap-done:#7cc79e; --ap-done-wash:#173025; --ap-idle:#9aa6b1; --ap-idle-wash:#222b33;
    --ap-stop:#e39ab6; --ap-stop-wash:#3a2230; --ap-notice:#d9bf6a; --ap-notice-wash:#332c17;
    --ap-go-1:#a79cff; --ap-go-2:#6cc6f5; --ap-go-3:#62dcb3; --ap-go-4:#f1cd66; --ap-go-5:#f59aa5; --ap-go-6:#cf9ce9;
    --ap-go-wash:#231f3a;
    --ap-act-check:#45c2bb; --ap-act-check-wash:#173230; --ap-act-go:#7aa7ff; --ap-act-go-wash:#1b2740;
    --ap-act-hand:#f0b35a; --ap-act-hand-wash:#352816;
    --ap-on-solid:#15121f;
    --ap-tint-1:rgba(255,255,255,.04); --ap-tint-2:rgba(255,255,255,.08); --ap-count-wash:rgba(154,166,177,.2);
    --ap-overlay:rgba(0,0,0,.6); --ap-shadow-menu:rgba(0,0,0,.45); --ap-shadow-pop:rgba(0,0,0,.55);
    --ap-term-bg:#0b0f12; --ap-term-ink:#e3e8ec;
  } }
  :root[data-theme="dark"] {
    color-scheme: dark;
    --ap-bg:#0f1418; --ap-surface:#161d23; --ap-surface-2:#1b232a; --ap-code-bg:#1f2830;
    --ap-ink:#e3e8ec; --ap-ink-2:#cfd6dc; --ap-ink-soft:#b6c0c8; --ap-muted:#9aa6b1; --ap-faint:#6f7b86;
    --ap-line:#2a353e; --ap-line-soft:#212a32; --ap-line-strong:#36434d;
    --ap-ai:#5cc3cf; --ap-ai-wash:#163238; --ap-human:#b3a0f2; --ap-human-wash:#2a2543;
    --ap-done:#7cc79e; --ap-done-wash:#173025; --ap-idle:#9aa6b1; --ap-idle-wash:#222b33;
    --ap-stop:#e39ab6; --ap-stop-wash:#3a2230; --ap-notice:#d9bf6a; --ap-notice-wash:#332c17;
    --ap-go-1:#a79cff; --ap-go-2:#6cc6f5; --ap-go-3:#62dcb3; --ap-go-4:#f1cd66; --ap-go-5:#f59aa5; --ap-go-6:#cf9ce9;
    --ap-go-wash:#231f3a;
    --ap-act-check:#45c2bb; --ap-act-check-wash:#173230; --ap-act-go:#7aa7ff; --ap-act-go-wash:#1b2740;
    --ap-act-hand:#f0b35a; --ap-act-hand-wash:#352816;
    --ap-on-solid:#15121f;
    --ap-tint-1:rgba(255,255,255,.04); --ap-tint-2:rgba(255,255,255,.08); --ap-count-wash:rgba(154,166,177,.2);
    --ap-overlay:rgba(0,0,0,.6); --ap-shadow-menu:rgba(0,0,0,.45); --ap-shadow-pop:rgba(0,0,0,.55);
    --ap-term-bg:#0b0f12; --ap-term-ink:#e3e8ec;
  }
  /* ---- D「作業机＋表」（#2404・docs/autopilot/design-system.md） ---- */
  .c-ai { --c: var(--ap-ai); --w: var(--ap-ai-wash); }
  .c-human { --c: var(--ap-human); --w: var(--ap-human-wash); }
  .c-done { --c: var(--ap-done); --w: var(--ap-done-wash); }
  .c-idle { --c: var(--ap-idle); --w: var(--ap-idle-wash); }
  .c-stop { --c: var(--ap-stop); --w: var(--ap-stop-wash); }
  .c-notice { --c: var(--ap-notice); --w: var(--ap-notice-wash); }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  html, body { margin: 0; }
  body { font-family: var(--ap-font-ui);
         color: var(--ap-ink); background: var(--ap-bg); font-size: var(--ap-font-sm); line-height: 1.5; font-variant-numeric: tabular-nums; }
  a { color: inherit; }
  button { font: inherit; color: inherit; cursor: pointer; }
  button:disabled { cursor: default; opacity: .5; }
  .app { display: flex; flex-direction: column; min-height: 100vh; gap: 10px;
         padding: 10px max(16px, env(safe-area-inset-right, 0px)) 0 max(16px, env(safe-area-inset-left, 0px)); }
  .panel { background: var(--ap-surface); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); min-width: 0; }
  .panel-h { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 12px; border-bottom: 1px solid var(--ap-line-soft);
             position: sticky; top: 0; z-index: 2; background: var(--ap-surface); border-radius: var(--ap-radius-md) var(--ap-radius-md) 0 0; }
  .panel-h h2 { margin: 0; font-size: var(--ap-font-md); font-weight: 600; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  .pico { color: var(--ap-ink-soft); }
  /* 見出しの「更新中…」「✓ HH:MM 時点」（#2681）。古いときは注意の色 */
  .fresh { display: inline-flex; align-items: center; gap: 5px; font-size: var(--ap-font-xs); color: var(--ap-faint); white-space: nowrap; }
  .fresh.busy { color: var(--ap-ai); }
  .fresh.stale { color: var(--ap-notice); }
  .fresh svg { width: 13px; height: 13px; flex: none; }
  .fresh .slot { width: 13px; height: 13px; display: inline-grid; place-items: center; flex: none; }
  .spin { width: 13px; height: 13px; border-radius: 50%; border: 2px solid color-mix(in oklab, var(--ap-ai) 25%, transparent);
          border-top-color: var(--ap-ai); animation: spin .8s linear infinite; flex: none; }
  .pico.spinning { animation: spin 1.1s linear infinite; color: var(--ap-ai); }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin, .pico.spinning { animation-duration: 2.4s; } }
  .small { font-size: var(--ap-font-xs); color: var(--ap-muted); }
  .muted { color: var(--ap-muted); }
  .sp { flex: 1; }
  svg.i { width: 14px; height: 14px; flex: none; vertical-align: -2px; }
  kbd { font-family: var(--ap-font-mono); font-size: 11px; border: 1px solid var(--ap-line);
        border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; color: var(--ap-muted); background: var(--ap-surface); }
  .ilink { color: var(--ap-faint); text-decoration: none; font-family: var(--ap-font-mono); font-weight: 400; }
  .ilink:hover { color: var(--ap-ink); text-decoration: underline; text-underline-offset: 3px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--c); flex: none; }
  .dot.ring { background: transparent; border: 2px solid var(--c); }
  .pulse { animation: pulse var(--ap-motion-pulse) ease-in-out infinite; }
  @keyframes pulse { 0%, 100% { box-shadow: 0 0 0 0 color-mix(in oklab, var(--c) 45%, transparent); } 50% { box-shadow: 0 0 0 4px transparent; } }
  .ibtn { border: 1px solid var(--ap-line); background: var(--ap-surface); border-radius: var(--ap-radius-md); padding: 1px 10px;
          font-size: var(--ap-font-xs); display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
  .ibtn:hover:not(:disabled) { border-color: var(--ap-muted); }
  .ibtn.icon { padding: 1px 6px; min-width: 26px; justify-content: center; }
  .btn { min-height: 34px; padding: 4px 16px; border-radius: var(--ap-radius-md); border: 1px solid var(--ap-line); background: var(--ap-surface); font-size: var(--ap-font-md); }
  .btn.primary { background: var(--ap-human); border-color: var(--ap-human); color: var(--ap-on-solid); font-weight: 600; }
  /* ---- 上の 1 行（#2935: 幅 1280〜1470 で 1 行・高さ約 42px。狭いときは札の右から … で切れ、全文はツールチップ） ---- */
  .topline { display: flex; flex-wrap: nowrap; align-items: center; gap: 10px; padding: 6px 12px; min-width: 0; }
  .topline > * { flex: none; }
  /* 点の脈打つ輪（pulse の box-shadow 4px）が overflow で欠けないよう、左に余白を取って同じだけ戻す */
  .topline .st { min-width: 0; flex: 0 1 auto; overflow: hidden; padding-left: 4px; margin-left: -4px; }
  .topline .st b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chipm { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 8px; border-radius: 999px; min-width: 0; flex: 0 1 auto;
           background: var(--ap-bg); border: 1px solid var(--ap-line); font-size: var(--ap-font-xs); color: var(--ap-ink);
           white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
  .chipm .svcname { color: var(--ap-muted); font-weight: 600; }
  .chipm b { font-weight: 700; }
  .chipm .k { color: var(--ap-muted); }
  .chipm.warn b { color: var(--ap-notice); }
  .chipm.stale b { color: var(--ap-muted); }
  button.chipm { cursor: pointer; font-family: inherit; }
  button.chipm:hover { border-color: var(--ap-muted); }
  .chipm .caret { color: var(--ap-muted); font-size: 9px; }
  .topline .sp { flex: 1 1 0; min-width: 0; }
  /* 実行履歴・タスクは数の付いた小さなボタン */
  .cbtn { position: relative; width: 30px; height: 26px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
          border: 1px solid var(--ap-line); background: var(--ap-surface); border-radius: var(--ap-radius-md); color: var(--ap-muted); }
  .cbtn:hover { border-color: var(--ap-muted); color: var(--ap-ink); }
  .cbtn .i { width: 14px; height: 14px; }
  .cbtn .cnt { position: absolute; top: -6px; right: -7px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; box-sizing: border-box;
               background: var(--ap-ink-2); color: var(--ap-surface); font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; }
  .cbtn.has .cnt { background: var(--ap-notice); }
  /* worker の札を押して出る、並列の上限の窓（Issues の欄の負荷の行の代わり・#2935） */
  .limitpop { position: fixed; display: none; z-index: 40; width: 18rem; background: var(--ap-surface); color: var(--ap-ink);
              border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: .6rem .75rem; font-size: var(--ap-font-xs);
              line-height: 1.5; box-shadow: 0 6px 24px var(--ap-shadow-menu); }
  .limitpop.open { display: grid; gap: 8px; }
  .limitpop .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .limitpop .stp { display: inline-flex; align-items: center; gap: 6px; }
  .limitpop .stp button { width: 24px; height: 24px; padding: 0; border: 1px solid var(--ap-line-strong); background: var(--ap-surface); border-radius: var(--ap-radius-sm); }
  .limitpop .stp b { min-width: 1.2em; text-align: center; font-variant-numeric: tabular-nums; }
  .limitpop .why { color: var(--ap-muted); margin: 0; overflow-wrap: anywhere; }
  .topline h1 { margin: 0; font-size: var(--ap-font-md); font-weight: 600; display: inline-flex; align-items: center; gap: 4px; }
  .topline h1 .logo { display: block; flex: none; }
  .topline .k { color: var(--ap-muted); }
  /* 探す欄（Issue・PR を番号・PR の番号・ブランチ・題名で絞りこむ・#2601） */
  .find { position: relative; flex: 0 1 160px; min-width: 96px; display: inline-flex; }
  .find input { width: 100%; min-width: 0; border: 1px solid var(--ap-line-strong); background: var(--ap-bg); color: var(--ap-ink);
                border-radius: var(--ap-radius-md); padding: 2px 28px 2px 10px; font: inherit; font-size: var(--ap-font-sm); }
  .find kbd { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); pointer-events: none; }
  .find input:not(:placeholder-shown) + kbd { display: none; }
  mark.hit { background: var(--ap-notice-wash); color: inherit; border-radius: 2px; }
  .tl-right { display: inline-flex; flex-wrap: nowrap; align-items: center; gap: 8px; margin-left: auto; min-width: 0; flex: 0 1 auto; }
  .st { display: inline-flex; gap: 6px; align-items: center; }
  /* ---- Claude 使用量（#879 / #883 / #935 / #996） ----
     アイコンはクリック/キーボードで使用量の詳細ポップオーバーを開く。可変の % と経過は min-width で予約して行が揺れない。 */
  .usage .uicon { flex: none; display: block; pointer-events: auto; cursor: pointer; }
  .usage .uicon:focus-visible { outline: 2px solid var(--ap-focus); outline-offset: 2px; border-radius: 2px; }
  .usagepop { position: fixed; display: none; z-index: 40; min-width: 15rem; max-width: 22rem;
              background: var(--ap-surface); color: var(--ap-ink); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md);
              padding: .6rem .75rem; font-size: var(--ap-font-xs); line-height: 1.5; box-shadow: 0 6px 24px var(--ap-shadow-menu); }
  .usagepop.open { display: block; }
  /* 作業机のタイトルの全文（#2416）。ブラウザの title は使わない（スマホで出ず、出るまで遅い） */
  [data-tip] { cursor: pointer; -webkit-tap-highlight-color: transparent; }
  [data-tip]:focus-visible { outline: 2px solid var(--ap-focus); outline-offset: 2px; border-radius: var(--ap-radius-sm); }
  .titletip { position: fixed; z-index: 45; max-width: min(28rem, calc(100vw - 16px)); cursor: pointer;
              background: var(--ap-surface); color: var(--ap-ink); border: 1px solid var(--ap-line-strong); border-radius: var(--ap-radius-md);
              padding: var(--ap-space-3) var(--ap-space-4); font-size: var(--ap-font-sm); line-height: 1.5; font-weight: 400;
              white-space: normal; overflow-wrap: anywhere; box-shadow: 0 6px 24px var(--ap-shadow-menu); }
  .titletip[hidden] { display: none; }
  .titletip .tip-meta { display: block; margin-top: var(--ap-space-2); font-size: var(--ap-font-xs); color: var(--ap-muted); }
  .usagepop .upop-row { margin-bottom: .5rem; }
  .usagepop .upop-row:last-child { margin-bottom: 0; }
  .usagepop .upop-label { font-weight: 600; }
  .usagepop .upop-detail { color: var(--ap-muted); }
  .usagepop .upop-detail.apop-min { color: var(--ap-ink); font-weight: 600; }
  /* ---- アラート帯（認証・使用量・レート） ---- */
  #alerts:empty { display: none; }
  /* 帯の地は塗らない（文字と細い線だけ。design-system.md §3） */
  .alert { display: flex; align-items: baseline; gap: .6rem; padding: .35rem .8rem; font-size: var(--ap-font-sm); flex-wrap: wrap;
           background: var(--ap-surface); border: 1px solid var(--ap-line); border-left: 3px solid currentColor;
           border-radius: var(--ap-radius-sm); margin-bottom: 6px; }
  .alert.auth-a { color: var(--ap-notice); }
  .alert.usage-a { color: var(--ap-usage-ink); }
  .alert.usage-a .uforce { margin-left: auto; display: inline-flex; gap: .4rem; align-items: baseline; }
  .alert code { background: var(--ap-tint-2); padding: 0 .3rem; border-radius: .2rem; }
  .alert button { font-size: var(--ap-font-xs); padding: .05rem .4rem; }
  .subtext { font-size: var(--ap-font-xs); color: var(--ap-muted); margin-left: .3rem; white-space: nowrap; }
  /* ---- 「AI に任せる」: いちばん多く押すボタン。虹色がめぐる輪（動きを減らす設定では止める） ---- */
  @property --go-angle { syntax: "<angle>"; initial-value: 0deg; inherits: false; }
  .go { display: inline-flex; align-items: center; gap: 6px; border: 1.5px solid transparent; border-radius: 999px; padding: 2px 12px 2px 9px;
        font-weight: 600; font-size: var(--ap-font-sm); white-space: nowrap;
        background: linear-gradient(var(--ap-surface), var(--ap-surface)) padding-box,
          conic-gradient(from var(--go-angle), var(--ap-go-1), var(--ap-go-2), var(--ap-go-3), var(--ap-go-4), var(--ap-go-5), var(--ap-go-6), var(--ap-go-1)) border-box;
        animation: goSpin var(--ap-motion-go) linear infinite; }
  .go:hover:not(:disabled) { background: linear-gradient(var(--ap-go-wash), var(--ap-go-wash)) padding-box,
          conic-gradient(from var(--go-angle), var(--ap-go-1), var(--ap-go-2), var(--ap-go-3), var(--ap-go-4), var(--ap-go-5), var(--ap-go-6), var(--ap-go-1)) border-box; }
  .go.big { min-height: 34px; padding: 4px 16px 4px 12px; font-size: var(--ap-font-md); border-width: 2px; }
  .go svg { width: 15px; height: 15px; flex: none; }
  .go:disabled { animation: none; }
  @keyframes goSpin { to { --go-angle: 360deg; } }
  @media (prefers-reduced-motion: reduce) { .go, .pulse { animation: none; } }
  .acts-r { display: inline-flex; gap: 6px; align-items: center; margin-left: auto; }
  /* ---- 作業机（ゆったり） ---- */
  .human { font-size: var(--ap-human-font); }
  .feed-h { padding: 6px 16px; font-size: var(--ap-font-xs); font-weight: 600; color: var(--ap-muted); background: var(--ap-surface-2);
            border-bottom: 1px solid var(--ap-line-soft); }
  .fi { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; padding: 8px 16px; min-height: var(--ap-row-comfy); border-bottom: 1px solid var(--ap-line-soft); }
  .fi .t { flex: 1 1 180px; min-width: 0; }
  .fi .from { display: block; font-size: var(--ap-font-xs); color: var(--ap-faint); }
  .kind { font-size: var(--ap-font-xs); font-weight: 600; border-radius: 999px; padding: 0 8px; background: var(--w); color: var(--c); white-space: nowrap; }
  .fi-q { padding: 10px 16px 14px; border-bottom: 1px solid var(--ap-line-soft); }
  .q { background: var(--ap-surface-2); border: 1px solid var(--ap-line-soft); border-radius: var(--ap-radius-md); padding: 12px 14px; display: flex; flex-direction: column; gap: var(--ap-human-gap); }
  .qq { display: flex; flex-direction: column; gap: 8px; }
  .q .why { color: var(--ap-ink); }
  .opts { display: flex; flex-direction: column; gap: 6px; }
  .opt { display: flex; gap: 10px; align-items: flex-start; min-height: var(--ap-row-comfy); padding: 8px 12px; border: 1px solid var(--ap-line);
         border-radius: var(--ap-radius-md); background: var(--ap-surface); text-align: left; width: 100%; }
  .opt:hover { border-color: var(--ap-muted); }
  .opt[aria-pressed="true"] { border-color: var(--ap-human); box-shadow: inset 0 0 0 1px var(--ap-human); }
  .opt .key { font-weight: 600; color: var(--ap-muted); flex: none; min-width: 1.4em; }
  .opt .desc { display: block; color: var(--ap-muted); font-size: var(--ap-font-sm); }
  .opt .rec { font-size: var(--ap-font-xs); color: var(--ap-human); border: 1px solid color-mix(in oklab, var(--ap-human) 40%, transparent);
              border-radius: 999px; padding: 0 8px; margin-left: 6px; white-space: nowrap; }
  .q textarea { width: 100%; min-height: 52px; border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); background: var(--ap-surface);
                color: var(--ap-ink); padding: 8px 10px; font: inherit; font-size: var(--ap-font-md); resize: vertical; }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .more { background: transparent; border: 0; color: var(--ap-muted); padding: 0; text-decoration: underline; text-underline-offset: 3px; }
  .empty { padding: 14px 16px; color: var(--ap-muted); }
  /* 止まっている worker の欄（blocked-panel.js）は、作業机の中に置く */
  #blockedpanel { margin: 0; padding: 0 16px; }
  #blockedpanel:empty { display: none; }
  /* ---- Issues（詰めた表） ---- */
  .filter { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 12px; border-bottom: 1px solid var(--ap-line-soft); }
  .filter input { flex: 1 1 200px; min-width: 0; border: 1px solid var(--ap-line); background: var(--ap-surface); color: var(--ap-ink);
                  border-radius: var(--ap-radius-md); padding: 3px 10px; font: inherit; }
  .chip { border: 1px solid var(--ap-line); background: var(--ap-surface); border-radius: 999px; padding: 1px 10px; font-size: var(--ap-font-xs); }
  .chip[aria-pressed="true"] { border-color: var(--ap-ink); font-weight: 600; }
  /* isolation: 表の中の重なり（固定する列・見出しの z-index）を表の中に閉じる。閉じないと、欄を縦にスクロール
     したとき表の見出しが欄の見出し（.panel-h・z-index: 2）の上に出る（#2527） */
  .tbl-wrap { overflow-x: auto; isolation: isolate; container-type: inline-size; }
  /* 幅を決め打ちしない（#2934）。題名の列が残りの幅を使い（width: 100%; max-width: 0）、「…」で切る。全文はツールチップ */
  #board { border-collapse: collapse; width: 100%; font-size: var(--ap-font-sm); }
  #board th { font-size: var(--ap-font-xs); font-weight: 600; color: var(--ap-muted); text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--ap-line);
              white-space: nowrap; background: var(--ap-surface-2); position: sticky; top: 0; z-index: 2; }
  #board td { padding: 0 6px; height: var(--ap-row-dense); border-bottom: 1px solid var(--ap-line-soft); white-space: nowrap; vertical-align: middle; }
  #board tr:hover td { background: var(--ap-tint-1); }
  #board td.title { width: 100%; max-width: 0; min-width: 80px; position: relative; }
  /* 切るのは題名だけ。EPIC の「19/25」・Size・印は題名の右に残す */
  #board td.title .tx { display: flex; align-items: baseline; min-width: 0; white-space: nowrap; }
  #board td.title .tx > :first-child { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  #board td.title .tx > :not(:first-child) { flex: none; margin-left: 5px; }
  #board tr.epic td.title .tx > :first-child { font-weight: 600; }
  /* 左端の優先度の帯（4px・灰色の濃さ）。P の文字は題名のツールチップと ⋯ に出す */
  #board th.band, #board td.band { padding: 0; width: 4px; min-width: 4px; position: relative; }
  #board td.band i { position: absolute; inset: 0; background: var(--bc, transparent); }
  .band-p0 { --bc: var(--ap-band-p0); } .band-p1 { --bc: var(--ap-band-p1); } .band-p2 { --bc: var(--ap-band-p2); } .band-p3 { --bc: var(--ap-band-p3); }
  /* いちばんよく押す Issue のリンクは左端の自分の列に置く（#2471）。PR は番号の右の小さな印（#2934） */
  #board td.links { width: 5.5em; }
  /* Issue は番号で見せる（等幅・薄い文字、乗せると本文の色と下線・design-system §5） */
  #board td.links .lk { display: inline-flex; align-items: center; font-size: var(--ap-font-xs); white-space: nowrap;
                        font-family: var(--ap-font-mono); font-variant-numeric: tabular-nums; color: var(--ap-faint); text-decoration: none; }
  #board td.links .lk:hover, #board td.links .lk:focus-visible { color: var(--ap-ink); text-decoration: underline; }
  #board td.links .prmark { margin-left: 4px; height: 16px; padding: 0 4px; border-radius: var(--ap-radius-sm); font-family: var(--ap-font-ui); font-size: 10px;
                            font-weight: 700; border: 1px solid var(--ap-line-strong); color: var(--ap-muted); vertical-align: 1px; }
  #board td.links .prmark.pr-conflict { border-color: var(--ap-conflict); color: var(--ap-conflict); outline: none; }
  #board tr.kid td { background: var(--ap-surface-2); }
  #board tr.kid td.title { padding-left: 20px; }
  /* EPIC の進み（#2934）: 列を使わず、題名の下の 2px の線と、題名のすぐ右の「19/25」 */
  .epcount { font-size: var(--ap-font-xs); color: var(--ap-muted); font-weight: 400; margin-left: 6px; font-variant-numeric: tabular-nums; }
  .epbar { position: absolute; left: 6px; right: 6px; bottom: 3px; height: 2px; background: var(--ap-track); border-radius: 2px; overflow: hidden; }
  .epbar > i { display: block; height: 100%; background: var(--ap-done); }
  /* 「いま」の列（#2934）: 状態の点（色 + 形）と、行ごとにいちばん大事な一言 */
  #board td.now { width: 150px; max-width: 150px; overflow: hidden; }
  #board th.now select { font: inherit; font-weight: 400; color: var(--ap-muted); background: transparent; border: 0; padding: 0 2px; margin-left: 2px; }
  .nowc { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; color: var(--ap-ink-2); font-size: var(--ap-font-xs); vertical-align: middle; }
  .nowc .dot { width: 9px; height: 9px; }
  .nowc .t { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .nowc .who { font-weight: 600; color: var(--ap-human); }
  .nowc .ilink { color: inherit; font-family: inherit; }
  .nowc.k-none .t, .nowc.k-status .t { color: var(--ap-muted); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  #board td.title .sub2 { display: none; }
  /* ⋯ はいつも右端に固定し、左に地の色のぼかし（14px）を付ける（#2934） */
  #board th.mcell, #board td.mcell { position: sticky; right: 0; z-index: 1; background: var(--ap-surface); padding-left: 14px; width: 1%; }
  #board th.mcell { z-index: 3; background: var(--ap-surface-2); }
  #board tr.kid > td.mcell { background: var(--ap-surface-2); }
  #board tr:hover > td.mcell { background: linear-gradient(var(--ap-tint-1), var(--ap-tint-1)) var(--ap-surface); }
  #board td.mcell::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 14px; pointer-events: none;
                            background: linear-gradient(to right, transparent, var(--ap-surface)); }
  #board tr.kid > td.mcell::before { background: linear-gradient(to right, transparent, var(--ap-surface-2)); }
  /* AI が動いている sub-issue の行（#3263・案 C）: 淡い AI の地・左の線・左から右へ流れる光。
     EPIC の行は点だけ。ただし処理中の子が画面に出ていない（閉じている）ときは、EPIC の行にも同じ効果を掛ける（#3531）。
     光は行（tr）の背景に流し、セルは透かす。⋯ の固定の列は下が透けないよう、同じ地を塗る */
  #board tr.ai-run { background-color: var(--ap-ai-row);
    background-image: linear-gradient(90deg, transparent 0%, color-mix(in oklab, var(--ap-ai) 18%, transparent) 50%, transparent 100%);
    background-size: 40% 100%; background-repeat: no-repeat; animation: aiSweep calc(var(--ap-motion-sweep) * 1.5) linear infinite;
    animation-delay: var(--sweep-delay, 0ms); }
  #board tr.ai-run > td { background: transparent; }
  #board tr.ai-run:hover > td { background: var(--ap-tint-1); }
  #board tr.ai-run > td.mcell { background: var(--ap-ai-row); }
  #board tr.ai-run:hover > td.mcell { background: linear-gradient(var(--ap-tint-1), var(--ap-tint-1)) var(--ap-ai-row); }
  #board tr.ai-run > td.mcell::before { background: linear-gradient(to right, transparent, var(--ap-ai-row)); }
  #board tr.ai-run td.band i { background: var(--ap-ai); }
  @keyframes aiSweep { from { background-position: -60% 0; } to { background-position: 160% 0; } }
  @media (prefers-reduced-motion: reduce) { #board tr.ai-run { animation: none; background-image: none; } }
  /* とても狭いとき（欄が約 440px 未満）は、「いま」を題名の下の小さな 2 行目に回す（行の高さ 30px → 44px） */
  @container (max-width: 440px) {
    #board th.now, #board td.now { display: none; }
    #board tbody td { height: var(--ap-row-two); }
    #board td.title .sub2 { display: block; line-height: 1.3; padding-bottom: 5px; overflow: hidden; }
  }
  .board-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: var(--ap-font-xs); color: var(--ap-muted); padding: 6px 12px; }
  .board-legend span { display: inline-flex; align-items: center; gap: 4px; }
  .board-legend i { width: 4px; height: 14px; display: inline-block; background: var(--bc); border-radius: 1px; }
  .exp { border: 0; background: transparent; color: var(--ap-muted); width: 20px; padding: 0; font-size: 12px; }
  .exp[aria-expanded="true"] { transform: rotate(90deg); }
  .bar { display: inline-block; width: 48px; height: 4px; border-radius: 2px; background: var(--ap-track); overflow: hidden; vertical-align: middle; }
  .bar > i { display: block; height: 100%; background: var(--ap-done); }
  .size-badge { display: inline-block; min-width: 1.1rem; padding: 0 .35rem; border-radius: .3rem; font-size: var(--ap-font-xs); font-weight: 700; text-align: center; margin-left: 4px; }
  .size-s { background: var(--ap-size-s-wash); color: var(--ap-size-s); }
  .size-m { background: var(--ap-size-m-wash); color: var(--ap-size-m); }
  .size-l { background: var(--ap-size-l-wash); color: var(--ap-size-l); }
  .pr-conflict { border-radius: .3rem; outline: 2px solid var(--ap-conflict-strong); outline-offset: -1px; }
  button.prmenu-btn { font-size: .62rem; padding: 0 .3rem; line-height: 1.3; border: 1px solid var(--ap-line-strong); background: var(--ap-surface);
                      color: var(--ap-ink-soft); border-radius: .3rem; }
  button.prmenu-btn[aria-expanded="true"] { background: var(--ap-selected); color: var(--ap-on-solid); border-color: var(--ap-selected); }
  #prmenu { position: fixed; z-index: 45; display: none; min-width: 11rem; background: var(--ap-surface); border: 1px solid var(--ap-line-strong);
            border-radius: var(--ap-radius-md); box-shadow: 0 6px 18px var(--ap-shadow-menu); padding: .25rem 0; font-size: var(--ap-font-sm); }
  #prmenu.open { display: block; }
  #prmenu a { display: flex; gap: .4rem; align-items: baseline; padding: .25rem .7rem; color: var(--ap-ink); white-space: nowrap; text-decoration: none; }
  #prmenu a:hover { background: var(--ap-surface-2); }
  #prmenu .pm-state { margin-left: auto; font-size: var(--ap-font-xs); color: var(--ap-muted); }
  /* コピーできた行を一瞬光らせる（#1213）。再描画で作り直されても animation-delay で経過分から続ける */
  @keyframes copied-flash { from { background-color: var(--ap-flash); } }
  #board tr.copied-row > td { animation: copied-flash 1.2s ease-out; animation-delay: var(--flash-delay, 0ms); }
  /* ---- 並べ方 ----
     幅の広い画面: ページはスクロールせず、左右の列の中だけが動く。900px 未満: タブで 1 欄ずつ。 */
  .tabs { display: none; }
  .tab { display: inline-flex; align-items: center; gap: 8px; border: 1px solid transparent; border-bottom: 0; background: transparent;
         border-radius: var(--ap-radius-md) var(--ap-radius-md) 0 0; padding: 6px 12px; font-size: var(--ap-font-md); color: var(--ap-muted); margin-bottom: -1px; }
  .tab[aria-selected="true"] { background: var(--ap-surface); border-color: var(--ap-line); color: var(--ap-ink); font-weight: 600; }
  .tab .cnt { font-size: var(--ap-font-xs); border-radius: 999px; padding: 0 7px; background: var(--ap-idle-wash); color: var(--ap-muted); font-weight: 600; }
  .tab .cnt.hum { background: var(--ap-human-wash); color: var(--ap-human); }
  .tab .cnt.has { background: var(--ap-notice-wash); color: var(--ap-notice); }
  .stage { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .stage > section:focus { outline: none; }
  .stage > section.flash { box-shadow: 0 0 0 3px color-mix(in oklab, var(--ap-human) 45%, transparent); }
  @media (min-width: 900px) {
    body { height: 100vh; overflow: hidden; }
    .app { height: 100vh; min-height: 0; }
    /* 幅は作業机の割合（--desk-w）。仕切り（.split）が左右の間の 12px を受け持つ（#2681） */
    .stage { flex: 1; min-height: 0; display: grid; column-gap: 0; grid-template-columns: var(--desk-w, 36%) 12px minmax(0, 1fr); }
    .stage > section { overflow: auto; min-height: 0; }
  }
  @media (max-width: 899px) {
    .tabs { display: flex; flex-wrap: wrap; gap: 2px; border-bottom: 1px solid var(--ap-line); margin-bottom: -10px; }
    .stage > section { display: none; border-top-left-radius: 0; }
    .stage > section.on { display: block; }
    .topline { flex-wrap: wrap; row-gap: 4px; }
    .topline .sp { display: none; }
    .keyhint { display: none; }
  }
  /* 1 行に収める: 題名だけを … で切り、#番号は残す */
  .t1 { flex: 1 1 0; min-width: 0; display: flex; align-items: baseline; gap: 6px; }
  .t1 .tt { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .t1 .ilink, .t1 .small { flex: none; white-space: nowrap; }
  .gprio { font-size: var(--ap-font-xs); font-weight: 600; color: var(--ap-faint); }
  .gprio.p0, .gprio.p1 { color: var(--ap-ink); }
  /* ---- 作業机の「すること」（#2466・docs/autopilot/design-system.md） ---- */
  .a-check { --c: var(--ap-act-check); --w: var(--ap-act-check-wash); }
  .a-answer { --c: var(--ap-human); --w: var(--ap-human-wash); }
  .a-go, .a-decompose, .a-start { --c: var(--ap-act-go); --w: var(--ap-act-go-wash); }
  .a-hand { --c: var(--ap-act-hand); --w: var(--ap-act-hand-wash); }
  .a-idle, .a-handed { --c: var(--ap-idle); --w: var(--ap-idle-wash); }
  .fy-sum { font-weight: 400; margin-left: 6px; }
  .fy-sec { border-bottom: 1px solid var(--ap-line); }
  .fy-sec-h { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; padding: 8px 16px 4px; }
  .fy-sec-h .verb { font-weight: 700; color: var(--c); }
  .fy-sec-h .why { flex-basis: 100%; font-size: var(--ap-font-xs); color: var(--ap-muted); }
  /* 行は 2 行（#2483）: 1 行目は種類の札と題名だけ（題名を読ませる）、2 行目に番号・優先度・ボタン */
  .fy-row { display: flex; flex-direction: column; gap: 2px; padding: 8px 16px; min-width: 0;
            border-top: 1px solid var(--ap-line-soft); }
  .fy-sec-h + .fy-row { border-top: 0; }
  .fy-title { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
  .fy-title .tt { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fy-title .epicchip { flex: none; margin-right: 0; }
  .fy-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
  .fy-meta .ilink, .fy-meta .small, .fy-meta .gprio, .fy-meta .fy-pr { flex: none; white-space: nowrap; }
  .fy-meta .fy-pr { color: var(--ap-faint); }
  .fy-meta .epicchip { margin-right: 0; }
  .fy-state { font-size: var(--ap-font-sm); color: var(--ap-ink-2); overflow-wrap: anywhere; }
  .fy-happens { font-size: var(--ap-font-xs); color: var(--ap-muted); overflow-wrap: anywhere; }
  .fy-state .ilink, .fy-happens .ilink, .fy-confirm .ilink { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .epicchip { font-size: 11px; color: var(--ap-muted); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-sm); padding: 0 4px; margin-right: 4px; }
  .vbtn { font-size: var(--ap-font-xs); font-weight: 700; border-radius: var(--ap-radius-md); padding: 3px 10px; white-space: nowrap;
          background: var(--w); color: var(--c); border: 1px solid var(--c); }
  .fy-confirm { margin-top: 4px; background: var(--ap-surface-2); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md);
                padding: 8px 10px; font-size: var(--ap-font-sm); display: flex; flex-direction: column; gap: 6px; }
  .fy-confirm .cbtns { display: flex; flex-wrap: wrap; gap: 6px; }
  /* ---- 🤝 手伝ってほしい（worker の頼み・#3821・docs/autopilot/design-system.md） ---- */
  .as-ahead { font-size: var(--ap-font-sm); background: var(--ap-done-wash); color: var(--ap-done); border-radius: var(--ap-radius-sm); padding: 2px 8px; overflow-wrap: anywhere; }
  .as-detail { margin: 4px 0 0; padding-top: 6px; border-top: 1px dashed var(--ap-line); font-size: var(--ap-font-sm); overflow-wrap: anywhere; }
  .as-detail dt { font-size: var(--ap-font-xs); font-weight: 600; color: var(--ap-muted); margin-top: 4px; }
  .as-detail dd { margin: 0; }
  .as-detail ol { margin: 2px 0; padding-left: 20px; }
  .as-tog { align-self: flex-start; border: 0; background: none; padding: 0; min-height: 24px; font-size: var(--ap-font-xs); color: var(--ap-muted); text-decoration: underline; }
  .as-pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 40vh; overflow: auto; font: var(--ap-font-xs)/1.5 var(--ap-font-mono, ui-monospace, monospace);
            background: var(--ap-surface); border: 1px solid var(--ap-line-soft); border-radius: var(--ap-radius-sm); padding: 8px; }
  .fy-fold > summary { cursor: pointer; padding: 8px 16px; font-size: var(--ap-font-sm); color: var(--ap-muted); }
  /* ---- 「作業机」の開け閉めと仕切り（幅の広い画面だけ・#2681） ---- */
  .paneltoggle { display: none; padding: 2px 5px; margin-left: -4px; color: var(--ap-muted); }
  .paneltoggle svg.i { width: 16px; height: 16px; }
  .rail { display: none; }
  .split { display: none; }
  @media (min-width: 900px) {
    .stage { transition: grid-template-columns var(--ap-motion-pane) ease; }
    .stage.dragging { transition: none; user-select: none; cursor: col-resize; }
    .paneltoggle { display: inline-flex; }
    .stage.inbox-closed { grid-template-columns: var(--ap-rail-w) 12px minmax(0, 1fr); }
    .split { position: relative; display: flex; justify-content: center; cursor: col-resize; touch-action: none; outline: none; }
    .split::before { content: ""; width: 2px; border-radius: 2px; margin-block: 8px; background: transparent; transition: background .12s; }
    .split:hover::before, .split:focus-visible::before, .stage.dragging .split::before { background: var(--ap-ai); }
    .split .grip { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 6px; height: 28px; border-radius: 3px;
                   background: var(--ap-line-strong); }
    .split:hover .grip, .split:focus-visible .grip, .stage.dragging .split .grip { background: var(--ap-ai); }
    .split .tip { position: absolute; top: 8px; left: 14px; z-index: 3; white-space: nowrap; font-size: 11px; background: var(--ap-ink); color: var(--ap-surface);
                  padding: 2px 8px; border-radius: var(--ap-radius-md); pointer-events: none; opacity: 0; transition: opacity .12s; }
    .split:hover .tip, .split:focus-visible .tip { opacity: 1; }
    .stage.dragging .split .tip { opacity: 0; }
    .split .readout { position: absolute; bottom: 10px; left: 14px; z-index: 3; font-size: 11px; font-family: var(--ap-font-mono); background: var(--ap-surface);
                      border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); padding: 1px 6px; color: var(--ap-muted); white-space: nowrap; }
    .stage.inbox-closed #inbox-body { display: none; }
    .stage.inbox-closed #sec-inbox { overflow: hidden; }
    .stage.inbox-closed .rail { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; height: 100%;
             padding: 9px 0; border: 0; border-radius: var(--ap-radius-md); background: transparent; color: var(--ap-muted); }
    .rail:hover { background: var(--ap-surface-2); }
    .rail > svg.i { width: 16px; height: 16px; }
    .rail #railbadges { display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .rb { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 28px; padding: 4px 2px; border-radius: var(--ap-radius-md);
          background: var(--w); color: var(--c); font-weight: 600; }
    .rb b { font-size: var(--ap-font-sm); }
    .rb span { font-size: 11px; writing-mode: vertical-rl; letter-spacing: .05em; }
    .rb.zero { background: transparent; color: var(--ap-faint); font-weight: 400; }
  }
  @media (prefers-reduced-motion: reduce) { .stage { transition: none; } }
  /* ---- 横から開く欄・メニュー・お知らせ ---- */
  .scrim { position: fixed; inset: 0; z-index: 29; background: var(--ap-overlay); }
  .drawer { position: fixed; z-index: 30; top: 0; right: 0; bottom: 0; width: min(560px, 100%); background: var(--ap-surface);
            border-left: 1px solid var(--ap-line); box-shadow: 0 6px 24px var(--ap-shadow-menu); display: flex; flex-direction: column; }
  .drawer[hidden], .scrim[hidden], .menu[hidden] { display: none; }
  .drawer-h { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--ap-line-soft); }
  .drawer-h h3 { margin: 0; font-size: var(--ap-font-lg); flex: 1; }
  .drawer-b { overflow: auto; flex: 1; }
  #histt { border-collapse: collapse; width: 100%; font-size: var(--ap-font-sm); }
  #histt th, #histt td { padding: 4px 10px; border-bottom: 1px solid var(--ap-line-soft); text-align: left; vertical-align: top; }
  #histt th { font-size: var(--ap-font-xs); color: var(--ap-muted); background: var(--ap-surface-2); }
  #learntasks { margin: 0; padding: 12px 16px; }
  .menu { position: fixed; z-index: 35; min-width: 220px; background: var(--ap-surface); border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md);
          box-shadow: 0 6px 24px var(--ap-shadow-menu); padding: 4px; display: flex; flex-direction: column; }
  .menu button, .menu a { display: flex; gap: 8px; align-items: center; text-align: left; border: 0; background: transparent; padding: 6px 10px;
                          border-radius: var(--ap-radius-sm); font-size: var(--ap-font-sm); text-decoration: none; color: var(--ap-ink); }
  .menu button:hover:not(:disabled), .menu a:hover { background: var(--ap-surface-2); }
  .menu .note { font-size: var(--ap-font-xs); color: var(--ap-faint); margin-left: auto; padding-left: 12px; }
  .menu .menu-note { font-size: var(--ap-font-xs); color: var(--ap-muted); padding: 2px 10px 6px; }
  .menu hr { border: 0; border-top: 1px solid var(--ap-line-soft); margin: 4px 0; width: 100%; }
  /* 行の ⋯ の優先度（#2934）: 見出しと P0〜P3 の 4 つのボタン。いまの値を押した形にする */
  .menu .menu-hd { font-size: var(--ap-font-xs); color: var(--ap-muted); padding: 4px 10px 0; }
  .menu .prios { display: flex; gap: 4px; padding: 4px 10px 6px; }
  .menu .prios button { flex: 1; justify-content: center; border: 1px solid var(--ap-line-strong); padding: 2px 0; font-size: var(--ap-font-xs);
                        font-family: var(--ap-font-mono); }
  .menu .prios button[aria-checked="true"] { background: var(--ap-ink); color: var(--ap-surface); border-color: var(--ap-ink); }
  /* 置き場は左右 16px まで広げ、トーストを下の中央に並べる（design-system.md 11 節・#3031）。left: 50% で置くと、
     使える幅が画面の半分になり、狭い幅で文が 1〜3 文字ずつ折り返した。置き場の空いたところは下の画面を押せるようにする */
  #toasts { position: fixed; z-index: 70; left: 16px; right: 16px; bottom: calc(40px + env(safe-area-inset-bottom, 0px));
            display: flex; flex-direction: column; gap: 6px; align-items: center; pointer-events: none; }
  /* 幅の上限は画面の半分か 560px の大きいほう（置き場の幅まで）。1120px 以上は left: 50% のときと同じ幅になる */
  .toast { background: var(--ap-ink); color: var(--ap-surface); padding: 8px 16px; border-radius: var(--ap-radius-md); font-size: var(--ap-font-sm);
           display: flex; align-items: center; gap: 10px; max-width: min(100%, max(50vw, 560px)); pointer-events: auto; }
  .toast.err { background: var(--ap-stop); color: var(--ap-on-solid); }
  .toast .tx-close { border: 0; background: transparent; color: inherit; padding: 0 2px; font-size: var(--ap-font-sm); cursor: pointer; }
  /* 狭い幅（スマホ・tmux の横のペイン）: 左右 8px まで広げ、文とボタンが並ばなければボタンを下の行に回す */
  @media (max-width: 599px) { #toasts { left: 8px; right: 8px; }
    .toast { max-width: 100%; flex-wrap: wrap; justify-content: flex-end; row-gap: 6px; }
    .toast > span { flex: 1 1 12em; min-width: 0; overflow-wrap: anywhere; } }
  /* ---- 操作の 4 つの状態（design-system.md 11 節・#2874）: 押した直後に回る印、成功で地を一瞬光らせる ---- */
  button.op-busy { position: relative; cursor: progress; color: transparent !important; }
  button.op-busy > * { visibility: hidden; }
  button.op-busy::after { content: ''; position: absolute; left: 50%; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; box-sizing: border-box;
                          border: 2px solid var(--ap-line-strong); border-top-color: var(--ap-ink-soft); border-radius: 50%; animation: spin .8s linear infinite; }
  button.op-ok { animation: op-ok-flash ${OP_FLASH_MS}ms ease-out; }
  @keyframes op-ok-flash { from { background-color: var(--ap-flash); } }
  .opbusy { display: inline-block; margin-left: 4px; padding: 0 6px; border-radius: var(--ap-radius-pill); font-size: var(--ap-font-xs);
            color: var(--ap-ai); background: var(--ap-ai-wash); white-space: nowrap; }
  @media (prefers-reduced-motion: reduce) { button.op-busy::after { animation-duration: 2.4s; } button.op-ok { animation: none; } }
  /* ---- 失敗の一覧と「AI に調べてもらう」（design-system.md 11 節・#2875） ---- */
  .failpill { border: 1px solid var(--ap-stop); background: var(--ap-stop-wash); color: var(--ap-stop); border-radius: var(--ap-radius-pill);
              padding: 1px 10px; font-size: var(--ap-font-sm); font-weight: 600; cursor: pointer; white-space: nowrap; }
  .failpill[hidden] { display: none; }
  .drawer.fail { width: min(520px, 100%); }
  #failclear[hidden] { display: none; }
  .fl-row { padding: 10px 16px; border-bottom: 1px solid var(--ap-line-soft); display: flex; flex-direction: column; gap: 4px; font-size: var(--ap-font-sm); }
  .fl-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; }
  .fl-at { font-family: var(--ap-font-mono); font-variant-numeric: tabular-nums; color: var(--ap-muted); font-size: var(--ap-font-xs); }
  .fl-op code { font-size: var(--ap-font-xs); color: var(--ap-muted); background: var(--ap-code-bg); padding: 0 .3rem; border-radius: .2rem; margin-left: 4px; }
  .fl-err { color: var(--ap-stop); overflow-wrap: anywhere; }
  .fl-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 2px; }
  .fl-copied { color: var(--ap-muted); font-size: var(--ap-font-xs); }
  .fl-local { color: var(--ap-faint); font-size: var(--ap-font-xs); }
  .toast .tx-open { border: 1px solid currentColor; background: transparent; color: inherit; border-radius: var(--ap-radius-sm); padding: 0 8px;
                    font-size: var(--ap-font-xs); cursor: pointer; white-space: nowrap; }
  #failmodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 55; }
  #failmodal.open { display: flex; }
  #failmodal .mbox { width: min(92vw, 46rem); }
  #failmodal .body { padding: 12px 14px; overflow: auto; display: flex; flex-direction: column; gap: 10px; font-size: var(--ap-font-sm); line-height: 1.55; }
  #failmodal textarea { width: 100%; min-height: 40vh; border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); background: var(--ap-surface-2);
                        color: var(--ap-ink); padding: 8px 10px; font-family: var(--ap-font-mono); font-size: var(--ap-font-xs);
                        resize: vertical; box-sizing: border-box; }
  #failmodal .acts { display: flex; gap: 8px; justify-content: flex-end; }
  /* ---- 下の帯（稼働バージョン + 更新バッジ #885） ---- */
  footer { display: flex; align-items: center; gap: .6rem; padding: 4px 2px 8px; color: var(--ap-muted); font-size: var(--ap-font-xs); }
  footer .ver code { background: var(--ap-code-bg); padding: 0 .3rem; border-radius: .2rem; }
  footer .upd-badge { padding: .05rem .55rem; font-size: var(--ap-font-xs); border: 1px solid var(--ap-update-line); background: var(--ap-update);
                      color: var(--ap-on-solid); font-weight: 600; border-radius: .3rem; }
  /* 共有の node_modules と develop の lock のずれ（#4088）。人間待ちではないので、更新の札より控えめにする */
  footer .deps-badge { padding: .05rem .55rem; font-size: var(--ap-font-xs); border-radius: var(--ap-radius-sm); border: 1px solid var(--ap-usage-warn);
                       background: transparent; color: var(--ap-usage-warn-ink); white-space: nowrap; cursor: pointer; }
  /* 読み取りのトークンを使い切って Bot で読んでいるあいだの帯（#2690） */
  footer .readfb { padding: .05rem .55rem; border-radius: var(--ap-radius-sm); border: 1px solid var(--ap-usage-warn); color: var(--ap-usage-warn-ink); white-space: nowrap; }
  /* daemon の動作ログの最新の行（#2668）。入りきらないときは … で切り、押すと全文 */
  footer .dlog { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; cursor: pointer;
                 background: none; border: 0; padding: 0; color: inherit; font: inherit; text-align: left; }
  footer .dlog:focus-visible { outline: 2px solid var(--ap-focus); outline-offset: 2px; border-radius: var(--ap-radius-sm); }
  footer .dlog .dlog-at { color: var(--ap-faint); font-variant-numeric: tabular-nums; margin-right: .4rem; }
  footer .dlog.fresh .dlog-at { color: var(--ap-ink); }
  /* ---- モーダル（log・更新手順） ---- */
  #modal, #updmodal, #apimodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 50; }
  #apimodal.open { display: flex; }
  #apimodal .mbox { width: min(94vw, 52rem); }
  #apimodal .body { padding: .6rem 1rem 1rem; overflow: auto; font-size: var(--ap-font-sm); line-height: 1.5; }
  #apimodal h4 { margin: .8rem 0 .3rem; }
  #apimodal table.apiu { border-collapse: collapse; width: 100%; }
  #apimodal table.apiu th, #apimodal table.apiu td { border-bottom: 1px solid var(--ap-line-soft); padding: .2rem .4rem; text-align: left; white-space: nowrap; }
  #apimodal table.apiu td.warn { color: var(--ap-stop); font-weight: 600; }
  #apimodal .tblx { overflow-x: auto; }
  #updmodal { z-index: 60; }
  #modal.open, #updmodal.open { display: flex; }
  .mbox { background: var(--ap-surface); color: var(--ap-ink); width: min(92vw, 70rem); max-height: 85vh; border-radius: var(--ap-radius-md);
          display: flex; flex-direction: column; overflow: hidden; }
  #updmodal .mbox { width: min(92vw, 44rem); }
  .mbox-h { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--ap-line-soft); }
  .mbox-h h3 { margin: 0; font-size: var(--ap-font-md); flex: 1; }
  #modal pre { margin: 0; padding: .8rem; overflow: auto; white-space: pre-wrap; font-size: .78rem; flex: 1; background: var(--ap-term-bg); color: var(--ap-term-ink); }
  #updmodal .body { padding: .9rem 1rem; overflow: auto; font-size: var(--ap-font-sm); line-height: 1.55; }
  #updmodal ol { margin: .3rem 0 .8rem; padding-left: 1.3rem; }
  #updmodal code { background: var(--ap-code-bg); padding: 0 .3rem; border-radius: .2rem; }
  #updmodal .cmd { display: block; background: var(--ap-term-bg); color: var(--ap-term-ink); padding: .4rem .6rem; border-radius: .3rem;
                   margin: .3rem 0; white-space: pre-wrap; word-break: break-all; }
  #updmodal .commits { margin: .4rem 0 0; border-top: 1px solid var(--ap-line); padding-top: .5rem; }
  #updmodal .primary { background: var(--ap-primary); color: var(--ap-on-solid); border: 1px solid var(--ap-primary-line); padding: .1rem .5rem; border-radius: .3rem; }
  /* ---- 「AI に直してもらう」: 指摘を見て直してほしいことを書く（#2415） ---- */
  #fixmodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 55; }
  #fixmodal.open { display: flex; }
  #fixmodal .mbox { width: min(92vw, 46rem); }
  #fixmodal .body { padding: 12px 14px; overflow: auto; display: flex; flex-direction: column; gap: 10px; font-size: var(--ap-font-sm); line-height: 1.55; }
  #fixmodal .fx-sum { color: var(--ap-muted); }
  #fixmodal .md { border: 1px solid var(--ap-line-soft); border-radius: var(--ap-radius-md); padding: 4px 12px; max-height: 40vh; overflow: auto; }
  #fixmodal .md h4, #fixmodal .md h5, #fixmodal .md h6 { margin: .7rem 0 .2rem; font-size: var(--ap-font-sm); }
  #fixmodal .md p, #fixmodal .md ul, #fixmodal .md ol, #fixmodal .md blockquote, #fixmodal .md pre { margin: .35rem 0; }
  #fixmodal .md ul, #fixmodal .md ol { padding-left: 1.3rem; }
  #fixmodal .md blockquote { border-left: 3px solid var(--ap-line); padding-left: .6rem; color: var(--ap-muted); }
  #fixmodal .md code { background: var(--ap-code-bg); padding: 0 .3rem; border-radius: .2rem; }
  #fixmodal .md pre { background: var(--ap-code-bg); padding: .4rem .6rem; border-radius: .3rem; overflow: auto; }
  #fixmodal .md pre code { padding: 0; }
  #fixmodal .md a { color: var(--ap-link); }
  #fixmodal label { font-weight: 600; }
  #fixmodal textarea { width: 100%; min-height: 96px; border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); background: var(--ap-surface);
                       color: var(--ap-ink); padding: 8px 10px; font: inherit; font-size: var(--ap-font-md); resize: vertical; box-sizing: border-box; }
  #fixmodal .acts { justify-content: flex-end; }
  /* ---- 「確認の結果を書く」: リリース確認の観点ごとに OK / NG（#2430）。#fixmodal と同じ部品 ---- */
  #relmodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 55; }
  #relmodal.open { display: flex; }
  #relmodal .mbox { width: min(92vw, 46rem); }
  #relmodal .body { padding: 12px 14px; overflow: auto; display: flex; flex-direction: column; gap: 10px; font-size: var(--ap-font-sm); line-height: 1.55; }
  #relmodal .fx-sum { color: var(--ap-muted); }
  #relmodal .fx-sum a { color: var(--ap-link); }
  #relmodal .rpt { border: 1px solid var(--ap-line-soft); border-radius: var(--ap-radius-md); padding: 6px 12px; display: flex; flex-direction: column; gap: 6px; }
  #relmodal .rpt-h { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
  #relmodal .rpt-h b { flex: 1 1 12rem; }
  #relmodal .md { color: var(--ap-muted); }
  #relmodal .md p, #relmodal .md ul, #relmodal .md ol { margin: .2rem 0; }
  #relmodal .md ul, #relmodal .md ol { padding-left: 1.3rem; }
  #relmodal .md code { background: var(--ap-code-bg); padding: 0 .3rem; border-radius: .2rem; }
  #relmodal .md a { color: var(--ap-link); }
  #relmodal .vd { display: inline-flex; gap: 4px; }
  #relmodal .vd button[aria-pressed="true"].ok { background: var(--ap-primary); color: var(--ap-on-solid); border-color: var(--ap-primary-line); }
  #relmodal .vd button[aria-pressed="true"].ng { background: var(--ap-stop); color: var(--ap-on-solid); border-color: var(--ap-stop); }
  #relmodal label { font-weight: 600; }
  #relmodal textarea { width: 100%; min-height: 48px; border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); background: var(--ap-surface);
                       color: var(--ap-ink); padding: 6px 10px; font: inherit; font-size: var(--ap-font-md); resize: vertical; box-sizing: border-box; }
  #relmodal #relnote { min-height: 80px; }
  #relmodal .acts { justify-content: flex-end; }
${LEARN_TASKS_CSS}</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="goGrad" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" style="stop-color:var(--ap-go-1)"/><stop offset=".35" style="stop-color:var(--ap-go-2)"/>
    <stop offset=".65" style="stop-color:var(--ap-go-3)"/><stop offset="1" style="stop-color:var(--ap-go-5)"/>
  </linearGradient>
</defs></svg>
<div class="app">
<header class="panel topline" id="topline">
  <h1><img class="logo" src="${ICON_HEADING_40}" width="20" height="20" alt="">autopilot</h1>
  <span id="state" class="st c-idle" data-testid="monitor-state"><span class="dot ring"></span><b>…</b></span><span id="statenote" class="k"></span>
  <button type="button" class="chipm" id="workerchip" aria-haspopup="dialog" aria-expanded="false" aria-controls="limitpop" data-testid="monitor-workers"><span class="svcname">worker</span><span id="workers">—</span><span class="caret" aria-hidden="true">▾</span></button>
  <span id="usage" class="chipm usage" data-testid="monitor-usage"></span>
  <button type="button" id="ghapi" class="chipm" aria-haspopup="dialog" aria-expanded="false" aria-controls="apipop" data-testid="monitor-github-api"></button>
  <span class="sp"></span>
  <span class="tl-right">
  <span class="find" data-testid="monitor-find-wrap"><input id="q" type="search" autocomplete="off" placeholder="#番号・題名"
    aria-label="Issue・PR を探す（番号・PR の番号・ブランチ・題名）" title="Issue・PR を探す（#番号・PR の番号・ブランチ・題名 / ）" data-testid="monitor-find"><kbd>/</kbd></span>
  <button type="button" class="cbtn" data-drawer="hist" data-testid="badge-history" title="実行履歴" aria-label="実行履歴">${ICON_HISTORY}<span class="cnt" id="cnt-hist">0</span></button>
  <button type="button" class="cbtn" data-drawer="tasks" id="badge-tasks" data-testid="badge-tasks" title="タスク" aria-label="タスク">${ICON_TASKS}<span class="cnt" id="cnt-tasks">0</span></button>
  <button type="button" class="failpill" id="failpill" data-testid="failures-pill" hidden title="失敗した操作の一覧を開く">失敗 <span id="cnt-fail">0</span></button>
  <button type="button" class="ibtn" id="pause" title="新しい dispatch を止める（動いている worker は続ける）"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><g fill="currentColor"><rect x="3.5" y="2.5" width="3" height="11" rx="1"/><rect x="9.5" y="2.5" width="3" height="11" rx="1"/></g></svg>一時停止</button>
  <button type="button" class="ibtn" id="resume" title="再開" hidden><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 2.6v10.8c0 .6.7 1 1.2.6l8.3-5.4c.5-.3.5-1 0-1.3L5.2 2c-.5-.4-1.2 0-1.2.6Z"/></svg>再開</button>
  <button type="button" class="ibtn icon" id="globalmenubtn" data-menu-key="global" aria-haspopup="menu" aria-expanded="false" aria-label="autopilot の操作" data-testid="global-menu">${ICON_MORE}</button>
  </span>
</header>
<div id="limitpop" class="limitpop" role="dialog" aria-label="並列の上限" data-testid="limit-pop"></div>
<div id="globalmenu" class="menu" role="menu" hidden>
  <div class="menu-note" id="menuassignee" data-testid="menu-assignee"></div>
  <button type="button" role="menuitem" id="refreshboard" title="俯瞰ボードを今すぐ再取得（GraphQL 消費あり）">更新<span class="note">GitHub から読み直す</span></button>
  <button type="button" role="menuitem" id="ticknow" title="interval を待たず今すぐ 1 tick 実行">tick を 1 回走らせる</button>
  <hr>
  <button type="button" role="menuitem" id="csmake" data-testid="current-status-make">現在地を作る<span class="note">autopilot 全体を 1 枚に</span></button>
  <a role="menuitem" id="cslink" data-testid="current-status-link" target="_blank" rel="noopener" hidden>現在地を開く</a>
  <div class="menu-note" id="csnote" data-testid="current-status-updated"></div>
  <hr>
  <button type="button" role="menuitem" id="apiusage" data-testid="api-usage-open">API の使い方<span class="note">GitHub の API を何に使ったか</span></button>
</div>
<div id="alerts"></div>
<nav id="viewtabs" class="tabs" role="tablist" aria-label="表示する欄"></nav>
<div class="stage" id="stage">
  <section class="panel human on" id="sec-inbox" data-sec="inbox" tabindex="-1" data-testid="inbox">
    <button type="button" class="rail" id="inbox-rail" aria-expanded="false" aria-controls="inbox-body" title="作業机を開く ([)"
            aria-label="作業机を開く" data-testid="inbox-rail">${ICON_DESK}<span id="railbadges"></span></button>
    <div id="inbox-body">
    <div class="panel-h"><button type="button" class="ibtn icon paneltoggle" id="inboxtoggle" aria-expanded="true" aria-controls="inbox-body"
            title="作業机を閉じる ([)" aria-label="作業机を閉じる" data-testid="inbox-toggle">${ICON_SIDEBAR}</button>
      <h2>${ICON_DESK}作業机</h2><span class="small" id="inboxcount"></span><span class="sp"></span>
      <span class="fresh" id="deskfresh" data-testid="desk-fresh"></span><kbd>1</kbd></div>
    <div id="inbox-q" data-testid="inbox-questions"></div>
    ${BLOCKED_PANEL_HTML}
    <div id="inbox-learn" data-testid="inbox-learnings"></div>
    <div id="inbox-wait" data-testid="inbox-waits"></div>
    <div id="inbox-empty" class="empty" hidden>いま、作業机に載っているものはありません。</div>
    </div>
  </section>
  <div class="split" id="split" role="separator" aria-orientation="vertical" tabindex="0" aria-controls="sec-inbox"
       aria-valuemin="0" aria-valuemax="100" aria-valuenow="36" aria-label="作業机の幅" data-testid="desk-split">
    <span class="grip"></span><span class="tip">ドラッグで幅を変える · ダブルクリックで元に戻す</span></div>
  <section class="panel" id="sec-board" data-sec="board" tabindex="-1" data-testid="board-panel">
    <div class="panel-h"><h2>${ICON_LIST}Issues</h2><span class="small" id="boardcount"></span><span class="sp"></span>
      <span class="fresh" id="boardfresh" data-testid="board-fresh"></span><kbd>2</kbd></div>
    <div class="filter">
      <span id="chips"></span>
    </div>
    <div class="tbl-wrap"><table id="board"><thead><tr>
      <th class="band"></th><th></th><th>Issue</th><th>題名</th><th class="now">いま<select id="nowmode" data-testid="board-now-mode" aria-label="「いま」の列に出すもの">${NOW_MODES.map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join('')}</select></th><th class="mcell"></th>
    </tr></thead><tbody id="rows"><tr><td colspan="6" class="muted">読み込み中…</td></tr></tbody></table></div>
    <div class="board-legend" data-testid="board-legend">優先度の帯 ${['P0', 'P1', 'P2', 'P3'].map((p) => '<span><i class="band-' + p.toLowerCase() + '"></i>' + p + '</span>').join('')}</div>
  </section>
</div>
<footer id="footer">
  <span id="version" class="ver" title="稼働中コード（起動時のブランチ @ コミット）"></span>
  <button type="button" id="updbadge" class="upd-badge" style="display:none" title="tools/autopilot に更新があります">⬆️ 更新あり</button>
  <button type="button" id="depsbadge" class="deps-badge" style="display:none" title="共有の node_modules が develop の lock と違う版です">📦 依存のずれ</button>
  <span id="readfb" class="readfb" data-testid="read-fallback" role="status" hidden></span>
  <button type="button" id="dlog" class="dlog" data-testid="daemon-log" aria-expanded="false" aria-controls="dlogtip" aria-label="daemon のログ"></button>
  <span class="keyhint"><kbd>/</kbd> 探す · <kbd>[</kbd> 開け閉め · 数字キー <kbd>1</kbd> 作業机 <kbd>2</kbd> Issues <kbd>3</kbd> 実行履歴 <kbd>4</kbd> 学び・タスク</span>
</footer>
</div>
<div id="scrim" class="scrim" hidden></div>
<aside id="drawer" class="drawer" role="dialog" aria-label="横の欄" hidden data-testid="drawer">
  <div class="drawer-h"><h3 id="drawertitle"></h3><button type="button" class="ibtn" id="failclear" data-testid="failures-clear" hidden>すべて片づける</button><button type="button" class="ibtn" id="drawerclose">閉じる</button></div>
  <div class="drawer-b">
    <div id="pane-hist" data-pane="hist">
      <table id="histt"><thead><tr><th>時刻</th><th>Issue</th><th>Phase</th><th>結果</th><th>メモ</th></tr></thead>
        <tbody id="hist"><tr><td colspan="5" class="muted">（まだ実行履歴はありません）</td></tr></tbody></table>
    </div>
    <div id="pane-tasks" data-pane="tasks" hidden>${LEARN_TASKS_HTML}</div>
    <div id="pane-fail" data-pane="fail" hidden data-testid="failures-list"></div>
  </div>
</aside>
<div id="layer"></div>
<div id="toasts" aria-live="polite"></div>
<div id="failmodal" data-testid="failure-request-modal"><div class="mbox" role="dialog" aria-modal="true" aria-labelledby="failtitle">
  <div class="mbox-h"><h3 id="failtitle">AI に調べてもらう</h3><button type="button" class="ibtn" id="failmclose">✕ 閉じる</button></div>
  <div class="body">
    <div class="small muted">autopilot とは別の、人間と対話する Claude Code のセッションに貼って頼みます。秘密が伏せてあるか、頼む中身を確かめてからコピーしてください。</div>
    <textarea id="failreq" readonly data-testid="failure-request-text"></textarea>
    <div class="acts"><button type="button" class="ibtn" id="failmcancel">閉じる</button>
      <button type="button" class="go" id="failcopy" data-testid="failure-request-copy">コピー</button></div>
  </div>
</div></div>
<div id="updmodal"><div class="mbox">
  <div class="mbox-h"><h3 id="updtitle">⬆️ autopilot の更新</h3><button type="button" class="ibtn" id="updclose">✕ 閉じる</button></div>
  <div class="body" id="updbody"></div>
</div></div>
<div id="apimodal" data-testid="api-usage-modal"><div class="mbox" role="dialog" aria-modal="true" aria-labelledby="apititle">
  <div class="mbox-h"><h3 id="apititle">API の使い方</h3><button type="button" class="ibtn" id="apireload">↻ 更新</button><button type="button" class="ibtn" id="apiclose">✕ 閉じる</button></div>
  <div class="body"><div class="small muted">autopilot が GitHub の API を呼んだ記録（tmp/autopilot-api-ledger.jsonl）の集計です。点数の「推定」は前後の残りの差から出したもの。「autopilot の外」は、GitHub が数えた使用から autopilot の分を引いたものです。</div>
    <div class="tblx" id="apibody" data-testid="api-usage-body"></div></div>
</div></div>
<div id="usagepop" role="dialog" aria-label="Claude 使用量の詳細" class="usagepop"><div id="usagepopbody"></div></div>
<div id="apipop" role="dialog" aria-label="GitHub API の使いかた" class="usagepop" data-testid="api-pop"><div id="apipopbody"></div></div>
<div id="titletip" role="tooltip" class="titletip" hidden data-testid="title-tip"></div>
<div id="dlogtip" role="tooltip" class="titletip" hidden data-testid="daemon-log-tip"></div>
<div id="prmenu" role="menu"></div>
<div id="fixmodal" data-testid="fix-modal"><div class="mbox" role="dialog" aria-modal="true" aria-labelledby="fixtitle">
  <div class="mbox-h"><h3 id="fixtitle">AI に直してもらう</h3><button type="button" class="ibtn" id="fixclose">✕ 閉じる</button></div>
  <div class="body">
    <div id="fixfindings" data-testid="fix-findings"></div>
    <label for="fixnote">直してほしいこと</label>
    <textarea id="fixnote" data-testid="fix-note" placeholder="GitHub にコメントを書くように（例: FYI1 と FYI3 は直して。FYI2 はそのままで）"></textarea>
    <div class="small muted">PR にコメントとして残し、🙋 を外して AI に渡します。</div>
    <div class="acts"><button type="button" class="ibtn" id="fixcancel" data-testid="fix-cancel">やめる</button>
      <button type="button" class="go" id="fixsend" data-testid="fix-send" disabled>送って AI に直してもらう</button></div>
  </div>
</div></div>
<div id="relmodal" data-testid="release-modal"><div class="mbox" role="dialog" aria-modal="true" aria-labelledby="reltitle">
  <div class="mbox-h"><h3 id="reltitle">確認の結果を書く</h3><button type="button" class="ibtn" id="relclose">✕ 閉じる</button></div>
  <div class="body">
    <div id="relpoints" data-testid="release-points"></div>
    <label for="relnote">全体のコメント</label>
    <textarea id="relnote" data-testid="release-note" placeholder="観点に入らない気づき（直してほしいことは sub-issue になります）"></textarea>
    <div class="small muted">EPIC の Issue に結果をコメントとして残し、🙋 を外して AI に渡します。NG ごとに sub-issue を作ります。</div>
    <div class="acts"><button type="button" class="ibtn" id="relcancel" data-testid="release-cancel">やめる</button>
      <button type="button" class="go" id="relsend" data-testid="release-send" disabled>送る</button></div>
  </div>
</div></div>
<div id="modal"><div class="mbox">
  <div class="mbox-h"><h3 id="mtitle">log</h3><button type="button" class="ibtn" id="mreload">↻ 更新</button><button type="button" class="ibtn" id="mclose">✕ 閉じる</button></div>
  <pre id="mlog"></pre>
</div></div>
<script>
// トーストの長さ（design-system.md 11 節のトークン・#2874）。fetch の包みの「daemon とつながりません」も同じ値を使う
const TOAST_OK_MS = ${TOAST_OK_MS};
const TOAST_ERR_MS = ${TOAST_ERR_MS};
const OP_LABELS = ${JSON.stringify(OP_LABELS)};
// 書き込み（GET / HEAD 以外）の fetch に合言葉のヘッダを付ける（EPIC #2384 U3）。
// どの欄の fetch も通るように、ほかのスクリプトより先に window.fetch を 1 か所で包む。
// 合言葉は daemon が起動するたびに作り直す。開いたままのページが daemon の再起動をまたぐと
// 古い合言葉を送り続けて、どの書き込みも 403（forbidden: token）になる（押しても無反応に見える）。
// そこで 403 の token を受けたら、同じオリジンのページ（GET /）から新しい合言葉を読み直して 1 回だけやり直す。
(() => {
  const meta = document.querySelector('meta[name="autopilot-token"]');
  let token = meta ? meta.content : '';
  const origFetch = window.fetch.bind(window);
  // 作業机の中身を読み直すあいだを知らせる（見出しの「更新中…」・#2681）。どの欄の読み込みも同じ形で拾うためここで見る
  const DESK_READS = ['/board', '/blocked', '/learnings', '/tasks'];
  const deskEvent = (detail) => window.dispatchEvent(new CustomEvent('ap-desk-read', { detail }));
  const trackDeskRead = (p) => {
    deskEvent({ phase: 'start' });
    return p.then((res) => { deskEvent({ phase: 'end', ok: res.ok }); return res; },
      (e) => { deskEvent({ phase: 'end', ok: false }); throw e; });
  };
  const send = (input, opts) => {
    const headers = new Headers(opts.headers || {});
    headers.set('X-Autopilot-Token', token);
    return origFetch(input, { ...opts, headers });
  };
  const isStaleToken = async (res) => {
    if (res.status !== 403) return false;
    try { return /forbidden: token/.test((await res.clone().json()).error || ''); } catch (e) { return false; }
  };
  const refreshToken = async () => {
    const html = await origFetch('/', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''));
    const m = html.match(/<meta name="autopilot-token" content="([A-Za-z0-9_-]+)">/);
    if (!m) return false;
    token = m[1];
    if (meta) meta.content = token;
    return true;
  };
  window.fetch = async (input, init) => {
    const opts = init || {};
    const method = String(opts.method || (input && input.method) || 'GET').toUpperCase();
    const url = new URL(typeof input === 'string' ? input : (input && input.url) || '', location.href);
    if (method === 'GET' && url.origin === location.origin && DESK_READS.indexOf(url.pathname) >= 0) return trackDeskRead(origFetch(input, init));
    if (method === 'GET' || method === 'HEAD' || url.origin !== location.origin) return origFetch(input, init);
    const res = await send(input, opts);
    if (!(await isStaleToken(res))) return res;
    if (!(await refreshToken().catch(() => false))) return res;
    const retried = await send(input, opts);
    if (await isStaleToken(retried)) {
      const t = document.createElement('div');
      t.className = 'toast err';
      t.textContent = 'daemon とつながりません。ページを読み直してください';
      t.setAttribute('role', 'alert');
      (document.getElementById('toasts') || document.body).appendChild(t);
      setTimeout(() => t.remove(), TOAST_ERR_MS);
    }
    return retried;
  };
})();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const repoUrl = 'https://github.com/smalruby/smalruby3-editor';
const ICON_SPARK = ${JSON.stringify(ICON_SPARK)};
const ICON_MORE = ${JSON.stringify(ICON_MORE)};
const ICON_EXT = ${JSON.stringify(ICON_EXT)};

// ---- 判断の純粋関数（phases.js / monitor-inbox.js をそのまま埋め込む。二重定義しない） ----
${SHARED_CLIENT_FNS}
// 人間待ちの理由（表示順・文言）。phases.js の HUMAN_WAIT_REASONS をそのまま埋め込む（#1315）
const HUMAN_WAIT_REASONS = ${JSON.stringify(HUMAN_WAIT_REASONS)};
// 「いま」の列の中身の切りかえ（#2934）。先頭が既定（自動）
const NOW_MODES = ${JSON.stringify(NOW_MODES)};

// ---- 小さな部品 ----
const ilink = (n, url) => '<a class="ilink" href="' + esc(safeHref(url || (repoUrl + '/issues/' + n))) + '" target="_blank" rel="noopener">#' + esc(n) + '</a>';
// 「AI に任せる」: いちばん多く押すボタン（虹色の輪）。attrs は data-act などの属性の断片
const goBtn = (label, attrs, big) => '<button type="button" class="go' + (big ? ' big' : '') + '" ' + attrs + '>' + ICON_SPARK + esc(label) + '</button>';
// data-menu-key: ⋯ の項目から始めた操作のあいだ、この ⋯ を回る印にする鍵（#3025）
const moreBtn = (issue) => '<button type="button" class="ibtn icon" data-act="rowmenu" data-issue="' + issue + '" data-menu-key="row:' + issue + '" aria-haspopup="menu" aria-label="ほかの操作">' + ICON_MORE + '</button>';
const mins = (ms) => Math.max(0, Math.round(ms / 60000));
// 成功は role=status で 4 秒、失敗は role=alert で 10 秒・✕ 付き（design-system.md 11 節）
// opts.list === false: 失敗の一覧に載らない失敗（入力の不足・コピーできない・「いまはできない」の断り）には「一覧で見る」を付けない（#2875・#3026）
function toast(msg, isErr, opts) {
  const t = document.createElement('div');
  t.className = 'toast' + (isErr ? ' err' : '');
  t.setAttribute('role', isErr ? 'alert' : 'status');
  const span = document.createElement('span');
  span.textContent = msg;
  t.appendChild(span);
  if (isErr) {
    // 失敗の一覧の引き出しを開く（design-system.md 11 節・#2875）
    if (!(opts && opts.list === false)) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'tx-open';
      open.textContent = '一覧で見る';
      open.onclick = () => { t.remove(); openDrawer('fail'); };
      t.appendChild(open);
    }
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'tx-close';
    x.setAttribute('aria-label', '閉じる');
    x.textContent = '✕';
    x.onclick = () => t.remove();
    t.appendChild(x);
  }
  document.getElementById('toasts').appendChild(t);
  setTimeout(() => t.remove(), isErr ? TOAST_ERR_MS : TOAST_OK_MS);
}

// ---- 操作の部品（#2874）: 押した直後にボタンを回る印にして二度押しを防ぎ、終わったらトーストで知らせる ----
// モニターの POST はすべてここを通す（MONITOR_OPERATIONS と test/monitor-ops.test.js が漏れを見る）。
// 失敗の本文の message（日本語の案内）を先に、無ければ error。状態と本文は呼び出し側の判断（409 など）に使う
// fetch が応答を返さない（daemon が止まっている・通信が切れている）失敗にだけ印を付ける（#3027・markNoResponse）
async function opPost(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
    .catch((e) => { throw markNoResponse(e); });
  let j = {};
  try { j = await r.json(); } catch (e) { /* 本文なし */ }
  if (!r.ok) { const e = new Error(j.message || j.error || ('HTTP ' + r.status)); e.status = r.status; e.body = j; throw e; }
  return j;
}
const busyOps = new Set();   // 通信中の操作の鍵
let heldOps = new Set();     // 後ろで処理中の操作の鍵（GET /board の actions.jobs から）
let watchedJobs = [];        // このページで受け付けてもらった後ろの処理 { jobId, key, issue, op, done, err, group }
let jobGroups = {};          // まとめて知らせる後ろの処理（EPIC の子をまとめて任せる）
let busyByIssue = {};        // 行の「処理中」の札
// ⋯ の項目から始めた操作（#3025・design-system.md 11 節）: 押した項目は閉じたメニューの中にあって見えないので、
// その ⋯ のボタン（data-menu-key）を回る印にする。行は 5 秒ごとに作り直すので、⋯ の鍵 → 操作の鍵で覚える。
// ⋯ を回すのは通信中だけ（後ろで続ける操作は受け付けたら戻し、⋯ のほかの項目を押せるようにする）
const menuOps = {};
let openMenuKey = null;  // いま開いている ⋯ の鍵（行の ⋯ = row:<issue>・上の ⋯ = global）
let menuCtx = null;      // ⋯ の項目を実行しているあいだの ⋯ の鍵（btn の無い runOp が拾う）
function menuButtons(menuKey) {
  return Array.from(document.querySelectorAll('button[data-menu-key]')).filter((b) => b.dataset.menuKey === menuKey);
}
// 上の ⋯ の項目は、閉じたあと ⋯ へフォーカスを戻す（design-system.md 11 節・#2525）。ただ ⋯ は先に押せなく
// （disabled に）しているので、そのときの focus() は効かない。通信が済んで ⋯ を戻したら、フォーカスがどこにも
// 無い（body）ときだけ ⋯ へ戻す（人間がほかへ動かしたフォーカスは奪わない）
function refocusMenu(menuKey) {
  const a = document.activeElement;
  if (a && a !== document.body) return;
  const b = menuButtons(menuKey).find((x) => !x.disabled);
  if (b && typeof b.focus === 'function') b.focus({ preventScroll: true });
}
// ⋯ の項目を実行する。runOp は呼ばれた直後（最初の await の前）に ⋯ の鍵を拾う
function runMenuAct(fn, menuKey) {
  menuCtx = menuKey || null;
  try { return fn(); } finally { menuCtx = null; }
}
const busyBadge = (issue) => (busyByIssue[issue] ? '<span class="opbusy" data-testid="op-busy" title="' + esc(busyByIssue[issue]) + '">処理中</span>' : '');
function controlOf(b) {
  const fy = (b.dataset.act === 'fy-do' || b.dataset.act === 'fy-ask') && typeof findForYou === 'function' ? findForYou(Number(b.dataset.issue)) : null;
  const opKey = b.dataset.opKey || (b.dataset.menuKey ? menuOps[b.dataset.menuKey] : undefined);
  return { id: b.id, act: b.dataset.act, issue: b.dataset.issue, fyAct: fy && fy.act, opKey };
}
function markBusy(b, key) {
  b.disabled = true;
  b.setAttribute('aria-busy', 'true');
  b.classList.add('op-busy');
  b.dataset.busyKey = key;
}
function unmarkBusy(b) {
  b.classList.remove('op-busy');
  b.removeAttribute('aria-busy');
  delete b.dataset.busyKey;
  b.disabled = false;
}
// 描き直しのあとも、通信中のボタンは回る印のまま、後ろで処理中の操作のボタンは押せないままにする
function applyBusy() {
  for (const k of Object.keys(menuOps)) if (!busyOps.has(menuOps[k])) delete menuOps[k];
  document.querySelectorAll('button.op-busy').forEach((b) => { if (!busyOps.has(b.dataset.busyKey)) unmarkBusy(b); });
  document.querySelectorAll('button.op-held').forEach((b) => {
    if (heldOps.has(b.dataset.heldKey)) return;
    b.classList.remove('op-held'); b.disabled = false; delete b.dataset.heldKey;
  });
  if (!busyOps.size && !heldOps.size) return;
  // 描き直し（renderStatus など）が disabled を戻すことがあるので、印のあるものも毎回押せなくし直す
  document.querySelectorAll('button').forEach((b) => {
    const key = b.dataset.busyKey || opKeyForControl(controlOf(b));
    if (!key) return;
    if (busyOps.has(key)) markBusy(b, key);
    else if (heldOps.has(key) && !b.dataset.menuKey) { b.classList.add('op-held'); b.disabled = true; b.dataset.heldKey = key; b.title = '処理中です'; }
  });
}
function flashOk(b) {
  if (!b || !b.isConnected) return;
  b.classList.remove('op-ok');
  void b.offsetWidth;
  b.classList.add('op-ok');
  setTimeout(() => b.classList.remove('op-ok'), ${OP_FLASH_MS});
}
/**
 * 1 つの操作を行う。o = { op, issue, btn, key, body, query, run, ok(j), err(msg, e), accepted, done(job), onOk(j), onErr(e), group }
 * - 押した直後（同じフレーム）にボタンを回る印にし、通信はそのあと。同じ鍵の操作が通信中・処理中なら何もしない。
 * - 後ろで続ける操作（MONITOR_OPERATIONS の background）は受け付けたらボタンを戻し、行に「処理中」、済んだらトースト。
 * - ok / err / done が null を返したらトーストを出さない（呼び出し側が自分で知らせるとき）。
 */
async function runOp(o) {
  const op = o.op;
  const bg = Boolean(o.background);
  const key = o.key || opKey(op, o.issue);
  if (busyOps.has(key) || heldOps.has(key)) return null;
  busyOps.add(key);
  // ⋯ の項目（o.menu か、runMenuAct の中で btn なしに呼ばれたもの）は、その ⋯ のボタンを回す（#3025）
  const menu = o.menu || (o.btn ? null : menuCtx);
  if (menu) menuOps[menu] = key;
  const marked = () => (o.btn ? [o.btn] : menu ? menuButtons(menu) : []);
  marked().forEach((b) => markBusy(b, key));
  // ボタンを渡さない操作は、メニューが閉じてから同じ操作のボタン（上の ⋯ の項目など）にも印を付ける
  // （押した項目をその場で押せなくすると、⋯ を閉じる処理が「押せない項目」とみなして閉じない）
  if (!o.btn) setTimeout(applyBusy, 0);
  const label = OP_LABELS[op] || op;
  const who = o.issue == null ? '' : '#' + o.issue + ' の';
  let ok = false;
  try {
    const j = o.run ? await o.run() : await opPost(opUrl(op, { query: o.query, background: bg, issue: o.issue }), o.body);
    ok = true;
    if (j && j.accepted && j.jobId) {
      watchedJobs.push({ jobId: j.jobId, key, issue: o.issue, op, done: o.done, err: o.err, group: o.group, at: Date.now() });
      heldOps.add(key);
      if (o.issue != null) busyByIssue[o.issue] = label;
      const m = o.accepted === undefined ? who + '「' + label + '」を受け付けました' : o.accepted;
      if (m) toast(m);
    } else {
      const m = o.ok ? o.ok(j || {}) : who + '「' + label + '」が済みました';
      if (m) toast(m);
    }
    if (o.onOk) o.onOk(j || {});
    return j || {};
  } catch (e) {
    // daemon につながらない（応答が無い）ときは、ブラウザの生の文（Failed to fetch）でなく「daemon とつながりません」にし、
    // 元の文は一覧の行と依頼文に補足として残す（design-system.md 11 節・#3027）
    const noResp = noResponseFailure(e);
    const msg = noResp ? noResp.message : ((e && e.message) || String(e));
    // daemon に届かなかった失敗（つながらない・合言葉が古い）は daemon が記録できないので、このページの一覧に足す
    if (!(e && e.status) || e.status === 403) addLocalFailure(op, o.issue, e && e.status, noResp ? noResp.detail : msg);
    const m = o.err ? o.err(msg, e) : who + '「' + label + '」ができませんでした: ' + msg;
    // 「いまはできない」の断り（待てば通る）は daemon も一覧に載せないので、「一覧で見る」を付けない（#3026）
    if (m) toast(m, true, isNotNowError(e) ? { list: false } : undefined);
    if (o.onErr) o.onErr(e);
    return null;
  } finally {
    busyOps.delete(key);
    applyBusy();
    if (ok) marked().forEach(flashOk);
    if (menu === 'global') refocusMenu(menu);
  }
}
// GET /board の actions を読んで、見守っている後ろの処理が済んだらトーストを出す（新しい定期ポーリングは足さない）
function settleJobs(d, askedAt) {
  const jobs = (d.actions && d.actions.jobs) || [];
  heldOps = new Set(runningJobKeys(jobs));
  busyByIssue = runningJobsByIssue(jobs, OP_LABELS);
  const r = settleWatchedJobs(watchedJobs, jobs, askedAt);
  watchedJobs = r.pending;
  for (const w of r.pending) { heldOps.add(w.key); if (w.issue != null && !busyByIssue[w.issue]) busyByIssue[w.issue] = OP_LABELS[w.op] || w.op; }
  for (const { watch: w, job } of r.settled) finishWatched(w, job);
  for (const w of r.lost) {
    const lostMsg = 'daemon が再起動したため、結果が分かりませんでした';
    addLocalFailure(w.op, w.issue, 0, lostMsg);
    finishWatched(w, { action: w.op, issue: w.issue == null ? null : w.issue, status: 'failed', error: lostMsg, result: null });
  }
}

// ---- 失敗の一覧と「AI に調べてもらう」（design-system.md 11 節・#2875） ----
// daemon の失敗（GET /board の actions.failures）に、daemon に届かなかったこのページの失敗を合わせて出す。
let localFailures = [];       // このページの手元の失敗（ページを閉じると消える）
let localSeq = 0;
let copiedFailures = new Set(); // 依頼文をコピーした失敗の id（行に「✓ 依頼文をコピーしました」と残す）
let failRequestId = null;     // ダイアログで見せている失敗の id
function addLocalFailure(op, issue, status, msg) {
  localSeq += 1;
  localFailures = [localFailureEntry({ id: 'local-' + Date.now().toString(36) + '-' + localSeq, atMs: Date.now(), action: op, issue, status, error: msg }), ...localFailures].slice(0, 50);
  renderFailures();
}
function currentFailures() {
  const remote = (lastBoard && lastBoard.actions && lastBoard.actions.failures) || [];
  return mergeFailures(remote, localFailures, []);
}
function findFailure(id) { return currentFailures().find((f) => f.id === id) || null; }
function failureRowHtml(f) {
  const label = OP_LABELS[f.action] || f.action;
  const it = f.issue != null && typeof findItem === 'function' ? findItem(f.issue) : null;
  return '<div class="fl-row" data-testid="failure-row" data-failure="' + esc(f.id) + '">'
    + '<div class="fl-meta"><span class="fl-at">' + esc(failureClockJst(f.at)) + '</span>'
    + (f.issue != null ? ilink(f.issue) : '')
    + '<span class="fl-op">' + esc(label) + '<code>' + esc(failureEndpoint(f.action)) + '</code></span>'
    + (it && it.title ? '<span class="muted small">' + esc(it.title) + '</span>' : '') + '</div>'
    + '<div class="fl-err">' + esc(f.error || ('HTTP ' + f.status)) + '</div>'
    + (f.local ? '<div class="fl-local">daemon に届かなかった失敗（このページだけに残ります）</div>' : '')
    + '<div class="fl-acts">' + goBtn('AI に調べてもらう', 'data-act="fail-ask" data-failure="' + esc(f.id) + '" data-testid="failure-ask"')
    + '<button type="button" class="ibtn" data-act="fail-dismiss" data-failure="' + esc(f.id) + '" data-op-key="failures/dismiss:' + esc(f.id) + '" data-testid="failure-dismiss">片づける</button>'
    + (copiedFailures.has(f.id) ? '<span class="fl-copied" data-testid="failure-copied">✓ 依頼文をコピーしました</span>' : '')
    + '</div></div>';
}
let lastFailuresHtml = '';
function renderFailures() {
  const list = currentFailures();
  const pill = document.getElementById('failpill');
  pill.hidden = list.length === 0;
  document.getElementById('cnt-fail').textContent = String(list.length);
  const html = list.length ? list.map(failureRowHtml).join('') : '<div class="empty" data-testid="failures-empty">失敗した操作はありません。</div>';
  // 5 秒ごとの描き直しで、押そうとしているボタンを作り直さない
  if (html !== lastFailuresHtml) { document.getElementById('pane-fail').innerHTML = html; lastFailuresHtml = html; }
  document.getElementById('failclear').hidden = document.getElementById('pane-fail').hidden || list.length === 0;
}
function openFailureRequest(id) {
  const f = findFailure(id);
  if (!f) return;
  const it = f.issue != null && typeof findItem === 'function' ? findItem(f.issue) : null;
  failRequestId = id;
  const ta = document.getElementById('failreq');
  ta.value = failureRequestText(f, { labels: OP_LABELS, title: it ? it.title : '' });
  document.getElementById('failmodal').classList.add('open');
  ta.focus();
  ta.select();
}
function closeFailureRequest() { document.getElementById('failmodal').classList.remove('open'); failRequestId = null; }
async function copyFailureRequest() {
  const ta = document.getElementById('failreq');
  let copied = false;
  try { await navigator.clipboard.writeText(ta.value); copied = true; } catch (e) { copied = false; }
  if (!copied) {
    // 自動でコピーできないとき（localhost 以外など）は、選んだ状態にして手でコピーしてもらう
    ta.focus();
    ta.select();
    toast('自動でコピーできませんでした。選んだ依頼文を ⌘C / Ctrl+C でコピーしてください', true, { list: false });
    return;
  }
  if (failRequestId) copiedFailures.add(failRequestId);
  closeFailureRequest();
  lastFailuresHtml = '';
  renderFailures();
  toast('依頼文をコピーしました。Claude Code のセッションに貼ってください');
}
async function dismissFailure(id, btn) {
  if (id.indexOf('local-') === 0) {
    localFailures = localFailures.filter((f) => f.id !== id);
    renderFailures();
    return;
  }
  await runOp({ op: 'failures/dismiss', key: 'failures/dismiss:' + id, btn, body: { id }, ok: () => '失敗を 1 件片づけました',
    onOk: () => { if (lastBoard && lastBoard.actions) lastBoard.actions.failures = (lastBoard.actions.failures || []).filter((f) => f.id !== id); renderFailures(); } });
}
async function clearFailures(btn) {
  localFailures = [];
  await runOp({ op: 'failures/clear', btn, body: {}, ok: () => '失敗の一覧を片づけました',
    onOk: () => { if (lastBoard && lastBoard.actions) lastBoard.actions.failures = []; renderFailures(); } });
  renderFailures();
}
function finishWatched(w, job) {
  if (w.group) {
    const g = jobGroups[w.group];
    if (!g) return;
    if (job.status === 'failed') g.failed.push(isNotNowError(job) ? { issue: job.issue, error: job.error || '', notNow: true } : { issue: job.issue, error: job.error || '' });
    else g.ok.push(job.issue);
    g.left -= 1;
    if (g.left <= 0) { delete jobGroups[w.group]; const m = g.finish(g); if (m) toast(m.text, m.isErr, m.list === false ? { list: false } : undefined); }
    return;
  }
  if (job.status === 'failed') {
    const m = w.err ? w.err(job.error || ('HTTP ' + job.code), job) : jobToast(job, OP_LABELS).text;
    if (m) toast(m, true, isNotNowError(job) ? { list: false } : undefined);
  } else {
    const m = w.done ? w.done(job.result || {}, job) : jobToast(job, OP_LABELS).text;
    if (m) toast(m);
  }
}

// Size（triage で決まる small/middle/large）を S/M/L のバッジに短縮する（#884）。未設定は出さない。
const SIZE_BADGES = { small: ['S', 'size-s'], middle: ['M', 'size-m'], large: ['L', 'size-l'] };
const sizeBadge = (size) => {
  const b = SIZE_BADGES[size];
  if (!b) return '';
  return '<span class="size-badge ' + b[1] + '" title="Size: ' + esc(size) + '">' + b[0] + '</span>';
};
// ---- 📋 Issue と PR をコピー（#1213。⋯ の中） ----
// 光らせる演出は 5 秒ごとの innerHTML 再描画で行ごと作り直されるため、対象の Issue と開始時刻を
// 覚えておき、描画のたびに負の animation-delay で経過分から続ける（最初からやり直さない）。
const COPY_FLASH_MS = 1200;
let copyFlash = null;    // { issue, at }
const copyFlashAttrs = (it) => {
  if (!copyFlash || copyFlash.issue !== it.issue) return '';
  const elapsed = Date.now() - copyFlash.at;
  if (elapsed >= COPY_FLASH_MS) return '';
  return ' copied-row" style="--flash-delay:-' + elapsed + 'ms';
};
async function copyIssue(issue) {
  const it = findItem(issue);
  if (!it) return;
  // fallback（prompt で表示）のときはコピーできたか分からないので光らせない
  if (!await copyText(issueCopyText(it, repoUrl))) return;
  copyFlash = { issue, at: Date.now() };
  toast('#' + issue + ' と PR をコピーしました');
  for (const tr of document.querySelectorAll('#rows tr[data-issue="' + issue + '"]')) {
    tr.style.setProperty('--flash-delay', '0ms');
    tr.classList.remove('copied-row');
    void tr.offsetWidth; // 連打でもアニメーションを最初から再生する
    tr.classList.add('copied-row');
  }
}
const PR_KIND_ICON = { open: '✅', draft: '📝', merged: '🟣', closed: '❌' };

// ---- ▼ PR メニュー（#1212） ----
// 一覧は 5 秒ごとに innerHTML で作り直すので、開いている Issue 番号を状態に持ち、
// 描画のたびに新しい ▼ ボタンへ付け直す（restorePrMenu）。メニュー要素は 1 つだけ。
let prMenuIssue = null;
let prMenuItems = {};    // 直近の描画での issue → splitPrsForTitle(...).menu
let prMenuHtml = '';     // #prmenu に今入っている HTML（同一内容の再描画を避ける）
const prMenuBtn = (it, menu) => {
  prMenuItems[it.issue] = menu;
  return '<button type="button" class="prmenu-btn" data-issue="' + it.issue + '" aria-haspopup="menu"'
    + ' aria-expanded="' + (prMenuIssue === it.issue) + '" title="この Issue のすべての PR（merged / closed を含む）"'
    + ' onclick="togglePrMenu(' + it.issue + ', event)">▼</button>';
};
function placePrMenu() {
  const el = document.getElementById('prmenu');
  const btn = document.querySelector('.prmenu-btn[data-issue="' + prMenuIssue + '"]');
  if (!btn) { closePrMenu(); return; }
  const rect = btn.getBoundingClientRect();
  el.style.top = Math.round(rect.bottom + 2) + 'px';
  el.style.left = Math.round(Math.max(4, Math.min(rect.left, window.innerWidth - el.offsetWidth - 4))) + 'px';
}
function openPrMenu(issue) {
  const menu = prMenuItems[issue];
  if (!menu || !menu.length) { closePrMenu(); return; }
  prMenuIssue = issue;
  const el = document.getElementById('prmenu');
  const html = menu.map((p) => '<a role="menuitem" target="_blank" rel="noopener" href="' + repoUrl + '/pull/' + p.number
    + '" onclick="setTimeout(closePrMenu, 0)">' + PR_KIND_ICON[p.kind] + ' PR#' + p.number
    + '<span class="pm-state">' + p.kind + '</span></a>').join('');
  // 5 秒ごとの復元で中身が同じなら作り直さない（押下中の項目が差し替わってクリックが消えるのを防ぐ）
  if (html !== prMenuHtml) { el.innerHTML = html; prMenuHtml = html; }
  el.classList.add('open');
  document.querySelectorAll('.prmenu-btn').forEach((b) =>
    b.setAttribute('aria-expanded', String(Number(b.dataset.issue) === issue)));
  placePrMenu();
}
function closePrMenu() {
  prMenuIssue = null;
  const el = document.getElementById('prmenu');
  prMenuHtml = '';
  if (el) { el.classList.remove('open'); el.innerHTML = ''; }
  document.querySelectorAll('.prmenu-btn[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}
function togglePrMenu(issue, ev) {
  if (ev) ev.stopPropagation();
  if (prMenuIssue === issue) closePrMenu(); else openPrMenu(issue);
}
// 再描画後に開いていたメニューを復元する（行が消えた / ▼ が不要になったら閉じる）
function restorePrMenu() {
  if (prMenuIssue != null) openPrMenu(prMenuIssue);
}
document.addEventListener('click', (e) => {
  if (prMenuIssue == null) return;
  if (e.target.closest && (e.target.closest('#prmenu') || e.target.closest('.prmenu-btn'))) return;
  closePrMenu();
});
window.addEventListener('resize', () => { if (prMenuIssue != null) placePrMenu(); });
window.addEventListener('scroll', () => { if (prMenuIssue != null) placePrMenu(); }, true);
let logIssue = null;
let logTimer = null;

// ---- 状態 ----
let lastBoard = null;    // 直近の /board 応答（クリック時の再描画用）
let lastLearn = null;    // 直近の /learnings 応答
let lastTasks = null;    // 直近の /tasks 応答
let laterPending = {};   // laterPendingReducer の状態（保留中の Issue だけ）
let prioPending = {};    // 変えた優先度（Issue → 新しい値）。ボードが追いつくまで見た目に当てる（settlePriorityPending・#3025）
let laterSeq = 0;
let usageForceConfirm = false; // 強制再開の 2 段階目（確認）を表示中か（#1193。confirm ダイアログは使わない）
const BOARD_FILTER_KEY = 'autopilot:boardFilter';
let boardFilter = 'all';
try { const f = localStorage.getItem(BOARD_FILTER_KEY); if (f) boardFilter = f; } catch (e) { /* storage 不可でも動く */ }
// 「いま」の列の中身（#2934）。既定は自動。人間が見出しの切りかえで選んだものを覚える
const NOW_MODE_KEY = 'autopilot:boardNowMode';
let nowMode = NOW_MODES[0][0];
try { const m = localStorage.getItem(NOW_MODE_KEY); if (NOW_MODES.some((x) => x[0] === m)) nowMode = m; } catch (e) { /* storage 不可でも動く */ }
// Issues の表で開いているまとまり（key）。EPIC に属さない Issue は優先度ごとのまとまり（solo-P0〜P3・#2411）で、最初から開く
const openGroups = new Set(['solo-P0', 'solo-P1', 'solo-P2', 'solo-P3']);
let view = 'inbox';                     // 900px 未満のタブ
const qPick = {};                       // 質問の答え: issue → { 質問 id → key }
const qNote = {};                       // 質問のメモ: issue → { 質問 id → 文 }
const findItem = (issue) => ((lastBoard && lastBoard.items) || []).find((x) => x.issue === issue) || null;
const runningIssues = () => ((lastBoard && lastBoard.running) || []).map((r) => r.issue);

// Claude アイコン（インライン SVG・自己完結。外部リソース禁止。ロゴではなく放射の印）。
// クリック/キーボードで使用量詳細ポップオーバーを開くトリガーを兼ねる（#996）。
const USAGE_ICON = '<svg class="uicon i" viewBox="0 0 16 16" width="14" height="14"'
  + ' role="button" tabindex="0" aria-expanded="false" aria-haspopup="dialog" aria-label="Claude"'
  + ' title="クリックで使用量の詳細（セッション / 週間）を表示">'
  + '<g stroke="currentColor" stroke-width="1.7" stroke-linecap="round">'
  + '<path d="M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4M3.4 3.4l2.8 2.8M9.8 9.8l2.8 2.8M12.6 3.4 9.8 6.2M6.2 9.8l-2.8 2.8"/></g></svg>';

// resetsAt（秒 or ms epoch）を JST の日時文字列に整形する（#935）。無効値・null は
// 空文字を返し、呼び出し側は title に「リセット」を付けない。Intl はブラウザ内蔵なので
// 自己完結（monitor は外部リソース禁止の規約を守れる）。
function resetLabel(resetsAt) {
  if (typeof resetsAt !== 'number' || !Number.isFinite(resetsAt) || resetsAt <= 0) return '';
  const ms = resetsAt < 1e12 ? resetsAt * 1000 : resetsAt;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', weekday: 'short',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }) + ' JST';
}

// 使用量詳細ポップオーバー 1 行分（ラベル + 「N% 使用済み ・ <日時> にリセット」）を組む（#996）。
function usagePopRow(label, w) {
  const hasPct = w && w.percent != null;
  const pct = hasPct ? Math.round(Math.max(0, Math.min(100, Number(w.percent) || 0))) : null;
  const reset = w ? resetLabel(w.resetsAt) : '';
  const detail = (hasPct ? pct + '% 使用済み' : '—（未取得）')
    + (reset ? ' ・ ' + esc(reset) + ' にリセット' : '');
  return '<div class="upop-row"><div class="upop-label">' + esc(label) + '</div>'
    + '<div class="upop-detail">' + detail + '</div></div>';
}

// ポップオーバー本文（セッション + 週間の 2 行）。新規のデータ取得はせず claudeUsage をそのまま使う（#996）。
function renderUsagePop(u) {
  const uu = u || {};
  return usagePopRow('現在のセッション', uu.session)
    + usagePopRow('週間制限（すべてのモデル）', uu.weekly);
}

// 上の帯の札（#2935）: セッションの % だけを出し、週間と更新の経過はツールチップと詳細の窓へ
function renderUsage(d) {
  const u = d.claudeUsage || {};
  const c = usageChip(u, Date.now());
  const el = document.getElementById('usage');
  el.className = 'chipm usage' + (c.warn ? ' warn' : '') + (c.stale ? ' stale' : '');
  el.title = c.title;
  el.innerHTML = USAGE_ICON + '<span class="svcname">Claude</span><b>' + esc(c.text) + '</b>';
  document.getElementById('usagepopbody').innerHTML = renderUsagePop(u);
  // アイコンは innerHTML で置き換わり aria-expanded が既定に戻るので、現在の開閉状態へ同期し直す
  const icon = document.querySelector('#usage .uicon');
  if (icon) icon.setAttribute('aria-expanded', usagePopOpen ? 'true' : 'false');
}
// GitHub API の残り（Bot / 読み取りのうち少ないほう・1 時間の枠 5000）。少ないと注意の色。押すと使いかたの窓（#3076）
function renderRate(d) {
  const c = apiChip(d.rate, { updatedAt: d.updatedAt, now: Date.now() });
  const el = document.getElementById('ghapi');
  el.className = 'chipm' + (c.warn ? ' warn' : '');
  el.title = c.title;
  el.innerHTML = '<span class="svcname">残API</span><b>' + esc(c.text) + '</b>';
  document.getElementById('apipopbody').innerHTML = renderApiPop(d);
  if (apiPopOpen) positionApiPop();
}
// 「残API」の窓の本文（#3076）。中身は apiPopModel、戻る時刻は使用量の窓と同じ resetLabel（JST）
function renderApiPop(d) {
  const m = apiPopModel(d.rate, d.rateLimits, d.rateThresholds);
  const res = (x) => '<div class="upop-detail' + (x.min ? ' apop-min' : '') + '">' + esc(x.label) + ' '
    + (x.remaining == null ? '—' : x.remaining) + ' / ' + (x.limit == null ? '—' : x.limit)
    + (resetLabel(x.reset) ? ' ・ ' + esc(resetLabel(x.reset)) + ' に戻る' : '')
    + (x.min ? '（少ないほう）' : '') + '</div>';
  const rows = m.tokens.map((t) => '<div class="upop-row"><div class="upop-label">' + esc(t.label) + '</div>'
    + (t.use ? '<div class="upop-detail">' + esc(t.use) + '</div>' : '') + t.resources.map(res).join('') + '</div>');
  return rows.join('')
    + '<div class="upop-row"><div class="upop-label">少なくなったとき</div><div class="upop-detail">' + esc(m.lowNote) + '</div>'
    + '<div class="upop-detail' + (m.skipping ? ' apop-min' : '') + '">' + esc(m.status) + '</div></div>'
    + '<div class="upop-row"><button type="button" class="more" id="apipopledger" data-testid="api-pop-ledger">何に使ったかの記録を見る</button></div>';
}

// ---- 使用量詳細ポップオーバーの開閉（#996） ----
let usagePopOpen = false;
function positionUsagePop() {
  const icon = document.querySelector('#usage .uicon');
  const pop = document.getElementById('usagepop');
  if (!icon || !pop) return;
  const r = icon.getBoundingClientRect();
  pop.style.top = (r.bottom + 6) + 'px';
  const left = Math.min(r.left, window.innerWidth - pop.offsetWidth - 8);
  pop.style.left = Math.max(8, left) + 'px';
}
function openUsagePop() {
  const pop = document.getElementById('usagepop');
  pop.classList.add('open');
  usagePopOpen = true;
  positionUsagePop();
  const icon = document.querySelector('#usage .uicon');
  if (icon) icon.setAttribute('aria-expanded', 'true');
}
function closeUsagePop() {
  const pop = document.getElementById('usagepop');
  pop.classList.remove('open');
  usagePopOpen = false;
  const icon = document.querySelector('#usage .uicon');
  if (icon) icon.setAttribute('aria-expanded', 'false');
}
function toggleUsagePop() { if (usagePopOpen) closeUsagePop(); else openUsagePop(); }

// ---- 「残API」の窓の開閉（#3076）。札そのものがボタン。外を押すか Esc で閉じる ----
let apiPopOpen = false;
function positionApiPop() {
  const chip = document.getElementById('ghapi');
  const pop = document.getElementById('apipop');
  const r = chip.getBoundingClientRect();
  pop.style.top = (r.bottom + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
}
function setApiPop(open) {
  apiPopOpen = open;
  document.getElementById('apipop').classList.toggle('open', open);
  document.getElementById('ghapi').setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) positionApiPop();
}

// 稼働バージョン（起動時の branch @ shortCommit）+ 更新バッジ（#885）
let lastUpdate = null;
let lastDeps = null;
function renderVersion(d) {
  const v = d.version || {};
  const el = document.getElementById('version');
  if (v.branch || v.shortCommit) {
    el.innerHTML = esc(v.branch || '?') + ' <code>@ ' + esc(v.shortCommit || '?') + '</code>';
  } else {
    el.innerHTML = '<span class="muted">version —</span>';
  }
  // 読み取りのトークンを使い切って Bot で読んでいるあいだだけ出す（#2690）
  const fb = document.getElementById('readfb');
  fb.textContent = d.readFallback || '';
  fb.hidden = !d.readFallback;
  lastUpdate = d.autopilotUpdate || null;
  const badge = document.getElementById('updbadge');
  if (lastUpdate && lastUpdate.available) {
    badge.style.display = '';
    badge.textContent = '⬆️ 更新あり（' + (lastUpdate.behind || 0) + ' 件）';
  } else {
    badge.style.display = 'none';
  }
  // 共有の node_modules と develop の lock のずれ（#4088）。直すのは人間（自動で npm ci しない）
  lastDeps = d.depsDrift || null;
  const deps = document.getElementById('depsbadge');
  if (lastDeps && lastDeps.drift) {
    deps.style.display = '';
    deps.textContent = lastDeps.label || '📦 依存のずれ';
    deps.title = lastDeps.title || '';
  } else {
    deps.style.display = 'none';
  }
}

// ---- 下の帯の daemon の動作ログ（#2668）。GitHub に触らず daemon のメモリの直近の行を読む ----
let dlogSeq = NaN;
let dlogLast = null;
let dlogFreshTimer = null;
async function loadDaemonLog() {
  try {
    const q = Number.isFinite(dlogSeq) ? '?since=' + dlogSeq : '';
    const d = await fetch('/daemon-log' + q).then((r) => (r.ok ? r.json() : null));
    if (!d) return;
    // daemon が再起動して番号が戻ったら、取り直す
    if (Number.isFinite(dlogSeq) && d.seq < dlogSeq) { dlogSeq = NaN; return loadDaemonLog(); }
    dlogSeq = d.seq;
    const lines = d.lines || [];
    const last = lines[lines.length - 1];
    if (last) renderDaemonLog(last);
  } catch (e) { /* 応答なしは上の状態の表示に任せる */ }
}
function renderDaemonLog(line) {
  dlogLast = line;
  const el = document.getElementById('dlog');
  el.innerHTML = '<span class="dlog-at">' + esc(daemonLogClock(line.at)) + '</span>' + esc(line.text);
  el.setAttribute('aria-label', 'daemon のログ: ' + daemonLogClock(line.at) + ' ' + line.text + '（押すと全文）');
  // 新しい行が来たら時刻を少しのあいだ濃くし、動いていることを伝える
  el.classList.add('fresh');
  clearTimeout(dlogFreshTimer);
  dlogFreshTimer = setTimeout(() => el.classList.remove('fresh'), 1500);
  if (!document.getElementById('dlogtip').hidden) showDaemonLogTip();
}
function showDaemonLogTip() {
  const tip = document.getElementById('dlogtip');
  const a = document.getElementById('dlog');
  if (!dlogLast) return;
  tip.innerHTML = esc(dlogLast.text) + '<span class="tip-meta">' + esc(daemonLogClock(dlogLast.at)) + ' · daemon のログ</span>';
  tip.hidden = false;
  a.setAttribute('aria-expanded', 'true');
  const r = a.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(r.left, window.innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = Math.max(8, r.top - tip.offsetHeight - 6) + 'px';
}
function closeDaemonLogTip() {
  document.getElementById('dlogtip').hidden = true;
  document.getElementById('dlog').setAttribute('aria-expanded', 'false');
}

// 更新手順モーダル: 実行はせず手順テキストのみ提示する（#885）
function openUpdateModal() {
  const u = lastUpdate || {};
  const commits = (u.commits || []).map((c) =>
    '<li><code>' + esc(c.shortCommit) + '</code> ' + esc(c.subject) + '</li>').join('');
  const commitBlock = commits
    ? '<div class="commits"><b>tools/autopilot の差分コミット（' + (u.behind || 0) + ' 件）</b><ul>' + commits + '</ul></div>'
    : '';
  const errBlock = u.error
    ? '<p class="muted">⚠️ 直近の更新チェックはエラーでした（前回値を表示）: ' + esc(u.error) + '</p>'
    : '';
  document.getElementById('updtitle').textContent = '⬆️ autopilot の更新';
  document.getElementById('updbody').innerHTML =
    '<h3>autopilot の更新手順</h3>'
    + '<p><b>おすすめ:</b> Claude の autopilot セッションで次を指示してください:</p>'
    + '<span class="cmd">update autopilot</span>'
    + '<button class="primary" onclick="copyText(&quot;update autopilot&quot;)">📋 コピー</button>'
    + '<h3 style="margin-top:1rem">手動で更新する場合</h3>'
    + '<ol>'
    + '<li>daemon を止める:<span class="cmd">curl -X POST localhost:8787/shutdown</span></li>'
    + '<li><code>/app</code> で最新を取り込む:<span class="cmd">git pull</span></li>'
    + '<li>再起動する:<span class="cmd">bash tmp/autopilot_up.sh</span></li>'
    + '</ol>'
    + commitBlock + errBlock;
  document.getElementById('updmodal').classList.add('open');
}
// 依存のずれの直し方（#4088）。更新手順と同じモーダルに出す。実行はせず手順だけ
function openDepsModal() {
  const g = lastDeps || {};
  const reasons = (g.reasons || []).map((r) => '<li><code>' + esc(r) + '</code></li>').join('');
  const more = (g.count || 0) > (g.reasons || []).length
    ? '<p class="muted">ほか ' + ((g.count || 0) - (g.reasons || []).length) + ' 件</p>' : '';
  const steps = (g.steps || []).map((t) => '<li>' + esc(t) + '</li>').join('');
  const errBlock = g.error
    ? '<p class="muted">⚠️ 直近の確認はエラーでした（前回の結果を表示）: ' + esc(g.error) + '</p>'
    : '';
  // 更新のモーダルを借りるので、見出しも依存のずれに替える（開き直したとき openUpdateModal が戻す）
  document.getElementById('updtitle').textContent = '📦 依存のずれ';
  document.getElementById('updbody').innerHTML =
    '<h3>共有の node_modules と ' + esc(g.ref || 'origin/develop') + ' の lock のずれ（' + (g.count || 0) + ' 件）</h3>'
    + '<p>このままテストを流すと、lock と違う版の結果になります。autopilot は自動では直しません（install を同時に走らせないため）。</p>'
    + '<h3 style="margin-top:1rem">直し方</h3><ol>' + steps + '</ol>'
    + '<span class="cmd">cd /app &amp;&amp; npm ci</span>'
    + '<button class="primary" onclick="copyText(&quot;cd /app &amp;&amp; npm ci&quot;)">📋 コピー</button>'
    + '<div class="commits"><b>違う版（先頭）</b><ul>' + reasons + '</ul>' + more + '</div>'
    + errBlock;
  document.getElementById('updmodal').classList.add('open');
}
function closeUpdateModal() { document.getElementById('updmodal').classList.remove('open'); }

// 使用量枠の表示名（#1193）
function usageWindowLabel(w) { return w === 'weekly' ? '週間' : 'セッション'; }
// リセット時刻を短く（JST の HH:MM。今日でなければ M/D HH:MM）。無効値は空文字。
function resetClock(resetsAt) {
  if (typeof resetsAt !== 'number' || !Number.isFinite(resetsAt) || resetsAt <= 0) return '';
  const ms = resetsAt < 1e12 ? resetsAt * 1000 : resetsAt;
  const day = (t) => new Date(t).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' });
  const hm = new Date(ms).toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hour12: false });
  if (day(ms) === day(Date.now())) return hm;
  return new Date(ms).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' }) + ' ' + hm;
}
// Claude 使用量の自動 pause（2 段階の強制再開つき）と強制実行中の表示（#1193）
function usageAlerts(d) {
  const out = [];
  const P = d.usagePause;
  if (d.pausedBy === 'usage' && P && P.pause) {
    const pct = Math.round(P.percent);
    const reset = resetClock(P.resetsAt);
    const ctl = usageForceConfirm
      ? '本当に再開？ 使用量 ' + pct + '% <button data-testid="usage-force-confirm" data-op-key="force-resume" onclick="forceResume(this)">再開する</button>'
        + '<button data-testid="usage-force-cancel" onclick="usageForceConfirm = false; rerender()">やめる</button>'
      : '<button data-testid="usage-force-resume" onclick="usageForceConfirm = true; rerender()">⚡ 強制再開…</button>';
    out.push('<div class="alert usage-a" data-testid="usage-pause-alert">⚠ <b>Claude 使用量が上限に近いため自動 pause 中</b>'
      + '<span>' + usageWindowLabel(P.window) + ' ' + pct + '%（上限 ' + P.threshold + '%）' + (reset ? ' · リセット ' + esc(reset) : '') + '</span>'
      + '<span class="subtext">新しいタスクは入りません。実行中の worker は継続</span>'
      + '<span class="uforce">' + ctl + '</span></div>');
  } else {
    usageForceConfirm = false;
  }
  for (const f of (P && P.forced) || []) {
    const reset = resetClock(f.resetsAt);
    out.push('<div class="alert usage-a" data-testid="usage-forced-alert">⚡ <b>強制実行中</b>（'
      + usageWindowLabel(f.window) + ' ' + Math.round(f.percent) + '%' + (reset ? ' · 〜' + esc(reset) + ' まで' : '') + '）'
      + '<span class="subtext">枠のリセットで自動的に通常の判定へ戻ります</span></div>');
  }
  return out;
}
async function forceResume(btn) {
  await runOp({ op: 'force-resume', btn, ok: () => '強制再開しました', err: (m) => '強制再開できませんでした: ' + m,
    onOk: () => { usageForceConfirm = false; } });
  refresh();
}

// アラートの帯: 認証・使用量・レート・起動中だけ（Blocked と「あとでやる の人間の番」は、作業机の行に出す）
function renderAlerts(d) {
  const parts = usageAlerts(d);
  if (d.notice === 'starting') {
    // 起動中（#1510）: 認証は通っていて Project の情報を取っている。数秒で稼働に変わる
    parts.push('<div class="alert auth-a">⏳ <b>起動中…</b> <span>Project の情報を取っています。</span></div>');
  }
  if (d.notice === 'boot-rate-limit') {
    // 起動待ち（#2384）: GitHub API のレート制限。exit せず、残量が戻るのを待って自動で起動する
    const W = d.bootWait || {};
    parts.push('<div class="alert auth-a" data-testid="boot-rate-limit-alert">⏳ <b>GitHub API のレート制限で起動待ち</b> <span>'
      + (W.resetAt ? 'リセット ' + esc(new Date(W.resetAt).toLocaleTimeString()) + ' ごろ・' : '')
      + (W.retryAt ? '次の取り直し ' + esc(new Date(W.retryAt).toLocaleTimeString()) : '')
      + '。戻ると自動で起動します。</span><details><summary>詳細</summary>' + esc(W.message || '') + '</details></div>');
  }
  if (d.authError) {
    // Bot のトークンが取れない。起動待ち（#1510）ならエラーではなく次の手順として見せる
    const head = d.booting
      ? '🔐 <b>Bot のトークンが取れません（autopilot は起動待ち）</b>'
        + ' <span>' + esc(d.reauthHint || '') + '</span>'
        + '<details><summary>詳細</summary>' + esc(d.authError) + '</details>'
      : '🔐 <b>Bot のトークンが取れません（auto-pause 中）</b> ' + esc(d.authError) + '<span>' + esc(d.reauthHint || '') + '</span>';
    parts.push('<div class="alert auth-a">' + head
      + '<button onclick="copyText(&quot;check autopilot&quot;)">📋 claude へ: check autopilot</button>'
      + '</div>');
  }
  if (d.rate && d.rate.skipLowPriority) {
    parts.push('<div class="alert auth-a">🧯 <b>API レート残量が僅少</b>（' + esc(d.rate.minAt || '')
      + ' 残 ' + d.rate.minRemaining + '）— 低優先処理（PR 投影・ボード更新）を一時スキップ中。残量回復で自動復帰します。</div>');
  }
  document.getElementById('alerts').innerHTML = parts.join('');
}

// ---- 上の 1 行 ----
function renderStatus(d) {
  const st = document.getElementById('state');
  let sem = 'ai', text = '動いている', note = '', ring = false;
  if (d.booting) { sem = 'notice'; text = d.authError ? '認証待ち' : (d.notice === 'boot-rate-limit' ? 'API 待ち' : '起動中'); ring = true; }
  else if (d.authError) { sem = 'notice'; text = 'AUTH ⚠ 認証エラー'; ring = true; }
  else if (d.paused && d.pausedBy === 'usage') { sem = 'notice'; text = 'USAGE ⏸ 使用量で一時停止中'; ring = true; }
  else if (d.paused) { sem = 'idle'; text = '一時停止中'; note = d.pausedBy === 'human' ? '人間が止めました' : ''; ring = true; }
  st.className = 'st c-' + sem;
  st.innerHTML = '<span class="dot' + (ring ? ' ring' : ' pulse') + '"></span><b>' + esc(text) + '</b>';
  // 担当の名前と更新の時刻は、見ても判断が変わらないのでツールチップと ⋯ へ（#2935）
  st.title = stateTitle({ text: text + (note ? '（' + note + '）' : ''), assignee: d.assignee, updatedAt: d.updatedAt, now: Date.now() });
  document.getElementById('statenote').textContent = note;
  document.getElementById('menuassignee').textContent = d.assignee ? '担当 ' + d.assignee : '';
  const wc = workerChip({ running: d.running, limits: d.schedulerLimits, concurrency: d.concurrency, summary: d.schedule && d.schedule.summary });
  document.getElementById('workers').innerHTML = '<b>' + esc(wc.parts.run) + '</b>'
    + (wc.parts.heavy ? '<span class="k"> · </span>重 ' + esc(wc.parts.heavy) : '')
    + (wc.parts.mem ? '<span class="k"> · </span>' + esc(wc.parts.mem) : '');
  document.getElementById('workerchip').title = wc.title;
  document.getElementById('pause').hidden = Boolean(d.paused);
  document.getElementById('resume').hidden = !d.paused;
  const nh = (d.history || []).length;
  document.getElementById('cnt-hist').textContent = nh;
  const tb = taskBadge(lastTasks);
  document.getElementById('cnt-tasks').textContent = tb.count;
  document.getElementById('badge-tasks').classList.toggle('has', tb.attention > 0);
  document.getElementById('badge-tasks').title = 'タスク ' + tb.count + ' 件' + (tb.attention ? '（人間の番・直すもの ' + tb.attention + ' 件）' : '');
  // 起動待ちの間は Project 情報が無く、daemon が 503 で断る操作のボタンを止める（#1510）
  for (const id of ['resume', 'ticknow', 'refreshboard', 'csmake']) {
    const b = document.getElementById(id);
    if (!b) continue;
    if (b.dataset.title == null) b.dataset.title = b.title;
    b.disabled = !!d.booting || (id === 'csmake' && Boolean(d.currentStatus && d.currentStatus.running));
    b.title = d.booting ? '起動待ちのため使えません' : b.dataset.title;
  }
}
// 「現在地を作る」（#2388）は ⋯ の中。worker を 1 つ起動するだけで、できたらリンクと最終更新が /board に出る
function renderCurrentStatus(d) {
  const s = d.currentStatus || {};
  const b = document.getElementById('csmake');
  b.firstChild.textContent = s.running ? '⏳ 現在地を作っています…' : '現在地を作る';
  const a = document.getElementById('cslink');
  a.hidden = !s.url;
  if (s.url) a.href = safeHref(s.url);
  const hm = (ms) => new Date(ms).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  document.getElementById('csnote').textContent = (s.updatedAt ? '最終更新 ' + hm(s.updatedAt) : (s.url ? '' : 'まだ作っていません'))
    + (s.lastError ? ' · ⚠ ' + s.lastError : '');
}

// ---- 作業机 ----
function seedAnswers(entry) {
  if (qPick[entry.issue]) return;
  qPick[entry.issue] = {};
  qNote[entry.issue] = {};
  for (const a of entry.answers || []) {
    if (a.key) qPick[entry.issue][a.q] = a.key;
    if (a.note) qNote[entry.issue][a.q] = a.note;
  }
}
// ---- 作業机・Issues の表のタイトルのツールチップ（#2416 / #2819）。開け閉めの判定は titleTipNext（monitor-inbox.js） ----
// key の頭: i: / q: = 作業机、b: = Issues の表（作業机を閉じていても出す・titleTipDisabled）
let tipState = { open: null, via: null };
let tipInfos = {};   // 直近の描画での key → titleTipInfo(...)。行は 5 秒ごとに作り直すので key で引き直す
// 作業机（board=false）か Issues の表（board=true）の分だけ捨てる。2 つは別々に描き直すので、相手の分を消さない
function clearTipInfos(board) {
  for (const k of Object.keys(tipInfos)) if (isBoardTipKey(k) === board) delete tipInfos[k];
}
// 描き直すとフォーカスしていたタイトルが消えるので、同じ key のタイトルへ戻す（キーボードで読んでいる途中に外れない）
function focusedTipKey() {
  const ae = document.activeElement;
  return ae && ae.dataset ? ae.dataset.tip : null;
}
function restoreTipFocus(key) {
  if (key) { const a = tipAnchor(key); if (a && a !== document.activeElement) a.focus({ preventScroll: true }); }
  showTitleTip();
}
// html を渡すと、text の代わりにそのまま中身にする（表の探す欄の強調 markHit を残すため。呼ぶ側でエスケープ済み）
function tipTitle(tag, key, w, text, html) {
  tipInfos[key] = titleTipInfo(w);
  const on = tipState.open === key;
  return '<' + tag + ' class="tt" tabindex="0" data-tip="' + esc(key) + '"' + (on ? ' aria-describedby="titletip"' : '') + '>'
    + (html != null ? html : esc(text)) + '</' + tag + '>';
}
const tipAnchor = (key) => (key ? document.querySelector('[data-tip="' + CSS.escape(key) + '"]') : null);
function titleTipEvent(ev) {
  const disabled = titleTipDisabled(ev.key, { wide: wideLayout(), inboxOpen });
  const before = tipState.open;
  tipState = titleTipNext(tipState, Object.assign({ disabled }, ev));
  if (tipState.open !== before) { const a = tipAnchor(before); if (a) a.removeAttribute('aria-describedby'); }
  showTitleTip();
}
function showTitleTip() {
  const tip = document.getElementById('titletip');
  const a = tipAnchor(tipState.open);
  const info = tipState.open ? tipInfos[tipState.open] : null;
  // 描き直しでタイトルが消えた・見えない（畳まれた欄・ほかのタブ）ときは閉じる
  if (tipState.open && (!a || !info || !a.getClientRects().length)) tipState = titleTipNext(tipState, { type: 'gone' });
  if (!tipState.open) { tip.hidden = true; return; }
  a.setAttribute('aria-describedby', 'titletip');
  const html = esc(info.title) + '<span class="tip-meta">' + esc(['#' + info.issue, info.state].filter(Boolean).join(' · ')) + '</span>'
    + (info.note ? '<span class="tip-meta">' + esc(info.note) + '</span>' : '');
  if (tip.innerHTML !== html) tip.innerHTML = html;
  tip.hidden = false;
  // 表の題名は行数を詰めて（line-clamp）隠しているので、全体の矩形ではなく見えている 1 行目の矩形に合わせる（#2819）
  const p = titleTipPlace(a.getClientRects()[0], { width: tip.offsetWidth, height: tip.offsetHeight },
    { width: window.innerWidth, height: window.innerHeight });
  tip.style.left = p.left + 'px';
  tip.style.top = p.top + 'px';
}
function questionCard(entry, open) {
  seedAnswers(entry);
  const issue = entry.issue;
  const it = findItem(issue);
  const picks = qPick[issue], notes = qNote[issue];
  const rec = recommendedAnswers(entry, notes);
  const chosen = chosenAnswers(entry, picks, notes, true);
  const title = it ? shortTitle(it.title) : '#' + issue;
  // key は画面に出さない（長い key が文に重なった・#2808）。推奨は印とラベルの頭で言う
  const recSay = recommendedSummary(entry);
  const head = '<div>' + tipTitle('b', 'q:' + issue, { issue, title: it ? it.title : title, status: it && it.status, tag: { label: '答えが要る' } }, title)
    + ' ' + ilink(issue, it && it.url)
    + ' <span class="small">' + esc([entry.phase, entry.reason].filter(Boolean).join(' · ')) + '</span></div>';
  if (!open) {
    return '<div class="q" data-testid="inbox-question" data-issue="' + issue + '"><div class="acts">' + head + '<span class="sp"></span>'
      + '<span class="small">質問 ' + entry.questions.length + (recSay ? ' · AI の推奨 ' + esc(recSay) : '') + '</span>'
      + '<button type="button" class="btn" data-act="q-open" data-issue="' + issue + '">開いて答える</button></div></div>';
  }
  const qs = entry.questions.map((q) => '<div class="qq"><div class="why">' + esc(q.text) + '</div>'
    // 前の決めを見ずに答えて、逆の答えになるのを防ぐ
    + (q.evaluation && q.evaluation.earlier ? '<div class="small" data-testid="inbox-question-earlier">前の決め: ' + esc(String(q.evaluation.earlier).replace(/^前の決め[ ]*[:：][ ]*/, '')) + '</div>' : '')
    + '<div class="opts">'
    + (q.options || []).map((o, oi) => '<button type="button" class="opt" data-act="pick" data-issue="' + issue + '" data-q="' + esc(q.id) + '" data-k="' + esc(o.key) + '"'
      + ' aria-pressed="' + (picks[q.id] === o.key) + '"><span class="key">' + optionMark(oi) + '</span><span><span>' + esc(o.label) + '</span>'
      + (q.recommended === o.key ? '<span class="rec">AI の推奨</span>' : '') + (o.desc ? '<span class="desc">' + esc(o.desc) + '</span>' : '')
      // 選ぶと daemon が本文に確かめ直す日を書き、Icebox に置く（#4299）
      + (o.recheck && o.recheck.days ? '<span class="desc" data-testid="inbox-option-recheck">🔁 選ぶと Icebox に置き、' + esc(o.recheck.days) + ' 日後に AI が確かめ直す'
        + (o.recheck.what ? '（' + esc(o.recheck.what) + '）' : '') + '</span>' : '')
      + '</span></button>').join('')
    + '</div><textarea data-act="note" data-issue="' + issue + '" data-q="' + esc(q.id) + '" placeholder="メモ（任意）。答えと一緒に Issue に残ります">'
    + esc(notes[q.id] || '') + '</textarea></div>').join('');
  // 推奨の無い問いが 1 つでもあれば「AI に任せる」は出さない（人間が選ぶ）
  const go = rec.ok ? goBtn('AI に任せる（推奨 ' + recSay + ' で進める）', 'data-act="ans-rec" data-issue="' + issue + '" data-testid="inbox-answer-recommended"', true) : '';
  return '<div class="q" data-testid="inbox-question" data-issue="' + issue + '">' + head + qs
    + '<div class="acts">' + go
    + '<button type="button" class="btn primary" data-act="ans-go" data-issue="' + issue + '" data-testid="inbox-answer-chosen"' + (chosen.ok ? '' : ' disabled') + '>選んだ答えで進める</button>'
    + '<button type="button" class="btn" data-act="ans-save" data-issue="' + issue + '" data-testid="inbox-answer-save">メモだけ保存</button>'
    + '<span class="small">答えたのは ' + (entry.questions.length - chosen.missing.length) + ' / ' + entry.questions.length + '</span></div></div>';
}
// 🤝 手伝ってほしい（worker の頼み・#3821）。行の中身は質問の置き場の 1 件（entry.assist が頼み）。
// 「済んだ」「AI のおすすめで進めて」は行の中で確かめてから POST /answer（質問と同じ道）、
// 「セッションで一緒にやる」は GitHub に何も書かず、引き継ぎの文を見せてからコピーする
let asOpen = {};          // 頼みの中身を開いているか（issue → bool。無ければ 1 件目だけ開く）
let asConfirm = null;     // 確かめている頼み { issue, key: 'done' | 'fallback' }
let asHandoff = null;     // 引き継ぎの文を見せている Issue
function assistCard(entry, idx) {
  const issue = entry.issue;
  const a = entry.assist || {};
  const sm = assistSummary(a);
  const it = findItem(issue);
  const title = it ? it.title : '#' + issue;
  const open = asOpen[issue] != null ? asOpen[issue] : idx === 0;
  const session = a.kind === 'session';
  const host = a.kind === 'host';   // ホストの Claude に頼む（#4239）: プロンプトを見せてコピー → ホストで済んだら「済んだ」
  const doneBtn = '<button type="button" class="vbtn a-hand" data-act="as-done" data-issue="' + issue + '" data-testid="inbox-assist-done">済んだ</button>';
  const main = session
    ? '<button type="button" class="vbtn a-check" data-act="as-sess" data-issue="' + issue + '" data-testid="inbox-assist-session">セッションで一緒にやる</button>'
    : host ? '<button type="button" class="vbtn a-hand" data-act="as-sess" data-issue="' + issue + '" data-testid="inbox-assist-host">ホストに頼む</button>' + doneBtn
      : doneBtn;
  const fb = a.fallback ? goBtn('AI のおすすめで進めて', 'data-act="as-fb" data-issue="' + issue + '" data-testid="inbox-assist-fallback"') : '';
  const happens = session ? '押すと: セッションに貼る引き継ぎの文を見せる（GitHub には書かない）'
    : host ? '押すと: 「ホストに頼む」はホストの Claude に貼るプロンプトを見せる（GitHub には書かない）。ホストで RESULT.md ができたら「済んだ」で worker が結果を確かめて続ける'
      : '押すと: 済んだことを Issue に書き、🙋 を外す。worker が続きから進める';
  const detail = open ? '<dl class="as-detail" data-testid="inbox-assist-detail">'
    + ((a.steps || []).length ? '<dt>してほしいこと</dt><dd><ol>' + a.steps.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ol></dd>' : '')
    + (host ? '<dt>指示書</dt><dd><code>' + esc(a.instructions || '') + '</code></dd><dt>sha256</dt><dd><code>' + esc(a.sha256 || '') + '</code></dd>' : '')
    + (a.verify ? '<dt>確かめ方</dt><dd>' + esc(a.verify) + '</dd>' : '')
    + (a.doneSay ? '<dt>済んだら</dt><dd>' + esc(a.doneSay) + '</dd>' : '')
    + (a.fallback ? '<dt>頼まずに進める案（AI のおすすめ）</dt><dd>' + esc(a.fallback) + '</dd>' : '')
    + (entry.reason ? '<dt>理由</dt><dd>' + esc(entry.reason) + '</dd>' : '') + '</dl>' : '';
  const c = asConfirm && asConfirm.issue === issue ? asConfirm.key : null;
  const confirm = c ? '<div class="fy-confirm" role="status" data-testid="inbox-assist-confirm"><span>これを行います: '
    + (c === 'done' ? (host ? '#' + issue + ' に「ホストで済んだ」と書き、🙋 を外します。worker が RESULT.md を確かめて続きから進めます'
      : '#' + issue + ' に「人間が済ませた」と書き、🙋 を外します。worker が続きから進めます')
      : '「' + esc(a.fallback) + '」を答えとして #' + issue + ' に書き、🙋 を外します。頼みは取り下げます')
    + '</span><span class="cbtns">'
    + (c === 'done' ? '<button type="button" class="vbtn a-hand" data-act="as-do" data-k="done" data-issue="' + issue + '" data-testid="inbox-assist-do">行う</button>'
      : goBtn('行う', 'data-act="as-do" data-k="fallback" data-issue="' + issue + '" data-testid="inbox-assist-do"'))
    + '<button type="button" class="ibtn" data-act="as-cancel" data-testid="inbox-assist-cancel">やめる</button></span></div>' : '';
  const handoff = asHandoff === issue ? '<div class="fy-confirm" role="dialog" aria-label="' + (host ? 'ホストの Claude に渡すプロンプト' : 'セッションに渡す引き継ぎの文') + '" data-testid="inbox-assist-handoff">'
    + (host ? '<span>この文をホスト用の clone の Claude に貼ってください。ホストの Claude は sha256 を照らし、指示書の全文と行うコマンドを見せてから、承認を得て行います。押しても GitHub には何も書きません。</span>'
      : '<span>この文を Claude のセッションに貼ると、セッションの AI が引き取ります。押しても GitHub には何も書きません。</span>')
    + '<pre class="as-pre">' + esc((host ? hostHandoffText : assistHandoffText)({ issue, title: it ? it.title : '', assist: a })) + '</pre><span class="cbtns">'
    + '<button type="button" class="vbtn a-check" data-act="as-copy" data-issue="' + issue + '" data-testid="inbox-assist-copy">コピーする</button>'
    + '<button type="button" class="ibtn" data-act="as-close" data-testid="inbox-assist-close">閉じる</button></span></div>' : '';
  return '<div class="fy-row a-' + sm.tone + '" style="border-left:3px solid var(--c)" data-testid="inbox-assist" data-issue="' + issue + '" data-assist-kind="' + esc(a.kind || '') + '">'
    + '<div class="fy-title">' + tipTitle('span', 'as:' + issue, { issue, title, status: it && it.status, tag: { label: '手伝ってほしい' } }, shortTitle(title)) + '</div>'
    + '<div class="fy-meta">' + ilink(issue, it && it.url) + busyBadge(issue)
    + (it && it.parent != null ? '<span class="epicchip">EPIC ' + ilink(it.parent) + '</span>' : '')
    + '<span class="kind" data-testid="inbox-assist-chip">' + esc(sm.chip) + '</span><span class="sp"></span>' + fb + main + '</div>'
    + '<div class="fy-state">' + esc(a.what || '') + '<span class="small"> · ' + esc([sm.estimate, sm.who].filter(Boolean).join(' · ')) + '</span></div>'
    + (a.aheadDone ? '<div class="as-ahead" data-testid="inbox-assist-ahead">先に進めたこと: ' + esc(a.aheadDone) + '</div>' : '')
    + '<div class="fy-happens">' + happens + '</div>' + detail
    + '<button type="button" class="as-tog" data-act="as-tog" data-issue="' + issue + '">' + (open ? '頼みの中身を畳む' : '頼みの中身を開く') + '</button>'
    + confirm + handoff + '</div>';
}
function assistEntry(issue) { return (lastInbox.assists || []).find((q) => q.issue === issue) || null; }
async function assistAction(act, issue, t) {
  const entry = assistEntry(issue);
  if (act === 'as-cancel') { asConfirm = null; }
  else if (act === 'as-close') { asHandoff = null; }
  else if (!entry) return;
  else if (act === 'as-tog') { asOpen[issue] = !(asOpen[issue] != null ? asOpen[issue] : (lastInbox.assists || [])[0] === entry); }
  else if (act === 'as-done') { asConfirm = { issue, key: 'done' }; }
  else if (act === 'as-fb') { asConfirm = { issue, key: 'fallback' }; }
  else if (act === 'as-sess') { asHandoff = issue; }
  else if (act === 'as-copy') {
    const it = findItem(issue);
    const textFn = entry.assist && entry.assist.kind === 'host' ? hostHandoffText : assistHandoffText;
    if (await copyText(textFn({ issue, title: it ? it.title : '', assist: entry.assist }))) toast('#' + issue + ' の引き継ぎの文をコピーしました');
    asHandoff = null;
  } else if (act === 'as-do') {
    asConfirm = null;
    sendAnswer(issue, [{ q: 'assist', key: t.dataset.k === 'fallback' ? 'fallback' : 'done' }], true, t);
    return;
  }
  lastQuestionsHtml = '';
  rerender();
}
let openQuestion = null;   // いま開いている質問の Issue（null なら 1 件目）
let lastQuestionsHtml = '';
let lastInbox = { questions: [], assists: [], answered: [], learn: [], waits: [] };
let lastForYou = { sections: [], idle: [], start: [], counts: { total: 0, check: 0, answer: 0, go: 0, hand: 0 } };
let fyConfirm = null;     // 「これを行います」と確かめている行の Issue
let fyHandOver = null;    // 人間の作業を AI に渡すかを確かめている行の Issue（⋯ の「AI に始めてもらう」・#3167）
let fyStartOpen = false;  // 「AI に始めてもらえる（Backlog）」を開いているか（#3167）
let fyIdleOpen = false;   // 「人間の番ではない」を開いているか（5 秒ごとの描き直しで閉じないように覚える）
function renderInbox(d) {
  clearTipInfos(false);
  const focusTip = focusedTipKey();
  const items = (d.items || []).map((it) => Object.assign({}, it, { later: effectiveLater(it, laterPending) }));
  const m = inboxModel(Object.assign({}, d, { items }), lastLearn);
  lastInbox = m;
  // 質問の欄: メモを書いている途中は描き直さない（5 秒ごとの poll でカーソルが飛ぶのを防ぐ）
  const qEl = document.getElementById('inbox-q');
  const typing = document.activeElement && qEl.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA';
  const first = m.questions.length ? m.questions[0].issue : null;
  const qOpen = m.questions.some((q) => q.issue === openQuestion) ? openQuestion : first;
  // 🤝 手伝ってほしい は「答えが要る」の上（モックアップで決めた置き場所・#3821）
  const asHtml = (m.assists || []).length
    ? '<div class="fy-sec a-hand" data-testid="inbox-assists"><div class="feed-h">🤝 手伝ってほしい · ' + m.assists.length + '</div>'
      + m.assists.map((q, i) => assistCard(q, i)).join('') + '</div>' : '';
  const qHtml = asHtml + (m.questions.length ? '<div class="feed-h">答えが要る · ' + m.questions.length + '</div>' : '')
    + m.questions.map((q) => '<div class="fi-q">' + questionCard(q, q.issue === qOpen) + '</div>').join('')
    + m.answered.map((q) => '<div class="fi"><span class="kind c-done">答えた</span><span class="t">' + ilink(q.issue)
      + ' <span class="small">worker が答えを読んで先へ進めるのを待っています</span></span></div>').join('');
  if (!typing && qHtml !== lastQuestionsHtml) { qEl.innerHTML = qHtml; lastQuestionsHtml = qHtml; }
  // 学び・確かめてほしい
  document.getElementById('inbox-learn').innerHTML = m.learn.length
    ? '<div class="feed-h">学び · 確かめてほしい ' + m.learn.length + '</div>' + m.learn.map((l) => '<div class="fi" data-testid="inbox-learning">'
      + '<span class="kind c-notice">学び</span><span class="t">ためた学び ' + l.count + ' 件を規則に足しますか'
      + '<span class="from">' + esc(l.reason) + (l.error ? ' · 前回の失敗: ' + esc(l.error) : '') + '</span></span>'
      + '<span class="acts-r"><button type="button" class="ibtn" data-act="learn-act"' + (l.disabled ? ' disabled' : '') + '>' + esc(l.label) + '</button>'
      + '<button type="button" class="ibtn" data-drawer="tasks">中身を見る</button></span></div>').join('')
    : '';
  // 人間待ち: することごとの欄（確かめる → 答える → ゴーサイン → 分解 → 人間の作業）。中は P1 → P3（#2466・forYouModel）
  const fy = filterForYou(forYouModel(Object.assign({}, d, { items }), { repoUrl, now: Date.now() }), findQuery());
  lastForYou = fy;
  const fyAll = fy.sections.reduce((a, sec) => a.concat(sec.rows), []).concat(fy.idle).concat(fy.start || []);
  if (fyConfirm != null && !fyAll.some((w) => w.issue === fyConfirm && w.button)) fyConfirm = null;
  if (fyHandOver != null && !fyAll.some((w) => w.issue === fyHandOver)) fyHandOver = null;
  const lr = (t) => linkIssueRefs(t, repoUrl);
  const fyRow = (w) => {
    // EPIC そのものの札は題名の前（種類の札）、子の行の親 EPIC はリンクなので 2 行目に置く
    const kindChip = w.isEpic && w.parent == null ? '<span class="epicchip">EPIC</span>' : '';
    const parentChip = w.parent != null ? '<span class="epicchip">EPIC ' + ilink(w.parent) + '</span>' : '';
    // 「GitHub で Approve してマージする」の確かめの結果（#3259）。通らなければ押せなくして理由を出す
    const mc = w.act === 'merge-epic' ? mergeCheckOf(w) : null;
    const refused = Boolean(mc && !mc.ok);
    const btn = w.button ? '<button type="button" class="vbtn a-' + w.kind + '" data-act="fy-ask" data-issue="' + w.issue + '" data-testid="inbox-action"'
      + (refused ? ' disabled' : '')
      + ' title="' + esc(refused ? '確かめが通りません: ' + mc.reason : '押すと: ' + w.happens) + '">' + esc(w.button) + '</button>' : '';
    // 2 つ目のボタン（#3267）: 確認ページのある Release Check の行の「答えを AI に渡す」。⋯ の項目と同じ 🙋 を外す操作で、押すとすぐ送る
    const sec = w.secondary && w.secondary.act === 'delegate'
      ? '<button type="button" class="ibtn" data-act="delegate" data-issue="' + w.issue + '" data-op-key="delegate:' + w.issue + '" data-testid="inbox-secondary"'
        + (busyOps.has(opKey('delegate', w.issue)) ? ' disabled' : '')
        + ' title="' + esc('押すと: ' + w.secondary.happens) + '">' + esc(w.secondary.button) + '</button>' : '';
    const refusedNote = refused
      ? '<div class="fy-state" data-testid="inbox-merge-refused">⛔ 確かめが通りません: ' + esc(mc.reason) + '（直ったら ⋯ の「もう一度確かめる」）</div>' : '';
    // 確かめが通った: 行の中で PR を開く（開くのは人間の操作。Approve とマージは GitHub で）
    const mergeOpen = mc && mc.ok
      ? lr('GitHub で PR #' + mc.pr + ' を開く（確かめた topic ') + '<code data-testid="inbox-merge-sha">' + esc(mc.sha) + '</code>'
        + lr('）。Approve とマージは GitHub で行う。マージされたら EPIC #' + w.issue + ' は autopilot が閉じる')
        + mergeNotesHtml(mc.notes, esc) : ''; // 分類の案内には ⚠️ を付けない（mergeNoteIcon）
    // 押すとすぐ行わず、行の中で「これを行います」と確かめる
    const confirm = fyConfirm === w.issue && w.button && (w.act !== 'merge-epic' || (mc && mc.ok))
      ? '<div class="fy-confirm" role="status" data-testid="inbox-confirm"><span>これを行います: ' + (mergeOpen || lr(w.happens)) + '</span><span class="cbtns">'
        + '<button type="button" class="vbtn a-' + w.kind + '" data-act="fy-do" data-issue="' + w.issue + '" data-testid="inbox-confirm-do">' + (mergeOpen ? 'PR を開く' : '行う') + '</button>'
        + '<button type="button" class="ibtn" data-act="fy-cancel" data-testid="inbox-confirm-cancel">やめる</button></span></div>' : '';
    // 人間の作業（🙋 付きの Backlog）を AI に渡す確かめ（#3167）。「AI に渡す」で初めて送る
    const handOver = fyHandOver === w.issue
      ? '<div class="fy-confirm" role="status" data-testid="inbox-handover-confirm"><span>これを行います: 人間が行う作業 ' + lr('#' + w.issue)
        + ' を AI に渡す。Status を Sprint Backlog へ動かして 🙋 を外し、AI が実装を始めます</span><span class="cbtns">'
        + '<button type="button" class="vbtn a-start" data-act="fy-handover" data-issue="' + w.issue + '" data-op-key="delegate:' + w.issue + '" data-testid="inbox-handover-do">AI に渡す</button>'
        + '<button type="button" class="ibtn" data-act="fy-handover-cancel" data-testid="inbox-handover-cancel">やめる</button></span></div>' : '';
    // 1 行目は種類の札と題名だけにして、題名にペインの幅を使わせる（#2483）。番号・優先度・ボタンは 2 行目
    return '<div class="fy-row" data-testid="inbox-wait" data-issue="' + w.issue + '" data-kind="' + w.kind + '"'
      + (w.epicPhase ? ' data-epic-phase="' + esc(w.epicPhase) + '"' : '')
      // 答えたのに 🙋 が付いたまま（#2719）
      + (w.reminder ? ' data-reminder="1"' : '') + '>'
      + '<div class="fy-title" data-testid="inbox-wait-title">' + kindChip + tipTitle('span', 'i:' + w.issue, w, shortTitle(w.title)) + '</div>'
      + '<div class="fy-meta" data-testid="inbox-wait-meta">' + ilink(w.issue, w.url) + busyBadge(w.issue)
      + (w.prs || []).map((p) => '<span class="fy-pr">PR ' + ilink(p.number, repoUrl + '/pull/' + p.number) + '</span>').join('')
      + (w.priority ? '<span class="gprio ' + esc(w.priority.toLowerCase()) + '">' + esc(w.priority) + '</span>' : '')
      + parentChip + (w.later ? '<span class="small">💤 あとで</span>' : '')
      + '<span class="acts-r">' + btn + sec + moreBtn(w.issue) + '</span></div>'
      + (w.state ? '<div class="fy-state">' + lr(w.state) + '</div>' : '') + refusedNote
      + (w.happens ? '<div class="fy-happens"><b>押すと:</b> ' + lr(w.happens) + '</div>' : '') + confirm + handOver + '</div>';
  };
  const c = fy.counts;
  const sum = [['確かめる', c.check], ['答える', c.answer], ['ゴーサイン', c.go], ['人間の作業', c.hand]]
    .filter((x) => x[1]).map((x) => x[0] + ' ' + x[1]).join(' · ');
  document.getElementById('inbox-wait').innerHTML = fyAll.length
    ? '<div class="feed-h" data-testid="inbox-foryou-head">することがある · ' + c.total + (sum ? '<span class="fy-sum">' + esc(sum) + '</span>' : '') + '</div>'
      + fy.sections.map((sec) => '<div class="fy-sec a-' + sec.kind + '" data-testid="inbox-section" data-kind="' + sec.kind + '">'
        + '<div class="fy-sec-h"><span class="verb">' + esc(sec.verb) + '</span><span class="small">' + sec.rows.length + ' 件</span>'
        + '<span class="why">' + esc(sec.why) + '</span></div>' + sec.rows.map(fyRow).join('') + '</div>').join('')
      + (fy.idle.length ? '<details class="fy-fold a-idle" data-testid="inbox-idle"' + (fyIdleOpen ? ' open' : '') + '><summary>人間の番ではない · '
        + fy.idle.length + '（いま、することはありません）</summary>' + fy.idle.map(fyRow).join('') + '</details>' : '')
      // 🙋 なしの Backlog の Issue（#3167）。人間の番ではないので数えず、たたんでおく。始めてよければ AI に渡す
      + ((fy.start || []).length ? '<details class="fy-fold a-start" data-testid="inbox-backlog-start"' + (fyStartOpen ? ' open' : '') + '><summary>AI に始めてもらえる（Backlog） · '
        + fy.start.length + '（いまは進めないと置いたもの。始めてよければ AI に渡す）</summary>' + fy.start.map(fyRow).join('') + '</details>' : '')
    : '';
  renderRail(m);
  const total = inboxAskCount(m) + m.learn.length + fy.counts.total;
  document.getElementById('inboxcount').textContent = total + ' 件';
  document.getElementById('inbox-empty').hidden = total > 0 || m.answered.length > 0;
  restoreTipFocus(focusTip);
}

// ---- 探す欄（#2601）: Issues と「作業机」を同じ文字で絞りこむ ----
const findQuery = () => document.getElementById('q').value;
// 当たらない行を外す（件数も絞った後の数にする）。欄が空になったまとまりは出さない
function filterForYou(fy, q) {
  if (!String(q || '').trim()) return fy;
  const sections = fy.sections.map((sec) => Object.assign({}, sec, { rows: sec.rows.filter((w) => matchesQuery(w, q)) })).filter((sec) => sec.rows.length);
  const idle = fy.idle.filter((w) => matchesQuery(w, q));
  const start = (fy.start || []).filter((w) => matchesQuery(w, q));
  const n = (k) => sections.filter((sec) => sec.kind === k).reduce((a, sec) => a + sec.rows.length, 0);
  const counts = { check: n('check'), answer: n('answer'), go: n('go') + n('decompose'), hand: n('hand') };
  counts.total = counts.check + counts.answer + counts.go + counts.hand;
  return { sections, idle, start, counts };
}
// 題名の中の当たった文字に薄い地の印を付ける（エスケープした上で 1 か所だけ）
function markHit(text, q) {
  const t = String(text == null ? '' : text);
  const k = String(q || '').trim().toLowerCase().replace(/^#/, '');
  const i = k ? t.toLowerCase().indexOf(k) : -1;
  if (i < 0) return esc(t);
  return esc(t.slice(0, i)) + '<mark class="hit">' + esc(t.slice(i, i + k.length)) + '</mark>' + esc(t.slice(i + k.length));
}

// ---- Issues ----
const FILTERS = [['all', 'すべて'], ['human', '人間の番'], ['ai', 'AI が作業中'], ['stop', '止まった'], ['later', '💤 あとで']];
function renderChips(laterCount) {
  document.getElementById('chips').innerHTML = FILTERS.map(([k, label]) => '<button type="button" class="chip" data-f="' + k + '"'
    + ' aria-pressed="' + (boardFilter === k) + '">' + label + (k === 'later' ? ' ' + laterCount : '') + '</button>').join(' ');
}
// 優先度（EPIC #2384）。自分の Priority が無い行は親（EPIC）から継いだ値。表では左端の帯にし、P の文字は
// 題名のツールチップと ⋯ のメニューに出す（#2934）
function prioInfo(it) {
  const e = it.effectivePriority || { priority: it.priority || 'P2', source: it.priority ? 'own' : 'default' };
  const p = e.priority || 'P2';
  const tip = e.source === 'own' ? '優先度 ' + p : (e.source === 'inherited' ? '#' + e.from + ' から継いだ優先度 ' + p : '優先度は未設定（既定 ' + p + '）');
  return { priority: p, source: e.source, tip, epic: Boolean(it.tracker || it.kind === 'EPIC') };
}
// 左端の帯（4px・灰色の濃さ）。P が分からない行（EPIC の無いまとまりの見出しなど）は空
const bandCell = (p, tip) => '<td class="band' + (/^P[0-3]$/.test(p || '') ? ' band-' + p.toLowerCase() : '') + '"'
  + (p ? ' title="' + esc(tip || '優先度 ' + p) + '" data-testid="board-band" data-priority="' + esc(p) + '"' : '') + '><i></i></td>';
// 左端の Issue のリンク（#2471）。人間も AI も番号で話すので、いつも「#2512」と Issue の番号を出す（#2601）。
// PR は番号の右の小さな「PR」の印にする（乗せると PR #番号、押すと PR を開く。コンフリクトは止まったの色・#2934）。
// PR は open のものだけを並べ、merged / closed があれば ▼ のメニューに全部をまとめる（#1212 と同じ振り分け）。
function boardLinks(it) {
  if (!it || !it.issue) return '';
  const prSplit = splitPrsForTitle(it.prs);
  const prs = prSplit.inline.map((p) => {
    const conflict = p.state === 'OPEN' && p.mergeable === 'CONFLICTING';
    const state = p.isDraft ? 'draft' : 'open';
    return '<a class="lk prmark' + (conflict ? ' pr-conflict' : '') + '" href="' + esc(safeHref(repoUrl + '/pull/' + p.number)) + '" target="_blank" rel="noopener"'
      + ' aria-label="PR #' + p.number + ' を GitHub で開く"'
      + (conflict ? ' title="PR #' + p.number + ' base とコンフリクトしています" data-testid="board-pr-conflict"' : ' title="PR #' + p.number + ' ' + state + '" data-testid="board-pr"')
      + '>PR</a>';
  }).join('');
  return '<a class="lk" href="' + esc(safeHref(it.url || (repoUrl + '/issues/' + it.issue))) + '" target="_blank" rel="noopener"'
    + ' aria-label="Issue #' + it.issue + ' を GitHub で開く" title="#' + it.issue + '">#' + it.issue + '</a>'
    + prs + (prSplit.hasMenu ? prMenuBtn(it, prSplit.menu) : '');
}
// 「次の動き」の文の #番号を、別のタブで Issue を開くリンクにする（#2471）
function linkNums(s) {
  return esc(s).replace(/#([0-9]+)/g, (m, n) => '<a class="ilink" href="' + repoUrl + '/issues/' + n + '" target="_blank" rel="noopener">#' + n + '</a>');
}
// 「いま」の列（#2934）: 状態の点（色 + 形。言葉は読み上げとツールチップ）と、boardNow が選んだ一言。
// とても狭いときは、同じものを題名の下の 2 行目にも出す（CSS のコンテナクエリでどちらかを見せる）
function nowHtml(sem, n) {
  const r = boardNow(n, nowMode);
  // 人間待ちの一言は、人間が答えるところ（waitUrl。Spike の質問・分解案のコメントなど）へのリンクにする。
  // 前の「人間待ち」の列の印が持っていたリンクを、列をまとめても失わないため（#2934 のレビュー）
  const human = r.kind === 'human' && r.text.indexOf('人間: ') === 0 ? r.text.slice(4) : null;
  const body = human == null ? linkNums(r.text)
    : '<span class="who">人間:</span> ' + (n && n.humanUrl
      ? '<a class="ilink" data-testid="board-now-wait" href="' + esc(safeHref(n.humanUrl)) + '" target="_blank" rel="noopener">' + esc(human) + '</a>'
      : linkNums(human));
  const solid = sem.key === 'done' || sem.key === 'ai';
  return '<span class="nowc c-' + sem.key + ' k-' + r.kind + '" data-testid="board-now" data-kind="' + r.kind + '" title="' + esc(sem.label + ' · ' + r.text) + '">'
    + '<span class="dot' + (solid ? '' : ' ring') + (sem.key === 'ai' ? ' pulse' : '') + '" aria-hidden="true"></span>'
    + '<span class="sr">' + esc(sem.label) + '</span><span class="t">' + body + '</span></span>';
}
// 作業机の「すること」の札（人間が何を待たれているか）。作業机に出ていなければ人間待ちの理由の言葉
function humanTodo(issue, it) {
  const w = ((lastInbox && lastInbox.waits) || []).find((x) => x.issue === issue);
  if (w && w.tag && w.tag.label) return w.tag.label;
  const r = it && HUMAN_WAIT_REASONS.find((x) => x.key === it.waitReason);
  return r ? r.label : '人間の番';
}
const clockHm = (ms) => new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
function epicRow(r, now) {
  const g = r.group, e = r.epicItem;
  const pct = g.total ? Math.round(g.done / g.total * 100) : 0;
  const run = g.running || [];
  const since = run.length ? Math.min.apply(null, run.map((x) => x.since)) : null;
  const own = Boolean(e && r.sem.key === 'human' && ((lastInbox && lastInbox.waits) || []).some((w) => w.issue === e.issue));
  const human = own ? humanTodo(e.issue, e)
    : r.humanN ? '待ち ' + r.humanN + ' 件' : g.pendingDecisions ? '決定待ち ' + g.pendingDecisions + ' 件' : null;
  const n = {
    human: r.sem.key === 'stop' ? null : human,
    humanUrl: own ? (e.waitUrl || null) : null,
    phase: run.length ? run.map((x) => '#' + x.issue + ' ' + x.phase).join('・') : null,
    minutes: since ? mins(now - since) : null,
    next: [g.stageLabel, g.remaining ? '残り ' + g.remaining + ' 件' : ''].filter(Boolean).join(' · ') || null,
    eta: g.eta ? (g.eta.at <= now ? 'いま確認できます' : clockHm(g.eta.at) + ' ごろ') : null,
    status: e ? e.status : null,
  };
  // 帯はまとまりを並べた優先度（g.priority）と同じ値にする。EPIC の行が既定の値なら、まとまりの値を使う（#3550）
  const ePi = e ? prioInfo(e) : null;
  const gm = /^\s*(P[0-3])\b/i.exec(g.priority || '');
  const gp = gm ? gm[1].toUpperCase() : null;
  // EPIC の行の優先度が未設定なら、子の値で並べていることをツールチップに書く（EPIC 自身の値と読みちがえないように）
  const pi = ePi && ePi.source !== 'default' ? ePi
    : (gp ? { priority: gp, tip: ePi ? '優先度は未設定（子の優先度 ' + gp + ' で並べています）' : '優先度 ' + gp } : ePi);
  const title = g.solo ? '<span>EPIC に属さない' + (g.priority ? ' · ' + esc(g.priority) : '') + '</span>'
    : tipTitle('span', 'b:e:' + g.key, { issue: g.epic, title: g.title, status: [e && e.status, pi && pi.tip].filter(Boolean).join(' · ') }, shortTitle(g.title));
  const links = g.solo ? '' : boardLinks(Object.assign({ issue: g.epic, url: g.url }, e || {}));
  const prog = g.total && !g.solo;
  const now2 = nowHtml(r.sem, n);
  return '<tr class="epic' + (r.aiRun ? ' ai-run' : '') + '"' + (e ? ' data-issue="' + e.issue + '"' : '') + ' data-testid="board-epic" data-key="' + esc(g.key) + '">'
    + bandCell(pi && pi.priority, pi && pi.tip)
    + '<td><button type="button" class="exp" data-act="exp" data-key="' + esc(g.key) + '" aria-expanded="' + r.open + '" aria-label="sub-issue を開く">▶</button></td>'
    + '<td class="links">' + links + '</td>'
    + '<td class="title"><span class="tx">' + title + busyBadge(e ? e.issue : null)
    + (prog ? '<span class="epcount" data-testid="board-epic-count">' + g.done + '/' + g.total + '</span>' : '') + '</span>'
    + '<span class="sub2">' + now2 + '</span>'
    + (prog ? '<span class="epbar" data-testid="board-epic-bar" title="' + g.done + ' / ' + g.total + '"><i style="width:' + pct + '%"></i></span>' : '') + '</td>'
    + '<td class="now">' + now2 + '</td>'
    + '<td class="mcell">' + (e ? moreBtn(e.issue) : '') + '</td></tr>';
}
function kidRow(it, sem, runningBy, myAssignee, now) {
  const r = runningBy[it.issue];
  const assignees = it.assignees || [];
  // オーナー（駆動担当）を明示。自分がオーナーでない共同担当行には 👁 + オーナー login を付ける（#938）
  const who = assignees.map((a) => (a === it.owner ? a + '（駆動）' : a)).join(', ');
  const observing = (myAssignee && it.owner && it.owner !== myAssignee)
    ? ' <span class="subtext" title="駆動者は ' + esc(it.owner) + '（自分は観察中）">👁 ' + esc(it.owner) + '</span>'
    : '';
  const marks = (it.tracker ? ' <span class="subtext" title="tracker (分解済み親)">🧭</span>' : '')
    + (it.waiting ? ' <span class="subtext" title="先行 Issue (autopilot-after) の完了待ち">⏳</span>' : '')
    + (effectiveLater(it, laterPending) ? ' <span class="subtext" title="あとでやる">💤</span>' : '');
  const s = it.subIssues || {};
  const prog = s.total ? '<span class="epcount" data-testid="board-sub-count">' + s.completed + '/' + s.total + '</span>' : '';
  // 続きの確認（Awaiting Continuation・EPIC #906）は残りのタスクの数を添える（#913）
  const cont = it.aiStatus === 'Awaiting Continuation' && it.continuationRemaining != null ? '（残 ' + it.continuationRemaining + '）' : '';
  const n = {
    human: sem.key === 'human' ? humanTodo(it.issue, it) + cont : null,
    humanUrl: sem.key === 'human' ? (it.waitUrl || null) : null,
    phase: r ? r.phase : null,
    minutes: r ? mins(now - r.since) : null,
    waitingOn: it.waiting ? (it.waitingOn || []) : [],
    next: it.waiting && !(it.waitingOn || []).length ? '依存待ち' : (it.aiStatus || null),
    status: it.status || null,
  };
  const pi = prioInfo(it);
  const now2 = nowHtml(sem, n);
  return '<tr class="kid' + (boardRowRunning(sem.key, r) ? ' ai-run' : '') + copyFlashAttrs(it) + '" data-issue="' + it.issue + '" data-testid="board-item">'
    + bandCell(pi.priority, pi.tip)
    + '<td></td><td class="links">' + boardLinks(it) + '</td>'
    + '<td class="title"><span class="tx">'
    + tipTitle('span', 'b:' + it.issue, { issue: it.issue, title: it.title, status: [it.status, pi.tip].filter(Boolean).join(' · '), note: who ? '担当: ' + who : '' },
      null, markHit(shortTitle(it.title), findQuery()))
    + prog + sizeBadge(it.size) + marks + observing + busyBadge(it.issue) + '</span>'
    + '<span class="sub2">' + now2 + '</span>'
    + (s.total ? '<span class="epbar"><i style="width:' + (s.percent || 0) + '%"></i></span>' : '') + '</td>'
    + '<td class="now">' + now2 + '</td>'
    + '<td class="mcell">' + moreBtn(it.issue) + '</td></tr>';
}
let lastBoardRows = [];
function renderBoard(d) {
  const now = Date.now();
  const running = (d.running || []).map((r) => r.issue);
  const runningBy = {};
  for (const r of d.running || []) runningBy[r.issue] = r;
  const myAssignee = d.assignee || null;
  const items = d.items || [];
  const later = items.filter((it) => effectiveLater(it, laterPending)).map((it) => it.issue);
  renderChips(later.length);
  const rows = boardRows(d.epicGroups || [], items, {
    filter: boardFilter, query: findQuery(), open: Array.from(openGroups), running, later,
  });
  lastBoardRows = rows;
  prMenuItems = {};
  clearTipInfos(true);
  const focusTip = focusedTipKey();
  const html = rows.map((r) => (r.type === 'epic' ? epicRow(r, now)
    : r.type === 'kid' ? kidRow(r.item, r.sem, runningBy, myAssignee, now)
      : '<tr class="kid"><td class="band"></td><td></td><td></td><td class="title muted" colspan="3">表示する sub-issue はありません</td></tr>')).join('');
  document.getElementById('rows').innerHTML = html
    || '<tr><td colspan="6" class="muted">' + (boardFilter === 'later'
      ? '（あとでやる の Issue はありません。行の ⋯ の「💤 あとで」で移せます）'
      : '（表示する Issue はありません）') + '</td></tr>';
  // 動いている行の光は、描き直し（5 秒ごと）のたびに左端へ跳ばないよう、時計に合わせて途中から流す（#3263）
  const sweepDelay = boardSweepDelay(Date.now(), getComputedStyle(document.documentElement).getPropertyValue('--ap-motion-sweep'));
  document.querySelectorAll('#rows tr.ai-run').forEach((tr) => tr.style.setProperty('--sweep-delay', sweepDelay + 'ms'));
  const groups = d.epicGroups || [];
  const solos = groups.filter((g) => g.solo);
  const soloN = solos.reduce((n, g) => n + (g.items || []).length, 0);
  document.getElementById('boardcount').textContent = 'EPIC ' + groups.filter((g) => !g.solo).length + ' 件'
    + (solos.length ? ' · EPIC に属さない ' + soloN + ' 件' : '');
  restorePrMenu();
  restoreTipFocus(focusTip);
}
// ---- 実行履歴（横の欄） ----
function renderHistory(d) {
  const OUTCOME = { done: '✅ done', hitl: '🙋 hitl', error: '❌ error', failed: '💥 failed', 'invalid-result': '⚠️ invalid', exception: '💥 exception', stopped: '⏹ stopped' };
  const rows = (d.history || []).map((h) =>
    '<tr><td class="muted">' + new Date(h.endedAt).toLocaleString('ja-JP', { hour12: false }) + '</td>'
    + '<td>' + ilink(h.issue) + '</td>'
    + '<td>' + esc(h.phase) + '</td>'
    + '<td>' + (OUTCOME[h.outcome] || esc(h.outcome)) + '</td>'
    + '<td class="muted">' + esc(h.note || '') + '</td></tr>');
  document.getElementById('hist').innerHTML = rows.join('')
    || '<tr><td colspan="5" class="muted">（まだ実行履歴はありません）</td></tr>';
}

// ---- 「作業机」の開け閉め（幅の広い画面だけ。閉じても細い帯に件数を残す） ----
const INBOX_OPEN_KEY = 'autopilot:inboxOpen';
let inboxOpen = true;
try { inboxOpen = localStorage.getItem(INBOX_OPEN_KEY) !== 'false'; } catch (e) { /* storage 不可でも開いたまま動く */ }
function setInboxOpen(open) {
  inboxOpen = Boolean(open);
  try { localStorage.setItem(INBOX_OPEN_KEY, String(inboxOpen)); } catch (e) { /* storage 不可でも動く */ }
  applyInboxOpen();
  // 閉じた作業机のタイトルのものだけ消す（Issues の表のものは残す）
  if (titleTipDisabled(tipState.open, { wide: wideLayout(), inboxOpen })) titleTipEvent({ type: 'gone' });
}
function applyInboxOpen() {
  const stage = document.getElementById('stage');
  stage.classList.toggle('inbox-closed', !inboxOpen);
  document.getElementById('inboxtoggle').setAttribute('aria-expanded', String(inboxOpen));
  document.getElementById('inbox-rail').setAttribute('aria-expanded', String(inboxOpen));
  const f = clampDeskFrac(deskFrac, stage.clientWidth);
  stage.style.setProperty('--desk-w', (f * 100).toFixed(2) + '%');
  document.getElementById('split').setAttribute('aria-valuenow', String(inboxOpen ? Math.round(f * 100) : 0));
}

// ---- 作業机の幅（#2681）。左のペインの割合で覚える。判断は monitor-split.js の純粋関数 ----
const DESK_WIDTH_KEY = 'autopilot:deskWidth';
let deskFrac = parseDeskFrac(null);
try { deskFrac = parseDeskFrac(localStorage.getItem(DESK_WIDTH_KEY)); } catch (e) { /* storage 不可でも既定の幅で動く */ }
function setDesk(open, frac) {
  deskFrac = frac;
  try { localStorage.setItem(DESK_WIDTH_KEY, String(deskFrac)); } catch (e) { /* storage 不可でも動く */ }
  setInboxOpen(open);
}
(() => {
  const split = document.getElementById('split');
  const stage = document.getElementById('stage');
  split.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !wideLayout()) return;
    e.preventDefault();
    split.setPointerCapture(e.pointerId);
    stage.classList.add('dragging');
    titleTipEvent({ type: 'gone' });
    // 左端まで引いて閉じたときは、引きはじめの幅を覚えておく（閉じた帯を押すとこの幅で開く）
    const startFrac = inboxOpen ? deskFrac : clampDeskFrac(deskFrac, stage.clientWidth);
    const readout = document.createElement('span');
    readout.className = 'readout';
    split.appendChild(readout);
    const move = (ev) => {
      const r = stage.getBoundingClientRect();
      const plan = deskDragPlan(ev.clientX - r.left, r.width);
      if (!plan.open) { inboxOpen = false; readout.textContent = '離すと閉じる'; }
      else { inboxOpen = true; deskFrac = plan.frac; readout.textContent = Math.round(plan.frac * r.width) + 'px · ' + Math.round(plan.frac * 100) + '%'; }
      applyInboxOpen();
    };
    const up = () => {
      stage.classList.remove('dragging');
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
      split.removeEventListener('pointercancel', up);
      readout.remove();
      setDesk(inboxOpen, inboxOpen ? deskFrac : startFrac);
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
    split.addEventListener('pointercancel', up);
  });
  split.addEventListener('dblclick', () => setDesk(true, parseDeskFrac(null)));
  split.addEventListener('keydown', (e) => {
    // 窓を狭めたあとは覚えた割合が見えている幅より広いことがあるので、見えている幅から動かす
    const w = stage.clientWidth;
    const plan = deskKeyPlan(e.key, { open: inboxOpen, frac: clampDeskFrac(deskFrac, w) }, w);
    if (!plan) return;
    e.preventDefault();
    setDesk(plan.open, plan.frac);
  });
  // 窓の大きさが変わったら、左 300px・右 420px の抑えを当て直す（覚えた割合は変えない）
  window.addEventListener('resize', applyInboxOpen);
})();

// ---- 見出しの「✓ HH:MM 時点」と回る印（#2681・#2691）。daemon の tick・ボードの取り直しと、作業机の読み直し ----
// 作業机は、答え（/board）・止まっている worker（/blocked）・学びとタスク（/learnings・/tasks）をモニターが読み直すあいだも読み直し中（fetch の包みが知らせる）
// 読み直しが 1 秒を超えたときだけ、✓ の場所（同じ 13px）を回る印にし、出したら 0.6 秒は残す（freshSpinPlan）。文は置きかえないので見出しの幅が変わらない
let deskReading = 0;
let deskReadAt = null;
const freshSpin = { desk: { busySince: null, shownSince: null, timer: null }, board: { busySince: null, shownSince: null, timer: null } };
const ICON_CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4 6.6 11.3 12.5 4.9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_CLOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.3 1.5"/></g></svg>';
// 読み直しの始まりを覚え、回る印を出すかを決める。1 秒・0.6 秒の境目はイベントが無いので、タイマーで描き直す
function freshSpinFor(key, busy, now) {
  const s = freshSpin[key];
  if (!busy) s.busySince = null;
  else if (s.busySince == null) s.busySince = now;
  const plan = freshSpinPlan({ busySince: s.busySince, shownSince: s.shownSince, now });
  s.shownSince = plan.shownSince;
  clearTimeout(s.timer);
  s.timer = plan.recheckInMs == null ? null : setTimeout(renderFresh, plan.recheckInMs + 10);
  return plan.spin;
}
function paintFresh(id, mark, busyTip) {
  const el = document.getElementById(id);
  if (!el) return;
  // 「（古い）」の注意の色は回る印のあいだも文に残す（回る印は自分の AI の色を持つ）
  el.className = 'fresh' + (mark.state === 'stale' ? ' stale' : mark.spin ? ' busy' : '');
  const icon = mark.spin ? '<span class="spin"></span>' : mark.state === 'stale' ? ICON_CLOCK : ICON_CHECK;
  el.innerHTML = mark.state === 'none' ? '' : '<span class="slot">' + icon + '</span>' + esc(mark.text);
  el.title = mark.spin ? busyTip : (mark.state === 'none' ? '' : '最後に取り直した時刻');
}
function renderFresh() {
  const d = lastBoard || {};
  const now = Date.now();
  const deskSpin = freshSpinFor('desk', deskReading > 0 || Boolean(d.ticking), now);
  const boardSpin = freshSpinFor('board', Boolean(d.ticking || d.boardRefreshing), now);
  paintFresh('deskfresh', freshnessMark({ busy: deskSpin, at: deskReadAt, now, intervalMs: d.intervalMs }), '読み直しています');
  paintFresh('boardfresh', freshnessMark({ busy: boardSpin, at: d.updatedAt, now, intervalMs: d.intervalMs }),
    d.boardRefreshing ? 'GitHub から取り直しています' : 'tick を走らせています');
  // 閉じた帯の机のアイコンも、同じ 1 秒の規則で回す
  const rail = document.querySelector('#inbox-rail > svg');
  if (rail) rail.classList.toggle('spinning', deskSpin);
}
window.addEventListener('ap-desk-read', (ev) => {
  deskReading = Math.max(0, deskReading + (ev.detail.phase === 'start' ? 1 : -1));
  if (ev.detail.phase === 'end' && ev.detail.ok) deskReadAt = Date.now();
  renderFresh();
});
// 閉じた帯の件数（答え・学び・人間待ち）。0 件も薄く出して「無い」ことが分かるようにする
function renderRail(m) {
  const b = (cls, n, label, tip) => '<span class="rb ' + cls + (n ? '' : ' zero') + '" title="' + esc(tip + ' ' + n + ' 件') + '"><b>' + n + '</b><span>' + label + '</span></span>';
  document.getElementById('railbadges').innerHTML = b('c-human', inboxAskCount(m), '答え', '答えが要る・手伝ってほしい')
    + b('c-notice', m.learn.length, '学び', '確かめてほしい学び') + b('c-idle', lastForYou.counts.total, 'すること', '人間がすること');
}
const wideLayout = () => window.matchMedia('(min-width: 900px)').matches;

// ---- 900px 未満のタブ ----
const TAB_ICONS = ${JSON.stringify({ inbox: ICON_DESK, board: ICON_LIST })};
function renderTabs() {
  const d = lastBoard || {};
  const m = lastInbox;
  const counts = {
    inbox: inboxAskCount(m) + m.learn.length + lastForYou.counts.total,
    board: (d.epicGroups || []).length,
    hist: (d.history || []).length,
    tasks: taskBadge(lastTasks).count + (lastLearn ? lastLearn.count || 0 : 0),
  };
  const defs = [['inbox', '作業机'], ['board', 'Issues'], ['hist', '実行履歴'], ['tasks', '学び・タスク']];
  document.getElementById('viewtabs').innerHTML = defs.map(([id, label], i) => '<button type="button" class="tab" role="tab" data-tab="' + id + '"'
    + ' aria-selected="' + (view === id) + '">' + (TAB_ICONS[id] || '') + label + '<span class="cnt' + (id === 'inbox' && counts[id] ? ' hum' : (id === 'tasks' && counts[id] ? ' has' : '')) + '">'
    + counts[id] + '</span><kbd>' + (i + 1) + '</kbd></button>').join('');
  document.querySelectorAll('.stage > section').forEach((s) => s.classList.toggle('on', s.dataset.sec === view));
}
// 欄へ移る（数字キー・タブ）。実行履歴と学び・タスクは横の欄を開く
function goTo(target) {
  if (target === 'hist' || target === 'tasks') { openDrawer(target); return; }
  if (target === 'inbox' && !inboxOpen && wideLayout()) setInboxOpen(true);
  view = target;
  renderTabs();
  const el = document.getElementById(target === 'inbox' ? 'sec-inbox' : 'sec-board');
  el.focus({ preventScroll: true });
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 700);
}

// ---- 横の欄（drawer） ----
function openDrawer(which) {
  closeMenus();
  document.getElementById('drawertitle').textContent = which === 'hist' ? '実行履歴' : which === 'fail' ? '失敗した操作' : '学び・タスク';
  document.getElementById('pane-hist').hidden = which !== 'hist';
  document.getElementById('pane-tasks').hidden = which !== 'tasks';
  document.getElementById('pane-fail').hidden = which !== 'fail';
  document.getElementById('drawer').classList.toggle('fail', which === 'fail');
  if (which === 'fail') renderFailures();
  document.getElementById('failclear').hidden = which !== 'fail' || currentFailures().length === 0;
  document.getElementById('drawer').hidden = false;
  document.getElementById('scrim').hidden = false;
}
function closeDrawer() {
  document.getElementById('drawer').hidden = true;
  document.getElementById('scrim').hidden = true;
}

// ---- メニュー（上の ⋯ と行の ⋯） ----
let menuActs = [];
function placeMenu(el, anchor) {
  const r = anchor.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, r.right - el.offsetWidth)) + 'px';
  const below = r.bottom + 4;
  el.style.top = (below + el.offsetHeight > window.innerHeight - 8 ? Math.max(8, r.top - el.offsetHeight - 4) : below) + 'px';
}
function closeMenus() {
  openMenuKey = null;
  document.getElementById('layer').innerHTML = '';
  document.getElementById('globalmenu').hidden = true;
  document.getElementById('globalmenubtn').setAttribute('aria-expanded', 'false');
}
function openMenu(anchor, entries) {
  closeMenus();
  menuActs = [];
  const note = (e) => (e.note ? '<span class="note">' + esc(e.note) + '</span>' : '');
  const html = entries.map((e) => {
    if (e === '-') return '<hr>';
    if (e.prio) {
      return '<div class="menu-hd">優先度' + (e.prio.epic ? '（継いでいる sub-issue にも効く）' : '') + '</div>'
        + '<div class="prios" role="group" aria-label="優先度" data-testid="row-menu-priority">'
        + ['P0', 'P1', 'P2', 'P3'].map((p) => {
          const cur = p === e.prio.priority;
          const i = menuActs.push(cur && e.prio.source === 'own' ? null : () => setPriority(e.issue, p)) - 1;
          return '<button type="button" role="menuitemradio" aria-checked="' + cur + '" data-mi="' + i + '" data-op-key="priority:' + e.issue + '"'
            + ' title="' + esc(cur ? e.prio.tip : '優先度を ' + p + ' にする') + '">' + p + '</button>';
        }).join('') + '</div>';
    }
    if (e.href) return '<a role="menuitem" target="_blank" rel="noopener" href="' + esc(safeHref(e.href)) + '">' + esc(e.label) + note(e) + '</a>';
    const i = menuActs.push(e.act || null) - 1;
    return '<button type="button" role="menuitem" data-mi="' + i + '"' + (e.disabled ? ' disabled' : '') + '>' + esc(e.label) + note(e) + '</button>';
  }).join('');
  const layer = document.getElementById('layer');
  layer.innerHTML = '<div class="menu" role="menu" id="rowmenu" data-testid="row-menu">' + html + '</div>';
  placeMenu(layer.firstChild, anchor);
}
// 行の ⋯: 今の行に効くものだけを並べる。一時停止・やめるは将来の操作（押せない）
function openRowMenu(anchor, issue) {
  const it = findItem(issue) || { issue };
  const running = runningIssues();
  const entries = [{ label: 'GitHub で開く', href: it.url || (repoUrl + '/issues/' + issue) }];
  if (it.title) entries.push({ label: '📋 Issue と PR をコピー', act: () => copyIssue(issue) });
  for (const p of (splitPrsForTitle(it.prs).menu.length ? splitPrsForTitle(it.prs).menu : splitPrsForTitle(it.prs).inline.map((x) => Object.assign({ kind: x.isDraft ? 'draft' : 'open' }, x)))) {
    entries.push({ label: PR_KIND_ICON[p.kind] + ' PR#' + p.number, note: p.kind, href: repoUrl + '/pull/' + p.number });
  }
  if (running.indexOf(issue) >= 0) entries.push({ label: 'worker の log を見る', act: () => openLog(issue) });
  // 全部 OK で「GitHub で Approve してマージする」が主ボタンになった EPIC でも、確認ページへ戻れるようにする（#2544）
  if (it.releaseMerge && it.releasePageUrl) entries.push({ label: '📄 確認ページを開く', href: it.releasePageUrl });
  // 確かめが通らなかった EPIC は、直ったあとにもう一度確かめる（#3259）
  const mw = findForYou(issue);
  if (mw && mw.act === 'merge-epic' && mergeCheckOf(mw) && !mergeCheckOf(mw).ok) {
    entries.push(busyOps.has(opKey('release-check/merge-check', issue)) ? { label: '⏳ 確かめています', disabled: true }
      : { label: '🔄 もう一度確かめる', note: 'GitHub で開く前の確かめ', act: () => checkMergeEpic(mw) });
  }
  // 分解案の確認待ちの EPIC（#2768）は、分解案のコメントのある Issue を開けるようにする
  const fyw = findForYou(issue);
  if (fyw && fyw.proposalUrl) entries.push({ label: '📄 分解案を開く', href: fyw.proposalUrl });
  // 前の「AI に任せる」は、いつも使うものではないので ⋯ に残す（#2466）
  const wait = (lastInbox.waits || []).find((w) => w.issue === issue);
  // 確認ページ（#2474）で答えを送ったあと、🙋 を外して AI に読ませる。ダイアログは確認ページが開けないときの予備
  if (wait && wait.release && it.releasePageUrl) {
    entries.push({ label: '📄 確認ページを開く', href: it.releasePageUrl });
    entries.push({ label: '✨ 確認ページの答えを AI に渡す', note: '🙋 を外す', act: () => delegateIssue(issue) });
  }
  // 人間の回のリリース確認を、新しい決まりの AI の回からやり直す（#3944）。まだ送っていない確認ページの答えは使わない
  if (wait && wait.release) {
    entries.push(busyOps.has(opKey('release-check/ai-redo', issue)) ? { label: '⏳ 依頼中', disabled: true }
      : { label: '🔁 AI の回からやり直す', note: '送っていない答えは使わない', act: () => redoReleaseAi(issue) });
  }
  if (wait && wait.goLabel) {
    entries.push({ label: '✨ ' + wait.goLabel, act: () => (wait.release ? openRelease(issue) : wait.fix ? openFix(issue) : delegateIssue(issue)) });
  }
  // Backlog の Issue を Sprint Backlog へ動かして AI に渡す（#3167）。🙋 付き（人間の作業）は確かめてから渡す
  if (it.title && canStartBacklog(it, running)) {
    const hand = Boolean(it.hitl);
    entries.push(busyOps.has(opKey('delegate', issue)) ? { label: '⏳ 依頼中', disabled: true }
      : { label: '✨ AI に始めてもらう（Sprint Backlog へ）', note: hand ? '人間の作業。確かめてから渡す' : '🙋 なし', act: () => startBacklog(issue, hand) });
  }
  if (it.title && canResolveConflict(it, running)) {
    entries.push(busyOps.has(opKey('resolve-conflict', issue)) ? { label: '⏳ 依頼中', disabled: true }
      : { label: '🔀 コンフリクトを解消', note: 'Status と 🙋 は変えない', act: () => resolveConflict(issue) });
  }
  if (it.title && canToggleLater(it)) {
    const p = laterPending[issue];
    if (p && p.inFlight) entries.push({ label: '⏳ 処理中', disabled: true });
    else if (effectiveLater(it, laterPending)) entries.push({ label: '↩ 今やる', note: '💤 later を外す', act: () => toggleLater(issue, false) });
    else entries.push({ label: '💤 あとで', note: 'autopilot の処理は変わらない', act: () => toggleLater(issue, true) });
  }
  // 優先度は ⋯ の中で P0〜P3 を選ぶ（#2934）。いまの値を押した形にし、EPIC では継いでいる sub-issue にも効くと添える
  if (it.title) entries.push('-', { prio: prioInfo(it), issue });
  entries.push({ label: '📋 claude へ: check autopilot #' + issue, act: () => copyText('check autopilot #' + issue) });
  entries.push('-', { label: '一時停止', note: '今後', disabled: true }, { label: 'やめる（Icebox へ）', note: '今後', disabled: true });
  openMenu(anchor, entries);
  openMenuKey = 'row:' + issue;
}

// ---- 操作 ----
// 作業机の動詞のボタン（#2466）: 「行う」を押したときだけ行う。EPIC にまとめたゴーサインは子ごとに POST /delegate
function findForYou(issue) {
  return lastForYou.sections.reduce((a, sec) => a.concat(sec.rows), []).concat(lastForYou.idle).concat(lastForYou.start || []).find((w) => w.issue === issue) || null;
}
async function doForYou(issue, btn) {
  const w = findForYou(issue);
  fyConfirm = null;
  if (!w) { rerender(); return; }
  const wurl = w.url ? safeHref(w.url) : '#'; // 作業机の行き先も https だけ（#2903）
  if (w.act === 'open' && wurl !== '#') window.open(wurl, '_blank', 'noopener');
  else if (w.act === 'release') { if (wurl !== '#') window.open(wurl, '_blank', 'noopener'); openRelease(issue); }
  else if (w.act === 'answer') { openQuestion = (w.targets && w.targets[0]) || issue; lastQuestionsHtml = ''; }
  else if (w.act === 'resolve') {
    // コンフリクトの解消（#2524）。行の ⋯ の「🔀 コンフリクトを解消」と同じ POST /resolve-conflict。送っている間は押せない
    await resolveConflict((w.targets && w.targets[0]) || issue, btn);
    return;
  }
  else if (w.act === 'merge-epic') {
    // 確かめが通ったときだけ開く（行の中の「PR を開く」）。Approve とマージは GitHub で人間が行う
    const mc = mergeCheckOf(w);
    const href = mc && mc.ok && mc.url ? safeHref(mc.url) : '#';
    if (href !== '#') window.open(href, '_blank', 'noopener');
  }
  else if (w.act === 'undo-handover') { await undoHandover(issue, btn); return; }
  else if (w.act === 'close-epic') { await closeEpic(w, btn); return; }
  else if (w.act === 'delegate' && w.targets.length > 1) { await delegateMany(w, btn); return; }
  else if (w.act === 'delegate') { for (const n of w.targets) await delegateIssue(n, btn, btn ? opKeyForControl(controlOf(btn)) : null); return; }
  rerender();
}
// 「GitHub で Approve してマージする」（#2544・#3259）: develop は人間の Approve が必須なので、autopilot はマージしない。
// 押すと daemon がトラッカー・PR を読み直して確かめ（POST /release-check/merge-check。読むだけ）、通れば行の中に
// 「PR を開く」を出す（押したその場で開くので、ブラウザのポップアップの止めに当たらない）。通らなければボタンを押せなくして
// 理由を出す（⋯ の「もう一度確かめる」でやり直す）。結果は EPIC ごとに、確かめた topic の SHA と組で覚える
// （新しい全部 OK の結果で SHA が変わったら、覚えたものは使わない）。マージされたら daemon が次のボードの更新で EPIC を閉じる
let mergeChecks = {};
function mergeCheckOf(w) {
  const m = w ? mergeChecks[w.issue] : null;
  return m && m.head === (w.mergeHead || null) ? m : null;
}
async function checkMergeEpic(w, btn) {
  delete mergeChecks[w.issue];
  fyConfirm = null;
  const head = w.mergeHead || null;
  await runOp({ op: 'release-check/merge-check', issue: w.issue, btn, query: { issue: w.issue }, body: {},
    ok: () => null,
    onOk: (j) => {
      mergeChecks[w.issue] = { head, ok: true, url: j.url || null, pr: j.pr, sha: j.head || '', notes: j.notes || [] };
      fyConfirm = w.issue;
    },
    err: (m, e) => {
      // 「いまはできない」（処理中など）は覚えない。待てば通るので、ボタンは押せるままにする
      if (isNotNowError(e)) return 'EPIC #' + w.issue + ' はいま確かめられません: ' + m;
      // 読み取りの失敗（502）・daemon につながらないなどは、確かめの断り（409）ではない。押せなくせず、もう一度押せるままにする
      if (!(e && e.status === 409)) return 'EPIC #' + w.issue + ': GitHub で開く前の確かめができませんでした: ' + m;
      mergeChecks[w.issue] = { head, ok: false, reason: m };
      return 'EPIC #' + w.issue + ': GitHub で開く前の確かめが通りません: ' + m;
    } });
  rerender();
}
// 「AI の回からやり直す」（#3944）: daemon がトラッカーに目印を書いて 🙋 を外す（POST /release-check/ai-redo）
async function redoReleaseAi(issue, btn) {
  await runOp({ op: 'release-check/ai-redo', issue, btn, query: { issue }, body: {},
    ok: (j) => 'EPIC #' + issue + ' のリリース確認を round ' + j.from + ' から AI の回でやり直します',
    err: (m) => 'EPIC #' + issue + ' を AI の回からやり直せませんでした: ' + m });
  await refresh();
}
// 「渡すのを取り消す」（#5614）: AI に渡した答えを、読み始める前に取り消す（POST /release-check/undo）
async function undoHandover(issue, btn) {
  await runOp({ op: 'release-check/undo', issue, btn, query: { issue }, body: {},
    ok: () => '#' + issue + ' の答えを渡すのを取り消しました。「答えを AI に渡す」からやり直せます',
    err: (m) => '#' + issue + ' の答えを渡すのを取り消せませんでした: ' + m });
  await refresh();
}
// 「EPIC を閉じる」（#2544 の予備の口）: topic → develop の PR はマージ済みなのに開いたままの EPIC。daemon が PR を読み直してから閉じる
async function closeEpic(w, btn) {
  await runOp({ op: 'release-check/close', issue: w.issue, btn, background: true, query: { issue: w.issue }, body: {},
    accepted: 'EPIC #' + w.issue + ' を閉じるのを受け付けました',
    ok: () => 'EPIC #' + w.issue + ' を閉じました', done: () => 'EPIC #' + w.issue + ' を閉じました',
    err: (m) => 'EPIC #' + w.issue + ' を閉じられませんでした: ' + m });
  await refresh();
}
// 「この EPIC を AI に任せる」（#2475）: 子の 🙋 を 1 件ずつ外し、結果を 1 回だけ知らせる
// 子ごとに後ろで続けてもらい、全部が済んだら 1 回だけ知らせる（受け付けで断られた子は、その場で失敗に数える）
let delegateGroupSeq = 0;
// 任せられなかった子が全部「いまはできない」の断り（処理中など）なら、失敗の一覧に載らないので「一覧で見る」を付けない（#3026）
function delegateManyMessage(epic, g) {
  if (g.failed.length) return { text: '#' + epic + ': ' + g.ok.length + ' 件を任せ、' + g.failed.map((f) => '#' + f.issue).join('・') + ' は任せられませんでした: ' + g.failed[0].error, isErr: true, list: g.failed.every((f) => f.notNow) ? false : undefined };
  return { text: '#' + epic + ' を AI に任せました（子 ' + g.ok.length + ' 件の 🙋 を外した）', isErr: false };
}
async function delegateMany(w, btn) {
  const group = 'g' + (++delegateGroupSeq);
  await runOp({ op: 'delegate', issue: w.issue, btn, accepted: null, ok: () => null,
    run: async () => {
      const jobs = [];
      const res = await delegateTargets(w.targets, async (n) => {
        // 子ごとの送信は runOp の外で失敗を受けるので、daemon に届かなかった失敗は runOp と同じく
        // 「daemon とつながりません」にし、このページの失敗の一覧に足す（#3027）。合言葉が古い（403）も
        // daemon が記録しないので、runOp の catch と同じく一覧に足す（design-system.md 11 節・#3202）
        const j = await opPost(opUrl('delegate', { background: true, issue: n }), { issue: n }).catch((e) => {
          const noResp = noResponseFailure(e);
          if (e && e.status === 403) addLocalFailure('delegate', n, 403, (e && e.message) || String(e));
          if (!noResp) throw e;
          addLocalFailure('delegate', n, 0, noResp.detail);
          throw new Error(noResp.message);
        });
        if (j && j.jobId) jobs.push({ jobId: j.jobId, key: opKey('delegate', n), issue: n, op: 'delegate', group, at: Date.now() });
        return j;
      });
      const g = { ok: [], failed: res.failed.slice(), left: jobs.length, finish: (x) => delegateManyMessage(w.issue, x) };
      if (!jobs.length) { const m = delegateManyMessage(w.issue, g); toast(m.text, m.isErr, m.list === false ? { list: false } : undefined); return {}; }
      jobGroups[group] = g;
      for (const x of jobs) { watchedJobs.push(x); heldOps.add(x.key); busyByIssue[x.issue] = OP_LABELS.delegate; }
      toast('#' + w.issue + ' の子 ' + jobs.length + ' 件を AI に任せるのを受け付けました');
      return {};
    } });
  refresh();
}
// 「AI に任せる」（人間待ちの行）: daemon が 🙋 を外し、autopilot が次のフェーズを拾う（POST /delegate）
const delegatedMessage = (issue, j) => '#' + issue + ' を AI に任せました' + (j.nextPhase ? '（次は ' + j.nextPhase + '）' : '');
async function delegateIssue(issue, btn, key, extra) {
  await runOp({ op: 'delegate', issue, btn, key: key || null, background: true, body: Object.assign({ issue }, extra || {}),
    accepted: '#' + issue + ' を AI に任せるのを受け付けました',
    ok: (j) => delegatedMessage(issue, j), done: (j) => delegatedMessage(issue, j),
    err: (m) => '#' + issue + ' を任せられませんでした: ' + m });
  refresh();
}
// 行の ⋯ の「AI に始めてもらう」を出すか（#3167）: Backlog の Issue（EPIC・Task・相談中・🧭 でない）で、AI が作業していない。
// daemon の planDelegate の start と同じ条件（🙋 付きは確かめを付けて送る）
function canStartBacklog(it, running) {
  return Boolean(it) && it.status === 'Backlog' && it.kind !== 'EPIC' && it.kind !== 'Task' && it.aiStatus !== 'Discussing' && !it.tracker
    && (it.labels || []).indexOf('🧭 tracking') < 0 && (running || []).indexOf(it.issue) < 0;
}
// 「AI に始めてもらう」（#3167）: Status を Sprint Backlog へ動かして AI に渡す（POST /delegate）。
// 人間の作業（🙋 付き）は誤って渡さないよう、作業机のその行で「これを行います」と確かめる（ブラウザの confirm は使わない）。
// 「AI に渡す」を押したときだけ confirmHumanWork を付けて送る
async function startBacklog(issue, humanWork) {
  if (!humanWork) { await delegateIssue(issue); return; }
  const w = findForYou(issue);
  if (!w) {
    // 探す欄で絞り込んでいると、作業机の行が隠れて確かめの行を出せない
    toast('#' + issue + ' は作業机に出ていません。' + (String(findQuery() || '').trim()
      ? '探す欄を空にしてから、もう一度押してください' : 'モニターを更新してから、もう一度押してください'), true);
    return;
  }
  fyConfirm = null;
  fyHandOver = issue;
  if (lastForYou.idle.some((x) => x.issue === issue)) fyIdleOpen = true;
  goTo('inbox');
  rerender();
  const row = document.querySelector('[data-testid="inbox-wait"][data-issue="' + issue + '"]');
  if (row) row.scrollIntoView({ block: 'nearest' });
}
// 「AI に直してもらう」（Review / DoD・#2415）: 押したときだけ bot の指摘を取ってきて見せ、書いた指示と一緒に渡す
let fixIssue = null;
async function openFix(issue) {
  fixIssue = issue;
  const box = document.getElementById('fixfindings');
  const note = document.getElementById('fixnote');
  document.getElementById('fixtitle').textContent = 'AI に直してもらう #' + issue;
  box.innerHTML = '<div class="muted">指摘を読み込み中…</div>';
  note.value = '';
  updateFixSend();
  document.getElementById('fixmodal').classList.add('open');
  note.focus();
  try {
    const r = await fetch('/delegate/findings?issue=' + issue);
    const j = await r.json().catch(() => ({}));
    if (fixIssue !== issue) return;
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    let h = '';
    if (j.findings) {
      const c = j.findings.counts || {};
      const prLink = j.pr ? ' <a href="' + esc(repoUrl + '/pull/' + j.pr + (j.findings.id ? '#issuecomment-' + j.findings.id : '')) + '" target="_blank" rel="noopener">PR#' + j.pr + ' で見る</a>' : '';
      h += '<div class="fx-sum">bot の指摘（round ' + j.findings.round + '）: Must ' + (c.Must || 0) + ' / Question ' + (c.Question || 0) + ' / FYI ' + (c.FYI || 0) + prLink + '</div>'
        + '<div class="md" data-testid="fix-findings-body">' + renderMiniMarkdown(j.findings.body) + '</div>';
    } else {
      h += '<div class="muted">' + (j.pr ? 'PR#' + j.pr + ' に bot の指摘はまだありません。' : 'この Issue には開いている PR がありません。') + '</div>';
    }
    if ((j.pendingInstructions || []).length) {
      h += '<div class="fx-sum">まだ AI が対応していない指示があります（' + j.pendingInstructions.length + ' 件）。今回の指示と一緒に対応します。</div>';
    }
    box.innerHTML = h;
  } catch (e) {
    if (fixIssue === issue) box.innerHTML = '<div class="muted">指摘を読み込めませんでした: ' + esc(e.message) + '</div>';
  }
}
function updateFixSend() {
  document.getElementById('fixsend').disabled = !document.getElementById('fixnote').value.trim();
}
function closeFix() { document.getElementById('fixmodal').classList.remove('open'); fixIssue = null; }
async function sendFix() {
  const issue = fixIssue;
  const text = document.getElementById('fixnote').value.trim();
  if (issue == null || !text) return;
  const fixedMessage = (j) => '#' + issue + ' の指示を PR に残して AI に渡しました' + (j.nextPhase ? '（次は ' + j.nextPhase + '）' : '');
  await runOp({ op: 'delegate', issue, btn: document.getElementById('fixsend'), background: true, body: { issue, instruction: text },
    accepted: '#' + issue + ' の指示を受け付けました', ok: fixedMessage, done: fixedMessage,
    err: (m) => '#' + issue + ' を渡せませんでした: ' + m,
    onOk: () => closeFix(), onErr: () => updateFixSend() });
  refresh();
}
// 「確認の結果を書く」（リリース確認・#2430）: 押したときだけ観点を取ってきて、観点ごとに OK / NG を選んで送る
let relIssue = null;
let relRound = null;
let relVerdicts = {};
async function openRelease(issue) {
  relIssue = issue; relRound = null; relVerdicts = {};
  const box = document.getElementById('relpoints');
  document.getElementById('reltitle').textContent = '確認の結果を書く #' + issue;
  document.getElementById('relnote').value = '';
  box.innerHTML = '<div class="muted">観点を読み込み中…</div>';
  updateRelSend();
  document.getElementById('relmodal').classList.add('open');
  try {
    const r = await fetch('/release-check?issue=' + issue);
    const j = await r.json().catch(() => ({}));
    if (relIssue !== issue) return;
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    // 🙋 を付けたままの EPIC（human-wait.md）は、観点をまとめる前に人間の番になる。ここから AI に頼めるようにする
    if (!j.check) {
      box.innerHTML = '<div class="muted">まだ観点のコメントがありません。</div>'
        + '<div class="acts"><button type="button" class="go" data-act="rel-collect" data-issue="' + issue + '" data-testid="release-collect">AI に観点をまとめてもらう</button></div>';
      return;
    }
    relRound = j.check.round;
    const link = j.check.previewUrl ? ' · <a href="' + esc(safeHref(j.check.previewUrl)) + '" target="_blank" rel="noopener noreferrer">プレビューを開く ↗</a>' : '';
    const cl = j.check.id ? ' · <a href="' + esc(repoUrl + '/issues/' + issue + '#issuecomment-' + j.check.id) + '" target="_blank" rel="noopener">Issue で見る</a>' : '';
    box.innerHTML = '<div class="fx-sum">round ' + j.check.round + ' · 観点 ' + j.check.points.length + ' 件' + link + cl
      + (j.reviewed ? ' · <b>この round の結果は送ってあります</b>' : '') + '</div>'
      + j.check.points.map((p) => '<div class="rpt" data-testid="release-point" data-id="' + esc(p.id) + '">'
        + '<div class="rpt-h"><b>' + esc(p.id) + '. ' + esc(p.title) + '</b><span class="vd">'
        + '<button type="button" class="ibtn ok" data-act="rel-v" data-id="' + esc(p.id) + '" data-v="ok" aria-pressed="false">OK</button>'
        + '<button type="button" class="ibtn ng" data-act="rel-v" data-id="' + esc(p.id) + '" data-v="ng" aria-pressed="false">NG</button></span></div>'
        + '<div class="md">' + renderMiniMarkdown(p.body) + '</div>'
        + '<textarea data-rel-note="' + esc(p.id) + '" aria-label="' + esc(p.id) + ' のコメント" placeholder="コメント（任意）"></textarea></div>').join('');
    // 前の人間の回の OK を引き継いだ観点（#3888）は、確認ページと同じく初めから OK にする（変えたいときだけ変える）
    if (!j.reviewed) for (const p of j.check.points) if (Number.isInteger(p.carriedFrom)) setRelVerdict(p.id, 'ok');
  } catch (e) {
    if (relIssue === issue) box.innerHTML = '<div class="muted">観点を読み込めませんでした: ' + esc(e.message) + '</div>';
  }
  updateRelSend();
}
function setRelVerdict(id, v) {
  if (!/^R\\d+$/.test(String(id))) return;
  relVerdicts[id] = v === 'ng' ? 'ng' : 'ok';
  document.querySelectorAll('#relpoints [data-act="rel-v"][data-id="' + id + '"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === relVerdicts[id])));
  updateRelSend();
}
function updateRelSend() {
  const notes = Array.from(document.querySelectorAll('#relpoints [data-rel-note]')).some((t) => t.value.trim());
  const any = Object.keys(relVerdicts).length > 0 || document.getElementById('relnote').value.trim() || notes;
  document.getElementById('relsend').disabled = !(relRound && any);
}
function closeRelease() { document.getElementById('relmodal').classList.remove('open'); relIssue = null; }
async function sendRelease() {
  const issue = relIssue;
  if (issue == null || !relRound) return;
  const results = Object.keys(relVerdicts).map((id) => {
    const t = document.querySelector('#relpoints [data-rel-note="' + id + '"]');
    return { id, verdict: relVerdicts[id], note: t ? t.value : '' };
  });
  // OK / NG を選ばずにメモだけ書いた観点は、捨てずに全体のコメントへ入れる
  const loose = [];
  document.querySelectorAll('#relpoints [data-rel-note]').forEach((t) => {
    const id = t.getAttribute('data-rel-note');
    if (!relVerdicts[id] && t.value.trim()) loose.push(id + ': ' + t.value.trim());
  });
  const comment = [document.getElementById('relnote').value.trim()].concat(loose).filter(Boolean).join('\\n');
  const sentMessage = (j) => '#' + issue + ' の確認の結果を送りました（NG ' + (j.ng || 0) + ' 件）';
  await runOp({ op: 'release-check/review', issue, btn: document.getElementById('relsend'), background: true,
    body: { issue, round: relRound, results, comment },
    accepted: '#' + issue + ' の確認の結果を受け付けました', ok: sentMessage, done: sentMessage,
    err: (m) => '#' + issue + ' の結果を送れませんでした: ' + m,
    onOk: () => closeRelease(), onErr: () => updateRelSend() });
  refresh();
}
// 質問に答える（POST /answer）。proceed=false は「メモだけ保存」（GitHub に書かない・🙋 も外さない）
// 答えて先へ進めるのは GitHub に何度も書くので後ろで続ける。メモだけの保存は daemon の手元に書くだけなので待つ
async function sendAnswer(issue, answers, proceed, btn) {
  const answered = () => '#' + issue + ' に答えて先へ進めました';
  await runOp({ op: 'answer', issue, btn, background: proceed, body: { issue, answers, proceed },
    accepted: '#' + issue + ' の答えを受け付けました',
    ok: () => (proceed ? answered() : '#' + issue + ' のメモを保存しました'), done: answered,
    err: (m) => '#' + issue + ' に答えられませんでした: ' + m,
    onOk: () => { if (proceed) { delete qPick[issue]; delete qNote[issue]; } } });
  lastQuestionsHtml = '';
  refresh();
}
function questionEntry(issue) { return lastInbox.questions.find((q) => q.issue === issue) || null; }
function answerAction(act, issue, btn) {
  const entry = questionEntry(issue);
  if (!entry) return;
  if (act === 'ans-rec') {
    const rec = recommendedAnswers(entry, qNote[issue]);
    if (rec.ok) sendAnswer(issue, rec.answers, true, btn);
    return;
  }
  const c = chosenAnswers(entry, qPick[issue], qNote[issue], act === 'ans-go');
  if (!c.ok) { toast(act === 'ans-go' ? 'まだ選んでいない質問があります' : '保存するものがありません', true, { list: false }); return; }
  sendAnswer(issue, c.answers, act === 'ans-go', btn);
}
// コンフリクト解消（#1348）。押すと POST /resolve-conflict。daemon は Status と 🙋 を変えずに解消だけ行う
// （daemon は受け付けたら返し、worker を後ろで起こす。解消の結果は行の AI Status に出る。EPIC の取り込みを
// 待っているあいだは、何を待っているか（message）を返すので、それを見せる・#3308）
async function resolveConflict(issue, btn) {
  await runOp({ op: 'resolve-conflict', issue, btn, query: { issue },
    ok: (j) => (j && j.already && j.message) ? '#' + issue + ': ' + j.message : '#' + issue + ' のコンフリクト解消を受け付けました',
    err: (m) => '#' + issue + ' のコンフリクト解消を頼めませんでした: ' + m });
  await refresh();
}
// 楽観的更新: 先に画面上で移動 → 裏で POST /later → 失敗時は最後に確定した状態へ戻す（#1190）
async function toggleLater(issue, later) {
  const cur = laterPending[issue];
  if (cur && cur.inFlight) return;
  const it = findItem(issue);
  const seq = ++laterSeq;
  laterPending = laterPendingReducer(laterPending,
    { type: 'request', issue, later, current: effectiveLater(it, laterPending), seq });
  rerender();
  await runOp({ op: 'later', issue, body: { issue, later },
    ok: (j) => '#' + issue + (j.later ? ' を「あとでやる」にしました' : ' を「今やる」に戻しました'),
    err: (m) => '#' + issue + ' の「あとでやる」を切りかえられませんでした（元に戻しました）: ' + m,
    onOk: (j) => { laterPending = laterPendingReducer(laterPending, { type: 'success', issue, seq, later: Boolean(j.later) }); },
    onErr: (e) => { laterPending = laterPendingReducer(laterPending, { type: 'failure', issue, seq, error: e.message }); } });
  rerender();
}
// 優先度を P0〜P3 のどれかにする（#2934・⋯ のメニューから。POST /priority の { issue, priority }）
async function setPriority(issue, priority) {
  await runOp({ op: 'priority', issue, body: { issue, priority },
    ok: (j) => '#' + issue + ' の優先度を ' + (j.priority || 'なし') + ' にしました',
    err: (m) => '#' + issue + ' の優先度を変えられませんでした: ' + m,
    // 成功したら GitHub から読み直さずに、行の左端の帯と ⋯ の中のいまの値を新しい値にする。
    // EPIC なら、継いでいる sub-issue の行の帯も変える（#3025）
    onOk: (j) => {
      if (!j.priority || !lastBoard) return;
      prioPending[issue] = j.priority;
      lastBoard.items = withPriorityChange(lastBoard.items || [], issue, j.priority);
      rerender();
    } });
}
// 並列の上限の窓（EPIC #2384 の負荷の行を、上の帯の worker の札から開く窓へ移した・#2935）
function renderSchedule(d) {
  const el = document.getElementById('limitpop');
  if (!el) return;
  const L = d.schedulerLimits || {};
  const ov = d.schedulerOverrides || {};
  const step = (k, delta) => '<button type="button" data-testid="schedule-' + k + '-' + (delta > 0 ? 'up' : 'down') + '" data-op-key="scheduler" aria-label="' + (k === 'maxTotal' ? '全体' : '重い') + 'の上限を' + (delta > 0 ? '1 増やす' : '1 減らす') + '" onclick="changeLimit(' + LIMIT_KEYS.indexOf(k) + ', ' + delta + ', this)">' + (delta > 0 ? '+' : '−') + '</button>';
  const row = (label, k) => '<div class="row">' + label + ' <span class="stp">' + step(k, -1) + '<b>' + (L[k] ?? '?') + '</b>' + step(k, 1) + '</span></div>';
  el.innerHTML = '<div class="row"><b>並列の上限</b>'
    + (Object.keys(ov).length ? '<span title="モニターで変えた値（再起動で消える）">一時変更中 <button type="button" class="ibtn" data-op-key="scheduler" onclick="resetLimits(this)">戻す</button></span>' : '') + '</div>'
    + row('全体', 'maxTotal') + row('重い', 'maxHeavy')
    + '<p class="why" data-testid="schedule-plan-note">' + esc(limitPopNote(d.schedule)) + '</p>';
  if (limitPopOpen) positionLimitPop();
}
let limitPopOpen = false;
function positionLimitPop() {
  const chip = document.getElementById('workerchip');
  const pop = document.getElementById('limitpop');
  const r = chip.getBoundingClientRect();
  pop.style.top = (r.bottom + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
}
function setLimitPop(open) {
  limitPopOpen = open;
  document.getElementById('limitpop').classList.toggle('open', open);
  document.getElementById('workerchip').setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) positionLimitPop();
}
async function postScheduler(body, btn) {
  await runOp({ op: 'scheduler', btn, body,
    ok: (j) => '並列の上限を 全体 ' + ((j.limits || {}).maxTotal ?? '?') + '・重い ' + ((j.limits || {}).maxHeavy ?? '?') + ' にしました',
    err: (m) => '上限を変えられませんでした: ' + m,
    onOk: (j) => { if (lastBoard) { lastBoard.schedulerLimits = j.limits; lastBoard.schedulerOverrides = j.overrides; renderSchedule(lastBoard); applyBusy(); } } });
}
const LIMIT_KEYS = ['maxTotal', 'maxHeavy'];
function changeLimit(idx, delta, btn) {
  const k = LIMIT_KEYS[idx];
  const cur = (lastBoard && lastBoard.schedulerLimits && lastBoard.schedulerLimits[k]) || 0;
  postScheduler({ [k]: Math.max(0, cur + delta) }, btn);
}
function resetLimits(btn) { postScheduler({ maxTotal: null, maxHeavy: null }, btn); }

function rerender() {
  if (!lastBoard) return;
  renderAlerts(lastBoard);
  renderInbox(lastBoard);
  renderBoard(lastBoard);
  renderTabs();
  applyBusy();
}

// 学び・タスクの数（作業机・バッジ・タブ）。どちらも daemon の手元のファイルを読むだけ（GitHub に触らない）
async function loadSide() {
  const get = (p) => fetch(p).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [l, t] = await Promise.all([get('/learnings'), get('/tasks')]);
  lastLearn = l;
  lastTasks = t;
}
async function refresh() {
  try {
    const askedAt = Date.now();
    const [d] = await Promise.all([fetch('/board').then((r) => r.json()), loadSide()]);
    lastBoard = d;
    // 後ろで続けている操作の終わりを知らせ、行の「処理中」の札と押せないボタンを決める（#2874）
    settleJobs(d, askedAt);
    // ボードが目標状態に追いついた保留だけ解除（古いキャッシュで楽観的に動かした行を戻さない）
    laterPending = laterPendingReducer(laterPending, { type: 'board', items: d.items || [] });
    // 変えた優先度も、ボードが追いつくまで見た目に当てる（古いキャッシュで帯を戻さない・#3025）
    const pr = settlePriorityPending(prioPending, d.items || []);
    prioPending = pr.pending;
    d.items = pr.items;
    renderStatus(d);
    renderUsage(d);
    renderRate(d);
    renderVersion(d);
    renderCurrentStatus(d);
    renderAlerts(d);
    renderSchedule(d);
    renderInbox(d);
    renderBoard(d);
    renderHistory(d);
    renderFailures();
    renderTabs();
    renderFresh();
    applyBusy();
  } catch (e) {
    renderFresh();
    const st = document.getElementById('state');
    st.className = 'st c-stop';
    st.innerHTML = '<span class="dot ring"></span><b>応答なし</b>';
  }
}

// クリップボードに書けたら true。localhost 以外（IP 直打ち等）では navigator.clipboard が無いので prompt で見せる
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { prompt('コピーしてください:', t); return false; } }
async function openLog(issue) {
  logIssue = issue;
  document.getElementById('mtitle').textContent = 'log #' + issue;
  document.getElementById('mlog').textContent = '読み込み中…';
  document.getElementById('modal').classList.add('open');
  await loadLog();
  // モーダルを開いている間は 10 秒ごとに自動で /log を再取得する（開き直しで多重化しないよう先にクリア）
  if (logTimer) clearInterval(logTimer);
  logTimer = setInterval(loadLog, 10000);
}
async function loadLog() {
  if (logIssue == null) return;
  const el = document.getElementById('mlog');
  // 末尾付近を見ているときだけ更新後に末尾へ追従（手動スクロール中は位置を保つ）
  const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  try {
    const r = await fetch('/log?issue=' + logIssue);
    el.textContent = await r.text();
    if (atBottom) el.scrollTop = el.scrollHeight;
  } catch (e) {
    /* ネットワーク断は次回ポーリングで自然回復させる */
  }
}
// API の使い方（#2697）: 記録の集計を読むだけ（GitHub に触らない）。表は api-ledger.js の renderApiUsageHtml
async function loadApiUsage() {
  const el = document.getElementById('apibody');
  el.innerHTML = '<p class="muted">読み込み中…</p>';
  try {
    const d = await fetch('/api-usage').then((r) => (r.ok ? r.json() : null));
    el.innerHTML = d && d.disabled ? '<p class="muted">記録は止めてあります（AUTOPILOT_API_LEDGER=off）。</p>' : renderApiUsageHtml(d);
  } catch (e) {
    el.innerHTML = '<p class="muted">読めませんでした: ' + esc(e.message || e) + '</p>';
  }
}
function openApiUsage() {
  document.getElementById('apimodal').classList.add('open');
  loadApiUsage();
}
function closeApiUsage() { document.getElementById('apimodal').classList.remove('open'); }
function closeModal() {
  document.getElementById('modal').classList.remove('open');
  logIssue = null;
  // 自動更新を止める（interval リーク防止）
  if (logTimer) { clearInterval(logTimer); logTimer = null; }
}

// ---- イベント ----
document.getElementById('mclose').onclick = closeModal;
document.getElementById('fixclose').onclick = closeFix;
document.getElementById('relclose').onclick = closeRelease;
document.getElementById('relcancel').onclick = closeRelease;
document.getElementById('relsend').onclick = sendRelease;
document.getElementById('relnote').addEventListener('input', updateRelSend);
document.getElementById('relpoints').addEventListener('input', updateRelSend);
document.getElementById('relmodal').addEventListener('click', (e) => { if (e.target.id === 'relmodal') closeRelease(); });
document.addEventListener('toggle', (e) => {
  if (e.target && e.target.dataset && e.target.dataset.testid === 'inbox-idle') fyIdleOpen = e.target.open;
  if (e.target && e.target.dataset && e.target.dataset.testid === 'inbox-backlog-start') fyStartOpen = e.target.open;
}, true);
document.getElementById('fixcancel').onclick = closeFix;
document.getElementById('fixsend').onclick = sendFix;
document.getElementById('fixnote').addEventListener('input', updateFixSend);
document.getElementById('fixmodal').addEventListener('click', (e) => { if (e.target.id === 'fixmodal') closeFix(); });
document.getElementById('failmodal').addEventListener('click', (e) => { if (e.target.id === 'failmodal') closeFailureRequest(); });
document.getElementById('failmclose').onclick = closeFailureRequest;
document.getElementById('failmcancel').onclick = closeFailureRequest;
document.getElementById('failcopy').onclick = copyFailureRequest;
document.getElementById('mreload').onclick = loadLog;
document.getElementById('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.getElementById('updbadge').onclick = openUpdateModal;
document.getElementById('depsbadge').onclick = openDepsModal;
document.getElementById('updclose').onclick = closeUpdateModal;
document.getElementById('apiusage').onclick = openApiUsage;
document.getElementById('apiclose').onclick = closeApiUsage;
document.getElementById('apireload').onclick = loadApiUsage;
document.getElementById('apimodal').addEventListener('click', (e) => { if (e.target.id === 'apimodal') closeApiUsage(); });
document.getElementById('updmodal').addEventListener('click', (e) => { if (e.target.id === 'updmodal') closeUpdateModal(); });
document.getElementById('drawerclose').onclick = closeDrawer;
document.getElementById('scrim').onclick = closeDrawer;
// 使用量詳細ポップオーバー（#996）。アイコンは refresh のたび innerHTML で再生成されるので #usage への委譲で拾う
document.getElementById('usage').addEventListener('click', (e) => {
  if (!e.target.closest('.uicon')) return;
  e.stopPropagation(); // 直後の document クリック（外側クリック判定）で閉じないように
  if (limitPopOpen) setLimitPop(false); // 並列の上限の窓と重ねない（#2935）
  if (apiPopOpen) setApiPop(false);
  toggleUsagePop();
});
document.getElementById('usage').addEventListener('keydown', (e) => {
  if (!e.target.closest('.uicon')) return;
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); toggleUsagePop(); }
});
document.addEventListener('click', (e) => {
  if (!usagePopOpen) return;
  if (e.target.closest('#usagepop') || e.target.closest('.uicon')) return;
  closeUsagePop();
});
window.addEventListener('resize', () => { if (usagePopOpen) positionUsagePop(); });
// worker の札を押すと並列の上限の窓（#2935）。外を押すか Esc で閉じる
// 札は外側クリック判定を止めるので、ほかの窓（⋯・使用量の詳細）はここで閉じて重ならないようにする
document.getElementById('workerchip').addEventListener('click', (e) => {
  e.stopPropagation();
  closeMenus();
  closeUsagePop();
  setApiPop(false);
  setLimitPop(!limitPopOpen);
});
// 「残API」の札を押すと使いかたの窓（#3076）。ほかの窓とは重ねない
document.getElementById('ghapi').addEventListener('click', (e) => {
  e.stopPropagation();
  closeMenus();
  closeUsagePop();
  if (limitPopOpen) setLimitPop(false);
  setApiPop(!apiPopOpen);
});
document.getElementById('apipop').addEventListener('click', (e) => {
  if (!e.target.closest('#apipopledger')) return;
  setApiPop(false);
  openApiUsage();
});
document.addEventListener('click', (e) => {
  if (!apiPopOpen || e.target.closest('#apipop') || e.target.closest('#ghapi')) return;
  setApiPop(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && apiPopOpen) { setApiPop(false); document.getElementById('ghapi').focus(); }
});
window.addEventListener('resize', () => { if (apiPopOpen) positionApiPop(); });
document.addEventListener('click', (e) => {
  if (!limitPopOpen || e.target.closest('#limitpop') || e.target.closest('#workerchip')) return;
  setLimitPop(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && limitPopOpen) { setLimitPop(false); document.getElementById('workerchip').focus(); }
});
window.addEventListener('resize', () => { if (limitPopOpen) positionLimitPop(); });
// タイトルのホバー（マウスだけ。タッチのホバーはクリックで扱う）とフォーカス
document.addEventListener('pointerover', (e) => {
  const t = e.pointerType === 'mouse' && e.target.closest('[data-tip]');
  if (t) titleTipEvent({ type: 'enter', key: t.dataset.tip });
});
document.addEventListener('pointerout', (e) => {
  const t = e.pointerType === 'mouse' && e.target.closest('[data-tip]');
  if (t && !t.contains(e.relatedTarget)) titleTipEvent({ type: 'leave', key: t.dataset.tip });
});
document.addEventListener('focusin', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) titleTipEvent({ type: 'focus', key: t.dataset.tip }); });
document.addEventListener('focusout', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) titleTipEvent({ type: 'blur', key: t.dataset.tip }); });
window.addEventListener('resize', () => { if (tipState.open) showTitleTip(); });
// 作業机の開け閉め（[ キー）は列の幅が動いて変わるので、動き終わったら表のツールチップの置き場所を合わせ直す
document.getElementById('stage').addEventListener('transitionend', (e) => {
  if (e.target === e.currentTarget && e.propertyName === 'grid-template-columns' && tipState.open) showTitleTip();
});
document.addEventListener('scroll', () => { if (tipState.open) showTitleTip(); }, true);
// まとめてクリックを受ける（行は 5 秒ごとに作り直すので、要素ごとに付けない）
document.addEventListener('click', (ev) => {
  // タイトルのツールチップの切り替えは、タイトルの文字の部分だけ（ほかの部分の動作は変えない）
  const tipT = ev.target.closest('[data-tip]');
  if (tipT) { closeMenus(); titleTipEvent({ type: 'click-title', key: tipT.dataset.tip }); return; }
  if (ev.target.closest('#titletip')) { closeMenus(); titleTipEvent({ type: 'click-tip' }); return; }
  if (tipState.open) titleTipEvent({ type: 'click-outside' });
  // 下の帯のログ: 押すと全文を出し、もう一度押すか外を押すと閉じる（#2668）
  if (ev.target.closest('#dlog')) {
    closeMenus();
    if (document.getElementById('dlogtip').hidden) showDaemonLogTip(); else closeDaemonLogTip();
    return;
  }
  if (ev.target.closest('#dlogtip')) { closeDaemonLogTip(); return; }
  if (!document.getElementById('dlogtip').hidden) closeDaemonLogTip();
  const t = ev.target.closest('button, a, [data-act]');
  const inMenu = ev.target.closest('#rowmenu, #globalmenu');
  if (!t) { if (!inMenu) closeMenus(); return; }
  if (t.dataset.mi != null) { const fn = menuActs[Number(t.dataset.mi)]; const mk = openMenuKey; closeMenus(); if (fn) runMenuAct(fn, mk); return; }
  if (t.id === 'globalmenubtn') {
    const m = document.getElementById('globalmenu');
    const willOpen = m.hidden;
    closeMenus();
    if (willOpen) { m.hidden = false; t.setAttribute('aria-expanded', 'true'); placeMenu(m, t); openMenuKey = 'global'; }
    return;
  }
  // 上の ⋯ の項目（更新・tick・現在地）は data-mi を持たないので、ここで閉じて ⋯ へフォーカスを戻す（#2525）。
  // 押せない（disabled）項目は開いたまま（中の .note の click が届くブラウザでも閉じない）。処理はそれぞれの onclick が先に始めている
  if (inMenu && inMenu.id === 'globalmenu') {
    if (t.disabled) return;
    closeMenus();
    document.getElementById('globalmenubtn').focus({ preventScroll: true });
    return;
  }
  // 行の ⋯ のリンクの項目（GitHub で開く）も、押したら閉じる。開く動作を止めないよう、クリックの処理が済んでから閉じる
  if (inMenu && inMenu.id === 'rowmenu' && t.tagName === 'A') { setTimeout(closeMenus, 0); return; }
  if (!inMenu) closeMenus();
  if (t.id === 'inboxtoggle') { setInboxOpen(false); document.getElementById('inbox-rail').focus(); return; }
  if (t.id === 'inbox-rail') { setInboxOpen(true); document.getElementById('inboxtoggle').focus(); return; }
  if (t.dataset.drawer) { openDrawer(t.dataset.drawer); return; }
  if (t.id === 'failpill') { openDrawer('fail'); return; }
  if (t.id === 'failclear') { clearFailures(t); return; }
  if (t.dataset.tab) { goTo(t.dataset.tab); return; }
  if (t.dataset.f) {
    boardFilter = t.dataset.f;
    try { localStorage.setItem(BOARD_FILTER_KEY, boardFilter); } catch (e) { /* storage 不可でも動く */ }
    rerender();
    return;
  }
  const act = t.dataset.act;
  const issue = Number(t.dataset.issue);
  if (act === 'rowmenu') { ev.stopPropagation(); openRowMenu(t, issue); return; }
  if (act === 'exp') { const k = t.dataset.key; if (openGroups.has(k)) openGroups.delete(k); else openGroups.add(k); rerender(); return; }
  if (act === 'delegate') { delegateIssue(issue, t); return; }
  if (act === 'fy-ask') {
    // 「GitHub で Approve してマージする」は、押すとまず daemon に確かめてもらう（#3259）
    const fw = findForYou(issue);
    if (fw && fw.act === 'merge-epic') { checkMergeEpic(fw, t); return; }
    fyConfirm = issue; rerender(); return;
  }
  if (act === 'fy-cancel') { fyConfirm = null; rerender(); return; }
  if (act === 'fy-handover') { fyHandOver = null; delegateIssue(issue, t, opKey('delegate', issue), { confirmHumanWork: true }); return; }
  if (act === 'fy-handover-cancel') { fyHandOver = null; rerender(); return; }
  if (act === 'fy-do') { doForYou(issue, t); return; }
  if (act === 'fix') { openFix(issue); return; }
  if (act === 'release') { openRelease(issue); return; }
  if (act === 'rel-collect') { closeRelease(); delegateIssue(issue, t); return; }
  if (act === 'rel-v') { setRelVerdict(t.dataset.id, t.dataset.v); return; }
  if (act === 'q-open') { openQuestion = issue; lastQuestionsHtml = ''; rerender(); return; }
  if (act && act.indexOf('as-') === 0) { assistAction(act, issue, t); return; }
  if (act === 'pick') {
    const picks = qPick[issue] || (qPick[issue] = {});
    picks[t.dataset.q] = t.dataset.k;
    lastQuestionsHtml = '';
    rerender();
    return;
  }
  if (act === 'ans-rec' || act === 'ans-go' || act === 'ans-save') { answerAction(act, issue, t); return; }
  if (act === 'fail-ask') { openFailureRequest(t.dataset.failure); return; }
  if (act === 'fail-dismiss') { dismissFailure(t.dataset.failure, t); return; }
  if (act === 'learn-act') { const b = document.getElementById('lt-learn-btn'); if (b && !b.disabled) b.click(); setTimeout(refresh, 800); return; }
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset && t.dataset.act === 'note') {
    const issue = Number(t.dataset.issue);
    (qNote[issue] || (qNote[issue] = {}))[t.dataset.q] = t.value;
  }
});
document.getElementById('q').addEventListener('input', () => { if (lastBoard) { renderBoard(lastBoard); renderInbox(lastBoard); } });
// 「いま」の列の中身の切りかえ（#2934）。選んだものを覚えて描き直す
{
  const sel = document.getElementById('nowmode');
  sel.value = nowMode;
  sel.addEventListener('change', () => {
    nowMode = sel.value;
    try { localStorage.setItem(NOW_MODE_KEY, nowMode); } catch (e) { /* storage 不可でも動く */ }
    if (lastBoard) renderBoard(lastBoard);
  });
}
// Esc で探す文字を消して欄から出る（ほかの Esc の後片付けより先に、欄の中だけで受ける）
document.getElementById('q').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.stopPropagation();
  e.target.value = '';
  e.target.blur();
  if (lastBoard) { renderBoard(lastBoard); renderInbox(lastBoard); }
});
// URL の #2513 で開くと、探した状態で開く（AI が人間に頼むときにモニターのリンクを付けられる）
function findFromHash() {
  const m = /^#([0-9]+)$/.exec(location.hash || '');
  if (!m) return;
  document.getElementById('q').value = '#' + m[1];
  if (lastBoard) { renderBoard(lastBoard); renderInbox(lastBoard); }
}
findFromHash();
window.addEventListener('hashchange', findFromHash);
// 数字キー 1〜4: 欄へ移る（入力欄の中・⌘/Ctrl/Alt との組み合わせでは効かない）
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeDaemonLogTip(); titleTipEvent({ type: 'escape' }); closeFailureRequest(); closeFix(); closeRelease(); closeModal(); closeUpdateModal(); closeApiUsage(); closeUsagePop(); closePrMenu(); closeMenus(); closeDrawer(); return; }
  const tag = (e.target.tagName || '').toLowerCase();
  const inInput = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target.isContentEditable);
  // 「/」で探す欄へ（入力欄の外・⌘ / Ctrl / Alt なし。⌘K はブラウザと重なるので使わない）
  if (e.key === '/' && !inInput && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); document.getElementById('q').focus(); return; }
  const target = digitTarget({ code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, inInput });
  if (target) { e.preventDefault(); goTo(target); return; }
  if (wideLayout() && isInboxToggleKey({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, inInput })) {
    e.preventDefault();
    setInboxOpen(!inboxOpen);
  }
});
document.getElementById('pause').onclick = async (ev) => {
  await runOp({ op: 'pause', btn: ev.currentTarget, ok: () => '一時停止しました（動いている worker は続けます）', err: (m) => '一時停止できませんでした: ' + m });
  refresh();
};
// usage の auto-pause 中は /resume が 409 を返す → アラート帯の強制再開（確認段）を開く（#1193）
document.getElementById('resume').onclick = async (ev) => {
  await runOp({ op: 'resume', btn: ev.currentTarget, ok: () => '再開しました',
    err: (m, e) => (e && e.status === 409 && e.body && e.body.forceResumeRequired ? '使用量の上限で止まっています。強制再開するかを選んでください' : '再開できませんでした: ' + m),
    onErr: (e) => { if (e && e.status === 409) usageForceConfirm = true; } });
  refresh();
};
// 上の ⋯ の項目は押すとすぐメニューが閉じる（#2525）。tick は受け付けたら「受け付けました」、済んだら結果を出す。
// 読み直しはその場で結果を使うので待ち、トーストは終わったときの 1 つだけ（#3028）。押しているあいだは ⋯ が回り（#3025）、同じ項目を押せない
const tickMessage = (j) => (j.paused ? '一時停止中のため tick は走りませんでした' : 'tick を 1 回走らせました');
document.getElementById('ticknow').onclick = async () => {
  await runOp({ op: 'tick', menu: 'global', background: true, accepted: 'tick を受け付けました', ok: tickMessage, done: tickMessage,
    // 409 = もう走っている（その場の応答なら e.status、後ろの処理の結果なら job.code）
    err: (m, x) => (x && (x.status === 409 || x.code === 409) ? 'tick はもう走っています' : 'tick を走らせられませんでした: ' + m) });
  refresh();
};
document.getElementById('refreshboard').onclick = async () => {
  await runOp({ op: 'refresh', menu: 'global',
    ok: (r) => (r.skipped ? 'API レート残量が僅少のためスキップしました（残 ' + r.minRemaining + '）' : 'GitHub から読み直しました'),
    err: (m) => 'GitHub から読み直せませんでした: ' + m });
  refresh();
};
document.getElementById('csmake').onclick = async () => {
  await runOp({ op: 'current-status', menu: 'global', ok: () => '現在地を作り始めました', err: (m) => '現在地を作れませんでした: ' + m });
  refresh();
};
applyInboxOpen();
refresh(); setInterval(refresh, 5000);
loadDaemonLog(); setInterval(loadDaemonLog, 2000);
${LEARN_TASKS_SCRIPT}</script></body></html>`;

/**
 * 合言葉を埋めたモニターの HTML（EPIC #2384 U3）。合言葉は daemon が起動ごとに作る 16 進の文字列で、
 * HTML を壊す文字が来たら埋めずに例外にする（属性の外へ抜けさせない）。
 * @param {string} token daemon の合言葉
 * @returns {string} 配信する HTML
 */
function monitorHtmlWithToken(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error('invalid monitor token');
    return MONITOR_HTML.replace(TOKEN_META_EMPTY, `<meta name="autopilot-token" content="${token}">`);
}

module.exports = { MONITOR_HTML, monitorHtmlWithToken };
