---
paths:
  - "packages/scratch-gui/test/integration/**"
  - "packages/scratch-gui/test/helpers/**"
  - "tools/playwright-verify/**"
  - "tools/autopilot/src/pw-check.js"
  - "docs/mobile-ui/playwright.md"
  - "docs/classroom/testing.md"
---

# E2E Testing (Playwright MCP & Selenium Integration Tests)

> **SP / iPad 対応の動作確認は最初に [`docs/mobile-ui/playwright.md`](../../../docs/mobile-ui/playwright.md) を参照する。** viewport プリセット、Mobile* 系コンポーネントの data-testid 一覧、共通操作パターン、リグレッションチェックリストがすべて集約してある。本ファイルは SP に限らない一般則 (data-testid 命名規則、Ruby Toolbar / Classroom Modal の testid、Monaco 操作) を扱う。レビュー観点や影響範囲は [`.claude/rules/scratch-gui/mobile-ui.md`](mobile-ui.md) を参照。

## 準備済み E2E / リグレッションスクリプトの置き場所: `tools/playwright-verify/`

複数タブ連動 (Mesh v2 ↔ クラス管理) など unit/integration で網羅しづらい挙動の **スタンドアロン Playwright スクリプト** は `tools/playwright-verify/` にある（CI 非組込・手動 `node <script>.mjs`、独自 browser を起動）。一覧と前提・実行方法は **`tools/playwright-verify/README.md`**。機能を変更したらまず該当スクリプトを探す:

- **mesh** リグレッション → `mesh-v2-classroom-binding.mjs` ほか（詳細は [`mesh.md`](mesh.md) の「準備済み E2E リグレッションスクリプト」）
- classroom → `smoke-teacher-dashboard.mjs` / `verify-co-teacher.mjs`
- iPad キーボード → `verify-issue-727-ipad-keyboard.mjs`

**コンテナ（devcontainer）は画面が無いので headless で実行**（`HEADLESS=false CHANNEL=chrome` はホスト側で目視するとき）。`xvfb-run` は使わない。Playwright MCP でホストの Chrome を直接操作するとき（リリース確認で人間が見守るなど）は、コンテナの Claude の `playwright-host`（`mcp__playwright-host__*`）を使う。登録はコンテナを作るたびに `.devcontainer/post-create.sh` が自動で行うので、手で `claude mcp add` しなくてよい。人間がホスト用の clone で `tools/host-playwright-mcp.sh` を起動しているあいだだけつながる（コンテナで `curl -s -o /dev/null -w '%{http_code}' localhost:8931/mcp` が `400`）。スクリーンショットなどのファイルは、MCP が返すホストのパスではなく、コンテナの `/app/tmp/to-ai-files/playwright/<同じファイル名>` で読む（1〜2 秒で届く）。撮るときは `filename` を付けない（付けるとホストで `/app/...` に書こうとして失敗する。名前を付けなければ自動の名前で届く）。手順の正は `.devcontainer/README.md` の「ホストで headful に見たい場合」。

## data-testid Convention

**Playwright MCP と Selenium integration tests の両方で `data-testid` 属性を使用する。**

- 新しいボタン・フォーム要素を追加する際は、必ず `data-testid` を設定する
- Integration tests では `data-testid` を優先的に使い、XPath や title 属性での要素指定を避ける
- `data-testid` を使うことで、属性の追加漏れを防ぎ、テストの安定性を高める

### Integration Tests での data-testid 使用パターン

```javascript
// ヘルパー関数（テストファイル内で定義）
const clickByTestId = (d, testId) =>
    d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const isActiveByTestId = (d, testId) =>
    d.executeScript(
        `return document.querySelector('[data-testid="${testId}"]')` +
            `?.className?.includes('Active') ?? false`,
    );

// 使用例
await clickByTestId(driver, 'ruby-toolbar-mode-furigana');
expect(await isActiveByTestId(driver, 'ruby-toolbar-mode-furigana')).toBe(true);
```

### Naming Convention

