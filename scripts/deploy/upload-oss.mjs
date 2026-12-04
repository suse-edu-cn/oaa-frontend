// 上传构建产物到对象存储

// 配置：minioEndpoint、minioAccessKey、minioSecretKey、minioBucket、minioAlias
// 使用：node scripts/deploy/upload-oss.mjs [--force]
// 环境变量：OAA_ALLOW_OVERWRITE=1 可跳过同版本覆盖保护
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadDeployConfig } from './load-config.mjs'
import { die, run } from './run.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const dist = resolve(root, 'dist')
const oaaDir = resolve(dist, '_oaa')

const allowOverwrite =
    process.argv.includes('--force') ||
    ['1', 'true'].includes(String(process.env.OAA_ALLOW_OVERWRITE ?? '').toLowerCase())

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
    die(
        'upload-oss',
        `deploy.local.json 的 object.endpoint (${endpoint}) 与构建配置 VITE_OSS_ORIGIN (${cfg.ossOrigin}) 不一致`
    )
}
if (bucket !== cfg.ossBucket) {
    die(
        'upload-oss',
        `deploy.local.json 的 object.bucket (${bucket}) 与构建配置 VITE_OSS_BUCKET_FE (${cfg.ossBucket}) 不一致`
    )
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

// 2. 同版本覆盖保护：版本目录配置为长缓存，默认禁止静默覆盖已发布版本
if (allowOverwrite) {
    console.warn(`[upload-oss] 已跳过同版本覆盖保护，将覆盖 ${bucket}/${prefix}`)
} else {
    const check = spawnSync('mc', ['ls', `${target}/`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    if (check.error) die('upload-oss', `检查远端版本失败: ${check.error.message}`)
    if (check.status === 0 && check.stdout.trim() !== '') {
        die(
            'upload-oss',
            `对象存储 ${bucket}/${prefix} 已存在，请先升级 package.json 版本号再构建发布；若确需覆盖同一版本，请传入 --force 或设置 OAA_ALLOW_OVERWRITE=1`
        )
    }
    if (check.status !== 0 && !/does not exist|not found|NoSuchKey/i.test(check.stderr ?? '')) {
        die('upload-oss', `检查远端版本 ${bucket}/${prefix} 失败: ${(check.stderr || '').trim() || `退出码 ${check.status}`}`)
    }
}

// 3. 上传 _oaa/*
run('upload-oss', 'mc', ['mirror', '--overwrite', '--quiet', oaaDir, `${target}/_oaa`], { quiet: true })

// 4. 上传页面和 manifest 直接引用的固定文件名图标
// 注：部分 mc 版本 / S3 后端在 mc cp 路径下会触发 Object Lock 探测报错，改用临时目录 + mc mirror 与 _oaa 保持一致
const icons = readdirSync(dist, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(png|svg|ico)$/.test(entry.name))
    .map((entry) => entry.name)
if (!icons.length) die('upload-oss', 'dist/ 下没有找到 png/svg/ico 图标，构建可能不完整')

const iconsStageDir = mkdtempSync(join(tmpdir(), 'oaa-icons-'))
try {
    for (const name of icons) {
        copyFileSync(resolve(dist, name), join(iconsStageDir, name))
    }
    run('upload-oss', 'mc', ['mirror', '--overwrite', '--quiet', iconsStageDir, target], { quiet: true })
} finally {
    rmSync(iconsStageDir, { recursive: true, force: true })
}

console.log(`[upload-oss] done bucket=${bucket} prefix=${prefix} icons=${icons.length}`)
