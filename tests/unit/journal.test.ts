import { addNote, noteToTask, removeNote, setCheckIn, setWellness } from '../../src/domain/journal';
import { emptyState } from '../../src/domain/state';

const D = '2027-01-11';
const base = () => emptyState('America/New_York');

describe('wellness and check-in', () => {
  it('clamps values and rounds sleep to quarter hours', () => {
    let s = setWellness(base(), D, { waterGlasses: 99, meals: -3, sleepHours: 7.3 });
    expect(s.wellness[D]).toMatchObject({ waterGlasses: 30, meals: 0, sleepHours: 7.25 });
    s = setWellness(s, D, { sleepHours: 40 });
    expect(s.wellness[D].sleepHours).toBe(24);
  });
  it('keeps other fields when one changes', () => {
    let s = setWellness(base(), D, { waterGlasses: 3 });
    s = setWellness(s, D, { meals: 2 });
    expect(s.wellness[D]).toMatchObject({ waterGlasses: 3, meals: 2 });
  });
  it('keeps check-in scores between 1 and 5 and trims long text', () => {
    const s = setCheckIn(base(), D, { mood: 9, energy: 0, needs: 'x'.repeat(900) });
    expect(s.checkins[D].mood).toBe(5);
    expect(s.checkins[D].energy).toBe(1);
    expect(s.checkins[D].needs).toHaveLength(500);
  });
});

describe('brain dump', () => {
  it('ignores blank text and removes notes', () => {
    let s = addNote(base(), 'n1', '   ', D);
    expect(s.notes).toHaveLength(0);
    s = addNote(s, 'n1', ' call the sample plumber ', D);
    expect(s.notes[0].text).toBe('call the sample plumber');
    expect(removeNote(s, 'n1').notes).toHaveLength(0);
  });
  it('turns a note into one master-list task, once', () => {
    let s = addNote(base(), 'n1', 'Sample idea', D);
    s = noteToTask(s, 'n1', 't9', D);
    s = noteToTask(s, 'n1', 't10', D);
    expect(s.tasks).toHaveLength(1);
    expect(s.tasks[0]).toMatchObject({ id: 't9', scheduledDay: null, status: 'open' });
    expect(s.notes[0].taskId).toBe('t9');
  });
});