`data-testid` は `<component>-<element>` の形式:
- Component prefix: コンポーネント名をケバブケース（例: `ruby-toolbar`）
- Element suffix: 要素の役割をケバブケース（例: `mode-furigana`）

### Ruby Toolbar (`ruby-toolbar.jsx`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `ruby-toolbar` | div | ツールバー全体（レッスンのヒントが指す場所 `ruby-toolbar`） |
| `ruby-toolbar-execute` | button | 実行/停止ボタン |
| `ruby-toolbar-undo` | button | 元に戻す |
| `ruby-toolbar-redo` | button | やり直す |
| `ruby-toolbar-search` | button | 検索 |
| `ruby-toolbar-keyboard` | button | ソフトウェアキーボード表示/非表示トグル（タッチデバイスのみレンダリング） |
| `ruby-toolbar-auto-correct` | button | 自動置換のスイッチ（ルビータブ・日本語タブ。`role="switch"`・`aria-checked`） |
| `ruby-toolbar-mode-furigana` | button | ふりがなモード |
| `ruby-toolbar-mode-ruby` | button | Rubyモード |
| `ruby-toolbar-command-list` | button | 命令一覧を出す・しまうスイッチ「命令一覧」（日本語タブと、レッスン中のルビータブ。`role="switch"`・`aria-checked`。ブラウザが覚える） |
| `ruby-toolbar-rules` | button | 日本語タブの「行番号と罫線」のスイッチ（読むモード／書くモード。日本語タブのみ。`role="switch"`・`aria-checked`） |
| `ruby-toolbar-more-menu` | button | その他メニュー |
| `ruby-toolbar-menu-download` | div | Rubyスクリプト保存（ルビータブのみ） |
| `ruby-toolbar-menu-insert-class` | div | クラス挿入（ルビータブのみ） |
| `ruby-toolbar-menu-preview` | div | プレビュー（日本語タブでは「ルビーに直したものを確認」） |
| `ruby-toolbar-menu-download-japanese` | div | 日本語のプログラムを保存（.txt）。日本語タブのときだけ |
| `ruby-toolbar-menu-rules` | div | 「行番号と罫線」のスイッチの項目（日本語タブで、問題の約束を外してもツールバーが入りきらないときだけ。`role="switch"`・`aria-checked`） |
| `ruby-toolbar-menu-auto-correct` | div | 「自動置換」のスイッチの項目（ルビータブでスプライト切替を外しても、日本語タブで余白を半分にしても、ツールバーが入りきらないときだけ。`role="switch"`・`aria-checked`） |
| `ruby-toolbar-menu-auto-correct-settings` | div | 自動置換設定 |

日本語モードは、ルビータブのボタンではなく**日本語タブ**（`gui-tab-japanese`）で開く（URL は `?tab=japanese`）。ルビータブのツールバーは、ふりがな・Ruby の 2 つ。

エディタ（Monaco）の包みは `ruby-editor`（div。`containers/ruby-tab.jsx`。レッスンのヒントが指す場所 `ruby-editor`。
ルビータブと日本語タブの両方にある）。

### タブ (`gui.jsx`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `gui-tab-ruby` | li | ルビータブ（いつも Ruby で開く） |
| `gui-tab-japanese` | li | 日本語タブ（出す条件は `lib/lessons/japanese-tab-offered.js`。レッスンの `allowDnclMode` が false なら押せない） |
| `ruby-tab-language-band` | div | 日本語タブのエディタの上の帯（言葉の名前） |
| `ruby-tab-problem-settings` | span | 日本語タブのツールバーの「問題の約束: 添字は 0 から」（いまの約束） |
| `ruby-tab-problem-settings-change` | button | ツールバーの「変える」。「問題の約束」のポップアップを開く |

