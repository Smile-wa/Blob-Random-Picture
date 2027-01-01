/**
 * EdgeOne Edge Function: GET /api/random
 *
 * 运行在 EdgeOne 边缘节点（Edge Runtime），随静态站点一并部署，
 * 不依赖任何第三方服务或 Node.js 运行时。
 *
 * 参数:
 *   type=pc|mobile|phone  指定图片类型
 *   exclude=a.webp,b.webp 排除指定图片
 *   redirect=false        返回 JSON 而非 302 重定向
 */

import { IMAGES } from './images-data.js';
import { getStore } from '@edgeone/pages-blob';

const VALID_TYPES = new Set(['pc', 'mobile', 'phone']);
const META_STORE = 'images-meta';
const META_KEY = 'metadata.json';

// 加载 Blob 中动态上传的图片元数据，失败时降级为仅静态图库
async function loadDynamicImages() {
  try {
    const store = getStore(META_STORE);
    const meta = await store.get(META_KEY, { type: 'json' });
    if (meta && Array.isArray(meta.pc) && Array.isArray(meta.mobile)) {
      return { pc: meta.pc, mobile: meta.mobile };
    }
  } catch (error) {
    console.error('[/api/random] dynamic metadata read failed:', error);
  }
  return { pc: [], mobile: [] };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  });
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export default async function onRequest(context) {
  const { request } = context;

  try {
    const url = new URL(request.url);
    const typeParam = url.searchParams.get('type');
    const excludeParam = url.searchParams.get('exclude');

    // 合并静态构建图库与 Blob 动态上传图库
    const dynamic = await loadDynamicImages();
    const pc = [...(IMAGES.pc || []), ...(dynamic.pc || [])];
    const mobile = [...(IMAGES.mobile || []), ...(dynamic.mobile || [])];

    let list;

    if (typeParam === 'pc') {
      list = pc;
    } else if (typeParam === 'mobile' || typeParam === 'phone') {
      list = mobile;
    } else if (typeParam && !VALID_TYPES.has(typeParam)) {
      return json({ error: `Invalid type "${typeParam}". Valid values: pc, mobile` }, 400);
    } else {
      // 无类型参数时，通过 User-Agent 智能识别设备
      const userAgent = request.headers.get('user-agent') || '';
      const isMobileDevice = /mobile|android|iphone|ipad|ipod/i.test(userAgent);
      list = isMobileDevice ? mobile : pc;
    }

    // 排除指定图片
    if (excludeParam) {
      const excludeSet = new Set(excludeParam.split(',').map((s) => s.trim()));
      list = list.filter((img) => !excludeSet.has(img.src));
    }

    // 如果指定类型无图片，回退到另一类型
    if (list.length === 0) {
      list = list === pc ? mobile : pc;
    }

    if (list.length === 0) {
      return json({ error: 'No images found' }, 404);
    }

    const randomImage = pickRandom(list);
    const imageUrl = `/images/${encodeURI(randomImage.src)}`;

    // JSON 模式
    if (url.searchParams.get('redirect') === 'false') {
      return json({
        url: imageUrl,
        width: randomImage.width,
        height: randomImage.height,
        size: randomImage.size,
        mtime: randomImage.mtime,
      });
    }

    // 重定向模式
    return new Response(null, {
      status: 302,
      headers: {
        'Location': imageUrl,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Vary': 'User-Agent',
      },
    });
  } catch (error) {
    console.error('[/api/random] Error:', error);
    return json({ error: 'Internal server error' }, 500);
  }
}
