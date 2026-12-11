// Usage: npm run evaluate -- [seed] [transactions]
import { evaluate } from '../src/sim/evaluate.js'

const seed = Number(process.argv[2] ?? 2026)
const n = Number(process.argv[3] ?? 50_000)
console.log(JSON.stringify(evaluate(seed, n), null, 2))
