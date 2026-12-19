import { useState, type ReactNode } from 'react'
import { blockDuration, formatClock, parseClock } from '../format'
import { inferMeasure, parseRestSeconds } from '../programs/build'
import { actions } from '../store'
import type { Block, Day, Exercise, LogField, SegmentKind } from '../types'
import { Icon } from './Icon'
import { PageHeader } from './PageHeader'

type Kind = 'strength' | 'circuit' | 'cardio'

interface ExRow {
  key: string
  name: string
  sets: string
  target: string
  rest: string
  rpe: string
  notes: string
  group?: string
}

interface SegRow {
  key: string
  kind: SegmentKind
  time: string
  label: string
}

interface BlockRow {
  key: string
  title: string
  rounds: string
  restAfter: string
  lines: string
  segments: SegRow[]
}

interface Draft {
  title: string
  kind: Kind
  goal: string
  rounds: string
  roundRest: string
  rpe: string
  video?: string
  exercises: ExRow[]
  blocks: BlockRow[]
  log: LogField[]
}

const key = () => crypto.randomUUID()
const newExercise = (): ExRow => ({ key: key(), name: '', sets: '3', target: '10', rest: '60', rpe: '', notes: '' })
const newSegment = (kind: SegmentKind = 'work'): SegRow => ({ key: key(), kind, time: kind === 'rest' ? '0:30' : '1:00', label: '' })
const newBlock = (n: number): BlockRow => ({
  key: key(),
  title: `Part ${n}`,
  rounds: '4',
  restAfter: '',
  lines: '',
  segments: [newSegment('work'), newSegment('rest')],
})

const kinds: { id: Kind; label: string }[] = [
  { id: 'strength', label: 'Strength' },
  { id: 'circuit', label: 'Circuit' },
  { id: 'cardio', label: 'Intervals' },
]

const logFields: { id: LogField; label: string }[] = [
  { id: 'cal', label: 'Calories' },
  { id: 'rpm', label: 'Avg RPM' },
  { id: 'time', label: 'Time' },
]

const segKinds: { id: SegmentKind; label: string }[] = [
  { id: 'work', label: 'Work' },
  { id: 'easy', label: 'Easy' },
  { id: 'rest', label: 'Rest' },
]

function fromDay(day?: Day): Draft {
  if (!day) {
    return { title: '', kind: 'strength', goal: '', rounds: '3', roundRest: '60', rpe: '', exercises: [newExercise()], blocks: [newBlock(1)], log: [] }
  }
  const kind: Kind = day.kind === 'circuit' ? 'circuit' : day.kind === 'strength' ? 'strength' : 'cardio'
  return {
    title: day.title,
    kind,
    goal: day.goal ?? '',
    rounds: String(day.exercises[0]?.sets ?? 3),
    roundRest: day.roundRest ?? '',
    rpe: day.rpe ?? '',
    video: day.video,
    exercises: day.exercises.length
      ? day.exercises.map((e) => ({
          key: key(),
          name: e.name,
          sets: String(e.sets),
          target: e.target,
          rest: e.rest ?? '',
          rpe: e.rpe ?? '',
          notes: e.notes ?? '',
          group: e.group,
        }))
      : [newExercise()],
    blocks: day.blocks?.length
      ? day.blocks.map((b) => ({
          key: key(),
          title: b.title,
          rounds: String(b.rounds ?? 1),
          restAfter: b.restAfter ? formatClock(b.restAfter) : '',
          lines: b.lines.join('\n'),
          segments: (b.segments ?? []).map((s) => ({ key: key(), kind: s.kind, time: formatClock(s.seconds), label: s.label })),
        }))
      : [newBlock(1)],
    log: day.log ?? [],
  }
}

const count = (text: string, min = 1) => {
  const n = Math.round(Number(text))
  return Number.isFinite(n) && n >= min ? n : undefined
}

const kindWord: Record<SegmentKind, string> = { work: 'Work', easy: 'Easy', rest: 'Rest' }

