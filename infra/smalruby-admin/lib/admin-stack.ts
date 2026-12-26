import * as cdk from 'aws-cdk-lib/core';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigatewayv2Integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as apigatewayv2Authorizers from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53Targets from 'aws-cdk-lib/aws-route53-targets';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as path from 'path';
import { Construct } from 'constructs';

import { BROADCAST_PARTITION } from '../lambda/notification-lib';
import { resolveCorsOrigins } from './cors-origins';
import {
  ZONE_RECORDS_ID,
  ZoneRecords,
  resolveApiBaseDomain,
  resolveManageValidationRecord,
  resolveZoneName,
} from './zone-records';

/**
 * Smalruby Admin service (EPIC #1073): the operator-only management API.
 *
 * Deliberately the most locked-down stack in the fleet:
 * - allowlist table populated by a human in the AWS console (F4) — RETAIN so
 *   a stack replacement can never drop the operator registry
 * - admin-dedicated Google client ID (decision B)
 * - audit log retention of ONE YEAR in prod (longer than the fleet's
 *   ONE_MONTH convention — admin actions must stay reviewable)
 * - tight throttling (a single-operator tool needs no headroom)
 */
export class SmalrubyAdminStack extends cdk.Stack {
  public readonly adminsTable: dynamodb.Table;
  public readonly api: apigatewayv2.HttpApi;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const stage = this.node.tryGetContext('stage') || process.env.STAGE || 'stg';
    const stageSuffix = stage === 'prod' ? '' : `-${stage}`;

    const corsAllowOrigins = resolveCorsOrigins(
      stage,
      ['https://smalruby.app'],
      process.env.CORS_ALLOWED_ORIGINS,
    );
    const corsOriginsEnv = corsAllowOrigins.join(',');

    // Admin-dedicated Google OAuth client (decision B). An empty client ID
    // would disable the audience check, so prod refuses to deploy without it
    // (stg may run on the dev bypass before the OAuth client exists).
    const adminGoogleClientId = process.env.ADMIN_GOOGLE_CLIENT_ID || '';
    if (stage === 'prod' && !adminGoogleClientId) {
      throw new Error('ADMIN_GOOGLE_CLIENT_ID is required in production. Set it in .env.prod.');
    }

    // Dev bypass token (stg only — automated testing). Same guard as the
    // classroom / bug-report stacks: refuse to deploy it to prod.
    const devBypassToken = process.env.DEV_BYPASS_TOKEN || '';
    if (stage === 'prod' && devBypassToken) {
      throw new Error('DEV_BYPASS_TOKEN must not be set in production. Remove it from .env.prod.');
    }

    // Tags
    cdk.Tags.of(this).add('Project', 'Admin');
    cdk.Tags.of(this).add('Stage', stage);
    cdk.Tags.of(this).add('Service', 'Lambda');
    cdk.Tags.of(this).add('ManagedBy', 'CDK');

    // --- Allowlist table (manually populated, decision C/F4) ---

    this.adminsTable = new dynamodb.Table(this, 'AdminsTable', {
      tableName: `SmalrubyAdmins${stageSuffix}`,
      partitionKey: {
        name: 'email',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      // The operator registry must survive stack replacements (same policy
      // as BugReportAdmins).
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false,
      },
    });

    cdk.Tags.of(this.adminsTable).add('ResourceType', 'DynamoDB');

    // --- Lambda ---

