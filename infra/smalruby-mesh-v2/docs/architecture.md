# Mesh v2 アーキテクチャドキュメント

このドキュメントは、Mesh v2 のシステムアーキテクチャ、データフロー、テーブル設計、リゾルバー処理フローを説明します。

## システム構成図

```mermaid
graph TB
    Client[Smalruby3 Client<br/>scratch-vm]

    subgraph "AWS Cloud"
        AppSync[AWS AppSync<br/>GraphQL API]

        subgraph "Data Layer"
            DynamoDB[(DynamoDB<br/>Single Table Design)]
        end

        subgraph "Compute Layer"
            JSResolver[AppSync JS Resolvers<br/>APPSYNC_JS 1.0.0]
            Lambda[Lambda Functions<br/>Ruby 4.0]
        end

        subgraph "Monitoring"
            CloudWatch[CloudWatch<br/>Logs & Metrics]
            XRay[X-Ray<br/>Tracing]
        end
    end

    Client -->|HTTPS/WebSocket| AppSync
    AppSync --> JSResolver
    AppSync --> Lambda
    JSResolver --> DynamoDB
    Lambda --> DynamoDB
    AppSync --> CloudWatch
    AppSync --> XRay
    JSResolver --> CloudWatch
    Lambda --> CloudWatch
```

### コンポーネント説明

#### AWS AppSync
- **役割**: GraphQL API のエンドポイント
- **機能**:
  - Query/Mutation 処理
  - WebSocket Subscriptions
  - API Key 認証
  - リアルタイムデータ配信

#### AppSync JavaScript Resolvers
- **言語**: APPSYNC_JS 1.0.0
- **役割**: 軽量な CRUD 操作とパイプライン処理
- **例**:
  - `Query.listGroupsByDomain`
  - `Mutation.joinGroup`
  - Pipeline Functions (checkGroupExists, updateNodeTTL)

#### Lambda Functions (Ruby 4.0)
- **言語**: Ruby 4.0
- **アーキテクチャ**: Hexagonal Architecture（Ports & Adapters）
- **役割**: 複雑なビジネスロジック
- **例**:
  - グループ作成の冪等性処理
  - ハートビート更新とTTL管理

#### DynamoDB
- **設計**: Single Table Design
- **特徴**:
  - スケーラブル
  - 低レイテンシ
  - TTL による自動削除
  - GSI（Global Secondary Index）によるクエリ最適化

#### CloudWatch & X-Ray
- **CloudWatch Logs**: リゾルバーログ、Lambda ログ
- **CloudWatch Metrics**: API 呼び出し数、エラー率、レイテンシ
- **X-Ray**: 分散トレーシング、パフォーマンス分析

## データフロー図

### ドメイン作成フロー

```mermaid
sequenceDiagram
    participant Client
    participant AppSync
    participant Resolver
    participant DynamoDB

    Client->>AppSync: createDomain mutation
    AppSync->>Resolver: JS Resolver
    Resolver->>Resolver: ctx.request.headers["x-forwarded-for"]<br/>でソースIP取得
    Resolver-->>AppSync: ドメイン文字列（グローバルIP）
    AppSync-->>Client: ドメイン文字列
```

### グループ作成・参加フロー

```mermaid
sequenceDiagram
    participant Host as Host Client
    participant Member as Member Client
    participant AppSync
    participant Lambda
    participant DynamoDB

    Host->>AppSync: createGroup(name, hostId, domain)
    AppSync->>Lambda: Lambda Resolver
    Lambda->>DynamoDB: Query: 既存グループ確認<br/>(hostId + domain)
    alt 既存グループあり
        DynamoDB-->>Lambda: 既存グループ
        Lambda-->>AppSync: 既存グループを返す（冪等性）
    else 既存グループなし
        Lambda->>DynamoDB: PutItem: 新規グループ作成
        DynamoDB-->>Lambda: Success
        Lambda-->>AppSync: 新規グループ
    end
    AppSync-->>Host: Group (expiresAt, intervalSeconds)

    Member->>AppSync: joinGroup(groupId, nodeId, domain)
    AppSync->>DynamoDB: Pipeline: checkGroupExists
    alt グループ存在
        DynamoDB->>DynamoDB: PutItem: ノード登録
        DynamoDB-->>AppSync: Node
        AppSync-->>Member: Node (expiresAt, intervalSeconds)
    else グループなし
        DynamoDB-->>AppSync: GroupNotFound error
        AppSync-->>Member: Error
    end
```

