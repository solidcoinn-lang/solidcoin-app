// models/WorldListing.js
// SolidWorld — anúncio do mercado entre jogadores.
// As unidades são RESERVADAS no anúncio: removidas do inventário do
// vendedor ao anunciar e só devolvidas se o anúncio for cancelado.
// A venda é atômica: o anúncio sai de 'ativo' numa única operação
// condicional — se dois comprarem ao mesmo tempo, só um vence.
//
// Filhotes e ovos fecundados (16/12/2026, §47): categoria 'filhote'
// (produto 'filhote_<especie>', quantidade sempre 1) e 'ovo_fecundado'
// (produto 'ovo_fecundado_<especie>' das aves, quantidade 1). O animal/
// ovo NÃO sai da casa do vendedor ao anunciar — fica RESERVADO na casa
// (vaga ocupada, morador/gestação marcados com anuncioMercadoId) até
// vender, cancelar ou expirar. O anúncio expira sozinho quando o
// filhote completa 24h (vira adulto — adulto não se vende nesta fase)
// ou quando o ovo completa a chocagem (nasce na casa do vendedor):
// status 'expirado', reserva liberada, nenhum SC se move. O subdocumento
// `filhote`/`ovo` guarda a identidade e os prazos no anúncio; o estado
// vivo (alimentado/água) é lido do morador na transferência.
const mongoose = require('mongoose');

const WorldListingSchema = new mongoose.Schema({
    vendedorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    produto: { type: String, required: true }, // chave de produtos/recursos, filhote_<especie> ou ovo_fecundado_<especie>
    categoria: { type: String, enum: ['produto', 'recurso', 'filhote', 'ovo_fecundado'], default: 'produto' },
    quantidade: { type: Number, required: true },
    precoUnitarioSC: { type: Number, required: true }, // 1 a 10.000 SC por unidade
    status: { type: String, enum: ['ativo', 'vendido', 'cancelado', 'expirado'], default: 'ativo', index: true },
    criadoEm: { type: Date, default: Date.now },
    // Edições do dono (preço/quantidade) enquanto ativo — histórico de
    // preços da listagem. Editar não move SC nem fura a reserva: aumentar
    // a quantidade reserva mais unidades do inventário antes de gravar;
    // diminuir devolve a diferença depois de gravar (ver rota /editar).
    // Filhote/ovo: só o preço edita (quantidade é sempre 1).
    historicoEdicoes: [{
        precoAnteriorSC: Number, precoNovoSC: Number,
        quantidadeAnterior: Number, quantidadeNova: Number,
        editadoEm: { type: Date, default: Date.now }
    }],
    editadoEm: { type: Date, default: null },
    vendidoEm: { type: Date, default: null },
    compradorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // §47: filhote anunciado (categoria 'filhote'). moradorId é o _id do
    // morador na casa do vendedor (identidade estável mesmo se a casa
    // mudar de lote); adultoEm é quando ele completa 24h e o anúncio
    // expira. Documentos antigos de produto/recurso ganham null.
    filhote: {
        type: new mongoose.Schema({
            especie: { type: String, required: true },
            sexo: { type: String, default: null }, // 'femea' | 'macho'
            nome: { type: String, default: '' }, // Pintinho, Leitão, Bezerro...
            moradorId: { type: String, required: true },
            compradoEm: { type: Date, default: null }, // nascimento/chegada (idade)
            adultoEm: { type: Date, required: true }, // expiração do anúncio
            casaOrigem: {
                type: new mongoose.Schema({
                    x: Number, y: Number, itemId: String
                }, { _id: false }),
                default: null
            }
        }, { _id: false }),
        default: null
    },
    // §47: ovo fecundado anunciado (categoria 'ovo_fecundado', aves).
    // moradorId é o _id da fêmea chocando na casa do vendedor; prontoEm
    // é o fim da chocagem (expiração do anúncio — depois disso o ovo
    // nasce na casa do vendedor, como na reprodução normal).
    ovo: {
        type: new mongoose.Schema({
            especie: { type: String, required: true }, // galinha | pato | peru
            moradorId: { type: String, required: true },
            iniciadoEm: { type: Date, default: null },
            prontoEm: { type: Date, required: true },
            casaOrigem: {
                type: new mongoose.Schema({
                    x: Number, y: Number, itemId: String
                }, { _id: false }),
                default: null
            }
        }, { _id: false }),
        default: null
    }
});

module.exports = mongoose.models.WorldListing || mongoose.model('WorldListing', WorldListingSchema);
