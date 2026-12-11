// tests/report-template-delete.test.ts
// WHAT: DELETE /api/report-templates is refused while an event, partner, saved report or organization uses the template, and otherwise copies the
//     template before removing it (messmass#596).

import { ObjectId } from 'mongodb';

const templateId = new ObjectId();
const orgId = new ObjectId();
const rows: Record<string, Array<Record<string, unknown>>> = {};
const calls: string[] = [];
let copyFails = false;

jest.mock('@/lib/auth', () => ({ getAdminUser: async () => ({ email: 'admin@example.test', role: 'admin' }) }));
jest.mock('@/lib/middleware/v3/orgContext', () => ({ withOrgContext: (req: Request, handler: (r: Request) => unknown) => handler(req) }));
jest.mock('@/lib/db', () => ({
  getDb: async () => ({
    collection: (name: string) => ({
      find: () => ({ toArray: async () => rows[name] ?? [] }),
      findOne: async () => ({ _id: templateId, organizationId: orgId, name: 'Test', isDefault: false }),
      insertOne: async () => {
        if (copyFails) throw new Error('no copy');
        calls.push(`copy:${name}`);
      },
      deleteOne: async () => calls.push(`delete:${name}`),
    }),
  }),
}));

import { DELETE } from '@/app/api/report-templates/route';

const request = () =>
  new Request(`http://localhost/api/report-templates?templateId=${templateId}`, { method: 'DELETE', headers: { 'x-v3-org-id': String(orgId) } });

beforeEach(() => {
  for (const key of Object.keys(rows)) delete rows[key];
  calls.length = 0;
  copyFails = false;
});

test.each([
  ['projects', { reportTemplateId: templateId }],
  ['partners', { reportTemplateId: String(templateId) }],
  ['report_variants', { reportTemplateId: String(templateId) }],
  ['organizations', { metadata: { reportTemplateId: String(templateId) } }],
  ['v3_entities', { metadata: { originalData: { reportTemplateId: templateId } } }],
])('a template used in %s is not deleted', async (collection, doc) => {
  rows[collection] = [{ _id: new ObjectId(), ...doc }];
  const response = await DELETE(request());
  expect(response.status).toBe(409);
  const body = await response.json();
  expect(body.code).toBe('template_in_use');
  expect(Object.values(body.usage).reduce((sum: number, n) => sum + (n as number), 0)).toBe(1);
  expect(calls).toEqual([]);
});

test('an unused template is copied and then deleted', async () => {
  expect((await DELETE(request())).status).toBe(200);
  expect(calls).toEqual(['copy:report_templates_deleted', 'delete:report_templates']);
});

test('nothing is deleted when the copy fails', async () => {
  copyFails = true;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  expect((await DELETE(request())).status).toBe(500);
  expect(calls).toEqual([]);
});
