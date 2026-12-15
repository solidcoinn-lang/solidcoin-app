// models/WorldMarketTrade.js
// SolidWorld — negociação CONCLUÍDA no mercado entre jogadores (15/12/2026).
// Um registro por compra concluída, gravado no momento da compra com o
// preço vigente reivindicado atomicamente do anúncio. É a fonte do
// histórico real de preços e das velas OHLC (GET /api/world/mercado/
// historico/:produto). Sem dados inventados: o histórico começa na
// primeira compra após esta versão — compras antigas não são reconstruídas.
const mongoose = require('mongoose');

const WorldMarketTradeSchema = new mongoose.Schema({
    listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorldListing', required: true, index: true },
    produto: { type: String, required: true, index: true }, // chave de produtos ou recursos
    categoria: { type: String, enum: ['produto', 'recurso'], default: 'produto' },
    precoUnitarioSC: { type: Number, required: true },
    quantidade: { type: Number, required: true },
    totalSC: { type: Number, required: true },
    compradorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    vendedorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    criadoEm: { type: Date, default: Date.now, index: true }
});
WorldMarketTradeSchema.index({ produto: 1, criadoEm: 1 });

module.exports = mongoose.models.WorldMarketTrade || mongoose.model('WorldMarketTrade', WorldMarketTradeSchema);
