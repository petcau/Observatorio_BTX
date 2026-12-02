#!/usr/bin/env node
/*
 * gerar_vinculos_startups — pesquisadores com aproximação na pesquisa de cada startup
 *
 * Entrada:  data/regras/startups_pesquisadores.json   (lista revisada: área da startup e códigos dos pesquisadores)
 *           data/startups_publico.json + data/publico/ (base usada pelo site)
 * Saída:    data/startups_pesquisadores.json           (usado pelo site)
 *
 * A aderência (diferencial da startup x biografia) foi avaliada na montagem da lista.
 * Aqui são conferidas as outras regras: mesma área da startup, classes de A+ a D e biografia.
 * Quem deixar de cumprir uma regra sai da lista, com aviso. A ordem é de A+ até D; no
 * empate, vale a ordem da lista revisada. São no máximo 10 por startup, e cada
 * pesquisador aparece em no máximo 2 startups.
 *
 * Como rodar (na pasta do projeto, depois de atualizar a base ou a lista):
 *   node data/ferramentas/gerar_vinculos_startups.js
 */

"use strict";

const fs = require("fs");
const path = require("path");

const DADOS = path.join(__dirname, "..");
const SAIDA = path.join(DADOS, "startups_pesquisadores.json");
const CLASSES = ["A+", "A", "B+", "B", "C+", "C", "D+", "D"];
const LIMITE = 10;
const LIMITE_PESQUISADOR = 2; // startups por pesquisador

const lerJSON = (...partes) => JSON.parse(fs.readFileSync(path.join(DADOS, ...partes), "utf8"));

// igual ao endereço da startup no site (startups.js)
const slug = (nome) => nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const lista = lerJSON("regras", "startups_pesquisadores.json").startups;
const slugs = new Set(lerJSON("startups_publico.json").startups.map((s) => slug(s.nome)));
for (const id of Object.keys(lista)) if (!slugs.has(id)) throw new Error(`startup fora da base pública: ${id}`);
for (const id of slugs) if (!lista[id]) console.warn(`aviso: startup sem lista de pesquisadores: ${id}`);

const indice = lerJSON("publico", "indice.json");
const coluna = Object.fromEntries(indice.campos.map((campo, i) => [campo, i]));
const base = new Map(indice.linhas.map((linha) => [linha[coluna.id], linha]));

const detalhes = new Map();
function temBiografia(id) {
  const prefixo = id.slice(0, 2).toLowerCase();
  const parte = /^[0-9a-f]{2}$/.test(prefixo) ? prefixo : "xx";
  if (!detalhes.has(parte)) detalhes.set(parte, lerJSON("publico", "detalhes", `${parte}.json`));
  return /\p{L}/u.test(detalhes.get(parte)[id]?.biografia || "");
}

function problema(id, area) {
  const linha = base.get(id);
  if (!linha) return "fora da base";
  // mesma regra do site: a área da fonte; se não houver, a área inferida
  const areas = String(linha[coluna.area] || linha[coluna.area_ia] || "").split(";").map((a) => a.trim());
  if (!areas.includes(area)) return "área diferente";
  if (!CLASSES.includes(linha[coluna.classificacao])) return "classe fora de A+ a D";
  if (!temBiografia(id)) return "sem biografia";
  return "";
}

const startups = {};
const pesquisadores = {};
for (const [startup, { area, pesquisadores: ids }] of Object.entries(lista)) {
  if (new Set(ids).size !== ids.length) throw new Error(`pesquisador repetido em ${startup}`);
  const ordem = (id) => CLASSES.indexOf(base.get(id)[coluna.classificacao]);
  startups[startup] = ids
    .filter((id) => {
      const motivo = problema(id, area);
      if (motivo) console.warn(`aviso: ${startup}: ${id} saiu (${motivo})`);
      return !motivo;
    })
    .sort((a, b) => ordem(a) - ordem(b)) // ordenação estável: mantém a ordem da lista no empate
    .slice(0, LIMITE);
  for (const id of startups[startup]) {
    const linha = base.get(id);
    pesquisadores[id] = { nome: linha[coluna.nome], foto: linha[coluna.lattes_10_id] || "" }; // foto: código no CNPq
  }
}

const uso = {};
for (const ids of Object.values(startups)) for (const id of ids) uso[id] = (uso[id] || 0) + 1;
const demais = Object.keys(uso).filter((id) => uso[id] > LIMITE_PESQUISADOR);
if (demais.length) throw new Error(`pesquisador em mais de ${LIMITE_PESQUISADOR} startups: ${demais.map((id) => `${base.get(id)[coluna.nome]} (${uso[id]})`).join(", ")}`);

fs.writeFileSync(SAIDA, `${JSON.stringify({ startups, pesquisadores })}\n`);
const totais = Object.values(startups).map((ids) => ids.length);
console.log(`vinculos: ${totais.length} startups | ${totais.reduce((a, b) => a + b, 0)} vínculos | ${Object.keys(pesquisadores).length} pesquisadores | com ${LIMITE}: ${totais.filter((n) => n === LIMITE).length}`);
