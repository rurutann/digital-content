// エラーと応答の形（docs/api.md 2章）— T03
//
// すべての Edge Function は、失敗したとき { code, message } を返す。
// HTTP の状態コードは code から自動で決まる（api.md 2.2 の表）。
//
// 使い方：
//   return jsonResponse(200, { room_id, expires_at })        // 成功
//   return errorResponse('ROOM_EXPIRED')                     // 失敗（message は省略可）
//   throw new ApiError('NOT_MEMBER')                         // 関数の途中で止めたいとき
//   } catch (error) { return toErrorResponse(error) }        // 最後にまとめて変換

import { corsHeaders } from './cors.ts'

/** HTTP の状態コード（api.md 2.2） */
export const ERROR_STATUS = {
  UNAUTHENTICATED: 401,
  NOT_MEMBER: 403,
  FORBIDDEN: 403,
  ROOM_NOT_FOUND: 404,
  PHOTO_NOT_FOUND: 404,
  ROOM_EXPIRED: 410,
  PHOTO_LIMIT_EXCEEDED: 409,
  STORAGE_LIMIT_EXCEEDED: 409,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FORMAT: 415,
  INTERNAL_ERROR: 500,
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

/** message を省略したときの文言（確認用。画面の出し分けには code を使う） */
const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'ログインが必要です',
  NOT_MEMBER: 'このルームに参加していません',
  FORBIDDEN: 'この操作はできません',
  ROOM_NOT_FOUND: 'ルームが見つかりません',
  PHOTO_NOT_FOUND: '写真が見つかりません',
  ROOM_EXPIRED: 'このルームは期限切れです',
  PHOTO_LIMIT_EXCEEDED: '写真の枚数が上限に達しました',
  STORAGE_LIMIT_EXCEEDED: '容量の上限に達しました',
  FILE_TOO_LARGE: 'ファイルが大きすぎます',
  UNSUPPORTED_FORMAT: '対応していない形式です',
  INTERNAL_ERROR: '予期しないエラーが発生しました',
}

/** 関数の途中で失敗を知らせるためのエラー。toErrorResponse で応答に変わる */
export class ApiError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message?: string) {
    super(message ?? DEFAULT_MESSAGES[code])
    this.name = 'ApiError'
    this.code = code
  }
}

/** JSON の応答を作る（CORS のヘッダー付き） */
export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** 失敗の応答 { code, message } を作る */
export function errorResponse(code: ErrorCode, message?: string): Response {
  return jsonResponse(ERROR_STATUS[code], { code, message: message ?? DEFAULT_MESSAGES[code] })
}

/**
 * catch したエラーを応答に変える。
 * ApiError ならその code で返し、それ以外（想定外）はログに残して INTERNAL_ERROR を返す。
 * 想定外のエラーの中身は画面に返さない（内部の情報が漏れないようにするため）。
 */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return errorResponse(error.code, error.message)
  }
  console.error(error)
  return errorResponse('INTERNAL_ERROR')
}
