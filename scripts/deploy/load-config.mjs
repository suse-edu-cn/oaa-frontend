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

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const configPath = resolve(dirname(fileURLToPath(import.meta.url)), 'deploy.local.json')
const envPath = resolve(root, '.env')

function readProjectEnv() {
    const vars = {}
    if (!existsSync(envPath)) return vars
    for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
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

function readFileConfig() {
    if (!existsSync(configPath)) return {}
    try {
        return JSON.parse(readFileSync(configPath, 'utf8'))
    } catch {
        console.warn('[load-config] deploy.local.json 解析失败，已忽略')
        return {}
    }
}

function pick(...values) {
    for (const value of values) {
        if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim()
    }
    return undefined
}

export function loadDeployConfig() {
    const file = readFileConfig()
    const env = readProjectEnv()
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
