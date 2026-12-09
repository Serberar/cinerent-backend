// Reglas de las entidades, sin casos de uso ni repositorios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Genre } from '../../src/domain/Genre';
import { Movie } from '../../src/domain/Movie';
import { Product } from '../../src/domain/Product';
import { User } from '../../src/domain/User';

const DAY = 24 * 60 * 60 * 1000;
const newUser = (cardNumber = '4111 1111 1111 1234') =>
  User.create({ firstName: 'Ana', lastName: 'Ruiz', phone: '600000000', address: 'Calle 1', dni: '12345678Z', cardNumber, email: '  Ana@Example.COM ', passwordHash: 'h' });

test('género: nombre recortado, precio por defecto y validación', () => {
  const g = Genre.create({ name: '  Drama ' });
  assert.deepEqual([g.name, g.price], ['Drama', 2]);
  assert.equal(Genre.create({ name: 'Cine', price: '3.5' }).price, 3.5);
  for (const name of ['', '   ', 7, undefined]) assert.throws(() => Genre.create({ name }), { status: 400 });
  for (const price of [-1, 'abc', Infinity]) assert.throws(() => Genre.create({ name: 'X', price }), /número positivo/);
  assert.equal(Genre.create({ name: 'Gratis', price: 0 }).price, 0);
});

test('género: actualizar solo cambia lo que se envía y valida igual', () => {
  const g = new Genre({ id: '1', name: 'Drama', price: 3 });
  g.update({ price: 4 });
  assert.deepEqual([g.name, g.price], ['Drama', 4]);
  g.update({ name: ' Comedia ' });
  assert.deepEqual([g.name, g.price], ['Comedia', 4]);
  assert.throws(() => g.update({ name: '' }), { status: 400 });
  assert.throws(() => g.update({ price: -2 }), { status: 400 });
  assert.deepEqual([g.name, g.price], ['Comedia', 4]);
});

test('película: hace falta título y descripción', () => {
  assert.throws(() => Movie.create({ movieTitle: '', desc: 'x' }), /Faltan datos/);
  assert.throws(() => Movie.create({ movieTitle: 'x', desc: '' }), /Faltan datos/);
  const m = Movie.create({ movieTitle: 'Nebulosa', desc: 'Espacio' });
  assert.deepEqual([m.active, m.featured, m.genres, m.year], [true, false, [], null]);
});

test('película: el día cuesta lo que su género más caro, o 2 € sin géneros', () => {
  const m = new Movie({ id: '1', movieTitle: 'A', desc: 'B' });
  assert.equal(m.pricePerDay(), 2);
  m.genres = [{ id: 'g1', name: 'Drama', price: 2.5 }, { id: 'g2', name: 'Acción', price: 3.99 }, { id: 'g3', name: 'Sin precio' }];
  assert.equal(m.pricePerDay(), 3.99);
  m.genres = [{ id: 'g3', name: 'Sin precio' }];
  assert.equal(m.pricePerDay(), 2);
});

test('película: actualizar ignora campos vacíos y cambia el resto', () => {
  const m = new Movie({ id: '1', movieTitle: 'A', desc: 'B', year: 2000, director: 'D' });
  m.updateMovie({ movieTitle: '', desc: 'Nueva', year: 2012, posterUrl: 'p.jpg', genres: [{ id: 'g', name: 'G' }], actors: 'X, Y', runtime: '96 min' });
  assert.deepEqual(
    [m.movieTitle, m.desc, m.year, m.posterUrl, m.genres.length, m.director, m.actors, m.runtime],
    ['A', 'Nueva', 2012, 'p.jpg', 1, 'D', 'X, Y', '96 min'],
  );
  m.updateMovie({ director: 'Otro' });
  assert.equal(m.director, 'Otro');
  m.toggleActive();
  assert.equal(m.active, false);
  m.toggleActive();
  assert.equal(m.active, true);
});

