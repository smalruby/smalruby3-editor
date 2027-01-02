# 共通: 画面の移り変わりと、どの画面にも効く決まり

先生の画面だけの決まりは [common-teacher.md](common-teacher.md)、生徒の画面だけの決まりは [common-student.md](common-student.md)。

## 画面の移り変わり

生徒の画面は「クラス」のモーダル（`classroom-modal`）、先生の画面は全画面の別のモーダル（`classroom-teacher-modal`）。

```mermaid
stateDiagram-v2
    state "先生" as teacher {
        state "ログイン" as t_login
        state "クラス一覧" as t_list
        state "クラスの画面（ストリーム・授業・いまの様子）" as t_class
        state "採点" as t_grading
        state "課題の詳細" as t_detail
        state "Google Classroom から取り込む" as t_gc
        state "標準課題を割り当てる" as t_assign
        state "Google Classroom に配信" as t_post
        state "お知らせの一覧" as t_notice
    }
    [*] --> t_login: 設定→「クラス管理...」
    t_login --> t_list: ログイン成功
    t_list --> t_class: クラスを開く
    t_list --> t_grading: カードの「採点」
    t_list --> t_gc: 「Google Classroom からクラスを取り込む」
    t_gc --> t_assign: まとめて取り込む（クラスを作る）
    t_gc --> t_list: キャンセル
    t_assign --> t_list: 課題を作る・あとで決める
    t_class --> t_grading: ［採点］のタブ
    t_class --> t_detail: 課題を開く・作る
    t_detail --> t_class: ✕
    t_detail --> t_post: 「に共有」
    t_post --> t_detail: 配信・もどる
    t_list --> t_notice: ベルの ⋮「お知らせを開く」（どの画面からも）
    t_list --> t_login: ログアウト（どの画面からも）
```

```mermaid
stateDiagram-v2
    state "生徒" as student {
        state "参加コード入力" as s_join
        state "出席番号選び" as s_seat
        state "参加完了" as s_joined
        state "課題パネル" as s_panel
        state "おかえりなさい" as s_status
        state "課題の一覧" as s_list
        state "ふりかえり" as s_reflection
        state "提出の確認" as s_submit
        state "提出できました" as s_done
    }
    [*] --> s_join: メニューバーの「クラス」
    [*] --> s_seat: 参加リンク（?classcode=）
    [*] --> s_submit: メニューバーの「提出する」・レッスンの［課題を提出する］
    s_join --> s_seat: コードを確かめた
    s_join --> s_status: 同じ課題に入り直した（セッションが有効）
    s_seat --> s_joined: 参加した（課題のページが無い）
    s_seat --> s_panel: 参加した（課題のページがある）
    s_joined --> [*]: 主ボタン（決めた始め方）
    s_panel --> [*]: 最後のページの主ボタン
    s_status --> [*]: 「つづける」
    s_status --> s_panel: 「課題を見る」
    s_status --> s_list: 「課題の一覧」（クラスに属する課題）
    s_list --> s_joined: 別の課題へ移る（ページがあれば課題パネル）
    s_status --> s_seat: 「出席番号がちがう」
    s_list --> s_reflection: ［▶ ふりかえり］
    s_reflection --> s_joined: ［この課題に取り組む］
    s_submit --> s_reflection: ふりかえりから移った課題を出し終えた
    s_reflection --> s_list: ［◀ 課題の一覧］
    s_status --> s_join: 「クラスから出る」
    s_submit --> s_done: 提出した
    s_submit --> [*]: やめる
    s_done --> [*]: 「つづける」
```

## 画面サイズの基準（1300×600）

授業で使う PC の画面は **1300×600px**（ブラウザのメニューやタブを除いたビューポート）です。高さが少ないので、次を基準にします。

| 対象 | 基準 |
|---|---|
| 生徒の「クラス」（メニューバーの「クラス」から開くもの） | **スクロールなし**。モーダルの外形がビューポートに収まり、本文もページも縦にスクロールしない |
| 先生のクラス管理 | 本文の中のスクロールは可。モーダル自体はビューポートからはみ出さない。見出しと主な操作ボタンはスクロールしなくても見える（採点の画面は採点簿の表・席の一覧の枠の中だけスクロールし、手順のボタンは常に見える。`verify-classroom-gradebook.mjs` で、iPad とスマホの横は `verify-classroom-grading-footer.mjs` で測る） |
| 先生のメニュー・トースト・フローティングパネル | 600px の中に収まる |