### センサーデータ送信フロー

```mermaid
sequenceDiagram
    participant Node1 as Node 1 (送信)
    participant Node2 as Node 2 (購読)
    participant AppSync
    participant Resolver
    participant DynamoDB
    participant Subscription

    Node2->>AppSync: subscribe: onMessageInGroup(groupId, domain)
    AppSync->>Subscription: WebSocket接続確立

    Node1->>AppSync: reportDataByNode(nodeId, groupId, domain, data)
    AppSync->>Resolver: JS Resolver
    Resolver->>DynamoDB: Query: checkGroupExists
    alt グループ存在
        Resolver->>DynamoDB: UpdateItem: 送られた変数だけを保存
        DynamoDB-->>Resolver: Success
        Resolver-->>AppSync: MeshMessage
        AppSync->>Subscription: Publish: onMessageInGroup (nodeStatus)
        Subscription-->>Node2: MeshMessage（リアルタイム配信）
        AppSync-->>Node1: MeshMessage（レスポンス）
    else グループなし
        Resolver-->>AppSync: GroupNotFound error
        AppSync-->>Node1: Error
    end
```

### イベント送信フロー（バッチ）

```mermaid
sequenceDiagram
    participant Node1 as Node 1 (送信)
    participant Node2 as Node 2 (購読)
    participant AppSync
    participant Resolver
    participant DynamoDB
    participant Subscription

    Note over Node1,Subscription: WebSocket プロトコル使用時

    Node2->>AppSync: subscribe: onMessageInGroup(groupId, domain)
    AppSync->>Subscription: WebSocket接続確立

    Node1->>AppSync: fireEventsByNode(nodeId, groupId, domain, events[])
    AppSync->>Resolver: JS Resolver
    Resolver->>DynamoDB: Query: checkGroupExists
    alt グループ存在
        Resolver->>DynamoDB: (None DataSource): Skip persistence
        Resolver-->>AppSync: MeshMessage
        AppSync->>Subscription: Publish: onMessageInGroup (batchEvent)
        Subscription-->>Node2: MeshMessage（リアルタイム配信）
        AppSync-->>Node1: MeshMessage（レスポンス）
    else グループなし
        Resolver-->>AppSync: GroupNotFound error
        AppSync-->>Node1: Error
    end
```

### イベント通信フロー（ポーリング、issue #554 で `pollGroupData` に統合）

```mermaid
sequenceDiagram
    participant Node1 as Node 1 (送信)
    participant Node2 as Node 2 (受信)
    participant AppSync
    participant Resolver
    participant DynamoDB

    Note over Node1,DynamoDB: ポーリング プロトコル使用時

    Node1->>AppSync: recordEventsByNode(nodeId, groupId, domain, events[])
    AppSync->>Resolver: JS Resolver (Pipeline)
    Resolver->>DynamoDB: checkGroupExists
    Resolver->>DynamoDB: BatchWriteItem: イベント保存 (TTL 10秒)
    DynamoDB-->>Resolver: Success
    Resolver-->>AppSync: RecordEventsPayload (nextSince)
    AppSync-->>Node1: Response

    loop 2秒間隔
        Node2->>AppSync: pollGroupData(groupId, domain, since)
        AppSync->>Resolver: JS Pipeline Resolver
        Note over Resolver,DynamoDB: Function 1: fetchEventsForPoll
        Resolver->>DynamoDB: Query: pk=GROUP#id@domain AND sk > EVENT#since
        DynamoDB-->>Resolver: events
        Note over Resolver,DynamoDB: Function 2: fetchNodeStatusesForPoll
        Resolver->>DynamoDB: Query: pk=DOMAIN#domain AND begins_with(sk, GROUP#id#NODE#)
        DynamoDB-->>Resolver: nodeStatuses
        Resolver-->>AppSync: PollGroupData { events, nodeStatuses }
        AppSync-->>Node2: Response
    end
```

