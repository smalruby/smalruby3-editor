// nodeStatuses - ノードの状態の行（#STATUS）を NodeStatus の配列にする (issue #4862)
//
// APPSYNC_JS は Function 間でモジュールを import できないため、このファイルは単独では
// デプロイしない。CDK（lib/appsync-code.ts の withNodeStatuses）が、listGroupStatuses と
// pollGroupData のソースの末尾にこの本文を連結する。そのため import / export を書かないこと。
// APPSYNC_JS は `for (;;)`・`continue`・正規表現リテラルを受け付けない。
//
// 行には、変数ごとに `var#<変数名>` の属性 { v: 値, t: 送られた時刻 } がある
// （書くのは js/resolvers/Mutation.reportDataByNode.js）。送られた時刻が違う変数は、別の NodeStatus にする。
// 1 つの時刻にまとめると、同じ名前の変数を 2 人が使うときに、古い値が新しい値に勝ってしまう
// （クライアントは時刻の新しいほうを採る・issue #721）。

const MESH_VARIABLE_PREFIX = 'var#';

function meshStatusesOfItem(item) {
  const names = Object.keys(item).filter(name => name.startsWith(MESH_VARIABLE_PREFIX));
  // 変数ごとの属性が無い行（この属性を足す前に書かれたもの・データが空のもの）
  if (names.length === 0) {
    return [
      {
        nodeId: item.nodeId,
        groupId: item.groupId,
        domain: item.domain,
        data: item.data || [],
        timestamp: item.timestamp
      }
    ];
  }

  const dataByTimestamp = {};
  for (const name of names) {
    const sent = item[name];
    if (!dataByTimestamp[sent.t]) {
      dataByTimestamp[sent.t] = [];
    }
    dataByTimestamp[sent.t].push({ key: name.slice(MESH_VARIABLE_PREFIX.length), value: sent.v });
  }
  return Object.keys(dataByTimestamp).map(timestamp => ({
    nodeId: item.nodeId,
    groupId: item.groupId,
    domain: item.domain,
    data: dataByTimestamp[timestamp],
    timestamp: timestamp
  }));
}

function meshNodeStatuses(items) {
  const statuses = [];
  for (const item of items) {
    if (item.sk && item.sk.endsWith('#STATUS')) {
      for (const status of meshStatusesOfItem(item)) {
        statuses.push(status);
      }
    }
  }
  return statuses;
}
