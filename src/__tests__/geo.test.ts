import type { DataFrame } from '@grafana/data';
import { extractLocations, parseLocationsText, shapeCoordinates } from '../core/geo';
import { getDefaultMapOptions, normalizeMapOptions } from '../core/flowchart';

const frame = (rows: Array<[string, number, number]>): DataFrame =>
  ({
    refId: 'A',
    length: rows.length,
    fields: [
      { name: 'host', type: 'string', config: {}, values: rows.map((r) => r[0]) },
      { name: 'lat', type: 'number', config: {}, values: rows.map((r) => r[1]) },
      { name: 'lon', type: 'number', config: {}, values: rows.map((r) => r[2]) },
    ],
  }) as unknown as DataFrame;

describe('parseLocationsText', () => {
  it('parses ; , and tab separators and decimal commas', () => {
    const r = parseLocationsText('a;40.4;-3.7\nb,38.7,-9.1\nc\t41,5\t2,1\nd;1,5;2,5');
    expect(r.invalid).toEqual([]);
    expect(r.points).toEqual([
      { name: 'a', lat: 40.4, lon: -3.7 },
      { name: 'b', lat: 38.7, lon: -9.1 },
      { name: 'c', lat: 41.5, lon: 2.1 },
      { name: 'd', lat: 1.5, lon: 2.5 },
    ]);
  });

  it('ignores empty lines, comments and a header, reports invalid line numbers', () => {
    const r = parseLocationsText('host;lat;lon\n\n# comment\na;1;2\nb;abc;2\nc;95;2\nd;1\ne;1;2;3\n;1;2\nf;3;4');
    expect(r.points.map((p) => p.name)).toEqual(['a', 'f']);
    expect(r.invalid).toEqual([5, 6, 7, 8, 9]);
  });

  it('a non numeric line after the first data line is invalid, not a header', () => {
    expect(parseLocationsText('a;1;2\nhost;lat;lon').invalid).toEqual([2]);
  });

  it('rejects ambiguous comma lines and handles CRLF; last duplicate wins', () => {
    const r = parseLocationsText('a,40,41,-3,7\r\nB;1;2\r\nb;3;4');
    expect(r.invalid).toEqual([1]);
    expect(r.points).toEqual([{ name: 'b', lat: 3, lon: 4 }]);
  });

  it('empty text gives nothing', () => {
    expect(parseLocationsText('')).toEqual({ points: [], invalid: [] });
  });
});

describe('extractLocations merge', () => {
  it('query rows win over pasted rows, pasted add the others', () => {
    const opts = { ...getDefaultMapOptions(), locations: 'SRV1;1;1\nsrv2;2;2' };
    const r = extractLocations([frame([['srv1', 10, 10]])], opts);
    expect(r.byName.get('srv1')).toMatchObject({ lat: 10, lon: 10 });
    expect(r.byName.get('srv2')).toMatchObject({ lat: 2, lon: 2 });
    expect(r.points).toHaveLength(2);
    expect(r.error).toBeNull();
  });

  it('works without any query data and reports invalid lines', () => {
    const r = extractLocations([], { ...getDefaultMapOptions(), locations: 'a;1;2\nbad' });
    expect(r.points).toHaveLength(1);
    expect(r.error).toBeNull();
    expect(r.invalidLines).toEqual([2]);
  });

  it('keeps the query error when nothing is pasted', () => {
    const r = extractLocations([], getDefaultMapOptions());
    expect(r.error).toBeTruthy();
    expect(r.invalidLines).toEqual([]);
  });
});

describe('shapeCoordinates', () => {
  const attrs = (o: Record<string, string>) => (n: string) => (n in o ? o[n] : null);
  it('needs both valid properties', () => {
    expect(shapeCoordinates(attrs({ lat: '40,4', lon: '-3.7' }), 'lat', 'lon')).toEqual({ lat: 40.4, lon: -3.7 });
    expect(shapeCoordinates(attrs({ lat: '40' }), 'lat', 'lon')).toBeNull();
    expect(shapeCoordinates(attrs({ lat: '100', lon: '1' }), 'lat', 'lon')).toBeNull();
    expect(shapeCoordinates(attrs({ lat: 'x', lon: '1' }), 'lat', 'lon')).toBeNull();
    expect(shapeCoordinates(attrs({ la: '1', lo: '2' }), 'la', 'lo')).toEqual({ lat: 1, lon: 2 });
    expect(shapeCoordinates(attrs({ lat: '1', lon: '2' }), '', 'lon')).toBeNull();
  });
});

describe('map options normalization', () => {
  it('fills defaults for old options', () => {
    const m = normalizeMapOptions({ enabled: true, matchBy: 'id', offsets: {} });
    expect(m.locations).toBe('');
    expect(m.latProperty).toBe('lat');
    expect(m.lonProperty).toBe('lon');
    expect(m.matchBy).toBe('id');
  });
  it('validates types', () => {
    const m = normalizeMapOptions({ locations: 5, latProperty: '  ', lonProperty: ' y ' });
    expect(m.locations).toBe('');
    expect(m.latProperty).toBe('lat');
    expect(m.lonProperty).toBe('y');
    expect(normalizeMapOptions({ locations: 'a;1;2' }).locations).toBe('a;1;2');
    expect(normalizeMapOptions(null).latProperty).toBe('lat');
  });
});
