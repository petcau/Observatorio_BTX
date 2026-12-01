"use strict";

/*
 * Abreviaturas com ponto que NÃO terminam a frase ("Prof. Dr. Fulano", "n. 23/2022").
 * Usado por atualizar_dados.js e gerar_topicos_codex_e.js ao separar a biografia em frases.
 *
 * Maiúsculas e minúsculas importam: "Me." (mestre) é abreviatura, mas "ME." pode ser uma sigla
 * no fim da frase, como em "Petrolina - PE." e "FAC.".
 * Ficam de fora as que costumam terminar a frase: Ltda., Jr., etc., Lab.
 */

const INICIO = "(?:^|[\\s(\\[/,:;.\"'“‘-])";

// Vêm antes de um nome ou complemento
const TITULOS = new RegExp(`${INICIO}(?:${[
  "[Pp]rof[ªa]?s?", "PROF[ªA]?S?", "[Dd]r[ªa]?s?", "DR[ªA]?S?", "Sr[ªa]?s?",
  "Me", "Ma", "M[Ss]c", "msc", "Ms", "Esp", "Eng[ªºa]?", "Pe", "Av", "Dep", "Coord", "Univ", "Fac",
].join("|")})\\.$`);

// Só valem quando o que vem depois é um número (arábico ou romano)
const NUMERADAS = new RegExp(`${INICIO}(?:[Nn][º°]?|[Vv]ol|[Pp]p?|pág|[Aa]rt|[Ss]éc)\\.$`);
const COMECA_COM_NUMERO = /^(?:\d|[IVXLC]+(?![\p{L}]))/u;

function terminaEmAbreviatura(trecho, seguinte = null) {
  const texto = String(trecho || "").trimEnd();
  if (TITULOS.test(texto)) return true;
  return NUMERADAS.test(texto) && (seguinte === null || COMECA_COM_NUMERO.test(seguinte));
}

// Recebe a biografia já separada nos pontos e junta os pedaços cortados depois de uma abreviatura
function juntarAbreviaturas(partes) {
  const frases = [];
  for (const parte of partes) {
    const ultima = frases.length - 1;
    if (ultima >= 0 && terminaEmAbreviatura(frases[ultima], parte)) frases[ultima] += ` ${parte}`;
    else frases.push(parte);
  }
  return frases;
}

module.exports = { juntarAbreviaturas, terminaEmAbreviatura };
