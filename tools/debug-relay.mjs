// A single Node process for IDE stepping. The inspector calls the same function.
import assert from 'node:assert/strict'
import { diagnose } from '../src/lab.ts'

const report = diagnose()
console.table(report.rows.map((row, i) => ({ handoff: i + 1, ...row })))
const { before, after, advantage } = report
console.log({ before, after, advantage })
assert.deepEqual([before, after, advantage], [24, 0, 35])
