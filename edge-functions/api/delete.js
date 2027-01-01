/**
 * EdgeOne Edge Function: POST /api/delete
 *
 * 删除 Blob 中的动态图片并同步更新元数据。
 * 仅允许删除 uploads/ 前缀的动态上传图片。
 *
 * 鉴权：同 /api/upload-sign，需 PASSWORD。
 */

import { getStore } from '@edgeone/pages-blob';

const IMAGE_STORE = 'images';
const META_STORE = 'images-meta';
const META_KEY = 'metadata.json';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function checkAuth(request, env) {
  const expected = env && env.PASSWORD;
  if (!expected) {
    return { ok: false, res: jsonResponse({ error: '服务端未配置 PASSWORD 环境变量，请在 EdgeOne 控制台设置后重试' }, 503) };
  }
  const token = request.headers.get('x-admin-password') || '';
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
    const key = String(body.key || '');

    if (!key.startsWith('uploads/')) {
      return jsonResponse({ error: '仅允许删除动态上传的图片' }, 400);
    }

    const imageStore = getStore(IMAGE_STORE);
    await imageStore.delete(key);

    // 从元数据中移除对应条目（强一致读写，避免并发上传期间读到旧数据覆盖新记录）
    const metaStore = getStore({ name: META_STORE, consistency: 'strong' });
    const meta = await metaStore.get(META_KEY, { type: 'json', consistency: 'strong' });
    if (meta) {
      const before = (meta.pc || []).length + (meta.mobile || []).length;
      meta.pc = (meta.pc || []).filter((img) => img.src !== key);
      meta.mobile = (meta.mobile || []).filter((img) => img.src !== key);
      const after = meta.pc.length + meta.mobile.length;
      if (after !== before) {
        meta.updatedAt = new Date().toISOString();
        await metaStore.setJSON(META_KEY, meta);
      }
    }

    return jsonResponse({ ok: true });
  } catch (error) {
    console.error('[/api/delete] Error:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
}