ポーリング クライアントは旧来の `getEventsSince` (2s) + `listGroupStatuses`
(15s, `startPeriodicDataSync` 経由) の 2 系統リクエストを送る代わりに、
`pollGroupData` を 2 秒間隔で呼ぶことで events と nodeStatuses を同時取得
する。AppSync 課金は **Pipeline Resolver 全体で 1 op**。WebSocket モード
では subscription + 15 秒間隔の `listGroupStatuses` を引き続き使用 (フォール
バック用途)。

### イベント通信フロー（ポーリング、旧設計 — `getEventsSince` 単体）

旧クライアント・デバッグ・テスト用途では引き続き利用可能（後方互換）:

```mermaid
sequenceDiagram
    participant Node2 as Node 2 (受信)
    participant AppSync
    participant Resolver
    participant DynamoDB

    loop 2秒間隔（旧）
        Node2->>AppSync: getEventsSince(groupId, domain, since)
        AppSync->>Resolver: JS Resolver (Unit)
        Resolver->>DynamoDB: Query: pk=GROUP#id@domain AND sk > EVENT#since
        DynamoDB-->>Resolver: Items (Event[])
        Resolver-->>AppSync: Event[]
        AppSync-->>Node2: Response
    end

    loop 15秒間隔（旧、startPeriodicDataSync 経由）
        Node2->>AppSync: listGroupStatuses(groupId, domain)
        AppSync->>Resolver: JS Resolver (Unit)
        Resolver->>DynamoDB: Query: pk=DOMAIN#domain AND begins_with(sk, GROUP#id#NODE#)
        DynamoDB-->>Resolver: NodeStatus[]
        Resolver-->>AppSync: NodeStatus[]
        AppSync-->>Node2: Response
    end
```

### ハートビート更新フロー

```mermaid
sequenceDiagram
    participant Host
    participant Member
    participant AppSync
    participant Resolver
    participant DynamoDB

    loop ホストハートビート（15-30秒ごと）
        Host->>AppSync: renewHeartbeat(groupId, domain, hostId)
        AppSync->>Resolver: Pipeline Function
        Resolver->>DynamoDB: Query: グループ取得
        alt ホスト確認OK
            Resolver->>DynamoDB: UpdateItem: expiresAt更新<br/>(TTL延長)
            DynamoDB-->>Resolver: Success
            Resolver-->>AppSync: HeartbeatPayload
            AppSync-->>Host: expiresAt, heartbeatIntervalSeconds
        else 非ホストまたはグループなし
            Resolver-->>AppSync: Unauthorized / GroupNotFound
            AppSync-->>Host: Error
        end
    end

    loop メンバーハートビート（15-120秒ごと）
        Member->>AppSync: sendMemberHeartbeat(groupId, domain, nodeId)
        AppSync->>Resolver: Pipeline Function
        Resolver->>DynamoDB: UpdateItem: ノードTTL更新
        DynamoDB-->>Resolver: Success
        Resolver-->>AppSync: MemberHeartbeatPayload
        AppSync-->>Member: expiresAt, heartbeatIntervalSeconds
    end

    Note over DynamoDB: TTL期限切れ（60-600秒後）
    DynamoDB->>DynamoDB: 自動削除（期限切れアイテム）
```

