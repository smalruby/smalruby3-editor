// reportDataByNode Mutation Resolver
// ノードのセンサーデータを報告（高頻度: 15 ops/sec per group）
//
// クライアントは変わった変数だけを送るので、行を丸ごと置きかえると、前に送られた変数が消えて、
// あとから参加した人に届かない (issue #4862)。変数ごとに `var#<変数名>` の属性を持ち、
// 送られた変数の属性だけを UpdateItem で書きかえる。読むのは js/shared/nodeStatuses.js。
//
// data・timestamp は、これまでどおり「最後の 1 回の送信」のまま残す
// （getNodeStatus と、デプロイの途中・戻したときの前の版の読み出しが使う）。

import { util } from '@aws-appsync/utils';

const MESH_VARIABLE_PREFIX = 'var#';

// 1 回の UpdateItem で書く変数の上限。DynamoDB の式は 4 KB・演算子 300 個までなので、余裕を持たせる。
// 超えたら PutItem で行を置きかえる。一度にこれだけ送るのは参加の直後に全部の変数を送るときなので、
// 置きかえても、残すべき前の変数はほぼ無い。
const MESH_UPDATE_MAX_VARIABLES = 200;

export function request(ctx) {
  const { groupId, domain, nodeId, data } = ctx.args;
  const now = util.time.nowISO8601();
  // response で購読に流す時刻を、行に書いた時刻と同じにする
  ctx.stash.reportedAt = now;

  // SensorDataInputをDynamoDB List形式に変換
  const sensorDataList = data.map(item => ({
    key: item.key,
    value: item.value
  }));

  const ttlSeconds = +(ctx.env.MESH_MEMBER_HEARTBEAT_TTL_SECONDS || '600');
  const nowEpoch = Math.floor(util.time.nowEpochMilliSeconds() / 1000);

  const attributes = {
    nodeId: nodeId,
    groupId: groupId,
    domain: domain,
    data: sensorDataList,
    timestamp: now,
    ttl: nowEpoch + ttlSeconds,
    // GSI用属性
    gsi_pk: `NODE#${nodeId}`,
    gsi_sk: 'STATUS'
  };
  // 同じ名前が 2 つあれば、あとの値を残す（1 つの式で同じ属性を 2 回書くとエラーになる）。
  // 行が大きいほど書きこみの費用が増えるので、中の名前は短くする（v: 値、t: 送られた時刻）。
  const variables = {};
  for (const item of sensorDataList) {
    variables[`${MESH_VARIABLE_PREFIX}${item.key}`] = { v: item.value, t: now };
  }

  const key = util.dynamodb.toMapValues({
    pk: `DOMAIN#${domain}`,
    sk: `GROUP#${groupId}#NODE#${nodeId}#STATUS`
  });

  const all = { ...attributes, ...variables };

  if (Object.keys(variables).length > MESH_UPDATE_MAX_VARIABLES) {
    return {
      operation: 'PutItem',
      key: key,
      attributeValues: util.dynamodb.toMapValues(all)
    };
  }

  // 変数名には記号・日本語・予約語が入りうるので、名前も値もすべてプレースホルダーで渡す
  const assignments = [];
  const expressionNames = {};
  const expressionValues = {};
  let index = 0;
  for (const name of Object.keys(all)) {
    assignments.push(`#a${index} = :a${index}`);
    expressionNames[`#a${index}`] = name;
    expressionValues[`:a${index}`] = all[name];
    index += 1;
  }

  return {
    operation: 'UpdateItem',
    key: key,
    update: {
      expression: `SET ${assignments.join(', ')}`,
      expressionNames: expressionNames,
      expressionValues: util.dynamodb.toMapValues(expressionValues)
    }
  };
}

export function response(ctx) {
  if (ctx.error) {
    util.error(ctx.error.message, ctx.error.type);
  }

  // MeshMessage型を構築（nodeStatusフィールドのみ設定）。
  // 購読に流すのは、行に残っている全部の変数ではなく、今回送られた変数だけ。
  const { groupId, domain, nodeId, data } = ctx.args;

  return {
    groupId: groupId,
    domain: domain,
    nodeStatus: {
      nodeId: nodeId,
      groupId: groupId,
      domain: domain,
      data: data.map(item => ({ key: item.key, value: item.value })),
      timestamp: ctx.stash.reportedAt
    },
    batchEvent: null,
    groupDissolve: null
  };
}
