import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import express, { type Router } from 'express'

// Vite puts a hash of the content in these names, so a name never changes meaning.
const ASSETS = 'assets'
const KEEP = 'public, max-age=31536000, immutable'

/**
 * Serves a built web app. Scripts and styles are compressed once, at startup,
 * because each new visitor downloads them from the seller's own connection.
 */
export function webFiles(folder: string): Router {
  const router = express.Router()
  const assets = resolve(folder, ASSETS)
  const names = existsSync(assets) ? readdirSync(assets).filter((name) => /\.(js|css)$/.test(name)) : []
  const compressed = new Map(names.map((name) => [name, gzipSync(readFileSync(join(assets, name)))]))

  router.get(`/${ASSETS}/:name`, (request, response, next) => {
    const body = compressed.get(request.params.name)
    if (!body) return next()
    response.vary('Accept-Encoding')
    if (!request.acceptsEncodings('gzip')) return next()
    response.set({ 'Content-Encoding': 'gzip', 'Cache-Control': KEEP })
    response.type(request.params.name).send(body)
  })
  router.use(
    express.static(folder, {
      setHeaders: (response, path) => {
        if (path.startsWith(assets + sep)) response.setHeader('Cache-Control', KEEP)
      },
    }),
  )
  return router
}
