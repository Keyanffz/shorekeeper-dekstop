import { formats } from './import.mjs';

const types = {
  model: { name: 'Model 3D', extensions: ['glb'] },
  shading: { name: 'Folder berisi shading.json' },
  voice: { name: 'Klip suara', extensions: formats },
  project: { name: 'Folder proyek Shorekeeper' },
};

function picker(kind, many) {
  if (!Object.hasOwn(types, kind)) throw new Error('Jenis aset tidak dikenal.');
  const type = types[kind];
  if (!type.extensions) return { title: type.name, properties: ['openDirectory'] };
  const properties = many ? ['openFile', 'multiSelections'] : ['openFile'];
  return { title: type.name, filters: [type], properties };
}

export async function manage(library, dialog, parent, command, data) {
  if (command === 'add' || command === 'replace') {
    const replace = command === 'replace';
    const kind = replace ? library.get(data.id).kind : data.kind;
    const { canceled, filePaths } = await dialog.showOpenDialog(parent, picker(kind, !replace));
    if (canceled || !filePaths.length) return {};
    let added;
    if (replace) added = await library.replace(data.id, filePaths[0]);
    else if (kind === 'project') added = await library.importProject(filePaths[0]);
    else added = await library.insert(filePaths.map(path => [kind, path, data.event]));
    const focus = added.find(i => i.kind === 'model') ?? added[0];
    const notice = replace ? 'File pengganti sudah tersimpan.'
      : added.length ? `${added.length} aset ditambahkan ke koleksi.` : 'Aset ini sudah ada di koleksi.';
    return { select: focus?.id, notice };
  }
  if (command === 'edit') {
    await library.edit(data.id, data.name, data.event);
    return { notice: 'Perubahan tersimpan.' };
  }
  if (command === 'toggle') {
    await library.toggle(data.id);
    return {};
  }
  if (command === 'remove') {
    const item = library.get(data.id);
    const { response } = await dialog.showMessageBox(parent, {
      type: 'question', buttons: ['Batal', 'Hapus dari koleksi'], defaultId: 0, cancelId: 0,
      message: `Hapus “${item.name}”?`,
      detail: (item.kind === 'model' && item.active ? 'Pet akan berhenti. ' : '') +
        'File asli di folder sumber tetap ada.',
    });
    if (response !== 1) return {};
    await library.remove(data.id);
    return { notice: 'Aset dihapus dari koleksi.' };
  }
  throw new Error('Perintah tidak dikenal.');
}

export function explain(error) {
  if (error instanceof SyntaxError) return 'Data GLB atau shading.json rusak. Periksa file sumber.';
  if (error.code === 'ENOENT') return 'Ada file yang hilang. Periksa model, shading.json, dan tekstur yang dirujuk.';
  if (error.code === 'ENOSPC') return 'Ruang penyimpanan tidak cukup.';
  if (error.code) return 'File tidak bisa diakses. Periksa izin dan lokasi folder.';
  return error.message;
}