    const logGroup = new logs.LogGroup(this, 'AdminHandlerLogGroup', {
      logGroupName: `/aws/lambda/SmalrubyAdminHandler${stageSuffix}`,
      // Audit trail: keep prod admin logs for a full year (deliberate
      // deviation from the fleet's ONE_MONTH — these are audit records).
      retention: stage === 'prod' ? logs.RetentionDays.ONE_YEAR : logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const handlerFn = new lambdaNodejs.NodejsFunction(this, 'AdminHandler', {
      functionName: `SmalrubyAdminHandler${stageSuffix}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: path.join(__dirname, '../lambda/handler.ts'),
      handler: 'handler',
      timeout: cdk.Duration.seconds(30),
      memorySize: 256,
      logGroup,
      environment: {
        ADMINS_TABLE_NAME: this.adminsTable.tableName,
        ADMIN_GOOGLE_CLIENT_ID: adminGoogleClientId,
        DEV_BYPASS_TOKEN: devBypassToken,
        CORS_ALLOWED_ORIGINS: corsOriginsEnv,
        SHARED_ASSIGNMENTS_TABLE_NAME: `SharedAssignments${stageSuffix}`,
        SHARED_REPORTS_TABLE_NAME: `SharedAssignmentReports${stageSuffix}`,
        SHARED_BUCKET_NAME: `smalruby-shared-assignments${stageSuffix}`,
        CLASSROOMS_TABLE_NAME: `Classrooms${stageSuffix}`,
        MEMBERSHIPS_TABLE_NAME: `ClassroomMemberships${stageSuffix}`,
        SUBMISSIONS_TABLE_NAME: `ClassroomSubmissions${stageSuffix}`,
        GROUPS_TABLE_NAME: `ClassroomGroups${stageSuffix}`,
        SUBMISSIONS_BUCKET_NAME: `smalruby-classroom-submissions${stageSuffix}`,
        NOTIFICATIONS_TABLE_NAME: `ClassroomNotifications${stageSuffix}`,
        NOTIFICATION_TTL_DAYS: process.env.NOTIFICATION_TTL_DAYS || '180',
        STAGE: stage,
      },
      bundling: {
        minify: true,
        sourceMap: stage !== 'prod',
        externalModules: [],
      },
    });

    // The allowlist check reads; the first-login sub pin writes.
    this.adminsTable.grantReadWriteData(handlerFn);

    // --- Cross-service access (decision A / N2) ---
    // Managed resources are IMPORTED by the fleet's stage naming convention —
    // the classroom stack is never modified by this project. Grants on
    // imported tables include their GSIs (grantIndexPermissions).

    const sharedAssignmentsTable = dynamodb.Table.fromTableAttributes(this, 'SharedAssignmentsRef', {
      tableName: `SharedAssignments${stageSuffix}`,
      grantIndexPermissions: true,
    });
    const sharedReportsTable = dynamodb.Table.fromTableAttributes(this, 'SharedReportsRef', {
      tableName: `SharedAssignmentReports${stageSuffix}`,
      grantIndexPermissions: true,
    });
    const sharedBucket = s3.Bucket.fromBucketName(
      this, 'SharedBucketRef', `smalruby-shared-assignments${stageSuffix}`,
    );

    // Moderation: read everything, write only the status flip (RW grant —
    // DynamoDB IAM cannot scope to attributes; the handler enforces it).
    sharedAssignmentsTable.grantReadWriteData(handlerFn);
    sharedReportsTable.grantReadData(handlerFn);
    sharedBucket.grantRead(handlerFn);

    // Classroom management + expired restore (S4 #1084): the restore
    // rehydrates archived items back INTO the classroom tables, so all four
    // need RW; the submissions bucket is read-only (snapshot JSON under
    // ddb-archive/ + HeadObject existence checks on submission binaries).
    const classroomsTable = dynamodb.Table.fromTableAttributes(this, 'ClassroomsRef', {
      tableName: `Classrooms${stageSuffix}`,
      grantIndexPermissions: true,
    });
    const membershipsTable = dynamodb.Table.fromTableAttributes(this, 'MembershipsRef', {
      tableName: `ClassroomMemberships${stageSuffix}`,
      grantIndexPermissions: true,
    });
    const submissionsTable = dynamodb.Table.fromTableAttributes(this, 'SubmissionsRef', {
      tableName: `ClassroomSubmissions${stageSuffix}`,
      grantIndexPermissions: true,
    });
    const groupsTable = dynamodb.Table.fromTableAttributes(this, 'GroupsRef', {
      tableName: `ClassroomGroups${stageSuffix}`,
      grantIndexPermissions: true,
    });
    const submissionsBucket = s3.Bucket.fromBucketName(
      this, 'SubmissionsBucketRef', `smalruby-classroom-submissions${stageSuffix}`,
    );

    classroomsTable.grantReadWriteData(handlerFn);
    membershipsTable.grantReadWriteData(handlerFn);
    submissionsTable.grantReadWriteData(handlerFn);
    groupsTable.grantReadWriteData(handlerFn);
    submissionsBucket.grantRead(handlerFn);

    // お知らせ (notification center, EPIC #1111): this stack is the single
    // WRITER of teacher notices; reads happen through the classroom API with
    // the teacher's own auth. Write-only grant keeps that asymmetry honest;
    // 読めるのは全員へのお知らせだけ（運営の一覧に要る。先生の受信箱は読めない）。
    const notificationsTable = dynamodb.Table.fromTableAttributes(this, 'NotificationsRef', {
      tableName: `ClassroomNotifications${stageSuffix}`,
    });
    notificationsTable.grantWriteData(handlerFn);
    handlerFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['dynamodb:Query'],
      resources: [notificationsTable.tableArn],
      conditions: {
        'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': [BROADCAST_PARTITION] },
        // ForAllValues だけだと、キーの無い要求にも一致する。
        'Null': { 'dynamodb:LeadingKeys': 'false' },
      },
    }));

    // --- Custom Domain ---

    // ドメイン名の土台（API_BASE_DOMAIN）と、レコードを書くゾーン（ROUTE53_ZONE_NAME）は別に決める（#2882）。
    const apiBaseDomain = resolveApiBaseDomain(process.env.API_BASE_DOMAIN);
    const defaultCustomDomain = stage === 'prod'
      ? `admin.${apiBaseDomain}`
      : `${stage}.admin.${apiBaseDomain}`;
    const customDomain = process.env.ADMIN_CUSTOM_DOMAIN === 'false'
      ? undefined
      : (process.env.ADMIN_CUSTOM_DOMAIN || defaultCustomDomain);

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

    this.api = new apigatewayv2.HttpApi(this, 'AdminApi', {
      apiName: `SmalrubyAdminApi${stageSuffix}`,
      corsPreflight: {
        allowOrigins: corsAllowOrigins,
        allowMethods: [
          apigatewayv2.CorsHttpMethod.GET,
          apigatewayv2.CorsHttpMethod.POST,
          apigatewayv2.CorsHttpMethod.PATCH,
          apigatewayv2.CorsHttpMethod.DELETE,
          apigatewayv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['Content-Type', 'Authorization'],
        maxAge: cdk.Duration.hours(24),
      },
      defaultDomainMapping: domainName ? {
        domainName,
      } : undefined,
    });

    const integration = new apigatewayv2Integrations.HttpLambdaIntegration(
      'AdminIntegration',
      handlerFn,
    );

    // DoS cost defense (source is public — attackers hammer the known
    // endpoint). In prod, a gateway-level Google JWT authorizer rejects any
    // request without a validly-signed token for our admin audience BEFORE
    // the Lambda runs, so an unauthenticated flood cannot burn Lambda
    // invocations or Lambda log ingestion — only (throttled) API-GW requests.
    // The Lambda still re-verifies + checks the allowlist (defense in depth).
    //
    // stg keeps NO authorizer so the dev-bypass token (not a JWT) still works
    // for automated E2E. stg is the same fail-closed Lambda auth, just without
    // the extra gateway filter.
    const authorizer = (stage === 'prod' && adminGoogleClientId)
      ? new apigatewayv2Authorizers.HttpJwtAuthorizer(
          'AdminJwtAuthorizer',
          'https://accounts.google.com',
          {
            identitySource: ['$request.header.Authorization'],
            jwtAudience: [adminGoogleClientId],
          },
        )
      : undefined;

    const addRoute = (routePath: string, methods: apigatewayv2.HttpMethod[]) => {
      this.api.addRoutes({ path: routePath, methods, integration, authorizer });
    };

    addRoute('/admin/me', [apigatewayv2.HttpMethod.GET]);

    // みんなの課題 moderation (S3 #1083)
    addRoute('/admin/shared-assignments', [apigatewayv2.HttpMethod.GET]);
    addRoute('/admin/shared-assignments/reports', [apigatewayv2.HttpMethod.GET]);
    addRoute('/admin/shared-assignments/{sharedId}',
      [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PATCH]);
    // Admin 推薦 (#1110)
    addRoute('/admin/shared-assignments/{sharedId}/recommend',
      [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.DELETE]);

    // Classroom management + expired restore (S4 #1084). HTTP API prefers
    // the literal restore-candidates route over {classroomId} by specificity.
    addRoute('/admin/classrooms/overview', [apigatewayv2.HttpMethod.GET]);
    addRoute('/admin/classrooms', [apigatewayv2.HttpMethod.GET]);
    addRoute('/admin/classrooms/restore-candidates', [apigatewayv2.HttpMethod.GET]);
    addRoute('/admin/classrooms/{classroomId}',
      [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PATCH]);
    addRoute('/admin/classrooms/{classroomId}/restore-plan', [apigatewayv2.HttpMethod.GET]);
    addRoute('/admin/classrooms/{classroomId}/restore', [apigatewayv2.HttpMethod.POST]);
    // 共有推奨 (#1106)
    addRoute('/admin/classrooms/{classroomId}/recommend-sharing',
      [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.DELETE]);

    // クラス（学級）検索・アーカイブ解除 (EPIC #1129 C #1133). 対象は
    // ClassroomGroups で、上の /admin/classrooms（課題）とは別物。
    addRoute('/admin/classroom-groups', [apigatewayv2.HttpMethod.GET]);
    addRoute('/admin/classroom-groups/{groupId}',
      [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PATCH]);

    // お知らせ送信 (notification center #1111)
    addRoute('/admin/notifications', [apigatewayv2.HttpMethod.POST]);
    // 全員へのお知らせ (#5144)
    addRoute('/admin/notifications/broadcasts',
      [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST]);
    addRoute('/admin/notifications/broadcasts/cancel', [apigatewayv2.HttpMethod.POST]);

    // Single-operator tool: a human never needs more than a couple of
    // requests per second, so throttle hard to cap the API-GW request bill an
    // attacker can run up (the JWT authorizer already caps Lambda/log cost).
    const defaultStage = this.api.defaultStage?.node.defaultChild as apigatewayv2.CfnStage;
    if (defaultStage) {
      defaultStage.defaultRouteSettings = {
        throttlingRateLimit: 5,
        throttlingBurstLimit: 10,
      };
    }

    cdk.Tags.of(this.api).add('ResourceType', 'APIGatewayHTTPAPI');

    // Route53 alias for the custom domain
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
        description: 'Admin API custom domain URL',
      });
    }

    new cdk.CfnOutput(this, 'ApiEndpoint', {
      value: this.api.apiEndpoint,
      description: 'Admin API Gateway endpoint',
    });

    new cdk.CfnOutput(this, 'AdminsTableName', {
      value: this.adminsTable.tableName,
      description: 'DynamoDB table name for the admin allowlist',
    });
  }
}
