/*
 * 构建期预渲染
 * 将首页 '/' 渲染为静态 HTML
 */
import { build } from 'vite'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const currentFile = fileURLToPath(import.meta.url)
const root = resolve(dirname(currentFile), '..')
const APP_PLACEHOLDER = '<div id="app"></div>'

// 与 pnpm build 传参保持一致
function getArg(name, fallback) {
    const prefix = `${name}=`
    for (let i = 2; i < process.argv.length; i += 1) {
        const arg = process.argv[i]
        if (arg === name) {
            const next = process.argv[i + 1]
            return next && !next.startsWith('--') ? next : fallback
        }
        if (arg.startsWith(prefix)) {
            return arg.slice(prefix.length) || fallback
        }
    }
    return fallback
}

export function injectPrerenderedHtml(shell, homeHtml) {
    if (!shell.includes(APP_PLACEHOLDER)) {
        throw new Error(`dist/index.html 中未找到 ${APP_PLACEHOLDER}，注入中止`)
    }
    const guard = `<script>if(location.pathname!=='/'&&location.pathname!=='/index.html'){var a=document.getElementById('app');if(a)a.innerHTML='';}</script>`
    // 使用函数回调避免 homeHtml 中的 $&、$$、$' 等被 String.prototype.replace 误解析
    return shell.replace(APP_PLACEHOLDER, () => `<div id="app">${homeHtml}</div>${guard}`)
}

async function runPrerender() {
    const mode = getArg('--mode', 'production')
    const ssrOutDir = 'dist-ssr'
    const ssrDir = resolve(root, ssrOutDir)

    try {
        // 1. 打包 SSR 渲染入口
        const result = await build({
            root,
            mode,
            logLevel: 'warn',
            build: {
                ssr: 'src/entry-ssg.ts',
                outDir: ssrOutDir,
                emptyOutDir: true,
            },
        })
        const outputs = Array.isArray(result) ? result : [result]
        const entryFile = outputs.flatMap((bundle) => bundle.output ?? []).find((f) => f.isEntry)?.fileName
        if (!entryFile) throw new Error('SSR 构建产物中未找到入口文件')

        // 2. 渲染首页（pathToFileURL 兼容路径含空格、中文及 Windows 盘符）
        const entryUrl = pathToFileURL(resolve(ssrDir, entryFile)).href
        const { render } = await import(entryUrl)
        const homeHtml = await render()

        // 3. 注入 dist/index.html
        const distIndex = resolve(root, 'dist', 'index.html')
        const shell = readFileSync(distIndex, 'utf8')
        writeFileSync(distIndex, injectPrerenderedHtml(shell, homeHtml))

        console.log(`[prerender] 首页已预渲染并注入 dist/index.html (${homeHtml.length} 字节)`)
    } catch (e) {
        console.error('[prerender] 预渲染失败:', e)
        process.exitCode = 1
    } finally {
        // 4. 无论成功还是失败，始终清理临时 SSR 产物
        rmSync(ssrDir, { recursive: true, force: true })
    }
}

const isMain = Boolean(
    process.argv[1] &&
        (process.platform === 'win32'
            ? resolve(process.argv[1]).toLowerCase() === currentFile.toLowerCase()
            : resolve(process.argv[1]) === currentFile)
)

if (isMain) {
    await runPrerender()
}
