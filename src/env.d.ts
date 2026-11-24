/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_API_URL: string
    readonly VITE_OSS_ORIGIN: string
    readonly VITE_OSS_BUCKET_IMG: string
    readonly VITE_OSS_BUCKET_FE: string
    readonly VITE_PROXY_API_TARGET?: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

declare const __BUILD_INFO__: {
    version: string
    repo: string
    hash: string
    build: string
    time: string
}
