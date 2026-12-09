// Contas das diárias. Na pasta do repositório: node --test teste-contas.mjs
// Lê o bloco entre // CONTAS-INICIO e // CONTAS-FIM do app.js e executa-o (o app.js importa o Firebase
// por https, por isso não se pode importar diretamente no Node).
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const js = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const bloco = js.split("// CONTAS-INICIO")[1].split("// CONTAS-FIM")[0];
const nomes = "buildTripPlan, computeTotals, computeTotalsDia, totaisDoRegisto, valorFinal, valoresDiaAtuais, " +
  "recalcRegistoTotals, totalFaturas, sobraDoRegisto, temConta, lerEuros, erroValoresDia, DEFAULT_VALUES";
const {
  buildTripPlan, computeTotals, computeTotalsDia, totaisDoRegisto, valorFinal, valoresDiaAtuais,
  recalcRegistoTotals, totalFaturas, sobraDoRegisto, temConta, lerEuros, erroValoresDia, DEFAULT_VALUES,
} = new Function(bloco + "\nreturn { " + nomes + " };")();
const V = { ajudante: 32, oficial: 36 };

// 2026-12-01 é terça; 04 sexta; 05 sábado; 06 domingo; 07 segunda.
const dia = (s, r, inc, tipo) => computeTotalsDia(buildTripPlan(s, "", r, "", inc), V, tipo);

test("oficial 3 dias: valor final 96 (base ajudante), adicional oficial 12 à parte, sem arredondar", () => {
  assert.deepEqual(dia("2026-12-01", "2026-12-03", false, "oficial"), {
    dias: 3, totalBase: 96, totalDelta: 12, totalBruto: 108, totalGeral: 96, arredondamento: null,
  });
});

test("ajudante 2 dias = 64 (não 65)", () => {
  const t = dia("2026-12-01", "2026-12-02", false, "ajudante");
  assert.equal(t.totalGeral, 64);
  assert.equal(t.totalDelta, 0);
});

test("fins de semana só contam marcados", () => {
  const sem = buildTripPlan("2026-12-04", "", "2026-12-07", "", false);
  assert.deepEqual(sem.map((d) => d.conta), [true, false, false, true]);
  const a = computeTotalsDia(sem, V, "ajudante");
  const b = dia("2026-12-04", "2026-12-07", true, "ajudante");
  assert.deepEqual([a.dias, a.totalGeral, b.dias, b.totalGeral], [2, 64, 4, 128]);
});

test("sábado sozinho sem fins de semana = 0 €", () => {
  const t = dia("2026-12-05", "2026-12-05", false, "oficial");
  assert.deepEqual([t.dias, t.totalGeral, t.totalDelta], [0, 0, 0]);
});

test("regresso antes da saída = 0 dias, sem erro", () => {
  const t = dia("2026-12-03", "2026-12-01", false, "oficial");
  assert.deepEqual([t.dias, t.totalGeral], [0, 0]);
});

const nova = {
  tipo: "oficial", saidaData: "2026-12-01", regressoData: "2026-12-03", incFimSemana: false, valoresDia: V,
};

test("as horas não contam: 23:00 → 02:00 do dia seguinte são 2 dias", () => {
  const r = { ...nova, regressoData: "2026-12-02", saidaHora: "23:00", regressoHora: "02:00" };
  assert.equal(totaisDoRegisto(r, {}).dias, 2);
  assert.equal(totaisDoRegisto(r, {}).totalGeral, 64);
});

test("viagem nova usa os seus valores, não os das Definições", () => {
  const outros = { ...DEFAULT_VALUES, dia: { ajudante: 40, oficial: 45 } };
  assert.equal(totaisDoRegisto(nova, outros).totalGeral, 96);
  assert.equal(totaisDoRegisto(nova, outros).totalDelta, 12);
});

test("o regresso efetivo manda", () => {
  assert.equal(totaisDoRegisto({ ...nova, regressoEfetivoData: "2026-12-04" }, {}).totalGeral, 128);
});

test("adiantado (totalOriginal) de uma viagem nova não muda quando as Definições mudam", () => {
  const regs = [{ ...nova, saidaDataInicial: "2026-12-01", regressoDataInicial: "2026-12-03", regressoEfetivoData: "2026-12-04" }];
  recalcRegistoTotals(regs, { ...DEFAULT_VALUES, dia: { ajudante: 40, oficial: 45 } });
  assert.deepEqual([regs[0].totalOriginal, regs[0].totalGeral], [96, 128]);
});

// Viagem antiga (sem valoresDia), oficial, 01 às 08:00 → 02 às 23:30. Pelo código publicado (911dbcf):
// dia 1 jantar; dia 2 pequeno-almoço, almoço e jantar (regresso ≥ 23:00) → base 17 + 36 = 53, arredonda a 50;
// adicional oficial 1 + 2 + 2 + 1 = 6, à parte e sem arredondar.
const antiga = {
  tipo: "oficial", saidaData: "2026-12-01", saidaHora: "08:00", regressoData: "2026-12-02", regressoHora: "23:30",
  incFimSemana: false,
};