test('alquiler: días enteros entre 1 y 30 y datos completos', () => {
  const base = { userId: 'u', movieId: 'm', movieTitle: 'T' };
  for (const dias of [0, 31, 1.5, NaN]) assert.throws(() => Product.create({ ...base, dias }), /entre 1 y 30/);
  assert.throws(() => Product.create({ ...base, movieTitle: '', dias: 2 }), /Faltan datos/);
  const p = Product.create({ ...base, dias: 30 });
  assert.equal(p.isActive(), true);
  assert.equal(p.belongsTo('u'), true);
  assert.equal(p.belongsTo('otro'), false);
});

test('alquiler: total redondeado a céntimos y caducidad exacta', () => {
  const rentedAt = new Date('2026-01-01T10:00:00Z');
  const p = new Product({ id: '1', userId: 'u', movieId: 'm', movieTitle: 'T', dias: 3, rentedAt });
  assert.equal(p.total(2.99), 8.97);
  assert.equal(p.total(0.333), 1);
  assert.equal(p.isExpired(new Date(rentedAt.getTime() + 3 * DAY - 1)), false);
  assert.equal(p.isExpired(new Date(rentedAt.getTime() + 3 * DAY)), true);
});

test('alquiler: devolver dos veces conserva la primera fecha', () => {
  const p = new Product({ id: '1', userId: 'u', movieId: 'm', movieTitle: 'T', dias: 1 });
  const first = new Date('2026-01-02T00:00:00Z');
  assert.equal(p.markAsReturned(first), first);
  assert.equal(p.markAsReturned(new Date('2026-02-01T00:00:00Z')), first);
  assert.equal(p.isActive(), false);
});

test('usuario: email normalizado, solo los 4 últimos dígitos y token de verificación de 24 h', () => {
  const u = newUser();
  assert.equal(u.email, 'ana@example.com');
  assert.equal(u.cardLast4, '1234');
  assert.ok(!JSON.stringify(u).includes('4111111111111234'), 'the full card number is never kept');
  assert.match(u.emailVerificationToken ?? '', /^[0-9a-f]{64}$/);
  const left = (u.emailVerificationTokenExpiresAt?.getTime() ?? 0) - Date.now();
  assert.ok(left > DAY - 5000 && left <= DAY);
  assert.equal(u.isVerificationTokenExpired(), false);
  assert.equal(u.role, 'USER');
});

test('usuario: tarjetas que no tienen 16 dígitos se rechazan', () => {
  for (const card of ['1234', '4111-1111-1111-1111', '41111111111111112', 'abcdabcdabcdabcd']) assert.throws(() => newUser(card), /16 dígitos/);
  const u = newUser();
  assert.throws(() => u.updateCard('123'), /16 dígitos/);
  assert.equal(u.cardLast4, '1234');
  u.updateCard('5500000000000004');
  assert.equal(u.cardLast4, '0004');
});

test('usuario: verificar borra el token y un token sin fecha cuenta como caducado', () => {
  const u = newUser();
  u.verifyEmail();
  assert.deepEqual([u.isEmailVerified, u.emailVerificationToken, u.emailVerificationTokenExpiresAt], [true, null, null]);
  assert.equal(u.isVerificationTokenExpired(), true);
  u.emailVerificationTokenExpiresAt = new Date(Date.now() - 1);
  assert.equal(u.isVerificationTokenExpired(), true);
});

test('usuario: el perfil solo cambia los campos enviados', () => {
  const u = newUser();
  const before = u.updatedAt;
  u.updateProfile({ phone: '611111111', firstName: '' });
  assert.deepEqual([u.firstName, u.lastName, u.phone, u.address], ['Ana', 'Ruiz', '611111111', 'Calle 1']);
  u.updateProfile({ firstName: 'Eva', lastName: 'Gil', address: 'Plaza 2' });
  assert.deepEqual([u.firstName, u.lastName, u.address], ['Eva', 'Gil', 'Plaza 2']);
  assert.ok(u.updatedAt >= before);
});

test('usuario: suspender guarda la nota y reactivar la borra', () => {
  const u = newUser();
  u.suspend('Impagos');
  assert.deepEqual([u.suspended, u.suspensionNote], [true, 'Impagos']);
  u.suspend('');
  assert.equal(u.suspensionNote, null);
  u.unsuspend();
  assert.deepEqual([u.suspended, u.suspensionNote], [false, null]);
});
