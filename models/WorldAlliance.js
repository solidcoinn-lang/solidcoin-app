// models/WorldAlliance.js
// SolidWorld — aliança de jogadores (§60, 17/12/2026). Expandido do
// modelo mínimo da fase 2 SEM apagar dados: nome/liderId/membros/
// criadoEm continuam; os campos novos nascem com padrão seguro.
// - membros: lista de userIds (compat + trava atômica do limite de 50).
// - membrosDetalhe: cargo (dono|oficial|membro), entrada e pontos de
//   ajuda de cada membro — sempre sincronizado com `membros`.
// - convites: convites pendentes (expiram em 7 dias; aceito/recusado/
//   expirado saem da lista — o histórico de ajuda fica em
//   WorldAllianceHelp).
// Uma aliança por jogador é validada no servidor (index.js).
const mongoose = require('mongoose');

const WorldAllianceSchema = new mongoose.Schema({
    nome: { type: String, required: true },
    liderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    membros: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    criadoEm: { type: Date, default: Date.now },
    // §60: logo da galeria do jogo (chave de WORLD_ALIANCA_LOGOS em
    // index.js; desenho SVG próprio em public/world-sprites.js).
    logoId: { type: String, default: 'folha_dourada' },
    descricao: { type: String, default: '' },
    membrosDetalhe: [{
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        cargo: { type: String, enum: ['dono', 'oficial', 'membro'], default: 'membro' },
        entrouEm: { type: Date, default: Date.now },
        pontosAjuda: { type: Number, default: 0 }
    }],
    convites: [{
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        convidadoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        criadoEm: { type: Date, default: Date.now },
        expiraEm: { type: Date, required: true }
    }],
    atualizadoEm: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldAlliance || mongoose.model('WorldAlliance', WorldAllianceSchema);
