// models/WorldInventory.js
// SolidWorld — inventário de recursos e produtos de cada usuário.
// Recursos/produtos NÃO são SC e nunca se convertem em SC automaticamente.
// Só viram SC por venda explícita (mercado da cidade ou entre jogadores),
// sempre com débito do saldo do admin (venda à cidade) ou do comprador.
const mongoose = require('mongoose');

const WorldInventorySchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, required: true },
    // Recursos (matérias-primas da cidade).
    recursos: {
        agua: { type: Number, default: 0 },
        energia: { type: Number, default: 0 },
        madeira: { type: Number, default: 0 },
        pedra: { type: Number, default: 0 },
        metal: { type: Number, default: 0 },
        alimentos: { type: Number, default: 0 }
    },
    // Produtos (resultado de plantio, criação e cadeias de produção).
    produtos: {
        trigo: { type: Number, default: 0 },
        farinha: { type: Number, default: 0 },
        pao: { type: Number, default: 0 },
        milho: { type: Number, default: 0 },
        racao: { type: Number, default: 0 },
        ovos: { type: Number, default: 0 },
        leite: { type: Number, default: 0 },
        tabuas: { type: Number, default: 0 },
        moveis: { type: Number, default: 0 },
        // Produto especial (raridade Raro). Sem receita na v1 da expansão:
        // reservado para eventos e recompensas especiais do CEO.
        moveis_luxo: { type: Number, default: 0 },
        // Sementes (reforma das cartas, 10/12/2026): compradas na loja por
        // SC (mesmo preço do item no catálogo) e consumidas ao plantar.
        // Não são vendáveis no mercado nem na cidade — só plantam.
        semente_milho: { type: Number, default: 0 },
        semente_trigo: { type: Number, default: 0 },
        semente_horta: { type: Number, default: 0 },
        semente_arvore: { type: Number, default: 0 },
        semente_pinheiro: { type: Number, default: 0 },
        semente_palmeira: { type: Number, default: 0 },
        semente_pomar: { type: Number, default: 0 }
    },
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldInventory || mongoose.model('WorldInventory', WorldInventorySchema);
