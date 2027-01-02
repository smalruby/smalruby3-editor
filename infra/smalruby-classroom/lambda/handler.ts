import { APIGatewayProxyEventV2, APIGatewayProxyResultV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  DeleteCommand,
  UpdateCommand,
  BatchWriteCommand,
  BatchGetCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import * as crypto from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import { classifyAnthropicError, createAnthropicClient, describeAnthropicError } from './anthropic-client';
import {
  AiUsage,
  buildAiUsage,
  jstDate,
  seatFromMemberId,
  seatStatusKey,
  todayCountsBySeat,
  usagePk,
} from './ai-usage-lib';
import {
  LessonInputError,
  lessonSettingOf,
  mergeLessonProgress,
  validateLessonProgressInput,
  validateLessonScoringUpdate,
  validateLessonSetting,
  type LessonProgress,
} from './lesson-lib';
import {
  StandardSourceInputError,
  standardSourceOf,
  validateStandardSource,
} from './standard-source-lib';
import {
  hasUnreturnedSubmission,
  isSeatOccupied,
  unreturnedCountOf,
  unreturnedDeltaOnOccupancy,
  unreturnedDeltaOnSubmit,
  unreturnedDeltaOnUpdate,
} from './unreturned-count-lib';
import {
  type CarriedFeedback,
  SUBMISSION_STATUS_UPLOADING,
  carriedFeedbackAttributes,
  carriedFeedbackOf,
  isCommittedSubmission,
  latestCommittedSubmission,
  previousTeacherCommentOf,
  resubmitRequestedOf,
  unchangedSinceReadCondition,
} from './submission-lib';
import { ttlWithinClassroom } from './retention-lib';
import { googleClassroomMock, googleClassroomMockScenario } from './google-classroom-mock';
import {
  BROADCAST_PARTITION,
  broadcastMarkTtl,
  broadcastReadPartition,
  isBroadcastActive,
  toTeacherBroadcast,
  type TeacherBroadcast,
} from './broadcast-lib';
import { inboxPartitions, mergeInboxes } from './inbox-lib';
import {
  MAX_PLAY_SHARE_BYTES,
  PLAY_CODE_LENGTH,
  createRateLimiter,
  isPlayShareAllowed,
  isPlayShareId,
  newPlayMeshDomain,
  isPlayShareOpenable,
  nextPlayShareSetting,
  normalizePlayCode,
  playShareObjectKey,
  playShareOwnerKeyOfSeat,
  playShareOwnerKeyOfTeacher,
  playShareSeconds,
  playShareSettingOf,
  requestedPlayShareSeconds,
  type PlayShareStatus,
} from './play-share-lib';
import {
  classAssignmentStatus,
  isSeatTakeoverable,
  isValidClassSeatId,
  latestPresenceBySeat,
  lessonDateUndecidedOf,
  resolveTodayAssignmentId,
  seatStartedBefore,
  seatTakeoverCutoff,
  sortClassAssignments,
  todayLessonSortDate,
} from './class-assignments-lib';

// --- Configuration ---

const CLASSROOMS_TABLE = process.env.CLASSROOMS_TABLE_NAME || 'Classrooms';
const MEMBERSHIPS_TABLE = process.env.MEMBERSHIPS_TABLE_NAME || 'ClassroomMemberships';
const SUBMISSIONS_TABLE = process.env.SUBMISSIONS_TABLE_NAME || 'ClassroomSubmissions';
const KICK_REQUESTS_TABLE = process.env.KICK_REQUESTS_TABLE_NAME || 'ClassroomKickRequests';
const GROUPS_TABLE = process.env.GROUPS_TABLE_NAME || 'ClassroomGroups';
// 共同管理者 email → 資源 の逆引き（#1146）。list 属性は GSI にできないため別テーブル。
const CO_TEACHER_INDEX_TABLE = process.env.CO_TEACHER_INDEX_TABLE_NAME || 'ClassroomCoTeacherIndex';
const SUBMISSIONS_BUCKET = process.env.SUBMISSIONS_BUCKET_NAME || 'smalruby-classroom-submissions';
// みんなの課題 — nationwide shared assignment library (EPIC #1066)
const SHARED_ASSIGNMENTS_TABLE = process.env.SHARED_ASSIGNMENTS_TABLE_NAME || 'SharedAssignments';
const SHARED_REPORTS_TABLE = process.env.SHARED_REPORTS_TABLE_NAME || 'SharedAssignmentReports';
// お知らせ (notification center, EPIC #1111) — admin → teacher notices. The
// admin stack writes items; this API lists/marks-read for the teacher.
const NOTIFICATIONS_TABLE = process.env.NOTIFICATIONS_TABLE_NAME || 'ClassroomNotifications';
// 席 × 課題のレッスンの進み具合（#1597）。
const LESSON_PROGRESS_TABLE = process.env.LESSON_PROGRESS_TABLE_NAME || 'ClassroomLessonProgress';
// 作品をスマホで見せる（#5778）の、短い時間だけの共有の記録。
const PLAY_SHARES_TABLE = process.env.PLAY_SHARES_TABLE_NAME || 'ClassroomPlayShares';
// rubytee relay の表（読み取りだけ・#1311）。未設定ならメンバー一覧の aiUsage は null
const RUBYTEE_RATE_LIMIT_TABLE = process.env.RUBYTEE_RATE_LIMIT_TABLE_NAME || '';
const RUBYTEE_USAGE_TABLE = process.env.RUBYTEE_USAGE_TABLE_NAME || '';
const SHARED_BUCKET = process.env.SHARED_BUCKET_NAME || 'smalruby-shared-assignments';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const MICROSOFT_CLIENT_ID = process.env.MICROSOFT_CLIENT_ID || '';
const DEV_BYPASS_TOKEN = process.env.DEV_BYPASS_TOKEN || '';
const STAGE = process.env.STAGE || 'stg';
const CORS_ALLOWED_ORIGINS = (process.env.CORS_ALLOWED_ORIGINS || '').split(',').map(o => o.trim());

const MAX_CLASS_NAME_LENGTH = 50;
const MAX_STUDENT_COUNT = parseInt(process.env.MAX_STUDENT_COUNT || '50', 10);
const MAX_NICKNAME_LENGTH = 20;
// 6-digit alphanumeric, excluding confusing chars (I, O, 0, 1)
const JOIN_CODE_CHARS = 'abcdefghjklmnpqrstuvwxyz23456789';
const JOIN_CODE_LENGTH = 6;
// Classroom TTL from environment (default 365 days — covers a whole school year so
// term-end batch evaluation can still read every submission)
const CLASSROOM_TTL_DAYS = parseInt(process.env.CLASSROOM_TTL_DAYS || '365', 10);
const CLASSROOM_TTL_SECONDS = CLASSROOM_TTL_DAYS * 24 * 60 * 60;
// Session and membership TTL matches classroom TTL. New rows never outlive
// the assignment row: the ttl is capped at the classroom's (issue #3280).
const SESSION_TTL_SECONDS = CLASSROOM_TTL_SECONDS;
// Token expiry is validated by each provider's library:
// - Google: google-auth-library checks exp automatically
// - Microsoft: jose jwtVerify checks exp automatically
// No custom ID_TOKEN_MAX_AGE_SECONDS check needed.
// Rate limiting for join endpoint (per IP)
const JOIN_RATE_LIMIT_WINDOW_SECONDS = parseInt(process.env.JOIN_RATE_LIMIT_WINDOW_SECONDS || '60', 10);
// A whole class shares one school IP: 40 students opening the assignment make 80 requests
// (lookup + join), and each student waiting for a seat adds 12 lookups a minute (#5375).
const JOIN_RATE_LIMIT_MAX_ATTEMPTS = parseInt(process.env.JOIN_RATE_LIMIT_MAX_ATTEMPTS || '200', 10);
const JOIN_CODE_REGEX = new RegExp(`^[${JOIN_CODE_CHARS}]{${JOIN_CODE_LENGTH}}$`);
// Session activity TTL — determines "seated" status for teachers (default 1 hour)
const SESSION_ACTIVE_TTL_SECONDS = parseInt(process.env.SESSION_ACTIVE_TTL_SECONDS || '3600', 10);
// Submission config (TTL matches classroom TTL, capped at the classroom's ttl — issue #3280)
const SUBMISSION_TTL_SECONDS = CLASSROOM_TTL_SECONDS;
const MAX_PROJECT_NAME_LENGTH = 100;
const PRESIGNED_URL_UPLOAD_EXPIRY = parseInt(process.env.PRESIGNED_URL_UPLOAD_EXPIRY || '300', 10); // default 5 minutes
const PRESIGNED_URL_DOWNLOAD_EXPIRY = parseInt(process.env.PRESIGNED_URL_DOWNLOAD_EXPIRY || '3600', 10); // default 1 hour
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_SCREENSHOT_COUNT = 20;
// Sprite names are short; this only stops an oversized payload (#1239).
const MAX_SCREENSHOT_LABEL_LENGTH = 100;
const MAX_TEACHER_COMMENT_LENGTH = 500;
// Kick request TTL: short-lived (1h) since the student is actively waiting
// for the teacher to act. Expired requests are removed by DynamoDB TTL.
const KICK_REQUEST_TTL_SECONDS = parseInt(process.env.KICK_REQUEST_TTL_SECONDS || '3600', 10);
const MAX_KICK_REQUEST_REASON_LENGTH = 200;
// Group (組) metadata TTL: groups are the teacher's year-long organizing
// concept and carry no student work, so they outlive the 90-day classroom
// retention. 400 days covers a school year (April–March) plus a buffer.
const GROUP_TTL_DAYS = parseInt(process.env.GROUP_TTL_DAYS || '400', 10);
const GROUP_TTL_SECONDS = GROUP_TTL_DAYS * 24 * 60 * 60;
const MAX_GROUP_NAME_LENGTH = 50;
// How many prior lessons of the same group to inspect when looking up the
// student's previous returned comment on join (personalized recap).
const PREVIOUS_COMMENT_LOOKBACK = 3;
// みんなの課題 (EPIC #1066): shared items are permanent (no TTL), so quota
// counters reuse the Classrooms table's reserved key space (TTL-cleaned)
// instead. Retention decisions: spike #1067 D10-D12.
const SHARE_DAILY_LIMIT = parseInt(process.env.SHARE_DAILY_LIMIT || '10', 10);
const REPORT_DAILY_LIMIT = parseInt(process.env.REPORT_DAILY_LIMIT || '20', 10);
const SHARED_STARTER_MAX_BYTES = parseInt(process.env.SHARED_STARTER_MAX_BYTES || String(50 * 1024 * 1024), 10);
const SHARED_REPORT_TTL_SECONDS = 90 * 24 * 60 * 60;
const SHARED_LIST_PAGE_SIZE = 30;
const MAX_SHARED_TITLE_LENGTH = 50;
const MAX_SHARED_SUMMARY_LENGTH = 100;
const MAX_SHARED_TAGS = 5;
const MAX_SHARED_TAG_LENGTH = 20;
const MAX_SUPPLEMENT_URL_LENGTH = 500;
const MAX_AUTHOR_NAME_LENGTH = 30;
const MAX_AUTHOR_AFFILIATION_LENGTH = 50;
const MAX_SHARED_REPORT_REASON_LENGTH = 200;
// お知らせの一覧窓（= mark-read が既読化する範囲）。通知は短命な案内なので
// 直近 50 件で足りる想定（TTL は書き手の admin スタックが付ける）。
const NOTIFICATION_LIST_LIMIT = 50;

// Class (旧組) v2 data model: every assignment (Classrooms record) belongs to
// a class (ClassroomGroups record), and class-level GC linkage / co-teachers /
// studentCount are authoritative. The version is stamped on each group record
// so the client can trigger the one-time bulk migration when it sees older
// (or missing) versions on first class-list view.
const CLASSROOM_SCHEMA_VERSION = 2;
const MAX_TOPICS_PER_CLASS = 20;
const MAX_TOPIC_NAME_LENGTH = 50;
// Assignment content (lesson delivery): teacher-authored pages of
// (short text + optional image) plus an optional starter project, attached to
// a classroom. Objects live under {classroomId}/assignment/ in the
// submissions bucket and share its lifecycle expiry.
const MAX_ASSIGNMENT_PAGES = 10;
// 進み具合の送信の上限（席ごと・Lambda インスタンスごと。join と同じ in-memory 方式）。
// 想定は「できた」と「チャレンジを開いた」で 1 授業 20 回ほど（D8）なので、1 分 20 回は十分に広い。
const LESSON_PROGRESS_RATE_LIMIT_WINDOW_SECONDS = parseInt(process.env.LESSON_PROGRESS_RATE_LIMIT_WINDOW_SECONDS || '60', 10);
const LESSON_PROGRESS_RATE_LIMIT_MAX = parseInt(process.env.LESSON_PROGRESS_RATE_LIMIT_MAX || '20', 10);
// 同じ席の送信がぶつかったとき（2 つのタブなど）に読み直す回数。
const LESSON_PROGRESS_MAX_ATTEMPTS = 3;
const MAX_ASSIGNMENT_PAGE_TEXT_LENGTH = 500;
// Content types accepted for assignment page images (MIME → S3 key extension).
const ASSIGNMENT_IMAGE_CONTENT_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
};
// AI evaluation support (teacher-facing): the Lambda relays static-analysis
// results to the Anthropic API and returns grade proposals / comment drafts.
// One call handles at most EVAL_MAX_SUBMISSIONS submissions so the response
// fits API Gateway's hard 30s integration timeout — the client chunks a
// whole class into several calls (the cached system prompt is shared).
// Claude is reached via Workload Identity Federation (#1437); there is no
// API key path (#1438). Without the federation settings there is no client = 503.
// 25s per call: under API Gateway's 30s cap (previously no timeout at all, so
// a slow call was cut by the gateway). No retries — a re-sent timeout would
// double-bill and overrun the gateway limit.
const EVAL_ANTHROPIC_TIMEOUT_MS = 25 * 1000;
const { client: anthropicClient } = createAnthropicClient({
  env: process.env,
  timeout: EVAL_ANTHROPIC_TIMEOUT_MS,
  logLabel: 'classroom',
});
// Sonnet since #2422: Haiku gave same-shaped works different grades.
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const EVAL_MAX_SUBMISSIONS = parseInt(process.env.EVAL_MAX_SUBMISSIONS || '10', 10);
const EVAL_MAX_PSEUDOCODE_LENGTH = parseInt(process.env.EVAL_MAX_PSEUDOCODE_LENGTH || '4000', 10);
const EVAL_RATE_LIMIT_WINDOW_SECONDS = parseInt(process.env.EVAL_RATE_LIMIT_WINDOW_SECONDS || '3600', 10);
const EVAL_RATE_LIMIT_MAX_REQUESTS = parseInt(process.env.EVAL_RATE_LIMIT_MAX_REQUESTS || '60', 10);
// Durable per-teacher daily cap on Claude API calls (adversarial review):
// the in-memory hourly window resets on cold starts and is per-instance, so
// a DynamoDB counter enforces the real budget. One 35-student class costs
// ~4 chunked calls per run (grade or comment). 200 calls/day lets a teacher
// with 4–6 classes grade, comment and build criteria with a few retries
// (50 ran out within a day of real use, #2448). Env-configurable for tests
// and per-stage tuning.
const EVAL_DAILY_LIMIT = parseInt(process.env.EVAL_DAILY_LIMIT || '200', 10);
const EVAL_GRADES = ['S', 'A', 'B', 'C'];
// 作品をスマホで見せる（#5778）。見せる時間は環境変数（分）で変えられる。
const PLAY_SHARE_SECONDS = playShareSeconds(process.env.PLAY_SHARE_MINUTES);
const PLAY_SHARE_UPLOAD_URL_SECONDS = 5 * 60;
// 出してから確定するまでの上限。遅い回線で 10MB を送り終わるまで待つ。
const PLAY_SHARE_CONFIRM_SECONDS = 30 * 60;
const PLAY_SHARE_DOWNLOAD_URL_SECONDS = 2 * 60;
// 回数の制限（Lambda のインスタンスごと）。学校は 1 つの IP なので、QR も合言葉も参加と同じくらい広くする。
// 40 人のクラスが一斉に開くと、1 台 2 回（開く・［はじめる］）で 1 分に 80 回。開きなおしても届かない 200 回にする。
// 数は QR と合言葉で別に数える（片方が埋まっても、もう片方は使える）。
// インスタンスをまたぐ上限は API Gateway のルートごとの制限（合言葉の総当たりの見積もりは lib/classroom-stack.ts）。
const allowPlayById = createRateLimiter({ windowMs: 60 * 1000, max: 200 });
const allowPlayByCode = createRateLimiter({ windowMs: 60 * 1000, max: 200 });
const allowPlayShareCreate = createRateLimiter({ windowMs: 60 * 1000, max: 20 });

// --- DynamoDB Client ---

const ddbClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(ddbClient, {
  marshallOptions: { removeUndefinedValues: true },
});

// --- Paginated reads (#1146) ---

// DynamoDB は 1 回の Query で最大 1MB しか読まず、続きは
// LastEvaluatedKey で辿る。しかもこの 1MB 上限は **FilterExpression 適用前**
// に効くため、辿らないとテーブルが育った時点でエラーも出さずに黙って
// 取りこぼす。一覧系の読み取りは下の queryAll に寄せる。
// 上限は暴走（壊れたページャで無限ループ）を防ぐ保険。
// 不正値（NaN / 0 以下）はそのまま使うと 1 ページも読まずに空配列を返し、
// このヘルパーが無くそうとしている「黙って取りこぼす」挙動そのものになる。
// 既定へフォールバックして、設定ミスが一覧の消失に化けないようにする。
const parsedMaxPages = parseInt(process.env.DDB_MAX_PAGES || '25', 10);
const MAX_PAGES = Number.isFinite(parsedMaxPages) && parsedMaxPages > 0 ? parsedMaxPages : 25;

/**
 * Query を LastEvaluatedKey が無くなるまで辿って全項目を返す。
 * `Limit` 付き（= 上位 N 件だけ欲しい）の呼び出しには使わない。
 */
async function paginateAll(
  makeCommand: (startKey?: Record<string, unknown>) => QueryCommand,
): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  let startKey: Record<string, unknown> | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await docClient.send(makeCommand(startKey));
    items.push(...((result.Items || []) as Record<string, unknown>[]));
    startKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
    if (!startKey) {
      return items;
    }
  }
  // ページ上限に達した = 想定より遥かに大きいテーブル。取りこぼしは
  // 起きるが、無限ループよりは検知可能な形（ログ）で止める。
  console.warn('[ddb] pagination truncated at MAX_PAGES', { maxPages: MAX_PAGES, items: items.length });
  return items;
}

/**
 * ページングする Query（GSI 一覧など）。
 * Scan 版は置かない — 一覧経路の Scan は #1146 で全廃したので、
 * 「ページングしてくれる Scan」を用意しておくと表全体を読む経路が
 * 再び生えやすくなる（必要になったらそのとき書く）。
 */
async function queryAll(input: QueryCommand['input']): Promise<Record<string, unknown>[]> {
  return paginateAll(startKey => new QueryCommand({ ...input, ExclusiveStartKey: startKey }));
}

// BatchGetItem は 1 リクエスト 100 キーまで。
const BATCH_GET_LIMIT = 100;

/**
 * Fetch many items by key, in chunks of 100, retrying whatever DynamoDB hands
 * back as `UnprocessedKeys` (it throttles by returning keys, not by erroring —
 * dropping them would be the same silent-loss failure mode as an untraversed
 * `LastEvaluatedKey`). Keys that no longer exist are simply absent from the
 * result, which is what a lagging reverse-index row should look like (#1146).
 * @param tableName - table to read from
 * @param keys - primary keys to fetch (no duplicates: BatchGetItem rejects them)
 * @param options - reading options
 * @param options.fields - attributes to return (default: all of them)
 * @param options.requireAll - throw when some keys stay unread, for callers that must not
 *   take "could not read" for "does not exist"
 * @returns the items that still exist, in no particular order
 */
async function batchGetAll(
  tableName: string,
  keys: Record<string, unknown>[],
  { fields, requireAll = false }: { fields?: string[]; requireAll?: boolean } = {},
): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  for (let i = 0; i < keys.length; i += BATCH_GET_LIMIT) {
    let pending = keys.slice(i, i + BATCH_GET_LIMIT);
    for (let attempt = 0; pending.length > 0 && attempt < MAX_PAGES; attempt++) {
      const result = await docClient.send(new BatchGetCommand({
        RequestItems: {
          [tableName]: { Keys: pending, ...(fields ? { ProjectionExpression: fields.join(', ') } : {}) },
        },
      }));
      items.push(...((result.Responses?.[tableName] || []) as Record<string, unknown>[]));
      pending = (result.UnprocessedKeys?.[tableName]?.Keys || []) as Record<string, unknown>[];
    }
    if (pending.length > 0) {
      if (requireAll) {
        throw new Error(`BatchGet left unprocessed keys in ${tableName}`);
      }
      console.warn('[ddb] batchGet gave up on unprocessed keys', { tableName, pending: pending.length });
    }
  }
  return items;
}

// --- S3 Client ---

const s3Client = new S3Client({});

// --- Google Auth ---

const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

// --- Exported helpers (for testing) ---

export function getCorsHeaders(origin?: string): Record<string, string> {
  const allowed = origin && CORS_ALLOWED_ORIGINS.includes(origin) ? origin : CORS_ALLOWED_ORIGINS[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Google-Access-Token',
    'Content-Type': 'application/json',
  };
}

function generateCode(length: number): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += JOIN_CODE_CHARS[crypto.randomInt(JOIN_CODE_CHARS.length)];
  }
  return code;
}

export function generateJoinCode(): string {
  return generateCode(JOIN_CODE_LENGTH);
}

export function generateSessionToken(): string {
  return crypto.randomUUID();
}

export function validateClassName(name: unknown): string {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new ValidationError('Class name is required');
  }
  const trimmed = name.trim();
  if (trimmed.length > MAX_CLASS_NAME_LENGTH) {
    throw new ValidationError(`Class name must be ${MAX_CLASS_NAME_LENGTH} characters or less`);
  }
  return trimmed;
}

export function validateStudentCount(count: unknown): number {
  const n = typeof count === 'number' ? count : parseInt(String(count), 10);
  if (isNaN(n) || n < 1 || n > MAX_STUDENT_COUNT) {
    throw new ValidationError(`Student count must be between 1 and ${MAX_STUDENT_COUNT}`);
  }
  return n;
}

export function validateSeatNumber(seat: unknown, maxSeats: number): number {
  const n = typeof seat === 'number' ? seat : parseInt(String(seat), 10);
  if (isNaN(n) || n < 1 || n > maxSeats) {
    throw new ValidationError(`Seat number must be between 1 and ${maxSeats}`);
  }
  return n;
}

export function validateNickname(nickname: unknown): string | undefined {
  if (nickname === undefined || nickname === null || nickname === '') return undefined;
  if (typeof nickname !== 'string') {
    throw new ValidationError('Nickname must be a string');
  }
  const trimmed = nickname.trim();
  if (trimmed.length > MAX_NICKNAME_LENGTH) {
    throw new ValidationError(`Nickname must be ${MAX_NICKNAME_LENGTH} characters or less`);
  }
  return trimmed || undefined;
}

export function validateJoinCode(code: unknown): string {
  if (typeof code !== 'string' || code.trim().length !== JOIN_CODE_LENGTH) {
    throw new ValidationError(`Join code must be ${JOIN_CODE_LENGTH} characters`);
  }
  const lower = code.trim().toLowerCase();
  if (!JOIN_CODE_REGEX.test(lower)) {
    throw new ValidationError('Join code contains invalid characters');
  }
  return lower;
}

// --- Error classes ---

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class GoogleAPIError extends Error {
  statusCode: number;
  // Google's own error envelope (`error.status` / `error.message`), kept so the
  // response and the CloudWatch log can name the actual cause instead of the
  // opaque "Google Classroom API error" the teacher used to see (issue #1175).
  googleStatus: string;
  googleMessage: string;
  // Which of our calls failed, so the same HTTP status can be mapped to
  // different reasons (see googleApiErrorResponse).
  operation: string;
  constructor(statusCode: number, message: string, googleStatus = '', googleMessage = '', operation = '') {
    super(message);
    this.name = 'GoogleAPIError';
    this.statusCode = statusCode;
    this.googleStatus = googleStatus;
    this.googleMessage = googleMessage;
    this.operation = operation;
  }
}

// A student may not see classmates' submissions (#1239). `reason` tells the
// GUI which message to show: the assignment has peer view off, or it opens
// only after the student's own submission.
class PeerViewForbiddenError extends Error {
  reason: 'peer-view-off' | 'not-submitted';
  constructor(reason: 'peer-view-off' | 'not-submitted') {
    super(reason === 'peer-view-off'
      ? 'Peer view is off for this assignment'
      : 'Submit your own work to see classmates\' submissions');
    this.name = 'PeerViewForbiddenError';
    this.reason = reason;
  }
}

// The submission was deleted because the student resubmitted (#5513). The GUI
// tells it apart by `reason`. The text stays the one the released GUI already
// translates (classroom-error-messages.js); it shows an unknown one in English.
class SubmissionReplacedError extends Error {
  constructor() {
    super('Submission not found');
    this.name = 'SubmissionReplacedError';
  }
}

/** クラスの「作品をスマホで見せる」が切（#5778）。 */
class PlayShareDisabledError extends Error {
  constructor() {
    super('Showing projects on phones is turned off for this class');
    this.name = 'PlayShareDisabledError';
  }
}

class TooManyRequestsError extends Error {
  constructor() {
    super('Too many requests. Please try again later.');
    this.name = 'TooManyRequestsError';
  }
}

// Tombstone error: the member's row exists but is flagged kicked. Surface this
// to the student so the UI can show a specific "you were removed by the
// teacher" banner instead of the generic "session expired" alert.
class KickedError extends Error {
  joinCode: string;
  className: string;
  seatNumber: number;
  cause: string;
  constructor(joinCode: string, className: string, seatNumber: number, cause: string) {
    super('You were removed from the classroom by the teacher');
    this.name = 'KickedError';
    this.joinCode = joinCode;
    this.className = className;
    this.seatNumber = seatNumber;
    this.cause = cause;
  }
}

// Kick tombstone TTL: how long after a teacher kick we keep the row around so
// the kicked student's next verify-session can read the reason. Anything beyond
// this (1 hour) and we don't bother — the student will hit the regular "session
// expired" path. The tombstone is also consumed proactively when another
// student joins the seat.
const KICK_TOMBSTONE_TTL_SECONDS = parseInt(process.env.KICK_TOMBSTONE_TTL_SECONDS || '3600', 10);

// Kick marker (issue #1821): the seat tombstone above is keyed by seat
// (`seat-NN`), so a student who joins that seat right after the kick — the
// usual flow after a kick request is approved — overwrites it, and the kicked
// student's next verify-session fell through to 401 instead of 410. The kick
// is therefore also recorded in a separate item of the memberships table that
// nobody overwrites:
//   classroomId = `kicked#<classroomId>` (own partition: every per-classroom
//   Query — members, lookup, admin counts, lesson progress — never sees it)
//   memberId    = `<seat-NN>#<sha256(sessionToken) prefix>` (one per kicked session)
// It carries the kicked session's `sessionToken`, so verifySessionToken finds
// it through the existing sessionToken-index GSI (no new table or GSI), plus
// `kicked: true` and the same kick* attributes as the tombstone. A student who
// joins again gets a new sessionToken, so the marker never affects them.
export const KICK_MARKER_PARTITION_PREFIX = 'kicked#';

/** Key of the kick marker for one kicked session (issue #1821). */
export function kickMarkerKey(classroomId: string, memberId: string, sessionToken: string): { classroomId: string; memberId: string } {
  const digest = crypto.createHash('sha256').update(sessionToken).digest('hex').slice(0, 16);
  return { classroomId: `${KICK_MARKER_PARTITION_PREFIX}${classroomId}`, memberId: `${memberId}#${digest}` };
}

// --- Google Classroom API proxy ---

/** Max length of a Google error message we keep (logs + API response). */
const GOOGLE_ERROR_MESSAGE_MAX = 300;

/**
 * Pull `status` / `message` out of a Google API error envelope:
 * `{"error":{"code":404,"message":"...","status":"NOT_FOUND"}}`.
 *
 * Google also answers with HTML (front-end proxies, 5xx) and with bodies that
 * carry no envelope, so every failure mode degrades to empty strings instead of
 * throwing — this runs inside an error path and must never mask the original
 * failure.
 */
export function parseGoogleApiErrorBody(raw: string): { googleStatus: string; googleMessage: string } {
  const empty = { googleStatus: '', googleMessage: '' };
  if (!raw) return empty;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }
  const error = (parsed as { error?: unknown } | null)?.error;
  if (!error || typeof error !== 'object') return empty;
  const { status, message } = error as { status?: unknown; message?: unknown };
  return {
    googleStatus: typeof status === 'string' ? status : '',
    googleMessage: typeof message === 'string' ? message.slice(0, GOOGLE_ERROR_MESSAGE_MAX) : '',
  };
}

/**
 * Map a Google Classroom failure onto our API response.
 *
 * Before issue #1175 everything that was not 401/403 collapsed into a bare 502
 * "Google Classroom API error", which told the teacher nothing and left no way
 * to tell "the linked course is gone / you are not a teacher of it" (404) apart
 * from a malformed request (400). The Google-provided status and message are
 * passed through so the UI can show an actionable message, and `reason` gives
 * the UI a stable key to translate.
 *
 * `operation` names the call that failed. Google hides a course the caller is
 * not in behind a 404, so a 404 from `courseWork` creation does not mean "the
 * course is gone" — it means the teacher who pressed the button is not a
 * teacher of that course (issue #1184). That case gets its own reason so the
 * UI can say who to ask instead of blaming the link. The teacher who linked
 * the course is the exception (`postCourseWorkAsLinker`): they are a teacher of
 * it, so their 404 really is a missing/unreachable course and falls through to
 * `googleCourseNotFound`, which tells them to link it again.
 */
export function googleApiErrorResponse(
  statusCode: number,
  googleStatus: string,
  googleMessage: string,
  operation = '',
): { statusCode: number; body: string } {
  let httpStatus: number;
  let reason: string;
  let error: string;
  if (statusCode === 404 && operation === 'postCourseWork') {
    httpStatus = 404;
    reason = 'googleNotCourseTeacher';
    error = 'You are not a teacher of the linked Google Classroom course.';
  } else if (statusCode === 401) {
    httpStatus = 401;
    reason = 'googleTokenExpired';
    error = 'Google access token expired. Please re-authorize.';
  } else if (statusCode === 403) {
    httpStatus = 403;
    reason = 'googlePermissionDenied';
    error = 'Insufficient Google Classroom permissions.';
  } else if (statusCode === 404) {
    httpStatus = 404;
    reason = 'googleCourseNotFound';
    error = 'Google Classroom course not found, or you are not a teacher of it.';
  } else if (statusCode === 400) {
    httpStatus = 400;
    reason = 'googleInvalidRequest';
    error = 'Google Classroom rejected the request.';
  } else {
    httpStatus = 502;
    reason = 'googleApiError';
    error = 'Google Classroom API error';
  }
  return {
    statusCode: httpStatus,
    body: JSON.stringify({
      error,
      reason,
      ...(googleStatus ? { googleStatus } : {}),
      ...(googleMessage ? { googleMessage } : {}),
    }),
  };
}

async function callGoogleClassroomAPI(
  accessToken: string,
  path: string,
  method: string = 'GET',
  body?: unknown,
  operation = '',
): Promise<unknown> {
  const url = `https://classroom.googleapis.com/v1/${path}`;
  // stg の確認では、Google の代わりにモックが答える（本番では使わない）。
  const mock = googleClassroomMockScenario(accessToken, { stage: STAGE, devBypassToken: DEV_BYPASS_TOKEN });
  const response = mock ? googleClassroomMock(mock, method, path, body) : await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    const { googleStatus, googleMessage } = parseGoogleApiErrorBody(raw);
    // Logged (never the access token) so a teacher report like issue #1175 can
    // be diagnosed from CloudWatch without reproducing it.
    console.error('Google Classroom API error', {
      method,
      path,
      httpStatus: response.status,
      googleStatus,
      googleMessage,
    });
    throw new GoogleAPIError(
      response.status,
      `Google Classroom API error: ${response.status}`,
      googleStatus,
      googleMessage,
      operation,
    );
  }
  return response.json();
}

function extractGoogleAccessToken(headers: Record<string, string | undefined>): string {
  const token = headers['x-google-access-token'];
  if (!token) {
    throw new AuthError('X-Google-Access-Token header is required');
  }
  return token;
}

// --- Microsoft JWKS ---

const MICROSOFT_JWKS_URI = 'https://login.microsoftonline.com/common/discovery/v2.0/keys';
const microsoftJWKS = createRemoteJWKSet(new URL(MICROSOFT_JWKS_URI));

// --- Auth helpers ---

/**
 * Decode a JWT payload without verification to inspect the issuer claim.
 */
function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new AuthError('Malformed token');
  const payload = Buffer.from(parts[1], 'base64url').toString('utf-8');
  return JSON.parse(payload);
}

/**
 * A verified teacher's identity. `sub` is the provider's stable user id
 * (Google sub / Microsoft oid) and is the classroom owner key. `email` is the
 * verified email claim (lowercased), used to match co-teacher invitations.
 * `email` may be null when the provider does not supply one.
 */
export interface TeacherIdentity {
  sub: string;
  email: string | null;
}

export async function verifyGoogleIdToken(idToken: string): Promise<TeacherIdentity> {
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub) {
      throw new AuthError('Invalid token payload');
    }
    // Only trust the email when Google marks it verified.
    const email = payload.email && payload.email_verified ? normalizeEmail(payload.email) : null;
    return { sub: payload.sub, email };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    throw new AuthError('Invalid or expired Google ID token');
  }
}

/**
 * The email of a Microsoft user, or null. Only an email Microsoft marks as
 * verified (`xms_edov`) is used. The claim arrives as a boolean or as a string
 * depending on the account type; anything unexpected counts as not verified.
 */
function verifiedMicrosoftEmail(payload: Record<string, unknown>): string | null {
  const verified = [true, 'true', '1', 1].includes(payload.xms_edov as string | number | boolean);
  const { email } = payload;
  return verified && typeof email === 'string' && email.includes('@') ? normalizeEmail(email) : null;
}

export async function verifyMicrosoftIdToken(idToken: string): Promise<TeacherIdentity> {
  if (!MICROSOFT_CLIENT_ID) {
    throw new AuthError('Microsoft authentication is not configured');
  }
  try {
    const { payload } = await jwtVerify(idToken, microsoftJWKS, {
      audience: MICROSOFT_CLIENT_ID,
    });
    // Validate issuer: must be Microsoft login endpoint
    const iss = payload.iss as string;
    if (!iss || !iss.startsWith('https://login.microsoftonline.com/')) {
      throw new AuthError('Invalid Microsoft token issuer');
    }
    // Use oid (object ID) as the unique identifier for the user
    const oid = (payload.oid || payload.sub) as string;
    if (!oid) {
      throw new AuthError('Invalid Microsoft token payload');
    }
    const email = verifiedMicrosoftEmail(payload as Record<string, unknown>);
    return { sub: oid, email };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    throw new AuthError('Invalid or expired Microsoft ID token');
  }
}

/**
 * Verify a teacher ID token from either Google or Microsoft.
 * Detects the provider by inspecting the JWT issuer claim.
 */
export async function verifyTeacherIdToken(idToken: string): Promise<TeacherIdentity> {
  // Dev bypass: accept DEV_BYPASS_TOKEN in non-production environments only
  if (DEV_BYPASS_TOKEN && idToken === DEV_BYPASS_TOKEN && STAGE !== 'prod') {
    return { sub: 'dev-test-teacher', email: 'dev-test-teacher@example.com' };
  }

  let payload: Record<string, unknown>;
  try {
    payload = decodeJwtPayload(idToken);
  } catch {
    throw new AuthError('Invalid token format');
  }

  const iss = payload.iss as string;
  if (iss && iss.startsWith('https://login.microsoftonline.com/')) {
    return verifyMicrosoftIdToken(idToken);
  }
  return verifyGoogleIdToken(idToken);
}

/**
 * 先生（ID トークン）と生徒（セッション）のどちらも使うルートで、先生のトークンかを見分ける。
 * JWT は `.` を含み、セッション（UUID）は含まない。
 */
function isTeacherToken(rawToken: string): boolean {
  const isDevBypass = DEV_BYPASS_TOKEN !== '' && rawToken === DEV_BYPASS_TOKEN && STAGE !== 'prod';
  return isDevBypass || rawToken.includes('.');
}

/** Normalize an email for storage/comparison: trim + lowercase. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Validate a co-teacher email supplied by a teacher when inviting. Returns the
 * normalized email or throws ValidationError. Intentionally lenient (a single
 * `@` with non-empty local/domain parts and a dot in the domain) — exact
 * deliverability is not checked; a wrong address is recoverable via removal.
 */
export function validateCoTeacherEmail(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('email is required');
  }
  const email = normalizeEmail(value);
  if (email.length === 0 || email.length > 254) {
    throw new ValidationError('email must be between 1 and 254 characters');
  }
  // Basic shape check: local@domain.tld, no spaces.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError('email is not a valid email address');
  }
  return email;
}

/**
 * Whether `email` appears in a stored co-teacher list. Both sides are
 * normalized: writes go through validateCoTeacherEmail, but older records (and
 * hand-edited items) may hold mixed case, and a case difference must never
 * decide authorization.
 */
function emailInCoTeacherList(list: unknown, email: string | null): boolean {
  if (!email || !Array.isArray(list)) return false;
  const target = normalizeEmail(email);
  return list.some(entry => typeof entry === 'string' && normalizeEmail(entry) === target);
}

/**
 * Whether the given teacher identity may manage the classroom: either they are
 * the owner (teacherSub) or their verified email is in the classroom's
 * coTeacherEmails list. Used by every teacher-facing ownership check.
 */
export function canManageClassroom(
  classroom: Record<string, unknown> | undefined,
  identity: TeacherIdentity,
): boolean {
  if (!classroom) return false;
  if (classroom.teacherSub === identity.sub) return true;
  return emailInCoTeacherList(classroom.coTeacherEmails, identity.email);
}

/**
 * Whether the teacher may manage the class (group): its owner, or a
 * class-level co-teacher. Shared by the group gate and by the assignment-level
 * check so a co-teacher never sees a class through one door and a 404 through
 * another (issue #1138).
 */
export function canManageGroup(
  group: Record<string, unknown> | undefined,
  identity: TeacherIdentity,
): boolean {
  if (!group) return false;
  if (group.teacherSub === identity.sub) return true;
  return emailInCoTeacherList(group.coTeacherEmails, identity.email);
}

/**
 * Class-aware manage check: classroom-level owner/co-teacher first (cheap,
 * no I/O), then the owning class (group) — its owner and class-level
 * co-teachers may manage every assignment inside it. Classroom-level
 * coTeacherEmails stay honored for pre-v2 records.
 */
async function canManageViaGroup(
  item: Record<string, unknown>,
  identity: TeacherIdentity,
): Promise<boolean> {
  if (canManageClassroom(item, identity)) {
    return true;
  }
  if (typeof item.groupId === 'string' && item.groupId) {
    const groupResult = await docClient.send(new GetCommand({
      TableName: GROUPS_TABLE,
      Key: { groupId: item.groupId },
    }));
    return canManageGroup(groupResult.Item, identity);
  }
  return false;
}

function extractBearerToken(authHeader?: string): string {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthError('Authorization header with Bearer token is required');
  }
  return authHeader.slice(7);
}

// --- Route handlers ---

async function handleCreateClassroom(identity: TeacherIdentity, body: Record<string, unknown>): Promise<APIGatewayProxyStructuredResultV2> {
  const className = validateClassName(body.className);
  let assignmentName = validateClassName(body.assignmentName); // reuse same validator (1-50 chars)
  const googleClassroomCourseId = typeof body.googleClassroomCourseId === 'string' ? body.googleClassroomCourseId.trim() : undefined;

  // Optional group (クラス) assignment — must be a class this teacher owns or co-manages.
  let groupId: string | undefined;
  let group: Record<string, unknown> | undefined;
  if (typeof body.groupId === 'string' && body.groupId) {
    group = await getManageableGroup(identity, body.groupId);
    groupId = body.groupId;
  }
  // v2: the class's studentCount is the source of truth — an assignment
  // created inside a class inherits it when the request omits the count.
  const studentCount = body.studentCount === undefined && group && typeof group.studentCount === 'number'
    ? group.studentCount
    : validateStudentCount(body.studentCount);
  const topic = body.topic !== undefined && body.topic !== null && body.topic !== ''
    ? validateTopicName(body.topic)
    : undefined;
  if (topic && groupId) {
    await ensureGroupTopic(groupId, group, topic);
  }
  const sortDate = body.sortDate !== undefined ? validateSortDate(body.sortDate) : undefined;
  // 授業日が未定 (#3481)。sortDate は並べる鍵として作成時刻のまま入れる。
  const lessonDateUndecided = validateLessonDateUndecided(body.lessonDateUndecided) === true;
  const meshGroupLimit = validateMeshGroupLimit(body.meshGroupLimit) ?? DEFAULT_MESH_GROUP_LIMIT;
  // 作るもとにした標準課題 (#3035)。任意: 送られなければ（null も）保存しない。
  const standardSource = validateStandardSource(body.standardSource) ?? null;

  // Auto-number duplicate assignment names within the same class. Inside a
  // class (組) the siblings are enumerated by groupId so a co-teacher's
  // assignments count too (#1138 / #1145); ungrouped (pre-v2) assignments have
  // no class row to key off, so they still match on className within the
  // creator's own assignments.
  // ページング必須: 1MB で打ち切られると既存の課題名を見落として重複を配ってしまう。
  const existingClassrooms = groupId
    ? await listAssignmentsInGroups([groupId])
    : await queryAll({
      TableName: CLASSROOMS_TABLE,
      IndexName: 'teacherSub-index',
      KeyConditionExpression: 'teacherSub = :ts',
      ExpressionAttributeValues: { ':ts': identity.sub },
    });
  const sameClassAssignments = existingClassrooms
    .filter(item => (groupId ? true : item.className === className) && item.status === 'active')
    .map(item => item.assignmentName as string);
  if (sameClassAssignments.includes(assignmentName)) {
    let suffix = 2;
    while (sameClassAssignments.includes(`${assignmentName} (${suffix})`)) {
      suffix++;
    }
    assignmentName = `${assignmentName} (${suffix})`;
  }

  // Generate unique join code (retry up to 5 times)
  let joinCode = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateJoinCode();
    const existing = await docClient.send(new QueryCommand({
      TableName: CLASSROOMS_TABLE,
      IndexName: 'joinCode-index',
      KeyConditionExpression: 'joinCode = :jc',
      ExpressionAttributeValues: { ':jc': candidate },
      Limit: 1,
    }));
    if (!existing.Items || existing.Items.length === 0) {
      joinCode = candidate;
      break;
    }
  }
  if (!joinCode) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Failed to generate unique join code' }) };
  }

  const now = new Date().toISOString();
  const classroomId = crypto.randomUUID();
  const ttl = Math.floor(Date.now() / 1000) + CLASSROOM_TTL_SECONDS;
  const expiresAt = new Date(ttl * 1000).toISOString();

  await docClient.send(new PutCommand({
    TableName: CLASSROOMS_TABLE,
    Item: {
      classroomId,
      teacherSub: identity.sub,
      className,
      assignmentName,
      joinCode,
      studentCount,
      googleClassroomCourseId: googleClassroomCourseId || undefined,
      groupId,
      topic,
      sortDate: sortDate || now,
      ...(lessonDateUndecided ? { lessonDateUndecided: true } : {}),
      meshGroupLimit,
      ...(standardSource ? { standardSource } : {}),
      // 返却していない提出の数 (#1972)。新しい課題は 0 から数える。
      unreturnedCount: 0,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      ttl,
    },
  }));

  return {
    statusCode: 201,
    body: JSON.stringify({ classroomId, className, assignmentName, joinCode, studentCount, googleClassroomCourseId: googleClassroomCourseId || null, groupId: groupId || null, topic: topic || null, sortDate: sortDate || now, lessonDateUndecided, meshGroupLimit, standardSource, status: 'active', createdAt: now, expiresAt }),
  };
}

// --- Co-teacher reverse index (#1146) ---

/** What a reverse-index row points at: an assignment (課題) or a class (組). */
type CoTeacherResourceType = 'assignment' | 'group';

/** Sort key of a reverse-index row. Prefixed so one email lists either kind. */
function coTeacherResourceKey(type: CoTeacherResourceType, id: string): string {
  return `${type}#${id}`;
}

/**
 * Keep the co-teacher reverse index in step with a resource's coTeacherEmails.
 * Writes only the difference, so re-saving an unchanged list costs nothing.
 *
 * Called after the resource itself is written: if this throws the caller gets
 * a 500 and retries, and because the sync is a diff of the *current* list the
 * retry (or any later edit of the same list) repairs the index. Authorization
 * never depends on the index — `canManageClassroom` still reads the list off
 * the item — so a lagging index only delays the resource showing up in the
 * teacher's list.
 * @param type - resource kind the row points at
 * @param id - classroomId or groupId
 * @param before - the co-teacher list as it was stored
 * @param after - the co-teacher list just written
 * @param ttl - the resource's ttl (epoch seconds), so rows expire with it
 */
async function syncCoTeacherIndex(
  type: CoTeacherResourceType,
  id: string,
  before: string[],
  after: string[],
  ttl?: unknown,
): Promise<void> {
  const beforeSet = new Set(before.map(normalizeEmail));
  const afterSet = new Set(after.map(normalizeEmail));
  const resourceKey = coTeacherResourceKey(type, id);
  const now = new Date().toISOString();
  const writes: Promise<unknown>[] = [];
  for (const email of afterSet) {
    if (!beforeSet.has(email)) {
      writes.push(docClient.send(new PutCommand({
        TableName: CO_TEACHER_INDEX_TABLE,
        Item: {
          coTeacherEmail: email,
          resourceKey,
          resourceType: type,
          resourceId: id,
          updatedAt: now,
          ...(typeof ttl === 'number' ? { ttl } : {}),
        },
      })));
    }
  }
  for (const email of beforeSet) {
    if (!afterSet.has(email)) {
      writes.push(docClient.send(new DeleteCommand({
        TableName: CO_TEACHER_INDEX_TABLE,
        Key: { coTeacherEmail: email, resourceKey },
      })));
    }
  }
  await Promise.all(writes);
}

/** Read the coTeacherEmails list from a classroom item, defaulting to []. */
function readCoTeacherEmails(item: Record<string, unknown>): string[] {
  return Array.isArray(item.coTeacherEmails) ? (item.coTeacherEmails as string[]) : [];
}

/**
 * Ids of the resources of one kind shared with this email, read off the
 * reverse index instead of scanning the resource table (#1146). The sort key
 * is `<type>#<id>`, so one `begins_with` picks either kind.
 * @param email - the co-teacher's verified email (already normalized)
 * @param type - assignment (課題) or group (組)
 * @returns the resource ids, deduplicated
 */
async function listCoTeacherResourceIds(
  email: string,
  type: CoTeacherResourceType,
): Promise<string[]> {
  const rows = await queryAll({
    TableName: CO_TEACHER_INDEX_TABLE,
    KeyConditionExpression: 'coTeacherEmail = :email AND begins_with(resourceKey, :prefix)',
    ExpressionAttributeValues: { ':email': email, ':prefix': `${type}#` },
  });
  const ids = new Set<string>();
  for (const row of rows) {
    if (typeof row.resourceId === 'string' && row.resourceId) {
      ids.add(row.resourceId);
    }
  }
  return [...ids];
}

/**
 * Classes (組) shared with this teacher as a class-level co-teacher. Read via
 * the co-teacher reverse index + BatchGet, so the cost scales with how many
 * classes this teacher co-manages rather than with the size of the groups
 * table — which matters because `ClassroomGroups` has a 400-day TTL and so
 * accumulates (#1146).
 */
async function listCoManagedGroups(identity: TeacherIdentity): Promise<Record<string, unknown>[]> {
  if (!identity.email) {
    return [];
  }
  const ids = await listCoTeacherResourceIds(normalizeEmail(identity.email), 'group');
  if (ids.length === 0) {
    return [];
  }
  const groups = await batchGetAll(GROUPS_TABLE, ids.map(groupId => ({ groupId })));
  // The index is eventually consistent with the item, and authorization still
  // reads the item's own list, so re-check it here rather than trusting the row.
  return groups.filter(item => item.teacherSub !== identity.sub
    && emailInCoTeacherList(item.coTeacherEmails, identity.email));
}

/**
 * Ids of every class (組) this teacher may manage: the ones they own plus the
 * ones they co-manage. Used to collect the assignments inside them (#1138).
 */
async function listManageableGroupIds(identity: TeacherIdentity): Promise<string[]> {
  const owned = await queryAll({
    TableName: GROUPS_TABLE,
    IndexName: 'teacherSub-index',
    KeyConditionExpression: 'teacherSub = :ts',
    ExpressionAttributeValues: { ':ts': identity.sub },
  });
  const ids = new Set<string>();
  for (const group of [...owned, ...(await listCoManagedGroups(identity))]) {
    if (typeof group.groupId === 'string') {
      ids.add(group.groupId);
    }
  }
  return [...ids];
}

/**
 * Assignments (課題) shared with this teacher one by one, i.e. their email sits
 * in the assignment's own `coTeacherEmails`. Read off the reverse index +
 * BatchGet: a list attribute cannot be a GSI key, and the Scan this replaces
 * was charged on every row of the classrooms table before the filter (#1146).
 * @param email - the co-teacher's verified email (already normalized)
 */
async function listAssignmentsCoTaughtBy(email: string): Promise<Record<string, unknown>[]> {
  const ids = await listCoTeacherResourceIds(email, 'assignment');
  if (ids.length === 0) {
    return [];
  }
  const items = await batchGetAll(CLASSROOMS_TABLE, ids.map(classroomId => ({ classroomId })));
  // Re-check against the item itself: the index may lag a removal, and
  // authorization has always been decided by the list stored on the item.
  return items.filter(item => emailInCoTeacherList(item.coTeacherEmails, email));
}

/**
 * Assignments filed under any of the given classes, whoever created them.
 * Queried through the `groupId-index` GSI, one Query per class, so the cost
 * scales with the assignments actually in those classes instead of with the
 * whole table (#1146). Managing a class grants access to everything inside it
 * regardless of who created each assignment (#1138), so this covers both
 * directions and replaces the old `groupId IN (...)` Scan — with it the
 * 100-operand `IN` cap, and the chunking it forced, are gone.
 */
async function listAssignmentsInGroups(groupIds: string[]): Promise<Record<string, unknown>[]> {
  const byId = new Map<string, Record<string, unknown>>();
  for (const groupId of new Set(groupIds)) {
    const items = await queryAll({
      TableName: CLASSROOMS_TABLE,
      IndexName: 'groupId-index',
      KeyConditionExpression: 'groupId = :gid',
      ExpressionAttributeValues: { ':gid': groupId },
    });
    for (const item of items) {
      byId.set(item.classroomId as string, item);
    }
  }
  return [...byId.values()];
}

/** Fetch the owning class (group) of an assignment, or undefined (pre-v2). */
async function getOwningGroup(
  classroom: Record<string, unknown>, consistentRead = false,
): Promise<Record<string, unknown> | undefined> {
  if (typeof classroom.groupId !== 'string' || !classroom.groupId) {
    return undefined;
  }
  const result = await docClient.send(new GetCommand({
    TableName: GROUPS_TABLE,
    Key: { groupId: classroom.groupId },
    ...(consistentRead ? { ConsistentRead: true } : {}),
  }));
  return result.Item;
}

/**
 * v2 seat count: the class's studentCount is authoritative, but only ever
 * grows the grid — max() with the assignment's own snapshot so an older
 * lesson never loses occupied seats when the class count is set smaller.
 */
function seatCountFor(
  classroom: Record<string, unknown>,
  group: Record<string, unknown> | undefined,
): number {
  const own = typeof classroom.studentCount === 'number' ? classroom.studentCount : 0;
  const groupCount = group && typeof group.studentCount === 'number' ? group.studentCount : 0;
  return Math.max(own, groupCount);
}

/**
 * When an assignment was archived, for the class stream (#1298). Only archived
 * items have one; items archived before archivedAt existed fall back to
 * updatedAt (no backfill — archiving was their last write in practice).
 */
function archivedAtOf(item: Record<string, unknown> | undefined): string | null {
  if (!item || item.status !== 'archived') return null;
  return (item.archivedAt || item.updatedAt || null) as string | null;
}

/**
 * The updatedAt that stands in for archivedAt on an item archived before
 * archivedAt existed (see archivedAtOf), or undefined. A write that bumps
 * updatedAt on such an item must pin this as archivedAt first, or the
 * stream's archive time would jump to the time of that unrelated edit.
 */
function legacyArchivedAt(item: Record<string, unknown> | undefined): string | undefined {
  if (!item || item.status !== 'archived' || item.archivedAt || !item.updatedAt) return undefined;
  return item.updatedAt as string;
}

/**
 * Shape a classroom item for the teacher-facing list/detail responses, adding
 * the co-teacher list and the requesting teacher's role (owner vs co-teacher).
 */
function mapClassroomSummary(item: Record<string, unknown>, identity: TeacherIdentity) {
  return {
    classroomId: item.classroomId,
    className: item.className,
    assignmentName: item.assignmentName || null,
    joinCode: item.joinCode,
    studentCount: item.studentCount,
    googleClassroomCourseId: item.googleClassroomCourseId || null,
    googleClassroomAlternateLink: item.googleClassroomAlternateLink || null,
    // 投稿済みの記録 (#3813)。画面が「投稿済み」を出し、二重に投稿しないため。
    ...googlePostedOf(item),
    createdAt: item.createdAt,
    expiresAt: item.ttl ? new Date((item.ttl as number) * 1000).toISOString() : null,
    coTeacherEmails: readCoTeacherEmails(item),
    groupId: item.groupId || null,
    topic: item.topic || null,
    sortDate: item.sortDate || item.createdAt || null,
    lessonDateUndecided: lessonDateUndecidedOf(item),
    hasAssignment: hasAssignmentContent(item),
    hasLesson: lessonSettingOf(item) !== null,
    meshGroupLimit: meshGroupLimitOf(item),
    // 作るもとにした標準課題 (#3035)。先生の画面が先生用の資料と新しい版の知らせに使う。
    standardSource: standardSourceOf(item),
    // 共有推奨 (#1106): 書き込みは admin スタックのみ。boolean へ投影する
    // （recommendedForSharingBy = admin email は内部情報）。
    recommendedForSharing: !!item.recommendedForSharingAt,
    status: item.status,
    archivedAt: archivedAtOf(item),
    role: item.teacherSub === identity.sub ? 'owner' : 'co-teacher',
    // 返却していない提出の数 (#1972)。数を持っていない課題（この項目より前に作り、
    // まだ埋めていないもの）とレッスンの課題（提出・返却の流れが無い）は項目を出さない。
    ...unreturnedCountFieldOf(item),
  };
}

/**
 * 一覧（`GET /classrooms`）の応答に足す `unreturnedCount`（#1972）。出さないときは空のオブジェクト。
 * @param item - Classrooms の item
 */
function unreturnedCountFieldOf(item: Record<string, unknown>): { unreturnedCount?: number } {
  if (lessonSettingOf(item) !== null) return {};
  const count = unreturnedCountOf(item);
  return count === undefined ? {} : { unreturnedCount: count };
}

/**
 * 課題の item の `unreturnedCount` を増減する（#1972）。数を持っている課題だけを動かす
 * （持っていない古い課題に足すと、すでにある提出のぶんだけずれた数ができてしまうため。
 * 古い課題は bin/backfill-unreturned-count.ts で埋める）。0 より下にはしない。
 * 付随的な集計なので、失敗しても本来の操作（提出・返却・退室）は止めない（fail-open）。
 * @param classroomId - 課題
 * @param delta - 増減（0 なら何もしない）
 */
async function adjustUnreturnedCount(classroomId: string, delta: number): Promise<void> {
  if (!delta) return;
  try {
    await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId },
      UpdateExpression: 'SET #u = #u + :d',
      ConditionExpression: delta < 0 ? 'attribute_exists(#u) AND #u >= :abs' : 'attribute_exists(#u)',
      ExpressionAttributeNames: { '#u': 'unreturnedCount' },
      ExpressionAttributeValues: delta < 0 ? { ':d': delta, ':abs': -delta } : { ':d': delta },
    }));
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') return;
    console.error('unreturnedCount update failed (ignored):', err);
  }
}

/**
 * 1 つの席の提出を全部読む（GSI。ふつうは 0〜2 件）。新しい GUI の提出は、確定するまで
 * `uploading` の行と前の提出が並ぶので（#2854）、`Limit: 1` で読まない（GSI の同じキーの
 * 並びは決まっていない）。確定した提出だけが要るときは `latestCommittedSubmission` で選ぶ。
 * @param classroomId - 課題
 * @param memberId - 席
 * @returns その席の提出
 */
async function querySeatSubmissions(classroomId: string, memberId: string): Promise<Record<string, unknown>[]> {
  return queryAll({
    TableName: SUBMISSIONS_TABLE,
    IndexName: 'classroomId-memberId-index',
    KeyConditionExpression: 'classroomId = :cid AND memberId = :mid',
    ExpressionAttributeValues: { ':cid': classroomId, ':mid': memberId },
  });
}

/**
 * その席に返却していない提出があるか（#1972。席の在・不在が変わるときに使う）。
 * 1 つの席の提出だけを GSI で読む（ふつうは 0〜1 件）。
 * @param classroomId - 課題
 * @param memberId - 席
 */
async function seatHasUnreturnedSubmission(classroomId: string, memberId: string): Promise<boolean> {
  const res = await docClient.send(new QueryCommand({
    TableName: SUBMISSIONS_TABLE,
    IndexName: 'classroomId-memberId-index',
    KeyConditionExpression: 'classroomId = :cid AND memberId = :mid',
    ExpressionAttributeValues: { ':cid': classroomId, ':mid': memberId },
    ProjectionExpression: 'memberId, #st, submittedAt',
    ExpressionAttributeNames: { '#st': 'status' },
  }));
  return hasUnreturnedSubmission((res?.Items || []) as Record<string, unknown>[]);
}

/**
 * 席の在・不在が変わったあとに数を直す（#1972）。fail-open。
 * @param classroomId - 課題
 * @param memberId - 席
 * @param wasOccupied - 変わる前に在席だったか
 * @param isOccupied - 変わったあとに在席か
 */
async function adjustUnreturnedCountOnOccupancy(
  classroomId: string, memberId: string, wasOccupied: boolean, isOccupied: boolean,
): Promise<void> {
  if (wasOccupied === isOccupied) return;
  try {
    const seatHasUnreturned = await seatHasUnreturnedSubmission(classroomId, memberId);
    await adjustUnreturnedCount(classroomId, unreturnedDeltaOnOccupancy(wasOccupied, isOccupied, seatHasUnreturned));
  } catch (err) {
    console.error('unreturnedCount occupancy update failed (ignored):', err);
  }
}

/**
 * Every assignment the teacher may see (owned, co-taught, or inside a class
 * they manage), merged by classroomId with owned rows winning. Shared by the
 * assignment list and the pending kick-request poll (#1200) so both agree on
 * what "this teacher's assignments" means.
 * @param identity - verified teacher
 * @param includeArchived - also return archived assignments
 */
async function listVisibleAssignments(
  identity: TeacherIdentity,
  includeArchived = false,
): Promise<Record<string, unknown>[]> {
  // Assignments the teacher owns — fast GSI query on teacherSub.
  const owned = await queryAll({
    TableName: CLASSROOMS_TABLE,
    IndexName: 'teacherSub-index',
    KeyConditionExpression: 'teacherSub = :ts',
    ExpressionAttributeValues: { ':ts': identity.sub },
  });

  // Everything else the teacher may see. Both halves are index lookups, so
  // this request no longer Scans the classrooms or the groups table at all
  // (#1146) — the cost now scales with what this teacher can see, not with how
  // much data every other teacher has accumulated:
  //   - assignments co-taught one by one, via the co-teacher reverse index
  //     (a list attribute cannot be a GSI key, hence the separate table);
  //   - assignments living inside a class (組) the teacher may manage, whether
  //     they own that class or co-manage it, via the `groupId-index` GSI.
  //     Managing a class grants access to everything inside it regardless of
  //     who created each assignment, so this covers both directions (issue
  //     #1138): a co-teacher must see the owner's assignments, and the owner
  //     must see assignments a co-teacher created. Keying off teacherSub would
  //     miss the other party, so key off groupId.
  const [coTaught, inGroups] = await Promise.all([
    identity.email ? listAssignmentsCoTaughtBy(normalizeEmail(identity.email)) : [],
    listManageableGroupIds(identity).then(listAssignmentsInGroups),
  ]);
  const shared = [...coTaught, ...inGroups];

  // Merge by classroomId (owned wins). Archived classes are excluded unless
  // the caller opts in with ?includeArchived=1 (the archive-list / restore UI,
  // issue #1050) — the default stays active-only so already-deployed frontends
  // never see archived items reappear.
  const byId = new Map<string, Record<string, unknown>>();
  for (const item of [...owned, ...shared]) {
    const id = item.classroomId as string;
    const visible = item.status === 'active' || (includeArchived && item.status === 'archived');
    if (visible && !byId.has(id)) {
      byId.set(id, item);
    }
  }
  return Array.from(byId.values());
}

async function handleListClassrooms(identity: TeacherIdentity, includeArchived = false): Promise<APIGatewayProxyStructuredResultV2> {
  const items = await listVisibleAssignments(identity, includeArchived);
  // 授業をしたか（#3812）。課題の数だけ件数を数える問い合わせが増える。
  const taught = await taughtByAssignment(items.map(item => item.classroomId as string));
  const classrooms = items.map(item => ({
    ...mapClassroomSummary(item, identity),
    taught: taught.get(item.classroomId as string) === true,
  }));
  return { statusCode: 200, body: JSON.stringify({ classrooms }) };
}

async function handleGetClassroom(identity: TeacherIdentity, classroomId: string): Promise<APIGatewayProxyStructuredResultV2> {
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));

  if (!result.Item || result.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  if (!(await canManageViaGroup(result.Item, identity))) {
    // 401 だと、画面がログイン切れと見てログインのし直しにする。無い課題と同じ返事にする（#5980）。
    throw new NotFoundError('Classroom not found');
  }

  return {
    statusCode: 200,
    body: JSON.stringify({
      classroomId: result.Item.classroomId,
      className: result.Item.className,
      assignmentName: result.Item.assignmentName || null,
      joinCode: result.Item.joinCode,
      studentCount: result.Item.studentCount,
      googleClassroomCourseId: result.Item.googleClassroomCourseId || null,
      googleClassroomAlternateLink: result.Item.googleClassroomAlternateLink || null,
      ...googlePostedOf(result.Item),
      status: result.Item.status,
      createdAt: result.Item.createdAt,
      expiresAt: result.Item.ttl ? new Date((result.Item.ttl as number) * 1000).toISOString() : null,
      coTeacherEmails: readCoTeacherEmails(result.Item),
      groupId: result.Item.groupId || null,
      topic: result.Item.topic || null,
      sortDate: result.Item.sortDate || result.Item.createdAt || null,
      lessonDateUndecided: lessonDateUndecidedOf(result.Item),
      hasAssignment: hasAssignmentContent(result.Item),
      hasLesson: lessonSettingOf(result.Item) !== null,
      meshGroupLimit: meshGroupLimitOf(result.Item),
      standardSource: standardSourceOf(result.Item),
      recommendedForSharing: !!result.Item.recommendedForSharingAt,
      archivedAt: archivedAtOf(result.Item),
      role: result.Item.teacherSub === identity.sub ? 'owner' : 'co-teacher',
    }),
  };
}

// --- Co-teacher management ---
// A classroom is owned by one teacher (teacherSub) and may be co-managed by
// additional teachers identified by email (coTeacherEmails). Co-teachers are
// fully equal to the owner for every operation. The owner is NOT stored in
// coTeacherEmails, so these endpoints can never add/remove the owner — the
// creator always retains management (no "zero admins" state).

const MAX_CO_TEACHERS = 10;

async function handleListCoTeachers(identity: TeacherIdentity, classroomId: string): Promise<APIGatewayProxyStructuredResultV2> {
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!result.Item || result.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  if (!(await canManageViaGroup(result.Item, identity))) {
    throw new AuthError('Not authorized to view co-teachers for this classroom');
  }
  return {
    statusCode: 200,
    body: JSON.stringify({
      ownerSub: result.Item.teacherSub,
      coTeacherEmails: readCoTeacherEmails(result.Item),
    }),
  };
}

async function handleAddCoTeacher(identity: TeacherIdentity, classroomId: string, body: Record<string, unknown>): Promise<APIGatewayProxyStructuredResultV2> {
  const email = validateCoTeacherEmail(body.email);

  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!result.Item || result.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  if (!(await canManageViaGroup(result.Item, identity))) {
    throw new AuthError('Not authorized to manage co-teachers for this classroom');
  }

  const existing = readCoTeacherEmails(result.Item);
  if (existing.includes(email)) {
    // Idempotent: already invited.
    return { statusCode: 200, body: JSON.stringify({ coTeacherEmails: existing }) };
  }
  if (existing.length >= MAX_CO_TEACHERS) {
    throw new ValidationError(`A classroom may have at most ${MAX_CO_TEACHERS} co-teachers`);
  }

  const updated = [...existing, email];
  await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
    UpdateExpression: 'SET coTeacherEmails = :list, updatedAt = :now',
    ExpressionAttributeValues: { ':list': updated, ':now': new Date().toISOString() },
  }));
  await syncCoTeacherIndex('assignment', classroomId, existing, updated, result.Item.ttl);

  return { statusCode: 200, body: JSON.stringify({ coTeacherEmails: updated }) };
}

async function handleRemoveCoTeacher(identity: TeacherIdentity, classroomId: string, emailParam: string): Promise<APIGatewayProxyStructuredResultV2> {
  const email = normalizeEmail(decodeURIComponent(emailParam));

  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!result.Item || result.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  if (!(await canManageViaGroup(result.Item, identity))) {
    throw new AuthError('Not authorized to manage co-teachers for this classroom');
  }

  const existing = readCoTeacherEmails(result.Item);
  const updated = existing.filter(e => e !== email);
  if (updated.length !== existing.length) {
    await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId },
      UpdateExpression: 'SET coTeacherEmails = :list, updatedAt = :now',
      ExpressionAttributeValues: { ':list': updated, ':now': new Date().toISOString() },
    }));
    await syncCoTeacherIndex('assignment', classroomId, existing, updated, result.Item.ttl);
  }

  return { statusCode: 200, body: JSON.stringify({ coTeacherEmails: updated }) };
}

async function handleUpdateClassroom(identity: TeacherIdentity, classroomId: string, body: Record<string, unknown>): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to update this classroom');
  }

  const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };

  if (body.className !== undefined) {
    updates.className = validateClassName(body.className);
  }
  if (body.assignmentName !== undefined) {
    updates.assignmentName = validateClassName(body.assignmentName);
  }
  if (body.studentCount !== undefined) {
    updates.studentCount = validateStudentCount(body.studentCount);
  }
  if (body.status !== undefined) {
    if (body.status !== 'active' && body.status !== 'archived') {
      throw new ValidationError('Status must be "active" or "archived"');
    }
    updates.status = body.status;
  }
  // Archiving stamps archivedAt (re-archiving keeps the original time);
  // restoring drops it so a later archive is dated afresh. Any other edit of
  // an item archived before archivedAt existed pins its stand-in (#1298).
  const removes: string[] = [];
  if (updates.status === 'archived' && classroom.Item.status !== 'archived') {
    updates.archivedAt = updates.updatedAt;
  } else if (updates.status === 'active') {
    removes.push('archivedAt');
  } else {
    const legacy = legacyArchivedAt(classroom.Item);
    if (legacy) updates.archivedAt = legacy;
  }
  if (body.regenerateJoinCode === true) {
    updates.joinCode = generateJoinCode();
  }
  // Assign to / remove from a group (クラス). `groupId: null` clears the
  // assignment; a string must be a class this teacher owns or co-manages.
  if (body.groupId !== undefined) {
    if (body.groupId === null || body.groupId === '') {
      updates.groupId = null;
    } else if (typeof body.groupId === 'string') {
      await getManageableGroup(identity, body.groupId);
      updates.groupId = body.groupId;
    } else {
      throw new ValidationError('groupId must be a string or null');
    }
  }
  if (body.topic !== undefined) {
    if (body.topic === null || body.topic === '') {
      updates.topic = null;
    } else {
      updates.topic = validateTopicName(body.topic);
      // A new topic used on an assignment becomes part of the class's list.
      const effectiveGroupId = (updates.groupId !== undefined ? updates.groupId : classroom.Item.groupId) as
        string | null | undefined;
      if (effectiveGroupId) {
        await ensureGroupTopic(effectiveGroupId, undefined, updates.topic as string);
      }
    }
  }
  if (body.sortDate !== undefined) {
    updates.sortDate = validateSortDate(body.sortDate);
  }
  // 授業日が未定 (#3481): true で付ける。授業日（sortDate）を送るか false で外す。
  // 両方を送ったときは true を優先する（同じ属性を SET と REMOVE に重ねない）。
  const lessonDateUndecided = validateLessonDateUndecided(body.lessonDateUndecided);
  if (lessonDateUndecided === true) {
    updates.lessonDateUndecided = true;
  } else if (lessonDateUndecided === false || updates.sortDate !== undefined) {
    removes.push('lessonDateUndecided');
  }
  const meshGroupLimit = validateMeshGroupLimit(body.meshGroupLimit);
  if (meshGroupLimit !== undefined) {
    updates.meshGroupLimit = meshGroupLimit;
  }

  const expressionParts: string[] = [];
  const expressionValues: Record<string, unknown> = {};
  const expressionNames: Record<string, string> = {};

  let i = 0;
  for (const [key, value] of Object.entries(updates)) {
    const attrName = `#attr${i}`;
    const attrValue = `:val${i}`;
    expressionNames[attrName] = key;
    expressionValues[attrValue] = value;
    expressionParts.push(`${attrName} = ${attrValue}`);
    i++;
  }

  const result = await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
    UpdateExpression: `SET ${expressionParts.join(', ')}${removes.length ? ` REMOVE ${removes.join(', ')}` : ''}`,
    ExpressionAttributeNames: expressionNames,
    ExpressionAttributeValues: expressionValues,
    ReturnValues: 'ALL_NEW',
  }));

  return {
    statusCode: 200,
    body: JSON.stringify({
      classroomId: result.Attributes?.classroomId,
      className: result.Attributes?.className,
      assignmentName: result.Attributes?.assignmentName,
      joinCode: result.Attributes?.joinCode,
      studentCount: result.Attributes?.studentCount,
      meshGroupLimit: meshGroupLimitOf(result.Attributes),
      lessonDateUndecided: lessonDateUndecidedOf(result.Attributes),
      status: result.Attributes?.status,
      archivedAt: archivedAtOf(result.Attributes),
    }),
  };
}

// Simple in-memory rate limiter for join endpoint (per Lambda instance)
const joinAttempts = new Map<string, { count: number; windowStart: number }>();

function checkJoinRateLimit(sourceIp: string): void {
  const now = Math.floor(Date.now() / 1000);
  const entry = joinAttempts.get(sourceIp);
  if (entry && (now - entry.windowStart) < JOIN_RATE_LIMIT_WINDOW_SECONDS) {
    if (entry.count >= JOIN_RATE_LIMIT_MAX_ATTEMPTS) {
      throw new ValidationError('Too many join attempts. Please try again later.');
    }
    entry.count++;
  } else {
    joinAttempts.set(sourceIp, { count: 1, windowStart: now });
  }
  // Clean up old entries periodically
  if (joinAttempts.size > 1000) {
    for (const [ip, e] of joinAttempts) {
      if ((now - e.windowStart) >= JOIN_RATE_LIMIT_WINDOW_SECONDS) {
        joinAttempts.delete(ip);
      }
    }
  }
}

async function handleJoinClassroom(sourceIp: string, body: Record<string, unknown>): Promise<APIGatewayProxyStructuredResultV2> {
  checkJoinRateLimit(sourceIp);
  const joinCode = validateJoinCode(body.joinCode);

  // Look up classroom by join code
  const classroomResult = await docClient.send(new QueryCommand({
    TableName: CLASSROOMS_TABLE,
    IndexName: 'joinCode-index',
    KeyConditionExpression: 'joinCode = :jc',
    ExpressionAttributeValues: { ':jc': joinCode },
    Limit: 1,
  }));

  if (!classroomResult.Items || classroomResult.Items.length === 0) {
    throw new NotFoundError('Invalid join code');
  }

  const classroom = classroomResult.Items[0];
  if (classroom.status !== 'active') {
    throw new NotFoundError('This classroom is no longer active');
  }

  const owningGroup = await getOwningGroup(classroom);
  const seatNumber = validateSeatNumber(body.seatNumber, seatCountFor(classroom, owningGroup));
  const nickname = validateNickname(body.nickname);
  const memberId = `seat-${String(seatNumber).padStart(2, '0')}`;

  const sessionToken = generateSessionToken();
  const now = new Date().toISOString();
  // Class seat mark (#2987): only for assignments in a class. The GUI sends
  // back the one it kept for this class when rejoining with the same seat
  // number; a malformed value is ignored. It never lets a join take an
  // occupied seat — only an idle one (#5375), as the condition below says.
  const classSeatId = classroom.groupId && owningGroup
    ? (isValidClassSeatId(body.classSeatId) ? body.classSeatId.toLowerCase() : crypto.randomUUID())
    : undefined;

  // Atomic put with condition to prevent race condition on seat assignment.
  // We allow overwriting a row that the teacher previously kicked (kicked=true)
  // so the seat opens up immediately after a kick — the tombstone is consumed
  // here. The new row deliberately omits the kick attributes; the kicked
  // student's old session token still resolves to the separate kick marker
  // (issue #1821, see kickMarkerKey), so their verify-session keeps returning
  // 410 reason='kicked' after the seat is reused.
  // A seat nobody has used for SEAT_TAKEOVER_MS is taken over at once (#5375):
  // a student who forgot their Chromebook joins from a borrowed one without
  // waiting for the teacher. The single conditional write also decides between
  // two devices — the first one refreshes lastActiveAt, so the second gets 409.
  let previousRow: Record<string, unknown> | undefined;
  try {
    const put = await docClient.send(new PutCommand({
      TableName: MEMBERSHIPS_TABLE,
      Item: {
        classroomId: classroom.classroomId,
        memberId,
        displayName: nickname,
        role: 'student',
        sessionToken,
        joinedAt: now,
        lastActiveAt: now,
        ttl: ttlWithinClassroom(classroom, Math.floor(Date.now() / 1000), SESSION_TTL_SECONDS),
        ...(classSeatId ? { classSeatId } : {}),
      },
      ConditionExpression: 'attribute_not_exists(memberId) OR kicked = :kicked OR lastActiveAt <= :staleBefore',
      ExpressionAttributeValues: { ':kicked': true, ':staleBefore': seatTakeoverCutoff(Date.parse(now)) },
      // The row this join replaced, if any (a kicked tombstone or an idle seat):
      // tells startedBefore (#3844) and whether the seat was occupied.
      ReturnValues: 'ALL_OLD',
    }));
    previousRow = put?.Attributes;
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ConditionalCheckFailedException') {
      throw new ConflictError(`Seat ${seatNumber} is already taken`);
    }
    throw err;
  }

  // An empty (or kicked) seat has just become occupied, so a submission already
  // on it counts again (#1972). A seat taken over (#5375) was occupied all along:
  // its submission is already counted.
  const wasOccupied = !!previousRow && previousRow.kicked !== true;
  await adjustUnreturnedCountOnOccupancy(classroom.classroomId as string, memberId, wasOccupied, true);

  // Joining another assignment of the class with the class seat mark the GUI
  // kept: mark this student's rows in the other assignments as moved (#4044),
  // as the switch does (#4030). A freshly made mark has no earlier rows.
  const [joined] = await Promise.all([
    buildJoinedResponse(classroom, owningGroup, {
      sessionToken, seatNumber, memberId, classSeatId: classSeatId || null,
    }, previousRow),
    classSeatId && isValidClassSeatId(body.classSeatId)
      ? markClassSeatMovedElsewhere(classroom, classSeatId, now)
      : Promise.resolve(),
  ]);

  return {
    statusCode: 200,
    body: JSON.stringify(joined),
  };
}

/**
 * 参加コードで同じクラスの別の課題に入ったとき、ほかの課題の自分の行（同じ classSeatId・kick されていない・
 * まだ印の無い行）に「移った」印 `movedAt` を書く（#4044）。join は前の課題のトークンを受け取らないので、
 * 席番号ではなく classSeatId で前の行を見分ける（席番号が違うこともある）。
 * 探すのは［いまの様子］（presence）と同じく、直近に触れた生きた課題 50 件まで。
 * 付随の書き込みなので fail-open: 読み書きが失敗してもログだけ残し、参加そのものは成功として返す。
 * @param classroom - 入った課題
 * @param classSeatId - クラスの席の印
 * @param now - 入った時刻（ISO 8601）
 */
async function markClassSeatMovedElsewhere(
  classroom: Record<string, unknown>, classSeatId: string, now: string,
): Promise<void> {
  try {
    const siblings = (await recentLiveAssignmentsInGroup(classroom.groupId as string))
      .filter(item => item.classroomId !== classroom.classroomId);
    const rows = (await Promise.all(siblings.map(item => queryAll({
      TableName: MEMBERSHIPS_TABLE,
      KeyConditionExpression: 'classroomId = :cid',
      ExpressionAttributeValues: { ':cid': item.classroomId },
      ProjectionExpression: 'classroomId, memberId, sessionToken, classSeatId, kicked, movedAt',
    })))).flat();
    const own = rows.filter(row => row.classSeatId === classSeatId && row.kicked !== true
      && (row.movedAt === undefined || row.movedAt === null) && typeof row.sessionToken === 'string');
    await Promise.all(own.map(row => markMembershipMoved(
      row.classroomId as string, row.memberId as string, row.sessionToken as string, now,
    )));
  } catch (err) {
    console.error('movedAt on join failed (ignored):', err);
  }
}

/**
 * Personalized recap: when the lesson belongs to a group (組), surface the
 * returned teacher comment this seat received in the most recent prior
 * lesson of the same group. Best-effort — joining must never fail on this.
 * Enumerated by groupId, not by the class owner's teacherSub: a prior lesson
 * in the same class may have been created by a class co-teacher (#1138), and
 * that row carries their own teacherSub (#1145).
 * @param classroom - the assignment the student just sat down in
 * @param memberId - the seat
 * @returns the recap, or null
 */
async function findPreviousComment(
  classroom: Record<string, unknown>, memberId: string,
): Promise<Record<string, unknown> | null> {
  if (!classroom.groupId) return null;
  try {
    const siblings = await listAssignmentsInGroups([classroom.groupId as string]);
    const prior = selectPriorClassrooms(
      siblings,
      classroom.groupId as string,
      classroom.classroomId as string,
    );
    for (const priorClassroom of prior) {
      const sub = latestCommittedSubmission(
        await querySeatSubmissions(priorClassroom.classroomId as string, memberId),
      );
      if (sub && sub.status === 'returned' && sub.teacherComment) {
        return {
          assignmentName: priorClassroom.assignmentName || null,
          teacherComment: sub.teacherComment,
          submittedAt: sub.submittedAt || null,
        };
      }
    }
  } catch (err) {
    console.error('previousComment lookup failed (ignored):', err);
  }
  return null;
}

/**
 * Whether this seat had worked on the assignment before this join (#3844):
 * the row the join replaced carried the same classSeatId, or the seat has a
 * committed submission. Best-effort — joining must never fail on this, so a
 * failed read answers false.
 * @param classroomId - the assignment joined
 * @param memberId - the seat
 * @param classSeatId - this join's class seat mark, or null outside a class
 * @param previousRow - the row the join's put replaced, if any
 * @returns true when the seat had started the assignment before
 */
async function findStartedBefore(
  classroomId: string, memberId: string, classSeatId: string | null,
  previousRow: Record<string, unknown> | undefined,
): Promise<boolean> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (seatStartedBefore({ previousRow, classSeatId, submissions: [], nowSec })) return true;
  try {
    const submissions = await querySeatSubmissions(classroomId, memberId);
    return seatStartedBefore({ previousRow, classSeatId, submissions, nowSec });
  } catch (err) {
    console.error('startedBefore lookup failed (ignored):', err);
    return false;
  }
}

/**
 * The body of a successful join, shared by `POST /classrooms/join` and
 * `POST /classrooms/{id}/switch` (#2987) so the GUI handles both the same way.
 * @param classroom - the assignment joined
 * @param owningGroup - its class, or undefined (pre-v2)
 * @param seat - the new session and seat
 * @param seat.sessionToken - the new session token
 * @param seat.seatNumber - the seat number
 * @param seat.memberId - the seat's memberId
 * @param seat.classSeatId - the class seat mark, or null outside a class
 * @param previousRow - the row the join's put replaced, if any (for startedBefore)
 * @returns the response body
 */
async function buildJoinedResponse(
  classroom: Record<string, unknown>,
  owningGroup: Record<string, unknown> | undefined,
  seat: { sessionToken: string; seatNumber: number; memberId: string; classSeatId: string | null },
  previousRow: Record<string, unknown> | undefined,
): Promise<Record<string, unknown>> {
  const [previousComment, startedBefore] = await Promise.all([
    findPreviousComment(classroom, seat.memberId),
    findStartedBefore(classroom.classroomId as string, seat.memberId, seat.classSeatId, previousRow),
  ]);
  return {
    sessionToken: seat.sessionToken,
    classroomId: classroom.classroomId,
    // Students see the class name + school year (e.g. 技術 2026年度) —
    // the owning class is authoritative so renames follow; pre-v2
    // assignments fall back to their own snapshot with no year.
    className: (owningGroup && owningGroup.name) || classroom.className,
    classYear: classYearOf(owningGroup),
    assignmentName: classroom.assignmentName || null,
    seatNumber: seat.seatNumber,
    memberId: seat.memberId,
    hasAssignment: hasAssignmentContent(classroom),
    meshGroupLimit: meshGroupLimitOf(classroom),
    ...studentClassSettingsOf(owningGroup),
    previousComment,
    // Links this student's rows across the class's assignments (#2987).
    classSeatId: seat.classSeatId,
    // The seat had joined (same classSeatId) or submitted here before (#3844).
    startedBefore,
  };
}

/**
 * 席ごとの aiUsage（ルビティーの上限と今日の回数）を relay の表から読む (#1311)。
 * relay の表が読めないときは null を返し、メンバー一覧はふつうに返す（fail-open）。
 */
export async function loadAiUsageBySeat(
  classroomId: string,
  seats: string[],
  nowMs: number,
): Promise<Map<string, AiUsage> | null> {
  if (!RUBYTEE_RATE_LIMIT_TABLE || !RUBYTEE_USAGE_TABLE) return null;
  try {
    const uniqueSeats = [...new Set(seats)];
    const statusRows = new Map<string, Record<string, unknown>>();
    // BatchGetItem は 1 回 100 キーまで
    for (let i = 0; i < uniqueSeats.length; i += 100) {
      const chunk = uniqueSeats.slice(i, i + 100);
      const res = await docClient.send(new BatchGetCommand({
        RequestItems: {
          [RUBYTEE_RATE_LIMIT_TABLE]: { Keys: chunk.map(seat => seatStatusKey(classroomId, seat)) },
        },
      }));
      if (Object.keys(res.UnprocessedKeys || {}).length > 0) {
        throw new Error('BatchGet left unprocessed keys');
      }
      for (const row of res.Responses?.[RUBYTEE_RATE_LIMIT_TABLE] || []) {
        const m = /^seat#.+:([^:#]+)#current$/.exec(String(row.sourceIp));
        if (m) statusRows.set(m[1], row);
      }
    }
    const usage = await docClient.send(new QueryCommand({
      TableName: RUBYTEE_USAGE_TABLE,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :today)',
      ExpressionAttributeValues: { ':pk': usagePk(classroomId), ':today': `${jstDate(nowMs)}#` },
    }));
    const today = todayCountsBySeat(usage.Items || []);
    const nowSeconds = Math.floor(nowMs / 1000);
    const result = new Map<string, AiUsage>();
    for (const seat of uniqueSeats) {
      result.set(seat, buildAiUsage(statusRows.get(seat), today.get(seat), nowSeconds));
    }
    return result;
  } catch (err) {
    console.error('[aiUsage] failed to read rubytee relay tables, returning null:', err);
    return null;
  }
}

async function handleListMembers(identity: TeacherIdentity, classroomId: string): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to view this classroom');
  }

  // Fetch members and submissions in parallel. Kicked rows are tombstones
  // (kicked=true) — filter them out so the teacher's seat grid sees the seat
  // as empty immediately after the kick.
  const [membersResult, submissionsResult] = await Promise.all([
    docClient.send(new QueryCommand({
      TableName: MEMBERSHIPS_TABLE,
      KeyConditionExpression: 'classroomId = :cid',
      FilterExpression: 'attribute_not_exists(kicked) OR kicked <> :true',
      ExpressionAttributeValues: { ':cid': classroomId, ':true': true },
    })),
    docClient.send(new QueryCommand({
      TableName: SUBMISSIONS_TABLE,
      KeyConditionExpression: 'classroomId = :cid',
      ExpressionAttributeValues: { ':cid': classroomId },
    })),
  ]);

  // Build submission map: memberId → latest submission
  const submissionMap = new Map<string, { submittedAt: string; status: string }>();
  for (const sub of (submissionsResult.Items || [])) {
    // Not yet uploaded (#2854): the seat still shows its previous submission.
    if (!isCommittedSubmission(sub)) continue;
    const existing = submissionMap.get(sub.memberId as string);
    if (!existing || (sub.submittedAt as string) > existing.submittedAt) {
      submissionMap.set(sub.memberId as string, {
        submittedAt: sub.submittedAt as string,
        status: sub.status as string,
      });
    }
  }

  const memberItems = membersResult.Items || [];
  const aiUsageBySeat = await loadAiUsageBySeat(
    classroomId,
    memberItems.map(item => seatFromMemberId(item.memberId)).filter((s): s is string => s !== null),
    Date.now(),
  );

  const members = memberItems.map(item => {
    const submission = submissionMap.get(item.memberId as string);
    const seat = seatFromMemberId(item.memberId);
    return {
      memberId: item.memberId,
      displayName: item.displayName,
      role: item.role,
      joinedAt: item.joinedAt,
      lastActiveAt: item.lastActiveAt || null,
      // 一覧から別の課題へ移った・参加コードで別の課題に入った前の課題の行（#4030・#4044）。任意フィールド。GUI は着席に数えない
      movedAt: typeof item.movedAt === 'string' ? item.movedAt : null,
      hasSubmission: !!submission,
      submissionStatus: submission?.status || null,
      submittedAt: submission?.submittedAt || null,
      // 任意フィールド (#1311)。relay の表が読めないときは null
      aiUsage: (seat && aiUsageBySeat?.get(seat)) || null,
    };
  });

  return {
    statusCode: 200,
    body: JSON.stringify({ members, studentCount: classroom.Item.studentCount }),
  };
}

async function handleDeleteClassroom(identity: TeacherIdentity, classroomId: string): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to delete this classroom');
  }
  if (classroom.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }

  // Soft-delete: set status to 'archived'. Memberships are deliberately kept
  // (issue #1050, D1): student access is blocked by status guards
  // (join/lookup/verify-session/submission all reject non-active classrooms),
  // and keeping the seat/nickname/session rows makes a later restore
  // (PATCH {status:'active'}) lossless — students resume without rejoining.
  await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
    UpdateExpression: 'SET #status = :status, updatedAt = :now, archivedAt = :now',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: { ':status': 'archived', ':now': new Date().toISOString() },
  }));

  return { statusCode: 204, body: '' };
}

async function handleLookupClassroom(sourceIp: string, body: Record<string, unknown>): Promise<APIGatewayProxyStructuredResultV2> {
  checkJoinRateLimit(sourceIp);
  const joinCode = validateJoinCode(body.joinCode);

  const classroomResult = await docClient.send(new QueryCommand({
    TableName: CLASSROOMS_TABLE,
    IndexName: 'joinCode-index',
    KeyConditionExpression: 'joinCode = :jc',
    ExpressionAttributeValues: { ':jc': joinCode },
    Limit: 1,
  }));

  if (!classroomResult.Items || classroomResult.Items.length === 0) {
    throw new NotFoundError('Invalid join code');
  }

  const classroom = classroomResult.Items[0];
  if (classroom.status !== 'active') {
    throw new NotFoundError('This classroom is no longer active');
  }

  // Get taken seats. Exclude kicked tombstones so a freshly kicked seat
  // appears available immediately to a new student picking from the grid.
  // Seats a join would take over (#5375) are not taken either.
  const membersResult = await docClient.send(new QueryCommand({
    TableName: MEMBERSHIPS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    FilterExpression: 'attribute_not_exists(kicked) OR kicked <> :true',
    ExpressionAttributeValues: { ':cid': classroom.classroomId, ':true': true },
    ProjectionExpression: 'memberId, lastActiveAt',
  }));

  const nowMs = Date.now();
  const takenSeats = (membersResult.Items || []).filter(item => !isSeatTakeoverable(item, nowMs)).map(item => {
    const match = (item.memberId as string).match(/^seat-(\d+)$/);
    return match ? parseInt(match[1], 10) : 0;
  }).filter(n => n > 0);

  // Active kick request IDs for the classroom. The student polls this list
  // alongside takenSeats so it can tell "the teacher rejected my request /
  // the TTL ran out" (my requestId is no longer in the list AND my target
  // seat is still occupied) from "the teacher approved" (my target seat is
  // now free). Without this round-trip, a rejected student would just watch
  // the pending banner for up to an hour.
  const kickRequestResult = await docClient.send(new QueryCommand({
    TableName: KICK_REQUESTS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    ExpressionAttributeValues: { ':cid': classroom.classroomId },
    ProjectionExpression: 'requestId',
  }));
  const activeKickRequestIds = (kickRequestResult.Items || []).map(item => item.requestId as string);
  const lookupGroup = await getOwningGroup(classroom);

  return {
    statusCode: 200,
    body: JSON.stringify({
      classroomId: classroom.classroomId,
      className: (lookupGroup && lookupGroup.name) || classroom.className,
      classYear: classYearOf(lookupGroup),
      // The class (group) the assignment belongs to, so the student can recall
      // their seat number across assignments of the same class (issue #1800).
      groupId: (lookupGroup && (lookupGroup.groupId as string)) || null,
      assignmentName: classroom.assignmentName || null,
      studentCount: seatCountFor(classroom, lookupGroup),
      takenSeats,
      activeKickRequestIds,
      expiresAt: classroom.ttl ? new Date((classroom.ttl as number) * 1000).toISOString() : null,
      hasAssignment: hasAssignmentContent(classroom),
      meshGroupLimit: meshGroupLimitOf(classroom),
      ...studentClassSettingsOf(lookupGroup),
    }),
  };
}

// Why the seat was emptied. 'seat-request': the teacher freed it for the student
// waiting on another device (#5375) — the device that lost it did nothing wrong,
// so the GUI must not tell its student that they were removed.
type KickCause = 'teacher' | 'seat-request';

async function handleDeleteMember(
  identity: TeacherIdentity, classroomId: string, memberId: string, cause: KickCause = 'teacher',
): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to modify this classroom');
  }

  // Soft-kick: mark the row as kicked instead of hard-deleting so the next
  // verify-session call can return reason='kicked'. Hard-delete would yield
  // the same 401 as a TTL expiry and the student would see a generic message.
  // The tombstone TTL is shortened to KICK_TOMBSTONE_TTL_SECONDS (1h) so we
  // don't keep dead rows around forever; the seat is freed immediately because
  // handleLookupClassroom / handleListMembers / handleJoinClassroom all treat
  // `kicked === true` as "gone".
  const seatMatch = memberId.match(/^seat-(\d+)$/);
  const seatNumber = seatMatch ? parseInt(seatMatch[1], 10) : 0;
  const kickedAt = new Date().toISOString();
  const kickTtl = Math.floor(Date.now() / 1000) + KICK_TOMBSTONE_TTL_SECONDS;
  let kickedRow: Record<string, unknown> | undefined;
  try {
    const updated = await docClient.send(new UpdateCommand({
      TableName: MEMBERSHIPS_TABLE,
      Key: { classroomId, memberId },
      UpdateExpression:
        'SET kicked = :true, kickedAt = :now, kickJoinCode = :jc, kickClassName = :cn, kickSeatNumber = :sn, kickCause = :cause, #ttl = :ttl',
      ConditionExpression: 'attribute_exists(memberId)',
      ExpressionAttributeNames: { '#ttl': 'ttl' },
      ExpressionAttributeValues: {
        ':true': true,
        ':now': kickedAt,
        ':jc': classroom.Item.joinCode,
        ':cn': classroom.Item.className,
        ':sn': seatNumber,
        ':cause': cause,
        ':ttl': kickTtl,
      },
      // The kicked session's token is needed for the kick marker below, and
      // the old `kicked` tells whether the seat was occupied (#1972). The
      // token is not changed by this update, so ALL_OLD carries it too.
      ReturnValues: 'ALL_OLD',
    }));
    kickedRow = updated?.Attributes;
  } catch (err: unknown) {
    // If the row was already gone (e.g. student left first), nothing to do.
    if (
      err &&
      typeof err === 'object' &&
      'name' in err &&
      err.name === 'ConditionalCheckFailedException'
    ) {
      return { statusCode: 204, body: '' };
    }
    throw err;
  }

  // A kick empties the seat: its unreturned submission stops counting (#1972).
  await adjustUnreturnedCountOnOccupancy(classroomId, memberId, isSeatOccupied(kickedRow), false);
  await revokePlayShareOfSeat(kickedRow);

  // Keep the kick on a marker that a new join on the seat cannot overwrite
  // (issue #1821). Best-effort: the seat tombstone already answers 410 until
  // someone else takes the seat, so a failed marker write only loses the
  // banner in that case — the kick itself must not fail on it.
  const kickedToken = kickedRow?.sessionToken;
  if (typeof kickedToken === 'string' && kickedToken.length > 0) {
    try {
      await docClient.send(new PutCommand({
        TableName: MEMBERSHIPS_TABLE,
        Item: {
          ...kickMarkerKey(classroomId, memberId, kickedToken),
          sessionToken: kickedToken,
          kicked: true,
          kickedAt,
          kickJoinCode: classroom.Item.joinCode,
          kickClassName: classroom.Item.className,
          kickSeatNumber: seatNumber,
          kickCause: cause,
          ttl: kickTtl,
        },
      }));
    } catch (err) {
      console.error('kick marker write failed (ignored):', err);
    }
  }

  return { statusCode: 204, body: '' };
}

// --- Kick request handlers ---

export function validateKickRequestReason(reason: unknown): string | undefined {
  if (reason === undefined || reason === null || reason === '') return undefined;
  if (typeof reason !== 'string') {
    throw new ValidationError('Kick request reason must be a string');
  }
  const trimmed = reason.trim();
  if (trimmed.length > MAX_KICK_REQUEST_REASON_LENGTH) {
    throw new ValidationError(`Kick request reason must be ${MAX_KICK_REQUEST_REASON_LENGTH} characters or less`);
  }
  return trimmed || undefined;
}

// Lookup classroom by joinCode + ensure a non-kicked occupant exists at the
// given seat. Used by handleCreateKickRequest to refuse requests for seats
// that are already empty (so the teacher doesn't see noise from misclicks
// or stale UI). Returns the classroom row.
async function findClassroomWithSeatOccupied(
  joinCode: string,
  seatNumber: number,
): Promise<Record<string, unknown>> {
  const classroomResult = await docClient.send(new QueryCommand({
    TableName: CLASSROOMS_TABLE,
    IndexName: 'joinCode-index',
    KeyConditionExpression: 'joinCode = :jc',
    ExpressionAttributeValues: { ':jc': joinCode },
    Limit: 1,
  }));
  if (!classroomResult.Items || classroomResult.Items.length === 0) {
    throw new NotFoundError('Invalid join code');
  }
  const classroom = classroomResult.Items[0];
  if (classroom.status !== 'active') {
    throw new NotFoundError('This classroom is no longer active');
  }
  // The same count as join: the class may have grown since the assignment was made.
  validateSeatNumber(seatNumber, seatCountFor(classroom, await getOwningGroup(classroom)));
  const memberId = `seat-${String(seatNumber).padStart(2, '0')}`;
  const memberResult = await docClient.send(new GetCommand({
    TableName: MEMBERSHIPS_TABLE,
    Key: { classroomId: classroom.classroomId, memberId },
  }));
  if (!memberResult.Item || memberResult.Item.kicked === true) {
    // Seat already empty (or only holds a kick tombstone) — nothing to free up.
    throw new NotFoundError(`Seat ${seatNumber} is not currently occupied`);
  }
  return classroom;
}

async function handleCreateKickRequest(
  sourceIp: string,
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  // Reuse the join endpoint's IP-based rate limit — same threat model
  // (anonymous endpoint, abuse risk if open). The body fields are validated
  // independently below so we surface friendlier errors than the limit.
  checkJoinRateLimit(sourceIp);
  const joinCode = validateJoinCode(body.joinCode);
  const seatRaw = body.seatNumber;
  const seatNumber =
    typeof seatRaw === 'number' ? seatRaw : parseInt(String(seatRaw), 10);
  if (isNaN(seatNumber)) {
    throw new ValidationError('Seat number is required');
  }
  const reason = validateKickRequestReason(body.reason);
  const classroom = await findClassroomWithSeatOccupied(joinCode, seatNumber);

  const requestId = crypto.randomUUID();
  const now = new Date().toISOString();
  await docClient.send(new PutCommand({
    TableName: KICK_REQUESTS_TABLE,
    Item: {
      classroomId: classroom.classroomId,
      requestId,
      seatNumber,
      reason: reason || null,
      sourceIpHash: crypto.createHash('sha256').update(sourceIp).digest('hex').slice(0, 16),
      createdAt: now,
      ttl: Math.floor(Date.now() / 1000) + KICK_REQUEST_TTL_SECONDS,
    },
  }));

  return {
    statusCode: 201,
    body: JSON.stringify({
      requestId,
      classroomId: classroom.classroomId,
      seatNumber,
    }),
  };
}

/**
 * The waiting student gives up (#5375): remove their own request, so the
 * teacher is not asked to free a seat nobody waits for — approving it would
 * throw out the device that is using it. The random requestId, known only to
 * the device that asked, is the permission. Idempotent: a request that is
 * already gone is fine.
 * @param sourceIp - caller address, for the shared rate limit
 * @param body - `{joinCode, requestId}`
 */
async function handleCancelKickRequest(
  sourceIp: string,
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  checkJoinRateLimit(sourceIp);
  const joinCode = validateJoinCode(body.joinCode);
  const requestId = body.requestId;
  if (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/.test(requestId)) {
    throw new ValidationError('requestId is required');
  }
  const classroomResult = await docClient.send(new QueryCommand({
    TableName: CLASSROOMS_TABLE,
    IndexName: 'joinCode-index',
    KeyConditionExpression: 'joinCode = :jc',
    ExpressionAttributeValues: { ':jc': joinCode },
    Limit: 1,
  }));
  const classroom = classroomResult.Items?.[0];
  if (!classroom) throw new NotFoundError('Invalid join code');
  await docClient.send(new DeleteCommand({
    TableName: KICK_REQUESTS_TABLE,
    Key: { classroomId: classroom.classroomId, requestId },
  }));
  return { statusCode: 204, body: '' };
}

async function handleListKickRequests(
  identity: TeacherIdentity,
  classroomId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership: only the owning teacher may list requests.
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to view kick requests for this classroom');
  }

  const result = await docClient.send(new QueryCommand({
    TableName: KICK_REQUESTS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    ExpressionAttributeValues: { ':cid': classroomId },
  }));
  const requests = (result.Items || []).map(item => ({
    requestId: item.requestId,
    seatNumber: item.seatNumber,
    reason: item.reason || null,
    createdAt: item.createdAt,
  }));

  return {
    statusCode: 200,
    body: JSON.stringify({ requests }),
  };
}

// Upper bound on how many assignments one pending-kick poll looks at. A kick
// request lives 1h and only comes from a class in progress, so the most
// recently touched active assignments are the ones that matter; the cap keeps
// the 10-second teacher poll (#1200) cheap even for a teacher with many.
const PENDING_KICK_MAX_ASSIGNMENTS = 50;

/**
 * Most recent of an assignment's timestamps, for picking the "recent" ones.
 * A lesson date still ahead does not count: a teacher who plans a term for
 * several classes has more than 50 assignments ahead, and they would push out
 * today's, whose waiting students the teacher would then never hear about
 * (#5375). A day of margin keeps today's lesson in every time zone.
 */
function assignmentRecency(item: Record<string, unknown>): string {
  const horizon = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  return [item.updatedAt, item.sortDate, item.createdAt]
    .filter((v): v is string => typeof v === 'string' && v <= horizon)
    .reduce((a, b) => (a > b ? a : b), '');
}

/**
 * Pending kick requests across the teacher's recent active assignments (#1200).
 * Polled every ~10s by the GUI while a teacher is logged in, so the teacher
 * notices requests without keeping the members tab open. Each assignment is a
 * key Query on the kick-request table — nothing is scanned. Visibility follows
 * the assignment list exactly, so another teacher's requests never appear.
 * @param identity - verified teacher
 * @param since - optional ISO timestamp; only requests created after it
 */
async function handleListPendingKickRequests(
  identity: TeacherIdentity,
  since: string | undefined,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (since !== undefined && isNaN(Date.parse(since))) {
    throw new ValidationError('since must be an ISO timestamp');
  }
  // createdAt is stored as toISOString() (UTC, ms); compare in that same form
  // so `+09:00` offsets or date-only values do not break the string compare.
  const sinceIso = since === undefined ? undefined : new Date(since).toISOString();
  const assignments = (await listVisibleAssignments(identity))
    .sort((a, b) => (assignmentRecency(a) < assignmentRecency(b) ? 1 : -1))
    .slice(0, PENDING_KICK_MAX_ASSIGNMENTS);

  const perAssignment = await Promise.all(assignments.map(async (classroom) => {
    const classroomId = classroom.classroomId as string;
    const result = await docClient.send(new QueryCommand({
      TableName: KICK_REQUESTS_TABLE,
      KeyConditionExpression: 'classroomId = :cid',
      ExpressionAttributeValues: { ':cid': classroomId },
    }));
    const nowSec = Math.floor(Date.now() / 1000);
    const items = (result.Items || []).filter(item =>
      // DynamoDB TTL deletes lazily; an expired row must not ring the teacher.
      !(typeof item.ttl === 'number' && item.ttl < nowSec) &&
      (sinceIso === undefined || (item.createdAt as string) > sinceIso));
    return Promise.all(items.map(async (item) => {
      const seatNumber = item.seatNumber as number;
      const member = await docClient.send(new GetCommand({
        TableName: MEMBERSHIPS_TABLE,
        Key: { classroomId, memberId: `seat-${String(seatNumber).padStart(2, '0')}` },
        ProjectionExpression: 'displayName, kicked',
      }));
      const occupant = member.Item && member.Item.kicked !== true ? member.Item : undefined;
      return {
        requestId: item.requestId,
        classroomId,
        className: classroom.className || null,
        assignmentName: classroom.assignmentName || null,
        groupId: classroom.groupId || null,
        seatNumber,
        reason: item.reason || null,
        occupantName: occupant ? (occupant.displayName as string) || null : null,
        createdAt: item.createdAt,
      };
    }));
  }));

  const requests = perAssignment.flat()
    .sort((a, b) => ((a.createdAt as string) < (b.createdAt as string) ? -1 : 1));
  return {
    statusCode: 200,
    body: JSON.stringify({ requests, activeAssignmentCount: assignments.length }),
  };
}

async function handleApproveKickRequest(
  identity: TeacherIdentity,
  classroomId: string,
  requestId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership and read the request to learn which seat to kick.
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to modify kick requests for this classroom');
  }
  const reqResult = await docClient.send(new GetCommand({
    TableName: KICK_REQUESTS_TABLE,
    Key: { classroomId, requestId },
  }));
  if (!reqResult.Item) {
    // Request already gone (TTL or someone else acted on it). Treat as success.
    return { statusCode: 204, body: '' };
  }
  const seatNumber = reqResult.Item.seatNumber as number;
  const memberId = `seat-${String(seatNumber).padStart(2, '0')}`;

  // Someone who sat down after the request was made is not the device it is about: the
  // seat was freed another way meanwhile, or another waiting device got it first.
  // Throwing them out would take the seat from a student who has just started (#5375).
  const occupant = await docClient.send(new GetCommand({
    TableName: MEMBERSHIPS_TABLE,
    Key: { classroomId, memberId },
    ProjectionExpression: 'joinedAt',
  }));
  const joinedAt = occupant.Item?.joinedAt;
  const satDownLater = typeof joinedAt === 'string' && joinedAt > (reqResult.Item.createdAt as string);
  if (!satDownLater) {
    // Reuse the existing kick logic so kicked students get the same
    // 410 reason='kicked' from verify-session that a direct DELETE
    // /members/{memberId} would produce.
    await handleDeleteMember(identity, classroomId, memberId, 'seat-request');
  }

  // Only this request: another device waiting for the same number goes on waiting
  // instead of being told that the teacher declined.
  await docClient.send(new DeleteCommand({
    TableName: KICK_REQUESTS_TABLE,
    Key: { classroomId, requestId },
  }));

  return { statusCode: 204, body: '' };
}

async function handleRejectKickRequest(
  identity: TeacherIdentity,
  classroomId: string,
  requestId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to modify kick requests for this classroom');
  }
  await docClient.send(new DeleteCommand({
    TableName: KICK_REQUESTS_TABLE,
    Key: { classroomId, requestId },
  }));
  return { statusCode: 204, body: '' };
}

// --- Session Token Auth ---

export async function verifySessionToken(
  sessionToken: string,
): Promise<{ classroomId: string; memberId: string; joinedAt?: string }> {
  const result = await docClient.send(new QueryCommand({
    TableName: MEMBERSHIPS_TABLE,
    IndexName: 'sessionToken-index',
    KeyConditionExpression: 'sessionToken = :st',
    ExpressionAttributeValues: { ':st': sessionToken },
    Limit: 1,
  }));

  if (!result.Items || result.Items.length === 0) {
    throw new AuthError('Invalid or expired session token');
  }

  const item = result.Items[0];
  // Surface kick tombstones (and kick markers, issue #1821) as a distinct error so callers can return 410
  // with the reason. Non-verify-session callers (e.g. submission endpoints)
  // also benefit: a kicked student shouldn't be able to submit any more.
  if (item.kicked === true) {
    throw new KickedError(
      (item.kickJoinCode as string) || '',
      (item.kickClassName as string) || '',
      (item.kickSeatNumber as number) || 0,
      item.kickCause === 'seat-request' ? 'seat-request' : 'teacher',
    );
  }
  return {
    classroomId: item.classroomId as string,
    memberId: item.memberId as string,
    // Who sits in the seat now (#1597): a new join on the same seat gets a new joinedAt.
    ...(typeof item.joinedAt === 'string' ? { joinedAt: item.joinedAt } : {}),
  };
}

/**
 * Refresh a seated student's `lastActiveAt` and session TTL on verify-session.
 * The update is conditional on the row still belonging to this
 * session and not being kicked: verifySessionToken reads an eventually
 * consistent GSI, so a student who just left (row deleted) or was kicked could
 * otherwise get a bare row recreated — blocking the seat for the full session
 * TTL — or have the short kick-tombstone TTL extended (issue #1197).
 * The new TTL never runs past the assignment's (issue #3280).
 * @param session - the seat the token resolved to
 * @param sessionToken - the student's session token
 * @param classroom - the assignment row (its ttl caps the seat's)
 */
async function touchMembershipActivity(
  session: { classroomId: string; memberId: string },
  sessionToken: string,
  classroom: Record<string, unknown>,
): Promise<void> {
  try {
    await docClient.send(new UpdateCommand({
      TableName: MEMBERSHIPS_TABLE,
      Key: { classroomId: session.classroomId, memberId: session.memberId },
      UpdateExpression: 'SET lastActiveAt = :now, #ttl = :ttl',
      ConditionExpression: 'sessionToken = :st AND (attribute_not_exists(kicked) OR kicked <> :true)',
      ExpressionAttributeNames: { '#ttl': 'ttl' },
      ExpressionAttributeValues: {
        ':now': new Date().toISOString(),
        ':ttl': ttlWithinClassroom(classroom, Math.floor(Date.now() / 1000), SESSION_TTL_SECONDS),
        ':st': sessionToken,
        ':true': true,
      },
    }));
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') {
      throw new AuthError('Invalid or expired session token');
    }
    throw err;
  }
}

// --- Submission handlers ---

export function validateProjectName(name: unknown): string {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new ValidationError('Project name is required');
  }
  const trimmed = name.trim();
  if (trimmed.length > MAX_PROJECT_NAME_LENGTH) {
    throw new ValidationError(`Project name must be ${MAX_PROJECT_NAME_LENGTH} characters or less`);
  }
  return trimmed;
}

/**
 * Validate the optional `projectNameWritten` (#5720): whether the student wrote
 * the project name themselves. undefined means an older client that does not
 * send it; the row then has no mark.
 */
export function validateProjectNameWritten(written: unknown): boolean | undefined {
  if (written === undefined) return undefined;
  if (typeof written !== 'boolean') {
    throw new ValidationError('projectNameWritten must be a boolean');
  }
  return written;
}

export function validateScreenshotCount(count: unknown): number {
  const n = typeof count === 'number' ? count : parseInt(String(count), 10);
  if (isNaN(n) || n < 0) return 0;
  if (n > MAX_SCREENSHOT_COUNT) {
    throw new ValidationError(`Screenshot count must be ${MAX_SCREENSHOT_COUNT} or less`);
  }
  return n;
}

/**
 * Validate the optional `screenshotLabels` (#1239): the sprite name of each
 * block screenshot, in screenshot order. undefined means an older client that
 * sends no names; the GUI then falls back to "スプライト 1, 2…".
 */
export function validateScreenshotLabels(labels: unknown, screenshotCount: number): string[] | undefined {
  if (labels === undefined || labels === null) return undefined;
  if (!Array.isArray(labels)) {
    throw new ValidationError('screenshotLabels must be an array');
  }
  if (labels.length > screenshotCount) {
    throw new ValidationError('screenshotLabels must not outnumber the screenshots');
  }
  return labels.map((label, i) => {
    if (typeof label !== 'string') {
      throw new ValidationError(`screenshotLabels[${i}] must be a string`);
    }
    const trimmed = label.trim();
    if (trimmed.length > MAX_SCREENSHOT_LABEL_LENGTH) {
      throw new ValidationError(`screenshotLabels[${i}] must be ${MAX_SCREENSHOT_LABEL_LENGTH} characters or less`);
    }
    return trimmed;
  });
}

export function validateTeacherComment(comment: unknown): string {
  if (comment === undefined || comment === null) return '';
  if (typeof comment !== 'string') {
    throw new ValidationError('Comment must be a string');
  }
  const trimmed = comment.trim();
  if (trimmed.length > MAX_TEACHER_COMMENT_LENGTH) {
    throw new ValidationError(`Comment must be ${MAX_TEACHER_COMMENT_LENGTH} characters or less`);
  }
  return trimmed;
}

async function handleCreateSubmission(
  classroomId: string, memberId: string, body: Record<string, unknown>
): Promise<APIGatewayProxyStructuredResultV2> {
  const projectName = validateProjectName(body.projectName);
  const projectNameWritten = validateProjectNameWritten(body.projectNameWritten);
  const screenshotCount = validateScreenshotCount(body.screenshotCount);
  const screenshotLabels = validateScreenshotLabels(body.screenshotLabels, screenshotCount);

  // Reject submissions to archived / expired classrooms. Memberships survive
  // an archive (issue #1050, D1), so the session token may still resolve —
  // this status guard is the actual lockout. A classroom past its TTL that
  // DynamoDB has not deleted yet is refused too (#3876): the submission's TTL
  // is capped by the classroom's, so it would be lost right away.
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!isLiveAssignment(classroomResult.Item, Math.floor(Date.now() / 1000))) {
    throw new NotFoundError('This classroom is no longer active');
  }

  // Single-submission model. A new GUI that confirms after uploading (#2854)
  // keeps the previous submission until /complete, so a failed upload never
  // leaves the seat with a "submitted" row whose project.sb3 is missing; only
  // unconfirmed `uploading` leftovers go now. An older GUI (no `confirm`)
  // replaces every row of the seat right away, as before.
  const confirm = body.confirm === true;
  const seatSubmissions = await querySeatSubmissions(classroomId, memberId);
  // A teacher's "hide from classmates" survives a resubmission (#1239): the
  // student must not be able to lift it by submitting again. The previous
  // comment (#5513) is carried only by the write that replaces the row.
  const carried = carriedFeedbackOf(seatSubmissions);
  if (confirm) await deleteUploadingLeftovers(classroomId, seatSubmissions);

  const submissionId = crypto.randomUUID();
  const now = new Date().toISOString();

  const s3KeyProject = `${classroomId}/${submissionId}/project.sb3`;
  const s3KeyThumbnail = `${classroomId}/${submissionId}/thumbnail.png`;

  // Generate presigned URLs for upload
  const uploadUrl = await getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: SUBMISSIONS_BUCKET,
      Key: s3KeyProject,
      ContentType: 'application/octet-stream',
    }),
    { expiresIn: PRESIGNED_URL_UPLOAD_EXPIRY },
  );

  const thumbnailUploadUrl = await getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: SUBMISSIONS_BUCKET,
      Key: s3KeyThumbnail,
      ContentType: 'image/png',
    }),
    { expiresIn: PRESIGNED_URL_UPLOAD_EXPIRY },
  );

  // Generate presigned URLs for screenshots
  const screenshotUploadUrls: string[] = [];
  for (let i = 0; i < screenshotCount; i++) {
    const ssUrl = await getSignedUrl(
      s3Client,
      new PutObjectCommand({
        Bucket: SUBMISSIONS_BUCKET,
        Key: `${classroomId}/${submissionId}/screenshot-${i}.png`,
        ContentType: 'image/png',
      }),
      { expiresIn: PRESIGNED_URL_UPLOAD_EXPIRY },
    );
    screenshotUploadUrls.push(ssUrl);
  }

  // Save submission record
  await docClient.send(new PutCommand({
    TableName: SUBMISSIONS_TABLE,
    Item: {
      classroomId,
      submissionId,
      memberId,
      projectName,
      ...(projectNameWritten === undefined ? {} : { projectNameWritten }),
      s3Key: s3KeyProject,
      thumbnailS3Key: s3KeyThumbnail,
      screenshotCount,
      ...(screenshotLabels ? { screenshotLabels } : {}),
      ...(confirm
        ? (carried.hiddenFromPeers ? { hiddenFromPeers: true } : {})
        : carriedFeedbackAttributes(carried)),
      status: confirm ? SUBMISSION_STATUS_UPLOADING : 'submitted',
      submittedAt: now,
      updatedAt: now,
      ttl: ttlWithinClassroom(classroomResult.Item, Math.floor(Date.now() / 1000), SUBMISSION_TTL_SECONDS),
    },
  }));

  // The submitter holds a live session, so the seat is occupied: the new
  // submission counts, minus the replaced one if it was still unreturned.
  // A confirmed submission counts only once /complete makes it `submitted`.
  if (!confirm) {
    const deletedPrevious = await replaceSubmissions(classroomId, submissionId, seatSubmissions, carried);
    await adjustUnreturnedCount(classroomId, unreturnedDeltaOnSubmit(deletedPrevious));
  }

  return {
    statusCode: 201,
    body: JSON.stringify({
      submissionId,
      uploadUrl,
      thumbnailUploadUrl,
      screenshotUploadUrls,
      projectName,
      submittedAt: now,
      ...(confirm ? { status: SUBMISSION_STATUS_UPLOADING } : {}),
    }),
  };
}

/**
 * Delete one submission row if `condition` still holds, then its S3 objects
 * (best-effort), so a failure in between never leaves a row whose files are gone.
 * @param classroomId - assignment
 * @param submissionId - row to delete
 * @param condition - the DeleteItem condition
 * @returns the deleted row (ALL_OLD), or null when the condition did not hold
 *   (including when the row was already gone)
 */
async function deleteSubmissionIf(
  classroomId: string, submissionId: string, condition: ReturnType<typeof unchangedSinceReadCondition>,
): Promise<Record<string, unknown> | null> {
  let old: Record<string, unknown> | undefined;
  try {
    const deleted = await docClient.send(new DeleteCommand({
      TableName: SUBMISSIONS_TABLE,
      Key: { classroomId, submissionId },
      ...condition,
      ReturnValues: 'ALL_OLD',
    }));
    old = deleted?.Attributes;
  } catch (err) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') return null;
    throw err;
  }
  if (!old) return null;
  const screenshots = (old.screenshotCount as number) || 0;
  const deleteKeys = [
    `${classroomId}/${submissionId}/project.sb3`,
    `${classroomId}/${submissionId}/thumbnail.png`,
    ...Array.from({ length: screenshots }, (_, i) => `${classroomId}/${submissionId}/screenshot-${i}.png`),
  ];
  await Promise.allSettled(
    deleteKeys.map(key => s3Client.send(new DeleteObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: key }))),
  );
  return old;
}

/**
 * Delete the seat's unconfirmed `uploading` leftovers. The rows come from an
 * eventually consistent GSI read, so one that looks `uploading` may have been
 * confirmed meanwhile (#2854): it is deleted only while it still is.
 * @param classroomId - assignment
 * @param items - the seat's submissions
 */
async function deleteUploadingLeftovers(classroomId: string, items: Record<string, unknown>[]): Promise<void> {
  for (const item of items.filter(i => !isCommittedSubmission(i))) {
    await deleteSubmissionIf(classroomId, item.submissionId as string, {
      ConditionExpression: '#st = :uploading',
      ExpressionAttributeNames: { '#st': 'status' },
      ExpressionAttributeValues: { ':uploading': SUBMISSION_STATUS_UPLOADING },
    });
  }
}

/** How many times a row that keeps changing is read again before it is left in place. */
const MAX_REPLACE_ATTEMPTS = 5;

/**
 * Delete the submissions that a new one replaces, without losing the teacher's
 * comment (#5513). The new row already carries what `earlier` held, but
 * `earlier` comes from an eventually consistent GSI read and the teacher may be
 * returning the work right now. So a row is deleted only while it still holds
 * what the new row carries; when it has changed, it is read again, the new row
 * is corrected first, and only then is the deletion retried. At every step the
 * comment is in at least one of the two rows.
 * @param classroomId - assignment
 * @param submissionId - the new submission
 * @param earlier - the rows it replaces
 * @param carried - what the new row was written with
 * @returns the newest committed row this request really removed (ALL_OLD), for
 *   unreturnedCount (#1972), or null when none was removed
 */
async function replaceSubmissions(
  classroomId: string, submissionId: string, earlier: Record<string, unknown>[], carried: CarriedFeedback,
): Promise<Record<string, unknown> | null> {
  const rows = [...earlier];
  const removed: Record<string, unknown>[] = [];
  let written = carried;
  for (let i = 0; i < rows.length; i++) {
    const earlierId = rows[i].submissionId as string;
    for (let attempt = 1; ; attempt++) {
      const old = await deleteSubmissionIf(classroomId, earlierId, unchangedSinceReadCondition(rows[i]));
      if (old) {
        removed.push(old);
        break;
      }
      const fresh = await docClient.send(new GetCommand({
        TableName: SUBMISSIONS_TABLE,
        Key: { classroomId, submissionId: earlierId },
        ConsistentRead: true,
      }));
      if (!fresh.Item) break; // Already deleted by another request.
      if (attempt >= MAX_REPLACE_ATTEMPTS) {
        // Almost every reader takes the seat's newest row, and the next submission deletes the leftover.
        console.error('replaced submission kept changing; left in place:', { classroomId, submissionId: earlierId });
        break;
      }
      rows[i] = fresh.Item;
      const next = carriedFeedbackOf(rows);
      if (JSON.stringify(next) !== JSON.stringify(written)) {
        // The new row is gone: a newer submission replaced it, and deletes the earlier rows itself.
        if (!(await rewriteCarriedFeedback(classroomId, submissionId, next))) return latestCommittedSubmission(removed);
        written = next;
      }
    }
  }
  return latestCommittedSubmission(removed);
}

/**
 * Correct what a new submission carries from the ones it replaces (#5513).
 * `hiddenFromPeers` is only ever turned on here, never off (#1239).
 * @param classroomId - assignment
 * @param submissionId - the new submission
 * @param carried - what it should carry
 * @returns false when the submission no longer exists
 */
async function rewriteCarriedFeedback(
  classroomId: string, submissionId: string, carried: CarriedFeedback,
): Promise<boolean> {
  const attributes = Object.entries(carriedFeedbackAttributes(carried));
  try {
    await docClient.send(new UpdateCommand({
      TableName: SUBMISSIONS_TABLE,
      Key: { classroomId, submissionId },
      UpdateExpression: `SET ${attributes.map(([name], i) => `${name} = :c${i}`).join(', ')}${
        carried.previousTeacherComment ? '' : ' REMOVE previousTeacherComment'}`,
      ConditionExpression: 'attribute_exists(submissionId)',
      ExpressionAttributeValues: Object.fromEntries(attributes.map(([, value], i) => [`:c${i}`, value])),
    }));
    return true;
  } catch (err) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') return false;
    throw err;
  }
}

/** True when S3 reports the object as missing (HeadObject has no body, so only the status tells). */
function isS3NotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404;
}

/**
 * Confirm a submission once its project.sb3 is in S3 (#2854). Only then does
 * it become `submitted` (submittedAt = now), the seat's earlier submissions
 * (and unconfirmed `uploading` rows created before this one) are deleted, and
 * unreturnedCount moves by the same rule as an unconfirmed create. Confirming
 * an already confirmed submission returns it unchanged. The caller has
 * matched the session to `classroomId`.
 */
async function handleCompleteSubmission(
  classroomId: string, memberId: string, submissionId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  // Same guard as creating a submission (#3876): a classroom past its TTL is
  // refused even before DynamoDB deletes it, since the submission would go too.
  if (!isLiveAssignment(classroomResult.Item, Math.floor(Date.now() / 1000))) {
    throw new NotFoundError('This classroom is no longer active');
  }

  const found = await docClient.send(new GetCommand({
    TableName: SUBMISSIONS_TABLE,
    Key: { classroomId, submissionId },
  }));
  const row = found.Item as Record<string, unknown> | undefined;
  // Another seat's submission is hidden behind the same 404 as a missing one.
  if (!row || row.memberId !== memberId) {
    throw new NotFoundError('Submission not found');
  }
  const completed = (item: Record<string, unknown>): APIGatewayProxyStructuredResultV2 => ({
    statusCode: 200,
    body: JSON.stringify({
      submissionId,
      projectName: item.projectName,
      status: item.status,
      submittedAt: item.submittedAt,
    }),
  });
  if (isCommittedSubmission(row)) return completed(row);

  try {
    await s3Client.send(new HeadObjectCommand({
      Bucket: SUBMISSIONS_BUCKET,
      Key: `${classroomId}/${submissionId}/project.sb3`,
    }));
  } catch (err) {
    if (isS3NotFound(err)) throw new ConflictError('The project file has not been uploaded');
    throw err;
  }

  const createdAt = String(row.submittedAt || '');
  const seatSubmissions = await querySeatSubmissions(classroomId, memberId);
  const earlier = seatSubmissions.filter(item =>
    item.submissionId !== submissionId
    && (isCommittedSubmission(item) || String(item.submittedAt || '') < createdAt));
  // The teacher may have returned or hidden the previous submission while this
  // one was uploading; the comment (#5513) and the hide (#1239) must survive.
  const carried = carriedFeedbackOf(earlier);
  const carriedAttributes = Object.entries(carriedFeedbackAttributes(carried));

  const now = new Date().toISOString();
  let updated: Record<string, unknown>;
  try {
    const result = await docClient.send(new UpdateCommand({
      TableName: SUBMISSIONS_TABLE,
      Key: { classroomId, submissionId },
      UpdateExpression: `SET #st = :st, submittedAt = :sa, updatedAt = :ua${
        carriedAttributes.map(([name], i) => `, ${name} = :c${i}`).join('')}`,
      // Only the request that moves it out of `uploading` deletes the
      // previous submission and counts it (a double click must not count twice).
      ConditionExpression: '#st = :uploading',
      ExpressionAttributeNames: { '#st': 'status' },
      ExpressionAttributeValues: {
        ':st': 'submitted', ':sa': now, ':ua': now, ':uploading': SUBMISSION_STATUS_UPLOADING,
        ...Object.fromEntries(carriedAttributes.map(([, value], i) => [`:c${i}`, value])),
      },
      ReturnValues: 'ALL_NEW',
    }));
    updated = (result?.Attributes as Record<string, unknown> | undefined) || { ...row, status: 'submitted', submittedAt: now };
  } catch (err) {
    if ((err as { name?: string })?.name !== 'ConditionalCheckFailedException') throw err;
    // Confirmed by a concurrent request, or replaced by a newer submission.
    const again = await docClient.send(new GetCommand({
      TableName: SUBMISSIONS_TABLE,
      Key: { classroomId, submissionId },
    }));
    if (again.Item && isCommittedSubmission(again.Item)) return completed(again.Item);
    throw new NotFoundError('Submission not found');
  }

  const deletedPrevious = await replaceSubmissions(classroomId, submissionId, earlier, carried);
  await adjustUnreturnedCount(classroomId, unreturnedDeltaOnSubmit(deletedPrevious));

  return completed(updated);
}

/** True when a TTL'd row is past its expiry (DynamoDB deletes expired rows lazily). */
function isTtlExpired(item: Record<string, unknown>, nowSec: number): boolean {
  return typeof item.ttl === 'number' && item.ttl < nowSec;
}

/**
 * The seat's single submission in one assignment, when it can still be
 * downloaded (has a project.sb3 and is not past its TTL).
 */
async function findContinuableSubmission(
  classroomId: string, memberId: string, nowSec: number,
): Promise<Record<string, unknown> | null> {
  const sub = latestCommittedSubmission(await querySeatSubmissions(classroomId, memberId));
  if (!sub || !sub.s3Key || isTtlExpired(sub, nowSec)) return null;
  return sub;
}

async function toContinuableSubmission(
  classroom: Record<string, unknown>, sub: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const projectUrl = await getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: sub.s3Key as string }),
    { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
  );
  return {
    classroomId: classroom.classroomId,
    assignmentName: classroom.assignmentName || null,
    projectName: sub.projectName || null,
    projectNameWritten: projectNameWrittenOf(sub),
    submittedAt: sub.submittedAt || null,
    projectUrl,
  };
}

/**
 * Submissions a student can continue from (#1201): their own submission in
 * this assignment (`current`) and the same seat's submission in the most
 * recent earlier assignment of the same class (`previous`) — the same
 * seat-number correspondence `previousComment` uses at join. Seats are
 * anonymous, so whoever sits in that seat can load it (documented in
 * docs/classroom/architecture.md). The caller has already matched the
 * session to `classroomId`.
 */
async function handleListContinuableSubmissions(
  classroomId: string, memberId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const nowSec = Math.floor(Date.now() / 1000);
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  const classroom = classroomResult.Item;
  if (!classroom || classroom.status !== 'active' || isTtlExpired(classroom, nowSec)) {
    throw new NotFoundError('This classroom is no longer active');
  }

  const currentSub = await findContinuableSubmission(classroomId, memberId, nowSec);
  const current = currentSub ? await toContinuableSubmission(classroom, currentSub) : null;

  let previous: Record<string, unknown> | null = null;
  if (classroom.groupId) {
    const createdAt = String(classroom.createdAt || '');
    const siblings = await listAssignmentsInGroups([classroom.groupId as string]);
    // Only assignments created before this one count as "last time"; a
    // later assignment (e.g. re-opening an old one) must not be offered.
    const earlier = siblings.filter(item =>
      String(item.createdAt || '') < createdAt && !isTtlExpired(item, nowSec));
    for (const prior of selectPriorClassrooms(earlier, classroom.groupId as string, classroomId)) {
      const sub = await findContinuableSubmission(prior.classroomId as string, memberId, nowSec);
      if (sub) {
        previous = await toContinuableSubmission(prior, sub);
        break;
      }
    }
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ current, previous, startFromPrevious: startFromPreviousOf(classroom) }),
  };
}

/** Presigned GET URL of a submission's stage thumbnail; null when it has none. */
async function thumbnailUrlOf(item: Record<string, unknown>): Promise<string | null> {
  return item.thumbnailS3Key
    ? getSignedUrl(
      s3Client,
      new GetObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: item.thumbnailS3Key as string }),
      { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
    )
    : null;
}

/** Presigned GET URLs of a submission's block screenshots, in order. */
async function screenshotUrlsOf(item: Record<string, unknown>): Promise<string[]> {
  const ssCount = typeof item.screenshotCount === 'number' ? item.screenshotCount : 0;
  const screenshotUrls: string[] = [];
  for (let i = 0; i < ssCount; i++) {
    screenshotUrls.push(await getSignedUrl(
      s3Client,
      new GetObjectCommand({
        Bucket: SUBMISSIONS_BUCKET,
        Key: `${item.classroomId}/${item.submissionId}/screenshot-${i}.png`,
      }),
      { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
    ));
  }
  return screenshotUrls;
}

/** Sprite names of the screenshots (#1239); null for submissions made before names were sent. */
function screenshotLabelsOf(item: Record<string, unknown>): string[] | null {
  return Array.isArray(item.screenshotLabels) ? item.screenshotLabels as string[] : null;
}

/** Whether the student wrote the project name (#5720); null for submissions made before the mark was sent. */
function projectNameWrittenOf(item: Record<string, unknown>): boolean | null {
  return typeof item.projectNameWritten === 'boolean' ? item.projectNameWritten : null;
}

/** Seat number from the seat-based memberId (`seat-03` → 3). */
function seatNumberOfMemberId(memberId: unknown): number {
  const match = /^seat-(\d+)$/.exec(String(memberId));
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Classmates' submissions in the same assignment for peer view (#1239).
 * Only what a classmate may see is returned — seat number, submitted time,
 * and presigned image URLs with sprite names. The .sb3, the nickname, the
 * project name (#5720) and the teacher's comment never leave this function, so
 * a student cannot copy the work or learn who made it beyond the seat. The
 * caller has already matched the session to `classroomId`, so other
 * assignments' submissions are never queried.
 */
async function handleListPeerSubmissions(
  classroomId: string, memberId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const nowSec = Math.floor(Date.now() / 1000);
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  const classroom = classroomResult.Item;
  if (!classroom || classroom.status !== 'active' || isTtlExpired(classroom, nowSec)) {
    throw new NotFoundError('This classroom is no longer active');
  }

  const peerView = peerViewOf(classroom);
  if (peerView === 'none') {
    throw new PeerViewForbiddenError('peer-view-off');
  }

  const items = await queryAll({
    TableName: SUBMISSIONS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    ExpressionAttributeValues: { ':cid': classroomId },
  });
  const live = items.filter(item => isCommittedSubmission(item) && !isTtlExpired(item, nowSec));
  if (peerView === 'afterSubmit' && !live.some(item => item.memberId === memberId)) {
    throw new PeerViewForbiddenError('not-submitted');
  }

  const visible = live
    .filter(item => item.memberId !== memberId && item.hiddenFromPeers !== true)
    .sort((a, b) => seatNumberOfMemberId(a.memberId) - seatNumberOfMemberId(b.memberId));
  const submissions = await Promise.all(visible.map(async item => ({
    seatNumber: seatNumberOfMemberId(item.memberId),
    submittedAt: item.submittedAt || null,
    thumbnailUrl: await thumbnailUrlOf(item),
    screenshotUrls: await screenshotUrlsOf(item),
    screenshotLabels: screenshotLabelsOf(item),
  })));

  return { statusCode: 200, body: JSON.stringify({ peerView, submissions }) };
}

async function handleListSubmissions(
  identity: TeacherIdentity, classroomId: string
): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to view submissions');
  }

  const result = await docClient.send(new QueryCommand({
    TableName: SUBMISSIONS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    ExpressionAttributeValues: { ':cid': classroomId },
  }));

  const submissions = await Promise.all(
    // Not yet uploaded (#2854): the teacher keeps seeing the previous submission.
    (result.Items || []).filter(isCommittedSubmission).map(async item => {
      let thumbnailUrl: string | null = null;
      let projectUrl: string | null = null;
      if (item.thumbnailS3Key) {
        thumbnailUrl = await getSignedUrl(
          s3Client,
          new GetObjectCommand({
            Bucket: SUBMISSIONS_BUCKET,
            Key: item.thumbnailS3Key as string,
          }),
          { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
        );
      }
      if (item.s3Key) {
        projectUrl = await getSignedUrl(
          s3Client,
          new GetObjectCommand({
            Bucket: SUBMISSIONS_BUCKET,
            Key: item.s3Key as string,
          }),
          { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
        );
      }
      const screenshotUrls = await screenshotUrlsOf(item);

      return {
        submissionId: item.submissionId,
        memberId: item.memberId,
        projectName: item.projectName,
        projectNameWritten: projectNameWrittenOf(item),
        status: item.status,
        submittedAt: item.submittedAt,
        teacherComment: item.teacherComment || null,
        resubmitRequested: resubmitRequestedOf(item),
        previousTeacherComment: previousTeacherCommentOf(item),
        thumbnailUrl,
        projectUrl,
        screenshotUrls,
        screenshotLabels: screenshotLabelsOf(item),
        hiddenFromPeers: item.hiddenFromPeers === true,
      };
    })
  );

  return {
    statusCode: 200,
    body: JSON.stringify({ submissions }),
  };
}

/**
 * Whether the student has replaced this submission with a new one (#5513).
 * Read only when the row is missing. New rows remember the ids they replaced
 * (`replacedSubmissionIds`), so this also tells for a teacher's page that was
 * opened several submissions ago.
 */
async function wasSubmissionReplaced(classroomId: string, submissionId: string): Promise<boolean> {
  const rows = await queryAll({
    TableName: SUBMISSIONS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    FilterExpression: 'contains(replacedSubmissionIds, :sid)',
    ExpressionAttributeValues: { ':cid': classroomId, ':sid': submissionId },
    ProjectionExpression: 'submissionId',
    // The new row may have been written just now.
    ConsistentRead: true,
  });
  return rows.length > 0;
}

async function handleUpdateSubmission(
  identity: TeacherIdentity, classroomId: string, submissionId: string, body: Record<string, unknown>
): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify ownership
  const classroom = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroom.Item || !(await canManageViaGroup(classroom.Item, identity))) {
    throw new AuthError('Not authorized to update submissions');
  }

  // Verify submission exists. Read consistently: the mark below depends on
  // whether it has been returned, possibly just now.
  const submission = await docClient.send(new GetCommand({
    TableName: SUBMISSIONS_TABLE,
    Key: { classroomId, submissionId },
    ConsistentRead: true,
  }));
  if (!submission.Item && await wasSubmissionReplaced(classroomId, submissionId)) {
    throw new SubmissionReplacedError();
  }
  if (!submission.Item || !isCommittedSubmission(submission.Item)) {
    throw new ValidationError('Submission not found');
  }

  const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  const exprParts: string[] = [];
  const exprNames: Record<string, string> = {};
  const exprValues: Record<string, unknown> = {};

  if (body.teacherComment !== undefined) {
    const comment = validateTeacherComment(body.teacherComment);
    updates.teacherComment = comment;
    exprParts.push('#tc = :tc');
    exprNames['#tc'] = 'teacherComment';
    exprValues[':tc'] = comment;
  }

  if (body.hiddenFromPeers !== undefined) {
    // Teacher hides this submission from classmates' peer view (#1239).
    if (typeof body.hiddenFromPeers !== 'boolean') {
      throw new ValidationError('hiddenFromPeers must be a boolean');
    }
    updates.hiddenFromPeers = body.hiddenFromPeers;
    exprParts.push('#hfp = :hfp');
    exprNames['#hfp'] = 'hiddenFromPeers';
    exprValues[':hfp'] = body.hiddenFromPeers;
  }

  if (body.status !== undefined) {
    if (body.status !== 'returned') {
      throw new ValidationError('Status can only be set to "returned"');
    }
    updates.status = 'returned';
    exprParts.push('#st = :st');
    exprNames['#st'] = 'status';
    exprValues[':st'] = 'returned';
  }

  if (body.resubmitRequested !== undefined && typeof body.resubmitRequested !== 'boolean') {
    throw new ValidationError('resubmitRequested must be a boolean');
  }
  if (body.resubmitRequested !== undefined && updates.status !== 'returned' && submission.Item.status !== 'returned') {
    throw new ValidationError('resubmitRequested can only be set on a returned submission');
  }
  if (body.resubmitRequested !== undefined || updates.status === 'returned') {
    // "Fix it and submit again" (#5513). A return without it means "seen".
    updates.resubmitRequested = body.resubmitRequested === true;
    exprParts.push('#rr = :rr');
    exprNames['#rr'] = 'resubmitRequested';
    exprValues[':rr'] = updates.resubmitRequested;
  }

  if (exprParts.length === 0) {
    throw new ValidationError('No fields to update');
  }

  exprParts.push('#ua = :ua');
  exprNames['#ua'] = 'updatedAt';
  exprValues[':ua'] = updates.updatedAt;

  let updated;
  try {
    updated = await docClient.send(new UpdateCommand({
      TableName: SUBMISSIONS_TABLE,
      Key: { classroomId, submissionId },
      UpdateExpression: `SET ${exprParts.join(', ')}`,
      // If the student resubmitted between the GetItem above and this write, the
      // row is gone. Without this the update would recreate it, and the teacher
      // would believe that the comment had reached the student (#5513).
      ConditionExpression: 'attribute_exists(submissionId)',
      ExpressionAttributeNames: exprNames,
      ExpressionAttributeValues: exprValues,
      // The old status (atomic with this write) decides whether this request
      // is the one that returned it — two clicks must not count twice (#1972).
      ReturnValues: 'UPDATED_OLD',
    }));
  } catch (err) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') throw new SubmissionReplacedError();
    throw err;
  }

  if (updates.status === 'returned') {
    // Only the value returned atomically by this write counts, not the one read above (#1972).
    const oldStatus = updated?.Attributes?.status;
    if (oldStatus !== undefined && oldStatus !== 'returned') {
      try {
        const membership = await docClient.send(new GetCommand({
          TableName: MEMBERSHIPS_TABLE,
          Key: { classroomId, memberId: submission.Item.memberId as string },
        }));
        await adjustUnreturnedCount(
          classroomId,
          unreturnedDeltaOnUpdate(oldStatus, 'returned', isSeatOccupied(membership?.Item)),
        );
      } catch (err) {
        console.error('unreturnedCount return update failed (ignored):', err);
      }
    }
  }

  return {
    statusCode: 200,
    body: JSON.stringify({
      submissionId,
      ...updates,
    }),
  };
}

// --- Google Classroom handlers ---

/**
 * Snapshot of the teacher who linked a Google Classroom course to a class.
 *
 * Before issue #1184 only the course id was stored, so when a co-teacher hit
 * Google's "you are not a teacher of this course" wall there was no way to tell
 * them who to ask. `email` is kept for display (it is the same address the
 * owner already types when inviting co-teachers) and may be null when the
 * identity provider supplies no email claim.
 */
export interface GoogleClassroomLinkedBy {
  sub: string;
  email: string | null;
}

/**
 * Build the attribution to store when a class gets linked to a GC course.
 * @param identity - the teacher performing the link
 * @returns the attribution to persist on the group item
 */
export function buildGoogleClassroomLinkedBy(identity: TeacherIdentity): GoogleClassroomLinkedBy {
  return {
    sub: identity.sub,
    email: identity.email ? normalizeEmail(identity.email) : null,
  };
}

/**
 * Read the attribution back off a group item.
 *
 * Classes linked before #1184 carry no attribution, so fall back to the class
 * owner — they are the only teacher who could have linked it under the old
 * flow. The email is unknown in that case; the UI then names the linker
 * generically instead of guessing.
 * @param item - the group item (may be undefined)
 * @returns the attribution, or null when there is nothing to attribute to
 */
export function readGoogleClassroomLinkedBy(
  item: Record<string, unknown> | undefined,
): GoogleClassroomLinkedBy | null {
  const stored = item?.googleClassroomLinkedBy;
  if (stored && typeof stored === 'object') {
    const { sub, email } = stored as { sub?: unknown; email?: unknown };
    if (typeof sub === 'string' && sub) {
      return { sub, email: typeof email === 'string' && email ? email : null };
    }
  }
  const owner = item?.teacherSub;
  if (typeof owner === 'string' && owner) {
    return { sub: owner, email: null };
  }
  return null;
}

/**
 * Is this teacher the one who linked the class to its GC course?
 *
 * The linker is the only teacher Smalruby knows to be a teacher of the course
 * (they picked it from their own `teacherId=me` list), so they are the one
 * teacher allowed to share without proving anything — and the one teacher who
 * must never be told to "ask the teacher who linked it", which would be
 * themselves (issue #1184).
 * @param identity - the signed-in teacher
 * @param item - the group item (or, for pre-v2 links, the classroom item)
 * @returns true when this teacher linked the course
 */
export function isGoogleClassroomLinker(
  identity: TeacherIdentity,
  item: Record<string, unknown> | undefined,
): boolean {
  const linkedBy = readGoogleClassroomLinkedBy(item);
  return Boolean(linkedBy && linkedBy.sub === identity.sub);
}

/**
 * Decide what a failed "am I a teacher of this course?" probe proves.
 *
 * Google answers 404 for a course the caller is not a member of (it hides the
 * existence of other people's courses), so only that status proves "not a
 * teacher". An expired token, a missing scope or a Google outage prove nothing
 * — those stay `unknown` so the UI leaves the share button enabled rather than
 * blocking a teacher who is in fact allowed (issue #1184).
 * @param statusCode - the HTTP status Google answered with
 * @returns 'notTeacher' when proven, 'unknown' otherwise
 */
export function classifyCourseTeacherFailure(statusCode: number): 'notTeacher' | 'unknown' {
  return statusCode === 404 ? 'notTeacher' : 'unknown';
}

/**
 * Report whether the caller can post course work to the class's linked GC
 * course, so the UI can disable the share button before the teacher hits a
 * Google error (issue #1184).
 *
 * Probes `courses/{id}/teachers/me`, which is cheap and answers exactly the
 * question Google enforces on courseWork creation: a GC co-teacher of the same
 * course passes, a Smalruby co-teacher who is not in the course does not.
 */
async function handleGetGoogleCourseAccess(
  identity: TeacherIdentity,
  accessToken: string,
  groupId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const group = await getManageableGroup(identity, groupId);
  const courseId = typeof group.googleClassroomCourseId === 'string' ? group.googleClassroomCourseId : '';
  const linkedBy = readGoogleClassroomLinkedBy(group);
  const linkedByMe = isGoogleClassroomLinker(identity, group);
  const linkedByEmail = linkedBy && !linkedByMe ? linkedBy.email : null;
  if (!courseId) {
    return {
      statusCode: 200,
      body: JSON.stringify({ courseId: null, status: 'notLinked', linkedByEmail: null, linkedByMe: false }),
    };
  }

  let status: 'teacher' | 'notTeacher' | 'unknown';
  try {
    await callGoogleClassroomAPI(accessToken, `courses/${courseId}/teachers/me`);
    status = 'teacher';
  } catch (err) {
    if (!(err instanceof GoogleAPIError)) throw err;
    status = classifyCourseTeacherFailure(err.statusCode);
  }
  return { statusCode: 200, body: JSON.stringify({ courseId, status, linkedByEmail, linkedByMe }) };
}

/** Google の一覧を続きまで読むときの、ページの上限（印が終わらないときに止まるため）。 */
const GOOGLE_LIST_MAX_PAGES = 10;
/** 名簿を同時に読むクラスの数。 */
const GOOGLE_ROSTER_CONCURRENCY = 10;

type GoogleClassroomGet = (path: string) => Promise<unknown>;

/**
 * Read every page of a Google Classroom list.
 * Google cuts a page shorter than `pageSize` asks (students: 30 a page even
 * with pageSize=100), so `nextPageToken` is the only sign that there is more.
 */
async function listAllGooglePages<T>(get: GoogleClassroomGet, path: string, key: string): Promise<T[]> {
  const items: T[] = [];
  let pageToken = '';
  for (let pageNumber = 0; pageNumber < GOOGLE_LIST_MAX_PAGES; pageNumber++) {
    const data = await get(pageToken ? `${path}&pageToken=${encodeURIComponent(pageToken)}` : path) as Record<string, unknown>;
    items.push(...((data[key] as T[] | undefined) || []));
    pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
    if (!pageToken) break;
  }
  return items;
}

/** The number of students of a course. Throws when the roster cannot be read. */
export async function countGoogleStudents(get: GoogleClassroomGet, courseId: string): Promise<number> {
  return (await listAllGooglePages(get, `courses/${courseId}/students?pageSize=100`, 'students')).length;
}

/**
 * The teacher's active courses with their student counts. A course whose roster
 * cannot be read has the count 0 (the screen then uses its default).
 */
export async function listGoogleCourses(get: GoogleClassroomGet): Promise<{
  courses: Array<{ courseId: string; name: string; section: string | null; studentCount: number; creationTime: string | null }>;
}> {
  const found = await listAllGooglePages<{ id: string; name: string; section?: string; creationTime?: string }>(
    get, 'courses?teacherId=me&courseStates=ACTIVE&pageSize=100', 'courses');
  const counts: number[] = new Array(found.length).fill(0);
  let next = 0;
  const worker = async () => {
    while (next < found.length) {
      const index = next++;
      counts[index] = await countGoogleStudents(get, found[index].id).catch(() => 0);
    }
  };
  await Promise.all(Array.from({ length: Math.min(GOOGLE_ROSTER_CONCURRENCY, found.length) }, worker));
  return {
    courses: found.map((course, index) => ({
      courseId: course.id,
      name: course.name,
      section: course.section || null,
      studentCount: counts[index],
      creationTime: course.creationTime || null,
    })),
  };
}

async function handleListGoogleCourses(accessToken: string): Promise<APIGatewayProxyStructuredResultV2> {
  const result = await listGoogleCourses(path => callGoogleClassroomAPI(accessToken, path));
  return { statusCode: 200, body: JSON.stringify(result) };
}

async function handleImportGoogleClassroom(
  identity: TeacherIdentity,
  accessToken: string,
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const courseId = body.courseId;
  if (typeof courseId !== 'string' || !courseId) {
    throw new ValidationError('courseId is required');
  }

  // Fetch course info
  const course = await callGoogleClassroomAPI(accessToken, `courses/${courseId}`) as {
    id: string;
    name: string;
    section?: string;
  };

  // Fetch student count
  let studentCount = 0;
  try {
    studentCount = await countGoogleStudents(path => callGoogleClassroomAPI(accessToken, path), courseId);
  } catch {
    // If roster access fails, default to 0
  }
  if (studentCount === 0) {
    studentCount = 40; // default class size
  }
  studentCount = Math.min(studentCount, MAX_STUDENT_COUNT);

  // Generate unique join code
  let joinCode = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateJoinCode();
    const existing = await docClient.send(new QueryCommand({
      TableName: CLASSROOMS_TABLE,
      IndexName: 'joinCode-index',
      KeyConditionExpression: 'joinCode = :jc',
      ExpressionAttributeValues: { ':jc': candidate },
      Limit: 1,
    }));
    if (!existing.Items || existing.Items.length === 0) {
      joinCode = candidate;
      break;
    }
  }
  if (!joinCode) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Failed to generate unique join code' }) };
  }

  const now = new Date().toISOString();
  const classroomId = crypto.randomUUID();
  const ttl = Math.floor(Date.now() / 1000) + CLASSROOM_TTL_SECONDS;
  const expiresAt = new Date(ttl * 1000).toISOString();

  await docClient.send(new PutCommand({
    TableName: CLASSROOMS_TABLE,
    Item: {
      classroomId,
      teacherSub: identity.sub,
      className: course.name + (course.section ? ` (${course.section})` : ''),
      joinCode,
      studentCount,
      googleClassroomCourseId: courseId,
      // A new assignment always stores its mesh group limit (#1255).
      meshGroupLimit: DEFAULT_MESH_GROUP_LIMIT,
      // 返却していない提出の数 (#1972)。新しい課題は 0 から数える。
      unreturnedCount: 0,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      ttl,
    },
  }));

  return {
    statusCode: 201,
    body: JSON.stringify({
      classroomId,
      className: course.name + (course.section ? ` (${course.section})` : ''),
      joinCode,
      studentCount,
      googleClassroomCourseId: courseId,
      meshGroupLimit: DEFAULT_MESH_GROUP_LIMIT,
      status: 'active',
      createdAt: now,
      expiresAt,
    }),
  };
}

/**
 * Resolve the Google Classroom course an assignment should be posted to.
 *
 * v2 moved the GC link from the assignment (classroom) to the class (group),
 * so an assignment usually has no courseId of its own. The assignment's own
 * field is kept only as a pre-v2 fallback and, when present, wins. Returns an
 * empty string when neither is linked.
 */
export function resolveGoogleCourseId(
  classroomItem: Record<string, unknown> | undefined,
  groupItem: Record<string, unknown> | undefined,
): string {
  const own = classroomItem?.googleClassroomCourseId;
  if (typeof own === 'string' && own) return own;
  const group = groupItem?.googleClassroomCourseId;
  if (typeof group === 'string' && group) return group;
  return '';
}

/**
 * The UpdateCommand parts that record a successful post to Google Classroom
 * (#3813): the courseWork id and link (as before) plus when it was posted, so
 * the teacher's screen can show "posted" and not post the same assignment twice.
 */
export function buildGooglePostedUpdate(
  courseWork: { id: string; alternateLink: string },
  now: string,
): { UpdateExpression: string; ExpressionAttributeValues: Record<string, string> } {
  return {
    UpdateExpression:
      'SET googleClassroomCourseWorkId = :cwId, googleClassroomAlternateLink = :link, googlePostedAt = :postedAt',
    ExpressionAttributeValues: {
      ':cwId': courseWork.id,
      ':link': courseWork.alternateLink,
      ':postedAt': now,
    },
  };
}

/**
 * The posted-to-Google-Classroom record of an assignment for teacher-facing
 * responses (#3813). Rows posted before googlePostedAt existed keep only the
 * courseWork id; their time is unknown and stays null rather than made up.
 */
export function googlePostedOf(item: Record<string, unknown> | undefined): {
  googlePostedAt: string | null;
  googleClassroomCourseWorkId: string | null;
} {
  const postedAt = item?.googlePostedAt;
  const courseWorkId = item?.googleClassroomCourseWorkId;
  return {
    googlePostedAt: typeof postedAt === 'string' && postedAt ? postedAt : null,
    googleClassroomCourseWorkId: typeof courseWorkId === 'string' && courseWorkId ? courseWorkId : null,
  };
}

/** 配信を始めてから、これより長く終わらなければ、途中で落ちたとみなす（Lambda の時間切れ 30 秒より長くする）。 */
const GOOGLE_POST_LOCK_MS = 35_000;

/** 配信の結果が分からない（課題ができたかもしれない）。画面は「確かめられません」と出し、もう一度押すと一覧から調べる。 */
class GooglePostUnknownError extends Error {}
/** ほかの操作が、同じ課題を配信している途中。 */
class GooglePostInProgressError extends Error {}

/**
 * Google のコースの課題の一覧から、同じリンクの課題を探す。リンクの題は Google がページの題に替えるので、URL で見分ける。
 * 探すのは、いま配信しようとした課題なので、新しいほうの 1 ページで足りる。
 * @returns 見つけた課題。無ければ null
 */
async function findPostedCourseWork(
  call: GoogleClassroomCall, courseId: string, link: string, operation: string,
): Promise<{ id: string; alternateLink: string; topicId?: string } | null> {
  const res = await call(`courses/${courseId}/courseWork?pageSize=100&orderBy=updateTime%20desc`, 'GET', undefined, operation) as {
    courseWork?: Array<{ id: string; alternateLink: string; topicId?: string; materials?: Array<{ link?: { url?: string } }> }>;
  };
  return (res.courseWork ?? []).find(w => (w.materials ?? []).some(m => m.link?.url === link)) ?? null;
}

/**
 * 課題を 1 回だけ配信する。Google は同じ中身を 2 回受けると課題を 2 つ作り、作ったのに返事だけが失われることもある。
 *
 * 課題の行の `googlePostStartedAt` に始めた時刻を書いてから送る（条件つきの書き込みなので、同時に押しても 1 つだけが進む）。
 * - 断られた（4xx）: 課題はできていないので、印を消す。
 * - 返事が無い・5xx: できたか分からない。一覧で同じリンクの課題を探し、あればそれを使う。
 * - 前の配信の印が残っていた: 送る前に一覧を探す（ふつうの配信では一覧を読まない）。
 * 結果が分からないまま終わるときは、印を 0 にする（すぐやり直せて、次は一覧から探す）。
 */
async function postCourseWorkOnce(
  classroomId: string, link: string, find: () => ReturnType<typeof findPostedCourseWork>,
  post: () => Promise<{ courseWork: { id: string; alternateLink: string }; topicApplied: boolean }>,
): Promise<{ courseWork: { id: string; alternateLink: string }; topicApplied: boolean }> {
  const now = Date.now();
  const mark = (UpdateExpression: string, ExpressionAttributeValues?: Record<string, number>) => docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE, Key: { classroomId }, UpdateExpression, ExpressionAttributeValues,
    ConditionExpression: 'attribute_exists(classroomId)',
  }));
  let before: Record<string, unknown> | undefined;
  try {
    const locked = await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId },
      UpdateExpression: 'SET googlePostStartedAt = :now',
      ExpressionAttributeValues: { ':now': now, ':stale': now - GOOGLE_POST_LOCK_MS },
      ConditionExpression: 'attribute_exists(classroomId) AND attribute_not_exists(googleClassroomCourseWorkId)'
        + ' AND (attribute_not_exists(googlePostStartedAt) OR googlePostStartedAt < :stale)',
      ReturnValues: 'ALL_OLD',
    }));
    before = locked.Attributes;
  } catch (err) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') throw new GooglePostInProgressError();
    throw err;
  }
  const posted = (w: { id: string; alternateLink: string; topicId?: string }) => (
    { courseWork: { id: w.id, alternateLink: w.alternateLink }, topicApplied: Boolean(w.topicId) });
  const unknown = async (err: unknown) => {
    await mark('SET googlePostStartedAt = :zero', { ':zero': 0 });
    // 許可が切れた・足りないで一覧を読めないなら、先生が直せるように、その理由を返す
    if (err instanceof GoogleAPIError && err.statusCode < 500) throw err;
    console.error('Google Classroom post result unknown', { classroomId, error: (err as Error)?.message });
    throw new GooglePostUnknownError();
  };
  if (before?.googlePostStartedAt !== undefined) {
    let found;
    try { found = await find(); } catch (err) { return unknown(err); }
    if (found) return posted(found);
  }
  try {
    return await post();
  } catch (err) {
    if (err instanceof GoogleAPIError && err.statusCode < 500) {
      await mark('REMOVE googlePostStartedAt');
      throw err;
    }
    let found;
    try { found = await find(); } catch (e) { return unknown(e); }
    if (found) return posted(found);
    // いまの一覧には無い。遅れて出てくるかもしれないので、次は一覧から探す
    await mark('SET googlePostStartedAt = :zero', { ':zero': 0 });
    throw err instanceof GoogleAPIError ? err : new GoogleAPIError(502, 'Google Classroom API unreachable');
  }
}

async function handlePostAssignment(
  identity: TeacherIdentity,
  accessToken: string,
  classroomId: string,
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  // Verify classroom ownership and get googleClassroomCourseId
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!result.Item || !(await canManageViaGroup(result.Item, identity))) {
    throw new NotFoundError('Classroom not found');
  }
  // v2: the GC link lives on the class (group); the assignment's own field
  // remains as a pre-v2 fallback. Only look the group up when the assignment
  // itself carries no courseId.
  // Attribution belongs to whichever item carries the link we are about to
  // post to: the class (group) for v2 links, the assignment itself for pre-v2
  // ones (`readGoogleClassroomLinkedBy` then falls back to its owner, the only
  // teacher who could have linked it back then).
  let courseId = resolveGoogleCourseId(result.Item, undefined);
  let linkedByItem: Record<string, unknown> = result.Item;
  if (!courseId && typeof result.Item.groupId === 'string' && result.Item.groupId) {
    const groupResult = await docClient.send(new GetCommand({
      TableName: GROUPS_TABLE,
      Key: { groupId: result.Item.groupId },
    }));
    courseId = resolveGoogleCourseId(result.Item, groupResult.Item);
    if (courseId && groupResult.Item) {
      linkedByItem = groupResult.Item;
    }
  }
  if (!courseId) {
    throw new ValidationError('This classroom is not linked to Google Classroom');
  }

  const title = body.title;
  if (typeof title !== 'string' || title.trim().length === 0) {
    throw new ValidationError('Assignment title is required');
  }
  const link = body.link;
  if (typeof link !== 'string' || !link.startsWith('http')) {
    throw new ValidationError('Assignment link is required');
  }
  try {
    const linkUrl = new URL(link);
    const allowedHosts = ['smalruby.app', 'smalruby.jp', 'localhost'];
    if (!allowedHosts.some(h => linkUrl.hostname === h || linkUrl.hostname.endsWith(`.${h}`))) {
      throw new ValidationError('Assignment link must be a Smalruby URL');
    }
  } catch (e) {
    if (e instanceof ValidationError) throw e;
    throw new ValidationError('Assignment link is not a valid URL');
  }
  const description = typeof body.description === 'string' ? body.description.trim() : '';

  const topicName = normalizeGoogleTopicName(body.topicName);
  // A 404 means something different depending on who pressed the button: for
  // anyone but the linker it is "you are not a teacher of that course", but
  // the linker *is* one, so for them it means the course is gone or no longer
  // reachable — telling them to ask the teacher who linked it would point
  // them at themselves (issue #1184).
  const operation = isGoogleClassroomLinker(identity, linkedByItem) ? 'postCourseWorkAsLinker' : 'postCourseWork';

  // もう配信した課題は、もう一度送らない（返事が届かなかった先生が押し直しても、課題は 1 つ）
  const already = googlePostedOf(result.Item);
  if (already.googleClassroomCourseWorkId) {
    return {
      statusCode: 200,
      body: JSON.stringify({
        courseWorkId: already.googleClassroomCourseWorkId,
        alternateLink: result.Item.googleClassroomAlternateLink || null,
        googlePostedAt: already.googlePostedAt,
        topicApplied: false,
        alreadyPosted: true,
      }),
    };
  }

  const call: GoogleClassroomCall = (path, method, reqBody, operation) => callGoogleClassroomAPI(accessToken, path, method, reqBody, operation);
  const post = () => postCourseWorkWithTopic(
    call,
    courseId,
    {
      title: title.trim(),
      description: description || undefined,
      workType: 'ASSIGNMENT',
      state: 'PUBLISHED',
      materials: [{ link: { url: link, title: 'スモウルビーで開く' } }],
    },
    topicName,
    operation,
  );
  const { courseWork, topicApplied } = await postCourseWorkOnce(
    classroomId, link, () => findPostedCourseWork(call, courseId, link, operation), post);

  // Persist courseWork info and the posted time to prevent duplicate posting
  const postedAt = new Date().toISOString();
  const update = buildGooglePostedUpdate(courseWork, postedAt);
  await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
    ...update,
    UpdateExpression: `${update.UpdateExpression} REMOVE googlePostStartedAt`,
  }));

  return {
    statusCode: 201,
    body: JSON.stringify({
      courseWorkId: courseWork.id,
      alternateLink: courseWork.alternateLink,
      googlePostedAt: postedAt,
      topicApplied,
    }),
  };
}

/**
 * A Google Classroom API caller (`callGoogleClassroomAPI` with the access token
 * already bound). Injected so the topic logic can be unit tested without fetch.
 */
export type GoogleClassroomCall = (
  path: string,
  method?: string,
  body?: unknown,
  operation?: string,
) => Promise<unknown>;

const GOOGLE_TOPIC_NAME_MAX_LENGTH = 100;
// Upper bound on topic list pages, so a misbehaving nextPageToken cannot loop.
const GOOGLE_TOPIC_LIST_MAX_PAGES = 20;

/**
 * Validate the optional `topicName` of `POST /classrooms/{id}/google-assignment`
 * (issue #3823). Absent or blank means "no topic" (the pre-#3823 behaviour).
 */
export function normalizeGoogleTopicName(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new ValidationError('topicName must be a string');
  }
  const name = raw.trim();
  if (name.length > GOOGLE_TOPIC_NAME_MAX_LENGTH) {
    throw new ValidationError(`topicName must be ${GOOGLE_TOPIC_NAME_MAX_LENGTH} characters or less`);
  }
  return name;
}

/**
 * Find the course topic named `topicName`, creating it when the course has
 * none. The topic is incidental to the post, so it fails open: returns null
 * (post without a topic) when the teacher did not grant `classroom.topics`
 * (403), when the course hit its topic limit (400 FAILED_PRECONDITION), when a
 * concurrent post created the same name first (409 ALREADY_EXISTS), or on any
 * other Google failure. Only 401 and 404 are rethrown: the course work post
 * would fail the same way, and they carry `operation`, so a 404 maps to the
 * same reason as that post.
 */
async function resolveGoogleTopicId(
  call: GoogleClassroomCall,
  courseId: string,
  topicName: string,
  operation: string,
): Promise<string | null> {
  try {
    let pageToken = '';
    for (let page = 0; page < GOOGLE_TOPIC_LIST_MAX_PAGES; page++) {
      const query = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : '';
      const res = await call(`courses/${courseId}/topics${query}`, 'GET', undefined, operation) as {
        topic?: { topicId?: string; name?: string }[];
        nextPageToken?: string;
      };
      const found = (res.topic ?? []).find(t => typeof t.name === 'string' && t.name.trim() === topicName);
      if (found?.topicId) return found.topicId;
      if (!res.nextPageToken) break;
      pageToken = res.nextPageToken;
    }
    const created = await call(`courses/${courseId}/topics`, 'POST', { name: topicName }, operation) as {
      topicId?: string;
    };
    return created.topicId || null;
  } catch (e) {
    if (e instanceof GoogleAPIError && e.statusCode !== 401 && e.statusCode !== 404) {
      // 403 = classroom.topics not granted; 400/409/5xx = topic limit, a
      // same-name race, or a Google hiccup. None of them may block the post.
      return null;
    }
    throw e;
  }
}

/**
 * Post course work, inside the course topic named `topicName` when one is
 * given (issue #3823). `topicApplied` tells the caller whether it landed in
 * the topic; without a name it posts exactly as before.
 */
export async function postCourseWorkWithTopic(
  call: GoogleClassroomCall,
  courseId: string,
  courseWork: Record<string, unknown>,
  topicName: string,
  operation: string,
): Promise<{ courseWork: { id: string; alternateLink: string }; topicApplied: boolean }> {
  const topicId = topicName ? await resolveGoogleTopicId(call, courseId, topicName, operation) : null;
  const posted = await call(
    `courses/${courseId}/courseWork`,
    'POST',
    topicId ? { ...courseWork, topicId } : courseWork,
    operation,
  ) as { id: string; alternateLink: string };
  return { courseWork: posted, topicApplied: topicId !== null };
}

async function handleVerifySession(sessionToken: string): Promise<APIGatewayProxyStructuredResultV2> {
  // verifySessionToken throws AuthError for unknown/expired tokens and
  // KickedError when the row exists but the teacher removed the student.
  // KickedError is caught in the top-level handler and converted to a 410
  // response with reason='kicked' + joinCode/className/seatNumber so the
  // student UI can navigate back to seat selection with the right context.
  const session = await verifySessionToken(sessionToken);

  // Look up latest submission for this member, plus the classroom item so the
  // student UI knows whether assignment content exists (panel / starter
  // reload) without an extra round-trip.
  let submission: Record<string, unknown> | null = null;
  const [seatSubmissions, classroomResult] = await Promise.all([
    querySeatSubmissions(session.classroomId, session.memberId),
    docClient.send(new GetCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId: session.classroomId },
    })),
  ]);

  // Archived (or TTL-expired) classrooms end the session. Memberships are no
  // longer purged on archive (issue #1050, D1), so this status guard is what
  // locks students out — and what lets them resume when the teacher restores
  // the classroom. Checked before the TTL extend so dead classrooms do not
  // keep refreshing their membership rows.
  if (!classroomResult.Item || classroomResult.Item.status !== 'active') {
    throw new AuthError('This classroom is no longer active');
  }

  // Update lastActiveAt and extend TTL on each verify call. The owning class
  // is read alongside so the teacher's AI settings (#1275) reach students who
  // joined before the change.
  const [, owningGroup] = await Promise.all([
    touchMembershipActivity(session, sessionToken, classroomResult.Item),
    getOwningGroup(classroomResult.Item),
  ]);

  const item = latestCommittedSubmission(seatSubmissions);
  if (item) {
    submission = {
      status: item.status,
      submittedAt: item.submittedAt,
      teacherComment: item.teacherComment || null,
      resubmitRequested: resubmitRequestedOf(item),
      previousTeacherComment: previousTeacherCommentOf(item),
    };
  }
  const todayAssignmentId = await readTodayAssignmentId(owningGroup);

  return {
    statusCode: 200,
    body: JSON.stringify({
      valid: true,
      submission,
      hasAssignment: hasAssignmentContent(classroomResult.Item),
      // The teacher may change the limit after the student joined (#1255).
      meshGroupLimit: meshGroupLimitOf(classroomResult.Item),
      ...studentClassSettingsOf(owningGroup),
      // 先生が決めた「今日の課題」(#2987)。問い合わせの回数は増やさない。
      todayAssignmentId,
      // いまの課題の参加コード（#3882・足すだけ）。課題を移ったあとのセッションでも、GUI が番号選びに
      // 戻れるようにする。確認のたびにいまの値を返すので、先生が作り直しても古くならない。
      joinCode: typeof classroomResult.Item.joinCode === 'string' ? classroomResult.Item.joinCode : null,
    }),
  };
}

/**
 * クラスの「今日の課題」を、まだそのクラスのアクティブな課題であるときだけ返す（#2987）。
 * 付随的な表示なので、読めないときは null にする（fail-open）。
 * @param group - クラス（無ければ undefined）
 * @returns 有効な todayAssignmentId か null
 */
async function readTodayAssignmentId(group: Record<string, unknown> | undefined): Promise<string | null> {
  const id = group && group.todayAssignmentId;
  if (typeof id !== 'string' || !id) return null;
  try {
    const result = await docClient.send(new GetCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId: id },
      ProjectionExpression: 'groupId, #st, #ttl',
      ExpressionAttributeNames: { '#st': 'status', '#ttl': 'ttl' },
    }));
    const valid = isLiveAssignment(result.Item, Math.floor(Date.now() / 1000))
      && result.Item!.groupId === group!.groupId;
    return valid ? id : null;
  } catch (err) {
    console.error('todayAssignmentId lookup failed (ignored):', err);
    return null;
  }
}

// --- クラスの課題を選ぶ (EPIC #2704 / #2987) ---
// 生徒が 1 つの課題に参加したあと、同じクラス（学級）のほかの課題を一覧から選んで移る。
// 課題ごとの参加コード・ClassroomMemberships の行・座席・退室依頼・提出の形は変えない。
// 設計の正は docs/classroom/architecture.md の「クラスの課題を選ぶ」。

/**
 * 生徒に見せる・移れる課題か。アクティブで、TTL が切れていない（DynamoDB は TTL の切れた行を
 * すぐには消さないので、消えるまでのあいだも無いものとして扱う。前回の提出物から続けると同じ）。
 * @param item - 課題
 * @param nowSec - いまの時刻（秒）
 * @returns 生きている課題なら true
 */
function isLiveAssignment(item: Record<string, unknown> | undefined, nowSec: number): boolean {
  return !!item && item.status === 'active' && !isTtlExpired(item, nowSec);
}

// --- 課題ごとの「授業をしたか」(#3812) ---

/** 課題ごとの「授業をしたか」を数えるときに、同時に投げる問い合わせの数。 */
const TAUGHT_QUERY_CONCURRENCY = 16;

/**
 * その課題で授業をしたか（#3812）: 生徒が 1 人でも参加した（参加の行がある。先生が外した行は数えない）。
 * 件数を数えるだけの問い合わせ（`Select: 'COUNT'`）で、最初は `Limit: 1`。Limit は絞り込みの前に
 * 読む件数に効くので、外した行に当たったときだけ続きを読む。
 * kick のしるし（`kicked#<classroomId>` の区画）は別の区画なので、ここでは読まない。
 * 付随的な表示なので、読めないときは false にする（fail-open）。
 * @param classroomId - 課題
 * @returns 参加した生徒がいれば true
 */
async function hasTaughtAssignment(classroomId: string, onError = false): Promise<boolean> {
  try {
    let startKey: Record<string, unknown> | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await docClient.send(new QueryCommand({
        TableName: MEMBERSHIPS_TABLE,
        KeyConditionExpression: 'classroomId = :cid',
        FilterExpression: 'attribute_not_exists(kicked) OR kicked <> :true',
        ExpressionAttributeValues: { ':cid': classroomId, ':true': true },
        Select: 'COUNT',
        Limit: page === 0 ? 1 : 25,
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }));
      if ((result.Count || 0) > 0) return true;
      startKey = result.LastEvaluatedKey;
      if (!startKey) return false;
    }
    return false;
  } catch (err) {
    console.error('taught lookup failed (ignored):', err);
    return onError;
  }
}

/**
 * 課題ごとの「授業をしたか」をまとめて数える（同時に投げる数を抑える）。
 * @param classroomIds - 課題
 * @returns classroomId → taught
 */
async function taughtByAssignment(classroomIds: string[]): Promise<Map<string, boolean>> {
  const ids = [...new Set(classroomIds)];
  const result = new Map<string, boolean>();
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      result.set(id, await hasTaughtAssignment(id));
    }
  };
  await Promise.all(Array.from({ length: Math.min(TAUGHT_QUERY_CONCURRENCY, ids.length) }, worker));
  return result;
}

/**
 * セッションの行（`verifySessionToken` は結果整合の GSI を読むので、行がもう別の生徒・kick の
 * tombstone になっていることがある）が、いまもこのセッションのものか。
 * @param row - ClassroomMemberships の行
 * @param sessionToken - 生徒のセッション
 * @returns このセッションの、kick されていない行なら true
 */
function isOwnLiveSeatRow(row: Record<string, unknown> | undefined, sessionToken: string): boolean {
  return !!row && row.sessionToken === sessionToken && row.kicked !== true;
}

/** セッションの memberId から席番号を読む（席の形でなければ 401）。 */
function sessionSeatNumber(memberId: string): number {
  const n = seatNumberOfMemberId(memberId);
  if (n < 1) throw new AuthError('Invalid session');
  return n;
}

/**
 * 生徒のセッションと、パスの課題が同じかを確かめ、課題（と、そのクラス）を読む。
 * @param sessionToken - 生徒のセッション
 * @param classroomId - パスの課題
 * @returns セッションと課題
 */
async function loadStudentClassContext(sessionToken: string, classroomId: string) {
  const session = await verifySessionToken(sessionToken);
  if (session.classroomId !== classroomId) {
    throw new AuthError('Session does not match this classroom');
  }
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroomResult.Item) {
    throw new NotFoundError('Classroom not found');
  }
  return { session, classroom: classroomResult.Item };
}

/**
 * 移る先の課題を読む。同じクラスのアクティブな課題でなければ 404。
 * @param from - 移る前の課題
 * @param toClassroomId - 移る先の classroomId
 * @returns 移る先の課題
 */
async function loadSwitchTarget(
  from: Record<string, unknown>, toClassroomId: unknown,
): Promise<Record<string, unknown>> {
  if (typeof toClassroomId !== 'string' || !toClassroomId) {
    throw new ValidationError('toClassroomId is required');
  }
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId: toClassroomId },
  }));
  const target = result.Item;
  if (!target || !isLiveAssignment(target, Math.floor(Date.now() / 1000))
    || typeof from.groupId !== 'string' || !from.groupId
    || target.groupId !== from.groupId) {
    throw new NotFoundError('Assignment not found in this class');
  }
  return target;
}

/**
 * 生徒のクラスの課題を、自分の席の状態（と最新の提出）とともに読む。
 * 課題の一覧（#2987）と、自分の提出のふりかえり（#3814）が同じ対応で席を読むために共通にする。
 * @param sessionToken - 生徒のセッション
 * @param classroomId - パスの課題（セッションの課題と同じでなければ 401）
 * @param options - 読み方
 * @param options.allowExpiredCurrent - いまの課題の保存期限（TTL）が切れていても読む（#3876）。
 *   課題の一覧とふりかえりが使い、生徒が同じクラスの期限内の課題を見られるようにする
 * @param options.allowArchivedCurrent - いまの課題がアーカイブされていても読み、その課題の行も返す（#5513）。
 *   ふりかえりだけが使う（一覧は 404 のまま）。ほかのアーカイブした課題は返さない
 * @returns クラス・課題（生きているもの）・各課題の状態と最新の確定した提出・いまの課題の期限が切れたか。
 *   クラスに属さなければ group は null
 */
async function loadSeatClassAssignments(
  sessionToken: string, classroomId: string, options: { allowExpiredCurrent?: boolean; allowArchivedCurrent?: boolean } = {},
): Promise<{
  classroom: Record<string, unknown>;
  currentExpired: boolean;
  group: Record<string, unknown> | null;
  topics: string[];
  active: Record<string, unknown>[];
  rows: {
    item: Record<string, unknown>;
    status: ReturnType<typeof classAssignmentStatus>;
    latest: Record<string, unknown> | null;
    taught: boolean;
  }[];
}> {
  const { session, classroom } = await loadStudentClassContext(sessionToken, classroomId);
  const nowSec = Math.floor(Date.now() / 1000);
  const currentExpired = isTtlExpired(classroom, nowSec);
  const currentArchived = classroom.status === 'archived';
  const allowed = (classroom.status === 'active' || (options.allowArchivedCurrent && currentArchived))
    && (options.allowExpiredCurrent || !currentExpired);
  if (!allowed) {
    throw new NotFoundError('This classroom is no longer active');
  }
  const group = await getOwningGroup(classroom);
  if (!group) {
    return { classroom, currentExpired, group: null, topics: [], active: [], rows: [] };
  }
  const own = await docClient.send(new GetCommand({
    TableName: MEMBERSHIPS_TABLE,
    Key: { classroomId, memberId: session.memberId },
  }));
  // GSI の遅れで別の生徒の行を読んだときは、その生徒の印を使わない。
  const classSeatId = isOwnLiveSeatRow(own.Item, sessionToken) && typeof own.Item!.classSeatId === 'string'
    ? own.Item!.classSeatId
    : undefined;
  const topics = Array.isArray(group.topics) ? (group.topics as string[]) : [];
  const active = (await listAssignmentsInGroups([group.groupId as string]))
    .filter(item => isLiveAssignment(item, nowSec));

  // active には足さない（アーカイブした課題は「今日の課題」にならない）。
  const shown = currentArchived && !currentExpired ? [...active, classroom] : active;
  const rows = await Promise.all(shown.map(async (item) => {
    const id = item.classroomId as string;
    const [submissions, membership, taught] = await Promise.all([
      // TTL が切れて消えるのを待っている提出は、もう無いものとして読む（peer-submissions・continuable-submissions と同じ）。
      querySeatSubmissions(id, session.memberId).then(items => items.filter(sub => !isTtlExpired(sub, nowSec))),
      id === classroomId
        ? Promise.resolve(own.Item)
        : docClient.send(new GetCommand({
          TableName: MEMBERSHIPS_TABLE,
          Key: { classroomId: id, memberId: session.memberId },
          ProjectionExpression: 'classSeatId, kicked',
        })).then(r => r.Item),
      hasTaughtAssignment(id),
    ]);
    const latest = latestCommittedSubmission(submissions);
    // 自分がいま座っている課題は、classSeatId が無くても（デプロイ前の参加）自分の行。
    const status = id === classroomId && !latest
      ? 'inProgress'
      : classAssignmentStatus({ submissions, membership, classSeatId });
    // taught: 授業をしたか（#3812）。生徒が 1 人でも参加した課題。
    return { item, status, latest, taught };
  }));
  return { classroom, currentExpired, group, topics, active, rows };
}

/**
 * 生徒に見せるクラスの年度（例: 2026）。クラスに属さない課題・年度の無いクラスは null。
 * @param group - 課題の属するクラス（無ければ null）
 * @returns 年度か null
 */
function classYearOf(group: Record<string, unknown> | null | undefined): number | null {
  return group && typeof group.year === 'number' ? group.year : null;
}

/** 課題の一覧の 1 行（課題の id・名前・トピック・授業日・自分の状態）。 */
function classAssignmentRowOf(item: Record<string, unknown>, status: string) {
  return {
    classroomId: item.classroomId as string,
    name: item.assignmentName || null,
    topic: item.topic || null,
    sortDate: item.sortDate || item.createdAt || null,
    lessonDateUndecided: lessonDateUndecidedOf(item),
    status,
  };
}

async function handleListClassAssignments(
  sessionToken: string, classroomId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  // いまの課題の保存期限が切れても、同じクラスの期限内の課題を選んで移れるように一覧は返す（#3876）。
  // currentExpired はいまの課題が期限切れかどうか（足すだけ・後方互換）。
  const { classroom, currentExpired, group, topics, active, rows } = await loadSeatClassAssignments(
    sessionToken, classroomId, { allowExpiredCurrent: true },
  );
  if (!group) {
    return {
      statusCode: 200,
      body: JSON.stringify({
        groupId: null, className: classroom.className || null, classYear: null, topics: [], todayAssignmentId: null,
        assignments: [], currentExpired,
      }),
    };
  }
  return {
    statusCode: 200,
    body: JSON.stringify({
      groupId: group.groupId,
      className: group.name || classroom.className || null,
      // classYear: 一覧の見出しの年度（#3914・足すだけ）。参加の応答の classYear と同じ値。
      classYear: classYearOf(group),
      topics,
      todayAssignmentId: resolveTodayAssignmentId(group, active.map(item => item.classroomId as string)),
      assignments: sortClassAssignments(
        // standardSource は、生徒の一覧で同じ授業日の課題を第何時の順に並べるために使う（#3882・足すだけ）。
        rows.map(r => ({
          ...classAssignmentRowOf(r.item, r.status), taught: r.taught, standardSource: standardSourceOf(r.item),
        })),
        topics,
      ),
      currentExpired,
    }),
  };
}

/**
 * 生徒に見せる課題の説明（#4438）: 課題の画面で生徒が読む、最初の空でないページの文（前後の空白を除く）。
 * ページの文は生徒も GET /classrooms/{id}/assignment で読めるものなので、先生だけの項目は入らない。
 * @param item - 課題の行
 * @returns 説明の文か、ページの文が無ければ null
 */
export function assignmentDescriptionOf(item: Record<string, unknown>): string | null {
  const pages = (item.assignment as AssignmentContent | undefined)?.pages;
  if (!Array.isArray(pages)) return null;
  for (const page of pages) {
    const text = page && typeof page.text === 'string' ? page.text.trim() : '';
    if (text) return text;
  }
  return null;
}

/**
 * 生徒が作品を出す課題か。レッスンの課題は、作品も出す設定（`submitWork`）のときだけ。
 * @param item - 課題の行
 */
function assignmentTakesWork(item: Record<string, unknown>): boolean {
  const lesson = lessonSettingOf(item);
  return lesson === null || lesson.submitWork === true;
}

/**
 * 自分の提出のふりかえり（#3814）: 同じクラスの課題ごとに、自分の席の最新の提出の画像を返す。
 * 席の読み方は課題の一覧（handleListClassAssignments）と同じ。返すのは見るための画像
 * （サムネイル・プログラムの画像とスプライトの名前）・作品の名前（と、自分で書いたかの印 #5720）・
 * 返却した提出の先生のコメントだけで、作品ファイル（.sb3）・ニックネーム・ほかの席の提出は返さない。
 * 席は名前と結びつかないので、その席に座った人が見られる（前回の作品から続けると同じ考え）。
 * @param sessionToken - 生徒のセッション
 * @param classroomId - パスの課題
 * @returns クラスと、並べた課題（各課題の `submission` は無ければ null）
 */
async function handleListMyClassSubmissions(
  sessionToken: string, classroomId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  // いまの課題が期限切れ・アーカイブでも、残りの回は見返せるようにする（#5513）。
  const { classroom, currentExpired, group, topics, active, rows } = await loadSeatClassAssignments(
    sessionToken, classroomId, { allowExpiredCurrent: true, allowArchivedCurrent: true },
  );
  if (!group) {
    return {
      statusCode: 200,
      body: JSON.stringify({
        groupId: null, className: classroom.className || null, topics: [], todayAssignmentId: null,
        assignments: [], currentExpired,
      }),
    };
  }
  const assignments = await Promise.all(rows.map(async ({ item, status, latest, taught }) => ({
    ...classAssignmentRowOf(item, status),
    // taught・standardSource は課題の一覧と同じ値。ふりかえりのために 2 つの口を読まなくて済むように（#5513）。
    taught,
    standardSource: standardSourceOf(item),
    // 「提出のない回」を見分けるため。どちらも生徒が GET /classrooms/{id}/assignment で読める（#5513）。
    hasLesson: lessonSettingOf(item) !== null,
    submitWork: assignmentTakesWork(item),
    // いま開いている課題を先生がアーカイブした（もう提出できない）。
    archived: item.status === 'archived',
    // description: ふりかえりの 1 枚に課題の説明の 1 行目を出すため（#4438・足すだけ）。
    description: assignmentDescriptionOf(item),
    submission: latest
      ? {
        submittedAt: latest.submittedAt || null,
        projectName: latest.projectName || null,
        projectNameWritten: projectNameWrittenOf(latest),
        thumbnailUrl: await thumbnailUrlOf(latest),
        screenshotUrls: await screenshotUrlsOf(latest),
        screenshotLabels: screenshotLabelsOf(latest),
        teacherComment: latest.status === 'returned' ? (latest.teacherComment || null) : null,
        resubmitRequested: resubmitRequestedOf(latest),
        previousTeacherComment: previousTeacherCommentOf(latest),
      }
      : null,
  })));
  return {
    statusCode: 200,
    body: JSON.stringify({
      groupId: group.groupId,
      className: group.name || classroom.className || null,
      topics,
      todayAssignmentId: resolveTodayAssignmentId(group, active.map(item => item.classroomId as string)),
      assignments: sortClassAssignments(assignments, topics),
      currentExpired,
    }),
  };
}

/**
 * 条件つきの書きこみを送り、条件に合わなければ（行が無い）404 にする。
 * @param command - 書きこみ
 */
async function sendOrNotFound(command: UpdateCommand): Promise<void> {
  try {
    await docClient.send(command);
  } catch (err) {
    if (err && typeof err === 'object' && 'name' in err && err.name === 'ConditionalCheckFailedException') {
      throw new NotFoundError('Classroom not found');
    }
    throw err;
  }
}

/** ［今日の授業にする］で変えた授業日の控え（クラスの行の `todayLessonChange`）。同じ日の決め直しで戻すのに使う。 */
interface TodayLessonChange {
  classroomId: string;
  /** 決めた日（日本時間の YYYY-MM-DD） */
  on: string;
  /** 書いた授業日。先生があとで変えていないかを見る */
  written: string;
  /** 決める前の授業日 */
  sortDate: string | null;
  lessonDateUndecided: boolean;
}

/**
 * 同じ日に別の課題へ決め直したとき、前に決めた課題の授業日を、決める前に戻す。
 * まちがえて決めた課題の授業日が今日のまま残ると、次の週に「次の時間」から外れるため。
 * 生徒が参加した・先生が授業日を変えた・参加者を数えられないときは戻さない。失敗しても、決め直しは続ける。
 * @returns 戻した課題。戻さなければ null
 */
async function restoreLessonDate(
  change: TodayLessonChange | undefined, classroomId: string, today: string, now: string,
): Promise<{ classroomId: string; sortDate: string | null; lessonDateUndecided: boolean } | null> {
  if (!change || change.on !== today || change.classroomId === classroomId) return null;
  if (await hasTaughtAssignment(change.classroomId, true)) return null;
  const { sortDate, lessonDateUndecided } = change;
  const set = ['#ua = :ua', ...(sortDate ? ['#sd = :sd'] : []), ...(lessonDateUndecided ? ['#ldu = :ldu'] : [])];
  const remove = [...(sortDate ? [] : ['#sd']), ...(lessonDateUndecided ? [] : ['#ldu'])];
  try {
    await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId: change.classroomId },
      UpdateExpression: `SET ${set.join(', ')}${remove.length ? ` REMOVE ${remove.join(', ')}` : ''}`,
      ExpressionAttributeNames: { '#ua': 'updatedAt', '#sd': 'sortDate', '#ldu': 'lessonDateUndecided' },
      ExpressionAttributeValues: {
        ':ua': now, ':written': change.written, ...(sortDate ? { ':sd': sortDate } : {}), ...(lessonDateUndecided ? { ':ldu': true } : {}),
      },
      ConditionExpression: 'attribute_exists(classroomId) AND #sd = :written',
    }));
    return { classroomId: change.classroomId, sortDate, lessonDateUndecided };
  } catch (err) {
    if ((err as { name?: string })?.name !== 'ConditionalCheckFailedException') console.error('lesson date restore failed (ignored):', err);
    return null;
  }
}

/**
 * ［今日の授業にする］（#3812）: 課題をクラスの「今日の課題」（📌）にし、授業日を今日（日本時間）にする。
 * 先生だけ（クラスを管理できる先生。📌 の口と同じ）。変える前の授業日を返す（画面が「12/15 → 今日」を出すため）。
 * いまの 📌 の口（PATCH /classroom-groups/{id}）と授業日の口（PATCH /classrooms/{id}）はそのまま残す。
 * 課題を先に書き、そのあとクラスの 📌 を書く（途中で落ちても、📌 だけが付いて授業日が古いままには
 * ならない。もう一度押せば両方そろう）。
 * 同じ日に別の課題へ決め直したら、前に決めた課題の授業日を元に戻す（{@link restoreLessonDate}）。
 * @param identity - 先生
 * @param classroomId - 課題
 * @returns 書いたあとの値と、変える前の授業日
 */
async function handleMakeTodayLesson(
  identity: TeacherIdentity, classroomId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  const item = result.Item;
  if (!item || !isLiveAssignment(item, Math.floor(Date.now() / 1000))) {
    throw new NotFoundError('Classroom not found');
  }
  const groupId = item.groupId;
  if (typeof groupId !== 'string' || !groupId) {
    if (!canManageClassroom(item, identity)) {
      throw new AuthError('Not authorized to update this classroom');
    }
    throw new ValidationError('This assignment does not belong to a class');
  }
  // クラスの 📌 も書くので、いまの 📌 の口（PATCH /classroom-groups/{id}）と同じく、クラスを
  // 管理できる先生（所有者・クラスの共同管理者）だけにする。課題だけの共同管理者（古い記録）や、
  // クラスの共同管理者から外れた課題の持ち主は、ここでは使えない（クラスなら課題も管理できる）。
  const groupResult = await docClient.send(new GetCommand({
    TableName: GROUPS_TABLE,
    Key: { groupId },
  }));
  if (!canManageGroup(groupResult.Item, identity)) {
    throw new AuthError('Not authorized to update this class');
  }

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const sortDate = todayLessonSortDate(nowMs, item);
  const previousSortDate = (item.sortDate || item.createdAt || null) as string | null;
  const previousLessonDateUndecided = lessonDateUndecidedOf(item);
  const today = jstDate(nowMs);
  const lastChange = groupResult.Item!.todayLessonChange as TodayLessonChange | undefined;
  // 同じ日に同じ課題をもう一度決めたときは、はじめの控えを残す（今日の授業日を「決める前」にしない）
  const change: TodayLessonChange = lastChange && lastChange.on === today && lastChange.classroomId === classroomId
    ? { ...lastChange, written: sortDate }
    : {
      classroomId, on: today, written: sortDate,
      sortDate: typeof item.sortDate === 'string' ? item.sortDate : null, lessonDateUndecided: previousLessonDateUndecided,
    };

  // 行が読んだあとに消えていたら、書いて作り直さない（UpdateItem は無い行を作るため）。
  await sendOrNotFound(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
    UpdateExpression: 'SET #sd = :sd, #ua = :ua REMOVE #ldu',
    ExpressionAttributeNames: { '#sd': 'sortDate', '#ua': 'updatedAt', '#ldu': 'lessonDateUndecided' },
    ExpressionAttributeValues: { ':sd': sortDate, ':ua': now },
    ConditionExpression: 'attribute_exists(classroomId)',
  }));
  await sendOrNotFound(new UpdateCommand({
    TableName: GROUPS_TABLE,
    Key: { groupId },
    UpdateExpression: 'SET #today = :today, #ua = :ua, #tlc = :tlc',
    ExpressionAttributeNames: { '#today': 'todayAssignmentId', '#ua': 'updatedAt', '#tlc': 'todayLessonChange' },
    ExpressionAttributeValues: { ':today': classroomId, ':ua': now, ':tlc': change },
    ConditionExpression: 'attribute_exists(groupId)',
  }));
  const restored = await restoreLessonDate(lastChange, classroomId, today, now);

  return {
    statusCode: 200,
    body: JSON.stringify({
      classroomId,
      groupId,
      todayAssignmentId: classroomId,
      sortDate,
      lessonDateUndecided: false,
      previousSortDate,
      previousLessonDateUndecided,
      ...(restored ? { restored } : {}),
    }),
  };
}

/**
 * 一覧から別の課題へ移ったあと（#4030）・参加コードで同じクラスの別の課題に入ったあと（#4044）、
 * 前の課題の自分の行に「移った」印 `movedAt` を書く。
 * 前の行とトークンは、同じ印（classSeatId）で戻れるように残すので、前の画面の verify-session が
 * `lastActiveAt` を新しくしても、［いまの様子］（presence）が前の課題に数えないようにする。
 * 印は、戻る移動・参加し直し（行をまるごと書き直す Put）と、席を立つ（行を消す）で自然に消える。
 * 付随の書き込みなので fail-open: 条件で断られた（そのあいだに席を立った・kick された・別の生徒が座った）
 * ときは何もせず、ほかの失敗もログだけ残して、移動そのものは成功として返す。
 * @param classroomId - 前の課題
 * @param memberId - 席（seat-NN）
 * @param sessionToken - 前の課題のセッション
 * @param now - 移った時刻（ISO 8601）
 */
async function markMembershipMoved(
  classroomId: string, memberId: string, sessionToken: string, now: string,
): Promise<void> {
  try {
    await docClient.send(new UpdateCommand({
      TableName: MEMBERSHIPS_TABLE,
      Key: { classroomId, memberId },
      UpdateExpression: 'SET movedAt = :now',
      ConditionExpression: 'sessionToken = :st AND (attribute_not_exists(kicked) OR kicked <> :true)',
      ExpressionAttributeValues: { ':now': now, ':st': sessionToken, ':true': true },
    }));
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') return;
    console.error('movedAt update failed (ignored):', err);
  }
}

async function handleSwitchClassroom(
  sessionToken: string, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const { session, classroom } = await loadStudentClassContext(sessionToken, classroomId);
  const target = await loadSwitchTarget(classroom, body.toClassroomId);
  const owningGroup = await getOwningGroup(target);
  const seatNumber = validateSeatNumber(sessionSeatNumber(session.memberId), seatCountFor(target, owningGroup));
  const memberId = session.memberId;

  const own = await docClient.send(new GetCommand({
    TableName: MEMBERSHIPS_TABLE,
    Key: { classroomId, memberId },
  }));
  // verifySessionToken は結果整合の GSI を読む。席を立った・kick されたあとに別の生徒が座った行を
  // 自分の行として読むと、その生徒の印とニックネームで移ってしまうので、行のトークンを確かめる。
  if (!own.Item || !isOwnLiveSeatRow(own.Item, sessionToken)) {
    throw new AuthError('Invalid or expired session token');
  }
  let classSeatId = isValidClassSeatId(own.Item.classSeatId) ? own.Item.classSeatId : undefined;
  if (!classSeatId) {
    // デプロイ前に参加した行には印が無い。ここで作って自分の行にも書き、戻ってこられるようにする。
    classSeatId = crypto.randomUUID();
    try {
      await docClient.send(new UpdateCommand({
        TableName: MEMBERSHIPS_TABLE,
        Key: { classroomId, memberId },
        UpdateExpression: 'SET classSeatId = :csid',
        ConditionExpression: 'sessionToken = :st AND (attribute_not_exists(kicked) OR kicked <> :true)',
        ExpressionAttributeValues: { ':csid': classSeatId, ':st': sessionToken, ':true': true },
      }));
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') {
        throw new AuthError('Invalid or expired session token');
      }
      throw err;
    }
  }

  const targetId = target.classroomId as string;
  const existing = await docClient.send(new GetCommand({
    TableName: MEMBERSHIPS_TABLE,
    Key: { classroomId: targetId, memberId },
  }));
  const reuse = existing.Item && existing.Item.kicked !== true && existing.Item.classSeatId === classSeatId;
  const newToken = generateSessionToken();
  const now = new Date().toISOString();
  let old: Record<string, unknown> | undefined;
  try {
    const put = await docClient.send(new PutCommand({
      TableName: MEMBERSHIPS_TABLE,
      Item: {
        classroomId: targetId,
        memberId,
        displayName: own.Item.displayName,
        role: 'student',
        sessionToken: newToken,
        joinedAt: reuse && typeof existing.Item!.joinedAt === 'string' ? existing.Item!.joinedAt : now,
        lastActiveAt: now,
        ttl: ttlWithinClassroom(target, Math.floor(Date.now() / 1000), SESSION_TTL_SECONDS),
        classSeatId,
      },
      // join と同じ条件（空席・退室した席・8 時間使われていない席）に「同じ印の行（自分の前の行）」を足す。
      ConditionExpression: 'attribute_not_exists(memberId) OR kicked = :kicked OR classSeatId = :csid'
        + ' OR lastActiveAt <= :staleBefore',
      ExpressionAttributeValues: {
        ':kicked': true, ':csid': classSeatId, ':staleBefore': seatTakeoverCutoff(Date.parse(now)),
      },
      ReturnValues: 'ALL_OLD',
    }));
    old = put.Attributes;
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') {
      return {
        statusCode: 409,
        body: JSON.stringify({ error: `Seat ${seatNumber} is already taken`, reason: 'seat-taken', seatNumber }),
      };
    }
    throw err;
  }
  const wasOccupied = !!old && old.kicked !== true;
  await adjustUnreturnedCountOnOccupancy(targetId, memberId, wasOccupied, true);
  await markMembershipMoved(classroomId, memberId, sessionToken, now);

  return {
    statusCode: 200,
    body: JSON.stringify(await buildJoinedResponse(target, owningGroup, {
      sessionToken: newToken, seatNumber, memberId, classSeatId,
    }, old)),
  };
}

async function handleCreateSwitchKickRequest(
  sourceIp: string, sessionToken: string, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  // POST /classrooms/lookup/kick-request と同じ IP の上限を使う。
  checkJoinRateLimit(sourceIp);
  const { session, classroom } = await loadStudentClassContext(sessionToken, classroomId);
  const target = await loadSwitchTarget(classroom, body.toClassroomId);
  const reason = validateKickRequestReason(body.reason);
  const seatNumber = sessionSeatNumber(session.memberId);
  const targetId = target.classroomId as string;
  const occupant = await docClient.send(new GetCommand({
    TableName: MEMBERSHIPS_TABLE,
    Key: { classroomId: targetId, memberId: session.memberId },
  }));
  if (!occupant.Item || occupant.Item.kicked === true) {
    throw new NotFoundError(`Seat ${seatNumber} is not currently occupied`);
  }
  const requestId = crypto.randomUUID();
  await docClient.send(new PutCommand({
    TableName: KICK_REQUESTS_TABLE,
    Item: {
      classroomId: targetId,
      requestId,
      seatNumber,
      reason: reason || null,
      sourceIpHash: crypto.createHash('sha256').update(sourceIp).digest('hex').slice(0, 16),
      createdAt: new Date().toISOString(),
      ttl: Math.floor(Date.now() / 1000) + KICK_REQUEST_TTL_SECONDS,
    },
  }));
  return {
    statusCode: 201,
    body: JSON.stringify({ requestId, classroomId: targetId, seatNumber }),
  };
}

/**
 * The student stopped waiting to move, or chose another assignment (#5375). Only a
 * request for the student's own seat number can be taken back. Idempotent.
 */
async function handleCancelSwitchKickRequest(
  sessionToken: string, classroomId: string, requestId: string, toClassroomId: unknown,
): Promise<APIGatewayProxyStructuredResultV2> {
  const { session, classroom } = await loadStudentClassContext(sessionToken, classroomId);
  const target = await loadSwitchTarget(classroom, toClassroomId);
  try {
    await docClient.send(new DeleteCommand({
      TableName: KICK_REQUESTS_TABLE,
      Key: { classroomId: target.classroomId as string, requestId },
      ConditionExpression: 'attribute_not_exists(requestId) OR seatNumber = :sn',
      ExpressionAttributeValues: { ':sn': sessionSeatNumber(session.memberId) },
    }));
  } catch (err) {
    if (!(err instanceof Error && err.name === 'ConditionalCheckFailedException')) throw err;
  }
  return { statusCode: 204, body: '' };
}

async function handleGetSwitchKickRequest(
  sessionToken: string, classroomId: string, requestId: string, toClassroomId: unknown,
): Promise<APIGatewayProxyStructuredResultV2> {
  const { session, classroom } = await loadStudentClassContext(sessionToken, classroomId);
  const target = await loadSwitchTarget(classroom, toClassroomId);
  const targetId = target.classroomId as string;
  const [seat, request] = await Promise.all([
    docClient.send(new GetCommand({
      TableName: MEMBERSHIPS_TABLE,
      Key: { classroomId: targetId, memberId: session.memberId },
      ProjectionExpression: 'kicked, lastActiveAt',
    })),
    docClient.send(new GetCommand({
      TableName: KICK_REQUESTS_TABLE,
      Key: { classroomId: targetId, requestId },
      ProjectionExpression: '#ttl',
      ExpressionAttributeNames: { '#ttl': 'ttl' },
    })),
  ]);
  const nowSec = Math.floor(Date.now() / 1000);
  const requestActive = !!request.Item
    && !(typeof request.Item.ttl === 'number' && request.Item.ttl < nowSec);
  return {
    statusCode: 200,
    body: JSON.stringify({
      seatFree: !seat.Item || seat.Item.kicked === true || isSeatTakeoverable(seat.Item, Date.now()),
      requestActive,
    }),
  };
}

/**
 * クラスの生きた課題のうち、直近に触れた 50 件（GET /kick-requests/pending と同じ上限）を新しい順に返す。
 * ［いまの様子］（presence）が数える範囲で、参加コードで入ったときに「移った」印を書く範囲（#4044）も同じにする。
 * @param groupId - クラス
 * @returns 直近に触れた生きた課題（新しい順・最大 50 件）
 */
async function recentLiveAssignmentsInGroup(groupId: string): Promise<Record<string, unknown>[]> {
  const nowSec = Math.floor(Date.now() / 1000);
  return (await listAssignmentsInGroups([groupId]))
    .filter(item => isLiveAssignment(item, nowSec))
    .sort((a, b) => (assignmentRecency(a) < assignmentRecency(b) ? 1 : -1))
    .slice(0, PENDING_KICK_MAX_ASSIGNMENTS);
}

async function handleGetGroupPresence(
  identity: TeacherIdentity, groupId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  await getManageableGroup(identity, groupId);
  // 30 秒ごとに読まれるので、直近に触れた課題 50 件まで（GET /kick-requests/pending と同じ上限）。
  const assignments = await recentLiveAssignmentsInGroup(groupId);
  const rows = (await Promise.all(assignments.map(item => queryAll({
    TableName: MEMBERSHIPS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    ExpressionAttributeValues: { ':cid': item.classroomId },
    ProjectionExpression: 'classroomId, memberId, lastActiveAt, kicked, movedAt',
  })))).flat();
  return {
    statusCode: 200,
    body: JSON.stringify({ seats: latestPresenceBySeat(rows, Date.now()) }),
  };
}

// --- Group (組) handlers ---
// A group is the teacher-side organizing concept: one school class (組) that
// owns many lesson classrooms over the year. Students never see groups —
// their model (join code per lesson, anonymous seat) is unchanged.

export function validateGroupName(name: unknown): string {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new ValidationError('Group name is required');
  }
  const trimmed = name.trim();
  if (trimmed.length > MAX_GROUP_NAME_LENGTH) {
    throw new ValidationError(`Group name must be ${MAX_GROUP_NAME_LENGTH} characters or less`);
  }
  return trimmed;
}

export function validateGroupYear(year: unknown): number {
  const n = typeof year === 'number' ? year : parseInt(String(year), 10);
  if (isNaN(n) || n < 2000 || n > 2100) {
    throw new ValidationError('Year must be between 2000 and 2100');
  }
  return n;
}

/** Optional class section (GC-style, e.g. 2年1組). Empty/null clears it. */
export function validateSection(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError('Section must be a string');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > MAX_GROUP_NAME_LENGTH) {
    throw new ValidationError(`Section must be ${MAX_GROUP_NAME_LENGTH} characters or less`);
  }
  return trimmed;
}

export function validateTopicName(name: unknown): string {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new ValidationError('Topic name is required');
  }
  const trimmed = name.trim();
  if (trimmed.length > MAX_TOPIC_NAME_LENGTH) {
    throw new ValidationError(`Topic name must be ${MAX_TOPIC_NAME_LENGTH} characters or less`);
  }
  return trimmed;
}

/**
 * Sort key for assignments inside a class. Meaning-free by design (teacher
 * interview): defaults to createdAt, freely editable, never shown to students.
 */
export function validateSortDate(value: unknown): string {
  if (typeof value !== 'string' || isNaN(Date.parse(value))) {
    throw new ValidationError('sortDate must be an ISO 8601 date string');
  }
  return new Date(value).toISOString();
}

/**
 * 授業日が未定（`lessonDateUndecided`, #3481）の入力。任意の boolean。
 * @param value - 送られた値
 * @returns 送られなければ（null も）undefined、それ以外はその boolean
 */
export function validateLessonDateUndecided(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') {
    throw new ValidationError('lessonDateUndecided must be a boolean');
  }
  return value;
}

/**
 * Japanese school year (April boundary) for a timestamp, evaluated in JST —
 * a lesson created 2026-01-15 belongs to school year 2025. Used to name the
 * classes auto-created by the v2 migration. Pure — exported for unit tests.
 */
export function schoolYearFromIso(iso: string): number {
  const jst = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  const month = jst.getUTCMonth() + 1;
  return month >= 4 ? jst.getUTCFullYear() : jst.getUTCFullYear() - 1;
}

export interface GroupMigrationPlan {
  /** Classes to auto-create, keyed so assignments can reference them before IDs exist. */
  createGroups: { key: string; name: string; year: number }[];
  /** groupKey is either an existing groupId or a createGroups key. */
  assignments: { classroomId: string; groupKey: string }[];
  /** Field lifts + schemaVersion stamp per group (existing id or create key). */
  groupUpdates: { groupKey: string; set: Record<string, unknown> }[];
}

/**
 * Plan the v1→v2 migration for one teacher: adopt ungrouped assignments into
 * classes auto-created per className (school year estimated from creation
 * date), then lift assignment-level GC courseId (earliest wins) /
 * co-teachers (union) / studentCount (max) up to each class. Idempotent by
 * construction: a second run finds nothing ungrouped and produces lifts that
 * only stamp schemaVersion. Pure — exported for unit tests.
 */
export function planGroupMigration(
  classrooms: Record<string, unknown>[],
  groups: Record<string, unknown>[],
): GroupMigrationPlan {
  const active = classrooms.filter(c => c.status === 'active');
  const createGroups: GroupMigrationPlan['createGroups'] = [];
  const assignments: GroupMigrationPlan['assignments'] = [];
  const groupKeyByClassroomId = new Map<string, string>();

  for (const classroom of active) {
    if (typeof classroom.groupId === 'string' && classroom.groupId) {
      groupKeyByClassroomId.set(String(classroom.classroomId), classroom.groupId);
      continue;
    }
    const name = String(classroom.className || '');
    const year = schoolYearFromIso(String(classroom.createdAt || new Date(0).toISOString()));
    // Prefer an existing class with the same name (same year first, else the
    // newest) so a teacher's manual class is reused instead of duplicated.
    const sameName = groups.filter(g => g.name === name && g.status === 'active');
    const existing = sameName.find(g => g.year === year)
      || sameName.sort((a, b) => Number(b.year || 0) - Number(a.year || 0))[0];
    let groupKey: string;
    if (existing) {
      groupKey = String(existing.groupId);
    } else {
      groupKey = `new:${name}:${year}`;
      if (!createGroups.some(g => g.key === groupKey)) {
        createGroups.push({ key: groupKey, name, year });
      }
    }
    assignments.push({ classroomId: String(classroom.classroomId), groupKey });
    groupKeyByClassroomId.set(String(classroom.classroomId), groupKey);
  }

  // Lift assignment-level fields up to each class (including classes that
  // gain no new assignments — they still need the schemaVersion stamp).
  const allKeys = new Set<string>([
    ...groups.map(g => String(g.groupId)),
    ...createGroups.map(g => g.key),
  ]);
  const groupUpdates: GroupMigrationPlan['groupUpdates'] = [];
  for (const groupKey of allKeys) {
    const existing = groups.find(g => String(g.groupId) === groupKey);
    const members = active
      .filter(c => groupKeyByClassroomId.get(String(c.classroomId)) === groupKey)
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    const set: Record<string, unknown> = {};
    if (!existing || existing.schemaVersion !== CLASSROOM_SCHEMA_VERSION) {
      set.schemaVersion = CLASSROOM_SCHEMA_VERSION;
    }
    if (!(existing && existing.googleClassroomCourseId)) {
      const withCourse = members.find(c => c.googleClassroomCourseId);
      if (withCourse) {
        set.googleClassroomCourseId = withCourse.googleClassroomCourseId;
      }
    }
    const emailUnion = new Set<string>(
      existing && Array.isArray(existing.coTeacherEmails) ? (existing.coTeacherEmails as string[]) : [],
    );
    const before = emailUnion.size;
    for (const c of members) {
      for (const email of (Array.isArray(c.coTeacherEmails) ? (c.coTeacherEmails as string[]) : [])) {
        emailUnion.add(email);
      }
    }
    if (emailUnion.size > before) {
      set.coTeacherEmails = [...emailUnion];
    }
    const maxCount = Math.max(
      existing && typeof existing.studentCount === 'number' ? existing.studentCount : 0,
      ...members.map(c => (typeof c.studentCount === 'number' ? c.studentCount : 0)),
    );
    const existingCount = existing && typeof existing.studentCount === 'number' ? existing.studentCount : 0;
    if (maxCount > 0 && maxCount !== existingCount) {
      set.studentCount = maxCount;
    }
    if (Object.keys(set).length > 0) {
      groupUpdates.push({ groupKey, set });
    }
  }

  return { createGroups, assignments, groupUpdates };
}

/**
 * Sort prior lessons of a group (excluding the one being joined) newest
 * first, capped to the recap lookback. Pure — exported for unit tests.
 */
export function selectPriorClassrooms(
  items: Record<string, unknown>[],
  groupId: string,
  excludeClassroomId: string,
  limit: number = PREVIOUS_COMMENT_LOOKBACK,
): Record<string, unknown>[] {
  return items
    .filter(item => item.groupId === groupId && item.classroomId !== excludeClassroomId && item.status === 'active')
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, limit);
}

/**
 * Rewrite assignment S3 keys from the source classroom prefix to the
 * duplicated classroom's prefix. Pure — exported for unit tests.
 * @returns the new assignment plus the list of {from, to} copies to perform
 */
export function buildDuplicatedAssignment(
  assignment: AssignmentContent | undefined,
  sourceClassroomId: string,
  newClassroomId: string,
): { assignment: AssignmentContent | undefined; copies: { from: string; to: string }[] } {
  if (!assignment || ((!assignment.pages || assignment.pages.length === 0) && !assignment.starterKey)) {
    return { assignment: undefined, copies: [] };
  }
  const copies: { from: string; to: string }[] = [];
  const rewriteKey = (key: string): string => {
    const to = `${newClassroomId}/assignment/${key.split('/').pop()}`;
    copies.push({ from: key, to });
    return to;
  };
  const pages = (assignment.pages || []).map(page =>
    page.imageKey ? { text: page.text, imageKey: rewriteKey(page.imageKey) } : { text: page.text },
  );
  const starterKey = assignment.starterKey ? rewriteKey(assignment.starterKey) : undefined;
  return {
    assignment: { pages, starterKey, updatedAt: new Date().toISOString() },
    copies,
  };
}

/**
 * Decide which topic (if any) the target class must list before a duplicated
 * classroom lands in it. Reuse carries the source topic along, but a topic is
 * only meaningful when the copy is filed under a target group — an ungrouped
 * duplicate has nowhere to register it. Returns the topic to ensure, or
 * undefined when there is nothing to add.
 */
export function topicToEnsureForDuplicate(
  source: Record<string, unknown>,
  groupId: string | undefined,
): string | undefined {
  const topic = typeof source.topic === 'string' && source.topic ? source.topic : undefined;
  return topic && groupId ? topic : undefined;
}

/**
 * Fetch a class (group) and assert the teacher may manage it — its owner or a
 * class-level co-teacher (issue #1138). Teachers with no relationship to the
 * class still get the existence-hiding 404, same policy as classrooms.
 */
async function getManageableGroup(identity: TeacherIdentity, groupId: string): Promise<Record<string, unknown>> {
  const result = await docClient.send(new GetCommand({
    TableName: GROUPS_TABLE,
    Key: { groupId },
  }));
  if (!canManageGroup(result.Item, identity)) {
    // Existence-hiding 404, same policy as classrooms.
    throw new NotFoundError('Group not found');
  }
  return result.Item as Record<string, unknown>;
}

/**
 * Add a topic to the class's list when an assignment starts using it (the
 * dropdown's "create new topic" path). No-op when already present.
 */
async function ensureGroupTopic(
  groupId: string,
  group: Record<string, unknown> | undefined,
  topic: string,
): Promise<void> {
  let topics: string[];
  if (group && Array.isArray(group.topics)) {
    topics = group.topics as string[];
  } else {
    const result = await docClient.send(new GetCommand({ TableName: GROUPS_TABLE, Key: { groupId } }));
    topics = result.Item && Array.isArray(result.Item.topics) ? (result.Item.topics as string[]) : [];
  }
  if (topics.includes(topic)) {
    return;
  }
  if (topics.length >= MAX_TOPICS_PER_CLASS) {
    throw new ValidationError(`A class can have at most ${MAX_TOPICS_PER_CLASS} topics`);
  }
  await docClient.send(new UpdateCommand({
    TableName: GROUPS_TABLE,
    Key: { groupId },
    UpdateExpression: 'SET topics = :topics, updatedAt = :now',
    ExpressionAttributeValues: { ':topics': [...topics, topic], ':now': new Date().toISOString() },
  }));
}

// --- Class-level AI settings (issue #1275) ---
// The teacher decides per class whether students see a generative-AI link and
// Rubytee. Classes written before this feature have neither attribute, which
// reads as "both disabled".

export type GenaiService = 'gemini' | 'chatgpt' | 'other';

export interface GenaiSetting {
  enabled: boolean;
  service: GenaiService | null;
  url: string | null;
  /** The teacher confirmed the service's terms (age limits etc.) for this class. */
  confirmed: boolean;
}

const GENAI_DEFAULT_URLS: Record<GenaiService, string | null> = {
  gemini: 'https://gemini.google.com/app',
  chatgpt: 'https://chatgpt.com/',
  other: null,
};

// Services whose terms require users to be 18+ cannot be offered to school
// students, even through the free-form "other" URL.
const GENAI_ADULT_ONLY_HOSTS = ['claude.ai', 'claude.com', 'anthropic.com'];

const MAX_GENAI_URL_LENGTH = 2048;

// Own-property check: `in` would also accept inherited names like 'toString'.
function isGenaiService(value: unknown): value is GenaiService {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(GENAI_DEFAULT_URLS, value);
}

function validateGenaiUrl(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ValidationError('genai.url must be an https URL');
  }
  const trimmed = value.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError('genai.url must be an https URL');
  }
  if (parsed.protocol !== 'https:' || trimmed.length > MAX_GENAI_URL_LENGTH) {
    throw new ValidationError('genai.url must be an https URL');
  }
  // A trailing dot names the same host ("claude.ai." is claude.ai), so drop it
  // before comparing or the block list is trivially bypassed.
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (GENAI_ADULT_ONLY_HOSTS.some(blocked => host === blocked || host.endsWith(`.${blocked}`))) {
    throw new ValidationError('genai.url points to a service that is not available to students');
  }
  return trimmed;
}

/** The stored genai setting of a class, defaulting to disabled. */
export function genaiSettingOf(group: Record<string, unknown> | undefined): GenaiSetting {
  const raw = group?.genai;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: false, service: null, url: null, confirmed: false };
  }
  const value = raw as Record<string, unknown>;
  const service = isGenaiService(value.service) ? value.service : null;
  return {
    enabled: value.enabled === true && service !== null,
    service,
    url: typeof value.url === 'string' ? value.url : null,
    confirmed: value.confirmed === true,
  };
}

export interface RubyteeSetting {
  enabled: boolean;
  /**
   * The teacher confirmed the conditions for using Rubytee in this class
   * (#1411). Not required to enable yet, so GUIs that only send `enabled`
   * keep working; classes stored before this field read as false.
   */
  confirmed: boolean;
}

/** The stored rubytee setting of a class, defaulting to disabled. */
export function rubyteeSettingOf(group: Record<string, unknown> | undefined): RubyteeSetting {
  const raw = group?.rubytee;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: false, confirmed: false };
  }
  const value = raw as Record<string, unknown>;
  return { enabled: value.enabled === true, confirmed: value.confirmed === true };
}

/**
 * Validate a (partial) genai update and merge it onto the stored setting.
 * Changing the service without a url switches to that service's default URL.
 * Enabling needs a service, the teacher's confirmation and a URL.
 * @param value - the `genai` object of the request body
 * @param group - the stored class, whose setting the update is merged onto
 * @returns the full setting to store
 */
export function validateGenaiSetting(value: unknown, group?: Record<string, unknown>): GenaiSetting {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError('genai must be an object');
  }
  const input = value as Record<string, unknown>;
  const next = genaiSettingOf(group);
  const previous = { service: next.service, url: next.url };

  if (input.service !== undefined) {
    if (!isGenaiService(input.service)) {
      throw new ValidationError(`genai.service must be one of: ${Object.keys(GENAI_DEFAULT_URLS).join(', ')}`);
    }
    if (input.service !== next.service && input.url === undefined) {
      next.url = GENAI_DEFAULT_URLS[input.service];
    }
    next.service = input.service;
  }
  if (input.url !== undefined) {
    next.url = input.url === null || input.url === ''
      ? (next.service ? GENAI_DEFAULT_URLS[next.service] : null)
      : validateGenaiUrl(input.url);
  }
  if (next.service && next.url === null) {
    next.url = GENAI_DEFAULT_URLS[next.service];
  }
  // The teacher's confirmation is about one service's terms (age, consent), so a
  // change of service or URL needs a fresh confirmation unless it comes with one.
  if ((next.service !== previous.service || next.url !== previous.url) && input.confirmed === undefined) {
    next.confirmed = false;
  }
  for (const key of ['enabled', 'confirmed'] as const) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'boolean') {
        throw new ValidationError(`genai.${key} must be a boolean`);
      }
      next[key] = input[key] as boolean;
    }
  }

  if (next.enabled) {
    if (!next.service) {
      throw new ValidationError('genai.service is required to enable generative AI');
    }
    if (!next.confirmed) {
      throw new ValidationError('genai.confirmed must be true to enable generative AI');
    }
    if (!next.url) {
      throw new ValidationError('genai.url is required to enable generative AI');
    }
  }
  return next;
}

/**
 * Validate a (partial) rubytee update and merge it onto the stored setting.
 * @param value - the `rubytee` object of the request body
 * @param group - the stored class, whose setting the update is merged onto
 * @returns the full setting to store
 */
export function validateRubyteeSetting(value: unknown, group?: Record<string, unknown>): RubyteeSetting {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError('rubytee must be an object');
  }
  const input = value as Record<string, unknown>;
  if (input.enabled === undefined && input.confirmed === undefined) {
    throw new ValidationError('rubytee.enabled must be a boolean');
  }
  const next = rubyteeSettingOf(group);
  for (const key of ['enabled', 'confirmed'] as const) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'boolean') {
        throw new ValidationError(`rubytee.${key} must be a boolean`);
      }
      next[key] = input[key] as boolean;
    }
  }
  return next;
}

/**
 * The AI settings a student sees for the class owning their assignment.
 * `confirmed` is the teacher's own checkbox, so it is not sent. Assignments
 * outside a class (pre-v2) have no settings and read as disabled.
 */
export function studentAiSettingsOf(group: Record<string, unknown> | undefined) {
  const { enabled, service, url } = genaiSettingOf(group);
  return { genai: { enabled, service, url }, rubytee: { enabled: rubyteeSettingOf(group).enabled } };
}

/** 課題が属するクラスの設定のうち、生徒に返すもの（lookup・join・verify-session）。 */
function studentClassSettingsOf(group: Record<string, unknown> | undefined) {
  return { ...studentAiSettingsOf(group), playShare: playShareSettingOf(group) };
}

/** 「作品をスマホで見せる」の設定（#5778）の形を確かめて、入か切かを返す。 */
function validatePlayShareEnabled(value: unknown): boolean {
  const enabled = value && typeof value === 'object' ? (value as Record<string, unknown>).enabled : undefined;
  if (typeof enabled !== 'boolean') {
    throw new ValidationError('playShare.enabled must be a boolean');
  }
  return enabled;
}

function mapGroupSummary(item: Record<string, unknown>, identity?: TeacherIdentity) {
  return {
    groupId: item.groupId,
    name: item.name,
    year: item.year,
    status: item.status,
    section: item.section || null,
    schemaVersion: typeof item.schemaVersion === 'number' ? item.schemaVersion : 1,
    topics: Array.isArray(item.topics) ? item.topics : [],
    googleClassroomCourseId: item.googleClassroomCourseId || null,
    // Who linked the GC course (#1184). Only the email is exposed — enough for
    // "ask ◯◯ sensei" and the same address co-teachers are invited by.
    googleClassroomLinkedByEmail: item.googleClassroomCourseId
      ? (readGoogleClassroomLinkedBy(item)?.email ?? null)
      : null,
    // Whether *this* teacher linked it. The UI blocks sharing by default for
    // everyone else (a Smalruby co-teacher is usually not in the GC course and
    // can never become one across Workspaces), so it needs a server-decided
    // boolean — matching email strings client-side breaks on case and aliases.
    googleClassroomLinkedByMe: Boolean(
      item.googleClassroomCourseId && identity && isGoogleClassroomLinker(identity, item),
    ),
    studentCount: typeof item.studentCount === 'number' ? item.studentCount : null,
    coTeacherEmails: readCoTeacherEmails(item),
    genai: genaiSettingOf(item),
    rubytee: rubyteeSettingOf(item),
    playShare: playShareSettingOf(item),
    // 先生が決めた「今日の課題」(#2987)。課題が消えたかは生徒側で読むときに確かめる。
    todayAssignmentId: typeof item.todayAssignmentId === 'string' ? item.todayAssignmentId : null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

async function handleCreateGroup(identity: TeacherIdentity, body: Record<string, unknown>): Promise<APIGatewayProxyStructuredResultV2> {
  const name = validateGroupName(body.name);
  const year = validateGroupYear(body.year);

  const now = new Date().toISOString();
  const groupId = crypto.randomUUID();
  const item: Record<string, unknown> = {
    groupId,
    teacherSub: identity.sub,
    name,
    year,
    status: 'active',
    schemaVersion: CLASSROOM_SCHEMA_VERSION,
    topics: [],
    createdAt: now,
    updatedAt: now,
    ttl: Math.floor(Date.now() / 1000) + GROUP_TTL_SECONDS,
  };
  if (body.studentCount !== undefined) {
    item.studentCount = validateStudentCount(body.studentCount);
  }
  if (body.section !== undefined) {
    const section = validateSection(body.section);
    if (section) {
      item.section = section;
    }
  }
  if (typeof body.googleClassroomCourseId === 'string' && body.googleClassroomCourseId.trim()) {
    item.googleClassroomCourseId = body.googleClassroomCourseId.trim();
    // Only this teacher's Google account is known to be a teacher of that
    // course (the list it was picked from is `teacherId=me`), so record them
    // as the linker (#1184).
    item.googleClassroomLinkedBy = buildGoogleClassroomLinkedBy(identity);
  }
  await docClient.send(new PutCommand({ TableName: GROUPS_TABLE, Item: item }));

  return { statusCode: 201, body: JSON.stringify(mapGroupSummary(item, identity)) };
}

async function handleListGroups(identity: TeacherIdentity): Promise<APIGatewayProxyStructuredResultV2> {
  const result = await queryAll({
    TableName: GROUPS_TABLE,
    IndexName: 'teacherSub-index',
    KeyConditionExpression: 'teacherSub = :ts',
    ExpressionAttributeValues: { ':ts': identity.sub },
  });
  const coManaged = await listCoManagedGroups(identity);
  const groups = [...result, ...coManaged].map(item => ({
    ...mapGroupSummary(item, identity),
    role: item.teacherSub === identity.sub ? 'owner' : 'co-teacher',
  }));
  return { statusCode: 200, body: JSON.stringify({ groups }) };
}

/**
 * 「今日の課題」(#2987) は、そのクラスのアクティブな課題の classroomId か null。
 * @param value - 送られてきた値
 * @param groupId - クラス
 * @returns 書く値
 */
async function validateTodayAssignmentId(value: unknown, groupId: string): Promise<string | null> {
  if (value === null) return null;
  if (typeof value !== 'string' || !value) {
    throw new ValidationError('todayAssignmentId must be a string or null');
  }
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId: value },
  }));
  if (!isLiveAssignment(result.Item, Math.floor(Date.now() / 1000)) || result.Item!.groupId !== groupId) {
    throw new ValidationError('todayAssignmentId must be an active assignment of this class');
  }
  return value;
}

async function handleUpdateGroup(identity: TeacherIdentity, groupId: string, body: Record<string, unknown>): Promise<APIGatewayProxyStructuredResultV2> {
  const group = await getManageableGroup(identity, groupId);
  // A class co-teacher works inside the class like its owner, but the
  // membership list itself stays owner-only — otherwise a co-teacher could
  // invite others or remove themselves out of the owner's control (#1138).
  if (body.coTeacherEmails !== undefined && group.teacherSub !== identity.sub) {
    throw new AuthError('Only the class owner can change the co-teacher list');
  }

  const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (body.name !== undefined) {
    updates.name = validateGroupName(body.name);
  }
  if (body.year !== undefined) {
    updates.year = validateGroupYear(body.year);
  }
  if (body.status !== undefined) {
    if (body.status !== 'active' && body.status !== 'archived') {
      throw new ValidationError('Status must be "active" or "archived"');
    }
    updates.status = body.status;
  }
  if (body.studentCount !== undefined) {
    updates.studentCount = validateStudentCount(body.studentCount);
  }
  if (body.section !== undefined) {
    updates.section = validateSection(body.section);
  }
  if (body.googleClassroomCourseId !== undefined) {
    if (body.googleClassroomCourseId === null || body.googleClassroomCourseId === '') {
      updates.googleClassroomCourseId = null;
      updates.googleClassroomLinkedBy = null;
    } else if (typeof body.googleClassroomCourseId === 'string') {
      updates.googleClassroomCourseId = body.googleClassroomCourseId.trim();
      // Re-linking moves the attribution to whoever linked it now (#1184).
      updates.googleClassroomLinkedBy = buildGoogleClassroomLinkedBy(identity);
    } else {
      throw new ValidationError('googleClassroomCourseId must be a string or null');
    }
  }
  if (body.coTeacherEmails !== undefined) {
    if (!Array.isArray(body.coTeacherEmails)) {
      throw new ValidationError('coTeacherEmails must be an array');
    }
    updates.coTeacherEmails = [...new Set(body.coTeacherEmails.map(validateCoTeacherEmail))];
  }
  if (body.genai !== undefined) {
    updates.genai = validateGenaiSetting(body.genai, group);
  }
  if (body.rubytee !== undefined) {
    updates.rubytee = validateRubyteeSetting(body.rubytee, group);
  }
  if (body.playShare !== undefined) {
    updates.playShare = nextPlayShareSetting(group, validatePlayShareEnabled(body.playShare), Date.now());
  }
  if (body.todayAssignmentId !== undefined) {
    updates.todayAssignmentId = await validateTodayAssignmentId(body.todayAssignmentId, groupId);
  }

  const expressionParts: string[] = [];
  const expressionValues: Record<string, unknown> = {};
  const expressionNames: Record<string, string> = {};
  let i = 0;
  for (const [key, value] of Object.entries(updates)) {
    expressionNames[`#attr${i}`] = key;
    expressionValues[`:val${i}`] = value;
    expressionParts.push(`#attr${i} = :val${i}`);
    i++;
  }
  const result = await docClient.send(new UpdateCommand({
    TableName: GROUPS_TABLE,
    Key: { groupId },
    UpdateExpression: `SET ${expressionParts.join(', ')}`,
    ExpressionAttributeNames: expressionNames,
    ExpressionAttributeValues: expressionValues,
    ReturnValues: 'ALL_NEW',
  }));

  if (updates.coTeacherEmails !== undefined) {
    await syncCoTeacherIndex(
      'group',
      groupId,
      readCoTeacherEmails(group),
      updates.coTeacherEmails as string[],
      group.ttl,
    );
  }

  // The class's studentCount is authoritative, so a change must flow down to
  // its existing assignments (classrooms) — otherwise growing/shrinking the
  // class leaves old assignments on their creation-time snapshot. Increasing
  // adds seats (safe); decreasing drops seats — the teacher UI warns first
  // that submissions on the removed seats stop showing.
  if (updates.studentCount !== undefined) {
    await propagateStudentCountToClassrooms(groupId, updates.studentCount as number);
  }

  return { statusCode: 200, body: JSON.stringify(mapGroupSummary(result.Attributes || {}, identity)) };
}

/**
 * Set every active classroom (assignment) in a class to the class's new seat
 * count. Enumerated by groupId, not by the class owner's teacherSub: a class
 * co-teacher can file assignments in this class too (#1138) and those rows
 * carry their own teacherSub, so keying off the owner would leave their
 * assignments showing a stale student count (#1145).
 * @param groupId - the class whose assignments to update
 * @param studentCount - the new seat count to write
 */
async function propagateStudentCountToClassrooms(
  groupId: string, studentCount: number,
): Promise<void> {
  const now = new Date().toISOString();
  const assignments = (await listAssignmentsInGroups([groupId]))
    .filter(item => item.status === 'active');
  for (const item of assignments) {
    await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId: item.classroomId },
      UpdateExpression: 'SET studentCount = :sc, updatedAt = :now',
      ExpressionAttributeValues: { ':sc': studentCount, ':now': now },
    }));
  }
}

/**
 * One-time (but idempotent) v1→v2 bulk migration for the calling teacher.
 * Runs the pure plan against the teacher's classrooms + groups, then executes
 * it: create classes, adopt ungrouped assignments, lift class-level fields.
 * Safe to call on every class-list view — a fully migrated account produces
 * an empty plan.
 *
 * Deliberately keyed off the caller's own teacherSub (not groupId): this
 * migrates the caller's *ungrouped* (pre-v2) rows, which have no class to
 * enumerate from, and each teacher migrates their own account (#1145).
 */
async function handleMigrateGroups(identity: TeacherIdentity): Promise<APIGatewayProxyStructuredResultV2> {
  // Paginated: the plan drives writes (create classes, adopt assignments), so
  // a truncated read would silently leave part of the account unmigrated.
  const [classroomsResult, groupsResult] = await Promise.all([
    queryAll({
      TableName: CLASSROOMS_TABLE,
      IndexName: 'teacherSub-index',
      KeyConditionExpression: 'teacherSub = :ts',
      ExpressionAttributeValues: { ':ts': identity.sub },
    }),
    queryAll({
      TableName: GROUPS_TABLE,
      IndexName: 'teacherSub-index',
      KeyConditionExpression: 'teacherSub = :ts',
      ExpressionAttributeValues: { ':ts': identity.sub },
    }),
  ]);
  const plan = planGroupMigration(classroomsResult, groupsResult);

  const now = new Date().toISOString();
  const groupIdByKey = new Map<string, string>();
  for (const create of plan.createGroups) {
    const groupId = crypto.randomUUID();
    groupIdByKey.set(create.key, groupId);
    await docClient.send(new PutCommand({
      TableName: GROUPS_TABLE,
      Item: {
        groupId,
        teacherSub: identity.sub,
        name: create.name,
        year: create.year,
        status: 'active',
        schemaVersion: CLASSROOM_SCHEMA_VERSION,
        topics: [],
        createdAt: now,
        updatedAt: now,
        ttl: Math.floor(Date.now() / 1000) + GROUP_TTL_SECONDS,
      },
    }));
  }
  const resolveKey = (key: string): string => groupIdByKey.get(key) || key;

  for (const assign of plan.assignments) {
    await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId: assign.classroomId },
      UpdateExpression: 'SET groupId = :gid, updatedAt = :now',
      ExpressionAttributeValues: { ':gid': resolveKey(assign.groupKey), ':now': now },
    }));
  }

  for (const update of plan.groupUpdates) {
    const groupId = resolveKey(update.groupKey);
    // Freshly created groups already carry the v2 shape; skip pure stamps.
    if (groupIdByKey.has(update.groupKey)) {
      const rest = { ...update.set };
      delete rest.schemaVersion;
      if (Object.keys(rest).length === 0) continue;
    }
    const parts: string[] = ['updatedAt = :now'];
    const values: Record<string, unknown> = { ':now': now };
    const names: Record<string, string> = {};
    let i = 0;
    for (const [key, value] of Object.entries(update.set)) {
      names[`#m${i}`] = key;
      values[`:m${i}`] = value;
      parts.push(`#m${i} = :m${i}`);
      i++;
    }
    await docClient.send(new UpdateCommand({
      TableName: GROUPS_TABLE,
      Key: { groupId },
      UpdateExpression: `SET ${parts.join(', ')}`,
      ...(Object.keys(names).length > 0 ? { ExpressionAttributeNames: names } : {}),
      ExpressionAttributeValues: values,
    }));
    // Migration lifts each assignment's co-teachers up onto the class, so this
    // is another writer of coTeacherEmails and must keep the reverse index in
    // step — otherwise a migrated teacher's shared classes stay invisible to
    // the index-based reads above (#1146).
    if (update.set.coTeacherEmails !== undefined) {
      const existing = groupsResult.find(g => String(g.groupId) === update.groupKey);
      await syncCoTeacherIndex(
        'group',
        groupId,
        existing ? readCoTeacherEmails(existing) : [],
        update.set.coTeacherEmails as string[],
        existing ? existing.ttl : undefined,
      );
    }
  }

  return {
    statusCode: 200,
    body: JSON.stringify({
      createdGroups: plan.createGroups.length,
      assignedClassrooms: plan.assignments.length,
      updatedGroups: plan.groupUpdates.length,
      schemaVersion: CLASSROOM_SCHEMA_VERSION,
    }),
  };
}

/**
 * Manage the class's topic list. Renaming (and removing) a topic cascades to
 * the assignments inside the class so their topic strings never dangle
 * (teacher interview: rename must follow through).
 */
async function handleUpdateGroupTopics(
  identity: TeacherIdentity, groupId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const group = await getManageableGroup(identity, groupId);
  const topics: string[] = Array.isArray(group.topics) ? [...(group.topics as string[])] : [];
  const action = body.action;
  const now = new Date().toISOString();

  // Enumerated by groupId, not by the class owner's teacherSub: a class
  // co-teacher can file assignments in this class too (#1138) and those rows
  // carry their own teacherSub, so keying off the owner would leave them
  // pointing at a topic the class no longer has.
  const cascadeAssignments = async (fromTopic: string, toTopic: string | null): Promise<void> => {
    const targets = (await listAssignmentsInGroups([groupId]))
      .filter(assignment => assignment.topic === fromTopic);
    for (const item of targets) {
      // Archived assignments follow the rename too; pin the legacy archive
      // time before updatedAt moves (#1298).
      const legacy = legacyArchivedAt(item);
      const pin = legacy ? ', archivedAt = :archivedAt' : '';
      await docClient.send(new UpdateCommand({
        TableName: CLASSROOMS_TABLE,
        Key: { classroomId: item.classroomId },
        UpdateExpression: toTopic === null
          ? `REMOVE topic SET updatedAt = :now${pin}`
          : `SET topic = :to, updatedAt = :now${pin}`,
        ExpressionAttributeValues: {
          ':now': now,
          ...(toTopic === null ? {} : { ':to': toTopic }),
          ...(legacy ? { ':archivedAt': legacy } : {}),
        },
      }));
    }
  };

  if (action === 'add') {
    const name = validateTopicName(body.name);
    if (!topics.includes(name)) {
      if (topics.length >= MAX_TOPICS_PER_CLASS) {
        throw new ValidationError(`A class can have at most ${MAX_TOPICS_PER_CLASS} topics`);
      }
      topics.push(name);
    }
  } else if (action === 'remove') {
    const name = validateTopicName(body.name);
    const index = topics.indexOf(name);
    if (index >= 0) {
      topics.splice(index, 1);
      await cascadeAssignments(name, null);
    }
  } else if (action === 'rename') {
    const from = validateTopicName(body.name);
    const to = validateTopicName(body.to);
    const index = topics.indexOf(from);
    if (index < 0) {
      throw new NotFoundError('Topic not found');
    }
    if (topics.includes(to)) {
      throw new ValidationError('A topic with the new name already exists');
    }
    topics[index] = to;
    await cascadeAssignments(from, to);
  } else {
    throw new ValidationError('action must be "add", "remove", or "rename"');
  }

  const result = await docClient.send(new UpdateCommand({
    TableName: GROUPS_TABLE,
    Key: { groupId },
    UpdateExpression: 'SET topics = :topics, updatedAt = :now',
    ExpressionAttributeValues: { ':topics': topics, ':now': now },
    ReturnValues: 'ALL_NEW',
  }));
  return { statusCode: 200, body: JSON.stringify(mapGroupSummary(result.Attributes || {}, identity)) };
}

/**
 * Duplicate a classroom (lesson) — className/assignmentName/studentCount and
 * the assignment content (pages + starter, S3 objects copied) — into the
 * same or another group, with a fresh join code and no members/submissions.
 * This is how a teacher reuses a lesson for another 組 or the next year.
 */
async function handleDuplicateClassroom(
  identity: TeacherIdentity, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const sourceResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!sourceResult.Item || sourceResult.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  const source = sourceResult.Item;
  if (!(await canManageViaGroup(source, identity))) {
    throw new AuthError('Not authorized to duplicate this classroom');
  }

  // Optional target group (defaults to no group; duplicating keeps things
  // explicit rather than silently inheriting the source group).
  let groupId: string | undefined;
  if (typeof body.groupId === 'string' && body.groupId) {
    await getManageableGroup(identity, body.groupId);
    groupId = body.groupId;
  }

  const className = body.className !== undefined ? validateClassName(body.className) : (source.className as string);
  const assignmentName = body.assignmentName !== undefined
    ? validateClassName(body.assignmentName)
    : (source.assignmentName as string);

  // Fresh unique join code (same retry policy as creation).
  let joinCode = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateJoinCode();
    const existing = await docClient.send(new QueryCommand({
      TableName: CLASSROOMS_TABLE,
      IndexName: 'joinCode-index',
      KeyConditionExpression: 'joinCode = :jc',
      ExpressionAttributeValues: { ':jc': candidate },
      Limit: 1,
    }));
    if (!existing.Items || existing.Items.length === 0) {
      joinCode = candidate;
      break;
    }
  }
  if (!joinCode) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Failed to generate unique join code' }) };
  }

  const newClassroomId = crypto.randomUUID();
  const { assignment, copies } = buildDuplicatedAssignment(
    source.assignment as AssignmentContent | undefined,
    classroomId,
    newClassroomId,
  );

  // Copy assignment objects first so the new record never references
  // missing objects. A failed copy aborts the duplication (502 from S3).
  for (const { from, to } of copies) {
    await s3Client.send(new CopyObjectCommand({
      Bucket: SUBMISSIONS_BUCKET,
      CopySource: `${SUBMISSIONS_BUCKET}/${encodeURIComponent(from)}`,
      Key: to,
    }));
  }

  // Reuse carries the topic along; make sure the target class lists it so
  // the assignment lands in a visible section (cross-class reuse included).
  const topic = typeof source.topic === 'string' && source.topic ? source.topic : undefined;
  const topicToEnsure = topicToEnsureForDuplicate(source, groupId);
  if (topicToEnsure) {
    await ensureGroupTopic(groupId as string, undefined, topicToEnsure);
  }

  const now = new Date().toISOString();
  const ttl = Math.floor(Date.now() / 1000) + CLASSROOM_TTL_SECONDS;
  // Reuse carries the grading criteria along, not the grades (#2422). Written
  // before the assignment so a new assignment never lacks its copied rubric.
  const copiedGrading = gradingForDuplicate(gradingOf(await loadGradingItem(classroomId)), now);
  if (copiedGrading) {
    await docClient.send(new PutCommand({
      TableName: CLASSROOMS_TABLE,
      Item: { classroomId: gradingKeyOf(newClassroomId), ...copiedGrading, ttl },
    }));
  }
  await docClient.send(new PutCommand({
    TableName: CLASSROOMS_TABLE,
    Item: {
      classroomId: newClassroomId,
      teacherSub: identity.sub,
      className,
      assignmentName,
      joinCode,
      studentCount: source.studentCount,
      groupId,
      topic,
      sortDate: now,
      assignment,
      // Reusing a lesson keeps how students start it (#1202).
      ...(startFromPreviousOf(source) ? { startFromPrevious: true } : {}),
      // ...and who may see classmates' work (#1239). 'none' is the default, left unset.
      ...(peerViewOf(source) !== 'none' ? { peerView: peerViewOf(source) } : {}),
      // ...and how big its mesh groups may be (#1255), copied as stored: an
      // unset (pre-#1255, no limit) source stays unset.
      ...(hasStoredMeshGroupLimit(source) ? { meshGroupLimit: source.meshGroupLimit } : {}),
      // ...and its lesson setting (#1597). Progress is per assignment and is not copied.
      ...(lessonSettingOf(source) ? { lesson: lessonSettingOf(source) } : {}),
      // ...and the standard assignment it was made from (#3035).
      ...(standardSourceOf(source) ? { standardSource: standardSourceOf(source) } : {}),
      // 返却していない提出の数 (#1972)。新しい課題は 0 から数える。
      unreturnedCount: 0,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      ttl,
    },
  }));

  return {
    statusCode: 201,
    body: JSON.stringify({
      classroomId: newClassroomId,
      className,
      assignmentName,
      joinCode,
      studentCount: source.studentCount,
      groupId: groupId || null,
      topic: topic || null,
      sortDate: now,
      // 複製・取り込みした課題は今日の授業日 (#3481)。未定は写さない。
      lessonDateUndecided: false,
      hasAssignment: !!assignment,
      hasLesson: lessonSettingOf(source) !== null,
      meshGroupLimit: meshGroupLimitOf(source),
      standardSource: standardSourceOf(source),
      status: 'active',
      createdAt: now,
      expiresAt: new Date(ttl * 1000).toISOString(),
    }),
  };
}

// --- Assignment content handlers ---
// A classroom may carry assignment content: pages of (short text + optional
// image) plus an optional starter project. The teacher edits it; students
// read it after joining so the lesson starts without manual file
// distribution.

/** An assignment page as stored in DynamoDB. */
interface AssignmentPage {
  text: string;
  imageKey?: string;
}

interface AssignmentContent {
  pages?: AssignmentPage[];
  starterKey?: string;
  updatedAt?: string;
}

/**
 * Validate the `pages` array of a set-assignment request. Each page carries a
 * short text and optionally either an existing `imageKey` (kept as-is; must
 * belong to this classroom's assignment prefix) or `newImage` (a MIME type
 * from ASSIGNMENT_IMAGE_CONTENT_TYPES requesting a fresh upload URL).
 */
export function validateAssignmentPages(
  pages: unknown,
  classroomId: string,
): { text: string; imageKey?: string; newImage?: string }[] {
  if (pages === undefined || pages === null) return [];
  if (!Array.isArray(pages)) {
    throw new ValidationError('pages must be an array');
  }
  if (pages.length > MAX_ASSIGNMENT_PAGES) {
    throw new ValidationError(`Assignment may have at most ${MAX_ASSIGNMENT_PAGES} pages`);
  }
  return pages.map((page, i) => {
    if (!page || typeof page !== 'object' || Array.isArray(page)) {
      throw new ValidationError(`pages[${i}] must be an object`);
    }
    const { text, imageKey, newImage } = page as Record<string, unknown>;
    if (typeof text !== 'string') {
      throw new ValidationError(`pages[${i}].text is required`);
    }
    if (text.length > MAX_ASSIGNMENT_PAGE_TEXT_LENGTH) {
      throw new ValidationError(`pages[${i}].text must be ${MAX_ASSIGNMENT_PAGE_TEXT_LENGTH} characters or less`);
    }
    if (imageKey !== undefined && newImage !== undefined) {
      throw new ValidationError(`pages[${i}] cannot have both imageKey and newImage`);
    }
    if (imageKey !== undefined) {
      if (typeof imageKey !== 'string' || !imageKey.startsWith(`${classroomId}/assignment/`)) {
        throw new ValidationError(`pages[${i}].imageKey does not belong to this classroom`);
      }
      return { text, imageKey };
    }
    if (newImage !== undefined) {
      if (typeof newImage !== 'string' || !ASSIGNMENT_IMAGE_CONTENT_TYPES[newImage]) {
        throw new ValidationError(
          `pages[${i}].newImage must be one of: ${Object.keys(ASSIGNMENT_IMAGE_CONTENT_TYPES).join(', ')}`,
        );
      }
      return { text, newImage };
    }
    return { text };
  });
}

/**
 * Validate the optional `startFromPrevious` setting (#1202) of a
 * set-assignment request. undefined means "not sent" (an older client) and
 * keeps the stored value.
 */
export function validateStartFromPrevious(value: unknown): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new ValidationError('startFromPrevious must be a boolean');
  }
  return value;
}

/**
 * The "start from the previous submission" setting of an assignment item
 * (#1202). Stored on the item, not inside `assignment`, so it survives an
 * assignment without pages or starter (a follow-up lesson often has neither).
 */
export function startFromPreviousOf(item: Record<string, unknown> | undefined): boolean {
  return item?.startFromPrevious === true;
}

/** Who may see classmates' submissions of an assignment (#1239). */
export const PEER_VIEW_VALUES = ['none', 'always', 'afterSubmit'] as const;
export type PeerView = typeof PEER_VIEW_VALUES[number];

/**
 * Validate the optional `peerView` setting (#1239) of a set-assignment
 * request. undefined means "not sent" (an older client) and keeps the stored
 * value, the same as `startFromPrevious`.
 */
export function validatePeerView(value: unknown): PeerView | undefined {
  if (value === undefined) return undefined;
  if (!PEER_VIEW_VALUES.includes(value as PeerView)) {
    throw new ValidationError(`peerView must be one of: ${PEER_VIEW_VALUES.join(', ')}`);
  }
  return value as PeerView;
}

/** The peer view setting of an assignment item; items saved before #1239 are 'none'. */
export function peerViewOf(item: Record<string, unknown> | undefined): PeerView {
  const value = item?.peerView;
  return PEER_VIEW_VALUES.includes(value as PeerView) ? value as PeerView : 'none';
}

/**
 * Size cap of a mesh group made by seat number (#1255): 6 caps a group at six
 * students and 0 means "no limit". Only these two values are accepted for now;
 * widening the set later stays backward compatible, narrowing it would not.
 *
 * Every newly created assignment stores 6 explicitly. An item without the
 * field (saved before #1255) has no limit, so existing lessons keep working
 * the way mesh worked before the cap existed.
 */
export const DEFAULT_MESH_GROUP_LIMIT = 6;
export const MESH_GROUP_NO_LIMIT = 0;
export const MESH_GROUP_LIMIT_VALUES = [DEFAULT_MESH_GROUP_LIMIT, MESH_GROUP_NO_LIMIT] as const;

/**
 * Validate the optional `meshGroupLimit` (#1255) of a create/update request.
 * undefined means "not sent" (an older client): create stores the default,
 * update keeps the stored value.
 */
export function validateMeshGroupLimit(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (!MESH_GROUP_LIMIT_VALUES.includes(value as typeof MESH_GROUP_LIMIT_VALUES[number])) {
    throw new ValidationError(`meshGroupLimit must be one of: ${MESH_GROUP_LIMIT_VALUES.join(', ')} (0 = no limit)`);
  }
  return value as number;
}

/** Whether an item stores a valid mesh group limit (items saved before #1255 do not). */
function hasStoredMeshGroupLimit(item: Record<string, unknown> | undefined): boolean {
  return MESH_GROUP_LIMIT_VALUES.includes(item?.meshGroupLimit as typeof MESH_GROUP_LIMIT_VALUES[number]);
}

/**
 * The mesh group limit of an assignment item as the API returns it: the stored
 * value, or 0 ("no limit") for items saved before #1255. Responses therefore
 * always carry 6 or 0 and clients never interpret a missing field.
 */
export function meshGroupLimitOf(item: Record<string, unknown> | undefined): number {
  return hasStoredMeshGroupLimit(item) ? item!.meshGroupLimit as number : MESH_GROUP_NO_LIMIT;
}

/** Whether a classroom item carries assignment content (pages or a starter). */
export function hasAssignmentContent(item: Record<string, unknown> | undefined): boolean {
  if (!item) return false;
  const assignment = item.assignment as AssignmentContent | undefined;
  if (!assignment) return false;
  return (Array.isArray(assignment.pages) && assignment.pages.length > 0) || !!assignment.starterKey;
}

async function handleSetAssignment(
  identity: TeacherIdentity, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroomResult.Item || classroomResult.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  if (!(await canManageViaGroup(classroomResult.Item, identity))) {
    throw new AuthError('Not authorized to edit this classroom');
  }

  const pagesInput = validateAssignmentPages(body.pages, classroomId);
  const startFromPreviousInput = validateStartFromPrevious(body.startFromPrevious);
  const peerViewInput = validatePeerView(body.peerView);
  const lessonInput = validateLessonSetting(body.lesson);
  const standardSourceInput = validateStandardSource(body.standardSource);
  const keepStarter = body.keepStarter === true;
  const newStarter = body.newStarter === true;
  if (keepStarter && newStarter) {
    throw new ValidationError('keepStarter and newStarter are mutually exclusive');
  }

  const existing = (classroomResult.Item.assignment || {}) as AssignmentContent;

  let starterKey: string | undefined;
  let starterUploadUrl: string | null = null;
  if (newStarter) {
    // Fresh key per upload so an edited starter never fights browser caches
    // and a failed upload never corrupts the previous one.
    starterKey = `${classroomId}/assignment/starter-${crypto.randomUUID()}.sb3`;
    starterUploadUrl = await getSignedUrl(
      s3Client,
      new PutObjectCommand({
        Bucket: SUBMISSIONS_BUCKET,
        Key: starterKey,
        ContentType: 'application/octet-stream',
      }),
      { expiresIn: PRESIGNED_URL_UPLOAD_EXPIRY },
    );
  } else if (keepStarter) {
    if (!existing.starterKey) {
      throw new ValidationError('No existing starter project to keep');
    }
    starterKey = existing.starterKey;
  }

  const pages: AssignmentPage[] = [];
  const imageUploadUrls: (string | null)[] = [];
  for (const page of pagesInput) {
    if (page.newImage) {
      const ext = ASSIGNMENT_IMAGE_CONTENT_TYPES[page.newImage];
      const imageKey = `${classroomId}/assignment/image-${crypto.randomUUID()}.${ext}`;
      const url = await getSignedUrl(
        s3Client,
        new PutObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: imageKey, ContentType: page.newImage }),
        { expiresIn: PRESIGNED_URL_UPLOAD_EXPIRY },
      );
      pages.push({ text: page.text, imageKey });
      imageUploadUrls.push(url);
    } else {
      pages.push(page.imageKey ? { text: page.text, imageKey: page.imageKey } : { text: page.text });
      imageUploadUrls.push(null);
    }
  }

  // Best-effort cleanup of replaced objects (same pattern as re-submission):
  // previously stored assignment objects no longer referenced get deleted.
  const keptKeys = new Set<string>([
    ...pages.map(p => p.imageKey).filter((k): k is string => !!k),
    ...(starterKey ? [starterKey] : []),
  ]);
  const orphanedKeys = [
    ...(existing.pages || []).map(p => p.imageKey).filter((k): k is string => !!k),
    ...(existing.starterKey ? [existing.starterKey] : []),
  ].filter(key => !keptKeys.has(key));
  if (orphanedKeys.length > 0) {
    await Promise.allSettled(
      orphanedKeys.map(key => s3Client.send(new DeleteObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: key }))),
    );
  }

  const now = new Date().toISOString();
  // Only written when the client sent it, so an older client keeps the value.
  const setStartFromPrevious = startFromPreviousInput === undefined ? '' : ', startFromPrevious = :sfp';
  const startFromPreviousValues = startFromPreviousInput === undefined ? {} : { ':sfp': startFromPreviousInput };
  const startFromPrevious = startFromPreviousInput ?? startFromPreviousOf(classroomResult.Item);
  const setPeerView = peerViewInput === undefined ? '' : ', peerView = :pv';
  const peerViewValues = peerViewInput === undefined ? {} : { ':pv': peerViewInput };
  const peerView = peerViewInput ?? peerViewOf(classroomResult.Item);
  // The lesson setting (#1597) follows the same rule: undefined keeps it, null removes it.
  const setLesson = lessonInput ? ', lesson = :lesson' : '';
  const lessonValues = lessonInput ? { ':lesson': lessonInput } : {};
  const removeLesson = lessonInput === null ? ['lesson'] : [];
  const lesson = lessonInput === undefined ? lessonSettingOf(classroomResult.Item) : lessonInput;
  // The standard assignment it was made from (#3035): the same rule as lesson.
  const setStandardSource = standardSourceInput ? ', standardSource = :ss' : '';
  const standardSourceValues = standardSourceInput ? { ':ss': standardSourceInput } : {};
  const removeStandardSource = standardSourceInput === null ? ['standardSource'] : [];
  const standardSource = standardSourceInput === undefined
    ? standardSourceOf(classroomResult.Item)
    : standardSourceInput;
  const removes = [...removeLesson, ...removeStandardSource];
  const setSettings = `${setStartFromPrevious}${setPeerView}${setLesson}${setStandardSource}`;
  const settingValues = { ...startFromPreviousValues, ...peerViewValues, ...lessonValues, ...standardSourceValues };
  if (pages.length === 0 && !starterKey) {
    // An empty request clears the assignment content (the settings stay).
    await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId },
      UpdateExpression:
        `REMOVE ${['assignment', ...removes].join(', ')} SET updatedAt = :now${setSettings}`,
      ExpressionAttributeValues: { ':now': now, ...settingValues },
    }));
    return {
      statusCode: 200,
      body: JSON.stringify({ assignment: null, startFromPrevious, peerView, lesson, standardSource }),
    };
  }

  await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
    UpdateExpression: `SET assignment = :assignment, updatedAt = :now${setSettings}` +
      (removes.length ? ` REMOVE ${removes.join(', ')}` : ''),
    ExpressionAttributeValues: {
      ':assignment': { pages, starterKey, updatedAt: now },
      ':now': now,
      ...settingValues,
    },
  }));

  return {
    statusCode: 200,
    body: JSON.stringify({
      assignment: { pages, starterKey: starterKey || null, updatedAt: now },
      startFromPrevious,
      peerView,
      lesson,
      standardSource,
      imageUploadUrls,
      starterUploadUrl,
    }),
  };
}

/**
 * Update only `lesson.scoring` of an assignment (#1783).
 *
 * PUT /assignment rewrites the whole content (pages without `pages` are
 * cleared, unreferenced images / starter are deleted), so saving points from
 * the grading screen had to send back pages it had read moments earlier — a
 * stale imageKey there deletes an image replaced in between. This route writes
 * `lesson.scoring` (and `updatedAt`) and nothing else: no S3 cleanup, no
 * pages / starter / other lesson fields. Same authorization as PUT /assignment.
 */
async function handleSetLessonScoring(
  identity: TeacherIdentity, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const scoring = validateLessonScoringUpdate(body);
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroomResult.Item || classroomResult.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  if (!(await canManageViaGroup(classroomResult.Item, identity))) {
    throw new AuthError('Not authorized to edit this classroom');
  }
  if (!lessonSettingOf(classroomResult.Item)) {
    throw new ValidationError('This assignment has no lesson');
  }

  let updated: Record<string, unknown> | undefined;
  try {
    const result = await docClient.send(new UpdateCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId },
      UpdateExpression: 'SET lesson.scoring = :scoring, updatedAt = :now',
      // The lesson may have been removed (or the assignment archived) after the
      // read: never write into a missing map nor revive an archived assignment.
      ConditionExpression: 'attribute_exists(lesson.courseId) AND #status = :active',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':scoring': scoring, ':now': new Date().toISOString(), ':active': 'active' },
      ReturnValues: 'ALL_NEW',
    }));
    updated = result.Attributes;
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') {
      throw new ValidationError('This assignment has no lesson');
    }
    throw err;
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ lesson: lessonSettingOf(updated) }),
  };
}

/**
 * Read the assignment content with download URLs. Dual-auth: students use
 * their opaque session token (UUID — no dots) and may only read their own
 * classroom's assignment; teachers use a JWT ID token (contains dots) and
 * must pass canManageClassroom. The DEV_BYPASS_TOKEN is opaque too, so it is
 * routed to the teacher path explicitly.
 */
async function handleGetAssignment(rawToken: string, classroomId: string): Promise<APIGatewayProxyStructuredResultV2> {
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroomResult.Item || classroomResult.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }

  const isTeacher = isTeacherToken(rawToken);
  if (isTeacher) {
    const identity = await verifyTeacherIdToken(rawToken);
    if (!(await canManageViaGroup(classroomResult.Item, identity))) {
      throw new AuthError('Not authorized to view this classroom');
    }
  } else {
    const session = await verifySessionToken(rawToken);
    if (session.classroomId !== classroomId) {
      throw new AuthError('Session does not match this classroom');
    }
  }

  const assignment = classroomResult.Item.assignment as AssignmentContent | undefined;
  const startFromPrevious = startFromPreviousOf(classroomResult.Item);
  const peerView = peerViewOf(classroomResult.Item);
  const lesson = lessonSettingOf(classroomResult.Item);
  // The standard assignment it was made from (#3035) is for the teacher's screen
  // only (teacher notes and the new-version notice), so students do not get it.
  const teacherFields = isTeacher ? { standardSource: standardSourceOf(classroomResult.Item) } : {};
  if (!hasAssignmentContent(classroomResult.Item)) {
    return {
      statusCode: 200,
      body: JSON.stringify({ assignment: null, startFromPrevious, peerView, lesson, ...teacherFields }),
    };
  }

  // imageKey is echoed back so the teacher editor can round-trip unchanged
  // pages ({imageKey} instead of re-uploading) on the next PUT.
  const pages = await Promise.all((assignment?.pages || []).map(async page => {
    let imageUrl: string | null = null;
    if (page.imageKey) {
      imageUrl = await getSignedUrl(
        s3Client,
        new GetObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: page.imageKey }),
        { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
      );
    }
    return { text: page.text, imageKey: page.imageKey || null, imageUrl };
  }));

  let starterUrl: string | null = null;
  if (assignment?.starterKey) {
    starterUrl = await getSignedUrl(
      s3Client,
      new GetObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: assignment.starterKey }),
      { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
    );
  }

  return {
    statusCode: 200,
    body: JSON.stringify({
      assignment: {
        pages,
        starterKey: assignment?.starterKey || null,
        starterUrl,
        updatedAt: assignment?.updatedAt || null,
      },
      startFromPrevious,
      peerView,
      lesson,
      ...teacherFields,
    }),
  };
}

// --- Lesson progress handlers (#1597 / EPIC #1592) ---
// One record per seat × assignment in ClassroomLessonProgress (PK classroomId,
// SK memberId). The student sends the whole record for its seat at once (on
// "done" and when opening a challenge / the class screen — D8), and the server
// merges it: challenges outside the assignment are dropped, a completion never
// disappears and its time never moves. The record's ttl is copied from the
// assignment so it expires, is archived and is snapshotted together with it.

const lessonProgressAttempts = new Map<string, { count: number; windowStart: number }>();

/** Per-seat in-memory limiter (same best-effort pattern as the join limiter). */
function checkLessonProgressRateLimit(key: string): void {
  const now = Math.floor(Date.now() / 1000);
  const entry = lessonProgressAttempts.get(key);
  if (entry && (now - entry.windowStart) < LESSON_PROGRESS_RATE_LIMIT_WINDOW_SECONDS) {
    if (entry.count >= LESSON_PROGRESS_RATE_LIMIT_MAX) {
      throw new ValidationError('Too many lesson progress updates. Please try again later.');
    }
    entry.count++;
  } else {
    lessonProgressAttempts.set(key, { count: 1, windowStart: now });
  }
  if (lessonProgressAttempts.size > 5000) {
    for (const [k, e] of lessonProgressAttempts) {
      if ((now - e.windowStart) >= LESSON_PROGRESS_RATE_LIMIT_WINDOW_SECONDS) {
        lessonProgressAttempts.delete(k);
      }
    }
  }
}

/**
 * Whether a progress row belongs to the student now in the seat. Rows store
 * the occupant's membership joinedAt; rows without it are treated as the
 * occupant's (none exist outside tests, but never hide data on a missing field).
 */
function isSameOccupant(row: Record<string, unknown>, joinedAt: string): boolean {
  return typeof row.occupantJoinedAt !== 'string' || row.occupantJoinedAt === joinedAt;
}

/** The response / list shape of one progress record. */
function mapLessonProgress(item: Record<string, unknown> | undefined, memberId: string) {
  return {
    memberId,
    seatNumber: seatNumberOfMemberId(memberId),
    challenges: (item?.challenges as LessonProgress['challenges']) || {},
    current: (item?.current as LessonProgress['current']) || null,
    // Rows written before readiness existed have none: null, like a removed one.
    readiness: (item?.readiness as LessonProgress['readiness']) || null,
    updatedAt: (item?.updatedAt as string) || null,
  };
}

async function handleUpsertLessonProgress(
  classroomId: string, memberId: string, occupantJoinedAt: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  checkLessonProgressRateLimit(`${classroomId}#${memberId}`);
  const input = validateLessonProgressInput(body, Date.now());

  const nowSec = Math.floor(Date.now() / 1000);
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  const classroom = classroomResult.Item;
  // Same lockout as submissions: memberships survive an archive, the status does not.
  if (!classroom || classroom.status !== 'active' || isTtlExpired(classroom, nowSec)) {
    throw new NotFoundError('This classroom is no longer active');
  }
  const lesson = lessonSettingOf(classroom);
  if (!lesson) {
    throw new ValidationError('This assignment has no lesson');
  }

  for (let attempt = 1; ; attempt++) {
    const existingResult = await docClient.send(new GetCommand({
      TableName: LESSON_PROGRESS_TABLE,
      Key: { classroomId, memberId },
      ConsistentRead: true,
    }));
    const existing = existingResult.Item;
    // A row written by an earlier occupant of this seat (kick / leave, then
    // someone else joined) is not this student's: start afresh instead of merging.
    const ownRow = existing && isSameOccupant(existing, occupantJoinedAt) ? existing : undefined;
    const stored = ownRow ? mapLessonProgress(ownRow, memberId) : null;
    const { progress, changed } = mergeLessonProgress(
      stored ? { challenges: stored.challenges, current: stored.current, readiness: stored.readiness } : null,
      input,
      lesson.challengeIds,
    );
    if (!changed) {
      // Nothing new (e.g. the class screen re-sending what it already sent): skip the write (D8).
      return { statusCode: 200, body: JSON.stringify(mapLessonProgress(ownRow, memberId)) };
    }
    const now = new Date().toISOString();
    const prevVersion = typeof existing?.version === 'number' ? existing.version : 0;
    const item = {
      classroomId,
      memberId,
      challenges: progress.challenges,
      current: progress.current,
      // Omit the attribute when there is no readiness result (old clients never send one).
      ...(progress.readiness ? { readiness: progress.readiness } : {}),
      version: prevVersion + 1,
      occupantJoinedAt,
      updatedAt: now,
      // Expire with the assignment (TTL copied), like the other per-assignment rows.
      ...(typeof classroom.ttl === 'number' ? { ttl: classroom.ttl } : {}),
    };
    try {
      await docClient.send(new PutCommand({
        TableName: LESSON_PROGRESS_TABLE,
        Item: item,
        // Optimistic lock: two tabs of the same seat must not drop each other's completions.
        ...(existing
          ? { ConditionExpression: 'version = :prev', ExpressionAttributeValues: { ':prev': prevVersion } }
          : { ConditionExpression: 'attribute_not_exists(memberId)' }),
      }));
      return { statusCode: 200, body: JSON.stringify(mapLessonProgress(item, memberId)) };
    } catch (err: unknown) {
      const conflict = (err as { name?: string })?.name === 'ConditionalCheckFailedException';
      if (!conflict) throw err;
      if (attempt >= LESSON_PROGRESS_MAX_ATTEMPTS) {
        throw new ConflictError('Lesson progress was updated concurrently. Please retry.');
      }
    }
  }
}

async function handleListLessonProgress(
  identity: TeacherIdentity, classroomId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroomResult.Item || !(await canManageViaGroup(classroomResult.Item, identity))) {
    throw new AuthError('Not authorized to view lesson progress');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const items = await queryAll({
    TableName: LESSON_PROGRESS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    ExpressionAttributeValues: { ':cid': classroomId },
  });
  // Hide a row when someone else sits in that seat now (their own row replaces
  // it on their first send). A seat left empty or kicked keeps showing the
  // last occupant's progress — kick / leave never deletes it.
  const members = await queryAll({
    TableName: MEMBERSHIPS_TABLE,
    KeyConditionExpression: 'classroomId = :cid',
    ExpressionAttributeValues: { ':cid': classroomId },
  });
  const occupantBySeat = new Map<string, string>();
  for (const m of members) {
    if (m.kicked !== true && typeof m.memberId === 'string' && !isTtlExpired(m, nowSec)) {
      occupantBySeat.set(m.memberId, typeof m.joinedAt === 'string' ? m.joinedAt : '');
    }
  }
  const progress = items
    .filter(item => !isTtlExpired(item, nowSec))
    .filter(item => {
      const occupant = occupantBySeat.get(item.memberId as string);
      return occupant === undefined || isSameOccupant(item, occupant);
    })
    .map(item => mapLessonProgress(item, item.memberId as string))
    .sort((a, b) => a.seatNumber - b.seatNumber);

  return {
    statusCode: 200,
    body: JSON.stringify({ lesson: lessonSettingOf(classroomResult.Item), progress }),
  };
}

// --- AI evaluation handlers ---
// Grade proposals / positive comment drafts from static-analysis results.
// The AI is a proposal engine, never the grader: every result carries a
// reason quoting machine signals, an explicit needsReview flag, and the
// teacher confirms everything in the UI before anything is recorded.

interface EvalSubmission {
  seatNumber: number;
  signals: Record<string, unknown>;
  pseudocode: string;
}

interface EvalRubricAxis {
  name: string;
  description: string;
}

interface EvalSample {
  seatNumber: number;
  grade: string;
  reason?: string;
}

/** A S/A/B/C criterion sentence written by the teacher (or proposed by the AI) (#2422). */
interface EvalRubricLevel {
  grade: string;
  text: string;
}

/**
 * A teacher-graded reference work (#2422): the grade, why, which group of
 * same-shaped works it stands for, and the work itself as pseudocode.
 */
interface EvalExample {
  seatNumber: number;
  grade: string;
  reason: string;
  group: string;
  code: string;
}

/** A group of same-shaped works for the fairness check (#2422). */
interface EvalGroup {
  name: string;
  seatNumbers: number[];
  submissions: EvalSubmission[];
}

export const EVAL_MODES = ['grade', 'comment', 'describe', 'rubric', 'fairness'] as const;
export type EvalMode = typeof EVAL_MODES[number];

interface EvaluateRequest {
  mode: EvalMode;
  assignmentName: string;
  assignmentText: string;
  rubricAxes: EvalRubricAxis[];
  strictness: 'lenient' | 'standard' | 'strict';
  samples: EvalSample[];
  submissions: EvalSubmission[];
  // #2422 — all optional; empty means "not sent" (an older client).
  starterPseudocode: string;
  rubricLevels: EvalRubricLevel[];
  examples: EvalExample[];
  groups: EvalGroup[];
}

// Size caps of the rubric-aware inputs (#2422). They match the stored
// grading (GRADING_*), so whatever the grading screen saved can be sent back.
const EVAL_MAX_EXAMPLES = 20;
const EVAL_MAX_REASON_LENGTH = 300;
const EVAL_MAX_LEVEL_TEXT_LENGTH = 500;
const EVAL_MAX_GROUP_NAME_LENGTH = 80;
const EVAL_MAX_GROUPS = 20;
const EVAL_MAX_GROUP_SEATS = 200;
// The fairness check reads a few works per group; capped in total so one call
// stays well inside the 25 s budget.
const EVAL_MAX_FAIRNESS_SUBMISSIONS = 20;
const EVAL_MAX_DESCRIPTION_LENGTH = 1000;
const EVAL_MAX_CHECKS = 10;
const EVAL_MAX_CHECK_QUESTION_LENGTH = 300;
const EVAL_MAX_CHECK_OPTIONS = 5;
const EVAL_MAX_CHECK_OPTION_LENGTH = 100;

/** Cut a long work / starter to the pseudocode cap with a visible marker. */
function truncatePseudocode(value: unknown): string {
  const text = typeof value === 'string' ? value : '';
  return text.length > EVAL_MAX_PSEUDOCODE_LENGTH
    ? `${text.slice(0, EVAL_MAX_PSEUDOCODE_LENGTH)}\n…(以降省略)`
    : text;
}

function validateEvalSubmissions(raw: unknown, label: string, max: number, min: number): EvalSubmission[] {
  const list = Array.isArray(raw) ? raw : [];
  if (list.length < min || list.length > max) {
    throw new ValidationError(`${label} must have ${min} to ${max} entries`);
  }
  return list.map((submission, i) => {
    const s = submission as Record<string, unknown>;
    const seatNumber = typeof s?.seatNumber === 'number' ? s.seatNumber : NaN;
    if (isNaN(seatNumber)) throw new ValidationError(`${label}[${i}].seatNumber is required`);
    const signals =
      s.signals && typeof s.signals === 'object' && !Array.isArray(s.signals)
        ? (s.signals as Record<string, unknown>)
        : {};
    return { seatNumber, signals, pseudocode: truncatePseudocode(s.pseudocode) };
  });
}

function validateEvalRubricLevels(raw: unknown): EvalRubricLevel[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ValidationError('rubricLevels must be an array');
  if (raw.length > EVAL_GRADES.length) {
    throw new ValidationError(`rubricLevels must have at most ${EVAL_GRADES.length} entries`);
  }
  const seen = new Set<string>();
  return raw.map((level, i) => {
    const l = level as Record<string, unknown>;
    if (typeof l?.grade !== 'string' || !EVAL_GRADES.includes(l.grade)) {
      throw new ValidationError(`rubricLevels[${i}].grade must be one of ${EVAL_GRADES.join('/')}`);
    }
    if (seen.has(l.grade)) throw new ValidationError(`rubricLevels[${i}].grade is duplicated`);
    seen.add(l.grade);
    return {
      grade: l.grade,
      text: typeof l.text === 'string' ? l.text.slice(0, EVAL_MAX_LEVEL_TEXT_LENGTH) : '',
    };
  });
}

function validateEvalExamples(raw: unknown): EvalExample[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ValidationError('examples must be an array');
  if (raw.length > EVAL_MAX_EXAMPLES) {
    throw new ValidationError(`examples must have at most ${EVAL_MAX_EXAMPLES} entries`);
  }
  return raw.map((example, i) => {
    const e = example as Record<string, unknown>;
    const seatNumber = typeof e?.seatNumber === 'number' ? e.seatNumber : NaN;
    if (isNaN(seatNumber)) throw new ValidationError(`examples[${i}].seatNumber is required`);
    if (typeof e.grade !== 'string' || !EVAL_GRADES.includes(e.grade)) {
      throw new ValidationError(`examples[${i}].grade must be one of ${EVAL_GRADES.join('/')}`);
    }
    return {
      seatNumber,
      grade: e.grade,
      reason: typeof e.reason === 'string' ? e.reason.slice(0, EVAL_MAX_REASON_LENGTH) : '',
      group: typeof e.group === 'string' ? e.group.slice(0, EVAL_MAX_GROUP_NAME_LENGTH) : '',
      code: truncatePseudocode(e.code),
    };
  });
}

function validateEvalGroups(raw: unknown): EvalGroup[] {
  const list = Array.isArray(raw) ? raw : [];
  if (list.length < 1 || list.length > EVAL_MAX_GROUPS) {
    throw new ValidationError(`groups must have 1 to ${EVAL_MAX_GROUPS} entries`);
  }
  let total = 0;
  const groups = list.map((group, i) => {
    const g = group as Record<string, unknown>;
    if (!g || typeof g !== 'object' || Array.isArray(g)) {
      throw new ValidationError(`groups[${i}] must be an object`);
    }
    const rawSeats = Array.isArray(g.seatNumbers) ? g.seatNumbers : [];
    if (rawSeats.length > EVAL_MAX_GROUP_SEATS) {
      throw new ValidationError(`groups[${i}].seatNumbers must have at most ${EVAL_MAX_GROUP_SEATS} entries`);
    }
    const seatNumbers = rawSeats.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    const submissions = validateEvalSubmissions(
      g.submissions, `groups[${i}].submissions`, EVAL_MAX_FAIRNESS_SUBMISSIONS, 0,
    );
    total += submissions.length;
    return {
      name: typeof g.name === 'string' ? g.name.slice(0, EVAL_MAX_GROUP_NAME_LENGTH) : '',
      seatNumbers,
      submissions,
    };
  });
  if (total > EVAL_MAX_FAIRNESS_SUBMISSIONS) {
    throw new ValidationError(`groups may carry at most ${EVAL_MAX_FAIRNESS_SUBMISSIONS} submissions in total`);
  }
  return groups;
}

/**
 * Validate + normalize an evaluate request body. Exported for unit tests.
 *
 * Modes (#2422 added the last three):
 * - grade: S/A/B/C proposals. Optional starterPseudocode / rubricLevels /
 *   examples; rubricAxes (1-6) are required unless rubricLevels are sent.
 * - comment: positive comment drafts.
 * - describe: a draft of the assignment description from the starter and a
 *   few submissions. With a starter, the submissions may be empty (#2515):
 *   the draft is then the student-facing text of the assignment page.
 * - rubric: S/A/B/C criterion sentences from teacher-graded examples.
 * - fairness: questions about grades that look inconsistent between the
 *   examples and the other works of each group.
 */
export function validateEvaluateRequest(body: Record<string, unknown>): EvaluateRequest {
  const mode = EVAL_MODES.includes(body.mode as EvalMode) ? body.mode as EvalMode : null;
  if (!mode) throw new ValidationError(`mode must be one of: ${EVAL_MODES.map(m => `"${m}"`).join(', ')}`);

  const assignmentName = typeof body.assignmentName === 'string' ? body.assignmentName.slice(0, 100) : '';
  const assignmentText = typeof body.assignmentText === 'string' ? body.assignmentText.slice(0, 3000) : '';
  const starterPseudocode = truncatePseudocode(body.starterPseudocode);
  const rubricLevels = validateEvalRubricLevels(body.rubricLevels);
  const examples = validateEvalExamples(body.examples);

  const rawAxes = Array.isArray(body.rubricAxes) ? body.rubricAxes : [];
  // With S/A/B/C criterion sentences the axes become optional (#2422).
  const minAxes = mode === 'grade' && rubricLevels.length === 0 ? 1 : 0;
  if (mode === 'grade' && (rawAxes.length < minAxes || rawAxes.length > 6)) {
    throw new ValidationError(minAxes ? 'rubricAxes must have 1 to 6 entries' : 'rubricAxes must have at most 6 entries');
  }
  const rubricAxes: EvalRubricAxis[] = rawAxes.slice(0, 6).map((axis, i) => {
    const a = axis as Record<string, unknown>;
    if (typeof a?.name !== 'string' || a.name.trim().length === 0) {
      throw new ValidationError(`rubricAxes[${i}].name is required`);
    }
    return {
      name: String(a.name).slice(0, 50),
      description: typeof a.description === 'string' ? a.description.slice(0, 300) : '',
    };
  });

  const strictness =
    body.strictness === 'lenient' || body.strictness === 'strict' ? body.strictness : 'standard';

  const rawSamples = Array.isArray(body.samples) ? body.samples : [];
  if (rawSamples.length > 5) throw new ValidationError('samples must have at most 5 entries');
  const samples: EvalSample[] = rawSamples.map((sample, i) => {
    const s = sample as Record<string, unknown>;
    const seatNumber = typeof s?.seatNumber === 'number' ? s.seatNumber : NaN;
    if (isNaN(seatNumber)) throw new ValidationError(`samples[${i}].seatNumber is required`);
    if (typeof s.grade !== 'string' || !EVAL_GRADES.includes(s.grade)) {
      throw new ValidationError(`samples[${i}].grade must be one of ${EVAL_GRADES.join('/')}`);
    }
    return {
      seatNumber,
      grade: s.grade,
      reason: typeof s.reason === 'string' ? s.reason.slice(0, 200) : undefined,
    };
  });

  // rubric and fairness read examples instead of a submissions chunk.
  let submissions: EvalSubmission[] = [];
  let groups: EvalGroup[] = [];
  if (mode === 'grade' || mode === 'comment' || mode === 'describe') {
    // describe may come from the assignment's 説明 tab before any work is
    // submitted: the starter alone is then enough (#2515). A blank starter
    // gives the model nothing to read, so it counts as no starter.
    const minSubmissions = mode === 'describe' && starterPseudocode.trim() !== '' ? 0 : 1;
    submissions = validateEvalSubmissions(body.submissions, 'submissions', EVAL_MAX_SUBMISSIONS, minSubmissions);
  }
  if (mode === 'rubric' || mode === 'fairness') {
    if (examples.length < 1) throw new ValidationError(`examples must have 1 to ${EVAL_MAX_EXAMPLES} entries`);
  }
  if (mode === 'fairness') groups = validateEvalGroups(body.groups);

  return {
    mode, assignmentName, assignmentText, rubricAxes, strictness, samples, submissions,
    starterPseudocode, rubricLevels, examples, groups,
  };
}

function gradeOrder(grade: string): number {
  return EVAL_GRADES.indexOf(grade);
}

/** The S/A/B/C criterion lines (S first). */
function rubricLevelLines(levels: EvalRubricLevel[]): string[] {
  return [...levels]
    .sort((a, b) => gradeOrder(a.grade) - gradeOrder(b.grade))
    .map(level => `- ${level.grade}: ${level.text}`);
}

/**
 * Teacher-graded examples with their reasons and works.
 *
 * Examples are numbered by their order (正解の例1, 2, …), not by seat: a
 * rubric copied from another class carries that class's seat numbers, and
 * the AI would otherwise cite them as if they were this class's students.
 */
function exampleLines(examples: EvalExample[]): string[] {
  const lines: string[] = [];
  for (const [index, example] of examples.entries()) {
    lines.push(`--- 正解の例${index + 1}: ${example.grade}${example.group ? `（まとまり「${example.group}」）` : ''} ---`);
    lines.push(`理由: ${example.reason || '(理由なし)'}`);
    lines.push('擬似コード:');
    lines.push(example.code || '(空)');
    lines.push('');
  }
  return lines;
}

/** How the AI may refer to the examples in its reasons and questions. */
const EXAMPLE_REFERENCE_RULE =
  '- reason や質問の文で正解の例に触れるときは「正解の例1」のように例の番号で呼び、出席番号では呼ばないでください（例は別のクラスの作品のことがあります）。';

function submissionLines(submissions: EvalSubmission[]): string[] {
  const lines: string[] = [];
  for (const submission of submissions) {
    lines.push(`--- 出席番号${submission.seatNumber} ---`);
    lines.push(`機械シグナル: ${JSON.stringify(submission.signals)}`);
    lines.push('擬似コード:');
    lines.push(submission.pseudocode || '(提出なし/空)');
    lines.push('');
  }
  return lines;
}

function starterLines(starterPseudocode: string): string[] {
  return starterPseudocode
    ? ['スターター（先生が配った最初のプロジェクト）の擬似コード:', starterPseudocode, '']
    : [];
}

/**
 * Build the Anthropic system + user prompts. Pure — exported for unit tests.
 *
 * Material shared by every chunk of one run (starter, criteria, examples)
 * goes into the system prompt, which carries cache_control: the chunked
 * calls of one class then read it from the prompt cache.
 */
export function buildEvaluationPrompt(request: EvaluateRequest): { system: string; user: string } {
  const strictnessLabel = {
    lenient: 'やや甘め（迷ったら上の評価に寄せる）',
    standard: '標準',
    strict: 'やや厳しめ（迷ったら下の評価に寄せる）',
  }[request.strictness];

  const commonHeader = [
    'あなたは日本の中学校技術科の先生を支援する採点補助AIです。',
    '提出された Scratch/スモウルビー作品の静的解析結果（機械シグナルと、全スクリプトを日本語テキスト化した擬似コード）を読み取ります。',
    '◆ の付いたスクリプトはイベントに接続されていて実行されます。◇ は接続されておらず実行されません（この区別は重要です）。',
    '',
  ];
  const starterRule = request.starterPseudocode
    ? ['- 生徒はスターターから始めています。スターターにもともとあった部分は評価せず、生徒が足したところ・変えたところを見てください。']
    : [];
  const assignmentLines = [
    `課題名: ${request.assignmentName || '(未設定)'}`,
    request.assignmentText ? `課題の内容:\n${request.assignmentText}` : '',
    '',
  ];

  let system: string[];
  const user: string[] = [];
  if (request.mode === 'grade') {
    const rubricAware = request.starterPseudocode !== '' || request.rubricLevels.length > 0 || request.examples.length > 0;
    system = [
      ...commonHeader,
      request.rubricLevels.length > 0
        ? '先生が決めた S / A / B / C の基準に照らして、各生徒の評価案（S / A / B / C の4段階）を作ります。'
        : '先生が設定した評価軸に照らして、各生徒の評価案（S / A / B / C の4段階）を作ります。',
      '',
      '原則:',
      '- 評価はあくまで「提案」です。最終判断は先生が行います。',
      '- reason は100文字以内の日本語で、必ず機械シグナルまたは擬似コードの具体的な事実を引用してください。',
      '- 判断に迷う場合、シグナルと擬似コードが矛盾する場合、作品が課題と無関係に見える場合は needsReview を true にしてください。',
      ...starterRule,
      ...(rubricAware
        ? ['- 同じ形の作品（足した・変えたところが同じ作品）には同じ評価を付けてください。正解の例と同じ形なら、その例と同じ評価にしてください。']
        : []),
      ...(request.examples.length > 0 ? [EXAMPLE_REFERENCE_RULE] : []),
      `- 評価の厳しさ: ${strictnessLabel}`,
      '',
    ];
    if (request.rubricAxes.length > 0) {
      system.push('評価軸:');
      system.push(...request.rubricAxes.map((axis, i) => `${i + 1}. ${axis.name}${axis.description ? ` — ${axis.description}` : ''}`));
      system.push('');
    }
    if (request.rubricLevels.length > 0) {
      system.push('評価の基準:', ...rubricLevelLines(request.rubricLevels), '');
    }
    system.push(...starterLines(request.starterPseudocode));
    if (request.examples.length > 0) {
      system.push('先生が評価した正解の例（この基準と厳しさに合わせること）:', ...exampleLines(request.examples));
    }
    system.push(
      '出力は次の JSON のみ（説明文・コードフェンス禁止）:',
      '{"results":[{"seatNumber":1,"grade":"A","reason":"…","needsReview":false}]}',
    );
  } else if (request.mode === 'comment') {
    system = [
      ...commonHeader,
      '各生徒に返す「ポジティブな返却コメント」の下書きを作ります。次の授業へのモチベーションにつなげるのが目的です。',
      '',
      '原則:',
      '- 読み手は中学生です。やさしい言葉で、45〜120文字。',
      '- 必ずその生徒の作品の具体的な良い点（擬似コードから読み取れる工夫）を1つ挙げて褒めてください。',
      '- 次にやってみたくなる一言を添えてください。評点・順位・他の生徒との比較は書かないでください。',
      '- 作品が空・断片のみの場合も、取り組みを認めて次の一歩を示してください。',
      ...starterRule,
      '',
      ...starterLines(request.starterPseudocode),
      '出力は次の JSON のみ（説明文・コードフェンス禁止）:',
      '{"results":[{"seatNumber":1,"comment":"…"}]}',
    ];
  } else if (request.mode === 'describe' && request.submissions.length === 0) {
    // From the assignment's 説明 tab before any work exists (#2515): the
    // draft is what the students read, so it follows the page's marks
    // (docs/classroom/ui-ux.md 「課題のページの書き方」).
    system = [
      ...commonHeader,
      'これから生徒に配る課題の説明を書きます。まだ作品はありません。スターター（先生が配る最初のプロジェクト）から、この課題で生徒に何を作らせるのかを読み取り、生徒に見せる課題の説明の案を書きます。',
      '',
      '原則:',
      '- 読み手は中学生です。やさしい言葉で、「〜しよう」のような呼びかけの形で書いてください。',
      '- スターターから読み取れることだけを書き、推測で細部を足さないでください。スターターにすでにある部分は「作ること」にしないでください。',
      '- 300文字以内の日本語。1行目は短い見出し（40文字以内）にしてください。',
      '- 書式は次のしるしだけを使えます: 行頭の「・」か「1.」で箇条書き、*ことば* で大事なところを目立たせる、空行で段落を分ける。ほかの記号（# や HTML など）は使わないでください。',
      '',
      '出力は次の JSON のみ（説明文・コードフェンス禁止）:',
      '{"description":"…"}',
    ];
  } else if (request.mode === 'describe') {
    system = [
      ...commonHeader,
      '先生が課題の説明を書いていません。スターターと、いくつかの生徒の作品から、この課題で生徒に何を作らせたのかを推測して、課題の説明の案を書きます。',
      '',
      '原則:',
      '- 先生が「合っていますか？」と確かめるための案です。作品から読み取れることだけを書き、推測で細部を足さないでください。',
      '- 生徒がスターターに足したこと・変えたことの共通点から、課題で求めたことを読み取ってください。',
      '- 300文字以内の日本語。常体で、箇条書きでもかまいません。',
      '',
      '出力は次の JSON のみ（説明文・コードフェンス禁止）:',
      '{"description":"…"}',
    ];
  } else if (request.mode === 'rubric') {
    system = [
      ...commonHeader,
      '先生が評価した正解の例と、その理由から、この課題の S / A / B / C の基準の文を書きます。',
      '',
      '原則:',
      '- 4つの評価すべての基準を書いてください。それぞれ150文字以内の日本語。',
      '- 正解の例の理由に書かれた観点を使い、例のどれもがその基準どおりの評価になるように書いてください。',
      '- 作品の形（スターターに足したこと・変えたこと）で判断できる、具体的な文にしてください。',
      EXAMPLE_REFERENCE_RULE,
      ...starterRule,
      '',
      '出力は次の JSON のみ（説明文・コードフェンス禁止）:',
      '{"levels":[{"grade":"S","text":"…"},{"grade":"A","text":"…"},{"grade":"B","text":"…"},{"grade":"C","text":"…"}]}',
    ];
  } else {
    system = [
      ...commonHeader,
      '先生が評価した正解の例と、作品の形ごとのまとまりに入ったほかの作品を比べ、評価がずれていそうなところを先生への質問にします。',
      '',
      '原則:',
      '- 同じ形の作品は同じ評価になるべきです。正解の例どうし、または例とほかの作品の間で、評価や理由が食い違っていそうなところだけを質問にしてください。',
      '- question は先生が選ぶだけで答えられる日本語の質問（150文字以内）。options は2〜4個の短い選択肢。',
      EXAMPLE_REFERENCE_RULE,
      '- seatNumbers には、その質問に関係する提出作品（まとまりに入った作品）の出席番号を入れてください。正解の例は入れないでください。',
      `- 質問は多くても${EVAL_MAX_CHECKS}個。ずれが見つからなければ checks は空の配列にしてください。`,
      ...starterRule,
      '',
      '出力は次の JSON のみ（説明文・コードフェンス禁止）:',
      '{"checks":[{"question":"…","options":["…","…"],"seatNumbers":[1,2]}]}',
    ];
  }

  user.push(...assignmentLines);
  if (request.mode === 'grade' && request.samples.length > 0) {
    user.push('先生が採点した較正サンプル（この基準に厳しさを合わせること）:');
    for (const sample of request.samples) {
      user.push(`- 出席番号${sample.seatNumber}: ${sample.grade}${sample.reason ? `（${sample.reason}）` : ''}`);
    }
    user.push('');
  }
  if (request.mode === 'grade' || request.mode === 'comment') {
    user.push('提出作品:', ...submissionLines(request.submissions));
  } else if (request.mode === 'describe') {
    user.push(...starterLines(request.starterPseudocode));
    if (request.submissions.length > 0) {
      user.push('生徒の作品:', ...submissionLines(request.submissions));
    }
  } else if (request.mode === 'rubric') {
    if (request.rubricLevels.length > 0) {
      user.push('いまの基準（直す場合の下書き）:', ...rubricLevelLines(request.rubricLevels), '');
    }
    user.push(...starterLines(request.starterPseudocode));
    user.push('先生が評価した正解の例:', ...exampleLines(request.examples));
  } else {
    if (request.rubricLevels.length > 0) {
      user.push('評価の基準:', ...rubricLevelLines(request.rubricLevels), '');
    }
    user.push(...starterLines(request.starterPseudocode));
    user.push('先生が評価した正解の例:', ...exampleLines(request.examples));
    user.push('作品の形ごとのまとまり:');
    for (const group of request.groups) {
      user.push(`=== まとまり「${group.name || '(名前なし)'}」 出席番号: ${group.seatNumbers.join(', ') || '(なし)'} ===`);
      user.push(...submissionLines(group.submissions));
    }
  }

  return { system: system.join('\n'), user: user.join('\n') };
}

/** Pull the JSON object out of a model reply (tolerates code fences / prose). */
function extractJsonObject(text: string): Record<string, unknown> {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI response contains no JSON object');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('AI response JSON is malformed');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI response JSON is not an object');
  }
  return parsed as Record<string, unknown>;
}

/**
 * Parse + validate the model's JSON response. Pure — exported for unit
 * tests. Tolerates code fences and stray text around the JSON object.
 */
export function parseEvaluationResponse(
  text: string,
  mode: 'grade' | 'comment',
  expectedSeats: number[],
): Record<string, unknown>[] {
  const results = extractJsonObject(text).results;
  if (!Array.isArray(results)) throw new Error('AI response has no results array');

  const bySeat = new Map<number, Record<string, unknown>>();
  for (const result of results) {
    const r = result as Record<string, unknown>;
    if (typeof r?.seatNumber !== 'number') continue;
    if (mode === 'grade') {
      if (typeof r.grade !== 'string' || !EVAL_GRADES.includes(r.grade)) continue;
      bySeat.set(r.seatNumber, {
        seatNumber: r.seatNumber,
        grade: r.grade,
        reason: typeof r.reason === 'string' ? r.reason.slice(0, 200) : '',
        needsReview: r.needsReview === true,
      });
    } else {
      if (typeof r.comment !== 'string' || r.comment.length === 0) continue;
      bySeat.set(r.seatNumber, {
        seatNumber: r.seatNumber,
        comment: r.comment.slice(0, MAX_TEACHER_COMMENT_LENGTH),
      });
    }
  }

  // Every requested seat must come back — a missing seat is flagged for
  // review rather than silently dropped.
  return expectedSeats.map(seatNumber => {
    const found = bySeat.get(seatNumber);
    if (found) return found;
    return mode === 'grade'
      ? { seatNumber, grade: 'C', reason: 'AI応答に含まれず（要確認）', needsReview: true }
      : { seatNumber, comment: '' };
  });
}

/** Parse the describe reply into `{ description }`. Pure — exported for unit tests. */
export function parseDescribeResponse(text: string): { description: string } {
  const description = extractJsonObject(text).description;
  if (typeof description !== 'string' || description.trim().length === 0) {
    throw new Error('AI response has no description');
  }
  return { description: description.trim().slice(0, EVAL_MAX_DESCRIPTION_LENGTH) };
}

/**
 * Parse the rubric reply into `{ levels }` (S, A, B, C order; unknown or
 * repeated grades dropped). Pure — exported for unit tests.
 */
export function parseRubricResponse(text: string): { levels: EvalRubricLevel[] } {
  const raw = extractJsonObject(text).levels;
  if (!Array.isArray(raw)) throw new Error('AI response has no levels array');
  const byGrade = new Map<string, string>();
  for (const level of raw) {
    const l = level as Record<string, unknown>;
    if (typeof l?.grade !== 'string' || !EVAL_GRADES.includes(l.grade) || byGrade.has(l.grade)) continue;
    if (typeof l.text !== 'string' || l.text.trim().length === 0) continue;
    byGrade.set(l.grade, l.text.trim().slice(0, EVAL_MAX_LEVEL_TEXT_LENGTH));
  }
  if (byGrade.size === 0) throw new Error('AI response has no valid levels');
  return {
    levels: EVAL_GRADES.filter(grade => byGrade.has(grade)).map(grade => ({ grade, text: byGrade.get(grade)! })),
  };
}

/**
 * Parse the fairness reply into `{ checks }`. Seat numbers the request did not
 * mention are dropped (the model must not point at works it was not shown);
 * a check without a question or with fewer than two options is dropped.
 * Pure — exported for unit tests.
 */
export function parseFairnessResponse(
  text: string, knownSeats: number[],
): { checks: { question: string; options: string[]; seatNumbers: number[] }[] } {
  const raw = extractJsonObject(text).checks;
  if (!Array.isArray(raw)) throw new Error('AI response has no checks array');
  const known = new Set(knownSeats);
  const checks: { question: string; options: string[]; seatNumbers: number[] }[] = [];
  for (const check of raw) {
    if (checks.length >= EVAL_MAX_CHECKS) break;
    const c = check as Record<string, unknown>;
    if (typeof c?.question !== 'string' || c.question.trim().length === 0) continue;
    const options = (Array.isArray(c.options) ? c.options : [])
      .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
      .slice(0, EVAL_MAX_CHECK_OPTIONS)
      .map(o => o.trim().slice(0, EVAL_MAX_CHECK_OPTION_LENGTH));
    if (options.length < 2) continue;
    const seatNumbers = [...new Set(
      (Array.isArray(c.seatNumbers) ? c.seatNumbers : [])
        .filter((n): n is number => typeof n === 'number' && known.has(n)),
    )];
    checks.push({ question: c.question.trim().slice(0, EVAL_MAX_CHECK_QUESTION_LENGTH), options, seatNumbers });
  }
  return { checks };
}

/** Every seat a fairness request showed the model (examples + groups). */
export function fairnessKnownSeats(request: EvaluateRequest): number[] {
  return [...new Set([
    ...request.examples.map(e => e.seatNumber),
    ...request.groups.flatMap(g => [...g.seatNumbers, ...g.submissions.map(s => s.seatNumber)]),
  ])];
}

/**
 * Turn the model reply into the response body for the request's mode. Pure —
 * exported for unit tests. Throws when the reply is unusable (→ 502).
 */
export function evaluationResponseBody(text: string, request: EvaluateRequest): Record<string, unknown> {
  switch (request.mode) {
  case 'grade':
  case 'comment':
    return {
      mode: request.mode,
      results: parseEvaluationResponse(text, request.mode, request.submissions.map(s => s.seatNumber)),
    };
  case 'describe':
    return { mode: request.mode, ...parseDescribeResponse(text) };
  case 'rubric':
    return { mode: request.mode, ...parseRubricResponse(text) };
  case 'fairness':
    return { mode: request.mode, ...parseFairnessResponse(text, fairnessKnownSeats(request)) };
  }
}

// Per-teacher rate limiter for the evaluation endpoint (in-memory, same
// pattern as the join limiter — best-effort per Lambda instance).
const evalAttempts = new Map<string, { count: number; windowStart: number }>();

/** Today's AI evaluation usage as shown to the teacher (#2448). */
export interface EvalQuota {
  used: number;
  limit: number;
  /** Next midnight in Japan (ISO string) — when the counter starts over. */
  resetsAt: string;
}

/**
 * The daily limits count by the Japanese date and start over at 0:00 JST
 * (docs/adr/0004-daily-limits-reset-at-jst-midnight.ja.md). Teachers use the
 * app on weekday daytime, and some finish their preparation early in the
 * morning (before 8:00): a reset at midnight lets them plan the next morning,
 * while the old UTC day reset at 9:00 JST, in the middle of that work.
 */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** The Japanese date (YYYY-MM-DD) of `nowMs`. Exported for unit tests. */
export function jstDay(nowMs: number): string {
  return new Date(nowMs + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The next 0:00 JST after `nowMs`, as epoch ms. Exported for unit tests. */
export function nextJstMidnight(nowMs: number): number {
  const jst = new Date(nowMs + JST_OFFSET_MS);
  return Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() + 1) - JST_OFFSET_MS;
}

/** Counter key of the teacher's daily quota for the Japanese date of `nowMs`. */
function evalQuotaKey(teacherSub: string, nowMs: number): string {
  return `eval-quota#${teacherSub}#${jstDay(nowMs)}`;
}

/**
 * Build the quota shown to the teacher from the day's counter. `used` is
 * capped at the limit (calls refused after the limit still bump the counter).
 * Pure — exported for unit tests.
 */
export function evalQuotaFromCount(count: number, limit: number, nowMs: number): EvalQuota {
  return {
    used: Math.min(Math.max(0, count), limit),
    limit,
    resetsAt: new Date(nextJstMidnight(nowMs)).toISOString(),
  };
}

/**
 * Durable daily quota: an atomic counter item per teacher per Japanese date in the
 * Classrooms table (reuses the table key space with a reserved prefix; TTL
 * cleans it up after two days). Throws when the day's budget is exhausted;
 * otherwise returns the quota after this call.
 */
async function checkEvalDailyLimit(teacherSub: string): Promise<EvalQuota> {
  const nowMs = Date.now();
  const result = await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId: evalQuotaKey(teacherSub, nowMs) },
    UpdateExpression: 'ADD #c :one SET #ttl = if_not_exists(#ttl, :ttl)',
    ExpressionAttributeNames: { '#c': 'count', '#ttl': 'ttl' },
    ExpressionAttributeValues: {
      ':one': 1,
      ':ttl': Math.floor(nowMs / 1000) + 2 * 24 * 60 * 60,
    },
    ReturnValues: 'UPDATED_NEW',
  }));
  const count = (result.Attributes?.count as number) || 0;
  if (count > EVAL_DAILY_LIMIT) {
    throw new ValidationError(
      `Daily AI evaluation limit reached (${EVAL_DAILY_LIMIT} calls/day). Please continue tomorrow.`,
    );
  }
  return evalQuotaFromCount(count, EVAL_DAILY_LIMIT, nowMs);
}

/**
 * GET /teacher/evaluation-quota — the caller's AI evaluation usage today.
 * Read-only: never bumps the counter (#2448).
 */
async function handleGetEvaluationQuota(
  identity: TeacherIdentity,
): Promise<APIGatewayProxyStructuredResultV2> {
  const nowMs = Date.now();
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId: evalQuotaKey(identity.sub, nowMs) },
  }));
  const count = (result.Item?.count as number) || 0;
  return {
    statusCode: 200,
    body: JSON.stringify({ quota: evalQuotaFromCount(count, EVAL_DAILY_LIMIT, nowMs) }),
  };
}

function checkEvalRateLimit(teacherSub: string): void {
  const now = Math.floor(Date.now() / 1000);
  const entry = evalAttempts.get(teacherSub);
  if (entry && (now - entry.windowStart) < EVAL_RATE_LIMIT_WINDOW_SECONDS) {
    if (entry.count >= EVAL_RATE_LIMIT_MAX_REQUESTS) {
      throw new ValidationError('Too many evaluation requests. Please try again later.');
    }
    entry.count++;
  } else {
    evalAttempts.set(teacherSub, { count: 1, windowStart: now });
  }
}

const evalObject = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const evalList = (items: Record<string, unknown>) => ({ type: 'array', items });
const evalGradeEnum = { type: 'string', enum: EVAL_GRADES };

/**
 * JSON schema of the model's reply for each mode, sent as structured outputs
 * (`output_config.format`) so the reply is always valid JSON of this shape
 * (#2422: Sonnet once wrote `"…。","}` and the reply could not be parsed).
 * The parsers still check every field. Pure — exported for unit tests.
 */
export function evaluationOutputSchema(mode: EvalMode): Record<string, unknown> {
  switch (mode) {
  case 'grade':
    return evalObject({ results: evalList(evalObject({
      seatNumber: { type: 'integer' }, grade: evalGradeEnum, reason: { type: 'string' }, needsReview: { type: 'boolean' },
    })) });
  case 'comment':
    return evalObject({ results: evalList(evalObject({ seatNumber: { type: 'integer' }, comment: { type: 'string' } })) });
  case 'describe':
    return evalObject({ description: { type: 'string' } });
  case 'rubric':
    return evalObject({ levels: evalList(evalObject({ grade: evalGradeEnum, text: { type: 'string' } })) });
  case 'fairness':
    return evalObject({ checks: evalList(evalObject({
      question: { type: 'string' }, options: evalList({ type: 'string' }), seatNumbers: evalList({ type: 'integer' }),
    })) });
  }
}

type EvaluationClaudeResult =
  | { ok: true; text: string; usage: Partial<Anthropic.Usage> }
  | { ok: false; statusCode: number; error: string };

/**
 * Call Claude for one evaluation chunk. Never throws: SDK errors map to the
 * existing error codes (API errors → 502 AI_API_ERROR, timeout → 504
 * AI_TIMEOUT). Exported for unit tests (the client is injectable).
 */
export async function callClaudeForEvaluation(
  system: string, user: string, client: Anthropic, outputSchema?: Record<string, unknown>,
): Promise<EvaluationClaudeResult> {
  try {
    const message = await client.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 4096,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }],
      ...(outputSchema ? { output_config: { format: { type: 'json_schema' as const, schema: outputSchema } } } : {}),
    });
    // Read every text block: a model may put another block (e.g. thinking)
    // first, and then content[0] holds no text (seen with Sonnet, #2422).
    const text = (message.content || [])
      .map(block => (block.type === 'text' ? block.text : ''))
      .join('');
    return { ok: true, text, usage: message.usage || {} };
  } catch (err) {
    console.error('Anthropic API error:', describeAnthropicError(err));
    if (classifyAnthropicError(err).kind === 'timeout') {
      return { ok: false, statusCode: 504, error: 'AI_TIMEOUT' };
    }
    return { ok: false, statusCode: 502, error: 'AI_API_ERROR' };
  }
}

async function handleEvaluateSubmissions(
  identity: TeacherIdentity, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (!anthropicClient) {
    return { statusCode: 503, body: JSON.stringify({ error: 'AI evaluation is not configured' }) };
  }
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroomResult.Item || !(await canManageViaGroup(classroomResult.Item, identity))) {
    throw new AuthError('Not authorized to evaluate this classroom');
  }
  // Validate first so a malformed request does not spend the day's budget.
  const request = validateEvaluateRequest(body);
  // Every mode (grade / comment / describe / rubric / fairness) counts
  // toward the same hourly window and daily limit (#2422).
  checkEvalRateLimit(identity.sub);
  const quota = await checkEvalDailyLimit(identity.sub);

  const { system, user } = buildEvaluationPrompt(request);

  const claude = await callClaudeForEvaluation(system, user, anthropicClient, evaluationOutputSchema(request.mode));
  if (!claude.ok) {
    return { statusCode: claude.statusCode, body: JSON.stringify({ error: claude.error }) };
  }
  const { text, usage } = claude;
  console.log(JSON.stringify({
    event: 'classroom_evaluate',
    mode: request.mode,
    submissionCount: request.submissions.length,
    exampleCount: request.examples.length,
    groupCount: request.groups.length,
    model: CLAUDE_MODEL,
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheCreationTokens: usage.cache_creation_input_tokens,
    cacheReadTokens: usage.cache_read_input_tokens,
  }));

  let responseBody: Record<string, unknown>;
  try {
    responseBody = evaluationResponseBody(text, request);
  } catch (err) {
    console.error('Evaluation response parse error:', err, text.slice(0, 500));
    return { statusCode: 502, body: JSON.stringify({ error: 'AI_RESPONSE_INVALID' }) };
  }

  return { statusCode: 200, body: JSON.stringify({ ...responseBody, quota }) };
}

// --- Per-assignment grading (#2422) ---
// The grading screen keeps one grading per assignment: the S/A/B/C criteria
// with the teacher-graded examples they came from (rubric), each seat's grade
// (AI proposal or teacher decision), and when the teacher confirmed them.
//
// Stored as a sibling item in the Classrooms table, keyed
// `grading#<classroomId>` (the same reserved-prefix pattern as eval-quota),
// rather than as an attribute of the assignment item: every GSI of the table
// projects ALL attributes, so an attribute would be read by every class /
// assignment list query, and it would share the assignment item's 400 KB with
// pages and the lesson setting. The sibling has no teacherSub / joinCode /
// groupId, so it never appears in a GSI, and it copies the assignment's ttl.

const GRADING_KEY_PREFIX = 'grading#';
const GRADING_MAX_SEATS = 200;
const GRADING_MAX_REASON_LENGTH = 300;
const GRADING_MAX_LEVEL_TEXT_LENGTH = 500;
const GRADING_MAX_EXAMPLES = 20;
const GRADING_MAX_CODE_LENGTH = 4000;
const GRADING_MAX_GROUP_LENGTH = 80;
// DynamoDB's item limit is 400 KB; the worst case of the caps above (Japanese
// is 3 bytes a character) is above it, so the merged grading is also checked
// as a whole, leaving room for the key / ttl / attribute names.
export const GRADING_MAX_BYTES = 350 * 1024;
const GRADING_SOURCES = ['ai', 'teacher'];

export interface GradingRubric {
  levels: { grade: string; text: string }[];
  examples: { seatNumber: number; grade: string; reason: string; group: string; code: string }[];
  updatedAt: string;
}

export interface GradingGrade {
  grade: string;
  reason: string;
  source: string;
  group?: string;
  needsReview?: boolean;
}

export interface Grading {
  rubric: GradingRubric | null;
  grades: Record<string, GradingGrade>;
  confirmedAt: string | null;
  updatedAt: string;
}

/** The parts of a PUT /grading body; a missing key means "keep the stored value". */
export interface GradingUpdate {
  rubric?: Omit<GradingRubric, 'updatedAt'> | null;
  grades?: Record<string, GradingGrade>;
  confirmedAt?: string | null;
}

export function gradingKeyOf(classroomId: string): string {
  return `${GRADING_KEY_PREFIX}${classroomId}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function boundedString(value: unknown, field: string, max: number, required = false): string {
  if (value === undefined || value === null) {
    if (required) throw new ValidationError(`${field} is required`);
    return '';
  }
  if (typeof value !== 'string') throw new ValidationError(`${field} must be a string`);
  if (value.length > max) throw new ValidationError(`${field} must be ${max} characters or less`);
  return value;
}

function validGrade(value: unknown, field: string): string {
  if (typeof value !== 'string' || !EVAL_GRADES.includes(value)) {
    throw new ValidationError(`${field} must be one of ${EVAL_GRADES.join('/')}`);
  }
  return value;
}

function validSeatNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 9999) {
    throw new ValidationError(`${field} must be a positive integer`);
  }
  return value;
}

function validateGradingRubric(value: unknown): Omit<GradingRubric, 'updatedAt'> | null {
  if (value === null) return null;
  if (!isPlainObject(value)) throw new ValidationError('rubric must be an object or null');
  const rawLevels = value.levels === undefined ? [] : value.levels;
  if (!Array.isArray(rawLevels)) throw new ValidationError('rubric.levels must be an array');
  if (rawLevels.length > EVAL_GRADES.length) {
    throw new ValidationError(`rubric.levels must have at most ${EVAL_GRADES.length} entries`);
  }
  const seen = new Set<string>();
  const levels = rawLevels.map((level, i) => {
    if (!isPlainObject(level)) throw new ValidationError(`rubric.levels[${i}] must be an object`);
    const grade = validGrade(level.grade, `rubric.levels[${i}].grade`);
    if (seen.has(grade)) throw new ValidationError(`rubric.levels[${i}].grade is duplicated`);
    seen.add(grade);
    return { grade, text: boundedString(level.text, `rubric.levels[${i}].text`, GRADING_MAX_LEVEL_TEXT_LENGTH) };
  });
  const rawExamples = value.examples === undefined ? [] : value.examples;
  if (!Array.isArray(rawExamples)) throw new ValidationError('rubric.examples must be an array');
  if (rawExamples.length > GRADING_MAX_EXAMPLES) {
    throw new ValidationError(`rubric.examples must have at most ${GRADING_MAX_EXAMPLES} entries`);
  }
  const examples = rawExamples.map((example, i) => {
    if (!isPlainObject(example)) throw new ValidationError(`rubric.examples[${i}] must be an object`);
    const f = `rubric.examples[${i}]`;
    return {
      seatNumber: validSeatNumber(example.seatNumber, `${f}.seatNumber`),
      grade: validGrade(example.grade, `${f}.grade`),
      reason: boundedString(example.reason, `${f}.reason`, GRADING_MAX_REASON_LENGTH),
      group: boundedString(example.group, `${f}.group`, GRADING_MAX_GROUP_LENGTH),
      code: boundedString(example.code, `${f}.code`, GRADING_MAX_CODE_LENGTH),
    };
  });
  return { levels, examples };
}

function validateGradingGrades(value: unknown): Record<string, GradingGrade> {
  if (!isPlainObject(value)) throw new ValidationError('grades must be an object keyed by seat number');
  const entries = Object.entries(value);
  if (entries.length > GRADING_MAX_SEATS) {
    throw new ValidationError(`grades must have at most ${GRADING_MAX_SEATS} seats`);
  }
  const grades: Record<string, GradingGrade> = {};
  for (const [seat, raw] of entries) {
    if (!/^[1-9]\d{0,3}$/.test(seat)) throw new ValidationError(`grades key "${seat.slice(0, 20)}" must be a seat number`);
    if (!isPlainObject(raw)) throw new ValidationError(`grades["${seat}"] must be an object`);
    const f = `grades["${seat}"]`;
    if (typeof raw.source !== 'string' || !GRADING_SOURCES.includes(raw.source)) {
      throw new ValidationError(`${f}.source must be one of ${GRADING_SOURCES.join('/')}`);
    }
    const entry: GradingGrade = {
      grade: validGrade(raw.grade, `${f}.grade`),
      reason: boundedString(raw.reason, `${f}.reason`, GRADING_MAX_REASON_LENGTH),
      source: raw.source,
    };
    if (raw.group !== undefined && raw.group !== null) {
      entry.group = boundedString(raw.group, `${f}.group`, GRADING_MAX_GROUP_LENGTH);
    }
    if (raw.needsReview !== undefined && raw.needsReview !== null) {
      if (typeof raw.needsReview !== 'boolean') throw new ValidationError(`${f}.needsReview must be a boolean`);
      entry.needsReview = raw.needsReview;
    }
    grades[seat] = entry;
  }
  return grades;
}

function validateConfirmedAt(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > 40 || isNaN(Date.parse(value))) {
    throw new ValidationError('confirmedAt must be an ISO date string or null');
  }
  return value;
}

/**
 * Validate a PUT /grading body. Only the keys present are returned (and
 * later written); at least one of rubric / grades / confirmedAt is required.
 * Pure — exported for unit tests.
 */
export function validateGradingUpdate(body: Record<string, unknown>): GradingUpdate {
  const update: GradingUpdate = {};
  if (body.rubric !== undefined) update.rubric = validateGradingRubric(body.rubric);
  if (body.grades !== undefined) update.grades = validateGradingGrades(body.grades);
  if (body.confirmedAt !== undefined) update.confirmedAt = validateConfirmedAt(body.confirmedAt);
  if (Object.keys(update).length === 0) {
    throw new ValidationError('Send at least one of rubric, grades, confirmedAt');
  }
  return update;
}

/** The grading as the API returns it, from a stored item (null when none). Pure. */
export function gradingOf(item: Record<string, unknown> | undefined): Grading | null {
  if (!item) return null;
  const rubric = isPlainObject(item.rubric) ? item.rubric as unknown as GradingRubric : null;
  return {
    rubric: rubric
      ? {
        levels: Array.isArray(rubric.levels) ? rubric.levels : [],
        examples: Array.isArray(rubric.examples) ? rubric.examples : [],
        updatedAt: typeof rubric.updatedAt === 'string' ? rubric.updatedAt : '',
      }
      : null,
    grades: isPlainObject(item.grades) ? item.grades as Record<string, GradingGrade> : {},
    confirmedAt: typeof item.confirmedAt === 'string' ? item.confirmedAt : null,
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
  };
}

/**
 * The stored grading with an update applied: provided keys replace, missing
 * keys keep. A new rubric is stamped with `now`. Pure — exported for unit tests.
 */
export function mergeGrading(existing: Grading | null, update: GradingUpdate, now: string): Grading {
  const base: Grading = existing || { rubric: null, grades: {}, confirmedAt: null, updatedAt: now };
  return {
    rubric: update.rubric === undefined
      ? base.rubric
      : update.rubric === null ? null : { ...update.rubric, updatedAt: now },
    grades: update.grades === undefined ? base.grades : update.grades,
    confirmedAt: update.confirmedAt === undefined ? base.confirmedAt : update.confirmedAt,
    updatedAt: now,
  };
}

/** UTF-8 size of a grading as JSON — close to its DynamoDB item size. Pure. */
export function gradingByteSize(grading: Grading): number {
  return Buffer.byteLength(JSON.stringify(grading), 'utf8');
}

/**
 * The grading a reused (duplicated) assignment starts with: the rubric only
 * (the criteria and their examples are about the assignment), never the
 * grades or the confirmation (those are about this class's students). Null
 * when the source has no rubric. Pure — exported for unit tests.
 */
export function gradingForDuplicate(source: Grading | null, now: string): Grading | null {
  if (!source?.rubric) return null;
  return { rubric: source.rubric, grades: {}, confirmedAt: null, updatedAt: now };
}

async function loadGradingItem(classroomId: string): Promise<Record<string, unknown> | undefined> {
  const result = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId: gradingKeyOf(classroomId) },
  }));
  return result.Item;
}

/** An assignment the caller may grade: owner or co-teacher (same as PUT /assignment). */
async function getGradableClassroom(
  identity: TeacherIdentity, classroomId: string, allowArchived: boolean,
): Promise<Record<string, unknown>> {
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  const item = classroomResult.Item;
  const visible = item && (item.status === 'active' || (allowArchived && item.status === 'archived'));
  if (!item || !visible) throw new NotFoundError('Classroom not found');
  if (!(await canManageViaGroup(item, identity))) {
    throw new AuthError('Not authorized to grade this classroom');
  }
  return item;
}

async function handleGetGrading(
  identity: TeacherIdentity, classroomId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  // Archived assignments still show in the gradebook, so they can be read.
  await getGradableClassroom(identity, classroomId, true);
  return { statusCode: 200, body: JSON.stringify({ grading: gradingOf(await loadGradingItem(classroomId)) }) };
}

async function handleSetGrading(
  identity: TeacherIdentity, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const update = validateGradingUpdate(body);
  const classroom = await getGradableClassroom(identity, classroomId, false);

  const now = new Date().toISOString();
  const merged = mergeGrading(gradingOf(await loadGradingItem(classroomId)), update, now);
  if (gradingByteSize(merged) > GRADING_MAX_BYTES) {
    throw new ValidationError(`grading is too large (max ${GRADING_MAX_BYTES} bytes)`);
  }

  // Write only the provided keys so two screens saving different parts
  // (e.g. grades from one, the rubric from another) do not undo each other.
  const names: Record<string, string> = { '#updatedAt': 'updatedAt' };
  const values: Record<string, unknown> = { ':now': now };
  const sets = ['#updatedAt = :now'];
  if (update.rubric !== undefined) {
    names['#rubric'] = 'rubric';
    values[':rubric'] = merged.rubric;
    sets.push('#rubric = :rubric');
  }
  if (update.grades !== undefined) {
    names['#grades'] = 'grades';
    values[':grades'] = merged.grades;
    sets.push('#grades = :grades');
  }
  if (update.confirmedAt !== undefined) {
    names['#confirmedAt'] = 'confirmedAt';
    values[':confirmedAt'] = merged.confirmedAt;
    sets.push('#confirmedAt = :confirmedAt');
  }
  // Follow the assignment's lifetime: the grading goes when the assignment does.
  if (typeof classroom.ttl === 'number') {
    names['#ttl'] = 'ttl';
    values[':ttl'] = classroom.ttl;
    sets.push('#ttl = :ttl');
  }
  const result = await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId: gradingKeyOf(classroomId) },
    UpdateExpression: `SET ${sets.join(', ')}`,
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
    ReturnValues: 'ALL_NEW',
  }));

  return { statusCode: 200, body: JSON.stringify({ grading: gradingOf(result.Attributes) }) };
}

// --- みんなの課題 (shared assignment library, EPIC #1066) ---
// Teachers publish an assignment snapshot (pages + starter + supplement URL
// + minimal author profile) under CC BY 4.0; other teachers browse, filter,
// and import it into their own class. Shared items are permanent (no TTL,
// D7) and live in their own bucket so the classroom lifecycle never sweeps
// them. Design canon: spike #1067 (D1-D12).

export const SHARED_SCHOOL_LEVELS = ['elementary', 'junior-high', 'high', 'other'] as const;

/** Controlled subject vocabulary per school level (D5). 'other' is free text. */
export const SHARED_SUBJECTS: Record<string, readonly string[]> = {
  elementary: ['総合的な学習の時間', '算数', '理科', '図画工作', '特別活動・クラブ', 'その他'],
  'junior-high': ['技術・家庭（技術分野）', '数学', '理科', '総合的な学習の時間', 'その他'],
  high: ['情報Ⅰ', '情報Ⅱ', 'その他'],
  other: [],
};

const SHARED_MAX_GRADE: Record<string, number> = {
  elementary: 6,
  'junior-high': 3,
  high: 3,
  other: 6,
};

interface SharedAttributes {
  schoolLevel: string;
  grades: number[];
  subject: string;
  tags: string[];
  lessonCount: number | null;
}

/**
 * Validate the school attributes of a share/update request (D5).
 * @param body - request body
 * @returns normalized attributes
 */
export function validateSharedAttributes(body: Record<string, unknown>): SharedAttributes {
  const schoolLevel = body.schoolLevel;
  if (typeof schoolLevel !== 'string' || !(SHARED_SCHOOL_LEVELS as readonly string[]).includes(schoolLevel)) {
    throw new ValidationError(`schoolLevel must be one of: ${SHARED_SCHOOL_LEVELS.join(', ')}`);
  }

  const subject = body.subject;
  if (typeof subject !== 'string' || subject.trim().length === 0) {
    throw new ValidationError('subject is required');
  }
  const vocabulary = SHARED_SUBJECTS[schoolLevel];
  if (vocabulary.length > 0 && !vocabulary.includes(subject)) {
    throw new ValidationError(`subject must be one of: ${vocabulary.join(' / ')}`);
  }
  if (vocabulary.length === 0 && subject.trim().length > MAX_SHARED_TAG_LENGTH) {
    throw new ValidationError(`subject must be ${MAX_SHARED_TAG_LENGTH} characters or less`);
  }

  const maxGrade = SHARED_MAX_GRADE[schoolLevel];
  let grades: number[] = [];
  if (body.grades !== undefined) {
    if (!Array.isArray(body.grades)) {
      throw new ValidationError('grades must be an array');
    }
    grades = [...new Set(body.grades)].map(g => {
      if (typeof g !== 'number' || !Number.isInteger(g) || g < 1 || g > maxGrade) {
        throw new ValidationError(`grades must be integers between 1 and ${maxGrade}`);
      }
      return g;
    }).sort((a, b) => a - b);
  }

  let tags: string[] = [];
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags)) {
      throw new ValidationError('tags must be an array');
    }
    tags = [...new Set(body.tags.map(t => {
      if (typeof t !== 'string' || t.trim().length === 0 || t.trim().length > MAX_SHARED_TAG_LENGTH) {
        throw new ValidationError(`each tag must be 1-${MAX_SHARED_TAG_LENGTH} characters`);
      }
      return t.trim();
    }))];
    if (tags.length > MAX_SHARED_TAGS) {
      throw new ValidationError(`at most ${MAX_SHARED_TAGS} tags are allowed`);
    }
  }

  let lessonCount: number | null = null;
  if (body.lessonCount !== undefined && body.lessonCount !== null) {
    if (typeof body.lessonCount !== 'number' || !Number.isInteger(body.lessonCount) ||
        body.lessonCount < 1 || body.lessonCount > 20) {
      throw new ValidationError('lessonCount must be an integer between 1 and 20');
    }
    lessonCount = body.lessonCount;
  }

  return { schoolLevel, grades, subject: subject.trim(), tags, lessonCount };
}

/**
 * Validate the supplement URL (D4): https only, parseable, bounded length.
 * @param value - raw URL from the request
 * @returns normalized URL or null when absent
 */
export function validateSupplementUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > MAX_SUPPLEMENT_URL_LENGTH) {
    throw new ValidationError(`supplementUrl must be a string of at most ${MAX_SUPPLEMENT_URL_LENGTH} characters`);
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ValidationError('supplementUrl must be a valid URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new ValidationError('supplementUrl must use https');
  }
  return value;
}

/**
 * Validate the minimal public author profile (D6).
 * @param body - request body
 * @returns display name + optional affiliation
 */
export function validateAuthorProfile(body: Record<string, unknown>): {
  authorName: string;
  authorAffiliation: string | null;
} {
  const name = body.authorName;
  if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > MAX_AUTHOR_NAME_LENGTH) {
    throw new ValidationError(`authorName is required (at most ${MAX_AUTHOR_NAME_LENGTH} characters)`);
  }
  let affiliation: string | null = null;
  if (body.authorAffiliation !== undefined && body.authorAffiliation !== null && body.authorAffiliation !== '') {
    if (typeof body.authorAffiliation !== 'string' ||
        body.authorAffiliation.trim().length > MAX_AUTHOR_AFFILIATION_LENGTH) {
      throw new ValidationError(`authorAffiliation must be at most ${MAX_AUTHOR_AFFILIATION_LENGTH} characters`);
    }
    affiliation = body.authorAffiliation.trim();
  }
  return { authorName: name.trim(), authorAffiliation: affiliation };
}

/**
 * Build the shared snapshot of an assignment: pages/starter keys rewritten
 * into the shared bucket's `shared/{sharedId}/` prefix plus the copy plan.
 * Mirror of buildDuplicatedAssignment, kept pure for tests.
 * @param assignment - the classroom's assignment content
 * @param sharedId - target shared item id
 * @returns rewritten pages/starterKey and the copy list
 */
export function buildSharedSnapshot(
  assignment: AssignmentContent | undefined,
  sharedId: string,
): { pages: AssignmentPage[]; starterKey?: string; copies: { from: string; to: string }[] } {
  const copies: { from: string; to: string }[] = [];
  const rewriteKey = (key: string): string => {
    const to = `shared/${sharedId}/${key.split('/').pop()}`;
    copies.push({ from: key, to });
    return to;
  };
  const pages = (assignment?.pages || []).map(page =>
    page.imageKey ? { text: page.text, imageKey: rewriteKey(page.imageKey) } : { text: page.text },
  );
  const starterKey = assignment?.starterKey ? rewriteKey(assignment.starterKey) : undefined;
  return { pages, starterKey, copies };
}

/** Public list/detail projection — never exposes authorSub / internal keys. */
/**
 * Public-facing shape of a shared assignment.
 * @param item - the DynamoDB shared item
 * @param opts - includePasscode echoes the 合言葉 (author-only; never in the
 *   public catalog). visibility defaults to 'public' for pre-#1109 items.
 * @returns the summary object sent to clients
 */
function mapSharedSummary(item: Record<string, unknown>, opts: { includePasscode?: boolean } = {}) {
  return {
    sharedId: item.sharedId,
    title: item.title,
    summary: item.summary || null,
    schoolLevel: item.schoolLevel,
    grades: item.grades || [],
    subject: item.subject,
    tags: item.tags || [],
    lessonCount: item.lessonCount || null,
    supplementUrl: item.supplementUrl || null,
    authorName: item.authorName,
    authorAffiliation: item.authorAffiliation || null,
    pageCount: Array.isArray((item.content as AssignmentContent | undefined)?.pages)
      ? (item.content as AssignmentContent).pages!.length
      : 0,
    hasStarter: !!(item.content as AssignmentContent | undefined)?.starterKey,
    hasLesson: lessonSettingOf(item) !== null,
    reuseCount: (item.reuseCount as number) || 0,
    // 公開範囲: 'public' = みんなの課題カタログ / 'limited' = 合言葉限定公開。
    visibility: (item.visibility as string) || 'public',
    // Admin 推薦 (#1110): 書き込みは admin スタックのみ。boolean へ投影する
    // （recommendedBy = admin email は内部情報なので先生側 API には出さない）。
    recommended: !!item.recommendedAt,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    ...(opts.includePasscode && item.passcode ? { passcode: item.passcode } : {}),
  };
}

/**
 * Generate a shared-assignment 合言葉 (passcode) unique across limited items.
 * Reuses the join-code alphabet/length and the passcode-index GSI for the
 * uniqueness check (same retry policy as classroom join codes).
 * @returns a unique passcode, or '' if none was found after retries
 */
async function generateUniqueSharedPasscode(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateJoinCode();
    const existing = await docClient.send(new QueryCommand({
      TableName: SHARED_ASSIGNMENTS_TABLE,
      IndexName: 'passcode-index',
      KeyConditionExpression: 'passcode = :pc',
      ExpressionAttributeValues: { ':pc': candidate },
      Limit: 1,
    }));
    if (!existing.Items || existing.Items.length === 0) {
      return candidate;
    }
  }
  return '';
}

/**
 * Look up a limited-published shared item by its 合言葉 (passcode).
 * @param passcode - the 合言葉
 * @returns the shared item, or null when no limited item matches
 */
async function getSharedItemByPasscode(passcode: string): Promise<Record<string, unknown> | null> {
  const result = await docClient.send(new QueryCommand({
    TableName: SHARED_ASSIGNMENTS_TABLE,
    IndexName: 'passcode-index',
    KeyConditionExpression: 'passcode = :pc',
    ExpressionAttributeValues: { ':pc': passcode },
    Limit: 1,
  }));
  const item = (result.Items && result.Items[0]) as Record<string, unknown> | undefined;
  if (!item || item.status !== 'published' || item.visibility !== 'limited') return null;
  return item;
}

/**
 * Durable daily quota shared by the share/report endpoints (D12): an atomic
 * counter per teacher per Japanese date (resets at 0:00 JST, like eval-quota), stored in the Classrooms table's reserved
 * key space (same pattern as eval-quota; TTL cleans it after two days).
 */
async function checkSharedDailyLimit(kind: string, teacherSub: string, limit: number): Promise<void> {
  const day = jstDay(Date.now());
  const result = await docClient.send(new UpdateCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId: `${kind}-quota#${teacherSub}#${day}` },
    UpdateExpression: 'ADD #c :one SET #ttl = if_not_exists(#ttl, :ttl)',
    ExpressionAttributeNames: { '#c': 'count', '#ttl': 'ttl' },
    ExpressionAttributeValues: {
      ':one': 1,
      ':ttl': Math.floor(Date.now() / 1000) + 2 * 24 * 60 * 60,
    },
    ReturnValues: 'UPDATED_NEW',
  }));
  const count = (result.Attributes?.count as number) || 0;
  if (count > limit) {
    throw new ValidationError(`Daily limit reached (${limit}/day). Please continue tomorrow.`);
  }
}

async function getSharedItem(sharedId: string): Promise<Record<string, unknown> | null> {
  const result = await docClient.send(new GetCommand({
    TableName: SHARED_ASSIGNMENTS_TABLE,
    Key: { sharedId },
  }));
  return (result.Item as Record<string, unknown>) || null;
}

async function handleShareAssignment(
  identity: TeacherIdentity, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  // 公開範囲（#1109）: 'public' = みんなの課題カタログ / 'limited' = 合言葉限定公開。
  const visibility = body.visibility === 'limited' ? 'limited' : 'public';

  const title = body.title;
  if (typeof title !== 'string' || title.trim().length === 0 || title.trim().length > MAX_SHARED_TITLE_LENGTH) {
    throw new ValidationError(`title is required (at most ${MAX_SHARED_TITLE_LENGTH} characters)`);
  }
  let summary: string | null = null;
  if (body.summary !== undefined && body.summary !== null && body.summary !== '') {
    if (typeof body.summary !== 'string' || body.summary.trim().length > MAX_SHARED_SUMMARY_LENGTH) {
      throw new ValidationError(`summary must be at most ${MAX_SHARED_SUMMARY_LENGTH} characters`);
    }
    summary = body.summary.trim();
  }

  // 全体公開は CC BY 同意・属性・著者名が必須。限定公開（合言葉）は内輪向けで
  // それらは任意（後で全体公開へ広げるときに必須化する。障壁＝完璧さの圧を下げる）。
  let attributes: Record<string, unknown> = {};
  let profile: Record<string, unknown> = {};
  let supplementUrl: string | null = null;
  if (visibility === 'public') {
    if (body.licenseConsent !== true) {
      throw new ValidationError('licenseConsent (CC BY 4.0) is required');
    }
    attributes = validateSharedAttributes(body) as unknown as Record<string, unknown>;
    supplementUrl = validateSupplementUrl(body.supplementUrl);
    profile = validateAuthorProfile(body) as unknown as Record<string, unknown>;
  } else {
    supplementUrl = validateSupplementUrl(body.supplementUrl);
    if (body.authorName !== undefined && body.authorName !== null && body.authorName !== '') {
      profile = validateAuthorProfile(body) as unknown as Record<string, unknown>;
    }
  }

  // Source classroom: must be the teacher's own, active, with content.
  const classroomId = body.classroomId;
  if (typeof classroomId !== 'string' || !classroomId) {
    throw new ValidationError('classroomId is required');
  }
  const classroomResult = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE,
    Key: { classroomId },
  }));
  if (!classroomResult.Item || classroomResult.Item.status !== 'active') {
    throw new NotFoundError('Classroom not found');
  }
  if (!(await canManageViaGroup(classroomResult.Item, identity))) {
    throw new AuthError('Not authorized to share this classroom');
  }
  const assignment = classroomResult.Item.assignment as AssignmentContent | undefined;
  // A lesson-only assignment (#1597) has neither pages nor a starter but is still worth sharing.
  const sourceLesson = lessonSettingOf(classroomResult.Item);
  if (!hasAssignmentContent(classroomResult.Item) && !sourceLesson) {
    throw new ValidationError('This assignment has no content (pages, starter project or lesson) to share');
  }

  // Starter size cap (D11) — checked before any copy.
  if (assignment?.starterKey) {
    const head = await s3Client.send(new HeadObjectCommand({
      Bucket: SUBMISSIONS_BUCKET,
      Key: assignment.starterKey,
    }));
    if ((head.ContentLength || 0) > SHARED_STARTER_MAX_BYTES) {
      throw new ValidationError(
        `Starter project exceeds the ${Math.floor(SHARED_STARTER_MAX_BYTES / (1024 * 1024))}MB limit`,
      );
    }
  }

  await checkSharedDailyLimit('share', identity.sub, SHARE_DAILY_LIMIT);

  const sharedId = crypto.randomUUID();
  const { pages, starterKey, copies } = buildSharedSnapshot(assignment, sharedId);

  // Copy content into the shared bucket first so the record never
  // references missing objects (same ordering as duplicate).
  for (const { from, to } of copies) {
    await s3Client.send(new CopyObjectCommand({
      Bucket: SHARED_BUCKET,
      CopySource: `${SUBMISSIONS_BUCKET}/${encodeURIComponent(from)}`,
      Key: to,
    }));
  }

  const now = new Date().toISOString();
  // 限定公開は合言葉（参加コード同型）を発行。全体公開は発行しない。
  let passcode = '';
  if (visibility === 'limited') {
    passcode = await generateUniqueSharedPasscode();
    if (!passcode) {
      return { statusCode: 500, body: JSON.stringify({ error: 'Failed to generate a unique passcode' }) };
    }
  }
  const item: Record<string, unknown> = {
    sharedId,
    title: title.trim(),
    summary,
    content: { pages, starterKey },
    ...(sourceLesson ? { lesson: sourceLesson } : {}),
    ...(standardSourceOf(classroomResult.Item) ? { standardSource: standardSourceOf(classroomResult.Item) } : {}),
    supplementUrl,
    ...attributes,
    ...profile,
    authorSub: identity.sub,
    visibility,
    ...(passcode ? { passcode } : {}),
    status: 'published',
    reuseCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await docClient.send(new PutCommand({
    TableName: SHARED_ASSIGNMENTS_TABLE,
    Item: item,
  }));

  return { statusCode: 201, body: JSON.stringify(mapSharedSummary(item, { includePasscode: true })) };
}

async function handleListSharedAssignments(
  identity: TeacherIdentity, query: Record<string, string | undefined>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const mine = query.mine === '1' || query.mine === 'true';

  // Optional attribute filters (D8): applied server-side as a
  // FilterExpression on top of the newest-first GSI query.
  const filterParts: string[] = [];
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  if (query.schoolLevel) {
    filterParts.push('#sl = :sl');
    names['#sl'] = 'schoolLevel';
    values[':sl'] = query.schoolLevel;
  }
  if (query.subject) {
    filterParts.push('#sub = :sub');
    names['#sub'] = 'subject';
    values[':sub'] = query.subject;
  }
  if (query.grade) {
    const grade = parseInt(query.grade, 10);
    if (!Number.isNaN(grade)) {
      filterParts.push('contains(#gr, :gr)');
      names['#gr'] = 'grades';
      values[':gr'] = grade;
    }
  }
  if (query.tag) {
    filterParts.push('contains(#tg, :tg)');
    names['#tg'] = 'tags';
    values[':tg'] = query.tag;
  }
  // 公開カタログ（mine 以外）は限定公開（合言葉）を除外する。#1109 より前の
  // 項目は visibility 属性を持たないので「公開」とみなす。mine は両方見せる。
  if (!mine) {
    filterParts.push('(attribute_not_exists(#vis) OR #vis = :pub)');
    names['#vis'] = 'visibility';
    values[':pub'] = 'public';
  }

  let exclusiveStartKey: Record<string, unknown> | undefined;
  if (query.cursor) {
    try {
      exclusiveStartKey = JSON.parse(Buffer.from(query.cursor, 'base64url').toString('utf8'));
    } catch {
      throw new ValidationError('Invalid cursor');
    }
  }

  // DynamoDB rejects an EMPTY ExpressionAttributeNames map, so the key must
  // be omitted when there is nothing to alias (mine=1 with no filters).
  const expressionNames = {
    ...(mine ? {} : { '#status': 'status' }),
    ...names,
  };
  const result = await docClient.send(new QueryCommand({
    TableName: SHARED_ASSIGNMENTS_TABLE,
    IndexName: mine ? 'authorSub-createdAt-index' : 'status-createdAt-index',
    KeyConditionExpression: mine ? 'authorSub = :pk' : '#status = :pk',
    ...(Object.keys(expressionNames).length > 0 ? { ExpressionAttributeNames: expressionNames } : {}),
    ExpressionAttributeValues: {
      ':pk': mine ? identity.sub : 'published',
      ...values,
    },
    FilterExpression: filterParts.length > 0 ? filterParts.join(' AND ') : undefined,
    ScanIndexForward: false,
    Limit: SHARED_LIST_PAGE_SIZE,
    ExclusiveStartKey: exclusiveStartKey,
  }));

  const cursor = result.LastEvaluatedKey
    ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString('base64url')
    : null;
  return {
    statusCode: 200,
    body: JSON.stringify({
      // mine の一覧は自分の項目なので合言葉を含める（限定公開の共有に使う）。
      items: (result.Items || []).map((it) => mapSharedSummary(it, { includePasscode: mine })),
      cursor,
    }),
  };
}

async function handleGetSharedAssignment(
  identity: TeacherIdentity, sharedId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const item = await getSharedItem(sharedId);
  // Existence-hiding 404. The author may view their own unlisted item.
  // 限定公開（合言葉）は sharedId を知っていても著者以外には見せない
  // （非著者は合言葉ルックアップ経由でのみ取り込む）。
  const isMine = !!item && item.authorSub === identity.sub;
  if (!item || (!isMine && (item.status !== 'published' || item.visibility === 'limited'))) {
    throw new NotFoundError('Shared assignment not found');
  }

  const content = (item.content as AssignmentContent | undefined) || {};
  const pages = await Promise.all((content.pages || []).map(async page => ({
    text: page.text,
    imageUrl: page.imageKey
      ? await getSignedUrl(
          s3Client,
          new GetObjectCommand({ Bucket: SHARED_BUCKET, Key: page.imageKey }),
          { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
        )
      : null,
  })));
  const starterUrl = content.starterKey
    ? await getSignedUrl(
        s3Client,
        new GetObjectCommand({ Bucket: SHARED_BUCKET, Key: content.starterKey }),
        { expiresIn: PRESIGNED_URL_DOWNLOAD_EXPIRY },
      )
    : null;

  return {
    statusCode: 200,
    body: JSON.stringify({
      ...mapSharedSummary(item, { includePasscode: isMine }),
      pages,
      starterUrl,
      lesson: lessonSettingOf(item),
      standardSource: standardSourceOf(item),
      isMine,
    }),
  };
}

async function handleImportSharedAssignment(
  identity: TeacherIdentity, sharedId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const item = await getSharedItem(sharedId);
  // 全体公開のみ sharedId で取り込める。限定公開（合言葉）は
  // handleImportByPasscode 経由でのみ取り込む（sharedId は非著者に露出しない）。
  if (!item || item.status !== 'published' || item.visibility === 'limited') {
    throw new NotFoundError('Shared assignment not found');
  }
  return importSharedItem(identity, item, body);
}

/**
 * Import a resolved shared item into one of the caller's classes as a new
 * assignment. Copies content into the classroom bucket, mints a fresh join
 * code, and bumps reuseCount. Shared by sharedId-import and passcode-import.
 * @param identity - the importing teacher
 * @param item - the resolved shared assignment item
 * @param body - request body (groupId required, assignmentName optional)
 * @returns the created classroom summary
 */
async function importSharedItem(
  identity: TeacherIdentity, item: Record<string, unknown>, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const sharedId = item.sharedId as string;
  const groupId = body.groupId;
  if (typeof groupId !== 'string' || !groupId) {
    throw new ValidationError('groupId is required');
  }
  const group = await getManageableGroup(identity, groupId);

  const assignmentName = body.assignmentName !== undefined
    ? validateClassName(body.assignmentName)
    : (item.title as string);

  // Fresh unique join code (same retry policy as creation/duplication).
  let joinCode = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateJoinCode();
    const existing = await docClient.send(new QueryCommand({
      TableName: CLASSROOMS_TABLE,
      IndexName: 'joinCode-index',
      KeyConditionExpression: 'joinCode = :jc',
      ExpressionAttributeValues: { ':jc': candidate },
      Limit: 1,
    }));
    if (!existing.Items || existing.Items.length === 0) {
      joinCode = candidate;
      break;
    }
  }
  if (!joinCode) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Failed to generate unique join code' }) };
  }

  const newClassroomId = crypto.randomUUID();
  const content = (item.content as AssignmentContent | undefined) || {};
  const { assignment, copies } = buildDuplicatedAssignment(content, `shared/${sharedId}`, newClassroomId);

  // Copy shared objects into the classroom bucket first (never reference
  // missing objects). Source is the shared bucket.
  for (const { from, to } of copies) {
    await s3Client.send(new CopyObjectCommand({
      Bucket: SUBMISSIONS_BUCKET,
      CopySource: `${SHARED_BUCKET}/${encodeURIComponent(from)}`,
      Key: to,
    }));
  }

  const now = new Date().toISOString();
  const ttl = Math.floor(Date.now() / 1000) + CLASSROOM_TTL_SECONDS;
  const studentCount = typeof group.studentCount === 'number' ? group.studentCount : 40;
  await docClient.send(new PutCommand({
    TableName: CLASSROOMS_TABLE,
    Item: {
      classroomId: newClassroomId,
      teacherSub: identity.sub,
      className: group.name,
      assignmentName,
      joinCode,
      studentCount,
      groupId,
      sortDate: now,
      assignment,
      // A new assignment always stores its mesh group limit (#1255).
      meshGroupLimit: DEFAULT_MESH_GROUP_LIMIT,
      // The shared lesson setting comes along (#1597).
      ...(lessonSettingOf(item) ? { lesson: lessonSettingOf(item) } : {}),
      // ...and the standard assignment it was made from (#3035).
      ...(standardSourceOf(item) ? { standardSource: standardSourceOf(item) } : {}),
      // 返却していない提出の数 (#1972)。新しい課題は 0 から数える。
      unreturnedCount: 0,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      ttl,
    },
  }));

  // Popularity signal (D8 future sort) — best effort, never blocks import.
  try {
    await docClient.send(new UpdateCommand({
      TableName: SHARED_ASSIGNMENTS_TABLE,
      Key: { sharedId },
      UpdateExpression: 'ADD reuseCount :one',
      ExpressionAttributeValues: { ':one': 1 },
    }));
  } catch (err) {
    console.error('Failed to bump reuseCount:', err);
  }

  return {
    statusCode: 201,
    body: JSON.stringify({
      classroomId: newClassroomId,
      className: group.name,
      assignmentName,
      joinCode,
      studentCount,
      groupId,
      sortDate: now,
      // 複製・取り込みした課題は今日の授業日 (#3481)。未定は写さない。
      lessonDateUndecided: false,
      hasAssignment: !!assignment,
      hasLesson: lessonSettingOf(item) !== null,
      meshGroupLimit: DEFAULT_MESH_GROUP_LIMIT,
      standardSource: standardSourceOf(item),
      status: 'active',
      createdAt: now,
      expiresAt: new Date(ttl * 1000).toISOString(),
    }),
  };
}

/**
 * Look up a limited-published shared assignment by 合言葉 for a preview/confirm
 * step. Does not expose the sharedId (import re-supplies the passcode), so the
 * passcode remains the only access token to a limited item.
 * @param identity - the requesting teacher
 * @param body - request body ({ passcode })
 * @returns the shared summary (no sharedId, no passcode echoed)
 */
async function handleLookupSharedByPasscode(
  identity: TeacherIdentity, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const passcode = validateJoinCode(body.passcode);
  const item = await getSharedItemByPasscode(passcode);
  if (!item) {
    throw new NotFoundError('Shared assignment not found');
  }
  const { sharedId: _omit, ...summary } = mapSharedSummary(item);
  return { statusCode: 200, body: JSON.stringify(summary) };
}

/**
 * Import a limited-published shared assignment by 合言葉 (内輪取り込み).
 * The passcode is the authorization; the sharedId is never surfaced.
 * @param identity - the importing teacher
 * @param body - request body ({ passcode, groupId, assignmentName? })
 * @returns the created classroom summary
 */
async function handleImportSharedByPasscode(
  identity: TeacherIdentity, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const passcode = validateJoinCode(body.passcode);
  const item = await getSharedItemByPasscode(passcode);
  if (!item) {
    throw new NotFoundError('Shared assignment not found');
  }
  return importSharedItem(identity, item, body);
}

async function handleUpdateSharedAssignment(
  identity: TeacherIdentity, sharedId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const item = await getSharedItem(sharedId);
  if (!item || item.authorSub !== identity.sub) {
    throw new NotFoundError('Shared assignment not found');
  }

  const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  const removes: string[] = [];
  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length === 0 ||
        body.title.trim().length > MAX_SHARED_TITLE_LENGTH) {
      throw new ValidationError(`title must be 1-${MAX_SHARED_TITLE_LENGTH} characters`);
    }
    updates.title = body.title.trim();
  }
  if (body.summary !== undefined) {
    if (body.summary === null || body.summary === '') {
      updates.summary = null;
    } else if (typeof body.summary === 'string' && body.summary.trim().length <= MAX_SHARED_SUMMARY_LENGTH) {
      updates.summary = body.summary.trim();
    } else {
      throw new ValidationError(`summary must be at most ${MAX_SHARED_SUMMARY_LENGTH} characters`);
    }
  }
  if (body.schoolLevel !== undefined || body.subject !== undefined ||
      body.grades !== undefined || body.tags !== undefined || body.lessonCount !== undefined) {
    // Attributes are validated as a set (subject depends on schoolLevel).
    const merged = {
      schoolLevel: body.schoolLevel !== undefined ? body.schoolLevel : item.schoolLevel,
      subject: body.subject !== undefined ? body.subject : item.subject,
      grades: body.grades !== undefined ? body.grades : item.grades,
      tags: body.tags !== undefined ? body.tags : item.tags,
      lessonCount: body.lessonCount !== undefined ? body.lessonCount : item.lessonCount,
    };
    Object.assign(updates, validateSharedAttributes(merged as Record<string, unknown>));
  }
  if (body.supplementUrl !== undefined) {
    updates.supplementUrl = validateSupplementUrl(body.supplementUrl);
  }
  if (body.authorName !== undefined || body.authorAffiliation !== undefined) {
    const profile = validateAuthorProfile({
      authorName: body.authorName !== undefined ? body.authorName : item.authorName,
      authorAffiliation: body.authorAffiliation !== undefined ? body.authorAffiliation : item.authorAffiliation,
    });
    Object.assign(updates, profile);
  }
  if (body.status !== undefined) {
    if (body.status !== 'published' && body.status !== 'unlisted') {
      throw new ValidationError('Status must be "published" or "unlisted"');
    }
    updates.status = body.status;
  }

  // 公開範囲の変更（#1109）。限定公開 → 全体公開に広げるときは、全体公開に
  // 必要な属性・著者名・CC BY 同意（body か既存値）が揃っていることを要求する。
  if (body.visibility !== undefined) {
    if (body.visibility !== 'public' && body.visibility !== 'limited') {
      throw new ValidationError('visibility must be "public" or "limited"');
    }
    const currentVisibility = (item.visibility as string) || 'public';
    if (body.visibility === 'public' && currentVisibility !== 'public') {
      if (body.licenseConsent !== true) {
        throw new ValidationError('licenseConsent (CC BY 4.0) is required to make it public');
      }
      // `??` だと body の明示的な null（= クリア）が既存値へ巻き戻る
      // （例: 発展フォームでコマ数を空にしても旧値が残る）。他の per-field
      // ブロックと同じ「undefined のときだけ既存値」で合成する。
      Object.assign(updates, validateSharedAttributes({
        schoolLevel: body.schoolLevel !== undefined ? body.schoolLevel : item.schoolLevel,
        subject: body.subject !== undefined ? body.subject : item.subject,
        grades: body.grades !== undefined ? body.grades : item.grades,
        tags: body.tags !== undefined ? body.tags : item.tags,
        lessonCount: body.lessonCount !== undefined ? body.lessonCount : item.lessonCount,
      } as Record<string, unknown>));
      Object.assign(updates, validateAuthorProfile({
        authorName: body.authorName !== undefined ? body.authorName : item.authorName,
        authorAffiliation: body.authorAffiliation !== undefined
          ? body.authorAffiliation
          : item.authorAffiliation,
      }));
      updates.visibility = 'public';
    } else if (body.visibility === 'limited' && currentVisibility !== 'limited') {
      updates.visibility = 'limited';
      if (!item.passcode) {
        const pc = await generateUniqueSharedPasscode();
        if (!pc) {
          return { statusCode: 500, body: JSON.stringify({ error: 'Failed to generate a unique passcode' }) };
        }
        updates.passcode = pc;
      }
    }
  }

  // Optional content re-snapshot (D10, overwrite semantics): pull the
  // current pages/starter from one of the teacher's own classrooms.
  if (body.classroomId !== undefined) {
    if (typeof body.classroomId !== 'string' || !body.classroomId) {
      throw new ValidationError('classroomId must be a string');
    }
    const classroomResult = await docClient.send(new GetCommand({
      TableName: CLASSROOMS_TABLE,
      Key: { classroomId: body.classroomId },
    }));
    if (!classroomResult.Item || classroomResult.Item.status !== 'active') {
      throw new NotFoundError('Classroom not found');
    }
    if (!(await canManageViaGroup(classroomResult.Item, identity))) {
      throw new AuthError('Not authorized to share this classroom');
    }
    const assignment = classroomResult.Item.assignment as AssignmentContent | undefined;
    // A lesson-only assignment (#1597) has neither pages nor a starter but is still worth sharing.
    if (!hasAssignmentContent(classroomResult.Item) && !lessonSettingOf(classroomResult.Item)) {
      throw new ValidationError('This assignment has no content (pages, starter project or lesson) to share');
    }
    if (assignment?.starterKey) {
      const head = await s3Client.send(new HeadObjectCommand({
        Bucket: SUBMISSIONS_BUCKET,
        Key: assignment.starterKey,
      }));
      if ((head.ContentLength || 0) > SHARED_STARTER_MAX_BYTES) {
        throw new ValidationError(
          `Starter project exceeds the ${Math.floor(SHARED_STARTER_MAX_BYTES / (1024 * 1024))}MB limit`,
        );
      }
    }
    const { pages, starterKey, copies } = buildSharedSnapshot(assignment, sharedId);
    for (const { from, to } of copies) {
      await s3Client.send(new CopyObjectCommand({
        Bucket: SHARED_BUCKET,
        CopySource: `${SUBMISSIONS_BUCKET}/${encodeURIComponent(from)}`,
        Key: to,
      }));
    }
    // Best-effort cleanup of orphaned old objects (keys are content-unique).
    const oldContent = (item.content as AssignmentContent | undefined) || {};
    const newKeys = new Set([...pages.map(p => p.imageKey), starterKey].filter(Boolean));
    const oldKeys = [
      ...(oldContent.pages || []).map(p => p.imageKey),
      oldContent.starterKey,
    ].filter((key): key is string => !!key && !newKeys.has(key));
    await Promise.allSettled(oldKeys.map(key =>
      s3Client.send(new DeleteObjectCommand({ Bucket: SHARED_BUCKET, Key: key })),
    ));
    updates.content = { pages, starterKey };
    // Overwrite semantics: the lesson setting follows the source assignment too (#1597).
    const sourceLesson = lessonSettingOf(classroomResult.Item);
    if (sourceLesson) {
      updates.lesson = sourceLesson;
    } else if (lessonSettingOf(item)) {
      removes.push('lesson');
    }
    // ...and so does the standard assignment it was made from (#3035).
    const sourceStandard = standardSourceOf(classroomResult.Item);
    if (sourceStandard) {
      updates.standardSource = sourceStandard;
    } else if (item.standardSource !== undefined) {
      removes.push('standardSource');
    }
  }

  const expressionParts: string[] = [];
  const expressionValues: Record<string, unknown> = {};
  const expressionNames: Record<string, string> = {};
  let i = 0;
  for (const [key, value] of Object.entries(updates)) {
    expressionNames[`#attr${i}`] = key;
    expressionValues[`:val${i}`] = value;
    expressionParts.push(`#attr${i} = :val${i}`);
    i++;
  }
  const result = await docClient.send(new UpdateCommand({
    TableName: SHARED_ASSIGNMENTS_TABLE,
    Key: { sharedId },
    UpdateExpression: `SET ${expressionParts.join(', ')}${removes.length ? ` REMOVE ${removes.join(', ')}` : ''}`,
    ExpressionAttributeNames: expressionNames,
    ExpressionAttributeValues: expressionValues,
    ReturnValues: 'ALL_NEW',
  }));

  return {
    statusCode: 200,
    body: JSON.stringify(mapSharedSummary(result.Attributes || {}, { includePasscode: true })),
  };
}

async function handleUnlistSharedAssignment(
  identity: TeacherIdentity, sharedId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const item = await getSharedItem(sharedId);
  if (!item || item.authorSub !== identity.sub) {
    throw new NotFoundError('Shared assignment not found');
  }
  await docClient.send(new UpdateCommand({
    TableName: SHARED_ASSIGNMENTS_TABLE,
    Key: { sharedId },
    UpdateExpression: 'SET #status = :status, updatedAt = :now',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: { ':status': 'unlisted', ':now': new Date().toISOString() },
  }));
  return { statusCode: 204, body: '' };
}

async function handleReportSharedAssignment(
  identity: TeacherIdentity, sharedId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const reason = body.reason;
  if (typeof reason !== 'string' || reason.trim().length === 0 ||
      reason.trim().length > MAX_SHARED_REPORT_REASON_LENGTH) {
    throw new ValidationError(`reason is required (at most ${MAX_SHARED_REPORT_REASON_LENGTH} characters)`);
  }
  const item = await getSharedItem(sharedId);
  if (!item || item.status !== 'published') {
    throw new NotFoundError('Shared assignment not found');
  }

  await checkSharedDailyLimit('report', identity.sub, REPORT_DAILY_LIMIT);

  await docClient.send(new PutCommand({
    TableName: SHARED_REPORTS_TABLE,
    Item: {
      sharedId,
      reportId: crypto.randomUUID(),
      reason: reason.trim(),
      // Internal only (abuse tracing) — never returned by any endpoint.
      reporterSub: identity.sub,
      createdAt: new Date().toISOString(),
      ttl: Math.floor(Date.now() / 1000) + SHARED_REPORT_TTL_SECONDS,
    },
  }));

  return { statusCode: 201, body: JSON.stringify({}) };
}

// --- お知らせ (notification center, EPIC #1111) ---
// Items are written by the admin stack with this shape:
//   { teacherSub, notificationId (createdAt-prefixed for chronological SK),
//     type, title, body, link?, createdBy, createdAt, ttl }
// This API is deliberately read-only for teachers (list + mark-read): the
// single writer stays on the admin side, so notices cannot be forged from
// the editor.
// 全員へのお知らせ（issue #5143）は同じ表の別のパーティションに置く（形は broadcast-lib.ts）。

/** ClassroomNotifications の 1 つのパーティションを、新しい順に全部読む。 */
const queryNotificationPartition = (partition: string): Promise<Record<string, unknown>[]> =>
  queryAll({
    TableName: NOTIFICATIONS_TABLE,
    KeyConditionExpression: 'teacherSub = :sub',
    ExpressionAttributeValues: { ':sub': partition },
    ScanIndexForward: false,
  });

/** いま出している全員へのお知らせの本体（新しい順）。 */
async function loadActiveBroadcasts(): Promise<Record<string, unknown>[]> {
  const now = Date.now();
  return (await queryNotificationPartition(BROADCAST_PARTITION)).filter(item => isBroadcastActive(item, now));
}

/** 先生に出す全員へのお知らせ。読めなかったときは null（空の配列は「いま出すものが無い」）。 */
async function listBroadcastsFor(identity: TeacherIdentity): Promise<TeacherBroadcast[] | null> {
  try {
    const [items, marks] = await Promise.all([
      loadActiveBroadcasts(),
      queryNotificationPartition(broadcastReadPartition(identity.sub)),
    ]);
    const markById = new Map(marks.map(mark => [mark.notificationId, mark]));
    return items.map(item => toTeacherBroadcast(item, markById.get(item.notificationId)));
  } catch (err) {
    // 足した読み取りの失敗で、これまでの受信箱まで読めなくしない（fail-open）。
    // 画面は結果を覚えるので、「お知らせ無し」と取りちがえて大事なお知らせを消さないよう null で知らせる。
    console.error('Failed to load broadcasts:', err);
    return null;
  }
}

/** 自分宛ての個別のお知らせ（sub の受信箱と、共同の先生としてメールに届いた分）を新しい順に読む。 */
async function loadInbox(identity: TeacherIdentity): Promise<Record<string, unknown>[]> {
  const results = await Promise.all(inboxPartitions(identity.sub, identity.email).map(partition =>
    docClient.send(new QueryCommand({
      TableName: NOTIFICATIONS_TABLE,
      KeyConditionExpression: 'teacherSub = :sub',
      ExpressionAttributeValues: { ':sub': partition },
      // notificationId starts with the ISO createdAt → newest first.
      ScanIndexForward: false,
      Limit: NOTIFICATION_LIST_LIMIT,
    }))));
  return mergeInboxes(results.map(result => result.Items || []), NOTIFICATION_LIST_LIMIT);
}

/** 行き先の課題の id。課題に結びつかないお知らせは null。 */
const noticeClassroomId = (item: Record<string, unknown>): string | null => {
  const link = item.link as { kind?: unknown; classroomId?: unknown } | undefined;
  return link?.kind === 'classroom' && typeof link.classroomId === 'string' && link.classroomId
    ? link.classroomId
    : null;
};

/**
 * もう管理していない課題のお知らせを除く（#5980）。行は消さないので、管理に戻ればまた出る。
 *
 * 除くのは、管理外と分かったものだけ。課題かクラスの行がもう無いものは残す。
 * 行が残っていれば、アーカイブ・削除済みでも、その持ち主と共同の先生で決める。
 * @throws 課題かクラスを読めなかったとき（出すと、外れた先生にまた見えてしまう）
 */
async function withoutUnmanaged(
  inbox: Record<string, unknown>[],
  identity: TeacherIdentity,
): Promise<Record<string, unknown>[]> {
  const fields = ['teacherSub', 'coTeacherEmails', 'groupId'];
  const unique = (ids: unknown[]): string[] =>
    [...new Set(ids.filter((id): id is string => typeof id === 'string' && id !== ''))];

  const classrooms = await batchGetAll(
    CLASSROOMS_TABLE,
    unique(inbox.map(noticeClassroomId)).map(classroomId => ({ classroomId })),
    { fields: ['classroomId', ...fields], requireAll: true },
  );
  const notDirect = classrooms.filter(classroom => !canManageClassroom(classroom, identity));
  const groups = await batchGetAll(
    GROUPS_TABLE,
    unique(notDirect.map(classroom => classroom.groupId)).map(groupId => ({ groupId })),
    { fields, requireAll: true },
  );
  const groupById = new Map(groups.map(group => [group.groupId, group]));

  const unmanaged = new Set(notDirect.filter(({ groupId }) => {
    if (!groupId) return true;
    const group = groupById.get(groupId);
    return group !== undefined && !canManageGroup(group, identity);
  }).map(classroom => classroom.classroomId));
  return inbox.filter(item => !unmanaged.has(noticeClassroomId(item)));
}

/** 先生に見せる個別のお知らせ。管理しているかを読めなかったときは null（画面は前の結果を使い続ける）。 */
async function listInboxFor(identity: TeacherIdentity): Promise<Record<string, unknown>[] | null> {
  const inbox = await loadInbox(identity);
  try {
    return await withoutUnmanaged(inbox, identity);
  } catch (err) {
    console.error('Failed to check who manages the notified classrooms:', err);
    return null;
  }
}

async function handleListNotifications(
  identity: TeacherIdentity,
): Promise<APIGatewayProxyStructuredResultV2> {
  const [inbox, broadcasts] = await Promise.all([listInboxFor(identity), listBroadcastsFor(identity)]);
  if (!inbox) {
    return { statusCode: 200, body: JSON.stringify({ notifications: null, unreadCount: null, broadcasts }) };
  }
  const notifications = inbox.map(item => ({
    notificationId: item.notificationId,
    type: item.type || 'admin_message',
    title: item.title,
    body: item.body || null,
    link: item.link || null,
    readAt: item.readAt || null,
    createdAt: item.createdAt,
  }));
  // unreadCount は受信箱だけの数。broadcasts を知らない古い画面のバッジを変えないため。
  const unreadCount = notifications.filter(n => !n.readAt).length;
  return { statusCode: 200, body: JSON.stringify({ notifications, unreadCount, broadcasts }) };
}

async function handleMarkNotificationsRead(
  identity: TeacherIdentity,
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  // A top-level JSON array would read `body.notificationIds` as undefined and
  // silently take the mark-all path — reject it explicitly (review finding).
  if (Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object');
  }
  let ids: string[];
  if (body.notificationIds === undefined || body.notificationIds === null) {
    // No explicit ids = mark everything currently unread, bounded by the
    // same window the list endpoint shows, so "open panel → clear badge"
    // stays consistent with what the teacher actually saw. 管理しているかを
    // 読めなければ 500 で返す（見せていないお知らせまで既読にしない）。
    ids = (await withoutUnmanaged(await loadInbox(identity), identity))
      .filter(item => !item.readAt)
      .map(item => String(item.notificationId));
  } else if (
    Array.isArray(body.notificationIds) &&
    body.notificationIds.length <= NOTIFICATION_LIST_LIMIT &&
    // Length-bound each id so a garbage id fails as 400, not as a DynamoDB
    // ValidationException → 500 (real ids are ~61 chars: ISO + '#' + UUID).
    body.notificationIds.every(id => typeof id === 'string' && id.length <= 200)
  ) {
    ids = body.notificationIds as string[];
  } else {
    throw new ValidationError(
      `notificationIds must be an array of at most ${NOTIFICATION_LIST_LIMIT} strings`,
    );
  }

  const now = new Date().toISOString();
  const partitions = inboxPartitions(identity.sub, identity.email);
  let updated = 0;
  for (const notificationId of ids) {
    // 同じお知らせが sub とメールの両方に届いていることがある。両方に付け、1 件と数える。
    const marked = await Promise.all(partitions.map(async (teacherSub) => {
      try {
        await docClient.send(new UpdateCommand({
          TableName: NOTIFICATIONS_TABLE,
          // The key is built from the caller's own identity, so a teacher can
          // never touch another teacher's rows regardless of the ids sent.
          Key: { teacherSub, notificationId },
          UpdateExpression: 'SET readAt = if_not_exists(readAt, :now)',
          // Never create phantom rows for ids that don't exist (TTL races).
          ConditionExpression: 'attribute_exists(notificationId)',
          ExpressionAttributeValues: { ':now': now },
        }));
        return true;
      } catch (err) {
        if ((err as { name?: string }).name !== 'ConditionalCheckFailedException') throw err;
        return false;
      }
    }));
    if (marked.includes(true)) updated += 1;
  }
  return { statusCode: 200, body: JSON.stringify({ updated }) };
}

/**
 * POST /notifications/broadcasts/mark — 全員へのお知らせに、自分の「読んだ」「閉じた」の印を付ける。
 * 印を付けられるのは、いま出しているお知らせだけ。ほかの id は黙って飛ばす（既読の API と同じ）。
 */
async function handleMarkBroadcasts(
  identity: TeacherIdentity,
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const { notificationIds } = body;
  if (
    !Array.isArray(notificationIds) ||
    notificationIds.length === 0 ||
    notificationIds.length > NOTIFICATION_LIST_LIMIT ||
    !notificationIds.every(id => typeof id === 'string' && id.length <= 200)
  ) {
    throw new ValidationError(
      `notificationIds must be a non-empty array of at most ${NOTIFICATION_LIST_LIMIT} strings`,
    );
  }
  // 印は付けるだけで外せない。false を黙って無視すると外れたように見えるので 400 にする。
  const flags = [body.read, body.dismissed].filter(flag => flag !== undefined);
  if (flags.length === 0 || flags.some(flag => flag !== true)) {
    throw new ValidationError('read or dismissed must be true');
  }
  const marks = [
    ...(body.read ? ['readAt = if_not_exists(readAt, :now)'] : []),
    ...(body.dismissed ? ['dismissedAt = if_not_exists(dismissedAt, :now)'] : []),
  ];

  const ids = new Set(notificationIds);
  const targets = (await loadActiveBroadcasts()).filter(item => ids.has(item.notificationId));
  const now = new Date().toISOString();
  await Promise.all(targets.map(item => docClient.send(new UpdateCommand({
    TableName: NOTIFICATIONS_TABLE,
    // キーは自分の印のパーティションに固定。お知らせの本体にも、ほかの先生の印にも届かない。
    Key: { teacherSub: broadcastReadPartition(identity.sub), notificationId: item.notificationId },
    UpdateExpression: `SET ${marks.join(', ')}, #ttl = :ttl`,
    ExpressionAttributeNames: { '#ttl': 'ttl' },
    ExpressionAttributeValues: { ':now': now, ':ttl': broadcastMarkTtl(item) },
  }))));
  return { statusCode: 200, body: JSON.stringify({ updated: targets.length }) };
}

// --- 作品をスマホで見せる (EPIC #5707 / #5778) ---
// 共有の表（ClassroomPlayShares）は、鍵 `shareKey` で 3 種類の行を持つ。
//   seat:<classSeatId> / teacher:<sub> … 記録の本体。1 人に 1 行なので、出し直すと上書きされる
//   id:<QR の値> / code:<合言葉>       … 本体を指すだけの行（ownerKey と shareId）
// 開くときは、指す行の shareId が本体と同じかを見る。古い QR・合言葉は、行が残っていても開けない。

/** どんな理由でも同じ返事（A9: 開けない理由を、開く人に教えない）。 */
const playUnavailable = (): APIGatewayProxyStructuredResultV2 => ({
  statusCode: 404,
  body: JSON.stringify({ error: 'This project cannot be opened now', reason: 'unavailable' }),
});

/** 共有の表の 1 行を読む。消した・出し直した直後に古い行を読まないよう、強い整合性で読む。 */
async function getPlayShareRow(shareKey: string): Promise<Record<string, unknown> | undefined> {
  const result = await docClient.send(new GetCommand({
    TableName: PLAY_SHARES_TABLE, Key: { shareKey }, ConsistentRead: true,
  }));
  return result?.Item;
}

/** 席の行を、強い整合性で読む。 */
async function getSeatRow(classroomId: string, memberId: string): Promise<Record<string, unknown> | undefined> {
  const result = await docClient.send(new GetCommand({
    TableName: MEMBERSHIPS_TABLE, Key: { classroomId, memberId }, ConsistentRead: true,
  }));
  return result?.Item;
}

/** その共有のものであるときだけ、行を消す。消したら true。 */
async function deletePlayShareRow(shareKey: string, shareId: string): Promise<boolean> {
  try {
    await docClient.send(new DeleteCommand({
      TableName: PLAY_SHARES_TABLE,
      Key: { shareKey },
      ConditionExpression: 'shareId = :id',
      ExpressionAttributeValues: { ':id': shareId },
    }));
    return true;
  } catch (err) {
    if ((err as { name?: string })?.name === 'ConditionalCheckFailedException') return false;
    throw err;
  }
}

/** 使えなくなった共有の、指す行と作品のファイルを消す。失敗しても開けないことは変わらない（TTL と lifecycle が消す）。 */
async function cleanUpPlayShare(share: Record<string, unknown>): Promise<void> {
  const shareId = share.shareId as string;
  const results = await Promise.allSettled([
    deletePlayShareRow(`id:${shareId}`, shareId),
    deletePlayShareRow(`code:${share.code}`, shareId),
    s3Client.send(new DeleteObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: playShareObjectKey(shareId) })),
  ]);
  for (const result of results) {
    if (result.status === 'rejected') console.error('play share clean-up failed (ignored):', result.reason);
  }
}

/** 共有を止める: 先に本体を消して開けなくし、そのあとで残りを片づける。 */
async function revokePlayShare(share: Record<string, unknown>): Promise<void> {
  if (await deletePlayShareRow(share.shareKey as string, share.shareId as string)) {
    await cleanUpPlayShare(share);
  }
}

/**
 * 生徒がクラスから出た・先生が席を空けたとき、その生徒の共有を止める。
 * 出した課題の席なら、開くときの確かめでも止まる。ここが要るのは、課題を移ったあとで出たとき
 * （前の課題の行は残るので、開くときには分からない）。移る前に残った行を片づけただけなら、
 * 生徒はまだクラスにいるので、ほかの課題で出したものは止めない。
 * 付随の書き込みなので、失敗しても、出る・席を空けることは成功させる。
 * @param row - 消える前の席の行
 */
async function revokePlayShareOfSeat(row: Record<string, unknown> | undefined): Promise<void> {
  if (!row || typeof row.memberId !== 'string') return;
  try {
    const share = await getPlayShareRow(playShareOwnerKeyOfSeat(row));
    if (share && (share.classroomId === row.classroomId || typeof row.movedAt !== 'string')) {
      await revokePlayShare(share);
    }
  } catch (err) {
    console.error('play share revoke failed (ignored):', err);
  }
}

/** 出す人（生徒か先生）を確かめる。 */
async function identifyPlayShareOwner(rawToken: string, classroomId: string): Promise<
  { role: 'teacher'; ownerKey: string; identity: TeacherIdentity }
  | { role: 'student'; ownerKey: string; seat: Record<string, unknown> }
> {
  if (isTeacherToken(rawToken)) {
    const identity = await verifyTeacherIdToken(rawToken);
    return { role: 'teacher', ownerKey: playShareOwnerKeyOfTeacher(identity.sub), identity };
  }
  const session = await verifySessionToken(rawToken);
  if (session.classroomId !== classroomId) {
    throw new AuthError('Session does not match this classroom');
  }
  // verifySessionToken は遅れのある GSI を読むので、席の行そのもので確かめなおす。
  const seat = await getSeatRow(classroomId, session.memberId);
  if (!seat || !isOwnLiveSeatRow(seat, rawToken)) {
    throw new AuthError('Invalid or expired session token');
  }
  return { role: 'student', ownerKey: playShareOwnerKeyOfSeat(seat), seat };
}

/** 出す・確定してよいかを確かめて、出す人を返す。 */
async function authorizePlayShare(rawToken: string, classroomId: string) {
  const owner = await identifyPlayShareOwner(rawToken, classroomId);
  const { Item: classroom } = await docClient.send(new GetCommand({
    TableName: CLASSROOMS_TABLE, Key: { classroomId },
  }));
  if (owner.role === 'teacher' && (!classroom || !(await canManageViaGroup(classroom, owner.identity)))) {
    throw new AuthError('Not authorized to share from this classroom');
  }
  if (!classroom || !isLiveAssignment(classroom, Math.floor(Date.now() / 1000))) {
    throw new NotFoundError('This classroom is no longer active');
  }
  if (!isPlayShareAllowed(await getOwningGroup(classroom), Date.now())) {
    throw new PlayShareDisabledError();
  }
  return owner;
}

/** 使われていない合言葉を作って押さえる。期限の切れた行は、TTL が消す前でも使い直す。 */
async function reservePlayCode(pointer: { ownerKey: string; shareId: string; ttl: number }): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode(PLAY_CODE_LENGTH);
    try {
      await docClient.send(new PutCommand({
        TableName: PLAY_SHARES_TABLE,
        Item: { shareKey: `code:${code}`, ...pointer },
        ConditionExpression: 'attribute_not_exists(shareKey) OR #ttl < :now',
        ExpressionAttributeNames: { '#ttl': 'ttl' },
        ExpressionAttributeValues: { ':now': Math.floor(Date.now() / 1000) },
      }));
      return code;
    } catch (err) {
      if ((err as { name?: string })?.name !== 'ConditionalCheckFailedException') throw err;
    }
  }
  throw new Error('Could not reserve a play code');
}

/** POST /classrooms/{classroomId}/play-share — 出す。前に出したものは、この時点で開けなくなる。 */
async function handleCreatePlayShare(
  rawToken: string, classroomId: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const projectName = validateProjectName(body.projectName);
  const { size } = body;
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > MAX_PLAY_SHARE_BYTES) {
    throw new ValidationError(`size must be between 1 and ${MAX_PLAY_SHARE_BYTES} bytes`);
  }
  const owner = await authorizePlayShare(rawToken, classroomId);
  if (!allowPlayShareCreate(owner.ownerKey)) throw new TooManyRequestsError();

  const shareId = crypto.randomBytes(16).toString('base64url');
  const seconds = requestedPlayShareSeconds(STAGE, PLAY_SHARE_SECONDS, body.expiresInSeconds);
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = nowSec + PLAY_SHARE_CONFIRM_SECONDS + seconds + 60;
  // 大きさを署名に入れるので、ちがう大きさのファイルは S3 が受け取らない。
  const uploadUrl = await getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: SUBMISSIONS_BUCKET,
      Key: playShareObjectKey(shareId),
      ContentType: 'application/octet-stream',
      ContentLength: size,
    }),
    { expiresIn: PLAY_SHARE_UPLOAD_URL_SECONDS },
  );
  const pointer = { ownerKey: owner.ownerKey, shareId, ttl };
  const [code] = await Promise.all([
    reservePlayCode(pointer),
    docClient.send(new PutCommand({
      TableName: PLAY_SHARES_TABLE, Item: { shareKey: `id:${shareId}`, ...pointer },
    })),
  ]);
  const seat = owner.role === 'student' ? owner.seat : undefined;
  const status: PlayShareStatus = 'uploading';
  const put = await docClient.send(new PutCommand({
    TableName: PLAY_SHARES_TABLE,
    Item: {
      shareKey: owner.ownerKey,
      shareId,
      code,
      // スマホとつなぐメッシュの、この QR コードだけのドメイン（#6021）。出し直すと変わる。
      meshDomain: newPlayMeshDomain(),
      role: owner.role,
      classroomId,
      // 開くたびに、同じ生徒が座り続けているかを見るための写し。
      memberId: seat?.memberId,
      classSeatId: seat?.classSeatId,
      joinedAt: seat?.joinedAt,
      projectName,
      status,
      seconds,
      issuedAt: Date.now(),
      confirmBefore: Date.now() + PLAY_SHARE_CONFIRM_SECONDS * 1000,
      ttl,
    },
    ReturnValues: 'ALL_OLD',
  }));
  if (put?.Attributes) await cleanUpPlayShare(put.Attributes);

  return { statusCode: 201, body: JSON.stringify({ shareId, uploadUrl }) };
}

/** POST /classrooms/{classroomId}/play-share/{shareId}/complete — 置いた作品を確かめて、開けるようにする。 */
async function handleCompletePlayShare(
  rawToken: string, classroomId: string, shareId: string,
): Promise<APIGatewayProxyStructuredResultV2> {
  const { ownerKey } = await authorizePlayShare(rawToken, classroomId);
  const issued = (item: Record<string, unknown>): APIGatewayProxyStructuredResultV2 => ({
    statusCode: 200,
    body: JSON.stringify({
      shareId,
      code: item.code,
      projectName: item.projectName,
      // この項目ができる前に出した記録には無い（JSON に出ない）。
      meshDomain: item.meshDomain,
      expiresAt: new Date(item.expiresAt as number).toISOString(),
    }),
  });
  const usable = (item: Record<string, unknown> | undefined): item is Record<string, unknown> =>
    !!item && item.shareId === shareId && item.classroomId === classroomId
    && Date.now() < ((item.status === 'ready' ? item.expiresAt : item.confirmBefore) as number);

  const share = await getPlayShareRow(ownerKey);
  if (!usable(share)) throw new NotFoundError('Play share not found');
  if (share.status === 'ready') return issued(share);

  const object = await headPlayShareObject(shareId);
  if (!object) throw new ConflictError('The project file has not been uploaded');
  if (!object.ETag || !object.ContentLength || object.ContentLength > MAX_PLAY_SHARE_BYTES) {
    await revokePlayShare(share);
    throw new ValidationError(`The project file must be ${MAX_PLAY_SHARE_BYTES} bytes or less`);
  }
  const status: PlayShareStatus = 'ready';
  const ready = {
    status, etag: object.ETag, size: object.ContentLength, expiresAt: Date.now() + (share.seconds as number) * 1000,
  };
  try {
    await docClient.send(new UpdateCommand({
      TableName: PLAY_SHARES_TABLE,
      Key: { shareKey: ownerKey },
      UpdateExpression: 'SET #st = :ready, etag = :etag, #size = :size, expiresAt = :exp',
      ConditionExpression: 'shareId = :id AND #st = :uploading',
      ExpressionAttributeNames: { '#st': 'status', '#size': 'size' },
      ExpressionAttributeValues: {
        ':ready': ready.status, ':etag': ready.etag, ':size': ready.size, ':exp': ready.expiresAt,
        ':id': shareId, ':uploading': 'uploading',
      },
    }));
  } catch (err) {
    if ((err as { name?: string })?.name !== 'ConditionalCheckFailedException') throw err;
    // 同時に確定した（同じ返事をする）か、出し直した・やめた。
    const again = await getPlayShareRow(ownerKey);
    if (usable(again) && again.status === 'ready') return issued(again);
    throw new NotFoundError('Play share not found');
  }
  return issued({ ...share, ...ready });
}

/** DELETE /classrooms/{classroomId}/play-share — 自分が見せているものをやめる（無くても 204）。 */
async function handleStopPlayShare(rawToken: string, classroomId: string): Promise<APIGatewayProxyStructuredResultV2> {
  // やめるのは、設定が切・課題が終わったあとでもできる（自分のものだけ）。
  const { ownerKey } = await identifyPlayShareOwner(rawToken, classroomId);
  const share = await getPlayShareRow(ownerKey);
  if (share) await revokePlayShare(share);
  return { statusCode: 204, body: '' };
}

async function headPlayShareObject(shareId: string) {
  try {
    return await s3Client.send(new HeadObjectCommand({
      Bucket: SUBMISSIONS_BUCKET, Key: playShareObjectKey(shareId),
    }));
  } catch (err) {
    if (isS3NotFound(err)) return null;
    throw err;
  }
}

/** QR の値か合言葉の行から、いま開ける共有を読む。開けなければ null。 */
async function findOpenablePlayShare(pointerKey: string): Promise<Record<string, unknown> | null> {
  const pointer = await getPlayShareRow(pointerKey);
  if (!pointer) return null;
  const shareId = pointer.shareId as string;
  const share = await getPlayShareRow(pointer.ownerKey as string);
  if (!share || share.shareId !== shareId) return null;
  const [classroom, membership] = await Promise.all([
    docClient.send(new GetCommand({
      TableName: CLASSROOMS_TABLE, Key: { classroomId: share.classroomId }, ConsistentRead: true,
    })).then(r => r.Item),
    share.role === 'student'
      ? getSeatRow(share.classroomId as string, share.memberId as string)
      : Promise.resolve(undefined),
  ]);
  const group = classroom && await getOwningGroup(classroom, true);
  if (!isPlayShareOpenable({ share, shareId, classroom, group, membership, nowMs: Date.now() })) return null;
  // 確定のあとに置きかえられた作品は開かせない。
  const object = await headPlayShareObject(shareId);
  return object && object.ETag === share.etag ? share : null;
}

/**
 * POST /play/open・/play/start（QR）と /play/code/open・/play/code/start（合言葉）。参加もログインも要らない。
 * open は題と期限だけを返し、start（［はじめる］）は作品を受け取る URL と、メッシュのドメインも返す。
 */
async function handlePlay(
  by: 'id' | 'code', start: boolean, sourceIp: string, body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (!(by === 'code' ? allowPlayByCode : allowPlayById)(sourceIp)) throw new TooManyRequestsError();
  const value = by === 'code' ? normalizePlayCode(body.code) : (isPlayShareId(body.id) ? body.id : null);
  const share = value && await findOpenablePlayShare(`${by}:${value}`);
  if (!share) return playUnavailable();

  const expiresAt = share.expiresAt as number;
  const opened = { projectName: share.projectName, expiresAt: new Date(expiresAt).toISOString() };
  if (!start) return { statusCode: 200, body: JSON.stringify(opened) };
  const remaining = Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000));
  const projectUrl = await getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: SUBMISSIONS_BUCKET, Key: playShareObjectKey(share.shareId as string) }),
    { expiresIn: Math.min(PLAY_SHARE_DOWNLOAD_URL_SECONDS, remaining) },
  );
  return { statusCode: 200, body: JSON.stringify({ ...opened, projectUrl, meshDomain: share.meshDomain }) };
}

// --- Main handler ---

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
  const origin = event.headers?.origin;
  const corsHeaders = getCorsHeaders(origin);

  // OPTIONS preflight
  if (event.requestContext.http.method === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders, body: '' };
  }

  try {
    const method = event.requestContext.http.method;
    const path = event.requestContext.http.path;
    const body = event.body ? JSON.parse(event.body) : {};

    let result: APIGatewayProxyStructuredResultV2;

    // Route matching
    if (method === 'POST' && path === '/classrooms') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleCreateClassroom(identity, body);

    } else if (method === 'GET' && path === '/classrooms') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const includeArchivedParam = event.queryStringParameters?.includeArchived;
      const includeArchived = includeArchivedParam === '1' || includeArchivedParam === 'true';
      result = await handleListClassrooms(identity, includeArchived);

    } else if (method === 'POST' && path === '/classrooms/join') {
      const sourceIp = event.requestContext.http.sourceIp || 'unknown';
      result = await handleJoinClassroom(sourceIp, body);

    } else if (method === 'POST' && path === '/classrooms/lookup') {
      const sourceIp = event.requestContext.http.sourceIp || 'unknown';
      result = await handleLookupClassroom(sourceIp, body);

    } else if (method === 'POST' && path === '/classrooms/lookup/kick-request') {
      // Student-initiated request to free up a seat occupied by someone else.
      // No auth header: the request only carries joinCode + seatNumber, and
      // the rate limiter prevents abuse. Approving/listing requires teacher
      // auth (separate routes below).
      const sourceIp = event.requestContext.http.sourceIp || 'unknown';
      result = await handleCreateKickRequest(sourceIp, body);

    } else if (method === 'POST' && path === '/classrooms/verify-session') {
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleVerifySession(token);

    // --- 作品をスマホで見せる (#5778)。開く側は参加もログインも要らない ---
    } else if (method === 'POST' && /^\/play\/(code\/)?(open|start)$/.test(path)) {
      const sourceIp = event.requestContext.http.sourceIp || 'unknown';
      result = await handlePlay(path.startsWith('/play/code/') ? 'code' : 'id', path.endsWith('/start'), sourceIp, body);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/play-share$/.test(path)) {
      // Student (session token) or teacher (ID token).
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleCreatePlayShare(token, event.pathParameters?.classroomId || '', body);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/play-share\/[^/]+\/complete$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleCompletePlayShare(
        token, event.pathParameters?.classroomId || '', event.pathParameters?.shareId || '',
      );

    } else if (method === 'DELETE' && /^\/classrooms\/[^/]+\/play-share$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleStopPlayShare(token, event.pathParameters?.classroomId || '');

    // --- お知らせ (notification center #1111) routes (own root path) ---
    } else if (method === 'GET' && path === '/notifications') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleListNotifications(identity);

    // --- Today's AI evaluation usage (#2448). Read-only. ---
    } else if (method === 'GET' && path === '/teacher/evaluation-quota') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleGetEvaluationQuota(identity);

    // --- Pending kick requests across the teacher's assignments (#1200) ---
    } else if (method === 'DELETE' && path === '/classrooms/lookup/kick-request') {
      // The waiting student gives up (#5375). No auth header, as above.
      const sourceIp = event.requestContext.http.sourceIp || 'unknown';
      const body = JSON.parse(event.body || '{}');
      result = await handleCancelKickRequest(sourceIp, body);
    } else if (method === 'GET' && path === '/kick-requests/pending') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleListPendingKickRequests(identity, event.queryStringParameters?.since || undefined);

    } else if (method === 'POST' && path === '/notifications/mark-read') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleMarkNotificationsRead(identity, body);

    } else if (method === 'POST' && path === '/notifications/broadcasts/mark') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleMarkBroadcasts(identity, body);

    // --- みんなの課題 (shared assignment library) routes (own root path) ---
    } else if (method === 'POST' && path === '/shared-assignments') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleShareAssignment(identity, body);

    } else if (method === 'POST' && path === '/shared-assignments/lookup') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleLookupSharedByPasscode(identity, body);

    } else if (method === 'POST' && path === '/shared-assignments/import-by-passcode') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleImportSharedByPasscode(identity, body);

    } else if (method === 'GET' && path === '/shared-assignments') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleListSharedAssignments(identity, event.queryStringParameters || {});

    } else if (method === 'POST' && /^\/shared-assignments\/[^/]+\/import$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const sharedId = event.pathParameters?.sharedId || '';
      result = await handleImportSharedAssignment(identity, sharedId, body);

    } else if (method === 'POST' && /^\/shared-assignments\/[^/]+\/report$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const sharedId = event.pathParameters?.sharedId || '';
      result = await handleReportSharedAssignment(identity, sharedId, body);

    } else if (method === 'GET' && /^\/shared-assignments\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const sharedId = event.pathParameters?.sharedId || '';
      result = await handleGetSharedAssignment(identity, sharedId);

    } else if (method === 'PATCH' && /^\/shared-assignments\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const sharedId = event.pathParameters?.sharedId || '';
      result = await handleUpdateSharedAssignment(identity, sharedId, body);

    } else if (method === 'DELETE' && /^\/shared-assignments\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const sharedId = event.pathParameters?.sharedId || '';
      result = await handleUnlistSharedAssignment(identity, sharedId);

    // --- Group (組) routes (own root path — no conflict with /classrooms) ---
    } else if (method === 'POST' && path === '/classroom-groups') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleCreateGroup(identity, body);

    } else if (method === 'GET' && path === '/classroom-groups') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleListGroups(identity);

    } else if (method === 'POST' && path === '/classroom-groups/migrate') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleMigrateGroups(identity);

    } else if (method === 'GET' && /^\/classroom-groups\/[^/]+\/google-course-access$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const accessToken = extractGoogleAccessToken(event.headers);
      const groupId = event.pathParameters?.groupId || '';
      result = await handleGetGoogleCourseAccess(identity, accessToken, groupId);

    } else if (method === 'PATCH' && /^\/classroom-groups\/[^/]+\/topics$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const groupId = event.pathParameters?.groupId || '';
      result = await handleUpdateGroupTopics(identity, groupId, body);

    } else if (method === 'GET' && /^\/classroom-groups\/[^/]+\/presence$/.test(path)) {
      // Teacher (ID token): which assignment each seat is in now (#2987).
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleGetGroupPresence(identity, event.pathParameters?.groupId || '');

    } else if (method === 'PATCH' && /^\/classroom-groups\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const groupId = event.pathParameters?.groupId || '';
      result = await handleUpdateGroup(identity, groupId, body);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/duplicate$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleDuplicateClassroom(identity, classroomId, body);

    // --- Google Classroom routes (must be before /classrooms/{classroomId}) ---
    } else if (method === 'GET' && path === '/classrooms/google-courses') {
      const token = extractBearerToken(event.headers?.authorization);
      await verifyTeacherIdToken(token);
      const accessToken = extractGoogleAccessToken(event.headers);
      result = await handleListGoogleCourses(accessToken);

    } else if (method === 'POST' && path === '/classrooms/google-import') {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const accessToken = extractGoogleAccessToken(event.headers);
      result = await handleImportGoogleClassroom(identity, accessToken, body);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleGetClassroom(identity, classroomId);

    } else if (method === 'PATCH' && /^\/classrooms\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleUpdateClassroom(identity, classroomId, body);

    } else if (method === 'DELETE' && /^\/classrooms\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleDeleteClassroom(identity, classroomId);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/co-teachers$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleListCoTeachers(identity, classroomId);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/co-teachers$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleAddCoTeacher(identity, classroomId, body);

    } else if (method === 'DELETE' && /^\/classrooms\/[^/]+\/co-teachers\/.+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      const email = event.pathParameters?.email || '';
      result = await handleRemoveCoTeacher(identity, classroomId, email);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/members$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleListMembers(identity, classroomId);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/kick-requests$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleListKickRequests(identity, classroomId);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/kick-requests\/[^/]+\/approve$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      const requestId = event.pathParameters?.requestId || '';
      result = await handleApproveKickRequest(identity, classroomId, requestId);

    } else if (method === 'DELETE' && /^\/classrooms\/[^/]+\/kick-requests\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      const requestId = event.pathParameters?.requestId || '';
      result = await handleRejectKickRequest(identity, classroomId, requestId);

    } else if (method === 'DELETE' && /^\/classrooms\/[^/]+\/members\/[^/]+$/.test(path)) {
      const classroomId = event.pathParameters?.classroomId || '';
      const memberId = event.pathParameters?.memberId || '';

      if (memberId === 'me') {
        // Student self-removal via sessionToken
        const token = extractBearerToken(event.headers?.authorization);
        const session = await verifySessionToken(token);
        if (session.classroomId !== classroomId) {
          throw new AuthError('Session does not match this classroom');
        }
        const left = await docClient.send(new DeleteCommand({
          TableName: MEMBERSHIPS_TABLE,
          Key: { classroomId, memberId: session.memberId },
          ReturnValues: 'ALL_OLD',
        }));
        // Leaving empties the seat: its unreturned submission stops counting (#1972).
        await adjustUnreturnedCountOnOccupancy(
          classroomId, session.memberId, isSeatOccupied(left?.Attributes), false,
        );
        await revokePlayShareOfSeat(left?.Attributes);
        result = { statusCode: 204 };
      } else {
        // Teacher removal via ID token
        const token = extractBearerToken(event.headers?.authorization);
        const identity = await verifyTeacherIdToken(token);
        result = await handleDeleteMember(identity, classroomId, memberId);
      }

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/evaluate$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleEvaluateSubmissions(identity, classroomId, body);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/grading$/.test(path)) {
      // Teacher (ID token): the assignment's grading (#2422).
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleGetGrading(identity, classroomId);

    } else if (method === 'PUT' && /^\/classrooms\/[^/]+\/grading$/.test(path)) {
      // Teacher (ID token): replace the provided parts of the grading (#2422).
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleSetGrading(identity, classroomId, body);

    } else if (method === 'PUT' && /^\/classrooms\/[^/]+\/assignment$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleSetAssignment(identity, classroomId, body);

    } else if (method === 'PATCH' && /^\/classrooms\/[^/]+\/assignment\/lesson-scoring$/.test(path)) {
      // Teacher (ID token): update only lesson.scoring (#1783).
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleSetLessonScoring(identity, classroomId, body);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/assignment$/.test(path)) {
      // Dual-auth (teacher ID token or student session token) — see handler.
      const token = extractBearerToken(event.headers?.authorization);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleGetAssignment(token, classroomId);

    } else if (method === 'PUT' && /^\/classrooms\/[^/]+\/lesson-progress$/.test(path)) {
      // Student-only (session token): upsert this seat's lesson progress (#1597).
      const token = extractBearerToken(event.headers?.authorization);
      const session = await verifySessionToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      if (session.classroomId !== classroomId) {
        throw new AuthError('Session does not match this classroom');
      }
      result = await handleUpsertLessonProgress(classroomId, session.memberId, session.joinedAt || '', body);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/lesson-progress$/.test(path)) {
      // Teacher (ID token): every seat's progress in one assignment (#1597).
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleListLessonProgress(identity, classroomId);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/submissions$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const session = await verifySessionToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      if (session.classroomId !== classroomId) {
        throw new AuthError('Session does not match this classroom');
      }
      result = await handleCreateSubmission(classroomId, session.memberId, body);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/submissions\/[^/]+\/complete$/.test(path)) {
      // Student-only (session token): confirm an uploaded submission (#2854).
      const token = extractBearerToken(event.headers?.authorization);
      const session = await verifySessionToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      if (session.classroomId !== classroomId) {
        throw new AuthError('Session does not match this classroom');
      }
      const submissionId = event.pathParameters?.submissionId || '';
      result = await handleCompleteSubmission(classroomId, session.memberId, submissionId);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/today-lesson$/.test(path)) {
      // Teacher (ID token): make the assignment today's lesson (📌 + lesson date = today JST) (#3812).
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      result = await handleMakeTodayLesson(identity, event.pathParameters?.classroomId || '');

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/class-assignments$/.test(path)) {
      // Student-only (session token): the class's assignments to pick from (#2987).
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleListClassAssignments(token, event.pathParameters?.classroomId || '');

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/my-class-submissions$/.test(path)) {
      // Student-only (session token): own seat's latest submission images per class assignment (#3814).
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleListMyClassSubmissions(token, event.pathParameters?.classroomId || '');

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/switch$/.test(path)) {
      // Student-only (session token): move to another assignment of the class (#2987).
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleSwitchClassroom(token, event.pathParameters?.classroomId || '', body);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/switch\/kick-request$/.test(path)) {
      // Student-only (session token): ask the teacher to free the seat in the target (#2987).
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleCreateSwitchKickRequest(
        event.requestContext.http.sourceIp, token, event.pathParameters?.classroomId || '', body,
      );

    } else if (method === 'DELETE' && /^\/classrooms\/[^/]+\/switch\/kick-request\/[^/]+$/.test(path)) {
      // Student-only (session token): stop waiting to move (#5375).
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleCancelSwitchKickRequest(
        token,
        event.pathParameters?.classroomId || '',
        event.pathParameters?.requestId || '',
        event.queryStringParameters?.toClassroomId,
      );

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/switch\/kick-request\/[^/]+$/.test(path)) {
      // Student-only (session token): watch that request (#2987).
      const token = extractBearerToken(event.headers?.authorization);
      result = await handleGetSwitchKickRequest(
        token,
        event.pathParameters?.classroomId || '',
        event.pathParameters?.requestId || '',
        event.queryStringParameters?.toClassroomId,
      );

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/peer-submissions$/.test(path)) {
      // Student-only (session token): classmates' submissions for peer view (#1239).
      const token = extractBearerToken(event.headers?.authorization);
      const session = await verifySessionToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      if (session.classroomId !== classroomId) {
        throw new AuthError('Session does not match this classroom');
      }
      result = await handleListPeerSubmissions(classroomId, session.memberId);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/continuable-submissions$/.test(path)) {
      // Student-only (session token): own submissions to continue from (#1201).
      const token = extractBearerToken(event.headers?.authorization);
      const session = await verifySessionToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      if (session.classroomId !== classroomId) {
        throw new AuthError('Session does not match this classroom');
      }
      result = await handleListContinuableSubmissions(classroomId, session.memberId);

    } else if (method === 'GET' && /^\/classrooms\/[^/]+\/submissions$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handleListSubmissions(identity, classroomId);

    } else if (method === 'PATCH' && /^\/classrooms\/[^/]+\/submissions\/[^/]+$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const classroomId = event.pathParameters?.classroomId || '';
      const submissionId = event.pathParameters?.submissionId || '';
      result = await handleUpdateSubmission(identity, classroomId, submissionId, body);

    } else if (method === 'POST' && /^\/classrooms\/[^/]+\/google-assignment$/.test(path)) {
      const token = extractBearerToken(event.headers?.authorization);
      const identity = await verifyTeacherIdToken(token);
      const accessToken = extractGoogleAccessToken(event.headers);
      const classroomId = event.pathParameters?.classroomId || '';
      result = await handlePostAssignment(identity, accessToken, classroomId, body);

    } else {
      result = { statusCode: 404, body: JSON.stringify({ error: 'Not found' }) };
    }

    return { ...result, headers: { ...corsHeaders, ...result.headers } };

  } catch (err) {
    console.error('Handler error:', err);

    if (err instanceof ValidationError || err instanceof LessonInputError || err instanceof StandardSourceInputError) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ error: err.message }) };
    }
    if (err instanceof AuthError) {
      return { statusCode: 401, headers: corsHeaders, body: JSON.stringify({ error: err.message }) };
    }
    if (err instanceof NotFoundError) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ error: err.message }) };
    }
    if (err instanceof ConflictError) {
      return { statusCode: 409, headers: corsHeaders, body: JSON.stringify({ error: err.message }) };
    }
    if (err instanceof SubmissionReplacedError) {
      return { statusCode: 409, headers: corsHeaders, body: JSON.stringify({ error: err.message, reason: 'submissionReplaced' }) };
    }
    if (err instanceof PlayShareDisabledError) {
      return { statusCode: 403, headers: corsHeaders, body: JSON.stringify({ error: err.message, reason: 'playShareDisabled' }) };
    }
    if (err instanceof TooManyRequestsError) {
      return { statusCode: 429, headers: corsHeaders, body: JSON.stringify({ error: err.message, reason: 'tooManyRequests' }) };
    }
    if (err instanceof PeerViewForbiddenError) {
      return { statusCode: 403, headers: corsHeaders, body: JSON.stringify({ error: err.message, reason: err.reason }) };
    }
    if (err instanceof KickedError) {
      return {
        statusCode: 410,
        headers: corsHeaders,
        body: JSON.stringify({
          error: err.message,
          reason: 'kicked',
          joinCode: err.joinCode,
          className: err.className,
          seatNumber: err.seatNumber,
          cause: err.cause,
        }),
      };
    }
    if (err instanceof GooglePostInProgressError) {
      return {
        statusCode: 409, headers: corsHeaders,
        body: JSON.stringify({ error: 'This assignment is being posted to Google Classroom.', reason: 'googlePostInProgress' }),
      };
    }
    if (err instanceof GooglePostUnknownError) {
      return {
        statusCode: 502, headers: corsHeaders,
        body: JSON.stringify({ error: 'Could not tell whether the assignment was posted to Google Classroom.', reason: 'googlePostUnknown' }),
      };
    }
    if (err instanceof GoogleAPIError) {
      const mapped = googleApiErrorResponse(err.statusCode, err.googleStatus, err.googleMessage, err.operation);
      return { ...mapped, headers: corsHeaders };
    }
    if (err instanceof SyntaxError) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ error: 'Invalid JSON body' }) };
    }

    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ error: 'Internal server error' }) };
  }
};
