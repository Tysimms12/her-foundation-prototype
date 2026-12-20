import { exportBackup, parseBackup, validateState, BACKUP_MAX_BYTES } from '../../src/data/backup';
import { seedState } from '../../src/domain/fixtures';

const D = '2027-01-11';
const good = () => exportBackup(seedState(D, 'America/New_York'), 1);

describe('backup export and import', () => {
  it('round-trips the whole state exactly', () => {
    const original = seedState(D, 'America/New_York');
    const result = parseBackup(exportBackup(original, 1));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state).toEqual(original);
  });

  it('rejects text that is not JSON, not this app, or wrong version', () => {
    expect(parseBackup('{not json')).toMatchObject({ ok: false });
    expect(parseBackup('{"app":"other","data":{}}')).toMatchObject({ ok: false });
    const wrongVersion = JSON.parse(good());
    wrongVersion.data.schemaVersion = 2;
    expect(parseBackup(JSON.stringify(wrongVersion))).toMatchObject({ ok: false });
  });

  it('rejects an oversized file before parsing it', () => {
    const big = JSON.stringify({ app: 'project-her', data: 'x'.repeat(BACKUP_MAX_BYTES + 10) });
    expect(parseBackup(big)).toMatchObject({ ok: false, error: expect.stringContaining('5 MB') });
  });

  it('rejects structurally bad data with a readable message', () => {
    const mutate = (fn: (d: any) => void) => {
      const b = JSON.parse(good());
      fn(b.data);
      return parseBackup(JSON.stringify(b));
    };
    expect(mutate((d) => (d.tasks[0].status = 'weird'))).toMatchObject({ ok: false });
    expect(mutate((d) => (d.tasks[0].scheduledDay = '11/01/2027'))).toMatchObject({ ok: false });
    expect(mutate((d) => (d.bills[0].amountCents = 12.5))).toMatchObject({ ok: false });
    expect(mutate((d) => (d.settings.timeZone = 'Mars/Olympus'))).toMatchObject({ ok: false });
    expect(mutate((d) => (d.settings.dayBoundaryMinutes = 5000))).toMatchObject({ ok: false });
    expect(mutate((d) => delete d.tasks)).toMatchObject({ ok: false });
    expect(mutate((d) => (d.topThree['bad-key'] = []))).toMatchObject({ ok: false });
    expect(validateState(null)).not.toBeNull();
  });

  it('keeps a blank bill amount blank across a backup', () => {
    const r = parseBackup(good());
    if (!r.ok) throw new Error(r.error);
    expect(r.state.bills.find((b) => b.payee === 'Sample Phone Plan')!.amountCents).toBeNull();
  });

  it('script text in user content is stored as plain text and survives unchanged', () => {
    const s = seedState(D, 'America/New_York');
    s.notes.push({ id: 'xss', text: '<img src=x onerror=alert(1)><script>alert(2)</script>', createdDay: D, taskId: null });
    const r = parseBackup(exportBackup(s, 1));
    expect(r.ok && r.state.notes.at(-1)!.text).toBe('<img src=x onerror=alert(1)><script>alert(2)</script>');
  });
});
