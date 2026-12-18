// models/WorldAllianceMission.js
// SolidWorld — missão mensal de alianças criada pelo CEO (§60).
// Objetivo mensurável somado dos membros no período (encomendas
// entregues | colheitas | ajudas entre membros). Ao encerrar, a
// aliança de maior progresso vence e a recompensa (SC definido pelo
// CEO) sai da tesouraria via distribuirRecompensaMundo, dividida
// igualmente entre os membros (resto p/ o dono; soma = recompensa
// exata, nenhum SC criado). status: ativa -> encerrada (sem saldo da
// tesouraria ou sem vencedora) -> pagando (trava) -> paga (nunca 2x;
// editar missão paga não repaga).
const mongoose = require('mongoose');

const WorldAllianceMissionSchema = new mongoose.Schema({
    titulo: { type: String, required: true },
    descricao: { type: String, default: '' },
    objetivoTipo: { type: String, enum: ['encomendas', 'colheitas', 'ajudas'], required: true },
    meta: { type: Number, required: true },
    inicioEm: { type: Date, required: true },
    fimEm: { type: Date, required: true },
    recompensaSC: { type: Number, required: true },
    ativa: { type: Boolean, default: true },
    status: { type: String, enum: ['ativa', 'encerrada', 'pagando', 'paga'], default: 'ativa', index: true },
    vencedoraAliancaId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorldAlliance', default: null },
    vencedoraNome: { type: String, default: '' },
    rankingFinal: [{
        aliancaId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorldAlliance' },
        nome: { type: String, default: '' },
        logoId: { type: String, default: 'folha_dourada' },
        progresso: { type: Number, default: 0 },
        membros: { type: Number, default: 0 }
    }],
    pagamentos: [{
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        nome: { type: String, default: '' },
        cargo: { type: String, default: 'membro' },
        valor: { type: Number, default: 0 },
        pago: { type: Boolean, default: false }
    }],
    erroPagamento: { type: String, default: '' },
    encerradaEm: { type: Date, default: null },
    pagaEm: { type: Date, default: null },
    criadoEm: { type: Date, default: Date.now },
    atualizadoEm: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldAllianceMission || mongoose.model('WorldAllianceMission', WorldAllianceMissionSchema);
