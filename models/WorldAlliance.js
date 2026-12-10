// models/WorldAlliance.js
// SolidWorld — aliança / cooperativa (FASE 2).
// Modelo mínimo criado na expansão back-end: só lista alianças.
// Criação, convite, entrada/saída e benefícios ficam para a fase 2.
const mongoose = require('mongoose');

const WorldAllianceSchema = new mongoose.Schema({
    nome: { type: String, required: true },
    liderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    membros: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    criadoEm: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldAlliance || mongoose.model('WorldAlliance', WorldAllianceSchema);
