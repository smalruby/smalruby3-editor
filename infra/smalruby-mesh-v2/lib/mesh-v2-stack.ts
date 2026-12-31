import * as cdk from 'aws-cdk-lib/core';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as appsync from 'aws-cdk-lib/aws-appsync';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as path from 'path';
import { Construct } from 'constructs';
import { withMeshInputValidation, withNodeStatuses } from './appsync-code';
import {
  ZONE_RECORDS_ID,
  ZoneRecords,
  resolveApiBaseDomain,
  resolveManageValidationRecord,
  resolveZoneName,
} from './zone-records';

/**
 * CDK の外で持つ、いまの AppSync のカスタムドメインの証明書（us-east-1）。
 * ここに無いドメインは、スタックが新しく証明書を作る。
 */
export const EXISTING_CERTIFICATE_ARNS: Readonly<Record<string, string>> = {
  'graphql.api.smalruby.app': 'arn:aws:acm:us-east-1:007325983811:certificate/e3f02ada-4335-4147-9fcb-1bd5e075e2fd',
  'stg.graphql.api.smalruby.app': 'arn:aws:acm:us-east-1:007325983811:certificate/bd7dddfd-7379-4a70-b4c9-c20ae891bcef',
};

/** Ruby の Lambda の資産（`lambda/`）から外すもの。`lambda/tests` は infra/shared のテストのコピー。 */
export const LAMBDA_ASSET_EXCLUDE = 'tests';

/**
 * listConnectedNodesByDomain が 1 回の問い合わせで読む上限（1 ページは DynamoDB の Query の 1 MB）。
 * 1 人の変数の行は多くても数 KB なので、40 人のクラスは 1 ページに収まる。超えたらエラーになる。
 */
export const CONNECTED_NODES_MAX_PAGES = 5;

export class MeshV2Stack extends cdk.Stack {
  public readonly table: dynamodb.Table;
  public readonly api: appsync.GraphqlApi;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Stage取得（優先順位: --context stage=..., .envのSTAGE, デフォルト: stg）
    const stage = this.node.tryGetContext('stage') || process.env.STAGE || 'stg';
    const stageSuffix = stage === 'prod' ? '' : `-${stage}`;

    // Custom Domain configuration from environment variables
    // ドメイン名の土台（API_BASE_DOMAIN）と、レコードを書くゾーン（ROUTE53_ZONE_NAME）は別に決める（#2882）。
    const apiBaseDomain = resolveApiBaseDomain(process.env.API_BASE_DOMAIN);
    const defaultCustomDomain = stage === 'prod' ? `graphql.${apiBaseDomain}` : `${stage}.graphql.${apiBaseDomain}`;
    const customDomain = process.env.APPSYNC_CUSTOM_DOMAIN === 'false'
      ? undefined
      : (process.env.APPSYNC_CUSTOM_DOMAIN || defaultCustomDomain);

    let domainOptions: appsync.DomainOptions | undefined;
    let zone: route53.IHostedZone | undefined;
    let certificate: acm.ICertificate | undefined;
    // AppSync のカスタムドメインの証明書は us-east-1 に置く（AppSync の要件）。
    const certificateRegion = 'us-east-1';

    if (customDomain) {
      zone = route53.HostedZone.fromLookup(this, 'HostedZone', {
        domainName: resolveZoneName(process.env.ROUTE53_ZONE_NAME, customDomain),
      });

      // いまの prod・stg の証明書は ARN で読みこむ（CDK の外で持つ・#3199）。作ったときのカスタムリソース
      // （DnsValidatedCertificate）は消した子のゾーン（`api.smalruby.app`）の ID を持っていたので外した。
      // AppSync の DomainName は証明書の ARN を変えると置き換えになり、同じ名前なので作り直せずに落ちるため、
      // 証明書は作り直さずに同じ ARN を使い続ける。更新の検証は smalruby.app の検証 CNAME（ZoneRecords）で通る。
      const existingCertificateArn = EXISTING_CERTIFICATE_ARNS[customDomain];
      certificate = existingCertificateArn
        ? acm.Certificate.fromCertificateArn(this, 'ApiCertificate', existingCertificateArn)
        : // 新しく立てるドメインは、smalruby.app のゾーンで検証する証明書を作る（AppSync の要件で us-east-1）。
          new acm.DnsValidatedCertificate(this, 'ApiCertificate', {
            domainName: customDomain,
            hostedZone: zone,
            region: certificateRegion,
          });

      domainOptions = {
        certificate,
        domainName: customDomain,
      };
    }

