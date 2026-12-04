import { resolve } from 'path'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync, spawnSync } from 'child_process'

import pkgInfo from './package.json' with { type: 'json' }

// 统一构建时间格式
function formatBuildTime(date: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0')
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

// 获取编译版本
const buildInfo = {
    version: pkgInfo.version,
    repo: pkgInfo.repository.url,
    hash: 'unknown',
    build: 'unknown',
    time: formatBuildTime(new Date()),
}
try {
    buildInfo.hash = execSync('git rev-parse --short=7 HEAD').toString().trim()
    buildInfo.build = execSync('git rev-list --count HEAD').toString().trim()
} catch {
    console.warn('无法获取 git 版本信息')
}

// 裁剪 @codemirror/language-data 的冷门语言定义
const CODEMIRROR_ALLOWED_LANGUAGES = new Set([
    'C',
    'C++',
    'CSS',
    'diff',
    'Go',
    'HTML',
    'Java',
    'JavaScript',
    'JSON',
    'JSX',
    'LESS',
    'Markdown',
    'Python',
    'Rust',
    'Shell',
    'SQL',
    'TSX',
    'TypeScript',
    'Vue',
    'XML',
    'YAML',
])
function slimCodemirrorLanguages() {
    return {
        name: 'slim-codemirror-languages',
        apply: 'build' as const,
        transform(code: string, id: string) {
            const normalized = id.replace(/\\/g, '/')
            if (!normalized.endsWith('/@codemirror/language-data/dist/index.js')) return null
            const arrayMatch = code.match(/(const\s+languages\s*=\s*\[)([\s\S]*?)(\n\];)/)
            if (!arrayMatch) return null
            const entries = arrayMatch[2].match(/(?:\/\*@__PURE__\*\/)?LanguageDescription\.of\(\{[\s\S]*?\n {4}\}\)/g)
            if (!entries?.length) return null
            const kept = entries.filter((entry) => {
                const name = entry.match(/name:\s*["']([^"']+)["']/)?.[1]
                return Boolean(name && CODEMIRROR_ALLOWED_LANGUAGES.has(name))
            })
            if (!kept.length) return null
            const replaced = code.replace(
                arrayMatch[0],
                () => `${arrayMatch[1]}\n    ${kept.join(',\n    ')}${arrayMatch[3]}`
            )
            return { code: replaced, map: null }
        },
    }
}

// https://vite.dev/config/
export default defineConfig(({ command, mode, isSsrBuild }) => {
    const env = loadEnv(mode, import.meta.dirname, '')
    const ossOrigin = (env.VITE_OSS_ORIGIN || 'https://obj.suseoaa.com').replace(/\/+$/, '')
    const ossBucket = (env.VITE_OSS_BUCKET_FE || 'oaa-fe').replace(/^\/+|\/+$/g, '')
    const ossVersion = 'v' + pkgInfo.version
    const ossBase = command === 'serve' ? '/' : `${ossOrigin}/${ossBucket}/${ossVersion}/`
    const pwaIcon = (file: string) => ossBase + file
    // 注：sw 的 urlPattern 会被序列化进 sw.js，此处在构建期写成正则字面量
    const ossOriginRe = ossOrigin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

    return {
        define: {
            __BUILD_INFO__: JSON.stringify(buildInfo),
        },
        base: ossBase,
        plugins: [
            vue(),
            slimCodemirrorLanguages(),
            // SSG 需要生成 sw.js 之前注入 dist/index.html
            {
                name: 'ssg-prerender-home',
                apply: 'build',
                writeBundle() {
                    if (isSsrBuild) return
                    const result = spawnSync(process.execPath, ['scripts/prerender.mjs', '--mode', mode], {
                        cwd: import.meta.dirname,
                        stdio: 'inherit',
                    })
                    // 避免预渲染失败时构建仍成功
                    if (result.error) {
                        throw new Error('Prerender 执行失败：' + result.error.message)
                    }
                    if (result.status !== 0) {
                        throw new Error('Prerender 执行失败，退出码 ' + result.status)
                    }
                },
            },
            VitePWA({
                base: '/',
                buildBase: '/',
                scope: '/',
                registerType: 'autoUpdate',
                // 插件默认注入的 registerSW.js 只在 load 时注册一次，发现不了新版本
                injectRegister: null,
                includeAssets: [],
                includeManifestIcons: false,
                manifest: {
                    name: '青蟹',
                    short_name: '青蟹',
                    description:
                        '由本校大学生运营的计算机协会，专注于算法学习和项目实践，涉及前后端、嵌入式、操作系统等多个领域，让同学们敢于探索新技术',
                    lang: 'zh-CN',
                    theme_color: '#fefefe',
                    background_color: '#fefefe',
                    display: 'standalone',
                    start_url: '/',
                    icons: [
                        { src: pwaIcon('pwa-192x192.png'), sizes: '192x192', type: 'image/png' },
                        { src: pwaIcon('pwa-512x512.png'), sizes: '512x512', type: 'image/png' },
                        {
                            src: pwaIcon('pwa-maskable-512x512.png'),
                            sizes: '512x512',
                            type: 'image/png',
                            purpose: 'maskable',
                        },
                    ],
                },
                workbox: {
                    globPatterns: [],
                    // 没有预缓存的 HTML，也就不能生成导航回退
                    navigateFallback: null,
                    runtimeCaching: [
                        {
                            // 仅缓存同源前端页面导航
                            // 注：generateSW 会序列化此函数到 sw.js，禁止闭包引用外部变量
                            urlPattern: ({ request, url, sameOrigin }) =>
                                request.mode === 'navigate' &&
                                sameOrigin &&
                                url.pathname !== '/v2' &&
                                !url.pathname.startsWith('/v2/'),
                            handler: 'NetworkFirst',
                            options: {
                                cacheName: 'pages',
                                networkTimeoutSeconds: 3,
                                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 7 },
                                cacheableResponse: { statuses: [200] },
                            },
                        },
                        {
                            // 当前环境 OSS 上带 hash 的构建资源
                            urlPattern: new RegExp(`^${ossOriginRe}/.*\\/_oaa\\/`),
                            handler: 'CacheFirst',
                            options: {
                                cacheName: 'oss-assets',
                                expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 },
                                cacheableResponse: { statuses: [200] },
                            },
                        },
                        {
                            urlPattern: new RegExp(`^${ossOriginRe}/.*\\.(svg|png|ico)$`),
                            handler: 'StaleWhileRevalidate',
                            options: {
                                cacheName: 'oss-assets-icons',
                                expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 30 },
                                cacheableResponse: { statuses: [200] },
                            },
                        },
                        {
                            urlPattern: /^https:\/\/registry\.npmmirror\.com\/.*\.(woff2?|ttf)$/,
                            handler: 'CacheFirst',
                            options: {
                                cacheName: 'cdn-fonts',
                                expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 },
                                cacheableResponse: { statuses: [200] },
                            },
                        },
                        {
                            urlPattern: /^https:\/\/registry\.npmmirror\.com\/.*\.css$/,
                            handler: 'StaleWhileRevalidate',
                            options: {
                                cacheName: 'cdn-styles',
                                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 30 },
                                cacheableResponse: { statuses: [200] },
                            },
                        },
                        {
                            // KaTeX 等带版本号的镜像脚本按不可变资源长缓存
                            urlPattern: /^https:\/\/registry\.npmmirror\.com\/.*\.js$/,
                            handler: 'CacheFirst',
                            options: {
                                cacheName: 'cdn-scripts',
                                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
                                cacheableResponse: { statuses: [200] },
                            },
                        },
                    ],
                },
            }),
        ],
        server: {
            port: 3011,
            proxy: {
                '/v2': {
                    target: env.VITE_PROXY_API_TARGET,
                    changeOrigin: true,
                    secure: false,
                },
            },
        },
        build: {
            assetsInlineLimit: 6144,
            rolldownOptions: {
                output: {
                    assetFileNames: '_oaa/[name]-[hash].[ext]',
                    chunkFileNames: '_oaa/[name]-[hash].js',
                    entryFileNames: '_oaa/[name]-[hash].js',
                    minifyInternalExports: true,
                    ...(isSsrBuild
                        ? {}
                        : {
                              codeSplitting: {
                                  // 只按正则归组，不递归吞入 vite/preload-helper 等跨模块公共依赖，
                                  // 避免首页入口意外预加载懒加载编辑器分片
                                  includeDependenciesRecursively: false,
                                  groups: [
                                      {
                                          name: 'vue-vendor',
                                          test: /[\\/]node_modules[\\/](?:vue|@vue|vue-router|pinia)[\\/]/,
                                          priority: 30,
                                      },
                                      {
                                          name: 'hljs',
                                          test: /[\\/]node_modules[\\/]highlight\.js[\\/]/,
                                          priority: 25,
                                      },
                                      {
                                          name: 'cropper',
                                          test: /[\\/]node_modules[\\/]cropperjs[\\/]/,
                                          priority: 25,
                                      },
                                      {
                                          name: 'codemirror-view',
                                          test: /[\\/]node_modules[\\/]@codemirror[\\/](?:state|view)[\\/]/,
                                          priority: 22,
                                      },
                                      {
                                          name: 'codemirror-lang',
                                          test: /[\\/]node_modules[\\/](?:codemirror|@codemirror[\\/](?:language|commands|autocomplete|search|lint|lang-markdown|language-data)|@lezer[\\/](?:common|highlight|lr|markdown))[\\/]/,
                                          priority: 20,
                                      },
                                      {
                                          name: 'codemirror-legacy',
                                          test: /[\\/]node_modules[\\/]@codemirror[\\/]legacy-modes[\\/]/,
                                          priority: 20,
                                      },
                                      {
                                          name: 'md-editor',
                                          test: /[\\/]node_modules[\\/](?:md-editor-v3|markdown-it|@vavt|xss|medium-zoom|@lucide[\\/]vue|screenfull)[\\/]/,
                                          priority: 20,
                                      },
                                      {
                                          name: 'primevue-ui',
                                          test: /[\\/]node_modules[\\/](?:@primevue[\\/](?:forms|core[\\/]base(?:input|editableholder)|icons[\\/](?:chevronleft|chevronright|minus|spinner|eye|eyeslash))|(?:primevue|@primeuix[\\/]styles[\\/]dist)[\\/](?:badge|button|checkbox|dialog|iconfield|inputicon|inputtext|message|password|tab|tablist|tabpanel|tabpanels|tabs|tag|textarea|toggleswitch))[\\/]/,
                                          priority: 15,
                                      },
                                      {
                                          name: 'app-shared',
                                          // 排除入口已引用的 auth/user/request/setToast 以及带 zod 的校验模块，避免污染首页预加载
                                          test: /[\\/]src[\\/](?:api[\\/](?:announcement|app|application|interview|oauth|org|term)\.ts|stores[\\/](?:org|term)\.ts|utils[\\/](?:apiError|date|download|latestGuard|oss|redirect|uploader|uriConverter)\.ts)/,
                                          priority: 15,
                                      },
                                      {
                                          name: 'error-pages',
                                          test: /[\\/]src[\\/](?:views[\\/]error[\\/](?:403|404)\.vue|components[\\/]ErrorPage\.vue)/,
                                          priority: 15,
                                      },
                                  ],
                              },
                          }),
                },
            },
        },
        resolve: {
            alias: {
                '@': resolve(import.meta.dirname, './src'),
            },
        },
    }
})
