import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareCadImport} from '../src/cadImport.js';
import {resolveCRS, projectGPS, unprojectGPS, metersToPlan, planToMeters} from '../src/geoReference.js';

const base = {coordinateMode:'meters', minX:233300, minY:7923600, ratio:1, scale:2, metersPerUnit:0.5, crs:'SA-SIR-23S'};
const point = [233328.1801668354, 7923683.49467447];
const gps = {latitude:-18.761356345274738, longitude:-47.52946029246278};
const near = (a, b, tolerance) => assert.ok(Math.abs(a - b) <= tolerance, a + ' ≠ ' + b);

test('a referência do Civil 3D conserva o datum original e distingue a identificação explícita do SIRGAS 2000', () => {
  const civil = resolveCRS(base);
  assert.equal(civil.code, 'SA-SIR-23S');
  assert.equal(civil.epochUnknown, true);
  assert.equal(civil.zone, 23);
  assert.equal(civil.hemisphere, 'S');
  for (const crs of ['EPSG:31983', 'sirgas2000.utm-23s', 'SIRGAS 2000 / UTM zone 23S', 'SIRGAS_2000_UTM_Zone_23S']) {
    const ref = resolveCRS({...base, crs});
    assert.equal(ref.code, 'EPSG:31983');
    assert.equal(ref.epochUnknown, false);
    assert.equal(ref.datum, 'SIRGAS 2000');
  }
  assert.equal(resolveCRS('UTM84-23S').code, 'EPSG:32723');
  assert.equal(resolveCRS('WGS 84 / UTM zone 20N').code, 'EPSG:32620');
  assert.equal(resolveCRS('WGS_1984_UTM_Zone_23S').code, 'EPSG:32723');
  assert.equal(resolveCRS('SIRGAS 2000 / UTM zona 18N').code, 'EPSG:31972');
});

test('não deduz o sistema por extensão, fuso isolado, datum errado ou nome parcial', () => {
  for (const crs of [null, '', undefined, 31983, 'EPSG:4326', 'EPSG:4674', 'UTM 23S', 'SA69-23S',
    'SAD69 / UTM 23S', 'SIRGAS 2000', 'SA-SIR-23', 'SA-SIR-23N', 'SIRGAS2000.UTM-26S',
    'WGS84 UTM 0N', 'WGS84 UTM 2.3S', 'EPSG:32761', 'local EPSG:31983', 'EPSG:31983 (em pés)']) {
    const ref = {...base, crs};
    assert.equal(resolveCRS(ref), null);
    assert.throws(() => projectGPS(ref, gps));
    assert.throws(() => unprojectGPS(ref, point));
  }
  assert.equal(resolveCRS(null), null);
});

test('projeções direta e inversa coincidem com pontos de controle calculados no PROJ', () => {
  // pyproj 3.8: Transformer.from_crs(4326, epsg, always_xy=True).transform(lon, lat)
  const controls = [
    ['SA-SIR-23S', gps.longitude, gps.latitude, ...point],
    ['EPSG:31983', -47.5, -18.75, 236418.0024119052, 7924984.866755689],
    ['EPSG:31983', -48, -18.9, 183947.29150819464, 7907555.364163997],
    ['EPSG:31983', -42, -34, 777091.2954756005, 6233785.284004416],
    ['EPSG:31983', -45, 0, 500000, 10000000],
    ['EPSG:31972', -74, 4, 611011.3296834811, 442194.9724938413],
    ['EPSG:32620', -61.35, 2.77, 683416.0011977481, 306298.279843418],
    ['EPSG:32723', -46.63, -23.55, 333624.18124426925, 7394647.5220534885]
  ];
  for (const [crs, longitude, latitude, e, n] of controls) {
    const [easting, northing] = projectGPS({crs}, {longitude, latitude});
    near(easting, e, 0.0001);
    near(northing, n, 0.0001);
    const inverse = unprojectGPS(crs, [e, n]);
    near(inverse.latitude, latitude, 1e-9);
    near(inverse.longitude, longitude, 1e-9);
  }
});

