<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="EdgeOne Random Picture — 基于 EdgeOne Pages 的随机图片 API 分发系统，智能识别设备类型，精准推送适配图片">
</p>

<p align="center">
  <a href="https://picture.tianhw.top/"><strong>🔗 在线演示</strong></a> ·
  <a href="https://picture.tianhw.top/api/random">随机一张</a> ·
  <a href="https://picture.tianhw.top/gallery">图库预览</a>
</p>

---

## 它是什么

一个部署在 EdgeOne Pages 上的**随机图片 API 服务**。放入图片，获得一个 URL——每次请求返回一张随机图片，自动适配访问者设备。

```bash
# 在浏览器、Markdown、或任何需要随机图片的地方直接使用
https://picture.tianhw.top/api/random
```

## 工作原理

```text
请求 /api/random
    │
    ├─ ?type=pc      → 随机横屏图片 → 302 重定向
    ├─ ?type=mobile  → 随机竖屏图片 → 302 重定向
    └─ 无参数        → User-Agent 识别设备 → 自动匹配
```

- **横屏图片**（宽 > 高）自动归类为 PC 端素材
- **竖屏图片**（高 ≥ 宽）自动归类为移动端素材
- 图片元数据在构建时生成，运行时无文件系统开销

## 特性

| 能力 | 说明 |
|------|------|
| 智能分发 | 基于 User-Agent 自动识别设备，推送适配尺寸的图片 |
| 全球加速 | EdgeOne 边缘节点分发，静态资源一年强缓存 |
| 沉浸式图库 | 瀑布流布局 + Lightbox 预览 + GSAP 动画 |
| 零配置 | 图片放入目录即可，自动扫描、分类、生成缩略图 |
| JSON 模式 | `?redirect=false` 返回结构化 JSON，方便程序调用 |
| 全站 EdgeOne | 静态导出 + Edge Functions，运行时零第三方依赖 |
| 动态图库 | 图片可上传至 EdgeOne Blob 存储，无需重新部署即可生效 |

## 快速开始

### 1. 放入图片

将图片放入 `public/images/` 目录：

- 支持 `.jpg` `.png` `.gif` `.webp` `.bmp` `.tiff`
- 支持子目录分类，系统递归扫描
- 无需重命名，自动按比例分类

### 2. 本地运行

```bash
pnpm install
pnpm dev
```

访问 `http://localhost:3000` 查看首页，`/gallery` 查看图库。

> 注：`/api/random` 由 EdgeOne Edge Functions 提供，纯 `next dev` 下不可用。需要本地完整调试 API 时使用 EdgeOne CLI：`edgeone pages dev`（前后端同端口 8088）。

### 3. 部署到 EdgeOne Pages

[使用 EdgeOne Pages 部署](https://edgeone.ai/pages/new?repository-url=https://github.com/H2O-ME/EdgeOne-Random-Picture)

| 配置项 | 值 |
|--------|------|
| 框架预设 | `Next.js`（静态导出） |
| 构建命令 | `npm run build` |
| 输出目录 | `out` |

项目已按 EdgeOne Pages 原生形态配置，无需额外设置：

- **页面**：Next.js 静态导出（`output: 'export'`），构建产物为纯静态文件，由 EdgeOne CDN 直接分发
- **API**：`/api/random` 由 `edge-functions/api/random.js` 提供，运行在 EdgeOne 边缘节点（Edge Functions），无 Node 服务器
- **缓存**：`edgeone.json` 统一配置图片长期缓存
- **依赖**：运行时零外部请求——无第三方 CDN、字体、统计脚本，全部资源同源部署

## 图片存储

图片支持两种存储方式，自动合并、无需选择：

| 方式 | 位置 | 生效方式 | 适用场景 |
|------|------|----------|----------|
| 静态资产 | `public/images/` → 站点部署产物 | 随构建部署，CDN 直发 | 存量图库，免费、最快 |
| 动态存储 | EdgeOne Blob 存储 | 上传即生效，无需重新部署 | 后台随时补图 |

- 静态图片随站点部署到 EdgeOne CDN；动态图片经边缘函数读取并写入边缘缓存
- 访问 `/admin` 打开图片管理页：拖拽上传（浏览器直传 Blob）、查看与删除动态图片
- 访问 `/admin` 需先输入管理密码（与 EdgeOne 控制台项目环境变量 `PASSWORD` 一致），验证通过后方可进入
- 密码正确后保存在本机浏览器，下次访问自动校验免重复输入；可随时点击页面右上角“退出”
- 随机图 API 与图库会自动合并两种来源的图片

## API 参考

| 端点 | 说明 | 响应 |
|------|------|------|
| `GET /api/random` | 随机图片（自动识别设备） | `302` 重定向到图片 |
| `GET /api/random?type=pc` | 随机横屏图片 | `302` 重定向 |
| `GET /api/random?type=mobile` | 随机竖屏图片 | `302` 重定向 |
| `GET /api/random?redirect=false` | JSON 格式返回 | `{"url","width","height","size"}` |
| `GET /api/images` | 全量图库元数据（静态 + 动态） | JSON |
| `POST /api/verify` | 校验管理密码 | JSON |
| `POST /api/upload-sign` | 签发 Blob 直传 URL（需密码） | JSON |
| `POST /api/upload-confirm` | 登记上传图片元数据（需密码） | JSON |
| `POST /api/delete` | 删除动态图片（需密码） | JSON |
| `GET /gallery` | 图库页面 | HTML |
| `GET /admin` | 图片管理页 | HTML |

**JSON 响应示例：**

```json
{
  "url": "/images/621.webp",
  "width": 1536,
  "height": 864,
  "size": "259.64 KB"
}
```

## 技术栈

- **框架**：Next.js 16 (App Router, 静态导出)
- **API**：EdgeOne Edge Functions（边缘节点运行）
- **样式**：Tailwind CSS 4
- **动画**：GSAP + @gsap/react（构建时打包，无外部 CDN）
- **图片处理**：sharp（缩略图）+ image-size（元数据，仅构建期使用）
- **动态存储**：EdgeOne Blob 存储（@edgeone/pages-blob，动态图片与元数据）
- **部署**：EdgeOne Pages（全站托管：页面 + API + 图片）

## 许可证

[MIT](LICENSE) © THW
