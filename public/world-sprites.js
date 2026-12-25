/* ==========================================================================
   SOLIDWORLD — BIBLIOTECA DE SPRITES SVG (desenhos 2D originais)
   --------------------------------------------------------------------------
   Substitui TODOS os emojis do jogo por ilustrações 2D desenhadas em
   código, no estilo isométrico 2D do Town Star — sem copiar artes, sprites
   ou marcas do Town Star/Gala Games. Cada sprite é um SVG inline
   (viewBox 0 0 64 64), leve no celular, sem imagens externas.

   Paleta: verde da grama (#2f7a3d / #4ade80), dourado SolidCoin (#d4af37 /
   #f3c623) nos detalhes, céu/água azuis (#2b7fb8 / #6ec1f5). Sombreamento
   simples: lado claro de um lado, lado escuro do outro, para dar volume 2D.

   Uso (o dashboard carrega este arquivo antes do script principal):
       worldSprite('casa_simples')        -> '<svg ...>...</svg>' (64px)
       worldSprite('vaca', 46)            -> mesmo desenho, com 46×46px
       worldSprite('id-desconhecido')     -> sprite '?' (nunca quebra)
       worldSpriteIds()                   -> lista de ids disponíveis

   Para adicionar um item novo:
     1. desenhe o SVG aqui, numa entrada de WORLD_SPRITES (id = itemId do
        catálogo, ou um id novo para céu/ícone);
     2. use worldSprite(id) no HTML/JS do jogo (mapa, loja ou inspetor);
     3. se o item tiver animação de "idle" (balanço, pastar...), acrescente
        o seletor em bank-theme.css mirando `.world-iso-sprite svg` ou
        `.world-svg` dentro do lote — nunca anime o invólucro de posição.
   ========================================================================== */