test('o ponto GPS coincide com o vértice CAD, inclusive após a inversão de Y', () => {
  const points = [point, [point[0] + 500, point[1] - 50], [point[0] + 750, point[1] + 300]];
  const {mapReference, details} = prepareCadImport({sections:[]}, {
    format:'dwg', crs:base.crs, features:[{id:'1', name:'Rua', layer:'Viário', points}]
  });
  for (const [i, xy] of details[0].points.entries()) {
    assert.deepEqual(metersToPlan(mapReference, points[i]), xy);
    const [e, n] = planToMeters(mapReference, xy);
    near(e, points[i][0], 1e-8);
    near(n, points[i][1], 1e-8);
  }
  const [x, y] = metersToPlan(mapReference, projectGPS(mapReference, gps));
  near(x, details[0].points[0][0], 1e-5);
  near(y, details[0].points[0][1], 1e-5);
});

test('a planta métrica local funciona sem datum, sem habilitar GPS', () => {
  const local = {...base, crs:null, minX:10, minY:-20};
  assert.deepEqual(metersToPlan(local, [30, 10]), [100, 680]);
  assert.deepEqual(planToMeters(local, [100, 680]), [30, 10]);
  assert.throws(() => projectGPS(local, gps));
});

test('referência espacial e escala inválidas impedem sobreposições enganosas', () => {
  for (const patch of [{scale:0}, {scale:Infinity}, {scale:-1}, {scale:'2'}, {minX:null}, {minY:NaN},
    {ratio:0.8}, {metersPerUnit:3}, {coordinateMode:'geographic'}, {coordinateMode:'unscaled'}]) {
    const ref = {...base, ...patch};
    assert.throws(() => metersToPlan(ref, point));
    assert.throws(() => planToMeters(ref, [1, 1]));
    assert.throws(() => projectGPS(ref, gps));
    assert.throws(() => unprojectGPS(ref, point));
  }
  for (const bad of [null, [], [0], ['1', 3], [NaN, 1], [2, -Infinity]]) {
    assert.throws(() => metersToPlan(base, bad));
    assert.throws(() => planToMeters(base, bad));
    assert.throws(() => unprojectGPS(base, bad));
  }
});

test('GPS rejeita coordenadas trocadas, fora do fuso ou no hemisfério errado', () => {
  for (const pos of [null, {}, {latitude:null}, {latitude:NaN}, {latitude:1}, {latitude:-81},
    {longitude:'-45'}, {longitude:-49}, {longitude:-41.99}, {longitude:-18, latitude:-47}]) {
    assert.throws(() => projectGPS(base, pos && Object.keys(pos).length ? {...gps, ...pos} : pos));
  }
  for (const bad of [[1, 1], [point[1], point[0]], [110000, 7923683], [500000, 600000], [500000, 10000001]]) {
    assert.throws(() => unprojectGPS(base, bad));
  }
});

test('o CAD rejeita um novo arquivo incompatível com a projeção confirmada para campo',()=>{
  const data={sections:[],mapReference:{...base,crs:null,fieldCrs:'EPSG:31983'}};
  const drawing={format:'dwg',crs:'SA-SIR-23S',features:[{id:'1',name:'Rua',layer:'Viário',
    points:[point,[point[0]+12,point[1]+20]]}]};
  assert.throws(()=>prepareCadImport(data,drawing),/coordenadas informados são diferentes/);
  assert.throws(()=>prepareCadImport(data,{...drawing,crs:'EPSG:31982'}),/coordenadas informados são diferentes/);
  assert.equal(prepareCadImport(data,{...drawing,crs:'SIRGAS2000.UTM-23S'}).mapReference.crs,'SIRGAS2000.UTM-23S');
});
