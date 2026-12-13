# CET4-OS · 四级掌机特训舱（离线优先 PWA）

纯原生 HTML / CSS / ES Module JS 构建的四级备考工具，零外部前端框架依赖，所有词库、错题与学习进度存储在本地 IndexedDB 中，支持电脑本地运行及 iPad Safari 添加到主屏幕离线秒开。

## 目录结构

```text
CET4-OS/
├── index.html                  # 主应用外壳（全 9 大模块 LIVE + PWA 声明）
├── manifest.json               # PWA 清单（192/512 像素图标）
├── sw.js                       # Service Worker 离线缓存引擎 (v6)
├── css/
│   └── theme-pixel-dark.css    # 暗黑复古像素掌机主题（桌面 + iPad 触控自适应）
├── js/
│   ├── app.js                  # 路由挂载与 PWA 注册入口
│   ├── core/                   # storage.js / rpg.js / companion.js / router.js
│   ├── engine/                 # sm2.js / tts.js / lrc.js
│   └── modules/                # dashboard / vocab / listening / reading / grammar / writing / mistakes / mock / vault
├── data/                       # 内置词库、同义替换、听力、阅读、长难句、写译 JSON 卡带
├── assets/icons/               # 已预生成 180x180 / 192x192 / 512x512 像素图标
└── scripts/
    ├── generate_icons.py       # 纯标准库像素风 PNG 图标生成器
    └── build_cet4_vocab.py     # 分层词库生成器（支持导入外部 4500+ CSV/TSV 词表自动三档切分）
```

## 快速启动

### 1. 电脑本地运行
在解压后的项目根目录打开终端，运行：
```bash
python -m http.server 8000
```
浏览器打开 `http://localhost:8000`，进入左侧 **「卡带与存档仓」**，点击右上角 **「⚡ 一键装入全部内置卡带」** 即可开始全模块刷题。

### 2. 部署到 GitHub Pages（给 iPad 离线安装）
1. 在 GitHub 新建公开仓库（如 `cet4-os`），把解压后的所有文件推送到 `main` 分支根目录。
2. 进入仓库 `Settings → Pages`，Branch 选 `main` + `/ (root)` 保存，等待 1 分钟获取 `https://你的用户名.github.io/cet4-os/`。
3. 在 iPad 自带 **Safari** 打开该链接 → 点击右上角分享按钮 → **添加到主屏幕**。
4. 联网打开桌面图标，进「卡带与存档仓」点一次 **一键装入全部内置卡带**，之后开飞行模式也能离线秒开。

### 3. 导入完整 4500+ 词表（可选）
压缩包内已内置 60 个精选高频核心词 + 16 组阅读高频同义替换，开箱即用。若你有完整四级 4500+ 词表（CSV 或 Tab 分隔 TXT），可执行：
```bash
python scripts/build_cet4_vocab.py --input 你的词表.csv
```
脚本会自动清洗去重并按比例切分为 `vocab_tier1_core.json`、`vocab_tier2_high.json`、`vocab_tier3_sprint.json`。