    // Stack全体にタグ付与
    cdk.Tags.of(this).add('Project', 'MeshV2');
    cdk.Tags.of(this).add('Stage', stage);
    cdk.Tags.of(this).add('Service', 'AppSync');
    cdk.Tags.of(this).add('ManagedBy', 'CDK');

    // DynamoDB Table for Mesh v2
    this.table = new dynamodb.Table(this, 'MeshV2Table', {
      tableName: `MeshV2Table${stageSuffix}`,
      partitionKey: {
        name: 'pk',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'sk',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // For development only
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: false, // Disable for cost optimization in dev
      },
      timeToLiveAttribute: 'ttl',
    });

    // DynamoDB Tableにタグ付与
    cdk.Tags.of(this.table).add('ResourceType', 'DynamoDB');

    // GSI: GroupIdIndex for reverse lookup (groupId -> domain)
    this.table.addGlobalSecondaryIndex({
      indexName: 'GroupIdIndex',
      partitionKey: {
        name: 'gsi_pk',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'gsi_sk',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI2: GroupNameIndex for cross-domain name prefix search
    this.table.addGlobalSecondaryIndex({
      indexName: 'GroupNameIndex',
      partitionKey: {
        name: 'gsi2_pk',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'gsi2_sk',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Output table name
    new cdk.CfnOutput(this, 'TableName', {
      value: this.table.tableName,
      description: 'DynamoDB table name for Mesh v2',
    });

    // Output table ARN
    new cdk.CfnOutput(this, 'TableArn', {
      value: this.table.tableArn,
      description: 'DynamoDB table ARN for Mesh v2',
    });

    // Environment variables defaults based on stage
    const defaultMaxConnTimeSeconds = stage === 'prod' ? '1500' : '300';

    // AppSync GraphQL API for Mesh v2
    // CORS の許可オリジン設定は持たない（#1342）。AppSync の GraphQL エンドポイントは
    // オリジンを問わずプリフライトに応答し、認可は API キー（x-api-key ヘッダ）で行うため、
    // ブランチプレビュー（https://preview.smalruby.app）のために足す設定は無い。
    this.api = new appsync.GraphqlApi(this, 'MeshV2Api', {
      name: `MeshV2Api${stageSuffix}`,
      definition: appsync.Definition.fromFile(path.join(__dirname, '../graphql/schema.graphql')),
      domainName: domainOptions,
      authorizationConfig: {
        defaultAuthorization: {
          authorizationType: appsync.AuthorizationType.API_KEY,
          apiKeyConfig: {
            expires: cdk.Expiration.after(cdk.Duration.days(365)), // 1 year for development
          },
        },
      },
      environmentVariables: {
        TABLE_NAME: this.table.tableName,
        MESH_HOST_HEARTBEAT_INTERVAL_SECONDS: process.env.MESH_HOST_HEARTBEAT_INTERVAL_SECONDS || '60',
        MESH_HOST_HEARTBEAT_TTL_SECONDS: process.env.MESH_HOST_HEARTBEAT_TTL_SECONDS || '150',
        MESH_MEMBER_HEARTBEAT_INTERVAL_SECONDS: process.env.MESH_MEMBER_HEARTBEAT_INTERVAL_SECONDS || '120',
        MESH_MEMBER_HEARTBEAT_TTL_SECONDS: process.env.MESH_MEMBER_HEARTBEAT_TTL_SECONDS || '600',
        MESH_MAX_CONNECTION_TIME_SECONDS: process.env.MESH_MAX_CONNECTION_TIME_SECONDS || defaultMaxConnTimeSeconds,
        MESH_EVENT_TTL_SECONDS: process.env.MESH_EVENT_TTL_SECONDS || '10',
        MESH_POLLING_INTERVAL_SECONDS: process.env.MESH_POLLING_INTERVAL_SECONDS || '2',
      },

      xrayEnabled: stage !== 'prod',
      logConfig: {
        // stg was ALL + verbose, which grows the CloudWatch log group fast
        // (blew the free tier). Only escalate to ALL when explicitly debugging
        // via MESH_VERBOSE_LOGS=1; otherwise ERROR + exclude verbose on every
        // stage.
        fieldLogLevel: process.env.MESH_VERBOSE_LOGS === '1'
          ? appsync.FieldLogLevel.ALL
          : appsync.FieldLogLevel.ERROR,
        excludeVerboseContent: process.env.MESH_VERBOSE_LOGS !== '1',
        // Cap retention so the AppSync-managed log group cannot accumulate
        // forever (the prod group had reached ~7.8GB with no expiry).
        retention: logs.RetentionDays.ONE_MONTH,
      },
    });

    // Route53 Alias record for Custom Domain
    if (customDomain && zone && certificate) {
      const aliasTarget = route53.RecordTarget.fromAlias(new targets.AppSyncTarget(this.api));

      // smalruby.app のゾーンに ALIAS と証明書の検証 CNAME を書く（#2882）。id は段 1 で親のゾーンに
      // 書いたときの ExtraZoneRecords のまま（論理 ID を引き継ぐ。lib/zone-records.ts）。
      // 証明書は us-east-1 にあるので、検証 CNAME もそこで読む。
      new ZoneRecords(this, ZONE_RECORDS_ID, {
        zone,
        domainName: customDomain,
        target: aliasTarget,
        certificate,
        certificateRegion,
        manageValidationRecord: resolveManageValidationRecord(process.env.ROUTE53_MANAGE_VALIDATION_RECORD),
      });
    }

    // AppSync APIにタグ付与
    cdk.Tags.of(this.api).add('ResourceType', 'GraphQLAPI');

    // DynamoDB Data Source
    const dynamoDbDataSource = this.api.addDynamoDbDataSource(
      'MeshV2TableDataSource',
      this.table
    );

    // None Data Source for event pass-through
    const noneDataSource = this.api.addNoneDataSource('NoneDataSource');

    // Lambda function for complex operations (Dissolve, Leave, RecordEvents, etc.)
    const meshV2Lambda = new lambda.Function(this, 'MeshV2LambdaFunction', {
      functionName: `MeshV2-GraphQL${stageSuffix}`,
      runtime: lambda.Runtime.RUBY_4_0,
      handler: 'handlers/appsync_handler.lambda_handler',
      // lambda/tests は infra/shared のテストのコピー（CDK の Jest 用）。Ruby の Lambda には入れない
      // （入れると資産のハッシュが変わり、共有のテストを直すたびにメッシュの Lambda が出し直される）。
      code: lambda.Code.fromAsset(path.join(__dirname, '../lambda'), { exclude: [LAMBDA_ASSET_EXCLUDE] }),
      environment: {
        LANG: 'en_US.UTF-8',
        LC_ALL: 'en_US.UTF-8',
        DYNAMODB_TABLE_NAME: this.table.tableName,
        MESH_SECRET_KEY: process.env.MESH_SECRET_KEY || 'default-secret-key',
        MESH_HOST_HEARTBEAT_INTERVAL_SECONDS: process.env.MESH_HOST_HEARTBEAT_INTERVAL_SECONDS || '60',
        MESH_HOST_HEARTBEAT_TTL_SECONDS: process.env.MESH_HOST_HEARTBEAT_TTL_SECONDS || '150',
        MESH_MEMBER_HEARTBEAT_INTERVAL_SECONDS: process.env.MESH_MEMBER_HEARTBEAT_INTERVAL_SECONDS || '120',
        MESH_MEMBER_HEARTBEAT_TTL_SECONDS: process.env.MESH_MEMBER_HEARTBEAT_TTL_SECONDS || '600',
        MESH_MAX_CONNECTION_TIME_SECONDS: process.env.MESH_MAX_CONNECTION_TIME_SECONDS || defaultMaxConnTimeSeconds,
        MESH_EVENT_TTL_SECONDS: process.env.MESH_EVENT_TTL_SECONDS || '10',
        MESH_POLLING_INTERVAL_SECONDS: process.env.MESH_POLLING_INTERVAL_SECONDS || '2',
      },
      timeout: cdk.Duration.seconds(30),
    });

    // Grant Lambda permissions to DynamoDB
    this.table.grantReadWriteData(meshV2Lambda);

    // Lambda Data Source
    const meshV2DataSource = this.api.addLambdaDataSource(
      'MeshV2LambdaDataSource',
      meshV2Lambda
    );

    // Function: checkGroupExists (共通のグループ存在確認)
    const checkGroupExistsFunction = new appsync.AppsyncFunction(this, 'CheckGroupExistsFunction', {
      name: 'checkGroupExists',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      // 入力検査（hostId / nodeId の長さと文字・issue #1267）を連結する
      code: withMeshInputValidation(path.join(__dirname, '../js/functions/checkGroupExists.js'))
    });

    // Grant additional permissions for TransactWriteItems
    this.table.grantReadWriteData(dynamoDbDataSource.grantPrincipal);

    // Resolvers for Phase 2-1: Group Management

    // Query: listGroupsByDomain
    dynamoDbDataSource.createResolver('ListGroupsByDomainResolver', {
      typeName: 'Query',
      fieldName: 'listGroupsByDomain',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/resolvers/Query.listGroupsByDomain.js'))
    });

    // Query: searchGroupsByNamePrefix (cross-domain name prefix search)
    dynamoDbDataSource.createResolver('SearchGroupsByNamePrefixResolver', {
      typeName: 'Query',
      fieldName: 'searchGroupsByNamePrefix',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/resolvers/Query.searchGroupsByNamePrefix.js'))
    });

    // Query: listGroupStatuses
    dynamoDbDataSource.createResolver('ListGroupStatusesResolver', {
      typeName: 'Query',
      fieldName: 'listGroupStatuses',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: withNodeStatuses(path.join(__dirname, '../js/resolvers/Query.listGroupStatuses.js'))
    });

    // Query: getNodeStatus (Pipeline Resolver for better reliability)
    const findNodeMetadataFunction = new appsync.AppsyncFunction(this, 'FindNodeMetadataFunction', {
      name: 'findNodeMetadata',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/findNodeMetadata.js'))
    });

    const fetchNodeStatusFunction = new appsync.AppsyncFunction(this, 'FetchNodeStatusFunction', {
      name: 'fetchNodeStatus',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/fetchNodeStatus.js'))
    });

    new appsync.Resolver(this, 'GetNodeStatusResolver', {
      api: this.api,
      typeName: 'Query',
      fieldName: 'getNodeStatus',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [findNodeMetadataFunction, fetchNodeStatusFunction],
      code: appsync.Code.fromInline(`
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Query: listNodesInGroup
    dynamoDbDataSource.createResolver('ListNodesInGroupResolver', {
      typeName: 'Query',
      fieldName: 'listNodesInGroup',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/resolvers/Query.listNodesInGroup.js'))
    });

    // Query: listConnectedNodesByDomain (issue #5762)
    // 1 回の Query で読めるのは 1 MB までなので、同じ Function を並べて続きを読む
    const fetchDomainNodesFunction = new appsync.AppsyncFunction(this, 'FetchDomainNodesFunction', {
      name: 'fetchDomainNodes',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/fetchDomainNodes.js'))
    });

    new appsync.Resolver(this, 'ListConnectedNodesByDomainResolver', {
      api: this.api,
      typeName: 'Query',
      fieldName: 'listConnectedNodesByDomain',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: Array.from({ length: CONNECTED_NODES_MAX_PAGES }, () => fetchDomainNodesFunction),
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/resolvers/Query.listConnectedNodesByDomain.js'))
    });

    // Mutation: createGroup (Pipeline Resolver for idempotency)
    // Function 1: Check if group already exists for this hostId + domain
    const checkExistingGroupFunction = new appsync.AppsyncFunction(this, 'CheckExistingGroupFunction', {
      name: 'checkExistingGroup',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      // 入力検査（name / hostId の長さと文字・issue #1267）を連結する
      code: withMeshInputValidation(path.join(__dirname, '../js/functions/checkExistingGroup.js'))
    });

    // Function 2: Create group if not exists, or return existing group
    const createGroupIfNotExistsFunction = new appsync.AppsyncFunction(this, 'CreateGroupIfNotExistsFunction', {
      name: 'createGroupIfNotExists',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/createGroupIfNotExists.js'))
    });

    // Pipeline Resolver: createGroup
    new appsync.Resolver(this, 'CreateGroupPipelineResolver', {
      api: this.api,
      typeName: 'Mutation',
      fieldName: 'createGroup',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [checkExistingGroupFunction, createGroupIfNotExistsFunction],
      code: appsync.Code.fromInline(`
        // Pipeline resolver: pass through
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Mutation: joinGroup (Pipeline Resolver for consistency and expiresAt validation)
    const joinGroupFunction = new appsync.AppsyncFunction(this, 'JoinGroupFunction', {
      name: 'joinGroupFunction',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/joinGroupFunction.js'))
    });

    this.api.createResolver('JoinGroupResolver', {
      typeName: 'Mutation',
      fieldName: 'joinGroup',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [checkGroupExistsFunction, joinGroupFunction],
      code: appsync.Code.fromInline(`
        // Pipeline resolver: pass through
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Resolvers for Phase 2-2: High-Frequency Mutations

    // Mutation: renewHeartbeat
    const renewHeartbeatFunction = new appsync.AppsyncFunction(this, 'RenewHeartbeatFunction', {
      name: 'renewHeartbeatFunction',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/renewHeartbeatFunction.js'))
    });

    new appsync.Resolver(this, 'RenewHeartbeatResolver', {
      api: this.api,
      typeName: 'Mutation',
      fieldName: 'renewHeartbeat',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [checkGroupExistsFunction, renewHeartbeatFunction],
      code: appsync.Code.fromInline(`
        // Pipeline resolver: pass through
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Function: updateNodeTTL
    const updateNodeTTLFunction = new appsync.AppsyncFunction(this, 'UpdateNodeTTLFunction', {
      name: 'updateNodeTTL',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/updateNodeTTL.js'))
    });

    // Pipeline Resolver: sendMemberHeartbeat (グループ存在確認 → Node TTL更新)
    new appsync.Resolver(this, 'SendMemberHeartbeatResolver', {
      api: this.api,
      typeName: 'Mutation',
      fieldName: 'sendMemberHeartbeat',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [checkGroupExistsFunction, updateNodeTTLFunction],
      code: appsync.Code.fromInline(`
        // Pipeline resolver: pass through
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Function: reportDataByNode (main logic)
    const reportDataByNodeFunction = new appsync.AppsyncFunction(this, 'ReportDataByNodeFunction', {
      name: 'reportDataByNode',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/resolvers/Mutation.reportDataByNode.js'))
    });

    // Pipeline Resolver: reportDataByNode (グループ存在確認 → データ報告)
    new appsync.Resolver(this, 'ReportDataByNodePipelineResolver', {
      api: this.api,
      typeName: 'Mutation',
      fieldName: 'reportDataByNode',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [checkGroupExistsFunction, reportDataByNodeFunction],
      code: appsync.Code.fromInline(`
        // Pipeline resolver: pass through
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Function: fireEventsByNode (main logic for batch)
    const fireEventsByNodeFunction = new appsync.AppsyncFunction(this, 'FireEventsByNodeFunction', {
      name: 'fireEventsByNode',
      api: this.api,
      dataSource: noneDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/resolvers/Mutation.fireEventsByNode.js'))
    });

    // Pipeline Resolver: fireEventsByNode (グループ存在確認 → バッチイベント発火)
    new appsync.Resolver(this, 'FireEventsByNodePipelineResolver', {
      api: this.api,
      typeName: 'Mutation',
      fieldName: 'fireEventsByNode',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [checkGroupExistsFunction, fireEventsByNodeFunction],
      code: appsync.Code.fromInline(`
        // Pipeline resolver: pass through
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Mutation: recordEventsByNode (Lambda resolver due to BatchPutItem restrictions in JS)
    meshV2DataSource.createResolver('RecordEventsByNodeResolver', {
      typeName: 'Mutation',
      fieldName: 'recordEventsByNode',
    });

    // Query: getEventsSince
    dynamoDbDataSource.createResolver('GetEventsSinceResolver', {
      typeName: 'Query',
      fieldName: 'getEventsSince',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/resolvers/Query.getEventsSince.js'))
    });

    // Query: pollGroupData (issue #554)
    // ポーリング時のイベント取得とノードステータス取得を 1 リクエストに統合
    const fetchEventsForPollFunction = new appsync.AppsyncFunction(this, 'FetchEventsForPollFunction', {
      name: 'fetchEventsForPoll',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: appsync.Code.fromAsset(path.join(__dirname, '../js/functions/fetchEventsForPoll.js'))
    });

    const fetchNodeStatusesForPollFunction = new appsync.AppsyncFunction(this, 'FetchNodeStatusesForPollFunction', {
      name: 'fetchNodeStatusesForPoll',
      api: this.api,
      dataSource: dynamoDbDataSource,
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: withNodeStatuses(path.join(__dirname, '../js/functions/fetchNodeStatusesForPoll.js'))
    });

    new appsync.Resolver(this, 'PollGroupDataResolver', {
      api: this.api,
      typeName: 'Query',
      fieldName: 'pollGroupData',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      pipelineConfig: [fetchEventsForPollFunction, fetchNodeStatusesForPollFunction],
      code: appsync.Code.fromInline(`
        export function request(ctx) {
          return {};
        }
        export function response(ctx) {
          return ctx.prev.result;
        }
      `)
    });

    // Mutation: dissolveGroup (Lambda resolver)
    meshV2DataSource.createResolver('DissolveGroupResolver', {
      typeName: 'Mutation',
      fieldName: 'dissolveGroup',
    });

    // Mutation: createDomain (Lambda resolver)
    meshV2DataSource.createResolver('CreateDomainResolver', {
      typeName: 'Mutation',
      fieldName: 'createDomain',
    });

    // Mutation: leaveGroup (Lambda resolver)
    meshV2DataSource.createResolver('LeaveGroupResolver', {
      typeName: 'Mutation',
      fieldName: 'leaveGroup',
    });

    // Output API endpoint
    new cdk.CfnOutput(this, 'GraphQLApiEndpoint', {
      value: this.api.graphqlUrl,
      description: 'AppSync GraphQL API endpoint',
    });

    // Output API key
    new cdk.CfnOutput(this, 'GraphQLApiKey', {
      value: this.api.apiKey || '',
      description: 'AppSync API Key',
    });

    // Output API ID
    new cdk.CfnOutput(this, 'GraphQLApiId', {
      value: this.api.apiId,
      description: 'AppSync GraphQL API ID',
    });

    // Output Custom Domain URL
    if (customDomain) {
      new cdk.CfnOutput(this, 'CustomDomainUrl', {
        value: `https://${customDomain}/graphql`,
        description: 'AppSync Custom Domain URL',
      });
    }
  }
}