### Subscription配信フロー

```mermaid
sequenceDiagram
    participant Client1 as Client 1
    participant Client2 as Client 2
    participant Client3 as Client 3 (別グループ)
    participant AppSync
    participant Subscription

    Client1->>AppSync: subscribe: onMessageInGroup(groupId="A", domain="example.com")
    AppSync->>Subscription: 登録: groupId=A, domain=example.com

    Client2->>AppSync: subscribe: onMessageInGroup(groupId="A", domain="example.com")
    AppSync->>Subscription: 登録: groupId=A, domain=example.com

    Client3->>AppSync: subscribe: onMessageInGroup(groupId="B", domain="example.com")
    AppSync->>Subscription: 登録: groupId=B, domain=example.com

    Note over AppSync: reportDataByNode mutation (groupId="A")
    AppSync->>Subscription: Publish to groupId="A"

    Subscription-->>Client1: MeshMessage（配信）
    Subscription-->>Client2: MeshMessage（配信）
    Note over Client3: groupId="B"なので配信されない
```

## DynamoDB テーブル設計

### Single Table Design

Mesh v2 は Single Table Design を採用し、1つのテーブルにすべてのエンティティを格納します。

#### テーブル: MeshV2Table

| Attribute | Type | Description |
|-----------|------|-------------|
| `pk` (Partition Key) | String | パーティションキー |
| `sk` (Sort Key) | String | ソートキー |
| `ttl` | Number | Time To Live（Unix timestamp） |
| `GSI1PK` | String | GSI1 パーティションキー |
| `GSI1SK` | String | GSI1 ソートキー |
| その他 | - | エンティティ固有の属性 |

#### GSI (Global Secondary Index)

- **GSI1**: `GSI1PK` (Partition Key), `GSI1SK` (Sort Key)
  - 用途: ドメインごとのグループ一覧取得

### エンティティ設計

#### 1. グループ (Group)

**PK**: `DOMAIN#{domain}`
**SK**: `GROUP#{groupId}#METADATA`
**GSI1PK**: `DOMAIN#{domain}`
**GSI1SK**: `GROUP#{createdAt}`
**TTL**: `expiresAt` (Unix timestamp)

**属性**:
```json
{
  "pk": "DOMAIN#192.168.1.1",
  "sk": "GROUP#abc123#METADATA",
  "GSI1PK": "DOMAIN#192.168.1.1",
  "GSI1SK": "GROUP#2026-01-01T00:00:00Z",
  "groupId": "abc123",
  "domain": "192.168.1.1",
  "name": "My Group",
  "hostId": "node-001",
  "createdAt": "2026-01-01T00:00:00Z",
  "expiresAt": 1704067200,
  "ttl": 1704067200,
  "useWebSocket": true,
  "pollingIntervalSeconds": 2
}
```

**アクセスパターン**:
- グループ取得: `pk = DOMAIN#{domain} AND sk = GROUP#{groupId}#METADATA`
- ドメイン内グループ一覧: `GSI1: GSI1PK = DOMAIN#{domain} AND begins_with(GSI1SK, "GROUP#")`

---

#### 2. ノード (Node)

**PK**: `GROUP#{groupId}@{domain}`
**SK**: `NODE#{nodeId}`
**TTL**: メンバーハートビートによる TTL

**属性**:
```json
{
  "pk": "GROUP#abc123@192.168.1.1",
  "sk": "NODE#node-001",
  "nodeId": "node-001",
  "name": "Node 1",
  "groupId": "abc123",
  "domain": "192.168.1.1",
  "ttl": 1704067200
}
```

**アクセスパターン**:
- ノード取得: `pk = GROUP#{groupId}@{domain} AND sk = NODE#{nodeId}`
- グループ内ノード一覧: `pk = GROUP#{groupId}@{domain} AND begins_with(sk, "NODE#")`

---

#### 3. ノードステータス (NodeStatus)

