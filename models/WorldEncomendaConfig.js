// models/WorldEncomendaConfig.js
// SolidWorld — configuração das encomendas dos NPCs (§56, 16/12/2026).
// DOCUMENTO ÚNICO (chave 'ceo'), definido no Painel do CEO:
// - poolTotalSC: teto (pool de liquidez) que os NPCs podem pagar no
//   total aos jogadores. É só um TETO de controle: o SC continua na
//   carteira do CEO e cada entrega é debitada dela via
//   distribuirRecompensaMundo. Pool 0 (padrão) = nenhuma encomenda é
//   gerada — o sistema nasce desligado até o CEO definir o orçamento.
// - poolPagoSC: soma já paga em entregas (consome a pool).
// - margemBasePct: margem do atacado sobre o preço da cidade p/ item
//   Comum (padrão 25%); raridades maiores somam bônus (index.js).
// - npcsPausados: NPCs que o CEO pausou (não geram encomenda nova).
const mongoose = require('mongoose');

const WorldEncomendaConfigSchema = new mongoose.Schema({
    chave: { type: String, unique: true, default: 'ceo' },
    poolTotalSC: { type: Number, default: 0 },
    poolPagoSC: { type: Number, default: 0 },
    margemBasePct: { type: Number, default: 25 },
    npcsPausados: { type: [String], default: [] },
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldEncomendaConfig || mongoose.model('WorldEncomendaConfig', WorldEncomendaConfigSchema);
