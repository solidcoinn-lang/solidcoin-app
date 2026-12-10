// models/WorldTreasury.js
// SolidWorld — tesouraria do CEO (auditoria das recompensas do jogo).
// DOCUMENTO ÚNICO (chave 'ceo').
// REGRA FUNDAMENTAL: a fonte real de SC é o saldo do usuário admin
// (solidcoinn@gmail.com). Este documento é um ESPELHO DE AUDITORIA: ele
// registra o orçamento (teto) definido pelo CEO e o total já distribuído.
// Se o espelho divergir do saldo real do admin, vale o MENOR dos dois —
// distribuirRecompensaMundo (index.js) bloqueia se qualquer um for insuficiente.
// O orçamento NÃO transfere SC: apenas registra o teto de recompensas;
// o SC continua na carteira do admin até cada distribuição.
const mongoose = require('mongoose');

const WorldDropConfigSchema = new mongoose.Schema({
    tipo: { type: String, required: true }, // missao | construcao | evento | producao_especial | ajuda
    valor: { type: Number, required: true, default: 0 }, // SC por ocorrência do tipo
    ativo: { type: Boolean, default: true },
    atualizadoEm: { type: Date, default: Date.now }
}, { _id: false });

const WorldTreasurySchema = new mongoose.Schema({
    chave: { type: String, unique: true, default: 'ceo' },
    saldoInicial: { type: Number, default: 0 },    // saldo do admin na 1ª inicialização
    saldoDisponivel: { type: Number, default: 0 }, // espelho: min(saldo do admin, orçamento restante)
    totalDistribuido: { type: Number, default: 0 },// soma de todas as recompensas pagas
    orcamentoTotal: { type: Number, default: null },    // teto definido pelo CEO (null = sem teto)
    orcamentoRestante: { type: Number, default: null }, // orcamentoTotal - totalDistribuido
    dropConfigs: { type: [WorldDropConfigSchema], default: [] }, // valores de drop por atividade
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldTreasury || mongoose.model('WorldTreasury', WorldTreasurySchema);
