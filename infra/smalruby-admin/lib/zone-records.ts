/**
 * API のカスタムドメインのレコード（ALIAS と証明書の検証 CNAME）を `smalruby.app` のゾーンに書く (#2876, #2882)。
 *
 * **正本は `infra/shared/zone-records.ts`**。各 CDK プロジェクトの `lib/zone-records.ts` は
 * そのコピーなので直接編集しない。正本を直してから `node infra/shared/sync.js` で配る。
 *
 * `api.smalruby.app` のゾーンを `smalruby.app` へまとめた（docs/hosting/README.md の段 12）。
 * - ドメイン名（`<stage>.rubytee.api.smalruby.app` など）の土台は `API_BASE_DOMAIN`（既定 `api.smalruby.app`）。
 * - レコードを書くゾーンは `ROUTE53_ZONE_NAME`（既定 `smalruby.app`）。ドメイン名とゾーン名は別に決める。
 *
 * 段 1 では、子のゾーン（`api.smalruby.app`）に加えて親のゾーンにも同じレコードを書いた（コンストラクトの
 * id は `ExtraZoneRecords`）。この部品はその id（`ZONE_RECORDS_ID`）をそのまま使い、親にもうある
 * レコードを同じ論理 ID で引き継ぐ。id を変えると CloudFormation が同じ名前のレコードを新しく作ろうとして
 * 「already exists」で落ち、検証 CNAME を消すと証明書の更新が通らなくなる。
 *
 * 検証 CNAME は、CloudFormation の `AWS::CertificateManager::Certificate` が名前と値を属性として
 * 返さないので、ACM の DescribeCertificate をカスタムリソースで呼んで読む。証明書がスタックと
 * 別のリージョンにあるとき（AppSync の証明書は us-east-1・#2877）は `certificateRegion` を渡す。
 * ACM（と mesh-v2 の DnsValidatedCertificate）も同じ名前と値の CNAME を UPSERT するので、値はぶつからない。
 * ただし**新しく作るスタック**では、ACM が先に CNAME を作り、ここの `AWS::Route53::RecordSet` の作成が
 * 「already exists」で落ちる。そのときは `ROUTE53_MANAGE_VALIDATION_RECORD=false` にする。
 */
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as cr from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';

/** `ROUTE53_ZONE_NAME` を省いたときのゾーン。 */
export const DEFAULT_ZONE_NAME = 'smalruby.app';

/** `API_BASE_DOMAIN` を省いたときの、カスタムドメインの土台。 */
export const DEFAULT_API_BASE_DOMAIN = 'api.smalruby.app';

/** 段 1 で親のゾーンにレコードを作ったときのコンストラクトの id。論理 ID を引き継ぐので変えない。 */
export const ZONE_RECORDS_ID = 'ExtraZoneRecords';

/** DescribeCertificate の応答から読む、検証 CNAME の名前と値（ドメインは 1 つだけの証明書）。 */
export const VALIDATION_RECORD_NAME_PATH = 'Certificate.DomainValidationOptions.0.ResourceRecord.Name';
export const VALIDATION_RECORD_VALUE_PATH = 'Certificate.DomainValidationOptions.0.ResourceRecord.Value';

const normalize = (name: string): string => {
  const trimmed = name.trim().toLowerCase();
  return trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;
};

/**
 * カスタムドメインの土台を決める。
 * @param apiBaseDomain - `API_BASE_DOMAIN` の値。
 * @returns 土台のドメイン（例: `api.smalruby.app`）。
 */
export const resolveApiBaseDomain = (apiBaseDomain: string | undefined): string =>
  normalize(apiBaseDomain ?? '') || DEFAULT_API_BASE_DOMAIN;

