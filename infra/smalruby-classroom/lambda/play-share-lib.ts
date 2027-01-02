/**
 * 作品をスマホで見せる（EPIC #5707・#5778）の判断。
 *
 * クラスの生徒か先生が作品を短い時間だけ預け、QR の値か合言葉を持つ人が、参加もログインもせずに開く。
 * 設計の正は docs/classroom/architecture.md の「作品をスマホで見せる」。
 *
 * I/O は handler.ts に置き、ここは判断だけを持つ。
 */

import * as crypto from 'crypto';

/** 作品の置き場所（1 日の lifecycle が付く。lib/classroom-stack.ts も使う）。 */
export const PLAY_SHARE_PREFIX = 'play/';

/** 預けられる作品の大きさの上限（バイト）。 */
export const MAX_PLAY_SHARE_BYTES = 10 * 1024 * 1024;

/** 合言葉の長さ。 */
export const PLAY_CODE_LENGTH = 8;

/** 期限の既定（分）。 */
export const DEFAULT_PLAY_SHARE_MINUTES = 60;

/** 期限の上限（秒）。作品のファイルが 1 日で消えるので、それより長くしない。 */
const MAX_PLAY_SHARE_SECONDS = 24 * 60 * 60;

export type PlayShareStatus = 'uploading' | 'ready';

type Row = Record<string, unknown>;

/** 作品の S3 の鍵。 */
export const playShareObjectKey = (shareId: string): string => `${PLAY_SHARE_PREFIX}${shareId}/project.sb3`;

/**
 * この QR コードだけのメッシュのドメインを作る。
 * メッシュのサーバーはドメインをログに残すので、QR の値・合言葉・クラスの値からは作らない（ログから作品を開けないように）。
 * 16 進の 32 文字にして、QR の値（base64url の 22 文字）とは見た目でも区別できるようにする。
 */
export const newPlayMeshDomain = (): string => crypto.randomBytes(16).toString('hex');

/** QR の値（16 バイトの乱数の base64url）の形か。 */
export const isPlayShareId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{22}$/.test(value);

/**
 * 打たれた合言葉を、比べる形にそろえる。大文字・全角・あいだの空白とハイフンを許す。
 * @param value - 送られてきた値
 * @returns 合言葉の形なら小文字の 8 文字、ちがえば null
 */
export function normalizePlayCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  const code = value.normalize('NFKC').replace(/[\s-]/g, '').toLowerCase();
  // 参加コードと同じ 32 種の文字（i・o・0・1 を除く）。
  return code.length === PLAY_CODE_LENGTH && /^[a-hj-np-z2-9]+$/.test(code) ? code : null;
}

/** クラスの「作品をスマホで見せる」の設定。無い・形がちがうときは切。 */
export function playShareSettingOf(group: Row | undefined): { enabled: boolean } {
  const raw = group?.playShare;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { enabled: false };
  return { enabled: (raw as Row).enabled === true };
}

/** 設定を入にした時刻（ミリ秒）。無ければ 0。 */
const playShareEnabledAt = (group: Row | undefined): number => {
  const at = (group?.playShare as Row | undefined)?.enabledAt;
  return typeof at === 'number' ? at : 0;
};

/**
 * 先生が設定を変えたときに、クラスの行に書く値。
 * 切から入にした時刻を残し、それより前に出したものを開かせない。切は先生が見せるのを止める手段なので、
 * ほかの生徒のために入に戻しても、止めたものが開くようにはしない。
 * @param group - いまのクラス
 * @param enabled - 先生が選んだ値
 * @param nowMs - いまの時刻
 * @returns クラスの `playShare` に書く値
 */
export function nextPlayShareSetting(
  group: Row, enabled: boolean, nowMs: number,
): { enabled: boolean; enabledAt?: number } {
  if (!enabled) return { enabled };
  return { enabled, enabledAt: playShareSettingOf(group).enabled ? playShareEnabledAt(group) : nowMs };
}

/**
 * 環境変数の期限（分）を秒で読む。無い・数でない・0 以下なら既定の 60 分。
 * @param minutes - `PLAY_SHARE_MINUTES` の値
 * @returns 期限の長さ（秒）
 */
export function playShareSeconds(minutes: string | undefined): number {
  const parsed = Math.floor(Number(minutes || '') * 60);
  const seconds = Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_PLAY_SHARE_MINUTES * 60;
  return Math.min(seconds, MAX_PLAY_SHARE_SECONDS);
}

