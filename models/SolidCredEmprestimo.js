// models/SolidCredEmprestimo.js
// SolidCred (§76, 24/12/2026): empréstimo em SC pago pelo saldo do CEO,
// parcelado em até 6x (tabela Price). Parcelas embutidas com a divisão
// principal/juros de cada uma (quitação antecipada desconta os juros
// futuros). Destino 'minipay' registra uma solicitação de saque Web3
// (Withdrawal Pendente) para o CEO processar — não é saque automático.
const mongoose = require('mongoose');

const ParcelaSchema = new mongoose.Schema({
    numero: { type: Number, required: true },
    vencimento: { type: Date, required: true },
    valor: { type: Number, required: true },      // parcela cheia (principal + juros)
    principal: { type: Number, required: true },
    juros: { type: Number, required: true },
    status: { type: String, enum: ['aberta', 'paga', 'quitada'], default: 'aberta' },
    pagaEm: { type: Date, default: null },
    valorPago: { type: Number, default: 0 },      // inclui multa/mora quando houve
    atrasoDias: { type: Number, default: 0 }
}, { _id: false });

const SolidCredEmprestimoSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    valor: { type: Number, required: true },           // principal emprestado (SC)
    destino: { type: String, enum: ['plataforma', 'minipay'], required: true },
    taxaMensal: { type: Number, required: true },      // ex.: 0.0649
    numParcelas: { type: Number, required: true },
    valorParcela: { type: Number, required: true },
    totalJuros: { type: Number, required: true },
    totalPagar: { type: Number, required: true },
    parcelas: [ParcelaSchema],
    status: { type: String, enum: ['ativo', 'quitado'], default: 'ativo' },
    saqueMiniPayId: { type: mongoose.Schema.Types.ObjectId, ref: 'Withdrawal', default: null },
    contratadoEm: { type: Date, default: Date.now },
    quitadoEm: { type: Date, default: null }
});

module.exports = mongoose.models.SolidCredEmprestimo || mongoose.model('SolidCredEmprestimo', SolidCredEmprestimoSchema);