/** The draft as a workout, or what is missing from it. */
function toDay(d: Draft, id: string): Day | string {
  const title = d.title.trim()
  if (!title) return 'Give the workout a name.'
  const base = { id, title, kind: d.kind, goal: d.goal.trim() || undefined, video: d.video }

  if (d.kind === 'cardio') {
    const blocks: Block[] = []
    for (const [i, b] of d.blocks.entries()) {
      const name = b.title.trim() || `Part ${i + 1}`
      const segments = []
      for (const s of b.segments) {
        const seconds = parseClock(s.time)
        if (!seconds) return `${name}: enter each interval's time like 0:45 or 45.`
        segments.push({ seconds, kind: s.kind, label: s.label.trim() || kindWord[s.kind] })
      }
      const lines = b.lines.split('\n').map((l) => l.trim()).filter(Boolean)
      if (!segments.length && !lines.length) return `${name}: add an interval or some instructions.`
      const rounds = count(b.rounds) ?? 1
      const restAfter = b.restAfter.trim() ? parseClock(b.restAfter) : undefined
      if (b.restAfter.trim() && !restAfter) return `${name}: enter the rest after it like 2:00.`
      blocks.push({
        title: name,
        lines: lines.length ? lines : segments.map((s) => `${formatClock(s.seconds)} ${s.label}`),
        ...(segments.length && { rounds, segments, restAfter }),
      })
    }
    if (!blocks.length) return 'Add at least one part.'
    return { ...base, exercises: [], blocks, log: d.log.length ? d.log : undefined }
  }

  const rows = d.exercises.filter((e) => e.name.trim())
  if (!rows.length) return 'Add at least one exercise.'
  const rounds = d.kind === 'circuit' ? count(d.rounds) : undefined
  if (d.kind === 'circuit' && !rounds) return 'Enter how many rounds.'
  const exercises: Exercise[] = []
  for (const [i, e] of rows.entries()) {
    const sets = rounds ?? count(e.sets)
    if (!sets) return `${e.name.trim()}: enter how many sets.`
    const target = e.target.trim() || '10'
    const rest = d.kind === 'strength' ? e.rest.trim() || undefined : undefined
    exercises.push({
      id: `${id}-e${i + 1}`,
      name: e.name.trim(),
      sets,
      target,
      measure: inferMeasure(target),
      rest,
      restSec: parseRestSeconds(rest),
      rpe: e.rpe.trim() || undefined,
      notes: e.notes.trim() || undefined,
      group: e.group,
    })
  }
  return {
    ...base,
    exercises,
    ...(d.kind === 'circuit' && {
      roundRest: d.roundRest.trim() || undefined,
      roundRestSec: parseRestSeconds(d.roundRest.trim()),
      rpe: d.rpe.trim() || undefined,
    }),
  }
}

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

function Tools({ onUp, onDown, onRemove, label }: { onUp?: () => void; onDown?: () => void; onRemove?: () => void; label: string }) {
  return (
    <div className="tools">
      <button className="icon-btn" onClick={onUp} disabled={!onUp} aria-label={`Move ${label} up`}><Icon name="up" size={16} /></button>
      <button className="icon-btn" onClick={onDown} disabled={!onDown} aria-label={`Move ${label} down`}><Icon name="down" size={16} /></button>
      <button className="icon-btn danger" onClick={onRemove} disabled={!onRemove} aria-label={`Remove ${label}`}><Icon name="trash" size={16} /></button>
    </div>
  )
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? 'wide' : undefined}>{label}{children}</label>
}

/**
 * Makes or changes a workout of your own. `workout` is yours to edit, or with `copy`, a workout to start
 * a new one from.
 */
