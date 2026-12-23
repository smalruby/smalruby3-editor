# Google フォームをリポジトリで管理する

> **🆕 Smalruby 独自** — upstream に存在しない、Smalruby のために新規追加された仕組み

利用者とのやり取りに使う Google フォーム（いまは右上の「?」メニューの「フィードバックを送信」）の**中身をリポジトリのファイルで持ち**、
**AI が変えて、人間が PR でレビューしてから、人間がフォームに当てる**ための仕組み。

- 中身の正: `tools/forms/definitions/<name>.json`（1 つのフォームに 1 ファイル）
- 当てる道具: `tools/forms/apps-script/`（Google Apps Script。`clasp` でホストから送る）
- 検査: `tools/forms/bin/forms-build`（定義の形を確かめ、Apps Script 用の `definitions.gen.js` を作る）。
  テストは `node --test tools/forms/test/definition.test.mjs`（CI の `npm run test:ci-scripts` で走る）

## 誰が何をするか

| 段 | する人・場所 | すること |
|---|---|---|
| 1. 変える | AI（コンテナでもホストでもよい） | `definitions/<name>.json` を直して PR を出す。フォームには触らない |
| 2. レビュー | 人間 | PR で文面と設定を読む。マージする |
| 3. 写しで確かめる | 人間（ホスト） | `forms-build` → `clasp push` → Apps Script のエディタで `applyToTest_<name>` を実行 → 写しのフォームを開いて見る |
| 4. 本番に当てる | 人間（ホスト） | `applyToProd_<name>` を実行。写しで同じ中身が通っていなければ、止まる |
| 5. 結果を読む | AI | 写しのフォームと同じフォルダの `forms-apply-<name>-<test\|prod>.json` を Google Drive から読み、報告する |

**フォームを編集する権限は、ホストと Google にだけ置く。** フォームの持ち主のアカウントは回答（利用者のメールアドレス）を読めるので、
コンテナ・autopilot には clasp のログイン（`~/.clasprc.json`）もフォームの ID も渡さない。
フォームの ID は `tools/forms/apps-script/config.js`（gitignore）にだけ書く。定義ファイルに入れると検査が落ちる。

## ホストでの手順（人間）

初回だけ:

```bash
cd path/to/smalruby3-editor-host/tools/forms/apps-script
cp config.example.js config.js          # 本番と写しのフォームの ID（編集の URL の /d/<id>/edit）を書く
npx -y @google/clasp@3.4.1 login        # 一度だけ。ホストの ~/.clasprc.json に入る
npx -y @google/clasp@3.4.1 create --type standalone --title smalruby-forms   # .clasp.json ができる
# create が appsscript.json を上書きしたら、git checkout -- appsscript.json で戻す
```

当てるたび:

```bash
cd path/to/smalruby3-editor-host
git pull -q origin develop
tools/forms/bin/forms-build             # 定義を検査して definitions.gen.js を作る
cd tools/forms/apps-script && npx -y @google/clasp@3.4.1 push
npx -y @google/clasp@3.4.1 open-script   # エディタで applyToTest_<name> を選んで実行
```

- `applyToTest_<name>`: 写しのフォームに当てる。結果を写しと同じフォルダの `forms-apply-<name>-test.json` に書く。途中で例外が起きたときも、`error` に書く。
  問題が無ければ、その中身の digest を Apps Script のスクリプト プロパティ `tested:<name>` に覚える。
- 写しのフォームを開き、文面・選択肢・メールの欄を見る。よければ `applyToProd_<name>` を実行する。
- `exportForms`: 本番と写しのいまの中身を `forms-export-<name>.json` に書く（定義と同じ形）。フォームを画面で直したあと、定義に写すときに使う。
- `makeTestCopy`: 本番のフォームの写しを作り直す。新しい写しの ID がログに出るので、`config.js` に書く。
  写しは質問の id を引き継ぐので、同じ定義が当たる。

## 定義ファイルの形

```json
{
  "name": "feedback",
  "about": "何のフォームか（フォームには出ない）",
  "title": "フォームの題",
  "description": "フォームの説明（改行は \\n）",
  "confirmationMessage": "送信後の文",
  "emailCollectionType": "DO_NOT_COLLECT",
  "items": [
    { "key": "kind", "id": 193574675, "entry": "366340186", "type": "MULTIPLE_CHOICE",
      "title": "お問い合わせの種類", "helpText": "", "required": true,
      "choices": ["ご不明な点", "不具合報告"], "other": false }
  ]
}
```

