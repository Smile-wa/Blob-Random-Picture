/**
 * EdgeOne Edge Function: POST /api/upload-confirm
 *
 * 上传直传完成后的确认接口：把图片元数据（宽高、大小）
 * 写入 Blob 元数据文件，随机图 API 与图库据此纳管新图片。
 *
 * 鉴权：同 /api/upload-sign，需 ADMIN_TOKEN。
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

async function readMetadata(store) {
  const meta = await store.get(META_KEY, { type: 'json' });
  if (meta && Array.isArray(meta.pc) && Array.isArray(meta.mobile)) return meta;
  return { pc: [], mobile: [], updatedAt: '' };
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
    const width = Number(body.width);
    const height = Number(body.height);
    const size = Number(body.size);

    if (!key.startsWith('uploads/')) {
      return jsonResponse({ error: '非法的图片 Key' }, 400);
    }
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return jsonResponse({ error: '缺少有效的图片宽高' }, 400);
    }

    // 确认文件确实已上传到 Blob
    const imageStore = getStore(IMAGE_STORE);
    const exists = await imageStore.get(key, { type: 'arrayBuffer' });
    if (!exists) {
      return jsonResponse({ error: 'Blob 中未找到该文件，请先完成直传' }, 404);
    }

    const metaStore = getStore(META_STORE);
    const meta = await readMetadata(metaStore);

    const entry = {
      src: key,
      thumb: null, // 动态图片暂不生成缩略图，图库回退显示原图
      width: Math.round(width),
      height: Math.round(height),
      size: size > 0 ? (size / 1024).toFixed(2) + ' KB' : '-',
      mtime: new Date().toISOString(),
    };

    // 横屏归 PC，竖屏归移动端（与静态图库分类规则一致）
    if (entry.width > entry.height) {
      // 同 Key 重复确认时先移除旧条目
      meta.pc = meta.pc.filter((img) => img.src !== key);
      meta.pc.push(entry);
    } else {
      meta.mobile = meta.mobile.filter((img) => img.src !== key);
      meta.mobile.push(entry);
    }
    meta.updatedAt = new Date().toISOString();

    await metaStore.setJSON(META_KEY, meta);

    return jsonResponse({ ok: true, entry });
  } catch (error) {
    console.error('[/api/upload-confirm] Error:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
}