### 命令一覧 (`command-list.jsx`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `command-list` | aside | エディタの左の命令一覧（日本語タブ。スマホ・狭い幅では引き出し） |
| `command-list-search` | input | 絞り込み（打つたびに絞る。ひらがなの読みでも探せる） |
| `command-list-category-<id>` | section | なかまのまとまり（`control` / `operators` / `variables` / `lists` / `functions` / `console`、甲子園の拡張機能を足したときは `koshien`） |
| `command-list-command-<id>` | button | 命令の行（押すとエディタに入れて最初の `□` を選ぶ。id は `ja-commands.js`） |
| `command-list-empty` | p | 合う命令が無いときの一言 |

### 問題の約束のポップアップ (`problem-settings-modal.jsx`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `problem-settings-modal-pattern-example` | label | カード「例示の形（添字は 0 から）」（中に radio） |
| `problem-settings-modal-pattern-index-from-one` | label | カード「添字が 1 から始まる問題」（中に radio） |
| `problem-settings-modal-sentences` | div | 選んだパターンでプログラムの先頭に入る文 |
| `problem-settings-modal-cancel` | button | キャンセル（何も変えない） |
| `problem-settings-modal-ok` | button | 決定（選んだパターンで書く。何も選んでいないときは押せない） |
| `problem-settings-modal-request` | a | ほかの約束を頼む（ポップアップの中に確かめる知らせを出す） |
| `problem-settings-modal-request-notice` | div | 確かめる知らせ。`-cancel`（やめる）・`-confirm`（値を入れたフィードバックのフォームを新しいタブで開く） |

### 日本語にできないブロックの段 (`dncl-code-tab-problem.jsx`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `dncl-mode-notice` | div | コードタブの通知の帯（「日本語タブで書いています」） |
| `dncl-mode-notice-exit-button` | button | 帯の「すべてのブロックを使う」（押すと確認の吹き出しが出る） |
| `dncl-mode-notice-exit-confirm` / `dncl-mode-notice-exit-cancel` | span | 確認の吹き出しの「すべてのブロックを使う」/「やめる」 |
| `dncl-code-tab-problem` | div | 帯の下の、日本語にできないブロックの段（コードタブから日本語タブへ移れなかったとき） |
| `dncl-code-tab-problem-heading` | span | 段の見出し（数と i / N） |
| `dncl-code-tab-problem-detail` | span | 何がいけないかと直し方 |
| `dncl-code-tab-problem-next` | button | 「次へ」（2 つ以上のときだけ） |

### コンソール拡張機能 (`smalruby-console`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `smalruby-console-button` | button | ステージの上のコンソールのボタン（拡張機能を使う作品のときだけ） |
| `smalruby-console-button-unread` | span | 隠しているあいだに表示した行の数 |
| `smalruby-console` | div | コンソールの画面 |
| `smalruby-console-lines` / `smalruby-console-line` | div | 行の一覧 / 1 行 |
| `smalruby-console-input` | input | 答えの入力（`入力する` の待ちのあいだだけ） |
| `smalruby-console-clear` / `smalruby-console-close` | button | 行を消す / ステージに戻す |
| `stage-header-unfullscreen` | button | 全画面の上の帯の、全画面をやめるボタン（`stage-header.jsx`） |
| `ruby-toolbar-menu-copy-problem-form` | div | 行番号と罫線つきでコピー（日本語モードのみ） |

### Target Selector (`target-selector.jsx`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `ruby-toolbar-prev-sprite` | button | 前のスプライト（ルビータブのみ。日本語タブには出ない） |
| `ruby-toolbar-next-sprite` | button | 次のスプライト |
| `ruby-toolbar-sprite-search` | input | スプライト検索 |

### Palette Toggle (`palette-toggle.jsx`)

| data-testid | 要素 | 説明 |
|------------|------|------|
| `palette-toggle-button` | button | ブロックパレットの表示/非表示トグル（◀ / ▶。SP では紫拡大版） |

### Classroom Modal (`classroom-modal.jsx` ほか)

クラス管理（先生・生徒）の data-testid は、**[画面カタログ](../../../docs/classroom/screens/README.md)のその画面のファイル**に書く。ここには重複させない。先生フローの自動化（`?devlogin=<DEV_BYPASS_TOKEN>` でのログインバイパス等）は [`docs/classroom/testing.md`](../../../docs/classroom/testing.md)。

