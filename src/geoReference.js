// UTM no plano horizontal. O GPS de navegação é aproximado. A transformação
// WGS 84 ↔ SIRGAS usa deslocamento nulo, sem corrigir época nem altitude.
const DEG = Math.PI / 180;
const FALSE_EASTING = 500000;
const K0 = 0.9996;
const ZONE_EPSILON = 1e-8;

function utm(datum, zone, hemisphere) {
  const south = hemisphere === 'S';
  const legacy = datum === 'SIRGAS';
  const wgs = datum === 'WGS 84';
  if (wgs ? (zone < 1 || zone > 60) : (zone < 17 || zone > (south ? 25 : 22))) return null;
  // Civil 3D distingue SA-SIR de SIRGAS2000.UTM. Não atribuir uma época
  // (nem um EPSG do SIRGAS 2000) ao desenho que só declara SIRGAS.
  const base = wgs ? (south ? 32700 : 32600) : (south ? 31960 : 31954);
  return {
    code: legacy ? 'SA-SIR-' + zone + hemisphere : 'EPSG:' + (base + zone),
    label: datum + ' / UTM ' + zone + hemisphere,
    zone, hemisphere, datum, epochUnknown: legacy
  };
}

// Reconhecer somente referências explícitas, nunca inferir o fuso pelas coordenadas.
export function resolveCRS(ref) {
  if (ref?.coordinateMode !== undefined && ref.coordinateMode !== 'meters') return null;
  const raw = typeof ref === 'string' ? ref : (ref?.crs || ref?.fieldCrs);
  if (typeof raw !== 'string') return null;
  const name = raw.trim().toUpperCase();
  const epsg = /^EPSG\s*:?\s*(\d{5})$/.exec(name);
  if (epsg) {
    const id = Number(epsg[1]);
    if (id >= 31977 && id <= 31985) return utm('SIRGAS 2000', id - 31960, 'S');
    if (id >= 31971 && id <= 31976) return utm('SIRGAS 2000', id - 31954, 'N');
    if (id >= 32601 && id <= 32660) return utm('WGS 84', id - 32600, 'N');
    if (id >= 32701 && id <= 32760) return utm('WGS 84', id - 32700, 'S');
    return null;
  }
  // Separadores entre palavras são comuns no WKT. Não juntar, por exemplo,
  // "2.3S" em "23S" ao tratar um código malformado.
  const alias = /^(SA ?SIR|SIRGAS ?2000 ?UTM|WGS ?(?:19)?84 ?UTM|UTM ?84) ?(?:(?:ZONE|ZONA|FUSO) ?)?(\d{1,2}) ?([SN])$/.exec(name.replace(/[\s_./-]+/g, ' '));
  if (!alias) return null;
  const datum = alias[1].startsWith('SA') ? 'SIRGAS' : alias[1].startsWith('SIRGAS') ? 'SIRGAS 2000' : 'WGS 84';
  return utm(datum, Number(alias[2]), alias[3]);
}

// A confirmed field reference participates in the same compatibility
// checks as an original CRS. Preserve exact unknown codes without guessing.
export function conflictingCRS(a,b) {
  if (!a||!b||a===b) return false;
  const first=resolveCRS(a);
  return !first||first.code!==resolveCRS(b)?.code;
}

function pair(point) {
  if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
    throw Error('Informe duas coordenadas numéricas válidas.');
  }
  return point;
}

function checkPlan(ref) {
  if (ref?.coordinateMode !== 'meters' || !Number.isFinite(ref.minX) || !Number.isFinite(ref.minY)) {
    throw Error('A planta precisa de uma referência de origem em metros.');
  }
  const {scale, ratio, metersPerUnit} = ref;
  if (!Number.isFinite(scale) || scale <= 0 || (ratio !== undefined && ratio !== 1)
    || (metersPerUnit !== undefined && (!Number.isFinite(metersPerUnit) || Math.abs(metersPerUnit * scale - 1) > 1e-8))) {
    throw Error('A escala da planta é inválida ou incompatível com a referência métrica.');
  }
}

// Mesma origem e inversão do eixo Y de prepareCadImport e importGeoJSON.
export function metersToPlan(ref, point) {
  checkPlan(ref);
  const [e, n] = pair(point);
  return pair([60 + (e - ref.minX) * ref.scale, 740 - (n - ref.minY) * ref.scale]);
}

