/**
 * DynamoDB delete-snapshot archiver (issue #1053 / EPIC #1049 D7).
 *
 * The classroom tables are TTL-swept (365 days) with PITR disabled, so an
 * expired classroom used to leave no trace — and no way to honor a
 * "please restore it anyway" support request. This Lambda listens to the
 * tables' streams and, for every REMOVE (TTL sweep or explicit delete),
 * writes the deleted item as JSON into the submissions bucket under
 * `ddb-archive/…`. The bucket's lifecycle keeps those snapshots for
 * AFTER_EXPIRY_RETENTION_DAYS (default 90) after they were written, giving
 * operators about 90 days after expiry to rehydrate a classroom with
 * bin/restore-classroom or the admin UI (issue #1054).
 *
 * The submission files must last as long and no longer (issue #3280). S3
 * lifecycle counts from when an object was written, so when a submission or
 * assignment row goes, its files are copied onto themselves with an "expired"
 * tag — the tag-filtered lifecycle rule then deletes them
 * AFTER_EXPIRY_RETENTION_DAYS later. When a restore writes the assignment row
 * back (an INSERT on Classrooms), the mark is taken off every file under the
 * assignment again, so the restored files are not swept from under it.
 *
 * Layout (values are UUIDs / seat-NN, sanitized defensively):
 *   ddb-archive/classrooms/<classroomId>.json
 *   ddb-archive/memberships/<classroomId>/<memberId>.json
 *   ddb-archive/submissions/<classroomId>/<submissionId>.json
 *   ddb-archive/groups/<groupId>.json
 *   ddb-archive/lesson-progress/<classroomId>/<memberId>.json
 */