## Playwright MCP での操作例

```javascript
// data-testid でボタンをクリック
// Playwright MCP の browser_click で ref を使う代わりに、
// browser_evaluate で data-testid を使って操作する
await page.evaluate(() => {
    document.querySelector('[data-testid="gui-tab-japanese"]').click();
});

// または Playwright のロケーターを使う
await page.getByTestId('gui-tab-japanese').click();
```

## 「押しても動かない」ときは、先に disabled を見る

- `disabled` のボタンへの `element.click()`・`dispatchEvent('click')` は、エラーも出さずに無視される。不具合と決める前に
  `el.disabled` を見る。合成の click で押すときは、押せるようになるまで待ってから押す（`locator.click()` は自分で待つ）。
- **クラスに参加した直後の［はじめる］（`classroom-start-main`）は、はじめて開く課題では 1〜5 秒押せない仕様**。
  `classroom-start-wait` が消えるのを待ってから押す（[`docs/classroom/testing.md`](../../../docs/classroom/testing.md) の
  「参加した直後の［はじめる］は数秒押せない」）。

## 「コンピューターに保存 / から読み込む」はファイルの画面を切ってから確かめる

エディタは、使える環境では OS のファイルの画面（File System Access API の `showSaveFilePicker`・`showOpenFilePicker`）で
保存・読み込みをする（`packages/scratch-gui/src/lib/computer-file.js`・決まりの正は `docs/computer-file/README.md`）。
自動操作のブラウザ（`navigator.webdriver` が true）ではダウンロードと `<input type=file>` に戻るが、
**Playwright MCP のブラウザ（ホストの Chrome の `playwright-host` を含む）は `navigator.webdriver` が false** なので、
ファイルの画面を出そうとする。その画面は Playwright にも、ホストの画面を見ている人間にも出ず、操作できない
（押しても何も起きない・ダウンロードも始まらない）。

- 保存・読み込みを押す**前に**、その窓で 2 つを消す（ページを読み込み直すと戻るので、読み込み直すたびに行う）:
  ```javascript
  await page.evaluate(() => { window.showSaveFilePicker = undefined; window.showOpenFilePicker = undefined; });
  ```
  これで保存はダウンロード（`page.waitForEvent('download')`）、読み込みは「ファイルを選ぶ」（`browser_file_upload` /
  `fileChooser.setFiles`）になる。`playwright-host` では、ダウンロードはホストの MCP の出力先に入るので、
  読み込みには `browser_file_upload` にそのホストのパス（MCP の出力に出る `Downloaded file ... to "<パス>"`）を渡す。
- この道で確かめられるのは、作品の中身が保存・読み込みで元どおりになるところまで。**ファイルの画面の道（名前を選ぶ・上書き保存・
  書きこみの許可）は確かめていない**ので、報告・確認ページにそう書く。その道を確かめる要があるなら、人間に実機
  （ふだんの Chrome）で頼む。
- headless の `playwright` パッケージ（`tools/autopilot/bin/pw-check`・`tools/playwright-verify/`）と Selenium は
  `navigator.webdriver` が true なので、そのままダウンロードの道になる（消さなくてよい）。

## スクリーンショット / 一時ファイルの保存先は `tmp/` 配下

`mcp__playwright__browser_take_screenshot` の `filename` パラメータ、および Playwright デバッグ中に生成する一時ファイル (console ログ、HAR、抽出した DOM など) は **必ずプロジェクトルートの `tmp/` 配下を指定する**。

- `.gitignore` で `/tmp/` が除外されており、検証用の一時ファイルを置くための公式の場所
- プロジェクトルート直下に保存するとリポジトリが汚れ、複数セッションを跨ぐと数十枚の `test-*.png` が散乱する
- `tmp/` ディレクトリは作成済み

