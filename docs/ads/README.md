# Google 検索広告を出すかの検討の材料

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために用意したもの

## 概要

検索で先生に見つけてもらう土台（`docs/seo/`）と、smalruby.jp の LP の計測（`cta_click`）がそろったので、
その上に Google 検索広告を足すかを決めるための材料をまとめる。

- **AI が用意するもの**: 狙う語・広告の文（日本語と英語）・飛び先の LP と計測の形・費用と効果の見込み・NPO の広告の助成（Google Ad Grants）の条件。
- **人間が決めるもの**: 出すか・どの道で出すか（Ad Grants / 有料 / 出さない）・予算・設定。決めたら、この README の「決めたこと」に書く。
- 広告は**先生（smalruby.jp のペルソナ P2）**に向ける。生徒・保護者には向けない（子ども向けの広告にしない）。

## おすすめ

**Google Ad Grants（NPO 向けの無料の検索広告）を申し込み、smalruby.jp の `/teachers/` へ飛ばす**のをおすすめする。

- NPO 法人 Ruby プログラミング少年団は、日本で Google for Nonprofits の対象になる法人の種類（特定非営利活動法人）にあたる。
- 費用は 0 円で、月に 10,000 米ドル分まで出せる。ただし、狙う語の検索の数が少ないので、実際に使えるのはその一部になる見込み（下の「費用と効果の見込み」）。
- 運用の決まり（クリック率 5% など）を守る手間はかかる。守れなければ止まるだけで、お金はかからない。
- Ad Grants が通らない・決まりを守れないときは、**有料で月 1 万円ほどを 3 か月だけ試す**か、**出さずに SEO だけを続ける**。

| 案 | 費用 | 手間 | 向いているとき |
|---|---|---|---|
| A. Ad Grants（おすすめ） | 0 円 | 申し込み・月 1 回の見直し・決まりを守る | NPO の確認が通る。毎月の SEO の振り返りと一緒に見直せる |
| B. 有料で小さく試す | 月 1 万円 × 3 か月（目安） | 月 1 回の見直し | Ad Grants が通らない。数か月の数で、続けるかを決めたい |
| C. 出さない | 0 円 | なし | SEO だけで足りる。広告の手間をほかに回したい |

## Google Ad Grants の条件

2026-12 に調べた内容。公式のページ（`support.google.com/grants`・`support.google.com/nonprofits`）は、コンテナから開けなかったので、
**申し込む前に人間が公式のページで確かめる**（変わっていることがある）。

### 申し込める団体（日本）

- 特定非営利活動法人（NPO 法人）・社会福祉法人・公益社団法人と公益財団法人・非営利型の一般社団法人。
- Google for Nonprofits に登録し、非営利の団体であることの確認を受ける。日本の確認は、以前の TechSoup Japan から
  **Goodstack** に移ったと書く記事が多い（2025 年の終わりごろから）。どちらで確かめるかは、申し込みの画面で見る。
- 政府の機関・病院・学校そのもの（大学を含む）は対象にならない。
- 団体のウェブサイトが要る。自分のドメインで、HTTPS で、中身がある（広告だけのページではない）こと。
  **smalruby.jp を団体のサイトとして登録する**（法人情報・公告がある）。

### 運用の決まり（守らないと止まる）

| 決まり | 中身 | Smalruby での扱い |
|---|---|---|
| クリック率 | アカウント全体で、毎月 5% 以上。2 か月続けて下回ると止まる（作って 90 日は見ない） | 狙う語を先生の具体的な語（「技術科 プログラミング 指導案」など）に絞る。表示が多くクリックの少ない語は止める |
| 語 | 1 語だけの語は使えない（団体の名前・製品の名前などは除く）。広すぎる語（「プログラミング」「無料」）も使えない。品質スコアが 1・2 の語は止める | 2 語以上の語にする。「スモウルビー」「Smalruby」は製品の名前として使う |
| 作り | 1 つのキャンペーンに広告グループを 2 つ以上、広告グループに広告を 2 つ以上。サイトリンクを 2 つ以上 | 下の「キャンペーンの形」 |
| コンバージョン | コンバージョンの計測が要る。意味のある行動（教材を開く・相談を送る）を数え、毎月 1 件以上 | `cta_click` を GA4 のキーイベントにして Google 広告に取りこむ（下の「計測」） |
| 入札 | コンバージョンをもとにした自動の入札（「コンバージョン数の最大化」など）。手動の入札では 1 クリック 2 米ドルまで | 「コンバージョン数の最大化」にする |
| 地域 | 団体が活動している地域に絞る | 日本語のキャンペーンは日本、英語のキャンペーンは英語圏 |
| 広告の形 | 検索の広告（文字）だけ。商品を売る広告は出せない | 無料の教材とエディターの紹介だけ |
| 続ける | 毎月ログインして見直す。年に 1 回のアンケートに答える | 毎月の SEO の振り返り（「SEO の月次」の Issue）で、一緒に広告の数を見る |

