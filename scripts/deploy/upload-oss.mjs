// 上传构建产物到对象存储

// 配置：minioEndpoint、minioAccessKey、minioSecretKey、minioBucket、minioAlias
// 使用：node scripts/deploy/upload-oss.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadDeployConfig } from './load-config.mjs'
import { die, run } from './run.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const dist = resolve(root, 'dist')
const oaaDir = resolve(dist, '_oaa')

const cfg = loadDeployConfig()
const endpoint = cfg.minioEndpoint
const accessKey = cfg.minioAccessKey
const secretKey = cfg.minioSecretKey
const bucket = cfg.minioBucket
const alias = cfg.minioAlias

if (!existsSync(oaaDir)) die('upload-oss', '缺少 dist/_oaa/，请先执行 pnpm build')
if (!endpoint || !accessKey || !secretKey) {
    die('upload-oss', '缺少 deploy.local.json 中的 minioEndpoint / minioAccessKey / minioSecretKey 配置')
}
// 防止 deploy.local.json 与构建期 .env（VITE_OSS_ORIGIN / VITE_OSS_BUCKET_FE）不一致导致上传到错误位置
if (endpoint !== cfg.ossOrigin) {
    die('upload-oss', `deploy.local.json 的 object.endpoint (${endpoint}) 与构建配置 VITE_OSS_ORIGIN (${cfg.ossOrigin}) 不一致`)
}
if (bucket !== cfg.ossBucket) {
    die('upload-oss', `deploy.local.json 的 object.bucket (${bucket}) 与构建配置 VITE_OSS_BUCKET_FE (${cfg.ossBucket}) 不一致`)
}

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const prefix = `v${pkg.version}`
const expectedBase = `${endpoint}/${bucket}/${prefix}/`
const indexHtmlPath = resolve(dist, 'index.html')
if (existsSync(indexHtmlPath) && !readFileSync(indexHtmlPath, 'utf8').includes(expectedBase)) {
    die('upload-oss', `dist/index.html 引用的资源基地址不是 ${expectedBase}，请重新执行 pnpm build`)
}
const target = `${alias}/${bucket}/${prefix}`

// 1. 配置别名
run('upload-oss', 'mc', ['alias', 'set', alias, endpoint, accessKey, secretKey], { quiet: true })

// 2. 上传 _oaa/*
run('upload-oss', 'mc', ['mirror', '--overwrite', '--quiet', oaaDir, `${target}/_oaa`], { quiet: true })

// 3. 上传页面和 manifest 直接引用的固定文件名图标
const icons = readdirSync(dist, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(png|svg|ico)$/.test(entry.name))
    .map((entry) => entry.name)
if (!icons.length) die('upload-oss', 'dist/ 下没有找到 png/svg/ico 图标，构建可能不完整')
for (const name of icons) {
    run('upload-oss', 'mc', ['cp', '--quiet', resolve(dist, name), `${target}/${name}`], { quiet: true })
}

console.log(`[upload-oss] done bucket=${bucket} prefix=${prefix} icons=${icons.length}`)
