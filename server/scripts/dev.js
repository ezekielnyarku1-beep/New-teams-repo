// Runs the server for local development and restarts it when a file in src changes.
//
// node --watch also restarts when anything the server loads changes, including files in node_modules. On Windows,
// virus scans and editors touch those files, so the server restarted (and the app lost its connection) for no reason.
// This watches only src.
import { spawn } from 'node:child_process'
import { watch } from 'node:fs'
import { fileURLToPath } from 'node:url'

const serverDir = fileURLToPath(new URL('..', import.meta.url))
const srcDir = fileURLToPath(new URL('../src', import.meta.url))

let child = null
let restartTimer = null

function start() {
  child = spawn(process.execPath, ['--env-file-if-exists=.env', 'src/index.js'], { cwd: serverDir, stdio: 'inherit' })
  child.on('exit', (code, signal) => {
    if (signal === null && code !== 0) console.log('Server stopped with an error. Save a file in src to try again.')
  })
}

function restart(file) {
  clearTimeout(restartTimer)
  // Editors often write a file more than once when saving, so wait for them to finish.
  restartTimer = setTimeout(() => {
    console.log(`Change detected in src/${file}. Restarting…`)
    if (child && child.exitCode === null) {
      child.once('exit', start)
      child.kill()
    } else {
      start()
    }
  }, 150)
}

watch(srcDir, { recursive: true }, (event, file) => {
  // Prisma's generated client lives in src/generated and changes only when the schema is regenerated.
  if (file && !file.startsWith('generated')) restart(file.replaceAll('\\', '/'))
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    child?.kill()
    process.exit(0)
  })
}

start()