export function planToMeters(ref, point) {
  checkPlan(ref);
  const [x, y] = pair(point);
  return pair([ref.minX + (x - 60) / ref.scale, ref.minY + (740 - y) / ref.scale]);
}

// Transversa de Mercator, série de Krüger até n^4, restrita ao fuso UTM.
// https://proj.org/en/stable/operations/projections/tmerc.html
function ellipsoid(inverseFlattening) {
  const f = 1 / inverseFlattening;
  const n = f / (2 - f);
  const n2 = n * n, n3 = n2 * n, n4 = n3 * n;
  return {
    eccentricity: Math.sqrt(f * (2 - f)),
    radius: K0 * 6378137 / (1 + n) * (1 + n2 / 4 + n4 / 64),
    alpha: [
      n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180,
      13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440,
      61 * n3 / 240 - 103 * n4 / 140,
      49561 * n4 / 161280
    ],
    beta: [
      n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360,
      n2 / 48 + n3 / 15 - 437 * n4 / 1440,
      17 * n3 / 480 - 37 * n4 / 840,
      4397 * n4 / 161280
    ]
  };
}
const GRS80 = ellipsoid(298.257222101);
const WGS84 = ellipsoid(298.257223563);

function projection(ref) {
  const crs = resolveCRS(ref);
  if (!crs) throw Error('O GPS exige uma referência UTM compatível, com datum, fuso e hemisfério.');
  if (['scale', 'minX', 'minY', 'ratio', 'metersPerUnit'].some(key => ref[key] !== undefined)) checkPlan(ref);
  return {
    ellipsoid: crs.datum === 'WGS 84' ? WGS84 : GRS80,
    meridian: crs.zone * 6 - 183,
    falseNorthing: crs.hemisphere === 'S' ? 1e7 : 0
  };
}

function checkGPS({meridian, falseNorthing}, latitude, longitude) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || latitude < (falseNorthing ? -80 : 0) - ZONE_EPSILON
    || latitude > (falseNorthing ? 0 : 84) + ZONE_EPSILON
    || Math.abs(longitude - meridian) > 3 + ZONE_EPSILON) {
    throw Error('Coordenadas inválidas ou fora do fuso e hemisfério da planta.');
  }
}

function kruger(xi, eta, coefficients, sign) {
  let north = xi, east = eta;
  for (let j = 1; j <= coefficients.length; j++) {
    const a = sign * coefficients[j - 1];
    north += a * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    east += a * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  return [north, east];
}

export function projectGPS(ref, position) {
  const p = projection(ref);
  const {latitude, longitude} = position || {};
  checkGPS(p, latitude, longitude);
  const {eccentricity: e, radius, alpha} = p.ellipsoid;
  const phi = latitude * DEG, lambda = (longitude - p.meridian) * DEG;
  const t = Math.sinh(Math.asinh(Math.tan(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(lambda));
  const eta = Math.asinh(Math.sin(lambda) / Math.hypot(t, Math.cos(lambda)));
  const [north, east] = kruger(xi, eta, alpha, 1);
  return [FALSE_EASTING + radius * east, p.falseNorthing + radius * north];
}

export function unprojectGPS(ref, point) {
  const p = projection(ref);
  const [easting, northing] = pair(point);
  if (easting < 100000 || easting > 900000 || northing < 0 || northing > 1e7) {
    throw Error('Coordenadas fora do intervalo UTM. Confira a origem e a unidade da planta.');
  }
  const {eccentricity: e, radius, beta} = p.ellipsoid;
  const [xi, eta] = kruger((northing - p.falseNorthing) / radius, (easting - FALSE_EASTING) / radius, beta, -1);
  const longitude = p.meridian + Math.atan2(Math.sinh(eta), Math.cos(xi)) / DEG;
  const q = Math.asinh(Math.sin(xi) / Math.hypot(Math.sinh(eta), Math.cos(xi)));
  // Recuperar a latitude geodésica a partir da latitude conforme.
  let phi = Math.atan(Math.sinh(q));
  for (let i = 0; i < 8; i++) phi = Math.atan(Math.sinh(q + e * Math.atanh(e * Math.sin(phi))));
  const latitude = phi / DEG;
  checkGPS(p, latitude, longitude);
  return {latitude, longitude};
}
