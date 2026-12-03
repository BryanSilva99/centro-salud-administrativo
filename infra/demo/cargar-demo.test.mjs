import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Api, esperarSalud, fechaLima, proximoLunes, claveOperacion } from './cargar-demo.mjs';

async function servidor(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function json(res, body, headers = {}) {
  res.writeHead(200, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

test('fecha civil Lima y próximo lunes estricto, incluido cambio de año', () => {
  assert.equal(fechaLima(new Date('2026-12-07T02:00:00Z')), '2026-12-06');
  assert.equal(proximoLunes('2026-12-06'), '2026-12-07');
  assert.equal(proximoLunes('2026-12-07'), '2026-12-14');
  assert.equal(proximoLunes('2026-12-31'), '2027-01-04');
});

test('claves de escritura estables por operación sin archivo de estado', () => {
  const key = claveOperacion('pagar:2026-12-07:cargo:15.00');
  assert.equal(key, claveOperacion('pagar:2026-12-07:cargo:15.00'));
  assert.match(key, /^[\da-f]{8}-[\da-f]{4}-5[\da-f]{3}-a[\da-f]{3}-[\da-f]{12}$/);
  assert.notEqual(key, claveOperacion('pagar:2026-12-14:cargo:15.00'));
});

test('login fallido se intenta una vez y no expone la contraseña en errores', async t => {
  let logins = 0;
  const base = await servidor(t, (req, res) => {
    if (req.url === '/api/auth/csrf') return json(res, { headerName: 'X-CSRF-TOKEN', token: 'uno' });
    logins++;
    res.writeHead(401); res.end('no imprimir cuerpo con secreto');
  });
  await assert.rejects(new Api(base).login('admin', 'contraseña-ficticia-secreta'), error => {
    assert.match(error.message, /HTTP 401/);
    assert.ok(!error.message.includes('contraseña-ficticia-secreta'));
    assert.ok(!error.message.includes('no imprimir'));
    return true;
  });
  assert.equal(logins, 1);
});

test('cookie rotada y token CSRF nuevo en cada escritura, sin reintentar', async t => {
  let consultas = 0;
  let escrituras = 0;
  const base = await servidor(t, (req, res) => {
    if (req.url === '/api/auth/csrf') {
      consultas++;
      if (consultas === 1) return json(res, { headerName: 'X-CSRF-TOKEN', token: 'uno' }, { 'Set-Cookie': 'SESSION=anterior; HttpOnly; Path=/' });
      assert.equal(req.headers.cookie, 'SESSION=rotada');
      return json(res, { headerName: 'X-CSRF-TOKEN', token: 'dos' });
    }
    escrituras++;
    assert.equal(req.headers['x-csrf-token'], escrituras === 1 ? 'uno' : 'dos');
    assert.equal(req.headers.cookie, escrituras === 1 ? 'SESSION=anterior' : 'SESSION=rotada');
    json(res, { ok: true }, { 'Set-Cookie': 'SESSION=rotada; Path=/; HttpOnly' });
  });
  const api = new Api(base);
  await api.escribir('POST', '/api/auth/login', {});
  await api.escribir('PUT', '/api/recurso', {});
  assert.equal(consultas, 2);
  assert.equal(escrituras, 2);
});

test('solo la salud hace reintentos de arranque en frío', async t => {
  let intentos = 0;
  const base = await servidor(t, (req, res) => {
    assert.equal(req.method, 'GET');
    assert.equal(req.url, '/health');
    assert.equal(req.headers.cookie, undefined);
    intentos++;
    res.writeHead(intentos === 1 ? 503 : 200);
    res.end(intentos === 1 ? 'iniciando' : 'ok\n');
  });
  await esperarSalud(`${base}/health`);
  assert.equal(intentos, 2);
});


test('la página HTML 200 de arranque de Render todavía no es salud UP', async t => {
  let intentos = 0;
  const base = await servidor(t, (req, res) => {
    assert.equal(req.method, 'GET');
    assert.equal(req.url, '/health');
    intentos++;
    res.writeHead(200);
    res.end(intentos === 1 ? '<html>Servicio despertando</html>' : 'ok');
  });
  await esperarSalud(`${base}/health`);
  assert.equal(intentos, 2);
});
