"use strict";

const STORAGE_KEY = 'sondalis_diarias_v1';

(function () {
  const RETENTION_DAYS = 60;

  // CONTAS-INICIO
  // Só funções puras até CONTAS-FIM (sem DOM nem Firebase): o teste-contas.mjs lê e executa este bloco.
  const MEALS = [
    { key: 'pa',  label: 'Pequeno-almoço' },
    { key: 'alm', label: 'Almoço' },
    { key: 'jan', label: 'Jantar' },
  ];

  const DEFAULT_VALUES = {
    ajudante: { pa: 4,  alm: 15, jan: 17 },
    oficial:  { pa: 6,  alm: 17, jan: 18 },
    dia:      { ajudante: 32, oficial: 36 },
  };

  const DEFAULT_OFICIAIS = [
    'AMANDEEP SINGH BUTTAR', 'DANILO RODOLFO SOARES BRANCO', 'EULER EDUARDO AMARO ERCULANO',
    'HELDER DUARTE PEDRO', 'HENRIQUE RAINHO MOTEIRO', 'HUMBERTO RICARDO PEREIRA DE SOUSA',
    'JEFFERSON DOS SANTOS JORGE', 'JEKSON DE OLIVEIRA PREUSS', 'JOHNNY BRITO SOARES',
    'JORGE HUMBERTO FIGUEIRA RAMOS', 'JOSE GREGORIO LIRA SISO', 'JOSE MANUEL DO CARMO DA CUNHA',
    'LEANDRO GOMES MARTINS', 'MANUEL DUARTE AGOSTINHO', 'NELSON LOPES BAPTISTA DE SOUSA',
    'NELSON MANUEL LOPES FERREIRA', 'OSCAR DUARTE BRAS', 'PAULO ANDRE DIAS CORREIA',
    'RENATO RAFAEL GOMES MARTINS', 'RUI MIGUEL BOIÇA DAS NEVES', 'SUKHJIT SINGH',
  ];

  const RETURN_NOTHING_BEFORE = 6 * 60;
  const RETURN_LUNCH_FROM = 13 * 60 + 30;
  const RETURN_DINNER_FROM = 23 * 60;

  const KIND_LABEL = {
    partida: 'Dia de partida', intermedio: 'Dia intermédio',
    regresso: 'Dia de regresso', unico: 'Dia único',
  };

  function timeToMinutes(hhmm) {
    if(!hhmm) return 0;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function departureDayMeals(min) {
    if (min <= 6 * 60) {
      return ['alm', 'jan'];
    }
    return ['jan'];
  }

  function intermediateDayMeals() { return ['pa', 'alm', 'jan']; }

  function returnDayMeals(min) {
    if (min < RETURN_NOTHING_BEFORE) return [];
    if (min < RETURN_LUNCH_FROM) return ['pa'];
    if (min < RETURN_DINNER_FROM) return ['pa', 'alm'];
    return ['pa', 'alm', 'jan'];
  }

  function calendarDaysInclusive(startDate, endDate) {
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000) + 1;
  }
  function addDays(dateStr, n) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }
  function isWeekend(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return day === 0 || day === 6;
  }

  function getArredondamento(valor) {
      const v = Math.round(valor);
      const rest = Math.abs(v % 10);
      let rounded = v;
      if (rest === 1 || rest === 2 || rest === 3) {
        rounded = v - rest;
      } else if (rest === 4) {
        rounded = v + 1;
      } else if (rest === 6 || rest === 7 || rest === 8) {
        rounded = v - (rest - 5);
      } else if (rest === 9) {
        rounded = v + 1;
      }
      const diff = rounded - v;
      return { original: v, arredondado: rounded, diff: diff };
    }

  function buildTripPlan(saidaData, saidaHora, regressoData, regressoHora, incFimSemana = false) {
    if(!saidaData || !regressoData) return [];
    const totalDays = calendarDaysInclusive(saidaData, regressoData);
    if(totalDays < 1) return [];
    const saidaMin = timeToMinutes(saidaHora);
    const regressoMin = timeToMinutes(regressoHora);

    if (totalDays === 1) {
      if (!incFimSemana && isWeekend(saidaData)) {
        return [{ date: saidaData, kind: 'unico', meals: [], isWeekend: true, conta: false }];
      }
      const dep = departureDayMeals(saidaMin);
      const ret = returnDayMeals(regressoMin);
      const meals = MEALS.map((m) => m.key).filter((k) => dep.includes(k) && ret.includes(k));
      return [{ date: saidaData, kind: 'unico', meals, isWeekend: isWeekend(saidaData), conta: true }];
    }
    const plan = [];
    for (let i = 0; i < totalDays; i++) {
      const date = addDays(saidaData, i);
      const we = isWeekend(date);
      if (!incFimSemana && we) {
        plan.push({ date, kind: (i===0?'partida':(i===totalDays-1?'regresso':'intermedio')), meals: [], isWeekend: true, conta: false });
        continue;
      }
      if (i === 0) plan.push({ date, kind: 'partida', meals: departureDayMeals(saidaMin), isWeekend: we, conta: true });
      else if (i === totalDays - 1) plan.push({ date, kind: 'regresso', meals: returnDayMeals(regressoMin), isWeekend: we, conta: true });
      else plan.push({ date, kind: 'intermedio', meals: intermediateDayMeals(), isWeekend: we, conta: true });
    }
    return plan;
  }

  function computeTotals(plan, values, tipo) {
    let totalBase = 0, totalDelta = 0;
    for (const day of plan) {
      for (const mealKey of day.meals) {
        const base = values.ajudante[mealKey];
        const person = values[tipo][mealKey];
        totalBase += base;
        if (tipo === 'oficial') totalDelta += person - base;
      }
    }
    const totalBruto = totalBase + totalDelta;
    // Arredondamento sempre sobre a base ajudante — é o valor que vai no mini-recibo.
    // O adicional oficial (totalDelta) fica à parte, como referência.
    const arr = getArredondamento(totalBase);
    return { totalBase,
          totalDelta,
          totalBruto,
          totalGeral: arr.arredondado,
          arredondamento: arr };
  }

  // Regra por dia (desde 2026-12): dias que contam × valor por dia, sem arredondar. Como na regra antiga,
  // o valor final (totalGeral) é a base ajudante; o adicional oficial (totalDelta) fica à parte.
  function computeTotalsDia(plan, valoresDia, tipo) {
    const dias = plan.filter((d) => d.conta).length;
    const totalBase = dias * valoresDia.ajudante;
    const totalDelta = tipo === 'oficial' ? dias * (valoresDia.oficial - valoresDia.ajudante) : 0;
    return { dias, totalBase, totalDelta, totalBruto: totalBase + totalDelta, totalGeral: totalBase, arredondamento: null };
  }

  function valoresDiaAtuais(values) {
    return (values && values.dia) || DEFAULT_VALUES.dia;
  }

  function planoDoRegisto(r) {
    return buildTripPlan(r.saidaData, r.saidaHora,
      r.regressoEfetivoData || r.regressoData, r.regressoEfetivoHora || r.regressoHora, r.incFimSemana);
  }

  // Viagens com valoresDia usam a regra por dia com os seus próprios valores; as anteriores à mudança
  // continuam nas refeições com os valores das Definições (ponytail: sai quando a limpeza dos 60 dias as levar).
  function totaisDoPlano(r, plan, values) {
    if (r.valoresDia) return computeTotalsDia(plan, r.valoresDia, r.tipo);
    return computeTotals(plan, values && values.ajudante ? values : DEFAULT_VALUES, r.tipo);
  }

  // O único sítio onde uma viagem guardada é calculada.
  function totaisDoRegisto(r, values) {
    return totaisDoPlano(r, planoDoRegisto(r), values);
  }

  // Valor final ajustado: viagens antigas mantêm o ajuste manual que já tinham (as novas não têm).
  function valorFinal(r, values) {
    return totaisDoRegisto(r, values).totalGeral + (Number(r.ajuste) || 0);
  }

  const aCentimos = (n) => Math.round(n * 100) / 100;

  // O Firebase apaga listas vazias e pode devolver uma lista como objeto: lê-se sempre com Object.values.
  function totalFaturas(r) {
    return aCentimos(Object.values(r.faturas || {}).reduce((s, v) => s + Number(v || 0), 0));
  }

  // Sobra = valor final ajustado − faturas entregues; negativa quando gastou mais do que recebeu.
  function sobraDoRegisto(r, values) {
    return aCentimos(valorFinal(r, values) - totalFaturas(r));
  }

  // Só há conta de sobra com a despesa entregue e pelo menos uma fatura inserida.
  function temConta(r) {
    return !!r.faturaEntregue && Object.values(r.faturas || {}).length > 0;
  }

  // Valor em euros escrito à mão («12,50» ou «12.50»), arredondado ao cêntimo; null se inválido ou ≤ 0.
  function lerEuros(texto) {
    const t = String(texto || '').trim();
    if (!/^\d+([.,]\d+)?$/.test(t)) return null;
    const n = aCentimos(Number(t.replace(',', '.')));
    return n > 0 ? n : null;
  }

  // Definições: '' se os valores por dia servem; senão a mensagem a mostrar.
  function erroValoresDia(dia) {
    if (!(dia.ajudante > 0 && dia.oficial > 0)) return 'Os valores por dia têm de ser maiores que zero.';
    if (dia.oficial < dia.ajudante) return 'O valor do Oficial não pode ser menor do que o do Ajudante.';
    return '';
  }

  function recalcRegistoTotals(registos, values) {
    if (!Array.isArray(registos)) return;
    registos.forEach(r => {
      if (!r.status) {
        r.status = r.concluido ? 'concluido' : 'ativo';
      }
      const planInicial = buildTripPlan(
        r.saidaDataInicial || r.saidaData,
        r.saidaHoraInicial || r.saidaHora,
        r.regressoDataInicial || r.regressoData,
        r.regressoHoraInicial || r.regressoHora,
        r.incFimSemana
      );
      const aj = Number(r.ajuste) || 0;
      r.totalOriginal = totaisDoPlano(r, planInicial, values).totalGeral + aj;
      r.totalGeral = valorFinal(r, values);
      r.valorAjuste = r.totalGeral - r.totalOriginal;
    });
  }
  // CONTAS-FIM
  window.recalcRegistoTotals = recalcRegistoTotals;

  function expurgarRegistosExpirados(registos) {
    if (!registos || !Array.isArray(registos)) return [];
    const hoje = todayISO();
    return registos.filter(r => {
      const dataChegada = r.regressoEfetivoData || r.regressoData;
      if (!dataChegada) return true;
      const dias = calendarDaysInclusive(dataChegada, hoje) - 1;
      return dias <= RETENTION_DAYS;
    });
  }

  const store = {
    state: null,
    load() {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { raw = null; }

      let registosCarregados = (raw && raw.registos) || [];
      registosCarregados = expurgarRegistosExpirados(registosCarregados);

      this.state = {
        values: (raw && raw.values) || clone(DEFAULT_VALUES),
        oficiais: (raw && raw.oficiais) || DEFAULT_OFICIAIS.slice(),
        oficiaisAjudantes: (raw && Array.isArray(raw.oficiaisAjudantes)) ? raw.oficiaisAjudantes : [],
        registos: registosCarregados,
      };
      window.store = store;

      recalcRegistoTotals(this.state.registos, this.state.values);
    },
    save() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        if (typeof window.enviarSync === 'function') {
          window.enviarSync();
        }
      },
    addRegisto(r) { this.state.registos.unshift(r); this.save(); },
    removeRegisto(id) {
      this.state.registos = this.state.registos.filter((r) => r.id !== id);
      this.save();
    },
    findRegisto(id) {
      return this.state.registos.find((x) => x.id === id);
    }
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function normalizeName(s) {
    return String(s || '').trim().toLowerCase();
  }

  function firstWord(s) {
    return normalizeName(s).split(/\s+/)[0] || '';
  }

  function findOverlappingRegisto(nome, saidaData, saidaHora, regressoData, regressoHora, excludeId) {
    const key = normalizeName(nome);
    if (!key || !saidaData || !regressoData) return null;
    const newStart = saidaData + 'T' + (saidaHora || '00:00');
    const newEnd = regressoData + 'T' + (regressoHora || '23:59');
    return store.state.registos.find(r => {
      if (r.id === excludeId) return false;
      const names = [r.nome, r.recebidoPor, r.ajudanteAssoc].filter(Boolean).map(normalizeName);
      if (!names.includes(key)) return false;
      const rStart = r.saidaData + 'T' + (r.saidaHora || '00:00');
      const rEndData = r.regressoEfetivoData || r.regressoData;
      const rEndHora = r.regressoEfetivoHora || r.regressoHora || '23:59';
      const rEnd = rEndData + 'T' + rEndHora;
      return newStart < rEnd && rStart < newEnd;
    }) || null;
  }

  function levenshtein(a, b) {
    a = String(a || ''); b = String(b || '');
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const m = a.length, n = b.length;
    let prev = new Array(n + 1);
    let curr = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      curr[0] = i;
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      const tmp = prev; prev = curr; curr = tmp;
    }
    return prev[n];
  }

  function getHistoricalNames() {
    const map = new Map();
    (store.state.registos || []).forEach(r => {
      [r.nome, r.recebidoPor, r.ajudanteAssoc].forEach(n => {
        if (!n) return;
        const trimmed = String(n).trim();
        if (!trimmed) return;
        const key = normalizeName(trimmed);
        if (!map.has(key)) map.set(key, trimmed);
      });
    });
    return Array.from(map.values());
  }

  function findFuzzyName(typed) {
    const key = normalizeName(typed);
    if (!key || key.length < 3) return null;
    const maxDist = key.length <= 4 ? 1 : 2;
    let best = null;
    let bestDist = maxDist + 1;
    for (const cand of getHistoricalNames()) {
      const nk = normalizeName(cand);
      if (nk === key) return null;
      const d = levenshtein(nk, key);
      if (d < bestDist) { best = cand; bestDist = d; }
    }
    return best;
  }

  function datasIniciais(r, dataRegressoAtual, horaRegressoAtual) {
    const saida = r.saidaDataInicial || r.saidaData;
    const horaSaida = r.saidaHoraInicial || r.saidaHora;
    const regresso = r.regressoDataInicial || r.regressoData;
    const horaRegresso = r.regressoHoraInicial || r.regressoHora;
    const alteradas = (
      r.saidaData !== saida || r.saidaHora !== horaSaida ||
      dataRegressoAtual !== regresso || horaRegressoAtual !== horaRegresso
    );
    return { saida, horaSaida, regresso, horaRegresso, alteradas };
  }

  function diferencaAjustada(totalGeral, totalOriginal, datasAlteradas) {
    const raw = totalGeral - totalOriginal;
    return (raw < 0 && !datasAlteradas) ? 0 : raw;
  }

  function countRegistosByName(nome) {
    const key = normalizeName(nome);
    if (!key) return 0;
    return (store.state.registos || []).filter(r => {
      return [r.nome, r.recebidoPor, r.ajudanteAssoc].some(n => n && normalizeName(n) === key);
    }).length;
  }

  const eur = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
  const dateFmt = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit' });
  function fmtDate(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return dateFmt.format(new Date(Date.UTC(y, m - 1, d, 12)));
  }
  function diasVezes(dias, valor) {
    return dias + (dias === 1 ? ' dia × ' : ' dias × ') + eur.format(valor);
  }
  function chipDia(day) {
    return day.conta ? '<span class="chip on">conta</span>' : '<span class="chip none">fim de semana</span>';
  }
  function getMonthKey(dateISO) {
    if (!dateISO) return 'Outros';
    return dateISO.slice(0, 7);
  }
  function getMonthLabel(monthKey) {
    if (monthKey === 'Outros') return 'Outros';
    const [y, m] = monthKey.split('-');
    const months = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    return (months[parseInt(m, 10) - 1] || '') + ' ' + y;
  }
  function subMeta(obra, ajudante, elaboradoPor) {
    const bits = [];
    if (obra) bits.push('<span><span class="meta-k">Obra</span>' + esc(obra) + '</span>');
    if (ajudante) bits.push('<span><span class="meta-k">Ajudante</span>' + esc(ajudante) + '</span>');
    if (elaboradoPor) bits.push('<span><span class="meta-k">Elaborado por</span>' + esc(elaboradoPor) + '</span>');
    return bits.join('');
  }
  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }
  function todayISO() { return new Date().toISOString().slice(0, 10); }

  const ui = { tipo: 'ajudante', ultimoCalculo: null, fecharGrupoNome: null, filtroInicio: '', filtroFim: '', filtroTipo: 'todos', viagensAbertas: new Set() };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function init() {
    store.load();
    setDefaultDates();
    wireTabs();
    wireCalcular();
    wireDefinicoes();
    renderOficiaisSelect();
    renderDefinicoes();
    renderPendentes();
    renderRegistos();
  }

  function setDefaultDates() {
    const t = todayISO();
    $('#saidaData').value = t;
    $('#regressoData').value = t;
    if ($('#entreguePorSelect')) $('#entreguePorSelect').value = 'Pendente';
    if ($('#dataEntregaDinheiro')) $('#dataEntregaDinheiro').value = t;
  }

  function wireTabs() {
    $('#tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      $$('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
      const tab = btn.dataset.tab;
      $$('.panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + tab));
      if (tab === 'pendentes') renderPendentes();
      if (tab === 'registos') renderRegistos();
    });
  }
  function goToTab(tab) {
    $('#tabs button[data-tab="' + tab + '"]').click();
  }

  function wireCalcular() {
    $('#tipoToggle').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tipo]');
      if (!btn) return;
      ui.tipo = btn.dataset.tipo;
      $$('#tipoToggle button').forEach((b) => b.classList.toggle('active', b === btn));
      $('#fieldAjudante').style.display = ui.tipo === 'ajudante' ? '' : 'none';
      $('#fieldOficial').style.display = ui.tipo === 'oficial' ? '' : 'none';
      $('#fieldAjudanteAssoc').style.display = ui.tipo === 'oficial' ? '' : 'none';
    });
    $('#elaboradoPorSelect').addEventListener('change', (e) => {
      const outro = e.target.value === 'Outro';
      $('#fieldElaboradoPorOutro').hidden = !outro;
      if (outro) $('#elaboradoPorOutro').focus();
    });
    $('#btnCalcular').addEventListener('click', onCalcular);
    $('#btnGuardarRegisto').addEventListener('click', onGuardarRegisto);

    const dismissedSuggestions = new Set();

    function pickSuggestion(raw) {
      const typedKey = normalizeName(raw);
      const typedFirst = firstWord(raw);
      if (!typedFirst) return null;
      const oficialMatches = (store.state.oficiaisAjudantes || []).filter((n) => {
        return firstWord(n) === typedFirst && normalizeName(n) !== typedKey;
      });
      if (oficialMatches.length === 1) return oficialMatches[0];
      return findFuzzyName(raw);
    }

    function refreshHint(inputSel, hintSel) {
      const raw = $(inputSel).value.trim();
      const typedKey = normalizeName(raw);
      const hint = $(hintSel);
      if (!hint) return;
      if (!typedKey || dismissedSuggestions.has(typedKey)) { hint.innerHTML = ''; return; }
      const suggestion = pickSuggestion(raw);
      if (!suggestion || normalizeName(suggestion) === typedKey) { hint.innerHTML = ''; return; }
      hint.innerHTML =
        '<span>É o </span><strong>' + esc(suggestion) + '</strong>?' +
        '<button type="button" class="btn small" data-role="ajudante-sim">Sim</button>' +
        '<button type="button" class="btn ghost small" data-role="ajudante-nao">Não</button>';
      hint.dataset.full = suggestion;
      hint.dataset.typed = typedKey;
      hint.dataset.target = inputSel;
    }

    function bindHint(inputSel, hintSel) {
      $(inputSel).addEventListener('input', () => refreshHint(inputSel, hintSel));
      $(hintSel).addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-role]');
        if (!btn) return;
        const hint = $(hintSel);
        if (btn.dataset.role === 'ajudante-sim' && hint.dataset.full && hint.dataset.target) {
          $(hint.dataset.target).value = hint.dataset.full;
        } else if (btn.dataset.role === 'ajudante-nao' && hint.dataset.typed) {
          dismissedSuggestions.add(hint.dataset.typed);
        }
        hint.innerHTML = '';
      });
    }

    bindHint('#nomeAjudante', '#ajudanteHint');
    bindHint('#ajudanteAssoc', '#ajudanteAssocHint');
  }

  function readForm() {
    const nome = ui.tipo === 'oficial' ? $('#nomeOficial').value : $('#nomeAjudante').value.trim();
    return {
      tipo: ui.tipo,
      nome,
      obra: $('#obra').value.trim(),
      ajudanteAssoc: ui.tipo === 'oficial' ? $('#ajudanteAssoc').value.trim() : '',
      saidaData: $('#saidaData').value,
      regressoData: $('#regressoData').value,
      entreguePor: $('#entreguePorSelect').value,
      elaboradoPor: elaboradoPorValor(),
      dataEntregaDinheiro: $('#dataEntregaDinheiro').value,
      observacoes: $('#observacoes').value.trim(),
      incFimSemana: $('#incFimSemana').checked,
    };
  }

  function elaboradoPorValor() {
    const v = $('#elaboradoPorSelect').value;
    return v === 'Outro' ? $('#elaboradoPorOutro').value.trim() : v;
  }

  function validate(f) {
    const errors = [];
    if (!f.nome) errors.push(f.tipo === 'oficial' ? 'Selecione um oficial.' : 'Escreva o nome do ajudante.');
    if (!f.saidaData) errors.push('Preencha a data de saída.');
    if (!f.regressoData) errors.push('Preencha a data de regresso.');
    if (f.saidaData && f.regressoData && f.regressoData < f.saidaData) {
      errors.push('O regresso não pode ser anterior à saída.');
    }
    if (f.dataEntregaDinheiro && f.dataEntregaDinheiro > todayISO()) {
      errors.push('A data da entrega do dinheiro não pode ser no futuro.');
    }
    return errors;
  }

  function onCalcular() {
    const f = readForm();
    const errors = validate(f);
    if (errors.length) {
      ui.ultimoCalculo = null;
      $('#resultado').innerHTML =
        '<div class="card"><div class="alert err">' +
        errors.map(esc).join('<br>') + '</div></div>';
      return;
    }
    const valoresDia = valoresDiaAtuais(store.state.values);
    const plan = buildTripPlan(f.saidaData, '', f.regressoData, '', f.incFimSemana);
    const totals = totaisDoPlano({ tipo: f.tipo, valoresDia }, plan, store.state.values);
    ui.ultimoCalculo = { form: f, plan, totals, valoresDia };
    renderResultado();
  }

  function renderResultado() {
    const { form, plan, totals, valoresDia } = ui.ultimoCalculo;
    const rows = plan.map((day) => (
      '<div class="day-row' + (day.isWeekend ? ' weekend' : '') + '">' +
        '<div class="day-label">' +
          '<span class="day-date">' + esc(fmtDate(day.date)) + '</span>' +
          '<span class="day-kind">' + KIND_LABEL[day.kind] + '</span>' +
        '</div>' +
        '<div class="meals">' + chipDia(day) + '</div>' +
      '</div>'
    )).join('');

    const badge = form.tipo === 'oficial'
      ? '<div class="badge-oficial money">+ ' + eur.format(totals.totalDelta) + ' Adicional Oficial (' +
        diasVezes(totals.dias, valoresDia.oficial - valoresDia.ajudante) + ')</div>'
      : '';

    const meta = subMeta(form.obra, form.ajudanteAssoc);

    $('#resultado').innerHTML =
      '<div class="card">' +
        '<h2>' + esc(form.nome) + '</h2>' +
        (meta ? '<div class="calc-meta">' + meta + '</div>' : '') +
        '<div class="totals">' +
          '<div class="total-base">' +
            '<span class="k">Base (Ajudante) · ' + diasVezes(totals.dias, valoresDia.ajudante) + '</span>' +
            '<span class="v money">' + eur.format(totals.totalBase) + '</span>' +
          '</div>' +
          '<div class="grand">' +
            '<span class="k">Total a entregar</span><br>' +
            '<span class="v money">' + eur.format(totals.totalGeral) + '</span>' +
          '</div>' +
          badge +
        '</div>' +
        '<div class="breakdown">' + rows + '</div>' +
      '</div>';
  }

  function limparFormulario() {
    $('#nomeAjudante').value = '';
    if ($('#nomeOficial').options.length > 0) $('#nomeOficial').selectedIndex = 0;
    $('#ajudanteAssoc').value = '';
    $('#obra').value = '';
    $('#entreguePorSelect').value = 'Pendente';
    $('#elaboradoPorSelect').value = '';
    $('#elaboradoPorOutro').value = '';
    $('#fieldElaboradoPorOutro').hidden = true;
    $('#observacoes').value = '';
    $('#incFimSemana').checked = false;

    ui.tipo = 'ajudante';
    $$('#tipoToggle button').forEach((b) => b.classList.toggle('active', b.dataset.tipo === 'ajudante'));
    $('#fieldAjudante').style.display = '';
    $('#fieldOficial').style.display = 'none';
    $('#fieldAjudanteAssoc').style.display = 'none';

    setDefaultDates();
    ui.ultimoCalculo = null;
    $('#resultado').innerHTML = '';
  }

  function onGuardarRegisto() {
    onCalcular();
    if (!ui.ultimoCalculo) return;
    const { form, totals, valoresDia } = ui.ultimoCalculo;

    if (!form.elaboradoPor) {
      $('#resultado').innerHTML =
        '<div class="card"><div class="alert err">Indique quem elaborou o registo.</div></div>';
      ($('#elaboradoPorSelect').value === 'Outro' ? $('#elaboradoPorOutro') : $('#elaboradoPorSelect')).focus();
      return;
    }

    const conflito = findOverlappingRegisto(form.nome, form.saidaData, '', form.regressoData, '', null);
    if (conflito) {
      const inicio = fmtDate(conflito.saidaData) + ' ' + (conflito.saidaHora || '');
      const fim = fmtDate(conflito.regressoEfetivoData || conflito.regressoData) + ' ' + (conflito.regressoEfetivoHora || conflito.regressoHora || '');
      $('#resultado').innerHTML =
        '<div class="card"><div class="alert err">' +
        esc(form.nome) + ' já tem uma viagem que se sobrepõe a este período (' + esc(inicio.trim()) + ' → ' + esc(fim.trim()) + '). Ajuste as datas ou apague a viagem anterior.' +
        '</div></div>';
      return;
    }

    const isPendente = form.entreguePor === 'Pendente';
    const statusDestino = isPendente ? 'pendente' : 'ativo';

    const registo = {
      id: 'r' + Date.now() + Math.random().toString(36).slice(2, 7),
      criadoEm: new Date().toISOString(),
      status: statusDestino,
      tipo: form.tipo,
      nome: form.nome,
      obra: form.obra,
      ajudanteAssoc: form.ajudanteAssoc,
      // Regra por dia: só datas (sem *Hora — o Firebase recusa undefined) e os valores por dia desta viagem.
      saidaData: form.saidaData,
      saidaDataInicial: form.saidaData,
      regressoData: form.regressoData,
      regressoDataInicial: form.regressoData,
      incFimSemana: form.incFimSemana,
      valoresDia: clone(valoresDia),

      regressoEfetivoData: form.regressoData,

      totalOriginal: totals.totalGeral,
      totalGeral: totals.totalGeral,
      valorAjuste: 0,

      entreguePor: form.entreguePor,
      elaboradoPor: form.elaboradoPor,
      dataEntregaDinheiro: statusDestino === 'ativo' ? (form.dataEntregaDinheiro || form.saidaData || todayISO()) : '',
      recebidoPor: form.nome,
      observacoes: form.observacoes || '',
      faturaEntregue: false,

      faturaEntregueA: '',
      dataEntregaFatura: todayISO(),

      concluido: false,
      dataConclusao: null
    };
    store.addRegisto(registo);
    limparFormulario();
    toast('Registado com sucesso');
  }

  /* ============================================================
   *  PENDENTES
   * ============================================================ */
  function renderPendentes() {
    const pendentes = store.state.registos.filter(r => r.status === 'pendente');
    const container = $('#registosPendentes');
    if (!pendentes.length) {
      container.innerHTML = '<p class="section-title">Cálculos Pendentes (0)</p><div class="empty">Nenhum registo pendente.</div>';
      return;
    }
    const html = pendentes.map(recCard).join('');
    container.innerHTML =
      '<p class="section-title">' +
        '<span>Cálculos Pendentes (' + pendentes.length + ')</span>' +
        '<button class="btn accent small" id="btnImprimirTodosPendentes">🖨️ Imprimir todos (' + pendentes.length + ')</button>' +
      '</p>' +
      '<div class="user-content" style="padding:0; background:transparent;">' + html + '</div>';
  }

  function sincronizarCamposPendentesVisiveis() {
    $$('#registosPendentes .rec[data-rid]').forEach((rec) => {
      const registo = store.findRegisto(rec.dataset.rid);
      if (!registo) return;
      const selectEntregue = rec.querySelector('[data-role="entreguePorSelectPendente"]');
      const inputRecebido = rec.querySelector('[data-role="recebidoPorPendente"]');
      const inputData = rec.querySelector('[data-role="dataEntregaDinheiroPendente"]');
      if (selectEntregue) registo.entreguePor = selectEntregue.value;
      if (inputRecebido) registo.recebidoPor = inputRecebido.value.trim();
      if (inputData) registo.dataEntregaDinheiro = inputData.value;
    });
    store.save();
  }

  function abrirImpressaoMiniRecibos(regs, tituloPagina) {
    if (!regs.length) {
      alert('Não há recibos para imprimir.');
      return;
    }
    sincronizarCamposPendentesVisiveis();
    const POR_PAGINA = 8;

    const miniRecibo = (r) => {
      const dataIda = fmtDate(r.saidaData);
      const dataVolta = fmtDate(r.regressoEfetivoData || r.regressoData);
      const dataRecebimento = r.dataEntregaDinheiro ? fmtDate(r.dataEntregaDinheiro) : fmtDate(todayISO());
      const entreguePor = (r.entreguePor && r.entreguePor !== 'Pendente') ? r.entreguePor : '—';
      const recebidoPor = r.recebidoPor || r.nome || '';

      // Recibo assinado pelo trabalhador: mostra sempre o valor de ajudante,
      // mesmo quando o registo é de oficial (o adicional oficial é entregue à parte).
      // Viagens novas: os dias vão na linha do Valor («3 dias × 32,00 € = 96,00 €»), sem linha a mais.
      const valorTotal = valorFinal(r, store.state.values);
      const diasConta = r.valoresDia
        ? '<span class="dias">' + esc(diasVezes(totaisDoRegisto(r, store.state.values).dias, r.valoresDia.ajudante)) + ' = </span>'
        : '';

      return (
        '<div class="mini">' +
          '<div class="mini-head">' +
            '<span class="mini-nome">' + esc(recebidoPor) + '</span>' +
          '</div>' +
          (r.obra ? '<div class="mini-obra">' + esc(r.obra) + '</div>' : '') +
          '<div class="mini-rows">' +
            '<div class="mini-row"><span>Ida</span><span>' + esc(dataIda) + '</span></div>' +
            '<div class="mini-row"><span>Volta</span><span>' + esc(dataVolta) + '</span></div>' +
            '<div class="mini-row"><span>Recebimento</span><span>' + esc(dataRecebimento) + '</span></div>' +
            '<div class="mini-row"><span>Entregue por</span><span>' + esc(entreguePor) + '</span></div>' +
            '<div class="mini-row"><span>Elaborado por</span><span>' + esc(r.elaboradoPor || '—') + '</span></div>' +
          '</div>' +
          '<div class="mini-valor"><span>Valor</span><span class="v">' + diasConta + esc(eur.format(valorTotal)) + '</span></div>' +
          '<div class="mini-obs">' +
            '<div class="mini-obs-label">Observações</div>' +
            '<div class="mini-obs-txt">' + esc(r.observacoes || '') + '</div>' +
          '</div>' +
          '<div class="mini-sig">Assinatura</div>' +
        '</div>'
      );
    };

    const paginas = [];
    for (let i = 0; i < regs.length; i += POR_PAGINA) {
      const bloco = regs.slice(i, i + POR_PAGINA).map(miniRecibo).join('');
      paginas.push('<div class="pagina">' + bloco + '</div>');
    }

    const html =
      '<!DOCTYPE html><html lang="pt-PT"><head><meta charset="utf-8">' +
      '<title>' + esc(tituloPagina) + '</title>' +
      '<style>' +
      '  @page { size: A4 portrait; margin: 8mm; }' +
      '  * { box-sizing: border-box; }' +
      '  body { font-family: "Segoe UI", system-ui, Arial, sans-serif; color: #17211f; margin: 0; padding: 0; }' +
      '  .pagina { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 65mm; gap: 4mm; page-break-after: always; }' +
      '  .pagina:last-child { page-break-after: auto; }' +
      '  .mini { border: 1px solid #17211f; border-radius: 3px; padding: 3mm 3.5mm; display: flex; flex-direction: column; page-break-inside: avoid; overflow: hidden; }' +
      '  .mini-head { display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; border-bottom: 1px solid #0f4c4a; padding-bottom: 1.5mm; }' +
      '  .mini-nome { font-size: 10px; font-weight: 700; line-height: 1.2; color: #0a3634; }' +
      '  .mini-obra { font-size: 8px; color: #4a5854; margin-top: 1mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '  .mini-rows { margin-top: 1.5mm; }' +
      '  .mini-row { display: flex; justify-content: space-between; font-size: 8.5px; line-height: 1.2; padding: 0.35mm 0; border-bottom: 1px dotted #c3cabf; }' +
      '  .mini-row span:first-child { color: #4a5854; }' +
      '  .mini-row span:last-child { font-weight: 600; }' +
      '  .mini-valor { margin-top: 1.5mm; display: flex; justify-content: space-between; align-items: center; background: #e3edeb; padding: 1.2mm 2mm; border-radius: 2px; }' +
      '  .mini-valor span:first-child { font-size: 8px; text-transform: uppercase; letter-spacing: .06em; color: #0a3634; font-weight: 700; }' +
      '  .mini-valor .v { font-family: "Consolas", monospace; font-size: 12px; font-weight: 700; color: #0a3634; }' +
      '  .mini-obs { margin-top: 1.5mm; flex: 1 1 auto; min-height: 6mm; overflow: hidden; }' +
      '  .mini-obs-label { font-size: 7px; text-transform: uppercase; letter-spacing: .08em; color: #8a958f; }' +
      '  .mini-obs-txt { font-size: 8px; color: #17211f; white-space: pre-wrap; line-height: 1.25; }' +
      '  .mini-sig { flex-shrink: 0; margin-top: 5mm; padding-top: 1mm; border-top: 1px solid #17211f; font-size: 7.5px; color: #8a958f; text-align: center; }' +
      '  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }' +
      '</style></head><body>' +
      paginas.join('') +
      '<script>window.onload = function() { setTimeout(function() { window.print(); }, 150); };<\/script>' +
      '</body></html>';

    const w = window.open('', '_blank');
    if (!w) {
      alert('Ativa os pop-ups para poder imprimir.');
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  function imprimirAdicionalOficial() {
    const elegiveis = store.state.registos.filter(r =>
      r.tipo === 'oficial' &&
      (r.faturaEntregue || r.concluido) &&
      overlapsFilter(r, ui.filtroInicio, ui.filtroFim)
    );

    const linhas = elegiveis.map(r => {
      const dataRegresso = r.regressoEfetivoData || r.regressoData;
      const t = totaisDoRegisto(r, store.state.values);
      const diasLabel = r.valoresDia ? diasVezes(t.dias, r.valoresDia.oficial - r.valoresDia.ajudante) : '';
      return { r, dataRegresso, totalDelta: t.totalDelta, diasLabel };
    }).filter(x => x.totalDelta > 0);

    if (!linhas.length) {
      alert('Não há registos de oficiais com despesas entregues no período seleccionado.');
      return;
    }

    const grupos = {};
    for (const l of linhas) {
      const nomeKey = (l.r.nome || '').toUpperCase();
      const mesKey = getMonthKey(l.r.saidaData);
      const gKey = nomeKey + '|' + mesKey;
      if (!grupos[gKey]) {
        grupos[gKey] = { nome: l.r.nome, mesKey, linhas: [], total: 0 };
      }
      grupos[gKey].linhas.push(l);
      grupos[gKey].total += l.totalDelta;
    }

    const gruposOrdenados = Object.values(grupos).sort((a, b) => {
      if (a.mesKey !== b.mesKey) return b.mesKey.localeCompare(a.mesKey);
      return a.nome.localeCompare(b.nome, 'pt');
    });

    const secoes = gruposOrdenados.map(g => {
      g.linhas.sort((a, b) => a.r.saidaData.localeCompare(b.r.saidaData));
      const linhasHtml = g.linhas.map((l, i) => (
        '<tr>' +
          '<td class="idx">Viagem ' + (i + 1) + '</td>' +
          '<td>' + esc(fmtDate(l.r.saidaData)) + ' → ' + esc(fmtDate(l.dataRegresso)) +
            (l.diasLabel ? ' · ' + esc(l.diasLabel) : '') + '</td>' +
          '<td class="n">+ ' + esc(eur.format(l.totalDelta)) + '</td>' +
        '</tr>'
      )).join('');
      return (
        '<section class="grp">' +
          '<h2>' + esc(g.nome) + ' <span class="mes">— ' + esc(getMonthLabel(g.mesKey)) + '</span></h2>' +
          '<table>' +
            '<tbody>' + linhasHtml + '</tbody>' +
            '<tfoot><tr><td></td><td class="tot-lbl">Total</td><td class="n tot">+ ' + esc(eur.format(g.total)) + '</td></tr></tfoot>' +
          '</table>' +
        '</section>'
      );
    }).join('');

    const periodoLabel = (ui.filtroInicio || ui.filtroFim)
      ? (ui.filtroInicio ? fmtDate(ui.filtroInicio) : '…') + ' a ' + (ui.filtroFim ? fmtDate(ui.filtroFim) : '…')
      : 'todos os períodos';

    const html =
      '<!DOCTYPE html><html lang="pt-PT"><head><meta charset="utf-8">' +
      '<title>Adicional Oficial — ' + esc(periodoLabel) + '</title>' +
      '<style>' +
      '  @page { size: A4 portrait; margin: 14mm; }' +
      '  * { box-sizing: border-box; }' +
      '  body { font-family: "Segoe UI", system-ui, Arial, sans-serif; color: #17211f; margin: 0; }' +
      '  header { display:flex; justify-content:space-between; align-items:baseline; border-bottom: 2px solid #0f4c4a; padding-bottom: 6mm; margin-bottom: 6mm; }' +
      '  header h1 { margin:0; font-size: 18px; color:#0a3634; }' +
      '  header .meta { font-size: 10px; color:#4a5854; }' +
      '  .grp { margin-bottom: 6mm; page-break-inside: avoid; }' +
      '  .grp h2 { font-size: 12px; margin: 0 0 2mm; text-transform: uppercase; letter-spacing:.06em; color:#0a3634; }' +
      '  .grp h2 .mes { color:#4a5854; font-weight:500; text-transform: none; letter-spacing:0; }' +
      '  table { width:100%; border-collapse: collapse; font-size: 11px; }' +
      '  td { padding: 2mm 3mm; border-bottom: 1px solid #d8ddd6; }' +
      '  td.idx { width: 22mm; color:#8a958f; font-size: 10px; }' +
      '  td.n { text-align:right; font-family: "Consolas", monospace; font-variant-numeric: tabular-nums; white-space: nowrap; width: 26mm; font-weight:600; color: #b5622f; }' +
      '  tfoot td { border-bottom: none; border-top: 2px solid #17211f; padding-top: 2mm; font-weight:700; }' +
      '  tfoot td.tot-lbl { text-align:right; text-transform: uppercase; letter-spacing:.06em; font-size: 10px; }' +
      '  tfoot td.tot { color:#0a3634; }' +
      '  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }' +
      '</style></head><body>' +
      '<header><h1>Adicional Oficial (concluídos)</h1>' +
      '<div class="meta">' + esc(periodoLabel) + ' &middot; impresso em ' + esc(fmtDate(todayISO())) + '</div></header>' +
      secoes +
      '<script>window.onload = function() { setTimeout(function() { window.print(); }, 150); };<\/script>' +
      '</body></html>';

    const w = window.open('', '_blank');
    if (!w) { alert('Ativa os pop-ups para poder imprimir.'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  function imprimirTodosPendentes() {
    const pendentes = store.state.registos.filter(r => r.status === 'pendente');
    if (!pendentes.length) {
      alert('Não há cálculos pendentes para imprimir.');
      return;
    }
    // Sincroniza os inputs visíveis do tab Pendentes antes de mostrar a validação,
    // para que o modal reflita quem foi selecionado como "Entregue por" / "Recebido por".
    sincronizarCamposPendentesVisiveis();

    selecaoNome = '';
    selecaoModo = 'mini-todos';

    const ordenados = pendentes.slice().sort((a, b) => {
      const na = (a.nome || '').localeCompare(b.nome || '', 'pt');
      if (na !== 0) return na;
      return a.saidaData.localeCompare(b.saidaData);
    });

    const linhas = ordenados.map((r) => {
      const dataRegresso = r.regressoEfetivoData || r.regressoData;
      const total = valorFinal(r, store.state.values);
      return (
        '<label class="sel-row" data-elab="' + esc(r.elaboradoPor || '') + '">' +
          '<input type="checkbox" data-rid="' + r.id + '" checked>' +
          '<span class="sel-datas"><strong>' + esc(r.nome) + '</strong> — ' + esc(fmtDate(r.saidaData)) + ' → ' + esc(fmtDate(dataRegresso)) + '</span>' +
          '<span class="sel-estado">' + esc(r.entreguePor && r.entreguePor !== 'Pendente' ? r.entreguePor : '—') + '</span>' +
          '<span class="money">' + esc(eur.format(total)) + '</span>' +
        '</label>'
      );
    }).join('');

    $('#selecaoTitulo').textContent = 'Confirmar impressão de recibos';
    $('#selecaoBody').innerHTML =
      '<div class="sel-toolbar">' +
        '<button class="btn ghost small" data-role="sel-todas">Selecionar todos</button>' +
        '<button class="btn ghost small" data-role="sel-nenhuma">Limpar seleção</button>' +
        elabFiltroHtml(ordenados) +
      '</div>' +
      '<div class="sel-mes">Confirme quais recibos quer imprimir</div>' +
      linhas;

    atualizarContagemSelecao();
    $('#selecaoBody').scrollTop = 0;
    $('#selecaoOverlay').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  let selecaoNome = '';
  let selecaoModo = 'report'; // 'report' | 'mini-todos' | 'mini-multi'

  function abrirSelecaoMultiImpressao() {
    selecaoNome = '';
    selecaoModo = 'mini-multi';

    const viagens = store.state.registos
      .filter(r => r.status !== 'pendente' && overlapsFilter(r, ui.filtroInicio, ui.filtroFim))
      .slice()
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt') || b.saidaData.localeCompare(a.saidaData));

    if (!viagens.length) {
      alert('Não há registos para imprimir no período seleccionado.');
      return;
    }

    const grupos = {};
    for (const r of viagens) {
      const key = (r.nome || '').toUpperCase();
      (grupos[key] = grupos[key] || { nome: r.nome, viagens: [] }).viagens.push(r);
    }

    const gruposHtml = Object.values(grupos).map(g => {
      const linhas = g.viagens.map(r => {
        const dataRegresso = r.regressoEfetivoData || r.regressoData;
        const total = valorFinal(r, store.state.values);
        const estado = r.concluido ? 'Concluída' : (r.faturaEntregue ? 'Despesa entregue' : 'Por entregar');
        return (
          '<label class="sel-row" data-elab="' + esc(r.elaboradoPor || '') + '">' +
            '<input type="checkbox" data-rid="' + r.id + '">' +
            '<span class="sel-datas">' + esc(fmtDate(r.saidaData)) + ' — ' + esc(fmtDate(dataRegresso)) + '</span>' +
            '<span class="sel-estado">' + estado + '</span>' +
            '<span class="money">' + esc(eur.format(total)) + '</span>' +
          '</label>'
        );
      }).join('');
      return (
        '<details class="sel-grp" data-user="' + esc(g.nome.toUpperCase()) + '">' +
          '<summary><span class="sel-grp-nome">' + esc(g.nome) + '</span><span class="sel-grp-count">' + g.viagens.length + '</span></summary>' +
          '<div class="sel-grp-body">' +
            '<div class="sel-grp-toolbar">' +
              '<button type="button" class="btn ghost small" data-role="sel-grp-todas">Selecionar todas</button>' +
              '<button type="button" class="btn ghost small" data-role="sel-grp-nenhuma">Limpar</button>' +
            '</div>' +
            linhas +
          '</div>' +
        '</details>'
      );
    }).join('');

    $('#selecaoTitulo').textContent = 'Selecionar registos para imprimir';
    $('#selecaoBody').innerHTML =
      '<div class="sel-search"><input type="search" id="selecaoSearch" placeholder="Pesquisar por nome…" autocomplete="off"></div>' +
      '<div class="sel-toolbar">' +
        '<button type="button" class="btn ghost small" data-role="sel-todas">Selecionar todos</button>' +
        '<button type="button" class="btn ghost small" data-role="sel-nenhuma">Limpar seleção</button>' +
        elabFiltroHtml(viagens) +
      '</div>' +
      gruposHtml;

    atualizarContagemSelecao();
    $('#selecaoBody').scrollTop = 0;
    $('#selecaoOverlay').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function abrirSelecaoImpressao(nome, idsPreSelecionados) {
    selecaoNome = nome;
    selecaoModo = 'report';
    const preSel = new Set(idsPreSelecionados || []);

    const viagens = store.state.registos
      .filter(r => r.status !== 'pendente' && r.nome.toUpperCase() === String(nome).toUpperCase())
      .sort((a, b) => b.saidaData.localeCompare(a.saidaData));

    if (!viagens.length) {
      alert('Não há viagens para imprimir.');
      return;
    }

    const meses = {};
    for (const r of viagens) {
      const mKey = getMonthKey(r.saidaData);
      (meses[mKey] = meses[mKey] || []).push(r);
    }

    const corpo = Object.keys(meses).sort().reverse().map((mKey) => {
      const linhas = meses[mKey].map((r) => {
        const dataRegresso = r.regressoEfetivoData || r.regressoData;
        const total = valorFinal(r, store.state.values);
        const estado = r.concluido ? 'Concluída' : (r.faturaEntregue ? 'Despesa entregue' : 'Por entregar');
        return (
          '<label class="sel-row">' +
            '<input type="checkbox" data-rid="' + r.id + '"' + (preSel.has(r.id) ? ' checked' : '') + '>' +
            '<span class="sel-datas">' + esc(fmtDate(r.saidaData)) + ' — ' + esc(fmtDate(dataRegresso)) + '</span>' +
            '<span class="sel-estado">' + estado + '</span>' +
            '<span class="money">' + esc(eur.format(total)) + '</span>' +
          '</label>'
        );
      }).join('');
      return '<div class="sel-mes">' + esc(getMonthLabel(mKey)) + '</div>' + linhas;
    }).join('');

    $('#selecaoTitulo').textContent = nome;
    $('#selecaoBody').innerHTML =
      '<div class="sel-toolbar">' +
        '<button class="btn ghost small" data-role="sel-todas">Selecionar todas</button>' +
        '<button class="btn ghost small" data-role="sel-nenhuma">Limpar seleção</button>' +
      '</div>' + corpo;

    atualizarContagemSelecao();
    $('#selecaoBody').scrollTop = 0;
    $('#selecaoOverlay').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function fecharSelecaoImpressao() {
    const ov = $('#selecaoOverlay');
    if (!ov || ov.hidden) return;
    ov.hidden = true;
    $('#selecaoBody').innerHTML = '';
    document.body.style.overflow = '';
  }

  function idsSelecionados() {
    return $$('#selecaoBody input[type="checkbox"]:checked').map(cb => cb.dataset.rid);
  }

  function elabFiltroHtml(regs) {
    const nomes = [...new Set(regs.map(r => r.elaboradoPor).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt'));
    if (!nomes.length) return '';
    return '<select id="selecaoElab" aria-label="Filtrar por elaborado por">' +
      '<option value="">Elaborado por: todos</option>' +
      nomes.map(n => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('') +
    '</select>';
  }

  function aplicarFiltrosSelecao() {
    const elab = ($('#selecaoElab') || {}).value || '';
    const q = normalizeName(($('#selecaoSearch') || {}).value);
    $$('#selecaoBody .sel-row').forEach(row => {
      const oculto = !!elab && row.dataset.elab !== elab;
      row.hidden = oculto;
      if (oculto) row.querySelector('input').checked = false;
    });
    $$('#selecaoBody .sel-grp').forEach(grp => {
      const semNome = q && !normalizeName(grp.dataset.user).includes(q);
      grp.hidden = semNome || !grp.querySelector('.sel-row:not([hidden])');
    });
    atualizarContagemSelecao();
  }

  function cbsVisiveis(raiz) {
    return Array.from(raiz.querySelectorAll('.sel-row:not([hidden]) input[type="checkbox"]'));
  }

  function atualizarContagemSelecao() {
    const n = idsSelecionados().length;
    const total = $$('#selecaoBody .sel-row:not([hidden]) input[type="checkbox"]').length;
    $('#selecaoContagem').textContent = n + ' de ' + total + ' viagem(ns) selecionada(s)';
    $('#btnImprimirSelecao').disabled = (n === 0);
  }

  function wireSelecaoImpressao() {
    const ov = $('#selecaoOverlay');
    if (!ov || ov.dataset.wired) return;
    ov.dataset.wired = '1';

    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('#btnFecharSelecao') || e.target.closest('[data-role="fechar-selecao"]')) {
        fecharSelecaoImpressao();
        return;
      }
      if (e.target.closest('[data-role="sel-todas"]')) {
        cbsVisiveis($('#selecaoBody')).forEach(cb => { cb.checked = true; });
        atualizarContagemSelecao();
        return;
      }
      if (e.target.closest('[data-role="sel-nenhuma"]')) {
        $$('#selecaoBody input[type="checkbox"]').forEach(cb => { cb.checked = false; });
        atualizarContagemSelecao();
        return;
      }
      const grpTodas = e.target.closest('[data-role="sel-grp-todas"]');
      if (grpTodas) {
        const grp = grpTodas.closest('.sel-grp');
        if (grp) cbsVisiveis(grp).forEach(cb => { cb.checked = true; });
        atualizarContagemSelecao();
        return;
      }
      const grpNenhuma = e.target.closest('[data-role="sel-grp-nenhuma"]');
      if (grpNenhuma) {
        const grp = grpNenhuma.closest('.sel-grp');
        if (grp) grp.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = false; });
        atualizarContagemSelecao();
        return;
      }
      if (e.target.closest('#btnImprimirSelecao')) {
        const ids = idsSelecionados();
        if (!ids.length) return;
        fecharSelecaoImpressao();
        if (selecaoModo === 'mini-todos') {
          const regs = ids.map(id => store.findRegisto(id)).filter(Boolean);
          abrirImpressaoMiniRecibos(regs, 'Recibos Pendentes (' + regs.length + ')');
        } else if (selecaoModo === 'mini-multi') {
          const regs = ids.map(id => store.findRegisto(id)).filter(Boolean);
          abrirImpressaoMiniRecibos(regs, 'Recibos (' + regs.length + ')');
        } else {
          imprimirViagensSelecionadas(selecaoNome, ids);
        }
      }
    });

    ov.addEventListener('change', (e) => {
      if (e.target.id === 'selecaoElab') aplicarFiltrosSelecao();
      else if (e.target.matches('input[type="checkbox"]')) atualizarContagemSelecao();
    });

    ov.addEventListener('input', (e) => {
      if (e.target.id === 'selecaoSearch') aplicarFiltrosSelecao();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') fecharSelecaoImpressao();
    });
  }

  function imprimirViagensSelecionadas(nome, ids) {
    const lista = ids
      .map(id => store.findRegisto(id))
      .filter(Boolean)
      .sort((a, b) => a.saidaData.localeCompare(b.saidaData));

    if (!lista.length) {
      alert('Não há viagens para imprimir neste intervalo.');
      return;
    }

    const dataInicio = lista[0].saidaData;
    const dataFim = lista.reduce((max, r) => {
      const d = r.regressoEfetivoData || r.regressoData;
      return d > max ? d : max;
    }, lista[0].regressoEfetivoData || lista[0].regressoData);
    const periodoLabel = fmtDate(dataInicio) + ' a ' + fmtDate(dataFim);

    let somaBase = 0, somaDelta = 0, somaTotal = 0, somaEntregue = 0;
    const temOficial = lista.some(r => r.tipo === 'oficial');

    const linhas = lista.map((r) => {
      const dataRegresso = r.regressoEfetivoData || r.regressoData;
      const horaRegresso = r.regressoEfetivoHora || r.regressoHora;
      const plan = planoDoRegisto(r);
      const t = totaisDoPlano(r, plan, store.state.values);
      const totalGeralAjustado = valorFinal(r, store.state.values);
      const diasSub = r.valoresDia
        ? diasVezes(t.dias, r.valoresDia.ajudante)
        : plan.filter(d => d.meals.length).length + ' c/ ref.';
      const iniciais = datasIniciais(r, dataRegresso, horaRegresso);
      const diferenca = diferencaAjustada(totalGeralAjustado, r.totalOriginal, iniciais.alteradas);

      somaBase += t.totalBase;
      somaDelta += t.totalDelta;
      somaTotal += totalGeralAjustado;
      somaEntregue += r.totalOriginal;

      const estado = r.concluido ? 'Concluído' : (r.faturaEntregue ? 'Despesa entregue' : 'Por entregar');

      const detalhes = [];
      if (r.obra) detalhes.push('Obra: ' + esc(r.obra));
      if (r.ajudanteAssoc) detalhes.push('Ajudante: ' + esc(r.ajudanteAssoc));
      detalhes.push('Entregue por: ' + esc(r.entreguePor && r.entreguePor !== 'Pendente' ? r.entreguePor : '—'));
      detalhes.push('Dinheiro: ' + esc(r.dataEntregaDinheiro ? fmtDate(r.dataEntregaDinheiro) : '—'));
      if (r.faturaEntregueA) detalhes.push('Despesa entregue a: ' + esc(r.faturaEntregueA));
      detalhes.push('Adiantado: ' + esc(eur.format(r.totalOriginal)));
      detalhes.push((diferenca < 0 ? 'Devolveu: ' : 'A pagar: ') + esc(eur.format(Math.abs(diferenca))));
      if (temConta(r)) {
        detalhes.push('Total faturas: ' + esc(eur.format(totalFaturas(r))));
        detalhes.push('Sobra: ' + esc(eur.format(sobraDoRegisto(r, store.state.values))));
      } else {
        detalhes.push('Sobra: — (sem faturas)');
      }

      const colSpan = temOficial ? 6 : 5;

      return (
        '<tr class="linha">' +
          '<td>' + esc(fmtDate(r.saidaData)) + ' ' + esc(r.saidaHora || '') + '<br>' +
              '<span class="ate">até</span> ' + esc(fmtDate(dataRegresso)) + ' ' + esc(horaRegresso || '') + '</td>' +
          '<td class="c">' + plan.length + '<br><span class="ate">' + esc(diasSub) + '</span></td>' +
          '<td class="n">' + esc(eur.format(t.totalBase)) + '</td>' +
          (temOficial ? '<td class="n">' + esc(eur.format(t.totalDelta)) + '</td>' : '') +
          '<td class="n forte">' + esc(eur.format(totalGeralAjustado)) + '</td>' +
          '<td class="c">' + estado + '</td>' +
        '</tr>' +
        '<tr class="sub"><td colspan="' + colSpan + '">' + detalhes.join(' &nbsp;·&nbsp; ') +
          (r.observacoes ? '<div class="obs"><b>Obs.:</b> ' + esc(r.observacoes) + '</div>' : '') +
        '</td></tr>'
      );
    }).join('');

    const html =
      '<!DOCTYPE html><html lang="pt-PT"><head><meta charset="utf-8">' +
      '<title>' + esc(nome) + ' — ' + esc(periodoLabel) + '</title>' +
      '<style>' +
      '  @page { size: A4 portrait; margin: 12mm; }' +
      '  * { box-sizing: border-box; }' +
      '  body { font-family: "Segoe UI", system-ui, Arial, sans-serif; color: #17211f; margin: 0; font-size: 11px; }' +
      '  h1 { font-size: 16px; margin: 0; color: #0a3634; }' +
      '  .cab { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #b5622f; padding-bottom: 3mm; margin-bottom: 4mm; }' +
      '  .cab .mes { font-size: 12px; color: #4a5854; }' +
      '  .cab .meta { font-size: 10px; color: #8a958f; text-align: right; }' +
      '  table { width: 100%; border-collapse: collapse; }' +
      '  thead th { font-size: 9px; text-transform: uppercase; letter-spacing: .06em; color: #4a5854; text-align: left; border-bottom: 1px solid #17211f; padding: 2mm 1.5mm; }' +
      '  tr.linha td { padding: 2mm 1.5mm 1mm; vertical-align: top; border-top: 1px solid #d8ddd6; }' +
      '  tr.sub td { padding: 0 1.5mm 2mm; font-size: 9px; color: #4a5854; }' +
      '  tr.linha { page-break-inside: avoid; }' +
      '  .n { text-align: right; font-family: "Consolas", monospace; white-space: nowrap; }' +
      '  .c { text-align: center; }' +
      '  .forte { font-weight: 700; color: #0a3634; }' +
      '  .ate { color: #8a958f; font-size: 9px; }' +
      '  .obs { margin-top: 1mm; padding-left: 2mm; border-left: 2px solid #b5622f; white-space: pre-wrap; }' +
      '  tfoot td { border-top: 2px solid #17211f; padding: 2.5mm 1.5mm; font-weight: 700; font-size: 12px; }' +
      '  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }' +
      '</style></head><body>' +
      '<div class="cab">' +
        '<div><h1>' + esc(nome) + '</h1><div class="mes">' + esc(periodoLabel) + ' &middot; ' + lista.length + ' viagem(ns)</div></div>' +
        '<div class="meta">Impresso em ' + esc(fmtDate(todayISO())) + '</div>' +
      '</div>' +
      '<table>' +
        '<thead><tr>' +
          '<th>Período</th><th class="c">Dias</th><th class="n">Base</th>' +
          (temOficial ? '<th class="n">Adicional</th>' : '') +
          '<th class="n">Total</th><th class="c">Estado</th>' +
        '</tr></thead>' +
        '<tbody>' + linhas + '</tbody>' +
        '<tfoot><tr>' +
          '<td colspan="2">Total do período</td>' +
          '<td class="n">' + esc(eur.format(somaBase)) + '</td>' +
          (temOficial ? '<td class="n">' + esc(eur.format(somaDelta)) + '</td>' : '') +
          '<td class="n">' + esc(eur.format(somaTotal)) + '</td>' +
          '<td class="c" style="font-weight:400;font-size:9px;">Adiantado: ' + esc(eur.format(somaEntregue)) + '</td>' +
        '</tr></tfoot>' +
      '</table>' +
      '<script>window.onload = function() { setTimeout(function() { window.print(); }, 150); };<\/script>' +
      '</body></html>';

    const w = window.open('', '_blank');
    if (!w) {
      alert('Ativa os pop-ups para poder imprimir.');
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  /* ============================================================
   *  REGISTOS E AGRUPAMENTO MENSAL
   * ============================================================ */
  function overlapsFilter(r, fStart, fEnd) {
    if (!fStart && !fEnd) return true;
    const rStart = r.saidaData;
    const rEnd = r.regressoEfetivoData || r.regressoData;
    if (fStart && rEnd < fStart) return false;
    if (fEnd && rStart > fEnd) return false;
    return true;
  }

  function renderRegistos() {
    ui.viagensAbertas = new Set(
      Array.from(document.querySelectorAll('details.viagem[open]')).map(el => el.dataset.rid)
    );

    const abertos = new Set(
      Array.from(document.querySelectorAll('details.user-group[open]'))
        .map(el => el.dataset.user)
    );

    // Valor de fatura escrito e ainda não adicionado: sobrevive ao re-render (senão perdia-se em silêncio
    // e o «Terminar Processo» deixava de o apanhar).
    const faturasPorAdicionar = Array.from(document.querySelectorAll('.rec[data-rid] [data-role="novaFatura"]'))
      .filter((inp) => inp.value.trim())
      .map((inp) => [inp.closest('.rec[data-rid]').dataset.rid, inp.value]);

    if(ui.fecharGrupoNome) {
      abertos.delete(ui.fecharGrupoNome.toUpperCase());
      ui.fecharGrupoNome = null;
    }

    const filtrados = store.state.registos.filter(r =>
      r.status !== 'pendente' &&
      overlapsFilter(r, ui.filtroInicio, ui.filtroFim) &&
      (ui.filtroTipo === 'todos' || r.tipo === ui.filtroTipo)
    );

    const ativos = filtrados.filter((r) => !r.concluido);
    const naoAtivos = filtrados.filter((r) => r.concluido);

    const sectHd = (variant, titulo, count) =>
      '<div class="sect ' + variant + '">' +
        '<span class="title">' + titulo + '</span>' +
        '<span class="count">· ' + count + '</span>' +
        '<span class="rule"></span>' +
      '</div>';

    const ativosHtml = ativos.length
      ? renderGroupedList(ativos, abertos)
      : '<div class="empty">Ainda não há registos ativos.</div>';
    $('#registosAtivos').innerHTML = sectHd('owed', 'Despesas por Entregar', ativos.length) + ativosHtml;

    if (naoAtivos.length) {
      $('#registosNaoAtivos').innerHTML =
        sectHd('done', 'Despesas Entregues', naoAtivos.length) +
        renderGroupedList(naoAtivos, abertos);
    } else {
      $('#registosNaoAtivos').innerHTML = '';
    }

    for (const [rid, valor] of faturasPorAdicionar) {
      const inp = document.querySelector('.rec[data-rid="' + rid + '"] [data-role="novaFatura"]');
      if (inp) inp.value = valor;
    }

    wireRegistos();
  }

  function renderGroupedList(list, abertos = new Set()) {
    for (const r of list) {
      r.totalGeral = valorFinal(r, store.state.values);
    }

    const userGroups = {};
    for (const r of list) {
      const uKey = r.nome.toUpperCase();
      if (!userGroups[uKey]) userGroups[uKey] = { nome: r.nome, registos: [] };
      userGroups[uKey].registos.push(r);
    }

    return Object.values(userGroups)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
      .map((g) => {
        const sumTotal = g.registos.reduce((acc, curr) => acc + curr.totalGeral, 0);
        const isOpen = abertos.has(g.nome.toUpperCase()) ? ' open' : '';

        const primeiroRegisto = g.registos[0];
        const tagClass = primeiroRegisto.tipo === 'oficial' ? 'ofic' : 'ajud';
        const tagText = primeiroRegisto.tipo === 'oficial' ? 'Oficial' : 'Ajudante';

        const monthGroups = {};
        for (const r of g.registos) {
          const mKey = getMonthKey(r.saidaData);
          if (!monthGroups[mKey]) monthGroups[mKey] = [];
          monthGroups[mKey].push(r);
        }

        const monthsHtml = Object.keys(monthGroups)
          .sort((a, b) => b.localeCompare(a))
          .map((mKey) => {
            const mList = monthGroups[mKey];
            let mBase = 0, mDelta = 0, totalComArredondamento = 0, mSobras = 0, comConta = false;
            for (const r of mList) {
              const t = totaisDoRegisto(r, store.state.values);
              mBase += t.totalBase;
              mDelta += t.totalDelta;
              totalComArredondamento += valorFinal(r, store.state.values);
              if (temConta(r)) {
                mSobras += sobraDoRegisto(r, store.state.values);
                comConta = true;
              }
            }
            const cards = mList.map(recCard).join('');
            const deltaBadge = mDelta > 0 ? ' | <span style="color: var(--copper); font-weight: 700;">Extra Oficial: +' + eur.format(mDelta) + '</span>' : '';
            const sobrasTxt = comConta ? ' | Sobras: ' + eur.format(aCentimos(mSobras)) : '';

            return (
              '<details class="month-group" open>' +
                '<summary class="month-summary">' +
                  '<span>' + esc(getMonthLabel(mKey)) + '</span>' +
                  '<span class="month-right">' +
                    '<span class="money">Base: ' + eur.format(mBase) + deltaBadge + ' | Total: ' + eur.format(totalComArredondamento) + sobrasTxt + '</span>' +
                    '<button class="btn ghost small btn-print-mes" data-role="imprimir-mes"' +
                      ' data-nome="' + esc(g.nome) + '"' +
                      ' data-rids="' + mList.map(x => x.id).join(',') + '"' +
                      ' title="Escolher viagens para imprimir">🖨️</button>' +
                  '</span>' +
                '</summary>' +
                '<div class="month-content">' + cards + '</div>' +
              '</details>'
            );
          }).join('');

        return (
          '<details class="user-group" data-user="' + esc(g.nome.toUpperCase()) + '"' + isOpen + '>' +
            '<summary class="user-summary">' +
              '<div class="user-title">' +
                '<span>' + esc(g.nome) + '</span>' +
                '<span class="tag ' + tagClass + '">' + tagText + '</span>' +
              '</div>' +
              '<div class="user-stats">' +
                '<span class="user-total money">' + eur.format(sumTotal) + '</span>' +
                '<span class="chevron">▼</span>' +
              '</div>' +
            '</summary>' +
            '<div class="user-content">' + monthsHtml + '</div>' +
          '</details>'
        );
      }).join('');
  }

  function recCard(r) {
    const dataRegressoAtual = r.regressoEfetivoData || r.regressoData;
    const horaRegressoAtual = r.regressoEfetivoHora || r.regressoHora;

    const totalsEfetivos = totaisDoRegisto(r, store.state.values);

    const ajuste = Number(r.ajuste) || 0;
    r.totalGeral = valorFinal(r, store.state.values);
    const iniciais = datasIniciais(r, dataRegressoAtual, horaRegressoAtual);
    const diferenca = diferencaAjustada(r.totalGeral, r.totalOriginal, iniciais.alteradas);
    r.valorAjuste = diferenca;

    const arrEfetivo = totalsEfetivos.arredondamento; // só nas viagens antigas (regra das refeições)

    const adicionalOficialRef = (r.tipo === 'oficial' && totalsEfetivos.totalDelta > 0)
      ? '<span class="adic-oficial-ref">+ ' + eur.format(totalsEfetivos.totalDelta) + ' Adic. Oficial</span>'
      : '';
    const sobraHtml = temConta(r)
      ? '<span class="money">Sobra: ' + eur.format(sobraDoRegisto(r, store.state.values)) + '</span>'
      : '';

    if (r.concluido) {
      return (
        '<div class="rec concluido" data-rid="' + r.id + '" data-role="ver-detalhes" title="Ver detalhes da viagem" style="padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: var(--sp-2);">' +
          '<div>' +
            '<div style="font-size: 14px; font-weight: 600; color: var(--ink);">' +
              esc(fmtDate(r.saidaData)) + ' — ' + esc(fmtDate(dataRegressoAtual)) +
            '</div>' +
            '<div class="ver-detalhe-hint">Ver detalhes</div>' +
          '</div>' +
          '<div style="display: flex; align-items: center; gap: var(--sp-4);">' +
            '<span class="money" style="font-size: 15px; font-weight: 700; color: var(--petrol-deep);">' + eur.format(r.totalGeral) + '</span>' +
            adicionalOficialRef +
            sobraHtml +
            '<button class="btn danger small" data-role="apagar-registo">Apagar</button>' +
          '</div>' +
        '</div>'
      );
    }

    let labelAjuste = "Valor Adicional a Pagar:";
    let valorAjusteClass = "";

    if (diferenca < 0) {
      labelAjuste = "Valor a Receber de Volta (Devolução):";
      valorAjusteClass = "devolver";
    }

    const valorFinalDisplay = eur.format(r.totalGeral) + adicionalOficialRef;

    // O ajuste manual já não existe: só as viagens antigas que o tinham guardado o mostram (só leitura).
    const ajusteManualRow = ajuste !== 0
      ? '<div class="adjust-row"><span>Ajuste manual:</span><span class="money">' + (ajuste > 0 ? '+ ' : '- ') + eur.format(Math.abs(ajuste)) + '</span></div>'
      : '';
    const diasBase = r.valoresDia ? ' · ' + diasVezes(totalsEfetivos.dias, r.valoresDia.ajudante) : '';
    const diasOficial = r.valoresDia ? ' · ' + diasVezes(totalsEfetivos.dias, r.valoresDia.oficial - r.valoresDia.ajudante) : '';

    const adjustHtml =
      '<div class="adjust-metrics">' +
        '<div class="adjust-row"><span>Valor Base (Ajudante)' + diasBase + ':</span><span class="money">' + eur.format(totalsEfetivos.totalBase) + '</span></div>' +
        (r.tipo === 'oficial'
          ? '<div class="adjust-row" style="color: var(--copper); font-weight: 600;"><span>Adicional Oficial (referência)' + diasOficial + ':</span><span class="money">+ ' + eur.format(totalsEfetivos.totalDelta) + '</span></div>'
          : ''
        ) +
        (arrEfetivo
          ? '<div class="adjust-row"><span>Valor do Arredondamento (' + arrEfetivo.original + '€ → ' + arrEfetivo.arredondado + '€):</span><span class="money">' + (arrEfetivo.diff > 0 ? '+' : '') + arrEfetivo.diff + '€</span></div>'
          : ''
        ) +
        ajusteManualRow +
        '<div class="adjust-row"><span>Valor Entregue (Adiantado):</span><span class="money">' + eur.format(r.totalOriginal) + '</span></div>' +
        '<div class="adjust-row"><span>' + labelAjuste + '</span><span class="money ' + valorAjusteClass + '">' + eur.format(Math.abs(diferenca)) + '</span></div>' +
        '<div class="adjust-row highlight"><span>Valor Final Ajustado:</span><span class="money">' + valorFinalDisplay + '</span></div>' +
      '</div>';

    const btnDinheiroEntregue = (r.status === 'pendente')
      ? '<button class="btn success small" data-role="dinheiro-entregue">Dinheiro Entregue</button>'
      : '';

    const btnTerminar = (r.faturaEntregue && !r.concluido && r.status !== 'pendente')
      ? '<button class="btn success small" data-role="terminar-processo">Terminar Processo</button>'
      : '';

    let inputColaborador = '';
    if (r.tipo === 'oficial') {
      const oficiaisOrdenados = store.state.oficiais.slice().sort((a, b) => a.localeCompare(b, 'pt'));
      const options = oficiaisOrdenados.map(n =>
        '<option value="' + esc(n) + '"' + (n.toUpperCase() === r.nome.toUpperCase() ? ' selected' : '') + '>' + esc(n) + '</option>'
      ).join('');
      inputColaborador = '<select data-role="inputNovoColaborador">' + options + '</select>';
    } else {
      inputColaborador = '<input type="text" data-role="inputNovoColaborador" value="' + esc(r.nome) + '" placeholder="Escreva o novo nome">';
    }

    const pendenteHeaderHtml = (r.status === 'pendente') ? (
      '<div style="padding: 10px 16px; background: var(--surface-2); border-bottom: 1px solid var(--line); font-weight: 700; font-size: 15px; display: flex; justify-content: space-between; align-items: center;">' +
        '<span>' + esc(r.nome) + ' <span class="tag ' + (r.tipo === 'oficial' ? 'ofic' : 'ajud') + '">' + (r.tipo === 'oficial' ? 'Oficial' : 'Ajudante') + '</span></span>' +
        '<span class="money" style="color: var(--copper); font-size: 12px; font-weight: 700; letter-spacing: 0.05em;">PENDENTE</span>' +
      '</div>'
    ) : '';

    const entreguePorOptions = ['Carla', 'Esmeralda', 'Inês', 'Rodrigo'];
    const currentEntregue = (r.entreguePor && r.entreguePor !== 'Pendente') ? r.entreguePor : 'Inês';

    const entreguePorHtml = (r.status === 'pendente') ? (
      '<select data-role="entreguePorSelectPendente">' +
        entreguePorOptions.map(opt =>
          '<option value="' + opt + '"' + (opt === currentEntregue ? ' selected' : '') + '>' + opt + '</option>'
        ).join('') +
      '</select>'
    ) : (
      '<span class="readonly-info">' + esc(r.entreguePor || '—') + '</span>'
    );

    const dataEntregaDinheiroHtml = (r.status === 'pendente') ? (
      '<input type="date" data-role="dataEntregaDinheiroPendente" value="' + esc(r.dataEntregaDinheiro || '') + '">'
    ) : (
      '<span class="readonly-info">' + esc(r.dataEntregaDinheiro ? fmtDate(r.dataEntregaDinheiro) : '—') + '</span>'
    );

    const recebidoPorHtml = (r.status === 'pendente') ? (
      '<input type="text" data-role="recebidoPorPendente" value="' + esc(r.recebidoPor || r.nome) + '">'
    ) : (
      '<span class="readonly-info">' + esc(r.recebidoPor || r.nome || '—') + '</span>'
    );

    const despesaEntregueCheckboxHtml = (r.status === 'pendente') ? '' : (
      '<label class="checkbox-field" style="margin:0;">' +
        '<input type="checkbox" class="check" data-role="faturaEntregue"' + (r.faturaEntregue ? ' checked' : '') + '>' +
        '<span>Despesa Entregue</span>' +
      '</label>'
    );

    const recHtml = (
      '<div class="rec" data-rid="' + r.id + '">' +
        pendenteHeaderHtml +
        (subMeta(r.obra, r.ajudanteAssoc, r.elaboradoPor) ? '<div class="rec-sub">' + subMeta(r.obra, r.ajudanteAssoc, r.elaboradoPor) + '</div>' : '') +

        '<div class="rec-body">' +
          '<div class="edit-colaborador-box" data-role="boxEditColaborador">' +
            '<label>Alterar ' + (r.tipo === 'oficial' ? 'Oficial' : 'Ajudante') + '</label>' +
            '<div style="display:flex; gap:var(--sp-2); margin-top:4px;">' +
              inputColaborador +
              '<button class="btn accent small" data-role="confirmar-troca-colaborador">Confirmar</button>' +
              '<button class="btn ghost small" data-role="cancelar-troca-colaborador">Cancelar</button>' +
            '</div>' +
          '</div>' +

          '<div class="adjust-box" style="margin-top:0;">' +
            '<h4>Período de Viagem</h4>' +
            '<label class="checkbox-field" style="margin-bottom:var(--sp-3);">' +
              '<input type="checkbox" class="check" data-role="incFimSemana"' + (r.incFimSemana ? ' checked' : '') + '>' +
              '<span>Incluir fins de semana</span>' +
            '</label>' +
            '<div class="grid-2">' +
              '<div>' +
                '<label>Data de Partida</label>' +
                '<input type="date" data-role="saidaData" value="' + esc(r.saidaData) + '">' +
              '</div>' +
              '<div>' +
                '<label>Data de Regresso Efetiva</label>' +
                '<input type="date" data-role="regressoEfetivoData" value="' + esc(r.regressoEfetivoData || r.regressoData) + '">' +
              '</div>' +
            '</div>' +
            '<div style="margin-top: var(--sp-3); display: flex; justify-content: flex-end;">' +
              '<button type="button" class="btn accent small" data-role="guardar-alteracoes-data">Guardar Alterações</button>' +
            '</div>' +
            adjustHtml +
          '</div>' +

          '<div class="despesa-entregue-box">' +
            '<div class="grid-3">' +
              '<div>' +
                '<label>Entregue Por</label>' +
                entreguePorHtml +
              '</div>' +
              '<div>' +
                '<label>Recebido Por</label>' +
                recebidoPorHtml +
              '</div>' +
              '<div>' +
                '<label>Data Entrega Dinheiro</label>' +
                dataEntregaDinheiroHtml +
              '</div>' +
            '</div>' +

            '<div style="margin-top: var(--sp-3);">' +
              '<label>Observações</label>' +
              '<textarea data-role="observacoes" rows="2" placeholder="Notas sobre esta viagem">' + esc(r.observacoes || '') + '</textarea>' +
            '</div>' +

            (despesaEntregueCheckboxHtml ? (
              '<div style="margin-top: var(--sp-3);">' + despesaEntregueCheckboxHtml + '</div>'
            ) : '') +

            (r.status !== 'pendente' ? (
              '<div class="fatura-box' + (r.faturaEntregue ? ' visible' : '') + '">' +
                '<div class="grid-2">' +
                  '<div>' +
                    '<label>Despesa Entregue A</label>' +
                    '<input type="text" data-role="faturaEntregueA" value="' + esc(r.faturaEntregueA) + '" placeholder="A quem foi entregue">' +
                  '</div>' +
                  '<div>' +
                    '<label>Data de Entrega da Despesa</label>' +
                    '<input type="date" data-role="dataEntregaFatura" value="' + esc(r.dataEntregaFatura) + '">' +
                  '</div>' +
                '</div>' +
                '<div class="adjust-metrics">' +
                  '<label>Faturas</label>' +
                  Object.values(r.faturas || {}).map((v, i) => (
                    '<div class="adjust-row"><span class="money">' + eur.format(v) + '</span>' +
                    '<button type="button" class="btn ghost small" data-role="remover-fatura" data-idx="' + i + '">Remover</button></div>'
                  )).join('') +
                  '<div style="display:flex; gap:var(--sp-2);">' +
                    '<input type="text" inputmode="decimal" autocomplete="off" data-role="novaFatura" placeholder="Valor da fatura (€), ex.: 12,50">' +
                    '<button type="button" class="btn accent small" data-role="adicionar-fatura">Adicionar</button>' +
                  '</div>' +
                  '<div class="adjust-row"><span>Total faturas:</span><span class="money">' + eur.format(totalFaturas(r)) + '</span></div>' +
                  '<div class="adjust-row highlight"><span>Sobra:</span><span class="money">' + (temConta(r) ? eur.format(sobraDoRegisto(r, store.state.values)) : '— (sem faturas)') + '</span></div>' +
                '</div>' +
              '</div>'
            ) : '') +
          '</div>' +
        '</div>' +

        '<div class="rec-foot">' +
          '<div style="display:flex; gap:var(--sp-2); align-items:center; flex-wrap:wrap;">' +
            '<button class="btn ghost small" data-role="abrir-editar-colaborador">Editar colaborador</button>' +
            btnDinheiroEntregue +
            btnTerminar +
          '</div>' +
          '<button class="btn danger small" data-role="apagar-registo">Apagar registo</button>' +
        '</div>' +
      '</div>'
    );

    if (r.status === 'pendente') return recHtml;

    const isOpen = ui.viagensAbertas.has(r.id) ? ' open' : '';
    const avisoAjuste = (Math.abs(diferenca) >= 0.005)
      ? '<span class="viagem-flag' + (diferenca < 0 ? ' devolver' : '') + '">' +
          (diferenca < 0 ? 'Devolver ' : 'A pagar ') + eur.format(Math.abs(diferenca)) +
        '</span>'
      : '';

    const obsPreview = (r.observacoes && r.observacoes.trim())
      ? '<div class="viagem-obs" title="' + esc(r.observacoes) + '">📝 ' + esc(r.observacoes) + '</div>'
      : '';

    return (
      '<details class="viagem" data-rid="' + r.id + '"' + isOpen + '>' +
        '<summary class="viagem-summary">' +
          '<span class="viagem-datas">' + esc(fmtDate(r.saidaData)) + ' — ' + esc(fmtDate(dataRegressoAtual)) + obsPreview + '</span>' +
          '<span class="viagem-vals">' +
            avisoAjuste +
            '<span class="money viagem-total">' + valorFinalDisplay + '</span>' +
            '<span class="viagem-chevron">▼</span>' +
          '</span>' +
        '</summary>' +
        recHtml +
      '</details>'
    );
  }

  /* ============================================================
   *  DETALHE DE VIAGEM CONCLUÍDA (APENAS LEITURA)
   * ============================================================ */
  function detRow(k, v, cls) {
    return '<div class="det-row' + (cls ? ' ' + cls : '') + '">' +
             '<span class="k">' + k + '</span>' +
             '<span class="v">' + v + '</span>' +
           '</div>';
  }

  function detalheViagemHtml(r) {
    const dataRegresso = r.regressoEfetivoData || r.regressoData;
    const horaRegresso = r.regressoEfetivoHora || r.regressoHora;

    const plan = planoDoRegisto(r);
    const totals = totaisDoPlano(r, plan, store.state.values);
    const ajusteDet = Number(r.ajuste) || 0;
    const totalGeralAjustadoDet = valorFinal(r, store.state.values);
    const arr = totals.arredondamento; // só nas viagens antigas (regra das refeições)
    const hora = (h) => h ? ' &middot; ' + esc(h) : '';

    const iniciais = datasIniciais(r, dataRegresso, horaRegresso);
    const diferenca = diferencaAjustada(totalGeralAjustadoDet, r.totalOriginal, iniciais.alteradas);

    /* --- Período --- */
    const periodoHtml =
      '<div class="det-block">' +
        '<h4>Período da viagem</h4>' +
        detRow('Partida', esc(fmtDate(r.saidaData)) + hora(r.saidaHora)) +
        detRow('Regresso efetivo', esc(fmtDate(dataRegresso)) + hora(horaRegresso)) +
        (iniciais.alteradas
          ? detRow('Previsto inicialmente',
              esc(fmtDate(iniciais.saida)) + ' ' + esc(iniciais.horaSaida || '') + ' → ' +
              esc(fmtDate(iniciais.regresso)) + ' ' + esc(iniciais.horaRegresso || ''))
          : '') +
        detRow('Fins de semana incluídos', r.incFimSemana ? 'Sim' : 'Não') +
      '</div>';

    /* --- Dias (regra por dia) ou refeições por dia (viagens antigas) --- */
    const dayRows = plan.map((day) => {
      const chips = r.valoresDia ? chipDia(day) : MEALS.map((m) => (
        '<span class="chip' + (day.meals.includes(m.key) ? ' on' : '') + '">' + m.label + '</span>'
      )).join('');
      const none = !r.valoresDia && day.meals.length === 0
        ? '<span class="chip none">' + (day.isWeekend ? 'fim de semana' : 'sem refeições') + '</span>'
        : '';
      return (
        '<div class="day-row' + (day.isWeekend ? ' weekend' : '') + '">' +
          '<div class="day-label">' +
            '<span class="day-date">' + esc(fmtDate(day.date)) + '</span>' +
            '<span class="day-kind">' + KIND_LABEL[day.kind] + '</span>' +
          '</div>' +
          '<div class="meals">' + chips + none + '</div>' +
        '</div>'
      );
    }).join('');

    const refeicoesHtml =
      '<div class="det-block">' +
        '<h4>' + (r.valoresDia ? 'Dias' : 'Refeições por dia') + '</h4>' +
        (dayRows ? '<div class="breakdown">' + dayRows + '</div>' : '<div class="empty">Sem dias a apresentar.</div>') +
      '</div>';

    /* --- Valores --- */
    const labelDiferenca = diferenca < 0 ? 'Valor devolvido' : 'Valor adicional pago';
    const valoresHtml =
      '<div class="det-block">' +
        '<h4>Valores</h4>' +
        detRow('Valor base (Ajudante)' + (r.valoresDia ? ' · ' + diasVezes(totals.dias, r.valoresDia.ajudante) : ''),
          '<span class="money">' + eur.format(totals.totalBase) + '</span>') +
        (r.tipo === 'oficial'
          ? detRow('Adicional Oficial (referência)' + (r.valoresDia ? ' · ' + diasVezes(totals.dias, r.valoresDia.oficial - r.valoresDia.ajudante) : ''),
              '<span class="money" style="color:var(--copper)">+ ' + eur.format(totals.totalDelta) + '</span>')
          : '') +
        (arr
          ? detRow('Arredondamento (' + arr.original + '€ → ' + arr.arredondado + '€)', '<span class="money">' + (arr.diff > 0 ? '+' : '') + arr.diff + '€</span>')
          : '') +
        (ajusteDet !== 0
          ? detRow('Ajuste manual', '<span class="money">' + (ajusteDet > 0 ? '+ ' : '- ') + eur.format(Math.abs(ajusteDet)) + '</span>')
          : '') +
        detRow('Valor entregue (adiantado)', '<span class="money">' + eur.format(r.totalOriginal) + '</span>') +
        detRow(labelDiferenca, '<span class="money' + (diferenca < 0 ? ' devolver' : '') + '">' + eur.format(Math.abs(diferenca)) + '</span>') +
        detRow('Valor final', '<span class="money">' + eur.format(totalGeralAjustadoDet) + '</span>', 'total') +
        detRow('Faturas', Object.values(r.faturas || {}).map((v) => '<span class="money">' + eur.format(v) + '</span>').join(' + ') || '—') +
        detRow('Total faturas', '<span class="money">' + eur.format(totalFaturas(r)) + '</span>') +
        detRow('Sobra', temConta(r) ? '<span class="money">' + eur.format(sobraDoRegisto(r, store.state.values)) + '</span>' : '— (sem faturas)') +
      '</div>';

    /* --- Entrega / conclusão --- */
    const entregaHtml =
      '<div class="det-block">' +
        '<h4>Entrega &amp; conclusão</h4>' +
        detRow('Entregue por', esc(r.entreguePor && r.entreguePor !== 'Pendente' ? r.entreguePor : '—')) +
        detRow('Elaborado por', esc(r.elaboradoPor || '—')) +
        detRow('Recebido por', esc(r.recebidoPor || r.nome || '—')) +
        detRow('Data entrega dinheiro', esc(r.dataEntregaDinheiro ? fmtDate(r.dataEntregaDinheiro) : '—')) +
        detRow('Despesa entregue a', esc(r.faturaEntregueA || '—')) +
        detRow('Data entrega da despesa', esc(r.dataEntregaFatura ? fmtDate(r.dataEntregaFatura) : '—')) +
        detRow('Data de conclusão', esc(r.dataConclusao ? fmtDate(r.dataConclusao) : '—')) +
      '</div>';

    const obsHtml = r.observacoes
      ? '<div class="det-block"><h4>Observações</h4><div class="det-obs">' + esc(r.observacoes) + '</div></div>'
      : '';

    return periodoHtml + refeicoesHtml + valoresHtml + entregaHtml + obsHtml;
  }

  function abrirDetalheViagem(id) {
    const r = store.findRegisto(id);
    if (!r) return;

    const tagClass = r.tipo === 'oficial' ? 'ofic' : 'ajud';
    const tagText = r.tipo === 'oficial' ? 'Oficial' : 'Ajudante';

    $('#detalheTitulo').innerHTML =
      esc(r.nome) + ' <span class="tag ' + tagClass + '">' + tagText + '</span>';

    const subBits = [];
    if (r.obra) subBits.push('Obra: ' + esc(r.obra));
    if (r.ajudanteAssoc) subBits.push('Ajudante: ' + esc(r.ajudanteAssoc));
    subBits.push(esc(fmtDate(r.saidaData)) + ' — ' + esc(fmtDate(r.regressoEfetivoData || r.regressoData)));
    $('#detalheSub').innerHTML = subBits.join(' &middot; ');

    $('#detalheBody').innerHTML = detalheViagemHtml(r);
    $('#detalheBody').scrollTop = 0;
    $('#detalheOverlay').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function fecharDetalheViagem() {
    const ov = $('#detalheOverlay');
    if (!ov || ov.hidden) return;
    ov.hidden = true;
    $('#detalheBody').innerHTML = '';
    document.body.style.overflow = '';
  }

  function wireDetalheViagem() {
    const ov = $('#detalheOverlay');
    if (!ov || ov.dataset.wired) return;
    ov.dataset.wired = '1';

    ov.addEventListener('click', (e) => {
      if (e.target === ov ||
          e.target.closest('#btnFecharDetalhe') ||
          e.target.closest('[data-role="fechar-detalhe"]')) {
        fecharDetalheViagem();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') fecharDetalheViagem();
    });
  }

  function wireRegistos() {
    wireDetalheViagem();
    wireSelecaoImpressao();
    const mainContainer = $('main');
    if (mainContainer.dataset.wired) return;
    mainContainer.dataset.wired = '1';

    $('#filtroTipoToggle').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-filtro-tipo]');
      if (!btn) return;
      ui.filtroTipo = btn.dataset.filtroTipo;
      $$('#filtroTipoToggle button').forEach((b) => b.classList.toggle('active', b === btn));
      renderRegistos();
    });

    $('#btnAplicarFiltro').addEventListener('click', () => {
      ui.filtroInicio = $('#filtroDataInicio').value;
      ui.filtroFim = $('#filtroDataFim').value;
      renderRegistos();
    });
    $('#btnLimparFiltro').addEventListener('click', () => {
      $('#filtroDataInicio').value = '';
      $('#filtroDataFim').value = '';
      ui.filtroInicio = '';
      ui.filtroFim = '';
      ui.filtroTipo = 'todos';
      $$('#filtroTipoToggle button').forEach((b) => b.classList.toggle('active', b.dataset.filtroTipo === 'todos'));
      renderRegistos();
    });

    $('#btnImprimirAdicionalOficial').addEventListener('click', imprimirAdicionalOficial);
    $('#btnSelecionarImprimir').addEventListener('click', abrirSelecaoMultiImpressao);

    mainContainer.addEventListener('change', (e) => {
      if (e.target.dataset.role === 'inputNovoColaborador') return;

      const rec = e.target.closest('.rec[data-rid]');
      if (!rec) return;
      const registo = store.findRegisto(rec.dataset.rid);
      if (!registo) return;

      const role = e.target.dataset.role;

      // novaFatura: re-renderizar aqui apagava o valor antes do clique em «Adicionar».
      if (role === 'saidaData' || role === 'regressoEfetivoData' || role === 'incFimSemana' || role === 'novaFatura') {
        return;
      }

      if (role === 'entreguePorSelectPendente') registo.entreguePor = e.target.value;
      else if (role === 'dataEntregaDinheiroPendente') registo.dataEntregaDinheiro = e.target.value;
      else if (role === 'recebidoPorPendente') registo.recebidoPor = e.target.value;
      else if (role === 'observacoes') registo.observacoes = e.target.value;
      else if (role === 'faturaEntregue') registo.faturaEntregue = e.target.checked;
      else if (role === 'faturaEntregueA') registo.faturaEntregueA = e.target.value;
      else if (role === 'dataEntregaFatura') registo.dataEntregaFatura = e.target.value;

      store.save();
      if (registo.status === 'pendente') renderPendentes();
      else renderRegistos();
    });

    // Faturas: lista densa de valores (cêntimos, > 0); o Firebase pode devolvê-la como objeto.
    function adicionarFatura(rec) {
      const registo = store.findRegisto(rec.dataset.rid);
      const input = rec.querySelector('[data-role="novaFatura"]');
      if (!registo || !input) return;
      const valor = lerEuros(input.value);
      if (valor === null) {
        alert('Valor da fatura inválido. Escreva um valor maior que zero, por exemplo 12,50.');
        input.focus();
        return;
      }
      registo.faturas = Object.values(registo.faturas || {}).concat(valor);
      input.value = ''; // já adicionado: o renderRegistos não o deve repor
      store.save();
      renderRegistos();
    }

    mainContainer.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.dataset.role !== 'novaFatura') return;
      const rec = e.target.closest('.rec[data-rid]');
      if (rec) { e.preventDefault(); adicionarFatura(rec); }
    });

    mainContainer.addEventListener('click', (e) => {
      if (e.target.closest('#btnImprimirTodosPendentes')) {
        imprimirTodosPendentes();
        return;
      }

      const imprimirMes = e.target.closest('button[data-role="imprimir-mes"]');
      if (imprimirMes) {
        e.preventDefault();
        e.stopPropagation();
        const ids = (imprimirMes.dataset.rids || '').split(',').filter(Boolean);
        abrirSelecaoImpressao(imprimirMes.dataset.nome, ids);
        return;
      }

      const rec = e.target.closest('.rec[data-rid]');

      if (rec && e.target.closest('button[data-role="adicionar-fatura"]')) {
        adicionarFatura(rec);
        return;
      }

      const remover = e.target.closest('button[data-role="remover-fatura"]');
      if (remover && rec) {
        const registo = store.findRegisto(rec.dataset.rid);
        if (registo) {
          const lista = Object.values(registo.faturas || {});
          lista.splice(Number(remover.dataset.idx), 1);
          registo.faturas = lista;
          store.save();
          renderRegistos();
        }
        return;
      }

      const apagar = e.target.closest('button[data-role="apagar-registo"]');
      if (apagar) {
        if (!rec) return;
        if (confirm('Apagar este registo? Esta ação não pode ser anulada.')) {
          store.removeRegisto(rec.dataset.rid);
          renderPendentes();
          renderRegistos();
        }
        return;
      }

      const verDetalhes = e.target.closest('[data-role="ver-detalhes"]');
      if (verDetalhes && !e.target.closest('button')) {
        abrirDetalheViagem(verDetalhes.dataset.rid);
        return;
      }

      const guardarDatas = e.target.closest('button[data-role="guardar-alteracoes-data"]');
      if (guardarDatas) {
        if (!rec) return;
        const registo = store.findRegisto(rec.dataset.rid);
        if (registo) {
          // Só datas: as viagens antigas mantêm as horas que já tinham guardadas.
          const sData = rec.querySelector('[data-role="saidaData"]');
          const rData = rec.querySelector('[data-role="regressoEfetivoData"]');
          const incFim = rec.querySelector('[data-role="incFimSemana"]');

          if (sData) registo.saidaData = sData.value;
          if (rData) registo.regressoEfetivoData = rData.value;
          if (incFim) registo.incFimSemana = incFim.checked;

          registo.totalGeral = valorFinal(registo, store.state.values);

          store.save();
          if (registo.status === 'pendente') renderPendentes();
          else renderRegistos();
        }
        return;
      }

      const abrirEdit = e.target.closest('button[data-role="abrir-editar-colaborador"]');
      if (abrirEdit) {
        if (!rec) return;
        const box = rec.querySelector('[data-role="boxEditColaborador"]');
        if (box) box.classList.toggle('visible');
        return;
      }

      const cancelarEdit = e.target.closest('button[data-role="cancelar-troca-colaborador"]');
      if (cancelarEdit) {
        if (!rec) return;
        const box = rec.querySelector('[data-role="boxEditColaborador"]');
        if (box) box.classList.remove('visible');
        return;
      }

      const confirmarEdit = e.target.closest('button[data-role="confirmar-troca-colaborador"]');
      if (confirmarEdit) {
        if (!rec) return;
        const registo = store.findRegisto(rec.dataset.rid);
        const input = rec.querySelector('[data-role="inputNovoColaborador"]');
        if (registo && input) {
          const novoNome = input.value.trim().toUpperCase();
          if (!novoNome) {
            alert('Por favor, defina um nome válido.');
            return;
          }
          registo.nome = novoNome;
          store.save();
          renderPendentes();
          renderRegistos();
        }
        return;
      }

      const dinheiroEntregue = e.target.closest('button[data-role="dinheiro-entregue"]');
      if (dinheiroEntregue) {
        if (!rec) return;
        const registo = store.findRegisto(rec.dataset.rid);
        if (registo) {
          const inputData = rec.querySelector('[data-role="dataEntregaDinheiroPendente"]');
          const dataVal = inputData ? inputData.value : registo.dataEntregaDinheiro;

          if (!dataVal) {
            alert('Por favor, preencha a data de entrega do dinheiro.');
            if (inputData) inputData.focus();
            return;
          }

          if (dataVal > todayISO()) {
            alert('A data de entrega do dinheiro não pode ser no futuro.');
            if (inputData) inputData.focus();
            return;
          }

          const selectPendente = rec.querySelector('[data-role="entreguePorSelectPendente"]');
          if (selectPendente) {
            registo.entreguePor = selectPendente.value;
          } else if (!registo.entreguePor || registo.entreguePor === 'Pendente') {
            registo.entreguePor = 'Inês';
          }
          registo.dataEntregaDinheiro = dataVal;
          registo.status = 'ativo';
          store.save();
          renderPendentes();
          renderRegistos();
          // Ficamos no tab Pendentes para agilizar a entrega em lote.
          toast('Registado com sucesso');
        }
        return;
      }

      const terminar = e.target.closest('button[data-role="terminar-processo"]');
      if (terminar) {
        if (!rec) return;
        const registo = store.findRegisto(rec.dataset.rid);
        if (registo) {
          // Uma fatura escrita mas não adicionada perdia-se aqui, e o cartão concluído já não deixa editar faturas.
          const novaFatura = rec.querySelector('[data-role="novaFatura"]');
          if (novaFatura && novaFatura.value.trim()) {
            alert('Há um valor de fatura escrito que ainda não foi adicionado. Clique em «Adicionar» (ou apague o valor) antes de terminar.');
            novaFatura.focus();
            return;
          }
          const inputEntregueA = rec.querySelector('[data-role="faturaEntregueA"]');
          if (inputEntregueA) {
            registo.faturaEntregueA = inputEntregueA.value;
          }
          const checkFatura = rec.querySelector('[data-role="faturaEntregue"]');
          if (checkFatura) {
            registo.faturaEntregue = checkFatura.checked;
          }

          if (registo.faturaEntregue && (!registo.faturaEntregueA || !registo.faturaEntregueA.trim())) {
            alert('Por favor, indique a quem foi entregue a despesa no campo "Despesa Entregue A" antes de terminar o processo.');
            if (inputEntregueA) inputEntregueA.focus();
            return;
          }

          registo.concluido = true;
          registo.status = 'concluido';
          registo.dataConclusao = todayISO();
          store.save();
          ui.fecharGrupoNome = registo.nome;
          renderRegistos();
        }
        return;
      }

    });
  }

  function wireDefinicoes() {
    $('#btnGuardarValores').addEventListener('click', onGuardarValores);
    $('#btnReporValores').addEventListener('click', () => {
      // Só os valores por dia: os das refeições continuam a servir as viagens antigas.
      store.state.values = { ...store.state.values, dia: clone(DEFAULT_VALUES.dia) };
      store.save();
      renderDefinicoes();
      flash('#valoresMsg', 'ok', 'Valores repostos para os predefinidos.');
    });
    $('#btnAddOficial').addEventListener('click', onAddOficial);
    $('#novoOficial').addEventListener('keydown', (e) => { if (e.key === 'Enter') onAddOficial(); });
    $('#oficiaisList').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-role="remover"]');
      if (!btn) return;
      const nome = btn.dataset.nome;
      store.state.oficiais = store.state.oficiais.filter((n) => n !== nome);
      store.state.oficiaisAjudantes = (store.state.oficiaisAjudantes || []).filter((n) => normalizeName(n) !== normalizeName(nome));
      store.save();
      renderOficiaisSelect();
      renderOficiaisList();
    });

    $('#oficiaisList').addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-role="toggle-ajudante"]');
      if (!cb) return;
      const nome = cb.dataset.nome;
      const list = store.state.oficiaisAjudantes || (store.state.oficiaisAjudantes = []);
      const key = normalizeName(nome);
      const idx = list.findIndex((n) => normalizeName(n) === key);
      if (cb.checked && idx === -1) list.push(nome);
      if (!cb.checked && idx !== -1) list.splice(idx, 1);
      store.save();
    });

    $('#fundirOrigem').addEventListener('change', updateFundirPreview);
    $('#fundirDestino').addEventListener('change', updateFundirPreview);
    $('#btnFundirNomes').addEventListener('click', onFundirNomes);

    $('#btnApagarTudo').addEventListener('click', () => {
      if (confirm('Apagar TODOS os dados (registos, valores e lista de oficiais) da Base de Dados? Esta ação não pode ser anulada.')) {
        store.state = {
          values: clone(DEFAULT_VALUES),
          oficiais: DEFAULT_OFICIAIS.slice(),
          oficiaisAjudantes: [],
          registos: []
        };
        store.save();
        renderOficiaisSelect();
        renderDefinicoes();
        renderPendentes();
        renderRegistos();
        flash('#valoresMsg', 'ok', 'Todos os dados foram apagados com sucesso da base de dados.');
      }
    });
  }

  function renderDefinicoes() {
    const dia = valoresDiaAtuais(store.state.values);
    $('#valTableBody').innerHTML =
      '<tr>' +
        '<td>€/dia</td>' +
        '<td><input type="number" min="0" step="0.01" data-tipo="ajudante" value="' + dia.ajudante + '" aria-label="Ajudante €/dia"></td>' +
        '<td><input type="number" min="0" step="0.01" data-tipo="oficial" value="' + dia.oficial + '" aria-label="Oficial €/dia"></td>' +
      '</tr>';
    renderOficiaisList();
    renderFundirNomes();
  }

  function renderFundirNomes() {
    const origemSel = $('#fundirOrigem');
    const destinoSel = $('#fundirDestino');
    if (!origemSel || !destinoSel) return;
    const nomes = getHistoricalNames().sort((a, b) => a.localeCompare(b, 'pt'));
    const opts = '<option value="">— escolher —</option>' +
      nomes.map(n => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('');
    const prevOrigem = origemSel.value;
    const prevDestino = destinoSel.value;
    origemSel.innerHTML = opts;
    destinoSel.innerHTML = opts;
    if (nomes.some(n => n === prevOrigem)) origemSel.value = prevOrigem;
    if (nomes.some(n => n === prevDestino)) destinoSel.value = prevDestino;
    updateFundirPreview();
  }

  function updateFundirPreview() {
    const origem = $('#fundirOrigem').value;
    const destino = $('#fundirDestino').value;
    const preview = $('#fundirPreview');
    if (!preview) return;
    if (!origem || !destino) { preview.textContent = ''; return; }
    if (normalizeName(origem) === normalizeName(destino)) {
      preview.textContent = 'Escolhe nomes diferentes.';
      return;
    }
    const count = countRegistosByName(origem);
    preview.textContent = count + ' registo' + (count === 1 ? '' : 's') + ' de "' + origem + '" → "' + destino + '"';
  }

  function onFundirNomes() {
    const origem = $('#fundirOrigem').value;
    const destino = $('#fundirDestino').value;
    if (!origem || !destino) { flash('#fundirMsg', 'err', 'Escolhe os dois nomes.'); return; }
    if (normalizeName(origem) === normalizeName(destino)) { flash('#fundirMsg', 'err', 'Os nomes têm de ser diferentes.'); return; }
    const count = countRegistosByName(origem);
    if (count === 0) { flash('#fundirMsg', 'err', 'Não há registos com esse nome.'); return; }
    if (!confirm('Vais unir ' + count + ' registo(s) de "' + origem + '" em "' + destino + '". Continuar?')) return;

    const originKey = normalizeName(origem);
    (store.state.registos || []).forEach(r => {
      if (r.nome && normalizeName(r.nome) === originKey) r.nome = destino;
      if (r.recebidoPor && normalizeName(r.recebidoPor) === originKey) r.recebidoPor = destino;
      if (r.ajudanteAssoc && normalizeName(r.ajudanteAssoc) === originKey) r.ajudanteAssoc = destino;
    });
    if (Array.isArray(store.state.oficiaisAjudantes)) {
      store.state.oficiaisAjudantes = store.state.oficiaisAjudantes.filter(n => normalizeName(n) !== originKey);
    }
    store.save();
    renderFundirNomes();
    renderPendentes();
    renderRegistos();
    flash('#fundirMsg', 'ok', count + ' registo(s) atualizado(s).');
  }

  function onGuardarValores() {
    const dia = {};
    $$('#valTableBody input[type=number]').forEach((inp) => {
      dia[inp.dataset.tipo] = aCentimos(parseFloat(inp.value));
    });
    const erro = erroValoresDia(dia);
    if (erro) { flash('#valoresMsg', 'err', erro + ' Nada foi guardado.'); return; }
    // Só mudam as viagens novas (cada viagem guarda os seus valores); os das refeições ficam para as antigas.
    store.state.values = { ...store.state.values, dia };
    store.save();
    flash('#valoresMsg', 'ok', 'Valores guardados.');
  }

  function renderOficiaisList() {
    const list = store.state.oficiais.slice().sort((a, b) => a.localeCompare(b, 'pt'));
    const ajudantesSet = new Set((store.state.oficiaisAjudantes || []).map(normalizeName));
    $('#oficiaisList').innerHTML = list.length
      ? list.map((nome) => {
          const isAj = ajudantesSet.has(normalizeName(nome));
          return '<li><span class="nome">' + esc(nome) + '</span>' +
            '<label class="ofic-toggle"><input type="checkbox" data-role="toggle-ajudante" data-nome="' + esc(nome) + '"' + (isAj ? ' checked' : '') + '><span>Pode ser ajudante</span></label>' +
            '<button class="btn danger small" data-role="remover" data-nome="' + esc(nome) + '">Remover</button></li>';
        }).join('')
      : '<li><span class="nome" style="color:var(--ink-faint);font-style:italic">Sem oficiais na lista.</span></li>';
  }

  function renderOficiaisSelect() {
    const list = store.state.oficiais.slice().sort((a, b) => a.localeCompare(b, 'pt'));
    $('#nomeOficial').innerHTML = list.map((n) => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('');
  }

  function onAddOficial() {
    const input = $('#novoOficial');
    const nome = input.value.trim().toUpperCase();
    if (!nome) return;
    if (store.state.oficiais.some((n) => n.toUpperCase() === nome)) {
      flash('#valoresMsg', 'err', 'Esse oficial já existe na lista.');
      return;
    }
    store.state.oficiais.push(nome);
    store.save();
    input.value = '';
    renderOficiaisSelect();
    renderOficiaisList();
  }

  let toastTimer = null;
  function toast(msg, duration) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    // Reflow so the transition applies from the hidden state.
    void el.offsetWidth;
    el.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('visible');
      setTimeout(() => { el.hidden = true; }, 200);
    }, duration || 900);
  }

  function flash(sel, type, msg) {
    const el = $(sel);
    el.innerHTML = '<div class="alert ' + type + '" style="margin-top:var(--sp-4);margin-bottom:0">' + esc(msg) + '</div>';
    setTimeout(() => { if (el.firstChild) el.innerHTML = ''; }, 4000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

// Firebase Integration
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, get, set, onValue } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyDyjwD6ntoou7k_8oh2WsvCyBVgmmpxcww",
  authDomain: "despesassondalis.firebaseapp.com",
  databaseURL: "https://despesassondalis-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "despesassondalis",
  storageBucket: "despesassondalis.firebasestorage.app",
  messagingSenderId: "996267689145",
  appId: "1:996267689145:web:a87535fbe1ab553f9c0768",
  measurementId: "G-NYG8Z91Z1P"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const stateRef = ref(db, 'app_state/sdl_9k2xq7');

let isRemoteUpdate = false;

function sanitizeState(data) {
  if (!data) return { values: {}, oficiais: [], oficiaisAjudantes: [], registos: [] };

  const oficiaisArray = Array.isArray(data.oficiais)
    ? data.oficiais
    : (data.oficiais ? Object.values(data.oficiais) : []);

  const oficiaisAjudantesArray = Array.isArray(data.oficiaisAjudantes)
    ? data.oficiaisAjudantes
    : (data.oficiaisAjudantes ? Object.values(data.oficiaisAjudantes) : []);

  const registosArray = Array.isArray(data.registos)
    ? data.registos
    : (data.registos ? Object.values(data.registos) : []);

  return {
    values: data.values || {},
    oficiais: oficiaisArray,
    oficiaisAjudantes: oficiaisAjudantesArray,
    registos: registosArray
  };
}

function getLocalState() {
  if (window.store && window.store.state) {
    return window.store.state;
  }
  try {
    const raw = localStorage.getItem('sondalis_diarias_v1');
    if (raw) return JSON.parse(raw);
  } catch(e) {}
  return null;
}

async function safeInitSync() {
  const localData = getLocalState();

  try {
    const snapshot = await get(stateRef);
    const remoteData = snapshot.val();

    if (!remoteData && localData) {
      await set(stateRef, sanitizeState(localData));
    }
  } catch (err) {
    console.error("Erro na verificação inicial do Firebase:", err);
  }

  onValue(stateRef, (snapshot) => {
    const rawData = snapshot.val();
    const data = sanitizeState(rawData);

    const hoje = new Date().toISOString().slice(0, 10);
    if (data.registos && Array.isArray(data.registos)) {
      const tamInicial = data.registos.length;
      data.registos = data.registos.filter(r => {
        const dataChegada = r.regressoEfetivoData || r.regressoData;
        if (!dataChegada) return true;
        const [sy, sm, sd] = dataChegada.split('-').map(Number);
        const [ey, em, ed] = hoje.split('-').map(Number);
        const dias = Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000);
        return dias <= 60;
      });

      if (data.registos.length < tamInicial) {
        set(stateRef, data).catch(e => console.error("Erro ao expurgar no Firebase:", e));
      }
    }

    if (typeof window.recalcRegistoTotals === 'function') {
      window.recalcRegistoTotals(data.registos, data.values);
    }

    isRemoteUpdate = true;
    localStorage.setItem('sondalis_diarias_v1', JSON.stringify(data));

    if (window.store) {
      window.store.state = data;
    }

    if (typeof renderOficiaisSelect === 'function') renderOficiaisSelect();
    if (typeof renderDefinicoes === 'function') renderDefinicoes();
    if (typeof renderPendentes === 'function') renderPendentes();
    if (typeof renderRegistos === 'function') renderRegistos();

    isRemoteUpdate = false;
  });
}

safeInitSync();

window.enviarSync = function() {
  if (isRemoteUpdate) return;

  const rawState = getLocalState();
  const cleanData = sanitizeState(rawState);

  set(stateRef, cleanData).catch((error) => console.error("Erro no envio para o Firebase:", error));
};