export function WorkoutEditor({ workout, copy, onDone }: { workout?: Day; copy?: boolean; onDone: (saved?: Day) => void }) {
  const [initial] = useState(() => fromDay(workout))
  const [d, setD] = useState<Draft>(initial)
  const [error, setError] = useState('')
  const editing = workout && !copy
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }))
  const setEx = (i: number, patch: Partial<ExRow>) => set({ exercises: d.exercises.map((e, j) => (j === i ? { ...e, ...patch } : e)) })
  const setBlock = (i: number, patch: Partial<BlockRow>) => set({ blocks: d.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) })
  const setSeg = (bi: number, si: number, patch: Partial<SegRow>) =>
    setBlock(bi, { segments: d.blocks[bi].segments.map((s, j) => (j === si ? { ...s, ...patch } : s)) })

  const leave = () => {
    if (JSON.stringify(d) !== JSON.stringify(initial) && !confirm('Leave without saving this workout?')) return
    onDone()
  }

  const save = () => {
    const result = toDay(d, editing ? workout.id : `w-${crypto.randomUUID()}`)
    if (typeof result === 'string') {
      setError(result)
      return
    }
    actions.saveWorkout(result)
    onDone(result)
  }

  const circuit = d.kind === 'circuit'

  return (
    <>
      <PageHeader
        leading={<button className="btn ghost small" onClick={leave}>‹ Library</button>}
        eyebrow={editing ? 'Edit workout' : copy ? 'Copy of a workout' : 'New workout'}
        title={d.title.trim() || 'Untitled workout'}
      />

      <section className="card">
        <Field label="Name">
          <input placeholder="e.g. Upper body A" value={d.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <div className="segmented" role="radiogroup" aria-label="Type of workout">
          {kinds.map((k) => (
            <button key={k.id} role="radio" aria-checked={d.kind === k.id} className={d.kind === k.id ? 'active' : ''} onClick={() => set({ kind: k.id })}>
              {k.label}
            </button>
          ))}
        </div>
        <p className="muted small">
          {d.kind === 'strength' && 'Exercises with sets, reps and rest. You log the weight and reps of each set.'}
          {circuit && 'Exercises done back to back for a number of rounds, resting only after each round.'}
          {d.kind === 'cardio' && 'Timed work, easy and rest intervals that run in the full-screen interval timer.'}
        </p>
        <Field label="Notes (optional)">
          <textarea rows={2} placeholder="Goal, warm-up, equipment…" value={d.goal} onChange={(e) => set({ goal: e.target.value })} />
        </Field>
      </section>

      {circuit && (
        <section className="card">
          <h3>Rounds</h3>
          <div className="field-grid">
            <Field label="Rounds"><input inputMode="numeric" value={d.rounds} onChange={(e) => set({ rounds: e.target.value })} /></Field>
            <Field label="Rest after each (sec)"><input inputMode="numeric" value={d.roundRest} onChange={(e) => set({ roundRest: e.target.value })} /></Field>
            <Field label="Effort (RPE)"><input placeholder="e.g. 7-8" value={d.rpe} onChange={(e) => set({ rpe: e.target.value })} /></Field>
          </div>
        </section>
      )}

      {d.kind !== 'cardio' && (
        <>
          {d.exercises.map((e, i) => (
            <section key={e.key} className="card editor-item">
              <div className="item-head">
                <span className="item-num">{e.group ?? i + 1}</span>
                <input
                  className="item-name"
                  placeholder="Exercise name"
                  aria-label={`Exercise ${i + 1} name`}
                  value={e.name}
                  onChange={(ev) => setEx(i, { name: ev.target.value })}
                />
              </div>
              <div className="field-grid">
                {!circuit && <Field label="Sets"><input inputMode="numeric" value={e.sets} onChange={(ev) => setEx(i, { sets: ev.target.value })} /></Field>}
                <Field label="Reps or time"><input placeholder="8-10, 45 sec" value={e.target} onChange={(ev) => setEx(i, { target: ev.target.value })} /></Field>
                {!circuit && <Field label="Rest (sec)"><input placeholder="60" value={e.rest} onChange={(ev) => setEx(i, { rest: ev.target.value })} /></Field>}
                {!circuit && <Field label="RPE"><input placeholder="7-8" value={e.rpe} onChange={(ev) => setEx(i, { rpe: ev.target.value })} /></Field>}
              </div>
              <Field label="Cues (optional)">
                <input placeholder="How to do it" value={e.notes} onChange={(ev) => setEx(i, { notes: ev.target.value })} />
              </Field>
              <Tools
                label={e.name || `exercise ${i + 1}`}
                onUp={i > 0 ? () => set({ exercises: move(d.exercises, i, -1) }) : undefined}
                onDown={i < d.exercises.length - 1 ? () => set({ exercises: move(d.exercises, i, 1) }) : undefined}
                onRemove={d.exercises.length > 1 ? () => set({ exercises: d.exercises.filter((_, j) => j !== i) }) : undefined}
              />
            </section>
          ))}
          <button className="btn secondary" onClick={() => set({ exercises: [...d.exercises, newExercise()] })}>
            <Icon name="plus" size={18} /> Add exercise
          </button>
        </>
      )}

      {d.kind === 'cardio' && (
        <>
          {d.blocks.map((b, bi) => {
            const seconds = b.segments.reduce((n, s) => n + (parseClock(s.time) ?? 0), 0)
            const total = blockDuration({ title: '', lines: [], rounds: count(b.rounds) ?? 1, segments: [{ seconds, label: '', kind: 'work' }], restAfter: parseClock(b.restAfter) })
            return (
              <section key={b.key} className="card editor-item">
                <div className="item-head">
                  <span className="item-num">{bi + 1}</span>
                  <input className="item-name" aria-label={`Part ${bi + 1} name`} value={b.title} onChange={(e) => setBlock(bi, { title: e.target.value })} />
                  {seconds > 0 && <span className="muted small nowrap">{formatClock(total)}</span>}
                </div>
                <div className="field-grid">
                  <Field label="Rounds"><input inputMode="numeric" value={b.rounds} onChange={(e) => setBlock(bi, { rounds: e.target.value })} /></Field>
                  <Field label="Rest after (m:ss)"><input placeholder="2:00" value={b.restAfter} onChange={(e) => setBlock(bi, { restAfter: e.target.value })} /></Field>
                </div>
                <div className="seg-list">
                  <span className="seg-caption">Each round</span>
                  {b.segments.map((s, si) => (
                    <div key={s.key} className={`seg-row ${s.kind}`}>
                      <select aria-label="Interval type" value={s.kind} onChange={(e) => setSeg(bi, si, { kind: e.target.value as SegmentKind })}>
                        {segKinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                      </select>
                      <input aria-label="Time" placeholder="0:45" value={s.time} onChange={(e) => setSeg(bi, si, { time: e.target.value })} />
                      <input aria-label="What to do" placeholder={kindWord[s.kind]} value={s.label} onChange={(e) => setSeg(bi, si, { label: e.target.value })} />
                      <button className="icon-btn danger" aria-label="Remove interval" onClick={() => setBlock(bi, { segments: b.segments.filter((_, j) => j !== si) })}>
                        <Icon name="close" size={15} />
                      </button>
                    </div>
                  ))}
                  <button className="btn ghost small" onClick={() => setBlock(bi, { segments: [...b.segments, newSegment(b.segments.at(-1)?.kind === 'work' ? 'rest' : 'work')] })}>
                    <Icon name="plus" size={16} /> Add interval
                  </button>
                </div>
                <Field label="Instructions (optional, one per line)">
                  <textarea rows={2} placeholder="Shown with the part. Left empty, the intervals are listed." value={b.lines} onChange={(e) => setBlock(bi, { lines: e.target.value })} />
                </Field>
                <Tools
                  label={b.title || `part ${bi + 1}`}
                  onUp={bi > 0 ? () => set({ blocks: move(d.blocks, bi, -1) }) : undefined}
                  onDown={bi < d.blocks.length - 1 ? () => set({ blocks: move(d.blocks, bi, 1) }) : undefined}
                  onRemove={d.blocks.length > 1 ? () => set({ blocks: d.blocks.filter((_, j) => j !== bi) }) : undefined}
                />
              </section>
            )
          })}
          <button className="btn secondary" onClick={() => set({ blocks: [...d.blocks, newBlock(d.blocks.length + 1)] })}>
            <Icon name="plus" size={18} /> Add part
          </button>
          <section className="card">
            <h3>Results to log</h3>
            <div className="toggle-row">
              {logFields.map((f) => {
                const on = d.log.includes(f.id)
                return (
                  <button
                    key={f.id}
                    className={`toggle ${on ? 'active' : ''}`}
                    aria-pressed={on}
                    onClick={() => set({ log: on ? d.log.filter((x) => x !== f.id) : [...d.log, f.id] })}
                  >
                    {on && <Icon name="check" size={14} />} {f.label}
                  </button>
                )
              })}
            </div>
          </section>
        </>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row session-actions">
        <button className="btn" onClick={save}>{editing ? 'Save changes' : 'Save to library'}</button>
        <button className="btn ghost" onClick={leave}>Cancel</button>
      </div>
    </>
  )
}
