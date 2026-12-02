// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { injectPrerenderedHtml } from '../../../scripts/prerender.mjs'
import { loadDeployConfig } from '../../../scripts/deploy/load-config.mjs'
import { validateDist } from '../../../scripts/deploy/validate-dist.mjs'
import { extractEntryAssets } from '../../../scripts/deploy/post-deploy-check.mjs'
import { hasCommand, runBuild } from '../../../scripts/deploy/run.mjs'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix))
    tempDirs.push(dir)
    return dir
}

function createValidDist(distDir: string, base: string) {
    mkdirSync(join(distDir, '_oaa'), { recursive: true })
    writeFileSync(join(distDir, '_oaa', 'index-abc.js'), 'console.log(1)')
    writeFileSync(join(distDir, '_oaa', 'index-abc.css'), 'body{}')
    writeFileSync(join(distDir, 'oaa.svg'), '<svg/>')
    writeFileSync(join(distDir, 'pwa-192x192.png'), 'png')
    writeFileSync(join(distDir, 'sw.js'), '// sw')
    writeFileSync(
        join(distDir, 'index.html'),
        `<!doctype html><html><head><link rel="icon" href="${base}oaa.svg"><script type="module" src="${base}_oaa/index-abc.js"></script><link rel="stylesheet" href="${base}_oaa/index-abc.css"></head><body><div id="app"><h1>Home</h1></div></body></html>`
    )
    writeFileSync(
        join(distDir, 'manifest.webmanifest'),
        JSON.stringify({
            name: '青蟹',
            icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
        })
    )
}

afterEach(() => {
    vi.restoreAllMocks()
    while (tempDirs.length) {
        const dir = tempDirs.pop()
        if (dir) rmSync(dir, { recursive: true, force: true })
    }
})

describe('scripts/prerender.mjs', () => {
    it('注入预渲染 HTML 时保留 $&、$$ 等特殊字符，不被 String.replace 误解析', () => {
        const shell = '<html><body><div id="app"></div></body></html>'
        const homeHtml = "<main>价格 $& $$ $' $`</main>"
        const result = injectPrerenderedHtml(shell, homeHtml)

        expect(result).toContain(`<div id="app">${homeHtml}</div><script>`)
        expect(result).toContain("location.pathname!=='/'")
        expect(result).not.toContain('/index.html')
    })

    it('缺少 #app 占位符时抛出错误', () => {
        expect(() => injectPrerenderedHtml('<html><body></body></html>', '<p>ok</p>')).toThrow('<div id="app"></div>')
    })
})

describe('scripts/deploy/load-config.mjs', () => {
    it('deploy.local.json 格式损坏时立即中止而不是静默回退', () => {
        const dir = makeTempDir('oaa-cfg-')
        const brokenConfig = join(dir, 'deploy.local.json')
        writeFileSync(brokenConfig, '{ invalid json')

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code) => {
            throw new Error(`EXIT:${code}`)
        })

        expect(() => loadDeployConfig({ configFile: brokenConfig, envFile: join(dir, '.env') })).toThrow('EXIT:1')
        expect(exitSpy).toHaveBeenCalledWith(1)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('解析失败'))
    })

    it('deploy.local.json 根节点不是对象时立即中止', () => {
        const dir = makeTempDir('oaa-cfg-')
        const arrayConfig = join(dir, 'deploy.local.json')
        writeFileSync(arrayConfig, '[]')

        vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.spyOn(process, 'exit').mockImplementation((code) => {
            throw new Error(`EXIT:${code}`)
        })

        expect(() => loadDeployConfig({ configFile: arrayConfig, envFile: join(dir, '.env') })).toThrow('EXIT:1')
    })
})

describe('scripts/deploy/validate-dist.mjs', () => {
    const ossOrigin = 'https://obj.suseoaa.com'
    const ossBucket = 'oaa-fe'
    const version = 'v1.2.2'
    const base = `${ossOrigin}/${ossBucket}/${version}/`

    it('完整合法的 dist 目录通过校验', () => {
        const distDir = makeTempDir('oaa-dist-')
        createValidDist(distDir, base)

        expect(validateDist({ distDir, version, ossOrigin, ossBucket })).toEqual({
            oaaCount: 2,
            indexRefs: 2,
            iconCount: 1,
        })
    })

    it('index.html 缺少入口 CSS 时校验失败', () => {
        const distDir = makeTempDir('oaa-dist-')
        createValidDist(distDir, base)
        writeFileSync(
            join(distDir, 'index.html'),
            `<html><head><script type="module" src="${base}_oaa/index-abc.js"></script></head><body><div id="app"><h1>Home</h1></div></body></html>`
        )

        expect(() => validateDist({ distDir, version, ossOrigin, ossBucket })).toThrow('入口 CSS')
    })

    it('manifest 图标对应的本地文件缺失时校验失败', () => {
        const distDir = makeTempDir('oaa-dist-')
        createValidDist(distDir, base)
        rmSync(join(distDir, 'pwa-192x192.png'))

        expect(() => validateDist({ distDir, version, ossOrigin, ossBucket })).toThrow('本地文件不存在')
    })

    it('manifest 图标版本号不匹配或 icons 为空时校验失败', () => {
        const distDir = makeTempDir('oaa-dist-')
        createValidDist(distDir, base)
        writeFileSync(
            join(distDir, 'manifest.webmanifest'),
            JSON.stringify({
                name: '青蟹',
                icons: [{ src: `${ossOrigin}/${ossBucket}/v1.0.0/pwa-192x192.png` }],
            })
        )
        expect(() => validateDist({ distDir, version, ossOrigin, ossBucket })).toThrow('预期资源基地址')

        writeFileSync(join(distDir, 'manifest.webmanifest'), JSON.stringify({ name: '青蟹', icons: [] }))
        expect(() => validateDist({ distDir, version, ossOrigin, ossBucket })).toThrow('缺少 icons')
    })
})

describe('scripts/deploy/post-deploy-check.mjs & run.mjs', () => {
    it('extractEntryAssets 同时提取当前版本的 JS 与 CSS 入口并去重', () => {
        const base = 'https://obj.suseoaa.com/oaa-fe/v1.2.2/'
        const html = `
            <script src="${base}_oaa/index-1.js"></script>
            <script src="${base}_oaa/index-1.js"></script>
            <link rel="stylesheet" href="${base}_oaa/index-1.css">
            <script src="https://obj.suseoaa.com/oaa-fe/v1.0.0/_oaa/old.js"></script>
        `
        expect(extractEntryAssets(html, base)).toEqual({
            scripts: [`${base}_oaa/index-1.js`],
            styles: [`${base}_oaa/index-1.css`],
        })
    })

    it('hasCommand 对空字符串返回 false，runBuild 拒绝非法 logLevel', () => {
        expect(hasCommand('')).toBe(false)

        vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.spyOn(process, 'exit').mockImplementation((code) => {
            throw new Error(`EXIT:${code}`)
        })

        expect(() => runBuild(process.cwd(), { logLevel: 'warn && whoami' })).toThrow('EXIT:1')
    })
})
