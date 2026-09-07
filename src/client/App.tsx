import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { preset } from '../shared/presets';
import { zones, type Brief, type Person, type Plan, type Proposal } from '../shared/types';

function Icon({ kind = 'clock' }: { kind?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="icon"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'arrow' ? (
        <path d="M5 19 19 5M5 5h14v14" />
      ) : kind === 'plus' ? (
        <path d="M12 4v16M4 12h16" />
      ) : kind === 'check' ? (
        <path d="m5 12 4 4L19 6" />
      ) : kind === 'download' ? (
        <>
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
        </>
      ) : kind === 'globe' ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </>
      ) : kind === 'sun' ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 6v6l4 3" />
        </>
      )}
    </svg>
  );
}
function Clock({
  time = '10:15',
  label,
  small = false,
}: {
  time?: string;
  label: string;
  small?: boolean;
}) {
  const [h, m] = time.split(':').map(Number);
  return (
    <div className={`clock-object ${small ? 'small' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 160 160">
        <circle cx="80" cy="80" r="76" className="clock-rim" />
        <circle cx="80" cy="80" r="64" className="clock-face" />
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M80 25v6" transform={`rotate(${i * 30} 80 80)`} className="clock-tick" />
        ))}
        <path
          d="M80 80V48"
          transform={`rotate(${(h % 12) * 30 + m * 0.5} 80 80)`}
          className="hour-hand"
        />
        <path d="M80 80V36" transform={`rotate(${m * 6} 80 80)`} className="minute-hand" />
        <circle cx="80" cy="80" r="4" fill="#b2694e" />
      </svg>
      <span>{label}</span>
    </div>
  );
}
const city = (zone: string) =>
  zones.find(([id]) => id === zone)?.[1] ?? zone.split('/').at(-1)?.replace(/_/g, ' ') ?? zone;
const dayLabel = (date: string, short = false) =>
  new Intl.DateTimeFormat(undefined, {
    timeZone: 'UTC',
    weekday: 'short',
    month: short ? undefined : 'short',
    day: 'numeric',
  }).format(new Date(`${date}T12:00:00Z`));
const anchorTime = (instant: string, zone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(instant));
const anchorOffset = (instant: string, zone: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(new Date(instant))
    .find((part) => part.type === 'timeZoneName')
    ?.value.replace('GMT', 'UTC');
async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
    cache: 'no-store',
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.message ?? 'The connection took a little detour. Try again.');
  return result;
}
const weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function App() {
  const [brief, setBrief] = useState<Brief>(() => preset());
  const [plan, setPlan] = useState<Plan | null>(null);
  const [selected, setSelected] = useState('');
  const [activeDate, setActiveDate] = useState('');
  const [expanded, setExpanded] = useState('p1');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [notebookReady, setNotebookReady] = useState(false);
  const [receipt, setReceipt] = useState<Proposal | null>(null);
  const [receiptReplayed, setReceiptReplayed] = useState(false);
  const [loadingPreset, setLoadingPreset] = useState('atlantic');
  const initial = useRef(false);
  const requestVersion = useRef(0);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = !!plan && JSON.stringify(brief) !== JSON.stringify(plan.brief);
  const slot = plan?.slots.find((s) => s.start === selected) ?? null;
  const day = plan?.days.find((d) => d.date === activeDate);
  const daySlots = plan?.slots.filter((s) => s.date === activeDate) ?? [];
  const valid = !!plan && !dirty && !busy && !saving && !error;
  const loadNotebook = useCallback(async () => {
    try {
      const result = await request<{ proposals: Proposal[] }>('/api/notebook');
      setProposals(result.proposals);
      setNotebookReady(true);
    } catch {
      setNotebookReady(false);
    }
  }, []);
  const calculate = useCallback(async (input: Brief) => {
    const version = ++requestVersion.current;
    setBusy(true);
    setError('');
    setNotice('');
    setReceipt(null);
    try {
      const result = await request<Plan>('/api/plan', input);
      if (version !== requestVersion.current) return;
      setPlan(result);
      setBrief((current) =>
        JSON.stringify(current) === JSON.stringify(input) ? result.brief : current,
      );
      setSelected(result.slots[0]?.start ?? '');
      setActiveDate(result.slots[0]?.date ?? result.days[0]?.date ?? '');
    } catch (error) {
      if (version === requestVersion.current) setError((error as Error).message);
    } finally {
      if (version === requestVersion.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (initial.current) return;
    initial.current = true;
    void loadNotebook();
    void calculate(brief);
  }, [brief, calculate, loadNotebook]);
  function edit<K extends keyof Brief>(field: K, value: Brief[K]) {
    setBrief((prev) => ({ ...prev, [field]: value }));
    setNotice('');
  }
  function editPerson(id: string, patch: Partial<Person>) {
    setBrief((prev) => ({
      ...prev,
      people: prev.people.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
    setNotice('');
  }
  function changePreset(kind: string) {
    const next = preset(kind);
    setBrief(next);
    setExpanded('p1');
    setLoadingPreset(kind);
    void calculate(next);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || busy) return;
    void calculate(brief);
  }
  function chooseDate(date: string) {
    if (saving) return;
    setActiveDate(date);
    setSelected(plan?.slots.find((s) => s.date === date)?.start ?? '');
    setReceipt(null);
  }
  async function save() {
    if (!plan || !slot || !valid || saving) return;
    setSaving(true);
    setNotice('');
    try {
      const fingerprint = JSON.stringify({ brief: plan.brief, start: slot.start });
      let intent: { fingerprint: string; commandId: string } | null = null;
      try {
        intent = JSON.parse(sessionStorage.getItem('commonhour-intent') ?? 'null');
      } catch {
        intent = null;
      }
      if (!intent || intent.fingerprint !== fingerprint) {
        intent = { fingerprint, commandId: crypto.randomUUID() };
        sessionStorage.setItem('commonhour-intent', JSON.stringify(intent));
      }
      const result = await request<{ proposal: Proposal; replayed: boolean }>('/api/proposals', {
        brief: plan.brief,
        start: slot.start,
        commandId: intent.commandId,
      });
      setReceipt(result.proposal);
      setReceiptReplayed(result.replayed);
      await loadNotebook();
      setNotice(
        result.replayed
          ? 'Same proposal, same receipt. No duplicate invitation.'
          : 'Proposal saved. Download the calendar file when you’re ready.',
      );
    } catch (error) {
      setNotice(`Could not save: ${(error as Error).message}`);
      await loadNotebook();
    } finally {
      setSaving(false);
    }
  }
  function addPerson() {
    if (brief.people.length >= 6) return;
    const id = crypto.randomUUID();
    edit('people', [
      ...brief.people,
      {
        id,
        name: 'New person',
        zone: 'Europe/Berlin',
        start: '09:00',
        end: '17:00',
        weekdays: [1, 2, 3, 4, 5],
        breakEnabled: false,
        breakStart: '12:00',
        breakEnd: '13:00',
      },
    ]);
    setExpanded(id);
  }
  const heroViews = plan?.slots[0]?.views;
  return (
    <>
      <a className="skip" href="#planner">
        Skip to the planner
      </a>
      <header className="wrap topbar">
        <a className="brand" href="#">
          <Icon />
          commonhour<span>✳</span>
        </a>
        <span className="top-note">A CONSIDERED PLACE TO MEET</span>
        <a href="#planner" className="text-link">
          Find our hour <Icon kind="arrow" />
        </a>
      </header>
      <main className="wrap">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">
              SIRBRIANS FORGE <span>/</span> TIME WELL CONSIDERED № 013
            </div>
            <h1>
              Different places.
              <br />
              <em>A common hour.</em>
            </h1>
            <p>
              A little less time-zone math.
              <br />A little more room for everyone.
            </p>
            <a className="hero-link" href="#planner">
              Let’s find the overlap <Icon kind="arrow" />
            </a>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="clock-grid" />
            <span className="art-corner">
              SAME MOMENT.
              <br />
              DIFFERENT WINDOWS.
            </span>
            <div className="hero-clock-one">
              <Clock
                time={heroViews?.[0]?.startTime ?? '10:15'}
                label={city(heroViews?.[0]?.zone ?? 'America/New_York')}
              />
            </div>
            <div className="hero-clock-two">
              <Clock
                time={heroViews?.[1]?.startTime ?? '15:15'}
                label={city(heroViews?.[1]?.zone ?? 'Europe/London')}
                small
              />
            </div>
            <div className="appointment-card">
              <span className="card-pin" />
              <span className="eyebrow">A LITTLE COMMON GROUND</span>
              <strong>
                Make room
                <br />
                <em>for everyone.</em>
              </strong>
              <div>
                <span>PEOPLE, BEFORE TIME SLOTS.</span>
                <Icon kind="sun" />
              </div>
            </div>
            <span className="art-foot">It’s a good time to be thoughtful.</span>
          </div>
        </section>
        <div className="values-strip">
          <span>
            <Icon kind="globe" />
            LOCAL HOURS, NOT GUESSES
          </span>
          <span>
            <Icon kind="sun" />
            BREAKS STAY BREAKS
          </span>
          <span>
            <Icon />
            CLOCK CHANGES INCLUDED
          </span>
        </div>
        <section id="planner" className="planner-section" aria-labelledby="planner-title">
          <div className="section-heading">
            <div>
              <div className="eyebrow">LESS BACK AND FORTH</div>
              <h2 id="planner-title">
                Find a little overlap<span>.</span>
              </h2>
            </div>
            <span className="connection">
              <i className={busy ? 'pulse' : ''} />
              {busy
                ? 'Checking the clocks'
                : error
                  ? 'Planner needs attention'
                  : 'Ready when you are'}
            </span>
          </div>
          <div className="preset-bar">
            <span className="eyebrow">START WITH A SCENARIO</span>
            {[
              ['atlantic', 'The transatlantic trio'],
              ['dateline', 'The date-line relay'],
              ['clocks', 'When clocks go back'],
            ].map(([id, label]) => (
              <button
                key={id}
                onClick={() => changePreset(id)}
                className={loadingPreset === id ? 'active' : ''}
                aria-pressed={loadingPreset === id}
                disabled={saving}
              >
                {label}
                <span>↗</span>
              </button>
            ))}
          </div>
          {error && (
            <div className="notice error" role="alert">
              {error}
              <button onClick={() => void calculate(brief)}>Try again ↗</button>
            </div>
          )}
          {notice && (
            <div
              className={`notice ${notice.startsWith('Could not') ? 'error' : ''}`}
              role="status"
            >
              <span>{notice}</span>
              <button onClick={() => setNotice('')} aria-label="Dismiss message">
                ×
              </button>
            </div>
          )}
          <div className="planner-layout">
            <form className="brief-panel" ref={formRef} onSubmit={submit}>
              <div className="panel-title">
                <span className="eyebrow">01 / THE BRIEF</span>
                <Icon kind="sun" />
              </div>
              <label className="field">
                What’s the occasion?
                <input
                  value={brief.title}
                  maxLength={100}
                  required
                  onChange={(e) => edit('title', e.target.value)}
                />
              </label>
              <div className="field-pair">
                <label className="field">
                  Starting date
                  <input
                    type="date"
                    min="2000-01-01"
                    max="2099-12-31"
                    required
                    value={brief.date}
                    onChange={(e) => edit('date', e.target.value)}
                  />
                </label>
                <label className="field">
                  Meeting length
                  <select
                    value={brief.duration}
                    onChange={(e) => edit('duration', Number(e.target.value))}
                  >
                    {[15, 30, 45, 60, 90, 120].map((v) => (
                      <option key={v} value={v}>
                        {v} minutes
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="field-pair">
                <label className="field">
                  Look ahead
                  <select value={brief.days} onChange={(e) => edit('days', Number(e.target.value))}>
                    {[1, 3, 5, 7].map((v) => (
                      <option value={v} key={v}>
                        {v} {v === 1 ? 'day' : 'days'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Dates shown in
                  <select
                    value={brief.anchorZone}
                    onChange={(e) => edit('anchorZone', e.target.value)}
                  >
                    {zones.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="people-heading">
                <span className="eyebrow">
                  THE PEOPLE / {brief.people.length.toString().padStart(2, '0')}
                </span>
                <span>Up to 6</span>
              </div>
              <div className="people-list">
                {brief.people.map((person, index) => (
                  <section className={`person-card color-${index % 3}`} key={person.id}>
                    <div className="person-heading">
                      <button
                        type="button"
                        className="person-toggle"
                        aria-expanded={expanded === person.id}
                        aria-controls={`person-${person.id}`}
                        onClick={() => setExpanded(expanded === person.id ? '' : person.id)}
                      >
                        <span className="avatar">{person.name.slice(0, 1) || '?'}</span>
                        <span>
                          <strong>{person.name || 'New person'}</strong>
                          <small>
                            {city(person.zone)} · {person.start}–{person.end}
                          </small>
                        </span>
                        <span className="expand-mark">{expanded === person.id ? '−' : '+'}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${person.name}`}
                        className="remove-person"
                        disabled={brief.people.length <= 2}
                        onClick={() =>
                          edit(
                            'people',
                            brief.people.filter((p) => p.id !== person.id),
                          )
                        }
                      >
                        ×
                      </button>
                    </div>
                    {expanded === person.id && (
                      <div className="person-fields" id={`person-${person.id}`}>
                        <label className="field">
                          Name
                          <input
                            aria-label={`Name for person ${index + 1}`}
                            maxLength={40}
                            required
                            value={person.name}
                            onChange={(e) => editPerson(person.id, { name: e.target.value })}
                          />
                        </label>
                        <label className="field">
                          Time zone
                          <select
                            aria-label={`Time zone for ${person.name}`}
                            value={person.zone}
                            onChange={(e) => editPerson(person.id, { zone: e.target.value })}
                          >
                            {zones.map(([id, label]) => (
                              <option key={id} value={id}>
                                {label} / {id}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="field-pair">
                          <label className="field">
                            Starts
                            <input
                              type="time"
                              aria-label={`Work starts for ${person.name}`}
                              required
                              value={person.start}
                              onChange={(e) => editPerson(person.id, { start: e.target.value })}
                            />
                          </label>
                          <label className="field">
                            Finishes
                            <input
                              type="time"
                              aria-label={`Work ends for ${person.name}`}
                              required
                              value={person.end}
                              onChange={(e) => editPerson(person.id, { end: e.target.value })}
                            />
                          </label>
                        </div>
                        <span className="small-label">
                          WORKING DAYS / LOCAL TO {person.name.toUpperCase()}
                        </span>
                        <div
                          className="weekdays"
                          role="group"
                          aria-label={`Working days for ${person.name}`}
                        >
                          {weekdays.map((label, i) => (
                            <button
                              key={i}
                              type="button"
                              aria-label={`${weekdayNames[i]} for ${person.name}`}
                              aria-pressed={person.weekdays.includes(i + 1)}
                              className={person.weekdays.includes(i + 1) ? 'selected' : ''}
                              onClick={() =>
                                editPerson(person.id, {
                                  weekdays: person.weekdays.includes(i + 1)
                                    ? person.weekdays.filter((day) => day !== i + 1)
                                    : [...person.weekdays, i + 1].sort(),
                                })
                              }
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <label className="check-field">
                          <input
                            type="checkbox"
                            checked={person.breakEnabled}
                            onChange={(e) =>
                              editPerson(person.id, { breakEnabled: e.target.checked })
                            }
                          />
                          <span>Protect a daily break</span>
                          <Icon kind="sun" />
                        </label>
                        {person.breakEnabled && (
                          <div className="field-pair break-fields">
                            <label className="field">
                              Break starts
                              <input
                                type="time"
                                required
                                aria-label={`Break starts for ${person.name}`}
                                value={person.breakStart}
                                onChange={(e) =>
                                  editPerson(person.id, { breakStart: e.target.value })
                                }
                              />
                            </label>
                            <label className="field">
                              Break ends
                              <input
                                type="time"
                                required
                                aria-label={`Break ends for ${person.name}`}
                                value={person.breakEnd}
                                onChange={(e) =>
                                  editPerson(person.id, { breakEnd: e.target.value })
                                }
                              />
                            </label>
                          </div>
                        )}
                        {person.end < person.start && (
                          <p className="overnight-hint">
                            This shift finishes the following local day.
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                ))}
              </div>
              <button
                type="button"
                className="add-person"
                onClick={addPerson}
                disabled={brief.people.length >= 6}
              >
                <Icon kind="plus" />
                Bring someone else in
              </button>
              <label className="field ambiguity-field">
                If a local time happens twice
                <select
                  value={brief.ambiguity}
                  onChange={(e) => edit('ambiguity', e.target.value as Brief['ambiguity'])}
                >
                  <option value="reject">Ask me first</option>
                  <option value="earlier">Use the earlier occurrence</option>
                  <option value="later">Use the later occurrence</option>
                </select>
              </label>
              <button className="primary find-button" disabled={busy || saving}>
                {busy ? 'Checking the clocks…' : 'Find a common hour'}
                <Icon kind="arrow" />
              </button>
              <p className="brief-foot">
                Working hours are entered by you. We don’t read anyone’s live calendar.
              </p>
            </form>
            <div className="results-panel" aria-busy={busy}>
              <div className="panel-title">
                <span className="eyebrow">02 / THE COMMON GROUND</span>
                <span className="result-count">
                  {busy
                    ? 'CHECKING…'
                    : plan
                      ? `${plan.totalMatches} VALID START TIMES`
                      : 'WAITING FOR A BRIEF'}
                </span>
              </div>
              {dirty && (
                <div className="stale-banner" role="status">
                  <strong>The brief has changed.</strong> Find a common hour again before choosing
                  or saving a time.
                  <button
                    onClick={() => formRef.current?.requestSubmit()}
                    disabled={busy || saving}
                  >
                    Refresh the plan ↗
                  </button>
                </div>
              )}
              {!plan ? (
                <div className="empty-state">
                  <Icon kind="globe" />
                  <h3>
                    {busy ? 'A moment for the clocks.' : 'Every good meeting starts somewhere.'}
                  </h3>
                  <p>
                    {busy
                      ? 'Checking local hours, weekdays, and breaks.'
                      : 'Tell us who is coming and when their day begins.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="day-tabs" role="group" aria-label="Planning dates">
                    {plan.days.map((d) => (
                      <button
                        key={d.date}
                        onClick={() => chooseDate(d.date)}
                        aria-pressed={activeDate === d.date}
                        className={activeDate === d.date ? 'active' : ''}
                        disabled={dirty || busy || saving}
                      >
                        <span>{dayLabel(d.date, true)}</span>
                        <small>{d.minutes / 60}h day</small>
                      </button>
                    ))}
                  </div>
                  <div className="schedule-heading">
                    <div>
                      <h3>{day ? dayLabel(day.date) : 'The day, together.'}</h3>
                      <p>
                        Timeline shown in {city(plan.brief.anchorZone)}. Each person keeps their
                        local hours.
                      </p>
                    </div>
                    <Icon kind="globe" />
                  </div>
                  <div
                    className="timeline-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Working-hour timeline, scroll horizontally on narrow screens"
                  >
                    <div className="timeline">
                      <div className="timeline-axis">
                        <span>LOCAL WORKING HOURS</span>
                        <div>
                          {day?.ticks
                            .filter((_, i) => i % 3 === 0)
                            .map((tick, i) => (
                              <span
                                key={i}
                                style={{ left: `${tick.at}%` }}
                                title={`UTC${tick.offset}`}
                              >
                                {tick.label.slice(0, 5)}
                              </span>
                            ))}
                        </div>
                      </div>
                      {day?.rows.map((row, index) => {
                        const p = plan.brief.people.find((p) => p.id === row.id)!;
                        const view = slot?.views.find((v) => v.personId === p.id);
                        const begin = new Date(day.start).getTime(),
                          width = new Date(day.end).getTime() - begin;
                        const selectedStart = slot
                          ? ((new Date(slot.start).getTime() - begin) / width) * 100
                          : 0;
                        const selectedEnd = slot
                          ? ((new Date(slot.end).getTime() - begin) / width) * 100
                          : 0;
                        return (
                          <div className={`timeline-row color-${index % 3}`} key={row.id}>
                            <div className="timeline-person">
                              <span className="avatar">{p.name.slice(0, 1)}</span>
                              <span>
                                <strong>{p.name}</strong>
                                <small>{city(p.zone)}</small>
                              </span>
                            </div>
                            <div
                              className="track"
                              role="img"
                              aria-label={`${p.name}, ${p.zone}, working ${p.start} to ${p.end}${view ? `, selected meeting ${view.startTime} to ${view.endTime} on ${view.date}, UTC${view.startOffset}` : ''}`}
                            >
                              <div className="track-grid" />
                              {row.windows.map((w, i) => (
                                <span
                                  className="work-span"
                                  key={i}
                                  style={{ left: `${w.start}%`, width: `${w.end - w.start}%` }}
                                />
                              ))}
                              {row.breaks.map((w, i) => (
                                <span
                                  className="break-span"
                                  key={i}
                                  style={{ left: `${w.start}%`, width: `${w.end - w.start}%` }}
                                />
                              ))}
                              {slot && (
                                <span
                                  className="selected-span"
                                  style={{
                                    left: `${selectedStart}%`,
                                    width: `${selectedEnd - selectedStart}%`,
                                  }}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <div className="timeline-key">
                        <span>
                          <i />
                          Working window
                        </span>
                        <span>
                          <i className="break-key" />
                          Protected break
                        </span>
                        <span>
                          <i className="selected-key" />
                          Selected meeting
                        </span>
                      </div>
                    </div>
                  </div>
                  <p className="scroll-hint">
                    Swipe the timeline ↔. Local dates and UTC offsets are listed below.
                  </p>
                  {!!plan.issues.length && (
                    <div className="issues" role="alert">
                      <span className="eyebrow">ONE CLOCK NEEDS A DECISION</span>
                      <h3>
                        Some hours happen twice.
                        <br />
                        <em>Some don’t happen at all.</em>
                      </h3>
                      {plan.issues.map((issue, i) => (
                        <p key={i}>
                          <strong>{issue.person}:</strong> {issue.message}
                        </p>
                      ))}
                      <p className="issue-foot">
                        Use the occurrence setting in the brief for repeated times. Missing times
                        always need a different boundary.
                      </p>
                    </div>
                  )}
                  {!!plan.warnings.length && (
                    <details className="clock-note" open>
                      <summary>
                        Clock-change notes{' '}
                        <span>{plan.warnings.length.toString().padStart(2, '0')}</span>
                      </summary>
                      {plan.warnings.map((warning) => (
                        <p key={warning}>{warning}</p>
                      ))}
                    </details>
                  )}
                  {!plan.slots.length && !plan.issues.length ? (
                    <div className="empty-state no-overlap">
                      <span className="empty-mark">↔</span>
                      <h3>
                        No common hour.
                        <br />
                        <em>And that’s useful to know.</em>
                      </h3>
                      <p>{plan.noMatchReason}</p>
                      <span className="eyebrow">NOBODY’S EVENING GETS VOLUNTEERED.</span>
                    </div>
                  ) : (
                    !!plan.slots.length && (
                      <>
                        <div className="suggestion-heading">
                          <span className="eyebrow">A FEW CONSIDERED OPTIONS</span>
                          <span>Up to 3 distinct windows per day</span>
                        </div>
                        {!daySlots.length && (
                          <p className="no-day">
                            No shared window on this date. Try another day above.
                          </p>
                        )}
                        <div className="slot-grid">
                          {daySlots.map((s, index) => (
                            <button
                              key={s.start}
                              className={`slot-card ${selected === s.start ? 'selected' : ''}`}
                              aria-pressed={selected === s.start}
                              onClick={() => {
                                setSelected(s.start);
                                setReceipt(null);
                              }}
                              disabled={!valid}
                            >
                              <div>
                                <span className="slot-number">0{index + 1}</span>
                                <span>
                                  {s.start === plan.slots[0].start
                                    ? 'MOST ROOM TO BREATHE'
                                    : `${s.bufferMinutes} MIN EDGE BUFFER`}
                                </span>
                              </div>
                              <strong>
                                {anchorTime(s.start, plan.brief.anchorZone)}
                                <small> → {anchorTime(s.end, plan.brief.anchorZone)}</small>
                              </strong>
                              <span className="slot-city">
                                {city(plan.brief.anchorZone)} · {plan.brief.duration} min
                              </span>
                              <span className="slot-offset">
                                {anchorOffset(s.start, plan.brief.anchorZone)}
                                {anchorOffset(s.start, plan.brief.anchorZone) !==
                                anchorOffset(s.end, plan.brief.anchorZone)
                                  ? ` → ${anchorOffset(s.end, plan.brief.anchorZone)}`
                                  : ''}
                              </span>
                              <span className="slot-check">
                                {selected === s.start ? (
                                  <Icon kind="check" />
                                ) : (
                                  <Icon kind="arrow" />
                                )}
                              </span>
                            </button>
                          ))}
                        </div>
                        {slot && (
                          <section className="chosen-meeting" aria-label="Selected meeting details">
                            <div className="chosen-header">
                              <span className="eyebrow">ONE MOMENT, EVERYWHERE</span>
                              <span>{plan.brief.duration} REAL MINUTES</span>
                            </div>
                            <h3>{plan.brief.title}</h3>
                            <div className="local-times">
                              {slot.views.map((v, index) => (
                                <div className={`local-time color-${index % 3}`} key={v.personId}>
                                  <span className="avatar">{v.name.slice(0, 1)}</span>
                                  <div>
                                    <strong>
                                      {v.name}
                                      <small>{city(v.zone)}</small>
                                    </strong>
                                    <span>
                                      {dayLabel(v.date)}
                                      {v.endDate !== v.date ? ` → ${dayLabel(v.endDate)}` : ''}
                                    </span>
                                  </div>
                                  <div className="local-clock">
                                    <strong>
                                      {v.startTime} <span>→</span> {v.endTime}
                                    </strong>
                                    <small>
                                      UTC{v.startOffset}
                                      {v.endOffset !== v.startOffset ? ` → UTC${v.endOffset}` : ''}
                                    </small>
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div className="why-time">
                              <Icon kind="sun" />
                              <p>
                                <strong>{slot.bufferMinutes} minutes of breathing room.</strong>{' '}
                                This is the smallest gap to a working-window, break, or search
                                boundary across the group. We rank larger buffers first, then
                                earlier times. A boundary fit can be valid with zero buffer.
                              </p>
                            </div>
                            <div className="proposal-actions">
                              <button
                                className="primary"
                                onClick={() => void save()}
                                disabled={!valid || saving || !notebookReady}
                              >
                                {saving
                                  ? 'Saving the proposal…'
                                  : receipt
                                    ? 'Save again safely'
                                    : 'Save this proposal'}
                                <Icon kind={receipt ? 'check' : 'arrow'} />
                              </button>
                              <span>
                                No invitations sent.
                                <br />
                                Just a considered starting point.
                              </span>
                            </div>
                            {!notebookReady && (
                              <button className="text-link" onClick={() => void loadNotebook()}>
                                Reconnect proposal notebook ↗
                              </button>
                            )}
                            {receipt && (
                              <div className="receipt" role="status">
                                <div>
                                  <span className="eyebrow">
                                    {receiptReplayed
                                      ? 'ORIGINAL RECEIPT, RETURNED'
                                      : 'PROPOSAL FILED'}
                                  </span>
                                  <strong>{receipt.id.slice(0, 8).toUpperCase()}</strong>
                                  <small>{new Date(receipt.createdAt).toLocaleString()}</small>
                                </div>
                                <a
                                  className="secondary"
                                  href={`/api/proposals/${receipt.id}/calendar`}
                                  download="commonhour.ics"
                                >
                                  Download .ics <Icon kind="download" />
                                </a>
                              </div>
                            )}
                          </section>
                        )}
                      </>
                    )
                  )}
                  <p className="planning-foot">
                    Suggestions use a 15-minute start grid and real elapsed duration. They respect
                    the entered hours, weekdays, and daily breaks; holidays and existing calendar
                    events are not known.
                  </p>
                </>
              )}
            </div>
          </div>
        </section>
        <section className="notebook-history" aria-labelledby="history-title">
          <div className="section-heading">
            <div>
              <div className="eyebrow">03 / KEEP A LITTLE RECORD</div>
              <h2 id="history-title">
                The appointment book<span>.</span>
              </h2>
            </div>
            <span className="history-count">
              {proposals.length.toString().padStart(2, '0')} / 20 PROPOSALS
            </span>
          </div>
          {!proposals.length ? (
            <div className="history-empty">
              <Icon />
              <p>
                A little space for the plans that come together.
                <span>
                  Saved proposals and their calendar files will live here in this browser’s
                  notebook.
                </span>
              </p>
              <span>NOTHING RUSHED. NOTHING SENT.</span>
            </div>
          ) : (
            <div className="history-list">
              {proposals.map((p) => (
                <article key={p.id}>
                  <span className="history-stamp">{dayLabel(p.slot.date, true)}</span>
                  <div>
                    <h3>{p.title}</h3>
                    <p>
                      {anchorTime(p.slot.start, p.brief.anchorZone)} · {city(p.brief.anchorZone)} ·{' '}
                      {p.brief.people.length} people · {p.brief.duration} min
                    </p>
                    <small>RECEIPT {p.id.slice(0, 8).toUpperCase()}</small>
                  </div>
                  <a
                    href={`/api/proposals/${p.id}/calendar`}
                    download="commonhour.ics"
                    className="history-download"
                    aria-label={`Download calendar for ${p.title}`}
                  >
                    <Icon kind="download" />
                    <span>.ics</span>
                  </a>
                </article>
              ))}
            </div>
          )}
        </section>
        <section className="closing">
          <span className="eyebrow">TIME ZONES ARE TECHNICAL. CONSIDERATION IS HUMAN.</span>
          <h2>
            There’s a person
            <br />
            <em>on the other side of the clock.</em>
          </h2>
          <p>A good time for you should be a good time for them, too.</p>
          <Icon kind="sun" />
        </section>
      </main>
      <footer className="wrap">
        <a className="brand" href="#">
          <Icon />
          commonhour<span>✳</span>
        </a>
        <p>A PUBLIC REFERENCE APP. NOT A LIVE CALENDAR SERVICE.</p>
        <a href="https://www.brianbuitrago.com/" className="text-link">
          Made by Brian Buitrago <Icon kind="arrow" />
        </a>
      </footer>
    </>
  );
}
