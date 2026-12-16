import { existsSync, cpSync } from 'node:fs'

if (!existsSync('public/bert/index.json')) {
  if (existsSync('dist/bert/index.json')) cpSync('dist/bert', 'public/bert', { recursive: true })
  else {
    console.error('Run npm run prepare:bert first. See README.md for setup.')
    process.exit(1)
  }
}

// A portable copy stores the prepared checkpoint once, under dist/model.
if (!existsSync('public/model/index.json')) {
  if (existsSync('dist/model/index.json')) cpSync('dist/model', 'public/model', { recursive: true })
  else {
    console.error('No local checkpoint found. Run npm run prepare:model once, then retry.')
    process.exit(1)
  }
}