/**
 * 出すときに頼まれた期限。確かめのために、prod のほかでだけ、短くすることができる。
 * @param stage - デプロイ先
 * @param seconds - 決まっている期限（秒）
 * @param requested - 頼まれた期限（秒）
 * @returns 使う期限（秒）
 */
export function requestedPlayShareSeconds(stage: string, seconds: number, requested: unknown): number {
  const valid = stage !== 'prod' && typeof requested === 'number' && Number.isInteger(requested)
    && requested > 0 && requested < seconds;
  return valid ? requested : seconds;
}

/**
 * 「1 人 1 つ」の鍵（生徒）。課題を移っても変わらない席の印を使う。
 * 印ができる前に参加した古い行には無いので、そのときは席そのものを鍵にする。
 */
export const playShareOwnerKeyOfSeat = (row: Row): string =>
  `seat:${typeof row.classSeatId === 'string' ? row.classSeatId : `${row.classroomId}#${row.memberId}`}`;

/** 「1 人 1 つ」の鍵（先生）。 */
export const playShareOwnerKeyOfTeacher = (teacherSub: string): string => `teacher:${teacherSub}`;

/**
 * 出したときから、同じ生徒が座り続けている席か。
 *
 * セッションでは比べない: 課題を移って戻ると、同じ生徒でも新しいセッションで行が書き直される。
 * `joinedAt` は、移って戻ったときだけ引き継がれ、出た・席を空けた・引き継がれたあとの参加では新しくなる。
 * @param share - 共有の記録
 * @param row - いまの席の行
 * @returns 同じ生徒の、席を空けられていない行なら true
 */
export function isSameSeatOccupancy(share: Row, row: Row | undefined): boolean {
  return !!row && row.kicked !== true
    && typeof row.joinedAt === 'string' && row.joinedAt === share.joinedAt
    // 印の無い古い行には、課題を移ったときに印が付く。移った先で出たことを、印の無い記録からは
    // たどれないので、移った時点で止める（どちらも無ければ同じ席）。
    && row.classSeatId === share.classSeatId;
}

const isLive = (item: Row | undefined, nowMs: number): boolean =>
  !!item && !(typeof item.ttl === 'number' && item.ttl * 1000 < nowMs);

/** そのクラスで、いま作品を見せてよいか（設定が入で、クラスが終わっていない）。 */
export const isPlayShareAllowed = (group: Row | undefined, nowMs: number): boolean =>
  isLive(group, nowMs) && group!.status !== 'archived' && playShareSettingOf(group).enabled;

export interface OpenableArgs {
  /** 出した人の記録。 */
  share: Row | undefined;
  /** 開こうとしている QR の値（合言葉なら、それが指す値）。 */
  shareId: string;
  /** 出した課題。 */
  classroom: Row | undefined;
  /** その課題のクラス。 */
  group: Row | undefined;
  /** 出した生徒の席の、いまの行（先生が出したものでは使わない）。 */
  membership: Row | undefined;
  nowMs: number;
}

/** いま開けるか。TTL と S3 が消えるのは遅れるので、開くたびに全部を見る。 */
export function isPlayShareOpenable(args: OpenableArgs): boolean {
  const { share, shareId, classroom, group, membership, nowMs } = args;
  return !!share && share.shareId === shareId && share.status === 'ready'
    && typeof share.expiresAt === 'number' && nowMs < share.expiresAt
    && isLive(classroom, nowMs) && classroom!.status === 'active'
    && isPlayShareAllowed(group, nowMs)
    && (typeof share.issuedAt === 'number' ? share.issuedAt : 0) >= playShareEnabledAt(group)
    && (share.role === 'teacher' || isSameSeatOccupancy(share, membership));
}

/**
 * 鍵ごとに回数を数える、Lambda のインスタンスの中だけの制限（参加の制限と同じ方式）。
 * @param options - 窓の長さと、そのあいだに許す回数
 * @returns 許すなら true を返す関数
 */
export function createRateLimiter(
  { windowMs, max, now = () => Date.now() }: { windowMs: number; max: number; now?: () => number },
): (key: string) => boolean {
  const windows = new Map<string, { count: number; startedAt: number }>();
  return (key) => {
    const at = now();
    if (windows.size > 1000) {
      for (const [k, w] of windows) if (at - w.startedAt >= windowMs) windows.delete(k);
    }
    const current = windows.get(key);
    if (!current || at - current.startedAt >= windowMs) {
      windows.set(key, { count: 1, startedAt: at });
      return true;
    }
    current.count += 1;
    return current.count <= max;
  };
}
