/**
 * Client-side helpers for live project originality/similarity check
 * and automatic project search.
 */
document.addEventListener('DOMContentLoaded', () => {
  initSimilarityCheck();
  initAutomaticProjectSearch();
  initProgramStatusFilter();
  initHomeHeroGallery();
  initHomeTrackGallery();
});

function initProgramStatusFilter() {
  const buttons = document.querySelectorAll('.program-filter-btn');
  const items = document.querySelectorAll('.program-project-item');
  if (!buttons.length || !items.length) return;

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetStatus = btn.dataset.status;

      buttons.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle('active', isActive);
        b.classList.toggle('btn-rp', isActive);
        b.classList.toggle('btn-outline-primary', !isActive);
      });

      items.forEach((card) => {
        const show = targetStatus === 'ALL' || card.dataset.status === targetStatus;
        card.classList.toggle('d-none', !show);
      });
    });
  });
}

function initSimilarityCheck() {
  const titleInput = document.getElementById('ProjectName');
  const problemInput = document.getElementById('ProjectProblems');
  const solutionInput = document.getElementById('ProjectSolutions');
  const checkBtn = document.getElementById('checkSimilarityBtn');
  const resultsBox = document.getElementById('similarityResults');

  if (!resultsBox || !titleInput) return;

  async function runSimilarityCheck() {
    const text = [
      titleInput.value || '',
      problemInput ? problemInput.value : '',
      solutionInput ? solutionInput.value : '',
    ]
      .join(' ')
      .trim();

    if (text.length < 4) {
      resultsBox.innerHTML =
        '<div class="text-muted small">Enter a project title or problem description to verify originality against past projects.</div>';
      return;
    }

    try {
      const response = await fetch(`/student/api/check-similarity?text=${encodeURIComponent(text)}`);
      if (!response.ok) return;
      const data = await response.json();

      if (!data.matches || data.matches.length === 0) {
        resultsBox.innerHTML = `
          <div class="alert alert-success py-2 px-3 mb-0 small">
            <i class="bi bi-check-circle-fill me-1"></i>
            <strong>Looks original!</strong> No closely matching existing projects were found.
          </div>
        `;
        return;
      }

      const items = data.matches
        .map(
          (m) => `
          <li class="list-group-item d-flex justify-content-between align-items-start px-0 bg-transparent">
            <div class="me-2">
              <div class="fw-semibold">${escapeHtml(m.ProjectName)}</div>
              <small class="text-muted">${escapeHtml(m.ProjectCode)} • ${escapeHtml(m.OptionName || '')} (${escapeHtml(m.ProjectStatus)})</small>
            </div>
            <span class="badge bg-warning text-dark rounded-pill">${Number(m.similarityScore) || 0}% match</span>
          </li>`
        )
        .join('');

      resultsBox.innerHTML = `
        <div class="alert alert-warning py-2 px-3 mb-0">
          <div class="fw-semibold small mb-1">
            <i class="bi bi-exclamation-triangle-fill me-1"></i>
            Similar projects found in RP Musanze repository:
          </div>
          <ul class="list-group list-group-flush mb-0">${items}</ul>
        </div>
      `;
    } catch (err) {
      console.error('Similarity check error:', err);
    }
  }

  if (checkBtn) {
    checkBtn.addEventListener('click', runSimilarityCheck);
  }

  let timer;
  const scheduleCheck = () => {
    clearTimeout(timer);
    timer = setTimeout(runSimilarityCheck, 450);
  };

  titleInput.addEventListener('input', scheduleCheck);
  if (problemInput) problemInput.addEventListener('input', scheduleCheck);
  if (solutionInput) solutionInput.addEventListener('input', scheduleCheck);
}

