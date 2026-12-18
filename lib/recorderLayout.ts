// Shared by event setup and the recorder so an unsaved preview follows the same priority.
export function recorderLayout(event?: string, home?: string, away?: string) {
  if (event) return { id: event, source: 'Event' };
  if (home) return { id: home, source: 'Home partner' };
  if (away) return { id: away, source: 'Away partner' };
  return { id: '', source: 'Global default' };
}

export interface RecorderField {
  name: string;
  label: string;
  derived?: boolean;
  flags?: { visibleInClicker: boolean; editableInManual: boolean };
}

export function recorderFields<T extends RecorderField>(names: string[], fields: T[], clicker: boolean): T[] {
  return names.flatMap(name => {
    const field = fields.find(v => v.name === name)
      ?? fields.find(v => v.name === `stats.${name}`)
      ?? (name.startsWith('stats.') ? fields.find(v => v.name === name.slice(6)) : undefined);
    return field && !field.derived && (clicker ? field.flags?.visibleInClicker : field.flags?.editableInManual)
      ? [field] : [];
  });
}