/**
 * レコードを書くゾーンを決める。カスタムドメインがそのゾーンの下に無ければ合成を止める
 * （別のドメインで上書きしたときは、そのドメインのゾーンを `ROUTE53_ZONE_NAME` で渡す）。
 * @param zoneName - `ROUTE53_ZONE_NAME` の値。
 * @param customDomain - カスタムドメイン（例: `rubytee.api.smalruby.app`）。
 * @returns ゾーンの名前。
 */
export const resolveZoneName = (zoneName: string | undefined, customDomain: string): string => {
  const zone = normalize(zoneName ?? '') || DEFAULT_ZONE_NAME;
  const domain = normalize(customDomain);
  if (domain !== zone && !domain.endsWith(`.${zone}`)) {
    throw new Error(
      `カスタムドメイン ${customDomain} がゾーン ${zone} の下にありません。` +
        'ROUTE53_ZONE_NAME にそのドメインのゾーンを設定してください。',
    );
  }
  return zone;
};

/**
 * 検証 CNAME をこのスタックで持つかを決める。
 * @param value - `ROUTE53_MANAGE_VALIDATION_RECORD` の値。`false` のときだけ持たない。
 * @returns 持つなら true。
 */
export const resolveManageValidationRecord = (value: string | undefined): boolean =>
  (value ?? '').trim().toLowerCase() !== 'false';

export interface ZoneRecordsProps {
  /** レコードを書くゾーン（`resolveZoneName` のゾーンを引いたもの）。 */
  readonly zone: route53.IHostedZone;
  /** カスタムドメイン（FQDN。例: `rubytee.api.smalruby.app`）。 */
  readonly domainName: string;
  /** ALIAS の向き先。 */
  readonly target: route53.RecordTarget;
  /** カスタムドメインの証明書（DNS 検証・ドメインは 1 つ）。 */
  readonly certificate: acm.ICertificate;
  /**
   * 証明書のあるリージョン。スタックと同じなら省く。
   * AppSync・CloudFront のカスタムドメインの証明書は us-east-1 にあるので `'us-east-1'` を渡す。
   */
  readonly certificateRegion?: string;
  /** 検証 CNAME を書くか（既定 true。`resolveManageValidationRecord`）。 */
  readonly manageValidationRecord?: boolean;
}

/** ゾーンに、カスタムドメインの ALIAS と証明書の検証 CNAME を書く。 */
export class ZoneRecords extends Construct {
  constructor(scope: Construct, id: string, props: ZoneRecordsProps) {
    super(scope, id);

    // 末尾に `.` を付けて FQDN として渡す（付けないと CDK がゾーン名を後ろに足す）。
    new route53.ARecord(this, 'ApiAliasRecord', {
      zone: props.zone,
      recordName: `${normalize(props.domainName)}.`,
      target: props.target,
    });

    if (props.manageValidationRecord === false) return;

    const validation = new cr.AwsCustomResource(this, 'CertificateValidationLookup', {
      onUpdate: {
        service: 'ACM',
        action: 'DescribeCertificate',
        region: props.certificateRegion,
        parameters: { CertificateArn: props.certificate.certificateArn },
        physicalResourceId: cr.PhysicalResourceId.of(props.certificate.certificateArn),
        outputPaths: [VALIDATION_RECORD_NAME_PATH, VALIDATION_RECORD_VALUE_PATH],
      },
      policy: cr.AwsCustomResourcePolicy.fromSdkCalls({
        resources: [props.certificate.certificateArn],
      }),
      installLatestAwsSdk: false,
    });

    // 名前はデプロイ時に決まる（トークン）ので、`route53.CnameRecord` を使わずに L1 で書く。
    // L2 はトークンの名前の後ろにもゾーン名を足してしまう。
    new route53.CfnRecordSet(this, 'CertificateValidationRecord', {
      hostedZoneId: props.zone.hostedZoneId,
      name: validation.getResponseField(VALIDATION_RECORD_NAME_PATH),
      type: 'CNAME',
      ttl: '300',
      resourceRecords: [validation.getResponseField(VALIDATION_RECORD_VALUE_PATH)],
    });
  }
}
