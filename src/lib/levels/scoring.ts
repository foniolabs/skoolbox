/**
 * The one-to-one reading and maths level check, and the grouping built on it.
 *
 * The order of tasks follows the adaptive check used in Teaching at the Right
 * Level programmes: start in the middle, go up after a pass and down after a
 * miss, so most children finish in two or three tasks.
 *
 * Pure logic with no imports, so it can be tested on its own.
 */

export type LevelSubject = 'reading' | 'numeracy'
export type Level = 0 | 1 | 2 | 3 | 4

export const SUBJECT_LABELS: Record<LevelSubject, string> = {
  reading: 'Reading',
  numeracy: 'Maths',
}

export const LEVEL_NAMES: Record<LevelSubject, readonly [string, string, string, string, string]> = {
  reading: ['Beginner', 'Letters', 'Words', 'Paragraph', 'Story'],
  numeracy: ['Beginner', 'Numbers 1–9', 'Numbers 10–99', 'Subtraction', 'Division'],
}

/** The level reported as "has the foundational skill": paragraph reading, or subtraction. */
export const TARGET_LEVEL: Level = 3

export type StepId =
  | 'letters'
  | 'words'
  | 'paragraph'
  | 'story'
  | 'numbers1'
  | 'numbers2'
  | 'subtraction'
  | 'division'

type Outcome = { next: StepId } | { level: Level }

export interface Step {
  title: string
  /** What the teacher asks the child to do. */
  ask: string
  /** When the teacher should count the task, or one item, as correct. */
  rule: string
  /** Correct items needed to pass. Passages are judged as a whole, so 1. */
  needed: number
  pass: Outcome
  fail: Outcome
}

export const STEPS: Record<StepId, Step> = {
  paragraph: {
    title: 'Paragraph',
    ask: 'Please read this aloud.',
    rule: 'Pass: reads it as sentences, not word by word, with 3 mistakes or fewer.',
    needed: 1,
    pass: { next: 'story' },
    fail: { next: 'words' },
  },
  story: {
    title: 'Story',
    ask: 'Please read this story aloud.',
    rule: 'Pass: reads it smoothly with 3 mistakes or fewer.',
    needed: 1,
    pass: { level: 4 },
    fail: { level: 3 },
  },
  words: {
    title: 'Words',
    ask: 'Read each word.',
    rule: 'Mark a word correct only if the child reads the whole word. Pass: 4 of 5.',
    needed: 4,
    pass: { level: 2 },
    fail: { next: 'letters' },
  },
  letters: {
    title: 'Letters',
    ask: 'Say the name or sound of each letter.',
    rule: 'Pass: 4 of 5.',
    needed: 4,
    pass: { level: 1 },
    fail: { level: 0 },
  },
  subtraction: {
    title: 'Subtraction',
    ask: 'Work out each sum. You may write on paper.',
    rule: 'Mark correct only if the final answer is right. Pass: both.',
    needed: 2,
    pass: { next: 'division' },
    fail: { next: 'numbers2' },
  },
  division: {
    title: 'Division',
    ask: 'Work out this sum. You may write on paper.',
    rule: 'Pass: both the answer and the remainder are right.',
    needed: 1,
    pass: { level: 4 },
    fail: { level: 3 },
  },
  numbers2: {
    title: 'Numbers 10–99',
    ask: 'Say each number.',
    rule: 'Pass: 4 of 5.',
    needed: 4,
    pass: { level: 2 },
    fail: { next: 'numbers1' },
  },
  numbers1: {
    title: 'Numbers 1–9',
    ask: 'Say each number.',
    rule: 'Pass: 4 of 5.',
    needed: 4,
    pass: { level: 1 },
    fail: { level: 0 },
  },
}

export const FIRST_STEP: Record<LevelSubject, StepId> = {
  reading: 'paragraph',
  numeracy: 'subtraction',
}

export interface StepResult {
  step: StepId
  correct: number
  total: number
  passed: boolean
}

/**
 * Where the check stands after the tasks answered so far: either the next task
 * to show, or the child's level.
 */
export function checkState(
  subject: LevelSubject,
  results: StepResult[],
): { step: StepId; level?: undefined } | { step?: undefined; level: Level } {
  let step = FIRST_STEP[subject]
  for (const result of results) {
    if (result.step !== step) throw new Error(`Expected the ${step} task, got ${result.step}`)
    const outcome: Outcome = result.passed ? STEPS[step].pass : STEPS[step].fail
    if ('level' in outcome) return { level: outcome.level }
    step = outcome.next
  }
  return { step }
}

export function scoreStep(step: StepId, marks: boolean[]): StepResult {
  const correct = marks.filter(Boolean).length
  return { step, correct, total: marks.length, passed: correct >= STEPS[step].needed }
}

// ── Grouping ──────────────────────────────────────────

export interface CheckRecord {
  student_id: string
  subject: string
  level: number
  checked_at: string
}

export interface PupilLevels<C extends CheckRecord> {
  first: C
  latest: C
  checks: number
}

/** Each pupil's first and latest check in one subject. `checks` must be oldest first. */
export function levelsByPupil<C extends CheckRecord>(
  checks: C[],
  subject: LevelSubject,
): Map<string, PupilLevels<C>> {
  const pupils = new Map<string, PupilLevels<C>>()
  for (const check of checks) {
    if (check.subject !== subject) continue
    const seen = pupils.get(check.student_id)
    if (!seen) pupils.set(check.student_id, { first: check, latest: check, checks: 1 })
    else pupils.set(check.student_id, { first: seen.first, latest: check, checks: seen.checks + 1 })
  }
  return pupils
}

export interface ProgressSummary {
  /** Pupils checked at least twice. The figures below cover only them. */
  rechecked: number
  atTargetFirst: number
  atTargetLatest: number
  movedUp: number
  movedDown: number
}

export function summariseProgress<C extends CheckRecord>(pupils: PupilLevels<C>[]): ProgressSummary {
  const again = pupils.filter((p) => p.checks > 1)
  return {
    rechecked: again.length,
    atTargetFirst: again.filter((p) => p.first.level >= TARGET_LEVEL).length,
    atTargetLatest: again.filter((p) => p.latest.level >= TARGET_LEVEL).length,
    movedUp: again.filter((p) => p.latest.level > p.first.level).length,
    movedDown: again.filter((p) => p.latest.level < p.first.level).length,
  }
}
