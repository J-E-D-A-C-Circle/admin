import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAssetIdParts,
  computeNextAssetId,
  decodeAssetIdParam,
  extractAssetIdFromQr,
} from '../asset-id-format.ts';

describe('formatAssetIdParts & computeNextAssetId', () => {
  it('maps HQ-CAN to HQ and formats 001/26', () => {
    const { prefix, yearPart } = formatAssetIdParts({
      stationCode: 'HQ-CAN',
      categoryCode: 'IT',
      subcategoryCode: 'LAP',
      acquisitionDate: '2026-04-15',
    });
    assert.equal(prefix, 'DVLA/HQ/IT/LAP/');
    assert.equal(yearPart, '26');
    assert.equal(computeNextAssetId([], prefix, yearPart), 'DVLA/HQ/IT/LAP/001/26');
  });

  it('preserves non-HQ station codes and increments past gaps', () => {
    const { prefix, yearPart } = formatAssetIdParts({
      stationCode: 'GAR-37',
      categoryCode: 'ELE',
      subcategoryCode: 'GEN',
      acquisitionDate: '2027-01-10',
    });
    const next = computeNextAssetId(
      [
        'DVLA/GAR-37/ELE/GEN/001/27',
        'DVLA/GAR-37/ELE/GEN/005/27',
        'DVLA/GAR-37/ELE/GEN/009/26', // different year ignored
      ],
      prefix,
      yearPart,
    );
    assert.equal(next, 'DVLA/GAR-37/ELE/GEN/006/27');
  });

  it('falls back to derived name codes when station/category codes are missing', () => {
    const { prefix, yearPart } = formatAssetIdParts({
      stationCode: null,
      stationName: 'Tamale',
      categoryCode: '',
      categoryName: 'Furniture',
      subcategoryCode: null,
      subcategoryName: 'Chair',
      acquisitionDate: '2026-08-01',
    });
    assert.equal(computeNextAssetId([], prefix, yearPart), 'DVLA/TAM/FUR/CHA/001/26');
  });

  it('expands naturally past 999', () => {
    const next = computeNextAssetId(['DVLA/HQ/IT/LAP/999/26'], 'DVLA/HQ/IT/LAP/', '26');
    assert.equal(next, 'DVLA/HQ/IT/LAP/1000/26');
  });
});

describe('decodeAssetIdParam', () => {
  it('decodes raw, single-encoded, and double-encoded slash IDs', () => {
    assert.equal(decodeAssetIdParam('DVLA/HQ/IT/LAP/001/26'), 'DVLA/HQ/IT/LAP/001/26');
    assert.equal(decodeAssetIdParam('DVLA%2FHQ%2FIT%2FLAP%2F001%2F26'), 'DVLA/HQ/IT/LAP/001/26');
    assert.equal(decodeAssetIdParam('DVLA%252FHQ%252FIT%252FLAP%252F001%252F26'), 'DVLA/HQ/IT/LAP/001/26');
  });
});

describe('extractAssetIdFromQr', () => {
  it('extracts encoded URLs, unencoded slash URLs, label URLs, and raw IDs', () => {
    assert.equal(
      extractAssetIdFromQr('https://dams.dvla.gov.gh/assets/DVLA%2FHQ%2FIT%2FLAP%2F001%2F26'),
      'DVLA/HQ/IT/LAP/001/26',
    );
    assert.equal(
      extractAssetIdFromQr('https://dams.dvla.gov.gh/assets/DVLA/HQ/IT/LAP/001/26'),
      'DVLA/HQ/IT/LAP/001/26',
    );
    assert.equal(
      extractAssetIdFromQr('https://dams.dvla.gov.gh/assets/DVLA/HQ/IT/LAP/001/26/label'),
      'DVLA/HQ/IT/LAP/001/26',
    );
    assert.equal(
      extractAssetIdFromQr('DVLA/HQ/IT/LAP/001/26'),
      'DVLA/HQ/IT/LAP/001/26',
    );
  });
});
