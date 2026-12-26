import * as fs from 'fs';
import * as path from 'path';
import { nodeStatusesSource } from '../lib/appsync-code';

// issue #4862: あとから参加した人に、前に送られた変数も届くこと
//
// CDK がデプロイするのと同じソースを、@aws-appsync/utils の util と DynamoDB の
// PutItem / UpdateItem（SET だけ）をまねて動かし、書きこみから読み出しまでを通して確かめる。

type Obj = Record<string, any>;
type Fn = { request: (ctx: Obj) => Obj; response: (ctx: Obj) => any };
type Status = { nodeId: string; groupId: string; domain: string; data: { key: string; value: string }[]; timestamp: string };

let now = '';
const util = {
  error: (message: string) => {
    throw new Error(message);
  },
  dynamodb: { toMapValues: (v: unknown) => v },
  time: {
    nowEpochMilliSeconds: () => Date.parse(now),
    nowISO8601: () => now,
  },
};

function loadFunction(file: string, shared = false): Fn {
  const fullPath = path.join(__dirname, '../js', file);
  const source = (shared ? nodeStatusesSource(fullPath) : fs.readFileSync(fullPath, 'utf8'))
    .replace(/^import .*$/m, '')
    .replace(/^export function/gm, 'function');
  return new Function('util', `${source}\nreturn { request, response };`)(util) as Fn;
}

const GROUP = { groupId: 'group-1', domain: 'example.com' };
const T1 = '2026-12-25T00:00:01.000Z';
const T2 = '2026-12-25T00:00:02.000Z';
const T3 = '2026-12-25T00:00:03.000Z';

let table: Map<string, Obj>;

// DynamoDB の書きこみをまねる。UpdateItem は式に出てくる属性だけを書き、ほかの属性を残す。
function write(req: Obj): Obj {
  const id = `${req.key.pk}|${req.key.sk}`;
  if (req.operation === 'PutItem') {
    table.set(id, { ...req.key, ...req.attributeValues });
  } else if (req.operation === 'UpdateItem') {
    const { expression, expressionNames, expressionValues } = req.update;
    // DynamoDB の上限: 式は 4 KB、演算子は 300 個まで
    expect(expression.length).toBeLessThanOrEqual(4096);
    const item: Obj = { ...(table.get(id) || req.key) };
    const assignments: string[] = expression.replace(/^SET /, '').split(', ');
    expect(assignments.length).toBeLessThanOrEqual(300);
    const names = assignments.map(a => expressionNames[a.split(' = ')[0]]);
    expect(names).not.toContain(undefined);
    // 同じ属性を 2 回書く式は ValidationException になる
    expect(new Set(names).size).toBe(names.length);
    assignments.forEach((a, i) => {
      item[names[i]] = expressionValues[a.split(' = ')[1]];
    });
    table.set(id, item);
  } else {
    throw new Error(`unexpected operation: ${req.operation}`);
  }
  return table.get(id) as Obj;
}

const writer = loadFunction('resolvers/Mutation.reportDataByNode.js');

function report(at: string, nodeId: string, values: [string, string][]) {
  now = at;
  const args = { ...GROUP, nodeId, data: values.map(([key, value]) => ({ key, value })) };
  const ctx: Obj = { args, arguments: args, env: {}, stash: {} };
  ctx.result = write(writer.request(ctx));
  return writer.response(ctx);
}

const READERS: [string, () => Status[]][] = [
  [
    'listGroupStatuses',
    () =>
      loadFunction('resolvers/Query.listGroupStatuses.js', true).response({
        args: GROUP,
        stash: {},
        result: { items: [...table.values()] },
      }),
  ],
  [
    'pollGroupData',
    () =>
      loadFunction('functions/fetchNodeStatusesForPoll.js', true).response({
        arguments: GROUP,
        stash: { events: [] },
        result: { items: [...table.values()] },
      }).nodeStatuses,
  ],
];

// [ノード, 変数, 値, 時刻] に開いて並べる
const flatten = (statuses: Status[]) =>
  statuses.flatMap(s => s.data.map(d => [s.nodeId, d.key, d.value, s.timestamp])).sort();

beforeEach(() => {
  table = new Map();
});

