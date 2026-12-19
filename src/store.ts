import { useSyncExternalStore } from 'react'
import { LIBRARY_ID, planProgram, sessionDay } from './library'
import { getProgram, programs, setCustomPrograms } from './programs'
import { resetSetTiming } from './timer'
import type { AppState, Baseline, CustomPlan, DailyEntry, Day, LogField, Run, Session, SetEntry, Unit } from './types'

const STORAGE_KEY = 'workout-tracker:v1'

function defaultState(): AppState {
  return {
    version: 1,
    activeProgramId: programs[0].id,
    progress: {},
    sessions: [],
    baseline: {},
    daily: {},
    goals: { steps: 10000 },
    runs: [],
    customWorkouts: [],
    plans: [],
    settings: { unit: 'lb' },
  }
}

function isAppState(value: unknown): value is AppState {
  const v = value as AppState
  return !!v && v.version === 1 && Array.isArray(v.sessions) && typeof v.progress === 'object'
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (isAppState(parsed)) return { ...defaultState(), ...parsed }
    }
  } catch {
    // Corrupt storage falls through to a fresh state.
  }
  return defaultState()
}

let state = load()
const listeners = new Set<() => void>()

/** Your plans, rebuilt as programs whenever they or the workouts in them change. */
function syncPlans(prev: AppState | undefined, next: AppState) {
  if (prev && prev.plans === next.plans && prev.customWorkouts === next.customWorkouts) return
  setCustomPrograms(next.plans.map((p) => planProgram(p, next.customWorkouts)))
}
syncPlans(undefined, state)

function setState(next: AppState) {
  const prev = state
  state = next
  syncPlans(prev, next)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  listeners.forEach((l) => l())
}

function update(fn: (s: AppState) => AppState) {
  setState(fn(state))
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => state)
}

const emptySet = (): SetEntry => ({ weight: '', value: '', done: false })

function patchSession(id: string, fn: (s: Session) => Session) {
  update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === id ? fn(x) : x)) }))
}

/** Where you are in a program, kept inside it if a plan has since been shortened. */
export function getProgress(s: AppState, programId: string) {
  const at = s.progress[programId] ?? { week: 0, day: 0 }
  const weeks = getProgram(programId).weeks
  const week = Math.min(at.week, weeks.length - 1)
  const day = week === at.week ? Math.min(at.day, weeks[week].days.length - 1) : weeks[week].days.length - 1
  return { week, day }
}

const emptySets = (day: Day) =>
  Object.fromEntries(day.exercises.map((e, i) => [i, Array.from({ length: e.sets }, emptySet)]))

const activeSession = () => state.sessions.find((x) => x.id === state.activeSessionId && !x.finishedAt)

function begin(session: Session) {
  resetSetTiming()
  update((s) => ({
    ...s,
    // Starting a new workout replaces any unfinished one.
    sessions: [...s.sessions.filter((x) => x.finishedAt || x.id !== s.activeSessionId), session],
    activeSessionId: session.id,
  }))
  return session.id
}

export function nextPosition(programId: string, week: number, day: number) {
  const program = getProgram(programId)
  if (day + 1 < program.weeks[week].days.length) return { week, day: day + 1 }
  if (week + 1 < program.weeks.length) return { week: week + 1, day: 0 }
  return { week, day }
}

