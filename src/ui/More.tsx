import { useEffect, useState, type CSSProperties } from 'react';
import { Card } from './bits';
import { useStore } from './store';
import { PALETTES, tokensOf } from '../domain/palettes';
import { resetTheme, setCustomColors, setDayBoundary, setFinanceEnabled, setLifePath, setMode, setPalette } from '../domain/settings';
import { contrastRatio, isHex } from '../domain/contrast';
import { explainAdjustments, resolveTheme, themeChecks, themeToCssVars, validateCustom } from '../domain/theme';
import { exportBackup, parseBackup, BACKUP_MAX_BYTES } from '../data/backup';
import { hhmmToMinutes, minutesToHHMM } from '../domain/time';
import { modeOn } from '../domain/state';
import { MODES } from '../domain/types';
import { PANEL_PLANS } from '../domain/modes';

export function More() {
  const { state, today, theme, update, replace, resetDemo, announce, saveStatus, persistence, adapterName, nowTs } = useStore();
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
  const previewTheme = resolveTheme(state.settings.paletteId, previewCustom);
  const adjustments = explainAdjustments(state.settings.paletteId, previewCustom);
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
          <button type="button" className="btn primary" onClick={() => {
            const custom = { ...(accent ? { accent } : {}), ...(bg ? { background: bg } : {}) };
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
        <label className="field inline"><span>Life Path number (optional)</span>
          <select value={state.settings.lifePath ?? ''} onChange={(e) => update((s) => setLifePath(s, e.target.value === '' ? null : Number(e.target.value)))}>
            <option value="">Not set</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 22, 33].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <p className="hint">Chosen by you. No birthdate is stored, and it has no effect on colors.</p>
        <label className="check"><input type="checkbox" checked={state.settings.financeEnabled} onChange={(e) => update((s, c) => setFinanceEnabled(s, e.target.checked, c.nowTs))} /><span>Show money tracking</span></label>
      </Card>

      <Card id="backup" title="Backup and restore">
        <p className="hint">Your data lives only on this device. A backup file is how you move to another device or recover.</p>
        <button type="button" className="btn primary" onClick={download}>Download backup</button>
        <label className="field"><span>Restore from a backup file</span><input type="file" accept="application/json,.json" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {importMsg && <p role="status">{importMsg}</p>}
      </Card>

      <Card id="status" title="About this prototype">
        <ul className="list plain">
          <li>Data: fictional sample data only.</li>
          <li>Storage: {adapterName === 'indexeddb' ? 'this browser (IndexedDB)' : adapterName}. Status: {saveStatus}. Protected from cleanup: {persistence}.</li>
          <li data-testid="storage-usage">Space: {usage}. The app is small, but a device that is nearly full may clear browser data. Download a backup regularly.</li>
          <li>Sync between devices: not built. Tested only with a mock server in automated tests.</li>
          <li>Accounts and sign-in: none.</li>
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