**PK**: `DOMAIN#{domain}`
**SK**: `GROUP#{groupId}#NODE#{nodeId}#STATUS`

**属性**:
```json
{
  "pk": "DOMAIN#192.168.1.1",
  "sk": "GROUP#abc123#NODE#node-001#STATUS",
  "nodeId": "node-001",
  "groupId": "abc123",
  "domain": "192.168.1.1",
  "data": [
    {"key": "humidity", "value": "60"}
  ],
  "timestamp": "2026-01-01T12:00:05.000Z",
  "var#temperature": {"v": "25.5", "t": "2026-01-01T12:00:00.000Z"},
  "var#humidity": {"v": "60", "t": "2026-01-01T12:00:05.000Z"},
  "ttl": 1767269405,
  "gsi_pk": "NODE#node-001",
  "gsi_sk": "STATUS"
}
```

- `var#{変数名}`: 変数ごとの値 (`v`) と、送られた時刻 (`t`)。クライアントは変わった変数だけを送るので、
  `reportDataByNode` は `UpdateItem` で、送られた変数の属性だけを書きかえる。
- `data`・`timestamp`: 最後の 1 回の送信。`getNodeStatus` が使う。
- 名前を変えた・消した変数の `var#` は、行が消えるまで残る。サーバーは変数が消えたことを知らされず、
  参加したままの端末にも最後の値が残るので、それとそろう。
- 行が消えるのは、`leaveGroup`・`dissolveGroup` と TTL。TTL が切れた行は、読み出しですぐに除くが、DynamoDB が実際に消すのは
  あとになる。消える前に同じノードがまた変数を送ると、`UpdateItem` が同じ行の TTL を延ばすので、前の変数も（前の時刻のまま）また返る。
- 行の大きさの上限は 400 KB（DynamoDB）。最後の 1 回の送信は `data` と `var#` の両方に入るので、2 倍で数える。
  超える `reportDataByNode` はエラーになり、その回の変数はだれにも届かない（行は前のまま残り、収まる送信は通る）。
  コードでは防いでいない（1 つのノードの変数の合計が 200 KB くらいにならないと起きないため）。

**アクセスパターン**:
- グループ内全ステータス (`listGroupStatuses`・`pollGroupData`):
  `pk = DOMAIN#{domain} AND begins_with(sk, "GROUP#{groupId}#NODE#")` のうち `#STATUS` で終わる行。
  変数を時刻ごとの `NodeStatus` に分けて返す（`js/shared/nodeStatuses.js`）。時刻をまとめると、同じ名前の変数を
  2 つのノードが使うときに、古い値が新しい値に勝ってしまうため
- ノードステータス取得 (`getNodeStatus`): ノードの所属を引いてから、上の PK・SK を `GetItem`

---

#### 4. イベント (Event)

**PK**: `GROUP#{groupId}@{domain}`