- 横幅には余裕があるので、縦に積まずに**横に並べて**縦を詰めます（座席選択の 2 列など）。
- 生徒の本文の `max-height` は `calc(100vh - 5.125rem - 8px)`（上下の余白 1rem×2 + ヘッダー 3.125rem + 枠 8px）です。
- 確認は `tools/playwright-verify/verify-classroom-viewport.mjs`（headless・スタブ式）で行います。生徒の各画面を一番長い状態（40 席・退室させられたお知らせ + 席を用意しなかったお知らせ + 番号のエラー、番号の確認 + 通信のエラー、席を待つ画面とその 1 分後、おかえりなさいの返却のコメント + レッスンの進み具合 + 案内、長いクラス名・課題名・コメントなど）で開いて測り、1 つでも超えたら失敗します。クラスの画面を変える Issue では、この確認を DoD に含めます。
- スマホ / iPad 向けのレイアウト（743px 未満）はこの基準の対象外ですが、崩さないこと。

生徒の「クラス」のモーダルの幅は 960px（ビューポートの 95% まで）、先生のクラス管理は全画面。

生徒用を 960px にしたのは、座席選択の 2 列（左に 10 列の座席グリッド、右に 360px のバナーと参加ボタン）に必要な幅だからです。1300px の画面の 95vw にも、iPad の横向き（1024px）にも収まります。

スマホ・iPad での出し方は [モバイルの docs](../../mobile-ui/README.md)。スマホでは、ドロワーに「クラス」と「クラス管理」がある。

## 部品と文字の大きさ

クラス管理（先生）と生徒の「クラス」は、どの画面も同じ部品で作る。値はトークン（`packages/scratch-gui/src/css/smalruby-tokens.css`。一覧は [`../design-system/tokens.md`](../../design-system/tokens.md)）で書き、16 進や px を画面ごとに書き起こさない。

| 部品・値 | 決まり | 使うもの |
|---|---|---|
| 主の色 | Scratch の濃い青 `#3373CC`（`$color-action`）。紫（`$color-primary`）はモーダルのヘッダーだけ | — |
| ボタン | Scratch の形（角丸 4px・太字・14px）で高さ 36px。主（青の塗り）・副（白地に枠・青の文字）・テキスト（地も枠も無い青の文字）の 3 種。主ボタンは 1 画面に 1 つ（R2） | `ClassroomButton` の `variant="primary" / "secondary" / "text"`（[`../design-system/components/buttons.md`](../../design-system/components/buttons.md) の「クラス管理のボタン」） |
| AI を使うボタン | 押すと AI を呼ぶボタンは「AI に相談」の形: 文字の前に「AI」の印、枠は虹色でゆっくりめぐる（押せないときと動きを減らす設定では止まる）。採点の手順の 3・5 もこの形で、いまの手順のときは青の塗りではなく淡い紫の地になる。虹色は AI を使うボタンだけ | `AskAi` / `AskAiButton`（[`../design-system/components/ask-ai.md`](../../design-system/components/ask-ai.md)） |
| タブ | 下に線。選ばれたタブは主の色の文字と 3px の線 | `ClassroomTab` を `styles.tabList`（`role="tablist"`）で包む（[`../design-system/components/tabs.md`](../../design-system/components/tabs.md) の「クラス管理のタブ」） |
| 文字の大きさ | ふだんは小さめ: 本文 14px（`$font-size-medium`）・ラベル 12px（`$font-size-small`）・見出し 17 / 20 / 22px（`$font-size-heading-small` / `-medium` / `-large`） | — |
| 「映す」画面の文字 | プロジェクターに映す画面だけ大きくする: 見出し 32px・本文（座席の番号・数）24px・参加コード 160px（`$font-size-projection-heading` / `-body` / `-code`。参加コードは `min(15vw, …)` と組み合わせる） | — |

## 開け閉めする部品（アコーディオン）

その場で下に中身が開く「畳む・広げる」部品（`<details>` の「詳しい設定」、`aria-expanded` のトグルで開く行・一覧）は、**人が開いたら、できるときは、その見出しがスクロールする枠のいちばん上に来るように自動でスクロールする**。開いた中身が画面の外に出て、先生がスクロールしないと見えない、を無くすため。