```javascript
// ✅ 正しい
mcp__playwright__browser_take_screenshot({ filename: 'tmp/issue-634-after-fix.png' })

// ❌ ダメ — プロジェクトルートに保存される
mcp__playwright__browser_take_screenshot({ filename: 'issue-634-after-fix.png' })
```

`.playwright-mcp/` ディレクトリは Playwright MCP が自動生成するスナップショット (yml) や、`browser_take_screenshot` の **デフォルト保存先** として使われることがある別物。意図的に Read 用の固有ファイル名を残したいときは `tmp/` を使うこと。

## URL Parameters for Testing

Playwright MCP でテストする際は以下の URL パラメータを使用:

```
http://localhost:8601?no_beforeunload=1&tab=ruby&ruby_version=2&rubyMode=ruby
```

| Parameter | Values | Description |
|-----------|--------|-------------|
| `no_beforeunload` | `1` | beforeunload ダイアログを無効化（必須） |
| `tab` | `ruby`, `japanese` | Ruby タブ / 日本語タブを初期表示 |
| `ruby_version` | `2` | Ruby バージョン |
| `rubyMode` | `ruby`, `furigana` | Ruby タブの初期モード（前からの `?tab=ruby&rubyMode=dncl` は日本語タブで開く） |
| `features` | カンマ区切り（`handy` など） | 機能の旗。`handy` は便利な機能（◀・カメラ・バックパック）をその画面のあいだだけ入にする（localStorage に書かない） |

### ✅ `?tab=sounds` で直接アクセスしてよい（issue #633 で crash 修正済み）

**現状**: `?tab=sounds` での直接遷移は **crash しない**。`AudioBufferPlayer`（`src/lib/audio/audio-buffer-player.js`）を null-safe 化し、user gesture 前で `SharedAudioContext` がまだ `AudioContext` を作っていなくても、buffer を遅延生成するようにした（issue #633）。音タブ UI（waveform / 再生ボタン / エフェクトボタン）は gesture 前でも表示され、初回 gesture 後に再生が動く。

そのため Playwright / Selenium で `loadUri(`${uri}?tab=sounds`)` のような直接遷移を **使ってよい**（リグレッションは `test/integration/sounds-direct-nav.test.js` で担保）。

**⚠️ ただし `SharedAudioContext` を gesture 前に lazy 作成する改造は絶対にしない**（下記の失敗パターン参照）。直すのは常に **`AudioBufferPlayer` 側を null-safe にする**方向で、`SharedAudioContext` の upstream 挙動（gesture 待ち）は維持する。

**過去にハマったパターン（将来の改造防止のため記録を残す）**:

- 「`?tab=sounds` 直接アクセスでクラッシュするから」と言って `SharedAudioContext` を gesture 前に lazy 作成するように改造すると、Chrome の autoplay policy で **新しく作られる `AudioContext` は `state: 'suspended'`** になる。
- `StartAudioContext` ライブラリは gesture 後に `resume()` を呼ぶが、`resume()` は **async**（数 ms〜数十 ms の遅延）なので、同じ click handler の中で即座に `source.start()` を呼ぶ sound block (例: 旗を押した直後の音再生) は **suspended state に当たって無音**。
- 結果: 「音タブで再生ボタンを押しても音が出ない」「旗を押した瞬間の音再生ブロックが無音」という不具合が再発する。
- 過去に少なくとも 2 回試され、毎回同じ原因で revert している（直近: PR #630 の commit `cc2a8dab7e` → `79dd6be827` で revert）。
- Playwright の Chromium は autoplay policy が緩く `state: 'running'` で見えるため、Playwright での **音が鳴るか** の検証は信用できない。直接遷移で crash しないことは Playwright/Selenium で確認できるが、**旗→即時音再生が無音にならないか** は実機 (本番 Chrome) で確認する必要がある。

**音タブを確認する際の推奨手順**（クリック切り替えでも直接遷移でもよい）:

| やりたいこと | 推奨手順 |
|---|---|
| 音タブの状態確認 | `?tab=sounds` 直接遷移、または通常ロード後に音タブ DOM (`li[role="tab"]` で「音」テキストを含む要素) を **クリック**で切り替える。どちらも crash しない。 |
| 自動テストでの音タブ移動 | Selenium の `clickText('音')` / `clickText('Sounds')`、または `loadUri(`${uri}?tab=sounds`)` を使う。 |
| Playwright MCP でのスクリーンショット | `browser_navigate` で `?tab=sounds` を直接開く、または通常 URL を開いてから音タブをクリックで切り替える。 |
| 旗→即時音再生が無音にならないか | **実機 (本番 Chrome)** で確認する（Playwright/Selenium の Chromium は autoplay policy が緩く信用できない）。 |

### クラスルーム機能

クラスルーム機能は `CLASSROOM_API_ENDPOINT` 環境変数が設定されていれば常に有効です（`?features=classroom` は不要）。

## 教科書にそろえた最初の画面での入り方

はじめて開いた端末（Playwright の新しい context・Selenium の新しいプロファイル）は、教科書と同じ画面になる
（決まりの正は [`docs/design-system/textbook-layout.md`](../../../docs/design-system/textbook-layout.md)）。
確かめの手順・道具・テストは、次の前提で書く。**手順の docs はここを参照し、同じことを書き写さない。**

| 最初の画面に無いもの | 確かめで入る・出す方法 |
|---|---|
| メニューバーの「クラス」（`classroom-menu-button`） | 生徒は `?classcode=<参加コード>` で開く、または localStorage に参加の記録（`smalruby:classroom`）を入れてから開く（どちらもクラスの跡なので「クラス」が出る）。跡の無い端末で参加の画面を開くときは、設定のメニュー（`settings-menu`）の「クラスに参加...」（`settings-join-classroom`）。メニューバーに出したいだけなら `smalruby:classroomUsed` に `'true'` |
| 先生のログインの入り口 | 設定のメニュー（`settings-menu`）→「クラス管理...」（`settings-classroom-management`）。`?devlogin=<DEV_BYPASS_TOKEN>` でログインしたあとは、メニューバーに「クラス」と「クラス管理」（`classroom-teacher-menu-button`）が出る |
| パレットをたたむ ◀（`palette-toggle-button`）・コードの場所とルビー・日本語のタブのカメラ・バックパック | URL に `?features=handy`（その画面のあいだだけ。localStorage に書かない）。端末に覚えさせるときだけ `smalruby:handyFeatures` に `'true'`。スマホの画面（`MobileGui`）では ◀ だけがいつも出る（カメラとバックパック・`mobile-side-rail-backpack` は同じく入のときだけ） |
| コードの上の「不具合を報告」（`bug-report-link`） | ルビー・日本語のタブのときだけ出る。`?tab=ruby`（または `?tab=japanese`）で開く。フィードバックとプライバシーポリシーは「?」のメニュー（`menu-bar-about`）の中 |
| ようこその吹き出し・新しい版の知らせ | 授業の時間（既定 平日 8:00〜17:00。端末のローカルの時刻で読む）には出ない。吹き出しを確かめるときは、URL に `?class_hours=off` を付ける（端末に覚えない）か、開く前に localStorage の `smalruby:classHours` に `'off'`（授業の時間を無くす）。出したくないときは、`smalruby:classHours` にいまを含む時間（例 `'sun-sat 00:00-24:00'`）を書く。曜日・時刻で結果が変わらないようにする |

- localStorage は、ページを開く**前に**入れる（Playwright は `context.addInitScript`。状態は開いたときに決まる）。
- 授業の時間・「クラス」・便利な機能に関係しない確かめは、何も入れずに開いてよい（それがはじめての人の画面）。

### ブロックパレットの文字化け回避

Playwright でルビータブ（またはコスチューム/音タブ）からコードタブに切り替えると、ブロックパレットの文字が乱れることがある。これはコードタブ非表示中に Blockly が SVG を再構築する際、`getBBox()` が `0` を返すためブロックパスの幅が最小値で固定されることが原因。

