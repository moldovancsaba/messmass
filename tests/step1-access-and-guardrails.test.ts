import { NextRequest } from 'next/server';
import {
  extractFormulaVariableNames,
  findUnknownFormulaVariables,
} from '@/lib/formulaVariableGuard';

jest.mock('@/lib/auth', () => ({
  getAdminUser: jest.fn(),
}));

import { getAdminUser } from '@/lib/auth';
import { POST as mergePost } from '@/app/api/admin/variables/merge/route';

describe('Step 1 guard rails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/admin/variables/merge (disabled destructive tool)', () => {
    it('returns 401 when unauthenticated', async () => {
      (getAdminUser as jest.Mock).mockResolvedValue(null);
      const req = new NextRequest('http://localhost/api/admin/variables/merge', {
        method: 'POST',
        body: JSON.stringify({ merges: [], dryRun: false }),
      });
      const res = await mergePost(req);
      expect(res.status).toBe(401);
    });

    it('returns 410 TOOL_DISABLED even for admins', async () => {
      (getAdminUser as jest.Mock).mockResolvedValue({ id: 'a1', role: 'superadmin', email: 'admin@example.com' });
      const req = new NextRequest('http://localhost/api/admin/variables/merge', {
        method: 'POST',
        body: JSON.stringify({ merges: [{ canonical: 'female', legacy: ['Woman'], rule: 'copy' }], dryRun: false }),
      });
      const res = await mergePost(req);
      expect(res.status).toBe(410);
      const body = await res.json();
      expect(body.code).toBe('TOOL_DISABLED');
    });
  });

  describe('Formula variable existence guard', () => {
    it('extracts bracketed and stats.prefixed variables while ignoring content slots', () => {
      const vars = extractFormulaVariableNames(
        '([female] + [stats.male]) / [totalFans] + [MEDIA:hero-logo] + [reportImage1] + stats.selfies'
      );
      expect(vars.sort()).toEqual(['female', 'male', 'selfies', 'totalFans']);
    });

    it('flags unknown variable names in active charts and ignores inactive charts by default', () => {
      const issues = findUnknownFormulaVariables(
        [
          {
            chartId: 'gender-chart',
            title: 'Gender',
            isActive: true,
            elements: [
              { label: 'Female', formula: '[female]' },
              { label: 'Typo', formula: '[femlae] + [allImages]' },
            ],
          },
          {
            chartId: 'inactive-chart',
            title: 'Archived',
            isActive: false,
            elements: [{ label: 'Old', formula: '[doesNotExist]' }],
          },
        ],
        ['female', 'male']
      );

      expect(issues).toHaveLength(1);
      expect(issues[0].chartId).toBe('gender-chart');
      expect(issues[0].unknownVariables).toEqual(['femlae']);
    });
  });
});
