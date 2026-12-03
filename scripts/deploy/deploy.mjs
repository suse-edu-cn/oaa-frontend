// 部署主脚本

// 顺序：预检 -> 构建 -> 校验产物 -> 上传对象存储 -> 上传站点入口 -> 部署后检查

// 使用：
//   pnpm release            构建并部署（支持透传 --force / --no-build）
//   pnpm release:no-build   复用现有 dist 重新部署
//   pnpm release:check      只执行部署后检查
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadDeployConfig } from './load-config.mjs'
import { die, hasCommand, runBuild } from './run.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..')
const noBuild = process.argv.includes('--no-build')
const force = process.argv.includes('--force')
const cfg = loadDeployConfig()
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

function missingKeys() {
    const required = {
        minioEndpoint: cfg.minioEndpoint,
        minioAccessKey: cfg.minioAccessKey,
        minioSecretKey: cfg.minioSecretKey,
        infraBaseUrl: cfg.infraBaseUrl,
        infraApiKey: cfg.infraApiKey,
        infraTarget: cfg.infraTarget,
    }
    return Object.entries(required)
        .filter(([, value]) => !value)
        .map(([key]) => key)
}

function preflight() {
    const missing = missingKeys()
    if (missing.length) {
        die('deploy', `配置缺失: ${missing.join(', ')}（请填写 ${resolve(here, 'deploy.local.json')}）`)
    }
    // 对象存储仍用 mc；站点入口文件改由 @suseoaa/infra-sdk 上传
    if (!hasCommand('mc')) die('deploy', '未找到命令: mc')
}

function runNode(script, args = []) {
    const scriptPath = resolve(here, script)
    if (!existsSync(scriptPath)) die('deploy', `缺少步骤脚本 ${script}`)
    const result = spawnSync(process.execPath, [scriptPath, ...args], { stdio: 'inherit', cwd: root })
    if (result.error) die('deploy', `无法执行 ${script}: ${result.error.message}`)
    if (result.status !== 0) die('deploy', `${script} 失败，退出码 ${result.status ?? 'null'}`)
}

preflight()

if (noBuild) {
    console.log('[deploy] 跳过构建 (--no-build)')
} else {
    console.log('[deploy] build')
    const startedAt = Date.now()
    runBuild(root)
    console.log(`[deploy] build done (${((Date.now() - startedAt) / 1000).toFixed(1)}s)`)
}

// 校验只读，先跑，便于提前发现 dist 与版本号不一致
runNode('validate-dist.mjs')
runNode('upload-oss.mjs', force ? ['--force'] : [])
runNode('deploy-nginx.mjs')
runNode('post-deploy-check.mjs')

console.log(`[deploy] done version=v${pkg.version} site=${cfg.siteUrl}`)