**SK** (issue #556 対応):
- `orderKey` 付き: `EVENT#{server_timestamp}#{orderKey}#{short_uuid}`
- `orderKey` なし (旧クライアント): `EVENT#{server_timestamp}#{uuid}`

**属性**:
```json
{
  "pk": "GROUP#abc123@192.168.1.1",
  "sk": "EVENT#2026-01-01T12:00:00Z#20260101120000-0000001#a1b2c3d4",
  "eventName": "button_clicked",
  "firedByNodeId": "node-001",
  "groupId": "abc123",
  "domain": "192.168.1.1",
  "payload": "{\"button\":\"A\"}",
  "timestamp": "2026-01-01T12:00:00Z",
  "orderKey": "20260101120000-0000001",
  "ttl": 1704067210
}
```

**アクセスパターン**:
- グループ内イベント以降取得: `pk = GROUP#{groupId}@{domain} AND sk > "EVENT#{since}"` (limit 100)
- 時系列イベント取得: SK の昇順 (scanIndexForward: true)

##### SK 構造と順序保証 (issue #556)

DynamoDB BatchWriteItem は同一バッチを並列書き込みするため、UUID 末尾だけでは
取得時に送信順が保証されない。クライアントが `EventInput.orderKey`
(`<YYYYMMDDHHMMSS>-<NNNNNNN>` 形式) を送信すると、サーバーは SK に組み込み、
同一 `server_timestamp` 内では `orderKey` の辞書順 = 送信順 でソート可能になる。

`short_uuid` (8 文字) は異なるクライアントが偶然同じ `orderKey` を送ったときの
一意性確保用。`orderKey` 自体に SK 区切り文字 `#` を含む値も DynamoDB query は
文字列比較のみなので動作する (cursor 経由のページングも問題なし)。

旧クライアント (`orderKey` 未送信) は従来通り `EVENT#{ts}#{uuid}` で保存され、
`orderKey` 属性も保存されないため後方互換が保たれる。

---

### TTL (Time To Live) 設計

DynamoDB の TTL 機能を使用して、期限切れアイテムを自動削除します。

| エンティティ | TTL 属性 | TTL 期間 | 更新方法 |
|------------|----------|---------|---------|
| Group | `ttl` | ホストハートビート間隔 × 5 | `renewHeartbeat` mutation |
| Node | `ttl` | メンバーハートビート間隔 × 5 | `sendMemberHeartbeat` mutation |
| NodeStatus | `ttl` | `MESH_MEMBER_HEARTBEAT_TTL_SECONDS`（既定 600 秒） | `reportDataByNode` mutation |
| Event | TTL 設定可能（将来） | 設定可能 | - |

**TTL の利点**:
- 自動クリーンアップ（手動削除不要）
- コスト削減（古いデータの削除）
- ハートビート失敗時の自動切断

## リゾルバー処理フロー

### Direct Lambda Resolver

Lambda 関数を直接呼び出すリゾルバー。

```mermaid
graph LR
    AppSync[AppSync] -->|Request| Lambda[Lambda Function]
    Lambda -->|DynamoDB API| DynamoDB[(DynamoDB)]
    DynamoDB -->|Response| Lambda
    Lambda -->|Response| AppSync
```

**使用例**:
- 複雑なビジネスロジック
- 冪等性処理
- Hexagonal Architecture の活用

---

### Pipeline Resolver (AppSync JS)

複数の関数を組み合わせたパイプライン処理。

```mermaid
graph LR
    AppSync[AppSync] -->|Request| Before[Before Function]
    Before --> F1[Function 1:<br/>checkGroupExists]
    F1 --> F2[Function 2:<br/>updateNodeTTL]
    F2 --> After[After Function]
    After -->|Response| AppSync

    F1 -->|DynamoDB| DynamoDB[(DynamoDB)]
    F2 -->|DynamoDB| DynamoDB
```

**使用例**:
- `joinGroup`: グループ存在確認 → ノード登録
- `reportDataByNode`: グループ存在確認 → データ保存 → Subscription 配信
- `renewHeartbeat`: ホスト確認 → TTL 更新

**利点**:
- 軽量で高速
- Lambda コールドスタート回避
- コスト削減

---

### Unit Resolver (AppSync JS)

単一の DynamoDB 操作を実行するリゾルバー。

```mermaid
graph LR
    AppSync[AppSync] -->|Request| Resolver[JS Resolver]
    Resolver -->|DynamoDB API| DynamoDB[(DynamoDB)]
    DynamoDB -->|Response| Resolver
    Resolver -->|Response| AppSync
```

**使用例**:
- `Query.listGroupsByDomain`: GSI クエリ
- `Mutation.createDomain`: ソース IP 取得（DynamoDB 不要）

---

## セキュリティ設計

### 認証

現在: **API Key 認証**

```http
POST /graphql HTTP/1.1
Host: xxx.appsync-api.ap-northeast-1.amazonaws.com
x-api-key: da2-xxxxxxxxxxxxxxxxxxxxxxxx
Content-Type: application/json
```

**将来の拡張**:
- IAM 認証（AWS リソースからのアクセス）
- Cognito ユーザープール（ユーザー認証）

---

### 認可

#### ホスト専用操作

以下の mutation はホストのみが実行可能:
- `renewHeartbeat`
- `dissolveGroup`

**実装**: リゾルバーで `hostId` を検証。非ホストは `Unauthorized` エラー。

#### グループメンバー確認

以下の操作はグループメンバーのみが実行可能:
- `reportDataByNode`
- `fireEventsByNode`
- `sendMemberHeartbeat`

**実装**: リゾルバーで `nodeId` がグループに所属しているか確認。

---

### データ検証

#### ドメイン長制限

- **最大長**: 256 文字
- **実装**: GraphQL schema と DynamoDB 属性で検証

#### グループ存在確認

すべてのグループ操作で、グループが存在するか確認:
- `GroupNotFound` エラーでクライアントに即座に切断を指示

---

## パフォーマンス設計

### イベントバッチング

複数イベントを一度に送信（`fireEventsByNode`）:
- **クライアント側**: 50ms バッファリング
- **サーバー側**: BatchWriteItem で最大 25 件を一括書き込み
- **Subscription**: 1回の配信で複数イベントを送信

**利点**:
- API 呼び出し数削減（コスト削減）
- ネットワーク帯域幅削減
- レイテンシ削減

---

### 接続タイムアウト

グループの最大接続時間を制限:
- **デフォルト**: `MESH_MAX_CONNECTION_TIME_MINUTES` (開発: 10分、本番: 50分)
- **カスタマイズ**: `createGroup` の `maxConnectionTimeSeconds` パラメータ

**実装**: グループ作成時に `expiresAt` を設定。ハートビートで延長可能だが、最大時間を超えない。

---

### Single Table Design の最適化

#### GSI によるクエリ最適化

- **GSI1**: ドメインごとのグループ一覧取得を高速化
- **Sort Key**: 時系列データのソート（イベント、グループ作成日時）

#### Partition Key の分散

- `DOMAIN#{domain}` をパーティションキーに使用
- 異なるドメインは異なるパーティションに分散
- ホットパーティション回避

---

### ハートビート間隔の調整

| 環境 | ホスト間隔 | メンバー間隔 | 理由 |
|------|-----------|-------------|------|
| 開発 | 15秒 | 15秒 | 高速デバッグ、TTL 確認 |
| 本番 | 30秒 | 120秒 | コスト削減（~70%）、UX 維持 |

**TTL**: 間隔の 5 倍（ネットワーク問題に対する耐性）

---

## スケーリング考慮事項

### DynamoDB オートスケーリング

- **Read Capacity**: オンデマンドモード（自動スケーリング）
- **Write Capacity**: オンデマンドモード（自動スケーリング）
- **利点**: トラフィックの急増に自動対応

---

### AppSync スケーリング

- **API 呼び出し**: 自動スケーリング（AWS 管理）
- **WebSocket 接続**: 最大 100,000 接続/アカウント/リージョン
- **Subscription 配信**: 自動スケーリング

---

### Lambda 同時実行数

- **デフォルト**: アカウントごとに 1,000 同時実行
- **予約済み同時実行**: 必要に応じて設定可能
- **コールドスタート**: Pipeline Resolver で回避

---

## 関連ドキュメント

- [API リファレンス](api-reference.md) - GraphQL API の完全リファレンス
- [開発ガイド](development.md) - ローカル開発とテスト
- [デプロイ手順](deployment.md) - 初回デプロイから運用まで
- [README.md](../README.md) - プロジェクト概要

---

**Last Updated**: 2026-01-01
**Phase**: 4-2 - Architecture Documentation
**Status**: ✅ Complete
