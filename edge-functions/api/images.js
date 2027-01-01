/**
 * EdgeOne Edge Function: GET /api/images
 *
 * 返回图库元数据：静态构建图库 + Blob 动态上传图库，
 * 供图库页客户端合并展示与管理页列出动态图片。
 */

import { IMAGES } from './images-data.js';
import { getStore } from '@edgeone/pages-blob';

const META_STORE = 'images-meta';
const META_KEY = 'metadata.json';

export default async function onRequest() {
  let dynamic = { pc: [], mobile: [] };

  try {
    // 强一致读取：上传/删除后管理页刷新立即可见最新列表
    const store = getStore({ name: META_STORE, consistency: 'strong' });
    const meta = await store.get(META_KEY, { type: 'json', consistency: 'strong' });
    if (meta && Array.isArray(meta.pc) && Array.isArray(meta.mobile)) {
      dynamic = { pc: meta.pc, mobile: meta.mobile };
    }
  } catch (error) {
    // Blob 不可用时降级为仅返回静态图库
    console.error('[/api/images] metadata read failed:', error);
  }

  return new Response(
    JSON.stringify({
      static: { pc: IMAGES.pc || [], mobile: IMAGES.mobile || [] },
      dynamic,
      updatedAt: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    }
  );
}
