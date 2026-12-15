// ============================================================
// Actualización automática de precios: corre varias veces por día en GitHub
// (.github/workflows/actualizar-precios.yml), que baja el CSV del link de
// OneDrive guardado en el secreto LISTA_CSV_URL y se lo pasa a este script.
//
// Lee el CSV de OneDrive (listapre;codigo;precio, precio SIN IVA) y actualiza
// el precio de los productos que ya están publicados en productos.json.
// Los códigos del CSV que no están en la página se ignoran (el CSV no trae
// detalle, rubro ni estado). Si cambió algún precio: pone la fecha de hoy,
// hace commit y push → GitHub Pages publica, y la página de Netlify lee de ahí.
//
// Uso manual:  node herramientas/actualizar-precios.js ["ruta al CSV"] [--sin-push]
// ============================================================
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const CSV_DEFAULT = 'C:/Users/Usuario/OneDrive - INGACOT COMERCIAL/lista UVFM/LISTAUNICAVFM.CSV';
const args = process.argv.slice(2);
const sinPush = args.includes('--sin-push');
const csv = args.find(a => !a.startsWith('--')) || CSV_DEFAULT;
const repo = path.join(__dirname, '..');
const out = path.join(repo, 'productos.json');
const log = path.join(__dirname, 'actualizacion.log');

const ahora = new Date();
const fecha = ahora.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const anotar = msg => {
  const linea = `[${ahora.toLocaleString('es-AR')}] ${msg}`;
  console.log(linea);
  fs.appendFileSync(log, linea + '\n');
};
// La página de Netlify lee los precios de GitHub, así que un cambio de precios no necesita
// publicarse ahí (cada publicación gasta créditos). Solo se deja publicar si Netlify todavía
// tiene la versión vieja de la página, la que no sabe leer de GitHub.
const netlifyAlDia = () => {
  try {
    return execFileSync('curl', ['-sSfL', '--max-time', '30', 'https://listaambitodivisionempresa.netlify.app/'], { encoding: 'utf8' }).includes('datosGitHub');
  } catch (e) { return false; }
};
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();

try {
  if (!fs.existsSync(csv)) throw new Error(`No se encontró el CSV: ${csv}`);
  const filas = fs.readFileSync(csv, 'utf8').trim().split(/\r?\n/).map(l => l.split(';').map(s => s.trim()));
  const cab = filas.shift().map(s => s.toLowerCase());
  const iCod = cab.indexOf('codigo'), iPre = cab.indexOf('precio');
  if (iCod < 0 || iPre < 0) throw new Error(`El CSV no tiene las columnas codigo y precio (tiene: ${cab.join(', ')})`);

  const precios = new Map();
  for (const f of filas) {
    const v = Number(String(f[iPre]).replace(',', '.'));
    if (f[iCod] && Number.isFinite(v) && v > 0) precios.set(f[iCod], Math.round(v * 100) / 100);
  }
  if (precios.size < 1000) throw new Error(`El CSV trae solo ${precios.size} precios válidos; no se actualiza por seguridad`);

  const data = JSON.parse(fs.readFileSync(out, 'utf8'));
  let cambian = 0, sinPrecio = 0;
  for (const p of data.productos) {
    const v = precios.get(p[0]);
    if (v === undefined) { sinPrecio++; continue; }
    if (Math.abs(p[4] - v) > 0.009) { p[4] = v; cambian++; }
  }

  if (!cambian) { anotar(`Sin cambios de precio (${precios.size} en el CSV, ${sinPrecio} productos de la página no figuran en el CSV)`); process.exit(0); }

  data.fecha = fecha;
  fs.writeFileSync(out, JSON.stringify(data));
  const resumen = `Lista al ${fecha}: ${cambian} precios actualizados desde LISTAUNICAVFM.CSV`;
  if (sinPush) { anotar(`${resumen} (sin push)`); process.exit(0); }

  git('pull', '-q', '--rebase', '--autostash', 'origin', 'main');
  git('add', 'productos.json');
  git('commit', '-q', '-m', `${resumen}${netlifyAlDia() ? ' [skip netlify]' : ''}\n\nActualización automática.`);
  git('push', '-q', 'origin', 'main');
  anotar(`${resumen} · ${sinPrecio} productos de la página no figuran en el CSV · publicado`);
} catch (e) {
  anotar(`ERROR: ${e.message}`);
  process.exit(1);
}
