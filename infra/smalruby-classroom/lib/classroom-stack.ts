import * as cdk from 'aws-cdk-lib/core';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigatewayv2Integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53Targets from 'aws-cdk-lib/aws-route53-targets';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as path from 'path';
import { Construct } from 'constructs';
import { EXPIRED_TAG_KEY, EXPIRED_TAG_VALUE, parseAfterExpiryRetentionDays } from '../lambda/retention-lib';
import { BROADCAST_PARTITION } from '../lambda/broadcast-lib';
import { DEFAULT_PLAY_SHARE_MINUTES, PLAY_SHARE_PREFIX } from '../lambda/play-share-lib';

import { resolveCorsOrigins } from './cors-origins';
import {
  ZONE_RECORDS_ID,
  ZoneRecords,
  resolveApiBaseDomain,
  resolveManageValidationRecord,
  resolveZoneName,
} from './zone-records';

export class ClassroomStack extends cdk.Stack {
  public readonly classroomsTable: dynamodb.Table;
  public readonly membershipsTable: dynamodb.Table;
  public readonly submissionsTable: dynamodb.Table;
  public readonly kickRequestsTable: dynamodb.Table;
  public readonly groupsTable: dynamodb.Table;
  public readonly coTeacherIndexTable: dynamodb.Table;
  public readonly sharedAssignmentsTable: dynamodb.Table;
  public readonly sharedReportsTable: dynamodb.Table;
  public readonly notificationsTable: dynamodb.Table;
  public readonly lessonProgressTable: dynamodb.Table;
  public readonly playSharesTable: dynamodb.Table;
  public readonly submissionsBucket: s3.Bucket;
  public readonly sharedBucket: s3.Bucket;
  public readonly api: apigatewayv2.HttpApi;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const stage = this.node.tryGetContext('stage') || process.env.STAGE || 'stg';
    const stageSuffix = stage === 'prod' ? '' : `-${stage}`;

    // CORS設定。非 prod ではローカル dev server の範囲（8601-8610）も許可する。
    const corsAllowOrigins = resolveCorsOrigins(
      stage,
      ['https://smalruby.app', 'https://smalruby.jp'],
      process.env.CORS_ALLOWED_ORIGINS,
    );
    const corsOriginsEnv = corsAllowOrigins.join(',');

    // Google Client ID for id_token verification
    const googleClientId = process.env.GOOGLE_CLIENT_ID || '';

    // Microsoft Client ID for id_token verification (optional)
    const microsoftClientId = process.env.MICROSOFT_CLIENT_ID || '';

    // Dev bypass token (stg only — allows skipping Google auth for automated testing)
    const devBypassToken = process.env.DEV_BYPASS_TOKEN || '';
    if (stage === 'prod' && devBypassToken) {
      throw new Error('DEV_BYPASS_TOKEN must not be set in production. Remove it from .env.prod.');
    }

    // Classroom TTL in days (default 365 — keeps assignments for the whole school
    // year so year-end evaluation can still read every submission; configurable via env)
    const classroomTtlDays = parseInt(process.env.CLASSROOM_TTL_DAYS || '365', 10);

    // Upper bound on any object in the submissions bucket, counted from when it
    // was written (issue #1053, EPIC #1049 D7). Must not be shorter than the
    // classroom TTL — the presigned download URLs assume the S3 object
    // outlives the metadata. The usual end is the after-expiry rules below.
    const archiveRetentionDays = parseInt(process.env.ARCHIVE_RETENTION_DAYS || '455', 10);
    if (archiveRetentionDays < classroomTtlDays) {
      throw new Error(
        `ARCHIVE_RETENTION_DAYS (${archiveRetentionDays}) must be >= CLASSROOM_TTL_DAYS (${classroomTtlDays}).`,
      );
    }

    // After expiry, delete-snapshots (ddb-archive/) and the files of expired
    // submissions / assignments are kept this many days so operators can still
    // restore on request, then go (issue #3280). The archiver marks the files
    // with a tag when their row goes; the snapshots are written at that moment.
    const afterExpiryRetentionDays = parseAfterExpiryRetentionDays(process.env.AFTER_EXPIRY_RETENTION_DAYS);

    // Tags
    cdk.Tags.of(this).add('Project', 'Classroom');
    cdk.Tags.of(this).add('Stage', stage);
    cdk.Tags.of(this).add('Service', 'Lambda');
    cdk.Tags.of(this).add('ManagedBy', 'CDK');

    // --- DynamoDB Tables ---