**回避策**: タブ切り替え後に `resize` イベントを発火してブロックを再描画させる:

```javascript
// コードタブに切り替えた後
await page.locator('[role="tab"]').first().click();
await page.waitForTimeout(500);
await page.evaluate(() => window.dispatchEvent(new Event('resize')));
await page.waitForTimeout(500);
```

この問題は通常のブラウザ操作では発生しない（Playwright 環境固有）。

## ❌ Playwright で Blockly / React のライブメソッドを monkey-patch しない

`browser_evaluate` で **稼働中の Blockly / React lifecycle メソッドを書き換えて、その内側の処理を再トリガーする** と、Playwright MCP が無応答になり、ユーザの interrupt がない限り抜けられなくなります。少なくとも 2 回踏みました（gesture 調査 と toolbox `forceRerender` + `flyout.show` wrap）。

### やってはいけないこと

| アンチパターン | なぜ詰むか |
|---|---|
| `flyout.show` / `toolbox.show` / `workspace.setVisible` などを wrap して同じ操作を内側で呼ぶ | wrapper → orig → React `componentDidUpdate` → 別の `forceRerender` → wrapper … と相互再帰しイベントループが詰まる |
| `pointerdown` を dispatch だけして対応する `pointerup` を出さない | Blockly の Gesture が global の `pointermove` / `pointerup` listener を `document` に張った「ドラッグ進行中」状態のまま固まり、後続のクリックや React 状態が破綻 |
| `forceRerender()` / `setSelectedItem()` / `inject()` 等の重い lifecycle 入口を eval から呼ぶ | それ自体は OK だが、wrapper や warning ハンドラがそこに絡むと相互再帰しがち |

### 守るルール

1. **Probe は read-only にする** — フィールド読み取り / 関数呼び出しの戻り値を取るだけ。書き込み・wrap はしない。
2. **静的解析を優先** — どこから API が呼ばれるかを知りたいなら、`curl http://localhost:8601/gui.js` した bundle を grep する方が安全で速い。Smalruby のソースなら `node_modules/scratch-blocks/src` を直接 grep。
3. **イベントペアを必ず対称に dispatch する** — `pointerdown` を出したら同じ eval 内で `pointerup` も。失敗時は `workspace.cancelCurrentGesture()` で必ずリセット。
4. **probe は bounded time にする** — `await new Promise(r => setTimeout(r, X))` の `X` は 1500ms 以下を上限とする。再帰やループは書かない。
5. **応答が遅いと感じたら早めに interrupt** — Playwright MCP transport は応答待ちで永遠に止まりうる。ユーザの Esc / 中断指示に頼らず、自分で別アプローチに切り替える判断を早めに行う。

### 推奨パターン

- runtime プロパティを覗きたい → `Object.keys(obj).filter(...)` / `Object.getOwnPropertyNames(proto)` で **読み取りのみ**。
- どの API が存在するかチェックしたい → `typeof obj.method` を返すだけ。
- ライブの workspace 状態をログしたい → 既存の **公開 listener フック点** (`workspace.addChangeListener`) を使う。`flyout.show` などの内部メソッドは触らない。
- イベント順序を観測したい → addChangeListener + 配列 push で十分。原関数は wrap しない。

## Monaco Editor の操作（Ruby タブにプログラムを入れる）

Playwright で Ruby タブにプログラムを入れてブロックへ切りかえると、ページが止まることが何度もあった
（ホストの AI が smalruby.app で試したとき）。原因は調べず、次の手順だけで入れる（人間の判断）。

1. **URL に `ruby_version=2` を付けて開く**（`?tab=ruby&ruby_version=2&no_beforeunload=1`）。
   `window.monacoEditor` が出るまで待つ。
2. **入れるのは今の書き方のプログラムだけ**（`when_flag_clicked do` … `end`）。古い書き方（`self.when(:flag_clicked)` …）は、
   古い書き方そのものを確かめるときだけ使う。
