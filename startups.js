// Página "Startups Baianas". Lê só o arquivo público (data/ferramentas/gerar_startups_publico.js);
// nunca o startups.csv, que tem dados internos.
(() => {
  "use strict";

  const DATA_URL = "data/startups_publico.json";
  const LOGO_PATH = "assets/startups/publico/";

  const grid = document.querySelector("#startup-grid");
  const count = document.querySelector("#startup-count");
  const search = document.querySelector("#startup-search");
  let startups = [];

  const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]);

  // busca sem diferenciar maiúsculas nem acentos
  const normalize = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  const initials = (name) => name.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).slice(0, 2)
    .map((word) => word[0]).join("").toLocaleUpperCase("pt-BR");

  function cardMarkup({ nome, diferencial, site, logo, fundo }) {
    const logoClass = logo ? (fundo ? ` startup-card__logo--${escapeHTML(fundo)}` : "") : " is-empty";
    return `<article class="startup-card">
      <div class="startup-card__logo${logoClass}">
        ${logo ? `<img src="${LOGO_PATH}${encodeURIComponent(logo)}" alt="Logo ${escapeHTML(nome)}" loading="lazy" decoding="async" />` : ""}
        <span aria-hidden="true">${escapeHTML(initials(nome))}</span>
      </div>
      <h3>${escapeHTML(nome)}</h3>
      <p>${escapeHTML(diferencial)}</p>
      ${site ? `<a class="startup-card__link" href="${escapeHTML(site)}" target="_blank" rel="noopener noreferrer" aria-label="Visitar o site de ${escapeHTML(nome)} (abre em nova aba)">Visitar site <span aria-hidden="true">↗</span></a>` : ""}
    </article>`;
  }

  function render() {
    const term = normalize(search.value.trim());
    const filtered = startups.filter((item) => item.searchable.includes(term));
    count.textContent = `${filtered.length} ${filtered.length === 1 ? "startup" : "startups"}`;
    grid.innerHTML = filtered.length
      ? filtered.map(cardMarkup).join("")
      : '<div class="empty-state"><h3>Nenhuma startup encontrada</h3><p>Tente buscar por outra palavra.</p></div>';
    grid.querySelectorAll(".startup-card__logo img").forEach((image) => {
      image.addEventListener("error", () => {
        image.parentElement.className = "startup-card__logo is-empty";
        image.remove();
      }, { once: true });
    });
  }

  async function initialize() {
    try {
      const response = await fetch(DATA_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(`Falha ao carregar as startups (${response.status})`);
      const payload = await response.json();
      startups = payload.startups.map((item) => ({ ...item, searchable: normalize(`${item.nome} ${item.diferencial}`) }));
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
      grid.innerHTML = '<div class="empty-state" role="alert"><h3>Não foi possível carregar as startups</h3><p>Verifique a conexão e tente de novo.</p></div>';
    }
  }

  initialize();
})();