## 狙う語

`docs/seo/README.md` の表（smalruby.app）と、smalruby.jp の `_docs/seo.md` の先生向けの語から選んだ。
広告では、**授業の準備をしている先生が打つ、2 語以上の具体的な語**だけにする（クリック率 5% を守るため）。

### 日本語（キャンペーン「先生・日本」）

| 広告グループ | 語（フレーズ一致） | 飛び先 |
|---|---|---|
| 1. 中学校 技術科 | 技術科 プログラミング 指導案、技術科 D(2) 双方向性のあるコンテンツ、技術科 D(3) 計測・制御 プログラミング、中学校 技術 プログラミング 教材、技術科 プログラミング ソフト | `https://smalruby.jp/teachers/` |
| 2. 高校 情報I | 情報I プログラミング 授業、共通テスト用プログラム表記 練習、DNCL 授業、情報I プログラミング 教材 無料 | `https://smalruby.jp/teachers/` |
| 3. 小学校 | 小学校 プログラミング 授業 指導案、小学校 プログラミング ワークシート、小学校 プログラミング はじめて 授業 | `https://smalruby.jp/teachers/` |
| 4. 名前 | スモウルビー、Smalruby、スモウルビー 授業、スモウルビー 教材、スモウルビー 導入 | `https://smalruby.jp/teachers/` |
| 5. 学校で導入 | プログラミング ソフト 学校 導入、Chromebook プログラミング 設定、プログラミング 通信 複数 PC | `https://smalruby.jp/teachers/` |

- 除外する語（キャンペーンの除外キーワード）: 「求人」「教室」「スクール」「料金」「資格」「ゲーム 無料 ダウンロード」。
  先生ではない人（子ども向けの教室を探す保護者・仕事を探す人）を外し、クリック率を保つ。
- 「スモウルビー」の検索の 1 番目は、もとから smalruby.app（SEO の前提）。名前の広告グループは、広告を出すとクリックが smalruby.jp に
  流れるので、**smalruby.app の自然の検索より上に広告が出ても困らないか**を人間が決める（下の「人間が決めること」）。
  AI のおすすめは「名前の広告グループは止めておき、ほかの 4 つで始める」。
- 「Scratch」を含む語は使わない。Scratch は Scratch Foundation の商標で、宣伝に使うことを許していない（`docs/github-presence/README.md`）。

### 英語（キャンペーン「Teachers・英語圏」）

英語の LP（`/en/`・#3730）ができてから出す。できるまでは飛び先を仮の URL（`https://smalruby.jp/en/`）で書いておく。

| 広告グループ | 語（フレーズ一致） | 飛び先 |
|---|---|---|
| 1. Blocks to text | block to text programming, block based to text coding, teach ruby programming, ruby for students | `https://smalruby.jp/en/`（仮） |
| 2. Lesson plans | free programming lesson plans, coding lesson plans middle school, free coding curriculum ruby | `https://smalruby.jp/en/`（仮） |
| 3. Name | smalruby, smalruby editor, smalruby ruby | `https://smalruby.jp/en/`（仮） |

- 英語の教材はまだ少ない。英語の LP が「Ruby とブロックの両方・オープンソース・日本の学校での使われ方」に答える形になってから出す
  （smalruby.jp の `_docs/personas.md` の P4）。それまでは英語のキャンペーンを作らない。
- 「for kids」を含む語・文は使わない。保護者と子どもが打つ語で、先生に向ける方針（上の「概要」）とクリック率 5% の決まりに合わない。

## 広告の文

レスポンシブ検索広告（見出しを 3〜15 個、説明文を 2〜4 個登録し、Google が組み合わせる）。
長さの上限は、見出しが半角 30 字（全角 15 字）、説明文が半角 90 字（全角 45 字）。下の文は上限に収まる。

### 日本語

見出し:

