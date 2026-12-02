// Páginas "Startups Baianas" (startups.html) e perfil da startup (startup.html?s=nome-da-startup).
// No painel (perfil.html) e na busca (cientistas.html), só fornece as startups para o app.js (window.BTXStartups).
// Lê só o arquivo público (data/ferramentas/gerar_startups_publico.js);
// nunca o startups.csv, que tem dados internos.
(() => {
  "use strict";

  const DATA_URL = "data/startups_publico.json";
  const LINKS_URL = "data/startups_pesquisadores.json"; // gerado por data/ferramentas/gerar_vinculos_startups.js
  const PHOTO_URL = "https://servicosweb.cnpq.br/wspessoa/servletrecuperafoto?tipo=1&id="; // a mesma do app.js
  const LOGO_PATH = "assets/startups/publico/";
  let startups = [];
  let links = null; // pesquisadores com aproximação na pesquisa: { startups, pesquisadores }

  const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]);

  // busca sem diferenciar maiúsculas nem acentos
  const normalize = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const slug = (name) => normalize(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const profileURL = (item) => `startup.html?s=${encodeURIComponent(item.id)}`;

  // Sem logo, o nome aparece no lugar dela. A letra diminui (de 1 até 0) conforme
  // a maior palavra e o tamanho do nome, para caber sem cortar.
  function nameScale(name) {
    const longestWord = Math.max(...name.split(/\s+/).map((word) => word.length));
    return Math.min(1, 8 / longestWord, Math.sqrt(11 / name.length)).toFixed(3);
  }

  function logoMarkup({ nome, logo, fundo }, className = "") {
    // fundo: "escuro", "verde" ou a cor do fundo da própria imagem (ex.: "#001c32")
    const color = logo && /^#[0-9a-f]{6}$/i.test(fundo || "") ? fundo : "";
    const logoClass = logo ? (fundo && !color ? ` startup-card__logo--${escapeHTML(fundo)}` : "") : " is-empty";
    return `<div class="startup-card__logo${logoClass}${className ? ` ${className}` : ""}"${color ? ` style="background:${color}"` : ""}>
      ${logo ? `<img src="${LOGO_PATH}${encodeURIComponent(logo)}" alt="Logo ${escapeHTML(nome)}" loading="lazy" decoding="async" />` : ""}
      <span aria-hidden="true" style="--name-scale:${nameScale(nome)}">${escapeHTML(nome)}</span>
    </div>`;
  }

  // logo que não carrega: mostra o nome
  function bindLogoFallbacks(container) {
    container.querySelectorAll(".startup-card__logo img").forEach((image) => {
      image.addEventListener("error", () => {
        image.parentElement.classList.remove("startup-card__logo--escuro", "startup-card__logo--verde");
        image.parentElement.style.removeProperty("background");
        image.parentElement.classList.add("is-empty");
        image.remove();
      }, { once: true });
    });
  }

  // Enfeites da moldura: faixa de logos e símbolos (só visuais; aqui sem a etiqueta da BTX)
  const BTX_FRAME_DECOR = `<span class="btx-frame__bar" aria-hidden="true"><img src="assets/marca-do-lado-da-gente.png" alt="" /></span>
    <svg class="btx-frame__marks" viewBox="0 0 96 16" aria-hidden="true"><path d="M1 1v14M5 1v14M8 1v14M13 1v14M16 1v14M21 1v14M25 1v14M28 1v14M33 1v14"/><path d="M50 2v12M44 8h12M46 4l8 8M54 4l-8 8M66 4l8 8M74 4l-8 8"/><circle cx="88" cy="8" r="4.5"/><circle cx="88" cy="8" r="1"/></svg>`;

  function siteLinkMarkup(item, className, content) {
    return `<a class="${className}" href="${escapeHTML(item.site)}" target="_blank" rel="noopener noreferrer" aria-label="Visitar o site de ${escapeHTML(item.nome)} (abre em nova aba)">${content}</a>`;
  }

  // O link do nome cobre o cartão inteiro (CSS); "Visitar site" fica por cima dele
  function cardMarkup(item) {
    return `<article class="startup-card">
      ${logoMarkup(item)}
      <h3><a class="startup-card__open" href="${profileURL(item)}">${escapeHTML(item.nome)}</a></h3>
      <p>${escapeHTML(item.diferencial)}</p>
      ${item.site ? siteLinkMarkup(item, "startup-card__link", 'Visitar site <span aria-hidden="true">↗</span>') : ""}
    </article>`;
  }

  async function loadStartups() {
    const response = await fetch(DATA_URL, { cache: "no-cache", signal: AbortSignal.timeout?.(10_000) });
    if (!response.ok) throw new Error(`Falha ao carregar as startups (${response.status})`);
    const payload = await response.json();
    startups = payload.startups.map((item) => ({
      ...item,
      id: slug(item.nome),
      queueId: `startup-${slug(item.nome)}`.slice(0, 64), // código na fila do telão (o banco aceita até 64 letras)
      searchable: normalize(`${item.nome} ${item.diferencial}`)
    }));
  }

  // Nunca lança erro: sem este arquivo, os perfis abrem sem os quadros de aproximação
  let loadingLinks = null;
  function loadLinks() {
    loadingLinks ||= (async () => {
      try {
        const response = await fetch(LINKS_URL, { cache: "no-cache", signal: AbortSignal.timeout?.(10_000) });
        if (!response.ok) throw new Error(`Falha ao carregar as aproximações (${response.status})`);
        links = await response.json();
      } catch (error) {
        console.warn("Aproximações na pesquisa indisponíveis:", error);
        loadingLinks = null; // tenta de novo no próximo perfil
      }
    })();
    return loadingLinks;
  }

  // Quadro do perfil da startup: até 10 pesquisadores, de A+ até D (a ordem já vem pronta do arquivo)
  function researchersMarkup(item) {
    const people = (links?.startups[item.id] || [])
      .map((id) => ({ id, ...links.pesquisadores[id] }))
      .filter((person) => person.nome);
    if (!people.length) return "";
    return `<div class="startup-profile__research research-carousel" role="group" aria-labelledby="research-title">
          <div class="research-carousel__head">
            <h2 id="research-title">Pesquisadores com Aproximação na pesquisa</h2>
            <div class="research-carousel__nav">
              <button type="button" data-carousel="-1" aria-label="Pesquisadores anteriores"><span aria-hidden="true">‹</span></button>
              <button type="button" data-carousel="1" aria-label="Próximos pesquisadores"><span aria-hidden="true">›</span></button>
            </div>
          </div>
          <ul class="research-carousel__track">
            ${people.map((person) => `<li><a href="perfil.html?id=${encodeURIComponent(person.id)}" title="${escapeHTML(person.nome)}" draggable="false" data-researcher="${escapeHTML(person.id)}">
              <span class="research-carousel__photo">
                <span aria-hidden="true">${escapeHTML(personInitials(person.nome))}</span>
                ${person.foto ? `<img src="${PHOTO_URL}${encodeURIComponent(person.foto)}" alt="" decoding="async" draggable="false" />` : ""}
              </span>
              <strong>${escapeHTML(person.nome)}</strong>
            </a></li>`).join("")}
          </ul>
        </div>`;
  }

  const personInitials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("pt-BR");

  // Carrossel: avança sozinho, um por vez, e volta ao começo. Para com o mouse em cima ou
  // com o foco do teclado e espera um pouco depois de um toque.
  const CAROUSEL_DELAY = 3_000;
  const CAROUSEL_PAUSE = 8_000;
  let carouselTimer = null;

  // O quadro da logo acompanha a altura do bloco ao lado (nome + diferencial); o CSS usa --logo-size em paisagem
  function bindLogoSize(root) {
    const profile = root.querySelector(".startup-profile");
    const box = profile?.querySelector(".startup-profile__about-box");
    if (!box) return;
    new ResizeObserver(() => profile.style.setProperty("--logo-size", `${Math.round(box.getBoundingClientRect().height)}px`)).observe(box);
  }

  function bindCarousel(root) {
    window.clearInterval(carouselTimer);
    const carousel = root.querySelector(".research-carousel");
    if (!carousel) return;
    const track = carousel.querySelector(".research-carousel__track");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // As iniciais ficam até a foto chegar. Sem foto, o CNPq devolve um boneco de 95×99 px.
    track.querySelectorAll("img").forEach((image) => {
      image.addEventListener("load", () => {
        if (image.naturalWidth === 95 && image.naturalHeight === 99) image.remove();
        else image.classList.add("is-loaded");
      }, { once: true });
      image.addEventListener("error", () => image.remove(), { once: true });
    });

    // durante a animação, conta a partir do destino, para nenhum toque na seta se perder
    let target = 0;
    let movingUntil = 0;
    const move = (direction) => {
      const [first, second] = track.children;
      if (!second) return;
      const step = second.offsetLeft - first.offsetLeft;
      const end = track.scrollWidth - track.clientWidth;
      const from = Date.now() < movingUntil ? target : track.scrollLeft;
      if (direction > 0 && from >= end - 4) target = 0;
      else if (direction < 0 && from <= 4) target = end;
      else target = Math.max(0, Math.min(end, (Math.round(from / step) + direction) * step));
      movingUntil = Date.now() + 700;
      track.scrollTo({ left: target, behavior: reducedMotion ? "instant" : "smooth" });
    };

    let pausedUntil = 0;
    track.addEventListener("pointerdown", () => { movingUntil = 0; }); // arrastou: vale a posição real
    const pause = () => { pausedUntil = Date.now() + CAROUSEL_PAUSE; };
    ["pointerdown", "touchmove", "wheel", "keydown"].forEach((type) => carousel.addEventListener(type, pause, { passive: true }));
    carousel.querySelectorAll("[data-carousel]").forEach((button) => button.addEventListener("click", () => {
      pause();
      move(Number(button.dataset.carousel));
    }));

    // se todos já aparecem (tela larga ou poucos nomes), as setas somem
    new ResizeObserver(() => {
      carousel.classList.toggle("is-static", track.scrollWidth <= track.clientWidth + 4);
    }).observe(track);

    if (reducedMotion) return;
    const canHover = window.matchMedia("(hover: hover)").matches;
    const timer = window.setInterval(() => {
      if (!track.isConnected) window.clearInterval(timer); // o painel já mostra outro perfil
      else if (Date.now() >= pausedUntil && !(canHover && carousel.matches(":hover")) && !carousel.querySelector(":focus-visible")) move(1);
    }, CAROUSEL_DELAY);
    carouselTimer = timer;
  }

  // Startups em que o pesquisador aparece, em ordem alfabética
  async function startupsForResearcher(id) {
    await Promise.all([ensureLoaded(), loadLinks()]);
    return startups.filter((item) => links?.startups[item.id]?.includes(String(id)));
  }

  // Quadro do perfil do pesquisador (desenhado pelo app.js, nos dois layouts da página)
  function renderResearcherStartups(container, items, onStartup) {
    container.innerHTML = `<h2>Startups com Aproximação na pesquisa</h2>
      <ul class="research-startups__list">
        ${items.map((item) => `<li><a href="${profileURL(item)}" title="${escapeHTML(item.nome)}">${item.logo ? logoMarkup(item) : ""}<strong>${escapeHTML(item.nome)}</strong></a></li>`).join("")}
      </ul>`;
    container.hidden = false;
    // o nome já aparece ao lado: se a logo falhar, ela só some
    container.querySelectorAll(".startup-card__logo img").forEach((image) => {
      image.addEventListener("error", () => image.parentElement.remove(), { once: true });
    });
    container.querySelectorAll("a").forEach((link, index) => link.addEventListener("click", (event) => {
      event.preventDefault();
      onStartup(items[index]);
    }));
  }

  const errorMarkup = '<div class="empty-state" role="alert"><h3>Não foi possível carregar as startups</h3><p>Verifique a conexão e tente de novo.</p></div>';

  // ===== Lista =====
  async function initializeList() {
    const grid = document.querySelector("#startup-grid");
    const count = document.querySelector("#startup-count");
    const search = document.querySelector("#startup-search");

    const render = () => {
      const term = normalize(search.value.trim());
      const filtered = startups.filter((item) => item.searchable.includes(term));
      count.textContent = `${filtered.length} ${filtered.length === 1 ? "startup" : "startups"}`;
      grid.innerHTML = filtered.length
        ? filtered.map(cardMarkup).join("")
        : '<div class="empty-state"><h3>Nenhuma startup encontrada</h3><p>Tente buscar por outra palavra.</p></div>';
      bindLogoFallbacks(grid);
    };

    try {
      await loadStartups();
      render();
      search.addEventListener("input", render);
      document.querySelector("#startup-clear").addEventListener("click", () => {
        search.value = "";
        render();
        search.focus();
      });
    } catch (error) {
      console.error("Não foi possível carregar as startups:", error);
      count.textContent = "";
      grid.innerHTML = errorMarkup;
    }
  }

  // ===== Perfil =====
  function pickRandom(excluded, size) {
    const pool = startups.filter((item) => item !== excluded);
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, size);
  }

  function renderProfile(root) {
    const id = new URLSearchParams(window.location.search).get("s");
    const item = startups.find((startup) => startup.id === id);
    if (!item) {
      document.title = "Startup não encontrada • Ciência na Bahia";
      root.innerHTML = `<div class="empty-state"><h1>Startup não encontrada</h1>
        <p><a class="touch-button" href="startups.html">Ver todas as startups</a></p></div>`;
      return;
    }

    document.title = `${item.nome} • Startups Baianas`;
    const [next, ...others] = pickRandom(item, 4);
    root.innerHTML = profileMarkup(item, others, `
          <a class="touch-button" href="startups.html"><span aria-hidden="true">←</span> Todas as startups</a>
          <a class="touch-button touch-button--primary" href="${profileURL(next)}">Conheça outra startup <span aria-hidden="true">→</span></a>`);
    addTelaoButton(root, item);
    bindLogoFallbacks(root);
    bindCarousel(root);
    bindLogoSize(root);
  }

  // Só aparece no celular/tablet, como no perfil do pesquisador; o envio fica no app.js
  function addTelaoButton(root, item) {
    root.insertAdjacentHTML("afterbegin", `<div class="mobile-actions mobile-actions--single">
      <button class="telao-button" type="button" data-telao><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2v6m0 16v6M2 16h6m16 0h6M6 6l4 4m12 12 4 4M26 6l-4 4M10 22l-4 4"/><circle cx="16" cy="16" r="5"/></svg> <span>Mostrar no Telão da BTX</span></button>
    </div>`);
    root.querySelector("[data-telao]").addEventListener("click", (event) => window.BTXTelao?.request(item.queueId, event.currentTarget));
  }

  function profileMarkup(item, others, controls, className = "") {
    return `<article class="startup-profile${className}" aria-labelledby="startup-name">
      <div class="startup-profile__side-box">
      <section class="startup-profile__side btx-frame"><div class="btx-frame__inner">
        ${logoMarkup(item, "startup-profile__logo")}
      </div>${BTX_FRAME_DECOR}<p class="startup-profile__side-title">Startup</p></section>
      ${item.cidade ? `<p class="startup-profile__city"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/></svg><span class="sr-only">Cidade: </span>${escapeHTML(item.cidade)}</p>` : ""}
        <div class="startup-profile__more">
          <h2>Conheça também</h2>
          <div class="startup-profile__others">
            ${others.map((other) => `<a class="startup-mini" href="${profileURL(other)}">${logoMarkup(other)}<strong>${escapeHTML(other.nome)}</strong></a>`).join("")}
          </div>
        </div>
      </div>
      <section class="startup-profile__info">
        <div class="startup-profile__about-box">
          <h1 id="startup-name" class="startup-profile__band" tabindex="-1">${escapeHTML(item.nome)}</h1>
          <div class="startup-profile__about">
            <p>${escapeHTML(item.diferencial)}</p>
          </div>
        </div>
        ${researchersMarkup(item)}
        <div class="startup-profile__controls">${controls}
        </div>
      </section>
    </article>`;
  }

  // ===== Busca junto com os cientistas (cientistas.html) =====
  let loading = null;

  // Carrega uma vez só, mesmo com várias letras digitadas em seguida; se falhar, tenta na próxima busca
  function ensureLoaded() {
    loading ||= loadStartups().catch((error) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  async function searchStartups(text) {
    await ensureLoaded();
    const term = normalize(text.trim());
    return startups.filter((item) => item.searchable.includes(term));
  }

  function renderCards(grid, items) {
    grid.innerHTML = items.map(cardMarkup).join("");
    bindLogoFallbacks(grid);
  }

  // ===== Painel dos pesquisadores (perfil.html) =====
  const DECK_KEY = "btxBaralhoStartups";
  let deck = [];
  let deckRead = false;

  const loadForPanel = () => Promise.all([ensureLoaded(), loadLinks()]);

  // Próxima startup sorteada, sem repetir até passar por todas (a sequência fica salva no navegador)
  async function drawStartup() {
    await loadForPanel();
    if (!deckRead) {
      deckRead = true;
      try {
        const saved = JSON.parse(localStorage.getItem(DECK_KEY) || "[]");
        if (Array.isArray(saved)) deck = saved;
      } catch { /* sem armazenamento: começa uma sequência nova */ }
    }
    const next = () => {
      const id = deck.pop();
      return startups.find((startup) => startup.id === id);
    };
    let item = null;
    while (!item && deck.length) item = next(); // pula quem saiu da base
    if (!item) {
      deck = pickRandom(null, startups.length).map((startup) => startup.id);
      item = next() || null;
    }
    try { localStorage.setItem(DECK_KEY, JSON.stringify(deck)); } catch { /* vale só nesta visita */ }
    return item;
  }

  // Os toques trocam o perfil no próprio painel, sem sair da página
  function renderInPanel(root, item, { onStartup, onAnotherStartup, onResearcher, onLinkedResearcher }) {
    const others = pickRandom(item, 3);
    root.innerHTML = profileMarkup(item, others, `
          <button class="touch-button" type="button" data-panel-startup>Conheça outra startup</button>
          <button class="touch-button touch-button--primary" type="button" data-discover>Conheça outro talento</button>`, " startup-profile--panel");
    addTelaoButton(root, item);
    bindLogoFallbacks(root);
    bindCarousel(root);
    bindLogoSize(root);
    root.querySelectorAll(".startup-mini").forEach((link, index) => link.addEventListener("click", (event) => {
      event.preventDefault();
      onStartup(others[index]);
    }));
    root.querySelectorAll("[data-researcher]").forEach((link) => link.addEventListener("click", (event) => {
      if (onLinkedResearcher(link.dataset.researcher)) event.preventDefault(); // se não achar, segue o link
    }));
    root.querySelector("[data-panel-startup]").addEventListener("click", onAnotherStartup);
    root.querySelector("[data-discover]").addEventListener("click", onResearcher);
  }

  async function initializeProfile() {
    const root = document.querySelector("#startup-content");
    try {
      await Promise.all([loadStartups(), loadLinks()]);
      renderProfile(root);
      window.scrollTo(0, 0);
    } catch (error) {
      console.error("Não foi possível carregar a startup:", error);
      root.innerHTML = errorMarkup;
    }
  }

  const { page } = document.body.dataset;
  if (page === "startup") initializeProfile();
  else if (page === "startups") initializeList();
  else {
    window.BTXStartups = {
      load: loadForPanel,
      fromQueue: (queueId) => startups.find((item) => item.queueId === queueId),
      draw: drawStartup,
      render: renderInPanel,
      search: searchStartups,
      renderCards,
      forResearcher: startupsForResearcher,
      renderForResearcher: renderResearcherStartups
    };
  }
})();
