// models/WorldEvent.js
// SolidWorld — evento comunitário com meta coletiva.
// Os jogadores contribuem com unidades de um produto do inventário.
// Quando a meta é atingida, cada contribuinte recebe a recompensa UMA VEZ
// (via tesouraria do CEO) e o desbloqueio especial vira um selo/flag no
// WorldProfile.desbloqueios do contribuinte.
// contribuicoes é embutido: { userId, quantidade, data } por contribuinte.
// recompensados guarda quem já recebeu, para nunca pagar duas vezes.
const mongoose = require('mongoose');

const WorldEventContribuicaoSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    quantidade: { type: Number, required: true },
    data: { type: Date, default: Date.now }
}, { _id: false });

const WorldEventSchema = new mongoose.Schema({
    titulo: { type: String, required: true },
    descricao: { type: String, default: '' },
    produto: { type: String, required: true }, // produto contribuído (ex.: 'pao')
    metaColetiva: { type: Number, required: true }, // unidades totais da meta
    progressoColetivo: { type: Number, default: 0 },
    recompensaSC: { type: Number, required: true }, // SC por contribuinte ao atingir a meta
    recompensaEspecial: { type: String, default: '' }, // selo/desbloqueio (ex.: 'padaria_comunitaria')
    ativo: { type: Boolean, default: true },
    terminaEm: { type: Date, default: null },
    contribuicoes: { type: [WorldEventContribuicaoSchema], default: [] },
    recompensados: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    recompensasDistribuidas: { type: Boolean, default: false },
    criadoEm: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldEvent || mongoose.model('WorldEvent', WorldEventSchema);
