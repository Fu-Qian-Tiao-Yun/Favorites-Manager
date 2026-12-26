#!/usr/bin/env node
// 把 favourite-js/dist 的 web 构建产物同步到 electron/app/
// 用法：先在前端目录 `npm run build`，再在 electron/ 目录 `npm run sync-web`
// 注意：index.html 必须落在 electron/app/ 根目录（协议处理器从这里读），
//       assets 放 electron/app/assets/。目录放错会导致灰屏。
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'dist');
const dest = __dirname; // electron/

if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('错误: 找不到 ../dist/index.html，请先在前端目录执行 npm run build');
  process.exit(1);
}

// 清空旧的 app 目录，避免残留旧 bundle
fs.rmSync(path.join(dest, 'app'), { recursive: true, force: true });
fs.mkdirSync(path.join(dest, 'app', 'assets'), { recursive: true });

// index.html 必须在 app/ 根目录
fs.copyFileSync(path.join(src, 'index.html'), path.join(dest, 'app', 'index.html'));

// 其他静态资源
for (const name of fs.readdirSync(src)) {
  if (name === 'index.html' || name === 'assets') continue;
  fs.copyFileSync(path.join(src, name), path.join(dest, 'app', name));
}

// 带 hash 的 bundle/css
const assetsSrc = path.join(src, 'assets');
for (const name of fs.readdirSync(assetsSrc)) {
  fs.copyFileSync(path.join(assetsSrc, name), path.join(dest, 'app', 'assets', name));
}

// 校验：index.html 引用的 bundle 必须真实存在
const html = fs.readFileSync(path.join(dest, 'app', 'index.html'), 'utf-8');
const refs = [...html.matchAll(/\/assets\/([^"']+)/g)].map(m => m[1]);
const missing = refs.filter(r => !fs.existsSync(path.join(dest, 'app', 'assets', r)));
if (missing.length) {
  console.error('错误: index.html 引用了不存在的资源:', missing);
  process.exit(1);
}
console.log('同步完成:', refs.join(', '));
