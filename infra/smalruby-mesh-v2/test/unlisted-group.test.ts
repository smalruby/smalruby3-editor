import * as fs from 'fs';
import * as path from 'path';

// issue #6021: 名前でさがしても出てこないグループ（createGroup の unlisted）
//
// 名前の索引（GroupNameIndex）は gsi2_pk・gsi2_sk を持つ行だけが載る。
// その 2 つを書かなければ、searchGroupsByNamePrefix には出ない。

type Obj = Record<string, any>;

const NOW = Date.parse('2027-01-01T00:00:00.000Z');
const util = {
  error: (message: string) => {
    throw new Error(message);
  },
  autoId: () => 'group-1',
  dynamodb: { toMapValues: (v: unknown) => v },
  time: {
    nowEpochMilliSeconds: () => NOW,
    nowISO8601: () => new Date(NOW).toISOString(),
    epochMilliSecondsToISO8601: (ms: number) => new Date(ms).toISOString(),
  },
};

function load(file: string): { request: (ctx: Obj) => Obj; response: (ctx: Obj) => Obj } {
  const source = fs
    .readFileSync(path.join(__dirname, '../js', file), 'utf8')
    .replace(/^import .*$/m, '')
    .replace(/^export function/gm, 'function');
  return new Function('util', 'console', `${source}\nreturn { request, response };`)(util, {
    log: () => undefined,
    error: () => undefined,
  });
}

const createGroup = load('functions/createGroupIfNotExists.js');
const ARGS = { name: 'スマホ', hostId: 'host-a', domain: 'abc123', useWebSocket: true };
const put = (extra: Obj = {}) =>
  createGroup.request({ args: { ...ARGS, ...extra }, env: {}, stash: {} }).attributeValues as Obj;

describe('createGroup の unlisted', () => {
  test.each([
    ['送らない', {}],
    ['null', { unlisted: null }],
    ['false', { unlisted: false }],
  ])('%s なら、いままでと同じ項目を書く（名前の索引に載る）', (_label, extra) => {
    expect(put(extra)).toEqual({
      id: 'group-1',
      domain: 'abc123',
      fullId: 'group-1@abc123',
      name: 'スマホ',
      hostId: 'host-a',
      createdAt: '2027-01-01T00:00:00.000Z',
      expiresAt: '2027-01-01T00:25:00.000Z',
      heartbeatAt: NOW / 1000,
      ttl: NOW / 1000 + 150,
      useWebSocket: true,
      pollingIntervalSeconds: null,
      gsi_pk: 'GROUP#group-1',
      gsi_sk: 'DOMAIN#abc123',
      gsi2_pk: 'ALL_GROUPS',
      gsi2_sk: 'スマホ',
    });
  });

  test('true なら、名前の索引の 2 つだけを書かない', () => {
    const { gsi2_pk, gsi2_sk, ...rest } = put();
    const unlisted = put({ unlisted: true });
    expect([gsi2_pk, gsi2_sk]).toEqual(['ALL_GROUPS', 'スマホ']);
    expect(unlisted).toEqual(rest);
    expect(Object.keys(unlisted).filter(key => key.startsWith('gsi2'))).toEqual([]);
  });

  test('true でも、返事はいままでと同じ', () => {
    const respond = (extra: Obj) => createGroup.response({ result: put(extra), env: {}, stash: {} });
    expect(respond({ unlisted: true })).toEqual(respond({}));
  });

  test('スキーマの引数は任意', () => {
    const schema = fs.readFileSync(path.join(__dirname, '../graphql/schema.graphql'), 'utf8');
    const args = /\n  createGroup\(([\s\S]*?)\n  \): Group!/.exec(schema)![1];
    expect(args).toMatch(/^\s*unlisted: Boolean(?!!)/m);
  });
});

test('名前の索引の項目を書く JS は、createGroupIfNotExists だけ', () => {
  const js = path.join(__dirname, '../js');
  const writers = (fs.readdirSync(js, { recursive: true }) as string[])
    .filter(file => file.endsWith('.js'))
    .filter(file => /gsi2_sk\s*[:=](?!:)/.test(fs.readFileSync(path.join(js, file), 'utf8')));
  expect(writers).toEqual(['functions/createGroupIfNotExists.js']);
});
