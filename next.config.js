/** @type {import('next').NextConfig} */
// 纯静态导出模式：整站部署于 EdgeOne Pages，无需 SSR 适配器与 Node 运行时。
// 动态接口 /api/random 由 EdgeOne Edge Functions（edge-functions/api/random.js）承载。
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

module.exports = nextConfig;
