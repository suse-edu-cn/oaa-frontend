import { globalIgnores } from 'eslint/config'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import globals from 'globals'
import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting'

export default defineConfigWithVueTs([
    {
        name: 'app/files-to-lint',
        files: ['**/*.{js,mjs,jsx,ts,vue}'],
    },

    globalIgnores(['**/dist/**', '**/dist-ssr/**', '**/coverage/**']),

    {
        languageOptions: {
            globals: {
                ...globals.browser,
                __BUILD_INFO__: 'readonly',
            },
        },
    },

    {
        name: 'app/scripts-globals',
        files: ['scripts/**/*.mjs'],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
    },

    {
        name: 'app/test-globals',
        files: ['vite.config.ts', 'vitest.config.ts', 'playwright.config.ts', 'tests/**/*.ts'],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
    },

    js.configs.recommended,
    ...pluginVue.configs['flat/essential'],
    vueTsConfigs.recommended,
    {
        name: 'app/rules-override',
        files: ['src/types/api.ts', 'src/utils/request.ts', 'src/utils/setToast.ts'],
        rules: {
            // 边界层沿用既有 any 风格
            '@typescript-eslint/no-explicit-any': 'off',
        },
    },
    {
        name: 'app/views-override',
        files: ['src/views/**/*.vue'],
        rules: {
            'vue/multi-word-component-names': 'off',
        },
    },
    {
        name: 'app/test-stubs',
        files: ['tests/helpers/primevueStubs.ts'],
        rules: {
            'vue/multi-word-component-names': 'off',
            'vue/no-reserved-component-names': 'off',
        },
    },
    skipFormatting,
])
