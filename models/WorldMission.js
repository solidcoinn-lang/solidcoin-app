// models/WorldMission.js
// SolidWorld — definição de uma missão (catálogo, criado pelo CEO ou seed).
// O progresso do jogador vive em WorldPlayerMission; aqui fica só a regra.
// alvo: { itemId, quantidade } | { itemIds: [...], quantidade } (construir/social)
//     | { produto, receitaId, quantidade } (produzir)
//     | { quantidade } (colher: quantidade em SC colhidos no total)
const mongoose = require('mongoose');

const WorldMissionSchema = new mongoose.Schema({
    titulo: { type: String, required: true },
    descricao: { type: String, default: '' },
    tipo: { type: String, enum: ['construir', 'produzir', 'colher', 'social'], required: true },
    alvo: { type: Object, required: true },
    recompensaSC: { type: Number, required: true },
    ativa: { type: Boolean, default: true },
    criadoEm: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldMission || mongoose.model('WorldMission', WorldMissionSchema);
