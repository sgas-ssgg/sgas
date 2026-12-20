/* ================================================================
   SGAS — checklists.js
   Gestión de Checklists PDF con categorías:
   - Home: tarjetas de categorías (incluyendo "General" con los
     checklists sin categoría asignada)
   - Lista por categoría: grilla de checklists de esa categoría
   - Cargar PDF dentro de una categoría
   - Abrir en nueva pestaña para imprimir
   - Eliminar
   ================================================================ */

const ChecklistState = {
  categoriaActual: null,
};

/* ================================================================
   HOME — TARJETAS DE CATEGORÍAS
   ================================================================ */
async function renderChecklistsHome() {
  setBreadcrumb([
    { label: 'Inicio', hash: 'inicio' },
    { label: 'Checklists' },
  ]);

  // Actualizar header de la vista
  const titleEl = document.getElementById('checklists-titulo');
  if (titleEl) titleEl.textContent = 'Checklists';

  const actionsEl = document.getElementById('checklists-actions');
  if (actionsEl) {
    actionsEl.innerHTML = `
      <button class="btn btn-primary" onclick="nuevaCategoriaChecklist()">＋ Nueva Categoría</button>`;
  }

  // Cargar categorías tipo 'checklist' desde storage
  let cats = [];
  try { cats = await Storage.Categorias.getAll('checklist'); } catch(e) {}

  // Siempre mostrar "General" primero, luego las categorías creadas
  // Filtrar "General" de la lista dinámica para evitar duplicados
  const todasLasCats = [
    { id: '__general__', nombre: 'General', _esFija: true },
    ...cats.filter(c => c.nombre.toLowerCase() !== 'general'),
  ];

  const grid = document.getElementById('checklist-grid');
  grid.innerHTML = '';
  grid.style.display = '';

  // Obtener conteos en un solo request (bulk) en lugar de N requests
  let counts = {};
  try {
    if (Storage.getModo() === 'red') {
      counts = await Storage.Checklists.countByCategoria();
    } else {
      // Modo local: contar en paralelo con Promise.all en lugar de bucle secuencial
      const resultados = await Promise.all(
        todasLasCats.map(cat =>
          Storage.Checklists.getByCategoria(cat.nombre)
            .then(items => ({ nombre: cat.nombre, total: items.length }))
            .catch(() => ({ nombre: cat.nombre, total: 0 }))
        )
      );
      resultados.forEach(r => { counts[r.nombre] = r.total; });
    }
  } catch(e) {}

  for (const cat of todasLasCats) {
    const count = counts[cat.nombre] || 0;

    const card = document.createElement('div');
    card.className = 'doc-card checklist-cat-card';
    card.style.cssText = 'cursor:pointer;flex-direction:column;align-items:flex-start;gap:6px;padding:18px 20px;';
    card.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;width:100%">
        <div class="doc-icon" style="font-size:22px">📂</div>
        <div style="flex:1;min-width:0">
          <div class="doc-name" style="font-size:14px;font-weight:600">${escapeHtml(cat.nombre)}</div>
          <div class="doc-date">${count} checklist${count !== 1 ? 's' : ''}</div>
        </div>
        ${!cat._esFija ? `
        <button class="doc-del" title="Eliminar categoría" data-cat-id="${cat.id}" data-cat-nombre="${escapeHtml(cat.nombre)}">✕</button>
        ` : ''}
      </div>`;
    card.addEventListener('click', () => {
      navigate(`checklists/${encodeURIComponent(cat.nombre)}`);
    });
    // Event listener para botón eliminar (evita interpolación de strings en onclick)
    const btnDel = card.querySelector('.doc-del[data-cat-id]');
    if (btnDel) {
      btnDel.addEventListener('click', (e) => {
        e.stopPropagation();
        const catId     = parseInt(btnDel.dataset.catId);
        const catNombre = btnDel.dataset.catNombre;
        eliminarCategoriaChecklist(catId, catNombre);
      });
    }
    grid.appendChild(card);
  }

  showView('checklists');
}

/* ================================================================
   LISTA DE CHECKLISTS POR CATEGORÍA
   ================================================================ */
async function renderChecklistsLista(categoria) {
  ChecklistState.categoriaActual = categoria;

  setBreadcrumb([
    { label: 'Inicio',      hash: 'inicio' },
    { label: 'Checklists',  hash: 'checklists' },
    { label: categoria },
  ]);

  const titleEl = document.getElementById('checklists-titulo');
  if (titleEl) titleEl.textContent = categoria;

  const actionsEl = document.getElementById('checklists-actions');
  if (actionsEl) {
    actionsEl.innerHTML = `
      <button id="btn-eliminar-sel-checklists" class="btn btn-sm"
        style="display:none;background:#ef4444;color:#fff;font-weight:600;border:none"
        onclick="eliminarSeleccionadosChecklists()">🗑️ Eliminar seleccionados (0)</button>
      <button class="btn btn-primary" onclick="cargarChecklist()">📎 Cargar PDF</button>`;
  }

  let docs = [];
  try { docs = await Storage.Checklists.getByCategoria(categoria); } catch(e) {}

  const grid = document.getElementById('checklist-grid');
  grid.innerHTML = '';
  grid.style.display = '';

  // Encabezado de selección cuando hay documentos
  if (docs.length > 0) {
    const selHeader = document.createElement('div');
    selHeader.style.cssText = 'width:100%;display:flex;align-items:center;gap:8px;padding:4px 2px;margin-bottom:4px;grid-column:1/-1;';
    selHeader.innerHTML = `
      <input type="checkbox" id="checklists-select-all" title="Seleccionar todo"
        style="cursor:pointer;width:16px;height:16px"
        onchange="toggleSelectAllChecklists(this)" />
      <label for="checklists-select-all" style="font-size:12px;color:var(--text-dim);cursor:pointer;user-select:none">Seleccionar todo</label>`;
    grid.appendChild(selHeader);
  }

  // Ordenar por id descendente
  docs.sort((a, b) => b.id - a.id).forEach(doc => {
    const card = document.createElement('div');
    card.className = 'doc-card';
    card.style.position = 'relative';
    card.innerHTML = `
      <input type="checkbox" class="checklist-row-check" data-id="${doc.id}"
        style="position:absolute;top:8px;left:8px;width:16px;height:16px;cursor:pointer;z-index:2"
        onchange="actualizarBtnEliminarChecklists()"
        onclick="event.stopPropagation()" />
      <div class="doc-icon" style="margin-left:20px">✅</div>
      <div class="doc-info">
        <div class="doc-name">${escapeHtml(doc.nombre)}</div>
        <div class="doc-date">${doc.fecha || ''}</div>
      </div>
      <button class="doc-del" title="Eliminar"
        onclick="event.stopPropagation(); eliminarChecklist(${doc.id})">✕</button>`;
    card.addEventListener('click', () => abrirChecklist(doc));
    grid.appendChild(card);
  });

  // Tarjeta "Cargar PDF"
  const addCard = document.createElement('div');
  addCard.className = 'doc-card doc-add';
  addCard.innerHTML = `<div class="doc-icon">＋</div><div style="font-size:12px">Cargar checklist</div>`;
  addCard.addEventListener('click', cargarChecklist);
  grid.appendChild(addCard);

  showView('checklists');
}

/* ── Selección y borrado en grupo (Checklists) ── */
function actualizarBtnEliminarChecklists() {
  const checks = document.querySelectorAll('.checklist-row-check:checked');
  const total  = document.querySelectorAll('.checklist-row-check').length;
  const selAll = document.getElementById('checklists-select-all');
  const btnDel = document.getElementById('btn-eliminar-sel-checklists');

  if (selAll) {
    selAll.checked       = checks.length > 0 && checks.length === total;
    selAll.indeterminate = checks.length > 0 && checks.length < total;
  }
  if (btnDel) {
    btnDel.style.display = checks.length > 0 ? '' : 'none';
    btnDel.textContent   = `🗑️ Eliminar seleccionados (${checks.length})`;
  }
}

function toggleSelectAllChecklists(checkbox) {
  document.querySelectorAll('.checklist-row-check').forEach(ch => {
    ch.checked = checkbox.checked;
  });
  actualizarBtnEliminarChecklists();
}

async function eliminarSeleccionadosChecklists() {
  const checks = Array.from(document.querySelectorAll('.checklist-row-check:checked'));
  if (!checks.length) return;
  if (!confirm(`¿Eliminar ${checks.length} checklist${checks.length !== 1 ? 's' : ''} seleccionado${checks.length !== 1 ? 's' : ''}? Esta acción no se puede deshacer.`)) return;
  let eliminados = 0;
  toast(`⏳ Eliminando ${eliminados} de ${checks.length}...`);
  try {
    for (const ch of checks) {
      await Storage.Checklists.remove(parseInt(ch.dataset.id));
      eliminados++;
      toast(`⏳ Eliminando ${eliminados} de ${checks.length}...`);
    }
    toast(`✓ ${eliminados} de ${checks.length} completados`);
    renderChecklistsLista(ChecklistState.categoriaActual);
  } catch(e) {
    const { texto } = Storage.mensajeError(e);
    toast(`Error al eliminar: ${texto}`, 'error');
  }
}

/* ================================================================
   CATEGORÍAS — CREAR / ELIMINAR
   ================================================================ */
async function nuevaCategoriaChecklist() {
  openModal(
    'Nueva Categoría — Checklists',
    'Nombre de la categoría',
    'Ej: Área Calderas, Línea 3, Seguridad...',
    async (nombre) => {
      try {
        await Storage.Categorias.save({ nombre, tipo: 'checklist' });
        await cargarCategoriasChecklistSidebar();
        toast('✓ Categoría creada');
        navigate(`checklists/${encodeURIComponent(nombre)}`);
      } catch(e) {
        const { texto } = Storage.mensajeError(e);
        toast(`Error al crear categoría: ${texto}`, 'error');
      }
    }
  );
}

async function eliminarCategoriaChecklist(id, nombre) {
  if (!confirm(`¿Eliminar la categoría "${nombre}"?\nLos checklists de esta categoría también serán eliminados.`)) return;
  try {
    // En modo red el servidor hace CASCADE automático en la transacción DELETE de categorías.
    // En modo local no hay cascade, así que borramos los checklists manualmente.
    if (Storage.getModo() === 'local') {
      const items = await Storage.Checklists.getByCategoria(nombre);
      await Promise.all(items.map(item => Storage.Checklists.remove(item.id)));
    }
    await Storage.Categorias.remove(id);
    await cargarCategoriasChecklistSidebar();
    toast('Categoría eliminada');
    navigate('checklists');
  } catch(e) {
    const { texto } = Storage.mensajeError(e);
    toast(`Error al eliminar: ${texto}`, 'error');
  }
}

/* ================================================================
   CARGAR PDF (dentro de la categoría activa) — soporta múltiples archivos
   ================================================================ */
function cargarChecklist() {
  const categoria = ChecklistState.categoriaActual || 'General';
  const input = document.createElement('input');
  input.type     = 'file';
  input.accept   = 'application/pdf';
  input.multiple = true;
  input.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const total = files.length;
    let procesados = 0;

    if (total > 1) {
      toast(`⏳ Procesando 0 de ${total}...`);
    }

    for (const file of files) {
      if (file.size > 20 * 1024 * 1024) {
        toast(`"${file.name}" supera el límite de 20MB`, 'error');
        continue;
      }

      const nombreSugerido = file.name.replace(/\.pdf$/i, '');

      // Si se cargan varios archivos, guardar directamente sin modal
      if (files.length > 1) {
        try {
          const base64 = await fileToBase64(file);
          await Storage.Checklists.save({
            nombre:   nombreSugerido,
            fecha:    new Date().toLocaleDateString('es-AR'),
            base64,
            mimeType: 'application/pdf',
            categoria,
          });
          procesados++;
          toast(`⏳ Procesando ${procesados} de ${total}...`);
        } catch(e) {
          const { texto } = Storage.mensajeError(e);
          toast(`Error al cargar "${nombreSugerido}": ${texto}`, 'error');
        }
        continue;
      }

      // Un solo archivo: pedir nombre con modal
      openModal(
        'Nombre del checklist',
        'Asignar nombre al checklist',
        nombreSugerido,
        async (nombre) => {
          try {
            const base64 = await fileToBase64(file);
            const doc = {
              nombre,
              fecha:     new Date().toLocaleDateString('es-AR'),
              base64,
              mimeType:  'application/pdf',
              categoria,
            };
            await Storage.Checklists.save(doc);
            toast('✓ Checklist cargado');
            renderChecklistsLista(categoria);
          } catch(e) {
            const { texto } = Storage.mensajeError(e);
            toast(`Error al cargar: ${texto}`, 'error');
          }
        }
      );
      setTimeout(() => {
        const inp = document.getElementById('modal-input');
        if (inp) { inp.value = nombreSugerido; inp.select(); }
      }, 130);
    }

    // Si se cargaron varios archivos, recargar la lista al finalizar
    if (files.length > 1) {
      toast(`✓ ${procesados} de ${total} completados`);
      renderChecklistsLista(categoria);
    }
  });
  input.click();
}

/* ── Convertir File a base64 — centralizado en utils.js ── */

/* ================================================================
   ABRIR EN NUEVA PESTAÑA
   ================================================================ */
async function abrirChecklist(doc) {
  try {
    let base64 = doc.base64;
    if (!base64 && doc.id) {
      toast('Cargando checklist...');
      const completo = await Storage.Checklists.getById(doc.id);
      base64 = completo?.base64;
    }
    if (!base64) { toast('Checklist no disponible', 'error'); return; }
    if (!abrirBase64EnPestana(base64)) toast('Permitir popups para abrir checklists', 'error');
  } catch(e) {
    const { texto } = Storage.mensajeError(e);
    toast(`Error al abrir: ${texto}`, 'error');
  }
}

/* ================================================================
   ELIMINAR CHECKLIST
   ================================================================ */
async function eliminarChecklist(id) {
  if (!confirm('¿Eliminar este checklist?')) return;
  try {
    await Storage.Checklists.remove(id);
    toast('Checklist eliminado');
    // Volver a renderizar la lista de la categoría actual
    if (ChecklistState.categoriaActual) {
      renderChecklistsLista(ChecklistState.categoriaActual);
    } else {
      renderChecklistsHome();
    }
  } catch(e) {
    const { texto } = Storage.mensajeError(e);
    toast(`Error al eliminar: ${texto}`, 'error');
  }
}

/* ================================================================
   REGISTRAR VISTAS Y EXPORTAR
   ================================================================ */
Views.checklists = () => renderChecklistsHome();

window.renderChecklistsHome    = renderChecklistsHome;
window.renderChecklistsLista   = renderChecklistsLista;
window.nuevaCategoriaChecklist = nuevaCategoriaChecklist;
window.eliminarCategoriaChecklist = eliminarCategoriaChecklist;
window.cargarChecklist         = cargarChecklist;
window.abrirChecklist          = abrirChecklist;
window.eliminarChecklist       = eliminarChecklist;
window.actualizarBtnEliminarChecklists = actualizarBtnEliminarChecklists;
window.toggleSelectAllChecklists       = toggleSelectAllChecklists;
window.eliminarSeleccionadosChecklists = eliminarSeleccionadosChecklists;