| 項目 | 意味 |
|---|---|
| `name` | ファイル名と同じ。Apps Script の関数名（`applyToTest_<name>`）と `config.js` の鍵にも使う |
| `emailCollectionType` | `DO_NOT_COLLECT`・`VERIFIED`（Google のログインが要る）・`RESPONDER_INPUT`（回答者が入力する） |
| `items[].key` | 定義の中での名前（フォームには出ない） |
| `items[].id` | フォームの質問の id。**あれば、その質問を直す**。無ければ新しく足す（足した id は結果の JSON の `created` に出るので、定義に書き足す） |
| `items[].entry` | 事前入力の URL の `entry.<n>`。当てたあとに変わっていたら、結果を失敗にする |
| `items[].type` | `MULTIPLE_CHOICE`・`CHECKBOX`・`LIST`・`TEXT`・`PARAGRAPH_TEXT`・`PAGE_BREAK`・`SECTION_HEADER` |
| `items[].choices` / `other` | 選択肢と、自由記入の「その他」。`other` はふつう `false`（下の「分かっている制約」） |
| `items[].goTo`（選択肢の質問） | 選んだ答えで進むセクション。`{"<選択肢>": "<PAGE_BREAK の key>"}`。`CONTINUE`（次のセクション）・`SUBMIT`（送信）も書ける。書いていない選択肢は `CONTINUE`。`MULTIPLE_CHOICE` と `LIST` だけ |
| `items[].goTo`（`PAGE_BREAK`） | その**前のセクションの終わり**から進む先（`SUBMIT` など）。分岐で別の道に入った人に、後ろのセクションを見せないために使う |
| `items[].validation` | `TEXT` の入力の検査。いまは `EMAIL`（メールアドレスの形）だけ |

- 定義の順番が、フォームの質問の順番になる。
- **定義に無い質問がフォームにあると、何も変えずに止まる**。質問を消すと回答の列が消えるので、自動では消さない。
  消すときは、人間がフォームの画面で消してから、定義からも外す。

## 分かっている制約（試しで確かめたこと）

- **自由記入の「その他」があると、選択肢からセクションへの分岐を付けられない**（`Invalid data updating form.`）。
  分岐を付けたあとに「その他」を戻すのも失敗する。そのため「その他」は、ふつうの選択肢として持つ。道具は選択肢を入れる前に「その他」を外す。
- **事前入力の entry の番号は、文面・選択肢・必須・説明を変えても変わらない**（質問の id が同じなら同じ）。
  エディタは `packages/scratch-gui/src/lib/feedback-form.js` で「お問い合わせの種類」「お問い合わせの内容」と選択肢「機能要望」を
  事前入力している。テストがこの 2 つの entry と選択肢が定義にあることを確かめる。
- **送信後の文（`confirmationMessage`）は、Forms の REST API では変えられない**。Apps Script（`FormApp`）では変えられるので、Apps Script で当てる。
- `setEmailCollectionType` は使える（`RESPONDER_INPUT` にできることを写しで確かめた）。
- フォームの画面で直したものは、次に定義を当てると上書きされる。画面で直したら、`exportForms` で取り出して定義に写す。
- **メールを「回答者の入力」（`RESPONDER_INPUT`）で集めると、メールの欄は必須になり、外せない**（写しで確かめた）。
  「確認済み」（`VERIFIED`）は Google のログインが要る。どちらも、学校のアカウントの生徒や、Google のアカウントの無い子どもが送れない。
  そのため「フィードバックを送信」は、メールを集めず（`DO_NOT_COLLECT`）、ふつうの記述の質問（`validation: "EMAIL"`）で聞く。
  任意にするか必須にするかは、分岐で分けたセクションごとに決める（学校の相談だけ必須）。
- 定義に `id` の無い質問は、フォームに**同じ種類・同じ題の質問**があればそれを直し、無ければ新しく作る
  （途中で止まった実行のあとに当て直しても、二重に作らない）。新しく作った質問は、**写しと本番で id が別になる**。本番に当てたあと、
  `forms-apply-<name>-prod.json` の `created` の id を定義に書き足し、`makeTestCopy` で写しを作り直す
  （古い写しには、定義に無い質問が残るので、次に当てようとすると止まる）。

## 回答の扱い

- 「フィードバックを送信」の回答は、つながったスプレッドシートから `/feedback` スキル（`.claude/skills/feedback/SKILL.md`）で
  smalruby3-editor の GitHub Discussions の Feedback に転記する（`docs/discussions/README.md`）。転記はメールアドレスを伏せる。
- 「学校での導入・設定の相談（公開しません）」は転記しない。人間がメールで返す。
- 回答のスプレッドシートは、ホストと Google だけで扱う（利用者のメールアドレスを含む）。
