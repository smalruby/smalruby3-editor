import * as cdk from 'aws-cdk-lib/core';
import { Template } from 'aws-cdk-lib/assertions';
import * as fs from 'fs';
import * as path from 'path';
import * as MeshV2 from '../lib/mesh-v2-stack';

// issue #5762: ドメインの全部のグループの、つながっている端末を返す listConnectedNodesByDomain
//
// 行は、本物の書きこみの resolver（createGroup・joinGroup・heartbeat・reportDataByNode）で作る。
// @aws-appsync/utils と DynamoDB は、使っている分だけをまねる。

type Obj = Record<string, any>;
type Fn = { request: (ctx: Obj) => any; response: (ctx: Obj) => any };

class AppSyncError extends Error {
  constructor(message: string, public errorType: string) {
    super(message);
  }
}

class EarlyReturn {
  constructor(public value: unknown) {}
}

const START = Date.parse('2026-12-31T00:00:00.000Z');
const DOMAIN = 'abc123';
const PROD_ENV: Record<string, string> = {
  MESH_HOST_HEARTBEAT_INTERVAL_SECONDS: '60',
  MESH_HOST_HEARTBEAT_TTL_SECONDS: '150',
  MESH_MEMBER_HEARTBEAT_INTERVAL_SECONDS: '120',
  MESH_MEMBER_HEARTBEAT_TTL_SECONDS: '600',
  MESH_MAX_CONNECTION_TIME_SECONDS: '2100',
};
const PAGE_BYTES = 1024 * 1024;

let env = PROD_ENV;
let nowMs = START;
let ids = 0;
let table: Map<string, Obj>;
let queries: Obj[];

const util = {
  error: (message: string, errorType: string) => {
    throw new AppSyncError(message, errorType);
  },
  autoId: () => `group-${(ids += 1)}`,
  dynamodb: { toMapValues: (v: unknown) => v },
  time: {
    nowEpochMilliSeconds: () => nowMs,
    nowISO8601: () => new Date(nowMs).toISOString(),
    epochMilliSecondsToISO8601: (ms: number) => new Date(ms).toISOString(),
    parseISO8601ToEpochMilliSeconds: (text: string) => Date.parse(text),
  },
};
const runtime = {
  earlyReturn: (value: unknown) => {
    throw new EarlyReturn(value);
  },
};
const quietConsole = { log: () => undefined, error: () => undefined };

function load(file: string): Fn {
  const source = fs
    .readFileSync(path.join(__dirname, '../js', file), 'utf8')
    .replace(/^import .*$/m, '')
    .replace(/^export function/gm, 'function');
  return new Function('util', 'runtime', 'console', `${source}\nreturn { request, response };`)(
    util,
    runtime,
    quietConsole,
  ) as Fn;
}

function write(req: Obj): Obj | undefined {
  if (req.operation === 'TransactWriteItems') {
    req.transactItems.forEach((item: Obj) => write(item));
    return undefined;
  }
  const id = `${req.key.pk}|${req.key.sk}`;
  if (req.operation === 'PutItem') {
    table.set(id, { ...req.key, ...req.attributeValues });
  } else {
    const { expression, expressionNames, expressionValues } = req.update;
    const item: Obj = { ...(table.get(id) || req.key) };
    for (const assignment of expression.replace(/^SET /, '').split(', ')) {
      const [name, value] = assignment.split(' = ');
      item[expressionNames[name]] = expressionValues[value];
    }
    table.set(id, item);
  }
  return table.get(id);
}

function mutate(file: string, args: Obj, stash: Obj = {}) {
  const fn = load(file);
  const ctx: Obj = { args: { domain: DOMAIN, ...args }, env, stash };
  ctx.result = write(fn.request(ctx));
  return fn.response(ctx);
}

const createGroup = (hostId: string, args: Obj = {}): string =>
  mutate('functions/createGroupIfNotExists.js', { name: hostId, hostId, useWebSocket: true, ...args }).id;
