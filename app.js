(() => {
  "use strict";

  // Base gerada por data/atualizar_dados.js: índice compacto em 16 partes + textos longos em partes
  const DATA_VERSION = "20261204-sharded-index";
  const INDEX_MANIFEST_URL = `data/publico/indice/manifesto.json?v=${DATA_VERSION}`;
  const INDEX_PARTS_URL = "data/publico/indice";
  const DETAILS_URL = "data/publico/detalhes";
  const INDEX_FIELDS = [
    "nome", "id", "area", "area_ia", "instituicao", "sigla",
    "sexo", "lattes_id", "lattes_10_id", "orcid", "formacao_ia", "graduacao",
    "tematica_ia", "cidade", "artigos", "livros", "capitulos", "patentes",
    "softwares", "marcas", "indice_h", "citacoes", "indice_i10", "trabalhos",
    "openalex", "classificacao", "bolsa_produtividade"
  ];
  const PAULO_TEMPLATE_IMAGE = "assets/perfil-template-btx.png";
  // no celular a ficha não mostra o brasão do Estado
  const PAULO_TEMPLATE_IMAGE_PHONE = "assets/perfil-template-btx-celular.png";
  const isPhoneScreen = () => document.documentElement.classList.contains("is-handheld") || window.matchMedia("(max-width: 760px)").matches;
  const RESEARCHER_PAGE_SIZE = 10;
  // cartões de instituição em Cientistas (as demais continuam na busca)
  const INSTITUTION_TILES = 12;
  const LAST_DISCOVERY_KEY = "cienciaDelasLastResearcherId";
  const LOVE_STORAGE_KEY = "cienciaDelasLoveCounts";
  const AUTO_ROTATION_STORAGE_KEY = "cienciaDelasAutoRotation";
  const AUTO_ROTATION_DELAY = 30_000;
  // Quadros do perfil, nesta ordem (key = campo do pesquisador; threshold = valor mínimo para aparecer).
  // Primeiro as produções; citações e índice h entram se sobrar lugar.
  const MAX_METRICS = 6;
  const SHOWCASE_METRICS = [
    { key: "artigos", label: "Artigos", icon: "document", threshold: 1 },
    { key: "livros", label: "Livros", icon: "book", threshold: 1 },
    { key: "capitulos", label: "Capítulos", icon: "bookmark", threshold: 1 },
    { key: "patentes", label: "Patentes", icon: "patent", threshold: 1 },
    { key: "softwares", label: "Programas de computador", icon: "code", threshold: 1 },
    { key: "marcas", label: "Marcas", icon: "trademark", threshold: 1 },
    { key: "citacoes", label: "Citações", icon: "quote", threshold: 100 },
    { key: "indiceH", label: "Índice h", icon: "chart", threshold: 5 }
  ];
  const INSTITUTION_LOGOS = {
    EBMSP: "assets/instituicoes/ebmsp.png",
    "FIOCRUZ-BA": "assets/instituicoes/fiocruz-ba.png",
    IFBA: "assets/instituicoes/ifba.png",
    UNEB: "assets/instituicoes/uneb.png",
    UEFS: "assets/instituicoes/uefs.png",
    UESC: "assets/instituicoes/uesc.png",
    UESB: "assets/instituicoes/uesb.png",
    UFBA: "assets/instituicoes/ufba.png",
    UFOB: "assets/instituicoes/ufob.png",
    UFRB: "assets/instituicoes/ufrb.png",
    UFSB: "assets/instituicoes/ufsb.png"
  };

  const page = document.body.dataset.page;
  const params = new URLSearchParams(window.location.search);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let researchers = [];
  let dataSourceLabel = "";
  let currentProfileId = null;
  let autoRotationEnabled = false;
  let autoRotationTimer = null;

  const escapeHTML = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;"
  })[char]);

  function validText(value) {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    return text && !["null", "undefined", "nan"].includes(text.toLowerCase()) ? text : null;
  }

  function firstText(...values) {
    for (const value of values) {
      const text = validText(value);
      if (text) return text;
    }
    return null;
  }

  function toNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    const text = validText(value);
    if (!text) return null;
    const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : null;
  }

  const numberFormatter = new Intl.NumberFormat("pt-BR");
  const formatNumber = (value) => Number.isFinite(Number(value)) ? numberFormatter.format(Number(value)) : "0";
  const displayOrFallback = (value) => validText(value) || "Não informado";
  const displayPublicText = (value) => displayOrFallback(value)
    .replace(/\\n/g, "\n")
    .replace(/\bsoftwares\b/gi, "programas de computador")
    .replace(/\bsoftware\b/gi, "programa de computador");

  const areaLabels = {
    CIENCIAS_AGRARIAS: "Ciências Agrárias",
    CIENCIAS_BIOLOGICAS: "Ciências Biológicas",
    CIENCIAS_DA_SAUDE: "Ciências da Saúde",
    CIENCIAS_EXATAS_E_DA_TERRA: "Ciências Exatas e da Terra",
    CIENCIAS_HUMANAS: "Ciências Humanas",
    CIENCIAS_SOCIAIS_APLICADAS: "Ciências Sociais Aplicadas",
    ENGENHARIAS: "Engenharias",
    LINGUISTICA_LETRAS_E_ARTES: "Linguística, Letras e Artes"
  };

  function areaKey(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .toUpperCase();
  }

  function displayArea(value) {
    const text = validText(value);
    if (!text) return null;
    const key = areaKey(text);
    if (areaLabels[key]) return areaLabels[key];
    return text.toLocaleLowerCase("pt-BR").replace(/(^|\s)\S/g, (letter) => letter.toLocaleUpperCase("pt-BR"));
  }

  function displayInstitutionName(value) {
    const text = validText(value);
    if (!text) return null;
    const lowercaseWords = new Set(["da", "de", "do", "das", "dos", "e"]);
    return text
      .toLocaleLowerCase("pt-BR")
      .replace(/(^|\s|-)\S/g, (match) => {
        const prefix = match.slice(0, -1);
        const letter = match.slice(-1);
        return `${prefix}${letter.toLocaleUpperCase("pt-BR")}`;
      })
      .replace(/\b(da|de|do|das|dos|e)\b/gi, (word) => lowercaseWords.has(word.toLocaleLowerCase("pt-BR"))
        ? word.toLocaleLowerCase("pt-BR")
        : word);
  }

  function pick(record, ...keys) {
    return firstText(...keys.map((key) => record[key]));
  }

  // Textos do Lattes podem trazer códigos HTML (&#10;, &quot;…); o escapeHTML continua sendo aplicado na tela
  const HTML_ENTITIES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  function decodeEntities(value) {
    const text = validText(value);
    if (!text || !text.includes("&")) return text;
    return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|quot|apos|lt|gt|nbsp));/gi, (match, decimal, hex, name) => {
      if (name) return HTML_ENTITIES[name.toLowerCase()];
      const code = decimal ? Number(decimal) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }).normalize("NFC");
  }

  function makeAreas(rawArea, rawAreaIA) {
    const source = firstText(rawArea, rawAreaIA);
    if (!source) return [];
    return [...new Set(source.split(";").map((item) => displayArea(item)).filter(Boolean))];
  }

  function normalizeResearcher(record) {
    const nome = pick(record, "nome");
    const id = pick(record, "id");
    if (!id || !nome) return null;

    const rawArea = pick(record, "area");
    const rawAreaIA = pick(record, "area_ia");
    const areas = makeAreas(rawArea, rawAreaIA);
    const institution = pick(record, "instituicao");
    const sigla = pick(record, "sigla");

    return {
      id,
      nome,
      sexo: (pick(record, "sexo") || "").toUpperCase(),
      lattesId: pick(record, "lattes_id"),
      lattes10Id: pick(record, "lattes_10_id"),
      orcid: pick(record, "orcid"),
      graduacao: pick(record, "formacao_ia", "graduacao"),
      area: areas[0] || displayArea(rawAreaIA) || displayArea(rawArea) || "Área não informada",
      areas,
      tematica: pick(record, "tematica_ia") || "Temática não informada",
      tema: null, // vem de loadDetails
      cidade: pick(record, "cidade") || "Cidade não informada",
      instituicao: displayInstitutionName(institution) || "Instituição não informada",
      sigla: sigla || displayInstitutionName(institution) || "Instituição",
      resumo: "Informação biográfica não disponível na base.", // resumo e abstractAI vêm de loadDetails
      abstractAI: null,
      topicos: [], // biografia em tópicos, também de loadDetails
      temBiografia: false, // também de loadDetails
      artigos: toNumber(pick(record, "artigos")),
      livros: toNumber(pick(record, "livros")),
      capitulos: toNumber(pick(record, "capitulos")),
      patentes: toNumber(pick(record, "patentes")),
      softwares: toNumber(pick(record, "softwares")),
      marcas: toNumber(pick(record, "marcas")),
      indiceH: toNumber(pick(record, "indice_h")),
      citacoes: toNumber(pick(record, "citacoes")),
      indiceI10: toNumber(pick(record, "indice_i10")),
      trabalhos: toNumber(pick(record, "trabalhos")),
      openalex: pick(record, "openalex"),
      classificacao: pick(record, "classificacao"),
      bolsa: pick(record, "bolsa_produtividade") // bolsa de produtividade do CNPq, ex.: "PQ 1A"
    };
  }

  function dedupeResearcherList(items) {
    const unique = new Map();
    items.forEach((item) => {
      if (!item) return;
      const key = String(item.id || item.nome).toLocaleLowerCase("pt-BR");
      if (!unique.has(key)) unique.set(key, item);
    });
    const collator = new Intl.Collator("pt-BR");
    return [...unique.values()].sort((a, b) => collator.compare(a.nome, b.nome));
  }

  function decodeIndexColumn(encoded, expectedLength) {
    const binary = atob(encoded);
    if (binary.length !== expectedLength * 2) throw new Error("Coluna compacta da base inválida");
    const values = new Uint16Array(expectedLength);
    for (let index = 0; index < expectedLength; index += 1) {
      values[index] = binary.charCodeAt(index * 2) | (binary.charCodeAt(index * 2 + 1) << 8);
    }
    return values;
  }

  async function loadResearchers() {
    const manifestResponse = await fetch(INDEX_MANIFEST_URL);
    if (!manifestResponse.ok) throw new Error(`Falha ao carregar o manifesto da base (${manifestResponse.status})`);
    const manifest = await manifestResponse.json();
    const { campos, dicionarios, partes, campos_diretos: directFields } = manifest;
    if (!Array.isArray(campos) || !Array.isArray(partes) || !dicionarios || !Number.isInteger(directFields)) {
      throw new Error("Estrutura do manifesto da base inválida");
    }

    const payloads = await Promise.all(partes.map(async ({ arquivo }) => {
      const response = await fetch(`${INDEX_PARTS_URL}/${encodeURIComponent(arquivo)}?v=${DATA_VERSION}`);
      if (!response.ok) throw new Error(`Falha ao carregar uma parte da base (${response.status})`);
      const payload = await response.json();
      if (!Number.isInteger(payload.registros) || !Array.isArray(payload.colunas) || payload.colunas.length !== campos.length) {
        throw new Error("Estrutura de uma parte da base inválida");
      }
      return payload;
    }));
    const totalRows = payloads.reduce((total, payload) => total + payload.registros, 0);
    if (totalRows !== manifest.total_registros) throw new Error("Base incompleta");
    // monta só as colunas que o painel usa (mais leve no celular)
    const columns = INDEX_FIELDS.map((field) => [field, campos.indexOf(field)]).filter(([, index]) => index >= 0);
    const normalized = dedupeResearcherList(payloads.flatMap((payload) => {
      const decoded = payload.colunas.map((column, index) => index < directFields
        ? column
        : decodeIndexColumn(column, payload.registros));
      return Array.from({ length: payload.registros }, (_, rowIndex) => {
        const record = {};
        for (const [field, index] of columns) {
          const value = decoded[index][rowIndex];
          record[field] = index < directFields ? value : dicionarios[field]?.[value];
        }
        return normalizeResearcher(record);
      });
    }));
    if (!normalized.length) throw new Error("Base sem cientistas válidos");
    dataSourceLabel = "Base de dados do Observatório";
    return normalized;
  }

  // Biografia, resumo e tema ficam em data/publico/detalhes/XX.json (XX = início do id)
  // e só são baixados quando o perfil é aberto. Nunca lança erro: sem rede, o perfil abre sem o texto.
  async function loadDetails(researcher) {
    if (!researcher || researcher.detailsLoaded) return;
    const id = String(researcher.id);
    const prefix = id.slice(0, 2).toLowerCase();
    const part = /^[0-9a-f]{2}$/.test(prefix) ? prefix : "xx";
    try {
      const response = await fetch(`${DETAILS_URL}/${part}.json?v=${DATA_VERSION}`, { signal: AbortSignal.timeout?.(10_000) });
      if (!response.ok) throw new Error(`Falha ao carregar os detalhes (${response.status})`);
      const details = (await response.json())[id] || {};
      researcher.resumo = decodeEntities(details.biografia) || researcher.resumo;
      researcher.abstractAI = decodeEntities(details.abstract_ai);
      researcher.topicos = String(details.biografia_topicos || "")
        .split(/(?:^|\n)\s*•\s*/)
        .map((topic) => (decodeEntities(topic) || "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      // o texto que aparece no perfil precisa ter letras ("." ou "0000" não é biografia)
      const shownBio = researcher.topicos.join(" ") || researcher.abstractAI || details.biografia;
      researcher.temBiografia = /\p{L}/u.test(validText(shownBio) || "");
      researcher.tema = decodeEntities(details.tema_ia);
      researcher.sexo = (pick(details, "sexo") || researcher.sexo || "").toUpperCase();
      researcher.lattesId = pick(details, "lattes_id") || researcher.lattesId;
      researcher.orcid = pick(details, "orcid") || researcher.orcid;
      researcher.artigos = toNumber(pick(details, "artigos"));
      researcher.livros = toNumber(pick(details, "livros"));
      researcher.capitulos = toNumber(pick(details, "capitulos"));
      researcher.patentes = toNumber(pick(details, "patentes"));
      researcher.softwares = toNumber(pick(details, "softwares"));
      researcher.marcas = toNumber(pick(details, "marcas"));
      researcher.indiceH = toNumber(pick(details, "indice_h"));
      researcher.citacoes = toNumber(pick(details, "citacoes"));
      researcher.indiceI10 = toNumber(pick(details, "indice_i10"));
      researcher.trabalhos = toNumber(pick(details, "trabalhos"));
      researcher.openalex = pick(details, "openalex") || researcher.openalex;
      researcher.classificacao = pick(details, "classificacao") || researcher.classificacao;
      researcher.detailsLoaded = true;
    } catch (error) {
      console.warn("Detalhes do perfil indisponíveis:", error);
    }
  }

  // sigla para mostrar na tela (vazia quando a pessoa não tem instituição informada)
  const publicSigla = (researcher) => (researcher.sigla === "Instituição" ? "" : researcher.sigla || "");

  function initials(name = "") {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toLocaleUpperCase("pt-BR");
  }

  function unique(key) {
    return [...new Set(researchers.map((item) => item[key]).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  function uniqueAreas() {
    return [...new Set(researchers.flatMap((item) => item.areas?.length ? item.areas : [item.area]).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  function navigate(path) {
    window.location.href = path;
  }

  function openProfile(id) {
    navigate(`perfil.html?id=${encodeURIComponent(id)}`);
  }

  function goHome() {
    navigate("index.html");
  }

  function goBack() {
    if (window.history.length > 1) window.history.back();
    else goHome();
  }

  function iconSVG(name) {
    const paths = {
      person: '<circle cx="16" cy="10" r="5"/><path d="M7 28c1-7 4-10 9-10s8 3 9 10"/>',
      flask: '<path d="M12 3h8M14 3v7L7 24a4 4 0 0 0 3.5 6h11a4 4 0 0 0 3.5-6l-7-14V3"/><path d="M10 23h12"/>',
      degree: '<path d="m3 11 13-7 13 7-13 7-13-7Z"/><path d="M8 14v7c2 3 14 3 16 0v-7"/>',
      document: '<path d="M8 3h12l5 5v21H8V3Z"/><path d="M20 3v6h6M12 15h9m-9 5h9m-9 5h6"/>',
      institution: '<path d="M4 12h24L16 4 4 12Zm3 3v10m6-10v10m6-10v10m6-10v10M4 28h24"/>',
      location: '<path d="M16 29S7 21 7 13a9 9 0 1 1 18 0c0 8-9 16-9 16Z"/><circle cx="16" cy="13" r="3"/>',
      quote: '<path d="M12 10H7v6h4v2c0 2-1 3-4 4M25 10h-5v6h4v2c0 2-1 3-4 4"/>',
      chart: '<path d="M5 27V17h6v10m5 0V6h6v21m5 0V12h-5"/><path d="M3 27h26"/>',
      book: '<path d="M7 5h10a4 4 0 0 1 4 4v18H10a3 3 0 0 0-3 3V5Z"/><path d="M21 5h3a2 2 0 0 1 2 2v20h-5"/>',
      patent: '<path d="M9 4h14v24H9V4Z"/><path d="M13 9h6m-6 5h6m-6 5h4"/><path d="m19 22 2 2 4-5"/>',
      trademark: '<circle cx="16" cy="16" r="12"/><path d="M12 22V10h5a3.5 3.5 0 0 1 0 7h-5m4 0 4 5"/>',
      code: '<path d="m11 10-5 6 5 6M21 10l5 6-5 6M18 7l-4 18"/>',
      heart: '<path d="M16 28S5 21.5 5 12.5A6.5 6.5 0 0 1 16 8a6.5 6.5 0 0 1 11 4.5C27 21.5 16 28 16 28Z"/>',
      bookmark: '<path d="M9 4h14v25l-7-4-7 4V4Z"/>',
      spark: '<path d="M16 2v6m0 16v6M2 16h6m16 0h6M6 6l4 4m12 12 4 4M26 6l-4 4M10 22l-4 4"/><circle cx="16" cy="16" r="5"/>',
      people: '<circle cx="11" cy="11" r="4"/><path d="M3 26c0-6 3-9 8-9s8 3 8 9"/><circle cx="22" cy="12" r="3.5"/><path d="M22 18c4 0 7 3 7 8"/>',
      microscope: '<path d="m13 4 6 2-4 12-6-2 4-12Z"/><path d="M19 11a9 9 0 0 1 1 16M6 28h20M8 22h9"/>',
      clipboard: '<path d="M11 6H7v23h18V6h-4"/><path d="M11 3h10v6H11V3Zm1 13h8m-8 6h8"/>',
      medal: '<circle cx="16" cy="20" r="8"/><path d="M12 13 7 3h6l3 6 3-6h6l-5 10M16 16v8"/>',
      star: '<path d="m16 4 3.7 7.6 8.3 1.2-6 5.9 1.4 8.3-7.4-3.9L8.6 27 10 18.7 4 12.8l8.3-1.2L16 4Z"/>',
      megaphone: '<path d="M4 18v-5h5l12-6v17L9 18H4Zm5 0l2 8h4l-2-7"/>'
    };
    return `<svg viewBox="0 0 32 32" aria-hidden="true">${paths[name] || paths.spark}</svg>`;
  }

  function setSourceNotes() {
    document.querySelectorAll("[data-source-note]").forEach((note) => {
      note.textContent = dataSourceLabel;
    });
  }

  function setLoadingState() {
    if (page === "perfil") {
      const status = document.querySelector("#profile-status");
      if (status) {
        status.classList.remove("is-complete");
        status.textContent = "Carregando dados do perfil...";
      }
    }

    if (page === "cientistas") {
      const grid = document.querySelector("#researcher-grid");
      const count = document.querySelector("#result-count");
      if (count) count.textContent = "Carregando base...";
      if (grid) grid.innerHTML = '<div class="empty-state"><h3>Carregando cientistas</h3></div>';
    }
  }

  function renderDataError(error) {
    console.error("Não foi possível carregar a base de pesquisadoras:", error);
    const markup = `<div class="empty-state" role="alert">
      <h3>Não foi possível carregar os dados</h3>
      <p>Execute o projeto por um servidor HTTP local para permitir a leitura dos arquivos em data/.</p>
    </div>`;
    document.querySelector("#profile-content")?.insertAdjacentHTML("afterbegin", markup);
    const grid = document.querySelector("#researcher-grid") || document.querySelector("#theme-grid") || document.querySelector("#territory-grid");
    if (grid) grid.innerHTML = markup;
    const status = document.querySelector("#profile-status") || document.querySelector("#result-count");
    if (status) {
      status.classList.remove("is-complete");
      status.textContent = "Falha ao carregar a base de cientistas.";
    }
  }

  function avatarMarkup(researcher, className = "avatar") {
    const fallback = escapeHTML(initials(researcher.nome));
    const photo = lattesPhotoURL(researcher);
    if (!photo) return `<span class="${className}" aria-hidden="true"><span>${fallback}</span></span>`;

    return `<span class="${className} has-photo" aria-hidden="true">
      <img src="${escapeHTML(photo)}" alt="" loading="lazy" decoding="async" />
      <span>${fallback}</span>
    </span>`;
  }

  function bindAvatarFallbacks(container = document) {
    container.querySelectorAll(".avatar img, .researcher-icon__photo img").forEach((image) => {
      image.addEventListener("error", () => {
        image.remove();
        image.closest(".has-photo")?.classList.remove("has-photo");
      }, { once: true });
    });
  }

  function renderResearcherCard(researcher) {
    return `
      <button class="researcher-card" type="button" data-researcher-id="${escapeHTML(researcher.id)}" aria-label="Conheça a trajetória de ${escapeHTML(researcher.nome)}">
        ${avatarMarkup(researcher)}
        <span class="researcher-card__info">
          <span class="researcher-card__institution">${escapeHTML(publicSigla(researcher))}</span>
          <h3>${escapeHTML(researcher.nome)}</h3>
          <span class="researcher-card__meta">
            <span>${escapeHTML(researcher.area)}</span><span>${escapeHTML(researcher.cidade)}</span>
          </span>
          ${researcher.tematica && researcher.tematica !== "Temática não informada" ? `<p class="researcher-card__theme">${escapeHTML(researcher.tematica)}</p>` : ""}
          <span class="researcher-card__action">Conheça a trajetória →</span>
        </span>
      </button>`;
  }

  function bindResearcherCards(container = document) {
    container.querySelectorAll("[data-researcher-id]").forEach((card) => {
      card.addEventListener("click", () => openProfile(card.dataset.researcherId));
    });
    bindAvatarFallbacks(container);
  }

  function fillSelect(id, values) {
    const select = document.querySelector(`#${id}`);
    if (!select) return;
    select.querySelectorAll("option:not(:first-child)").forEach((option) => option.remove());
    values.forEach((value) => {
      select.insertAdjacentHTML("beforeend", `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`);
    });
  }

  function matchesSelectedFilter(item, key, value) {
    if (!value) return true;
    if (key === "area") return (item.areas?.length ? item.areas : [item.area]).includes(value);
    return item[key] === value;
  }

  function institutionGroups() {
    const groups = researchers.reduce((map, item) => {
      if (item.sigla === "Instituição" || item.sigla === item.instituicao) return map; // sem instituição ou sem sigla
      const group = map.get(item.sigla) || { count: 0, sigla: item.sigla, names: new Map() };
      group.count += 1;
      group.names.set(item.instituicao, (group.names.get(item.instituicao) || 0) + 1);
      map.set(item.sigla, group);
      return map;
    }, new Map());

    // a mesma sigla pode ter várias grafias do nome: usa a mais comum
    return [...groups.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, INSTITUTION_TILES)
      .map((group) => ({ ...group, label: [...group.names].sort((a, b) => b[1] - a[1])[0][0] }))
      .sort((a, b) => a.sigla.localeCompare(b.sigla, "pt-BR"));
  }

  function institutionMark(group) {
    const sigla = displayOrFallback(group.sigla);
    if (sigla.length <= 10) return sigla;
    return initials(sigla || group.label);
  }

  function institutionLogoMarkup(group) {
    const sigla = displayOrFallback(group.sigla).toUpperCase();
    const logo = INSTITUTION_LOGOS[sigla];
    const mark = escapeHTML(institutionMark(group));
    if (!logo) {
      return `<span class="institution-tile__mark" aria-hidden="true"><span>${mark}</span></span>`;
    }

    return `<span class="institution-tile__mark has-logo" aria-hidden="true">
      <img src="${escapeHTML(logo)}" alt="" loading="lazy" decoding="async" />
      <span>${mark}</span>
    </span>`;
  }

  function renderCientistas() {
    const grid = document.querySelector("#researcher-grid");
    const count = document.querySelector("#result-count");
    const search = document.querySelector("#search");
    const listingTitle = document.querySelector("#listing-title");
    const institutionGrid = document.querySelector("#institution-grid");
    const institutionCount = document.querySelector("#institution-count");
    const pagination = document.querySelector("#researcher-pagination");
    // "EXTERNA" não aparece como cartão de instituição (os cientistas continuam em "Todas")
    const groups = institutionGroups().filter((group) => String(group.sigla || "").toUpperCase() !== "EXTERNA");
    let selectedInstitution = params.get("instituicao") || "";
    // Filtros de formação (um por vez) e bolsa produtividade (liga/desliga)
    const FORMATIONS = ["Pós-Doutorado", "Doutorado", "Mestrado", "Especialização", "Graduação"];
    let selectedFormation = FORMATIONS.includes(params.get("formacao")) ? params.get("formacao") : "";
    let onlyGrant = params.get("bolsa") === "1";
    const formationChips = document.querySelector("#formation-chips");
    const grantChips = document.querySelector("#grant-chips");

    const updateListingURL = () => {
      const nextParams = new URLSearchParams();
      if (selectedInstitution) nextParams.set("instituicao", selectedInstitution);
      if (selectedFormation) nextParams.set("formacao", selectedFormation);
      if (onlyGrant) nextParams.set("bolsa", "1");
      const query = nextParams.toString();
      window.history.replaceState({}, "", query ? `cientistas.html?${query}` : "cientistas.html");
    };

    // Lista contínua: mostra um lote e carrega o próximo quando o fim da lista aparece na tela.
    const BATCH_SIZE = 24;
    let filteredList = [];
    let shownCount = 0;

    const appendNextBatch = () => {
      if (shownCount >= filteredList.length) return;
      const holder = document.createElement("div");
      holder.innerHTML = filteredList.slice(shownCount, shownCount + BATCH_SIZE).map(renderResearcherCard).join("");
      bindResearcherCards(holder);
      grid.append(...holder.children);
      shownCount = Math.min(shownCount + BATCH_SIZE, filteredList.length);
      if (pagination) {
        pagination.innerHTML = shownCount < filteredList.length
          ? `<span class="infinite-loader">Carregando mais cientistas…</span>`
          : "";
      }
    };

    if (pagination && "IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) appendNextBatch();
      }, { rootMargin: "600px 0px" }).observe(pagination);
    }

    const renderInstitutions = () => {
      if (!institutionGrid) return;
      if (institutionCount) {
        institutionCount.textContent = `${groups.length} ${groups.length === 1 ? "instituição" : "instituições"}`;
      }
      const allButton = `<button class="institution-tile${selectedInstitution ? "" : " is-active"}" type="button" data-institution="">
        <span class="institution-tile__mark" aria-hidden="true">BA</span>
        <strong>Todas</strong>
        <span>${formatNumber(researchers.length)} cientistas</span>
      </button>`;
      // Só logo e sigla; o nome completo fica no title (aparece ao passar o mouse) e no aria-label.
      institutionGrid.innerHTML = allButton + groups.map((group) => `<button class="institution-tile${group.sigla === selectedInstitution ? " is-active" : ""}" type="button" data-institution="${escapeHTML(group.sigla)}" title="${escapeHTML(group.label)}" aria-label="${escapeHTML(`${displayOrFallback(group.sigla)} — ${group.label}`)}">
        ${institutionLogoMarkup(group)}
        <strong>${escapeHTML(displayOrFallback(group.sigla))}</strong>
      </button>`).join("");
      institutionGrid.querySelectorAll(".institution-tile__mark img").forEach((image) => {
        image.addEventListener("error", () => {
          image.remove();
          image.closest(".has-logo")?.classList.remove("has-logo");
        }, { once: true });
      });
      institutionGrid.querySelectorAll("[data-institution]").forEach((button) => {
        button.addEventListener("click", () => {
          selectedInstitution = button.dataset.institution;
          updateListingURL();
          applyFilters();
        });
      });
    };

    const formationCounts = researchers.reduce((map, item) => map.set(item.graduacao, (map.get(item.graduacao) || 0) + 1), new Map());
    const grantCount = researchers.filter((item) => item.bolsa).length;
    const chip = (label, count, active, data) => `<button class="chip filter-chip${active ? " is-active" : ""}" type="button" aria-pressed="${active}" ${data}>${escapeHTML(label)} <span>${formatNumber(count)}</span></button>`;
    const renderExtraFilters = () => {
      if (formationChips) {
        formationChips.innerHTML = chip("Todas", researchers.length, !selectedFormation, 'data-formation=""')
          + FORMATIONS.filter((f) => formationCounts.get(f)).map((f) => chip(f, formationCounts.get(f), selectedFormation === f, `data-formation="${escapeHTML(f)}"`)).join("");
        formationChips.querySelectorAll("[data-formation]").forEach((button) => button.addEventListener("click", () => {
          selectedFormation = button.dataset.formation;
          applyFilters();
        }));
      }
      if (grantChips) {
        grantChips.innerHTML = chip("Com bolsa produtividade", grantCount, onlyGrant, "data-grant");
        grantChips.querySelector("[data-grant]").addEventListener("click", () => {
          onlyGrant = !onlyGrant;
          applyFilters();
        });
      }
    };

    // A mesma busca também procura nas startups (a seção só aparece quando há texto digitado)
    const STARTUP_LIMIT = 6;
    const startupSection = document.querySelector("#startup-results");
    const startupGrid = document.querySelector("#startup-results-grid");
    const startupCount = document.querySelector("#startup-results-count");
    const startupMore = document.querySelector("#startup-results-more");
    let startupSearch = 0;

    const searchStartups = async () => {
      const request = ++startupSearch;
      const text = search.value.trim();
      if (!text) {
        startupSection.hidden = true;
        return;
      }
      let found = null;
      try {
        found = await window.BTXStartups.search(text);
      } catch (error) {
        console.error("Não foi possível buscar as startups:", error);
      }
      if (request !== startupSearch) return; // o texto mudou durante a busca

      const total = found?.length || 0;
      if (!found) startupCount.textContent = "Não foi possível carregar as startups";
      else if (!total) startupCount.textContent = "Nenhuma startup encontrada";
      else startupCount.textContent = `${total} ${total === 1 ? "startup encontrada" : "startups encontradas"}`;

      if (total) window.BTXStartups.renderCards(startupGrid, found.slice(0, STARTUP_LIMIT));
      else startupGrid.innerHTML = "";
      startupMore.hidden = total <= STARTUP_LIMIT;
      startupMore.textContent = `Ver todas as ${total} startups`;
      startupMore.onclick = () => {
        window.BTXStartups.renderCards(startupGrid, found);
        startupMore.hidden = true;
        startupGrid.querySelectorAll(".startup-card__open")[STARTUP_LIMIT]?.focus({ preventScroll: true });
      };
      startupSection.hidden = false;
    };

    const applyFilters = (shouldScroll = false) => {
      const term = search.value.trim().toLocaleLowerCase("pt-BR");
      const selectedGroup = groups.find((group) => group.sigla === selectedInstitution);
      listingTitle.textContent = selectedGroup
        ? `Cientistas da ${displayOrFallback(selectedGroup.sigla)}`
        : "Encontre Cientistas e Startups";

      const filtered = researchers.filter((item) => {
        // texto de busca montado uma vez só por pessoa (a base tem dezenas de milhares de registros)
        item.searchable ||= [item.nome, item.instituicao, item.sigla, item.area, item.tematica, item.cidade]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase("pt-BR");
        // o link de Território usa o nome completo; os cartões usam a sigla
        const institutionMatch = !selectedInstitution || item.sigla === selectedInstitution || item.instituicao === selectedInstitution;
        return item.searchable.includes(term) && institutionMatch
          && (!selectedFormation || item.graduacao === selectedFormation)
          && (!onlyGrant || Boolean(item.bolsa));
      });

      updateListingURL();
      count.textContent = filtered.length
        ? `${formatNumber(filtered.length)} ${filtered.length === 1 ? "cientista encontrado" : "cientistas encontrados"}`
        : "Nenhum resultado encontrado";
      filteredList = filtered;
      shownCount = 0;
      grid.innerHTML = filtered.length
        ? ""
        : '<div class="empty-state"><h3>Nenhum resultado encontrado</h3><p>Tente ajustar ou limpar os filtros.</p></div>';
      if (pagination) pagination.innerHTML = "";
      appendNextBatch();
      // Sem IntersectionObserver (navegador antigo): mostra tudo de uma vez
      if (!("IntersectionObserver" in window)) while (shownCount < filteredList.length) appendNextBatch();
      renderInstitutions();
      renderExtraFilters();
      if (shouldScroll) {
        document.querySelector("#results-title")?.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
      }
    };

    search.addEventListener("input", () => {
      applyFilters();
      searchStartups();
    });
    // Celular: "Pesquisar" (ou Enter) fecha o teclado e desce até os resultados (startups, se houver, ou cientistas)
    const goToResults = () => {
      search.blur();
      const startups = document.querySelector("#startup-results");
      const target = startups && !startups.hidden ? startups : document.querySelector("#results-title");
      target?.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    };
    document.querySelector("#search-go")?.addEventListener("click", goToResults);
    search.addEventListener("keydown", (event) => {
      if (event.key === "Enter") goToResults();
    });
    document.querySelector("#clear-filters").addEventListener("click", () => {
      search.value = "";
      selectedInstitution = "";
      selectedFormation = "";
      onlyGrant = false;
      window.history.replaceState({}, "", "cientistas.html");
      applyFilters();
      searchStartups();
    });
    applyFilters();
    searchStartups(); // texto digitado antes de a base terminar de carregar
  }

  const themeDescriptions = {
    "Biodiversidade, ecologia e conservação": "Vida, ecossistemas e conservação dos territórios.",
    "Saúde coletiva e epidemiologia": "Saúde, população e qualidade de vida.",
    "Computação e inteligência artificial": "Dados, sistemas inteligentes e novas tecnologias.",
    "Educação, ensino e formação docente": "Aprendizagem, práticas educativas e formação.",
    "Energia e tecnologias sustentáveis": "Inovação para uma transição mais sustentável.",
    "Produção animal e pastagens": "Conhecimento aplicado aos sistemas produtivos.",
    "Biotecnologia": "Processos biológicos transformados em soluções.",
    "Comunicação, mídia e cultura digital": "Informação, sociedade e ambientes digitais."
  };

  function renderResearcherIcon(researcher) {
    return `<button class="researcher-icon" type="button" data-researcher-id="${escapeHTML(researcher.id)}" aria-label="Abrir perfil de ${escapeHTML(researcher.nome)}">
      ${avatarMarkup(researcher, "researcher-icon__photo")}
      <strong>${escapeHTML(researcher.nome)}</strong>
      <span>${escapeHTML(publicSigla(researcher))}</span>
    </button>`;
  }

  function renderThemeCard(theme, count, isActive = false) {
    return `<button class="explore-card${isActive ? " is-active" : ""}" type="button" data-theme="${escapeHTML(theme)}" aria-pressed="${isActive ? "true" : "false"}">
      <h3>${escapeHTML(theme)}</h3>
      <p>${escapeHTML(themeDescriptions[theme] || "Uma rede de pesquisas e conexões científicas.")}</p>
      <span class="explore-card__footer"><span>${formatNumber(count)} ${count === 1 ? "cientista" : "cientistas"}</span></span>
    </button>`;
  }

  // Mostra a lista em lotes: o próximo entra quando o fim da lista aparece na tela
  function renderInBatches(container, items, markup, size = 60) {
    container.batchObserver?.disconnect();
    container.innerHTML = "";
    let shown = 0;
    const append = () => {
      const holder = document.createElement("div");
      holder.innerHTML = items.slice(shown, shown + size).map(markup).join("");
      bindResearcherCards(holder);
      container.append(...holder.children);
      shown += size;
    };
    append();
    if (!("IntersectionObserver" in window)) {
      while (shown < items.length) append();
      return;
    }
    const watchLast = () => {
      if (shown < items.length && container.lastElementChild) observer.observe(container.lastElementChild);
    };
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      append();
      watchLast();
    }, { rootMargin: "600px 0px" });
    container.batchObserver = observer;
    watchLast();
  }

  function renderTematicas() {
    const chipRow = document.querySelector("#area-chips");
    const grid = document.querySelector("#theme-grid");
    const selection = document.querySelector("#theme-selection");
    const selectionTitle = document.querySelector("#theme-selection-title");
    const selectionCount = document.querySelector("#theme-result-count");
    const selectionGrid = document.querySelector("#theme-researchers");
    const areas = ["Todas as áreas", ...uniqueAreas()];
    let activeArea = params.get("area") || "Todas as áreas";
    if (!areas.includes(activeArea)) activeArea = "Todas as áreas";
    let activeTheme = (params.get("tematica") || "").split("|").filter(Boolean)[0] || "";

    const currentAreaResearchers = () => activeArea === "Todas as áreas"
      ? researchers
      : researchers.filter((item) => (item.areas?.length ? item.areas : [item.area]).includes(activeArea));

    const updateThemeURL = () => {
      const nextParams = new URLSearchParams();
      if (activeArea !== "Todas as áreas") nextParams.set("area", activeArea);
      if (activeTheme) nextParams.set("tematica", activeTheme);
      const query = nextParams.toString();
      window.history.replaceState({}, "", query ? `tematicas.html?${query}` : "tematicas.html");
    };

    chipRow.innerHTML = areas.map((area) => `<button class="chip${area === activeArea ? " is-active" : ""}" type="button" data-area="${escapeHTML(area)}">${escapeHTML(area)}</button>`).join("");

    const renderSelectedTheme = (shouldScroll = false) => {
      if (!selection || !selectionGrid) return;
      if (!activeTheme && activeArea === "Todas as áreas") {
        selectionGrid.batchObserver?.disconnect();
        selection.hidden = true;
        selectionGrid.innerHTML = "";
        return;
      }

      const selectedResearchers = currentAreaResearchers()
        .filter((item) => !activeTheme || item.tematica === activeTheme); // a base já vem em ordem alfabética
      selection.hidden = false;
      if (selectionTitle) {
        selectionTitle.textContent = activeTheme || activeArea;
      }
      if (selectionCount) {
        selectionCount.textContent = `${formatNumber(selectedResearchers.length)} ${selectedResearchers.length === 1 ? "cientista" : "cientistas"}`;
      }
      if (selectedResearchers.length) {
        renderInBatches(selectionGrid, selectedResearchers, renderResearcherIcon);
      } else {
        selectionGrid.batchObserver?.disconnect();
        selectionGrid.innerHTML = '<div class="empty-state"><h3>Nenhum resultado nesta seleção</h3></div>';
      }
      if (shouldScroll) selection.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    };

    const draw = (shouldScroll = false) => {
      const subset = currentAreaResearchers();
      const totals = subset.reduce((map, item) => map.set(item.tematica, (map.get(item.tematica) || 0) + 1), new Map());
      if (activeTheme && !totals.has(activeTheme)) activeTheme = "";
      grid.innerHTML = [...totals]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
        .map(([theme, total]) => renderThemeCard(theme, total, theme === activeTheme))
        .join("") || '<div class="empty-state"><h3>Nenhuma temática nesta área</h3></div>';
      grid.querySelectorAll("[data-theme]").forEach((card) => {
        card.addEventListener("click", () => {
          const theme = card.dataset.theme;
          activeTheme = activeTheme === theme ? "" : theme;
          updateThemeURL();
          draw(true);
        });
      });
      updateThemeURL();
      renderSelectedTheme(shouldScroll);
    };

    chipRow.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-area]");
      if (!chip) return;
      activeArea = chip.dataset.area;
      chipRow.querySelectorAll(".chip").forEach((item) => item.classList.toggle("is-active", item === chip));
      updateThemeURL();
      draw(true);
    });
    draw();
  }

  const TERRITORY_PAGE = 24; // cartões por vez em Território
  const TERRITORY_CITIES = 3; // cidades listadas em cada cartão

  function renderTerritorio() {
    const grid = document.querySelector("#territory-grid");
    const buttons = document.querySelectorAll("[data-mode]");
    const draw = (mode) => {
      const key = mode === "instituicao" ? "instituicao" : "cidade";
      const groups = researchers.reduce((map, item) => {
        const label = item[key];
        const group = map.get(label) || { count: 0, cities: new Set(), sigla: item.sigla };
        group.count += 1;
        group.cities.add(item.cidade);
        map.set(label, group);
        return map;
      }, new Map());

      const cards = [...groups].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], "pt-BR"));
      // até 3 cidades por cartão; o resto vira "e mais N"
      const citiesText = (cities) => {
        const list = [...cities];
        const extra = list.length - TERRITORY_CITIES;
        return list.slice(0, TERRITORY_CITIES).join(" • ") + (extra > 0 ? ` e mais ${formatNumber(extra)} ${extra === 1 ? "cidade" : "cidades"}` : "");
      };
      const cardMarkup = ([label, info]) => `<button class="explore-card" type="button" data-filter-key="${key}" data-filter-value="${escapeHTML(label)}">
        <span class="explore-card__icon" aria-hidden="true">${mode === "instituicao" ? escapeHTML(initials(info.sigla || label)) : "⌖"}</span>
        <h3>${escapeHTML(label)}</h3>
        <p>${mode === "instituicao" ? escapeHTML(citiesText(info.cities)) : "Bahia"}</p>
        <span class="explore-card__footer"><span>${info.count} ${info.count === 1 ? "cientista" : "cientistas"}</span><span>Conhecer →</span></span>
      </button>`;
      // mostra aos poucos: são milhares de instituições
      let shown = 0;
      const more = grid.nextElementSibling?.matches(".territory-more") ? grid.nextElementSibling : null;
      more?.remove();
      const button = document.createElement("button");
      button.className = "touch-button territory-more";
      button.type = "button";
      const showMore = () => {
        const next = cards.slice(shown, shown + TERRITORY_PAGE);
        grid.insertAdjacentHTML("beforeend", next.map(cardMarkup).join(""));
        grid.querySelectorAll("[data-filter-key]:not([data-bound])").forEach((card) => {
          card.dataset.bound = "";
          card.addEventListener("click", () => navigate(`cientistas.html?${card.dataset.filterKey}=${encodeURIComponent(card.dataset.filterValue)}`));
        });
        shown += next.length;
        const rest = cards.length - shown;
        button.hidden = rest <= 0;
        button.textContent = `Mostrar mais (${formatNumber(rest)} restantes)`;
      };
      button.addEventListener("click", showMore);
      grid.innerHTML = "";
      grid.after(button);
      showMore();
    };
    buttons.forEach((button) => button.addEventListener("click", () => {
      buttons.forEach((item) => item.classList.toggle("is-active", item === button));
      draw(button.dataset.mode);
    }));
    draw("instituicao");
  }

  // Sorteio de "baralho": embaralha todos os pesquisadores e mostra um por vez,
  // sem repetir ninguém até a volta completa. O baralho fica salvo no navegador,
  // então recarregar a página continua de onde parou.
  const DECK_KEY = "btxBaralhoPesquisadores";

  function shuffledIds() {
    const ids = researchers.map((item) => String(item.id));
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  }

  function readDeck() {
    try {
      const deck = JSON.parse(localStorage.getItem(DECK_KEY) || "null");
      // baralho inválido ou de outra base de dados: começa um novo
      if (!deck || !Array.isArray(deck.ids) || deck.ids.length !== researchers.length) return null;
      return deck;
    } catch {
      return null;
    }
  }

  function saveDeck(deck) {
    try { localStorage.setItem(DECK_KEY, JSON.stringify(deck)); } catch { /* sem armazenamento: vale só nesta visita */ }
  }

  let memoryDeck = null;

  function chooseRandomResearcher(excludedId = null) {
    if (!researchers.length) return null;
    const byId = new Map(researchers.map((item) => [String(item.id), item]));
    let deck = readDeck() || memoryDeck || { ids: shuffledIds(), pos: 0 };

    for (let tries = 0; tries < researchers.length + 1; tries += 1) {
      if (deck.pos >= deck.ids.length) deck = { ids: shuffledIds(), pos: 0 }; // fim da volta: novo baralho
      const id = deck.ids[deck.pos];
      deck.pos += 1;
      const selected = byId.get(id);
      if (selected && String(selected.id) !== String(excludedId)) {
        memoryDeck = deck;
        saveDeck(deck);
        sessionStorage.setItem(LAST_DISCOVERY_KEY, selected.id);
        return selected;
      }
    }
    return researchers[0];
  }

  function shortText(value, maxLength = 520) {
    const text = displayOrFallback(value);
    if (text.length <= maxLength) return text;
    const sliced = text.slice(0, maxLength);
    const cutAt = Math.max(sliced.lastIndexOf("."), sliced.lastIndexOf(";"), sliced.lastIndexOf(","));
    return `${sliced.slice(0, cutAt > 180 ? cutAt + 1 : maxLength).trim()}...`;
  }

  function compactText(value, maxLength = 90) {
    const text = displayOrFallback(value).replace(/\s+/g, " ");
    if (text.length <= maxLength) return text;
    const sliced = text.slice(0, maxLength + 1);
    const cutAt = sliced.lastIndexOf(" ");
    return `${sliced.slice(0, cutAt > 24 ? cutAt : maxLength).trim()}...`;
  }

  function buildHighlightPhrase(researcher) {
    const city = researcher.cidade !== "Cidade não informada" ? researcher.cidade : null;
    const place = firstText(publicSigla(researcher), city, "Bahia");

    if (researcher.tematica && researcher.tematica !== "Temática não informada") {
      return `Pesquisa em ${compactText(researcher.tematica, 58)} com atuação em ${place}.`;
    }

    if (researcher.tema) {
      return `Pesquisa ${compactText(researcher.tema, 58)} em ${place}.`;
    }

    return `Atua em ${compactText(researcher.area, 42)} em ${place}.`;
  }

  function buildProfileSummary(researcher) {
    const institution = researcher.sigla && researcher.sigla !== "Instituição"
      ? researcher.sigla
      : compactText(researcher.instituicao, 44);
    const location = researcher.cidade && researcher.cidade !== "Cidade não informada" ? `, em ${researcher.cidade}` : "";
    const focus = (researcher.tematica !== "Temática não informada" ? researcher.tematica : null)
      || researcher.tema
      || researcher.area;

    return `${researcher.sexo === "F" ? "Pesquisadora vinculada" : "Pesquisador vinculado"} à ${institution}${location}, com atuação em ${compactText(focus, 64)}.`;
  }

  function lattesPhotoURL(researcher) {
    if (!researcher.lattes10Id) return null;
    return `https://servicosweb.cnpq.br/wspessoa/servletrecuperafoto?tipo=1&id=${encodeURIComponent(researcher.lattes10Id)}`;
  }

  // Sem foto, o CNPq não dá erro: devolve um boneco azul de 95×99 px.
  // As dimensões chegam no começo do arquivo, então não é preciso esperar a foto inteira.
  const NO_PHOTO_SIZE = { width: 95, height: 99 };
  const PHOTO_CHECK_TIMEOUT = 8_000;

  // "ok" (tem foto), "sem-foto" (boneco ou sem código) ou "falha" (erro ou demora)
  function checkPhoto(researcher) {
    const url = lattesPhotoURL(researcher);
    if (!url) return Promise.resolve("sem-foto");
    return new Promise((resolve) => {
      const image = new Image();
      const started = Date.now();
      let timer = null;
      const finish = (result) => {
        window.clearInterval(timer);
        image.onload = null;
        image.onerror = null;
        if (result === "falha") image.src = ""; // não continua baixando à toa
        resolve(result);
      };
      const checkSize = () => {
        const { naturalWidth: width, naturalHeight: height } = image;
        if (width && height) finish(width === NO_PHOTO_SIZE.width && height === NO_PHOTO_SIZE.height ? "sem-foto" : "ok");
        else if (Date.now() - started > PHOTO_CHECK_TIMEOUT) finish("falha");
      };
      image.onload = checkSize;
      image.onerror = () => finish("falha");
      timer = window.setInterval(checkSize, 100);
      image.src = url;
    });
  }

  // Sorteio só com quem tem biografia e foto (a fila do telão não passa por aqui).
  // Devolve null se a base ou o CNPq não responder: melhor não trocar do que mostrar um perfil incompleto.
  async function chooseRandomComplete(excludedId = null) {
    let failures = 0;
    for (let tries = 0; tries < 30 && failures < 3; tries += 1) {
      const candidate = chooseRandomResearcher(excludedId);
      if (!candidate) return null;
      await loadDetails(candidate); // se carregar, já fica pronto para mostrar
      if (!candidate.detailsLoaded) {
        failures += 1;
        continue;
      }
      if (!candidate.temBiografia) continue;
      const result = await checkPhoto(candidate);
      if (result === "ok") return candidate;
      if (result === "falha") failures += 1;
    }
    return null;
  }

  function textFitClass(value, mediumAt = 40, longAt = 90) {
    const text = displayOrFallback(value);
    const length = text.length;
    const longestWord = text.split(/\s+/).reduce((max, word) => Math.max(max, word.length), 0);
    if (length >= longAt || longestWord >= 18) return " is-long";
    if (length >= mediumAt || longestWord >= 13) return " is-medium";
    return "";
  }

  function pauloTextField(name, value, label, options = {}) {
    const tag = options.tag || "p";
    const extraClass = options.className ? ` ${options.className}` : "";
    const displayValue = options.allowEmpty && !validText(value)
      ? ""
      : displayPublicText(value);
    const fitClass = options.fit === false ? "" : textFitClass(value, options.mediumAt, options.longAt);
    const classes = `paulo-template__field paulo-template__${name}${fitClass}${extraClass}`;
    return `<${tag} class="${classes}" aria-label="${escapeHTML(label)}">${escapeHTML(displayValue)}</${tag}>`;
  }

  // Biografia em tópicos; quem não tem tópicos continua com o texto corrido
  // Ícone de cada tópico da biografia: vale o assunto que aparece primeiro no texto (sem acentos).
  // Se dois começarem no mesmo lugar, vale o de cima.
  const TOPIC_ICONS = [
    ["clipboard", /\b(?:(?:coorden|desenvolv|particip|execut|atu)\w* (?:(?:de|em|no|nos) )?)?projetos?\b/],
    ["people", /\b(?:grupos?|redes?|lider\w*|coorden\w*|dirig\w*|diretor\w*|presid\w*|chef\w*|vice|gestora?|integra|integrante|membr[oa])\b/],
    ["degree", /\b(?:pos-?doc\w*|pos-?doutor\w*|doutor\w*|mestr[ea]\w*|gradua\w*|pos-?gradua\w*|licenciad\w*|licenciatura|bachar\w*|especialista|especializacao|mba|formad[oa]|formacao|ensino medio|tecnic[oa] em)\b/],
    ["institution", /\b(?:professora?|docente|lecion\w*|ensina|universidade|instituto|faculdade|servidora?)\b/],
    ["microscope", /\b(?:pesquis\w*|investiga\w*|estuda|estudos|iniciacao cientifica)\b/],
    ["medal", /\b(?:premi\w*|bolsa|bolsas|bolsista|patentes?|medalha|reconhecid[oa])\b/]
  ];

  function topicIcon(topic) {
    const text = topic.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    let best = "star";
    let first = Infinity;
    TOPIC_ICONS.forEach(([icon, words]) => {
      const at = text.search(words);
      if (at >= 0 && at < first) [best, first] = [icon, at];
    });
    return best;
  }

  // timeline: linha do tempo com ícones (perfil em paisagem); sem isso, lista simples (ficha em pé)
  function bioMarkup(researcher, text, timeline = false) {
    const topics = [...researcher.topicos].reverse(); // na tela, do último tópico para o primeiro
    if (!topics.length) return `<p>${escapeHTML(displayPublicText(text))}</p>`;
    const items = topics.map((topic) => (timeline
      ? `<li><span class="bio-timeline__icon" aria-hidden="true">${iconSVG(topicIcon(topic))}</span><span class="bio-timeline__text">${escapeHTML(displayPublicText(topic))}</span></li>`
      : `<li>${escapeHTML(displayPublicText(topic))}</li>`)).join("");
    return `<ul class="bio-topics${timeline ? " bio-timeline" : ""}${topics.length > 7 ? " is-dense" : ""}">${items}</ul>`;
  }

  function pauloInfoCard(name, value, label, icon, options = {}) {
    const displayValue = displayPublicText(value);
    const fitClass = textFitClass(value, options.mediumAt, options.longAt);
    return `<div class="paulo-template__info-card paulo-template__${name}${fitClass}" aria-label="${escapeHTML(label)}">
      <span class="paulo-template__info-icon" aria-hidden="true">${iconSVG(icon)}</span>
      <span class="paulo-template__info-copy">
        <span class="paulo-template__info-label">${escapeHTML(label)}</span>
        <strong>${escapeHTML(displayValue)}</strong>
      </span>
    </div>`;
  }

  function buildMetricCandidate(researcher, metric) {
    const value = researcher[metric.key];
    if (!Number.isFinite(value) || value < metric.threshold) return null;
    return { ...metric, value: formatNumber(value) };
  }

  function buildShowcaseMetrics(researcher) {
    return SHOWCASE_METRICS.map((metric) => buildMetricCandidate(researcher, metric)).filter(Boolean).slice(0, MAX_METRICS);
  }

  function pauloMetricCard(slot, metric) {
    const emptyClass = metric ? "" : " is-empty";
    return `<div class="paulo-template__metric-card paulo-template__metric-card--${slot}${emptyClass}" aria-label="${escapeHTML(metric?.label || "Indicador")}">
      ${metric ? `<span class="paulo-template__metric-head">${iconSVG(metric.icon)}<span>${escapeHTML(metric.label)}</span></span>
      <strong>${escapeHTML(metric.value)}</strong>` : ""}
    </div>`;
  }

  function readLoveCounts() {
    try {
      return JSON.parse(localStorage.getItem(LOVE_STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function loveCountFor(id) {
    const counts = readLoveCounts();
    return Number(counts[id] || 0) > 0 ? 1 : 0;
  }

  function addLoveFor(id) {
    const counts = readLoveCounts();
    if (Number(counts[id] || 0) > 0) return null;
    counts[id] = 1;
    try {
      localStorage.setItem(LOVE_STORAGE_KEY, JSON.stringify(counts));
    } catch {
      // A interação visual continua funcionando mesmo se o navegador bloquear armazenamento.
    }
    return counts[id];
  }

  function loveButtonMarkup(researcher) {
    const count = loveCountFor(researcher.id);
    return `<button class="paulo-template__love-button${count ? " is-loved" : ""}" type="button" data-love aria-label="Dar Amei para ${escapeHTML(researcher.nome)}"${count ? " disabled" : ""}>
      ${iconSVG("heart")}
      <span>Amei</span>
      <strong data-love-count>${count ? escapeHTML(formatNumber(count)) : ""}</strong>
    </button>`;
  }

  // Troca automática: ligada por padrão no computador/telão; sempre desligada no celular.
  function readAutoRotationPreference() {
    if (document.documentElement.classList.contains("is-handheld")) return false;
    try {
      const saved = localStorage.getItem(AUTO_ROTATION_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  }

  function clearAutoRotationTimer() {
    if (autoRotationTimer !== null) {
      window.clearTimeout(autoRotationTimer);
      autoRotationTimer = null;
    }
  }

  // Painel: alterna pesquisador → startup → pesquisador → …
  let startupOnScreen = false;

  // null: startups indisponíveis (o painel segue só com pesquisadores)
  async function drawStartup() {
    try {
      return await window.BTXStartups.draw();
    } catch {
      return null;
    }
  }

  async function showNextAutomatically() {
    const profile = profileRequest;
    const discovery = discoveryRequest;
    // falso: alguém trocou o perfil ou desligou a troca durante a espera
    const isCurrent = () => profile === profileRequest && discovery === discoveryRequest && autoRotationEnabled;

    if (!startupOnScreen) {
      if (await showNextFromQueue(true, isCurrent)) return;
      if (!isCurrent()) return;
      const startup = await drawStartup();
      if (!isCurrent()) return;
      if (startup) {
        showStartup(startup, true, true);
        return;
      }
    }
    if (!lastFromQueue && await showNextFromQueue(false, isCurrent)) return;
    if (!isCurrent()) return;
    discoverResearcher(currentProfileId, true);
  }

  function showStartup(startup, isAutomatic = false, isDrawn = false) {
    clearAutoRotationTimer();
    lastFromQueue = false; // a startup já separa um pesquisador da fila do outro
    const request = ++discoveryRequest;
    toggleOverlay(true, "Encontrando uma startup baiana...");
    window.setTimeout(() => {
      if (request !== discoveryRequest) return;
      renderStartup(startup);
      toggleOverlay(false);
      // telão: startup sorteada também conta na regra "só repete depois de 3 outros"
      if (isDrawn && IS_TELAO) telaoRpc("registrar_exibicao", { p_researcher_id: startup.queueId }).catch(() => {});
      if (!isAutomatic) {
        window.scrollTo(0, 0); // o botão fica no fim da página
        document.querySelector("#startup-name")?.focus?.({ preventScroll: true });
      }
    }, reducedMotion ? 80 : 520);
  }

  // Botão "Conheça outro talento" no perfil do pesquisador: a próxima é uma startup.
  // (No perfil da startup, o mesmo botão mostra um pesquisador.)
  async function showStartupAfterResearcher() {
    clearAutoRotationTimer();
    const request = ++discoveryRequest;
    toggleOverlay(true, "Encontrando uma startup baiana...");
    const startup = await drawStartup();
    if (request !== discoveryRequest) return;
    if (startup) showStartup(startup);
    else discoverResearcher(currentProfileId); // sem as startups, mostra outro pesquisador
  }

  async function showAnotherStartup() {
    const request = ++discoveryRequest;
    const startup = await drawStartup();
    if (request !== discoveryRequest) return;
    if (startup) showStartup(startup);
    else showToast("Não foi possível carregar outra startup. Tente de novo.", "warning");
  }

  function renderStartup(startup) {
    profileRequest += 1; // descarta um pesquisador que ainda esteja carregando
    startupOnScreen = true;
    document.title = `${startup.nome} • Startups Baianas`;
    const status = document.querySelector("#profile-status");
    if (status) {
      status.textContent = `Startup ${startup.nome} carregada.`;
      status.classList.add("is-complete");
    }
    window.BTXStartups.render(document.querySelector("#profile-content"), startup, {
      onStartup: (other) => showStartup(other),
      onAnotherStartup: showAnotherStartup,
      onResearcher: () => discoverResearcher(currentProfileId),
      onLinkedResearcher: (id) => {
        const researcher = researchers.find((item) => String(item.id) === id);
        if (researcher) {
          lastFromQueue = false;
          showResearcher(researcher);
        }
        return Boolean(researcher);
      }
    });
    scheduleAutoRotation();
  }

  // Aviso em tela cheia durante a troca
  function toggleOverlay(visible, message = "Encontrando outro talento da ciência...") {
    const overlay = document.querySelector("#randomizing");
    if (!overlay) return;
    if (visible) overlay.querySelector("strong").textContent = message;
    overlay.classList.toggle("is-visible", visible);
    overlay.setAttribute("aria-hidden", String(!visible));
  }

  // Telão: a fila nunca interrompe quem está na tela e respeita a ordem de chegada.
  // O 1º da fila aparece quando é a vez do tipo dele (pesquisador ou startup);
  // se for a vez do outro tipo, entra um sorteado e o pedido fica para a próxima troca.
  // Sem as startups, há um pesquisador sorteado entre um pedido e outro.
  let lastFromQueue = false; // o pesquisador na tela veio da fila

  const isStartupRequest = (id) => String(id).startsWith("startup-");

  // true: um pedido do tipo da vez foi para a tela
  async function showNextFromQueue(wantStartup, isCurrent) {
    if (!IS_TELAO) return false;
    try {
      const [first] = await loadTelaoQueue();
      if (!first || isStartupRequest(first.researcher_id) !== wantStartup) return false;
      if (wantStartup) await window.BTXStartups.load(); // se falhar, o pedido continua na fila
    } catch {
      return false;
    }
    if (!isCurrent()) return false;

    // daqui em diante o pedido já saiu da fila: aparece mesmo que alguém toque na tela
    const id = await nextTelaoRequest();
    if (!id) return false;
    if (isStartupRequest(id)) {
      const startup = window.BTXStartups?.fromQueue(id);
      if (startup) showStartup(startup, true);
      return Boolean(startup);
    }
    const researcher = researchers.find((item) => String(item.id) === String(id));
    if (!researcher) return false;
    lastFromQueue = true;
    showResearcher(researcher, true);
    return true;
  }

  function scheduleAutoRotation() {
    clearAutoRotationTimer();
    if (!autoRotationEnabled || page !== "perfil" || researchers.length < 2) return;

    autoRotationTimer = window.setTimeout(() => {
      autoRotationTimer = null;
      showNextAutomatically();
    }, AUTO_ROTATION_DELAY);
  }

  // ===== Telão oficial =====
  // Só o computador com o modo telão ativo pega pedidos da fila. Ele é ligado pelo botão do rodapé,
  // com senha (orientation.js), e fica salvo no navegador; ?telao=0 desliga.
  // Assim várias abas/computadores com troca automática não disputam os pedidos.
  const IS_TELAO = (() => {
    try {
      if (new URLSearchParams(window.location.search).get("telao") === "0") localStorage.removeItem("btxTelaoOficial");
      return localStorage.getItem("btxTelaoOficial") === "1";
    } catch {
      return false;
    }
  })();

  // ===== Fila do telão (Supabase) =====
  // Chave pública (publishable): só permite chamar as funções pedir_telao/proximo_telao/listar_fila_telao/total_amei.
  const TELAO_API = "https://jaboxhqlxxneetippzfk.supabase.co/rest/v1/rpc";
  const TELAO_REST = TELAO_API.replace(/\/rpc$/, "");
  const TELAO_KEY = "sb_publishable_PgECeJDoWsoPMUOdmmBg4w_znueBFdm";

  async function telaoRpc(name, body = {}) {
    const response = await fetch(`${TELAO_API}/${name}`, {
      method: "POST",
      headers: { apikey: TELAO_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout?.(10_000) // rede lenta não pode travar a troca automática
    });
    if (!response.ok) throw new Error(`Telão indisponível (${response.status})`);
    return response.json();
  }

  async function telaoRest(path) {
    const response = await fetch(`${TELAO_REST}/${path}`, {
      headers: { apikey: TELAO_KEY, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout?.(10_000)
    });
    if (!response.ok) throw new Error(`Fila indisponível (${response.status})`);
    return response.json();
  }

  function normalizeTelaoQueue(payload) {
    const source = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.fila)
        ? payload.fila
        : Array.isArray(payload?.items)
          ? payload.items
          : [];

    return source
      .filter((entry) => {
        if (!entry || typeof entry !== "object") return true;
        return !/exibido|concluido|finalizado|cancelado/i.test(String(entry.status || entry.situacao || ""));
      })
      .sort((a, b) => {
        const aDate = String(a?.created_at || a?.criado_em || a?.solicitado_em || "");
        const bDate = String(b?.created_at || b?.criado_em || b?.solicitado_em || "");
        return aDate.localeCompare(bDate);
      })
      .slice(0, 5); // cabe na parte de baixo do painel do QR code
  }

  // Lê a fila (tabela telao_pedidos, só os ainda não exibidos) pela função listar_fila_telao
  async function loadTelaoQueue() {
    try {
      return normalizeTelaoQueue(await telaoRpc("listar_fila_telao"));
    } catch {
      return normalizeTelaoQueue(await telaoRest("telao_pedidos?select=researcher_id,created_at&shown_at=is.null&order=created_at.asc&limit=8"));
    }
  }

  async function nextTelaoRequest() {
    try {
      return await telaoRpc("proximo_telao");
    } catch {
      return null; // sem internet ou serviço fora: segue o sorteio normal
    }
  }

  // Aviso rápido por cima da tela (some sozinho em 3 segundos)
  let toastTimer = null;
  function showToast(message, tone = "info") {
    let toast = document.querySelector("#app-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "app-toast";
      toast.className = "app-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.dataset.tone = tone;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3000);
  }

  // id: código do pesquisador ou da startup ("startup-…")
  async function requestTelao(id, button) {
    if (button.disabled) return;
    button.disabled = true; // evita toque duplo enquanto envia; o texto do botão não muda
    try {
      const result = await telaoRpc("pedir_telao", { p_researcher_id: String(id) });
      const messages = {
        ok: ["Enviado! Este perfil entrou na fila do telão da BTX.", "success"],
        ja_na_fila: ["Este perfil já está na fila do telão. Aguarde!", "info"],
        aguarde: ["Este perfil já apareceu no telão. Tente novamente daqui alguns minutos!", "warning"],
        fila_cheia: ["A fila do telão está cheia. Tente novamente daqui alguns minutos!", "warning"]
      };
      const [message, tone] = messages[result] || ["Não foi possível enviar. Tente de novo.", "warning"];
      showToast(message, tone);
      if (result === "ok" || result === "ja_na_fila") window.dispatchEvent(new Event("telao-queue-change"));
    } catch {
      showToast("Sem conexão. Tente de novo.", "warning");
    } finally {
      button.disabled = false;
    }
  }

  window.BTXTelao = { request: requestTelao }; // usado pelo perfil da startup (startups.js)

  function showResearcher(selected, isAutomatic = false) {
    clearAutoRotationTimer();
    discoveryRequest += 1; // cancela um sorteio que ainda esteja procurando um perfil
    toggleOverlay(true);
    window.setTimeout(async () => {
      await renderProfile(selected, true);
      toggleOverlay(false);
      if (!isAutomatic) {
        window.scrollTo({ top: 0, behavior: "instant" }); // a rolagem suave do site pode parar no meio da troca
        document.querySelector("#profile-title")?.focus?.({ preventScroll: true });
      }
    }, reducedMotion ? 80 : 520);
  }

  function setAutoRotation(enabled, announce = true) {
    autoRotationEnabled = Boolean(enabled);
    try {
      localStorage.setItem(AUTO_ROTATION_STORAGE_KEY, String(autoRotationEnabled));
    } catch {
      // A preferência segue válida durante esta visita se o armazenamento estiver bloqueado.
    }

    document.querySelectorAll("[data-auto-rotate]").forEach((input) => {
      input.checked = autoRotationEnabled;
    });

    scheduleAutoRotation();

    if (announce) {
      const status = document.querySelector("#profile-status");
      if (status) {
        status.textContent = autoRotationEnabled
          ? "Troca automática ativada. Um novo perfil será exibido a cada 30 segundos."
          : "Troca automática desativada.";
      }
    }
  }

  function autoRotationControlMarkup() {
    return `<label class="auto-rotation-control" title="Troca automática: novo perfil a cada 30 segundos">
      <input type="checkbox" data-auto-rotate${autoRotationEnabled ? " checked" : ""} />
      <span class="auto-rotation-control__switch" aria-hidden="true"><span></span></span>
      <span class="auto-rotation-control__copy">
        <strong>Troca automática</strong>
        <small>Novo perfil a cada 30 segundos</small>
      </span>
    </label>`;
  }

  let profileRequest = 0;
  let discoveryRequest = 0; // sorteio mais recente; os anteriores são descartados
  async function renderProfile(targetResearcher = null, updateHistory = false) {
    const request = ++profileRequest;
    const root = document.querySelector("#profile-content");
    const status = document.querySelector("#profile-status");
    let selected = targetResearcher
      || (params.get("descubra") ? null : researchers.find((item) => String(item.id) === params.get("id")));
    if (!selected) {
      selected = await chooseRandomComplete();
      if (request !== profileRequest) return; // outro perfil foi pedido durante o sorteio
    }

    if (!selected) {
      root.innerHTML = `<div class="empty-state">
        <h2>Não foi possível carregar um perfil</h2>
        <p>Verifique a conexão e tente de novo.</p>
        <button class="touch-button touch-button--primary" type="button" data-discover>Tentar de novo</button>
      </div>`;
      root.querySelector("[data-discover]").addEventListener("click", () => discoverResearcher());
      if (status) status.textContent = "Não foi possível carregar um perfil.";
      scheduleAutoRotation(); // tenta de novo na próxima troca
      return;
    }

    await loadDetails(selected);
    if (request !== profileRequest) return; // outro perfil foi pedido enquanto este carregava

    currentProfileId = selected.id;
    startupOnScreen = false;
    document.title = `${selected.nome} • Ciência na Bahia`;
    if (status) {
      status.textContent = `${selected.nome} carregada.`;
      status.classList.add("is-complete");
    }
    if (updateHistory || params.get("descubra") || !params.get("id")) {
      window.history.replaceState({}, "", `perfil.html?id=${encodeURIComponent(selected.id)}`);
    }

    const abstract = selected.abstractAI || selected.resumo;
    const highlight = buildHighlightPhrase(selected);
    const photo = lattesPhotoURL(selected);
    const institution = `${selected.instituicao}${publicSigla(selected) && selected.sigla !== selected.instituicao ? ` • ${selected.sigla}` : ""}`;
    const profileMeta = [publicSigla(selected), selected.cidade].filter(Boolean).join(" • ");
    const visibleMetrics = buildShowcaseMetrics(selected);
    const themeAction = selected.tematica && selected.tematica !== "Temática não informada"
      ? `<button class="touch-button" type="button" data-link-theme>${iconSVG("flask")} <span>Mesma temática</span></button>`
      : "";
    const photoMarkup = photo
      ? `<span class="paulo-template__photo-fallback" aria-hidden="true">${escapeHTML(initials(selected.nome))}</span><img src="${escapeHTML(photo)}" alt="Foto de ${escapeHTML(selected.nome)}" loading="eager" decoding="async" />`
      : `<span class="paulo-template__photo-fallback" aria-hidden="true">${escapeHTML(initials(selected.nome))}</span><span class="sr-only">Foto não disponível.</span>`;

    root.innerHTML = `<article class="paulo-profile" aria-labelledby="profile-title">
      <div class="mobile-actions">
        ${loveButtonMarkup(selected)}
        <button class="telao-button" type="button" data-telao>${iconSVG("spark")} <span>Mostrar no Telão da BTX</span></button>
      </div>
      <section class="paulo-template" aria-label="Ficha Descubra um talento da ciência">
        <img class="paulo-template__base" src="${isPhoneScreen() ? PAULO_TEMPLATE_IMAGE_PHONE : PAULO_TEMPLATE_IMAGE}" alt="" aria-hidden="true" decoding="async" />
        <div class="paulo-template__photo" data-photo>${photoMarkup}</div>
        <div class="paulo-template__name${textFitClass(selected.nome, 22, 32)}" id="profile-title" tabindex="-1">
          <strong>${escapeHTML(selected.nome)}</strong>
          ${profileMeta ? `<span>${escapeHTML(profileMeta)}</span>` : ""}
        </div>
        ${loveButtonMarkup(selected)}
        ${pauloInfoCard("area", selected.area, "Área de atuação", "flask", { mediumAt: 18, longAt: 25 })}
        ${pauloInfoCard("degree", selected.graduacao, "Grau de formação", "degree", { mediumAt: 20, longAt: 34 })}
        <div class="paulo-template__field paulo-template__bio" aria-label="Biografia">${bioMarkup(selected, abstract)}</div>
        ${pauloInfoCard("institution", institution, "Instituição", "institution", { mediumAt: 42, longAt: 78 })}
        ${pauloInfoCard("city", selected.cidade, "Cidade de atuação", "location", { mediumAt: 24, longAt: 42 })}
        <div class="paulo-template__metrics-mask paulo-template__metrics-mask--count${visibleMetrics.length}" aria-hidden="true"></div>
        ${visibleMetrics.map((metric, index) => pauloMetricCard(`count${visibleMetrics.length}-${index}`, metric)).join("")}
        ${pauloTextField("post", highlight, "Destaques", { mediumAt: 82, longAt: 112 })}
        <dl class="sr-only">
          <dt>Nome</dt><dd>${escapeHTML(selected.nome)}</dd>
          <dt>Área de atuação</dt><dd>${escapeHTML(displayOrFallback(selected.area))}</dd>
          <dt>Grau de formação</dt><dd>${escapeHTML(displayOrFallback(selected.graduacao))}</dd>
          <dt>Biografia</dt><dd>${escapeHTML(displayPublicText([...selected.topicos].reverse().join("; ") || abstract))}</dd>
          <dt>Instituição</dt><dd>${escapeHTML(displayPublicText(institution))}</dd>
          <dt>Cidade de atuação</dt><dd>${escapeHTML(displayOrFallback(selected.cidade))}</dd>
          ${visibleMetrics.length
            ? visibleMetrics.map((metric) => `<dt>${escapeHTML(metric.label)}</dt><dd>${escapeHTML(metric.value)}</dd>`).join("")
            : "<dt>Indicadores</dt><dd>Não exibido no totem</dd>"}
        </dl>
      </section>

      ${landscapeProfileMarkup(selected, { abstract, photo, institution, visibleMetrics })}

      <section class="research-startups research-startups--portrait" data-research-startups hidden></section>

      <div class="paulo-profile__controls">
        <button class="touch-button touch-button--primary" type="button" data-discover>
          ${iconSVG("spark")} <span>Conheça outro talento</span>
        </button>
      </div>
    </article>`;

    fitProfileLines(root);

    // Startups com aproximação na pesquisa: entram depois, sem atrasar o perfil
    const linkedStartups = root.querySelectorAll("[data-research-startups]");
    window.BTXStartups?.forResearcher(selected.id)
      .then((items) => {
        if (items.length) linkedStartups.forEach((box) => window.BTXStartups.renderForResearcher(box, items, (item) => showStartup(item)));
      })
      .catch(() => {}); // sem as startups, o perfil fica sem o quadro
    root.querySelector("[data-discover]").addEventListener("click", showStartupAfterResearcher);
    root.querySelector("[data-telao]")?.addEventListener("click", (event) => requestTelao(selected.id, event.currentTarget));
    root.querySelector("[data-link-theme]")?.addEventListener("click", () => navigate(`tematicas.html?tematica=${encodeURIComponent(selected.tematica)}`));
    // Há um botão "Amei" na ficha (retrato) e outro no layout de paisagem: os dois ficam sincronizados.
    const loveButtons = [...root.querySelectorAll("[data-love]")];
    // Contador de Amei guardado no Supabase (o mesmo total aparece em todos os aparelhos)
    const showLoveTotal = (total) => {
      if (!Number.isFinite(total)) return;
      loveButtons.forEach((button) => {
        const count = button.querySelector("[data-love-count]");
        if (count) count.textContent = total > 0 ? formatNumber(total) : "";
      });
    };
    telaoRpc("total_amei", { p_researcher_id: String(selected.id) })
      .then((total) => { if (currentProfileId === selected.id) showLoveTotal(Number(total)); })
      .catch(() => {});
    loveButtons.forEach((loveButton) => loveButton.addEventListener("click", async () => {
      // cada aparelho dá um Amei por pesquisador
      if (addLoveFor(selected.id) === null) {
        if (status) status.textContent = `${selected.nome} já recebeu seu Amei neste acesso.`;
        return;
      }
      loveButtons.forEach((button) => {
        button.classList.add("is-loved", "is-pulsing");
        button.disabled = true;
        window.setTimeout(() => button.classList.remove("is-pulsing"), 420);
      });
      if (status) status.textContent = `${selected.nome} recebeu um Amei.`;
      try {
        showLoveTotal(Number(await telaoRpc("dar_amei", { p_researcher_id: String(selected.id) })));
      } catch {
        // sem conexão: o Amei fica marcado neste aparelho, mas não soma no banco
      }
    }));
    // Foto do layout de paisagem: foto do Lattes → iniciais
    root.querySelectorAll("[data-land-photo] img").forEach((image) => {
      image.addEventListener("error", () => {
        image.closest("[data-land-photo]")?.classList.add("is-empty");
        image.remove();
      });
    });
    root.querySelectorAll(".paulo-template__photo img").forEach((image) => {
      image.addEventListener("error", () => {
        const photo = image.closest("[data-photo]");
        photo.classList.add("is-empty");
        image.remove();
      }, { once: true });
    });

    scheduleAutoRotation();
  }

  // Perfil em paisagem: nome e instituição sempre em uma linha. Se não couber, a letra diminui
  // só o necessário (--fit, usado no CSS). Refaz a conta quando a tela muda de tamanho.
  function fitProfileLines(root) {
    const panel = root.querySelector(".profile-land__panel");
    if (!panel) return;
    const lines = panel.querySelectorAll(".profile-land__name, .profile-land__caption strong");
    const fit = () => lines.forEach((line) => {
      line.style.removeProperty("--fit");
      if (line.scrollWidth > line.clientWidth) {
        line.style.setProperty("--fit", ((line.clientWidth - 1) / line.scrollWidth).toFixed(4));
      }
    });
    fit();
    new ResizeObserver(fit).observe(panel);
  }

  // Layout do perfil para tela deitada: informações à esquerda, foto à direita em toda a altura.
  // Fica oculto no modo retrato (lá aparece a ficha .paulo-template).
  function landscapeProfileMarkup(selected, { abstract, photo, institution, visibleMetrics }) {
    const fact = (icon, label, value) => `<div class="profile-land__fact">
        <span class="profile-land__fact-icon" aria-hidden="true">${iconSVG(icon)}</span>
        <span><small>${escapeHTML(label)}</small><strong>${escapeHTML(displayOrFallback(value))}</strong></span>
      </div>`;
    const metricCards = visibleMetrics.map((metric) => `<div class="profile-land__metric">
        <span>${iconSVG(metric.icon)} ${escapeHTML(metric.label)}</span>
        <strong>${escapeHTML(metric.value)}</strong>
      </div>`).join("");

    // legenda da foto: instituição e cidade (o que não foi informado fica de fora)
    const caption = [
      selected.instituicao !== "Instituição não informada" ? institution : publicSigla(selected),
      selected.cidade !== "Cidade não informada" ? selected.cidade : ""
    ];

    // Tudo no mesmo painel. Esquerda: nome, foto com as produções ao lado, legenda e quadros.
    // Direita, ao lado das produções: biografia e startups.
    return `<section class="profile-land" aria-label="Perfil de ${escapeHTML(selected.nome)}">
      <div class="profile-land__panel">
        <h1 class="profile-land__name">${escapeHTML(selected.nome)}</h1>
        <div class="profile-land__main">
          <div class="profile-land__media${metricCards ? " has-metrics" : ""}">
            <figure class="profile-land__photo${photo ? "" : " is-empty"}" data-land-photo>
              <span class="profile-land__initials" aria-hidden="true">${escapeHTML(initials(selected.nome))}</span>
              ${photo ? `<img src="${escapeHTML(photo)}" alt="Foto de ${escapeHTML(selected.nome)}" decoding="async" />` : ""}
              ${loveButtonMarkup(selected)}
            </figure>
            ${metricCards ? `<div class="profile-land__metrics${visibleMetrics.length > 3 ? " is-many" : ""}">${metricCards}</div>` : ""}
          </div>
          ${caption.some(Boolean) ? `<p class="profile-land__caption">
            ${caption[0] ? `<strong>${escapeHTML(caption[0])}</strong>` : ""}
            ${caption[1] ? `<span>${escapeHTML(caption[1])}</span>` : ""}
          </p>` : ""}
          <div class="profile-land__facts">
            ${fact("flask", "Área de atuação", selected.area)}
            ${fact("degree", "Grau de formação", selected.graduacao)}
          </div>
        </div>
        <div class="profile-land__info">
          <div class="profile-land__bio" role="region" aria-label="Biografia" tabindex="0">
            ${bioMarkup(selected, abstract, true)}
          </div>
          <section class="research-startups" data-research-startups hidden></section>
        </div>
      </div>
    </section>`;
  }

  async function discoverResearcher(currentId = null, isAutomatic = false) {
    clearAutoRotationTimer();
    lastFromQueue = false;
    const request = ++discoveryRequest;

    // no toque, o aviso aparece já; na troca automática, o perfil atual fica na tela até achar o próximo
    if (!isAutomatic) toggleOverlay(true);
    const selected = await chooseRandomComplete(currentId);
    if (request !== discoveryRequest) return; // outro sorteio ou pedido da fila assumiu
    if (isAutomatic && !autoRotationEnabled) return; // desligaram a troca durante a busca
    if (!selected) {
      // CNPq fora do ar: o painel continua trocando, com startups (primeiro as da fila)
      if (isAutomatic) {
        const isCurrent = () => request === discoveryRequest && autoRotationEnabled;
        if (await showNextFromQueue(true, isCurrent)) return;
        if (!isCurrent()) return;
        const startup = await drawStartup();
        if (!isCurrent()) return;
        if (startup) {
          showStartup(startup, true, true);
          return;
        }
      }
      toggleOverlay(false);
      if (!isAutomatic) showToast("Não foi possível carregar outro perfil. Tente de novo.", "warning");
      scheduleAutoRotation();
      return;
    }
    toggleOverlay(true);

    window.setTimeout(async () => {
      if (request !== discoveryRequest) return;
      await renderProfile(selected, true);
      toggleOverlay(false);
      // telão: perfil sorteado conta na regra "só repete depois de 3 outros"
      if (isAutomatic && IS_TELAO) telaoRpc("registrar_exibicao", { p_researcher_id: String(selected.id) }).catch(() => {});
      if (!isAutomatic) {
        window.scrollTo(0, 0);
        document.querySelector("#profile-title")?.focus?.({ preventScroll: true });
      }
    }, reducedMotion ? 80 : 520);
  }

  function initializeNavigation() {
    document.querySelectorAll("[data-home]").forEach((button) => button.addEventListener("click", goHome));
    document.querySelectorAll("[data-back]").forEach((button) => button.addEventListener("click", goBack));
  }

  async function initializeDataPage(renderer) {
    setLoadingState();
    try {
      researchers = await loadResearchers();
      setSourceNotes();
      renderer();
    } catch (error) {
      renderDataError(error);
    }
  }

  // Celular: títulos marcados com data-fit-line ficam em uma linha; a letra diminui só o necessário
  function fitHeroLines() {
    const lines = document.querySelectorAll("[data-fit-line]");
    if (!lines.length) return;
    const phone = window.matchMedia("(max-width: 760px)");
    const fit = () => lines.forEach((line) => {
      line.style.removeProperty("font-size");
      if (!phone.matches || line.scrollWidth <= line.clientWidth) return;
      const size = parseFloat(getComputedStyle(line).fontSize);
      line.style.fontSize = `${(size * (line.clientWidth - 2) / line.scrollWidth).toFixed(2)}px`;
    });
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
  }

  // Celular: a faixa de instituições (Cientistas) fica escondida; o título abre e fecha
  function initializeInstitutionToggle() {
    const picker = document.querySelector(".institution-picker");
    const toggle = picker?.querySelector(".institution-toggle");
    if (!toggle) return;
    const phone = window.matchMedia("(max-width: 760px)");
    const sync = () => toggle.setAttribute("aria-expanded", String(!phone.matches || picker.classList.contains("is-open")));
    picker.querySelector(".results-heading").addEventListener("click", () => {
      if (!phone.matches) return;
      picker.classList.toggle("is-open");
      sync();
    });
    phone.addEventListener("change", sync);
    sync();
  }

  initializeNavigation();
  fitHeroLines();
  initializeInstitutionToggle();

  if (page === "cientistas") initializeDataPage(renderCientistas);
  if (page === "tematicas") initializeDataPage(renderTematicas);
  if (page === "territorio") initializeDataPage(renderTerritorio);
  if (page === "perfil") {
    autoRotationEnabled = readAutoRotationPreference();
    // Troca automática fica no rodapé fino (uma vez só, não é recriada a cada perfil)
    const footer = document.querySelector(".site-footer");
    if (footer && !footer.querySelector("[data-auto-rotate]")) {
      footer.querySelector("[data-screen-mode]")?.insertAdjacentHTML("afterend", autoRotationControlMarkup());
      footer.querySelector("[data-auto-rotate]")?.addEventListener("change", (event) => setAutoRotation(event.currentTarget.checked));
    }
    initializeDataPage(async () => {
      // perfil.html?startup=nome-da-startup: abre a startup no painel do Descubra
      const startupId = params.get("startup");
      let startup = null;
      if (startupId) {
        try {
          await window.BTXStartups.load();
          startup = window.BTXStartups.byId(startupId);
        } catch (error) {
          console.error("Não foi possível carregar a startup:", error);
        }
      }
      if (startup) showStartup(startup);
      else renderProfile();
      initializeFinderQueue();
    });
  }

  function initializeFinderQueue() {
    const queue = document.querySelector("[data-finder-queue]");
    const list = queue?.querySelector("[data-finder-queue-list]");
    if (!queue || !list || !IS_TELAO) return; // a barra do QR code só aparece no telão ativo
    let busy = false;

    const researcherName = (entry, index) => {
      const id = typeof entry === "object" && entry
        ? entry.researcher_id ?? entry.pesquisador_id ?? entry.id_pesquisador ?? entry.p_researcher_id ?? entry.id
        : entry;
      if (isStartupRequest(id)) return window.BTXStartups?.fromQueue(id)?.nome || "Startup";
      const match = researchers.find((researcher) => String(researcher.id) === String(id));
      return match?.nome || entry?.nome || entry?.name || `Pesquisador ${index + 1}`;
    };

    const refresh = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const entries = await loadTelaoQueue();
        if (entries.some((entry) => isStartupRequest(entry?.researcher_id))) {
          try { await window.BTXStartups.load(); } catch { /* sem os dados, aparece só "Startup" */ }
        }
        list.replaceChildren(...entries.map((entry, index) => {
          const item = document.createElement("li");
          const name = document.createElement("span");
          name.textContent = researcherName(entry, index);
          item.append(name);
          return item;
        }));
        list.hidden = entries.length === 0;
        // fila vazia: mantém a seção com um aviso em vez de escondê-la
        let empty = queue.querySelector("[data-finder-queue-empty]");
        if (!empty) {
          empty = document.createElement("p");
          empty.className = "finder-drawer__queue-empty";
          empty.setAttribute("data-finder-queue-empty", "");
          empty.textContent = "Ninguém na fila ainda. Peça pelo celular!";
          queue.append(empty);
        }
        empty.hidden = entries.length > 0;
        queue.hidden = false;
      } catch {
        queue.hidden = true;
      } finally {
        busy = false;
      }
    };

    refresh();
    window.setInterval(refresh, 6_000);
    window.addEventListener("telao-queue-change", refresh);
  }
})();
