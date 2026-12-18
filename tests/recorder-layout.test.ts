import { recorderLayout, recorderFields } from '@/lib/recorderLayout';
import { buildProjectUpdate } from '@/lib/projectUpdate';
import { ObjectId } from 'mongodb';

describe('Stats Recorder layout', () => {
  it('prefers the event, home, away and global in order', () => {
    expect(recorderLayout('event', 'home', 'away').id).toBe('event');
    expect(recorderLayout('', 'home', 'away').id).toBe('home');
    expect(recorderLayout('', '', 'away').id).toBe('away');
    expect(recorderLayout().id).toBe('');
  });

  it('sets only the override and timestamp and clears only on request', () => {
    const id = new ObjectId();
    const stored = { clickerSetId: id, stats: {}, reportTemplateId: new ObjectId() };
    expect(buildProjectUpdate(stored, { clickerSetId: String(id) }).$set)
      .toEqual({ clickerSetId: id, updatedAt: expect.any(Date) });
    expect(buildProjectUpdate(stored, { clickerSetId: null }).$unset).toEqual({ clickerSetId: '' });
    expect(buildProjectUpdate(stored, {})).toEqual({ $set: { updatedAt: expect.any(Date) } });
  });

  it('uses mode flags, legacy keys and excludes derived fields', () => {
    const a = { name: 'stats.a', label: 'A', flags: { visibleInClicker: true, editableInManual: false } };
    const b = { name: 'b', label: 'B', flags: { visibleInClicker: false, editableInManual: true } };
    const fields = [a, b, { ...a, name: 'total', derived: true }];
    const names = ['a', 'stats.b', 'total', 'missing'];
    expect(recorderFields(names, fields, true)).toEqual([a]);
    expect(recorderFields(names, fields, false)).toEqual([b]);
  });
});
