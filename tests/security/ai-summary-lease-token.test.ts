import { ObjectId } from 'mongodb';

describe('ai_analysis_summaries distributed leasing (INV-003)', () => {
  it('acquires and commits leasing tokens with monotonic versioning during rebuild', async () => {
    const eventId = new ObjectId().toHexString();
    const findOneAndUpdate = jest.fn<any, any[]>(async () => ({ value: { eventId, version: 1 } }));
    const updateOne = jest.fn<any, any[]>(async () => ({ matchedCount: 1, modifiedCount: 1 }));
    const summariesCollection = { findOneAndUpdate, updateOne };

    const photosCollection = {
      aggregate: () => ({ toArray: async () => [] }), // no name was read from these photos
      find: () => ({
        toArray: async () => [],
      }),
    };

    const projectsCollection = {
      findOne: async () => ({ _id: new ObjectId(eventId), stats: {} }),
    };

    const fakeDb = {
      collection: (name: string) => {
        if (name === 'ai_analysis_summaries') return summariesCollection;
        if (name === 'fanmass_camera_photo_analyses') return photosCollection;
        if (name === 'projects') return projectsCollection;
        if (name === 'variables_metadata') return { find: () => ({ toArray: async () => [] }), insertMany: jest.fn(), bulkWrite: jest.fn(async () => ({})) };
        if (name === 'analytics_variables') return { find: () => ({ toArray: async () => [] }), insertMany: jest.fn() };
        if (name === 'fanmass_evidence') return { find: () => ({ toArray: async () => [] }) };
        throw new Error(`Unexpected collection: ${name}`);
      },
    };

    jest.doMock('@/lib/fanmassIntegration', () => ({
      __esModule: true,
      getDb: jest.fn(async () => fakeDb),
      nowIso: jest.fn(() => new Date().toISOString()),
    }));

    jest.doMock('@/lib/fanmassMapping', () => ({
      __esModule: true,
      pushEventStats: jest.fn(async () => {}),
    }));

    const { rebuildFanmassPhotoEventSummary } = await import('@/lib/fanmassPhotoAnalyses');

    const result = await rebuildFanmassPhotoEventSummary(eventId);
    expect(result.eventId).toBe(eventId);

    // Verify findOneAndUpdate was called with leasing query
    expect(findOneAndUpdate).toHaveBeenCalled();
    const [leaseFilter, leaseUpdate] = findOneAndUpdate.mock.calls[0];
    expect(leaseFilter.eventId).toBe(eventId);
    expect(leaseUpdate.$set.calculationStatus).toBe('in_progress');
    expect(typeof leaseUpdate.$set.leaseToken).toBe('string');
    expect(leaseUpdate.$inc.version).toBe(1);

    // Verify updateOne completed the calculation with lease release and version increment
    expect(updateOne).toHaveBeenCalled();
    const [commitFilter, commitUpdate] = updateOne.mock.calls[0];
    expect(commitFilter.eventId).toBe(eventId);
    expect(commitUpdate.$set.calculationStatus).toBe('completed');
    expect(typeof commitUpdate.$set.leaseToken).toBe('string');
    expect(commitUpdate.$inc.version).toBe(1);
  });
});

describe('ai_analysis_summaries lease is honoured (audit CS-024)', () => {
  async function rebuildWith(leaseResult: unknown, holder: unknown) {
    jest.resetModules();
    const eventId = new ObjectId().toHexString();
    const updateOne = jest.fn(async () => ({ matchedCount: 1, modifiedCount: 1 }));
    const summaries = { findOneAndUpdate: jest.fn(async () => leaseResult), findOne: jest.fn(async () => holder), updateOne };
    const fakeDb = {
      collection: (name: string) => {
        if (name === 'ai_analysis_summaries') return summaries;
        if (name === 'fanmass_camera_photo_analyses') return { aggregate: () => ({ toArray: async () => [] }), find: () => ({ toArray: async () => [] }) };
        if (name === 'projects') return { findOne: async () => ({ _id: new ObjectId(eventId), stats: {} }) };
        return { find: () => ({ toArray: async () => [] }), insertMany: jest.fn(), bulkWrite: jest.fn(async () => ({})) };
      },
    };
    jest.doMock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(async () => fakeDb), nowIso: () => new Date().toISOString() }));
    jest.doMock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn(async () => {}) }));
    const { rebuildFanmassPhotoEventSummary } = await import('@/lib/fanmassPhotoAnalyses');
    return { eventId, updateOne, run: () => rebuildFanmassPhotoEventSummary(eventId) };
  }

  it('answers 503 and writes nothing while another rebuild holds the lease', async () => {
    const { run, updateOne } = await rebuildWith(null, { _id: 'x' });
    await expect(run()).rejects.toMatchObject({ status: 503, code: 'SUMMARY_REBUILD_BUSY' });
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('goes on and creates the summary when there is none yet (no document, no holder)', async () => {
    const { run, updateOne, eventId } = await rebuildWith(null, null);
    expect((await run()).eventId).toBe(eventId);
    expect(updateOne).toHaveBeenCalledTimes(1);
  });
});
