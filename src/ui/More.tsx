import { useEffect, useState, type CSSProperties } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import { PALETTES, tokensOf } from '../domain/palettes';
import { resetTheme, setAppearance, setCustomColors, setDayBoundary, setFinanceEnabled, setDecorations, setLifePath, setMode, setPalette, setWakeBed, toggleDaySection } from '../domain/settings';
import { contrastRatio, isHex } from '../domain/contrast';
import { explainAdjustments, MOSS_GOLD, resolveTheme, themeChecks, themeToCssVars, validateCustom } from '../domain/theme';
import { exportBackup, parseBackup, BACKUP_MAX_BYTES } from '../data/backup';
import { hhmmToMinutes, minutesToHHMM } from '../domain/time';
import { modeOn } from '../domain/state';
import { APPEARANCES, DAY_SECTIONS, DECORATIONS, MODES, type Appearance } from '../domain/types';
import { PANEL_PLANS } from '../domain/modes';

function SyncPanel() {
  const { sync } = useStore();
  const [mail, setMail] = useState('');
  const [pw, setPw] = useState('');
  const [step, setStep] = useState<'' | 'delete'>('');
  if (!sync.configured) return null;
  return (
    <Card id="sync" title="Sync test (sample data)">
      <p className="hint">Keeps sample data the same on your devices. Sample data only: do not enter real information here yet.</p>
      {sync.signedIn ? (
        <>
          <ul className="list plain">
            <li>Signed in as {sync.email}.</li>
            <li data-testid="sync-pending">Waiting to upload: {sync.pending} change(s).</li>
            <li>Last synced: {sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleTimeString() : 'not yet'}.</li>
            {sync.conflicts > 0 && <li>Edits made on two devices at once: {sync.conflicts}. The newest edit was kept.</li>}
          </ul>
          <p className="row">
            <button type="button" className="btn primary" disabled={sync.busy} onClick={() => void sync.syncNow()}>Sync now</button>
            <button type="button" className="btn" disabled={sync.busy} onClick={() => void sync.signOut()}>Sign out</button>
          </p>
          {step === 'delete' ? (
            <p className="row">
              <span className="grow">Delete the cloud copy? Data on this device stays.</span>
              <button type="button" className="btn primary" disabled={sync.busy} onClick={() => { void sync.deleteCloudData(); setStep(''); }}>Yes, delete cloud copy</button>
              <button type="button" className="btn" onClick={() => setStep('')}>Cancel</button>
            </p>
          ) : <button type="button" className="btn" onClick={() => setStep('delete')}>Delete my cloud copy</button>}
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void sync.signIn(mail, pw).then((ok) => ok && setPw('')); }}>
          <label className="field"><span>Email</span><input type="email" autoComplete="username" value={mail} onChange={(e) => setMail(e.target.value)} /></label>
          <label className="field"><span>Password</span><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <button type="submit" className="btn primary" disabled={sync.busy || !mail || !pw}>Sign in</button>
        </form>
      )}
      {sync.message && <p role="status" data-testid="sync-message">{sync.message}</p>}
      <details open data-testid="sync-details">
        <summary>Sync details (for troubleshooting)</summary>
        <ul className="list plain">
          <li>App version: {__BUILD_ID__}</li>
          <li>This device: {sync.deviceId.slice(0, 12)}</li>
          <li>Last round: sent {sync.lastPushed}, received {sync.lastPulled}.</li>
          <li>Last problem: {sync.detail || 'none'}</li>
        </ul>
      </details>
    </Card>
  );
}

