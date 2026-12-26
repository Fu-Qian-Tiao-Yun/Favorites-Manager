// 桌面端本地抓取工具 + 本地封面图片代理服务。
//
// 与安卓端的 NativeHttp.java / NativeImageWebViewClient.java 思路一致：
// 请求从用户电脑自己的网络发出（不走 Cloudflare 数据中心 IP），
// 所以不会被 B 站等站点的风控拦截，也没有 CORS / 防盗链问题。

import http from 'node:http';
import { URL } from 'node:url';
import { randomUUID } from 'node:crypto';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MAX_TEXT_CHARS = 3 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 10000;
/** 每个进程固定一个 buvid3 cookie（B 站接口需要） */
const BILI_COOKIE = `buvid3=${randomUUID()}infoc; b_nut=100`;

export interface MainFetchResult {
  ok: boolean;
  status?: number;
  contentType?: string;
  body?: string;
  finalUrl?: string;
  error?: string;
}

function refererFor(host: string): string | null {
  if (host.endsWith('bilibili.com') || host.endsWith('b23.tv') || host.endsWith('hdslb.com')) {
    return 'https://www.bilibili.com/';
  }
  if (host.endsWith('douyin.com') || host.endsWith('iesdouyin.com')) return 'https://www.douyin.com/';
  if (host.endsWith('kuaishou.com') || host.endsWith('kuaishou.cn')) return 'https://www.kuaishou.com/';
  if (host.endsWith('cctv.com') || host.endsWith('cctv.cn') || host.endsWith('cntv.cn')) return 'https://tv.cctv.com/';
  return null;
}

export function browserHeadersFor(urlStr: string, forImage: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    Accept: forImage
      ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
      : 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  };
  let host = '';
  try {
    host = new URL(urlStr).hostname.toLowerCase();
  } catch {
    return headers;
  }
  const referer = refererFor(host);
  if (referer) headers.Referer = referer;
  if (host.endsWith('bilibili.com') || host.endsWith('hdslb.com')) {
    headers.Cookie = BILI_COOKIE;
  }
  return headers;
}

/** 主进程抓取页面 / JSON（供 preload 的 fetchPage IPC 使用） */
export async function mainFetchPage(url: string): Promise<MainFetchResult> {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    return { ok: false, error: 'invalid url' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: browserHeadersFor(url, false),
      signal: controller.signal,
      redirect: 'follow',
    });
    const body = await res.text();
    if (body.length > MAX_TEXT_CHARS) {
      return { ok: false, error: 'body too large' };
    }
    return {
      ok: true,
      status: res.status,
      contentType: res.headers.get('content-type') || '',
      body,
      finalUrl: res.url || url,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: 'fetch timeout' };
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

// ── 本地封面图片代理 ─────────────────────────────────────────────────────────
// GET http://127.0.0.1:<port>/api/cover-img?url=<encoded image url>

interface CachedImage {
  contentType: string;
  bytes: Buffer;
  expiresAt: number;
}

const IMAGE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const imageCache = new Map<string, CachedImage>();

function cacheGet(url: string): CachedImage | undefined {
  const entry = imageCache.get(url);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    imageCache.delete(url);
    return undefined;
  }
  return entry;
}

function cacheSet(url: string, image: CachedImage): void {
  if (imageCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = imageCache.keys().next().value;
    if (oldest) imageCache.delete(oldest);
  }
  imageCache.set(url, image);
}

async function fetchImage(url: string): Promise<{ contentType: string; bytes: Buffer }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: browserHeadersFor(url, true),
      signal: controller.signal,
      redirect: 'follow',
    });
    if (!res.ok) throw new Error(`upstream HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) throw new Error('image too large');
    return {
      contentType: res.headers.get('content-type') || 'image/jpeg',
      bytes: buf,
    };
  } finally {
    clearTimeout(timer);
  }
}

function sendText(res: http.ServerResponse, status: number, text: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(text);
}

/** 启动本地图片代理（只监听 127.0.0.1 随机端口），返回端口号 */
export function startLocalCoverServer(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': '*',
        });
        res.end();
        return;
      }
      if (req.method !== 'GET') {
        sendText(res, 405, 'method not allowed');
        return;
      }
      let reqUrl: URL;
      try {
        reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      } catch {
        sendText(res, 400, 'invalid request');
        return;
      }
      if (reqUrl.pathname !== '/api/cover-img') {
        sendText(res, 404, 'not found');
        return;
      }
      const raw = reqUrl.searchParams.get('url');
      if (!raw) {
        sendText(res, 400, 'missing url');
        return;
      }
      let target: URL;
      try {
        target = new URL(raw);
      } catch {
        sendText(res, 400, 'invalid url');
        return;
      }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        sendText(res, 400, 'unsupported protocol');
        return;
      }

      const cached = cacheGet(raw);
      if (cached) {
        sendImage(res, cached.contentType, cached.bytes);
        return;
      }

      fetchImage(raw)
        .then(({ contentType, bytes }) => {
          cacheSet(raw, { contentType, bytes, expiresAt: Date.now() + IMAGE_TTL_MS });
          sendImage(res, contentType, bytes);
        })
        .catch((err) => {
          sendText(res, 502, err instanceof Error ? err.message : 'image proxy failed');
        });
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      resolve(port);
    });
  });
}

function sendImage(res: http.ServerResponse, contentType: string, bytes: Buffer): void {
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': bytes.length,
    'Cache-Control': 'public, max-age=86400',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(bytes);
}
