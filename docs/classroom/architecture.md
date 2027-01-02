# システム構成

## 全体アーキテクチャ

```mermaid
graph TB
    subgraph Browser["ブラウザ (Smalruby Editor)"]
        GUI["scratch-gui<br/>React / Redux"]
        API_CLIENT["classroom-api.js<br/>API クライアント"]
        TEACHER_AUTH["teacher-auth.js<br/>認証抽象化 (Google / Microsoft)"]
        GC_AUTH["google-classroom-auth.js<br/>Google Classroom OAuth"]
    end

    subgraph AWS["AWS (ap-northeast-1)"]
        APIGW["API Gateway HTTP API"]
        LAMBDA["Lambda (Node.js 24)"]
        DDB_C["DynamoDB<br/>Classrooms"]
        DDB_M["DynamoDB<br/>ClassroomMemberships"]
        DDB_S["DynamoDB<br/>ClassroomSubmissions<br/>（ほかの表は「AWS サービス」）"]
        S3["S3<br/>提出ファイル"]
    end

    subgraph GCP["Google Cloud Platform"]
        GAUTH["Google OAuth 2.0<br/>(ID Token 検証)"]
        GC_API["Google Classroom API"]
    end

    subgraph Azure["Microsoft Azure"]
        MSAUTH["Microsoft Identity Platform<br/>(ID Token 検証)"]
    end

    GUI --> API_CLIENT
    GUI --> TEACHER_AUTH
    GUI --> GC_AUTH
    API_CLIENT -->|"HTTPS"| APIGW
    TEACHER_AUTH -->|"Google ログイン"| GAUTH
    TEACHER_AUTH -->|"Microsoft ログイン"| MSAUTH
    GC_AUTH -->|"OAuth 同意"| GAUTH
    APIGW --> LAMBDA
    LAMBDA --> DDB_C
    LAMBDA --> DDB_M
    LAMBDA --> DDB_S
    LAMBDA -->|"Presigned URL 生成"| S3
    LAMBDA -->|"Google ID Token 検証"| GAUTH
    LAMBDA -->|"Microsoft ID Token 検証 (JWKS)"| MSAUTH
    LAMBDA -->|"コース取得 / 課題投稿"| GC_API
    Browser -->|"Presigned URL で直接アップロード"| S3
```

## 認証フロー

```mermaid
sequenceDiagram
    participant T as 先生 (ブラウザ)
    participant S as 生徒 (ブラウザ)
    participant API as Lambda
    participant G as Google OAuth
    participant MS as Microsoft Identity
    participant DB as DynamoDB

    Note over T,G: 先生の認証 (Google or Microsoft)
    alt Google ログイン
        T->>G: Google ログイン
        G-->>T: ID Token (iss: accounts.google.com)
    else Microsoft ログイン
        T->>MS: MSAL popup ログイン
        MS-->>T: ID Token (iss: login.microsoftonline.com)
    end
    T->>API: Authorization: Bearer {idToken}
    API->>API: iss クレームで Google / Microsoft を自動判別
    alt Google
        API->>G: verifyIdToken(idToken)
        G-->>API: { sub: "teacher-google-id" }
    else Microsoft
        API->>MS: JWKS で JWT 検証
        MS-->>API: { oid: "teacher-microsoft-id" }
    end
    API->>DB: teacherSub で操作

    Note over S,DB: 生徒の認証 (Session Token)
    S->>API: POST /classrooms/join {joinCode, seatNumber}
    API->>DB: 席番号チェック & メンバー登録
    DB-->>API: OK
    API-->>S: {sessionToken: "uuid-..."}
    S->>API: Authorization: Bearer {sessionToken}
    API->>DB: sessionToken-index で検索
    DB-->>API: メンバー情報

    Note over T,MS: サイレント再認証 (トークン期限切れ時)
    T->>T: 30秒ごとの自動リフレッシュで 401 検出
    alt Google
        T->>G: google.accounts.id.prompt({auto_select: true})
        G-->>T: 新しい ID Token (サイレント)
    else Microsoft
        T->>MS: acquireTokenSilent({forceRefresh: true})
        MS-->>T: 新しい ID Token (サイレント)
    end
    T->>API: 新トークンで再試行
    Note over T: 再認証失敗時は Alert バナーを表示
```

### 先生セッション管理

| 項目 | 内容 |
|------|------|
| 認証方式 | Google ID Token (JWT) または Microsoft ID Token (JWT) |
| 有効期限 | 1時間（Google / Microsoft 共通） |
| サイレント再認証 | Google: `auto_select: true`（FedCM 10分制限あり）、Microsoft: `acquireTokenSilent({ forceRefresh: true })` |
| 再認証失敗時 | Alert バナー「ログインが切れました。」+ 「ログインしなおす」ボタン（先生のログイン画面に戻る）。生徒向けの「参加しなおす」は出さない |
| 自動リフレッシュ | 30秒ごとにメンバー情報を更新（`refreshMembersOnly`、詳細パネルの状態は保持） |

### Google サインイン UI の置き場所

ログインは GIS が描画する「Google でログイン」ボタンだけで行い、One Tap（自動の画面）は使わない。
ログイン画面を開くとすぐにボタンを描画し（`use_fedcm_for_button: true`。Chrome では FedCM のボタン方式、
ほかのブラウザではポップアップ）、自前のボタンは GIS が読みこめるまでの代わりにする。
Chrome は一度閉じられた One Tap をしばらく出さなくなり、それをページに知らせないので、
One Tap に頼ると 1 回目のクリックが何も起こさない。Google のボタンを押したときは必ず開く。

このボタンは **モーダル内のスロット**
（`components/google-sign-in-slot/`、教師ログイン画面と不具合報告モーダルに配置）へ
描画する。React の外（`document.body` 直下の固定オーバーレイ）に描画すると、
ログインを中断してもカードが画面中央に残り、ログインを開始するたびに増えていく。

- 進行中のログインは常に 1 つだけ（`loginWithGoogle` は開始時に前回を中止する）。
- スロットのアンマウント（モーダルを閉じる / フェーズ移動）、ログイン完了・失敗の
  いずれでも `cancelGoogleLogin()` が走り、ボタン削除・GIS の `cancel()`・Promise の
  settle をまとめて行う。Microsoft を選んでも Google のボタンは残す（Microsoft を
  やめたあとも Google を選べるように）。
- サイレント再認証は One Tap の `auto_select` を使う。FedCM 必須化で機能しなくなる
  `isNotDisplayed()` / `isSkippedMoment()` / `isDisplayMoment()` は使わず
  （`use_fedcm_for_prompt: true`）、dismiss とタイムアウトだけで失敗を判定する。

### 生徒セッション管理

| 項目 | 内容 |
|------|------|
| 認証方式 | Session Token (UUID)、DynamoDB に保存 |
| 有効期限 | 365日（stg は 1日）。verify-session ごとに TTL を延長 |
| セッション期限切れ時 | Alert バナー + 「参加しなおす」ボタンで参加コード入力画面に戻る |

## AWS サービス

| サービス | リソース名 | 用途 |
|---------|-----------|------|
| **API Gateway** | `ClassroomApi-{stage}` | HTTP API エンドポイント |
| **Lambda** | `ClassroomHandler-{stage}` | ビジネスロジック (Node.js 24, 1024MB, 30秒) |
| **Lambda** | `ClassroomArchiver-{stage}` | DynamoDB Streams の REMOVE を S3 へスナップショット（下記「削除スナップショットと長期保持」） |
| **DynamoDB** | `Classrooms-{stage}` | 課題（1 授業）情報（Streams: OLD_IMAGE） |
| **DynamoDB** | `ClassroomMemberships-{stage}` | メンバー (生徒) 情報（Streams: OLD_IMAGE） |
| **DynamoDB** | `ClassroomSubmissions-{stage}` | 提出情報（Streams: OLD_IMAGE） |
| **DynamoDB** | `ClassroomGroups-{stage}` | クラス（学級）情報（Streams: OLD_IMAGE） |
| **DynamoDB** | `ClassroomLessonProgress-{stage}` | レッスンの進み具合（席 × 課題で 1 件・TTL は課題を写す・Streams: OLD_IMAGE） |
| **DynamoDB** | `ClassroomKickRequests-{stage}` | 退室依頼（TTL 1 時間） |
| **DynamoDB** | `ClassroomCoTeacherIndex-{stage}` | 共同の先生からの逆引き（下記「共同管理」） |
| **DynamoDB** | `SharedAssignments-{stage}` | みんなの課題（TTL なし・prod RETAIN + PITR） |
| **DynamoDB** | `SharedAssignmentReports-{stage}` | みんなの課題の通報（TTL 90日） |
| **DynamoDB** | `ClassroomNotifications-{stage}` | お知らせ（EPIC #1111。TTL は書き手の admin スタックが付与・既定 180 日） |
| **DynamoDB** | `ClassroomPlayShares-{stage}` | 作品をスマホで見せる、短い時間だけの共有の記録（TTL つき・Streams なし。下記「作品をスマホで見せる」） |
| **S3** | `smalruby-shared-assignments-{stage}` | 共有課題のスナップショット（lifecycle なし = 永続・prod RETAIN） |
| **S3** | `smalruby-classroom-submissions-{stage}` | 提出ファイル (.sb3, サムネイル, スクリーンショット) + `ddb-archive/` スナップショット + `play/`（スマホで見せる作品・1 日）。lifecycle = `ARCHIVE_RETENTION_DAYS`（既定 455 日） |
| **Route53** | A レコード | カスタムドメイン |
| **ACM** | SSL 証明書 | HTTPS |
| **CloudWatch Logs** | `/aws/lambda/ClassroomHandler-{stage}` / `/aws/lambda/ClassroomArchiver-{stage}` | ログ (stg: 1週間, prod: 1ヶ月) |

### カスタムドメイン

| Stage | ドメイン |
|-------|---------|
| stg | `stg.classroom.api.smalruby.app` |
| prod | `classroom.api.smalruby.app` |

## GCP サービス

| サービス | 用途 |
|---------|------|
| **Google OAuth 2.0** | 先生のログイン (ID Token 発行・検証) |
| **Google Classroom API** | コース一覧取得、生徒数取得、課題投稿（単元のトピックの一覧・作成を含む） |

### Google Classroom API スコープ

| スコープ | 用途 |
|---------|------|
| `classroom.courses.readonly` | コース一覧の取得 |
| `classroom.rosters.readonly` | 生徒名簿の取得 (人数カウントのみ) |
| `classroom.coursework.students` | 課題の作成・投稿 |
| `classroom.topics` | 単元のトピックへの投稿（コースのトピックの一覧・作成）。非機密のスコープ。先生が許可していなければ、トピックなしで投稿する |

## API ルート

### 先生用 (Google ID Token 認証)

