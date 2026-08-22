/* ===== Consultas do domínio — porta o src/data/query.ts do React =====
   Tudo que a interface mostra sobre preço nasce aqui: preço atual é sempre
   derivado do maior lance não cancelado, nunca gravado no lote; o mínimo do
   próximo lance é preço atual + incremento; a comissão é amount * percent / 100.
   `timeLeft(iso, now)` recebe o "agora" do relógio único da página (Ticker),
   então nenhum cronômetro cria temporizador próprio. */
(function (global) {
  // ---- Lookups ------------------------------------------------------------

  const auctionById = (list, id) => list.find((a) => a.id === id)
  const auctionBySlug = (list, slug) => list.find((a) => a.slug === slug)
  const lotById = (list, id) => list.find((l) => l.id === id)
  const lotBySlug = (list, slug) => list.find((l) => l.slug === slug)
  const bidderById = (list, id) => list.find((b) => b.id === id)
  const categoryById = (list, id) => list.find((c) => c.id === id)
  const categoryBySlug = (list, slug) => list.find((c) => c.slug === slug)
  const auctioneerById = (list, id) => list.find((a) => a.id === id)
  const awardOfLot = (list, lotId) => list.find((a) => a.lotId === lotId)

  // ---- Lances -------------------------------------------------------------

  /** Lances válidos do lote, do mais recente para o mais antigo. */
  function bidsOfLot(bids, lotId) {
    return bids
      .filter((b) => b.lotId === lotId && !b.canceled)
      .sort((a, b) => b.amount - a.amount || b.at.localeCompare(a.at))
  }

  /** Histórico completo do lote, inclusive lances cancelados (área do leiloeiro). */
  function allBidsOfLot(bids, lotId) {
    return bids.filter((b) => b.lotId === lotId).sort((a, b) => b.at.localeCompare(a.at))
  }

  /** Maior lance não cancelado — a origem de todo preço exibido. */
  function topBid(bids, lotId) {
    return bidsOfLot(bids, lotId)[0]
  }

  /** Preço atual: derivado do maior lance válido, nunca gravado no lote. */
  function currentPrice(lot, bids) {
    const top = topBid(bids, lot.id)
    return top ? top.amount : lot.startPrice
  }

  /** Mínimo aceito no próximo lance. */
  function minimumBid(lot, bids) {
    const top = topBid(bids, lot.id)
    return top ? top.amount + lot.increment : lot.startPrice
  }

  function bidCount(bids, lotId) {
    return bids.filter((b) => b.lotId === lotId && !b.canceled).length
  }

  /** Quantos participantes distintos deram lance no lote. */
  function bidderCount(bids, lotId) {
    return new Set(bids.filter((b) => b.lotId === lotId && !b.canceled).map((b) => b.bidderId)).size
  }

  function isWinning(bids, lotId, bidderId) {
    return topBid(bids, lotId)?.bidderId === bidderId
  }

  /** O maior lance alcança o preço de reserva? Lote sem reserva sempre alcança. */
  function reserveMet(lot, bids) {
    if (lot.reservePrice === null) return true
    const top = topBid(bids, lot.id)
    return top ? top.amount >= lot.reservePrice : false
  }

  /**
   * Lote encerrado sem venda porque a reserva não foi atingida — a página avisa
   * o participante sem nunca revelar o valor da reserva.
   */
  function reserveUnmet(lot, bids) {
    return lot.status === 'sem-lance' && lot.reservePrice !== null && bidCount(bids, lot.id) > 0
  }

  /** Comissão do leiloeiro sobre o valor arrematado, arredondada em centavos. */
  function commissionOf(amount, commissionPercent) {
    return Math.round(amount * commissionPercent) / 100
  }

  // ---- Lotes --------------------------------------------------------------

  const byNumber = (a, b) => a.number - b.number

  function lotsOfAuction(lots, auctionId) {
    return lots.filter((l) => l.auctionId === auctionId).sort(byNumber)
  }

  function lotsOfCategory(lots, categoryId) {
    return lots.filter((l) => l.categoryId === categoryId)
  }

  /** Lotes de pregões abertos que ainda aceitam lance. */
  function liveLots(lots, auctions) {
    const open = new Set(auctions.filter((a) => a.status === 'aberto').map((a) => a.id))
    return lots.filter((l) => l.status === 'aberto' && open.has(l.auctionId))
  }

  /** Lotes ao vivo que encerram dentro das próximas `hours` horas. */
  function closingWithin(lots, auctions, hours, now = Date.now()) {
    const limit = now + hours * 3_600_000
    return liveLots(lots, auctions)
      .filter((l) => {
        const t = new Date(l.closesAt).getTime()
        return t > now && t <= limit
      })
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt))
  }

  /** Lotes ao vivo ordenados por quem encerra primeiro. */
  function closingSoon(lots, auctions, limit = 6, now = Date.now()) {
    return liveLots(lots, auctions)
      .filter((l) => new Date(l.closesAt).getTime() > now)
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt))
      .slice(0, limit)
  }

  /** Lotes parecidos: mesma categoria, fora o próprio lote. */
  function similarLots(lots, lot, limit= 4) {
    const same = lots.filter((l) => l.id !== lot.id && l.categoryId === lot.categoryId)
    const rest = lots.filter((l) => l.id !== lot.id && l.categoryId !== lot.categoryId && l.auctionId === lot.auctionId)
    return [...same, ...rest].slice(0, limit)
  }

  function sortLots(lots, bids, sort) {
    const copy = [...lots]
    switch (sort) {
      case 'price-asc':
        return copy.sort((a, b) => currentPrice(a, bids) - currentPrice(b, bids))
      case 'price-desc':
        return copy.sort((a, b) => currentPrice(b, bids) - currentPrice(a, bids))
      case 'bids':
        return copy.sort((a, b) => bidCount(bids, b.id) - bidCount(bids, a.id))
      case 'closing':
        return copy.sort((a, b) => a.closesAt.localeCompare(b.closesAt))
      default:
        return copy.sort(byNumber)
    }
  }

  /** Busca simples por título, descrição e número do lote. */
  function searchLots(lots, term) {
    const q = term.trim().toLowerCase()
    if (!q) return lots
    return lots.filter(
      (l) =>
        l.title.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        String(l.number) === q
    )
  }

  // ---- Pregões ------------------------------------------------------------

  function auctionsByStatus(auctions, status) {
    return auctions.filter((a) => a.status === status)
  }

  /** Pregão em destaque na home: o aberto que encerra primeiro. */
  function featuredAuction(auctions) {
    return auctionsByStatus(auctions, 'aberto').sort((a, b) => a.closesAt.localeCompare(b.closesAt))[0]
  }

  /** Soma dos preços atuais dos lotes de um pregão. */
  function auctionVolume(lots, bids, auctionId) {
    return lotsOfAuction(lots, auctionId).reduce((sum, lot) => sum + currentPrice(lot, bids), 0)
  }

  // ---- Arremates ----------------------------------------------------------

  /** Arremates enriquecidos com lote, pregão, comprador e total (valor + comissão). */
  function awardRows(awards, lots, auctions, bidders) {
    return awards
      .map((award) => {
        const lot = lotById(lots, award.lotId)
        if (!lot) return null
        const auction = auctionById(auctions, lot.auctionId)
        if (!auction) return null
        return {
          award,
          lot,
          auction,
          bidder: bidderById(bidders, award.bidderId),
          total: award.amount + award.commission,
        }
      })
      .filter((row) => row !== null)
      .sort((a, b) => b.award.at.localeCompare(a.award.at))
  }

  /** Últimos arremates, para a vitrine da home. */
  function latestAwards(awards, lots, auctions, bidders, limit= 4) {
    return awardRows(awards, lots, auctions, bidders).slice(0, limit)
  }

  // ---- Meus lances --------------------------------------------------------

  /**
   * Classifica os lotes em que o participante deu lance comparando o lance dele
   * com o maior lance de cada lote: ganhando, coberto ou arrematado.
   */
  function myLots(lots, bids, bidderId) {
    const lotIds = [...new Set(bids.filter((b) => b.bidderId === bidderId && !b.canceled).map((b) => b.lotId))]

    return lotIds
      .map((lotId) => {
        const lot = lotById(lots, lotId)
        const leading = topBid(bids, lotId)
        const myBid = bidsOfLot(bids, lotId).find((b) => b.bidderId === bidderId)
        if (!lot || !leading || !myBid) return null

        const winning = leading.bidderId === bidderId
        const group =
          lot.status === 'arrematado' && winning ? 'arrematado' : winning ? 'ganhando' : 'coberto'
        return { lot, group, myBid, leading }
      })
      .filter((row) => row !== null)
      .sort((a, b) => a.lot.closesAt.localeCompare(b.lot.closesAt))
  }

  function myLotsByGroup(rows, group) {
    return rows.filter((r) => r.group === group)
  }

  // ---- Indicadores da área do leiloeiro -----------------------------------

  function openLotCount(lots, auctions) {
    return liveLots(lots, auctions).length
  }

  function bidsToday(bids, now = Date.now()) {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    const from = start.getTime()
    return bids.filter((b) => !b.canceled && new Date(b.at).getTime() >= from).length
  }

  /** Valor em disputa: soma do preço atual dos lotes ainda abertos. */
  function valueInDispute(lots, auctions, bids) {
    return liveLots(lots, auctions).reduce((sum, lot) => sum + currentPrice(lot, bids), 0)
  }

  /** Taxa de arremate entre os lotes já encerrados (0..1). */
  function sellThroughRate(lots) {
    const finished = lots.filter((l) => l.status === 'arrematado' || l.status === 'sem-lance')
    if (!finished.length) return 0
    return finished.filter((l) => l.status === 'arrematado').length / finished.length
  }

  /** Série de lances por dia nos últimos `days` dias. */
  function bidsByDay(bids, days = 14, now = Date.now()) {
    const out = []
    for (let i = days - 1; i >= 0; i--) {
      const day = new Date(now - i * 86_400_000)
      day.setHours(0, 0, 0, 0)
      const from = day.getTime()
      const to = from + 86_400_000
      const value = bids.filter((b) => {
        if (b.canceled) return false
        const t = new Date(b.at).getTime()
        return t >= from && t < to
      }).length
      out.push({ label: day.toISOString().slice(0, 10), value })
    }
    return out
  }

  /** Lotes com mais lances, para o ranking do painel. */
  function hottestLots(lots, bids, limit= 5) {
    return [...lots].sort((a, b) => bidCount(bids, b.id) - bidCount(bids, a.id)).slice(0, limit)
  }

  /** Lances mais recentes de todos os lotes. */
  function recentBids(bids, limit= 8) {
    return bids
      .filter((b) => !b.canceled)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, limit)
  }

  // ---- Cronômetro ---------------------------------------------------------

  /** Tempo restante até `iso`, calculado a partir do relógio da página. */
  function timeLeft(iso, now) {
    const total = Math.max(0, new Date(iso).getTime() - now)
    const seconds = Math.floor(total / 1000) % 60
    const minutes = Math.floor(total / 60_000) % 60
    const hours = Math.floor(total / 3_600_000) % 24
    const days = Math.floor(total / 86_400_000)
    return { total, days, hours, minutes, seconds, urgent: total > 0 && total < 3_600_000, expired: total === 0 }
  }

  /** Slug simples, usado ao criar pregões e lotes na área do leiloeiro. */
  function slugify(value) {
    return value
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
  }

  global.Query = {
    auctionById: auctionById,
    auctionBySlug: auctionBySlug,
    lotById: lotById,
    lotBySlug: lotBySlug,
    bidderById: bidderById,
    categoryById: categoryById,
    categoryBySlug: categoryBySlug,
    auctioneerById: auctioneerById,
    awardOfLot: awardOfLot,
    bidsOfLot: bidsOfLot,
    allBidsOfLot: allBidsOfLot,
    topBid: topBid,
    currentPrice: currentPrice,
    minimumBid: minimumBid,
    bidCount: bidCount,
    bidderCount: bidderCount,
    isWinning: isWinning,
    reserveMet: reserveMet,
    reserveUnmet: reserveUnmet,
    commissionOf: commissionOf,
    lotsOfAuction: lotsOfAuction,
    lotsOfCategory: lotsOfCategory,
    liveLots: liveLots,
    closingWithin: closingWithin,
    closingSoon: closingSoon,
    similarLots: similarLots,
    sortLots: sortLots,
    searchLots: searchLots,
    auctionsByStatus: auctionsByStatus,
    featuredAuction: featuredAuction,
    auctionVolume: auctionVolume,
    awardRows: awardRows,
    latestAwards: latestAwards,
    myLots: myLots,
    myLotsByGroup: myLotsByGroup,
    openLotCount: openLotCount,
    bidsToday: bidsToday,
    valueInDispute: valueInDispute,
    sellThroughRate: sellThroughRate,
    bidsByDay: bidsByDay,
    hottestLots: hottestLots,
    recentBids: recentBids,
    timeLeft: timeLeft,
    slugify: slugify,
  };
})(window);