(function (global) {
    'use strict';

    var SHADOW = '<ellipse cx="32" cy="57" rx="19" ry="3.5" fill="rgba(0,0,0,0.28)"/>';

    /* Pacote de sementes: envelope kraft com faixa da cor da espécie, um
       broto saindo do topo e o detalhe da planta na faixa. Um desenho por
       espécie, gerado pela mesma base (sementePacote). */
    function sementePacote(cor, detalhe) {
        return '<ellipse cx="32" cy="57" rx="14" ry="2.5" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M32 22 Q28 12 22 11 M32 22 Q36 12 42 11" stroke="#3f9e4d" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
            '<path d="M20 22 h24 v30 a4 4 0 0 1 -4 4 H24 a4 4 0 0 1 -4 -4 Z" fill="#d9b380"/>' +
            '<path d="M20 22 h24 v30 a4 4 0 0 1 -4 4 H24 a4 4 0 0 1 -4 -4 Z" fill="none" stroke="#b98d4f" stroke-width="1.5"/>' +
            '<rect x="20" y="22" width="24" height="5" fill="#b98d4f"/>' +
            '<rect x="20" y="31" width="24" height="12" fill="' + cor + '"/>' +
            detalhe +
            '<circle cx="26" cy="49" r="2.4" fill="#8a5a2b"/><circle cx="32" cy="51" r="2.4" fill="#7a4a21"/><circle cx="38" cy="49" r="2.4" fill="#8a5a2b"/>';
    }

    /* Saco de ração própria (15/12/2026, Fase B): base kraft comum,
       faixa e selo circular na cor da espécie e a silhueta do animal no
       selo — cada ração se reconhece de relance no inventário/mercado,
       sem depender só do nome. O xarope de abelha é garrafa (abaixo). */
    function racaoSaco(cor, silhueta) {
        return '<ellipse cx="32" cy="57" rx="16" ry="3" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M19 15 h26 l3 11 -4 26 a4 4 0 0 1 -4 4 H24 a4 4 0 0 1 -4 -4 l-4 -26 Z" fill="#d9b380"/>' +
            '<path d="M19 15 h26 l3 11 -4 26 a4 4 0 0 1 -4 4 H24 a4 4 0 0 1 -4 -4 l-4 -26 Z" fill="none" stroke="#b98d4f" stroke-width="1.5"/>' +
            '<path d="M19 15 h26 l1.2 4.5 H17.8 Z" fill="#8a5a2b"/>' +
            '<rect x="17.5" y="24" width="29" height="7" fill="' + cor + '"/>' +
            '<circle cx="32" cy="42" r="10.5" fill="#fdf6e3" stroke="' + cor + '" stroke-width="2.2"/>' +
            silhueta +
            '<g fill="#a8842a"><circle cx="24" cy="53" r="1.7"/><circle cx="29" cy="54" r="1.7"/><circle cx="35" cy="54" r="1.7"/><circle cx="40" cy="53" r="1.7"/></g>';
    }

    /* Economia fase 2 (15/12/2026, Fase B): bases dos 41 produtos novos
       + Frigorífico e Mina Profunda. Peça de carne em tábua (cor por
       espécie), prato servido, lingote empilhado e saco com selo — cada
       item se reconhece de relance, sem emoji, no padrão dos demais. */
    function carneTabua(cor, corEscura, detalhe) {
        return '<ellipse cx="32" cy="54" rx="21" ry="3.6" fill="rgba(0,0,0,0.22)"/>' +
            '<rect x="10" y="40" width="44" height="12" rx="4" fill="#c98d4e"/>' +
            '<rect x="10" y="40" width="44" height="12" rx="4" fill="none" stroke="#8a5a2b" stroke-width="1.5"/>' +
            '<path d="M14 46 h36" stroke="#a06a35" stroke-width="1.5"/>' +
            '<path d="M15 38 Q17 22 34 21 Q49 22 50 31 Q49 41 33 41 Q17 41 15 38 Z" fill="' + cor + '"/>' +
            '<path d="M15 38 Q17 22 34 21 Q49 22 50 31 Q49 41 33 41 Q17 41 15 38 Z" fill="none" stroke="' + corEscura + '" stroke-width="1.6"/>' +
            detalhe;
    }
    function pratoServido(corPrato, conteudo) {
        return '<ellipse cx="32" cy="44" rx="24" ry="13" fill="' + corPrato + '" stroke="#d8cdb8" stroke-width="1.6"/>' +
            '<ellipse cx="32" cy="43" rx="18" ry="9.5" fill="#f7ead0"/>' + conteudo;
    }
    function lingotes(cor, corClara, corEscura) {
        var barra = function (x, y, w) {
            return '<polygon points="' + x + ',' + (y + 8) + ' ' + (x + w) + ',' + (y + 8) + ' ' + (x + w + 5) + ',' + y + ' ' + (x + 5) + ',' + y + '" fill="' + corClara + '"/>' +
                '<rect x="' + x + '" y="' + (y + 8) + '" width="' + w + '" height="7" fill="' + cor + '"/>' +
                '<polygon points="' + (x + w) + ',' + (y + 8) + ' ' + (x + w + 5) + ',' + y + ' ' + (x + w + 5) + ',' + (y + 7) + ' ' + (x + w) + ',' + (y + 15) + '" fill="' + corEscura + '"/>';
        };
        return '<ellipse cx="32" cy="55" rx="21" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            barra(11, 37, 32) + barra(15, 25, 30) + barra(19, 13, 26) +
            '<path d="M24 17 h16 M20 29 h18" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.75"/>';
    }
    function sacoProduto(corSaco, corFaixa, selo) {
        return '<ellipse cx="32" cy="56" rx="16" ry="3" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M20 16 h24 l3 10 -4 26 a4 4 0 0 1 -4 4 H25 a4 4 0 0 1 -4 -4 l-4 -26 Z" fill="' + corSaco + '"/>' +
            '<path d="M20 16 h24 l3 10 -4 26 a4 4 0 0 1 -4 4 H25 a4 4 0 0 1 -4 -4 l-4 -26 Z" fill="none" stroke="rgba(0,0,0,0.28)" stroke-width="1.5"/>' +
            '<path d="M20 16 h24 l1 4.5 H19 Z" fill="' + corFaixa + '"/>' +
            '<rect x="17.5" y="25" width="29" height="6.5" fill="' + corFaixa + '"/>' + selo;
    }

    var WORLD_SPRITES = {
        /* ------------------------- TERRENO / ÁGUA ------------------------- */
        estrada:
            '<polygon points="32,24 58,38 32,52 6,38" fill="#4a4f59"/>' +
            '<polygon points="32,27 54,38 32,49 10,38" fill="#5b606c"/>' +
            '<line x1="12" y1="38" x2="52" y2="38" stroke="#f5f5f5" stroke-width="2.5" stroke-dasharray="6 5" stroke-linecap="round"/>' +
            '<polygon points="32,24 58,38 32,52 6,38" fill="none" stroke="#2f333b" stroke-width="1.5"/>',
        rio:
            /* Losango de água no formato do lote (64×32 em proporção 2:1
               dentro do viewBox 64×64): a água preenche o lote, não flutua
               acima dele. As ondas ficam dentro do losango. */
            '<polygon points="32,14 60,32 32,50 4,32" fill="#14608a"/>' +
            '<polygon points="32,18 56,32 32,46 8,32" fill="#2b7fb8"/>' +
            '<polygon points="32,22 50,32 32,42 14,32" fill="#3d9bd4"/>' +
            '<path d="M18 29 Q25 26 32 29 T46 29" fill="none" stroke="#a8dcf9" stroke-width="1.8" stroke-linecap="round"/>' +
            '<path d="M20 36 Q27 33 34 36 T46 36" fill="none" stroke="#7fd4ff" stroke-width="1.8" stroke-linecap="round" opacity="0.85"/>' +
            '<circle cx="44" cy="26" r="1.6" fill="#d8f1ff"/><circle cx="20" cy="38" r="1.3" fill="#d8f1ff"/>',
        lago:
            '<polygon points="32,14 60,32 32,50 4,32" fill="#14608a"/>' +
            '<polygon points="32,18 56,32 32,46 8,32" fill="#2b7fb8"/>' +
            '<ellipse cx="32" cy="32" rx="18" ry="7" fill="#3d9bd4"/>' +
            '<path d="M16 30 Q23 27 30 30 T44 30" fill="none" stroke="#a8dcf9" stroke-width="1.8" stroke-linecap="round"/>' +
            '<path d="M20 37 Q27 34 34 37" fill="none" stroke="#7fd4ff" stroke-width="1.6" stroke-linecap="round"/>' +
            '<ellipse cx="45" cy="35" rx="6" ry="2.6" fill="#3f9e4d"/>' +
            '<circle cx="45" cy="32.5" r="2.2" fill="#f472b6"/><circle cx="43.5" cy="34" r="1.2" fill="#fbcfe8"/>' +
            '<path d="M14 26 q1.6 -6 3.2 0 M19 24 q1.6 -6 3.2 0" stroke="#57b368" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
        /* Reservatório com Bomba (16/12/2026, §54): caixa d'água azul
           sobre pés de madeira, nível de água visível, bomba com cano
           e manivela ao lado puxando do rio/lago vizinho. */
        reservatorio_agua:
            SHADOW +
            '<path d="M18 44 L15 57 M46 44 L49 57 M20 51 h24" stroke="#8a5a2b" stroke-width="3" stroke-linecap="round"/>' +
            '<rect x="14" y="14" width="36" height="30" rx="5" fill="#2b7fb8"/>' +
            '<path d="M14 27 h36 v12 a5 5 0 0 1 -5 5 H19 a5 5 0 0 1 -5 -5 Z" fill="#3d9bd4"/>' +
            '<path d="M14 27 q6 -3.5 12 0 t12 0 t12 0" fill="none" stroke="#a8dcf9" stroke-width="2.2" stroke-linecap="round"/>' +
            '<rect x="14" y="14" width="36" height="30" rx="5" fill="none" stroke="#14608a" stroke-width="2.4"/>' +
            '<path d="M11 14 L32 6 L53 14 Z" fill="#315c3b"/>' +
            '<path d="M11 14 L32 6 L53 14" fill="none" stroke="#e6bd58" stroke-width="2" stroke-linejoin="round"/>' +
            '<path d="M32 21 q5 6.5 5 10 a5 5 0 1 1 -10 0 q0 -3.5 5 -10" fill="#d8f1ff" opacity="0.9"/>' +
            '<path d="M50 38 h6 a4 4 0 0 1 4 4 v8" fill="none" stroke="#5b6472" stroke-width="3" stroke-linecap="round"/>' +
            '<circle cx="57" cy="38" r="4.6" fill="#e6bd58" stroke="#9a7629" stroke-width="1.8"/>' +
            '<path d="M57 34.5 v7 M53.5 38 h7" stroke="#9a7629" stroke-width="1.8" stroke-linecap="round"/>' +
            '<path d="M8 54 q4 -2.6 8 0 t8 0" fill="none" stroke="#7fd4ff" stroke-width="2" stroke-linecap="round"/>',
        /* Irrigação Automática (24/12/2026, §74): bomba azul com cano
           saindo para os lados e aspersores jogando água em arco sobre
           a terra verde — puxa do rio/lago e rega as plantações. */
        irrigacao_automatica:
            SHADOW +
            '<polygon points="32,38 58,50 32,62 6,50" fill="#57b368"/>' +
            '<path d="M10 50 h44 M32 42 v16" stroke="#2f7a3d" stroke-width="2" stroke-linecap="round" opacity="0.7"/>' +
            '<rect x="24" y="26" width="16" height="16" rx="3" fill="#2b7fb8"/>' +
            '<rect x="24" y="26" width="16" height="16" rx="3" fill="none" stroke="#14608a" stroke-width="2.2"/>' +
            '<circle cx="32" cy="34" r="4.4" fill="#e6bd58" stroke="#9a7629" stroke-width="1.8"/>' +
            '<path d="M32 30.5 v7 M28.5 34 h7" stroke="#9a7629" stroke-width="1.6" stroke-linecap="round"/>' +
            '<path d="M24 38 H12 M40 38 h12 M32 42 v8" stroke="#5b6472" stroke-width="3" stroke-linecap="round"/>' +
            '<path d="M12 38 v-6 M52 38 v-6 M32 50 v-5" stroke="#5b6472" stroke-width="2.6" stroke-linecap="round"/>' +
            '<path d="M12 32 q-6 -7 -11 -6 M12 32 q0 -8 5 -11 M52 32 q6 -7 11 -6 M52 32 q0 -8 -5 -11 M32 45 q-6 -6 -11 -5 M32 45 q6 -6 11 -5" fill="none" stroke="#7fd4ff" stroke-width="2" stroke-linecap="round"/>' +
            '<circle cx="2" cy="27" r="1.6" fill="#a8dcf9"/><circle cx="62" cy="27" r="1.6" fill="#a8dcf9"/><circle cx="17" cy="22" r="1.4" fill="#a8dcf9"/><circle cx="47" cy="22" r="1.4" fill="#a8dcf9"/><circle cx="21" cy="41" r="1.4" fill="#d8f1ff"/><circle cx="43" cy="41" r="1.4" fill="#d8f1ff"/>',
        ponte:
            '<path d="M6 40 Q32 18 58 40 L58 46 Q32 26 6 46 Z" fill="#8a5a2b"/>' +
            '<rect x="4" y="34" width="56" height="7" rx="2" fill="#a06a35"/>' +
            '<rect x="4" y="34" width="56" height="2.5" fill="#c98d4e"/>' +
            '<g stroke="#5d3617" stroke-width="2"><line x1="10" y1="34" x2="10" y2="28"/><line x1="22" y1="34" x2="22" y2="26"/><line x1="32" y1="34" x2="32" y2="25"/><line x1="42" y1="34" x2="42" y2="26"/><line x1="54" y1="34" x2="54" y2="28"/></g>' +
            '<line x1="6" y1="27" x2="58" y2="27" stroke="#5d3617" stroke-width="2"/>' +
            '<path d="M10 52 Q18 48 26 52 T42 52 T58 52" fill="none" stroke="#7fd4ff" stroke-width="2" stroke-linecap="round"/>',

        /* ------------------------- PLANTAS ------------------------- */
        arvore:
            SHADOW +
            '<rect x="29" y="38" width="6" height="17" rx="2" fill="#7a4a21"/>' +
            '<circle cx="32" cy="28" r="15" fill="#3f9e4d"/>' +
            '<circle cx="21" cy="34" r="10" fill="#57b368"/>' +
            '<circle cx="43" cy="34" r="10" fill="#2f7a3d"/>' +
            '<circle cx="32" cy="22" r="9" fill="#57b368"/>' +
            '<circle cx="24" cy="26" r="2" fill="#f3c623"/><circle cx="40" cy="30" r="2" fill="#f3c623"/><circle cx="33" cy="34" r="2" fill="#d4af37"/>',
        pinheiro:
            SHADOW +
            '<rect x="29" y="44" width="6" height="11" rx="2" fill="#5d3617"/>' +
            '<polygon points="32,8 48,32 16,32" fill="#2a7d3e"/>' +
            '<polygon points="32,18 51,42 13,42" fill="#1f6b33"/>' +
            '<polygon points="32,28 54,52 10,52" fill="#35994b"/>' +
            '<polygon points="32,8 48,32 32,32" fill="#1f6b33" opacity="0.55"/>' +
            '<circle cx="32" cy="8" r="2.2" fill="#f3c623"/>',
        palmeira:
            SHADOW +
            '<path d="M30 55 Q28 36 36 22" stroke="#8a5a2b" stroke-width="5" fill="none" stroke-linecap="round"/>' +
            '<path d="M36 22 Q22 12 12 18 Q24 20 34 26" fill="#3f9e4d"/>' +
            '<path d="M36 22 Q50 10 60 16 Q48 20 38 26" fill="#57b368"/>' +
            '<path d="M36 22 Q30 6 20 6 Q28 14 34 24" fill="#2f7a3d"/>' +
            '<path d="M36 22 Q42 6 52 8 Q44 14 38 24" fill="#4ade80"/>' +
            '<circle cx="33" cy="25" r="3" fill="#7a4a21"/><circle cx="39" cy="26" r="3" fill="#5d3617"/>',
        milho:
            SHADOW +
            '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
            '<path d="M16 46 Q14 30 20 20 M32 46 Q32 28 32 16 M48 46 Q50 30 44 20" stroke="#3f9e4d" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
            '<path d="M20 26 Q12 22 10 14 M20 30 Q28 26 30 18 M32 22 Q24 18 22 10 M32 26 Q40 22 42 14 M44 26 Q52 22 54 14 M44 30 Q36 26 34 18" stroke="#57b368" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="20" cy="34" rx="3.4" ry="6" fill="#f3c623"/><ellipse cx="32" cy="30" rx="3.4" ry="6" fill="#f3c623"/><ellipse cx="44" cy="34" rx="3.4" ry="6" fill="#f3c623"/>' +
            '<path d="M17 32 h6 M29 28 h6 M41 32 h6" stroke="#d4af37" stroke-width="1.2"/>',
        /* Plantação de cana-de-açúcar (15/12/2026): colmos altos e
           segmentados em verde-amarelado, folhas longas arqueadas. */
        cana_acucar:
            SHADOW +
            '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
            '<path d="M10 50 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<g stroke-linecap="round"><path d="M18 46 V22" stroke="#7cb342" stroke-width="4.5"/><path d="M32 46 V14" stroke="#8bc34a" stroke-width="5"/><path d="M46 46 V22" stroke="#7cb342" stroke-width="4.5"/></g>' +
            '<g stroke="#558b2f" stroke-width="1.6"><path d="M15.5 38 h5 M15.5 30 h5 M29.5 38 h5 M29.5 29 h5 M29.5 20 h5 M43.5 38 h5 M43.5 30 h5"/></g>' +
            '<path d="M18 24 Q8 18 6 8 Q14 12 19 20 M32 16 Q22 8 14 8 Q24 14 31 20 M32 16 Q42 8 50 8 Q40 14 33 20 M46 24 Q56 18 58 8 Q50 12 45 20" fill="#4ade80"/>' +
            '<path d="M18 30 Q10 28 6 20 M46 30 Q54 28 58 20" stroke="#3f9e4d" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
        /* Plantações dos ingredientes das rações (15/12/2026, Fase B).
           O mesmo desenho serve no mapa e no inventário (como milho/
           trigo): soja = arbusto com vagens; capim = touceira alta de
           forragem; cenoura = fileira de cenouras com as folhas. */
        soja:
            SHADOW +
            '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
            '<path d="M10 50 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<path d="M18 46 Q16 32 20 24 M32 46 Q32 30 32 18 M46 46 Q48 32 44 24" stroke="#2f7a3d" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="20" cy="22" rx="8" ry="6" fill="#3f9e4d" transform="rotate(-18 20 22)"/>' +
            '<ellipse cx="44" cy="22" rx="8" ry="6" fill="#57b368" transform="rotate(18 44 22)"/>' +
            '<ellipse cx="32" cy="16" rx="9" ry="6.5" fill="#4ade80"/>' +
            '<ellipse cx="25" cy="30" rx="7" ry="5" fill="#57b368" transform="rotate(-14 25 30)"/>' +
            '<ellipse cx="39" cy="30" rx="7" ry="5" fill="#3f9e4d" transform="rotate(14 39 30)"/>' +
            '<g fill="#d9c27a" stroke="#a8842a" stroke-width="1"><ellipse cx="17" cy="36" rx="2.6" ry="5.5" transform="rotate(-16 17 36)"/><ellipse cx="27" cy="40" rx="2.6" ry="5.5" transform="rotate(10 27 40)"/><ellipse cx="37" cy="40" rx="2.6" ry="5.5" transform="rotate(-10 37 40)"/><ellipse cx="47" cy="36" rx="2.6" ry="5.5" transform="rotate(16 47 36)"/><ellipse cx="32" cy="33" rx="2.6" ry="5.5"/></g>' +
            '<g fill="#f3e2a0"><circle cx="26.4" cy="37" r="1.1"/><circle cx="36.4" cy="37" r="1.1"/><circle cx="31.4" cy="30" r="1.1"/></g>',
        capim:
            SHADOW +
            '<rect x="8" y="47" width="48" height="8" rx="3" fill="#6b4423"/>' +
            '<path d="M10 51 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<g fill="none" stroke-linecap="round">' +
            '<path d="M14 47 Q8 28 6 14" stroke="#3f9e4d" stroke-width="3.4"/><path d="M20 47 Q16 24 14 8" stroke="#57b368" stroke-width="3.6"/>' +
            '<path d="M26 47 Q24 22 24 6" stroke="#2f7a3d" stroke-width="3.6"/><path d="M32 47 Q32 20 34 5" stroke="#4ade80" stroke-width="3.8"/>' +
            '<path d="M38 47 Q40 22 42 8" stroke="#57b368" stroke-width="3.6"/><path d="M44 47 Q48 24 50 10" stroke="#3f9e4d" stroke-width="3.4"/>' +
            '<path d="M50 47 Q56 30 58 18" stroke="#2f7a3d" stroke-width="3.2"/>' +
            '<path d="M17 47 Q12 34 8 28 M47 47 Q52 34 56 28" stroke="#4ade80" stroke-width="2.8"/></g>' +
            '<g fill="#d9c27a"><ellipse cx="14" cy="9" rx="2" ry="4" transform="rotate(-12 14 9)"/><ellipse cx="34" cy="7" rx="2" ry="4.2" transform="rotate(8 34 7)"/><ellipse cx="50" cy="11" rx="2" ry="4" transform="rotate(14 50 11)"/></g>',
        cenoura:
            SHADOW +
            '<rect x="8" y="42" width="48" height="13" rx="4" fill="#6b4423"/>' +
            '<path d="M8 48 h48" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<g stroke="#3f9e4d" stroke-width="2.6" fill="none" stroke-linecap="round">' +
            '<path d="M16 42 l-6 -12 M16 42 l0 -14 M16 42 l6 -12"/>' +
            '<path d="M32 42 l-6 -14 M32 42 l0 -16 M32 42 l6 -14"/>' +
            '<path d="M48 42 l-6 -12 M48 42 l0 -14 M48 42 l6 -12"/></g>' +
            '<g fill="#57b368"><ellipse cx="10" cy="29" rx="3.4" ry="2.2" transform="rotate(-30 10 29)"/><ellipse cx="22" cy="29" rx="3.4" ry="2.2" transform="rotate(30 22 29)"/><ellipse cx="26" cy="27" rx="3.6" ry="2.4" transform="rotate(-30 26 27)"/><ellipse cx="38" cy="27" rx="3.6" ry="2.4" transform="rotate(30 38 27)"/><ellipse cx="42" cy="29" rx="3.4" ry="2.2" transform="rotate(-30 42 29)"/><ellipse cx="54" cy="29" rx="3.4" ry="2.2" transform="rotate(30 54 29)"/></g>' +
            '<polygon points="16,40 11.5,53 20.5,53" fill="#e07830"/><polygon points="32,40 27,55 37,55" fill="#f08c3c"/><polygon points="48,40 43.5,53 52.5,53" fill="#e07830"/>' +
            '<path d="M13.5 46 h5 M29.5 47 h5 M45.5 46 h5" stroke="#c2570f" stroke-width="1.6" stroke-linecap="round"/>',
        /* Plantas medicinais (§62, 17/12/2026): camomila = flores
           brancas de centro amarelo; hortelã = folhas verde-azuladas;
           erva-cidreira = folhas longas verde-claras; babosa = roseta
           de folhas grossas pontudas; gengibre = folhas finas com o
           rizoma bege aparecendo na terra. Mesmo desenho no mapa e no
           inventário, como as demais plantações. */
        camomila:
            SHADOW +
            '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
            '<path d="M10 50 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<path d="M18 46 Q16 34 14 27 M32 46 Q32 32 32 22 M46 46 Q48 34 50 27 M25 46 Q24 37 22 32 M39 46 Q40 37 42 32" stroke="#3f9e4d" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
            '<g><circle cx="14" cy="24" r="5.4" fill="#ffffff"/><circle cx="32" cy="19" r="6.2" fill="#ffffff"/><circle cx="50" cy="24" r="5.4" fill="#ffffff"/><circle cx="22" cy="30" r="4.4" fill="#fdf6e3"/><circle cx="42" cy="30" r="4.4" fill="#fdf6e3"/></g>' +
            '<g fill="#f3c623"><circle cx="14" cy="24" r="2.4"/><circle cx="32" cy="19" r="2.8"/><circle cx="50" cy="24" r="2.4"/><circle cx="22" cy="30" r="2"/><circle cx="42" cy="30" r="2"/></g>',
        hortela:
            SHADOW +
            '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
            '<path d="M10 50 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<path d="M20 46 Q19 34 20 25 M32 46 Q32 32 32 20 M44 46 Q45 34 44 25" stroke="#1f7a5c" stroke-width="2.8" fill="none" stroke-linecap="round"/>' +
            '<g fill="#2fae7d"><ellipse cx="14" cy="30" rx="7" ry="4.4" transform="rotate(-28 14 30)"/><ellipse cx="26" cy="27" rx="7" ry="4.4" transform="rotate(24 26 27)"/><ellipse cx="38" cy="27" rx="7" ry="4.4" transform="rotate(-24 38 27)"/><ellipse cx="50" cy="30" rx="7" ry="4.4" transform="rotate(28 50 30)"/></g>' +
            '<g fill="#4ade80"><ellipse cx="25" cy="18" rx="6.4" ry="4" transform="rotate(-22 25 18)"/><ellipse cx="39" cy="18" rx="6.4" ry="4" transform="rotate(22 39 18)"/><ellipse cx="32" cy="13" rx="6.6" ry="4.2"/></g>' +
            '<path d="M14 30 l8 -3 M44 33 l8 -4 M27 15 l9 -2" stroke="#166b4d" stroke-width="1.4" stroke-linecap="round"/>',
        erva_cidreira:
            SHADOW +
            '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
            '<path d="M10 50 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<path d="M18 46 Q14 30 8 20 M26 46 Q24 28 20 15 M32 46 Q32 26 32 12 M38 46 Q40 28 44 15 M46 46 Q50 30 56 20" stroke="#57b368" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<g fill="#a7e08a"><ellipse cx="10" cy="22" rx="7.4" ry="3.8" transform="rotate(-38 10 22)"/><ellipse cx="21" cy="17" rx="7.6" ry="3.8" transform="rotate(-24 21 17)"/><ellipse cx="32" cy="13" rx="7.8" ry="4"/><ellipse cx="43" cy="17" rx="7.6" ry="3.8" transform="rotate(24 43 17)"/><ellipse cx="54" cy="22" rx="7.4" ry="3.8" transform="rotate(38 54 22)"/></g>' +
            '<g fill="#d9f2c0"><ellipse cx="20" cy="30" rx="6.4" ry="3.4" transform="rotate(-26 20 30)"/><ellipse cx="44" cy="30" rx="6.4" ry="3.4" transform="rotate(26 44 30)"/></g>',
        babosa:
            SHADOW +
            '<rect x="8" y="47" width="48" height="8" rx="3" fill="#6b4423"/>' +
            '<path d="M10 51 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<path d="M32 48 Q28 30 32 12 Q36 30 32 48 Z" fill="#2f9e63"/>' +
            '<path d="M30 48 Q20 34 14 20 Q26 26 31 44 Z" fill="#3cb371"/>' +
            '<path d="M34 48 Q44 34 50 20 Q38 26 33 44 Z" fill="#27875a"/>' +
            '<path d="M29 48 Q16 42 8 34 Q20 34 29 44 Z" fill="#4ade80"/>' +
            '<path d="M35 48 Q48 42 56 34 Q44 34 35 44 Z" fill="#34a853"/>' +
            '<path d="M32 44 V18 M24 40 Q19 31 16 24 M40 40 Q45 31 48 24" stroke="#c8ecd0" stroke-width="1.6" fill="none" stroke-linecap="round" opacity="0.8"/>',
        gengibre:
            SHADOW +
            '<rect x="8" y="44" width="48" height="11" rx="3" fill="#6b4423"/>' +
            '<path d="M10 49 h44" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<path d="M22 44 Q18 28 12 18 M30 44 Q29 26 26 13 M38 44 Q39 26 42 13 M46 44 Q50 28 54 18" stroke="#3f9e4d" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<g fill="#57b368"><ellipse cx="13" cy="19" rx="7" ry="3.4" transform="rotate(-34 13 19)"/><ellipse cx="26" cy="14" rx="7.2" ry="3.4" transform="rotate(-14 26 14)"/><ellipse cx="42" cy="14" rx="7.2" ry="3.4" transform="rotate(14 42 14)"/><ellipse cx="53" cy="19" rx="7" ry="3.4" transform="rotate(34 53 19)"/></g>' +
            '<g fill="#e8c07a" stroke="#b98d4f" stroke-width="1.3"><ellipse cx="24" cy="48" rx="7" ry="4.6"/><ellipse cx="34" cy="50" rx="8" ry="5"/><ellipse cx="44" cy="48" rx="6.4" ry="4.2"/><circle cx="29" cy="45" r="3.4"/><circle cx="40" cy="45.4" r="3"/></g>',
        horta:
            SHADOW +
            '<rect x="8" y="40" width="48" height="15" rx="4" fill="#6b4423"/>' +
            '<path d="M8 47 h48 M8 52 h48" stroke="#4a2c14" stroke-width="1.5" opacity="0.6"/>' +
            '<g><path d="M16 40 l-4 -8 M16 40 l0 -9 M16 40 l4 -8" stroke="#3f9e4d" stroke-width="2.4" stroke-linecap="round"/><polygon points="16,40 12,50 20,50" fill="#e07830"/><polygon points="16,40 12,50 20,50" fill="#f08c3c" opacity="0.5"/></g>' +
            '<g><path d="M32 40 l-4 -8 M32 40 l0 -9 M32 40 l4 -8" stroke="#3f9e4d" stroke-width="2.4" stroke-linecap="round"/><polygon points="32,40 28,50 36,50" fill="#e07830"/></g>' +
            '<g><path d="M48 40 l-4 -8 M48 40 l0 -9 M48 40 l4 -8" stroke="#3f9e4d" stroke-width="2.4" stroke-linecap="round"/><polygon points="48,40 44,50 52,50" fill="#e07830"/></g>' +
            '<circle cx="24" cy="46" r="5" fill="#57b368"/><circle cx="40" cy="47" r="5" fill="#4ade80"/>',
        pomar:
            SHADOW +
            '<rect x="29" y="38" width="6" height="17" rx="2" fill="#7a4a21"/>' +
            '<circle cx="32" cy="27" r="14" fill="#57b368"/>' +
            '<circle cx="20" cy="33" r="9" fill="#3f9e4d"/>' +
            '<circle cx="44" cy="33" r="9" fill="#2f7a3d"/>' +
            '<circle cx="24" cy="24" r="3.4" fill="#e03131"/><circle cx="38" cy="20" r="3.4" fill="#e03131"/><circle cx="42" cy="32" r="3.4" fill="#c22525"/><circle cx="22" cy="34" r="3.4" fill="#e03131"/><circle cx="32" cy="30" r="3.4" fill="#c22525"/>' +
            '<circle cx="23" cy="23" r="1" fill="#ffb3b3"/><circle cx="37" cy="19" r="1" fill="#ffb3b3"/>',
        maca:
            '<circle cx="32" cy="36" r="20" fill="#e03131"/>' +
            '<circle cx="32" cy="36" r="20" fill="none" stroke="#a61e1e" stroke-width="2"/>' +
            '<path d="M32 18 Q33 10 40 8" stroke="#7a4a21" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<path d="M34 16 Q46 10 48 20 Q40 22 34 16" fill="#57b368"/>' +
            '<ellipse cx="24" cy="30" rx="5" ry="8" fill="#ff7b7b" opacity="0.7"/>',
        /* ----- Ampliação 10/12/2026: mais árvores (cada uma com copa e frutos próprios) ----- */
        eucalipto:
            SHADOW +
            '<rect x="30" y="34" width="5" height="21" rx="2" fill="#8a7a5a"/>' +
            '<ellipse cx="32" cy="22" rx="11" ry="17" fill="#5b8a72"/>' +
            '<ellipse cx="32" cy="22" rx="7" ry="13" fill="#6fa287"/>' +
            '<ellipse cx="32" cy="20" rx="4" ry="9" fill="#87b89e"/>' +
            '<path d="M32 39 V12" stroke="#4a7260" stroke-width="1.5" opacity="0.6"/>',
        limoeiro:
            SHADOW +
            '<rect x="29" y="38" width="6" height="17" rx="2" fill="#7a4a21"/>' +
            '<circle cx="32" cy="27" r="14" fill="#4ade80"/>' +
            '<circle cx="20" cy="33" r="9" fill="#3f9e4d"/>' +
            '<circle cx="44" cy="33" r="9" fill="#2f7a3d"/>' +
            '<ellipse cx="24" cy="26" rx="3.4" ry="4.4" fill="#f3c623"/><ellipse cx="38" cy="22" rx="3.4" ry="4.4" fill="#facc15"/><ellipse cx="42" cy="32" rx="3.4" ry="4.4" fill="#f3c623"/><ellipse cx="22" cy="34" rx="3.4" ry="4.4" fill="#facc15"/><ellipse cx="32" cy="30" rx="3.4" ry="4.4" fill="#f3c623"/>',
        mangueira:
            SHADOW +
            '<rect x="29" y="38" width="6" height="17" rx="2" fill="#6b4423"/>' +
            '<ellipse cx="32" cy="26" rx="18" ry="13" fill="#2f7a3d"/>' +
            '<circle cx="20" cy="32" r="10" fill="#3f9e4d"/><circle cx="44" cy="32" r="10" fill="#57b368"/>' +
            '<ellipse cx="24" cy="30" rx="3.6" ry="5" fill="#f97316" transform="rotate(-15 24 30)"/><ellipse cx="38" cy="26" rx="3.6" ry="5" fill="#ea580c" transform="rotate(15 38 26)"/><ellipse cx="42" cy="34" rx="3.6" ry="5" fill="#f97316" transform="rotate(-15 42 34)"/><ellipse cx="28" cy="36" rx="3.6" ry="5" fill="#fbbf24" transform="rotate(15 28 36)"/>',
        bananeira:
            SHADOW +
            '<path d="M32 55 Q30 42 32 30" stroke="#57b368" stroke-width="5" fill="none" stroke-linecap="round"/>' +
            '<path d="M32 30 Q16 18 8 24 Q20 28 30 34" fill="#3f9e4d"/>' +
            '<path d="M32 30 Q48 18 56 24 Q44 28 34 34" fill="#4ade80"/>' +
            '<path d="M32 30 Q28 12 16 10 Q26 18 30 28" fill="#2f7a3d"/>' +
            '<path d="M32 30 Q36 12 48 10 Q38 18 34 28" fill="#57b368"/>' +
            '<path d="M32 30 Q32 12 32 8 Q36 18 34 28" fill="#4ade80"/>' +
            '<g fill="#facc15"><ellipse cx="28" cy="40" rx="2.6" ry="5" transform="rotate(-12 28 40)"/><ellipse cx="34" cy="41" rx="2.6" ry="5" transform="rotate(10 34 41)"/><ellipse cx="31" cy="46" rx="2.6" ry="5"/></g>',
        laranjeira:
            SHADOW +
            '<rect x="29" y="38" width="6" height="17" rx="2" fill="#7a4a21"/>' +
            '<circle cx="32" cy="27" r="14" fill="#57b368"/>' +
            '<circle cx="20" cy="33" r="9" fill="#3f9e4d"/>' +
            '<circle cx="44" cy="33" r="9" fill="#2f7a3d"/>' +
            '<circle cx="24" cy="24" r="3.6" fill="#f97316"/><circle cx="38" cy="20" r="3.6" fill="#ea580c"/><circle cx="42" cy="32" r="3.6" fill="#f97316"/><circle cx="22" cy="34" r="3.6" fill="#ea580c"/><circle cx="32" cy="30" r="3.6" fill="#f97316"/>' +
            '<circle cx="23" cy="23" r="1" fill="#fdba74"/><circle cx="37" cy="19" r="1" fill="#fdba74"/>',
        coqueiro:
            SHADOW +
            '<path d="M30 55 Q28 36 36 22" stroke="#8a5a2b" stroke-width="5" fill="none" stroke-linecap="round"/>' +
            '<path d="M36 22 Q20 10 10 18 Q24 20 34 26" fill="#2f7a3d"/>' +
            '<path d="M36 22 Q52 8 62 16 Q48 20 38 26" fill="#3f9e4d"/>' +
            '<path d="M36 22 Q30 4 18 4 Q28 14 34 24" fill="#57b368"/>' +
            '<path d="M36 22 Q42 4 54 6 Q44 14 38 24" fill="#4ade80"/>' +
            '<circle cx="31" cy="27" r="4" fill="#5d3617"/><circle cx="39" cy="28" r="4" fill="#7a4a21"/><circle cx="35" cy="31" r="4" fill="#5d3617"/>',
        abacateiro:
            SHADOW +
            '<rect x="29" y="38" width="6" height="17" rx="2" fill="#7a4a21"/>' +
            '<circle cx="32" cy="27" r="14" fill="#3f9e4d"/>' +
            '<circle cx="20" cy="33" r="9" fill="#57b368"/>' +
            '<circle cx="44" cy="33" r="9" fill="#2f7a3d"/>' +
            '<path d="M24 24 c-2 4 0 7 3 7 c3 0 5 -3 3 -7 c-1 -2 -5 -2 -6 0" fill="#4d7c0f"/><path d="M38 20 c-2 4 0 7 3 7 c3 0 5 -3 3 -7 c-1 -2 -5 -2 -6 0" fill="#65a30d"/><path d="M42 32 c-2 4 0 7 3 7 c3 0 5 -3 3 -7 c-1 -2 -5 -2 -6 0" fill="#4d7c0f"/><path d="M22 34 c-2 4 0 7 3 7 c3 0 5 -3 3 -7 c-1 -2 -5 -2 -6 0" fill="#65a30d"/>',
        cerejeira:
            SHADOW +
            '<rect x="29" y="38" width="6" height="17" rx="2" fill="#5d3617"/>' +
            '<circle cx="32" cy="26" r="15" fill="#f9a8d4"/>' +
            '<circle cx="20" cy="32" r="10" fill="#f472b6"/>' +
            '<circle cx="44" cy="32" r="10" fill="#fbcfe8"/>' +
            '<circle cx="32" cy="20" r="9" fill="#f472b6"/>' +
            '<circle cx="26" cy="26" r="2" fill="#be185d"/><circle cx="38" cy="30" r="2" fill="#be185d"/><circle cx="32" cy="34" r="2" fill="#be185d"/><circle cx="42" cy="24" r="2" fill="#be185d"/>' +
            '<circle cx="14" cy="46" r="1.8" fill="#f9a8d4"/><circle cx="52" cy="48" r="1.8" fill="#f472b6"/><circle cx="48" cy="14" r="1.6" fill="#fbcfe8"/>',
        broto:
            '<path d="M32 52 V34" stroke="#3f9e4d" stroke-width="3" stroke-linecap="round"/>' +
            '<path d="M32 40 Q18 38 14 26 Q28 26 32 38" fill="#57b368"/>' +
            '<path d="M32 36 Q46 34 50 22 Q36 22 32 34" fill="#4ade80"/>' +
            '<ellipse cx="32" cy="55" rx="12" ry="2.5" fill="rgba(0,0,0,0.2)"/>',

        /* ------------------------- ANIMAIS ------------------------- */
        galinha:
            SHADOW +
            '<path d="M26 52 v-6 M36 52 v-6" stroke="#f08c3c" stroke-width="2.5" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="42" rx="15" ry="11" fill="#f5f0e6"/>' +
            '<ellipse cx="34" cy="42" rx="15" ry="11" fill="none" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<path d="M46 38 q8 -2 10 -8 q-2 8 -8 10" fill="#e8dfce"/>' +
            '<ellipse cx="36" cy="42" rx="8" ry="6" fill="#e8dfce"/>' +
            '<circle cx="20" cy="30" r="8" fill="#f5f0e6"/>' +
            '<path d="M16 23 q2 -6 5 -1 q2 -5 5 0 q1 -4 4 -1 l-1 5 h-12 Z" fill="#e03131"/>' +
            '<polygon points="12,30 5,33 12,35" fill="#f08c3c"/>' +
            '<circle cx="18" cy="29" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M18 37 q3 4 0 7" stroke="#e03131" stroke-width="2" fill="none"/>',
        ovelha:
            SHADOW +
            '<path d="M22 50 v-6 M28 51 v-6 M38 51 v-6 M44 50 v-6" stroke="#3a3a3a" stroke-width="3" stroke-linecap="round"/>' +
            '<circle cx="32" cy="38" r="15" fill="#f8f8f4"/>' +
            '<circle cx="20" cy="40" r="9" fill="#f8f8f4"/><circle cx="44" cy="40" r="9" fill="#f8f8f4"/>' +
            '<circle cx="24" cy="30" r="8" fill="#ffffff"/><circle cx="40" cy="30" r="8" fill="#ffffff"/>' +
            '<circle cx="32" cy="28" r="8" fill="#f8f8f4"/>' +
            '<ellipse cx="17" cy="36" rx="6.5" ry="8" fill="#4a4a4a"/>' +
            '<circle cx="15" cy="34" r="1.8" fill="#fff"/><circle cx="15" cy="39" r="1.2" fill="#fff" opacity="0.7"/>' +
            '<ellipse cx="46" cy="28" rx="4" ry="2.5" fill="#e8e8e0" transform="rotate(-20 46 28)"/>',
        porco:
            SHADOW +
            '<path d="M22 50 v-6 M30 51 v-6 M38 51 v-6 M44 50 v-6" stroke="#c97b8e" stroke-width="3" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="40" rx="16" ry="12" fill="#f2a0b5"/>' +
            '<ellipse cx="33" cy="40" rx="16" ry="12" fill="none" stroke="#d67f97" stroke-width="1.5"/>' +
            '<circle cx="16" cy="34" r="8.5" fill="#f2a0b5"/>' +
            '<polygon points="12,27 10,20 17,24" fill="#f2a0b5"/><polygon points="20,26 22,19 25,25" fill="#f2a0b5"/>' +
            '<ellipse cx="11" cy="35" rx="4.5" ry="3.5" fill="#e07f9c"/>' +
            '<circle cx="10" cy="35" r="1" fill="#a34a63"/><circle cx="13" cy="35" r="1" fill="#a34a63"/>' +
            '<circle cx="15" cy="31" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M49 38 q6 -2 4 4 q-2 4 -5 2" stroke="#d67f97" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
        vaca:
            SHADOW +
            '<path d="M20 50 v-8 M28 51 v-8 M40 51 v-8 M48 50 v-8" stroke="#f5f0e6" stroke-width="4" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12" fill="#f5f0e6"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12" fill="none" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<ellipse cx="30" cy="36" rx="6" ry="4.5" fill="#2b2b2b"/><ellipse cx="42" cy="44" rx="5" ry="4" fill="#2b2b2b"/><ellipse cx="24" cy="44" rx="3.5" ry="3" fill="#2b2b2b"/>' +
            '<ellipse cx="16" cy="32" rx="8" ry="9" fill="#f5f0e6"/>' +
            '<path d="M11 25 q-3 -6 1 -7 q3 3 2 6 M21 25 q3 -6 -1 -7 q-3 3 -2 6" fill="#f3c623"/>' +
            '<ellipse cx="16" cy="37" rx="5.5" ry="4" fill="#f2c9c9"/>' +
            '<circle cx="14" cy="37" r="1" fill="#a34a63"/><circle cx="18" cy="37" r="1" fill="#a34a63"/>' +
            '<circle cx="13" cy="30" r="1.8" fill="#1a1a1a"/><circle cx="19" cy="30" r="1.8" fill="#1a1a1a"/>' +
            '<ellipse cx="34" cy="50" rx="6" ry="3.5" fill="#f2c9c9"/>' +
            '<path d="M51 36 q6 2 4 10" stroke="#f5f0e6" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="55" cy="47" r="2.5" fill="#2b2b2b"/>',
        cavalo:
            SHADOW +
            '<path d="M20 50 v-9 M28 51 v-9 M40 51 v-9 M48 50 v-9" stroke="#6b4423" stroke-width="3.5" stroke-linecap="round"/>' +
            '<ellipse cx="32" cy="40" rx="16" ry="11" fill="#8a5a2b"/>' +
            '<rect x="24" y="28" width="16" height="9" rx="3" fill="#d4af37"/>' +
            '<path d="M44 36 Q46 22 40 14 L34 18 Q38 26 36 36" fill="#8a5a2b"/>' +
            '<path d="M40 14 q6 -2 8 4 l-3 8 q-6 0 -8 -4 Z" fill="#8a5a2b"/>' +
            '<path d="M44 12 q4 -4 2 -8 q-4 2 -5 6" fill="#5d3617"/>' +
            '<path d="M46 18 q-2 -8 2 -12" stroke="#5d3617" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<circle cx="45" cy="17" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M16 38 q-8 2 -6 12 q4 0 6 -8" stroke="#5d3617" stroke-width="4" fill="none" stroke-linecap="round"/>',
        peixe:
            '<ellipse cx="32" cy="34" rx="16" ry="10" fill="#3b9bd4"/>' +
            '<ellipse cx="32" cy="34" rx="16" ry="10" fill="none" stroke="#1d6a9e" stroke-width="1.5"/>' +
            '<polygon points="46,34 58,26 58,42" fill="#2b7fb8"/>' +
            '<path d="M36 25 q4 4 0 9 q-5 -4 0 -9" fill="#2b7fb8"/>' +
            '<circle cx="20" cy="32" r="2.4" fill="#fff"/><circle cx="20" cy="32" r="1.2" fill="#1a1a1a"/>' +
            '<path d="M26 28 q-3 6 0 12" stroke="#1d6a9e" stroke-width="1.8" fill="none"/>' +
            '<circle cx="10" cy="22" r="2" fill="#a8dcf9"/><circle cx="6" cy="16" r="1.5" fill="#a8dcf9"/><circle cx="14" cy="14" r="1.2" fill="#d8f1ff"/>',
        /* ----- Ampliação 10/12/2026: mais animais (de lado, como os atuais) ----- */
        pato:
            SHADOW +
            '<path d="M26 52 v-6 M36 52 v-6" stroke="#f08c3c" stroke-width="2.5" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="42" rx="15" ry="11" fill="#e8e8e0"/>' +
            '<ellipse cx="34" cy="42" rx="15" ry="11" fill="none" stroke="#c7cedb" stroke-width="1.5"/>' +
            '<ellipse cx="36" cy="42" rx="8" ry="6" fill="#d8d8ce"/>' +
            '<circle cx="19" cy="30" r="8" fill="#2f7a3d"/>' +
            '<polygon points="11,30 3,33 11,35" fill="#f08c3c"/>' +
            '<circle cx="17" cy="29" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M46 38 q8 -2 10 -8 q-2 8 -8 10" fill="#d8d8ce"/>',
        tilapia:
            '<ellipse cx="32" cy="34" rx="16" ry="10" fill="#8a94a6"/>' +
            '<ellipse cx="32" cy="34" rx="16" ry="10" fill="none" stroke="#5b6472" stroke-width="1.5"/>' +
            '<polygon points="46,34 58,26 58,42" fill="#6b7280"/>' +
            '<path d="M36 25 q4 4 0 9 q-5 -4 0 -9" fill="#6b7280"/>' +
            '<circle cx="20" cy="32" r="2.4" fill="#fff"/><circle cx="20" cy="32" r="1.2" fill="#1a1a1a"/>' +
            '<path d="M28 26 q-3 8 0 16 M34 26 q-3 8 0 16" stroke="#5b6472" stroke-width="1.8" fill="none"/>' +
            '<circle cx="10" cy="22" r="2" fill="#a8dcf9"/><circle cx="6" cy="16" r="1.5" fill="#a8dcf9"/>',
        coelho:
            SHADOW +
            '<path d="M22 50 v-6 M30 51 v-6 M38 51 v-6 M44 50 v-6" stroke="#8a7a6a" stroke-width="3" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="41" rx="15" ry="11" fill="#a8a29a"/>' +
            '<ellipse cx="33" cy="41" rx="15" ry="11" fill="none" stroke="#8a857e" stroke-width="1.5"/>' +
            '<circle cx="16" cy="34" r="8" fill="#a8a29a"/>' +
            '<ellipse cx="13" cy="20" rx="3" ry="10" fill="#a8a29a" transform="rotate(-12 13 20)"/>' +
            '<ellipse cx="20" cy="19" rx="3" ry="10" fill="#a8a29a" transform="rotate(8 20 19)"/>' +
            '<ellipse cx="13" cy="21" rx="1.4" ry="6" fill="#f2c9c9" transform="rotate(-12 13 21)"/>' +
            '<ellipse cx="20" cy="20" rx="1.4" ry="6" fill="#f2c9c9" transform="rotate(8 20 20)"/>' +
            '<circle cx="14" cy="33" r="1.8" fill="#1a1a1a"/>' +
            '<circle cx="11" cy="36" r="2" fill="#f2c9c9"/>' +
            '<circle cx="48" cy="42" r="5" fill="#e8e8e0"/>',
        abelha:
            '<ellipse cx="26" cy="28" rx="10" ry="13" fill="#fff" opacity="0.7" transform="rotate(-30 26 28)"/>' +
            '<ellipse cx="38" cy="26" rx="10" ry="13" fill="#fff" opacity="0.7" transform="rotate(30 38 26)"/>' +
            '<ellipse cx="32" cy="38" rx="13" ry="11" fill="#f3c623"/>' +
            '<path d="M22 34 q10 3 20 0 M21 40 q11 3 22 0" stroke="#2b2b2b" stroke-width="3" fill="none"/>' +
            '<circle cx="44" cy="34" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M20 40 l-4 4" stroke="#2b2b2b" stroke-width="2" stroke-linecap="round"/>' +
            '<ellipse cx="32" cy="54" rx="14" ry="2.5" fill="rgba(0,0,0,0.2)"/>',
        peru:
            SHADOW +
            '<path d="M26 52 v-6 M36 52 v-6" stroke="#c98a1b" stroke-width="2.5" stroke-linecap="round"/>' +
            '<path d="M48 44 q12 -14 2 -28 q-4 12 -12 16 M48 44 q14 -6 12 -20 q-8 8 -14 10 M48 44 q8 -16 -4 -24 q0 12 -6 16" fill="#8a5a2b"/>' +
            '<ellipse cx="32" cy="42" rx="14" ry="11" fill="#6b4423"/>' +
            '<ellipse cx="32" cy="42" rx="14" ry="11" fill="none" stroke="#5d3617" stroke-width="1.5"/>' +
            '<ellipse cx="34" cy="42" rx="7" ry="6" fill="#8a5a2b"/>' +
            '<circle cx="18" cy="30" r="7.5" fill="#6b4423"/>' +
            '<polygon points="11,30 4,33 11,35" fill="#f3c623"/>' +
            '<path d="M17 37 q2 5 -1 8" stroke="#e03131" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
            '<circle cx="16" cy="29" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M18 24 q2 -5 5 -2" stroke="#e03131" stroke-width="2" fill="none" stroke-linecap="round"/>',
        cabra:
            SHADOW +
            '<path d="M20 50 v-8 M28 51 v-8 M40 51 v-8 M48 50 v-8" stroke="#e8e8e0" stroke-width="4" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12" fill="#f5f0e6"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12" fill="none" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<ellipse cx="30" cy="36" rx="6" ry="4.5" fill="#d8cdb8"/><ellipse cx="42" cy="44" rx="5" ry="4" fill="#d8cdb8"/>' +
            '<ellipse cx="16" cy="32" rx="8" ry="9" fill="#f5f0e6"/>' +
            '<path d="M11 26 q-6 -4 -4 -10 q6 2 6 8 M21 26 q6 -4 4 -10 q-6 2 -6 8" fill="none" stroke="#a8842a" stroke-width="2.5" stroke-linecap="round"/>' +
            '<ellipse cx="16" cy="37" rx="5" ry="4" fill="#e8dfce"/>' +
            '<circle cx="14" cy="37" r="1" fill="#a34a63"/><circle cx="18" cy="37" r="1" fill="#a34a63"/>' +
            '<circle cx="13" cy="30" r="1.8" fill="#1a1a1a"/><circle cx="19" cy="30" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M16 41 q1 5 -2 7" stroke="#d8cdb8" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
            '<path d="M51 36 q6 2 4 10" stroke="#f5f0e6" stroke-width="3" fill="none" stroke-linecap="round"/>',
        gato:
            SHADOW +
            '<path d="M22 50 v-7 M30 51 v-7 M40 51 v-7 M46 50 v-7" stroke="#e07830" stroke-width="3.5" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="41" rx="15" ry="11" fill="#f08c3c"/>' +
            '<ellipse cx="33" cy="41" rx="15" ry="11" fill="none" stroke="#c2570f" stroke-width="1.5"/>' +
            '<path d="M24 33 q3 -3 6 0 M32 32 q3 -3 6 0 M40 33 q3 -3 6 0" stroke="#c2570f" stroke-width="1.8" fill="none"/>' +
            '<circle cx="17" cy="33" r="8" fill="#f08c3c"/>' +
            '<polygon points="12,27 11,19 17,24" fill="#f08c3c"/><polygon points="21,26 23,18 26,25" fill="#f08c3c"/>' +
            '<polygon points="13,26 12.5,21 15,24" fill="#f2c9c9"/><polygon points="22,25 23,20 24.5,24" fill="#f2c9c9"/>' +
            '<circle cx="15" cy="32" r="1.8" fill="#1a1a1a"/><circle cx="20" cy="32" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M12 36 q3 2 6 0" stroke="#c2570f" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
            '<path d="M48 40 q8 -6 4 -14 q-2 8 -8 10" stroke="#f08c3c" stroke-width="4" fill="none" stroke-linecap="round"/>',
        cachorro:
            SHADOW +
            '<path d="M20 50 v-8 M28 51 v-8 M40 51 v-8 M48 50 v-8" stroke="#8a5a2b" stroke-width="4" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="40" rx="16" ry="12" fill="#a06a35"/>' +
            '<ellipse cx="33" cy="40" rx="16" ry="12" fill="none" stroke="#5d3617" stroke-width="1.5"/>' +
            '<ellipse cx="30" cy="36" rx="6" ry="4.5" fill="#c98d4e"/><ellipse cx="42" cy="44" rx="5" ry="4" fill="#c98d4e"/>' +
            '<ellipse cx="16" cy="32" rx="8" ry="9" fill="#a06a35"/>' +
            '<ellipse cx="10" cy="28" rx="3.5" ry="6" fill="#5d3617" transform="rotate(-15 10 28)"/>' +
            '<ellipse cx="22" cy="28" rx="3.5" ry="6" fill="#5d3617" transform="rotate(15 22 28)"/>' +
            '<ellipse cx="14" cy="37" rx="5.5" ry="4" fill="#e8dfce"/>' +
            '<circle cx="13" cy="36" r="1.6" fill="#1a1a1a"/>' +
            '<circle cx="13" cy="30" r="1.8" fill="#1a1a1a"/><circle cx="19" cy="30" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M49 36 q7 -2 5 -12 q-3 8 -8 9" stroke="#a06a35" stroke-width="4" fill="none" stroke-linecap="round"/>',

        /* ----- Reprodução §46 (16/12/2026): machos das 8 espécies de
           corte, filhotes e ovo chocando — desenhos próprios, sem
           emoji, no mesmo estilo lateral dos animais atuais. As
           fêmeas mantêm os sprites de sempre (galinha, pato, peru,
           coelho, porco, cabra, ovelha, vaca); o macho se reconhece
           pela cor/crista/chifres e o filhote pelo corpo menor, cabeça
           maior e cores claras. Ids: <especie>_macho / <especie>_filhote
           (galo/bode/carneiro/touro também têm id próprio, abaixo). */
        galinha_macho: /* galo: crista grande, rabo colorido erguido */
            SHADOW +
            '<path d="M26 52 v-6 M36 52 v-6" stroke="#f08c3c" stroke-width="2.5" stroke-linecap="round"/>' +
            '<path d="M46 40 Q60 34 58 16 Q50 26 42 30 M46 42 Q62 42 60 26 Q52 34 43 35 M44 38 Q54 28 48 12 Q44 24 40 30" fill="#1d7a6e"/>' +
            '<path d="M46 40 Q58 30 54 18" fill="none" stroke="#2b7fb8" stroke-width="3" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="42" rx="15" ry="11" fill="#c2570f"/>' +
            '<ellipse cx="33" cy="42" rx="15" ry="11" fill="none" stroke="#8a3b08" stroke-width="1.5"/>' +
            '<ellipse cx="35" cy="42" rx="8" ry="6" fill="#e07830"/>' +
            '<path d="M24 34 Q18 28 19 20 L28 24 Q27 32 24 34" fill="#f3c623"/>' +
            '<circle cx="20" cy="24" r="8" fill="#e07830"/>' +
            '<path d="M14 18 q0 -8 5 -4 q1 -7 6 -3 q3 -6 6 -1 l-2 8 h-14 Z" fill="#e03131"/>' +
            '<polygon points="12,24 4,27 12,30" fill="#f08c3c"/>' +
            '<circle cx="18" cy="23" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M17 31 q4 5 0 9 q-4 -4 0 -9" fill="#e03131"/>',
        pato_macho: /* pato macho: cabeça verde, anel branco, peito castanho */
            SHADOW +
            '<path d="M26 52 v-6 M36 52 v-6" stroke="#f08c3c" stroke-width="2.5" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="42" rx="15" ry="11" fill="#c7cedb"/>' +
            '<ellipse cx="34" cy="42" rx="15" ry="11" fill="none" stroke="#8a94a6" stroke-width="1.5"/>' +
            '<ellipse cx="37" cy="41" rx="8" ry="6" fill="#2b7fb8"/>' +
            '<path d="M46 38 q8 -4 9 -10 q0 9 -7 12" fill="#8a94a6"/>' +
            '<path d="M24 34 q-3 6 1 10 l6 -2 q-4 -4 -3 -9 Z" fill="#8a4a2b"/>' +
            '<circle cx="19" cy="28" r="8.5" fill="#1e8a4c"/>' +
            '<path d="M22 35 q4 2 7 0 l-1 4 q-4 1 -7 -1 Z" fill="#ffffff"/>' +
            '<polygon points="11,28 2,31 11,34" fill="#f3c623"/>' +
            '<circle cx="17" cy="27" r="1.8" fill="#1a1a1a"/>',
        peru_macho: /* peru macho: leque grande, cabeça azul/vermelha */
            SHADOW +
            '<path d="M26 52 v-6 M36 52 v-6" stroke="#c98a1b" stroke-width="2.5" stroke-linecap="round"/>' +
            '<path d="M40 46 Q58 40 56 14 Q48 28 38 32 M40 46 Q62 36 58 20 Q50 32 40 34 M40 44 Q52 26 42 10 Q38 26 34 32 M38 44 Q42 24 30 14 Q32 28 32 34" fill="#a06a35"/>' +
            '<path d="M56 14 q-3 4 -6 6 M58 20 q-4 3 -7 4 M42 10 q-1 5 -3 8" stroke="#5d3617" stroke-width="2" fill="none"/>' +
            '<ellipse cx="30" cy="43" rx="14" ry="11" fill="#4a2f1a"/>' +
            '<ellipse cx="32" cy="43" rx="7" ry="6" fill="#6b4423"/>' +
            '<circle cx="17" cy="30" r="7.5" fill="#2b7fb8"/>' +
            '<polygon points="10,30 3,33 10,35" fill="#f3c623"/>' +
            '<path d="M13 24 q5 -3 8 1 M16 37 q3 6 -1 10" stroke="#e03131" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<circle cx="15" cy="29" r="1.8" fill="#1a1a1a"/>',
        coelho_macho: /* coelho macho: maior, cinza-escuro, orelhas firmes */
            SHADOW +
            '<path d="M22 50 v-6 M30 51 v-6 M38 51 v-6 M44 50 v-6" stroke="#5d4a3a" stroke-width="3.5" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="41" rx="16" ry="12" fill="#7a6a5c"/>' +
            '<ellipse cx="33" cy="41" rx="16" ry="12" fill="none" stroke="#5d4a3a" stroke-width="1.5"/>' +
            '<circle cx="15" cy="34" r="8.5" fill="#7a6a5c"/>' +
            '<ellipse cx="12" cy="18" rx="3.2" ry="11" fill="#7a6a5c" transform="rotate(-8 12 18)"/>' +
            '<ellipse cx="20" cy="17" rx="3.2" ry="11" fill="#7a6a5c" transform="rotate(6 20 17)"/>' +
            '<ellipse cx="12" cy="19" rx="1.4" ry="6.5" fill="#c98a9c" transform="rotate(-8 12 19)"/>' +
            '<ellipse cx="20" cy="18" rx="1.4" ry="6.5" fill="#c98a9c" transform="rotate(6 20 18)"/>' +
            '<circle cx="13" cy="33" r="1.8" fill="#1a1a1a"/>' +
            '<circle cx="10" cy="37" r="2" fill="#c98a9c"/>' +
            '<circle cx="49" cy="42" r="5" fill="#e8e0d4"/>',
        porco_macho: /* cachaço: cerdas no dorso, presas, focinho grande */
            SHADOW +
            '<path d="M22 50 v-6 M30 51 v-6 M38 51 v-6 M44 50 v-6" stroke="#a34a63" stroke-width="3.5" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="40" rx="17" ry="12.5" fill="#d67f97"/>' +
            '<ellipse cx="33" cy="40" rx="17" ry="12.5" fill="none" stroke="#a34a63" stroke-width="1.5"/>' +
            '<path d="M24 30 l2 -5 M31 28 l2 -5 M38 28 l2 -5 M45 30 l2 -5" stroke="#7a3b4f" stroke-width="2.5" stroke-linecap="round"/>' +
            '<circle cx="15" cy="34" r="9" fill="#d67f97"/>' +
            '<polygon points="11,27 9,19 17,23" fill="#d67f97"/><polygon points="20,26 22,18 25,24" fill="#d67f97"/>' +
            '<ellipse cx="10" cy="36" rx="5" ry="4" fill="#c2577a"/>' +
            '<circle cx="9" cy="36" r="1" fill="#7a3b4f"/><circle cx="12" cy="36" r="1" fill="#7a3b4f"/>' +
            '<path d="M13 42 q-2 4 2 5 q1 -3 -2 -5" fill="#ffffff"/>' +
            '<circle cx="15" cy="31" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M50 38 q6 -2 4 4 q-2 4 -5 2" stroke="#a34a63" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
        cabra_macho: /* bode: chifres grandes curvados e barba */
            SHADOW +
            '<path d="M20 50 v-8 M28 51 v-8 M40 51 v-8 M48 50 v-8" stroke="#b8a88e" stroke-width="4" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12" fill="#cbb99a"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12" fill="none" stroke="#a8842a" stroke-width="1.5"/>' +
            '<ellipse cx="30" cy="36" rx="6" ry="4.5" fill="#a8842a"/><ellipse cx="42" cy="44" rx="5" ry="4" fill="#8a6a3b"/>' +
            '<ellipse cx="16" cy="32" rx="8" ry="9" fill="#cbb99a"/>' +
            '<path d="M11 26 Q1 24 1 13 Q8 17 12 22 M21 26 Q31 24 31 13 Q24 17 20 22" fill="none" stroke="#8a6a3b" stroke-width="4" stroke-linecap="round"/>' +
            '<ellipse cx="16" cy="37" rx="5" ry="4" fill="#e8dfce"/>' +
            '<circle cx="14" cy="37" r="1" fill="#7a3b4f"/><circle cx="18" cy="37" r="1" fill="#7a3b4f"/>' +
            '<circle cx="13" cy="30" r="1.8" fill="#1a1a1a"/><circle cx="19" cy="30" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M15 41 q-1 7 -4 10 M18 41 q1 7 -1 10" stroke="#8a6a3b" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<path d="M51 36 q7 -4 6 -10" stroke="#cbb99a" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
        ovelha_macho: /* carneiro: chifres enrolados grandes */
            SHADOW +
            '<path d="M22 50 v-6 M28 51 v-6 M38 51 v-6 M44 50 v-6" stroke="#3a3a3a" stroke-width="3.5" stroke-linecap="round"/>' +
            '<circle cx="34" cy="38" r="15" fill="#efe9dc"/>' +
            '<circle cx="22" cy="41" r="9" fill="#efe9dc"/><circle cx="46" cy="41" r="9" fill="#efe9dc"/>' +
            '<circle cx="26" cy="30" r="8" fill="#ffffff"/><circle cx="42" cy="30" r="8" fill="#ffffff"/>' +
            '<ellipse cx="16" cy="37" rx="7" ry="9" fill="#3a3a3a"/>' +
            '<path d="M10 28 a7 7 0 1 1 7 7 a4.5 4.5 0 1 0 -4.5 -4.5" fill="none" stroke="#c98d4e" stroke-width="3.5" stroke-linecap="round"/>' +
            '<path d="M23 27 a6 6 0 1 1 6 6" fill="none" stroke="#c98d4e" stroke-width="3" stroke-linecap="round"/>' +
            '<circle cx="14" cy="36" r="1.8" fill="#fff"/><circle cx="14" cy="41" r="1.2" fill="#fff" opacity="0.7"/>',
        vaca_macho: /* touro: marrom, chifres grandes, argola no focinho */
            SHADOW +
            '<path d="M20 50 v-8 M28 51 v-8 M40 51 v-8 M48 50 v-8" stroke="#6b4423" stroke-width="4.5" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12.5" fill="#8a5a2b"/>' +
            '<ellipse cx="34" cy="40" rx="17" ry="12.5" fill="none" stroke="#5d3617" stroke-width="1.5"/>' +
            '<path d="M24 31 q6 -6 13 -2 q-6 4 -13 2" fill="#6b4423"/>' +
            '<ellipse cx="16" cy="32" rx="8.5" ry="9.5" fill="#8a5a2b"/>' +
            '<path d="M10 27 Q1 26 0 18 Q7 20 11 24 M22 27 Q31 26 32 18 Q25 20 21 24" fill="none" stroke="#e8dfce" stroke-width="4" stroke-linecap="round"/>' +
            '<ellipse cx="16" cy="38" rx="6" ry="4.5" fill="#c98d6b"/>' +
            '<circle cx="14" cy="38" r="1" fill="#5d3617"/><circle cx="18" cy="38" r="1" fill="#5d3617"/>' +
            '<circle cx="16" cy="44" r="3" fill="none" stroke="#f3c623" stroke-width="2"/>' +
            '<circle cx="12" cy="30" r="1.8" fill="#1a1a1a"/><circle cx="20" cy="30" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M51 36 q6 2 4 10" stroke="#8a5a2b" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="55" cy="47" r="2.5" fill="#3a2410"/>',
        galinha_filhote: /* pintinho */
            SHADOW +
            '<path d="M28 52 v-5 M36 52 v-5" stroke="#f08c3c" stroke-width="2" stroke-linecap="round"/>' +
            '<circle cx="33" cy="41" r="12" fill="#f7d154"/>' +
            '<ellipse cx="36" cy="42" rx="6" ry="4.5" fill="#eab308"/>' +
            '<circle cx="22" cy="32" r="8" fill="#f7d154"/>' +
            '<polygon points="15,32 8,35 15,37" fill="#f08c3c"/>' +
            '<circle cx="21" cy="31" r="1.8" fill="#1a1a1a"/>' +
            '<path d="M20 25 q2 -4 5 -1" stroke="#eab308" stroke-width="2" fill="none" stroke-linecap="round"/>',
        pato_filhote: /* patinho */
            SHADOW +
            '<path d="M28 52 v-5 M36 52 v-5" stroke="#f08c3c" stroke-width="2" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="42" rx="12" ry="9" fill="#f7d154"/>' +
            '<ellipse cx="37" cy="42" rx="6" ry="4.5" fill="#eab308"/>' +
            '<circle cx="22" cy="32" r="8" fill="#f7d154"/>' +
            '<ellipse cx="13" cy="34" rx="5" ry="3" fill="#f08c3c"/>' +
            '<circle cx="21" cy="31" r="1.8" fill="#1a1a1a"/>',
        peru_filhote: /* peru filhote */
            SHADOW +
            '<path d="M28 52 v-5 M36 52 v-5" stroke="#c98a1b" stroke-width="2" stroke-linecap="round"/>' +
            '<path d="M42 44 q8 -8 4 -16 q-3 7 -8 9" fill="#c98d6b"/>' +
            '<ellipse cx="32" cy="42" rx="11" ry="9" fill="#d9b380"/>' +
            '<ellipse cx="35" cy="42" rx="5.5" ry="4.5" fill="#c98d6b"/>' +
            '<circle cx="22" cy="32" r="7.5" fill="#d9b380"/>' +
            '<polygon points="15,32 9,35 15,37" fill="#f3c623"/>' +
            '<circle cx="21" cy="31" r="1.8" fill="#1a1a1a"/>',
        coelho_filhote: /* coelhinho */
            SHADOW +
            '<ellipse cx="33" cy="43" rx="11" ry="8.5" fill="#f0ebe2"/>' +
            '<ellipse cx="33" cy="43" rx="11" ry="8.5" fill="none" stroke="#cbb99a" stroke-width="1.5"/>' +
            '<circle cx="21" cy="36" r="7.5" fill="#f0ebe2"/>' +
            '<ellipse cx="18" cy="24" rx="2.6" ry="8" fill="#f0ebe2" transform="rotate(-10 18 24)"/>' +
            '<ellipse cx="25" cy="24" rx="2.6" ry="8" fill="#f0ebe2" transform="rotate(8 25 24)"/>' +
            '<ellipse cx="18" cy="25" rx="1.2" ry="4.5" fill="#f2c9c9" transform="rotate(-10 18 25)"/>' +
            '<ellipse cx="25" cy="25" rx="1.2" ry="4.5" fill="#f2c9c9" transform="rotate(8 25 25)"/>' +
            '<circle cx="20" cy="35" r="1.7" fill="#1a1a1a"/>' +
            '<circle cx="17" cy="38" r="1.8" fill="#f2c9c9"/>' +
            '<circle cx="44" cy="43" r="4" fill="#ffffff"/>',
        porco_filhote: /* leitão */
            SHADOW +
            '<path d="M26 51 v-5 M34 51 v-5 M40 51 v-5" stroke="#e07f9c" stroke-width="2.5" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="42" rx="12" ry="9" fill="#f7c3d2"/>' +
            '<ellipse cx="34" cy="42" rx="12" ry="9" fill="none" stroke="#e07f9c" stroke-width="1.5"/>' +
            '<circle cx="21" cy="36" r="7.5" fill="#f7c3d2"/>' +
            '<polygon points="17,30 16,24 21,27" fill="#f7c3d2"/><polygon points="24,29 26,23 28,28" fill="#f7c3d2"/>' +
            '<ellipse cx="16" cy="37" rx="3.8" ry="3" fill="#f2a0b5"/>' +
            '<circle cx="15" cy="37" r="0.9" fill="#a34a63"/><circle cx="17.5" cy="37" r="0.9" fill="#a34a63"/>' +
            '<circle cx="20" cy="33" r="1.7" fill="#1a1a1a"/>' +
            '<path d="M46 40 q5 -1 3 3 q-1 3 -4 2" stroke="#e07f9c" stroke-width="2" fill="none" stroke-linecap="round"/>',
        cabra_filhote: /* cabritinho */
            SHADOW +
            '<path d="M25 51 v-6 M33 51 v-6 M41 51 v-6" stroke="#e8e8e0" stroke-width="3" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="42" rx="12" ry="9" fill="#f8f4ea"/>' +
            '<ellipse cx="34" cy="42" rx="12" ry="9" fill="none" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<ellipse cx="21" cy="34" rx="6.5" ry="7.5" fill="#f8f4ea"/>' +
            '<path d="M17 28 q-3 -4 -1 -7 M25 28 q3 -4 1 -7" fill="none" stroke="#c98d4e" stroke-width="2" stroke-linecap="round"/>' +
            '<ellipse cx="21" cy="38" rx="4" ry="3" fill="#e8dfce"/>' +
            '<circle cx="18" cy="32" r="1.7" fill="#1a1a1a"/><circle cx="24" cy="32" r="1.7" fill="#1a1a1a"/>' +
            '<path d="M46 38 q5 -3 4 -8" stroke="#f8f4ea" stroke-width="3" fill="none" stroke-linecap="round"/>',
        ovelha_filhote: /* cordeiro */
            SHADOW +
            '<path d="M26 51 v-5 M34 51 v-5 M41 51 v-5" stroke="#4a4a4a" stroke-width="2.5" stroke-linecap="round"/>' +
            '<circle cx="34" cy="41" r="11" fill="#ffffff"/>' +
            '<circle cx="25" cy="43" r="7" fill="#ffffff"/><circle cx="43" cy="43" r="7" fill="#ffffff"/>' +
            '<circle cx="29" cy="34" r="6" fill="#f8f8f4"/><circle cx="40" cy="34" r="6" fill="#f8f8f4"/>' +
            '<ellipse cx="20" cy="38" rx="5.5" ry="7" fill="#6b5a4a"/>' +
            '<circle cx="18" cy="36" r="1.6" fill="#fff"/>',
        vaca_filhote: /* bezerro */
            SHADOW +
            '<path d="M25 51 v-6 M33 51 v-6 M41 51 v-6" stroke="#e8dcc8" stroke-width="3" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="42" rx="12.5" ry="9" fill="#f5ead8"/>' +
            '<ellipse cx="34" cy="42" rx="12.5" ry="9" fill="none" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<ellipse cx="36" cy="39" rx="4.5" ry="3.5" fill="#c98d6b"/><ellipse cx="28" cy="45" rx="3" ry="2.5" fill="#c98d6b"/>' +
            '<ellipse cx="21" cy="34" rx="6.5" ry="7.5" fill="#f5ead8"/>' +
            '<ellipse cx="14" cy="30" rx="3.5" ry="2" fill="#e8dcc8" transform="rotate(-25 14 30)"/>' +
            '<ellipse cx="28" cy="30" rx="3.5" ry="2" fill="#e8dcc8" transform="rotate(25 28 30)"/>' +
            '<ellipse cx="21" cy="38" rx="4.5" ry="3.2" fill="#f2c9c9"/>' +
            '<circle cx="19.5" cy="38" r="0.9" fill="#a34a63"/><circle cx="22.5" cy="38" r="0.9" fill="#a34a63"/>' +
            '<circle cx="18" cy="32" r="1.7" fill="#1a1a1a"/><circle cx="24" cy="32" r="1.7" fill="#1a1a1a"/>' +
            '<path d="M46 39 q5 1 3 8" stroke="#f5ead8" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
        ovo_chocando: /* ovo fecundado no ninho */
            SHADOW +
            '<path d="M12 48 Q32 58 52 48 L46 40 Q32 47 18 40 Z" fill="#c98d4e"/>' +
            '<path d="M14 46 q6 4 12 1 M26 49 q7 2 13 -1 M38 47 q6 1 10 -2" stroke="#8a5a2b" stroke-width="2" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="32" cy="34" rx="11" ry="14" fill="#fdf6e3"/>' +
            '<ellipse cx="32" cy="34" rx="11" ry="14" fill="none" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<circle cx="27" cy="28" r="1.6" fill="#e8d9b8"/><circle cx="37" cy="36" r="1.4" fill="#e8d9b8"/><circle cx="30" cy="41" r="1.2" fill="#e8d9b8"/>' +
            '<path d="M32 12 q2 3 0 5 M24 15 q1 3 -1 5 M40 15 q1 3 -1 5" stroke="#f3c623" stroke-width="2" fill="none" stroke-linecap="round"/>',
        coracao:
            '<path d="M32 52 Q10 38 12 22 Q14 10 26 12 Q32 13 32 20 Q32 13 38 12 Q50 10 52 22 Q54 38 32 52 Z" fill="#e75480"/>' +
            '<path d="M32 52 Q10 38 12 22 Q14 10 26 12 Q32 13 32 20 Q32 13 38 12 Q50 10 52 22 Q54 38 32 52 Z" fill="none" stroke="#b03a5e" stroke-width="2"/>' +
            '<ellipse cx="23" cy="21" rx="4" ry="2.5" fill="#ffffff" opacity="0.55" transform="rotate(-25 23 21)"/>',

        /* ------------------------- PRÉDIOS (isométricos, 3 faces no SVG) ------------------------- */
        casa_simples:
            SHADOW +
            '<rect x="36" y="14" width="5" height="12" fill="#8a5a2b"/>' +
            '<polygon points="14,34 32,24 50,34 50,52 14,52" fill="#f2d8a7"/>' +
            '<polygon points="32,24 50,34 50,52 32,52" fill="#d9b06a"/>' +
            '<polygon points="8,34 32,20 56,34 32,48" fill="#b3402e"/>' +
            '<polygon points="32,20 56,34 32,48" fill="#8e2f24"/>' +
            '<rect x="28" y="40" width="8" height="12" rx="1" fill="#6b4423"/><circle cx="34" cy="46" r="1.2" fill="#f3c623"/>' +
            '<rect x="18" y="38" width="7" height="7" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="39" y="38" width="7" height="7" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>',
        casa_familia:
            SHADOW +
            '<rect x="40" y="8" width="5" height="12" fill="#8a5a2b"/>' +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#f6e3b4"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#e0b96f"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#8e2f24"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#6e2318"/>' +
            '<rect x="28" y="40" width="9" height="14" rx="1" fill="#6b4423"/><circle cx="35" cy="47" r="1.3" fill="#f3c623"/>' +
            '<rect x="16" y="36" width="8" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="41" y="36" width="8" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
            '<rect x="16" y="47" width="8" height="6" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="41" y="47" width="8" height="6" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>',
        mansao:
            SHADOW +
            '<polygon points="10,30 32,16 54,30 54,54 10,54" fill="#f3e2c0"/>' +
            '<polygon points="32,16 54,30 54,54 32,54" fill="#ddbd85"/>' +
            '<polygon points="4,30 32,12 60,30 32,48" fill="#5b2d8e"/>' +
            '<polygon points="32,12 60,30 32,48" fill="#452070"/>' +
            '<rect x="28" y="38" width="9" height="16" rx="4" fill="#6b4423"/><circle cx="35" cy="46" r="1.3" fill="#f3c623"/>' +
            '<rect x="14" y="34" width="7" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="43" y="34" width="7" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
            '<rect x="14" y="45" width="7" height="7" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="43" y="45" width="7" height="7" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
            '<rect x="24" y="54" width="16" height="3" fill="#d4af37"/>',
        predio:
            '<ellipse cx="32" cy="58" rx="20" ry="3" fill="rgba(0,0,0,0.28)"/>' +
            '<polygon points="16,28 32,18 48,28 48,56 16,56" fill="#cdd9e5"/>' +
            '<polygon points="32,18 48,28 48,56 32,56" fill="#9fb2c8"/>' +
            '<polygon points="12,28 32,16 52,28 32,40" fill="#2e4a6b"/>' +
            '<polygon points="32,16 52,28 32,40" fill="#22364f"/>' +
            '<g fill="#7fd4ff"><rect x="20" y="32" width="5" height="6"/><rect x="28" y="32" width="5" height="6"/><rect x="20" y="42" width="5" height="6"/><rect x="28" y="42" width="5" height="6"/><rect x="36" y="32" width="5" height="6"/><rect x="36" y="42" width="5" height="6"/></g>' +
            '<g fill="#5b8fb8"><rect x="20" y="32" width="5" height="6" opacity="0.4"/><rect x="36" y="42" width="5" height="6" opacity="0.4"/></g>' +
            '<line x1="32" y1="16" x2="32" y2="8" stroke="#2e4a6b" stroke-width="2"/><circle cx="32" cy="7" r="1.8" fill="#f3c623"/>',
        escola:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#f7ead0"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#e6cf9e"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#c98a1b"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#a56f14"/>' +
            '<rect x="28" y="40" width="9" height="14" rx="1" fill="#6b4423"/>' +
            '<rect x="16" y="36" width="8" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="41" y="36" width="8" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
            '<line x1="32" y1="16" x2="32" y2="4" stroke="#5d3617" stroke-width="2"/><polygon points="32,4 44,7 32,10" fill="#d4af37"/>',
        hospital:
            SHADOW +
            '<polygon points="12,30 32,18 52,30 52,54 12,54" fill="#eef6f0"/>' +
            '<polygon points="32,18 52,30 52,54 32,54" fill="#cfe3d4"/>' +
            '<polygon points="6,30 32,14 58,30 32,46" fill="#3a7d44"/>' +
            '<polygon points="32,14 58,30 32,46" fill="#2c5f34"/>' +
            '<rect x="25" y="32" width="14" height="14" fill="#fff" stroke="#c22525" stroke-width="1"/>' +
            '<rect x="30" y="34" width="4" height="10" fill="#e03131"/><rect x="27" y="37" width="10" height="4" fill="#e03131"/>' +
            '<rect x="28" y="46" width="8" height="8" fill="#6b4423"/>' +
            '<rect x="16" y="34" width="6" height="6" fill="#bfe3f5"/><rect x="42" y="34" width="6" height="6" fill="#bfe3f5"/>',
        mercado:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#fbeecb"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#ecd39a"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#a83232"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#7e2626"/>' +
            '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
            '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#a83232"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<rect x="16" y="42" width="8" height="6" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="41" y="42" width="8" height="6" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
            '<rect x="16" y="50" width="7" height="5" fill="#c98d4e"/><circle cx="19" cy="48" r="2.5" fill="#e03131"/><circle cx="45" cy="48" r="2.5" fill="#f3c623"/>',

        /* Saúde (§62): Laboratório Farmacêutico (prédio branco/verde com
           frasco no letreiro) e Farmácia (loja de toldo verde/branco com
           cruz dourada e potes na vitrine). */
        laboratorio_farmaceutico:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#eef6f0"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#cfe3d4"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#1f7a5c"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#166b4d"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<rect x="15" y="40" width="8" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/><rect x="41" y="40" width="8" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
            '<circle cx="32" cy="13" r="8.4" fill="#ffffff" stroke="#d4af37" stroke-width="1.8"/>' +
            '<path d="M29.5 8 h5 M30.5 8 v4.4 L27 19 a1.8 1.8 0 0 0 1.6 2.6 h6.8 A1.8 1.8 0 0 0 37 19 L33.5 12.4 V8" fill="#d8f3dc" stroke="#1f7a5c" stroke-width="1.5" stroke-linejoin="round"/>' +
            '<path d="M28.6 17.4 h6.8" stroke="#4ade80" stroke-width="2.6"/>',
        farmacia:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#f4fbf2"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#dcefd6"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#2f7a3d"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#256b34"/>' +
            '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
            '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#2f7a3d"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<rect x="15" y="42" width="9" height="9" fill="#dff3e4" stroke="#8a5a2b" stroke-width="1"/><rect x="40" y="42" width="9" height="9" fill="#dff3e4" stroke="#8a5a2b" stroke-width="1"/>' +
            '<rect x="17" y="45" width="2.6" height="5" fill="#c98d4e"/><rect x="20.6" y="44" width="2.6" height="6" fill="#57b368"/><rect x="42" y="45" width="2.6" height="5" fill="#d4af37"/><rect x="45.6" y="44" width="2.6" height="6" fill="#2b7fb8"/>' +
            '<circle cx="32" cy="13" r="8.4" fill="#ffffff" stroke="#d4af37" stroke-width="1.8"/>' +
            '<rect x="30" y="7.6" width="4" height="10.8" fill="#22a35a"/><rect x="26.6" y="11" width="10.8" height="4" fill="#22a35a"/>',

        /* ------------- NOVOS ITENS DA EXPANSÃO (SPEC §2/§3) ------------- */
        trigo:
            SHADOW +
            '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
            '<path d="M16 46 Q14 30 20 18 M32 46 Q32 28 32 14 M48 46 Q50 30 44 18" stroke="#c98a1b" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<g fill="#f3c623"><ellipse cx="20" cy="18" rx="4" ry="7"/><ellipse cx="14" cy="26" rx="3.5" ry="6" transform="rotate(-25 14 26)"/><ellipse cx="26" cy="26" rx="3.5" ry="6" transform="rotate(25 26 26)"/><ellipse cx="32" cy="14" rx="4" ry="7"/><ellipse cx="26" cy="22" rx="3.5" ry="6" transform="rotate(-25 26 22)"/><ellipse cx="38" cy="22" rx="3.5" ry="6" transform="rotate(25 38 22)"/><ellipse cx="44" cy="18" rx="4" ry="7"/><ellipse cx="38" cy="26" rx="3.5" ry="6" transform="rotate(-25 38 26)"/><ellipse cx="50" cy="26" rx="3.5" ry="6" transform="rotate(25 50 26)"/></g>' +
            '<g stroke="#d4af37" stroke-width="1"><line x1="20" y1="12" x2="20" y2="24"/><line x1="32" y1="8" x2="32" y2="20"/><line x1="44" y1="12" x2="44" y2="24"/></g>',
        moinho:
            SHADOW +
            '<polygon points="24,26 40,26 46,54 18,54" fill="#f2d8a7"/>' +
            '<polygon points="32,26 40,26 46,54 32,54" fill="#d9b06a"/>' +
            '<polygon points="20,26 32,16 44,26" fill="#b3402e"/>' +
            '<polygon points="32,16 44,26 32,26" fill="#8e2f24"/>' +
            '<circle cx="32" cy="30" r="3.5" fill="#6b4423"/>' +
            '<g stroke="#f2f4f8" stroke-width="4" stroke-linecap="round"><line x1="32" y1="30" x2="32" y2="8"/><line x1="32" y1="30" x2="54" y2="30"/><line x1="32" y1="30" x2="32" y2="52"/><line x1="32" y1="30" x2="10" y2="30"/></g>' +
            '<g fill="#d4af37"><polygon points="32,8 36,16 28,16"/><polygon points="54,30 46,34 46,26"/><polygon points="32,52 28,44 36,44"/><polygon points="10,30 18,26 18,34"/></g>' +
            '<rect x="29" y="40" width="6" height="14" fill="#6b4423"/>',
        padaria:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#fbeecb"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#ecd39a"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#c98a1b"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#a56f14"/>' +
            '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
            '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#c98a1b"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<ellipse cx="22" cy="50" rx="8" ry="4.5" fill="#c98a1b"/><ellipse cx="22" cy="48" rx="8" ry="4.5" fill="#e8b45a"/><path d="M16 48 h12" stroke="#a56f14" stroke-width="1.5"/>' +
            '<rect x="42" y="44" width="7" height="6" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>',
        queijaria:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#fbeecb"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#ecd39a"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#c98a1b"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#a56f14"/>' +
            '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
            '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#c98a1b"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<circle cx="32" cy="13" r="8" fill="#f3c623" stroke="#a8842a" stroke-width="1.5"/>' +
            '<circle cx="29" cy="11" r="1.6" fill="#a8842a"/><circle cx="35" cy="13" r="1.6" fill="#a8842a"/><circle cx="31" cy="16" r="1.4" fill="#a8842a"/>' +
            '<rect x="16" y="44" width="7" height="6" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>',
        restaurante:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#f6e3b4"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#e0b96f"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#8e2f24"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#6e2318"/>' +
            '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
            '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#8e2f24"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<circle cx="32" cy="13" r="7" fill="#fff" stroke="#d4af37" stroke-width="1.5"/>' +
            '<path d="M29 9 v8 M35 9 v8 M35 9 h-2 M29 9 h2" stroke="#2a3345" stroke-width="1.6" stroke-linecap="round"/>' +
            '<circle cx="18" cy="49" r="3" fill="#e03131"/><circle cx="46" cy="49" r="3" fill="#57b368"/>',
        fabrica:
            '<ellipse cx="32" cy="58" rx="20" ry="3" fill="rgba(0,0,0,0.28)"/>' +
            '<rect x="46" y="8" width="7" height="22" fill="#8a5a2b"/><rect x="46" y="8" width="7" height="4" fill="#5d3617"/>' +
            '<circle cx="49" cy="4" r="3" fill="#e8e8e8" opacity="0.85"/>' +
            '<polygon points="10,30 18,20 26,30 26,54 10,54" fill="#cdd9e5"/>' +
            '<polygon points="26,30 34,20 42,30 42,54 26,54" fill="#9fb2c8"/>' +
            '<polygon points="42,30 50,22 56,30 56,54 42,54" fill="#7c93ad"/>' +
            '<polygon points="10,30 18,20 26,30" fill="#2e4a6b"/><polygon points="26,30 34,20 42,30" fill="#22364f"/><polygon points="42,30 50,22 56,30" fill="#1a2c40"/>' +
            '<g fill="#7fd4ff"><rect x="14" y="36" width="5" height="6"/><rect x="30" y="36" width="5" height="6"/><rect x="46" y="36" width="5" height="6"/><rect x="14" y="46" width="5" height="6"/><rect x="30" y="46" width="5" height="6"/></g>' +
            '<rect x="28" y="46" width="8" height="8" fill="#6b4423"/>',
        pousada:
            SHADOW +
            '<rect x="40" y="6" width="4" height="12" fill="#8a5a2b"/>' +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#e8f4fb"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#c2d9e8"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#2b6cb0"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#1d4e89"/>' +
            '<rect x="28" y="40" width="9" height="14" rx="1" fill="#6b4423"/>' +
            '<rect x="16" y="36" width="8" height="8" fill="#ffe98a" stroke="#8a5a2b" stroke-width="1"/><rect x="41" y="36" width="8" height="8" fill="#ffe98a" stroke="#8a5a2b" stroke-width="1"/>' +
            '<path d="M32 4 a4 4 0 1 0 3 7 a3 3 0 1 1 -3 -7" fill="#f3c623"/>' +
            '<rect x="14" y="54" width="36" height="3" fill="#57b368"/>',
        reciclagem:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#eef6f0"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#cfe3d4"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#2f7a3d"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#256b34"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<g fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 30 l6 -5 6 5"/><path d="M28 25 v10"/><path d="M40 36 l-2 7 -7 -2"/><path d="M24 40 l-2 -7 7 -2"/></g>' +
            '<circle cx="32" cy="36" r="3" fill="#22c55e"/>',
        eolica:
            SHADOW +
            '<rect x="30" y="28" width="4" height="28" fill="#e8e8e8"/>' +
            '<rect x="24" y="54" width="16" height="4" rx="2" fill="#9fb2c8"/>' +
            '<circle cx="32" cy="26" r="4" fill="#cdd9e5" stroke="#7c93ad" stroke-width="1.5"/>' +
            '<g stroke="#f2f4f8" stroke-width="3.5" stroke-linecap="round"><line x1="32" y1="26" x2="32" y2="6"/><line x1="32" y1="26" x2="49" y2="36"/><line x1="32" y1="26" x2="15" y2="36"/></g>' +
            '<g fill="#d4af37"><polygon points="32,6 35,13 29,13"/><polygon points="49,36 42,34 45,39"/><polygon points="15,36 22,34 19,39"/></g>' +
            '<path d="M44 14 l3 -3 M48 18 h4 M44 22 l3 3" stroke="#f3c623" stroke-width="1.8" stroke-linecap="round"/>',
        centro_comunitario:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#f7ead0"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#e6cf9e"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#3a7d44"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#2c5f34"/>' +
            '<g fill="#f6e3b4" stroke="#8a5a2b" stroke-width="1"><rect x="16" y="38" width="5" height="16"/><rect x="29" y="38" width="5" height="16"/><rect x="43" y="38" width="5" height="16"/></g>' +
            '<rect x="34" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<circle cx="32" cy="13" r="6" fill="#fff" stroke="#d4af37" stroke-width="1.5"/>' +
            '<path d="M32 16 c-3 -3 -7 0 -3 4 l3 2 3 -2 c4 -4 0 -7 -3 -4" fill="#e03131"/>',
        banco:
            '<ellipse cx="32" cy="58" rx="20" ry="3" fill="rgba(0,0,0,0.28)"/>' +
            '<polygon points="8,26 32,12 56,26" fill="#d4af37"/>' +
            '<polygon points="32,12 56,26 32,26" fill="#a8842a"/>' +
            '<circle cx="32" cy="19" r="4.5" fill="#f3c623" stroke="#a8842a" stroke-width="1.5"/>' +
            '<path d="M32 16.5 L33 18.5 L35.5 18.5 L34 20 L34.5 22.5 L32 21 L29.5 22.5 L30 20 L28.5 18.5 L31 18.5 Z" fill="#a8842a"/>' +
            '<g fill="#eef2f7"><rect x="12" y="28" width="5" height="24"/><rect x="24" y="28" width="5" height="24"/><rect x="36" y="28" width="5" height="24"/><rect x="48" y="28" width="5" height="24"/></g>' +
            '<rect x="10" y="26" width="44" height="3" fill="#cdd9e5"/><rect x="10" y="52" width="44" height="4" fill="#cdd9e5"/>' +
            '<rect x="28" y="38" width="8" height="14" fill="#6b4423"/>',
        shopping:
            '<ellipse cx="32" cy="58" rx="22" ry="3" fill="rgba(0,0,0,0.28)"/>' +
            '<polygon points="10,28 32,16 54,28 54,56 10,56" fill="#e8eef7"/>' +
            '<polygon points="32,16 54,28 54,56 32,56" fill="#b9c9dc"/>' +
            '<polygon points="6,28 32,12 58,28 32,44" fill="#2e4a6b"/>' +
            '<polygon points="32,12 58,28 32,44" fill="#22364f"/>' +
            '<g fill="#7fd4ff"><rect x="14" y="32" width="6" height="8"/><rect x="24" y="32" width="6" height="8"/><rect x="34" y="32" width="6" height="8"/><rect x="44" y="32" width="6" height="8"/></g>' +
            '<rect x="28" y="44" width="9" height="12" rx="1" fill="#6b4423"/>' +
            '<rect x="14" y="46" width="9" height="8" fill="#f3c623"/><path d="M16 46 q2 -5 5 0 M20 46 q2 -5 0 0" stroke="#a8842a" stroke-width="1.5" fill="none"/>' +
            '<rect x="42" y="46" width="9" height="8" fill="#d4af37"/><path d="M44 46 q2 -5 5 0" stroke="#a8842a" stroke-width="1.5" fill="none"/>' +
            '<circle cx="32" cy="10" r="3" fill="#f3c623"/>',
        serraria:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#e8d9b8"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#c9ab72"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#8a5a2b"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#5d3617"/>' +
            '<circle cx="32" cy="36" r="8" fill="#cdd9e5" stroke="#7c93ad" stroke-width="2"/>' +
            '<g stroke="#7c93ad" stroke-width="1.5"><line x1="32" y1="28" x2="32" y2="44"/><line x1="24" y1="36" x2="40" y2="36"/><line x1="26" y1="30" x2="38" y2="42"/><line x1="38" y1="30" x2="26" y2="42"/></g>' +
            '<circle cx="32" cy="36" r="2.5" fill="#5d3617"/>' +
            '<rect x="14" y="48" width="12" height="5" rx="2" fill="#a06a35"/><rect x="38" y="48" width="12" height="5" rx="2" fill="#a06a35"/>',
        marcenaria:
            SHADOW +
            '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#f2d8a7"/>' +
            '<polygon points="32,20 52,32 52,54 32,54" fill="#d9b06a"/>' +
            '<polygon points="6,32 32,16 58,32 32,48" fill="#6b4423"/>' +
            '<polygon points="32,16 58,32 32,48" fill="#4a2c14"/>' +
            '<rect x="28" y="42" width="9" height="12" rx="1" fill="#5d3617"/>' +
            '<rect x="14" y="40" width="12" height="3" fill="#a06a35"/><rect x="15" y="43" width="2" height="8" fill="#5d3617"/><rect x="23" y="43" width="2" height="8" fill="#5d3617"/>' +
            '<rect x="40" y="38" width="10" height="10" rx="2" fill="#c98d4e"/><rect x="40" y="38" width="10" height="3" fill="#a06a35"/><rect x="41" y="48" width="2" height="5" fill="#5d3617"/><rect x="47" y="48" width="2" height="5" fill="#5d3617"/>',
        mina_pedra:
            SHADOW +
            '<polygon points="8,54 20,22 32,10 44,22 56,54" fill="#8a94a6"/>' +
            '<polygon points="32,10 44,22 56,54 32,54" fill="#5b6472"/>' +
            '<polygon points="20,22 32,10 32,54 8,54" fill="#aab4c4"/>' +
            '<path d="M24 54 a8 8 0 0 1 16 0 Z" fill="#2b2b2b"/>' +
            '<path d="M24 54 a8 8 0 0 1 16 0" fill="none" stroke="#d4af37" stroke-width="1.5"/>' +
            '<circle cx="22" cy="34" r="3" fill="#c7cedb"/><circle cx="42" cy="30" r="2.5" fill="#c7cedb"/><circle cx="36" cy="42" r="2" fill="#e8ecf2"/>' +
            '<path d="M14 44 l6 -6 M50 44 l-6 -6" stroke="#5b6472" stroke-width="2" stroke-linecap="round"/>',
        mina_metal:
            SHADOW +
            '<polygon points="8,54 20,22 32,10 44,22 56,54" fill="#7c6a4d"/>' +
            '<polygon points="32,10 44,22 56,54 32,54" fill="#5d4a33"/>' +
            '<polygon points="20,22 32,10 32,54 8,54" fill="#9c8a68"/>' +
            '<path d="M24 54 a8 8 0 0 1 16 0 Z" fill="#2b2b2b"/>' +
            '<path d="M24 54 a8 8 0 0 1 16 0" fill="none" stroke="#f3c623" stroke-width="1.5"/>' +
            '<path d="M26 30 l4 -3 3 4 -4 3 Z M38 26 l4 -3 3 4 -4 3 Z M34 38 l4 -3 3 4 -4 3 Z" fill="#f3c623" stroke="#a8842a" stroke-width="1"/>' +
            '<circle cx="20" cy="40" r="2.5" fill="#c7cedb"/>',
        /* Frigorífico (15/12/2026, economia fase 2): galpão frio branco/
           azul com telhado vermelho, floco de neve, porta de câmara fria
           e peça de carne pendurada na placa — abate + linguiça/carne seca. */
        frigorifico:
            SHADOW +
            '<polygon points="10,32 32,20 54,32 54,54 10,54" fill="#eef6fb"/>' +
            '<polygon points="32,20 54,32 54,54 32,54" fill="#c9dfea"/>' +
            '<polygon points="5,32 32,15 59,32 32,48" fill="#b03a2e"/>' +
            '<polygon points="32,15 59,32 32,48" fill="#8e2f24"/>' +
            '<rect x="10" y="32" width="44" height="5" fill="#2b7fb8"/>' +
            '<rect x="26" y="40" width="12" height="14" rx="1.5" fill="#7fb6d9" stroke="#2b7fb8" stroke-width="1.6"/>' +
            '<path d="M32 40 v14 M35.5 47 h2.5" stroke="#2b7fb8" stroke-width="1.6" stroke-linecap="round"/>' +
            '<g stroke="#3d9bd4" stroke-width="2" stroke-linecap="round"><path d="M18 27 v9 M13.5 29.5 l9 4.5 M22.5 29.5 l-9 4.5"/></g>' +
            '<circle cx="18" cy="31.5" r="1.6" fill="#a8dcf9"/>' +
            '<path d="M46 24 v6" stroke="#5b6472" stroke-width="2" stroke-linecap="round"/>' +
            '<path d="M42 34 Q42 28 46 28 Q51 28 50.5 35 Q50 41 46 41 Q42 41 42 34" fill="#c0392b"/>' +
            '<path d="M44.5 32 q2 -2 4 0 M44.5 37 q2 -2 4 0" stroke="#f2b8b5" stroke-width="1.5" fill="none" stroke-linecap="round"/>' +
            '<rect x="14" y="44" width="7" height="7" fill="#bfe3f5" stroke="#8a94a6" stroke-width="1.1"/>',
        /* Chocadeira ÉPICA (16/12/2026, §49): cúpula de vidro roxa com
           aro dourado sobre base roxa escura, fileiras de ovos quentes,
           termômetro, lâmpada de aquecimento e brilhos épicos. */
        chocadeira:
            SHADOW +
            '<polygon points="6,50 32,38 58,50 58,56 6,56" fill="#4c1d95"/>' +
            '<polygon points="32,38 58,50 58,56 32,56" fill="#3b1478"/>' +
            '<rect x="8" y="48" width="48" height="5" rx="2" fill="#7c3aed"/>' +
            '<path d="M12 48 a20 26 0 0 1 40 0 Z" fill="#c4b5fd" opacity="0.55"/>' +
            '<path d="M12 48 a20 26 0 0 1 40 0" fill="none" stroke="#d4af37" stroke-width="3"/>' +
            '<path d="M20 30 a13 18 0 0 1 8 -8" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.7"/>' +
            '<g fill="#fdf6e3" stroke="#d8cdb8" stroke-width="1.2"><ellipse cx="22" cy="44" rx="4" ry="5.2"/><ellipse cx="32" cy="45" rx="4.4" ry="5.6"/><ellipse cx="42" cy="44" rx="4" ry="5.2"/><ellipse cx="27" cy="38" rx="3.6" ry="4.7"/><ellipse cx="37" cy="38" rx="3.6" ry="4.7"/></g>' +
            '<circle cx="32" cy="17" r="4" fill="#f3c623"/><g stroke="#f3c623" stroke-width="1.8" stroke-linecap="round"><path d="M32 8 v3 M23 12 l2 2.4 M41 12 l-2 2.4"/></g>' +
            '<rect x="50" y="30" width="4" height="16" rx="2" fill="#eef6fb" stroke="#7c3aed" stroke-width="1.4"/><rect x="51.2" y="36" width="1.6" height="8" fill="#e5484d"/><circle cx="52" cy="45" r="2.4" fill="#e5484d"/>' +
            '<path d="M14 18 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2 Z" fill="#a78bfa"/>' +
            '<path d="M50 12 l1 2.4 2.4 1 -2.4 1 -1 2.4 -1 -2.4 -2.4 -1 2.4 -1 Z" fill="#d4af37"/>' +
            '<circle cx="17" cy="52.5" r="1.6" fill="#f3c623"/><circle cx="32" cy="53.5" r="1.6" fill="#f3c623"/><circle cx="47" cy="52.5" r="1.6" fill="#f3c623"/>',
        /* Mina Profunda (15/12/2026, economia fase 2): montanha mais alta
           e escura que as outras minas, entrada reforçada com trilhos e
           vagonete, cristais de quartzo brilhando na rocha. */
        mina_profunda:
            SHADOW +
            '<polygon points="6,54 17,18 32,4 47,18 58,54" fill="#4a4238"/>' +
            '<polygon points="32,4 47,18 58,54 32,54" fill="#33291f"/>' +
            '<polygon points="17,18 32,4 32,54 6,54" fill="#66584a"/>' +
            '<path d="M22 54 a10 11 0 0 1 20 0 Z" fill="#171310"/>' +
            '<path d="M22 54 a10 11 0 0 1 20 0" fill="none" stroke="#d4af37" stroke-width="2"/>' +
            '<path d="M26 54 l3 -6 M38 54 l-3 -6 M27.5 50 h9" stroke="#8a94a6" stroke-width="1.7" stroke-linecap="round"/>' +
            '<g><polygon points="14,34 17,24 20,34" fill="#eaf6ff" stroke="#a8dcf9" stroke-width="1.2"/><polygon points="18,36 21,28 24,36" fill="#cfeafb" stroke="#a8dcf9" stroke-width="1.1"/><polygon points="44,30 47,21 50,30" fill="#eaf6ff" stroke="#a8dcf9" stroke-width="1.2"/><polygon points="48,38 50.5,31 53,38" fill="#cfeafb" stroke="#a8dcf9" stroke-width="1.1"/></g>' +
            '<path d="M32 12 l1.4 3.6 L37 17 l-3.6 1.4 L32 22 l-1.4 -3.6 L27 17 l3.6 -1.4 Z" fill="#f3c623"/>' +
            '<circle cx="13" cy="46" r="2.2" fill="#8a7a63"/><circle cx="51" cy="47" r="2.2" fill="#8a7a63"/>',
        /* §78: represa (barragem com lago e comportas), caixa d'água,
           poço de petróleo (cavalo mecânico), refinaria (torres),
           posto de combustível e mina completa (montanha com trilho
           e vagão) — desenhos próprios, sem emoji. */
        represa:
            SHADOW +
            '<polygon points="4,34 60,34 56,54 8,54" fill="#8a94a6"/>' +
            '<polygon points="4,34 60,34 58,42 6,42" fill="#aab4c4"/>' +
            '<path d="M6 34 q13 -5 26 0 t26 0 v-6 q-13 -5 -26 0 t-26 0 Z" fill="#2b7fb8"/>' +
            '<path d="M10 30 q6 -3 12 0 M34 29 q6 -3 12 0" stroke="#a8dcf9" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
            '<rect x="12" y="42" width="8" height="12" fill="#14608a"/><rect x="28" y="42" width="8" height="12" fill="#14608a"/><rect x="44" y="42" width="8" height="12" fill="#14608a"/>' +
            '<path d="M14 54 q3 -3 6 0 M30 54 q3 -3 6 0 M46 54 q3 -3 6 0" stroke="#7fd4ff" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<rect x="8" y="18" width="48" height="5" rx="2" fill="#5b6472"/>' +
            '<path d="M14 18 v-6 M32 18 v-6 M50 18 v-6" stroke="#5b6472" stroke-width="3" stroke-linecap="round"/>' +
            '<circle cx="32" cy="10" r="3.4" fill="#e6bd58" stroke="#9a7629" stroke-width="1.6"/>',
        caixa_dagua:
            SHADOW +
            '<path d="M20 40 L16 56 M44 40 L48 56 M22 49 h20" stroke="#8a5a2b" stroke-width="3.4" stroke-linecap="round"/>' +
            '<rect x="14" y="16" width="36" height="26" rx="6" fill="#3d9bd4"/>' +
            '<path d="M14 30 h36 v6 a6 6 0 0 1 -6 6 H20 a6 6 0 0 1 -6 -6 Z" fill="#2b7fb8"/>' +
            '<rect x="14" y="16" width="36" height="26" rx="6" fill="none" stroke="#14608a" stroke-width="2.4"/>' +
            '<path d="M10 16 L32 7 L54 16 Z" fill="#315c3b"/>' +
            '<path d="M32 21 q5 6.5 5 10 a5 5 0 1 1 -10 0 q0 -3.5 5 -10" fill="#d8f1ff"/>',
        poco_petroleo:
            SHADOW +
            '<polygon points="8,56 32,38 56,56" fill="#c9b18a"/>' +
            '<path d="M18 56 L30 24 M46 56 L34 24 M22 46 h20" stroke="#2f333b" stroke-width="3.6" stroke-linecap="round"/>' +
            '<path d="M12 20 L48 12 l4 8 -34 7 Z" fill="#2f333b"/>' +
            '<path d="M14 27 v14" stroke="#2f333b" stroke-width="3" stroke-linecap="round"/>' +
            '<rect x="9" y="40" width="10" height="16" rx="2" fill="#3b4048"/>' +
            '<circle cx="32" cy="24" r="4" fill="#e6bd58" stroke="#9a7629" stroke-width="1.8"/>' +
            '<rect x="42" y="42" width="14" height="14" rx="3" fill="#5b6472"/>' +
            '<path d="M45 42 q4 -5 8 0" stroke="#171310" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<circle cx="50" cy="36" r="2.6" fill="#171310"/>',
        refinaria:
            SHADOW +
            '<rect x="8" y="34" width="48" height="20" fill="#8a94a6"/>' +
            '<rect x="12" y="14" width="9" height="40" rx="3" fill="#c7cedb" stroke="#6b7686" stroke-width="1.8"/>' +
            '<rect x="26" y="8" width="10" height="46" rx="3" fill="#e8eef4" stroke="#6b7686" stroke-width="1.8"/>' +
            '<rect x="41" y="18" width="8" height="36" rx="3" fill="#c7cedb" stroke="#6b7686" stroke-width="1.8"/>' +
            '<path d="M12 24 h9 M26 20 h10 M26 30 h10 M41 28 h8" stroke="#d4af37" stroke-width="3"/>' +
            '<path d="M31 8 q-4 -5 1 -7 M16 14 q-3 -4 1 -6" stroke="#aab4c4" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
            '<circle cx="31" cy="42" r="5" fill="#171310"/><path d="M31 38 q3 4 3 6 a3 3 0 1 1 -6 0 q0 -2 3 -6" fill="#f3c623"/>',
        posto_combustivel:
            SHADOW +
            '<rect x="8" y="18" width="48" height="7" rx="3" fill="#b91c1c"/>' +
            '<path d="M14 25 v29 M50 25 v29" stroke="#5b6472" stroke-width="3.6" stroke-linecap="round"/>' +
            '<rect x="20" y="32" width="11" height="22" rx="2" fill="#e8eef4" stroke="#6b7686" stroke-width="1.8"/>' +
            '<rect x="36" y="32" width="11" height="22" rx="2" fill="#e8eef4" stroke="#6b7686" stroke-width="1.8"/>' +
            '<rect x="22.5" y="35" width="6" height="7" fill="#2b7fb8"/><rect x="38.5" y="35" width="6" height="7" fill="#315c3b"/>' +
            '<path d="M31 38 q5 2 4 9 M47 38 q5 2 4 9" stroke="#171310" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<circle cx="32" cy="13" r="5" fill="#e6bd58" stroke="#9a7629" stroke-width="1.8"/><path d="M32 9.5 q3 4 3 6 a3 3 0 1 1 -6 0 q0 -2 3 -6" fill="#171310"/>',
        mina_completa:
            SHADOW +
            '<polygon points="4,54 16,20 32,4 48,20 60,54" fill="#4a4238"/>' +
            '<polygon points="32,4 48,20 60,54 32,54" fill="#33291f"/>' +
            '<path d="M23 54 a9 12 0 0 1 18 0 Z" fill="#171310"/>' +
            '<path d="M23 54 a9 12 0 0 1 18 0" fill="none" stroke="#d4af37" stroke-width="2.4"/>' +
            '<path d="M18 58 L46 58 M22 58 l3 -4 M32 58 l3 -4 M42 58 l3 -4" stroke="#8a94a6" stroke-width="2" stroke-linecap="round"/>' +
            '<rect x="38" y="46" width="16" height="9" rx="2" fill="#8a5a2b"/>' +
            '<circle cx="42" cy="57" r="2.6" fill="#2f333b"/><circle cx="50" cy="57" r="2.6" fill="#2f333b"/>' +
            '<polygon points="40,46 45,39 52,46" fill="#171310"/>' +
            '<path d="M14 36 l3 -8 3 8 M47 32 l3 -8 3 8" fill="#eaf6ff" stroke="#a8dcf9" stroke-width="1.2"/>' +
            '<circle cx="15" cy="47" r="2.6" fill="#f3c623"/><circle cx="51" cy="42" r="2.2" fill="#f3c623"/>',
        /* §79: garagem (galpão com portão basculante e carro dentro),
           veículos de entrega (carro, caminhonete, caminhão) — desenhos
           próprios, sem emoji. */
        garagem:
            SHADOW +
            '<polygon points="6,54 6,26 32,12 58,26 58,54" fill="#5b6472"/>' +
            '<polygon points="32,12 58,26 58,54 32,54" fill="#454e5c"/>' +
            '<polygon points="3,27 32,10 61,27 56,27 32,14 8,27" fill="#315c3b"/>' +
            '<rect x="15" y="30" width="34" height="24" fill="#2f333b"/>' +
            '<path d="M15 36 h34 M15 42 h34 M15 48 h34" stroke="#8a94a6" stroke-width="2.2"/>' +
            '<path d="M20 54 v-7 q0 -4 5 -4 h14 q5 0 5 4 v7" fill="#b91c1c"/>' +
            '<circle cx="24" cy="54" r="3" fill="#171310"/><circle cx="40" cy="54" r="3" fill="#171310"/>' +
            '<rect x="25" y="45" width="14" height="4" rx="2" fill="#a8dcf9"/>' +
            '<circle cx="32" cy="20" r="4" fill="#e6bd58" stroke="#9a7629" stroke-width="1.6"/>',
        carro_entrega:
            SHADOW +
            '<path d="M6 46 q0 -6 7 -7 l6 -9 q2 -3 6 -3 h11 q4 0 7 4 l5 8 q8 1 8 7 v4 h-6 a6 6 0 0 0 -12 0 H26 a6 6 0 0 0 -12 0 H6 Z" fill="#b91c1c"/>' +
            '<path d="M21 38 l5 -8 h9 l6 8 Z" fill="#a8dcf9"/>' +
            '<path d="M32 30 v8" stroke="#7f1d1d" stroke-width="2.4"/>' +
            '<rect x="6" y="43" width="50" height="3" fill="#e6bd58"/>' +
            '<circle cx="20" cy="50" r="6" fill="#171310"/><circle cx="20" cy="50" r="2.6" fill="#c7cedb"/>' +
            '<circle cx="44" cy="50" r="6" fill="#171310"/><circle cx="44" cy="50" r="2.6" fill="#c7cedb"/>' +
            '<circle cx="53" cy="42" r="2" fill="#f3c623"/>',
        caminhonete:
            SHADOW +
            '<path d="M4 48 V34 h24 V24 q0 -3 4 -3 h9 q4 0 6 3 l6 10 h3 q4 0 4 4 v10 h-5 a6 6 0 0 0 -12 0 H25 a6 6 0 0 0 -12 0 H4 Z" fill="#315c3b"/>' +
            '<rect x="6" y="28" width="20" height="9" fill="#8a5a2b"/>' +
            '<path d="M8 28 v9 M14 28 v9 M20 28 v9" stroke="#6b4226" stroke-width="2"/>' +
            '<path d="M31 33 V25 h8 l5 8 Z" fill="#a8dcf9"/>' +
            '<rect x="4" y="44" width="56" height="3" fill="#e6bd58"/>' +
            '<circle cx="19" cy="50" r="6" fill="#171310"/><circle cx="19" cy="50" r="2.6" fill="#c7cedb"/>' +
            '<circle cx="49" cy="50" r="6" fill="#171310"/><circle cx="49" cy="50" r="2.6" fill="#c7cedb"/>',
        caminhao:
            SHADOW +
            '<rect x="3" y="16" width="34" height="30" rx="2" fill="#e8eef4" stroke="#8a94a6" stroke-width="2"/>' +
            '<path d="M8 22 h24 M8 28 h24 M8 34 h24" stroke="#c7cedb" stroke-width="2.4"/>' +
            '<circle cx="20" cy="38" r="5" fill="#e6bd58" stroke="#9a7629" stroke-width="1.6"/>' +
            '<path d="M37 46 V30 q0 -3 4 -3 h6 l8 10 q3 1 3 5 v4 h-4 a6 6 0 0 0 -12 0 h-5 Z" fill="#2b7fb8"/>' +
            '<path d="M41 35 v-5 h5 l6 7 h-11 Z" fill="#d8f1ff"/>' +
            '<circle cx="14" cy="50" r="6" fill="#171310"/><circle cx="14" cy="50" r="2.6" fill="#c7cedb"/>' +
            '<circle cx="27" cy="50" r="6" fill="#171310"/><circle cx="27" cy="50" r="2.6" fill="#c7cedb"/>' +
            '<circle cx="48" cy="50" r="6" fill="#171310"/><circle cx="48" cy="50" r="2.6" fill="#c7cedb"/>',
        /* Salina (15/12/2026): tanques rasos de evaporação em degraus,
           água azul-clara, montinhos de sal branco e cerca de madeira. */
        salina:
            SHADOW +
            '<polygon points="2,48 32,32 62,48 32,61" fill="#d9c9a3"/>' +
            '<polygon points="7,45 32,33 57,45 32,57" fill="#bfe3f5"/>' +
            '<polygon points="14,42 32,34 50,42 32,51" fill="#7fd4ff" opacity="0.75"/>' +
            '<path d="M10 38 h44 M15 30 h34" stroke="#8a5a2b" stroke-width="2.6" stroke-linecap="round"/>' +
            '<path d="M12 38 v-8 M52 38 v-8 M18 30 v-7 M46 30 v-7" stroke="#8a5a2b" stroke-width="2.4" stroke-linecap="round"/>' +
            '<polygon points="20,46 27,34 34,46" fill="#ffffff" stroke="#c7cedb" stroke-width="1.3"/>' +
            '<polygon points="36,50 42,40 48,50" fill="#ffffff" stroke="#c7cedb" stroke-width="1.3"/>' +
            '<polygon points="25,32 31,22 37,32" fill="#ffffff" stroke="#c7cedb" stroke-width="1.3"/>' +
            '<circle cx="50" cy="14" r="6" fill="#f3c623"/><g stroke="#f3c623" stroke-width="2" stroke-linecap="round"><line x1="50" y1="4" x2="50" y2="7"/><line x1="50" y1="21" x2="50" y2="24"/><line x1="40" y1="14" x2="43" y2="14"/><line x1="57" y1="14" x2="60" y2="14"/></g>',
        /* Celeiro (15/12/2026, Fase B): galpão vermelho de gambrel
           (telhado quebrado) com porta em X, fardos de capim na frente
           e silo ao lado — onde o capim vira ração peletizada. */
        celeiro:
            SHADOW +
            '<rect x="47" y="18" width="9" height="34" rx="2" fill="#c7cedb"/>' +
            '<path d="M47 22 a4.5 4.5 0 0 1 9 0 Z" fill="#9fb2c8"/>' +
            '<path d="M47 30 h9 M47 39 h9" stroke="#9fb2c8" stroke-width="1.6"/>' +
            '<polygon points="8,34 14,20 24,14 34,20 40,34 40,54 8,54" fill="#b3402e"/>' +
            '<polygon points="24,14 34,20 40,34 40,54 24,54" fill="#8e2f24"/>' +
            '<polygon points="5,35 12,18 24,11 36,18 43,35 37,35 32,23 24,18 16,23 11,35" fill="#5d3617"/>' +
            '<rect x="18" y="38" width="13" height="16" fill="#7e2626" stroke="#f2d8a7" stroke-width="1.6"/>' +
            '<path d="M18 38 L31 54 M31 38 L18 54" stroke="#f2d8a7" stroke-width="1.8"/>' +
            '<rect x="20" y="26" width="9" height="8" fill="#f2d8a7"/><path d="M20 26 L29 34 M29 26 L20 34" stroke="#8e2f24" stroke-width="1.5"/>' +
            '<rect x="9" y="44" width="7" height="7" fill="#bfe3f5" stroke="#f2d8a7" stroke-width="1.2"/>' +
            '<rect x="34" y="46" width="12" height="7" rx="3" fill="#e8b45a" stroke="#c98a1b" stroke-width="1.3"/>' +
            '<path d="M37 47 v5 M41 47 v5" stroke="#c98a1b" stroke-width="1.3"/>',
        /* Fábrica de Rações (15/12/2026, Fase B): galpão industrial
           verde-escuro/dourado com silos de grão, chaminé e saco de
           ração na porta — mistura/extrusa as rações compostas. */
        fabrica_racoes:
            '<ellipse cx="32" cy="58" rx="22" ry="3" fill="rgba(0,0,0,0.28)"/>' +
            '<rect x="50" y="10" width="6" height="20" fill="#8a5a2b"/><rect x="50" y="10" width="6" height="3.5" fill="#5d3617"/>' +
            '<circle cx="53" cy="6" r="3" fill="#e8e8e8" opacity="0.85"/>' +
            '<rect x="6" y="20" width="10" height="34" rx="2" fill="#d9b06a"/>' +
            '<path d="M6 24 a5 5 0 0 1 10 0 Z" fill="#b98d4f"/>' +
            '<path d="M6 32 h10 M6 41 h10" stroke="#b98d4f" stroke-width="1.6"/>' +
            '<polygon points="16,32 26,22 36,32 36,54 16,54" fill="#2f5d3a"/>' +
            '<polygon points="36,32 46,22 56,32 56,54 36,54" fill="#234a2d"/>' +
            '<polygon points="13,32 26,19 39,32" fill="#d4af37"/><polygon points="36,32 46,19 59,32" fill="#a8842a"/>' +
            '<g fill="#bfe3f5"><rect x="20" y="36" width="5" height="6"/><rect x="28" y="36" width="5" height="6"/><rect x="40" y="36" width="5" height="6"/><rect x="48" y="36" width="5" height="6"/></g>' +
            '<rect x="24" y="45" width="8" height="9" fill="#5d3617"/>' +
            '<path d="M40 47 h9 l1.5 5 -1.5 4 h-7 l-1.5 -4 Z" fill="#d9b380" stroke="#b98d4f" stroke-width="1.2"/>' +
            '<rect x="40" y="50" width="9" height="3" fill="#d4af37"/>' +
            '<circle cx="44.5" cy="53.5" r="1.6" fill="#2f5d3a"/>',
        torre_solidcoin:
            '<ellipse cx="32" cy="59" rx="20" ry="3" fill="rgba(0,0,0,0.3)"/>' +
            '<circle cx="32" cy="32" r="26" fill="none" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="4 5" opacity="0.8"/>' +
            '<polygon points="24,58 28,18 36,18 40,58" fill="#d4af37"/>' +
            '<polygon points="32,18 36,18 40,58 32,58" fill="#a8842a"/>' +
            '<g fill="#f3c623"><rect x="26" y="26" width="4" height="5"/><rect x="34" y="26" width="4" height="5"/><rect x="26" y="36" width="4" height="5"/><rect x="34" y="36" width="4" height="5"/><rect x="26" y="46" width="4" height="5"/><rect x="34" y="46" width="4" height="5"/></g>' +
            '<rect x="22" y="54" width="20" height="5" rx="2" fill="#a8842a"/>' +
            '<circle cx="32" cy="12" r="9" fill="#d4af37" stroke="#a8842a" stroke-width="2"/>' +
            '<circle cx="32" cy="12" r="6.5" fill="#f3c623"/>' +
            '<path d="M32 7 L33.4 10.6 L37 10.6 L34.2 12.8 L35.2 16.4 L32 14.4 L28.8 16.4 L29.8 12.8 L27 10.6 L30.6 10.6 Z" fill="#a8842a"/>' +
            '<path d="M50 8 L51 11 L54 12 L51 13 L50 16 L49 13 L46 12 L49 11 Z" fill="#ef4444"/><path d="M14 14 L15 16.5 L17.5 17.5 L15 18.5 L14 21 L13 18.5 L10.5 17.5 L13 16.5 Z" fill="#f3c623"/>',

        /* ------------- ÍCONES DE PRODUTOS E RECURSOS (inventário/mercado) ------------- */
        farinha:
            '<path d="M20 18 h24 l3 10 -4 26 a4 4 0 0 1 -4 4 h-14 a4 4 0 0 1 -4 -4 l-4 -26 Z" fill="#f2ead8"/>' +
            '<path d="M20 18 h24 l1 4 h-26 Z" fill="#d4af37"/>' +
            '<path d="M24 26 q8 -4 16 0 q-8 4 -16 0" fill="#fff"/>' +
            '<circle cx="32" cy="40" r="9" fill="#fff" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<circle cx="32" cy="40" r="6" fill="#f8f8f4"/>',
        pao:
            '<ellipse cx="32" cy="38" rx="22" ry="12" fill="#c98a1b"/>' +
            '<ellipse cx="32" cy="35" rx="22" ry="12" fill="#e8b45a"/>' +
            '<path d="M18 30 q4 -6 8 -2 M28 27 q4 -6 8 -2 M38 27 q4 -6 8 -2" stroke="#a56f14" stroke-width="2" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="32" cy="35" rx="14" ry="6" fill="#f3d68a" opacity="0.6"/>',
        racao:
            '<path d="M20 16 h24 l3 10 -4 28 a4 4 0 0 1 -4 4 h-14 a4 4 0 0 1 -4 -4 l-4 -28 Z" fill="#c98d4e"/>' +
            '<path d="M20 16 h24 l1 4 h-26 Z" fill="#8a5a2b"/>' +
            '<ellipse cx="28" cy="34" rx="4" ry="6" fill="#f3c623"/><ellipse cx="38" cy="32" rx="4" ry="6" fill="#f3c623"/><ellipse cx="32" cy="42" rx="4" ry="6" fill="#f3c623"/>' +
            '<path d="M24 50 h16" stroke="#8a5a2b" stroke-width="2"/>',
        /* Feno (Parte 1 das cadeias, 10/12/2026): fardo dourado com
           palha — comida da vaca, da cabra, da ovelha e do cavalo. */
        feno:
            '<ellipse cx="32" cy="52" rx="20" ry="4" fill="rgba(0,0,0,0.28)"/>' +
            '<rect x="14" y="34" width="36" height="16" rx="6" fill="#e8b45a"/>' +
            '<rect x="14" y="34" width="36" height="16" rx="6" fill="none" stroke="#c98a1b" stroke-width="1.5"/>' +
            '<path d="M20 38 h24 M20 43 h24 M20 48 h24" stroke="#c98a1b" stroke-width="1.5" stroke-linecap="round"/>' +
            '<path d="M24 31 q2 -6 5 -6 M32 29 q2 -6 5 -6 M40 31 q2 -6 5 -6" stroke="#4ade80" stroke-width="2" fill="none" stroke-linecap="round"/>',
        /* Farelo de soja (15/12/2026, Fase B): tigela do farelo moído
           bege com grãos de soja ao lado — proteína das rações. */
        farelo_soja:
            '<ellipse cx="32" cy="54" rx="19" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M13 36 h38 a19 13 0 0 1 -38 0 Z" fill="#8a5a2b"/>' +
            '<path d="M13 36 h38 a19 13 0 0 1 -38 0 Z" fill="none" stroke="#5d3617" stroke-width="1.5"/>' +
            '<ellipse cx="32" cy="35" rx="19" ry="5" fill="#e8d5a8"/>' +
            '<path d="M20 34 q6 -5 12 -1 q6 -4 12 1" fill="#f5e7c4"/>' +
            '<g fill="#c9a86a"><circle cx="24" cy="34" r="1.4"/><circle cx="32" cy="32" r="1.4"/><circle cx="40" cy="34" r="1.4"/><circle cx="28" cy="36" r="1.2"/><circle cx="36" cy="36" r="1.2"/></g>' +
            '<g fill="#d9c27a" stroke="#a8842a" stroke-width="1.2"><ellipse cx="14" cy="50" rx="3.4" ry="4.6" transform="rotate(-18 14 50)"/><ellipse cx="50" cy="50" rx="3.4" ry="4.6" transform="rotate(18 50 50)"/><ellipse cx="32" cy="52" rx="3.4" ry="4.6"/></g>' +
            '<path d="M32 48.5 v7" stroke="#a8842a" stroke-width="1.2"/>',
        /* ----- Rações próprias por animal (15/12/2026, Fase B) -----
           Saco kraft + faixa/selo na cor da espécie + silhueta do animal
           (racaoSaco). Xarope de abelha em garrafa com a abelha. */
        racao_galinha: racaoSaco('#e03131',
            '<ellipse cx="31" cy="44" rx="6.5" ry="5" fill="#f5f0e6" stroke="#d8cdb8" stroke-width="1.2"/>' +
            '<circle cx="26" cy="39" r="3.6" fill="#f5f0e6" stroke="#d8cdb8" stroke-width="1.2"/>' +
            '<path d="M23.5 36.5 q1 -3.4 2.8 -1 q1 -2.8 2.8 0 l-.6 2.6 h-4.6 Z" fill="#e03131"/>' +
            '<polygon points="22.6,39 19,40.6 22.6,41.8" fill="#f08c3c"/><circle cx="25.4" cy="38.6" r="1" fill="#1a1a1a"/>' +
            '<path d="M37 41 q3.4 -1 4.4 -4 q-.8 3.6 -3.4 5" fill="#e8dfce"/>'),
        racao_pato: racaoSaco('#2f7a3d',
            '<ellipse cx="32" cy="44" rx="6.5" ry="5" fill="#e8e8e0" stroke="#c7cedb" stroke-width="1.2"/>' +
            '<circle cx="26.5" cy="39" r="3.6" fill="#2f7a3d"/>' +
            '<polygon points="23,39 18.6,40.8 23,42" fill="#f08c3c"/><circle cx="25.8" cy="38.6" r="1" fill="#fff"/>' +
            '<ellipse cx="33" cy="44" rx="3.6" ry="2.6" fill="#d8d8ce"/>'),
        racao_peru: racaoSaco('#8a5a2b',
            '<path d="M36 47 q7 -6 3 -13 q-2 6 -6 8 M36 47 q8 -2 7 -9 q-4 4 -8 5 M36 47 q4 -8 -1 -12 q0 6 -3 8" fill="#c98d4e"/>' +
            '<ellipse cx="30" cy="44" rx="6" ry="5" fill="#6b4423"/>' +
            '<circle cx="24.5" cy="39" r="3.4" fill="#6b4423"/>' +
            '<polygon points="21.4,39 18,40.6 21.4,41.8" fill="#f3c623"/>' +
            '<path d="M24 42.4 q1 2.6 -.6 4" stroke="#e03131" stroke-width="1.8" fill="none" stroke-linecap="round"/><circle cx="23.8" cy="38.6" r="1" fill="#fff"/>'),
        racao_porco: racaoSaco('#e07f9c',
            '<ellipse cx="32" cy="43" rx="7" ry="5.4" fill="#f2a0b5"/>' +
            '<circle cx="25.5" cy="40" r="4" fill="#f2a0b5"/>' +
            '<polygon points="23,37 22,33.6 25.4,35.8" fill="#f2a0b5"/><polygon points="27,36.6 28.4,33.4 29.6,36.4" fill="#f2a0b5"/>' +
            '<ellipse cx="22.6" cy="41" rx="2.2" ry="1.8" fill="#e07f9c"/><circle cx="22" cy="41" r=".55" fill="#a34a63"/><circle cx="23.4" cy="41" r=".55" fill="#a34a63"/>' +
            '<circle cx="25.4" cy="39" r="1" fill="#1a1a1a"/><path d="M39 42 q3.4 -1 2.4 2 q-1 2 -2.8 1" stroke="#d67f97" stroke-width="1.6" fill="none" stroke-linecap="round"/>'),
        racao_coelho: racaoSaco('#57b368',
            '<ellipse cx="32" cy="45" rx="6.4" ry="4.8" fill="#a8a29a"/>' +
            '<ellipse cx="25" cy="35" rx="1.7" ry="5.4" fill="#a8a29a" transform="rotate(-10 25 35)"/>' +
            '<ellipse cx="29.4" cy="34.6" rx="1.7" ry="5.4" fill="#a8a29a" transform="rotate(7 29.4 34.6)"/>' +
            '<ellipse cx="25" cy="35.6" rx=".8" ry="3.4" fill="#f2c9c9" transform="rotate(-10 25 35.6)"/>' +
            '<ellipse cx="29.4" cy="35.2" rx=".8" ry="3.4" fill="#f2c9c9" transform="rotate(7 29.4 35.2)"/>' +
            '<circle cx="27" cy="41.6" r="3.8" fill="#a8a29a"/><circle cx="25.8" cy="41" r="1" fill="#1a1a1a"/><circle cx="24.2" cy="43" r="1.1" fill="#f2c9c9"/>' +
            '<circle cx="38.6" cy="45" r="2.4" fill="#e8e8e0"/>'),
        racao_vaca: racaoSaco('#2b6cb0',
            '<ellipse cx="32" cy="44" rx="7" ry="5.2" fill="#f5f0e6" stroke="#d8cdb8" stroke-width="1.2"/>' +
            '<ellipse cx="31" cy="42" rx="2.8" ry="2.1" fill="#2b2b2b"/><ellipse cx="36.4" cy="46" rx="2.3" ry="1.9" fill="#2b2b2b"/>' +
            '<ellipse cx="24.6" cy="40" rx="3.8" ry="4.2" fill="#f5f0e6" stroke="#d8cdb8" stroke-width="1.2"/>' +
            '<path d="M21.8 37 q-1.8 -3.4 .6 -4 q1.6 1.8 1 3.6 M27.4 37 q1.8 -3.4 -.6 -4 q-1.6 1.8 -1 3.6" fill="#f3c623"/>' +
            '<ellipse cx="24.6" cy="42.6" rx="2.6" ry="1.9" fill="#f2c9c9"/><circle cx="23.6" cy="42.6" r=".55" fill="#a34a63"/><circle cx="25.6" cy="42.6" r=".55" fill="#a34a63"/>' +
            '<circle cx="23.2" cy="39.4" r="1" fill="#1a1a1a"/><circle cx="26" cy="39.4" r="1" fill="#1a1a1a"/>'),
        racao_cabra: racaoSaco('#a8842a',
            '<ellipse cx="32" cy="44" rx="7" ry="5.2" fill="#f5f0e6" stroke="#d8cdb8" stroke-width="1.2"/>' +
            '<ellipse cx="30.4" cy="42" rx="2.6" ry="2" fill="#d8cdb8"/><ellipse cx="36" cy="46" rx="2.2" ry="1.8" fill="#d8cdb8"/>' +
            '<ellipse cx="24.6" cy="40" rx="3.8" ry="4.2" fill="#f5f0e6" stroke="#d8cdb8" stroke-width="1.2"/>' +
            '<path d="M22 37 q-3.4 -2 -2.4 -5.6 q3.4 1.2 3.4 4.6 M27.2 37 q3.4 -2 2.4 -5.6 q-3.4 1.2 -3.4 4.6" fill="none" stroke="#a8842a" stroke-width="1.7" stroke-linecap="round"/>' +
            '<ellipse cx="24.6" cy="42.4" rx="2.4" ry="1.9" fill="#e8dfce"/><circle cx="23.2" cy="39.4" r="1" fill="#1a1a1a"/><circle cx="26" cy="39.4" r="1" fill="#1a1a1a"/>' +
            '<path d="M24.6 44.4 q.6 2.8 -1.2 4" stroke="#d8cdb8" stroke-width="1.8" fill="none" stroke-linecap="round"/>'),
        racao_ovelha: racaoSaco('#7c93ad',
            '<circle cx="32" cy="43" r="6.6" fill="#f8f8f4" stroke="#d8cdb8" stroke-width="1.2"/>' +
            '<circle cx="26.6" cy="44" r="4" fill="#f8f8f4"/><circle cx="37.4" cy="44" r="4" fill="#f8f8f4"/>' +
            '<circle cx="28.6" cy="38.6" r="3.6" fill="#ffffff"/><circle cx="35.4" cy="38.6" r="3.6" fill="#ffffff"/>' +
            '<ellipse cx="24.4" cy="42" rx="3" ry="3.8" fill="#4a4a4a"/><circle cx="23.6" cy="41" r="1" fill="#fff"/>'),
        racao_cavalo: racaoSaco('#6b4423',
            '<ellipse cx="30" cy="45" rx="6.6" ry="4.8" fill="#8a5a2b"/>' +
            '<rect x="26.6" y="40" width="7" height="4" rx="1.4" fill="#d4af37"/>' +
            '<path d="M35.4 43 Q36.4 36 33.6 32.6 L31 34.6 Q32.8 38.4 32 43" fill="#8a5a2b"/>' +
            '<path d="M33.6 32.6 q3.4 -1 4.6 2.2 l-1.6 4.2 q-3.4 0 -4.6 -2.2 Z" fill="#8a5a2b"/>' +
            '<path d="M36.6 33.6 q-1 -4.4 1 -6.6" stroke="#5d3617" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
            '<circle cx="35.8" cy="34.8" r="1" fill="#1a1a1a"/>' +
            '<path d="M23.6 44 q-4 1 -3.2 6 q2.2 0 3.2 -4" stroke="#5d3617" stroke-width="2.4" fill="none" stroke-linecap="round"/>'),
        xarope_abelha:
            '<ellipse cx="32" cy="56" rx="14" ry="2.8" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M27 14 h10 l1 7 q5 3 5 9 v18 a5 5 0 0 1 -5 5 H26 a5 5 0 0 1 -5 -5 V30 q0 -6 5 -9 Z" fill="#f3c623"/>' +
            '<path d="M27 14 h10 l1 7 q5 3 5 9 v18 a5 5 0 0 1 -5 5 H26 a5 5 0 0 1 -5 -5 V30 q0 -6 5 -9 Z" fill="none" stroke="#a8842a" stroke-width="1.6"/>' +
            '<rect x="25" y="8" width="14" height="7" rx="2" fill="#d4af37"/><rect x="25" y="8" width="14" height="2.6" rx="1.3" fill="#f3c623"/>' +
            '<path d="M23 34 q9 4 18 0 v8 q-9 4 -18 0 Z" fill="#d4af37" opacity="0.75"/>' +
            '<ellipse cx="28" cy="40" rx="4.6" ry="6" fill="#fff" opacity="0.75" transform="rotate(-28 28 40)"/>' +
            '<ellipse cx="37" cy="39" rx="4.6" ry="6" fill="#fff" opacity="0.75" transform="rotate(28 37 39)"/>' +
            '<ellipse cx="32" cy="44" rx="6" ry="5" fill="#f3c623" stroke="#a8842a" stroke-width="1.2"/>' +
            '<path d="M27.4 42.4 q4.6 1.6 9.2 0 M27 45.6 q5 1.6 10 0" stroke="#2b2b2b" stroke-width="1.9" fill="none"/>' +
            '<circle cx="36.6" cy="42.4" r="1" fill="#1a1a1a"/>',
        racao_peixe: racaoSaco('#2b7fb8',
            '<ellipse cx="31" cy="42" rx="7" ry="4.6" fill="#3b9bd4"/>' +
            '<polygon points="37.4,42 42.6,38.4 42.6,45.6" fill="#2b7fb8"/>' +
            '<path d="M32.6 38 q2 2 0 4.4 q-2.6 -2 0 -4.4" fill="#2b7fb8"/>' +
            '<circle cx="26.4" cy="41" r="1.3" fill="#fff"/><circle cx="26.4" cy="41" r=".65" fill="#1a1a1a"/>' +
            '<path d="M29 39.4 q-1.6 2.8 0 5.6" stroke="#1d6a9e" stroke-width="1.3" fill="none"/>' +
            '<circle cx="24" cy="35.4" r="1.3" fill="#a8dcf9"/><circle cx="27.6" cy="33.8" r="1" fill="#d8f1ff"/>'),
        racao_tilapia: racaoSaco('#5b6472',
            '<ellipse cx="31" cy="42" rx="7" ry="4.6" fill="#8a94a6"/>' +
            '<polygon points="37.4,42 42.6,38.4 42.6,45.6" fill="#6b7280"/>' +
            '<path d="M32.6 38 q2 2 0 4.4 q-2.6 -2 0 -4.4" fill="#6b7280"/>' +
            '<circle cx="26.4" cy="41" r="1.3" fill="#fff"/><circle cx="26.4" cy="41" r=".65" fill="#1a1a1a"/>' +
            '<path d="M29.4 38.4 q-1.4 3.6 0 7.2 M32.8 38.4 q-1.4 3.6 0 7.2" stroke="#5b6472" stroke-width="1.3" fill="none"/>' +
            '<circle cx="24" cy="35.4" r="1.3" fill="#a8dcf9"/>'),
        racao_gato: racaoSaco('#f08c3c',
            '<ellipse cx="32" cy="45" rx="6.6" ry="4.8" fill="#f08c3c"/>' +
            '<path d="M27.4 41.4 q1.6 -1.6 3.2 0 M32 41 q1.6 -1.6 3.2 0" stroke="#c2570f" stroke-width="1.3" fill="none"/>' +
            '<circle cx="25.6" cy="40.6" r="4" fill="#f08c3c"/>' +
            '<polygon points="22.8,37.8 22.2,33.8 25.4,36.2" fill="#f08c3c"/><polygon points="27.6,37.2 28.8,33.4 30.2,36.8" fill="#f08c3c"/>' +
            '<circle cx="24.4" cy="40" r="1" fill="#1a1a1a"/><circle cx="27.2" cy="40" r="1" fill="#1a1a1a"/>' +
            '<path d="M23.4 42.4 q2.2 1.2 4.4 0" stroke="#c2570f" stroke-width="1.2" fill="none" stroke-linecap="round"/>' +
            '<path d="M38.4 44.4 q4.4 -3.2 2.2 -7.6 q-1 4.4 -4.4 5.4" stroke="#f08c3c" stroke-width="2.4" fill="none" stroke-linecap="round"/>'),
        racao_cachorro: racaoSaco('#a06a35',
            '<ellipse cx="32" cy="44" rx="6.8" ry="5" fill="#a06a35"/>' +
            '<ellipse cx="30.6" cy="42" rx="2.6" ry="2" fill="#c98d4e"/>' +
            '<ellipse cx="25" cy="40.4" rx="3.9" ry="4.3" fill="#a06a35"/>' +
            '<ellipse cx="21.8" cy="38.4" rx="1.9" ry="3.4" fill="#5d3617" transform="rotate(-14 21.8 38.4)"/>' +
            '<ellipse cx="28.2" cy="38.4" rx="1.9" ry="3.4" fill="#5d3617" transform="rotate(14 28.2 38.4)"/>' +
            '<ellipse cx="24" cy="42.8" rx="2.7" ry="2" fill="#e8dfce"/><circle cx="23.4" cy="42.2" r=".9" fill="#1a1a1a"/>' +
            '<circle cx="23.4" cy="39.4" r="1" fill="#1a1a1a"/><circle cx="26.6" cy="39.4" r="1" fill="#1a1a1a"/>' +
            '<path d="M38.6 42.4 q4 -1 2.8 -6.4 q-1.6 4.4 -4.4 5" stroke="#a06a35" stroke-width="2.4" fill="none" stroke-linecap="round"/>'),
        tabuas:
            '<rect x="10" y="20" width="44" height="8" rx="2" fill="#a06a35"/>' +
            '<rect x="10" y="30" width="44" height="8" rx="2" fill="#c98d4e"/>' +
            '<rect x="10" y="40" width="44" height="8" rx="2" fill="#8a5a2b"/>' +
            '<g stroke="#5d3617" stroke-width="1.5"><line x1="18" y1="20" x2="18" y2="28"/><line x1="40" y1="30" x2="40" y2="38"/><line x1="26" y1="40" x2="26" y2="48"/></g>',
        moveis:
            '<rect x="20" y="16" width="24" height="20" rx="3" fill="#c98d4e"/>' +
            '<rect x="20" y="16" width="24" height="6" rx="3" fill="#a06a35"/>' +
            '<rect x="20" y="38" width="24" height="5" rx="2" fill="#a06a35"/>' +
            '<path d="M22 43 v10 M42 43 v10" stroke="#5d3617" stroke-width="3.5" stroke-linecap="round"/>' +
            '<circle cx="32" cy="26" r="2.5" fill="#f3c623"/>',
        /* Móveis de Luxo não tinha desenho (o inventário caía no "?"): poltrona dourada. */
        moveis_luxo:
            '<rect x="16" y="30" width="32" height="18" rx="4" fill="#a855f7"/>' +
            '<rect x="12" y="20" width="40" height="14" rx="4" fill="#c084fc"/>' +
            '<rect x="12" y="20" width="40" height="14" rx="4" fill="none" stroke="#d4af37" stroke-width="1.5"/>' +
            '<rect x="12" y="34" width="6" height="14" rx="2" fill="#a855f7"/>' +
            '<rect x="46" y="34" width="6" height="14" rx="2" fill="#a855f7"/>' +
            '<path d="M18 48 v7 M46 48 v7" stroke="#d4af37" stroke-width="3.5" stroke-linecap="round"/>' +
            '<circle cx="32" cy="27" r="3" fill="#f3c623"/>',
        ovos:
            '<ellipse cx="32" cy="46" rx="20" ry="8" fill="#c98d4e"/>' +
            '<ellipse cx="24" cy="36" rx="8" ry="10" fill="#f8f8f4" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<ellipse cx="40" cy="34" rx="8" ry="10" fill="#f8f8f4" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<ellipse cx="32" cy="28" rx="8" ry="10" fill="#fff" stroke="#d8cdb8" stroke-width="1.5"/>',
        leite:
            '<rect x="24" y="12" width="16" height="8" rx="2" fill="#2b6cb0"/>' +
            '<path d="M22 20 h20 l3 30 a4 4 0 0 1 -4 4 h-18 a4 4 0 0 1 -4 -4 Z" fill="#f8f8f4" stroke="#c7cedb" stroke-width="1.5"/>' +
            '<rect x="22" y="28" width="20" height="12" fill="#bfe3f5"/>' +
            '<circle cx="32" cy="34" r="4" fill="#fff"/>' +
            '<path d="M26 44 q6 3 12 0" stroke="#2b6cb0" stroke-width="2" fill="none"/>',
        agua:
            '<path d="M32 8 C32 8 14 30 14 40 a18 18 0 0 0 36 0 C50 30 32 8 32 8 Z" fill="#2b7fb8"/>' +
            '<path d="M32 14 C32 14 20 32 20 40 a12 12 0 0 0 24 0 C44 32 32 14 32 14 Z" fill="#3d9bd4"/>' +
            '<ellipse cx="26" cy="42" rx="4" ry="6" fill="#a8dcf9" opacity="0.8"/>',
        energia:
            '<polygon points="36,6 14,36 28,36 24,58 50,26 34,26" fill="#f3c623" stroke="#d4af37" stroke-width="1.5" stroke-linejoin="round"/>',
        madeira:
            '<rect x="10" y="24" width="44" height="16" rx="8" fill="#a06a35"/>' +
            '<rect x="10" y="24" width="44" height="16" rx="8" fill="none" stroke="#5d3617" stroke-width="1.5"/>' +
            '<circle cx="16" cy="32" r="7" fill="#d9b06a"/><circle cx="16" cy="32" r="4" fill="#c98d4e"/><circle cx="16" cy="32" r="1.5" fill="#8a5a2b"/>' +
            '<path d="M28 28 h18 M28 36 h14" stroke="#5d3617" stroke-width="1.5"/>',
        pedra:
            '<polygon points="14,48 22,22 40,16 52,34 48,50" fill="#8a94a6"/>' +
            '<polygon points="22,22 40,16 52,34 36,36" fill="#aab4c4"/>' +
            '<polygon points="14,48 22,22 36,36 48,50" fill="#5b6472"/>' +
            '<path d="M28 30 l6 4 M38 26 l4 6" stroke="#c7cedb" stroke-width="1.8" stroke-linecap="round"/>',
        metal:
            '<polygon points="14,40 50,40 44,52 20,52" fill="#c7cedb"/>' +
            '<polygon points="14,40 50,40 46,46 18,46" fill="#e8ecf2"/>' +
            '<polygon points="20,28 44,28 50,40 14,40" fill="#9fb2c8"/>' +
            '<path d="M32 30 l3 5 -3 3 -3 -3 Z" fill="#f3c623"/>',
        alimentos:
            '<path d="M14 30 h36 l-4 22 a4 4 0 0 1 -4 4 h-20 a4 4 0 0 1 -4 -4 Z" fill="#a06a35"/>' +
            '<rect x="12" y="26" width="40" height="6" rx="3" fill="#8a5a2b"/>' +
            '<circle cx="24" cy="22" r="7" fill="#e03131"/><circle cx="40" cy="22" r="7" fill="#f3c623"/><circle cx="32" cy="16" r="6" fill="#57b368"/>' +
            '<path d="M32 10 q1 -4 5 -5" stroke="#3f9e4d" stroke-width="2" fill="none"/>',
        /* ----- Ampliação 10/12/2026: ícones dos produtos novos ----- */
        mel:
            '<path d="M20 16 h24 l3 12 -4 22 a4 4 0 0 1 -4 4 h-14 a4 4 0 0 1 -4 -4 l-4 -22 Z" fill="#f3c623"/>' +
            '<path d="M20 16 h24 l1 4 h-26 Z" fill="#a8842a"/>' +
            '<ellipse cx="32" cy="36" rx="12" ry="7" fill="#d4af37"/>' +
            '<path d="M32 10 V6 M28 8 h8" stroke="#8a5a2b" stroke-width="2.5" stroke-linecap="round"/>' +
            '<path d="M24 44 q8 4 16 0" stroke="#a8842a" stroke-width="2" fill="none"/>',
        la:
            '<circle cx="32" cy="36" r="18" fill="#f8f8f4" stroke="#d8cdb8" stroke-width="2"/>' +
            '<path d="M18 28 q6 -4 12 0 q6 -4 12 0 M18 36 q6 -4 12 0 q6 -4 12 0 M18 44 q6 -4 12 0 q6 -4 12 0" stroke="#d8cdb8" stroke-width="2" fill="none"/>' +
            '<path d="M48 40 q10 4 6 12" stroke="#e8dfce" stroke-width="3" fill="none" stroke-linecap="round"/>',
        queijo:
            '<path d="M10 44 L54 20 v24 a4 4 0 0 1 -4 4 H14 a4 4 0 0 1 -4 -4 Z" fill="#f3c623"/>' +
            '<path d="M10 44 L54 20 v24 a4 4 0 0 1 -4 4 H14 a4 4 0 0 1 -4 -4 Z" fill="none" stroke="#a8842a" stroke-width="2"/>' +
            '<circle cx="26" cy="38" r="3" fill="#a8842a"/><circle cx="38" cy="32" r="2.4" fill="#a8842a"/><circle cx="44" cy="42" r="2.6" fill="#a8842a"/><circle cx="18" cy="44" r="2" fill="#a8842a"/>',
        bolo:
            '<path d="M12 40 h40 l-4 14 a3 3 0 0 1 -3 3 h-26 a3 3 0 0 1 -3 -3 Z" fill="#f2d8a7"/>' +
            '<path d="M12 40 h40 v-6 a3 3 0 0 0 -3 -3 h-34 a3 3 0 0 0 -3 3 Z" fill="#f472b6"/>' +
            '<path d="M16 40 q4 4 0 8 M28 40 q4 4 0 8 M40 40 q4 4 0 8" stroke="#f472b6" stroke-width="2" fill="none"/>' +
            '<circle cx="32" cy="26" r="4" fill="#e03131"/><path d="M32 22 q1 -4 5 -5" stroke="#3f9e4d" stroke-width="2" fill="none"/>',
        suco:
            '<path d="M20 12 h24 l-3 38 a4 4 0 0 1 -4 4 h-10 a4 4 0 0 1 -4 -4 Z" fill="#fdba74" opacity="0.9"/>' +
            '<path d="M20 12 h24 l-1 6 h-22 Z" fill="#f97316"/>' +
            '<path d="M38 12 L46 4" stroke="#e03131" stroke-width="3" stroke-linecap="round"/>' +
            '<circle cx="26" cy="26" r="3" fill="#f97316"/><circle cx="36" cy="34" r="3" fill="#ea580c"/><circle cx="28" cy="42" r="2.5" fill="#f97316"/>',
        geleia:
            '<path d="M20 18 h24 l2 8 -3 26 a4 4 0 0 1 -4 4 h-14 a4 4 0 0 1 -4 -4 l-3 -26 Z" fill="#e03131"/>' +
            '<rect x="18" y="12" width="28" height="8" rx="3" fill="#f3c623"/>' +
            '<ellipse cx="32" cy="38" rx="10" ry="6" fill="#ff7b7b" opacity="0.8"/>' +
            '<circle cx="28" cy="30" r="2" fill="#7f1d1d"/><circle cx="36" cy="46" r="2" fill="#7f1d1d"/>',
        cera:
            '<g fill="#f3c623" stroke="#a8842a" stroke-width="1.5">' +
            '<polygon points="32,12 40,17 40,26 32,31 24,26 24,17"/>' +
            '<polygon points="32,31 40,36 40,45 32,50 24,45 24,36"/>' +
            '<polygon points="16,22 24,27 24,36 16,41 8,36 8,27"/>' +
            '<polygon points="48,22 56,27 56,36 48,41 40,36 40,27"/></g>',
        vela:
            '<rect x="24" y="22" width="16" height="32" rx="3" fill="#f8f8f4" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<path d="M32 22 q4 -6 0 -12 q-4 6 0 12" fill="#f97316"/>' +
            '<path d="M32 14 q2 -3 0 -6 q-2 3 0 6" fill="#facc15"/>' +
            '<path d="M32 22 V18" stroke="#8a5a2b" stroke-width="2"/>' +
            '<ellipse cx="32" cy="57" rx="14" ry="2.5" fill="rgba(0,0,0,0.2)"/>',
        mesa:
            '<rect x="10" y="22" width="44" height="6" rx="2" fill="#a06a35"/>' +
            '<rect x="14" y="28" width="4" height="26" fill="#8a5a2b"/><rect x="46" y="28" width="4" height="26" fill="#8a5a2b"/>' +
            '<rect x="14" y="46" width="36" height="3" fill="#c98d4e"/>' +
            '<circle cx="32" cy="18" r="3" fill="#e03131"/>',
        cadeira:
            '<rect x="20" y="10" width="6" height="28" fill="#a06a35"/>' +
            '<rect x="20" y="10" width="24" height="5" rx="2" fill="#c98d4e"/>' +
            '<rect x="20" y="32" width="28" height="6" rx="2" fill="#a06a35"/>' +
            '<rect x="22" y="38" width="4" height="16" fill="#8a5a2b"/><rect x="42" y="38" width="4" height="16" fill="#8a5a2b"/>' +
            '<rect x="22" y="46" width="24" height="3" fill="#c98d4e"/>',
        cerca:
            '<g fill="#a06a35"><rect x="12" y="16" width="6" height="32"/><rect x="29" y="16" width="6" height="32"/><rect x="46" y="16" width="6" height="32"/></g>' +
            '<g fill="#c98d4e"><rect x="8" y="24" width="48" height="5" rx="2"/><rect x="8" y="38" width="48" height="5" rx="2"/></g>' +
            '<polygon points="12,16 15,10 18,16"/><polygon points="29,16 32,10 35,16"/><polygon points="46,16 49,10 52,16"/>',
        /* ----- Ingredientes da vida real (15/12/2026) ----- */
        /* Cana-de-açúcar colhida: feixe de colmos cortados, amarrado. */
        cana:
            '<ellipse cx="32" cy="54" rx="18" ry="3.5" fill="rgba(0,0,0,0.22)"/>' +
            '<g stroke-linecap="round"><path d="M20 52 L28 16" stroke="#7cb342" stroke-width="5.5"/><path d="M30 53 L36 13" stroke="#8bc34a" stroke-width="6"/><path d="M40 52 L44 17" stroke="#7cb342" stroke-width="5.5"/></g>' +
            '<g stroke="#558b2f" stroke-width="1.7"><path d="M23 40 l5 1 M25.5 28 l5 1 M32.5 41 l5.5 1 M34 28 l5.5 1 M35.5 17 l5 1 M41.5 39 l5 1 M43 27 l5 1"/></g>' +
            '<ellipse cx="28" cy="15" rx="3" ry="2" fill="#eef3c8"/><ellipse cx="36" cy="12" rx="3.2" ry="2.1" fill="#f7f9d8"/><ellipse cx="44" cy="16" rx="3" ry="2" fill="#eef3c8"/>' +
            '<rect x="17" y="42" width="30" height="5" rx="2.5" fill="#c98a1b" transform="rotate(-4 32 44)"/>' +
            '<path d="M36 13 Q46 6 54 8 Q46 13 38 16" fill="#4ade80"/>',
        /* Açúcar: pote de vidro com açúcar branco e cubos ao lado. */
        acucar:
            '<ellipse cx="30" cy="55" rx="17" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M18 20 h24 l2 8 -2 22 a4 4 0 0 1 -4 4 H22 a4 4 0 0 1 -4 -4 l-2 -22 Z" fill="#eaf6ff" stroke="#b9d6ea" stroke-width="1.6"/>' +
            '<path d="M17.5 30 h25 l-1.5 20 a4 4 0 0 1 -4 4 H23 a4 4 0 0 1 -4 -4 Z" fill="#ffffff"/>' +
            '<rect x="16" y="13" width="28" height="8" rx="3" fill="#d4af37"/>' +
            '<rect x="16" y="13" width="28" height="3" rx="1.5" fill="#f3c623"/>' +
            '<path d="M22 38 q8 -4 16 0" stroke="#dbe7f0" stroke-width="2" fill="none"/>' +
            '<g fill="#ffffff" stroke="#c7cedb" stroke-width="1.3"><rect x="42" y="42" width="10" height="10" rx="1.5" transform="rotate(8 47 47)"/><rect x="38" y="50" width="9" height="9" rx="1.5" transform="rotate(-6 42 54)"/></g>',
        /* Sal: saleiro de vidro com tampa azul e montinho de sal. */
        sal:
            '<ellipse cx="32" cy="55" rx="16" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M23 24 h18 l3 26 a4 4 0 0 1 -4 4 H24 a4 4 0 0 1 -4 -4 Z" fill="#eaf6ff" stroke="#b9d6ea" stroke-width="1.6"/>' +
            '<path d="M21.5 36 h21 l1.5 14 a4 4 0 0 1 -4 4 H24 a4 4 0 0 1 -4 -4 Z" fill="#ffffff"/>' +
            '<path d="M23 24 h18 l1 6 H22 Z" fill="#2b7fb8"/>' +
            '<rect x="24" y="14" width="16" height="10" rx="3" fill="#9fb2c8"/>' +
            '<g fill="#5b6472"><circle cx="28" cy="19" r="1.3"/><circle cx="32" cy="17.5" r="1.3"/><circle cx="36" cy="19" r="1.3"/><circle cx="30" cy="21.5" r="1.2"/><circle cx="34" cy="21.5" r="1.2"/></g>' +
            '<polygon points="44,54 49,47 54,54" fill="#ffffff" stroke="#c7cedb" stroke-width="1.2"/>',
        /* Fermento: bloco bege de fermento fresco com bolhas subindo. */
        fermento:
            '<ellipse cx="32" cy="54" rx="19" ry="3.5" fill="rgba(0,0,0,0.22)"/>' +
            '<polygon points="16,34 40,26 50,34 50,50 16,50" fill="#e8d5a8"/>' +
            '<polygon points="40,26 50,34 50,50 40,50" fill="#d9be82"/>' +
            '<polygon points="16,34 40,26 50,34 26,42" fill="#f5e7c4"/>' +
            '<g fill="#c9a86a"><circle cx="26" cy="44" r="2"/><circle cx="35" cy="40" r="1.6"/><circle cx="30" cy="36" r="1.4"/><circle cx="44" cy="44" r="1.7"/></g>' +
            '<g fill="none" stroke="#7fd4ff" stroke-width="1.7"><circle cx="24" cy="22" r="3.4"/><circle cx="34" cy="15" r="4.4"/><circle cx="44" cy="21" r="2.8"/></g>' +
            '<g fill="#d8f1ff"><circle cx="22.8" cy="20.8" r="1"/><circle cx="32.4" cy="13.4" r="1.3"/><circle cx="43" cy="20" r="0.9"/></g>',

        /* ----- Economia da planilha/JSON (15/12/2026, §42.6): 18 sprites
           novos, desenhos próprios sem emoji, mesmo padrão dos demais. ----- */
        /* Peixe fresco: peixe inteiro prateado sobre gelo. */
        peixe_fresco:
            '<ellipse cx="32" cy="52" rx="22" ry="5" fill="#cfeafb"/>' +
            '<g fill="#eaf6ff" stroke="#a8dcf9" stroke-width="1.2"><polygon points="14,50 22,43 28,50"/><polygon points="26,52 34,44 41,52"/><polygon points="38,50 46,44 52,50"/></g>' +
            '<path d="M10 36 Q24 22 42 30 L54 20 Q52 32 54 44 L42 34 Q24 44 10 36 Z" fill="#b9c9d6"/>' +
            '<path d="M10 36 Q24 22 42 30 Q26 30 14 38 Q24 44 42 34 Q24 44 10 36 Z" fill="#8fa9bd"/>' +
            '<path d="M24 28 Q20 36 24 42 M32 27 Q28 35 32 41" stroke="#dbe7f0" stroke-width="2" fill="none" stroke-linecap="round"/>' +
            '<circle cx="17" cy="33" r="2.2" fill="#1a1a1a"/><circle cx="16.3" cy="32.3" r="0.8" fill="#fff"/>' +
            '<path d="M28 24 q5 -5 11 -3 q-4 4 -9 5" fill="#6e8aa0"/>',
        /* Filé de tilápia: filés rosados em tábua de madeira. */
        file_tilapia:
            '<ellipse cx="32" cy="54" rx="21" ry="3.5" fill="rgba(0,0,0,0.22)"/>' +
            '<rect x="10" y="38" width="44" height="13" rx="4" fill="#c98d4e"/>' +
            '<rect x="10" y="38" width="44" height="13" rx="4" fill="none" stroke="#8a5a2b" stroke-width="1.5"/>' +
            '<path d="M14 44 h36" stroke="#a06a35" stroke-width="1.5"/>' +
            '<path d="M15 36 Q18 24 34 23 Q48 24 49 32 Q48 40 33 40 Q17 40 15 36 Z" fill="#f4a9a0"/>' +
            '<path d="M20 33 Q30 27 44 30 M21 37 Q31 32 43 34" stroke="#fbd3cc" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
            '<path d="M18 28 Q26 20 38 21" stroke="#e0786a" stroke-width="2" fill="none" stroke-linecap="round"/>' +
            '<circle cx="50" cy="20" r="5" fill="#f3c623"/><path d="M50 15 v10 M45 20 h10" stroke="#d4a017" stroke-width="1.4"/>',
        /* Banha: pote de banha com tampa e colher. */
        banha:
            '<ellipse cx="30" cy="55" rx="17" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M16 24 h28 l2 8 -2 18 a5 5 0 0 1 -5 5 H21 a5 5 0 0 1 -5 -5 l-2 -18 Z" fill="#fdf6e3" stroke="#d8cdb8" stroke-width="1.6"/>' +
            '<path d="M15 33 h30 l-1.4 17 a5 5 0 0 1 -5 5 H21.4 a5 5 0 0 1 -5 -5 Z" fill="#f7ead0"/>' +
            '<rect x="14" y="16" width="32" height="9" rx="4" fill="#8a5a2b"/>' +
            '<rect x="14" y="16" width="32" height="3.5" rx="1.7" fill="#a06a35"/>' +
            '<circle cx="30" cy="13" r="3.4" fill="#d4af37"/>' +
            '<path d="M22 40 q8 -4 16 0" stroke="#e8d5a8" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<path d="M46 22 L54 44" stroke="#9fb2c8" stroke-width="3" stroke-linecap="round"/><ellipse cx="45" cy="19" rx="4" ry="5.4" fill="#c7cedb" transform="rotate(20 45 19)"/>',
        /* Fubá: saco amarelo de fubá de milho. */
        fuba:
            '<ellipse cx="32" cy="56" rx="16" ry="3" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M20 17 h24 l3 10 -4 25 a4 4 0 0 1 -4 4 H25 a4 4 0 0 1 -4 -4 l-4 -25 Z" fill="#f6c945"/>' +
            '<path d="M20 17 h24 l3 10 -4 25 a4 4 0 0 1 -4 4 H25 a4 4 0 0 1 -4 -4 l-4 -25 Z" fill="none" stroke="#d4a017" stroke-width="1.5"/>' +
            '<path d="M20 17 h24 l1 4.5 H19 Z" fill="#d4a017"/>' +
            '<ellipse cx="32" cy="38" rx="9" ry="11" fill="#fde68a" stroke="#d4a017" stroke-width="1.4"/>' +
            '<path d="M27 30 v16 M32 28 v20 M37 30 v16 M25 35 h14 M25 42 h14" stroke="#e8b45a" stroke-width="1.3"/>' +
            '<path d="M32 49 q-7 4 -11 -1 q7 -1 11 -5 q4 4 11 5 q-4 5 -11 1" fill="#3f9e4d"/>',
        /* Óleo vegetal: garrafa de óleo dourado com soja. */
        oleo_vegetal:
            '<ellipse cx="32" cy="56" rx="15" ry="3" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M27 10 h10 v8 q7 4 7 13 v19 a5 5 0 0 1 -5 5 H25 a5 5 0 0 1 -5 -5 V31 q0 -9 7 -13 Z" fill="#fdf3c4" stroke="#d4a017" stroke-width="1.6"/>' +
            '<path d="M20.6 33 h22.8 V50 a5 5 0 0 1 -5 5 H25.6 a5 5 0 0 1 -5 -5 Z" fill="#f3c623"/>' +
            '<rect x="25" y="5" width="14" height="7" rx="2" fill="#2f7a3d"/>' +
            '<rect x="23" y="38" width="18" height="11" rx="2" fill="#fdf6e3"/>' +
            '<ellipse cx="32" cy="43.5" rx="3" ry="4.4" fill="#d9c27a"/><path d="M32 40 v7" stroke="#a8842a" stroke-width="1.2"/>' +
            '<path d="M25 22 q-2 12 0 26" stroke="#fff7cc" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
        /* Manteiga: tablete de manteiga em prato. */
        manteiga:
            '<ellipse cx="32" cy="50" rx="23" ry="6" fill="#eaf6ff" stroke="#b9d6ea" stroke-width="1.5"/>' +
            '<ellipse cx="32" cy="48" rx="16" ry="4" fill="#d8f1ff"/>' +
            '<polygon points="18,42 42,42 48,34 24,34" fill="#fde68a"/>' +
            '<polygon points="18,42 42,42 42,32 18,32" fill="#f6c945"/>' +
            '<polygon points="42,42 48,34 48,24 42,32" fill="#e8b45a"/>' +
            '<polygon points="18,32 42,32 48,24 24,24" fill="#fef3c4"/>' +
            '<path d="M24 28 h16" stroke="#f6c945" stroke-width="2" stroke-linecap="round"/>' +
            '<path d="M14 20 q3 -5 8 -4 q-2 5 -8 4 M50 18 q-3 -5 -8 -4 q2 5 8 4" fill="#4ade80"/>',
        /* Doce de leite: pote de doce de leite com colher. */
        doce_leite:
            '<ellipse cx="30" cy="55" rx="17" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M16 22 h28 l2 9 -2 19 a5 5 0 0 1 -5 5 H21 a5 5 0 0 1 -5 -5 l-2 -19 Z" fill="#eaf6ff" stroke="#b9d6ea" stroke-width="1.6"/>' +
            '<path d="M15 31 h30 l-1.4 19 a5 5 0 0 1 -5 5 H21.4 a5 5 0 0 1 -5 -5 Z" fill="#b06a2c"/>' +
            '<path d="M18 36 q7 -5 12 0 q7 5 12 0" stroke="#d18a45" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
            '<rect x="14" y="14" width="32" height="9" rx="4" fill="#d4af37"/>' +
            '<rect x="14" y="14" width="32" height="3.5" rx="1.7" fill="#f3c623"/>' +
            '<path d="M47 18 L55 42" stroke="#9fb2c8" stroke-width="3" stroke-linecap="round"/><ellipse cx="46" cy="15" rx="4" ry="5.4" fill="#b06a2c" transform="rotate(18 46 15)"/>',
        /* Pão de mel: bolinho com cobertura de chocolate e favo. */
        pao_mel:
            '<ellipse cx="32" cy="53" rx="20" ry="4" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M14 34 h36 v12 a6 6 0 0 1 -6 6 H20 a6 6 0 0 1 -6 -6 Z" fill="#8a4b1d"/>' +
            '<ellipse cx="32" cy="34" rx="18" ry="7" fill="#5d3312"/>' +
            '<path d="M16 36 q3 7 6 1 q3 8 6 1 q3 7 6 1 q3 8 6 1 q3 6 6 -1" fill="#5d3312"/>' +
            '<g fill="#f3c623" stroke="#d4a017" stroke-width="1.2"><polygon points="32,17 37,20 37,26 32,29 27,26 27,20"/><polygon points="23,22 27.4,24.5 27.4,29.5 23,32 18.6,29.5 18.6,24.5"/><polygon points="41,22 45.4,24.5 45.4,29.5 41,32 36.6,29.5 36.6,24.5"/></g>' +
            '<path d="M32 29 q0 5 -2 7" stroke="#f3c623" stroke-width="2.6" fill="none" stroke-linecap="round"/>',
        /* Bolo de fubá: bolo amarelo com fatia cortada. */
        bolo_fuba:
            '<ellipse cx="32" cy="53" rx="23" ry="5" fill="#eaf6ff" stroke="#b9d6ea" stroke-width="1.5"/>' +
            '<path d="M12 30 a20 8 0 0 1 40 0 v14 a20 8 0 0 1 -40 0 Z" fill="#e8b45a"/>' +
            '<ellipse cx="32" cy="30" rx="20" ry="8" fill="#f6c945"/>' +
            '<ellipse cx="32" cy="30" rx="7" ry="3" fill="#e8b45a"/>' +
            '<path d="M32 30 L50 36 L32 44 Z" fill="#fde68a"/>' +
            '<path d="M32 30 L50 36 v8 L32 44 Z" fill="#fbd34d"/>' +
            '<g fill="#d4a017"><circle cx="22" cy="40" r="1.4"/><circle cx="28" cy="45" r="1.4"/><circle cx="40" cy="41" r="1.4"/></g>',
        /* Torta de frutas: torta com frutas vermelhas. */
        torta_frutas:
            '<ellipse cx="32" cy="52" rx="23" ry="5.5" fill="#c7cedb"/>' +
            '<path d="M11 32 a21 8 0 0 1 42 0 l-3 12 a18 7 0 0 1 -36 0 Z" fill="#c98a1b"/>' +
            '<ellipse cx="32" cy="32" rx="21" ry="8" fill="#e8b45a"/>' +
            '<path d="M14 31 q6 -5 12 0 q6 5 12 0 q6 -5 12 0" stroke="#a56f14" stroke-width="2.2" fill="none"/>' +
            '<g><circle cx="23" cy="27" r="4.4" fill="#e03131"/><circle cx="32" cy="24" r="4.8" fill="#c2255c"/><circle cx="41" cy="27" r="4.4" fill="#e03131"/><circle cx="27" cy="31" r="3.6" fill="#f08c3c"/><circle cx="37" cy="31" r="3.6" fill="#7048e8"/></g>' +
            '<g fill="#fff" opacity="0.75"><circle cx="21.5" cy="25.5" r="1.2"/><circle cx="30.5" cy="22.5" r="1.3"/><circle cx="39.5" cy="25.5" r="1.2"/></g>' +
            '<path d="M32 19 q2 -5 7 -5 q-1 5 -7 5" fill="#4ade80"/>',
        /* Prato feito: prato com ovo frito, cenoura e verduras. */
        prato_feito:
            '<ellipse cx="32" cy="40" rx="24" ry="14" fill="#fdf6e3" stroke="#d8cdb8" stroke-width="1.6"/>' +
            '<ellipse cx="32" cy="39" rx="18" ry="10" fill="#f7ead0"/>' +
            '<ellipse cx="25" cy="38" rx="9" ry="6" fill="#ffffff"/>' +
            '<circle cx="25" cy="37" r="3.6" fill="#f08c3c"/><circle cx="23.8" cy="35.8" r="1.1" fill="#fbd34d"/>' +
            '<polygon points="40,32 47,44 42,46 36,35" fill="#f08c3c"/>' +
            '<path d="M40 32 q-2 -6 -6 -7 M41 33 q1 -7 -2 -10" stroke="#3f9e4d" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
            '<g fill="#57b368"><ellipse cx="36" cy="45" rx="5" ry="3"/><ellipse cx="44" cy="40" rx="4.4" ry="2.8"/></g>' +
            '<g fill="#ffffff"><circle cx="17" cy="45" r="2.2"/><circle cx="22" cy="47" r="2.2"/><circle cx="27" cy="45" r="2.2"/></g>',
        /* Peixada de tilápia: panela de barro com peixe e vapor. */
        peixada:
            '<path d="M24 16 q-3 -5 0 -9 M34 16 q-3 -5 0 -9 M44 16 q-3 -5 0 -9" stroke="#a8dcf9" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="34" cy="52" rx="20" ry="3.6" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M13 28 h42 l-4 18 a7 7 0 0 1 -7 6 H24 a7 7 0 0 1 -7 -6 Z" fill="#8a4b1d"/>' +
            '<path d="M13 28 h42 l-1.6 8 H14.6 Z" fill="#a85f27"/>' +
            '<ellipse cx="34" cy="28" rx="21" ry="5" fill="#5d3312"/>' +
            '<ellipse cx="34" cy="27" rx="18" ry="4" fill="#d97706"/>' +
            '<path d="M22 27 Q30 20 40 25 L47 20 Q46 27 47 32 L40 28 Q30 32 22 27 Z" fill="#f4a9a0"/>' +
            '<circle cx="27" cy="25" r="1.6" fill="#1a1a1a"/>' +
            '<path d="M10 32 q-5 2 0 7 M58 32 q5 2 0 7" stroke="#5d3312" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<g fill="#e03131"><circle cx="24" cy="29" r="2"/><circle cx="44" cy="29" r="2"/></g><g fill="#57b368"><ellipse cx="34" cy="30" rx="3" ry="1.8"/></g>',
        /* Caixote de madeira: caixote de ripas pregadas. */
        caixote:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<polygon points="14,24 44,24 52,16 22,16" fill="#d9b380"/>' +
            '<polygon points="44,24 52,16 52,42 44,50" fill="#a06a35"/>' +
            '<rect x="14" y="24" width="30" height="26" fill="#c98d4e"/>' +
            '<path d="M14 32 h30 M14 41 h30" stroke="#8a5a2b" stroke-width="2.4"/>' +
            '<path d="M44 32 l8 -8 M44 41 l8 -8" stroke="#7a4a21" stroke-width="2.2"/>' +
            '<rect x="14" y="24" width="30" height="26" fill="none" stroke="#8a5a2b" stroke-width="1.8"/>' +
            '<g fill="#5b6472"><circle cx="18" cy="28" r="1.4"/><circle cx="40" cy="28" r="1.4"/><circle cx="18" cy="46" r="1.4"/><circle cx="40" cy="46" r="1.4"/></g>' +
            '<path d="M22 20 h22" stroke="#b98d4f" stroke-width="2"/>',
        /* Pregos: punhado de pregos de metal (cabeça chata + ponta). */
        pregos:
            '<ellipse cx="32" cy="54" rx="19" ry="3.4" fill="rgba(0,0,0,0.2)"/>' +
            '<g stroke="#8fa0b3" stroke-width="3.4" stroke-linecap="round"><path d="M18 20 L22 50"/><path d="M30 16 L31 52"/><path d="M42 20 L40 50"/><path d="M13 34 L30 52"/><path d="M51 34 L36 52"/></g>' +
            '<g fill="#c7cedb" stroke="#8fa0b3" stroke-width="1.2"><rect x="12" y="15" width="12" height="4.4" rx="2" transform="rotate(-8 18 17)"/><rect x="24" y="11" width="12.4" height="4.6" rx="2"/><rect x="36" y="15" width="12" height="4.4" rx="2" transform="rotate(8 42 17)"/><rect x="7" y="29" width="11" height="4.2" rx="2" transform="rotate(-30 12 31)"/><rect x="46" y="29" width="11" height="4.2" rx="2" transform="rotate(30 51 31)"/></g>' +
            '<g fill="#e8eef4"><circle cx="20" cy="36" r="1.3"/><circle cx="40" cy="34" r="1.3"/></g>',
        /* Aço: barras de aço empilhadas. */
        aco:
            '<ellipse cx="32" cy="54" rx="21" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g><polygon points="12,44 44,44 50,38 18,38" fill="#aebfd0"/><rect x="12" y="44" width="32" height="7" fill="#7d93a8"/><polygon points="44,44 50,38 50,45 44,51" fill="#5f768c"/></g>' +
            '<g><polygon points="14,35 46,35 52,29 20,29" fill="#c3d2e0"/><rect x="14" y="35" width="32" height="7" fill="#8fa9bd"/><polygon points="46,35 52,29 52,36 46,42" fill="#6e8aa0"/></g>' +
            '<g><polygon points="16,26 48,26 54,20 22,20" fill="#dbe7f0"/><rect x="16" y="26" width="32" height="7" fill="#a8bfd2"/><polygon points="48,26 54,20 54,27 48,33" fill="#7d93a8"/></g>' +
            '<path d="M20 23 h22 M18 32 h22" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.8"/>',
        /* Sabão natural: barras de sabão com espuma e folha. */
        sabao:
            '<ellipse cx="32" cy="53" rx="20" ry="3.6" fill="rgba(0,0,0,0.2)"/>' +
            '<rect x="13" y="36" width="34" height="13" rx="5" fill="#a7d7a0"/>' +
            '<rect x="13" y="36" width="34" height="13" rx="5" fill="none" stroke="#57b368" stroke-width="1.6"/>' +
            '<rect x="18" y="24" width="34" height="13" rx="5" fill="#c8ecd0"/>' +
            '<rect x="18" y="24" width="34" height="13" rx="5" fill="none" stroke="#57b368" stroke-width="1.6"/>' +
            '<path d="M35 33 q-6 -7 1 -11 q6 5 -1 11 M35 33 q7 -3 11 2 q-6 4 -11 -2" fill="#3f9e4d"/>' +
            '<g fill="#ffffff" stroke="#cfeafb" stroke-width="1.2"><circle cx="16" cy="22" r="4.4"/><circle cx="24" cy="16" r="3.4"/><circle cx="50" cy="20" r="4"/><circle cx="54" cy="30" r="3"/></g>' +
            '<g fill="#eaf6ff"><circle cx="14.6" cy="20.6" r="1.2"/><circle cx="48.6" cy="18.6" r="1.1"/></g>',
        /* Vidro: placas de vidro azuladas com brilho. */
        vidro:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<polygon points="20,14 46,20 46,50 20,44" fill="#a8dcf9" opacity="0.75"/>' +
            '<polygon points="20,14 46,20 46,50 20,44" fill="none" stroke="#2b7fb8" stroke-width="1.8"/>' +
            '<polygon points="13,20 37,26 37,53 13,47" fill="#cfeafb" opacity="0.8"/>' +
            '<polygon points="13,20 37,26 37,53 13,47" fill="none" stroke="#3d9bd4" stroke-width="1.8"/>' +
            '<path d="M18 24 L30 46 M25 26 L35 44" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity="0.9"/>' +
            '<path d="M50 12 l1.4 3.6 L55 17 l-3.6 1.4 L50 22 l-1.4 -3.6 L45 17 l3.6 -1.4 Z" fill="#f3c623"/>',
        /* Ferramentas: martelo e chave de fenda cruzados. */
        ferramentas:
            '<ellipse cx="32" cy="55" rx="18" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M22 22 L44 50" stroke="#a06a35" stroke-width="6" stroke-linecap="round"/>' +
            '<path d="M12 18 q10 -8 20 -2 l-3 9 q-9 -4 -15 2 q-4 -4 -2 -9" fill="#8fa0b3"/>' +
            '<path d="M12 18 q10 -8 20 -2 l-1.4 4.4 q-9 -5 -17 1 q-2.4 -1.6 -1.6 -3.4" fill="#c7cedb"/>' +
            '<path d="M44 14 L24 42" stroke="#c7cedb" stroke-width="4" stroke-linecap="round"/>' +
            '<path d="M24 42 l-4 7 l7 -3" fill="#8fa0b3"/>' +
            '<path d="M44 14 L52 24" stroke="#e03131" stroke-width="8" stroke-linecap="round"/>' +
            '<path d="M46 16 L51 22" stroke="#ff8787" stroke-width="2.4" stroke-linecap="round"/>',

        /* ----- ECONOMIA FASE 2 (15/12/2026, Fase B): 41 produtos ----- */
        /* Carnes do abate: peça em tábua, cor por espécie. */
        carne_frango: carneTabua('#f6c9b8', '#d98f73',
            '<path d="M24 28 q9 -4 18 1 M23 34 q10 -4 20 0" stroke="#fde3d7" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<circle cx="45" cy="24" r="3.4" fill="#fdf6e3"/><path d="M43 27 L38 33" stroke="#fdf6e3" stroke-width="3.4" stroke-linecap="round"/>'),
        carne_pato: carneTabua('#b84a3a', '#8e2f24',
            '<path d="M22 27 q11 -5 22 0 M21 34 q12 -5 24 0" stroke="#e08a76" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<path d="M18 30 q14 -8 29 -2" stroke="#f6c9b8" stroke-width="2" fill="none" stroke-linecap="round"/>'),
        carne_peru: carneTabua('#f2d7c4', '#d9a37e',
            '<path d="M21 26 q12 -6 24 0 M20 33 q13 -6 26 0" stroke="#fdf0e2" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
            '<circle cx="47" cy="23" r="3.6" fill="#fdf6e3"/><path d="M45 26 L40 32" stroke="#fdf6e3" stroke-width="3.6" stroke-linecap="round"/>'),
        carne_coelho: carneTabua('#f0b8c4', '#cf8296',
            '<path d="M26 23 v16 M38 22 v17" stroke="#fbd9e0" stroke-width="2.6" stroke-linecap="round"/>' +
            '<path d="M20 30 q13 -6 26 0" stroke="#fdeef1" stroke-width="2.2" fill="none" stroke-linecap="round"/>'),
        carne_suina: carneTabua('#f2a49b', '#cf6f63',
            '<circle cx="33" cy="31" r="5" fill="#fdf6e3"/><circle cx="33" cy="31" r="2.4" fill="#f6d9c9"/>' +
            '<path d="M19 26 q6 -4 12 -2 M36 38 q7 1 11 -3" stroke="#fbd0c9" stroke-width="2.4" fill="none" stroke-linecap="round"/>'),
        carne_cabra: carneTabua('#a83a30', '#7e2626',
            '<path d="M25 23 v15 M38 22 v16" stroke="#c65a4a" stroke-width="2.6" stroke-linecap="round"/>' +
            '<path d="M20 31 q13 -6 26 0" stroke="#e08a76" stroke-width="2.2" fill="none" stroke-linecap="round"/>'),
        carne_ovelha: carneTabua('#c44a3d', '#96302a',
            '<circle cx="27" cy="31" r="4.6" fill="#fdf6e3"/><path d="M30 28 L45 20" stroke="#fdf6e3" stroke-width="3.6" stroke-linecap="round"/>' +
            '<circle cx="47" cy="19" r="3.2" fill="#fdf6e3"/>' +
            '<path d="M19 36 q8 3 16 1" stroke="#e89a8a" stroke-width="2.4" fill="none" stroke-linecap="round"/>'),
        carne_bovina: carneTabua('#b03030', '#7e1f1f',
            '<path d="M21 27 q6 -4 11 0 q6 4 12 0 M20 34 q7 -4 12 0 q6 4 13 0" stroke="#f2b8b5" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="33" cy="30.5" rx="5.4" ry="3.6" fill="#f6d9c9"/>'),
        /* Subprodutos do abate. */
        penas:
            '<ellipse cx="32" cy="55" rx="17" ry="3" fill="rgba(0,0,0,0.18)"/>' +
            '<g><path d="M24 52 Q12 34 16 12 Q30 20 29 40 Q28 50 24 52" fill="#f2f4f8" stroke="#c7cedb" stroke-width="1.4"/><path d="M24 52 Q20 32 17 14" stroke="#d9b06a" stroke-width="1.8" fill="none"/></g>' +
            '<g><path d="M36 53 Q30 30 40 10 Q50 22 44 42 Q41 51 36 53" fill="#fdf6e3" stroke="#d8cdb8" stroke-width="1.4"/><path d="M36 53 Q38 30 40 12" stroke="#d9b06a" stroke-width="1.8" fill="none"/></g>' +
            '<path d="M30 54 Q26 40 30 24 Q38 34 35 48 Q33 53 30 54" fill="#e8eef4" stroke="#c7cedb" stroke-width="1.3"/>',
        ossos:
            '<ellipse cx="32" cy="54" rx="19" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<g transform="rotate(-24 32 34)"><rect x="16" y="30" width="32" height="8" rx="4" fill="#fdf6e3"/><circle cx="16" cy="30" r="5" fill="#fdf6e3"/><circle cx="16" cy="38" r="5" fill="#fdf6e3"/><circle cx="48" cy="30" r="5" fill="#fdf6e3"/><circle cx="48" cy="38" r="5" fill="#fdf6e3"/><path d="M22 34 h20" stroke="#e8dcc2" stroke-width="2"/></g>' +
            '<g transform="rotate(22 32 40)"><rect x="18" y="37" width="28" height="7" rx="3.5" fill="#f7ead0"/><circle cx="18" cy="37" r="4.4" fill="#f7ead0"/><circle cx="18" cy="44" r="4.4" fill="#f7ead0"/><circle cx="46" cy="37" r="4.4" fill="#f7ead0"/><circle cx="46" cy="44" r="4.4" fill="#f7ead0"/></g>',
        couro:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M18 14 q4 6 10 4 q4 -3 8 0 q6 2 10 -4 l2 12 q5 3 4 9 l-6 4 q2 8 -4 13 q-5 4 -10 1 q-5 3 -10 -1 q-6 -5 -4 -13 l-6 -4 q-1 -6 4 -9 Z" fill="#a06a35"/>' +
            '<path d="M18 14 q4 6 10 4 q4 -3 8 0 q6 2 10 -4 l2 12 q5 3 4 9 l-6 4 q2 8 -4 13 q-5 4 -10 1 q-5 3 -10 -1 q-6 -5 -4 -13 l-6 -4 q-1 -6 4 -9 Z" fill="none" stroke="#7a4a21" stroke-width="1.7"/>' +
            '<path d="M24 24 q8 -4 16 0 M23 36 q9 5 18 0" stroke="#c98d4e" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
        couro_macio:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M19 15 q3 5 9 3 q4 -3 8 0 q6 2 9 -3 l2 11 q5 3 4 8 l-6 4 q2 7 -4 12 q-4 4 -9 1 q-5 3 -9 -1 q-6 -5 -4 -12 l-6 -4 q-1 -5 4 -8 Z" fill="#e3c39a"/>' +
            '<path d="M19 15 q3 5 9 3 q4 -3 8 0 q6 2 9 -3 l2 11 q5 3 4 8 l-6 4 q2 7 -4 12 q-4 4 -9 1 q-5 3 -9 -1 q-6 -5 -4 -12 l-6 -4 q-1 -5 4 -8 Z" fill="none" stroke="#b98d4f" stroke-width="1.7"/>' +
            '<path d="M23 25 q9 -5 18 0 M22 37 q10 5 20 0" stroke="#fdf6e3" stroke-width="2" fill="none" stroke-linecap="round" stroke-dasharray="3.4 3"/>',
        /* Pratos e embutidos. */
        frango_assado: pratoServido('#fdf6e3',
            '<ellipse cx="32" cy="38" rx="15" ry="10" fill="#c96a2c"/>' +
            '<ellipse cx="32" cy="35" rx="13" ry="8.6" fill="#e08a3c"/>' +
            '<path d="M21 33 q11 -6 22 0" stroke="#f2b25c" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
            '<circle cx="15" cy="30" r="3.6" fill="#fdf6e3"/><path d="M17 32 L22 36" stroke="#fdf6e3" stroke-width="3.2" stroke-linecap="round"/>' +
            '<circle cx="49" cy="30" r="3.6" fill="#fdf6e3"/><path d="M47 32 L42 36" stroke="#fdf6e3" stroke-width="3.2" stroke-linecap="round"/>' +
            '<g fill="#57b368"><ellipse cx="20" cy="46" rx="4.6" ry="2.6"/><ellipse cx="44" cy="46" rx="4.6" ry="2.6"/></g>'),
        assado_nobre: pratoServido('#e8eef4',
            '<ellipse cx="32" cy="39" rx="16" ry="10.4" fill="#8a4b1d"/>' +
            '<ellipse cx="32" cy="36" rx="14" ry="8.8" fill="#a85f27"/>' +
            '<path d="M22 33 q10 -5 20 0 M21 39 q11 -5 22 0" stroke="#d18a45" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<path d="M32 27 q-2 -7 3 -11 M32 27 q3 -6 9 -7" stroke="#3f9e4d" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<g fill="#e03131"><circle cx="18" cy="45" r="2.8"/><circle cx="46" cy="45" r="2.8"/></g>' +
            '<path d="M12 20 l1.2 3 L16 24 l-2.8 1.2 L12 28 l-1.2 -2.8 L8 24 l2.8 -1 Z" fill="#f3c623"/>'),
        jantar_gourmet:
            '<ellipse cx="32" cy="52" rx="24" ry="5" fill="#c7cedb"/>' +
            '<ellipse cx="32" cy="50" rx="24" ry="5" fill="#e8eef4"/>' +
            '<path d="M11 50 a21 21 0 0 1 42 0 Z" fill="#d4af37"/>' +
            '<path d="M32 29 a21 21 0 0 1 21 21 H32 Z" fill="#a8842a"/>' +
            '<path d="M17 44 a17 17 0 0 1 8 -12" stroke="#fde68a" stroke-width="3" fill="none" stroke-linecap="round"/>' +
            '<circle cx="32" cy="26" r="4" fill="#f3c623" stroke="#a8842a" stroke-width="1.6"/>' +
            '<path d="M50 12 l1.6 4.2 L56 18 l-4.4 1.8 L50 24 l-1.6 -4.2 L44 18 l4.4 -1.8 Z M13 16 l1.2 3.2 L17.5 20.5 l-3.3 1.3 L13 25 l-1.2 -3.2 L8.5 20.5 l3.3 -1.3 Z" fill="#f3c623"/>',
        linguica:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M18 12 q14 8 28 0" stroke="#8a5a2b" stroke-width="2.4" fill="none"/>' +
            '<g><path d="M20 14 q-4 14 3 24 q2 4 6 2 q3 -2 1 -7 q-5 -10 -3 -18 q0 -4 -4 -4 q-2 0 -3 3" fill="#b84a3a"/><path d="M23 18 q-2 10 2 18" stroke="#e08a76" stroke-width="2.2" fill="none" stroke-linecap="round"/></g>' +
            '<g><path d="M34 16 q-3 15 4 26 q2 4 6 2 q3 -2 1 -7 q-5 -11 -4 -20 q0 -4 -4 -4 q-2 0 -3 3" fill="#a83a30"/><path d="M37 20 q-1 11 3 19" stroke="#d97a68" stroke-width="2.2" fill="none" stroke-linecap="round"/></g>' +
            '<path d="M25 13 l1 4 M39 15 l1 4" stroke="#d9b380" stroke-width="2.2" stroke-linecap="round"/>',
        carne_seca:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M12 14 h40" stroke="#8a5a2b" stroke-width="3" stroke-linecap="round"/>' +
            '<g fill="#8e3b2e" stroke="#6e2318" stroke-width="1.4"><path d="M16 14 h8 v26 q-4 4 -8 0 Z"/><path d="M28 14 h8 v30 q-4 4 -8 0 Z"/><path d="M40 14 h8 v24 q-4 4 -8 0 Z"/></g>' +
            '<path d="M19 20 v14 M32 20 v17 M44 20 v12" stroke="#c65a4a" stroke-width="2.2" stroke-linecap="round"/>' +
            '<g fill="#ffffff"><circle cx="22" cy="26" r="1.3"/><circle cx="34" cy="30" r="1.3"/><circle cx="45" cy="24" r="1.3"/></g>' +
            '<circle cx="52" cy="10" r="5" fill="#f3c623"/>',
        caldo_ossos:
            '<path d="M24 15 q-3 -5 0 -9 M34 15 q-3 -5 0 -9 M44 15 q-3 -5 0 -9" stroke="#a8dcf9" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="32" cy="54" rx="20" ry="3.6" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M11 28 h42 l-4 17 a8 8 0 0 1 -8 7 H23 a8 8 0 0 1 -8 -7 Z" fill="#2f5d3a"/>' +
            '<ellipse cx="32" cy="28" rx="21" ry="5" fill="#234a2d"/>' +
            '<ellipse cx="32" cy="27" rx="18" ry="4.2" fill="#e8b45a"/>' +
            '<g transform="rotate(-18 32 26)"><rect x="22" y="23" width="20" height="5.6" rx="2.8" fill="#fdf6e3"/><circle cx="22" cy="23" r="3.6" fill="#fdf6e3"/><circle cx="22" cy="28.6" r="3.6" fill="#fdf6e3"/><circle cx="42" cy="23" r="3.6" fill="#fdf6e3"/><circle cx="42" cy="28.6" r="3.6" fill="#fdf6e3"/></g>' +
            '<g fill="#57b368"><ellipse cx="22" cy="29" rx="3" ry="1.7"/><ellipse cx="44" cy="28" rx="3" ry="1.7"/></g>' +
            '<path d="M20 42 q12 5 24 0" stroke="#d4af37" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
        calcados_couro:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g><path d="M16 12 h11 v22 l12 6 q4 2 3 7 l-1 4 H16 Z" fill="#8a4b1d"/><path d="M16 12 h11 v6 H16 Z" fill="#6e3a15"/><rect x="14" y="50" width="28" height="4.4" rx="2" fill="#5d3312"/><path d="M19 24 h5 M19 30 h5" stroke="#d9b380" stroke-width="2" stroke-linecap="round"/></g>' +
            '<g><path d="M34 8 h11 v20 l10 6 q4 2 3 7 l-1 4 H34 Z" fill="#a85f27"/><path d="M34 8 h11 v6 H34 Z" fill="#7e451c"/><rect x="32" y="44" width="27" height="4.4" rx="2" fill="#5d3312"/><path d="M37 20 h5 M37 26 h5" stroke="#f2d8a7" stroke-width="2" stroke-linecap="round"/></g>',
        almofada_penas:
            '<ellipse cx="32" cy="54" rx="20" ry="3.4" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M14 22 q18 -8 36 0 q6 14 0 28 q-18 8 -36 0 q-6 -14 0 -28" fill="#7fb6d9"/>' +
            '<path d="M14 22 q18 -8 36 0 q6 14 0 28 q-18 8 -36 0 q-6 -14 0 -28" fill="none" stroke="#2b7fb8" stroke-width="1.8"/>' +
            '<path d="M19 26 q13 -6 26 0 q4 10 0 20 q-13 6 -26 0 q-4 -10 0 -20" fill="none" stroke="#cfeafb" stroke-width="2" stroke-dasharray="4 3.4"/>' +
            '<g><path d="M38 44 Q30 30 36 16 Q46 24 43 37 Q41 43 38 44" fill="#fdf6e3" stroke="#d8cdb8" stroke-width="1.3"/><path d="M38 44 Q38 29 36 18" stroke="#d9b06a" stroke-width="1.7" fill="none"/></g>',
        /* Resíduos, reciclados, adubo e biogás. */
        residuo_organico:
            '<ellipse cx="32" cy="56" rx="17" ry="3" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M20 24 h24 l-2.4 28 a4 4 0 0 1 -4 3.6 H26.4 a4 4 0 0 1 -4 -3.6 Z" fill="#3f9e4d"/>' +
            '<path d="M20 24 h24 l-.8 8 H20.8 Z" fill="#2f7a3d"/>' +
            '<rect x="17" y="18" width="30" height="7" rx="3" fill="#256b34"/>' +
            '<circle cx="27" cy="15" r="5.4" fill="#e03131"/><path d="M27 10 q1 -4 5 -5" stroke="#5d3617" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M28 9 q4 -4 8 -2 q-2 4 -8 2" fill="#57b368"/>' +
            '<path d="M32 46 q-7 -8 0 -16 q7 8 0 16 M32 46 v-14" fill="#c8ecd0" stroke="#eaf6ee" stroke-width="1.2"/>' +
            '<path d="M40 14 q5 3 4 9 q-6 -1 -7 -6" fill="#f2b25c"/>',
        residuo_reciclavel:
            '<ellipse cx="32" cy="56" rx="17" ry="3" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M20 26 h24 l-2.4 26 a4 4 0 0 1 -4 3.6 H26.4 a4 4 0 0 1 -4 -3.6 Z" fill="#2b7fb8"/>' +
            '<path d="M20 26 h24 l-.8 8 H20.8 Z" fill="#1d4e89"/>' +
            '<rect x="17" y="20" width="30" height="7" rx="3" fill="#14608a"/>' +
            '<path d="M24 20 l1 -9 h5 l1 9" fill="#a8dcf9" stroke="#3d9bd4" stroke-width="1.4"/><rect x="24.6" y="7" width="4.8" height="4" fill="#e03131"/>' +
            '<rect x="36" y="10" width="9" height="12" rx="2" fill="#c7cedb" stroke="#8a94a6" stroke-width="1.3"/><path d="M36 14 h9 M36 18 h9" stroke="#8a94a6" stroke-width="1.4"/>' +
            '<g fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M26 38 l6 -5 6 5"/><path d="M32 33 v11"/><path d="M42 44 l-2 6 -6 -2"/><path d="M28 48 l-2 -6 6 -2"/></g>',
        adubo_organico: sacoProduto('#6b4a2b', '#3f9e4d',
            '<path d="M32 50 v-9 M32 44 q-6 1 -8 -5 q6 -1 8 5 M32 42 q6 1 8 -5 q-6 -1 -8 5" stroke="#a7d7a0" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
            '<ellipse cx="32" cy="52" rx="7" ry="2.4" fill="#4a2c14"/>'),
        biogas:
            '<ellipse cx="30" cy="55" rx="18" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M18 20 a12 9 0 0 1 24 0 v26 a6 6 0 0 1 -6 6 H24 a6 6 0 0 1 -6 -6 Z" fill="#57b368"/>' +
            '<path d="M30 11 a12 9 0 0 1 12 9 v26 a6 6 0 0 1 -6 6 h-6 Z" fill="#3f9e4d"/>' +
            '<rect x="25" y="6" width="10" height="7" rx="2" fill="#5b6472"/>' +
            '<path d="M42 9 h8 v10" stroke="#8a94a6" stroke-width="3.4" fill="none" stroke-linecap="round"/>' +
            '<path d="M30 44 q-8 -7 -3 -15 q2 4 5 4 q-1 -7 4 -11 q0 6 4 9 q4 5 1 10 q-3 6 -11 3" fill="#f3c623"/>' +
            '<path d="M30 42 q-4 -4 -1 -9 q3 3 5 2 q0 -4 3 -6 q1 5 2 8 q1 5 -4 6 q-3 1 -5 -1" fill="#f08c3c"/>',
        plastico_reciclado:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M24 8 h7 v7 q6 3 6 10 l-2 24 a5 5 0 0 1 -5 4 h-6 a5 5 0 0 1 -5 -4 l-1 -24 q0 -7 6 -10 Z" fill="#cfeafb" stroke="#3d9bd4" stroke-width="1.7"/>' +
            '<rect x="23" y="4" width="9" height="5.4" rx="1.6" fill="#2b7fb8"/>' +
            '<path d="M19 30 h17 M19.6 40 h15.8" stroke="#7fd4ff" stroke-width="2.4"/>' +
            '<g fill="none" stroke="#22c55e" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M42 30 l7 -6 7 6"/><path d="M49 24 v13"/><path d="M58 40 l-2.4 7.6 -7.6 -2.4"/><path d="M40 48 l-2.4 -7.6 7.6 -2.4"/></g>' +
            '<circle cx="49" cy="40" r="2.6" fill="#22c55e"/>',
        papel_reciclado:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<g transform="rotate(-7 32 34)"><rect x="16" y="14" width="30" height="38" rx="2" fill="#e8dfce" stroke="#c9b896" stroke-width="1.4"/></g>' +
            '<g transform="rotate(5 34 34)"><rect x="19" y="12" width="30" height="38" rx="2" fill="#fdf6e3" stroke="#d8cdb8" stroke-width="1.4"/><path d="M25 22 h18 M25 29 h18 M25 36 h12" stroke="#b9c9d6" stroke-width="2.4" stroke-linecap="round"/></g>' +
            '<g fill="none" stroke="#22c55e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M38 45 l5 -4.4 5 4.4"/><path d="M43 40.6 v8"/><path d="M50 50 l-1.8 5.4 -5.4 -1.8"/></g>',
        sucata_metal:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g fill="#8fa0b3"><circle cx="24" cy="38" r="11"/><g><rect x="21" y="23" width="6" height="7" rx="1.6"/><rect x="21" y="46" width="6" height="7" rx="1.6"/><rect x="9" y="35" width="7" height="6" rx="1.6"/><rect x="32" y="35" width="7" height="6" rx="1.6"/></g></g>' +
            '<circle cx="24" cy="38" r="4.6" fill="#e8eef4"/>' +
            '<path d="M38 18 l14 26 M52 18 L40 40" stroke="#b06a2c" stroke-width="5" stroke-linecap="round"/>' +
            '<path d="M34 50 h20 l-3 -8 H38 Z" fill="#6e8aa0"/>' +
            '<circle cx="46" cy="30" r="2" fill="#d18a45"/><circle cx="18" cy="30" r="1.7" fill="#c7cedb"/>',
        vidro_reciclado:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M14 30 h36 l-3.4 20 a5 5 0 0 1 -5 4 H22.4 a5 5 0 0 1 -5 -4 Z" fill="#2f7a3d"/>' +
            '<path d="M14 30 h36 l-1 7 H15 Z" fill="#256b34"/>' +
            '<g stroke="#a8dcf9" stroke-width="1.3"><polygon points="18,30 24,16 29,30" fill="#bfe8d8"/><polygon points="27,30 34,12 40,30" fill="#8fd0b8"/><polygon points="38,30 44,18 48,30" fill="#cfeafb"/></g>' +
            '<path d="M24 40 l4 6 M36 39 l-3 7 M44 41 l3 5" stroke="#a7d7a0" stroke-width="2.2" stroke-linecap="round"/>' +
            '<path d="M52 8 l1.2 3.2 L56.5 12.5 l-3.3 1.3 L52 17 l-1.2 -3.2 L47.5 12.5 l3.3 -1.3 Z" fill="#f3c623"/>',
        biocombustivel:
            '<ellipse cx="32" cy="55" rx="18" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M18 16 h22 l8 10 v22 a5 5 0 0 1 -5 5 H21 a5 5 0 0 1 -5 -5 V21 a5 5 0 0 1 2 -5" fill="#3f9e4d"/>' +
            '<path d="M40 16 l8 10 h-8 Z" fill="#2f7a3d"/>' +
            '<rect x="15" y="9" width="11" height="8" rx="2.4" fill="#256b34"/>' +
            '<path d="M22 26 h16 M22 46 h16 M22 26 l16 20 M38 26 L22 46" stroke="#256b34" stroke-width="2.6"/>' +
            '<path d="M30 43 q-7 -7 0 -14 q7 7 0 14 M30 43 v-11" fill="#c8ecd0"/>',
        papel_livros:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g><rect x="13" y="42" width="38" height="10" rx="2" fill="#2b7fb8"/><rect x="13" y="42" width="7" height="10" fill="#1d4e89"/><path d="M24 47 h20" stroke="#a8dcf9" stroke-width="2.2" stroke-linecap="round"/></g>' +
            '<g><rect x="16" y="31" width="34" height="10" rx="2" fill="#b03a2e"/><rect x="16" y="31" width="7" height="10" fill="#8e2f24"/><path d="M27 36 h17" stroke="#f2b8b5" stroke-width="2.2" stroke-linecap="round"/></g>' +
            '<g><rect x="19" y="20" width="30" height="10" rx="2" fill="#3f9e4d"/><rect x="19" y="20" width="6.4" height="10" fill="#2f7a3d"/><path d="M29 25 h14" stroke="#c8ecd0" stroke-width="2.2" stroke-linecap="round"/></g>' +
            '<path d="M44 12 q4 -4 9 -3 q-1 5 -6 6" fill="#57b368"/>',
        /* Mineração em camadas e dependentes. */
        brita_areia:
            '<ellipse cx="32" cy="54" rx="21" ry="3.6" fill="rgba(0,0,0,0.2)"/>' +
            '<polygon points="10,52 26,30 42,52" fill="#8a94a6"/>' +
            '<g fill="#aab4c4" stroke="#6b7686" stroke-width="1.1"><polygon points="17,44 22,36 27,44"/><polygon points="25,48 30,40 35,48"/><polygon points="21,36 25,30 29,36"/></g>' +
            '<polygon points="34,52 46,36 56,52" fill="#e8c98a"/>' +
            '<path d="M40 46 q5 -3 10 0" stroke="#d9b06a" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
            '<g fill="#5b6472"><circle cx="15" cy="50" r="1.8"/><circle cx="38" cy="50" r="1.8"/></g>',
        argila:
            '<ellipse cx="32" cy="54" rx="20" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M20 22 h24 l3 24 a6 6 0 0 1 -6 6 H23 a6 6 0 0 1 -6 -6 Z" fill="#b85c38"/>' +
            '<ellipse cx="32" cy="22" rx="12" ry="4.6" fill="#8a3b2e"/>' +
            '<ellipse cx="32" cy="21.4" rx="9" ry="3.2" fill="#5d2a1e"/>' +
            '<path d="M19 34 q13 6 26 0 M20 43 q12 5 24 0" stroke="#d98a5f" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
            '<circle cx="48" cy="48" r="5.4" fill="#c96a45"/><path d="M45 46 q3 -3 6 0" stroke="#e09a72" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
        calcario:
            '<ellipse cx="32" cy="54" rx="20" ry="3.4" fill="rgba(0,0,0,0.2)"/>' +
            '<g stroke="#c9c2b2" stroke-width="1.5"><polygon points="12,50 20,30 34,34 36,50" fill="#f2ead8"/><polygon points="30,50 40,26 52,38 50,50" fill="#e8dfce"/><polygon points="22,34 32,18 42,30 34,38" fill="#fdf6e3"/></g>' +
            '<path d="M24 40 l6 -8 M40 42 l4 -8" stroke="#d8cdb8" stroke-width="2.2" stroke-linecap="round"/>' +
            '<g fill="#ffffff"><circle cx="28" cy="28" r="1.6"/><circle cx="44" cy="36" r="1.4"/></g>',
        quartzo:
            '<ellipse cx="32" cy="55" rx="18" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<polygon points="14,52 26,42 40,44 48,52" fill="#8a94a6"/>' +
            '<g stroke="#a8dcf9" stroke-width="1.5"><polygon points="24,46 28,16 34,10 37,46" fill="#eaf6ff"/><polygon points="35,46 42,22 47,28 45,46" fill="#cfeafb"/><polygon points="15,46 19,28 24,32 24,46" fill="#d8f1ff"/></g>' +
            '<path d="M30 16 v26 M42 26 v16" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>' +
            '<path d="M50 10 l1.4 3.8 L55.5 15.5 l-4.1 1.7 L50 21 l-1.4 -3.8 L44.5 15.5 l4.1 -1.7 Z" fill="#f3c623"/>',
        marmore:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.2)"/>' +
            '<polygon points="16,18 48,12 48,48 16,54" fill="#f7f5f0"/>' +
            '<polygon points="16,18 48,12 48,48 16,54" fill="none" stroke="#c9c2b2" stroke-width="1.8"/>' +
            '<polygon points="48,12 54,17 54,50 48,48" fill="#d9d4c8"/>' +
            '<path d="M20 24 q10 6 6 14 q-3 7 6 10 M34 18 q-4 10 4 16 q6 5 2 12 M24 44 q8 -4 16 0" stroke="#aab4c4" stroke-width="2" fill="none" stroke-linecap="round"/>' +
            '<path d="M42 20 q-6 8 0 14" stroke="#d4af37" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
        cobre: lingotes('#c96a3a', '#e89a68', '#9c4a24'),
        aluminio: lingotes('#b9c9d6', '#e8eef4', '#8fa0b3'),
        metal_nobre:
            '<ellipse cx="32" cy="55" rx="21" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g><polygon points="10,46 38,46 44,39 16,39" fill="#f6d365"/><rect x="10" y="46" width="28" height="7" fill="#d4af37"/><polygon points="38,46 44,39 44,46 38,53" fill="#a8842a"/></g>' +
            '<g><polygon points="26,34 52,34 57,27 31,27" fill="#e8eef4"/><rect x="26" y="34" width="26" height="7" fill="#b9c9d6"/><polygon points="52,34 57,27 57,34 52,41" fill="#8fa0b3"/></g>' +
            '<g><polygon points="16,22 42,22 47,15 21,15" fill="#fde68a"/><rect x="16" y="22" width="26" height="7" fill="#e8b45a"/><polygon points="42,22 47,15 47,22 42,29" fill="#c98a1b"/></g>' +
            '<path d="M22 18.5 h15 M16 42.5 h15" stroke="#fff7cc" stroke-width="2" stroke-linecap="round"/>' +
            '<path d="M52 8 l1.2 3.2 L56.5 12.5 l-3.3 1.3 L52 17 l-1.2 -3.2 L47.5 12.5 l3.3 -1.3 Z" fill="#f3c623"/>',
        cimento: sacoProduto('#c9c2b2', '#8a94a6',
            '<g fill="#b85c38" stroke="#8a3b2e" stroke-width="1.1"><rect x="23" y="40" width="8" height="5"/><rect x="32" y="40" width="8" height="5"/><rect x="27.5" y="46" width="8" height="5"/></g>'),
        blocos_concreto:
            '<ellipse cx="32" cy="55" rx="21" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g><rect x="10" y="38" width="26" height="14" fill="#aab4c4"/><rect x="10" y="38" width="26" height="14" fill="none" stroke="#6b7686" stroke-width="1.6"/><rect x="15" y="42" width="6" height="6" fill="#5b6472"/><rect x="25" y="42" width="6" height="6" fill="#5b6472"/></g>' +
            '<g><rect x="30" y="38" width="26" height="14" fill="#9aa6b8"/><rect x="30" y="38" width="26" height="14" fill="none" stroke="#6b7686" stroke-width="1.6"/><rect x="35" y="42" width="6" height="6" fill="#4a5260"/><rect x="45" y="42" width="6" height="6" fill="#4a5260"/></g>' +
            '<g><rect x="20" y="22" width="26" height="14" fill="#c2cbd8"/><rect x="20" y="22" width="26" height="14" fill="none" stroke="#6b7686" stroke-width="1.6"/><rect x="25" y="26" width="6" height="6" fill="#6b7686"/><rect x="35" y="26" width="6" height="6" fill="#6b7686"/></g>',
        componentes:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.2)"/>' +
            '<polygon points="8,30 34,24 38,44 12,50" fill="#1d4e89"/>' +
            '<polygon points="8,30 34,24 38,44 12,50" fill="none" stroke="#d4af37" stroke-width="1.8"/>' +
            '<path d="M16 29 l3 19 M25 27 l3 19 M10 38 l26 -5 M11 44 l26 -5" stroke="#3d9bd4" stroke-width="1.7"/>' +
            '<rect x="44" y="30" width="3.4" height="22" fill="#c7cedb"/>' +
            '<circle cx="45.7" cy="28" r="3" fill="#e8eef4" stroke="#8a94a6" stroke-width="1.2"/>' +
            '<g stroke="#e8eef4" stroke-width="3" stroke-linecap="round"><line x1="45.7" y1="28" x2="45.7" y2="12"/><line x1="45.7" y1="28" x2="58" y2="36"/><line x1="45.7" y1="28" x2="34" y2="36"/></g>' +
            '<circle cx="14" cy="12" r="5" fill="#f3c623"/><g stroke="#f3c623" stroke-width="2" stroke-linecap="round"><line x1="14" y1="3" x2="14" y2="5.4"/><line x1="5" y1="12" x2="7.4" y2="12"/><line x1="20.6" y1="12" x2="23" y2="12"/></g>',

        /* §78: barril de petróleo, galões de gasolina/diesel, asfalto,
           plástico virgem, carvão, minério de ferro, ferro e ouro. */
        petroleo_bruto:
            '<ellipse cx="32" cy="55" rx="19" ry="3.4" fill="rgba(0,0,0,0.25)"/>' +
            '<rect x="17" y="14" width="30" height="40" rx="5" fill="#2f333b"/>' +
            '<path d="M17 24 h30 M17 44 h30" stroke="#5b6472" stroke-width="3.4"/>' +
            '<ellipse cx="32" cy="14" rx="15" ry="4" fill="#3b4048"/>' +
            '<path d="M32 27 q6 8 6 12 a6 6 0 1 1 -12 0 q0 -4 6 -12" fill="#171310" stroke="#e6bd58" stroke-width="1.6"/>',
        gasolina:
            '<ellipse cx="32" cy="55" rx="18" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M20 18 h18 l6 8 v24 a4 4 0 0 1 -4 4 H20 a4 4 0 0 1 -4 -4 V22 a4 4 0 0 1 4 -4 Z" fill="#b91c1c"/>' +
            '<rect x="24" y="10" width="10" height="8" rx="2" fill="#7f1d1d"/>' +
            '<path d="M22 30 h14 M22 42 h14 M29 24 v24" stroke="#7f1d1d" stroke-width="3" stroke-linecap="round"/>' +
            '<path d="M29 33 q4 5 4 8 a4 4 0 1 1 -8 0 q0 -3 4 -8" fill="#fde68a"/>',
        diesel:
            '<ellipse cx="32" cy="55" rx="18" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<path d="M20 18 h18 l6 8 v24 a4 4 0 0 1 -4 4 H20 a4 4 0 0 1 -4 -4 V22 a4 4 0 0 1 4 -4 Z" fill="#315c3b"/>' +
            '<rect x="24" y="10" width="10" height="8" rx="2" fill="#1f3d27"/>' +
            '<path d="M22 30 h14 M22 42 h14 M29 24 v24" stroke="#1f3d27" stroke-width="3" stroke-linecap="round"/>' +
            '<path d="M29 33 q4 5 4 8 a4 4 0 1 1 -8 0 q0 -3 4 -8" fill="#d8f1ff"/>',
        asfalto:
            '<ellipse cx="32" cy="55" rx="21" ry="3.4" fill="rgba(0,0,0,0.25)"/>' +
            '<polygon points="8,44 32,32 56,44 32,56" fill="#2f333b"/>' +
            '<polygon points="8,44 32,32 56,44 56,50 32,62 8,50" fill="#3b4048"/>' +
            '<path d="M18 44 l7 -3.5 M32 47 l7 -3.5" stroke="#f5f5f5" stroke-width="2.6" stroke-dasharray="5 4" stroke-linecap="round"/>',
        plastico_virgem:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.2)"/>' +
            '<g fill="#e8eef4" stroke="#aab4c4" stroke-width="1.4"><circle cx="22" cy="44" r="6"/><circle cx="34" cy="48" r="6.5"/><circle cx="45" cy="43" r="5.6"/><circle cx="28" cy="35" r="6"/><circle cx="41" cy="33" r="5.4"/><circle cx="33" cy="25" r="5"/></g>' +
            '<g fill="#ffffff"><circle cx="20" cy="42" r="1.8"/><circle cx="32" cy="46" r="1.8"/><circle cx="26" cy="33" r="1.8"/></g>',
        carvao:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.25)"/>' +
            '<g fill="#171310" stroke="#3b4048" stroke-width="1.6"><polygon points="10,50 18,34 32,38 34,50"/><polygon points="30,50 40,28 54,40 52,50"/><polygon points="20,36 32,20 44,32 36,40"/></g>' +
            '<path d="M24 36 l6 -8 M42 36 l4 -6" stroke="#5b6472" stroke-width="2.4" stroke-linecap="round"/>',
        minerio_ferro:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g stroke="#8a4a2b" stroke-width="1.5"><polygon points="10,50 20,30 36,36 38,50" fill="#b85c38"/><polygon points="32,50 42,26 54,40 52,50" fill="#9c4a24"/><polygon points="22,34 34,18 46,32 36,40" fill="#c96a3a"/></g>' +
            '<g fill="#e89a68"><circle cx="27" cy="34" r="2"/><circle cx="43" cy="38" r="1.8"/><circle cx="35" cy="27" r="1.6"/></g>',
        ferro: lingotes('#6b7686', '#c7cedb', '#454e5c'),
        ouro:
            '<ellipse cx="32" cy="55" rx="21" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<g><polygon points="8,48 38,48 44,40 14,40" fill="#f6d365"/><rect x="8" y="48" width="30" height="7" fill="#d4af37"/><polygon points="38,48 44,40 44,48 38,55" fill="#a8842a"/></g>' +
            '<g><polygon points="24,36 52,36 57,28 29,28" fill="#fde68a"/><rect x="24" y="36" width="28" height="7" fill="#e8b45a"/><polygon points="52,36 57,28 57,36 52,43" fill="#c98a1b"/></g>' +
            '<g><polygon points="16,24 42,24 47,16 21,16" fill="#fff2b3"/><rect x="16" y="24" width="26" height="7" fill="#f6d365"/><polygon points="42,24 47,16 47,24 42,31" fill="#d4af37"/></g>' +
            '<path d="M52 6 l1.4 3.8 L57.5 11.5 l-4.1 1.7 L52 17 l-1.4 -3.8 L46.5 11.5 l4.1 -1.7 Z" fill="#f3c623"/>',
        /* Materiais do Reservatório com Bomba (16/12/2026, §55): cano de
           PVC azul com joelho, anel de vedação de borracha e motor
           elétrico com aletas e eixo — desenhos próprios, sem emoji. */
        cano_pvc:
            '<ellipse cx="32" cy="55" rx="20" ry="3.4" fill="rgba(0,0,0,0.2)"/>' +
            '<path d="M14 50 V22 a6 6 0 0 1 6 -6 h26" fill="none" stroke="#2b7fb8" stroke-width="11" stroke-linecap="round"/>' +
            '<path d="M14 50 V22 a6 6 0 0 1 6 -6 h26" fill="none" stroke="#7fd4ff" stroke-width="4" stroke-linecap="round"/>' +
            '<rect x="6" y="44" width="16" height="9" rx="3" fill="#1d4e89"/>' +
            '<rect x="42" y="8" width="10" height="16" rx="3" fill="#1d4e89"/>' +
            '<ellipse cx="47" cy="16" rx="3" ry="5" fill="#0f2f52"/>',
        vedacao_borracha:
            '<ellipse cx="32" cy="55" rx="19" ry="3.2" fill="rgba(0,0,0,0.22)"/>' +
            '<circle cx="28" cy="34" r="17" fill="none" stroke="#2f333b" stroke-width="9"/>' +
            '<circle cx="28" cy="34" r="17" fill="none" stroke="#5b6472" stroke-width="3" stroke-dasharray="7 6"/>' +
            '<circle cx="45" cy="42" r="11" fill="none" stroke="#3b4048" stroke-width="7"/>' +
            '<circle cx="45" cy="42" r="11" fill="none" stroke="#8a94a6" stroke-width="2.2" stroke-dasharray="5 5"/>' +
            '<path d="M18 24 a14 14 0 0 1 8 -5" fill="none" stroke="#e8eef4" stroke-width="2.6" stroke-linecap="round"/>',
        motor_eletrico:
            '<ellipse cx="32" cy="55" rx="21" ry="3.4" fill="rgba(0,0,0,0.22)"/>' +
            '<rect x="16" y="24" width="30" height="24" rx="6" fill="#2b7fb8"/>' +
            '<rect x="16" y="24" width="30" height="24" rx="6" fill="none" stroke="#1d4e89" stroke-width="1.8"/>' +
            '<path d="M22 24 v24 M29 24 v24 M36 24 v24 M43 24 v24" stroke="#1d4e89" stroke-width="2.6"/>' +
            '<rect x="24" y="15" width="14" height="9" rx="3" fill="#14608a"/>' +
            '<circle cx="31" cy="19.5" r="2.4" fill="#f3c623"/>' +
            '<rect x="46" y="32" width="11" height="7" rx="2" fill="#c7cedb" stroke="#8a94a6" stroke-width="1.4"/>' +
            '<circle cx="57" cy="35.5" r="3.4" fill="#8a94a6"/>' +
            '<path d="M19 52 h24 M22 48 v4 M40 48 v4" stroke="#5b6472" stroke-width="3.4" stroke-linecap="round"/>' +
            '<path d="M31 30 l-4 7 h5 l-3 7" fill="none" stroke="#f3c623" stroke-width="2.6" stroke-linejoin="round"/>',

        /* ------------------------- OUTROS ITENS ------------------------- */        /* Remédios (§62): chá na xícara com vapor e flor de camomila,
           xarope em garrafa âmbar com folha no rótulo, pomada em pote
           com folha de babosa, comprimidos em cartela com folha. */
        cha_medicinal:
            SHADOW +
            '<path d="M24 22 q-3 -5 0 -9 M32 22 q-3 -5 0 -9 M40 22 q-3 -5 0 -9" fill="none" stroke="#a8dcf9" stroke-width="2.4" stroke-linecap="round"/>' +
            '<path d="M14 28 h34 l-3.4 16 a5 5 0 0 1 -4.9 4 H22.3 a5 5 0 0 1 -4.9 -4 Z" fill="#ffffff" stroke="#b98d4f" stroke-width="1.8"/>' +
            '<ellipse cx="31" cy="28" rx="17" ry="3.6" fill="#e8b45a"/>' +
            '<path d="M48 32 q10 1 8 8 q-1.8 6.4 -10 5.4" fill="none" stroke="#b98d4f" stroke-width="3.4" stroke-linecap="round"/>' +
            '<rect x="14" y="36" width="34" height="5" fill="#2f7a3d"/>' +
            '<circle cx="31" cy="38.5" r="3.6" fill="#ffffff"/><circle cx="31" cy="38.5" r="1.7" fill="#f3c623"/>' +
            '<ellipse cx="31" cy="55" rx="19" ry="3.4" fill="#d4af37"/>',
        xarope_medicinal:
            SHADOW +
            '<rect x="27" y="8" width="10" height="7" rx="2" fill="#2f7a3d"/>' +
            '<path d="M28 15 h8 v6 q7 3 7 11 v16 a5 5 0 0 1 -5 5 H26 a5 5 0 0 1 -5 -5 V32 q0 -8 7 -11 Z" fill="#b45a12"/>' +
            '<path d="M28 15 h8 v6 q7 3 7 11 v16 a5 5 0 0 1 -5 5 H32 Z" fill="#8a430c" opacity="0.55"/>' +
            '<rect x="24" y="33" width="16" height="14" rx="2" fill="#fdf6e3" stroke="#d4af37" stroke-width="1.4"/>' +
            '<path d="M32 44 Q30 37 36 34 Q37 41 33 44.6 Q32.4 44.8 32 44 Z" fill="#2f9e63"/>' +
            '<path d="M32 44 Q33.6 40 35.6 35.4" fill="none" stroke="#166b4d" stroke-width="1.2"/>' +
            '<rect x="26" y="24" width="3.4" height="22" rx="1.7" fill="#ffffff" opacity="0.35"/>',
        pomada_babosa:
            SHADOW +
            '<rect x="16" y="24" width="32" height="8" rx="3" fill="#1f7a5c"/>' +
            '<rect x="16" y="24" width="32" height="3" rx="1.5" fill="#2fae7d"/>' +
            '<path d="M18 32 h28 v15 a6 6 0 0 1 -6 6 H24 a6 6 0 0 1 -6 -6 Z" fill="#eaf7ee" stroke="#9fc7a8" stroke-width="1.6"/>' +
            '<path d="M32 50 Q29 40 32 34 Q35 40 32 50 Z" fill="#2f9e63"/>' +
            '<path d="M31 50 Q25 44 22 38 Q28 40 31 47 Z" fill="#4ade80"/>' +
            '<path d="M33 50 Q39 44 42 38 Q36 40 33 47 Z" fill="#27875a"/>' +
            '<rect x="20" y="35" width="3.4" height="13" rx="1.7" fill="#ffffff" opacity="0.7"/>',
        comprimido_natural:
            SHADOW +
            '<rect x="13" y="16" width="38" height="34" rx="5" fill="#cfe3d4" stroke="#8fb89a" stroke-width="1.8" transform="rotate(-6 32 33)"/>' +
            '<g fill="#ffffff" stroke="#b9cdbd" stroke-width="1.4"><circle cx="23" cy="26" r="5.4"/><circle cx="36" cy="24" r="5.4"/><circle cx="24" cy="39" r="5.4"/><circle cx="37" cy="37" r="5.4"/></g>' +
            '<g stroke="#9fc7a8" stroke-width="1.6"><path d="M19 26 h8 M32 24 h8 M20 39 h8 M33 37 h8"/></g>' +
            '<path d="M44 46 Q42 36 52 32 Q53 43 46 47 Q44.8 47.4 44 46 Z" fill="#2f9e63"/>' +
            '<path d="M45 45 Q48 39 51 34" fill="none" stroke="#166b4d" stroke-width="1.4"/>',

        solar:
            SHADOW +
            '<path d="M24 52 v-8 M40 52 v-8" stroke="#5d3617" stroke-width="3" stroke-linecap="round"/>' +
            '<polygon points="12,26 52,26 46,44 18,44" fill="#1d4e89"/>' +
            '<polygon points="32,26 52,26 46,44 32,44" fill="#2b6cb0"/>' +
            '<g stroke="#7fd4ff" stroke-width="1.2"><line x1="22" y1="26" x2="26" y2="44"/><line x1="32" y1="26" x2="32" y2="44"/><line x1="42" y1="26" x2="38" y2="44"/><line x1="16" y1="32" x2="48" y2="32"/><line x1="18" y1="38" x2="46" y2="38"/></g>' +
            '<circle cx="50" cy="14" r="6" fill="#f3c623"/><g stroke="#f3c623" stroke-width="2" stroke-linecap="round"><line x1="50" y1="4" x2="50" y2="7"/><line x1="50" y1="21" x2="50" y2="24"/><line x1="40" y1="14" x2="43" y2="14"/><line x1="57" y1="14" x2="60" y2="14"/></g>',
        parque:
            SHADOW +
            '<ellipse cx="32" cy="48" rx="24" ry="8" fill="#57b368"/>' +
            '<rect x="14" y="34" width="4" height="14" fill="#7a4a21"/><circle cx="16" cy="28" r="8" fill="#3f9e4d"/><circle cx="16" cy="24" r="5" fill="#57b368"/>' +
            '<rect x="40" y="36" width="16" height="3" fill="#8a5a2b"/><rect x="42" y="39" width="2.5" height="8" fill="#5d3617"/><rect x="52" y="39" width="2.5" height="8" fill="#5d3617"/><rect x="40" y="32" width="16" height="2.5" fill="#a06a35"/>' +
            '<circle cx="30" cy="16" r="5" fill="#f3c623"/><g stroke="#f3c623" stroke-width="1.8" stroke-linecap="round"><line x1="30" y1="8" x2="30" y2="11"/><line x1="22" y1="16" x2="25" y2="16"/><line x1="35" y1="16" x2="38" y2="16"/></g>',

        /* ------------------------- SEMENTES E REGADOR ------------------------- */
        semente_milho:
            sementePacote('#f3c623',
                '<ellipse cx="32" cy="37" rx="3.2" ry="4.5" fill="#fff7cc"/>' +
                '<path d="M29 33 h6" stroke="#d4af37" stroke-width="1.2"/>'),
        semente_cana_acucar:
            sementePacote('#7cb342',
                '<path d="M29 41 V32 M35 41 V32" stroke="#eef3c8" stroke-width="3" stroke-linecap="round"/>' +
                '<path d="M27.5 36.5 h3 M33.5 36.5 h3" stroke="#558b2f" stroke-width="1.4"/>'),
        /* Sementes dos ingredientes das rações (15/12/2026, Fase B). */
        semente_soja:
            sementePacote('#3f9e4d',
                '<ellipse cx="32" cy="37" rx="2.8" ry="4.6" fill="#f3e2a0"/>' +
                '<path d="M32 33.4 v7.2" stroke="#a8842a" stroke-width="1.3"/>'),
        semente_capim:
            sementePacote('#57b368',
                '<path d="M27 41 Q25 35 23 32 M32 41 V31 M37 41 Q39 35 41 32" stroke="#eaffea" stroke-width="2.2" fill="none" stroke-linecap="round"/>'),
        semente_cenoura:
            sementePacote('#f08c3c',
                '<polygon points="32,34 28.6,42 35.4,42" fill="#fff"/>' +
                '<path d="M32 34 l-3 -3.4 M32 34 l0 -4.4 M32 34 l3 -3.4" stroke="#3f9e4d" stroke-width="1.8" stroke-linecap="round"/>'),
        /* Sementes medicinais (§62): faixa da cor da espécie + detalhe. */
        semente_camomila:
            sementePacote('#f7ead0',
                '<circle cx="32" cy="37" r="4.6" fill="#ffffff"/><circle cx="32" cy="37" r="2.1" fill="#f3c623"/>'),
        semente_hortela:
            sementePacote('#1f7a5c',
                '<ellipse cx="27" cy="37" rx="4.6" ry="2.8" fill="#a7f3d0" transform="rotate(-24 27 37)"/><ellipse cx="37" cy="37" rx="4.6" ry="2.8" fill="#d1fae5" transform="rotate(24 37 37)"/>'),
        semente_erva_cidreira:
            sementePacote('#a7e08a',
                '<ellipse cx="32" cy="37" rx="6" ry="3" fill="#f4fbd8"/><path d="M27 37 h10" stroke="#57b368" stroke-width="1.4"/>'),
        semente_babosa:
            sementePacote('#2f9e63',
                '<path d="M32 42 Q29.6 35 32 31 Q34.4 35 32 42 Z" fill="#eaffea"/><path d="M30.6 42 Q26 38 24 34 Q29 35.4 30.8 40 Z" fill="#c8ecd0"/><path d="M33.4 42 Q38 38 40 34 Q35 35.4 33.2 40 Z" fill="#c8ecd0"/>'),
        semente_gengibre:
            sementePacote('#d9a84e',
                '<ellipse cx="28" cy="38" rx="4.4" ry="3.2" fill="#fff3d6"/><ellipse cx="36" cy="36.4" rx="4.8" ry="3.4" fill="#ffe9bd"/><circle cx="32" cy="33.6" r="2.2" fill="#fff3d6"/>'),
        semente_trigo:
            sementePacote('#d4a017',
                '<g fill="#fff3c4"><ellipse cx="32" cy="33" rx="2.6" ry="4"/><ellipse cx="25" cy="37" rx="2.4" ry="3.6" transform="rotate(-25 25 37)"/><ellipse cx="39" cy="37" rx="2.4" ry="3.6" transform="rotate(25 39 37)"/></g>'),
        semente_horta:
            sementePacote('#e07830',
                '<polygon points="32,32 28,41 36,41" fill="#fff"/>' +
                '<path d="M32 32 l-3 -3 M32 32 l0 -4 M32 32 l3 -3" stroke="#3f9e4d" stroke-width="1.8" stroke-linecap="round"/>'),
        semente_arvore:
            sementePacote('#3f9e4d',
                '<circle cx="32" cy="35" r="5" fill="#e8f7ea"/>' +
                '<circle cx="27" cy="38" r="3.4" fill="#c8ecd0"/><circle cx="37" cy="38" r="3.4" fill="#c8ecd0"/>'),
        semente_pinheiro:
            sementePacote('#1f6b33',
                '<polygon points="32,31 38,41 26,41" fill="#d8f3dc"/>' +
                '<circle cx="32" cy="30" r="1.6" fill="#f3c623"/>'),
        semente_palmeira:
            sementePacote('#0ea5a5',
                '<path d="M32 40 Q24 32 16 34 Q24 36 30 41 M32 40 Q40 32 48 34 Q40 36 34 41" fill="#d2f4f4"/>' +
                '<circle cx="32" cy="39" r="2.4" fill="#fff"/>'),
        semente_pomar:
            sementePacote('#e03131',
                '<circle cx="32" cy="37" r="4.4" fill="#fff"/>' +
                '<path d="M32 33 Q33 30 36 29" stroke="#3f9e4d" stroke-width="1.8" fill="none" stroke-linecap="round"/>'),
        /* ----- Ampliação 10/12/2026: sementes das árvores novas ----- */
        semente_eucalipto:
            sementePacote('#5b8a72',
                '<ellipse cx="32" cy="35" rx="4" ry="6" fill="#e8f3ee"/>' +
                '<path d="M32 30 v10" stroke="#4a7260" stroke-width="1.5"/>'),
        semente_limoeiro:
            sementePacote('#eab308',
                '<ellipse cx="32" cy="37" rx="3.4" ry="4.4" fill="#fffde7"/>'),
        semente_mangueira:
            sementePacote('#f97316',
                '<ellipse cx="32" cy="37" rx="3.6" ry="5" fill="#ffedd5" transform="rotate(-15 32 37)"/>'),
        semente_bananeira:
            sementePacote('#facc15',
                '<path d="M26 33 q6 8 12 4" stroke="#fffde7" stroke-width="3" fill="none" stroke-linecap="round"/>'),
        semente_laranjeira:
            sementePacote('#ea580c',
                '<circle cx="32" cy="37" r="4.4" fill="#fff7ed"/>'),
        semente_coqueiro:
            sementePacote('#92400e',
                '<circle cx="28" cy="37" r="3.4" fill="#fff"/><circle cx="36" cy="37" r="3.4" fill="#fef3c7"/>'),
        semente_abacateiro:
            sementePacote('#4d7c0f',
                '<path d="M32 32 c-2.4 4.5 0 8 3.5 8 c3.5 0 5.9 -3.5 3.5 -8 c-1.2 -2.4 -5.8 -2.4 -7 0" fill="#f7fee7"/>'),
        semente_cerejeira:
            sementePacote('#ec4899',
                '<circle cx="32" cy="37" r="4.4" fill="#fdf2f8"/>' +
                '<circle cx="32" cy="37" r="1.6" fill="#be185d"/>'),
        regador:
            SHADOW +
            '<path d="M20 36 L8 26" stroke="#2b7fb8" stroke-width="5" stroke-linecap="round"/>' +
            '<circle cx="7" cy="25" r="4.5" fill="#2b7fb8"/>' +
            '<circle cx="13" cy="34" r="2" fill="#7fd4ff"/><circle cx="9" cy="40" r="2" fill="#7fd4ff"/><circle cx="15" cy="45" r="2" fill="#7fd4ff"/>' +
            '<path d="M20 30 h22 a6 6 0 0 1 6 6 v10 a5 5 0 0 1 -5 5 H25 a5 5 0 0 1 -5 -5 Z" fill="#3d9bd4"/>' +
            '<path d="M20 30 h22 a6 6 0 0 1 6 6 v10 a5 5 0 0 1 -5 5 H25 a5 5 0 0 1 -5 -5 Z" fill="none" stroke="#2b7fb8" stroke-width="2"/>' +
            '<path d="M42 34 q12 -4 12 6 q0 8 -8 8" fill="none" stroke="#2b7fb8" stroke-width="4" stroke-linecap="round"/>' +
            '<rect x="24" y="26" width="14" height="4" rx="2" fill="#7fd4ff" opacity="0.85"/>' +
            '<rect x="26" y="52" width="12" height="3" rx="1.5" fill="#2b7fb8"/>',

        /* ------------------------- CÉU ------------------------- */
        sol:
            '<circle cx="32" cy="32" r="14" fill="#ffd94d"/>' +
            '<circle cx="32" cy="32" r="14" fill="none" stroke="#f3c623" stroke-width="2"/>' +
            '<g stroke="#f3c623" stroke-width="3" stroke-linecap="round"><line x1="32" y1="6" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="58"/><line x1="6" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="58" y2="32"/><line x1="14" y1="14" x2="18" y2="18"/><line x1="46" y1="46" x2="50" y2="50"/><line x1="50" y1="14" x2="46" y2="18"/><line x1="18" y1="46" x2="14" y2="50"/></g>' +
            '<circle cx="27" cy="30" r="1.8" fill="#8a5a2b"/><circle cx="37" cy="30" r="1.8" fill="#8a5a2b"/><path d="M26 37 q6 4 12 0" stroke="#8a5a2b" stroke-width="2" fill="none" stroke-linecap="round"/>',
        nuvem:
            '<ellipse cx="24" cy="38" rx="16" ry="11" fill="#fff"/>' +
            '<ellipse cx="40" cy="36" rx="14" ry="12" fill="#fff"/>' +
            '<ellipse cx="32" cy="28" rx="13" ry="11" fill="#fff"/>' +
            '<ellipse cx="32" cy="42" rx="20" ry="7" fill="#e8f4fb"/>',
        passaro:
            '<path d="M8 34 Q16 22 26 32 Q34 22 44 30 Q50 24 56 28" fill="none" stroke="#2a3345" stroke-width="3" stroke-linecap="round"/>' +
            '<path d="M14 44 Q20 36 28 42" fill="none" stroke="#2a3345" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>',
        borboleta:
            '<ellipse cx="22" cy="26" rx="10" ry="14" fill="#f97316" transform="rotate(-20 22 26)"/>' +
            '<ellipse cx="42" cy="26" rx="10" ry="14" fill="#f97316" transform="rotate(20 42 26)"/>' +
            '<ellipse cx="22" cy="44" rx="7" ry="9" fill="#c2570f" transform="rotate(-15 22 44)"/>' +
            '<ellipse cx="42" cy="44" rx="7" ry="9" fill="#c2570f" transform="rotate(15 42 44)"/>' +
            '<circle cx="22" cy="26" r="2.5" fill="#fff"/><circle cx="42" cy="26" r="2.5" fill="#fff"/>' +
            '<rect x="30" y="20" width="4" height="26" rx="2" fill="#2b2b2b"/>' +
            '<path d="M31 20 Q28 12 24 10 M33 20 Q36 12 40 10" stroke="#2b2b2b" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
        abelha:
            '<ellipse cx="26" cy="32" rx="9" ry="12" fill="#fff" opacity="0.75" transform="rotate(-30 26 32)"/>' +
            '<ellipse cx="38" cy="30" rx="9" ry="12" fill="#fff" opacity="0.75" transform="rotate(30 38 30)"/>' +
            '<ellipse cx="32" cy="38" rx="13" ry="11" fill="#f3c623"/>' +
            '<path d="M22 34 q10 3 20 0 M21 40 q11 3 22 0" stroke="#2b2b2b" stroke-width="3" fill="none"/>' +
            '<circle cx="44" cy="34" r="1.8" fill="#1a1a1a"/>',

        /* ------------------------- ÍCONES (UI do jogo) ------------------------- */
        moeda:
            '<circle cx="32" cy="32" r="24" fill="#d4af37"/>' +
            '<circle cx="32" cy="32" r="24" fill="none" stroke="#a8842a" stroke-width="2"/>' +
            '<circle cx="32" cy="32" r="18" fill="#f3c623"/>' +
            '<circle cx="32" cy="32" r="18" fill="none" stroke="#d4af37" stroke-width="1.5"/>' +
            '<path d="M32 20 L35 28 L44 28 L37 34 L39 43 L32 38 L25 43 L27 34 L20 28 L29 28 Z" fill="#a8842a"/>',
        trigo:
            '<path d="M32 56 V24" stroke="#c98a1b" stroke-width="3" stroke-linecap="round"/>' +
            '<g fill="#f3c623"><ellipse cx="32" cy="16" rx="5" ry="9"/><ellipse cx="22" cy="24" rx="4.5" ry="8" transform="rotate(-30 22 24)"/><ellipse cx="42" cy="24" rx="4.5" ry="8" transform="rotate(30 42 24)"/><ellipse cx="22" cy="38" rx="4.5" ry="8" transform="rotate(-30 22 38)"/><ellipse cx="42" cy="38" rx="4.5" ry="8" transform="rotate(30 42 38)"/></g>' +
            '<g stroke="#d4af37" stroke-width="1"><line x1="32" y1="10" x2="32" y2="22"/><line x1="22" y1="18" x2="22" y2="30"/><line x1="42" y1="18" x2="42" y2="30"/></g>',
        lixeira:
            '<rect x="20" y="10" width="24" height="5" rx="2" fill="#8a94a6"/>' +
            '<rect x="28" y="6" width="8" height="5" rx="2" fill="#8a94a6"/>' +
            '<path d="M18 17 h28 l-3 38 a3 3 0 0 1 -3 3 h-16 a3 3 0 0 1 -3 -3 Z" fill="#5b6472"/>' +
            '<g stroke="#c7cedb" stroke-width="2.5" stroke-linecap="round"><line x1="26" y1="24" x2="26" y2="50"/><line x1="32" y1="24" x2="32" y2="50"/><line x1="38" y1="24" x2="38" y2="50"/></g>',
        cadeado:
            '<path d="M22 28 v-6 a10 10 0 0 1 20 0 v6" fill="none" stroke="#d4af37" stroke-width="5"/>' +
            '<rect x="16" y="28" width="32" height="26" rx="5" fill="#d4af37"/>' +
            '<rect x="16" y="28" width="32" height="26" rx="5" fill="none" stroke="#a8842a" stroke-width="2"/>' +
            '<circle cx="32" cy="38" r="4" fill="#0b0e14"/><rect x="30" y="38" width="4" height="9" rx="2" fill="#0b0e14"/>',
        trofeu:
            '<path d="M18 14 h28 v10 a14 14 0 0 1 -28 0 Z" fill="#f3c623"/>' +
            '<path d="M18 18 h-8 a8 8 0 0 0 8 12 M46 18 h8 a8 8 0 0 1 -8 12" fill="none" stroke="#d4af37" stroke-width="4"/>' +
            '<rect x="28" y="38" width="8" height="8" fill="#d4af37"/>' +
            '<rect x="20" y="46" width="24" height="6" rx="2" fill="#d4af37"/>' +
            '<path d="M32 20 L34 25 L39 25 L35 28 L36 33 L32 30 L28 33 L29 28 L25 25 L30 25 Z" fill="#a8842a"/>',
        estrela:
            '<path d="M32 6 L39 25 L59 25 L43 37 L49 56 L32 45 L15 56 L21 37 L5 25 L25 25 Z" fill="#f3c623" stroke="#d4af37" stroke-width="1.5" stroke-linejoin="round"/>',
        sparkle:
            '<path d="M32 6 L37 26 L58 32 L37 38 L32 58 L27 38 L6 32 L27 26 Z" fill="#f3c623"/>' +
            '<path d="M50 10 L52 16 L58 18 L52 20 L50 26 L48 20 L42 18 L48 16 Z" fill="#ffe98a"/>',
        globo:
            '<circle cx="32" cy="32" r="24" fill="#2b7fb8"/>' +
            '<path d="M14 26 Q22 16 30 22 Q26 30 18 32 Q12 30 14 26 M34 18 Q44 14 48 22 Q44 28 36 26 Q32 22 34 18 M24 38 Q32 34 40 38 Q44 46 36 50 Q26 50 22 44 Z" fill="#57b368"/>' +
            '<path d="M14 26 Q22 16 30 22 Q26 30 18 32 Q12 30 14 26" fill="#4ade80" opacity="0.7"/>' +
            '<circle cx="32" cy="32" r="24" fill="none" stroke="#14608a" stroke-width="2"/>',
        carrinho:
            '<path d="M8 14 h8 l5 26 h26 l5 -18 h-36" fill="none" stroke="#d4af37" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' +
            '<path d="M22 26 h22 M26 32 h16 M30 38 h10" stroke="#d4af37" stroke-width="2.5" stroke-linecap="round"/>' +
            '<circle cx="26" cy="50" r="4.5" fill="#d4af37"/><circle cx="44" cy="50" r="4.5" fill="#d4af37"/>',
        cidade:
            '<rect x="8" y="28" width="14" height="26" fill="#cdd9e5"/><rect x="26" y="16" width="14" height="38" fill="#9fb2c8"/><rect x="44" y="24" width="12" height="30" fill="#2e4a6b"/>' +
            '<g fill="#f3c623"><rect x="12" y="33" width="3" height="3"/><rect x="17" y="33" width="3" height="3"/><rect x="12" y="39" width="3" height="3"/><rect x="30" y="21" width="3" height="3"/><rect x="35" y="21" width="3" height="3"/><rect x="30" y="28" width="3" height="3"/><rect x="48" y="29" width="3" height="3"/></g>' +
            '<rect x="8" y="52" width="48" height="4" fill="#57b368"/>',
        mapa:
            '<rect x="10" y="14" width="44" height="36" rx="3" fill="#f2d8a7"/>' +
            '<path d="M24 14 v36 M40 14 v36" stroke="#d9b06a" stroke-width="2"/>' +
            '<path d="M14 26 Q22 20 30 26 T46 26" fill="none" stroke="#2b7fb8" stroke-width="2.5"/>' +
            '<path d="M32 24 a6 6 0 1 1 -0.1 0 M32 30 L32 40" fill="#e03131" stroke="#e03131" stroke-width="2"/>',
        /* Ícones das abas principais (15/12/2026): caixa do inventário e
           alvo das missões — os demais reusam cidade/fabrica/carrinho/
           trofeu. Desenhos simples, legíveis a 20px na pílula da aba. */
        aba_caixa:
            '<path d="M12 24 L32 14 L52 24 V46 L32 56 L12 46 Z" fill="#c98d4e"/>' +
            '<path d="M12 24 L32 34 L52 24 M32 34 V56" fill="none" stroke="#8a5a2b" stroke-width="2.5"/>' +
            '<path d="M22 19 L42 29 M42 19 L22 29" stroke="#e8c07a" stroke-width="3"/>' +
            '<path d="M12 24 L32 14 L52 24 V46 L32 56 L12 46 Z" fill="none" stroke="#8a5a2b" stroke-width="2"/>',
        aba_alvo:
            '<circle cx="30" cy="34" r="20" fill="#f4f3e9" stroke="#c0392b" stroke-width="3"/>' +
            '<circle cx="30" cy="34" r="13" fill="#e74c3c"/>' +
            '<circle cx="30" cy="34" r="6.5" fill="#f4f3e9"/>' +
            '<path d="M30 34 L50 14" stroke="#8a5a2b" stroke-width="4" stroke-linecap="round"/>' +
            '<path d="M50 14 l-9 1 M50 14 l-1 9" stroke="#d4af37" stroke-width="4" stroke-linecap="round"/>'
    };

    /* ------------------- CASAS DE ANIMAIS (10/12/2026) -------------------
       11 tipos x 3 tamanhos = 33 sprites, gerados a partir da base de cada
       tipo: Pequeno = casa básica; Médio = + cerca e 2º animal; Grande =
       casa maior (telhado mais alto) + chaminé e cerca. O bichinho em
       miniatura ao lado da casa reaproveita o desenho do animal
       (WORLD_SPRITES[especie]) — é o mesmo animal, só menor. Desenhos
       originais, sem copiar artes de outros jogos. */
    function miniAnimal(id, x, y, s) {
        var inner = WORLD_SPRITES[id] || '';
        return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' + inner + '</g>';
    }
    function cercaMadeira(x, y, w) {
        return '<g stroke="#8a5a2b" stroke-width="2" stroke-linecap="round">' +
            '<line x1="' + x + '" y1="' + (y + 4) + '" x2="' + (x + w) + '" y2="' + (y + 4) + '"/>' +
            '<line x1="' + x + '" y1="' + (y + 10) + '" x2="' + (x + w) + '" y2="' + (y + 10) + '"/>' +
            '<line x1="' + (x + 3) + '" y1="' + y + '" x2="' + (x + 3) + '" y2="' + (y + 14) + '"/>' +
            '<line x1="' + (x + w - 3) + '" y1="' + y + '" x2="' + (x + w - 3) + '" y2="' + (y + 14) + '"/></g>';
    }
    function casaGalinheiro(n) {
        var alto = n === 2, y0 = alto ? 22 : 30, topo = alto ? 8 : 16;
        return SHADOW +
            '<rect x="20" y="' + y0 + '" width="26" height="' + (54 - y0) + '" fill="#a06a35"/>' +
            '<rect x="20" y="' + y0 + '" width="26" height="' + (54 - y0) + '" fill="none" stroke="#7a4a21" stroke-width="1.5"/>' +
            '<polygon points="15,' + y0 + ' 51,' + y0 + ' 33,' + topo + '" fill="#b03a2e"/>' +
            '<polygon points="33,' + topo + ' 51,' + y0 + ' 33,' + y0 + '" fill="#8e2f24" opacity="0.6"/>' +
            '<rect x="29" y="40" width="9" height="14" fill="#5d3617"/>' +
            '<rect x="39" y="34" width="6" height="6" fill="#ffe98a" stroke="#7a4a21"/>' +
            (alto ? '<rect x="40" y="' + (topo + 2) + '" width="5" height="9" fill="#8a94a6"/>' : '') +
            (n >= 1 ? cercaMadeira(48, 42, 12) : '') +
            miniAnimal('galinha', 38, 30, 0.36) +
            (n >= 1 ? miniAnimal('galinha', 6, 34, 0.32) : '');
    }
    function casaCurral(n) {
        var alto = n === 2, y0 = alto ? 22 : 30, topo = alto ? 8 : 16;
        return SHADOW +
            '<rect x="14" y="' + y0 + '" width="36" height="' + (54 - y0) + '" fill="#a33c2e"/>' +
            '<rect x="14" y="' + y0 + '" width="36" height="' + (54 - y0) + '" fill="none" stroke="#7a2a1e" stroke-width="1.5"/>' +
            '<polygon points="10,' + y0 + ' 54,' + y0 + ' 32,' + topo + '" fill="#7a2a1e"/>' +
            '<rect x="24" y="38" width="16" height="16" fill="#5d3617"/>' +
            '<path d="M24 38 L40 54 M40 38 L24 54" stroke="#d9b380" stroke-width="2"/>' +
            '<rect x="18" y="32" width="5" height="5" fill="#ffe98a"/>' +
            (alto ? '<rect x="42" y="' + (topo + 2) + '" width="5" height="9" fill="#8a94a6"/>' : '') +
            (n >= 1 ? cercaMadeira(50, 42, 11) : '') +
            miniAnimal('vaca', 36, 28, 0.36) +
            (n >= 1 ? miniAnimal('cabra', 4, 34, 0.32) : '');
    }
    function casaPocilga(n) {
        var alto = n === 2, y0 = alto ? 26 : 32, topo = alto ? 14 : 20;
        return SHADOW +
            '<ellipse cx="46" cy="52" rx="12" ry="4" fill="#8a6a4a"/>' +
            '<rect x="14" y="' + y0 + '" width="34" height="' + (54 - y0) + '" fill="#c98d6b"/>' +
            '<rect x="14" y="' + y0 + '" width="34" height="' + (54 - y0) + '" fill="none" stroke="#8a5a2b" stroke-width="1.5"/>' +
            '<polygon points="10,' + y0 + ' 52,' + y0 + ' 31,' + topo + '" fill="#8a5a2b"/>' +
            '<rect x="22" y="42" width="10" height="12" fill="#5d3617"/>' +
            '<rect x="36" y="36" width="6" height="6" fill="#ffe98a"/>' +
            (n >= 1 ? cercaMadeira(50, 42, 11) : '') +
            miniAnimal('porco', 34, 30, 0.38) +
            (n >= 1 ? miniAnimal('porco', 2, 34, 0.32) : '');
    }
    function casaApiario(n) {
        var caixas = n === 2 ? 3 : 2;
        var y = 54 - caixas * 9;
        var s = SHADOW +
            '<rect x="24" y="' + (y - 8) + '" width="18" height="6" rx="2" fill="#d4af37"/>';
        for (var i = 0; i < caixas; i++) {
            var yy = 54 - (i + 1) * 9;
            s += '<rect x="22" y="' + yy + '" width="20" height="8" fill="' + (i % 2 ? '#f5f0e6' : '#e8dfce') + '" stroke="#b98d4f"/>' +
                '<rect x="29" y="' + (yy + 3) + '" width="6" height="3" fill="#5d3617"/>';
        }
        s += '<rect x="28" y="50" width="8" height="4" fill="#7a4a21"/>' +
            miniAnimal('abelha', 40, 8, 0.3) +
            (n >= 1 ? miniAnimal('abelha', 8, 16, 0.26) + cercaMadeira(46, 44, 12) : '') +
            (n === 2 ? miniAnimal('abelha', 14, 6, 0.26) : '');
        return s;
    }
    function casaCoelheira(n) {
        var alto = n === 2, y0 = alto ? 20 : 28, topo = alto ? 8 : 16;
        return SHADOW +
            '<rect x="14" y="' + y0 + '" width="36" height="' + (54 - y0) + '" fill="#b98d4f"/>' +
            '<rect x="14" y="' + y0 + '" width="36" height="' + (54 - y0) + '" fill="none" stroke="#8a5a2b" stroke-width="1.5"/>' +
            '<polygon points="10,' + y0 + ' 54,' + y0 + ' 32,' + topo + '" fill="#3f9e4d"/>' +
            '<rect x="18" y="' + (y0 + 6) + '" width="28" height="10" fill="#d9e6f2" stroke="#8a94a6"/>' +
            '<path d="M18 ' + (y0 + 11) + ' h28 M25 ' + (y0 + 6) + ' v10 M32 ' + (y0 + 6) + ' v10 M39 ' + (y0 + 6) + ' v10" stroke="#8a94a6" stroke-width="1"/>' +
            '<rect x="18" y="38" width="28" height="12" fill="#d9e6f2" stroke="#8a94a6"/>' +
            '<path d="M18 44 h28 M25 38 v12 M32 38 v12 M39 38 v12" stroke="#8a94a6" stroke-width="1"/>' +
            (n >= 1 ? cercaMadeira(50, 44, 10) : '') +
            miniAnimal('coelho', 36, 30, 0.36) +
            (n >= 1 ? miniAnimal('coelho', 4, 34, 0.32) : '');
    }
    function casaCanil(n) {
        var alto = n === 2, y0 = alto ? 24 : 30, topo = alto ? 10 : 16;
        return SHADOW +
            '<rect x="18" y="' + y0 + '" width="28" height="' + (54 - y0) + '" fill="#a06a35"/>' +
            '<rect x="18" y="' + y0 + '" width="28" height="' + (54 - y0) + '" fill="none" stroke="#7a4a21" stroke-width="1.5"/>' +
            '<polygon points="13,' + y0 + ' 51,' + y0 + ' 32,' + topo + '" fill="#5d3617"/>' +
            '<path d="M28 54 v-9 a4 4 0 0 1 8 0 v9 Z" fill="#2b1a0e"/>' +
            '<circle cx="40" cy="36" r="3" fill="#ffe98a"/>' +
            (alto ? '<rect x="40" y="' + (topo + 2) + '" width="5" height="8" fill="#8a94a6"/>' : '') +
            (n >= 1 ? cercaMadeira(48, 42, 12) : '') +
            miniAnimal('cachorro', 36, 30, 0.36) +
            (n >= 1 ? miniAnimal('cachorro', 4, 34, 0.32) : '');
    }
    function casaGatil(n) {
        var alto = n === 2, y0 = alto ? 22 : 30, topo = alto ? 8 : 16;
        return SHADOW +
            '<rect x="18" y="' + y0 + '" width="28" height="' + (54 - y0) + '" fill="#c98d4e"/>' +
            '<rect x="18" y="' + y0 + '" width="28" height="' + (54 - y0) + '" fill="none" stroke="#8a5a2b" stroke-width="1.5"/>' +
            '<polygon points="13,' + y0 + ' 51,' + y0 + ' 32,' + topo + '" fill="#7a4a8a"/>' +
            '<circle cx="32" cy="' + (y0 + 8) + '" r="5" fill="#ffe98a" stroke="#5d3617" stroke-width="1.5"/>' +
            '<path d="M28 54 v-9 a4 4 0 0 1 8 0 v9 Z" fill="#5d3617"/>' +
            (n >= 1 ? cercaMadeira(48, 42, 12) : '') +
            miniAnimal('gato', 38, 30, 0.36) +
            (n >= 1 ? miniAnimal('gato', 6, 34, 0.32) : '');
    }
    function casaViveiro(n) {
        var alto = n === 2, y0 = alto ? 16 : 24, topo = alto ? 6 : 12;
        return SHADOW +
            '<rect x="16" y="' + y0 + '" width="32" height="' + (54 - y0) + '" fill="#d9e6f2" stroke="#8a94a6" stroke-width="1.5"/>' +
            '<path d="M16 ' + (y0 + 10) + ' h32 M16 ' + (y0 + 20) + ' h32 M16 ' + (y0 + 30) + ' h32 M24 ' + y0 + ' v' + (54 - y0) + ' M32 ' + y0 + ' v' + (54 - y0) + ' M40 ' + y0 + ' v' + (54 - y0) + '" stroke="#8a94a6" stroke-width="1"/>' +
            '<polygon points="12,' + y0 + ' 52,' + y0 + ' 32,' + topo + '" fill="#2b7fb8"/>' +
            '<line x1="20" y1="40" x2="44" y2="40" stroke="#8a5a2b" stroke-width="2.5"/>' +
            '<ellipse cx="32" cy="52" rx="10" ry="2.5" fill="#7fd4ff"/>' +
            (n >= 1 ? cercaMadeira(50, 42, 10) : '') +
            miniAnimal('pato', 36, 30, 0.36) +
            (n >= 1 ? miniAnimal('peru', 4, 32, 0.32) : '');
    }
    function casaTanque(n) {
        var alto = n === 2, y0 = alto ? 22 : 28, h = 54 - y0;
        return SHADOW +
            '<rect x="12" y="' + y0 + '" width="40" height="' + h + '" rx="3" fill="#2b7fb8" stroke="#14608a" stroke-width="2"/>' +
            '<rect x="15" y="' + (y0 + 3) + '" width="34" height="' + (h - 6) + '" rx="2" fill="#3d9bd4"/>' +
            '<path d="M17 ' + (y0 + 10) + ' Q24 ' + (y0 + 6) + ' 31 ' + (y0 + 10) + ' T45 ' + (y0 + 10) + '" fill="none" stroke="#a8dcf9" stroke-width="2" stroke-linecap="round"/>' +
            '<path d="M8 ' + (y0 - 2) + ' q2 -8 4 0 M52 ' + (y0 - 2) + ' q2 -8 4 0" stroke="#57b368" stroke-width="2" fill="none" stroke-linecap="round"/>' +
            '<circle cx="20" cy="' + (y0 + 8) + '" r="1.6" fill="#d8f1ff"/><circle cx="44" cy="' + (y0 + 14) + '" r="1.6" fill="#d8f1ff"/>' +
            miniAnimal('peixe', 10, y0 + 2, 0.42) +
            (n >= 1 ? miniAnimal('tilapia', 26, y0 + 10, 0.38) : '') +
            (n === 2 ? miniAnimal('peixe', 4, y0 + 14, 0.34) : '');
    }
    function casaAprisco(n) {
        var alto = n === 2, y0 = alto ? 24 : 30, topo = alto ? 10 : 16;
        return SHADOW +
            '<rect x="12" y="' + y0 + '" width="40" height="' + (54 - y0) + '" fill="#9aa0a8"/>' +
            '<path d="M12 ' + (y0 + 8) + ' h40 M12 ' + (y0 + 16) + ' h40" stroke="#7a828c" stroke-width="1.5"/>' +
            '<polygon points="8,' + y0 + ' 56,' + y0 + ' 32,' + topo + '" fill="#8a5a2b"/>' +
            '<rect x="26" y="40" width="12" height="14" fill="#5d3617"/>' +
            (n >= 1 ? cercaMadeira(50, 42, 11) : '') +
            miniAnimal('ovelha', 36, 28, 0.36) +
            (n >= 1 ? miniAnimal('ovelha', 4, 32, 0.32) : '');
    }
    function casaEstabulo(n) {
        var alto = n === 2, y0 = alto ? 20 : 28, topo = alto ? 8 : 15;
        return SHADOW +
            '<rect x="12" y="' + y0 + '" width="40" height="' + (54 - y0) + '" fill="#8a3b2e"/>' +
            '<rect x="12" y="' + y0 + '" width="40" height="' + (54 - y0) + '" fill="none" stroke="#5d3617" stroke-width="1.5"/>' +
            '<polygon points="8,' + y0 + ' 56,' + y0 + ' 32,' + topo + '" fill="#5d3617"/>' +
            '<rect x="22" y="36" width="20" height="18" fill="#6b4423"/>' +
            '<path d="M22 36 L42 54 M42 36 L22 54" stroke="#d9b380" stroke-width="2"/>' +
            '<rect x="16" y="32" width="5" height="5" fill="#ffe98a"/><rect x="43" y="32" width="5" height="5" fill="#ffe98a"/>' +
            (alto ? '<rect x="42" y="' + (topo + 2) + '" width="5" height="9" fill="#8a94a6"/>' : '') +
            (n >= 1 ? cercaMadeira(50, 42, 11) : '') +
            miniAnimal('cavalo', 36, 26, 0.36) +
            (n >= 1 ? miniAnimal('cavalo', 2, 32, 0.32) : '');
    }
    var CASAS_ANIMAIS_DEFS = [
        { tipo: 'galinheiro', suf: ['pequeno', 'medio', 'grande'], fn: casaGalinheiro },
        { tipo: 'curral', suf: ['pequeno', 'medio', 'grande'], fn: casaCurral },
        { tipo: 'pocilga', suf: ['pequena', 'media', 'grande'], fn: casaPocilga },
        { tipo: 'apiario', suf: ['pequeno', 'medio', 'grande'], fn: casaApiario },
        { tipo: 'coelheira', suf: ['pequena', 'media', 'grande'], fn: casaCoelheira },
        { tipo: 'canil', suf: ['pequeno', 'medio', 'grande'], fn: casaCanil },
        { tipo: 'gatil', suf: ['pequeno', 'medio', 'grande'], fn: casaGatil },
        { tipo: 'viveiro', suf: ['pequeno', 'medio', 'grande'], fn: casaViveiro },
        { tipo: 'tanque_peixes', suf: ['pequeno', 'medio', 'grande'], fn: casaTanque },
        { tipo: 'aprisco', suf: ['pequeno', 'medio', 'grande'], fn: casaAprisco },
        { tipo: 'estabulo', suf: ['pequeno', 'medio', 'grande'], fn: casaEstabulo }
    ];
    CASAS_ANIMAIS_DEFS.forEach(function (d) {
        for (var i = 0; i < 3; i++) WORLD_SPRITES[d.tipo + '_' + d.suf[i]] = d.fn(i);
    });

    /* Apelidos dos machos com nome próprio (§46): mesmo desenho. */
    /* §47: chaves do mercado de filhotes/ovos fecundados apontam para
       os desenhos próprios já existentes (filhote_<especie> e
       ovo_fecundado_<especie> das aves). */
    ['galinha', 'pato', 'peru', 'coelho', 'porco', 'cabra', 'ovelha', 'vaca'].forEach(function (especie) {
        WORLD_SPRITES['filhote_' + especie] = WORLD_SPRITES[especie + '_filhote'];
    });
    ['galinha', 'pato', 'peru'].forEach(function (especie) {
        WORLD_SPRITES['ovo_fecundado_' + especie] = WORLD_SPRITES.ovo_chocando;
    });
    WORLD_SPRITES.galo = WORLD_SPRITES.galinha_macho;
    WORLD_SPRITES.bode = WORLD_SPRITES.cabra_macho;
    WORLD_SPRITES.carneiro = WORLD_SPRITES.ovelha_macho;
    WORLD_SPRITES.touro = WORLD_SPRITES.vaca_macho;

    /* ------------------------- NPCs MORADORES (Parte 2, 10/12/2026) ---- */
    /* Pessoas simples em 2D, no mesmo estilo dos demais desenhos: sombra
       no chão, corpo com camisa colorida, cabeça com pele variada e
       cabelo/boné diferente em cada variante. Sem emoji. O desenho é
       sorteado na chegada do NPC (npc1..npc6) e fica guardado na célula. */
    function npcPessoa(corCamisa, corPele, cabelo) {
        return SHADOW +
            '<rect x="25" y="40" width="5" height="15" rx="2" fill="#2f333b"/>' +
            '<rect x="34" y="40" width="5" height="15" rx="2" fill="#2f333b"/>' +
            '<rect x="22" y="28" width="20" height="15" rx="5" fill="' + corCamisa + '"/>' +
            '<rect x="22" y="28" width="20" height="15" rx="5" fill="none" stroke="rgba(0,0,0,0.25)" stroke-width="1"/>' +
            '<circle cx="20" cy="34" r="3" fill="' + corPele + '"/>' +
            '<circle cx="44" cy="34" r="3" fill="' + corPele + '"/>' +
            '<circle cx="32" cy="19" r="9" fill="' + corPele + '"/>' +
            '<circle cx="29" cy="19" r="1.2" fill="#1f2937"/><circle cx="35" cy="19" r="1.2" fill="#1f2937"/>' +
            '<path d="M28.5 23 Q32 25.5 35.5 23" fill="none" stroke="#1f2937" stroke-width="1.2" stroke-linecap="round"/>' +
            cabelo;
    }
    WORLD_SPRITES.npc1 = npcPessoa('#d4af37', '#f2c89b',
        '<path d="M23 17 Q23 8 32 8 Q41 8 41 17 Q37 12 32 12 Q27 12 23 17" fill="#3b2f2f"/>');
    WORLD_SPRITES.npc2 = npcPessoa('#2b7fb8', '#c98d5f',
        '<path d="M23 16 Q24 7 32 7 Q40 7 41 16 L41 24 L38 24 Q39 13 32 12 Q25 13 26 24 L23 24 Z" fill="#1f2937"/>');
    WORLD_SPRITES.npc3 = npcPessoa('#4ade80', '#f2c89b',
        '<circle cx="32" cy="8" r="4" fill="#6b4226"/><path d="M23 17 Q23 8 32 8 Q41 8 41 17 Q37 12 32 12 Q27 12 23 17" fill="#6b4226"/>');
    WORLD_SPRITES.npc4 = npcPessoa('#a855f7', '#8a5a3b',
        '<path d="M22 14 Q22 6 32 6 Q42 6 42 14 L42 15 L38 15 Q38 10 32 10 Q26 10 26 15 Z" fill="#6b4226"/>' +
        '<rect x="22" y="12" width="20" height="4" rx="2" fill="#d4af37"/>');
    WORLD_SPRITES.npc5 = npcPessoa('#ef4444', '#f2c89b',
        '<path d="M23 18 Q22 9 32 9 Q42 9 41 18 Q38 11 32 11 Q26 11 23 18" fill="#e5e7eb"/>' +
        '<path d="M29 21 Q32 23 35 21" fill="none" stroke="#e5e7eb" stroke-width="1.4" stroke-linecap="round"/>');
    WORLD_SPRITES.npc6 = npcPessoa('#f59e0b', '#c98d5f',
        '<circle cx="25" cy="11" r="3.4" fill="#1f2937"/><circle cx="32" cy="9" r="3.4" fill="#1f2937"/><circle cx="39" cy="11" r="3.4" fill="#1f2937"/>' +
        '<path d="M23 17 Q23 9 32 9 Q41 9 41 17 Q37 12 32 12 Q27 12 23 17" fill="#1f2937"/>');

    /* ----------------- NPCs DONOS DE NEGÓCIOS (§56, 16/12/2026) ---- */
    /* Retratos dos comerciantes das encomendas em atacado: mesma base
       npcPessoa, roupa/pele/cabelo próprios + o sinal do ramo (chapéu
       do frigorífico, touca da padaria, boné do mercado, lenço do
       restaurante, lápis da marcenaria, patinha das rações, capacete
       da construtora, flor do empório, chave da oficina, chapéu de
       palha da feira, folha da reciclagem). Sem emoji. */
    function npcComSinal(base, sinal) { return base + sinal; }
    WORLD_SPRITES.npc_jose = npcComSinal(npcPessoa('#e8eef4', '#c98d5f',
        '<path d="M23 17 Q23 8 32 8 Q41 8 41 17 Q37 12 32 12 Q27 12 23 17" fill="#2b2b2b"/>' +
        '<path d="M27 25 Q32 28 37 25 L36 29 Q32 31 28 29 Z" fill="#2b2b2b"/>'),
        '<rect x="20" y="6" width="24" height="5" rx="2.5" fill="#b03a2e"/><rect x="25" y="1.5" width="14" height="6" rx="3" fill="#d64541"/>');
    WORLD_SPRITES.npc_maria = npcComSinal(npcPessoa('#f6d365', '#f2c89b',
        '<circle cx="32" cy="7" r="4.5" fill="#8a5a3b"/><path d="M23 17 Q23 8 32 8 Q41 8 41 17 Q37 12 32 12 Q27 12 23 17" fill="#8a5a3b"/>'),
        '<ellipse cx="32" cy="6" rx="10" ry="5" fill="#ffffff" stroke="#d8cdb8" stroke-width="1.2"/><rect x="23" y="8" width="18" height="4" rx="2" fill="#f4f3e9"/>');
    WORLD_SPRITES.npc_carlos = npcComSinal(npcPessoa('#2f5d3a', '#8a5a3b',
        '<path d="M23 16 Q24 8 32 8 Q40 8 41 16 Q37 11 32 11 Q27 11 23 16" fill="#1f2937"/>'),
        '<path d="M22 13 Q22 5 32 5 Q42 5 42 13 L46 13 Q46 16 42 16 L22 16 Q18 16 18 13 Z" fill="#1d4ed8"/><circle cx="32" cy="5" r="2" fill="#d4af37"/>');
    WORLD_SPRITES.npc_ana = npcComSinal(npcPessoa('#c2437a', '#c98d5f',
        '<path d="M23 16 Q24 7 32 7 Q40 7 41 16 L41 25 L38 25 Q39 13 32 12 Q25 13 26 25 L23 25 Z" fill="#3b2f2f"/>'),
        '<path d="M22 14 Q32 4 42 14 L42 17 Q32 10 22 17 Z" fill="#ef4444"/><circle cx="42" cy="15" r="2.6" fill="#b91c1c"/>');
    WORLD_SPRITES.npc_pedro = npcComSinal(npcPessoa('#8a5a3b', '#f2c89b',
        '<path d="M23 17 Q23 8 32 8 Q41 8 41 17 Q37 12 32 12 Q27 12 23 17" fill="#6b4226"/>'),
        '<rect x="40" y="4" width="3" height="11" rx="1.5" fill="#f3c623" transform="rotate(24 41 9)"/><polygon points="44.5,13 46.5,16.5 43,15" fill="#8a5a3b"/>');
    WORLD_SPRITES.npc_lucia = npcComSinal(npcPessoa('#2b7fb8', '#8a5a3b',
        '<circle cx="25" cy="11" r="3.6" fill="#1f2937"/><circle cx="32" cy="9" r="3.6" fill="#1f2937"/><circle cx="39" cy="11" r="3.6" fill="#1f2937"/>' +
        '<path d="M23 17 Q23 9 32 9 Q41 9 41 17 Q37 12 32 12 Q27 12 23 17" fill="#1f2937"/>'),
        '<g fill="#ffffff"><ellipse cx="32" cy="38" rx="3.4" ry="2.8"/><circle cx="27.5" cy="34.5" r="1.6"/><circle cx="30.5" cy="33" r="1.6"/><circle cx="33.5" cy="33" r="1.6"/><circle cx="36.5" cy="34.5" r="1.6"/></g>');
    WORLD_SPRITES.npc_roberto = npcComSinal(npcPessoa('#f59e0b', '#c98d5f',
        '<path d="M23 17 Q23 9 32 9 Q41 9 41 17 Q37 12 32 12 Q27 12 23 17" fill="#2b2b2b"/>'),
        '<path d="M21 14 Q21 4 32 4 Q43 4 43 14 Z" fill="#f3c623" stroke="#d4af37" stroke-width="1.2"/><rect x="19" y="13" width="26" height="3.6" rx="1.8" fill="#d4af37"/>');
    WORLD_SPRITES.npc_fernanda = npcComSinal(npcPessoa('#7c3aed', '#f2c89b',
        '<path d="M23 16 Q24 7 32 7 Q40 7 41 16 L41 24 L38 24 Q39 13 32 12 Q25 13 26 24 L23 24 Z" fill="#b45309"/>'),
        '<g><circle cx="41" cy="10" r="2.6" fill="#f472b6"/><circle cx="44.5" cy="13" r="2.6" fill="#f472b6"/><circle cx="38" cy="13.5" r="2.6" fill="#f9a8d4"/><circle cx="41.2" cy="12.4" r="1.7" fill="#f3c623"/></g>');
    WORLD_SPRITES.npc_marcos = npcComSinal(npcPessoa('#374151', '#8a5a3b',
        '<path d="M23 17 Q23 8 32 8 Q41 8 41 17 Q37 12 32 12 Q27 12 23 17" fill="#111827"/>' +
        '<path d="M27 25 Q32 28 37 25 L36 29 Q32 31 28 29 Z" fill="#111827"/>'),
        '<path d="M45 30 a5 5 0 1 1 -6.4 4.6 L32 42 l3.4 3.4 7.4-6.6 A5 5 0 0 0 45 30 Z" fill="#9fb2c8" stroke="#5b6b7f" stroke-width="1.2"/>');
    WORLD_SPRITES.npc_juliana = npcComSinal(npcPessoa('#22c55e', '#c98d5f',
        '<path d="M23 16 Q24 7 32 7 Q40 7 41 16 L41 24 L38 24 Q39 13 32 12 Q25 13 26 24 L23 24 Z" fill="#2b2b2b"/>'),
        '<ellipse cx="32" cy="11" rx="17" ry="4.6" fill="#e8c07a" stroke="#c98d4e" stroke-width="1.2"/><path d="M24 11 Q25 3 32 3 Q39 3 40 11 Z" fill="#f2d8a7" stroke="#c98d4e" stroke-width="1.2"/>');
    WORLD_SPRITES.npc_rafael = npcComSinal(npcPessoa('#15803d', '#f2c89b',
        '<path d="M23 18 Q22 9 32 9 Q42 9 41 18 Q38 11 32 11 Q26 11 23 18" fill="#4b5563"/>'),
        '<path d="M42 30 Q52 20 54 8 Q42 10 40 22 Q40 28 42 30 Z" fill="#4ade80" stroke="#2f7a3d" stroke-width="1.4"/><path d="M42 30 Q47 20 53 10" fill="none" stroke="#2f7a3d" stroke-width="1.4"/>');
    /* §62: Dra. Paula, da Farmácia Vida Verde — jaleco branco, cabelo
       castanho longo e a cruz verde da saúde no peito. */
    WORLD_SPRITES.npc_paula = npcComSinal(npcPessoa('#ffffff', '#c98d5f',
        '<path d="M23 16 Q24 7 32 7 Q40 7 41 16 L41 26 L38 26 Q39 13 32 12 Q25 13 26 26 L23 26 Z" fill="#4a2c14"/>'),
        '<rect x="30.6" y="31" width="2.8" height="8" fill="#22a35a"/><rect x="28" y="33.6" width="8" height="2.8" fill="#22a35a"/>' +
        '<path d="M25 28 L32 36 L39 28" fill="none" stroke="#c8d6cc" stroke-width="1.6"/>');
    /* §79: Seu Jorge (Distribuidora de Combustíveis) — boné vermelho e
       galão de gasolina; Dona Rita (Mineração Serra Rica) — capacete
       com lanterna e picareta. */
    WORLD_SPRITES.npc_jorge = npcComSinal(npcPessoa('#b91c1c', '#c98d5f',
        '<path d="M23 17 Q23 8 32 8 Q41 8 41 17 Q37 12 32 12 Q27 12 23 17" fill="#2b2b2b"/>' +
        '<path d="M27 25 Q32 28 37 25 L36 29 Q32 31 28 29 Z" fill="#2b2b2b"/>'),
        '<path d="M22 13 Q22 5 32 5 Q42 5 42 13 L46 13 Q46 16 42 16 L22 16 Q18 16 18 13 Z" fill="#b91c1c"/><circle cx="32" cy="5" r="2" fill="#f3c623"/>' +
        '<rect x="42" y="32" width="11" height="14" rx="2" fill="#e03131" stroke="#7f1d1d" stroke-width="1.4"/><path d="M45 32 v-3 h5 v3 M44 36 l7 7 M51 36 l-7 7" stroke="#7f1d1d" stroke-width="1.8" fill="none"/>');
    WORLD_SPRITES.npc_rita = npcComSinal(npcPessoa('#8a5a3b', '#f2c89b',
        '<path d="M23 16 Q24 7 32 7 Q40 7 41 16 L41 25 L38 25 Q39 13 32 12 Q25 13 26 25 L23 25 Z" fill="#3b2f2f"/>'),
        '<path d="M21 14 Q21 4 32 4 Q43 4 43 14 Z" fill="#f59e0b" stroke="#b45309" stroke-width="1.2"/><rect x="19" y="13" width="26" height="3.6" rx="1.8" fill="#b45309"/>' +
        '<circle cx="32" cy="9" r="2.6" fill="#fff7cc" stroke="#b45309" stroke-width="1.2"/>' +
        '<path d="M44 44 L52 28 M46 26 Q54 24 57 30 M46 26 Q40 28 39 34" stroke="#8a5a2b" stroke-width="2.6" fill="none" stroke-linecap="round"/>');
    /* Ícone da aba Importação: caminhão com caixa e seta de chegada. */
    WORLD_SPRITES.aba_importacao =
        '<rect x="4" y="22" width="30" height="24" rx="2" fill="#e8eef4" stroke="#8a94a6" stroke-width="2.2"/>' +
        '<path d="M34 46 V32 q0 -3 4 -3 h5 l8 9 q3 1 3 4 v4 h-4 a6 6 0 0 0 -12 0 h-4 Z" fill="#2b7fb8"/>' +
        '<circle cx="14" cy="49" r="5.5" fill="#171310"/><circle cx="44" cy="49" r="5.5" fill="#171310"/>' +
        '<path d="M10 12 h18 M22 6 l7 6 -7 6" fill="none" stroke="#f3c623" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>';
    /* Ícone da aba Encomendas: prancheta de pedido com moeda dourada. */
    WORLD_SPRITES.aba_encomendas =
        '<rect x="16" y="12" width="30" height="42" rx="4" fill="#fdf6e3" stroke="#b98d4f" stroke-width="2.4"/>' +
        '<rect x="24" y="7" width="14" height="9" rx="3" fill="#d4af37" stroke="#a8842a" stroke-width="1.6"/>' +
        '<path d="M22 26 h18 M22 33 h18 M22 40 h11" stroke="#8a5a3b" stroke-width="3" stroke-linecap="round"/>' +
        '<circle cx="44" cy="46" r="11" fill="#f3c623" stroke="#a8842a" stroke-width="2.4"/>' +
        '<text x="44" y="51" font-size="13" font-weight="bold" fill="#7a5c00" text-anchor="middle" font-family="sans-serif">S</text>';


    /* Logos de aliança (§60, 17/12/2026): brasões próprios tema do
       jogo p/ o dono escolher na galeria — escudo verde-escuro com
       borda dourada e o desenho do tema no centro. Sem emoji. */
    function brasaoAlianca(centro) {
        return '<path d="M32 4 L54 11 V30 Q54 50 32 60 Q10 50 10 30 V11 Z" fill="#0d2b18" stroke="#d4af37" stroke-width="3" stroke-linejoin="round"/>' +
            '<path d="M32 9 L49 14.5 V30 Q49 46 32 54.5 Q15 46 15 30 V14.5 Z" fill="#14532d" stroke="#f3c623" stroke-width="1.2"/>' +
            centro;
    }
    WORLD_SPRITES.aba_alianca = brasaoAlianca(
        '<path d="M24 42 Q24 28 36 22 Q38 36 27 43 Q25 43 24 42 Z" fill="#f3c623"/>' +
        '<path d="M25 41 Q30 33 35 24" fill="none" stroke="#a8842a" stroke-width="1.8" stroke-linecap="round"/>');
    WORLD_SPRITES.alianca_folha_dourada = brasaoAlianca(
        '<path d="M22 44 Q21 26 40 18 Q43 38 27 46 Q23 47 22 44 Z" fill="#f3c623" stroke="#a8842a" stroke-width="1.4"/>' +
        '<path d="M24 43 Q31 33 38 21" fill="none" stroke="#a8842a" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M24 43 Q21 48 18 50" fill="none" stroke="#d4af37" stroke-width="2.4" stroke-linecap="round"/>');
    WORLD_SPRITES.alianca_escudo = brasaoAlianca(
        '<path d="M32 16 L44 20 V31 Q44 42 32 48 Q20 42 20 31 V20 Z" fill="#d4af37" stroke="#a8842a" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path d="M32 21 L39 23.5 V31 Q39 38.5 32 42.5 Q25 38.5 25 31 V23.5 Z" fill="#14532d"/>' +
        '<path d="M32 25 L33.6 29.4 L38 29.6 L34.6 32.4 L35.8 36.8 L32 34.2 L28.2 36.8 L29.4 32.4 L26 29.6 L30.4 29.4 Z" fill="#f3c623"/>');
    WORLD_SPRITES.alianca_arvore = brasaoAlianca(
        '<rect x="29.5" y="34" width="5" height="13" rx="2" fill="#8a5a2b"/>' +
        '<circle cx="32" cy="25" r="11" fill="#22c55e"/><circle cx="23" cy="31" r="7.5" fill="#16a34a"/><circle cx="41" cy="31" r="7.5" fill="#4ade80"/>' +
        '<circle cx="27" cy="23" r="2.2" fill="#f3c623"/><circle cx="37" cy="28" r="2.2" fill="#f3c623"/><circle cx="32" cy="33" r="2.2" fill="#f3c623"/>');
    WORLD_SPRITES.alianca_rio = brasaoAlianca(
        '<path d="M18 24 Q25 18 32 24 T46 24" fill="none" stroke="#6ec1f5" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M18 34 Q25 28 32 34 T46 34" fill="none" stroke="#2b7fb8" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M18 44 Q25 38 32 44 T46 44" fill="none" stroke="#a8dcf9" stroke-width="4" stroke-linecap="round"/>');
    WORLD_SPRITES.alianca_sol = brasaoAlianca(
        '<g stroke="#f3c623" stroke-width="3.4" stroke-linecap="round"><line x1="32" y1="13" x2="32" y2="19"/><line x1="32" y1="45" x2="32" y2="51"/><line x1="13" y1="32" x2="19" y2="32"/><line x1="45" y1="32" x2="51" y2="32"/><line x1="19" y1="19" x2="23" y2="23"/><line x1="41" y1="41" x2="45" y2="45"/><line x1="45" y1="19" x2="41" y2="23"/><line x1="23" y1="41" x2="19" y2="45"/></g>' +
        '<circle cx="32" cy="32" r="10" fill="#f3c623" stroke="#d4af37" stroke-width="2"/>' +
        '<circle cx="28.5" cy="30" r="1.6" fill="#7a5c00"/><circle cx="35.5" cy="30" r="1.6" fill="#7a5c00"/>' +
        '<path d="M27 35 Q32 39 37 35" fill="none" stroke="#7a5c00" stroke-width="2" stroke-linecap="round"/>');
    WORLD_SPRITES.alianca_galinha = brasaoAlianca(
        '<ellipse cx="31" cy="36" rx="12" ry="9.5" fill="#fdf6e3"/>' +
        '<circle cx="41" cy="27" r="6" fill="#fdf6e3"/>' +
        '<circle cx="38" cy="20.5" r="3" fill="#e03131"/><circle cx="42.5" cy="20" r="3.2" fill="#e03131"/>' +
        '<path d="M46.5 27 L52 29 L46.5 31.5 Z" fill="#f39c12"/>' +
        '<circle cx="42.5" cy="26.5" r="1.5" fill="#222"/>' +
        '<path d="M20 32 Q14 26 15 19 Q22 22 24 29 Z" fill="#e8c07a"/>' +
        '<path d="M27 45 v4 M35 45 v4" stroke="#f39c12" stroke-width="2.4" stroke-linecap="round"/>');
    WORLD_SPRITES.alianca_vaca = brasaoAlianca(
        '<path d="M19 22 Q14 16 17 13 Q22 15 24 20 M45 22 Q50 16 47 13 Q42 15 40 20" fill="none" stroke="#e8c07a" stroke-width="3.4" stroke-linecap="round"/>' +
        '<rect x="19" y="19" width="26" height="26" rx="9" fill="#fdf6e3"/>' +
        '<path d="M19 28 Q26 24 29 30 Q25 36 19 34 Z" fill="#374151"/>' +
        '<ellipse cx="32" cy="39" rx="8.5" ry="6" fill="#f9a8d4"/>' +
        '<circle cx="28.5" cy="39" r="1.7" fill="#9d3a5f"/><circle cx="35.5" cy="39" r="1.7" fill="#9d3a5f"/>' +
        '<circle cx="26" cy="28" r="2" fill="#222"/><circle cx="38" cy="28" r="2" fill="#222"/>');
    WORLD_SPRITES.alianca_cidade = brasaoAlianca(
        '<rect x="17" y="30" width="9" height="17" fill="#cdd9e5"/><rect x="27.5" y="20" width="9" height="27" fill="#9fb2c8"/><rect x="38" y="26" width="8" height="21" fill="#2e4a6b"/>' +
        '<g fill="#f3c623"><rect x="20" y="34" width="3" height="3"/><rect x="30.5" y="25" width="3" height="3"/><rect x="30.5" y="31" width="3" height="3"/><rect x="40.5" y="31" width="3" height="3"/></g>' +
        '<rect x="15" y="47" width="34" height="3.4" rx="1.7" fill="#22c55e"/>');
    WORLD_SPRITES.alianca_trigo = brasaoAlianca(
        '<path d="M32 50 V26" stroke="#c98a1b" stroke-width="3" stroke-linecap="round"/>' +
        '<g fill="#f3c623"><ellipse cx="32" cy="19" rx="4.6" ry="8"/><ellipse cx="23" cy="26" rx="4" ry="7" transform="rotate(-30 23 26)"/><ellipse cx="41" cy="26" rx="4" ry="7" transform="rotate(30 41 26)"/><ellipse cx="23" cy="38" rx="4" ry="7" transform="rotate(-30 23 38)"/><ellipse cx="41" cy="38" rx="4" ry="7" transform="rotate(30 41 38)"/></g>');
    WORLD_SPRITES.alianca_moeda = brasaoAlianca(
        '<circle cx="32" cy="32" r="15" fill="#f3c623" stroke="#a8842a" stroke-width="2.6"/>' +
        '<circle cx="32" cy="32" r="11.5" fill="none" stroke="#d4af37" stroke-width="1.6"/>' +
        '<path d="M27 39 Q26 28 36 23 Q38 34 30 40 Q28 40.6 27 39 Z" fill="#14532d"/>' +
        '<path d="M28 38 Q31 32 35 25" fill="none" stroke="#f3c623" stroke-width="1.6" stroke-linecap="round"/>');
    WORLD_SPRITES.alianca_montanha = brasaoAlianca(
        '<path d="M14 47 L28 22 L36 34 L41 27 L50 47 Z" fill="#5b7a99" stroke="#3d5a76" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path d="M28 22 L32.5 29 L28 31.5 L24 28.5 Z" fill="#fdf6e3"/>' +
        '<circle cx="44" cy="19" r="4.6" fill="#f3c623"/>');
    WORLD_SPRITES.alianca_ponte = brasaoAlianca(
        '<path d="M15 42 Q32 26 49 42" fill="none" stroke="#d9b380" stroke-width="4.4" stroke-linecap="round"/>' +
        '<path d="M15 36 Q32 21 49 36" fill="none" stroke="#8a5a2b" stroke-width="2.6" stroke-linecap="round"/>' +
        '<g stroke="#8a5a2b" stroke-width="2.4" stroke-linecap="round"><line x1="21" y1="33" x2="21" y2="40"/><line x1="32" y1="29" x2="32" y2="36"/><line x1="43" y1="33" x2="43" y2="40"/></g>' +
        '<path d="M17 49 Q24 45 32 49 T47 49" fill="none" stroke="#6ec1f5" stroke-width="3.2" stroke-linecap="round"/>');

    /* Vida real (§63): algodão/tomate/flores, tecido/roupa/pizza/
       sorvete/buquê e as 6 construções novas — desenhos próprios. */
    WORLD_SPRITES.algodao = SHADOW +
        '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
        '<path d="M18 46 Q17 34 15 27 M32 46 Q32 32 32 22 M46 46 Q47 34 49 27" stroke="#3f7d3a" stroke-width="2.8" fill="none" stroke-linecap="round"/>' +
        '<g fill="#4c9a4c"><ellipse cx="21" cy="36" rx="6.4" ry="4" transform="rotate(-26 21 36)"/><ellipse cx="43" cy="36" rx="6.4" ry="4" transform="rotate(26 43 36)"/><ellipse cx="32" cy="30" rx="6.8" ry="4.2"/></g>' +
        '<g fill="#ffffff" stroke="#d8d8d8" stroke-width="1"><circle cx="15" cy="23" r="5.6"/><circle cx="32" cy="17" r="6.6"/><circle cx="49" cy="23" r="5.6"/></g>' +
        '<g fill="#f4f4f4"><circle cx="12" cy="20" r="3"/><circle cx="29" cy="13.6" r="3.4"/><circle cx="46" cy="20" r="3"/></g>';
    WORLD_SPRITES.tomate = SHADOW +
        '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
        '<path d="M16 46 V20 M32 46 V14 M48 46 V20" stroke="#8a5a2b" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M16 30 Q24 24 32 30 Q40 24 48 30 M16 38 Q24 33 32 38 Q40 33 48 38" stroke="#3f9e4d" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
        '<g fill="#57b368"><ellipse cx="22" cy="22" rx="6.4" ry="3.8" transform="rotate(-24 22 22)"/><ellipse cx="42" cy="22" rx="6.4" ry="3.8" transform="rotate(24 42 22)"/><ellipse cx="32" cy="16" rx="6.8" ry="4"/></g>' +
        '<g fill="#e03131" stroke="#b02020" stroke-width="1.2"><circle cx="20" cy="34" r="5.4"/><circle cx="32" cy="40" r="6"/><circle cx="44" cy="34" r="5.4"/><circle cx="26" cy="27" r="4.4"/><circle cx="39" cy="27" r="4.4"/></g>' +
        '<g fill="#ffb3b3"><circle cx="18" cy="32" r="1.6"/><circle cx="30" cy="38" r="1.8"/><circle cx="42" cy="32" r="1.6"/></g>';
    WORLD_SPRITES.flores = SHADOW +
        '<rect x="8" y="46" width="48" height="9" rx="3" fill="#6b4423"/>' +
        '<path d="M16 46 Q15 36 14 29 M26 46 Q26 34 26 24 M38 46 Q38 34 38 24 M48 46 Q49 36 50 29" stroke="#3f9e4d" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
        '<g><circle cx="14" cy="25" r="5.6" fill="#f28bb4"/><circle cx="26" cy="19" r="6.4" fill="#e03131"/><circle cx="38" cy="19" r="6.4" fill="#f3c623"/><circle cx="50" cy="25" r="5.6" fill="#a855f7"/><circle cx="32" cy="29" r="5" fill="#ff8a5c"/></g>' +
        '<g fill="#fff7d6"><circle cx="14" cy="25" r="2"/><circle cx="26" cy="19" r="2.3"/><circle cx="38" cy="19" r="2.3"/><circle cx="50" cy="25" r="2"/><circle cx="32" cy="29" r="1.8"/></g>';
    WORLD_SPRITES.tecido = SHADOW +
        '<rect x="14" y="18" width="36" height="34" rx="3" fill="#7fb3d9"/>' +
        '<path d="M14 26 h36 M14 34 h36 M14 42 h36" stroke="#5b8db8" stroke-width="2.4"/>' +
        '<path d="M22 18 v34 M32 18 v34 M42 18 v34" stroke="#a8cdea" stroke-width="2.4"/>' +
        '<rect x="14" y="18" width="36" height="34" rx="3" fill="none" stroke="#3d6b8f" stroke-width="1.8"/>' +
        '<path d="M14 52 q4 4 9 0 q4 4 9 0 q4 4 9 0 q4 4 9 0" fill="none" stroke="#3d6b8f" stroke-width="1.8"/>';
    WORLD_SPRITES.roupa = SHADOW +
        '<path d="M24 14 L14 20 L19 30 L23 27 V52 a2 2 0 0 0 2 2 h14 a2 2 0 0 0 2 -2 V27 L45 30 L50 20 L40 14 Q32 20 24 14 Z" fill="#2f9e63" stroke="#1f7a4d" stroke-width="1.8" stroke-linejoin="round"/>' +
        '<path d="M24 14 Q32 20 40 14 Q36 22 32 22 Q28 22 24 14 Z" fill="#1f7a4d"/>' +
        '<path d="M23 44 h18" stroke="#d4af37" stroke-width="3"/>' +
        '<circle cx="32" cy="33" r="4.6" fill="#f3c623" stroke="#a8842a" stroke-width="1.4"/>' +
        '<path d="M29.4 35.4 Q29 30 33.6 28 Q34.4 33 31 35.8 Z" fill="#14532d"/>';
    WORLD_SPRITES.pizza = SHADOW +
        '<circle cx="32" cy="34" r="21" fill="#e8b45a" stroke="#c98a1b" stroke-width="2"/>' +
        '<circle cx="32" cy="34" r="17" fill="#f6d47c"/>' +
        '<g fill="#e03131"><circle cx="24" cy="27" r="4"/><circle cx="39" cy="25" r="4"/><circle cx="32" cy="38" r="4.4"/><circle cx="22" cy="41" r="3.6"/><circle cx="43" cy="40" r="3.6"/></g>' +
        '<g fill="#3f9e4d"><ellipse cx="31" cy="28" rx="3.4" ry="2"/><ellipse cx="40" cy="33" rx="3.4" ry="2" transform="rotate(30 40 33)"/><ellipse cx="25" cy="36" rx="3.4" ry="2" transform="rotate(-30 25 36)"/></g>' +
        '<path d="M32 17 V51 M15 34 H49" stroke="#e8b45a" stroke-width="1.6" opacity="0.7"/>';
    WORLD_SPRITES.sorvete = SHADOW +
        '<polygon points="22,32 42,32 32,56" fill="#d9a84e" stroke="#b98d4f" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path d="M25 38 l9 6 M39 38 l-9 6 M28 45 l6 4 M36 45 l-6 4" stroke="#b98d4f" stroke-width="1.4"/>' +
        '<circle cx="32" cy="24" r="12" fill="#f9a8d4"/>' +
        '<circle cx="23" cy="30" r="7.4" fill="#fbcfe8"/><circle cx="41" cy="30" r="7.4" fill="#f472b6"/>' +
        '<circle cx="32" cy="11" r="4" fill="#e03131"/><path d="M32 8 Q35 4 38 5" stroke="#3f7d3a" stroke-width="2" fill="none" stroke-linecap="round"/>' +
        '<circle cx="27" cy="20" r="2.4" fill="#fff" opacity="0.75"/>';
    WORLD_SPRITES.buque_flores = SHADOW +
        '<polygon points="20,30 44,30 34,56 30,56" fill="#f3e2c7" stroke="#c9a86a" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path d="M20 30 L32 44 L44 30" fill="none" stroke="#c9a86a" stroke-width="1.6"/>' +
        '<rect x="28" y="42" width="8" height="5" rx="2" fill="#e03131"/>' +
        '<g><circle cx="21" cy="24" r="6" fill="#f28bb4"/><circle cx="32" cy="17" r="7" fill="#e03131"/><circle cx="43" cy="24" r="6" fill="#f3c623"/><circle cx="26" cy="28" r="5" fill="#a855f7"/><circle cx="38" cy="28" r="5" fill="#ff8a5c"/></g>' +
        '<g fill="#fff7d6"><circle cx="21" cy="24" r="2.1"/><circle cx="32" cy="17" r="2.5"/><circle cx="43" cy="24" r="2.1"/></g>' +
        '<g fill="#57b368"><ellipse cx="16" cy="31" rx="5" ry="2.8" transform="rotate(-30 16 31)"/><ellipse cx="48" cy="31" rx="5" ry="2.8" transform="rotate(30 48 31)"/></g>';
    WORLD_SPRITES.fabrica_textil = SHADOW +
        '<polygon points="10,34 32,22 54,34 54,54 10,54" fill="#e8eef4"/>' +
        '<polygon points="32,22 54,34 54,54 32,54" fill="#c9d6e2"/>' +
        '<polygon points="6,34 32,18 58,34 32,50" fill="#5b8db8"/>' +
        '<polygon points="32,18 58,34 32,50" fill="#3d6b8f"/>' +
        '<rect x="42" y="10" width="7" height="16" fill="#9fb2c8"/><rect x="40" y="8" width="11" height="4" rx="1.6" fill="#5b7a99"/>' +
        '<circle cx="45.5" cy="5" r="3" fill="#e8eef4" opacity="0.9"/>' +
        '<rect x="27" y="42" width="10" height="12" rx="1" fill="#6b4423"/>' +
        '<rect x="14" y="40" width="10" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
        '<circle cx="19" cy="44" r="3" fill="#ffffff" stroke="#d8d8d8"/>' +
        '<rect x="40" y="40" width="10" height="8" fill="#bfe3f5" stroke="#8a5a2b" stroke-width="1"/>' +
        '<path d="M42 46 h6 M42 43.4 h6" stroke="#7fb3d9" stroke-width="1.8"/>';
    WORLD_SPRITES.loja_roupas = SHADOW +
        '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#fdf2f8"/>' +
        '<polygon points="32,20 52,32 52,54 32,54" fill="#f5d9e8"/>' +
        '<polygon points="6,32 32,16 58,32 32,48" fill="#c2457e"/>' +
        '<polygon points="32,16 58,32 32,48" fill="#9c3365"/>' +
        '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
        '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#c2457e"/>' +
        '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
        '<rect x="14" y="41" width="11" height="11" fill="#dff3e4" stroke="#8a5a2b" stroke-width="1"/>' +
        '<path d="M19.5 43 l-3 2.4 1.4 2.6 1.1 -.8 v4 h2 v-4 l1.1 .8 1.4 -2.6 Z" fill="#2f9e63"/>' +
        '<rect x="39" y="41" width="11" height="11" fill="#dff3e4" stroke="#8a5a2b" stroke-width="1"/>' +
        '<path d="M44.5 43 l-3 2.4 1.4 2.6 1.1 -.8 v4 h2 v-4 l1.1 .8 1.4 -2.6 Z" fill="#f3c623"/>' +
        '<circle cx="32" cy="13" r="8" fill="#ffffff" stroke="#d4af37" stroke-width="1.8"/>' +
        '<path d="M32 8.6 l-4.6 3.6 1.8 3.2 1.3 -1 v5 h3 v-5 l1.3 1 1.8 -3.2 Z" fill="#c2457e"/>';
    WORLD_SPRITES.pizzaria = SHADOW +
        '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#fdf0e0"/>' +
        '<polygon points="32,20 52,32 52,54 32,54" fill="#f2d9b8"/>' +
        '<polygon points="6,32 32,16 58,32 32,48" fill="#b3402e"/>' +
        '<polygon points="32,16 58,32 32,48" fill="#8e2f24"/>' +
        '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
        '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#b3402e"/>' +
        '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
        '<rect x="15" y="42" width="9" height="9" fill="#ffe9c9" stroke="#8a5a2b" stroke-width="1"/>' +
        '<rect x="40" y="42" width="9" height="9" fill="#ffe9c9" stroke="#8a5a2b" stroke-width="1"/>' +
        '<circle cx="32" cy="12" r="8.6" fill="#e8b45a" stroke="#c98a1b" stroke-width="1.8"/>' +
        '<circle cx="32" cy="12" r="6.4" fill="#f6d47c"/>' +
        '<g fill="#e03131"><circle cx="29" cy="10" r="1.9"/><circle cx="35.4" cy="11" r="1.9"/><circle cx="32" cy="15" r="1.9"/></g>';
    WORLD_SPRITES.sorveteria = SHADOW +
        '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#fdf2f8"/>' +
        '<polygon points="32,20 52,32 52,54 32,54" fill="#f5d9e8"/>' +
        '<polygon points="6,32 32,16 58,32 32,48" fill="#7fb3d9"/>' +
        '<polygon points="32,16 58,32 32,48" fill="#5b8db8"/>' +
        '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
        '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#7fb3d9"/>' +
        '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
        '<rect x="14" y="41" width="11" height="11" fill="#e3f2fd" stroke="#8a5a2b" stroke-width="1"/>' +
        '<polygon points="17,47 22,47 19.5,52" fill="#d9a84e"/><circle cx="19.5" cy="45" r="3" fill="#f9a8d4"/>' +
        '<rect x="39" y="41" width="11" height="11" fill="#e3f2fd" stroke="#8a5a2b" stroke-width="1"/>' +
        '<polygon points="42,47 47,47 44.5,52" fill="#d9a84e"/><circle cx="44.5" cy="45" r="3" fill="#a7e08a"/>' +
        '<polygon points="27,14 37,14 32,24" fill="#d9a84e" stroke="#b98d4f" stroke-width="1.2"/>' +
        '<circle cx="32" cy="10" r="6" fill="#f9a8d4"/><circle cx="32" cy="4.6" r="2.2" fill="#e03131"/>';
    WORLD_SPRITES.floricultura = SHADOW +
        '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#f4fbf2"/>' +
        '<polygon points="32,20 52,32 52,54 32,54" fill="#dcefd6"/>' +
        '<polygon points="6,32 32,16 58,32 32,48" fill="#3f9e4d"/>' +
        '<polygon points="32,16 58,32 32,48" fill="#2f7a3d"/>' +
        '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
        '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#3f9e4d"/>' +
        '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
        '<g><circle cx="18" cy="46" r="3.4" fill="#e03131"/><circle cx="23" cy="48" r="3" fill="#f3c623"/><circle cx="41" cy="48" r="3" fill="#f28bb4"/><circle cx="46" cy="46" r="3.4" fill="#a855f7"/></g>' +
        '<path d="M15 52 h11 M38 52 h11" stroke="#8a5a2b" stroke-width="2.4" stroke-linecap="round"/>' +
        '<circle cx="32" cy="12" r="7.6" fill="#f28bb4" stroke="#d4af37" stroke-width="1.8"/>' +
        '<circle cx="32" cy="12" r="3" fill="#fff7d6"/>' +
        '<g fill="#57b368"><ellipse cx="24" cy="17" rx="4.4" ry="2.6" transform="rotate(-30 24 17)"/><ellipse cx="40" cy="17" rx="4.4" ry="2.6" transform="rotate(30 40 17)"/></g>';
    WORLD_SPRITES.pet_shop = SHADOW +
        '<polygon points="12,32 32,20 52,32 52,54 12,54" fill="#fff7e8"/>' +
        '<polygon points="32,20 52,32 52,54 32,54" fill="#f2e2c4"/>' +
        '<polygon points="6,32 32,16 58,32 32,48" fill="#e08a2e"/>' +
        '<polygon points="32,16 58,32 32,48" fill="#b96f1e"/>' +
        '<rect x="12" y="32" width="40" height="7" fill="#fff"/>' +
        '<path d="M12 32 h8 l-2 7 h-6 Z M28 32 h8 l-2 7 h-6 Z M44 32 h8 l-2 7 h-6 Z" fill="#e08a2e"/>' +
        '<rect x="28" y="42" width="9" height="12" rx="1" fill="#6b4423"/>' +
        '<rect x="14" y="41" width="11" height="11" fill="#dff3e4" stroke="#8a5a2b" stroke-width="1"/>' +
        '<circle cx="19.5" cy="47" r="3.4" fill="#f0a35e"/><path d="M16.6 44.4 l-1 -3 3 1.6 M22.4 44.4 l1 -3 -3 1.6" fill="#f0a35e"/>' +
        '<rect x="39" y="41" width="11" height="11" fill="#dff3e4" stroke="#8a5a2b" stroke-width="1"/>' +
        '<circle cx="44.5" cy="47" r="3.4" fill="#c98d5f"/><ellipse cx="41.2" cy="45" rx="1.7" ry="3" fill="#8a5a2b"/><ellipse cx="47.8" cy="45" rx="1.7" ry="3" fill="#8a5a2b"/>' +
        '<circle cx="32" cy="12" r="8" fill="#ffffff" stroke="#d4af37" stroke-width="1.8"/>' +
        '<g fill="#e08a2e"><ellipse cx="32" cy="14.6" rx="3.6" ry="2.8"/><circle cx="26.6" cy="10.4" r="1.9"/><circle cx="30" cy="8.4" r="1.9"/><circle cx="34" cy="8.4" r="1.9"/><circle cx="37.4" cy="10.4" r="1.9"/></g>';
    WORLD_SPRITES.semente_algodao = sementePacote('#e8eef4',
        '<circle cx="32" cy="37" r="4.8" fill="#ffffff" stroke="#d8d8d8"/><circle cx="28" cy="34" r="2.8" fill="#ffffff"/>');
    WORLD_SPRITES.semente_tomate = sementePacote('#e03131',
        '<circle cx="32" cy="38" r="4.8" fill="#ffffff"/><path d="M32 33.4 q1 -2.4 3.4 -3" stroke="#3f9e4d" stroke-width="1.8" fill="none" stroke-linecap="round"/>');
    WORLD_SPRITES.semente_flores = sementePacote('#f28bb4',
        '<circle cx="32" cy="37" r="4.8" fill="#ffffff"/><circle cx="32" cy="37" r="2.1" fill="#f3c623"/>');

    function worldSprite(id, tamanho, estilo) {
        var inner = WORLD_SPRITES[id];
        if (!inner) {
            inner = '<circle cx="32" cy="32" r="24" fill="#2a3345" stroke="#d4af37" stroke-width="2"/>' +
                '<text x="32" y="42" font-size="26" font-weight="bold" fill="#f3c623" text-anchor="middle" font-family="sans-serif">?</text>';
        }
        var px = tamanho || 64;
        return '<svg class="world-svg" viewBox="0 0 64 64" width="' + px + '" height="' + px +
            '"' + (estilo ? ' style="' + estilo + '"' : '') +
            ' aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' + inner + '</svg>';
    }

    function worldSpriteIds() { return Object.keys(WORLD_SPRITES); }

    global.worldSprite = worldSprite;
    global.worldSpriteIds = worldSpriteIds;
})(typeof window !== 'undefined' ? window : this);
