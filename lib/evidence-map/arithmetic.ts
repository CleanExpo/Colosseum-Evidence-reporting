// Evidence map (UNI-3607): works out a sum written as text, so a wrong total cannot stand.
// Numbers, + - * / and brackets only. Nothing is ever executed as code.
import type { Sum } from './types'

/** The value, or null when the text is not a plain sum. */
export function calculate(expression: string): number | null {
  const tokens = expression.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:\.\d+)?|[-+*/()]|\S/g) ?? []
  let i = 0
  const factor = (): number => {
    const t = tokens[i++]
    if (t === '-') return -factor()
    if (t === '(') {
      const v = sum()
      if (tokens[i++] !== ')') throw new Error('unclosed bracket')
      return v
    }
    if (t === undefined || !/^\d/.test(t)) throw new Error('not a number')
    return Number(t)
  }
  const product = (): number => {
    let v = factor()
    while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * factor() : v / factor()
    return v
  }
  const sum = (): number => {
    let v = product()
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product()
    return v
  }
  try {
    const v = sum()
    return i === tokens.length && Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

/** Exact unless the working says it was rounded. Null when the text is not a plain sum. */
export const sumIsRight = ({ expression, equals, roundedTo }: Sum): boolean | null => {
  const v = calculate(expression)
  return v === null ? null : Math.abs(v - equals) <= (roundedTo === undefined ? 0 : 0.5 / 10 ** roundedTo) + 1e-6
}
