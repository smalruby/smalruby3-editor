#!/usr/bin/env npx ts-node
/**
 * Operator CLI: すでにある課題の保存期限を、作った日から 1 年（既定 365 日）まで延ばす（issue #3237）。
 *
 * 課題の保存期限（CLASSROOM_TTL_DAYS）を 90 日から 365 日にしたとき、すでにある課題は
 * 古い期限のままなので、このスクリプトで延ばす。判断は lambda/ttl-extend-lib.ts。
 *
 * - 対象: まだ消えていない課題（Classrooms）と、その課題の席（Memberships）・提出（Submissions）・
 *   レッスンの進み（LessonProgress）・共同の先生の索引（CoTeacherIndex の `assignment#<id>`）。
 * - 延ばすだけ。縮めない・消えたものは生き返らせない・退室させた席は延ばさない。
 *   書くときも条件（いまの ttl が新しい値より小さい）を付けるので、その間に Lambda が書いた値を縮めない。
 * - 何度流してもよい（2 回目は書くものが無い）。Lambda を 365 日にする前に流したときは、
 *   デプロイのあとにもう一度流す（その間に席の更新や新しい提出が 90 日の期限を書くため）。
 *
 * 出すのは件数だけ（名前・参加コードを出さない）。
 *
 * Usage (from infra/smalruby-classroom, with AWS credentials for the stage):
 *   npx ts-node bin/extend-classroom-ttl.ts                # dry-run（既定）
 *   npx ts-node bin/extend-classroom-ttl.ts --apply        # 書く
 *   npx ts-node bin/extend-classroom-ttl.ts --days 400     # 日数を変える
 *
 * The stage comes from the .env symlink (STAGE), same as cdk deploy.
 * Runbook: docs/classroom/operations.md
 */
import 'dotenv/config';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { resourceNamesForStage } from '../lambda/restore-lib';
import { extendedChildTtl, extendedClassroomTtl, parseExtendTtlArgs } from '../lambda/ttl-extend-lib';

type Row = Record<string, unknown>;

const stage = process.env.STAGE || 'stg';
const names = resourceNamesForStage(stage);
const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

async function scanEverything(tableName: string): Promise<Row[]> {
  const items: Row[] = [];
  let startKey: Row | undefined;
  do {
    const res = await docClient.send(new ScanCommand({ TableName: tableName, ExclusiveStartKey: startKey }));
    items.push(...((res.Items || []) as Row[]));
    startKey = res.LastEvaluatedKey as Row | undefined;
  } while (startKey);
  return items;
}

async function queryByClassroom(tableName: string, classroomId: string): Promise<Row[]> {
  const items: Row[] = [];
  let startKey: Row | undefined;
  do {
    const res = await docClient.send(new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'classroomId = :cid',
      ExpressionAttributeValues: { ':cid': classroomId },
      ExclusiveStartKey: startKey,
    }));
    items.push(...((res.Items || []) as Row[]));
    startKey = res.LastEvaluatedKey as Row | undefined;
  } while (startKey);
  return items;
}

/**
 * 条件付きで ttl を書く。いまの ttl が新しい値より小さいときだけ書く（縮めない）。
 * 退室させた席（kicked）は書かない。
 * @returns 書いたら true、条件で書かなかったら false
 */
async function raiseTtl(tableName: string, key: Row, ttl: number): Promise<boolean> {
  try {
    await docClient.send(new UpdateCommand({
      TableName: tableName,
      Key: key,
      UpdateExpression: 'SET #t = :ttl',
      ConditionExpression: 'attribute_exists(#t) AND #t < :ttl AND (attribute_not_exists(#k) OR #k <> :true)',
      ExpressionAttributeNames: { '#t': 'ttl', '#k': 'kicked' },
      ExpressionAttributeValues: { ':ttl': ttl, ':true': true },
    }));
    return true;
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') return false;
    throw err;
  }
}

interface Tally { planned: number; written: number; skipped: number }
const tally = (): Tally => ({ planned: 0, written: 0, skipped: 0 });

async function main(): Promise<void> {
  const { apply, days } = parseExtendTtlArgs(process.argv.slice(2));
  const nowSec = Math.floor(Date.now() / 1000);
  console.log(`stage=${stage} days=${days} mode=${apply ? 'APPLY' : 'dry-run'}`);

  const counts: Record<string, Tally> = {
    classrooms: tally(), memberships: tally(), submissions: tally(), lessonProgress: tally(), coTeacherIndex: tally(),
  };
  const step = async (label: string, table: string, key: Row, ttl: number) => {
    counts[label].planned++;
    if (!apply) return;
    if (await raiseTtl(table, key, ttl)) counts[label].written++;
    else counts[label].skipped++;
  };

  const classrooms = await scanEverything(names.classroomsTable);
  const targets = new Map<string, number>();
  for (const item of classrooms) {
    const ttl = extendedClassroomTtl(item, days, nowSec);
    if (ttl !== null) targets.set(String(item.classroomId), ttl);
  }
  console.log(`classrooms scanned=${classrooms.length} to extend=${targets.size}`);

  const coTeacherRows = await scanEverything(names.coTeacherIndexTable);

  for (const [classroomId, ttl] of targets) {
    await step('classrooms', names.classroomsTable, { classroomId }, ttl);
    const children: [string, string, string][] = [
      ['memberships', names.membershipsTable, 'memberId'],
      ['submissions', names.submissionsTable, 'submissionId'],
      ['lessonProgress', names.lessonProgressTable, 'memberId'],
    ];
    for (const [label, table, sortKey] of children) {
      for (const row of await queryByClassroom(table, classroomId)) {
        const childTtl = extendedChildTtl(row, ttl, nowSec);
        if (childTtl !== null) await step(label, table, { classroomId, [sortKey]: row[sortKey] }, childTtl);
      }
    }
    for (const row of coTeacherRows.filter(r => r.resourceKey === `assignment#${classroomId}`)) {
      const childTtl = extendedChildTtl(row, ttl, nowSec);
      if (childTtl !== null) {
        await step('coTeacherIndex', names.coTeacherIndexTable,
          { coTeacherEmail: row.coTeacherEmail, resourceKey: row.resourceKey }, childTtl);
      }
    }
  }

  for (const [label, t] of Object.entries(counts)) {
    console.log(`  ${label}: planned=${t.planned}${apply ? ` written=${t.written} skipped=${t.skipped}` : ''}`);
  }
  if (!apply) console.log('dry-run: nothing written. re-run with --apply');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