const join = (groupId: string, nodeId: string) => mutate('functions/joinGroupFunction.js', { groupId, nodeId });
const memberHeartbeat = (groupId: string, nodeId: string) =>
  mutate('functions/updateNodeTTL.js', { groupId, nodeId });
const hostHeartbeat = (groupId: string, hostId: string) =>
  mutate('functions/renewHeartbeatFunction.js', { groupId, hostId }, { group: { hostId } });
const report = (groupId: string, nodeId: string, value: string) =>
  mutate('resolvers/Mutation.reportDataByNode.js', { groupId, nodeId, data: [{ key: 'v', value }] });
// leaveGroup（Ruby の Lambda）が消す行
const leave = (groupId: string, nodeId: string) => {
  table.delete(`DOMAIN#${DOMAIN}|GROUP#${groupId}#NODE#${nodeId}`);
  table.delete(`DOMAIN#${DOMAIN}|GROUP#${groupId}#NODE#${nodeId}#STATUS`);
};
const wait = (seconds: number) => {
  nowMs += seconds * 1000;
};

// DynamoDB の Query をまねる。1 回に読むのは 1 MB まで（filter・projection の前の大きさで数える）。
function query(req: Obj): Obj {
  expect(req.operation).toBe('Query');
  queries.push(req);
  const values = req.query.expressionValues;
  expect(req.query.expression).toBe('pk = :pk AND begins_with(sk, :sk_prefix)');
  const rows = [...table.values()]
    .filter(row => row.pk === values[':pk'] && row.sk.startsWith(values[':sk_prefix']))
    .sort((a, b) => (a.sk < b.sk ? -1 : 1));

  const read: Obj[] = [];
  let bytes = 0;
  let index = req.nextToken ? Number(req.nextToken) : 0;
  while (index < rows.length && bytes < PAGE_BYTES) {
    read.push(rows[index]);
    bytes += JSON.stringify(rows[index]).length;
    index += 1;
  }

  const wanted: string[] = req.filter.expression
    .split(' OR ')
    .map((term: string) => (term.match(/^attribute_exists\((\w+)\)$/) as RegExpMatchArray)[1]);
  const projected: string[] = req.projection.expression
    .split(', ')
    .map((name: string) => (req.projection.expressionNames || {})[name] || name);
  return {
    items: read
      .filter(row => wanted.some(name => name in row))
      .map(row => Object.fromEntries(projected.filter(name => name in row).map(name => [name, row[name]]))),
    nextToken: index < rows.length ? String(index) : null,
  };
}

// パイプラインに Function を並べた数は、CDK のテンプレートから読む
let template: Template;
let pageFunctions = 0;
beforeAll(() => {
  const stack = new MeshV2.MeshV2Stack(new cdk.App(), 'MyTestStack', {
    env: { account: '123456789012', region: 'us-east-1' },
  });
  template = Template.fromStack(stack);
  const [resolver] = Object.values(
    template.findResources('AWS::AppSync::Resolver', {
      Properties: { TypeName: 'Query', FieldName: 'listConnectedNodesByDomain', Kind: 'PIPELINE' },
    }),
  );
  pageFunctions = resolver ? resolver.Properties.PipelineConfig.Functions.length : 0;
});

function list(domain: string | null = DOMAIN, runQuery: (req: Obj) => Obj = query): Obj[] {
  const resolver = load('resolvers/Query.listConnectedNodesByDomain.js');
  const fn = load('functions/fetchDomainNodes.js');
  const ctx: Obj = { args: { domain }, env, stash: {}, prev: {} };
  resolver.request(ctx);
  for (let i = 0; i < pageFunctions; i += 1) {
    try {
      const request = fn.request(ctx);
      const { error, ...result } = runQuery(request);
      ctx.error = error;
      ctx.result = result;
      ctx.prev = { result: fn.response(ctx) };
    } catch (e) {
      if (!(e instanceof EarlyReturn)) throw e;
      ctx.prev = { result: e.value };
    }
  }
  return resolver.response(ctx);
}

const idsOf = (nodes: Obj[]) => nodes.map(n => n.id).sort();