| Method | Path | 説明 |
|--------|------|------|
| `POST` | `/classrooms` | 課題作成。任意の `meshGroupLimit`（`6` / `0`・Issue #1255）でメッシュのグループの人数の上限を設定する（`0` = 制限なし。送らなくても `6` を必ず保存する。それ以外の値は 400）。レスポンスに `meshGroupLimit` を含む。任意の `standardSource`（下記「作るもとにした標準課題」・Issue #3035）を保存する（送らない・`null` なら保存しない。形の誤りは 400）。レスポンスに `standardSource`（無ければ `null`）を含む。任意の `lessonDateUndecided: true`（授業日が未定・下記「課題の `topic` / `sortDate`」・Issue #3481）を保存する（送らない・`false` なら保存しない。boolean でない値は 400）。未定でも `sortDate` は消さない（送らなければ作成時刻）。レスポンスに `lessonDateUndecided`（boolean）を含む |
| `GET` | `/classrooms` | 課題一覧（既定は active のみ。`?includeArchived=1` でアーカイブ済みも返す。各要素に `status` と `meshGroupLimit`（未設定は `0` = 制限なし）、`archivedAt`（アーカイブした日時。active は `null`、日時を持たない古いアーカイブ済み課題は `updatedAt`）を含む。任意の `unreturnedCount` = 返却していない提出の数。下の「返却していない提出の数」参照）。各要素に `standardSource`（無ければ `null`）と `lessonDateUndecided`（属性の無い課題は `false`）を含む。各要素に `taught`（授業をしたか。下の「授業をしたか（`taught`）」）を含む |
| `GET` | `/classrooms/{id}` | 課題詳細。無い・アーカイブ済み・**管理していない課題は、どれも同じ 404**（401 はログインが切れたときだけ。ほかの口は、管理していない課題に 401 を返す）（`archivedAt`（active なので常に `null`）と `meshGroupLimit` を含む。未設定は `0` = 制限なし。`standardSource`（無ければ `null`）と `lessonDateUndecided`（属性の無い課題は `false`）も含む） |
| `PATCH` | `/classrooms/{id}` | 課題更新。`{status: 'active'}` でアーカイブ済み課題の復元も行う。任意の `meshGroupLimit`（`6` / `0`）を受け付ける（送らなければ保存済みの値を変えない。それ以外の値は 400）。レスポンスに `meshGroupLimit` と `archivedAt` を含む。archived にすると `archivedAt` を記録し、active に戻すと消す。任意の `lessonDateUndecided`（boolean・Issue #3481）: `true` で授業日を未定にし、`sortDate`（授業日）か `false` を送ると未定を外す（両方を送ったときは `true` が勝つ）。boolean でない値は 400。レスポンスに `lessonDateUndecided` を含む |
| `POST` | `/classrooms/{id}/today-lesson` | 今日の課題にする（先生の画面は `use-today-assignment.js` から、配信の前に呼ぶ）。本文なし。1 回の呼び出しで、その課題をクラスの「今日の課題」（`todayAssignmentId`・📌）にし、授業日（`sortDate`）を**今日（日本時間）**の 0 時にして授業日が未定（`lessonDateUndecided`）を外す。もう今日の授業日（未定でない）なら `sortDate` はそのまま。応答は `{classroomId, groupId, todayAssignmentId, sortDate, lessonDateUndecided: false, previousSortDate, previousLessonDateUndecided}`（`previous*` は変える前の授業日。画面が「12/15 → 今日」を出すため）。クラスの所有者・共同管理者だけ（クラスの 📌 も書くので、📌 の口と同じ。課題だけの共同管理者や、クラスの共同管理者から外れた課題の持ち主を含め、ほかは 401）。無い・非 active・TTL 切れの課題は 404、クラスに属さない課題は 400。課題を書いてからクラスの 📌 を書く（途中で落ちても 📌 だけが付くことはない）。📌 の口（`PATCH /classroom-groups/{groupId}` の `todayAssignmentId`）と授業日の口（`PATCH /classrooms/{id}`）はそのまま使える。**同じ日（日本時間）に別の課題へ決め直したら**、前に決めた課題の授業日を決める前に戻し、応答に `restored: {classroomId, sortDate, lessonDateUndecided}` を足す。生徒がもう参加した・決めたあとに先生が授業日を変えた・参加者を数えられないときは戻さない（`restored` も無い） |
| `DELETE` | `/classrooms/{id}` | 課題削除 (アーカイブ)。`archivedAt` を記録する。soft-delete でメンバー・提出メタ・S3 は保持され、PATCH で復元可能。生徒の遮断は status ガード（join / lookup / verify-session / 提出がすべて非 active を拒否） |
| `GET` | `/classrooms/{id}/co-teachers` | 共同管理者一覧 (`{ownerSub, coTeacherEmails}`) |
| `POST` | `/classrooms/{id}/co-teachers` | 共同管理者を email で招待 (`{email}`)。冪等・最大10・email 形式検証 |
| `DELETE` | `/classrooms/{id}/co-teachers/{email}` | 共同管理者を解除 |
| `GET` | `/classrooms/{id}/members` | メンバー一覧 (kicked 行は除外)。各メンバーに任意の `aiUsage`（ルビティーの上限と今日の回数。下記）と `movedAt`（一覧から別の課題へ移った前の課題の行なら移った時刻、ほかは `null`。GUI は着席に数えない） |
| `DELETE` | `/classrooms/{id}/members/{memberId}` | メンバー削除 = ソフト kick (1h tombstone を残し、`kicked: true` をマーク)。verify-session が 410 reason='kicked' を返せるようにするための仕様。席が別の生徒に使われても 410 を返せるよう、kick marker の行も書く（下記）。lookup の takenSeats も即座に空く |
| `GET` | `/classrooms/{id}/kick-requests` | 退室リクエスト一覧 (Issue #692) |
| `POST` | `/classrooms/{id}/kick-requests/{requestId}/approve` | 承認 = `handleDeleteMember` (= kick) + その依頼の削除。依頼のあとに席に着いた生徒がいれば退室させず、依頼だけを消す（待つ間に別の理由で席が空くことがあるため）。同じ番号で待っているほかの端末の依頼は残る |
| `DELETE` | `/classrooms/{id}/kick-requests/{requestId}` | 却下 = リクエストのみ削除、メンバーは残る |
| `GET` | `/kick-requests/pending` | 先生に見える課題（`GET /classrooms` と同じ範囲）をまたいだ未処理の退室依頼。`?since=<ISO>` でそれ以降に作られた依頼だけ。各要素は `requestId, classroomId, className, assignmentName, groupId, seatNumber, reason, occupantName, createdAt`、ほかに `activeAssignmentCount`。下の「退室依頼の先生への通知」参照 |
| `GET` | `/classrooms/{id}/submissions` | 提出一覧 (ダウンロード URL 付き)。各提出に `projectNameWritten`（生徒が名前を自分で書いたか。`true` / `false`、印の無い古い提出は `null`）、`screenshotLabels`（スプライト名の配列。無い古い提出は `null`）と `hiddenFromPeers`（既定 false・Issue #1239）、`resubmitRequested`（返却済みのときだけ true になりうる）、`previousTeacherComment`（出し直す前のコメント。無ければ `null`）を含む（[返却と出し直し](#返却と出し直し)） |
| `PATCH` | `/classrooms/{id}/submissions/{subId}` | 提出の返却・コメント。任意の `hiddenFromPeers`（boolean・Issue #1239）で、その提出を他者参照で「他の生徒に見せない」に切り替える。任意の `resubmitRequested`（boolean）で「直して、もう一度出してもらう」の印を付ける（`status: 'returned'` と一緒か、もう返却済みの提出だけ。ほかは 400。`status: 'returned'` を印なしで送ると `false`）。生徒が出し直して提出が無くなっていたら、何も書かずに 409 `{reason: 'submissionReplaced'}`（[返却と出し直し](#返却と出し直し)） |
| `PUT` | `/classrooms/{id}/assignment` | 課題コンテンツの設定・更新（ページ + スターター。画像/スターターの Presigned upload URL を返す。空 body で削除）。任意の `startFromPrevious`（boolean・Issue #1202）で「前回の提出物から始めさせる」を設定する（GUI はもう送らない。送らなければ保存済みの値を変えない。課題コンテンツを空にしても設定は残る）。任意の `peerView`（`none` / `always` / `afterSubmit`・Issue #1239）で他者参照を設定する（扱いは `startFromPrevious` と同じ）。レスポンスに `startFromPrevious` と `peerView` を含む。任意の `lesson`（下記「レッスンの設定」・EPIC #1592）でレッスンを紐付ける（送らなければ保存済みの値を変えない・`null` で外す・課題コンテンツを空にしても残る。不正な値は 400）。レスポンスに `lesson`（無ければ `null`）を含む。任意の `standardSource`（下記「作るもとにした標準課題」・Issue #3035）も `lesson` と同じ扱い（送らなければ保存済みの値を変えない・`null` で外す・課題コンテンツを空にしても残る・形の誤りは 400）。レスポンスに `standardSource`（無ければ `null`）を含む |
| `PATCH` | `/classrooms/{id}/assignment/lesson-scoring` | レッスンの点（`lesson.scoring`）だけを更新する。本文は `{scoring}`（形と検証は下記「レッスンの設定」の `scoring` と同じ・`null` で既定の「点の設定なし」に戻す・`scoring` を送らない本文は 400）。書くのは `lesson.scoring` と課題の `updatedAt` だけで、ページ・画像・開始プロジェクト・`lesson` のほかの項目・課題の設定には触らない（`PUT /assignment` と違い、参照されなくなった画像・スターターの後片付けもしない。採点の画面が保存の直前に読んだ `pages` を送り返さずに済む）。認可は `PUT /assignment` と同じ（所有者か共同管理者・ほかは 401、無い・非 active は 404）。`lesson` の無い課題は 400（読んだあとで `lesson` が外されたときも条件付き更新で 400）。レスポンスは `{lesson}`（更新後の設定） |
| `POST` | `/classroom-groups` | クラス（学級）の作成（name, year, 任意で studentCount / googleClassroomCourseId） |
| `GET` | `/classroom-groups` | 自分のクラス一覧（active + archived、共同管理分は role=co-teacher で合流）。各要素に生成AI・ルビティーの設定 `genai` / `rubytee`（下記「クラス単位の AI 設定」。未設定は両方無効）を含む。作品をスマホで見せる設定 `playShare: {enabled}`、`todayAssignmentId`（先生が決めた「今日の課題」。無ければ `null`）も含む |
| `PATCH` | `/classroom-groups/{groupId}` | クラスのリネーム・年度変更・人数・GC 紐づけ・共同管理者・アーカイブ/復帰・生成AI / ルビティーの設定（`genai` / `rubytee`。送った項目だけ保存済みの値に重ねる部分更新。条件を満たさない値は 400）。任意の `playShare: {enabled}`（boolean でなければ 400。下記「作品をスマホで見せる」）。任意の `todayAssignmentId`（そのクラスのアクティブな課題の `classroomId` か `null`。ほかは 400）（[クラスの課題を選ぶ](#クラスの課題を選ぶ設計epic-2704)） |
| `POST` | `/classroom-groups/migrate` | v1→v2 冪等 bulk migration（未所属課題のクラス自動作成・割当 + フィールド引き上げ） |
| `PATCH` | `/classroom-groups/{groupId}/topics` | トピックの add / remove / rename（rename・remove は課題へ一括追従） |
| `GET` | `/classroom-groups/{groupId}/presence` | ［いまの様子］。クラスのアクティブな課題（直近に触れた 50 件まで）の参加の行から、席番号ごとに `lastActiveAt` が 1 時間以内でいちばん新しい課題 `{seats: [{seatNumber, classroomId, lastActiveAt}]}`。ニックネームは返さない。`movedAt` のある行（移った前の課題の行）は数えない。クラスの所有者と共同管理者だけ（[クラスの課題を選ぶ](#クラスの課題を選ぶ設計epic-2704)） |
| `POST` | `/classrooms/{id}/duplicate` | 課題（1 授業）の複製。課題コンテンツの S3 オブジェクトもコピー。`groupId` / `className` / `assignmentName` を上書き可。メンバー・提出は複製しない。課題の採点は基準（`rubric`）だけをコピーする（`grades` と `confirmedAt` はコピーしない）。`meshGroupLimit` は元の保存値をそのまま写し（未設定なら未設定のまま）、レスポンスにも含む。`standardSource` も写し、レスポンスに含む（無ければ `null`）。`lessonDateUndecided` は写さず（複製した課題は今日の授業日）、レスポンスは `false`（みんなの課題の取り込みも同じ） |
| `GET` | `/classrooms/{id}/lesson-progress` | レッスンの進み具合（EPIC #1592）。`{lesson, progress: [{memberId, seatNumber, challenges, current, readiness, updatedAt}]}` を席番号順に返す（`lesson` は課題の設定・無ければ `null`。TTL 切れの行と、いま別の生徒が座っている席の前の人の行は除く）。**`challenges` には今の `lesson.challengeIds` に無い ID も含まれる**（サーバーは課題の設定を変える前の記録も残す）ので、できた数・完了の条件・得点は `lesson.challengeIds` で絞って数えること。`current.review: true`（おさらい）と `readiness`（じゅんびチェックの結果・無ければ `null`）は表示のためのもので、できた数・完了の条件・得点には使わない。形は下記「ClassroomLessonProgress テーブル」 |
| `POST` | `/classrooms/{id}/evaluate` | AI 評価支援。静的解析結果（シグナル + 擬似コード）を Anthropic API にリレーする。`mode` は `grade`（S/A/B/C 案 + 根拠 + needsReview）/ `comment`（生徒向けポジティブコメント下書き）/ `describe`（課題の説明の案）/ `rubric`（S/A/B/C の基準の文）/ `fairness`（評価がずれていそうなところの質問）。入出力は下記「AI 評価支援（evaluate）」。1リクエスト最大10提出（API GW の30秒制限対策、クライアントがチャンク分割）。先生ごとにレート制限（既定 60回/時）と日次上限（全モードをまとめて数える）。成功した応答には `quota`（下記）も付く |
| `GET` | `/teacher/evaluation-quota` | 自分（先生）の今日の AI 評価の使用量 `{quota: {used, limit, resetsAt}}`。数を読むだけで増やさない（まだ使っていない日は `used: 0`） |
| `GET` | `/classrooms/{id}/grading` | 課題の採点（下記「課題の採点（grading）」）。`{grading}`、無ければ `{grading: null}`。認可は `PUT /assignment` と同じ（所有者か共同管理者・ほかは 401）。アーカイブ済みの課題も読める（無い課題は 404） |
| `PUT` | `/classrooms/{id}/grading` | 課題の採点の保存。本文の `rubric` / `grades` / `confirmedAt` のうち**送ったキーだけ**を置きかえる（どれも無い本文は 400）。レスポンスは `{grading}`（保存後）。認可は `PUT /assignment` と同じ。active な課題だけ（ほかは 404） |
| `GET` | `/notifications` | お知らせ一覧（EPIC #1111）。自分宛て（自分の sub と、共同の先生として自分のメールに届いた分を合わせたもの）の直近 50 件 + `unreadCount` を返す。書き込みは admin スタックのみ（単一ライター）。全員へのお知らせのうち、いま出しているものを別の項目 `broadcasts` に新しい順で返す（読めなかったときは `null`。`unreadCount` には数えない。形は下記「全員へのお知らせ」）。もう管理していない課題のお知らせは除く。管理しているかを読めなかったときは `notifications` と `unreadCount` が `null`（下記「管理できなくなった課題のお知らせ」） |
| `POST` | `/notifications/mark-read` | お知らせ既読化。`{notificationIds?}` — 省略時は一覧窓（直近 50 件から、もう管理していない課題の分を除いたもの）の未読を全既読化（パネルの「すべて既読にする」）。このとき管理しているかを読めなければ、何も既読にせず 500 を返す |
| `POST` | `/notifications/broadcasts/mark` | 全員へのお知らせに、自分の「読んだ」「閉じた」の印を付ける。`{notificationIds, read?: true, dismissed?: true}`（id は 1〜50 件。`read` と `dismissed` は片方か両方で、`true` だけ。ほかは 400）。いま出しているお知らせの id だけに付け、ほかの id は飛ばす。レスポンスは `{updated}`（印を付けた件数） |

### みんなの課題 (共有課題ライブラリ・先生 ID Token 認証)

全国の先生が課題（説明ページ + スターター + 補足資料 URL）を共有・再利用する機能（EPIC #1066。設計の正典は spike #1067）。

| Method | Path | 説明 |
|--------|------|------|
| `POST` | `/shared-assignments` | 課題を共有。`visibility`（省略時 `public`）で公開範囲を選ぶ。`public`=みんなの課題カタログ（CC BY 4.0 同意・属性・著者名 必須）。`limited`=合言葉限定公開（#1109。同意・属性・著者名は任意で、参加コード同型の合言葉を発行）。スターター 50MB 上限・10件/日制限 |
| `GET` | `/shared-assignments` | カタログ一覧（新着順・`schoolLevel`/`subject`/`grade`/`tag` で絞り込み・`cursor` ページネーション・`mine=1` で自分の投稿一覧）。**公開カタログは限定公開を除外**。`mine=1` は自分の合言葉を含む |
| `GET` | `/shared-assignments/{id}` | 詳細（ページ・画像/スターターの presigned URL・投稿者表示名。authorSub は返さない）。**限定公開は sharedId を知っていても非著者には 404**（合言葉ルックアップ経由でのみアクセス） |
| `POST` | `/shared-assignments/lookup` | 合言葉プレビュー（#1109）。`{passcode}` → summary（**sharedId は返さない**） |
| `POST` | `/shared-assignments/import-by-passcode` | 合言葉で取り込み（#1109）。`{passcode, groupId, assignmentName?}` → 自分のクラスに課題として取り込み。sharedId を露出しない内輪取り込み |
| `POST` | `/shared-assignments/{id}/import` | 自分のクラス（groupId）に課題として取り込み（**全体公開のみ**。限定公開は import-by-passcode を使う）。S3 逆コピー + reuseCount 増分 |
| `PATCH` | `/shared-assignments/{id}` | 更新（投稿者本人のみ。メタデータ + `classroomId` 指定で内容の再スナップショット=上書き）。**`visibility` を `limited`→`public` に広げる時は CC BY 同意・属性・著者名を必須化** |
| `DELETE` | `/shared-assignments/{id}` | 取り下げ = `status: 'unlisted'`（物理削除しない。本人のみ） |
| `POST` | `/shared-assignments/{id}/report` | 通報（理由必須・20件/日制限。reporterSub は内部保持のみ） |

- **公開範囲（#1109）**: 項目は `visibility`（`public`/`limited`）を持つ。#1109 以前の項目は属性を持たず `public` とみなす（後方互換）。`limited` は `passcode`（合言葉）を持ち、公開カタログには出ない。「限定公開（合言葉・内輪）→ Admin が把握 → 推薦 → 全体公開」パイプラインの土台
- **Admin 推薦（#1110）**: 項目は `recommendedAt` / `recommendedBy`（admin email）を持ちうる。書き込みは admin API（`POST/DELETE /admin/shared-assignments/{id}/recommend`）のみ。先生側 API には boolean の `recommended` だけを投影（`recommendedBy` は内部情報）。推薦時は著者へお知らせ（#1111・type `shared_recommended`・`link.kind='shared-mine'`）が飛ぶ
- データ: `SharedAssignments{suffix}`（**TTL なし・prod は RETAIN + PITR**。GSI: `status-createdAt-index` / `authorSub-createdAt-index` / `passcode-index`（合言葉ルックアップ・#1109））、`SharedAssignmentReports{suffix}`（TTL 90日）
- ファイル: 専用バケット `smalruby-shared-assignments{suffix}`（**lifecycle なし = 永続**、`shared/{sharedId}/` プレフィックス）。課題側の保存期限と完全に分離
- 共有/取り込みの実体は既存 duplicate と同じ S3 サーバー側コピー（クロスバケット）
- **レッスンの設定（EPIC #1592）**: 共有すると課題の `lesson` を項目の `lesson` に写し（内容の再スナップショットでも写す。元の課題に無ければ消す）、取り込むと新しい課題に載る（取り込みのレスポンスにも `hasLesson`）。詳細は `lesson`（無ければ `null`）、一覧・詳細の summary は `hasLesson` を返す。ページもスターターも無いレッスンだけの課題も共有できる（何も無い課題はいままでどおり 400）
- **作るもとにした標準課題（Issue #3035）**: 共有すると課題の `standardSource` を項目に写し（内容の再スナップショットでも写す。元の課題に無ければ消す）、取り込むと新しい課題に載る。詳細と取り込みのレスポンスは `standardSource`（無ければ `null`）を返す

### 生徒用 (認証不要 / Session Token)

| Method | Path | 認証 | 説明 |
|--------|------|------|------|
| `POST` | `/classrooms/lookup` | 不要 | 参加コードで課題を検索。課題が属するクラス（学級）の `groupId`（クラスに属さない課題・クラスが見つからない課題は `null`。同じ学級の別の課題で前回の番号を引くため）、`playShare: {enabled}`（作品をスマホで見せてよいか。設定の無いクラス・クラスに属さない課題は `false`）、`meshGroupLimit`（`6` / `0` = 制限なし。未設定の課題は `0`・Issue #1255）と、課題が属するクラスの `genai: {enabled, service, url}` / `rubytee: {enabled}`（`confirmed` は含めない。設定の無いクラス・クラスに属さない課題は両方無効）を含む |
| `POST` | `/classrooms/lookup/kick-request` | 不要 | 「使用中の席」を空けてもらう依頼を先生に送信 (Issue #692) |
| `DELETE` | `/classrooms/lookup/kick-request` | 不要 | 待っている生徒が自分の依頼を取り消す。body `{joinCode, requestId}`。`requestId` は依頼した端末だけが知る。もう無い依頼でも 204。残すと、先生が承認して使用中の端末を退室させてしまう |
| `POST` | `/classrooms/join` | 不要 | 課題に参加 (→ sessionToken 取得)。`meshGroupLimit` / `genai` / `rubytee` / `playShare`（lookup と同じ）を含む。任意の `classSeatId`（UUID の形。クラスに属する課題でだけ使い、形がちがえば新しく作る。使用中の席は取れない）を受け付け、応答に `classSeatId`（クラスに属さない課題は `null`）を足す。応答の `startedBefore`（boolean）は、この参加の前からその席で取り組んでいたか: 参加で上書きした前の行（kick の tombstone）が同じ `classSeatId` を持っていた、またはその席に確定した提出（アップロード中・TTL が切れたものを除く）があれば `true`、初めての参加は `false`。提出を読めなくても参加は止めず `false`。GUI はこれをセッションの `startedBefore` に入れ、ストリームの札を「前回のつづき」にする（[クラスの課題を選ぶ](#クラスの課題を選ぶ設計epic-2704)） |
| `POST` | `/classrooms/verify-session` | Session Token | セッション検証 + 提出状況取得。kick された生徒には 410 + `{reason: 'kicked', joinCode, className, seatNumber, cause}` を返す（`cause` は `teacher` / `seat-request`。`seat-request` は、別の端末で待つ生徒のために席を空けたとき）。課題が非 active（アーカイブ/期限切れ）なら 401。`meshGroupLimit` / `genai` / `rubytee` / `playShare`（lookup と同じ。参加後に先生が変えた値もここで届く）を含む。`todayAssignmentId`（クラスの「今日の課題」。もうアクティブでなければ `null`）を含む。`joinCode`（いまの課題の参加コード。無ければ `null`・Issue #3882）を含む。`submission`（無ければ `null`）は `{status, submittedAt, teacherComment, resubmitRequested, previousTeacherComment}`。確認のたびにいまの値を返すので、先生が参加コードを作り直しても古くならない。課題を移ったあとのセッションでも、GUI が「出席番号がちがう」から番号選びに戻れるようにするため（参加コードは授業でクラス全員に配るもので、410 の応答もすでに返している） |
| `POST` | `/classrooms/{id}/submissions` | Session Token | 提出 (Presigned URL 取得)。課題が非 active・TTL 切れ（まだ消えていない）なら 404。任意の `screenshotLabels`（各ブロック画像のスプライト名の配列・`screenshotCount` 以下・各100文字以内・Issue #1239）を保存する。任意の `projectNameWritten`（boolean。作品の名前を生徒が自分で書いたか。真偽値でなければ 400）を保存する。送らない古い画面の提出には印を書かない。任意の `confirm: true` で「アップロードのあとで確定する」提出にする（下の「提出の流れ」。レスポンスに `status: 'uploading'` が付く）。`confirm` が無ければ、作った時点で「提出済み」になり前の提出を消す（古い GUI） |
| `POST` | `/classrooms/{id}/submissions/{subId}/complete` | Session Token | 提出の確定（`confirm: true` で作った提出）。S3 に `project.sb3` があれば `submitted` にして `{submissionId, projectName, status, submittedAt}` を返し、同じ席の前の提出（記録とファイル）を消す。無ければ 409 で、記録は `uploading` のまま。確定済みの提出はそのまま 200。自分の席の提出でなければ・無ければ 404、パスの課題とセッションの課題が違えば 401、課題が非 active・TTL 切れ（まだ消えていない）なら 404 |
| `DELETE` | `/classrooms/{id}/members/me` | Session Token | 自主退出 |
| `GET` | `/classrooms/{id}/assignment` | Session Token または 先生 ID Token | 課題コンテンツ取得（ページ + 画像/スターターのダウンロード URL）。`startFromPrevious`（未設定は false）と `peerView`（未設定は `none`）も返す（`assignment: null` のときも）。lookup / join / verify-session は `hasAssignment` フラグを返す。`lesson`（レッスンの設定・無ければ `null`）も返す（ページもスターターも無いレッスンだけの課題でも返す）。課題一覧・課題詳細・複製（duplicate）とみんなの課題の取り込みのレスポンスは `hasLesson` を返す。**先生 ID Token のときだけ** `standardSource`（無ければ `null`）も返す（Session Token の生徒には項目ごと返さない） |
| `GET` | `/classrooms/{id}/continuable-submissions` | Session Token | 続きに使える提出物（Issue #1201）。`{current, previous, startFromPrevious}` を返す（`startFromPrevious` は課題の設定・Issue #1202。GUI は読まない）。`current` = この課題での自分の席の提出物、`previous` = 同じクラスのこの課題より前に作られた課題（最大3回分遡る）での同じ席番号の提出物。各要素は `{classroomId, assignmentName, projectName, projectNameWritten, submittedAt, projectUrl}`（`projectUrl` は project.sb3 の Presigned GET URL。`projectNameWritten` は生徒が名前を自分で書いたかで、印の無い古い提出は `null`）か `null`。TTL 切れの提出物・課題、project.sb3 の無い記録は返さない。パスの課題とセッションの課題が違えば 401、課題が非 active なら 404 |
| `PUT` | `/classrooms/{id}/lesson-progress` | Session Token | レッスンの進み具合を送る（EPIC #1592）。その席・その課題の 1 件をまとめて送る: `{challenges?: {<challengeId>: {completedAt, before?}}, current?: {challengeId, openedAt, review?} \| null, readiness?: {checkedAt, missing: [<challengeId>]} \| null}`。サーバーはマージする — 課題の対象外のチャレンジは捨てる・保存済みの「できた」は消さず、時刻も `before` も変えない（あとから来た記録で上書きしない）・`current` は送ったときだけ変える（`null` で外す。対象外のチャレンジは無視。ただし `review: true`（課題の外のチャレンジをおさらいしている）なら対象外でも `review: true` を付けて保つ。対象のチャレンジには `review` を付けない。対象外のチャレンジの「できた」は `review` でも捨てる）・`readiness`（コースのじゅんびチェックの結果。`missing` はまだできていない基本のチャレンジの ID・20 件まで・重複不可）は送ったときだけ変える（`null` で外す。課題の対象かどうかは見ない）・未来の日時は今に丸める。どちらも任意で、送らない古い画面は今までどおり。変わらない送信は書き込まない（はじめてでも中身が空なら行を作らない。`{}` を送ると今の記録を返し、まだ無ければ空の記録 `{challenges: {}, current: null, readiness: null, updatedAt: null}` を返す）。席に別の生徒が座ったあと（kick・退出のあと別の人が参加）は、前の人の行に重ねずに作り直す。レスポンスはマージ後の 1 件（`GET` の `progress` の要素と同じ形）。ID の形の違い・日時でない値・101 件以上は 400。席ごとに 1 分 20 回まで（超えると 400）。レッスンの無い課題は 400、非 active・TTL 切れは 404、パスの課題とセッションの課題が違えば 401。同じ席の同時送信は `version` で楽観ロックし、読み直して最大 3 回試す（だめなら 409） |
| `GET` | `/classrooms/{id}/class-assignments` | Session Token | 同じクラスのアクティブな課題の一覧 `{groupId, className, classYear, topics, todayAssignmentId, assignments: [{classroomId, name, topic, sortDate, lessonDateUndecided, status, taught, standardSource}], currentExpired}`。`classYear` はクラスの年度（例: `2026`。年度の無いクラスは `null`。参加の応答の `classYear` と同じ値で、一覧の見出しに使う）。`status` は `todo` / `inProgress` / `submitted` / `returned`（TTL が切れた提出は数えない）。`taught` は授業をしたか（下の「授業をしたか（`taught`）」）。`standardSource` は作るもとにした標準課題の `{id, version}`（無ければ `null`・Issue #3882。GUI が同じ授業日の課題を第何時の順に並べるのに使う）。並びはトピック順・授業日の古い順で、授業日が未定（`lessonDateUndecided: true`）の課題はトピックの中のいちばん下、未定どうしは `sortDate`（作った時刻）の順。参加コード・メンバー・提出の中身は返さない。`currentExpired` は、いまの課題（セッションの課題）の保存期限（TTL）が切れたか。切れていても 200 で期限内の課題を返し、生徒はそこから `switch` で移れる（切れた課題そのものは `assignments` に入らない）。これが効くのは DynamoDB が切れた行を消すまでのあいだ（席の行の TTL も課題の TTL を上限にするので一緒に消え、消えたあとはセッションが無効になって 401）。クラスに属さない課題は `{groupId: null, classYear: null, assignments: [], currentExpired}`、アーカイブした課題は 404（[クラスの課題を選ぶ](#クラスの課題を選ぶ設計epic-2704)） |
| `GET` | `/classrooms/{id}/my-class-submissions` | Session Token | 自分の提出のふりかえり。同じクラスのアクティブな課題（と、アーカイブされたいまの課題）ごとに、**自分の席**（`class-assignments` の自分の状態と同じ読み方）の最新の確定した提出を `{groupId, className, topics, todayAssignmentId, currentExpired, assignments: [{classroomId, name, topic, sortDate, lessonDateUndecided, status, taught, standardSource, hasLesson, submitWork, archived, description, submission}]}` で返す（課題の並びと `status`・`taught`・`standardSource`・`todayAssignmentId`・`currentExpired` は `class-assignments` と同じ）。`hasLesson` はレッスンの課題か、`submitWork` は作品を出す課題か（レッスンの課題は作品も出す設定のときだけ `true`、ほかはいつも `true`）で、「提出のない回」を見分けるために使う。どちらも生徒が `GET /classrooms/{id}/assignment` で読めるもので、レッスンの設定の中身は返さない。`description` は課題の説明で、生徒が課題の画面（`GET /classrooms/{id}/assignment`）で読む**最初の空でないページの文**（前後の空白を除く。ページの文が無い課題は `null`）。ふりかえりの 1 枚に説明の 1 行目を出すために使う。画像・スターターのキーなど、ほかの課題の項目は返さない。`submission` は提出が無ければ `null`、あれば `{submittedAt, projectName, projectNameWritten, thumbnailUrl, screenshotUrls, screenshotLabels, teacherComment, resubmitRequested, previousTeacherComment}`（`projectName` は作品の名前。`projectNameWritten` は生徒が名前を自分で書いたかで、印の無い古い提出は `null`。画面は `true` のときだけ名前を出す・URL は Presigned GET・`screenshotLabels` は無ければ `null`・`teacherComment` は返却した提出のときだけで、ほかは `null`。`resubmitRequested` も返却した提出のときだけ `true` になりうる）。**`.sb3` の URL・ニックネーム・ほかの席の提出は返さない**。TTL が切れた提出は（消えるのを待っていても）無いものとして扱う。いまの課題の TTL が切れていても残りの回を返す（`currentExpired: true`）。いまの課題がアーカイブされていても、残りの回と、その課題の回（`archived: true`。もう提出できない）を返す（`class-assignments` は 404 のまま。ほかのアーカイブした課題は返さない）。クラスに属さない課題は `{groupId: null, assignments: []}`、パスの課題とセッションの課題が違えば 401、課題が無い・削除済みなら 404 |
| `POST` | `/classrooms/{id}/switch` | Session Token | `{toClassroomId}`。同じクラスのアクティブな課題へ同じ席番号・ニックネームで移り、`join` と同じ形の応答（新しい `sessionToken`・`startedBefore`。同じ `classSeatId` の行を使い直したときも `true`）を返す。ほかの生徒が座っていれば 409 `{reason: 'seat-taken', seatNumber}`。別のクラス・非 active・TTL 切れ・無い課題は 404。移る前の課題は TTL が切れていても移れる（期限の切れた課題から先へ進むため）。移る前の行・提出は変えない（[クラスの課題を選ぶ](#クラスの課題を選ぶ設計epic-2704)） |
| `POST` | `/classrooms/{id}/switch/kick-request` | Session Token | `{toClassroomId, reason?}`。移る先の同じ席番号を空けてもらう依頼（`lookup/kick-request` と同じ記録）。`{requestId, classroomId, seatNumber}`（[クラスの課題を選ぶ](#クラスの課題を選ぶ設計epic-2704)） |
| `GET` | `/classrooms/{id}/switch/kick-request/{requestId}?toClassroomId=` | Session Token | 上の依頼の見張り `{seatFree, requestActive}`（[クラスの課題を選ぶ](#クラスの課題を選ぶ設計epic-2704)） |
| `DELETE` | `/classrooms/{id}/switch/kick-request/{requestId}?toClassroomId=` | Session Token | 待つのをやめる（自分の席番号の依頼だけ）。もう無い依頼でも 204 |
| `GET` | `/classrooms/{id}/peer-submissions` | Session Token | 他者参照（Issue #1239）。同じ課題の提出済みクラスメイトを `{peerView, submissions: [{seatNumber, submittedAt, thumbnailUrl, screenshotUrls, screenshotLabels}]}` で席番号順に返す（URL は Presigned GET・`screenshotLabels` は無ければ `null`）。**`.sb3` の URL・ニックネーム・作品名・先生のコメントは返さない**。自分・先生が `hiddenFromPeers` にした提出・TTL 切れは除く。`peerView` が `none` なら 403 `{reason:'peer-view-off'}`、`afterSubmit` で自分が未提出なら 403 `{reason:'not-submitted'}`。パスの課題とセッションの課題が違えば 401、課題が非 active なら 404 |

### 作品をスマホで見せる API

しくみは下記「[作品をスマホで見せる](#作品をスマホで見せるclassroomplayshares-テーブル)」。

| Method | Path | 認証 | 説明 |
|--------|------|------|------|
| `POST` | `/classrooms/{id}/play-share` | Session Token / 先生の ID Token | 出す。`{projectName, size}`（`size` はバイト・10MB まで）→ 201 `{shareId, uploadUrl}`。前に出したものは、この時点で開けなくなる。設定が切なら 403 + `reason: 'playShareDisabled'`、課題が終わっていれば 404 |
| `POST` | `/classrooms/{id}/play-share/{shareId}/complete` | 同上 | 確定。`uploadUrl` に PUT したあとに呼ぶ → `{shareId, code, projectName, expiresAt, meshDomain}`。`shareId` が QR に入れる値、`code` が合言葉、`meshDomain` がスマホとつなぐメッシュのドメイン。ファイルが無ければ 409、出し直した・やめたあとは 404。2 回呼んでも期限は延びない |
| `DELETE` | `/classrooms/{id}/play-share` | 同上 | 自分が見せているものをやめる（無くても 204）。移った先の課題からでもやめられる |
| `POST` | `/play/open`・`/play/code/open` | 不要 | `{id}` か `{code}` で開く → `{projectName, expiresAt}` |
| `POST` | `/play/start`・`/play/code/start` | 不要 | 同じ確かめのあと、`projectUrl`（2 分だけ使える S3 の URL）と `meshDomain`（出した人に返したものと同じ）も返す |

### Google Classroom 連携 (ID Token + Access Token)

| Method | Path | 説明 |
|--------|------|------|
| `GET` | `/classrooms/google-courses` | Google Classroom のコース一覧（名前・セクション・人数・作った日 `creationTime`）。Google は生徒を 1 回に 30 人までしか返さないので、続きを最後まで読んで数える。名簿が読めないコースは人数 0。stg では、`X-Google-Access-Token` に `mock-google:<場面>` を渡すと Google の代わりのモックが答える（`google-classroom-mock.ts`。本番では使わない） |
| `GET` | `/classroom-groups/{groupId}/google-course-access` | **押す先生自身が**紐付け先コースの GC 教師かの判定（`{courseId, status, linkedByEmail, linkedByMe}`。status = `teacher` / `notTeacher` / `notLinked` / `unknown`） |
| `POST` | `/classrooms/google-import` | コースをインポートして課題を作成（`Classrooms` に書き込む） |
| `POST` | `/classrooms/{id}/google-assignment` | Google Classroom に課題を投稿（`{title, link, description?, topicName?}`・すぐに公開）。任意の `topicName`（前後の空白を除いて 100 文字まで。文字列でない・長すぎるときは 400）を送ると、コースのトピックを `courses.topics.list` で探し、同じ名前が無ければ `courses.topics.create` で作って、その中に投稿する。トピックは付随の機能なので、一覧・作成の失敗では投稿を止めない（fail-open）: 403（先生が `classroom.topics` を許可していない）・400（トピックの数の上限）・409（同時の投稿が同じ名前を先に作った）・5xx なら、トピックなしで投稿する。401・404 は投稿でも同じに失敗するので、投稿と同じ `reason` で返す。送らない・空なら、トピックなしで投稿する。成功すると課題に `googleClassroomCourseWorkId`・`googleClassroomAlternateLink`・`googlePostedAt`（投稿した時刻）を残し、`{courseWorkId, alternateLink, googlePostedAt, topicApplied}` を返す（`topicApplied` = トピックの中に入れたか）。先生が課題を読む応答（一覧・詳細）は `googlePostedAt` と `googleClassroomCourseWorkId` を出す。`googlePostedAt` より前に投稿した課題は、時刻が分からないので `googlePostedAt` が `null` で、`googleClassroomCourseWorkId` / `googleClassroomAlternateLink` で投稿済みとわかる。二重の投稿は画面の側で止める。**サーバーでも 1 回だけにする**（下の「配信を 1 回だけにする」）: もう配信した課題には送らずに 200 で前の配信と `alreadyPosted: true` を返す。配信の途中なら 409（`reason: googlePostInProgress`）、できたか分からなければ 502（`reason: googlePostUnknown`） |

#### Google API 失敗時のレスポンス

Google Classroom API の失敗は、Google が返した `error.status` / `error.message` を
そのまま透過し、UI が翻訳するための安定キー `reason` を付けて返す
（詳細は CloudWatch にも `Google Classroom API error` として記録する。アクセストークンは記録しない）。

| Google の HTTP | 返す HTTP | `reason` | 典型的な原因 |
|---|---|---|---|
| 401 | 401 | `googleTokenExpired` | Google のアクセストークンが失効 |
| 403 | 403 | `googlePermissionDenied` | 権限（スコープ）不足 / そのコースの先生ではない |
| 404 | 404 | `googleCourseNotFound` | ひもづけたコースが削除された / そのコースにアクセスできない |
| 404（課題配信時・押した先生が連携者でない） | 404 | `googleNotCourseTeacher` | 押した先生がそのコースの GC 教師ではない（Google は未参加のコースを 404 で隠すため） |
| 404（課題配信時・押した先生が連携者） | 404 | `googleCourseNotFound` | 連携者はそのコースの教師なので、404 はコース消失/到達不能を意味する（「連携し直す」案内にする） |
| 400 | 400 | `googleInvalidRequest` | Google がリクエストを拒否（`FAILED_PRECONDITION` 等を含む） |
| その他 | 502 | `googleApiError` | レート超過・Google 側障害など |

レスポンス本文: `{error, reason, googleStatus?, googleMessage?}`。

#### 配信を 1 回だけにする

Google は、同じ中身を 2 回受けると課題を 2 つ作る（二重を防ぐしくみは無い）。課題ができたのに返事だけが失われることもある。
そこで `postCourseWorkOnce` が、課題の行の `googlePostStartedAt` に始めた時刻を書いてから送る。

- **同時に押しても 1 つ**: 条件つきの書き込みで、35 秒（Lambda の時間切れより長い）のあいだは 1 つだけが進む。
- **返事が無い・5xx**: Google の課題の一覧で、同じリンクの課題を探す。あれば、それを配信できたものとして記録する。
- **一覧も読めない**: `googlePostUnknown` を返す。もう一度押すと、送る前に一覧から探す。
- ふつうの配信では、一覧を読まない（待つ時間を増やさない）。
- 見分けはリンクの URL で行う。リンクの題は、送った題ではなく、Google がそのページの題に置きかえるため。

#### 共有できる先生の判定（GC 教師かどうか）

課題配信は **押した先生自身の Google アクセストークン**で `courseWork` を作成するため、
Google はその先生がそのコースの教師であることを要求する。Smalruby のクラス共同担当は
Smalruby 上の権限であって GC の教師とは別物なので、両者が食い違うと Google 側で失敗する。

**既定はブロック**で、共有できるのは次のどちらかに当てはまる先生だけ:

1. **そのコースを連携した先生**（`googleClassroomLinkedBy`。既存データはクラス作成者
   `teacherSub` にフォールバック）。サーバーが真偽値 `linkedByMe` を返し、クライアントは
   メール文字列を突き合わせない（大小文字・別名でぶれるため）。
   `GET /classroom-groups` も `googleClassroomLinkedByMe` を返す。
2. **GC 教師であることを実際に確認できた先生**。
   `GET /classroom-groups/{groupId}/google-course-access` が `courses/{courseId}/teachers/me` を
   caller のトークンで引き、200 なら `teacher`、404 なら `notTeacher`。401/403/5xx などは
   `unknown`（判定不能）。

既定を「押させて失敗させる」から「ブロック」に反転したのは、**別の Google ワークスペース
（Workspace 契約の無い個人アカウント等）の共同担当は、運用でコースの教師になることが
できない**ため。この先生はそもそも Classroom のトークンを取得できず、判定は常に `unknown`
になる。判定不能を「押させる」側に倒すと、この先生だけが救われないまま残る。

正当な GC 共同教師の救済は**明示的なオプトイン**:
UI のブロック表示に「自分もこの Google Classroom のクラスの先生です（確認する）」を置き、
押されたときだけ同意（`requestClassroomAccessToken()`）→ 上記の判定を実行し、`teacher` なら
共有を解禁する。**自動では同意ポップアップを出さない**方針は維持する（クラスを開いた時点の
判定は、すでに取得済みのトークンがあるときだけ走る）。同意が得られない / `notTeacher` の
ときはエラーバナーを出さず、ブロック表示のまま「確認できませんでした」に差し替える。

連携した先生本人は判定を一切経ずに共有でき、404 になったときの文言も「依頼してください」では
なく `googleCourseNotFound`（連携し直す案内）になる — 依頼先は本人自身だからである。

メールが分からないとき（既存データ等）は「連携した先生」と一般名詞で表示する
（推測で名前を出さない）。**メールドメインの一致は判定条件にしない** — Workspace の設定次第で
外部ドメインの先生もコースの教師になれるため。

クライアントが取得するアクセストークンは `classroom.coursework.students` を含む 3 スコープを要求するが、
Google の同意画面はスコープごとにチェックボックスを出すため**一部だけ許可される**ことがある。
クライアントは `hasGrantedAllScopes` で検証し、不足していれば `prompt: 'consent'` で再要求する。
再要求してもなお不足する場合に加え、**再要求のポップアップがブラウザにブロックされた / 先生が
閉じた・拒否した場合**も `googlePermissionDenied` として扱う（再要求は最初のクリックから時間が
経っているため、ブラウザがポップアップを開かないことがある）。ただし OAuth の state 不一致
（CSRF の疑い）はこの扱いに含めず、そのままエラーにする。

最初の同意（1 回目のログイン）で Google のログインが失敗したときは、エラーの `googleAuthError` に
Google のエラーのコードが入る。クラス管理の画面（`classroom-error-utils.js` の `translateError`）は、
これを `src/lib/google-auth-error.js` で見分け、Google ドライブと同じ知らせの文（`gui.googleAuthError.*`）を出す。

| コード | 画面 |
|---|---|
| `popup_closed`（ポップアップを閉じた）・`access_denied`（許可しなかった） | 何も出さない（先生が自分で選んだため） |
| `admin_policy_enforced` | 先生への案内の画面を出す（管理者に渡す文をコピーできる。`docs/google-drive/README.md` の「学校の管理者に止められたときの案内」） |
| `popup_failed_to_open` | ポップアップを許可してやり直すよう伝える |
| そのほか（`invalid_request` など） | Google アカウントの「サードパーティ製のアプリとサービス」でスモウルビーのアクセスを外してやり直すよう伝える |

## データモデル

### Classrooms テーブル

```mermaid
erDiagram
    Classrooms {
        string classroomId PK "UUID"
        string teacherSub "Google Subject ID (GSI)"
        string joinCode "6文字英数字 (GSI)"
        string className "最大50文字"
        number studentCount "1-50"
        string googleClassroomCourseId "任意"
        string googleClassroomCourseWorkId "Google Classroom に投稿した courseWork の id (任意)。POST google-assignment が成功したら記録する。duplicate・取り込みで写さない"
        string googleClassroomAlternateLink "投稿した courseWork のリンク (任意)。googleClassroomCourseWorkId と一緒に記録する"
        string googlePostedAt "Google Classroom に投稿した時刻 ISO8601 (#3813, 任意)。この属性より前に投稿した課題は持たないので、API は null を返す（id とリンクで投稿済みとわかる）"
        number googlePostStartedAt "Google Classroom への配信を始めた時刻（ミリ秒・任意）。配信の途中か、結果が分からないとき（0）だけある。配信できた・断られたら消す"
        list coTeacherEmails "共同管理者の email 配列 (任意, 最大10)"
        map assignment "課題コンテンツ (任意): {pages: [{text, imageKey?}], starterKey?, updatedAt}"
        boolean startFromPrevious "前回の提出物から始めさせる (#1202, 任意・既定 false)。assignment の外に置くので課題コンテンツが空でも残る。再利用 (duplicate) で引き継ぐ"
        string peerView "他者参照 (#1239, 任意): none / always / afterSubmit。未設定は none。duplicate で引き継ぐ"
        map lesson "レッスンの設定 (EPIC #1592, 任意): 下記「レッスンの設定」。無ければいままでの課題。assignment の外に置く。duplicate・みんなの課題の共有/取り込みで引き継ぐ"
        map standardSource "作るもとにした標準課題 (#3035, 任意): {id, version}。下記「作るもとにした標準課題」。duplicate・みんなの課題の共有/取り込みで引き継ぐ"
        boolean lessonDateUndecided "授業日が未定 (#3481, 任意): true のときだけ保存する。sortDate は並べる鍵として作成時刻を持つ。PATCH で sortDate を送ると消える（lessonDateUndecided: true を一緒に送ったときは残る）。duplicate・取り込みで写さない"
        number meshGroupLimit "出席番号で作るメッシュのグループの人数の上限 (#1255, 任意): 6 / 0 (= 制限なし)。未設定 (#1255 より前の課題) は制限なしとして 0 を返す。新しく作る課題 (作成・Google Classroom 取り込み・みんなの課題の取り込み) は常に 6 を保存。duplicate は元の保存値をそのまま写す"
        string recommendedForSharingAt "共有推奨 (#1106, 任意)。書き込みは admin API のみ。先生側 API には boolean recommendedForSharing を投影"
        string recommendedForSharingBy "推奨した admin の email (内部用・先生側 API では返さない)"
        string groupId "所属するクラス（学級）(任意, GSI)"
        string status "active / archived"
        string archivedAt "アーカイブした日時 ISO8601 (任意)。DELETE / PATCH {status:'archived'} で記録し、復元 (PATCH {status:'active'}) で消す。既にアーカイブ済みの課題を再度 archived にしても元の日時を保つ。この属性より前にアーカイブした課題は持たないため、API は updatedAt で代用して返す。そうした課題の updatedAt を進める書き込み（編集・再アーカイブ・トピック名の変更など）では、先にその値を archivedAt として固定する"
        string createdAt "ISO8601"
        string updatedAt "ISO8601"
        number ttl "Unix timestamp"
    }
```

**GSI:**
- `joinCode-index` — 参加コードでの検索
- `teacherSub-index` — 先生の課題一覧（owner 分）
- `groupId-index` — クラスに属する課題の一覧

### 共同管理（co-teacher）

1 つの課題を作成者（`teacherSub`）に加えて複数の先生で共同管理できる（クラス（学級）単位の共同管理は後述の `ClassroomGroups` 側で行う）。

- 招待は **email** で行い `coTeacherEmails: string[]`（正規化: 小文字）に保持する。ログイン前の相手も指定でき、Google / Microsoft の混在も可。
- 先生トークン検証 (`verifyTeacherIdToken`) は `{sub, email}` を返す。Google は `email_verified` のときのみ email を採用、Microsoft は `xms_edov`（メールの確認済みの印）が真のときのみ `email` を採用する。採用できるメールが無い先生は、自分の課題・クラスは使えるが、共同の先生としては照合されない。
- 所有権判定は `canManageClassroom(classroom, identity)` = 「`teacherSub === sub` または `coTeacherEmails` に自分の email が含まれる」。全ての先生向け操作で使用。co-teacher は owner と**完全同等**（課題削除・共同管理者の追加/解除も可）。
- 作成者は `teacherSub` で管理され `coTeacherEmails` には含めないため、co-teacher API から作成者を外すことはできない（管理者ゼロを防止）。
- `GET /classrooms` は次の 3 つの和集合: owner 分（`teacherSub-index`）、課題単位の co-taught 分（**逆引き索引** `ClassroomCoTeacherIndex` → `BatchGetItem`）、**管理できるクラス（所有 + 共同管理）に属する課題**（管理クラスを列挙し、クラスごとに `groupId-index` を Query）。3 つ目は作成者を問わず拾うので、共同管理者にはオーナーが作った課題が、オーナーには共同管理者が作った課題が見える。各課題は `role`（owner / co-teacher）を返し、フロントの「共同管理」バッジに使う。
- **一覧経路は Scan を使わない**: Scan は RCU も 1MB 上限も**フィルタ適用「前」**に効くため、コストと取りこぼしのリスクが「その先生に見える量」ではなく**テーブル全体の量**（＝他の先生のデータ量）に比例して増える。そのため課題単位の共同管理は逆引き索引、クラス経由の課題は `groupId-index` GSI に置き換えてある。回帰は `lambda/tests/handler-list-classrooms-reads.test.ts` が「Classrooms / ClassroomGroups への Scan が 0 回」で固定する。
- **ページング**: DynamoDB の 1MB 上限は（Query でもフィルタ適用「前」に）効くため、`LastEvaluatedKey` を辿らないとデータ量が増えたときにエラー無しで取りこぼす。一覧系の Query は共通ヘルパー `queryAll` で最後のページまで辿り、キー指定でまとめて読む経路は `batchGetAll`（100 キーずつ + `UnprocessedKeys` の再試行 — スロットリングは**エラーではなく未処理キーの返却**で表れるので、捨てると同じ「黙って取りこぼす」形になる）で読む。対象は `GET /classrooms` / `GET /classroom-groups` の読み取りに加え、**列挙結果がそのまま書き込みを駆動する経路**（組への移行 `POST /classroom-groups/migrate`、クラス人数の課題への伝播、課題名の重複連番、トピックのカスケード）も含む — ここで取りこぼすと「一部だけ更新されない」状態になり、読み取りの取りこぼしより気付きにくい。無限ループ防止に `DDB_MAX_PAGES`（既定 25、不正値は既定に戻す）でページ数を打ち切り、打ち切り時は CloudWatch に warn を残す。単一クラス内に閉じた Query（メンバー・提出物・退室依頼）と `Limit` 付きの「上位 N 件」系はページングしない。
- **クラス（組）単位の共同管理**の判定は `canManageGroup(group, identity)` = 「`teacherSub === sub` または クラスの `coTeacherEmails` に自分の email が含まれる」。クラス単位の共同管理者は、そのクラスの中では owner と同等に振る舞える（課題の一覧・作成・更新・複製・トピック管理・クラス設定の編集）。**例外はクラスの共同管理者リストそのもの**（`PATCH /classroom-groups/{groupId}` の `coTeacherEmails`）で、これは owner のみ変更できる（共同管理者が勝手に招待・自己解除できないようにするため）。
- 共同管理者の email は**書き込み時**に正規化（`validateCoTeacherEmail` = trim + 小文字）して保存する。認可判定（`canManageClassroom` / `canManageGroup`）は両辺を正規化して比較するので大文字小文字に左右されない。ただし一覧は、正規化した email をキーにした逆引き索引（下記）から読むので、**一覧に出るかどうかは保存側が正規化されている前提**に依存する（手で書き換えた項目は一覧に出ない）。
- 所有者でも共同管理者でもない先生には、クラスの存在を秘匿して **404 `Group not found`** を返す。
- **`ClassroomCoTeacherIndex` テーブル（逆引き索引）**: PK `coTeacherEmail` / SK `resourceKey`（`assignment#<classroomId>` または `group#<groupId>`）。`coTeacherEmails` はリスト属性なので GSI のキーにできず、逆引きは別テーブルになる。行は `syncCoTeacherIndex()` が**差分だけ**書き（課題の共同管理者 追加/削除、組の `coTeacherEmails` 更新、v2 移行での組への引き上げ — この 4 経路すべてが書き手）、資源の `ttl` を写すので資源と一緒に消える。
  - **認可は索引を見ない**。`canManageClassroom` / `canManageGroup` は今も item 上の `coTeacherEmails` を読む。索引は「一覧に出す候補を集める」ためだけのもので、読み取り側は引いた資源のリストで再確認する（索引が遅れても権限は落ちず、一覧に出るのが遅れるだけ）。
  - **既存データにはバックフィルが必要**（索引は後付けなので、それ以前の共同管理者の行が存在しない）。`bin/backfill-coteacher-index.ts`（既定 dry-run・冪等）を**読み取りを索引に切り替えた Lambda を反映する前に**実行する。デプロイ順と手順は `docs/classroom/operations.md`。

### 返却していない提出の数（`unreturnedCount`）

`GET /classrooms` の各課題に付く任意の数。クラス一覧の「確認が必要な課題」に使う。一覧のたびに課題ごとの提出を読み直さないよう、**数は課題の item（Classrooms）に持ち、書き込みのときに増減する**（実装: `lambda/unreturned-count-lib.ts` が判断、`handler.ts` の `adjustUnreturnedCount` が書く）。

**数え方**（GUI の課題ボード `enrichMembers` + `summarizeAssignmentRow` と同じ見方）:

- 席（`memberId`）ごとに**いちばん新しい提出**だけを見る（出し直しを 2 回数えない）。
- `status` が `returned` でないものを数える。
- **退室した席の提出は数えない**。退室 = その席にメンバーの行が無い（自分で退室した）か、先生が退室させた（`kicked: true` の墓標）。同じ席に次の生徒が入ると、その席の提出（前の生徒が出したもの）はまた数える。課題ボードもその席のメンバーに提出を結びつけて数えるので、それに合わせている（次の生徒が出し直すと置きかわる）。

**項目を出さないとき**（GUI は項目が無い課題を「確認が必要な課題」に数えない）:

- **数を持っていない課題**（この項目より前に作った課題）。数を持っていない課題には増減もしない（すでにある提出のぶんずれた数ができるため）。`bin/backfill-unreturned-count.ts` で埋める（`docs/classroom/operations.md`）。
- **レッスンの課題**（`hasLesson`。提出・返却の流れが無い）。

**数が動くとき**（どれも 1 回の条件付き `UpdateItem`。数を持っていない課題は条件で弾く。0 より下にはしない）:

| 操作 | 増減 | 判断に使う読み込み |
|---|---|---|
| 課題の作成・複製・GC から作成・みんなの課題から取り込み | `0` で作る | なし |
| 提出（`POST /classrooms/{id}/submissions`・`confirm` 無し） | +1。同じ席の前の提出が返却していないものなら ±0 | 前の提出の削除を `ReturnValues: ALL_OLD` で返させる（追加の読み込みなし） |
| 提出（`confirm: true`）の作成 | ±0（確定するまで数えない。`uploading` の行は数えない） | なし |
| 提出の確定（`POST .../submissions/{id}/complete`） | 上の `confirm` 無しの提出と同じ | 同上。`uploading` から `submitted` へ動かした要求だけが数を動かす（条件付き `UpdateItem`） |
| 返却（`PATCH .../submissions/{id}` の `status: returned`） | 在席の席の、返却していないものを返却したときだけ -1。同じ提出の 2 回目の返却・コメントだけの更新は ±0 | 更新の `ReturnValues: UPDATED_OLD`（前の status）+ 席のメンバーの `GetItem` 1 回。出し直しで行が消えていれば何も書かない（409） |
| 自分で退室（`DELETE .../members/me`）・先生が退室させる（`DELETE .../members/{id}`・退室依頼の承認） | その席に返却していない提出があれば -1。もう空いていた席なら ±0 | 削除・更新の `ReturnValues: ALL_OLD`（前に在席だったか）+ その席の提出の Query 1 回（GSI `classroomId-memberId-index`） |
| 空いた席への参加（`POST /classrooms/join`） | その席に返却していない提出があれば +1。8 時間使われていない席の引き継ぎは ±0（ずっと在席として数えていたため） | その席の提出の Query 1 回 |
| アーカイブ・復元（`PATCH status`） | ±0（数はそのまま残る） | なし |
| 運用の復元（`bin/restore-classroom.ts`） | 復元するメンバーと提出から数え直す | なし（スナップショットから数える） |

一覧の取得（`GET /classrooms`）での追加の読み込みは**無い**（課題の item の項目を返すだけ）。

**付随的な集計なので fail-open**: 数の書き込みや判断の読み込みに失敗しても、提出・返却・退室・参加そのものは成功させる（`.claude/rules/infra/development.md` の「混雑・障害時の劣化」）。ずれうるのは、書き込みの失敗と、同じ席への同時の書き込み（例: 同じ席の同時の提出で提出が 2 件残る、参加と退室させるのが同時）のときと、**退室直後の提出**（セッションの確認は結果整合の GSI を読むので、退室した直後の生徒の提出が通ると、空いた席の提出を数えてしまう）のとき。ずれは `bin/backfill-unreturned-count.ts --recount` で直す。課題・提出・メンバーの TTL はどれも課題の TTL とそろうので、TTL での削除ではずれない。

### 授業をしたか（`taught`）

課題ごとの「授業をしたか」（Issue #3812）。先生の `GET /classrooms` と生徒の `GET /classrooms/{id}/class-assignments` の各課題に、boolean で返す。

- 「授業をした」= その課題に生徒が 1 人でも参加した（ClassroomMemberships に行がある）。先生が外した行（`kicked: true` の tombstone）は数えない。kick marker（`kicked#<classroomId>` の区画）は別の区画なので読まない。
- 課題ごとに、件数を数えるだけの Query（`Select: 'COUNT'`・最初は `Limit: 1`）を 1 回投げる。`Limit` は絞り込みの前に読む件数に効くので、外した行に当たったときだけ続きを読む。先生の一覧では同時に 16 件まで投げる。
- 参加の行は TTL や自主退出で消えるので、消えたあとの課題は `false` に戻る。
- 付随的な表示なので、数えるのに失敗した課題は `false` にして一覧は返す（fail-open）。

### ClassroomMemberships テーブル

```mermaid
erDiagram
    ClassroomMemberships {
        string classroomId PK "UUID"
        string memberId SK "seat-NN (ゼロ埋め)"
        string displayName "最大20文字"
        string role "student"
        string sessionToken "UUID (GSI)"
        string joinedAt "ISO8601"
        string lastActiveAt "ISO8601"
        string classSeatId "UUID (移動で同じ席に戻るための印)"
        string movedAt "ISO8601 (任意。一覧から別の課題へ移った前の課題の行)"
        number ttl "Unix timestamp"
    }
```

**GSI:**
- `sessionToken-index` — セッショントークンでの認証

**着席判定（`lastActiveAt`）:** `lastActiveAt` を更新するのは参加と verify-session（呼ばれるときは下の「verify-session が呼ばれるとき」）だけで、定期的なハートビートは**送らない**（通信量を増やさないため）。先生の画面は `lastActiveAt` が **1 時間以内**なら「着席中」と表示する目安で、正確さは求めない。席を空ける依頼（kick request）は、先生が教室で本人に確かめてから承認する前提。しきい値は `packages/scratch-gui/src/lib/classroom-presence.js` の 1 か所にまとめてある。verify-session の更新は「行がまだそのセッションのもので kick されていない」ことを条件にしており、退出・kick の直後に届いても行を作り直したり tombstone の TTL を延ばしたりしない（条件を満たさなければ 401）。

### 参加の行のライフサイクルと、読み書きする所

参加の行（`ClassroomMemberships` の `classroomId` + `seat-NN`）に印を足す・書きかえる案を考えるときは、この表で影響の範囲を確かめる
（決まりは `.claude/rules/state-change-impact.md`）。関数は `infra/smalruby-classroom/lambda/handler.ts` のもの。

**書く所**

| 場所（関数） | 操作 | 書く属性 | 前にあった属性は |
|---|---|---|---|
| `handleJoinClassroom`（`POST /classrooms/join`） | Put（席が無い・kick の tombstone・**8 時間使われていない席**なら）。GUI が送った `classSeatId` で入ったときは、そのあと同じクラスのほかの課題（直近に触れた 50 件まで）の、同じ `classSeatId` の行: Update（`markClassSeatMovedElsewhere`。条件: `sessionToken` が同じ・kick されていない。失敗しても参加は成功） | 入った課題の行のすべて（`displayName`・`role`・`sessionToken`・`joinedAt`・`lastActiveAt`・`ttl`・`classSeatId`）。ほかの課題の自分の行の `movedAt` | 入った課題の行は**消える**（行をまるごと書き直す）。ほかの課題の自分の行は**残り**、`movedAt` が足される |
| `handleSwitchClassroom`（`POST /classrooms/{id}/switch`） | 移る前の行: Update（`classSeatId` が無いときだけ足す）。移った先の行: Put。そのあと移る前の行: Update（条件: `sessionToken` が同じ・kick されていない。断られても移動は成功） | 移った先の行のすべて（同じ `classSeatId` の行を使い直すときは `joinedAt` だけ引き継ぐ）。移る前の行の `movedAt` | 移った先の行は**消える**（`movedAt` も消える）。移る前の行は**残り**、`movedAt` が足される（下） |
| `touchMembershipActivity`（verify-session） | Update（条件: `sessionToken` が同じ・kick されていない） | `lastActiveAt`・`ttl` | **残る**（2 つを書きかえるだけ。`movedAt` も消さない） |
| `handleDeleteMember`（先生の kick） | Update で tombstone + 別の区画に kick marker を Put | `kicked`・`kickedAt`・`kickJoinCode`・`kickClassName`・`kickSeatNumber`・`kickCause`・`ttl`（1 時間） | **残る**（tombstone として 1 時間。次の join / switch の Put で消える） |
| `DELETE /classrooms/{id}/members/me`（生徒の自主退出・ルーターの中） | Delete | — | **消える**（行ごと） |
| TTL | DynamoDB が消す | — | 課題の TTL を超えない（`ttlWithinClassroom`） |
| 運用のスクリプト（`infra/smalruby-classroom/bin/`）の `extend-classroom-ttl.ts` / `restore-classroom.ts` | Update / Put | `ttl`（延ばすだけ） / 保管から行のすべて | 延長は**残る**。復元は保管の行で書き直す |

**読む所**

| 場所（関数） | 読む属性 | 何に使うか |
|---|---|---|
| `verifySessionToken`（GSI `sessionToken-index`） | `sessionToken`・`kicked` など | セッションの確かめ（kick なら 410） |
| `handleListMembers`（`GET /classrooms/{id}/members`） | `lastActiveAt`・`kicked`・`movedAt` ほか | 先生のメンバー一覧（`movedAt` は無ければ `null`）。GUI の `isMemberSeated`（`packages/scratch-gui/src/lib/classroom-presence.js`）が `lastActiveAt` で「着席」を決め、`movedAt` のある行は数えない。同じファイルの `isEnteredToday` が `joinedAt`・`lastActiveAt` で「その日に入った」を決め（ストリームのカード・［授業］の今日の課題の行・［⛶ 映す］）、前の日までに移った行（`movedAt`）は数えない。`summarizeMeshStatus`（`lib/classroom-mesh-status.js`。パネルと映す画面のメッシュの数）も、`movedAt` のある行を、メッシュにつながっていても数えない |
| `handleGetGroupPresence` → `latestPresenceBySeat`（`class-assignments-lib.ts`） | `lastActiveAt`・`kicked`・`movedAt` | 先生の［いまの様子］。`movedAt` のある行を除き、席ごとに `lastActiveAt` がいちばん新しい行の課題を出す |
| `handleLookupClassroom` | `memberId`・`lastActiveAt`（`kicked` を除く） | 参加の画面の使用中の席（8 時間使われていない席は入れない） |
| `findClassroomWithSeatOccupied` | 行があるか・`kicked` | 退室依頼を出せるか |
| `handleListPendingKickRequests` | `displayName`・`kicked` | 退室依頼の一覧の、いま座っている生徒 |
| `handleCreateSwitchKickRequest`・`handleGetSwitchKickRequest` | 行があるか・`kicked` | 移る先の席の退室依頼と、その見張り |
| `adjustUnreturnedCountOnOccupancy`・`handleUpdateSubmission`（返却） | 行があるか・`kicked`（`isSeatOccupied`） | 返していない数 |
| `loadSeatClassAssignments`（`GET /classrooms/{id}/class-assignments`） | `classSeatId`・`kicked` | 生徒の課題の一覧の `inProgress` |
| `hasTaughtAssignment` | 件数（`kicked` を除く） | 授業をしたか（`taught`） |
| `handleListLessonProgress` | `memberId`・`kicked`・`ttl` | レッスンの進み具合 |
| `findOpenablePlayShare`（`POST /play/*`。作品をスマホで見せる） | `joinedAt`・`classSeatId`・`kicked` | 出した生徒が、同じ席に座り続けているか（読むだけ。`movedAt` と `sessionToken` は見ない）。出す・確定・やめるの `identifyPlayShareOwner` は `sessionToken`・`kicked` も見る |
| `revokePlayShareOfSeat`（席を空ける・自主退出のあと） | 消える前の行の `classSeatId`・`movedAt` | 課題を移ったあとに出た生徒の、前の課題で出した共有も止める |
| smalruby-rubytee-relay の `seat-session.ts` | GSI で `classroomId`・`memberId`・`kicked` | AI の席の確かめ |
| smalruby-admin の handler | 件数 | 管理画面の課題の詳細 |
| archiver | 行のすべて | 削除のスナップショット（`kicked#` の区画は飛ばす） |

**8 時間使われていない席は、別の端末が引き継げる**: 席の行の `lastActiveAt` が 8 時間以上前（`SEAT_TAKEOVER_MS`）なら、参加と課題の移動は、
空席と同じように行をまるごと書き直して入れる。Chromebook を忘れた・電池が切れた生徒が、借りた端末で先生を待たずに始められるようにするため。

- 1 回の条件付きの書きこみで決めるので、2 台が同時に引き継ごうとしても、入れるのは 1 台だけ（先に入った端末が `lastActiveAt` を新しくする）。
- 提出の行は席番号ごとなので残る。席はもともと埋まっていたので、`unreturnedCount` は足さない。
- 前の端末の `sessionToken` は行ごと消えるので、次の verify-session・提出が 401 になり、番号選びに戻る。
- 8 時間以内に使われている席は 409。先生が退室依頼を承認すると入れる。`lastActiveAt` の無い行も、いつ使ったか分からないので 409。

**課題を移ったあとも、移る前の行とトークンは生きて残る**（一覧から移ったときも、参加コードの URL で同じクラスの別の課題に入ったときも）。同じ `classSeatId` で戻ってきたときに行を使い直すため。
そのため、移る前の課題のトークンを持つ画面（別のブラウザ・開いたままのタブ）が verify-session を呼ぶと、
`touchMembershipActivity` が移る前の行の `lastActiveAt` を新しくする。presence は `movedAt` のある行を数えないので、移る前の課題に戻って見えない。
メンバー一覧は `movedAt` を返すだけで、着席に数えないのは GUI の受け持ち（`isMemberSeated` が `movedAt` のある行を「着席中」に数えない）。
移る前の行に何かを足す・変えるときは、**presence とメンバー一覧の 2 つの経路**の両方を見る（片方だけを直すと、もう片方に古い状態が残る）。

**verify-session が呼ばれるとき**: 生徒がページを開いたとき・開いたままのページが**日をまたいで見える状態に戻ったとき**（1 日に 1 回）・
クラスの画面（モーダル）を開いたとき・番号を選んで参加した直後と課題を移った直後（返却と先生のコメントを読むため）・提出するとき。定期的には呼ばない。
そのため `lastActiveAt` は「最後に画面を開いた時刻」の目安で、開いたままの画面が使われ続けているかは分からない。

日をまたいだときの確かめ（`packages/scratch-gui/src/containers/use-student-class-settings-refresh.js`）は、先週から開いたままのページで続きを始めた生徒を、
その日の「参加」（`isEnteredToday`）に数えるためのもの。

- 日は、先生の側と同じ日本時間で見る（`lessonDayKey`）。ページを開いた日・参加した日・最後に確かめた日と同じ日のうちは、見える状態に戻っても送らない。
- 生徒には何も知らせない。応答と、席が無くなっていたとき（401 / 410）の扱いは、ページを開いたときと同じ（AI の設定と提出の状態を読み直す。席が無ければ AI を隠すだけ）。
- サーバーに届かなかったときは、その日の分を済みにせず、ネットワークがつながったとき（`online`）か、次に見える状態へ戻ったときに送り直す（端末のスリープから戻った直後は、まだつながっていないことが多いため）。返事を待つあいだにつながり直し、そのあと失敗したときは、すぐに送り直す。
- ブラウザに保存した席が、このタブの席と違うとき（別のタブでクラスから出た・別の生徒が参加した・別の課題へ移った）は送らず、応答も使わない。応答を使うとこのタブの席を丸ごと保存するので、共用の PC で前の人の席に戻してしまうため。
- 見える状態のまま日をまたいだページは、いちど隠れて戻るか、ネットワークがつながり直すまで送らない（`visibilitychange` と `online` で見るため）。

### ClassroomKickRequests テーブル (Issue #692)

```mermaid
erDiagram
    ClassroomKickRequests {
        string classroomId PK "UUID"
        string requestId SK "UUID"
        number seatNumber "1-50"
        string reason "任意・最大200文字"
        string sourceIpHash "abuse trace用 (sha256 16桁)"
        string createdAt "ISO8601"
        number ttl "Unix timestamp (1h)"
    }
```

**GSI:**
- `classroomId-seatNumber-index` — いまは使っていない（承認では、その依頼 1 件だけを消す。同じ番号を待つほかの端末に「断られた」と伝えないため）

短命 (TTL 1 時間) のレコード。生徒が「使用中の席を空けてください」と先生に依頼するときに作成される。同一席への複数依頼を許容する仕様 (規制なし)。

### Memberships の kick tombstone (Issue #692)

`handleDeleteMember` (= 教師 kick) は **行を物理削除しない**:
- `kicked: true, kickedAt, kickJoinCode, kickClassName, kickSeatNumber, kickCause, ttl: now+1h` をセット（`kickCause` は、先生が直接退室させた `teacher` か、別の端末で待つ生徒のために席を空けた `seat-request`）
- これにより、kick された生徒の次回 `verify-session` 呼出で 410 reason='kicked' を返せる
- `listMembers` / `lookup takenSeats` は `FilterExpression: attribute_not_exists(kicked) OR kicked <> :true` で tombstone を除外
- `joinClassroom` の `ConditionExpression: attribute_not_exists(memberId) OR kicked = :kicked OR lastActiveAt <= :staleBefore` で新生徒が kicked 行を上書き可能 (tombstone はその時点で消滅)。3 つ目は、8 時間使われていない席を次の生徒が使えるようにする条件

### Memberships の kick marker（席が使われても 410 を返す）

tombstone は席（`seat-NN`）がキーなので、退室依頼を承認したあと依頼した生徒がすぐその席に参加すると上書きされ、kick された生徒の verify-session が 401 になってしまう（Issue #1821）。そこで kick のとき、同じ表に**席の行とは別の印の行**も書く:

| 属性 | 値 |
|---|---|
| `classroomId` (PK) | `kicked#<classroomId>`（別の区画。課題ごとの Query — メンバー一覧・lookup・管理画面の件数・学習の進み具合 — には出ない） |
| `memberId` (SK) | `<seat-NN>#<sha256(sessionToken) の先頭16桁>`（kick したセッションごとに 1 行） |
| `sessionToken` | kick された生徒のセッショントークン（既存の GSI `sessionToken-index` で引ける） |
| `kicked` / `kickedAt` / `kickJoinCode` / `kickClassName` / `kickSeatNumber` / `kickCause` / `ttl` | tombstone と同じ値（TTL 1 時間） |

- `verifySessionToken` は GSI で印の行を見つけると、tombstone と同じく 410 reason='kicked' を返す。新しい表・GSI は使わない。
- 同じ生徒がもう一度参加すると新しいセッショントークンになるので、印の行は新しいセッションに影響しない（古いトークンだけが 410 のまま）。
- 印の書き込みは付随的なもので、失敗してもログに残すだけで kick そのものは成功させる（その場合は席が使われるまで tombstone が 410 を返す）。
- rubytee relay の席の確かめ（GSI で引く）は `kicked: true` の行を席として数えないので、印の行も数えない。
- 削除スナップショット（archiver）は `kicked#` の区画をスキップする。

### 作品をスマホで見せる（`ClassroomPlayShares` テーブル）

生徒か先生が作品を短い時間だけ預け、QR の値か合言葉を持つ人が、参加もログインもせずに開く（EPIC #5707）。
判断は `lambda/play-share-lib.ts`、読み書きは `lambda/handler.ts` の「作品をスマホで見せる」。

**設定**: クラス（`ClassroomGroups`）の `playShare.enabled`。はじめは切。無い・形がちがうときも切。
切から入にした時刻を `playShare.enabledAt`（ミリ秒）に残し、それより前に出したものは開かせない。先生が見せるのを止めるために切にしたあと、
ほかの生徒のために入に戻しても、止めたものは開けない。`enabledAt` は API の返事に入れない。

**記録**: 主キーは `shareKey` だけで、3 種類の行がある。

| `shareKey` | 中身 |
|---|---|
| `seat:<classSeatId>` / `teacher:<sub>` | 本体: `shareId`・`code`・`meshDomain`・`role`・`classroomId`・`memberId`・`classSeatId`・`joinedAt`・`projectName`・`status`（`uploading` / `ready`）・`seconds`・`issuedAt`（出した時刻・ミリ秒）・`confirmBefore`・`expiresAt`（ミリ秒）・`etag`・`size`・`ttl` |
| `id:<shareId>` | QR の値から本体を引く（`ownerKey`・`shareId`・`ttl`） |
| `code:<合言葉>` | 合言葉から本体を引く（同上） |

- **1 人が同時に見せられるのは 1 つ**。本体の鍵が人ごとに 1 つなので、出し直すと上書きされる。開くときに、引く行と本体の `shareId` が同じかを見るので、古い QR と合言葉は、行が残っていても開けない。
- QR の値は 128 ビットの乱数。合言葉は参加コードと同じ 32 種の文字で 8 文字（大文字・全角・空白・ハイフンが入っても読む）。
- メッシュのドメイン（`meshDomain`）は、QR コード 1 つに 1 つの、別の 128 ビットの乱数（16 進の 32 文字）。出すときに作り、出し直すと変わる。メッシュのサーバーはドメインをログに残すので、ログから作品を開けないよう、QR の値・合言葉からは作らない（参加コード・出席番号・クラスの値からも作らない）。合言葉で開いた人は QR の値を知らないので、画面の側で計算せず、サーバーが返す。`meshDomain` の無い古い記録は、この項目なしで、いままでどおり開ける。
- 作品は、提出のバケットの `play/<shareId>/project.sb3`。署名つきの PUT に大きさを入れるので、申告とちがう大きさは S3 が断る。確定で大きさと ETag を記録し、開くたびに ETag が同じかを確かめる。
- 期限は確定から `PLAY_SHARE_MINUTES` 分（無ければ 60。上限は 1 日）。変え方は [運用手順書](operations.md#作品をスマホで見せる時間を変える)、値が Lambda に届くしくみは [infra のデプロイ経路](../infra-deploy/README.md) の「作品をスマホで開ける時間を変える」。確かめのために、prod のほかでは、出すときの `expiresInSeconds` で短くできる（長くはできない）。

**開けなくなるとき**: 開くたびに次を全部読んで確かめる（`isPlayShareOpenable`）。DynamoDB の TTL と S3 の lifecycle は遅れて消えるので、当てにしない。

| 出来事 | 何で分かるか |
|---|---|
| 期限がすぎた | `expiresAt` |
| やめた・出し直した | 本体が無い・`shareId` がちがう（作品のファイルもすぐ消す） |
| 先生が設定を切にした・クラスが終わった | クラスの `playShare`・`status`・`ttl`。切にしたあと入に戻しても、`enabledAt` より前に出したものは開けない |
| 課題が終わった | 課題の `status`・`ttl` |
| 生徒がクラスから出た・先生が席を空けた・別の端末が席を引き継いだ | 参加の行の `joinedAt`・`classSeatId`・`kicked`。先生が出したものでは見ない |

- **セッションでは比べない。** 課題を移って戻ると、同じ生徒でも `sessionToken` が新しくなる。`joinedAt` は、移って戻ったときだけ引き継がれ、出た・席を空けた・引き継がれたあとの参加では新しくなる。そのため、入り直しても前のものは開けない。
- **課題を移ったあとに出た・席を空けられたとき**は、前の課題の行が残っていて、開くときには分からない。そのため、出る・席を空ける処理が、その生徒の共有を消す。この消す処理が失敗したときは、期限まで開ける（ログに残す。出る・席を空けることは止めない）。
- **席の印（`classSeatId`）が無い古い参加の行**で出したものは、課題を移った時点で開けなくなる。移ると行に印が付いて鍵が変わり、移った先で出たときに消せないため。出し直せば、移った先でも開ける。
- どの理由でも、返事は同じ 404 + `reason: 'unavailable'`。開けない理由、参加コード・クラス名・出席番号・席の印は返さない。
- もう開いてある画面は、閉じるまで動く。受け取りの URL は 2 分で切れる。

### ClassroomNotifications テーブル（お知らせ・EPIC #1111）

```mermaid
erDiagram
    ClassroomNotifications {
        string teacherSub PK "宛先の先生 (Google/Microsoft sub)。共同の先生は co-teacher#メール"
        string notificationId SK "createdAt ISO + '#' + UUID (時系列ソート)"
        string type "admin_message など (リンク種別の意味付け)"
        string title "最大100文字"
        string body "最大1000文字"
        map link "行き先（下の「行き先」の表）"
        string readAt "既読日時 (未読は属性なし)"
        string createdBy "送信した admin の email (内部用・API では返さない)"
        string createdAt "ISO8601"
        number ttl "Unix timestamp (既定180日)"
    }
```

**GSI なし** — 宛先 (PK) への Query だけで受信箱になる（自分の sub と、自分のメールの 2 つを読む）。

- **単一ライター**: お知らせの本体を書くのは admin スタック（`POST /admin/notifications` など。名前規約で import し、書く権限と、全員へのお知らせを読む権限だけを持つ）のみ。classroom API は一覧と、既読・閉じた印だけを提供するので、エディタ側からお知らせを偽造できない
- 宛先の `teacherSub` は admin SPA に出さず、admin API が classroomId から解決する
- 行き先（`link`）は、admin API が決めた種類だけを通す（`infra/smalruby-admin/lambda/notification-lib.ts` の `normalizeLink`）。エディタは未知の `kind` を無視する（前方互換）。`guide` は新しいタブで開く

  | `kind` | ほかの項目 | 開くもの | 全員へのお知らせ |
  |---|---|---|---|
  | `classroom` | `classroomId`（必須） | その課題の詳細 | 使えない（管理する先生にしか開けない） |
  | `shared-mine` | `sharedId`（任意） | みんなの課題の「自分の投稿」 | 使える |
  | `guide` | `path`（必須。`/guide/<ページ>/` の形だけ） | スモウルビーの使い方のページ | 使える |
- GUI は先生モーダルのヘッダーの 🔔 から一覧を開く。取得の間隔と既読にする操作は [お知らせセンター](screens/teacher-notifications.md) を参照

#### 共同の先生に届ける（EPIC #3859）

運営の連絡（`admin_message`）と共有のすすめ（`share_suggestion`）は、その課題を管理する先生の全員に届く。範囲は `canManageViaGroup` と同じで、課題の持ち主・共同の先生と、課題が入っているクラスの持ち主・共同の先生。「あなたの課題が推薦されました」（`shared_recommended`）は投稿者本人だけ。

| 宛先 | `teacherSub` (PK) |
|---|---|
| 課題・クラスの持ち主 | 先生の sub |
| 課題・クラスの共同の先生 | `co-teacher#<正規化したメール>` |

- **メールで置く理由**: 共同の先生はメールで登録され、sub はどこにも残っていない。まだ一度もログインしていない先生にも、あとでログインしたときに届く。
- **読むのは本人だけ**: classroom API は、ID トークンのメール（課題を管理できるかの判定と同じもの）からキーを作る。
- **1 回だけ届く**: 1 回の送信は、どの宛先にも同じ `notificationId` で書く。持ち主が自分のメールを共同の先生にも入れているなど、sub とメールの両方に届いたときは、一覧で 1 件にまとめる（`infra/smalruby-classroom/lambda/inbox-lib.ts`）。既読は両方の行に付ける。

#### 管理できなくなった課題のお知らせ

送ったあとに共同の先生から外れるなどして、行き先の課題（`link.kind` が `classroom`）を管理できなくなった先生には、そのお知らせを見せない。`GET /notifications` が、一覧と `unreadCount` の両方から除く（`handler.ts` の `withoutUnmanaged`）。

| 場合 | 見せるか |
|---|---|
| 課題か、課題が入っているクラスを管理している | 見せる |
| 課題・クラスの行が残っていて、どちらも管理していない（アーカイブ・削除済みでも、行の持ち主と共同の先生で決める） | 見せない |
| 課題の行がもう無い。課題は管理しておらず、クラスの行がもう無い | 見せる（管理外とは分からない） |
| 課題に結びつかない（`shared-mine`・行き先なし） | 見せる（確かめない） |
| 課題かクラスを読めなかった | `notifications` と `unreadCount` を `null` で返す。`broadcasts` はいつもどおり |

- **`null` は「読めなかった」**。空の配列（0 件）と違い、画面は前の結果を使い続ける。そのまま返すと、外れた先生にまた見えてしまう。
- 行は消さない。管理に戻れば、前の既読のまままた出る。
- 直近 50 件に切ったあとで除くので、50 件より少ないことがある。
- 読むのは BatchGet で、課題の表が 1 回と、直接は管理していない課題があるときのクラスの表が 1 回。課題に結びつくお知らせが無ければ読まない。

#### 全員へのお知らせ（EPIC #3859）

同じ表の、先生の受信箱とは別のパーティションに置く。形と判断の正は `infra/smalruby-classroom/lambda/broadcast-lib.ts`。

| 行 | `teacherSub` (PK) | `notificationId` (SK) | ほかの項目 | 書くのは |
|---|---|---|---|---|
| お知らせの本体 | `broadcast#all` | 受信箱と同じ形（`createdAt` + `#` + UUID） | 下の表 | admin のスタックだけ |
| 送信の番号 | `broadcast-send#<送信の番号>` | `claim` | `createdAt`・`ttl`（本体と同じ値） | admin のスタックだけ（本体と同じトランザクション） |
| 先生ごとの印 | `broadcast-read#<先生の sub>` | 本体と同じ id | `readAt`・`dismissedAt`（ISO8601。付けた印だけ）・`ttl`（本体と同じ値） | classroom の `POST /notifications/broadcasts/mark` だけ |

本体の項目:

| 項目 | 必須 | 中身 |
|---|---|---|
| `category` | ✅ | `important`（大事なお知らせ）/ `news`（新しいこと）。知らない値は `news` として返す |
| `title` / `body` | ✅ | 題と本文 |
| `startsAt` / `endsAt` | ✅ | 出す期間。UTC の ISO8601（`2027-01-10T03:00:00.000Z`）。`startsAt` は含み、`endsAt` は含まない。無い・読めないときは出さない |
| `link` | | 行き先（上の「行き先」の表）。種類の確かめは書く側（admin）が行い、classroom API はそのまま返す |
| `canceledAt` / `canceledBy` | | 取り消した日時と、取り消した admin の email。あれば出さない（行は消さない。`canceledBy` は API では返さない） |
| `sendId` | | 送信の番号。同じ番号の送り直しを 1 件にする（`docs/admin/README.md`。API では返さない） |
| `createdAt` / `createdBy` | ✅ | 作った日時と、送った admin の email（`createdBy` は API では返さない） |
| `ttl` | ✅ | Unix timestamp（秒）。`endsAt` の 180 日後。`endsAt` より先に行が消えると、期間の途中で出なくなる |

`GET /notifications` の `broadcasts` の 1 件は `{notificationId, category, title, body, link, startsAt, endsAt, readAt, dismissedAt, createdAt}`。`link`・`readAt`・`dismissedAt` は無ければ `null`。

読み書きする所:

| 場所 | 本体 | 印 | 受信箱 |
|---|---|---|---|
| classroom `handleListNotifications` | 読む | 自分の分を読む | 読む（直近 50 件） |
| classroom `handleMarkBroadcasts` | 読む（いま出しているかを確かめる） | 自分の分を書く | — |
| classroom `handleMarkNotificationsRead` | — | — | `readAt` を書く |
| admin `putNotification` | — | — | 書く（持ち主と共同の先生） |
| admin `handleSendBroadcast` / `handleCancelBroadcast` | 書く | — | — |
| admin `handleListBroadcasts` | 読む（終わった・取り消したものも） | — | — |
| GUI `lib/teacher-notifications-store.js` | API から読む | API で付ける（先に画面へ付け、送れなければ送り直す） | API から読み、API で既読を付ける。本体・印とも localStorage に控えを置く |

- **受信箱に混ぜない理由**: 受信箱の Query は件数の上限つきで新しい順に読む。印や全員へのお知らせを同じパーティションに置くと、個別のお知らせが押し出される。
- **エディタ**: ベルの「大事なお知らせ」「新しいこと」に出す（決まりは [お知らせセンター](../classroom-notification-center/README.md#決まり)）。未読の数は `unreadCount` を使わず、`broadcasts` と合わせて数える
- **古い画面**: `broadcasts` を読まない画面のために、`notifications` と `unreadCount` の意味は変えない。`POST /notifications/mark-read`（すべて既読）も、全員へのお知らせには印を付けない。
- **先生は本体を書けない**: 印のキーはサーバーが先生の sub から作る。`UpdateItem` は行が無いと作るので、`broadcast#all` への `UpdateItem` は IAM でも Deny する。
- **印が消えるとき**: `ttl` で消える。取り消したお知らせの印は残るが、本体を返さないので見えない。`readAt`・`dismissedAt` は最初の日時を残し、外す API は無い。
- **読めなかったとき**: 全員へのお知らせか印の読み取りが失敗したら、`broadcasts` を `null` にして受信箱は返す。空の配列は「いま出すものが無い」なので、画面は `null` のとき前の結果を消さない・覚えない。

### 退室依頼の先生への通知（ポーリング方針）

先生がクラス管理モーダルを閉じて授業をしていても退室依頼に気付けるよう、GUI は先生のログイン中ずっと `GET /kick-requests/pending` を問い合わせ、新しい依頼を画面下部のトーストで知らせる（`classroom-teacher-kick-alerts.jsx`）。

- **間隔は 10 秒**（`CLASSROOM_TEACHER_KICK_POLL_INTERVAL_MS`、既定 10000）。席が空かないと生徒が参加できず授業が止まるため、先生には短い間隔のポーリングを許す。**生徒側には新しい定期通信を足さない**（生徒は依頼中だけ 5 秒ごとに lookup する既存の仕組みのまま）。
- **WebSocket は使わない**。classroom にはリアルタイム基盤が無く、10 秒ポーリングで授業に支障が無いため。
- GUI 全体で 1 つだけ動かす（モーダルの外）。タブが非表示の間は止め、表示に戻ったとき・ログインしたときはすぐに 1 回問い合わせる。
- エラーが続くと間隔を倍々に伸ばす（上限 5 分）。有効な課題が 1 件も無い（`activeAssignmentCount: 0`）間は 6 倍（60 秒）に落とす。
- サーバーは先生に見える課題のうち、有効（active）で**直近に触れた 50 件まで**（更新・作成・授業日の新しい順。まだ来ていない授業日は数えない。学期の分をまとめて用意しても、今日の課題が外れないように）を対象に、課題ごとに `ClassroomKickRequests` をキー Query する（Scan しない・インデックス追加なし）。期限（TTL）切れの行は除外する。
- お知らせ（🔔、画面を開いたときに取得・admin が書く）とは**別の流れ**。退室依頼は数秒で処理されるべきものなので、1 分のあいだ前の結果を使うお知らせには載せない。

### ClassroomSubmissions テーブル

```mermaid
erDiagram
    ClassroomSubmissions {
        string classroomId PK "UUID"
        string submissionId SK "UUID"
        string memberId "seat-NN (GSI)"
        string projectName "最大100文字"
        boolean projectNameWritten "生徒が名前を自分で書いた（任意。無い行は古い画面の提出。出し直すと新しい提出の値に替わる）"
        string s3Key "S3 オブジェクトキー"
        string thumbnailS3Key "サムネイル S3 キー"
        number screenshotCount "0-20"
        list screenshotLabels "各ブロック画像のスプライト名 (#1239, 任意)"
        boolean hiddenFromPeers "先生が他者参照から外した (#1239, 任意・既定 false)"
        string status "uploading / submitted / returned（uploading = 作品のアップロード前・#2854）"
        string submittedAt "ISO8601"
        string updatedAt "ISO8601"
        string teacherComment "最大500文字"
        boolean resubmitRequested "直して、もう一度出してもらう印（任意。無い返却は false と同じ）"
        string previousTeacherComment "出し直す前の返却のコメント（任意。返却のコメントではない）"
        list replacedSubmissionIds "この提出が置きかえた提出の id（任意・新しいものから 20 個まで。応答には出さない）"
        number ttl "Unix timestamp"
    }
```

**GSI:**
- `classroomId-memberId-index` — 生徒ごとの提出検索。同じ席に `uploading` と前の提出が並ぶことがあるので、`Limit: 1` で読まずに席の行を全部読み、確定した提出のうちいちばん新しいものを選ぶ（`lambda/submission-lib.ts`）

### 提出の流れ（作品のアップロードが済んでから確定する）

新しい GUI は、提出を 2 段で行う。アップロードの途中で失敗しても（通信が切れた・タブを閉じた・10 MB を超えた）、「提出済みなのに作品が無い」記録を作らず、前の提出も消さないため。

1. `POST /classrooms/{id}/submissions` に `confirm: true` を付ける。サーバーは新しい記録を `status: 'uploading'` で書き、presigned URL を返す。**前の提出の記録とファイルはまだ消さない**。未返却の数も動かさない。同じ席に確定されずに残った `uploading` の記録があれば、ここでファイルごと消す（GSI の読み取りは少し遅れるので、消すのはまだ `uploading` の行だけ。条件付きの `DeleteItem`）。
2. ブラウザが presigned URL で作品（`project.sb3`）・サムネイル・スクリーンショットを上げる。
3. `POST /classrooms/{id}/submissions/{subId}/complete` で確定する。サーバーは S3 に `project.sb3` があることを `HeadObject` で確かめてから `submitted` にし、`submittedAt` を確定の時刻にする。そのあとで同じ席の前の提出（確定した提出と、この提出より前に作られた `uploading`）の記録とファイルを消し、未返却の数を動かす。先生が前の提出を「ほかの生徒に見せない」にしていれば、確定した提出に引き継ぐ（アップロードの途中で先生が変えた場合も）。返却のコメントは「前のコメント」として引き継ぐ（下の「返却と出し直し」）。`project.sb3` が無ければ 409 で、記録は `uploading` のまま（前の提出も残る）。

GUI（`packages/scratch-gui/src/containers/use-student-submit.js`）は、作品を保存して 10 MB の大きさを確かめてから 1 を呼ぶ（大きすぎる作品では記録を作らない）。作品・サムネイル・スクリーンショットを全部上げ終えてから 3 を呼び、確定が成功したときだけ「提出できました ✓」にして、メニューの「提出済み」の時刻を確定の時刻にする。アップロードか確定に失敗したらエラーを出し、「提出済み」の表示を変えない。

`uploading` の記録は、先生の提出一覧・メンバー一覧・返却・ほかの生徒の一覧（peer）・続きから（continuable）・セッションの確認・前回コメント・未返却の数の対象にしない。確定するまでは、前の提出がそのまま見える。

`confirm` を送らない古い GUI は、作った時点で `submitted` になり、新しい行を書いたあとで、同じ席の行（前の提出と、残っていた `uploading`）をすぐ消す。確定されないまま残った `uploading` の記録は、次の作成か確定で消えるほか、提出と同じ TTL と S3 の lifecycle で消える。

### 返却と出し直し

提出は席に 1 つで、出し直すと前の行を消す。先生のコメントを失わないよう、次のようにする（実装: 判断は `lambda/submission-lib.ts`、書きこみは `handler.ts` の `replaceSubmissions` / `handleUpdateSubmission`）。

**「もう一度」の印（`resubmitRequested`）**: 返却に付ける「直して、もう一度出してもらう」の印。印の無い返却（前からある返却など）は「見ました」と同じ `false`。まとめて返却は、返す直前に提出の一覧を読み直し、いま印のある提出にだけ `true` を付けて送る（付けないと印が消えるため）。出し直した新しい提出には付かない。

**前のコメント（`previousTeacherComment`）**: 出し直しで消える提出のコメントを、新しい提出に残す。

- 残すのは、いちばん新しい前の 1 つ。前の提出が「コメントなしで返却」「まだ返却していない」のときは、その行が持っていた `previousTeacherComment` を引き継ぐ。
- **`teacherComment` には写さない**。写すと、返却していない提出が返却済みに見える。読む側も、返却のコメントとして扱わない。
- 確定の API と、`confirm` を送らない古い GUI の提出の両方で同じ。

**消す順番**: 新しい行に引き継ぐものを書く → 前の行を「引き継ぐものを決めたときの内容のままなら」の条件で消す。席の提出は遅れて見える GSI で読むので、送っている途中に先生が返却すると条件が外れる。そのときは前の行を読み直し、**新しい行を直してから**、もう一度消す。どこで失敗しても、コメントは 2 つの行のどちらかに残る。

**返却と出し直しが重なったとき**: 返却の書きこみは「行があるときだけ」。出し直しで前の行が消えていたら、行を作り直さず 409 `submissionReplaced` を返す（未返却の数も動かさない）。先生が古い一覧を開いたまま返却したときも同じ理由にするため、新しい提出は置きかえた提出の id（`replacedSubmissionIds`）を覚えておく。id がどの提出にも無ければ、いままでどおり 400。409 の `error` の文は 400 と同じ `Submission not found` にする。公開中の画面は知っている文だけを訳すので、新しい文にすると英語のまま先生に見える。見分けるのは `reason`。

**提出の行のコメントと状態を読み書きする所**

| 場所（関数） | 読む / 書く | 何に使うか |
|---|---|---|
| `handleCreateSubmission`・`handleCompleteSubmission` → `replaceSubmissions` | 前の行の `status`・`teacherComment`・`previousTeacherComment`・`hiddenFromPeers`・`replacedSubmissionIds` を読み、新しい行に引き継ぐものを書く | 出し直し |
| `handleUpdateSubmission` | `status`・`teacherComment`・`resubmitRequested`・`hiddenFromPeers` を書く | 返却・コメント |
| `handleVerifySession` | `status`・`teacherComment`・`resubmitRequested`・`previousTeacherComment` | 生徒の課題の画面 |
| `handleListMyClassSubmissions` | 同上（`teacherComment` は返却済みのときだけ） | ふりかえり |
| `handleListSubmissions` | 同上 | 先生の一覧・採点（GUI がこの応答を使う） |
| `findPreviousComment`（join） | 返却済みの `teacherComment` だけ | 前回の課題のコメント。`previousTeacherComment` は使わない |
| `handleListMembers`・`classAssignmentStatus`・`unreturned-count-lib.ts` | `status` だけ | 提出の状態・未返却の数 |
| `handleListPeerSubmissions`・`handleListContinuableSubmissions` | コメントも「もう一度」の印も返さない | ほかの生徒の作品・続きから |
| `bin/extend-classroom-ttl.ts`・`bin/restore-classroom.ts`・smalruby-admin の復元・archiver | 行をまるごと（または `ttl` だけ） | 延長・復元・保管。足した属性もそのまま写る |

どの属性も提出の行にあり、提出と一緒に消える（TTL も同じ）。

### ClassroomLessonProgress テーブル（レッスンの進み具合・EPIC #1592）

```mermaid
erDiagram
    ClassroomLessonProgress {
        string classroomId PK "課題の UUID"
        string memberId SK "seat-NN"
        map challenges "{<challengeId>: {completedAt: ISO8601, before: boolean}}。before = 課題の前から（端末の記録から）できていた"
        map current "いまやっているチャレンジ {challengeId, openedAt, review?} または null。review: true = 課題の外のチャレンジ（おさらい）"
        map readiness "じゅんびチェックの結果 {checkedAt: ISO8601, missing: [challengeId]}。無い行もある（送られていない・外した）"
        number version "楽観ロックの版（書くたびに +1）"
        string occupantJoinedAt "この行を書いた生徒の参加時刻（ClassroomMemberships の joinedAt）。席の生徒が変わったかを見分ける"
        string updatedAt "ISO8601"
        number ttl "課題（Classrooms）の ttl を写す"
    }
```

- 席 × 課題で 1 件。生徒の 1 回の送信が 1 回の書き込みになる（D8: 40 人 × 11 チャレンジ × 2 回 ≒ 授業 1 回で 880 書き込みまで。変わらない送信は書かない）
- 席が退出・kick されても消さない（提出と同じく課題に属する記録）。ただし**席の生徒が変わったら引き継がない**: 行に書いた生徒の `occupantJoinedAt`（参加時刻）を持たせ、送ってきたセッションの参加時刻と違えば前の行に重ねずに作り直す。先生の一覧は、いま別の生徒が座っている席の前の人の行を出さない（空いた席・kick された席は最後の人の行を出す）。同じ生徒でも退出して参加し直すと参加時刻が変わるので作り直しになる（端末の記録から送り直す前提・D9）
- 課題のアーカイブ中は送れない（読み出しは先生だけ）
- **進み具合は生徒の端末の自己申告**。サーバーはコースの中身を知らないので、「できた」が本当かは確かめられない（Session Token を持つ生徒は、自分の席について課題のチャレンジを全部「できた」にできる）。評価・得点に使うときは、作品の提出や先生の確認を裏付けにする
- 期限は課題の TTL を写すので、課題と一緒に消え、削除スナップショット・復元 CLI の対象にもなる

### レッスンの設定（`lesson`）

課題（Classrooms の item）に任意で持たせる。サーバーはコースの中身を知らないので、形と件数だけを確かめる。

| 項目 | 型 | 検証 |
|---|---|---|
| `courseId` | string | 必須。`^[a-z0-9][a-z0-9_-]{0,63}$`。`constructor` など `Object.prototype` の名前は使えない（チャレンジ ID も同じ。進み具合の map のキーにすると DynamoDB に保存できないため） |
| `challengeIds` | string[] | 必須。レッスンの順。1〜100 件・同じ形・重複なし |
| `requiredChallengeIds` | string[] | 任意（既定 `[]`）。`challengeIds` の中から・重複なし |
| `completion` | `{type: 'all'}` \| `{type: 'count', count}` | 任意（既定 `all`）。`count` は整数で「必須の数（最低 1）〜`challengeIds` の数」 |
| `submitWork` | boolean | 任意（既定 `false`）。レッスンのあとに作品の提出もする |
| `scoring` | `{total, requiredPoints, optionalPoints}` \| null | 任意。`total`（満点）は 0 より大きく 1000 以下、`requiredPoints`（必須を全部こなしたときの点）・`optionalPoints`（必須でないものの合計点）は 0〜`total`。得点はサーバーでは計算しない（進み具合から画面が機械的に出す・D10） |

### 作るもとにした標準課題（`standardSource`）

課題（Classrooms の item）とみんなの課題の item に任意で持たせる `{id, version}`（Issue #3035・EPIC #2086）。
どの標準課題（`assignments/<id>/assignment.json`）のどの版から作ったかを残す。GUI は先生の画面だけで、
これを使って `assignment.json` を読み、先生用の資料と新しい版の知らせを出す。先生用の資料そのものは保存しない
（生徒に返さないため）。そのため生徒の `GET /classrooms/{id}/assignment` には載せない。
ただし生徒の課題の一覧（`GET /classrooms/{id}/class-assignments`）の各行には、`{id, version}` だけを載せる
（Issue #3882。同じ授業日の課題を第何時の順に並べるため。標準課題は公開の教材で、id と版は先生用の資料ではない）。サーバーは標準課題の
中身を知らないので、形だけを確かめる（検証は `lambda/standard-source-lib.ts`）。

| 項目 | 型 | 決まり |
|---|---|---|
| `id` | string | 必須。小文字の英数字とハイフン（先頭は英数字）・128 文字まで。標準課題の `id` |
| `version` | string | 必須。`MAJOR.MINOR.PATCH`（数字だけ）・32 文字まで。標準課題の `version` |

ほかのキーは捨てる。作成・`PUT /assignment` で受け付け、送らなければ今までどおり（作成は保存しない・PUT は値を保つ）。
PUT の `null` で外す。複製・みんなの課題の共有（再スナップショットを含む）・取り込みで引き継ぐ。

### 2 つのタブで同時に作らないしくみ

標準課題の割り当て・「標準課題から作成」・Google Classroom からの取り込みは、どれも「サーバーにあるものを読む → 無いものを作る」。
2 つのタブが同時に動くと、どちらも同じものを「無い」と読み、2 つずつ作ってしまう。そこで、作っているあいだだけ、ブラウザの
Web Locks（`navigator.locks`）で鍵を持つ（`packages/scratch-gui/src/lib/classroom-tab-lock.js`）。サーバーは関わらない。

- 鍵は、先生（ログインの ID）と、作るものの種類（課題・クラス）ごとに 1 つ。鍵を取ってから、サーバーを読む。
- 取れなければ、待たずに何も作らず、ほかのタブで作っていることを伝える。
- タブを閉じる・落ちると、ブラウザが鍵を外す。古い印が残って作れなくなることはない。

| 入り口 | 作る処理 | 鍵の種類 |
|---|---|---|
| 一覧のカードの［続きを作る］・一覧の案内・取り込みの続き | `use-standard-assign.js` | 課題 |
| クラスの画面の「標準課題から作成」 | `use-teacher-groups.js` の `handleCreateFromStandard` | 課題 |
| Google Classroom から取り込む | `use-google-class-import.js` | クラス |

**防げない場合**（まれなので受け入れる）: 別の PC・別のブラウザ・シークレット ウィンドウから同時に作ったとき、共同の先生どうしが同じクラスに
同時に作ったとき、Web Locks の無い古いブラウザ。どれも、同時でなければ、サーバーを読んで見つけるので 2 つにならない。

### ClassroomGroups テーブル（クラス（学級）。旧称: 組）

```mermaid
erDiagram
    ClassroomGroups {
        string groupId PK "UUID"
        string teacherSub "先生の Subject ID (GSI)"
        string name "クラス名 (最大50文字, 例: 2年1組)"
        number year "年度 (2000-2100)"
        string status "active / archived"
        number schemaVersion "データモデル版 (v2 = クラス→課題モデル)"
        string_array topics "課題のトピック一覧 (最大20件)"
        string googleClassroomCourseId "GC コース紐づけ (クラス単位, 任意)"
        map googleClassroomLinkedBy "GC を紐付けた先生 {sub, email} (任意)"
        number studentCount "人数 (課題の座席数の真実, 任意)"
        string_array coTeacherEmails "クラス単位の共同管理者 (任意)"
        map genai "生成AI {enabled, service, url, confirmed} (#1275, 任意。未設定は無効)"
        map rubytee "ルビティー {enabled, confirmed} (#1275, 任意。未設定は無効)"
        map playShare "作品をスマホで見せる {enabled, enabledAt} (任意。未設定は切)"
        string section "セクション (任意, 例: 2年1組)"
        string todayAssignmentId "今日の課題 (任意)"
        map todayLessonChange "［今日の授業にする］で変えた授業日の控え (任意)。同じ日の決め直しで戻すのに使う"
        string createdAt "ISO8601"
        string updatedAt "ISO8601"
        number ttl "Unix timestamp (既定400日)"
    }
```

**GSI:** `teacherSub-index` — 先生のクラス一覧

#### クラス単位の AI 設定（`genai` / `rubytee`）

先生がクラスごとに「生徒に生成AIのリンクを見せるか」「ルビティーを使わせるか」を決める。

| 項目 | 値 | 検証 |
|---|---|---|
| `genai.enabled` | boolean（既定 false） | true にするには `service` と `confirmed: true` と `url` が要る |
| `genai.service` | `gemini` / `chatgpt` / `other` | それ以外（`claude` など 18 歳以上限定のサービスを含む）は 400 |
| `genai.url` | https の URL（最大 2048 文字） | http・不正な URL・18 歳以上限定サービスのホスト（`claude.ai` / `claude.com` / `anthropic.com`）は 400。省略すると `gemini` = `https://gemini.google.com/app`、`chatgpt` = `https://chatgpt.com/`（`service` を変えて `url` を省くと新しい既定に切り替わる） |
| `genai.confirmed` | boolean（既定 false） | 先生が利用規約（年齢制限など）を確認した印。先生向けの応答にだけ含める。`service` か `url` を変えて `confirmed` を送らないと false に戻る（確かめるのは、そのサービスの条件だから） |
| `rubytee.enabled` | boolean（既定 false） | — |
| `rubytee.confirmed` | boolean（既定 false） | 先生がルビティーを使わせる条件を確認した印。先生向けの応答にだけ含める。今は `enabled: true` に必須ではない（`{enabled: true}` だけでも保存できる） |

- 項目の無い既存のクラスは両方無効として返す（先生向け: `genai = {enabled:false, service:null, url:null, confirmed:false}`、`rubytee = {enabled:false, confirmed:false}`）。`confirmed` の無い既存のルビティー設定は `confirmed:false` として読む。
- `rubytee` も `genai` と同じく部分更新（`enabled` だけ送ると保存済みの `confirmed` は残る）。
- 生徒向け（lookup / join / verify-session）は課題が属するクラスの設定から `confirmed`（`genai` / `rubytee` とも）を除いて返す。

クラス（学級・Group）は**先生側の管理概念**で、1 つのクラスが年間の複数の課題（Classrooms レコード = 1 授業）を束ねる。生徒のモデル（課題ごとの参加コード + 匿名席番号）は不変。生徒にクラスのほかの課題を見せて移れるようにする設計は、下の「クラスの課題を選ぶ」。

- クラスは生徒の作品を持たないため、課題より長い**長期 TTL（既定400日 ≈ 年度 + バッファ、`GROUP_TTL_DAYS`）**
- クラスのアーカイブは表示上の整理。課題データ自体は 365 日 TTL で自然消滅する
- **前回コメント再掲**: クラスに属する課題に生徒が join すると、同じクラスの直近の授業（最大3回分遡る）で同じ席に返却されたコメントが `previousComment` として join レスポンスに載る（連休明けの個別リキャップ用）。前回授業の列挙は `groupId` 起点なので、前回を共同管理者が作っていても拾える
- **前回の提出物から続ける**（Issue #1201）: 同じ席番号の対応を使い、`GET /classrooms/{id}/continuable-submissions` が前回の課題での同じ席の提出物（と、この課題で自分が出した提出物）のダウンロード URL を返す。生徒が自分の提出物を取れる経路はこれだけ（先生の `GET /submissions` とは別）
- **⚠️ プライバシーの前提（席番号は匿名）**: 生徒は課題ごとに匿名の席番号で参加するだけで、本人を識別する情報は持たない。そのため「前回その席に座っていた生徒」と「今回その席に座った生徒」が同じ人だとはシステムは確かめられない。**同じクラスの次の課題で同じ席番号を選んだ別の生徒も、前回の提出物を読み込める**。これは前回コメント再掲（`previousComment`）と同じ範囲のリスクで、席番号を毎回同じにする運用（出席番号を使う）を前提にしている。別のクラスの課題・別の席の提出物は取れない
- **自分の提出のふりかえり**: `GET /classrooms/{id}/my-class-submissions` は、同じクラスの課題ごとに、自分の席（同じ席番号）の最新の提出の**画像（サムネイル・ブロック画像）とスプライト名・作品の名前（と、自分で書いたかの印）・提出日時・返却した提出の先生のコメント（と「もう一度」の印）・出し直す前のコメント**と、課題の説明（生徒が課題の画面で読むページの文）を返す。単元を通して自分の作品を見返すため。席は名前と結びつかないので、**その席に座った人が見られる**（前回の提出物から続けると同じ考え。上の「プライバシーの前提」）。そのため `.sb3`・ニックネームは返さず、ほかの席の提出・ほかのクラスの課題も返さない。作品の名前は、だれのために作ったかを思い出すために返す（続きから作る API も同じ席に返している）。生徒が書く文なので、人の名前が書かれることもありうる
- **他者参照のプライバシー**（Issue #1239）: `GET /classrooms/{id}/peer-submissions` は課題の `peerView` が許すときだけ、同じ課題の提出済みクラスメイトの**画像（サムネイル・ブロック画像）とスプライト名・席番号・提出日時だけ**を返す。作品をそのまま写せないよう `.sb3` は渡さず、誰の作品か分からないようニックネーム・作品名（と、自分で書いたかの印）・先生のコメントも返さない。先生は提出ごとに `hiddenFromPeers` で見せないようにできる（生徒が再提出しても引き継ぐので、出し直しで外せない）。別の課題の提出は（同じクラスでも）返さない

#### データモデル v2（クラス→課題モデル）

`schemaVersion: 2` = すべての課題がクラスに属し、クラス単位の GC 紐づけ・共同管理・人数が真実、という状態。Google Classroom の「クラス → 課題」構造に合わせた再構成で、既存データとは **冪等な bulk migration** で互換を取る:

- **`POST /classroom-groups/migrate`**（クラス一覧の初回表示時にクライアントが呼ぶ）: groupId の無い既存課題を className ごとに自動作成したクラスへ割当（年度は課題作成日の JST 4月区切りから推定、同名クラスがあれば再利用）。課題単位の GC courseId（最古優先・クラス側優先）/ coTeacherEmails（和集合）/ studentCount（最大値）をクラスへ引き上げ、schemaVersion=2 をスタンプ。移行済みデータでは何もしない
- **認可はクラス経由でも成立**（`canManageViaGroup` / `canManageGroup`）: クラスの所有者・クラス単位の共同管理者は、中のすべての課題を**一覧・作成・管理**できる（クラス単位の入口 `getManageableGroup` も同じ判定）。課題単位の旧 `coTeacherEmails` も引き続き有効（後方互換）
- **座席数はクラスの `studentCount` が真実**: 生徒の lookup / join はクラスの人数と課題側スナップショットの **max** を使う（人数を減らしても既存の着席と衝突しない増加方向のみの反映）。クラスの人数を変更するとクラス内のアクティブな課題へ波及するが、この列挙も `groupId` 起点なので共同管理者が作った課題の表示人数が古いまま残らない
- **クラス単位の列挙は必ず `groupId` 起点**（トピック追従・人数の波及・前回コメント再掲・同名課題のオートナンバリング）。クラスのオーナーの `teacherSub` で引くと、共同管理者が作った課題を取りこぼす。例外は **クラスに属さない（v1 の）課題**を扱う `POST /classroom-groups/migrate` で、そこは引く手がかりが呼び出し元の `teacherSub` しか無い
- **トピック**（`PATCH /classroom-groups/{groupId}/topics`、body `{action: add|remove|rename, name, to?}`）: クラスの `topics` 配列を管理。**rename / remove はクラス内の課題の `topic` へ一括追従**（rename は付け替え、remove は解除）。追従は `groupId` で課題を引くので、共同管理者が作った課題（`teacherSub` がクラスのオーナーと異なる）も取り残さない。課題の作成・更新で新しいトピック名を使うとクラスの一覧へ自動追加される
- **AI 評価の日次上限**: 先生ごとに `EVAL_DAILY_LIMIT`（既定 200 呼び出し/日。35 人のクラスの全員の採点 1 回 ≈ 4 呼び出しなので、クラスが 4〜6 つの先生が採点・コメント・基準づくりを何度かやり直しても足りる）を DynamoDB のアトミックカウンタ（`Classrooms` テーブルの予約キー `eval-quota#<teacherSub>#<日付>`、TTL 2 日）で永続的に強制。インスタンス内メモリの時間窓（`EVAL_RATE_LIMIT_*`）は高速な一次ゲートとして併用
- **課題の `topic` / `sortDate`**: `topic` はクラスのトピックへの文字列参照。`sortDate` は並び順キー（既定=作成日・自由変更可。生徒の課題の一覧にも授業日として出る）で、課題管理画面（先生の［授業］）はトピックごとに、生徒の課題の一覧と同じ並び（今日 → 授業日が今日より前の課題の新しい順 →「これからの課題」）で表示する（📌 が無いときは、授業日がいちばん近い課題（生徒の一覧の帯に出る課題）をいちばん上に置く。どちらのときも「今日の課題」の札を付ける。[［授業］の並び](screens/teacher-classwork.md#課題の並び)）。`sortDate` は「並べる鍵」と「授業日」を兼ねるので、授業日を未定にするときは `sortDate` を消さずに任意の `lessonDateUndecided: true` を付ける（#3481。標準課題から作った課題の授業日を未定にするため・#3470）。属性の無い課題は授業日が決まっているものとして扱う

#### クラスの課題を選ぶ（設計・EPIC #2704）

> **実装済み**（infra・生徒の画面・先生の画面）。生徒が 1 つの課題に参加したあと、同じクラス（学級）のほかの課題を一覧から選んで移れるようにする。
> 画面は [課題の一覧](screens/student-class-assignments.md)。人間と同意した動くモックアップは
> Issue #2986 に URL がある。infra の変更は、下の**後方互換な追加だけ**にする（削除・改名・必須化・応答の形の変更はしない）。

これまでの「クラスは先生側の管理概念で、生徒には見えない」は、この設計で次のように変わる。

- 生徒は、参加した課題が属する**クラスのアクティブな課題の名前・トピック・授業日（`sortDate`）・自分の状態**を見られる。
  参加コード・ほかの席の情報・先生の情報は見せない。クラスに属さない（v1 の）課題では、一覧は出さない（いまのまま）。
- **課題ごとの参加コードと、課題ごとの `ClassroomMemberships` の行はそのまま**（データの形を変えない）。クラスの参加コードは作らない。

##### 決めたこと

| 決めること | 決まり |
|---|---|
| クラスへの入り方 | 課題の参加コードで入る（いまのまま）。入った課題の `groupId` から、同じクラスのほかの課題も見せる |
| 出席番号 | **クラスで 1 つ**。最初に参加した課題で選んだ番号で、ほかの課題にも自動で入る（選び直さない）。移る先で番号が使用中なら（8 時間使われていない席は使える）409 で、GUI はいまの退室依頼の流れに入る |
| 一覧の中身と並び | 課題名・トピック・授業日・自分の状態（まだ / 取り組み中 / 提出済み / 返却）。トピックはクラスの `topics` の順（トピックなしは先頭）、トピックの中は**授業日の古い順**（標準課題から作った単元を上から順に進めるため） |
| 今日の課題 | 先生が決める（`todayAssignmentId`）。生徒の画面は**一覧の上に出すだけ**で、強制で切りかえない |
| 課題を移るとき | 未提出の作りかけがあれば GUI が確かめる（画面の決まり）。サーバーは移る前の課題の提出に触らず、行には移った印 `movedAt` だけを付ける |
| 先生の画面 | ［いまの様子］のタブで、座席ごとに「いま開いている課題」を見せる（`lastActiveAt` が 1 時間以内の課題。出席番号だけ） |
| 個人の情報 | 増やさない（出席番号とニックネームだけ） |

##### データの追加（どれも任意の項目）

| テーブル | 項目 | 中身 |
|---|---|---|
| `ClassroomGroups` | `todayAssignmentId` | 先生が決めた「今日の課題」の `classroomId`。無い・`null` なら決めていない |
| `ClassroomMemberships` | `classSeatId` | 同じ生徒が同じクラスの課題を移ったことを結ぶ、ランダムな ID（UUID）。参加（`POST /classrooms/join`）で作り（GUI が送ってきたらそれを使う。下）、移る（下の `switch`）ときに移った先の行へ写す。本人を識別する情報ではない（ブラウザに残す印） |

- `classSeatId` の無い既存の行は「移ってきた生徒の行ではない」として扱う（下の `switch` で 409 になる側）。
- 参加コードで入り直すたびに新しい `classSeatId` を作ると、前の週に入った課題へ戻るときに、自分の前の行と `classSeatId` が合わず 409 になる。
  そこで GUI は、クラスごとの `classSeatId` をこの PC に残し（`smalruby:classroom:classSeatIds`。`docs/classroom/screens/common.md` の「端末に残すもの」）、
  同じクラスの課題に**前回と同じ出席番号**で参加するときだけ `join` に送る（番号がちがえば送らない。共用の PC で前に使った別の生徒の印を渡さないため）。
  PC の localStorage が消えていれば新しい印になり、前の課題へ戻るときは 409 → いまの退室依頼の流れになる（いまの参加コードでの入り直しと同じ）。
- `todayAssignmentId` の課題がアーカイブされた・別のクラスへ移った・TTL で消えたときは、読むときに無いものとして扱う（書き直さない）。
  そのときは、決めていないときの決め方（授業日が今日・いちばん近い）に戻る。

##### API の追加

| Method | Path | 認証 | 説明 |
|---|---|---|---|
| `PATCH` | `/classroom-groups/{groupId}` | 先生 ID Token | 任意の `todayAssignmentId`（文字列か `null`）を受け付ける。文字列はそのクラスのアクティブな課題の `classroomId` でなければ 400。`null` で外す。送らなければ変えない。クラスの所有者と共同管理者が変えられる。`GET /classroom-groups` の各要素にも `todayAssignmentId`（無ければ `null`）を含める |
| `GET` | `/classrooms/{id}/class-assignments` | Session Token | 同じクラスのアクティブな課題の一覧。`{groupId, className, topics, todayAssignmentId, assignments: [{classroomId, name, topic, sortDate, status}]}`。`status` は自分の席番号での状態 `todo` / `inProgress` / `submitted` / `returned`。**参加コード・メンバー・提出の中身は返さない**。パスの課題とセッションの課題が違えば 401、課題が非 active なら 404、クラスに属さない課題は `{groupId: null, assignments: []}` |
| `POST` | `/classrooms/join` | 不要 | 任意の `classSeatId`（UUID の形の文字列）を受け付ける。参加コードの課題がクラスに属し、形が正しければ、新しく作らずにその値を行に書く（形がちがう・クラスに属さない課題なら無視して新しく作る）。席の取り合いの条件はいまのまま（`classSeatId` で使用中の席を取れるようにはしない）。応答に `classSeatId` を足す。送った `classSeatId` で入れたら、同じクラスのほかの生きた課題（直近に触れた 50 件まで。presence と同じ範囲）のうち、同じ `classSeatId` で kick されていない・まだ `movedAt` の無い行に、`switch` と同じく `movedAt` を条件付き（トークンが合い kick されていない）で書く。join は前の課題のトークンを受け取らないので、席番号ではなく `classSeatId` で前の行を見分ける（席番号が違っても書く）。読み書きに失敗しても参加は成功として返す（fail-open）。`classSeatId` を送らない・形がちがう（新しく作った）参加では探さない |
| `POST` | `/classrooms/{id}/switch` | Session Token | body `{toClassroomId}`。同じクラスのアクティブな課題へ、**同じ席番号・ニックネーム**で参加し、新しい `sessionToken` と、`POST /classrooms/join` と同じ形の応答を返す（`previousComment` などもふくむ。GUI は課題の一覧・クラスのストリームから移ったときの `previousComment` を出さない。移る前の同じ授業の課題のコメントになりやすいため。参加コードの URL で移ったときは join と同じく出す）。移った先の席の行が無い・kick の tombstone・同じ `classSeatId` の行なら参加させる（同じ `classSeatId` の行は使い直し、`lastActiveAt` と token を新しくする）。移った先の行を書いたあと、移る前の課題の自分の行に `movedAt`（移った時刻）を条件付き（トークンが合い kick されていない）で書く。条件で断られた・失敗したときも移動は成功として返す（付随の書き込みなので fail-open）。ほかの生徒が座っている（`classSeatId` が違う・無い）なら 409 `{reason: 'seat-taken', seatNumber}`（GUI は退室依頼の流れへ）。席番号は移る先の座席数（`seatCountFor`）で `join` と同じく確かめ、超えていれば 400。別のクラスの課題・非 active・存在しない課題は 404、パスの課題とセッションの課題が違えば 401。移る前の課題の行（`movedAt` のほか）・提出は変えない（戻ってきたときに `classSeatId` で使い直す） |
| `POST` | `/classrooms/{id}/switch/kick-request` | Session Token | body `{toClassroomId, reason?}`。`switch` が 409 のとき、移る先の課題の同じ席番号を空けてもらう依頼を先生に送る（中身は `POST /classrooms/lookup/kick-request` と同じ記録を作り、`{requestId}` を返す）。生徒は移る先の参加コードを知らないので、参加コードの代わりにセッションと `toClassroomId` で課題を決める。承認・却下は下の `switch/kick-request/{requestId}` で見張る（いまの見張りは参加コードの `lookup` を使うので、参加コードを知らない移る先には使えない）。承認されたら `switch` をもう一度呼ぶ。別のクラスの課題・非 active は 404 |
| `GET` | `/classrooms/{id}/switch/kick-request/{requestId}?toClassroomId=` | Session Token | 移る先への退室依頼の見張り。`{seatFree, requestActive}` を返す（`seatFree` は移る先の同じ席番号に、kick の tombstone と 8 時間使われていない行を除く行が無い。`requestActive` はその依頼がまだ `ClassroomKickRequests` にある）。いまの `lookup` の `takenSeats` と `activeKickRequestIds` から GUI が読むのと同じ判断を、移る先の課題 1 つの同じ席番号だけについて返す（ほかの席・依頼の一覧は返さない）。`seatFree` なら承認、`requestActive` が false で席が空いていなければ却下か期限切れ。別のクラスの課題・非 active は 404、パスの課題とセッションの課題が違えば 401 |
| `DELETE` | `/classrooms/{id}/switch/kick-request/{requestId}?toClassroomId=` | Session Token | 待つのをやめる（自分の席番号の依頼だけ）。もう無い依頼でも 204 |
| `GET` | `/classroom-groups/{groupId}/presence` | 先生 ID Token | ［いまの様子］のため。クラスのアクティブな課題のメンバーのうち `lastActiveAt` が 1 時間以内のものを席番号ごとにまとめ、いちばん新しいものを返す: `{seats: [{seatNumber, classroomId, lastActiveAt}]}`。`movedAt` のある行は数えない（下記）。**ニックネームは返さない**。クラスの所有者と共同管理者だけ。30 秒ごとに読まれるので、読むのはアクティブな課題のうち**直近に触れた 50 件まで**（`GET /kick-requests/pending` と同じ上限）を、課題ごとに `ClassroomMemberships` をキー Query する（Scan しない・インデックスを足さない） |
| `POST` | `/classrooms/verify-session` | Session Token | 応答に任意の `todayAssignmentId` を足す（課題が属するクラスの値。読むときに無効なら `null`）。生徒の画面に「今日の課題」のお知らせを出すため。**問い合わせの回数は増やさない**（いまの verify-session の時に届く） |

- `status` の決め方（席番号は匿名なので、ほかの課題の同じ席番号の記録を「自分の」として読む。前回の提出物から続ける・前回コメント再掲と同じ範囲の前提。下の「プライバシーの前提」）:
  1. その課題の同じ席番号の提出（`uploading` を除く。確定した提出だけ）があり、返却されている → `returned`
  2. 提出がある → `submitted`
  3. 同じ `classSeatId` の参加の行がある（kick の tombstone を除く） → `inProgress`
  4. どれも無い → `todo`
- 列挙はほかのクラス単位の処理と同じく `groupId` 起点で、`queryAll` で最後のページまで辿る。
- 移る前の課題の行とトークンは残る（同じ `classSeatId` で戻れるように）。そのため、前の課題のトークンを持つ別のブラウザの画面が verify-session を呼ぶと、前の行の `lastActiveAt` が新しくなる。これで［いまの様子］が前の課題に戻らないよう、移るときに前の行へ `movedAt` を書き、`presence` はその行を数えない。verify-session（`lastActiveAt` の更新）は `movedAt` を消さない。印は、その課題へ戻る移動・参加し直し（どちらも行をまるごと書き直す）と、席を立つ（行を消す）で消える。前のデプロイの行には印が無く、これまでと同じに動く。移ったあとも生徒が別のブラウザで前の課題を本当に使い続けると、先生の画面では移った先にいるように見える（いちばん新しい「移る」の操作を正とする）。
- 移ると、移る前の課題の自分の行に「移った」印 `movedAt` が付く（行とトークンは残す）。members の API はこの値を返し、先生の画面の着席の判定（`isMemberSeated`）は `movedAt` のある行を「着席中」に数えない。そのため、移る前の課題のメンバータブ・状況のパネルでは、移ったすぐあとから「未着席」になる。移って戻る・参加し直すと行が書き直されて印は消える。いまどの課題にいるかは［いまの様子］（上の `presence`。席ごとにいちばん新しい課題。`movedAt` のある行は数えない）で見る。
- `switch` の席の取り合いは、`join` と同じ条件付き書きこみ（`attribute_not_exists(memberId) OR kicked = :kicked OR classSeatId = :csid OR lastActiveAt <= :staleBefore`）で行う。
- 課題ごとの座席数・kick・退室依頼・提出のデータの形は変えない。退室依頼の記録（`ClassroomKickRequests`）の形も変えない。移る先への依頼は上の `switch/kick-request` で作る（参加コードを生徒に渡さないため）。

### AI 評価支援（evaluate）

先生の評価作業を支援する。**AI は判定者ではなく提案者**: 全結果に機械シグナルを引用した根拠と needsReview フラグが付き、先生が UI で確認・修正・承認してはじめて記録される。

- 入力: 課題名/課題文 + 評価軸（1〜6、grade モードのみ必須）+ 厳しさ（lenient/standard/strict）+ 較正サンプル（先生が採点した実例、最大5件）+ 提出（席番号・シグナル・擬似コード最大4000字）
- 入力（`grade` の追加分・どれも任意で、無ければいままでどおり）: `starterPseudocode`（スターターの擬似コード・4000字で切る）、`rubricLevels`（`[{grade, text}]`・最大4・text 500字。送ると評価軸 `rubricAxes` は省略できる）、`examples`（先生が評価した正解の例 `[{seatNumber, grade, reason, group, code}]`・最大20・reason 300字・group 80字・code 4000字で切る）。スターターがあるときは「足した・変えたところを見る」、新しい入力があるときは「同じ形の作品は同じ評価」をプロンプトで指示する。正解の例はプロンプトで「正解の例1」「正解の例2」…（並び順の番号）と書き、`seatNumber` は出さない（別のクラスからコピーした基準の例は、そのクラスの出席番号を持つため）。grade / rubric / fairness では、理由や質問で例に触れるときは例の番号で呼び、出席番号で呼ばないよう指示する。fairness の `seatNumbers` には提出作品の出席番号だけを入れ、例は入れないよう指示する
- モード別の入力と応答:

  | mode | 必須の入力 | 任意の入力 | 応答 |
  |---|---|---|---|
  | `grade` | `submissions`（1〜10）、`rubricAxes`（1〜6。`rubricLevels` があれば 0〜6） | `assignmentName` / `assignmentText` / `strictness` / `samples` / `starterPseudocode` / `rubricLevels` / `examples` | `{mode, results: [{seatNumber, grade, reason, needsReview}]}` |
  | `comment` | `submissions`（1〜10） | `assignmentName` / `assignmentText` / `starterPseudocode` | `{mode, results: [{seatNumber, comment}]}` |
  | `describe` | `submissions`（1〜10。いくつかの作品）。`starterPseudocode` があるときは `submissions` は 0〜10 でよい | `starterPseudocode` / `assignmentName` / `assignmentText` | `{mode, description}`（1000字まで） |
  | `rubric` | `examples`（1〜20・理由つき） | `assignmentName` / `assignmentText` / `starterPseudocode` / `rubricLevels`（いまの基準） | `{mode, levels: [{grade, text}]}`（S→C の順。AI が書かなかった評価は入らない） |
  | `fairness` | `examples`（1〜20）、`groups`（1〜20 個の `{name, seatNumbers, submissions}`。`seatNumbers` は 200 まで、`submissions` は全体で 20 まで） | `assignmentName` / `assignmentText` / `starterPseudocode` / `rubricLevels` | `{mode, checks: [{question, options, seatNumbers}]}`（最大10。`seatNumbers` は送った例・まとまりに出てくる席だけ。選択肢が 2 つ未満の質問は落とす） |

- `describe` は作品の有無でプロンプトを変える。作品があるときは、スターターに足したこと・変えたことの共通点から読み取り、先生が「合っていますか？」と確かめるための案（常体）を書く（採点の［基準］タブ）。作品が 0 件のとき（課題の［説明］タブで、まだ提出が無いとき）は、スターターから生徒に何を作らせるのかを読み取り、**生徒に見せる課題の説明**の案を書く（中学生向けの「〜しよう」の呼びかけ・300字以内・1 行目は 40 字以内の見出し）。使ってよい書式は、生徒の画面でそのまま出せる「・」「1.」の箇条書き・`*ことば*`・空行だけ（[課題のページの書き方](screens/student-assignment-panel.md#課題のページの書き方)）。スターターも作品も無いときは 400
- 応答はモードごとの JSON スキーマ（`evaluationOutputSchema`）を structured outputs（`output_config.format`）で指定して受け取り、さらにサーバーで各項目を検査する。テキストはすべての text ブロックをつなげて読む（モデルが thinking ブロックを先に返すことがあるため）。応答が読めないときは 502 `AI_RESPONSE_INVALID`。入力の検査は回数を数える前に行う（不正な本文で 1 日の回数を減らさない）
- モデル: `CLAUDE_MODEL`（既定 `claude-sonnet-5-5`。Haiku では同じ形の作品に違う評価が付いたため）。システムプロンプトに prompt caching（ephemeral）を適用し、同一課題のチャンク分割呼び出しでキャッシュを共有（スターター・基準・正解の例はシステムプロンプトに入れる）
- Claude は Anthropic の TypeScript SDK（`@anthropic-ai/sdk`）で呼ぶ。`ANTHROPIC_FEDERATION_RULE_ID` / `ANTHROPIC_ORGANIZATION_ID` / `ANTHROPIC_SERVICE_ACCOUNT_ID`（+ 任意の `ANTHROPIC_WORKSPACE_ID`）がそろえば Workload Identity Federation（Lambda の実行ロールの JWT を AWS STS `GetWebIdentityToken` で取り、短期トークンに交換）で呼ぶ。静的な API キーの経路は無い。値がそろわないステージではエンドポイントは 503（機能無効）。設定は `docs/infra/claude-api-wif.md`
- 1 回の呼び出しは 25 秒で打ち切り（API Gateway の 30 秒の上限より前）・再送しない。タイムアウトは 504 `AI_TIMEOUT`、Claude のエラーと WIF の交換の失敗は 502 `AI_API_ERROR`
- CloudWatch に `classroom_evaluate` イベント（トークン数・キャッシュヒット）を構造化ログ出力
- 成功した応答には、モードごとの項目に加えて `quota: {used, limit, resetsAt}` が付く。`used` はこの呼び出しを数えたあとの今日の回数（`limit` を超えない）、`limit` は `EVAL_DAILY_LIMIT`、`resetsAt` は数え直しになる次の日本時間の 0 時の ISO 文字列（1 日の上限は日本の日付で数える。理由は `docs/adr/0004-daily-limits-reset-at-jst-midnight.ja.md`）。上限を超えた呼び出しは 400 で、`quota` は付かない。画面を開いたときなど、数を増やさずに読むときは `GET /teacher/evaluation-quota`（同じ形の `quota`）

### 課題の採点（grading）

課題ごとの採点（基準・各席の評価・確定）。採点の画面が読み書きする。

```
grading = {
  rubric: { levels: [{grade: "S"|"A"|"B"|"C", text}], examples: [{seatNumber, grade, reason, group, code}], updatedAt } | null,
  grades: { "<席番号>": { grade: "S"|"A"|"B"|"C", reason, source: "ai"|"teacher", group?, needsReview? } },
  confirmedAt: string | null,
  updatedAt
}
```

- 大きさ: `grades` は 200 席まで（キーは席番号の数字）、`reason` 300字、`levels` は 4 つまで（評価の重複なし）・`text` 500字、`examples` 20 件・`code` 4000字・`group` 80字（`grades` の `group` も 80字）。超えると 400（切り詰めない）。さらに全体を JSON にして 350KB を超えると 400（上の上限をすべて日本語で埋めると DynamoDB の 1 項目 400KB を超えるため）
- `rubric.updatedAt` は `rubric` を保存したときにサーバーが付ける（送った値は使わない）。`updatedAt` はどの保存でも進む
- **置き場所**: `Classrooms` テーブルの予約キー `grading#<classroomId>` の項目（`eval-quota#` と同じ形）。課題の項目の属性にしないのは、`Classrooms` の GSI がすべて ALL 射影で、課題一覧の Query のたびに採点まで読むことになり、課題の項目の 400KB をページ・レッスンの設定と分け合うことにもなるため。この項目は `teacherSub` / `joinCode` / `groupId` を持たないので GSI には載らない。`ttl` は保存のたびに課題の `ttl` を写す（課題と一緒に消える）
- 保存は送ったキーだけを `SET` する（別の画面が別のキーを保存しても上書きし合わない）
- 削除スナップショット: TTL で消えると `ddb-archive/classrooms/grading#<classroomId>.json` に退避される。`bin/restore-classroom` は課題だけを戻すので、採点を戻すときはこのファイルを手で入れる

### 課題コンテンツ（assignment）

課題（1 授業）には任意で**課題コンテンツ**を持たせられる。先生が編集し、参加済みの生徒が読む。プログラム配付を自動化するための仕組み（生徒は参加するだけで課題とスターターが手に入る）。

- `pages`: （数行テキスト + 画像1枚）× 最大10ページ。テキストは1ページ500文字まで
- `starterKey`: スタータープロジェクト（.sb3）の S3 キー。1課題に1つ
- 画像は `image/png` / `image/jpeg` のみ。オブジェクトは `{classroomId}/assignment/` プレフィックスに置かれ、編集で参照されなくなったものは best-effort で削除される
- `PUT` は `pages` の各要素に `newImage`（新規アップロード。MIME 指定）か `imageKey`（既存維持）を指定し、`newStarter` / `keepStarter` でスターターを制御する。レスポンスの Presigned URL にクライアントが直接 PUT する（提出フローと同型）
- `GET` は生徒（Session Token）と先生（ID Token）の両対応。トークンに `.` を含むかで判別する（Session Token は UUID、ID Token は JWT）

### S3 オブジェクト構造

```
smalruby-classroom-submissions-{stage}/
  {classroomId}/
    assignment/
      image-{uuid}.png|.jpg  ← 課題ページの画像
      starter-{uuid}.sb3     ← スタータープロジェクト
    {submissionId}/
      project.sb3           ← Scratch 3 プロジェクトファイル
      thumbnail.png          ← プロジェクトサムネイル
      screenshot-0.png       ← スクリーンショット (0-indexed)
      screenshot-1.png
      ...
  play/
    {shareId}/
      project.sb3           ← スマホで見せる作品（1 日の lifecycle。やめた・出し直したときはすぐ消す）
```

## TTL (自動削除)

| 項目 | 有効期間 (prod) | 有効期間 (stg) |
|------|----------------|---------------|
| 課題（`Classrooms`） | 365日（作った日から。年度のあいだ持つ） | 1日 |
| メンバー | 課題の期限まで（書くたびに「いまから 365 日」と課題の ttl の早いほう） | 同左 |
| 提出 | 課題の期限まで（同上） | 同左 |
| レッスンの進み具合 | 課題の ttl を写す | 同左 |
| 削除スナップショット（`ddb-archive/`） | 行が消えてから `AFTER_EXPIRY_RETENTION_DAYS`（90日） | 同左 |
| 作品・課題のファイル | 行が消えてから `AFTER_EXPIRY_RETENTION_DAYS`（90日。archiver が印のタグを付ける） | 同左 |
| S3 のすべてのファイルの上限 | 置いた日から `ARCHIVE_RETENTION_DAYS`（455日） | 同（stg は 30日） |
| スマホで見せる共有の記録（`ClassroomPlayShares`） | 出してから、確定までの 30 分 + 期限（60分）+ 1 分 | 同左 |
| スマホで見せる作品（`play/`） | 1日 | 同左 |

ユーザーがアクセスできるのは **メタデータ（DynamoDB）が生きている TTL 期間内のみ**（presigned URL はメタデータからのみ発行される）。TTL 後の約 90 日は運用者のみが復元に使える（下記）。

席と提出の行は、課題の行より長く残さない。新しく書く ttl（参加・席の移動・verify-session での延長・提出）は、課題の ttl を上限にする。課題の行が消えたあとに、提出（先生のコメントを含む）や席の行だけが残らないようにするため。上限を入れる前に書いた行はそのまま残る（最後の提出・参加から 365 日。いずれ verify-session などで書きなおされれば、課題の期限にそろう）。

## 削除スナップショットと長期保持（期限切れ復元の最後の砦）

「期限が切れたが、どうしても復元してほしい」という問い合わせに応えるための仕組み（EPIC #1049 D7）。

- `Classrooms` / `ClassroomMemberships` / `ClassroomSubmissions` / `ClassroomGroups` / `ClassroomLessonProgress` に DynamoDB Streams（OLD_IMAGE）を有効化。`ClassroomKickRequests`（1時間 TTL の一時データ）は対象外
- **`ClassroomArchiver-{stage}`** Lambda が REMOVE イベント（TTL 削除・明示削除の両方）を受け、削除されたアイテムを JSON で S3 に退避:
  - `ddb-archive/classrooms/{classroomId}.json`
  - `ddb-archive/memberships/{classroomId}/{memberId}.json`
  - `ddb-archive/submissions/{classroomId}/{submissionId}.json`
  - `ddb-archive/groups/{groupId}.json`
  - `ddb-archive/lesson-progress/{classroomId}/{memberId}.json`
  - `eval-quota#` プレフィックスのカウンタ行と、Memberships の `kicked#` 区画（kick marker）はスキップ
  - 課題の採点（`grading#<classroomId>`）は `ddb-archive/classrooms/grading#<classroomId>.json` に退避される
- イベントソースは REMOVE のみのフィルタ（`Classrooms` だけは INSERT も。下記）+ `bisectBatchOnError` + 有限リトライ（不正レコード 1 件で shard が詰まらない設計。S3 の書き込み・置き直しの失敗のみ throw して再試行）
- **作品のファイルの印**: S3 のライフサイクルは置いた日から数えるので、そのままでは遅く出した作品ほど長く残る。そこで archiver は、行が消えたときにファイルを自分自身へコピーして置き直し（時計が戻る）、タグ `classroom-retention=expired` とメタデータ `expired-at` を付ける。タグで絞ったライフサイクルの規則が、`AFTER_EXPIRY_RETENTION_DAYS`（既定 90 日）後に消す
  - 提出の行の REMOVE → `{classroomId}/{submissionId}/` の下
  - 課題の行（`joinCode` を持つ行）の REMOVE → `{classroomId}/assignment/` の下（スターターと画像）
  - 印がもう付いているファイルは置き直さない（再試行で期限を延ばさない）。差し替えで先に消えたファイルは飛ばす
  - **復元**（`bin/restore-classroom`・admin の期限切れ復元）が課題の行を書きもどすと、`Classrooms` の INSERT を受けて `{classroomId}/` の下の印を外す（置き直して、455 日の上限の規則だけが残る）。新しく作った課題にはファイルが無いので、何も起きない
- S3 lifecycle（`smalruby-classroom-submissions`）の規則は 3 つ。どれか早いものが効く
  - すべてのファイル: 置いた日から `ARCHIVE_RETENTION_DAYS`（既定 455 日、`CLASSROOM_TTL_DAYS` 以上必須 — スタックがガード）。上限
  - `ddb-archive/`: 置いた日（= 行が消えた日）から `AFTER_EXPIRY_RETENTION_DAYS`（既定 90 日）
  - タグ `classroom-retention=expired`: 印を付けた日（= 行が消えた日）から `AFTER_EXPIRY_RETENTION_DAYS`
- 復元手順は `docs/classroom/operations.md`（運用者向け）

## CORS

| Stage | 許可オリジン |
|-------|------------|
| stg | `https://smalruby.app`, `https://smalruby.jp`, `http://localhost:8601`〜`8610`, `https://preview.smalruby.app`（ブランチプレビュー） |
| prod | `https://smalruby.app`, `https://smalruby.jp` |

許可ヘッダー: `Content-Type`, `Authorization`, `X-Google-Access-Token`

## レート制限

参加エンドポイント (`/classrooms/lookup`・`/classrooms/join`・席を待つ依頼と取り消しの `/classrooms/lookup/kick-request`) にはIPベースのレート制限があります。学校は全員が同じ IP なので、1 クラスが一度に開き（40 人 × 2 回）、席を待つ生徒が 5 秒ごとに見張っても（1 人 12 回/分）届かない回数にします。

| 項目 | prod | stg |
|------|------|-----|
| ウィンドウ | 60秒 | 30秒 |
| 最大リクエスト数 | 200回 | 100回 |
| 実装方式 | Lambda インメモリ Map | 同左 |

レッスンの進み具合の送信（`PUT /classrooms/{id}/lesson-progress`）は席（課題 × 席）ごとに 60 秒 20 回まで（`LESSON_PROGRESS_RATE_LIMIT_WINDOW_SECONDS` / `LESSON_PROGRESS_RATE_LIMIT_MAX`・Lambda インメモリ Map）。

作品をスマホで見せる API は、QR と合言葉で同じ上限にし、別々に数える（片方が埋まっても、もう片方は使える）。超えると 429。
学校は全員が同じ IP なので、40 人のクラスが一斉に開いても（1 台 2 回で 1 分に 80 回）届かない回数にする。

| パス | IP ごと（Lambda インメモリ） | API Gateway（ルートごと・全体・毎秒 / バースト） |
|------|------|------|
| `/play/open`・`/play/start`（QR） | 60 秒 200 回 | prod 20 / 40、stg 10 / 20 |
| `/play/code/open`・`/play/code/start`（合言葉） | 60 秒 200 回 | prod 20 / 40、stg 10 / 20 |

合言葉は 32^8（約 1.1 兆）通り。2 つのルートの制限いっぱいの毎秒 40 回で試しつづけ、同時に 1,000 個が見せられているとしても、どれかに当たる見込みは 1 時間で約 0.013%（1 日で約 0.3%）。当たっても、開けるのは題と作品だけ。
出す API は、1 人 60 秒 20 回まで。

## メンバー一覧の `aiUsage`（ルビティーの上限）

`GET /classrooms/{id}/members` の `members[]` には任意のフィールド `aiUsage` が付く（既存のフィールドは同じ）。
rubytee relay（`infra/smalruby-rubytee-relay`）が書く表を**読み取り権限だけ**で読む（詳細は `docs/rubytee/README.md`
の「利用の集計・席ごとの状況」）。relay の `classroom` = この課題の `classroomId`、`seat` = 出席番号の数字。

```jsonc
"aiUsage": {
  "takeover": {              // 「ルビティーにまかせる」の上限（1 席ごと）
    "used": 12,              // 今の窓で使った回数（窓が終わっていれば 0）
    "limit": 40,             // 上限（relay が書いた値）
    "windowMinutes": 35,
    "resetAt": "2026-11-01T10:15:00+09:00",   // 窓が終わる時刻。使っていなければ null
    "limited": false         // used >= limit
  },
  "today": {                 // 今日（日本時間）の回数
    "takeover": { "requests": 15, "rateLimited": 0, "succeeded": 14, "failed": 1 },
    "chat":     { "requests": 3,  "rateLimited": 0, "succeeded": 3,  "failed": 0 }
  }
}
```

- 席に記録が無ければ `used: 0` / `resetAt: null`、`today` の各値は 0。
- Ruby タブのルビティー（`chat`）は、旧チャットを止めたので、いまは増えない。IP 単位の上限だったため、1 席ごとの残りは無く `today` の回数だけ。
- 読み取りは 1 課題あたり `BatchGetItem`（100 席ごと）+ `Query` 1 回。relay の表が読めない・Lambda の環境変数
  `RUBYTEE_RATE_LIMIT_TABLE_NAME` / `RUBYTEE_USAGE_TABLE_NAME` が空のときは **`aiUsage: null`** で、メンバー一覧は
  ふつうに返す（fail-open）。
- `BatchGetItem` が `UnprocessedKeys` を返したとき（混雑時）も**再試行せずクラス全体を `aiUsage: null`** にする。
  一時的に全員分が見えなくなるのは許容する（授業中の応答を遅らせない。方針は `.claude/rules/infra/development.md`
  の「混雑・障害時の劣化」）。
- 組み立ては `lambda/ai-usage-lib.ts`（純粋関数）。キーの形は relay の `lambda/takeover.ts` と対で変える。
