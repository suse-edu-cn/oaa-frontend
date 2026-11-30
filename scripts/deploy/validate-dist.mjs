// 本地校验 dist 产物是否可部署

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadDeployConfig } from './load-config.mjs'
import { externalWorkboxFiles } from './sw-runtime.mjs'

const currentFile = fileURLToPath(import.meta.url)
const root = resolve(dirname(currentFile), '..', '..')

function countFiles(dir) {
    if (!existsSync(dir)) return 0
    return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile()).length
}

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function resolveInsideDist(distDir, relPath) {
    const cleanRel = relPath.split(/[?#]/)[0]
    if (!cleanRel || cleanRel.startsWith('/')) return null
    const absPath = resolve(distDir, cleanRel)
    const rel = relative(distDir, absPath)
    if (!rel || rel.startsWith('..') || rel.includes(':\\')) return null
    return absPath
}

export function validateDist({ distDir, version, ossOrigin, ossBucket }) {
    for (const file of ['index.html', 'sw.js', 'manifest.webmanifest']) {
        if (!existsSync(resolve(distDir, file))) {
            throw new Error(`缺少 dist/${file}，请先执行 pnpm build`)
        }
    }

    const indexHtml = readFileSync(resolve(distDir, 'index.html'), 'utf8')
    if (!indexHtml.includes('<div id="app">')) {
        throw new Error('dist/index.html 未包含 #app 容器')
    }
    if (/<div id="app">\s*<\/div>/.test(indexHtml)) {
        throw new Error('dist/index.html 未注入预渲染首页，请先执行 pnpm build')
    }

    // 资源地址（域名 + bucket + 版本号）必须和 .env 与 package.json 一致
    const expectedBase = `${ossOrigin}/${ossBucket}/${version}/`
    if (!indexHtml.includes(expectedBase)) {
        throw new Error(`dist/index.html 的资源基地址不是 ${expectedBase}（修改了版本或 OSS 配置但未重新构建？）`)
    }

    // index 里引用的所有 _oaa 资源必须属于当前版本且都在本地，避免上传后 404
    const oaaUrls = [...indexHtml.matchAll(/https?:\/\/[^"' ]+\/_oaa\/[^"'?#\s]+/g)].map((match) => match[0])
    if (!oaaUrls.length) {
        throw new Error('dist/index.html 未引用任何 _oaa 资源')
    }

    const expectedOaaPrefix = `${expectedBase}_oaa/`
    const refs = new Set()
    let hasEntryJs = false
    let hasEntryCss = false

    for (const url of oaaUrls) {
        if (!url.startsWith(expectedOaaPrefix)) {
            throw new Error(`dist/index.html 引用了非当前版本的 _oaa 资源: ${url}`)
        }
        const ref = url.slice(expectedOaaPrefix.length)
        refs.add(ref)
        if (ref.endsWith('.js')) hasEntryJs = true
        if (ref.endsWith('.css')) hasEntryCss = true
        const localFile = resolveInsideDist(distDir, `_oaa/${ref}`)
        if (!localFile || !existsSync(localFile)) {
            throw new Error(`dist/index.html 引用了不存在的资源 _oaa/${ref}`)
        }
    }
    if (!hasEntryJs) throw new Error('dist/index.html 未引用入口 JS 脚本')
    if (!hasEntryCss) throw new Error('dist/index.html 未引用入口 CSS 样式')

    // 校验 index.html 中直接引用的同版本非 _oaa 静态文件（如 oaa.svg / apple-touch-icon.png）
    const baseAssetRe = new RegExp(`${escapeRegExp(expectedBase)}([^"'?#\\s]+)`, 'g')
    for (const match of indexHtml.matchAll(baseAssetRe)) {
        const relPath = match[1]
        if (relPath.startsWith('_oaa/')) continue
        const localFile = resolveInsideDist(distDir, relPath)
        if (!localFile || !existsSync(localFile)) {
            throw new Error(`dist/index.html 引用了不存在的资源 ${relPath}`)
        }
    }

    const oaaCount = countFiles(resolve(distDir, '_oaa'))
    if (oaaCount === 0) throw new Error('dist/_oaa/ 为空，疑似未构建')

    // Service Worker 若引用外部 workbox 文件，该文件必须跟着发到站点根
    const sw = readFileSync(resolve(distDir, 'sw.js'), 'utf8')
    for (const file of externalWorkboxFiles(sw)) {
        if (!existsSync(resolve(distDir, file))) {
            throw new Error(`dist/sw.js 引用了 ${file}，但 dist/ 里没有它，Service Worker 会加载失败`)
        }
    }

    const manifestRaw = readFileSync(resolve(distDir, 'manifest.webmanifest'), 'utf8')
    let manifest
    try {
        manifest = JSON.parse(manifestRaw)
    } catch {
        throw new Error('dist/manifest.webmanifest 不是合法 JSON')
    }
    if (!Array.isArray(manifest?.icons) || manifest.icons.length === 0) {
        throw new Error('dist/manifest.webmanifest 缺少 icons 配置')
    }
    for (const icon of manifest.icons) {
        const src = String(icon?.src ?? '')
        if (!src.startsWith(expectedBase)) {
            throw new Error(`manifest 图标地址不是预期资源基地址 ${expectedBase}: ${src}`)
        }
        const relPath = src.slice(expectedBase.length)
        const localIcon = resolveInsideDist(distDir, relPath)
        if (!localIcon || !existsSync(localIcon)) {
            throw new Error(`manifest 图标本地文件不存在: ${relPath} (${src})`)
        }
    }

    return { oaaCount, indexRefs: refs.size, iconCount: manifest.icons.length }
}

const isMain = Boolean(
    process.argv[1] &&
        (process.platform === 'win32'
            ? resolve(process.argv[1]).toLowerCase() === currentFile.toLowerCase()
            : resolve(process.argv[1]) === currentFile)
)

if (isMain) {
    try {
        const cfg = loadDeployConfig()
        const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
        const version = `v${pkg.version}`
        const summary = validateDist({
            distDir: resolve(root, 'dist'),
            version,
            ossOrigin: cfg.ossOrigin,
            ossBucket: cfg.ossBucket,
        })
        console.log(
            `[validate-dist] OK version=${version} _oaaFiles=${summary.oaaCount} indexRefs=${summary.indexRefs} icons=${summary.iconCount}`
        )
    } catch (error) {
        console.error(`[validate-dist] ${error.message}`)
        process.exit(1)
    }
}
