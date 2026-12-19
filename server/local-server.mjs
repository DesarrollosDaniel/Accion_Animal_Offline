import { createReadStream, createWriteStream } from 'node:fs'
import { access, copyFile, mkdir, readFile, realpath, stat, unlink } from 'node:fs/promises'
import { constants } from 'node:fs'
import { createServer } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertTestEnvironment } from '../scripts/test-environment.mjs'
import { assertProductionEnvironment, productionRef } from '../scripts/production-environment.mjs'
import { createLocalPool, handleLocalApi } from './local-api.mjs'
import { createLocalAuth } from './local-auth.mjs'
import { createLocalSessions } from './local-sessions.mjs'
import { LocalApiError, readJsonBody } from './local-writes.mjs'
import { imageMime } from './image-mime.mjs'

const production = process.env.AA_MODE === 'production'
if (production) assertProductionEnvironment()
else assertTestEnvironment()

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distRoot = path.join(projectRoot, production ? 'dist-production' : 'dist')
const storageSetting = process.env.AA_STORAGE_ROOT
const host = process.env.AA_HOST || '0.0.0.0'
const port = Number(process.env.AA_PORT || 4173)
const maxUploadBytes = Number(process.env.AA_MAX_UPLOAD_BYTES || 50 * 1024 * 1024)
const cookieName = 'aa_local_session'
const sessionCookieMaxAgeSeconds = 365 * 24 * 60 * 60
const serverInstance = randomUUID()

const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'], ['.gif', 'image/gif'], ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'], ['.jfif', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.pdf', 'application/pdf'], ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'], ['.txt', 'text/plain; charset=utf-8'], ['.webp', 'image/webp'],
  ['.woff', 'font/woff'], ['.woff2', 'font/woff2'], ['.mp4', 'video/mp4'], ['.mov', 'video/quicktime'],
  ['.doc', 'application/msword'], ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['.xls', 'application/vnd.ms-excel'], ['.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
])

const allowedUploadExtensions = new Set([
  '.bmp', '.doc', '.docx', '.gif', '.jfif', '.jpeg', '.jpg', '.mov', '.mp4', '.pdf', '.png', '.pptx', '.txt', '.webp', '.xls', '.xlsx',
])

function json(res, status, body, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  })
  res.end(JSON.stringify(body))
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').flatMap((part) => {
    const separator = part.indexOf('=')
    return separator < 0 ? [] : [[part.slice(0, separator).trim(), part.slice(separator + 1).trim()]]
  }))
}

function sessionToken(req) {
  return parseCookies(req)[cookieName]?.split('.')[0]
}

function sessionCookieMonth() {
  return new Date().toISOString().slice(0, 7)
}

function sessionCookie(req, token, month = sessionCookieMonth()) {
  // El mes indica cuándo renovar la cookie. PostgreSQL valida únicamente el token.
  return `${cookieName}=${token}.${month}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionCookieMaxAgeSeconds}${req.socket.encrypted ? '; Secure' : ''}`
}

function requireSameOrigin(req, res) {
  const origin = req.headers.origin
  let sameOrigin = false
  try {
    const parsed = new URL(origin)
    sameOrigin = ['http:', 'https:'].includes(parsed.protocol) && parsed.host === req.headers.host
  } catch {}
  if (!sameOrigin) {
    json(res, 403, { error: 'Solicitud rechazada por seguridad.' })
    return false
  }
  return true
}

function decodeUploadedPath(pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    throw new Error('INVALID_PATH')
  }
  decoded = decoded.replaceAll('\\', '/')
  if (!decoded.startsWith('/uploaded/')) throw new Error('INVALID_PATH')
  const relative = decoded.slice('/uploaded/'.length)
  const parts = relative.split('/')
  if (!relative || parts.some((part) => !part || part === '.' || part === '..' || part.includes('\0') || part.includes(':'))) {
    throw new Error('INVALID_PATH')
  }
  return { relative, parts }
}

