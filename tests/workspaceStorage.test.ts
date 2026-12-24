import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteDissection,
  deleteProject,
  listDissections,
  listProjects,
  loadDissection,
  loadProject,
  resetInMemoryWorkspaceStorage,
  saveDissection,
  saveProject,
} from '../src/services/workspaceStorage';
import type { DissectionRecord, WorkspaceProjectDocument } from '../src/types/workspace';

function makeProject(id: string, name: string, updatedAt: string): WorkspaceProjectDocument {
  return {
    id,
    name,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt,
    themeId: 'ocean_slate',
    pageCount: 2,
    tableCount: 3,
    measureCount: 6,
    sourceOrigin: 'demo',
    selectedTemplateIds: ['executive_overview'],
    dataMode: 'inline_embedded',
    extractConformedDims: true,
    wizardStep: 4,
    cleaningPlan: null,
    rawTables: {},
    blueprint: null,
  };
}

function makeDissection(id: string, sourceName: string, archivedAt: string): DissectionRecord {
  return {
    id,
    sourceName,
    sourceFormat: 'pbip',
    archivedAt,
    pageCount: 1,
    visualCount: 5,
    tableCount: 2,
    measureCount: 4,
    hasPreservedSemanticFiles: true,
    report: {
      sourceName,
      sourceFormat: 'pbip',
      modelAvailability: 'pbip_tmdl',
      pages: [],
      tables: [],
      relationships: [],
      measures: [],
      customVisuals: [],
      referencedFields: [],
      stats: { pageCount: 1, visualCount: 5, tableCount: 2, measureCount: 4, relationshipCount: 1 },
    },
    preservedSemanticFiles: [{ path: 'Demo.SemanticModel/definition/model.tmdl', content: 'model Model\n' }],
  };
}

describe('workspaceStorage (in-memory Node fallback)', () => {
  beforeEach(() => {
    resetInMemoryWorkspaceStorage();
  });

  it('performs full CRUD round-trip for projects sorted by updatedAt descending', async () => {
    expect(await listProjects()).toEqual([]);
    expect(await loadProject('missing_id')).toBeNull();

    const p1 = makeProject('proj_1', 'Older Project', '2026-12-21T10:00:00.000Z');
    const p2 = makeProject('proj_2', 'Newer Project', '2026-12-24T12:00:00.000Z');

    await saveProject(p1);
    await saveProject(p2);

    const listed = await listProjects();
    expect(listed.map((p) => p.id)).toEqual(['proj_2', 'proj_1']);

    const loaded = await loadProject('proj_1');
    expect(loaded).not.toBeNull();
    expect(loaded?.name).toBe('Older Project');

    // Update proj_1 timestamp to be newest
    await saveProject({ ...p1, name: 'Renamed Project', updatedAt: '2026-12-25T08:00:00.000Z' });
    const reListed = await listProjects();
    expect(reListed.map((p) => p.id)).toEqual(['proj_1', 'proj_2']);
    expect(reListed[0].name).toBe('Renamed Project');

    await deleteProject('proj_1');
    expect(await loadProject('proj_1')).toBeNull();
    expect((await listProjects()).map((p) => p.id)).toEqual(['proj_2']);
  });

  it('performs full CRUD round-trip for dissections sorted by archivedAt descending', async () => {
    expect(await listDissections()).toEqual([]);
    expect(await loadDissection('missing_diss')).toBeNull();

    const d1 = makeDissection('diss_1', 'First.pbip', '2026-12-20T09:00:00.000Z');
    const d2 = makeDissection('diss_2', 'Second.pbip', '2026-12-24T15:30:00.000Z');

    await saveDissection(d1);
    await saveDissection(d2);

    const listed = await listDissections();
    expect(listed.map((d) => d.id)).toEqual(['diss_2', 'diss_1']);
    expect(listed[0].hasPreservedSemanticFiles).toBe(true);

    const loaded = await loadDissection('diss_2');
    expect(loaded?.sourceName).toBe('Second.pbip');
    expect(loaded?.preservedSemanticFiles?.length).toBe(1);

    await deleteDissection('diss_2');
    expect(await loadDissection('diss_2')).toBeNull();
    expect((await listDissections()).map((d) => d.id)).toEqual(['diss_1']);
  });
});