describe.each(READERS)('%s は、前に送られた変数も返す', (_name, read) => {
  test('変数を別々に送ったとき、どちらも、それぞれが送られた時刻で返す', () => {
    report(T1, 'host', [['score', '42']]);
    report(T2, 'host', [['lives', '3']]);

    expect(flatten(read())).toEqual([
      ['host', 'lives', '3', T2],
      ['host', 'score', '42', T1],
    ]);
  });

  test('送り直した変数は、新しい値と時刻だけを返す', () => {
    report(T1, 'host', [['score', '1'], ['lives', '3']]);
    report(T2, 'host', [['score', '2']]);

    expect(flatten(read())).toEqual([
      ['host', 'lives', '3', T1],
      ['host', 'score', '2', T2],
    ]);
  });

  test('同じ時刻に送った変数は、1 つの NodeStatus にまとめる', () => {
    report(T1, 'host', [['a', '1'], ['b', '2']]);
    report(T2, 'host', [['c', '3']]);

    const statuses = read();
    expect(statuses).toHaveLength(2);
    expect(statuses.every(s => s.nodeId === 'host' && s.groupId === 'group-1' && s.domain === 'example.com')).toBe(true);
  });

  test('同じ名前の変数を 2 人が使うとき、あとに送った人の時刻が新しいまま（#721）', () => {
    report(T1, 'node-a', [['x', 'old']]);
    report(T2, 'node-b', [['x', 'new']]);
    report(T3, 'node-a', [['other', '1']]);

    expect(flatten(read())).toEqual([
      ['node-a', 'other', '1', T3],
      ['node-a', 'x', 'old', T1],
      ['node-b', 'x', 'new', T2],
    ]);
  });

  test('行の属性と同じ名前や、記号・日本語の変数名でも混ざらない', () => {
    const names = ['data', 'timestamp', 'ttl', 'nodeId', 'sk', 'var#x', '点 数', '__proto__', 'constructor', ''];
    names.forEach((name, i) => report(i % 2 ? T1 : T2, 'host', [[name, `v${i}`]]));

    expect(flatten(read()).map(row => row[1]).sort()).toEqual([...names].sort());
    expect(read().every(s => s.nodeId === 'host')).toBe(true);
  });

  test('変数ごとの属性が無い前の形の行は、data と timestamp をそのまま返す', () => {
    table.set('old', {
      pk: 'DOMAIN#example.com',
      sk: 'GROUP#group-1#NODE#host#STATUS',
      nodeId: 'host',
      ...GROUP,
      data: [{ key: 'score', value: '42' }],
      timestamp: T1,
    });

    expect(read()).toEqual([{ nodeId: 'host', ...GROUP, data: [{ key: 'score', value: '42' }], timestamp: T1 }]);
  });

  test('ステータスではない行（参加の行）は返さない', () => {
    table.set('node', { pk: 'DOMAIN#example.com', sk: 'GROUP#group-1#NODE#host', nodeId: 'host' });

    expect(read()).toEqual([]);
  });

  test('1 回に送る変数がとても多くても、式の上限を超えずに全部残る', () => {
    const many: [string, string][] = Array.from({ length: 500 }, (_, i) => [`v${i}`, String(i)]);
    report(T1, 'host', many);
    report(T2, 'host', [['v0', 'new']]);

    const rows = flatten(read());
    expect(rows).toHaveLength(500);
    expect(rows).toContainEqual(['host', 'v0', 'new', T2]);
    expect(rows).toContainEqual(['host', 'v499', '499', T1]);
  });
});

describe('reportDataByNode', () => {
  test('購読に流す中身は、これまでどおり、その回に送られた変数だけ', () => {
    report(T1, 'host', [['score', '42']]);

    expect(report(T2, 'host', [['lives', '3']])).toEqual({
      ...GROUP,
      nodeStatus: { nodeId: 'host', ...GROUP, data: [{ key: 'lives', value: '3' }], timestamp: T2 },
      batchEvent: null,
      groupDissolve: null,
    });
  });

  test('同じ名前が 1 回の送信に 2 つあっても書け、あとの値が残る', () => {
    report(T1, 'host', [['x', '1'], ['x', '2']]);

    expect(flatten(READERS[0][1]())).toEqual([['host', 'x', '2', T1]]);
  });

  test('行の data・timestamp・ttl は最後の送信のまま（getNodeStatus と前の版の読み出しが使う）', () => {
    report(T1, 'host', [['score', '42']]);
    report(T2, 'host', [['lives', '3']]);

    const [item] = [...table.values()];
    expect(item).toMatchObject({
      pk: 'DOMAIN#example.com',
      sk: 'GROUP#group-1#NODE#host#STATUS',
      nodeId: 'host',
      ...GROUP,
      data: [{ key: 'lives', value: '3' }],
      timestamp: T2,
      ttl: Math.floor(Date.parse(T2) / 1000) + 600,
      gsi_pk: 'NODE#host',
      gsi_sk: 'STATUS',
    });
  });
});
