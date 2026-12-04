import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

// Node 的本地时区在 worker 启动前固定，日期相关断言才能跨本地 / CI 复现
process.env.TZ = 'Asia/Shanghai'

/**
 * 测试期将 primevue import 拆为子路径导入，
 * 避免每个隔离测试 worker 都解析执行整包 130+ PrimeVue 组件与样式模块。
 */
function primevueSubpathPlugin(): Plugin {
    const barrelPath = fileURLToPath(new URL('./node_modules/primevue/index.mjs', import.meta.url))
    const exportMap = new Map<string, string>()
    try {
        const content = readFileSync(barrelPath, 'utf8')
        for (const match of content.matchAll(/export\s*\{\s*default\s+as\s+(\w+)\s*\}\s*from\s*'([^']+)'/g)) {
            exportMap.set(match[1]!, match[2]!)
        }
    } catch {
        // 找不到 barrel 时跳过
    }

    const barrelImportRe = /import\s*\{([^}]+)\}\s*from\s*['"]primevue['"]\s*;?/g

    return {
        name: 'vitest-primevue-subpath',
        enforce: 'post',
        transform(code, id) {
            if (!exportMap.size || id.includes('node_modules') || !code.includes('primevue')) return null
            let changed = false
            const next = code.replace(barrelImportRe, (full, specifiers: string) => {
                const parts = specifiers
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                const rewritten: string[] = []
                const rest: string[] = []
                for (const part of parts) {
                    const m = part.match(/^(\w+)(?:\s+as\s+(\w+))?$/)
                    const target = m ? exportMap.get(m[1]!) : undefined
                    if (m && target) {
                        const local = m[2] ?? m[1]!
                        rewritten.push(`import ${local} from '${target}';`)
                    } else {
                        rest.push(part)
                    }
                }
                if (!rewritten.length) return full
                changed = true
                if (rest.length) rewritten.push(`import { ${rest.join(', ')} } from 'primevue';`)
                return rewritten.join('\n')
            })
            return changed ? { code: next, map: null } : null
        },
    }
}

export default defineConfig({
    plugins: [vue(), primevueSubpathPlugin()],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
    define: {
        // 变量 placeholder
        __BUILD_INFO__: JSON.stringify({
            version: 'test',
            repo: '',
            hash: 'test',
            build: '0',
            time: '2026/01/01 00:00:00',
            env: 'test',
        }),
    },
    test: {
        environment: 'jsdom',
        environmentOptions: {
            // secure cookie
            jsdom: { url: 'https://localhost/' },
        },
        setupFiles: ['./tests/setup.ts'],
        include: ['tests/{unit,integration,component}/**/*.spec.ts'],
        restoreMocks: true,
        clearMocks: true,
        coverage: {
            provider: 'v8',
            reporter: ['text', 'html', 'lcov'],
            include: [
                'src/utils/date.ts',
                'src/utils/download.ts',
                'src/utils/oss.ts',
                'src/utils/redirect.ts',
                'src/utils/uriConverter.ts',
                'src/utils/useMediaQuery.ts',
                'src/utils/setToast.ts',
                'src/utils/apiError.ts',
                'src/utils/latestGuard.ts',
                'src/utils/uploader.ts',
                'src/utils/request.ts',
                'src/utils/initAuthStore.ts',
                'src/utils/pwa.ts',
                'src/utils/applicationFormValidation.ts',
                'src/utils/theme.ts',
                'src/utils/session.ts',
                'src/stores/auth.ts',
                'src/stores/org.ts',
                'src/stores/term.ts',
                'src/stores/settings.ts',
                'src/router/guard.ts',
                'src/components/ApplicationCard.vue',
                'src/components/ApplicationForm.vue',
                'src/components/AuthChangePass.vue',
                'src/components/AuthLogin.vue',
                'src/components/AuthRegister.vue',
                'src/components/AuthResetPass.vue',
                'src/components/ConfirmDialog.vue',
                'src/components/ImageCropper.vue',
                'src/components/ImageLightbox.vue',
                'src/components/ImageUploader.vue',
                'src/components/OngoingTermCard.vue',
                'src/api/**/*.ts',
            ],
            thresholds: { lines: 70, functions: 70, branches: 65, statements: 70 },
        },
    },
})
