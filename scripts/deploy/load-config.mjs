// 部署配置加载

// 结构:
//   {
//     "object": { "endpoint", "accessKey", "secretKey", "bucket", "alias" },
//     "infra": { "baseUrl", "apiKey", "target" },
//     "site": "https://suseoaa.com"
//   }
//
// infra.* 也可在 CI 中使用 OAA_BASE_URL / OAA_API_KEY / OAA_TARGET 环境变量覆盖

import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { die } from './run.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const configPath = resolve(dirname(fileURLToPath(import.meta.url)), 'deploy.local.json')
const envPath = resolve(root, '.env')

function readProjectEnv(filePath = envPath) {
    const vars = {}
    if (!existsSync(filePath)) return vars
    for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) continue
        const eq = line.indexOf('=')
        if (eq === -1) continue
        const key = line.slice(0, eq).trim()
        const value = line
            .slice(eq + 1)
            .trim()
            .replace(/^['"]|['"]$/g, '')
        if (key) vars[key] = value
    }
    return vars
}

function readFileConfig(filePath = configPath) {
    if (!existsSync(filePath)) return {}
    let parsed
    try {
        parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    } catch (error) {
        die('load-config', `${filePath} 解析失败，请修复 JSON 格式后重试: ${error.message}`)
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        die('load-config', `${filePath} 根节点必须是 JSON 对象`)
    }
    return parsed
}

function pick(...values) {
    for (const value of values) {
        if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim()
    }
    return undefined
}

export function loadDeployConfig({ configFile = configPath, envFile = envPath } = {}) {
    const file = readFileConfig(configFile)
    const env = readProjectEnv(envFile)
    const object = file.object ?? {}
    const infra = file.infra ?? {}
    const site = typeof file.site === 'string' ? file.site : (file.site?.url ?? undefined)
    const ossOrigin = pick(process.env.VITE_OSS_ORIGIN, env.VITE_OSS_ORIGIN, 'https://obj.suseoaa.com').replace(
        /\/+$/,
        ''
    )
    const ossBucket = pick(process.env.VITE_OSS_BUCKET_FE, env.VITE_OSS_BUCKET_FE, 'oaa-fe').replace(/^\/+|\/+$/g, '')
    const minioEndpoint = pick(object.endpoint, file.minioEndpoint)?.replace(/\/+$/, '')
    const minioBucket = pick(object.bucket, file.minioBucket, ossBucket).replace(/^\/+|\/+$/g, '')
    return {
        ossOrigin,
        ossBucket,
        minioEndpoint,
        minioAccessKey: pick(object.accessKey, file.minioAccessKey),
        minioSecretKey: pick(object.secretKey, file.minioSecretKey),
        minioBucket,
        minioAlias: pick(object.alias, file.minioAlias, 'obj-service'),
        infraBaseUrl: pick(process.env.OAA_BASE_URL, infra.baseUrl, file.infraBaseUrl),
        infraApiKey: pick(process.env.OAA_API_KEY, infra.apiKey, file.infraApiKey),
        infraTarget: pick(process.env.OAA_TARGET, infra.target, file.infraTarget),
        siteUrl: pick(site, file.siteUrl, 'https://suseoaa.com'),
    }
}

export { configPath }
