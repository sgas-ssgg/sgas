/* ================================================================
   SGAS — documentos.js
   Gestión de Planos y Documentos PDF:
   - Cargar PDF (almacena nombre + fecha + base64)
   - Listar documentos
   - Abrir en pestaña nueva
   - Eliminar
   ================================================================ */

/* ================================================================
   RENDER LISTA DE DOCUMENTOS
   ================================================================ */
let _docsPagina = 1;
const _docsLimit = 20;

async function renderDocumentos(page = 1) {
  _docsPagina = page;
  setBreadcrumb([
    { label: 'Inicio', hash: 'inicio' },
    { label: 'Planos y Documentos' },
  ]);

  let resp = { data: [], total: 0, pages: 1, page: 1 };
  try { resp = await Storage.Documentos.getAll(page, _docsLimit); } catch(e) {}
  const docs = resp.data || [];

  const grid = document.getElementById('doc-grid');
  grid.innerHTML = '';

  // Botón eliminar seleccionados (en el header de la vista)
  const viewActions = document.querySelector('#view-planos .view-actions');
  const prevBtn = document.getElementById('btn-eliminar-sel-docs');
  if (prevBtn) prevBtn.remove();
  if (viewActions) {
    const btnDel = document.createElement('button');
    btnDel.id        = 'btn-eliminar-sel-docs';
    btnDel.className = 'btn btn-sm';
    btnDel.style.cssText = 'display:none;background:#ef4444;color:#fff;font-weight:600;border:none';
    btnDel.textContent   = '🗑️ Eliminar seleccionados (0)';
    btnDel.onclick       = eliminarSeleccionadosDocs;
    viewActions.insertBefore(btnDel, viewActions.firstChild);
  }

  if (docs.length > 0) {
    // Encabezado de selección
    const selHeader = document.createElement('div');
    selHeader.style.cssText = 'width:100%;display:flex;align-items:center;gap:8px;padding:4px 2px;margin-bottom:4px;grid-column:1/-1;';
    selHeader.innerHTML = `
      <input type="checkbox" id="docs-select-all" title="Seleccionar todo"
        style="cursor:pointer;width:16px;height:16px"
        onchange="toggleSelectAllDocs(this)" />
      <label for="docs-select-all" style="font-size:12px;color:var(--text-dim);cursor:pointer;user-select:none">Seleccionar todo</label>`;
    grid.appendChild(selHeader);
  }

  docs.forEach(doc => {
    const card = document.createElement('div');
    card.className = 'doc-card';
    card.style.position = 'relative';
    card.innerHTML = `
      <input type="checkbox" class="doc-row-check" data-id="${doc.id}"
        style="position:absolute;top:8px;left:8px;width:16px;height:16px;cursor:pointer;z-index:2"
        onchange="actualizarBtnEliminarDocs()"
        onclick="event.stopPropagation()" />
      <div class="doc-icon" style="margin-left:20px">📄</div>
      <div class="doc-info">
        <div class="doc-name">${escapeHtml(doc.nombre)}</div>
        <div class="doc-date">${doc.fecha || ''}</div>
      </div>
      <button class="doc-del" title="Eliminar documento"
        onclick="event.stopPropagation(); eliminarDocumento(${doc.id})">✕</button>`;
    card.addEventListener('click', () => abrirDocumento(doc));
    grid.appendChild(card);
  });

  // Tarjeta "Cargar documento" solo en la primera página
  if (page === 1) {
    const addCard = document.createElement('div');
    addCard.className = 'doc-card doc-add';
    addCard.innerHTML = `<div class="doc-icon">＋</div><div style="font-size:12px">Cargar documento</div>`;
    addCard.addEventListener('click', cargarDocumento);
    grid.appendChild(addCard);
  }

  // Paginación
  renderPaginacion('doc-paginacion', resp, 'docsPaginaAnterior', 'docsPaginaSiguiente');

  showView('planos');
}

/* ── Selección y borrado en grupo (Documentos) ── */
function actualizarBtnEliminarDocs() {
  const checks = document.querySelectorAll('.doc-row-check:checked');
  const total  = document.querySelectorAll('.doc-row-check').length;
  const selAll = document.getElementById('docs-select-all');
  const btnDel = document.getElementById('btn-eliminar-sel-docs');

  if (selAll) {
    selAll.checked       = checks.length > 0 && checks.length === total;
    selAll.indeterminate = checks.length > 0 && checks.length < total;
  }
  if (btnDel) {
    btnDel.style.display = checks.length > 0 ? '' : 'none';
    btnDel.textContent   = `🗑️ Eliminar seleccionados (${checks.length})`;
  }
}

function toggleSelectAllDocs(checkbox) {
  document.querySelectorAll('.doc-row-check').forEach(ch => {
    ch.checked = checkbox.checked;
  });
  actualizarBtnEliminarDocs();
}

