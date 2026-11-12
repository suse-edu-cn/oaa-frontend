// 通过 @suseoaa/infra-sdk 上传站点入口文件
//
// 上传内容：index.html / sw.js / manifest.webmanifest，以及 sw.js 引用的外部 workbox
// 使用：node scripts/deploy/deploy-nginx.mjs [--dry-run]
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { OaaClient, OaaError, PartialFailureError } from '@suseoaa/infra-sdk'

import { loadDeployConfig } from './load-config.mjs'
import { die } from './run.mjs'
import { externalWorkboxFiles } from './sw-runtime.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const dist = resolve(root, 'dist')
const BASE_FILES = ['index.html', 'sw.js', 'manifest.webmanifest']
const dryRun = process.argv.includes('--dry-run')

const cfg = loadDeployConfig()
const baseUrl = cfg.infraBaseUrl
const apiKey = cfg.infraApiKey
const target = cfg.infraTarget

if (!target) {
    die('deploy-nginx', '缺少 deploy.local.json 中的 infra.target（或 OAA_TARGET）')
}
if (!dryRun && (!baseUrl || !apiKey)) {
    die(
        'deploy-nginx',
        '缺少 deploy.local.json 中的 infra.baseUrl / infra.apiKey（或 OAA_BASE_URL / OAA_API_KEY）'
    )
}
if (!existsSync(dist)) die('deploy-nginx', '缺少 dist/，请先执行 pnpm build')

function sha256(file) {
    return createHash('sha256').update(readFileSync(file)).digest('hex')
}

// sw.js 若引用外部 workbox 文件，必须一起发到站点根，否则 Service Worker 加载失败
const files = [...BASE_FILES]
const swPath = resolve(dist, 'sw.js')
if (existsSync(swPath)) {
    for (const file of externalWorkboxFiles(readFileSync(swPath, 'utf8'))) {
        if (!files.includes(file)) files.push(file)
    }
}

const entries = files.map((file) => {
    const source = resolve(dist, file)
    if (!existsSync(source)) die('deploy-nginx', `缺少 dist/${file}，请先执行 pnpm build`)

    return {
        path: file,
        source,
        size: statSync(source).size,
        sha256: sha256(source),
    }
})
const totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0)

console.log(`[deploy-nginx] target=${target} files=${entries.length} bytes=${totalBytes}`)
for (const entry of entries) {
    console.log(`[deploy-nginx]   ${entry.path} ${entry.size}B sha256=${entry.sha256.slice(0, 12)}…`)
}

if (dryRun) {
    console.log('[deploy-nginx] dry-run，未上传')
    process.exit(0)
}

/** 校验服务端返回的 size / sha256，避免「上传成功但内容不对」 */
function verifyResult(result) {
    if (result.failed > 0) die('deploy-nginx', `${result.failed} 个文件上传失败`)

    const uploaded = new Map(result.files.map((file) => [file.path, file]))
    for (const entry of entries) {
        const item = uploaded.get(entry.path)
        if (!item) die('deploy-nginx', `服务端未返回 ${entry.path} 的上传结果`)
        if (item.error) die('deploy-nginx', `${entry.path} 上传失败: ${item.error}`)
        if (item.sha256 && item.sha256 !== entry.sha256) {
            die('deploy-nginx', `${entry.path} sha256 不一致（本地 ${entry.sha256}，服务端 ${item.sha256}）`)
        }
        if (typeof item.size === 'number' && item.size !== entry.size) {
            die('deploy-nginx', `${entry.path} 大小不一致（本地 ${entry.size}，服务端 ${item.size}）`)
        }
    }
}

const client = new OaaClient({ baseUrl, apiKey })

try {
    const me = await client.me()
    const grants = me?.key?.grants ?? []
    const grant = grants.find((item) => item.target === target)
    if (!grant) {
        const available = grants.map((item) => item.target).join(', ') || '（无）'
        die('deploy-nginx', `API Key 未授权目标 ${target}；可用目标: ${available}`)
    }
    if (!grant.allowOverwrite) {
        console.warn('[deploy-nginx] 注意：该目标不允许覆盖，重复部署可能返回 409')
    }

    const result = await client.uploadFiles({
        target,
        files: entries.map(({ path, source }) => ({ path, source })),
        atomic: true,
    })
    verifyResult(result)
    console.log(`[deploy-nginx] uploaded ${result.files.length} files, ${result.totalBytes} bytes, atomic=${result.atomic}`)
} catch (error) {
    if (error instanceof PartialFailureError) {
        for (const file of error.files.filter((item) => item.error)) {
            console.error(`[deploy-nginx]   ${file.path}: ${file.error}`)
        }
        die('deploy-nginx', error.message)
    }
    if (error instanceof OaaError) {
        die('deploy-nginx', `面板返回 ${error.code}: ${error.message}`)
    }
    throw error
}
