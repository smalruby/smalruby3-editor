/** 作品をスマホで見せる（#5778）の置き場所・ルート・流量の制限。 */
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { ClassroomStack } from '../../lib/classroom-stack';

const synth = (stage: string) => {
  const saved = { ...process.env };
  process.env.CLASSROOM_CUSTOM_DOMAIN = 'false';
  delete process.env.DEV_BYPASS_TOKEN;
  delete process.env.PLAY_SHARE_MINUTES;
  try {
    const app = new cdk.App({ context: { stage, 'aws:cdk:bundling-stacks': [] } });
    return Template.fromStack(new ClassroomStack(app, 'PlayShareTestStack', {
      env: { account: '123456789012', region: 'ap-northeast-1' },
    }));
  } finally {
    process.env = saved;
  }
};

const VIEWER_ROUTES = ['POST /play/open', 'POST /play/start', 'POST /play/code/open', 'POST /play/code/start'];

describe.each(['stg', 'prod'])('%s', (stage) => {
  const template = synth(stage);

  test('共有の表は TTL つき・ストリームなし', () => {
    const tables = template.findResources('AWS::DynamoDB::Table', {
      Properties: { TableName: stage === 'prod' ? 'ClassroomPlayShares' : 'ClassroomPlayShares-stg' },
    });
    const [table] = Object.values(tables);
    expect(table.Properties.TimeToLiveSpecification).toEqual({ AttributeName: 'ttl', Enabled: true });
    expect(table.Properties.StreamSpecification).toBeUndefined();
  });

  test('play/ は 1 日で消える', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      LifecycleConfiguration: {
        Rules: Match.arrayWith([Match.objectLike({ Prefix: 'play/', ExpirationInDays: 1, Status: 'Enabled' })]),
      },
    });
  });

  test('期限は、環境変数が無ければ 60 分', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: Match.objectLike({ PLAY_SHARE_MINUTES: '60' }) },
    });
  });

  test('出す・確定・やめる・開くのルートがある', () => {
    for (const RouteKey of [
      'POST /classrooms/{classroomId}/play-share',
      'DELETE /classrooms/{classroomId}/play-share',
      'POST /classrooms/{classroomId}/play-share/{shareId}/complete',
      ...VIEWER_ROUTES,
    ]) template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey });
  });

  test('開くルートに個別の制限があり、合言葉は QR より厳しい。ルートができてから設定する', () => {
    const [apiStage] = Object.values(template.findResources('AWS::ApiGatewayV2::Stage'));
    const settings = apiStage.Properties.RouteSettings;
    const routes = template.findResources('AWS::ApiGatewayV2::Route');
    for (const key of VIEWER_ROUTES) {
      expect(settings[key].ThrottlingRateLimit).toBeGreaterThan(0);
      const id = Object.keys(routes).find(name => routes[name].Properties.RouteKey === key);
      expect(apiStage.DependsOn).toContain(id);
    }
    expect(settings['POST /play/code/open'].ThrottlingRateLimit)
      .toBeLessThan(settings['POST /play/open'].ThrottlingRateLimit);
    expect(settings['POST /classrooms/join']).toBeDefined();
  });
});
