/**
 * EdgeOne Edge Function: POST /api/upload-sign
 *
 * 签发 Blob 预签名直传 URL。浏览器拿到 URL 后直接 PUT 文件到 Blob，
 * 字节流不经过函数（绕开函数 1MB Body 限制，支持大文件）。
 *
 * 鉴权：需在 EdgeOne 控制台配置环境变量 ADMIN_TOKEN，
 * 请求头携带 x-admin-token。
 */

import { getStore } from '@edgeone/pages-blob';

const STORE_NAME = 'images';
const ALLOWED_EXT = new Set(['webp', 'jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff']);

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function checkAuth(request, env) {
  const expected = env && env.ADMIN_TOKEN;
  if (!expected) {
    return { ok: false, res: jsonResponse({ error: '服务端未配置 ADMIN_TOKEN 环境变量，请在 EdgeOne 控制台设置后重试' }, 503) };
  }
  const token = request.headers.get('x-admin-token') || '';
  if (token !== expected) {
    return { ok: false, res: jsonResponse({ error: '鉴权失败，请检查管理口令' }, 401) };
  }
  return { ok: true };
}

export default async function onRequest({ request, env }) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const auth = checkAuth(request, env);
  if (!auth.ok) return auth.res;

  try {
    const body = await request.json();
    const contentType = body.contentType || 'application/octet-stream';

    // 从扩展名推断安全后缀（不信任原始文件名）
    const rawName = String(body.name || '');
    const ext = (rawName.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return jsonResponse({ error: `不支持的文件类型: .${ext}` }, 400);
    }

    // 唯一 Key：时间戳 + 随机串，内容不可变，可安全长期缓存
    const rand = Math.random().toString(36).slice(2, 8);
    const key = `uploads/${Date.now()}-${rand}.${ext}`;

    const store = getStore(STORE_NAME);
    const { url, expiresAt } = await store.createUploadUrl(key, {
      expireSeconds: 3600,
      contentType,
    });

    return jsonResponse({ url, key, expiresAt });
  } catch (error) {
    console.error('[/api/upload-sign] Error:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
}
