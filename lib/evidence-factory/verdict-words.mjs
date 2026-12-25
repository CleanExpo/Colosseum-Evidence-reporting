// Evidence factory (UNI-3607): verdict words no atom or engine output may use. This file is .mjs for the same
// reason as lib/wording-guard.mjs: the copy scan reads .ts, .tsx and .md, and must not read these patterns as copy.
// Whole words only, so "clearly" or "safety" are not caught by accident.
export const VERDICT_WORDS = /\b(pass(?:es|ed|ing)?|fail(?:s|ed|ing|ure)?|clear(?:s|ed|ance)?|safe|compliant|compliance|approved?|certified)\b/i
