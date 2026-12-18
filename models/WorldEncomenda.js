// models/WorldEncomenda.js
// SolidWorld — encomenda em atacado de um NPC dono de negócio (§56,
// 16/12/2026). O NPC pede uma quantidade grande de um item do seu ramo,
// pagando acima do preço da cidade. Ciclo de vida:
//   disponivel -> aceita (reservada p/ 1 jogador, prazo de 3 dias)
//   aceita -> entregue (inventário debitado + pagamento da tesouraria)
//   aceita sem entregar no prazo -> volta a disponivel (sem multa)
//   disponivel sem ninguém aceitar em 2 dias -> expirada
//   processando = trava transitória da entrega (pagamento único)
// O pagamento sai SEMPRE da tesouraria do CEO via
// distribuirRecompensaMundo (index.js) e consome a pool de liquidez
// definida pelo CEO (WorldEncomendaConfig). Nenhum SC é criado aqui.
const mongoose = require('mongoose');

const WorldEncomendaSchema = new mongoose.Schema({
    npcId: { type: String, required: true, index: true },
    produto: { type: String, required: true },          // chave de inventário
    categoria: { type: String, enum: ['produto', 'recurso'], required: true },
    quantidade: { type: Number, required: true },
    precoUnitarioSC: { type: Number, required: true },  // preço de atacado
    precoBaseSC: { type: Number, required: true },      // cidade (ou referência)
    totalSC: { type: Number, required: true },
    raridade: { type: String, default: 'comum' },
    status: {
        type: String,
        enum: ['disponivel', 'aceita', 'processando', 'entregue', 'expirada'],
        default: 'disponivel',
        index: true
    },
    jogadorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    diaGeracao: { type: String, required: true },       // 'YYYY-MM-DD' (America/Bahia)
    expiraEm: { type: Date, required: true },           // fim da janela p/ aceitar
    aceitaEm: { type: Date, default: null },
    prazoEntregaEm: { type: Date, default: null },      // aceitaEm + 3 dias
    entregueEm: { type: Date, default: null },
    processandoEm: { type: Date, default: null },
    expiracoes: { type: Number, default: 0 },           // vezes que voltou p/ lista
    pagamentoSC: { type: Number, default: 0 },
    // §60: ajuda de aliado — unidades já entregues por membros da
    // aliança do dono (do inventário DELES). A entrega do dono debita
    // só o restante (quantidade - entregueQuantidade); o pagamento
    // integral continua indo ao dono da encomenda via pool/tesouraria.
    // Encomendas existentes nascem com 0 — nada muda.
    entregueQuantidade: { type: Number, default: 0 },
    contribuicoes: [{
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        quantidade: { type: Number, required: true },
        criadoEm: { type: Date, default: Date.now }
    }],
    criadoEm: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldEncomenda || mongoose.model('WorldEncomenda', WorldEncomendaSchema);
