import { describe, expect, it } from 'vitest';
import { evaluateCatalogCompatibility } from '../../../src/renderer/utils/catalog/catalog-compatibility';
import type { CatalogAppItem } from '../../../src/shared/core/ipc';

const app: CatalogAppItem = {
  id: 'erpnext',
  name: 'ERPNext',
  description: 'ERP app',
  source: 'https://github.com/frappe/erpnext',
  version: '15.0.0',
  category: 'applications',
  compatibility: {
    minimumFrappeVersion: '15.0.0',
    maximumFrappeVersion: '15.2.0',
    
  },
};

describe('catalog compatibility', () => {


  it('blocks older frappe versions', () => {
    const result = evaluateCatalogCompatibility(app, { frappeVersion: '14.0.0' });

    expect(result.status).toBe('blocked');
  });

  it('warns when frappe version exceeds validated range', () => {
    const result = evaluateCatalogCompatibility(app, { frappeVersion: '16.0.0' });

    expect(result.status).toBe('blocked');
    expect(result.isCompatible).toBe(false);
  });
});
