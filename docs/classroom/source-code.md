# 関連ソースコード

## ディレクトリ構成

```
smalruby3-editor/
├── infra/smalruby-classroom/          ← AWS CDK インフラ + Lambda
│   ├── lib/classroom-stack.ts         ← CDK スタック定義
│   ├── lambda/handler.ts              ← Lambda ハンドラー (全 API ロジック)
│   ├── lambda/anthropic-client.ts     ← AI 評価の Claude client (WIF。relay と同じ内容)
│   ├── lambda/standard-source-lib.ts  ← 作るもとにした標準課題 (standardSource) の検証
│   ├── lambda/class-assignments-lib.ts ← クラスの課題を選ぶ: 自分の状態・並び・今日の課題・［いまの様子］・今日の授業にするときの授業日の判断・参加の前から取り組んでいたか（`seatStartedBefore`）
│   ├── lambda/tests/
│   │   └── handler.integration.test.ts ← 結合テスト
│   ├── .env.stg / .env.prod           ← ステージ別環境変数
│   └── package.json
│
├── packages/scratch-gui/
│   ├── src/
│   │   ├── components/
│   │   │   ├── classroom-modal/       ← 生徒用 UI コンポーネント群
│   │   │   │   ├── classroom-modal.jsx
│   │   │   │   ├── classroom-modal.css
│   │   │   │   ├── teacher-projection-view.jsx ← ［⛶ 映す］画面（参加コード・座席・数。プロジェクター用）
│   │   │   │   ├── google-course-list.jsx ← GC コースタイルグリッド
│   │   │   │   ├── student-seat-waiting.jsx ← 席を待つ画面（1 分で「先生を呼んでください」に変わる）
│   │   │   │   ├── use-call-teacher.js ← 席を待って 1 分たったかを数える hook（番号選びと課題の一覧で共通）
│   │   │   │   ├── student-seat-selector.jsx ← 生徒の席選択（番号入力・案内・参加確認・依頼中表示）
│   │   │   │   ├── student-step-band.jsx ← 生徒の画面の上の進む順の帯（① 参加〜⑤ 提出・済み/いま/まだ）
│   │   │   │   ├── student-class-assignments.jsx ← 生徒の「課題の一覧」（クラスの課題を選ぶ・今日の課題の帯・状態の札・凡例・移る前の確認・移る先の席を待つ 1 行）EPIC #2704
│   │   │   │   ├── student-reflection.jsx ← 生徒の「ふりかえり」（自分の作品を第 1 時から 1 枚ずつ見る）#3816
│   │   │   │   ├── use-keep-focus-inside.js ← 生徒の画面で、押したボタンが消えて落ちたフォーカスを画面の中へ戻す #4847
│   │   │   │   ├── student-reflection-slide.jsx ← ふりかえりの 1 枚の中身（見出し・画像・先生のコメント。見えない形で重ねて、下の行の場所をそろえる）#4820
│   │   │   │   ├── student-reflection-program.jsx ← ふりかえりのプログラムの画像と枠（全部見える大きさ・入らなければ枠の中でスクロール）#4819
│   │   │   │   ├── student-main-button.jsx ← 生徒の画面の主ボタン（大きい青・説明の小さい字つき・画面に 1 つ）
│   │   │   │   ├── student-text-link.jsx ← 生徒の画面の小さな文字のリンク（主ボタン以外の操作）
│   │   │   │   ├── student-screen-parts.css ← 上の 3 つの部品のスタイル
│   │   │   │   ├── student-status-view.jsx ← おかえりなさいの画面（主ボタン「つづける」・小さなリンク・「作品を読み込み直す」・「クラスから出る」の確認）
│   │   │   │   ├── student-leave-confirm.jsx ← 「クラスから出る」の文字リンクとその場の確認（おかえりなさいとストリームの画面で使う）
│   │   │   │   ├── student-replace-confirm.jsx ← 保存していない作品を置きかえる前の確認（始め方・おかえりなさいのボタンの並びの代わり）
│   │   │   │   ├── student-start-method.jsx ← 参加したあとの始め方（主ボタン 1 つ + 「ほかの始め方」）#1793
│   │   │   │   ├── assignment-page-text.jsx ← 課題のページの文を書式（見出し・マーカー・箇条書き・ラベル）にして React の要素で出す
│   │   │   │   ├── student-assignment-goal.jsx ← レッスンの課題の「ゴール」のカード（チャレンジを N こクリア・★・レッスン・提出）
│   │   │   │   ├── classroom-student-intl.jsx ← 先生の画面の中の「生徒に見える部分」（プレビューのゴールの欄）を、エディタ本来の言語（ja-Hira ならひらがな）で包みなおす（EditorIntlContext）
│   │   │   │   ├── use-read-countdown.js ← 参加した直後の「よく読もう… 3」の秒読み（hook。unmount で止める）
│   │   │   │   ├── teacher-class-detail.jsx ← 先生の課題詳細 (退室リクエストバッジ + 退室通知バナー)
│   │   │   │   ├── teacher-member-detail.jsx ← メンバー詳細パネル (承認/却下ボタン)
│   │   │   │   ├── lesson-member-detail.jsx ← 席の詳細のレッスンの部分（チャレンジごとの時刻・前・いま）
│   │   │   │   ├── classroom-status-icon.jsx ← 着席・提出などの状態アイコン共通部品 (+ 凡例)
│   │   │   │   ├── teacher-create-form.jsx ← 課題作成フォーム
│   │   │   │   ├── teacher-assignment-editor.jsx ← 課題詳細の説明タブの編集フォーム（ページ + スターター + 詳しい設定）
│   │   │   │   ├── lesson-settings-field.jsx ← 説明タブの「レッスン」欄（コース・チャレンジ・★・完了の条件・作品の提出）
│   │   │   │   ├── lesson-course-picker.jsx ← 「レッスン」欄のコースの一覧（対象・カテゴリのチップ・選んだコースを先頭に）
│   │   │   │   ├── lesson-seat-tile.jsx ← レッスンの課題の座席タイルの中身（できた数 / 条件の数・バー・★ あと n・「!」）
│   │   │   │   ├── seat-color-legend.jsx ← 座席の色の凡例と色の決め方（空席・参加済み・提出済み ✓・返却済み ↩・レッスンの段階。全画面で同じ意味）
│   │   │   │   ├── teacher-lesson-progress.jsx ← 「進み具合」タブ（席 × チャレンジの表・並べ方）
│   │   │   │   ├── lesson-scoring-field.jsx ← 「詳しい設定」の中のレッスンの点（満点・必須の点）
│   │   │   │   ├── lesson-number-input.jsx ← レッスン欄の数の欄（打っている途中は直さず、欄を出る・Enter で確定）
│   │   │   │   ├── board-menu.jsx ← 小さなドロップダウン（［＋ 作成 ▾］・⋮・課題詳細の ⋮ で共用）
│   │   │   │   ├── use-dismiss-menu.js ← ドロップダウンを外のクリック・Esc で閉じる（hook。Esc は先生の画面だけ。アバター・お知らせの ⋮・採点の［書き出し ▾］、今日の授業の［ほかの課題にする］の一覧、課題の「詳しい設定」とレッスンの浮かぶパネルでも共用。開くボタンと一覧が離れているときは複数の ref と opener を渡す）
│   │   │   │   ├── use-escape-layer.js ← 開いている間、Esc で閉じるものとして登録する（hook と置き場の context）#3484
│   │   │   │   ├── use-reveal-on-expand.js ← 開け閉めする部品を人が開いたら、見出しをスクロールする枠の上へ寄せる（hook。ui-ux.md の「共通: 開け閉めする部品」）
│   │   │   │   ├── mesh-group-limit-field.jsx ← 「メッシュのグループの人数」の選択（作成画面と課題エディタで共用・#1257）
│   │   │   │   ├── teacher-group-manage.jsx ← 組（グループ）管理
│   │   │   │   ├── teacher-evaluation.jsx ← 採点（点だけの採点簿の表・手順 1〜4・書き出しメニュー）
│   │   │   │   ├── teacher-overall-grade.jsx ← 総合評価（入れる課題と重み・点・区切り・結果の表・CSV）
│   │   │   │   ├── teacher-overall-chart.jsx ← 総合評価の分布のグラフ（S+A+B・積み上げ帯・点の分布・区切りの線のドラッグ）
│   │   │   │   ├── teacher-grading-rubric.jsx ← 採点の［基準］のタブ（縦のステッパーで 2-1 課題の説明・2-2 代表の作品・2-3 フェアの確認・2-4 基準の文、各小手順の上部に「AI に相談」・コピー）と同じまとまりの問い
│   │   │   │   ├── teacher-grading-shapes.jsx ← 採点の［形］のタブ（形の札でまとめて評価を付ける）・席の一覧の色の点・［生徒］の形の札
│   │   │   │   ├── teacher-evaluation-detail.jsx ← 採点の右の列（選んだ席の点・根拠・コメント・‹ ›・［作品を開く］）
│   │   │   │   └── teacher-post-assignment.jsx ← 課題配信
│   │   │   ├── classroom-teacher-menu/ ← メニューバーの先生メニュー「クラス管理」(表示) #1199
│   │   │   ├── classroom-teacher-kick-toast/ ← 先生向けの退室依頼トースト / 一覧 (表示) #1200
│   │   │   ├── classroom-teacher-panel/ ← 先生の「いまの課題の状況」フローティングパネル (表示) #1203
│   │   │   ├── classroom-peer-panel/ ← 生徒の「みんなの作品」パネル + 画像ビューアのウィンドウ (表示・枠は teacher-panel の CSS を共用) #1210
│   │   │   ├── carousel/              ← カルーセル（ログイン画面の紹介。デザインシステムの carousel.md）
│   │   │   ├── classroom-teacher-modal/ ← 先生用フルスクリーンモーダル
│   │   │   │   ├── classroom-teacher-modal.jsx ← メイン（ダッシュボード/詳細/作成等）
│   │   │   │   ├── use-escape-to-close.js ← Esc の唯一の受け口。いちばん内側に開いているものだけを閉じる（window のキャプチャの段）#3484
│   │   │   │   ├── classroom-teacher-modal.css
│   │   │   │   ├── teacher-login-phase.jsx ← ログイン画面（カルーセル付き）
│   │   │   │   ├── teacher-google-courses-phase.jsx ← GC コースインポート
│   │   │   │   └── carousel-*.png     ← カルーセル画像（capture-classroom-login-carousel.mjs が作る）
│   │   │   ├── classroom-tutorial/    ← チュートリアルオーバーレイ
│   │   │   └── alerts/alert.jsx       ← セッション切れ Alert（showRejoin 対応）
│   │   ├── containers/
│   │   │   ├── classroom-modal.jsx    ← コンテナ（生徒/先生モードの振り分け）
│   │   │   ├── use-teacher-classroom.js ← 先生用フック統合（他フックを束ねる）
│   │   │   ├── use-teacher-notifications.js ← お知らせセンター (EPIC #1111)
│   │   │   ├── classroom-teacher-menu.jsx ← 先生メニューのコンテナ（リロード時のログイン復元・ナビ要求）#1199
│   │   │   ├── classroom-teacher-intl.jsx ← 先生の画面を包み、ja-Hira のときだけ ja の文言で出す（lib/classroom-teacher-intl.js の teacherIntlOverride で判断）。包むときはエディタ本来の言語を EditorIntlContext で渡す #3750
│   │   │   ├── use-teacher-auth.js    ← 認証フック（Google/Microsoft 共通）
│   │   │   ├── use-teacher-classrooms.js ← 課題 CRUD + 自動リフレッシュ
│   │   │   ├── use-teacher-submissions.js ← 提出管理・一括ダウンロード
│   │   │   ├── use-teacher-assignment.js ← 課題コンテンツ編集フロー（標準課題の新しい版の［違いを見る］［新しい版の内容にする］と standardSource の保存も・#3037）
│   │   │   ├── use-standard-source.js ← 課題の standardSource から、版を固定した assignment.json と index.json を読む（#3037）
│   │   │   ├── use-teacher-groups.js ← 組（グループ）管理・複製フロー
│   │   │   ├── use-teacher-evaluation.js ← 採点のフロー（読み込み/AIで採点/CSV/返却）
│   │   │   ├── use-overall-grade-settings.js ← 総合評価の設定（クラスごとに localStorage）
│   │   │   ├── use-grading-rubric.js ← 採点の［基準］のタブ（スターター・まとまりと代表・describe/fairness/rubric・基準の保存とコピー）
│   │   │   ├── use-student-submit.js  ← 生徒提出フロー
│   │   │   ├── use-student-reflection.js ← 生徒の「ふりかえり」の読みこみ（my-class-submissions）#3816
│   │   │   ├── use-student-assignment.js ← 課題パネル・スターター・続きに使える提出物の読み込み (#1201)
│   │   │   ├── use-kick-request-polling.js ← 退室依頼の承認待ちポーリング（依頼中・タブ表示中・未参加のみ）
│   │   │   ├── use-switch-kick-request-polling.js ← 課題を移るときの退室依頼の承認待ちポーリング（依頼中・タブ表示中・参加中のみ）
│   │   │   ├── use-document-visible.js ← タブが表示されているか（ポーリングを止めるため）
│   │   │   ├── classroom-kick-request-watcher.jsx ← モーダルを閉じている間の承認待ち見張り（参加前の依頼・課題を移るときの依頼）
│   │   │   ├── classroom-welcome-back-auto-open.jsx ← ページを開いたあと、出した作品かスターターから続けられる生徒に「おかえりなさい」を自動で出す（ページを開いたあと 1 回だけ）
│   │   │   ├── classroom-mesh-connect-prompt.jsx ← メッシュ作品の読み込み後、クラスのモーダルが閉じたら接続モーダルを開く #1251
│   │   │   ├── classroom-submit-reminder.jsx ← 「提出しよう」の吹き出しを出す・しまう時を決める（時計は sessionStorage・GUI 全体で 1 つ）#1835
│   │   │   ├── use-menu-submit-kind.js ← メニューバーの「提出する」の種類（ボタンと吹き出しで共有）
│   │   │   ├── classroom-teacher-kick-alerts.jsx ← 先生の未処理退室依頼の見張り + トースト（GUI 全体で 1 つ）#1200
│   │   │   ├── use-teacher-kick-request-polling.js ← 先生の退室依頼ポーリング（10 秒・タブ表示中・バックオフ）
│   │   │   ├── classroom-teacher-panel.jsx ← 「いまの課題の状況」パネルのコンテナ（GUI 全体で 1 つ）#1203
│   │   │   ├── classroom-peer-panel.jsx ← 「みんなの作品」パネルのコンテナ（開いたとき・更新だけ取得）#1210
│   │   │   ├── use-teacher-panel-polling.js ← パネルのメンバー・提出ポーリング（開いている間・30 秒・タブ表示中）
│   │   │   ├── use-google-classroom.js ← Google Classroom API 連携
│   │   │   ├── classroom-error-utils.js ← エラーメッセージ変換
│   │   │   └── alert.jsx             ← Alert コンテナ（参加しなおす・ログインしなおす対応）
│   │   ├── lib/
│   │   │   ├── classroom-api.js       ← API クライアント (リトライ付き)
│   │   │   ├── classroom-presence.js  ← 着席判定のしきい値（唯一の定義）
│   │   │   ├── classroom-teacher-session.js ← 先生ログインの永続化（provider + 最後の課題のみ、トークン非保存）・メニュー出し分け（純粋）#1199
│   │   │   ├── classroom-teacher-escape.js ← クラス管理の Esc の判定と、隠す前のフォーカスの覚え・探し直し（純粋）#3220 #3484
│   │   │   ├── classroom-escape-layers.js ← 開いているもの（Esc で閉じる順）の一覧（純粋）#3484
│   │   │   ├── ime-composing.js       ← 日本語の変換中のキーかの判定 `isImeComposing`（唯一の定義）
│   │   │   ├── kept-state.js          ← 隠しても残すフォームの値（`useKeptState`・container が持つ下書きの置き場 `useDraftStore`・隠している間だけ残す置き場 `useHideStore`）。共有のフォーム・クラスの設定・作成と再利用の画面・合言葉の欄が使う
│   │   │   ├── classroom-teacher-reauth.js ← 先生ログインの有効期限切れ（401 判定・クリックからの再認証、純粋）#1250
│   │   │   ├── classroom-assignment-utils.js ← 課題エディタの純粋ヘルパー
│   │   │   ├── classroom-assignment-text.js ← 課題のページの文の書式の解析（純粋。保存する文は変えない）
│   │   │   ├── classroom-assignment-goal.js ← ゴールのカードの数（N・★ M・レッスン。課題の帯と同じ数え方・純粋）
│   │   │   ├── classroom-read-wait.js ← 参加した直後に始めるボタンを待たせる秒（文字数で 2〜5 秒・純粋）
│   │   │   ├── classroom-lesson-settings.js ← 課題のレッスンの設定の純粋ロジック（下書き ↔ API の lesson・完了の条件・採点の点）
│   │   │   ├── classroom-standard-assignments.js ← 標準課題（assignments/）を読み、選んだものを単元の順に並べ、課題の内容（ページ・レッスン・standardSource）に変える純粋ロジック（#3036）。版の比較・違い・先生用の資料の取り出し・［新しい版の内容にする］のページ（#3037）。課題の行の「📘 第 N 時」の札を付ける課題の判断（`standardMarkNumbers`・#3424）。単元の中を何時間目の順に並べるための番号（`standardTimeNumbers`・#3470）。「学校の種類」をどれで始めるか（`initialStandardSchool`・#3431）
│   │   │   ├── classroom-standard-school-storage.js ← 標準課題の「学校の種類」で前に選んだものを localStorage に読み書きする（#3431）
│   │   │   ├── classroom-standard-messages.js ← 標準課題の言葉（課題のページに書く言葉。作るときと［新しい版の内容にする］で共有）
│   │   │   ├── classroom-course-picker.js ← コースの一覧の純粋ロジック（対象・カテゴリの絞り込み・チャレンジの数・機材）
│   │   │   ├── classroom-lesson-progress.js ← 先生の進み具合の純粋ロジック（座席の色・表の記号・できた人・並べ方・CSV）
│   │   │   ├── classroom-lesson-summary.js ← パネル・席の詳細・［授業］の行・採点・提出状況.csv のレッスンの要約（純粋ロジック）
│   │   │   ├── classroom-class-color.js ← クラスの色（帯）を先生のクラスの作成日の順から選ぶ純粋関数
│   │   │   ├── classroom-group-utils.js ← 組の階層の純粋ヘルパー（先生の［授業］の節分け `buildAssignmentSections` と、先生と生徒で共通の課題の並べ方 `compareLessonOrder` を含む）
│   │   │   ├── classroom-stream.js ← クラスの［ストリーム］の行（作成・アーカイブ・残り 7 日以内の自動削除の予定）と保存期限のカード `retentionSummary` を組み立てる（純粋）
│   │   │   ├── classroom-genai-settings.js ← クラスの生成AI・ルビティー設定の下書き・検証・PATCH 差分（純粋）#1277
│   │   │   ├── classroom-google-share.js ← GC 共有の既定ブロック判定 + 解除導線の文言（純粋）#1184
│   │   │   ├── classroom-evaluation/ ← sb3-analyzer（静的解析）+ evaluation-utils（総合評価/CSV）+ robot-humanize（ロボットのブロックを日本語に）+ starter-diff（スターターに足したスクリプト）+ grouping（まとまり分け・代表・少ないブロック）+ overall-grade（重み付きの総合評価）+ overall-view（総合評価の画面の表と書き出しの可否）+ grading-csv（採点の CSV の行）+ grading-ai（［基準］のタブの AI の依頼・送る観点・小手順の状態・保存する基準・同じまとまりの直しの計画・例の無い評価） + grade-distribution（課題ごとの評価の分布と目安 `GRADE_TARGETS`）+ overall-chart（総合評価のグラフの帯・点の位置・区切りの線の動かし方） + grade-consistency（全員の採点の形の署名・まとまりの間の例の引き継ぎ・同じ形で評価が違う作品の照合）+ shape-tags（作品の形の札・形ごとのまとめ）
│   │   │   ├── classroom-kick-request-storage.js ← 退室依頼の localStorage 永続化 (#692)。課題を移るときの依頼は `joinCode` の代わりに `toClassroomId`
│   │   │   ├── classroom-class-assignments.js ← 生徒の「課題の一覧」の判断（トピックごとの節・今日の課題・今日 → 過ぎた課題の新しい順 → これからの課題の並び・授業日の「月/日」・移る前に確かめるか・退室依頼の見張りの答え・classSeatId の読み書きの形。純粋）EPIC #2704
│   │   │   ├── classroom-reflection.js ← 生徒の「ふりかえり」の判断（出す回と並び・プログラムの画像と大きさ・説明の 1 行目。純粋）#3816
│   │   │   ├── classroom-student-view-memory.js ← 生徒のモーダルが閉じられずに作り直されたとき（画面の大きさの変更）に、課題の一覧とふりかえりの続きから出す覚え #4271
│   │   │   ├── classroom-unsent-changes.js ← まだ提出していない変更があるかの見分け（読み込んだだけの作品を「変更なし」に戻す・提出したときの印と、そのあと変えたか。変更の数は `save-target.js` が数えたものを使う）
│   │   │   ├── classroom-today-assignment.js ← 先生の 📌（今日の課題）と［いまの様子］の判断（決めた課題が有効か・ストリームのカードの課題・「いま N 人」・座席の格子・凡例の色・［授業］で行を開かずに数を読む課題。純粋）EPIC #2704
│   │   │   ├── classroom-today-lesson.js ← ストリームの「今日の授業」のカードに出す課題（C1〜C6・`suggestTodayLesson`）・授業日の変わり方・投稿済みか・投稿のトピック（`todayLessonTopicName`・`todayLessonTopicApplied`）（純粋）#3815
│   │   │   ├── classroom-class-seat-ids-storage.js ← クラスごとの classSeatId（`smalruby:classroom:classSeatIds`）の localStorage 永続化 EPIC #2704
│   │   │   ├── classroom-teacher-storage-keys.js ← 先生の画面の localStorage のキー（パネルの位置・お知らせの控え・総合評価の設定）。hooks・パネルと reducers/textbook-layout.js が読む
│   │   │   ├── classroom-seat-selection.js ← 席選択の純粋ロジック（番号入力の検証・ポーリング判定・定数）
│   │   │   ├── classroom-continue-options.js ← 続きに使える提出物の正規化・参加したあとの始め方を 1 つに決める decideStartMethod・先生の［説明］タブの始め方の文の種類を決める assignmentStartKind・プレビューのゴールのカードに渡す設定 lessonForStart（純粋）#1201 #1202 #1793
│   │   │   ├── classroom-student-steps.js ← 進む順の帯の状態（画面と提出状況からいまの段を決める・純粋）
│   │   │   ├── classroom-student-analytics.js ← 生徒の参加〜提出の GA の計測（イベントの形・送らない項目・結果の分け方・秒。純粋）#1831
│   │   │   ├── classroom-mesh-connect.js ← メッシュの接続モーダルを出すか / いま出せるかの判定（純粋）#1251
│   │   │   ├── classroom-submit-reminder.js ← 「提出しよう」の吹き出しの判断（出す条件・数え方・くり返し・置き場所。純粋）#1835
│   │   │   ├── classroom-submit-reminder-events.js ← 吹き出しの出来事（出した・消した・出したあとに提出）を聞き手に渡す口（GA 用）
│   │   │   ├── classroom-teacher-kick-alerts.js ← 先生の退室依頼通知の純粋ロジック（間隔・バックオフ・要約）
│   │   │   ├── google-classroom-auth.js ← Google Classroom OAuth
│   │   │   └── alerts/index.jsx       ← Alert 定義（classroomSessionExpired 追加）
│   │   ├── reducers/
│   │   │   ├── classroom.js           ← Redux (セッション永続化, reloginRequested)
│   │   │   ├── classroom-tutorial.js  ← チュートリアル表示済みフラグ
│   │   │   └── alerts.js             ← Alert 状態管理（showRejoin 対応）
│   │   └── locales/
│   │       ├── ja.js                  ← 日本語
│   │       ├── ja-Hira.js             ← ひらがな（クラス管理は生徒の画面の訳だけ。先生の画面は ja を使う）
│   │       └── en.js                  ← 英語
│   └── test/
│       └── unit/reducers/
│           └── classroom-reducer.test.js
│
└── docs/classroom/                    ← このドキュメント
```