    // Classrooms table
    this.classroomsTable = new dynamodb.Table(this, 'ClassroomsTable', {
      tableName: `Classrooms${stageSuffix}`,
      partitionKey: {
        name: 'classroomId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      // Delete-snapshot stream for the archiver (issue #1053)
      stream: dynamodb.StreamViewType.OLD_IMAGE,
      timeToLiveAttribute: 'ttl',
    });

    // GSI: joinCode lookup (for student joining)
    this.classroomsTable.addGlobalSecondaryIndex({
      indexName: 'joinCode-index',
      partitionKey: {
        name: 'joinCode',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI: teacherSub lookup (for listing teacher's classes)
    this.classroomsTable.addGlobalSecondaryIndex({
      indexName: 'teacherSub-index',
      partitionKey: {
        name: 'teacherSub',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI: groupId lookup — every assignment filed under a class (組), whoever
    // created it. Replaces the `groupId IN (...)` Scan of the whole table
    // (#1146): a Scan is charged on the items read *before* the filter, so it
    // grows with the table, while this query only reads the matching rows.
    this.classroomsTable.addGlobalSecondaryIndex({
      indexName: 'groupId-index',
      partitionKey: {
        name: 'groupId',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    cdk.Tags.of(this.classroomsTable).add('ResourceType', 'DynamoDB');

    // Memberships table
    this.membershipsTable = new dynamodb.Table(this, 'MembershipsTable', {
      tableName: `ClassroomMemberships${stageSuffix}`,
      partitionKey: {
        name: 'classroomId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'memberId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      // Delete-snapshot stream for the archiver (issue #1053)
      stream: dynamodb.StreamViewType.OLD_IMAGE,
      timeToLiveAttribute: 'ttl',
    });

    // GSI: sessionToken lookup (for student submission auth)
    // rubytee relay（別スタック）も、この表名と GSI 名を決め打ちで Query して takeover の席を
    // 確かめる（#1317・読み取り専用）。表名や GSI 名を変えるときは relay の stack も直す。
    this.membershipsTable.addGlobalSecondaryIndex({
      indexName: 'sessionToken-index',
      partitionKey: {
        name: 'sessionToken',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    cdk.Tags.of(this.membershipsTable).add('ResourceType', 'DynamoDB');

    // Submissions table
    this.submissionsTable = new dynamodb.Table(this, 'SubmissionsTable', {
      tableName: `ClassroomSubmissions${stageSuffix}`,
      partitionKey: {
        name: 'classroomId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'submissionId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      // Delete-snapshot stream for the archiver (issue #1053)
      stream: dynamodb.StreamViewType.OLD_IMAGE,
      timeToLiveAttribute: 'ttl',
    });

    // GSI: lookup submissions by member
    this.submissionsTable.addGlobalSecondaryIndex({
      indexName: 'classroomId-memberId-index',
      partitionKey: {
        name: 'classroomId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'memberId',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    cdk.Tags.of(this.submissionsTable).add('ResourceType', 'DynamoDB');

    // Lesson progress table (#1597 / EPIC #1592) — one row per seat ×
    // assignment (PK classroomId, SK memberId = seat-NN). The row's ttl is
    // copied from the assignment, so it expires together with it, and its
    // REMOVEs are snapshotted by the archiver like the other data tables.
    this.lessonProgressTable = new dynamodb.Table(this, 'LessonProgressTable', {
      tableName: `ClassroomLessonProgress${stageSuffix}`,
      partitionKey: {
        name: 'classroomId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'memberId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      stream: dynamodb.StreamViewType.OLD_IMAGE,
      timeToLiveAttribute: 'ttl',
    });

    cdk.Tags.of(this.lessonProgressTable).add('ResourceType', 'DynamoDB');

    // Kick requests table — short-lived (1h TTL) records of students asking
    // the teacher to free up a specific seat. PK is classroomId; SK is the
    // requestId (UUID) so multiple pending requests for the same seat
    // coexist. A GSI on (classroomId, seatNumber) lets the approve handler
    // delete sibling requests for the same seat in one query after kick.
    this.kickRequestsTable = new dynamodb.Table(this, 'KickRequestsTable', {
      tableName: `ClassroomKickRequests${stageSuffix}`,
      partitionKey: {
        name: 'classroomId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'requestId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      timeToLiveAttribute: 'ttl',
    });

    this.kickRequestsTable.addGlobalSecondaryIndex({
      indexName: 'classroomId-seatNumber-index',
      partitionKey: {
        name: 'classroomId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'seatNumber',
        type: dynamodb.AttributeType.NUMBER,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    cdk.Tags.of(this.kickRequestsTable).add('ResourceType', 'DynamoDB');

    // Groups (組) table — the teacher-side organizing concept: one school
    // class that owns many lesson classrooms over the year. Carries no
    // student data, so it uses a long TTL (default 400 days ≈ school year +
    // buffer) instead of the 90-day classroom retention.
    this.groupsTable = new dynamodb.Table(this, 'GroupsTable', {
      tableName: `ClassroomGroups${stageSuffix}`,
      partitionKey: {
        name: 'groupId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      // Delete-snapshot stream for the archiver (issue #1053)
      stream: dynamodb.StreamViewType.OLD_IMAGE,
      timeToLiveAttribute: 'ttl',
    });

    this.groupsTable.addGlobalSecondaryIndex({
      indexName: 'teacherSub-index',
      partitionKey: {
        name: 'teacherSub',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    cdk.Tags.of(this.groupsTable).add('ResourceType', 'DynamoDB');

    // Co-teacher reverse index (#1146). DynamoDB cannot index a list
    // attribute, so "which assignments / classes is this email a co-teacher
    // of?" used to be answered by scanning the whole table with
    // `contains(coTeacherEmails, :email)` — a read that grows with the table
    // even though the answer is a handful of rows. This table keeps one row
    // per (co-teacher email × resource), written whenever a co-teacher list
    // changes, so the lookup becomes a Query on the email.
    //
    // Rows carry the ttl of the resource they point at, so they expire with
    // it. A stale row is harmless: the reader fetches the real item and skips
    // the ones that are gone.
    this.coTeacherIndexTable = new dynamodb.Table(this, 'CoTeacherIndexTable', {
      tableName: `ClassroomCoTeacherIndex${stageSuffix}`,
      partitionKey: {
        name: 'coTeacherEmail',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'resourceKey',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      timeToLiveAttribute: 'ttl',
    });

    cdk.Tags.of(this.coTeacherIndexTable).add('ResourceType', 'DynamoDB');

    // --- みんなの課題 (shared assignment library, EPIC #1066) ---
    // Shared items are nationwide teacher contributions: permanent (no TTL)
    // and RETAINed in prod so a stack replacement can never destroy them
    // (deliberately different from the DESTROY classroom tables).

    const sharedRemovalPolicy = stage === 'prod' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY;

    this.sharedAssignmentsTable = new dynamodb.Table(this, 'SharedAssignmentsTable', {
      tableName: `SharedAssignments${stageSuffix}`,
      partitionKey: {
        name: 'sharedId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: sharedRemovalPolicy,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: stage === 'prod',
      },
    });

    // Newest-first catalog (D8).
    this.sharedAssignmentsTable.addGlobalSecondaryIndex({
      indexName: 'status-createdAt-index',
      partitionKey: {
        name: 'status',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // "自分の投稿" tab: an author lists their own items incl. unlisted ones.
    this.sharedAssignmentsTable.addGlobalSecondaryIndex({
      indexName: 'authorSub-createdAt-index',
      partitionKey: {
        name: 'authorSub',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // 合言葉（限定公開）での取り込み（#1109）: passcode で一意ルックアップする。
    // limited 項目のみ passcode を持つのでスパースな索引になる。
    this.sharedAssignmentsTable.addGlobalSecondaryIndex({
      indexName: 'passcode-index',
      partitionKey: {
        name: 'passcode',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    cdk.Tags.of(this.sharedAssignmentsTable).add('ResourceType', 'DynamoDB');

    // Reports are ephemeral moderation inputs (90-day TTL, D3).
    this.sharedReportsTable = new dynamodb.Table(this, 'SharedReportsTable', {
      tableName: `SharedAssignmentReports${stageSuffix}`,
      partitionKey: {
        name: 'sharedId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'reportId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      timeToLiveAttribute: 'ttl',
    });

    cdk.Tags.of(this.sharedReportsTable).add('ResourceType', 'DynamoDB');

    // --- お知らせ (notification center, EPIC #1111) ---
    // Admin → teacher notices surfaced in the class management UI. This stack
    // owns the table because teachers read it through this API with their
    // existing ID-token auth; the admin stack imports it by the fleet's stage
    // naming convention and only writes (mirror of the SharedAssignments
    // arrangement — N2: the admin stack never modifies this stack).
    // PK teacherSub / SK notificationId (createdAt-prefixed → chronological),
    // so a single Query serves the per-teacher inbox. Notices are ephemeral
    // guidance, not records: TTL is set by the writer (admin stack).
    this.notificationsTable = new dynamodb.Table(this, 'NotificationsTable', {
      tableName: `ClassroomNotifications${stageSuffix}`,
      partitionKey: {
        name: 'teacherSub',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'notificationId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      timeToLiveAttribute: 'ttl',
    });

    cdk.Tags.of(this.notificationsTable).add('ResourceType', 'DynamoDB');

    // 作品をスマホで見せる (#5778) — 1 人 1 つの、短い時間だけの共有の記録。
    // 控え（archiver）に残さないので、ストリームを付けない。
    this.playSharesTable = new dynamodb.Table(this, 'PlaySharesTable', {
      tableName: `ClassroomPlayShares${stageSuffix}`,
      partitionKey: {
        name: 'shareKey',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
      timeToLiveAttribute: 'ttl',
    });

    cdk.Tags.of(this.playSharesTable).add('ResourceType', 'DynamoDB');

    // --- S3 Bucket for submissions ---

    this.submissionsBucket = new s3.Bucket(this, 'SubmissionsBucket', {
      bucketName: `smalruby-classroom-submissions${stageSuffix}`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: stage !== 'prod',
      lifecycleRules: [
        {
          // Last-resort retention (issue #1053): user-facing access still
          // closes at the classroom TTL (presigned URLs are only minted from
          // live metadata); after that, only operators can reach the files.
          expiration: cdk.Duration.days(archiveRetentionDays),
        },
        {
          // Delete-snapshots: written when the row goes (issue #3280).
          prefix: 'ddb-archive/',
          expiration: cdk.Duration.days(afterExpiryRetentionDays),
        },
        {
          // Files of expired submissions / assignments: the archiver copies
          // them onto themselves with this tag when their row goes, which
          // restarts the clock (issue #3280).
          tagFilters: { [EXPIRED_TAG_KEY]: EXPIRED_TAG_VALUE },
          expiration: cdk.Duration.days(afterExpiryRetentionDays),
        },
        {
          // 作品をスマホで見せる (#5778): やめた・出し直したときは Lambda がすぐ消す。
          // 期限が切れたまま残ったものを、ここで消す。
          prefix: PLAY_SHARE_PREFIX,
          expiration: cdk.Duration.days(1),
        },
      ],
      cors: [
        {
          allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET],
          allowedOrigins: corsAllowOrigins,
          allowedHeaders: ['Content-Type'],
          maxAge: 3600,
        },
      ],
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
    });

    cdk.Tags.of(this.submissionsBucket).add('ResourceType', 'S3');

    // --- S3 Bucket for shared assignments (みんなの課題) ---
    // No lifecycle rule: shared content is permanent (D7). The classroom
    // bucket's retention sweep must never touch these objects, hence the
    // separate bucket. RETAINed in prod like the table.

    this.sharedBucket = new s3.Bucket(this, 'SharedAssignmentsBucket', {
      bucketName: `smalruby-shared-assignments${stageSuffix}`,
      removalPolicy: sharedRemovalPolicy,
      autoDeleteObjects: stage !== 'prod',
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET],
          allowedOrigins: corsAllowOrigins,
          allowedHeaders: ['Content-Type'],
          maxAge: 3600,
        },
      ],
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
    });

    cdk.Tags.of(this.sharedBucket).add('ResourceType', 'S3');

    // --- Lambda ---

    const logGroup = new logs.LogGroup(this, 'ClassroomHandlerLogGroup', {
      logGroupName: `/aws/lambda/ClassroomHandler${stageSuffix}`,
      retention: stage === 'prod' ? logs.RetentionDays.ONE_MONTH : logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // rubytee relay（別スタック）の表。メンバー一覧の aiUsage を読むだけ (#1311)。
    // relay は SSM（/smalruby/rubytee-relay/<stage>/*-table-arn）にも ARN を出すが、
    // SSM 参照にするとスタックのデプロイ順に依存する（relay が先に無いと失敗する）ため、
    // 同じアカウント・リージョンの決まった表名から ARN を組み立てる。表がまだ無くても
    // Lambda は aiUsage: null を返すだけ（fail-open）。
    const rubyteeRateLimitTableName = process.env.RUBYTEE_RATE_LIMIT_TABLE_NAME
      || `RubyteeRelayRateLimit${stageSuffix}`;
    const rubyteeUsageTableName = process.env.RUBYTEE_USAGE_TABLE_NAME
      || `RubyteeRelayUsage${stageSuffix}`;

    const handlerFn = new lambdaNodejs.NodejsFunction(this, 'ClassroomHandler', {
      functionName: `ClassroomHandler${stageSuffix}`,
      runtime: lambda.Runtime.NODEJS_24_X,
      entry: path.join(__dirname, '../lambda/handler.ts'),
      handler: 'handler',
      timeout: cdk.Duration.seconds(30),
      // For the CPU, which comes with the memory (the handler itself uses about 180 MB). With 256,
      // GET /classrooms of a teacher with 1,100 classes took 15 to 20 seconds, up to the timeout.
      memorySize: 1024,
      logGroup,
      environment: {
        CLASSROOMS_TABLE_NAME: this.classroomsTable.tableName,
        MEMBERSHIPS_TABLE_NAME: this.membershipsTable.tableName,
        SUBMISSIONS_TABLE_NAME: this.submissionsTable.tableName,
        KICK_REQUESTS_TABLE_NAME: this.kickRequestsTable.tableName,
        GROUPS_TABLE_NAME: this.groupsTable.tableName,
        CO_TEACHER_INDEX_TABLE_NAME: this.coTeacherIndexTable.tableName,
        SHARED_ASSIGNMENTS_TABLE_NAME: this.sharedAssignmentsTable.tableName,
        SHARED_REPORTS_TABLE_NAME: this.sharedReportsTable.tableName,
        NOTIFICATIONS_TABLE_NAME: this.notificationsTable.tableName,
        LESSON_PROGRESS_TABLE_NAME: this.lessonProgressTable.tableName,
        PLAY_SHARES_TABLE_NAME: this.playSharesTable.tableName,
        PLAY_SHARE_MINUTES: process.env.PLAY_SHARE_MINUTES || String(DEFAULT_PLAY_SHARE_MINUTES),
        RUBYTEE_RATE_LIMIT_TABLE_NAME: rubyteeRateLimitTableName,
        RUBYTEE_USAGE_TABLE_NAME: rubyteeUsageTableName,
        SUBMISSIONS_BUCKET_NAME: this.submissionsBucket.bucketName,
        SHARED_BUCKET_NAME: this.sharedBucket.bucketName,
        SHARE_DAILY_LIMIT: process.env.SHARE_DAILY_LIMIT || '10',
        REPORT_DAILY_LIMIT: process.env.REPORT_DAILY_LIMIT || '20',
        GOOGLE_CLIENT_ID: googleClientId,
        MICROSOFT_CLIENT_ID: microsoftClientId,
        DEV_BYPASS_TOKEN: devBypassToken,
        CORS_ALLOWED_ORIGINS: corsOriginsEnv,
        CLASSROOM_TTL_DAYS: String(classroomTtlDays),
        MAX_STUDENT_COUNT: process.env.MAX_STUDENT_COUNT || '50',
        SESSION_ACTIVE_TTL_SECONDS: process.env.SESSION_ACTIVE_TTL_SECONDS || '3600',
        PRESIGNED_URL_UPLOAD_EXPIRY: process.env.PRESIGNED_URL_UPLOAD_EXPIRY || '900',
        PRESIGNED_URL_DOWNLOAD_EXPIRY: process.env.PRESIGNED_URL_DOWNLOAD_EXPIRY || '3600',
        JOIN_RATE_LIMIT_WINDOW_SECONDS: process.env.JOIN_RATE_LIMIT_WINDOW_SECONDS || '60',
        JOIN_RATE_LIMIT_MAX_ATTEMPTS: process.env.JOIN_RATE_LIMIT_MAX_ATTEMPTS || '200',
        // Page cap for the paginated list reads (#1146). The Lambda env is an
        // explicit allowlist, so this has to be here for the documented knob
        // to actually be settable from .env.<stage>.
        DDB_MAX_PAGES: process.env.DDB_MAX_PAGES || '25',
        // AI evaluation: Claude via Workload Identity Federation (#1437). Without
        // rule / organization / service account the endpoint returns 503. There
        // is no static API key path any more (#1438).
        ANTHROPIC_FEDERATION_RULE_ID: process.env.ANTHROPIC_FEDERATION_RULE_ID || '',
        ANTHROPIC_ORGANIZATION_ID: process.env.ANTHROPIC_ORGANIZATION_ID || '',
        ANTHROPIC_SERVICE_ACCOUNT_ID: process.env.ANTHROPIC_SERVICE_ACCOUNT_ID || '',
        ANTHROPIC_WORKSPACE_ID: process.env.ANTHROPIC_WORKSPACE_ID || '',
        CLAUDE_MODEL: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5',
        EVAL_MAX_SUBMISSIONS: process.env.EVAL_MAX_SUBMISSIONS || '10',
        EVAL_RATE_LIMIT_WINDOW_SECONDS: process.env.EVAL_RATE_LIMIT_WINDOW_SECONDS || '3600',
        EVAL_RATE_LIMIT_MAX_REQUESTS: process.env.EVAL_RATE_LIMIT_MAX_REQUESTS || '60',
        EVAL_DAILY_LIMIT: process.env.EVAL_DAILY_LIMIT || '200',
        STAGE: stage,
      },
      bundling: {
        minify: true,
        sourceMap: stage !== 'prod',
        externalModules: [],
      },
    });

    this.classroomsTable.grantReadWriteData(handlerFn);
    this.membershipsTable.grantReadWriteData(handlerFn);
    this.submissionsTable.grantReadWriteData(handlerFn);
    this.kickRequestsTable.grantReadWriteData(handlerFn);
    this.groupsTable.grantReadWriteData(handlerFn);
    this.coTeacherIndexTable.grantReadWriteData(handlerFn);
    this.sharedAssignmentsTable.grantReadWriteData(handlerFn);
    this.sharedReportsTable.grantReadWriteData(handlerFn);
    this.lessonProgressTable.grantReadWriteData(handlerFn);
    this.playSharesTable.grantReadWriteData(handlerFn);
    // お知らせは admin スタックが単一の書き手 (#1111)。この Lambda は一覧
    // (Query) と既読化 (UpdateItem) しか行わないので、PutItem を含む RW では
    // なく必要最小限だけ grant して「エディタからお知らせを偽造できない」を
    // IAM でも担保する（レビュー指摘）。
    this.notificationsTable.grant(handlerFn, 'dynamodb:Query', 'dynamodb:UpdateItem');
    // UpdateItem は行が無ければ作る。全員へのお知らせの本体（issue #5143）は
    // 全部の先生に出るので、この Lambda からは書けないことを IAM でも守る。
    handlerFn.addToRolePolicy(new iam.PolicyStatement({
      effect: iam.Effect.DENY,
      actions: ['dynamodb:UpdateItem'],
      resources: [this.notificationsTable.tableArn],
      conditions: { 'ForAnyValue:StringEquals': { 'dynamodb:LeadingKeys': [BROADCAST_PARTITION] } },
    }));
    // relay の表は読み取りだけ（書き込み権限は渡さない）
    handlerFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['dynamodb:GetItem', 'dynamodb:BatchGetItem', 'dynamodb:Query'],
      resources: [rubyteeRateLimitTableName, rubyteeUsageTableName].map(name => cdk.Stack.of(this).formatArn({
        service: 'dynamodb',
        resource: 'table',
        resourceName: name,
      })),
    }));
    // Workload Identity Federation for the Claude API (#1437): fetch the
    // execution role's JWT from STS. The action has no resource-level scoping,
    // so the conditions keep this role from minting JWTs for any other audience
    // (#1443). They must match the request in lambda/anthropic-client.ts:
    // a wrong value passes deploy but denies the call at run time.
    // The audience key is an array, so ForAllValues needs the Null check too
    // (ForAllValues alone also matches a request without the key).
    handlerFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['sts:GetWebIdentityToken'],
      resources: ['*'],
      conditions: {
        'ForAllValues:StringEquals': { 'sts:IdentityTokenAudience': ['https://api.anthropic.com'] },
        Null: { 'sts:IdentityTokenAudience': 'false' },
        StringEquals: { 'sts:SigningAlgorithm': 'RS256' },
        NumericLessThanEquals: { 'sts:DurationSeconds': 300 },
      },
    }));
    this.submissionsBucket.grantPut(handlerFn);
    this.submissionsBucket.grantRead(handlerFn);
    // Replacing a submission deletes the previous one's files (#2854). Without
    // this the best-effort deletes failed silently and left them to lifecycle.
    this.submissionsBucket.grantDelete(handlerFn);
    this.sharedBucket.grantPut(handlerFn);
    this.sharedBucket.grantRead(handlerFn);
    this.sharedBucket.grantDelete(handlerFn);

    // --- Delete-snapshot archiver (issue #1053) ---
    // Streams on the data tables (classrooms, memberships, submissions,
    // groups, lesson progress) feed every REMOVE (TTL sweep or
    // explicit delete) into a small Lambda that snapshots the old item to
    // `ddb-archive/…` in the submissions bucket. KickRequests (1h ephemera)
    // is deliberately not archived.

    const archiverLogGroup = new logs.LogGroup(this, 'ClassroomArchiverLogGroup', {
      logGroupName: `/aws/lambda/ClassroomArchiver${stageSuffix}`,
      retention: stage === 'prod' ? logs.RetentionDays.ONE_MONTH : logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const archiverFn = new lambdaNodejs.NodejsFunction(this, 'ClassroomArchiver', {
      functionName: `ClassroomArchiver${stageSuffix}`,
      runtime: lambda.Runtime.NODEJS_24_X,
      entry: path.join(__dirname, '../lambda/archiver.ts'),
      handler: 'handler',
      // Marking a classroom's files copies each object (issue #3280); a
      // restore unmarks every file of the assignment at once.
      timeout: cdk.Duration.seconds(300),
      memorySize: 256,
      logGroup: archiverLogGroup,
      environment: {
        ARCHIVE_BUCKET_NAME: this.submissionsBucket.bucketName,
        STAGE: stage,
      },
      bundling: {
        minify: true,
        sourceMap: stage !== 'prod',
        externalModules: [],
      },
    });

    this.submissionsBucket.grantPut(archiverFn);
    // Read + list to copy files onto themselves when marking them (issue #3280).
    this.submissionsBucket.grantRead(archiverFn);

    const archivedTables = [
      this.classroomsTable,
      this.membershipsTable,
      this.submissionsTable,
      this.groupsTable,
      this.lessonProgressTable,
    ];
    for (const table of archivedTables) {
      archiverFn.addEventSource(new lambdaEventSources.DynamoEventSource(table, {
        startingPosition: lambda.StartingPosition.LATEST,
        batchSize: 100,
        // A failing batch is split and retried a bounded number of times so
        // one poisoned record cannot block the shard forever; the snapshot
        // handler itself skips malformed records and only throws on S3
        // write failures (worth retrying).
        bisectBatchOnError: true,
        retryAttempts: 10,
        // Only deletions carry an image worth archiving. On Classrooms an
        // INSERT is also taken: a restore writes the assignment back, and its
        // files must lose the expired mark (issue #3280).
        filters: [
          lambda.FilterCriteria.filter({ eventName: lambda.FilterRule.isEqual('REMOVE') }),
          ...(table === this.classroomsTable
            ? [lambda.FilterCriteria.filter({ eventName: lambda.FilterRule.isEqual('INSERT') })]
            : []),
        ],
      }));
    }

    // --- Custom Domain ---

    // ドメイン名の土台（API_BASE_DOMAIN）と、レコードを書くゾーン（ROUTE53_ZONE_NAME）は別に決める（#2882）。
    const apiBaseDomain = resolveApiBaseDomain(process.env.API_BASE_DOMAIN);
    const defaultCustomDomain = stage === 'prod'
      ? `classroom.${apiBaseDomain}`
      : `${stage}.classroom.${apiBaseDomain}`;
    const customDomain = process.env.CLASSROOM_CUSTOM_DOMAIN === 'false'
      ? undefined
      : (process.env.CLASSROOM_CUSTOM_DOMAIN || defaultCustomDomain);

    let domainName: apigatewayv2.DomainName | undefined;
    let zone: route53.IHostedZone | undefined;
    let certificate: acm.Certificate | undefined;

    if (customDomain) {
      zone = route53.HostedZone.fromLookup(this, 'HostedZone', {
        domainName: resolveZoneName(process.env.ROUTE53_ZONE_NAME, customDomain),
      });

      certificate = new acm.Certificate(this, 'ApiCertificate', {
        domainName: customDomain,
        validation: acm.CertificateValidation.fromDns(zone),
      });

      domainName = new apigatewayv2.DomainName(this, 'ApiDomainName', {
        domainName: customDomain,
        certificate,
      });
    }

    // --- API Gateway ---

    this.api = new apigatewayv2.HttpApi(this, 'ClassroomApi', {
      apiName: `ClassroomApi${stageSuffix}`,
      corsPreflight: {
        allowOrigins: corsAllowOrigins,
        allowMethods: [
          apigatewayv2.CorsHttpMethod.GET,
          apigatewayv2.CorsHttpMethod.POST,
          apigatewayv2.CorsHttpMethod.PUT,
          apigatewayv2.CorsHttpMethod.PATCH,
          apigatewayv2.CorsHttpMethod.DELETE,
          apigatewayv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['Content-Type', 'Authorization', 'X-Google-Access-Token'],
        maxAge: cdk.Duration.hours(24),
      },
      defaultDomainMapping: domainName ? {
        domainName,
      } : undefined,
    });

    // One invoke permission for the whole API instead of one per route: the
    // per-route statements pushed the Lambda resource policy past its 20 KB
    // limit when the peer-submissions route was added (#1239).
    // The API invokes an alias, not the function: the alias has its own
    // (empty) resource policy, so the new statement fits even though
    // CloudFormation creates it before deleting the per-route statements on
    // the function, whose policy was already full.
    const handlerAlias = new lambda.Alias(this, 'ClassroomHandlerLive', {
      aliasName: 'live',
      version: handlerFn.currentVersion,
    });
    const integration = new apigatewayv2Integrations.HttpLambdaIntegration(
      'ClassroomIntegration',
      handlerAlias,
      { scopePermissionToRoute: false },
    );

    // Routes
    this.api.addRoutes({
      path: '/classrooms',
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}',
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PATCH, apigatewayv2.HttpMethod.DELETE],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/join',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/lookup',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/verify-session',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // Co-teacher management — owner or existing co-teacher may invite/remove
    // additional teachers by email.
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/co-teachers',
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/co-teachers/{email}',
      methods: [apigatewayv2.HttpMethod.DELETE],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/members',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/members/{memberId}',
      methods: [apigatewayv2.HttpMethod.DELETE],
      integration,
    });

    // Pending kick requests across the teacher's assignments — polled by the
    // GUI while a teacher is logged in (#1200).
    this.api.addRoutes({
      path: '/kick-requests/pending',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    // Kick requests — students ask the teacher to free a specific seat.
    this.api.addRoutes({
      path: '/classrooms/lookup/kick-request',
      // DELETE: the waiting student gives up (#5375).
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.DELETE],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/kick-requests',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/kick-requests/{requestId}',
      methods: [apigatewayv2.HttpMethod.DELETE],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/kick-requests/{requestId}/approve',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // Assignment content — teacher edits (PUT), teacher or joined student
    // reads (GET; dual-auth resolved in the Lambda handler).
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/assignment',
      methods: [apigatewayv2.HttpMethod.PUT, apigatewayv2.HttpMethod.GET],
      integration,
    });

    // Lesson scoring only (#1783): teacher updates lesson.scoring without
    // touching pages / starter (PUT /assignment rewrites the whole content).
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/assignment/lesson-scoring',
      methods: [apigatewayv2.HttpMethod.PATCH],
      integration,
    });

    // Per-assignment grading (#2422): teacher reads (GET) and saves parts of
    // the rubric / grades / confirmation (PUT). Stored as a sibling item of
    // the assignment in the Classrooms table, so no new table.
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/grading',
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PUT],
      integration,
    });

    // Lesson progress (#1597): student upserts its seat (PUT, session token),
    // teacher lists every seat (GET, ID token).
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/lesson-progress',
      methods: [apigatewayv2.HttpMethod.PUT, apigatewayv2.HttpMethod.GET],
      integration,
    });

    // みんなの課題 (shared assignment library) — own root path.
    this.api.addRoutes({
      path: '/shared-assignments',
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/shared-assignments/{sharedId}',
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PATCH, apigatewayv2.HttpMethod.DELETE],
      integration,
    });

    this.api.addRoutes({
      path: '/shared-assignments/{sharedId}/import',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    this.api.addRoutes({
      path: '/shared-assignments/{sharedId}/report',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // 合言葉（限定公開）による preview / 取り込み（#1109）。POST の literal path
    // なので GET/PATCH/DELETE の /{sharedId} ルートとは衝突しない。
    this.api.addRoutes({
      path: '/shared-assignments/lookup',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    this.api.addRoutes({
      path: '/shared-assignments/import-by-passcode',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // お知らせ (notification center #1111) — teacher-facing inbox. Own root
    // path; writes happen from the admin stack, so this API only lists and
    // marks-read for the authenticated teacher.
    this.api.addRoutes({
      path: '/notifications',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    // Today's AI evaluation usage of the authenticated teacher (#2448).
    this.api.addRoutes({
      path: '/teacher/evaluation-quota',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/notifications/mark-read',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // 全員へのお知らせの「読んだ・閉じた」の印（issue #5143）
    this.api.addRoutes({
      path: '/notifications/broadcasts/mark',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // Groups (組) — teacher-side organizing concept. Own root path so the
    // /classrooms/{classroomId} patterns never shadow it.
    this.api.addRoutes({
      path: '/classroom-groups',
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/classroom-groups/{groupId}',
      methods: [apigatewayv2.HttpMethod.PATCH],
      integration,
    });

    // v1->v2 bulk migration (idempotent) — adopt ungrouped assignments into
    // classes and lift class-level fields. Triggered from the class list.
    this.api.addRoutes({
      path: '/classroom-groups/migrate',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // "Can I post course work to this class's linked Google Classroom course?"
    // — asked before enabling the share button so a co-teacher who is not a
    // teacher of that course is told who to ask instead of hitting a Google
    // error (#1184).
    this.api.addRoutes({
      path: '/classroom-groups/{groupId}/google-course-access',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    // Topic list management (add/remove/rename with cascade to assignments).
    this.api.addRoutes({
      path: '/classroom-groups/{groupId}/topics',
      methods: [apigatewayv2.HttpMethod.PATCH],
      integration,
    });

    // クラスの課題を選ぶ (#2987): 先生の［いまの様子］（座席ごとに開いている課題）。
    this.api.addRoutes({
      path: '/classroom-groups/{groupId}/presence',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    // クラスの課題を選ぶ (#2987): 生徒（session token）が同じクラスの課題の一覧を見て、
    // 同じ席番号で移る。移る先の席が使用中なら、退室依頼を出して見張る。
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/class-assignments',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });
    // 自分の提出のふりかえり (#3814): 生徒（session token）が同じクラスの課題ごとに、
    // 自分の席の最新の提出の画像を読む。
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/my-class-submissions',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/switch',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/switch/kick-request',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/switch/kick-request/{requestId}',
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.DELETE],
      integration,
    });

    // ［今日の授業にする］(#3812): 先生（ID token）が、課題をクラスの今日の課題（📌）にし、
    // 授業日を今日（日本時間）にする。
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/today-lesson',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // Duplicate a lesson (classroom) into the same or another group.
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/duplicate',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // AI evaluation support — grade proposals / comment drafts from
    // static-analysis results (teacher auth; relays to the Anthropic API).
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/evaluate',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/submissions',
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.GET],
      integration,
    });

    // Student (session token): own submissions to continue from — this
    // assignment's and the same seat's in the previous assignment (#1201).
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/continuable-submissions',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    // Student (session token): classmates' submission images in the same
    // assignment, when the assignment's peerView allows it (#1239).
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/peer-submissions',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/submissions/{submissionId}',
      methods: [apigatewayv2.HttpMethod.PATCH],
      integration,
    });

    // Student (session token): confirm a submission once its project.sb3 is
    // uploaded; only then is the previous submission deleted (#2854).
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/submissions/{submissionId}/complete',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // 作品をスマホで見せる (#5778): 出す・やめる・確定（生徒のセッションか先生の ID トークン）。
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/play-share',
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.DELETE],
      integration,
    });
    this.api.addRoutes({
      path: '/classrooms/{classroomId}/play-share/{shareId}/complete',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });
    // 開く側（参加もログインも要らない）。QR と合言葉で流量の制限を分けるため、パスも分ける。
    const playRoutes = ['/play/open', '/play/start', '/play/code/open', '/play/code/start'].flatMap(
      routePath => this.api.addRoutes({ path: routePath, methods: [apigatewayv2.HttpMethod.POST], integration }),
    );

    // Google Classroom integration routes
    this.api.addRoutes({
      path: '/classrooms/google-courses',
      methods: [apigatewayv2.HttpMethod.GET],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/google-import',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    this.api.addRoutes({
      path: '/classrooms/{classroomId}/google-assignment',
      methods: [apigatewayv2.HttpMethod.POST],
      integration,
    });

    // Throttling
    const defaultStage = this.api.defaultStage?.node.defaultChild as apigatewayv2.CfnStage;
    if (defaultStage) {
      defaultStage.defaultRouteSettings = {
        throttlingRateLimit: stage === 'prod' ? 200 : 50,
        throttlingBurstLimit: stage === 'prod' ? 200 : 50,
      };
      // 作品をスマホで見せる (#5778)。この制限は全部の学校で共通なので、クラスが一斉に開いても止まらない数にする。
      // 合言葉も QR と同じでよい: 32 種の文字で 8 文字（約 1.1 兆通り）なので、2 つのルートの上限いっぱいの
      // 毎秒 40 回で 1 時間（14.4 万回）試し、同時に 1,000 件が見せられていても、どれかに当たる見込みは約 0.013%。
      // 当たっても、開けるのは題と作品だけ。
      const playRouteLimit = {
        ThrottlingRateLimit: stage === 'prod' ? 20 : 10,
        ThrottlingBurstLimit: stage === 'prod' ? 40 : 20,
      };
      // Stricter rate limiting for unauthenticated join/lookup endpoints
      defaultStage.routeSettings = {
        'POST /classrooms/join': {
          ThrottlingRateLimit: stage === 'prod' ? 10 : 5,
          ThrottlingBurstLimit: stage === 'prod' ? 20 : 10,
        },
        'POST /classrooms/lookup': {
          ThrottlingRateLimit: stage === 'prod' ? 10 : 5,
          ThrottlingBurstLimit: stage === 'prod' ? 20 : 10,
        },
        'POST /play/open': playRouteLimit,
        'POST /play/start': playRouteLimit,
        'POST /play/code/open': playRouteLimit,
        'POST /play/code/start': playRouteLimit,
      };
      // まだ無いルートの制限を先に書くとデプロイが失敗するので、ルートができるのを待たせる。
      for (const route of playRoutes) {
        defaultStage.addResourceDependency(route.node.defaultChild as apigatewayv2.CfnRoute);
      }
    }

    cdk.Tags.of(this.api).add('ResourceType', 'APIGatewayHTTPAPI');

    // Route53 Alias record for Custom Domain
    if (customDomain && zone && domainName && certificate) {
      const aliasTarget = route53.RecordTarget.fromAlias(
        new route53Targets.ApiGatewayv2DomainProperties(
          domainName.regionalDomainName,
          domainName.regionalHostedZoneId,
        ),
      );

      // smalruby.app のゾーンに ALIAS と証明書の検証 CNAME を書く（#2882）。id は段 1 で親のゾーンに
      // 書いたときの ExtraZoneRecords のまま（論理 ID を引き継ぐ。lib/zone-records.ts）。
      new ZoneRecords(this, ZONE_RECORDS_ID, {
        zone,
        domainName: customDomain,
        target: aliasTarget,
        certificate,
        manageValidationRecord: resolveManageValidationRecord(process.env.ROUTE53_MANAGE_VALIDATION_RECORD),
      });
    }

    // Outputs
    if (customDomain) {
      new cdk.CfnOutput(this, 'CustomDomainUrl', {
        value: `https://${customDomain}`,
        description: 'Classroom API custom domain URL',
      });
    }

    new cdk.CfnOutput(this, 'ApiEndpoint', {
      value: this.api.apiEndpoint,
      description: 'Classroom API Gateway endpoint',
    });

    new cdk.CfnOutput(this, 'ClassroomsTableName', {
      value: this.classroomsTable.tableName,
      description: 'DynamoDB table name for classrooms',
    });

    new cdk.CfnOutput(this, 'MembershipsTableName', {
      value: this.membershipsTable.tableName,
      description: 'DynamoDB table name for memberships',
    });

    new cdk.CfnOutput(this, 'SubmissionsTableName', {
      value: this.submissionsTable.tableName,
      description: 'DynamoDB table name for submissions',
    });

    new cdk.CfnOutput(this, 'SubmissionsBucketName', {
      value: this.submissionsBucket.bucketName,
      description: 'S3 bucket name for submission files',
    });
  }
}
