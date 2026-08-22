/* ===== Formatação por idioma — porta o src/lib/format.ts do React =====
   O idioma ativo vem do I18n; cada função aceita `lang` explícito para os
   pontos que formatam antes do dicionário carregar. */
(function (global) {
  const LOCALE_MAP = {
    'pt-BR': { locale: 'pt-BR', currency: 'BRL' },
    en: { locale: 'en-US', currency: 'USD' },
    es: { locale: 'es-ES', currency: 'EUR' },
  };

  function cfg(lang) {
    return LOCALE_MAP[lang] || LOCALE_MAP['pt-BR'];
  }

  function formatCurrency(value, lang) {
    const c = cfg(lang);
    return new Intl.NumberFormat(c.locale, {
      style: 'currency',
      currency: c.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }

  function formatCompact(value, lang) {
    const c = cfg(lang);
    return new Intl.NumberFormat(c.locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  }

  function formatDateTime(iso, lang) {
    const c = cfg(lang);
    return new Intl.DateTimeFormat(c.locale, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
  }

  function formatDate(iso, lang) {
    const c = cfg(lang);
    return new Intl.DateTimeFormat(c.locale, { dateStyle: 'medium' }).format(new Date(iso));
  }

  function formatTime(iso, lang) {
    const c = cfg(lang);
    return new Intl.DateTimeFormat(c.locale, { timeStyle: 'short' }).format(new Date(iso));
  }

  function formatDayMonth(iso, lang) {
    const c = cfg(lang);
    return new Intl.DateTimeFormat(c.locale, { day: '2-digit', month: '2-digit' }).format(new Date(iso));
  }

  function formatNumber(value, lang) {
    return new Intl.NumberFormat(cfg(lang).locale).format(value);
  }

  function formatPercent(ratio, lang) {
    return new Intl.NumberFormat(cfg(lang).locale, { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
  }

  function formatCurrencyCompact(value, lang) {
    const c = cfg(lang);
    return new Intl.NumberFormat(c.locale, {
      style: 'currency',
      currency: c.currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }

  /** Valor para um <input type="datetime-local">, ex.: "2026-08-22T15:00". */
  function toInputDateTime(iso) {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return (
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes())
    );
  }

  /** Lê um valor de datetime-local de volta para ISO. */
  function fromInputDateTime(value) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }

  function formatDuration(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return m + 'min';
    if (m === 0) return h + 'h';
    return h + 'h' + String(m).padStart(2, '0');
  }

  global.Format = {
    LOCALE_MAP: LOCALE_MAP,
    formatCurrency: formatCurrency,
    formatCompact: formatCompact,
    formatDateTime: formatDateTime,
    formatDate: formatDate,
    formatTime: formatTime,
    formatDayMonth: formatDayMonth,
    formatNumber: formatNumber,
    formatPercent: formatPercent,
    formatCurrencyCompact: formatCurrencyCompact,
    toInputDateTime: toInputDateTime,
    fromInputDateTime: fromInputDateTime,
    formatDuration: formatDuration,
  };
})(window);
