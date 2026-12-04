/**
 * カスタムドメインのレコードを、子のゾーンに加えて親のゾーン（`smalruby.app`）にも書く (#2876)。
 *
 * **正本は `infra/shared/extra-zone-records.ts`**。各 CDK プロジェクトの `lib/extra-zone-records.ts` は
 * そのコピーなので直接編集しない。正本を直してから `node infra/shared/sync.js` で配る。
 *
 * `api.smalruby.app` のゾーンを `smalruby.app` へまとめる（docs/hosting/README.md の段 12）ための
 * 案 A「二重に書く」の段 1。子のゾーンのレコードはそのまま残し、親のゾーンに同じ名前の ALIAS と、
 * 証明書の検証 CNAME を足す。委任の NS が親にあるあいだは、親に置いた `x.api.smalruby.app` の
 * レコードは応答されない（委任が勝つ）ので、見えない変更になる。委任を消した時点で、親の
 * レコードがそのまま応答を引き継ぐ。
 *
 * 検証 CNAME も写すのは、あとで子のゾーンをやめて証明書を親で検証し直すとき、同じ値で通るように
 * するため。CloudFormation の `AWS::CertificateManager::Certificate` は検証レコードの名前と値を
 * 属性として返さないので、ACM の DescribeCertificate をカスタムリソースで呼んで読む。
 * 証明書がスタックと別のリージョンにあるとき（AppSync の証明書は us-east-1・#2877）は
 * `certificateRegion` を渡し、そのリージョンで呼ぶ。
 */
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as cr from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';

/** `ROUTE53_EXTRA_ZONE_NAME` を省いたときの親のゾーン。 */
export const DEFAULT_EXTRA_ZONE_NAME = 'smalruby.app';

/** DescribeCertificate の応答から読む、検証 CNAME の名前と値（ドメインは 1 つだけの証明書）。 */
export const VALIDATION_RECORD_NAME_PATH = 'Certificate.DomainValidationOptions.0.ResourceRecord.Name';
export const VALIDATION_RECORD_VALUE_PATH = 'Certificate.DomainValidationOptions.0.ResourceRecord.Value';

const stripTrailingDot = (name: string): string => (name.endsWith('.') ? name.slice(0, -1) : name);

/**
 * レコードを足す親のゾーンを決める。足さないときは undefined。
 *
 * - `false` なら足さない。空・未設定なら `smalruby.app`。
 * - 子のゾーン（`ROUTE53_PARENT_ZONE_NAME`）と同じゾーンなら、もう書いてあるので足さない。
 * - カスタムドメインがそのゾーンの下に無ければ足さない（別のドメインで上書きしたとき）。
 * @param extraZoneName - `ROUTE53_EXTRA_ZONE_NAME` の値。
 * @param parentZoneName - いまレコードを書いている子のゾーン（`ROUTE53_PARENT_ZONE_NAME`）。
 * @param customDomain - カスタムドメイン（例: `rubytee.api.smalruby.app`）。
 * @returns 親のゾーンの名前か undefined。
 */
export const resolveExtraZoneName = (
  extraZoneName: string | undefined,
  parentZoneName: string,
  customDomain: string,
): string | undefined => {
  const raw = (extraZoneName ?? '').trim();
  if (raw === 'false') return undefined;
  const zoneName = stripTrailingDot(raw || DEFAULT_EXTRA_ZONE_NAME).toLowerCase();
  if (zoneName === stripTrailingDot(parentZoneName).toLowerCase()) return undefined;
  if (!stripTrailingDot(customDomain).toLowerCase().endsWith(`.${zoneName}`)) return undefined;
  return zoneName;
};

export interface ExtraZoneRecordsProps {
  /** 親のゾーンの名前（`resolveExtraZoneName` の結果）。 */
  readonly zoneName: string;
  /** カスタムドメイン（FQDN。例: `rubytee.api.smalruby.app`）。 */
  readonly domainName: string;
  /** 子のゾーンの ALIAS と同じ向き先。 */
  readonly target: route53.RecordTarget;
  /** カスタムドメインの証明書（DNS 検証・ドメインは 1 つ）。 */
  readonly certificate: acm.ICertificate;
  /**
   * 証明書のあるリージョン。スタックと同じなら省く。
   * AppSync・CloudFront のカスタムドメインの証明書は us-east-1 にあるので `'us-east-1'` を渡す。
   */
  readonly certificateRegion?: string;
}

/** 親のゾーンに、カスタムドメインの ALIAS と証明書の検証 CNAME を足す。 */
export class ExtraZoneRecords extends Construct {
  public readonly zone: route53.IHostedZone;

  constructor(scope: Construct, id: string, props: ExtraZoneRecordsProps) {
    super(scope, id);

    this.zone = route53.HostedZone.fromLookup(this, 'HostedZone', { domainName: props.zoneName });

    // 末尾に `.` を付けて FQDN として渡す（付けないと CDK がゾーン名を後ろに足す）。
    new route53.ARecord(this, 'ApiAliasRecord', {
      zone: this.zone,
      recordName: `${stripTrailingDot(props.domainName)}.`,
      target: props.target,
    });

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
      hostedZoneId: this.zone.hostedZoneId,
      name: validation.getResponseField(VALIDATION_RECORD_NAME_PATH),
      type: 'CNAME',
      ttl: '300',
      resourceRecords: [validation.getResponseField(VALIDATION_RECORD_VALUE_PATH)],
    });
  }
}
