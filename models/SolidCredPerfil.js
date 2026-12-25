// models/SolidCredPerfil.js
// SolidCred (§76, 24/12/2026): limite de crédito aprovado pelo CEO para
// cada usuário. Sem documento (ou limite 0/bloqueado), o usuário NÃO
// empresta — o score só sugere, quem decide o limite é o CEO.
const mongoose = require('mongoose');

const SolidCredPerfilSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    limiteAprovado: { type: Number, default: 0 }, // SC, definido pelo CEO
    bloqueado: { type: Boolean, default: false },
    limiteDefinidoEm: { type: Date, default: null },
    scoreNaDefinicao: { type: Number, default: null },
    sugestaoNaDefinicao: { type: Number, default: null }
});

module.exports = mongoose.models.SolidCredPerfil || mongoose.model('SolidCredPerfil', SolidCredPerfilSchema);
