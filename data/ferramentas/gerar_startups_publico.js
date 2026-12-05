#!/usr/bin/env node
/*
 * gerar_startups_publico — dados da página "Startups Baianas"
 *
 * Entrada:  data/startups.csv + assets/startups/logos/manifest.json   (uso interno)
 * Saída:    data/startups_publico.json + assets/startups/publico/     (usados pelo site)
 *
 * Só saem os campos autorizados: nome, diferencial, cidade, site e logo.
 * A lista sai em ordem alfabética e os logos são renomeados, para não revelar o ranking.
 *
 * Como rodar (na pasta do projeto):
 *   node data/ferramentas/gerar_startups_publico.js
 */

"use strict";

const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..", "..");
const ENTRADA = path.join(RAIZ, "data", "startups.csv");
const LOGOS = path.join(RAIZ, "assets", "startups", "logos");
const SAIDA = path.join(RAIZ, "data", "startups_publico.json");
const LOGOS_PUBLICOS = path.join(RAIZ, "assets", "startups", "publico");

// Logos que precisam de fundo colorido (pelo nome do arquivo público, sem extensão):
// "escuro" (preto), "verde" ou a cor do fundo da própria imagem, para o retângulo não aparecer
const FUNDOS = {
  gravae: "escuro",
  "instituto-sdw": "verde",
  "cayres-transmidia-games-narrativas-e-educacao-ltda": "escuro",
  "yaba-aromas-de-encanto-ancestral": "escuro",
  "uze-collection-center": "escuro",
  "solidario-educacao-e-tecnologias-esg": "#001c32",
  "canteiro-circular": "escuro",
  "dyna-tecnologia": "escuro",
  "eletroid": "escuro",
  "howl-marketing-e-vendas-ltda": "escuro",
  "maker-lab-3d": "escuro",
  "plenassolucoes": "escuro",
  "quero-ser-interprete": "escuro",
  "upver": "escuro",
  "participe-ai-plataforma-que-conecta-solucoes-sustentaveis-e-tecnologia": "#0b6655",
  "praticonfe": "#004de7",
  "raiz-brasil-agro": "escuro",
  "room-connect": "escuro",
  "ae-comunicacao": "#aa529e"
};

// CSV separado por ponto e vírgula, com campos entre aspas
function lerCSV(texto) {
  const linhas = [];
  let linha = [], campo = "", entreAspas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (entreAspas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i += 1; }
      else entreAspas = false;
    } else if (c === '"') entreAspas = true;
    else if (c === ";") { linha.push(campo); campo = ""; }
    else if (c === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
    else if (c !== "\r") campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  const validas = linhas.filter((l) => l.some((v) => v.trim()));
  const colunas = validas.shift().map((c) => c.trim());
  return validas.map((l) => Object.fromEntries(colunas.map((c, i) => [c, (l[i] || "").trim()])));
}

// O Excel brasileiro pode salvar sem BOM em Windows-1252
function lerTexto(arquivo) {
  const bytes = fs.readFileSync(arquivo);
  const utf8 = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  return new TextDecoder(utf8 ? "utf-8" : "windows-1252").decode(bytes);
}

const slug = (nome) => nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const registros = lerCSV(lerTexto(ENTRADA));
for (const coluna of ["Rank", "Startup", "Site", "Diferencial"]) {
  if (!registros.length || !(coluna in registros[0])) throw new Error(`startups.csv sem a coluna ${coluna}`);
}
const manifesto = JSON.parse(fs.readFileSync(path.join(LOGOS, "manifest.json"), "utf8"));
const logos = new Map(manifesto.resultados
  .filter((l) => l.status === "baixada" && l.arquivo)
  .map((l) => [String(l.rank), l]));

fs.rmSync(LOGOS_PUBLICOS, { recursive: true, force: true });
fs.mkdirSync(LOGOS_PUBLICOS, { recursive: true });

const usados = new Set();
const startups = registros.filter((r) => r.Startup).map((r) => {
  const item = { nome: r.Startup, diferencial: r.Diferencial };
  if (r.Cidade) item.cidade = r.Cidade;
  if (/^https?:\/\//i.test(r.Site)) item.site = r.Site;
  // confere também o nome: o ranking pode mudar entre uma versão e outra do CSV
  const logo = logos.get(r.Rank);
  const origem = logo && slug(logo.startup) === slug(r.Startup) && path.join(LOGOS, path.basename(logo.arquivo));
  if (origem && fs.existsSync(origem)) {
    const base = slug(r.Startup);
    const arquivo = base + path.extname(origem).toLowerCase();
    if (usados.has(arquivo)) throw new Error(`logo repetido: ${arquivo}`);
    usados.add(arquivo);
    fs.copyFileSync(origem, path.join(LOGOS_PUBLICOS, arquivo));
    item.logo = arquivo;
    if (FUNDOS[base]) item.fundo = FUNDOS[base];
  }
  return item;
}).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

fs.writeFileSync(SAIDA, `${JSON.stringify({ total: startups.length, startups }, null, 1)}\n`);
console.log(`startups_publico: ${startups.length} startups | com site ${startups.filter((s) => s.site).length} | com logo ${usados.size}`);
