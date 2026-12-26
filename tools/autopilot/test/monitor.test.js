'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { MONITOR_HTML } = require('../src/monitor');
const { ICON_FAVICON_64, ICON_HEADING_40 } = require('../src/icon-data');

test('MONITOR_HTML is a self-contained html document', () => {
    assert.match(MONITOR_HTML, /^<!doctype html>/i);
    assert.match(MONITOR_HTML, /<title>autopilot monitor<\/title>/);
    // 外部リソースを読み込まない（自己完結）。data URI は自己完結なので許可する
    // （favicon とアイコンを PNG の data URI で埋め込むため）。
    assert.doesNotMatch(MONITOR_HTML, /<script[^>]+src=/);
    assert.doesNotMatch(MONITOR_HTML, /<link[^>]+href=["'](?!data:)/);
});

test('MONITOR_HTML: ブランディング（虹色の ∞ + A のアイコン #2413）・上の行は表と同じ地（#2404）', () => {
    // (a) favicon は PNG の data URI（外部リクエスト禁止＝自己完結を維持）。64px の版を使う
    assert.match(ICON_FAVICON_64, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
    assert.ok(MONITOR_HTML.includes(`<link rel="icon" type="image/png" href="${ICON_FAVICON_64}">`));
    // (b) <h1> のアイコンは、20px 表示の 2 倍に縮めた 40px の版（小さく出しても ∞ と A がつぶれない）
    assert.match(ICON_HEADING_40, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
    assert.ok(MONITOR_HTML.includes(
        `<h1><img class="logo" src="${ICON_HEADING_40}" width="20" height="20" alt="">autopilot</h1>`));
    // 旧アイコン（赤い丸に水色のひし形）は残さない
    assert.doesNotMatch(MONITOR_HTML, /%237a1620|#7a1620/);
    assert.doesNotMatch(MONITOR_HTML, /<h1>🤖 autopilot<\/h1>/);
    // (c) 上の行は暗い帯（グラデーション）にせず、表と同じ地の panel にする（design-system.md §3）
    assert.match(MONITOR_HTML, /<header class="panel topline"/);
    assert.doesNotMatch(MONITOR_HTML, /linear-gradient\(100deg/);
});

test('MONITOR_HTML wires the daemon control endpoints', () => {
    for (const ep of ['/board', '/log?issue=']) {
        assert.ok(MONITOR_HTML.includes(ep), `should reference ${ep}`);
    }
    // POST の口は操作の部品（runOp）に op の名前で渡す（#2874・test/monitor-ops.test.js が一覧と突き合わせる）
    for (const op of ['pause', 'resume', 'tick']) {
        assert.ok(MONITOR_HTML.includes(`runOp({ op: '${op}'`), `should call ${op}`);
    }
});

test('MONITOR_HTML exposes a "poll now" (即時 tick) control', () => {
    assert.match(MONITOR_HTML, /id="ticknow"/);
    // tick は後ろで続けてもらう（受け付けたら返る・#2874）
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'tick', menu: 'global', background: true/);
});

test('MONITOR_HTML: 並べ方 D — 左に「作業机」、右に Issues、実行履歴とタスクは横の欄（#2404）', () => {
    for (const id of ['sec-inbox', 'sec-board', 'board', 'hist', 'modal', 'drawer', 'viewtabs', 'inbox-q', 'inbox-learn', 'inbox-wait']) {
        assert.match(MONITOR_HTML, new RegExp(`id="${id}"`), id);
    }
    // 作業机が Issues より先（左）。実行履歴は横の欄（drawer）の中
    assert.ok(MONITOR_HTML.indexOf('id="sec-inbox"') < MONITOR_HTML.indexOf('id="sec-board"'));
    assert.ok(MONITOR_HTML.indexOf('id="drawer"') < MONITOR_HTML.indexOf('id="hist"'));
    // 件数バッジ（実行履歴 N・タスク N）は上の行にあり、押すと横の欄を開く
    assert.match(MONITOR_HTML, /data-drawer="hist" data-testid="badge-history"/);
    assert.match(MONITOR_HTML, /data-drawer="tasks" id="badge-tasks" data-testid="badge-tasks"/);
    // 学び・タスクの欄と止まっている worker の欄を埋め込む（どちらも別ファイルの部品）
    assert.ok(MONITOR_HTML.indexOf('id="pane-tasks"') < MONITOR_HTML.indexOf('data-testid="learn-tasks"'));
    assert.ok(MONITOR_HTML.indexOf('id="sec-inbox"') < MONITOR_HTML.indexOf('data-testid="blocked-panel"'));
    // 幅の広い画面はページをスクロールさせず列の中だけ動かす。900px 未満はタブ
    assert.match(MONITOR_HTML, /@media \(min-width: 900px\) \{[\s\S]*?body \{ height: 100vh; overflow: hidden; \}/);
    assert.match(MONITOR_HTML, /\.stage > section \{ overflow: auto; min-height: 0; \}/);
    assert.match(MONITOR_HTML, /@media \(max-width: 899px\) \{[\s\S]*?\.tabs \{ display: flex;/);
    // PR のコンフリクトの印と EPIC の進みの線（#2934）
    for (const cls of ['pr-conflict', 'class="epbar"']) {
        assert.ok(MONITOR_HTML.includes(cls), `should include ${cls}`);
    }
});

test('MONITOR_HTML: 上の 1 行 — 更新・tick・現在地を作るは ⋯ の中（#2404）', () => {
    const iMenuBtn = MONITOR_HTML.indexOf('id="globalmenubtn"');
    const iMenu = MONITOR_HTML.indexOf('id="globalmenu"');
    for (const id of ['refreshboard', 'ticknow', 'csmake']) {
        const i = MONITOR_HTML.indexOf(`id="${id}"`);
        assert.ok(i > iMenu, `${id} は ⋯ のメニューの中`);
    }
    assert.ok(iMenuBtn > -1 && iMenuBtn < iMenu);
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'refresh',/);
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'current-status',/);
    // 一時停止 / 再開はどちらか 1 つだけ見せる
    assert.match(MONITOR_HTML, /getElementById\('pause'\)\.hidden = Boolean\(d\.paused\)/);
    assert.match(MONITOR_HTML, /getElementById\('resume'\)\.hidden = !d\.paused/);
    // 名前の付いた小さな札（worker・Claude・API）で 1 行に収める（#2935）
    assert.match(MONITOR_HTML, /<span class="svcname">Claude<\/span>/);
    // 札の名前は「残API」（何の数か分かるように・#3076）
    assert.match(MONITOR_HTML, /<span class="svcname">残API<\/span>/);
    assert.match(MONITOR_HTML, /<span class="svcname">worker<\/span>/);
    // [hidden] は .ibtn の display より強くする（一時停止と再開が両方出ない）
    assert.match(MONITOR_HTML, /\[hidden\] \{ display: none !important; \}/);
});

test('MONITOR_HTML: 上の ⋯ の項目を選ぶとすぐ閉じ、⋯ へフォーカスを戻す（#2525）', () => {
    // まとめてクリックを受ける所で、#globalmenu の中の button / a（更新・tick・現在地を作る・現在地を開く）なら閉じる
    assert.match(MONITOR_HTML, /if \(inMenu && inMenu\.id === 'globalmenu'\) \{\s*if \(t\.disabled\) return;\s*closeMenus\(\);\s*document\.getElementById\('globalmenubtn'\)\.focus\(\{ preventScroll: true \}\);\s*return;/);
    // 行の ⋯（data-mi）は従来どおり先に処理する（上の ⋯ の分岐より前）
    const iMi = MONITOR_HTML.indexOf('if (t.dataset.mi != null)');
    const iGlobal = MONITOR_HTML.indexOf("if (inMenu && inMenu.id === 'globalmenu')");
    assert.ok(iMi > -1 && iMi < iGlobal);
    // ⋯ のボタン自身の開け閉めは、閉じる分岐より前
    assert.ok(MONITOR_HTML.indexOf("if (t.id === 'globalmenubtn')") < iGlobal);
    // tick は受け付けたら「受け付けました」、済んだら結果（#2874）
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'tick', menu: 'global', background: true, accepted: 'tick を受け付けました'/);
    // 読み直しは通信の前にトーストを出さず、終わったときの 1 つだけ（#3028・design-system の 11 節）
    assert.doesNotMatch(MONITOR_HTML, /読み直しを頼みました/);
    assert.match(MONITOR_HTML, /getElementById\('refreshboard'\)\.onclick = async \(\) => \{\s*await runOp\(\{ op: 'refresh', menu: 'global',/);
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'current-status', menu: 'global', ok: \(\) => '現在地を作り始めました'/);
    // ⋯ の項目には押した項目のボタンを渡さない（押した項目をその場で押せなくすると ⋯ が閉じない）。
    // かわりに ⋯ のボタンを回し（#3025）、項目の印はメニューが閉じてから付ける
    assert.match(MONITOR_HTML, /if \(!o\.btn\) setTimeout\(applyBusy, 0\);/);
});

test('MONITOR_HTML: usage の更新からの経過は札のツールチップに出し、据え置き中が分かる（#883 / #2935）', () => {
    assert.match(MONITOR_HTML, /function usageChip/);
    assert.match(MONITOR_HTML, /usageChip\(u, Date\.now\(\)\)/);
    // 据え置き中は札の数字を薄くする
    assert.match(MONITOR_HTML, /\.chipm\.stale b \{/);
    assert.match(MONITOR_HTML, /el\.title = c\.title/);
});

test('MONITOR_HTML: アラート表示と check autopilot ショートカット', () => {
    assert.match(MONITOR_HTML, /check autopilot/);
    assert.match(MONITOR_HTML, /authError/);
    assert.match(MONITOR_HTML, /Blocked/);
});

test('MONITOR_HTML: log モーダルを開いている間 10 秒ごとに自動更新し、閉じると止める', () => {
    // openLog で 10 秒間隔の自動ポーリングを開始する
    assert.match(MONITOR_HTML, /setInterval\(loadLog,\s*10000\)/);
    // interval を保持する変数を持つ
    assert.match(MONITOR_HTML, /let logTimer = null/);
    // closeModal で interval をクリアする（リーク・多重化防止）
    assert.match(MONITOR_HTML, /clearInterval\(logTimer\)/);
    // 自動更新でも叩くのは /log のみ（新規 API を増やさない）
    const autoFetches = MONITOR_HTML.match(/fetch\('\/log\?issue='/g) || [];
    assert.ok(autoFetches.length >= 1, 'loadLog must fetch /log');
});

test('MONITOR_HTML: Issues の行に Size（S/M/L）を出す（#884）', () => {
    assert.match(MONITOR_HTML, /const sizeBadge = /);
    assert.match(MONITOR_HTML, /small:\s*\['S'/);
    assert.match(MONITOR_HTML, /middle:\s*\['M'/);
    assert.match(MONITOR_HTML, /large:\s*\['L'/);
    for (const cls of ['size-badge', 'size-s', 'size-m', 'size-l']) {
        assert.ok(MONITOR_HTML.includes(cls), `should include ${cls}`);
    }
    // Size は状態ではないので意味の色を使わない（トークンは灰色の濃さの別名・design-system.md §3）
    assert.match(MONITOR_HTML, /\.size-s \{[^}]*var\(--ap-size-s-wash\)/);
    assert.match(MONITOR_HTML, /\.size-l \{[^}]*var\(--ap-size-l-wash\)/);
    assert.match(MONITOR_HTML, /sizeBadge\(it\.size\)/);
    // Issues の列（優先度の帯・開閉・Issue・題名・いま・⋯）と空の行の colspan（#2934）
    assert.match(MONITOR_HTML, /<th class="band"><\/th><th><\/th><th>Issue<\/th><th>題名<\/th><th class="now">いま<select id="nowmode"/);
    assert.match(MONITOR_HTML, /colspan="6"/);
    assert.doesNotMatch(MONITOR_HTML, /colspan="10"/);
});

test('MONITOR_HTML: Awaiting Continuation は「いま」の人間待ちに残タスク数を添える（#913 / #2934）', () => {
    assert.match(MONITOR_HTML, /it\.aiStatus === 'Awaiting Continuation' && it\.continuationRemaining != null \? '（残 ' \+ it\.continuationRemaining \+ '）'/);
    assert.doesNotMatch(MONITOR_HTML, /const aiStatusCell = /);
    // GitHub API の残りも同じ形で出す
    assert.match(MONITOR_HTML, /function renderRate\(d\)/);
    assert.match(MONITOR_HTML, /minRemaining/);
});

test('resetLabel: resetsAt（秒 epoch）を JST 表示に整形する（#935 実データ）', () => {
    const m = MONITOR_HTML.match(/function resetLabel\(resetsAt\) \{[\s\S]*?\n\}/);
    assert.ok(m, 'resetLabel function exists');
    // eslint-disable-next-line no-new-func
    const resetLabel = new Function(m[0] + '; return resetLabel;')();
    assert.equal(resetLabel(1783604400), '7/9(木) 22:40 JST');
    assert.equal(resetLabel(1783778400), '7/11(土) 23:00 JST');
    // ms epoch（13桁）も吸収する
    assert.equal(resetLabel(1783604400000), '7/9(木) 22:40 JST');
    // 無効値・null は空文字（title に「リセット」を出さない）
    assert.equal(resetLabel(null), '');
    assert.equal(resetLabel(undefined), '');
    assert.equal(resetLabel(NaN), '');
    assert.equal(resetLabel(0), '');
    assert.equal(resetLabel('not-a-number'), '');
});

test('MONITOR_HTML: 使用量の詳細の窓に制限リセット期限(JST)を表示（#935 / #2935）', () => {
    // 札は 1 行に収めるため % だけ。リセット期限は印を押して出る詳細の窓（usagePopRow）に出す
    assert.match(MONITOR_HTML, /function usagePopRow/);
    assert.match(MONITOR_HTML, /resetLabel\(w\.resetsAt\)/);
    assert.match(MONITOR_HTML, / にリセット/);
});

test('MONITOR_HTML: インライン script が構文的に妥当', () => {
    const m = MONITOR_HTML.match(/<script>([\s\S]*)<\/script>/);
    assert.ok(m, 'script block exists');
    // DOM は無い環境なので Function コンストラクタで構文チェックのみ行う
    assert.doesNotThrow(() => new Function(m[1]));
});

test('MONITOR_HTML: 上の行に Claude の使用量（名前・アイコン・札）（#879 / #2404 / #2935）', () => {
    assert.match(MONITOR_HTML, /id="usage"/);
    // Claude アイコンはインライン SVG（外部リソース禁止・ロゴではない）
    assert.match(MONITOR_HTML, /USAGE_ICON\s*=\s*'<svg/);
    assert.match(MONITOR_HTML, /aria-label="Claude"/);
    // 外部の画像を読まない（見出しのアイコンは data URI の PNG なので許す・#2413）
    assert.doesNotMatch(MONITOR_HTML, /<img[^>]+src=["'](?!data:)/);
    assert.match(MONITOR_HTML, /function renderUsage/);
    assert.match(MONITOR_HTML, /d\.claudeUsage/);
    assert.match(MONITOR_HTML, /renderUsage\(d\)/);
    // 残量僅少（>= 80%）で注意の色（札の数字）。ふだんは本文の色（design-system.md §6・#2935）
    assert.match(MONITOR_HTML, />= 80/);
    assert.match(MONITOR_HTML, /\.chipm\.warn b \{ color: var\(--ap-notice\); \}/);
    // GitHub API の残りも同じ形で出す
    assert.match(MONITOR_HTML, /function renderRate\(d\)/);
    assert.match(MONITOR_HTML, /minRemaining/);
});

test('MONITOR_HTML: Issues の表は幅を決め打ちせず、題名が残りの幅を使う（#936 / #2404 / #2934）', () => {
    assert.match(MONITOR_HTML, /\.tbl-wrap \{ overflow-x: auto; isolation: isolate; container-type: inline-size; \}/);
    assert.match(MONITOR_HTML, /#board \{ border-collapse: collapse; width: 100%; font-size: var\(--ap-font-sm\); \}/);
    assert.doesNotMatch(MONITOR_HTML, /min-width: 720px/);
    // 題名は残りの幅を使い「…」で切る（全文はツールチップ）
    assert.match(MONITOR_HTML, /#board td\.title \{ width: 100%; max-width: 0; min-width: 80px;/);
    // 切るのは題名だけ。EPIC の「19/25」・Size・印は題名の右に残す
    assert.match(MONITOR_HTML, /#board td\.title \.tx > :first-child \{ flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; \}/);
    assert.match(MONITOR_HTML, /#board td\.title \.tx > :not\(:first-child\) \{ flex: none;/);
    // 左の列を固定する仕組みは要らなくなった（横に動かさない）
    assert.doesNotMatch(MONITOR_HTML, /placeStickyCols|--stk-l2|nth-child\(-n\+3\)/);
});

test('MONITOR_HTML: ⋯ はいつも右端に固定し、左に 14px のぼかしを付ける（#2934）', () => {
    assert.match(MONITOR_HTML, /#board th\.mcell, #board td\.mcell \{ position: sticky; right: 0;[^}]*padding-left: 14px;/);
    assert.match(MONITOR_HTML, /#board td\.mcell::before \{[^}]*width: 14px;[^}]*linear-gradient\(to right, transparent, var\(--ap-surface\)\)/);
    assert.match(MONITOR_HTML, /#board tr\.kid > td\.mcell \{ background: var\(--ap-surface-2\); \}/);
});

test('MONITOR_HTML: とても狭いとき（約 440px 未満）は「いま」を題名の下の 2 行目へ回す（#2934）', () => {
    assert.match(MONITOR_HTML, /--ap-row-two:44px;/);
    assert.match(MONITOR_HTML, /@container \(max-width: 440px\) \{\s*#board th\.now, #board td\.now \{ display: none; \}\s*#board tbody td \{ height: var\(--ap-row-two\); \}\s*#board td\.title \.sub2 \{ display: block;/);
    assert.match(MONITOR_HTML, /#board td\.title \.sub2 \{ display: none; \}/);
});

test('MONITOR_HTML: 優先度の帯は灰色の濃さ（意味の色を使わない）と凡例（#2934）', () => {
    assert.match(MONITOR_HTML, /--ap-band-p0:var\(--ap-ink\); --ap-band-p1:var\(--ap-muted\); --ap-band-p2:var\(--ap-faint\); --ap-band-p3:var\(--ap-line-strong\);/);
    assert.match(MONITOR_HTML, /#board th\.band, #board td\.band \{ padding: 0; width: 4px;/);
    assert.match(MONITOR_HTML, /data-testid="board-legend">優先度の帯 <span><i class="band-p0"><\/i>P0<\/span>/);
});

test('MONITOR_HTML: EPIC の進みは題名の下の線と「19/25」（列を使わない・#2934）', () => {
    assert.match(MONITOR_HTML, /\.epbar \{ position: absolute; left: 6px; right: 6px; bottom: 3px; height: 2px;/);
    assert.match(MONITOR_HTML, /data-testid="board-epic-count">' \+ g\.done \+ '\/' \+ g\.total/);
});

test('MONITOR_HTML: 担当列にオーナー（駆動者）を明示し、非オーナー行は観察中マーカーを出す（#938）', () => {
    // /board の assignee（自分の login）を保持する
    assert.match(MONITOR_HTML, /const myAssignee = d\.assignee/);
    // オーナー（it.owner と一致する assignee）は太字で明示
    assert.match(MONITOR_HTML, /a === it\.owner/);
    // 自分がオーナーでない行には 👁 + オーナー login のマーカーを付ける
    assert.match(MONITOR_HTML, /it\.owner !== myAssignee/);
    assert.ok(MONITOR_HTML.includes('👁'), 'should include the observing marker emoji');
});

test('MONITOR_HTML: 使用量アイコンはクリック/キーボードで開閉するポップオーバーのトリガー（#996）', () => {
    assert.match(MONITOR_HTML, /class="uicon[^"]*"[^>]*role="button"/);
    assert.match(MONITOR_HTML, /class="uicon[^"]*"[^>]*tabindex="0"/);
    assert.match(MONITOR_HTML, /class="uicon[^"]*"[^>]*aria-expanded=/);
    assert.match(MONITOR_HTML, /class="uicon[^"]*"[^>]*aria-haspopup=/);
    assert.match(MONITOR_HTML, /aria-label="Claude"/);
    assert.match(MONITOR_HTML, /\.usage \.uicon \{[^}]*cursor:\s*pointer/);
});

test('MONITOR_HTML: 使用量ポップオーバーは fixed 配置で header の overflow:hidden に切られない（#996）', () => {
    // #usagepop 要素があり dialog ロール + ラベルを持つ
    assert.match(MONITOR_HTML, /id="usagepop"/);
    assert.match(MONITOR_HTML, /id="usagepop"[^>]*role="dialog"/);
    assert.match(MONITOR_HTML, /id="usagepop"[^>]*aria-label=/);
    // header は overflow:hidden なので fixed 配置し JS で位置を決める（切り取られない）
    assert.match(MONITOR_HTML, /\.usagepop \{[^}]*position:\s*fixed/);
    // 開いている時だけ表示（.open）
    assert.match(MONITOR_HTML, /\.usagepop \{[^}]*display:\s*none/);
    assert.match(MONITOR_HTML, /\.usagepop\.open \{[^}]*display:\s*block/);
    // ヘッダー(10)より上・log モーダル(50)より下の z-index
    assert.match(MONITOR_HTML, /\.usagepop \{[^}]*z-index:\s*40/);
});

test('MONITOR_HTML: 使用量ポップオーバーの開閉ロジック（トグル / 外側クリック / Esc / 委譲）（#996）', () => {
    // 開閉・配置関数
    assert.match(MONITOR_HTML, /function openUsagePop/);
    assert.match(MONITOR_HTML, /function closeUsagePop/);
    assert.match(MONITOR_HTML, /function toggleUsagePop/);
    assert.match(MONITOR_HTML, /function positionUsagePop/);
    // 開閉状態を保持する
    assert.match(MONITOR_HTML, /let usagePopOpen = false/);
    // アイコンは refresh のたび innerHTML で再生成されるのでイベント委譲で拾う
    assert.match(MONITOR_HTML, /getElementById\('usage'\)\.addEventListener\('click'/);
    assert.match(MONITOR_HTML, /getElementById\('usage'\)\.addEventListener\('keydown'/);
    // Enter / Space で開閉（キーボード操作）
    assert.match(MONITOR_HTML, /e\.key === 'Enter'/);
    // 外側クリックで閉じる（document への委譲）
    assert.match(MONITOR_HTML, /closeUsagePop\(\)/);
    // Esc は既存の keydown ハンドラで closeModal と同列に閉じる
    assert.match(MONITOR_HTML, /Escape[\s\S]*?closeUsagePop\(\)/);
});

test('MONITOR_HTML: renderUsage がポップオーバー本文を更新し aria-expanded を同期する（#996）', () => {
    // renderUsage が usagepopbody を描画する（新規のデータ取得はしない = claudeUsage を再利用）
    assert.match(MONITOR_HTML, /getElementById\('usagepopbody'\)/);
    assert.match(MONITOR_HTML, /renderUsagePop\(/);
    // アイコン再描画後に aria-expanded を現在の開閉状態へ同期する
    assert.match(MONITOR_HTML, /setAttribute\('aria-expanded'/);
});

test('renderUsagePop: セッション/週間の % とリセット日時を出し、未取得は崩さず表示（#996）', () => {
    const escM = MONITOR_HTML.match(/const esc = [\s\S]*?;\n/);
    const resetM = MONITOR_HTML.match(/function resetLabel\(resetsAt\) \{[\s\S]*?\n\}/);
    const rowM = MONITOR_HTML.match(/function usagePopRow\([\s\S]*?\n\}/);
    const popM = MONITOR_HTML.match(/function renderUsagePop\([\s\S]*?\n\}/);
    assert.ok(escM && resetM && rowM && popM, 'esc / resetLabel / usagePopRow / renderUsagePop が抽出できる');
    // eslint-disable-next-line no-new-func
    const renderUsagePop = new Function(
        escM[0] + resetM[0] + rowM[0] + popM[0] + '; return renderUsagePop;',
    )();
    const html = renderUsagePop({
        session: { percent: 39, resetsAt: 1783604400 },
        weekly: { percent: null, resetsAt: 1783778400 },
    });
    // セッション: % + リセット日時（JST）
    assert.match(html, /現在のセッション/);
    assert.match(html, /39%/);
    assert.match(html, /7\/9\(木\) 22:40 JST/);
    // 週間: percent が null のときは「未取得」でレイアウトを崩さない（リセット日時は出せる）
    assert.match(html, /週間制限/);
    assert.match(html, /未取得/);
    assert.match(html, /7\/11\(土\) 23:00 JST/);
    // usage 全体が空（claudeUsage 無し）でも例外を投げない
    assert.doesNotThrow(() => renderUsagePop(undefined));
    assert.doesNotThrow(() => renderUsagePop({}));
});

test('MONITOR_HTML: 💤 あとでやる はチップで絞り込み、行の ⋯ で 💤 あとで / ↩ 今やる（#1190 / #2404）', () => {
    // 絞り込みのチップ（すべて / 人間の番 / AI が作業中 / 止まった / 💤 あとで）
    assert.match(MONITOR_HTML, /\['later', '💤 あとで'\]/);
    assert.match(MONITOR_HTML, /'autopilot:boardFilter'/);
    assert.match(MONITOR_HTML, /try \{ localStorage\.setItem\(BOARD_FILTER_KEY/);
    // POST /later を叩く（JSON body）。送信中は押せない（二重送信防止）
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'later', issue, body: \{ issue, later \}/);
    assert.ok(MONITOR_HTML.includes("label: '💤 あとで'"));
    assert.ok(MONITOR_HTML.includes("label: '↩ 今やる'"));
    assert.match(MONITOR_HTML, /label: '⏳ 処理中', disabled: true/);
});

test('MONITOR_HTML: 判断ロジックは phases.js の純粋関数を埋め込んで共有する（二重定義しない）', () => {
    const phases = require('../src/phases');
    for (const name of ['canToggleLater', 'effectiveLater', 'splitLaterBoard', 'laterPendingReducer']) {
        assert.ok(MONITOR_HTML.includes(String(phases[name])), `${name} should be embedded verbatim`);
    }
});

test('MONITOR_HTML: インライン script が構文として妥当（埋め込み後も壊れない）', () => {
    const m = MONITOR_HTML.match(/<script>([\s\S]*)<\/script>/);
    assert.ok(m);
    // 構文チェックのみ（実行はしない）
    assert.doesNotThrow(() => new Function(m[1]));
});

test('MONITOR_HTML: Claude 使用量の自動 pause — USAGE ⏸ ピルと 2 段階の強制再開（#1193）', () => {
    assert.ok(MONITOR_HTML.includes("pausedBy === 'usage'"));
    assert.ok(MONITOR_HTML.includes('USAGE ⏸'));
    assert.ok(MONITOR_HTML.includes("runOp({ op: 'force-resume'"));
    for (const id of ['usage-pause-alert', 'usage-force-resume', 'usage-force-confirm', 'usage-force-cancel', 'usage-forced-alert']) {
        assert.ok(MONITOR_HTML.includes(`data-testid="${id}"`), id);
    }
    assert.ok(MONITOR_HTML.includes('強制実行中'));
    // ブラウザの confirm ダイアログは使わない（その場でボタンを置き換える）
    assert.doesNotMatch(MONITOR_HTML, /\bconfirm\(/);
});

test('MONITOR_HTML: PR は open だけ並べ、merged/closed は ▼ メニュー（#1212）', () => {
    assert.match(MONITOR_HTML, /function splitPrsForTitle\(prs\)/);
    assert.match(MONITOR_HTML, /splitPrsForTitle\(it\.prs\)/);
    // チップの文字は PR#N（Issue 番号と区別する）
    assert.match(MONITOR_HTML, /'PR#' \+ p\.number/);
    assert.match(MONITOR_HTML, /class="prmenu-btn"/);
    assert.match(MONITOR_HTML, /id="prmenu"/);
    assert.match(MONITOR_HTML, /function openPrMenu\(/);
    assert.match(MONITOR_HTML, /function closePrMenu\(/);
    assert.match(MONITOR_HTML, /let prMenuIssue = null/);
    assert.match(MONITOR_HTML, /restorePrMenu\(\)/);
    assert.match(MONITOR_HTML, /if \(html !== prMenuHtml\)/);
    assert.match(MONITOR_HTML, /closePrMenu\(\); closeMenus\(\)/);
});

test('MONITOR_HTML: 行の ⋯ の「Issue と PR をコピー」（#1213）と #番号のリンク（#2404）', () => {
    assert.match(MONITOR_HTML, /function issueCopyText\(item, repoUrl\)/);
    assert.match(MONITOR_HTML, /if \(!await copyText\(issueCopyText\(it, repoUrl\)\)\) return;/);
    assert.match(MONITOR_HTML, /label: '📋 Issue と PR をコピー', act: \(\) => copyIssue\(issue\)/);
    assert.match(MONITOR_HTML, /async function copyText\(t\) \{ try \{ await navigator\.clipboard\.writeText\(t\); return true; \}/);
    // 光らせる演出は 5 秒ごとの再描画をまたいで経過時間から続ける（最初からやり直さない）
    assert.match(MONITOR_HTML, /@keyframes copied-flash/);
    assert.match(MONITOR_HTML, /--flash-delay:-' \+ elapsed \+ 'ms/);
    assert.match(MONITOR_HTML, /animation-delay: var\(--flash-delay, 0ms\)/);
    assert.match(MONITOR_HTML, /data-issue="' \+ it\.issue \+ '"/);
    // 「開く」ボタンは置かず、#番号を GitHub へのリンクにする
    assert.match(MONITOR_HTML, /const ilink = /);
    assert.doesNotMatch(MONITOR_HTML, />開く<\/button>/);
});

test('MONITOR_HTML: 起動待ちは「Bot のトークンが取れません」と出し、SSO の再接続のボタンは出さない（#1510）', () => {
    assert.match(MONITOR_HTML, /d\.booting/);
    assert.match(MONITOR_HTML, /Bot のトークンが取れません（autopilot は起動待ち）/);
    assert.match(MONITOR_HTML, /認証待ち/);
    // コンテナは AWS にログインしないので、SSO の再接続の口は無い
    assert.doesNotMatch(MONITOR_HTML, /reauthbtn|\/reauth|SSO/);
    // 起動中（Project 情報の取得中）の表示
    assert.match(MONITOR_HTML, /notice === 'starting'/);
    // 起動待ちの間は daemon が断る操作のボタンを止める
    assert.match(MONITOR_HTML, /b\.disabled = !!d\.booting/);
});

test('monitorHtmlWithToken: 合言葉を meta に埋め、書き込みの fetch にヘッダを付ける（EPIC #2384 U3）', () => {
    const { monitorHtmlWithToken } = require('../src/monitor');
    // 素の HTML の meta は空（合言葉はリポジトリに持たない）
    assert.match(MONITOR_HTML, /<meta name="autopilot-token" content="">/);
    const html = monitorHtmlWithToken('f'.repeat(64));
    assert.ok(html.includes(`<meta name="autopilot-token" content="${'f'.repeat(64)}">`));
    assert.ok(!html.includes('<meta name="autopilot-token" content="">'));
    // fetch の包みは script の先頭（どの fetch の呼び出しよりも前）に置く
    const script = html.slice(html.indexOf('<script>'));
    assert.ok(script.indexOf('X-Autopilot-Token') >= 0);
    assert.ok(script.indexOf('X-Autopilot-Token') < script.indexOf("fetch('/"));
    // 合言葉に HTML を壊す文字は通さない
    assert.throws(() => monitorHtmlWithToken('"><script>'), /token/);
});

test('monitor の fetch の包み: 合言葉が古い 403 なら、ページから読み直して 1 回だけやり直す（daemon の再起動をまたいだページ）', async () => {
    const { monitorHtmlWithToken } = require('../src/monitor');
    const html = monitorHtmlWithToken('a'.repeat(64));
    const start = html.indexOf('(() => {\n  const meta = document.querySelector');
    const wrapper = html.slice(start, html.indexOf('})();', start) + 5);
    const fresh = 'b'.repeat(64);
    const sent = [];
    const metaEl = { content: 'a'.repeat(64) };
    const reply = (status, body) => ({
        status, ok: status < 400,
        clone() { return this; },
        json: async () => body,
        text: async () => body,
    });
    const origFetch = async (input, opts = {}) => {
        if (input === '/') return reply(200, `<meta name="autopilot-token" content="${fresh}">`);
        const tok = opts.headers.get('X-Autopilot-Token');
        sent.push(tok);
        return tok === fresh ? reply(200, { ok: true }) : reply(403, { error: 'forbidden: token' });
    };
    const win = { fetch: origFetch };
    const doc = {
        querySelector: () => metaEl,
        createElement: () => ({ remove() {} }),
        getElementById: () => ({ appendChild() {} }),
        body: { appendChild() {} },
    };
    // eslint-disable-next-line no-new-func
    new Function('window', 'document', 'location', 'Headers', 'URL', 'setTimeout', wrapper)(
        win, doc, { href: 'http://localhost:8787/', origin: 'http://localhost:8787' }, Headers, URL, () => {},
    );
    const res = await win.fetch('/delegate?issue=1', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.deepEqual(sent, ['a'.repeat(64), fresh]);
    assert.equal(metaEl.content, fresh);
    // 2 回目からは新しい合言葉をそのまま使う（読み直さない）
    await win.fetch('/pause', { method: 'POST' });
    assert.deepEqual(sent.slice(2), [fresh]);
});

test('MONITOR_HTML: 色は :root の --ap-* トークンで持ち、CSS に 16 進の直書きを残さない（EPIC #2384）', () => {
    const style = MONITOR_HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
    const root = style.match(/:root \{[\s\S]*?\n {2}\}/)[0];
    const defined = new Set([...root.matchAll(/(--ap-[a-z0-9-]+):/g)].map((m) => m[1]));
    // 使っているトークンはすべて :root で定義されている
    for (const [, name] of MONITOR_HTML.matchAll(/var\((--ap-[a-z0-9-]+)\)/g)) {
        assert.ok(defined.has(name), `${name} should be defined in :root`);
    }
    // ダークは OS に従う形と手で固定する形の 2 つ。どちらも :root にある名前だけを差しかえる
    const darkOs = style.match(/@media \(prefers-color-scheme: dark\) \{ :root:not\(\[data-theme="light"\]\) \{[\s\S]*?\} \}/)[0];
    const darkFixed = style.match(/:root\[data-theme="dark"\] \{[\s\S]*?\n {2}\}/)[0];
    for (const block of [darkOs, darkFixed]) {
        for (const [, name] of block.matchAll(/(--ap-[a-z0-9-]+):/g)) {
            assert.ok(defined.has(name), `${name} in the dark block should also be in :root`);
        }
    }
    // トークンの塊とコメントを除いた CSS に色の直書きが無い（学び・タスクの欄も含む）
    const ownCss = style.replace(root, '').replace(darkOs, '').replace(darkFixed, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(ownCss, /#[0-9a-fA-F]{3,6}\b|rgba?\(/);
    // 止まっている worker の欄も色はトークンで持つ
    const { BLOCKED_PANEL_HTML } = require('../src/blocked-panel');
    const blockedCss = BLOCKED_PANEL_HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
    assert.doesNotMatch(blockedCss, /#[0-9a-fA-F]{3,6}\b|rgba?\(/);
});

test('MONITOR_HTML: 作業机の操作 — AI に任せる（/delegate）・答える（/answer）・数字キー（#2404）', () => {
    // 「AI に任せる」は人間待ちの行から POST /delegate。失敗は toast に出す
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'delegate', issue, btn, key: key \|\| null, background: true, body: Object\.assign\(\{ issue \}, extra \|\| \{\}\)/);
    assert.match(MONITOR_HTML, /err: \(m\) => '#' \+ issue \+ ' を任せられませんでした: ' \+ m/);
    // 質問: 推奨で進める / 選んだ答えで進める / メモだけ保存 は POST /answer
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'answer', issue, btn, background: proceed, body: \{ issue, answers, proceed \}/);
    for (const id of ['inbox-answer-recommended', 'inbox-answer-chosen', 'inbox-answer-save', 'inbox-action']) {
        assert.ok(MONITOR_HTML.includes(`data-testid="${id}"`), id);
    }
    // 数字キーは monitor-inbox.js の digitTarget で決める（入力欄の中では効かない）
    assert.match(MONITOR_HTML, /function digitTarget\(ev\)/);
    assert.match(MONITOR_HTML, /digitTarget\(\{ code: e\.code, metaKey: e\.metaKey, ctrlKey: e\.ctrlKey, altKey: e\.altKey, inInput \}\)/);
    // 「AI に任せる」の虹色の輪は動きを減らす設定で止める
    assert.match(MONITOR_HTML, /@property --go-angle/);
    assert.match(MONITOR_HTML, /@media \(prefers-reduced-motion: reduce\) \{ \.go, \.pulse \{ animation: none; \} \}/);
});

test('MONITOR_HTML: 作業机の行の 2 つ目のボタン（答えを AI に渡す）は /delegate へ送る（#3267）', () => {
    // 主ボタンの右に枠だけのボタン（ibtn）。押すと既存の data-act="delegate"（delegateIssue）で 🙋 を外す
    assert.match(MONITOR_HTML, /w\.secondary && w\.secondary\.act === 'delegate'/);
    assert.match(MONITOR_HTML, /'<button type="button" class="ibtn" data-act="delegate" data-issue="' \+ w\.issue \+ '" data-op-key="delegate:' \+ w\.issue \+ '" data-testid="inbox-secondary"'/);
    assert.match(MONITOR_HTML, /'<span class="acts-r">' \+ btn \+ sec \+ moreBtn\(w\.issue\)/);
    assert.match(MONITOR_HTML, /if \(act === 'delegate'\) \{ delegateIssue\(issue, t\); return; \}/);
    // ⋯ の項目も残す
    assert.ok(MONITOR_HTML.includes("label: '✨ 確認ページの答えを AI に渡す'"));
});

test('MONITOR_HTML: 「確認の結果を書く」は観点ごとに OK / NG を選び /release-check/review へ送る（#2430）', () => {
    // 「確認の結果を書く」は ⋯ のメニューと、動詞のボタン（act=release）から開く（#2466）
    assert.match(MONITOR_HTML, /wait\.release \? openRelease\(issue\)/);
    assert.match(MONITOR_HTML, /else if \(w\.act === 'release'\) \{ if \(wurl !== '#'\) window\.open\(wurl, '_blank', 'noopener'\); openRelease\(issue\); \}/);
    assert.match(MONITOR_HTML, /fetch\('\/release-check\?issue=' \+ issue\)/);
    // 前の人間の回の OK を引き継いだ観点は初めから OK（#3888）
    assert.ok(MONITOR_HTML.includes("if (!j.reviewed) for (const p of j.check.points) if (Number.isInteger(p.carriedFrom)) setRelVerdict(p.id, 'ok');"));
    assert.match(MONITOR_HTML, /runOp\(\{ op: 'release-check\/review', issue, btn: document\.getElementById\('relsend'\), background: true/);
    for (const id of ['release-modal', 'release-points', 'release-note', 'release-send', 'release-cancel']) {
        assert.ok(MONITOR_HTML.includes(`data-testid="${id}"`), id);
    }
    assert.match(MONITOR_HTML, /data-testid="release-send" disabled>/);
    // 観点の本文は自前の整形を通す
    assert.match(MONITOR_HTML, /renderMiniMarkdown\(p\.body\)/);
    // テンプレート文字列の中なので、観点の番号の正規表現は \\d を二重にしないと /^Rd+$/ になり OK / NG が効かない
    assert.ok(MONITOR_HTML.includes('if (!/^R\\d+$/.test(String(id))) return;'));
    // 🙋 ありで入った EPIC（観点のコメントがまだ無い）は、ここから AI に観点をまとめてもらう（/delegate で 🙋 を外す）
    assert.ok(MONITOR_HTML.includes('data-testid="release-collect"'));
    assert.match(MONITOR_HTML, /act === 'rel-collect'\) \{ closeRelease\(\); delegateIssue\(issue, t\)/);
    // OK / NG を選ばずにメモだけ書いた観点は、全体のコメントに入れて送る（捨てない）
    assert.match(MONITOR_HTML, /body: \{ issue, round: relRound, results, comment \}/);
    assert.ok(MONITOR_HTML.includes("const comment = [document.getElementById('relnote').value.trim()].concat(loose).filter(Boolean).join('\\n');"));
});

test('MONITOR_HTML: 「AI に直してもらう」は指摘とコメント欄を開き、指示と一緒に /delegate へ送る（#2415）', () => {
    // 差し戻しの行は data-act="fix"（すぐ 🙋 を外さない）
    assert.match(MONITOR_HTML, /wait\.fix \? openFix\(issue\)/);
    // 押したときだけ指摘を取ってくる・markdown は自前の整形（外部ライブラリなし）
    assert.match(MONITOR_HTML, /fetch\('\/delegate\/findings\?issue=' \+ issue\)/);
    assert.match(MONITOR_HTML, /function renderMiniMarkdown\(src\)/);
    assert.match(MONITOR_HTML, /background: true, body: \{ issue, instruction: text \}/);
    for (const id of ['fix-modal', 'fix-findings', 'fix-note', 'fix-send', 'fix-cancel']) {
        assert.ok(MONITOR_HTML.includes(`data-testid="${id}"`), id);
    }
    // 空のままは送れない（最初は disabled・入力のたびに見直す）
    assert.match(MONITOR_HTML, /data-testid="fix-send" disabled>/);
    assert.match(MONITOR_HTML, /\.disabled = !document\.getElementById\('fixnote'\)\.value\.trim\(\)/);
    // <script> の中に HTML のコメントの始まりを生で書かない
    const script = MONITOR_HTML.slice(MONITOR_HTML.indexOf('<script>'));
    assert.ok(!script.includes('<!--'));
});

test('MONITOR_HTML: 「作業机」の開け閉め — 印のボタン・細い帯・[ キー・localStorage（#2404 / #2681）', () => {
    // 見出しの切りかえと、閉じたときの帯。どちらも aria-controls で本文を指す
    assert.match(MONITOR_HTML, /id="inboxtoggle" aria-expanded="true" aria-controls="inbox-body"/);
    assert.match(MONITOR_HTML, /id="inbox-rail" aria-expanded="false" aria-controls="inbox-body"/);
    assert.ok(MONITOR_HTML.includes('title="作業机を閉じる ([)"'));
    // 閉じると帯の幅にし、本文を隠す（幅の広い画面だけ）。900px 未満では切りかえを出さない
    assert.match(MONITOR_HTML, /\.stage\.inbox-closed \{ grid-template-columns: var\(--ap-rail-w\) 12px minmax\(0, 1fr\); \}/);
    assert.match(MONITOR_HTML, /\.paneltoggle \{ display: none;/);
    assert.match(MONITOR_HTML, /@media \(prefers-reduced-motion: reduce\) \{ \.stage \{ transition: none; \} \}/);
    // [ は monitor-inbox.js の isInboxToggleKey で決める。状態は localStorage（try/catch）に覚える
    assert.match(MONITOR_HTML, /function isInboxToggleKey\(ev\)/);
    assert.match(MONITOR_HTML, /isInboxToggleKey\(\{ key: e\.key, metaKey: e\.metaKey, ctrlKey: e\.ctrlKey, altKey: e\.altKey, inInput \}\)/);
    assert.match(MONITOR_HTML, /try \{ localStorage\.setItem\(INBOX_OPEN_KEY, String\(inboxOpen\)\); \} catch/);
    // 数字キー 1 は閉じていれば開く
    assert.match(MONITOR_HTML, /if \(target === 'inbox' && !inboxOpen && wideLayout\(\)\) setInboxOpen\(true\);/);
    // 人間待ちは することごとの欄（forYouModel・#2466）。「EPIC に属さない」を行ごとに書かない
    assert.match(MONITOR_HTML, /forYouModel\(Object\.assign\(\{\}, d, \{ items \}\), \{ repoUrl, now: Date\.now\(\) \}\)/);
    assert.ok(!MONITOR_HTML.includes("w.from || 'EPIC に属さない'"));
});

test('MONITOR_HTML: 作業机と Issues の仕切り — ドラッグ・ダブルクリック・キー・幅を覚える（#2681）', () => {
    // 仕切りは role="separator" でフォーカスでき、テストとスクリプトのための data-testid を持つ
    assert.match(MONITOR_HTML, /<div class="split" id="split" role="separator" aria-orientation="vertical" tabindex="0" aria-controls="sec-inbox"/);
    assert.ok(MONITOR_HTML.includes('data-testid="desk-split"'));
    // 幅は作業机の割合（--desk-w）。900px 未満では仕切りを出さない
    assert.match(MONITOR_HTML, /grid-template-columns: var\(--desk-w, 36%\) 12px minmax\(0, 1fr\);/);
    assert.match(MONITOR_HTML, /\.split \{ display: none; \}/);
    // 判断は monitor-split.js の純粋関数を埋め込んで使う
    for (const fn of ['clampDeskFrac', 'parseDeskFrac', 'deskDragPlan', 'deskKeyPlan', 'freshnessMark', 'freshSpinPlan']) {
        assert.match(MONITOR_HTML, new RegExp(`function ${fn}\\(`));
    }
    assert.match(MONITOR_HTML, /const plan = deskDragPlan\(ev\.clientX - r\.left, r\.width\);/);
    assert.match(MONITOR_HTML, /split\.addEventListener\('dblclick', \(\) => setDesk\(true, parseDeskFrac\(null\)\)\);/);
    // キーは見えている幅（窓に合わせて抑えた割合）から動かす
    assert.match(MONITOR_HTML, /deskKeyPlan\(e\.key, \{ open: inboxOpen, frac: clampDeskFrac\(deskFrac, w\) \}, w\)/);
    // 仕切りの案内は自前の .tip だけ（ブラウザの title を重ねない・design-system.md）
    assert.ok(!/id="split"[^>]*title=/.test(MONITOR_HTML));
    // 幅は autopilot:deskWidth に、開け閉めは autopilot:inboxOpen のまま。読み書きは try/catch
    assert.ok(MONITOR_HTML.includes("const DESK_WIDTH_KEY = 'autopilot:deskWidth';"));
    assert.match(MONITOR_HTML, /try \{ deskFrac = parseDeskFrac\(localStorage\.getItem\(DESK_WIDTH_KEY\)\); \} catch/);
    assert.match(MONITOR_HTML, /try \{ localStorage\.setItem\(DESK_WIDTH_KEY, String\(deskFrac\)\); \} catch/);
});

test('MONITOR_HTML: 名前とアイコンは「作業机」と「Issues」、見出しに更新中の印（#2681）', () => {
    assert.match(MONITOR_HTML, /<h2><svg class="i pico"[^]*?<\/svg>作業机<\/h2>/);
    assert.match(MONITOR_HTML, /<h2><svg class="i pico"[^]*?<\/svg>Issues<\/h2>/);
    // 旧名（「あなた宛て」「状況板」）は残さない。文字コードで書くのは、名前の一括置きかえに巻きこまれないため
    assert.ok(!MONITOR_HTML.includes('\u3042\u306a\u305f\u5b9b\u3066'));
    assert.ok(!MONITOR_HTML.includes('\u72b6\u6cc1\u677f'));
    assert.ok(!MONITOR_HTML.includes("'人間の番'], ['board'"));
    assert.ok(MONITOR_HTML.includes("const defs = [['inbox', '作業机'], ['board', 'Issues'],"));
    // data-testid は変えない
    for (const id of ['inbox', 'inbox-rail', 'inbox-toggle', 'board-panel']) assert.ok(MONITOR_HTML.includes(`data-testid="${id}"`));
    // 印は daemon の ticking / boardRefreshing と、作業机の読み直し（fetch の包みが知らせる）
    assert.ok(MONITOR_HTML.includes('data-testid="desk-fresh"'));
    assert.ok(MONITOR_HTML.includes('data-testid="board-fresh"'));
    assert.match(MONITOR_HTML, /freshSpinFor\('board', Boolean\(d\.ticking \|\| d\.boardRefreshing\), now\)/);
    assert.match(MONITOR_HTML, /freshnessMark\(\{ busy: boardSpin, at: d\.updatedAt/);
    assert.match(MONITOR_HTML, /const DESK_READS = \['\/board', '\/blocked', '\/learnings', '\/tasks'\];/);
    // 古いときは注意の色。reduced-motion では回る速さを落とす
    assert.match(MONITOR_HTML, /\.fresh\.stale \{ color: var\(--ap-notice\); \}/);
    assert.match(MONITOR_HTML, /@media \(prefers-reduced-motion: reduce\) \{ \.spin, \.pico\.spinning \{ animation-duration: 2\.4s; \} \}/);
});

test('MONITOR_HTML: 回る印は 1 秒を超えたときだけ、✓ の場所だけを入れかえる（#2691）', () => {
    // 判断は freshSpinPlan。境目はイベントが無いのでタイマーで描き直す
    assert.match(MONITOR_HTML, /const plan = freshSpinPlan\(\{ busySince: s\.busySince, shownSince: s\.shownSince, now \}\);/);
    assert.match(MONITOR_HTML, /setTimeout\(renderFresh, plan\.recheckInMs \+ 10\)/);
    // 印は同じ 13px の場所に入れ、文（「HH:MM 時点」）は置きかえない
    assert.match(MONITOR_HTML, /\.fresh \.slot \{ width: 13px; height: 13px;/);
    assert.ok(MONITOR_HTML.includes(`'<span class="slot">' + icon + '</span>' + esc(mark.text)`));
    // 閉じた帯の机のアイコンも同じ規則
    assert.match(MONITOR_HTML, /rail\.classList\.toggle\('spinning', deskSpin\)/);
});

test('MONITOR_HTML: 作業机は動詞のボタン → 行の中の確かめ → 行う（#2466）', () => {
    // ボタンを押すと行の中で「これを行います」と確かめ、「行う」で初めて doForYou が動く
    assert.match(MONITOR_HTML, /data-act="fy-ask"/);
    assert.ok(MONITOR_HTML.includes("'<div class=\"fy-confirm\" role=\"status\" data-testid=\"inbox-confirm\"><span>これを行います: '"));
    assert.match(MONITOR_HTML, /if \(act === 'fy-do'\) \{ doForYou\(issue, t\); return; \}/);
    // EPIC にまとめたゴーサインは、子ごとに既存の POST /delegate
    assert.match(MONITOR_HTML, /for \(const n of w\.targets\) await delegateIssue\(n, btn, btn \? opKeyForControl\(controlOf\(btn\)\) : null\)/);
    // 「押すと」はいつも出し、状態の一文と「押すと」の #N は別タブのリンクにする
    assert.ok(MONITOR_HTML.includes("'<div class=\"fy-happens\"><b>押すと:</b> ' + lr(w.happens)"));
    assert.ok(MONITOR_HTML.includes("'<div class=\"fy-state\">' + lr(w.state)"));
    // 人間の番ではないものは最後にたたむ
    assert.ok(MONITOR_HTML.includes('data-testid="inbox-idle"'));
    const ha = require('../src/human-action');
    for (const fn of ha.HUMAN_ACTION_CLIENT_FNS) assert.ok(MONITOR_HTML.includes(String(fn)), fn.name);
});

test('MONITOR_HTML: 作業机の主ボタンが resolve なら POST /resolve-conflict を呼び、送っている間は押せない（#2524）', async () => {
    const vm = require('node:vm');
    const cut = (from, to) => {
        const i = MONITOR_HTML.indexOf(from);
        const j = MONITOR_HTML.indexOf(to, i);
        assert.ok(i > -1 && j > i, from);
        return MONITOR_HTML.slice(i, j);
    };
    const src = cut('async function doForYou(', '\n// 「この EPIC を AI に任せる」')
        + cut('// コンフリクト解消（#1348）', '\n// 楽観的更新');
    const ops = [];
    let refreshed = 0;
    const ctx = vm.createContext({
        fyConfirm: 1,
        findForYou: (n) => (n === 2450 ? { issue: 2450, act: 'resolve', targets: [2457] } : null),
        rerender: () => {}, refresh: async () => { refreshed++; },
        window: { open: () => {} },
        // 押せなくするのは操作の部品（runOp）の役目。ここでは渡したものを見る
        runOp: async (o) => { ops.push(o); return {}; },
    });
    vm.runInContext(src + '\nthis.go = (n, b) => doForYou(n, b);', ctx);
    const btn = { disabled: false };
    await ctx.go(2450, btn);
    // EPIC の行（途中の相談）でも、解消するのは targets[0] の子の PR。押したボタンを渡して回る印にする
    assert.strictEqual(ops.length, 1);
    assert.strictEqual(ops[0].op, 'resolve-conflict');
    assert.strictEqual(ops[0].issue, 2457);
    assert.strictEqual(ops[0].btn, btn);
    assert.deepStrictEqual({ ...ops[0].query }, { issue: 2457 });
    assert.match(ops[0].ok(), /#2457 のコンフリクト解消を受け付けました/);
    assert.strictEqual(refreshed, 1);
    // 行の ⋯ の「🔀 コンフリクトを解消」は残す
    assert.ok(MONITOR_HTML.includes("label: '🔀 コンフリクトを解消'"));
});

test('MONITOR_HTML: monitor-inbox.js の純粋関数を verbatim で埋め込む（二重定義しない）', () => {
    const inbox = require('../src/monitor-inbox');
    for (const fn of inbox.INBOX_CLIENT_FNS) {
        assert.ok(MONITOR_HTML.includes(String(fn)), `${fn.name} should be embedded verbatim`);
    }
});

test('MONITOR_HTML: 作業机の行は 2 行。1 行目は種類の札と題名だけ（#2483）', () => {
    // 1 行目: 種類の札と題名だけ（番号のリンク・ボタンを置かない）
    const title = MONITOR_HTML.match(/'<div class="fy-title" data-testid="inbox-wait-title">' \+ ([^\n]*?) \+ '<\/div>'/);
    assert.ok(title, 'fy-title の 1 行目がある');
    assert.doesNotMatch(title[1], /ilink|acts-r|moreBtn|btn/);
    assert.match(title[1], /^kindChip \+ tipTitle\('span', 'i:' \+ w\.issue/);
    // 2 行目: 番号のリンク・優先度・親 EPIC・ボタン・「⋯」
    const meta = MONITOR_HTML.indexOf('\'<div class="fy-meta" data-testid="inbox-wait-meta">\' + ilink(w.issue, w.url)');
    assert.ok(meta > 0, 'fy-meta の 2 行目は番号のリンクから始まる');
    const metaEnd = MONITOR_HTML.indexOf("'</span></div>'", meta);
    const metaSrc = MONITOR_HTML.slice(meta, metaEnd);
    for (const part of ['gprio', 'parentChip', "'<span class=\"acts-r\">' + btn + sec + moreBtn(w.issue)"]) {
        assert.ok(metaSrc.includes(part), part);
    }
    // 題名は 1 行目の幅いっぱい（行を 3 列の grid にしない）
    assert.match(MONITOR_HTML, /\.fy-row \{ display: flex; flex-direction: column;/);
    assert.doesNotMatch(MONITOR_HTML, /\.fy-row \{ display: grid/);
});

test('MONITOR_HTML: 下の帯に daemon の動作ログを流す（#2668）', () => {
    // 帯の空いたところに最新の行。入りきらないときは CSS の … で切る
    assert.match(MONITOR_HTML, /<button type="button" id="dlog" class="dlog" data-testid="daemon-log"/);
    assert.match(MONITOR_HTML, /footer \.dlog \{[^}]*text-overflow: ellipsis/);
    // 押すと全文のツールチップ
    assert.match(MONITOR_HTML, /<div id="dlogtip" role="tooltip" class="titletip" hidden data-testid="daemon-log-tip">/);
    assert.ok(MONITOR_HTML.includes('function showDaemonLogTip'));
    // GitHub に触らない軽い口を読む・時刻の整形は daemon-log.js の関数を埋め込む（二重定義しない）
    assert.ok(MONITOR_HTML.includes("fetch('/daemon-log'"));
    assert.ok(MONITOR_HTML.includes('function daemonLogClock'));
    assert.match(MONITOR_HTML, /setInterval\(loadDaemonLog, 2000\)/);
});

test('MONITOR_HTML: ⋯ の「API の使い方」で /api-usage の集計を表で見せる（#2697）', () => {
    assert.match(MONITOR_HTML, /<button type="button" role="menuitem" id="apiusage" data-testid="api-usage-open">API の使い方/);
    assert.match(MONITOR_HTML, /<div id="apimodal" data-testid="api-usage-modal">/);
    // GitHub に触らない口を読む・表は api-ledger.js の関数を埋め込む（二重定義しない）
    assert.ok(MONITOR_HTML.includes("fetch('/api-usage'"));
    assert.ok(MONITOR_HTML.includes('function renderApiUsageHtml'));
});

// Backlog の Issue を「AI に始めてもらう」（Sprint Backlog へ・#3167）
test('MONITOR_HTML: 行の ⋯ の「AI に始めてもらう」と、作業机のたたんだ「AI に始めてもらえる（Backlog）」', () => {
    assert.ok(MONITOR_HTML.includes('✨ AI に始めてもらう（Sprint Backlog へ）'));
    assert.ok(MONITOR_HTML.includes('data-testid="inbox-backlog-start"'));
    assert.ok(MONITOR_HTML.includes('.a-start'));
    // 人間の作業（🙋 付き）は、作業机の行で確かめてから confirmHumanWork を付けて送る（ブラウザの confirm は使わない）
    assert.ok(MONITOR_HTML.includes('data-testid="inbox-handover-confirm"'));
    assert.match(MONITOR_HTML, /act === 'fy-handover'\) \{ fyHandOver = null; delegateIssue\(issue, t, opKey\('delegate', issue\), \{ confirmHumanWork: true \}\)/);
    assert.doesNotMatch(MONITOR_HTML, /\bconfirm\(/);
    // 探す欄で行が隠れているときは、探す欄を空にするよう伝える
    assert.ok(MONITOR_HTML.includes('探す欄を空にしてから、もう一度押してください'));
});

test('タスクの欄に、確かめ直しを待つ Issue の表がある（#4299）', () => {
    assert.ok(MONITOR_HTML.includes('data-testid="rechecks-panel"'));
    assert.ok(MONITOR_HTML.includes("t.rechecks || []"));
    assert.ok(MONITOR_HTML.includes('data-testid="inbox-option-recheck"'));
});

test('MONITOR_HTML: 行の ⋯ の「AI に始めてもらう」は、Kind=Task の Issue には出さない（#4642）', () => {
    const src = /function canStartBacklog\(it, running\) \{[\s\S]*?\n\}/.exec(MONITOR_HTML)[0];
    const canStart = require('node:vm').runInNewContext(`(${src})`);
    const it = { issue: 1, status: 'Backlog', aiStatus: null, labels: [] };
    assert.equal(canStart({ ...it, kind: 'Issue' }, []), true);
    assert.equal(canStart({ ...it, kind: null }, []), true);
    assert.equal(canStart({ ...it, kind: 'Task' }, []), false);
});
