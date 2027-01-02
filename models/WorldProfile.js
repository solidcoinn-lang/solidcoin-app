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
        // Identidade estável do morador (16/12/2026, §47): moradores não
        // têm _id (célula é _id:false), então o mercado de filhotes usa
        // este uid para reservar/transferir o animal certo mesmo se a
        // casa mudar de lote ou os índices mudarem. Moradores antigos
        // ganham uid ao carregar/anunciar (migração sem perda).
        uid: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
        especie: { type: String, required: true }, // chave do animal (WORLD_ITEMS)
        compradoEm: { type: Date, default: Date.now },
        lastCollected: { type: Date, default: Date.now }, // início do ciclo de 24h do morador
        // Cadeias de produção (Parte 1, 10/12/2026): para produzir, o
        // animal precisa ser ALIMENTADO (1 comida do inventário) e receber
        // ÁGUA (1 água do inventário) DEPOIS do início do ciclo atual
        // (lastCollected). Sem comida ou sem água, ele só não produz — não
        // morre. null = ainda não alimentado / sem água neste ciclo.
        alimentadoEm: { type: Date, default: null },
        aguaEm: { type: Date, default: null },
        // Reprodução dos animais de corte (16/12/2026, §46): sexo só nas
        // 8 espécies abatíveis ('femea' | 'macho'; null nas demais e nos
        // moradores antigos até a migração preguiçosa no servidor, que
        // atribui 'femea' a quem já existia — ninguém perde produção).
        // gestacao vive NA FÊMEA: chocagem (aves) ou prenhez (mamíferos)
        // com prazo; vencido o prazo, o filhote entra na casa se houver
        // vaga ou aguarda vaga (a gestacao continua aqui, com o sexo do
        // filhote já sorteado em filhoteSexo — nunca duplica). descansoAte
        // é o cooldown da fêmea depois de cada cria.
        sexo: { type: String, default: null },
        descansoAte: { type: Date, default: null },
        gestacao: {
            type: new mongoose.Schema({
                tipo: { type: String, required: true }, // 'chocagem' | 'prenhez'
                especie: { type: String, required: true },
                iniciadoEm: { type: Date, required: true },
                prontoEm: { type: Date, required: true }, // quando nasce/eclode
                filhoteSexo: { type: String, default: null }, // sorteado ao vencer o prazo
                // Mercado de ovos fecundados (16/12/2026, §47): ovo em
                // chocagem anunciado fica RESERVADO na fêmea (ela segue
                // chocando, sem ovo de consumo e sem abate, como antes)
                // até vender, cancelar ou o anúncio expirar no fim da
                // chocagem. anuncioPrecoSC é só exibição no balão.
                anuncioMercadoId: { type: String, default: null },
                anuncioPrecoSC: { type: Number, default: null }
            }, { _id: false }),
            default: null
        },
        // Mercado de filhotes (16/12/2026, §47): filhote jovem anunciado
        // fica RESERVADO na casa do vendedor (vaga ocupada; pode ser
        // alimentado/dar água, que prepara o ciclo e é preservado na
        // venda; não abate nem reproduz — jovem já não faz) até vender,
        // cancelar ou completar 24h (anúncio expira, vira adulto na
        // casa). anuncioPrecoSC é só exibição no balão.
        anuncioMercadoId: { type: String, default: null },
        anuncioPrecoSC: { type: Number, default: null }
    }],
    // Ovos fecundados comprados no mercado (§47): o ovo sai da fêmea do
    // vendedor e entra em chocagem NA CASA do comprador, sem depender
    // de uma fêmea dele — vive na célula, com o tempo restante
    // preservado (prontoEm é o mesmo do anúncio). Vencido o prazo, o
    // filhote entra na casa se houver vaga (XP do filhote para o dono
    // da casa); sem vaga, aguarda vaga aqui, com o sexo já sorteado e
    // gravado — mesmo comportamento da reprodução (§46). anuncio-
    // MercadoId permite revender o ovo ainda chocando (reserva como na
    // gestação da fêmea). Células existentes ganham lista vazia.
    ovosChocando: [{
        uid: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
        especie: { type: String, required: true }, // galinha | pato | peru
        iniciadoEm: { type: Date, required: true },
        prontoEm: { type: Date, required: true },
        filhoteSexo: { type: String, default: null },
        anuncioMercadoId: { type: String, default: null },
        anuncioPrecoSC: { type: Number, default: null }
    }],
    // Reprodução (§46): sexo do animal ANTIGO solto no mapa (célula
    // própria). A migração atribui 'femea' (produção intacta); animal
    // solto não reproduz — reprodução é dentro da casa da espécie.
    sexo: { type: String, default: null },
    // Cadeias de produção (Parte 1, 10/12/2026): animais ANTIGOS no mapa
    // como célula própria usam estes dois campos na própria célula — a
    // mesma regra de alimentação vale para eles (ver §24 das notas).
    alimentadoEm: { type: Date, default: null },
    aguaEm: { type: Date, default: null },
    // NPCs moradores (Parte 2, 10/12/2026): só existe quando a célula é
    // uma residência (casa_simples, casa_familia, pousada, mansao ou
    // predio). Os NPCs vivem DENTRO da casa (não ocupam lote), chegam 1
    // por dia (no primeiro /status do dia) se houver vaga e pelo menos 1
    // serviço na cidade, e pagam aluguel 1x/dia por casa. ultimoAluguel
    // marca o dia da última coleta; diasInsatisfeito conta os dias
    // seguidos com satisfação < 40% (a partir de 3, 1 NPC vai embora/dia).
    npcs: [{
        nome: { type: String, required: true }, // nome gerado (sem repetir na casa)
        desenho: { type: String, required: true }, // variante do sprite: npc1..npc6
        chegouEm: { type: Date, default: Date.now }
    }],
    ultimoAluguel: { type: Date, default: null },
    diasInsatisfeito: { type: Number, default: 0 },
    // Economia fase 2 (15/12/2026, §44): adubadoEm marca o adubo aplicado
    // neste plantio (1x por plantio; a célula sai na colheita final, então
    // o próximo plantio nasce sem adubo). ultimoResiduoEm marca a última
    // coleta manual de resíduos deste lote (cooldown de 24h por lote).
    // Células existentes ganham os campos null — nada muda para ninguém.
    adubadoEm: { type: Date, default: null },
    ultimoResiduoEm: { type: Date, default: null },
    // Água com litros (16/12/2026, §54): rio/lago têm estoque em litros
    // que cai com a coleta manual e com a bomba do reservatório; zerou,
    // o lote volta a ser terra. null = célula antiga (migração preguiçosa
    // no servidor enche o estoque: rio 100 L, lago 150 L). O reservatório
    // guarda a água bombeada em reservatorioLitros (capacidade 50 L) e
    // bombeia 1x por ciclo (ultimoBombeamento).
    aguaLitros: { type: Number, default: null },
    reservatorioLitros: { type: Number, default: 0 },
    // Estrada-asfalto construível (17/12/2026, §59, pedido do Amaury):
    // fábrica/loja/casa pode ser construída EM CIMA do lote da estrada —
    // a célula vira a construção e estradaEmbaixo=true guarda que o
    // asfalto continua como piso (conta como estrada p/ os vizinhos;
    // remover/mover a construção devolve a estrada pura ao lote).
    // Células existentes ganham false — nada muda para ninguém.
    estradaEmbaixo: { type: Boolean, default: false },
    ultimoBombeamento: { type: Date, default: null },
    // Bomba enchendo até completar (28/12/2026, §54.1): ligada em
    // bombaLigadaEm, processa trechos de 1h (10 L/hora, 1 energia/hora)
    // a partir de bombaUltimoTrechoEm ao abrir o jogo/coletar; para ao
    // completar 50 L, ao secar o rio/lago ou ao faltar energia
    // (bombaParadaMotivo: 'cheio' | 'sem_agua' | 'sem_energia').
    bombaLigadaEm: { type: Date, default: null },
    bombaUltimoTrechoEm: { type: Date, default: null },
    bombaParadaMotivo: { type: String, default: null },
    // Saúde (§62, 17/12/2026): estoque de remédios da Farmácia/Hospital
    // (só nessas células; capacidade 50/30 validada no servidor) e a
    // data do último consumo diário pelos moradores. Células existentes
    // ganham lista vazia/null — hospital antigo segue contando como
    // serviço de Saúde, só não ganha o bônus até ser abastecido.
    estoqueRemedios: [{
        produto: { type: String, required: true }, // chave de WORLD_REMEDIOS (index.js)
        quantidade: { type: Number, default: 0 }
    }],
    ultimoConsumoRemedios: { type: Date, default: null },
    // Lojas da vida real (§63, 17/12/2026): estoque da Loja de Roupas/
    // Pizzaria/Sorveteria/Floricultura/Pet Shop (só nessas células;
    // capacidade validada no servidor) e a data da última venda diária
    // aos moradores. Células existentes ganham lista vazia/null.
    estoqueLoja: [{
        produto: { type: String, required: true }, // chave de WORLD_LOJAS (index.js)
        quantidade: { type: Number, default: 0 }
    }],
    ultimoConsumoLoja: { type: Date, default: null },
    // §78: represa (litros guardados, relógio da chuva e da última
    // liberação) e caixa d'água (litros guardados). Células existentes
    // ganham null/0 — nada muda para ninguém.
    represaLitros: { type: Number, default: null },
    ultimaChuvaRepresa: { type: Date, default: null },
    ultimaLiberacaoRepresa: { type: Date, default: null },
    caixaLitros: { type: Number, default: 0 }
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
    // NPCs moradores (Parte 2, 10/12/2026): data do último dia em que a
    // rotina diária de NPCs rodou (chegada de 1 NPC/casa + contagem de
    // insatisfação), no primeiro acesso do dia a /api/world/status.
    ultimoProcessoNpc: { type: Date, default: null },
    // Saúde (§62): data do último dia em que a rotina de remédios rodou
    // (farmácia vende / hospital consome, 1x/dia no primeiro /status).
    ultimoProcessoRemedios: { type: Date, default: null },
    // Lojas (§63): data do último dia em que a rotina das lojas rodou
    // (moradores compram, 1x/dia no primeiro /status).
    ultimoProcessoLojas: { type: Date, default: null },
    // Irrigação Automática (§74): data do último dia em que a irrigação
    // rodou sozinha (1x/dia no primeiro /status; o botão "Irrigar
    // agora" do balão não usa esta marcação).
    ultimoProcessoIrrigacao: { type: Date, default: null },
    // Banco épico (§64): cofre do jogador (SC fora do saldo, saque
    // devolve o mesmo valor) e relógio dos juros de 1%/dia.
    bancoCofreSC: { type: Number, default: 0 },
    ultimoJurosBanco: { type: Date, default: null },
    // Expansão do campo (§73, 21/12/2026): lotes comprados além do
    // 12×12 depois do nível 10, um a um, encostados no campo. Cada um
    // vira lote livre normal (plantar/construir/mover). Perfis antigos
    // ganham lista vazia — nada muda para quem não compra.
    lotesExpandidos: [{
        x: { type: Number, required: true },
        y: { type: Number, required: true },
        precoSC: { type: Number, default: 0 },
        compradoEm: { type: Date, default: Date.now }
    }],
    // Carros de entrega (§79, 25/12/2026): frota do jogador. Cada carro
    // pertence a um TIPO DE NEGÓCIO da cidade (padaria, frigorífico,
    // mercado... qualquer negócio) e mora numa Garagem (3 carros por
    // garagem). Na importação entre usuários o carro viaja consumindo
    // gasolina do inventário e fica ocupado até ocupadoAte; a cada 20
    // viagens pede revisão. Perfis antigos ganham lista vazia.
    carros: [{
        uid: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
        tipo: { type: String, required: true }, // carro_entrega | caminhonete | caminhao
        negocioItemId: { type: String, required: true }, // negócio dono do carro
        compradoEm: { type: Date, default: Date.now },
        viagens: { type: Number, default: 0 },
        viagensDesdeRevisao: { type: Number, default: 0 },
        ocupadoAte: { type: Date, default: null },
        ultimaEntrega: { type: String, default: '' }
    }],
    // Trabalhadores NPC (§94, 01/01/2027): agricultor (plantar/regar/
    // colher) e cuidador de animais (alimentar/dar água/coletar), pagos
    // com salário diário em SC do saldo do jogador. Salário só é cobrado
    // no dia em que o trabalhador realmente trabalha; sem saldo ele para
    // sem debitar e avisa. Perfis antigos ganham lista vazia.
    trabalhadores: [{
        uid: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
        tipo: { type: String, required: true }, // 'agricultor' | 'cuidador'
        nome: { type: String, required: true },
        desenho: { type: String, default: 'npc1' }, // sprite npc1..npc6
        contratadoEm: { type: Date, default: Date.now },
        salarioPagoDia: { type: Date, default: null }, // dia do último salário
        salarioHojeSC: { type: Number, default: 0 },   // salário já pago no dia (§95, proporcional)
        tarefasDia: { type: Date, default: null },     // dia da contagem de tarefas
        tarefasFeitasHoje: { type: Number, default: 0 },
        ultimoTrabalhoEm: { type: Date, default: null },
        ultimoRelatorio: { type: String, default: '' },
        paradoMotivo: { type: String, default: null }, // 'sem_saldo' | null
        ultimoAvisoSemSaldoDia: { type: Date, default: null },
        totalSalariosPagosSC: { type: Number, default: 0 },
        totalTarefas: { type: Number, default: 0 }
    }],
    // Clima real (§96/§97, 01/01/2027): crédito de chuva do dia —
    // litros por lote de rio/lago já creditados hoje pela chuva de
    // verdade da localização real do aparelho (teto por intensidade,
    // 1x/dia completando a diferença se apertar). Coordenada do GPS
    // nunca é guardada. climaCidade é legado do §96 (cidade digitada):
    // não vale mais (§97) e é apagado no próximo uso do clima.
    climaCidade: { type: String, default: '' },
    climaChuvaDia: { type: Date, default: null },
    climaChuvaLitrosPorLoteHoje: { type: Number, default: 0 },
    cells: { type: [WorldCellSchema], default: [] },
    updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.WorldProfile || mongoose.model('WorldProfile', WorldProfileSchema);
