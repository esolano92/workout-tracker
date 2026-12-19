import { useEffect, useRef, useState } from 'react'
import { dayLabel, weekLabel } from '../format'
import { allPrograms, getProgram } from '../programs'
import { actions, getProgress, isDayDone, useAppState } from '../store'
import type { CustomPlan, Day, PlansView } from '../types'
import { DayActions } from './DayActions'
import { DayContent } from './DayContent'
import { Icon } from './Icon'
import { Library } from './Library'
import { PageHeader } from './PageHeader'
import { PlanEditor } from './PlanEditor'
import { WorkoutEditor } from './WorkoutEditor'

type Screen =
  | { kind: 'list' }
  | { kind: 'workout'; workout?: Day; copy?: boolean }
  | { kind: 'plan'; plan?: CustomPlan }

export function ProgramView({ onOpenSession }: { onOpenSession: () => void }) {
  const state = useAppState()
  const [view, setView] = useState<PlansView>('plan')
  const [screen, setScreen] = useState<Screen>({ kind: 'list' })

  const go = (next: Screen, nextView = view) => {
    setScreen(next)
    setView(nextView)
    window.scrollTo(0, 0)
  }

  if (screen.kind === 'workout') {
    return <WorkoutEditor workout={screen.workout} copy={screen.copy} onDone={() => go({ kind: 'list' }, 'library')} />
  }
  if (screen.kind === 'plan') {
    return (
      <PlanEditor
        plan={screen.plan}
        onDone={(saved) => {
          if (saved) actions.setActiveProgram(saved.id)
          go({ kind: 'list' }, 'plan')
        }}
      />
    )
  }

  const program = getProgram(state.activeProgramId)

  return (
    <>
      <PageHeader
        eyebrow={view === 'plan' ? 'Your plan' : 'Every workout'}
        title={view === 'plan' ? program.name : 'Library'}
        actions={
          <div className="segmented">
            <button className={view === 'plan' ? 'active' : ''} onClick={() => setView('plan')}>
              <Icon name="calendar" size={16} /> Plan
            </button>
            <button className={view === 'library' ? 'active' : ''} onClick={() => setView('library')}>
              <Icon name="library" size={16} /> Library
            </button>
          </div>
        }
      />

      {view === 'library' ? (
        <Library onOpenSession={onOpenSession} onEdit={(workout, copy) => go({ kind: 'workout', workout, copy })} />
      ) : (
        <PlanDetail onOpenSession={onOpenSession} onEditPlan={(plan) => go({ kind: 'plan', plan })} />
      )}
    </>
  )
}

function PlanDetail({ onOpenSession, onEditPlan }: { onOpenSession: () => void; onEditPlan: (plan?: CustomPlan) => void }) {
  const state = useAppState()
  const program = getProgram(state.activeProgramId)
  const mine = state.plans.find((p) => p.id === program.id)
  const progress = getProgress(state, program.id)
  const [open, setOpen] = useState<string | null>(null)
  const picker = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const row = picker.current
    const chip = row?.querySelector<HTMLElement>('.active')
    if (row && chip) row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2
  }, [program.id])

  return (
    <>
      <div className="program-picker" ref={picker}>
        {allPrograms().map((p) => (
          <button
            key={p.id}
            className={p.id === program.id ? 'active' : ''}
            onClick={() => {
              actions.setActiveProgram(p.id)
              setOpen(null)
            }}
          >
            {p.name}
          </button>
        ))}
        <button className="new-plan" onClick={() => onEditPlan()}>
          <Icon name="plus" size={16} /> New plan
        </button>
      </div>

      <section className="card">
        {program.author && <p className="eyebrow">by {program.author}</p>}
        {mine && <p className="eyebrow">Your plan · {program.weeks.length} weeks</p>}
        {program.summary && <p>{program.summary}</p>}
        {program.equipment && <p className="muted"><strong>Equipment:</strong> {program.equipment}</p>}
        {program.guidelines.length > 0 && (
          <details>
            <summary>How this program works</summary>
            <ul>{program.guidelines.map((g, i) => <li key={i}>{g}</li>)}</ul>
          </details>
        )}
        {program.glossary.length > 0 && (
          <details>
            <summary>Terms</summary>
            <dl className="glossary">
              {program.glossary.map((g) => (
                <div key={g.term}><dt>{g.term}</dt><dd>{g.meaning}</dd></div>
              ))}
            </dl>
          </details>
        )}
        {mine && (
          <div className="row">
            <button className="btn secondary small" onClick={() => onEditPlan(mine)}><Icon name="edit" size={16} /> Edit plan</button>
          </div>
        )}
      </section>

      {program.weeks.map((w, wi) => (
        <section key={wi} className="week">
          <h3 className="week-title">{weekLabel(w, wi)}</h3>
          {w.days.map((d, di) => {
            const done = isDayDone(state, program.id, wi, di)
            const isNext = progress.week === wi && progress.day === di
            const expanded = open === d.id
            return (
              <div key={d.id} className={`day-row ${d.kind === 'rest' ? 'rest' : ''}`}>
                <button className="day-row-head" onClick={() => setOpen(expanded ? null : d.id)}>
                  <span className={`check ${done ? 'done' : ''}`}>{done ? '✓' : ''}</span>
                  <span className="day-row-text">
                    <span className="muted small">{dayLabel(d, di)}{d.optional && ' · Optional'}</span>
                    <span>{d.title}</span>
                  </span>
                  {isNext && <span className="badge">Next</span>}
                </button>
                {expanded && (
                  <div className="day-row-body">
                    <DayContent day={d} baseline={state.baseline} />
                    {d.video && (
                      <p><a href={d.video} target="_blank" rel="noreferrer">▶ Watch the demo video</a></p>
                    )}
                    <DayActions programId={program.id} week={wi} dayIdx={di} day={d} onOpenSession={onOpenSession} />
                    {!isNext && (
                      <button className="btn ghost small" onClick={() => actions.setProgress(program.id, wi, di)}>
                        Make this my next workout
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </>
  )
}