async function eliminarSeleccionadosDocs() {
  const checks = Array.from(document.querySelectorAll('.doc-row-check:checked'));
  if (!checks.length) return;
  if (!confirm(`¿Eliminar ${checks.length} documento${checks.length !== 1 ? 's' : ''} seleccionado${checks.length !== 1 ? 's' : ''}? Esta acción no se puede deshacer.`)) return;
  let eliminados = 0;
  toast(`⏳ Eliminando ${eliminados} de ${checks.length}...`);
  try {
    for (const ch of checks) {
      await Storage.Documentos.remove(parseInt(ch.dataset.id));
      eliminados++;
      toast(`⏳ Eliminando ${eliminados} de ${checks.length}...`);
    }
    toast(`✓ ${eliminados} documento${eliminados !== 1 ? 's' : ''} eliminado${eliminados !== 1 ? 's' : ''}`);
    renderDocumentos(_docsPagina);
  } catch(e) {
    const { texto } = Storage.mensajeError(e);
    toast(`Error al eliminar: ${texto}`, 'error');
  }
}

function docsPaginaAnterior() { renderDocumentos(_docsPagina - 1); }
function docsPaginaSiguiente() { renderDocumentos(_docsPagina + 1); }
window.docsPaginaAnterior = docsPaginaAnterior;
window.docsPaginaSiguiente = docsPaginaSiguiente;

/* ================================================================
   CARGAR PDF — soporta múltiples archivos
   ================================================================ */
function cargarDocumento() {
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
      // Validar tamaño antes de procesar (límite 20MB)
      if (file.size > 20 * 1024 * 1024) {
        toast(`"${file.name}" supera el límite de 20MB. Usá un PDF más liviano.`, 'error');
        continue;
      }

      const nombreSugerido = file.name.replace(/\.pdf$/i, '');

      // Si se cargan varios archivos, guardar directamente sin modal
      if (files.length > 1) {
        try {
          const base64 = await fileToBase64(file);
          await Storage.Documentos.save({
            nombre:   nombreSugerido,
            fecha:    new Date().toLocaleDateString('es-AR'),
            base64,
            mimeType: 'application/pdf',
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
        'Nombre del documento',
        'Asignar nombre al documento',
        nombreSugerido,
        async (nombre) => {
          try {
            const base64 = await fileToBase64(file);
            const doc = {
              nombre,
              fecha:    new Date().toLocaleDateString('es-AR'),
              base64,
              mimeType: 'application/pdf',
            };
            await Storage.Documentos.save(doc);
            toast('✓ Documento cargado');
            renderDocumentos();
          } catch(e) {
            const { texto } = Storage.mensajeError(e);
            toast(`Error al cargar: ${texto}`, 'error');
          }
        }
      );
      // Pre-rellenar el input del modal con el nombre sugerido
      setTimeout(() => {
        const inp = document.getElementById('modal-input');
        if (inp) { inp.value = nombreSugerido; inp.select(); }
      }, 130);
    }

    // Si se cargaron varios archivos, recargar la lista al finalizar
    if (files.length > 1) {
      toast(`✓ ${procesados} de ${total} completados`);
      renderDocumentos();
    }
  });
  input.click();
}

/* ── Convertir File a base64 — centralizado en utils.js ── */

/* ================================================================
   ABRIR DOCUMENTO
   ================================================================ */
async function abrirDocumento(doc) {
  try {
    let base64 = doc.base64;
    if (!base64 && doc.id) {
      toast('Cargando documento...');
      const completo = await Storage.Documentos.getById(doc.id);
      base64 = completo?.base64;
    }
    if (!base64) { toast('Documento no disponible', 'error'); return; }
    if (!abrirBase64EnPestana(base64)) toast('Permitir popups para abrir documentos', 'error');
  } catch(e) {
    const { texto } = Storage.mensajeError(e);
    toast(`Error al abrir documento: ${texto}`, 'error');
  }
}

/* ================================================================
   ELIMINAR DOCUMENTO
   ================================================================ */
async function eliminarDocumento(id) {
  if (!confirm('¿Eliminar este documento?')) return;
  try {
    await Storage.Documentos.remove(id);
    toast('Documento eliminado');
    renderDocumentos(_docsPagina);
  } catch(e) {
    const { texto } = Storage.mensajeError(e);
    toast(`Error al eliminar: ${texto}`, 'error');
  }
}

/* ── Registrar en el router ── */
Views.planos = () => renderDocumentos();

window.renderDocumentos  = renderDocumentos;
window.cargarDocumento   = cargarDocumento;
window.abrirDocumento    = abrirDocumento;
window.eliminarDocumento = eliminarDocumento;
window.actualizarBtnEliminarDocs = actualizarBtnEliminarDocs;
window.toggleSelectAllDocs       = toggleSelectAllDocs;
window.eliminarSeleccionadosDocs = eliminarSeleccionadosDocs;
