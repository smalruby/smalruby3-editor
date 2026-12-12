// 構文木（Studuino IR）の上限（S12 = C）。
//
// ⚠️ ノード・深さ・ブロック定義の数・引数の数・呼び出しの深さ・本文の大きさは Lambda の上限と同じ数字にする。正は infra/smalruby-studuino-hex/lambda/ir.ts の
// `DEFAULT_IR_LIMITS`（ノード・深さ・変数）と policy.ts の `DEFAULT_LIMITS.maxRequestBytes`（本文の大きさ）。
// Lambda の値を変えたら、ここも変える（Lambda は環境変数でも変えられるので、本番の値と違うときは
// ブラウザで止めずに Lambda の 413 で分かる。ブラウザの検査は先に知らせるための目安）。
// 変数の数だけは、ブラウザの上限（32）を Lambda（64）より小さくして、ここで止める（S1）。
// Lambda の 64 はその上の守りとして残す。
// infra のコードは GUI から import しない（別のパッケージ・別のデプロイなので）。

/** 構文木の版（Lambda の `IR_VERSION`）。 */
export const STUDUINO_IR_VERSION = 1;

export const STUDUINO_IR_LIMITS = Object.freeze({
    /** ノード（文・式・リテラル・変数の参照）の数。Lambda の `maxNodes`。 */
    maxNodes: 10000,
    /** 入れ子の深さ（`main` の文が 1）。Lambda の `maxDepth`。 */
    maxDepth: 100,
    /**
     * 変数の数（ATmega168PA の RAM は 1KB で、ほかにも使うので少なめにする・S1）。
     * Lambda の `maxVariables`（64）より小さい。
     */
    maxVariables: 32,
    /** ブロック定義の数（#3162）。Lambda の `maxFunctions`。 */
    maxFunctions: 32,
    /** 1 つのブロック定義の引数の数。Lambda の `maxArguments`。 */
    maxArguments: 8,
    /**
     * 呼び出しの深さ（main から定義を呼ぶ段の数。呼ぶ定義の無い定義は 1）。呼ぶたびにスタックを使い、
     * RAM は 1KB しかないため。Lambda の `maxCallDepth`。
     */
    maxCallDepth: 8,
    /** リクエストの本文 `{"ir": ...}` の大きさ（バイト）。Lambda の `maxRequestBytes`。 */
    maxRequestBytes: 128 * 1024,
});