function contained(root, candidate) {
  const relative = path.relative(root, candidate)
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

function requestedStoragePath(storageRoot, pathname) {
  const decoded = decodeUploadedPath(pathname)
  const target = path.resolve(storageRoot, ...decoded.parts)
  if (!contained(storageRoot, target)) throw new Error('INVALID_PATH')
  return { ...decoded, target }
}

function canWrite(session) {
  return session.role === 'owner' || session.role === 'veterinarian'
}

async function serveFile(req, res, filePath, options = {}) {
  const fileStat = await stat(filePath)
  if (!fileStat.isFile()) throw Object.assign(new Error('NOT_FILE'), { code: 'ENOENT' })
  const type = mimeTypes.get(path.extname(filePath).toLowerCase()) || await imageMime(filePath) || 'application/octet-stream'
  const headers = {
    'Content-Type': type,
    'Content-Length': fileStat.size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': options.private ? 'private, no-cache' : options.noCache ? 'no-store' : 'public, max-age=31536000, immutable',
  }
  if (options.private && !type.startsWith('image/') && type !== 'application/pdf' && !type.startsWith('video/')) {
    headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(filePath))}`
  }
  res.writeHead(200, headers)
  if (req.method === 'HEAD') return res.end()
  const file = createReadStream(filePath, { highWaterMark: 128 * 1024 })
  try {
    await pipeline(file, res)
  } catch (error) {
    if (error.code === 'ERR_STREAM_PREMATURE_CLOSE' || error.code === 'ECONNRESET') return
    throw error
  }
}

async function handleSession(req, res, sessions) {
  const [token, issuedMonth] = (parseCookies(req)[cookieName] || '').split('.')
  if (req.method === 'GET') {
    const session = await sessions.find(token)
    if (!session || (session.hasFixedExpiry && !await sessions.removeFixedExpiry(token))) {
      return json(res, 200, { user: null, serverInstance })
    }
    const month = sessionCookieMonth()
    const headers = issuedMonth === month ? {} : { 'Set-Cookie': sessionCookie(req, token, month) }
    return json(res, 200, { user: { id: session.userId, email: session.email }, serverInstance }, headers)
  }
  if (!requireSameOrigin(req, res)) return
  if (req.method === 'DELETE') {
    await sessions.revoke(token)
    return json(res, 200, { ok: true }, { 'Set-Cookie': `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` })
  }
  return json(res, 405, { error: 'Método no permitido.' }, { Allow: 'GET, DELETE' })
}

async function handleUploaded(req, res, url, storageRoot, sessions) {
  const session = await sessions.find(sessionToken(req))
  if (!session) return json(res, 401, { error: 'Inicia sesión para acceder a los archivos locales.' })
  const { relative, target } = requestedStoragePath(storageRoot, url.pathname)
  if (req.method === 'GET' || req.method === 'HEAD') {
    const resolved = await realpath(target)
    if (!contained(storageRoot, resolved)) throw new Error('INVALID_PATH')
    return serveFile(req, res, resolved, { private: true })
  }
  if (!['PUT', 'DELETE'].includes(req.method)) return json(res, 405, { error: 'Método no permitido.' }, { Allow: 'GET, HEAD, PUT, DELETE' })
  if (!requireSameOrigin(req, res)) return
  if (!canWrite(session)) return json(res, 403, { error: 'Tu rol no permite modificar este archivo.' })

  if (req.method === 'DELETE') {
    return json(res, 409, { error: 'Los archivos físicos se conservan hasta confirmar la sincronización. Elimina su registro desde la ficha.' })
  }

  const extension = path.extname(target).toLowerCase()
  if (!allowedUploadExtensions.has(extension)) return json(res, 415, { error: 'Tipo de archivo no permitido.' })
  if (Number(req.headers['content-length'] || 0) > maxUploadBytes) return json(res, 413, { error: 'El archivo supera el límite configurado.' })
  await mkdir(path.dirname(target), { recursive: true })
  const resolvedParent = await realpath(path.dirname(target))
  if (!contained(storageRoot, resolvedParent)) throw new Error('INVALID_PATH')
  try {
    await access(target)
    return json(res, 409, { error: 'Ya existe un archivo con esa ruta.' })
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const temporary = path.join(resolvedParent, `.${path.basename(target)}.${randomBytes(8).toString('hex')}.tmp`)
  let received = 0
  try {
    await new Promise((resolve, reject) => {
      const output = createWriteStream(temporary, { flags: 'wx' })
      req.on('data', (chunk) => {
        received += chunk.length
        if (received > maxUploadBytes) {
          output.destroy(new Error('UPLOAD_TOO_LARGE'))
        }
      })
      req.on('error', reject)
      output.on('error', reject)
      output.on('finish', resolve)
      req.pipe(output)
    })
    await copyFile(temporary, target, constants.COPYFILE_EXCL)
    return json(res, 201, { ok: true, path: `uploaded/${relative}`, size: received })
  } finally {
    await unlink(temporary).catch(() => {})
  }
}

async function serveStatic(req, res, url) {
  if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Método no permitido.' })
  const pathname = decodeURIComponent(url.pathname)
  const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '')
  let target = path.resolve(distRoot, requested)
  if (!contained(distRoot, target)) return json(res, 400, { error: 'Ruta inválida.' })
  try {
    if (!(await stat(target)).isFile()) throw Object.assign(new Error('NOT_FILE'), { code: 'ENOENT' })
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    target = path.join(distRoot, 'index.html')
  }
  return serveFile(req, res, target, { noCache: target.endsWith('index.html') })
}

async function start() {
  if (!storageSetting) throw new Error('Falta AA_STORAGE_ROOT en .env.local.')
  if (production && !process.env.AA_DB_PASSWORD) throw new Error('Carga AA_DB_PASSWORD para abrir accion_animal_produ.')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('AA_PORT no es válido.')
  if (!Number.isFinite(maxUploadBytes) || maxUploadBytes < 1) throw new Error('AA_MAX_UPLOAD_BYTES no es válido.')
  await access(path.join(distRoot, 'index.html'), constants.R_OK)
  const buildRef = await readFile(path.join(distRoot, 'project-ref'), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (production ? buildRef !== productionRef : buildRef !== null) {
    throw new Error('La compilación no corresponde al entorno seleccionado.')
  }
  const storageRoot = await realpath(path.resolve(projectRoot, storageSetting))
  const localPool = createLocalPool()
  const sessions = createLocalSessions(localPool)
  if (localPool) {
    localPool.on('error', (error) => console.error('Conexión ociosa de PostgreSQL interrumpida:', error.code || error.message))
    try {
      const { rows } = await localPool.query(
        `SELECT current_user AS db_user, current_database() AS db_name,
          to_regclass('aa_local.pets') AS pets_table, to_regclass('aa_local.sessions') AS sessions_table,
          EXISTS (SELECT 1 FROM aa_local.profiles p JOIN aa_local.login_credentials c ON c.user_id = p.id
            WHERE p.role = 'owner' AND p.is_active) AS owner_ready`,
      )
      if (rows[0]?.db_user !== 'aa_local_app' || rows[0]?.db_name !== (production ? 'accion_animal_produ' : 'accion_animal_dev') || !rows[0]?.pets_table) {
        throw new Error('La conexión local no usa la cuenta limitada o falta el esquema aa_local.')
      }
      if (!rows[0].owner_ready) throw new Error('Prepara una credencial local del owner antes de iniciar el servidor.')
      if (!rows[0].sessions_table) {
        throw new Error('Aplica la migración local 010 para habilitar las sesiones persistentes.')
      }
    } catch (error) {
      await localPool.end()
      throw error
    }
  }
  const authenticate = createLocalAuth(localPool)

  if (localPool) {
    let pruning = false
    setInterval(async () => {
      if (pruning) return
      pruning = true
      try {
        await sessions.prune()
      } catch (error) {
        console.error('No se pudieron limpiar las sesiones vencidas:', error.code || error.message)
      } finally {
        pruning = false
      }
    }, 60 * 60 * 1000).unref()
  }

  const server = createServer(async (req, res) => {
    try {
      const rawPathname = (req.url || '/').split('?', 1)[0]
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
      if (url.pathname === '/api/live') {
        return json(res, 200, { ok: true, mode: 'local' })
      }
      if (url.pathname === '/api/health') {
        let database = 'not-configured'
        if (localPool) {
          try {
            await localPool.query('SELECT 1')
            database = 'available'
          } catch {
            database = 'unavailable'
          }
        }
        return json(res, database === 'unavailable' ? 503 : 200, {
          ok: database !== 'unavailable', storage: 'available', database, mode: 'local',
        })
      }
      if (url.pathname === '/api/local-session') return await handleSession(req, res, sessions)
      if (['/api/local-auth', '/api/local-auth/verify'].includes(url.pathname)) {
        if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido.' })
        if (!requireSameOrigin(req, res)) return
        const verifying = url.pathname.endsWith('/verify')
        const token = sessionToken(req)
        const active = verifying ? await sessions.find(token) : null
        if (verifying && !active) return json(res, 401, { error: 'Inicia sesión.' })
        const input = await readJsonBody(req)
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          throw new LocalApiError(400, 'Se requiere un formulario de acceso válido.')
        }
        if (verifying) input.email = active.email
        const user = await authenticate(input, req.socket.remoteAddress, active?.userId)
        if (verifying) {
          if (!await sessions.verify(token)) return json(res, 401, { error: 'Inicia sesión.' })
          return json(res, 200, { ok: true })
        }
        const id = await sessions.create(user, token)
        return json(res, 200, { user: { id: user.userId, email: user.email } }, {
          'Set-Cookie': sessionCookie(req, id),
        })
      }
      if (url.pathname.startsWith('/api/local/')) {
        return await handleLocalApi(req, res, url, localPool, () => sessions.find(sessionToken(req)), storageRoot)
      }
      if (rawPathname.startsWith('/uploaded/')) {
        return await handleUploaded(req, res, { ...url, pathname: rawPathname }, storageRoot, sessions)
      }
      return await serveStatic(req, res, url)
    } catch (error) {
      if (res.headersSent) {
        console.error('Error durante la transferencia de archivo:', error.code || error.message)
        res.destroy()
        return
      }
      if (error instanceof LocalApiError) return json(res, error.status, { error: error.message })
      if (error?.code === '42P01') return json(res, 503, { error: 'Falta aplicar la migración local 003 para habilitar el acceso sin internet.' })
      if (error?.code === 'ENOENT') return json(res, 404, { error: 'Archivo no encontrado.' })
      if (error?.message === 'INVALID_PATH') return json(res, 400, { error: 'Ruta inválida.' })
      if (error?.message === 'UPLOAD_TOO_LARGE') return json(res, 413, { error: 'El archivo supera el límite configurado.' })
      console.error(error)
      json(res, 500, { error: 'Error interno del servidor local.' })
    }
  })

  server.listen(port, host, () => {
    console.log(`Acción Animal disponible en http://${host}:${port}`)
    console.log('Almacenamiento local preparado.')
  })
}

await start()