- 寄せ方は `scrollIntoView({ block: 'start' })` と同じ: 見出しを枠の上端へ。枠がそこまでスクロールできないときは、寄せられるところまでで止める。
- **何もしないとき**: 枠がスクロールしない・開いた中身（見出しから開いた部分の下端まで）がすでに全部見えている・寄せる余地が無い（いちばん下）。
- 下に固定した帯（［共有する］などのボタンの行・`position: sticky; bottom`）の下に隠れている部分は「見えていない」と数える。見出しは上に来るので、帯に隠れない。
- 動きは短く滑らかに（`behavior: 'smooth'`）。`prefers-reduced-motion: reduce` のときは動きなしで移る。
- **閉じたとき**と、画面を開いたときに**初めから開いている**ときは動かさない（人の操作で開いたときだけ）。
- 作り方: 開くボタンの `onClick` で、閉じているときだけ `useRevealOnExpand()` の `reveal(見出し, 中身?)` を呼ぶ（`classroom-modal/use-reveal-on-expand.js`）。中身は `<summary>` なら `<details>`、`aria-controls` があればその要素を自動で使い、無ければ見出しの親か、渡したもの（行の `<li>` など）。
- いま使っている所: 「この課題を共有」の「詳しい設定」・採点の「形が同じ作品」の作品の一覧・クラスの AI の設定のルビティーの［詳しく］・課題一覧の行・採点の［基準］の代表の作品の行・採点の説明の［もっと見る］・生徒の「ほかの始め方」と「作品を読み込みなおす」（生徒の画面は 1300×600 でスクロールしないので、ふだんは動かない）。
- **対象外**: ⋮ のメニュー・［＋ 作成 ▾］などのドロップダウン、課題エディタの「詳しい設定」とレッスンの設定（ページの上に重ねて出す浮いた窓で、その場で下に開く部品ではない）。

## 座席の色

座席の色は、**生徒の出席番号選択・先生のメンバータブ・課題の状況のパネル・レッスンの座席で同じ意味**にそろえる。
**空いている席は白地に点線の枠**、人が来た席は色が付き、進むほど濃くなる。先生はプロジェクターでメンバータブを映して
参加を促すので、生徒の画面と同じ見え方にする（以前は同じ青が「空いている席」と「とちゅう」の逆の意味になっていた）。
色はトークン（`smalruby-tokens.css` の `$color-seat-*`・[`../design-system/tokens.md`](../../design-system/tokens.md)）から取る。

| 状態 | 地 | 文字 | 枠 | 印 |
|---|---|---|---|---|
| 生徒の番号選びの番号・先生の空席 | 白 | `#3373CC` | 2px 点線 `#3373CC`（パネルの小さな座席は 1px） | — |
| 参加済み（先生） | `#DCE8FB` | `#1F3F7A` | なし | 生徒の番号選びでは使わない（どの番号も同じ見た目） |
| 提出済み | `#0A7D5C` | 白 | なし | ✓（セルの中は提出済みのアイコン） |
| 返却済み | `#FFE1BF` | `#7A3E00` | なし | ↩（セルの中は返却済みのアイコン） |
| レッスン: 始めていない（まだ） | `#ECEEF3` | `#575E75` | なし | — |
| レッスン: 進めている途中（とちゅう） | `#DCE8FB` | `#1F3F7A` | なし | — |
| レッスン: クリア | `#0A7D5C` | 白 | なし | ★（席番号の横） |

- 文字のコントラスト: 空席 4.7:1・参加済み 8.3:1・返却済み 6.7:1・始めていない 5.5:1。提出済み・クリアの白い文字は
  5.1:1（状況のパネルの席番号は小さな文字なので 4.5:1 が要る。案 A の `#0B8E69` は 4.1:1 だったので濃くした）。
  空席の点線の枠は白に 4.7:1（枠の 3:1 を満たす）。
- 凡例（R5）は座席の上（メンバータブ）か下（パネル）に、座席と同じ色と印の色見本で出す。退室依頼の印・「!」・選んだ席の枠
  （`$color-action` の外側の線）は、どの色の上でも見える。
