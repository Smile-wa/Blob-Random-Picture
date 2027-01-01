/**
 * EdgeOne Edge Function: POST /api/verify
 *
 * 校验管理密码，供 /admin 页面进入前验证。
 * 请求头携带 x-admin-password，与服务端环境变量 PASSWORD 比对。
 */

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export default async function onRequest({ request, env }) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const expected = env && env.PASSWORD;
  if (!expected) {
    return jsonResponse({ error: '服务端未配置 PASSWORD 环境变量，请在 EdgeOne 控制台设置后重试' }, 503);
  }

  const password = request.headers.get('x-admin-password') || '';
  if (password !== expected) {
    return jsonResponse({ ok: false, error: '密码错误' }, 401);
  }

  return jsonResponse({ ok: true });
}
