// models/WorldReward.js
// SolidWorld — registro imutável de cada distribuição de recompensa.
// Toda recompensa passa por distribuirRecompensaMundo (index.js), que
// debita o admin, credita o usuário, grava Transaction dos dois lados
// e cria um WorldReward com o saldo restante da tesouraria.
const mongoose = require('mongoose');

const WorldRewardSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    valor: { type: Number, required: true },              // SC distribuídos
    motivo: { type: String, required: true },             // ex.: 'Missão: Primeira escola'
    transacaoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null },
    saldoRestante: { type: Number, required: true },      // saldo do admin após a distribuição
    data: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldReward || mongoose.model('WorldReward', WorldRewardSchema);