function initAutomaticProjectSearch() {
  const form = document.getElementById('projectSearchForm');
  const queryInput = document.getElementById('q');
  const optionSelect = document.getElementById('option');
  const resultsContainer = document.getElementById('searchResultsContainer');
  const countText = document.getElementById('searchCountText');
  const loadingIndicator = document.getElementById('searchLoading');
  const clearBtn = document.getElementById('clearFiltersBtn');

  if (!form || !queryInput || !optionSelect || !resultsContainer) return;

  let debounceTimer;
  let activeController = null;

  async function runSearch() {
    const query = queryInput.value.trim();
    const option = optionSelect.value.trim();

    if (activeController) {
      activeController.abort();
    }
    activeController = new AbortController();

    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (option) params.set('option', option);

    const qs = params.toString();
    const nextUrl = qs ? `/student/search?${qs}` : '/student/search';
    window.history.replaceState(null, '', nextUrl);

    if (clearBtn) {
      clearBtn.classList.toggle('d-none', !query && !option);
    }
    if (loadingIndicator) {
      loadingIndicator.classList.remove('d-none');
    }

    try {
      const response = await fetch(`/student/api/search${qs ? `?${qs}` : ''}`, {
        signal: activeController.signal,
      });
      if (!response.ok) return;

      const data = await response.json();
      renderSearchResults(data.projects || [], data.query || '');
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('Automatic search error:', err);
      }
    } finally {
      if (loadingIndicator) {
        loadingIndicator.classList.add('d-none');
      }
    }
  }

  function renderSearchResults(projects, query) {
    if (countText) {
      const matchHtml = query ? ` matching "<strong>${escapeHtml(query)}</strong>"` : '';
      countText.innerHTML = `Showing <strong>${projects.length}</strong> project(s)${matchHtml}`;
    }

    if (projects.length === 0) {
      resultsContainer.innerHTML = `
        <div class="rp-card p-4 text-center">
          <i class="bi bi-check2-all display-5 text-success"></i>
          <h5 class="mt-2 fw-semibold">No matching projects found</h5>
          <p class="text-muted small mb-3">
            Your topic does not match any existing project in the repository.
          </p>
          <a href="/student/projects/new" class="btn btn-rp btn-sm px-3">Proceed to Submit Proposal</a>
        </div>
      `;
      return;
    }

    const cards = projects
      .map((p) => {
        const studentName = p.StudentFirstName
          ? `${p.StudentFirstName} ${p.StudentLastName || ''}`.trim()
          : 'Student';
        const dissertationHref = safeUrl(p.ProjectDissertation);
        const sourceCodeHref = safeUrl(p.ProjectSourceCodes);

        return `
          <div class="col-md-6">
            <div class="rp-card rp-card-hover h-100 p-3 d-flex flex-column">
              <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="badge bg-primary-subtle text-primary text-truncate">${escapeHtml(p.OptionName || p.OptionCode)}</span>
                  <span class="text-muted small text-nowrap">${escapeHtml(p.ProjectCode)}</span>
                </div>
                <span class="status-badge status-${escapeHtml(p.ProjectStatus)}">${escapeHtml(p.ProjectStatus)}</span>
              </div>

              <h5 class="h6 fw-bold mb-2">${escapeHtml(p.ProjectName)}</h5>

              <div class="rp-snippet-box small text-muted mb-3 flex-grow-1 d-grid gap-1">
                <div class="line-clamp-2">
                  <strong class="text-dark">Problem:</strong> ${escapeHtml(p.ProjectProblems)}
                </div>
                <div class="line-clamp-2">
                  <strong class="text-dark">Solution:</strong> ${escapeHtml(p.ProjectSolutions)}
                </div>
              </div>

              <div class="border-top pt-2 d-flex flex-wrap justify-content-between align-items-center gap-2 small">
                <span class="text-muted">
                  <i class="bi bi-person me-1"></i>${escapeHtml(studentName)} (${escapeHtml(p.StudentRegNumber || 'N/A')})
                </span>
                <div class="d-flex gap-2">
                  ${
                    dissertationHref
                      ? `<a href="${escapeHtml(dissertationHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-primary py-0 px-2">
                           <i class="bi bi-file-earmark-pdf me-1"></i>PDF
                         </a>`
                      : ''
                  }
                  ${
                    sourceCodeHref
                      ? `<a href="${escapeHtml(sourceCodeHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-secondary py-0 px-2">
                           <i class="bi bi-code-slash me-1"></i>Code
                         </a>`
                      : ''
                  }
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    resultsContainer.innerHTML = `<div class="row g-3">${cards}</div>`;
  }

  queryInput.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runSearch, 250);
  });

  optionSelect.addEventListener('change', () => {
    clearTimeout(debounceTimer);
    runSearch();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(debounceTimer);
    runSearch();
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', (e) => {
      e.preventDefault();
      clearTimeout(debounceTimer);
      queryInput.value = '';
      optionSelect.value = '';
      runSearch();
    });
  }
}

function safeUrl(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (value.startsWith('/')) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initHomeHeroGallery() {
  const mainImg = document.getElementById('heroShowcaseImg');
  const titleEl = document.getElementById('heroShowcaseTitle');
  const thumbBtns = document.querySelectorAll('.rp-hero-thumb');

  if (!mainImg || !thumbBtns.length) return;

  thumbBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      thumbBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      mainImg.style.opacity = '0.65';
      setTimeout(() => {
        mainImg.src = btn.dataset.heroImg || mainImg.src;
        mainImg.alt = btn.dataset.heroAlt || mainImg.alt;
        if (titleEl) titleEl.textContent = btn.dataset.heroTitle || '';
        mainImg.style.opacity = '1';
      }, 110);
    });
  });
}

function initHomeTrackGallery() {
  const filterBtns = document.querySelectorAll('.track-filter-btn');
  const cards = document.querySelectorAll('.track-card-col');
  const modalEl = document.getElementById('trackDetailModal');

  if (filterBtns.length && cards.length) {
    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.dataset.trackFilter;
        filterBtns.forEach((b) => {
          const isActive = b === btn;
          b.classList.toggle('active', isActive);
          b.classList.toggle('btn-rp', isActive);
          b.classList.toggle('btn-outline-primary', !isActive);
        });

        cards.forEach((col) => {
          const match = filter === 'all' || col.dataset.trackCategory === filter;
          col.classList.toggle('d-none', !match);
        });
      });
    });
  }

  if (modalEl) {
    const modalImg = document.getElementById('trackModalImg');
    const modalBadge = document.getElementById('trackModalBadge');
    const modalTitle = document.getElementById('trackModalTitle');
    const modalDesc = document.getElementById('trackModalDesc');

    modalEl.addEventListener('show.bs.modal', (event) => {
      const trigger = event.relatedTarget;
      if (!trigger) return;
      if (modalImg) modalImg.src = trigger.dataset.modalImg || '';
      if (modalBadge) modalBadge.textContent = trigger.dataset.modalBadge || '';
      if (modalTitle) modalTitle.textContent = trigger.dataset.modalTitle || '';
      if (modalDesc) modalDesc.textContent = trigger.dataset.modalDesc || '';
    });

    document.querySelectorAll('.rp-gallery-card').forEach((card) => {
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          card.click();
        }
      });
    });
  }
}
