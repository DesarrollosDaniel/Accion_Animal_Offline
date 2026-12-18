import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

function runProductionSync(batchSize) {
  return spawnSync(process.execPath, ['scripts/sync-production.mjs', '--once'], {
    cwd: new URL('..', import.meta.url), encoding: 'utf8',
    env: {
      ...process.env, AA_MODE: 'production', AA_DB_NAME: 'accion_animal_produ', AA_STORAGE_ROOT: 'uploaded',
      VITE_SUPABASE_URL: 'https://hvfubwyzarikudisbwfy.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'ficticia',
      AA_DB_PASSWORD: 'ficticia', AA_PROD_WORKER_PASSWORD: 'ficticia', AA_PROD_DB_HOST: 'otro.example.com',
      AA_SYNC_BATCH_SIZE: batchSize,
    },
  })
}

test('la sincronización de producción rechaza un host ajeno con un lote válido', () => {
  const result = runProductionSync('200')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /host de Session pooler/)
})

test('la sincronización de producción rechaza tamaños de lote inválidos antes de conectarse', () => {
  for (const batchSize of ['0', '1.5', '501', '']) {
    const result = runProductionSync(batchSize)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /AA_SYNC_BATCH_SIZE debe ser un entero entre 1 y 500/)
  }
})
