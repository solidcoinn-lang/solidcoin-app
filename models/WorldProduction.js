// models/WorldProduction.js
// SolidWorld — uma produção em andamento/ concluída numa construção.
// A receita (inputs, custo SC, duração, outputs) vive na fonte única
// WORLD_RECIPES em index.js; aqui ficam só a instância e o estado.
const mongoose = require('mongoose');

const WorldProductionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Lote da construção: chave "x,y" (as células de WorldProfile não têm _id próprio).
    buildingCellId: { type: String, required: true },
    buildingItemId: { type: String, required: true }, // ex.: 'moinho', 'padaria'
    receitaId: { type: String, required: true },      // chave de WORLD_RECIPES
    quantidade: { type: Number, default: 1 },         // §69: nº de produções do lote
    inputs: { type: Object, default: {} },            // insumos consumidos no início
    outputs: { type: Object, default: {} },           // produtos creditados na coleta
    custoSC: { type: Number, default: 0 },            // SC pago no início (vai ao admin)
    startedAt: { type: Date, default: Date.now },
    finishesAt: { type: Date, required: true },
    status: { type: String, enum: ['produzindo', 'pronto', 'coletado'], default: 'produzindo' }
});

module.exports = mongoose.models.WorldProduction || mongoose.model('WorldProduction', WorldProductionSchema);
