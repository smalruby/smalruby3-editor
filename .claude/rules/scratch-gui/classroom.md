---
paths:
  - "packages/scratch-gui/src/components/classroom-modal/**"
  - "packages/scratch-gui/src/containers/classroom-modal.jsx"
  - "packages/scratch-gui/src/lib/classroom-api.js"
  - "packages/scratch-gui/src/lib/google-classroom-auth.js"
  - "packages/scratch-gui/src/reducers/classroom.js"
---

# Classroom Feature (scratch-gui)

クラス機能（Classroom）は、先生がクラスを作成し、生徒が参加コードで参加して作品を提出する機能。

> **先生の画面を作る・直す・レビューするときは [`classroom-ui.md`](classroom-ui.md) の UI 規約（R1〜R6・お手本は Google Classroom）に従う。**

## 変える前に、授業のストーリーを通す

クラス機能の画面・振る舞いを変える前と、確かめるときに、`docs/classroom/stories/` の関係するストーリーを読み、番号の付いた行と
受け入れ基準が、変えたあとも全部できるかを確かめる（人間・セッションの AI・autopilot の worker・レビューのどれも同じ）。

- できなくなる行があれば、作らずに人間に相談する。レビューで見つけたら **[Must]**。
- どのストーリーにも入らない新しい機能は、先に人間とストーリーを書く。
- ストーリーは人間と合意した内容なので、実装に合わせて書きかえない。

## ドキュメント

クラス機能の仕様は `docs/classroom/` 以下のドキュメントに詳しく記載されている:

| ドキュメント | 参照すべき場面 |
|-------------|-------------|
| `docs/classroom/README.md` | 概要・クイックスタート |
| `docs/classroom/architecture.md` | API ルート、データモデル、認証フローの確認 |
| `docs/classroom/stories/` | **授業のストーリーと受け入れ基準**（変える前と確かめるとき） |
| `docs/classroom/user-stories.md` | ユーザーフローの理解 |
| `docs/classroom/screens/` | **画面カタログ**（画面ごとに 1 ファイル。画像・ふるまい・data-testid）。移した画面はここが正 |
| `docs/classroom/ui-ux.md` | まだ移していない画面のスクリーンショット・UI パーツ・文言・操作 |
| `docs/classroom/cost-estimate.md` | AWS/GCP 費用 |
| `docs/classroom/source-code.md` | ファイル・関数の一覧 |
| `docs/classroom/testing.md` | まだ移していない画面の **data-testid の一覧**（Playwright テストで参照）、テスト実行方法 |

## 主要ファイル

| ファイル | 役割 |
|---------|------|
| `src/containers/classroom-modal.jsx` | コンテナ: 状態管理、API 呼び出し、フェーズ遷移 |
| `src/components/classroom-modal/classroom-modal.jsx` | コンポーネント: 13 フェーズの UI 描画 |
| `src/components/classroom-modal/classroom-modal.css` | スタイル |
| `src/lib/classroom-api.js` | API クライアント (20 メソッド、リトライ付き) |
| `src/lib/google-classroom-auth.js` | Google Classroom OAuth (access token 取得) |
| `src/reducers/classroom.js` | Redux: セッション永続化 (localStorage) |

## 機能フラグ

- 環境変数 `CLASSROOM_API_ENDPOINT` が設定されていれば常に有効（`ClassroomAPI.isConfigured()`。`?features=classroom` は不要）
- `?classcode=XXXXXX` で参加コード入力をスキップして自動参加

## UI フェーズ

13 フェーズの詳細は `docs/classroom/ui-ux.md` を参照。各フェーズのルートには `data-testid` が付与されている（一覧は `docs/classroom/testing.md`）。

## Playwright テスト

画面カタログ（`docs/classroom/screens/README.md` の表）にある画面は、見た目・操作・`data-testid` がその画面のファイル 1 つにある。画面を変えたら、そのファイルだけを直す。
まだ移していない画面は、見た目・操作が `docs/classroom/ui-ux.md`、`data-testid` が `docs/classroom/testing.md` にある。どの画面も、同じことを 2 か所に書かない。

テスト用 URL:
```
http://localhost:8601?no_beforeunload=1
```
