import { useState } from 'react'
import { plural } from '../format'
import { findWorkout, kindName, libraryWorkouts, workoutSummary } from '../library'
import { actions, useAppState } from '../store'
import { REST_SLOT, type CustomPlan, type Day, type PlanSlot } from '../types'
import { Icon } from './Icon'
import { PageHeader } from './PageHeader'

const MAX_WEEKS = 52
const EVERY_WEEK = -1

/** The library, to tap workouts into a week. */
function WorkoutPicker({ custom, onPick, onClose }: { custom: Day[]; onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [added, setAdded] = useState<string | null>(null)
  const q = query.trim().toLowerCase()
  const list = libraryWorkouts(custom).filter(
    (w) => !q || [w.day.title, w.source, ...w.day.exercises.map((e) => e.name)].some((s) => s.toLowerCase().includes(q)),
  )

  return (
    <div className="picker">
      <div className="picker-head">
        <input className="search" type="search" placeholder="Find a workout" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn secondary small" onClick={onClose}>Done</button>
      </div>
      <div className="picker-list">
        {list.map((w) => (
          <button
            key={w.id}
            className={`picker-item ${added === w.id ? 'added' : ''}`}
            onClick={() => {
              onPick(w.id)
              setAdded(w.id)
            }}
          >
            <span className="day-row-text">
              <span>{w.day.title}</span>
              <span className="muted small">{w.source}{w.where ? ` · ${w.where}` : ''} · {workoutSummary(w.day)}</span>
            </span>
            <Icon name={added === w.id ? 'check' : 'plus'} size={18} />
          </button>
        ))}
        {!list.length && <p className="muted empty">No workouts match.</p>}
      </div>
    </div>
  )
}

export function PlanEditor({ plan, onDone }: { plan?: CustomPlan; onDone: (saved?: CustomPlan) => void }) {
  const state = useAppState()
  const [initial] = useState<CustomPlan>(
    () => plan ?? { id: `plan-${crypto.randomUUID()}`, name: '', summary: '', weeks: 4, template: [], overrides: {} },
  )
  const [draft, setDraft] = useState(initial)
  const [weeksText, setWeeksText] = useState(String(initial.weeks))
  const [editing, setEditing] = useState(EVERY_WEEK)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')

  const weeks = draft.weeks
  const changedWeeks = Object.keys(draft.overrides).map(Number).filter((w) => w < weeks).sort((a, b) => a - b)
  const slots = editing === EVERY_WEEK ? draft.template : draft.overrides[editing] ?? draft.template
  const changed = editing !== EVERY_WEEK && draft.overrides[editing] !== undefined

  const setSlots = (next: PlanSlot[]) =>
    setDraft((d) => (editing === EVERY_WEEK ? { ...d, template: next } : { ...d, overrides: { ...d.overrides, [editing]: next } }))

  const setWeeks = (text: string) => {
    setWeeksText(text)
    const n = Math.round(Number(text))
    if (n >= 1 && n <= MAX_WEEKS) {
      setDraft((d) => ({ ...d, weeks: n }))
      if (editing >= n) setEditing(EVERY_WEEK)
    }
  }

  const resetWeek = () =>
    setDraft((d) => {
      const overrides = { ...d.overrides }
      delete overrides[editing]
      return { ...d, overrides }
    })

  const leave = () => {
    if (JSON.stringify(draft) !== JSON.stringify(initial) && !confirm('Leave without saving this plan?')) return
    onDone()
  }

  const save = () => {
    const name = draft.name.trim()
    if (!name) return setError('Give the plan a name.')
    if (!draft.template.length) return setError('Add at least one workout to every week.')
    const overrides = Object.fromEntries(Object.entries(draft.overrides).filter(([w]) => Number(w) < weeks))
    const empty = Object.entries(overrides).find(([, s]) => !s.length)
    if (empty) return setError(`Week ${Number(empty[0]) + 1} has nothing in it. Add a workout or a rest day, or reset it.`)
    const saved: CustomPlan = { ...draft, name, summary: draft.summary?.trim() || undefined, overrides }
    actions.savePlan(saved)
    onDone(saved)
  }

  const remove = () => {
    if (!plan || !confirm(`Delete the plan "${plan.name}"? Workouts you already logged stay in your history.`)) return
    actions.deletePlan(plan.id)
    onDone()
  }

  const title = (slot: PlanSlot) => {
    if (slot === REST_SLOT) return { name: 'Rest day', meta: 'Recovery' }
    const day = findWorkout(state.customWorkouts, slot)
    return day ? { name: day.title, meta: `${kindName[day.kind]} · ${workoutSummary(day)}` } : { name: 'Missing workout', meta: '' }
  }

  const moveSlot = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= slots.length) return
    const next = [...slots]
    ;[next[i], next[j]] = [next[j], next[i]]
    setSlots(next)
  }

  return (
    <>
      <PageHeader
        leading={<button className="btn ghost small" onClick={leave}>‹ Plans</button>}
        eyebrow={plan ? 'Edit plan' : 'New plan'}
        title={draft.name.trim() || 'Untitled plan'}
      />

      <section className="card">
        <label>
          Name
          <input placeholder="e.g. Summer strength" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label>
          Description (optional)
          <textarea rows={2} placeholder="What it's for, how to run it" value={draft.summary ?? ''} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
        </label>
        <div className="weeks-field">
          <span>Weeks</span>
          <div className="date-stepper">
            <button className="icon-btn" aria-label="One week fewer" disabled={weeks <= 1} onClick={() => setWeeks(String(weeks - 1))}>−</button>
            <input inputMode="numeric" aria-label="Number of weeks" value={weeksText} onChange={(e) => setWeeks(e.target.value)} />
            <button className="icon-btn" aria-label="One week more" disabled={weeks >= MAX_WEEKS} onClick={() => setWeeks(String(weeks + 1))}>+</button>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="block-head">
          <h3>Schedule</h3>
          <select
            className="week-select"
            aria-label="Week to edit"
            value={editing}
            onChange={(e) => {
              setEditing(Number(e.target.value))
              setPicking(false)
            }}
          >
            <option value={EVERY_WEEK}>Every week</option>
            {Array.from({ length: weeks }, (_, w) => (
              <option key={w} value={w}>Week {w + 1}{draft.overrides[w] ? ' (changed)' : ''}</option>
            ))}
          </select>
        </div>
        <p className="muted small">
          {editing === EVERY_WEEK
            ? `Workouts in the order you'll do them. All ${plural(weeks, 'week')} start as this; pick a week above to change just that one.`
            : changed
              ? `Week ${editing + 1} is its own. Changes to every week no longer reach it.`
              : `Week ${editing + 1} matches every week. Change anything here and it becomes its own.`}
        </p>

        {slots.length === 0 && <p className="muted empty">Nothing yet. Add workouts from your library.</p>}
        <ol className="slot-list">
          {slots.map((slot, i) => {
            const t = title(slot)
            return (
              <li key={`${slot}-${i}`} className={`slot ${slot === REST_SLOT ? 'rest' : ''}`}>
                <span className="item-num">{i + 1}</span>
                <span className="day-row-text">
                  <span>{t.name}</span>
                  <span className="muted small">{t.meta}</span>
                </span>
                <div className="tools">
                  <button className="icon-btn" aria-label={`Move ${t.name} up`} disabled={i === 0} onClick={() => moveSlot(i, -1)}><Icon name="up" size={16} /></button>
                  <button className="icon-btn" aria-label={`Move ${t.name} down`} disabled={i === slots.length - 1} onClick={() => moveSlot(i, 1)}><Icon name="down" size={16} /></button>
                  <button className="icon-btn danger" aria-label={`Remove ${t.name}`} onClick={() => setSlots(slots.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
                </div>
              </li>
            )
          })}
        </ol>

        {picking ? (
          <WorkoutPicker custom={state.customWorkouts} onPick={(id) => setSlots([...slots, id])} onClose={() => setPicking(false)} />
        ) : (
          <div className="row">
            <button className="btn secondary" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Add workouts</button>
            <button className="btn ghost" onClick={() => setSlots([...slots, REST_SLOT])}>Add rest day</button>
          </div>
        )}
        {changed && <button className="link" onClick={resetWeek}>Make week {editing + 1} match every week again</button>}
      </section>

      {changedWeeks.length > 0 && editing === EVERY_WEEK && (
        <p className="muted small empty">Changed weeks: {changedWeeks.map((w) => w + 1).join(', ')}.</p>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row session-actions">
        <button className="btn" onClick={save}>{plan ? 'Save plan' : 'Create plan'}</button>
        <button className="btn ghost" onClick={leave}>Cancel</button>
      </div>
      {plan && (
        <button className="btn ghost danger" onClick={remove}><Icon name="trash" size={16} /> Delete plan</button>
      )}
    </>
  )
}
