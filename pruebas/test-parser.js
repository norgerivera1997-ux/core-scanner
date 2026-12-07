// Pruebas de las reglas del escáner: node pruebas/test-parser.js
// Cada caso es texto como lo devuelve el lector de letras (con sus errores típicos) y lo que debe salir.
// Los nombres son inventados.
const P = require('../parser.js');
const cases = [
  // FedEx: la cajita del formulario junto a TRK# sale como basura
  { text: 'To\nJOSE THOMAS GEOAIR\n10900 NW 146TH ST\nHIALEAH FL 33018\nTRK#1_] 8600 5808 7998\nXH OPFA MIAA', sup: 'Fedex', trk: '860058087998', group: 'GEO' },
  { text: 'TRK#21_) 3853 5496 5681\nFedEx Ground', sup: 'Fedex', trk: '385354965681' },
  { text: 'TRK# 0201 3858 0855 4633\nFEDEX', sup: 'Fedex', trk: '385808554633' },
  // FedEx: solo se leyó el número largo de abajo
  { text: 'XH OPFA\n9632 5759 1 836 236 1078 852 8600 5808 7998\n', sup: 'Fedex', trk: '860058087998' },
  // FedEx: un número mal leído (no pasa la verificación) → marcado para revisar
  { text: 'TRK# 3853 5496 5687\nFedEx', sup: 'Fedex', trk: '385354965687', bad: true },
  // …y si en otra lectura sale bien, gana la buena
  { text: 'TRK# 3853 5496 5687\nFedEx\nTRK# 3853 5496 5681', sup: 'Fedex', trk: '385354965681' },
  // UPS: la Z leída como 2
  { text: 'UPS 2ND DAY AIR\nTRACKING #: 12 999 AA1 01 2345 6784\nBILLING: P/P', sup: 'Ups', trk: '1Z999AA10123456784' },
  { text: 'UPS GROUND\nTRACKING #: 1Z 999 AA1 01 2345 678A', sup: 'Ups', trk: '' , allowAnyTrk: true },
  // USPS (22 dígitos) y DHL eCommerce (9241…19)
  { text: 'USPS GROUND ADVANTAGE\nUSPS TRACKING # EP\n9219 7904 1642 2200 1381 65', sup: 'USPS', trk: '9219790416422200138165' },
  { text: 'BOUND PRINTED MATTER\n9241 9904 2281 6103 0384 19', sup: 'USPS', trk: '9241990422816103038419' },
  { text: 'USPS GROUND ADVANTAGE\n9219 7904 1642 2200 1381 66', sup: 'USPS', trk: '9219790416422200138166', bad: true },
  // OnTrac impreso
  { text: 'SHIP TO:\nRAJESH SINGH\nJALEX AIR\n10900 NW 146TH ST\nD14504805560698', sup: 'ONTRAC', trk: 'D14504805560698', group: 'JALEX' },
  // Veho sin leer la palabra "veho"
  { text: 'Deliver to:\nDEONARINE MOHAMED PBM AIR\n10900 NW 146TH ST\nCARTON 5545919981\n6a3bf9232cdf287ea', sup: 'Veho', trk: '6a3bf9232cdf287ea', group: 'PBM' },
  // Amazon
  { text: 'amazon\nSHIP TO:\nROHAN WILLIAMS JALEX\n10900 NW 146TH ST\nTBA016613186091', sup: 'Amazon.com', trk: 'TBA016613186091', group: 'JALEX' },
  // GOFO, SpeedX, LaserShip
  { text: 'GOFO\nGFUS68616754529708', sup: 'Gofo Express', trk: 'GFUS68616754529708' },
  { text: 'SPEEDX\nSPXDFW965785261464', sup: 'SpeedX', trk: 'SPXDFW965785261464' },
  { text: 'LASERSHIP\n1LS737123951842', sup: 'Lasership', trk: '1LS737123951842' },
  // DHL Waybill
  { text: 'DHL EXPRESS WORLDWIDE\nWAYBILL 56 4665 8662', sup: 'DHL', trk: '5646658662' },
  // DHL: varios números juntos, el bueno es el del Waybill
  { codes: ['1234567890', '5646658662', 'JD014600006543210987'], text: 'DHL EXPRESS\nWAYBILL 56 4665 8662', sup: 'DHL', trk: '5646658662' },
  { text: 'DHL EXPRESS\nWaybill No.: 5646658662\nRef 1234567890', sup: 'DHL', trk: '5646658662' },
  // códigos de barras (lo más confiable) siguen mandando
  { codes: ['420330189241990422816103038419'], text: 'DHL eCommerce', sup: 'USPS', trk: '9241990422816103038419' },
  { codes: ['TBA337128845501'], text: '', sup: 'Amazon.com', trk: 'TBA337128845501' },
  // que una dirección no se confunda con UPS
  { text: 'SHIP TO:\n12 NW 146TH ST HIALEAH FL\nUPS GROUND', sup: 'Ups', trk: '' , allowAnyTrk: true },
];
let fail = 0;
for (const [i, c] of cases.entries()) {
  const r = P.parseLabel(c.codes || [], c.text, {});
  const errs = [];
  if (c.sup && r.supplier !== c.sup) errs.push(`supplier ${r.supplier} ≠ ${c.sup}`);
  if (!c.allowAnyTrk && r.tracking !== c.trk) errs.push(`tracking ${r.tracking} ≠ ${c.trk}`);
  if (c.allowAnyTrk && r.tracking && !r.trkBad && /^1Z/.test(r.tracking) && !P.trkCheck('Ups', r.tracking)) errs.push('UPS inválido aceptado ' + r.tracking);
  if (c.allowAnyTrk && /^12/.test(r.tracking || '')) errs.push('dirección leída como tracking: ' + r.tracking);
  if (!!c.bad !== !!r.trkBad) errs.push(`trkBad ${r.trkBad} ≠ ${!!c.bad}`);
  if (c.group && r.group !== c.group) errs.push(`grupo ${r.group} ≠ ${c.group}`);
  if (errs.length) { fail++; console.log(`✗ caso ${i}:`, errs.join(' · ')); }
}
// dígitos de verificación con números reales
for (const t of ['385354965681', '385808554633', '860058087998']) if (!P.trkCheck('Fedex', t)) { fail++; console.log('✗ FedEx real no pasa:', t); }
for (const t of ['9219790416422200138165', '9241990422816103038419']) if (!P.trkCheck('USPS', t)) { fail++; console.log('✗ USPS real no pasa:', t); }
if (!P.trkCheck('Ups', '1Z999AA10123456784')) { fail++; console.log('✗ UPS de ejemplo no pasa'); }
console.log(fail ? `${fail} fallos` : `✓ ${cases.length} casos bien`);
process.exit(fail ? 1 : 0);
