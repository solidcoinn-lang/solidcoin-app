// models/WorldProfile.js
// SolidWorld — estado do mundo de cada usuário (grade, XP, nível, kit inicial).
// Segue o mesmo padrão de models/User.js: um documento por usuário (userId único).
const mongoose = require('mongoose');

const WorldCellSchema = new mongoose.Schema({
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    itemId: { type: String, required: true }, // chave do catálogo WORLD_ITEMS (index.js)
    placedAt: { type: Date, default: Date.now },
    lastCollected: { type: Date, default: Date.now }, // início do ciclo de produção
    // Plantio por semente (reforma das cartas, 10/12/2026): só existe quando
    // a planta nasceu de uma semente. O kit inicial e as compras antigas
    // não têm plantadoEm e continuam maduras, como antes.
    plantadoEm: { type: Date, default: null }, // quando a semente foi plantada
    regasFeitas: { type: Number, default: 0 },
    ultimaRega: { type: Date, default: null },
    // Casas de animais (10/12/2026): só existe quando a célula é uma casa
    // de animais (item do catálogo com casaAnimal). Cada morador é um
    // animal comprado, com o seu próprio ciclo de produção de 24h
    // (lastCollected por morador). Animais antigos, já no mapa como célula
    // própria, NÃO têm moradores — continuam onde estão (ver migração na
    // WORLDGAME-NOTES.md §21) e produzem como antes.
    moradores: [{
        especie: { type: String, required: true }, // chave do animal (WORLD_ITEMS)
        compradoEm: { type: Date, default: Date.now },
        lastCollected: { type: Date, default: Date.now } // início do ciclo de 24h do morador
    }]
}, { _id: false });

const WorldProfileSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, required: true },
    level: { type: Number, default: 1 },
    xp: { type: Number, default: 0 },       // XP dentro do nível atual
    xpTotal: { type: Number, default: 0 },  // XP acumulado (usado no ranking)
    kitClaimed: { type: Boolean, default: false },
    totalHarvestedSC: { type: Number, default: 0 },
    // Expansão SolidCoin World: suspensão pelo CEO (bloqueia ações econômicas
    // e de produção enquanto true), selos/desbloqueios de eventos e contadores
    // usados nos rankings de produção e contribuição.
    suspenso: { type: Boolean, default: false },
    suspensoMotivo: { type: String, default: '' },
    desbloqueios: { type: [String], default: [] }, // ex.: 'padaria_comunitaria'
    totalVendasSC: { type: Number, default: 0 },      // SC ganhos vendendo produtos
    totalProdutosVendidos: { type: Number, default: 0 }, // unidades vendidas (cidade + mercado)
    totalContribuido: { type: Number, default: 0 },   // unidades contribuídas a eventos
    // Bônus diário de água (reforma das cartas, 10/12/2026): data do último
    // dia em que o jogador recebeu as 5 águas gratuitas (1x/dia, no
    // primeiro acesso do dia a /api/world/status).
    ultimoBonusAgua: { type: Date, default: null },
    cells: { type: [WorldCellSchema], default: [] },
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldProfile || mongoose.model('WorldProfile', WorldProfileSchema);
