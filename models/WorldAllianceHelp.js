// models/WorldAllianceHelp.js
// SolidWorld — registro de ajuda entre jogadores (§60 alianças;
// §61 qualquer visitante pode ajudar, mesmo sem aliança).
// Cada ajuda (regar/alimentar/dar água/encomenda) grava quem ajudou,
// quem recebeu, o quê, quantos pontos valeu e o dia (America/Bahia,
// p/ o limite diário anti-abuso). Quem recebe vê este registro na aba
// Aliança. Nenhum SC nasce aqui: o custo sai do inventário do ajudante.
const mongoose = require('mongoose');

const WorldAllianceHelpSchema = new mongoose.Schema({
    aliancaId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorldAlliance', default: null, index: true }, // null = ajuda fora de aliança (§61)
    entreAliados: { type: Boolean, default: true }, // §61: só entre aliados conta p/ pontos da aliança/missão mensal
    ajudanteId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    ajudadoId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tipo: { type: String, enum: ['regar', 'alimentar', 'dar-agua', 'encomenda'], required: true },
    detalhe: { type: String, default: '' },
    quantidade: { type: Number, default: 1 },
    pontos: { type: Number, default: 1 },
    diaBahia: { type: String, required: true, index: true }, // 'YYYY-MM-DD'
    criadoEm: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldAllianceHelp || mongoose.model('WorldAllianceHelp', WorldAllianceHelpSchema);
