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
        // Ampliação 10/12/2026: mel e lã (animais novos) + produtos das
        // receitas novas (leite → queijo, ovos → bolo, mel → cera → vela,
        // frutas → suco/geleia, madeira → cerca, tábuas → mesa/cadeira).
        mel: { type: Number, default: 0 },
        la: { type: Number, default: 0 },
        // Cadeias de produção (Parte 1, 10/12/2026): feno é a comida da
        // vaca, da cabra, da ovelha e do cavalo — receita do Moinho
        // (3 trigo → 2 feno, 5 SC, 60 min) e venda à cidade por 4 SC.
        feno: { type: Number, default: 0 },
        queijo: { type: Number, default: 0 },
        bolo: { type: Number, default: 0 },
        suco: { type: Number, default: 0 },
        geleia: { type: Number, default: 0 },
        cera: { type: Number, default: 0 },
        vela: { type: Number, default: 0 },
        mesa: { type: Number, default: 0 },
        cadeira: { type: Number, default: 0 },
        cerca: { type: Number, default: 0 },
        // Ingredientes da vida real (15/12/2026): cana (plantação de
        // cana-de-açúcar), açúcar (Moinho), sal (Salina) e fermento
        // (Padaria). Inventários existentes ganham os campos com 0.
        cana: { type: Number, default: 0 },
        acucar: { type: Number, default: 0 },
        sal: { type: Number, default: 0 },
        fermento: { type: Number, default: 0 },
        // Ração própria por animal (15/12/2026): ingredientes novos (soja,
        // farelo de soja, capim, cenoura) + 14 rações nomeadas (uma por
        // espécie; abelha come xarope). 'racao'/'feno' legados acima
        // continuam no schema — estoque antigo utilizável até acabar.
        // Inventários existentes ganham os campos novos com 0.
        soja: { type: Number, default: 0 },
        farelo_soja: { type: Number, default: 0 },
        capim: { type: Number, default: 0 },
        cenoura: { type: Number, default: 0 },
        racao_galinha: { type: Number, default: 0 },
        racao_pato: { type: Number, default: 0 },
        racao_peru: { type: Number, default: 0 },
        racao_porco: { type: Number, default: 0 },
        racao_coelho: { type: Number, default: 0 },
        racao_vaca: { type: Number, default: 0 },
        racao_cabra: { type: Number, default: 0 },
        racao_ovelha: { type: Number, default: 0 },
        racao_cavalo: { type: Number, default: 0 },
        xarope_abelha: { type: Number, default: 0 },
        racao_peixe: { type: Number, default: 0 },
        racao_tilapia: { type: Number, default: 0 },
        racao_gato: { type: Number, default: 0 },
        racao_cachorro: { type: Number, default: 0 },
        // Economia da planilha/JSON (15/12/2026, §42.6): 18 produtos novos
        // (peixe fresco, filé de tilápia e banha dos animais; fubá, óleo,
        // manteiga, doce de leite, pão de mel, bolo de fubá, torta de
        // frutas, prato feito, peixada, caixote, pregos, aço, sabão,
        // vidro e ferramentas das receitas novas). Inventários existentes
        // ganham os campos com 0 — ninguém perde itens nem SC.
        peixe_fresco: { type: Number, default: 0 },
        file_tilapia: { type: Number, default: 0 },
        banha: { type: Number, default: 0 },
        fuba: { type: Number, default: 0 },
        oleo_vegetal: { type: Number, default: 0 },
        manteiga: { type: Number, default: 0 },
        doce_leite: { type: Number, default: 0 },
        pao_mel: { type: Number, default: 0 },
        bolo_fuba: { type: Number, default: 0 },
        torta_frutas: { type: Number, default: 0 },
        prato_feito: { type: Number, default: 0 },
        peixada: { type: Number, default: 0 },
        caixote: { type: Number, default: 0 },
        pregos: { type: Number, default: 0 },
        aco: { type: Number, default: 0 },
        sabao: { type: Number, default: 0 },
        vidro: { type: Number, default: 0 },
        ferramentas: { type: Number, default: 0 },
        // Economia fase 2 (15/12/2026, §44): carnes/subprodutos do abate,
        // pratos/embutidos, resíduos/reciclados/adubo/biogás e mineração
        // em camadas com dependentes. Inventários existentes ganham os
        // campos com 0 — ninguém perde itens nem SC.
        carne_frango: { type: Number, default: 0 },
        carne_pato: { type: Number, default: 0 },
        carne_peru: { type: Number, default: 0 },
        carne_coelho: { type: Number, default: 0 },
        carne_suina: { type: Number, default: 0 },
        carne_cabra: { type: Number, default: 0 },
        carne_ovelha: { type: Number, default: 0 },
        carne_bovina: { type: Number, default: 0 },
        penas: { type: Number, default: 0 },
        ossos: { type: Number, default: 0 },
        couro: { type: Number, default: 0 },
        couro_macio: { type: Number, default: 0 },
        frango_assado: { type: Number, default: 0 },
        assado_nobre: { type: Number, default: 0 },
        jantar_gourmet: { type: Number, default: 0 },
        linguica: { type: Number, default: 0 },
        carne_seca: { type: Number, default: 0 },
        caldo_ossos: { type: Number, default: 0 },
        calcados_couro: { type: Number, default: 0 },
        almofada_penas: { type: Number, default: 0 },
        residuo_organico: { type: Number, default: 0 },
        residuo_reciclavel: { type: Number, default: 0 },
        adubo_organico: { type: Number, default: 0 },
        biogas: { type: Number, default: 0 },
        plastico_reciclado: { type: Number, default: 0 },
        papel_reciclado: { type: Number, default: 0 },
        sucata_metal: { type: Number, default: 0 },
        vidro_reciclado: { type: Number, default: 0 },
        biocombustivel: { type: Number, default: 0 },
        papel_livros: { type: Number, default: 0 },
        brita_areia: { type: Number, default: 0 },
        argila: { type: Number, default: 0 },
        calcario: { type: Number, default: 0 },
        quartzo: { type: Number, default: 0 },
        marmore: { type: Number, default: 0 },
        cobre: { type: Number, default: 0 },
        aluminio: { type: Number, default: 0 },
        metal_nobre: { type: Number, default: 0 },
        cimento: { type: Number, default: 0 },
        blocos_concreto: { type: Number, default: 0 },
        componentes: { type: Number, default: 0 },
        // Materiais do Reservatório com Bomba (16/12/2026, §55): cano de
        // PVC, vedação de borracha e motor elétrico (Centro de
        // Reciclagem). Inventários existentes ganham os campos com 0.
        cano_pvc: { type: Number, default: 0 },
        vedacao_borracha: { type: Number, default: 0 },
        motor_eletrico: { type: Number, default: 0 },
        // Plantas medicinais e remédios (§62, 17/12/2026): 5 ervas da
        // colheita final + 4 remédios do Laboratório Farmacêutico.
        // Inventários existentes ganham os campos com 0.
        camomila: { type: Number, default: 0 },
        hortela: { type: Number, default: 0 },
        erva_cidreira: { type: Number, default: 0 },
        babosa: { type: Number, default: 0 },
        gengibre: { type: Number, default: 0 },
        cha_medicinal: { type: Number, default: 0 },
        xarope_medicinal: { type: Number, default: 0 },
        pomada_babosa: { type: Number, default: 0 },
        comprimido_natural: { type: Number, default: 0 },
        // Vida real (§63): algodão/tomate/flores da colheita + tecido/
        // roupa/pizza/sorvete/buquê das cadeias novas. Inventários
        // existentes ganham os campos com 0.
        algodao: { type: Number, default: 0 },
        tomate: { type: Number, default: 0 },
        flores: { type: Number, default: 0 },
        tecido: { type: Number, default: 0 },
        roupa: { type: Number, default: 0 },
        pizza: { type: Number, default: 0 },
        sorvete: { type: Number, default: 0 },
        buque_flores: { type: Number, default: 0 },
        // Produto especial (raridade Raro). Sem receita na v1 da expansão:
        // reservado para eventos e recompensas especiais do CEO.
        moveis_luxo: { type: Number, default: 0 },
        // Sementes (reforma das cartas, 10/12/2026): compradas na loja por
        // SC (mesmo preço do item no catálogo) e consumidas ao plantar.
        // Não são vendáveis no mercado nem na cidade — só plantam.
        semente_milho: { type: Number, default: 0 },
        semente_cana_acucar: { type: Number, default: 0 },
        // Ração própria por animal (15/12/2026): sementes dos ingredientes.
        semente_soja: { type: Number, default: 0 },
        semente_capim: { type: Number, default: 0 },
        semente_cenoura: { type: Number, default: 0 },
        semente_trigo: { type: Number, default: 0 },
        semente_horta: { type: Number, default: 0 },
        semente_arvore: { type: Number, default: 0 },
        semente_pinheiro: { type: Number, default: 0 },
        semente_palmeira: { type: Number, default: 0 },
        semente_pomar: { type: Number, default: 0 },
        // Ampliação 10/12/2026: sementes das árvores novas.
        semente_eucalipto: { type: Number, default: 0 },
        semente_limoeiro: { type: Number, default: 0 },
        semente_mangueira: { type: Number, default: 0 },
        semente_bananeira: { type: Number, default: 0 },
        semente_laranjeira: { type: Number, default: 0 },
        semente_coqueiro: { type: Number, default: 0 },
        semente_abacateiro: { type: Number, default: 0 },
        semente_cerejeira: { type: Number, default: 0 },
        // Sementes medicinais (§62).
        semente_camomila: { type: Number, default: 0 },
        semente_hortela: { type: Number, default: 0 },
        semente_erva_cidreira: { type: Number, default: 0 },
        semente_babosa: { type: Number, default: 0 },
        semente_gengibre: { type: Number, default: 0 },
        // Sementes da vida real (§63).
        semente_algodao: { type: Number, default: 0 },
        semente_tomate: { type: Number, default: 0 },
        semente_flores: { type: Number, default: 0 },
        // §78: petróleo/refinados e minérios novos (inventários antigos
        // ganham os campos com 0).
        petroleo_bruto: { type: Number, default: 0 },
        gasolina: { type: Number, default: 0 },
        diesel: { type: Number, default: 0 },
        asfalto: { type: Number, default: 0 },
        plastico_virgem: { type: Number, default: 0 },
        carvao: { type: Number, default: 0 },
        minerio_ferro: { type: Number, default: 0 },
        ferro: { type: Number, default: 0 },
        ouro: { type: Number, default: 0 }
    },
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldInventory || mongoose.model('WorldInventory', WorldInventorySchema);