3. **書きこむときは `window.monacoEditor.setValue(...)` を使う**。integration テストの
   `packages/scratch-gui/test/helpers/ruby-helper.js` の `fillInRubyProgram` と同じ道。
   `monaco.editor.getEditors()[0]` は使わない（ページに Monaco がいくつもあると、Ruby タブのものとは限らない）。
4. **タブを切りかえたあとは、毎回、時間を区切ってページが応答するかを確かめる**（例: `Promise.race` で 8 秒）。
   止まったら、そのタブを閉じる。同じ手順をくり返さず、報告に書く。

```javascript
// 1. ruby_version=2 で開き、Ruby タブのエディタが出るまで待つ
await page.goto('http://localhost:8601/?tab=ruby&ruby_version=2&no_beforeunload=1');
await page.waitForFunction(() => typeof window.monacoEditor !== 'undefined', null, { timeout: 30000 });

// 2・3. 今の書き方のプログラムを window.monacoEditor.setValue で入れる
await page.evaluate(() => {
    window.monacoEditor.setValue('when_flag_clicked do\n  move(10)\nend\n');
});

// 内容を取得
const content = await page.evaluate(() => window.monacoEditor.getValue());

// エラーマーカーを取得
const markers = await page.evaluate(() => {
    const model = window.monacoEditor.getModel();
    return monaco.editor.getModelMarkers({ resource: model.uri }).map(m => ({
        line: m.startLineNumber,
        message: m.message,
        severity: m.severity
    }));
});

// エディタの言語を取得
const lang = await page.evaluate(() => window.monacoEditor.getModel().getLanguageId());

// 4. タブを切りかえたら、時間を区切って応答を確かめる（止まったらタブを閉じて報告する）
await page.getByRole('tab').first().click(); // 最初のタブ＝コード（ブロック）へ
const alive = await Promise.race([
    page.evaluate(() => true),
    new Promise(resolve => setTimeout(() => resolve(false), 8000))
]);
if (!alive) {
    await page.close();
    throw new Error('タブを切りかえたあと、ページが 8 秒応答しない');
}
```

Playwright MCP で操作するときも同じ。`browser_evaluate` で `window.monacoEditor.setValue(...)` を呼び、
タブを切りかえたあとの確かめは、短い `browser_evaluate`（`() => true`）が返るかで見る。返らないときは、そのタブを閉じる。

## ブラウザ・dev server の後片付け（コンテナのメモリを守る）

integration テスト（Selenium = `chromedriver` + `/usr/lib/chromium/chromium`）や Playwright のスクリプトを途中で止めると、ブラウザが親を失って残り（PID 1 に付け替わる）、何日も動き続けてコンテナのメモリを食う。実際に `chromedriver` 8 組・chromium 約 80 プロセスが 1 日半残っていた。

- テストやスクリプトが終わったら、残りが無いか確かめる: `pgrep -af 'chromedriver|chromium|headless_shell|webpack'`。
- **`shared-browser serve`（`bin/shared-browser`）が親の `headless_shell` は止めない**。コンテナで 1 つを使い回すブラウザで、ほかの作業も使っている。
  使われなくなると 3 分で自分で終わる（`tools/autopilot/bin/shared-browser status` で見る）。
- 親が PID 1（`ps -o ppid= -p <pid>` が 1）の `chromedriver` / chromium、または `etime` が長く、どのテストも動いていないのに残っているものは止めてよい: `pkill -x chromedriver` → `pkill -f /usr/lib/chromium/chromium`。ほかの人のテストが動いていないか（`pgrep -af jest`）を先に見る。
- dev server は `npm exec` / `npx` のラッパーだけを止めると webpack の子が残る。**webpack のプロセスそのもの**を PID で止める（`/proc/<pid>/cwd` で自分の worktree のものか確かめる）。
- サブエージェントに UI の確認やテストを頼むときは、終わったら上のコマンドで後片付けし、報告に「残っているブラウザ・dev server は無い」と書くよう指示する。