1. 無料の授業用プログラミング教材
2. ブロックから Ruby へ進める
3. 技術科 D(2)・D(3) の教材
4. 情報I・DNCL の練習にも
5. ワークシート・評価規準つき
6. Chromebook ですぐ使える
7. インストール不要・無料
8. NPO が作る教育用ソフト
9. スモウルビー｜先生向け

説明文:

1. 標準課題のワークシート・先生用の記入例・評価規準を無料で配っています。
2. ブロックと Ruby を行き来できる、ブラウザで動く無料のプログラミング環境です。
3. 学校で使うための設定（フィルタリング・Google Workspace）も案内します。
4. 島根の NPO 法人が開発。授業・研修のご相談も受け付けています。

### 英語

見出し:

1. Free School Coding Lessons
2. From Blocks to Ruby Code
3. Free Ruby Coding for Schools
4. Open-Source & Browser-Based
5. Lesson Plans and Worksheets
6. Made by a Japanese Nonprofit

説明文:

1. Smalruby lets students move between blocks and Ruby code. Free, in the browser.
2. Free worksheets and lesson plans used in Japanese middle and high schools.
3. Open-source, no install. Works on Chromebooks. Built by a nonprofit in Japan.

- どの文にも「Scratch」を入れない（上の商標の理由）。
- 「日本一」「必ず」など、確かめられない言い方をしない。

### サイトリンク（2 つ以上が必須）

| 文 | 飛び先 |
|---|---|
| 標準課題（無料の教材） | `https://smalruby.app/assignments/` |
| 学校で導入する準備 | `https://smalruby.app/school/` |
| 授業・研修の相談 | `https://smalruby.jp/teachers/`（相談のフォームの節） |
| スモウルビーを使う | `https://smalruby.app/` |

- Ad Grants では、広告の飛び先は登録したサイトのドメイン（smalruby.jp）にそろえるのが決まり。サイトリンクに smalruby.app を使えるかは
  **申し込みのときに人間が確かめる**。使えないときは、サイトリンクも `smalruby.jp/teachers/` の中の節（`#assignments` など）にする。

## 飛び先の LP と計測

### 飛び先

- 日本語: **`https://smalruby.jp/teachers/`**（公開済み）。先生の「教材はどこ・導入は簡単か・信頼できるか・相談できるか」に 1 ページで答える。
  広告の URL には `utm_source=google&utm_medium=cpc&utm_campaign=teachers_ja` を付ける（GA4 で自然の検索と分ける）。
- 英語: `https://smalruby.jp/en/`（仮。英語の LP の URL が決まったらこの表を直す）。`utm_campaign=teachers_en`。

### 計測

smalruby.jp の計測は GTM（`GTM-NSWL8QGH`）→ GA4（smalruby.jp のプロパティ）。`data-ga` の付いたリンクを押すと `cta_click`（パラメータ `cta`）が送られる
（smalruby.jp の `_docs/pages.md` の「計測」）。広告のための新しいイベントは足さない。

| コンバージョン（GA4 のキーイベント） | GA4 の条件 | 意味 |
|---|---|---|
| `teachers_assignments_click` | `cta_click` で `cta` = `teachers_assignments` | 標準課題を開いた（主） |
| `teachers_school_setup_click` | `cta_click` で `cta` = `teachers_school_setup` | 導入の準備を開いた |
| `consult_form_click` | `cta_click` で `cta` = `consult_form` | 相談のフォームを開いた |

- GA4 の「イベントを作成」で、上の条件から新しいイベントを作り、キーイベントにする。Google 広告と GA4 をつなぎ、キーイベントを
  Google 広告のコンバージョンとして取りこむ。
- 主のコンバージョンは `teachers_assignments_click`。ページを見ただけ（`page_view`）はコンバージョンにしない（Ad Grants の「意味のある行動」にあたらない）。
- 個人を特定する値は送らない（`cta` は決めた名前だけ）。

## 費用と効果の見込み

**仮の見込み**。検索の数とクリックの単価は、Google 広告のキーワード プランナー（ログインが要る）で人間が確かめ、この表を置きかえる。

前提（仮）:

- 日本語の先生向けの語は、どれも月の検索が数十〜数百回の小さい語。5 つの広告グループで、月の表示は 2,000〜8,000 回ほど。
- クリック率は、具体的な語に絞って 5〜10%。
- 教材を開く（`teachers_assignments_click`）のは、来た人の 20〜30%（`/teachers/` のいちばん目立つリンクのため）。