import {
  CopyObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import type { DynamoDBRecord, DynamoDBStreamEvent } from 'aws-lambda';
import { EXPIRED_AT_METADATA, EXPIRED_TAG_KEY, EXPIRED_TAG_VALUE } from './retention-lib';

const s3Client = new S3Client({});
const ARCHIVE_BUCKET = process.env.ARCHIVE_BUCKET_NAME || '';
const ARCHIVE_PREFIX = 'ddb-archive';

interface TableSpec {
  kind: string;
  pk: string;
  sk?: string;
}

/** Table base name (without the stage suffix) → snapshot layout. */
export const TABLE_SPECS: Record<string, TableSpec> = {
  Classrooms: { kind: 'classrooms', pk: 'classroomId' },
  ClassroomMemberships: { kind: 'memberships', pk: 'classroomId', sk: 'memberId' },
  ClassroomSubmissions: { kind: 'submissions', pk: 'classroomId', sk: 'submissionId' },
  ClassroomGroups: { kind: 'groups', pk: 'groupId' },
  // Seat × assignment lesson progress (#1597).
  ClassroomLessonProgress: { kind: 'lesson-progress', pk: 'classroomId', sk: 'memberId' },
};

/**
 * Resolve the table spec from a stream record's eventSourceARN.
 * Handles both prod names (`Classrooms`) and suffixed stage names
 * (`Classrooms-stg`). Unknown tables (e.g. KickRequests — 1h ephemera)
 * return null and are ignored.
 */
export function tableSpecFromArn(eventSourceARN?: string): TableSpec | null {
  const match = /:table\/([^/]+)\//.exec(eventSourceARN || '');
  if (!match) return null;
  const tableName = match[1];
  for (const [base, spec] of Object.entries(TABLE_SPECS)) {
    if (tableName === base || tableName.startsWith(`${base}-`)) {
      return spec;
    }
  }
  return null;
}

/** Keep snapshot keys one-segment-per-value even for hostile inputs. */
const pathSegment = (value: string): string => value.replace(/\//g, '_');

/**
 * Decide whether and where to snapshot one stream record.
 * Pure (no I/O) so the decision matrix is unit-testable.
 * @returns the S3 put plan, or null when the record is not archived
 */
export function snapshotPlanForRecord(record: DynamoDBRecord): { key: string; body: string } | null {
  if (record.eventName !== 'REMOVE') return null;
  const spec = tableSpecFromArn(record.eventSourceARN);
  if (!spec) return null;
  const oldImage = record.dynamodb?.OldImage;
  if (!oldImage) return null;

  const item = unmarshall(oldImage as Record<string, AttributeValue>);
  const pkValue = item[spec.pk];
  if (typeof pkValue !== 'string' || pkValue.length === 0) return null;
  // The Classrooms table reuses its key-space for eval-quota counters
  // (classroomId = "eval-quota#<sub>#<day>") — operational data, skip.
  if (pkValue.startsWith('eval-quota#')) return null;
  // The Memberships table keeps short-lived kick markers in their own
  // partition (classroomId = "kicked#<classroomId>", issue #1821) — they only
  // carry the kick banner for 1h and hold a session token, skip.
  if (spec.kind === 'memberships' && pkValue.startsWith('kicked#')) return null;

  let key: string;
  if (spec.sk) {
    const skValue = item[spec.sk];
    if (typeof skValue !== 'string' || skValue.length === 0) return null;
    key = `${ARCHIVE_PREFIX}/${spec.kind}/${pathSegment(pkValue)}/${pathSegment(skValue)}.json`;
  } else {
    key = `${ARCHIVE_PREFIX}/${spec.kind}/${pathSegment(pkValue)}.json`;
  }

  const approximate = record.dynamodb?.ApproximateCreationDateTime;
  const body = JSON.stringify({
    table: spec.kind,
    deletedAt: typeof approximate === 'number' ? new Date(approximate * 1000).toISOString() : null,
    eventId: record.eventID || null,
    item,
  });
  return { key, body };
}

/** What to do with the files of one stream record (issue #3280). */
export interface FilesPlan {
  /** mark = tag the files as expired, unmark = take the tag off (restore). */
  action: 'mark' | 'unmark';
  /** Every object under this prefix is handled. */
  prefix: string;
}

/** A key value usable as one path segment: not empty, no separator, no reserved row prefix. */
const isPlainSegment = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && !value.includes('/') && !value.includes('#');

/**
 * Decide which submission-bucket files a stream record affects. Pure.
 * - REMOVE of a submission → its files `<classroomId>/<submissionId>/` are marked expired.
 * - REMOVE of an assignment row (it has a joinCode) → its files `<classroomId>/assignment/`.
 * - INSERT of an assignment row (a restore writes it back) → every file under
 *   `<classroomId>/` is unmarked. A brand-new assignment has no files yet, so
 *   this is a no-op for it. The stream carries only OLD_IMAGE, so the key is read.
 * Grading / eval-quota rows (their key holds `#`) and the other tables hold no files.
 * @param record - one DynamoDB stream record
 * @returns the plan, or null when no file is affected
 */
export function filesPlanForRecord(record: DynamoDBRecord): FilesPlan | null {
  const spec = tableSpecFromArn(record.eventSourceARN);
  if (!spec) return null;

  if (record.eventName === 'INSERT') {
    if (spec.kind !== 'classrooms') return null;
    const keys = record.dynamodb?.Keys;
    if (!keys) return null;
    const { classroomId } = unmarshall(keys as Record<string, AttributeValue>);
    return isPlainSegment(classroomId) ? { action: 'unmark', prefix: `${classroomId}/` } : null;
  }

  if (record.eventName !== 'REMOVE') return null;
  const oldImage = record.dynamodb?.OldImage;
  if (!oldImage) return null;
  const item = unmarshall(oldImage as Record<string, AttributeValue>);
  if (spec.kind === 'submissions') {
    if (!isPlainSegment(item.classroomId) || !isPlainSegment(item.submissionId)) return null;
    return { action: 'mark', prefix: `${item.classroomId}/${item.submissionId}/` };
  }
  if (spec.kind === 'classrooms') {
    if (!isPlainSegment(item.classroomId) || typeof item.joinCode !== 'string') return null;
    return { action: 'mark', prefix: `${item.classroomId}/assignment/` };
  }
  return null;
}

/** True when S3 reports the object as missing (HeadObject has no body, so only the status tells). */
function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404;
}

/** CopySource is `<bucket>/<key>` with each key segment URL-encoded. */
const copySourceOf = (key: string): string =>
  `${ARCHIVE_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;

/**
 * Mark or unmark one object by copying it onto itself. The copy restarts the
 * object's lifecycle clock; the tag decides which rule applies. Objects already
 * in the wanted state are left alone, so a retried batch never pushes the
 * deletion further out.
 * @param key - object key
 * @param action - mark or unmark
 * @param stampedAt - ISO time to record as the expiry (mark only)
 * @returns true when the object was copied
 */
async function applyFileMark(key: string, action: FilesPlan['action'], stampedAt: string): Promise<boolean> {
  let head;
  try {
    head = await s3Client.send(new HeadObjectCommand({ Bucket: ARCHIVE_BUCKET, Key: key }));
  } catch (err) {
    if (isNotFound(err)) return false; // deleted since the listing (e.g. a resubmission)
    throw err;
  }
  const { [EXPIRED_AT_METADATA]: marked, ...metadata } = head.Metadata || {};
  if ((action === 'mark') === (marked !== undefined)) return false;

  try {
    await s3Client.send(new CopyObjectCommand({
      Bucket: ARCHIVE_BUCKET,
      Key: key,
      CopySource: copySourceOf(key),
      MetadataDirective: 'REPLACE',
      ...(head.ContentType ? { ContentType: head.ContentType } : {}),
      ...(head.CacheControl ? { CacheControl: head.CacheControl } : {}),
      ...(head.ContentDisposition ? { ContentDisposition: head.ContentDisposition } : {}),
      ...(head.ContentEncoding ? { ContentEncoding: head.ContentEncoding } : {}),
      Metadata: action === 'mark' ? { ...metadata, [EXPIRED_AT_METADATA]: stampedAt } : metadata,
      // REPLACE without Tagging drops the tag (unmark).
      TaggingDirective: 'REPLACE',
      ...(action === 'mark' ? { Tagging: `${EXPIRED_TAG_KEY}=${EXPIRED_TAG_VALUE}` } : {}),
    }));
  } catch (err) {
    // Deleted between the HEAD and the copy (a resubmission removes the old
    // files right after its row): nothing left to mark, so do not fail the batch.
    if (isNotFound(err)) return false;
    throw err;
  }
  return true;
}

/**
 * Apply a files plan to every object under its prefix.
 * @param plan - from filesPlanForRecord
 * @param stampedAt - ISO time to record as the expiry
 */
async function applyFilesPlan(plan: FilesPlan, stampedAt: string): Promise<void> {
  let continuationToken: string | undefined;
  do {
    const page = await s3Client.send(new ListObjectsV2Command({
      Bucket: ARCHIVE_BUCKET,
      Prefix: plan.prefix,
      ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
    }));
    const keys = (page.Contents || []).map(o => o.Key).filter((k): k is string => typeof k === 'string');
    await Promise.all(keys.map(key => applyFileMark(key, plan.action, stampedAt)));
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
}

/**
 * Stream handler. Malformed records are logged and skipped (never block the
 * shard on bad data); S3 failures throw so the event source retries with
 * bisectBatchOnError — losing a snapshot would defeat the safety net.
 */
export const handler = async (event: DynamoDBStreamEvent): Promise<void> => {
  let failures = 0;
  for (const record of event.Records || []) {
    let plan: { key: string; body: string } | null;
    let filesPlan: FilesPlan | null;
    try {
      plan = snapshotPlanForRecord(record);
      filesPlan = filesPlanForRecord(record);
    } catch (err) {
      console.error('archiver: skipping malformed record', record.eventID, err);
      continue;
    }

    if (plan) {
      try {
        await s3Client.send(new PutObjectCommand({
          Bucket: ARCHIVE_BUCKET,
          Key: plan.key,
          Body: plan.body,
          ContentType: 'application/json',
        }));
      } catch (err) {
        console.error('archiver: snapshot write failed', plan.key, err);
        failures++;
      }
    }

    if (filesPlan) {
      const approximate = record.dynamodb?.ApproximateCreationDateTime;
      const stampedAt = new Date(typeof approximate === 'number' ? approximate * 1000 : Date.now()).toISOString();
      try {
        await applyFilesPlan(filesPlan, stampedAt);
      } catch (err) {
        console.error('archiver: file mark failed', filesPlan.action, filesPlan.prefix, err);
        failures++;
      }
    }
  }
  if (failures > 0) {
    throw new Error(`archiver: ${failures} snapshot write(s) or file mark(s) failed`);
  }
};