test("viagem antiga mantém a regra das refeições publicada (jantar às 23:00, arredonda só a base)", () => {
  const t = totaisDoRegisto(antiga, DEFAULT_VALUES);
  assert.deepEqual([t.totalBase, t.totalDelta, t.totalGeral, t.arredondamento.diff], [53, 6, 50, -3]);
});

// Fronteira do jantar no dia do regresso (RETURN_DINNER_FROM = 23:00), calculada com o app.js de main (911dbcf):
// 22:59 → dia 2 só pequeno-almoço e almoço: base 36, Δ5, arredonda a 35; 23:00 → já conta o jantar: base 53, Δ6, 50.
test("viagem antiga: o jantar do regresso conta a partir das 23:00, não antes", () => {
  const t = (h) => totaisDoRegisto({ ...antiga, regressoHora: h }, DEFAULT_VALUES);
  const a = t("22:59"), b = t("23:00");
  assert.deepEqual([a.totalBase, a.totalDelta, a.totalGeral, a.arredondamento.diff], [36, 5, 35, -1]);
  assert.deepEqual([b.totalBase, b.totalDelta, b.totalGeral, b.arredondamento.diff], [53, 6, 50, -3]);
});

test("viagem antiga guarda o ajuste que já tinha", () => {
  const r = { ...antiga, ajuste: 2 };
  assert.equal(valorFinal(r, DEFAULT_VALUES), 52);
  const regs = [r];
  recalcRegistoTotals(regs, DEFAULT_VALUES);
  assert.deepEqual([regs[0].totalOriginal, regs[0].totalGeral], [52, 52]);
  assert.equal(valorFinal(nova, {}), 96);
});

test("estado remoto sem valores (values {}) não rebenta", () => {
  assert.equal(totaisDoRegisto(antiga, {}).totalGeral, 50);
  assert.doesNotThrow(() => recalcRegistoTotals([{ ...antiga }], {}));
  assert.deepEqual(valoresDiaAtuais({}), V);
  assert.deepEqual(valoresDiaAtuais(undefined), V);
  assert.deepEqual(valoresDiaAtuais({ dia: { ajudante: 30, oficial: 35 } }), { ajudante: 30, oficial: 35 });
});

test("total das faturas: vazio, decimais e lista vinda do Firebase como objeto", () => {
  assert.equal(totalFaturas({}), 0);
  assert.equal(totalFaturas({ faturas: [12.5, 30.25] }), 42.75);
  assert.equal(totalFaturas({ faturas: { 0: 10, 2: 5 } }), 15);
  assert.equal(totalFaturas({ faturas: [0.1, 0.2] }), 0.3);
});

test("sobra = valor final ajustado − faturas (pode ser negativa)", () => {
  assert.equal(sobraDoRegisto({ ...nova, faturas: [40, 20] }, {}), 36);
  assert.equal(sobraDoRegisto({ ...nova, faturas: [100, 20.5] }, {}), -24.5);
  assert.equal(sobraDoRegisto({ ...antiga, ajuste: 2, faturas: [30] }, DEFAULT_VALUES), 22);
});

test("só há conta de sobra com despesa entregue e pelo menos uma fatura", () => {
  assert.equal(temConta({ faturaEntregue: true, faturas: [10] }), true);
  assert.equal(temConta({ faturaEntregue: true, faturas: { 3: 10 } }), true);
  assert.equal(temConta({ faturaEntregue: true }), false); // viagens antes das faturas
  assert.equal(temConta({ faturaEntregue: false, faturas: [10] }), false);
});

test("computeTotals (regra antiga) continua igual", () => {
  const t = computeTotals(buildTripPlan("2026-12-01", "08:00", "2026-12-03", "18:00", false), DEFAULT_VALUES, "ajudante");
  assert.deepEqual([t.totalBase, t.totalGeral], [72, 70]);
});

test("valor de fatura escrito com vírgula ou ponto; vazio, inválido ou ≤ 0 dá null", () => {
  assert.equal(lerEuros("12,50"), 12.5);
  assert.equal(lerEuros(" 12.50 "), 12.5);
  assert.equal(lerEuros("7"), 7);
  assert.equal(lerEuros("3,456"), 3.46);
  for (const mau of ["", "  ", "0", "0,00", "0,004", "-5", "abc", "12,50 €", "1.234,56", "12,5,0", ",5"]) {
    assert.equal(lerEuros(mau), null, mau);
  }
});

test("Definições: valores por dia maiores que zero e oficial ≥ ajudante", () => {
  assert.equal(erroValoresDia({ ajudante: 32, oficial: 36 }), "");
  assert.equal(erroValoresDia({ ajudante: 32, oficial: 32 }), "");
  for (const mau of [{ ajudante: 0, oficial: 36 }, { ajudante: 32, oficial: 0 }, { ajudante: 36, oficial: 32 },
    { ajudante: NaN, oficial: 36 }, { ajudante: -1, oficial: 36 }]) {
    assert.notEqual(erroValoresDia(mau), "", JSON.stringify(mau));
  }
});
