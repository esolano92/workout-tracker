import { PALETTES, accentFor, lookOf, useTheme, type Appearance } from '../theme'

const appearances: { id: Appearance; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Auto' },
]

export function AppearanceCard() {
  const [choice, choose] = useTheme()
  const look = lookOf(choice.appearance)

  return (
    <section className="card">
      <div className="block-head">
        <h3>Appearance</h3>
        <span className="muted small">This device only</span>
      </div>
      <div className="segmented" role="radiogroup" aria-label="Light or dark">
        {appearances.map((a) => (
          <button
            key={a.id}
            role="radio"
            aria-checked={choice.appearance === a.id}
            className={choice.appearance === a.id ? 'active' : ''}
            onClick={() => choose({ appearance: a.id })}
          >
            {a.label}
          </button>
        ))}
      </div>
      {choice.appearance === 'system' && <p className="muted small">Follows your phone’s light or dark setting.</p>}

      <div className="swatches" role="radiogroup" aria-label="Color palette">
        {PALETTES.map((p) => {
          const { grad } = accentFor(p, look)
          const selected = choice.palette === p.id
          return (
            <button
              key={p.id}
              role="radio"
              aria-checked={selected}
              className={`swatch${selected ? ' active' : ''}`}
              onClick={() => choose({ palette: p.id })}
            >
              <span
                className="swatch-chip"
                style={{ background: `linear-gradient(135deg, ${grad[0]}, ${grad[1]} 55%, ${p.hero[1]})` }}
              >
                {selected && <span className="swatch-check" style={{ color: accentFor(p, look).onAccent }}>✓</span>}
              </span>
              <span className="swatch-name">{p.name}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
