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
    produto: { type: String, required: true, index: true }, // chave de produtos/recursos, filhote_<especie> ou ovo_fecundado_<especie>
    categoria: { type: String, enum: ['produto', 'recurso', 'filhote', 'ovo_fecundado'], default: 'produto' },
    precoUnitarioSC: { type: Number, required: true },
    quantidade: { type: Number, required: true },
    totalSC: { type: Number, required: true },
    compradorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    vendedorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    criadoEm: { type: Date, default: Date.now, index: true },
    // §47: negociação de filhote/ovo fecundado — espécie e sexo (ovo:
    // sexo null, sorteado no nascimento) para o histórico/velas por
    // espécie. Negociações antigas de produto/recurso ganham null.
    filhote: {
        type: new mongoose.Schema({
            especie: { type: String, default: null },
            sexo: { type: String, default: null },
            nome: { type: String, default: '' }
        }, { _id: false }),
        default: null
    }
});
WorldMarketTradeSchema.index({ produto: 1, criadoEm: 1 });

module.exports = mongoose.models.WorldMarketTrade || mongoose.model('WorldMarketTrade', WorldMarketTradeSchema);
