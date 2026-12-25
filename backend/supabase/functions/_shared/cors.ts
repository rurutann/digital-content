// CORS（ブラウザから Edge Function を呼べるようにする設定）— T03
//
// 使い方：
//   const preflight = handleCors(request)
//   if (preflight) return preflight
//
// ブラウザは本番の呼び出しの前に OPTIONS で「呼んでよいか」を確かめに来る。
// そのときは handleCors が返す Response をそのまま返す。

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** OPTIONS（事前確認）なら返す Response を、それ以外なら null を返す */
export function handleCors(request: Request): Response | null {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  return null
}
