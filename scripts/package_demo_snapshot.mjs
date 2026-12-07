import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const reviewFile = new URL('../../demo-snapshot.review.json', import.meta.url);
const snapshot = JSON.parse(await readFile(reviewFile, 'utf8'));
const reserved = 'Texto reservado en la versión de demostración.';
const alias = /^(?:Perfil protegido|Página de Johan|Participante \d+)$/;
const contact = /https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?<!\w)(?:\+?\d[\s().-]*){7,}(?!\w)/i;
const restrictedKeys = new Set(['author_id', 'author_picture_url', 'hashed_password', 'reset_otp', 'payload', 'source_data']);

function inspect(value) {
  if (!value || typeof value !== 'object') return;
  for (const [key, field] of Object.entries(value)) {
    assert(!restrictedKeys.has(key), 'El corte contiene un campo de identidad o credencial.');
    inspect(field);
  }
}

inspect(snapshot);
for (const row of snapshot.opinion_rows) {
  assert(alias.test(row.author) && row.parent === null && row.permalink_url === null);
  assert(row.explanation === reserved && row.target === 'Reservado');
  if (['emoji_only', 'symbols_only'].includes(row.content_kind)) assert(!contact.test(row.content));
  else assert.equal(row.content, reserved);
}
for (const row of snapshot.captured) assert(alias.test(row.author) && /^comentario-\d+$/.test(row.id));
for (const row of snapshot.accounts) assert(/^cuenta-\d+@orden-neiva\.example$/.test(row.email));
for (const row of snapshot.citizens) assert(alias.test(row.name) && row.phone === null && !row.handle && !row.notes && !row.has_source_data);
for (const row of snapshot.cases) {
  assert(alias.test(row.author) && row.location === 'Reservada' && row.content === reserved);
  assert(!row.comment_url && !row.institutional_radicado && !row.assigned_to && !row.internal_notes);
  assert(row.registrations.every(item => item.number === 'Reservado' && !item.evidence_reference));
  assert(row.workflow_events.every(item => item.note === reserved && !item.evidence_reference));
}
for (const row of [...snapshot.map.items, ...snapshot.map.unlocated]) assert.equal(row.description, reserved);
for (const row of [...snapshot.posts, ...snapshot.news]) assert(!contact.test(row.title ?? '') && !contact.test(row.message ?? ''));
assert(snapshot.audit.every(row => row.actor_name === 'Cuenta reservada' && !row.target_id && Object.keys(row.details).length === 0));
assert(snapshot.webhooks.every(row => row.error === null));

assert.equal(snapshot.captured.length, snapshot.overview.capture.captured_comments);
assert.equal(snapshot.cases.length, snapshot.overview.cases.stored);
assert.equal(snapshot.map.items.length, snapshot.overview.territorial.captured_mentions);
assert.equal(snapshot.posts.length, snapshot.overview.capture.posts);

const destination = new URL('../public/demo/', import.meta.url);
await mkdir(destination, { recursive: true });
const artifact = gzipSync(JSON.stringify(snapshot), { level: 9 });
await writeFile(new URL('snapshot.json.gz', destination), artifact);
console.log(`Corte comprobado. Publicaciones: ${snapshot.posts.length}, comentarios: ${snapshot.captured.length}, expedientes: ${snapshot.cases.length}, archivo: ${artifact.length} bytes.`);
