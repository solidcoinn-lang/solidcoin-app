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

    var WORLD_SPRITES = {
        /* ------------------------- TERRENO / ÁGUA ------------------------- */
        estrada:
            '<polygon points="32,24 58,38 32,52 6,38" fill="#4a4f59"/>' +
            '<polygon points="32,27 54,38 32,49 10,38" fill="#5b606c"/>' +
            '<line x1="12" y1="38" x2="52" y2="38" stroke="#f5f5f5" stroke-width="2.5" stroke-dasharray="6 5" stroke-linecap="round"/>' +
            '<polygon points="32,24 58,38 32,52 6,38" fill="none" stroke="#2f333b" stroke-width="1.5"/>',
        rio:
            '<path d="M6 34 Q14 26 22 34 T38 34 T54 34 L58 44 Q50 50 42 44 T26 44 T10 44 Z" fill="#2b7fb8"/>' +
            '<path d="M8 38 Q16 33 24 38 T40 38 T56 38" fill="none" stroke="#7fd4ff" stroke-width="2" stroke-linecap="round"/>' +
            '<path d="M12 45 Q20 41 28 45 T44 45" fill="none" stroke="#a8dcf9" stroke-width="1.8" stroke-linecap="round" opacity="0.8"/>' +
            '<circle cx="48" cy="30" r="2" fill="#d8f1ff"/><circle cx="16" cy="30" r="1.6" fill="#d8f1ff"/>',
        lago:
            '<ellipse cx="32" cy="42" rx="26" ry="12" fill="#2b7fb8"/>' +
            '<ellipse cx="32" cy="40" rx="22" ry="9" fill="#3d9bd4"/>' +
            '<path d="M14 40 Q22 36 30 40 T50 40" fill="none" stroke="#a8dcf9" stroke-width="2" stroke-linecap="round"/>' +
            '<path d="M18 46 Q26 43 34 46" fill="none" stroke="#7fd4ff" stroke-width="1.8" stroke-linecap="round"/>' +
            '<ellipse cx="46" cy="44" rx="7" ry="3" fill="#3f9e4d"/>' +
            '<circle cx="46" cy="41" r="2.4" fill="#f472b6"/><circle cx="44" cy="42.5" r="1.4" fill="#fbcfe8"/>' +
            '<path d="M12 34 q2 -8 4 0 M18 32 q2 -8 4 0" stroke="#57b368" stroke-width="2" fill="none" stroke-linecap="round"/>',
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

        /* ------------------------- OUTROS ITENS ------------------------- */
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

        /* ------------------------- TRABALHADORES E CAMINHÃO ------------------------- */
        trabalhador:
            '<ellipse cx="32" cy="58" rx="12" ry="2.5" fill="rgba(0,0,0,0.25)"/>' +
            '<path d="M26 56 l-2 -14 M38 56 l2 -14" stroke="#2a3345" stroke-width="4" stroke-linecap="round"/>' +
            '<rect x="24" y="30" width="16" height="16" rx="3" fill="#f97316"/>' +
            '<rect x="24" y="36" width="16" height="3" fill="#f3c623"/>' +
            '<path d="M24 34 L16 44 M40 34 L48 44" stroke="#f97316" stroke-width="4" stroke-linecap="round"/>' +
            '<circle cx="32" cy="22" r="8" fill="#f2c9a0"/>' +
            '<path d="M24 21 a8 8 0 0 1 16 0 l-1 -3 a8 6 0 0 0 -14 0 Z" fill="#f3c623"/>' +
            '<rect x="22" y="19" width="20" height="3.5" rx="1.5" fill="#d4af37"/>' +
            '<circle cx="29" cy="22" r="1.3" fill="#1a1a1a"/><circle cx="35" cy="22" r="1.3" fill="#1a1a1a"/>',
        trabalhadora:
            '<ellipse cx="32" cy="58" rx="12" ry="2.5" fill="rgba(0,0,0,0.25)"/>' +
            '<path d="M26 56 l-2 -14 M38 56 l2 -14" stroke="#2a3345" stroke-width="4" stroke-linecap="round"/>' +
            '<rect x="24" y="30" width="16" height="16" rx="3" fill="#0ea5a5"/>' +
            '<rect x="24" y="36" width="16" height="3" fill="#f3c623"/>' +
            '<path d="M24 34 L16 44 M40 34 L48 44" stroke="#0ea5a5" stroke-width="4" stroke-linecap="round"/>' +
            '<circle cx="32" cy="22" r="8" fill="#f2c9a0"/>' +
            '<path d="M24 21 a8 8 0 0 1 16 0 l-1 -3 a8 6 0 0 0 -14 0 Z" fill="#f3c623"/>' +
            '<rect x="22" y="19" width="20" height="3.5" rx="1.5" fill="#d4af37"/>' +
            '<circle cx="29" cy="22" r="1.3" fill="#1a1a1a"/><circle cx="35" cy="22" r="1.3" fill="#1a1a1a"/>' +
            '<circle cx="40" cy="14" r="3.5" fill="#5d3617"/>',
        trabalhador2:
            '<ellipse cx="32" cy="58" rx="12" ry="2.5" fill="rgba(0,0,0,0.25)"/>' +
            '<path d="M26 56 l-2 -14 M38 56 l2 -14" stroke="#2a3345" stroke-width="4" stroke-linecap="round"/>' +
            '<rect x="24" y="30" width="16" height="16" rx="3" fill="#22c55e"/>' +
            '<rect x="24" y="36" width="16" height="3" fill="#f3c623"/>' +
            '<path d="M24 34 L16 44 M40 34 L48 44" stroke="#22c55e" stroke-width="4" stroke-linecap="round"/>' +
            '<circle cx="32" cy="22" r="8" fill="#e8b88a"/>' +
            '<path d="M24 21 a8 8 0 0 1 16 0 l-1 -3 a8 6 0 0 0 -14 0 Z" fill="#f3c623"/>' +
            '<rect x="22" y="19" width="20" height="3.5" rx="1.5" fill="#d4af37"/>' +
            '<circle cx="29" cy="22" r="1.3" fill="#1a1a1a"/><circle cx="35" cy="22" r="1.3" fill="#1a1a1a"/>' +
            '<path d="M28 27 q4 2 8 0" stroke="#5d3617" stroke-width="2" fill="none" stroke-linecap="round"/>',
        caminhao:
            '<ellipse cx="32" cy="56" rx="24" ry="3" fill="rgba(0,0,0,0.25)"/>' +
            '<rect x="6" y="24" width="30" height="22" rx="2" fill="#f5f0e6"/>' +
            '<rect x="6" y="24" width="30" height="22" rx="2" fill="none" stroke="#d8cdb8" stroke-width="1.5"/>' +
            '<rect x="6" y="30" width="30" height="5" fill="#d4af37"/>' +
            '<circle cx="21" cy="38" r="5" fill="none" stroke="#d4af37" stroke-width="2"/>' +
            '<path d="M36 30 h10 l7 8 v8 h-17 Z" fill="#2b6cb0"/>' +
            '<polygon points="38,32 46,32 51,39 38,39" fill="#bfe3f5"/>' +
            '<circle cx="16" cy="48" r="6" fill="#2b2b2b"/><circle cx="16" cy="48" r="2.5" fill="#9fb2c8"/>' +
            '<circle cx="30" cy="48" r="6" fill="#2b2b2b"/><circle cx="30" cy="48" r="2.5" fill="#9fb2c8"/>' +
            '<circle cx="48" cy="48" r="6" fill="#2b2b2b"/><circle cx="48" cy="48" r="2.5" fill="#9fb2c8"/>' +
            '<circle cx="55" cy="40" r="2" fill="#f3c623"/>',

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
            '<path d="M32 24 a6 6 0 1 1 -0.1 0 M32 30 L32 40" fill="#e03131" stroke="#e03131" stroke-width="2"/>'
    };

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
