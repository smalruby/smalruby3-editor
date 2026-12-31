// fetchDomainNodes Pipeline Function
// ドメインの全部のグループの行と端末の行を、1 回（最大 1 MB）ずつ読む (issue #5762)
//
// listConnectedNodesByDomain のパイプラインに、同じ Function をいくつか並べて使う
// （APPSYNC_JS は 1 つの Function で DynamoDB を 1 回しか読めないため）。
// 続きが無くなったら、残りの Function は DynamoDB を読まずに終わる。

import { runtime, util } from '@aws-appsync/utils';

export function request(ctx) {
  if (ctx.stash.finished) {
    runtime.earlyReturn(null);
  }

  const query = {
    operation: 'Query',
    query: {
      expression: 'pk = :pk AND begins_with(sk, :sk_prefix)',
      expressionValues: util.dynamodb.toMapValues({
        ':pk': `DOMAIN#${ctx.args.domain}`,
        ':sk_prefix': 'GROUP#'
      })
    },
    // 変数の行（#STATUS）は、joinedAt も hostId も持たない。キー（sk）は filter に書けないので、属性で分ける
    filter: {
      expression: 'attribute_exists(joinedAt) OR attribute_exists(hostId)'
    },
    projection: {
      expression: 'sk, id, groupId, hostId, heartbeatAt, expiresAt, #ttl',
      expressionNames: {
        '#ttl': 'ttl'
      }
    }
  };
  if (ctx.stash.nextToken) {
    query.nextToken = ctx.stash.nextToken;
  }
  return query;
}

export function response(ctx) {
  if (ctx.error) {
    util.error(ctx.error.message, ctx.error.type);
  }

  ctx.stash.items = ctx.stash.items.concat(ctx.result.items);
  ctx.stash.nextToken = ctx.result.nextToken;
  ctx.stash.finished = !ctx.result.nextToken;
  return null;
}
