declare module '*/scripts/prerender.mjs' {
    export function injectPrerenderedHtml(shell: string, homeHtml: string): string
}

declare module '*/scripts/deploy/load-config.mjs' {
    export interface DeployConfig {
        ossOrigin: string
        ossBucket: string
        minioEndpoint?: string
        minioAccessKey?: string
        minioSecretKey?: string
        minioBucket: string
        minioAlias: string
        infraBaseUrl?: string
        infraApiKey?: string
        infraTarget?: string
        siteUrl: string
    }
    export const configPath: string
    export function loadDeployConfig(options?: { configFile?: string; envFile?: string }): DeployConfig
}

declare module '*/scripts/deploy/validate-dist.mjs' {
    export function validateDist(options: { distDir: string; version: string; ossOrigin: string; ossBucket: string }): {
        oaaCount: number
        indexRefs: number
        iconCount: number
    }
}

declare module '*/scripts/deploy/post-deploy-check.mjs' {
    export function extractEntryAssets(html: string, expectedBase: string): { scripts: string[]; styles: string[] }
}

declare module '*/scripts/deploy/run.mjs' {
    export function die(tag: string, message: string): never
    export function hasCommand(cmd: string): boolean
    export function runBuild(root: string, options?: { logLevel?: string }): void
}
