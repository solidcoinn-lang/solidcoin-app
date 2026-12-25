// models/WorldImportacao.js
// SolidWorld — importação de itens de usuário para usuário (§79).
// O comprador publica o pedido (item, quantidade e valor que oferece);
// o total fica RESERVADO (debitado do saldo dele na criação — escrow,
// como na vida real: quem importa paga adiantado e o dinheiro só libera
// na entrega). Outro jogador aceita com um CARRO do negócio dele: os
// itens e a gasolina saem do inventário do vendedor na aceitação e
// ficam "na estrada" até o tempo estimado de entrega vencer. Na
// chegada, os itens creditam no comprador e o total reservado paga o
// vendedor (Transaction dos dois lados). Cancelar/expirar pedido ainda
// aberto devolve o total reservado ao comprador. Nenhum SC é criado:
// o pagamento é o dinheiro do próprio comprador.
const mongoose = require('mongoose');

const WorldImportacaoSchema = new mongoose.Schema({
    compradorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vendedorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    produto: { type: String, required: true }, // chave de produtos/recursos negociáveis
    categoria: { type: String, enum: ['produto', 'recurso'], default: 'produto' },
    quantidade: { type: Number, required: true },
    precoUnitarioSC: { type: Number, required: true }, // valor oferecido por unidade
    totalSC: { type: Number, required: true }, // reservado do comprador na criação
    status: { type: String, enum: ['aberto', 'em_transito', 'entregue', 'cancelado', 'expirado'], default: 'aberto', index: true },
    criadoEm: { type: Date, default: Date.now },
    expiraEm: { type: Date, required: true }, // pedido aberto sem aceite expira e devolve o reservado
    aceitoEm: { type: Date, default: null },
    entregaEm: { type: Date, default: null }, // chegada estimada (aceite + tempo de viagem)
    entregueEm: { type: Date, default: null },
    tempoEstimadoMin: { type: Number, default: null },
    gasolinaConsumida: { type: Number, default: 0 },
    // Carro que fez a viagem (cópia p/ exibição; o carro vivo fica no
    // perfil do vendedor, ocupado até entregaEm).
    carro: {
        type: new mongoose.Schema({
            uid: String, tipo: String, nome: String,
            negocioItemId: String, negocioNome: String
        }, { _id: false }),
        default: null
    }
});

module.exports = mongoose.models.WorldImportacao || mongoose.model('WorldImportacao', WorldImportacaoSchema);
