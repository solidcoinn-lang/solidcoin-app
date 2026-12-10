// models/WorldPlayerMission.js
// SolidWorld — progresso de um jogador numa missão.
// Único por (userId, missionId). O resgate é idempotente: recompensaPaga
// só vira true uma vez (operação condicional + índice único); resgatar
// duas vezes não paga duas vezes.
const mongoose = require('mongoose');

const WorldPlayerMissionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    missionId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorldMission', required: true, index: true },
    progresso: { type: Number, default: 0 },
    concluida: { type: Boolean, default: false },
    recompensaPaga: { type: Boolean, default: false },
    dataConclusao: { type: Date, default: null }
});

WorldPlayerMissionSchema.index({ userId: 1, missionId: 1 }, { unique: true });

module.exports = mongoose.models.WorldPlayerMission || mongoose.model('WorldPlayerMission', WorldPlayerMissionSchema);
