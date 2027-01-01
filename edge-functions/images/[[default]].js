/**
 * EdgeOne Edge Function: GET /images/*  (catch-all)
 *
 * 动态图片读取：从 EdgeOne Blob 存储读取静态资产中没有的图片
 * （例如通过 /admin 上传的图片），并写入边缘缓存。
 *
 * 路由优先级：EdgeOne 对 /images/xxx 的请求先匹配静态资源
 * （public/images 部署产物），未命中的再路由到本函数读取 Blob。
 */

import { getStore } from '@edgeone/pages-blob';

const STORE_NAME = 'images';
const MIME = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
};

function getCacheKey(request) {
  return new Request(request.url, { method: 'GET', headers: { 'accept': request.headers.get('accept') || '*/*' } });
}

export default async function onRequest(context) {
  const { request } = context;

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const raw = Array.isArray(context.params.default)
      ? context.params.default.join('/')
      : context.params.default;
    const key = decodeURIComponent(raw || '');

    // 边缘缓存命中则直接返回，减少函数执行与 Blob 读取
    let cache = null;
    try {
      if (typeof caches !== 'undefined' && caches.default) {
        cache = caches.default;
        const cached = await cache.match(getCacheKey(request));
        if (cached) return cached;
      }
    } catch (_) { /* 缓存不可用时降级为直接读取 */ }

    const store = getStore(STORE_NAME);
    const buffer = await store.get(key, { type: 'arrayBuffer' });
    if (!buffer) {
      return new Response('Not found', { status: 404 });
    }

    const ext = (key.split('.').pop() || '').toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';

    const response = new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.byteLength),
        // 上传文件名带唯一时间戳前缀，内容不可变，可长期缓存
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      },
    });

    if (cache) {
      try { await cache.put(getCacheKey(request), response.clone()); } catch (_) {}
    }
    return response;
  } catch (error) {
    console.error('[/images] Error:', error);
    return new Response('Internal server error', { status: 500 });
  }
}