export const actions = {
  startSession(programId: string, week: number, day: number): string {
    const active = activeSession()
    if (active && active.programId === programId && active.week === week && active.day === day) {
      return active.id
    }
    const program = getProgram(programId)
    const workout = program.weeks[week].days[day]
    return begin({
      id: crypto.randomUUID(),
      programId,
      week,
      day,
      startedAt: Date.now(),
      sets: emptySets(workout),
      workout,
      programName: program.name,
    })
  },

  /** A library workout on its own, outside any plan. */
  startWorkout(workout: Day): string {
    const active = activeSession()
    if (active && active.programId === LIBRARY_ID && active.workout?.id === workout.id) return active.id
    return begin({
      id: crypto.randomUUID(),
      programId: LIBRARY_ID,
      week: 0,
      day: 0,
      startedAt: Date.now(),
      sets: emptySets(workout),
      workout,
    })
  },

  saveWorkout(workout: Day) {
    update((s) => ({
      ...s,
      customWorkouts: s.customWorkouts.some((w) => w.id === workout.id)
        ? s.customWorkouts.map((w) => (w.id === workout.id ? workout : w))
        : [workout, ...s.customWorkouts],
    }))
  },

  /** Also takes it out of any plan it was in. Workouts already logged keep their own copy. */
  deleteWorkout(id: string) {
    const drop = (slots: string[]) => slots.filter((x) => x !== id)
    update((s) => ({
      ...s,
      customWorkouts: s.customWorkouts.filter((w) => w.id !== id),
      plans: s.plans.map((p) => ({
        ...p,
        template: drop(p.template),
        overrides: Object.fromEntries(Object.entries(p.overrides).map(([w, slots]) => [w, drop(slots)])),
      })),
    }))
  },

  savePlan(plan: CustomPlan) {
    update((s) => ({
      ...s,
      plans: s.plans.some((p) => p.id === plan.id) ? s.plans.map((p) => (p.id === plan.id ? plan : p)) : [...s.plans, plan],
    }))
  },

  deletePlan(id: string) {
    update((s) => {
      const progress = { ...s.progress }
      delete progress[id]
      return {
        ...s,
        plans: s.plans.filter((p) => p.id !== id),
        progress,
        activeProgramId: s.activeProgramId === id ? programs[0].id : s.activeProgramId,
      }
    })
  },

  updateSet(sessionId: string, exIdx: number, setIdx: number, patch: Partial<SetEntry>) {
    patchSession(sessionId, (x) => ({
      ...x,
      sets: {
        ...x.sets,
        [exIdx]: x.sets[exIdx].map((set, i) => (i === setIdx ? { ...set, ...patch } : set)),
      },
    }))
  },

  addSet(sessionId: string, exIdx: number) {
    patchSession(sessionId, (x) => ({
      ...x,
      sets: { ...x.sets, [exIdx]: [...(x.sets[exIdx] ?? []), emptySet()] },
    }))
  },

  removeSet(sessionId: string, exIdx: number) {
    patchSession(sessionId, (x) => ({
      ...x,
      sets: { ...x.sets, [exIdx]: x.sets[exIdx].slice(0, -1) },
    }))
  },

  setNote(sessionId: string, note: string) {
    patchSession(sessionId, (x) => ({ ...x, note }))
  },

  setResult(sessionId: string, field: LogField, value: string) {
    patchSession(sessionId, (x) => ({ ...x, results: { ...x.results, [field]: value } }))
  },

  finishSession(sessionId: string) {
    update((s) => {
      const session = s.sessions.find((x) => x.id === sessionId)
      if (!session) return s
      const day = sessionDay(session)
      let baseline = s.baseline
      if (day?.kind === 'test') {
        const cal = Number(session.results?.cal)
        const rpm = Number(session.results?.rpm)
        baseline = {
          cal: cal > 0 ? cal : baseline.cal,
          rpm: rpm > 0 ? rpm : baseline.rpm,
          time: session.results?.time || baseline.time,
        }
      }
      return {
        ...s,
        baseline,
        sessions: s.sessions.map((x) => (x.id === sessionId ? { ...x, finishedAt: Date.now() } : x)),
        activeSessionId: undefined,
        progress:
          session.programId === LIBRARY_ID
            ? s.progress
            : { ...s.progress, [session.programId]: nextPosition(session.programId, session.week, session.day) },
      }
    })
  },

  /** Rest days and skipped optional sessions: record them as done and move on. */
  completeWithoutLogging(programId: string, week: number, day: number, skipped: boolean) {
    const now = Date.now()
    const session: Session = { id: crypto.randomUUID(), programId, week, day, startedAt: now, finishedAt: now, sets: {}, skipped }
    update((s) => ({
      ...s,
      sessions: [...s.sessions, session],
      progress: { ...s.progress, [programId]: nextPosition(programId, week, day) },
    }))
  },

  setBaseline(baseline: Baseline) {
    update((s) => ({ ...s, baseline }))
  },

  /** Pass `undefined` for a field to clear it. Days with nothing left are removed. */
  setDaily(date: string, patch: Partial<DailyEntry>) {
    update((s) => {
      const entry = { ...s.daily[date], ...patch }
      const daily = { ...s.daily }
      if (entry.weight === undefined && entry.steps === undefined) delete daily[date]
      else daily[date] = entry
      return { ...s, daily }
    })
  },

  saveRun(run: Omit<Run, 'id'> & { id?: string }) {
    const saved: Run = { ...run, id: run.id ?? crypto.randomUUID() }
    update((s) => ({ ...s, runs: [...s.runs.filter((r) => r.id !== saved.id), saved] }))
  },

  deleteRun(id: string) {
    update((s) => ({ ...s, runs: s.runs.filter((r) => r.id !== id) }))
  },

  setGoals(patch: Partial<AppState['goals']>) {
    update((s) => ({ ...s, goals: { ...s.goals, ...patch } }))
  },

  discardSession(sessionId: string) {
    update((s) => ({
      ...s,
      sessions: s.sessions.filter((x) => x.id !== sessionId),
      activeSessionId: s.activeSessionId === sessionId ? undefined : s.activeSessionId,
    }))
  },

  setProgress(programId: string, week: number, day: number) {
    update((s) => ({ ...s, progress: { ...s.progress, [programId]: { week, day } } }))
  },

  setActiveProgram(programId: string) {
    update((s) => ({ ...s, activeProgramId: programId }))
  },

  setUnit(unit: Unit) {
    update((s) => ({ ...s, settings: { ...s.settings, unit } }))
  },

  exportJson(): string {
    return JSON.stringify(state, null, 2)
  },

  importJson(json: string) {
    const parsed = JSON.parse(json)
    if (!isAppState(parsed)) throw new Error('That file is not a workout backup.')
    setState({ ...defaultState(), ...parsed })
  },

  resetAll() {
    setState(defaultState())
  },
}

export function finishedSessions(s: AppState): Session[] {
  return s.sessions.filter((x) => x.finishedAt).sort((a, b) => b.finishedAt! - a.finishedAt!)
}

export function isDayDone(s: AppState, programId: string, week: number, day: number): boolean {
  return s.sessions.some((x) => x.finishedAt && x.programId === programId && x.week === week && x.day === day)
}

/** Sets from the most recent finished session that included an exercise with this name. */
export function lastPerformance(s: AppState, exerciseName: string, excludeId?: string): SetEntry[] | undefined {
  for (const session of finishedSessions(s)) {
    if (session.id === excludeId) continue
    const day = sessionDay(session)
    if (!day) continue
    const idx = day.exercises.findIndex((e) => e.name === exerciseName)
    if (idx === -1) continue
    const done = (session.sets[idx] ?? []).filter((x) => x.done && (x.weight || x.value))
    if (done.length) return done
  }
  return undefined
}