## バックエンド

### `infra/smalruby-classroom/lib/classroom-stack.ts`

CDK スタック定義。以下のリソースを作成:
- API Gateway HTTP API + カスタムドメイン
- Lambda 関数 (Node.js 20, esbuild バンドル)
- DynamoDB テーブル × 3 (Classrooms, ClassroomMemberships, ClassroomSubmissions)
- S3 バケット (提出ファイル)
- Route53 A レコード
- ACM SSL 証明書

### `infra/smalruby-classroom/lambda/handler.ts`

単一の Lambda ハンドラーに全 API ロジックを実装。

**主要な関数:**

| 関数名 | 説明 |
|--------|------|
| `handler()` | エントリーポイント (ルーティング) |
| `handleCreateClassroom()` | 課題作成 |
| `handleListClassrooms()` | 課題一覧 |
| `handleGetClassroom()` | 課題詳細 |
| `handleUpdateClassroom()` | 課題更新 |
| `handleDeleteClassroom()` | 課題削除 (アーカイブ) |
| `handleListMembers()` | メンバー一覧 |
| `handleDeleteMember()` | メンバー削除 |
| `handleLookupClassroom()` | 参加コードで課題を検索 |
| `handleJoinClassroom()` | 課題に参加 |
| `handleVerifySession()` | セッション検証 |
| `handleCreateSubmission()` | 提出 (Presigned URL 生成) |
| `handleCompleteSubmission()` | 提出の確定 (S3 の作品を確かめて submitted に。前の提出を消す) |
| `handleListSubmissions()` | 提出一覧 |
| `handleUpdateSubmission()` | 提出更新 (返却・コメント) |
| `handleSetAssignment()` | 課題コンテンツ設定 (ページ + スターター、Presigned URL 生成) |
| `handleSetLessonScoring()` | レッスンの点（`lesson.scoring`）だけを条件付きで更新（ページ・スターターに触らない） |
| `handleGetAssignment()` | 課題コンテンツ取得 (生徒 Session Token / 先生 ID Token 両対応) |
| `handleListContinuableSubmissions()` | 生徒の続きに使える提出物（この課題の自分の席 + 同じクラスの前の課題の同じ席。Presigned GET URL 付き）と課題設定 `startFromPrevious` #1201 #1202 |
| `validateStartFromPrevious()` / `startFromPreviousOf()` | 課題設定「前回の提出物から始めさせる」の検証（boolean・未送信は undefined）と読み出し #1202 |
| `handleListPeerSubmissions()` | 他者参照: 同じ課題の提出済みクラスメイトの席番号・提出日時・画像 URL・スプライト名だけを返す（`.sb3`・ニックネーム・コメントは返さない。`peerView` で 403 `peer-view-off` / `not-submitted`）#1239 |
| `validatePeerView()` / `peerViewOf()` | 課題設定「他者参照」（`none` / `always` / `afterSubmit`）の検証（未送信は undefined）と読み出し（未設定は `none`）#1239 |
| `validateMeshGroupLimit()` / `meshGroupLimitOf()` | 課題のメッシュのグループの人数の上限（`6` / `0` = 制限なし）の検証（未送信は undefined・不正値は `ValidationError`）と読み出し（未設定は `0` = 制限なし。応答は常に `6` か `0`）#1255 |
| `validateLessonDateUndecided()` / `lessonDateUndecidedOf()` | 課題の授業日が未定（`lessonDateUndecided`）の検証（boolean・未送信と `null` は undefined・不正値は `ValidationError`）と読み出し（属性の無い課題は `false`。`lessonDateUndecidedOf` は `class-assignments-lib.ts`）#3481 |
| `validateGenaiSetting()` / `genaiSettingOf()` | クラスの生成AI設定 `genai` の検証（保存済みの値に部分更新を重ね、service / https URL / 有効化条件を検証）と読み出し（未設定は無効）#1275 |
| `validateRubyteeSetting()` / `rubyteeSettingOf()` | クラスのルビティー設定 `rubytee`（`enabled` / `confirmed`）の検証（保存済みの値に部分更新を重ねる）と読み出し（未設定は無効・`confirmed` の無い既存の設定は `false`）#1275 #1411 |
| `studentAiSettingsOf()` | 生徒向け応答に載せるクラスの AI 設定（`confirmed` を除く）#1275 |
| `validateScreenshotLabels()` | 提出の任意項目 `screenshotLabels`（スプライト名の配列）の検証 #1239 |
| `handleListNotifications()` | お知らせ一覧 + 未読数 (EPIC #1111)。共同の先生としてメールに届いた分も合わせる（`lambda/inbox-lib.ts`） |
| `handleMarkNotificationsRead()` | お知らせ既読化 (ids 省略で全既読) |
| `handleMarkBroadcasts()` | 全員へのお知らせに「読んだ」「閉じた」の印を付ける（行の形は `lambda/broadcast-lib.ts`） |
| `handleCreateGroup()` / `handleListGroups()` / `handleUpdateGroup()` | 組（グループ）の作成・一覧・更新/アーカイブ |
| `handleListClassAssignments()` | 生徒: 同じクラスのアクティブな課題の一覧と自分の状態（`class-assignments-lib.ts` で判断）。いまの課題の TTL が切れていても返し、`currentExpired` で知らせる |
| `hasTaughtAssignment()` / `taughtByAssignment()` | 課題ごとの「授業をしたか」（`taught`）。参加の行を件数だけ数える Query（`Select: 'COUNT'`・外した行は除く・失敗は `false`）。一覧では同時に 16 件まで #3812 |
| `handleMakeTodayLesson()` | 先生: ［今日の授業にする］。課題をクラスの今日の課題（📌）にし、授業日を今日（日本時間。`class-assignments-lib.ts` の `todayLessonSortDate()`）にする。変える前の授業日を返す #3812 |
| `handleListMyClassSubmissions()` | 生徒: 自分の提出のふりかえり。同じクラスの課題ごとに、自分の席の最新の提出の画像（`.sb3` は返さない）と、課題の説明（`assignmentDescriptionOf()`。最初の空でないページの文）。席の読み方は `loadSeatClassAssignments()` で課題の一覧と共通 |
| `handleSwitchClassroom()` | 生徒: 同じクラスの別の課題へ、同じ席番号・ニックネームで移る（`classSeatId` が同じ行は使い直す。ほかの生徒の席は 409） |
| `handleCreateSwitchKickRequest()` / `handleGetSwitchKickRequest()` | 生徒: 移る先の席を空けてもらう依頼と、その見張り（`seatFree` / `requestActive`） |
| `handleGetGroupPresence()` | 先生: ［いまの様子］の、席番号ごとに開いている課題 |
| `buildJoinedResponse()` | 参加（join）と移る（switch）の共通の応答 |
| `findStartedBefore()` | 参加の前からその席で取り組んでいたか（`startedBefore`。前の行の `classSeatId` と席の提出から。読めなければ `false`） |
| `handleDuplicateClassroom()` | 課題の複製（課題コンテンツの S3 オブジェクトコピー含む。採点は `gradingForDuplicate()` で基準だけをコピー） |
| `handleGetGrading()` / `handleSetGrading()` | 課題の採点の読み書き（予約キー `grading#<classroomId>` の項目。PUT は送ったキーだけを SET）#2422 |
| `validateGradingUpdate()` / `mergeGrading()` / `gradingOf()` / `gradingByteSize()` / `gradingForDuplicate()` | 採点の検証（大きさの上限）・送ったキーの重ね合わせ・読み出し・全体の大きさ・再利用でコピーする部分 #2422 |
| `validateEvaluateRequest()` / `buildEvaluationPrompt()` / `evaluationResponseBody()` | AI 評価支援（`grade` / `comment` / `describe` / `rubric` / `fairness`）の入力検証・プロンプト・モード別の応答（`parseEvaluationResponse` / `parseDescribeResponse` / `parseRubricResponse` / `parseFairnessResponse`）#2422 |
| `handleGetEvaluationQuota()` / `evalQuotaFromCount()` | 先生の今日の AI 評価の使用量 `{used, limit, resetsAt}`（`GET /teacher/evaluation-quota` は数を読むだけ。`POST .../evaluate` の応答の `quota` も同じ形）#2448 |
| `handleListGoogleCourses()` | Google Classroom コース一覧 |
| `handleGetGoogleCourseAccess()` | 押した先生が紐付け先コースの GC 教師か・連携者本人か（`linkedByMe`）の判定 |
| `handleImportGoogleClassroom()` | Google Classroom コースインポート |
| `handlePostAssignment()` | Google Classroom に課題投稿 |
| `postCourseWorkWithTopic()` | 課題の投稿を単元のトピックの中に入れる（トピックを探す・無ければ作る。401・404 のほかの失敗ではトピックなし） |
| `verifyTeacherToken()` | Google ID Token 検証 |
| `verifySessionToken()` | Session Token 検証 |
| `callGoogleClassroomAPI()` | Google Classroom API プロキシ |
| `parseGoogleApiErrorBody()` | Google のエラー本文から `status` / `message` を取り出す（失敗時は空文字） |
| `googleApiErrorResponse()` | Google の HTTP ステータスを自前のレスポンス（`reason` 付き）へ写像 |
| `getCorsHeaders()` | CORS ヘッダー生成 |
| `checkJoinRateLimit()` | レート制限チェック |
| `generateJoinCode()` | 参加コード生成 (6文字英数字) |

### `infra/smalruby-classroom/lambda/tests/handler.integration.test.ts`

デプロイ済みエンドポイントに対する結合テスト (32テスト)。

```bash
# 実行方法
docker compose run --rm -w /app/infra/smalruby-classroom infra npm run test:integration

# 教師フローのテストには GOOGLE_ID_TOKEN が必要
GOOGLE_ID_TOKEN=eyJ... docker compose run --rm -w /app/infra/smalruby-classroom infra npm run test:integration
```

---

## フロントエンド

### `packages/scratch-gui/src/containers/classroom-modal.jsx`

**コンテナコンポーネント** — 生徒/先生モードの振り分けを担当。

ロジックの大部分はカスタムフックに委譲している:
- `useStudentSubmit()` — 生徒の提出フロー
- `useTeacherClassroom()` — 先生側の統合フック

主要な state:
- `phase` — 現在のフェーズ (`role-select`, `teacher-dashboard`, `student-status`, etc.)
- `error` — エラーメッセージ
- `loading` — ローディング状態

### カスタムフック群 (`src/containers/use-*.js`)

`use-teacher-classroom.js` を頂点に、ドメインごとに分割された5つのフックで構成:

| フック | 責務 |
|--------|------|
| `use-teacher-classroom.js` | **統合フック** — 他の4フックを束ねて先生側の全状態・操作を提供 |
| `use-teacher-auth.js` | 認証 (Google / Microsoft のログイン、サイレント再認証、ログアウト、リロード時の復元 `restoreTeacherLogin`) |
| `use-teacher-classrooms.js` | 課題 CRUD、メンバー管理、30秒ごとの自動リフレッシュ |
| `use-teacher-submissions.js` | 提出一覧、返却、コメント、全作品一括ダウンロード |
| `use-google-classroom.js` | Google Classroom コース取得・インポート |
| `use-student-submit.js` | 生徒の提出フロー (サムネイル/スクリーンショット生成 + S3 アップロード + アップロード後の確定) |

### `packages/scratch-gui/src/components/classroom-modal/classroom-modal.jsx`

**プレゼンテーショナルコンポーネント** — 生徒フェーズの UI を描画。

サブコンポーネント (同一ファイル内):
- `TeacherProjectionView` — ［⛶ 映す］画面（参加コード・座席・数を大きく。Portal 使用・名前は出さない）
- `SeatGrid` — 座席グリッド
- `MemberDetailPanel` — メンバー詳細パネル (右側)

### クラス管理画面の共通レイアウト / 共通ボタン

**新しいクラス管理画面は、必ずこの 2 つをベースに作る。** そうすればヘッダー・
マージン・枠・ボタンのスタイルが自動でそろい、画面ごとのズレが起きない。

| ファイル | 責務 |
|---------|------|
| `classroom-modal/teacher-view-layout.jsx` | `TeacherScreen`（いまいる所を持つトップレベル画面）と `TeacherSubView`（パネル内サブ画面。`as="form"` で `<form>` になる。`onClose` を渡すとタイトルが「✕ ＋ 見出し」の行になる）。タブの行 → タイトル → 説明 → エラー → 本文 → フッター の順を固定する。`breadcrumbs` は紫のヘッダーへ運ばれる（`teacher-breadcrumbs.jsx`） |
| `classroom-modal/teacher-breadcrumbs.jsx` | `TeacherBreadcrumbs`（いまいる所「クラス管理 › クラス名 › 課題名」）。`BreadcrumbSlotContext` で渡されたヘッダーの要素へポータルで描く（無ければその場に描く）。いまの画面は太字で `aria-current="page"`、長い名前は「…」で切って `title` に全体。`breadcrumbMessages`（「クラス管理」・nav の名前） |
| `classroom-modal/teacher-close-row.jsx` | `TeacherCloseRow`（1 つの物を編集する画面の本文の上の「✕ ＋ 見出し」の行）。✕ は `onClose`（行き先は画面ごと）、`unsaved` のときは先に行の中で「変更を破棄しますか？」［キャンセル］［破棄］を聞く。右端は `children`（課題詳細の参加コード・［課題を保存］）。`TeacherSubView` は `onClose` を渡すとタイトルをこの行にする。`closeRowMessages`（✕ の名前・確認の文） |
| `classroom-modal/standard-file-list.jsx` | 標準課題の資料の一覧（「先生だけ」「生徒にも見せる」の札。名前は `classroom-standard-messages.js` の `standardFileLabel` で、先生用のワークシートは「ワークシート（記入例）」）。「標準課題から作成」の右の枠と、作った課題の［説明］で使う（#3037） |
| `classroom-modal/teacher-standard-assignments.jsx` | 「標準課題から作成」のサブ画面（#3036）。学校の種類の絞り込み・単元と時間の一覧（単元ごと・時間ごとのチェック）・右の中身・［作成］／［N 件を作成］。`index.json` と、選んだ課題の `assignment.json` を読み、［作成］で `buildStandardCreations` の結果を `onCreate` に渡す。作るのは `use-teacher-groups.js` の `handleCreateFromStandard`（課題を作り、`PUT /assignment` でページ・レッスン・`standardSource` を入れる） |
| `classroom-modal/teacher-class-tabs.jsx` | `TeacherClassTabs`（クラスの中のタブ［ストリーム］［授業］［いまの様子］［採点］と、tablist の外の［⚙ クラスの設定］）。クラスの画面と採点の画面で使う。`classTabMessages` |
| `classroom-modal/teacher-presence-tab.jsx` | `TeacherPresenceTab`（クラスの［いまの様子］のタブ。座席ごとにいま開いている課題を色と名前で出し、凡例を付ける。席を押すとその課題のメンバータブでその席を開く）。`PRESENCE_REFRESH_MS`（30 秒）。EPIC #2704 |
| `classroom-modal/teacher-today-lesson-card.jsx` | `TeacherTodayLessonCard`（［ストリーム］のいちばん上の「今日の授業」のカード。理由の 1 行・［ほかの課題にする］・［今日の授業にする］の確かめのダイアログ。Google の先生には投稿のチェック、Microsoft の先生には Google Classroom の言葉を出さない）。処理は `use-teacher-classroom.js` の `handleMakeTodayLesson`（`use-teacher-groups.js` の同名で `POST /classrooms/{id}/today-lesson`、`use-google-classroom.js` の `postAssignmentFor` で投稿。課題の単元を `topicName` として送る（`classroom-today-lesson.js` の `todayLessonTopicName`）。応答の `topicApplied` が false（`todayLessonTopicApplied`）なら「トピックなしで投稿しました」の知らせ #3824）。#3815 |
| `classroom-teacher-modal/teacher-header.jsx` | `TeacherHeader`（紫のヘッダー「← エディタに戻る｜いまいる所」＋ 右にベル・アバター）。いまいる所はポータルで運び込まれる要素（`slotRef`）。共有 `Modal` のヘッダーは隠す |
| `classroom-modal/class-ai-settings.jsx` | クラス設定の「このクラスで使う AI」欄。「学校の生成AI に相談」（使わない / Gemini / ChatGPT / その他）とルビティー（トグル）の 2 行に、それぞれ生徒の画面に起こることを書く。生成AI を選ぶとその行の下に条件・必須の確認・URL を、ルビティーをオンにするとその行の下に条件・必須の確認を開く。下書きは親のクラス設定フォームが持ち、「保存」で変わった項目だけ送る |
| `classroom-modal/class-ai-student-preview.jsx` | クラス設定フォームの右に出す「生徒の画面はこうなります」の見本（CSS だけで描く）。未保存の入力に合わせて、コード・Ruby 両方の「AI に相談」の顔と、顔のパネルの［ルビティーにまかせる］の有無を変える。幅 1100px 未満では出さない |
| `classroom-modal/classroom-button.jsx` | `ClassroomButton`（`variant="primary" / "secondary" / "text" / "danger"`）。ボタンの見た目はここだけが持つ（Scratch の形・高さ 36px。[`../design-system/components/buttons.md`](../design-system/components/buttons.md) の「クラス管理のボタン」） |
| `classroom-modal/classroom-tab.jsx` | `ClassroomTab`（下に線のタブ。選ばれたら主の色の文字と 3px の線）。並びは `styles.tabList` の `role="tablist"` で包み、右端のボタンは tablist の外の同じ行に置く（[`../design-system/components/tabs.md`](../design-system/components/tabs.md) の「クラス管理のタブ」） |
| `classroom-modal/teacher-class-card.jsx` | クラス一覧のカード `ClassCard`（色の帯・要約・次の授業日・札、下に［採点］［⚙ 設定］⋮）と、⋮ の「アーカイブ」の確認 `ArchiveClassDialog`（`ClassroomConfirmDialog` を使う） |
| `classroom-modal/classroom-confirm-dialog.jsx` | クラス管理の確認のダイアログ `ClassroomConfirmDialog`（問い・説明・［キャンセル］と決める方。決める方にフォーカス・［キャンセル］で閉じる・送っている間は `aria-busy`（Esc でも閉じない。先生の画面では Esc は［キャンセル］と同じ）・`confirmHref` で新しいタブに開くリンク）。使い分けは `docs/design-system/components/confirm.md` の「クラス管理の確認」 |
| `external-link-icon/external-link-icon.jsx` | 外部リンクのアイコン `ExternalLinkIcon`（インラインの SVG・`currentColor`・読み上げ用の「（新しいタブで開きます）」）。新しいタブで開くリンクの文字の後ろに置く。クラス管理の外（エディタのヘッダーなど）と共通の部品 |
| `classroom-modal/teacher-review-band.jsx` | クラス一覧の上の「確認が必要な課題」`TeacherReviewBand`。課題の一覧の各課題の `unreturnedCount` を読み、返却していない提出がある課題を最大 3 件出す（提出の一覧は問い合わせない） |
| `lib/classroom-class-list-summary.js` | クラス一覧の要約の純粋関数: 授業日 `lessonDateKey`（UTC の ISO を利用者の時間帯の日付に直す）、次の授業日 `nextLessonFor`、「確認が必要な課題」`reviewItems`（`unreturnedCount` を読む。数がそろわなければ null）、ストリームの「いまの課題」`currentAssignmentFor`（授業日が今日、無ければいちばん近い授業日。同じ日なら `numberOf` の第何時の小さいもの、次に名前順。保存期限の切れた課題は選ばない）。保存期限が切れたか `isAssignmentExpired`（サーバーの `isLiveAssignment` と同じ境目）。授業日が未定の課題 `isLessonDateUndecided`（`lessonDateKey` は null を返す）とその数 `undecidedLessonCountFor`（#3470。保存期限の切れた課題は数えない）。いまの課題が無いときの理由 `currentEmptyReason`（期限内で授業日が未定の課題があれば `undecided`、未定は無く授業日の読めない課題があれば `unscheduled`、期限切れだけなら `expired`、無ければ `none`） |
| `lib/classroom-class-color.js` | クラスの色（帯の色）を先生のクラスの一覧の作成日の順（取れなければ id のハッシュ）から選ぶ純粋関数 `classColorFor` / `classColorStyle` と色の一覧 `CLASS_COLORS`（[`ui-ux.md`](ui-ux.md) の「共通: クラスの色」） |

画面側で `<h2 className={styles.xxxTitle}>` やボタンのクラスを書き起こさないこと
（それが #1121 / #1122 のズレの発生源だった）。フッターは `footer` スロットに
セカンダリ（左）→ プライマリ（右）の順で渡す。

### 先生用コンポーネント (`src/components/classroom-teacher-modal/`)

| ファイル | 責務 |
|---------|------|
| `classroom-teacher-modal.jsx` | 先生モーダル本体（ダッシュボード、課題詳細、作成、課題配信）。隠すとき（「← エディタに戻る」）にフォーカスの場所とクラスのタブ（［ストリーム］［授業］）を覚え、「クラス管理に戻る」で戻す。画面は隠すとアンマウントされるので、どれもコンテナ（`containers/classroom-teacher-modal.jsx`）の ref に置く。［授業］の開いていた行と読んだ数は `boardRowMemory`（`{hidden, rows}`）に置き、コンテナが隠す前に `hidden` を立てる。ボードは見えている間にアンマウントされたとき（課題・クラス一覧へ移った）だけ忘れる。開いていた画面（クラスの設定・課題の作成・再利用）と欄の値（クラスの設定の欄・課題の名前・合言葉）は `screenMemory`（`{hidden, stores}`）に画面ごとの名前（`class-list`・`class-settings:<groupId>`・`board:<groupId>`・`passcode:<groupId>`）で置き、`useHideStore` で読む。見えている間に画面がアンマウントされたら、その名前の値を忘れる。隠している間に画面が切りかわった（ログアウトした・別のクラスを選んだなど）ときは、隠した画面は見えている間にアンマウントされないので、コンテナが隠したときの場所（phase・クラス・課題）を覚えておき、「クラス管理に戻る」で別の場所に戻ったら、画面を描く前に `screenMemory` と `boardRowMemory` の中身を捨てる（`useForgetIfMovedWhileHidden`）。決めるのは見せたときなので、少し遅れてマウントされる画面（クラスの一覧の読みこみ中など）の値を誤って捨てない。ログインが切れてログインし直しを待つ間（`sessionResumeRef` がある間）は場所を `null` にして決めず、ログインし直したあとの場所で決める（同じ先生は隠した場所に戻るので残り、別の先生はクラス一覧から始まるので捨てる） |
| `use-escape-to-close.js` | Esc の唯一の受け口（window のキャプチャの段で受けて止める）。いちばん内側に開いているもの（`useEscapeLayer` で登録したもの）だけを閉じ、何も開いていなければ何もしない。変換中・送っている間のダイアログでは閉じない（#3484） |
| `teacher-login-phase.jsx` | ログイン画面（Google / Microsoft ボタン + カルーセル。カルーセルの部品は `src/components/carousel/carousel.jsx`、画像 `carousel-*.png` は `tools/playwright-verify/capture-classroom-login-carousel.mjs` が作る） |
| `teacher-google-courses-phase.jsx` | Google Classroom コースインポート画面 |
| `teacher-notifications.jsx` | お知らせセンター（🔔 + 未読バッジ + 一覧パネル、EPIC #1111） |

### `packages/scratch-gui/src/lib/classroom-api.js`

**API クライアント** — Backend への HTTP リクエストを管理。

特徴:
- Singleton パターン (`ClassroomAPI.getInstance()`)
- 429 レスポンスに対する自動リトライ (3回, 指数バックオフ)
- Bearer Token 認証 (idToken or sessionToken)
- Google Access Token は `X-Google-Access-Token` ヘッダーで送信

### `packages/scratch-gui/src/lib/google-classroom-auth.js`

**Google Classroom 認証** — GIS (Google Identity Services) を使った OAuth フロー。

特徴:
- Google Drive 認証とは独立した tokenClient
- アクセストークンのキャッシュ (60秒バッファ)
- CSRF 防止 (state パラメータ)

### `packages/scratch-gui/src/reducers/classroom.js`

**Redux reducer** — セッション情報の永続化。

Actions:
- `OPEN_MODAL` / `CLOSE_MODAL`
- `SET_SESSION` — 参加情報を保存 (localStorage に永続化)
- `CLEAR_SESSION` — セッションクリア
- `SET_SUBMISSION_STATUS` — 提出状況を更新

---

## 関連する upstream 変更

クラス機能のために upstream (Scratch) ファイルに加えた変更:

| ファイル | 変更内容 | マーカー |
|---------|---------|---------|
| `src/components/menu-bar/menu-bar.jsx` | 「クラス」ボタン追加 | `Smalruby: Classroom` |
| `src/containers/gui.jsx` | `classcode` URL パラメータでの自動参加 | `Smalruby: Classroom auto-join` |

---

## インフラ操作

### CDK コマンド

```bash
# 依存関係インストール
docker compose run --rm -w /app/infra/smalruby-classroom infra npm install

# テンプレート確認
docker compose run --rm -w /app/infra/smalruby-classroom infra npx cdk synth

# 差分確認
docker compose run --rm -w /app/infra/smalruby-classroom infra npx cdk diff

# デプロイ
docker compose run --rm -w /app/infra/smalruby-classroom infra npx cdk deploy
```

### ステージ切り替え

```bash
cd infra/smalruby-classroom

# staging
rm .env && ln -s .env.stg .env

# production
rm .env && ln -s .env.prod .env
```
