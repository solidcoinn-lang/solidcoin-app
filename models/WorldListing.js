// models/WorldListing.js
// SolidWorld — anúncio do mercado entre jogadores.
// As unidades são RESERVADAS no anúncio: removidas do inventário do
// vendedor ao anunciar e só devolvidas se o anúncio for cancelado.
// A venda é atômica: o anúncio sai de 'ativo' numa única operação
// condicional — se dois comprarem ao mesmo tempo, só um vence.
const mongoose = require('mongoose');

const WorldListingSchema = new mongoose.Schema({
    vendedorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    produto: { type: String, required: true }, // chave de produtos ou recursos do inventário
    categoria: { type: String, enum: ['produto', 'recurso'], default: 'produto' },
    quantidade: { type: Number, required: true },
    precoUnitarioSC: { type: Number, required: true }, // 1 a 10.000 SC por unidade
    status: { type: String, enum: ['ativo', 'vendido', 'cancelado'], default: 'ativo', index: true },
    criadoEm: { type: Date, default: Date.now },
    // Edições do dono (preço/quantidade) enquanto ativo — histórico de
    // preços da listagem. Editar não move SC nem fura a reserva: aumentar
    // a quantidade reserva mais unidades do inventário antes de gravar;
    // diminuir devolve a diferença depois de gravar (ver rota /editar).
    historicoEdicoes: [{
        precoAnteriorSC: Number, precoNovoSC: Number,
        quantidadeAnterior: Number, quantidadeNova: Number,
        editadoEm: { type: Date, default: Date.now }
    }],
    editadoEm: { type: Date, default: null },
    vendidoEm: { type: Date, default: null },
    compradorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
});

module.exports = mongoose.models.WorldListing || mongoose.model('WorldListing', WorldListingSchema);
