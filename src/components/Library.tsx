import { useState } from 'react'
import { plural } from '../format'
import { LIBRARY_ID, kindName, libraryWorkouts, workoutSummary, type LibraryWorkout } from '../library'
import { actions, useAppState } from '../store'
import type { Day } from '../types'
import { DayContent } from './DayContent'
import { Icon } from './Icon'

/** Workouts shown per program until you ask for the rest. */
const GROUP_PREVIEW = 5

type Filter = 'all' | 'mine' | 'strength' | 'circuit' | 'cardio'

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'Mine' },
  { id: 'strength', label: 'Strength' },
  { id: 'circuit', label: 'Circuits' },
  { id: 'cardio', label: 'Intervals' },
]

function matches(w: LibraryWorkout, filter: Filter, query: string): boolean {
  if (filter === 'mine' && !w.custom) return false
  if (filter === 'strength' && w.day.kind !== 'strength') return false
  if (filter === 'circuit' && w.day.kind !== 'circuit') return false
  if (filter === 'cardio' && w.day.kind !== 'cardio' && w.day.kind !== 'test') return false
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [w.day.title, w.source, ...w.day.exercises.map((e) => e.name)].some((s) => s.toLowerCase().includes(q))
}

/** Groups in the order they first appear, yours first. */
function bySource(list: LibraryWorkout[]): [string, LibraryWorkout[]][] {
  const groups = new Map<string, LibraryWorkout[]>()
  for (const w of list) groups.set(w.source, [...(groups.get(w.source) ?? []), w])
  return [...groups]
}

export function Library({
  onOpenSession,
  onEdit,
}: {
  onOpenSession: () => void
  /** Opens the workout builder: with a workout of yours to change it, with `copy` to start from one. */
  onEdit: (workout?: Day, copy?: boolean) => void
}) {
  const state = useAppState()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['My workouts'])
  const all = libraryWorkouts(state.customWorkouts)
  const shown = all.filter((w) => matches(w, filter, query))
  const active = state.sessions.find((s) => s.id === state.activeSessionId && !s.finishedAt)

  const start = (day: Day) => {
    const here = active?.programId === LIBRARY_ID && active.workout?.id === day.id
    if (active && !here && !confirm('You have an unfinished workout. Discard it and start this one?')) return
    actions.startWorkout(day)
    onOpenSession()
  }

  const remove = (day: Day) => {
    const plans = state.plans.filter((p) => [p.template, ...Object.values(p.overrides)].some((slots) => slots.includes(day.id)))
    const note = plans.length ? ` It will also come out of ${plans.map((p) => p.name).join(', ')}.` : ''
    if (!confirm(`Delete "${day.title}"?${note} Workouts you already logged stay in your history.`)) return
    actions.deleteWorkout(day.id)
  }

  return (
    <>
      <button className="btn" onClick={() => onEdit()}>
        <Icon name="plus" size={18} /> New workout
      </button>

      <div className="filter-chips" role="radiogroup" aria-label="Show">
        {filters.map((f) => (
          <button key={f.id} role="radio" aria-checked={filter === f.id} className={filter === f.id ? 'active' : ''} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <input className="search" type="search" placeholder="Find a workout or exercise" value={query} onChange={(e) => setQuery(e.target.value)} />

      {filter === 'mine' && !state.customWorkouts.length && (
        <p className="muted empty">Workouts you make or copy show up here. Tap New workout, or open any workout below and copy it to change it.</p>
      )}
      {!shown.length && (filter !== 'mine' || state.customWorkouts.length > 0) && <p className="muted empty">No workouts match.</p>}

      {bySource(shown).map(([source, list]) => {
        const showAll = list.length <= GROUP_PREVIEW || query.trim() !== '' || expandedGroups.includes(source)
        return (
          <section key={source} className="week">
            <h3 className="week-title">{source} · {list.length}</h3>
            {(showAll ? list : list.slice(0, GROUP_PREVIEW)).map((w) => {
              const expanded = open === w.id
              const cardio = w.day.kind === 'cardio' || w.day.kind === 'test'
              const here = active?.programId === LIBRARY_ID && active.workout?.id === w.id
              return (
                <div key={w.id} className="day-row">
                  <button className="day-row-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : w.id)}>
                    <span className={`kind-icon ${w.day.kind}`}><Icon name={cardio ? 'timer' : 'dumbbell'} size={16} /></span>
                    <span className="day-row-text">
                      <span>{w.day.title}</span>
                      <span className="muted small">
                        {kindName[w.day.kind]} · {workoutSummary(w.day)}
                        {w.where && <> · {w.where}</>}
                      </span>
                    </span>
                    <Icon name="chevron" size={18} className={`chevron ${expanded ? 'open' : ''}`} />
                  </button>
                  {expanded && (
                    <div className="day-row-body">
                      <DayContent day={w.day} baseline={state.baseline} />
                      <div className="row">
                        <button className="btn" onClick={() => start(w.day)}>
                          {here ? 'Resume workout' : 'Start workout'}
                        </button>
                        {w.custom ? (
                          <>
                            <button className="btn secondary" onClick={() => onEdit(w.day)}><Icon name="edit" size={16} /> Edit</button>
                            <button className="btn ghost danger" onClick={() => remove(w.day)} aria-label={`Delete ${w.day.title}`}>
                              <Icon name="trash" size={16} />
                            </button>
                          </>
                        ) : (
                          <button className="btn secondary" onClick={() => onEdit(w.day, true)}><Icon name="copy" size={16} /> Copy and edit</button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
            {!showAll && (
              <button className="btn ghost small show-all" onClick={() => setExpandedGroups([...expandedGroups, source])}>
                Show all {list.length}
              </button>
            )}
          </section>
        )
      })}
      {shown.length > 0 && <p className="muted small empty">{plural(all.length, 'workout')} in the library.</p>}
    </>
  )
}