- 状況のパネルの小さな座席では、色の付いた席の状態アイコンを白い下地に載せる（淡い地の席は下地に席の文字色の 1px の縁を付け、席の地から見分けられるようにする）。
- マウスを乗せたとき: 生徒の番号は地がうすい青・枠が実線。パネルの色の付いた席は枠が青くなる。
- 退室した（`left`）席は、どの画面でも空席として出す（`isSeatJoined`）。
- 色だけに頼らないよう、セルには状態アイコン（[状態アイコン](#状態アイコン)）、凡例の提出済み・返却済み・クリアには ✓ / ↩ / ★ を添える。
- `data-seat-color`（`empty` / `joined` / `submitted` / `returned`）でセルの色の状態を読める（レッスンの課題では `data-lesson-state`）。

## 状態アイコン

着席・提出などの状態は共通部品 `classroom-status-icon.jsx` のアイコンで表す（先生のメンバーグリッド・凡例・メンバー詳細で共通。メニューバーでは、レッスンの課題で作品を出したときの印にだけ使う。ふつうの課題の提出の状態は「提出する」のボタンで表す）。
各アイコンは**状態ごとに形が違う** inline SVG で、`role="img"` と `title` / `aria-label`（下表のラベル）を持つ。

| 状態 (`data-status`) | 形 | ラベル |
|------|----|--------|
| `seated` | 塗りつぶしの円（緑） | 着席中 |
| `notSeated` | 中抜きの円（紫） | 未着席 |
| `notJoined` | 点線の円 + 横線（灰） | 空席 |
| `submitted` | チェック入りの四角（緑） | 提出済み |
| `notSubmitted` | 空の四角（灰） | 未提出 |
| `returned` | 戻り矢印（オレンジ） | 返却済み |
| `kickRequested` | 三角 + 「!」（赤） | 席を待っています |
| `occupied` | 人のシルエット | 使用中（部品に残っているだけで、いまの画面では使わない） |

着席系と提出系を 1 セルに並べるときは `ClassroomStatusIcons`（`classroom-status-icons`）、凡例は `ClassroomStatusLegend`（`classroom-status-legend` / 各項目 `classroom-status-legend-{status}`）を使う。

## 画面全体の data-testid

いまどの画面が出ているかは、これで見分ける。

| data-testid | 画面 |
|---|---|
| `classroom-modal` | モーダル全体 |
| `classroom-phase-teacher-login` | 先生: ログイン (Google / Microsoft) |
| `classroom-phase-teacher-class-list` | 先生: クラス一覧（ログイン後の入口。v2 landing） |
| `classroom-phase-teacher-dashboard` | 先生: 課題ダッシュボード（クラス選択後）。クラスを選んでいないときは「クラスの一覧からクラスを選んでください」と［クラスの一覧へ］（`classroom-teacher-empty-class-list`）を出す |
| `classroom-phase-teacher-detail` | 先生: 課題詳細 |
| `classroom-phase-teacher-google-courses` | 先生: GC コース一覧 |
| `classroom-phase-teacher-standard-assign` | 先生: 標準課題を割り当てる |
| `classroom-phase-teacher-post-assignment` | 先生: 課題配信 |
| `classroom-phase-student-join` | 生徒: 参加コード入力 |
| `classroom-phase-student-seat` | 生徒: 席番号選択 |
| `classroom-phase-student-joined` | 生徒: 参加完了 |
| `classroom-phase-student-status` | 生徒: ステータス |
| `classroom-phase-submit-confirm` | 生徒: 提出確認 |
| `classroom-phase-submit-done` | 生徒: 提出できました |

## どの画面にもある data-testid

| data-testid | 要素 | 説明 |
|---|---|---|
| `settings-menu` | div | 設定メニュー（⚙ アイコン） |
| `settings-classroom-management` | MenuItem | 設定 → クラス管理 |
| `classroom-menu-button` | div | メニューバーのクラスボタン（その端末がクラスを一度使ってから出る。はじめての端末での入り方は下の注） |
| `settings-join-classroom` | MenuItem | 設定 → クラスに参加...（クラスを使ったことが無い端末だけ） |
| `classroom-back` | button | 戻る |
| `classroom-loading` | div | ローディング表示 |
| `classroom-error` | div | エラーメッセージ |
| `classroom-error-action` | button | エラーアクションリンク |

## 参加リンク（`?classcode=`）

`?classcode=XXXXXX` で参加コード入力をスキップして自動参加フローに入ります。このパラメータは**初回のモーダルオープン時のみ有効**で、消費後はキャッシュからも削除されます。再度モーダルを開いた場合は通常のフローになります。

## 端末に残すもの

### 生徒（localStorage）

| キー | 内容 |
|------|------|
| `smalruby:classroom` | 生徒のセッション情報 (JSON)。「作品をスマホで見せる」の設定と、見せているもの（合言葉・期限）も入り、セッションと一緒に消える（[`docs/play/README.md`](../../play/README.md) の「設定・データ永続化」） |
| `smalruby:classroom:lastSeats` | この PC で前に入った出席番号。キーは `group:<groupId>`（クラス（学級）に入っている課題。`groupId` は `POST /classrooms/lookup` の応答）か `assignment:<classroomId>`（クラスに入っていない課題）、値は出席番号。番号選びの「前回は NN 番でした」に使う。「出席番号がちがう」で空けた番号と、先生に退室させられた番号は消す（自分の番号ではなかったため） |
| `smalruby:classroom:kickRequest` | 退室依頼の中身（`joinCode`・`seatNumber`・`requestId`・`createdAt`）。依頼が生きている間（最長 1 時間）だけ残し、モーダルを閉じても承認・却下を見張るのに使う。課題を移るときの依頼（設計・「クラスの課題を選ぶ」）は `joinCode` の代わりに `toClassroomId` を持つ |
| `smalruby:classroom:classSeatIds` | （「クラスの課題を選ぶ」）クラスごとの `classSeatId`。キーは `group:<groupId>`、値は `{seatNumber, classSeatId}`。参加・移ったときに残し、同じクラスの課題に同じ出席番号で参加するときだけ `POST /classrooms/join` に送る。`lastSeats` と同じく、「出席番号がちがう」で空けた番号と先生に退室させられた番号のものは消す |
| `smalruby:classroom:left` | クラスから出たことを同じブラウザのほかのタブに知らせる合図。書いてすぐ消すので残らない（下の「別のタブでクラスから出たとき」） |
| `smalruby:classroomUsed` | この端末でクラスを使ったことがある印。メニューバーに「クラス」を出すかに使う（`reducers/textbook-layout.js`） |

生徒が課題に参加すると、以下の情報が localStorage に保存されます:
- `role`, `classroomId`, `className`, `assignmentName`, `joinCode`
- `seatNumber`, `memberId`, `sessionToken`
- `joinedAt`, `submissionStatus`, `lastSubmittedAt`
- `startedBefore`（参加・移動の前からその課題に取り組んでいたか。クラスのストリームの札に使う。参加では応答の `startedBefore`、移動では応答の `startedBefore` か移る前の一覧の状態）

ブラウザを閉じて再度開いても、セッションが有効であれば自動的に復帰します。

### 生徒（sessionStorage・タブごと）

| キー | 内容 |
|------|------|
| `smalruby:classroomSubmitReminder` | 「提出しよう」の吹き出しの時計（JSON）。`tabStartedAt`（このタブの始まり）・`lastVisibleAt`（最後に見えていた時刻）・`restartedAt`（60 分以上見えなかったあとに数え直した時刻）・`assignmentKey` と、その課題の `dismissedAt`（消した時刻）・`shownDueAt`（いま出している回の出す時刻。出し直しを見分ける）、`firstShown`（課題ごとのはじめて出した時刻。20 課題まで）。時刻はどれも ms |

### 先生

| キー | 内容 |
|------|------|
| `smalruby:classroomTeacher`（localStorage）・`smalruby:classroomTeacherToken`（sessionStorage） | 先生のログイン（`lib/classroom-teacher-session.js`） |
| `smalruby:classroom:standardSchool` | 先生が「標準課題から作成」の「学校の種類」で前に選んだもの（`all` / `es` / `jhs` / `hs`）。次に開いたときにその種類から始める。目録（`index.json`）に無い種類なら「すべて」から始める |
| `smalruby:classroom:googleImportSearch` | 先生が [Google Classroom から取り込む画面](teacher-google-courses.md)の「クラスを探す」に最後に残した言葉（先生のログインの ID → 言葉）。同じ先生が次に開いたときに、この言葉で絞って始める（空にしたら、空のまま始める）。先生が変えるまでは無い |
| `smalruby:classroomStandardPlans` | [標準課題を割り当てる画面](teacher-standard-assign.md)で割り当てようとして、まだ作り終えていない単元（先生のログインの ID → クラス → 単元の名前）。全部できたら消す |
| `smalruby:classroomStandardNotes` | 標準課題を割り当てるときの、クラスごとの覚え書き（先生のログインの ID → クラス → 「なにもしない」と決めた印・席の数を変えた理由）。書くとき・消すときは [端末に残すもの](teacher-standard-assign.md#端末に残すもの) |
| `smalruby:classroomTeacherPanelPosition` | 課題の状況のパネルの位置 |
| `smalruby:classroomMeshSeen`（sessionStorage） | その日にメッシュを使った課題の印（課題の id → 日付）。全員が切れても、[課題の状況](teacher-status-panel.md)のパネル・[［いまの様子］](teacher-class-now.md)・[映す画面](teacher-projection.md)にメッシュの数を出し続けるため。次の日には効かない。**ログインが終わると消す** |
| `smalruby:classroomNotifications` | お知らせセンターの控え（取ったお知らせと、まだ送れていない既読の印）。だれの控えかは先生のログインの ID で見分ける（メールアドレスは入れない）。別の先生のもの・メールアドレスが入った前の形のものは、読まずに消す。**ログインが終わると消す** |
| `smalruby:sharedAuthorProfile` | みんなの課題に投稿したときの表示名と所属。**ログインが終わると消す**（次は、自分の投稿から表示名を入れる） |
| `smalruby:classroomOverallGrade:<groupId>` | [総合評価](teacher-grading-overall.md)の設定 |
| `smalruby:classroom:sharedRecommendLater` | みんなの課題の推薦の帯で［あとで］を押した投稿（新しい 100 件まで） |

## エラーとセッション切れ

- **エラーの文**: エラーメッセージ。サーバー（クラス管理 API）は英語で返すので、知っている文（AI の採点の 1 日の上限など）は `src/lib/classroom-error-messages.js` で利用者の言語（日本語・ひらがな・英語）に直して出す。知らない文はそのまま出す。ただし 5xx の知らない文は、クラス管理 API の前のゲートウェイなどが英語で返したものなので（API が 5xx で返す文はすべて訳がある）、出さずに「サーバーで問題が起きました。少し待ってから、もう一度試してください。」にする（元の文はブラウザのコンソールに残す）。サーバーにつながらない（通信の失敗）ときは、生徒の画面（参加・おかえりなさい・ストリーム・課題・提出・席の切りかえ。`translateStudentError`）では「サーバーにつながりませんでした。インターネットにつながっているか確かめて、直らなければ先生に伝えてください。」と次にすることを書き、先生の画面（`translateError`）では宛先の名前と HTTPS / 443 を出してネットワークの設定を確かめられるようにする（生徒はファイアウォールを確かめられないため）。作品の提出で S3 へのアップロードが失敗したときは、S3 の英語の文（`Upload failed: 503` など）を出さず、「作品を送れませんでした。少し待ってから、もう一度提出してください。直らなければ、作品は［ファイル］→［コンピューターに保存する］で残して、先生に伝えてください。」にする（提出の確認の画面にとどまり、作品は残る）。スマホの画面（MobileGui。表示モードの設定を先に見て、`auto` なら画面の幅で決める・`src/lib/use-is-mobile-gui.js`）のメニューの［ファイル］には［コンピューターに保存する］が無いので、スマホの画面では、提出の失敗の文（アップロードの失敗・課題が終わった）は［ファイル］→［名前をつけて保存...］で作品の残し方を案内する。提出の確認の画面では、失敗の文が出たらその文を見える所へ寄せる（844×390 では［提出する］の下の文が画面の外になるため、`scrollIntoView({block: 'nearest'})`）。先生の画面のアップロードの失敗は「ファイルをアップロードできませんでした。少し待ってから、もう一度試してください。」（`src/containers/classroom-error-utils.js`）
- **エラーの下のリンク**: セッション切れ時に「参加画面を表示」等
- **セッション切れの知らせ**: Alert バナー（オレンジ帯）。生徒の画面ではモーダルの上に表示（スマホの横長でも、モーダルの幕より上に出す）。先生のクラス管理では、ヘッダーと本文のあいだの帯の場所に出し、本文に重ねない（[common-teacher.md](common-teacher.md#画面の組み立て)）。生徒は「セッションが無効になりました。」と「参加しなおす」、先生は「ログインが切れました。」と「ログインしなおす」。生徒が［参加しなおす］を押さずに参加コード→出席番号で入り直したときも、参加できた時点で生徒の Alert を閉じる（クラス名の行に重ねて残さない）。先生も同じで、［ログインしなおす］を押さずにログイン画面からログインしなおしたら、先生の Alert を閉じる。［参加しなおす］はひらがなでも 1 行に収める（ボタンの幅を文字に合わせて広げる）

### 先生が入れかわったとき（共用の PC）

- ログアウトしたときと、ログインが切れたあとに別の先生がログインしたときは、前の先生が読んだもの・開いたものを全部忘れる
  （クラス・課題・アーカイブ・メンバー・みんなの課題と合言葉・お知らせ・Google Classroom の許可とクラス・返していないコメント。`use-teacher-classroom.js` の `forgetTeacher`）。
  先生の画面に覚えておくものを足したら、ここにも足す。
- 前の先生が頼んだ返事があとから届いても、次の先生の画面には何もしない（`containers/use-teacher-login.js`）。サーバーに届いた操作は取り消さない。
- 提出物の一括ダウンロード（課題 1 つ・クラス全部）は、ログアウトすると止まる。残りの作品は読まず、作りかけの ZIP は保存しない。
  進み具合もエラーも次の先生には出さず、次の先生はすぐに自分のダウンロードを始められる。クラス管理を隠しただけなら、最後まで続く。
- 人が分かるもの（お知らせの控え・投稿の表示名と所属・ログインの記録・Microsoft のログインの控え）は、端末から消す
  （`lib/classroom-teacher-session.js` の `clearTeacherSession`。人が分かるものを端末に残すキーを足したら、ここにも足す）。
  返事を待って端末に書くものは、`teacherLoginsEnded` が変わっていたら書かない。設定と作業の印（上の表のほかのキー）は残す。
  だれもログインしていない端末でエディターを開いたときも消す（ログアウトで消していなかったころの控えが、次の先生に出ないように。
  `containers/classroom-teacher-menu.jsx`。スマホの画面では、このメニューが無いので消さない）。
- 上の 2 つは、ログインが切れて、だれもログインしていなくなったときも同じ（席を離れたあとに保存されるのを防ぐため）。
- 同じ先生のログインが新しくなっただけ・切れたあとに同じ先生がログインし直しただけのときは、忘れない。

### 別のタブでクラスから出たとき

「クラスから出る」を押すと、同じブラウザのほかのタブもクラスから出る（共用のパソコンで、前の生徒のふりかえり・コメントを次の生徒に見せないため。`containers/classroom-leave-watcher.jsx`）。席を空けるほかの操作（「出席番号がちがう」・別のクラスの参加コードの URL を開く・「すべての設定と記録をリセット」）も同じ。

- クラスの画面（ふりかえりを含む）を閉じる。開き直すと参加コード入力から始まる。
- **編集中の作品は消さない**。まだ出していない変更があれば、「クラスから出ました。作品はパソコンに保存できます。」と知らせる。
- 出たあとに次の生徒が参加していれば、そのセッションは消さない。

![別のタブでクラスから出たときの知らせ](../screenshots/0414-student-left-in-another-tab.png)

### 生徒のセッションを消すとき

生徒のセッション（localStorage `smalruby:classroom`）を消すのは、サーバーがセッションを無効と答えたとき
（verify-session・提出が **401**、先生に外されて **410**）と、生徒が自分で出るとき・番号を選びなおすとき・別の課題へ移るとき・
セッション切れの Alert の「参加しなおす」を押したとき、`?classcode=` の URL で別のクラスの参加コードを開いたとき（席をサーバーで空けてから）だけ。同じブラウザで先生がログインしているときは、先生がクラス管理で
別の課題を選んだとき（席もサーバーで空ける）と、先生の「ログインしなおす」でも消す。
確かめの通信が届かない（開き直しで中断された・オフライン）、サーバーが 5xx を返す、画面の処理が途中で失敗した、というときは、
セッションを残してエラーだけを出す。サーバーには席が残るので、消すと入り直したときに自分の席を待つことになるため。
セッションを確かめられたあとで画面の処理が途中で失敗したときは、エラーを出さずにその画面を続け、確かめが成功したときと同じく `welcome_view` を送り、レッスンの進み具合をクラスに送る（送るかどうかはセッションが生きているかだけで決まるため）。
サーバーが無効と答えて消したとき（おかえりの画面の確かめ・「出席番号がちがう」の確かめ・URL の課題へ移るとき・提出）は、理由（どの確かめか・応答の status と reason）をブラウザのコンソールに残す（`[classroom] classroom session cleared: …`）。
