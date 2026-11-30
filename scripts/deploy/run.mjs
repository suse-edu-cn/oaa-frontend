// 外部命令执行封装

// 注意：Windows 下不要用 shell 执行 mc 等外部命令
import { spawnSync } from 'node:child_process'

const ALLOWED_LOG_LEVELS = new Set(['info', 'warn', 'error', 'silent'])

export function die(tag, message) {
    console.error(`[${tag}] ${message}`)
    process.exit(1)
}

// quiet 丢掉子进程 stdout，stderr 保留用于报错
export function run(tag, cmd, args, { cwd, quiet = false } = {}) {
    const result = spawnSync(cmd, args, { stdio: quiet ? ['inherit', 'ignore', 'inherit'] : 'inherit', cwd })
    if (result.error) die(tag, `执行 ${cmd} 失败: ${result.error.message}`)
    if (result.signal) die(tag, `${cmd} 被信号中止: ${result.signal}`)
    if (result.status !== 0) die(tag, `${cmd} 退出码 ${result.status ?? 'null'}`)
}

// 检查命令是否存在（避免向 shell 拼接未转义的命令名）
export function hasCommand(cmd) {
    if (!cmd || typeof cmd !== 'string') return false
    if (process.platform === 'win32') {
        const result = spawnSync('where', [cmd], { stdio: 'ignore' })
        return !result.error && result.status === 0
    }
    const result = spawnSync('sh', ['-c', 'command -v "$1" >/dev/null 2>&1', '--', cmd], { stdio: 'ignore' })
    return !result.error && result.status === 0
}

// pnpm 在 Windows 上多为 .cmd 包装，需通过 cmd.exe 以独立参数列表调用，避免字符串拼接
export function runBuild(root, { logLevel = 'warn' } = {}) {
    if (!ALLOWED_LOG_LEVELS.has(logLevel)) {
        die('deploy', `不支持的构建日志级别: ${logLevel}`)
    }
    const pnpmArgs = ['--loglevel', 'silent', 'run', 'build', '--logLevel', logLevel]
    if (process.platform === 'win32') {
        run('deploy', process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'pnpm', ...pnpmArgs], { cwd: root })
        return
    }
    run('deploy', 'pnpm', pnpmArgs, { cwd: root })
}
