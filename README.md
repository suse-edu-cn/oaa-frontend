<div align="center">

<img src="./public/apple-touch-icon.png" width="120">

# 青蟹 Web

![当前版本](https://img.shields.io/github/package-json/v/suse-edu-cn/oaa-frontend)
![上次提交](https://badgen.net/github/last-commit/suse-edu-cn/oaa-frontend)
![开源协议](https://img.shields.io/github/license/suse-edu-cn/oaa-frontend)
![CI状态](https://github.com/suse-edu-cn/oaa-frontend/actions/workflows/build.yml/badge.svg)

</div>

你说得对，但是 “青蟹” 是四川轻化工大学开放原子开源协会设计并制作的协会管理系统，包括协会介绍、人员管理、公告/比赛管理等多种常用功能。

访问青蟹 Web：<https://suseoaa.com>

“青蟹” 项目共分为 3 个部分，本仓库为其 Web 前端部分，基于 Vue 3 框架与 PrimeVue v4 组件库构建。关于其它部分，欢迎各位查阅：

- 后端：[suse-oaa-backend](https://github.com/suse-edu-cn/suse-oaa-backend)
- Android App：[suse-oaa-app](https://github.com/suse-edu-cn/suse-oaa-app)

## 主要功能及 Roadmap

- 首页介绍
- 协会用户系统
- 招新 / 换届申请、面试及管理
- 公告消息管理
- 统一身份认证系统
- ......

## 开发者食用方法
请先确定计算机已经安装 Node.js 环境 (版本 >= 24) 和 pnpm 包管理器 (版本 >= 11)，然后 clone 本项目并安装相关依赖。

```bash
git clone https://github.com/suse-edu-cn/oaa-frontend
pnpm install
```

接下来启动 dev server。修改完成后可依次进行格式、Lint、类型检查与测试，然后再构建生产页面。

```bash
pnpm dev
pnpm format
pnpm lint
pnpm type-check
pnpm test
pnpm build
```

## 部署

如果你是青蟹 Web 开发者，请先在对应服务器节点的 Linux 基建平台设定上传目标，并创建 API Key，再参考以下内容继续。

### 前置条件

1. 已安装 Node.js ≥ 24、pnpm ≥ 11、MinIO Client。
2. 创建 `scripts/deploy/deploy.local.json`，按照以下格式填入对象存储与基建平台配置。

```json
{
    "object": {
        "endpoint": "https://obj.suseoaa.com",
        "accessKey": "<MINIO_ACCESS_KEY>",
        "secretKey": "<MINIO_SECRET_KEY>",
        "bucket": "oaa-fe",
        "alias": "obj-service"
    },
    "infra": {
        "baseUrl": "https://infra.example.com",
        "apiKey": "<INFRA_API_KEY>",
        "target": "<UPLOAD_TARGET>"
    },
    "site": "https://suseoaa.com"
}
```

> 其中 `infra.*` 也支持在 CI 中通过环境变量 `OAA_BASE_URL`、`OAA_API_KEY`、`OAA_TARGET` 覆盖。
> `object.endpoint` 与 `object.bucket` 需与 `.env` 的 `VITE_OSS_ORIGIN`、`VITE_OSS_BUCKET_FE` 保持一致。

### 发布版本

```bash
pnpm release            # 预检 -> 构建 -> 校验 -> 上传 -> 部署后检查（可透传 --force / --no-build）
pnpm release:no-build   # 复用现有 dist 重试部署
pnpm release:validate   # 仅校验本地 dist 产物
pnpm release:check      # 仅执行线上部署后检查
```

- 仅预览站点入口上传清单：`node scripts/deploy/deploy-nginx.mjs --dry-run`
- 默认开启对象存储同版本覆盖保护，若确需覆盖同一版本目录，运行 `pnpm release -- --force`（或设置环境变量 `OAA_ALLOW_OVERWRITE=1`）。

## 其它
本项目部分内容使用了 AI 进行辅助开发，测试环境完全由 AI 完成。[青蟹图标](./public/oaa.svg)为 AI 生成，详情请见 commit [`c443197`](https://github.com/suse-edu-cn/oaa-frontend/commit/c443197f496f7dd05018ffc9057c63dc5e2c6000)。

(C) Project Dept. of SUSE OAA and contributors. 本项目以 [GPL-3.0](./LICENSE) 协议开源。