| 案 | 月の費用 | 月のクリック（来た先生） | 月の教材を開いた数 |
|---|---|---|---|
| A. Ad Grants | 0 円（使えるのは月 10,000 米ドルのうち数百ドルほどの見込み） | 100〜800 | 20〜240 |
| B. 有料（月 1 万円） | 1 万円（1 クリック 30〜150 円と仮定） | 70〜330 | 15〜100 |
| C. 出さない | 0 円 | 0（SEO の分だけ） | — |

- 比べる相手: いまの自然の検索から `/teachers/` と標準課題に来る数（GA4・Search Console）。毎月の「SEO の月次」の Issue で、広告の分と並べて見る。
- 3 か月で決める: 教材を開いた数が月 20 を下回る、またはクリック率 5% を保てないときは、語と文を直すか、広告をやめる。

## 出すときの設定の手順（人間）

人間が Google のアカウントでログインして行う。AI は、この README の語・文・URL を用意し、設定のあとに数の見方を手伝う。

### A. Ad Grants

1. Google for Nonprofits（`https://www.google.com/nonprofits/`）に、法人の Google アカウントで申し込む。法人の種類・法人番号・代表者を入れ、
   非営利の確認（Goodstack など、画面で示されるもの）を受ける（数日〜数週間）。
2. 通ったら、Google for Nonprofits の画面から Ad Grants を有効にし、Ad Grants 用の Google 広告のアカウントを作る（ふつうのアカウントとは別）。
   団体のサイトに `https://smalruby.jp/` を入れる。
3. GA4（smalruby.jp）で、上の「計測」の 3 つのイベントを作ってキーイベントにする。Google 広告と GA4 をつなぎ、キーイベントを取りこむ。
4. キャンペーン「先生・日本」を作る: 検索のみ・地域は日本・言語は日本語・入札は「コンバージョン数の最大化」・予算は 1 日 329 米ドル（Ad Grants の 1 日の上限。月 10,000 米ドルを日割りした値）。
5. 上の「狙う語」の広告グループ（名前の広告グループは、人間が出すと決めたときだけ）・除外する語・「広告の文」・サイトリンクを入れる。
   決まりのとおり、広告グループごとにレスポンシブ検索広告を 2 つ作る（上の見出しと説明文から、そのグループの語に近いものを選び、
   2 つの広告で見出しの組み合わせを変える）。
   広告の URL に utm のパラメータを付ける。
6. 公開し、1 週間後にクリック率・品質スコア・コンバージョンを見る。品質スコアが 1・2 の語は止める。
7. 英語の LP ができたら、キャンペーン「Teachers・英語圏」を同じ形で足す（地域は米国・英国・カナダ・オーストラリアなど、言語は英語）。
8. 済んだら、この README の「決めたこと」に日付と設定の要点を書く。

### B. 有料で小さく試す

1. ふつうの Google 広告のアカウントを作り、支払いの方法を入れる（法人の支払い）。
2. A の 3〜5 と同じ形で作る。予算は 1 日 330 円（月 1 万円）、入札は「クリック数の最大化」で始め、コンバージョンが月 15 件ほど集まったら「コンバージョン数の最大化」に替える。
3. 3 か月で、上の「3 か月で決める」で続けるかを決める。

## 人間が決めること

| # | 決めること | AI のおすすめ |
|---|---|---|
| 1 | 出すか・どの道で出すか（A / B / C） | A（Ad Grants）。通らなければ C（SEO だけ）で、B は数を見てから |
| 2 | 予算（B のとき） | 月 1 万円 × 3 か月 |
| 3 | 名前（「スモウルビー」）の広告グループを出すか | 出さない（自然の検索で smalruby.app が 1 番目なので、広告で smalruby.jp に流さない） |
| 4 | 英語のキャンペーンをいつ出すか | 英語の LP ができてから |
| 5 | 広告の運用を毎月の「SEO の月次」に入れるか | 入れる（同じ GA4・Search Console を見るので） |

## 決めたこと

（人間が決めたら、日付と中身を書く）

## 参考

- `docs/seo/README.md` — 検索に載せるページと狙う語
- `docs/personas/README.md` — エディターの利用者の像（技術の先生）
- smalruby.jp の `_docs/personas.md`・`_docs/pages.md`・`_docs/seo.md`（`smalruby/smalruby.github.com`）
- Google Ad Grants のヘルプ（`https://support.google.com/grants/`）・Google for Nonprofits の利用資格（`https://support.google.com/nonprofits/answer/3215869`）
