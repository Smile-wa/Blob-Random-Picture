"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import { useScrollLock } from '@/hooks/useScrollLock';
import type { TypedImage } from '@/types';

interface UploadTask {
  id: string;
  name: string;
  size: number;
  status: 'pending' | 'signing' | 'transferring' | 'confirming' | 'done' | 'error';
  message: string;
}

const TOKEN_STORAGE_KEY = 'admin_token';
const STATUS_LABELS: Record<UploadTask['status'], string> = {
  pending: '等待中',
  signing: '申请直传',
  transferring: '上传中',
  confirming: '登记元数据',
  done: '完成',
  error: '失败',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function authHeaders(token: string): HeadersInit {
  return { 'Content-Type': 'application/json', 'x-admin-token': token };
}

// 浏览器端读取图片宽高（边缘函数无法解析图片尺寸，上传时计算并登记）
async function readDimensions(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const dims = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return dims;
}

export default function AdminClient() {
  const [token, setToken] = useState('');
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [dynamicImages, setDynamicImages] = useState<TypedImage[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);

  useScrollLock(false);

  useEffect(() => {
    try {
      setToken(localStorage.getItem(TOKEN_STORAGE_KEY) || '');
    } catch (_) { /* localStorage 不可用 */ }
  }, []);

  const saveToken = (value: string) => {
    setToken(value);
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, value);
    } catch (_) { /* ignore */ }
  };

  const refreshDynamicList = useCallback(async () => {
    setListLoading(true);
    try {
      const res = await fetch('/api/images');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const all: TypedImage[] = [
        ...(data.dynamic?.pc || []).map((img: Omit<TypedImage, 'type'>) => ({ ...img, type: 'PC' as const })),
        ...(data.dynamic?.mobile || []).map((img: Omit<TypedImage, 'type'>) => ({ ...img, type: 'Mobile' as const })),
      ];
      all.sort((a, b) => new Date(b.mtime).getTime() - new Date(a.mtime).getTime());
      setDynamicImages(all);
    } catch (error) {
      setNotice(`动态图库加载失败: ${(error as Error).message}（本地 next dev 下 Blob 接口不可用属正常现象）`);
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshDynamicList();
  }, [refreshDynamicList]);

  const updateTask = (id: string, patch: Partial<UploadTask>) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  async function handleUpload(file: File) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setTasks((prev) => [...prev, { id, name: file.name, size: file.size, status: 'pending', message: '' }]);

    try {
      if (!token) throw new Error('请先填写管理口令（ADMIN_TOKEN）');

      // 1. 申请预签名直传 URL
      updateTask(id, { status: 'signing' });
      const signRes = await fetch('/api/upload-sign', {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ name: file.name, contentType: file.type || 'application/octet-stream' }),
      });
      const signData = await signRes.json();
      if (!signRes.ok) throw new Error(signData.error || `签名失败 (HTTP ${signRes.status})`);

      // 2. 浏览器直传到 Blob
      updateTask(id, { status: 'transferring' });
      const putRes = await fetch(signData.url, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      });
      if (!putRes.ok) throw new Error(`直传失败 (HTTP ${putRes.status})`);

      // 3. 登记元数据（宽高在浏览器端计算）
      updateTask(id, { status: 'confirming' });
      const dims = await readDimensions(file);
      const confirmRes = await fetch('/api/upload-confirm', {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ key: signData.key, width: dims.width, height: dims.height, size: file.size }),
      });
      const confirmData = await confirmRes.json();
      if (!confirmRes.ok) throw new Error(confirmData.error || `登记失败 (HTTP ${confirmRes.status})`);

      updateTask(id, { status: 'done', message: signData.key });
      refreshDynamicList();
    } catch (error) {
      updateTask(id, { status: 'error', message: (error as Error).message });
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (busyRef.current) return;
    busyRef.current = true;
    setNotice('');
    for (const file of Array.from(files)) {
      await handleUpload(file);
    }
    busyRef.current = false;
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleDelete(key: string) {
    if (!confirm(`确定删除 ${key} 吗？此操作不可恢复。`)) return;
    setNotice('');
    try {
      const res = await fetch('/api/delete', {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ key }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `删除失败 (HTTP ${res.status})`);
      setDynamicImages((prev) => prev.filter((img) => img.src !== key));
    } catch (error) {
      setNotice(`删除失败: ${(error as Error).message}`);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#fafafa] dark:bg-black text-neutral-900 dark:text-white transition-colors duration-500">
      <div className="fixed top-6 right-8 z-50">
        <ThemeToggle />
      </div>

      <main className="max-w-3xl mx-auto px-6 py-14">
        <header className="mb-10">
          <p className="text-[10px] tracking-[0.4em] uppercase text-neutral-500 dark:text-white/40 mb-2">EdgeOne Blob Storage</p>
          <h1 className="text-3xl font-thin tracking-widest uppercase">图片管理</h1>
          <p className="text-xs text-neutral-500 dark:text-white/40 mt-3">
            上传的图片存入 EdgeOne Blob 存储，无需重新部署即可生效。
            存量静态图片仍在 <code className="text-[10px]">public/images/</code>，随站点构建部署。
          </p>
        </header>

        {/* 管理口令 */}
        <section className="mb-8 p-5 rounded-lg border border-neutral-200 dark:border-white/10 bg-white dark:bg-white/5">
          <label htmlFor="admin-token" className="block text-[10px] tracking-[0.3em] uppercase text-neutral-500 dark:text-white/40 mb-2">
            管理口令（ADMIN_TOKEN）
          </label>
          <div className="flex gap-3">
            <input
              id="admin-token"
              type="password"
              value={token}
              onChange={(e) => saveToken(e.target.value)}
              placeholder="在 EdgeOne 控制台为项目配置环境变量 ADMIN_TOKEN"
              className="flex-1 px-3 py-2 text-sm rounded-md border border-neutral-200 dark:border-white/10 bg-transparent focus:outline-none focus:border-neutral-400 dark:focus:border-white/30"
            />
          </div>
          <p className="text-[10px] text-neutral-400 dark:text-white/30 mt-2">仅保存在本机浏览器中，用于请求上传/删除接口。</p>
        </section>

        {/* 上传区 */}
        <section className="mb-10">
          <label
            className="flex flex-col items-center justify-center gap-3 p-10 rounded-lg border-2 border-dashed border-neutral-300 dark:border-white/15 cursor-pointer hover:border-neutral-400 dark:hover:border-white/30 transition-colors"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
          >
            <span className="text-sm tracking-widest uppercase">拖拽图片到此处，或点击选择</span>
            <span className="text-[10px] text-neutral-400 dark:text-white/30">支持 webp / jpg / png / gif / bmp / tiff，可多选</span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>

          {/* 上传任务列表 */}
          {tasks.length > 0 && (
            <ul className="mt-5 space-y-2">
              {tasks.map((task) => (
                <li
                  key={task.id}
                  className={`flex items-center justify-between gap-4 px-4 py-2.5 rounded-md border text-xs ${
                    task.status === 'error'
                      ? 'border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10'
                      : 'border-neutral-200 dark:border-white/10 bg-white dark:bg-white/5'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{task.name}</p>
                    <p className="text-[10px] text-neutral-400 dark:text-white/30 mt-0.5 truncate">
                      {formatBytes(task.size)}{task.message ? ` · ${task.message}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 tracking-widest uppercase text-[10px] ${
                      task.status === 'error' ? 'text-red-500' : task.status === 'done' ? 'text-emerald-500' : 'text-neutral-400 dark:text-white/40'
                    }`}
                  >
                    {STATUS_LABELS[task.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 动态图库 */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm tracking-[0.3em] uppercase text-neutral-500 dark:text-white/50">
              动态图片（{dynamicImages.length}）
            </h2>
            <button
              onClick={refreshDynamicList}
              disabled={listLoading}
              className="text-[10px] tracking-widest uppercase text-neutral-500 dark:text-white/40 hover:text-neutral-900 dark:hover:text-white transition-colors disabled:opacity-40"
            >
              {listLoading ? '加载中…' : '刷新'}
            </button>
          </div>

          {notice && (
            <p className="mb-4 px-4 py-3 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-xs">
              {notice}
            </p>
          )}

          {dynamicImages.length === 0 && !listLoading ? (
            <p className="text-xs text-neutral-400 dark:text-white/30 py-8 text-center">暂无动态上传的图片</p>
          ) : (
            <ul className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {dynamicImages.map((img) => (
                <li key={img.src} className="group relative rounded-lg overflow-hidden border border-neutral-200 dark:border-white/10 bg-white dark:bg-white/5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={encodeURI(`/images/${img.src}`)}
                    alt={img.src}
                    loading="lazy"
                    className="w-full h-32 object-cover"
                  />
                  <div className="px-2.5 py-2">
                    <p className="text-[10px] truncate text-neutral-500 dark:text-white/40">{img.src}</p>
                    <p className="text-[10px] text-neutral-400 dark:text-white/30">{img.width}×{img.height} · {img.type}</p>
                  </div>
                  <button
                    onClick={() => handleDelete(img.src)}
                    className="absolute top-2 right-2 px-2 py-1 rounded-md text-[10px] uppercase tracking-widest bg-red-500/90 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  >
                    删除
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="mt-14 text-center text-[10px] tracking-widest uppercase text-neutral-400 dark:text-white/30">
          <Link href="/" className="hover:text-neutral-900 dark:hover:text-white transition-colors">返回首页</Link>
        </footer>
      </main>
    </div>
  );
}
