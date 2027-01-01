// listConnectedNodesByDomain Query Resolver
// ドメインの全部のグループについて、つながっている端末（ホストとメンバー）を返す (issue #5762)
//
// 行を読むのは js/functions/fetchDomainNodes.js。ここでは、読んだ行から「つながっている」端末を選ぶ。
// 時計のずれと、stg・本番の間隔の違いを画面に持ちこまないように、経過の秒数も判定もサーバーで決める。

import { util } from '@aws-appsync/utils';

// heartbeat の間隔の何倍まで、つながっているとみなすか（2 回続けて届かなければ切れたとする）
const CONNECTED_INTERVALS = 2.5;

export function request(ctx) {
  if (!ctx.args.domain) {
    util.error('domain is required', 'ValidationError');
  }

  ctx.stash.items = [];
  ctx.stash.finished = false;
  return {};
}

export function response(ctx) {
  // 読み切れなかったときは、一部だけを返さない
  if (!ctx.stash.finished) {
    util.error('Too many items in the domain to read all nodes', 'TooManyItems');
  }

  const { domain } = ctx.args;
  const { items } = ctx.stash;
  const nowMs = util.time.nowEpochMilliSeconds();
  const nowEpoch = Math.floor(nowMs / 1000);

  // TTL のほうが短い設定では、TTL を過ぎたグループ・端末はもう使えないので、短いほうに合わせる
  const hostInterval = +(ctx.env.MESH_HOST_HEARTBEAT_INTERVAL_SECONDS || '60');
  const hostTtl = +(ctx.env.MESH_HOST_HEARTBEAT_TTL_SECONDS || '150');
  const hostLimit = Math.min(hostInterval * CONNECTED_INTERVALS, hostTtl);
  const memberInterval = +(ctx.env.MESH_MEMBER_HEARTBEAT_INTERVAL_SECONDS || '120');
  const memberTtl = +(ctx.env.MESH_MEMBER_HEARTBEAT_TTL_SECONDS || '600');
  const memberLimit = Math.min(memberInterval * CONNECTED_INTERVALS, memberTtl);

  const nodes = [];

  // ホストの heartbeat が切れたグループと、期限を過ぎたグループは、メンバーの行が残っていても数えない
  const liveGroups = {};
  for (const item of items) {
    if (item.sk.endsWith('#METADATA') && item.heartbeatAt) {
      const seconds = Math.max(nowEpoch - item.heartbeatAt, 0);
      const expired = item.expiresAt && util.time.parseISO8601ToEpochMilliSeconds(item.expiresAt) <= nowMs;
      if (seconds <= hostLimit && !expired) {
        liveGroups[item.id] = true;
        nodes.push({
          id: item.hostId,
          groupId: item.id,
          domain: domain,
          isHost: true,
          secondsSinceHeartbeat: seconds,
          heartbeatIntervalSeconds: hostInterval
        });
      }
    }
  }

  for (const item of items) {
    if (!item.sk.endsWith('#METADATA') && liveGroups[item.groupId] && item.ttl) {
      // メンバーの行は heartbeat の時刻を持たない。ttl が「最後の heartbeat + TTL」なので、逆算する
      const seconds = Math.max(nowEpoch - (item.ttl - memberTtl), 0);
      if (seconds <= memberLimit) {
        nodes.push({
          id: item.id,
          groupId: item.groupId,
          domain: domain,
          isHost: false,
          secondsSinceHeartbeat: seconds,
          heartbeatIntervalSeconds: memberInterval
        });
      }
    }
  }

  return nodes;
}