beforeEach(() => {
  env = PROD_ENV;
  nowMs = START;
  ids = 0;
  table = new Map();
  queries = [];
});

function expectError(fn: () => unknown, errorType: string) {
  let error: unknown;
  try {
    fn();
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(AppSyncError);
  expect((error as AppSyncError).errorType).toBe(errorType);
}

describe('listConnectedNodesByDomain', () => {
  test('ホストだけのグループは、ホストを返す', () => {
    const groupId = createGroup('host-a');
    wait(20);

    expect(list()).toEqual([
      {
        id: 'host-a',
        groupId,
        domain: DOMAIN,
        isHost: true,
        secondsSinceHeartbeat: 20,
        heartbeatIntervalSeconds: 60,
      },
    ]);
  });

  test('メンバーは、最後の heartbeat からの秒数とメンバーの間隔を付けて返す', () => {
    const groupId = createGroup('host-a');
    join(groupId, 'member-1');
    wait(100);
    hostHeartbeat(groupId, 'host-a');
    memberHeartbeat(groupId, 'member-1');
    wait(30);

    expect(list()).toContainEqual({
      id: 'member-1',
      groupId,
      domain: DOMAIN,
      isHost: false,
      secondsSinceHeartbeat: 30,
      heartbeatIntervalSeconds: 120,
    });
    expect(idsOf(list())).toEqual(['host-a', 'member-1']);
  });

  test('2 つ以上のグループの端末をまとめて返し、ほかのドメインは返さない', () => {
    join(createGroup('host-a'), 'member-1');
    join(createGroup('host-b'), 'member-2');
    createGroup('host-other', { domain: 'other' });

    expect(idsOf(list())).toEqual(['host-a', 'host-b', 'member-1', 'member-2']);
  });

  test('抜けた端末は返さない', () => {
    const groupId = createGroup('host-a');
    join(groupId, 'member-1');
    join(groupId, 'member-2');
    leave(groupId, 'member-1');

    expect(idsOf(list())).toEqual(['host-a', 'member-2']);
  });

  test('メンバーは、heartbeat の間隔の 2.5 倍まで返し、過ぎたら返さない', () => {
    const groupId = createGroup('host-a');
    join(groupId, 'member-1');
    wait(300);
    hostHeartbeat(groupId, 'host-a');
    expect(idsOf(list())).toEqual(['host-a', 'member-1']);

    // 行は TTL（600 秒）まで残っている
    wait(1);
    expect(idsOf(list())).toEqual(['host-a']);
  });

  test('ホストの heartbeat が 2.5 倍を過ぎたら、そのグループの全員を返さない', () => {
    const dead = createGroup('host-a');
    join(dead, 'member-1');
    wait(150);
    expect(idsOf(list())).toEqual(['host-a', 'member-1']);

    wait(1);
    memberHeartbeat(dead, 'member-1');
    createGroup('host-b');
    expect(idsOf(list())).toEqual(['host-b']);
  });

  test('stg の間隔（15 秒）でも、2.5 倍（37.5 秒）で切れたとする', () => {
    env = {
      ...PROD_ENV,
      MESH_HOST_HEARTBEAT_INTERVAL_SECONDS: '15',
      MESH_HOST_HEARTBEAT_TTL_SECONDS: '60',
      MESH_MEMBER_HEARTBEAT_INTERVAL_SECONDS: '15',
      MESH_MEMBER_HEARTBEAT_TTL_SECONDS: '60',
    };
    const groupId = createGroup('host-a');
    join(groupId, 'member-1');
    wait(37);
    expect(idsOf(list())).toEqual(['host-a', 'member-1']);

    wait(1);
    hostHeartbeat(groupId, 'host-a');
    expect(idsOf(list())).toEqual(['host-a']);
  });

  test('メンバーの TTL が間隔の 2.5 倍より短い設定では、TTL を過ぎたら返さない', () => {
    env = { ...PROD_ENV, MESH_MEMBER_HEARTBEAT_TTL_SECONDS: '200' };
    const groupId = createGroup('host-a');
    join(groupId, 'member-1');
    wait(200);
    hostHeartbeat(groupId, 'host-a');
    expect(idsOf(list())).toEqual(['host-a', 'member-1']);

    wait(1);
    expect(idsOf(list())).toEqual(['host-a']);
  });

  test('ホストの TTL が間隔の 2.5 倍より短い設定では、TTL を過ぎたら全員を返さない', () => {
    env = { ...PROD_ENV, MESH_HOST_HEARTBEAT_TTL_SECONDS: '100' };
    join(createGroup('host-a'), 'member-1');
    wait(100);
    expect(idsOf(list())).toEqual(['host-a', 'member-1']);

    wait(1);
    expect(list()).toEqual([]);
  });

  test('期限（expiresAt）を過ぎたグループは、heartbeat が続いていても返さない', () => {
    const groupId = createGroup('host-a', { maxConnectionTimeSeconds: 10 });
    join(groupId, 'member-1');
    wait(9);
    expect(idsOf(list())).toEqual(['host-a', 'member-1']);

    wait(1);
    hostHeartbeat(groupId, 'host-a');
    expect(list()).toEqual([]);
  });

  test('グループの行が先に消えて、メンバーの行だけが残っていても返さない', () => {
    const groupId = createGroup('host-a');
    join(groupId, 'member-1');
    table.delete(`DOMAIN#${DOMAIN}|GROUP#${groupId}#METADATA`);

    expect(list()).toEqual([]);
  });

  test('グループの無いドメインは空の一覧', () => {
    expect(list()).toEqual([]);
  });

  test('変数の行を端末として数えず、値も DynamoDB から受け取らない', () => {
    const groupId = createGroup('host-a');
    join(groupId, 'member-1');
    report(groupId, 'host-a', 'secret');
    report(groupId, 'member-1', 'secret');

    expect(idsOf(list())).toEqual(['host-a', 'member-1']);
    const { items } = query(queries[0]);
    expect(items).toHaveLength(2);
    expect(JSON.stringify(items)).not.toContain('secret');
  });

  test('1 回で読み切れないとき、続きを最後まで読む', () => {
    const groupId = createGroup('host-a');
    const members = Array.from({ length: 10 }, (_, i) => `member-${i}`);
    members.forEach(member => {
      join(groupId, member);
      report(groupId, member, 'x'.repeat(100_000));
    });

    expect(idsOf(list())).toEqual(['host-a', ...members].sort());
    expect(queries.length).toBeGreaterThan(1);
    // 続きが無くなったら、残りの Function は DynamoDB を読まない
    expect(queries.length).toBeLessThan(pageFunctions);
  });

  test('決めた回数で読み切れなければ、一部だけを返さずにエラーにする', () => {
    const groupId = createGroup('host-a');
    Array.from({ length: 40 }, (_, i) => `member-${i}`).forEach(member => {
      join(groupId, member);
      report(groupId, member, 'x'.repeat(100_000));
    });

    expectError(() => list(), 'TooManyItems');
    expect(queries).toHaveLength(pageFunctions);
  });

  test('途中のページが読めなければ、エラーにする', () => {
    createGroup('host-a');
    let count = 0;
    const failSecond = (req: Obj): Obj => {
      count += 1;
      return count === 1
        ? { ...query(req), nextToken: '1' }
        : { error: { message: 'throttled', type: 'DynamoDB:ThrottlingException' } };
    };

    expectError(() => list(DOMAIN, failSecond), 'DynamoDB:ThrottlingException');
  });

  test.each(['', null])('ドメインが空（%j）なら ValidationError', domain => {
    expectError(() => list(domain), 'ValidationError');
    expect(queries).toEqual([]);
  });
});

test('APPSYNC_JS が受け付けない書き方を使わない', () => {
  for (const file of ['resolvers/Query.listConnectedNodesByDomain.js', 'functions/fetchDomainNodes.js']) {
    const code = fs.readFileSync(path.join(__dirname, '../js', file), 'utf8').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bfor \((?!const \w+ of )|\b(while|continue|try|throw)\b|\+\+|--/);
  }
});
