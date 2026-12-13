import { preview } from './preview.js';

const $ = id => document.getElementById(id);
const bridge = window.collection;
const tabs = document.querySelectorAll('[data-kind]');
const titles = { model: 'model', shading: 'paket shading', voice: 'klip suara' };
const hints = {
  model: 'Pilih GLB dengan tekstur tertanam. Pet membutuhkan susunan tulang Shorekeeper.',
  shading: 'Pilih folder yang memuat shading.json dan tekstur PNG atau WebP.',
  voice: 'Pilih pemicu lalu tambahkan file OGG, WAV, FLAC, atau MP3.',
};
let kind = 'model', selected, state, pending = false, previewKey, editing;

function description(item) {
  const bytes = item.bytes < 1048576 ? Math.ceil(item.bytes / 1024) + ' KB' :
    (item.bytes / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' MB';
  if (item.kind === 'model') return (item.compatible ? 'GLB' : 'Hanya pratinjau') + ' · ' + bytes;
  if (item.kind === 'shading') return (item.files.length - 1) + ' tekstur · ' + bytes;
  return state.events[item.event] + ' · ' + bytes;
}

function choose(item) {
  selected = item?.id;
  for (const row of $('list').children) {
    if (row.dataset.id) row.setAttribute('aria-pressed', String(row.dataset.id === selected));
  }
  $('welcome').hidden = !!item;
  $('project').hidden = !state.items.length && kind === 'model';
  $('details').hidden = !item;
  if (item) {
    $('name').textContent = item.name;
    $('description').textContent = description(item);
    $('use').textContent = item.active ? 'Nonaktifkan' : 'Aktifkan';
    $('use').disabled = item.compatible === false;
    $('edit').textContent = kind === 'voice' ? 'Ubah klip' : 'Ubah nama';
    $('replace').textContent = kind === 'shading' ? 'Ganti paket' : 'Ganti file';
  } else {
    const first = !state.items.length && kind === 'model';
    $('welcome-title').textContent = first ? 'Mulai dari folder proyek' : 'Belum ada ' + titles[kind];
    $('hint').textContent = first ?
      'Pilih folder yang berisi build dan suara. Aplikasi menyalin aset ke koleksi pribadi. File asli tetap di tempatnya.' :
      hints[kind];
    $('browse').hidden = !first;
    $('browse').onclick = importProject;
  }
  const key = [selected, ...state.items.filter(i => i.kind !== 'voice' && i.active).map(i => i.id)].join('/');
  if (previewKey !== key) preview($('preview'), item, state.items);
  previewKey = key;
}

function row(item) {
  const button = document.createElement('button');
  button.dataset.id = item.id;
  const name = document.createElement('strong'), detail = document.createElement('small');
  name.textContent = item.name;
  button.title = item.name;
  detail.textContent = description(item);
  button.append(name, detail);
  if (item.active) {
    const active = document.createElement('span');
    active.textContent = 'Aktif';
    button.append(active);
  }
  button.onclick = () => {
    choose(item);
    if (matchMedia('(max-width: 680px), (max-height: 540px)').matches) $('inspector').scrollIntoView();
  };
  return button;
}

function render(next) {
  state = next;
  if (next.select) {
    selected = next.select;
    kind = state.items.find(i => i.id === selected)?.kind ?? kind;
  }
  $('show').textContent = state.visible ? 'Sembunyikan pet' : 'Tampilkan pet';
  $('show').disabled = !state.visible && !state.items.some(i => i.kind === 'model' && i.active);
  $('add').textContent = 'Tambah ' + titles[kind];
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.kind === kind));
  const items = state.items.filter(i => i.kind === kind);
  const focused = document.activeElement?.dataset.id;
  $('list').replaceChildren(...items.map(row));
  if (!items.length) {
    const empty = document.createElement('p');
    empty.textContent = kind === 'model' ? 'Pilih satu model aktif untuk menampilkan pet.' :
      kind === 'shading' ? 'Tanpa paket aktif, pet memakai tekstur dasar model.' :
        'Pet memilih satu klip secara acak untuk setiap pemicu yang punya beberapa klip.';
    $('list').append(empty);
  }
  choose(items.find(i => i.id === selected) ?? items.find(i => i.active) ?? items[0]);
  if (focused) [...$('list').children].find(el => el.dataset.id === selected)?.focus();
  message(next.error ?? next.notice, !!next.error);
}

function message(text, error) {
  $('status').hidden = !text;
  $('status').classList.toggle('error', !!error);
  $('status').textContent = text ?? '';
}

async function request(command, data) {
  if (pending) return;
  pending = true;
  document.querySelector('main').inert = true;
  if (command === 'add' || command === 'replace') message('Menunggu pilihan file atau folder…');
  try {
    render(await bridge.request(command, data));
  } catch {
    message('Koleksi tidak bisa dibuka. Tutup aplikasi lalu coba lagi.', true);
  } finally {
    document.querySelector('main').inert = false;
    pending = false;
  }
}

function editor(item) {
  editing = item;
  $('dialog-title').textContent = item ? 'Ubah ' + titles[kind] : 'Tambah klip suara';
  $('submit').textContent = item ? 'Simpan' : 'Pilih file suara';
  $('name-field').hidden = !item;
  $('new-name').disabled = !item;
  $('new-name').value = item?.name ?? '';
  $('trigger-field').hidden = kind !== 'voice';
  $('trigger').replaceChildren(...Object.entries(state.events).map(([id, name]) => new Option(name, id)));
  $('trigger').value = item?.event ?? 'muncul';
  $('editor').showModal();
}

function add() {
  if (kind === 'voice') editor();
  else request('add', { kind });
}

function importProject() {
  request('add', { kind: 'project' });
}

$('form').onsubmit = e => {
  e.preventDefault();
  const event = $('trigger').value;
  $('editor').close();
  if (editing) request('edit', { id: editing.id, name: $('new-name').value, event });
  else request('add', { kind, event });
};
$('cancel').onclick = () => $('editor').close();
$('project').onclick = importProject;
$('add').onclick = add;
$('edit').onclick = () => editor(state.items.find(i => i.id === selected));
$('show').onclick = () => request(state.visible ? 'hide' : 'show');
$('quit').onclick = () => request('quit');
for (const action of ['use', 'replace', 'remove']) {
  $(action).onclick = () => request(action === 'use' ? 'toggle' : action, { id: selected });
}
for (const tab of tabs) tab.onclick = () => {
  kind = tab.dataset.kind;
  render({ ...state, select: null, notice: '', error: '' });
};
bridge.subscribe(render);
request('list');
