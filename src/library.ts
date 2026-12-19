import { blockDuration, dayLabel, plural, weekLabel } from './format'
import { findProgram, programs } from './programs'
import { REST_SLOT, type CustomPlan, type Day, type DayKind, type PlanSlot, type Program, type Session } from './types'

/** The program id of a workout started on its own from the library. */
export const LIBRARY_ID = 'library'

export interface LibraryWorkout {
  id: string
  day: Day
  /** The program it comes from, or "My workouts". */
  source: string
  /** Where in that program, e.g. "Week 1 · Day 2". */
  where?: string
  custom: boolean
}

export const kindName: Record<DayKind, string> = {
  strength: 'Strength',
  circuit: 'Circuit',
  cardio: 'Intervals',
  test: 'Test',
  rest: 'Rest',
}

/** What a workout involves, in a few words. */
export function workoutSummary(day: Day): string {
  if (day.kind === 'rest') return 'Recovery'
  if (day.kind === 'strength') return plural(day.exercises.length, 'exercise')
  if (day.kind === 'circuit') return `${day.exercises[0]?.sets ?? 0} rounds · ${plural(day.exercises.length, 'exercise')}`
  const secs = (day.blocks ?? []).reduce((sum, b) => sum + blockDuration(b), 0)
  return secs ? `${Math.round(secs / 60)} min on the clock` : plural(day.blocks?.length ?? 0, 'part')
}

/** A workout's content without its ids and labels, so repeats of one workout across weeks read as one. */
function signature(d: Day): string {
  return JSON.stringify([d.title, d.kind, d.exercises.map(({ id: _id, ...e }) => e), d.blocks, d.roundRest, d.goal, d.log, d.rpe])
}

let builtIn: LibraryWorkout[] | undefined

/** Every workout in the built-in programs, each once however many weeks repeat it. */
export function builtInWorkouts(): LibraryWorkout[] {
  if (builtIn) return builtIn
  const found = new Map<string, LibraryWorkout & { weeks: string[]; dayName: string }>()
  for (const program of programs) {
    program.weeks.forEach((week, wi) => {
      week.days.forEach((day, di) => {
        if (day.kind === 'rest') return
        const key = `${program.id}|${signature(day)}`
        const seen = found.get(key)
        if (seen) seen.weeks.push(weekLabel(week, wi))
        else found.set(key, { id: day.id, day, source: program.name, custom: false, weeks: [weekLabel(week, wi)], dayName: dayLabel(day, di) })
      })
    })
  }
  builtIn = [...found.values()].map(({ weeks, dayName, ...w }) => ({
    ...w,
    where: `${weeks[0]} · ${dayName}${weeks.length > 1 ? ` · also ${plural(weeks.length - 1, 'later week')}` : ''}`,
  }))
  return builtIn
}

export function libraryWorkouts(custom: Day[]): LibraryWorkout[] {
  return [...custom.map((day) => ({ id: day.id, day, source: 'My workouts', custom: true })), ...builtInWorkouts()]
}

export function findWorkout(custom: Day[], id: string): Day | undefined {
  const mine = custom.find((d) => d.id === id)
  if (mine) return mine
  for (const program of programs) {
    for (const week of program.weeks) {
      const day = week.days.find((d) => d.id === id)
      if (day) return day
    }
  }
  return undefined
}

export const slotsForWeek = (plan: CustomPlan, week: number): PlanSlot[] => plan.overrides[week] ?? plan.template

const restDay = (id: string): Day => ({ id, title: 'Rest day', kind: 'rest', exercises: [] })

/** A plan as a program: its workouts copied into each week, in order. */
export function planProgram(plan: CustomPlan, custom: Day[]): Program {
  const weeks = Array.from({ length: plan.weeks }, (_, w) => {
    const sources = slotsForWeek(plan, w)
      .map((slot) => (slot === REST_SLOT ? REST_SLOT : findWorkout(custom, slot)))
      .filter((d): d is Day | typeof REST_SLOT => d !== undefined)
    const days = sources.map((src, d) => {
      const id = `${plan.id}-w${w + 1}-d${d + 1}`
      return src === REST_SLOT ? restDay(id) : { ...src, id, label: undefined }
    })
    return { days: days.length ? days : [restDay(`${plan.id}-w${w + 1}-d1`)] }
  })
  const usesBaseline = weeks.some((w) =>
    w.days.some((d) => d.blocks?.some((b) => b.lines.some((l) => /\{(pace|cal)/.test(l)))),
  )
  return { id: plan.id, name: plan.name, summary: plan.summary ?? '', guidelines: [], glossary: [], weeks, usesBaseline }
}

/** The workout a session was for: its own copy, or for sessions from before copies were kept, the program's. */
export function sessionDay(session: Session): Day | undefined {
  return session.workout ?? findProgram(session.programId)?.weeks[session.week]?.days[session.day]
}

export function sessionProgramName(session: Session): string {
  if (session.programId === LIBRARY_ID) return 'Library'
  return findProgram(session.programId)?.name ?? session.programName ?? 'A deleted plan'
}

/** Where a session came from, e.g. "Kettlebell Shred · Week 2 · Day 1". */
export function sessionSource(session: Session): string {
  if (session.programId === LIBRARY_ID) return 'From the library'
  const week = findProgram(session.programId)?.weeks[session.week]
  const day = sessionDay(session)
  return [
    sessionProgramName(session),
    week ? weekLabel(week, session.week) : `Week ${session.week + 1}`,
    day ? dayLabel(day, session.day) : `Day ${session.day + 1}`,
  ].join(' · ')
}
