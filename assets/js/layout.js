/* ===== UI compartilhada — porta os componentes e os layouts do React =====

   Este arquivo é o "framework" do template: helpers de texto, os componentes de
   base (badge, avatar, tabs, modal, filtros, tabela, gráfico), os componentes de
   domínio (cronômetro, card de lote, card de pregão, caixa de lance, histórico)
   e as três cascas — pública, área do leiloeiro e branco (autenticação).

   Cada página declara `window.renderPage()` e um `data-shell` no <body>. Este
   arquivo monta a casca, chama o render e reage:

   - UM ÚNICO temporizador de 1 segundo (Ticker, em au.js) move todos os
     cronômetros da página — a home tem 9 — e ainda encerra os lotes vencidos
     (`AU.settleDue`) sem recarregar. O tick só reescreve o texto do relógio;
     re-render só acontece quando o estado muda de verdade.
   - qualquer mutação do store dispara `rerender()`, que preserva rolagem, foco e
     seleção do campo ativo — é o que deixa a busca e a caixa de lance usáveis. */
(function (global) {
  // ---- Helpers de texto ---------------------------------------------------

  const t = (key, opts) => I18n.t(key, opts);
  const tArr = (key) => I18n.tArr(key);
  const lang = () => I18n.getLang();

  function esc(value) {
    if (value == null) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const icon = (name, opts) => Icons.icon(name, opts);

  // Formatação já amarrada ao idioma ativo.
  const fmtCurrency = (v) => Format.formatCurrency(v, lang());
  const fmtCurrencyCompact = (v) => Format.formatCurrencyCompact(v, lang());
  const fmtDate = (v) => Format.formatDate(v, lang());
  const fmtDateTime = (v) => Format.formatDateTime(v, lang());
  const fmtDayMonth = (v) => Format.formatDayMonth(v, lang());
  const fmtNumber = (v) => Format.formatNumber(v, lang());
  const fmtPercent = (v) => Format.formatPercent(v, lang());

  const BASE_TITLE = 'Martelo — Leilões';

  function setTitle(title) {
    document.title = title ? title + ' · ' + BASE_TITLE : BASE_TITLE;
  }

  /** Lê um parâmetro da querystring (as rotas com :slug viram ?slug=). */
  function param(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }

  /** Reescreve a querystring sem recarregar (equivale ao setSearchParams). */
  function setParam(name, value) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
    history.replaceState(null, '', url.toString());
  }

  // ---- Badges e pílulas de situação ---------------------------------------

  const SOFT = {
    brand: 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400',
    success: 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-500',
    warning: 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-500',
    error: 'bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500',
    gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  };
  const SOLID = {
    brand: 'bg-brand-500 text-white',
    success: 'bg-success-500 text-white',
    warning: 'bg-warning-500 text-white',
    error: 'bg-error-500 text-white',
    gray: 'bg-gray-500 text-white',
  };
  const DOT = {
    brand: 'bg-brand-500',
    success: 'bg-success-500',
    warning: 'bg-warning-500',
    error: 'bg-error-500',
    gray: 'bg-gray-400',
  };

  function badge(label, color, opts) {
    opts = opts || {};
    const c = color || 'brand';
    const styles = opts.variant === 'solid' ? SOLID[c] : SOFT[c];
    return (
      '<span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ' + styles + '">' +
      (opts.dot ? '<span class="h-1.5 w-1.5 rounded-full ' + (opts.variant === 'solid' ? 'bg-white' : DOT[c]) + '"></span>' : '') +
      (opts.icon ? icon(opts.icon, { size: 12, strokeWidth: 2.2 }) : '') +
      esc(label) +
      '</span>'
    );
  }

  const AUCTION_COLOR = { agendado: 'warning', aberto: 'success', encerrado: 'gray' };
  const LOT_COLOR = { aberto: 'success', arrematado: 'brand', 'sem-lance': 'gray', retirado: 'error' };
  /** `sem-lance` vira `semLance` para não usar hífen na chave de tradução. */
  const LOT_KEY = { aberto: 'aberto', arrematado: 'arrematado', 'sem-lance': 'semLance', retirado: 'retirado' };
  const PAYMENT_COLOR = { pendente: 'warning', pago: 'success', atrasado: 'error' };

  const auctionStatusPill = (status) => badge(t('status.auction.' + status), AUCTION_COLOR[status], { dot: true });
  const lotStatusPill = (status) => badge(t('status.lot.' + LOT_KEY[status]), LOT_COLOR[status], { dot: true });
  const paymentPill = (status) => badge(t('status.payment.' + status), PAYMENT_COLOR[status], { dot: true });

  // ---- Cronômetro ---------------------------------------------------------
  //
  // O <span> guarda tudo que o relógio precisa em data-*; o laço de 1 segundo
  // reescreve só a classe e o conteúdo desses nós. Nenhum card cria timer.

  const CD_TEXT = { sm: 'text-xs', md: 'text-sm', lg: 'text-lg' };
  const pad = (n) => String(n).padStart(2, '0');

  function countdownParts(target, nowMs, size, mode, withLabel, withIcon, extra) {
    const left = Query.timeLeft(target, nowMs);
    const iconSize = size === 'lg' ? 18 : 14;

    if (left.expired) {
      return {
        cls: 'inline-flex items-center gap-1.5 font-medium text-muted ' + CD_TEXT[size] + ' ' + extra,
        html: (withIcon ? icon('clock', { size: iconSize }) : '') + esc(t('countdown.ended')),
      };
    }

    const tone =
      mode === 'opens'
        ? 'text-brand-600 dark:text-brand-400'
        : left.urgent
          ? 'text-error-500'
          : 'text-heading';

    const clock =
      left.days > 0
        ? left.days + t('countdown.day') + ' ' + pad(left.hours) + t('countdown.hour') + ' ' + pad(left.minutes) + t('countdown.minute')
        : pad(left.hours) + ':' + pad(left.minutes) + ':' + pad(left.seconds);

    return {
      cls: 'inline-flex items-center gap-1.5 font-semibold tabular-nums ' + CD_TEXT[size] + ' ' + tone + ' ' + extra,
      html:
        (withIcon ? icon(left.urgent ? 'timer' : 'clock', { size: iconSize }) : '') +
        (withLabel
          ? '<span class="font-normal text-muted">' + esc(mode === 'opens' ? t('countdown.opensIn') : t('countdown.endsIn')) + '</span>'
          : '') +
        esc(clock),
    };
  }

  /** countdown(iso, { size, mode, withLabel, withIcon, className }) */
  function countdown(target, opts) {
    opts = opts || {};
    const size = opts.size || 'md';
    const mode = opts.mode || 'closes';
    const extra = opts.className || '';
    const p = countdownParts(target, Ticker.now(), size, mode, !!opts.withLabel, !!opts.withIcon, extra);
    return (
      '<span class="' + p.cls + '" data-countdown="' + esc(target) + '" data-cd-size="' + size +
      '" data-cd-mode="' + mode + '"' +
      (opts.withLabel ? ' data-cd-label="1"' : '') +
      (opts.withIcon ? ' data-cd-icon="1"' : '') +
      ' data-cd-extra="' + esc(extra) + '" title="' + esc(new Date(target).toLocaleString()) + '">' +
      p.html +
      '</span>'
    );
  }

  function refreshCountdowns(nowMs) {
    const n = nowMs != null ? nowMs : Ticker.now();
    document.querySelectorAll('[data-countdown]').forEach((el) => {
      const p = countdownParts(
        el.getAttribute('data-countdown'),
        n,
        el.getAttribute('data-cd-size') || 'md',
        el.getAttribute('data-cd-mode') || 'closes',
        el.hasAttribute('data-cd-label'),
        el.hasAttribute('data-cd-icon'),
        el.getAttribute('data-cd-extra') || ''
      );
      if (el.className !== p.cls) el.className = p.cls;
      if (el.innerHTML !== p.html) el.innerHTML = p.html;
    });
  }

  // ---- Componentes de base ------------------------------------------------

  const AVATAR_SIZE = {
    xs: 'h-7 w-7 text-[10px]',
    sm: 'h-9 w-9 text-xs',
    md: 'h-11 w-11 text-sm',
    lg: 'h-14 w-14 text-base',
    xl: 'h-16 w-16 text-lg',
  };

  function initials(name) {
    if (!name) return '?';
    return name.trim().split(/\s+/).slice(0, 2).map((p) => (p[0] || '').toUpperCase()).join('');
  }

  function avatar(src, name, size) {
    const s = AVATAR_SIZE[size || 'md'];
    if (src) {
      return '<img src="' + esc(src) + '" alt="' + esc(name || '') + '" loading="lazy" class="shrink-0 rounded-full object-cover ' + s + '"/>';
    }
    return '<span class="flex shrink-0 items-center justify-center rounded-full bg-brand-500 font-bold text-white ' + s + '">' + esc(initials(name)) + '</span>';
  }

  const KPI_BG = {
    brand: 'bg-brand-50 dark:bg-brand-500/15',
    success: 'bg-success-50 dark:bg-success-500/15',
    warning: 'bg-warning-50 dark:bg-warning-500/15',
    error: 'bg-error-50 dark:bg-error-500/15',
    info: 'bg-blue-light-50 dark:bg-blue-light-500/15',
  };
  const KPI_FG = {
    brand: 'text-brand-500',
    success: 'text-success-600',
    warning: 'text-warning-600',
    error: 'text-error-500',
    info: 'text-blue-light-500',
  };

  /** kpiCard({ title, value, hint, icon, accent, trend, trendValue }) */
  function kpiCard(o) {
    const accent = o.accent || 'brand';
    return (
      '<div class="surface-card rounded-2xl border p-5 shadow-theme-sm">' +
      '<div class="flex items-start justify-between gap-3">' +
      '<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ' + KPI_BG[accent] + '">' +
      icon(o.icon, { size: 20, className: KPI_FG[accent] }) +
      '</span>' +
      (o.trend
        ? '<span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ' +
          (o.trend === 'up'
            ? 'bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500'
            : 'bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500') +
          '">' + icon(o.trend === 'up' ? 'arrow-up' : 'arrow-down', { size: 12, strokeWidth: 2.5 }) + esc(o.trendValue || '') + '</span>'
        : '') +
      '</div>' +
      '<p class="mt-4 text-sm text-muted">' + esc(o.title) + '</p>' +
      '<p class="mt-1 text-2xl font-bold text-heading">' + esc(o.value) + '</p>' +
      (o.hint ? '<p class="mt-1 text-xs text-muted">' + esc(o.hint) + '</p>' : '') +
      '</div>'
    );
  }

  /** emptyState({ icon, title, description, action }) — `action` é HTML pronto. */
  function emptyState(o) {
    return (
      '<div class="flex flex-col items-center justify-center py-16 text-center">' +
      '<span class="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 dark:bg-brand-500/15">' +
      icon(o.icon || 'package', { size: 28 }) +
      '</span>' +
      '<h3 class="mt-5 text-lg font-semibold text-heading">' + esc(o.title) + '</h3>' +
      (o.description ? '<p class="mt-2 max-w-sm text-sm text-muted">' + esc(o.description) + '</p>' : '') +
      (o.action ? '<div class="mt-6">' + o.action + '</div>' : '') +
      '</div>'
    );
  }

  function breadcrumb(items) {
    return (
      '<nav aria-label="Breadcrumb"><ol class="flex flex-wrap items-center gap-1.5 text-sm">' +
      items
        .map((item, i) => {
          const last = i === items.length - 1;
          const inner =
            (item.icon ? icon(item.icon, { size: 15 }) : '') + esc(item.label);
          const cell =
            item.href && !last
              ? '<a href="' + esc(item.href) + '" class="inline-flex items-center gap-1.5 text-muted transition hover:text-brand-600 dark:hover:text-brand-400">' + inner + '</a>'
              : '<span' + (last ? ' aria-current="page"' : '') + ' class="inline-flex items-center gap-1.5 ' + (last ? 'font-medium text-heading' : 'text-muted') + '">' + inner + '</span>';
          return (
            '<li class="flex items-center gap-1.5">' + cell +
            (last ? '' : icon('chevron-right', { size: 14, className: 'text-gray-400' })) +
            '</li>'
          );
        })
        .join('') +
      '</ol></nav>'
    );
  }

  /** pageHeader({ title, subtitle, crumbs, action }) */
  function pageHeader(o) {
    return (
      '<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div class="min-w-0">' +
      (o.crumbs && o.crumbs.length ? '<div class="mb-2">' + breadcrumb(o.crumbs) + '</div>' : '') +
      '<h1 class="text-2xl font-bold text-heading">' + esc(o.title) + '</h1>' +
      (o.subtitle ? '<p class="mt-1 text-sm text-muted">' + esc(o.subtitle) + '</p>' : '') +
      '</div>' +
      (o.action ? '<div class="shrink-0">' + o.action + '</div>' : '') +
      '</div>'
    );
  }

  /** switchToggle(checked, attrs, size) — `attrs` entra cru no <button>. */
  function switchToggle(checked, attrs, size) {
    const sizeClass = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
    const thumbSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
    const activeTranslate = size === 'sm' ? 'translate-x-4' : 'translate-x-5';
    return (
      '<button type="button" role="switch" aria-checked="' + (checked ? 'true' : 'false') + '" ' + (attrs || '') +
      ' class="relative inline-flex shrink-0 items-center rounded-full transition ' + sizeClass + ' ' +
      (checked ? 'bg-brand-500' : 'bg-gray-200 dark:bg-gray-700') + '">' +
      '<span class="inline-block transform rounded-full bg-white shadow-theme-xs transition ' + thumbSize + ' ' +
      (checked ? activeTranslate : 'translate-x-1') + '"></span></button>'
    );
  }

  /** filterSelect({ id, label, value, options:[{value,label}] }) */
  function filterSelect(o) {
    return (
      '<label class="flex items-center gap-2 text-sm text-muted">' +
      (o.label ? '<span class="whitespace-nowrap">' + esc(o.label) + '</span>' : '') +
      '<select id="' + esc(o.id) + '" class="focus-ring rounded-lg border border-themed bg-transparent px-3 py-2 text-sm text-body">' +
      o.options
        .map((opt) => '<option value="' + esc(opt.value) + '"' + (String(opt.value) === String(o.value) ? ' selected' : '') + '>' + esc(opt.label) + '</option>')
        .join('') +
      '</select></label>'
    );
  }

  /** filterBar({ searchId, search, searchPlaceholder, controls, action }) */
  function filterBar(o) {
    return (
      '<div class="surface-card mb-5 flex flex-col gap-3 rounded-xl border p-4 lg:flex-row lg:items-center">' +
      (o.searchId
        ? '<div class="relative w-full lg:max-w-xs">' +
          '<span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">' + icon('search', { size: 16 }) + '</span>' +
          '<input id="' + esc(o.searchId) + '" type="search" value="' + esc(o.search || '') + '" placeholder="' + esc(o.searchPlaceholder || '') +
          '" class="focus-ring w-full rounded-lg border border-themed bg-transparent py-2 pr-3 pl-9 text-sm text-body"/></div>'
        : '') +
      (o.controls ? '<div class="flex flex-wrap items-center gap-3">' + o.controls + '</div>' : '') +
      (o.action ? '<div class="lg:ml-auto">' + o.action + '</div>' : '') +
      '</div>'
    );
  }

  /** tabs(items:[{label,icon}], active, attrName) — só a barra; o painel é do chamador. */
  function tabs(items, active, attrName) {
    const attr = attrName || 'data-tab';
    return (
      '<div class="no-scrollbar flex gap-1 overflow-x-auto border-b border-themed" role="tablist">' +
      items
        .map((item, i) => {
          const isActive = i === active;
          return (
            '<button type="button" role="tab" aria-selected="' + (isActive ? 'true' : 'false') + '" ' + attr + '="' + i + '"' +
            ' class="-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ' +
            (isActive
              ? 'border-brand-500 text-brand-600 dark:text-brand-400'
              : 'border-transparent text-muted hover:border-gray-300 hover:text-body dark:hover:border-gray-700') +
            '">' + (item.icon ? icon(item.icon, { size: 16 }) : '') + esc(item.label) + '</button>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  const MODAL_SIZE = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl' };

  /** modal(id, { title, subtitle, size, body, footer }) — devolve o HTML pronto. */
  function modal(id, o) {
    o = o || {};
    return (
      '<div id="' + esc(id) + '" class="fixed inset-0 z-[80] flex items-center justify-center bg-gray-900/60 p-4 backdrop-blur-sm" data-modal-backdrop="' + esc(id) + '">' +
      '<div class="surface-card relative max-h-[90vh] w-full overflow-y-auto rounded-2xl border shadow-theme-xl ' + (MODAL_SIZE[o.size || 'md']) + '">' +
      '<header class="flex items-center justify-between gap-3 border-b border-themed px-5 py-4"><div class="min-w-0">' +
      (o.title ? '<h3 class="truncate text-base font-semibold text-heading">' + esc(o.title) + '</h3>' : '') +
      (o.subtitle ? '<p class="mt-0.5 text-xs text-muted">' + esc(o.subtitle) + '</p>' : '') +
      '</div><button type="button" aria-label="' + esc(t('common.close')) + '" data-modal-close="' + esc(id) + '" class="shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">' +
      icon('x', { size: 20 }) + '</button></header>' +
      '<div class="px-5 py-5">' + (o.body || '') + '</div>' +
      (o.footer ? '<footer class="flex items-center justify-end gap-2 border-t border-themed px-5 py-3">' + o.footer + '</footer>' : '') +
      '</div></div>'
    );
  }

  /** authShell(title, subtitle, inner, footer) — a casca das telas de login. */
  function authShell(title, subtitle, inner, footer) {
    return (
      '<div class="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-brand-50 via-white to-brand-100 px-4 py-10 dark:from-gray-900 dark:via-gray-dark dark:to-gray-900">' +
      '<div class="pointer-events-none absolute inset-0 overflow-hidden">' +
      '<div class="absolute -top-32 -right-32 h-96 w-96 rounded-full bg-brand-200/40 blur-3xl dark:bg-brand-500/10"></div>' +
      '<div class="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-warning-100/60 blur-3xl dark:bg-brand-700/10"></div></div>' +
      '<div class="relative w-full max-w-md">' +
      '<div class="mb-6 flex flex-col items-center">' +
      '<a href="index.html" class="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500 text-white shadow-theme-md">' + icon('gavel', { size: 26 }) + '</a>' +
      '<h1 class="mt-5 text-title-sm font-bold text-heading">' + esc(title) + '</h1>' +
      '<p class="mt-2 text-center text-sm text-muted">' + esc(subtitle) + '</p></div>' +
      '<div class="surface-card rounded-2xl border p-6 shadow-theme-md md:p-8">' + inner + '</div>' +
      (footer ? '<p class="mt-6 text-center text-sm text-muted">' + footer + '</p>' : '') +
      '<p class="mt-6 text-center text-xs text-muted"><a href="index.html" class="hover:text-brand-500">← ' + esc(t('brand')) + '</a></p>' +
      '</div></div>'
    );
  }

  // ---- Gráfico (ApexCharts por CDN, script clássico) ----------------------

  /* Registro por id: o nó do gráfico é recriado a cada render, então guardar a
     instância pelo elemento não bastaria — a antiga ficaria viva com os
     listeners de resize dela. */
  const charts = {};

  /** chart(el, { type, series, height, options }) — recria em cada render. */
  function chart(el, o) {
    if (!el || !global.ApexCharts) return null;
    const dark = State.get().darkMode;
    const fg = dark ? '#98a2b3' : '#667085';
    const grid = dark ? '#1f2937' : '#e4e7ec';
    const opts = o.options || {};

    const merged = Object.assign(
      {
        chart: Object.assign(
          { type: o.type, height: o.height || 300, fontFamily: 'Outfit, sans-serif', foreColor: fg, toolbar: { show: false }, zoom: { enabled: false } },
          opts.chart
        ),
        series: o.series,
        colors: opts.colors || ['#465fff', '#12b76a', '#f79009', '#f04438', '#0ba5ec'],
        grid: Object.assign({ borderColor: grid, strokeDashArray: 4 }, opts.grid),
        tooltip: Object.assign({ theme: dark ? 'dark' : 'light' }, opts.tooltip),
        legend: Object.assign({ labels: { colors: fg } }, opts.legend),
        dataLabels: Object.assign({ enabled: false }, opts.dataLabels),
        stroke: Object.assign({ curve: 'smooth', width: 2 }, opts.stroke),
      },
      (function () {
        const rest = Object.assign({}, opts);
        delete rest.chart;
        delete rest.grid;
        delete rest.tooltip;
        delete rest.legend;
        delete rest.dataLabels;
        delete rest.stroke;
        delete rest.colors;
        return rest;
      })()
    );

    const key = el.id || 'chart';
    if (charts[key]) {
      try {
        charts[key].destroy();
      } catch (_) {}
    }
    const instance = new global.ApexCharts(el, merged);
    instance.render();
    charts[key] = instance;
    return instance;
  }

  // ---- Componentes de domínio ---------------------------------------------

  function watchButton(lotId, variant) {
    const active = Watch.isWatched(lotId);
    const label = active ? t('lot.watching') : t('lot.watch');
    if (variant === 'full') {
      return (
        '<button type="button" data-watch="' + lotId + '" aria-pressed="' + (active ? 'true' : 'false') + '"' +
        ' class="focus-ring inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium transition ' +
        (active
          ? 'border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400'
          : 'border-themed text-body hover:bg-gray-50 dark:hover:bg-gray-800') +
        '">' + icon('bookmark', { size: 16 }) + esc(label) + '</button>'
      );
    }
    return (
      '<button type="button" data-watch="' + lotId + '" aria-pressed="' + (active ? 'true' : 'false') +
      '" aria-label="' + esc(label) + '" title="' + esc(label) + '"' +
      ' class="flex h-9 w-9 items-center justify-center rounded-full backdrop-blur transition ' +
      (active ? 'bg-brand-500 text-white' : 'bg-white/85 text-gray-700 hover:bg-white dark:bg-gray-900/80 dark:text-gray-200') +
      '">' + icon('bookmark', { size: 16 }) + '</button>'
    );
  }

  /** lotCard(lot, { showAuction, view }) */
  function lotCard(lot, opts) {
    opts = opts || {};
    const st = AU.get();
    const category = Query.categoryById(st.categories, lot.categoryId);
    const auction = Query.auctionById(st.auctions, lot.auctionId);
    const price = Query.currentPrice(lot, st.bids);
    const count = Query.bidCount(st.bids, lot.id);
    const hasBids = count > 0;
    const live = lot.status === 'aberto' && auction && auction.status === 'aberto';
    const href = 'lote.html?slug=' + encodeURIComponent(lot.slug);

    const priceBlock =
      '<div class="min-w-0"><p class="text-xs text-muted">' + esc(hasBids ? t('lot.currentPrice') : t('lot.startPrice')) + '</p>' +
      '<p class="truncate text-lg font-bold text-heading">' + esc(fmtCurrency(price)) + '</p></div>';

    if (opts.view === 'list') {
      return (
        '<a href="' + href + '" class="surface-card flex gap-4 rounded-xl border p-3 transition hover:shadow-theme-md">' +
        '<img src="' + esc(Data.auImage(lot.seeds[0] || lot.slug, 240, 200)) + '" alt="' + esc(lot.title) + '" loading="lazy" class="h-24 w-28 shrink-0 rounded-lg object-cover sm:w-32"/>' +
        '<div class="flex min-w-0 flex-1 flex-col justify-between gap-2"><div class="min-w-0">' +
        '<p class="text-xs text-muted">' + esc(t('lot.number', { number: lot.number })) + (category ? ' · ' + esc(category.name) : '') + '</p>' +
        '<h3 class="mt-0.5 line-clamp-2 font-semibold text-heading">' + esc(lot.title) + '</h3></div>' +
        '<div class="flex flex-wrap items-end justify-between gap-2">' + priceBlock +
        '<div class="flex flex-col items-end gap-1">' +
        (live ? countdown(lot.closesAt, { size: 'sm', withIcon: true }) : lotStatusPill(lot.status)) +
        '<span class="text-xs text-muted">' + esc(t('common.bidsCount', { count: count })) + '</span>' +
        '</div></div></div></a>'
      );
    }

    const topBid = Query.topBid(st.bids, lot.id);
    const foot = live
      ? countdown(lot.closesAt, { size: 'sm', withIcon: true })
      : lot.status === 'arrematado'
        ? '<span class="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 dark:text-brand-400">' +
          icon('award', { size: 14 }) + esc(fmtCurrency(topBid ? topBid.amount : price)) + '</span>'
        : '<span class="text-xs text-muted">' + esc(t('countdown.ended')) + '</span>';

    return (
      '<div class="surface-card group flex flex-col overflow-hidden rounded-2xl border transition hover:shadow-theme-lg">' +
      '<a href="' + href + '" class="relative block">' +
      '<img src="' + esc(Data.auImage(lot.seeds[0] || lot.slug, 640, 480)) + '" alt="' + esc(lot.title) + '" loading="lazy" class="aspect-[4/3] w-full object-cover transition duration-300 group-hover:scale-[1.02]"/>' +
      '<span class="absolute left-3 top-3">' +
      (live
        ? '<span class="inline-flex items-center gap-1.5 rounded-full bg-gray-900/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">' +
          icon('gavel', { size: 12 }) + esc(t('lot.number', { number: lot.number })) + '</span>'
        : lotStatusPill(lot.status)) +
      '</span>' +
      '<span class="absolute right-3 top-3">' + watchButton(lot.id) + '</span></a>' +
      '<div class="flex min-w-0 flex-1 flex-col p-4">' +
      (opts.showAuction && auction ? '<p class="truncate text-xs text-muted">' + esc(auction.title) + '</p>' : '') +
      '<a href="' + href + '" class="min-w-0"><h3 class="line-clamp-2 font-semibold text-heading transition group-hover:text-brand-600 dark:group-hover:text-brand-400">' + esc(lot.title) + '</h3></a>' +
      (category
        ? '<p class="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">' + icon(category.icon, { size: 13 }) +
          '<span class="truncate">' + esc(category.name) + '</span></p>'
        : '') +
      '<div class="mt-4 flex items-end justify-between gap-3">' + priceBlock +
      '<span class="shrink-0 text-xs text-muted">' + esc(t('common.bidsCount', { count: count })) + '</span></div>' +
      '<div class="mt-4 flex items-center justify-between gap-2 border-t border-themed pt-3">' + foot +
      '<a href="' + href + '" class="inline-flex items-center gap-1 text-xs font-medium text-brand-500 transition hover:text-brand-600">' +
      esc(t('common.details')) + icon('chevron-right', { size: 13 }) + '</a></div></div></div>'
    );
  }

  function auctionCard(auction) {
    const st = AU.get();
    const count = Query.lotsOfAuction(st.lots, auction.id).length;
    const auctioneer = Query.auctioneerById(st.auctioneers, auction.auctioneerId);
    const href = 'leilao.html?slug=' + encodeURIComponent(auction.slug);

    const cell = (label, value) =>
      '<div class="min-w-0"><dt class="text-muted">' + esc(label) + '</dt>' +
      '<dd class="truncate font-medium text-body">' + esc(value) + '</dd></div>';

    const timer =
      auction.status === 'aberto'
        ? countdown(auction.closesAt, { size: 'sm', withIcon: true })
        : auction.status === 'agendado'
          ? countdown(auction.opensAt, { size: 'sm', mode: 'opens', withIcon: true })
          : '<span class="text-xs text-muted">' + esc(fmtDate(auction.closesAt)) + '</span>';

    return (
      '<div class="surface-card group flex flex-col overflow-hidden rounded-2xl border transition hover:shadow-theme-lg">' +
      '<a href="' + href + '" class="relative block">' +
      '<img src="' + esc(Data.auImage(auction.coverSeed, 800, 450)) + '" alt="' + esc(auction.title) + '" loading="lazy" class="aspect-[16/9] w-full object-cover"/>' +
      '<span class="absolute left-3 top-3">' + auctionStatusPill(auction.status) + '</span></a>' +
      '<div class="flex min-w-0 flex-1 flex-col p-5">' +
      '<a href="' + href + '" class="min-w-0"><h3 class="line-clamp-2 text-lg font-semibold text-heading transition group-hover:text-brand-600 dark:group-hover:text-brand-400">' + esc(auction.title) + '</h3></a>' +
      '<p class="mt-2 line-clamp-2 text-sm text-muted">' + esc(auction.description) + '</p>' +
      '<dl class="mt-4 grid grid-cols-2 gap-3 text-xs">' +
      cell(t('auctions.opensAt'), fmtDate(auction.opensAt)) +
      cell(t('auctions.closesAt'), fmtDate(auction.closesAt)) +
      cell(t('auctions.auctioneer'), auctioneer ? auctioneer.name : '—') +
      cell(t('auctions.commission'), auction.commissionPercent + '%') +
      '</dl>' +
      '<div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-themed pt-4">' +
      '<span class="inline-flex items-center gap-1.5 text-xs text-muted">' + icon('package', { size: 14 }) + esc(t('common.lotsCount', { count: count })) + '</span>' +
      timer + '</div>' +
      '<a href="' + href + '" class="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600">' +
      esc(t('auctions.view')) + icon('arrow-right', { size: 15 }) + '</a></div></div>'
    );
  }

  function categoryCard(category, count) {
    return (
      '<a href="leiloes.html?categoria=' + encodeURIComponent(category.slug) + '" class="surface-card group flex items-center gap-4 rounded-2xl border p-4 transition hover:shadow-theme-md">' +
      '<span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl" style="background-color:' + esc(category.color) + '1f;color:' + esc(category.color) + '">' +
      icon(category.icon, { size: 22 }) + '</span>' +
      '<span class="min-w-0 flex-1">' +
      '<span class="block truncate font-semibold text-heading transition group-hover:text-brand-600 dark:group-hover:text-brand-400">' + esc(category.name) + '</span>' +
      '<span class="block text-xs text-muted">' + esc(t('home.categories.lots', { count: count })) + '</span></span>' +
      icon('chevron-right', { size: 16, className: 'shrink-0 text-gray-400' }) + '</a>'
    );
  }

  /** "Marina Duarte" vira "M***a D***e" na vitrine pública. */
  function maskName(name) {
    return name
      .split(' ')
      .map((part) => (part.length <= 2 ? part : part[0] + '***' + part[part.length - 1]))
      .join(' ');
  }

  /** bidHistory(lotId, { mask, withCanceled, limit, cancelable }) */
  function bidHistory(lotId, opts) {
    opts = opts || {};
    const mask = opts.mask !== false;
    const st = AU.get();
    const list = opts.withCanceled ? Query.allBidsOfLot(st.bids, lotId) : Query.bidsOfLot(st.bids, lotId);
    const rows = opts.limit ? list.slice(0, opts.limit) : list;
    const leading = Query.topBid(st.bids, lotId);
    const leadingId = leading ? leading.id : null;

    if (!rows.length) {
      return emptyState({ icon: 'gavel', title: t('lot.historyEmpty'), description: t('lot.historyEmptyDesc') });
    }

    return (
      '<ul class="divide-y divide-themed">' +
      rows
        .map((bid) => {
          const bidder = Query.bidderById(st.bidders, bid.bidderId);
          const mine = bid.bidderId === AU.VISITOR_BIDDER_ID;
          const name = bidder ? (mask && !mine ? maskName(bidder.name) : bidder.name) : '—';
          return (
            '<li class="flex items-center gap-3 py-3">' +
            avatar(bidder && bidder.avatar, bidder && bidder.name, 'sm') +
            '<div class="min-w-0 flex-1">' +
            '<p class="flex flex-wrap items-center gap-1.5 text-sm font-medium text-heading">' +
            '<span class="truncate">' + esc(name) + '</span>' +
            (mine ? badge(t('lot.you'), 'brand') : '') +
            (bid.auto
              ? '<span class="inline-flex items-center gap-1 text-xs font-normal text-muted">' + icon('zap', { size: 12 }) + esc(t('lot.auto')) + '</span>'
              : '') +
            '</p><p class="text-xs text-muted">' + esc(fmtDateTime(bid.at)) + '</p></div>' +
            '<div class="shrink-0 text-right">' +
            '<p class="text-sm font-semibold ' + (bid.canceled ? 'text-muted line-through' : 'text-heading') + '">' + esc(fmtCurrency(bid.amount)) + '</p>' +
            (bid.canceled
              ? '<span class="text-xs text-error-500">' + esc(t('lot.canceled')) + '</span>'
              : bid.id === leadingId
                ? '<span class="text-xs font-medium text-success-600">' + esc(t('lot.leading')) + '</span>'
                : '') +
            '</div>' +
            (opts.cancelable && !bid.canceled
              ? '<button type="button" data-cancel-bid="' + bid.id + '" title="' + esc(t('lotEditor.bids.cancel')) + '" aria-label="' + esc(t('lotEditor.bids.cancel')) +
                '" class="shrink-0 rounded-lg border border-themed p-2 text-muted transition hover:border-error-300 hover:text-error-500">' +
                icon('ban', { size: 15 }) + '</button>'
              : '') +
            '</li>'
          );
        })
        .join('') +
      '</ul>'
    );
  }

  /** Galeria do lote: foto grande, setas e miniaturas. `index` vem da página. */
  function lotGallery(seeds, alt, index) {
    const list = seeds && seeds.length ? seeds : ['lote-sem-foto'];
    const current = Math.min(Math.max(0, index || 0), list.length - 1);
    return (
      '<div>' +
      '<div class="relative overflow-hidden rounded-2xl border border-themed">' +
      '<img src="' + esc(Data.auImage(list[current], 1200, 800)) + '" alt="' + esc(alt) + '" class="aspect-[3/2] w-full object-cover"/>' +
      (list.length > 1
        ? '<button type="button" data-gallery="prev" aria-label="' + esc(t('common.previous')) + '" class="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-gray-700 backdrop-blur transition hover:bg-white dark:bg-gray-900/80 dark:text-gray-100">' +
          icon('chevron-left', { size: 18 }) + '</button>' +
          '<button type="button" data-gallery="next" aria-label="' + esc(t('common.next')) + '" class="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-gray-700 backdrop-blur transition hover:bg-white dark:bg-gray-900/80 dark:text-gray-100">' +
          icon('chevron-right', { size: 18 }) + '</button>' +
          '<span class="absolute bottom-3 right-3 rounded-full bg-gray-900/70 px-2.5 py-1 text-xs font-medium text-white">' + (current + 1) + '/' + list.length + '</span>'
        : '') +
      '</div>' +
      (list.length > 1
        ? '<div class="no-scrollbar mt-3 flex gap-3 overflow-x-auto">' +
          list
            .map((seed, i) =>
              '<button type="button" data-gallery-index="' + i + '" aria-label="' + esc(t('lot.gallery') + ' ' + (i + 1)) +
              '" class="shrink-0 overflow-hidden rounded-xl border-2 transition ' +
              (i === current ? 'border-brand-500' : 'border-transparent opacity-70 hover:opacity-100') + '">' +
              '<img src="' + esc(Data.auImage(seed, 200, 150)) + '" alt="" loading="lazy" class="h-16 w-24 object-cover"/></button>'
            )
            .join('') +
          '</div>'
        : '') +
      '</div>'
    );
  }

  // ---- Cascas -------------------------------------------------------------

  const PUBLIC_LINKS = [
    { href: 'index.html', key: 'nav.home', match: ['index.html', ''] },
    { href: 'leiloes.html', key: 'nav.auctions', match: ['leiloes.html', 'leilao.html', 'lote.html'] },
    { href: 'meus-lances.html', key: 'nav.myBids', match: ['meus-lances.html'] },
    { href: 'como-funciona.html', key: 'nav.howItWorks', match: ['como-funciona.html'] },
  ];

  function currentFile() {
    const file = location.pathname.split('/').pop();
    return file || 'index.html';
  }

  function langDropdown(id) {
    const current = I18n.LANGUAGES.find((l) => l.code === lang()) || I18n.LANGUAGES[0];
    return (
      '<div class="relative" data-menu-root>' +
      '<button type="button" data-menu-toggle="' + id + '" aria-label="Language" title="' + esc(current.label) +
      '" class="flex h-10 w-10 items-center justify-center rounded-full border border-themed text-base hover:bg-gray-50 dark:hover:bg-gray-800">' +
      '<span aria-hidden="true">' + current.flag + '</span></button>' +
      '<div id="' + id + '" class="surface-card absolute right-0 z-50 mt-3 hidden w-44 rounded-xl border py-1 shadow-theme-lg">' +
      I18n.LANGUAGES.map(
        (l) =>
          '<button type="button" data-lang="' + l.code + '" class="flex w-full items-center gap-2 px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 ' +
          (l.code === current.code ? 'font-medium text-brand-600' : 'text-body') + '">' +
          '<span aria-hidden="true">' + l.flag + '</span>' + esc(l.label) +
          (l.code === current.code ? icon('check', { size: 14, className: 'ml-auto' }) : '') + '</button>'
      ).join('') +
      '</div></div>'
    );
  }

  function renderPublicNavbar() {
    const st = AU.get();
    const myCount = Query.myLots(st.lots, st.bids, AU.VISITOR_BIDDER_ID).length;
    const file = currentFile();
    const dark = State.get().darkMode;
    const authed = Auth.isAuthenticated();

    const nav = PUBLIC_LINKS.map((l) => {
      const active = l.match.indexOf(file) !== -1;
      return (
        '<a href="' + l.href + '" class="rounded-lg px-3 py-2 text-sm font-medium transition ' +
        (active ? 'text-brand-600 dark:text-brand-400' : 'text-body hover:text-heading') + '">' +
        esc(t(l.key)) +
        (l.href === 'meus-lances.html' && myCount > 0
          ? '<span class="ml-1.5 rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">' + myCount + '</span>'
          : '') +
        '</a>'
      );
    }).join('');

    const actions = authed
      ? '<a href="app.html" class="hidden h-10 items-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 sm:flex">' + esc(t('nav.dashboard')) + '</a>'
      : '<a href="login.html" class="hidden h-10 items-center rounded-lg border border-themed px-4 text-sm font-medium text-body transition hover:bg-gray-50 dark:hover:bg-gray-800 sm:flex">' + esc(t('nav.login')) + '</a>' +
        '<a href="registro.html" class="hidden h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 sm:flex">' +
        icon('user', { size: 16 }) + esc(t('nav.register')) + '</a>';

    const mobileActions = authed
      ? '<a href="app.html" class="flex h-11 items-center justify-center rounded-lg bg-brand-500 text-sm font-medium text-white">' + esc(t('nav.dashboard')) + '</a>'
      : '<a href="login.html" class="flex h-11 items-center justify-center rounded-lg border border-themed text-sm font-medium text-body">' + esc(t('nav.login')) + '</a>' +
        '<a href="registro.html" class="flex h-11 items-center justify-center rounded-lg bg-brand-500 text-sm font-medium text-white">' + esc(t('nav.register')) + '</a>';

    return (
      '<header id="public-navbar" class="sticky top-0 z-40 border-b border-transparent bg-transparent transition-colors">' +
      '<div class="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">' +
      '<a href="index.html" class="flex shrink-0 items-center gap-2.5">' +
      '<span class="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white shadow-theme-md">' + icon('gavel', { size: 18 }) + '</span>' +
      '<span class="text-lg font-bold text-heading">' + esc(t('brand')) + '</span></a>' +
      '<nav class="ml-6 hidden items-center gap-1 lg:flex">' + nav + '</nav>' +
      '<div class="ml-auto flex items-center gap-1 sm:gap-2">' +
      '<button type="button" data-toggle-dark aria-label="' + esc(t('common.theme')) + '" class="flex h-10 w-10 items-center justify-center rounded-full border border-themed text-body transition hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon(dark ? 'sun' : 'moon', { size: 18 }) + '</button>' +
      langDropdown('lang-menu-public') + actions +
      '<button type="button" data-toggle-mobile-nav aria-label="Menu" class="flex h-10 w-10 items-center justify-center rounded-lg text-body lg:hidden">' +
      icon('menu', { size: 22 }) + '</button>' +
      '</div></div>' +
      '<div id="mobile-nav" class="surface-card hidden border-t border-themed lg:hidden">' +
      '<nav class="flex flex-col gap-1 px-4 py-4 sm:px-6">' +
      PUBLIC_LINKS.map(
        (l) => '<a href="' + l.href + '" class="rounded-lg px-3 py-2.5 text-sm font-medium text-body hover:bg-gray-50 dark:hover:bg-gray-800">' + esc(t(l.key)) + '</a>'
      ).join('') +
      '<div class="mt-2 flex flex-col gap-2 border-t border-themed pt-3">' + mobileActions + '</div>' +
      '</nav></div></header>'
    );
  }

  function renderPublicFooter() {
    const categories = AU.get().categories;
    const year = new Date().getFullYear();
    const link = (href, label) => '<a href="' + href + '" class="text-muted transition hover:text-brand-600">' + esc(label) + '</a>';

    return (
      '<footer class="surface-card border-t border-themed">' +
      '<div class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">' +
      '<div class="flex flex-col items-start justify-between gap-8 lg:flex-row"><div class="max-w-sm">' +
      '<a href="index.html" class="flex items-center gap-2.5">' +
      '<span class="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white">' + icon('gavel', { size: 18 }) + '</span>' +
      '<span class="text-lg font-bold text-heading">' + esc(t('brand')) + '</span></a>' +
      '<p class="mt-4 text-sm text-muted">' + esc(t('footer.tagline')) + '</p></div>' +
      '<div class="flex flex-wrap gap-x-10 gap-y-2 text-sm">' +
      link('leiloes.html', t('nav.auctions')) +
      categories.slice(0, 4).map((c) => link('leiloes.html?categoria=' + encodeURIComponent(c.slug), c.name)).join('') +
      link('como-funciona.html', t('nav.howItWorks')) +
      link('meus-lances.html', t('nav.myBids')) +
      '</div></div>' +
      '<div class="mt-10 flex flex-col items-center justify-between gap-4 border-t border-themed pt-6 sm:flex-row">' +
      '<p class="text-xs text-muted">© ' + year + ' ' + esc(t('brand')) + '. ' + esc(t('footer.rights')) + '</p>' +
      '<div class="flex flex-wrap items-center justify-center gap-4 text-xs text-muted">' +
      '<a href="como-funciona.html" class="hover:text-brand-500">' + esc(t('footer.notice')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.privacy')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.terms')) + '</a>' +
      '</div></div></div></footer>'
    );
  }

  const APP_SECTIONS = [
    {
      titleKey: 'appNav.operationSection',
      items: [
        { href: 'app.html', labelKey: 'appNav.dashboard', icon: 'dashboard' },
        { href: 'app-leiloes.html', labelKey: 'appNav.auctions', icon: 'gavel' },
        { href: 'app-arremates.html', labelKey: 'appNav.awards', icon: 'award' },
      ],
    },
    {
      titleKey: 'appNav.catalogSection',
      items: [
        { href: 'app-lotes.html', labelKey: 'appNav.lots', icon: 'package', match: ['app-lotes.html', 'app-lote.html'] },
        { href: 'app-participantes.html', labelKey: 'appNav.bidders', icon: 'users' },
      ],
    },
    {
      titleKey: 'appNav.accountSection',
      items: [{ href: 'app-configuracoes.html', labelKey: 'appNav.settings', icon: 'settings' }],
    },
  ];

  function renderSidebar() {
    const ui = State.get();
    const st = AU.get();
    const live = Query.liveLots(st.lots, st.auctions).length;
    const file = currentFile();
    const collapsed = ui.sidebarCollapsed;

    const navClass = (active) =>
      'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ' +
      (collapsed ? 'justify-center ' : '') +
      (active ? 'is-sidebar-active' : 'is-sidebar-inactive');

    return (
      '<aside id="app-sidebar" style="width:' + (collapsed ? '90px' : '280px') + '"' +
      ' class="surface-sidebar fixed left-0 top-0 z-50 flex h-screen flex-col overflow-y-hidden border-r px-4 transition-[transform,width] duration-300 lg:static lg:translate-x-0 ' +
      (ui.sidebarMobileOpen ? 'translate-x-0' : '-translate-x-full') + '">' +
      '<div class="flex items-center pb-6 pt-7 ' + (collapsed ? 'justify-center' : 'justify-between') + '">' +
      '<a href="app.html" class="flex items-center gap-2.5">' +
      '<span class="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white shadow-theme-sm">' + icon('gavel', { size: 18 }) + '</span>' +
      (collapsed ? '' : '<span data-brand-text class="text-lg font-semibold">' + esc(t('brand')) + '</span>') + '</a>' +
      (collapsed
        ? ''
        : '<button type="button" data-toggle-sidebar title="' + esc(t('appNav.collapse')) +
          '" class="is-sidebar-inactive hidden h-8 w-8 items-center justify-center rounded-lg border border-themed lg:flex">' +
          icon('chevron-right', { size: 14, className: 'rotate-180' }) + '</button>') +
      '</div>' +
      '<div class="no-scrollbar flex flex-col gap-5 overflow-y-auto pb-4">' +
      APP_SECTIONS.map(
        (section) =>
          '<nav>' +
          (collapsed ? '' : '<h3 class="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider">' + esc(t(section.titleKey)) + '</h3>') +
          '<ul class="flex flex-col gap-1">' +
          section.items
            .map((item) => {
              const active = (item.match || [item.href]).indexOf(file) !== -1;
              return (
                '<li><a href="' + item.href + '" class="' + navClass(active) + '"' +
                (collapsed ? ' title="' + esc(t(item.labelKey)) + '"' : '') + '>' +
                icon(item.icon, { size: 20 }) +
                (collapsed ? '' : '<span class="min-w-0 flex-1 truncate">' + esc(t(item.labelKey)) + '</span>') +
                (!collapsed && item.href === 'app-lotes.html' && live > 0
                  ? '<span class="rounded-full bg-success-500 px-2 py-0.5 text-[11px] font-semibold text-white">' + live + '</span>'
                  : '') +
                '</a></li>'
              );
            })
            .join('') +
          '</ul></nav>'
      ).join('') +
      '</div>' +
      '<div class="mt-auto space-y-3 border-t border-themed py-4">' +
      (collapsed
        ? ''
        : '<div class="rounded-xl bg-brand-50 p-4 dark:bg-brand-500/10">' +
          '<p class="text-xs font-medium text-muted">' + esc(t('appNav.liveTitle')) + '</p>' +
          '<p class="mt-0.5 text-sm font-semibold text-heading">' + esc(t('appNav.liveDesc', { count: live })) + '</p>' +
          '<a href="app-lotes.html" class="mt-3 flex h-9 w-full items-center justify-center rounded-lg bg-brand-500 text-xs font-medium text-white transition hover:bg-brand-600">' +
          esc(t('appNav.openLive')) + '</a></div>') +
      '<button type="button" data-logout class="' + navClass(false) + ' w-full"' + (collapsed ? ' title="' + esc(t('appNav.logout')) + '"' : '') + '>' +
      icon('logout', { size: 20 }) + (collapsed ? '' : '<span>' + esc(t('appNav.logout')) + '</span>') + '</button>' +
      '</div></aside>'
    );
  }

  function renderTopbar() {
    const user = Auth.getUser();
    const dark = State.get().darkMode;
    const st = AU.get();

    const notifications = [];
    Query.recentBids(st.bids, 2).forEach((bid) => {
      const lot = Query.lotById(st.lots, bid.lotId);
      if (!lot) return;
      notifications.push({ text: t('notifications.newBid', { name: lot.title }), time: fmtDateTime(bid.at) });
    });
    Query.closingSoon(st.lots, st.auctions, 1).forEach((lot) => {
      notifications.push({ text: t('notifications.lotClosing', { name: lot.title }), time: fmtDateTime(lot.closesAt) });
    });

    const userInitials = user ? initials(user.name) : '?';

    return (
      '<header class="surface-header sticky top-0 z-30 flex w-full border-b">' +
      '<div class="flex flex-grow items-center justify-between gap-4 px-4 py-3 md:px-6 2xl:px-10">' +
      '<div class="flex items-center gap-3">' +
      '<button type="button" data-toggle-sidebar-any aria-label="Toggle sidebar" class="flex h-10 w-10 items-center justify-center rounded-lg border border-themed text-muted hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('menu', { size: 20 }) + '</button>' +
      '<a href="app-lotes.html" class="hidden h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition hover:bg-brand-600 sm:flex">' +
      icon('plus', { size: 18 }) + esc(t('appNav.newLot')) + '</a></div>' +
      '<div class="flex items-center gap-2">' +
      langDropdown('lang-menu-app') +
      '<button type="button" data-toggle-dark aria-label="' + esc(t('common.theme')) + '" class="flex h-10 w-10 items-center justify-center rounded-full border border-themed text-muted hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon(dark ? 'sun' : 'moon', { size: 18 }) + '</button>' +
      '<div class="relative" data-menu-root>' +
      '<button type="button" data-menu-toggle="notif-menu" aria-label="' + esc(t('appNav.notifications')) +
      '" class="relative flex h-10 w-10 items-center justify-center rounded-full border border-themed text-muted hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('bell', { size: 18 }) +
      (notifications.length
        ? '<span class="absolute right-1.5 top-1.5 flex h-2 w-2">' +
          '<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-error-400 opacity-75"></span>' +
          '<span class="relative inline-flex h-2 w-2 rounded-full bg-error-500"></span></span>'
        : '') +
      '</button>' +
      '<div id="notif-menu" class="surface-card absolute right-0 z-50 mt-3 hidden w-80 max-w-[calc(100vw-2rem)] rounded-xl border shadow-theme-lg">' +
      '<div class="flex items-center justify-between border-b border-themed px-4 py-3">' +
      '<p class="text-sm font-semibold text-heading">' + esc(t('appNav.notifications')) + '</p></div>' +
      '<ul class="max-h-72 divide-y divide-themed overflow-y-auto">' +
      (notifications.length
        ? notifications
            .map(
              (n) =>
                '<li class="flex gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800">' +
                '<span class="mt-1 flex h-2 w-2 shrink-0 rounded-full bg-brand-500"></span>' +
                '<div class="min-w-0 flex-1"><p class="text-sm font-medium text-heading">' + esc(n.text) + '</p>' +
                '<p class="text-xs text-muted">' + esc(n.time) + '</p></div></li>'
            )
            .join('')
        : '<li class="px-4 py-6 text-center text-sm text-muted">' + esc(t('common.noResults')) + '</li>') +
      '</ul></div></div>' +
      '<div class="relative" data-menu-root>' +
      '<button type="button" data-menu-toggle="user-menu" class="ml-1 flex items-center gap-3">' +
      '<span class="hidden text-right lg:block">' +
      '<span class="block text-sm font-medium text-heading">' + esc(user ? user.name : '—') + '</span>' +
      '<span class="block text-xs text-muted">' + esc(user ? user.role : '—') + '</span></span>' +
      '<span class="flex h-10 w-10 items-center justify-center rounded-full bg-brand-500 font-semibold text-white">' + esc(userInitials) + '</span>' +
      icon('chevron-down', { size: 16, className: 'text-muted' }) + '</button>' +
      '<div id="user-menu" class="surface-card absolute right-0 z-50 mt-3 hidden w-56 rounded-xl border shadow-theme-lg">' +
      '<div class="border-b border-themed px-4 py-3">' +
      '<p class="truncate text-sm font-medium text-heading">' + esc(user ? user.name : '—') + '</p>' +
      '<p class="truncate text-xs text-muted">' + esc(user ? user.email : '') + '</p></div>' +
      '<ul class="py-1">' +
      '<li><a href="app-configuracoes.html" class="flex items-center gap-2 px-4 py-2 text-sm text-body hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('settings', { size: 16 }) + esc(t('appNav.settings')) + '</a></li>' +
      '<li><a href="index.html" class="flex items-center gap-2 px-4 py-2 text-sm text-body hover:bg-gray-50 dark:hover:bg-gray-800">' +
      icon('globe', { size: 16 }) + esc(t('appNav.viewSite')) + '</a></li></ul>' +
      '<div class="border-t border-themed py-1">' +
      '<button type="button" data-logout class="flex w-full items-center gap-2 px-4 py-2 text-sm text-error-600 hover:bg-error-50 dark:hover:bg-error-500/10">' +
      icon('logout', { size: 16 }) + esc(t('appNav.logout')) + '</button></div>' +
      '</div></div></div></div></header>'
    );
  }

  function renderAppFooter() {
    const year = new Date().getFullYear();
    return (
      '<footer class="surface-header border-t px-4 py-4 md:px-6 2xl:px-10">' +
      '<div class="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">' +
      '<p class="text-xs text-muted">© ' + year + ' ' + esc(t('brand')) + '. ' + esc(t('footer.rights')) + '</p>' +
      '<div class="flex flex-wrap items-center gap-4 text-xs text-muted">' +
      '<a href="como-funciona.html" class="hover:text-brand-500">' + esc(t('footer.notice')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.help')) + '</a>' +
      '<a href="#" class="hover:text-brand-500">' + esc(t('footer.privacy')) + '</a>' +
      '</div></div></footer>'
    );
  }

  // ---- Toasts e banner de cookies -----------------------------------------

  const TOAST_STYLE = {
    success: { border: 'border-success-200 dark:border-success-500/30', icon: 'check', color: 'text-success-500' },
    error: { border: 'border-error-200 dark:border-error-500/30', icon: 'x', color: 'text-error-500' },
    warning: { border: 'border-warning-200 dark:border-warning-500/30', icon: 'bell', color: 'text-warning-500' },
    info: { border: 'border-blue-light-200 dark:border-blue-light-500/30', icon: 'bell', color: 'text-blue-light-500' },
  };

  function renderToasts() {
    const box = document.getElementById('toast-stack');
    if (!box) return;
    box.innerHTML = State.get()
      .toasts.map((toast) => {
        const s = TOAST_STYLE[toast.type] || TOAST_STYLE.info;
        return (
          '<div class="pointer-events-auto flex w-80 max-w-[calc(100vw-2rem)] items-start gap-3 rounded-lg border bg-white p-4 shadow-theme-md dark:bg-gray-dark ' + s.border + '">' +
          icon(s.icon, { size: 20, className: s.color }) +
          '<div class="min-w-0 flex-1"><p class="text-sm font-medium text-heading">' + esc(toast.message) + '</p></div>' +
          '<button type="button" data-dismiss-toast="' + toast.id + '" class="shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">' +
          icon('x', { size: 16 }) + '</button></div>'
        );
      })
      .join('');
  }

  /** Banner de cookies em z-[60]: acima do conteúdo, abaixo de modal e toasts. */
  function renderCookieBanner() {
    const box = document.getElementById('cookie-banner');
    if (!box) return;
    if (!State.get().showCookieBanner) {
      box.innerHTML = '';
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML =
      '<div class="surface-card mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border p-5 shadow-theme-xl sm:flex-row sm:items-center">' +
      '<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500 dark:bg-brand-500/15">' + icon('cookie', { size: 22 }) + '</span>' +
      '<div class="min-w-0 flex-1">' +
      '<p class="text-sm font-semibold text-heading">' + esc(t('cookie.title')) + '</p>' +
      '<p class="mt-0.5 text-xs text-muted">' + esc(t('cookie.desc')) +
      ' <a href="#" class="font-medium text-brand-500 hover:text-brand-600">' + esc(t('cookie.policy')) + '</a></p></div>' +
      '<div class="flex shrink-0 items-center gap-2">' +
      '<button type="button" data-cookie="decline" class="focus-ring rounded-lg border border-themed px-4 py-2 text-sm font-medium text-body transition hover:bg-gray-50 dark:hover:bg-gray-800">' + esc(t('cookie.decline')) + '</button>' +
      '<button type="button" data-cookie="accept" class="focus-ring rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600">' + esc(t('cookie.accept')) + '</button>' +
      '</div></div>';
  }

  // ---- Montagem das cascas -------------------------------------------------

  function buildPublicShell() {
    document.body.innerHTML =
      '<div class="flex min-h-screen flex-col overflow-x-hidden" style="background-color:var(--tx-body-bg)">' +
      '<div id="navbar-slot"></div>' +
      '<main class="flex-1"><div id="page"></div></main>' +
      '<div id="footer-slot"></div></div>' +
      '<div id="toast-stack" class="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col gap-2"></div>' +
      '<div id="cookie-banner" class="fixed inset-x-0 bottom-0 z-[60] hidden p-4"></div>';
    document.getElementById('navbar-slot').innerHTML = renderPublicNavbar();
    document.getElementById('footer-slot').innerHTML = renderPublicFooter();
    bindNavbarScroll();
  }

  function buildAppShell() {
    document.body.innerHTML =
      '<div class="flex h-screen overflow-hidden" style="background-color:var(--tx-body-bg)">' +
      '<div id="sidebar-slot"></div>' +
      '<div id="sidebar-backdrop" class="fixed inset-0 z-40 hidden bg-gray-900/50 lg:hidden"></div>' +
      '<div id="app-scroll" class="relative flex flex-1 flex-col overflow-y-auto overflow-x-hidden">' +
      '<div id="topbar-slot"></div>' +
      '<main class="flex-1"><div class="mx-auto max-w-screen-2xl p-4 md:p-6 2xl:p-10"><div id="page"></div></div></main>' +
      '<div id="footer-slot"></div></div></div>' +
      '<div id="toast-stack" class="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col gap-2"></div>' +
      '<div id="cookie-banner" class="fixed inset-x-0 bottom-0 z-[60] hidden p-4"></div>';
    document.getElementById('sidebar-slot').innerHTML = renderSidebar();
    document.getElementById('topbar-slot').innerHTML = renderTopbar();
    document.getElementById('footer-slot').innerHTML = renderAppFooter();
  }

  function buildBlankShell() {
    document.body.innerHTML =
      '<div class="min-h-screen overflow-x-hidden" style="background-color:var(--tx-body-bg)"><div id="page"></div></div>' +
      '<div id="toast-stack" class="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col gap-2"></div>';
  }

  function updateShell() {
    const slotNav = document.getElementById('navbar-slot');
    if (slotNav) {
      slotNav.innerHTML = renderPublicNavbar();
      bindNavbarScroll();
    }
    const slotFooter = document.getElementById('footer-slot');
    if (slotFooter) slotFooter.innerHTML = shell === 'app' ? renderAppFooter() : renderPublicFooter();
    const slotSidebar = document.getElementById('sidebar-slot');
    if (slotSidebar) slotSidebar.innerHTML = renderSidebar();
    const slotTop = document.getElementById('topbar-slot');
    if (slotTop) slotTop.innerHTML = renderTopbar();
    const backdrop = document.getElementById('sidebar-backdrop');
    if (backdrop) backdrop.classList.toggle('hidden', !State.get().sidebarMobileOpen);
  }

  let scrolled = false;
  function bindNavbarScroll() {
    const header = document.getElementById('public-navbar');
    if (!header) return;
    const apply = () => {
      const isDown = (window.scrollY || 0) > 8;
      if (isDown === scrolled && header.dataset.bound === '1') return;
      scrolled = isDown;
      header.className =
        'sticky top-0 z-40 border-b transition-colors ' +
        (isDown ? 'surface-header border-themed backdrop-blur' : 'border-transparent bg-transparent');
    };
    apply();
    if (header.dataset.bound === '1') return;
    header.dataset.bound = '1';
    window.addEventListener('scroll', apply, { passive: true });
  }

  // ---- Re-render ----------------------------------------------------------

  let rerenderQueued = false;

  /**
   * Redesenha a página inteira preservando rolagem, foco e seleção do campo
   * ativo. É isso que permite digitar na busca ou na caixa de lance sem perder
   * o cursor quando o store muda.
   */
  function rerender() {
    if (typeof global.renderPage !== 'function') return;

    const active = document.activeElement;
    const focusId = active && active.id ? active.id : null;
    let selStart = null;
    let selEnd = null;
    try {
      selStart = active.selectionStart;
      selEnd = active.selectionEnd;
    } catch (_) {}

    const scroller = document.getElementById('app-scroll');
    const scrollTop = scroller ? scroller.scrollTop : window.scrollY;

    updateShell();
    global.renderPage();
    I18n.apply(document);
    refreshCountdowns();
    renderToasts();
    renderCookieBanner();

    if (focusId) {
      const el = document.getElementById(focusId);
      if (el && typeof el.focus === 'function') {
        el.focus({ preventScroll: true });
        if (selStart != null) {
          try {
            el.setSelectionRange(selStart, selEnd);
          } catch (_) {}
        }
      }
    }
    if (scroller) scroller.scrollTop = scrollTop;
    else window.scrollTo(0, scrollTop);
  }

  function queueRerender() {
    if (rerenderQueued) return;
    rerenderQueued = true;
    Promise.resolve().then(() => {
      rerenderQueued = false;
      rerender();
    });
  }

  // ---- Menus e cliques globais --------------------------------------------

  function closeAllMenus(except) {
    document.querySelectorAll('[data-menu-toggle]').forEach((btn) => {
      const id = btn.getAttribute('data-menu-toggle');
      if (id === except) return;
      const menu = document.getElementById(id);
      if (menu) menu.classList.add('hidden');
    });
  }

  function handleClick(e) {
    const target = e.target;

    const menuBtn = target.closest('[data-menu-toggle]');
    if (menuBtn) {
      const id = menuBtn.getAttribute('data-menu-toggle');
      const menu = document.getElementById(id);
      closeAllMenus(id);
      if (menu) menu.classList.toggle('hidden');
      return;
    }
    if (!target.closest('[data-menu-root]')) closeAllMenus();

    const langBtn = target.closest('[data-lang]');
    if (langBtn) {
      I18n.setLang(langBtn.getAttribute('data-lang')).then(() => {
        closeAllMenus();
        rerender();
      });
      return;
    }

    if (target.closest('[data-toggle-dark]')) {
      State.toggleDarkMode();
      return;
    }

    if (target.closest('[data-toggle-mobile-nav]')) {
      const nav = document.getElementById('mobile-nav');
      const btn = target.closest('[data-toggle-mobile-nav]');
      if (nav) {
        nav.classList.toggle('hidden');
        btn.innerHTML = icon(nav.classList.contains('hidden') ? 'menu' : 'x', { size: 22 });
      }
      return;
    }

    if (target.closest('[data-toggle-sidebar]')) {
      State.toggleSidebar();
      return;
    }
    if (target.closest('[data-toggle-sidebar-any]')) {
      if (window.innerWidth < 1024) State.toggleSidebarMobile();
      else State.toggleSidebar();
      return;
    }
    if (target.id === 'sidebar-backdrop') {
      State.toggleSidebarMobile(false);
      return;
    }

    if (target.closest('[data-logout]')) {
      Auth.logout();
      location.href = 'login.html';
      return;
    }

    const watchBtn = target.closest('[data-watch]');
    if (watchBtn) {
      e.preventDefault();
      const lotId = Number(watchBtn.getAttribute('data-watch'));
      const wasActive = Watch.isWatched(lotId);
      Watch.toggleWatch(lotId);
      State.notify(wasActive ? t('lot.watchRemoved') : t('lot.watchAdded'), wasActive ? 'info' : 'success');
      queueRerender();
      return;
    }

    const dismiss = target.closest('[data-dismiss-toast]');
    if (dismiss) {
      State.dismissToast(Number(dismiss.getAttribute('data-dismiss-toast')));
      return;
    }

    const cookie = target.closest('[data-cookie]');
    if (cookie) {
      if (cookie.getAttribute('data-cookie') === 'accept') State.acceptCookies();
      else State.declineCookies();
      return;
    }

    const modalClose = target.closest('[data-modal-close]');
    if (modalClose) {
      closeModal(modalClose.getAttribute('data-modal-close'));
      return;
    }
    if (target.hasAttribute && target.hasAttribute('data-modal-backdrop')) {
      closeModal(target.getAttribute('data-modal-backdrop'));
      return;
    }
  }

  /** Modais moram no DOM da página; abrir/fechar é responsabilidade do chamador. */
  const modalCloseHandlers = {};

  function onModalClose(id, cb) {
    modalCloseHandlers[id] = cb;
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
    document.body.style.overflow = '';
    if (modalCloseHandlers[id]) modalCloseHandlers[id]();
  }

  function openModal(html) {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    const node = holder.firstElementChild;
    document.body.appendChild(node);
    document.body.style.overflow = 'hidden';
    I18n.apply(node);
    return node;
  }

  // ---- Arranque ------------------------------------------------------------

  let shell = 'public';

  function start() {
    shell = document.body.getAttribute('data-shell') || 'public';

    if (shell === 'app' && !Auth.requireAuth()) return;

    if (shell === 'app') buildAppShell();
    else if (shell === 'blank') buildBlankShell();
    else buildPublicShell();

    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = document.querySelector('[data-modal-backdrop]');
      if (open) closeModal(open.getAttribute('data-modal-backdrop'));
      closeAllMenus();
    });

    // Toda mutação do domínio ou da interface redesenha a página.
    AU.subscribe(queueRerender);
    Watch.subscribe(() => {});
    State.subscribe(() => {
      renderToasts();
      renderCookieBanner();
      queueRerender();
    });

    if (typeof global.renderPage === 'function') global.renderPage();
    I18n.apply(document);
    renderToasts();
    renderCookieBanner();
    refreshCountdowns();

    // Banner de cookies na primeira visita, como no React.
    if (!State.get().cookiesAccepted) setTimeout(() => State.openCookieBanner(), 800);

    /* O ÚNICO temporizador da página: move todos os cronômetros e encerra os
       lotes vencidos. `settleDue` só emite quando algo realmente mudou, então
       o re-render não acontece a cada segundo. */
    Ticker.subscribe((nowMs) => {
      refreshCountdowns(nowMs);
      AU.settleDue(nowMs);
    });
    AU.settleDue(Date.now());

    document.addEventListener('i18n:changed', () => {
      updateShell();
    });
  }

  global.UI = {
    t: t,
    tArr: tArr,
    lang: lang,
    esc: esc,
    icon: icon,
    setTitle: setTitle,
    param: param,
    setParam: setParam,
    fmtCurrency: fmtCurrency,
    fmtCurrencyCompact: fmtCurrencyCompact,
    fmtDate: fmtDate,
    fmtDateTime: fmtDateTime,
    fmtDayMonth: fmtDayMonth,
    fmtNumber: fmtNumber,
    fmtPercent: fmtPercent,
    badge: badge,
    auctionStatusPill: auctionStatusPill,
    lotStatusPill: lotStatusPill,
    paymentPill: paymentPill,
    LOT_KEY: LOT_KEY,
    countdown: countdown,
    refreshCountdowns: refreshCountdowns,
    avatar: avatar,
    initials: initials,
    kpiCard: kpiCard,
    emptyState: emptyState,
    breadcrumb: breadcrumb,
    pageHeader: pageHeader,
    switchToggle: switchToggle,
    filterBar: filterBar,
    filterSelect: filterSelect,
    tabs: tabs,
    modal: modal,
    openModal: openModal,
    closeModal: closeModal,
    onModalClose: onModalClose,
    authShell: authShell,
    chart: chart,
    watchButton: watchButton,
    lotCard: lotCard,
    auctionCard: auctionCard,
    categoryCard: categoryCard,
    bidHistory: bidHistory,
    lotGallery: lotGallery,
    maskName: maskName,
    notify: State.notify,
    notifySuccess: State.notifySuccess,
    notifyError: State.notifyError,
    notifyWarning: State.notifyWarning,
    rerender: rerender,
    queueRerender: queueRerender,
    updateShell: updateShell,
  };

  // O dicionário precisa estar carregado antes do primeiro render.
  I18n.whenReady(start);
})(window);