export function More() {
  const { state, today, theme, update, replace, resetDemo, announce, saveStatus, persistence, adapterName, nowTs, sync } = useStore();
  const [accent, setAccent] = useState(state.settings.custom?.accent ?? '');
  const [bg, setBg] = useState(state.settings.custom?.background ?? '');
  const [customError, setCustomError] = useState('');
  const [suggestion, setSuggestion] = useState<{ accent?: string } | null>(null);
  const [importMsg, setImportMsg] = useState('');
  const [confirm, setConfirm] = useState<'' | 'demo'>('');
  const [usage, setUsage] = useState<string>('checking…');
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const est = await navigator.storage?.estimate?.();
        if (!live) return;
        setUsage(est?.usage === undefined ? 'not reported by this browser' : `${est.usage < 1024 * 1024 ? Math.max(1, Math.round(est.usage / 1024)) + ' KB' : (est.usage / 1048576).toFixed(1) + ' MB'} used by this app`);
      } catch {
        if (live) setUsage('not reported by this browser');
      }
    })();
    return () => { live = false; };
  }, [state]);
  // Live preview: built from whatever valid hex values are typed, before anything is applied.
  const draft = { ...(isHex(accent) ? { accent } : {}), ...(isHex(bg) ? { background: bg } : {}) };
  const draftOk = validateCustom(draft).ok;
  const previewCustom = draftOk && Object.keys(draft).length ? draft : state.settings.custom;
  const previewTheme = resolveTheme(state.settings.paletteId, previewCustom, state.settings.appearance, theme.dark);
  const adjustments = explainAdjustments(state.settings.paletteId, previewCustom);
  const APPEARANCE_LABELS: Record<Appearance, string> = { palette: 'Cream', white: 'White', dark: 'Dark', device: 'Match my device' };
  const worst = themeChecks(theme).map((c) => ({ ...c, ratio: contrastRatio(c.fg, c.bg) })).sort((a, b) => a.ratio - b.ratio)[0];

  const download = () => {
    const blob = new Blob([exportBackup(state, nowTs)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `project-her-backup-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    announce('Backup file created');
  };
  const onImport = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > BACKUP_MAX_BYTES) return setImportMsg('That file is too large to be a backup.');
    const res = parseBackup(await file.text());
    if (!res.ok) return setImportMsg(`Not restored. ${res.error} Your current data is unchanged.`);
    replace(res.state);
    setImportMsg('Backup restored.');
    announce('Backup restored');
  };

  return (
    <div className="grid">
      <Card id="mode" title="Mode">
        <fieldset className="scale">
          <legend>How much do you want on your plate? Switching never deletes anything.</legend>
          <div className="scale-row">
            {MODES.map((m) => (
              <label key={m} className={modeOn(state, today) === m ? 'chip on' : 'chip'}>
                <input type="radio" name="mode-more" checked={modeOn(state, today) === m} onChange={() => update((s, c) => setMode(s, m, c.today, c.nowTs))} />
                <span>{PANEL_PLANS[m].label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card id="appearance" title="Appearance">
        <fieldset className="palettes">
          <legend>Palette</legend>
          {PALETTES.map((p) => (
            <label key={p.id} className={state.settings.paletteId === p.id && !state.settings.custom ? 'swatch on' : 'swatch'}>
              <input type="radio" name="palette" checked={state.settings.paletteId === p.id} onChange={() => { update((s, c) => setPalette(s, p.id, c.nowTs)); announce(`${p.name} palette applied`); }} />
              <span className="dots" aria-hidden="true">{tokensOf(p).map((c) => <i key={c} style={{ background: c }} />)}</span>
              <span>{p.name}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="scale">
          <legend>Page background</legend>
          <div className="scale-row">
            {APPEARANCES.map((a) => (
              <label key={a} className={state.settings.appearance === a ? 'chip on' : 'chip'}>
                <input type="radio" name="appearance" checked={state.settings.appearance === a} onChange={() => { update((s, c) => setAppearance(s, a, c.nowTs)); announce(`${APPEARANCE_LABELS[a]} background applied`); }} />
                <span>{APPEARANCE_LABELS[a]}</span>
              </label>
            ))}
          </div>
          <p className="hint">White is the default. Dark keeps your palette colors on cards and buttons. A custom background color below overrides this.</p>
        </fieldset>
        <fieldset className="scale">
          <legend>Decorations</legend>
          <div className="scale-row">
            {DECORATIONS.map((d) => (
              <label key={d} className={state.settings.decorations === d ? 'chip on' : 'chip'}>
                <input type="radio" name="decorations" checked={state.settings.decorations === d} onChange={() => { update((s) => setDecorations(s, d)); announce(d === 'none' ? 'Decorations off' : 'Butterflies on'); }} />
                <span>{d === 'none' ? 'None' : 'Butterflies'}</span>
              </label>
            ))}
          </div>
          <p className="hint">Soft-luxury details on Day, Week, Month and Journal: gold butterflies, a fine gold page border, serif titles and tape labels. They never cover your writing and are hidden from screen readers. None keeps the plain calm pages.</p>
        </fieldset>
        <details open={!!(accent || bg || state.settings.custom)}>
          <summary>Custom colors (optional)</summary>
          <label className="field"><span>Accent, six-digit hex</span><input type="text" value={accent} placeholder="#B89B5E" onChange={(e) => { setAccent(e.target.value); setCustomError(''); setSuggestion(null); }} autoCapitalize="characters" spellCheck={false} /></label>
          <label className="field"><span>Background, six-digit hex</span><input type="text" value={bg} placeholder="#F5EBDD" onChange={(e) => { setBg(e.target.value); setCustomError(''); setSuggestion(null); }} autoCapitalize="characters" spellCheck={false} /></label>
          <section className="preview" style={themeToCssVars(previewTheme) as CSSProperties} aria-label="Live preview of your colors" data-testid="preview">
            <h3>Preview</h3>
            <p>Body text on your background.</p>
            <p className="hint">Secondary text looks like this.</p>
            <div className="preview-card">
              <p><span className="tag">Accent text</span> on a card</p>
              <progress value={3} max={5} aria-label="Sample progress">3 of 5</progress>
              <span className="chip-static">Main button</span>
            </div>
          </section>
          {adjustments.length > 0 && (
            <ul className="list plain" data-testid="adjustments">
              {adjustments.map((a) => <li key={a}>{a}</li>)}
            </ul>
          )}
          {customError && <p role="alert" className="alert">{customError}</p>}
          {suggestion && <button type="button" className="btn" onClick={() => { setAccent(suggestion.accent ?? ''); setSuggestion(null); setCustomError(''); }}>Use {suggestion.accent} instead</button>}
          <button type="button" className="btn" onClick={() => {
            update((s, c) => { const r = setCustomColors(s, MOSS_GOLD, c.nowTs); return r.ok ? r.state : s; });
            setAccent(MOSS_GOLD.accent ?? ''); setBg(MOSS_GOLD.background ?? ''); setCustomError(''); setSuggestion(null);
            announce('Moss and Gold theme applied');
          }}>Use Moss &amp; Gold</button>
          <button type="button" className="btn primary" onClick={() => {
            const { accent: _a, background: _b, ...others } = state.settings.custom ?? {};
            const custom = { ...others, ...(accent ? { accent } : {}), ...(bg ? { background: bg } : {}) };
            const checked = validateCustom(custom);
            if (!checked.ok) { setCustomError(checked.reason); setSuggestion(checked.suggestion ?? null); return; }
            setCustomError('');
            update((s, c) => { const r = setCustomColors(s, custom, c.nowTs); return r.ok ? r.state : s; });
            announce('Custom colors applied');
          }}>Apply custom colors</button>
        </details>
        <p className="hint" data-testid="contrast-note">Lowest contrast in this theme: {worst.name}, {worst.ratio.toFixed(1)}:1 (needs {worst.min}:1). Text colors are adjusted automatically so they stay readable.</p>
        <button type="button" className="btn" onClick={() => { update((s, c) => resetTheme(s, c.nowTs)); setAccent(''); setBg(''); setCustomError(''); announce('Theme reset to the default'); }}>Reset theme</button>
      </Card>

      <Card id="prefs" title="Preferences">
        <label className="field inline"><span>My day starts at</span>
          <input type="time" value={minutesToHHMM(state.settings.dayBoundaryMinutes)} onChange={(e) => { const m = hhmmToMinutes(e.target.value); if (m !== null) update((s, c) => setDayBoundary(s, m, c.nowTs)); }} />
        </label>
        <p className="hint">Night-shift friendly. Anything before this time still belongs to the previous day. Time zone: {state.settings.timeZone}.</p>
        <label className="field inline"><span>I wake up at</span>
          <input type="time" value={minutesToHHMM(state.settings.wakeMinutes)} onChange={(e) => { const m = hhmmToMinutes(e.target.value); if (m !== null) update((s, c) => setWakeBed(s, m, s.settings.bedMinutes, c.nowTs)); }} />
        </label>
        <label className="field inline"><span>I go to bed at</span>
          <input type="time" value={minutesToHHMM(state.settings.bedMinutes)} onChange={(e) => { const m = hhmmToMinutes(e.target.value); if (m !== null) update((s, c) => setWakeBed(s, s.settings.wakeMinutes, m, c.nowTs)); }} />
        </label>
        <p className="hint">The Day schedule runs from waking to bedtime. For an overnight schedule, set a bedtime in the morning and set "My day starts at" to a time before you wake.</p>
        <fieldset className="choices">
          <legend>Day page sections</legend>
          <p className="hint">The top three, schedule, checklist and brain dump always show. Choose which of these appear as tap-to-open sections.</p>
          <div className="choice-row">
            {DAY_SECTIONS.map((d) => {
              const on = state.settings.daySections.includes(d.id);
              return <button key={d.id} type="button" className={on ? 'choice on' : 'choice'} aria-pressed={on} onClick={() => update((s) => toggleDaySection(s, d.id))}>{d.label}</button>;
            })}
          </div>
        </fieldset>
        <label className="field inline"><span>Life Path number (optional)</span>
          <select value={state.settings.lifePath ?? ''} onChange={(e) => update((s) => setLifePath(s, e.target.value === '' ? null : Number(e.target.value)))}>
            <option value="">Not set</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 22, 33].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <p className="hint">Chosen by you. No birthdate is stored, and it has no effect on colors.</p>
        <label className="field inline"><span>Week starts on</span>
          <select value={state.settings.weekStartsOn} onChange={(e) => update((s) => ({ ...s, settings: { ...s.settings, weekStartsOn: e.target.value === '0' ? 0 : 1 } }))}>
            <option value="1">Monday</option>
            <option value="0">Sunday</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={state.settings.handwritingFont} onChange={(e) => update((s) => ({ ...s, settings: { ...s.settings, handwritingFont: e.target.checked } }))} /><span>Handwriting-style font for typed planner text</span></label>
        <label className="check"><input type="checkbox" checked={state.settings.financeEnabled} onChange={(e) => update((s, c) => setFinanceEnabled(s, e.target.checked, c.nowTs))} /><span>Show money tracking</span></label>
      </Card>

      <Card id="backup" title="Backup and restore">
        <p className="hint">Your data lives only on this device. A backup file is how you move to another device or recover.</p>
        <button type="button" className="btn primary" onClick={download}>Download backup</button>
        <label className="field"><span>Restore from a backup file</span><input type="file" accept="application/json,.json" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {importMsg && <p role="status">{importMsg}</p>}
      </Card>

      <SyncPanel />

      <Card id="status" title="About this prototype">
        <ul className="list plain">
          <li>Data: fictional sample data only.</li>
          <li>Storage: {adapterName === 'indexeddb' ? 'this browser (IndexedDB)' : adapterName}. Status: {saveStatus}. Protected from cleanup: {persistence}.</li>
          <li data-testid="storage-usage">Space: {usage}. The app is small, but a device that is nearly full may clear browser data. Download a backup regularly.</li>
          <li>{sync.configured ? `Sync between devices: test build, ${sync.signedIn ? 'signed in' : 'not signed in'}. Sample data only.` : 'Sync between devices: not turned on in this build.'}</li>
          <li>Accounts and sign-in: {sync.configured ? 'test sign-in only, no public sign-up.' : 'none.'}</li>
          <li>Encrypted journal: not available in this prototype.</li>
        </ul>
        {confirm === 'demo' ? (
          <p className="row">
            <span className="grow">Replace everything with fresh sample data?</span>
            <button type="button" className="btn primary" onClick={() => { resetDemo(); setConfirm(''); announce('Sample data reloaded'); }}>Yes, replace</button>
            <button type="button" className="btn" onClick={() => setConfirm('')}>Cancel</button>
          </p>
        ) : <button type="button" className="btn" onClick={() => setConfirm('demo')}>Reload sample data</button>}
      </Card>
    </div>
  );
}
