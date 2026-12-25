require('dotenv').config();
const express = require("express");
const mongoose = require('mongoose');
const bodyParser = require("body-parser");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const path = require("path");
const crypto = require('crypto');
const fs = require('fs');
const EfiPay = require('sdk-node-apis-efi');
const { OAuth2Client } = require('google-auth-library'); 

// =========================================================================
// --- INTEGRAÇÃO WEB3 REDE CELO (MINIPAY USDC + SOLIDCOIN SLC + SOLIDNFT) ---
// =========================================================================
let celoProvider = null;
let celoWallet = null;     // Carteira para saques MiniPay (USDC/cUSD/USDT)
let nftAdminWallet = null; // Carteira Admin criadora do contrato SolidNFT
let usdcContract = null;
let slcContract = null;
let solidNftContract = null;

const SOLIDCOIN_CELO_ADDRESS = "0x6Ff689e75DD0f49375A2932E44354DD3271586f6";
const SOLIDNFT_CELO_ADDRESS = "0x4340C2751F443B846262B99EE4f572Bc8784cC65";
const CRIADOR_SOLIDNFT_ESPERADO = "0x414589C91d29AAe97402885Ce9D8977eF0b9F67B";
const CARTEIRA_PROJETO_LIQUIDEZ = "0x414589C91d29AAe97402885Ce9D8977eF0b9F67B";

// Aceita tanto Frase de Recuperação (12 palavras) quanto Chave Privada (0x...)
function carregarCarteiraCelo(valorInput, provider, enderecoAlvo = null) {
    if (!valorInput) return null;
    const { ethers } = require('ethers');
    const limpo = valorInput.trim().replace(/^['"]|['"]$/g, '').replace(/\s+/g, ' ');

    if (limpo.includes(' ')) {
        for (let i = 0; i < 10; i++) {
            try {
                const caminho = `m/44'/60'/0'/0/${i}`;
                let w = null;
                if (ethers.HDNodeWallet && ethers.Mnemonic) {
                    const mnemonic = ethers.Mnemonic.fromPhrase(limpo);
                    w = ethers.HDNodeWallet.fromMnemonic(mnemonic, caminho).connect(provider);
                } else if (ethers.Wallet && ethers.Wallet.fromMnemonic) {
                    w = ethers.Wallet.fromMnemonic(limpo, caminho).connect(provider);
                } else if (i === 0 && ethers.Wallet && ethers.Wallet.fromPhrase) {
                    w = ethers.Wallet.fromPhrase(limpo).connect(provider);
                }
                if (w && (!enderecoAlvo || w.address.toLowerCase() === enderecoAlvo.toLowerCase())) {
                    return w;
                }
            } catch (e) {}
        }
        return (ethers.Wallet.fromPhrase ? ethers.Wallet.fromPhrase(limpo) : ethers.Wallet.fromMnemonic(limpo)).connect(provider);
    } else {
        const pk = limpo.startsWith('0x') ? limpo : `0x${limpo}`;
        return new ethers.Wallet(pk, provider);
    }
}

try {
    const { ethers } = require('ethers');
    celoProvider = ethers.JsonRpcProvider 
        ? new ethers.JsonRpcProvider('https://forno.celo.org') 
        : new ethers.providers.JsonRpcProvider('https://forno.celo.org');
    
    // 1. Configura a carteira da MiniPay para saques
    if (process.env.MINIPAY_SEED_PHRASE) {
        celoWallet = carregarCarteiraCelo(process.env.MINIPAY_SEED_PHRASE, celoProvider);
    } else if (process.env.MINIPAY_PRIVATE_KEY) {
        celoWallet = carregarCarteiraCelo(process.env.MINIPAY_PRIVATE_KEY, celoProvider);
    }

    // 2. Configura a carteira Admin do SolidNFT
    const chaveOuFraseNft = process.env.NFT_ADMIN_PRIVATE_KEY || process.env.NFT_ADMIN_SEED_PHRASE;
    if (chaveOuFraseNft) {
        nftAdminWallet = carregarCarteiraCelo(chaveOuFraseNft, celoProvider, CRIADOR_SOLIDNFT_ESPERADO);
    } else if (process.env.MINIPAY_SEED_PHRASE) {
        nftAdminWallet = carregarCarteiraCelo(process.env.MINIPAY_SEED_PHRASE, celoProvider, CRIADOR_SOLIDNFT_ESPERADO);
    } else if (celoWallet) {
        nftAdminWallet = celoWallet;
    }

    const erc20Abi = [
        "function transfer(address to, uint256 value) public returns (bool)",
        "function balanceOf(address owner) view returns (uint256)",
        "function allowance(address owner, address spender) view returns (uint256)"
    ];
    const solidNftAbi = [
        "function adminMintComum(address usuario, string memory linkExato) public",
        "function adminMintIncomum(address usuario, string memory linkExato) public",
        "function adminMintRaro(address usuario, string memory linkExato) public",
        "function adminMintLendario(address usuario, string memory linkExato) public",
        "function adminWallet() view returns (address)"
    ];

    if (celoWallet) {
        const USDC_ADDRESS = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C";
        usdcContract = new ethers.Contract(USDC_ADDRESS, erc20Abi, celoWallet);
        console.log(`✅ Carteira MiniPay Saques (${celoWallet.address}) conectada!`);
    }

    if (nftAdminWallet) {
        slcContract = new ethers.Contract(SOLIDCOIN_CELO_ADDRESS, erc20Abi, nftAdminWallet);
        solidNftContract = new ethers.Contract(SOLIDNFT_CELO_ADDRESS, solidNftAbi, nftAdminWallet);
        console.log(`✅ Carteira Admin SolidNFT (${nftAdminWallet.address}) conectada!`);
    }
} catch (error) {
    console.error("⚠️ Aviso: Erro ao configurar carteiras Celo:", error.message);
}

// =========================================================================
// --- INTEGRAÇÃO EFÍ (API PIX) E GOOGLE AUTH ---
// =========================================================================
const isSandbox = process.env.EFI_ENV !== 'producao';
console.log(`🌍 MODO EFÍ: ${isSandbox ? 'HOMOLOGAÇÃO (TESTES)' : 'PRODUÇÃO (REAL)'}`);

let googleClient = null;
if (process.env.GOOGLE_CLIENT_ID) {
    googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
}

let certPathPF = path.join(__dirname, 'certificado.p12');
if (process.env.EFI_CERT_BASE64) {
    certPathPF = path.join(__dirname, 'certificado_render_pf.p12');
    try { fs.writeFileSync(certPathPF, Buffer.from(process.env.EFI_CERT_BASE64, 'base64')); } catch (err) {}
}

const efipayPF = new EfiPay({
    sandbox: isSandbox, client_id: process.env.EFI_CLIENT_ID, client_secret: process.env.EFI_CLIENT_SECRET, certificate: certPathPF
});

let certPathPJ = path.join(__dirname, 'certificado_pj.p12'); 
if (process.env.EFI_CERT_BASE64_PJ) {
    certPathPJ = path.join(__dirname, 'certificado_render_pj.p12');
    try { fs.writeFileSync(certPathPJ, Buffer.from(process.env.EFI_CERT_BASE64_PJ, 'base64')); } catch (err) {}
}

let efipayPJ = null;
if (process.env.EFI_CLIENT_ID_PJ && process.env.EFI_CLIENT_SECRET_PJ && process.env.EFI_CERT_BASE64_PJ) {
    efipayPJ = new EfiPay({
        sandbox: isSandbox, client_id: process.env.EFI_CLIENT_ID_PJ, client_secret: process.env.EFI_CLIENT_SECRET_PJ, certificate: certPathPJ
    });
}

// =========================================================================
const User = require('./models/User');
const Product = require('./models/Product');
const Transaction = require('./models/Transaction');
const Withdrawal = require('./models/Withdrawal');
const GiftCardOrder = require('./models/GiftCardOrder');
const RechargeOrder = require('./models/RechargeOrder'); 
const SolidCoinGiftCard = require('./models/SolidCoinGiftCard');
const Deposit = require('./models/Deposit');
const SocioOrder = require('./models/SocioOrder'); 
const PixWithdrawal = require('./models/PixWithdrawal');
const WorldProfile = require('./models/WorldProfile');
const WorldInventory = require('./models/WorldInventory');
const WorldProduction = require('./models/WorldProduction');
const WorldTreasury = require('./models/WorldTreasury');
const WorldReward = require('./models/WorldReward');
const WorldListing = require('./models/WorldListing');
const WorldMarketTrade = require('./models/WorldMarketTrade');
const WorldMission = require('./models/WorldMission');
const WorldPlayerMission = require('./models/WorldPlayerMission');
const WorldEvent = require('./models/WorldEvent');
const WorldAlliance = require('./models/WorldAlliance');
const WorldEncomenda = require('./models/WorldEncomenda');
const WorldEncomendaConfig = require('./models/WorldEncomendaConfig');
const WorldAllianceHelp = require('./models/WorldAllianceHelp');
const WorldAllianceMission = require('./models/WorldAllianceMission');
const SolidCredPerfil = require('./models/SolidCredPerfil');
const SolidCredEmprestimo = require('./models/SolidCredEmprestimo');
const investimentosRoutes = require('./routes/investimentos'); 

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_EMAIL = "solidcoinn@gmail.com";

app.set('trust proxy', 1);

const STAKING_REWARD_RATE_MONTHLY = 0.05; 
const WHALE_THRESHOLD = 1000000; 
const WHALE_YIELD_PER_DAY = 200;
const CUSTO_RECARGA_NFT = 10; 

// --- CONFIGURAÇÕES ECONÔMICAS DO JOGO SOLIDCRUSH SAGA ---
const GAME_MAX_LEVEL = 1000;
const GAME_POINTS_TARGET = 1000000; 
const GAME_SC_REWARD = 1000;        
const GAME_MAX_LIVES = 5;           
const GAME_REFILL_COST_SC = 50;     
const GAME_BOOSTER_MOVES_COST = 20; 

// =========================================================================
// --- CONFIGURAÇÕES DO JOGO SOLIDWORLD (CONSTRUÇÃO DE MUNDO) ---
// Catálogo é a FONTE ÚNICA da verdade: preço, nível mínimo, XP e produção
// vivem aqui no servidor. O navegador só envia itemId + coordenadas.
// Economia ancorada nos valores da plataforma: bônus de cadastro 250 SC,
// NFT mais barato 1.600 SC, staking 5% ao mês, cotação ~143 SC = R$ 1,00.
// Produção devolve ~preço/150 SC por dia; teto de 100 SC/dia por usuário.
// =========================================================================
const WORLD_HARVEST_CYCLE_MS = 24 * 60 * 60 * 1000; // 1 ciclo de produção = 24h
const WORLD_DAILY_HARVEST_CAP_SC = 100;             // teto de colheita por dia/usuário
const WORLD_HARVEST_XP = 5;                         // XP ganho por item colhido

// itemId: { nome, emoji, precoSC, nivelMin, xp, producaoSC (por ciclo de 24h; 0 = não produz),
//   precisaAgua, raridade (chave de WORLD_RARITY),
//   producaoRecurso: { inventario: 'recursos'|'produtos', chave, quantidade } por ciclo —
//   creditado no inventário na colheita, EM VEZ DE (trigo/minas) ou ALÉM DE (demais) SC.
//   A galinha é caso especial: consome 1 ração do inventário na colheita e gera +2 ovos (ver /colher). }
const WORLD_ITEMS = {
    estrada:      { nome: 'Estrada',            emoji: '🛣️', preco: 25,   nivelMin: 1,  xp: 5,    producao: 0, precisaAgua: false, raridade: 'comum' },
    arvore:       { nome: 'Árvore',             emoji: '🌳', preco: 30,   nivelMin: 1,  xp: 10,   producao: 1, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'madeira', quantidade: 2 } },
    galinha:      { nome: 'Galinha',            emoji: '🐔', preco: 40,   nivelMin: 1,  xp: 10,   producao: 1, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'ovos', quantidade: 2 } },
    pinheiro:     { nome: 'Pinheiro',           emoji: '🌲', preco: 45,   nivelMin: 2,  xp: 12,   producao: 1, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'madeira', quantidade: 3 } },
    trigo:        { nome: 'Plantação de Trigo', emoji: '🌾', preco: 50,   nivelMin: 1,  xp: 10,   producao: 0, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'trigo', quantidade: 5 } },
    milho:        { nome: 'Plantação de Milho', emoji: '🌽', preco: 60,   nivelMin: 1,  xp: 15,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'milho', quantidade: 4 } },
    // Ingredientes da vida real (15/12/2026): a cana-de-açúcar é a fonte do
    // açúcar (receita do Moinho). Nasce de semente (WORLD_ESPECIES: 3 dias /
    // 3 regas); colheita final +2 SC + 4 cana + 1 semente, lote livre.
    cana_acucar:  { nome: 'Plantação de Cana-de-Açúcar', emoji: '🎋', preco: 70, nivelMin: 2, xp: 15, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'cana', quantidade: 4 } },
    // Ração própria por animal (15/12/2026): ingredientes novos com fonte.
    // Soja vira farelo de soja (proteína das rações compostas); capim é a
    // forragem que o Celeiro seca/peletiza; cenoura entra na ração do
    // coelho e do cavalo. Todos nascem de semente, nível 2 (antes dos
    // animais que os comem: coelho/peixe/pato nível 3, herbívoros 4+).
    soja:         { nome: 'Plantação de Soja',   emoji: '🫘', preco: 60, nivelMin: 2, xp: 15, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'soja', quantidade: 4 } },
    capim:        { nome: 'Plantação de Capim',  emoji: '🌿', preco: 50, nivelMin: 2, xp: 10, producao: 0, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'capim', quantidade: 5 } },
    cenoura:      { nome: 'Plantação de Cenoura', emoji: '🥕', preco: 70, nivelMin: 2, xp: 15, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'cenoura', quantidade: 4 } },
    // Plantas medicinais (17/12/2026, §62, pedido do Amaury): sementes
    // novas na mesma escala das plantas atuais — camomila/hortelã/erva-
    // cidreira nível 2 (folha/flor, ciclo curto), babosa e gengibre nível 3
    // (suculenta de folha grossa e rizoma, ciclo mais longo). A colheita
    // final rende a erva (vendável na cidade/mercado/encomendas) + 1
    // semente; as ervas viram remédios no Laboratório Farmacêutico.
    camomila:       { nome: 'Plantação de Camomila', emoji: '', preco: 70, nivelMin: 2, xp: 14, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'camomila', quantidade: 4 } },
    hortela:        { nome: 'Plantação de Hortelã', emoji: '', preco: 60, nivelMin: 2, xp: 12, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'hortela', quantidade: 4 } },
    erva_cidreira:  { nome: 'Plantação de Erva-Cidreira', emoji: '', preco: 70, nivelMin: 2, xp: 14, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'erva_cidreira', quantidade: 4 } },
    babosa:         { nome: 'Plantação de Babosa', emoji: '', preco: 90, nivelMin: 3, xp: 18, producao: 3, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'produtos', chave: 'babosa', quantidade: 3 } },
    gengibre:       { nome: 'Plantação de Gengibre', emoji: '', preco: 100, nivelMin: 3, xp: 20, producao: 3, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'produtos', chave: 'gengibre', quantidade: 3 } },
    // Vida real (§63, 17/12/2026): algodão (fibra p/ a Fábrica Têxtil),
    // tomate (molho da pizza) e flores (buquê da Floricultura) — sementes
    // na mesma escala das medicinais (nível 2/3, antes das lojas nv4-6).
    algodao:        { nome: 'Plantação de Algodão', emoji: '', preco: 90, nivelMin: 3, xp: 18, producao: 2, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'produtos', chave: 'algodao', quantidade: 4 } },
    tomate:         { nome: 'Plantação de Tomate', emoji: '', preco: 80, nivelMin: 3, xp: 16, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'tomate', quantidade: 4 } },
    flores:         { nome: 'Plantação de Flores', emoji: '', preco: 70, nivelMin: 2, xp: 14, producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'flores', quantidade: 4 } },
    palmeira:     { nome: 'Palmeira',           emoji: '🌴', preco: 80,   nivelMin: 4,  xp: 20,   producao: 2, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'madeira', quantidade: 2 } },
    horta:        { nome: 'Horta',              emoji: '🥕', preco: 90,   nivelMin: 2,  xp: 18,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 3 } },
    rio:          { nome: 'Rio',                emoji: '💧', preco: 100,  nivelMin: 2,  xp: 20,   producao: 0, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'agua', quantidade: 1 } }, // §54: coleta manual 1/ciclo; estoque 100 L por lote
    // Economia da planilha/JSON (15/12/2026, §42.6 Bloco A): peixe, tilápia,
    // ovelha e porco ganham produto por ciclo (2 unidades), como os demais
    // animais com produto. Preço/nível/XP/SC de colheita/comida inalterados.
    peixe:        { nome: 'Peixe',              emoji: '🐟', preco: 120,  nivelMin: 3,  xp: 25,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'peixe_fresco', quantidade: 2 } },
    pomar:        { nome: 'Pomar',              emoji: '🍎', preco: 150,  nivelMin: 4,  xp: 30,   producao: 3, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 2 } },
    // --- Ampliação 10/12/2026: mais árvores (nascem de semente, ver WORLD_ESPECIES) ---
    eucalipto:    { nome: 'Eucalipto',          emoji: '🌿', preco: 100,  nivelMin: 3,  xp: 20,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'madeira', quantidade: 4 } },
    limoeiro:     { nome: 'Limoeiro',           emoji: '🍋', preco: 110,  nivelMin: 3,  xp: 22,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 2 } },
    mangueira:    { nome: 'Mangueira',          emoji: '🥭', preco: 120,  nivelMin: 3,  xp: 24,   producao: 2, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 2 } },
    bananeira:    { nome: 'Bananeira',          emoji: '🍌', preco: 130,  nivelMin: 4,  xp: 26,   producao: 3, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 3 } },
    laranjeira:   { nome: 'Laranjeira',         emoji: '🍊', preco: 140,  nivelMin: 4,  xp: 28,   producao: 3, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 2 } },
    coqueiro:     { nome: 'Coqueiro',           emoji: '🥥', preco: 160,  nivelMin: 5,  xp: 32,   producao: 3, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 2 } },
    abacateiro:   { nome: 'Abacateiro',         emoji: '🥑', preco: 180,  nivelMin: 5,  xp: 36,   producao: 4, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 2 } },
    cerejeira:    { nome: 'Cerejeira',          emoji: '🌸', preco: 250,  nivelMin: 6,  xp: 50,   producao: 5, precisaAgua: false, raridade: 'raro', producaoRecurso: { inventario: 'recursos', chave: 'alimentos', quantidade: 2 } },
    casa_simples: { nome: 'Casa Simples',       emoji: '🏠', preco: 200,  nivelMin: 1,  xp: 50,   producao: 0, precisaAgua: false, raridade: 'comum' },
    ponte:        { nome: 'Ponte',              emoji: '🌉', preco: 200,  nivelMin: 4,  xp: 40,   producao: 0, precisaAgua: false, raridade: 'comum' },
    ovelha:       { nome: 'Ovelha',             emoji: '🐑', preco: 250,  nivelMin: 4,  xp: 50,   producao: 3, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'la', quantidade: 2 } },
    lago:         { nome: 'Lago',               emoji: '🏞️', preco: 300,  nivelMin: 5,  xp: 60,   producao: 0, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'agua', quantidade: 1 } }, // §54: coleta manual 1/ciclo; estoque 150 L por lote
    porco:        { nome: 'Porco',              emoji: '🐷', preco: 300,  nivelMin: 5,  xp: 60,   producao: 3, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'banha', quantidade: 2 } },
    parque:       { nome: 'Parque',             emoji: '🌳🎡', preco: 350, nivelMin: 5,  xp: 70,   producao: 0, precisaAgua: false, raridade: 'comum' },
    vaca:         { nome: 'Vaca',               emoji: '🐄', preco: 400,  nivelMin: 5,  xp: 80,   producao: 4, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'produtos', chave: 'leite', quantidade: 2 } },
    solar:        { nome: 'Energia Solar',      emoji: '☀️', preco: 500,  nivelMin: 3,  xp: 100,  producao: 5, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'recursos', chave: 'energia', quantidade: 3 } }, // §45: nv 6->3 e 2->3 energia/ciclo (fabrica consome energia; preco/SC iguais)
    mina_pedra:   { nome: 'Mina de Pedra',      emoji: '⛏️', preco: 500,  nivelMin: 4,  xp: 100,  producao: 0, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'recursos', chave: 'pedra', quantidade: 4 } },
    // Ingredientes da vida real (15/12/2026): a Salina é a fonte do sal
    // (pão e queijo). Produção por ciclo de 24h, mesmo padrão da mina/rio/
    // solar (producaoRecurso creditado na colheita): +2 SC + 3 sal/ciclo.
    salina:       { nome: 'Salina',             emoji: '🧂', preco: 500,  nivelMin: 3,  xp: 100,  producao: 2, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'produtos', chave: 'sal', quantidade: 3 } },
    // Reservatório com Bomba (16/12/2026, §54, pedido do Amaury): ocupa
    // 1 lote AO LADO do rio/lago (8 vizinhos, diagonal conta) e bombeia
    // a água do corpo d'água vizinho para guardar (capacidade 50 L):
    // até 10 L por ciclo com 1 energia. Sem ele, a coleta manual é só
    // 1 água/ciclo por lote. Incomum, nível 4 (faixa da reciclagem/casa
    // família; depois do solar nv3 que dá a energia). Precisa de estrada
    // ao lado, como fábrica (§45).
    // §55 (16/12/2026, noite): ele é FABRICADO com materiais reais
    // (WORLD_CONSTRUCAO_MATERIAIS) — o preco do catálogo passa a ser só
    // a INSTALAÇÃO (250 SC); os materiais valem ~295 SC na cidade, total
    // ~545 SC + custos de produção, perto dos 600 SC de antes.
    reservatorio_agua: { nome: 'Reservatório com Bomba', emoji: '🛢️', preco: 250, nivelMin: 4, xp: 120, producao: 0, precisaAgua: false, raridade: 'incomum', reservatorio: true },
    // Irrigação Automática (24/12/2026, §74, pedido do Amaury): sistema
    // de aspersores ao lado do rio/lago que rega TODAS as plantações que
    // precisam, 1x/dia ao abrir o jogo (e no botão do balão), puxando
    // 1 litro por plantação do corpo d'água vizinho + 1 energia por
    // irrigação. Fabricada com materiais (canos, motor, vedação,
    // aspersores de plástico) + 300 SC de instalação; nível 4, como o
    // reservatório (mesma cadeia de materiais). Sem água no rio ou sem
    // energia, não rega e avisa — nada de rega grátis infinita.
    irrigacao_automatica: { nome: 'Irrigação Automática', emoji: '💦', preco: 300, nivelMin: 4, xp: 140, producao: 0, precisaAgua: false, raridade: 'incomum', irrigacao: true },
    casa_familia: { nome: 'Casa Família',       emoji: '🏡', preco: 600,  nivelMin: 3,  xp: 150,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    reciclagem:   { nome: 'Centro de Reciclagem', emoji: '♻️', preco: 600, nivelMin: 4, xp: 120, producao: 4, precisaAgua: false, raridade: 'incomum' },
    serraria:     { nome: 'Serraria',           emoji: '🪵', preco: 650,  nivelMin: 3,  xp: 130,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    // Moinho liberado para iniciantes (12/12/2026, pedido de Amaury): é onde
    // se faz a ração das galinhas do kit, então nível 1 e preço alcançável com
    // o bônus de cadastro (250 SC). Antes: 700 SC, nível 3, Incomum, 140 XP.
    moinho:       { nome: 'Moinho',             emoji: '🌾', preco: 150,  nivelMin: 1,  xp: 30,   producao: 0, precisaAgua: false, raridade: 'comum' },
    // Ração própria por animal (15/12/2026): dois prédios novos, nível 3
    // (o nível dos primeiros animais que os usam — pato/coelho/peixe/
    // tilápia) e preço de prédio de produção inicial (salina/serraria).
    // Celeiro seca e peletiza forragem (coelho e herbívoros); a Fábrica
    // de Rações mistura/extrusa as rações compostas e as de pet.
    celeiro:      { nome: 'Celeiro',            emoji: '🛖', preco: 400,  nivelMin: 3,  xp: 80,   producao: 0, precisaAgua: false, raridade: 'comum' },
    fabrica_racoes: { nome: 'Fábrica de Rações', emoji: '🏭', preco: 500, nivelMin: 3,  xp: 100,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    cavalo:       { nome: 'Cavalo',             emoji: '🐎', preco: 800,  nivelMin: 7,  xp: 160,  producao: 5, precisaAgua: false, raridade: 'incomum' },
    // --- Ampliação 10/12/2026: mais animais ---
    pato:         { nome: 'Pato',               emoji: '🦆', preco: 150,  nivelMin: 3,  xp: 30,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'ovos', quantidade: 2 } },
    tilapia:      { nome: 'Tilápia',            emoji: '🐠', preco: 150,  nivelMin: 3,  xp: 30,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'file_tilapia', quantidade: 2 } },
    coelho:       { nome: 'Coelho',             emoji: '🐰', preco: 180,  nivelMin: 3,  xp: 36,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'la', quantidade: 2 } },
    abelha:       { nome: 'Abelha',             emoji: '🐝', preco: 200,  nivelMin: 3,  xp: 40,   producao: 2, precisaAgua: false, raridade: 'incomum', producaoRecurso: { inventario: 'produtos', chave: 'mel', quantidade: 2 } },
    peru:         { nome: 'Peru',               emoji: '🦃', preco: 280,  nivelMin: 4,  xp: 56,   producao: 2, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'ovos', quantidade: 2 } },
    cabra:        { nome: 'Cabra',              emoji: '🐐', preco: 350,  nivelMin: 4,  xp: 70,   producao: 3, precisaAgua: false, raridade: 'comum', producaoRecurso: { inventario: 'produtos', chave: 'leite', quantidade: 2 } },
    gato:         { nome: 'Gato',               emoji: '🐱', preco: 450,  nivelMin: 5,  xp: 90,   producao: 2, precisaAgua: false, raridade: 'incomum' },
    cachorro:     { nome: 'Cachorro',           emoji: '🐶', preco: 500,  nivelMin: 5,  xp: 100,  producao: 2, precisaAgua: false, raridade: 'incomum' },
    pousada:      { nome: 'Pousada',            emoji: '🏨', preco: 800,  nivelMin: 5,  xp: 160,  producao: 5, precisaAgua: false, raridade: 'incomum' },
    mercado:      { nome: 'Mercado',            emoji: '🏪', preco: 900,  nivelMin: 7,  xp: 180,  producao: 6, precisaAgua: false, raridade: 'incomum' },
    padaria:      { nome: 'Padaria',            emoji: '🥖', preco: 1000, nivelMin: 4,  xp: 200,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    // --- Ampliação 10/12/2026: prédio novo de produção (receita queijo) ---
    queijaria:    { nome: 'Queijaria',          emoji: '🧀', preco: 800,  nivelMin: 5,  xp: 160,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    // Economia fase 2 (15/12/2026, §44): Frigorífico é onde o animal adulto
    // vira carne + subprodutos (abate, WORLD_ABATE) e onde se fazem linguiça
    // e carne seca. Nível 5 = nível da vaca/porco (animais de corte grandes),
    // antes do Restaurante (nv6) que usa as carnes. Não produz SC por ciclo.
    frigorifico:  { nome: 'Frigorífico',        emoji: '🥩', preco: 900,  nivelMin: 5,  xp: 180,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    // Chocadeira (16/12/2026, §49, pedido do Amaury): construção ÉPICA de
    // preço elevado (4.000 SC, nível 7 — faixa do Banco épico 3.000/nv10 e
    // do Centro Comercial épico 4.000/nv11; nível 7 = mercado/eólica/mina
    // profunda, quando o jogador já tem plantel e energia). Choca até 100
    // ovos de galinha (pato/peru maiores ocupam mais espaços) e a fêmea
    // descansa metade. Não produz SC por ciclo; consome, como na vida
    // real, 2 energia (aquecer) + 1 água (umidade) por ovo colocado.
    chocadeira:   { nome: 'Chocadeira',         emoji: '🥚', preco: 4000, nivelMin: 7,  xp: 800,  producao: 0, precisaAgua: false, raridade: 'epico' },
    centro_comunitario: { nome: 'Centro Comunitário', emoji: '🏛️', preco: 1000, nivelMin: 5, xp: 200, producao: 0, precisaAgua: false, raridade: 'raro' },
    marcenaria:   { nome: 'Marcenaria',         emoji: '🪑', preco: 1100, nivelMin: 5,  xp: 220,  producao: 0, precisaAgua: false, raridade: 'raro' },
    escola:       { nome: 'Escola',             emoji: '🏫', preco: 1200, nivelMin: 9,  xp: 250,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    mina_metal:   { nome: 'Mina de Metal',      emoji: '⚒️', preco: 1200, nivelMin: 6,  xp: 240,  producao: 0, precisaAgua: false, raridade: 'raro', producaoRecurso: { inventario: 'recursos', chave: 'metal', quantidade: 3 } },
    // Economia fase 2 (15/12/2026, §44): mineração em camadas — a Mina
    // Profunda é a camada funda (depois da Mina de Pedra nv4 e da Mina de
    // Metal nv6): colhe quartzo por ciclo de 24h, como as outras minas, e
    // abriga as receitas de mármore e metais nobres (ouro/prata).
    mina_profunda: { nome: 'Mina Profunda',     emoji: '💎', preco: 1800, nivelMin: 7,  xp: 360,  producao: 0, precisaAgua: false, raridade: 'raro', producaoRecurso: { inventario: 'produtos', chave: 'quartzo', quantidade: 2 } },
    restaurante:  { nome: 'Restaurante',        emoji: '🍽️', preco: 1500, nivelMin: 6,  xp: 300,  producao: 10, precisaAgua: false, raridade: 'raro' },
    eolica:       { nome: 'Usina Eólica',       emoji: '🌬️', preco: 1800, nivelMin: 7,  xp: 360,  producao: 12, precisaAgua: false, raridade: 'raro', producaoRecurso: { inventario: 'recursos', chave: 'energia', quantidade: 6 } }, // §45: 4->6 energia/ciclo (preco/SC iguais)
    hospital:     { nome: 'Hospital',           emoji: '🏥', preco: 2000, nivelMin: 10, xp: 400,  producao: 0, precisaAgua: false, raridade: 'raro' },
    // Saúde completa (17/12/2026, §62): o Laboratório Farmacêutico é a
    // fábrica dos remédios (nível 5, faixa da Queijaria/Frigorífico/
    // Marcenaria; consome energia+água, estrada ao lado ou em cima do
    // asfalto) e a Farmácia é a loja onde os moradores compram os
    // remédios do estoque do jogador (nível 5, antes do Hospital nv10 —
    // farmácia abastecida já conta como serviço de Saúde). Nenhum dos
    // dois produz SC por ciclo: o ganho vem da venda dos remédios.
    laboratorio_farmaceutico: { nome: 'Laboratório Farmacêutico', emoji: '', preco: 1000, nivelMin: 5, xp: 200, producao: 0, precisaAgua: false, raridade: 'incomum' },
    farmacia:     { nome: 'Farmácia',           emoji: '', preco: 800,  nivelMin: 5,  xp: 160,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    // Vida real (§63): lojas e fábricas que faltavam na cidade, com
    // cadeia completa (plantio -> fábrica -> loja consumida pelos
    // moradores, como a Farmácia §62). Fábrica Têxtil (algodão+lã ->
    // tecido -> roupa) e Pizzaria/Sorveteria/Floricultura fabricam E
    // vendem no balcão; Loja de Roupas e Pet Shop são lojas de estoque.
    // Nenhuma produz SC por ciclo: o ganho vem da venda aos moradores.
    fabrica_textil: { nome: 'Fábrica Têxtil',   emoji: '', preco: 1200, nivelMin: 6,  xp: 240,  producao: 0, precisaAgua: false, raridade: 'raro' },
    loja_roupas:  { nome: 'Loja de Roupas',     emoji: '', preco: 900,  nivelMin: 6,  xp: 180,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    pizzaria:     { nome: 'Pizzaria',           emoji: '', preco: 1200, nivelMin: 6,  xp: 240,  producao: 0, precisaAgua: false, raridade: 'raro' },
    sorveteria:   { nome: 'Sorveteria',         emoji: '', preco: 900,  nivelMin: 5,  xp: 180,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    floricultura: { nome: 'Floricultura',       emoji: '', preco: 700,  nivelMin: 4,  xp: 140,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    pet_shop:     { nome: 'Pet Shop',           emoji: '', preco: 800,  nivelMin: 5,  xp: 160,  producao: 0, precisaAgua: false, raridade: 'incomum' },
    fabrica:      { nome: 'Fábrica',            emoji: '🏭', preco: 2200, nivelMin: 8,  xp: 440,  producao: 15, precisaAgua: false, raridade: 'raro' },
    mansao:       { nome: 'Mansão',             emoji: '🏰', preco: 2500, nivelMin: 8,  xp: 500,  producao: 0, precisaAgua: false, raridade: 'lendario' },
    banco:        { nome: 'Banco',              emoji: '🏦', preco: 3000, nivelMin: 10, xp: 600,  producao: 20, precisaAgua: false, raridade: 'epico' },
    shopping:     { nome: 'Centro Comercial',   emoji: '🛍️', preco: 4000, nivelMin: 11, xp: 800,  producao: 27, precisaAgua: false, raridade: 'epico' },
    predio:       { nome: 'Prédio',             emoji: '🏢', preco: 5000, nivelMin: 12, xp: 1000, producao: 0, precisaAgua: false, raridade: 'lendario' },
    torre_solidcoin: { nome: 'Torre SolidCoin', emoji: '🗼', preco: 10000, nivelMin: 15, xp: 2000, producao: 0, precisaAgua: false, raridade: 'mitico', colecionavel: true, bonusSolidariedade: true },
    // --- Casas de animais (10/12/2026): cada animal mora na casa da sua
    // espécie (ou grupo compatível) e NÃO ocupa mais lote próprio. A casa é
    // o item no mapa (1 lote); os animais vivem DENTRO dela (moradores da
    // célula, ver models/WorldProfile.js). Cada tipo tem 3 tamanhos, com
    // capacidade e preço crescentes: Pequeno = Comum, Médio = Incomum,
    // Grande = Raro. Preço: mais que um animal da espécie, menos que um
    // prédio grande. XP = preço ÷ 5 (mesma escala do catálogo). O nível
    // mínimo do tamanho Pequeno é o nível do animal (o menor, no grupo);
    // Médio +1, Grande +2/+3.
    // O Tanque de Peixes herda a regra de vizinhança do peixe (precisaAgua).
    // Capacidades da tabela (ver WORLDGAME-NOTES.md §21).
    galinheiro_pequeno: { nome: 'Galinheiro Pequeno', emoji: '🐔', preco: 150,  nivelMin: 1, xp: 30,  producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'galinheiro', tamanhoCasa: 'pequeno', capacidade: 5 },
    galinheiro_medio:   { nome: 'Galinheiro Médio',   emoji: '🐔', preco: 300,  nivelMin: 2, xp: 60,  producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'galinheiro', tamanhoCasa: 'medio',   capacidade: 10 },
    galinheiro_grande:  { nome: 'Galinheiro Grande',  emoji: '🐔', preco: 600,  nivelMin: 4, xp: 120, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'galinheiro', tamanhoCasa: 'grande',  capacidade: 20 },
    curral_pequeno: { nome: 'Curral Pequeno', emoji: '🐄', preco: 600,  nivelMin: 4, xp: 120, producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'curral', tamanhoCasa: 'pequeno', capacidade: 3 },
    curral_medio:   { nome: 'Curral Médio',   emoji: '🐄', preco: 1200, nivelMin: 5, xp: 240, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'curral', tamanhoCasa: 'medio',   capacidade: 6 },
    curral_grande:  { nome: 'Curral Grande',  emoji: '🐄', preco: 2400, nivelMin: 7, xp: 480, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'curral', tamanhoCasa: 'grande',  capacidade: 12 },
    pocilga_pequena: { nome: 'Pocilga Pequena', emoji: '🐷', preco: 500,  nivelMin: 5, xp: 100, producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'pocilga', tamanhoCasa: 'pequeno', capacidade: 4 },
    pocilga_media:   { nome: 'Pocilga Média',   emoji: '🐷', preco: 1000, nivelMin: 6, xp: 200, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'pocilga', tamanhoCasa: 'medio',   capacidade: 8 },
    pocilga_grande:  { nome: 'Pocilga Grande',  emoji: '🐷', preco: 2000, nivelMin: 8, xp: 400, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'pocilga', tamanhoCasa: 'grande',  capacidade: 16 },
    apiario_pequeno: { nome: 'Apiário Pequeno', emoji: '🐝', preco: 300,  nivelMin: 3, xp: 60,  producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'apiario', tamanhoCasa: 'pequeno', capacidade: 5 },
    apiario_medio:   { nome: 'Apiário Médio',   emoji: '🐝', preco: 600,  nivelMin: 4, xp: 120, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'apiario', tamanhoCasa: 'medio',   capacidade: 10 },
    apiario_grande:  { nome: 'Apiário Grande',  emoji: '🐝', preco: 1200, nivelMin: 6, xp: 240, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'apiario', tamanhoCasa: 'grande',  capacidade: 20 },
    coelheira_pequena: { nome: 'Coelheira Pequena', emoji: '🐰', preco: 250,  nivelMin: 3, xp: 50,  producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'coelheira', tamanhoCasa: 'pequeno', capacidade: 6 },
    coelheira_media:   { nome: 'Coelheira Média',   emoji: '🐰', preco: 500,  nivelMin: 4, xp: 100, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'coelheira', tamanhoCasa: 'medio',   capacidade: 12 },
    coelheira_grande:  { nome: 'Coelheira Grande',  emoji: '🐰', preco: 1000, nivelMin: 6, xp: 200, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'coelheira', tamanhoCasa: 'grande',  capacidade: 24 },
    canil_pequeno: { nome: 'Canil Pequeno', emoji: '🐶', preco: 800,  nivelMin: 5, xp: 160, producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'canil', tamanhoCasa: 'pequeno', capacidade: 2 },
    canil_medio:   { nome: 'Canil Médio',   emoji: '🐶', preco: 1600, nivelMin: 7, xp: 320, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'canil', tamanhoCasa: 'medio',   capacidade: 4 },
    canil_grande:  { nome: 'Canil Grande',  emoji: '🐶', preco: 3200, nivelMin: 9, xp: 640, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'canil', tamanhoCasa: 'grande',  capacidade: 8 },
    gatil_pequeno: { nome: 'Gatil Pequeno', emoji: '🐱', preco: 700,  nivelMin: 5, xp: 140, producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'gatil', tamanhoCasa: 'pequeno', capacidade: 3 },
    gatil_medio:   { nome: 'Gatil Médio',   emoji: '🐱', preco: 1400, nivelMin: 6, xp: 280, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'gatil', tamanhoCasa: 'medio',   capacidade: 6 },
    gatil_grande:  { nome: 'Gatil Grande',  emoji: '🐱', preco: 2800, nivelMin: 8, xp: 560, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'gatil', tamanhoCasa: 'grande',  capacidade: 12 },
    viveiro_pequeno: { nome: 'Viveiro Pequeno', emoji: '🦆', preco: 400,  nivelMin: 3, xp: 80,  producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'viveiro', tamanhoCasa: 'pequeno', capacidade: 4 },
    viveiro_medio:   { nome: 'Viveiro Médio',   emoji: '🦆', preco: 800,  nivelMin: 4, xp: 160, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'viveiro', tamanhoCasa: 'medio',   capacidade: 8 },
    viveiro_grande:  { nome: 'Viveiro Grande',  emoji: '🦆', preco: 1600, nivelMin: 6, xp: 320, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'viveiro', tamanhoCasa: 'grande',  capacidade: 16 },
    tanque_peixes_pequeno: { nome: 'Tanque de Peixes Pequeno', emoji: '🐟', preco: 300,  nivelMin: 3, xp: 60,  producao: 0, precisaAgua: true, raridade: 'comum',   casaAnimal: 'tanque_peixes', tamanhoCasa: 'pequeno', capacidade: 5 },
    tanque_peixes_medio:   { nome: 'Tanque de Peixes Médio',   emoji: '🐟', preco: 600,  nivelMin: 4, xp: 120, producao: 0, precisaAgua: true, raridade: 'incomum', casaAnimal: 'tanque_peixes', tamanhoCasa: 'medio',   capacidade: 10 },
    tanque_peixes_grande:  { nome: 'Tanque de Peixes Grande',  emoji: '🐟', preco: 1200, nivelMin: 6, xp: 240, producao: 0, precisaAgua: true, raridade: 'raro',    casaAnimal: 'tanque_peixes', tamanhoCasa: 'grande',  capacidade: 20 },
    // A ovelha e o cavalo não estavam na lista pedida, mas "cada animal tem
    // a sua casa": sem casa própria, os dois ficariam sem moradia. Por isso
    // entram também o Aprisco (ovelha) e o Estábulo (cavalo), com as mesmas
    // regras e capacidades da mesma escala (4/8/16 e 2/4/8).
    aprisco_pequeno: { nome: 'Aprisco Pequeno', emoji: '🐑', preco: 450,  nivelMin: 4, xp: 90,  producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'aprisco', tamanhoCasa: 'pequeno', capacidade: 4 },
    aprisco_medio:   { nome: 'Aprisco Médio',   emoji: '🐑', preco: 900,  nivelMin: 5, xp: 180, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'aprisco', tamanhoCasa: 'medio',   capacidade: 8 },
    aprisco_grande:  { nome: 'Aprisco Grande',  emoji: '🐑', preco: 1800, nivelMin: 7, xp: 360, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'aprisco', tamanhoCasa: 'grande',  capacidade: 16 },
    estabulo_pequeno: { nome: 'Estábulo Pequeno', emoji: '🐎', preco: 1200, nivelMin: 7, xp: 240, producao: 0, precisaAgua: false, raridade: 'comum',   casaAnimal: 'estabulo', tamanhoCasa: 'pequeno', capacidade: 2 },
    estabulo_medio:   { nome: 'Estábulo Médio',   emoji: '🐎', preco: 2400, nivelMin: 8, xp: 480, producao: 0, precisaAgua: false, raridade: 'incomum', casaAnimal: 'estabulo', tamanhoCasa: 'medio',   capacidade: 4 },
    estabulo_grande:  { nome: 'Estábulo Grande',  emoji: '🐎', preco: 4800, nivelMin: 10, xp: 960, producao: 0, precisaAgua: false, raridade: 'raro',    casaAnimal: 'estabulo', tamanhoCasa: 'grande',  capacidade: 8 }
};

// Kit inicial gratuito (uma única vez por usuário). Valor de catálogo: 660 SC
// (antes 590 SC — a diferença é o Galinheiro Pequeno, 150 SC, que abriga as
// 2 galinhas que antes ocupavam 2 lotes; itens virtuais, sem valor de saque
// — não há venda de itens na v1, então o kit não pode ser convertido em SC).
// galinhas do kit já vêm ABRIGADAS num Galinheiro Pequeno gratuito (lote
// 5,4) — o kit não cobra a casa; o lote (3,4) ficou livre. Cidades que já
// receberam o kit antigo mantêm as galinhas no mapa (migração, ver §21 das
// notas): nada é removido de ninguém.
const WORLD_KIT_INICIAL = [
    // §45: estrada do kit vizinha da Casa Simples (4,4) e do Galinheiro
    // (5,4) — a regra da estrada nao trava o iniciante e ja deixa lotes
    // livres ao redor dela (ex.: (5,3)/(3,3)/(3,4)) para o Moinho.
    { itemId: 'estrada', x: 4, y: 3 },
    { itemId: 'casa_simples', x: 4, y: 4 },
    { itemId: 'arvore', x: 2, y: 2 }, { itemId: 'arvore', x: 2, y: 5 },
    { itemId: 'arvore', x: 5, y: 2 }, { itemId: 'arvore', x: 5, y: 5 },
    { itemId: 'arvore', x: 3, y: 6 },
    { itemId: 'milho', x: 4, y: 5 },
    { itemId: 'galinheiro_pequeno', x: 5, y: 4, moradores: ['galinha', 'galinha'] },
    { itemId: 'rio', x: 0, y: 7 }
];

// =========================================================================
// --- CASAS DE ANIMAIS (10/12/2026) ---
// Cada animal mora na casa da sua espécie (ou grupo compatível) e não ocupa
// mais lote próprio: a casa é o item no mapa (1 lote) e os animais vivem
// DENTRO dela (moradores da célula). A compra direta de animais em
// /api/world/comprar foi bloqueada: o animal é comprado DENTRO da casa
// (POST /api/world/animais/comprar), que valida a vaga no servidor.
// A regra de vizinhança do peixe/tilápia passou da espécie para a casa:
// o Tanque de Peixes precisa ficar ao lado de rio/lago (precisaAgua no
// catálogo da casa; /comprar já valida precisaAgua para qualquer item).
// Animais já no mapa (cidades antigas) continuam como célula própria até
// serem removidos/colhidos — migração segura, ver WORLDGAME-NOTES.md §21.
// =========================================================================
const WORLD_CASAS_ANIMAIS = {
    galinheiro:    { nome: 'Galinheiro',       especies: ['galinha'] },
    curral:        { nome: 'Curral',           especies: ['vaca', 'cabra'] },
    pocilga:       { nome: 'Pocilga',          especies: ['porco'] },
    apiario:       { nome: 'Apiário',          especies: ['abelha'] },
    coelheira:     { nome: 'Coelheira',        especies: ['coelho'] },
    canil:         { nome: 'Canil',            especies: ['cachorro'] },
    gatil:         { nome: 'Gatil',            especies: ['gato'] },
    viveiro:       { nome: 'Viveiro',          especies: ['pato', 'peru'] },
    tanque_peixes: { nome: 'Tanque de Peixes', especies: ['peixe', 'tilapia'] },
    aprisco:       { nome: 'Aprisco',          especies: ['ovelha'] },
    estabulo:      { nome: 'Estábulo',         especies: ['cavalo'] }
};
// Espécie -> tipo de casa (fonte única para o bloqueio de compra direta e
// para o front dizer, na carta do animal, qual casa ele precisa).
const WORLD_ANIMAIS = {
    galinha: 'galinheiro', vaca: 'curral', cabra: 'curral', porco: 'pocilga',
    abelha: 'apiario', coelho: 'coelheira', cachorro: 'canil', gato: 'gatil',
    pato: 'viveiro', peru: 'viveiro', peixe: 'tanque_peixes', tilapia: 'tanque_peixes',
    ovelha: 'aprisco', cavalo: 'estabulo'
};
// Plural do animal, só para as mensagens de recusa ("Compre um Galinheiro
// para criar galinhas.").
const WORLD_ANIMAL_PLURAL = {
    galinha: 'galinhas', vaca: 'vacas', cabra: 'cabras', porco: 'porcos',
    abelha: 'abelhas', coelho: 'coelhos', cachorro: 'cachorros', gato: 'gatos',
    pato: 'patos', peru: 'perus', peixe: 'peixes', tilapia: 'tilápias',
    ovelha: 'ovelhas', cavalo: 'cavalos'
};

// =========================================================================
// --- CADEIAS DE PRODUÇÃO — PARTE 1 (10/12/2026) ---
// Nenhum animal produz sem que o jogador tenha feito algo antes: cada
// animal precisa, POR CICLO DE 24h, de 1 unidade da sua comida (debitada
// do inventário ao alimentar) + 1 água (debitada do inventário ao dar
// água). Sem comida ou sem água, o animal só não produz — NÃO morre. A
// comida e a água são consumidas no momento de alimentar/dar água, nunca
// na colheita (a galinha NÃO consome mais 1 ração extra ao colher — ver
// /colher). Preços, XP e produções SC/recursos dos animais NÃO mudaram.
// Ração própria por animal (15/12/2026, pedido de Amaury): cada espécie
// tem a SUA ração nomeada, com ingredientes da vida real e prédio próprio
// (Moinho: galinha/xarope da abelha/farelo de soja; Celeiro novo: coelho
// e herbívoros; Fábrica de Rações nova: aves aquáticas/peru/porco/peixes/
// pets). Tabela completa em WORLDGAME-NOTES.md §39.
// MIGRAÇÃO SEGURA: a ração genérica ('racao') e o feno genérico ('feno')
// antigos NÃO são mais produzidos, mas o estoque existente continua
// utilizável como comida legada das espécies que os comiam (campo
// `legado`), vendável na cidade e negociável no mercado — ninguém perde
// itens nem SC, anúncios antigos não quebram e produção antiga em
// andamento coleta pelos outputs gravados. Ao alimentar, o legado é
// consumido ANTES da ração própria (estoque finito, queima primeiro).
// Consumo inalterado: 1 ração própria (ou 1 legada) + 1 água por ciclo.
// =========================================================================
const WORLD_ALIMENTACAO_ANIMAIS = {
    galinha:  { comida: { inventario: 'produtos', chave: 'racao_galinha', quantidade: 1 }, legado: 'racao' },
    pato:     { comida: { inventario: 'produtos', chave: 'racao_pato', quantidade: 1 }, legado: 'racao' },
    peru:     { comida: { inventario: 'produtos', chave: 'racao_peru', quantidade: 1 }, legado: 'racao' },
    porco:    { comida: { inventario: 'produtos', chave: 'racao_porco', quantidade: 1 }, legado: 'racao' },
    coelho:   { comida: { inventario: 'produtos', chave: 'racao_coelho', quantidade: 1 }, legado: 'racao' },
    peixe:    { comida: { inventario: 'produtos', chave: 'racao_peixe', quantidade: 1 }, legado: 'racao' },
    tilapia:  { comida: { inventario: 'produtos', chave: 'racao_tilapia', quantidade: 1 }, legado: 'racao' },
    gato:     { comida: { inventario: 'produtos', chave: 'racao_gato', quantidade: 1 }, legado: 'racao' },
    cachorro: { comida: { inventario: 'produtos', chave: 'racao_cachorro', quantidade: 1 }, legado: 'racao' },
    vaca:     { comida: { inventario: 'produtos', chave: 'racao_vaca', quantidade: 1 }, legado: 'feno' },
    cabra:    { comida: { inventario: 'produtos', chave: 'racao_cabra', quantidade: 1 }, legado: 'feno' },
    ovelha:   { comida: { inventario: 'produtos', chave: 'racao_ovelha', quantidade: 1 }, legado: 'feno' },
    cavalo:   { comida: { inventario: 'produtos', chave: 'racao_cavalo', quantidade: 1 }, legado: 'feno' },
    // Abelha: xarope de açúcar + água (alimentação real de apiário).
    // Sem legado: 'alimentos' continua útil (suco/geleia/venda), ninguém
    // perde estoque — e é renovável, então não pode virar comida eterna.
    abelha:   { comida: { inventario: 'produtos', chave: 'xarope_abelha', quantidade: 1 } }
};
// Nome de exibição de cada comida (só para as mensagens de recusa e para
// o /status — a regra vive em WORLD_ALIMENTACAO_ANIMAIS). 'racao'/'feno'
// são os nomes legados genéricos, mantidos para o estoque antigo.
const WORLD_ALIMENTO_NOMES = {
    racao: 'Ração Antiga (genérica)', feno: 'Feno Antigo (genérico)', alimentos: 'alimentos',
    racao_galinha: 'Ração de Galinha', racao_pato: 'Ração de Pato', racao_peru: 'Ração de Peru',
    racao_porco: 'Ração de Porco', racao_coelho: 'Ração de Coelho', racao_vaca: 'Ração de Vaca',
    racao_cabra: 'Ração de Cabra', racao_ovelha: 'Ração de Ovelha', racao_cavalo: 'Ração de Cavalo',
    xarope_abelha: 'Xarope de Abelha', racao_peixe: 'Ração de Peixe', racao_tilapia: 'Ração de Tilápia',
    racao_gato: 'Ração de Gato', racao_cachorro: 'Ração de Cachorro'
};
// Dica de onde conseguir a comida, derivada da receita (fonte única:
// WORLD_RECIPES, definido mais abaixo — a função só é chamada em tempo
// de requisição, depois da inicialização do módulo).
function worldDicaAlimento(chave) {
    const receita = (typeof WORLD_RECIPES !== 'undefined') ? WORLD_RECIPES[chave] : null;
    if (!receita) return 'compre no mercado entre jogadores';
    const insumos = [];
    for (const [k, q] of Object.entries((receita.inputs && receita.inputs.recursos) || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
    for (const [k, q] of Object.entries((receita.inputs && receita.inputs.produtos) || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
    return `produza ${receita.nome} em ${receita.buildingNome} (${insumos.join(' + ')}) ou compre no mercado entre jogadores`;
}
// Passos para FAZER a comida (a cadeia da comida, antes do animal),
// derivados da receita — uma tabela só, sem duplicar 14 cadeias à mão.
function worldCadeiaComida(chave) {
    const receita = (typeof WORLD_RECIPES !== 'undefined') ? WORLD_RECIPES[chave] : null;
    if (!receita) return [];
    const insumos = [];
    for (const [k, q] of Object.entries((receita.inputs && receita.inputs.recursos) || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
    for (const [k, q] of Object.entries((receita.inputs && receita.inputs.produtos) || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
    const saidas = [];
    for (const [k, q] of Object.entries((receita.outputs && receita.outputs.produtos) || {})) saidas.push(`${q} ${worldNomeProdutoServidor(k)}`);
    return [
        `Juntar insumos: ${insumos.join(' + ') || '—'}`,
        `Produzir em ${receita.buildingNome} (${receita.duracaoMin} min, ${receita.custoSC} SC)`,
        `Coletar: ${saidas.join(' + ') || '—'}`
    ];
}
// Nomes de exibição de recursos/produtos (só para montar os textos das
// cadeias no servidor — o front tem a sua própria tabela WORLD_NOMES).
const WORLD_PRODUTO_NOMES = {
    agua: 'Água', energia: 'Energia', madeira: 'Madeira', pedra: 'Pedra', metal: 'Metal',
    alimentos: 'Alimentos', trigo: 'Trigo', farinha: 'Farinha', pao: 'Pão', milho: 'Milho',
    racao: 'Ração Antiga (genérica)', feno: 'Feno Antigo (genérico)', ovos: 'Ovos', leite: 'Leite', tabuas: 'Tábuas',
    moveis: 'Móveis', moveis_luxo: 'Móveis de Luxo', mel: 'Mel', la: 'Lã', queijo: 'Queijo',
    bolo: 'Bolo', suco: 'Suco', geleia: 'Geleia', cera: 'Cera de Abelha', vela: 'Vela',
    mesa: 'Mesa', cadeira: 'Cadeira', cerca: 'Cerca',
    // Ingredientes da vida real (15/12/2026).
    cana: 'Cana-de-Açúcar', acucar: 'Açúcar', sal: 'Sal', fermento: 'Fermento',
    // Ração própria por animal (15/12/2026).
    soja: 'Soja', farelo_soja: 'Farelo de Soja', capim: 'Capim', cenoura: 'Cenoura',
    racao_galinha: 'Ração de Galinha', racao_pato: 'Ração de Pato', racao_peru: 'Ração de Peru',
    racao_porco: 'Ração de Porco', racao_coelho: 'Ração de Coelho', racao_vaca: 'Ração de Vaca',
    racao_cabra: 'Ração de Cabra', racao_ovelha: 'Ração de Ovelha', racao_cavalo: 'Ração de Cavalo',
    xarope_abelha: 'Xarope de Abelha', racao_peixe: 'Ração de Peixe', racao_tilapia: 'Ração de Tilápia',
    racao_gato: 'Ração de Gato', racao_cachorro: 'Ração de Cachorro',
    // Economia da planilha/JSON (15/12/2026, §42.6): 18 produtos novos
    // (3 de animal + 15 de receita).
    peixe_fresco: 'Peixe Fresco', file_tilapia: 'Filé de Tilápia', banha: 'Banha',
    fuba: 'Fubá', oleo_vegetal: 'Óleo Vegetal', manteiga: 'Manteiga',
    doce_leite: 'Doce de Leite', pao_mel: 'Pão de Mel', bolo_fuba: 'Bolo de Fubá',
    torta_frutas: 'Torta de Frutas', prato_feito: 'Prato Feito',
    peixada: 'Peixada de Tilápia', caixote: 'Caixote de Madeira',
    pregos: 'Pregos', aco: 'Aço', sabao: 'Sabão Natural', vidro: 'Vidro',
    vidro: 'Vidro',
    ferramentas: 'Ferramentas',
    // Economia fase 2 (15/12/2026, §44): carnes/subprodutos do abate,
    // pratos e embutidos, resíduos/reciclados/adubo/biogás e mineração
    // em camadas com os dependentes.
    carne_frango: 'Carne de Frango', carne_pato: 'Carne de Pato',
    carne_peru: 'Carne de Peru', carne_coelho: 'Carne de Coelho',
    carne_suina: 'Carne Suína', carne_cabra: 'Carne de Cabra',
    carne_ovelha: 'Carne de Ovelha', carne_bovina: 'Carne Bovina',
    penas: 'Penas e Plumas', ossos: 'Ossos', couro: 'Couro Bovino',
    couro_macio: 'Couro Macio (Pelica)',
    frango_assado: 'Frango Assado', assado_nobre: 'Assado Nobre',
    jantar_gourmet: 'Jantar Gourmet', linguica: 'Linguiça',
    carne_seca: 'Carne Seca', caldo_ossos: 'Caldo de Ossos',
    calcados_couro: 'Calçados e Selas de Couro', almofada_penas: 'Almofada de Penas',
    residuo_organico: 'Resíduo Orgânico', residuo_reciclavel: 'Resíduo Reciclável',
    adubo_organico: 'Adubo Orgânico', biogas: 'Biogás',
    plastico_reciclado: 'Plástico Reciclado', papel_reciclado: 'Papel Reciclado',
    sucata_metal: 'Sucata Metálica', vidro_reciclado: 'Vidro Reciclado',
    biocombustivel: 'Biocombustível', papel_livros: 'Papel e Livros',
    brita_areia: 'Brita e Areia', argila: 'Argila', calcario: 'Calcário',
    quartzo: 'Quartzo', marmore: 'Mármore', cobre: 'Cobre',
    aluminio: 'Alumínio', metal_nobre: 'Metais Nobres (Ouro/Prata)',
    cimento: 'Cimento e Tijolos', blocos_concreto: 'Blocos de Concreto',
    componentes: 'Componentes Solares/Eólicos',
    // Materiais do Reservatório com Bomba (16/12/2026, §55): cano de PVC,
    // vedação de borracha e motor elétrico — fabricados no Centro de
    // Reciclagem (nível 4, o nível do reservatório).
    cano_pvc: 'Cano de PVC', vedacao_borracha: 'Vedação de Borracha',
    motor_eletrico: 'Motor Elétrico',
    // Plantas medicinais e remédios (17/12/2026, §62).
    camomila: 'Camomila', hortela: 'Hortelã', erva_cidreira: 'Erva-Cidreira',
    babosa: 'Babosa (Aloe Vera)', gengibre: 'Gengibre',
    cha_medicinal: 'Chá Medicinal', xarope_medicinal: 'Xarope Medicinal',
    // Vida real (§63).
    algodao: 'Algodão', tomate: 'Tomate', flores: 'Flores', tecido: 'Tecido',
    roupa: 'Roupa', pizza: 'Pizza', sorvete: 'Sorvete', buque_flores: 'Buquê de Flores',
    pomada_babosa: 'Pomada de Babosa', comprimido_natural: 'Comprimido Natural'
};
function worldNomeProdutoServidor(chave) { return WORLD_PRODUTO_NOMES[chave] || chave; }

// Estado de um animal num ciclo de 24h. `estado` é o morador (casa) ou a
// própria célula (animal antigo solto no mapa) — os dois têm
// lastCollected, alimentadoEm e aguaEm. Regra (fonte única, servidor):
// pronto = ciclo de 24h cumprido E alimentado E com água depois do início
// do ciclo (lastCollected). estado: 'pronto' | 'fome' | 'sede' |
// 'alimentado' (comida + água, aguardando o ciclo terminar).
function worldEstadoAnimal(estado, agoraMs) {
    const inicio = estado && estado.lastCollected ? new Date(estado.lastCollected).getTime() : 0;
    const alimentado = !!(estado && estado.alimentadoEm && new Date(estado.alimentadoEm).getTime() >= inicio);
    const comAgua = !!(estado && estado.aguaEm && new Date(estado.aguaEm).getTime() >= inicio);
    const cicloPronto = !!inicio && (agoraMs - inicio) >= WORLD_HARVEST_CYCLE_MS;
    // Reprodução (§46): filhote JOVEM (< 24h na casa, mesma idade mínima
    // do abate) não produz — nem SC nem produto — mesmo alimentado e com
    // água. Pode ser alimentado/dar água (prepara o primeiro ciclo, que
    // fecha junto com a idade adulta). Sem compradoEm/placedAt (legado),
    // é adulto, como no abate.
    const adulto = worldAnimalAdulto(estado, agoraMs);
    const pronto = adulto && cicloPronto && alimentado && comAgua;
    const estadoTxt = !adulto ? 'jovem' : (pronto ? 'pronto' : (!alimentado ? 'fome' : (!comAgua ? 'sede' : 'alimentado')));
    return { alimentado, comAgua, cicloPronto, pronto, adulto, jovem: !adulto, estado: estadoTxt };
}

// Adulto = chegou à casa (compra ou nascimento) há pelo menos 1 ciclo de
// 24h — a MESMA idade mínima do abate (§44) e da reprodução (§46).
// `estado` é o morador (compradoEm) ou a célula do animal solto (placedAt).
function worldAnimalAdulto(estado, agoraMs) {
    const chegou = estado && (estado.compradoEm || estado.placedAt);
    if (!chegou) return true;
    return (agoraMs - new Date(chegou).getTime()) >= WORLD_HARVEST_CYCLE_MS;
}
function worldAnimalAdultoEm(estado) {
    const chegou = estado && (estado.compradoEm || estado.placedAt);
    return chegou ? new Date(chegou).getTime() + WORLD_HARVEST_CYCLE_MS : null;
}

// Morador pronto para colher? Mesmo ciclo de 24h dos itens do mapa
// (WORLD_HARVEST_CYCLE_MS), medido pelo lastCollected DO MORADOR — e,
// desde a Parte 1 das cadeias, alimentado e com água neste ciclo.
function worldMoradorPronto(morador, agoraMs) {
    if (!morador || !morador.lastCollected) return false;
    return worldEstadoAnimal(morador, agoraMs).pronto;
}

// Mensagem dizendo exatamente o que falta para um animal produzir
// (null quando nada falta além do tempo). Usada na recusa da colheita.
function worldMensagemFaltaAnimal(nomeAnimal, especie, est) {
    if (!est) return null;
    const cfg = WORLD_ALIMENTACAO_ANIMAIS[especie];
    const comidaNome = cfg ? (WORLD_ALIMENTO_NOMES[cfg.comida.chave] || cfg.comida.chave) : 'comida';
    if (est.estado === 'fome') return `${nomeAnimal} está com fome — alimente com 1 ${comidaNome}.`;
    if (est.estado === 'sede') return `${nomeAnimal} está com sede — dê 1 água.`;
    return null;
}

// Resumo de uma casa (célula com item de casa): null se a célula não for
// uma casa. Usado pelo /status, /visitar e /colher. Cada morador traz o
// seu estado de alimentação (fome/sede/alimentado/pronto) e qual comida
// ele precisa, para o front mostrar o que falta e os botões Alimentar /
// Dar água; `comidas` lista as comidas da casa (1 por espécie abrigada).
function worldCasaInfo(c, agoraMs) {
    const item = WORLD_ITEMS[c.itemId] || {};
    if (!item.casaAnimal) return null;
    const casa = WORLD_CASAS_ANIMAIS[item.casaAnimal];
    const capacidadeCasa = item.capacidade || 0;
    const moradores = (c.moradores || []).map((m, idx) => {
        const est = worldEstadoAnimal(m, agoraMs);
        const cfg = WORLD_ALIMENTACAO_ANIMAIS[m.especie];
        const repro = WORLD_REPRODUCAO[m.especie] || null;
        // §46: sexo exibido já migrado (quem existia antes é fêmea — a
        // migração grava no perfil; aqui o fallback é o mesmo valor, para
        // /visitar mostrar igual antes de o dono abrir o jogo).
        const sexo = repro ? (worldSexoValido(m.sexo) ? m.sexo : 'femea') : null;
        const gestacao = worldGestacaoInfo(m, c, agoraMs);
        const recurso = worldProducaoRecursoAnimal(m.especie, sexo, m.gestacao);
        const descansoAteMs = m.descansoAte ? new Date(m.descansoAte).getTime() : null;
        return {
            idx,
            especie: m.especie,
            especieNome: (WORLD_ITEMS[m.especie] || {}).nome || m.especie,
            // §46: nome pelo sexo (Galo, Pata, Touro...); sem sexo (gato,
            // abelha...), o nome do catálogo, como antes.
            nome: worldNomeAnimalSexo(m.especie, sexo),
            sexo,
            adulto: est.adulto,
            jovem: est.jovem,
            adultoEm: worldAnimalAdultoEm(m),
            pronto: est.pronto,
            alimentado: est.alimentado,
            comAgua: est.comAgua,
            cicloPronto: est.cicloPronto,
            // Quando o ciclo de 24h deste morador termina (só exibição:
            // o front mostra "fica pronto em Xh" e a barra do ciclo).
            prontoEm: m.lastCollected ? new Date(m.lastCollected).getTime() + WORLD_HARVEST_CYCLE_MS : null,
            // Economia fase 2 (§44, Fase B): quando o animal chegou à casa
            // — a UI mostra se ele já é adulto para o abate (>= 24h) e o
            // motivo em laranja quando ainda é jovem. Só exibição; a
            // regra continua validada na rota do abate.
            compradoEm: m.compradoEm ? new Date(m.compradoEm).getTime() : null,
            estado: est.estado,
            // §46: o que este animal rende ao colher (SC do ciclo sempre;
            // produto conforme sexo/chocagem — macho não põe ovo nem dá
            // leite, fêmea chocando não põe ovo de consumo).
            produz: {
                sc: (WORLD_ITEMS[m.especie] || {}).producao || 0,
                recurso: recurso ? { inventario: recurso.inventario, chave: recurso.chave, nome: worldNomeProdutoServidor(recurso.chave), quantidade: recurso.quantidade } : null,
                motivoSemProduto: recurso ? null : worldMotivoSemProduto(m.especie, sexo, m.gestacao)
            },
            gestacao,
            // §47: filhote anunciado no mercado (reserva nesta casa) e o
            // nome do filhote da espécie (Pintinho, Leitão...) p/ a UI.
            nomeFilhote: WORLD_FILHOTE_NOMES[m.especie] || null,
            anuncioMercadoId: m.anuncioMercadoId || null,
            anuncioPrecoSC: (m.anuncioPrecoSC !== undefined ? m.anuncioPrecoSC : null),
            descansoAte: descansoAteMs,
            emDescanso: !!(descansoAteMs && agoraMs < descansoAteMs),
            comida: cfg ? { inventario: cfg.comida.inventario, chave: cfg.comida.chave, nome: WORLD_ALIMENTO_NOMES[cfg.comida.chave] || cfg.comida.chave, quantidade: cfg.comida.quantidade, legadoChave: cfg.legado || null, legadoNome: cfg.legado ? (WORLD_ALIMENTO_NOMES[cfg.legado] || cfg.legado) : null } : null
        };
    });
    const comidas = [];
    for (const m of moradores) {
        if (m.comida && !comidas.some(x => x.chave === m.comida.chave)) comidas.push(m.comida);
    }
    // §47: ovos fecundados comprados chocando NESTA casa (sem fêmea).
    // estado: 'chocando' (no prazo) | 'aguardando_vaga' (prazo vencido e
    // casa lotada) | 'pronto' (vencido com vaga; entra no próximo
    // processamento do perfil).
    const vagaLivreCasa = moradores.length < capacidadeCasa;
    const ovosChocando = (c.ovosChocando || []).map((o, idx) => {
        const prontoEmMs = o.prontoEm ? new Date(o.prontoEm).getTime() : null;
        const vencido = prontoEmMs !== null && agoraMs >= prontoEmMs;
        return {
            idx,
            especie: o.especie,
            especieNome: (WORLD_ITEMS[o.especie] || {}).nome || o.especie,
            nomeFemea: (WORLD_REPRODUCAO[o.especie] || {}).femea || null,
            nomeFilhote: WORLD_FILHOTE_NOMES[o.especie] || 'Filhote',
            iniciadoEm: o.iniciadoEm ? new Date(o.iniciadoEm).getTime() : null,
            prontoEm: prontoEmMs,
            restanteMs: prontoEmMs !== null ? Math.max(0, prontoEmMs - agoraMs) : null,
            estado: !vencido ? 'chocando' : (vagaLivreCasa ? 'pronto' : 'aguardando_vaga'),
            filhoteSexo: o.filhoteSexo || null,
            filhoteNome: o.filhoteSexo ? worldNomeAnimalSexo(o.especie, o.filhoteSexo) : null,
            anuncioMercadoId: o.anuncioMercadoId || null,
            anuncioPrecoSC: (o.anuncioPrecoSC !== undefined ? o.anuncioPrecoSC : null)
        };
    });
    return {
        tipo: item.casaAnimal,
        nome: casa ? casa.nome : item.casaAnimal,
        tamanho: item.tamanhoCasa || '',
        capacidade: capacidadeCasa,
        total: moradores.length,
        prontos: moradores.filter(m => m.pronto).length,
        comFome: moradores.filter(m => m.estado === 'fome').length,
        comSede: moradores.filter(m => m.estado === 'sede').length,
        especies: casa ? casa.especies : [],
        comidas,
        moradores,
        ovosChocando,
        // §46: resumo da reprodução DESTA casa para a UI montar a ação
        // sem duplicar regra (a validação continua na rota).
        reproducao: worldReproducaoCasaInfo(c, moradores, agoraMs)
    };
}

// =========================================================================
// --- NPCs MORADORES — PARTE 2 (10/12/2026) ---
// Moradores vivem DENTRO das casas residenciais (não ocupam lote, como
// os animais nas casas de animais). Regras (fonte única, servidor):
// - Chegada: 1 NPC por casa por dia, no primeiro /status do dia, se
//   houver vaga E a cidade tiver pelo menos 1 serviço.
// - Aluguel: 1x/dia por casa, valor = nº de NPCs × aluguel da casa ×
//   multiplicador de satisfação, limitado pelo teto diário de aluguel
//   (100 SC/dia, mesmo valor da colheita mas contador SEPARADO) e pelo
//   saldo da tesouraria; pago por distribuirRecompensaMundo().
// - Satisfação = categorias de serviço presentes ÷ 5; multiplicador =
//   0,5 + satisfação (50% sem serviços até 150% com os 5).
// - Insatisfação: satisfação < 40% (menos de 2 categorias) por 3 dias
//   seguidos => 1 NPC vai embora por dia (o mais recente). O contador
//   de dias insatisfeitos é POR CASA (c.diasInsatisfeito), porque cada
//   casa tem a sua lotação e o seu histórico — um prédio cheio não
//   perde moradores por causa de uma casa vazia, e vice-versa. O
//   contador só soma nos dias em que a casa TEM moradores (casa vazia
//   não acumula dias — senão o primeiro morador iria embora no dia
//   seguinte à chegada sem ter vivido 3 dias infeliz).
// - Total do aluguel da casa é arredondado para baixo (SC inteiro); o
//   valor por NPC no painel é só exibição (base × multiplicador, com
//   até 1 casa decimal).
// =========================================================================
const WORLD_DAILY_RENT_CAP_SC = 100; // teto de aluguel por dia/usuário (contador separado da colheita)
const WORLD_RESIDENCIAS = {
    casa_simples: { capacidade: 2,  aluguel: 2 },
    casa_familia: { capacidade: 4,  aluguel: 4 },
    pousada:      { capacidade: 4,  aluguel: 5 },
    mansao:       { capacidade: 6,  aluguel: 25 },
    predio:       { capacidade: 12, aluguel: 20 }
};
// 5 categorias de serviço. `falta` é o texto que o NPC usa para dizer o
// que ele quer ("quer um hospital por perto").
const WORLD_SERVICOS_NPC = [
    { id: 'comida',   nome: 'Comida',   itens: ['mercado', 'restaurante', 'pizzaria', 'sorveteria'], falta: 'um mercado, restaurante, pizzaria ou sorveteria abastecida' },
    // §62: Saúde = hospital OU farmácia ABASTECIDA (farmácia vazia não
    // atende ninguém). Hospital/farmácia com remédios em estoque dão
    // bônus de satisfação no multiplicador do aluguel (ver
    // worldServicosNpc) — o hospital que já existia continua contando
    // como Saúde mesmo sem estoque (ninguém perde morador na migração),
    // só não ganha o bônus até ser abastecido.
    { id: 'saude',    nome: 'Saúde',    itens: ['hospital', 'farmacia'],         falta: 'um hospital ou uma farmácia abastecida' },
    { id: 'educacao', nome: 'Educação', itens: ['escola'],                        falta: 'uma escola' },
    { id: 'lazer',    nome: 'Lazer',    itens: ['parque', 'centro_comunitario', 'floricultura'], falta: 'um parque, centro comunitário ou floricultura abastecida' },
    { id: 'dinheiro', nome: 'Dinheiro', itens: ['banco'],                         falta: 'um banco' }
];
// Nomes brasileiros variados para os NPCs (sem repetir na mesma casa).
const WORLD_NPC_NOMES = [
    'Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Felipe', 'Gabriela', 'Henrique',
    'Isabela', 'João', 'Karina', 'Lucas', 'Mariana', 'Nuno', 'Olívia', 'Paulo',
    'Rafaela', 'Sérgio', 'Tatiana', 'Ulisses', 'Valéria', 'Wagner', 'Yara', 'Zeca',
    'Alice', 'Bernardo', 'Camila', 'Davi', 'Eduarda', 'Fernando', 'Giovana', 'Heitor',
    'Íris', 'Jorge', 'Lívia', 'Miguel', 'Natália', 'Otávio', 'Priscila', 'Rafael',
    'Sofia', 'Tiago', 'Vitória', 'André', 'Bruna', 'Caio', 'Débora', 'Enzo'
];
const WORLD_NPC_DESENHOS = ['npc1', 'npc2', 'npc3', 'npc4', 'npc5', 'npc6'];

// Serviços presentes na cidade a partir das células (fonte única).
// satisfacao = categorias presentes ÷ 5; multiplicador = 0,5 + satisfacao.
function worldServicosNpc(world) {
    const itens = new Set((world.cells || []).map(c => c.itemId));
    // §62: estoque de remédios da cidade (farmácia/hospital abastecidos).
    const saude = worldResumoSaude(world);
    // §63: lojas da vida real abastecidas contam no serviço delas
    // (pizzaria/sorveteria = Comida, floricultura = Lazer) e cada tipo
    // de loja abastecida dá +5% no aluguel (teto +20%).
    const lojas = worldResumoLojas(world);
    // §64: épicos com função — Banco com cofre >= 1.000 SC e Centro
    // Comercial abastecido dão +10% cada no aluguel.
    const bonusEpicos = ((world.bancoCofreSC || 0) >= WORLD_BANCO_BONUS_MIN_SC && itens.has('banco') ? 0.1 : 0)
        + (lojas.abastecidasPorTipo.shopping > 0 ? 0.1 : 0);
    const categorias = WORLD_SERVICOS_NPC.map(cat => ({
        id: cat.id,
        nome: cat.nome,
        presente: cat.id === 'saude'
            ? (itens.has('hospital') || saude.farmaciasAbastecidas > 0)
            : cat.id === 'comida'
                ? (itens.has('mercado') || itens.has('restaurante') || lojas.abastecidasPorTipo.pizzaria > 0 || lojas.abastecidasPorTipo.sorveteria > 0)
                : cat.id === 'lazer'
                    ? (itens.has('parque') || itens.has('centro_comunitario') || lojas.abastecidasPorTipo.floricultura > 0 || lojas.abastecidasPorTipo.shopping > 0)
                    : cat.itens.some(id => itens.has(id)),
        falta: cat.falta
    }));
    const presentes = categorias.filter(c => c.presente).length;
    const satisfacao = presentes / WORLD_SERVICOS_NPC.length;
    return {
        categorias,
        presentes,
        satisfacao,
        // §62: +10% de aluguel com farmácia abastecida e +10% com
        // hospital abastecido (teto do multiplicador: 1,7 com os 5
        // serviços + os dois bônus; o teto diário de aluguel continua).
        bonusSaude: saude.bonusSaude,
        bonusLojas: lojas.bonusLojas,
        bonusEpicos,
        multiplicador: 0.5 + satisfacao + saude.bonusSaude + lojas.bonusLojas + bonusEpicos,
        saude,
        lojas,
        faltando: categorias.filter(c => !c.presente),
        temServico: presentes > 0
    };
}

// Humor do NPC conforme a satisfação da cidade: feliz >= 80% (4+
// categorias), neutro >= 40% (2-3), triste < 40% (0-1).
function worldHumorNpc(satisfacao) {
    if (satisfacao >= 0.8) return 'feliz';
    if (satisfacao >= 0.4) return 'neutro';
    return 'triste';
}

// Resumo de uma residência (célula com item de WORLD_RESIDENCIAS):
// null se a célula não for uma residência. Cada NPC traz o seu humor, a
// sua necessidade atual (a primeira categoria que falta, distribuída
// entre os moradores para não pedirem todos a mesma coisa) e o aluguel
// que paga; `aluguelDia` é o total da casa hoje (arredondado para
// baixo) e `aluguelColetadoHoje` diz se a casa já coletou hoje.
function worldResidenciaInfo(c, servicos, agoraMs) {
    const cfg = WORLD_RESIDENCIAS[c.itemId];
    if (!cfg) return null;
    const item = WORLD_ITEMS[c.itemId] || {};
    const npcs = (c.npcs || []).map((n, idx) => {
        const necessidade = servicos.faltando.length
            ? servicos.faltando[idx % servicos.faltando.length]
            : null;
        return {
            nome: n.nome,
            desenho: n.desenho,
            chegouEm: n.chegouEm,
            humor: worldHumorNpc(servicos.satisfacao),
            necessidade: necessidade ? necessidade.falta : null,
            necessidadeCategoria: necessidade ? necessidade.nome : null,
            aluguel: Math.round(cfg.aluguel * servicos.multiplicador * 10) / 10
        };
    });
    const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
    const aluguelColetadoHoje = !!(c.ultimoAluguel && new Date(c.ultimoAluguel).getTime() >= inicioDia.getTime());
    return {
        tipo: c.itemId,
        nome: item.nome || c.itemId,
        capacidade: cfg.capacidade,
        aluguelBase: cfg.aluguel,
        total: npcs.length,
        vagas: Math.max(0, cfg.capacidade - npcs.length),
        npcs,
        satisfacao: servicos.satisfacao,
        multiplicador: servicos.multiplicador,
        aluguelDia: Math.floor(npcs.length * cfg.aluguel * servicos.multiplicador),
        aluguelColetadoHoje,
        diasInsatisfeito: c.diasInsatisfeito || 0
    };
}

// Rotina diária dos NPCs (1x/dia, no primeiro /status do dia). Mutação
// direta nas células do perfil (o chamador salva o perfil). Devolve os
// avisos para o jogador (chegadas e partidas). Regras:
// - Chegada: 1 NPC por casa com vaga, se a cidade tiver >= 1 serviço.
//   Nome sorteado sem repetir na casa; desenho sorteado entre npc1..npc6.
// - Insatisfação: satisfação < 40% soma 1 dia no contador DA CASA
//   (só nos dias em que a casa tem moradores); com >= 3 dias seguidos,
//   1 NPC vai embora por dia (o mais recente, pop). No dia em que um
//   NPC vai embora, nenhum chega naquela casa (senão a população nunca
//   cairia). Com satisfação >= 40% ou casa vazia, o contador zera —
//   NPCs nunca vão embora com satisfação >= 40%.
function worldProcessarNpcsDiario(world, servicos) {
    const avisos = [];
    const agora = new Date();
    const insatisfeito = servicos.satisfacao < 0.4;
    for (const c of world.cells) {
        const cfg = WORLD_RESIDENCIAS[c.itemId];
        if (!cfg) continue;
        if (!c.npcs) c.npcs = [];
        const item = WORLD_ITEMS[c.itemId] || {};
        // Insatisfação (contador por casa). O contador só soma nos dias
        // em que a casa TEM moradores insatisfeitos: uma casa vazia não
        // acumula dias (senão o primeiro morador chegaria e iria embora
        // no dia seguinte, sem ter vivido 3 dias infeliz). Com
        // satisfação >= 40% ou casa vazia, o contador zera — NPCs nunca
        // vão embora com satisfação >= 40%.
        let partiuHoje = false;
        if (insatisfeito && c.npcs.length > 0) {
            c.diasInsatisfeito = (c.diasInsatisfeito || 0) + 1;
            if (c.diasInsatisfeito >= 3 && c.npcs.length > 0) {
                const foi = c.npcs.pop();
                partiuHoje = true;
                avisos.push(`${foi.nome} foi embora ${item.nome ? `da ${item.nome}` : 'da casa'} — a cidade está sem serviços suficientes há ${c.diasInsatisfeito} dias. Construa serviços para os moradores ficarem!`);
            }
        } else {
            c.diasInsatisfeito = 0;
        }
        // Chegada (só se não houve partida hoje nesta casa).
        if (!partiuHoje && servicos.temServico && c.npcs.length < cfg.capacidade) {
            const nomesUsados = new Set(c.npcs.map(n => n.nome));
            const livres = WORLD_NPC_NOMES.filter(n => !nomesUsados.has(n));
            const nome = (livres.length ? livres : WORLD_NPC_NOMES)[Math.floor(Math.random() * (livres.length ? livres.length : WORLD_NPC_NOMES.length))];
            const desenho = WORLD_NPC_DESENHOS[Math.floor(Math.random() * WORLD_NPC_DESENHOS.length)];
            c.npcs.push({ nome, desenho, chegouEm: agora });
            avisos.push(`${nome} se mudou para ${item.nome ? `a ${item.nome}` : 'a casa'}!`);
        }
    }
    return avisos;
}

// Resumo dos moradores da cidade (para a aba da cidade). Tudo derivável
// das células — sem consulta ao banco. `aluguelDiaAColetar` soma o
// aluguel de hoje das casas que ainda não coletaram.
function worldResumoMoradores(world, servicos, agoraMs) {
    let total = 0;
    let casas = 0;
    let aluguelDiaAColetar = 0;
    for (const c of world.cells) {
        const info = worldResidenciaInfo(c, servicos, agoraMs);
        if (!info) continue;
        casas++;
        total += info.total;
        if (!info.aluguelColetadoHoje) aluguelDiaAColetar += info.aluguelDia;
    }
    return {
        total,
        casas,
        satisfacao: servicos.satisfacao,
        bonusSaude: servicos.bonusSaude || 0,
        bonusLojas: servicos.bonusLojas || 0,
        saude: servicos.saude || null,
        multiplicador: servicos.multiplicador,
        categorias: servicos.categorias,
        faltando: servicos.faltando.map(f => f.nome),
        aluguelDiaAColetar,
        tetoAluguelSC: WORLD_DAILY_RENT_CAP_SC
    };
}

// Total de aluguel já coletado hoje (extrato): soma das recompensas de
// aluguel do dia. Contador SEPARADO do teto de colheita.
async function worldAluguelHoje(userId, inicioDia) {
    const agg = await Transaction.aggregate([
        { $match: { userId, tipo: 'Recompensa SolidWorld', descricao: /^Aluguel SolidWorld/, valor: { $gt: 0 }, data: { $gte: inicioDia } } },
        { $group: { _id: null, total: { $sum: '$valor' } } }
    ]);
    return (agg[0] && agg[0].total) || 0;
}

// =========================================================================
// --- SAÚDE: FARMÁCIA, HOSPITAL E REMÉDIOS (17/12/2026, §62) ---
// Pedido do Amaury: sementes de plantas medicinais, fazer remédios,
// remédios consumidos no hospital e farmácias onde os moradores
// consomem — cadeia completa. Desenho (fonte única, servidor):
// - Ervas (camomila/hortelã/erva-cidreira/babosa/gengibre) nascem de
//   semente e viram 4 remédios no Laboratório Farmacêutico (receitas em
//   WORLD_RECIPES, consumo 2 energia + 1 água do prédio).
// - Farmácia e Hospital têm ESTOQUE de remédios na célula
//   (estoqueRemedios), abastecido/retirado pelo jogador do inventário
//   (POST /api/world/remedios/estoque). Capacidade: farmácia 50,
//   hospital 30 unidades no total.
// - Consumo 1x/dia, no primeiro /status do dia (mesmo padrão do bônus
//   de água e da rotina de NPCs; marcação atômica em
//   WorldProfile.ultimoProcessoRemedios): a farmácia VENDE aos
//   moradores até 5 remédios/dia por farmácia (1 por morador, teto de
//   demanda) ao preço de varejo = preço da cidade + 25% (mesma margem
//   das encomendas), pago da tesouraria via distribuirRecompensaMundo
//   com TETO de 100 SC/dia por jogador (contador próprio, descrição
//   "Farmácia SolidWorld" — como o aluguel, não cria SC do nada; sem
//   saldo na tesouraria ou sem teto, nada é consumido). O hospital
//   CONSOME até 3 remédios/dia atendendo os moradores (sem pagamento
//   direto: o retorno é o bônus de satisfação/aluguel).
// - Satisfação: Saúde presente com hospital OU farmácia abastecida;
//   farmácia abastecida +10% e hospital abastecido +10% no
//   multiplicador do aluguel (teto diário de aluguel intacto).
//   Hospital antigo sem estoque continua contando como Saúde (migração
//   segura: ninguém perde morador), só não ganha o bônus.
// - Sem moradores na cidade, nada é consumido. Remover a farmácia/
//   hospital devolve o estoque ao inventário; mover leva o estoque.
// =========================================================================
const WORLD_REMEDIOS = ['cha_medicinal', 'xarope_medicinal', 'pomada_babosa', 'comprimido_natural'];
const WORLD_ESTOQUE_REMEDIOS_CAP = { farmacia: 50, hospital: 30 };
const WORLD_FARMACIA_DEMANDA_DIA = 5;    // remédios/dia por farmácia (1/morador)
const WORLD_HOSPITAL_DEMANDA_DIA = 3;    // remédios/dia por hospital
const WORLD_FARMACIA_TETO_DIA_SC = 100;  // teto de vendas da farmácia/dia/jogador
function worldPrecoVarejoRemedio(produto) {
    const cidade = WORLD_PRODUCT_PRICES[produto];
    return cidade ? Math.max(cidade + 1, Math.round(cidade * 1.25)) : null;
}
function worldEstoqueRemediosCelula(c) {
    const itens = ((c && c.estoqueRemedios) || [])
        .filter(e => e && WORLD_REMEDIOS.includes(e.produto) && (e.quantidade || 0) > 0)
        .map(e => ({
            produto: e.produto,
            nome: worldNomeProdutoServidor(e.produto),
            quantidade: e.quantidade,
            precoCidadeSC: WORLD_PRODUCT_PRICES[e.produto] || null,
            precoVarejoSC: worldPrecoVarejoRemedio(e.produto)
        }));
    return { itens, total: itens.reduce((soma, e) => soma + e.quantidade, 0) };
}
function worldTotalMoradoresNpc(world) {
    return (world.cells || []).reduce((soma, c) => soma + ((c.npcs || []).length), 0);
}
function worldResumoSaude(world) {
    let farmacias = 0, farmaciasAbastecidas = 0, hospitais = 0, hospitaisAbastecidos = 0;
    let estoqueFarmacias = 0, estoqueHospitais = 0;
    for (const c of (world && world.cells) || []) {
        if (c.itemId === 'farmacia') {
            farmacias++;
            const total = worldEstoqueRemediosCelula(c).total;
            estoqueFarmacias += total;
            if (total > 0) farmaciasAbastecidas++;
        } else if (c.itemId === 'hospital') {
            hospitais++;
            const total = worldEstoqueRemediosCelula(c).total;
            estoqueHospitais += total;
            if (total > 0) hospitaisAbastecidos++;
        }
    }
    return {
        farmacias, farmaciasAbastecidas, hospitais, hospitaisAbastecidos,
        estoqueFarmacias, estoqueHospitais,
        bonusSaude: (farmaciasAbastecidas > 0 ? 0.1 : 0) + (hospitaisAbastecidos > 0 ? 0.1 : 0)
    };
}
// Resumo de saúde de UMA célula (farmácia/hospital) p/ o balão; null nas
// demais. Demanda do dia derivada dos moradores da cidade.
function worldSaudeInfoCelula(c, world) {
    const capacidade = WORLD_ESTOQUE_REMEDIOS_CAP[c.itemId];
    if (!capacidade) return null;
    const estoque = worldEstoqueRemediosCelula(c);
    const moradores = worldTotalMoradoresNpc(world);
    const demandaMax = c.itemId === 'farmacia' ? WORLD_FARMACIA_DEMANDA_DIA : WORLD_HOSPITAL_DEMANDA_DIA;
    return {
        tipo: c.itemId,
        capacidade,
        total: estoque.total,
        livre: Math.max(0, capacidade - estoque.total),
        itens: estoque.itens,
        abastecido: estoque.total > 0,
        moradores,
        demandaDia: Math.min(demandaMax, moradores),
        demandaMaxDia: demandaMax,
        tetoFarmaciaDiaSC: c.itemId === 'farmacia' ? WORLD_FARMACIA_TETO_DIA_SC : null,
        ultimoConsumoEm: c.ultimoConsumoRemedios ? new Date(c.ultimoConsumoRemedios).getTime() : null,
        remedios: WORLD_REMEDIOS.map(produto => ({
            produto,
            nome: worldNomeProdutoServidor(produto),
            precoCidadeSC: WORLD_PRODUCT_PRICES[produto] || null,
            precoVarejoSC: worldPrecoVarejoRemedio(produto)
        }))
    };
}
// Vendas da farmácia já pagas hoje (teto diário próprio, como o aluguel).
async function worldFarmaciaHojeSC(userId, inicioDia) {
    const agg = await Transaction.aggregate([
        { $match: { userId, tipo: 'Recompensa SolidWorld', descricao: /^Farmácia SolidWorld/, valor: { $gt: 0 }, data: { $gte: inicioDia } } },
        { $group: { _id: null, total: { $sum: '$valor' } } }
    ]);
    return (agg[0] && agg[0].total) || 0;
}
// Tira até `maxUnidades` do estoque da célula (na ordem do estoque),
// opcionalmente só enquanto o valor de varejo couber em `tetoSC`.
// Devolve a lista consumida [{ produto, quantidade, valorSC }].
function worldConsumirEstoqueRemedios(c, maxUnidades, tetoSC) {
    const consumidos = [];
    let restantes = maxUnidades;
    let valorRestante = (tetoSC === undefined || tetoSC === null) ? Infinity : tetoSC;
    for (const e of (c.estoqueRemedios || [])) {
        if (restantes <= 0) break;
        if (!WORLD_REMEDIOS.includes(e.produto) || !(e.quantidade > 0)) continue;
        const preco = worldPrecoVarejoRemedio(e.produto) || 0;
        let qtd = Math.min(e.quantidade, restantes);
        if (preco > 0 && valorRestante !== Infinity) qtd = Math.min(qtd, Math.floor(valorRestante / preco));
        if (qtd <= 0) continue;
        consumidos.push({ produto: e.produto, quantidade: qtd, valorSC: qtd * preco, _ref: e });
        restantes -= qtd;
        valorRestante -= qtd * preco;
    }
    return consumidos;
}
function worldAplicarConsumoRemedios(c, consumidos) {
    for (const cons of consumidos) cons._ref.quantidade -= cons.quantidade;
    c.estoqueRemedios = (c.estoqueRemedios || []).filter(e => e && e.quantidade > 0);
    c.ultimoConsumoRemedios = new Date();
    if (typeof c.markModified === 'function') c.markModified('estoqueRemedios');
}
function worldTextoConsumidosRemedios(consumidos) {
    return consumidos.map(cons => `${cons.quantidade} ${worldNomeProdutoServidor(cons.produto)}`).join(' + ');
}
// Rotina diária de remédios (1x/dia no /status). Muta as células do
// perfil (o chamador salva) e devolve os avisos para o jogador.
async function worldProcessarRemediosDiario(world, userId) {
    const avisos = [];
    const moradores = worldTotalMoradoresNpc(world);
    if (moradores <= 0) return avisos;
    const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
    let vendidoHojeSC = await worldFarmaciaHojeSC(userId, inicioDia);
    for (const c of world.cells) {
        if (c.itemId === 'farmacia') {
            const estoque = worldEstoqueRemediosCelula(c);
            if (estoque.total <= 0) {
                avisos.push('A Farmácia está sem remédios — abasteça a farmácia para os moradores comprarem (toque na farmácia e use o estoque).');
                continue;
            }
            const demanda = Math.min(WORLD_FARMACIA_DEMANDA_DIA, moradores);
            const tetoRestante = WORLD_FARMACIA_TETO_DIA_SC - vendidoHojeSC;
            if (tetoRestante <= 0) continue; // teto do dia já atingido
            const plano = worldConsumirEstoqueRemedios(c, demanda, tetoRestante);
            const totalSC = plano.reduce((soma, cons) => soma + cons.valorSC, 0);
            if (!plano.length || totalSC <= 0) continue;
            // Paga ANTES de consumir: sem saldo na tesouraria, o estoque
            // fica intacto e o aviso explica (nenhum SC criado do nada).
            const pagto = await distribuirRecompensaMundo(userId, totalSC,
                `Farmácia SolidWorld — venda de remédios aos moradores (${c.x},${c.y})`);
            if (!pagto.ok) {
                avisos.push('Os moradores quiseram comprar remédios na Farmácia, mas a tesouraria está sem saldo — nada foi vendido hoje.');
                continue;
            }
            worldAplicarConsumoRemedios(c, plano);
            if (!pagto.semTransferencia) vendidoHojeSC += totalSC;
            const unidades = plano.reduce((soma, cons) => soma + cons.quantidade, 0);
            avisos.push(`Os moradores compraram ${unidades} ${unidades === 1 ? 'remédio' : 'remédios'} na Farmácia (${worldTextoConsumidosRemedios(plano)}) por ${totalSC} SC!`);
        } else if (c.itemId === 'hospital') {
            const estoque = worldEstoqueRemediosCelula(c);
            if (estoque.total <= 0) {
                avisos.push('O Hospital está sem remédios — abasteça o hospital para atender os moradores (toque no hospital e use o estoque).');
                continue;
            }
            const demanda = Math.min(WORLD_HOSPITAL_DEMANDA_DIA, moradores);
            const plano = worldConsumirEstoqueRemedios(c, demanda, null);
            if (!plano.length) continue;
            worldAplicarConsumoRemedios(c, plano);
            const unidades = plano.reduce((soma, cons) => soma + cons.quantidade, 0);
            avisos.push(`O Hospital atendeu os moradores e consumiu ${unidades} ${unidades === 1 ? 'remédio' : 'remédios'} (${worldTextoConsumidosRemedios(plano)}).`);
        }
    }
    return avisos;
}


// =========================================================================
// --- LOJAS DA VIDA REAL (17/12/2026, §63) ---
// Pedido do Amaury: itens, lojas e fábricas que ainda não têm e usamos
// na vida real. Cadeias novas fechadas (plantio -> fábrica -> loja):
//   algodão + lã -> tecido -> roupa ......... Loja de Roupas
//   farinha+queijo+tomate+óleo -> pizza ..... Pizzaria (fabrica e vende)
//   leite+açúcar+frutas -> sorvete .......... Sorveteria (fabrica e vende)
//   flores + papel reciclado -> buquê ....... Floricultura (fabrica e vende)
//   ração de gato/cachorro (já existiam) .... Pet Shop
// Mesmo desenho da Farmácia (§62), generalizado: cada loja tem ESTOQUE
// na célula (estoqueLoja), abastecido/retirado pelo jogador do
// inventário (POST /api/world/lojas/estoque). Moradores compram 1x/dia
// (primeiro /status, marcação atômica ultimoProcessoLojas) até a
// demanda da loja (1 por morador), ao varejo = cidade + 25%, pago da
// tesouraria via distribuirRecompensaMundo ANTES de consumir, com TETO
// COMPARTILHADO de 100 SC/dia por jogador para TODAS as lojas §63
// juntas (contador "Loja SolidWorld" — como farmácia/aluguel, nenhum
// SC criado do nada; sem saldo/teto/moradores, nada é consumido).
// Satisfação: pizzaria/sorveteria abastecidas contam Comida e
// floricultura abastecida conta Lazer; cada TIPO de loja abastecida
// dá +5% no multiplicador do aluguel (teto +20%; teto diário de
// aluguel intacto). Remover a loja devolve o estoque; mover leva junto.
// =========================================================================
const WORLD_LOJAS = {
    loja_roupas:  { nome: 'Loja de Roupas', produtos: ['roupa', 'tecido', 'calcados_couro'], capacidade: 40, demandaDia: 4,
        textoVazio: 'A Loja de Roupas está sem estoque — abasteça com roupas da Fábrica Têxtil para os moradores comprarem.' },
    pizzaria:     { nome: 'Pizzaria', produtos: ['pizza'], capacidade: 30, demandaDia: 5,
        textoVazio: 'A Pizzaria está sem pizzas no balcão — produza pizzas aqui (farinha, queijo, tomate e óleo) e abasteça o balcão para os moradores comprarem.' },
    sorveteria:   { nome: 'Sorveteria', produtos: ['sorvete'], capacidade: 40, demandaDia: 5,
        textoVazio: 'A Sorveteria está sem sorvete no freezer — produza sorvete aqui (leite, açúcar e frutas) e abasteça para os moradores comprarem.' },
    floricultura: { nome: 'Floricultura', produtos: ['buque_flores', 'flores'], capacidade: 40, demandaDia: 4,
        textoVazio: 'A Floricultura está sem flores — plante flores, monte buquês aqui e abasteça para os moradores comprarem.' },
    pet_shop:     { nome: 'Pet Shop', produtos: ['racao_gato', 'racao_cachorro'], capacidade: 40, demandaDia: 4,
        textoVazio: 'O Pet Shop está sem ração — abasteça com Ração de Gato e Ração de Cachorro da Fábrica de Rações para os moradores comprarem.' },
    // §64: Centro Comercial épico vira shopping de verdade — vitrine
    // de tudo o que a cidade produz, volume e varejo maiores que loja
    // comum e teto diário PRÓPRIO (não divide o das lojas §63).
    shopping:     { nome: 'Centro Comercial', capacidade: 100, demandaDia: 10, margem: 1.4, tetoProprioDiaSC: 150,
        produtos: ['roupa', 'pizza', 'sorvete', 'buque_flores', 'bolo', 'queijo', 'pao', 'geleia', 'suco', 'cha_medicinal', 'comprimido_natural', 'mesa', 'cadeira', 'vela', 'calcados_couro', 'almofada_penas', 'moveis'],
        textoVazio: 'O Centro Comercial está sem vitrine — abasteça com produtos da sua cidade (roupas, pizzas, bolos, móveis...) para os moradores comprarem no shopping.' }
};
const WORLD_LOJAS_TETO_DIA_SC = 100; // teto compartilhado das lojas §63/dia/jogador
// §64 BANCO ÉPICO: cofre com juros. Jogador deposita SC do saldo
// (guardado no perfil, fora do saldo — saque devolve o mesmo SC, nada
// criado), rende 1%/dia sobre o guardado, teto de juros 50 SC/dia e
// acúmulo máximo de 500 SC entre coletas; juros pagos da tesouraria
// via distribuirRecompensaMundo (bloqueia sem saldo, sem perder o
// acúmulo). Cofre >= 1.000 SC: +10% no aluguel (moradores usam o
// banco). Sem empréstimo: dívida de jogador viraria calote/impressora.
const WORLD_BANCO_COFRE_CAP_SC = 10000;
const WORLD_BANCO_JUROS_DIA_PCT = 0.01;
const WORLD_BANCO_JUROS_TETO_DIA_SC = 50;
const WORLD_BANCO_JUROS_ACUMULO_CAP_SC = 500;
const WORLD_BANCO_BONUS_MIN_SC = 1000;
function worldBancoInfo(world, agoraMs) {
    const cofre = Math.max(0, Math.floor(world.bancoCofreSC || 0));
    const jurosDia = Math.min(WORLD_BANCO_JUROS_TETO_DIA_SC, Math.floor(cofre * WORLD_BANCO_JUROS_DIA_PCT));
    const ultimo = world.ultimoJurosBanco ? new Date(world.ultimoJurosBanco).getTime() : null;
    const dias = (ultimo && cofre > 0) ? Math.max(0, Math.floor(((agoraMs || Date.now()) - ultimo) / 86400000)) : 0;
    return {
        cofreSC: cofre, capacidadeSC: WORLD_BANCO_COFRE_CAP_SC,
        livreSC: Math.max(0, WORLD_BANCO_COFRE_CAP_SC - cofre),
        jurosPctDia: WORLD_BANCO_JUROS_DIA_PCT * 100,
        jurosDiaSC: jurosDia, jurosTetoDiaSC: WORLD_BANCO_JUROS_TETO_DIA_SC,
        diasAcumulados: dias,
        jurosAcumuladosSC: Math.min(WORLD_BANCO_JUROS_ACUMULO_CAP_SC, dias * jurosDia),
        bonusAluguel: cofre >= WORLD_BANCO_BONUS_MIN_SC ? 0.1 : 0,
        bonusMinSC: WORLD_BANCO_BONUS_MIN_SC,
        temBanco: (world.cells || []).some(c => c.itemId === 'banco')
    };
}
// Destino de cada produto de loja (texto da cadeia no servidor).
const WORLD_PRODUTO_LOJA_DESTINO = {
    roupa: 'Abastecer a Loja de Roupas (moradores compram até 4/dia ao varejo) — ou vender na cidade, no mercado entre jogadores e nas encomendas da Fernanda (Empório)',
    tecido: 'Virar Roupa na Fábrica Têxtil ou abastecer a Loja de Roupas — ou vender na cidade, no mercado e nas encomendas da Fernanda (Empório)',
    pizza: 'Abastecer o balcão da Pizzaria (moradores compram até 5/dia ao varejo) — ou vender na cidade, no mercado e nas encomendas da Ana (Restaurante)',
    sorvete: 'Abastecer o freezer da Sorveteria (moradores compram até 5/dia ao varejo) — ou vender na cidade, no mercado e nas encomendas da Ana (Restaurante)',
    buque_flores: 'Abastecer a Floricultura (moradores compram até 4/dia ao varejo) — ou vender na cidade, no mercado e nas encomendas da Fernanda (Empório)'
};
function worldPrecoVarejoLoja(produto, cfg) {
    const cidade = WORLD_PRODUCT_PRICES[produto];
    const margem = (cfg && cfg.margem) || 1.25;
    return cidade ? Math.max(cidade + 1, Math.round(cidade * margem)) : null;
}
function worldEstoqueLojaCelula(c) {
    const cfg = WORLD_LOJAS[c && c.itemId];
    if (!cfg) return { itens: [], total: 0 };
    const itens = ((c && c.estoqueLoja) || [])
        .filter(e => e && cfg.produtos.includes(e.produto) && (e.quantidade || 0) > 0)
        .map(e => ({
            produto: e.produto,
            nome: worldNomeProdutoServidor(e.produto),
            quantidade: e.quantidade,
            precoCidadeSC: WORLD_PRODUCT_PRICES[e.produto] || null,
            precoVarejoSC: worldPrecoVarejoLoja(e.produto, cfg)
        }));
    return { itens, total: itens.reduce((soma, e) => soma + e.quantidade, 0) };
}
function worldResumoLojas(world) {
    const abastecidasPorTipo = {};
    let lojas = 0, abastecidas = 0;
    for (const tipo of Object.keys(WORLD_LOJAS)) abastecidasPorTipo[tipo] = 0;
    for (const c of (world && world.cells) || []) {
        if (!WORLD_LOJAS[c.itemId]) continue;
        lojas++;
        if (worldEstoqueLojaCelula(c).total > 0) { abastecidas++; abastecidasPorTipo[c.itemId]++; }
    }
    const tiposAbastecidos = Object.entries(abastecidasPorTipo).filter(([tipo, n]) => tipo !== 'shopping' && n > 0).length; // §64: shopping tem bônus próprio
    return {
        lojas, abastecidas, abastecidasPorTipo,
        bonusLojas: Math.min(0.2, tiposAbastecidos * 0.05)
    };
}
// Resumo de UMA loja p/ o balão; null nas demais células.
function worldLojaInfoCelula(c, world) {
    const cfg = WORLD_LOJAS[c.itemId];
    if (!cfg) return null;
    const estoque = worldEstoqueLojaCelula(c);
    const moradores = worldTotalMoradoresNpc(world);
    return {
        tipo: c.itemId,
        nome: cfg.nome,
        capacidade: cfg.capacidade,
        total: estoque.total,
        livre: Math.max(0, cfg.capacidade - estoque.total),
        itens: estoque.itens,
        abastecido: estoque.total > 0,
        moradores,
        demandaDia: Math.min(cfg.demandaDia, moradores),
        demandaMaxDia: cfg.demandaDia,
        tetoLojasDiaSC: cfg.tetoProprioDiaSC || WORLD_LOJAS_TETO_DIA_SC,
        tetoProprio: !!cfg.tetoProprioDiaSC,
        margemPct: Math.round((((cfg.margem) || 1.25) - 1) * 100),
        textoVazio: cfg.textoVazio,
        ultimoConsumoEm: c.ultimoConsumoLoja ? new Date(c.ultimoConsumoLoja).getTime() : null,
        produtos: cfg.produtos.map(produto => ({
            produto,
            nome: worldNomeProdutoServidor(produto),
            precoCidadeSC: WORLD_PRODUCT_PRICES[produto] || null,
            precoVarejoSC: worldPrecoVarejoLoja(produto, cfg)
        }))
    };
}
// Vendas das lojas §63 já pagas hoje (teto compartilhado).
async function worldLojasHojeSC(userId, inicioDia) {
    const agg = await Transaction.aggregate([
        { $match: { userId, tipo: 'Recompensa SolidWorld', descricao: /^Loja SolidWorld/, valor: { $gt: 0 }, data: { $gte: inicioDia } } },
        { $group: { _id: null, total: { $sum: '$valor' } } }
    ]);
    return (agg[0] && agg[0].total) || 0;
}
// Rotina diária das lojas (1x/dia no /status, depois dos NPCs/remédios).
// Muta as células do perfil (o chamador salva) e devolve os avisos.
async function worldProcessarLojasDiario(world, userId) {
    const avisos = [];
    const moradores = worldTotalMoradoresNpc(world);
    if (moradores <= 0) return avisos;
    const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
    let vendidoHojeSC = await worldLojasHojeSC(userId, inicioDia);
    // §64: Centro Comercial tem teto próprio (contador separado).
    const aggShop = await Transaction.aggregate([
        { $match: { userId, tipo: 'Recompensa SolidWorld', descricao: /^Centro Comercial SolidWorld/, valor: { $gt: 0 }, data: { $gte: inicioDia } } },
        { $group: { _id: null, total: { $sum: '$valor' } } }
    ]);
    let vendidoShoppingHojeSC = (aggShop[0] && aggShop[0].total) || 0;
    for (const c of world.cells) {
        const cfg = WORLD_LOJAS[c.itemId];
        if (!cfg) continue;
        const estoque = worldEstoqueLojaCelula(c);
        if (estoque.total <= 0) { avisos.push(cfg.textoVazio); continue; }
        const demanda = Math.min(cfg.demandaDia, moradores);
        const tetoRestante = (cfg.tetoProprioDiaSC || WORLD_LOJAS_TETO_DIA_SC)
            - (cfg.tetoProprioDiaSC ? vendidoShoppingHojeSC : vendidoHojeSC);
        if (tetoRestante <= 0) continue; // teto compartilhado já atingido
        // Plano de venda (ordem do estoque), só o que cabe no teto.
        const plano = [];
        let restantes = demanda, valorRestante = tetoRestante;
        for (const e of (c.estoqueLoja || [])) {
            if (restantes <= 0) break;
            if (!cfg.produtos.includes(e.produto) || !(e.quantidade > 0)) continue;
            const preco = worldPrecoVarejoLoja(e.produto, cfg) || 0;
            if (preco <= 0) continue;
            const qtd = Math.min(e.quantidade, restantes, Math.floor(valorRestante / preco));
            if (qtd <= 0) continue;
            plano.push({ produto: e.produto, quantidade: qtd, valorSC: qtd * preco, _ref: e });
            restantes -= qtd; valorRestante -= qtd * preco;
        }
        const totalSC = plano.reduce((soma, cons) => soma + cons.valorSC, 0);
        if (!plano.length || totalSC <= 0) continue;
        // Paga ANTES de consumir: sem saldo, estoque intacto e aviso.
        const pagto = await distribuirRecompensaMundo(userId, totalSC,
            cfg.tetoProprioDiaSC
                ? `Centro Comercial SolidWorld — venda no shopping aos moradores (${c.x},${c.y})`
                : `Loja SolidWorld — venda na ${cfg.nome} aos moradores (${c.x},${c.y})`);
        if (!pagto.ok) {
            avisos.push(`Os moradores quiseram comprar na ${cfg.nome}, mas a tesouraria está sem saldo — nada foi vendido hoje.`);
            continue;
        }
        for (const cons of plano) cons._ref.quantidade -= cons.quantidade;
        c.estoqueLoja = (c.estoqueLoja || []).filter(e => e && e.quantidade > 0);
        c.ultimoConsumoLoja = new Date();
        if (typeof c.markModified === 'function') c.markModified('estoqueLoja');
        if (!pagto.semTransferencia) { if (cfg.tetoProprioDiaSC) vendidoShoppingHojeSC += totalSC; else vendidoHojeSC += totalSC; }
        const unidades = plano.reduce((soma, cons) => soma + cons.quantidade, 0);
        const texto = plano.map(cons => `${cons.quantidade} ${worldNomeProdutoServidor(cons.produto)}`).join(' + ');
        avisos.push(`Os moradores compraram ${unidades} ${unidades === 1 ? 'item' : 'itens'} na ${cfg.nome} (${texto}) por ${totalSC} SC!`);
    }
    return avisos;
}

// =========================================================================
// --- EXPANSÃO SOLIDCOIN WORLD (back-end): raridade, recursos, receitas,
// === mercado da cidade, tesouraria, missões e eventos ===
// =========================================================================

// Raridade (SPEC §5): 6 níveis. A chave vai em cada item (WORLD_ITEMS.raridade)
// e em WORLD_PRODUCT_RARITY; o catálogo devolvido por /api/world/status já
// inclui a raridade de cada item.
const WORLD_RARITY = {
    comum:    { nome: 'Comum',    cor: '#9ca3af' },
    incomum:  { nome: 'Incomum',  cor: '#22c55e' },
    raro:     { nome: 'Raro',     cor: '#3b82f6' },
    epico:    { nome: 'Épico',    cor: '#a855f7' },
    lendario: { nome: 'Lendário', cor: '#d4af37' },
    mitico:   { nome: 'Mítico',   cor: '#ef4444' }
};

// Chaves válidas de inventário (WorldInventory). Qualquer escrita no
// inventário passa por estas listas — nunca aceitar chave arbitrária do cliente.
const WORLD_RECURSO_KEYS = ['agua', 'energia', 'madeira', 'pedra', 'metal', 'alimentos'];
const WORLD_PRODUTO_KEYS = ['trigo', 'farinha', 'pao', 'milho', 'racao', 'feno', 'ovos', 'leite', 'tabuas', 'moveis', 'moveis_luxo',
    // Ampliação 10/12/2026: mel/lã (animais novos) + produtos das receitas novas.
    'mel', 'la', 'queijo', 'bolo', 'suco', 'geleia', 'cera', 'vela', 'mesa', 'cadeira', 'cerca',
    // Ingredientes da vida real (15/12/2026): cana (plantação), açúcar
    // (Moinho), sal (Salina) e fermento (Padaria) — vendáveis na cidade e
    // no mercado entre jogadores, como os demais produtos.
    'cana', 'acucar', 'sal', 'fermento',
    // Ração própria por animal (15/12/2026): ingredientes novos (soja,
    // farelo de soja, capim, cenoura) + 14 rações nomeadas. 'racao' e
    // 'feno' (legados genéricos) CONTINUAM na lista: estoque antigo segue
    // vendável/negociável/utilizável até acabar (migração §39).
    'soja', 'farelo_soja', 'capim', 'cenoura',
    'racao_galinha', 'racao_pato', 'racao_peru', 'racao_porco', 'racao_coelho',
    'racao_vaca', 'racao_cabra', 'racao_ovelha', 'racao_cavalo', 'xarope_abelha',
    'racao_peixe', 'racao_tilapia', 'racao_gato', 'racao_cachorro',
    // Economia da planilha/JSON (15/12/2026, §42.6): 18 produtos novos
    // vendáveis na cidade e negociáveis no mercado. Migração só de
    // acréscimos: inventários antigos ganham as chaves com 0.
    'peixe_fresco', 'file_tilapia', 'banha', 'fuba', 'oleo_vegetal',
    'manteiga', 'doce_leite', 'pao_mel', 'bolo_fuba', 'torta_frutas',
    'prato_feito', 'peixada', 'caixote', 'pregos', 'aco', 'sabao',
    'vidro', 'ferramentas',
    // Economia fase 2 (15/12/2026, §44): 41 produtos novos vendáveis na
    // cidade (exceto os 2 resíduos, que a cidade não compra — só mercado
    // entre jogadores, com preço-base de referência) e negociáveis no
    // mercado. Migração só de acréscimos: inventários antigos ganham as
    // chaves com 0.
    'carne_frango', 'carne_pato', 'carne_peru', 'carne_coelho',
    'carne_suina', 'carne_cabra', 'carne_ovelha', 'carne_bovina',
    'penas', 'ossos', 'couro', 'couro_macio',
    'frango_assado', 'assado_nobre', 'jantar_gourmet', 'linguica',
    'carne_seca', 'caldo_ossos', 'calcados_couro', 'almofada_penas',
    'residuo_organico', 'residuo_reciclavel', 'adubo_organico', 'biogas',
    'plastico_reciclado', 'papel_reciclado', 'sucata_metal', 'vidro_reciclado',
    'biocombustivel', 'papel_livros',
    'brita_areia', 'argila', 'calcario', 'quartzo', 'marmore', 'cobre',
    'aluminio', 'metal_nobre', 'cimento', 'blocos_concreto', 'componentes',
    // Materiais do reservatório (16/12/2026, §55): vendáveis na cidade e
    // negociáveis no mercado. Migração só de acréscimos (chaves com 0).
    'cano_pvc', 'vedacao_borracha', 'motor_eletrico',
    // Plantas medicinais e remédios (17/12/2026, §62): 5 ervas da
    // colheita final + 4 remédios do Laboratório Farmacêutico, todos
    // vendáveis na cidade e negociáveis no mercado. Migração só de
    // acréscimos: inventários antigos ganham as chaves com 0.
    'camomila', 'hortela', 'erva_cidreira', 'babosa', 'gengibre',
    'cha_medicinal', 'xarope_medicinal', 'pomada_babosa', 'comprimido_natural',
    // Vida real (§63): 3 colheitas novas + 5 produtos das cadeias novas.
    'algodao', 'tomate', 'flores', 'tecido', 'roupa', 'pizza', 'sorvete', 'buque_flores'];

// --- SEMENTES E REGA (reforma das cartas, 10/12/2026) ---
// Espécies plantáveis: dias mínimos de maturação + regas necessárias.
// O preço da semente é o MESMO preço do item no catálogo (WORLD_ITEMS);
// plantar consome a semente e não cobra SC extra. Máximo 1 rega por
// planta por dia (dia do calendário); sem rega, o crescimento PAUSA
// (a planta não morre). O crescimento é calculado NO SERVIDOR a partir
// de plantadoEm + regas (worldCalcularPlantio) — nunca confie no relógio
// do navegador. As sementes NÃO entram em WORLD_PRODUTO_KEYS: não são
// vendáveis no mercado nem na cidade — só plantam.
// Água gratuita por dia: 5 unidades no primeiro acesso do dia ao
// /api/world/status (1x/dia, registrado em WorldProfile.ultimoBonusAgua).
// Colheita final (12/12/2026): planta de espécie de semente NÃO produz
// ciclos eternos no mesmo lote. Ao colher, a planta sai do mapa, o lote
// fica livre para uma nova plantação e o inventário recebe +1 semente da
// própria espécie (todas as espécies), para replantar sem comprar. Vale
// também para plantas do kit inicial/legadas quando forem colhidas.
const WORLD_ESPECIES = {
    milho:    { dias: 2, regas: 2 },
    // Ingredientes da vida real (15/12/2026): cana-de-açúcar, 3 dias/3 regas.
    cana_acucar: { dias: 3, regas: 3 },
    // Ração própria por animal (15/12/2026).
    soja: { dias: 3, regas: 3 }, capim: { dias: 2, regas: 2 }, cenoura: { dias: 3, regas: 3 },
    // Plantas medicinais (§62): folha/flor colhe rápido (camomila e
    // hortelã 2 dias/2 regas, erva-cidreira 3/3); babosa (suculenta) e
    // gengibre (rizoma subterrâneo) demoram mais (4 dias/3 regas).
    camomila: { dias: 2, regas: 2 }, hortela: { dias: 2, regas: 2 },
    erva_cidreira: { dias: 3, regas: 3 }, babosa: { dias: 4, regas: 3 },
    gengibre: { dias: 4, regas: 3 },
    // Vida real (§63): flores colhem rápido; tomate 3/3; algodão (fibra
    // do capulho maduro) demora mais, 4 dias/3 regas.
    flores: { dias: 2, regas: 2 }, tomate: { dias: 3, regas: 3 }, algodao: { dias: 4, regas: 3 },
    trigo:    { dias: 2, regas: 2 },
    horta:    { dias: 3, regas: 3 },
    arvore:   { dias: 5, regas: 3 },
    pinheiro: { dias: 6, regas: 4 },
    palmeira: { dias: 6, regas: 4 },
    pomar:    { dias: 7, regas: 4 },
    // Ampliação 10/12/2026: mais árvores (dias/regas conforme a espécie).
    eucalipto:  { dias: 4, regas: 3 },
    limoeiro:   { dias: 4, regas: 3 },
    mangueira:  { dias: 4, regas: 3 },
    bananeira:  { dias: 5, regas: 3 },
    laranjeira: { dias: 5, regas: 3 },
    coqueiro:   { dias: 6, regas: 4 },
    abacateiro: { dias: 6, regas: 4 },
    cerejeira:  { dias: 7, regas: 4 }
};
const WORLD_SEMENTE_KEYS = Object.keys(WORLD_ESPECIES).map(id => 'semente_' + id);
const WORLD_AGUA_BONUS_DIARIO = 5;
// Nome curto da espécie, para o nome da semente ("Semente de Milho" —
// não "Semente de Plantação de Milho").
const WORLD_SEMENTE_NOMES = {
    milho: 'Milho', cana_acucar: 'Cana-de-Açúcar', soja: 'Soja', capim: 'Capim', cenoura: 'Cenoura',
    camomila: 'Camomila', hortela: 'Hortelã', erva_cidreira: 'Erva-Cidreira', babosa: 'Babosa', gengibre: 'Gengibre',
    algodao: 'Algodão', tomate: 'Tomate', flores: 'Flores',
    trigo: 'Trigo', horta: 'Horta', arvore: 'Árvore',
    pinheiro: 'Pinheiro', palmeira: 'Palmeira', pomar: 'Pomar',
    // Ampliação 10/12/2026.
    eucalipto: 'Eucalipto', limoeiro: 'Limoeiro', mangueira: 'Mangueira',
    bananeira: 'Bananeira', laranjeira: 'Laranjeira', coqueiro: 'Coqueiro',
    abacateiro: 'Abacateiro', cerejeira: 'Cerejeira'
};

// Dados da semente a partir do catálogo (FONTE ÚNICA: WORLD_ITEMS).
// Devolve null se o id não for uma semente válida.
function worldSementeInfo(sementeId) {
    const itemId = String(sementeId || '').replace(/^semente_/, '');
    const esp = WORLD_ESPECIES[itemId];
    const item = WORLD_ITEMS[itemId];
    if (!esp || !item) return null;
    return {
        sementeId, itemId,
        nome: `Semente de ${WORLD_SEMENTE_NOMES[itemId] || item.nome}`,
        preco: item.preco, nivelMin: item.nivelMin, xp: item.xp,
        dias: esp.dias, regas: esp.regas
    };
}

// Dias de calendário entre duas datas (0 = mesmo dia).
function worldDiasCalendario(de, ate) {
    const a = new Date(de); a.setHours(0, 0, 0, 0);
    const b = new Date(ate); b.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((b - a) / (24 * 60 * 60 * 1000)));
}

// Estado de crescimento de uma planta nascida de semente. Devolve null se
// a célula não for um plantio por semente (o kit inicial e as compras
// antigas não têm plantadoEm e continuam maduras, como antes).
// estagio: 0 broto, 1 crescendo, 2 quase pronta, 3 pronta para colher.
function worldCalcularPlantio(c, agoraMs) {
    const esp = WORLD_ESPECIES[c.itemId];
    if (!esp || !c.plantadoEm) return null;
    const diasDecorridos = worldDiasCalendario(c.plantadoEm, agoraMs);
    const regasFeitas = c.regasFeitas || 0;
    const regadaHoje = !!c.ultimaRega && worldDiasCalendario(c.ultimaRega, agoraMs) === 0;
    const pronta = regasFeitas >= esp.regas && diasDecorridos >= esp.dias;
    const precisaRegaHoje = !pronta && regasFeitas < esp.regas && !regadaHoje;
    const progresso = Math.min(regasFeitas / esp.regas, diasDecorridos / esp.dias);
    const estagio = pronta ? 3 : (progresso < 1 / 3 ? 0 : (progresso < 2 / 3 ? 1 : 2));
    return {
        estagio, pronta, precisaRegaHoje, regadaHoje,
        diasNecessarios: esp.dias, regasNecessarias: esp.regas,
        regasFeitas, diasDecorridos,
        diasRestantes: Math.max(0, esp.dias - diasDecorridos),
        regasRestantes: Math.max(0, esp.regas - regasFeitas),
        // Economia fase 2 (§44): adubo aplicado neste plantio e o bônus de
        // rendimento que a colheita final vai creditar (null sem adubo).
        adubado: !!c.adubadoEm,
        bonusAdubo: worldBonusAdubo(c)
    };
}

// Pronta para colher?
// - Planta nascida de semente: SOMENTE o crescimento (dias + regas). Não
//   há um segundo ciclo de 24h por cima: era essa divergência que fazia o
//   inspetor mostrar "Pronta para colher" (plantio.pronta) com o botão
//   habilitado, enquanto o servidor recusava pelo lastCollected recente
//   (ex.: planta madura já colhida na regra antiga). A colheita é final:
//   remove a planta, libera o lote e devolve 1 semente da espécie.
// - Planta do kit/legada (espécie de semente sem plantadoEm): continua
//   madura e espera o ciclo de 24h desde a colocação/última colheita
//   antiga; quando colhida, também sai do lote e rende 1 semente.
// - Animal antigo solto: alimentação + água + ciclo (worldEstadoAnimal).
// - Demais itens: só o ciclo de 24h, como antes.
function worldCelulaPronta(c, agoraMs) {
    const item = WORLD_ITEMS[c.itemId] || {};
    const produz = (item.producao || 0) > 0 || !!item.producaoRecurso;
    if (!produz) return false;
    if (WORLD_ANIMAIS[c.itemId]) return worldEstadoAnimal(c, agoraMs).pronto;
    if (worldEhAgua(c.itemId) && worldLitrosCelula(c) <= 0) return false; // §54: seco não coleta
    const plantio = worldCalcularPlantio(c, agoraMs);
    if (plantio) return plantio.pronta;
    return (agoraMs - new Date(c.lastCollected).getTime()) >= WORLD_HARVEST_CYCLE_MS;
}

// Planta de espécie de semente? (colheita final + 1 semente + lote livre)
function worldEhPlantaSemente(itemId) {
    return !!WORLD_ESPECIES[itemId];
}
function worldNomeSemente(itemId) {
    const info = worldSementeInfo('semente_' + itemId);
    return info ? info.nome : ('Semente de ' + itemId);
}

// Cadeias de produção — FONTE ÚNICA (servidor). inputs/outputs usam o formato
// { recursos: { chave: qtd }, produtos: { chave: qtd } }.
// A galinha NÃO consome mais ração na colheita (Parte 1 das cadeias): a
// ração é consumida ao ALIMENTAR (1 ração + 1 água por ciclo de 24h), e os
// +2 ovos vêm do producaoRecurso da galinha (WORLD_ITEMS), como nos demais
// animais (pato, peru, vaca, cabra, coelho, abelha). Sem comida ou sem
// água no ciclo, o animal não fica pronto para colher (ver
// worldEstadoAnimal) — a colheita em si não debita mais nada do inventário.
// Raridade dos produtos: todos Comum/Incomum, exceto 'moveis_luxo' (Raro),
// que não tem receita — é reservado para eventos e recompensas especiais.
const WORLD_RECIPES = {
    farinha: { id: 'farinha', nome: 'Farinha', buildingItemId: 'moinho', buildingNome: 'Moinho',
        inputs: { produtos: { trigo: 5 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { farinha: 3 } } },
    // Ingredientes da vida real (15/12/2026): pão de verdade leva farinha,
    // fermento, sal e água. Custo/tempo/saída inalterados.
    pao: { id: 'pao', nome: 'Pão', buildingItemId: 'padaria', buildingNome: 'Padaria',
        inputs: { recursos: { agua: 1 }, produtos: { farinha: 3, fermento: 1, sal: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { pao: 4 } } },
    // Fermento (15/12/2026): receita nova da Padaria — farinha + açúcar
    // fermentam e rendem 2 fermento (um para o pão, um de reserva/venda).
    fermento: { id: 'fermento', nome: 'Fermento', buildingItemId: 'padaria', buildingNome: 'Padaria',
        inputs: { produtos: { farinha: 1, acucar: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { fermento: 2 } } },
    // --- Ração própria por animal (15/12/2026, pedido de Amaury) ---
    // Cada espécie com a SUA ração e ingredientes da vida real. Três
    // locais: Moinho (grãos simples — galinha do iniciante INTACTA:
    // mesmos 4 milho → 3, 10 SC, 1h da ração genérica antiga), Celeiro
    // novo (forragem seca/peletizada: coelho e herbívoros) e Fábrica de
    // Rações nova (compostas/extrusadas: pato, peru, porco, peixes, pets).
    // Farelo de soja (proteína) é moído no Moinho a partir da soja.
    // A ração genérica e o feno genérico antigos saíram das receitas:
    // estoque/anúncios/produções antigas seguem válidos (migração §39).
    farelo_soja: { id: 'farelo_soja', nome: 'Farelo de Soja', buildingItemId: 'moinho', buildingNome: 'Moinho',
        inputs: { produtos: { soja: 3 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { farelo_soja: 2 } } },
    racao_galinha: { id: 'racao_galinha', nome: 'Ração de Galinha', buildingItemId: 'moinho', buildingNome: 'Moinho',
        inputs: { produtos: { milho: 4 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { racao_galinha: 3 } } },
    // Xarope de açúcar + água: alimentação real de apiário (abelha nv 3;
    // cana nv 2 → açúcar no Moinho nv 1, sem beco sem saída).
    xarope_abelha: { id: 'xarope_abelha', nome: 'Xarope de Abelha', buildingItemId: 'moinho', buildingNome: 'Moinho',
        inputs: { recursos: { agua: 1 }, produtos: { acucar: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { xarope_abelha: 2 } } },
    // Celeiro (400 SC, nível 3): forragem de capim seca/peletizada.
    racao_coelho: { id: 'racao_coelho', nome: 'Ração de Coelho', buildingItemId: 'celeiro', buildingNome: 'Celeiro',
        inputs: { produtos: { capim: 2, cenoura: 1, trigo: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { racao_coelho: 3 } } },
    racao_vaca: { id: 'racao_vaca', nome: 'Ração de Vaca', buildingItemId: 'celeiro', buildingNome: 'Celeiro',
        inputs: { produtos: { capim: 2, milho: 1, farelo_soja: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { racao_vaca: 3 } } },
    racao_cabra: { id: 'racao_cabra', nome: 'Ração de Cabra', buildingItemId: 'celeiro', buildingNome: 'Celeiro',
        inputs: { recursos: { alimentos: 1 }, produtos: { capim: 3, sal: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { racao_cabra: 3 } } },
    racao_ovelha: { id: 'racao_ovelha', nome: 'Ração de Ovelha', buildingItemId: 'celeiro', buildingNome: 'Celeiro',
        inputs: { produtos: { capim: 3, sal: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { racao_ovelha: 3 } } },
    racao_cavalo: { id: 'racao_cavalo', nome: 'Ração de Cavalo', buildingItemId: 'celeiro', buildingNome: 'Celeiro',
        inputs: { produtos: { capim: 2, milho: 1, cenoura: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { racao_cavalo: 3 } } },
    // Fábrica de Rações (500 SC, nível 3): compostas com farelo de soja.
    racao_pato: { id: 'racao_pato', nome: 'Ração de Pato', buildingItemId: 'fabrica_racoes', buildingNome: 'Fábrica de Rações',
        inputs: { recursos: { alimentos: 1 }, produtos: { milho: 2, farelo_soja: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { racao_pato: 3 } } },
    // Peru pede mais proteína que as outras aves: 2 farelos.
    racao_peru: { id: 'racao_peru', nome: 'Ração de Peru', buildingItemId: 'fabrica_racoes', buildingNome: 'Fábrica de Rações',
        inputs: { produtos: { milho: 1, farelo_soja: 2, trigo: 1 } }, custoSC: 12, duracaoMin: 60, outputs: { produtos: { racao_peru: 3 } } },
    racao_porco: { id: 'racao_porco', nome: 'Ração de Porco', buildingItemId: 'fabrica_racoes', buildingNome: 'Fábrica de Rações',
        inputs: { produtos: { milho: 2, farelo_soja: 1, trigo: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { racao_porco: 3 } } },
    // Peixe: pellet com farinha de trigo como ligante; tilápia (herbívora)
    // leva mais alimentos vegetais e menos proteína.
    racao_peixe: { id: 'racao_peixe', nome: 'Ração de Peixe', buildingItemId: 'fabrica_racoes', buildingNome: 'Fábrica de Rações',
        inputs: { produtos: { milho: 1, farelo_soja: 1, farinha: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { racao_peixe: 3 } } },
    racao_tilapia: { id: 'racao_tilapia', nome: 'Ração de Tilápia', buildingItemId: 'fabrica_racoes', buildingNome: 'Fábrica de Rações',
        inputs: { recursos: { alimentos: 2 }, produtos: { milho: 1, farelo_soja: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { racao_tilapia: 3 } } },
    // Pets (extrusão, 2h): gato com proteína animal (ovos + leite);
    // cachorro com milho, farelo e ovos.
    racao_gato: { id: 'racao_gato', nome: 'Ração de Gato', buildingItemId: 'fabrica_racoes', buildingNome: 'Fábrica de Rações',
        inputs: { produtos: { milho: 1, farelo_soja: 1, ovos: 1, leite: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { racao_gato: 3 } } },
    racao_cachorro: { id: 'racao_cachorro', nome: 'Ração de Cachorro', buildingItemId: 'fabrica_racoes', buildingNome: 'Fábrica de Rações',
        inputs: { produtos: { milho: 2, farelo_soja: 1, ovos: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { racao_cachorro: 3 } } },
    // Açúcar (15/12/2026): receita nova do Moinho — a cana-de-açúcar é
    // moída e vira açúcar (bolo, geleia e fermento usam).
    acucar: { id: 'acucar', nome: 'Açúcar', buildingItemId: 'moinho', buildingNome: 'Moinho',
        inputs: { produtos: { cana: 3 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { acucar: 2 } } },
    tabuas: { id: 'tabuas', nome: 'Tábuas', buildingItemId: 'serraria', buildingNome: 'Serraria',
        inputs: { recursos: { madeira: 5 } }, custoSC: 0, duracaoMin: 60, outputs: { produtos: { tabuas: 4 } } },
    // Ingredientes da vida real (15/12/2026): móvel de verdade leva tábuas
    // e metal (pregos/parafusos). Custo/tempo/saída inalterados.
    moveis: { id: 'moveis', nome: 'Móveis', buildingItemId: 'marcenaria', buildingNome: 'Marcenaria',
        inputs: { recursos: { metal: 1 }, produtos: { tabuas: 4 } }, custoSC: 20, duracaoMin: 120, outputs: { produtos: { moveis: 2 } } },
    // --- Ampliação 10/12/2026: completa as cadeias (leite → queijo,
    // ovos → bolo, mel → cera → vela, frutas → suco/geleia,
    // madeira → cerca, tábuas → mesa/cadeira). Mesmas regras: insumos do
    // inventário, custo SC ao admin, duração, +10 XP ao coletar. ---
    // Ingredientes da vida real (15/12/2026): queijo leva sal; bolo leva
    // farinha, ovos, leite e açúcar (pedido de Amaury — faltava o leite).
    // Custo/tempo/saída inalterados nas duas.
    queijo: { id: 'queijo', nome: 'Queijo', buildingItemId: 'queijaria', buildingNome: 'Queijaria',
        inputs: { produtos: { leite: 3, sal: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { queijo: 2 } } },
    bolo: { id: 'bolo', nome: 'Bolo', buildingItemId: 'padaria', buildingNome: 'Padaria',
        inputs: { produtos: { farinha: 2, ovos: 2, leite: 1, acucar: 1 } }, custoSC: 20, duracaoMin: 180, outputs: { produtos: { bolo: 2 } } },
    suco: { id: 'suco', nome: 'Suco', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { recursos: { alimentos: 3 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { suco: 2 } } },
    // Ingredientes da vida real (15/12/2026): geleia leva açúcar (o suco
    // continua natural, sem açúcar). Custo/tempo/saída inalterados.
    geleia: { id: 'geleia', nome: 'Geleia', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { recursos: { alimentos: 3 }, produtos: { acucar: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { geleia: 2 } } },
    cera: { id: 'cera', nome: 'Cera de Abelha', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { mel: 2 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { cera: 2 } } },
    vela: { id: 'vela', nome: 'Vela', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { cera: 2 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { vela: 2 } } },
    cerca: { id: 'cerca', nome: 'Cerca', buildingItemId: 'serraria', buildingNome: 'Serraria',
        inputs: { recursos: { madeira: 3 } }, custoSC: 0, duracaoMin: 60, outputs: { produtos: { cerca: 2 } } },
    mesa: { id: 'mesa', nome: 'Mesa', buildingItemId: 'marcenaria', buildingNome: 'Marcenaria',
        inputs: { produtos: { tabuas: 3 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { mesa: 1 } } },
    cadeira: { id: 'cadeira', nome: 'Cadeira', buildingItemId: 'marcenaria', buildingNome: 'Marcenaria',
        inputs: { produtos: { tabuas: 2 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { cadeira: 2 } } },
    // --- Economia da planilha/JSON (15/12/2026, §42.6 Bloco B): 15 receitas
    // novas em 7 prédios existentes, reprecificadas pela escala atual
    // (insumos aos preços atuais + custo SC + margem pequena vendendo à
    // cidade). Nenhuma receita/preço existente muda. Insumo sempre com
    // fonte jogável; id da receita = chave do produto de saída.
    // Moinho (nv1): fubá de milho moído; óleo de soja prensada (receita
    // separada do farelo — juntar mudaria a receita que alimenta 7 rações).
    fuba: { id: 'fuba', nome: 'Fubá', buildingItemId: 'moinho', buildingNome: 'Moinho',
        inputs: { produtos: { milho: 3 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { fuba: 2 } } },
    oleo_vegetal: { id: 'oleo_vegetal', nome: 'Óleo Vegetal', buildingItemId: 'moinho', buildingNome: 'Moinho',
        inputs: { produtos: { soja: 3 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { oleo_vegetal: 2 } } },
    // Queijaria (nv5): manteiga (leite batido + sal) e doce de leite
    // (leite cozido com açúcar).
    manteiga: { id: 'manteiga', nome: 'Manteiga', buildingItemId: 'queijaria', buildingNome: 'Queijaria',
        inputs: { produtos: { leite: 2, sal: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { manteiga: 2 } } },
    doce_leite: { id: 'doce_leite', nome: 'Doce de Leite', buildingItemId: 'queijaria', buildingNome: 'Queijaria',
        inputs: { produtos: { leite: 3, acucar: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { doce_leite: 2 } } },
    // Padaria (nv4): pão de mel (farinha, mel, ovos, leite), bolo de fubá
    // (fubá novo do Moinho) e torta de frutas (farinha, manteiga nova,
    // açúcar e alimentos da horta/pomar).
    pao_mel: { id: 'pao_mel', nome: 'Pão de Mel', buildingItemId: 'padaria', buildingNome: 'Padaria',
        inputs: { produtos: { farinha: 1, mel: 2, ovos: 2, leite: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { pao_mel: 2 } } },
    bolo_fuba: { id: 'bolo_fuba', nome: 'Bolo de Fubá', buildingItemId: 'padaria', buildingNome: 'Padaria',
        inputs: { produtos: { fuba: 2, ovos: 2, leite: 1, acucar: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { bolo_fuba: 2 } } },
    torta_frutas: { id: 'torta_frutas', nome: 'Torta de Frutas', buildingItemId: 'padaria', buildingNome: 'Padaria',
        inputs: { recursos: { alimentos: 2 }, produtos: { farinha: 2, manteiga: 1, acucar: 1 } }, custoSC: 25, duracaoMin: 180, outputs: { produtos: { torta_frutas: 2 } } },
    // Restaurante (nv6): prato feito (ovos, cenoura, alimentos, óleo) e
    // peixada de tilápia (filé novo, alimentos, sal, óleo) — sem carne,
    // coco ou limão específicos (sem fonte hoje; §42.5).
    prato_feito: { id: 'prato_feito', nome: 'Prato Feito', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { recursos: { alimentos: 2 }, produtos: { ovos: 2, cenoura: 1, oleo_vegetal: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { prato_feito: 2 } } },
    peixada: { id: 'peixada', nome: 'Peixada de Tilápia', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { recursos: { alimentos: 2 }, produtos: { file_tilapia: 2, sal: 1, oleo_vegetal: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { peixada: 2 } } },
    // Marcenaria (nv5): caixote de tábuas pregado com pregos novos.
    caixote: { id: 'caixote', nome: 'Caixote de Madeira', buildingItemId: 'marcenaria', buildingNome: 'Marcenaria',
        inputs: { produtos: { tabuas: 2, pregos: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { caixote: 2 } } },
    // Mina de Metal (nv6, ganha receitas — antes só colhia metal): pregos
    // do metal e aço fundido com madeira (lenha da fundição).
    pregos: { id: 'pregos', nome: 'Pregos', buildingItemId: 'mina_metal', buildingNome: 'Mina de Metal',
        inputs: { recursos: { metal: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { pregos: 3 } } },
    aco: { id: 'aco', nome: 'Aço', buildingItemId: 'mina_metal', buildingNome: 'Mina de Metal',
        inputs: { recursos: { metal: 2, madeira: 2 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { aco: 2 } } },
    // Fábrica (nv8): sabão natural (óleo + banha nova + cera; a soda fica
    // no custo, como o pavio da vela), vidro (pedra + energia — primeira
    // receita que consome energia de verdade) e ferramentas (aço novo +
    // tábuas, produto Raro).
    sabao: { id: 'sabao', nome: 'Sabão Natural', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { oleo_vegetal: 1, banha: 1, cera: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { sabao: 2 } } },
    vidro: { id: 'vidro', nome: 'Vidro', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { recursos: { pedra: 3, energia: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { vidro: 2 } } },
    ferramentas: { id: 'ferramentas', nome: 'Ferramentas', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { aco: 2, tabuas: 1 } }, custoSC: 20, duracaoMin: 120, outputs: { produtos: { ferramentas: 2 } } },
    // --- Economia fase 2 (15/12/2026, §44): 25 receitas novas reprecificadas
    // pela escala atual (insumos aos preços atuais + custo SC + margem
    // pequena vendendo à cidade; contas em §44). Nenhuma receita existente
    // muda. Carnes vêm do abate no Frigorífico (WORLD_ABATE), resíduos da
    // coleta manual (WORLD_RESIDUOS) e os minérios das camadas das minas.
    // Frigorífico (nv5): embutido e carne seca com sal da Salina.
    linguica: { id: 'linguica', nome: 'Linguiça', buildingItemId: 'frigorifico', buildingNome: 'Frigorífico',
        inputs: { produtos: { carne_suina: 2, sal: 1 } }, custoSC: 8, duracaoMin: 120, outputs: { produtos: { linguica: 3 } } },
    carne_seca: { id: 'carne_seca', nome: 'Carne Seca', buildingItemId: 'frigorifico', buildingNome: 'Frigorífico',
        inputs: { produtos: { carne_bovina: 2, sal: 2 } }, custoSC: 10, duracaoMin: 180, outputs: { produtos: { carne_seca: 3 } } },
    // Restaurante (nv6): pratos com carne da planilha, adaptados aos
    // ingredientes com fonte (assado nobre sem palmito/flor de sal; jantar
    // gourmet com queijo/torta atuais em vez de queijo fino/torta de cereja).
    frango_assado: { id: 'frango_assado', nome: 'Frango Assado', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { produtos: { carne_frango: 2, cenoura: 1, oleo_vegetal: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { frango_assado: 2 } } },
    assado_nobre: { id: 'assado_nobre', nome: 'Assado Nobre', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { recursos: { alimentos: 2 }, produtos: { carne_peru: 1, carne_suina: 1, pao: 1 } }, custoSC: 20, duracaoMin: 180, outputs: { produtos: { assado_nobre: 2 } } },
    jantar_gourmet: { id: 'jantar_gourmet', nome: 'Jantar Gourmet', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { recursos: { alimentos: 2 }, produtos: { carne_bovina: 2, queijo: 1, torta_frutas: 1 } }, custoSC: 25, duracaoMin: 180, outputs: { produtos: { jantar_gourmet: 2 } } },
    caldo_ossos: { id: 'caldo_ossos', nome: 'Caldo de Ossos', buildingItemId: 'restaurante', buildingNome: 'Restaurante',
        inputs: { recursos: { alimentos: 2 }, produtos: { ossos: 2, sal: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { caldo_ossos: 2 } } },
    // Fábrica (nv8) e Marcenaria (nv5): uso dos subprodutos do abate.
    calcados_couro: { id: 'calcados_couro', nome: 'Calçados e Selas de Couro', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { couro: 2, couro_macio: 1, la: 1 } }, custoSC: 20, duracaoMin: 180, outputs: { produtos: { calcados_couro: 2 } } },
    almofada_penas: { id: 'almofada_penas', nome: 'Almofada de Penas', buildingItemId: 'marcenaria', buildingNome: 'Marcenaria',
        inputs: { produtos: { penas: 3, plastico_reciclado: 1 } }, custoSC: 8, duracaoMin: 60, outputs: { produtos: { almofada_penas: 2 } } },
    // Centro de Reciclagem (nv4, já existia colhendo 4 SC/ciclo — ganha
    // receitas): resíduo orgânico + capim vira adubo E biogás (saída dupla,
    // como na planilha rec_composto, reprecificada); resíduo reciclável
    // vira plástico/papel/sucata/vidro reciclado (planilha juntava em pares;
    // aqui uma receita por produto, id = produto de saída).
    adubo_organico: { id: 'adubo_organico', nome: 'Adubo Orgânico', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { residuo_organico: 6, capim: 2 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { adubo_organico: 2, biogas: 1 } } },
    plastico_reciclado: { id: 'plastico_reciclado', nome: 'Plástico Reciclado', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { residuo_reciclavel: 4 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { plastico_reciclado: 2 } } },
    papel_reciclado: { id: 'papel_reciclado', nome: 'Papel Reciclado', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { residuo_reciclavel: 4 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { papel_reciclado: 2 } } },
    sucata_metal: { id: 'sucata_metal', nome: 'Sucata Metálica', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { residuo_reciclavel: 5 } }, custoSC: 8, duracaoMin: 120, outputs: { produtos: { sucata_metal: 2 } } },
    vidro_reciclado: { id: 'vidro_reciclado', nome: 'Vidro Reciclado', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { residuo_reciclavel: 4 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { vidro_reciclado: 2 } } },
    // Fábrica (nv8): uso real do biogás e do papel reciclado.
    biocombustivel: { id: 'biocombustivel', nome: 'Biocombustível', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { cana: 2, soja: 1, biogas: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { biocombustivel: 2 } } },
    papel_livros: { id: 'papel_livros', nome: 'Papel e Livros', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { papel_reciclado: 2, tabuas: 1 } }, custoSC: 8, duracaoMin: 60, outputs: { produtos: { papel_livros: 2 } } },
    // Mineração em camadas: Mina de Pedra (nv4, camada rasa) brita/argila/
    // calcário a partir da pedra colhida (planilha pedia lenha, sem fonte —
    // madeira é o escoramento/combustível, como no aço); Mina de Metal
    // (nv6) refina cobre e alumínio do metal (alumínio consome energia, o
    // refino real); Mina Profunda (nv7, nova) mármore e metais nobres.
    brita_areia: { id: 'brita_areia', nome: 'Brita e Areia', buildingItemId: 'mina_pedra', buildingNome: 'Mina de Pedra',
        inputs: { recursos: { pedra: 2, madeira: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { brita_areia: 3 } } },
    argila: { id: 'argila', nome: 'Argila', buildingItemId: 'mina_pedra', buildingNome: 'Mina de Pedra',
        inputs: { recursos: { pedra: 2, agua: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { argila: 2 } } },
    calcario: { id: 'calcario', nome: 'Calcário', buildingItemId: 'mina_pedra', buildingNome: 'Mina de Pedra',
        inputs: { recursos: { pedra: 3 } }, custoSC: 8, duracaoMin: 120, outputs: { produtos: { calcario: 2 } } },
    cobre: { id: 'cobre', nome: 'Cobre', buildingItemId: 'mina_metal', buildingNome: 'Mina de Metal',
        inputs: { recursos: { metal: 1, energia: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { cobre: 2 } } },
    aluminio: { id: 'aluminio', nome: 'Alumínio', buildingItemId: 'mina_metal', buildingNome: 'Mina de Metal',
        inputs: { recursos: { metal: 1, energia: 2 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { aluminio: 2 } } },
    marmore: { id: 'marmore', nome: 'Mármore', buildingItemId: 'mina_profunda', buildingNome: 'Mina Profunda',
        inputs: { recursos: { pedra: 3 }, produtos: { quartzo: 1 } }, custoSC: 12, duracaoMin: 180, outputs: { produtos: { marmore: 2 } } },
    metal_nobre: { id: 'metal_nobre', nome: 'Metais Nobres (Ouro/Prata)', buildingItemId: 'mina_profunda', buildingNome: 'Mina Profunda',
        inputs: { produtos: { quartzo: 2, biocombustivel: 1 } }, custoSC: 20, duracaoMin: 180, outputs: { produtos: { metal_nobre: 1 } } },
    // Fábrica (nv8): dependentes da mineração com cadeia completa.
    cimento: { id: 'cimento', nome: 'Cimento e Tijolos', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { calcario: 2, argila: 1, brita_areia: 1 } }, custoSC: 15, duracaoMin: 180, outputs: { produtos: { cimento: 2 } } },
    blocos_concreto: { id: 'blocos_concreto', nome: 'Blocos de Concreto', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { cimento: 2, brita_areia: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { blocos_concreto: 2 } } },
    componentes: { id: 'componentes', nome: 'Componentes Solares/Eólicos', buildingItemId: 'fabrica', buildingNome: 'Fábrica',
        inputs: { produtos: { quartzo: 1, cobre: 1, aluminio: 1, sucata_metal: 1 } }, custoSC: 25, duracaoMin: 180, outputs: { produtos: { componentes: 1 } } },
    // --- Materiais do Reservatório com Bomba (16/12/2026, §55) ---
    // Pedido do Amaury: o reservatório e a bomba são FEITOS com materiais
    // reais; o que faltava foi adicionado com fonte completa até o nível
    // 4 (o nível do reservatório). Aço/pregos (Mina de Metal nv6),
    // componentes/vidro (Fábrica nv8) e cobre (nv6) NÃO entram: seriam
    // beco sem saída para quem acabou de liberar o reservatório. As três
    // peças novas saem do Centro de Reciclagem (nv4), que já fazia o
    // plástico e a sucata: cano de PVC moldado do plástico reciclado,
    // vedação de borracha recuperada de pneu/borracha do resíduo
    // reciclável e motor elétrico rebobinado/montado da sucata metálica
    // (carcaça e fio de cobre da sucata) com carcaça de plástico.
    // Consumo do prédio (§45) soma 1 energia + 1 água por produção.
    cano_pvc: { id: 'cano_pvc', nome: 'Cano de PVC', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { plastico_reciclado: 2 } }, custoSC: 8, duracaoMin: 60, outputs: { produtos: { cano_pvc: 2 } } },
    vedacao_borracha: { id: 'vedacao_borracha', nome: 'Vedação de Borracha', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { residuo_reciclavel: 3 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { vedacao_borracha: 2 } } },
    motor_eletrico: { id: 'motor_eletrico', nome: 'Motor Elétrico', buildingItemId: 'reciclagem', buildingNome: 'Centro de Reciclagem',
        inputs: { produtos: { sucata_metal: 2, plastico_reciclado: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { motor_eletrico: 1 } } },
    // --- Remédios do Laboratório Farmacêutico (17/12/2026, §62) ---
    // Ingredientes da vida real, todos com fonte jogável antes do nível
    // 5 do laboratório: ervas das sementes novas (nv2/3), água (bônus/
    // rio), mel (abelha nv3), açúcar (cana nv2 + Moinho), cera de abelha
    // (mel na Fábrica nv8 — a pomada é o remédio "tardio" da cadeia) e
    // óleo vegetal (soja nv2 + Moinho). Consumo do prédio (§45):
    // 2 energia + 1 água por produção (esterilização/equipamentos).
    // Chá: infusão de camomila + erva-cidreira em água quente.
    cha_medicinal: { id: 'cha_medicinal', nome: 'Chá Medicinal', buildingItemId: 'laboratorio_farmaceutico', buildingNome: 'Laboratório Farmacêutico',
        inputs: { recursos: { agua: 1 }, produtos: { camomila: 2, erva_cidreira: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { cha_medicinal: 3 } } },
    // Xarope: gengibre cozido com mel e açúcar (conservante/espessante).
    xarope_medicinal: { id: 'xarope_medicinal', nome: 'Xarope Medicinal', buildingItemId: 'laboratorio_farmaceutico', buildingNome: 'Laboratório Farmacêutico',
        inputs: { produtos: { gengibre: 2, mel: 2, acucar: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { xarope_medicinal: 3 } } },
    // Pomada: gel de babosa em base de cera de abelha + óleo vegetal.
    pomada_babosa: { id: 'pomada_babosa', nome: 'Pomada de Babosa', buildingItemId: 'laboratorio_farmaceutico', buildingNome: 'Laboratório Farmacêutico',
        inputs: { produtos: { babosa: 2, cera: 1, oleo_vegetal: 1 } }, custoSC: 8, duracaoMin: 120, outputs: { produtos: { pomada_babosa: 2 } } },
    // Comprimido: hortelã + camomila prensadas com açúcar (excipiente).
    comprimido_natural: { id: 'comprimido_natural', nome: 'Comprimido Natural', buildingItemId: 'laboratorio_farmaceutico', buildingNome: 'Laboratório Farmacêutico',
        inputs: { produtos: { hortela: 2, camomila: 1, acucar: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { comprimido_natural: 3 } } },
    // --- Vida real (§63): cadeias novas, ingredientes reais com fonte ---
    // Tecido: fibra de algodão fiada/tecido com lã (mistura real).
    tecido: { id: 'tecido', nome: 'Tecido', buildingItemId: 'fabrica_textil', buildingNome: 'Fábrica Têxtil',
        inputs: { produtos: { algodao: 3, la: 1 } }, custoSC: 10, duracaoMin: 120, outputs: { produtos: { tecido: 2 } } },
    // Roupa: tecido cortado/costurado; o plástico reciclado entra como
    // botões/zíper/etiqueta (aviamentos reais).
    roupa: { id: 'roupa', nome: 'Roupa', buildingItemId: 'fabrica_textil', buildingNome: 'Fábrica Têxtil',
        inputs: { produtos: { tecido: 2, plastico_reciclado: 1 } }, custoSC: 15, duracaoMin: 180, outputs: { produtos: { roupa: 2 } } },
    // Pizza: massa de farinha, molho de tomate, queijo e um fio de óleo.
    pizza: { id: 'pizza', nome: 'Pizza', buildingItemId: 'pizzaria', buildingNome: 'Pizzaria',
        inputs: { produtos: { farinha: 2, queijo: 1, tomate: 2, oleo_vegetal: 1 } }, custoSC: 15, duracaoMin: 120, outputs: { produtos: { pizza: 2 } } },
    // Sorvete: leite + açúcar + frutas (alimentos da horta/pomar).
    sorvete: { id: 'sorvete', nome: 'Sorvete', buildingItemId: 'sorveteria', buildingNome: 'Sorveteria',
        inputs: { recursos: { alimentos: 2 }, produtos: { leite: 2, acucar: 1 } }, custoSC: 10, duracaoMin: 60, outputs: { produtos: { sorvete: 3 } } },
    // Buquê: flores amarradas com papel reciclado (embalagem real).
    buque_flores: { id: 'buque_flores', nome: 'Buquê de Flores', buildingItemId: 'floricultura', buildingNome: 'Floricultura',
        inputs: { produtos: { flores: 3, papel_reciclado: 1 } }, custoSC: 5, duracaoMin: 60, outputs: { produtos: { buque_flores: 2 } } }
};

// =========================================================================
// --- ENERGIA/AGUA NAS FABRICAS + ESTRADA PERTO (16/12/2026, §45) ---
// Pedido do Amaury: "as fabricas precisam de energia para funcionar e as
// que precisam de energia e agua para produzir voce adiciona; e as
// fabricas e casas tem que ter estrada por perto para ser construidas."
//
// CONSUMO: por producao (receita), debitado do inventario ao INICIAR a
// producao, junto dos demais insumos (inputs efetivos = inputs da receita
// + consumo do predio). Tabela por predio, bom senso da vida real:
//   so energia: moinho avancado/celeiro/serraria/marcenaria/mina_pedra/
//     mina_metal (maquinas; forragem seca nao leva agua; britagem a seco)
//   energia+agua: fabrica_racoes (extrusao a vapor), padaria (forno +
//     massa/limpeza), queijaria (pasteurizacao/refrigeracao + lavagem),
//     frigorifico (camara fria + higienizacao), restaurante (fogao +
//     lavagem), reciclagem (lavagem/triagem), mina_profunda (ventilacao/
//     bombeamento + refrigeracao da broca), fabrica (maquinas + processo)
// REGRA DE OURO (iniciante): o Moinho e manual nas receitas basicas
// (racao_galinha, farinha, fuba = moagem simples) — consumo ZERO, entao
// kit -> milho -> racao de galinha -> ovos nunca exige energia/agua que o
// iniciante nao tem. So as avancadas do moinho (farelo_soja, oleo_vegetal,
// acucar, xarope_abelha) consomem 1 energia. Ingredientes que ja existiam
// somam: pao = 1 agua da massa + 1 do consumo; vidro = 1 energia da
// receita + 2 da Fabrica; cobre/aluminio idem na Mina de Metal; argila
// mantem 1 agua; xarope mantem 1 agua. Teto por producao: 3 energia /
// 2 agua. Abate no Frigorifico consome 1 energia + 1 agua por animal.
// Fontes ajustadas para a conta fechar (§45): Energia Solar nivel 6->3 e
// 2->3 energia/ciclo de 24h; Usina Eolica 4->6/ciclo (precos e SC/ciclo
// iguais — tetos e tesouraria intactos; energia tambem e negociavel no
// mercado entre jogadores). Agua: bonus diario 5 + Rio 3/ciclo (nv2) +
// Lago 5/ciclo (nv5), como ja era. Colheita de ciclo (SC/recursos:
// salina por evaporacao, minas, solar/eolica, rio/lago) nao consome —
// o consumo e das producoes por receita e do abate. Producoes ja em
// andamento coletam pelos outputs gravados (migracao segura).
const WORLD_CONSUMO_PREDIO = {
    moinho:         { energia: 1, agua: 0, manual: ['racao_galinha', 'farinha', 'fuba'] },
    celeiro:        { energia: 1, agua: 0 },
    serraria:       { energia: 1, agua: 0 },
    marcenaria:     { energia: 1, agua: 0 },
    mina_pedra:     { energia: 1, agua: 0 },
    mina_metal:     { energia: 1, agua: 0 },
    fabrica_racoes: { energia: 2, agua: 1 },
    padaria:        { energia: 1, agua: 1 },
    queijaria:      { energia: 1, agua: 1 },
    frigorifico:    { energia: 2, agua: 1 },
    restaurante:    { energia: 1, agua: 1 },
    reciclagem:     { energia: 1, agua: 1 },
    mina_profunda:  { energia: 2, agua: 1 },
    fabrica:        { energia: 2, agua: 1 },
    // §62: laboratório esteriliza e roda equipamentos (energia+água).
    laboratorio_farmaceutico: { energia: 2, agua: 1 },
    // §63: tear/costura e freezer consomem energia; forno da pizza e
    // refrigeração/água das flores, energia+água.
    fabrica_textil: { energia: 2, agua: 1 },
    pizzaria: { energia: 1, agua: 1 },
    sorveteria: { energia: 2, agua: 1 },
    floricultura: { energia: 1, agua: 1 }
};
const WORLD_CONSUMO_ABATE = { energia: 1, agua: 1 };
function worldConsumoReceita(receita) {
    const cfg = receita && WORLD_CONSUMO_PREDIO[receita.buildingItemId];
    if (!cfg || (cfg.manual && cfg.manual.includes(receita.id))) return { energia: 0, agua: 0, manual: !!cfg };
    return { energia: cfg.energia || 0, agua: cfg.agua || 0, manual: false };
}
// Inputs efetivos da receita (ingredientes + consumo do predio), copia
// profunda rasa por inventario — nunca muta WORLD_RECIPES.
function worldInputsEfetivos(receita) {
    const inputs = { recursos: { ...((receita.inputs && receita.inputs.recursos) || {}) }, produtos: { ...((receita.inputs && receita.inputs.produtos) || {}) } };
    const consumo = worldConsumoReceita(receita);
    if (consumo.energia) inputs.recursos.energia = (inputs.recursos.energia || 0) + consumo.energia;
    if (consumo.agua) inputs.recursos.agua = (inputs.recursos.agua || 0) + consumo.agua;
    if (!Object.keys(inputs.recursos).length) delete inputs.recursos;
    if (!Object.keys(inputs.produtos).length) delete inputs.produtos;
    return inputs;
}
function worldReceitasSerializadas() {
    const out = {};
    for (const [id, r] of Object.entries(WORLD_RECIPES)) {
        out[id] = { ...r, inputs: worldInputsEfetivos(r), consumo: worldConsumoReceita(r) };
    }
    return out;
}
function worldDicaFaltaRecurso(chave) {
    if (chave === 'energia') return 'Consiga energia colhendo Energia Solar (nível 3) ou Usina Eólica (nível 7), ou compre energia no mercado entre jogadores.';
    if (chave === 'agua') return 'Consiga água no bônus diário de 5 ao abrir o jogo, colhendo 1 por ciclo do Rio ou Lago, bombeando com um Reservatório com Bomba ao lado da água, ou compre água no mercado entre jogadores.';
    return '';
}

// ESTRADA PERTO: fabricas (predios de producao por receita + Salina) e
// casas (residencias de moradores + casas de animais) so podem ser
// CONSTRUIDAS/MOVIDAS para lote vizinho de uma estrada — vizinho nos 8
// lotes ao redor (ortogonal OU diagonal). Isentos: plantacao/plantas,
// rio/lago, Tanque de Peixes (a agua manda: continua exigindo rio/lago
// ao lado), decoracao/servicos (parque, ponte, mercado, escola, hospital,
// banco, shopping, centro comunitario), energia (solar/eolica) e a
// propria estrada (construivel em qualquer lote livre liberado).
// Cidades existentes: construcao ja colocada sem estrada continua
// funcionando/produzindo/coletando aluguel normalmente (nada e removido
// nem bloqueado) — a regra vale para construir novo e para o destino do
// Mover de lugar. Mover uma estrada nao pode deixar sem estrada uma
// fabrica/casa que TINHA estrada (mesmo padrao do rio/lago x tanque);
// quem ja estava sem estrada nao trava o mover dos outros.
const WORLD_PREDIOS_FABRICA = [...Object.keys(WORLD_CONSUMO_PREDIO), 'salina', 'chocadeira', 'reservatorio_agua', 'irrigacao_automatica']; // §54: reservatório é fábrica (estrada ao lado) // §49: chocadeira é fábrica (estrada ao lado)
function worldPrecisaEstrada(itemId) {
    if (WORLD_PREDIOS_FABRICA.includes(itemId)) return true;
    // §62: a Farmácia é loja de rua — moradores chegam pela estrada
    // (ao lado, ou em cima do asfalto como as demais lojas §59). O
    // laboratório já entra pela lista de fábricas (consome energia/água).
    if (itemId === 'farmacia') return true;
    // §63: lojas de rua novas também precisam de estrada (clientes
    // chegam pela rua; em cima do asfalto vale, §59). Pizzaria/
    // sorveteria/floricultura/fábrica têxtil já entram como fábrica.
    if (itemId === 'loja_roupas' || itemId === 'pet_shop') return true;
    if (WORLD_RESIDENCIAS[itemId]) return true;
    const item = WORLD_ITEMS[itemId];
    return !!(item && item.casaAnimal && item.casaAnimal !== 'tanque_peixes');
}
function worldTemEstradaPerto(cells, x, y) {
    return (cells || []).some(c => worldEhEstrada(c) &&
        Math.abs(c.x - x) <= 1 && Math.abs(c.y - y) <= 1 && !(c.x === x && c.y === y));
}
// §59 (17/12/2026, pedido do Amaury): o lote da estrada é asfalto
// COMPLETO e construível — fábrica/loja/casa pode ir EM CIMA dele, a
// estrada vira o piso da construção (estradaEmbaixo na célula), conta
// como estrada para os vizinhos e volta a ser estrada pura quando a
// construção sai (remover/mover). A regra "estrada em lote vizinho"
// (§45) continua para lote de terra; no lote de estrada, a própria
// estrada satisfaz a regra. Plantação, animal, rio/lago, parque/ponte,
// solar/eólica e o Tanque de Peixes (água manda) NÃO vão sobre o asfalto.
function worldEhEstrada(c) {
    return !!c && (c.itemId === 'estrada' || !!c.estradaEmbaixo);
}
const WORLD_LOJAS_SOBRE_ESTRADA = ['mercado', 'shopping', 'banco', 'escola', 'hospital', 'centro_comunitario', 'torre_solidcoin', 'farmacia', 'loja_roupas', 'pet_shop']; // §62/§63: lojas de rua também vão em cima do asfalto
function worldPodeSobreEstrada(itemId) {
    return worldPrecisaEstrada(itemId) || WORLD_LOJAS_SOBRE_ESTRADA.includes(itemId);
}
function worldMensagemEstrada(nomeItem) {
    return `${nomeItem} precisa de uma estrada por perto para ser construído: escolha um lote vizinho de uma estrada (vale na diagonal). Construa uma Estrada antes (25 SC, nível 1, em qualquer lote livre).`;
}

const WORLD_PRODUCTION_XP = 10; // XP ao coletar uma produção pronta

// Preços FIXOS do "mercado da cidade" (venda direta de produtos por SC).
// É um preço administrado pelo servidor — NÃO é o mercado entre jogadores
// (onde cada jogador define o próprio preço). A compra é paga com o saldo
// do admin, como a colheita; sem saldo do admin, a venda é recusada.
const WORLD_PRODUCT_PRICES = {
    pao: 25, farinha: 12, moveis: 90, ovos: 8, leite: 10,
    tabuas: 15, trigo: 5, milho: 4, racao: 6, feno: 4,
    // Ampliação 10/12/2026: preço de venda à cidade dos produtos novos.
    mel: 10, la: 8, queijo: 30, bolo: 40, suco: 15, geleia: 20,
    cera: 12, vela: 25, mesa: 60, cadeira: 25, cerca: 12,
    // Ingredientes da vida real (15/12/2026).
    cana: 5, acucar: 8, sal: 6, fermento: 8,
    // Ração própria por animal (15/12/2026): preço na cidade coerente com
    // o custo dos ingredientes (ração de galinha = 6 SC, como a genérica
    // antiga; pets mais caras pelos ovos/leite). Legados racao/feno
    // mantêm 6/4 SC — estoque antigo continua vendável pelo mesmo preço.
    soja: 5, farelo_soja: 8, capim: 3, cenoura: 5,
    racao_galinha: 6, racao_pato: 8, racao_peru: 9, racao_porco: 8, racao_coelho: 6,
    racao_vaca: 8, racao_cabra: 6, racao_ovelha: 6, racao_cavalo: 8, xarope_abelha: 6,
    racao_peixe: 8, racao_tilapia: 8, racao_gato: 12, racao_cachorro: 10,
    // Economia da planilha/JSON (15/12/2026, §42.6): preço na cidade dos
    // 18 produtos novos (custo dos insumos + custo SC + margem pequena).
    peixe_fresco: 10, file_tilapia: 12, banha: 10, fuba: 9, oleo_vegetal: 12,
    manteiga: 18, doce_leite: 28, pao_mel: 42, bolo_fuba: 38, torta_frutas: 45,
    prato_feito: 30, peixada: 38, caixote: 30, pregos: 8, aco: 32,
    sabao: 28, vidro: 22, ferramentas: 60,
    // Economia fase 2 (15/12/2026, §44): preço na cidade dos produtos
    // novos. Os 2 resíduos NÃO têm preço na cidade (a cidade não compra
    // lixo — resíduo é insumo; negociável entre jogadores com referência).
    carne_frango: 9, carne_pato: 14, carne_peru: 18, carne_coelho: 15,
    carne_suina: 16, carne_cabra: 16, carne_ovelha: 16, carne_bovina: 18,
    penas: 4, ossos: 3, couro: 20, couro_macio: 14,
    frango_assado: 28, assado_nobre: 52, jantar_gourmet: 85, linguica: 19,
    carne_seca: 24, caldo_ossos: 16, calcados_couro: 52, almofada_penas: 20,
    adubo_organico: 9, biogas: 12, plastico_reciclado: 10,
    papel_reciclado: 9, sucata_metal: 14, vidro_reciclado: 11,
    biocombustivel: 26, papel_livros: 26,
    brita_areia: 8, argila: 11, calcario: 15, quartzo: 18, marmore: 30,
    cobre: 22, aluminio: 26, metal_nobre: 110, cimento: 42,
    blocos_concreto: 68, componentes: 140,
    // §55: cano (2 plásticos + custo + consumo ≈ 38/2), vedação (resíduo
    // + custo + consumo) e motor (2 sucatas + plástico + custo + consumo
    // ≈ 63) — margem pequena vendendo à cidade, como as demais receitas.
    cano_pvc: 20, vedacao_borracha: 12, motor_eletrico: 75,
    // §62: ervas na escala das colheitas (milho 4, cenoura/cana 5) com
    // prêmio medicinal pequeno; remédios = insumos + custo SC + consumo
    // do laboratório + margem pequena vendendo à cidade (contas §62).
    camomila: 6, hortela: 6, erva_cidreira: 6, babosa: 9, gengibre: 10,
    cha_medicinal: 18, xarope_medicinal: 34, pomada_babosa: 40, comprimido_natural: 22,
    // §63: colheitas na escala das demais (cenoura 5, camomila 6) com
    // prêmio da fibra/flor; produtos = insumos + custo + consumo do
    // prédio + margem pequena vendendo à cidade (contas §63).
    algodao: 8, tomate: 7, flores: 8, tecido: 30, roupa: 70, pizza: 55,
    sorvete: 20, buque_flores: 26
};
const WORLD_PRODUCT_RARITY = {
    pao: 'comum', farinha: 'comum', moveis: 'comum', ovos: 'comum', leite: 'comum',
    tabuas: 'comum', trigo: 'comum', milho: 'comum', racao: 'comum', feno: 'comum', moveis_luxo: 'raro',
    // Ampliação 10/12/2026: queijo e bolo são Incomum; os demais, Comum.
    mel: 'comum', la: 'comum', suco: 'comum', geleia: 'comum', cera: 'comum',
    vela: 'comum', mesa: 'comum', cadeira: 'comum', cerca: 'comum',
    queijo: 'incomum', bolo: 'incomum',
    // Ingredientes da vida real (15/12/2026): cana, açúcar e sal são Comum
    // (como farinha/leite); fermento é Incomum — só sai da Padaria (nível 4)
    // a partir de farinha + açúcar, cadeia mais longa.
    cana: 'comum', acucar: 'comum', sal: 'comum', fermento: 'incomum',
    // Ração própria por animal (15/12/2026): Comum, exceto as de pet
    // (Incomum — extrusão de 2h com ovos/leite, cadeia mais longa).
    soja: 'comum', farelo_soja: 'comum', capim: 'comum', cenoura: 'comum',
    racao_galinha: 'comum', racao_pato: 'comum', racao_peru: 'comum', racao_porco: 'comum',
    racao_coelho: 'comum', racao_vaca: 'comum', racao_cabra: 'comum', racao_ovelha: 'comum',
    racao_cavalo: 'comum', xarope_abelha: 'comum', racao_peixe: 'comum', racao_tilapia: 'comum',
    racao_gato: 'incomum', racao_cachorro: 'incomum',
    // Economia da planilha/JSON (15/12/2026, §42.6): filé de tilápia,
    // doce de leite, pão de mel, bolo de fubá, torta, prato feito,
    // peixada, aço e sabão são Incomum (cadeia mais longa); ferramentas
    // é Raro (aço da Mina de Metal + tábuas, Fábrica nv8); os demais,
    // Comum. A raridade alimenta o preço sugerido do mercado.
    peixe_fresco: 'comum', file_tilapia: 'incomum', banha: 'comum',
    fuba: 'comum', oleo_vegetal: 'comum', manteiga: 'comum',
    doce_leite: 'incomum', pao_mel: 'incomum', bolo_fuba: 'incomum',
    torta_frutas: 'incomum', prato_feito: 'incomum', peixada: 'incomum',
    caixote: 'comum', pregos: 'comum', aco: 'incomum', sabao: 'incomum',
    vidro: 'comum', ferramentas: 'raro',
    // Economia fase 2 (15/12/2026, §44): carnes de ave pequena/penas/ossos
    // e reciclados simples são Comum; carnes maiores, couros, pratos,
    // embutidos e minérios refinados são Incomum; jantar gourmet, metais
    // nobres e componentes são Raro (cadeia mais longa). A raridade
    // alimenta o preço sugerido do mercado.
    carne_frango: 'comum', penas: 'comum', ossos: 'comum',
    carne_pato: 'incomum', carne_peru: 'incomum', carne_coelho: 'incomum',
    carne_suina: 'incomum', carne_cabra: 'incomum', carne_ovelha: 'incomum',
    carne_bovina: 'incomum', couro: 'incomum', couro_macio: 'incomum',
    frango_assado: 'incomum', assado_nobre: 'incomum', linguica: 'comum',
    carne_seca: 'incomum', caldo_ossos: 'comum', calcados_couro: 'incomum',
    almofada_penas: 'comum', jantar_gourmet: 'raro',
    residuo_organico: 'comum', residuo_reciclavel: 'comum',
    adubo_organico: 'comum', biogas: 'incomum', plastico_reciclado: 'comum',
    papel_reciclado: 'comum', sucata_metal: 'incomum', vidro_reciclado: 'comum',
    biocombustivel: 'incomum', papel_livros: 'incomum',
    brita_areia: 'comum', argila: 'comum', calcario: 'incomum',
    quartzo: 'incomum', marmore: 'incomum', cobre: 'incomum',
    aluminio: 'incomum', cimento: 'incomum', blocos_concreto: 'incomum',
    metal_nobre: 'raro', componentes: 'raro',
    // §55: cano e vedação são Comum (moldagem simples); o motor é Incomum
    // (montagem/rebobinagem, cadeia mais longa) — alimenta o sugerido.
    cano_pvc: 'comum', vedacao_borracha: 'comum', motor_eletrico: 'incomum',
    // §62: ervas de folha/flor são Comum; babosa/gengibre (ciclo longo)
    // e os remédios de cadeia mais longa são Incomum; o chá é Comum.
    camomila: 'comum', hortela: 'comum', erva_cidreira: 'comum',
    babosa: 'incomum', gengibre: 'incomum',
    cha_medicinal: 'comum', xarope_medicinal: 'incomum',
    pomada_babosa: 'incomum', comprimido_natural: 'incomum',
    // §63: colheitas Comum; tecido/roupa/pizza/sorvete Incomum (cadeia
    // mais longa); buquê Comum (montagem simples).
    algodao: 'comum', tomate: 'comum', flores: 'comum', tecido: 'incomum',
    roupa: 'incomum', pizza: 'incomum', sorvete: 'incomum', buque_flores: 'comum'
};


// Categoria comercial de cada item negociável (§57, 16/12/2026): é o
// ATRIBUTO que decide qual NPC comerciante pede o item em atacado nas
// encomendas — como nome/preço/raridade, faz parte da definição do
// produto, NÃO é a lista de um NPC. As listas dos 11 NPCs são MONTADAS
// na subida do servidor a partir daqui (ver seção das encomendas):
// produto novo entra sozinho no NPC do ramo dele, sem editar lista de
// NPC nem criar NPC novo (NPC novo só p/ ramo totalmente novo).
// COMO ADICIONAR UM PRODUTO NOVO: declare a categoria dele aqui (uma
// linha, no bloco do ramo) junto das outras definições do produto
// (WORLD_PRODUTO_KEYS, nome, preço, raridade). Se esquecer de declarar,
// ele NÃO fica de fora: a categoria é derivada do nome/fonte/receita
// (racao_* -> rações, carne_* -> carnes, receita na Padaria -> padaria,
// colheita de plantação -> feira etc.) e, sem pista nenhuma, cai na
// categoria padrão 'mercado' (Seu Carlos). A ordem dentro de cada bloco
// é a ordem do rodízio diário do NPC (§56) — item novo no fim do bloco
// entra no fim do rodízio daquele comerciante.
// Categorias: carnes, padaria, mercado, restaurante, marcenaria,
// racoes, construcao, emporio, oficina, feira, reciclagem
// (tabela categoria -> NPC na seção das encomendas, §57).
const WORLD_PRODUTO_CATEGORIA_COMERCIAL = {
    // Carnes e abate — José (Frigorífico do José)
    carne_frango: 'carnes', carne_bovina: 'carnes', carne_suina: 'carnes', carne_peru: 'carnes',
    carne_pato: 'carnes', carne_coelho: 'carnes', carne_cabra: 'carnes', carne_ovelha: 'carnes',
    linguica: 'carnes', carne_seca: 'carnes', banha: 'carnes', penas: 'carnes',
    ossos: 'carnes', couro: 'carnes', couro_macio: 'carnes',
    // Padaria — Dona Maria (Padaria Pão Dourado)
    pao: 'padaria', bolo: 'padaria', farinha: 'padaria', bolo_fuba: 'padaria',
    pao_mel: 'padaria', torta_frutas: 'padaria', fuba: 'padaria', acucar: 'padaria',
    fermento: 'padaria',
    // Mercado e laticínios — Seu Carlos (Mercado Central) [categoria PADRÃO]
    ovos: 'mercado', leite: 'mercado', queijo: 'mercado', manteiga: 'mercado',
    doce_leite: 'mercado', sal: 'mercado', oleo_vegetal: 'mercado', sabao: 'mercado',
    // Restaurante — Ana (Restaurante Sabor da Terra)
    prato_feito: 'restaurante', peixada: 'restaurante', frango_assado: 'restaurante', assado_nobre: 'restaurante',
    jantar_gourmet: 'restaurante', caldo_ossos: 'restaurante', peixe_fresco: 'restaurante', file_tilapia: 'restaurante',
    alimentos: 'restaurante', agua: 'restaurante',
    // Marcenaria — Pedro (Marcenaria Madeira Viva)
    tabuas: 'marcenaria', moveis: 'marcenaria', mesa: 'marcenaria', cadeira: 'marcenaria',
    cerca: 'marcenaria', caixote: 'marcenaria', moveis_luxo: 'marcenaria', madeira: 'marcenaria',
    // Rações — Lúcia (Loja de Rações Bicho Feliz)
    racao_galinha: 'racoes', racao_pato: 'racoes', racao_peru: 'racoes', racao_porco: 'racoes',
    racao_coelho: 'racoes', racao_vaca: 'racoes', racao_cabra: 'racoes', racao_ovelha: 'racoes',
    racao_cavalo: 'racoes', racao_peixe: 'racoes', racao_tilapia: 'racoes', racao_gato: 'racoes',
    racao_cachorro: 'racoes', xarope_abelha: 'racoes', racao: 'racoes', feno: 'racoes',
    // Construção e mineração — Roberto (Construtora Alicerce)
    cimento: 'construcao', blocos_concreto: 'construcao', vidro: 'construcao', pregos: 'construcao',
    brita_areia: 'construcao', argila: 'construcao', calcario: 'construcao', marmore: 'construcao',
    pedra: 'construcao', cano_pvc: 'construcao', vedacao_borracha: 'construcao',
    // Empório — Fernanda (Empório da Fazenda)
    mel: 'emporio', geleia: 'emporio', suco: 'emporio', cera: 'emporio',
    vela: 'emporio', la: 'emporio', almofada_penas: 'emporio', calcados_couro: 'emporio',
    // Oficina e metal — Marcos (Oficina e Ferragens do Marcos)
    aco: 'oficina', ferramentas: 'oficina', componentes: 'oficina', cobre: 'oficina',
    aluminio: 'oficina', metal_nobre: 'oficina', quartzo: 'oficina', motor_eletrico: 'oficina',
    metal: 'oficina', energia: 'oficina',
    // Feira e colheita — Juliana (Feira Livre da Juliana)
    milho: 'feira', trigo: 'feira', cana: 'feira', soja: 'feira',
    capim: 'feira', cenoura: 'feira', farelo_soja: 'feira',
    // Reciclagem — Rafael (Recicladora Verde)
    residuo_organico: 'reciclagem', residuo_reciclavel: 'reciclagem', adubo_organico: 'reciclagem', biogas: 'reciclagem',
    plastico_reciclado: 'reciclagem', papel_reciclado: 'reciclagem', sucata_metal: 'reciclagem', vidro_reciclado: 'reciclagem',
    biocombustivel: 'reciclagem', papel_livros: 'reciclagem',
    // Saúde e remédios (§62) — ramo NOVO: Dra. Paula (Farmácia Vida
    // Verde). Ervas e remédios declarados aqui entram sozinhos nas
    // encomendas dela (§57); xarope_medicinal precisa da declaração
    // porque o nome xarope_* derivaria para as rações da Lúcia.
    camomila: 'saude', hortela: 'saude', erva_cidreira: 'saude',
    babosa: 'saude', gengibre: 'saude',
    cha_medicinal: 'saude', xarope_medicinal: 'saude',
    pomada_babosa: 'saude', comprimido_natural: 'saude',
    // Vida real (§63): sem ramo novo — algodão/tecido/roupa/buquê vão
    // p/ o Empório da Fernanda (artesanato/vestuário), tomate/flores
    // p/ a Feira da Juliana (colheita) e pizza/sorvete p/ a Ana
    // (Restaurante). Entram sozinhos nas encomendas (§57).
    algodao: 'emporio', tecido: 'emporio', roupa: 'emporio', buque_flores: 'emporio',
    tomate: 'feira', flores: 'feira',
    pizza: 'restaurante', sorvete: 'restaurante'
};

// =========================================================================
// --- MERCADO ENTRE JOGADORES: preço sugerido por raridade (15/12/2026) ---
// Preço sugerido = preço-base × multiplicador da raridade, arredondado
// para inteiro, mínimo 1 SC e teto 10.000 SC (faixa válida do anúncio).
// É só uma SUGESTÃO para a UI — o vendedor continua livre entre 1 e
// 10.000 SC/unidade; nada aqui move SC nem limita o anúncio.
// Preço-base: o preço de venda ao mercado da cidade (WORLD_PRODUCT_PRICES)
// quando existe. Itens vendáveis entre jogadores SEM preço na cidade usam
// um preço-base de REFERÊNCIA documentado abaixo (a cidade continua sem
// comprá-los — a referência só alimenta a sugestão):
//   - recursos (a cidade não compra recursos): raridade pela fonte —
//     água/alimentos/madeira/pedra Comum (rio/lago, horta/pomar, árvores,
//     Mina de Pedra), energia Incomum (Energia Solar), metal Raro
//     (Mina de Metal é Rara). Bases coerentes com os produtos derivados
//     (tábuas 15 SC de 5 madeiras; móveis 90 SC com 1 metal).
//   - moveis_luxo (Raro, sem receita, reservado a eventos): base 200 SC
//     (móveis comuns valem 90 SC na cidade; o luxo é o item raro).
// Raridade dos produtos: WORLD_PRODUCT_RARITY (queijo/bolo/fermento
// Incomum, moveis_luxo Raro, demais Comum). Hoje nenhum item negociável é
// Épico/Lendário/Mítico, mas a tabela cobre as 6 raridades para itens
// futuros entrarem sem mudar a regra.
const WORLD_RARITY_PRICE_MULTIPLIER = {
    comum: 1.2, incomum: 1.5, raro: 2.0, epico: 3.0, lendario: 4.5, mitico: 7.0
};
const WORLD_RECURSO_RARITY = {
    agua: 'comum', alimentos: 'comum', madeira: 'comum', pedra: 'comum',
    energia: 'incomum', metal: 'raro'
};
const WORLD_PRECO_BASE_REFERENCIA = {
    agua: 2, alimentos: 3, madeira: 4, pedra: 5, energia: 8, metal: 15,
    moveis_luxo: 200,
    // Economia fase 2 (§44): resíduos sem preço na cidade (insumo, não
    // mercadoria da cidade) — referência só para o sugerido do mercado.
    residuo_organico: 1, residuo_reciclavel: 2
};

// Info de preço sugerido de um item negociável (produto ou recurso).
// Devolve null para chave inválida. fontePrecoBase: 'cidade' quando a base
// é o preço real de venda à cidade; 'referencia' quando é a tabela acima.
function worldPrecoSugerido(produto) {
    // §47: filhote_<especie> e ovo_fecundado_<especie> têm preço
    // sugerido próprio (fração do preço do adulto × raridade, abaixo).
    const especieFilhote = worldEspecieDoFilhote(produto);
    if (especieFilhote) return worldPrecoSugeridoFilhote(especieFilhote);
    const especieOvo = worldEspecieDoOvoFecundado(produto);
    if (especieOvo) return worldPrecoSugeridoOvoFecundado(especieOvo);
    const ehProduto = WORLD_PRODUTO_KEYS.includes(produto);
    const ehRecurso = WORLD_RECURSO_KEYS.includes(produto);
    if (!ehProduto && !ehRecurso) return null;
    const raridade = ehProduto ? (WORLD_PRODUCT_RARITY[produto] || 'comum') : (WORLD_RECURSO_RARITY[produto] || 'comum');
    const precoCidadeSC = WORLD_PRODUCT_PRICES[produto] !== undefined ? WORLD_PRODUCT_PRICES[produto] : null;
    const precoBaseSC = precoCidadeSC !== null ? precoCidadeSC : (WORLD_PRECO_BASE_REFERENCIA[produto] || null);
    const multiplicadorRaridade = WORLD_RARITY_PRICE_MULTIPLIER[raridade] || 1.2;
    const precoSugeridoSC = precoBaseSC === null ? null
        : Math.min(10000, Math.max(1, Math.round(precoBaseSC * multiplicadorRaridade)));
    return {
        produto, categoria: ehProduto ? 'produto' : 'recurso',
        nome: worldNomeProdutoServidor(produto),
        raridade, raridadeNome: (WORLD_RARITY[raridade] || {}).nome || raridade,
        precoCidadeSC, precoBaseSC,
        fontePrecoBase: precoCidadeSC !== null ? 'cidade' : 'referencia',
        multiplicadorRaridade, precoSugeridoSC
    };
}
// Mapa produto -> info de preço sugerido, para todos os itens negociáveis.
function worldPrecosSugeridos() {
    const mapa = {};
    for (const chave of [...WORLD_PRODUTO_KEYS, ...WORLD_RECURSO_KEYS, ...worldChavesFilhotesMercado(), ...worldChavesOvosMercado()]) mapa[chave] = worldPrecoSugerido(chave);
    return mapa;
}

// --- Velas OHLC e variação % a partir dos trades reais ---
// Períodos: 'dia' (dia do calendário America/Bahia), 'hora' (hora cheia) e
// 'negociacao' (uma vela por trade). 'auto' (padrão): negociações em 2+
// dias distintos -> velas por dia; senão, uma vela por negociação (com
// poucas negociações, vela diária esconderia o movimento). Variação %:
// 24h compara o último preço com o último trade de até 24h atrás (sem
// trade anterior à janela, com o primeiro trade dentro dela; sem base de
// comparação, null — a UI mostra "—", nunca um número inventado).
function worldInicioDiaBahia(data) {
    const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(data);
    const v = {}; for (const parte of partes) v[parte.type] = parseInt(parte.value, 10);
    return Date.UTC(v.year, v.month - 1, v.day, 3, 0, 0, 0); // Bahia = UTC-3 (sem horário de verão)
}
function worldVelas(trades, periodoPedido) {
    // trades ordenados do mais antigo ao mais novo.
    if (!trades.length) return { periodo: periodoPedido === 'auto' ? 'negociacao' : periodoPedido, velas: [] };
    let periodo = periodoPedido;
    if (periodo === 'auto') {
        const dias = new Set(trades.map(t => worldInicioDiaBahia(new Date(t.criadoEm))));
        periodo = dias.size >= 2 ? 'dia' : 'negociacao';
    }
    const grupos = new Map();
    for (const t of trades) {
        const quando = new Date(t.criadoEm).getTime();
        const inicio = periodo === 'dia' ? worldInicioDiaBahia(new Date(quando))
            : periodo === 'hora' ? Math.floor(quando / 3600000) * 3600000
            : quando;
        if (!grupos.has(inicio)) grupos.set(inicio, []);
        grupos.get(inicio).push(t);
    }
    const velas = [...grupos.entries()].sort((a, b) => a[0] - b[0]).map(([inicio, ts]) => ({
        inicio: new Date(inicio).toISOString(),
        abertura: ts[0].precoUnitarioSC,
        maxima: Math.max(...ts.map(t => t.precoUnitarioSC)),
        minima: Math.min(...ts.map(t => t.precoUnitarioSC)),
        fechamento: ts[ts.length - 1].precoUnitarioSC,
        negociacoes: ts.length,
        volumeUnidades: ts.reduce((soma, t) => soma + t.quantidade, 0),
        volumeSC: ts.reduce((soma, t) => soma + t.totalSC, 0)
    }));
    return { periodo, velas };
}
function worldVariacaoPct(trades, agoraMs) {
    // trades ordenados do mais antigo ao mais novo.
    if (!trades.length) return { ultimoPreco: null, primeiroPreco: null, variacao24hPct: null, variacaoTotalPct: null };
    const ultimo = trades[trades.length - 1];
    const pct = (de, para) => Math.round(((para - de) / de) * 10000) / 100;
    const corte = agoraMs - 24 * 60 * 60 * 1000;
    let referencia24h = null;
    for (const t of trades) { if (new Date(t.criadoEm).getTime() <= corte) referencia24h = t; }
    if (!referencia24h && trades.length > 1 && new Date(trades[0].criadoEm).getTime() > corte) referencia24h = trades[0];
    return {
        ultimoPreco: ultimo.precoUnitarioSC,
        primeiroPreco: trades[0].precoUnitarioSC,
        variacao24hPct: (referencia24h && referencia24h !== ultimo) ? pct(referencia24h.precoUnitarioSC, ultimo.precoUnitarioSC) : null,
        variacaoTotalPct: trades.length > 1 ? pct(trades[0].precoUnitarioSC, ultimo.precoUnitarioSC) : null
    };
}

// =========================================================================
// --- ECONOMIA FASE 2 (15/12/2026, §44): ABATE, RESÍDUOS E ADUBO ---
// Tabelas-fonte das três frentes. O front só EXIBE o que /status e
// /receitas devolvem daqui; as regras vivem nas rotas /animais/abater,
// /residuos/coletar e /adubar (validação sempre no servidor).
// =========================================================================

// ABATE: animal ADULTO (comprado há pelo menos 1 ciclo de 24h) sai da casa
// (a vaga libera) e vira carne + subprodutos no Frigorífico, com custo SC
// (vai ao admin) e tempo de processamento — a produção é uma WorldProduction
// com receitaId 'abate_<especie>' e outputs gravados, coletável pela rota
// /coletar-producao (+10 XP, como as demais). O ciclo do animal vivo NÃO
// muda: ovo/leite/lã/banha continuam por ciclo enquanto ele vive; abater é
// a decisão de encerrar esse ciclo. Gato/cachorro/cavalo (companhia/
// serviço), abelha, peixe e tilápia (já rendem peixe fresco/filé por ciclo)
// NÃO são abatíveis. Equilíbrio (§44): o valor de cidade do rendimento
// líquido do custo é 42–59% do preço do animal — comprar, esperar 1 ciclo
// e abater sempre perde SC; carne não é impressora nem drena a tesouraria
// (o admin recebeu o preço do animal + o custo do abate antes de pagar a
// venda à cidade dos produtos).
const WORLD_ABATE = {
    galinha: { custoSC: 5,  duracaoMin: 60,  outputs: { produtos: { carne_frango: 2, penas: 1, ossos: 1 } } },
    pato:    { custoSC: 10, duracaoMin: 60,  outputs: { produtos: { carne_pato: 6, penas: 2, ossos: 2 } } },
    peru:    { custoSC: 15, duracaoMin: 120, outputs: { produtos: { carne_peru: 8, penas: 3, ossos: 3 } } },
    coelho:  { custoSC: 12, duracaoMin: 60,  outputs: { produtos: { carne_coelho: 6, la: 2, ossos: 2 } } },
    porco:   { custoSC: 15, duracaoMin: 120, outputs: { produtos: { carne_suina: 8, banha: 3, ossos: 2 } } },
    cabra:   { custoSC: 15, duracaoMin: 120, outputs: { produtos: { carne_cabra: 8, couro_macio: 2, ossos: 2 } } },
    ovelha:  { custoSC: 12, duracaoMin: 120, outputs: { produtos: { carne_ovelha: 7, la: 2, ossos: 2 } } },
    vaca:    { custoSC: 20, duracaoMin: 180, outputs: { produtos: { carne_bovina: 10, couro: 2, ossos: 3 } } }
};
const WORLD_ABATE_IDADE_MIN_MS = WORLD_HARVEST_CYCLE_MS; // adulto = 1 ciclo de vida na cidade

// =========================================================================
// --- REPRODUÇÃO DOS ANIMAIS DE CORTE (16/12/2026, §46) ---
// As 8 espécies abatíveis ganham macho e fêmea. Aves põem ovo fecundado
// que choca; mamíferos ficam prenhas e nasce o filhote. Conversão de
// tempo pedida pelo Amaury: meses reais -> dias no jogo; dias reais ->
// horas no jogo. Tabela (tempo real conferido):
//   galinha: incubação 21 dias          -> 21h de chocagem
//   pata:    incubação ~28 dias         -> 28h
//   perua:   incubação 28 dias          -> 28h
//   coelha:  gestação ~31 dias (~1 mês) -> 1 dia (24h)
//   porca:   gestação ~114 dias (~4m)   -> 4 dias
//   cabra:   gestação ~150 dias (5m)    -> 5 dias
//   ovelha:  gestação ~147 dias (~5m)   -> 5 dias
//   vaca:    gestação ~283 dias (~9m)   -> 9 dias
// Gato/cachorro/cavalo/abelha/peixe/tilápia ficam fora (sem sexo, como
// antes). Regras (fonte única, servidor; a UI só exibe):
// - Sexo escolhido na compra (mesmo preço); sem enviar, fêmea (mantém o
//   comportamento de quem comprava antes: ovo/leite). MIGRAÇÃO: animal
//   que já existia vira FÊMEA — ninguém perde produção de ovo/leite
//   (alternar macho/fêmea cortaria ~metade dos ovos/leite de quem já
//   tinha o plantel; macho se compra quando quiser reproduzir). Kit
//   inicial mantém 2 galinhas fêmeas (1 galo cortaria os ovos do kit de
//   4 para 2 por ciclo; o galo custa 40 SC, alcançável no começo).
// - Produção viva por sexo: ovo e leite SÓ da fêmea; lã (ovelha/coelho)
//   e banha (porco) dos dois sexos (vida real); o SC do ciclo é dos dois
//   (alimentado + água, como sempre). Fêmea CHOCANDO não põe ovo de
//   consumo (SC do ciclo mantém); prenha produz normal (leite/lã/banha
//   durante a gestação, simplificação da vida real). Sem macho, a fêmea
//   continua pondo ovo de consumo; com macho, idem — reprodução é ação
//   separada do jogador, nunca automática.
// - Reproduzir exige casal adulto (>= 24h) da mesma espécie na mesma
//   casa, os dois alimentados e com água no ciclo atual, fêmea sem
//   gestação/chocagem, fora do descanso e sem filhote aguardando vaga.
//   Custo debitado atomicamente: 2 rações próprias da espécie (estoque
//   legado aceito primeiro, como ao alimentar) + 2 águas + taxa SC de
//   20% do preço do animal (vai ao admin). Uma gestação por fêmea; o
//   macho pode cobrir mais de uma fêmea. Não exige vaga livre para
//   começar: se a casa estiver lotada no nascimento, o filhote AGUARDA
//   VAGA (não se perde) e entra na próxima abertura de vaga processada
//   ao carregar o perfil (status/qualquer ação) ou na rota de registrar
//   nascimento. Descanso da fêmea após cada cria: tabela abaixo (tempo
//   de criar/amamentar o filhote, na escala do jogo).
// - Filhote nasce JOVEM: não produz, não reproduz e não abate até
//   completar 24h na casa (pode ser alimentado/dar água). Sexo sorteado
//   50/50 ao vencer o prazo (gravado — registrar de novo não duplica
//   nem troca o sexo). XP ao entrar na casa = metade do XP de compra.
// - Abate (§44) vale para macho e fêmea adultos, mesmos rendimentos.
//   Fêmea prenha/chocando (ou com filhote aguardando vaga) NÃO abate —
//   motivo claro na recusa; em descanso, abate normal. O pai pode ser
//   abatido durante a gestação (a gestação continua na fêmea).
// Equilíbrio (contas em §46 das notas): custo total da reprodução
// (ração+água à referência da cidade + taxa SC) fica em 25–60% do preço
// de comprar o animal, com tempo de gestação + descanso + vaga ocupada
// limitando o ritmo; abater o filhote assim que fica adulto rende, no
// máximo, ~o mesmo por dia que a produção viva da espécie — filhote não
// é impressora de SC e a taxa + o custo do abate voltam ao admin antes
// de qualquer venda de carne à cidade.
// =========================================================================
const WORLD_REPRODUCAO = {
    galinha: { femea: 'Galinha', macho: 'Galo',     tipo: 'chocagem', tempoReal: 'incubação de 21 dias',        duracaoHoras: 21,  descansoHoras: 72 },
    pato:    { femea: 'Pata',    macho: 'Pato',     tipo: 'chocagem', tempoReal: 'incubação de ~28 dias',       duracaoHoras: 28,  descansoHoras: 96 },
    peru:    { femea: 'Perua',   macho: 'Peru',     tipo: 'chocagem', tempoReal: 'incubação de 28 dias',        duracaoHoras: 28,  descansoHoras: 120 },
    coelho:  { femea: 'Coelha',  macho: 'Coelho',   tipo: 'prenhez',  tempoReal: 'gestação de ~31 dias (1 mês)', duracaoHoras: 24,  descansoHoras: 96 },
    porco:   { femea: 'Porca',   macho: 'Porco',    tipo: 'prenhez',  tempoReal: 'gestação de ~114 dias (4 meses)', duracaoHoras: 96, descansoHoras: 96 },
    cabra:   { femea: 'Cabra',   macho: 'Bode',     tipo: 'prenhez',  tempoReal: 'gestação de ~150 dias (5 meses)', duracaoHoras: 120, descansoHoras: 120 },
    ovelha:  { femea: 'Ovelha',  macho: 'Carneiro', tipo: 'prenhez',  tempoReal: 'gestação de ~147 dias (5 meses)', duracaoHoras: 120, descansoHoras: 120 },
    vaca:    { femea: 'Vaca',    macho: 'Touro',    tipo: 'prenhez',  tempoReal: 'gestação de ~283 dias (9 meses)', duracaoHoras: 216, descansoHoras: 168 }
};
// Custo da reprodução (por cria): ração própria extra + água + taxa SC.
const WORLD_REPRODUCAO_CUSTO = { racaoQuantidade: 2, aguaQuantidade: 2, taxaFracaoPreco: 0.2 };
function worldSexoValido(sexo) { return sexo === 'femea' || sexo === 'macho'; }
// Aceita 'femea'/'fêmea'/'macho' (caixa/acentos livres); null se inválido.
function worldNormalizarSexo(valor) {
    if (valor === undefined || valor === null || valor === '') return null;
    const s = String(valor).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return worldSexoValido(s) ? s : 'invalido';
}
function worldNomeAnimalSexo(especie, sexo) {
    const repro = WORLD_REPRODUCAO[especie];
    if (repro && worldSexoValido(sexo)) return repro[sexo];
    return (WORLD_ITEMS[especie] || {}).nome || especie;
}
function worldCustoReproducao(especie) {
    const animal = WORLD_ITEMS[especie] || {};
    const cfg = WORLD_ALIMENTACAO_ANIMAIS[especie];
    return {
        custoSC: Math.round((animal.preco || 0) * WORLD_REPRODUCAO_CUSTO.taxaFracaoPreco),
        racao: cfg ? { inventario: cfg.comida.inventario, chave: cfg.comida.chave, nome: WORLD_ALIMENTO_NOMES[cfg.comida.chave] || cfg.comida.chave, quantidade: WORLD_REPRODUCAO_CUSTO.racaoQuantidade, legadoChave: cfg.legado || null } : null,
        agua: WORLD_REPRODUCAO_CUSTO.aguaQuantidade
    };
}
function worldXpFilhote(especie) {
    return Math.max(1, Math.round(((WORLD_ITEMS[especie] || {}).xp || 0) / 2));
}

// =========================================================================
// --- MERCADO DE FILHOTES E OVOS FECUNDADOS (16/12/2026, §47) ---
// Pedido do Amaury: vender todos os tipos de filhotes (as 8 espécies que
// reproduzem) e os ovos fecundados em chocagem (galinha, pata, perua) no
// mercado entre jogadores. Adulto NÃO se vende nesta fase e o ovo de
// consumo continua sendo o produto 'ovos' de sempre.
// Regras (fonte única, servidor; a UI só exibe):
// - FILHOTE = morador JOVEM (< 24h na casa, a regra atual de jovem) de
//   espécie que reproduz. Anunciar RESERVA o filhote na casa do vendedor
//   (vaga continua ocupada; pode ser alimentado/dar água, preparando o
//   ciclo — o estado é preservado na venda; não abate nem reproduz,
//   jovem já não faz). Preço livre de 1 a 10.000 SC, editar/cancelar
//   como nos produtos (quantidade sempre 1). O anúncio EXPIRA quando o
//   filhote completa 24h: ele vira adulto na casa do vendedor e a
//   reserva é liberada — adulto nunca é vendido por esta via.
// - OVO FECUNDADO = gestação de chocagem ainda no prazo (na fêmea do
//   vendedor ou ovo comprado chocando na casa). Anunciar reserva o ovo
//   onde ele está chocando; a fêmea segue chocando (sem ovo de consumo,
//   sem abate). O anúncio EXPIRA no fim da chocagem: o ovo nasce na
//   casa do vendedor, como na reprodução normal. Ao vender, o ovo sai
//   da fêmea e entra em chocagem na CASA do comprador (célula
//   ovosChocando, sem depender de fêmea dele) com o tempo restante
//   preservado; nasce com sexo sorteado se houver vaga, senão aguarda
//   vaga. A fêmea vendedora entra em descanso como se o ovo tivesse
//   chocado nela (descansoAte = prontoEm + descanso da espécie):
//   vender o ovo NÃO libera reproduzir antes.
// - COMPRAR exige a casa da espécie (mesma regra de comprar animal,
//   inclusive nível da espécie) e, para filhote, vaga livre nela —
//   recusa com motivo claro ANTES de debitar. Ovo não exige vaga para
//   chocar (sem vaga no nascimento, aguarda vaga). Débito/crédito
//   atômicos com Transaction dos dois lados; reivindicação atômica do
//   anúncio (corrida de dois compradores: só um leva); cancelar devolve
//   a reserva (filhote continua na casa/vaga dele; ovo volta a chocar
//   na casa do vendedor com o tempo restante preservado). Nenhum SC é
//   criado e a tesouraria do CEO não paga: é entre jogadores. Tetos
//   diários intactos (venda entre jogadores não é colheita/aluguel).
// Preço sugerido (só referência; o vendedor decide entre 1 e 10.000):
// mesma fórmula dos produtos — preço-base × multiplicador da raridade
// da espécie (comum 1,2×; vaca incomum 1,5×). A base é uma FRAÇÃO do
// preço do adulto: filhote 50% (o comprador espera até 24h e alimenta;
// o vendedor já pagou a reprodução, que custa 25–60% do adulto — o
// sugerido fica em 60% do adulto, 75% no bezerro, abaixo de comprar o
// adulto na hora) e ovo fecundado 35% (etapa anterior: o comprador
// espera a chocagem + as 24h de jovem; sugerido ≈ 70% do filhote).
//   filhote: pintinho 24, patinho 90, peru filhote 168, coelhinho 108,
//            leitão 180, cabritinho 210, cordeiro 150, bezerro 300 SC
//   ovo:     galinha 17, pata 63, perua 118 SC
// =========================================================================
const WORLD_FILHOTE_NOMES = {
    galinha: 'Pintinho', pato: 'Patinho', peru: 'Peru filhote', coelho: 'Coelhinho',
    porco: 'Leitão', cabra: 'Cabritinho', ovelha: 'Cordeiro', vaca: 'Bezerro'
};
const WORLD_OVO_FECUNDADO_ESPECIES = ['galinha', 'pato', 'peru']; // aves que chocam
const WORLD_FILHOTE_MERCADO = { fracaoPrecoAdulto: 0.5 };
const WORLD_OVO_MERCADO = { fracaoPrecoAdulto: 0.35 };
function worldChaveFilhote(especie) { return 'filhote_' + especie; }
function worldChaveOvoFecundado(especie) { return 'ovo_fecundado_' + especie; }
function worldEspecieDoFilhote(chave) {
    if (typeof chave !== 'string' || !chave.startsWith('filhote_')) return null;
    const especie = chave.slice('filhote_'.length);
    return WORLD_REPRODUCAO[especie] ? especie : null;
}
function worldEspecieDoOvoFecundado(chave) {
    if (typeof chave !== 'string' || !chave.startsWith('ovo_fecundado_')) return null;
    const especie = chave.slice('ovo_fecundado_'.length);
    return WORLD_OVO_FECUNDADO_ESPECIES.includes(especie) ? especie : null;
}
function worldChavesFilhotesMercado() { return Object.keys(WORLD_REPRODUCAO).map(worldChaveFilhote); }
function worldChavesOvosMercado() { return WORLD_OVO_FECUNDADO_ESPECIES.map(worldChaveOvoFecundado); }
// Info de preço sugerido do filhote/ovo (mesmo formato de
// worldPrecoSugerido, com os campos da espécie para a UI montar o grupo
// Filhotes / Ovos fecundados sem duplicar regra).
function worldPrecoSugeridoFilhote(especie) {
    const animal = WORLD_ITEMS[especie] || {};
    const repro = WORLD_REPRODUCAO[especie] || {};
    const raridade = animal.raridade || 'comum';
    const multiplicadorRaridade = WORLD_RARITY_PRICE_MULTIPLIER[raridade] || 1.2;
    const precoAdultoSC = animal.preco || 0;
    const precoBaseSC = Math.round(precoAdultoSC * WORLD_FILHOTE_MERCADO.fracaoPrecoAdulto * 100) / 100;
    const tipoCasa = WORLD_ANIMAIS[especie];
    return {
        produto: worldChaveFilhote(especie), categoria: 'filhote', grupo: 'filhotes',
        nome: WORLD_FILHOTE_NOMES[especie] || 'Filhote',
        especie, especieNome: animal.nome || especie,
        nomeFilhote: WORLD_FILHOTE_NOMES[especie] || 'Filhote',
        nomeFemea: repro.femea || null, nomeMacho: repro.macho || null,
        raridade, raridadeNome: (WORLD_RARITY[raridade] || {}).nome || raridade,
        precoCidadeSC: null, precoAdultoSC, precoBaseSC,
        fontePrecoBase: 'filhote', fracaoPrecoAdulto: WORLD_FILHOTE_MERCADO.fracaoPrecoAdulto,
        multiplicadorRaridade,
        precoSugeridoSC: Math.min(10000, Math.max(1, Math.round(precoBaseSC * multiplicadorRaridade))),
        casaTipo: tipoCasa, casaNome: (WORLD_CASAS_ANIMAIS[tipoCasa] || {}).nome || tipoCasa,
        nivelMin: animal.nivelMin || 1
    };
}
function worldPrecoSugeridoOvoFecundado(especie) {
    const animal = WORLD_ITEMS[especie] || {};
    const repro = WORLD_REPRODUCAO[especie] || {};
    const raridade = animal.raridade || 'comum';
    const multiplicadorRaridade = WORLD_RARITY_PRICE_MULTIPLIER[raridade] || 1.2;
    const precoAdultoSC = animal.preco || 0;
    const precoBaseSC = Math.round(precoAdultoSC * WORLD_OVO_MERCADO.fracaoPrecoAdulto * 100) / 100;
    const tipoCasa = WORLD_ANIMAIS[especie];
    return {
        produto: worldChaveOvoFecundado(especie), categoria: 'ovo_fecundado', grupo: 'ovos_fecundados',
        nome: `Ovo fecundado de ${String(repro.femea || animal.nome || especie).toLowerCase()}`,
        especie, especieNome: animal.nome || especie,
        nomeFemea: repro.femea || null, nomeMacho: repro.macho || null,
        nomeFilhote: WORLD_FILHOTE_NOMES[especie] || 'Filhote',
        duracaoChocagemHoras: repro.duracaoHoras || null,
        raridade, raridadeNome: (WORLD_RARITY[raridade] || {}).nome || raridade,
        precoCidadeSC: null, precoAdultoSC, precoBaseSC,
        fontePrecoBase: 'ovo_fecundado', fracaoPrecoAdulto: WORLD_OVO_MERCADO.fracaoPrecoAdulto,
        multiplicadorRaridade,
        precoSugeridoSC: Math.min(10000, Math.max(1, Math.round(precoBaseSC * multiplicadorRaridade))),
        casaTipo: tipoCasa, casaNome: (WORLD_CASAS_ANIMAIS[tipoCasa] || {}).nome || tipoCasa,
        nivelMin: animal.nivelMin || 1
    };
}
// Tabela serializada para /status (balão anunciar com sugerido) e
// /receitas — fonte única para a UI.
function worldFilhotesMercadoSerializado() {
    const filhotes = {};
    for (const especie of Object.keys(WORLD_REPRODUCAO)) filhotes[especie] = worldPrecoSugeridoFilhote(especie);
    const ovos = {};
    for (const especie of WORLD_OVO_FECUNDADO_ESPECIES) ovos[especie] = worldPrecoSugeridoOvoFecundado(especie);
    return { filhotes, ovosFecundados: ovos, precoMinSC: 1, precoMaxSC: 10000 };
}

// =========================================================================
// --- CHOCADEIRA ÉPICA (16/12/2026, §49) ---
// Pedido do Amaury: chocadeira que choca até 100 ovos de galinha; ovos de
// pato/peru, maiores, chocam menos; chocando na chocadeira, a fêmea tem
// menos descanso. Ajuste dele: tem que ser ÉPICA, preço elevado.
// - Item: 4.000 SC, nível 7, Épico (selo roxo), 800 XP. Estrada ao lado
//   (fábrica, §45). Várias chocadeiras somam capacidades.
// - Capacidade em ESPAÇOS (mistura permitida): 100 espaços por
//   chocadeira; ovo de galinha ocupa 1 (cabem 100), pato 2 (50), peru 4
//   (25) — o tamanho do ovo manda, como pediu o Amaury.
// - Consumo igual à vida real (ajuste do Amaury, 16/12/2026): a
//   chocadeira usa ELETRICIDADE para aquecer e ÁGUA para a umidade do
//   ar. Por ovo COLOCADO (reproduzir direto, transferir do ninho/casa
//   ou comprar ovo para ela): 2 energia + 1 água, debitados junto dos
//   demais custos; sem energia ou sem água, recusa clara sem debitar
//   nada. Conta de escala: encher com 100 ovos de galinha = 200
//   energia + 100 água — exige produção própria (solar nv3 3/ciclo,
//   eólica nv7 6/ciclo, rio/lago) ou mercado, valorizando energia/água
//   como nas fábricas (§45); por ovo o custo continua pequeno perto da
//   taxa de reprodução e do preço do filhote/ovo.
// - Descanso MENOR: quando o ovo sai da fêmea para a chocadeira (direto
//   na reprodução ou transferido do ninho), ela descansa METADE do
//   descanso normal, contado da saída do ovo: galinha 72h->36h, pata
//   96h->48h, perua 120h->60h. No ninho, continua o descanso cheio após
//   a eclosão. Custo de reprodução igual (ração/água/taxa) + 2 energia
//   + 1 água da chocadeira.
// - O ovo vive em ovosChocando da célula da chocadeira (mesmo formato do
//   ovo comprado na casa, §47): tempo de chocagem igual por espécie
//   (21h/28h/28h), pode ser anunciado/vendido a partir da chocadeira e,
//   ao eclodir, o filhote entra numa casa da espécie com vaga (XP do
//   dono); sem casa/vaga, aguarda na chocadeira sem se perder, ocupando
//   o espaço até entrar. Mover a chocadeira leva os ovos (estado na
//   célula); remover com ovo anunciado é bloqueado, como nas casas.
// Equilíbrio: custo por filhote NÃO cai (mesma ração/água/taxa + 2
// energia + 1 água + investimento de 4.000 SC); só o ritmo da fêmea
// dobra e a chocagem sai do ninho. Vender filhote pelo sugerido
// (pintinho 24 SC) não cobre o custo total da cria e abater rende
// menos que o custo (§46/§47) — não vira impressora de SC; o retorno do
// épico vem de escala (plantel grande, venda de ovos/filhotes a preço
// livre e fêmeas produzindo ovo de consumo durante o descanso menor).
// =========================================================================
const WORLD_CHOCADEIRA = {
    capacidadeEspacos: 100,
    espacosPorEspecie: { galinha: 1, pato: 2, peru: 4 },
    energiaPorOvo: 2, // eletricidade para aquecer, como na vida real
    aguaPorOvo: 1,    // água para a umidade do ar, como na vida real
    descansoFracao: 0.5
};
function worldChocadeiraEspacosOvo(especie) { return WORLD_CHOCADEIRA.espacosPorEspecie[especie] || null; }
function worldChocadeiraOcupacao(celula) {
    return (celula.ovosChocando || []).reduce((soma, o) => soma + (worldChocadeiraEspacosOvo(o.especie) || 0), 0);
}
function worldDescansoChocadeiraHoras(especie) {
    const repro = WORLD_REPRODUCAO[especie];
    return repro ? Math.round(repro.descansoHoras * WORLD_CHOCADEIRA.descansoFracao) : null;
}
// Casa da espécie com vaga (destino do nascimento da chocadeira).
function worldCasaComVagaParaEspecie(world, especie) {
    const tipoCasa = WORLD_ANIMAIS[especie];
    return (world.cells || []).find(c => {
        const item = WORLD_ITEMS[c.itemId] || {};
        return item.casaAnimal === tipoCasa && (c.moradores || []).length < (item.capacidade || 0);
    }) || null;
}
// Escolhe a chocadeira destino: a pedida (x,y) ou a primeira com espaço.
// Devolve { celula } ou { erro: { codigo, mensagem } }.
function worldEscolherChocadeira(world, especie, xPedido, yPedido) {
    const espacos = worldChocadeiraEspacosOvo(especie);
    const repro = WORLD_REPRODUCAO[especie] || {};
    if (!espacos) return { erro: { codigo: 'especie_sem_ovo', mensagem: 'Só ovos fecundados de galinha, pata e perua vão para a chocadeira.' } };
    const chocadeiras = (world.cells || []).filter(c => c.itemId === 'chocadeira');
    if (!chocadeiras.length) {
        return { erro: { codigo: 'sem_chocadeira', mensagem: 'Você ainda não tem uma Chocadeira na cidade (4.000 SC, nível 7, item épico) — construa uma ao lado de uma estrada para chocar ovos nela e a fêmea descansar metade.' } };
    }
    if (xPedido !== null && xPedido !== undefined && yPedido !== null && yPedido !== undefined) {
        const celula = chocadeiras.find(c => c.x === xPedido && c.y === yPedido);
        if (!celula) return { erro: { codigo: 'chocadeira_nao_encontrada', mensagem: 'Não há uma chocadeira neste lote — atualize a cidade e tente de novo.' } };
        const ocupacao = worldChocadeiraOcupacao(celula);
        if (ocupacao + espacos > WORLD_CHOCADEIRA.capacidadeEspacos) {
            return { erro: { codigo: 'chocadeira_cheia', mensagem: `Esta chocadeira está cheia para um ovo de ${String(repro.femea || especie).toLowerCase()} (${ocupacao}/${WORLD_CHOCADEIRA.capacidadeEspacos} espaços; o ovo ocupa ${espacos}). Espere um ovo nascer, venda um ovo ou construa outra chocadeira. Nada foi debitado.` } };
        }
        return { celula };
    }
    const celula = chocadeiras.find(c => worldChocadeiraOcupacao(c) + espacos <= WORLD_CHOCADEIRA.capacidadeEspacos);
    if (!celula) {
        const ocupacaoTotal = chocadeiras.reduce((s, c) => s + worldChocadeiraOcupacao(c), 0);
        return { erro: { codigo: 'chocadeira_cheia', mensagem: `Suas chocadeiras estão cheias para um ovo de ${String(repro.femea || especie).toLowerCase()} (${ocupacaoTotal}/${chocadeiras.length * WORLD_CHOCADEIRA.capacidadeEspacos} espaços; o ovo ocupa ${espacos}). Espere um ovo nascer, venda um ovo ou construa outra chocadeira. Nada foi debitado.` } };
    }
    return { celula };
}
// Resumo das chocadeiras da cidade (para a UI montar a escolha sem
// duplicar regra; a validação continua nas rotas).
function worldChocadeirasResumo(world, agoraMs) {
    const lista = (world.cells || []).filter(c => c.itemId === 'chocadeira').map(c => ({
        x: c.x, y: c.y,
        ocupacaoEspacos: worldChocadeiraOcupacao(c),
        capacidadeEspacos: WORLD_CHOCADEIRA.capacidadeEspacos,
        espacosLivres: WORLD_CHOCADEIRA.capacidadeEspacos - worldChocadeiraOcupacao(c),
        ovos: (c.ovosChocando || []).length,
        aguardandoVaga: (c.ovosChocando || []).filter(o => o.prontoEm && agoraMs >= new Date(o.prontoEm).getTime()).length
    }));
    return {
        total: lista.length,
        capacidadeEspacos: WORLD_CHOCADEIRA.capacidadeEspacos,
        espacosPorEspecie: WORLD_CHOCADEIRA.espacosPorEspecie,
        cabem: { galinha: 100, pato: 50, peru: 25 },
        energiaPorOvo: WORLD_CHOCADEIRA.energiaPorOvo,
        aguaPorOvo: WORLD_CHOCADEIRA.aguaPorOvo,
        descansoFracao: WORLD_CHOCADEIRA.descansoFracao,
        descansoHoras: { galinha: worldDescansoChocadeiraHoras('galinha'), pato: worldDescansoChocadeiraHoras('pato'), peru: worldDescansoChocadeiraHoras('peru') },
        ocupacaoEspacos: lista.reduce((s, c) => s + c.ocupacaoEspacos, 0),
        capacidadeTotalEspacos: lista.length * WORLD_CHOCADEIRA.capacidadeEspacos,
        espacosLivres: lista.reduce((s, c) => s + c.espacosLivres, 0),
        lista
    };
}
// Info serializada de uma chocadeira (balão/Detalhes): ocupação, ovos com
// contagem e estado (chocando | pronto | aguardando_vaga).
function worldChocadeiraInfo(celula, world, agoraMs) {
    if (!celula || celula.itemId !== 'chocadeira') return null;
    const ovos = (celula.ovosChocando || []).map((o, idx) => {
        const prontoEmMs = o.prontoEm ? new Date(o.prontoEm).getTime() : null;
        const vencido = prontoEmMs !== null && agoraMs >= prontoEmMs;
        const temVaga = vencido ? !!worldCasaComVagaParaEspecie(world, o.especie) : false;
        return {
            idx,
            especie: o.especie,
            especieNome: (WORLD_ITEMS[o.especie] || {}).nome || o.especie,
            nomeFemea: (WORLD_REPRODUCAO[o.especie] || {}).femea || null,
            nomeFilhote: WORLD_FILHOTE_NOMES[o.especie] || 'Filhote',
            espacos: worldChocadeiraEspacosOvo(o.especie),
            iniciadoEm: o.iniciadoEm ? new Date(o.iniciadoEm).getTime() : null,
            prontoEm: prontoEmMs,
            restanteMs: prontoEmMs !== null ? Math.max(0, prontoEmMs - agoraMs) : null,
            estado: !vencido ? 'chocando' : (temVaga ? 'pronto' : 'aguardando_vaga'),
            filhoteSexo: o.filhoteSexo || null,
            filhoteNome: o.filhoteSexo ? worldNomeAnimalSexo(o.especie, o.filhoteSexo) : null,
            anuncioMercadoId: o.anuncioMercadoId || null,
            anuncioPrecoSC: (o.anuncioPrecoSC !== undefined ? o.anuncioPrecoSC : null)
        };
    });
    const ocupacao = worldChocadeiraOcupacao(celula);
    return {
        capacidadeEspacos: WORLD_CHOCADEIRA.capacidadeEspacos,
        ocupacaoEspacos: ocupacao,
        espacosLivres: WORLD_CHOCADEIRA.capacidadeEspacos - ocupacao,
        espacosPorEspecie: WORLD_CHOCADEIRA.espacosPorEspecie,
        cabem: { galinha: 100, pato: 50, peru: 25 },
        energiaPorOvo: WORLD_CHOCADEIRA.energiaPorOvo,
        aguaPorOvo: WORLD_CHOCADEIRA.aguaPorOvo,
        totalOvos: ovos.length,
        chocando: ovos.filter(o => o.estado === 'chocando').length,
        aguardandoVaga: ovos.filter(o => o.estado === 'aguardando_vaga').length,
        ovos
    };
}

// =========================================================================
// --- ÁGUA COM LITROS, RESERVATÓRIO E FUSÃO (16/12/2026, §54) ---
// Pedido do Amaury: cada quadrado de rio tem quantidade de litros e vai
// secando com o uso; coleta manual continua, mas 1 por ciclo (antes 3
// rio / 5 lago); para coletar mais, reservatório com bomba num lote ao
// lado, com capacidade própria; secou, o lote volta a ser terra, ou o
// jogador paga uma taxa para recarregar; vários rios juntos se fundem
// num corpo só, redondo, que cresce ao adicionar mais; mesma lógica
// para os lagos.
// Números (equilíbrio documentado nas notas §54):
// - Estoque: rio 100 L/lote, lago 150 L/lote. SEM evaporação: o estoque
//   só cai com coleta manual (1 L) e bomba — quem não joga não é punido.
// - Manual: 1 água/ciclo (24h) por lote, debitando 1 litro do lote.
// - Reservatório com Bomba: nível 4, Incomum, capacidade 50 L (§55:
//   fabricado com materiais + 250 SC de instalação; antes 600 SC pronto),
//   ao lado da água (8 vizinhos) e de estrada (§45). Bombeia até
//   10 L/ciclo com 1 energia do corpo vizinho (debita os lotes do corpo
//   em rodízio, para secar por igual); a água guardada é coletada
//   quando o jogador quiser. Vários reservatórios somam.
// - Recarga: enche o corpo fundido inteiro; taxa 1 SC a cada 2 L que
//   faltam (mínimo 1 SC), paga ao admin — sumidouro de SC, nada criado.
// - Secou (0 L): o lote sai do mapa e volta a ser terra livre.
// - Fusão: lotes de água vizinhos ORTOGONAIS formam um corpo só
//   (estoque soma; bomba trata o conjunto; desenho arredondado no
//   front). Nome: bloco 2x2+ ou lago sozinho = "Lago"; fileira = "Rio".
// Migração: rio/lago existentes ganham estoque cheio; ninguém perde
// água já coletada; o kit (rio) coleta 1/ciclo + bônus diário de 5.
// =========================================================================
const WORLD_AGUA = {
    litrosPorLote: { rio: 100, lago: 150 },
    coletaManualPorCiclo: 1,
    reservatorioCapacidade: 50,
    bombaLitrosPorCiclo: 10,
    bombaEnergia: 1,
    recargaLitrosPorSC: 2
};
function worldEhAgua(itemId) { return itemId === 'rio' || itemId === 'lago'; }
function worldCapacidadeLitros(itemId) { return WORLD_AGUA.litrosPorLote[itemId] || 0; }
function worldLitrosCelula(c) {
    if (!c || !worldEhAgua(c.itemId)) return 0;
    const cap = worldCapacidadeLitros(c.itemId);
    if (c.aguaLitros === null || c.aguaLitros === undefined) return cap;
    return Math.max(0, Math.min(cap, Math.floor(c.aguaLitros)));
}
// Corpos d'água fundidos: componentes conexos ortogonais de rio/lago.
function worldCorposAgua(cells) {
    const aguas = (cells || []).filter(c => worldEhAgua(c.itemId));
    const porPos = new Map(aguas.map(c => [`${c.x},${c.y}`, c]));
    const vistos = new Set();
    const corpos = [];
    for (const inicio of aguas) {
        const chaveInicio = `${inicio.x},${inicio.y}`;
        if (vistos.has(chaveInicio)) continue;
        const fila = [inicio]; vistos.add(chaveInicio);
        const lotes = [];
        while (fila.length) {
            const c = fila.pop(); lotes.push(c);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const viz = porPos.get(`${c.x + dx},${c.y + dy}`);
                if (viz && !vistos.has(`${viz.x},${viz.y}`)) { vistos.add(`${viz.x},${viz.y}`); fila.push(viz); }
            }
        }
        const pos = new Set(lotes.map(c => `${c.x},${c.y}`));
        const temBloco2x2 = lotes.some(c => pos.has(`${c.x + 1},${c.y}`) && pos.has(`${c.x},${c.y + 1}`) && pos.has(`${c.x + 1},${c.y + 1}`));
        const nome = (temBloco2x2 || (lotes.length === 1 && lotes[0].itemId === 'lago')) ? 'Lago' : 'Rio';
        corpos.push({
            id: lotes.map(c => `${c.x},${c.y}`).sort()[0],
            nome, lotes,
            litros: lotes.reduce((soma, c) => soma + worldLitrosCelula(c), 0),
            capacidade: lotes.reduce((soma, c) => soma + worldCapacidadeLitros(c.itemId), 0)
        });
    }
    return corpos;
}
function worldCorpoDaCelula(cells, celula) {
    if (!celula || !worldEhAgua(celula.itemId)) return null;
    return worldCorposAgua(cells).find(corpo => corpo.lotes.some(c => c.x === celula.x && c.y === celula.y)) || null;
}
function worldTaxaRecarga(corpo) {
    const faltam = Math.max(0, (corpo ? corpo.capacidade - corpo.litros : 0));
    return faltam > 0 ? Math.max(1, Math.ceil(faltam / WORLD_AGUA.recargaLitrosPorSC)) : 0;
}
// Info serializada do lote de água (balão/Detalhes/mapa/visita).
function worldAguaInfo(celula, cells) {
    if (!celula || !worldEhAgua(celula.itemId)) return null;
    const corpo = worldCorpoDaCelula(cells, celula);
    const pos = new Set((cells || []).filter(c => worldEhAgua(c.itemId)).map(c => `${c.x},${c.y}`));
    return {
        litros: worldLitrosCelula(celula),
        capacidade: worldCapacidadeLitros(celula.itemId),
        coletaManual: WORLD_AGUA.coletaManualPorCiclo,
        corpoNome: corpo ? corpo.nome : (celula.itemId === 'lago' ? 'Lago' : 'Rio'),
        corpoLotes: corpo ? corpo.lotes.length : 1,
        corpoLitros: corpo ? corpo.litros : worldLitrosCelula(celula),
        corpoCapacidade: corpo ? corpo.capacidade : worldCapacidadeLitros(celula.itemId),
        taxaRecargaSC: corpo ? worldTaxaRecarga(corpo) : 0,
        faltamLitros: corpo ? Math.max(0, corpo.capacidade - corpo.litros) : 0,
        vizinhos: {
            norte: pos.has(`${celula.x},${celula.y - 1}`), sul: pos.has(`${celula.x},${celula.y + 1}`),
            leste: pos.has(`${celula.x + 1},${celula.y}`), oeste: pos.has(`${celula.x - 1},${celula.y}`)
        }
    };
}
// Corpo d'água vizinho do reservatório (8 vizinhos; o de mais litros).
function worldCorpoVizinhoReservatorio(cells, celula) {
    const corpos = worldCorposAgua(cells);
    const vizinhos = corpos.filter(corpo => corpo.lotes.some(c =>
        Math.abs(c.x - celula.x) <= 1 && Math.abs(c.y - celula.y) <= 1 && !(c.x === celula.x && c.y === celula.y)));
    if (!vizinhos.length) return null;
    return vizinhos.sort((a, b) => b.litros - a.litros)[0];
}
function worldReservatorioInfo(celula, cells, agoraMs) {
    if (!celula || celula.itemId !== 'reservatorio_agua') return null;
    const guardado = Math.max(0, Math.min(WORLD_AGUA.reservatorioCapacidade, Math.floor(celula.reservatorioLitros || 0)));
    const corpo = worldCorpoVizinhoReservatorio(cells, celula);
    const livre = WORLD_AGUA.reservatorioCapacidade - guardado;
    const ultimo = celula.ultimoBombeamento ? new Date(celula.ultimoBombeamento).getTime() : null;
    const prontoEm = ultimo !== null ? ultimo + WORLD_HARVEST_CYCLE_MS : null;
    const cicloPronto = prontoEm === null || agoraMs >= prontoEm;
    return {
        guardado, capacidade: WORLD_AGUA.reservatorioCapacidade, livre,
        bombaLitros: WORLD_AGUA.bombaLitrosPorCiclo, bombaEnergia: WORLD_AGUA.bombaEnergia,
        temAguaAoLado: !!corpo,
        corpoNome: corpo ? corpo.nome : null,
        corpoLitros: corpo ? corpo.litros : 0,
        corpoCapacidade: corpo ? corpo.capacidade : 0,
        corpoLotes: corpo ? corpo.lotes.length : 0,
        quantidadeBomba: corpo ? Math.min(WORLD_AGUA.bombaLitrosPorCiclo, corpo.litros, livre) : 0,
        cicloPronto, prontoEm
    };
}
// Migração preguiçosa: estoque cheio para rio/lago antigos.
function worldMigrarAgua(world) {
    let mudou = false;
    for (const c of (world.cells || [])) {
        if (worldEhAgua(c.itemId) && (c.aguaLitros === null || c.aguaLitros === undefined)) {
            c.aguaLitros = worldCapacidadeLitros(c.itemId); mudou = true;
        }
        if (c.itemId === 'reservatorio_agua' && (c.reservatorioLitros === null || c.reservatorioLitros === undefined)) {
            c.reservatorioLitros = 0; mudou = true;
        }
    }
    return mudou;
}
// Remove lotes de água que secaram (0 L): voltam a ser terra livre.
// Devolve os lotes removidos [{x,y,itemId,nome}].
function worldSecarLotesAgua(world) {
    const secos = (world.cells || []).filter(c => worldEhAgua(c.itemId) && worldLitrosCelula(c) <= 0);
    if (!secos.length) return [];
    const chaves = new Set(secos.map(c => `${c.x},${c.y}`));
    world.cells = world.cells.filter(c => !chaves.has(`${c.x},${c.y}`));
    return secos.map(c => ({ x: c.x, y: c.y, itemId: c.itemId, nome: (WORLD_ITEMS[c.itemId] || {}).nome || c.itemId }));
}
// =========================================================================
// --- IRRIGAÇÃO AUTOMÁTICA (24/12/2026, §74) ---
// Pedido do Amaury: "sistema de irrigação automatica para todas as
// plantações puchada a agua do rio". Construção fabricada ao lado do
// rio/lago (8 vizinhos) e de estrada, como o reservatório. Rega, 1x/dia
// ao abrir o jogo (/status, marcação atômica) e no botão "Irrigar
// agora" do balão, TODAS as plantações que precisam de rega hoje:
// 1 litro por plantação, debitado do corpo d'água vizinho (rodízio
// entre os lotes, como a bomba), + 1 energia por irrigação que rega
// pelo menos uma. Já regada hoje / pronta / com todas as regas: não
// debita nada. Rio sem litros ou sem energia: não rega e avisa claro.
// Parcial de verdade: litros para parte das plantações regam essa
// parte e o aviso diz quantas ficaram. Secou lote: volta a ser terra.
// =========================================================================
const WORLD_IRRIGACAO = { litrosPorPlantacao: 1, energiaPorIrrigacao: 1 };
function worldPlantacoesPrecisandoRega(cells, agoraMs) {
    return (cells || []).filter(c => {
        const p = worldCalcularPlantio(c, agoraMs);
        return p && p.precisaRegaHoje;
    });
}
function worldCorposVizinhosIrrigacao(cells) {
    const sistemas = (cells || []).filter(c => c.itemId === 'irrigacao_automatica');
    const corpos = [];
    const vistos = new Set();
    for (const sis of sistemas) {
        const corpo = worldCorpoVizinhoReservatorio(cells, sis);
        if (corpo && !vistos.has(corpo.id)) { vistos.add(corpo.id); corpos.push(corpo); }
    }
    return { sistemas, corpos };
}
function worldIrrigacaoInfo(celula, cells, agoraMs) {
    if (!celula || celula.itemId !== 'irrigacao_automatica') return null;
    const corpo = worldCorpoVizinhoReservatorio(cells, celula);
    const precisando = worldPlantacoesPrecisandoRega(cells, agoraMs).length;
    return {
        temAguaAoLado: !!corpo,
        corpoNome: corpo ? corpo.nome : null,
        corpoLitros: corpo ? corpo.litros : 0,
        corpoCapacidade: corpo ? corpo.capacidade : 0,
        plantacoesPrecisando: precisando,
        litrosNecessarios: precisando * WORLD_IRRIGACAO.litrosPorPlantacao,
        energiaPorIrrigacao: WORLD_IRRIGACAO.energiaPorIrrigacao
    };
}
// Executa a irrigação no documento em memória (quem chama grava; se a
// gravação falhar, devolve a energia com resultado.energiaDebitada).
// Devolve { regadas, precisando, ficaram, litrosUsados, energiaDebitada,
// aviso } — aviso é a frase pronta para o jogador (null se nada a dizer).
async function worldProcessarIrrigacao(world, userId, agoraMs) {
    const vazio = { regadas: 0, precisando: 0, ficaram: 0, litrosUsados: 0, energiaDebitada: 0, aviso: null, lotesSecos: [] };
    const { sistemas, corpos } = worldCorposVizinhosIrrigacao(world.cells);
    if (!sistemas.length) return vazio;
    const precisando = worldPlantacoesPrecisandoRega(world.cells, agoraMs);
    if (!precisando.length) return vazio;
    const litrosDisponiveis = corpos.reduce((soma, c) => soma + c.litros, 0);
    if (!corpos.length || litrosDisponiveis <= 0) {
        return { ...vazio, precisando: precisando.length, ficaram: precisando.length,
            aviso: `💦 A Irrigação Automática não regou: ${!corpos.length ? 'não há rio nem lago ao lado dela' : 'o rio/lago ao lado está sem litros'} — ${precisando.length} ${precisando.length === 1 ? 'plantação continua precisando' : 'plantações continuam precisando'} de rega hoje. Recarregue a água no balão do rio/lago ou regue na mão.` };
    }
    const regaveis = Math.min(precisando.length, Math.floor(litrosDisponiveis / WORLD_IRRIGACAO.litrosPorPlantacao));
    if (regaveis <= 0) return { ...vazio, precisando: precisando.length, ficaram: precisando.length,
        aviso: `💦 A Irrigação Automática não regou: o rio/lago ao lado não tem litros suficientes. Recarregue a água no balão dele.` };
    await obterInventarioMundo(userId);
    const debitou = await inventarioDebitarCondicional(userId,
        [{ inventario: 'recursos', chave: 'energia', quantidade: WORLD_IRRIGACAO.energiaPorIrrigacao }]);
    if (!debitou) {
        return { ...vazio, precisando: precisando.length, ficaram: precisando.length,
            aviso: `💦 A Irrigação Automática não ligou: falta energia (precisa de ${WORLD_IRRIGACAO.energiaPorIrrigacao} energia por irrigação). ${worldDicaFaltaRecurso('energia')} ${precisando.length} ${precisando.length === 1 ? 'plantação continua precisando' : 'plantações continuam precisando'} de rega hoje.` };
    }
    // Debita os litros em rodízio entre todos os lotes dos corpos
    // vizinhos (seca por igual, como a bomba do reservatório).
    let restante = regaveis * WORLD_IRRIGACAO.litrosPorPlantacao;
    const lotes = corpos.flatMap(c => c.lotes);
    while (restante > 0) {
        let avancou = false;
        for (const lote of lotes) {
            if (restante <= 0) break;
            const litros = worldLitrosCelula(lote);
            if (litros > 0) { lote.aguaLitros = litros - 1; restante--; avancou = true; }
        }
        if (!avancou) break;
    }
    const litrosUsados = regaveis * WORLD_IRRIGACAO.litrosPorPlantacao - restante;
    const regadasAgora = Math.floor(litrosUsados / WORLD_IRRIGACAO.litrosPorPlantacao);
    precisando.slice(0, regadasAgora).forEach(c => {
        c.regasFeitas = (c.regasFeitas || 0) + 1;
        c.ultimaRega = new Date(agoraMs);
    });
    const lotesSecos = worldSecarLotesAgua(world);
    const ficaram = precisando.length - regadasAgora;
    let aviso = `💦 Irrigação Automática: ${regadasAgora} ${regadasAgora === 1 ? 'plantação regada' : 'plantações regadas'} com ${litrosUsados} ${litrosUsados === 1 ? 'litro' : 'litros'} do rio/lago e ${WORLD_IRRIGACAO.energiaPorIrrigacao} energia.`;
    if (ficaram > 0) aviso += ` Ficaram ${ficaram} sem rega por falta de litros — recarregue a água no balão do rio/lago.`;
    if (lotesSecos.length) aviso += ` ${lotesSecos.length === 1 ? 'Um lote de água secou e voltou a ser terra livre.' : `${lotesSecos.length} lotes de água secaram e voltaram a ser terra livre.`}`;
    return { regadas: regadasAgora, precisando: precisando.length, ficaram, litrosUsados,
        energiaDebitada: WORLD_IRRIGACAO.energiaPorIrrigacao, aviso, lotesSecos };
}
function worldResumoAgua() {
    return {
        litrosPorLote: WORLD_AGUA.litrosPorLote,
        coletaManualPorCiclo: WORLD_AGUA.coletaManualPorCiclo,
        reservatorioCapacidade: WORLD_AGUA.reservatorioCapacidade,
        bombaLitrosPorCiclo: WORLD_AGUA.bombaLitrosPorCiclo,
        bombaEnergia: WORLD_AGUA.bombaEnergia,
        recargaLitrosPorSC: WORLD_AGUA.recargaLitrosPorSC
    };
}

// =========================================================================
// --- CONSTRUÇÃO COM MATERIAIS (16/12/2026, §55) ---
// Pedido do Amaury: "o reservatório e a bomba sejam feitos, então se não
// tiver os materiais e se ainda não der para conseguir, adicione".
// O Reservatório com Bomba deixa de vir pronto: construir consome os
// materiais reais abaixo (debitados do inventário, condicional e
// atômico) + a instalação em SC (preco do catálogo, 250 SC — vai ao
// admin como as demais compras). Conta: materiais valem ~295 SC aos
// preços da cidade (4 plástico 40 + 4 cano 80 + 1 motor 75 + 2 vedação
// 24 + 4 tábuas 60 + 2 energia ~16) + 250 de instalação ≈ 545 SC, mais
// os custos/tempos de produção — perto dos 600 SC de antes, sem encarecer
// o conjunto. Cadeia inteira até o nível 4 (o do reservatório): resíduo
// reciclável da casa de animais (kit) -> Centro de Reciclagem (nv4)
// faz plástico/sucata/cano/vedação/motor; tábuas da Serraria (nv3) com
// madeira das árvores; energia da Energia Solar (nv3). Quem já tem
// reservatório construído mantém — nada muda para os existentes.
// A tabela é genérica (itemId -> materiais) para futuras construções
// fabricadas entrarem sem mudar a rota; o front só exibe o serializado.
// =========================================================================
const WORLD_CONSTRUCAO_MATERIAIS = {
    reservatorio_agua: {
        instalacaoSC: 250,
        materiais: [
            { inventario: 'produtos', chave: 'plastico_reciclado', quantidade: 4, uso: "caixa d'água", fonte: 'Centro de Reciclagem (nível 4), do Resíduo Reciclável' },
            { inventario: 'produtos', chave: 'cano_pvc', quantidade: 4, uso: 'canos de entrada e saída', fonte: 'Centro de Reciclagem (nível 4), do Plástico Reciclado' },
            { inventario: 'produtos', chave: 'motor_eletrico', quantidade: 1, uso: 'motor da bomba', fonte: 'Centro de Reciclagem (nível 4), da Sucata Metálica + Plástico Reciclado' },
            { inventario: 'produtos', chave: 'vedacao_borracha', quantidade: 2, uso: 'vedação das juntas e da tampa', fonte: 'Centro de Reciclagem (nível 4), do Resíduo Reciclável' },
            { inventario: 'produtos', chave: 'tabuas', quantidade: 4, uso: 'suporte/estrutura', fonte: 'Serraria (nível 3), da Madeira das árvores' },
            { inventario: 'recursos', chave: 'energia', quantidade: 2, uso: 'testar a bomba na instalação', fonte: 'Energia Solar (nível 3) ou Usina Eólica (nível 7)' }
        ]
    },
    // §74: Irrigação Automática fabricada — canos levam a água do rio
    // até os aspersores espalhados pelas plantações. Materiais ~275 SC
    // na cidade (6 canos 120 + motor 75 + 2 vedações 24 + 4 plásticos
    // 40 + 2 energia ~16) + 300 SC de instalação ≈ 575 SC no total.
    irrigacao_automatica: {
        instalacaoSC: 300,
        materiais: [
            { inventario: 'produtos', chave: 'cano_pvc', quantidade: 6, uso: 'canos que levam a água do rio às plantações', fonte: 'Centro de Reciclagem (nível 4), do Plástico Reciclado' },
            { inventario: 'produtos', chave: 'motor_eletrico', quantidade: 1, uso: 'motor da bomba de irrigação', fonte: 'Centro de Reciclagem (nível 4), da Sucata Metálica + Plástico Reciclado' },
            { inventario: 'produtos', chave: 'vedacao_borracha', quantidade: 2, uso: 'vedação das juntas dos canos', fonte: 'Centro de Reciclagem (nível 4), do Resíduo Reciclável' },
            { inventario: 'produtos', chave: 'plastico_reciclado', quantidade: 4, uso: 'aspersores que espalham a água nas plantações', fonte: 'Centro de Reciclagem (nível 4), do Resíduo Reciclável' },
            { inventario: 'recursos', chave: 'energia', quantidade: 2, uso: 'testar a irrigação na instalação', fonte: 'Energia Solar (nível 3) ou Usina Eólica (nível 7)' }
        ]
    }
};
function worldMateriaisConstrucao(itemId) {
    const cfg = WORLD_CONSTRUCAO_MATERIAIS[itemId];
    return cfg ? cfg.materiais : null;
}
function worldConstrucaoMateriaisSerializado() {
    const out = {};
    for (const [itemId, cfg] of Object.entries(WORLD_CONSTRUCAO_MATERIAIS)) {
        out[itemId] = {
            instalacaoSC: cfg.instalacaoSC,
            materiais: cfg.materiais.map(m => ({ ...m, nome: worldNomeProdutoServidor(m.chave) }))
        };
    }
    return out;
}
// Lista do que falta (com tem/falta e onde conseguir) para a recusa e a UI.
function worldFaltamMateriais(inv, materiais) {
    return (materiais || [])
        .map(m => ({ ...m, nome: worldNomeProdutoServidor(m.chave), tem: (inv && inv[m.inventario] && inv[m.inventario][m.chave]) || 0 }))
        .filter(m => m.tem < m.quantidade);
}

// =========================================================================
// --- CEO CONSTRÓI PAGANDO O TRIPLO (24/12/2026, §75) ---
// Pedido do Amaury (dono do projeto, captura do balão "Faltam materiais"
// da Irrigação Automática): "Eu que sou dono do projeto gostaria que
// ficasse liberado para mim construir as coisas mas pago uma taxa do
// triplo da construções". Só a conta admin/CEO (e-mail ADMIN_EMAIL, o
// mesmo isAdmin do painel) pode construir QUALQUER construção sem nível
// e sem materiais, pagando 3x o custo total em SC. Conta clara:
//   - construção normal: 3 x preço do catálogo;
//   - construção com materiais: 3 x (instalação + valor dos materiais
//     aos preços da cidade/referência). Ex.: Irrigação = 3 x (300 +
//     275) = 1.725 SC; Reservatório = 3 x (250 + 295) = 1.635 SC.
// Regras de posicionamento continuam valendo (estrada ao lado, rio/lago
// ao lado, lote livre/liberado, sobre asfalto) para não quebrar a
// cidade. Plantas (semente) e animais (casa) não entram — não são
// construção. O SC sai do saldo do CEO e NÃO volta para ele: é taxa/
// sink registrada em Transaction ("Construção CEO SolidWorld"), sem
// criar SC e sem mexer na tesouraria/tetos dos jogadores. Jogador
// comum que peça ceoTriplo é recusado sem debitar.
// =========================================================================
function worldEhCeo(req) {
    return !!(req && req.session && req.session.user && req.session.user.email === ADMIN_EMAIL);
}
function worldValorMaterialSC(chave) {
    if (WORLD_PRODUCT_PRICES[chave] !== undefined) return WORLD_PRODUCT_PRICES[chave];
    return WORLD_PRECO_BASE_REFERENCIA[chave] || 0;
}
function worldCustoCeoTriplo(itemId) {
    const item = WORLD_ITEMS[itemId];
    if (!item || WORLD_ESPECIES[itemId] || WORLD_ANIMAIS[itemId]) return null;
    const materiais = worldMateriaisConstrucao(itemId) || [];
    const valorMateriaisSC = materiais.reduce((soma, m) => soma + m.quantidade * worldValorMaterialSC(m.chave), 0);
    const baseSC = item.preco + valorMateriaisSC;
    return {
        instalacaoSC: item.preco,
        valorMateriaisSC,
        baseSC,
        triploSC: baseSC * 3,
        temMateriais: materiais.length > 0
    };
}
function worldCeoSerializado(req) {
    if (!worldEhCeo(req)) return null;
    const triplo = {};
    for (const itemId of Object.keys(WORLD_ITEMS)) {
        const custo = worldCustoCeoTriplo(itemId);
        if (custo) triplo[itemId] = custo;
    }
    return { ehCeo: true, triplo };
}

// Produto vivo deste animal ao colher (null = só o SC do ciclo).
// Ovo/leite só da fêmea; lã/banha dos dois; chocando não põe ovo.
function worldProducaoRecursoAnimal(especie, sexo, gestacao) {
    const rec = (WORLD_ITEMS[especie] || {}).producaoRecurso || null;
    if (!rec) return null;
    if ((rec.chave === 'ovos' || rec.chave === 'leite') && sexo === 'macho') return null;
    if (rec.chave === 'ovos' && gestacao && gestacao.tipo === 'chocagem') return null;
    return rec;
}
function worldMotivoSemProduto(especie, sexo, gestacao) {
    const rec = (WORLD_ITEMS[especie] || {}).producaoRecurso || null;
    if (!rec) return null;
    if ((rec.chave === 'ovos' || rec.chave === 'leite') && sexo === 'macho') return 'macho';
    if (rec.chave === 'ovos' && gestacao && gestacao.tipo === 'chocagem') return 'chocando';
    return null;
}
// Estado serializado da gestação/chocagem de uma fêmea (null sem gestação).
// estado: 'chocando' | 'prenhez' (no prazo) | 'aguardando_vaga' (prazo
// vencido e casa lotada — o filhote não se perde) | 'pronto' (prazo
// vencido com vaga; entra no próximo processamento do perfil).
function worldGestacaoInfo(morador, celula, agoraMs) {
    const g = morador && morador.gestacao;
    if (!g || !g.prontoEm) return null;
    const prontoEmMs = new Date(g.prontoEm).getTime();
    const item = WORLD_ITEMS[celula.itemId] || {};
    const vagaLivre = (celula.moradores || []).length < (item.capacidade || 0);
    const vencida = agoraMs >= prontoEmMs;
    return {
        tipo: g.tipo,
        especie: g.especie,
        iniciadoEm: g.iniciadoEm ? new Date(g.iniciadoEm).getTime() : null,
        prontoEm: prontoEmMs,
        restanteMs: Math.max(0, prontoEmMs - agoraMs),
        estado: !vencida ? (g.tipo === 'chocagem' ? 'chocando' : 'prenhez') : (vagaLivre ? 'pronto' : 'aguardando_vaga'),
        filhoteSexo: g.filhoteSexo || null,
        filhoteNome: g.filhoteSexo ? worldNomeAnimalSexo(g.especie, g.filhoteSexo) : null,
        // §47: ovo fecundado anunciado no mercado (reserva na fêmea).
        anuncioMercadoId: g.anuncioMercadoId || null,
        anuncioPrecoSC: (g.anuncioPrecoSC !== undefined ? g.anuncioPrecoSC : null)
    };
}
// Resumo de reprodução da casa (por espécie reprodutível abrigada ou que
// a casa aceita): contagens e se dá para reproduzir agora, com motivo.
function worldReproducaoCasaInfo(celula, moradoresInfo, agoraMs) {
    const item = WORLD_ITEMS[celula.itemId] || {};
    const casa = WORLD_CASAS_ANIMAIS[item.casaAnimal];
    const especies = {};
    for (const especie of (casa ? casa.especies : [])) {
        const repro = WORLD_REPRODUCAO[especie];
        if (!repro) continue;
        const daEspecie = moradoresInfo.filter(m => m.especie === especie);
        const femeas = daEspecie.filter(m => m.sexo === 'femea');
        const machos = daEspecie.filter(m => m.sexo === 'macho');
        const femeasDisponiveis = femeas.filter(m => m.adulto && !m.gestacao && !m.emDescanso);
        const machosAdultos = machos.filter(m => m.adulto);
        let motivo = null;
        if (!femeas.length) motivo = 'sem_femea';
        else if (!machos.length) motivo = 'sem_macho';
        else if (!femeasDisponiveis.length) motivo = femeas.some(m => m.gestacao) ? 'femea_ocupada' : (femeas.some(m => m.emDescanso) ? 'femea_descanso' : 'femea_jovem');
        else if (!machosAdultos.length) motivo = 'macho_jovem';
        // §47: ovo comprado aguardando vaga também segura a vaga da
        // casa — conta no aguardandoVaga da espécie (bloqueia reproduzir
        // até o filhote entrar, como o aguardando da fêmea).
        const ovosAguardando = (celula.ovosChocando || []).filter(o =>
            o.especie === especie && o.prontoEm && agoraMs >= new Date(o.prontoEm).getTime() &&
            moradoresInfo.length >= (item.capacidade || 0)).length;
        especies[especie] = {
            especie,
            nomeFemea: repro.femea,
            nomeMacho: repro.macho,
            tipo: repro.tipo,
            femeas: femeas.length,
            machos: machos.length,
            femeasAdultas: femeas.filter(m => m.adulto).length,
            machosAdultos: machosAdultos.length,
            femeasDisponiveis: femeasDisponiveis.length,
            gestacoes: daEspecie.filter(m => m.gestacao).length,
            aguardandoVaga: daEspecie.filter(m => m.gestacao && m.gestacao.estado === 'aguardando_vaga').length + ovosAguardando,
            podeReproduzir: !motivo && !ovosAguardando,
            motivo
        };
    }
    return {
        especies,
        vagaLivre: moradoresInfo.length < (item.capacidade || 0),
        aguardandoVaga: moradoresInfo.filter(m => m.gestacao && m.gestacao.estado === 'aguardando_vaga').length +
            (celula.ovosChocando || []).filter(o => o.prontoEm && agoraMs >= new Date(o.prontoEm).getTime() &&
                moradoresInfo.length >= (item.capacidade || 0)).length,
        gestacoes: moradoresInfo.filter(m => m.gestacao).map(m => ({ moradorIdx: m.idx, especie: m.especie, nome: m.nome, ...m.gestacao }))
    };
}
// Tabela serializada para /status e /receitas (fonte única p/ a UI).
function worldReproducaoSerializada() {
    const tabela = {};
    for (const [especie, repro] of Object.entries(WORLD_REPRODUCAO)) {
        tabela[especie] = {
            especie,
            nomeFemea: repro.femea,
            nomeMacho: repro.macho,
            tipo: repro.tipo,
            tempoReal: repro.tempoReal,
            duracaoHoras: repro.duracaoHoras,
            descansoHoras: repro.descansoHoras,
            idadeMinHoras: WORLD_HARVEST_CYCLE_MS / (60 * 60 * 1000),
            custo: worldCustoReproducao(especie),
            xpFilhote: worldXpFilhote(especie),
            precoAnimal: (WORLD_ITEMS[especie] || {}).preco || 0
        };
    }
    return tabela;
}
// MIGRAÇÃO (§46): animal que já existia sem sexo vira FÊMEA (casa e solto)
// — produção de ovo/leite intacta, ninguém perde nada. Determinística,
// estável (grava uma vez) e idempotente. Devolve true se mudou algo.
function worldMigrarSexoAnimais(world) {
    let mudou = false;
    for (const c of world.cells || []) {
        if (WORLD_REPRODUCAO[c.itemId] && !worldSexoValido(c.sexo)) { c.sexo = 'femea'; mudou = true; }
        for (const m of c.moradores || []) {
            if (WORLD_REPRODUCAO[m.especie] && !worldSexoValido(m.sexo)) { m.sexo = 'femea'; mudou = true; }
        }
    }
    return mudou;
}
// NASCIMENTOS (§46): processa gestações/chocagens vencidas. Com vaga, o
// filhote entra na casa (jovem, sexo sorteado uma única vez e gravado,
// XP creditado, fêmea entra em descanso a partir do parto/eclosão).
// Sem vaga, fica AGUARDANDO VAGA na gestação da mãe — não se perde e
// entra no próximo processamento com vaga. Idempotente: a gestação sai
// da mãe no mesmo save em que o filhote entra. Chamado ao carregar o
// perfil (status/qualquer ação) e após o abate liberar vaga.
// Devolve a lista de nascimentos processados agora (para a resposta).
function worldProcessarNascimentos(world, agoraMs) {
    const nascimentos = [];
    // §49: ovos na CHOCADEIRA — vencido o prazo, o filhote entra numa
    // casa da espécie com vaga (XP do dono); sem casa/vaga, aguarda na
    // chocadeira ocupando o espaço, com sexo sorteado e gravado.
    for (const c of world.cells || []) {
        if (c.itemId !== 'chocadeira' || !c.ovosChocando || !c.ovosChocando.length) continue;
        const restantes = [];
        for (const o of c.ovosChocando) {
            if (!o.prontoEm || agoraMs < new Date(o.prontoEm).getTime()) { restantes.push(o); continue; }
            if (!worldSexoValido(o.filhoteSexo)) o.filhoteSexo = Math.random() < 0.5 ? 'femea' : 'macho';
            const casaDestino = worldCasaComVagaParaEspecie(world, o.especie);
            if (!casaDestino) { restantes.push(o); continue; } // aguardando vaga
            const especie = o.especie;
            const sexo = o.filhoteSexo;
            const agoraData = new Date(agoraMs);
            if (!casaDestino.moradores) casaDestino.moradores = [];
            casaDestino.moradores.push({
                especie, sexo,
                compradoEm: agoraData,
                lastCollected: agoraData,
                alimentadoEm: null, aguaEm: null,
                descansoAte: null, gestacao: null,
                anuncioMercadoId: null, anuncioPrecoSC: null
            });
            const xp = worldXpFilhote(especie);
            world.xp += xp;
            world.xpTotal += xp;
            nascimentos.push({
                x: casaDestino.x, y: casaDestino.y, especie, sexo,
                nome: worldNomeAnimalSexo(especie, sexo),
                nomeMae: null, origem: 'chocadeira', chocadeira: { x: c.x, y: c.y },
                tipo: 'chocagem', xpGanho: xp,
                moradorIdx: casaDestino.moradores.length - 1
            });
        }
        c.ovosChocando = restantes;
    }
    for (const c of world.cells || []) {
        const item = WORLD_ITEMS[c.itemId] || {};
        if (!item.casaAnimal || !c.moradores) continue;
        for (const m of c.moradores) {
            const g = m.gestacao;
            if (!g || !g.prontoEm || agoraMs < new Date(g.prontoEm).getTime()) continue;
            // Sexo sorteado ao vencer o prazo, gravado na gestação: se
            // aguardar vaga, o filhote já tem sexo e nunca troca/duplica.
            if (!worldSexoValido(g.filhoteSexo)) g.filhoteSexo = Math.random() < 0.5 ? 'femea' : 'macho';
            if (c.moradores.length >= (item.capacidade || 0)) continue; // aguardando vaga
            const especie = g.especie;
            const sexo = g.filhoteSexo;
            const prontoEmMs = new Date(g.prontoEm).getTime();
            const repro = WORLD_REPRODUCAO[especie];
            m.gestacao = null;
            // Descanso conta do parto/eclosão (prontoEm), não da vaga.
            m.descansoAte = new Date(prontoEmMs + (repro ? repro.descansoHoras : 72) * 60 * 60 * 1000);
            const agoraData = new Date(agoraMs);
            c.moradores.push({
                especie, sexo,
                compradoEm: agoraData, // nascimento: jovem por 24h
                lastCollected: agoraData,
                alimentadoEm: null, aguaEm: null,
                descansoAte: null, gestacao: null
            });
            const xp = worldXpFilhote(especie);
            world.xp += xp;
            world.xpTotal += xp;
            nascimentos.push({
                x: c.x, y: c.y, especie, sexo,
                nome: worldNomeAnimalSexo(especie, sexo),
                nomeMae: worldNomeAnimalSexo(m.especie, m.sexo),
                tipo: g.tipo, xpGanho: xp,
                moradorIdx: c.moradores.length - 1
            });
        }
        // §47: ovos fecundados comprados chocando na casa (sem fêmea).
        // Mesma regra: vencido o prazo, entra se houver vaga (XP do
        // filhote para o dono da casa); sem vaga, aguarda vaga com o
        // sexo já sorteado e gravado — nunca duplica nem se perde.
        if (c.ovosChocando && c.ovosChocando.length) {
            const restantes = [];
            for (const o of c.ovosChocando) {
                if (!o.prontoEm || agoraMs < new Date(o.prontoEm).getTime()) { restantes.push(o); continue; }
                if (!worldSexoValido(o.filhoteSexo)) o.filhoteSexo = Math.random() < 0.5 ? 'femea' : 'macho';
                if (c.moradores.length >= (item.capacidade || 0)) { restantes.push(o); continue; } // aguardando vaga
                const especie = o.especie;
                const sexo = o.filhoteSexo;
                const agoraData = new Date(agoraMs);
                c.moradores.push({
                    especie, sexo,
                    compradoEm: agoraData, // nascimento: jovem por 24h
                    lastCollected: agoraData,
                    alimentadoEm: null, aguaEm: null,
                    descansoAte: null, gestacao: null,
                    anuncioMercadoId: null, anuncioPrecoSC: null
                });
                const xp = worldXpFilhote(especie);
                world.xp += xp;
                world.xpTotal += xp;
                nascimentos.push({
                    x: c.x, y: c.y, especie, sexo,
                    nome: worldNomeAnimalSexo(especie, sexo),
                    nomeMae: null, origem: 'ovo_comprado',
                    tipo: 'chocagem', xpGanho: xp,
                    moradorIdx: c.moradores.length - 1
                });
            }
            c.ovosChocando = restantes;
        }
    }
    if (nascimentos.length) processarSubidaDeNivelMundo(world);
    return nascimentos;
}

// RESÍDUOS: coleta MANUAL por lote-fonte, 1x por ciclo de 24h por lote
// (c.ultimoResiduoEm), sem SC direto e sem produção automática — o resíduo
// só vira valor depois da receita no Centro de Reciclagem (ou venda entre
// jogadores). Residência só gera com morador NPC dentro; casa de animais
// só com animal dentro. O teto é o cooldown por lote + o custo de ter o
// prédio/fonte. Esterco da planilha está incluído no resíduo orgânico das
// casas de animais (sem chave separada nesta fase, §44).
const WORLD_RESIDUOS = {
    cooldownMs: WORLD_HARVEST_CYCLE_MS,
    xp: 2,
    fontes: {
        casa_simples: { residuo_organico: 1, residuo_reciclavel: 1, exigeNpc: true },
        casa_familia: { residuo_organico: 1, residuo_reciclavel: 1, exigeNpc: true },
        pousada:      { residuo_organico: 2, residuo_reciclavel: 2, exigeNpc: true },
        mansao:       { residuo_organico: 2, residuo_reciclavel: 2, exigeNpc: true },
        predio:       { residuo_organico: 2, residuo_reciclavel: 3, exigeNpc: true },
        restaurante:  { residuo_organico: 3, residuo_reciclavel: 1 },
        mercado:      { residuo_organico: 1, residuo_reciclavel: 3 },
        shopping:     { residuo_organico: 2, residuo_reciclavel: 4 },
        // §62: embalagens de remédio (farmácia/hospital) e sobras de
        // ervas do laboratório também viram resíduo coletável.
        farmacia:     { residuo_reciclavel: 2 },
        hospital:     { residuo_reciclavel: 2 },
        laboratorio_farmaceutico: { residuo_organico: 1, residuo_reciclavel: 2 }
    },
    // §55: casa de animais também rende 1 resíduo reciclável (embalagens
    // de ração, garrafas e latas do trato diário). Sem isso, o resíduo
    // reciclável só vinha de casa com morador NPC — que exige serviço de
    // nível 5+ — e a cadeia da reciclagem (prédio nível 4) e dos
    // materiais do reservatório (nível 4) ficava sem fonte no nível.
    casaAnimal: { residuo_organico: 2, residuo_reciclavel: 1, exigeMorador: true }
};
// Estado da coleta de resíduos de uma célula (null = não é fonte).
// disponivel=false traz o motivo (cooldown, sem morador) para a UI e para
// a recusa da rota — mesma fonte, sem duplicar regra no front.
function worldResiduoInfo(c, agoraMs) {
    const item = WORLD_ITEMS[c.itemId] || {};
    let fonte = WORLD_RESIDUOS.fontes[c.itemId] || null;
    if (!fonte && item.casaAnimal) fonte = WORLD_RESIDUOS.casaAnimal;
    if (!fonte) return null;
    const rende = {};
    if (fonte.residuo_organico) rende.residuo_organico = fonte.residuo_organico;
    if (fonte.residuo_reciclavel) rende.residuo_reciclavel = fonte.residuo_reciclavel;
    const ultimo = c.ultimoResiduoEm ? new Date(c.ultimoResiduoEm).getTime() : 0;
    const proximaColetaEm = ultimo ? ultimo + WORLD_RESIDUOS.cooldownMs : null;
    let disponivel = true;
    let motivo = null;
    if (fonte.exigeNpc && !(c.npcs && c.npcs.length)) { disponivel = false; motivo = 'sem_morador'; }
    else if (fonte.exigeMorador && !(c.moradores && c.moradores.length)) { disponivel = false; motivo = 'sem_animal'; }
    else if (proximaColetaEm && agoraMs < proximaColetaEm) { disponivel = false; motivo = 'cooldown'; }
    return { fonte: true, disponivel, motivo, rende, proximaColetaEm, cooldownHoras: WORLD_RESIDUOS.cooldownMs / (60 * 60 * 1000) };
}

// ADUBO: aplicar 1 adubo orgânico numa plantação nascida de semente, uma
// única vez por plantio (c.adubadoEm), aumenta o rendimento da colheita
// final em +50% do produto/recurso da espécie (arredondado para baixo,
// mínimo +1). O SC da colheita e a semente devolvida NÃO mudam — o teto
// diário de 100 SC e a tesouraria ficam intactos. Nunca obrigatório:
// plantar sem adubo é exatamente como antes (iniciante intacto).
const WORLD_ADUBO = { produto: 'adubo_organico', bonusFracao: 0.5 };
function worldBonusAdubo(c) {
    if (!c || !c.adubadoEm) return null;
    const item = WORLD_ITEMS[c.itemId] || {};
    const rec = item.producaoRecurso;
    if (!rec) return null;
    return { inventario: rec.inventario, chave: rec.chave, quantidade: Math.max(1, Math.floor(rec.quantidade * WORLD_ADUBO.bonusFracao)) };
}

// =========================================================================
// --- CADEIAS DE PRODUÇÃO — FONTE ÚNICA PARA O FRONT (Parte 1, 10/12/2026) ---
// worldCadeias() descreve, para CADA animal, produto e recurso, a cadeia
// completa de passos que o jogador precisa fazer antes de o item
// "dropar". O front só EXIBE o que esta função devolve (em /status e em
// /receitas) — a tabela NÃO é duplicada no navegador. Auditoria (nenhum
// produto sem cadeia — ver WORLDGAME-NOTES.md §24):
//   plantio (semente → rega → colheita final + 1 semente + lote livre):
//     todas as espécies de WORLD_ESPECIES (mapa `plantas` abaixo)
//   receita (insumos → prédio → coletar): farinha, pão, ração, feno,
//     tábuas, móveis, queijo, bolo, suco, geleia, cera, vela, cerca, mesa,
//     cadeira, açúcar (cana no Moinho) e fermento (farinha+açúcar na Padaria)
//   plantação/construção produtora (producaoRecurso): cana (plantação de
//     cana-de-açúcar, colheita final) e sal (Salina, ciclo de 24h)
//   animal (comida + água → ciclo 24h → colheita): ovos, leite, mel, lã
//   evento do CEO (sem receita, reservado): móveis de luxo
//   recursos: água (bônus diário + rio/lago), madeira, pedra, metal,
//     energia e alimentos (plantas: colheita final; construções: ciclo 24h)
// =========================================================================
function worldCadeias() {
    // ---- Animais: comida → alimentar + água → colher após 24h ----
    const animais = {};
    for (const [especie, cfg] of Object.entries(WORLD_ALIMENTACAO_ANIMAIS)) {
        const a = WORLD_ITEMS[especie] || {};
        const comidaNome = WORLD_ALIMENTO_NOMES[cfg.comida.chave] || cfg.comida.chave;
        const produz = [];
        if (a.producao) produz.push(`+${a.producao} SC`);
        if (a.producaoRecurso) produz.push(`${a.producaoRecurso.quantidade} ${worldNomeProdutoServidor(a.producaoRecurso.chave)}`);
        // Economia fase 2 (§44): espécie abatível ganha a opção de abate na
        // cadeia (o animal vivo continua produzindo igual até lá).
        const abate = WORLD_ABATE[especie] || null;
        const abateSaidas = abate ? Object.entries(abate.outputs.produtos).map(([k, q]) => `${q} ${worldNomeProdutoServidor(k)}`) : [];
        // Reprodução (§46): espécie de corte ganha macho/fêmea, custo,
        // prazo e descanso na cadeia (fonte única p/ a UI).
        const repro = WORLD_REPRODUCAO[especie] || null;
        const custoRepro = repro ? worldCustoReproducao(especie) : null;
        const produtoChave = a.producaoRecurso ? a.producaoRecurso.chave : null;
        const soFemea = produtoChave === 'ovos' || produtoChave === 'leite';
        animais[especie] = {
            comida: { inventario: cfg.comida.inventario, chave: cfg.comida.chave, nome: comidaNome, quantidade: cfg.comida.quantidade, legadoChave: cfg.legado || null, legadoNome: cfg.legado ? (WORLD_ALIMENTO_NOMES[cfg.legado] || cfg.legado) : null },
            agua: 1,
            produz: produz.join(' + ') || '—',
            abate: abate ? { custoSC: abate.custoSC, duracaoMin: abate.duracaoMin, outputs: abate.outputs, idadeMinHoras: WORLD_ABATE_IDADE_MIN_MS / (60 * 60 * 1000) } : null,
            reproducao: repro ? {
                nomeFemea: repro.femea, nomeMacho: repro.macho, tipo: repro.tipo,
                tempoReal: repro.tempoReal, duracaoHoras: repro.duracaoHoras,
                descansoHoras: repro.descansoHoras, custo: custoRepro,
                xpFilhote: worldXpFilhote(especie), produtoSoFemea: soFemea
            } : null,
            passos: [
                ...worldCadeiaComida(cfg.comida.chave),
                `Alimentar: 1 ${comidaNome} + 1 água (por animal, por ciclo de 24h)`,
                `Colher após 24h: ${produz.join(' + ') || '—'}${soFemea ? ` (${worldNomeProdutoServidor(produtoChave)} só da ${repro.femea.toLowerCase()}; o ${repro.macho.toLowerCase()} rende só o SC do ciclo)` : ''}`,
                ...(repro ? [`Reproduzir: casal adulto (${repro.femea.toLowerCase()} + ${repro.macho.toLowerCase()}) na mesma casa, alimentado e com água, por ${custoRepro.racao.quantidade} ${custoRepro.racao.nome} + ${custoRepro.agua} água + ${custoRepro.custoSC} SC — ${repro.tipo === 'chocagem' ? `ovo fecundado choca em ${repro.duracaoHoras}h` : `prenhez de ${repro.duracaoHoras}h`} (${repro.tempoReal} na vida real) e nasce um filhote jovem (+${worldXpFilhote(especie)} XP); a fêmea descansa ${repro.descansoHoras}h depois da cria${repro.tipo === 'chocagem' ? ` — ou o ovo vai para a Chocadeira épica (4.000 SC, nível 7; 2 energia + 1 água por ovo) e ela descansa só ${worldDescansoChocadeiraHoras(especie)}h` : ''}`] : []),
                ...(abate ? [`Ou abater o animal adulto no Frigorífico (${abate.custoSC} SC, ${abate.duracaoMin} min): ${abateSaidas.join(' + ')} — o animal sai da casa e a vaga libera`] : [])
            ]
        };
    }
    // ---- Plantas de semente: semente → plantar → regar → colheita
    // final (+ produção + 1 semente da espécie; o lote fica livre) ----
    const plantas = {};
    for (const [itemId, esp] of Object.entries(WORLD_ESPECIES)) {
        const item = WORLD_ITEMS[itemId] || {};
        const rec = item.producaoRecurso;
        const ganhos = [];
        if (item.producao) ganhos.push(`+${item.producao} SC`);
        if (rec) ganhos.push(`+${rec.quantidade} ${worldNomeProdutoServidor(rec.chave)}`);
        ganhos.push(`+1 ${worldNomeSemente(itemId)}`);
        plantas[itemId] = {
            sementeId: 'semente_' + itemId,
            passos: [
                `Comprar ${worldNomeSemente(itemId)} (${item.preco || 0} SC) ou usar a semente da colheita anterior`,
                'Plantar num lote livre',
                `Regar ${esp.regas}x em ${esp.dias} dias (1 água por rega)`,
                'Opcional: aplicar 1 Adubo Orgânico (Centro de Reciclagem) uma vez neste plantio aumenta o rendimento da colheita em +50%',
                `Colheita final: ${ganhos.join(' + ')} — o lote fica livre para uma nova plantação`
            ]
        };
    }
    // ---- Produtos: de onde vem cada um ----
    const produtos = {};
    for (const chave of WORLD_PRODUTO_KEYS) {
        const receita = WORLD_RECIPES[chave];
        if (receita) {
            const insumos = [];
            const inputsEf = worldInputsEfetivos(receita); // §45: inclui energia/agua do predio
            for (const [k, q] of Object.entries(inputsEf.recursos || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
            for (const [k, q] of Object.entries(inputsEf.produtos || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
            const saidas = [];
            for (const [k, q] of Object.entries((receita.outputs && receita.outputs.recursos) || {})) saidas.push(`${q} ${worldNomeProdutoServidor(k)}`);
            for (const [k, q] of Object.entries((receita.outputs && receita.outputs.produtos) || {})) saidas.push(`${q} ${worldNomeProdutoServidor(k)}`);
            produtos[chave] = {
                origem: 'receita', receitaId: chave,
                passos: [
                    `Juntar insumos: ${insumos.join(' + ') || '—'}`,
                    `Produzir em ${receita.buildingNome} (${receita.duracaoMin} min, ${receita.custoSC} SC)`,
                    `Coletar: ${saidas.join(' + ') || '—'}`,
                    // §62: remédio pronto tem destino na cidade.
                    ...(WORLD_REMEDIOS.includes(chave)
                        ? ['Abastecer a Farmácia (moradores compram até 5/dia) ou o Hospital (consome até 3/dia atendendo os moradores) — ou vender na cidade, no mercado entre jogadores e nas encomendas da Dra. Paula']
                        : []),
                    // §63: produto de loja tem destino no balcão.
                    ...(WORLD_PRODUTO_LOJA_DESTINO[chave] ? [WORLD_PRODUTO_LOJA_DESTINO[chave]] : [])
                ]
            };
            continue;
        }
        if (WORLD_ESPECIES[chave]) {
            produtos[chave] = { origem: 'plantio', passos: plantas[chave].passos };
            continue;
        }
        // Economia fase 2 (§44): produto de saída SECUNDÁRIA de uma receita
        // (biogás sai junto do adubo no Centro de Reciclagem).
        const receitaSecundaria = Object.values(WORLD_RECIPES).find(r =>
            (r.outputs && r.outputs.produtos && r.outputs.produtos[chave]) ||
            (r.outputs && r.outputs.recursos && r.outputs.recursos[chave]));
        if (receitaSecundaria) {
            const insumos = [];
            const inputsEfSec = worldInputsEfetivos(receitaSecundaria); // §45
            for (const [k, q] of Object.entries(inputsEfSec.recursos || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
            for (const [k, q] of Object.entries(inputsEfSec.produtos || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
            const saidas = [];
            for (const [k, q] of Object.entries((receitaSecundaria.outputs && receitaSecundaria.outputs.produtos) || {})) saidas.push(`${q} ${worldNomeProdutoServidor(k)}`);
            produtos[chave] = {
                origem: 'receita', receitaId: receitaSecundaria.id,
                passos: [
                    `Juntar insumos: ${insumos.join(' + ') || '—'}`,
                    `Produzir em ${receitaSecundaria.buildingNome} (${receitaSecundaria.duracaoMin} min, ${receitaSecundaria.custoSC} SC)`,
                    `Coletar: ${saidas.join(' + ') || '—'}`
                ]
            };
            continue;
        }
        // Economia fase 2 (§44): carne/subproduto do abate no Frigorífico.
        const fontesAbate = Object.entries(WORLD_ABATE)
            .filter(([, ab]) => ab.outputs.produtos[chave])
            .map(([especie, ab]) => ({ especie, nome: (WORLD_ITEMS[especie] || {}).nome || especie, qtd: ab.outputs.produtos[chave], custoSC: ab.custoSC, duracaoMin: ab.duracaoMin }));
        if (fontesAbate.length) {
            produtos[chave] = {
                origem: 'abate', animais: fontesAbate.map(f => f.especie),
                passos: [
                    'Construir o Frigorífico (900 SC, nível 5) e criar o animal até ele ser adulto (1 ciclo de 24h na casa)',
                    `Abater no Frigorífico: ${fontesAbate.map(f => `${f.nome} (${f.custoSC} SC, ${f.duracaoMin} min) rende ${f.qtd} ${worldNomeProdutoServidor(chave)}`).join('; ')}`,
                    'O animal sai da casa e a vaga libera; coletar a produção do abate credita a carne e os subprodutos'
                ]
            };
            continue;
        }
        // Economia fase 2 (§44): resíduos da coleta manual nas fontes.
        if (chave === 'residuo_organico' || chave === 'residuo_reciclavel') {
            produtos[chave] = {
                origem: 'coleta_residuo',
                passos: chave === 'residuo_organico'
                    ? [
                        'Coletar manualmente (1x por dia por lote) em casas com moradores, Restaurante, Mercado, Centro Comercial ou casas de animais com animais dentro',
                        'Levar ao Centro de Reciclagem: 6 Resíduo Orgânico + 2 Capim viram 2 Adubo Orgânico + 1 Biogás',
                        'A cidade não compra resíduo — ele é insumo (ou venda no mercado entre jogadores)'
                    ]
                    : [
                        'Coletar manualmente (1x por dia por lote) em casas de animais com animais dentro (embalagens de ração), casas com moradores, Mercado, Centro Comercial ou Restaurante',
                        'Levar ao Centro de Reciclagem: vira Plástico/Papel/Vidro Reciclado, Sucata Metálica, Cano de PVC, Vedação de Borracha ou Motor Elétrico',
                        'A cidade não compra resíduo — ele é insumo (ou venda no mercado entre jogadores)'
                    ]
            };
            continue;
        }
        // Produto de animal: ovos, leite, mel, lã, peixe fresco, filé de
        // tilápia, banha. Correção (15/12/2026, §42.6): com mais de uma
        // espécie-fonte (ovos: galinha/pato/peru; leite: vaca/cabra; lã:
        // coelho/ovelha), a cadeia lista a comida PRÓPRIA de cada espécie
        // e o SC de cada uma — antes citava só a comida/SC da primeira.
        const fontesAnimal = Object.entries(WORLD_ITEMS)
            .filter(([id, it]) => WORLD_ANIMAIS[id] && it.producaoRecurso && it.producaoRecurso.chave === chave)
            .map(([id, it]) => ({ especie: id, nome: it.nome, sc: it.producao || 0, qtd: it.producaoRecurso.quantidade }));
        if (fontesAnimal.length) {
            if (fontesAnimal.length === 1) {
                const f0 = fontesAnimal[0];
                const cfg = WORLD_ALIMENTACAO_ANIMAIS[f0.especie];
                const comidaNome = cfg ? (WORLD_ALIMENTO_NOMES[cfg.comida.chave] || cfg.comida.chave) : 'comida';
                produtos[chave] = {
                    origem: 'animal', animais: fontesAnimal.map(f => f.especie),
                    passos: [
                        ...worldCadeiaComida(cfg.comida.chave),
                        `Alimentar ${f0.nome} (1 ${comidaNome} + 1 água por animal, por ciclo de 24h)`,
                        `Colher após 24h: +${f0.sc} SC + ${f0.qtd} ${worldNomeProdutoServidor(chave)} por animal`
                    ]
                };
            } else {
                const linhasComida = fontesAnimal.map(f => {
                    const cfg = WORLD_ALIMENTACAO_ANIMAIS[f.especie];
                    const comidaNome = cfg ? (WORLD_ALIMENTO_NOMES[cfg.comida.chave] || cfg.comida.chave) : 'comida';
                    const receita = cfg ? WORLD_RECIPES[cfg.comida.chave] : null;
                    let onde = '';
                    if (receita) {
                        const insumos = [];
                        for (const [k, q] of Object.entries((receita.inputs && receita.inputs.recursos) || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
                        for (const [k, q] of Object.entries((receita.inputs && receita.inputs.produtos) || {})) insumos.push(`${q} ${worldNomeProdutoServidor(k)}`);
                        onde = ` (produza em ${receita.buildingNome}: ${insumos.join(' + ')})`;
                    }
                    return `${f.nome}: 1 ${comidaNome}${onde}`;
                });
                produtos[chave] = {
                    origem: 'animal', animais: fontesAnimal.map(f => f.especie),
                    passos: [
                        `Comida por espécie — ${linhasComida.join('; ')}`,
                        'Alimentar cada animal com a sua comida (1 por animal) + 1 água, por ciclo de 24h',
                        `Colher após 24h: ${fontesAnimal.map(f => `${f.nome} +${f.sc} SC + ${f.qtd} ${worldNomeProdutoServidor(chave)}`).join('; ')}`
                    ]
                };
            }
            continue;
        }
        // Produto de plantação/construção produtora (producaoRecurso em
        // produtos, sem receita): cana (plantação de cana-de-açúcar —
        // colheita final, como as demais espécies) e sal (Salina — ciclo
        // de 24h, como mina/rio/solar). Ingredientes da vida real,
        // 15/12/2026: sem este ramo os dois cairiam em "evento do CEO".
        const fontesProducao = Object.entries(WORLD_ITEMS)
            .filter(([id, it]) => !WORLD_ANIMAIS[id] && it.producaoRecurso && it.producaoRecurso.inventario === 'produtos' && it.producaoRecurso.chave === chave);
        if (fontesProducao.length) {
            const [fonteId, fonte] = fontesProducao[0];
            if (WORLD_ESPECIES[fonteId]) {
                produtos[chave] = { origem: 'plantio', passos: plantas[fonteId].passos };
            } else {
                const ganhos = [];
                if (fonte.producao) ganhos.push(`+${fonte.producao} SC`);
                ganhos.push(`+${fonte.producaoRecurso.quantidade} ${worldNomeProdutoServidor(chave)}`);
                produtos[chave] = {
                    origem: 'construcao', itemId: fonteId,
                    passos: [
                        `Construir ${fonte.nome} (${fonte.preco} SC, nível ${fonte.nivelMin})`,
                        `Colher a cada ciclo de 24h: ${ganhos.join(' + ')}`
                    ]
                };
            }
            continue;
        }
        // Legados genéricos (ração/feno antigos): sem receita nova, mas o
        // estoque continua utilizável/vendável/negociável até acabar.
        if (chave === 'racao' || chave === 'feno') {
            const quem = chave === 'racao'
                ? 'galinha, pato, peru, porco, coelho, peixe, tilápia, gato e cachorro'
                : 'vaca, cabra, ovelha e cavalo';
            produtos[chave] = {
                origem: 'legado',
                passos: [
                    'Item antigo (genérico): não é mais produzido — cada animal agora tem a sua ração própria',
                    `O estoque que você já tem continua alimentando: ${quem}`,
                    'Também pode vender no mercado da cidade ou anunciar no mercado entre jogadores'
                ]
            };
            continue;
        }
        // Sem receita e sem outra origem na v1: reservado para eventos.
        produtos[chave] = {
            origem: 'evento',
            passos: ['Sem receita — reservado para eventos e recompensas especiais do CEO']
        };
    }
    // ---- Recursos: de onde vem cada um ----
    const recursos = {};
    for (const chave of WORLD_RECURSO_KEYS) {
        const fontes = Object.entries(WORLD_ITEMS)
            .filter(([, it]) => it.producaoRecurso && it.producaoRecurso.inventario === 'recursos' && it.producaoRecurso.chave === chave)
            .map(([id, it]) => ({ itemId: id, nome: it.nome, quantidade: it.producaoRecurso.quantidade }));
        const passos = [];
        if (chave === 'agua') {
            passos.push(`Bônus diário: +${WORLD_AGUA_BONUS_DIARIO} águas no primeiro acesso do dia ao jogo`);
            passos.push('Colher de Rio (+3) ou Lago (+5), 1x por ciclo de 24h');
        } else {
            const plantaveis = fontes.filter(f => WORLD_ESPECIES[f.itemId]);
            const construidos = fontes.filter(f => !WORLD_ESPECIES[f.itemId]);
            if (plantaveis.length) {
                passos.push(`Plantar ${plantaveis.map(f => f.nome).join(', ')} (semente comprada ou da colheita anterior), regar e fazer a colheita final (+ ${worldNomeProdutoServidor(chave)} conforme a espécie + 1 semente; lote livre)`);
            }
            if (construidos.length) {
                passos.push(`Construir ${construidos.map(f => f.nome).join(', ')} e colher ${construidos.map(f => `${f.nome} (+${f.quantidade})`).join(', ')} por ciclo de 24h`);
            }
        }
        recursos[chave] = { fontes: fontes.map(f => f.itemId), passos };
    }
    return { animais, plantas, produtos, recursos, aguaBonusDiario: WORLD_AGUA_BONUS_DIARIO,
        // Economia fase 2 (§44): tabelas para a UI montar as ações novas.
        abate: WORLD_ABATE, residuos: WORLD_RESIDUOS, adubo: WORLD_ADUBO };
}

// Tipos de drop configuráveis pelo CEO (tabela em WorldTreasury.dropConfigs).
const WORLD_DROP_TIPOS = ['missao', 'construcao', 'evento', 'producao_especial', 'ajuda'];

// Missões iniciais (seed no primeiro acesso a /api/world/missoes).
// tipo 'social' = missão de objetivo comunitário (conta no ranking de solidariedade).
const WORLD_MISSOES_INICIAIS = [
    { titulo: 'Primeira escola', descricao: 'Construa uma escola na sua cidade.', tipo: 'social', alvo: { itemId: 'escola', quantidade: 1 }, recompensaSC: 200 },
    { titulo: 'Hospital da cidade', descricao: 'Construa um hospital na sua cidade.', tipo: 'social', alvo: { itemId: 'hospital', quantidade: 1 }, recompensaSC: 300 },
    { titulo: 'Pão nosso de cada dia', descricao: 'Produza 20 pães na padaria.', tipo: 'produzir', alvo: { produto: 'pao', receitaId: 'pao', quantidade: 20 }, recompensaSC: 150 },
    { titulo: 'Moradia para todos', descricao: 'Construa 5 casas simples (moradias populares).', tipo: 'social', alvo: { itemId: 'casa_simples', quantidade: 5 }, recompensaSC: 100 },
    { titulo: 'Cidade verde', descricao: 'Plante 20 árvores na sua cidade.', tipo: 'construir', alvo: { itemId: 'arvore', quantidade: 20 }, recompensaSC: 120 },
    { titulo: 'Energia limpa', descricao: 'Construa 3 fontes de energia limpa (solar e/ou eólica).', tipo: 'social', alvo: { itemIds: ['solar', 'eolica'], quantidade: 3 }, recompensaSC: 250 },
    { titulo: 'Centro da comunidade', descricao: 'Construa um centro comunitário.', tipo: 'social', alvo: { itemId: 'centro_comunitario', quantidade: 1 }, recompensaSC: 200 }
];

// Evento inicial (seed no primeiro acesso a /api/world/eventos).
const WORLD_EVENTOS_INICIAIS = [
    { titulo: 'Alimente a cidade', descricao: 'A comunidade precisa de 500 pães. Contribua com pães do seu inventário! Cada contribuinte ganha 50 SC quando a meta for atingida e desbloqueia o selo "Padaria Comunitária".', produto: 'pao', metaColetiva: 500, recompensaSC: 50, recompensaEspecial: 'padaria_comunitaria' }
];

// Níveis infinitos: XP para subir do nível n para n+1 = 100 + 50*(n-1).
function worldXpParaProximoNivel(level) { return 100 + 50 * (Math.max(1, level) - 1); }
// O mapa cresce com o nível: 8x8 (nv 1-4), 10x10 (nv 5-9), 12x12 (nv 10+).
function worldTamanhoGrade(level) {
    if (level >= 10) return 12;
    if (level >= 5) return 10;
    return 8;
}

// =========================================================================
// --- EXPANSÃO DO CAMPO APÓS O NÍVEL 10 (§73, 21/12/2026) ----------------
// Pedido do Amaury: depois do nível 10, comprar lotes verdes ao
// redor, expandindo o mundo além do 12×12, com preço pensado para não
// quebrar a economia nem travar o jogador.
//
// Preço progressivo por lote já comprado: 1º lote 500 SC, +100 SC a
// cada lote, teto de 5.000 SC (do 46º em diante). Conta: quem chega ao
// nível 10 ganha no máximo 100 SC/dia de colheita + 100 de aluguel +
// lojas/farmácia (100+100) + shopping (150) + juros do banco (50) —
// teto teórico ~600 SC/dia, realista 100–200 SC/dia. O 1º lote (500)
// paga em ~3–5 dias de ganhos e cabe num lote produtivo (casa com
// moradores, plantação, fábrica); os lotes seguintes sobem porque cada
// lote a mais vale mais para uma cidade maior, e o teto de 5.000 (igual
// ao Prédio, metade da Torre) não trava quem já é grande. O SC vai
// para o admin/tesouraria (sink, como nas construções) — não cria SC.
// Os tetos diários NÃO sobem com a expansão: lote a mais é espaço e
// variedade, não impressora de SC.
//
// Limite (24/12/2026, pedido do Amaury): até 1.000 lotes comprados,
// dentro da moldura 34×34 ao redor do campo base (coordenadas
// -11..22; 34×34 − 12×12 = 1.012 lugares, cabe os 1.000). Preço
// mantido (500 +100, teto 5.000): comprar os 1.000 custa 4.896.500 SC
// no total — meta de longo prazo e sink da tesouraria, sem subir os
// tetos diários. Só compra lote ENCOSTADO (4
// vizinhos) num lote já seu — nada de lote solto longe. Lote comprado
// é lote livre normal: plantar, construir (com estrada), mover etc.
// =========================================================================
const WORLD_EXPANSAO_NIVEL_MIN = 10;
const WORLD_EXPANSAO_PRECO_INICIAL_SC = 500;
const WORLD_EXPANSAO_PRECO_PASSO_SC = 100;
const WORLD_EXPANSAO_PRECO_TETO_SC = 5000;
const WORLD_EXPANSAO_MAX_LOTES = 1000;
const WORLD_EXPANSAO_MIN = -11;  // moldura máxima 34×34: -11..22
const WORLD_EXPANSAO_MAX = 22;

function worldPrecoExpansao(comprados) {
    return Math.min(WORLD_EXPANSAO_PRECO_TETO_SC,
        WORLD_EXPANSAO_PRECO_INICIAL_SC + WORLD_EXPANSAO_PRECO_PASSO_SC * Math.max(0, comprados || 0));
}
function worldLotesExpandidos(world) {
    return Array.isArray(world && world.lotesExpandidos) ? world.lotesExpandidos : [];
}
// Lote utilizável: dentro da grade do nível OU lote de expansão comprado.
function worldLoteLiberado(world, x, y) {
    const grade = worldTamanhoGrade(world.level);
    if (x >= 0 && y >= 0 && x < grade && y < grade) return true;
    return worldLotesExpandidos(world).some(l => l.x === x && l.y === y);
}
// Lote comprável agora: fora do campo atual, dentro da moldura 34×34 e
// encostado (4 vizinhos) num lote já liberado do jogador.
function worldLoteExpansaoComprivel(world, x, y) {
    if (x < WORLD_EXPANSAO_MIN || y < WORLD_EXPANSAO_MIN || x > WORLD_EXPANSAO_MAX || y > WORLD_EXPANSAO_MAX) return false;
    if (worldLoteLiberado(world, x, y)) return false;
    return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([vx, vy]) => worldLoteLiberado(world, vx, vy));
}
function worldExpansaoInfo(world) {
    const lotes = worldLotesExpandidos(world);
    return {
        nivelMin: WORLD_EXPANSAO_NIVEL_MIN,
        comprados: lotes.length,
        maximo: WORLD_EXPANSAO_MAX_LOTES,
        proximoPrecoSC: lotes.length >= WORLD_EXPANSAO_MAX_LOTES ? null : worldPrecoExpansao(lotes.length),
        precoInicialSC: WORLD_EXPANSAO_PRECO_INICIAL_SC,
        precoPassoSC: WORLD_EXPANSAO_PRECO_PASSO_SC,
        precoTetoSC: WORLD_EXPANSAO_PRECO_TETO_SC,
        molduraMin: WORLD_EXPANSAO_MIN,
        molduraMax: WORLD_EXPANSAO_MAX,
        lotes: lotes.map(l => ({ x: l.x, y: l.y }))
    };
}

const PLANOS_SOCIO = {
    "Socio SolidCoin para Todos": { valorReais: 1, sc: 500, imagemUrl: "https://i.postimg.cc/QxzG1q50/Design-sem-nome.png" },
    "Iron": { valorReais: 5, sc: 3025, imagemUrl: "https://i.postimg.cc/9MwF9J8R/iron-plan.png" },
    "Bronze": { valorReais: 10, sc: 6325, imagemUrl: "https://i.postimg.cc/Z5F1fF2n/bronze-plan.png" },
    "Prata": { valorReais: 20, sc: 13200, imagemUrl: "https://i.postimg.cc/hP0Zc1p9/silver-plan.png" },
    "Ouro": { valorReais: 50, sc: 34375, imagemUrl: "https://i.postimg.cc/k4T8YnS2/gold-plan.png" },
    "Diamante": { valorReais: 100, sc: 71500, imagemUrl: "https://i.postimg.cc/mZhTbqQ4/diamond-plan.png" }
};

const ImagemConfigSchema = new mongoose.Schema({
    chave: { type: String, required: true, unique: true }, url: { type: String, default: '' }, nomeExibicao: { type: String, default: '' }
});
const ImagemConfig = mongoose.models.ImagemConfig || mongoose.model('ImagemConfig', ImagemConfigSchema);

const NfcOrderSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, nomeUsuario: String, emailUsuario: String, enderecoEntrega: String, nfcToken: String, status: { type: String, default: 'Pendente' }, data: { type: Date, default: Date.now }
});
const NfcOrder = mongoose.models.NfcOrder || mongoose.model('NfcOrder', NfcOrderSchema);

const ReferralLinkSchema = new mongoose.Schema({
    titulo: { type: String, required: true }, descricao: { type: String, default: '' }, url: { type: String, required: true }, data: { type: Date, default: Date.now }
});
const ReferralLink = mongoose.models.ReferralLink || mongoose.model('ReferralLink', ReferralLinkSchema);

const NftTemplateSchema = new mongoose.Schema({
    imageUrl: { type: String, required: true },
    metadata: { type: Object, required: true },
    rarity: { type: String, required: true },
    tokenUri: { type: String, default: '' },
    ativo: { type: Boolean, default: true }
});
const NftTemplate = mongoose.models.NftTemplate || mongoose.model('NftTemplate', NftTemplateSchema);

const NftItemSchema = new mongoose.Schema({
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'NftTemplate' },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    imageUrl: String,
    tokenUri: { type: String, default: '' },
    metadata: Object,
    mintPrice: Number,
    isEquipped: { type: Boolean, default: false },
    isForSale: { type: Boolean, default: false },
    salePrice: { type: Number, default: 0 },
    lastFarmDate: { type: Date, default: Date.now },
    battery: { type: Number, default: 100 },
    mintDate: { type: Date, default: Date.now }
});
const NftItem = mongoose.models.NftItem || mongoose.model('NftItem', NftItemSchema);

const ScPixOrderSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    nomeUsuario: String,
    emailUsuario: String,
    valorReais: Number,
    moedasReceber: Number,
    txId: String,
    status: { type: String, default: 'Pendente' },
    data: { type: Date, default: Date.now }
});
const ScPixOrder = mongoose.models.ScPixOrder || mongoose.model('ScPixOrder', ScPixOrderSchema);

const NftPixOrderSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    nomeUsuario: String,
    emailUsuario: String,
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'NftTemplate' },
    nftName: String,
    precoSC: Number,
    valorReais: Number,
    txId: String,
    status: { type: String, default: 'Pendente' },
    data: { type: Date, default: Date.now }
});
const NftPixOrder = mongoose.models.NftPixOrder || mongoose.model('NftPixOrder', NftPixOrderSchema);

// =========================================================================
// --- SCHEMAS: POOL DE LIQUIDEZ OFICIAL CELO / SLC + RANKING & RECOMPENSAS ---
// =========================================================================
const LiquidityPoolSchema = new mongoose.Schema({
    celoAtual: { type: Number, default: 129.74 },
    slcAtual: { type: Number, default: 6938.72 },
    metaCelo: { type: Number, default: 10000 },
    percentualRecompensaMeta: { type: Number, default: 15 }, // 15% de bônus saudável sobre a liquidez apoiada
    bonusTop1: { type: Number, default: 1000 },              // 🥇 1º Lugar do Ranking: +1.000 SC
    bonusTop2: { type: Number, default: 500 },               // 🥈 2º Lugar do Ranking: +500 SC
    bonusTop3: { type: Number, default: 250 },               // 🥉 3º Lugar do Ranking: +250 SC
    metasConcluidas: { type: Number, default: 0 },
    totalRecompensasPagasSC: { type: Number, default: 0 },
    ultimoPagamentoMetaEm: { type: Date, default: null },
    tarifasGanhasBrl: { type: Number, default: 0 },
    estadoPool: { type: String, default: 'Dentro do intervalo' },
    carteiraProjeto: { type: String, default: CARTEIRA_PROJETO_LIQUIDEZ },
    atualizadoEm: { type: Date, default: Date.now }
});
if (mongoose.models.LiquidityPool) delete mongoose.models.LiquidityPool;
const LiquidityPool = mongoose.model('LiquidityPool', LiquidityPoolSchema);

const PoolContributionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    nomeUsuario: String,
    emailUsuario: String,
    metodo: String, // 'Saldo Plataforma (SC)' ou 'MetaMask (CELO On-Chain)'
    qtdCeloAdicionada: Number,
    qtdSlcAdicionada: Number,
    totalScPagoPlataforma: { type: Number, default: 0 },
    txHash: { type: String, default: '' },
    recompensaPaga: { type: Boolean, default: false },
    recompensaRecebidaSC: { type: Number, default: 0 },
    data: { type: Date, default: Date.now }
});
if (mongoose.models.PoolContribution) delete mongoose.models.PoolContribution;
const PoolContribution = mongoose.model('PoolContribution', PoolContributionSchema);

const GameProfileSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true },
    level: { type: Number, default: 1 },
    accumulatedPoints: { type: Number, default: 0 },
    totalPointsEarned: { type: Number, default: 0 },
    totalScWon: { type: Number, default: 0 },
    lives: { type: Number, default: 5 },
    lastLifeReset: { type: Date, default: Date.now },
    lastLevelCompletedAt: { type: Date, default: new Date(0) }
});
const GameProfile = mongoose.models.GameProfile || mongoose.model('GameProfile', GameProfileSchema);

const SystemSettingsSchema = new mongoose.Schema({
    scPorReal: { type: Number, default: 500 },
    nftPrices: {
        Comum: { type: Number, default: 1600 },
        Incomum: { type: Number, default: 3200 },
        Raro: { type: Number, default: 8000 },
        Lendario: { type: Number, default: 16000 }
    }
});
if(mongoose.models.SystemSettings) delete mongoose.models.SystemSettings;
const SysSettings = mongoose.model('SystemSettings', SystemSettingsSchema);

// =========================================================================
// --- COTAÇÃO DO CELO EM TEMPO REAL (COM CACHE INTELIGENTE DE 45 SEGUNDOS) ---
// =========================================================================
let cacheCotacaoCelo = {
    brl: 0.369,
    usd: 0.065,
    ultimaAtualizacao: 0
};

async function obterCotacaoCeloTempoReal() {
    const agora = Date.now();
    if (agora - cacheCotacaoCelo.ultimaAtualizacao < 45000 && cacheCotacaoCelo.brl > 0) {
        return cacheCotacaoCelo;
    }

    try {
        const resCg = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=celo&vs_currencies=brl,usd');
        if (resCg.ok) {
            const dados = await resCg.json();
            if (dados && dados.celo && dados.celo.brl) {
                cacheCotacaoCelo = {
                    brl: parseFloat(dados.celo.brl),
                    usd: parseFloat(dados.celo.usd || (dados.celo.brl / 5.75)),
                    ultimaAtualizacao: agora
                };
                return cacheCotacaoCelo;
            }
        }
    } catch (e) {}

    try {
        const [resBin, resUsd] = await Promise.all([
            fetch('https://api.binance.com/api/v3/ticker/price?symbol=CELOUSDT'),
            fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL')
        ]);
        if (resBin.ok) {
            const dBin = await resBin.json();
            const celoUsd = parseFloat(dBin.price);
            let usdBrl = 5.75;
            if (resUsd.ok) {
                const dUsd = await resUsd.json();
                if (dUsd && dUsd.USDBRL && dUsd.USDBRL.ask) {
                    usdBrl = parseFloat(dUsd.USDBRL.ask);
                }
            }
            if (celoUsd > 0) {
                cacheCotacaoCelo = {
                    brl: parseFloat((celoUsd * usdBrl).toFixed(4)),
                    usd: parseFloat(celoUsd.toFixed(4)),
                    ultimaAtualizacao: agora
                };
                return cacheCotacaoCelo;
            }
        }
    } catch (e) {}

    return cacheCotacaoCelo;
}

async function obterOuCriarPool() {
    let pool = await LiquidityPool.findOne();
    if (!pool) {
        pool = await new LiquidityPool({
            celoAtual: 129.74,
            slcAtual: 6938.72,
            metaCelo: 10000,
            percentualRecompensaMeta: 15,
            bonusTop1: 1000,
            bonusTop2: 500,
            bonusTop3: 250,
            tarifasGanhasBrl: 0,
            estadoPool: 'Dentro do intervalo',
            carteiraProjeto: CARTEIRA_PROJETO_LIQUIDEZ
        }).save();
    } else {
        let precisaSalvar = false;
        if (pool.percentualRecompensaMeta === undefined) { pool.percentualRecompensaMeta = 15; precisaSalvar = true; }
        if (pool.bonusTop1 === undefined) { pool.bonusTop1 = 1000; precisaSalvar = true; }
        if (pool.bonusTop2 === undefined) { pool.bonusTop2 = 500; precisaSalvar = true; }
        if (pool.bonusTop3 === undefined) { pool.bonusTop3 = 250; precisaSalvar = true; }
        if (precisaSalvar) await pool.save();
    }
    return pool;
}

// =========================================================================
// --- PAGAMENTO AUTOMÁTICO DOS APOIADORES ASSIM QUE BATER A META DA POOL ---
// =========================================================================
async function verificarEPagarMetaPoolLiquidez() {
    try {
        const pool = await obterOuCriarPool();
        if (pool.celoAtual < pool.metaCelo) {
            return { metaBatidaAgora: false };
        }

        // Busca todas as contribuições que ainda não receberam a recompensa desta meta
        const contribuicoesPendentes = await PoolContribution.find({ recompensaPaga: { $ne: true } });
        if (!contribuicoesPendentes || contribuicoesPendentes.length === 0) {
            return { metaBatidaAgora: false };
        }

        const admin = await User.findOne({ email: ADMIN_EMAIL });
        if (!admin) return { metaBatidaAgora: false };

        const pctBonus = parseFloat(pool.percentualRecompensaMeta) || 15;
        const bTop1 = parseFloat(pool.bonusTop1) || 1000;
        const bTop2 = parseFloat(pool.bonusTop2) || 500;
        const bTop3 = parseFloat(pool.bonusTop3) || 250;

        // Agrupa todas as contribuições pendentes por apoiador para montar o Ranking final da Meta
        const mapaApoiadores = {};
        for (const c of contribuicoesPendentes) {
            const uid = c.userId ? c.userId.toString() : null;
            if (!uid) continue;

            if (!mapaApoiadores[uid]) {
                mapaApoiadores[uid] = {
                    userId: c.userId,
                    nomeUsuario: c.nomeUsuario || 'Apoiador',
                    totalCelo: 0,
                    totalSlc: 0,
                    baseVolumeSC: 0,
                    idsContribuicoes: []
                };
            }

            const volumeEquivalenteSC = (c.totalScPagoPlataforma && c.totalScPagoPlataforma > 0)
                ? parseFloat(c.totalScPagoPlataforma)
                : parseFloat((c.qtdSlcAdicionada || 0) * 2);

            mapaApoiadores[uid].totalCelo += (parseFloat(c.qtdCeloAdicionada) || 0);
            mapaApoiadores[uid].totalSlc += (parseFloat(c.qtdSlcAdicionada) || 0);
            mapaApoiadores[uid].baseVolumeSC += volumeEquivalenteSC;
            mapaApoiadores[uid].idsContribuicoes.push(c._id);
        }

        const rankingLista = Object.values(mapaApoiadores).sort((a, b) => b.totalCelo - a.totalCelo);
        let totalGeralPagoSC = 0;
        let totalPremiados = 0;

        for (let i = 0; i < rankingLista.length; i++) {
            const ap = rankingLista[i];
            const posicao = i + 1;

            const bonusProporcional = Math.max(10, parseFloat((ap.baseVolumeSC * (pctBonus / 100)).toFixed(2)));
            let bonusPodio = 0;
            if (posicao === 1) bonusPodio = bTop1;
            else if (posicao === 2) bonusPodio = bTop2;
            else if (posicao === 3) bonusPodio = bTop3;

            const recompensaTotalUsuario = parseFloat((bonusProporcional + bonusPodio).toFixed(2));
            const userDoc = await User.findById(ap.userId);

            if (userDoc && recompensaTotalUsuario > 0) {
                if (userDoc.email !== ADMIN_EMAIL) {
                    if (admin.saldo >= recompensaTotalUsuario) {
                        admin.saldo -= recompensaTotalUsuario;
                        userDoc.saldo += recompensaTotalUsuario;
                        totalGeralPagoSC += recompensaTotalUsuario;
                        totalPremiados++;

                        const descPodio = bonusPodio > 0 ? ` + Bônus Top ${posicao}º (${bonusPodio} SC)` : '';
                        await Promise.all([
                            userDoc.save(),
                            new Transaction({
                                userId: userDoc._id,
                                tipo: 'Prêmio Meta Pool CELO/SLC',
                                descricao: `Meta ${pool.metaCelo} CELO batida! (${pctBonus}% Bônus${descPodio})`,
                                valor: recompensaTotalUsuario
                            }).save(),
                            new Transaction({
                                userId: admin._id,
                                tipo: 'Pagamento Prêmio Meta Pool',
                                descricao: `Para ${userDoc.nome} (${posicao}º Lugar no Ranking da Pool)`,
                                valor: -recompensaTotalUsuario
                            }).save()
                        ]);
                    }
                } else {
                    totalPremiados++;
                }

                await PoolContribution.updateMany(
                    { _id: { $in: ap.idsContribuicoes } },
                    { $set: { recompensaPaga: true, recompensaRecebidaSC: recompensaTotalUsuario } }
                );
            }
        }

        if (totalPremiados > 0) {
            pool.metasConcluidas = (pool.metasConcluidas || 0) + 1;
            pool.totalRecompensasPagasSC = parseFloat(((pool.totalRecompensasPagasSC || 0) + totalGeralPagoSC).toFixed(2));
            pool.ultimoPagamentoMetaEm = Date.now();
            await Promise.all([admin.save(), pool.save()]);
        }

        return {
            metaBatidaAgora: totalPremiados > 0,
            totalPagoSC: totalGeralPagoSC,
            totalApoiadoresPremiados: totalPremiados
        };
    } catch (err) {
        console.error("Erro ao processar pagamento automático da Meta da Pool:", err);
        return { metaBatidaAgora: false };
    }
}

async function montarRankingPoolLiquidez(pool) {
    const todasContribuicoes = await PoolContribution.find({}).lean();
    const pctBonus = parseFloat(pool.percentualRecompensaMeta) || 15;
    const bTop1 = parseFloat(pool.bonusTop1) || 1000;
    const bTop2 = parseFloat(pool.bonusTop2) || 500;
    const bTop3 = parseFloat(pool.bonusTop3) || 250;

    const mapa = {};
    for (const c of todasContribuicoes) {
        const uid = c.userId ? c.userId.toString() : (c.emailUsuario || c.nomeUsuario);
        if (!uid) continue;

        if (!mapa[uid]) {
            mapa[uid] = {
                nome: c.nomeUsuario || 'Investidor',
                totalCelo: 0,
                totalSlc: 0,
                baseVolumePendenteSC: 0,
                recompensaJaRecebidaSC: 0
            };
        }

        const volumeEquivalenteSC = (c.totalScPagoPlataforma && c.totalScPagoPlataforma > 0)
            ? parseFloat(c.totalScPagoPlataforma)
            : parseFloat((c.qtdSlcAdicionada || 0) * 2);

        mapa[uid].totalCelo += (parseFloat(c.qtdCeloAdicionada) || 0);
        mapa[uid].totalSlc += (parseFloat(c.qtdSlcAdicionada) || 0);

        if (c.recompensaPaga) {
            mapa[uid].recompensaJaRecebidaSC += (parseFloat(c.recompensaRecebidaSC) || 0);
        } else {
            mapa[uid].baseVolumePendenteSC += volumeEquivalenteSC;
        }
    }

    const ordenado = Object.values(mapa)
        .sort((a, b) => b.totalCelo - a.totalCelo)
        .slice(0, 10);

    return ordenado.map((item, idx) => {
        const posicao = idx + 1;
        let bonusPodio = 0;
        if (posicao === 1) bonusPodio = bTop1;
        else if (posicao === 2) bonusPodio = bTop2;
        else if (posicao === 3) bonusPodio = bTop3;

        const bonusProporcional = item.baseVolumePendenteSC > 0
            ? Math.max(10, parseFloat((item.baseVolumePendenteSC * (pctBonus / 100)).toFixed(2)))
            : 0;

        const recompensaEstimadaMeta = item.baseVolumePendenteSC > 0
            ? parseFloat((bonusProporcional + bonusPodio).toFixed(2))
            : 0;

        return {
            posicao,
            nome: item.nome,
            totalCelo: parseFloat(item.totalCelo.toFixed(4)),
            totalSlc: parseFloat(item.totalSlc.toFixed(2)),
            recompensaEstimadaSC: recompensaEstimadaMeta,
            recompensaJaRecebidaSC: parseFloat(item.recompensaJaRecebidaSC.toFixed(2)),
            jaPago: item.baseVolumePendenteSC === 0 && item.recompensaJaRecebidaSC > 0
        };
    });
}

mongoose.connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true }).then(() => { setupInicial(); }).catch(err => console.error(err));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({ secret: 'solidcoin-efi-secret-2026', resave: false, saveUninitialized: false }));

function checkAuthenticated(req, res, next) {
    if (req.session && req.session.user) return next();
    res.status(401).json({ sucesso: false, mensagem: "Acesso não autorizado." });
}

function isAdmin(req, res, next) {
    if (req.session && req.session.user && req.session.user.email === ADMIN_EMAIL) return next();
    res.status(403).send('Acesso negado.');
}

async function getSCRate() {
    let settings = await SysSettings.findOne();
    if (!settings) settings = await new SysSettings({ scPorReal: 500 }).save(); 
    return settings.scPorReal;
}

function normalizarChavePix(chave, tipo = '') {
    let c = String(chave || '').trim().replace(/^['"]|['"]$/g, '');
    if (c.includes('@')) return c.toLowerCase();
    if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(c)) return c.toLowerCase();
    let nums = c.replace(/\D/g, '');
    if (tipo.toLowerCase().includes('telefone') || tipo.toLowerCase().includes('celular') || c.startsWith('+55')) {
        if (nums.length === 11) return `+55${nums}`;
        if (nums.length === 13 && nums.startsWith('55')) return `+${nums}`;
        return `+55${nums}`;
    }
    return nums;
}

async function calcularLimiteSaque(userId, currentSaldo, userEmail) {
    if (userEmail === ADMIN_EMAIL) return currentSaldo; 
    
    const txs = await Transaction.find({ userId: userId });
    let moedasBloqueadas = 0;
    const agora = Date.now();

    txs.forEach(tx => {
        if (tx.tipo === 'Assinatura Sócio SolidCoin' || tx.tipo === 'Assinatura' || tx.tipo === 'Prêmio SolidCrush Saga') {
            const valorAnalisado = parseFloat(tx.valor);
            if (!isNaN(valorAnalisado) && valorAnalisado > 0) { 
                let dataTx = tx.data || tx.createdAt || tx.date || tx.criadoEm;
                if (!dataTx && tx._id && typeof tx._id.getTimestamp === 'function') dataTx = tx._id.getTimestamp();
                if (!dataTx) dataTx = Date.now();
                
                const timestampTx = new Date(dataTx).getTime();
                const mesesPassados = Math.floor(((agora - timestampTx) / (1000 * 60 * 60 * 24)) / 30);
                
                let percentualLiberado = mesesPassados * 0.25;
                if (percentualLiberado > 1.0) percentualLiberado = 1.0;
                
                const percentualBloqueado = 1.0 - percentualLiberado;
                moedasBloqueadas += (valorAnalisado * percentualBloqueado);
            }
        }
    });

    const limiteDisponivel = currentSaldo - moedasBloqueadas;
    return Math.max(0, limiteDisponivel);
}

// =========================================================================
// --- FUNÇÃO UNIFICADA DE APROVAÇÃO PIX (SÓCIO, COMPRA SC E MINT NFT) ---
// =========================================================================
async function processarAprovacaoPixPorTxId(txid_pago) {
    if (!txid_pago) return false;
    const admin = await User.findOne({ email: ADMIN_EMAIL });
    if (!admin) return false;

    const ordemSocio = await SocioOrder.findOne({ txId: txid_pago, status: 'Pendente' });
    if (ordemSocio) {
        const user = await User.findById(ordemSocio.userId);
        if (user && admin.saldo >= ordemSocio.moedasReceber) {
            if (user.email !== ADMIN_EMAIL) {
                admin.saldo -= ordemSocio.moedasReceber;
                user.saldo += ordemSocio.moedasReceber;
            }
            user.statusSocio = 'Ativo';
            user.planoSocio = ordemSocio.plano;
            user.vencimentoSocio = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            ordemSocio.status = 'Aprovado';

            const transacoesToSave = [
                new Transaction({ userId: user._id, tipo: 'Assinatura Sócio SolidCoin', descricao: `Plano ${ordemSocio.plano} (Pix Efí)`, valor: ordemSocio.moedasReceber }),
                new Transaction({ userId: admin._id, tipo: 'Pagamento Sócio', descricao: `Para ${user.nome}`, valor: -ordemSocio.moedasReceber })
            ];
            const updatesToSave = [user.save(), ordemSocio.save()];

            if (user.indicadoPor) {
                const referrer = await User.findById(user.indicadoPor);
                if (referrer && referrer.email !== ADMIN_EMAIL) {
                    const comissao = ordemSocio.moedasReceber * 0.05;
                    if (admin.saldo >= comissao) {
                        admin.saldo -= comissao;
                        referrer.saldo += comissao;
                        transacoesToSave.push(new Transaction({ userId: referrer._id, tipo: 'Comissão de Indicação (Sócio)', descricao: `5% de ${user.nome}`, valor: comissao }));
                        transacoesToSave.push(new Transaction({ userId: admin._id, tipo: 'Pagamento de Comissão', descricao: `Para ${referrer.nome}`, valor: -comissao }));
                        updatesToSave.push(referrer.save());
                    }
                }
            }
            updatesToSave.push(admin.save());
            for (let tx of transacoesToSave) updatesToSave.push(tx.save());
            await Promise.all(updatesToSave);
            return true;
        }
    }

    const ordemSc = await ScPixOrder.findOne({ txId: txid_pago, status: 'Pendente' });
    if (ordemSc) {
        const user = await User.findById(ordemSc.userId);
        if (user && admin.saldo >= ordemSc.moedasReceber) {
            if (user.email !== ADMIN_EMAIL) {
                admin.saldo -= ordemSc.moedasReceber;
                user.saldo += ordemSc.moedasReceber;
            }
            ordemSc.status = 'Aprovado';

            await Promise.all([
                user.save(),
                admin.save(),
                ordemSc.save(),
                new Transaction({ userId: user._id, tipo: 'Compra SolidCoin (Pix)', descricao: `R$ ${ordemSc.valorReais.toFixed(2)} via Pix Efí`, valor: ordemSc.moedasReceber }).save(),
                new Transaction({ userId: admin._id, tipo: 'Venda SolidCoin (Pix)', descricao: `Para ${user.nome} (R$ ${ordemSc.valorReais.toFixed(2)})`, valor: -ordemSc.moedasReceber }).save()
            ]);
            return true;
        }
    }

    const ordemNft = await NftPixOrder.findOne({ txId: txid_pago, status: 'Pendente' });
    if (ordemNft) {
        const user = await User.findById(ordemNft.userId);
        const template = await NftTemplate.findById(ordemNft.templateId);
        if (!user) return false;

        const jaExiste = template ? await NftItem.findOne({
            $or: [
                { templateId: template._id },
                { 'metadata.name': template.metadata.name }
            ]
        }) : true;

        if (template && template.ativo && !jaExiste) {
            const maxBatteryAttr = template.metadata.attributes.find(a => a.trait_type === "Carga Máxima de Bateria");
            const maxBattery = maxBatteryAttr ? maxBatteryAttr.value : 100;
            const linkJsonBanco = `https://www.solidcoincommunity.com/api/nfts/metadata/${template._id}.json`;
            const metadataComImagem = { ...template.metadata, image: template.imageUrl };

            const newItem = new NftItem({
                templateId: template._id,
                ownerId: user._id,
                imageUrl: template.imageUrl,
                tokenUri: linkJsonBanco,
                metadata: metadataComImagem,
                mintPrice: ordemNft.precoSC,
                battery: maxBattery
            });

            ordemNft.status = 'Aprovado';

            await Promise.all([
                NftTemplate.updateMany({ $or: [{ _id: template._id }, { 'metadata.name': template.metadata.name }] }, { $set: { ativo: false } }),
                newItem.save(),
                ordemNft.save(),
                new Transaction({ userId: user._id, tipo: 'Mint NFT (Pix Efí)', descricao: `${template.metadata.name} (Pago R$ ${ordemNft.valorReais.toFixed(2)})`, valor: 0 }).save()
            ]);
            return true;
        } else {
            if (admin.saldo >= ordemNft.precoSC && user.email !== ADMIN_EMAIL) {
                admin.saldo -= ordemNft.precoSC;
                user.saldo += ordemNft.precoSC;
            }
            ordemNft.status = 'Aprovado';
            await Promise.all([
                user.save(),
                admin.save(),
                ordemNft.save(),
                new Transaction({ userId: user._id, tipo: 'Crédito Pix (NFT já mintado)', descricao: `Conversão automática de ${ordemNft.nftName}`, valor: ordemNft.precoSC }).save()
            ]);
            return true;
        }
    }

    return false;
}

app.get('/', (req, res) => { res.sendFile(path.join(__dirname, 'public', 'index.html')); });

// =========================================================================
// --- ROTA PÚBLICA QUE ENTREGA O JSON + IMAGEM DO BANCO PARA A BLOCKCHAIN ---
// =========================================================================
app.get('/api/nfts/metadata/:id', async (req, res) => {
    try {
        const cleanId = String(req.params.id || '').replace(/\.json$/i, '').trim();
        let doc = await NftTemplate.findById(cleanId).lean();
        if (!doc) {
            doc = await NftItem.findById(cleanId).lean();
        }
        if (!doc || !doc.metadata) {
            return res.status(404).json({ error: "Metadata do NFT não encontrado no banco de dados." });
        }

        const metadataJson = JSON.parse(JSON.stringify(doc.metadata));

        let img = '';
        if (doc.imageUrl && (doc.imageUrl.startsWith('http://') || doc.imageUrl.startsWith('https://') || doc.imageUrl.startsWith('ipfs://'))) {
            img = doc.imageUrl.trim();
        } else if (metadataJson.image && (metadataJson.image.startsWith('http://') || metadataJson.image.startsWith('https://') || metadataJson.image.startsWith('ipfs://'))) {
            img = metadataJson.image.trim();
        } else {
            img = (doc.imageUrl || metadataJson.image || '').trim();
        }

        if (img.startsWith('ipfs://')) {
            img = img.replace('ipfs://', 'https://ipfs.io/ipfs/');
        }

        metadataJson.image = img;

        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Content-Type', 'application/json');
        return res.json(metadataJson);
    } catch (e) {
        return res.status(500).json({ error: "Erro ao ler JSON do NFT no banco de dados." });
    }
});

// =========================================================================
// --- ROTAS DA POOL DE LIQUIDEZ OFICIAL CELO / SLC + RANKING & RECOMPENSA ---
// =========================================================================

app.get('/api/pool/status', checkAuthenticated, async (req, res) => {
    try {
        const [pool, cotacaoCelo, scRate] = await Promise.all([
            obterOuCriarPool(),
            obterCotacaoCeloTempoReal(),
            getSCRate()
        ]);

        const ranking = await montarRankingPoolLiquidez(pool);

        const slcPorCelo = parseFloat((cotacaoCelo.brl * scRate).toFixed(4));
        const valorCeloPoolBrl = pool.celoAtual * cotacaoCelo.brl;
        const valorSlcPoolBrl = pool.slcAtual / scRate;
        const posicaoTotalBrl = valorCeloPoolBrl + valorSlcPoolBrl;

        const pctCeloComposicao = posicaoTotalBrl > 0 ? ((valorCeloPoolBrl / posicaoTotalBrl) * 100) : 50;
        const pctSlcComposicao = posicaoTotalBrl > 0 ? (100 - pctCeloComposicao) : 50;

        const faltaCelo = Math.max(0, pool.metaCelo - pool.celoAtual);
        const progressoMetaPct = pool.metaCelo > 0 ? Math.min(100, (pool.celoAtual / pool.metaCelo) * 100) : 0;

        res.json({
            sucesso: true,
            pool: {
                celoAtual: pool.celoAtual,
                slcAtual: pool.slcAtual,
                metaCelo: pool.metaCelo,
                faltaCelo: faltaCelo,
                progressoMetaPct: progressoMetaPct,
                posicaoTotalBrl: posicaoTotalBrl,
                pctCeloComposicao: pctCeloComposicao,
                pctSlcComposicao: pctSlcComposicao,
                percentualRecompensaMeta: pool.percentualRecompensaMeta || 15,
                bonusTop1: pool.bonusTop1 || 1000,
                bonusTop2: pool.bonusTop2 || 500,
                bonusTop3: pool.bonusTop3 || 250,
                metasConcluidas: pool.metasConcluidas || 0,
                totalRecompensasPagasSC: pool.totalRecompensasPagasSC || 0,
                tarifasGanhasBrl: pool.tarifasGanhasBrl || 0,
                estadoPool: pool.estadoPool || 'Dentro do intervalo',
                carteiraProjeto: pool.carteiraProjeto || CARTEIRA_PROJETO_LIQUIDEZ,
                celoPrecoBrl: cotacaoCelo.brl,
                celoPrecoUsd: cotacaoCelo.usd,
                slcPorCelo: slcPorCelo,
                scRate: scRate
            },
            ranking
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao carregar dados da Pool de Liquidez." });
    }
});

// Opção 1: Usuário adiciona liquidez na Pool pagando o valor total em SolidCoins pela plataforma (Celo + SLC)
app.post('/api/pool/contribuir-saldo', checkAuthenticated, async (req, res) => {
    try {
        const qtdCelo = parseFloat(req.body.quantidadeCelo);
        if (isNaN(qtdCelo) || qtdCelo <= 0) {
            return res.status(400).json({ sucesso: false, mensagem: "Digite uma quantidade válida de CELO para adicionar à Pool." });
        }

        const [pool, cotacaoCelo, scRate, user, admin] = await Promise.all([
            obterOuCriarPool(),
            obterCotacaoCeloTempoReal(),
            getSCRate(),
            User.findById(req.session.user.id),
            User.findOne({ email: ADMIN_EMAIL })
        ]);

        const slcPorCelo = cotacaoCelo.brl * scRate;
        const custoCeloEmSC = parseFloat((qtdCelo * slcPorCelo).toFixed(2));
        const parteSlcPool = parseFloat((qtdCelo * slcPorCelo).toFixed(2));
        const custoTotalSC = parseFloat((custoCeloEmSC + parteSlcPool).toFixed(2));

        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (custoTotalSC > limiteDisponivel) {
            return res.status(400).json({
                sucesso: false,
                mensagem: `Saldo livre insuficiente! Para adicionar ${qtdCelo} CELO + ${parteSlcPool.toFixed(2)} SLC na Pool, são necessários ${custoTotalSC.toFixed(2)} SC livres (Disponível: ${limiteDisponivel.toFixed(2)} SC).`
            });
        }

        user.saldo -= custoTotalSC;
        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += custoTotalSC;
        }

        pool.celoAtual = parseFloat((pool.celoAtual + qtdCelo).toFixed(4));
        pool.slcAtual = parseFloat((pool.slcAtual + parteSlcPool).toFixed(2));
        pool.atualizadoEm = Date.now();

        const novaContribuicao = new PoolContribution({
            userId: user._id,
            nomeUsuario: user.nome,
            emailUsuario: user.email,
            metodo: 'Saldo Plataforma (SC)',
            qtdCeloAdicionada: qtdCelo,
            qtdSlcAdicionada: parteSlcPool,
            totalScPagoPlataforma: custoTotalSC,
            txHash: 'Saldo Interno',
            recompensaPaga: false
        });

        const promessas = [
            user.save(),
            pool.save(),
            novaContribuicao.save(),
            new Transaction({
                userId: user._id,
                tipo: 'Liquidez Pool CELO/SLC',
                descricao: `Adicionou +${qtdCelo} CELO e +${parteSlcPool.toFixed(2)} SLC na Pool`,
                valor: -custoTotalSC
            }).save()
        ];

        if (admin && user.email !== ADMIN_EMAIL) {
            promessas.push(admin.save());
            promessas.push(new Transaction({
                userId: admin._id,
                tipo: 'Apoio Liquidez Pool (Recebido)',
                descricao: `De ${user.nome} (+${qtdCelo} CELO / +${parteSlcPool.toFixed(2)} SLC)`,
                valor: custoTotalSC
            }).save());
        }

        await Promise.all(promessas);

        // Verifica imediatamente se essa contribuição fez a Pool bater a Meta para pagar todos os apoiadores automaticamente!
        const resultadoMeta = await verificarEPagarMetaPoolLiquidez();
        const userAtualizado = await User.findById(user._id);

        let msgSucesso = `🎉 Muito obrigado por fortalecer a Pool da SolidCoin! Você adicionou +${qtdCelo} CELO e +${parteSlcPool.toFixed(2)} SLC (Total: ${custoTotalSC.toFixed(2)} SC) e subiu no Ranking!`;
        if (resultadoMeta.metaBatidaAgora) {
            msgSucesso += `\n\n🏆 META ATINGIDA! O sistema acabou de pagar automaticamente ${resultadoMeta.totalPagoSC.toFixed(2)} SC em recompensas para todos os ${resultadoMeta.totalApoiadoresPremiados} apoiadores da Pool!`;
        }

        res.json({
            sucesso: true,
            mensagem: msgSucesso,
            novoSaldo: userAtualizado ? userAtualizado.saldo : user.saldo
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao processar contribuição para a Pool." });
    }
});

// Opção 2: Usuário transfere CELO diretamente via MetaMask para a carteira do projeto (0x414589C91d29AAe97402885Ce9D8977eF0b9F67B)
app.post('/api/pool/contribuir-metamask', checkAuthenticated, async (req, res) => {
    try {
        const { quantidadeCelo, txHash } = req.body;
        const qtdCelo = parseFloat(quantidadeCelo);

        if (isNaN(qtdCelo) || qtdCelo <= 0 || !txHash) {
            return res.status(400).json({ sucesso: false, mensagem: "Dados da transação MetaMask inválidos." });
        }

        const [pool, cotacaoCelo, scRate, user] = await Promise.all([
            obterOuCriarPool(),
            obterCotacaoCeloTempoReal(),
            getSCRate(),
            User.findById(req.session.user.id)
        ]);

        const slcEquivalente = parseFloat((qtdCelo * cotacaoCelo.brl * scRate).toFixed(2));

        pool.celoAtual = parseFloat((pool.celoAtual + qtdCelo).toFixed(4));
        pool.slcAtual = parseFloat((pool.slcAtual + slcEquivalente).toFixed(2));
        pool.atualizadoEm = Date.now();

        const novaContribuicao = new PoolContribution({
            userId: user._id,
            nomeUsuario: user.nome,
            emailUsuario: user.email,
            metodo: 'MetaMask (CELO On-Chain)',
            qtdCeloAdicionada: qtdCelo,
            qtdSlcAdicionada: slcEquivalente,
            totalScPagoPlataforma: slcEquivalente * 2,
            txHash: txHash,
            recompensaPaga: false
        });

        await Promise.all([
            pool.save(),
            novaContribuicao.save(),
            new Transaction({
                userId: user._id,
                tipo: 'Liquidez Pool (MetaMask CELO)',
                descricao: `Enviou +${qtdCelo} CELO para a Pool (Hash: ${txHash.slice(0, 10)}...)`,
                valor: 0
            }).save()
        ]);

        // Verifica imediatamente se essa contribuição via MetaMask fez a Pool bater a Meta!
        const resultadoMeta = await verificarEPagarMetaPoolLiquidez();

        let msgSucesso = `🎉 Transação confirmada! Seus +${qtdCelo} CELO foram somados à Pool de Liquidez Oficial e você entrou no Ranking de Apoiadores!`;
        if (resultadoMeta.metaBatidaAgora) {
            msgSucesso += `\n\n🏆 META ATINGIDA! O sistema acabou de pagar automaticamente ${resultadoMeta.totalPagoSC.toFixed(2)} SC em recompensas para todos os ${resultadoMeta.totalApoiadoresPremiados} apoiadores da Pool!`;
        }

        res.json({
            sucesso: true,
            mensagem: msgSucesso
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao registrar contribuição via MetaMask." });
    }
});

// Rotas do Painel ADM para o CEO gerenciar a Pool, os Bônus de Recompensa e atualizar o Objetivo
app.get('/api/admin/pool-detalhes', isAdmin, async (req, res) => {
    try {
        const [pool, contribuicoes, cotacaoCelo] = await Promise.all([
            obterOuCriarPool(),
            PoolContribution.find({}).sort({ data: -1 }).limit(50),
            obterCotacaoCeloTempoReal()
        ]);
        const ranking = await montarRankingPoolLiquidez(pool);
        res.json({ sucesso: true, pool, contribuicoes, cotacaoCelo, ranking });
    } catch (e) {
        res.status(500).json({ sucesso: false });
    }
});

app.post('/api/admin/pool-atualizar', isAdmin, async (req, res) => {
    try {
        const { modo, celo, slc, metaCelo, estadoPool, tarifasGanhasBrl, percentualRecompensaMeta, bonusTop1, bonusTop2, bonusTop3 } = req.body;
        const pool = await obterOuCriarPool();

        if (modo === 'somar') {
            const addCelo = parseFloat(celo) || 0;
            const addSlc = parseFloat(slc) || 0;
            pool.celoAtual = parseFloat((pool.celoAtual + addCelo).toFixed(4));
            pool.slcAtual = parseFloat((pool.slcAtual + addSlc).toFixed(2));
        } else if (modo === 'definir') {
            if (celo !== undefined && celo !== '') pool.celoAtual = parseFloat(celo);
            if (slc !== undefined && slc !== '') pool.slcAtual = parseFloat(slc);
        }

        if (metaCelo !== undefined && metaCelo !== '' && parseFloat(metaCelo) > 0) {
            pool.metaCelo = parseFloat(metaCelo);
        }
        if (percentualRecompensaMeta !== undefined && percentualRecompensaMeta !== '' && parseFloat(percentualRecompensaMeta) >= 0) {
            pool.percentualRecompensaMeta = parseFloat(percentualRecompensaMeta);
        }
        if (bonusTop1 !== undefined && bonusTop1 !== '') pool.bonusTop1 = parseFloat(bonusTop1) || 0;
        if (bonusTop2 !== undefined && bonusTop2 !== '') pool.bonusTop2 = parseFloat(bonusTop2) || 0;
        if (bonusTop3 !== undefined && bonusTop3 !== '') pool.bonusTop3 = parseFloat(bonusTop3) || 0;

        if (estadoPool) {
            pool.estadoPool = estadoPool.trim();
        }
        if (tarifasGanhasBrl !== undefined && tarifasGanhasBrl !== '') {
            pool.tarifasGanhasBrl = parseFloat(tarifasGanhasBrl) || 0;
        }

        pool.atualizadoEm = Date.now();
        await pool.save();

        // Caso o CEO tenha somado liquidez e atingido a meta, dispara o pagamento automático dos apoiadores!
        const resultadoMeta = await verificarEPagarMetaPoolLiquidez();

        let msgRetorno = "✅ Dados, recompensas e objetivos da Pool de Liquidez CELO / SLC atualizados com sucesso!";
        if (resultadoMeta.metaBatidaAgora) {
            msgRetorno += `\n\n🏆 META BATIDA! Foram pagos automaticamente ${resultadoMeta.totalPagoSC.toFixed(2)} SC do saldo do CEO para ${resultadoMeta.totalApoiadoresPremiados} apoiador(es)!`;
        }

        res.json({
            sucesso: true,
            mensagem: msgRetorno,
            pool
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao atualizar a Pool de Liquidez." });
    }
});

app.post('/cadastrar', async (req, res) => {
    const { nome, email, senha, codigoIndicacao } = req.body;
    try {
        if (await User.findOne({ email })) return res.status(409).send("Email já cadastrado.");
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        let referrer = null;
        if (codigoIndicacao) referrer = await User.findOne({ codigoIndicacao: codigoIndicacao.toUpperCase() });

        const senhaHash = await bcrypt.hash(senha, 10);
        let novoCodigoUnico; let isCodeUnique = false;
        while (!isCodeUnique) {
            novoCodigoUnico = crypto.randomBytes(3).toString('hex').toUpperCase();
            if (!(await User.findOne({ codigoIndicacao: novoCodigoUnico }))) isCodeUnique = true;
        }

        let saldoInicial = 0; let indicadoPorId = null;
        if (referrer && admin) {
            const isCeoReferrer = referrer.email === ADMIN_EMAIL;
            const custoAdmin = isCeoReferrer ? 250 : 500;

            if (admin.saldo >= custoAdmin) {
                saldoInicial = 250;
                indicadoPorId = referrer._id;
                admin.saldo -= custoAdmin;

                if (isCeoReferrer) {
                    await Promise.all([
                        admin.save(),
                        new Transaction({ userId: admin._id, tipo: 'Pagamento Indicação', descricao: `Bônus Boas-Vindas para ${nome}`, valor: -250 }).save()
                    ]);
                } else {
                    referrer.saldo += 250;
                    await Promise.all([
                        referrer.save(),
                        admin.save(),
                        new Transaction({ userId: referrer._id, tipo: 'Bônus de Indicação', descricao: `Convite ${nome}`, valor: 250 }).save(),
                        new Transaction({ userId: admin._id, tipo: 'Pagamento Indicação', descricao: `Bônus ${referrer.nome} e ${nome}`, valor: -500 }).save()
                    ]);
                }
            }
        }

        const novoUsuario = new User({ nome, email, senha: senhaHash, saldo: saldoInicial, codigoIndicacao: novoCodigoUnico, indicadoPor: indicadoPorId });
        await novoUsuario.save();

        if (saldoInicial > 0) await new Transaction({ userId: novoUsuario._id, tipo: 'Bônus de Boas-Vindas', descricao: `Código ${referrer.nome}`, valor: 250 }).save();
        res.redirect('/index.html?cadastro=sucesso');
    } catch (error) { res.status(500).send("Erro."); }
});

app.post('/login', async (req, res) => {
    const { email, senha } = req.body;
    try {
        const user = await User.findOne({ email });
        if (!user || !(await bcrypt.compare(senha, user.senha))) return res.status(401).send("Inválido."); 
        req.session.user = { id: user._id, nome: user.nome, email: user.email };
        res.redirect('/dashboard.html');
    } catch (error) { res.status(500).send("Erro."); }
});

app.post('/logout', checkAuthenticated, (req, res) => {
    req.session.destroy(err => { res.clearCookie('connect.sid'); res.json({ sucesso: true }); });
});

app.post('/api/auth/google', async (req, res) => {
    if (!googleClient) return res.status(500).json({ sucesso: false, mensagem: "Google Login não configurado." });
    
    const { credential, codigoIndicacao } = req.body;
    if (!credential) return res.status(400).json({ sucesso: false, mensagem: "Token inválido." });

    try {
        const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
        const payload = ticket.getPayload();
        let user = await User.findOne({ email: payload.email });
        
        if (!user) {
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            let referrer = null;
            if (codigoIndicacao) referrer = await User.findOne({ codigoIndicacao: codigoIndicacao.toUpperCase() });

            const senhaHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
            
            let novoCodigoUnico; let isCodeUnique = false;
            while (!isCodeUnique) {
                novoCodigoUnico = crypto.randomBytes(3).toString('hex').toUpperCase();
                if (!(await User.findOne({ codigoIndicacao: novoCodigoUnico }))) isCodeUnique = true;
            }

            let saldoInicial = 0; let indicadoPorId = null;
            if (referrer && admin) {
                const isCeoReferrer = referrer.email === ADMIN_EMAIL;
                const custoAdmin = isCeoReferrer ? 250 : 500;

                if (admin.saldo >= custoAdmin) {
                    saldoInicial = 250;
                    indicadoPorId = referrer._id;
                    admin.saldo -= custoAdmin;

                    if (isCeoReferrer) {
                        await Promise.all([
                            admin.save(),
                            new Transaction({ userId: admin._id, tipo: 'Pagamento Indicação', descricao: `Bônus Boas-Vindas (Google) para ${payload.name}`, valor: -250 }).save()
                        ]);
                    } else {
                        referrer.saldo += 250;
                        await Promise.all([
                            referrer.save(),
                            admin.save(),
                            new Transaction({ userId: referrer._id, tipo: 'Bônus de Indicação', descricao: `Google (${payload.name})`, valor: 250 }).save(),
                            new Transaction({ userId: admin._id, tipo: 'Pagamento Indicação', descricao: `Bônus ${referrer.nome} e ${payload.name}`, valor: -500 }).save()
                        ]);
                    }
                }
            }
            user = new User({ nome: payload.name, email: payload.email, senha: senhaHash, saldo: saldoInicial, codigoIndicacao: novoCodigoUnico, indicadoPor: indicadoPorId });
            await user.save();
            if (saldoInicial > 0) { await new Transaction({ userId: user._id, tipo: 'Bônus de Boas-Vindas', descricao: `Google`, valor: 250 }).save(); }
        }
        
        req.session.user = { id: user._id, nome: user.nome, email: user.email };
        res.json({ sucesso: true, redirecionar: '/dashboard.html' });
    } catch (error) { res.status(401).json({ sucesso: false, mensagem: "Erro Auth." }); }
});

app.use('/api/investimentos', checkAuthenticated, investimentosRoutes);

app.get('/api/dados-dashboard', checkAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.session.user.id);
        const produtos = await Product.find({});
        const settings = await SysSettings.findOne() || new SysSettings();
        const scRate = settings.scPorReal;

        if (!user.codigoIndicacao) { user.codigoIndicacao = crypto.randomBytes(3).toString('hex').toUpperCase(); await user.save(); }
        if (user.statusSocio === 'Ativo' && user.vencimentoSocio && new Date() > new Date(user.vencimentoSocio)) { user.statusSocio = 'Inadimplente'; await user.save(); }

        const diasPassados = (Date.now() - new Date(user.lastYieldApplied)) / (1000 * 60 * 60 * 24);
        if(user.saldo >= WHALE_THRESHOLD && diasPassados >= 1 && user.email !== ADMIN_EMAIL) {
            const diasInteiros = Math.floor(diasPassados);
            const rendimentoGanho = diasInteiros * WHALE_YIELD_PER_DAY;
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            if (admin && admin.saldo >= rendimentoGanho) {
                admin.saldo -= rendimentoGanho; user.saldo += rendimentoGanho; user.lastYieldApplied = Date.now();
                await Promise.all([
                    user.save(), 
                    admin.save(), 
                    new Transaction({ userId: user._id, tipo: 'Rendimento Automático', descricao: `Rendimento de ${diasInteiros} dia(s)`, valor: rendimentoGanho }).save(),
                    new Transaction({ userId: admin._id, tipo: 'Pagamento Rendimento Automático', descricao: `Para ${user.nome} (${diasInteiros} dia(s))`, valor: -rendimentoGanho }).save()
                ]);
            }
        }

        let equippedNftData = null;
        const equippedNft = await NftItem.findOne({ ownerId: user._id, isEquipped: true });
        
        if (equippedNft) {
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            const farmTrait = equippedNft.metadata.attributes.find(a => a.trait_type === "Farm (SolidCoin/Dia)");
            const rechargeTrait = equippedNft.metadata.attributes.find(a => a.trait_type === "Taxa de Recarga");
            
            if (farmTrait && admin) {
                const scPorDia = parseFloat(farmTrait.value);
                const descBateriaPorDia = rechargeTrait ? parseFloat(rechargeTrait.value) : 10;
                
                const diasPassadosNft = (Date.now() - new Date(equippedNft.lastFarmDate)) / (1000 * 60 * 60 * 24);
                const diasInteirosNft = Math.floor(diasPassadosNft);

                if (diasInteirosNft >= 1 && equippedNft.battery > 0) {
                    const maxDiasPossiveis = Math.floor(equippedNft.battery / descBateriaPorDia);
                    const diasReais = Math.min(diasInteirosNft, maxDiasPossiveis);

                    if (diasReais > 0) {
                        const ganhoNft = diasReais * scPorDia;
                        if (user.email !== ADMIN_EMAIL) {
                            if (admin.saldo >= ganhoNft) {
                                admin.saldo -= ganhoNft;
                                user.saldo += ganhoNft;
                                equippedNft.battery -= (diasReais * descBateriaPorDia);
                                if (equippedNft.battery < 0) equippedNft.battery = 0;
                                equippedNft.lastFarmDate = Date.now();

                                await Promise.all([
                                    user.save(), 
                                    admin.save(), 
                                    equippedNft.save(),
                                    new Transaction({ userId: user._id, tipo: 'Farm NFT (Diário)', descricao: `${equippedNft.metadata.name}`, valor: ganhoNft }).save(),
                                    new Transaction({ userId: admin._id, tipo: 'Pagamento Farm NFT', descricao: `${equippedNft.metadata.name} (Para ${user.nome})`, valor: -ganhoNft }).save()
                                ]);
                            }
                        } else {
                            equippedNft.battery -= (diasReais * descBateriaPorDia);
                            if (equippedNft.battery < 0) equippedNft.battery = 0;
                            equippedNft.lastFarmDate = Date.now();
                            await equippedNft.save();
                        }
                    }
                }
            }
            const rarityAttr = equippedNft.metadata.attributes.find(a => a.trait_type === "Classificação" || a.trait_type === "Rarity");
            equippedNftData = { 
                id: equippedNft._id, imageUrl: equippedNft.imageUrl, name: equippedNft.metadata.name, 
                battery: equippedNft.battery, rarity: rarityAttr ? rarityAttr.value : "Comum" 
            };
        }

        const imagensConfig = await ImagemConfig.find({});
        let planosDinamicos = JSON.parse(JSON.stringify(PLANOS_SOCIO));
        
        imagensConfig.forEach(img => {
            if (img.chave.startsWith('plano_') && img.url) {
                const planoNome = img.chave.replace('plano_', '');
                if (planosDinamicos[planoNome]) planosDinamicos[planoNome].imagemUrl = img.url;
            }
        });

        res.json({
            sucesso: true, scRate: scRate,
            planosImagens: planosDinamicos, 
            usuario: { 
                nome: user.nome, saldo: user.saldo, stakedAmount: user.stakedAmount, canUnstakeAt: user.canUnstakeAt, 
                solanaWallet: user.solanaWallet, tronWallet: user.tronWallet, minipayWallet: user.minipayWallet,
                isAdmin: user.email === ADMIN_EMAIL, statusSocio: user.statusSocio, planoSocio: user.planoSocio, 
                vencimentoSocio: user.vencimentoSocio, codigoIndicacao: user.codigoIndicacao, 
                limiteDeSaque: await calcularLimiteSaque(user._id, user.saldo, user.email), nfcToken: user.nfcToken || '',
                jaUsouCodigo: !!user.indicadoPor,
                equippedNft: equippedNftData
            },
            marketplace: produtos.map(p => ({ id: p._id, nome: p.nome, preco: p.preco, imagemUrl: p.imagemUrl, categoria: p.categoria || 'Cédulas' }))
        });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

// =========================================================================
// --- ROTAS PIX EFÍ: COMPRA DE SOLIDCOIN (MÍN R$ 1) E VERIFICAÇÃO ---
// =========================================================================

app.post('/api/comprar-sc/pix', checkAuthenticated, async (req, res) => {
    try {
        const valorNum = parseFloat(req.body.valorReais);
        if (isNaN(valorNum) || valorNum < 1) {
            return res.status(400).json({ sucesso: false, mensagem: "O valor mínimo para compra via Pix é R$ 1,00." });
        }

        const scRate = await getSCRate();
        const moedasReceber = parseFloat((valorNum * scRate).toFixed(2));
        const user = await User.findById(req.session.user.id);

        const bodyCob = {
            calendario: { expiracao: 3600 },
            valor: { original: valorNum.toFixed(2) },
            chave: process.env.EFI_PIX_KEY,
            solicitacaoPagador: `Compra de ${moedasReceber} SolidCoins - SolidCoin`
        };

        const cobResponse = await efipayPF.pixCreateImmediateCharge({}, bodyCob);
        const qrCodeResponse = await efipayPF.pixGenerateQRCode({ id: cobResponse.loc.id });

        await new ScPixOrder({
            userId: user._id,
            nomeUsuario: user.nome,
            emailUsuario: user.email,
            valorReais: valorNum,
            moedasReceber: moedasReceber,
            txId: cobResponse.txid,
            status: 'Pendente'
        }).save();

        res.json({
            sucesso: true,
            mensagem: "QR Code Pix gerado com sucesso!",
            pixCopiaECola: qrCodeResponse.qrcode,
            imagemQrcode: qrCodeResponse.imagemQrcode,
            txid: cobResponse.txid,
            valorReais: valorNum,
            moedasReceber: moedasReceber
        });
    } catch (error) {
        console.error("Erro ao gerar Pix Compra SC:", error);
        res.status(500).json({ sucesso: false, mensagem: "Erro ao gerar cobrança Pix na Efí." });
    }
});

app.get('/api/pix/verificar-txid/:txid', checkAuthenticated, async (req, res) => {
    try {
        const txid = req.params.txid;
        if (!txid) return res.status(400).json({ sucesso: false, pago: false });

        const socio = await SocioOrder.findOne({ txId: txid });
        const scOrder = await ScPixOrder.findOne({ txId: txid });
        const nftOrder = await NftPixOrder.findOne({ txId: txid });

        if ((socio && socio.status === 'Aprovado') || (scOrder && scOrder.status === 'Aprovado') || (nftOrder && nftOrder.status === 'Aprovado')) {
            return res.json({ sucesso: true, pago: true, mensagem: "✅ Pagamento Pix confirmado e liberado com sucesso!" });
        }

        if ((socio && socio.status === 'Rejeitado') || (scOrder && scOrder.status === 'Rejeitado') || (nftOrder && nftOrder.status === 'Rejeitado')) {
            return res.json({ sucesso: false, pago: false, rejeitado: true, mensagem: "❌ Este pedido Pix foi cancelado pela administração." });
        }

        try {
            const cob = await efipayPF.pixDetailCharge({ txid: txid });
            if (cob && cob.status === 'CONCLUIDA') {
                const aprovadoAgora = await processarAprovacaoPixPorTxId(txid);
                if (aprovadoAgora) {
                    return res.json({ sucesso: true, pago: true, mensagem: "✅ Pagamento Pix confirmado e liberado com sucesso!" });
                }
            }
        } catch (errEfi) {}

        res.json({ sucesso: true, pago: false, mensagem: "Aguardando confirmação do pagamento pelo banco..." });
    } catch (e) {
        res.status(500).json({ sucesso: false, pago: false });
    }
});

// =========================================================================
// --- ROTAS DO JOGO SOLIDCRUSH SAGA (VIDA DEVOLVIDA NA VITÓRIA + RANKING) ---
// =========================================================================

async function obterPerfilJogo(userId) {
    let profile = await GameProfile.findOne({ userId });
    if (!profile) {
        profile = await new GameProfile({ userId, level: 1, accumulatedPoints: 0, lives: GAME_MAX_LIVES }).save();
    } else {
        const horasPassadas = (Date.now() - new Date(profile.lastLifeReset).getTime()) / (1000 * 60 * 60);
        if (horasPassadas >= 24 && profile.lives < GAME_MAX_LIVES) {
            profile.lives = GAME_MAX_LIVES;
            profile.lastLifeReset = Date.now();
            await profile.save();
        }
    }
    return profile;
}

app.get('/api/game/status', checkAuthenticated, async (req, res) => {
    try {
        const profile = await obterPerfilJogo(req.session.user.id);
        res.json({
            sucesso: true,
            level: profile.level,
            accumulatedPoints: profile.accumulatedPoints,
            totalPointsEarned: profile.totalPointsEarned,
            totalScWon: profile.totalScWon,
            lives: profile.lives,
            maxLives: GAME_MAX_LIVES,
            pointsTarget: GAME_POINTS_TARGET,
            scReward: GAME_SC_REWARD,
            refillCost: GAME_REFILL_COST_SC,
            boosterCost: GAME_BOOSTER_MOVES_COST
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao carregar dados do SolidCrush." });
    }
});

app.get('/api/game/ranking', checkAuthenticated, async (req, res) => {
    try {
        const topProfiles = await GameProfile.find({})
            .sort({ level: -1, totalPointsEarned: -1 })
            .limit(10)
            .populate('userId', 'nome')
            .lean();

        const ranking = topProfiles
            .filter(p => p.userId)
            .map((p, idx) => ({
                posicao: idx + 1,
                nome: p.userId.nome || 'Investidor',
                level: p.level || 1,
                totalPointsEarned: p.totalPointsEarned || 0,
                totalScWon: p.totalScWon || 0
            }));

        res.json({ sucesso: true, ranking });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao carregar ranking." });
    }
});

app.post('/api/game/iniciar-nivel', checkAuthenticated, async (req, res) => {
    try {
        const profile = await obterPerfilJogo(req.session.user.id);
        if (profile.lives <= 0) {
            return res.status(400).json({
                sucesso: false,
                mensagem: `Suas vidas acabaram! Aguarde a renovação gratuita de 24h ou recarregue 5 vidas por ${GAME_REFILL_COST_SC} SC.`
            });
        }
        profile.lives -= 1;
        await profile.save();
        res.json({ sucesso: true, lives: profile.lives, level: profile.level });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao iniciar nível." });
    }
});

app.post('/api/game/finalizar-nivel', checkAuthenticated, async (req, res) => {
    try {
        const { pontosObtidos, venceu } = req.body;
        const profile = await obterPerfilJogo(req.session.user.id);

        if (!venceu) {
            return res.json({
                sucesso: true,
                mensagem: "Fim dos movimentos! Você perdeu 1 vida. Tente novamente!",
                level: profile.level,
                accumulatedPoints: profile.accumulatedPoints,
                lives: profile.lives
            });
        }

        const segundosDesdeUltima = (Date.now() - new Date(profile.lastLevelCompletedAt).getTime()) / 1000;
        if (segundosDesdeUltima < 12) {
            return res.status(400).json({ sucesso: false, mensagem: "Aguarde alguns segundos! Partida finalizada rápido demais." });
        }

        if (profile.lives < GAME_MAX_LIVES) {
            profile.lives += 1;
        }

        const tetoMaximoFase = 12000 + (profile.level * 35);
        let pontosValidos = Math.max(100, Math.min(parseInt(pontosObtidos) || 0, tetoMaximoFase));

        profile.accumulatedPoints += pontosValidos;
        profile.totalPointsEarned += pontosValidos;
        profile.lastLevelCompletedAt = Date.now();

        if (profile.level < GAME_MAX_LEVEL) {
            profile.level += 1;
        }

        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        let scGanhosAgora = 0;

        while (profile.accumulatedPoints >= GAME_POINTS_TARGET) {
            if (admin && admin.saldo >= GAME_SC_REWARD && user.email !== ADMIN_EMAIL) {
                profile.accumulatedPoints -= GAME_POINTS_TARGET;
                profile.totalScWon += GAME_SC_REWARD;
                user.saldo += GAME_SC_REWARD;
                admin.saldo -= GAME_SC_REWARD;
                scGanhosAgora += GAME_SC_REWARD;

                await Promise.all([
                    new Transaction({ userId: user._id, tipo: 'Prêmio SolidCrush Saga', descricao: `Meta de 1.000.000 pts atingida!`, valor: GAME_SC_REWARD }).save(),
                    new Transaction({ userId: admin._id, tipo: 'Pagamento Prêmio SolidCrush', descricao: `Para ${user.nome} (1.000.000 pts)`, valor: -GAME_SC_REWARD }).save()
                ]);
            } else if (user.email === ADMIN_EMAIL) {
                profile.accumulatedPoints -= GAME_POINTS_TARGET;
                profile.totalScWon += GAME_SC_REWARD;
                scGanhosAgora += GAME_SC_REWARD;
            } else {
                break;
            }
        }

        await Promise.all([profile.save(), user.save(), admin ? admin.save() : Promise.resolve()]);

        let msgRetorno = `🎉 Nível concluído! Sua vida foi mantida e +${pontosValidos.toLocaleString('pt-BR')} pontos foram somados.`;
        if (scGanhosAgora > 0) {
            msgRetorno = `🏆 INCRÍVEL! Você atingiu 1.000.000 de pontos e ganhou +${scGanhosAgora} SolidCoins na sua conta!`;
        }

        res.json({
            sucesso: true,
            mensagem: msgRetorno,
            level: profile.level,
            accumulatedPoints: profile.accumulatedPoints,
            totalPointsEarned: profile.totalPointsEarned,
            totalScWon: profile.totalScWon,
            lives: profile.lives,
            novoSaldo: user.saldo,
            scGanhosAgora
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao registrar pontuação." });
    }
});

app.post('/api/game/recarregar-vidas', checkAuthenticated, async (req, res) => {
    try {
        const profile = await obterPerfilJogo(req.session.user.id);
        if (profile.lives >= GAME_MAX_LIVES) {
            return res.status(400).json({ sucesso: false, mensagem: "Suas vidas já estão cheias!" });
        }

        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });

        if (user.saldo < GAME_REFILL_COST_SC) {
            return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! Custa ${GAME_REFILL_COST_SC} SC para recarregar 5 vidas.` });
        }

        user.saldo -= GAME_REFILL_COST_SC;
        profile.lives = GAME_MAX_LIVES;
        profile.lastLifeReset = Date.now();

        const promessas = [
            user.save(),
            profile.save(),
            new Transaction({ userId: user._id, tipo: 'Recarga Vidas SolidCrush', descricao: '5 Vidas no Jogo SolidCrush', valor: -GAME_REFILL_COST_SC }).save()
        ];

        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += GAME_REFILL_COST_SC;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidCrush', descricao: `Recarga de Vidas (${user.nome})`, valor: GAME_REFILL_COST_SC }).save());
        }

        await Promise.all(promessas);
        res.json({ sucesso: true, mensagem: "❤️ Suas 5 vidas foram recarregadas com sucesso!", lives: profile.lives, novoSaldo: user.saldo });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao recarregar vidas." });
    }
});

app.post('/api/game/comprar-movimentos', checkAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });

        if (user.saldo < GAME_BOOSTER_MOVES_COST) {
            return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! Custa ${GAME_BOOSTER_MOVES_COST} SC para adicionar +5 movimentos.` });
        }

        user.saldo -= GAME_BOOSTER_MOVES_COST;
        const promessas = [
            user.save(),
            new Transaction({ userId: user._id, tipo: 'Booster SolidCrush', descricao: '+5 Movimentos Extras no Jogo', valor: -GAME_BOOSTER_MOVES_COST }).save()
        ];

        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += GAME_BOOSTER_MOVES_COST;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidCrush', descricao: `Booster Movimentos (${user.nome})`, valor: GAME_BOOSTER_MOVES_COST }).save());
        }

        await Promise.all(promessas);
        res.json({ sucesso: true, mensagem: "⚡ +5 Movimentos adicionados!", novoSaldo: user.saldo });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao comprar movimentos." });
    }
});

// =========================================================================
// --- ROTAS DO JOGO SOLIDWORLD (CONSTRUÇÃO DE MUNDO) ---
// Tudo validado no servidor: preço, nível, posição e produção vivem em
// WORLD_ITEMS. O navegador só envia itemId + coordenadas. Débito atômico
// condicional (saldo >= preço) + estorno se a gravação do mundo falhar.
// A produção colhida é paga com o saldo do admin (como o prêmio do
// SolidCrush) e tem teto de WORLD_DAILY_HARVEST_CAP_SC por dia/usuário.
// =========================================================================

// Nascimentos processados ao carregar o perfil, por documento em memória
// (para a rota de registrar nascimento responder o que acabou de nascer
// sem duplicar nada — o processamento em si é idempotente).
const worldNascimentosRecentes = new WeakMap();

// --- §47: reserva/expiração dos anúncios de filhote e ovo fecundado ---
// Quando o anúncio deixa de valer: filhote completa 24h (adultoEm) ou
// ovo completa a chocagem (prontoEm). Depois disso o anúncio expira e a
// reserva é liberada — adulto não se vende e ovo vencido nasce na casa
// do vendedor, como na reprodução normal.
function worldAnuncioExpiraEm(listing) {
    if (!listing) return null;
    if (listing.categoria === 'filhote' && listing.filhote && listing.filhote.adultoEm) {
        return new Date(listing.filhote.adultoEm).getTime();
    }
    if (listing.categoria === 'ovo_fecundado' && listing.ovo && listing.ovo.prontoEm) {
        return new Date(listing.ovo.prontoEm).getTime();
    }
    return null;
}
function worldAnuncioVencido(listing, agoraMs) {
    const expiraEm = worldAnuncioExpiraEm(listing);
    return expiraEm !== null && agoraMs >= expiraEm;
}
// Identidade estável do morador/ovo (uid do schema; moradores antigos
// sem uid ganham um aqui, gravado no próximo save do perfil).
function worldUidMorador(morador) {
    if (morador && !morador.uid) morador.uid = new mongoose.Types.ObjectId().toString();
    return morador ? String(morador.uid) : null;
}
// Localiza um morador pelo uid em qualquer casa do perfil (a casa pode
// ter mudado de lote desde o anúncio — a identidade é o morador).
function worldLocalizarMorador(world, moradorId) {
    for (const celula of (world && world.cells) || []) {
        const moradores = celula.moradores || [];
        const idx = moradores.findIndex(m => m.uid && String(m.uid) === String(moradorId));
        if (idx >= 0) return { celula, morador: moradores[idx], idx };
    }
    return null;
}
// Limpa a marca de reserva deste anúncio no perfil (morador, gestação
// da fêmea ou ovo chocando na casa). Devolve true se mudou algo.
function worldLimparReservaAnuncio(world, listingId) {
    let mudou = false;
    const alvo = String(listingId);
    for (const c of (world && world.cells) || []) {
        for (const m of c.moradores || []) {
            if (m.anuncioMercadoId && String(m.anuncioMercadoId) === alvo) {
                m.anuncioMercadoId = null; m.anuncioPrecoSC = null; mudou = true;
            }
            if (m.gestacao && m.gestacao.anuncioMercadoId && String(m.gestacao.anuncioMercadoId) === alvo) {
                m.gestacao.anuncioMercadoId = null; m.gestacao.anuncioPrecoSC = null; mudou = true;
            }
        }
        for (const o of c.ovosChocando || []) {
            if (o.anuncioMercadoId && String(o.anuncioMercadoId) === alvo) {
                o.anuncioMercadoId = null; o.anuncioPrecoSC = null; mudou = true;
            }
        }
    }
    return mudou;
}
// Sincroniza o preço exibido na reserva (editar ordem de filhote/ovo).
function worldDefinirPrecoReserva(world, listingId, precoSC) {
    let mudou = false;
    const alvo = String(listingId);
    for (const c of (world && world.cells) || []) {
        for (const m of c.moradores || []) {
            if (m.anuncioMercadoId && String(m.anuncioMercadoId) === alvo) { m.anuncioPrecoSC = precoSC; mudou = true; }
            if (m.gestacao && m.gestacao.anuncioMercadoId && String(m.gestacao.anuncioMercadoId) === alvo) { m.gestacao.anuncioPrecoSC = precoSC; mudou = true; }
        }
        for (const o of c.ovosChocando || []) {
            if (o.anuncioMercadoId && String(o.anuncioMercadoId) === alvo) { o.anuncioPrecoSC = precoSC; mudou = true; }
        }
    }
    return mudou;
}
// Expira UM anúncio vencido: reivindica ativo -> expirado numa operação
// condicional (se uma compra/cancelamento venceu a corrida, nada muda)
// e libera a reserva na casa do vendedor. Nenhum SC se move.
async function worldExpirarAnuncio(listing, agoraMs) {
    if (!listing || listing.status !== 'ativo' || !worldAnuncioVencido(listing, agoraMs)) return false;
    const expirado = await WorldListing.findOneAndUpdate(
        { _id: listing._id, status: 'ativo' },
        { $set: { status: 'expirado' } },
        { new: true });
    if (!expirado) return false;
    try {
        const perfilVendedor = await WorldProfile.findOne({ userId: expirado.vendedorId });
        if (perfilVendedor && worldLimparReservaAnuncio(perfilVendedor, expirado._id)) {
            perfilVendedor.updatedAt = new Date();
            await perfilVendedor.save();
        }
    } catch (eLimpar) {
        // A reserva órfã é limpa na próxima carga do perfil do vendedor
        // (worldReconciliarReservas) — o anúncio já não está ativo.
        console.error('Erro ao liberar reserva de anúncio expirado:', eLimpar.message);
    }
    return true;
}
// Expira todos os anúncios de filhote/ovo vencidos (preguiçoso, chamado
// ao abrir o mercado e ao carregar o perfil de quem tem reserva).
async function worldExpirarAnunciosVencidos(agoraMs) {
    const ativos = await WorldListing.find({
        status: 'ativo', categoria: { $in: ['filhote', 'ovo_fecundado'] }
    }).limit(200);
    let expirados = 0;
    for (const listing of ativos) {
        if (worldAnuncioVencido(listing, agoraMs) && await worldExpirarAnuncio(listing, agoraMs)) expirados++;
    }
    return expirados;
}
// Reconcilia as reservas DESTE perfil com os anúncios reais: anúncio
// vendido/cancelado/expirado/inexistente libera a reserva; anúncio ativo
// vencido expira agora (antes dos nascimentos, para o ovo vencido
// nascer nesta mesma carga). Quem não tem reserva não paga consulta.
async function worldReconciliarReservas(world, agoraMs) {
    const ids = new Set();
    for (const c of (world && world.cells) || []) {
        for (const m of c.moradores || []) {
            if (m.anuncioMercadoId) ids.add(String(m.anuncioMercadoId));
            if (m.gestacao && m.gestacao.anuncioMercadoId) ids.add(String(m.gestacao.anuncioMercadoId));
        }
        for (const o of c.ovosChocando || []) {
            if (o.anuncioMercadoId) ids.add(String(o.anuncioMercadoId));
        }
    }
    if (!ids.size) return false;
    const listings = await WorldListing.find({ _id: { $in: [...ids] } });
    const porId = {};
    for (const l of listings) porId[String(l._id)] = l;
    let mudou = false;
    for (const id of ids) {
        const listing = porId[id];
        if (listing && listing.status === 'ativo' && !worldAnuncioVencido(listing, agoraMs)) continue;
        if (listing && listing.status === 'ativo' && worldAnuncioVencido(listing, agoraMs)) {
            // Reivindica a expiração; a reserva é limpa aqui mesmo, no
            // documento já carregado (sem recarregar o perfil).
            await WorldListing.findOneAndUpdate(
                { _id: listing._id, status: 'ativo' },
                { $set: { status: 'expirado' } });
        }
        if (worldLimparReservaAnuncio(world, id)) mudou = true;
    }
    return mudou;
}

async function obterPerfilMundo(userId) {
    let world = await WorldProfile.findOne({ userId });
    if (!world) {
        world = new WorldProfile({ userId, level: 1, xp: 0, xpTotal: 0, kitClaimed: false, cells: [] });
    }
    if (!world.kitClaimed) {
        const agora = new Date();
        for (const kit of WORLD_KIT_INICIAL) {
            const celula = { x: kit.x, y: kit.y, itemId: kit.itemId, placedAt: agora, lastCollected: agora };
            // Kit com casa de animais: as galinhas já nascem moradoras do
            // Galinheiro Pequeno (sem custo extra) — nunca como célula solta.
            // Cadeias de produção (Parte 1): as 2 galinhas do kit nascem
            // ALIMENTADAS e COM ÁGUA no ciclo inicial, para o primeiro dia
            // não travar — o próximo ciclo já exige alimentar e dar água.
            // Reprodução (§46): as 2 do kit são FÊMEAS (ovos do kit
            // intactos: 4 por ciclo; 1 galo cortaria para 2 — o galo
            // custa 40 SC e o iniciante compra quando quiser reproduzir).
            if (kit.moradores && kit.moradores.length) {
                celula.moradores = kit.moradores.map(especie => ({ especie, sexo: WORLD_REPRODUCAO[especie] ? 'femea' : null, compradoEm: agora, lastCollected: agora, alimentadoEm: agora, aguaEm: agora }));
            }
            world.cells.push(celula);
        }
        world.kitClaimed = true;
        await world.save();
    }
    // Reprodução (§46): migração preguiçosa do sexo (quem já existia vira
    // fêmea, sem perda) + nascimentos vencidos entram na casa se houver
    // vaga (senão aguardam vaga). Roda ao carregar o perfil — ou seja,
    // no /status e em qualquer ação do jogador — e só grava se mudou.
    const migrou = worldMigrarSexoAnimais(world);
    const migrouAgua = worldMigrarAgua(world); // §54: estoque cheio p/ rio/lago antigos
    // §47: expira/libera reservas de filhote/ovo ANTES dos nascimentos
    // (ovo anunciado vencido nasce nesta carga, na casa do vendedor).
    const reconciliou = await worldReconciliarReservas(world, Date.now());
    const nascimentos = worldProcessarNascimentos(world, Date.now());
    if (nascimentos.length) worldNascimentosRecentes.set(world, nascimentos);
    if (migrou || migrouAgua || reconciliou || nascimentos.length) {
        world.updatedAt = new Date();
        await world.save();
    }
    return world;
}

function processarSubidaDeNivelMundo(world) {
    let subiu = 0;
    while (world.xp >= worldXpParaProximoNivel(world.level)) {
        world.xp -= worldXpParaProximoNivel(world.level);
        world.level += 1;
        subiu += 1;
    }
    return subiu;
}

function serializarMundo(world, saldo, req) {
    const agora = Date.now();
    const grade = worldTamanhoGrade(world.level);
    // NPCs moradores (Parte 2, 10/12/2026): serviços e satisfação são
    // calculados uma vez por serialização — todas as células usam os
    // mesmos valores, como na cadeia da Parte 1.
    const servicosNpc = worldServicosNpc(world);
    return {
        level: world.level,
        xp: world.xp,
        xpProximo: worldXpParaProximoNivel(world.level),
        xpTotal: world.xpTotal,
        grade,
        expansao: worldExpansaoInfo(world), // §73: lotes comprados + próximo preço
        kitClaimed: world.kitClaimed,
        totalHarvestedSC: world.totalHarvestedSC,
        suspenso: !!world.suspenso,
        suspensoMotivo: world.suspensoMotivo || '',
        desbloqueios: world.desbloqueios || [],
        totalVendasSC: world.totalVendasSC || 0,
        totalProdutosVendidos: world.totalProdutosVendidos || 0,
        totalContribuido: world.totalContribuido || 0,
        saldo,
        catalogo: WORLD_ITEMS,
        raridades: WORLD_RARITY,
        cicloHoras: WORLD_HARVEST_CYCLE_MS / (60 * 60 * 1000),
        tetoDiarioSC: WORLD_DAILY_HARVEST_CAP_SC,
        sementes: Object.fromEntries(WORLD_SEMENTE_KEYS.map(k => [k, worldSementeInfo(k)])),
        especies: WORLD_ESPECIES,
        aguaBonusDiario: WORLD_AGUA_BONUS_DIARIO,
        // Casas de animais (10/12/2026): o front usa estas tabelas para
        // dizer, na carta do animal, qual casa ele precisa, e para montar
        // o painel da casa. Fonte única: o servidor.
        casasAnimais: WORLD_CASAS_ANIMAIS,
        animaisCasa: WORLD_ANIMAIS,
        // Cadeias de produção (Parte 1, 10/12/2026): a descrição da cadeia
        // de cada animal, produto e recurso — FONTE ÚNICA no servidor; o
        // front só exibe (loja, painel da casa, inventário, produção).
        cadeias: worldCadeias(),
        // NPCs moradores (Parte 2, 10/12/2026): tabelas e resumo da cidade
        // — FONTE ÚNICA no servidor; o front só exibe (loja, painel da
        // casa, resumo da aba da cidade).
        residencias: WORLD_RESIDENCIAS,
        servicosNpc: WORLD_SERVICOS_NPC.map(s => ({ id: s.id, nome: s.nome, itens: s.itens, falta: s.falta })),
        moradores: worldResumoMoradores(world, servicosNpc, agora),
        // Economia fase 2 (§44): tabelas do abate, dos resíduos e do adubo
        // — FONTE ÚNICA no servidor; o front só exibe/monta as ações.
        abate: WORLD_ABATE,
        residuos: WORLD_RESIDUOS,
        adubo: WORLD_ADUBO,
        // Reprodução (§46): tabela macho/fêmea, prazos, descanso e custo
        // por espécie — FONTE ÚNICA no servidor; o front só exibe/monta
        // a ação (compra com sexo, reproduzir, registrar nascimento).
        reproducao: worldReproducaoSerializada(),
        // Mercado de filhotes e ovos fecundados (§47): preço sugerido
        // por espécie — FONTE ÚNICA no servidor; o front só exibe/monta
        // a ação de anunciar no balão da casa.
        filhotesMercado: worldFilhotesMercadoSerializado(),
        // Chocadeira épica (§49): capacidade em espaços, energia por ovo
        // e descanso menor — FONTE ÚNICA no servidor; o front só exibe.
        chocadeira: worldChocadeirasResumo(world, agora),
        // Água com litros (§54): tabela de litros/bomba/recarga — FONTE
        // ÚNICA no servidor; o front só exibe/monta as ações.
        agua: worldResumoAgua(),
        // Construção com materiais (§55): lista do reservatório (e futuras)
        // — FONTE ÚNICA no servidor; o front mostra tem/falta na loja.
        construcaoMateriais: worldConstrucaoMateriaisSerializado(),
        // §75: só para o CEO — tabela do triplo por construção (null
        // para jogador comum, que nem vê o botão).
        ceo: worldCeoSerializado(req),
        // §45: consumo de energia/agua por predio e regra da estrada —
        // FONTE UNICA no servidor; o front (fase B) so exibe/valida visual.
        consumoPredios: WORLD_CONSUMO_PREDIO,
        consumoAbate: WORLD_CONSUMO_ABATE,
        precisaEstrada: Object.keys(WORLD_ITEMS).filter(id => worldPrecisaEstrada(id)),
        // §59: quem pode construir em cima do asfalto — fonte única.
        podeSobreEstrada: Object.keys(WORLD_ITEMS).filter(id => worldPodeSobreEstrada(id)),
        // §62: saúde — remédios, teto da farmácia e resumo da cidade
        // (fonte única; o front só exibe/monta o abastecimento).
        saude: {
            remedios: WORLD_REMEDIOS.map(produto => ({
                produto, nome: worldNomeProdutoServidor(produto),
                precoCidadeSC: WORLD_PRODUCT_PRICES[produto] || null,
                precoVarejoSC: worldPrecoVarejoRemedio(produto)
            })),
            capacidades: WORLD_ESTOQUE_REMEDIOS_CAP,
            demandaFarmaciaDia: WORLD_FARMACIA_DEMANDA_DIA,
            demandaHospitalDia: WORLD_HOSPITAL_DEMANDA_DIA,
            tetoFarmaciaDiaSC: WORLD_FARMACIA_TETO_DIA_SC,
            resumo: servicosNpc.saude,
            bonusSaude: servicosNpc.bonusSaude || 0
        },
        // §63: lojas da vida real — teto compartilhado e resumo
        // (fonte única; o front só exibe/monta o abastecimento).
        lojas: {
            tetoDiaSC: WORLD_LOJAS_TETO_DIA_SC,
            resumo: servicosNpc.lojas,
            bonusLojas: servicosNpc.bonusLojas || 0,
            bonusEpicos: servicosNpc.bonusEpicos || 0
        },
        // §64: Banco épico — cofre/juros (fonte única; front só exibe).
        banco: worldBancoInfo(world, agora),
        cells: world.cells.map(c => {
            const item = WORLD_ITEMS[c.itemId] || {};
            const plantio = worldCalcularPlantio(c, agora);
            const casa = worldCasaInfo(c, agora);
            const residencia = worldResidenciaInfo(c, servicosNpc, agora);
            // Animal antigo solto no mapa (célula própria, sem casa): o
            // front precisa do estado de alimentação dele para mostrar o
            // que falta e os botões Alimentar / Dar água no inspetor.
            const animal = (!casa && WORLD_ANIMAIS[c.itemId]) ? (() => {
                const est = worldEstadoAnimal(c, agora);
                const cfg = WORLD_ALIMENTACAO_ANIMAIS[c.itemId];
                // §46: animal solto antigo é fêmea (migração sem perda) e
                // não reproduz fora da casa; sexo/nome expostos p/ a UI.
                const sexo = WORLD_REPRODUCAO[c.itemId] ? (worldSexoValido(c.sexo) ? c.sexo : 'femea') : null;
                const recurso = worldProducaoRecursoAnimal(c.itemId, sexo, null);
                return {
                    especie: c.itemId,
                    especieNome: item.nome || c.itemId,
                    nome: worldNomeAnimalSexo(c.itemId, sexo),
                    sexo,
                    adulto: est.adulto,
                    jovem: est.jovem,
                    adultoEm: worldAnimalAdultoEm(c),
                    pronto: est.pronto,
                    alimentado: est.alimentado,
                    comAgua: est.comAgua,
                    cicloPronto: est.cicloPronto,
                    prontoEm: c.lastCollected ? new Date(c.lastCollected).getTime() + WORLD_HARVEST_CYCLE_MS : null,
                    // Fase B (§44): idade do animal solto p/ o abate (UI).
                    compradoEm: c.placedAt ? new Date(c.placedAt).getTime() : null,
                    estado: est.estado,
                    produz: {
                        sc: item.producao || 0,
                        recurso: recurso ? { inventario: recurso.inventario, chave: recurso.chave, nome: worldNomeProdutoServidor(recurso.chave), quantidade: recurso.quantidade } : null,
                        motivoSemProduto: recurso ? null : worldMotivoSemProduto(c.itemId, sexo, null)
                    },
                    gestacao: null,
                    comida: cfg ? { inventario: cfg.comida.inventario, chave: cfg.comida.chave, nome: WORLD_ALIMENTO_NOMES[cfg.comida.chave] || cfg.comida.chave, quantidade: cfg.comida.quantidade, legadoChave: cfg.legado || null, legadoNome: cfg.legado ? (WORLD_ALIMENTO_NOMES[cfg.legado] || cfg.legado) : null } : null
                };
            })() : null;
            // Casa: "pronta" = algum morador pronto para colher (o selo
            // dourado e o botão Colher usam este campo, como nas células).
            // prontoEm: quando o ciclo de 24h da célula termina (só
            // exibição no inspetor — "fica pronto em Xh" + barra do ciclo;
            // nenhuma regra muda).
            const produzCelula = (item.producao || 0) > 0 || !!item.producaoRecurso;
            const plantaSemente = worldEhPlantaSemente(c.itemId);
            // Planta nascida de semente não tem ciclo de 24h por cima do
            // crescimento (prontoEm null); kit/legada e demais itens, sim.
            const temCiclo = produzCelula && !plantio;
            const chocadeira = worldChocadeiraInfo(c, world, agora);
            const aguaInfo = worldAguaInfo(c, world.cells);
            const reservatorio = worldReservatorioInfo(c, world.cells, agora);
            const remedios = worldSaudeInfoCelula(c, world); // §62: farmácia/hospital
            const loja = worldLojaInfoCelula(c, world); // §63: lojas da vida real
            const banco = c.itemId === 'banco' ? worldBancoInfo(world, agora) : null; // §64
            return { x: c.x, y: c.y, itemId: c.itemId, estradaEmbaixo: !!c.estradaEmbaixo, precisaEstrada: worldPrecisaEstrada(c.itemId), temEstradaPerto: !!c.estradaEmbaixo || worldTemEstradaPerto(world.cells, c.x, c.y), producao: item.producao || 0, producaoRecurso: item.producaoRecurso || null, raridade: item.raridade || 'comum', pronto: casa ? casa.prontos > 0 : (chocadeira ? chocadeira.aguardandoVaga > 0 : worldCelulaPronta(c, agora)), prontoEm: (temCiclo && c.lastCollected) ? new Date(c.lastCollected).getTime() + WORLD_HARVEST_CYCLE_MS : null, plantaSemente, sementeId: plantaSemente ? 'semente_' + c.itemId : null, plantio, casa, animal, residencia, chocadeira, agua: aguaInfo, reservatorio, irrigacao: worldIrrigacaoInfo(c, world.cells, agora), remedios, loja, banco, residuo: worldResiduoInfo(c, agora) };
        })
    };
}

// =========================================================================
// --- HELPERS DA EXPANSÃO SOLIDCOIN WORLD ---
// =========================================================================

// Inventário: cria o documento na primeira vez (tudo zerado).
async function obterInventarioMundo(userId) {
    let inv = await WorldInventory.findOne({ userId });
    if (!inv) {
        inv = new WorldInventory({ userId });
        await inv.save();
    }
    return inv;
}

function serializarInventario(inv) {
    if (!inv) return { recursos: {}, produtos: {} };
    const recursos = {}; for (const k of WORLD_RECURSO_KEYS) recursos[k] = (inv.recursos && inv.recursos[k]) || 0;
    // Produtos incluem as sementes (chaves semente_*), para o inventário e
    // a loja mostrarem quantas o jogador tem.
    const produtos = {}; for (const k of [...WORLD_PRODUTO_KEYS, ...WORLD_SEMENTE_KEYS]) produtos[k] = (inv.produtos && inv.produtos[k]) || 0;
    return { recursos, produtos };
}

// Decremento CONDICIONAL do inventário: só debita se houver saldo suficiente
// em TODOS os itens pedidos (uma única operação atômica). needs =
// [ { inventario: 'recursos'|'produtos', chave, quantidade } ].
// Devolve true se debitou, false se faltou algum insumo.
async function inventarioDebitarCondicional(userId, needs) {
    const filtro = { userId };
    const inc = {};
    for (const n of needs) {
        if (!['recursos', 'produtos'].includes(n.inventario)) return false;
        // 'produtos' aceita também as sementes (semente_*).
        const chaves = n.inventario === 'recursos' ? WORLD_RECURSO_KEYS : [...WORLD_PRODUTO_KEYS, ...WORLD_SEMENTE_KEYS];
        if (!chaves.includes(n.chave) || !Number.isInteger(n.quantidade) || n.quantidade <= 0) return false;
        filtro[`${n.inventario}.${n.chave}`] = { $gte: n.quantidade };
        inc[`${n.inventario}.${n.chave}`] = -n.quantidade;
    }
    const r = await WorldInventory.updateOne(filtro, { $inc: inc, $set: { updatedAt: new Date() } });
    return r.modifiedCount > 0;
}

// Crédito no inventário (sempre positivo; chaves validadas contra as listas).
async function inventarioCreditar(userId, credits) {
    const inc = {};
    for (const c of credits) {
        if (!['recursos', 'produtos'].includes(c.inventario)) continue;
        // 'produtos' aceita também as sementes (semente_*).
        const chaves = c.inventario === 'recursos' ? WORLD_RECURSO_KEYS : [...WORLD_PRODUTO_KEYS, ...WORLD_SEMENTE_KEYS];
        if (!chaves.includes(c.chave) || !Number.isInteger(c.quantidade) || c.quantidade <= 0) continue;
        inc[`${c.inventario}.${c.chave}`] = (inc[`${c.inventario}.${c.chave}`] || 0) + c.quantidade;
    }
    if (!Object.keys(inc).length) return;
    await WorldInventory.updateOne({ userId }, { $inc: inc, $set: { updatedAt: new Date() } });
}

// Tesouraria do CEO (documento único, espelho de auditoria). Na primeira
// inicialização, espelha o saldo real do admin.
async function obterTesouraria() {
    let t = await WorldTreasury.findOne({ chave: 'ceo' });
    if (!t) {
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const saldoAdmin = admin ? admin.saldo : 0;
        t = new WorldTreasury({ chave: 'ceo', saldoInicial: saldoAdmin, saldoDisponivel: saldoAdmin, totalDistribuido: 0 });
        await t.save();
    }
    return t;
}

// ÚNICA via de distribuição de recompensas do jogo. Regras:
// - valor deve ser inteiro positivo;
// - o teto é o MENOR entre (saldo real do admin) e (espelho da tesouraria) e
//   (orçamento restante, se houver teto definido). Se divergir, vale o menor.
// - sem saldo suficiente em qualquer um: BLOQUEIA, não distribui nada.
// - debita o admin com update atômico condicional; credita o usuário;
//   grava Transaction dos dois lados + WorldReward com o saldo restante.
// - se o beneficiário for o próprio admin (CEO jogando), não há transferência:
//   registra a recompensa com valor 0 movimentado e não altera totais.
// Devolve { ok: true, transacaoId, saldoRestante } ou { ok: false, erro }.
async function distribuirRecompensaMundo(userId, valor, motivo) {
    if (!Number.isInteger(valor) || valor <= 0) return { ok: false, erro: 'Valor de recompensa inválido.' };
    const admin = await User.findOne({ email: ADMIN_EMAIL });
    if (!admin) return { ok: false, erro: 'Conta do CEO não encontrada.' };
    const tesouraria = await obterTesouraria();
    const ehAdmin = String(userId) === String(admin._id);
    if (ehAdmin) {
        const reg = await new WorldReward({ userId, valor: 0, motivo: `${motivo} (CEO — sem transferência)`, transacaoId: null, saldoRestante: admin.saldo }).save();
        return { ok: true, transacaoId: null, saldoRestante: admin.saldo, semTransferencia: true, recompensaId: reg._id };
    }
    let teto = Math.min(admin.saldo, tesouraria.saldoDisponivel);
    if (tesouraria.orcamentoRestante !== null && tesouraria.orcamentoRestante !== undefined) {
        teto = Math.min(teto, tesouraria.orcamentoRestante);
    }
    if (valor > teto) return { ok: false, erro: `Tesouraria sem saldo suficiente (disponível: ${teto} SC). Recompensa bloqueada.` };
    const debito = await User.updateOne({ _id: admin._id, saldo: { $gte: valor } }, { $inc: { saldo: -valor } });
    if (!debito.modifiedCount) return { ok: false, erro: 'Tesouraria sem saldo suficiente. Recompensa bloqueada.' };
    const adminApos = await User.findById(admin._id);
    const saldoRestante = adminApos ? adminApos.saldo : (admin.saldo - valor);
    await User.updateOne({ _id: userId }, { $inc: { saldo: valor } });
    const tx = await new Transaction({ userId, tipo: 'Recompensa SolidWorld', descricao: motivo, valor }).save();
    await new Transaction({ userId: admin._id, tipo: 'Pagamento Recompensa SolidWorld', descricao: `${motivo}`, valor: -valor }).save();
    await new WorldReward({ userId, valor, motivo, transacaoId: tx._id, saldoRestante }).save();
    const novoRestante = (tesouraria.orcamentoRestante !== null && tesouraria.orcamentoRestante !== undefined)
        ? Math.max(0, tesouraria.orcamentoRestante - valor) : null;
    await WorldTreasury.updateOne({ chave: 'ceo' }, {
        $inc: { totalDistribuido: valor },
        $set: {
            saldoDisponivel: novoRestante !== null ? Math.min(saldoRestante, novoRestante) : saldoRestante,
            orcamentoRestante: novoRestante,
            updatedAt: new Date()
        }
    });
    return { ok: true, transacaoId: tx._id, saldoRestante };
}

// Progresso de uma missão a partir do estado real do jogador.
// construir/social: nº de lotes com o(s) item(ns) do alvo.
// produzir: unidades já produzidas (produções coletadas da receita do alvo).
// colher: SC já colhidos no total (world.totalHarvestedSC).
async function calcularProgressoMissao(userId, world, mission) {
    const alvo = mission.alvo || {};
    const meta = parseInt(alvo.quantidade, 10) || 0;
    let progresso = 0;
    if (mission.tipo === 'construir' || mission.tipo === 'social') {
        const ids = alvo.itemIds || (alvo.itemId ? [alvo.itemId] : []);
        progresso = world.cells.filter(c => ids.includes(c.itemId)).length;
    } else if (mission.tipo === 'produzir') {
        // Soma os outputs GRAVADOS das produções coletadas (não a receita
        // atual): missão antiga de produto cuja receita mudou/saiu (ex.:
        // ração genérica) continua contando o que já foi produzido.
        const receitaId = alvo.receitaId || alvo.produto;
        const feitas = await WorldProduction.find({ userId, receitaId, status: 'coletado' }).select('outputs').lean();
        progresso = feitas.reduce((soma, p) => soma + ((p.outputs && p.outputs.produtos && p.outputs.produtos[alvo.produto]) || 0), 0);
    } else if (mission.tipo === 'colher') {
        progresso = world.totalHarvestedSC || 0;
    }
    return Math.min(progresso, meta);
}

async function garantirSeedMissoes() {
    const n = await WorldMission.countDocuments({});
    if (n > 0) return;
    await WorldMission.insertMany(WORLD_MISSOES_INICIAIS);
}

async function garantirSeedEventos() {
    const n = await WorldEvent.countDocuments({});
    if (n > 0) return;
    const seed = WORLD_EVENTOS_INICIAIS.map(e => ({
        ...e, terminaEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 dias
    }));
    await WorldEvent.insertMany(seed);
}

app.get('/api/world/status', checkAuthenticated, async (req, res) => {
    try {
        const world = await obterPerfilMundo(req.session.user.id);
        const user = await User.findById(req.session.user.id);
        const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
        const colhidoHoje = await Transaction.aggregate([
            { $match: { userId: user._id, tipo: 'Colheita SolidWorld', valor: { $gt: 0 }, data: { $gte: inicioDia } } },
            { $group: { _id: null, total: { $sum: '$valor' } } }
        ]);
        // Bônus diário de água (reforma das cartas): 5 águas gratuitas no
        // primeiro acesso do dia ao jogo, para ninguém travar sem água.
        // A marcação é condicional/atômica (só marca se ainda não foi
        // marcado hoje), então dois acessos simultâneos não creditam 2x.
        // O bônus é opcional: se falhar, o status continua normal.
        let bonusAgua = { creditado: false, quantidade: 0 };
        try {
            const marcou = await WorldProfile.updateOne(
                { userId: req.session.user.id, $or: [{ ultimoBonusAgua: null }, { ultimoBonusAgua: { $lt: inicioDia } }] },
                { $set: { ultimoBonusAgua: new Date() } }
            );
            if (marcou.modifiedCount > 0) {
                await obterInventarioMundo(req.session.user.id);
                await inventarioCreditar(req.session.user.id, [{ inventario: 'recursos', chave: 'agua', quantidade: WORLD_AGUA_BONUS_DIARIO }]);
                bonusAgua = { creditado: true, quantidade: WORLD_AGUA_BONUS_DIARIO };
            }
        } catch (eBonus) { /* bônus é opcional; não bloqueia o status */ }
        // NPCs moradores (Parte 2, 10/12/2026): rotina diária 1x/dia, no
        // primeiro acesso do dia — chegada de 1 NPC por casa com vaga
        // (se a cidade tiver >= 1 serviço) e contagem de insatisfação.
        // Mesma marcação condicional/atômica do bônus de água. O aviso
        // vai no status para o front mostrar. Opcional: se falhar, o
        // status continua normal. Atenção: o `world` em memória ainda
        // tem o ultimoProcessoNpc antigo — ele é atualizado em memória
        // antes do save, senão o save apagaria a marcação.
        let npcsAvisos = [];
        try {
            const marcouNpc = await WorldProfile.updateOne(
                { userId: req.session.user.id, $or: [{ ultimoProcessoNpc: null }, { ultimoProcessoNpc: { $lt: inicioDia } }] },
                { $set: { ultimoProcessoNpc: new Date() } }
            );
            if (marcouNpc.modifiedCount > 0) {
                world.ultimoProcessoNpc = new Date();
                npcsAvisos = worldProcessarNpcsDiario(world, worldServicosNpc(world));
                world.updatedAt = new Date();
                await world.save();
            }
        } catch (eNpc) { /* rotina de NPCs é opcional; não bloqueia o status */ }
        // §62: remédios 1x/dia, depois da rotina de NPCs (os moradores
        // que chegaram hoje já contam na demanda). Mesma marcação
        // condicional/atômica; o aviso vai no status p/ o front mostrar.
        let remediosAvisos = [];
        try {
            const marcouRem = await WorldProfile.updateOne(
                { userId: req.session.user.id, $or: [{ ultimoProcessoRemedios: null }, { ultimoProcessoRemedios: { $lt: inicioDia } }] },
                { $set: { ultimoProcessoRemedios: new Date() } }
            );
            if (marcouRem.modifiedCount > 0) {
                world.ultimoProcessoRemedios = new Date();
                remediosAvisos = await worldProcessarRemediosDiario(world, req.session.user.id);
                if (remediosAvisos.length) {
                    world.updatedAt = new Date();
                    await world.save();
                }
            }
        } catch (eRem) { /* rotina de remédios é opcional; não bloqueia o status */ }
        // §63: lojas 1x/dia, depois dos remédios. Mesma marcação
        // condicional/atômica; o aviso vai no status p/ o front mostrar.
        let lojasAvisos = [];
        try {
            const marcouLoja = await WorldProfile.updateOne(
                { userId: req.session.user.id, $or: [{ ultimoProcessoLojas: null }, { ultimoProcessoLojas: { $lt: inicioDia } }] },
                { $set: { ultimoProcessoLojas: new Date() } }
            );
            if (marcouLoja.modifiedCount > 0) {
                world.ultimoProcessoLojas = new Date();
                lojasAvisos = await worldProcessarLojasDiario(world, req.session.user.id);
                if (lojasAvisos.length) {
                    world.updatedAt = new Date();
                    await world.save();
                }
            }
        } catch (eLoja) { /* rotina das lojas é opcional; não bloqueia o status */ }
        // §74: irrigação automática 1x/dia, no primeiro acesso do dia
        // (mesma marcação condicional/atômica das outras rotinas).
        let irrigacaoAvisos = [];
        try {
            const marcouIrr = await WorldProfile.updateOne(
                { userId: req.session.user.id, $or: [{ ultimoProcessoIrrigacao: null }, { ultimoProcessoIrrigacao: { $lt: inicioDia } }] },
                { $set: { ultimoProcessoIrrigacao: new Date() } }
            );
            if (marcouIrr.modifiedCount > 0) {
                world.ultimoProcessoIrrigacao = new Date();
                const resultadoIrr = await worldProcessarIrrigacao(world, req.session.user.id, Date.now());
                if (resultadoIrr.aviso) irrigacaoAvisos = [resultadoIrr.aviso];
                if (resultadoIrr.regadas > 0) {
                    try {
                        world.updatedAt = new Date();
                        await world.save();
                    } catch (eSalvarIrr) {
                        if (resultadoIrr.energiaDebitada) await inventarioCreditar(req.session.user.id,
                            [{ inventario: 'recursos', chave: 'energia', quantidade: resultadoIrr.energiaDebitada }]);
                        irrigacaoAvisos = [];
                    }
                }
            }
        } catch (eIrr) { /* irrigação é opcional; não bloqueia o status */ }
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.irrigacaoAvisos = irrigacaoAvisos;
        dados.remediosAvisos = remediosAvisos;
        dados.lojasAvisos = lojasAvisos;
        dados.lojasHojeSC = await worldLojasHojeSC(world.userId, inicioDia);
        dados.farmaciaHojeSC = await worldFarmaciaHojeSC(world.userId, inicioDia);
        dados.colhidoHojeSC = (colhidoHoje[0] && colhidoHoje[0].total) || 0;
        // Aluguel já coletado hoje (teto diário de aluguel, contador
        // separado da colheita) + avisos da rotina diária de NPCs.
        dados.aluguelHojeSC = await worldAluguelHoje(world.userId, inicioDia);
        dados.npcsAvisos = npcsAvisos;
        dados.userId = String(req.session.user.id); // o front usa para "meus anúncios" e visitas
        const inv = await obterInventarioMundo(req.session.user.id);
        dados.inventario = serializarInventario(inv);
        dados.bonusAgua = bonusAgua;
        // §60: aliança do jogador (logo no perfil/aba Aliança).
        try {
            const minhaAlianca = await WorldAlliance.findOne({ membros: req.session.user.id }).select('nome logoId liderId membros membrosDetalhe').lean();
            dados.alianca = minhaAlianca ? {
                id: String(minhaAlianca._id), nome: minhaAlianca.nome,
                logoId: minhaAlianca.logoId || 'folha_dourada',
                totalMembros: (minhaAlianca.membros || []).length
            } : null;
        } catch (eAlianca) { dados.alianca = null; }
        res.json({ sucesso: true, mundo: dados });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o SolidWorld.' });
    }
});

// Lista as produções em andamento/prontas do jogador (o front usa isto em
// vez de guardar os ids só no localStorage — trocar de aparelho não perde
// as produções pendentes). O estado 'pronto' é derivado de finishesAt.
app.get('/api/world/producoes', checkAuthenticated, async (req, res) => {
    try {
        const lista = await WorldProduction.find({ userId: req.session.user.id, status: { $ne: 'coletado' } }).sort({ finishesAt: 1 }).lean();
        const agora = Date.now();
        res.json({ sucesso: true, producoes: lista.map(p => ({ id: p._id, receitaId: p.receitaId, quantidade: p.quantidade || 1, buildingCellId: p.buildingCellId, buildingItemId: p.buildingItemId, inputs: p.inputs, outputs: p.outputs, custoSC: p.custoSC, startedAt: p.startedAt, finishesAt: p.finishesAt, status: (agora >= new Date(p.finishesAt).getTime() ? 'pronto' : 'produzindo') })) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as produções.' });
    }
});

app.get('/api/world/ranking', checkAuthenticated, async (req, res) => {
    try {
        const perfis = await WorldProfile.find({}).populate('userId', 'nome').lean();
        const validos = perfis.filter(p => p.userId);
        const porId = {};
        for (const p of validos) porId[String(p.userId._id)] = p;

        // Desenvolvimento: nível + XP total (ranking original, mantido em `ranking`).
        const desenvolvimento = [...validos]
            .sort((a, b) => (b.level - a.level) || (b.xpTotal - a.xpTotal))
            .slice(0, 10)
            .map((p, idx) => ({ posicao: idx + 1, userId: String(p.userId._id), nome: p.userId.nome || 'Construtor', level: p.level || 1, xpTotal: p.xpTotal || 0 }));

        // Produção: SC colhido + vendas de produtos.
        const producao = [...validos]
            .sort((a, b) => (b.totalHarvestedSC - a.totalHarvestedSC) || (b.totalVendasSC - a.totalVendasSC))
            .slice(0, 10)
            .map((p, idx) => ({ posicao: idx + 1, userId: String(p.userId._id), nome: p.userId.nome || 'Construtor', totalHarvestedSC: p.totalHarvestedSC || 0, totalVendasSC: p.totalVendasSC || 0, totalProdutosVendidos: p.totalProdutosVendidos || 0 }));

        // Contribuição: unidades contribuídas a eventos comunitários.
        const contribuicao = [...validos]
            .sort((a, b) => (b.totalContribuido - a.totalContribuido))
            .slice(0, 10)
            .map((p, idx) => ({ posicao: idx + 1, userId: String(p.userId._id), nome: p.userId.nome || 'Construtor', totalContribuido: p.totalContribuido || 0 }));

        // Solidariedade: 10 pontos por missão SOCIAL concluída + 1 ponto por
        // unidade contribuída a eventos. Missões sociais = tipo 'social'.
        const sociais = await WorldPlayerMission.find({ concluida: true }).populate('missionId', 'tipo').lean();
        const pontosSolidariedade = {};
        for (const pm of sociais) {
            if (pm.missionId && pm.missionId.tipo === 'social') {
                const id = String(pm.userId);
                pontosSolidariedade[id] = (pontosSolidariedade[id] || 0) + 10;
            }
        }
        const solidariedade = validos
            .map(p => {
                const id = String(p.userId._id);
                const missoesSociais = (pontosSolidariedade[id] || 0) / 10;
                return { p, pontos: (pontosSolidariedade[id] || 0) + (p.totalContribuido || 0), missoesSociais, totalContribuido: p.totalContribuido || 0 };
            })
            .sort((a, b) => b.pontos - a.pontos)
            .slice(0, 10)
            .map((r, idx) => ({ posicao: idx + 1, userId: String(r.p.userId._id), nome: r.p.userId.nome || 'Construtor', pontos: r.pontos, missoesSociais: r.missoesSociais, totalContribuido: r.totalContribuido }));

        // §60: logo + nome da aliança de cada jogador no ranking.
        try {
            const aliancasRanking = await WorldAlliance.find({}).select('nome logoId membros').lean();
            const aliancaPorUsuario = {};
            for (const a of aliancasRanking) {
                for (const m of (a.membros || [])) aliancaPorUsuario[String(m)] = { nome: a.nome, logoId: a.logoId || 'folha_dourada' };
            }
            for (const lista of [desenvolvimento, solidariedade, producao, contribuicao]) {
                for (const r of lista) r.alianca = aliancaPorUsuario[String(r.userId)] || null;
            }
        } catch (eAlianca) { /* ranking continua sem aliança */ }
        res.json({
            sucesso: true,
            ranking: desenvolvimento, // compat: o ranking original continua aqui
            rankings: { desenvolvimento, solidariedade, producao, contribuicao }
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o ranking do SolidWorld.' });
    }
});


// Comprar lote de expansão (§73): nível 10+, lote encostado no campo,
// preço progressivo, débito atômico, SC para o admin/tesouraria e
// Transaction dos dois lados. Fila por jogador (worldTravaColheita)
// para dois toques simultâneos não comprarem o mesmo lote nem pagarem
// o preço errado. Recusa nunca debita.
app.post('/api/world/expandir', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        if (world.level < WORLD_EXPANSAO_NIVEL_MIN) {
            return res.status(400).json({ sucesso: false, codigo: 'expansao_nivel', mensagem: `A expansão do campo abre no nível ${WORLD_EXPANSAO_NIVEL_MIN} — você está no nível ${world.level}. Suba de nível e depois compre lotes verdes ao redor da sua cidade. Nada foi debitado.` });
        }
        const comprados = worldLotesExpandidos(world).length;
        if (comprados >= WORLD_EXPANSAO_MAX_LOTES) {
            return res.status(400).json({ sucesso: false, codigo: 'expansao_limite', mensagem: `Sua cidade já chegou ao tamanho máximo: ${WORLD_EXPANSAO_MAX_LOTES} lotes de expansão comprados. Nada foi debitado.` });
        }
        if (worldLoteLiberado(world, x, y)) {
            return res.status(400).json({ sucesso: false, codigo: 'expansao_ja_seu', mensagem: 'Este lote já faz parte da sua cidade. Nada foi debitado.' });
        }
        if (x < WORLD_EXPANSAO_MIN || y < WORLD_EXPANSAO_MIN || x > WORLD_EXPANSAO_MAX || y > WORLD_EXPANSAO_MAX) {
            return res.status(400).json({ sucesso: false, codigo: 'expansao_fora_moldura', mensagem: 'Este lote fica além do tamanho máximo da cidade (34×34). Nada foi debitado.' });
        }
        if (!worldLoteExpansaoComprivel(world, x, y)) {
            return res.status(400).json({ sucesso: false, codigo: 'expansao_longe', mensagem: 'Só dá para comprar lote encostado no seu campo — escolha um lote verde colado na sua cidade. Nada foi debitado.' });
        }
        const preco = worldPrecoExpansao(comprados);
        const debito = await User.updateOne(
            { _id: req.session.user.id, saldo: { $gte: preco } },
            { $inc: { saldo: -preco } }
        );
        if (!debito.modifiedCount) {
            const eu = await User.findById(req.session.user.id).select('saldo');
            return res.status(400).json({ sucesso: false, codigo: 'expansao_sem_saldo', mensagem: `Saldo insuficiente para expandir: este lote custa ${preco.toLocaleString('pt-BR')} SC e você tem ${((eu && eu.saldo) || 0).toLocaleString('pt-BR')} SC. Nada foi debitado.` });
        }
        try {
            world.lotesExpandidos.push({ x, y, precoSC: preco, compradoEm: new Date() });
            world.updatedAt = new Date();
            await world.save();
        } catch (eSalvar) {
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: preco } });
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao comprar o lote. Seu saldo foi estornado.' });
        }
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const promessas = [
            new Transaction({ userId: user._id, tipo: 'Expansão SolidWorld', descricao: `Lote de expansão (${x},${y}) — lote ${comprados + 1} de ${WORLD_EXPANSAO_MAX_LOTES}`, valor: -preco }).save()
        ];
        if (admin && user.email !== ADMIN_EMAIL) {
            promessas.push(User.updateOne({ _id: admin._id }, { $inc: { saldo: preco } }));
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento Expansão SolidWorld', descricao: `Lote de expansão (${x},${y}) comprado por ${user.nome}`, valor: preco }).save());
        }
        await Promise.all(promessas);
        const dados = serializarMundo(world, user.saldo, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const proximo = dados.expansao.proximoPrecoSC;
        res.json({
            sucesso: true,
            mensagem: `Lote de expansão comprado por ${preco.toLocaleString('pt-BR')} SC! Agora ele é terra livre da sua cidade — toque nele para Plantar ou Construir.${proximo ? ` O próximo lote custa ${proximo.toLocaleString('pt-BR')} SC.` : ' Sua cidade chegou ao tamanho máximo!'}`,
            precoSC: preco,
            mundo: dados,
            inventario: dados.inventario,
            novoSaldo: user.saldo
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao comprar o lote de expansão.' });
    }
});

app.post('/api/world/comprar', checkAuthenticated, async (req, res) => {
    try {
        const itemId = String(req.body.itemId || '');
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const item = WORLD_ITEMS[itemId];
        if (!item) return res.status(400).json({ sucesso: false, mensagem: 'Item inválido.' });
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        // §75: CEO constrói pagando o triplo (sem nível/materiais).
        // Jogador comum pedindo a flag é recusado sem debitar nada.
        const ehCeo = worldEhCeo(req);
        const custoCeo = worldCustoCeoTriplo(itemId);
        const usarTriplo = ehCeo && req.body.ceoTriplo === true && !!custoCeo;
        if (req.body.ceoTriplo === true && !usarTriplo) {
            return res.status(403).json({ sucesso: false, codigo: 'so_ceo', mensagem: 'Construir pagando o triplo é só para o CEO, dono do projeto. Nada foi debitado.' });
        }
        const precoCobrado = usarTriplo ? custoCeo.triploSC : item.preco;

        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        if (!worldLoteLiberado(world, x, y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição fora do seu mapa.' });
        const ocupanteCompra = world.cells.find(c => c.x === x && c.y === y);
        // §59: lote de estrada pura aceita fábrica/loja/casa em cima do
        // asfalto (a estrada vira o piso). Qualquer outro ocupante, ou
        // item que não vai sobre asfalto, recusa sem debitar.
        const sobreEstrada = !!(ocupanteCompra && ocupanteCompra.itemId === 'estrada' && worldPodeSobreEstrada(itemId));
        if (ocupanteCompra && !sobreEstrada) {
            if (ocupanteCompra.itemId === 'estrada') {
                return res.status(400).json({ sucesso: false, codigo: 'sobre_estrada', mensagem: `${item.nome} não vai em cima do asfalto da estrada — só fábricas, lojas e casas podem ser construídas sobre a estrada. Escolha um lote livre.` });
            }
            return res.status(400).json({ sucesso: false, mensagem: 'Este lote já está ocupado.' });
        }
        if (world.level < item.nivelMin && !usarTriplo) return res.status(400).json({ sucesso: false, codigo: 'nivel_insuficiente', ceoTriplo: ehCeo ? custoCeo : undefined, mensagem: `Este item requer nível ${item.nivelMin}. Você está no nível ${world.level}.${ehCeo && custoCeo ? ` Como CEO, você pode construir pagando o triplo: ${custoCeo.triploSC} SC.` : ''}` });
        // Plantas e árvores nascem de semente (reforma das cartas): a compra
        // direta foi substituída pela semente na loja — mesmo preço, e o
        // plantio consome a semente sem cobrar SC extra.
        if (WORLD_ESPECIES[itemId]) {
            const esp = WORLD_ESPECIES[itemId];
            return res.status(400).json({ sucesso: false, mensagem: `${item.nome} agora nasce de semente: compre a Semente de ${WORLD_SEMENTE_NOMES[itemId] || item.nome} na loja (mesmo preço, ${item.preco} SC), plante num lote livre e regue ${esp.regas} vezes em ${esp.dias} dias.` });
        }
        // Animais moram em casas (10/12/2026): a compra direta no mapa foi
        // substituída pela compra DENTRO da casa — o animal não ocupa mais
        // lote próprio. A mensagem diz qual casa comprar. A regra de
        // vizinhança do peixe/tilápia agora vive na casa (Tanque de Peixes,
        // precisaAgua) e é validada abaixo, como para qualquer item.
        if (WORLD_ANIMAIS[itemId]) {
            const tipoCasa = WORLD_ANIMAIS[itemId];
            const casa = WORLD_CASAS_ANIMAIS[tipoCasa];
            return res.status(400).json({ sucesso: false, mensagem: `${item.nome} agora mora num ${casa ? casa.nome : 'casa de animais'}: compre um ${casa ? casa.nome : ''} na loja (aba Construções) e toque nele para comprar.` });
        }
        // §54: reservatório só ao lado da água (8 vizinhos, diagonal
        // conta — a bomba puxa do corpo vizinho). Validado antes do débito.
        if (itemId === 'reservatorio_agua' || itemId === 'irrigacao_automatica') {
            const temAguaPerto = world.cells.some(c => worldEhAgua(c.itemId) &&
                Math.abs(c.x - x) <= 1 && Math.abs(c.y - y) <= 1);
            if (!temAguaPerto) return res.status(400).json({ sucesso: false, codigo: 'precisa_agua', mensagem: `${item.nome} precisa ficar ao lado de um rio ou lago (vale na diagonal) para puxar a água. Nada foi debitado.` });
        }
        if (item.precisaAgua) {
            const vizinhos = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
            const temAgua = world.cells.some(c =>
                (c.itemId === 'rio' || c.itemId === 'lago') &&
                vizinhos.some(([vx, vy]) => vx === c.x && vy === c.y));
            if (!temAgua) return res.status(400).json({ sucesso: false, mensagem: `${item.nome} precisa ficar ao lado de um rio ou lago.` });
        }
        // §45: fabrica/casa so constroi com estrada num lote vizinho
        // (8 vizinhos, diagonal vale). Estrada em si e isentos: qualquer
        // lote livre liberado. Validado ANTES do debito — recusa sem custo.
        if (worldPrecisaEstrada(itemId) && !sobreEstrada && !worldTemEstradaPerto(world.cells, x, y)) {
            return res.status(400).json({ sucesso: false, codigo: 'precisa_estrada', mensagem: worldMensagemEstrada(item.nome) });
        }
        // §55: construção FABRICADA com materiais (Reservatório com
        // Bomba): valida o estoque ANTES de qualquer débito — sem
        // material, recusa dizendo o que falta, quanto tem e onde
        // conseguir cada um. Nada é debitado na recusa.
        const materiaisConstrucao = usarTriplo ? null : worldMateriaisConstrucao(itemId);
        if (materiaisConstrucao) {
            const invAntes = await obterInventarioMundo(req.session.user.id);
            const faltam = worldFaltamMateriais(invAntes, materiaisConstrucao);
            if (faltam.length) {
                const lista = faltam.map(m => `${m.quantidade} ${m.nome} para ${m.uso} (você tem ${m.tem}; consiga em: ${m.fonte})`).join('; ');
                return res.status(400).json({ sucesso: false, codigo: 'faltam_materiais', ceoTriplo: ehCeo ? custoCeo : undefined, mensagem: `${item.nome} é feito com materiais — faltam: ${lista}. Junte os materiais (ou compre no mercado entre jogadores) e toque no lote de novo.${ehCeo && custoCeo ? ` Como CEO, você pode construir sem os materiais pagando o triplo: ${custoCeo.triploSC} SC.` : ''} Nada foi debitado.` });
            }
        }

        // Débito ATÔMICO: só debita se o saldo for suficiente no momento da escrita.
        const debito = await User.updateOne(
            { _id: req.session.user.id, saldo: { $gte: precoCobrado } },
            { $inc: { saldo: -precoCobrado } }
        );
        if (!debito.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: usarTriplo
            ? `Saldo insuficiente! Construir ${item.nome} como CEO custa o triplo: ${precoCobrado} SC (3 x ${custoCeo.baseSC} SC). Nada foi debitado.`
            : materiaisConstrucao
            ? `Saldo insuficiente! A instalação do ${item.nome} custa ${item.preco} SC (mais os materiais).`
            : `Saldo insuficiente! Este item custa ${item.preco} SC.` });
        // §55: consome os materiais (condicional e atômico — se o estoque
        // mudou entre a checagem e aqui, estorna a instalação e recusa).
        if (materiaisConstrucao) {
            const consumiu = await inventarioDebitarCondicional(req.session.user.id,
                materiaisConstrucao.map(m => ({ inventario: m.inventario, chave: m.chave, quantidade: m.quantidade })));
            if (!consumiu) {
                await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: precoCobrado } });
                return res.status(400).json({ sucesso: false, codigo: 'faltam_materiais', mensagem: `Faltam materiais para fazer o ${item.nome} — confira a lista na carta da loja (aba Energia e Água). Nada foi debitado.` });
            }
        }

        let subiu = 0;
        try {
            const agora = new Date();
            const novaCelula = { x, y, itemId, placedAt: agora, lastCollected: agora };
            // §59: construindo sobre o asfalto, a célula da estrada sai
            // e a construção nasce com estradaEmbaixo (piso de asfalto).
            if (sobreEstrada) {
                novaCelula.estradaEmbaixo = true;
                world.cells = world.cells.filter(c => !(c.x === x && c.y === y));
            }
            // Casa de animais: nasce com a lista de moradores vazia — os
            // animais são comprados depois, dentro da casa.
            if (item.casaAnimal) novaCelula.moradores = [];
            if (worldEhAgua(itemId)) novaCelula.aguaLitros = worldCapacidadeLitros(itemId); // §54: nasce cheio
            if (itemId === 'reservatorio_agua') novaCelula.reservatorioLitros = 0;
            world.cells.push(novaCelula);
            world.xp += item.xp;
            world.xpTotal += item.xp;
            subiu = processarSubidaDeNivelMundo(world);
            world.updatedAt = agora;
            await world.save();
        } catch (eSalvar) {
            // Estorna o débito se o mundo não foi salvo (nunca debita sem entregar).
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: precoCobrado } });
            // §55: devolve também os materiais consumidos.
            if (materiaisConstrucao) {
                await inventarioCreditar(req.session.user.id,
                    materiaisConstrucao.map(m => ({ inventario: m.inventario, chave: m.chave, quantidade: m.quantidade })));
            }
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao colocar o item. Seu saldo foi estornado.' });
        }

        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const promessas = [
            new Transaction(usarTriplo
                ? { userId: user._id, tipo: 'Construção CEO SolidWorld', descricao: `CEO construiu ${item.nome} (${x},${y}) pagando o triplo: 3 x ${custoCeo.baseSC} SC${custoCeo.temMateriais ? ` (instalação ${custoCeo.instalacaoSC} + materiais ${custoCeo.valorMateriaisSC})` : ''} — taxa sem retorno (sink)`, valor: -precoCobrado }
                : { userId: user._id, tipo: 'Compra SolidWorld', descricao: `${item.emoji} ${item.nome} (${x},${y})`, valor: -precoCobrado }).save()
        ];
        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += precoCobrado;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidWorld', descricao: `Venda: ${item.nome} (${user.nome})`, valor: precoCobrado }).save());
        }
        await Promise.all(promessas);

        const dados = serializarMundo(world, user.saldo, req);
        // Correção 10/12/2026 (defeito achado no teste com navegador):
        // devolver o inventário junto com o mundo, como /status e /cuidar
        // já fazem — senão o front sobrescreve worldData com um mundo sem
        // inventario e as contagens da tela ficam desatualizadas.
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const msgMateriais = usarTriplo
            ? ` Construído como CEO pagando o triplo: ${precoCobrado} SC (3 x ${custoCeo.baseSC} SC${custoCeo.temMateriais ? ` = instalação ${custoCeo.instalacaoSC} + materiais ${custoCeo.valorMateriaisSC}` : ''}), sem precisar de nível nem materiais.`
            : materiaisConstrucao
            ? ` Feito com ${materiaisConstrucao.map(m => `${m.quantidade} ${worldNomeProdutoServidor(m.chave)}`).join(' + ')} e ${item.preco} SC de instalação.`
            : '';
        const msgNivel = subiu > 0 ? ` 🎉 Você subiu para o nível ${dados.level}!` : '';
        res.json({
            sucesso: true,
            mensagem: `${item.emoji ? item.emoji + ' ' : ''}${item.nome} construído${sobreEstrada ? ' em cima do asfalto da estrada' : ''}! +${item.xp} XP.${msgMateriais}${msgNivel}`,
            subiuNivel: subiu > 0 ? dados.level : 0,
            mundo: dados,
            inventario: dados.inventario,
            novoSaldo: user.saldo
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao comprar o item.' });
    }
});

// =========================================================================
// --- CASAS DE ANIMAIS (10/12/2026) ---
// Comprar um animal DENTRO da casa da espécie dele. Tudo validado no
// servidor: a espécie existe, o jogador tem o nível, a casa no lote (x,y)
// aceita a espécie, há vaga livre e há saldo. Sem casa da espécie, a
// compra é recusada com "Compre um Galinheiro"; sem vaga, com
// "Seu Galinheiro está cheio (10/10)". O animal entra na casa (morador da
// célula) e NÃO cria célula no mapa. O SC vai ao admin, como nas compras.
// =========================================================================
app.post('/api/world/animais/comprar', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const especie = String(req.body.especie || '');
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const animal = WORLD_ITEMS[especie];
        const tipoCasa = WORLD_ANIMAIS[especie];
        if (!animal || !tipoCasa) return res.status(400).json({ sucesso: false, mensagem: 'Animal inválido.' });
        // Reprodução (§46): sexo escolhido na compra nas 8 espécies de
        // corte (mesmo preço macho/fêmea). Sem enviar, FÊMEA (mantém o
        // comportamento antigo: ovo/leite). Sexo inválido ou espécie sem
        // macho/fêmea no jogo: recusa clara, sem débito.
        const sexoPedido = worldNormalizarSexo(req.body.sexo);
        if (sexoPedido === 'invalido') return res.status(400).json({ sucesso: false, mensagem: 'Sexo inválido — envie "femea" ou "macho".' });
        if (sexoPedido && !WORLD_REPRODUCAO[especie]) return res.status(400).json({ sucesso: false, mensagem: `${animal.nome} não tem macho e fêmea no SolidWorld — só os animais de corte (galinha, pato, peru, coelho, porco, cabra, ovelha e vaca) têm.` });
        const sexo = WORLD_REPRODUCAO[especie] ? (sexoPedido || 'femea') : null;
        const nomeAnimal = worldNomeAnimalSexo(especie, sexo);
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const casaDef = WORLD_CASAS_ANIMAIS[tipoCasa];
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        if (world.level < animal.nivelMin) return res.status(400).json({ sucesso: false, mensagem: `${animal.nome} requer nível ${animal.nivelMin}. Você está no nível ${world.level}.` });
        // A casa no lote (x,y) precisa ser da espécie do animal.
        const casaCelula = world.cells.find(c => c.x === x && c.y === y);
        const casaItem = casaCelula ? WORLD_ITEMS[casaCelula.itemId] : null;
        const casaCerta = !!(casaCelula && casaItem && casaItem.casaAnimal === tipoCasa);
        if (!casaCerta) {
            const temCasaDaEspecie = world.cells.some(c => {
                const it = WORLD_ITEMS[c.itemId];
                return it && it.casaAnimal === tipoCasa;
            });
            if (!temCasaDaEspecie) return res.status(400).json({ sucesso: false, mensagem: `Compre um ${casaDef.nome} para criar ${WORLD_ANIMAL_PLURAL[especie] || animal.nome}.` });
            return res.status(400).json({ sucesso: false, mensagem: `Toque num ${casaDef.nome} com vaga livre para comprar ${animal.nome}.` });
        }
        const capacidade = casaItem.capacidade || 0;
        const total = (casaCelula.moradores || []).length;
        if (total >= capacidade) return res.status(400).json({ sucesso: false, mensagem: `Seu ${casaDef.nome} está cheio (${total}/${capacidade}). Compre um ${casaDef.nome} maior ou outro ${casaDef.nome}.` });

        // Débito ATÔMICO: só debita se o saldo for suficiente no momento da escrita.
        const debito = await User.updateOne(
            { _id: req.session.user.id, saldo: { $gte: animal.preco } },
            { $inc: { saldo: -animal.preco } }
        );
        if (!debito.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! ${animal.nome} custa ${animal.preco} SC.` });

        let subiu = 0;
        try {
            const agora = new Date();
            if (!casaCelula.moradores) casaCelula.moradores = [];
            casaCelula.moradores.push({ especie, sexo, compradoEm: agora, lastCollected: agora });
            world.xp += animal.xp;
            world.xpTotal += animal.xp;
            subiu = processarSubidaDeNivelMundo(world);
            world.updatedAt = agora;
            await world.save();
        } catch (eSalvar) {
            // Estorna o débito se o mundo não foi salvo (nunca debita sem entregar).
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: animal.preco } });
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao abrigar o animal. Seu saldo foi estornado.' });
        }

        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const promessas = [
            new Transaction({ userId: user._id, tipo: 'Compra Animal SolidWorld', descricao: `${animal.emoji} ${nomeAnimal} no ${casaDef.nome} (${x},${y})`, valor: -animal.preco }).save()
        ];
        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += animal.preco;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidWorld', descricao: `Venda: ${nomeAnimal} (${user.nome})`, valor: animal.preco }).save());
        }
        await Promise.all(promessas);

        const dados = serializarMundo(world, user.saldo, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const msgNivel = subiu > 0 ? ` Você subiu para o nível ${dados.level}!` : '';
        res.json({
            sucesso: true,
            mensagem: `${animal.emoji} ${nomeAnimal} agora mora no seu ${casaDef.nome}! +${animal.xp} XP.${msgNivel}`,
            subiuNivel: subiu > 0 ? dados.level : 0,
            mundo: dados,
            inventario: dados.inventario,
            novoSaldo: user.saldo,
            animal: { especie, sexo, nome: nomeAnimal, preco: animal.preco },
            casa: { x, y, total: total + 1, capacidade }
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao comprar o animal.' });
    }
});

// =========================================================================
// --- CADEIAS DE PRODUÇÃO — PARTE 1 (10/12/2026) ---
// Alimentar / dar água aos animais. Rota ÚNICA com ação (em vez de duas
// rotas separadas, para não duplicar a validação): POST
// /api/world/animais/cuidar { x, y, acao: 'alimentar'|'dar-agua',
// moradorIdx?, todos? }.
// - casa (x,y): moradorIdx = índice do morador na casa; todos=true alimenta
//   ou dá água a todos os moradores que ainda precisam neste ciclo.
// - animal antigo solto no mapa (célula própria): sem moradorIdx/todos.
// - 1 comida do inventário por animal alimentado; 1 água por animal com sede.
// - recusa sem a ração DA ESPÉCIE, citando o nome dela e onde produzir
//   ("Falta Ração de Pato no inventário para alimentar Pato — produza...");
//   estoque legado genérico (racao/feno) é aceito e consumido primeiro.
//   Recusa se o
//   animal já foi alimentado ou já recebeu água neste ciclo.
// - débito condicional do inventário (atômico) + marcação de
//   alimentadoEm/aguaEm no servidor; se a gravação do mundo falhar, o
//   insumo é devolvido. O servidor é a fonte da verdade — nunca confie
//   no cliente. A comida/água é debitada AQUI, não na colheita.
// =========================================================================
app.post('/api/world/animais/cuidar', checkAuthenticated, async (req, res) => {
    try {
        const acao = String(req.body.acao || '');
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const todos = req.body.todos === true;
        const moradorIdx = (req.body.moradorIdx !== undefined && req.body.moradorIdx !== null) ? parseInt(req.body.moradorIdx, 10) : null;
        if (acao !== 'alimentar' && acao !== 'dar-agua') return res.status(400).json({ sucesso: false, mensagem: 'Ação inválida (use alimentar ou dar-agua).' });
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const agora = Date.now();
        // Alvos: moradores da casa (um ou todos) ou o animal solto na célula.
        let alvos = []; // [{ estado, nome, especie }]
        let ehCasa = false;
        const casaItem = WORLD_ITEMS[celula.itemId];
        if (casaItem && casaItem.casaAnimal) {
            ehCasa = true;
            const moradores = celula.moradores || [];
            if (!moradores.length) return res.status(400).json({ sucesso: false, mensagem: 'Esta casa ainda não tem moradores. Compre um animal no painel da casa.' });
            if (todos) {
                alvos = moradores.map((m, idx) => ({ estado: m, nome: worldNomeAnimalSexo(m.especie, m.sexo), especie: m.especie, idx }));
            } else {
                if (!Number.isInteger(moradorIdx) || moradorIdx < 0 || moradorIdx >= moradores.length) return res.status(400).json({ sucesso: false, mensagem: 'Animal não encontrado nesta casa.' });
                const m = moradores[moradorIdx];
                alvos = [{ estado: m, nome: worldNomeAnimalSexo(m.especie, m.sexo), especie: m.especie, idx: moradorIdx }];
            }
        } else if (WORLD_ANIMAIS[celula.itemId]) {
            if (todos || moradorIdx !== null) return res.status(400).json({ sucesso: false, mensagem: 'Este animal mora solto no mapa — cuide de um de cada vez, sem "todos".' });
            alvos = [{ estado: celula, nome: worldNomeAnimalSexo(celula.itemId, celula.sexo), especie: celula.itemId, idx: null }];
        } else {
            return res.status(400).json({ sucesso: false, mensagem: 'Este lote não tem animal para alimentar.' });
        }
        // Quem ainda precisa, neste ciclo?
        const campo = acao === 'alimentar' ? 'alimentadoEm' : 'aguaEm';
        let pendentes = [];
        let jaProntos = 0;
        let semInsumo = 0; // §51: "todos" parcial (ex.: 5 galinhas, 4 rações antigas)
        for (const a of alvos) {
            const est = worldEstadoAnimal(a.estado, agora);
            const ja = acao === 'alimentar' ? est.alimentado : est.comAgua;
            if (ja) jaProntos++;
            else pendentes.push(a);
        }
        if (!pendentes.length) {
            if (todos) return res.status(400).json({ sucesso: false, mensagem: acao === 'alimentar' ? 'Todos os animais desta casa já foram alimentados neste ciclo.' : 'Todos os animais desta casa já receberam água neste ciclo.' });
            return res.status(400).json({ sucesso: false, mensagem: acao === 'alimentar' ? 'Este animal já foi alimentado neste ciclo.' : 'Este animal já recebeu água neste ciclo.' });
        }
        // Débito do inventário: 1 comida por animal ou 1 água por animal.
        // Ração própria por animal (15/12/2026): cada espécie come a SUA
        // ração; o estoque legado genérico (racao/feno antigos) é aceito
        // e consumido ANTES da própria (migração segura, estoque finito).
        // Casa mista (curral vaca+cabra, viveiro pato+peru, tanque
        // peixe+tilápia): a alocação é por animal, sobre uma cópia local
        // do inventário; o débito real continua condicional/atômico.
        const inv = await obterInventarioMundo(req.session.user.id);
        const needs = [];
        if (acao === 'alimentar') {
            const estoque = { ...(inv.produtos && inv.produtos.toObject ? inv.produtos.toObject() : inv.produtos || {}) };
            const porChave = {};
            const faltas = [];
            for (const a of pendentes) {
                const cfg = WORLD_ALIMENTACAO_ANIMAIS[a.especie];
                if (!cfg) return res.status(400).json({ sucesso: false, mensagem: `Não há comida definida para ${a.nome}.` });
                let restante = cfg.comida.quantidade;
                for (const chave of [cfg.legado, cfg.comida.chave]) {
                    if (!chave || restante <= 0) continue;
                    const usar = Math.min(restante, estoque[chave] || 0);
                    if (usar > 0) {
                        estoque[chave] -= usar;
                        restante -= usar;
                        porChave[chave] = (porChave[chave] || 0) + usar;
                    }
                }
                if (restante > 0) faltas.push({ animal: a, cfg, restante });
            }
            if (faltas.length && todos && faltas.length < pendentes.length) {
                // §51: alimenta quem dá com o estoque que há (legado
                // primeiro) em vez de travar todos — 5 galinhas com 4
                // rações antigas alimentam 4; a 5ª espera mais ração.
                const sem = new Set(faltas.map(f => f.animal));
                semInsumo = faltas.length;
                pendentes = pendentes.filter(a => !sem.has(a));
            } else if (faltas.length) {
                const f = faltas[0];
                const nomeComida = WORLD_ALIMENTO_NOMES[f.cfg.comida.chave] || f.cfg.comida.chave;
                const temPropria = (inv.produtos && inv.produtos[f.cfg.comida.chave]) || 0;
                const temLegado = f.cfg.legado ? ((inv.produtos && inv.produtos[f.cfg.legado]) || 0) : 0;
                const detalheLegado = f.cfg.legado ? ` + ${temLegado} ${WORLD_ALIMENTO_NOMES[f.cfg.legado] || f.cfg.legado}` : '';
                return res.status(400).json({ sucesso: false, mensagem: `Falta ${nomeComida} no inventário para alimentar ${f.animal.nome} — ${worldDicaAlimento(f.cfg.comida.chave)}. (você tem ${temPropria} ${nomeComida}${detalheLegado}, faltam ${f.restante})` });
            }
            for (const [chave, quantidade] of Object.entries(porChave)) needs.push({ inventario: 'produtos', chave, quantidade });
        } else {
            const tem = (inv.recursos && inv.recursos.agua) || 0;
            if (todos && tem >= 1 && tem < pendentes.length) {
                semInsumo = pendentes.length - tem;
                pendentes = pendentes.slice(0, tem);
            }
            needs.push({ inventario: 'recursos', chave: 'agua', quantidade: pendentes.length });
            if (tem < pendentes.length) {
                return res.status(400).json({ sucesso: false, mensagem: `Falta água no inventário (você tem ${tem}, precisa de ${pendentes.length}). Colha água de um rio ou lago, ou volte amanhã para o bônus diário de ${WORLD_AGUA_BONUS_DIARIO} águas.` });
            }
        }
        const debitou = await inventarioDebitarCondicional(req.session.user.id, needs);
        if (!debitou) return res.status(400).json({ sucesso: false, mensagem: 'Insumos insuficientes no inventário.' });
        // Marca os animais e salva; se falhar, devolve o insumo.
        try {
            const agoraData = new Date();
            for (const a of pendentes) a.estado[campo] = agoraData;
            world.updatedAt = agoraData;
            await world.save();
        } catch (eSalvar) {
            await inventarioCreditar(req.session.user.id, needs);
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao cuidar do animal. Seus insumos foram devolvidos.' });
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        const invApos = await obterInventarioMundo(req.session.user.id);
        dados.inventario = serializarInventario(invApos);
        const n = pendentes.length;
        const nomes = [...new Set(pendentes.map(a => a.nome))].join(', ');
        const verbo = acao === 'alimentar' ? `Você alimentou ${nomes} (${n} ${n === 1 ? 'animal' : 'animais'})` : `Você deu água para ${nomes} (${n} ${n === 1 ? 'animal' : 'animais'})`;
        const extraParcial = semInsumo > 0 ? ` ${semInsumo} ficou(aram) sem ${acao === 'alimentar' ? 'ração' : 'água'} — ${acao === 'alimentar' ? 'produza mais ração no Moinho/Celeiro/Fábrica de Rações ou compre no mercado' : 'colha água de um rio ou lago'} e tente de novo.` : '';
        const extra = jaProntos > 0 ? ` ${jaProntos} já ${acao === 'alimentar' ? 'estava(m) alimentado(s)' : 'tinha(m) água'} neste ciclo.` : '';
        const faltaTempo = pendentes.some(a => !worldEstadoAnimal(a.estado, agora).cicloPronto);
        res.json({
            sucesso: true,
            mensagem: `${verbo}.${extra}${extraParcial}${faltaTempo ? ' Aguarde o ciclo de 24h para colher.' : ' Pronto para colher!'}`,
            mundo: dados,
            inventario: dados.inventario,
            atendidos: n,
            consumidos: needs,
            jaProntos,
            semInsumo
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao cuidar do animal.' });
    }
});

// Trava por usuário da colheita: dois cliques/requisições simultâneos do
// mesmo jogador entram em fila; a segunda só roda depois da primeira e
// encontra o estado já atualizado (planta removida/lote livre), sem
// colheita duplicada nem crédito dobrado.
const worldColheitaTravas = new Map();
function worldTravaColheita(req, res, next) {
    const chave = String(req.session.user.id);
    const anterior = worldColheitaTravas.get(chave) || Promise.resolve();
    let liberar;
    const atual = new Promise(resolve => { liberar = resolve; });
    const fila = anterior.then(() => atual);
    worldColheitaTravas.set(chave, fila);
    anterior.then(() => {
        let liberou = false;
        const soltar = () => {
            if (liberou) return;
            liberou = true;
            liberar();
            if (worldColheitaTravas.get(chave) === fila) worldColheitaTravas.delete(chave);
        };
        res.once('finish', soltar);
        res.once('close', soltar);
        next();
    });
}

app.post('/api/world/colher', checkAuthenticated, worldTravaColheita, async (req, res) => {    try {
        const tudo = req.body.tudo === true;
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const agora = Date.now();

        // Pronto para colher (worldCelulaPronta): planta nascida de semente
        // pelo crescimento (dias + regas, sem ciclo extra de 24h); planta
        // do kit/legada e demais itens pelo ciclo de 24h; animais
        // (moradores ou soltos) alimentados + com água neste ciclo.
        // Unidades colhíveis: cada célula produtora pronta E cada MORADOR
        // pronto de uma casa de animais. O teto diário de 100 SC e o XP
        // (+5 por unidade) valem iguais. Planta de espécie de semente é
        // colheita FINAL: sai do lote (lote livre) e rende +1 semente da
        // espécie no inventário; animais/construções reiniciam o ciclo.
        let unidades = [];
        // Animais com o ciclo de 24h cumprido mas sem comida ou sem água:
        // não entram nas unidades e, no "colher tudo", viram um aviso.
        let pendentesFome = 0, pendentesSede = 0;
        for (const c of world.cells) {
            const item = WORLD_ITEMS[c.itemId];
            if (!item) continue;
            if (item.casaAnimal) {
                (c.moradores || []).forEach((m, idx) => {
                    const est = worldEstadoAnimal(m, agora);
                    if (est.pronto) {
                        const a = WORLD_ITEMS[m.especie] || {};
                        // §46: ovo/leite só da fêmea, chocando sem ovo de
                        // consumo; lã/banha dos dois sexos; SC sempre.
                        unidades.push({ celula: c, moradorIdx: idx, itemId: m.especie, producao: a.producao || 0, producaoRecurso: worldProducaoRecursoAnimal(m.especie, m.sexo, m.gestacao) });
                    } else if (est.cicloPronto && est.adulto) {
                        if (est.estado === 'fome') pendentesFome++;
                        else if (est.estado === 'sede') pendentesSede++;
                    }
                });
            } else if (((item.producao || 0) > 0 || !!item.producaoRecurso)) {
                if (worldCelulaPronta(c, agora)) {
                    // Economia fase 2 (§44): plantação adubada rende +50%
                    // do produto/recurso na colheita final (SC e semente
                    // inalterados — teto diário e tesouraria intactos).
                    const bonus = (worldEhPlantaSemente(c.itemId) && item.producaoRecurso) ? worldBonusAdubo(c) : null;
                    // §46: animal solto rende produto conforme o sexo
                    // (migração = fêmea, produção intacta).
                    const recBase = WORLD_ANIMAIS[c.itemId] ? worldProducaoRecursoAnimal(c.itemId, c.sexo, null) : item.producaoRecurso;
                    const recColheita = recBase
                        ? { ...recBase, quantidade: recBase.quantidade + (bonus ? bonus.quantidade : 0) }
                        : null;
                    unidades.push({ celula: c, moradorIdx: null, itemId: c.itemId, producao: item.producao || 0, producaoRecurso: recColheita, plantaSemente: worldEhPlantaSemente(c.itemId), sementeId: worldEhPlantaSemente(c.itemId) ? 'semente_' + c.itemId : null, bonusAdubo: bonus });
                } else if (WORLD_ANIMAIS[c.itemId]) {
                    const est = worldEstadoAnimal(c, agora);
                    if (est.cicloPronto && est.adulto) {
                        if (est.estado === 'fome') pendentesFome++;
                        else if (est.estado === 'sede') pendentesSede++;
                    }
                }
            }
        }
        if (!tudo) {
            unidades = unidades.filter(u => u.celula.x === x && u.celula.y === y);
            if (!unidades.length) {
                const alvo = world.cells.find(c => c.x === x && c.y === y);
                if (!alvo) {
                    return res.status(400).json({ sucesso: false, mensagem: 'Este lote já está livre — não há nada para colher aqui. Plante uma semente para começar uma nova plantação.' });
                }
                const plantioAlvo = worldCalcularPlantio(alvo, agora);
                if (plantioAlvo && !plantioAlvo.pronta) {
                    return res.status(400).json({ sucesso: false, mensagem: `Esta planta ainda está crescendo (estágio ${plantioAlvo.estagio}/3 — faltam ${plantioAlvo.diasRestantes} ${plantioAlvo.diasRestantes === 1 ? 'dia' : 'dias'} e ${plantioAlvo.regasRestantes} ${plantioAlvo.regasRestantes === 1 ? 'rega' : 'regas'}). Regue quando precisar e aguarde.` });
                }
                const casaAlvo = alvo ? worldCasaInfo(alvo, agora) : null;
                if (casaAlvo) {
                    if (casaAlvo.total === 0) return res.status(400).json({ sucesso: false, mensagem: `Este ${casaAlvo.nome} ainda não tem moradores. Compre um animal no painel da casa.` });
                    // Diz exatamente o que falta: jovem, fome, sede ou tempo.
                    const estadosCasa = (alvo.moradores || []).map(m => ({ m, est: worldEstadoAnimal(m, agora) }));
                    const jovemCasa = estadosCasa.find(({ est }) => est.jovem);
                    if (jovemCasa && estadosCasa.every(({ est }) => est.jovem)) {
                        const faltaH = Math.max(1, Math.ceil((worldAnimalAdultoEm(jovemCasa.m) - agora) / (60 * 60 * 1000)));
                        return res.status(400).json({ sucesso: false, mensagem: `${worldNomeAnimalSexo(jovemCasa.m.especie, jovemCasa.m.sexo)} ainda é filhote — só produz depois de adulto (24h na casa, faltam ${faltaH}h). Alimente e dê água para preparar o primeiro ciclo.` });
                    }
                    const primeiroFalta = estadosCasa
                        .find(({ est }) => est.estado === 'fome' || est.estado === 'sede');
                    if (primeiroFalta) {
                        const nomeAnimal = worldNomeAnimalSexo(primeiroFalta.m.especie, primeiroFalta.m.sexo);
                        return res.status(400).json({ sucesso: false, mensagem: worldMensagemFaltaAnimal(nomeAnimal, primeiroFalta.m.especie, primeiroFalta.est) });
                    }
                    return res.status(400).json({ sucesso: false, mensagem: `Nenhum animal pronto para colher neste ${casaAlvo.nome} — a produção leva 24h.` });
                }
                // Planta do kit/legada (sem plantadoEm): madura, mas a
                // colheita final ainda espera o ciclo de 24h.
                if (worldEhPlantaSemente(alvo.itemId) && !plantioAlvo) {
                    const faltaMs = Math.max(0, new Date(alvo.lastCollected).getTime() + WORLD_HARVEST_CYCLE_MS - agora);
                    const faltaH = Math.ceil(faltaMs / (60 * 60 * 1000));
                    return res.status(400).json({ sucesso: false, mensagem: `Esta planta madura ainda não está pronta para a colheita final — fica pronta em ${faltaH}h. Ao colher, você ganha +1 ${worldNomeSemente(alvo.itemId)} e o lote fica livre.` });
                }
                // Animal antigo solto no mapa: mesma mensagem específica.
                if (alvo && WORLD_ANIMAIS[alvo.itemId]) {
                    const estAlvo = worldEstadoAnimal(alvo, agora);
                    if (estAlvo.jovem) {
                        const faltaH = Math.max(1, Math.ceil((worldAnimalAdultoEm(alvo) - agora) / (60 * 60 * 1000)));
                        return res.status(400).json({ sucesso: false, mensagem: `${worldNomeAnimalSexo(alvo.itemId, alvo.sexo)} ainda é filhote — só produz depois de adulto (24h, faltam ${faltaH}h).` });
                    }
                    const msgFalta = worldMensagemFaltaAnimal(worldNomeAnimalSexo(alvo.itemId, alvo.sexo), alvo.itemId, estAlvo);
                    if (msgFalta) return res.status(400).json({ sucesso: false, mensagem: msgFalta });
                }
                if (alvo && worldEhAgua(alvo.itemId) && worldLitrosCelula(alvo) <= 0) {
                    return res.status(400).json({ sucesso: false, mensagem: 'Este lote de água secou (0 litros). Recarregue o corpo d\'água pagando a taxa no balão antes de secar da próxima vez, ou construa outro rio/lago.' });
                }
                return res.status(400).json({ sucesso: false, mensagem: 'Nada pronto para colher neste lote.' });
            }
        }
        if (!unidades.length) return res.status(400).json({ sucesso: false, mensagem: 'Nada pronto para colher agora. A produção leva 24h.' });

        // Teto diário de colheita (soma das colheitas de hoje no extrato).
        const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
        const colhidoHojeAgg = await Transaction.aggregate([
            { $match: { userId: world.userId, tipo: 'Colheita SolidWorld', valor: { $gt: 0 }, data: { $gte: inicioDia } } },
            { $group: { _id: null, total: { $sum: '$valor' } } }
        ]);
        let restanteTeto = WORLD_DAILY_HARVEST_CAP_SC - (((colhidoHojeAgg[0] && colhidoHojeAgg[0].total) || 0));
        if (restanteTeto <= 0) return res.status(400).json({ sucesso: false, mensagem: `Você já atingiu o teto diário de colheita (${WORLD_DAILY_HARVEST_CAP_SC} SC). Volte amanhã!` });

        // Coleta unidade a unidade até o teto; o que não couber fica pronto para depois.
        const colhidos = [];
        let totalSC = 0;
        for (const u of unidades) {
            if (totalSC + u.producao > restanteTeto) continue;
            colhidos.push(u);
            totalSC += u.producao;
        }
        if (!colhidos.length) return res.status(400).json({ sucesso: false, mensagem: `O teto diário de colheita (${WORLD_DAILY_HARVEST_CAP_SC} SC) não permite colher agora.` });

        // Créditos de inventário da colheita: recurso/produto da produção
        // + 1 semente da própria espécie por planta colhida (colheita
        // final). Não são SC, não consomem o teto diário e a semente não
        // envolve a tesouraria. Itens com producao 0 e producaoRecurso
        // (trigo, minas) colhem SÓ recurso (+ semente, se for planta).
        const creditosRecurso = [];
        const sementesGanhas = [];
        for (const u of colhidos) {
            if (u.producaoRecurso) {
                creditosRecurso.push({ inventario: u.producaoRecurso.inventario, chave: u.producaoRecurso.chave, quantidade: u.producaoRecurso.quantidade });
            }
            if (u.plantaSemente && u.sementeId) {
                const creditoSemente = { inventario: 'produtos', chave: u.sementeId, quantidade: 1 };
                creditosRecurso.push(creditoSemente);
                sementesGanhas.push({ sementeId: u.sementeId, itemId: u.itemId, nome: worldNomeSemente(u.itemId), quantidade: 1, x: u.celula.x, y: u.celula.y });
            }
        }
        const plantasColhidas = colhidos.filter(u => u.plantaSemente);
        const bonusAduboColhidos = colhidos.filter(u => u.bonusAdubo)
            .map(u => ({ x: u.celula.x, y: u.celula.y, itemId: u.itemId, chave: u.bonusAdubo.chave, quantidade: u.bonusAdubo.quantidade }));
        const lotesLivres = plantasColhidas.map(u => ({ x: u.celula.x, y: u.celula.y, itemId: u.itemId, sementeId: u.sementeId }));
        // (Parte 1 das cadeias) A galinha NÃO consome mais ração na
        // colheita: a ração foi consumida ao alimentar (1 ração + 1 água
        // por ciclo), e os +2 ovos vêm do producaoRecurso da galinha
        // (WORLD_ITEMS), como nos demais animais. A colheita não debita
        // mais nada do inventário — só credita SC (tesouraria) e recursos.

        // A produção é paga com o saldo do admin (nunca cria SC do nada).
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        if (user.email !== ADMIN_EMAIL && (!admin || admin.saldo < totalSC)) {
            return res.status(400).json({ sucesso: false, mensagem: 'O cofre de recompensas está sem saldo no momento. Tente mais tarde!' });
        }

        const agoraData = new Date();
        // Morador/animal/construção: o ciclo recomeça. Planta de espécie
        // de semente: colheita final — a célula SAI do mapa e o lote fica
        // livre para uma nova plantação (nada de ciclos eternos).
        const lotesPlantasColhidas = new Set(plantasColhidas.map(u => `${u.celula.x},${u.celula.y}`));
        for (const u of colhidos) {
            if (u.moradorIdx !== null && u.moradorIdx !== undefined) u.celula.moradores[u.moradorIdx].lastCollected = agoraData;
            else if (!u.plantaSemente) u.celula.lastCollected = agoraData;
        }
        if (lotesPlantasColhidas.size) {
            world.cells = world.cells.filter(c => !lotesPlantasColhidas.has(`${c.x},${c.y}`));
        }
        // §54: coleta manual debita 1 litro do lote de rio/lago; zerou,
        // o lote seca e volta a ser terra livre.
        const lotesSecos = [];
        for (const u of colhidos) {
            if (worldEhAgua(u.itemId)) u.celula.aguaLitros = Math.max(0, worldLitrosCelula(u.celula) - 1);
        }
        lotesSecos.push(...worldSecarLotesAgua(world));
        const xpGanho = colhidos.length * WORLD_HARVEST_XP;
        world.xp += xpGanho;
        world.xpTotal += xpGanho;
        processarSubidaDeNivelMundo(world);
        world.totalHarvestedSC += totalSC;
        world.updatedAt = agoraData;
        await world.save();

        user.saldo += totalSC;
        const promessas = [user.save()];
        // Extrato de SC só quando há SC colhido (colheita só de recurso não gera lançamento).
        if (totalSC > 0) {
            promessas.push(new Transaction({ userId: user._id, tipo: 'Colheita SolidWorld', descricao: `Colheita de ${colhidos.length} ${colhidos.length === 1 ? 'item' : 'itens'}`, valor: totalSC }).save());
        }
        if (admin && user.email !== ADMIN_EMAIL && totalSC > 0) {
            admin.saldo -= totalSC;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Pagamento Colheita SolidWorld', descricao: `Para ${user.nome} (${colhidos.length} itens)`, valor: -totalSC }).save());
        }
        await Promise.all(promessas);
        // Aplica os créditos de inventário da colheita (só créditos — a
        // colheita não consome mais nada do inventário, ver acima).
        if (creditosRecurso.length) await inventarioCreditar(world.userId, creditosRecurso);

        const dados = serializarMundo(world, user.saldo, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const creditosSemSemente = creditosRecurso.filter(r => !String(r.chave).startsWith('semente_'));
        const resumoRecursos = creditosSemSemente.length
            ? ' Recursos: ' + creditosSemSemente.map(r => `+${r.quantidade} ${worldNomeProdutoServidor(r.chave)}`).join(', ') + '.'
            : '';
        const resumoSementes = sementesGanhas.length
            ? ' Semente da colheita no inventário: ' + sementesGanhas.map(sg => `+1 ${sg.nome}`).join(', ') + '.'
            : '';
        const resumoLotes = lotesLivres.length
            ? (lotesLivres.length === 1
                ? ' O lote ficou livre para uma nova plantação.'
                : ` Os ${lotesLivres.length} lotes das plantas ficaram livres para novas plantações.`)
            : '';
        // No "colher tudo", avisa quantos animais ficaram de fora por
        // falta de comida ou de água (eles não morrem — só não produzem).
        const avisoSecos = lotesSecos.length
            ? ` ${lotesSecos.length === 1 ? 'O lote de água secou e voltou a ser terra livre' : `${lotesSecos.length} lotes de água secaram e voltaram a ser terra livre`} — recarregue antes de secar ou construa outro rio/lago.`
            : '';
        const avisoPendentes = (tudo && (pendentesFome > 0 || pendentesSede > 0))
            ? ` ${pendentesFome > 0 ? `${pendentesFome} ${pendentesFome === 1 ? 'animal está' : 'animais estão'} com fome` : ''}${pendentesFome > 0 && pendentesSede > 0 ? ' e ' : ''}${pendentesSede > 0 ? `${pendentesSede} ${pendentesSede === 1 ? 'animal está' : 'animais estão'} com sede` : ''} — alimente e dê água para colherem no próximo ciclo.`
            : '';
        // Sem ícone fixo no texto (antes era um trigo 🌾 para qualquer
        // colheita — até água): o front desenha o sprite do que foi
        // colhido a partir de recursosColhidos/totalSC desta resposta.
        res.json({
            sucesso: true,
            mensagem: `Você colheu ${colhidos.length} ${colhidos.length === 1 ? 'item' : 'itens'} e ganhou +${totalSC} SC e +${xpGanho} XP!${resumoRecursos}${resumoSementes}${resumoLotes}${avisoSecos}${avisoPendentes}`,
            mundo: dados, inventario: dados.inventario, novoSaldo: user.saldo, totalSC, itensColhidos: colhidos.length,
            recursosColhidos: creditosRecurso, plantasColhidas: plantasColhidas.length,
            sementesGanhas, lotesLivres, lotesSecos, bonusAdubo: bonusAduboColhidos
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao colher a produção.' });
    }
});



// =========================================================================
// --- COLHER TUDO (§70, 20/12/2026, pedido do Amaury) ---
// POST /api/world/colher-tudo — um toque coleta TUDO que estiver pronto
// na cidade: plantações prontas (semente devolvida, lote liberado),
// produção dos animais, construções de ciclo (rio/solar/minas...),
// produções de fábrica prontas, aluguel dos moradores, água guardada
// do reservatório, resíduos coletáveis e juros do Banco. Cada categoria
// segue EXATAMENTE a regra da sua coleta individual (tetos diários de
// colheita/aluguel, tesouraria do CEO, XP); o que não couber no teto ou
// na tesouraria FICA pronto e o resumo avisa. Nada é criado do nada:
// SC só sai do saldo do admin/tesouraria, com Transaction.
// =========================================================================
app.post('/api/world/colher-tudo', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const agora = Date.now();
        const agoraData = new Date();
        const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const ehAdmin = user && user.email === ADMIN_EMAIL;

        const creditos = [];           // inventário (recursos/produtos/sementes)
        const partes = [];             // resumo por categoria
        const ficaram = [];            // o que ficou pronto e por quê
        let xpTotal = 0;
        let scTotal = 0;

        // ---- 1) Colheita (plantas, animais, ciclo) — mesma regra do
        // /colher com tudo:true, mas parcial: unidade que não couber no
        // teto do dia ou no saldo do admin fica pronta para depois.
        const unidades = [];
        let pendentesFome = 0, pendentesSede = 0;
        for (const c of world.cells) {
            const item = WORLD_ITEMS[c.itemId];
            if (!item) continue;
            if (item.casaAnimal) {
                (c.moradores || []).forEach((m, idx) => {
                    const est = worldEstadoAnimal(m, agora);
                    if (est.pronto) {
                        const a = WORLD_ITEMS[m.especie] || {};
                        unidades.push({ celula: c, moradorIdx: idx, itemId: m.especie, producao: a.producao || 0, producaoRecurso: worldProducaoRecursoAnimal(m.especie, m.sexo, m.gestacao) });
                    } else if (est.cicloPronto && est.adulto) {
                        if (est.estado === 'fome') pendentesFome++;
                        else if (est.estado === 'sede') pendentesSede++;
                    }
                });
            } else if ((item.producao || 0) > 0 || !!item.producaoRecurso) {
                if (worldCelulaPronta(c, agora)) {
                    const bonus = (worldEhPlantaSemente(c.itemId) && item.producaoRecurso) ? worldBonusAdubo(c) : null;
                    const recBase = WORLD_ANIMAIS[c.itemId] ? worldProducaoRecursoAnimal(c.itemId, c.sexo, null) : item.producaoRecurso;
                    const recColheita = recBase ? { ...recBase, quantidade: recBase.quantidade + (bonus ? bonus.quantidade : 0) } : null;
                    unidades.push({ celula: c, moradorIdx: null, itemId: c.itemId, producao: item.producao || 0, producaoRecurso: recColheita, plantaSemente: worldEhPlantaSemente(c.itemId), sementeId: worldEhPlantaSemente(c.itemId) ? 'semente_' + c.itemId : null, bonusAdubo: bonus });
                } else if (WORLD_ANIMAIS[c.itemId]) {
                    const est = worldEstadoAnimal(c, agora);
                    if (est.cicloPronto && est.adulto) {
                        if (est.estado === 'fome') pendentesFome++;
                        else if (est.estado === 'sede') pendentesSede++;
                    }
                }
            }
        }
        const colhidoHojeAgg = await Transaction.aggregate([
            { $match: { userId: world.userId, tipo: 'Colheita SolidWorld', valor: { $gt: 0 }, data: { $gte: inicioDia } } },
            { $group: { _id: null, total: { $sum: '$valor' } } }
        ]);
        let restanteTetoColheita = WORLD_DAILY_HARVEST_CAP_SC - (((colhidoHojeAgg[0] && colhidoHojeAgg[0].total) || 0));
        let saldoAdmin = admin ? admin.saldo : 0;
        const colhidos = [];
        let scColheita = 0, ficaramColheita = 0;
        for (const u of unidades) {
            if (u.producao > restanteTetoColheita || (!ehAdmin && u.producao > saldoAdmin)) { ficaramColheita++; continue; }
            colhidos.push(u);
            scColheita += u.producao;
            restanteTetoColheita -= u.producao;
            if (!ehAdmin) saldoAdmin -= u.producao;
        }
        const sementesGanhas = [];
        const bonusAduboColhidos = [];
        for (const u of colhidos) {
            if (u.producaoRecurso) creditos.push({ inventario: u.producaoRecurso.inventario, chave: u.producaoRecurso.chave, quantidade: u.producaoRecurso.quantidade });
            if (u.plantaSemente && u.sementeId) {
                creditos.push({ inventario: 'produtos', chave: u.sementeId, quantidade: 1 });
                sementesGanhas.push({ sementeId: u.sementeId, itemId: u.itemId, nome: worldNomeSemente(u.itemId), quantidade: 1, x: u.celula.x, y: u.celula.y });
            }
            if (u.bonusAdubo) bonusAduboColhidos.push({ x: u.celula.x, y: u.celula.y, itemId: u.itemId, chave: u.bonusAdubo.chave, quantidade: u.bonusAdubo.quantidade });
            if (u.moradorIdx !== null && u.moradorIdx !== undefined) u.celula.moradores[u.moradorIdx].lastCollected = agoraData;
            else if (!u.plantaSemente) u.celula.lastCollected = agoraData;
            if (worldEhAgua(u.itemId)) u.celula.aguaLitros = Math.max(0, worldLitrosCelula(u.celula) - 1);
        }
        const lotesPlantas = new Set(colhidos.filter(u => u.plantaSemente).map(u => `${u.celula.x},${u.celula.y}`));
        const lotesLivres = colhidos.filter(u => u.plantaSemente).map(u => ({ x: u.celula.x, y: u.celula.y, itemId: u.itemId, sementeId: u.sementeId }));
        if (lotesPlantas.size) world.cells = world.cells.filter(c => !lotesPlantas.has(`${c.x},${c.y}`));
        const lotesSecos = worldSecarLotesAgua(world);
        if (colhidos.length) {
            xpTotal += colhidos.length * WORLD_HARVEST_XP;
            world.totalHarvestedSC += scColheita;
            partes.push(`colheita de ${colhidos.length} ${colhidos.length === 1 ? 'item' : 'itens'} (+${scColheita} SC)`);
        }
        if (ficaramColheita > 0) ficaram.push(`${ficaramColheita} ${ficaramColheita === 1 ? 'item pronto ficou' : 'itens prontos ficaram'} para depois (teto diário de colheita de ${WORLD_DAILY_HARVEST_CAP_SC} SC ou tesouraria)`);

        // ---- 2) Produções de fábrica prontas (mesma regra do
        // /coletar-producao: marca condicional anti-duplo-clique).
        const producoesProntas = await WorldProduction.find({ userId: req.session.user.id, status: { $ne: 'coletado' }, finishesAt: { $lte: agoraData } }).sort({ finishesAt: 1 });
        let nProducoes = 0;
        for (const prod of producoesProntas) {
            const marcado = await WorldProduction.updateOne({ _id: prod._id, status: { $ne: 'coletado' } }, { $set: { status: 'coletado' } });
            if (!marcado.modifiedCount) continue;
            for (const [chave, qtd] of Object.entries((prod.outputs && prod.outputs.recursos) || {})) creditos.push({ inventario: 'recursos', chave, quantidade: qtd });
            for (const [chave, qtd] of Object.entries((prod.outputs && prod.outputs.produtos) || {})) creditos.push({ inventario: 'produtos', chave, quantidade: qtd });
            xpTotal += WORLD_PRODUCTION_XP * Math.max(1, parseInt(prod.quantidade, 10) || 1);
            nProducoes++;
        }
        if (nProducoes) partes.push(`${nProducoes} ${nProducoes === 1 ? 'produção de fábrica' : 'produções de fábrica'}`);

        // ---- 3) Água guardada dos reservatórios.
        let aguaReservatorio = 0;
        for (const c of world.cells) {
            if (c.itemId !== 'reservatorio_agua') continue;
            const guardado = Math.max(0, Math.floor(c.reservatorioLitros || 0));
            if (guardado > 0) { aguaReservatorio += guardado; c.reservatorioLitros = 0; }
        }
        if (aguaReservatorio > 0) {
            creditos.push({ inventario: 'recursos', chave: 'agua', quantidade: aguaReservatorio });
            partes.push(`${aguaReservatorio} águas do reservatório`);
        }

        // ---- 4) Resíduos coletáveis (cooldown de 24h por lote).
        let nResiduos = 0;
        for (const c of world.cells) {
            const info = worldResiduoInfo(c, agora);
            if (!info || !info.disponivel) continue;
            for (const [chave, quantidade] of Object.entries(info.rende)) creditos.push({ inventario: 'produtos', chave, quantidade });
            c.ultimoResiduoEm = agoraData;
            xpTotal += WORLD_RESIDUOS.xp;
            nResiduos++;
        }
        if (nResiduos) partes.push(`resíduos de ${nResiduos} ${nResiduos === 1 ? 'lote' : 'lotes'}`);

        // Salva o mundo (ciclos, lotes livres, reservatório, resíduos,
        // XP) antes dos pagamentos de aluguel/juros, que mexem em saldo.
        if (xpTotal > 0) { world.xp += xpTotal; world.xpTotal += xpTotal; }
        const subiu = processarSubidaDeNivelMundo(world);
        world.updatedAt = agoraData;
        await world.save();

        // SC da colheita: sai do saldo do admin (como no /colher).
        if (scColheita > 0) {
            scTotal += scColheita;
            await User.updateOne({ _id: user._id }, { $inc: { saldo: scColheita } });
            await new Transaction({ userId: user._id, tipo: 'Colheita SolidWorld', descricao: `Colher tudo: colheita de ${colhidos.length} ${colhidos.length === 1 ? 'item' : 'itens'}`, valor: scColheita }).save();
            if (admin && !ehAdmin) {
                await User.updateOne({ _id: admin._id }, { $inc: { saldo: -scColheita } });
                await new Transaction({ userId: admin._id, tipo: 'Pagamento Colheita SolidWorld', descricao: `Para ${user.nome} (colher tudo, ${colhidos.length} itens)`, valor: -scColheita }).save();
            }
        }
        if (creditos.length) {
            await obterInventarioMundo(req.session.user.id);
            await inventarioCreditar(req.session.user.id, creditos);
        }

        // ---- 5) Aluguel dos moradores (teto diário próprio, tesouraria).
        const servicos = worldServicosNpc(world);
        let restanteTetoAluguel = WORLD_DAILY_RENT_CAP_SC - (await worldAluguelHoje(world.userId, inicioDia));
        let scAluguel = 0, casasAluguel = 0, ficaramAluguel = 0;
        for (const c of world.cells) {
            const cfg = WORLD_RESIDENCIAS[c.itemId];
            if (!cfg || !(c.npcs || []).length) continue;
            if (c.ultimoAluguel && new Date(c.ultimoAluguel).getTime() >= inicioDia.getTime()) continue;
            const valor = worldResidenciaInfo(c, servicos, agora).aluguelDia;
            if (valor <= 0) continue;
            if (restanteTetoAluguel <= 0) { ficaramAluguel++; continue; }
            const item = WORLD_ITEMS[c.itemId] || {};
            const valorEfetivo = Math.min(valor, restanteTetoAluguel);
            const pagto = await distribuirRecompensaMundo(req.session.user.id, valorEfetivo, `Aluguel SolidWorld — ${item.nome || c.itemId} (${c.x},${c.y}) (colher tudo)`);
            if (!pagto.ok) { ficaramAluguel++; continue; }
            c.ultimoAluguel = agoraData;
            if (!pagto.semTransferencia) { scAluguel += valorEfetivo; scTotal += valorEfetivo; }
            restanteTetoAluguel -= valorEfetivo;
            casasAluguel++;
            if (valorEfetivo < valor) ficaram.push(`parte do aluguel de ${item.nome || c.itemId} ficou para amanhã (teto diário de aluguel de ${WORLD_DAILY_RENT_CAP_SC} SC)`);
        }
        if (casasAluguel) partes.push(`aluguel de ${casasAluguel} ${casasAluguel === 1 ? 'casa' : 'casas'} (+${scAluguel} SC)`);
        if (ficaramAluguel > 0) ficaram.push(`aluguel de ${ficaramAluguel} ${ficaramAluguel === 1 ? 'casa ficou' : 'casas ficaram'} para depois (teto diário de aluguel ou tesouraria)`);

        // ---- 6) Juros do Banco (tesouraria; sem saldo, acúmulo fica).
        let scJuros = 0;
        const infoBanco = worldBancoInfo(world, agora);
        if (infoBanco.temBanco && infoBanco.jurosAcumuladosSC >= 1) {
            const pagto = await distribuirRecompensaMundo(req.session.user.id, infoBanco.jurosAcumuladosSC,
                `Banco SolidWorld — juros do cofre (${infoBanco.diasAcumulados} ${infoBanco.diasAcumulados === 1 ? 'dia' : 'dias'} × ${infoBanco.jurosDiaSC} SC) (colher tudo)`);
            if (pagto.ok) {
                const novoUltimo = new Date(new Date(world.ultimoJurosBanco).getTime() + infoBanco.diasAcumulados * 86400000);
                world.ultimoJurosBanco = novoUltimo;
                if (!pagto.semTransferencia) { scJuros = infoBanco.jurosAcumuladosSC; scTotal += scJuros; }
                partes.push(`juros do Banco (+${infoBanco.jurosAcumuladosSC} SC)`);
            } else {
                ficaram.push('os juros do Banco ficaram guardados (tesouraria sem saldo agora)');
            }
        }

        if (casasAluguel || scJuros) { world.markModified('cells'); world.updatedAt = new Date(); await world.save(); }

        const userApos = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, userApos ? userApos.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        dados.aluguelHojeSC = await worldAluguelHoje(world.userId, inicioDia);
        dados.npcsAvisos = []; dados.remediosAvisos = []; dados.lojasAvisos = [];

        // Recursos agregados para o resumo/ícones (sem sementes).
        const agregado = {};
        for (const cr of creditos) {
            if (String(cr.chave).startsWith('semente_')) continue;
            agregado[cr.chave] = (agregado[cr.chave] || 0) + cr.quantidade;
        }
        const resumoRecursos = Object.keys(agregado).length
            ? ' Recursos: ' + Object.entries(agregado).map(([k, q]) => `+${q} ${worldNomeProdutoServidor(k)}`).join(', ') + '.'
            : '';
        const resumoSementes = sementesGanhas.length
            ? ' Sementes da colheita: ' + sementesGanhas.map(sg => `+1 ${sg.nome}`).join(', ') + '.'
            : '';
        const avisoPendentes = (pendentesFome > 0 || pendentesSede > 0)
            ? ` ${pendentesFome > 0 ? `${pendentesFome} ${pendentesFome === 1 ? 'animal está' : 'animais estão'} com fome` : ''}${pendentesFome > 0 && pendentesSede > 0 ? ' e ' : ''}${pendentesSede > 0 ? `${pendentesSede} ${pendentesSede === 1 ? 'animal está' : 'animais estão'} com sede` : ''} — alimente e dê água para colherem no próximo ciclo.`
            : '';
        // §74: plantações esperando rega — com Irrigação Automática,
        // ela rega sozinha todo dia ao abrir o jogo (ou no botão
        // "Irrigar agora" do balão dela); sem ela, rega na mão.
        const precisandoRega = worldPlantacoesPrecisandoRega(world.cells, agora).length;
        const temIrrigacao = world.cells.some(c => c.itemId === 'irrigacao_automatica');
        const avisoRega = precisandoRega > 0
            ? ` ${precisandoRega} ${precisandoRega === 1 ? 'plantação está' : 'plantações estão'} esperando rega hoje${temIrrigacao ? ' — toque na Irrigação Automática e use "Irrigar agora" (ela também rega sozinha todo dia ao abrir o jogo, puxando litros do rio/lago)' : ' — regue na mão ou construa a Irrigação Automática ao lado do rio/lago para regar todas sozinha'}.`
            : '';
        const avisoSecos = lotesSecos.length
            ? ` ${lotesSecos.length === 1 ? 'O lote de água secou e voltou a ser terra livre' : `${lotesSecos.length} lotes de água secaram e voltaram a ser terra livre`}.`
            : '';

        if (!partes.length) {
            const motivo = ficaram.length
                ? `Nada coube agora: ${ficaram.join('; ')}.`
                : 'Nada pronto para colher agora — plantas, animais, fábricas, aluguel e resíduos levam o ciclo deles. Volte mais tarde!';
            return res.json({ sucesso: false, mensagem: motivo + avisoPendentes + avisoRega, mundo: dados, inventario: dados.inventario, novoSaldo: userApos ? userApos.saldo : 0, totalSC: 0, xpGanho: 0, recursosColhidos: [], ficaram });
        }
        res.json({
            sucesso: true,
            mensagem: `Colher tudo: ${partes.join(' + ')} = +${scTotal} SC e +${xpTotal} XP!${resumoRecursos}${resumoSementes}${ficaram.length ? ' Ficou para depois: ' + ficaram.join('; ') + '.' : ''}${avisoSecos}${avisoPendentes}${avisoRega}${subiu > 0 ? ` Você subiu para o nível ${world.level}!` : ''}`,
            mundo: dados, inventario: dados.inventario, novoSaldo: userApos ? userApos.saldo : 0,
            totalSC: scTotal, xpGanho: xpTotal, itensColhidos: colhidos.length,
            producoesColetadas: nProducoes, casasAluguel, scAluguel, scJuros,
            recursosColhidos: creditos, sementesGanhas, lotesLivres, lotesSecos,
            bonusAdubo: bonusAduboColhidos, ficaram
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao colher tudo.' });
    }
});

// =========================================================================
// --- ÁGUA: RECARREGAR, BOMBEAR E COLETAR GUARDADA (§54) ---
// POST /api/world/agua/recarregar { x, y } — enche o corpo fundido
// inteiro pagando a taxa (1 SC / 2 L que faltam) ao admin.
// POST /api/world/reservatorio/bombear { x, y } — até 10 L do corpo
// vizinho para o reservatório, 1 energia, 1x por ciclo (24h).
// POST /api/world/reservatorio/coletar { x, y } — água guardada vira
// recurso água no inventário, quando o jogador quiser.
// =========================================================================
app.post('/api/world/agua/recarregar', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10), y = parseInt(req.body.y, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula || !worldEhAgua(celula.itemId)) return res.status(400).json({ sucesso: false, mensagem: 'Toque num rio ou lago para recarregar a água.' });
        const corpo = worldCorpoDaCelula(world.cells, celula);
        const faltam = Math.max(0, corpo.capacidade - corpo.litros);
        if (faltam <= 0) return res.status(400).json({ sucesso: false, mensagem: `Este ${corpo.nome.toLowerCase()} já está cheio (${corpo.litros}/${corpo.capacidade} litros) — não precisa recarregar.` });
        const taxa = worldTaxaRecarga(corpo);
        const debito = await User.updateOne({ _id: req.session.user.id, saldo: { $gte: taxa } }, { $inc: { saldo: -taxa } });
        if (!debito.modifiedCount) return res.status(400).json({ sucesso: false, codigo: 'saldo_insuficiente', mensagem: `Saldo insuficiente! Recarregar ${faltam} litros custa ${taxa} SC. Nada foi debitado.` });
        try {
            for (const lote of corpo.lotes) lote.aguaLitros = worldCapacidadeLitros(lote.itemId);
            world.updatedAt = new Date();
            await world.save();
        } catch (eSalvar) {
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: taxa } });
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao recarregar. Seu saldo foi estornado.' });
        }
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const promessas = [new Transaction({ userId: user._id, tipo: 'Recarga Água SolidWorld', descricao: `Recarga do ${corpo.nome} (${faltam} litros)`, valor: -taxa }).save()];
        if (admin && user.email !== ADMIN_EMAIL) {
            await User.updateOne({ _id: admin._id }, { $inc: { saldo: taxa } });
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidWorld', descricao: `Taxa de recarga de água (${user.nome})`, valor: taxa }).save());
        }
        await Promise.all(promessas);
        const dados = serializarMundo(world, user.saldo, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        res.json({ sucesso: true, mensagem: `${corpo.nome} recarregado! +${faltam} litros por ${taxa} SC — agora está cheio (${corpo.capacidade}/${corpo.capacidade} litros).`, mundo: dados, inventario: dados.inventario, novoSaldo: user.saldo, taxaSC: taxa, litrosRecarregados: faltam });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao recarregar a água.' });
    }
});

app.post('/api/world/reservatorio/bombear', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10), y = parseInt(req.body.y, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula || celula.itemId !== 'reservatorio_agua') return res.status(400).json({ sucesso: false, mensagem: 'Toque num Reservatório com Bomba para bombear.' });
        const agora = Date.now();
        const info = worldReservatorioInfo(celula, world.cells, agora);
        if (!info.temAguaAoLado) return res.status(400).json({ sucesso: false, codigo: 'sem_agua_ao_lado', mensagem: 'Este reservatório não tem rio nem lago ao lado para puxar a água — mova-o para um lote vizinho da água (vale na diagonal). Nada foi debitado.' });
        if (info.livre <= 0) return res.status(400).json({ sucesso: false, codigo: 'reservatorio_cheio', mensagem: `Reservatório cheio (${info.guardado}/${info.capacidade} litros) — colete a água guardada antes de bombear mais. Nada foi debitado.` });
        if (!info.cicloPronto) {
            const faltaH = Math.max(1, Math.ceil((info.prontoEm - agora) / 3600000));
            return res.status(400).json({ sucesso: false, codigo: 'bomba_em_ciclo', mensagem: `A bomba já trabalhou neste ciclo — bombeia de novo em ${faltaH}h (1x por ciclo de 24h). Nada foi debitado.` });
        }
        if (info.quantidadeBomba <= 0) return res.status(400).json({ sucesso: false, codigo: 'corpo_seco', mensagem: `O ${String(info.corpoNome || 'rio').toLowerCase()} ao lado está sem litros para bombear — recarregue a água pagando a taxa no balão dele. Nada foi debitado.` });
        await obterInventarioMundo(req.session.user.id);
        const debitou = await inventarioDebitarCondicional(req.session.user.id,
            [{ inventario: 'recursos', chave: 'energia', quantidade: WORLD_AGUA.bombaEnergia }]);
        if (!debitou) return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: `Falta energia para a bomba: precisa de ${WORLD_AGUA.bombaEnergia} energia por bombeamento. ${worldDicaFaltaRecurso('energia')} Nada foi debitado.` });
        // Debita os lotes do corpo em rodízio (1 L por vez), para o
        // corpo secar por igual em vez de um lote sumir de uma vez.
        const corpo = worldCorpoVizinhoReservatorio(world.cells, celula);
        let restante = info.quantidadeBomba;
        const lotes = [...corpo.lotes];
        while (restante > 0) {
            let avancou = false;
            for (const lote of lotes) {
                if (restante <= 0) break;
                const litros = worldLitrosCelula(lote);
                if (litros > 0) { lote.aguaLitros = litros - 1; restante--; avancou = true; }
            }
            if (!avancou) break;
        }
        const bombeado = info.quantidadeBomba - restante;
        celula.reservatorioLitros = info.guardado + bombeado;
        celula.ultimoBombeamento = new Date(agora);
        const lotesSecos = worldSecarLotesAgua(world);
        world.xp += WORLD_HARVEST_XP; world.xpTotal += WORLD_HARVEST_XP;
        processarSubidaDeNivelMundo(world);
        world.updatedAt = new Date();
        await world.save();
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const avisoSecos = lotesSecos.length ? ` ${lotesSecos.length === 1 ? 'Um lote de água secou e voltou a ser terra livre' : `${lotesSecos.length} lotes de água secaram e voltaram a ser terra livre`}.` : '';
        res.json({ sucesso: true, mensagem: `Bomba ligada! +${bombeado} litros guardados no reservatório (${celula.reservatorioLitros}/${WORLD_AGUA.reservatorioCapacidade} L), usando ${WORLD_AGUA.bombaEnergia} energia. Colete a água guardada quando quiser.${avisoSecos}`, mundo: dados, inventario: dados.inventario, novoSaldo: user ? user.saldo : 0, bombeado, lotesSecos });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao bombear a água.' });
    }
});

app.post('/api/world/reservatorio/coletar', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10), y = parseInt(req.body.y, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula || celula.itemId !== 'reservatorio_agua') return res.status(400).json({ sucesso: false, mensagem: 'Toque num Reservatório com Bomba para coletar a água guardada.' });
        const guardado = Math.max(0, Math.floor(celula.reservatorioLitros || 0));
        if (guardado <= 0) return res.status(400).json({ sucesso: false, mensagem: 'O reservatório está vazio — ligue a bomba para puxar água do rio/lago ao lado (1 energia, até 10 litros por ciclo).' });
        celula.reservatorioLitros = 0;
        world.updatedAt = new Date();
        await world.save();
        await obterInventarioMundo(req.session.user.id);
        await inventarioCreditar(req.session.user.id, [{ inventario: 'recursos', chave: 'agua', quantidade: guardado }]);
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        res.json({ sucesso: true, mensagem: `Você coletou ${guardado} águas do reservatório para o inventário!`, mundo: dados, inventario: dados.inventario, novoSaldo: user ? user.saldo : 0, recursosColhidos: [{ inventario: 'recursos', chave: 'agua', quantidade: guardado }] });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao coletar a água guardada.' });
    }
});


// POST /api/world/irrigacao/ligar { x, y } — §74: liga a Irrigação
// Automática agora (plantou depois da rotina do dia, recarregou o rio
// etc.). Mesma regra da rotina diária; recusa clara sem debitar nada.
app.post('/api/world/irrigacao/ligar', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10), y = parseInt(req.body.y, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula || celula.itemId !== 'irrigacao_automatica') return res.status(400).json({ sucesso: false, mensagem: 'Toque na Irrigação Automática para ligar a irrigação.' });
        const info = worldIrrigacaoInfo(celula, world.cells, Date.now());
        if (!info.plantacoesPrecisando) return res.json({ sucesso: true, mensagem: 'Nenhuma plantação precisa de rega agora — a irrigação liga sozinha todo dia ao abrir o jogo. Nada foi debitado.', regadas: 0 });
        const resultado = await worldProcessarIrrigacao(world, req.session.user.id, Date.now());
        if (!resultado.regadas) return res.status(400).json({ sucesso: false, codigo: 'irrigacao_sem_agua_ou_energia', mensagem: (resultado.aviso || 'A irrigação não ligou agora.') + ' Nada foi debitado.' });
        try {
            world.updatedAt = new Date();
            await world.save();
        } catch (eSalvar) {
            if (resultado.energiaDebitada) await inventarioCreditar(req.session.user.id,
                [{ inventario: 'recursos', chave: 'energia', quantidade: resultado.energiaDebitada }]);
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao irrigar. Sua energia foi devolvida.' });
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        res.json({ sucesso: true, mensagem: resultado.aviso, mundo: dados, inventario: dados.inventario, novoSaldo: user ? user.saldo : 0, regadas: resultado.regadas, litrosUsados: resultado.litrosUsados, ficaram: resultado.ficaram, lotesSecos: resultado.lotesSecos });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao ligar a irrigação.' });
    }
});

// §64: Banco épico — cofre com juros. { acao: 'depositar'|'sacar'|
// 'coletar_juros', valor } — depósito sai do saldo p/ o cofre do
// perfil (escrita condicional dos dois lados, com volta atrás se o
// segundo lado falhar); saque devolve o mesmo SC ao saldo; juros
// (1%/dia, teto 50/dia, acúmulo 500) pagos da tesouraria via
// distribuirRecompensaMundo — sem saldo, acúmulo fica guardado.
app.post('/api/world/banco', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const acao = String(req.body.acao || '');
        const valor = parseInt(req.body.valor, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        if (!world.cells.some(c => c.itemId === 'banco')) return res.status(400).json({ sucesso: false, mensagem: 'Construa um Banco (épico, nível 10) para usar o cofre com juros.' });
        const responder = async (mensagem, extra = {}) => {
            const user = await User.findById(req.session.user.id);
            const mundoAtual = await WorldProfile.findOne({ userId: req.session.user.id });
            const dados = serializarMundo(mundoAtual, user ? user.saldo : 0, req);
            dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
            dados.npcsAvisos = []; dados.remediosAvisos = []; dados.lojasAvisos = [];
            res.json({ sucesso: true, mensagem, mundo: dados, inventario: dados.inventario, novoSaldo: user ? user.saldo : 0, ...extra });
        };
        if (acao === 'depositar' || acao === 'sacar') {
            if (!Number.isInteger(valor) || valor < 1) return res.status(400).json({ sucesso: false, mensagem: 'Informe um valor de 1 SC em diante.' });
            if (acao === 'depositar') {
                const cofreAntes = Math.floor(world.bancoCofreSC || 0);
                if (cofreAntes + valor > WORLD_BANCO_COFRE_CAP_SC) return res.status(400).json({ sucesso: false, mensagem: `O cofre guarda até ${WORLD_BANCO_COFRE_CAP_SC} SC (agora tem ${cofreAntes}) — cabem só mais ${WORLD_BANCO_COFRE_CAP_SC - cofreAntes} SC. Nada foi debitado.` });
                const debitou = await User.updateOne({ _id: req.session.user.id, saldo: { $gte: valor } }, { $inc: { saldo: -valor } });
                if (!debitou.modifiedCount) {
                    const user = await User.findById(req.session.user.id);
                    return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente: você tem ${user ? user.saldo : 0} SC e tentou guardar ${valor} SC no cofre. Nada foi debitado.` });
                }
                const creditou = await WorldProfile.updateOne(
                    { userId: req.session.user.id, bancoCofreSC: { $lte: WORLD_BANCO_COFRE_CAP_SC - valor } },
                    { $inc: { bancoCofreSC: valor }, $set: { updatedAt: new Date() } });
                if (!creditou.modifiedCount) {
                    await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: valor } }); // volta atrás
                    return res.status(400).json({ sucesso: false, mensagem: 'O cofre encheu nesse instante — depósito desfeito, nada foi debitado.' });
                }
                // Primeiro depósito arma o relógio dos juros.
                await WorldProfile.updateOne({ userId: req.session.user.id, ultimoJurosBanco: null }, { $set: { ultimoJurosBanco: new Date() } });
                await new Transaction({ userId: req.session.user.id, tipo: 'Banco SolidWorld', descricao: 'Depósito no cofre do Banco SolidWorld', valor: -valor }).save();
                const info = worldBancoInfo(await WorldProfile.findOne({ userId: req.session.user.id }).lean(), Date.now());
                return responder(`Guardado! ${valor} SC no cofre do Banco (total: ${info.cofreSC}/${info.capacidadeSC} SC). Rende ${info.jurosDiaSC} SC de juros por dia — saque quando quiser.`, { banco: info });
            }
            const retirou = await WorldProfile.updateOne(
                { userId: req.session.user.id, bancoCofreSC: { $gte: valor } },
                { $inc: { bancoCofreSC: -valor }, $set: { updatedAt: new Date() } });
            if (!retirou.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: `O cofre tem só ${Math.floor(world.bancoCofreSC || 0)} SC para sacar. Nada foi movimentado.` });
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: valor } });
            await new Transaction({ userId: req.session.user.id, tipo: 'Banco SolidWorld', descricao: 'Saque do cofre do Banco SolidWorld', valor }).save();
            const info = worldBancoInfo(await WorldProfile.findOne({ userId: req.session.user.id }).lean(), Date.now());
            return responder(`Saque feito: ${valor} SC do cofre voltaram para o seu saldo (cofre: ${info.cofreSC}/${info.capacidadeSC} SC).`, { banco: info });
        }
        if (acao === 'coletar_juros') {
            const info = worldBancoInfo(world, Date.now());
            if (info.jurosAcumuladosSC < 1) return res.status(400).json({ sucesso: false, mensagem: info.cofreSC > 0
                ? `Ainda sem juros para coletar: o cofre rende ${info.jurosDiaSC} SC por dia inteiro guardado (1% ao dia, teto ${info.jurosTetoDiaSC} SC/dia).`
                : 'O cofre está vazio — deposite SC no Banco para render juros de 1% ao dia.' });
            const pagto = await distribuirRecompensaMundo(req.session.user.id, info.jurosAcumuladosSC,
                `Banco SolidWorld — juros do cofre (${info.diasAcumulados} ${info.diasAcumulados === 1 ? 'dia' : 'dias'} × ${info.jurosDiaSC} SC)`);
            if (!pagto.ok) return res.status(400).json({ sucesso: false, mensagem: 'A tesouraria está sem saldo para pagar os juros agora — o acúmulo continua guardado no cofre, tente depois.' });
            const novoUltimo = new Date(new Date(world.ultimoJurosBanco).getTime() + info.diasAcumulados * 86400000);
            await WorldProfile.updateOne({ userId: req.session.user.id }, { $set: { ultimoJurosBanco: novoUltimo, updatedAt: new Date() } });
            return responder(`Juros coletados: +${info.jurosAcumuladosSC} SC da tesouraria (${info.diasAcumulados} ${info.diasAcumulados === 1 ? 'dia' : 'dias'} de cofre)!`, { jurosSC: info.jurosAcumuladosSC });
        }
        return res.status(400).json({ sucesso: false, mensagem: 'Ação inválida (depositar, sacar ou coletar_juros).' });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao usar o Banco.' });
    }
});

// §63: abastecer/retirar do estoque das lojas da vida real.
// { x, y, produto, quantidade, acao: 'abastecer' | 'retirar' } — o
// produto sai/volta do inventário do jogador; nada é criado.
app.post('/api/world/lojas/estoque', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const produto = String(req.body.produto || '');
        const quantidade = parseInt(req.body.quantidade, 10);
        const acao = String(req.body.acao || 'abastecer');
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const cfg = WORLD_LOJAS[celula.itemId];
        if (!cfg) return res.status(400).json({ sucesso: false, mensagem: 'Só as lojas da cidade têm estoque de balcão (Loja de Roupas, Pizzaria, Sorveteria, Floricultura, Pet Shop e Centro Comercial).' });
        if (!cfg.produtos.includes(produto)) return res.status(400).json({ sucesso: false, mensagem: `A ${cfg.nome} só vende ${cfg.produtos.map(k => worldNomeProdutoServidor(k)).join(', ')}.` });
        if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > cfg.capacidade) {
            return res.status(400).json({ sucesso: false, mensagem: `Quantidade inválida: informe de 1 a ${cfg.capacidade} unidades.` });
        }
        if (!['abastecer', 'retirar'].includes(acao)) return res.status(400).json({ sucesso: false, mensagem: 'Ação inválida (abastecer ou retirar).' });
        if (!Array.isArray(celula.estoqueLoja)) celula.estoqueLoja = [];
        const estoqueAtual = worldEstoqueLojaCelula(celula);
        const nomeProduto = worldNomeProdutoServidor(produto);
        if (acao === 'abastecer') {
            if (estoqueAtual.total + quantidade > cfg.capacidade) {
                return res.status(400).json({ sucesso: false, mensagem: `O estoque da ${cfg.nome} está quase cheio (${estoqueAtual.total}/${cfg.capacidade}) — cabem só mais ${cfg.capacidade - estoqueAtual.total}. Nada foi debitado.` });
            }
            const debitou = await inventarioDebitarCondicional(req.session.user.id,
                [{ inventario: 'produtos', chave: produto, quantidade }]);
            if (!debitou) {
                const inv = await obterInventarioMundo(req.session.user.id);
                const tem = (inv.produtos && inv.produtos[produto]) || 0;
                return res.status(400).json({ sucesso: false, mensagem: `Você tem só ${tem} ${nomeProduto} no inventário — produza na cadeia dele ou compre no mercado entre jogadores. Nada foi debitado.` });
            }
            const linha = celula.estoqueLoja.find(e => e.produto === produto);
            if (linha) linha.quantidade += quantidade;
            else celula.estoqueLoja.push({ produto, quantidade });
        } else {
            const linha = celula.estoqueLoja.find(e => e.produto === produto);
            if (!linha || linha.quantidade < quantidade) {
                return res.status(400).json({ sucesso: false, mensagem: `O estoque tem só ${(linha && linha.quantidade) || 0} ${nomeProduto} para retirar.` });
            }
            linha.quantidade -= quantidade;
            celula.estoqueLoja = celula.estoqueLoja.filter(e => e.quantidade > 0);
        }
        if (typeof celula.markModified === 'function') celula.markModified('estoqueLoja');
        world.updatedAt = new Date();
        await world.save();
        if (acao === 'retirar') {
            await inventarioCreditar(req.session.user.id,
                [{ inventario: 'produtos', chave: produto, quantidade }]);
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        dados.npcsAvisos = [];
        dados.remediosAvisos = [];
        dados.lojasAvisos = [];
        const totalAgora = worldEstoqueLojaCelula(celula).total;
        const mensagem = acao === 'abastecer'
            ? `${cfg.nome} abastecida com ${quantidade} ${nomeProduto} (estoque: ${totalAgora}/${cfg.capacidade}). Os moradores compram até ${cfg.demandaDia} itens por dia aqui, ao preço de varejo.`
            : `Você retirou ${quantidade} ${nomeProduto} do estoque da ${cfg.nome} (restam ${totalAgora}/${cfg.capacidade}) — voltou para o seu inventário.`;
        res.json({ sucesso: true, mensagem, mundo: dados, inventario: dados.inventario, novoSaldo: user ? user.saldo : 0 });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao mexer no estoque da loja.' });
    }
});

// Coletar o aluguel de UMA residência (NPCs moradores, Parte 2,
// 10/12/2026). 1x/dia por casa. Valor = nº de NPCs × aluguel da casa ×
// multiplicador de satisfação (arredondado para baixo), limitado pelo
// teto diário de aluguel (100 SC/dia, contador separado da colheita) e
// pelo saldo da tesouraria. O pagamento passa por
// distribuirRecompensaMundo() — débito real do admin/CEO, transação
// registrada dos dois lados, nunca cria SC do nada. Sem saldo na
// tesouraria: bloqueia e avisa que o aluguel ficou para amanhã.
// §62: abastecer/retirar remédios do estoque da Farmácia/Hospital.
// { x, y, produto, quantidade, acao: 'abastecer' | 'retirar' } — o
// remédio sai/volta do inventário do jogador; nada é criado.
app.post('/api/world/remedios/estoque', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const produto = String(req.body.produto || '');
        const quantidade = parseInt(req.body.quantidade, 10);
        const acao = String(req.body.acao || 'abastecer');
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const capacidade = WORLD_ESTOQUE_REMEDIOS_CAP[celula.itemId];
        const item = WORLD_ITEMS[celula.itemId] || {};
        if (!capacidade) return res.status(400).json({ sucesso: false, mensagem: 'Só a Farmácia e o Hospital têm estoque de remédios.' });
        if (!WORLD_REMEDIOS.includes(produto)) return res.status(400).json({ sucesso: false, mensagem: `Só remédios prontos entram no estoque (${WORLD_REMEDIOS.map(k => worldNomeProdutoServidor(k)).join(', ')}) — ervas viram remédio no Laboratório Farmacêutico.` });
        if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > capacidade) {
            return res.status(400).json({ sucesso: false, mensagem: `Quantidade inválida: informe de 1 a ${capacidade} unidades.` });
        }
        if (!['abastecer', 'retirar'].includes(acao)) return res.status(400).json({ sucesso: false, mensagem: 'Ação inválida (abastecer ou retirar).' });
        if (!Array.isArray(celula.estoqueRemedios)) celula.estoqueRemedios = [];
        const estoqueAtual = worldEstoqueRemediosCelula(celula);
        const nomeRemedio = worldNomeProdutoServidor(produto);
        if (acao === 'abastecer') {
            if (estoqueAtual.total + quantidade > capacidade) {
                return res.status(400).json({ sucesso: false, mensagem: `O estoque d${celula.itemId === 'farmacia' ? 'a Farmácia' : 'o Hospital'} está quase cheio (${estoqueAtual.total}/${capacidade}) — cabem só mais ${capacidade - estoqueAtual.total} remédios. Nada foi debitado.` });
            }
            const debitou = await inventarioDebitarCondicional(req.session.user.id,
                [{ inventario: 'produtos', chave: produto, quantidade }]);
            if (!debitou) {
                const inv = await obterInventarioMundo(req.session.user.id);
                const tem = (inv.produtos && inv.produtos[produto]) || 0;
                return res.status(400).json({ sucesso: false, mensagem: `Você tem só ${tem} ${nomeRemedio} no inventário — produza no Laboratório Farmacêutico ou compre no mercado entre jogadores. Nada foi debitado.` });
            }
            const linha = celula.estoqueRemedios.find(e => e.produto === produto);
            if (linha) linha.quantidade += quantidade;
            else celula.estoqueRemedios.push({ produto, quantidade });
        } else {
            const linha = celula.estoqueRemedios.find(e => e.produto === produto);
            if (!linha || linha.quantidade < quantidade) {
                return res.status(400).json({ sucesso: false, mensagem: `O estoque tem só ${(linha && linha.quantidade) || 0} ${nomeRemedio} para retirar.` });
            }
            linha.quantidade -= quantidade;
            celula.estoqueRemedios = celula.estoqueRemedios.filter(e => e.quantidade > 0);
        }
        if (typeof celula.markModified === 'function') celula.markModified('estoqueRemedios');
        world.updatedAt = new Date();
        await world.save();
        if (acao === 'retirar') {
            await inventarioCreditar(req.session.user.id,
                [{ inventario: 'produtos', chave: produto, quantidade }]);
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        dados.npcsAvisos = [];
        dados.remediosAvisos = [];
        dados.lojasAvisos = [];
        const totalAgora = worldEstoqueRemediosCelula(celula).total;
        const mensagem = acao === 'abastecer'
            ? `${item.nome || celula.itemId} abastecid${celula.itemId === 'farmacia' ? 'a' : 'o'} com ${quantidade} ${nomeRemedio} (estoque: ${totalAgora}/${capacidade}). ${celula.itemId === 'farmacia' ? 'Os moradores compram até 5 remédios por dia, ao preço de varejo.' : 'O hospital consome até 3 remédios por dia atendendo os moradores.'}`
            : `Você retirou ${quantidade} ${nomeRemedio} do estoque (restam ${totalAgora}/${capacidade}) — voltou para o seu inventário.`;
        res.json({ sucesso: true, mensagem, mundo: dados, inventario: dados.inventario, novoSaldo: user ? user.saldo : 0 });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao mexer no estoque de remédios.' });
    }
});

app.post('/api/world/aluguel', checkAuthenticated, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const cfg = WORLD_RESIDENCIAS[celula.itemId];
        const item = WORLD_ITEMS[celula.itemId];
        if (!cfg) return res.status(400).json({ sucesso: false, mensagem: 'Este item não é uma residência — só casa, pousada, mansão e prédio recebem moradores e pagam aluguel.' });
        // Artigo da residência ("na Casa Simples" / "no Prédio";
        // "aluguel da Casa Simples" / "aluguel do Prédio").
        const artigoEm = celula.itemId === 'predio' ? 'no' : 'na';
        const artigoDe = celula.itemId === 'predio' ? 'do' : 'da';
        const npcs = celula.npcs || [];
        if (!npcs.length) return res.status(400).json({ sucesso: false, mensagem: `Ainda não há moradores ${artigoEm} ${item ? item.nome : 'casa'}. Moradores novos chegam 1 por dia, quando a cidade tem pelo menos 1 serviço.` });
        const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
        if (celula.ultimoAluguel && new Date(celula.ultimoAluguel).getTime() >= inicioDia.getTime()) {
            return res.status(400).json({ sucesso: false, mensagem: 'O aluguel desta casa já foi coletado hoje. Volte amanhã!' });
        }
        const servicos = worldServicosNpc(world);
        const info = worldResidenciaInfo(celula, servicos, Date.now());
        const valor = info.aluguelDia;
        if (valor <= 0) return res.status(400).json({ sucesso: false, mensagem: 'O aluguel de hoje desta casa é 0 SC.' });
        // Teto diário de aluguel (contador separado da colheita).
        const coletadoHoje = await worldAluguelHoje(world.userId, inicioDia);
        const restanteTeto = WORLD_DAILY_RENT_CAP_SC - coletadoHoje;
        if (restanteTeto <= 0) return res.status(400).json({ sucesso: false, mensagem: `Você já atingiu o teto diário de aluguel (${WORLD_DAILY_RENT_CAP_SC} SC). Volte amanhã!` });
        // Saldo da tesouraria (mesmo teto de distribuirRecompensaMundo:
        // menor entre saldo real do admin, espelho e orçamento restante).
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const tesouraria = await obterTesouraria();
        let tetoTesouraria = Math.min(admin ? admin.saldo : 0, tesouraria.saldoDisponivel);
        if (tesouraria.orcamentoRestante !== null && tesouraria.orcamentoRestante !== undefined) {
            tetoTesouraria = Math.min(tetoTesouraria, tesouraria.orcamentoRestante);
        }
        if (tetoTesouraria <= 0) return res.status(400).json({ sucesso: false, mensagem: 'A tesouraria está sem saldo — o aluguel ficou para amanhã.' });
        // Coleta parcial: só até o teto do dia ou até o saldo da
        // tesouraria; o restante fica para amanhã (com aviso).
        const valorEfetivo = Math.min(valor, restanteTeto, tetoTesouraria);
        const pagto = await distribuirRecompensaMundo(req.session.user.id, valorEfetivo, `Aluguel SolidWorld — ${item ? item.nome : celula.itemId} (${x},${y})`);
        if (!pagto.ok) return res.status(400).json({ sucesso: false, mensagem: 'A tesouraria está sem saldo — o aluguel ficou para amanhã.' });
        celula.ultimoAluguel = new Date();
        world.updatedAt = new Date();
        await world.save();
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const coletadoApos = pagto.semTransferencia ? coletadoHoje : coletadoHoje + valorEfetivo;
        dados.aluguelHojeSC = coletadoApos;
        dados.npcsAvisos = [];
        let mensagem = pagto.semTransferencia
            ? `Aluguel registrado: ${valorEfetivo} SC ${artigoDe} ${item ? item.nome : 'casa'} (CEO — sem transferência).`
            : `Você coletou ${valorEfetivo} SC de aluguel ${artigoDe} ${item ? item.nome : 'casa'} (${npcs.length} ${npcs.length === 1 ? 'morador' : 'moradores'})!`;
        if (valorEfetivo < valor) mensagem += ` O aluguel do dia era ${valor} SC, mas só coube ${valorEfetivo} SC no teto diário de ${WORLD_DAILY_RENT_CAP_SC} SC ou no saldo da tesouraria — o restante fica para amanhã.`;
        res.json({ sucesso: true, mensagem, mundo: dados, inventario: dados.inventario, novoSaldo: user ? user.saldo : 0, valor: valorEfetivo, aluguelHojeSC: coletadoApos });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao coletar o aluguel.' });
    }
});

app.post('/api/world/remover', checkAuthenticated, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const world = await obterPerfilMundo(req.session.user.id);
        const idx = world.cells.findIndex(c => c.x === x && c.y === y);
        if (idx < 0) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const item = WORLD_ITEMS[world.cells[idx].itemId];
        // Remover uma casa remove também os moradores (sem reembolso, como
        // qualquer item) — a mensagem avisa quantos animais saem junto.
        const nMoradores = (world.cells[idx].moradores || []).length;
        const nGestacoes = (world.cells[idx].moradores || []).filter(m => m.gestacao).length;
        // §47: casa com filhote/ovo anunciado no mercado não pode ser
        // removida (o anúncio ficaria sem o animal/ovo reservado) —
        // cancele o anúncio no Mercado primeiro. Mover a casa pode: a
        // reserva vai junto com os moradores.
        const temAnuncioCasa = (world.cells[idx].moradores || []).some(m =>
            m.anuncioMercadoId || (m.gestacao && m.gestacao.anuncioMercadoId)) ||
            (world.cells[idx].ovosChocando || []).some(o => o.anuncioMercadoId);
        if (temAnuncioCasa) {
            return res.status(400).json({ sucesso: false, codigo: 'filhote_anunciado', mensagem: 'Esta casa tem um filhote ou ovo fecundado anunciado no mercado entre jogadores — cancele o anúncio na aba Mercado antes de remover a casa. Nada foi removido.' });
        }
        const nOvosChocando = (world.cells[idx].ovosChocando || []).length;
        // NPCs moradores (Parte 2): remover uma residência dispensa os
        // moradores junto (sem reembolso) — a mensagem avisa quantos saem.
        const nNpcs = (world.cells[idx].npcs || []).length;
        // §62: remover farmácia/hospital devolve os remédios do estoque
        // ao inventário (ninguém perde remédio ao remover o prédio).
        const estoqueDevolver = worldEstoqueRemediosCelula(world.cells[idx]).itens;
        // §63: remover loja devolve o estoque ao inventário.
        const estoqueLojaDevolver = worldEstoqueLojaCelula(world.cells[idx]).itens;
        // §59: construção sobre o asfalto sai, a estrada FICA no lote.
        const estradaFica = !!(world.cells[idx].estradaEmbaixo && world.cells[idx].itemId !== 'estrada');
        if (estradaFica) {
            const agoraRemover = new Date();
            world.cells[idx] = { x, y, itemId: 'estrada', placedAt: agoraRemover, lastCollected: agoraRemover };
        } else {
            world.cells.splice(idx, 1);
        }
        world.updatedAt = new Date();
        await world.save();
        if (estoqueDevolver.length) {
            await inventarioCreditar(req.session.user.id,
                estoqueDevolver.map(e => ({ inventario: 'produtos', chave: e.produto, quantidade: e.quantidade })));
        }
        if (estoqueLojaDevolver.length) {
            await inventarioCreditar(req.session.user.id,
                estoqueLojaDevolver.map(e => ({ inventario: 'produtos', chave: e.produto, quantidade: e.quantidade })));
        }
        const user = await User.findById(req.session.user.id);
        const avisoEstoque = (estoqueDevolver.length
            ? ` Os remédios do estoque (${estoqueDevolver.map(e => `${e.quantidade} ${e.nome}`).join(' + ')}) voltaram para o seu inventário.` : '')
            + (estoqueLojaDevolver.length
            ? ` O estoque da loja (${estoqueLojaDevolver.map(e => `${e.quantidade} ${e.nome}`).join(' + ')}) voltou para o seu inventário.` : '');
        const avisoMoradores = nMoradores > 0 ? ` ${nMoradores} ${nMoradores === 1 ? 'animal morava' : 'animais moravam'} na casa e foram removidos junto.` : '';
        const avisoGestacoes = nGestacoes > 0 ? ` ${nGestacoes} ${nGestacoes === 1 ? 'gestação/chocagem foi removida' : 'gestações/chocagens foram removidas'} junto, sem reembolso.` : '';
        const avisoOvos = nOvosChocando > 0 ? ` ${nOvosChocando} ${nOvosChocando === 1 ? 'ovo fecundado chocando foi removido' : 'ovos fecundados chocando foram removidos'} junto, sem reembolso.` : '';
        const avisoNpcs = nNpcs > 0 ? ` ${nNpcs} ${nNpcs === 1 ? 'morador foi dispensado' : 'moradores foram dispensados'} junto.` : '';
        const dadosRemover = serializarMundo(world, user ? user.saldo : 0, req);
        dadosRemover.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        res.json({ sucesso: true, mensagem: `${item ? (item.emoji ? item.emoji + ' ' : '') + item.nome : 'Item'} removido.${avisoMoradores}${avisoGestacoes}${avisoOvos}${avisoNpcs}${avisoEstoque} ${estradaFica ? 'A estrada continua no lote (sem reembolso).' : 'O lote está livre (sem reembolso).'}`, mundo: dadosRemover, inventario: dadosRemover.inventario });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao remover o item.' });
    }
});

// =========================================================================
// --- MOVER CONSTRUÇÕES DE LUGAR (15/12/2026, pedido do Amaury) ---
// POST /api/world/mover { origemX, origemY, destinoX, destinoY }
// (aceita também { x, y } como origem, padrão das outras rotas).
// Mover é GRÁTIS: nenhum SC se move, nenhum XP, nenhuma contagem de
// missão muda — a célula só troca de lote, com TODO o estado dentro dela
// (moradores animais e o ciclo de cada um, NPCs e ultimoAluguel,
// plantadoEm/regas, lastCollected, alimentadoEm/aguaEm). As produções em
// andamento da construção acompanham: WorldProduction.buildingCellId
// ("x,y") é atualizado para o lote novo, senão a coleta/front perderiam
// o vínculo com o prédio.
//
// O que pode mover: TUDO que ocupa lote — construções, serviços,
// decorações, estrada, casas de animais (animais vão dentro), casas com
// NPCs (moradores vão junto), plantações em crescimento (estágio e
// regas preservados — o estado vive na célula), animais antigos soltos
// no mapa (legados pré-casas, com o ciclo deles) e rio/lago.
// Restrições validadas no servidor:
// - destino dentro do campo 12×12, livre e na área liberada pelo nível
//   (lote bloqueado Nv 5/Nv 10 é recusado dizendo o nível);
// - item com precisaAgua (Tanque de Peixes) só para lote ao lado de
//   rio/lago — mesma regra da compra;
// - rio/lago só move se nenhum Tanque de Peixes ficar longe da água:
//   a validação simula a cidade DEPOIS da mudança e recusa se algum
//   item precisaAgua perder a vizinhança de água (opção segura: nada
//   fica em estado inválido; o jogador move o tanque antes, ou escolhe
//   um lote que continue ao lado dele).
// Sem checagem de nivelMin do item: ele já é do jogador (o kit tem rio
// nível 2 num jogador nível 1, por exemplo) — mover não é comprar.
// Atomicidade: a troca de lote é um updateOne CONDICIONAL (origem ainda
// tem o mesmo item E destino continua livre no momento da escrita);
// se outra ação ocupou o destino no meio do caminho, nada se move, nada
// se perde nem duplica, e a recusa diz o motivo. Erros trazem `codigo`
// estável para a interface, além da mensagem em pt-BR.
// =========================================================================
app.post('/api/world/mover', checkAuthenticated, async (req, res) => {
    const erro = (status, codigo, mensagem, extra) =>
        res.status(status).json({ sucesso: false, codigo, mensagem, ...(extra || {}) });
    try {
        const corpo = req.body || {};
        const origemX = Number(corpo.origemX !== undefined ? corpo.origemX : corpo.x);
        const origemY = Number(corpo.origemY !== undefined ? corpo.origemY : corpo.y);
        const destinoX = Number(corpo.destinoX);
        const destinoY = Number(corpo.destinoY);
        if (![origemX, origemY, destinoX, destinoY].every(Number.isInteger)) {
            return erro(400, 'posicao_invalida', 'Posição inválida.');
        }
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return erro(403, 'cidade_suspensa', `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.`);

        const celula = world.cells.find(c => c.x === origemX && c.y === origemY);
        if (!celula) return erro(400, 'origem_vazia', 'Não há nada neste lote para mover.');
        const item = WORLD_ITEMS[celula.itemId] || {};
        const nomeItem = item.nome || celula.itemId;
        if (origemX === destinoX && origemY === destinoY) {
            return erro(400, 'mesmo_lote', `${nomeItem} já está neste lote. Escolha outro lote livre para mover.`);
        }
        // Área utilizável: grade do nível (8×8 nv 1–4, 10×10 nv 5–9,
        // 12×12 nv 10+) + lotes de expansão comprados (§73).
        if (!worldLoteLiberado(world, destinoX, destinoY)) {
            const dentroVisual = destinoX >= 0 && destinoY >= 0 && destinoX < 12 && destinoY < 12;
            if (dentroVisual) {
                const nivelDesbloqueio = Math.max(destinoX, destinoY) >= 10 ? 10 : 5;
                return erro(400, 'lote_bloqueado',
                    `Este lote desbloqueia no nível ${nivelDesbloqueio} — suba de nível para mover construções para cá.`,
                    { nivelDesbloqueio });
            }
            return erro(400, 'fora_do_campo', world.level >= WORLD_EXPANSAO_NIVEL_MIN
                ? 'Este lote ainda não é seu — compre este lote verde de expansão (toque nele) para mover construções para cá.'
                : `Este lote fica fora do campo da sua cidade — a expansão do campo abre no nível ${WORLD_EXPANSAO_NIVEL_MIN}.`);
        }
        const ocupante = world.cells.find(c => c.x === destinoX && c.y === destinoY);
        // §59: destino pode ser lote de estrada pura (construção vai em
        // cima do asfalto) e origem sobre estrada deixa a estrada lá.
        const destinoEstrada = !!(ocupante && ocupante.itemId === 'estrada' && worldPodeSobreEstrada(celula.itemId));
        if (ocupante && !destinoEstrada) {
            const nomeOcupante = (WORLD_ITEMS[ocupante.itemId] || {}).nome || ocupante.itemId;
            if (ocupante.itemId === 'estrada') {
                return erro(400, 'sobre_estrada', `${nomeItem} não vai em cima do asfalto da estrada — só fábricas, lojas e casas podem ficar sobre a estrada. Escolha um lote livre aceso em verde.`);
            }
            return erro(400, 'destino_ocupado', `Este lote já está ocupado por ${nomeOcupante}. Escolha um lote livre.`);
        }
        // Vizinhança de água DEPOIS da mudança (cobre o tanque movido e
        // o rio/lago movido para longe de um tanque que dependia dele).
        const depois = [];
        world.cells.forEach(c => {
            if (c === celula) {
                depois.push({ x: destinoX, y: destinoY, itemId: c.itemId, estradaEmbaixo: destinoEstrada });
                if (c.estradaEmbaixo) depois.push({ x: origemX, y: origemY, itemId: 'estrada', estradaEmbaixo: false });
            } else if (destinoEstrada && c === ocupante) {
                // a estrada do destino vira o piso (estradaEmbaixo acima)
            } else {
                depois.push({ x: c.x, y: c.y, itemId: c.itemId, estradaEmbaixo: !!c.estradaEmbaixo });
            }
        });
        const aguas = new Set(depois.filter(c => c.itemId === 'rio' || c.itemId === 'lago').map(c => `${c.x},${c.y}`));
        const semAgua = depois.find(c => (WORLD_ITEMS[c.itemId] || {}).precisaAgua &&
            ![[c.x + 1, c.y], [c.x - 1, c.y], [c.x, c.y + 1], [c.x, c.y - 1]].some(([vx, vy]) => aguas.has(`${vx},${vy}`)));
        if (semAgua) {
            const nomeSemAgua = (WORLD_ITEMS[semAgua.itemId] || {}).nome || semAgua.itemId;
            if (semAgua.x === destinoX && semAgua.y === destinoY) {
                return erro(400, 'precisa_agua', `${nomeItem} precisa ficar ao lado de um rio ou lago.`);
            }
            return erro(400, 'agua_dependente',
                `Não dá para mover ${nomeItem} para cá: ${nomeSemAgua} ficaria longe da água. Mova ${nomeSemAgua} primeiro ou escolha um lote que continue ao lado dele.`);
        }

        // §54: reservatório só para lote ao lado da água (8 vizinhos);
        // mover a água para longe não pode deixar um reservatório que
        // TINHA água ao lado sem nenhuma (quem já estava sem, não trava).
        const reservatorioSemAgua = depois.find(c => (c.itemId === 'reservatorio_agua' || c.itemId === 'irrigacao_automatica') &&
            !depois.some(a => worldEhAgua(a.itemId) && Math.abs(a.x - c.x) <= 1 && Math.abs(a.y - c.y) <= 1) &&
            (c.x === destinoX && c.y === destinoY
                ? true
                : world.cells.some(a => worldEhAgua(a.itemId) && Math.abs(a.x - c.x) <= 1 && Math.abs(a.y - c.y) <= 1)));
        if (reservatorioSemAgua) {
            const nomeSemAguaDep = (WORLD_ITEMS[reservatorioSemAgua.itemId] || {}).nome || reservatorioSemAgua.itemId;
            if (reservatorioSemAgua.x === destinoX && reservatorioSemAgua.y === destinoY) {
                return erro(400, 'precisa_agua', `${nomeSemAguaDep} precisa ficar ao lado de um rio ou lago (vale na diagonal) para puxar a água.`);
            }
            return erro(400, 'agua_dependente', `Não dá para mover ${nomeItem} para cá: ${nomeSemAguaDep} ficaria sem água ao lado para puxar. Mova ${nomeSemAguaDep} primeiro ou escolha um lote que continue ao lado dele.`);
        }

        // §45: destino do mover cumpre a regra da estrada (fabrica/casa
        // so vai para lote vizinho de estrada — inclusive construcao
        // antiga que estava sem estrada: mover e a chance de regularizar).
        if (worldPrecisaEstrada(celula.itemId) && !destinoEstrada && !worldTemEstradaPerto(depois, destinoX, destinoY)) {
            return erro(400, 'precisa_estrada',
                `${nomeItem} precisa de uma estrada por perto: escolha um lote vizinho de uma estrada (vale na diagonal), um lote de estrada para ficar em cima do asfalto, ou construa uma Estrada antes (25 SC, nível 1).`);
        }
        // §45: mover a estrada nao pode deixar sem estrada uma fabrica/
        // casa que TINHA estrada (quem ja estava sem, cidade antiga, nao
        // trava). Mesmo padrao do rio/lago x tanque acima.
        if (celula.itemId === 'estrada') {
            const dependente = depois.find(c => !(c.x === destinoX && c.y === destinoY) &&
                worldPrecisaEstrada(c.itemId) &&
                worldTemEstradaPerto(world.cells, c.x, c.y) &&
                !worldTemEstradaPerto(depois, c.x, c.y));
            if (dependente) {
                const nomeDep = (WORLD_ITEMS[dependente.itemId] || {}).nome || dependente.itemId;
                return erro(400, 'estrada_dependente',
                    `Não dá para mover a Estrada para cá: ${nomeDep} ficaria sem estrada por perto. Construa outra estrada perto de ${nomeDep} antes, ou escolha um lote que continue vizinho dele.`);
            }
        }

        // Troca de lote CONDICIONAL: só grava se a origem ainda tiver o
        // mesmo item e o destino continuar livre. Só x/y mudam — todo o
        // estado da célula (moradores, NPCs, plantio, ciclos) fica.
        const agora = new Date();
        // §59: mover envolvendo asfalto (destino estrada pura e/ou
        // origem com estrada embaixo) troca as células num update
        // CONDICIONAL com pipeline — origem continua a mesma e destino
        // continua estrada/livre, senão nada se move (mesma garantia
        // atômica do mover comum). A construção leva TODO o estado; a
        // estrada que fica nasce pura na origem.
        const envolveEstrada = destinoEstrada || !!celula.estradaEmbaixo;
        let moveu;
        if (envolveEstrada) {
            const celulaMovida = celula.toObject ? celula.toObject() : { ...celula };
            celulaMovida.x = destinoX; celulaMovida.y = destinoY;
            celulaMovida.estradaEmbaixo = destinoEstrada;
            const estradaOrigem = { x: origemX, y: origemY, itemId: 'estrada', placedAt: agora, lastCollected: agora, estradaEmbaixo: false, moradores: [], npcs: [] };
            const filtro = {
                userId: req.session.user.id,
                cells: { $elemMatch: { x: origemX, y: origemY, itemId: celula.itemId } }
            };
            if (destinoEstrada) {
                filtro.$and = [{ cells: { $elemMatch: { x: destinoX, y: destinoY, itemId: 'estrada' } } }];
            } else {
                filtro.$nor = [{ cells: { $elemMatch: { x: destinoX, y: destinoY } } }];
            }
            moveu = await WorldProfile.updateOne(filtro, [
                { $set: { cells: { $concatArrays: [
                    { $filter: { input: '$cells', as: 'c', cond: { $and: [
                        { $not: [{ $and: [{ $eq: ['$$c.x', origemX] }, { $eq: ['$$c.y', origemY] }] }] },
                        { $not: [{ $and: [{ $eq: ['$$c.x', destinoX] }, { $eq: ['$$c.y', destinoY] }] }] }
                    ] } } },
                    celula.estradaEmbaixo ? [celulaMovida, estradaOrigem] : [celulaMovida]
                ] }, updatedAt: agora } }
            ]);
        } else {
            moveu = await WorldProfile.updateOne(
                {
                    userId: req.session.user.id,
                    cells: { $elemMatch: { x: origemX, y: origemY, itemId: celula.itemId } },
                    $nor: [{ cells: { $elemMatch: { x: destinoX, y: destinoY } } }]
                },
                { $set: { 'cells.$.x': destinoX, 'cells.$.y': destinoY, updatedAt: agora } }
            );
        }
        if (!moveu.modifiedCount) {
            // Corrida: algo mudou entre a leitura e a escrita. Relê para
            // dizer o motivo certo, sem ter movido nada.
            const atual = await WorldProfile.findOne({ userId: req.session.user.id }).lean();
            const celulas = (atual && atual.cells) || [];
            if (!celulas.some(c => c.x === origemX && c.y === origemY && c.itemId === celula.itemId)) {
                return erro(400, 'origem_vazia', 'Não há nada neste lote para mover.');
            }
            return erro(400, 'destino_ocupado', 'Este lote acabou de ser ocupado. Escolha um lote livre.');
        }
        // Produções em andamento/prontas da construção acompanham o lote
        // novo. Se isto falhar, desfaz a mudança de lote (mesmo update
        // condicional, ao contrário) para nunca deixar produção órfã.
        try {
            await WorldProduction.updateMany(
                { userId: req.session.user.id, buildingCellId: `${origemX},${origemY}`, buildingItemId: celula.itemId, status: { $ne: 'coletado' } },
                { $set: { buildingCellId: `${destinoX},${destinoY}` } }
            );
        } catch (eProd) {
            if (envolveEstrada) {
                await WorldProfile.updateOne(
                    { userId: req.session.user.id },
                    { $set: { cells: world.cells.map(c => (c.toObject ? c.toObject() : c)), updatedAt: new Date() } }
                ).catch(() => {});
                return erro(500, 'erro_interno', 'Erro ao mover. Nada foi alterado — tente de novo.');
            }
            await WorldProfile.updateOne(
                {
                    userId: req.session.user.id,
                    cells: { $elemMatch: { x: destinoX, y: destinoY, itemId: celula.itemId } },
                    $nor: [{ cells: { $elemMatch: { x: origemX, y: origemY } } }]
                },
                { $set: { 'cells.$.x': origemX, 'cells.$.y': origemY, updatedAt: new Date() } }
            ).catch(() => {});
            return erro(500, 'erro_interno', 'Erro ao mover. Nada foi alterado — tente de novo.');
        }

        const mundoAtual = await WorldProfile.findOne({ userId: req.session.user.id });
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(mundoAtual, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        res.json({
            sucesso: true,
            mensagem: `${item.emoji ? item.emoji + ' ' : ''}${nomeItem} movido para o novo lote! Mover é grátis — nada mudou além do lugar.`,
            movido: {
                itemId: celula.itemId, nome: nomeItem,
                de: { x: origemX, y: origemY }, para: { x: destinoX, y: destinoY }
            },
            mundo: dados,
            inventario: dados.inventario,
            novoSaldo: user ? user.saldo : 0
        });
    } catch (e) {
        return erro(500, 'erro_interno', 'Erro ao mover a construção.');
    }
});

// =========================================================================
// --- SEMENTES E REGA (reforma das cartas, 10/12/2026) ---
// Tudo validado no servidor: preço da semente = preço do item no catálogo
// (WORLD_ITEMS, fonte única); plantar consome a semente e não cobra SC;
// cada rega consome 1 água do inventário; crescimento calculado a partir
// de plantadoEm + regas (worldCalcularPlantio), nunca do relógio do
// navegador. A colheita continua pela rota /colher (só quando pronta).
// =========================================================================

// Comprar uma semente na loja de cartas: debita SC e credita a semente no
// inventário. O SC vai para o admin, como nas compras de itens (v1).
app.post('/api/world/sementes/comprar', checkAuthenticated, async (req, res) => {
    try {
        const sementeId = String(req.body.sementeId || '');
        const info = worldSementeInfo(sementeId);
        if (!info) return res.status(400).json({ sucesso: false, mensagem: 'Semente inválida.' });
        // §68: quantidade escolhida pelo jogador (1 a 999 de uma vez,
        // em vez de clicar uma por uma). Sem quantidade = 1 (antigo).
        const quantidade = (req.body.quantidade === undefined || req.body.quantidade === null || req.body.quantidade === '')
            ? 1 : parseInt(req.body.quantidade, 10);
        if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999) {
            return res.status(400).json({ sucesso: false, mensagem: 'Quantidade inválida: escolha de 1 a 999 sementes de uma vez.' });
        }
        const totalSC = info.preco * quantidade;
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        if (world.level < info.nivelMin) return res.status(400).json({ sucesso: false, mensagem: `Esta semente requer nível ${info.nivelMin}. Você está no nível ${world.level}.` });

        // Débito atômico do TOTAL (preço x quantidade): sem saldo para
        // tudo, nada é debitado e nenhuma semente entra.
        const debito = await User.updateOne(
            { _id: req.session.user.id, saldo: { $gte: totalSC } },
            { $inc: { saldo: -totalSC } }
        );
        if (!debito.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: quantidade > 1
            ? `Saldo insuficiente! ${quantidade}x ${info.nome} custam ${totalSC} SC no total (${info.preco} SC cada). Nada foi debitado.`
            : `Saldo insuficiente! Esta semente custa ${info.preco} SC.` });

        try {
            await obterInventarioMundo(req.session.user.id);
            await inventarioCreditar(req.session.user.id, [{ inventario: 'produtos', chave: sementeId, quantidade }]);
        } catch (eInv) {
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: totalSC } });
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao guardar as sementes. Seu saldo foi estornado.' });
        }

        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const promessas = [
            new Transaction({ userId: user._id, tipo: 'Compra Semente SolidWorld', descricao: quantidade > 1 ? `${quantidade}x ${info.nome} (${info.preco} SC cada)` : `${info.nome} (${info.preco} SC)`, valor: -totalSC }).save()
        ];
        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += totalSC;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidWorld', descricao: quantidade > 1 ? `Venda: ${quantidade}x ${info.nome} (${user.nome})` : `Venda: ${info.nome} (${user.nome})`, valor: totalSC }).save());
        }
        await Promise.all(promessas);

        const inv = await obterInventarioMundo(req.session.user.id);
        const inventario = serializarInventario(inv);
        res.json({
            sucesso: true,
            mensagem: quantidade > 1
                ? `${quantidade}x ${info.nome} compradas por ${totalSC} SC (${info.preco} SC cada)! Estão no seu inventário — toque num lote livre e escolha Plantar.`
                : `${info.nome} comprada por ${info.preco} SC! Ela está no seu inventário — toque num lote livre e escolha Plantar.`,
            quantidade, totalSC,
            novoSaldo: user.saldo,
            inventario,
            sementes: inventario.produtos[sementeId] || 0
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao comprar a semente.' });
    }
});

// Plantar: consome 1 semente do inventário (débito condicional — sem
// semente, recusa sem tocar em nada) e cria a célula-broto. NÃO cobra SC.
// O plantio dá o XP do item (é a construção, paga com a semente).
app.post('/api/world/plantar', checkAuthenticated, async (req, res) => {
    try {
        const sementeId = String(req.body.sementeId || '');
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const info = worldSementeInfo(sementeId);
        if (!info) return res.status(400).json({ sucesso: false, mensagem: 'Semente inválida.' });
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });

        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        if (!worldLoteLiberado(world, x, y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição fora do seu mapa.' });
        const ocupantePlantio = world.cells.find(c => c.x === x && c.y === y);
        if (ocupantePlantio) {
            // §59: plantação não nasce no asfalto.
            if (worldEhEstrada(ocupantePlantio)) return res.status(400).json({ sucesso: false, codigo: 'sobre_estrada', mensagem: 'Plantação não vai em cima do asfalto da estrada — plante num lote de terra livre. A semente continua no seu inventário.' });
            return res.status(400).json({ sucesso: false, mensagem: 'Este lote já está ocupado.' });
        }
        if (world.level < info.nivelMin) return res.status(400).json({ sucesso: false, mensagem: `Esta planta requer nível ${info.nivelMin}. Você está no nível ${world.level}.` });

        const consumiu = await inventarioDebitarCondicional(req.session.user.id, [{ inventario: 'produtos', chave: sementeId, quantidade: 1 }]);
        if (!consumiu) return res.status(400).json({ sucesso: false, mensagem: `Você não tem ${info.nome} no inventário. Compre a semente na loja primeiro.` });

        let subiu = 0;
        try {
            const agora = new Date();
            world.cells.push({ x, y, itemId: info.itemId, placedAt: agora, lastCollected: agora, plantadoEm: agora, regasFeitas: 0, ultimaRega: null });
            world.xp += info.xp;
            world.xpTotal += info.xp;
            subiu = processarSubidaDeNivelMundo(world);
            world.updatedAt = agora;
            await world.save();
        } catch (eSalvar) {
            await inventarioCreditar(req.session.user.id, [{ inventario: 'produtos', chave: sementeId, quantidade: 1 }]);
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao plantar. Sua semente foi devolvida.' });
        }

        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user.saldo, req);
        const inv = await obterInventarioMundo(req.session.user.id);
        dados.inventario = serializarInventario(inv);
        const msgNivel = subiu > 0 ? ` Você subiu para o nível ${dados.level}!` : '';
        res.json({
            sucesso: true,
            mensagem: `${info.nome} plantada! Regue ${info.regas} ${info.regas === 1 ? 'vez' : 'vezes'} em ${info.dias} dias para ela crescer.${msgNivel}`,
            subiuNivel: subiu > 0 ? dados.level : 0,
            mundo: dados,
            novoSaldo: user.saldo
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao plantar.' });
    }
});

// Regar: valida a planta (existe, é plantio por semente, não está pronta,
// ainda faltam regas, ainda não foi regada hoje) e consome 1 água do
// inventário. Sem água, recusa (a água vem da colheita de rio/lago e do
// bônus diário de 5 no primeiro acesso do dia).
app.post('/api/world/regar', checkAuthenticated, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const c = world.cells.find(cc => cc.x === x && cc.y === y);
        if (!c) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const plantio = worldCalcularPlantio(c, Date.now());
        if (!plantio) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta não precisa de rega (só as plantas nascidas de semente são regadas).' });
        if (plantio.pronta) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta já está pronta para colher — não precisa mais de rega.' });
        if (plantio.regasFeitas >= plantio.regasNecessarias) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta já recebeu todas as regas. Falta só o tempo passar.' });
        if (plantio.regadaHoje) return res.status(400).json({ sucesso: false, mensagem: 'Você já regou esta planta hoje. Volte amanhã para regar de novo.' });

        const consumiu = await inventarioDebitarCondicional(req.session.user.id, [{ inventario: 'recursos', chave: 'agua', quantidade: 1 }]);
        if (!consumiu) return res.status(400).json({ sucesso: false, mensagem: 'Você não tem água no inventário. Colha água de um rio ou lago, ou volte amanhã para o bônus diário de 5 águas.' });

        c.regasFeitas = (c.regasFeitas || 0) + 1;
        c.ultimaRega = new Date();
        world.updatedAt = new Date();
        await world.save();

        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user.saldo, req);
        const inv = await obterInventarioMundo(req.session.user.id);
        dados.inventario = serializarInventario(inv);
        const plantioApos = worldCalcularPlantio(c, Date.now());
        res.json({
            sucesso: true,
            mensagem: plantioApos.pronta
                ? 'Regada! A planta está pronta para colher.'
                : `Regada! (${plantioApos.regasFeitas}/${plantioApos.regasNecessarias} regas — faltam ${plantioApos.diasRestantes} ${plantioApos.diasRestantes === 1 ? 'dia' : 'dias'}.)`,
            mundo: dados,
            plantio: plantioApos
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao regar.' });
    }
});


// =========================================================================
// --- ECONOMIA FASE 2 (15/12/2026, §44): ABATE, RESÍDUOS E ADUBO ---
// Três ações novas, todas na mesma fila por usuário da colheita
// (worldTravaColheita): abater, colher, coletar resíduo e adubar do mesmo
// jogador nunca correm em paralelo — a segunda ação encontra o estado já
// atualizado (animal já saiu, cooldown já marcado, plantio já adubado),
// sem duplicar animal, carne, resíduo ou efeito.
// =========================================================================

// Reproduzir um casal de animais de corte (§46).
// POST /api/world/animais/reproduzir { x, y, especie, femeaIdx?, machoIdx? }
// - (x,y) é a casa; especie é a espécie do casal. femeaIdx/machoIdx são
//   opcionais: sem eles, o servidor escolhe a primeira fêmea disponível
//   e o primeiro macho adulto da espécie na casa. Com eles, valida sexo,
//   espécie e idade naquele índice (guarda contra índice deslocado).
// - Exige casal ADULTO (>= 24h) da mesma espécie na mesma casa, os dois
//   alimentados e com água no ciclo atual, fêmea sem gestação/chocagem,
//   fora do descanso e sem filhote aguardando vaga. Não exige vaga livre
//   (filhote aguardando vaga não se perde — ver nascimento).
// - Custo: 2 rações próprias da espécie (legado primeiro) + 2 águas +
//   taxa SC de 20% do preço (vai ao admin), tudo debitado
//   condicional/atomicamente ANTES de gravar a gestação; falha ao salvar
//   estorna tudo. Mesma fila por usuário da colheita/abate.
app.post('/api/world/animais/reproduzir', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const especie = String(req.body.especie || '');
        const femeaIdxPedido = (req.body.femeaIdx !== undefined && req.body.femeaIdx !== null) ? parseInt(req.body.femeaIdx, 10) : null;
        const machoIdxPedido = (req.body.machoIdx !== undefined && req.body.machoIdx !== null) ? parseInt(req.body.machoIdx, 10) : null;
        // §49: destino do ovo das aves — 'ninho' (padrão, como sempre)
        // ou 'chocadeira' (ovo vai para a chocadeira, fêmea descansa
        // metade; chocadeiraX/Y opcionais escolhem qual).
        const destinoOvo = String(req.body.destino || 'ninho');
        const chocadeiraXPedido = (req.body.chocadeiraX !== undefined && req.body.chocadeiraX !== null) ? parseInt(req.body.chocadeiraX, 10) : null;
        const chocadeiraYPedido = (req.body.chocadeiraY !== undefined && req.body.chocadeiraY !== null) ? parseInt(req.body.chocadeiraY, 10) : null;
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const repro = WORLD_REPRODUCAO[especie];
        if (!repro) {
            const nomeEsp = (WORLD_ITEMS[especie] || {}).nome || especie;
            return res.status(400).json({ sucesso: false, mensagem: `${nomeEsp} não reproduz no SolidWorld — só os animais de corte (galinha, pato, peru, coelho, porco, cabra, ovelha e vaca) têm macho e fêmea.` });
        }
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const casaItem = WORLD_ITEMS[celula.itemId];
        if (!casaItem || !casaItem.casaAnimal) {
            return res.status(400).json({ sucesso: false, mensagem: `A reprodução acontece dentro da casa da espécie — toque num ${(WORLD_CASAS_ANIMAIS[WORLD_ANIMAIS[especie]] || {}).nome || 'casa de animais'} com um casal de ${repro.femea.toLowerCase()} e ${repro.macho.toLowerCase()}.` });
        }
        const moradores = celula.moradores || [];
        const agora = Date.now();
        // §47: ovo fecundado comprado aguardando vaga segura a próxima
        // vaga da casa — reproduzir espera o filhote entrar (mesma regra
        // do filhote aguardando na fêmea).
        const ovoAguardando = (celula.ovosChocando || []).some(o =>
            o.prontoEm && agora >= new Date(o.prontoEm).getTime() &&
            moradores.length >= (casaItem.capacidade || 0));
        if (ovoAguardando) {
            return res.status(400).json({ sucesso: false, codigo: 'aguardando_vaga', mensagem: `Um ovo fecundado já chocou e o filhote está aguardando vaga nesta casa (${moradores.length}/${casaItem.capacidade || 0}) — libere uma vaga para ele entrar antes de reproduzir de novo. Nada se perde.` });
        }
        // Escolhe/valida a fêmea e o macho.
        function escolher(idxPedido, sexo, nomeSexo) {
            if (idxPedido !== null) {
                if (!Number.isInteger(idxPedido) || idxPedido < 0 || idxPedido >= moradores.length) return { erro: 'Animal não encontrado nesta casa.' };
                const m = moradores[idxPedido];
                if (m.especie !== especie || m.sexo !== sexo) return { erro: `Este animal não é ${sexo === 'femea' ? 'uma' : 'um'} ${nomeSexo.toLowerCase()} — atualize a cidade e tente de novo.` };
                return { morador: m, idx: idxPedido };
            }
            const idx = moradores.findIndex(m => m.especie === especie && m.sexo === sexo &&
                worldAnimalAdulto(m, agora) && (sexo === 'macho' || (!m.gestacao && !(m.descansoAte && agora < new Date(m.descansoAte).getTime()))));
            if (idx < 0) {
                const existe = moradores.some(m => m.especie === especie && m.sexo === sexo);
                if (!existe) return { erro: sexo === 'femea'
                    ? `Não há nenhuma ${repro.femea.toLowerCase()} nesta casa — compre uma ${repro.femea.toLowerCase()} para reproduzir.`
                    : `Falta um ${repro.macho.toLowerCase()} nesta casa — compre um ${repro.macho.toLowerCase()} (mesmo preço da ${repro.femea.toLowerCase()}) para o casal reproduzir.` };
                return { erro: null, semDisponivel: true };
            }
            return { morador: moradores[idx], idx };
        }
        const escolhaFemea = escolher(femeaIdxPedido, 'femea', repro.femea);
        if (escolhaFemea.erro) return res.status(400).json({ sucesso: false, mensagem: escolhaFemea.erro });
        const escolhaMacho = escolher(machoIdxPedido, 'macho', repro.macho);
        if (escolhaMacho.erro) return res.status(400).json({ sucesso: false, mensagem: escolhaMacho.erro });
        if (escolhaFemea.semDisponivel) {
            const femeas = moradores.filter(m => m.especie === especie && m.sexo === 'femea');
            if (femeas.some(m => m.gestacao && agora >= new Date(m.gestacao.prontoEm).getTime())) {
                return res.status(400).json({ sucesso: false, codigo: 'aguardando_vaga', mensagem: `Um filhote de ${repro.femea.toLowerCase()} está aguardando vaga nesta casa — libere uma vaga para ele entrar antes de reproduzir de novo.` });
            }
            if (femeas.some(m => m.gestacao)) {
                return res.status(400).json({ sucesso: false, codigo: 'femea_ocupada', mensagem: `A ${repro.femea.toLowerCase()} já está ${repro.tipo === 'chocagem' ? 'chocando um ovo fecundado' : 'prenha'} — uma cria por vez; espere o filhote nascer.` });
            }
            const emDescanso = femeas.find(m => m.descansoAte && agora < new Date(m.descansoAte).getTime());
            if (emDescanso) {
                const faltaH = Math.ceil((new Date(emDescanso.descansoAte).getTime() - agora) / (60 * 60 * 1000));
                return res.status(400).json({ sucesso: false, codigo: 'femea_descanso', mensagem: `A ${repro.femea.toLowerCase()} está descansando depois da última cria — pode reproduzir de novo em ${faltaH}h.` });
            }
            return res.status(400).json({ sucesso: false, codigo: 'femea_jovem', mensagem: `A ${repro.femea.toLowerCase()} ainda é jovem — só reproduz adulta, com 24h na casa.` });
        }
        if (escolhaMacho.semDisponivel) {
            return res.status(400).json({ sucesso: false, codigo: 'macho_jovem', mensagem: `O ${repro.macho.toLowerCase()} ainda é jovem — só reproduz adulto, com 24h na casa.` });
        }
        const femea = escolhaFemea.morador;
        const macho = escolhaMacho.morador;
        // Validações do casal escolhido (também quando veio por índice).
        if (!worldAnimalAdulto(femea, agora)) {
            const faltaH = Math.ceil((worldAnimalAdultoEm(femea) - agora) / (60 * 60 * 1000));
            return res.status(400).json({ sucesso: false, codigo: 'femea_jovem', mensagem: `${repro.femea} ainda é jovem — só reproduz adulta, com 24h na casa (faltam ${faltaH}h).` });
        }
        if (!worldAnimalAdulto(macho, agora)) {
            const faltaH = Math.ceil((worldAnimalAdultoEm(macho) - agora) / (60 * 60 * 1000));
            return res.status(400).json({ sucesso: false, codigo: 'macho_jovem', mensagem: `${repro.macho} ainda é jovem — só reproduz adulto, com 24h na casa (faltam ${faltaH}h).` });
        }
        if (femea.gestacao) {
            const aguardando = agora >= new Date(femea.gestacao.prontoEm).getTime();
            return res.status(400).json({ sucesso: false, codigo: aguardando ? 'aguardando_vaga' : 'femea_ocupada', mensagem: aguardando
                ? `${repro.femea} tem um filhote aguardando vaga nesta casa — libere uma vaga para ele entrar antes de reproduzir de novo.`
                : `${repro.femea} já está ${repro.tipo === 'chocagem' ? 'chocando um ovo fecundado' : 'prenha'} — uma cria por vez; espere o filhote nascer.` });
        }
        if (femea.descansoAte && agora < new Date(femea.descansoAte).getTime()) {
            const faltaH = Math.ceil((new Date(femea.descansoAte).getTime() - agora) / (60 * 60 * 1000));
            return res.status(400).json({ sucesso: false, codigo: 'femea_descanso', mensagem: `${repro.femea} está descansando depois da última cria — pode reproduzir de novo em ${faltaH}h.` });
        }
        // Casal cuidado: os dois alimentados e com água no ciclo atual.
        for (const [animalCasal, nomeCasal] of [[femea, repro.femea], [macho, repro.macho]]) {
            const est = worldEstadoAnimal(animalCasal, agora);
            if (!est.alimentado || !est.comAgua) {
                const falta = [!est.alimentado ? 'alimentar' : null, !est.comAgua ? 'dar água' : null].filter(Boolean).join(' e ');
                return res.status(400).json({ sucesso: false, codigo: 'casal_sem_cuidado', mensagem: `Para reproduzir, o casal precisa estar cuidado neste ciclo — falta ${falta} para ${nomeCasal.toLowerCase() === repro.femea.toLowerCase() ? 'a' : 'o'} ${nomeCasal.toLowerCase()}.` });
            }
        }
        // §49: destino chocadeira só para aves, com vaga e energia —
        // validado ANTES de qualquer débito.
        let celulaChocadeira = null;
        if (destinoOvo === 'chocadeira') {
            if (repro.tipo !== 'chocagem') {
                return res.status(400).json({ sucesso: false, mensagem: `${repro.femea} fica prenha — só ovos de galinha, pata e perua vão para a chocadeira.` });
            }
            const escolha = worldEscolherChocadeira(world, especie, chocadeiraXPedido, chocadeiraYPedido);
            if (escolha.erro) return res.status(400).json({ sucesso: false, codigo: escolha.erro.codigo, mensagem: escolha.erro.mensagem });
            celulaChocadeira = escolha.celula;
        } else if (destinoOvo !== 'ninho') {
            return res.status(400).json({ sucesso: false, mensagem: 'Destino inválido — o ovo choca no ninho ou na chocadeira.' });
        }
        // Custo: 2 rações próprias (legado primeiro) + 2 águas + taxa SC.
        const custo = worldCustoReproducao(especie);
        const inv = await obterInventarioMundo(req.session.user.id);
        const estoque = { ...(inv.produtos && inv.produtos.toObject ? inv.produtos.toObject() : inv.produtos || {}) };
        const needs = [];
        let restanteRacao = custo.racao.quantidade;
        for (const chave of [custo.racao.legadoChave, custo.racao.chave]) {
            if (!chave || restanteRacao <= 0) continue;
            const usar = Math.min(restanteRacao, estoque[chave] || 0);
            if (usar > 0) { needs.push({ inventario: 'produtos', chave, quantidade: usar }); restanteRacao -= usar; }
        }
        const temAgua = (inv.recursos && inv.recursos.agua) || 0;
        const temEnergia = (inv.recursos && inv.recursos.energia) || 0;
        const energiaChocadeira = celulaChocadeira ? WORLD_CHOCADEIRA.energiaPorOvo : 0;
        const aguaChocadeira = celulaChocadeira ? WORLD_CHOCADEIRA.aguaPorOvo : 0;
        const aguaTotal = custo.agua + aguaChocadeira;
        if (restanteRacao > 0 || temAgua < aguaTotal || temEnergia < energiaChocadeira) {
            const faltas = [];
            if (restanteRacao > 0) faltas.push(`${custo.racao.quantidade} ${custo.racao.nome} (você tem ${(estoque[custo.racao.chave] || 0) + (custo.racao.legadoChave ? (estoque[custo.racao.legadoChave] || 0) : 0)})`);
            if (temAgua < aguaTotal) faltas.push(`${aguaTotal} Água${aguaChocadeira ? ` (${custo.agua} da reprodução + ${aguaChocadeira} da umidade da chocadeira)` : ''} (você tem ${temAgua})`);
            if (temEnergia < energiaChocadeira) faltas.push(`${energiaChocadeira} Energia para aquecer a chocadeira (você tem ${temEnergia})`);
            return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: `Faltam insumos para a reprodução: ${faltas.join(', ')}. Ração extra: ${worldDicaAlimento(custo.racao.chave)}.${temEnergia < energiaChocadeira ? ' ' + worldDicaFaltaRecurso('energia') : ''}${temAgua < aguaTotal ? ' ' + worldDicaFaltaRecurso('agua') : ''} Nada foi debitado.` });
        }
        needs.push({ inventario: 'recursos', chave: 'agua', quantidade: aguaTotal });
        if (energiaChocadeira) needs.push({ inventario: 'recursos', chave: 'energia', quantidade: energiaChocadeira });
        // Débito ATÔMICO da taxa SC (vai ao admin, como as receitas).
        const debito = await User.updateOne(
            { _id: req.session.user.id, saldo: { $gte: custo.custoSC } },
            { $inc: { saldo: -custo.custoSC } }
        );
        if (!debito.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! A reprodução de ${repro.femea.toLowerCase()} custa ${custo.custoSC} SC de taxa, além de ${custo.racao.quantidade} ${custo.racao.nome} e ${custo.agua} águas.` });
        const consumiu = await inventarioDebitarCondicional(req.session.user.id, needs);
        if (!consumiu) {
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: custo.custoSC } });
            return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: 'Insumos insuficientes no inventário para a reprodução.' });
        }
        // Grava a gestação/chocagem na fêmea; falha estorna tudo.
        const iniciadoEm = new Date();
        const prontoEm = new Date(iniciadoEm.getTime() + repro.duracaoHoras * 60 * 60 * 1000);
        const descansoChocadeiraH = celulaChocadeira ? worldDescansoChocadeiraHoras(especie) : null;
        try {
            if (celulaChocadeira) {
                // §49: ovo direto na chocadeira; fêmea livre, descansando
                // metade a partir da saída do ovo.
                if (!celulaChocadeira.ovosChocando) celulaChocadeira.ovosChocando = [];
                celulaChocadeira.ovosChocando.push({ especie, iniciadoEm, prontoEm, filhoteSexo: null, anuncioMercadoId: null, anuncioPrecoSC: null });
                femea.gestacao = null;
                femea.descansoAte = new Date(iniciadoEm.getTime() + descansoChocadeiraH * 60 * 60 * 1000);
            } else {
                femea.gestacao = { tipo: repro.tipo, especie, iniciadoEm, prontoEm, filhoteSexo: null };
            }
            world.updatedAt = iniciadoEm;
            await world.save();
        } catch (eSalvar) {
            femea.gestacao = null;
            if (celulaChocadeira) { celulaChocadeira.ovosChocando = (celulaChocadeira.ovosChocando || []).filter(o => !(o.especie === especie && o.prontoEm && new Date(o.prontoEm).getTime() === prontoEm.getTime())); femea.descansoAte = null; }
            await inventarioCreditar(req.session.user.id, needs).catch(() => {});
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: custo.custoSC } });
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao registrar a reprodução. Nada foi debitado.' });
        }
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const promessas = [
            new Transaction({ userId: user._id, tipo: 'Reprodução SolidWorld', descricao: `Reprodução: ${repro.femea} + ${repro.macho} (${x},${y})`, valor: -custo.custoSC }).save()
        ];
        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += custo.custoSC;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidWorld', descricao: `Reprodução: ${repro.femea} (${user.nome})`, valor: custo.custoSC }).save());
        }
        await Promise.all(promessas);
        const dados = serializarMundo(world, user.saldo, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const vagaLivre = moradores.length < (casaItem.capacidade || 0);
        res.json({
            sucesso: true,
            mensagem: celulaChocadeira
                ? `${repro.femea} pôs um ovo fecundado direto na chocadeira! Ele choca em ${repro.duracaoHoras}h (${repro.tempoReal} na vida real) ocupando ${worldChocadeiraEspacosOvo(especie)} espaço(s), e ela descansa só ${descansoChocadeiraH}h — metade do descanso, porque o ovo foi para a chocadeira.${vagaLivre ? '' : ' Atenção: a casa está lotada — libere uma vaga para o filhote entrar quando nascer.'}`
                : repro.tipo === 'chocagem'
                ? `${repro.femea} pôs um ovo fecundado e começou a chocar! O filhote nasce em ${repro.duracaoHoras}h (${repro.tempoReal} na vida real).${vagaLivre ? '' : ' Atenção: a casa está lotada — libere uma vaga para o filhote entrar quando nascer.'}`
                : `${repro.femea} ficou prenha! O filhote nasce em ${repro.duracaoHoras}h (${repro.tempoReal} na vida real).${vagaLivre ? '' : ' Atenção: a casa está lotada — libere uma vaga para o filhote entrar quando nascer.'}`,
            reproducao: {
                especie, tipo: repro.tipo,
                femeaIdx: escolhaFemea.idx, machoIdx: escolhaMacho.idx,
                nomeFemea: repro.femea, nomeMacho: repro.macho,
                iniciadoEm: iniciadoEm.getTime(), prontoEm: prontoEm.getTime(),
                duracaoHoras: repro.duracaoHoras, descansoHoras: celulaChocadeira ? descansoChocadeiraH : repro.descansoHoras,
                destino: celulaChocadeira ? 'chocadeira' : 'ninho',
                chocadeira: celulaChocadeira ? { x: celulaChocadeira.x, y: celulaChocadeira.y, ocupacaoEspacos: worldChocadeiraOcupacao(celulaChocadeira), capacidadeEspacos: WORLD_CHOCADEIRA.capacidadeEspacos } : null,
                custo: { custoSC: custo.custoSC, racao: custo.racao, agua: custo.agua },
                consumidos: needs, vagaLivre
            },
            mundo: dados,
            inventario: dados.inventario,
            novoSaldo: user.saldo
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao reproduzir os animais.' });
    }
});

// Transferir ovo fecundado para a chocadeira (§49).
// POST /api/world/chocadeira/transferir { x, y, moradorIdx? | ovoIdx?, chocadeiraX?, chocadeiraY? }
// (x,y) é a casa onde o ovo está: moradorIdx = fêmea chocando no ninho;
// ovoIdx = ovo comprado chocando na casa. Custa 2 energia + 1 água
// (aquecer + umidade, como na vida real); a fêmea do
// ninho passa a descansar metade a partir da transferência. Ovo
// anunciado no mercado não transfere (cancele o anúncio antes).
app.post('/api/world/chocadeira/transferir', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const temMoradorIdx = req.body.moradorIdx !== undefined && req.body.moradorIdx !== null;
        const temOvoIdx = req.body.ovoIdx !== undefined && req.body.ovoIdx !== null;
        const moradorIdx = temMoradorIdx ? parseInt(req.body.moradorIdx, 10) : null;
        const ovoIdx = temOvoIdx ? parseInt(req.body.ovoIdx, 10) : null;
        const chocadeiraXPedido = (req.body.chocadeiraX !== undefined && req.body.chocadeiraX !== null) ? parseInt(req.body.chocadeiraX, 10) : null;
        const chocadeiraYPedido = (req.body.chocadeiraY !== undefined && req.body.chocadeiraY !== null) ? parseInt(req.body.chocadeiraY, 10) : null;
        if (!Number.isInteger(x) || !Number.isInteger(y) || (!temMoradorIdx && !temOvoIdx)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        }
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        const casaItem = celula ? WORLD_ITEMS[celula.itemId] : null;
        if (!celula || !casaItem || !casaItem.casaAnimal) {
            return res.status(400).json({ sucesso: false, mensagem: 'Toque na casa onde o ovo está chocando para transferir para a chocadeira.' });
        }
        const agora = Date.now();
        let especie = null;
        let gestacao = null;
        let morador = null;
        let ovoCasa = null;
        if (temOvoIdx) {
            const ovos = celula.ovosChocando || [];
            if (!Number.isInteger(ovoIdx) || ovoIdx < 0 || ovoIdx >= ovos.length) {
                return res.status(400).json({ sucesso: false, mensagem: 'Ovo não encontrado nesta casa.' });
            }
            ovoCasa = ovos[ovoIdx];
            especie = ovoCasa.especie;
            gestacao = ovoCasa;
        } else {
            const moradores = celula.moradores || [];
            if (!Number.isInteger(moradorIdx) || moradorIdx < 0 || moradorIdx >= moradores.length) {
                return res.status(400).json({ sucesso: false, mensagem: 'Animal não encontrado nesta casa.' });
            }
            morador = moradores[moradorIdx];
            if (!morador.gestacao || morador.gestacao.tipo !== 'chocagem') {
                return res.status(400).json({ sucesso: false, mensagem: `${worldNomeAnimalSexo(morador.especie, morador.sexo)} não está chocando um ovo fecundado no ninho.` });
            }
            especie = morador.gestacao.especie;
            gestacao = morador.gestacao;
        }
        if (!WORLD_OVO_FECUNDADO_ESPECIES.includes(especie)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Só ovos de galinha, pata e perua vão para a chocadeira.' });
        }
        if (gestacao.anuncioMercadoId) {
            return res.status(400).json({ sucesso: false, codigo: 'ovo_anunciado', mensagem: 'Este ovo está anunciado no mercado — cancele o anúncio na aba Mercado antes de transferir para a chocadeira. Nada foi debitado.' });
        }
        const prontoEmMs = gestacao.prontoEm ? new Date(gestacao.prontoEm).getTime() : 0;
        if (!prontoEmMs || agora >= prontoEmMs) {
            return res.status(400).json({ sucesso: false, codigo: 'ovo_nascendo', mensagem: 'Este ovo já completou a chocagem — registre o nascimento na casa.' });
        }
        const escolha = worldEscolherChocadeira(world, especie, chocadeiraXPedido, chocadeiraYPedido);
        if (escolha.erro) return res.status(400).json({ sucesso: false, codigo: escolha.erro.codigo, mensagem: escolha.erro.mensagem });
        const celulaChocadeira = escolha.celula;
        const needs = [
            { inventario: 'recursos', chave: 'energia', quantidade: WORLD_CHOCADEIRA.energiaPorOvo },
            { inventario: 'recursos', chave: 'agua', quantidade: WORLD_CHOCADEIRA.aguaPorOvo }
        ];
        const consumiu = await inventarioDebitarCondicional(req.session.user.id, needs);
        if (!consumiu) {
            const inv = await obterInventarioMundo(req.session.user.id);
            const temEnergia = (inv.recursos && inv.recursos.energia) || 0;
            const temAgua = (inv.recursos && inv.recursos.agua) || 0;
            const faltas = [];
            if (temEnergia < WORLD_CHOCADEIRA.energiaPorOvo) faltas.push(`${WORLD_CHOCADEIRA.energiaPorOvo} energia para aquecer (você tem ${temEnergia})`);
            if (temAgua < WORLD_CHOCADEIRA.aguaPorOvo) faltas.push(`${WORLD_CHOCADEIRA.aguaPorOvo} água para a umidade (você tem ${temAgua})`);
            return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: `Falta insumo para a chocadeira: precisa de ${faltas.join(' e ')} por ovo. ${temEnergia < WORLD_CHOCADEIRA.energiaPorOvo ? worldDicaFaltaRecurso('energia') + ' ' : ''}${temAgua < WORLD_CHOCADEIRA.aguaPorOvo ? worldDicaFaltaRecurso('agua') : ''} Nada foi debitado.` });
        }
        const repro = WORLD_REPRODUCAO[especie];
        const descansoH = worldDescansoChocadeiraHoras(especie);
        const ovoTransferido = {
            especie,
            iniciadoEm: gestacao.iniciadoEm,
            prontoEm: gestacao.prontoEm,
            filhoteSexo: gestacao.filhoteSexo || null,
            anuncioMercadoId: null, anuncioPrecoSC: null
        };
        const gestacaoSnapshot = morador ? { tipo: 'chocagem', especie, iniciadoEm: gestacao.iniciadoEm, prontoEm: gestacao.prontoEm, filhoteSexo: gestacao.filhoteSexo || null, anuncioMercadoId: null, anuncioPrecoSC: null } : null;
        const descansoAnterior = morador ? (morador.descansoAte || null) : null;
        try {
            if (morador) {
                morador.gestacao = null;
                morador.descansoAte = new Date(agora + descansoH * 60 * 60 * 1000);
            } else {
                celula.ovosChocando.splice(ovoIdx, 1);
            }
            if (!celulaChocadeira.ovosChocando) celulaChocadeira.ovosChocando = [];
            celulaChocadeira.ovosChocando.push(ovoTransferido);
            world.updatedAt = new Date();
            await world.save();
        } catch (eSalvar) {
            if (morador) { morador.gestacao = gestacaoSnapshot; morador.descansoAte = descansoAnterior; }
            else if (!(celula.ovosChocando || []).some(o => o.prontoEm && new Date(o.prontoEm).getTime() === prontoEmMs && o.especie === especie)) celula.ovosChocando.push(ovoTransferido);
            celulaChocadeira.ovosChocando = (celulaChocadeira.ovosChocando || []).filter(o => !(o.especie === especie && o.prontoEm && new Date(o.prontoEm).getTime() === prontoEmMs));
            await inventarioCreditar(req.session.user.id, needs).catch(() => {});
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao transferir o ovo. Nada foi debitado.' });
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const faltaH = Math.max(1, Math.ceil((prontoEmMs - agora) / (60 * 60 * 1000)));
        res.json({
            sucesso: true,
            mensagem: morador
                ? `Ovo de ${repro.femea.toLowerCase()} transferido para a chocadeira (${worldChocadeiraOcupacao(celulaChocadeira)}/${WORLD_CHOCADEIRA.capacidadeEspacos} espaços)! Ele nasce em ${faltaH}h e a ${repro.femea.toLowerCase()} descansa só ${descansoH}h — metade do descanso, porque o ovo foi para a chocadeira.`
                : `Ovo de ${repro.femea.toLowerCase()} transferido para a chocadeira (${worldChocadeiraOcupacao(celulaChocadeira)}/${WORLD_CHOCADEIRA.capacidadeEspacos} espaços)! Ele nasce em ${faltaH}h, com o tempo restante preservado.`,
            chocadeira: { x: celulaChocadeira.x, y: celulaChocadeira.y, ocupacaoEspacos: worldChocadeiraOcupacao(celulaChocadeira), capacidadeEspacos: WORLD_CHOCADEIRA.capacidadeEspacos },
            mundo: dados, inventario: dados.inventario
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao transferir o ovo para a chocadeira.' });
    }
});

// Registrar nascimento(s) de uma casa (§46).
// POST /api/world/animais/nascimento { x, y }
// Os nascimentos vencidos também entram sozinhos ao carregar o perfil
// (status/qualquer ação) e quando o abate libera vaga; esta rota é a
// ação explícita da UI e é IDEMPOTENTE: chamar de novo não duplica
// filhote nem XP. Casa lotada: responde aguardando_vaga, sem perder o
// filhote — ele entra quando uma vaga liberar.
app.post('/api/world/animais/nascimento', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const casaItem = WORLD_ITEMS[celula.itemId];
        if (!casaItem || (!casaItem.casaAnimal && celula.itemId !== 'chocadeira')) return res.status(400).json({ sucesso: false, mensagem: 'Este lote não é uma casa de animais nem a chocadeira — filhotes nascem dentro da casa da espécie.' });
        // obterPerfilMundo já processou os vencidos com vaga; processa de
        // novo por segurança (idempotente — sem gestação vencida, nada muda).
        const agora = Date.now();
        const novos = worldProcessarNascimentos(world, agora);
        if (novos.length) {
            world.updatedAt = new Date();
            await world.save();
        }
        const recentes = (worldNascimentosRecentes.get(world) || []).filter(n => n.x === x && n.y === y || (n.chocadeira && n.chocadeira.x === x && n.chocadeira.y === y));
        const nascimentos = [...recentes, ...novos.filter(n => n.x === x && n.y === y || (n.chocadeira && n.chocadeira.x === x && n.chocadeira.y === y))];
        const casa = worldCasaInfo(celula, agora);
        const chocadeiraInfo = worldChocadeiraInfo(celula, world, agora);
        const aguardando = casa ? casa.reproducao.gestacoes.filter(g => g.estado === 'aguardando_vaga')
            : (chocadeiraInfo ? chocadeiraInfo.ovos.filter(o => o.estado === 'aguardando_vaga') : []);
        const emAndamento = casa ? casa.reproducao.gestacoes.filter(g => g.estado === 'chocando' || g.estado === 'prenhez')
            : (chocadeiraInfo ? chocadeiraInfo.ovos.filter(o => o.estado === 'chocando') : []);
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        let mensagem;
        if (nascimentos.length) {
            mensagem = nascimentos.map(n => `Nasceu um filhote: ${n.nome} ${n.sexo === 'femea' ? '(fêmea)' : '(macho)'}${n.nomeMae ? ` de ${n.nomeMae.toLowerCase()}` : n.origem === 'chocadeira' ? ' do ovo que estava na chocadeira' : ' do ovo fecundado que estava chocando nesta casa'}! +${n.xpGanho} XP. Ele é jovem por 24h — alimente e dê água para preparar o primeiro ciclo.`).join(' ');
        } else if (aguardando.length) {
            mensagem = casa
                ? `O filhote já nasceu, mas a casa está lotada (${casa.total}/${casa.capacidade}) — ele está aguardando vaga e entra assim que uma liberar (abata ou remova outro animal). Nada se perde.`
                : 'Um filhote já chocou na chocadeira, mas não há vaga na casa da espécie — ele está aguardando vaga na chocadeira e entra assim que uma liberar. Nada se perde.';
        } else if (emAndamento.length) {
            const g = emAndamento[0];
            const faltaH = Math.max(1, Math.ceil(g.restanteMs / (60 * 60 * 1000)));
            mensagem = (g.tipo === 'chocagem' || !casa)
                ? `O ovo fecundado ainda está chocando — o filhote nasce em ${faltaH}h.`
                : `A fêmea ainda está prenha — o filhote nasce em ${faltaH}h.`;
        } else {
            mensagem = casa ? 'Nenhum nascimento para registrar nesta casa agora.' : 'Nenhum ovo para registrar na chocadeira agora.';
        }
        res.json({
            sucesso: true,
            mensagem,
            nascimentos,
            aguardandoVaga: aguardando,
            gestacoes: casa ? casa.reproducao.gestacoes : [],
            chocadeira: chocadeiraInfo,
            mundo: dados,
            inventario: dados.inventario
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao registrar o nascimento.' });
    }
});

// Abater um animal adulto no Frigorífico.
// POST /api/world/animais/abater { x, y, moradorIdx?, especie? }
// - (x,y) é a casa do animal (moradorIdx = índice na casa) ou o animal
//   antigo solto no mapa (sem moradorIdx). `especie`, quando enviada,
//   precisa bater com o animal naquele índice (guarda contra índice
//   deslocado por outra ação).
// - Exige um Frigorífico na cidade, animal adulto (comprado há >= 24h) e
//   espécie abatível (WORLD_ABATE). O custo SC vai ao admin (débito
//   atômico condicional); o animal sai da casa (vaga libera) e a carne +
//   subprodutos ficam numa WorldProduction 'abate_<especie>' com outputs
//   gravados, coletável em /coletar-producao após o tempo de processamento.
// - Atomicidade: valida tudo antes de debitar; se salvar o mundo falhar,
//   estorna o custo; se criar a produção falhar, devolve o animal à casa
//   (mesmo índice) e estorna — nunca debita sem entregar nem duplica.
app.post('/api/world/animais/abater', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const moradorIdx = (req.body.moradorIdx !== undefined && req.body.moradorIdx !== null) ? parseInt(req.body.moradorIdx, 10) : null;
        const especiePedida = req.body.especie ? String(req.body.especie) : null;
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const frigorifico = world.cells.find(c => c.itemId === 'frigorifico');
        if (!frigorifico) return res.status(400).json({ sucesso: false, mensagem: 'Você precisa de um Frigorífico na cidade para abater animais (900 SC, nível 5).' });
        // Qual animal? Morador da casa ou animal antigo solto no mapa.
        const casaItem = WORLD_ITEMS[celula.itemId];
        let especie = null;
        let morador = null;
        let compradoEm = null;
        if (casaItem && casaItem.casaAnimal) {
            const moradores = celula.moradores || [];
            if (!Number.isInteger(moradorIdx) || moradorIdx < 0 || moradorIdx >= moradores.length) {
                return res.status(400).json({ sucesso: false, mensagem: 'Animal não encontrado nesta casa.' });
            }
            morador = moradores[moradorIdx];
            especie = morador.especie;
            compradoEm = morador.compradoEm;
        } else if (WORLD_ANIMAIS[celula.itemId]) {
            if (moradorIdx !== null) return res.status(400).json({ sucesso: false, mensagem: 'Este animal mora solto no mapa — abata sem moradorIdx.' });
            especie = celula.itemId;
            compradoEm = celula.placedAt;
        } else {
            return res.status(400).json({ sucesso: false, mensagem: 'Este lote não tem animal para abater.' });
        }
        if (especiePedida && especiePedida !== especie) {
            return res.status(400).json({ sucesso: false, mensagem: 'Este animal não é o que você selecionou — atualize a cidade e tente de novo.' });
        }
        const sexoAnimal = morador ? morador.sexo : celula.sexo;
        const nomeAnimal = worldNomeAnimalSexo(especie, sexoAnimal);
        const abate = WORLD_ABATE[especie];
        if (!abate) {
            return res.status(400).json({ sucesso: false, mensagem: `${nomeAnimal} não é animal de corte — gato, cachorro, cavalo, abelha, peixe e tilápia não são abatidos no Frigorífico.` });
        }
        // §47: animal anunciado no mercado não abate (a reserva é do
        // anúncio até vender/cancelar/expirar). Jovem já não abatia;
        // isto cobre o anúncio vencido ainda não expirado.
        if (morador && morador.anuncioMercadoId) {
            return res.status(400).json({ sucesso: false, codigo: 'filhote_anunciado', mensagem: `${nomeAnimal} está anunciado no mercado entre jogadores — cancele o anúncio na aba Mercado antes de abater.` });
        }
        // §46: fêmea prenha/chocando (ou com filhote aguardando vaga)
        // NÃO abate — o filhote se perderia. Em descanso, abate normal;
        // o pai pode ser abatido durante a gestação.
        if (morador && morador.gestacao) {
            const g = morador.gestacao;
            const aguardando = Date.now() >= new Date(g.prontoEm).getTime();
            return res.status(400).json({ sucesso: false, codigo: 'femea_gestante', mensagem: aguardando
                ? `${nomeAnimal} tem um filhote aguardando vaga nesta casa — libere uma vaga (abata ou remova outro animal) para o filhote entrar antes de abater a mãe.`
                : `${nomeAnimal} está ${g.tipo === 'chocagem' ? 'chocando um ovo fecundado' : 'prenha'} e não pode ser abatida agora — espere o filhote nascer.` });
        }
        const idadeMs = compradoEm ? (Date.now() - new Date(compradoEm).getTime()) : WORLD_ABATE_IDADE_MIN_MS;
        if (idadeMs < WORLD_ABATE_IDADE_MIN_MS) {
            const faltaH = Math.ceil((WORLD_ABATE_IDADE_MIN_MS - idadeMs) / (60 * 60 * 1000));
            return res.status(400).json({ sucesso: false, mensagem: `${nomeAnimal} ainda não é adulto para o abate — falta(m) ${faltaH}h (1 ciclo de 24h na casa).` });
        }
        // §45: abate no Frigorífico consome energia+água (câmara fria +
        // higienização). Valida ANTES de debitar qualquer coisa.
        const invAbate = await obterInventarioMundo(req.session.user.id);
        const faltamAbate = ['energia', 'agua'].filter(k => ((invAbate.recursos && invAbate.recursos[k]) || 0) < WORLD_CONSUMO_ABATE[k]);
        if (faltamAbate.length) {
            const lista = faltamAbate.map(k => `${WORLD_CONSUMO_ABATE[k]} ${worldNomeProdutoServidor(k)} (você tem ${(invAbate.recursos && invAbate.recursos[k]) || 0})`).join(', ');
            const dicas = faltamAbate.map(k => worldDicaFaltaRecurso(k)).join(' ');
            return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: `Faltam insumos para o abate no Frigorífico: ${lista}. ${dicas}` });
        }
        // Débito ATÔMICO do custo do abate (vai ao admin, como as receitas).
        const debito = await User.updateOne(
            { _id: req.session.user.id, saldo: { $gte: abate.custoSC } },
            { $inc: { saldo: -abate.custoSC } }
        );
        if (!debito.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! O abate de ${nomeAnimal} custa ${abate.custoSC} SC.` });
        // §45: debita energia+água (condicional); se falhar, estorna o SC.
        const consumiuAbate = await inventarioDebitarCondicional(req.session.user.id, [
            { inventario: 'recursos', chave: 'energia', quantidade: WORLD_CONSUMO_ABATE.energia },
            { inventario: 'recursos', chave: 'agua', quantidade: WORLD_CONSUMO_ABATE.agua }
        ]);
        if (!consumiuAbate) {
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: abate.custoSC } });
            return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: 'Faltam insumos para o abate no Frigorífico: energia e água. ' + worldDicaFaltaRecurso('energia') });
        }
        // Tira o animal da casa (vaga libera) ou do mapa (lote libera) e
        // grava a produção do abate. Qualquer falha devolve animal + custo.
        const celulaSolta = morador ? null : { x: celula.x, y: celula.y, itemId: celula.itemId, sexo: celula.sexo || null, placedAt: celula.placedAt, lastCollected: celula.lastCollected, alimentadoEm: celula.alimentadoEm || null, aguaEm: celula.aguaEm || null };
        const moradorRemovido = morador ? { especie: morador.especie, sexo: morador.sexo || null, compradoEm: morador.compradoEm, lastCollected: morador.lastCollected, alimentadoEm: morador.alimentadoEm || null, aguaEm: morador.aguaEm || null, descansoAte: morador.descansoAte || null, gestacao: morador.gestacao || null } : null;
        let prod = null;
        let nascimentosAbate = [];
        try {
            if (morador) celula.moradores.splice(moradorIdx, 1);
            else world.cells = world.cells.filter(c => !(c.x === x && c.y === y));
            // §46: a vaga liberada pode receber um filhote que aguardava
            // vaga nesta casa — entra agora, no mesmo save.
            nascimentosAbate = worldProcessarNascimentos(world, Date.now());
            world.updatedAt = new Date();
            await world.save();
            const agora = new Date();
            prod = await new WorldProduction({
                userId: req.session.user.id,
                buildingCellId: `${frigorifico.x},${frigorifico.y}`,
                buildingItemId: 'frigorifico',
                receitaId: 'abate_' + especie,
                inputs: { animal: especie, recursos: { ...WORLD_CONSUMO_ABATE } }, // §45
                outputs: abate.outputs,
                custoSC: abate.custoSC,
                startedAt: agora,
                finishesAt: new Date(agora.getTime() + abate.duracaoMin * 60 * 1000),
                status: 'produzindo'
            }).save();
        } catch (eAbate) {
            // Desfaz: animal volta para onde estava e o custo é estornado.
            try {
                const mundoAtual = await WorldProfile.findOne({ userId: req.session.user.id });
                if (mundoAtual) {
                    if (moradorRemovido) {
                        const casaAtual = mundoAtual.cells.find(c => c.x === x && c.y === y);
                        if (casaAtual && !casaAtual.moradores.some(m => m.especie === moradorRemovido.especie && String(m.compradoEm) === String(moradorRemovido.compradoEm))) {
                            casaAtual.moradores.splice(Math.min(moradorIdx, casaAtual.moradores.length), 0, moradorRemovido);
                        }
                    } else if (celulaSolta && !mundoAtual.cells.some(c => c.x === x && c.y === y)) {
                        mundoAtual.cells.push(celulaSolta);
                    }
                    mundoAtual.updatedAt = new Date();
                    await mundoAtual.save();
                }
            } catch (eDesfaz) { /* melhor esforço; o estorno abaixo sempre roda */ }
            await inventarioCreditar(req.session.user.id, [
                { inventario: 'recursos', chave: 'energia', quantidade: WORLD_CONSUMO_ABATE.energia },
                { inventario: 'recursos', chave: 'agua', quantidade: WORLD_CONSUMO_ABATE.agua }
            ]).catch(() => {});
            await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: abate.custoSC } });
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao abater o animal. Nada foi alterado e o custo foi estornado.' });
        }
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const promessas = [
            new Transaction({ userId: user._id, tipo: 'Abate SolidWorld', descricao: `Abate de ${nomeAnimal} no Frigorífico (${x},${y})`, valor: -abate.custoSC }).save()
        ];
        if (admin && user.email !== ADMIN_EMAIL) {
            admin.saldo += abate.custoSC;
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidWorld', descricao: `Abate: ${nomeAnimal} (${user.nome})`, valor: abate.custoSC }).save());
        }
        await Promise.all(promessas);
        const dados = serializarMundo(world, user.saldo, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const saidasTxt = Object.entries(abate.outputs.produtos).map(([k, q]) => `${q} ${worldNomeProdutoServidor(k)}`).join(' + ');
        res.json({
            sucesso: true,
            mensagem: `${nomeAnimal} foi para o Frigorífico. Em ${abate.duracaoMin} min você coleta: ${saidasTxt}. A vaga na casa ficou livre.${nascimentosAbate.length ? ` Um filhote que aguardava vaga entrou na casa: ${nascimentosAbate.map(n => n.nome).join(', ')}!` : ''}`,
            producao: { id: prod._id, receitaId: prod.receitaId, buildingCellId: prod.buildingCellId, startedAt: prod.startedAt, finishesAt: prod.finishesAt, status: prod.status },
            abate: { especie, sexo: sexoAnimal || null, nome: nomeAnimal, custoSC: abate.custoSC, duracaoMin: abate.duracaoMin, outputs: abate.outputs },
            nascimentos: nascimentosAbate,
            mundo: dados,
            inventario: dados.inventario,
            novoSaldo: user.saldo
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao abater o animal.' });
    }
});

// Coletar resíduos de um lote-fonte (manual, 1x por ciclo de 24h por lote).
// POST /api/world/residuos/coletar { x, y }
// Sem SC direto: o resíduo é insumo do Centro de Reciclagem. +2 XP.
app.post('/api/world/residuos/coletar', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const info = worldResiduoInfo(celula, Date.now());
        const nomeItem = (WORLD_ITEMS[celula.itemId] || {}).nome || celula.itemId;
        if (!info) return res.status(400).json({ sucesso: false, mensagem: `${nomeItem} não gera resíduos para coletar. Colete em casas com moradores, Restaurante, Mercado, Centro Comercial ou casas de animais.` });
        if (!info.disponivel) {
            if (info.motivo === 'sem_morador') return res.status(400).json({ sucesso: false, mensagem: `${nomeItem} ainda não tem moradores — sem morador, sem resíduo para coletar.` });
            if (info.motivo === 'sem_animal') return res.status(400).json({ sucesso: false, mensagem: `${nomeItem} ainda não tem animais dentro — sem animal, sem resíduo orgânico para coletar.` });
            const faltaH = Math.max(1, Math.ceil((info.proximaColetaEm - Date.now()) / (60 * 60 * 1000)));
            return res.status(400).json({ sucesso: false, mensagem: `Os resíduos deste lote já foram coletados neste ciclo — volte em ${faltaH}h.` });
        }
        const creditos = Object.entries(info.rende).map(([chave, quantidade]) => ({ inventario: 'produtos', chave, quantidade }));
        // Marca o cooldown + XP e salva ANTES de creditar; se o crédito
        // falhar, desmarca (nunca marca sem entregar).
        celula.ultimoResiduoEm = new Date();
        world.xp += WORLD_RESIDUOS.xp;
        world.xpTotal += WORLD_RESIDUOS.xp;
        const subiu = processarSubidaDeNivelMundo(world);
        world.updatedAt = new Date();
        await world.save();
        try {
            await obterInventarioMundo(req.session.user.id);
            await inventarioCreditar(req.session.user.id, creditos);
        } catch (eInv) {
            celula.ultimoResiduoEm = null;
            world.updatedAt = new Date();
            await world.save().catch(() => {});
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao guardar os resíduos. Tente de novo.' });
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const resumo = creditos.map(c => `+${c.quantidade} ${worldNomeProdutoServidor(c.chave)}`).join(', ');
        res.json({
            sucesso: true,
            mensagem: `Resíduos coletados em ${nomeItem}: ${resumo}. Leve ao Centro de Reciclagem! +${WORLD_RESIDUOS.xp} XP.${subiu > 0 ? ` Você subiu para o nível ${world.level}!` : ''}`,
            residuos: creditos,
            xpGanho: WORLD_RESIDUOS.xp,
            subiuNivel: subiu > 0 ? world.level : 0,
            mundo: dados,
            inventario: dados.inventario
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao coletar os resíduos.' });
    }
});

// Aplicar adubo orgânico numa plantação (1x por plantio, efeito na colheita).
// POST /api/world/adubar { x, y }
// Consome 1 adubo do inventário (débito condicional) e marca c.adubadoEm;
// a colheita final credita +50% do produto/recurso da espécie. Planta já
// pronta, já adubada ou sem plantio por semente: recusa sem consumir nada.
app.post('/api/world/adubar', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: `Sua cidade está suspensa no SolidWorld. Motivo: ${world.suspensoMotivo || 'decisão do CEO'}.` });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote.' });
        const nomeItem = (WORLD_ITEMS[celula.itemId] || {}).nome || celula.itemId;
        const plantio = worldCalcularPlantio(celula, Date.now());
        if (!plantio) return res.status(400).json({ sucesso: false, mensagem: `${nomeItem} não é uma plantação nascida de semente — o adubo só entra em plantio por semente ainda crescendo.` });
        if (plantio.pronta) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta já está pronta para colher — adubar agora não muda o rendimento.' });
        if (celula.adubadoEm) return res.status(400).json({ sucesso: false, mensagem: 'Esta plantação já foi adubada neste plantio (1 adubo por plantio).' });
        const consumiu = await inventarioDebitarCondicional(req.session.user.id, [{ inventario: 'produtos', chave: WORLD_ADUBO.produto, quantidade: 1 }]);
        if (!consumiu) return res.status(400).json({ sucesso: false, mensagem: 'Você não tem Adubo Orgânico no inventário. Produza no Centro de Reciclagem (6 Resíduo Orgânico + 2 Capim) ou compre no mercado entre jogadores.' });
        try {
            celula.adubadoEm = new Date();
            world.updatedAt = new Date();
            await world.save();
        } catch (eSalvar) {
            await inventarioCreditar(req.session.user.id, [{ inventario: 'produtos', chave: WORLD_ADUBO.produto, quantidade: 1 }]);
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao adubar. Seu adubo foi devolvido.' });
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const bonus = worldBonusAdubo(celula);
        res.json({
            sucesso: true,
            mensagem: `Plantação adubada! Na colheita final ela rende +${bonus ? bonus.quantidade : 0} ${bonus ? worldNomeProdutoServidor(bonus.chave) : ''} a mais (+50%).`,
            plantio: worldCalcularPlantio(celula, Date.now()),
            bonusAdubo: bonus,
            mundo: dados,
            inventario: dados.inventario
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao adubar a plantação.' });
    }
});

// =========================================================================
// --- EXPANSÃO SOLIDCOIN WORLD: inventário, produção, mercado da cidade ---
// =========================================================================

app.get('/api/world/inventario', checkAuthenticated, async (req, res) => {
    try {
        const inv = await obterInventarioMundo(req.session.user.id);
        res.json({ sucesso: true, inventario: serializarInventario(inv) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o inventário.' });
    }
});

app.get('/api/world/receitas', checkAuthenticated, async (req, res) => {
    try {
        res.json({ sucesso: true, receitas: worldReceitasSerializadas(), consumoPredios: WORLD_CONSUMO_PREDIO, consumoAbate: WORLD_CONSUMO_ABATE, precosCidade: WORLD_PRODUCT_PRICES, raridadeProdutos: WORLD_PRODUCT_RARITY, precosSugeridos: worldPrecosSugeridos(), multiplicadoresRaridade: WORLD_RARITY_PRICE_MULTIPLIER, cadeias: worldCadeias(), abate: WORLD_ABATE, residuos: WORLD_RESIDUOS, adubo: WORLD_ADUBO, reproducao: worldReproducaoSerializada(), filhotesMercado: worldFilhotesMercadoSerializado(), chocadeira: worldChocadeirasResumo({ cells: [] }, Date.now()), construcaoMateriais: worldConstrucaoMateriaisSerializado() });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as receitas.' });
    }
});

// §69 (20/12/2026): produzir em QUANTIDADE em todas as fábricas —
// pedido de Amaury ("colocar a quantidade de ração que quero produzir
// e um botão máximo que os ingredientes dá para fazer, não só nessa
// fábrica mas em todas"). quantidade = nº de produções da receita de
// uma vez (1 a 999): insumos (ingredientes + energia/água do prédio),
// custo SC e saídas multiplicados, débito atômico do total — sem
// ingrediente/saldo para tudo, recusa clara sem debitar nada. TEMPO:
// o mesmo da receita (o lote roda em paralelo, igual a clicar N
// vezes, que já era permitido — economia intacta). XP proporcional:
// +10 por produção ao coletar, como coletar N produções separadas.
const WORLD_PRODUCAO_QTD_MAX = 999;
function worldMultiplicarMapaQtd(mapa, qtd) {
    const out = {};
    for (const [tipo, itens] of Object.entries(mapa || {})) {
        out[tipo] = {};
        for (const [chave, v] of Object.entries(itens || {})) out[tipo][chave] = v * qtd;
    }
    return out;
}
app.post('/api/world/produzir', checkAuthenticated, async (req, res) => {
    try {
        const receitaId = String(req.body.receitaId || '');
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const quantidade = (req.body.quantidade === undefined || req.body.quantidade === null)
            ? 1 : parseInt(req.body.quantidade, 10);
        const receita = WORLD_RECIPES[receitaId];
        if (!receita) return res.status(400).json({ sucesso: false, mensagem: 'Receita inválida.' });
        if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > WORLD_PRODUCAO_QTD_MAX) {
            return res.status(400).json({ sucesso: false, codigo: 'quantidade_invalida', mensagem: `Quantidade inválida: escolha de 1 a ${WORLD_PRODUCAO_QTD_MAX} produções de uma vez.` });
        }
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        if (!celula || celula.itemId !== receita.buildingItemId) return res.status(400).json({ sucesso: false, mensagem: `Você precisa de um(a) ${receita.buildingNome} neste lote para esta receita.` });
        // §45: insumos efetivos = ingredientes + consumo de energia/agua
        // do predio (debitados juntos, ao iniciar). Moinho manual nas
        // basicas: consumo zero.
        const inputsEfetivos = worldMultiplicarMapaQtd(worldInputsEfetivos(receita), quantidade);
        const custoTotalSC = (receita.custoSC || 0) * quantidade;
        const outputsTotal = worldMultiplicarMapaQtd(receita.outputs, quantidade);
        const needs = [];
        for (const [chave, qtd] of Object.entries(inputsEfetivos.recursos || {})) needs.push({ inventario: 'recursos', chave, quantidade: qtd });
        for (const [chave, qtd] of Object.entries(inputsEfetivos.produtos || {})) needs.push({ inventario: 'produtos', chave, quantidade: qtd });
        const inv = await obterInventarioMundo(req.session.user.id);
        const faltam = needs.filter(n => ((inv[n.inventario] && inv[n.inventario][n.chave]) || 0) < n.quantidade);
        if (faltam.length) {
            const lista = faltam.map(n => `${n.quantidade} ${worldNomeProdutoServidor(n.chave)} (você tem ${(inv[n.inventario] && inv[n.inventario][n.chave]) || 0})`).join(', ');
            const prefixoQtd = quantidade > 1 ? `Para produzir ${quantidade}× ${receita.nome}, f` : 'F';
            const dicas = [...new Set(faltam.map(n => worldDicaFaltaRecurso(n.chave)).filter(Boolean))].join(' ');
            return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: `${prefixoQtd}altam insumos: ${lista}.${dicas ? ' ' + dicas : ''} Nada foi debitado.` });
        }
        // Custo SC: débito atômico condicional; o valor vai para o admin.
        if (custoTotalSC > 0) {
            const debito = await User.updateOne({ _id: req.session.user.id, saldo: { $gte: custoTotalSC } }, { $inc: { saldo: -custoTotalSC } });
            if (!debito.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! ${quantidade > 1 ? `Produzir ${quantidade}× ${receita.nome} custa` : 'Esta produção custa'} ${custoTotalSC} SC. Nada foi debitado.` });
        }
        // Consome os insumos (condicional — se falhar aqui, estorna o SC).
        if (needs.length) {
            const consumiu = await inventarioDebitarCondicional(req.session.user.id, needs);
            if (!consumiu) {
                if (custoTotalSC > 0) await User.updateOne({ _id: req.session.user.id }, { $inc: { saldo: custoTotalSC } });
                return res.status(400).json({ sucesso: false, mensagem: 'Insumos insuficientes no inventário.' });
            }
        }
        const agora = new Date();
        const prod = await new WorldProduction({
            userId: req.session.user.id,
            buildingCellId: `${x},${y}`,
            buildingItemId: receita.buildingItemId,
            receitaId,
            quantidade, // §69: nº de produções do lote (XP proporcional)
            inputs: inputsEfetivos, // §45/§69: grava o total debitado (com energia/agua)
            outputs: outputsTotal,
            custoSC: custoTotalSC,
            startedAt: agora,
            finishesAt: new Date(agora.getTime() + receita.duracaoMin * 60 * 1000),
            status: 'produzindo'
        }).save();
        if (custoTotalSC > 0) {
            const user = await User.findById(req.session.user.id);
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            const nomeQtd = quantidade > 1 ? `${quantidade}× ${receita.nome}` : receita.nome;
            const promessas = [new Transaction({ userId: user._id, tipo: 'Produção SolidWorld', descricao: `${nomeQtd} (${receita.buildingNome})`, valor: -custoTotalSC }).save()];
            if (admin && user.email !== ADMIN_EMAIL) {
                admin.saldo += custoTotalSC;
                promessas.push(admin.save());
                promessas.push(new Transaction({ userId: admin._id, tipo: 'Recebimento SolidWorld', descricao: `Produção: ${nomeQtd} (${user.nome})`, valor: custoTotalSC }).save());
            }
            await Promise.all(promessas);
        }
        res.json({ sucesso: true, mensagem: `${quantidade > 1 ? `${quantidade}× ` : ''}${receita.nome} em produção! Fica pronto em ${receita.duracaoMin} min.`, producao: { id: prod._id, receitaId, quantidade, outputs: outputsTotal, buildingCellId: prod.buildingCellId, startedAt: prod.startedAt, finishesAt: prod.finishesAt, status: prod.status } });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao iniciar a produção.' });
    }
});

app.post('/api/world/coletar-producao', checkAuthenticated, async (req, res) => {
    try {
        const producaoId = String(req.body.producaoId || '');
        const prod = await WorldProduction.findById(producaoId);
        if (!prod || String(prod.userId) !== String(req.session.user.id)) return res.status(404).json({ sucesso: false, mensagem: 'Produção não encontrada.' });
        if (prod.status === 'coletado') return res.status(400).json({ sucesso: false, mensagem: 'Esta produção já foi coletada.' });
        if (Date.now() < new Date(prod.finishesAt).getTime()) {
            const faltaMin = Math.ceil((new Date(prod.finishesAt).getTime() - Date.now()) / 60000);
            return res.status(400).json({ sucesso: false, mensagem: `Ainda em produção. Falta(m) ${faltaMin} min.` });
        }
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        // Marca como coletada numa única operação condicional (anti-duplo-clique).
        const marcado = await WorldProduction.updateOne({ _id: prod._id, status: { $ne: 'coletado' } }, { $set: { status: 'coletado' } });
        if (!marcado.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: 'Esta produção já foi coletada.' });
        const credits = [];
        for (const [chave, qtd] of Object.entries((prod.outputs && prod.outputs.recursos) || {})) credits.push({ inventario: 'recursos', chave, quantidade: qtd });
        for (const [chave, qtd] of Object.entries((prod.outputs && prod.outputs.produtos) || {})) credits.push({ inventario: 'produtos', chave, quantidade: qtd });
        if (credits.length) await inventarioCreditar(req.session.user.id, credits);
        // §69: lote de N produções rende +10 XP por produção, igual a
        // coletar N produções separadas (abate/antigas: quantidade 1).
        const xpProducao = WORLD_PRODUCTION_XP * Math.max(1, parseInt(prod.quantidade, 10) || 1);
        world.xp += xpProducao;
        world.xpTotal += xpProducao;
        const subiu = processarSubidaDeNivelMundo(world);
        world.updatedAt = new Date();
        await world.save();
        const receita = WORLD_RECIPES[prod.receitaId] || {};
        // Economia fase 2 (§44): produção de abate (receitaId abate_<especie>).
        const nomeProducao = receita.nome || (String(prod.receitaId).startsWith('abate_')
            ? `Abate de ${(WORLD_ITEMS[String(prod.receitaId).slice(6)] || {}).nome || String(prod.receitaId).slice(6)}`
            : prod.receitaId);
        res.json({ sucesso: true, mensagem: `${nomeProducao} pronto! +${xpProducao} XP.${subiu > 0 ? ` Você subiu para o nível ${world.level}!` : ''}`, produtos: credits, xpGanho: xpProducao, subiuNivel: subiu > 0 ? world.level : 0 });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao coletar a produção.' });
    }
});

app.post('/api/world/vender-produto', checkAuthenticated, async (req, res) => {
    try {
        const produto = String(req.body.produto || '');
        const quantidade = parseInt(req.body.quantidade, 10);
        const precoUnitario = WORLD_PRODUCT_PRICES[produto];
        if (precoUnitario === undefined) return res.status(400).json({ sucesso: false, mensagem: 'Produto inválido para venda no mercado da cidade.' });
        if (!Number.isInteger(quantidade) || quantidade <= 0) return res.status(400).json({ sucesso: false, mensagem: 'Quantidade inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const totalSC = precoUnitario * quantidade;
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        // A cidade compra com o saldo do admin (nunca cria SC do nada).
        if (user.email !== ADMIN_EMAIL && (!admin || admin.saldo < totalSC)) {
            return res.status(400).json({ sucesso: false, mensagem: 'O mercado da cidade está sem saldo no momento. Tente mais tarde!' });
        }
        const debitou = await inventarioDebitarCondicional(req.session.user.id, [{ inventario: 'produtos', chave: produto, quantidade }]);
        if (!debitou) return res.status(400).json({ sucesso: false, mensagem: `Você não tem ${quantidade} ${produto} no inventário.` });
        // Debita o admin de forma atômica (vale também quando o vendedor é o
        // próprio admin: débito + crédito no mesmo saldo = líquido zero).
        // Se falhar, devolve os produtos ao inventário.
        const debitoAdmin = await User.updateOne({ _id: admin._id, saldo: { $gte: totalSC } }, { $inc: { saldo: -totalSC } });
        if (!debitoAdmin.modifiedCount) {
            await inventarioCreditar(req.session.user.id, [{ inventario: 'produtos', chave: produto, quantidade }]);
            return res.status(400).json({ sucesso: false, mensagem: 'O mercado da cidade está sem saldo no momento. Tente mais tarde!' });
        }
        const userAtual = await User.findById(req.session.user.id);
        userAtual.saldo += totalSC;
        await userAtual.save();
        await new Transaction({ userId: userAtual._id, tipo: 'Venda Produto SolidWorld', descricao: `Venda ao mercado da cidade: ${quantidade}x ${produto}`, valor: totalSC }).save();
        await new Transaction({ userId: admin._id, tipo: 'Compra Produto SolidWorld', descricao: `Mercado da cidade: ${quantidade}x ${produto} de ${userAtual.nome}`, valor: -totalSC }).save();
        world.totalVendasSC = (world.totalVendasSC || 0) + totalSC;
        world.totalProdutosVendidos = (world.totalProdutosVendidos || 0) + quantidade;
        world.updatedAt = new Date();
        await world.save();
        res.json({ sucesso: true, mensagem: `Você vendeu ${quantidade}x ${produto} ao mercado da cidade por ${totalSC} SC!`, totalSC, novoSaldo: userAtual.saldo });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao vender o produto.' });
    }
});

// =========================================================================
// --- ENCOMENDAS DOS NPCs DONOS DE NEGÓCIOS (§56, 16/12/2026) ---
// Pedido do Amaury: NPCs donos de negócios (ex.: o José, do frigorífico,
// quer galinhas abatidas) enviam solicitações aos jogadores querendo
// comprar em ATACADO o que os jogadores produzem. O CEO define no painel
// a POOL DE LIQUIDEZ (teto de SC que os NPCs podem pagar no total); ao
// aceitar, o jogador tem 3 dias para entregar do inventário.
//
// EQUILÍBRIO (números documentados):
// - 11 NPCs cobrem TODOS os itens negociáveis (112 hoje: 106 produtos
//   + 6 recursos), cada um só pede itens do seu ramo. A lista de cada
//   NPC NÃO é fixa (§57): é montada da categoria comercial do item
//   (WORLD_PRODUTO_CATEGORIA_COMERCIAL) — produto novo com categoria
//   conhecida entra sozinho no comerciante do ramo; sem categoria
//   declarada, deriva do nome/fonte/receita e, sem pista, cai no
//   padrão Seu Carlos (mercado). Nenhum negociável fica sem comerciante.
// - Preço de atacado = preço da cidade (ou base de referência dos itens
//   que a cidade não compra) + margem por raridade: Comum +25%,
//   Incomum +30%, Raro +40% (margem-base do CEO, padrão 25%, + bônus de
//   raridade 0/5/15/20/25/30). Mínimo: base + 1 SC (arredondamento em
//   item barato pode dar margem efetiva maior, ex.: resíduo 1 -> 2 SC).
// - Quantidade em atacado mira ~240 SC por encomenda:
//   qtd = clamp(round(240 / preço unitário), 2, 40). Ex.: 22 carnes de
//   frango a 11 SC (cidade 9) = 242 SC; 40 milhos a 5 SC = 200 SC;
//   2 componentes a 196 SC = 392 SC. Rodada completa (11 NPCs) ≈ 2.600 SC.
// - Rodízio: no máximo 1 encomenda nova por NPC por dia (dia
//   America/Bahia), item seguinte da lista do ramo a cada geração —
//   com o tempo o NPC pede tudo do ramo dele. Janela p/ aceitar: 2 dias.
// - Aceitar reserva a encomenda p/ aquele jogador (some da lista dos
//   outros) e RESERVA o total na pool. Prazo de entrega: 3 dias
//   corridos. Não entregou: volta p/ a lista, SEM multa. Desistir idem.
// - Anti-abuso: máx. 3 encomendas aceitas por jogador ao mesmo tempo
//   (e 1 por NPC, pois só existe 1 ativa por NPC). Entrega debita o
//   inventário atomicamente e paga UMA vez (trava 'processando').
// - Pool: encomenda só NASCE se a pool livre cobre o total integral;
//   aceitar só se a pool livre cobre (reserva); entregar consome a pool
//   (poolPago) e paga da tesouraria do CEO via distribuirRecompensaMundo
//   (débito real, registro, bloqueio sem saldo). Sem pool/saldo: nada
//   nasce e a entrega é recusada com motivo, sem debitar inventário.
//   Pool nasce 0 = sistema desligado até o CEO definir o orçamento.
// - Encomenda é VENDA de produção (consome inventário), por isso NÃO
//   conta nos tetos diários de colheita/aluguel — quem limita é a pool.
// - CEO entregando a própria encomenda: distribuirRecompensaMundo não
//   transfere SC p/ o próprio CEO (pagamento registrado 0), mas a pool
//   é consumida igual — o teto continua valendo p/ todo mundo.
// =========================================================================
// --- §57: categoria comercial -> NPC (regra automática, 16/12/2026) ---
// Pedido do Amaury: todo produto/item novo entra AUTOMATICAMENTE na
// lista do NPC comerciante do ramo dele, sem criar NPC novo nem editar
// lista na mão. NPC novo só se surgir um ramo totalmente novo (aí é só
// acrescentar a categoria nesta tabela + o NPC abaixo).
// TABELA categoria -> NPC:
//   carnes      -> José     (Frigorífico do José)
//   padaria     -> Dona Maria (Padaria Pão Dourado)
//   mercado     -> Seu Carlos (Mercado Central)  [PADRÃO: sem categoria]
//   restaurante -> Ana      (Restaurante Sabor da Terra)
//   marcenaria  -> Pedro    (Marcenaria Madeira Viva)
//   racoes      -> Lúcia    (Loja de Rações Bicho Feliz)
//   construcao  -> Roberto  (Construtora Alicerce)
//   emporio     -> Fernanda (Empório da Fazenda)
//   oficina     -> Marcos   (Oficina e Ferragens do Marcos)
//   feira       -> Juliana  (Feira Livre da Juliana)
//   reciclagem  -> Rafael   (Recicladora Verde)
// Classificação de um item (nesta ordem): 1) categoria declarada no
// produto (WORLD_PRODUTO_CATEGORIA_COMERCIAL); 2) derivada do nome
// (racao_*/xarope_* -> racoes, carne_* -> carnes, residuo_*/*_reciclado
// -> reciclagem, pao_*/bolo_* -> padaria, moveis_* -> marcenaria);
// 3) derivada da fonte (saída de abate -> carnes, colheita de plantação
// -> feira); 4) derivada do prédio da receita (tabela abaixo; a
// Fábrica genérica não decide ramo — produto novo dela deve declarar a
// categoria); 5) padrão 'mercado' (Seu Carlos). Categoria declarada
// desconhecida (erro de digitação) também cai no padrão: nenhum item
// negociável fica sem comerciante.
const WORLD_CATEGORIAS_COMERCIAIS = [
    { id: 'carnes', nome: 'Carnes e abate', npcId: 'jose_frigorifico' },
    { id: 'padaria', nome: 'Padaria', npcId: 'maria_padaria' },
    { id: 'mercado', nome: 'Mercado e laticínios', npcId: 'carlos_mercado' },
    { id: 'restaurante', nome: 'Restaurante', npcId: 'ana_restaurante' },
    { id: 'marcenaria', nome: 'Marcenaria', npcId: 'pedro_marcenaria' },
    { id: 'racoes', nome: 'Rações', npcId: 'lucia_racoes' },
    { id: 'construcao', nome: 'Construção e mineração', npcId: 'roberto_construtora' },
    { id: 'emporio', nome: 'Empório', npcId: 'fernanda_emporio' },
    { id: 'oficina', nome: 'Oficina e metal', npcId: 'marcos_oficina' },
    { id: 'feira', nome: 'Feira e colheita', npcId: 'juliana_feira' },
    { id: 'reciclagem', nome: 'Reciclagem', npcId: 'rafael_reciclagem' },
    // §62: ramo novo (saúde) — NPC novo, como manda a regra da §57.
    { id: 'saude', nome: 'Saúde e remédios', npcId: 'paula_farmacia' }
];
const WORLD_CATEGORIA_COMERCIAL_PADRAO = 'mercado'; // Seu Carlos
const WORLD_PREDIO_CATEGORIA_COMERCIAL = {
    padaria: 'padaria', frigorifico: 'carnes', queijaria: 'mercado',
    serraria: 'marcenaria', marcenaria: 'marcenaria',
    celeiro: 'racoes', fabrica_racoes: 'racoes', restaurante: 'restaurante',
    mina_pedra: 'construcao', mina_metal: 'oficina', mina_profunda: 'oficina',
    reciclagem: 'reciclagem', moinho: 'padaria', laboratorio_farmaceutico: 'saude',
    fabrica_textil: 'emporio', floricultura: 'emporio', pizzaria: 'restaurante', sorveteria: 'restaurante'
    // 'fabrica' (genérica) fora de propósito: não indica ramo.
};
// Os 11 comerciantes (§56). SEM lista de itens: 'itens' é montado logo
// abaixo, da categoria de cada item negociável — não editar na mão.
const WORLD_NPCS_ENCOMENDA = [
    { id: 'jose_frigorifico', nome: 'José', negocio: 'Frigorífico do José', ramo: 'Carnes e abate', sprite: 'npc_jose', categoria: 'carnes' },
    { id: 'maria_padaria', nome: 'Dona Maria', negocio: 'Padaria Pão Dourado', ramo: 'Pães, bolos e farinhas', sprite: 'npc_maria', categoria: 'padaria' },
    { id: 'carlos_mercado', nome: 'Seu Carlos', negocio: 'Mercado Central', ramo: 'Ovos, leite e mercearia', sprite: 'npc_carlos', categoria: 'mercado' },
    { id: 'ana_restaurante', nome: 'Ana', negocio: 'Restaurante Sabor da Terra', ramo: 'Pratos prontos e peixes', sprite: 'npc_ana', categoria: 'restaurante' },
    { id: 'pedro_marcenaria', nome: 'Pedro', negocio: 'Marcenaria Madeira Viva', ramo: 'Madeira e móveis', sprite: 'npc_pedro', categoria: 'marcenaria' },
    { id: 'lucia_racoes', nome: 'Lúcia', negocio: 'Loja de Rações Bicho Feliz', ramo: 'Rações de todos os animais', sprite: 'npc_lucia', categoria: 'racoes' },
    { id: 'roberto_construtora', nome: 'Roberto', negocio: 'Construtora Alicerce', ramo: 'Construção e materiais', sprite: 'npc_roberto', categoria: 'construcao' },
    { id: 'fernanda_emporio', nome: 'Fernanda', negocio: 'Empório da Fazenda', ramo: 'Mel, doces e artesanato', sprite: 'npc_fernanda', categoria: 'emporio' },
    { id: 'marcos_oficina', nome: 'Marcos', negocio: 'Oficina e Ferragens do Marcos', ramo: 'Metal, ferramentas e energia', sprite: 'npc_marcos', categoria: 'oficina' },
    { id: 'juliana_feira', nome: 'Juliana', negocio: 'Feira Livre da Juliana', ramo: 'Grãos e hortaliças', sprite: 'npc_juliana', categoria: 'feira' },
    { id: 'rafael_reciclagem', nome: 'Rafael', negocio: 'Recicladora Verde', ramo: 'Reciclagem e adubo', sprite: 'npc_rafael', categoria: 'reciclagem' },
    // §62: 12ª comerciante — ervas medicinais e remédios em atacado.
    { id: 'paula_farmacia', nome: 'Dra. Paula', negocio: 'Farmácia Vida Verde', ramo: 'Ervas medicinais e remédios', sprite: 'npc_paula', categoria: 'saude' }
];
function worldCategoriaComercialValida(categoria) {
    return WORLD_CATEGORIAS_COMERCIAIS.some(c => c.id === categoria);
}
// Derivação p/ item sem categoria declarada (produto futuro que
// esqueceu a declaração): nome, fonte e prédio da receita.
function worldCategoriaComercialDerivada(chave) {
    if (/^racao(_|$)/.test(chave) || /^xarope_/.test(chave) || chave === 'feno') return 'racoes';
    if (/^carne_/.test(chave)) return 'carnes';
    if (/^residuo_/.test(chave) || /_reciclad[oa]$/.test(chave)) return 'reciclagem';
    if (/^(pao|bolo)_/.test(chave)) return 'padaria';
    if (/^moveis_/.test(chave)) return 'marcenaria';
    if (/^(remedio|cha_medicinal|pomada|comprimido)_/.test(chave)) return 'saude'; // §62
    for (const abate of Object.values(WORLD_ABATE)) {
        if (abate.outputs && abate.outputs.produtos && abate.outputs.produtos[chave] !== undefined) return 'carnes';
    }
    for (const especie of Object.keys(WORLD_ESPECIES)) {
        const item = WORLD_ITEMS[especie];
        const prod = item && item.producaoRecurso;
        if (prod && prod.inventario === 'produtos' && prod.chave === chave) return 'feira';
    }
    for (const receita of Object.values(WORLD_RECIPES)) {
        const sai = receita.outputs && ((receita.outputs.produtos && receita.outputs.produtos[chave] !== undefined)
            || (receita.outputs.recursos && receita.outputs.recursos[chave] !== undefined));
        if (sai) return WORLD_PREDIO_CATEGORIA_COMERCIAL[receita.buildingItemId] || null;
    }
    return null;
}
// Categoria comercial de um item negociável: declarada > derivada >
// padrão (mercado/Seu Carlos). Nunca devolve vazio.
function worldCategoriaComercial(chave) {
    const declarada = WORLD_PRODUTO_CATEGORIA_COMERCIAL[chave];
    if (declarada && worldCategoriaComercialValida(declarada)) return declarada;
    return worldCategoriaComercialDerivada(chave) || WORLD_CATEGORIA_COMERCIAL_PADRAO;
}
function worldNpcDaCategoriaComercial(categoria) {
    const cat = WORLD_CATEGORIAS_COMERCIAIS.find(c => c.id === categoria)
        || WORLD_CATEGORIAS_COMERCIAIS.find(c => c.id === WORLD_CATEGORIA_COMERCIAL_PADRAO);
    return WORLD_NPCS_ENCOMENDA.find(n => n.id === cat.npcId) || null;
}
// Monta 'itens' de cada NPC varrendo TODOS os negociáveis
// (WORLD_PRODUTO_KEYS + WORLD_RECURSO_KEYS) e agrupando pela categoria:
// declarados primeiro, na ordem da declaração (ordem do rodízio §56,
// comportamento de hoje intacto); item novo sem declaração entra no fim
// da lista do comerciante dele, na ordem das chaves negociáveis.
(function worldMontarItensEncomenda() {
    const negociaveis = [...WORLD_PRODUTO_KEYS, ...WORLD_RECURSO_KEYS];
    const conjunto = new Set(negociaveis);
    for (const npc of WORLD_NPCS_ENCOMENDA) npc.itens = [];
    let declarados = 0, derivados = 0, padrao = 0;
    for (const [chave, categoria] of Object.entries(WORLD_PRODUTO_CATEGORIA_COMERCIAL)) {
        if (!conjunto.has(chave)) continue; // declarado mas não negociável: fora
        worldNpcDaCategoriaComercial(categoria).itens.push(chave);
        declarados += 1;
    }
    for (const chave of negociaveis) {
        if (WORLD_PRODUTO_CATEGORIA_COMERCIAL[chave] !== undefined) continue;
        const derivada = worldCategoriaComercialDerivada(chave);
        if (derivada) derivados += 1; else padrao += 1;
        worldNpcDaCategoriaComercial(derivada || WORLD_CATEGORIA_COMERCIAL_PADRAO).itens.push(chave);
    }
    console.log(`[SolidWorld] Encomendas: ${negociaveis.length} itens negociáveis em ${WORLD_CATEGORIAS_COMERCIAIS.length} categorias (${declarados} declarados, ${derivados} derivados, ${padrao} no padrão Seu Carlos).`);
})();
const WORLD_ENCOMENDA_PRAZO_DIAS = 3;        // dias p/ entregar após aceitar
const WORLD_ENCOMENDA_JANELA_DIAS = 2;       // dias p/ alguém aceitar
const WORLD_ENCOMENDA_MAX_ACEITAS = 3;       // por jogador, ao mesmo tempo
const WORLD_ENCOMENDA_ALVO_TOTAL_SC = 240;   // alvo de total por encomenda
const WORLD_ENCOMENDA_MARGEM_BONUS = { comum: 0, incomum: 5, raro: 15, epico: 20, lendario: 25, mitico: 30 };

function worldNpcEncomenda(npcId) {
    return WORLD_NPCS_ENCOMENDA.find(n => n.id === npcId) || null;
}
// Preço/quantidade de atacado de um item (margem-base definida pelo CEO).
function worldEncomendaPreco(produto, margemBasePct) {
    const info = worldPrecoSugerido(produto);
    if (!info || !info.precoBaseSC) return null;
    const margemPct = (parseInt(margemBasePct, 10) || 25) + (WORLD_ENCOMENDA_MARGEM_BONUS[info.raridade] || 0);
    const precoUnitarioSC = Math.max(info.precoBaseSC + 1, Math.round(info.precoBaseSC * (1 + margemPct / 100)));
    const quantidade = Math.min(40, Math.max(2, Math.round(WORLD_ENCOMENDA_ALVO_TOTAL_SC / precoUnitarioSC)));
    return {
        categoria: info.categoria, raridade: info.raridade, raridadeNome: info.raridadeNome,
        precoBaseSC: info.precoBaseSC, fontePrecoBase: info.fontePrecoBase,
        margemPct, precoUnitarioSC, quantidade, totalSC: precoUnitarioSC * quantidade
    };
}
function worldDiaBahiaStr(data) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit' }).format(data || new Date());
}
async function worldEncomendaConfig() {
    let cfg = await WorldEncomendaConfig.findOne({ chave: 'ceo' });
    if (!cfg) {
        cfg = new WorldEncomendaConfig({ chave: 'ceo' });
        try { await cfg.save(); } catch (e) { cfg = await WorldEncomendaConfig.findOne({ chave: 'ceo' }); }
    }
    return cfg;
}
// Pool: total (teto do CEO) - pago (entregas) - reservado (aceitas) = livre.
async function worldEncomendaPoolResumo(cfg) {
    const agg = await WorldEncomenda.aggregate([
        { $match: { status: { $in: ['aceita', 'processando'] } } },
        { $group: { _id: null, reservado: { $sum: '$totalSC' }, aceitas: { $sum: 1 } } }
    ]);
    const reservadoSC = (agg[0] && agg[0].reservado) || 0;
    return {
        poolTotalSC: cfg.poolTotalSC || 0,
        poolPagoSC: cfg.poolPagoSC || 0,
        poolReservadoSC: reservadoSC,
        poolLivreSC: Math.max(0, (cfg.poolTotalSC || 0) - (cfg.poolPagoSC || 0) - reservadoSC),
        margemBasePct: cfg.margemBasePct,
        npcsPausados: cfg.npcsPausados || []
    };
}
// Expirações preguiçosas (rodam ao listar/aceitar/entregar — sem cron):
// aceita vencida volta p/ a lista sem multa; disponível vencida expira;
// 'processando' travado há +5 min volta p/ aceita (recuperação).
// §60: devolve aos aliados contribuintes os itens já entregues numa
// encomenda que volta p/ a lista (desistência ou prazo vencido) —
// item de ajuda nunca some nem duplica.
async function worldEncomendaDevolverContribuicoes(ordem) {
    for (const c of (ordem.contribuicoes || [])) {
        await inventarioCreditar(c.userId, [{
            inventario: ordem.categoria === 'recurso' ? 'recursos' : 'produtos',
            chave: ordem.produto, quantidade: c.quantidade
        }]);
    }
}
async function worldEncomendasExpirar(agora) {
    agora = agora || new Date();
    await WorldEncomenda.updateMany(
        { status: 'processando', processandoEm: { $lt: new Date(agora.getTime() - 5 * 60000) } },
        { $set: { status: 'aceita', processandoEm: null } }
    );
    // §60: aceita vencida volta p/ a lista devolvendo as contribuições
    // dos aliados (claim por encomenda: só quem vence devolve).
    const vencidas = await WorldEncomenda.find({ status: 'aceita', prazoEntregaEm: { $lt: agora } }).lean();
    for (const vencida of vencidas) {
        const devolvida = await WorldEncomenda.findOneAndUpdate(
            { _id: vencida._id, status: 'aceita', prazoEntregaEm: { $lt: agora } },
            { $set: { status: 'disponivel', jogadorId: null, aceitaEm: null, prazoEntregaEm: null,
                      entregueQuantidade: 0, contribuicoes: [],
                      expiraEm: new Date(agora.getTime() + WORLD_ENCOMENDA_JANELA_DIAS * 86400000) },
              $inc: { expiracoes: 1 } },
            { new: true }).lean();
        if (devolvida) await worldEncomendaDevolverContribuicoes(vencida);
    }
    await WorldEncomenda.updateMany(
        { status: 'disponivel', expiraEm: { $lt: agora } },
        { $set: { status: 'expirada', jogadorId: null } }
    );
}
// Gera a encomenda do dia de cada NPC ativo, se a pool livre cobre o
// total integral. Devolve quantas nasceram.
async function worldEncomendasGerar(agora) {
    agora = agora || new Date();
    const cfg = await worldEncomendaConfig();
    if (!cfg.poolTotalSC || cfg.poolTotalSC <= 0) return 0; // pool 0 = desligado
    const pool = await worldEncomendaPoolResumo(cfg);
    let livre = pool.poolLivreSC;
    if (livre <= 0) return 0;
    const hoje = worldDiaBahiaStr(agora);
    let criadas = 0;
    for (const npc of WORLD_NPCS_ENCOMENDA) {
        if ((cfg.npcsPausados || []).includes(npc.id)) continue;
        const ativa = await WorldEncomenda.findOne({ npcId: npc.id, status: { $in: ['disponivel', 'aceita', 'processando'] } }).lean();
        if (ativa) continue;
        const ultima = await WorldEncomenda.findOne({ npcId: npc.id }).sort({ criadoEm: -1 }).lean();
        if (ultima && ultima.diaGeracao === hoje) continue; // já gerou hoje (rodízio diário)
        const totalGeradas = await WorldEncomenda.countDocuments({ npcId: npc.id });
        const produto = npc.itens[totalGeradas % npc.itens.length];
        const preco = worldEncomendaPreco(produto, cfg.margemBasePct);
        if (!preco || preco.totalSC > livre) continue; // sem pool p/ o total: não nasce
        await new WorldEncomenda({
            npcId: npc.id, produto, categoria: preco.categoria,
            quantidade: preco.quantidade, precoUnitarioSC: preco.precoUnitarioSC,
            precoBaseSC: preco.precoBaseSC, totalSC: preco.totalSC, raridade: preco.raridade,
            status: 'disponivel', diaGeracao: hoje,
            expiraEm: new Date(agora.getTime() + WORLD_ENCOMENDA_JANELA_DIAS * 86400000),
            criadoEm: agora
        }).save();
        livre -= preco.totalSC;
        criadas += 1;
    }
    return criadas;
}
function worldEncomendaSerializar(o, inv) {
    const npc = worldNpcEncomenda(o.npcId) || {};
    const chaveInv = o.categoria === 'recurso' ? 'recursos' : 'produtos';
    const tem = (inv && inv[chaveInv] && inv[chaveInv][o.produto]) || 0;
    const agora = Date.now();
    return {
        id: o._id, npcId: o.npcId, npcNome: npc.nome || o.npcId, negocio: npc.negocio || '',
        ramo: npc.ramo || '', sprite: npc.sprite || 'npc1',
        produto: o.produto, produtoNome: worldNomeProdutoServidor(o.produto), categoria: o.categoria,
        quantidade: o.quantidade, precoUnitarioSC: o.precoUnitarioSC, precoBaseSC: o.precoBaseSC,
        totalSC: o.totalSC, raridade: o.raridade,
        raridadeNome: (WORLD_RARITY[o.raridade] || {}).nome || o.raridade,
        status: o.status, temNoInventario: tem, falta: Math.max(0, o.quantidade - tem),
        expiraEm: o.expiraEm, aceitaEm: o.aceitaEm, prazoEntregaEm: o.prazoEntregaEm,
        entregueEm: o.entregueEm, pagamentoSC: o.pagamentoSC || 0, expiracoes: o.expiracoes || 0,
        // §60: ajuda de aliado já entregue / restante p/ o dono entregar.
        entregueQuantidade: o.entregueQuantidade || 0,
        restanteQuantidade: Math.max(0, o.quantidade - (o.entregueQuantidade || 0)),
        contribuicoes: (o.contribuicoes || []).length,
        diasRestantes: o.prazoEntregaEm ? Math.max(0, Math.ceil((new Date(o.prazoEntregaEm).getTime() - agora) / 86400000)) : null,
        horasRestantes: o.prazoEntregaEm ? Math.max(0, Math.ceil((new Date(o.prazoEntregaEm).getTime() - agora) / 3600000)) : null
    };
}

app.get('/api/world/encomendas', checkAuthenticated, async (req, res) => {
    try {
        const agora = new Date();
        await worldEncomendasExpirar(agora);
        await worldEncomendasGerar(agora);
        const cfg = await worldEncomendaConfig();
        const inv = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const pausados = cfg.npcsPausados || [];
        const disponiveis = (await WorldEncomenda.find({ status: 'disponivel' }).sort({ criadoEm: 1 }).lean())
            .filter(o => !pausados.includes(o.npcId));
        const minhas = await WorldEncomenda.find({ jogadorId: req.session.user.id, status: { $in: ['aceita', 'processando'] } })
            .sort({ prazoEntregaEm: 1 }).lean();
        const entregues = await WorldEncomenda.find({ jogadorId: req.session.user.id, status: 'entregue' })
            .sort({ entregueEm: -1 }).limit(5).lean();
        res.json({
            sucesso: true,
            poolAtiva: (cfg.poolTotalSC || 0) > 0,
            regras: {
                prazoDias: WORLD_ENCOMENDA_PRAZO_DIAS, janelaDias: WORLD_ENCOMENDA_JANELA_DIAS,
                maxAceitas: WORLD_ENCOMENDA_MAX_ACEITAS, margemBasePct: cfg.margemBasePct
            },
            npcs: WORLD_NPCS_ENCOMENDA.map(n => ({ id: n.id, nome: n.nome, negocio: n.negocio, ramo: n.ramo, sprite: n.sprite, categoria: n.categoria, itens: n.itens, pausado: pausados.includes(n.id) })),
            // §57: tabela categoria -> comerciante (a lista de cada NPC
            // é montada da categoria dos itens; produto novo entra só).
            categorias: WORLD_CATEGORIAS_COMERCIAIS.map(c => {
                const npc = WORLD_NPCS_ENCOMENDA.find(n => n.id === c.npcId) || {};
                return { id: c.id, nome: c.nome, npcId: c.npcId, npcNome: npc.nome || '', negocio: npc.negocio || '', itens: npc.itens || [] };
            }),
            disponiveis: disponiveis.map(o => worldEncomendaSerializar(o, inv)),
            minhas: minhas.map(o => worldEncomendaSerializar(o, inv)),
            entregues: entregues.map(o => worldEncomendaSerializar(o, inv))
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as encomendas.' });
    }
});

app.post('/api/world/encomendas/aceitar', checkAuthenticated, async (req, res) => {
    try {
        const agora = new Date();
        await worldEncomendasExpirar(agora);
        const encomendaId = String(req.body.encomendaId || '');
        if (!mongoose.Types.ObjectId.isValid(encomendaId)) return res.status(400).json({ sucesso: false, mensagem: 'Encomenda inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const ordem = await WorldEncomenda.findById(encomendaId).lean();
        if (!ordem || ordem.status !== 'disponivel') return res.status(400).json({ sucesso: false, mensagem: 'Esta encomenda não está mais disponível — outro jogador pode ter aceitado antes.' });
        const cfg = await worldEncomendaConfig();
        if ((cfg.npcsPausados || []).includes(ordem.npcId)) return res.status(400).json({ sucesso: false, mensagem: 'Este comerciante está pausado no momento.' });
        const minhasAceitas = await WorldEncomenda.countDocuments({ jogadorId: req.session.user.id, status: { $in: ['aceita', 'processando'] } });
        if (minhasAceitas >= WORLD_ENCOMENDA_MAX_ACEITAS) return res.status(400).json({ sucesso: false, mensagem: `Você já tem ${WORLD_ENCOMENDA_MAX_ACEITAS} encomendas aceitas — entregue ou desista de uma antes de aceitar outra.` });
        const pool = await worldEncomendaPoolResumo(cfg);
        if (ordem.totalSC > pool.poolLivreSC) return res.status(400).json({ sucesso: false, mensagem: 'O orçamento dos comerciantes (pool do CEO) não cobre esta encomenda agora. Tente mais tarde.' });
        // Reserva atômica: só o primeiro a aceitar fica com a encomenda.
        const prazo = new Date(agora.getTime() + WORLD_ENCOMENDA_PRAZO_DIAS * 86400000);
        const reservada = await WorldEncomenda.findOneAndUpdate(
            { _id: ordem._id, status: 'disponivel', expiraEm: { $gte: agora } },
            { $set: { status: 'aceita', jogadorId: req.session.user.id, aceitaEm: agora, prazoEntregaEm: prazo } },
            { new: true }
        ).lean();
        if (!reservada) return res.status(400).json({ sucesso: false, mensagem: 'Esta encomenda não está mais disponível — outro jogador pode ter aceitado antes.' });
        // Corrida do limite de 3: se estourou, devolve p/ a lista.
        const totalAceitas = await WorldEncomenda.countDocuments({ jogadorId: req.session.user.id, status: { $in: ['aceita', 'processando'] } });
        if (totalAceitas > WORLD_ENCOMENDA_MAX_ACEITAS) {
            await WorldEncomenda.updateOne({ _id: reservada._id, status: 'aceita', jogadorId: req.session.user.id },
                { $set: { status: 'disponivel', jogadorId: null, aceitaEm: null, prazoEntregaEm: null } });
            return res.status(400).json({ sucesso: false, mensagem: `Você já tem ${WORLD_ENCOMENDA_MAX_ACEITAS} encomendas aceitas — entregue ou desista de uma antes de aceitar outra.` });
        }
        const npc = worldNpcEncomenda(reservada.npcId) || {};
        const inv = serializarInventario(await obterInventarioMundo(req.session.user.id));
        res.json({
            sucesso: true,
            mensagem: `Encomenda aceita! ${npc.nome || ''} (${npc.negocio || ''}) quer ${reservada.quantidade}x ${worldNomeProdutoServidor(reservada.produto)} por ${reservada.totalSC} SC. Você tem ${WORLD_ENCOMENDA_PRAZO_DIAS} dias para entregar do seu inventário.`,
            encomenda: worldEncomendaSerializar(reservada, inv)
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao aceitar a encomenda.' });
    }
});

app.post('/api/world/encomendas/desistir', checkAuthenticated, async (req, res) => {
    try {
        const encomendaId = String(req.body.encomendaId || '');
        if (!mongoose.Types.ObjectId.isValid(encomendaId)) return res.status(400).json({ sucesso: false, mensagem: 'Encomenda inválida.' });
        const agora = new Date();
        const antes = await WorldEncomenda.findOne({ _id: encomendaId, status: 'aceita', jogadorId: req.session.user.id }).lean();
        const devolvida = await WorldEncomenda.findOneAndUpdate(
            { _id: encomendaId, status: 'aceita', jogadorId: req.session.user.id },
            { $set: { status: 'disponivel', jogadorId: null, aceitaEm: null, prazoEntregaEm: null,
                      entregueQuantidade: 0, contribuicoes: [],
                      expiraEm: new Date(agora.getTime() + WORLD_ENCOMENDA_JANELA_DIAS * 86400000) } },
            { new: true }
        ).lean();
        if (!devolvida) return res.status(400).json({ sucesso: false, mensagem: 'Encomenda não encontrada entre as suas aceitas.' });
        // §60: itens que aliados já tinham entregue voltam p/ eles.
        if (antes) await worldEncomendaDevolverContribuicoes(antes);
        res.json({ sucesso: true, mensagem: 'Você desistiu da encomenda — ela voltou para a lista, sem multa.' + (antes && (antes.contribuicoes || []).length ? ' Os itens que seus aliados já tinham entregue voltaram para eles.' : '') });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao desistir da encomenda.' });
    }
});

app.post('/api/world/encomendas/entregar', checkAuthenticated, async (req, res) => {
    let ordem = null;
    let poolConsumida = false;
    let inventarioDebitado = false;
    try {
        const agora = new Date();
        await worldEncomendasExpirar(agora);
        const encomendaId = String(req.body.encomendaId || '');
        if (!mongoose.Types.ObjectId.isValid(encomendaId)) return res.status(400).json({ sucesso: false, mensagem: 'Encomenda inválida.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const existente = await WorldEncomenda.findById(encomendaId).lean();
        if (existente && existente.status === 'entregue' && String(existente.jogadorId) === String(req.session.user.id)) {
            return res.json({ sucesso: true, jaEntregue: true, mensagem: 'Esta encomenda já foi entregue e paga — pagamento único, sem duplicar.' });
        }
        // Trava atômica da entrega: só uma chamada processa (sem pagamento duplo).
        ordem = await WorldEncomenda.findOneAndUpdate(
            { _id: encomendaId, status: 'aceita', jogadorId: req.session.user.id, prazoEntregaEm: { $gte: agora } },
            { $set: { status: 'processando', processandoEm: agora } },
            { new: true }
        ).lean();
        if (!ordem) return res.status(400).json({ sucesso: false, mensagem: 'Encomenda não encontrada entre as suas aceitas (ou o prazo de entrega venceu e ela voltou para a lista).' });
        const npc = worldNpcEncomenda(ordem.npcId) || {};
        // §60: aliados já podem ter entregue parte — o dono debita só o restante.
        const restanteEntrega = Math.max(0, ordem.quantidade - (ordem.entregueQuantidade || 0));
        const desfazer = async (mensagem) => {
            if (inventarioDebitado) {
                await inventarioCreditar(req.session.user.id, [{ inventario: ordem.categoria === 'recurso' ? 'recursos' : 'produtos', chave: ordem.produto, quantidade: restanteEntrega }]);
                inventarioDebitado = false;
            }
            if (poolConsumida) {
                await WorldEncomendaConfig.updateOne({ chave: 'ceo' }, { $inc: { poolPagoSC: -ordem.totalSC }, $set: { updatedAt: new Date() } });
                poolConsumida = false;
            }
            await WorldEncomenda.updateOne({ _id: ordem._id, status: 'processando' },
                { $set: { status: 'aceita', processandoEm: null } });
            return res.status(400).json({ sucesso: false, mensagem });
        };
        // 1) Consome a pool atomicamente (teto do CEO) ANTES de debitar.
        const cfg = await worldEncomendaConfig();
        const consumiu = await WorldEncomendaConfig.findOneAndUpdate(
            { _id: cfg._id, $expr: { $lte: [{ $add: ['$poolPagoSC', ordem.totalSC] }, '$poolTotalSC'] } },
            { $inc: { poolPagoSC: ordem.totalSC }, $set: { updatedAt: new Date() } },
            { new: true }
        );
        if (!consumiu) return desfazer('O orçamento dos comerciantes (pool do CEO) não cobre o pagamento desta encomenda agora. Nada foi debitado do seu inventário — tente mais tarde ou desista da encomenda.');
        poolConsumida = true;
        // 2) Debita o inventário atomicamente (tudo de uma vez).
        const inv = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const chaveInv = ordem.categoria === 'recurso' ? 'recursos' : 'produtos';
        const tem = (inv[chaveInv] && inv[chaveInv][ordem.produto]) || 0;
        inventarioDebitado = restanteEntrega === 0 ? true : await inventarioDebitarCondicional(req.session.user.id,
            [{ inventario: chaveInv, chave: ordem.produto, quantidade: restanteEntrega }]);
        if (!inventarioDebitado) {
            return desfazer(`Você ainda não tem a quantidade completa: precisa de ${restanteEntrega}x ${worldNomeProdutoServidor(ordem.produto)}${ordem.entregueQuantidade ? ` (seus aliados já entregaram ${ordem.entregueQuantidade} de ${ordem.quantidade})` : ''} e tem ${tem}. Produza, compre o que falta ou peça ajuda à sua aliança, e entregue dentro do prazo.`);
        }
        // 3) Paga da tesouraria do CEO (débito real, bloqueio sem saldo).
        const pagto = await distribuirRecompensaMundo(req.session.user.id, ordem.totalSC,
            `Encomenda SolidWorld — ${npc.nome || ordem.npcId} (${npc.negocio || ''}): ${ordem.quantidade}x ${worldNomeProdutoServidor(ordem.produto)}`);
        if (!pagto.ok) return desfazer(`Pagamento recusado: ${pagto.erro} Nada foi debitado do seu inventário.`);
        await WorldEncomenda.updateOne({ _id: ordem._id, status: 'processando' },
            { $set: { status: 'entregue', entregueEm: new Date(), processandoEm: null, pagamentoSC: ordem.totalSC } });
        const usuario = await User.findById(req.session.user.id);
        res.json({
            sucesso: true,
            mensagem: pagto.semTransferencia
                ? `Encomenda entregue a ${npc.nome || ''}! Como você é o CEO, não houve transferência de SC (o pagamento sairia da sua própria tesouraria), mas a pool foi consumida.`
                : `Encomenda entregue! ${npc.nome || ''} (${npc.negocio || ''}) pagou ${ordem.totalSC} SC por ${ordem.quantidade}x ${worldNomeProdutoServidor(ordem.produto)} — direto da tesouraria do CEO.`,
            pagamentoSC: pagto.semTransferencia ? 0 : ordem.totalSC,
            novoSaldo: usuario ? usuario.saldo : 0
        });
    } catch (e) {
        // Falha inesperada no meio: tenta devolver inventário/pool e destravar.
        try {
            if (ordem && inventarioDebitado) {
                await inventarioCreditar(req.session.user.id, [{ inventario: ordem.categoria === 'recurso' ? 'recursos' : 'produtos', chave: ordem.produto, quantidade: Math.max(0, ordem.quantidade - (ordem.entregueQuantidade || 0)) }]);
            }
            if (ordem && poolConsumida) {
                await WorldEncomendaConfig.updateOne({ chave: 'ceo' }, { $inc: { poolPagoSC: -ordem.totalSC } });
            }
            if (ordem) await WorldEncomenda.updateOne({ _id: ordem._id, status: 'processando' }, { $set: { status: 'aceita', processandoEm: null } });
        } catch (e2) { /* recuperação preguiçosa destrava 'processando' em 5 min */ }
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao entregar a encomenda.' });
    }
});

// --- Painel do CEO: pool de liquidez, margem, pausa de NPCs, contagens ---
app.get('/api/admin/world/encomendas', isAdmin, async (req, res) => {
    try {
        const agora = new Date();
        await worldEncomendasExpirar(agora);
        await worldEncomendasGerar(agora);
        const cfg = await worldEncomendaConfig();
        const pool = await worldEncomendaPoolResumo(cfg);
        const contagens = {};
        const aggStatus = await WorldEncomenda.aggregate([{ $group: { _id: '$status', n: { $sum: 1 }, totalSC: { $sum: '$totalSC' } } }]);
        for (const s of ['disponivel', 'aceita', 'processando', 'entregue', 'expirada']) contagens[s] = { n: 0, totalSC: 0 };
        for (const a of aggStatus) contagens[a._id] = { n: a.n, totalSC: a.totalSC };
        const recentes = await WorldEncomenda.find({}).sort({ criadoEm: -1 }).limit(50)
            .populate('jogadorId', 'nome email').lean();
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        res.json({
            sucesso: true, pool, contagens,
            saldoCeoSC: admin ? admin.saldo : 0,
            regras: { prazoDias: WORLD_ENCOMENDA_PRAZO_DIAS, janelaDias: WORLD_ENCOMENDA_JANELA_DIAS, maxAceitas: WORLD_ENCOMENDA_MAX_ACEITAS },
            npcs: WORLD_NPCS_ENCOMENDA.map(n => ({
                id: n.id, nome: n.nome, negocio: n.negocio, ramo: n.ramo, categoria: n.categoria,
                itens: n.itens.length, pausado: (cfg.npcsPausados || []).includes(n.id)
            })),
            encomendas: recentes.map(o => ({
                ...worldEncomendaSerializar(o, null),
                jogador: o.jogadorId ? (o.jogadorId.nome || o.jogadorId.email || '') : '',
                diaGeracao: o.diaGeracao, criadoEm: o.criadoEm
            }))
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as encomendas.' });
    }
});

app.post('/api/admin/world/encomendas/config', isAdmin, async (req, res) => {
    try {
        const cfg = await worldEncomendaConfig();
        const pool = await worldEncomendaPoolResumo(cfg);
        const updates = { updatedAt: new Date() };
        if (req.body.poolTotalSC !== undefined) {
            const valor = parseInt(req.body.poolTotalSC, 10);
            if (!Number.isInteger(valor) || valor < 0) return res.status(400).json({ sucesso: false, mensagem: 'Pool inválida: informe um valor inteiro de 0 ou mais.' });
            const comprometido = pool.poolPagoSC + pool.poolReservadoSC;
            if (valor < comprometido) return res.status(400).json({ sucesso: false, mensagem: `A pool não pode ficar abaixo do já pago + reservado em encomendas aceitas (${comprometido} SC).` });
            updates.poolTotalSC = valor;
        }
        if (req.body.margemBasePct !== undefined) {
            const margem = parseInt(req.body.margemBasePct, 10);
            if (!Number.isInteger(margem) || margem < 5 || margem > 80) return res.status(400).json({ sucesso: false, mensagem: 'Margem inválida: informe de 5% a 80% (Comum; Incomum +5, Raro +15 sobre ela).' });
            updates.margemBasePct = margem;
        }
        await WorldEncomendaConfig.updateOne({ _id: cfg._id }, { $set: updates });
        const criadas = await worldEncomendasGerar(new Date());
        const cfgNova = await worldEncomendaConfig();
        const poolNova = await worldEncomendaPoolResumo(cfgNova);
        res.json({
            sucesso: true,
            mensagem: `Encomendas atualizadas: pool de ${poolNova.poolTotalSC} SC (pago ${poolNova.poolPagoSC}, reservado ${poolNova.poolReservadoSC}, livre ${poolNova.poolLivreSC}), margem-base ${poolNova.margemBasePct}%. ${criadas} encomenda(s) nova(s) gerada(s). A pool é só um teto — o SC continua na sua carteira e cada entrega é debitada dela.`,
            pool: poolNova, criadas
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao salvar a configuração das encomendas.' });
    }
});

app.post('/api/admin/world/encomendas/npc', isAdmin, async (req, res) => {
    try {
        const npc = worldNpcEncomenda(String(req.body.npcId || ''));
        if (!npc) return res.status(400).json({ sucesso: false, mensagem: 'NPC inválido.' });
        const pausar = req.body.pausado === true || req.body.pausado === 'true';
        const cfg = await worldEncomendaConfig();
        const pausados = new Set(cfg.npcsPausados || []);
        if (pausar) pausados.add(npc.id); else pausados.delete(npc.id);
        await WorldEncomendaConfig.updateOne({ _id: cfg._id }, { $set: { npcsPausados: [...pausados], updatedAt: new Date() } });
        const criadas = pausar ? 0 : await worldEncomendasGerar(new Date());
        res.json({
            sucesso: true,
            mensagem: pausar
                ? `${npc.nome} (${npc.negocio}) pausado: não gera encomenda nova e a disponível some da lista dos jogadores (aceitas continuam valendo).`
                : `${npc.nome} (${npc.negocio}) reativado.${criadas ? ` ${criadas} encomenda(s) gerada(s).` : ''}`,
            pausado: pausar
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao pausar/reativar o NPC.' });
    }
});

app.post('/api/admin/world/encomendas/gerar', isAdmin, async (req, res) => {
    try {
        const agora = new Date();
        await worldEncomendasExpirar(agora);
        const criadas = await worldEncomendasGerar(agora);
        const cfg = await worldEncomendaConfig();
        const pool = await worldEncomendaPoolResumo(cfg);
        res.json({
            sucesso: true, criadas, pool,
            mensagem: criadas
                ? `${criadas} encomenda(s) nova(s) gerada(s) para os jogadores.`
                : (pool.poolTotalSC <= 0
                    ? 'Nenhuma encomenda gerada: a pool está em 0. Defina o orçamento da pool para os NPCs começarem a pedir.'
                    : 'Nenhuma encomenda nova agora: cada NPC já tem a sua do dia, está pausado, ou a pool livre não cobre o total da próxima.')
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao gerar encomendas.' });
    }
});

// =========================================================================
// --- EXPANSÃO SOLIDCOIN WORLD: missões, eventos, visitas, mercado ---
// =========================================================================

app.get('/api/world/missoes', checkAuthenticated, async (req, res) => {
    try {
        await garantirSeedMissoes();
        const world = await obterPerfilMundo(req.session.user.id);
        const missoes = await WorldMission.find({ ativa: true }).sort({ criadoEm: 1 }).lean();
        const pms = await WorldPlayerMission.find({ userId: req.session.user.id }).lean();
        const pmPorMissao = {};
        for (const pm of pms) pmPorMissao[String(pm.missionId)] = pm;
        const lista = [];
        for (const m of missoes) {
            const progresso = await calcularProgressoMissao(req.session.user.id, world, m);
            const meta = parseInt((m.alvo && m.alvo.quantidade) || 0, 10);
            const concluida = progresso >= meta && meta > 0;
            const pm = pmPorMissao[String(m._id)];
            // Persiste o progresso (para o admin ver no painel e para o ranking).
            await WorldPlayerMission.updateOne(
                { userId: req.session.user.id, missionId: m._id },
                { $set: { progresso, concluida }, $setOnInsert: { recompensaPaga: false } },
                { upsert: true }
            );
            lista.push({ id: m._id, titulo: m.titulo, descricao: m.descricao, tipo: m.tipo, alvo: m.alvo, meta, progresso, concluida, recompensaSC: m.recompensaSC, recompensaPaga: !!(pm && pm.recompensaPaga), podeResgatar: concluida && !(pm && pm.recompensaPaga) });
        }
        res.json({ sucesso: true, missoes: lista });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as missões.' });
    }
});

app.post('/api/world/missoes/resgatar', checkAuthenticated, async (req, res) => {
    try {
        const missionId = String(req.body.missionId || '');
        const mission = await WorldMission.findById(missionId);
        if (!mission || !mission.ativa) return res.status(404).json({ sucesso: false, mensagem: 'Missão não encontrada.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const progresso = await calcularProgressoMissao(req.session.user.id, world, mission);
        const meta = parseInt((mission.alvo && mission.alvo.quantidade) || 0, 10);
        if (progresso < meta) return res.status(400).json({ sucesso: false, mensagem: `Missão incompleta: ${progresso}/${meta}.` });
        // Reivindicação idempotente: só o primeiro resgate marca
        // recompensaPaga. Sem upsert: documento existente é reivindicado
        // por _id com condição; documento novo é inserido uma vez (o
        // índice único barra a corrida). Upsert com filtro
        // recompensaPaga != true inseria um SEGUNDO documento quando o
        // índice ainda não existia, pagando duas vezes.
        let claimed = null;
        const existentePm = await WorldPlayerMission.findOne({ userId: req.session.user.id, missionId: mission._id });
        if (existentePm && existentePm.recompensaPaga) {
            return res.json({ sucesso: true, mensagem: 'Recompensa desta missão já foi resgatada.', jaResgatado: true });
        }
        if (existentePm) {
            claimed = await WorldPlayerMission.findOneAndUpdate(
                { _id: existentePm._id, recompensaPaga: { $ne: true } },
                { $set: { progresso, concluida: true, recompensaPaga: true, dataConclusao: new Date() } },
                { new: true }
            );
        } else {
            try {
                claimed = await new WorldPlayerMission({
                    userId: req.session.user.id, missionId: mission._id,
                    progresso, concluida: true, recompensaPaga: true, dataConclusao: new Date()
                }).save();
            } catch (eDup) {
                if (eDup && eDup.code === 11000) claimed = null;
                else throw eDup;
            }
        }
        if (!claimed) {
            const existente = await WorldPlayerMission.findOne({ userId: req.session.user.id, missionId: mission._id });
            if (existente && existente.recompensaPaga) return res.json({ sucesso: true, mensagem: 'Recompensa desta missão já foi resgatada.', jaResgatado: true });
            return res.status(400).json({ sucesso: false, mensagem: 'Não foi possível resgatar a recompensa. Tente novamente.' });
        }
        // Paga SEMPRE pela tesouraria (nunca credita SC direto). Recompensa
        // 0 (missão só de honra, criada pelo CEO) não movimenta SC.
        const pagto = mission.recompensaSC > 0
            ? await distribuirRecompensaMundo(req.session.user.id, mission.recompensaSC, `Missão: ${mission.titulo}`)
            : { ok: true };
        if (!pagto.ok) {
            // Desfaz a marcação para o jogador poder tentar de novo depois.
            await WorldPlayerMission.updateOne({ _id: claimed._id }, { $set: { recompensaPaga: false } });
            return res.status(400).json({ sucesso: false, mensagem: pagto.erro });
        }
        const usuario = await User.findById(req.session.user.id);
        res.json({ sucesso: true, mensagem: `Missão concluída! Você ganhou ${mission.recompensaSC} SC.`, recompensaSC: mission.recompensaSC, novoSaldo: usuario ? usuario.saldo : 0 });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao resgatar a missão.' });
    }
});

app.get('/api/world/eventos', checkAuthenticated, async (req, res) => {
    try {
        await garantirSeedEventos();
        const todos = await WorldEvent.find({}).sort({ criadoEm: -1 }).lean();
        const eventos = todos.filter(ev => ev.ativo || ev.recompensasDistribuidas);
        const uid = String(req.session.user.id);
        res.json({ sucesso: true, eventos: eventos.map(ev => {
            const minha = (ev.contribuicoes || []).find(c => String(c.userId) === uid);
            return { id: ev._id, titulo: ev.titulo, descricao: ev.descricao, produto: ev.produto, metaColetiva: ev.metaColetiva, progressoColetivo: ev.progressoColetivo, recompensaSC: ev.recompensaSC, recompensaEspecial: ev.recompensaEspecial, ativo: ev.ativo, terminaEm: ev.terminaEm, contribuintes: (ev.contribuicoes || []).length, minhaContribuicao: (minha && minha.quantidade) || 0, jaRecompensado: !!(ev.recompensasDistribuidas && (ev.recompensados || []).some(id => String(id) === uid)) };
        }) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar os eventos.' });
    }
});

app.post('/api/world/eventos/contribuir', checkAuthenticated, async (req, res) => {
    try {
        const eventId = String(req.body.eventId || '');
        const quantidade = parseInt(req.body.quantidade, 10);
        if (!Number.isInteger(quantidade) || quantidade <= 0) return res.status(400).json({ sucesso: false, mensagem: 'Quantidade inválida.' });
        const ev = await WorldEvent.findById(eventId);
        if (!ev || !ev.ativo) return res.status(404).json({ sucesso: false, mensagem: 'Evento não encontrado ou encerrado.' });
        if (ev.terminaEm && Date.now() > new Date(ev.terminaEm).getTime()) return res.status(400).json({ sucesso: false, mensagem: 'Evento encerrado.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        if (!WORLD_PRODUTO_KEYS.includes(ev.produto)) return res.status(400).json({ sucesso: false, mensagem: 'Produto do evento inválido.' });
        const debitou = await inventarioDebitarCondicional(req.session.user.id, [{ inventario: 'produtos', chave: ev.produto, quantidade }]);
        if (!debitou) return res.status(400).json({ sucesso: false, mensagem: `Você não tem ${quantidade} ${ev.produto} no inventário.` });
        await WorldEvent.updateOne({ _id: ev._id }, { $inc: { progressoColetivo: quantidade } });
        const ja = await WorldEvent.updateOne(
            { _id: ev._id, 'contribuicoes.userId': req.session.user.id },
            { $inc: { 'contribuicoes.$.quantidade': quantidade }, $set: { 'contribuicoes.$.data': new Date() } }
        );
        if (!ja.modifiedCount) {
            await WorldEvent.updateOne({ _id: ev._id }, { $push: { contribuicoes: { userId: req.session.user.id, quantidade, data: new Date() } } });
        }
        world.totalContribuido = (world.totalContribuido || 0) + quantidade;
        world.updatedAt = new Date();
        await world.save();
        // Meta atingida? Só UM processo distribui (trava atômica em recompensasDistribuidas).
        const evAtual = await WorldEvent.findById(ev._id);
        let metaAtingida = false;
        let recompensados = 0;
        if (evAtual.progressoColetivo >= evAtual.metaColetiva && !evAtual.recompensasDistribuidas) {
            const travou = await WorldEvent.updateOne({ _id: ev._id, recompensasDistribuidas: false }, { $set: { recompensasDistribuidas: true } });
            if (travou.modifiedCount) {
                metaAtingida = true;
                const contribuintes = [...new Set((evAtual.contribuicoes || []).map(c => String(c.userId)))];
                for (const cid of contribuintes) {
                    const pagto = evAtual.recompensaSC > 0
                        ? await distribuirRecompensaMundo(cid, evAtual.recompensaSC, `Evento: ${evAtual.titulo}`)
                        : { ok: true };
                    if (pagto.ok) {
                        recompensados += 1;
                        if (evAtual.recompensaEspecial) {
                            await WorldProfile.updateOne({ userId: cid }, { $addToSet: { desbloqueios: evAtual.recompensaEspecial } });
                        }
                        await WorldEvent.updateOne({ _id: ev._id }, { $addToSet: { recompensados: cid } });
                    }
                    // Se a tesouraria ficar sem saldo no meio, os demais ficam
                    // sem receber nesta rodada (nunca distribui sem saldo).
                }
                await WorldEvent.updateOne({ _id: ev._id }, { $set: { ativo: false } });
            }
        }
        res.json({ sucesso: true, mensagem: metaAtingida ? `Meta atingida! ${recompensados} contribuinte(s) receberam ${evAtual.recompensaSC} SC cada.` : `Obrigado! Você contribuiu com ${quantidade} ${ev.produto}. Progresso: ${evAtual.progressoColetivo}/${evAtual.metaColetiva}.`, progressoColetivo: evAtual.progressoColetivo, metaColetiva: evAtual.metaColetiva, metaAtingida });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao contribuir para o evento.' });
    }
});

app.get('/api/world/visitar/:userId', checkAuthenticated, async (req, res) => {
    try {
        const alvoId = String(req.params.userId || '');
        if (!mongoose.Types.ObjectId.isValid(alvoId)) return res.status(400).json({ sucesso: false, mensagem: 'Usuário inválido.' });
        const alvo = await User.findById(alvoId).select('nome');
        if (!alvo) return res.status(404).json({ sucesso: false, mensagem: 'Usuário não encontrado.' });
        const world = await WorldProfile.findOne({ userId: alvoId });
        if (!world) return res.status(404).json({ sucesso: false, mensagem: 'Este usuário ainda não tem uma cidade.' });
        // Nunca devolve saldo/e-mail. §61: qualquer visitante pode AJUDAR
        // (regar/alimentar/dar água/encomendas) — a ajuda em si vai pelas
        // rotas /aliancas/ajudar*, validadas lá; colher/vender/mover/
        // remover nada alheio continua proibido.
        const aliancaAlvo = await WorldAlliance.findOne({ membros: alvoId }).select('nome logoId membros').lean();
        const souAliado = !!(aliancaAlvo && (aliancaAlvo.membros || []).map(String).includes(String(req.session.user.id))
            && String(req.session.user.id) !== alvoId);
        const podeAjudar = String(req.session.user.id) !== alvoId && !world.suspenso;
        let encomendasAceitas = [];
        let ajudasRecentesRecebidas = [];
        let ajudasHojeVisita = 0;
        if (podeAjudar) {
            await worldEncomendasExpirar(new Date());
            const ordens = await WorldEncomenda.find({ jogadorId: alvoId, status: 'aceita' })
                .sort({ prazoEntregaEm: 1 }).lean();
            const invVisita = serializarInventario(await obterInventarioMundo(req.session.user.id));
            encomendasAceitas = ordens.map(o => ({ ...worldEncomendaSerializar(o, invVisita), donoId: alvoId, donoNome: alvo.nome || 'Construtor' }));
            const ajudasDocs = await WorldAllianceHelp.find({ ajudadoId: alvoId }).sort({ criadoEm: -1 }).limit(10).lean();
            ajudasRecentesRecebidas = await worldAjudasSerializar(ajudasDocs, req.session.user.id);
            ajudasHojeVisita = await worldAliancaAjudasHoje(req.session.user.id);
        }
        const agora = Date.now();
        res.json({ sucesso: true, cidade: {
            userId: alvo._id, nome: alvo.nome || 'Construtor', level: world.level, xp: world.xp, xpTotal: world.xpTotal,
            alianca: aliancaAlvo ? { nome: aliancaAlvo.nome, logoId: aliancaAlvo.logoId || 'folha_dourada', totalMembros: (aliancaAlvo.membros || []).length } : null,
            souAliado,
            podeAjudar,
            encomendasAceitas,
            ajudasRecentesRecebidas,
            ajudasHoje: ajudasHojeVisita,
            ajudasRestantesHoje: Math.max(0, WORLD_ALIANCA_AJUDAS_DIA - ajudasHojeVisita),
            grade: worldTamanhoGrade(world.level), expansao: worldExpansaoInfo(world), totalHarvestedSC: world.totalHarvestedSC,
            desbloqueios: world.desbloqueios || [],
            cells: world.cells.map(c => {
                const item = WORLD_ITEMS[c.itemId] || {};
                const produz = (item.producao || 0) > 0 || !!item.producaoRecurso;
                const casa = worldCasaInfo(c, agora);
                // plantio (estágio) só para a visita desenhar o lote plantado
                // com o mesmo verde da cidade (terra/verdes, 15/12/2026).
                return { x: c.x, y: c.y, itemId: c.itemId, estradaEmbaixo: !!c.estradaEmbaixo, nome: item.nome, raridade: item.raridade || 'comum', producao: item.producao || 0, pronto: casa ? casa.prontos > 0 : (produz && worldCelulaPronta(c, agora)), plantio: worldCalcularPlantio(c, agora), casa, agua: worldAguaInfo(c, world.cells), reservatorio: worldReservatorioInfo(c, world.cells, agora), irrigacao: worldIrrigacaoInfo(c, world.cells, agora), remedios: worldSaudeInfoCelula(c, world), loja: worldLojaInfoCelula(c, world) };
            })
        } });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao visitar a cidade.' });
    }
});

// =========================================================================
// --- ALIANÇAS COMPLETAS (§60, 17/12/2026, pedido do Amaury) -------------
// Criar custa 10.000 SC (débito condicional do criador, crédito ao
// admin/tesouraria, Transaction dos dois lados; sem saldo recusa sem
// debitar nada). Limite de 50 membros validado no servidor (aceite de
// convite é atômico: $size < 50). Uma aliança por jogador. Cargos
// dono/oficial/membro (oficial convida; dono expulsa/promove/rebaixa/
// edita nome e logo). Ajuda mútua só entre membros da mesma aliança:
// regar, alimentar, dar água e ajudar encomenda do aliado — o custo
// sai SEMPRE do inventário de quem ajuda (água/ração própria da
// espécie/item da encomenda), nunca cria recurso do nada; parcial
// permitido (alimentar todos §51, encomenda por unidades). Limite
// anti-abuso: 20 ajudas/dia por ajudante (dia America/Bahia), cada
// ação conta 1. Pontos de ajuda: 1 por planta/animal/unidade de
// encomenda. Missões mensais do CEO: progresso somado dos membros
// (encomendas entregues | colheitas | ajudas), vencedora = maior
// progresso (empate: aliança mais antiga), recompensa da tesouraria
// via distribuirRecompensaMundo dividida igualmente entre os membros
// (resto p/ o dono; soma = recompensa exata), paga 1x só.
// =========================================================================
const WORLD_ALIANCA_CUSTO_SC = 10000;
const WORLD_ALIANCA_LIMITE_MEMBROS = 50;
const WORLD_ALIANCA_AJUDAS_DIA = 20;
const WORLD_ALIANCA_CONVITE_DIAS = 7;
const WORLD_ALIANCA_LOGOS = [
    { id: 'folha_dourada', nome: 'Folha Dourada' },
    { id: 'escudo', nome: 'Escudo da Cidade' },
    { id: 'arvore', nome: 'Árvore da Vida' },
    { id: 'rio', nome: 'Rio Solidário' },
    { id: 'sol', nome: 'Sol Nascente' },
    { id: 'galinha', nome: 'Galinha Parceira' },
    { id: 'vaca', nome: 'Vaca do Curral' },
    { id: 'cidade', nome: 'Cidade Unida' },
    { id: 'trigo', nome: 'Trigo da Colheita' },
    { id: 'moeda', nome: 'Moeda SolidCoin' },
    { id: 'montanha', nome: 'Montanha Forte' },
    { id: 'ponte', nome: 'Ponte dos Amigos' }
];
const WORLD_ALIANCA_OBJETIVOS = {
    encomendas: 'Encomendas entregues pelos membros',
    colheitas: 'Colheitas feitas pelos membros',
    ajudas: 'Ajudas entre membros da aliança'
};

// Fila em processo por chave (mesmo padrão da trava de colheita):
// criar aliança / aceitar convite / ajudar do mesmo jogador nunca
// correm em paralelo — a segunda ação encontra o estado atualizado.
const worldFilas = new Map();
function worldTravaFila(chaveDe) {
    return (req, res, next) => {
        const chave = chaveDe(req);
        const anterior = worldFilas.get(chave) || Promise.resolve();
        let liberar;
        const atual = new Promise(resolve => { liberar = resolve; });
        const fila = anterior.then(() => atual);
        worldFilas.set(chave, fila);
        anterior.then(() => {
            let liberou = false;
            const soltar = () => {
                if (liberou) return;
                liberou = true;
                liberar();
                if (worldFilas.get(chave) === fila) worldFilas.delete(chave);
            };
            res.once('finish', soltar);
            res.once('close', soltar);
            next();
        });
    };
}
const worldTravaUsuario = worldTravaFila(req => 'u:' + String(req.session.user.id));

function worldAliancaLogoValido(logoId) {
    return WORLD_ALIANCA_LOGOS.some(l => l.id === logoId);
}
function worldAliancaNomeValido(nome) {
    const n = String(nome || '').trim();
    return n.length >= 3 && n.length <= 40 && !/[<>]/.test(n) ? n : null;
}
// Normaliza documento antigo (fase 2: só nome/liderId/membros): dono =
// liderId, demais membros, logo padrão. Não apaga nada.
function worldAliancaNormalizar(a) {
    if (!a) return a;
    if (!a.logoId || !worldAliancaLogoValido(a.logoId)) a.logoId = 'folha_dourada';
    if (a.descricao === undefined || a.descricao === null) a.descricao = '';
    const membros = (a.membros || []).map(String);
    const detalhe = Array.isArray(a.membrosDetalhe) ? a.membrosDetalhe : [];
    const porId = {};
    for (const d of detalhe) porId[String(d.userId)] = d;
    a.membrosDetalhe = membros.map(id => porId[id] || {
        userId: id,
        cargo: id === String(a.liderId) ? 'dono' : 'membro',
        entrouEm: a.criadoEm || new Date(),
        pontosAjuda: 0
    });
    // Garante exatamente um dono: o liderId.
    for (const d of a.membrosDetalhe) {
        if (String(d.userId) === String(a.liderId)) d.cargo = 'dono';
        else if (d.cargo === 'dono') d.cargo = 'oficial';
        if (!['dono', 'oficial', 'membro'].includes(d.cargo)) d.cargo = 'membro';
        if (!Number.isFinite(d.pontosAjuda)) d.pontosAjuda = 0;
    }
    if (!Array.isArray(a.convites)) a.convites = [];
    return a;
}
async function worldAliancaDoUsuario(userId) {
    const a = await WorldAlliance.findOne({ membros: userId });
    return a ? worldAliancaNormalizar(a) : null;
}
function worldAliancaCargo(a, userId) {
    const d = (a.membrosDetalhe || []).find(m => String(m.userId) === String(userId));
    return d ? d.cargo : null;
}
async function worldAliancaSerializar(a, userId) {
    worldAliancaNormalizar(a);
    const ids = (a.membros || []).map(String);
    const conviteIds = (a.convites || []).map(c => String(c.userId));
    const todosIds = [...new Set([...ids, ...conviteIds, ...(a.convites || []).map(c => String(c.convidadoPor))])];
    const [usuarios, perfis] = await Promise.all([
        User.find({ _id: { $in: todosIds } }).select('nome').lean(),
        WorldProfile.find({ userId: { $in: ids } }).select('userId level xpTotal').lean()
    ]);
    const nomePorId = {}; for (const u of usuarios) nomePorId[String(u._id)] = u.nome || 'Construtor';
    const perfilPorId = {}; for (const p of perfis) perfilPorId[String(p.userId)] = p;
    const ordemCargo = { dono: 0, oficial: 1, membro: 2 };
    const membros = a.membrosDetalhe.map(d => ({
        userId: String(d.userId),
        nome: nomePorId[String(d.userId)] || 'Construtor',
        cargo: d.cargo,
        level: (perfilPorId[String(d.userId)] || {}).level || 1,
        pontosAjuda: d.pontosAjuda || 0,
        entrouEm: d.entrouEm,
        ehVoce: String(d.userId) === String(userId)
    })).sort((x, y) => (ordemCargo[x.cargo] - ordemCargo[y.cargo]) || (y.pontosAjuda - x.pontosAjuda) || x.nome.localeCompare(y.nome));
    const agora = Date.now();
    return {
        id: String(a._id), nome: a.nome, logoId: a.logoId, descricao: a.descricao || '',
        liderId: String(a.liderId), liderNome: nomePorId[String(a.liderId)] || '',
        totalMembros: ids.length, limiteMembros: WORLD_ALIANCA_LIMITE_MEMBROS,
        meuCargo: userId ? worldAliancaCargo(a, userId) : null,
        membros,
        convitesPendentes: (a.convites || [])
            .filter(c => new Date(c.expiraEm).getTime() >= agora)
            .map(c => ({
                userId: String(c.userId), nome: nomePorId[String(c.userId)] || 'Construtor',
                convidadoPorNome: nomePorId[String(c.convidadoPor)] || '',
                criadoEm: c.criadoEm, expiraEm: c.expiraEm
            })),
        criadoEm: a.criadoEm
    };
}
function worldAliancaResumo(a) {
    worldAliancaNormalizar(a);
    return {
        id: String(a._id), nome: a.nome, logoId: a.logoId, descricao: a.descricao || '',
        totalMembros: (a.membros || []).length, limiteMembros: WORLD_ALIANCA_LIMITE_MEMBROS,
        criadoEm: a.criadoEm
    };
}
// Progresso de uma aliança numa missão mensal (soma dos membros
// atuais no período; ajudas contam pelo registro da aliança).
async function worldAliancaProgressoMissao(a, missao) {
    const membros = (a.membros || []);
    const janela = { $gte: missao.inicioEm, $lte: missao.fimEm };
    if (missao.objetivoTipo === 'encomendas') {
        return WorldEncomenda.countDocuments({ jogadorId: { $in: membros }, status: 'entregue', entregueEm: janela });
    }
    if (missao.objetivoTipo === 'colheitas') {
        return Transaction.countDocuments({ userId: { $in: membros }, tipo: 'Colheita SolidWorld', valor: { $gt: 0 }, data: janela });
    }
    return WorldAllianceHelp.countDocuments({ aliancaId: a._id, criadoEm: janela });
}
async function worldAliancaRankingMissao(missao) {
    const aliancas = await WorldAlliance.find({}).lean();
    const linhas = [];
    for (const a of aliancas) {
        worldAliancaNormalizar(a);
        linhas.push({
            aliancaId: String(a._id), nome: a.nome, logoId: a.logoId,
            progresso: await worldAliancaProgressoMissao(a, missao),
            membros: (a.membros || []).length, criadoEm: a.criadoEm
        });
    }
    // Maior progresso vence; empate: aliança mais antiga (documentado).
    linhas.sort((x, y) => (y.progresso - x.progresso) || (new Date(x.criadoEm) - new Date(y.criadoEm)));
    return linhas.map((l, i) => ({ posicao: i + 1, ...l }));
}
function worldAliancaMissaoSerializar(m, ranking, minhaAliancaId) {
    const minha = ranking && minhaAliancaId
        ? ranking.find(r => String(r.aliancaId) === String(minhaAliancaId)) : null;
    return {
        id: String(m._id), titulo: m.titulo, descricao: m.descricao || '',
        objetivoTipo: m.objetivoTipo, objetivoNome: WORLD_ALIANCA_OBJETIVOS[m.objetivoTipo] || m.objetivoTipo,
        meta: m.meta, inicioEm: m.inicioEm, fimEm: m.fimEm,
        recompensaSC: m.recompensaSC, ativa: !!m.ativa, status: m.status,
        vencedoraAliancaId: m.vencedoraAliancaId ? String(m.vencedoraAliancaId) : null,
        vencedoraNome: m.vencedoraNome || '', erroPagamento: m.erroPagamento || '',
        encerradaEm: m.encerradaEm, pagaEm: m.pagaEm, criadoEm: m.criadoEm,
        ranking: ranking || m.rankingFinal || [],
        minhaPosicao: minha ? minha.posicao : null,
        meuProgresso: minha ? minha.progresso : null,
        pagamentos: (m.pagamentos || []).map(p => ({ nome: p.nome, cargo: p.cargo, valor: p.valor, pago: !!p.pago }))
    };
}
// Encerra (e paga) uma missão mensal. Idempotente: missão paga nunca
// repaga; plano de pagamentos fica gravado e a retomada só paga quem
// falta. Sem saldo da tesouraria: bloqueia ANTES de pagar qualquer um.
async function worldAliancaEncerrarMissao(missaoId) {
    const missao = await WorldAllianceMission.findById(missaoId);
    if (!missao) return { ok: false, erro: 'Missão de aliança não encontrada.' };
    if (missao.status === 'paga') return { ok: true, jaPaga: true, missao, mensagem: 'Esta missão já foi encerrada e paga — pagamento único, sem duplicar.' };
    if (missao.status === 'pagando') return { ok: false, erro: 'O pagamento desta missão já está em andamento. Aguarde e confira de novo.' };
    // Trava atômica do encerramento.
    const travada = await WorldAllianceMission.findOneAndUpdate(
        { _id: missao._id, status: { $in: ['ativa', 'encerrada'] } },
        { $set: { status: 'pagando', atualizadoEm: new Date() } }, { new: true });
    if (!travada) return { ok: false, erro: 'O pagamento desta missão já está em andamento ou já foi pago.' };
    const destravar = async (erro) => {
        await WorldAllianceMission.updateOne({ _id: travada._id, status: 'pagando' },
            { $set: { status: 'encerrada', erroPagamento: erro, encerradaEm: travada.encerradaEm || new Date(), atualizadoEm: new Date() } });
        return { ok: false, erro, missao: await WorldAllianceMission.findById(travada._id) };
    };
    try {
        let plano = travada.pagamentos || [];
        if (!plano.length) {
            const ranking = await worldAliancaRankingMissao(travada);
            const vencedora = ranking[0];
            travada.rankingFinal = ranking.map(r => ({ aliancaId: r.aliancaId, nome: r.nome, logoId: r.logoId, progresso: r.progresso, membros: r.membros }));
            if (!vencedora || vencedora.progresso <= 0) {
                travada.status = 'encerrada';
                travada.vencedoraAliancaId = null; travada.vencedoraNome = '';
                travada.erroPagamento = '';
                travada.encerradaEm = new Date(); travada.atualizadoEm = new Date();
                await travada.save();
                return { ok: true, semVencedora: true, missao: travada, mensagem: 'Missão encerrada sem vencedora: nenhuma aliança pontuou no período, então nenhuma recompensa foi paga.' };
            }
            const alianca = await WorldAlliance.findById(vencedora.aliancaId);
            if (!alianca || !(alianca.membros || []).length) return destravar('A aliança vencedora não tem membros para receber a recompensa.');
            worldAliancaNormalizar(alianca);
            const nomes = {};
            const usuarios = await User.find({ _id: { $in: alianca.membros } }).select('nome').lean();
            for (const u of usuarios) nomes[String(u._id)] = u.nome || 'Construtor';
            const n = alianca.membrosDetalhe.length;
            const parte = Math.floor(travada.recompensaSC / n);
            const resto = travada.recompensaSC - parte * n;
            plano = alianca.membrosDetalhe.map(d => ({
                userId: d.userId, nome: nomes[String(d.userId)] || 'Construtor', cargo: d.cargo,
                valor: parte + (d.cargo === 'dono' ? resto : 0), pago: false
            }));
            travada.vencedoraAliancaId = alianca._id;
            travada.vencedoraNome = alianca.nome;
            travada.pagamentos = plano;
            travada.encerradaEm = travada.encerradaEm || new Date();
            await travada.save();
        }
        // Pré-checagem da tesouraria (mesmo teto de distribuirRecompensaMundo):
        // bloqueia sem pagar ninguém se não cobre o que falta.
        const faltaPagar = plano.filter(p => !p.pago).reduce((s, p) => s + p.valor, 0);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        if (!admin) return destravar('Conta do CEO não encontrada. Recompensa bloqueada.');
        const tesouraria = await obterTesouraria();
        let teto = Math.min(admin.saldo, tesouraria.saldoDisponivel);
        if (tesouraria.orcamentoRestante !== null && tesouraria.orcamentoRestante !== undefined) {
            teto = Math.min(teto, tesouraria.orcamentoRestante);
        }
        // Parte do próprio CEO não movimenta SC (distribuirRecompensaMundo).
        const faltaReal = plano.filter(p => !p.pago && String(p.userId) !== String(admin._id))
            .reduce((s, p) => s + p.valor, 0);
        if (faltaReal > teto) {
            return destravar(`Tesouraria sem saldo suficiente para pagar a recompensa da aliança vencedora (precisa de ${faltaPagar} SC, disponível: ${teto} SC). Nada foi pago — reforce a tesouraria e encerre de novo.`);
        }
        for (const p of plano) {
            if (p.pago) continue;
            if (p.valor > 0) {
                const pagto = await distribuirRecompensaMundo(p.userId, p.valor,
                    `Missão mensal de alianças SolidWorld — "${travada.titulo}": aliança vencedora ${travada.vencedoraNome} (parte de ${p.nome})`);
                if (!pagto.ok) {
                    travada.pagamentos = plano; await travada.save();
                    return destravar(`Pagamento interrompido: ${pagto.erro} Quem já recebeu não recebe de novo ao retomar.`);
                }
            }
            p.pago = true;
            travada.pagamentos = plano;
            await travada.save();
        }
        travada.status = 'paga';
        travada.pagaEm = new Date();
        travada.erroPagamento = '';
        travada.atualizadoEm = new Date();
        await travada.save();
        return { ok: true, missao: travada, mensagem: `Missão encerrada! A aliança ${travada.vencedoraNome} venceu e recebeu ${travada.recompensaSC} SC da tesouraria, divididos igualmente entre ${plano.length} membro(s) (resto da divisão para o dono).` };
    } catch (e) {
        return destravar('Erro ao encerrar a missão de alianças. Nenhum pagamento duplicado foi feito; tente de novo.');
    }
}
// Encerramento automático preguiçoso (sem cron): missões ativas com o
// período vencido encerram ao listar (jogador ou CEO).
async function worldAliancaEncerrarVencidas() {
    const vencidas = await WorldAllianceMission.find({ status: 'ativa', ativa: true, fimEm: { $lt: new Date() } }).select('_id').lean();
    for (const m of vencidas) {
        try { await worldAliancaEncerrarMissao(m._id); } catch (e) { /* tenta na próxima listagem */ }
    }
}
async function worldAliancaMissaoAtual() {
    const agora = new Date();
    let missao = await WorldAllianceMission.findOne({ ativa: true, status: 'ativa', inicioEm: { $lte: agora }, fimEm: { $gte: agora } }).sort({ fimEm: 1 });
    if (!missao) {
        // Última encerrada/paga p/ o jogador ver o resultado do mês.
        missao = await WorldAllianceMission.findOne({ status: { $in: ['encerrada', 'paga'] } }).sort({ encerradaEm: -1, atualizadoEm: -1 });
    }
    return missao;
}
// §61: alianca = aliança COMUM dos dois (null quando não são aliados).
// Ajuda fora de aliança registra igual e conta no limite diário, mas
// NÃO soma pontos na aliança nem progresso da missão mensal (que conta
// por aliancaId) — pontos/missão só entre membros.
async function worldAliancaRegistrarAjuda(alianca, ajudanteId, ajudadoId, tipo, detalhe, quantidade, pontos) {
    const ajuda = await new WorldAllianceHelp({
        aliancaId: alianca ? alianca._id : null, entreAliados: !!alianca,
        ajudanteId, ajudadoId, tipo, detalhe,
        quantidade, pontos, diaBahia: worldDiaBahiaStr(new Date())
    }).save();
    if (alianca) {
        await WorldAlliance.updateOne(
            { _id: alianca._id, 'membrosDetalhe.userId': ajudanteId },
            { $inc: { 'membrosDetalhe.$.pontosAjuda': pontos }, $set: { atualizadoEm: new Date() } });
    }
    return ajuda;
}
// Aliança comum entre dois jogadores (null se não forem aliados).
async function worldAliancaComum(userIdA, userIdB) {
    const minha = await worldAliancaDoUsuario(userIdA);
    return (minha && worldAliancaCargo(minha, userIdB)) ? minha : null;
}
async function worldAliancaAjudasHoje(userId) {
    return WorldAllianceHelp.countDocuments({ ajudanteId: userId, diaBahia: worldDiaBahiaStr(new Date()) });
}

// Serializa registros de ajuda com nomes (nunca e-mail/saldo).
async function worldAjudasSerializar(ajudas, userId) {
    const ids = [...new Set(ajudas.flatMap(h => [String(h.ajudanteId), String(h.ajudadoId)]))];
    const nomes = {};
    for (const u of await User.find({ _id: { $in: ids } }).select('nome').lean()) nomes[String(u._id)] = u.nome;
    return ajudas.map(h => ({
        id: String(h._id), tipo: h.tipo, detalhe: h.detalhe, quantidade: h.quantidade, pontos: h.pontos,
        entreAliados: h.entreAliados !== false,
        ajudanteNome: nomes[String(h.ajudanteId)] || 'Construtor',
        ajudadoNome: nomes[String(h.ajudadoId)] || 'Construtor',
        souAjudante: String(h.ajudanteId) === String(userId),
        souAjudado: String(h.ajudadoId) === String(userId),
        criadoEm: h.criadoEm
    }));
}

app.get('/api/world/aliancas', checkAuthenticated, async (req, res) => {
    try {
        await worldAliancaEncerrarVencidas();
        const userId = req.session.user.id;
        const [minha, todas, convitesDocs] = await Promise.all([
            worldAliancaDoUsuario(userId),
            WorldAlliance.find({}).sort({ criadoEm: 1 }).lean(),
            WorldAlliance.find({ 'convites.userId': userId }).lean()
        ]);
        const agora = Date.now();
        const convitesRecebidos = [];
        for (const a of convitesDocs) {
            worldAliancaNormalizar(a);
            const c = (a.convites || []).find(cv => String(cv.userId) === String(userId) && new Date(cv.expiraEm).getTime() >= agora);
            if (!c) continue;
            const quem = await User.findById(c.convidadoPor).select('nome').lean();
            convitesRecebidos.push({
                aliancaId: String(a._id), nome: a.nome, logoId: a.logoId,
                totalMembros: (a.membros || []).length, limiteMembros: WORLD_ALIANCA_LIMITE_MEMBROS,
                convidadoPorNome: quem ? quem.nome : '', expiraEm: c.expiraEm
            });
        }
        let ajudasRecentes = [];
        let encomendasAliados = [];
        // §61: ajuda de/para visitantes fora da aliança, visível p/ quem
        // recebe mesmo sem ter aliança.
        const ajudasVisitantesDocs = await WorldAllianceHelp.find({
            entreAliados: false, $or: [{ ajudanteId: userId }, { ajudadoId: userId }]
        }).sort({ criadoEm: -1 }).limit(20).lean();
        const ajudasVisitantes = await worldAjudasSerializar(ajudasVisitantesDocs, userId);
        if (minha) {
            const ajudas = await WorldAllianceHelp.find({ aliancaId: minha._id }).sort({ criadoEm: -1 }).limit(20).lean();
            ajudasRecentes = await worldAjudasSerializar(ajudas, userId);
            await worldEncomendasExpirar(new Date());
            const aliadosIds = (minha.membros || []).map(String).filter(id => id !== String(userId));
            if (aliadosIds.length) {
                const ordens = await WorldEncomenda.find({ jogadorId: { $in: aliadosIds }, status: 'aceita' })
                    .sort({ prazoEntregaEm: 1 }).lean();
                const inv = serializarInventario(await obterInventarioMundo(userId));
                const nomesAliados = {};
                for (const u of await User.find({ _id: { $in: aliadosIds } }).select('nome').lean()) nomesAliados[String(u._id)] = u.nome;
                encomendasAliados = ordens.map(o => ({
                    ...worldEncomendaSerializar(o, inv),
                    donoId: String(o.jogadorId), donoNome: nomesAliados[String(o.jogadorId)] || 'Construtor'
                }));
            }
        }
        const missao = await worldAliancaMissaoAtual();
        let missaoMes = null;
        if (missao) {
            const ranking = missao.status === 'ativa'
                ? await worldAliancaRankingMissao(missao)
                : (missao.rankingFinal || []).map((r, i) => ({ posicao: i + 1, aliancaId: String(r.aliancaId), nome: r.nome, logoId: r.logoId, progresso: r.progresso, membros: r.membros }));
            missaoMes = worldAliancaMissaoSerializar(missao, ranking, minha ? minha._id : null);
        }
        const ajudasHoje = await worldAliancaAjudasHoje(userId);
        res.json({
            sucesso: true,
            regras: {
                custoCriarSC: WORLD_ALIANCA_CUSTO_SC, limiteMembros: WORLD_ALIANCA_LIMITE_MEMBROS,
                ajudasPorDia: WORLD_ALIANCA_AJUDAS_DIA, conviteDias: WORLD_ALIANCA_CONVITE_DIAS
            },
            logos: WORLD_ALIANCA_LOGOS,
            minha: minha ? await worldAliancaSerializar(minha, userId) : null,
            convitesRecebidos,
            aliancas: todas.map(worldAliancaResumo),
            ajudasRecentes,
            ajudasVisitantes,
            ajudasHoje, ajudasRestantesHoje: Math.max(0, WORLD_ALIANCA_AJUDAS_DIA - ajudasHoje),
            encomendasAliados,
            missaoMes
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as alianças.' });
    }
});

// Busca de jogadores p/ convidar — SÓ nome/nível, nunca e-mail/saldo.
app.get('/api/world/aliancas/jogadores', checkAuthenticated, async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().slice(0, 40);
        if (q.length < 2) return res.json({ sucesso: true, jogadores: [] });
        const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const usuarios = await User.find({ nome: regex }).select('nome').limit(20).lean();
        const ids = usuarios.map(u => u._id);
        const [perfis, aliancas] = await Promise.all([
            WorldProfile.find({ userId: { $in: ids } }).select('userId level').lean(),
            WorldAlliance.find({ membros: { $in: ids } }).select('nome logoId membros').lean()
        ]);
        const nivelPorId = {}; for (const p of perfis) nivelPorId[String(p.userId)] = p.level || 1;
        const aliancaPorId = {};
        for (const a of aliancas) for (const m of (a.membros || [])) aliancaPorId[String(m)] = { nome: a.nome, logoId: a.logoId || 'folha_dourada' };
        res.json({
            sucesso: true,
            jogadores: usuarios.map(u => ({
                userId: String(u._id), nome: u.nome || 'Construtor',
                level: nivelPorId[String(u._id)] || 1,
                alianca: aliancaPorId[String(u._id)] || null,
                ehVoce: String(u._id) === String(req.session.user.id)
            }))
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao buscar jogadores.' });
    }
});

app.post('/api/world/aliancas/criar', checkAuthenticated, worldTravaUsuario, async (req, res) => {
    try {
        const nome = worldAliancaNomeValido(req.body.nome);
        const logoId = String(req.body.logoId || 'folha_dourada');
        const descricao = String(req.body.descricao || '').trim().slice(0, 160);
        if (!nome) return res.status(400).json({ sucesso: false, mensagem: 'Nome da aliança inválido: use de 3 a 40 caracteres.' });
        if (!worldAliancaLogoValido(logoId)) return res.status(400).json({ sucesso: false, mensagem: 'Logo inválido: escolha um da galeria.' });
        const userId = req.session.user.id;
        const world = await obterPerfilMundo(userId);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        if (await worldAliancaDoUsuario(userId)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Você já faz parte de uma aliança — cada jogador só pode estar em uma. Saia da atual antes de criar outra.' });
        }
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        if (!admin) return res.status(500).json({ sucesso: false, mensagem: 'Conta do CEO não encontrada. Nada foi debitado.' });
        // Débito atômico condicional: sem saldo, recusa sem debitar nada.
        const debito = await User.updateOne(
            { _id: userId, saldo: { $gte: WORLD_ALIANCA_CUSTO_SC } },
            { $inc: { saldo: -WORLD_ALIANCA_CUSTO_SC } });
        if (!debito.modifiedCount) {
            const eu = await User.findById(userId).select('saldo').lean();
            return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente para criar uma aliança: custa ${WORLD_ALIANCA_CUSTO_SC.toLocaleString('pt-BR')} SC e você tem ${(eu ? eu.saldo : 0).toLocaleString('pt-BR')} SC. Nada foi debitado.` });
        }
        let alianca;
        try {
            alianca = await new WorldAlliance({
                nome, logoId, descricao, liderId: userId, membros: [userId],
                membrosDetalhe: [{ userId, cargo: 'dono', entrouEm: new Date(), pontosAjuda: 0 }],
                convites: []
            }).save();
        } catch (eCriar) {
            await User.updateOne({ _id: userId }, { $inc: { saldo: WORLD_ALIANCA_CUSTO_SC } });
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao criar a aliança. Seus SC foram devolvidos.' });
        }
        // Crédito ao admin/tesouraria + Transaction dos dois lados.
        await User.updateOne({ _id: admin._id }, { $inc: { saldo: WORLD_ALIANCA_CUSTO_SC } });
        const criador = await User.findById(userId).select('nome saldo').lean();
        await new Transaction({ userId, tipo: 'Criação de Aliança SolidWorld', descricao: `Criação da aliança "${nome}"`, valor: -WORLD_ALIANCA_CUSTO_SC }).save();
        await new Transaction({ userId: admin._id, tipo: 'Recebimento Criação de Aliança SolidWorld', descricao: `Aliança "${nome}" criada por ${criador ? criador.nome : 'jogador'}`, valor: WORLD_ALIANCA_CUSTO_SC }).save();
        res.json({
            sucesso: true,
            mensagem: `Aliança "${nome}" criada por ${WORLD_ALIANCA_CUSTO_SC.toLocaleString('pt-BR')} SC! Convide seus amigos para se ajudarem na cidade e nas encomendas.`,
            alianca: await worldAliancaSerializar(alianca, userId),
            novoSaldo: criador ? criador.saldo : 0
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao criar a aliança.' });
    }
});

app.post('/api/world/aliancas/editar', checkAuthenticated, async (req, res) => {
    try {
        const minha = await worldAliancaDoUsuario(req.session.user.id);
        if (!minha) return res.status(400).json({ sucesso: false, mensagem: 'Você não faz parte de nenhuma aliança.' });
        if (worldAliancaCargo(minha, req.session.user.id) !== 'dono') {
            return res.status(403).json({ sucesso: false, mensagem: 'Só o dono da aliança pode trocar o nome e o logo.' });
        }
        const updates = { atualizadoEm: new Date() };
        if (req.body.nome !== undefined) {
            const nome = worldAliancaNomeValido(req.body.nome);
            if (!nome) return res.status(400).json({ sucesso: false, mensagem: 'Nome da aliança inválido: use de 3 a 40 caracteres.' });
            updates.nome = nome;
        }
        if (req.body.logoId !== undefined) {
            if (!worldAliancaLogoValido(String(req.body.logoId))) return res.status(400).json({ sucesso: false, mensagem: 'Logo inválido: escolha um da galeria.' });
            updates.logoId = String(req.body.logoId);
        }
        if (req.body.descricao !== undefined) updates.descricao = String(req.body.descricao || '').trim().slice(0, 160);
        await WorldAlliance.updateOne({ _id: minha._id }, { $set: updates });
        const atualizada = await WorldAlliance.findById(minha._id);
        res.json({ sucesso: true, mensagem: 'Aliança atualizada!', alianca: await worldAliancaSerializar(atualizada, req.session.user.id) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao editar a aliança.' });
    }
});

app.post('/api/world/aliancas/convidar', checkAuthenticated, async (req, res) => {
    try {
        const minha = await worldAliancaDoUsuario(req.session.user.id);
        if (!minha) return res.status(400).json({ sucesso: false, mensagem: 'Você não faz parte de nenhuma aliança.' });
        const cargo = worldAliancaCargo(minha, req.session.user.id);
        if (cargo !== 'dono' && cargo !== 'oficial') {
            return res.status(403).json({ sucesso: false, mensagem: 'Só o dono e os oficiais podem convidar amigos para a aliança.' });
        }
        if ((minha.membros || []).length >= WORLD_ALIANCA_LIMITE_MEMBROS) {
            return res.status(400).json({ sucesso: false, mensagem: `A aliança já está cheia (${WORLD_ALIANCA_LIMITE_MEMBROS} membros).` });
        }
        let alvo = null;
        const alvoId = String(req.body.userId || '');
        const nomeBusca = String(req.body.nome || '').trim();
        if (mongoose.Types.ObjectId.isValid(alvoId)) alvo = await User.findById(alvoId).select('nome').lean();
        else if (nomeBusca) {
            const regex = new RegExp('^' + nomeBusca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
            alvo = await User.findOne({ nome: regex }).select('nome').lean();
        }
        if (!alvo) return res.status(400).json({ sucesso: false, mensagem: 'Jogador não encontrado. Confira o nome ou busque na lista de jogadores.' });
        if (String(alvo._id) === String(req.session.user.id)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Você já faz parte da aliança — convide um amigo!' });
        }
        if (await worldAliancaDoUsuario(alvo._id)) {
            return res.status(400).json({ sucesso: false, mensagem: `${alvo.nome} já faz parte de uma aliança (cada jogador só pode estar em uma).` });
        }
        const agora = new Date();
        const pendente = (minha.convites || []).find(c => String(c.userId) === String(alvo._id) && new Date(c.expiraEm) >= agora);
        if (pendente) return res.status(400).json({ sucesso: false, mensagem: `${alvo.nome} já tem um convite pendente para a sua aliança.` });
        const expiraEm = new Date(agora.getTime() + WORLD_ALIANCA_CONVITE_DIAS * 86400000);
        // Limpa convites vencidos do alvo e grava o novo (atômico no tamanho).
        await WorldAlliance.updateOne({ _id: minha._id }, { $pull: { convites: { userId: alvo._id } } });
        const gravou = await WorldAlliance.updateOne(
            { _id: minha._id, $expr: { $lt: [{ $size: '$membros' }, WORLD_ALIANCA_LIMITE_MEMBROS] }, 'convites.userId': { $ne: alvo._id } },
            { $push: { convites: { userId: alvo._id, convidadoPor: req.session.user.id, criadoEm: agora, expiraEm } }, $set: { atualizadoEm: agora } });
        if (!gravou.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: 'Não foi possível convidar agora (aliança cheia ou convite já pendente).' });
        res.json({ sucesso: true, mensagem: `Convite enviado para ${alvo.nome}! Vale por ${WORLD_ALIANCA_CONVITE_DIAS} dias.` });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao convidar.' });
    }
});

app.post('/api/world/aliancas/convite/responder', checkAuthenticated, worldTravaUsuario, async (req, res) => {
    try {
        const aliancaId = String(req.body.aliancaId || '');
        const aceitar = req.body.aceitar === true;
        if (!mongoose.Types.ObjectId.isValid(aliancaId)) return res.status(400).json({ sucesso: false, mensagem: 'Convite inválido.' });
        const userId = req.session.user.id;
        const agora = new Date();
        if (!aceitar) {
            const r = await WorldAlliance.updateOne({ _id: aliancaId }, { $pull: { convites: { userId } } });
            if (!r.modifiedCount) return res.status(400).json({ sucesso: false, mensagem: 'Convite não encontrado (pode ter expirado).' });
            return res.json({ sucesso: true, mensagem: 'Convite recusado.' });
        }
        if (await worldAliancaDoUsuario(userId)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Você já faz parte de uma aliança — cada jogador só pode estar em uma. Saia da atual antes de aceitar outro convite.' });
        }
        // Aceite atômico: convite válido + vaga (< 50) + ainda não membro.
        const atualizada = await WorldAlliance.findOneAndUpdate(
            {
                _id: aliancaId, membros: { $ne: userId },
                convites: { $elemMatch: { userId, expiraEm: { $gte: agora } } },
                $expr: { $lt: [{ $size: '$membros' }, WORLD_ALIANCA_LIMITE_MEMBROS] }
            },
            {
                $push: { membros: userId, membrosDetalhe: { userId, cargo: 'membro', entrouEm: agora, pontosAjuda: 0 } },
                $pull: { convites: { userId } },
                $set: { atualizadoEm: agora }
            },
            { new: true });
        if (!atualizada) {
            const existe = await WorldAlliance.findById(aliancaId).lean();
            if (existe && (existe.membros || []).length >= WORLD_ALIANCA_LIMITE_MEMBROS) {
                return res.status(400).json({ sucesso: false, mensagem: `A aliança "${existe.nome}" já está cheia (${WORLD_ALIANCA_LIMITE_MEMBROS} membros).` });
            }
            return res.status(400).json({ sucesso: false, mensagem: 'Convite não encontrado ou expirado. Peça um novo convite.' });
        }
        res.json({
            sucesso: true,
            mensagem: `Bem-vindo à aliança "${atualizada.nome}"! Agora vocês podem se ajudar: regar plantas, alimentar e dar água aos animais e cumprir encomendas juntos.`,
            alianca: await worldAliancaSerializar(atualizada, userId)
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao responder ao convite.' });
    }
});

app.post('/api/world/aliancas/sair', checkAuthenticated, worldTravaUsuario, async (req, res) => {
    try {
        const userId = req.session.user.id;
        const minha = await worldAliancaDoUsuario(userId);
        if (!minha) return res.status(400).json({ sucesso: false, mensagem: 'Você não faz parte de nenhuma aliança.' });
        const cargo = worldAliancaCargo(minha, userId);
        if ((minha.membros || []).length <= 1) {
            await WorldAlliance.deleteOne({ _id: minha._id });
            return res.json({ sucesso: true, mensagem: `Você saiu e a aliança "${minha.nome}" foi encerrada (era o único membro). O custo de criação não é devolvido.` });
        }
        if (cargo === 'dono') {
            // Transfere a liderança: oficial mais antigo, senão membro mais antigo.
            const outros = minha.membrosDetalhe.filter(d => String(d.userId) !== String(userId))
                .sort((a, b) => new Date(a.entrouEm) - new Date(b.entrouEm));
            const novoDono = outros.find(d => d.cargo === 'oficial') || outros[0];
            minha.membros = minha.membros.filter(m => String(m) !== String(userId));
            minha.membrosDetalhe = minha.membrosDetalhe.filter(d => String(d.userId) !== String(userId));
            for (const d of minha.membrosDetalhe) if (String(d.userId) === String(novoDono.userId)) d.cargo = 'dono';
            minha.liderId = novoDono.userId;
            minha.atualizadoEm = new Date();
            await minha.save();
            const nomeNovo = await User.findById(novoDono.userId).select('nome').lean();
            return res.json({ sucesso: true, mensagem: `Você saiu da aliança "${minha.nome}". A liderança passou para ${nomeNovo ? nomeNovo.nome : 'outro membro'}.` });
        }
        await WorldAlliance.updateOne({ _id: minha._id },
            { $pull: { membros: userId, membrosDetalhe: { userId } }, $set: { atualizadoEm: new Date() } });
        res.json({ sucesso: true, mensagem: `Você saiu da aliança "${minha.nome}".` });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao sair da aliança.' });
    }
});

app.post('/api/world/aliancas/expulsar', checkAuthenticated, async (req, res) => {
    try {
        const minha = await worldAliancaDoUsuario(req.session.user.id);
        if (!minha) return res.status(400).json({ sucesso: false, mensagem: 'Você não faz parte de nenhuma aliança.' });
        if (worldAliancaCargo(minha, req.session.user.id) !== 'dono') {
            return res.status(403).json({ sucesso: false, mensagem: 'Só o dono da aliança pode expulsar membros.' });
        }
        const alvoId = String(req.body.userId || '');
        if (!mongoose.Types.ObjectId.isValid(alvoId) || alvoId === String(req.session.user.id)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Membro inválido para expulsar.' });
        }
        if (!worldAliancaCargo(minha, alvoId)) return res.status(400).json({ sucesso: false, mensagem: 'Este jogador não é membro da sua aliança.' });
        const alvo = await User.findById(alvoId).select('nome').lean();
        await WorldAlliance.updateOne({ _id: minha._id },
            { $pull: { membros: alvoId, membrosDetalhe: { userId: alvoId } }, $set: { atualizadoEm: new Date() } });
        res.json({ sucesso: true, mensagem: `${alvo ? alvo.nome : 'O membro'} foi expulso da aliança.` });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao expulsar o membro.' });
    }
});

app.post('/api/world/aliancas/cargo', checkAuthenticated, async (req, res) => {
    try {
        const minha = await worldAliancaDoUsuario(req.session.user.id);
        if (!minha) return res.status(400).json({ sucesso: false, mensagem: 'Você não faz parte de nenhuma aliança.' });
        if (worldAliancaCargo(minha, req.session.user.id) !== 'dono') {
            return res.status(403).json({ sucesso: false, mensagem: 'Só o dono da aliança pode promover e rebaixar membros.' });
        }
        const alvoId = String(req.body.userId || '');
        const novoCargo = String(req.body.cargo || '');
        if (!['oficial', 'membro'].includes(novoCargo)) return res.status(400).json({ sucesso: false, mensagem: 'Cargo inválido (use oficial ou membro).' });
        const cargoAtual = worldAliancaCargo(minha, alvoId);
        if (!cargoAtual || cargoAtual === 'dono') return res.status(400).json({ sucesso: false, mensagem: 'Membro inválido para trocar de cargo.' });
        const alvo = await User.findById(alvoId).select('nome').lean();
        await WorldAlliance.updateOne(
            { _id: minha._id, 'membrosDetalhe.userId': alvoId },
            { $set: { 'membrosDetalhe.$.cargo': novoCargo, atualizadoEm: new Date() } });
        res.json({ sucesso: true, mensagem: novoCargo === 'oficial'
            ? `${alvo ? alvo.nome : 'O membro'} virou oficial e já pode convidar amigos.`
            : `${alvo ? alvo.nome : 'O membro'} voltou a ser membro.` });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao trocar o cargo.' });
    }
});

// Ajuda na cidade visitada (§61: aliado ou não): regar | alimentar | dar-agua.
// Custo do ajudante; ajudante nunca colhe/vende/move/remove nada.
app.post('/api/world/aliancas/ajudar', checkAuthenticated, worldTravaUsuario, async (req, res) => {
    try {
        const ajudanteId = req.session.user.id;
        const alvoId = String(req.body.alvoUserId || '');
        const tipo = String(req.body.tipo || '');
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const todos = req.body.todos === true;
        const moradorIdx = (req.body.moradorIdx !== undefined && req.body.moradorIdx !== null) ? parseInt(req.body.moradorIdx, 10) : null;
        if (!['regar', 'alimentar', 'dar-agua'].includes(tipo)) return res.status(400).json({ sucesso: false, mensagem: 'Tipo de ajuda inválido (use regar, alimentar ou dar-agua).' });
        if (!mongoose.Types.ObjectId.isValid(alvoId)) return res.status(400).json({ sucesso: false, mensagem: 'Jogador inválido.' });
        if (alvoId === String(ajudanteId)) return res.status(400).json({ sucesso: false, mensagem: 'Para cuidar da sua própria cidade, use os botões dela. A ajuda é para os outros jogadores!' });
        if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        // §61: qualquer visitante pode ajudar, aliado ou não. A aliança
        // comum (se houver) só decide pontos/missão mensal.
        const minha = await worldAliancaComum(ajudanteId, alvoId);
        const ajudasHoje = await worldAliancaAjudasHoje(ajudanteId);
        if (ajudasHoje >= WORLD_ALIANCA_AJUDAS_DIA) {
            return res.status(400).json({ sucesso: false, mensagem: `Você já fez ${WORLD_ALIANCA_AJUDAS_DIA} ajudas hoje (limite diário). Volte amanhã para ajudar de novo!` });
        }
        const meuMundo = await obterPerfilMundo(ajudanteId);
        if (meuMundo.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const mundoAlvo = await WorldProfile.findOne({ userId: alvoId });
        if (!mundoAlvo) return res.status(400).json({ sucesso: false, mensagem: 'Este jogador ainda não tem uma cidade.' });
        if (mundoAlvo.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'A cidade deste jogador está suspensa no SolidWorld.' });
        const alvoUser = await User.findById(alvoId).select('nome').lean();
        const nomeAlvo = alvoUser ? alvoUser.nome : 'este jogador';
        const celula = mundoAlvo.cells.find(c => c.x === x && c.y === y);
        if (!celula) return res.status(400).json({ sucesso: false, mensagem: 'Não há nada neste lote da cidade visitada.' });
        const agora = Date.now();
        let needs = [];
        let detalhe = '';
        let quantidade = 1;
        let aplicar = null;
        if (tipo === 'regar') {
            const plantio = worldCalcularPlantio(celula, agora);
            if (!plantio) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta não precisa de rega (só as plantas nascidas de semente são regadas).' });
            if (plantio.pronta) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta já está pronta para colher — não precisa mais de rega.' });
            if (plantio.regasFeitas >= plantio.regasNecessarias) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta já recebeu todas as regas. Falta só o tempo passar.' });
            if (plantio.regadaHoje) return res.status(400).json({ sucesso: false, mensagem: 'Esta planta já foi regada hoje. Volte amanhã para regar de novo.' });
            const invRega = serializarInventario(await obterInventarioMundo(ajudanteId));
            if ((invRega.recursos.agua || 0) < 1) {
                return res.status(400).json({ sucesso: false, mensagem: `Você não tem água no SEU inventário para regar a planta de ${nomeAlvo}. A ajuda usa a sua água — colha de um rio/lago ou volte amanhã para o bônus diário.` });
            }
            needs = [{ inventario: 'recursos', chave: 'agua', quantidade: 1 }];
            const nomePlanta = (WORLD_ITEMS[celula.itemId] || {}).nome || celula.itemId;
            detalhe = `Regou ${nomePlanta} na cidade de ${nomeAlvo}`;
            aplicar = () => { celula.regasFeitas = (celula.regasFeitas || 0) + 1; celula.ultimaRega = new Date(); };
        } else {
            let alvos = [];
            const casaItem = WORLD_ITEMS[celula.itemId];
            if (casaItem && casaItem.casaAnimal) {
                const moradores = celula.moradores || [];
                if (!moradores.length) return res.status(400).json({ sucesso: false, mensagem: 'Esta casa ainda não tem moradores.' });
                if (todos) alvos = moradores.map((m, idx) => ({ estado: m, nome: worldNomeAnimalSexo(m.especie, m.sexo), especie: m.especie, idx }));
                else {
                    if (!Number.isInteger(moradorIdx) || moradorIdx < 0 || moradorIdx >= moradores.length) return res.status(400).json({ sucesso: false, mensagem: 'Animal não encontrado nesta casa.' });
                    const m = moradores[moradorIdx];
                    alvos = [{ estado: m, nome: worldNomeAnimalSexo(m.especie, m.sexo), especie: m.especie, idx: moradorIdx }];
                }
            } else if (WORLD_ANIMAIS[celula.itemId]) {
                if (todos || moradorIdx !== null) return res.status(400).json({ sucesso: false, mensagem: 'Este animal mora solto no mapa — cuide de um de cada vez, sem "todos".' });
                alvos = [{ estado: celula, nome: worldNomeAnimalSexo(celula.itemId, celula.sexo), especie: celula.itemId, idx: null }];
            } else {
                return res.status(400).json({ sucesso: false, mensagem: 'Este lote não tem animal para ajudar.' });
            }
            const campo = tipo === 'alimentar' ? 'alimentadoEm' : 'aguaEm';
            let pendentes = [];
            for (const a of alvos) {
                const est = worldEstadoAnimal(a.estado, agora);
                const ja = tipo === 'alimentar' ? est.alimentado : est.comAgua;
                if (!ja) pendentes.push(a);
            }
            if (!pendentes.length) {
                return res.status(400).json({ sucesso: false, mensagem: tipo === 'alimentar'
                    ? 'Estes animais já foram alimentados neste ciclo.'
                    : 'Estes animais já receberam água neste ciclo.' });
            }
            // Custo de quem ajuda (parcial permitido, como §51).
            const inv = await obterInventarioMundo(ajudanteId);
            let semInsumo = 0;
            if (tipo === 'alimentar') {
                const estoque = { ...(inv.produtos && inv.produtos.toObject ? inv.produtos.toObject() : inv.produtos || {}) };
                const porChave = {};
                const faltas = [];
                for (const a of pendentes) {
                    const cfg = WORLD_ALIMENTACAO_ANIMAIS[a.especie];
                    if (!cfg) return res.status(400).json({ sucesso: false, mensagem: `Não há comida definida para ${a.nome}.` });
                    let restante = cfg.comida.quantidade;
                    for (const chave of [cfg.legado, cfg.comida.chave]) {
                        if (!chave || restante <= 0) continue;
                        const usar = Math.min(restante, estoque[chave] || 0);
                        if (usar > 0) { estoque[chave] -= usar; restante -= usar; porChave[chave] = (porChave[chave] || 0) + usar; }
                    }
                    if (restante > 0) faltas.push({ animal: a, cfg, restante });
                }
                if (faltas.length && todos && faltas.length < pendentes.length) {
                    const sem = new Set(faltas.map(f => f.animal));
                    semInsumo = faltas.length;
                    pendentes = pendentes.filter(a => !sem.has(a));
                    // Recalcula o débito só de quem será alimentado.
                    const estoque2 = { ...(inv.produtos && inv.produtos.toObject ? inv.produtos.toObject() : inv.produtos || {}) };
                    for (const k of Object.keys(porChave)) delete porChave[k];
                    for (const a of pendentes) {
                        const cfg = WORLD_ALIMENTACAO_ANIMAIS[a.especie];
                        let restante = cfg.comida.quantidade;
                        for (const chave of [cfg.legado, cfg.comida.chave]) {
                            if (!chave || restante <= 0) continue;
                            const usar = Math.min(restante, estoque2[chave] || 0);
                            if (usar > 0) { estoque2[chave] -= usar; restante -= usar; porChave[chave] = (porChave[chave] || 0) + usar; }
                        }
                    }
                } else if (faltas.length) {
                    const f = faltas[0];
                    const nomeComida = WORLD_ALIMENTO_NOMES[f.cfg.comida.chave] || f.cfg.comida.chave;
                    return res.status(400).json({ sucesso: false, mensagem: `Falta ${nomeComida} no SEU inventário para alimentar o animal de ${nomeAlvo} — ${worldDicaAlimento(f.cfg.comida.chave)}. (a ajuda usa a sua ração)` });
                }
                for (const [chave, qtd] of Object.entries(porChave)) needs.push({ inventario: 'produtos', chave, quantidade: qtd });
            } else {
                const tem = (inv.recursos && inv.recursos.agua) || 0;
                if (todos && tem >= 1 && tem < pendentes.length) {
                    semInsumo = pendentes.length - tem;
                    pendentes = pendentes.slice(0, tem);
                }
                if (tem < pendentes.length) {
                    return res.status(400).json({ sucesso: false, mensagem: `Falta água no SEU inventário (você tem ${tem}, precisa de ${pendentes.length}). A ajuda usa a sua água.` });
                }
                needs = [{ inventario: 'recursos', chave: 'agua', quantidade: pendentes.length }];
            }
            quantidade = pendentes.length;
            const nomes = [...new Set(pendentes.map(a => a.nome))].join(', ');
            detalhe = tipo === 'alimentar'
                ? `Alimentou ${nomes} (${quantidade}) na cidade de ${nomeAlvo}`
                : `Deu água para ${nomes} (${quantidade}) na cidade de ${nomeAlvo}`;
            if (semInsumo > 0) detalhe += ` — ${semInsumo} ficou(aram) sem ${tipo === 'alimentar' ? 'ração' : 'água'} sua`;
            aplicar = () => { const d = new Date(); for (const a of pendentes) a.estado[campo] = d; };
        }
        const debitou = await inventarioDebitarCondicional(ajudanteId, needs);
        if (!debitou) return res.status(400).json({ sucesso: false, mensagem: 'Insumos insuficientes no seu inventário para ajudar.' });
        try {
            aplicar();
            mundoAlvo.updatedAt = new Date();
            await mundoAlvo.save();
        } catch (eSalvar) {
            await inventarioCreditar(ajudanteId, needs);
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao ajudar. Seus insumos foram devolvidos.' });
        }
        const pontos = quantidade;
        await worldAliancaRegistrarAjuda(minha, ajudanteId, alvoId, tipo, detalhe, quantidade, pontos);
        const invApos = serializarInventario(await obterInventarioMundo(ajudanteId));
        res.json({
            sucesso: true,
            mensagem: `${detalhe}. +${pontos} ponto(s) de ajuda! (custo saiu do seu inventário)`,
            pontos, entreAliados: !!minha, ajudasHoje: ajudasHoje + 1,
            ajudasRestantesHoje: Math.max(0, WORLD_ALIANCA_AJUDAS_DIA - ajudasHoje - 1),
            inventario: invApos, consumidos: needs
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao ajudar este jogador.' });
    }
});

// Ajudar encomenda aceita de outro jogador (§61) com itens do PRÓPRIO inventário
// (parcial ou total). Completou: pagamento integral ao DONO via
// pool/tesouraria (§56); ajudante ganha pontos, nenhum SC criado.
app.post('/api/world/aliancas/ajudar-encomenda', checkAuthenticated, worldTravaUsuario, async (req, res) => {
    try {
        const ajudanteId = req.session.user.id;
        const encomendaId = String(req.body.encomendaId || '');
        const quantidade = parseInt(req.body.quantidade, 10);
        if (!mongoose.Types.ObjectId.isValid(encomendaId)) return res.status(400).json({ sucesso: false, mensagem: 'Encomenda inválida.' });
        if (!Number.isInteger(quantidade) || quantidade <= 0) return res.status(400).json({ sucesso: false, mensagem: 'Quantidade inválida.' });
        await worldEncomendasExpirar(new Date());
        const ordem = await WorldEncomenda.findById(encomendaId).lean();
        if (!ordem || ordem.status !== 'aceita') return res.status(400).json({ sucesso: false, mensagem: 'Esta encomenda não está aceita no momento.' });
        if (String(ordem.jogadorId) === String(ajudanteId)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Esta encomenda é sua — entregue na aba Encomendas. A ajuda é para as encomendas dos outros jogadores!' });
        }
        // §61: qualquer visitante pode ajudar na encomenda, aliado ou não.
        const minha = await worldAliancaComum(ajudanteId, ordem.jogadorId);
        const ajudasHoje = await worldAliancaAjudasHoje(ajudanteId);
        if (ajudasHoje >= WORLD_ALIANCA_AJUDAS_DIA) {
            return res.status(400).json({ sucesso: false, mensagem: `Você já fez ${WORLD_ALIANCA_AJUDAS_DIA} ajudas hoje (limite diário). Volte amanhã para ajudar de novo!` });
        }
        const meuMundo = await obterPerfilMundo(ajudanteId);
        if (meuMundo.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const restante = ordem.quantidade - (ordem.entregueQuantidade || 0);
        if (restante <= 0) return res.status(400).json({ sucesso: false, mensagem: 'Esta encomenda já está completa — falta só o dono entregar e receber.' });
        if (quantidade > restante) {
            return res.status(400).json({ sucesso: false, mensagem: `Faltam só ${restante}x ${worldNomeProdutoServidor(ordem.produto)} nesta encomenda. Ajude com até ${restante}.` });
        }
        const chaveInv = ordem.categoria === 'recurso' ? 'recursos' : 'produtos';
        const debitou = await inventarioDebitarCondicional(ajudanteId,
            [{ inventario: chaveInv, chave: ordem.produto, quantidade }]);
        if (!debitou) {
            const inv = serializarInventario(await obterInventarioMundo(ajudanteId));
            const tem = (inv[chaveInv] && inv[chaveInv][ordem.produto]) || 0;
            return res.status(400).json({ sucesso: false, mensagem: `Você tem ${tem}x ${worldNomeProdutoServidor(ordem.produto)} no inventário — não dá para ajudar com ${quantidade}.` });
        }
        // Registra a contribuição atomicamente (nunca passa do total).
        const agora = new Date();
        const atualizada = await WorldEncomenda.findOneAndUpdate(
            {
                _id: ordem._id, status: 'aceita', prazoEntregaEm: { $gte: agora },
                $expr: { $lte: [{ $add: [{ $ifNull: ['$entregueQuantidade', 0] }, quantidade] }, '$quantidade'] }
            },
            {
                $inc: { entregueQuantidade: quantidade },
                $push: { contribuicoes: { userId: ajudanteId, quantidade, criadoEm: agora } }
            },
            { new: true }).lean();
        if (!atualizada) {
            await inventarioCreditar(ajudanteId, [{ inventario: chaveInv, chave: ordem.produto, quantidade }]);
            return res.status(400).json({ sucesso: false, mensagem: 'A encomenda mudou enquanto você ajudava (completou ou venceu o prazo). Seus itens foram devolvidos.' });
        }
        const dono = await User.findById(ordem.jogadorId).select('nome').lean();
        const nomeDono = dono ? dono.nome : 'este jogador';
        const npc = worldNpcEncomenda(ordem.npcId) || {};
        const completa = atualizada.entregueQuantidade >= atualizada.quantidade;
        let pagamento = null;
        if (completa) {
            // Completa: trava e paga o DONO (pool + tesouraria, §56).
            const travada = await WorldEncomenda.findOneAndUpdate(
                { _id: ordem._id, status: 'aceita' },
                { $set: { status: 'processando', processandoEm: new Date() } }, { new: true }).lean();
            if (travada) {
                let poolConsumida = false;
                try {
                    const cfg = await worldEncomendaConfig();
                    const consumiu = await WorldEncomendaConfig.findOneAndUpdate(
                        { _id: cfg._id, $expr: { $lte: [{ $add: ['$poolPagoSC', ordem.totalSC] }, '$poolTotalSC'] } },
                        { $inc: { poolPagoSC: ordem.totalSC }, $set: { updatedAt: new Date() } }, { new: true });
                    if (!consumiu) throw new Error('pool');
                    poolConsumida = true;
                    const pagto = await distribuirRecompensaMundo(ordem.jogadorId, ordem.totalSC,
                        `Encomenda SolidWorld — ${npc.nome || ordem.npcId} (${npc.negocio || ''}): ${ordem.quantidade}x ${worldNomeProdutoServidor(ordem.produto)} (com ajuda de outro jogador)`);
                    if (!pagto.ok) throw new Error(pagto.erro);
                    await WorldEncomenda.updateOne({ _id: ordem._id, status: 'processando' },
                        { $set: { status: 'entregue', entregueEm: new Date(), processandoEm: null, pagamentoSC: ordem.totalSC } });
                    pagamento = { pago: true, valorSC: pagto.semTransferencia ? 0 : ordem.totalSC };
                } catch (ePagto) {
                    if (poolConsumida) {
                        await WorldEncomendaConfig.updateOne({ chave: 'ceo' }, { $inc: { poolPagoSC: -ordem.totalSC } });
                    }
                    await WorldEncomenda.updateOne({ _id: ordem._id, status: 'processando' },
                        { $set: { status: 'aceita', processandoEm: null } });
                    pagamento = { pago: false, motivo: ePagto.message === 'pool'
                        ? 'a pool dos comerciantes não cobre o pagamento agora'
                        : ePagto.message };
                }
            }
        }
        const detalhe = `Entregou ${quantidade}x ${worldNomeProdutoServidor(ordem.produto)} na encomenda de ${nomeDono} (${npc.nome || ''} — ${npc.negocio || ''})`;
        await worldAliancaRegistrarAjuda(minha, ajudanteId, ordem.jogadorId, 'encomenda', detalhe, quantidade, quantidade);
        const invApos = serializarInventario(await obterInventarioMundo(ajudanteId));
        let mensagem = `${detalhe}. +${quantidade} ponto(s) de ajuda!`;
        if (completa && pagamento && pagamento.pago) mensagem += ` Encomenda completa: ${nomeDono} recebeu ${ordem.totalSC} SC da tesouraria.`;
        else if (completa) mensagem += ` Encomenda completa! O pagamento a ${nomeDono} ficou pendente (${pagamento ? pagamento.motivo : 'processando'}) — ele entrega na aba Encomendas para receber.`;
        else mensagem += ` Faltam ${atualizada.quantidade - atualizada.entregueQuantidade}x para completar.`;
        res.json({
            sucesso: true, mensagem, completa,
            entregueQuantidade: atualizada.entregueQuantidade,
            restante: Math.max(0, atualizada.quantidade - atualizada.entregueQuantidade),
            pagamento, pontos: quantidade, entreAliados: !!minha,
            ajudasHoje: ajudasHoje + 1,
            ajudasRestantesHoje: Math.max(0, WORLD_ALIANCA_AJUDAS_DIA - ajudasHoje - 1),
            inventario: invApos
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao ajudar nesta encomenda.' });
    }
});

// --- Painel do CEO: missões mensais de alianças (§60) -------------------
function worldAliancaMissaoValidar(body, parcial) {
    const updates = {};
    if (!parcial || body.titulo !== undefined) {
        const titulo = String(body.titulo || '').trim();
        if (titulo.length < 3 || titulo.length > 80) return { erro: 'Título inválido: use de 3 a 80 caracteres.' };
        updates.titulo = titulo;
    }
    if (body.descricao !== undefined) updates.descricao = String(body.descricao || '').trim().slice(0, 300);
    if (!parcial || body.objetivoTipo !== undefined) {
        if (!WORLD_ALIANCA_OBJETIVOS[body.objetivoTipo]) return { erro: 'Objetivo inválido (use encomendas, colheitas ou ajudas).' };
        updates.objetivoTipo = body.objetivoTipo;
    }
    if (!parcial || body.meta !== undefined) {
        const meta = parseInt(body.meta, 10);
        if (!Number.isInteger(meta) || meta < 1) return { erro: 'Meta inválida: informe um número inteiro de 1 ou mais.' };
        updates.meta = meta;
    }
    if (!parcial || body.recompensaSC !== undefined) {
        const recompensaSC = parseInt(body.recompensaSC, 10);
        if (!Number.isInteger(recompensaSC) || recompensaSC < 1) return { erro: 'Recompensa inválida: informe um valor inteiro de 1 SC ou mais.' };
        updates.recompensaSC = recompensaSC;
    }
    if (!parcial || body.inicioEm !== undefined) {
        const inicioEm = new Date(body.inicioEm);
        if (isNaN(inicioEm.getTime())) return { erro: 'Data de início inválida.' };
        updates.inicioEm = inicioEm;
    }
    if (!parcial || body.fimEm !== undefined) {
        const fimEm = new Date(body.fimEm);
        if (isNaN(fimEm.getTime())) return { erro: 'Data de fim inválida.' };
        updates.fimEm = fimEm;
    }
    if (body.ativa !== undefined) updates.ativa = body.ativa === true || body.ativa === 'true';
    return { updates };
}

app.get('/api/admin/world/aliancas/missoes', isAdmin, async (req, res) => {
    try {
        await worldAliancaEncerrarVencidas();
        const [missoes, aliancas] = await Promise.all([
            WorldAllianceMission.find({}).sort({ criadoEm: -1 }).lean(),
            WorldAlliance.find({}).sort({ criadoEm: 1 }).lean()
        ]);
        const lista = [];
        for (const m of missoes) {
            const ranking = m.status === 'ativa'
                ? await worldAliancaRankingMissao(m)
                : (m.rankingFinal || []).map((r, i) => ({ posicao: i + 1, aliancaId: String(r.aliancaId), nome: r.nome, logoId: r.logoId, progresso: r.progresso, membros: r.membros }));
            lista.push(worldAliancaMissaoSerializar(m, ranking, null));
        }
        const admin = await User.findOne({ email: ADMIN_EMAIL }).select('saldo').lean();
        res.json({
            sucesso: true, missoes: lista,
            aliancas: aliancas.map(worldAliancaResumo),
            objetivos: WORLD_ALIANCA_OBJETIVOS,
            saldoCeoSC: admin ? admin.saldo : 0,
            regras: { custoCriarSC: WORLD_ALIANCA_CUSTO_SC, limiteMembros: WORLD_ALIANCA_LIMITE_MEMBROS, ajudasPorDia: WORLD_ALIANCA_AJUDAS_DIA }
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as missões de alianças.' });
    }
});

app.post('/api/admin/world/aliancas/missoes', isAdmin, async (req, res) => {
    try {
        const { updates, erro } = worldAliancaMissaoValidar(req.body, false);
        if (erro) return res.status(400).json({ sucesso: false, mensagem: erro });
        if (updates.fimEm <= updates.inicioEm) return res.status(400).json({ sucesso: false, mensagem: 'O fim do período precisa ser depois do início.' });
        const missao = await new WorldAllianceMission({ ...updates, status: 'ativa' }).save();
        res.json({
            sucesso: true,
            mensagem: `Missão mensal "${missao.titulo}" criada: ${WORLD_ALIANCA_OBJETIVOS[missao.objetivoTipo]}, meta ${missao.meta}, recompensa de ${missao.recompensaSC} SC para a aliança vencedora (sai da sua tesouraria ao encerrar).`,
            missao: worldAliancaMissaoSerializar(missao, await worldAliancaRankingMissao(missao), null)
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao criar a missão de alianças.' });
    }
});

app.post('/api/admin/world/aliancas/missoes/:id/editar', isAdmin, async (req, res) => {
    try {
        const missao = await WorldAllianceMission.findById(req.params.id);
        if (!missao) return res.status(404).json({ sucesso: false, mensagem: 'Missão de aliança não encontrada.' });
        const { updates, erro } = worldAliancaMissaoValidar(req.body, true);
        if (erro) return res.status(400).json({ sucesso: false, mensagem: erro });
        if (missao.status !== 'ativa') {
            // Encerrada/paga: só título/descrição — nunca repaga nem muda o prêmio.
            const proibidos = ['objetivoTipo', 'meta', 'recompensaSC', 'inicioEm', 'fimEm'].filter(k => updates[k] !== undefined);
            if (proibidos.length) {
                return res.status(400).json({ sucesso: false, mensagem: 'Missão já encerrada/paga: objetivo, meta, período e recompensa não podem mudar (e editar nunca paga de novo). Só título e descrição.' });
            }
        }
        const inicio = updates.inicioEm || missao.inicioEm;
        const fim = updates.fimEm || missao.fimEm;
        if (new Date(fim) <= new Date(inicio)) return res.status(400).json({ sucesso: false, mensagem: 'O fim do período precisa ser depois do início.' });
        Object.assign(missao, updates, { atualizadoEm: new Date() });
        await missao.save();
        res.json({ sucesso: true, mensagem: `Missão "${missao.titulo}" atualizada.`, missao: worldAliancaMissaoSerializar(missao, missao.status === 'ativa' ? await worldAliancaRankingMissao(missao) : null, null) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao editar a missão de alianças.' });
    }
});

app.post('/api/admin/world/aliancas/missoes/:id/encerrar',
    isAdmin, worldTravaFila(req => 'missao-alianca:' + String(req.params.id)), async (req, res) => {
    try {
        const resultado = await worldAliancaEncerrarMissao(req.params.id);
        if (!resultado.ok) return res.status(400).json({ sucesso: false, mensagem: resultado.erro });
        res.json({
            sucesso: true, jaPaga: !!resultado.jaPaga, semVencedora: !!resultado.semVencedora,
            mensagem: resultado.mensagem,
            missao: resultado.missao ? worldAliancaMissaoSerializar(resultado.missao, null, null) : null
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao encerrar a missão de alianças.' });
    }
});

// §47: estado vivo dos anúncios de filhote/ovo para a lista do mercado
// (alimentado/água do filhote na casa do vendedor agora). Uma consulta
// por vendedor distinto; anúncio cujo animal sumiu (não deveria) volta
// sem estado vivo e a compra recusa com motivo.
async function worldEstadoVivoAnuncios(ofertas, agoraMs) {
    const vendedores = [...new Set(ofertas
        .filter(o => o.categoria === 'filhote' || o.categoria === 'ovo_fecundado')
        .map(o => String(o.vendedorId && o.vendedorId._id ? o.vendedorId._id : o.vendedorId)))];
    const estadoPorAnuncio = {};
    if (!vendedores.length) return estadoPorAnuncio;
    const perfis = await WorldProfile.find({ userId: { $in: vendedores } }).lean();
    const perfilPorVendedor = {};
    for (const perfil of perfis) perfilPorVendedor[String(perfil.userId)] = perfil;
    for (const o of ofertas) {
        if (o.categoria !== 'filhote' && o.categoria !== 'ovo_fecundado') continue;
        const vendedorId = String(o.vendedorId && o.vendedorId._id ? o.vendedorId._id : o.vendedorId);
        const perfil = perfilPorVendedor[vendedorId];
        if (!perfil) continue;
        if (o.categoria === 'filhote' && o.filhote) {
            const loc = worldLocalizarMorador(perfil, o.filhote.moradorId);
            if (loc) {
                const est = worldEstadoAnimal(loc.morador, agoraMs);
                estadoPorAnuncio[String(o._id)] = {
                    alimentado: est.alimentado, comAgua: est.comAgua,
                    casaAtual: { x: loc.celula.x, y: loc.celula.y, itemId: loc.celula.itemId }
                };
            }
        }
    }
    return estadoPorAnuncio;
}
// Serializa um anúncio de filhote/ovo para a lista do mercado (null para
// produto/recurso, que mantém o formato de sempre).
function worldSerializarAnuncioFilhoteOvo(o, agoraMs, estadoVivo) {
    if (o.categoria === 'filhote' && o.filhote) {
        const info = worldPrecoSugeridoFilhote(o.filhote.especie);
        const adultoEm = o.filhote.adultoEm ? new Date(o.filhote.adultoEm).getTime() : null;
        return {
            grupo: 'filhotes', especie: o.filhote.especie, especieNome: info.especieNome,
            nomeFilhote: info.nomeFilhote, nomeFemea: info.nomeFemea, nomeMacho: info.nomeMacho,
            sexo: o.filhote.sexo || null,
            compradoEm: o.filhote.compradoEm ? new Date(o.filhote.compradoEm).getTime() : null,
            adultoEm, restanteMs: adultoEm !== null ? Math.max(0, adultoEm - agoraMs) : null,
            casaNome: info.casaNome, precoAdultoSC: info.precoAdultoSC,
            alimentado: estadoVivo ? !!estadoVivo.alimentado : null,
            comAgua: estadoVivo ? !!estadoVivo.comAgua : null
        };
    }
    if (o.categoria === 'ovo_fecundado' && o.ovo) {
        const info = worldPrecoSugeridoOvoFecundado(o.ovo.especie);
        const prontoEm = o.ovo.prontoEm ? new Date(o.ovo.prontoEm).getTime() : null;
        return {
            grupo: 'ovos_fecundados', especie: o.ovo.especie, especieNome: info.especieNome,
            nomeFilhote: info.nomeFilhote, nomeFemea: info.nomeFemea, nomeMacho: info.nomeMacho,
            iniciadoEm: o.ovo.iniciadoEm ? new Date(o.ovo.iniciadoEm).getTime() : null,
            prontoEm, restanteMs: prontoEm !== null ? Math.max(0, prontoEm - agoraMs) : null,
            casaNome: info.casaNome, precoAdultoSC: info.precoAdultoSC
        };
    }
    return null;
}
// Casa de destino do comprador de filhote/ovo (mesma regra de comprar
// animal: casa da espécie + nível; filhote exige vaga livre, ovo só a
// casa para chocar). x/y opcionais escolhem a casa; sem eles, a
// primeira casa da espécie com vaga (ovo: com vaga se houver, senão a
// primeira — sem vaga no nascimento, o filhote aguarda vaga).
function worldCasaDestinoComprador(world, especie, precisaVaga, xPedido, yPedido, nomeItem) {
    const tipoCasa = WORLD_ANIMAIS[especie];
    const casaDef = WORLD_CASAS_ANIMAIS[tipoCasa] || {};
    const animal = WORLD_ITEMS[especie] || {};
    if (world.level < (animal.nivelMin || 1)) {
        return { erro: { codigo: 'nivel_insuficiente', mensagem: `${nomeItem} requer nível ${animal.nivelMin} (nível da espécie ${animal.nome || especie}). Você está no nível ${world.level}. Nada foi debitado.` } };
    }
    const casas = (world.cells || [])
        .map(celula => ({ celula, item: WORLD_ITEMS[celula.itemId] || {} }))
        .filter(({ item }) => item.casaAnimal === tipoCasa);
    if (!casas.length) {
        return { erro: { codigo: 'sem_casa', mensagem: `Você precisa de um ${casaDef.nome || tipoCasa} para ${precisaVaga ? `receber este ${nomeItem.toLowerCase()}` : `chocar este ${nomeItem.toLowerCase()}`} — construa um ${casaDef.nome || tipoCasa} primeiro. Nada foi debitado.` } };
    }
    let escolhida = null;
    if (Number.isInteger(xPedido) && Number.isInteger(yPedido)) {
        escolhida = casas.find(({ celula }) => celula.x === xPedido && celula.y === yPedido) || null;
        if (!escolhida) {
            return { erro: { codigo: 'casa_errada', mensagem: `Este lote não é um ${casaDef.nome || tipoCasa} — toque num ${casaDef.nome || tipoCasa} ${precisaVaga ? 'com vaga livre ' : ''}para receber. Nada foi debitado.` } };
        }
    } else {
        escolhida = casas.find(({ celula, item }) => (celula.moradores || []).length < (item.capacidade || 0))
            || (precisaVaga ? null : casas[0]);
    }
    if (!escolhida || (precisaVaga && (escolhida.celula.moradores || []).length >= (escolhida.item.capacidade || 0))) {
        const cheia = escolhida || casas[0];
        const total = (cheia.celula.moradores || []).length;
        const capacidade = cheia.item.capacidade || 0;
        return { erro: { codigo: 'casa_cheia', mensagem: `Seu ${casaDef.nome || tipoCasa} está cheio (${total}/${capacidade}) — libere uma vaga ou construa outro ${casaDef.nome || tipoCasa} para receber este ${nomeItem.toLowerCase()}. Nada foi debitado.` } };
    }
    return escolhida;
}

// Resumo por item negociável para a lista do mercado: preço sugerido por
// raridade + último preço negociado + menor oferta ativa + variação %.
// Trades são a fonte (WorldMarketTrade); sem negociação, campos null/0 —
// estado vazio honesto, nada inventado.
async function worldResumoMercadoItens() {
    const agoraMs = Date.now();
    const [trades, menoresOfertas] = await Promise.all([
        WorldMarketTrade.find({}).sort({ criadoEm: 1 }).lean(),
        WorldListing.aggregate([
            { $match: { status: 'ativo' } },
            { $group: { _id: '$produto', menorOfertaAtiva: { $min: '$precoUnitarioSC' }, ofertasAtivas: { $sum: 1 } } }
        ])
    ]);
    const porProduto = {};
    for (const t of trades) (porProduto[t.produto] = porProduto[t.produto] || []).push(t);
    const ofertaPorProduto = {};
    for (const o of menoresOfertas) ofertaPorProduto[o._id] = o;
    return [...WORLD_PRODUTO_KEYS, ...WORLD_RECURSO_KEYS, ...worldChavesFilhotesMercado(), ...worldChavesOvosMercado()].map(chave => {
        const info = worldPrecoSugerido(chave);
        const ts = porProduto[chave] || [];
        const variacao = worldVariacaoPct(ts, agoraMs);
        const oferta = ofertaPorProduto[chave];
        return {
            ...info,
            ultimoPreco: variacao.ultimoPreco,
            variacao24hPct: variacao.variacao24hPct,
            variacaoTotalPct: variacao.variacaoTotalPct,
            negociacoes: ts.length,
            volumeUnidades: ts.reduce((soma, t) => soma + t.quantidade, 0),
            volumeSC: ts.reduce((soma, t) => soma + t.totalSC, 0),
            ultimaNegociacaoEm: ts.length ? ts[ts.length - 1].criadoEm : null,
            menorOfertaAtiva: oferta ? oferta.menorOfertaAtiva : null,
            ofertasAtivas: oferta ? oferta.ofertasAtivas : 0
        };
    });
}

app.get('/api/world/mercado', checkAuthenticated, async (req, res) => {
    try {
        // §47: anúncio de filhote que virou adulto / ovo que chocou
        // expira antes da lista — nunca aparece oferta vencida.
        await worldExpirarAnunciosVencidos(Date.now());
        const ativas = await WorldListing.find({ status: 'ativo' }).sort({ criadoEm: -1 }).limit(100).populate('vendedorId', 'nome').lean();
        const estadoVivo = await worldEstadoVivoAnuncios(ativas, Date.now());
        const historico = await WorldListing.aggregate([
            { $match: { status: 'vendido' } },
            { $sort: { vendidoEm: -1 } },
            { $group: { _id: '$produto', ultimoPreco: { $first: '$precoUnitarioSC' }, precoMedio: { $avg: '$precoUnitarioSC' }, vendas: { $sum: 1 }, volumeSC: { $sum: { $multiply: ['$precoUnitarioSC', '$quantidade'] } } } }
        ]);
        const itens = await worldResumoMercadoItens();
        const itemPorProduto = {};
        for (const item of itens) itemPorProduto[item.produto] = item;
        res.json({ sucesso: true,
            ofertas: ativas.map(o => {
                const info = itemPorProduto[o.produto] || worldPrecoSugerido(o.produto) || {};
                return { id: o._id, produto: o.produto, categoria: o.categoria, quantidade: o.quantidade, precoUnitarioSC: o.precoUnitarioSC, precoTotalSC: o.precoUnitarioSC * o.quantidade, vendedor: o.vendedorId ? o.vendedorId.nome : 'Vendedor', vendedorId: o.vendedorId ? o.vendedorId._id : null, criadoEm: o.criadoEm,
                    meuAnuncio: !!o.vendedorId && String(o.vendedorId._id) === String(req.session.user.id),
                    raridade: info.raridade || null, precoSugeridoSC: info.precoSugeridoSC !== undefined ? info.precoSugeridoSC : null,
                    ultimoPreco: info.ultimoPreco !== undefined ? info.ultimoPreco : null,
                    menorOfertaAtiva: info.menorOfertaAtiva !== undefined ? info.menorOfertaAtiva : null,
                    editadoEm: o.editadoEm || null, historicoEdicoes: o.historicoEdicoes || [],
                    // §47: detalhe do filhote/ovo (espécie, sexo, tempo
                    // restante, casa necessária) — null p/ produto/recurso.
                    filhoteOvo: worldSerializarAnuncioFilhoteOvo(o, Date.now(), estadoVivo[String(o._id)]) };
            }),
            historicoPrecos: historico.map(h => ({ produto: h._id, ultimoPreco: h.ultimoPreco, precoMedio: Math.round(h.precoMedio * 100) / 100, vendas: h.vendas, volumeSC: h.volumeSC })),
            itens,
            multiplicadoresRaridade: WORLD_RARITY_PRICE_MULTIPLIER
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o mercado.' });
    }
});

// Histórico real de negociações + velas OHLC de um item.
// ?periodo=auto|dia|hora|negociacao (padrão auto) e ?limite= (negociações
// recentes, padrão 50, máx. 200). Item sem negociação: velas e
// negociações vazias e resumo com null — a UI mostra a mensagem de vazio.
app.get('/api/world/mercado/historico/:produto', checkAuthenticated, async (req, res) => {
    try {
        const produto = String(req.params.produto || '');
        const info = worldPrecoSugerido(produto);
        if (!info) return res.status(400).json({ sucesso: false, mensagem: 'Produto inválido.' });
        const periodoPedido = ['auto', 'dia', 'hora', 'negociacao'].includes(String(req.query.periodo || 'auto')) ? String(req.query.periodo || 'auto') : 'auto';
        const limite = Math.min(200, Math.max(1, parseInt(req.query.limite, 10) || 50));
        const trades = await WorldMarketTrade.find({ produto }).sort({ criadoEm: 1 }).limit(5000)
            .populate('compradorId', 'nome').populate('vendedorId', 'nome').lean();
        const { periodo, velas } = worldVelas(trades, periodoPedido);
        const variacao = worldVariacaoPct(trades, Date.now());
        const menorOferta = await WorldListing.find({ produto, status: 'ativo' }).sort({ precoUnitarioSC: 1 }).limit(1).lean();
        res.json({ sucesso: true, produto, nome: info.nome, categoria: info.categoria,
            grupo: info.grupo || null, especie: info.especie || null,
            especieNome: info.especieNome || null, nomeFilhote: info.nomeFilhote || null,
            casaNome: info.casaNome || null, precoAdultoSC: (info.precoAdultoSC !== undefined ? info.precoAdultoSC : null),
            raridade: info.raridade, raridadeNome: info.raridadeNome,
            precoCidadeSC: info.precoCidadeSC, precoBaseSC: info.precoBaseSC, fontePrecoBase: info.fontePrecoBase,
            multiplicadorRaridade: info.multiplicadorRaridade, precoSugeridoSC: info.precoSugeridoSC,
            periodo, velas,
            negociacoesRecentes: trades.slice(-limite).reverse().map(t => ({
                id: t._id, precoUnitarioSC: t.precoUnitarioSC, quantidade: t.quantidade, totalSC: t.totalSC,
                comprador: t.compradorId ? t.compradorId.nome : 'Comprador',
                vendedor: t.vendedorId ? t.vendedorId.nome : 'Vendedor',
                criadoEm: t.criadoEm,
                filhote: t.filhote || null
            })),
            resumo: {
                ultimoPreco: variacao.ultimoPreco, primeiroPreco: variacao.primeiroPreco,
                variacao24hPct: variacao.variacao24hPct, variacaoTotalPct: variacao.variacaoTotalPct,
                negociacoes: trades.length,
                volumeUnidades: trades.reduce((soma, t) => soma + t.quantidade, 0),
                volumeSC: trades.reduce((soma, t) => soma + t.totalSC, 0),
                menorOfertaAtiva: menorOferta.length ? menorOferta[0].precoUnitarioSC : null,
                ultimaNegociacaoEm: trades.length ? trades[trades.length - 1].criadoEm : null
            }
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o histórico do item.' });
    }
});

app.post('/api/world/mercado/anunciar', checkAuthenticated, async (req, res) => {
    try {
        const produto = String(req.body.produto || '');
        const quantidade = parseInt(req.body.quantidade, 10);
        const precoUnitarioSC = parseInt(req.body.precoUnitarioSC, 10);
        const ehProduto = WORLD_PRODUTO_KEYS.includes(produto);
        const ehRecurso = WORLD_RECURSO_KEYS.includes(produto);
        if (!ehProduto && !ehRecurso) {
            // §47: filhote/ovo fecundado se anuncia no balão da casa.
            if (worldEspecieDoFilhote(produto) || worldEspecieDoOvoFecundado(produto)) {
                return res.status(400).json({ sucesso: false, mensagem: 'Filhote e ovo fecundado se anunciam no balão da casa do animal (botão "Vender no mercado"), não pelo formulário de produtos.' });
            }
            return res.status(400).json({ sucesso: false, mensagem: 'Produto inválido.' });
        }
        if (!Number.isInteger(quantidade) || quantidade <= 0) return res.status(400).json({ sucesso: false, mensagem: 'Quantidade inválida.' });
        if (!Number.isInteger(precoUnitarioSC) || precoUnitarioSC < 1 || precoUnitarioSC > 10000) return res.status(400).json({ sucesso: false, mensagem: 'Preço unitário entre 1 e 10.000 SC.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const categoria = ehProduto ? 'produto' : 'recurso';
        const bucket = categoria === 'produto' ? 'produtos' : 'recursos';
        // RESERVA: remove do inventário ao anunciar (não vende o que não tem).
        const reservou = await inventarioDebitarCondicional(req.session.user.id, [{ inventario: bucket, chave: produto, quantidade }]);
        if (!reservou) return res.status(400).json({ sucesso: false, mensagem: `Você não tem ${quantidade} ${produto} no inventário.` });
        let listing;
        try {
            listing = await new WorldListing({ vendedorId: req.session.user.id, produto, categoria, quantidade, precoUnitarioSC, status: 'ativo' }).save();
        } catch (eSave) {
            await inventarioCreditar(req.session.user.id, [{ inventario: bucket, chave: produto, quantidade }]);
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao criar o anúncio. Seus itens foram devolvidos.' });
        }
        const info = worldPrecoSugerido(produto);
        res.json({ sucesso: true, mensagem: `Anúncio criado: ${quantidade}x ${produto} por ${precoUnitarioSC} SC cada.`, anuncio: { id: listing._id, produto, categoria, quantidade, precoUnitarioSC, raridade: info.raridade, precoSugeridoSC: info.precoSugeridoSC } });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao anunciar no mercado.' });
    }
});

// Anunciar um FILHOTE jovem no mercado (§47).
// POST /api/world/mercado/anunciar-filhote { x, y, moradorIdx, precoUnitarioSC }
// O filhote fica RESERVADO na casa do vendedor (vaga ocupada, pode ser
// alimentado/dar água) até vender, cancelar ou completar 24h (o anúncio
// expira e ele vira adulto na casa). Mesma fila por usuário da colheita:
// dois anúncios simultâneos do mesmo filhote não duplicam a reserva.
app.post('/api/world/mercado/anunciar-filhote', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const moradorIdx = parseInt(req.body.moradorIdx, 10);
        const precoUnitarioSC = parseInt(req.body.precoUnitarioSC, 10);
        if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(moradorIdx)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        }
        if (!Number.isInteger(precoUnitarioSC) || precoUnitarioSC < 1 || precoUnitarioSC > 10000) {
            return res.status(400).json({ sucesso: false, mensagem: 'Preço entre 1 e 10.000 SC.' });
        }
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        const casaItem = celula ? WORLD_ITEMS[celula.itemId] : null;
        if (!celula || !casaItem || !casaItem.casaAnimal) {
            return res.status(400).json({ sucesso: false, mensagem: 'Toque na casa do filhote para anunciar — ele mora dentro da casa da espécie.' });
        }
        const moradores = celula.moradores || [];
        if (moradorIdx < 0 || moradorIdx >= moradores.length) {
            return res.status(400).json({ sucesso: false, mensagem: 'Animal não encontrado nesta casa.' });
        }
        const morador = moradores[moradorIdx];
        const especie = morador.especie;
        if (!WORLD_REPRODUCAO[especie]) {
            const nomeEsp = (WORLD_ITEMS[especie] || {}).nome || especie;
            return res.status(400).json({ sucesso: false, mensagem: `${nomeEsp} não tem filhote vendável — só os filhotes dos animais que reproduzem (galinha, pato, peru, coelho, porco, cabra, ovelha e vaca).` });
        }
        const nomeFilhote = WORLD_FILHOTE_NOMES[especie];
        const agora = Date.now();
        if (worldAnimalAdulto(morador, agora)) {
            return res.status(400).json({ sucesso: false, codigo: 'filhote_adulto', mensagem: `${worldNomeAnimalSexo(especie, morador.sexo)} já é adulto — nesta fase só filhotes jovens (menos de 24h na casa) podem ser vendidos no mercado.` });
        }
        if (morador.anuncioMercadoId) {
            return res.status(400).json({ sucesso: false, codigo: 'ja_anunciado', mensagem: `Este ${nomeFilhote.toLowerCase()} já está anunciado no mercado — edite o preço ou cancele na aba Mercado.` });
        }
        if (morador.gestacao) {
            return res.status(400).json({ sucesso: false, mensagem: 'Este animal está chocando/prenho e não pode ser anunciado como filhote.' });
        }
        const sexo = worldSexoValido(morador.sexo) ? morador.sexo : 'femea';
        const adultoEm = new Date(worldAnimalAdultoEm(morador));
        const info = worldPrecoSugeridoFilhote(especie);
        let listing;
        try {
            listing = await new WorldListing({
                vendedorId: req.session.user.id,
                produto: worldChaveFilhote(especie), categoria: 'filhote',
                quantidade: 1, precoUnitarioSC, status: 'ativo',
                filhote: {
                    especie, sexo, nome: nomeFilhote,
                    moradorId: worldUidMorador(morador),
                    compradoEm: morador.compradoEm, adultoEm,
                    casaOrigem: { x, y, itemId: celula.itemId }
                }
            }).save();
            morador.sexo = sexo;
            morador.anuncioMercadoId = String(listing._id);
            morador.anuncioPrecoSC = precoUnitarioSC;
            world.updatedAt = new Date();
            await world.save();
        } catch (eSalvar) {
            if (listing) await WorldListing.findByIdAndDelete(listing._id).catch(() => {});
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao anunciar o filhote. Nada foi alterado.' });
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const faltaH = Math.max(1, Math.ceil((adultoEm.getTime() - agora) / (60 * 60 * 1000)));
        res.json({
            sucesso: true,
            mensagem: `${nomeFilhote} ${sexo === 'femea' ? '(fêmea)' : '(macho)'} anunciado no mercado por ${precoUnitarioSC} SC! Ele fica reservado na sua casa (vaga ocupada, pode alimentar e dar água) até vender — se completar 24h sem vender (faltam ${faltaH}h), o anúncio expira e ele vira adulto na sua casa.`,
            anuncio: {
                id: listing._id, produto: listing.produto, categoria: 'filhote', quantidade: 1,
                precoUnitarioSC, raridade: info.raridade, precoSugeridoSC: info.precoSugeridoSC,
                filhoteOvo: worldSerializarAnuncioFilhoteOvo(listing, agora, null)
            },
            mundo: dados, inventario: dados.inventario
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao anunciar o filhote.' });
    }
});

// Anunciar um OVO FECUNDADO em chocagem no mercado (§47).
// POST /api/world/mercado/anunciar-ovo { x, y, moradorIdx? | ovoIdx?, precoUnitarioSC }
// moradorIdx = fêmea chocando na casa; ovoIdx = ovo comprado chocando na
// casa (célula ovosChocando). O ovo fica RESERVADO onde está chocando
// até vender, cancelar ou completar a chocagem (o anúncio expira e o
// ovo nasce na casa do vendedor).
app.post('/api/world/mercado/anunciar-ovo', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const x = parseInt(req.body.x, 10);
        const y = parseInt(req.body.y, 10);
        const temMoradorIdx = req.body.moradorIdx !== undefined && req.body.moradorIdx !== null;
        const temOvoIdx = req.body.ovoIdx !== undefined && req.body.ovoIdx !== null;
        const moradorIdx = temMoradorIdx ? parseInt(req.body.moradorIdx, 10) : null;
        const ovoIdx = temOvoIdx ? parseInt(req.body.ovoIdx, 10) : null;
        const precoUnitarioSC = parseInt(req.body.precoUnitarioSC, 10);
        if (!Number.isInteger(x) || !Number.isInteger(y) || (!temMoradorIdx && !temOvoIdx)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Posição inválida.' });
        }
        if (!Number.isInteger(precoUnitarioSC) || precoUnitarioSC < 1 || precoUnitarioSC > 10000) {
            return res.status(400).json({ sucesso: false, mensagem: 'Preço entre 1 e 10.000 SC.' });
        }
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        const celula = world.cells.find(c => c.x === x && c.y === y);
        const casaItem = celula ? WORLD_ITEMS[celula.itemId] : null;
        if (!celula || !casaItem || (!casaItem.casaAnimal && celula.itemId !== 'chocadeira')) {
            return res.status(400).json({ sucesso: false, mensagem: 'Toque na casa ou na chocadeira onde o ovo está chocando para anunciar.' });
        }
        const agora = Date.now();
        let especie = null;
        let gestacao = null; // chocagem na fêmea
        let ovoCasa = null;  // ovo comprado chocando na casa
        let moradorId = null;
        if (temOvoIdx) {
            const ovos = celula.ovosChocando || [];
            if (!Number.isInteger(ovoIdx) || ovoIdx < 0 || ovoIdx >= ovos.length) {
                return res.status(400).json({ sucesso: false, mensagem: 'Ovo não encontrado nesta casa.' });
            }
            ovoCasa = ovos[ovoIdx];
            especie = ovoCasa.especie;
            moradorId = worldUidMorador(ovoCasa);
            gestacao = ovoCasa;
        } else {
            const moradores = celula.moradores || [];
            if (!Number.isInteger(moradorIdx) || moradorIdx < 0 || moradorIdx >= moradores.length) {
                return res.status(400).json({ sucesso: false, mensagem: 'Animal não encontrado nesta casa.' });
            }
            const morador = moradores[moradorIdx];
            if (!morador.gestacao || morador.gestacao.tipo !== 'chocagem') {
                return res.status(400).json({ sucesso: false, mensagem: `${worldNomeAnimalSexo(morador.especie, morador.sexo)} não está chocando um ovo fecundado — reproduza um casal adulto para a fêmea pôr o ovo fecundado.` });
            }
            especie = morador.gestacao.especie;
            gestacao = morador.gestacao;
            moradorId = worldUidMorador(morador);
        }
        if (!WORLD_OVO_FECUNDADO_ESPECIES.includes(especie)) {
            return res.status(400).json({ sucesso: false, mensagem: 'Só ovos fecundados de galinha, pata e perua podem ser vendidos — mamíferos ficam prenhas e o filhote nasce direto.' });
        }
        const info = worldPrecoSugeridoOvoFecundado(especie);
        if (gestacao.anuncioMercadoId) {
            return res.status(400).json({ sucesso: false, codigo: 'ja_anunciado', mensagem: 'Este ovo fecundado já está anunciado no mercado — edite o preço ou cancele na aba Mercado.' });
        }
        const prontoEmMs = gestacao.prontoEm ? new Date(gestacao.prontoEm).getTime() : 0;
        if (!prontoEmMs || agora >= prontoEmMs) {
            return res.status(400).json({ sucesso: false, codigo: 'ovo_nascendo', mensagem: 'Este ovo já completou a chocagem — registre o nascimento na casa e, se quiser, venda o filhote jovem no mercado.' });
        }
        let listing;
        try {
            listing = await new WorldListing({
                vendedorId: req.session.user.id,
                produto: worldChaveOvoFecundado(especie), categoria: 'ovo_fecundado',
                quantidade: 1, precoUnitarioSC, status: 'ativo',
                ovo: {
                    especie, moradorId,
                    iniciadoEm: gestacao.iniciadoEm, prontoEm: gestacao.prontoEm,
                    casaOrigem: { x, y, itemId: celula.itemId }
                }
            }).save();
            gestacao.anuncioMercadoId = String(listing._id);
            gestacao.anuncioPrecoSC = precoUnitarioSC;
            world.updatedAt = new Date();
            await world.save();
        } catch (eSalvar) {
            if (listing) await WorldListing.findByIdAndDelete(listing._id).catch(() => {});
            return res.status(500).json({ sucesso: false, mensagem: 'Erro ao anunciar o ovo fecundado. Nada foi alterado.' });
        }
        const user = await User.findById(req.session.user.id);
        const dados = serializarMundo(world, user ? user.saldo : 0, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
        const faltaH = Math.max(1, Math.ceil((prontoEmMs - agora) / (60 * 60 * 1000)));
        res.json({
            sucesso: true,
            mensagem: `${info.nome} anunciado no mercado por ${precoUnitarioSC} SC! Ele continua chocando ${celula.itemId === 'chocadeira' ? 'na sua chocadeira' : 'na sua casa'} (faltam ${faltaH}h) até vender — se completar a chocagem sem vender, o anúncio expira e o filhote nasce na sua casa.`,
            anuncio: {
                id: listing._id, produto: listing.produto, categoria: 'ovo_fecundado', quantidade: 1,
                precoUnitarioSC, raridade: info.raridade, precoSugeridoSC: info.precoSugeridoSC,
                filhoteOvo: worldSerializarAnuncioFilhoteOvo(listing, agora, null)
            },
            mundo: dados, inventario: dados.inventario
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao anunciar o ovo fecundado.' });
    }
});

// Editar a própria ordem ativa: preço por unidade e, opcionalmente, a
// quantidade. Segurança da reserva: aumentar a quantidade debita o
// excedente do inventário ANTES da gravação condicional (se a gravação
// perder a corrida para uma compra/cancelamento, o excedente volta);
// diminuir grava primeiro e devolve a diferença depois. A gravação é uma
// única operação condicional (dono + ativo + quantidade lida): edição e
// compra concorrentes nunca geram preço inconsistente — ou a edição grava
// primeiro e a compra reivindica já com o preço novo, ou a compra
// reivindica primeiro e a edição é recusada (anúncio vendido). Editar não
// move SC; fica registrado em historicoEdicoes da listagem.
async function worldEditarAnuncioMercado(req, res) {
    try {
        const listingId = String((req.body && req.body.listingId) || req.params.id || '');
        if (!mongoose.Types.ObjectId.isValid(listingId)) return res.status(400).json({ sucesso: false, mensagem: 'Anúncio inválido.' });
        const precoUnitarioSC = parseInt(req.body.precoUnitarioSC, 10);
        if (!Number.isInteger(precoUnitarioSC) || precoUnitarioSC < 1 || precoUnitarioSC > 10000) return res.status(400).json({ sucesso: false, mensagem: 'Preço unitário entre 1 e 10.000 SC.' });
        const temQuantidade = req.body.quantidade !== undefined && req.body.quantidade !== null && req.body.quantidade !== '';
        const quantidadeNova = temQuantidade ? parseInt(req.body.quantidade, 10) : null;
        if (temQuantidade && (!Number.isInteger(quantidadeNova) || quantidadeNova <= 0)) return res.status(400).json({ sucesso: false, mensagem: 'Quantidade inválida.' });
        const listing = await WorldListing.findById(listingId);
        if (!listing) return res.status(404).json({ sucesso: false, mensagem: 'Anúncio não encontrado.' });
        if (String(listing.vendedorId) !== String(req.session.user.id)) return res.status(403).json({ sucesso: false, mensagem: 'Só o vendedor pode editar este anúncio.' });
        if (listing.status !== 'ativo') return res.status(400).json({ sucesso: false, mensagem: 'Só anúncios ativos podem ser editados.' });
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        // §47: filhote/ovo fecundado — só o preço edita (quantidade é
        // sempre 1, é um animal/ovo só). Anúncio vencido expira aqui.
        if (listing.categoria === 'filhote' || listing.categoria === 'ovo_fecundado') {
            if (temQuantidade && quantidadeNova !== 1) {
                return res.status(400).json({ sucesso: false, mensagem: 'Filhote e ovo fecundado são um só por anúncio — a quantidade é sempre 1. Edite só o preço.' });
            }
            if (worldAnuncioVencido(listing, Date.now())) {
                await worldExpirarAnuncio(listing, Date.now());
                return res.status(400).json({ sucesso: false, codigo: 'anuncio_expirado', mensagem: listing.categoria === 'filhote'
                    ? 'Este anúncio expirou: o filhote completou 24h e virou adulto na sua casa.'
                    : 'Este anúncio expirou: o ovo completou a chocagem e o filhote nasce na sua casa.' });
            }
            const agoraEdicao = new Date();
            const editado = await WorldListing.findOneAndUpdate(
                { _id: listing._id, vendedorId: req.session.user.id, status: 'ativo', quantidade: 1 },
                { $set: { precoUnitarioSC, editadoEm: agoraEdicao },
                  $push: { historicoEdicoes: { $each: [{ precoAnteriorSC: listing.precoUnitarioSC, precoNovoSC: precoUnitarioSC, quantidadeAnterior: 1, quantidadeNova: 1, editadoEm: agoraEdicao }], $slice: -50 } } },
                { new: true });
            if (!editado) {
                return res.status(400).json({ sucesso: false, mensagem: 'Anúncio indisponível para edição (vendido, cancelado ou expirado). Atualize o mercado e tente de novo.' });
            }
            // Sincroniza o preço exibido na reserva do balão.
            try {
                const perfil = await WorldProfile.findOne({ userId: req.session.user.id });
                if (perfil && worldDefinirPrecoReserva(perfil, editado._id, precoUnitarioSC)) {
                    perfil.updatedAt = new Date();
                    await perfil.save();
                }
            } catch (ePreco) { /* exibição do balão; o preço válido é o do anúncio */ }
            const infoEdicao = worldPrecoSugerido(editado.produto);
            return res.json({ sucesso: true, mensagem: `Anúncio atualizado: ${infoEdicao.nome} por ${editado.precoUnitarioSC} SC.`,
                anuncio: { id: editado._id, produto: editado.produto, categoria: editado.categoria, quantidade: 1, precoUnitarioSC: editado.precoUnitarioSC, precoTotalSC: editado.precoUnitarioSC, raridade: infoEdicao.raridade, precoSugeridoSC: infoEdicao.precoSugeridoSC, editadoEm: editado.editadoEm, historicoEdicoes: editado.historicoEdicoes, filhoteOvo: worldSerializarAnuncioFilhoteOvo(editado, Date.now(), null) } });
        }
        const quantidadeFinal = temQuantidade ? quantidadeNova : listing.quantidade;
        const bucket = listing.categoria === 'produto' ? 'produtos' : 'recursos';
        const diferenca = quantidadeFinal - listing.quantidade;
        if (diferenca > 0) {
            const reservou = await inventarioDebitarCondicional(req.session.user.id, [{ inventario: bucket, chave: listing.produto, quantidade: diferenca }]);
            if (!reservou) return res.status(400).json({ sucesso: false, mensagem: `Você não tem mais ${diferenca} ${listing.produto} no inventário para aumentar o anúncio.` });
        }
        const agora = new Date();
        const editado = await WorldListing.findOneAndUpdate(
            { _id: listing._id, vendedorId: req.session.user.id, status: 'ativo', quantidade: listing.quantidade },
            { $set: { precoUnitarioSC, quantidade: quantidadeFinal, editadoEm: agora },
              $push: { historicoEdicoes: { $each: [{ precoAnteriorSC: listing.precoUnitarioSC, precoNovoSC: precoUnitarioSC, quantidadeAnterior: listing.quantidade, quantidadeNova: quantidadeFinal, editadoEm: agora }], $slice: -50 } } },
            { new: true });
        if (!editado) {
            if (diferenca > 0) await inventarioCreditar(req.session.user.id, [{ inventario: bucket, chave: listing.produto, quantidade: diferenca }]);
            return res.status(400).json({ sucesso: false, mensagem: 'Anúncio indisponível para edição (vendido, cancelado ou alterado). Atualize o mercado e tente de novo.' });
        }
        if (diferenca < 0) await inventarioCreditar(req.session.user.id, [{ inventario: bucket, chave: listing.produto, quantidade: -diferenca }]);
        const info = worldPrecoSugerido(editado.produto);
        res.json({ sucesso: true, mensagem: `Anúncio atualizado: ${editado.quantidade}x ${editado.produto} por ${editado.precoUnitarioSC} SC cada.`,
            anuncio: { id: editado._id, produto: editado.produto, categoria: editado.categoria, quantidade: editado.quantidade, precoUnitarioSC: editado.precoUnitarioSC, precoTotalSC: editado.precoUnitarioSC * editado.quantidade, raridade: info ? info.raridade : null, precoSugeridoSC: info ? info.precoSugeridoSC : null, editadoEm: editado.editadoEm, historicoEdicoes: editado.historicoEdicoes } });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao editar o anúncio.' });
    }
}
app.post('/api/world/mercado/editar', checkAuthenticated, worldEditarAnuncioMercado);
app.put('/api/world/mercado/:id/editar', checkAuthenticated, worldEditarAnuncioMercado);

// Comprar FILHOTE ou OVO FECUNDADO anunciado (§47).
// Valida casa/vaga/nível/saldo ANTES de reivindicar e debitar; a
// reivindicação do anúncio é atômica (corrida de dois compradores: só
// um leva, o outro recebe "indisponível" sem débito). Depois da
// reivindicação: débito atômico do comprador, transferência entre as
// casas preservando sexo/idade/alimentação (filhote) ou tempo restante
// de chocagem (ovo), crédito ao vendedor, Transaction dos dois lados e
// registro da negociação (velas). Qualquer falha depois do débito
// estorna o comprador, devolve o anúncio para 'ativo' e desfaz a
// transferência — nunca duplica animal/ovo nem cria SC. A tesouraria do
// CEO não participa: é entre jogadores.
async function worldComprarFilhoteOvo(req, res, listing) {
    const compradorId = req.session.user.id;
    const ehFilhote = listing.categoria === 'filhote';
    const especie = ehFilhote ? (listing.filhote && listing.filhote.especie) : (listing.ovo && listing.ovo.especie);
    const info = worldPrecoSugerido(listing.produto);
    const nomeItem = ehFilhote ? info.nomeFilhote : info.nome;
    const agora = Date.now();
    if (!especie || !info) {
        return res.status(400).json({ sucesso: false, mensagem: 'Anúncio inválido.' });
    }
    // Anúncio vencido expira em vez de vender adulto/ovo chocado.
    if (worldAnuncioVencido(listing, agora)) {
        await worldExpirarAnuncio(listing, agora);
        return res.status(400).json({ sucesso: false, codigo: 'anuncio_expirado', mensagem: ehFilhote
            ? `Este anúncio expirou: o ${nomeItem.toLowerCase()} completou 24h e virou adulto na casa do vendedor. Atualize o mercado.`
            : `Este anúncio expirou: o ${nomeItem.toLowerCase()} completou a chocagem na casa do vendedor. Atualize o mercado.` });
    }
    const worldComprador = await obterPerfilMundo(compradorId);
    if (worldComprador.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
    const xPedido = (req.body.x !== undefined && req.body.x !== null) ? parseInt(req.body.x, 10) : null;
    const yPedido = (req.body.y !== undefined && req.body.y !== null) ? parseInt(req.body.y, 10) : null;
    const destino = worldCasaDestinoComprador(worldComprador, especie, ehFilhote, xPedido, yPedido, nomeItem);
    if (destino.erro) return res.status(400).json({ sucesso: false, codigo: destino.erro.codigo, mensagem: destino.erro.mensagem });
    // §49: ovo comprado pode ir direto para a chocadeira do comprador
    // (destinoOvo='chocadeira'; a casa da espécie continua exigida para
    // o nascimento). Vaga na chocadeira + 2 energia + 1 água (aquecer
    // + umidade), antes de debitar o preço.
    const destinoOvoChocadeira = !ehFilhote && String(req.body.destinoOvo || '') === 'chocadeira';
    let celulaChocadeiraComprador = null;
    let energiaChocadeiraDebitada = false;
    if (destinoOvoChocadeira) {
        const cxPedido = (req.body.chocadeiraX !== undefined && req.body.chocadeiraX !== null) ? parseInt(req.body.chocadeiraX, 10) : null;
        const cyPedido = (req.body.chocadeiraY !== undefined && req.body.chocadeiraY !== null) ? parseInt(req.body.chocadeiraY, 10) : null;
        const escolha = worldEscolherChocadeira(worldComprador, especie, cxPedido, cyPedido);
        if (escolha.erro) return res.status(400).json({ sucesso: false, codigo: escolha.erro.codigo, mensagem: escolha.erro.mensagem });
        celulaChocadeiraComprador = escolha.celula;
        const consumiuEnergia = await inventarioDebitarCondicional(compradorId, [
            { inventario: 'recursos', chave: 'energia', quantidade: WORLD_CHOCADEIRA.energiaPorOvo },
            { inventario: 'recursos', chave: 'agua', quantidade: WORLD_CHOCADEIRA.aguaPorOvo }
        ]);
        if (!consumiuEnergia) {
            const invComprador = await obterInventarioMundo(compradorId);
            const temEnergia = (invComprador.recursos && invComprador.recursos.energia) || 0;
            const temAgua = (invComprador.recursos && invComprador.recursos.agua) || 0;
            const faltas = [];
            if (temEnergia < WORLD_CHOCADEIRA.energiaPorOvo) faltas.push(`${WORLD_CHOCADEIRA.energiaPorOvo} energia para aquecer (você tem ${temEnergia})`);
            if (temAgua < WORLD_CHOCADEIRA.aguaPorOvo) faltas.push(`${WORLD_CHOCADEIRA.aguaPorOvo} água para a umidade (você tem ${temAgua})`);
            return res.status(400).json({ sucesso: false, codigo: 'faltam_insumos', mensagem: `Falta insumo para a chocadeira: precisa de ${faltas.join(' e ')} por ovo. ${temEnergia < WORLD_CHOCADEIRA.energiaPorOvo ? worldDicaFaltaRecurso('energia') + ' ' : ''}${temAgua < WORLD_CHOCADEIRA.aguaPorOvo ? worldDicaFaltaRecurso('agua') : ''} Nada foi debitado.` });
        }
        energiaChocadeiraDebitada = true;
    }
    const estornarEnergiaChocadeira = async () => {
        if (!energiaChocadeiraDebitada) return;
        energiaChocadeiraDebitada = false;
        await inventarioCreditar(compradorId, [
            { inventario: 'recursos', chave: 'energia', quantidade: WORLD_CHOCADEIRA.energiaPorOvo },
            { inventario: 'recursos', chave: 'agua', quantidade: WORLD_CHOCADEIRA.aguaPorOvo }
        ]).catch(() => {});
    };
    const precoSC = listing.precoUnitarioSC;
    const compradorAntes = await User.findById(compradorId);
    if (!compradorAntes || compradorAntes.saldo < precoSC) {
        await estornarEnergiaChocadeira();
        return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! Este ${nomeItem.toLowerCase()} custa ${precoSC} SC.` });
    }
    // Reivindicação atômica: só um comprador vence a corrida, e o preço
    // cobrado é o do documento reivindicado (edição concorrente vale).
    const reivindicado = await WorldListing.findOneAndUpdate(
        { _id: listing._id, status: 'ativo' },
        { $set: { status: 'vendido', compradorId, vendidoEm: new Date() } },
        { new: true });
    if (!reivindicado) {
        await estornarEnergiaChocadeira();
        return res.status(400).json({ sucesso: false, mensagem: 'Anúncio indisponível (vendido, cancelado ou expirado). Outro jogador pode ter comprado primeiro.' });
    }
    const totalSC = reivindicado.precoUnitarioSC;
    const liberarAnuncio = async () => {
        await WorldListing.updateOne({ _id: reivindicado._id },
            { $set: { status: 'ativo', compradorId: null, vendidoEm: null } }).catch(() => {});
    };
    // Débito atômico do comprador; se falhar, o anúncio volta a ativo.
    const debito = await User.updateOne({ _id: compradorId, saldo: { $gte: totalSC } }, { $inc: { saldo: -totalSC } });
    if (!debito.modifiedCount) {
        await estornarEnergiaChocadeira();
        await liberarAnuncio();
        return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! Esta compra custa ${totalSC} SC.` });
    }
    const estornar = async () => {
        await User.updateOne({ _id: compradorId }, { $inc: { saldo: totalSC } }).catch(() => {});
        await estornarEnergiaChocadeira();
        await liberarAnuncio();
    };
    // Transferência entre as casas. Perfis relidos depois da
    // reivindicação (estado atual do vendedor e vaga atual do
    // comprador); a reserva precisa continuar apontando para este
    // anúncio, senão nada se move e tudo é estornado.
    let perfilVendedor = null;
    let perfilComprador = null;
    let desfazerTransferencia = null;
    let transferenciaGravada = false;
    try {
        perfilVendedor = await WorldProfile.findOne({ userId: reivindicado.vendedorId });
        perfilComprador = await WorldProfile.findOne({ userId: compradorId });
        if (!perfilVendedor || !perfilComprador) throw new Error('perfil_nao_encontrado');
        const destinoAtual = worldCasaDestinoComprador(perfilComprador, especie, ehFilhote, xPedido, yPedido, nomeItem);
        if (destinoAtual.erro) {
            await estornar();
            return res.status(400).json({ sucesso: false, codigo: destinoAtual.erro.codigo, mensagem: destinoAtual.erro.mensagem });
        }
        const celulaDestino = destinoAtual.celula;
        let detalhe = null;
        if (ehFilhote) {
            const loc = worldLocalizarMorador(perfilVendedor, reivindicado.filhote.moradorId);
            if (!loc || String(loc.morador.anuncioMercadoId || '') !== String(reivindicado._id)) {
                await estornar();
                return res.status(400).json({ sucesso: false, mensagem: 'Este filhote não está mais disponível na casa do vendedor. Nada foi debitado.' });
            }
            const m = loc.morador;
            if (worldAnimalAdulto(m, Date.now())) {
                await estornar();
                await worldExpirarAnuncio(listing, Date.now()).catch(() => {});
                return res.status(400).json({ sucesso: false, codigo: 'anuncio_expirado', mensagem: `Este anúncio expirou: o ${nomeItem.toLowerCase()} completou 24h e virou adulto na casa do vendedor. Nada foi debitado.` });
            }
            const snapshot = {
                uid: worldUidMorador(m), especie: m.especie, sexo: m.sexo,
                compradoEm: m.compradoEm, lastCollected: m.lastCollected,
                alimentadoEm: m.alimentadoEm || null, aguaEm: m.aguaEm || null,
                descansoAte: null, gestacao: null,
                anuncioMercadoId: null, anuncioPrecoSC: null
            };
            const celulaOrigem = loc.celula;
            const idxOrigem = loc.idx;
            celulaOrigem.moradores.splice(idxOrigem, 1);
            if (!celulaDestino.moradores) celulaDestino.moradores = [];
            celulaDestino.moradores.push(snapshot);
            desfazerTransferencia = async () => {
                const pv = await WorldProfile.findOne({ userId: reivindicado.vendedorId });
                const pc = await WorldProfile.findOne({ userId: compradorId });
                if (pc) {
                    const locCompra = worldLocalizarMorador(pc, snapshot.uid);
                    if (locCompra) {
                        locCompra.celula.moradores.splice(locCompra.idx, 1);
                        pc.updatedAt = new Date();
                        await pc.save().catch(() => {});
                    }
                }
                if (pv && !worldLocalizarMorador(pv, snapshot.uid)) {
                    const casaVolta = pv.cells.find(c => c.x === celulaOrigem.x && c.y === celulaOrigem.y) || pv.cells.find(c => (WORLD_ITEMS[c.itemId] || {}).casaAnimal === WORLD_ANIMAIS[especie]);
                    if (casaVolta) {
                        if (!casaVolta.moradores) casaVolta.moradores = [];
                        casaVolta.moradores.splice(Math.min(idxOrigem, casaVolta.moradores.length), 0,
                            { ...snapshot, anuncioMercadoId: String(reivindicado._id), anuncioPrecoSC: totalSC });
                        pv.updatedAt = new Date();
                        await pv.save().catch(() => {});
                    }
                }
            };
            detalhe = {
                especie, sexo: snapshot.sexo, nome: nomeItem,
                compradoEm: snapshot.compradoEm ? new Date(snapshot.compradoEm).getTime() : null,
                adultoEm: worldAnimalAdultoEm(snapshot),
                alimentado: !!(snapshot.alimentadoEm && snapshot.lastCollected && new Date(snapshot.alimentadoEm).getTime() >= new Date(snapshot.lastCollected).getTime()),
                comAgua: !!(snapshot.aguaEm && snapshot.lastCollected && new Date(snapshot.aguaEm).getTime() >= new Date(snapshot.lastCollected).getTime())
            };
        } else {
            // Ovo: pode estar na fêmea do vendedor ou chocando na casa
            // dele (ovo comprado revendido). Localiza pela reserva.
            let origemOvo = null;
            for (const c of perfilVendedor.cells || []) {
                const ovoIdx = (c.ovosChocando || []).findIndex(o =>
                    o.uid && String(o.uid) === String(reivindicado.ovo.moradorId) &&
                    String(o.anuncioMercadoId || '') === String(reivindicado._id));
                if (ovoIdx >= 0) { origemOvo = { tipo: 'casa', celula: c, ovoIdx, ovo: c.ovosChocando[ovoIdx] }; break; }
            }
            if (!origemOvo) {
                const loc = worldLocalizarMorador(perfilVendedor, reivindicado.ovo.moradorId);
                if (loc && loc.morador.gestacao && loc.morador.gestacao.tipo === 'chocagem' &&
                    String(loc.morador.gestacao.anuncioMercadoId || '') === String(reivindicado._id)) {
                    origemOvo = { tipo: 'femea', celula: loc.celula, morador: loc.morador, gestacao: loc.morador.gestacao };
                }
            }
            if (!origemOvo) {
                await estornar();
                return res.status(400).json({ sucesso: false, mensagem: 'Este ovo fecundado não está mais disponível na casa do vendedor. Nada foi debitado.' });
            }
            const gestacaoOrigem = origemOvo.tipo === 'femea' ? origemOvo.gestacao : origemOvo.ovo;
            if (Date.now() >= new Date(gestacaoOrigem.prontoEm).getTime()) {
                await estornar();
                await worldExpirarAnuncio(listing, Date.now()).catch(() => {});
                return res.status(400).json({ sucesso: false, codigo: 'anuncio_expirado', mensagem: `Este anúncio expirou: o ${nomeItem.toLowerCase()} completou a chocagem na casa do vendedor. Nada foi debitado.` });
            }
            const ovoTransferido = {
                uid: origemOvo.tipo === 'casa' ? worldUidMorador(origemOvo.ovo) : new mongoose.Types.ObjectId().toString(),
                especie,
                iniciadoEm: gestacaoOrigem.iniciadoEm,
                prontoEm: gestacaoOrigem.prontoEm, // tempo restante preservado
                filhoteSexo: gestacaoOrigem.filhoteSexo || null,
                anuncioMercadoId: null, anuncioPrecoSC: null
            };
            const repro = WORLD_REPRODUCAO[especie];
            const descansoAnterior = origemOvo.tipo === 'femea' ? (origemOvo.morador.descansoAte || null) : null;
            const gestacaoSnapshot = origemOvo.tipo === 'femea' ? {
                tipo: 'chocagem', especie,
                iniciadoEm: gestacaoOrigem.iniciadoEm, prontoEm: gestacaoOrigem.prontoEm,
                filhoteSexo: gestacaoOrigem.filhoteSexo || null,
                anuncioMercadoId: String(reivindicado._id), anuncioPrecoSC: totalSC
            } : null;
            const ovoSnapshot = origemOvo.tipo === 'casa' ? {
                ...ovoTransferido,
                anuncioMercadoId: String(reivindicado._id), anuncioPrecoSC: totalSC
            } : null;
            const celulaOrigemOvo = origemOvo.celula;
            if (origemOvo.tipo === 'femea') {
                // A fêmea vendedora descansa como se o ovo tivesse
                // chocado nela: vender não libera reproduzir antes.
                origemOvo.morador.gestacao = null;
                origemOvo.morador.descansoAte = new Date(
                    new Date(gestacaoOrigem.prontoEm).getTime() + (repro ? repro.descansoHoras : 72) * 60 * 60 * 1000);
            } else {
                celulaOrigemOvo.ovosChocando.splice(origemOvo.ovoIdx, 1);
            }
            // §49: destino chocadeira — relê a chocadeira do comprador e
            // confere o espaço de novo antes de gravar.
            let celulaDestinoOvo = celulaDestino;
            if (destinoOvoChocadeira) {
                const escolhaAtual = worldEscolherChocadeira(perfilComprador, especie,
                    celulaChocadeiraComprador ? celulaChocadeiraComprador.x : null,
                    celulaChocadeiraComprador ? celulaChocadeiraComprador.y : null);
                if (escolhaAtual.erro) {
                    await estornar();
                    return res.status(400).json({ sucesso: false, codigo: escolhaAtual.erro.codigo, mensagem: escolhaAtual.erro.mensagem });
                }
                celulaDestinoOvo = escolhaAtual.celula;
            }
            if (!celulaDestinoOvo.ovosChocando) celulaDestinoOvo.ovosChocando = [];
            celulaDestinoOvo.ovosChocando.push(ovoTransferido);
            const ovoDestinoRef = celulaDestinoOvo.ovosChocando[celulaDestinoOvo.ovosChocando.length - 1];
            desfazerTransferencia = async () => {
                const pv = await WorldProfile.findOne({ userId: reivindicado.vendedorId });
                const pc = await WorldProfile.findOne({ userId: compradorId });
                if (pc) {
                    for (const c of pc.cells || []) {
                        const i = (c.ovosChocando || []).findIndex(o => o.uid && String(o.uid) === String(ovoDestinoRef.uid));
                        if (i >= 0) { c.ovosChocando.splice(i, 1); pc.updatedAt = new Date(); await pc.save().catch(() => {}); break; }
                    }
                }
                if (pv) {
                    if (gestacaoSnapshot) {
                        const locVolta = worldLocalizarMorador(pv, reivindicado.ovo.moradorId);
                        if (locVolta && !locVolta.morador.gestacao) {
                            locVolta.morador.gestacao = gestacaoSnapshot;
                            locVolta.morador.descansoAte = descansoAnterior;
                            pv.updatedAt = new Date();
                            await pv.save().catch(() => {});
                        }
                    } else if (ovoSnapshot) {
                        const casaVolta = pv.cells.find(c => c.x === celulaOrigemOvo.x && c.y === celulaOrigemOvo.y) || pv.cells.find(c => (WORLD_ITEMS[c.itemId] || {}).casaAnimal === WORLD_ANIMAIS[especie]) || pv.cells.find(c => c.itemId === 'chocadeira');
                        if (casaVolta && !(casaVolta.ovosChocando || []).some(o => o.uid && String(o.uid) === String(ovoSnapshot.uid))) {
                            if (!casaVolta.ovosChocando) casaVolta.ovosChocando = [];
                            casaVolta.ovosChocando.push(ovoSnapshot);
                            pv.updatedAt = new Date();
                            await pv.save().catch(() => {});
                        }
                    }
                }
            };
            detalhe = {
                especie, nome: nomeItem, nomeFilhote: info.nomeFilhote,
                destino: destinoOvoChocadeira ? 'chocadeira' : 'casa',
                iniciadoEm: ovoTransferido.iniciadoEm ? new Date(ovoTransferido.iniciadoEm).getTime() : null,
                prontoEm: new Date(ovoTransferido.prontoEm).getTime(),
                restanteMs: Math.max(0, new Date(ovoTransferido.prontoEm).getTime() - Date.now())
            };
        }
        // Contadores do vendedor no mesmo save da transferência.
        perfilVendedor.totalVendasSC = (perfilVendedor.totalVendasSC || 0) + totalSC;
        perfilVendedor.totalProdutosVendidos = (perfilVendedor.totalProdutosVendidos || 0) + 1;
        perfilVendedor.updatedAt = new Date();
        perfilComprador.updatedAt = new Date();
        await perfilVendedor.save();
        try {
            await perfilComprador.save();
        } catch (eComprador) {
            if (desfazerTransferencia) await desfazerTransferencia().catch(() => {});
            // Totais do vendedor voltam junto com a transferência desfeita.
            const pv = await WorldProfile.findOne({ userId: reivindicado.vendedorId }).catch(() => null);
            if (pv) {
                pv.totalVendasSC = Math.max(0, (pv.totalVendasSC || 0) - totalSC);
                pv.totalProdutosVendidos = Math.max(0, (pv.totalProdutosVendidos || 0) - 1);
                pv.updatedAt = new Date();
                await pv.save().catch(() => {});
            }
            throw eComprador;
        }
        transferenciaGravada = true;
        // Crédito ao vendedor + Transaction dos dois lados + negociação.
        // A transferência já foi gravada nas duas casas: falha aqui não
        // estorna a compra (o animal/ovo já mudou de casa) — tenta de
        // novo uma vez e registra o erro, como no mercado de produtos.
        const comprador = await User.findById(compradorId);
        const vendedor = await User.findById(reivindicado.vendedorId);
        const descricaoItem = ehFilhote
            ? `${nomeItem} ${detalhe.sexo === 'femea' ? '(fêmea)' : '(macho)'}`
            : nomeItem;
        for (let tentativa = 0; tentativa < 2; tentativa++) {
            try {
                if (tentativa === 0) await User.updateOne({ _id: reivindicado.vendedorId }, { $inc: { saldo: totalSC } });
                await new Transaction({ userId: comprador._id, tipo: 'Compra Mercado SolidWorld', descricao: `Comprou ${descricaoItem} de ${vendedor.nome}`, valor: -totalSC }).save();
                await new Transaction({ userId: vendedor._id, tipo: 'Venda Mercado SolidWorld', descricao: `Vendeu ${descricaoItem} para ${comprador.nome}`, valor: totalSC }).save();
                break;
            } catch (eTx) {
                console.error('Erro ao creditar/registrar venda de filhote/ovo:', eTx.message);
            }
        }
        try {
            await new WorldMarketTrade({
                listingId: reivindicado._id, produto: reivindicado.produto, categoria: reivindicado.categoria,
                precoUnitarioSC: totalSC, quantidade: 1, totalSC,
                compradorId: comprador._id, vendedorId: vendedor._id, criadoEm: reivindicado.vendidoEm,
                filhote: { especie, sexo: ehFilhote ? detalhe.sexo : null, nome: nomeItem }
            }).save();
        } catch (eTrade) {
            console.error('Erro ao registrar negociação de filhote/ovo:', eTrade.message);
        }
        const dados = serializarMundo(perfilComprador, comprador.saldo, req);
        dados.inventario = serializarInventario(await obterInventarioMundo(compradorId));
        const casaDestinoInfo = {
            x: celulaDestino.x, y: celulaDestino.y, itemId: celulaDestino.itemId,
            nome: info.casaNome,
            total: (celulaDestino.moradores || []).length,
            capacidade: (WORLD_ITEMS[celulaDestino.itemId] || {}).capacidade || 0
        };
        const faltaH = ehFilhote
            ? Math.max(1, Math.ceil((detalhe.adultoEm - Date.now()) / (60 * 60 * 1000)))
            : Math.max(1, Math.ceil(detalhe.restanteMs / (60 * 60 * 1000)));
        return res.json({
            sucesso: true,
            mensagem: ehFilhote
                ? `Você comprou o ${nomeItem.toLowerCase()} ${detalhe.sexo === 'femea' ? '(fêmea)' : '(macho)'} por ${totalSC} SC! Ele já mora no seu ${info.casaNome} e fica adulto em ${faltaH}h — alimente e dê água para preparar o primeiro ciclo.`
                : destinoOvoChocadeira
                ? `Você comprou o ${nomeItem.toLowerCase()} por ${totalSC} SC! Ele está chocando na sua chocadeira e o ${info.nomeFilhote.toLowerCase()} nasce em ${faltaH}h, entrando no seu ${info.casaNome}${casaDestinoInfo.total >= casaDestinoInfo.capacidade ? ' — a casa está lotada, então libere uma vaga para ele entrar ao nascer (sem vaga, ele aguarda na chocadeira sem se perder)' : ''}.`
                : `Você comprou o ${nomeItem.toLowerCase()} por ${totalSC} SC! Ele está chocando no seu ${info.casaNome} e o ${info.nomeFilhote.toLowerCase()} nasce em ${faltaH}h${casaDestinoInfo.total >= casaDestinoInfo.capacidade ? ' — a casa está lotada, então libere uma vaga para ele entrar ao nascer (sem vaga, ele aguarda sem se perder)' : ''}.`,
            totalSC, precoUnitarioSC: totalSC, quantidade: 1,
            novoSaldo: comprador.saldo,
            filhote: ehFilhote ? detalhe : null,
            ovo: ehFilhote ? null : detalhe,
            casa: casaDestinoInfo,
            mundo: dados, inventario: dados.inventario
        });
    } catch (e) {
        console.error('Erro ao comprar filhote/ovo no mercado:', e.message);
        if (!transferenciaGravada) await estornar();
        return res.status(500).json({ sucesso: false, mensagem: transferenciaGravada
            ? 'A compra foi concluída, mas houve um erro ao montar a resposta — atualize a cidade para ver seu novo morador.'
            : 'Erro ao comprar no mercado. Nada foi debitado.' });
    }
}

app.post('/api/world/mercado/comprar', checkAuthenticated, worldTravaColheita, async (req, res) => {
    try {
        const listingId = String(req.body.listingId || '');
        if (!mongoose.Types.ObjectId.isValid(listingId)) return res.status(400).json({ sucesso: false, mensagem: 'Anúncio inválido.' });
        const listing = await WorldListing.findById(listingId);
        if (!listing || listing.status !== 'ativo') return res.status(400).json({ sucesso: false, mensagem: 'Anúncio indisponível (vendido ou cancelado).' });
        if (String(listing.vendedorId) === String(req.session.user.id)) return res.status(400).json({ sucesso: false, mensagem: 'Você não pode comprar o próprio anúncio.' });
        // §47: filhote/ovo fecundado têm transferência própria (casa do
        // comprador, reserva do vendedor, idade/chocagem preservadas).
        // São únicos: quantidade é sempre 1.
        if (listing.categoria === 'filhote' || listing.categoria === 'ovo_fecundado') {
            const qtdPedida = (req.body.quantidade === undefined || req.body.quantidade === null || req.body.quantidade === '')
                ? 1 : parseInt(req.body.quantidade, 10);
            if (!Number.isInteger(qtdPedida) || qtdPedida !== 1) {
                return res.status(400).json({ sucesso: false, mensagem: 'Filhote e ovo fecundado são um só por anúncio — a compra é de 1 por vez.' });
            }
            return worldComprarFilhoteOvo(req, res, listing);
        }
        const world = await obterPerfilMundo(req.session.user.id);
        if (world.suspenso) return res.status(403).json({ sucesso: false, mensagem: 'Sua cidade está suspensa no SolidWorld.' });
        // §68: compra PARCIAL — o comprador escolhe a quantidade (1 até
        // o total da ordem); sem quantidade, compra a ordem inteira
        // (comportamento antigo). O restante continua anunciado.
        const temQuantidade = !(req.body.quantidade === undefined || req.body.quantidade === null || req.body.quantidade === '');
        const quantidade = temQuantidade ? parseInt(req.body.quantidade, 10) : listing.quantidade;
        if (!Number.isInteger(quantidade) || quantidade < 1) {
            return res.status(400).json({ sucesso: false, mensagem: 'Quantidade inválida: escolha pelo menos 1 unidade.' });
        }
        if (quantidade > listing.quantidade) {
            return res.status(400).json({ sucesso: false, mensagem: `Este anúncio só tem ${listing.quantidade} unidade(s) — escolha até ${listing.quantidade}. Nada foi debitado.` });
        }
        // Reivindica as unidades numa única operação condicional: só
        // grava se o anúncio continua ativo E com unidades suficientes
        // (corrida de dois compradores / edição do dono no meio: quem
        // perde recebe recusa clara, sem débito e sem duplicar). O
        // preço cobrado é o do documento REIVINDICADO (preço vigente
        // no momento da compra). Se zerar, a ordem fecha como
        // 'vendido'; se sobrar, continua 'ativo' com o restante.
        const agoraCompra = new Date();
        const reivindicado = await WorldListing.findOneAndUpdate(
            { _id: listing._id, status: 'ativo', quantidade: { $gte: quantidade } },
            [{ $set: {
                quantidade: { $subtract: ['$quantidade', quantidade] },
                status: { $cond: [{ $eq: [{ $subtract: ['$quantidade', quantidade] }, 0] }, 'vendido', 'ativo'] },
                compradorId: { $cond: [{ $eq: [{ $subtract: ['$quantidade', quantidade] }, 0] }, new mongoose.Types.ObjectId(req.session.user.id), '$compradorId'] },
                vendidoEm: { $cond: [{ $eq: [{ $subtract: ['$quantidade', quantidade] }, 0] }, agoraCompra, '$vendidoEm'] }
            } }],
            { new: true });
        if (!reivindicado) {
            const atual = await WorldListing.findById(listing._id);
            return res.status(400).json({ sucesso: false, mensagem: atual && atual.status === 'ativo'
                ? `Quantidade indisponível: restam só ${atual.quantidade} unidade(s) neste anúncio. Atualize o mercado e escolha de novo. Nada foi debitado.`
                : 'Anúncio indisponível (vendido ou cancelado).' });
        }
        const restante = reivindicado.quantidade;
        const totalSC = reivindicado.precoUnitarioSC * quantidade;
        // Débito atômico do comprador; se falhar, devolve as unidades
        // ao anúncio (reabre se esta compra tinha fechado a ordem).
        const debito = await User.updateOne({ _id: req.session.user.id, saldo: { $gte: totalSC } }, { $inc: { saldo: -totalSC } });
        if (!debito.modifiedCount) {
            await WorldListing.updateOne({ _id: reivindicado._id }, { $inc: { quantidade }, $set: { status: 'ativo' } });
            await WorldListing.updateOne(
                { _id: reivindicado._id, compradorId: req.session.user.id },
                { $set: { compradorId: null, vendidoEm: null } });
            return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! ${quantidade} unidade(s) custam ${totalSC} SC (${reivindicado.precoUnitarioSC} SC cada). Nada foi debitado.` });
        }
        await User.updateOne({ _id: reivindicado.vendedorId }, { $inc: { saldo: totalSC } });
        const comprador = await User.findById(req.session.user.id);
        const vendedor = await User.findById(reivindicado.vendedorId);
        const bucket = reivindicado.categoria === 'produto' ? 'produtos' : 'recursos';
        await inventarioCreditar(req.session.user.id, [{ inventario: bucket, chave: reivindicado.produto, quantidade }]);
        await new Transaction({ userId: comprador._id, tipo: 'Compra Mercado SolidWorld', descricao: `Comprou ${quantidade}x ${reivindicado.produto} de ${vendedor.nome}`, valor: -totalSC }).save();
        await new Transaction({ userId: vendedor._id, tipo: 'Venda Mercado SolidWorld', descricao: `Vendeu ${quantidade}x ${reivindicado.produto} para ${comprador.nome}`, valor: totalSC }).save();
        // Registro real da negociação (histórico/velas) na quantidade
        // comprada. Se falhar, a compra já está concluída e paga — só
        // registra o erro, nunca desfaz SC.
        try {
            await new WorldMarketTrade({ listingId: reivindicado._id, produto: reivindicado.produto, categoria: reivindicado.categoria, precoUnitarioSC: reivindicado.precoUnitarioSC, quantidade, totalSC, compradorId: comprador._id, vendedorId: vendedor._id, criadoEm: agoraCompra }).save();
        } catch (eTrade) {
            console.error('Erro ao registrar negociação do mercado:', eTrade.message);
        }
        const worldVendedor = await WorldProfile.findOne({ userId: vendedor._id });
        if (worldVendedor) {
            worldVendedor.totalVendasSC = (worldVendedor.totalVendasSC || 0) + totalSC;
            worldVendedor.totalProdutosVendidos = (worldVendedor.totalProdutosVendidos || 0) + quantidade;
            await worldVendedor.save();
        }
        res.json({
            sucesso: true,
            mensagem: restante > 0
                ? `Você comprou ${quantidade}x ${reivindicado.produto} por ${totalSC} SC (${reivindicado.precoUnitarioSC} SC cada)! Restam ${restante} unidade(s) no anúncio do vendedor.`
                : `Você comprou ${quantidade}x ${reivindicado.produto} por ${totalSC} SC!`,
            totalSC, precoUnitarioSC: reivindicado.precoUnitarioSC, quantidade, restante,
            parcial: restante > 0, novoSaldo: comprador.saldo
        });
    } catch (e) {
        console.error('Erro ao comprar no mercado:', e.message);
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao comprar no mercado.' });
    }
});

app.post('/api/world/mercado/cancelar', checkAuthenticated, async (req, res) => {
    try {
        const listingId = String(req.body.listingId || '');
        if (!mongoose.Types.ObjectId.isValid(listingId)) return res.status(400).json({ sucesso: false, mensagem: 'Anúncio inválido.' });
        const listing = await WorldListing.findById(listingId);
        if (!listing) return res.status(404).json({ sucesso: false, mensagem: 'Anúncio não encontrado.' });
        if (String(listing.vendedorId) !== String(req.session.user.id)) return res.status(403).json({ sucesso: false, mensagem: 'Só o vendedor pode cancelar este anúncio.' });
        if (listing.status !== 'ativo') return res.status(400).json({ sucesso: false, mensagem: 'Só anúncios ativos podem ser cancelados.' });
        // Reivindica o cancelamento numa única operação condicional: se uma
        // compra venceu a corrida, nada é devolvido (sem duplicar unidades).
        const cancelado = await WorldListing.findOneAndUpdate({ _id: listing._id, vendedorId: req.session.user.id, status: 'ativo' }, { $set: { status: 'cancelado' } }, { new: true });
        if (!cancelado) return res.status(400).json({ sucesso: false, mensagem: 'Anúncio indisponível (vendido ou cancelado).' });
        // §47: cancelar filhote/ovo libera a reserva — o filhote continua
        // na casa (vaga dele) e o ovo volta a chocar na casa do vendedor
        // com o tempo restante preservado (prontoEm nunca mudou).
        if (cancelado.categoria === 'filhote' || cancelado.categoria === 'ovo_fecundado') {
            try {
                const perfil = await WorldProfile.findOne({ userId: req.session.user.id });
                if (perfil && worldLimparReservaAnuncio(perfil, cancelado._id)) {
                    perfil.updatedAt = new Date();
                    await perfil.save();
                }
            } catch (eLimpar) { /* reconcilia na próxima carga do perfil */ }
            const infoCancel = worldPrecoSugerido(cancelado.produto);
            const userCancel = await User.findById(req.session.user.id);
            const perfilCancel = await WorldProfile.findOne({ userId: req.session.user.id });
            const dadosCancel = perfilCancel ? serializarMundo(perfilCancel, userCancel ? userCancel.saldo : 0, req) : null;
            if (dadosCancel) dadosCancel.inventario = serializarInventario(await obterInventarioMundo(req.session.user.id));
            return res.json({
                sucesso: true,
                mensagem: cancelado.categoria === 'filhote'
                    ? `Anúncio cancelado. O ${infoCancel.nomeFilhote.toLowerCase()} continua na sua casa, na vaga dele.`
                    : `Anúncio cancelado. O ${infoCancel.nome.toLowerCase()} continua chocando na sua casa, com o tempo restante preservado.`,
                mundo: dadosCancel, inventario: dadosCancel ? dadosCancel.inventario : null
            });
        }
        // Devolve as unidades reservadas ao inventário do vendedor.
        const bucket = cancelado.categoria === 'produto' ? 'produtos' : 'recursos';
        await inventarioCreditar(req.session.user.id, [{ inventario: bucket, chave: cancelado.produto, quantidade: cancelado.quantidade }]);
        res.json({ sucesso: true, mensagem: `Anúncio cancelado. ${cancelado.quantidade}x ${cancelado.produto} devolvidos ao seu inventário.` });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao cancelar o anúncio.' });
    }
});

// =========================================================================
// --- EXPANSÃO SOLIDCOIN WORLD: painel do CEO (isAdmin) ---
// =========================================================================

app.get('/api/admin/world/tesouraria', isAdmin, async (req, res) => {
    try {
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const tesouraria = await obterTesouraria();
        const ultimas = await WorldReward.find({}).sort({ data: -1 }).limit(20).populate('userId', 'nome email').lean();
        res.json({ sucesso: true, tesouraria: {
            saldoAdminSC: admin ? admin.saldo : 0,
            saldoInicial: tesouraria.saldoInicial,
            saldoDisponivel: tesouraria.saldoDisponivel,
            totalDistribuido: tesouraria.totalDistribuido,
            orcamentoTotal: tesouraria.orcamentoTotal,
            orcamentoRestante: tesouraria.orcamentoRestante,
            dropConfigs: tesouraria.dropConfigs || [],
            atualizadoEm: tesouraria.updatedAt
        }, ultimasDistribuicoes: ultimas.map(r => ({ id: r._id, usuario: r.userId ? r.userId.nome : '', email: r.userId ? r.userId.email : '', valor: r.valor, motivo: r.motivo, saldoRestante: r.saldoRestante, data: r.data })) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar a tesouraria.' });
    }
});

app.post('/api/admin/world/tesouraria/orcamento', isAdmin, async (req, res) => {
    try {
        const valor = parseInt(req.body.valor, 10);
        if (!Number.isInteger(valor) || valor < 0) return res.status(400).json({ sucesso: false, mensagem: 'Valor inválido.' });
        const tesouraria = await obterTesouraria();
        if (valor < tesouraria.totalDistribuido) return res.status(400).json({ sucesso: false, mensagem: `O orçamento não pode ser menor que o já distribuído (${tesouraria.totalDistribuido} SC).` });
        const restante = valor - tesouraria.totalDistribuido;
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        const saldoAdmin = admin ? admin.saldo : 0;
        await WorldTreasury.updateOne({ chave: 'ceo' }, { $set: { orcamentoTotal: valor, orcamentoRestante: restante, saldoDisponivel: Math.min(saldoAdmin, restante), updatedAt: new Date() } });
        res.json({ sucesso: true, mensagem: `Orçamento de recompensas definido: ${valor} SC no total (${restante} SC restantes). O SC continua na carteira do CEO — o orçamento é só um teto, não uma transferência.`, orcamentoTotal: valor, orcamentoRestante: restante });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao definir o orçamento.' });
    }
});

app.get('/api/admin/world/recompensas', isAdmin, async (req, res) => {
    try {
        const pagina = Math.max(1, parseInt(req.query.pagina, 10) || 1);
        const limite = Math.min(100, Math.max(1, parseInt(req.query.limite, 10) || 20));
        const total = await WorldReward.countDocuments({});
        const lista = await WorldReward.find({}).sort({ data: -1 }).skip((pagina - 1) * limite).limit(limite).populate('userId', 'nome email').lean();
        res.json({ sucesso: true, pagina, limite, total, totalPaginas: Math.ceil(total / limite), recompensas: lista.map(r => ({ id: r._id, usuario: r.userId ? r.userId.nome : '', email: r.userId ? r.userId.email : '', valor: r.valor, motivo: r.motivo, transacaoId: r.transacaoId, saldoRestante: r.saldoRestante, data: r.data })) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar as recompensas.' });
    }
});

app.get('/api/admin/world/jogadores', isAdmin, async (req, res) => {
    try {
        const perfis = await WorldProfile.find({}).populate('userId', 'nome email saldo').lean();
        const missoesPorUsuario = await WorldPlayerMission.aggregate([
            { $match: { concluida: true } },
            { $group: { _id: '$userId', concluidas: { $sum: 1 } } }
        ]);
        const concluidas = {};
        for (const m of missoesPorUsuario) concluidas[String(m._id)] = m.concluidas;
        res.json({ sucesso: true, jogadores: perfis.filter(p => p.userId).map(p => ({
            userId: p.userId._id, nome: p.userId.nome, email: p.userId.email, saldo: p.userId.saldo,
            level: p.level, xp: p.xp, xpTotal: p.xpTotal, construcoes: p.cells.length,
            missoesConcluidas: concluidas[String(p.userId._id)] || 0,
            totalHarvestedSC: p.totalHarvestedSC || 0, totalVendasSC: p.totalVendasSC || 0,
            suspenso: !!p.suspenso, suspensoMotivo: p.suspensoMotivo || ''
        })) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao listar os jogadores.' });
    }
});

app.get('/api/admin/world/jogador/:userId', isAdmin, async (req, res) => {
    try {
        const uid = String(req.params.userId || '');
        if (!mongoose.Types.ObjectId.isValid(uid)) return res.status(400).json({ sucesso: false, mensagem: 'Usuário inválido.' });
        const user = await User.findById(uid);
        if (!user) return res.status(404).json({ sucesso: false, mensagem: 'Usuário não encontrado.' });
        const world = await WorldProfile.findOne({ userId: uid }).lean();
        const inv = await obterInventarioMundo(uid);
        const transacoes = await Transaction.find({ userId: uid }).sort({ data: -1 }).limit(20).lean();
        const pms = await WorldPlayerMission.find({ userId: uid }).populate('missionId', 'titulo tipo recompensaSC').lean();
        const producoes = await WorldProduction.find({ userId: uid }).sort({ startedAt: -1 }).limit(20).lean();
        const anuncios = await WorldListing.find({ vendedorId: uid }).sort({ criadoEm: -1 }).limit(20).lean();
        res.json({ sucesso: true, jogador: {
            userId: user._id, nome: user.nome, email: user.email, saldo: user.saldo,
            mundo: world ? serializarMundo(world, user.saldo) : null,
            inventario: serializarInventario(inv),
            missoes: pms.map(pm => ({ missionId: pm.missionId ? pm.missionId._id : null, titulo: pm.missionId ? pm.missionId.titulo : '', progresso: pm.progresso, concluida: pm.concluida, recompensaPaga: pm.recompensaPaga })),
            producoes: producoes.map(p => ({ id: p._id, receitaId: p.receitaId, buildingItemId: p.buildingItemId, buildingCellId: p.buildingCellId, status: p.status, startedAt: p.startedAt, finishesAt: p.finishesAt })),
            anuncios: anuncios.map(a => ({ id: a._id, produto: a.produto, quantidade: a.quantidade, precoUnitarioSC: a.precoUnitarioSC, status: a.status, criadoEm: a.criadoEm })),
            transacoes: transacoes.map(t => ({ id: t._id, tipo: t.tipo, descricao: t.descricao, valor: t.valor, data: t.data }))
        } });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o jogador.' });
    }
});

// --- Missões e eventos no Painel do CEO (15/12/2026) ----------------------
// O CEO vê TODAS as missões/eventos (ativos e inativos), edita e cria.
// O motor de objetivos já era parametrizado (tipo + alvo + quantidade):
//   construir/social: alvo { itemId | itemIds, quantidade } — lotes no mapa
//   produzir:         alvo { produto, receitaId, quantidade } — produções
//   colher:           alvo { quantidade } — SC colhidos no total
// Editar nunca paga retroativo nem apaga resgates: WorldPlayerMission
// (recompensaPaga) e contribuicoes/recompensados ficam intactos.
// Recompensa 0 é permitida (missão/evento só de honra/selo, sem SC).
function worldMissaoObjetivoTexto(m) {
    const alvo = m.alvo || {};
    const meta = parseInt(alvo.quantidade, 10) || 0;
    if (m.tipo === 'produzir') return `Produzir ${meta} ${worldNomeProdutoServidor(alvo.produto || '')}`;
    if (m.tipo === 'colher') return `Colher ${meta} SC no total`;
    const ids = alvo.itemIds || (alvo.itemId ? [alvo.itemId] : []);
    const nomes = ids.map(id => (WORLD_ITEMS[id] && WORLD_ITEMS[id].nome) || id).join(' e/ou ');
    return `${m.tipo === 'social' ? 'Social: ter' : 'Ter'} ${meta}× ${nomes}`;
}

// Valida e normaliza os dados de uma missão vindos do Painel do CEO.
// Devolve { erro } ou { dados } prontos para gravar.
function validarMissaoAdmin(body) {
    const b = body || {};
    const titulo = String(b.titulo || '').trim().slice(0, 120);
    if (!titulo) return { erro: 'Título obrigatório.' };
    const descricao = String(b.descricao || '').trim().slice(0, 500);
    const tipo = String(b.tipo || '');
    if (!['construir', 'produzir', 'colher', 'social'].includes(tipo)) return { erro: 'Tipo inválido (construir, produzir, colher ou social).' };
    const recompensaSC = parseInt(b.recompensaSC, 10);
    if (!Number.isInteger(recompensaSC) || recompensaSC < 0 || recompensaSC > 1000000) return { erro: 'Recompensa inválida: informe um valor de 0 a 1.000.000 SC.' };
    const alvoBruto = (b.alvo && typeof b.alvo === 'object') ? b.alvo : {};
    const quantidade = parseInt(alvoBruto.quantidade, 10);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 1000000) return { erro: 'Meta inválida: informe uma quantidade de 1 em diante.' };
    let alvo;
    if (tipo === 'colher') {
        alvo = { quantidade };
    } else if (tipo === 'produzir') {
        const produto = String(alvoBruto.produto || '');
        const receita = Object.values(WORLD_RECIPES).find(r => r.outputs && r.outputs.produtos && r.outputs.produtos[produto] > 0);
        if (!receita) return { erro: 'Produto inválido: escolha um produto que tenha receita de produção.' };
        alvo = { produto, receitaId: receita.id, quantidade };
    } else {
        const idsBrutos = Array.isArray(alvoBruto.itemIds) && alvoBruto.itemIds.length
            ? alvoBruto.itemIds : (alvoBruto.itemId ? [alvoBruto.itemId] : []);
        const ids = [...new Set(idsBrutos.map(id => String(id)))];
        if (!ids.length || ids.length > 4) return { erro: 'Escolha de 1 a 4 construções/itens para o objetivo.' };
        for (const id of ids) {
            if (!WORLD_ITEMS[id]) return { erro: `Item desconhecido no objetivo: ${id}.` };
            // Animais vivem nas casas (não são lotes do mapa): missão de
            // "ter X animais" nunca progrediria contando lotes.
            if (WORLD_ANIMAIS[id]) return { erro: `"${WORLD_ITEMS[id].nome}" é um animal e vive na casa dele — escolha a casa ou outra construção para o objetivo.` };
        }
        alvo = ids.length === 1 ? { itemId: ids[0], quantidade } : { itemIds: ids, quantidade };
    }
    const ativa = b.ativa === undefined ? true : !!b.ativa;
    return { dados: { titulo, descricao, tipo, alvo, recompensaSC, ativa } };
}

// Valida e normaliza os dados de um evento comunitário do Painel do CEO.
function validarEventoAdmin(body) {
    const b = body || {};
    const titulo = String(b.titulo || '').trim().slice(0, 120);
    if (!titulo) return { erro: 'Título obrigatório.' };
    const descricao = String(b.descricao || '').trim().slice(0, 500);
    const produto = String(b.produto || '');
    if (!WORLD_PRODUTO_KEYS.includes(produto)) return { erro: 'Produto do evento inválido.' };
    const metaColetiva = parseInt(b.metaColetiva, 10);
    if (!Number.isInteger(metaColetiva) || metaColetiva < 1 || metaColetiva > 10000000) return { erro: 'Meta coletiva inválida: informe uma quantidade de 1 em diante.' };
    const recompensaSC = parseInt(b.recompensaSC, 10);
    if (!Number.isInteger(recompensaSC) || recompensaSC < 0 || recompensaSC > 1000000) return { erro: 'Recompensa inválida: informe um valor de 0 a 1.000.000 SC por contribuinte.' };
    const recompensaEspecial = String(b.recompensaEspecial || '').trim().toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
    let terminaEm = null;
    if (b.terminaEm) {
        terminaEm = new Date(b.terminaEm);
        if (isNaN(terminaEm.getTime())) return { erro: 'Data de término inválida.' };
    }
    const ativo = b.ativo === undefined ? true : !!b.ativo;
    return { dados: { titulo, descricao, produto, metaColetiva, recompensaSC, recompensaEspecial, terminaEm, ativo } };
}

function serializarMissaoAdmin(m, stats) {
    const s = stats || {};
    return {
        id: m._id, titulo: m.titulo, descricao: m.descricao || '', tipo: m.tipo, alvo: m.alvo,
        objetivo: worldMissaoObjetivoTexto(m), meta: parseInt((m.alvo && m.alvo.quantidade) || 0, 10),
        recompensaSC: m.recompensaSC, ativa: !!m.ativa, criadoEm: m.criadoEm,
        jogadores: s.jogadores || 0, concluidas: s.concluidas || 0, resgatadas: s.resgatadas || 0
    };
}
function serializarEventoAdmin(ev) {
    return {
        id: ev._id, titulo: ev.titulo, descricao: ev.descricao || '', produto: ev.produto,
        produtoNome: worldNomeProdutoServidor(ev.produto),
        metaColetiva: ev.metaColetiva, progressoColetivo: ev.progressoColetivo || 0,
        recompensaSC: ev.recompensaSC, recompensaEspecial: ev.recompensaEspecial || '',
        ativo: !!ev.ativo, terminaEm: ev.terminaEm, criadoEm: ev.criadoEm,
        contribuintes: (ev.contribuicoes || []).length,
        recompensados: (ev.recompensados || []).length,
        recompensasDistribuidas: !!ev.recompensasDistribuidas
    };
}

// Lista TODAS as missões e eventos + catálogo para os formulários do CEO.
app.get('/api/admin/world/missoes', isAdmin, async (req, res) => {
    try {
        await garantirSeedMissoes();
        await garantirSeedEventos();
        const missoes = await WorldMission.find({}).sort({ criadoEm: 1 }).lean();
        const eventos = await WorldEvent.find({}).sort({ criadoEm: 1 }).lean();
        const agg = await WorldPlayerMission.aggregate([
            { $group: { _id: '$missionId', jogadores: { $sum: 1 },
                concluidas: { $sum: { $cond: ['$concluida', 1, 0] } },
                resgatadas: { $sum: { $cond: ['$recompensaPaga', 1, 0] } } } }
        ]);
        const statsPorMissao = {};
        for (const a of agg) statsPorMissao[String(a._id)] = a;
        res.json({ sucesso: true,
            missoes: missoes.map(m => serializarMissaoAdmin(m, statsPorMissao[String(m._id)])),
            eventos: eventos.map(serializarEventoAdmin),
            catalogo: {
                // Construções/itens que ocupam lote no mapa (animais fora:
                // vivem nas casas e não contam como lote).
                itens: Object.entries(WORLD_ITEMS)
                    .filter(([id]) => !WORLD_ANIMAIS[id])
                    .map(([id, item]) => ({ id, nome: item.nome, nivelMin: item.nivelMin }))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                receitas: Object.values(WORLD_RECIPES).map(r => ({
                    produto: Object.keys(r.outputs.produtos)[0], nome: r.nome,
                    receitaId: r.id, predio: r.buildingNome,
                    porUnidade: Object.values(r.outputs.produtos)[0]
                })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                produtos: WORLD_PRODUTO_KEYS.map(k => ({ id: k, nome: worldNomeProdutoServidor(k) }))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            }
        });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao listar as missões.' });
    }
});

app.post('/api/admin/world/missoes', isAdmin, async (req, res) => {
    try {
        const v = validarMissaoAdmin(req.body);
        if (v.erro) return res.status(400).json({ sucesso: false, mensagem: v.erro });
        const missao = await new WorldMission(v.dados).save();
        res.json({ sucesso: true, mensagem: `Missão "${missao.titulo}" criada${missao.ativa ? ' e já aparece na aba Missões dos jogadores' : ' (inativa — ative para aparecer aos jogadores)'}!`, missao: serializarMissaoAdmin(missao.toObject(), null) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao criar a missão.' });
    }
});

// Editar missão (aceita campos parciais: o que não vier fica como está).
// Não apaga resgates nem paga retroativo; desativar só esconde do jogador.
app.post('/api/admin/world/missoes/:id/editar', isAdmin, async (req, res) => {
    try {
        const id = String(req.params.id || '');
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ sucesso: false, mensagem: 'Missão inválida.' });
        const atual = await WorldMission.findById(id).lean();
        if (!atual) return res.status(404).json({ sucesso: false, mensagem: 'Missão não encontrada.' });
        const b = req.body || {};
        const mesclado = {
            titulo: b.titulo !== undefined ? b.titulo : atual.titulo,
            descricao: b.descricao !== undefined ? b.descricao : atual.descricao,
            tipo: b.tipo !== undefined ? b.tipo : atual.tipo,
            alvo: b.alvo !== undefined ? b.alvo : atual.alvo,
            recompensaSC: b.recompensaSC !== undefined ? b.recompensaSC : atual.recompensaSC,
            ativa: b.ativa !== undefined ? b.ativa : atual.ativa
        };
        const v = validarMissaoAdmin(mesclado);
        if (v.erro) return res.status(400).json({ sucesso: false, mensagem: v.erro });
        const missao = await WorldMission.findByIdAndUpdate(id, { $set: v.dados }, { new: true }).lean();
        res.json({ sucesso: true, mensagem: `Missão "${missao.titulo}" atualizada! Quem já resgatou não resgata de novo e nada é pago retroativo.`, missao: serializarMissaoAdmin(missao, null) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao editar a missão.' });
    }
});

app.post('/api/admin/world/eventos', isAdmin, async (req, res) => {
    try {
        const v = validarEventoAdmin(req.body);
        if (v.erro) return res.status(400).json({ sucesso: false, mensagem: v.erro });
        const ev = await new WorldEvent(v.dados).save();
        res.json({ sucesso: true, mensagem: `Evento "${ev.titulo}" criado${ev.ativo ? ' e já aparece na aba Missões dos jogadores' : ' (inativo — ative para aparecer aos jogadores)'}!`, evento: serializarEventoAdmin(ev.toObject()) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao criar o evento.' });
    }
});

// Editar evento (campos parciais). Depois que as recompensas foram
// distribuídas, produto/meta/recompensa/prazo não mudam mais (histórico);
// título/descrição continuam editáveis. Baixar a meta para um valor já
// atingido distribui na próxima contribuição.
app.post('/api/admin/world/eventos/:id/editar', isAdmin, async (req, res) => {
    try {
        const id = String(req.params.id || '');
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ sucesso: false, mensagem: 'Evento inválido.' });
        const atual = await WorldEvent.findById(id).lean();
        if (!atual) return res.status(404).json({ sucesso: false, mensagem: 'Evento não encontrado.' });
        const b = req.body || {};
        const mesclado = {
            titulo: b.titulo !== undefined ? b.titulo : atual.titulo,
            descricao: b.descricao !== undefined ? b.descricao : atual.descricao,
            produto: b.produto !== undefined ? b.produto : atual.produto,
            metaColetiva: b.metaColetiva !== undefined ? b.metaColetiva : atual.metaColetiva,
            recompensaSC: b.recompensaSC !== undefined ? b.recompensaSC : atual.recompensaSC,
            recompensaEspecial: b.recompensaEspecial !== undefined ? b.recompensaEspecial : atual.recompensaEspecial,
            terminaEm: b.terminaEm !== undefined ? b.terminaEm : atual.terminaEm,
            ativo: b.ativo !== undefined ? b.ativo : atual.ativo
        };
        const v = validarEventoAdmin(mesclado);
        if (v.erro) return res.status(400).json({ sucesso: false, mensagem: v.erro });
        if (atual.recompensasDistribuidas) {
            const d = v.dados;
            if (d.produto !== atual.produto || d.metaColetiva !== atual.metaColetiva ||
                d.recompensaSC !== atual.recompensaSC || d.recompensaEspecial !== (atual.recompensaEspecial || '') ||
                String(d.terminaEm || '') !== String(atual.terminaEm || '') || d.ativo) {
                return res.status(400).json({ sucesso: false, mensagem: 'Este evento já distribuiu as recompensas: só título e descrição podem ser editados.' });
            }
        }
        const ev = await WorldEvent.findByIdAndUpdate(id, { $set: v.dados }, { new: true }).lean();
        const metaJaAtingida = ev.ativo && !ev.recompensasDistribuidas && (ev.progressoColetivo || 0) >= ev.metaColetiva;
        res.json({ sucesso: true, mensagem: `Evento "${ev.titulo}" atualizado!${metaJaAtingida ? ' A meta já está atingida: as recompensas saem na próxima contribuição.' : ''}`, evento: serializarEventoAdmin(ev) });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao editar o evento.' });
    }
});

app.post('/api/admin/world/drops', isAdmin, async (req, res) => {
    try {
        const tipo = String(req.body.tipo || '');
        const valor = parseInt(req.body.valor, 10);
        if (!WORLD_DROP_TIPOS.includes(tipo)) return res.status(400).json({ sucesso: false, mensagem: `Tipo inválido. Tipos: ${WORLD_DROP_TIPOS.join(', ')}.` });
        if (!Number.isInteger(valor) || valor < 0) return res.status(400).json({ sucesso: false, mensagem: 'Valor em SC inválido.' });
        const tesouraria = await obterTesouraria();
        const configs = (tesouraria.dropConfigs || []).filter(c => c.tipo !== tipo);
        configs.push({ tipo, valor, ativo: valor > 0, atualizadoEm: new Date() });
        await WorldTreasury.updateOne({ chave: 'ceo' }, { $set: { dropConfigs: configs, updatedAt: new Date() } });
        res.json({ sucesso: true, mensagem: `Drop de "${tipo}" configurado: ${valor} SC por ocorrência. (Tabela de valores — o pagamento em si sempre passa pela tesouraria, com verificação de saldo.)`, dropConfigs: configs });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao configurar o drop.' });
    }
});

app.post('/api/admin/world/suspender', isAdmin, async (req, res) => {
    try {
        const userId = String(req.body.userId || '');
        const motivo = String(req.body.motivo || '');
        const suspender = req.body.suspenso !== false; // suspender=true por padrão; { suspenso: false } reativa
        if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(400).json({ sucesso: false, mensagem: 'Usuário inválido.' });
        const world = await WorldProfile.findOne({ userId });
        if (!world) return res.status(404).json({ sucesso: false, mensagem: 'Este usuário ainda não tem uma cidade.' });
        world.suspenso = suspender;
        world.suspensoMotivo = suspender ? motivo : '';
        world.updatedAt = new Date();
        await world.save();
        res.json({ sucesso: true, mensagem: suspender ? `Cidade suspensa. Motivo: ${motivo || 'decisão do CEO'}.` : 'Cidade reativada.', suspenso: world.suspenso });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao suspender a cidade.' });
    }
});

app.get('/api/admin/world/relatorio', isAdmin, async (req, res) => {
    try {
        const tesouraria = await obterTesouraria();
        const jogadores = await WorldProfile.countDocuments({});
        const producaoAgg = await WorldProfile.aggregate([
            { $group: { _id: null, totalHarvestedSC: { $sum: '$totalHarvestedSC' }, totalVendasSC: { $sum: '$totalVendasSC' }, totalProdutosVendidos: { $sum: '$totalProdutosVendidos' }, totalContribuido: { $sum: '$totalContribuido' } } }
        ]);
        const vendasMercado = await WorldListing.aggregate([
            { $match: { status: 'vendido' } },
            { $group: { _id: null, vendas: { $sum: 1 }, volumeSC: { $sum: { $multiply: ['$precoUnitarioSC', '$quantidade'] } } } }
        ]);
        const missoesConcluidas = await WorldPlayerMission.countDocuments({ concluida: true });
        const producoesColetadas = await WorldProduction.countDocuments({ status: 'coletado' });
        const anunciosAtivos = await WorldListing.countDocuments({ status: 'ativo' });
        const eventosAtivos = await WorldEvent.countDocuments({ ativo: true });
        res.json({ sucesso: true, relatorio: {
            jogadores,
            scDistribuido: tesouraria.totalDistribuido || 0,
            saldoTesourariaDisponivel: tesouraria.saldoDisponivel || 0,
            vendasMercado: { quantidade: (vendasMercado[0] && vendasMercado[0].vendas) || 0, volumeSC: (vendasMercado[0] && vendasMercado[0].volumeSC) || 0 },
            anunciosAtivos,
            missoesConcluidas,
            producaoTotalSC: (producaoAgg[0] && producaoAgg[0].totalHarvestedSC) || 0,
            producoesColetadas,
            vendasProdutosSC: (producaoAgg[0] && producaoAgg[0].totalVendasSC) || 0,
            totalProdutosVendidos: (producaoAgg[0] && producaoAgg[0].totalProdutosVendidos) || 0,
            totalContribuidoEventos: (producaoAgg[0] && producaoAgg[0].totalContribuido) || 0,
            eventosAtivos
        } });
    } catch (e) {
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao gerar o relatório.' });
    }
});

// =========================================================================
// --- ROTAS DO MARKETPLACE NFT + MINT VIA PIX EFÍ + BLOCKCHAIN CELO ---
// =========================================================================

app.get('/api/admin/nft-configs', isAdmin, async (req, res) => {
    try {
        let settings = await SysSettings.findOne();
        res.json({ sucesso: true, prices: settings.nftPrices });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/nft-configs', isAdmin, async (req, res) => {
    try {
        let settings = await SysSettings.findOne() || new SysSettings();
        settings.nftPrices = { ...settings.nftPrices, ...req.body.prices };
        await settings.save();
        res.json({ sucesso: true, mensagem: "Preços de Mintagem atualizados!" });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/nft-templates', isAdmin, async (req, res) => {
    try {
        const { imageUrl, metadataJson } = req.body;
        const metadata = JSON.parse(metadataJson);
        
        let cleanImg = (imageUrl || '').trim();
        if (cleanImg.startsWith('ipfs://')) cleanImg = cleanImg.replace('ipfs://', 'https://ipfs.io/ipfs/');
        if (cleanImg) metadata.image = cleanImg;

        const rarityAttr = metadata.attributes.find(a => a.trait_type === "Classificação" || a.trait_type === "Rarity");
        const rarity = rarityAttr ? rarityAttr.value : "Comum";

        const novoTemplate = await new NftTemplate({ imageUrl: cleanImg || imageUrl, metadata, rarity, ativo: true }).save();
        novoTemplate.tokenUri = `https://www.solidcoincommunity.com/api/nfts/metadata/${novoTemplate._id}.json`;
        await novoTemplate.save();

        res.json({ sucesso: true, mensagem: "NFT adicionado ao catálogo para Mintagem!" });
    } catch(e) { res.status(400).json({ sucesso: false, mensagem: "Erro. Verifique se o JSON é válido." }); }
});

app.post('/api/admin/nft-importar-ipfs', isAdmin, async (req, res) => {
    try {
        const { ipfsUrl, qtd } = req.body;
        const quantidade = parseInt(qtd);

        if (!ipfsUrl || !quantidade || quantidade <= 0) {
            return res.status(400).json({ sucesso: false, mensagem: "Forneça o Link da Pasta do Pinata e a quantidade de NFTs." });
        }

        let rawFolder = ipfsUrl.trim();
        if (rawFolder.endsWith('/')) rawFolder = rawFolder.slice(0, -1);

        let baseUrl = rawFolder;
        if (baseUrl.startsWith('ipfs://')) {
            baseUrl = baseUrl.replace('ipfs://', 'https://ipfs.io/ipfs/');
        }

        let importados = 0;
        let erros = 0;

        for (let i = 1; i <= quantidade; i++) {
            try {
                const jsonGatewayUrl = `${baseUrl}/${i}.json`;
                const response = await fetch(jsonGatewayUrl);
                if (!response.ok) {
                    erros++;
                    continue;
                }

                const metadata = await response.json();
                
                let imgUrl = metadata.image || '';
                if (imgUrl.startsWith('ipfs://')) {
                    imgUrl = imgUrl.replace('ipfs://', 'https://ipfs.io/ipfs/');
                }
                if (imgUrl) metadata.image = imgUrl;

                const rarityAttr = metadata.attributes.find(a => a.trait_type === "Classificação" || a.trait_type === "Rarity");
                const rarity = rarityAttr ? rarityAttr.value : "Comum";

                const novoTemplate = await new NftTemplate({ imageUrl: imgUrl, metadata, rarity, ativo: true }).save();
                novoTemplate.tokenUri = `https://www.solidcoincommunity.com/api/nfts/metadata/${novoTemplate._id}.json`;
                await novoTemplate.save();

                importados++;
            } catch (errLoop) {
                erros++;
            }
        }

        res.json({ sucesso: true, mensagem: `Importação concluída! Sucesso: ${importados} NFTs. Erros: ${erros}.` });
    } catch(e) { 
        res.status(500).json({ sucesso: false, mensagem: "Erro no servidor ao tentar importar do IPFS." }); 
    }
});

app.get('/api/admin/nft-templates', isAdmin, async (req, res) => {
    try {
        const templates = await NftTemplate.find().lean();
        const itemsMintados = await NftItem.find().populate('ownerId', 'nome email').lean();

        const templatesComProprietario = templates.map(t => {
            const item = itemsMintados.find(i => 
                (i.templateId && i.templateId.toString() === t._id.toString()) || 
                (i.metadata && t.metadata && i.metadata.name === t.metadata.name)
            );
            let donoNome = "Disponível (Não Mintado)";
            let donoEmail = "";
            let jaMintado = false;

            if (item && item.ownerId) {
                jaMintado = true;
                donoNome = item.ownerId.nome;
                donoEmail = item.ownerId.email;
            } else if (t.ativo === false) {
                jaMintado = true;
                donoNome = "Mintado na Blockchain Celo (Retirado da Plataforma)";
            }

            return {
                ...t,
                jaMintado,
                donoNome,
                donoEmail
            };
        });

        res.json({ sucesso: true, templates: templatesComProprietario });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.delete('/api/admin/nft-templates/:id', isAdmin, async (req, res) => {
    try {
        await NftTemplate.findByIdAndDelete(req.params.id);
        res.json({ sucesso: true, mensagem: "NFT removido do catálogo." });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.get('/api/nfts/disponiveis', checkAuthenticated, async (req, res) => {
    try {
        const itensMintados = await NftItem.find({}).select('templateId metadata.name').lean();
        const idsMintados = itensMintados.map(i => i.templateId ? i.templateId.toString() : null).filter(Boolean);
        const nomesMintados = itensMintados.map(i => i.metadata && i.metadata.name ? i.metadata.name : null).filter(Boolean);

        if (idsMintados.length > 0 || nomesMintados.length > 0) {
            await NftTemplate.updateMany(
                { 
                    $or: [
                        { _id: { $in: idsMintados } }, 
                        { 'metadata.name': { $in: nomesMintados } }
                    ], 
                    ativo: true 
                },
                { $set: { ativo: false } }
            );
        }

        const templates = await NftTemplate.find({ 
            ativo: true,
            _id: { $nin: idsMintados },
            'metadata.name': { $nin: nomesMintados }
        });
        const settings = await SysSettings.findOne();
        const prices = settings.nftPrices;
        res.json({ sucesso: true, templates, prices });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfts/mintar', checkAuthenticated, async (req, res) => {
    try {
        const { templateId } = req.body;
        const template = await NftTemplate.findById(templateId);
        
        if (!template) {
            return res.status(404).json({ sucesso: false, mensagem: "NFT não encontrado." });
        }

        const jaExiste = await NftItem.findOne({
            $or: [
                { templateId: template._id },
                { 'metadata.name': template.metadata.name }
            ]
        });

        if (!template.ativo || jaExiste) {
            await NftTemplate.updateMany({ 'metadata.name': template.metadata.name }, { $set: { ativo: false } });
            return res.status(400).json({ sucesso: false, mensagem: "Este NFT é único e já foi adquirido por outro usuário!" });
        }

        const settings = await SysSettings.findOne();
        const price = settings.nftPrices[template.rarity];

        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });

        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (price > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Saldo bloqueado pelo vesting! Saldo livre disponível: ${limiteDisponivel.toFixed(2)} SC.` });

        user.saldo -= price;
        admin.saldo += price;

        const maxBatteryAttr = template.metadata.attributes.find(a => a.trait_type === "Carga Máxima de Bateria");
        const maxBattery = maxBatteryAttr ? maxBatteryAttr.value : 100;

        const linkJsonBanco = `https://www.solidcoincommunity.com/api/nfts/metadata/${template._id}.json`;
        const metadataComImagem = { ...template.metadata, image: template.imageUrl };

        const newItem = new NftItem({
            templateId: template._id,
            ownerId: user._id,
            imageUrl: template.imageUrl,
            tokenUri: linkJsonBanco,
            metadata: metadataComImagem,
            mintPrice: price,
            battery: maxBattery
        });

        await Promise.all([
            user.save(), 
            admin.save(), 
            NftTemplate.updateMany({ $or: [{ _id: template._id }, { 'metadata.name': template.metadata.name }] }, { $set: { ativo: false } }),
            newItem.save(),
            new Transaction({ userId: user._id, tipo: 'Mint NFT', descricao: template.metadata.name, valor: -price }).save(),
            new Transaction({ userId: admin._id, tipo: 'Venda NFT (Mint)', descricao: `Para ${user.nome}`, valor: price }).save()
        ]);

        res.json({ sucesso: true, mensagem: `Você mintou o NFT exclusivo ${template.metadata.name} na plataforma! Agora você pode usá-lo aqui ou enviá-lo para a Blockchain Celo no seu Inventário.` });
    } catch(e) { res.status(500).json({ sucesso: false, mensagem: "Erro ao mintar NFT." }); }
});

app.post('/api/nfts/mintar-pix', checkAuthenticated, async (req, res) => {
    try {
        const { templateId } = req.body;
        const template = await NftTemplate.findById(templateId);

        if (!template) {
            return res.status(404).json({ sucesso: false, mensagem: "NFT não encontrado." });
        }

        const jaExiste = await NftItem.findOne({
            $or: [
                { templateId: template._id },
                { 'metadata.name': template.metadata.name }
            ]
        });

        if (!template.ativo || jaExiste) {
            await NftTemplate.updateMany({ 'metadata.name': template.metadata.name }, { $set: { ativo: false } });
            return res.status(400).json({ sucesso: false, mensagem: "Este NFT é único e já foi adquirido por outro usuário!" });
        }

        const settings = await SysSettings.findOne() || new SysSettings();
        const priceSC = settings.nftPrices[template.rarity] || 1600;
        const scRate = settings.scPorReal || 500;
        const valorReais = Math.max(1, parseFloat((priceSC / scRate).toFixed(2)));

        const user = await User.findById(req.session.user.id);

        const bodyCob = {
            calendario: { expiracao: 3600 },
            valor: { original: valorReais.toFixed(2) },
            chave: process.env.EFI_PIX_KEY,
            solicitacaoPagador: `Mint NFT ${template.metadata.name} - SolidCoin`
        };

        const cobResponse = await efipayPF.pixCreateImmediateCharge({}, bodyCob);
        const qrCodeResponse = await efipayPF.pixGenerateQRCode({ id: cobResponse.loc.id });

        await new NftPixOrder({
            userId: user._id,
            nomeUsuario: user.nome,
            emailUsuario: user.email,
            templateId: template._id,
            nftName: template.metadata.name,
            precoSC: priceSC,
            valorReais: valorReais,
            txId: cobResponse.txid,
            status: 'Pendente'
        }).save();

        res.json({
            sucesso: true,
            mensagem: "Cobrança Pix para Mintagem gerada com sucesso!",
            pixCopiaECola: qrCodeResponse.qrcode,
            imagemQrcode: qrCodeResponse.imagemQrcode,
            txid: cobResponse.txid,
            valorReais: valorReais,
            precoSC: priceSC,
            nftName: template.metadata.name
        });
    } catch (error) {
        console.error("Erro ao gerar Pix para Mint NFT:", error);
        res.status(500).json({ sucesso: false, mensagem: "Erro ao gerar cobrança Pix na Efí para este NFT." });
    }
});

app.post('/api/nfts/mintar-blockchain', checkAuthenticated, async (req, res) => {
    try {
        const { nftId, walletAddress } = req.body;
        if (!walletAddress) {
            return res.status(400).json({ sucesso: false, mensagem: "Conecte sua carteira MetaMask primeiro." });
        }

        if (!nftAdminWallet || !solidNftContract || !slcContract) {
            return res.status(500).json({ sucesso: false, mensagem: "Carteira Admin Celo não configurada no servidor. Adicione NFT_ADMIN_PRIVATE_KEY no Render." });
        }

        const { ethers } = require('ethers');
        const enderecoLimpo = walletAddress.trim();
        const isAddrValid = ethers.isAddress ? ethers.isAddress(enderecoLimpo) : ethers.utils.isAddress(enderecoLimpo);
        if (!isAddrValid) {
            return res.status(400).json({ sucesso: false, mensagem: "Endereço da carteira Celo inválido." });
        }

        const adminRealDoContrato = await solidNftContract.adminWallet();
        if (nftAdminWallet.address.toLowerCase() !== adminRealDoContrato.toLowerCase()) {
            return res.status(400).json({
                sucesso: false,
                mensagem: `A carteira configurada no servidor (${nftAdminWallet.address}) não é a criadora do contrato SolidNFT (${adminRealDoContrato}). No painel do Render (Environment), cole as 12 palavras (ou Chave Privada) da carteira ${adminRealDoContrato} dentro da variável NFT_ADMIN_PRIVATE_KEY.`
            });
        }

        const nft = await NftItem.findOne({ _id: nftId, ownerId: req.session.user.id });
        if (!nft) {
            return res.status(404).json({ sucesso: false, mensagem: "NFT não encontrado no seu inventário." });
        }
        if (nft.isForSale) {
            return res.status(400).json({ sucesso: false, mensagem: "Cancele a venda do NFT no mercado antes de enviá-lo para a Blockchain." });
        }

        const rarityAttr = nft.metadata && nft.metadata.attributes 
            ? nft.metadata.attributes.find(a => a.trait_type === "Classificação" || a.trait_type === "Rarity")
            : null;
        let rarity = rarityAttr ? String(rarityAttr.value).trim() : "Comum";
        if (rarity === "Lendário") rarity = "Lendario";

        const precosContrato = {
            Comum: "1600",
            Incomum: "3200",
            Raro: "8000",
            Lendario: "16000"
        };
        const precoStr = precosContrato[rarity] || "1600";

        const parseUnitsFn = ethers.parseUnits ? ethers.parseUnits : ethers.utils.parseUnits;
        const precoWei = parseUnitsFn(precoStr, 18);

        const allowanceAtual = await slcContract.allowance(enderecoLimpo, SOLIDNFT_CELO_ADDRESS);
        const temAllowance = (typeof allowanceAtual === 'bigint') 
            ? (allowanceAtual >= precoWei) 
            : allowanceAtual.gte(precoWei);

        if (!temAllowance) {
            return res.status(400).json({
                sucesso: false,
                precisaApprove: true,
                precoRequerido: precoStr,
                mensagem: `Autorize primeiro o contrato SolidNFT na sua MetaMask para validar o envio de ${precoStr} SLC.`
            });
        }

        const saldoSlcUsuario = await slcContract.balanceOf(enderecoLimpo);
        const temSaldoOnChain = (typeof saldoSlcUsuario === 'bigint')
            ? (saldoSlcUsuario >= precoWei)
            : saldoSlcUsuario.gte(precoWei);

        if (!temSaldoOnChain) {
            const diferencaWei = (typeof saldoSlcUsuario === 'bigint')
                ? (precoWei - saldoSlcUsuario)
                : precoWei.sub(saldoSlcUsuario);
            
            const txFunding = await slcContract.transfer(enderecoLimpo, diferencaWei);
            await txFunding.wait();
        }

        let templateDoc = null;
        if (nft.templateId) {
            templateDoc = await NftTemplate.findById(nft.templateId);
        }
        if (!templateDoc && nft.metadata && nft.metadata.name) {
            templateDoc = await NftTemplate.findOne({ 'metadata.name': nft.metadata.name });
        }

        const imgFinal = nft.imageUrl || (templateDoc ? templateDoc.imageUrl : '');
        const metadataAtualizado = { ...nft.metadata, image: imgFinal };

        if (!templateDoc) {
            templateDoc = await new NftTemplate({
                imageUrl: imgFinal,
                metadata: metadataAtualizado,
                rarity: rarity,
                ativo: false
            }).save();
        } else {
            templateDoc.ativo = false;
            if (imgFinal) templateDoc.imageUrl = imgFinal;
            templateDoc.metadata = { ...templateDoc.metadata, image: templateDoc.imageUrl };
            templateDoc.markModified('metadata');
            await templateDoc.save();
        }

        const hostUrl = `${req.protocol}://${req.get('host')}`;
        const linkExato = `${hostUrl}/api/nfts/metadata/${templateDoc._id}.json`;

        let txMint;
        if (rarity === "Lendario") {
            txMint = await solidNftContract.adminMintLendario(enderecoLimpo, linkExato);
        } else if (rarity === "Raro") {
            txMint = await solidNftContract.adminMintRaro(enderecoLimpo, linkExato);
        } else if (rarity === "Incomum") {
            txMint = await solidNftContract.adminMintIncomum(enderecoLimpo, linkExato);
        } else {
            txMint = await solidNftContract.adminMintComum(enderecoLimpo, linkExato);
        }

        await txMint.wait();

        await NftItem.findByIdAndDelete(nft._id);

        await new Transaction({
            userId: req.session.user.id,
            tipo: 'Mint NFT na Blockchain (Celo)',
            descricao: `${nft.metadata.name} -> Carteira ${enderecoLimpo.slice(0, 6)}...${enderecoLimpo.slice(-4)}`,
            valor: 0
        }).save();

        res.json({
            sucesso: true,
            txHash: txMint.hash,
            tokenUri: linkExato,
            mensagem: `🎉 Sucesso! O ${nft.metadata.name} foi mintado oficialmente na Blockchain Celo com o JSON e a Imagem do seu banco de dados e retirado da plataforma!`
        });
    } catch (err) {
        console.error("Erro ao mintar NFT na Blockchain Celo:", err);
        const detalhe = err.shortMessage || err.reason || err.message || "Falha na transação Web3.";
        res.status(500).json({
            sucesso: false,
            mensagem: `Erro ao mintar na Blockchain Celo: ${detalhe}`
        });
    }
});

app.get('/api/nfts/meus', checkAuthenticated, async (req, res) => {
    try {
        const nfts = await NftItem.find({ ownerId: req.session.user.id }).sort({ mintDate: -1 });
        res.json({ sucesso: true, nfts });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfts/equipar', checkAuthenticated, async (req, res) => {
    try {
        const { nftId } = req.body;
        const nft = await NftItem.findOne({ _id: nftId, ownerId: req.session.user.id });
        if (!nft) return res.status(404).json({ sucesso: false, mensagem: "NFT não encontrado na sua carteira." });
        if (nft.isForSale) return res.status(400).json({ sucesso: false, mensagem: "Você não pode equipar um NFT que está à venda." });

        await NftItem.updateMany({ ownerId: req.session.user.id, isEquipped: true }, { $set: { isEquipped: false } });
        
        nft.isEquipped = true;
        nft.lastFarmDate = Date.now();
        await nft.save();

        res.json({ sucesso: true, mensagem: "NFT equipado com sucesso no seu perfil!" });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfts/desequipar', checkAuthenticated, async (req, res) => {
    try {
        const { nftId } = req.body;
        const nft = await NftItem.findOne({ _id: nftId, ownerId: req.session.user.id });
        if (!nft) return res.status(404).json({ sucesso: false, mensagem: "NFT não encontrado na sua carteira." });

        nft.isEquipped = false;
        await nft.save();

        res.json({ sucesso: true, mensagem: "NFT retirado do perfil com sucesso! Agora você pode vendê-lo, equipar outro ou enviá-lo para a Blockchain." });
    } catch(e) { res.status(500).json({ sucesso: false, mensagem: "Erro ao desequipar NFT." }); }
});

app.post('/api/nfts/vender', checkAuthenticated, async (req, res) => {
    try {
        const { nftId, price } = req.body;
        const priceNum = parseFloat(price);

        const nft = await NftItem.findOne({ _id: nftId, ownerId: req.session.user.id });
        if (!nft) return res.status(404).json({ sucesso: false, mensagem: "NFT não encontrado." });
        
        if (nft.isEquipped) return res.status(400).json({ sucesso: false, mensagem: "Desequipe o NFT do seu perfil primeiro." });
        if (priceNum < nft.mintPrice) return res.status(400).json({ sucesso: false, mensagem: `O sistema protege o valor. Mínimo: ${nft.mintPrice} SC.` });

        nft.isForSale = true;
        nft.salePrice = priceNum;
        await nft.save();

        res.json({ sucesso: true, mensagem: "NFT listado no Marketplace com sucesso!" });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfts/cancelar-venda', checkAuthenticated, async (req, res) => {
    try {
        const nft = await NftItem.findOne({ _id: req.body.nftId, ownerId: req.session.user.id });
        if (!nft) return res.status(404).json({ sucesso: false });
        nft.isForSale = false; nft.salePrice = 0; await nft.save();
        res.json({ sucesso: true, mensagem: "Venda cancelada." });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.get('/api/nfts/marketplace', checkAuthenticated, async (req, res) => {
    try {
        const nfts = await NftItem.find({ isForSale: true, ownerId: { $ne: req.session.user.id } }).populate('ownerId', 'nome');
        res.json({ sucesso: true, nfts });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfts/comprar', checkAuthenticated, async (req, res) => {
    try {
        const { nftId } = req.body;
        const nft = await NftItem.findById(nftId);
        
        if (!nft || !nft.isForSale) return res.status(400).json({ sucesso: false, mensagem: "NFT não disponível." });
        if (nft.ownerId.toString() === req.session.user.id) return res.status(400).json({ sucesso: false, mensagem: "Você já é o dono." });

        const comprador = await User.findById(req.session.user.id);
        const vendedor = await User.findById(nft.ownerId);
        
        const limiteDisponivel = await calcularLimiteSaque(comprador._id, comprador.saldo, comprador.email);
        if (nft.salePrice > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Saldo livre disponível: ${limiteDisponivel.toFixed(2)} SC.` });

        comprador.saldo -= nft.salePrice; vendedor.saldo += nft.salePrice;
        
        nft.ownerId = comprador._id;
        nft.isForSale = false;
        nft.isEquipped = false;
        nft.salePrice = 0;

        await Promise.all([
            comprador.save(), vendedor.save(), nft.save(),
            new Transaction({ userId: comprador._id, tipo: 'Compra NFT (Mercado)', descricao: nft.metadata.name, valor: -nft.salePrice }).save(),
            new Transaction({ userId: vendedor._id, tipo: 'Venda NFT (Mercado)', descricao: `Para ${comprador.nome}`, valor: nft.salePrice }).save()
        ]);

        res.json({ sucesso: true, mensagem: "NFT comprado com sucesso!" });
    } catch(e) { res.status(500).json({ sucesso: false, mensagem: "Erro na compra." }); }
});

app.post('/api/nfts/recarregar', checkAuthenticated, async (req, res) => {
    try {
        const { nftId } = req.body;
        const nft = await NftItem.findOne({ _id: nftId, ownerId: req.session.user.id });
        
        if (!nft) return res.status(404).json({ sucesso: false, mensagem: "NFT não encontrado." });

        const maxBatteryAttr = nft.metadata.attributes.find(a => a.trait_type === "Carga Máxima de Bateria");
        const maxBattery = maxBatteryAttr ? parseFloat(maxBatteryAttr.value) : 100;

        if (nft.battery >= maxBattery) {
            return res.status(400).json({ sucesso: false, mensagem: "A bateria do NFT já está completamente carregada!" });
        }

        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });

        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (CUSTO_RECARGA_NFT > limiteDisponivel) {
            return res.status(400).json({ sucesso: false, mensagem: `Saldo livre insuficiente. Custa ${CUSTO_RECARGA_NFT} SC para recarregar.` });
        }

        user.saldo -= CUSTO_RECARGA_NFT;
        if (admin) admin.saldo += CUSTO_RECARGA_NFT;
        
        nft.battery = maxBattery;

        const promessas = [
            user.save(), nft.save(),
            new Transaction({ userId: user._id, tipo: 'Recarga Bateria NFT', descricao: nft.metadata.name, valor: -CUSTO_RECARGA_NFT }).save()
        ];
        
        if (admin) {
            promessas.push(admin.save());
            promessas.push(new Transaction({ userId: admin._id, tipo: 'Taxa Recarga NFT', descricao: `De ${user.nome}`, valor: CUSTO_RECARGA_NFT }).save());
        }

        await Promise.all(promessas);

        res.json({ sucesso: true, mensagem: `⚡ Bateria do NFT recarregada para 100% com sucesso!` });
    } catch(e) { res.status(500).json({ sucesso: false, mensagem: "Erro ao recarregar a bateria." }); }
});

// =========================================================================

app.post('/api/links-referencia/acessar', checkAuthenticated, async (req, res) => {
    try {
        const TAXA_ACESSO = 10;
        const user = await User.findById(req.session.user.id);
        
        if (!user) return res.status(404).json({ sucesso: false, mensagem: "Usuário não encontrado." });
        if (user.saldo < TAXA_ACESSO) return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente! Você precisa de ${TAXA_ACESSO} SolidCoins para abrir a página de links.` });

        if (user.email !== ADMIN_EMAIL) {
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            user.saldo -= TAXA_ACESSO;
            const promises = [user.save(), new Transaction({ userId: user._id, tipo: 'Acesso Página de Links', descricao: 'Desbloqueio de Links de Referência', valor: -TAXA_ACESSO }).save()];
            if (admin) {
                admin.saldo += TAXA_ACESSO;
                promises.push(admin.save());
                promises.push(new Transaction({ userId: admin._id, tipo: 'Recebimento Acesso Links', descricao: `Pago por ${user.nome}`, valor: TAXA_ACESSO }).save());
            }
            await Promise.all(promises);
        } else {
            await new Transaction({ userId: user._id, tipo: 'Teste Acesso Links (CEO)', descricao: 'Acesso administrativo aos links', valor: 0 }).save();
        }

        const links = await ReferralLink.find({}).sort({ data: -1 });
        res.json({ sucesso: true, mensagem: "✅ Acesso liberado! Foram descontadas 10 SolidCoins.", novoSaldo: user.saldo, links: links });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao liberar página de links." }); }
});

app.get('/api/admin/links-referencia', isAdmin, async (req, res) => {
    try {
        const links = await ReferralLink.find({}).sort({ data: -1 });
        res.json({ sucesso: true, links });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao listar links." }); }
});

app.post('/api/admin/links-referencia/adicionar', isAdmin, async (req, res) => {
    try {
        const { titulo, descricao, url } = req.body;
        if (!titulo || !url || !url.startsWith('http')) return res.status(400).json({ sucesso: false, mensagem: "Preencha o título e uma URL válida." });
        await new ReferralLink({ titulo: titulo.trim(), descricao: (descricao || '').trim(), url: url.trim() }).save();
        res.json({ sucesso: true, mensagem: "✅ Link de referência cadastrado com sucesso!" });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao cadastrar link." }); }
});

app.delete('/api/admin/links-referencia/excluir/:id', isAdmin, async (req, res) => {
    try {
        await ReferralLink.findByIdAndDelete(req.params.id);
        res.json({ sucesso: true, mensagem: "🗑️ Link removido com sucesso!" });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao remover link." }); }
});

app.post('/api/indicacao/resgatar', checkAuthenticated, async (req, res) => {
    try {
        const { codigo } = req.body;
        const user = await User.findById(req.session.user.id);
        if (user.indicadoPor || user.codigoIndicacao === codigo.toUpperCase()) return res.status(400).json({ sucesso: false, mensagem: "Código inválido ou já utilizado." });
        
        const referrer = await User.findOne({ codigoIndicacao: codigo.toUpperCase() });
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        if (!referrer || !admin) return res.status(400).json({ sucesso: false, mensagem: "Código não encontrado." });

        const isCeoReferrer = referrer.email === ADMIN_EMAIL;
        const custoAdmin = isCeoReferrer ? 250 : 500;

        if (admin.saldo < custoAdmin) return res.status(400).json({ sucesso: false, mensagem: "Saldo do sistema indisponível." });

        user.indicadoPor = referrer._id;
        user.saldo += 250;
        admin.saldo -= custoAdmin;

        if (isCeoReferrer) {
            await Promise.all([
                user.save(),
                admin.save(),
                new Transaction({ userId: user._id, tipo: 'Bônus de Boas-Vindas', descricao: `Código de ${referrer.nome}`, valor: 250 }).save(),
                new Transaction({ userId: admin._id, tipo: 'Pagamento Indicação', descricao: `Bônus Boas-Vindas para ${user.nome}`, valor: -250 }).save()
            ]);
        } else {
            referrer.saldo += 250;
            await Promise.all([
                user.save(),
                referrer.save(),
                admin.save(),
                new Transaction({ userId: user._id, tipo: 'Bônus de Boas-Vindas', descricao: `Código de ${referrer.nome}`, valor: 250 }).save(),
                new Transaction({ userId: referrer._id, tipo: 'Bônus de Indicação', descricao: `Você convidou ${user.nome}`, valor: 250 }).save(),
                new Transaction({ userId: admin._id, tipo: 'Pagamento Indicação', descricao: `Para ${referrer.nome} e ${user.nome}`, valor: -500 }).save()
            ]);
        }
        res.json({ sucesso: true, mensagem: "Bônus de 250 SC resgatado com sucesso!", novoSaldo: user.saldo });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfc/gerar-meu-token', checkAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.session.user.id);
        if (!user.nfcToken || user.nfcToken === '') {
            user.nfcToken = 'SOLID-' + crypto.randomBytes(4).toString('hex').toUpperCase();
            await user.save();
        }
        res.json({ sucesso: true, token: user.nfcToken, mensagem: "Seu Token NFC foi gerado!" });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfc/solicitar-cartao', checkAuthenticated, async (req, res) => {
    try {
        const { endereco } = req.body;
        if (!endereco || endereco.trim().length < 5) return res.status(400).json({ sucesso: false, mensagem: "Endereço inválido." });

        const CUSTO_CARTAO = 1600;
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });

        if (user.saldo < CUSTO_CARTAO) return res.status(400).json({ sucesso: false, mensagem: "Saldo insuficiente." });

        const tokenExclusivo = 'SOLID-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        user.saldo -= CUSTO_CARTAO; admin.saldo += CUSTO_CARTAO; user.nfcToken = tokenExclusivo; 

        const novoPedido = new NfcOrder({ userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, enderecoEntrega: endereco, nfcToken: tokenExclusivo, status: 'Pendente' });

        await Promise.all([
            user.save(), admin.save(), novoPedido.save(),
            new Transaction({ userId: user._id, tipo: 'Emissão Cartão NFC', descricao: `Cartão SolidCoin Exclusivo`, valor: -CUSTO_CARTAO }).save(),
            new Transaction({ userId: admin._id, tipo: 'Venda Cartão NFC', descricao: `Para ${user.nome}`, valor: CUSTO_CARTAO }).save()
        ]);
        res.json({ sucesso: true, mensagem: "Cartão Solicitado com Sucesso!", novoSaldo: user.saldo });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfc/transferir-aproximacao', checkAuthenticated, async (req, res) => {
    try {
        const { nfcTokenDestino, valor } = req.body;
        const valorNum = parseFloat(valor);
        if (!nfcTokenDestino || !valorNum || valorNum <= 0) return res.status(400).json({ sucesso: false, mensagem: "Inválido." });

        const remetente = await User.findById(req.session.user.id);
        const destinatario = await User.findOne({ nfcToken: nfcTokenDestino });

        if (!destinatario) return res.status(404).json({ sucesso: false, mensagem: "Cartão NFC não reconhecido." });
        if (remetente._id.toString() === destinatario._id.toString()) return res.status(400).json({ sucesso: false, mensagem: "Não pode enviar para si mesmo." });
        
        const limiteDisponivel = await calcularLimiteSaque(remetente._id, remetente.saldo, remetente.email);
        if (valorNum > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Saldo bloqueado pelo vesting de Sócio. Disponível: ${limiteDisponivel.toFixed(2)} SC.` });

        remetente.saldo -= valorNum; destinatario.saldo += valorNum;

        await Promise.all([
            remetente.save(), destinatario.save(),
            new Transaction({ userId: remetente._id, tipo: 'Pagamento NFC (Enviado)', descricao: `Aproximação para ${destinatario.nome}`, valor: -valorNum }).save(),
            new Transaction({ userId: destinatario._id, tipo: 'Recebimento NFC (Lido)', descricao: `Aproximação de ${remetente.nome}`, valor: valorNum }).save()
        ]);
        res.json({ sucesso: true, mensagem: `Pagamento Concluído!`, novoSaldo: remetente.saldo });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/nfc/cobrar-aproximacao', checkAuthenticated, async (req, res) => {
    try {
        const { nfcTokenPagador, valor } = req.body;
        const valorNum = parseFloat(valor);
        if (!nfcTokenPagador || !valorNum || valorNum <= 0) return res.status(400).json({ sucesso: false, mensagem: "Inválido." });

        const recebedor = await User.findById(req.session.user.id);
        const pagador = await User.findOne({ nfcToken: nfcTokenPagador });

        if (!pagador) return res.status(404).json({ sucesso: false, mensagem: "Cartão NFC não reconhecido." });
        if (recebedor._id.toString() === pagador._id.toString()) return res.status(400).json({ sucesso: false, mensagem: "Inválido." });
        
        const limiteDisponivel = await calcularLimiteSaque(pagador._id, pagador.saldo, pagador.email);
        if (valorNum > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Saldo insuficiente no cartão de ${pagador.nome} (moedas bloqueadas).` });

        pagador.saldo -= valorNum; recebedor.saldo += valorNum;

        await Promise.all([
            pagador.save(), recebedor.save(),
            new Transaction({ userId: pagador._id, tipo: 'Pagamento NFC (Cobrado)', descricao: `Maquininha de ${recebedor.nome}`, valor: -valorNum }).save(),
            new Transaction({ userId: recebedor._id, tipo: 'Venda NFC (Recebido)', descricao: `De ${pagador.nome}`, valor: valorNum }).save()
        ]);
        res.json({ sucesso: true, mensagem: `Venda Aprovada!`, novoSaldo: recebedor.saldo });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/socio/assinar', checkAuthenticated, async (req, res) => {
    try {
        const { plano, metodoPagamento } = req.body;
        if (!PLANOS_SOCIO[plano] || !metodoPagamento) return res.status(400).json({ sucesso: false, mensagem: "Dados inválidos." });

        const configPlano = PLANOS_SOCIO[plano];
        const user = await User.findById(req.session.user.id);

        if (metodoPagamento === 'Pix') {
            let bodyCob = {
                calendario: { expiracao: 3600 },
                valor: { original: configPlano.valorReais.toFixed(2) },
                chave: process.env.EFI_PIX_KEY, 
                solicitacaoPagador: `Assinatura Plano ${plano} - SolidCoin`
            };

            const cobResponse = await efipayPF.pixCreateImmediateCharge({}, bodyCob);
            const qrCodeResponse = await efipayPF.pixGenerateQRCode({ id: cobResponse.loc.id });

            const novaOrdem = new SocioOrder({
                userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email,
                plano: plano, valorReais: configPlano.valorReais, moedasReceber: configPlano.sc,
                metodoPagamento: 'Pix Efí', txId: cobResponse.txid, status: 'Pendente'
            });
            await novaOrdem.save();

            return res.json({ 
                sucesso: true, 
                mensagem: "Cobrança Pix gerada com sucesso!",
                pixCopiaECola: qrCodeResponse.qrcode,
                imagemQrcode: qrCodeResponse.imagemQrcode,
                txid: cobResponse.txid
            });
        } else {
            const novaOrdem = new SocioOrder({
                userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, plano: plano, 
                valorReais: configPlano.valorReais, moedasReceber: configPlano.sc, metodoPagamento: metodoPagamento, txId: req.body.txId || 'Manual'
            });
            await novaOrdem.save();
            res.json({ sucesso: true, mensagem: `Aviso enviado!` });
        }
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao gerar cobrança Pix na conta PF." }); }
});

app.post('/api/solicitar-saque-pix', checkAuthenticated, async (req, res) => {
    try {
        const { valorSC, tipoChave, chavePix } = req.body;
        const valorNum = parseFloat(valorSC);

        if (!valorNum || valorNum <= 0 || !tipoChave || !chavePix) return res.status(400).json({ sucesso: false, mensagem: "Dados inválidos." });
        if (!efipayPJ) return res.status(500).json({ sucesso: false, mensagem: "A API de Pagamentos PJ não está configurada no servidor." });

        const user = await User.findById(req.session.user.id);
        if (user.statusSocio !== 'Ativo') return res.status(403).json({ sucesso: false, mensagem: "Exclusivo para Sócios ativos." });
        
        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (valorNum > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Saque Bloqueado pelo Vesting! Valor 100% livre na conta: ${limiteDisponivel.toFixed(2)} SC.` });

        const chaveFavorecidoLimpa = normalizarChavePix(chavePix, tipoChave);
        const chavePagadorLimpa = normalizarChavePix(process.env.EFI_PIX_KEY_PJ); 

        const scRate = await getSCRate();
        const taxaSC = valorNum * 0.05; 
        const valorLiquidoSC = valorNum - taxaSC;
        const valorBRL = valorLiquidoSC / scRate;
        const idEnvio = crypto.randomBytes(16).toString('hex');

        let bodyEnvioPix = {
            valor: valorBRL.toFixed(2), pagador: { chave: chavePagadorLimpa }, favorecido: { chave: chaveFavorecidoLimpa } 
        };

        try {
            const envioResponse = await efipayPJ.pixSend({ idEnvio: idEnvio }, bodyEnvioPix);
            
            if (envioResponse.status === 'NAO_REALIZADO' || envioResponse.status === 'RECUSADO' || envioResponse.status === 'FALHA') {
                throw new Error('Pix Recusado pelo banco');
            }

            user.saldo -= valorNum;
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            if (admin) admin.saldo += valorNum; 

            const novoSaquePix = new PixWithdrawal({
                userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, chavePix: chaveFavorecidoLimpa, tipoChavePix: tipoChave,
                valorSC: valorNum, taxaSC: taxaSC, valorBRL: valorBRL, status: 'Aprovado', txId: envioResponse.e2eId || envioResponse.idEnvio || idEnvio
            });

            await Promise.all([
                user.save(), admin ? admin.save() : Promise.resolve(), novoSaquePix.save(),
                new Transaction({ userId: user._id, tipo: 'Saque Pix Automático', descricao: `Chave: ${chaveFavorecidoLimpa}`, valor: -valorNum }).save(),
                admin ? new Transaction({ userId: admin._id, tipo: 'Saque Pix Processado', descricao: `Para ${user.nome}`, valor: valorNum }).save() : Promise.resolve()
            ]);

            return res.json({ sucesso: true, mensagem: `✅ Saque de R$ ${valorBRL.toFixed(2)} transferido via Conta PJ.` });
            
        } catch (erroPix) {
            user.saldo -= valorNum; 
            const novoSaquePix = new PixWithdrawal({
                userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, chavePix: chaveFavorecidoLimpa, tipoChavePix: tipoChave,
                valorSC: valorNum, taxaSC: taxaSC, valorBRL: valorBRL, status: 'Pendente', txId: 'Aguardando CEO'
            });

            await Promise.all([
                user.save(), novoSaquePix.save(),
                new Transaction({ userId: user._id, tipo: 'Saque Pix Solicitado', descricao: `Pendente de Aprovação`, valor: -valorNum }).save()
            ]);

            return res.json({ sucesso: true, mensagem: `⚠️ Transação enviada para aprovação do CEO. O pagamento será processado manualmente em breve!` });
        }
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro geral ao processar saque." }); }
});

app.post('/api/webhook/pix', async (req, res) => {
    res.status(200).send('OK');
    try {
        if (req.body.pix && req.body.pix.length > 0) {
            for (let pagamento of req.body.pix) {
                await processarAprovacaoPixPorTxId(pagamento.txid);
            }
        }
    } catch (e) { }
});

app.post('/api/admin/verificar-pix-efi', isAdmin, async (req, res) => {
    try {
        const sociosPendentes = await SocioOrder.find({ status: 'Pendente', metodoPagamento: 'Pix Efí' });
        const scPendentes = await ScPixOrder.find({ status: 'Pendente' });
        const nftPendentes = await NftPixOrder.find({ status: 'Pendente' });

        const todosTxIds = [
            ...sociosPendentes.map(o => o.txId),
            ...scPendentes.map(o => o.txId),
            ...nftPendentes.map(o => o.txId)
        ].filter(Boolean);

        let aprovadas = 0;

        for (let txid of todosTxIds) {
            try {
                const cob = await efipayPF.pixDetailCharge({ txid: txid });
                if (cob.status === 'CONCLUIDA') {
                    const ok = await processarAprovacaoPixPorTxId(txid);
                    if (ok) aprovadas++;
                }
            } catch (e) { }
        }
        res.json({ sucesso: true, mensagem: `Sincronização concluída. ${aprovadas} pagamentos Pix foram identificados e liberados.` });
    } catch (e) { res.status(500).json({ sucesso: false, mensagem: "Erro ao comunicar com a Efí." }); }
});

app.post('/api/admin/ativar-webhook-efi', isAdmin, async (req, res) => {
    try {
        const chave = process.env.EFI_PIX_KEY;
        const webhookUrl = "https://www.solidcoincommunity.com/api/webhook/pix";
        if (!chave) return res.status(400).json({ sucesso: false, mensagem: "Chave Pix PF não encontrada." });
        const response = await efipayPF.pixConfigWebhook({ chave: chave }, { webhookUrl: webhookUrl });
        res.json({ sucesso: true, mensagem: "Webhook cadastrado na Efí PF com sucesso!", detalhes: response });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: `A Efí PF recusou o cadastro do webhook.` }); }
});

app.post('/api/depositar', checkAuthenticated, async (req, res) => {
    try {
        const { rede, linkTransacao, valor } = req.body;
        const valorNum = parseFloat(valor);
        if (!rede || !linkTransacao || !valorNum || valorNum <= 0) return res.status(400).json({ sucesso: false, mensagem: "Dados inválidos." });

        const user = await User.findById(req.session.user.id);
        await new Deposit({ userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, rede, linkTransacao, valor: valorNum }).save();
        res.json({ sucesso: true, mensagem: "Aviso de depósito enviado! O ADM irá verificar." });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao registrar depósito." }); }
});

app.post('/api/salvar-carteira', checkAuthenticated, async (req, res) => {
    try {
        await User.findByIdAndUpdate(req.session.user.id, { 
            solanaWallet: req.body.solanaWallet || '', tronWallet: '', minipayWallet: req.body.minipayWallet || '' 
        });
        res.json({ sucesso: true, mensagem: "Carteiras atualizadas com sucesso!" });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao salvar carteiras." }); }
});

app.post('/api/solicitar-saque', checkAuthenticated, async (req, res) => {
    try {
        const valor = parseFloat(req.body.valor);
        const metodo = req.body.metodo; 
        const user = await User.findById(req.session.user.id);
        
        if (!valor || valor <= 0) return res.status(400).json({ sucesso: false, mensagem: "Valor inválido." });
        if (metodo === 'Tron') return res.status(400).json({ sucesso: false, mensagem: "Saques pela rede Tron foram desativados. Utilize MiniPay (Rede Celo) ou Solana." });
        
        let carteiraParaSaque = '';
        if (metodo === 'MiniPay') {
            if (!user.minipayWallet) return res.status(400).json({ sucesso: false, mensagem: "Salve sua carteira MiniPay / Celo primeiro."});
            carteiraParaSaque = `MiniPay: ${user.minipayWallet}`;
        } else if (metodo === 'Solana') {
            if (!user.solanaWallet) return res.status(400).json({ sucesso: false, mensagem: "Salve sua carteira Solana primeiro."});
            carteiraParaSaque = `Solana: ${user.solanaWallet}`;
        } else {
            if (!user.solanaWallet && !user.minipayWallet) return res.status(400).json({ sucesso: false, mensagem: "Você precisa salvar uma carteira MiniPay (Celo) ou Solana."});
            carteiraParaSaque = user.minipayWallet ? `MiniPay: ${user.minipayWallet}` : `Solana: ${user.solanaWallet}`;
        }
        
        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (valor > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Saque Bloqueado pelo Vesting! Valor livre na conta: ${limiteDisponivel.toFixed(2)} SC.` });

        user.saldo -= valor; await user.save();

        await Promise.all([
            new Withdrawal({ userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, solanaWallet: carteiraParaSaque, valor: valor, status: 'Pendente' }).save(),
            new Transaction({ userId: user._id, tipo: 'Saque Cripto Solicitado', descricao: carteiraParaSaque.split(':')[0], valor: -valor }).save()
        ]);
        res.json({ sucesso: true, mensagem: `Solicitação de saque via ${carteiraParaSaque.split(':')[0]} enviada!` });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao solicitar saque." }); }
});

app.get('/api/meus-saques', checkAuthenticated, async (req, res) => {
    try {
        const saquesCripto = await Withdrawal.find({ userId: req.session.user.id }).lean();
        const saquesPix = await PixWithdrawal.find({ userId: req.session.user.id }).lean();
        const historico = [
            ...saquesCripto.map(s => ({ ...s, valor: s.valor, solanaWallet: s.solanaWallet })),
            ...saquesPix.map(s => ({ ...s, valor: s.valorSC, solanaWallet: `PIX: ${s.chavePix} (R$ ${s.valorBRL.toFixed(2)})` }))
        ].sort((a, b) => b.data - a.data);
        res.json({ sucesso: true, saques: historico });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao buscar saques." }); }
});

app.post('/api/staking/stake', checkAuthenticated, async (req, res) => {
    try {
        const valor = parseFloat(req.body.valor);
        const user = await User.findById(req.session.user.id);
        
        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (valor > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Operação bloqueada pelo vesting! Saldo livre disponível para aplicar: ${limiteDisponivel.toFixed(2)} SC.` });

        user.saldo -= valor; user.stakedAmount += valor; user.canUnstakeAt = new Date(Date.now() + 48 * 60 * 60 * 1000); user.lastRewardClaim = new Date(); 
        await user.save();
        res.json({ sucesso: true, mensagem: `${valor} SC em staking!`, usuario: { saldo: user.saldo, stakedAmount: user.stakedAmount } });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao fazer staking." }); }
});

app.post('/api/staking/unstake', checkAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });

        if (user.stakedAmount <= 0) return res.status(400).json({ sucesso: false, mensagem: "Não tem moedas." });
        if (new Date() < new Date(user.canUnstakeAt)) return res.status(400).json({ sucesso: false, mensagem: "No aguardo do prazo 48h."});

        const diasPassados = (Date.now() - new Date(user.lastRewardClaim)) / (1000 * 60 * 60 * 24);
        let recompensaCalculada = (user.stakedAmount * (STAKING_REWARD_RATE_MONTHLY / 30)) * diasPassados;
        if (recompensaCalculada < 0) recompensaCalculada = 0;
        if (recompensaCalculada > 0 && admin.saldo < recompensaCalculada) return res.status(500).json({ sucesso: false, mensagem: "Recursos indisponíveis." });

        const valorResgatado = user.stakedAmount;
        user.saldo += (valorResgatado + recompensaCalculada);
        user.stakedAmount = 0; user.canUnstakeAt = null;

        const txs = [new Transaction({ userId: user._id, tipo: 'Retorno de Staking', descricao: `Capital`, valor: valorResgatado })];
        if (recompensaCalculada > 0) {
            if (user.email !== ADMIN_EMAIL) {
                admin.saldo -= recompensaCalculada;
                txs.push(new Transaction({ userId: admin._id, tipo: 'Pagamento Staking', descricao: `Rendimento para ${user.nome}`, valor: -recompensaCalculada }));
            }
            txs.push(new Transaction({ userId: user._id, tipo: 'Recompensa de Staking', descricao: `Rendimento`, valor: recompensaCalculada }));
        }

        await Promise.all([user.save(), admin.save(), ...txs.map(t => t.save())]);
        res.json({ sucesso: true, mensagem: `Resgate Concluído!`, usuario: { saldo: user.saldo, stakedAmount: user.stakedAmount } });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao resgatar staking." }); }
});

app.post('/api/staking/claim-rewards', checkAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.session.user.id);
        const admin = await User.findOne({ email: ADMIN_EMAIL });
        if (user.stakedAmount <= 0) return res.status(400).json({ sucesso: false, mensagem: "Precisa de moedas em staking." });

        const diasPassados = (Date.now() - new Date(user.lastRewardClaim)) / (1000 * 60 * 60 * 24);
        const recompensaCalculada = (user.stakedAmount * (STAKING_REWARD_RATE_MONTHLY / 30)) * diasPassados;

        if (recompensaCalculada < 0.01) return res.status(400).json({ sucesso: false, mensagem: "Muito baixa." });
        if (admin.saldo < recompensaCalculada) return res.status(500).json({ sucesso: false, mensagem: "Indisponível." });

        user.saldo += recompensaCalculada; 
        user.lastRewardClaim = Date.now();
        
        const promises = [
            user.save(),
            new Transaction({ userId: user._id, tipo: 'Recompensa de Staking', descricao: `Reivindicação`, valor: recompensaCalculada }).save()
        ];

        if (user.email !== ADMIN_EMAIL) {
            admin.saldo -= recompensaCalculada;
            promises.push(admin.save());
            promises.push(new Transaction({ userId: admin._id, tipo: 'Pagamento Staking', descricao: `Reivindicação de ${user.nome}`, valor: -recompensaCalculada }).save());
        }

        await Promise.all(promises);
        res.json({ sucesso: true, mensagem: `Você reivindicou ${recompensaCalculada.toFixed(2)} SC!`, usuario:{ saldo: user.saldo }});
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao reivindicar." }); }
});

app.post('/api/giftcard/comprar', checkAuthenticated, async (req, res) => {
    try {
        const { tipo, valorReais } = req.body;
        const valorR = parseFloat(valorReais);
        const scRate = await getSCRate();
        const valorSC = valorR * scRate;
        const [user, admin] = await Promise.all([ User.findById(req.session.user.id), User.findOne({ email: ADMIN_EMAIL }) ]);
        
        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (valorSC > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Operação bloqueada pelo vesting! Saldo livre disponível para uso: ${limiteDisponivel.toFixed(2)} SC.` });

        user.saldo -= valorSC; admin.saldo += valorSC;
        const order = new GiftCardOrder({ userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, tipoGift: tipo, tipo: tipo, valorReais: valorR, valorBRL: valorR, valorSolidCoin: valorSC, custoSolidCoin: valorSC, status: 'Pendente' });
        await Promise.all([user.save(), admin.save(), order.save(), new Transaction({ userId: user._id, tipo: 'Compra Gift Card', descricao: `Pedido ${tipo}`, valor: -valorSC }).save(), new Transaction({ userId: admin._id, tipo: 'Venda Gift Card', descricao: `Para ${user.nome}`, valor: valorSC }).save()]);
        res.json({ sucesso: true, mensagem: `Pedido enviado! O ADM enviará o PIN no extrato.`, novoSaldo: user.saldo });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro compra Gift Card." }); }
});

app.post('/api/recharge/comprar', checkAuthenticated, async (req, res) => {
    try {
        const { operadora, valorReais, numeroCelular } = req.body;
        const scRate = await getSCRate();
        const valorSC = parseFloat(valorReais) * scRate;
        const [user, admin] = await Promise.all([ User.findById(req.session.user.id), User.findOne({ email: ADMIN_EMAIL }) ]);
        
        const limiteDisponivel = await calcularLimiteSaque(user._id, user.saldo, user.email);
        if (valorSC > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Operação bloqueada pelo vesting! Saldo livre disponível para uso: ${limiteDisponivel.toFixed(2)} SC.` });

        user.saldo -= valorSC; admin.saldo += valorSC;
        const order = new RechargeOrder({ userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email, operadora, numeroCelular, valorReais: parseFloat(valorReais), valorSolidCoin: valorSC, status: 'Pendente' });
        await Promise.all([user.save(), admin.save(), order.save(), new Transaction({ userId: user._id, tipo: 'Recarga de Celular', descricao: `Pedido ${operadora}`, valor: -valorSC }).save(), new Transaction({ userId: admin._id, tipo: 'Venda Recarga', descricao: `Para ${user.nome}`, valor: valorSC }).save()]);
        res.json({ sucesso: true, mensagem: `Pedido enviado! NSU em breve.`, novoSaldo: user.saldo });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao pedir Recarga." }); }
});

app.post('/api/transferir', checkAuthenticated, async (req, res) => {
    const { emailDestinatario, valor } = req.body;
    const valorNum = parseFloat(valor);
    if (!emailDestinatario || !valorNum || valorNum <= 0) return res.status(400).json({ sucesso: false, mensagem: "Inválido." });
    try {
        const remetente = await User.findById(req.session.user.id);
        const destinatario = await User.findOne({ email: emailDestinatario });
        if (!destinatario || remetente.email === destinatario.email) return res.status(400).json({ sucesso: false, mensagem: "Destinatário inválido." });
        
        const limiteDisponivel = await calcularLimiteSaque(remetente._id, remetente.saldo, remetente.email);
        if (valorNum > limiteDisponivel) return res.status(400).json({ sucesso: false, mensagem: `Transferência bloqueada pelo vesting! Saldo livre para envio: ${limiteDisponivel.toFixed(2)} SC.` });
        
        remetente.saldo -= valorNum; destinatario.saldo += valorNum;
        await Promise.all([remetente.save(), destinatario.save(), new Transaction({ userId: remetente._id, tipo: 'Transferência Enviada', descricao: `Para ${destinatario.nome}`, valor: -valorNum }).save(), new Transaction({ userId: destinatario._id, tipo: 'Transferência Recebida', descricao: `De ${remetente.nome}`, valor: valorNum }).save()]);
        res.json({ sucesso: true, mensagem: "Transferência realizada!", novoSaldo: remetente.saldo });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro." }); }
});

app.post('/api/comprar', checkAuthenticated, async (req, res) => {
    try {
        const [comprador, admin, produto] = await Promise.all([ User.findById(req.session.user.id), User.findOne({ email: ADMIN_EMAIL }), Product.findById(req.body.produtoId) ]);
        if (!produto || comprador.saldo < produto.preco) return res.status(400).json({ sucesso: false, mensagem: "Inválido/Insuficiente." });
        
        comprador.saldo -= produto.preco; admin.saldo += produto.preco;
        await Promise.all([comprador.save(), admin.save(), new Transaction({ userId: comprador._id, tipo: 'Compra no Marketplace', descricao: `${produto.nome}`, valor: -produto.preco }).save(), new Transaction({ userId: admin._id, tipo: 'Venda no Marketplace', descricao: `${comprador.nome}`, valor: produto.preco }).save()]);
        res.json({ sucesso: true, mensagem: `Comprado!`, novoSaldo: comprador.saldo });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro." }); }
});

app.get('/api/extrato', checkAuthenticated, async (req, res) => {
    try {
        const transacoes = await Transaction.find({ userId: req.session.user.id }).sort({ data: -1 }).limit(50);
        res.json({ sucesso: true, transacoes });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: 'Erro extrato.' }); }
});
// =========================================================================
// --- COMPROVANTE PDF 58mm DE TODA TRANSAÇÃO (18/12/2026) ---
// Pedido do Amaury: "toda transação da plataforma tenha um comprovante pdf
// em 58mm com a logo SolidCoin Centralizado". PDF gerado no servidor, sem
// biblioteca nova: escritor PDF mínimo (fontes Helvetica/Courier padrão do
// PDF) + decodificador PNG próprio para embutir a logo oficial
// (public/images/solidcoin-logo.png, fundo transparente composto em branco).
// Página bobina térmica: 58mm de largura (164,41pt), altura pelo conteúdo.
// Segurança: só o dono da transação (ou o admin/CEO, que já vê as transações
// no painel) gera o comprovante; valores vêm do registro real.
// =========================================================================
const zlibComprovante = require('zlib');
let logoComprovanteCache = null;

function decodificarPngLogo() {
    if (logoComprovanteCache) return logoComprovanteCache;
    try {
        const buf = fs.readFileSync(path.join(__dirname, 'public', 'images', 'solidcoin-logo.png'));
        let pos = 8, largura = 0, altura = 0, bits = 8, tipoCor = 6, entrelacado = 0;
        const idats = []; let paleta = null, trns = null;
        while (pos + 8 <= buf.length) {
            const tam = buf.readUInt32BE(pos), tipo = buf.toString('ascii', pos + 4, pos + 8);
            const dados = buf.subarray(pos + 8, pos + 8 + tam);
            if (tipo === 'IHDR') { largura = dados.readUInt32BE(0); altura = dados.readUInt32BE(4); bits = dados[8]; tipoCor = dados[9]; entrelacado = dados[12]; }
            else if (tipo === 'IDAT') idats.push(dados);
            else if (tipo === 'PLTE') paleta = dados;
            else if (tipo === 'tRNS') trns = dados;
            else if (tipo === 'IEND') break;
            pos += 12 + tam;
        }
        if (!largura || bits !== 8 || entrelacado !== 0) return null;
        const canais = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[tipoCor];
        if (!canais) return null;
        const bruto = zlibComprovante.inflateSync(Buffer.concat(idats));
        const passo = largura * canais;
        const pixels = Buffer.alloc(passo * altura);
        for (let y = 0; y < altura; y++) {
            const filtro = bruto[y * (passo + 1)];
            const linha = bruto.subarray(y * (passo + 1) + 1, (y + 1) * (passo + 1));
            const saida = pixels.subarray(y * passo, (y + 1) * passo);
            const anterior = y > 0 ? pixels.subarray((y - 1) * passo, y * passo) : null;
            for (let x = 0; x < passo; x++) {
                const a = x >= canais ? saida[x - canais] : 0;
                const b = anterior ? anterior[x] : 0;
                const c = (x >= canais && anterior) ? anterior[x - canais] : 0;
                let v = linha[x];
                if (filtro === 1) v = (v + a) & 255;
                else if (filtro === 2) v = (v + b) & 255;
                else if (filtro === 3) v = (v + ((a + b) >> 1)) & 255;
                else if (filtro === 4) {
                    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                    v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
                }
                saida[x] = v;
            }
        }
        const rgba = (x, y) => {
            const i = (y * largura + x) * canais;
            if (tipoCor === 6) return [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
            if (tipoCor === 2) return [pixels[i], pixels[i + 1], pixels[i + 2], 255];
            if (tipoCor === 4) return [pixels[i], pixels[i], pixels[i], pixels[i + 1]];
            if (tipoCor === 3 && paleta) { const j = pixels[i] * 3; return [paleta[j], paleta[j + 1], paleta[j + 2], trns && pixels[i] < trns.length ? trns[pixels[i]] : 255]; }
            return [pixels[i], pixels[i], pixels[i], 255];
        };
        // Recorta as bordas transparentes para a logo ficar grande e centrada.
        let x0 = largura, y0 = altura, x1 = -1, y1 = -1;
        for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) {
            if (rgba(x, y)[3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = largura - 1; y1 = altura - 1; }
        const recW = x1 - x0 + 1, recH = y1 - y0 + 1;
        const alvoW = Math.min(220, recW), alvoH = Math.max(1, Math.round(recH * alvoW / recW));
        const rgb = Buffer.alloc(alvoW * alvoH * 3);
        for (let y = 0; y < alvoH; y++) for (let x = 0; x < alvoW; x++) {
            // Média da caixa de origem, composta sobre branco (papel térmico).
            const sx0 = x0 + Math.floor(x * recW / alvoW), sx1 = Math.max(sx0 + 1, x0 + Math.floor((x + 1) * recW / alvoW));
            const sy0 = y0 + Math.floor(y * recH / alvoH), sy1 = Math.max(sy0 + 1, y0 + Math.floor((y + 1) * recH / alvoH));
            let r = 0, g = 0, b = 0, n = 0;
            for (let sy = sy0; sy < sy1; sy++) for (let sx = sx0; sx < sx1; sx++) {
                const [pr, pg, pb, pa] = rgba(sx, sy), alfa = pa / 255;
                r += pr * alfa + 255 * (1 - alfa); g += pg * alfa + 255 * (1 - alfa); b += pb * alfa + 255 * (1 - alfa); n++;
            }
            const o = (y * alvoW + x) * 3;
            rgb[o] = Math.round(r / n); rgb[o + 1] = Math.round(g / n); rgb[o + 2] = Math.round(b / n);
        }
        logoComprovanteCache = { largura: alvoW, altura: alvoH, rgb: zlibComprovante.deflateSync(rgb, { level: 9 }) };
        return logoComprovanteCache;
    } catch (e) { return null; }
}

function textoPdfComprovante(s) {
    return String(s == null ? '' : s)
        .replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
        .replace(/…/g, '...').replace(/•/g, '-').replace(/＋/g, '+').replace(/－/g, '-')
        .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
        .replace(/\s+/g, ' ').trim();
}
function larguraTextoComprovante(s, tamanho, negrito) {
    let w = 0;
    for (const ch of s) {
        let f = 0.5;
        if (ch === ' ') f = 0.278;
        else if ("iljI.,:;'|!".includes(ch)) f = 0.278;
        else if ('ftr()[]-/'.includes(ch)) f = 0.333;
        else if ('mwMW'.includes(ch)) f = 0.889;
        else if (ch >= '0' && ch <= '9') f = 0.556;
        else if (ch >= 'A' && ch <= 'Z') f = 0.667;
        else if ('+$%'.includes(ch)) f = 0.7;
        else if (ch === '@') f = 0.975;
        w += f * tamanho * (negrito ? 1.04 : 1);
    }
    return w;
}
function quebrarTextoComprovante(s, tamanho, larguraMax, negrito) {
    const palavras = textoPdfComprovante(s).split(' ').filter(Boolean);
    const linhas = []; let atual = '';
    for (const palavra of palavras) {
        let p = palavra;
        while (larguraTextoComprovante(p, tamanho, negrito) > larguraMax && p.length > 1) {
            let corte = p.length - 1;
            while (corte > 1 && larguraTextoComprovante(p.slice(0, corte), tamanho, negrito) > larguraMax) corte--;
            if (atual) { linhas.push(atual); atual = ''; }
            linhas.push(p.slice(0, corte)); p = p.slice(corte);
        }
        const tentativa = atual ? atual + ' ' + p : p;
        if (larguraTextoComprovante(tentativa, tamanho, negrito) <= larguraMax || !atual) atual = tentativa;
        else { linhas.push(atual); atual = p; }
    }
    if (atual) linhas.push(atual);
    return linhas.length ? linhas : [''];
}
function mascararEmailComprovante(email) {
    const m = String(email || '').match(/^([^@]{1,2})[^@]*(@.+)$/);
    return m ? m[1] + '***' + m[2] : '';
}
function fmtSCComprovante(v) {
    return Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function gerarPdfComprovante({ transacao, usuario, saldoAntes, saldoDepois }) {
    const LARGURA = 58 / 25.4 * 72; // 58mm = 164,41pt (bobina térmica)
    const MARGEM = 12, CONTEUDO = LARGURA - MARGEM * 2;
    const logo = decodificarPngLogo();
    const ops = []; // {y (do topo), desenhar(yPdf)} — altura calculada no fim
    let y = 10;
    const centro = (texto, tamanho, fonte, cor, alturaLinha) => {
        for (const linha of quebrarTextoComprovante(texto, tamanho, CONTEUDO, fonte === 'F2')) {
            const yy = y; y += alturaLinha;
            ops.push(H => `${cor} BT /${fonte} ${tamanho} Tf ${(LARGURA / 2 - larguraTextoComprovante(linha, tamanho, fonte === 'F2') / 2).toFixed(2)} ${(H - yy - tamanho).toFixed(2)} Td (${linha.replace(/([()\\])/g, '\\$1')}) Tj ET`);
        }
    };
    const esquerda = (texto, tamanho, fonte, cor, alturaLinha) => {
        for (const linha of quebrarTextoComprovante(texto, tamanho, CONTEUDO, fonte === 'F2')) {
            const yy = y; y += alturaLinha;
            ops.push(H => `${cor} BT /${fonte} ${tamanho} Tf ${MARGEM} ${(H - yy - tamanho).toFixed(2)} Td (${linha.replace(/([()\\])/g, '\\$1')}) Tj ET`);
        }
    };
    const linhaDivisoria = (cor, tracejada) => {
        const yy = y; y += 8;
        ops.push(H => `${cor} 0.8 w ${tracejada ? '[3 3] 0 d' : '[] 0 d'} ${MARGEM} ${(H - yy - 4).toFixed(2)} m ${(LARGURA - MARGEM).toFixed(2)} ${(H - yy - 4).toFixed(2)} l S [] 0 d`);
    };
    const campo = (rotulo, valor) => {
        esquerda(rotulo.toUpperCase(), 6.8, 'F2', '0.45 0.45 0.45 rg', 8.5);
        esquerda(valor, 9, 'F1', '0.08 0.08 0.08 rg', 11.5);
        y += 3;
    };

    // Logo oficial CENTRALIZADA no topo.
    if (logo) {
        const logoW = 78, logoH = logoW * logo.altura / logo.largura, yy = y;
        y += logoH + 4;
        ops.push(H => `q ${logoW} 0 0 ${logoH.toFixed(2)} ${((LARGURA - logoW) / 2).toFixed(2)} ${(H - yy - logoH).toFixed(2)} cm /Im1 Do Q`);
    }
    centro('SOLIDCOIN', 14, 'F2', '0.05 0.16 0.10 rg', 16);
    centro('Pagamentos e doações simplificados', 7.5, 'F1', '0.4 0.4 0.4 rg', 10);
    linhaDivisoria('0.85 0.66 0.20 RG', false); // dourado
    centro('COMPROVANTE DE TRANSAÇÃO', 8.5, 'F2', '0.08 0.08 0.08 rg', 12);
    const entrada = Number(transacao.valor) >= 0;
    centro(entrada ? 'ENTRADA' : 'SAÍDA', 8, 'F2', entrada ? '0.10 0.45 0.22 rg' : '0.72 0.16 0.12 rg', 11);
    y += 2;
    centro((entrada ? '+' : '-') + fmtSCComprovante(Math.abs(transacao.valor)) + ' SC', 16, 'F2', entrada ? '0.10 0.45 0.22 rg' : '0.72 0.16 0.12 rg', 19);
    linhaDivisoria('0.75 0.75 0.75 RG', true);

    campo('Tipo da transação', transacao.tipo || '-');
    const dataTx = new Date(transacao.data);
    campo('Data e hora (Brasília)', dataTx.toLocaleString('pt-BR', { timeZone: 'America/Bahia', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    campo('Usuário', (usuario && usuario.nome) || '-');
    const emailMascarado = mascararEmailComprovante(usuario && usuario.email);
    if (emailMascarado) campo('E-mail', emailMascarado);
    campo('Descrição', String(transacao.descricao || '-').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, e => mascararEmailComprovante(e)));
    const descricao = String(transacao.descricao || '');
    const contraparte = descricao.match(/^(?:Para|De|Comprador|Vendedor)[:\s]+(.+)$/i);
    if (contraparte) campo('Contraparte', mascararEmailComprovante(contraparte[1].trim()) || contraparte[1].trim());
    const emReais = descricao.match(/R\$\s*[\d.]+,\d{2}|R\$\s*[\d.]+/);
    if (emReais) campo('Valor em reais (na descrição)', emReais[0].replace(/\s+/, ' '));
    if (saldoAntes != null && saldoDepois != null) {
        campo('Saldo antes', fmtSCComprovante(saldoAntes) + ' SC');
        campo('Saldo depois', fmtSCComprovante(saldoDepois) + ' SC');
    }
    esquerda('CÓDIGO DA TRANSAÇÃO', 6.8, 'F2', '0.45 0.45 0.45 rg', 8.5);
    for (const parte of String(transacao._id).match(/.{1,26}/g) || []) {
        const yy = y; y += 10;
        ops.push(H => `0.08 0.08 0.08 rg BT /F3 7.5 Tf ${MARGEM} ${(H - yy - 7.5).toFixed(2)} Td (${parte}) Tj ET`);
    }
    linhaDivisoria('0.85 0.66 0.20 RG', false);
    centro('solidcoincommunity.com', 8.5, 'F2', '0.05 0.16 0.10 rg', 11);
    centro('Guarde este comprovante.', 7.5, 'F1', '0.4 0.4 0.4 rg', 10);
    centro('Emitido em ' + new Date().toLocaleString('pt-BR', { timeZone: 'America/Bahia', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }), 7, 'F1', '0.4 0.4 0.4 rg', 9);
    y += 8;
    linhaDivisoria('0.6 0.6 0.6 RG', true); // linha de corte da bobina

    const ALTURA = Math.ceil(y + 6);
    const conteudo = Buffer.from('1 1 1 rg 0 0 ' + LARGURA.toFixed(2) + ' ' + ALTURA + ' re f\n' + ops.map(op => op(ALTURA)).join('\n'), 'latin1');
    const objetos = [
        Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
        Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
        Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${LARGURA.toFixed(2)} ${ALTURA}] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> ${logo ? '/XObject << /Im1 8 0 R >>' : ''} >> /Contents 4 0 R >>`),
        Buffer.concat([Buffer.from(`<< /Length ${conteudo.length} >>\nstream\n`), conteudo, Buffer.from('\nendstream')]),
        Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
        Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'),
        Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>')
    ];
    if (logo) objetos.push(Buffer.concat([
        Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${logo.largura} /Height ${logo.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${logo.rgb.length} >>\nstream\n`),
        logo.rgb, Buffer.from('\nendstream')
    ]));
    const partes = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    const deslocamentos = []; let tamanho = partes[0].length;
    objetos.forEach((corpo, i) => {
        deslocamentos.push(tamanho);
        const objeto = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), corpo, Buffer.from('\nendobj\n')]);
        partes.push(objeto); tamanho += objeto.length;
    });
    const inicioXref = tamanho;
    let xref = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
    for (const d of deslocamentos) xref += String(d).padStart(10, '0') + ' 00000 n \n';
    xref += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info << /Title (Comprovante SolidCoin ${transacao._id}) /Producer (SolidCoin) >> >>\nstartxref\n${inicioXref}\n%%EOF`;
    partes.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(partes);
}

app.get('/api/transacoes/:id/comprovante.pdf', checkAuthenticated, async (req, res) => {
    try {
        if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ sucesso: false, mensagem: 'Transação não encontrada.' });
        const transacao = await Transaction.findById(req.params.id);
        if (!transacao) return res.status(404).json({ sucesso: false, mensagem: 'Transação não encontrada.' });
        const dono = String(transacao.userId) === String(req.session.user.id);
        const admin = req.session.user.email === ADMIN_EMAIL;
        if (!dono && !admin) return res.status(403).json({ sucesso: false, mensagem: 'Você só pode gerar comprovante das suas próprias transações.' });
        const usuario = await User.findById(transacao.userId).select('nome email saldo');
        // Saldo antes/depois derivado do extrato real: saldo atual menos a
        // soma das transações posteriores a esta (o registro não guarda os
        // saldos). Sem usuário, os campos são omitidos.
        let saldoAntes = null, saldoDepois = null;
        if (usuario) {
            const posteriores = await Transaction.find({
                userId: transacao.userId,
                $or: [{ data: { $gt: transacao.data } }, { data: transacao.data, _id: { $gt: transacao._id } }]
            }).select('valor');
            const soma = posteriores.reduce((s, t) => s + (Number(t.valor) || 0), 0);
            saldoDepois = Math.round((Number(usuario.saldo || 0) - soma) * 100) / 100;
            saldoAntes = Math.round((saldoDepois - Number(transacao.valor || 0)) * 100) / 100;
        }
        const pdf = gerarPdfComprovante({ transacao, usuario, saldoAntes, saldoDepois });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="comprovante-solidcoin-${String(transacao._id).slice(-8)}.pdf"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.send(pdf);
    } catch (error) {
        console.error('Erro ao gerar comprovante PDF:', error);
        res.status(500).json({ sucesso: false, mensagem: 'Erro ao gerar o comprovante.' });
    }
});


// =========================================================================
// --- SOLIDBOT: CONHECIMENTO DO SOLIDCOIN WORLD (18/12/2026) ---
// Pedido do Amaury: "adicione o SOLIDCOIN WORLD ao SolidBot para ele
// explicar aos usuarios como o game funciona". O bot continua sendo de
// palavras-chave (sem IA): esta função roda ANTES da cadeia antiga e só
// responde quando a pergunta é do jogo; senão devolve null e as respostas
// da plataforma seguem exatamente como estavam. A pergunta é normalizada
// (minúsculas, sem acentos) só para casar as palavras do jogo.
// =========================================================================
function solidBotResponderWorld(mensagem) {
    const m = ' ' + String(mensagem || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + ' ';
    const tem = (...palavras) => palavras.some(p => m.includes(p));
    const doJogo = tem('solidworld', 'solid world', 'solidcoin world', 'world', 'no jogo', 'do jogo', 'jogo da cidade', 'minha cidade', 'construir cidade');

    // Reprodução, filhotes, ovos fecundados e chocadeira
    if (tem('chocadeira', 'chocar', 'ovo fecundado', 'ovos fecundados', 'filhote', 'reproduz', 'galo', 'macho', 'femea', 'prenhez', 'gravida', 'nascer')) {
        return "🐣 **Reprodução no SolidWorld:** os animais de corte têm macho e fêmea (galinha e galo, vaca e touro, porca e porco...). Com o casal adulto, alimentado e com água na mesma casa, toque em **Reproduzir** no balão da casa: as aves geram um **ovo fecundado** e os mamíferos ficam prenhes. Os tempos seguem a vida real convertidos (dias viram horas, meses viram dias): o ovo de galinha choca em 21h.\n\nA **Chocadeira** (item Épico, 4.000 SC, nível 7) choca até **100 ovos de galinha** (50 de pata ou 25 de perua), consumindo **2 de energia + 1 de água por ovo** — e a fêmea descansa metade do tempo. Filhotes jovens e ovos fecundados podem ser **vendidos no mercado entre jogadores** pelo botão \"Vender no mercado\" no balão da casa. Quer tentar? Toque no galinheiro e veja se já tem um galo por lá!";
    }
    // Alimentar animais / ração
    if (tem('aliment', 'racao', 'comida do animal', 'galinha nao', 'nao poe ovo', 'sem ovo', 'dar agua', 'animal com fome', 'animal com sede')) {
        return "🐔 **Alimentar os animais:** nenhum animal produz sozinho! A cada ciclo de 24h ele precisa de **1 ração da própria espécie + 1 água**. Sem comida ou sem água, ele não produz (mas não morre).\n\nCada espécie tem sua ração, com ingredientes da vida real: a **Ração de Galinha** é feita no **Moinho** (150 SC, nível 1) com 4 milhos; outras rações são feitas no Celeiro ou na Fábrica de Rações. Para alimentar, toque na casa do animal e use **Alimentar todos** e **Dar água a todos** no balão — se o estoque não alcança todos, alimenta quantos der. Galinha alimentada e com água põe ovo no ciclo seguinte!";
    }
    // Expansão do campo após o nível 10 (§73)
    if (tem('expandir', 'expansao', 'comprar lote', 'campo maior', 'aumentar a cidade', 'aumentar o campo', 'mais lotes', 'gramado')) {
        return "🗺️ **Expansão do campo:** a partir do **nível 10**, sua cidade já ocupa o campo inteiro 12×12 — e aí você pode **comprar lotes verdes ao redor**, um a um, sempre encostados no seu campo. Toque num lote verde com o preço escrito nele e use **Comprar lote** no balão.\n\nO **1º lote custa 500 SC** e cada próximo sobe **100 SC**, até o teto de **5.000 SC** por lote (máximo de **1.000 lotes** de expansão). Depois de comprado, o lote verde vira terra livre normal: dá para plantar, construir e mover construções para lá. Bora deixar a cidade gigante?";
    }
    // Irrigação automática (§74) — antes de plantar/regar genérico
    if (tem('irrigacao', 'irrigar', 'aspersor', 'regar sozinho', 'rega automatica', 'regar automatico')) {
        return "💦 **Irrigação Automática:** construa o sistema ao lado do **rio ou lago** (nível 4, fabricado com canos de PVC, motor elétrico, vedação e aspersores de plástico, mais 300 SC de instalação) e ele **rega sozinho todas as plantações** que precisam, todo dia ao abrir o jogo.\n\nCada plantação puxa **1 litro** do rio/lago vizinho e a irrigação gasta **1 energia** por vez. Se o rio estiver sem litros ou faltar energia, ela não liga e avisa — recarregue a água no balão do rio. Plantou depois? Toque na Irrigação Automática e use **Irrigar agora**. Chega de regar uma por uma!";
    }
    // Girar o mapa (§74)
    if (tem('girar o mapa', 'girar mapa', 'rotacionar', 'virar o mapa', 'segurar o mapa')) {
        return "🗺️ **Girar o mapa:** **segure** o dedo ou o mouse parado sobre o mapa por um instante e **arraste para os lados** — a cidade gira de 90 em 90 graus, para você ver atrás dos prédios altos. Também tem o botão **Girar** no canto do mapa. Arrastar direto continua passeando pela cidade, tocar num lote abre o balão e o zoom segue nos botões ＋/－.";
    }
    // Plantar, regar, colher
    if (tem('plantar', 'semente', 'regar', 'rega', 'colher', 'colheita', 'adubo', 'adubar', 'plantacao', 'lote de terra', 'lotes de terra')) {
        return "🌱 **Plantar e colher:** os lotes livres do campo são de **terra**. Compre a **semente** da espécie na loja (aba Cidade), toque num lote de terra e plante — o lote fica verde conforme a planta cresce. Depois é só **regar 1 vez por dia** (você ganha 5 águas grátis por dia e o rio também fornece); sem regar, o crescimento pausa, mas a planta não morre.\n\nQuando ficar pronta, **colha**: o lote volta a ser terra livre, você recebe o produto, SC e **1 semente da mesma espécie** para replantar. Dica: **adubar** a plantação aumenta a colheita em 50%. Comece pelo milho: ele vira ração das galinhas no Moinho!";
    }
    // Encomendas dos comerciantes
    if (tem('encomenda', 'comerciante', 'atacado', 'npc dono', 'jose do frigorifico', 'dona maria')) {
        return "📦 **Encomendas dos comerciantes:** na aba **Encomendas**, donos de negócios da cidade (José do Frigorífico, Dona Maria da Padaria, Dra. Paula da Farmácia e outros) pedem produtos em atacado, pagando **acima do preço da cidade**. Aceite a encomenda e você tem **3 dias para entregar** o que ele pediu — pode produzir, comprar no mercado ou pedir ajuda de aliados e visitantes.\n\nAo entregar, o pagamento cai no seu saldo. Se não der tempo, a encomenda volta para a lista, sem multa. É um dos melhores jeitos de vender sua produção!";
    }
    // Alianças e ajuda
    if (tem('alianca', 'ajudar', 'ajuda', 'visitar', 'visita')) {
        return "🤝 **Alianças e ajuda no SolidWorld:** na aba **Aliança** você pode criar a sua (custa **10.000 SC**, até **50 membros**, com logo própria) ou entrar numa existente. Aliados se ajudam de verdade: regar as plantas, alimentar e dar água aos animais e ajudar a completar as encomendas uns dos outros — o custo sai de quem ajuda, com limite de **20 ajudas por dia**.\n\nE não precisa ser da aliança: ao **visitar** qualquer jogador (aba Rankings), você também pode ajudar se quiser. Todo mês o CEO pode lançar **missões mensais de aliança** com prêmio em SC para a vencedora, dividido entre os membros. Bora montar sua equipe?";
    }
    // Banco (cofre/juros) e Centro Comercial
    if (tem('cofre', 'juros', 'banco do jogo', 'banco solidworld', 'centro comercial', 'shopping')) {
        return "🏦 **Banco e Centro Comercial (itens Épicos):** o **Banco** (3.000 SC, nível 10) tem um **cofre de até 10.000 SC** que rende **1% ao dia** sobre o guardado, com teto de **50 SC/dia** — colete os juros no balão do banco e saque quando quiser, sem taxa. Cofre com 1.000 SC ou mais ainda aumenta o aluguel dos moradores em 10%.\n\nO **Centro Comercial** (4.000 SC, nível 11) é um shopping de verdade: abasteça a vitrine com seus produtos e os moradores compram todo dia, pagando **40% acima do preço da cidade** (teto de 150 SC/dia). São investimentos para quem já tem a cidade grande!";
    }
    // Farmácia, remédios e hospital
    if (tem('farmacia', 'remedio', 'hospital', 'medicinal', 'cha medicinal', 'xarope', 'pomada', 'comprimido')) {
        return "💊 **Cadeia medicinal:** plante **ervas medicinais** (camomila, hortelã, erva-cidreira, babosa e gengibre) e fabrique remédios no **Laboratório Farmacêutico** (1.000 SC, nível 5): chá medicinal, xarope, pomada de babosa e comprimido natural, todos com ingredientes da vida real.\n\nAbasteça a **Farmácia** (800 SC, nível 5) e os moradores compram os remédios todo dia (teto de 100 SC/dia). O **Hospital** também consome até 3 remédios por dia atendendo os moradores — cidade com saúde paga aluguel melhor!";
    }
    // Lojas da vida real
    if (tem('loja de roupa', 'pizzaria', 'sorveteria', 'floricultura', 'pet shop', 'lojas do jogo', 'fabrica textil', 'tecido', 'roupa', 'pizza', 'sorvete', 'buque')) {
        return "🛍️ **Lojas da vida real no SolidWorld:** plante algodão, tomate e flores, fabrique tecido, roupa, pizza, sorvete e buquês — e venda para os moradores nas lojas: **Loja de Roupas, Pizzaria, Sorveteria, Floricultura e Pet Shop** (ração de gato e cachorro).\n\nÉ só abastecer a loja no balão dela: os moradores compram todo dia pagando **25% acima do preço da cidade** (teto compartilhado de 100 SC/dia entre essas lojas) e cidade com comércio paga aluguel melhor. Sua cidade vira um bairro de verdade!";
    }
    // Água: rio, lago, litros, reservatório
    if (tem('reservatorio', 'bomba', 'litro', 'rio secou', 'rio seco', 'lago', 'recarregar rio', 'agua do rio', 'coletar agua')) {
        return "💧 **Água no SolidWorld:** cada lote de **rio guarda 100 litros** e o de **lago, 150 litros**. Coletar na mão rende **1 água por ciclo** de cada lote. Rios vizinhos se juntam num corpo só, e se secar, o lote volta a ser terra — dá para **recarregar** pagando uma taxa em SC.\n\nPara coletar mais, construa o **Reservatório com Bomba** ao lado do rio ou lago: ele é **fabricado com materiais** (plástico reciclado, canos de PVC, motor elétrico, vedação e tábuas, mais 250 SC de instalação), guarda **50 litros** e puxa até **10 litros por ciclo** gastando 1 de energia. Água é vida na sua cidade: rega plantas, mata a sede dos animais e move as fábricas!";
    }
    // Mercado entre jogadores
    if (tem('mercado entre jogadores', 'vender no mercado', 'vender produto', 'preco sugerido', 'grafico de velas', 'grafico', 'editar ordem', 'anunciar')) {
        return "📈 **Mercado entre jogadores:** na aba **Mercado** você anuncia seus produtos e recursos pelo preço que quiser (1 a 10.000 SC por unidade) e compra dos outros jogadores. Ao anunciar, as unidades ficam reservadas; dá para **editar a ordem** (preço e quantidade) ou cancelar quando quiser.\n\nO jogo mostra um **preço sugerido pela raridade** do item e um **gráfico de velas** com as negociações reais, para você ver se o item está valorizando. Filhotes e ovos fecundados também se vendem aqui. Produza, anuncie e negocie!";
    }
    // Missões e eventos
    if (tem('missao', 'missoes', 'evento')) {
        return "🎯 **Missões e eventos:** na aba **Missões** há missões sociais com prêmio em SC — construir escola e hospital, produzir pães, plantar árvores, gerar energia limpa e mais. Complete o objetivo e resgate o prêmio, pago da tesouraria do projeto.\n\nTambém há **eventos comunitários**, em que todos os jogadores contribuem juntos para uma meta coletiva e quem ajuda recebe prêmio e selo. E as **alianças** têm missões mensais criadas pelo CEO. Sempre tem um objetivo novo para a sua cidade!";
    }
    // Moradores e aluguel
    if (tem('morador', 'aluguel', 'npc', 'satisfacao')) {
        return "🏠 **Moradores e aluguel:** as casas da sua cidade recebem **moradores** (NPCs) que usam os serviços da cidade e **pagam aluguel em SC todo dia** — casa maior e mais rara, mais moradores e aluguel maior. Colete o aluguel no balão da casa (teto de 100 SC/dia).\n\nA **satisfação** dos moradores depende dos serviços: comida, saúde, educação, lazer e dinheiro. Cidade completa = aluguel com bônus; cidade sem serviços, os moradores vão embora. Construa mercado, escola, hospital, parque e banco para deixar todo mundo feliz!";
    }
    // Fábricas, produção, energia e estrada
    if (tem('fabrica', 'produzir', 'producao', 'receita', 'ingrediente', 'energia', 'estrada', 'asfalto', 'moinho', 'padaria', 'queijaria', 'frigorifico', 'abater', 'carne')) {
        return "🏭 **Fábricas e produção:** nada é automático no SolidWorld — você produz de verdade! Cada receita usa **ingredientes da vida real** (o bolo leva farinha, ovos, leite e açúcar) e o cartão mostra o que você tem, o que falta e onde conseguir cada ingrediente.\n\nAs fábricas consomem **energia** (e as que precisam, também **água**) a cada produção: gere energia com painel solar e turbina eólica. Para construir fábrica, loja ou casa, precisa de **estrada no lote vizinho** — ou construa **em cima do asfalto**, que a estrada vira o piso. O **Moinho** é manual e não gasta energia: perfeito para começar fazendo farinha e ração de galinha!\n\nE dá para produzir **em quantidade**: no balão da fábrica ou na aba **Produção**, escolha quantas produções quer de uma vez ou toque em **Máximo** para usar tudo o que seus ingredientes, energia, água e saldo permitem — o lote fica pronto junto, no mesmo tempo da receita.";
    }
    // Casas de animais / comprar animal
    if (tem('casa de animal', 'casas de animais', 'galinheiro', 'curral', 'pocilga', 'apiario', 'coelheira', 'viveiro', 'tanque de peixes', 'comprar animal', 'animal', 'vaca', 'porco', 'cabra', 'ovelha', 'cavalo', 'pato', 'peru', 'coelho', 'abelha', 'peixe', 'tilapia', 'cachorro', 'gato')) {
        return "🐄 **Animais e suas casas:** cada animal mora na **casa da sua espécie** — galinha no galinheiro, vaca e cabra no curral, peixe no tanque ao lado do rio ou lago. Cada casa tem um limite de moradores e tamanhos pequeno, médio e grande.\n\nPara comprar um animal, toque na casa e use os botões **Comprar animal** no balão (nas espécies de corte você escolhe **fêmea ou macho** pelo mesmo preço). Depois é cuidar: **ração da espécie + água** todo ciclo para ele produzir ovos, leite, lã e muito mais. São 14 espécies para colecionar!";
    }
    // Ganhar SC no jogo / limites / tesouraria
    if (tem('ganhar sc', 'ganho sc', 'ganhar solidcoin', 'ganhar no jogo', 'como ganho', 'limite diario', 'tesouraria', 'recompensa')) {
        return "🪙 **Como ganhar SC no SolidWorld:** o SC do jogo é o **mesmo saldo da sua conta** — nada de moeda separada. Você ganha colhendo plantações e produção dos animais (teto de **100 SC/dia**), coletando **aluguel** dos moradores (teto de 100 SC/dia), vendendo produtos para a cidade e no **mercado entre jogadores**, entregando **encomendas** dos comerciantes, completando **missões** e abastecendo **lojas, farmácia e shopping** para os moradores comprarem.\n\nTodas as recompensas saem da **tesouraria do projeto** (nada é criado do nada) e têm limites diários para o jogo ficar justo. Produza todo dia um pouquinho e sua cidade cresce!";
    }
    // Zoom, tela cheia, sons, mover
    if (tem('zoom', 'tela cheia', 'som', 'musica', 'mover de lugar', 'mover construcao', 'reorganizar')) {
        return "🗺️ **Controles do SolidWorld:** o **zoom** é pelos botões **＋ e －** no canto do mapa, com a porcentagem do tamanho (o botão ⟳ volta ao tamanho inicial). Arraste para passear pela cidade e toque numa construção, planta ou casa de animal para fazer tudo no **balão que aparece no local**.\n\nNo topo do jogo tem **tela cheia** (adapta para celular e PC) e o botão de **som**, com efeitos e música de fazendinha. E o botão **Colher tudo** na aba Cidade coleta de uma vez tudo que estiver pronto: plantações, animais, fábricas, aluguel, água do reservatório, resíduos e juros do Banco. Para reorganizar, use **\"Mover de lugar\"** no balão: é grátis e os animais, moradores e produções vão junto!";
    }
    // Nível, XP, lotes bloqueados, raridade do jogo
    if (doJogo && tem('nivel', 'xp', 'cadeado', 'desbloquear', 'raridade', 'epico', 'lendario', 'mitico')) {
        return "⭐ **Níveis e raridade:** tudo que você faz no SolidWorld dá **XP** — plantar, colher, construir, produzir. Subindo de nível, você desbloqueia itens novos e **mais área do campo** (os lotes com cadeado abrem nos níveis 5 e 10). Não há limite de nível: sua cidade sempre pode crescer!\n\nOs itens têm **raridade**: Comum, Incomum, Raro, Épico, Lendário e Mítico. Item mais raro custa mais, mas rende mais — e no mercado entre jogadores o preço sugerido acompanha a raridade.";
    }
    // Como jogar / começar / o que é (genérico do jogo)
    if (doJogo || tem('como comecar', 'como comeco', 'kit gratis', 'kit inicial', 'construir cidade', 'cidade no jogo')) {
        return "🌍 **SOLIDCOIN WORLD — construa seu mundo, movimente a economia, transforme vidas!** É o jogo de construir cidade e fazenda da SolidCoin: você planta, cria animais, fabrica produtos, vende para moradores e outros jogadores e ganha SC de verdade no seu saldo.\n\n**Como começar:** ao abrir o jogo você ganha um **kit grátis** — casa, galinheiro com 2 galinhas, milho plantado, árvores, estrada e um rio. Compre o **Moinho** (150 SC, nível 1), colha o milho, faça **ração de galinha**, alimente as galinhas e dê água: elas põem ovos! Regue as plantações todo dia, colete o aluguel dos moradores e vá expandindo: novas plantas, animais, fábricas, lojas, alianças e até banco e shopping.\n\nToque em qualquer lote para agir no balão do local. Pergunte ao SolidBot sobre 'plantar', 'ração', 'encomendas', 'aliança' ou 'como ganho SC' que eu explico cada parte. Bora construir sua cidade?";
    }
    return null;
}

// =========================================================================
// --- SOLIDCred (§76, 24/12/2026): empréstimos em SolidCoin a juros de
// banco tradicional. Score pelo uso real da plataforma sugere um limite;
// quem aprova/ajusta/bloqueia o limite é o CEO no Painel do CEO. Sem
// limite aprovado, ninguém empresta. Parcelas 1-6x (tabela Price),
// vencimento mensal, débito automático do saldo no vencimento quando
// houver saldo, multa de 2% + mora de 1%/mês no atraso, quitação
// antecipada descontando os juros futuros. O principal sai do saldo do
// CEO e as parcelas (principal + juros) voltam para o CEO — nenhum SC é
// criado. Destino MiniPay: registra solicitação de saque Web3 (Withdrawal
// Pendente) para o CEO processar na fila existente (a aprovação envia
// USDC na Celo); NÃO é saque automático na contratação.
// Taxa: média do Banco Central p/ crédito pessoal não consignado ficou
// em 6,54%/mês (out/2026, SGS 25464) e mediana de 6,47%/mês (dez/2026).
// SolidCred: 6,49%/mês no saldo da plataforma; MiniPay 7,99%/mês
// (+1,50 p.p. pelo custo/risco de sair da plataforma). Sem tarifas:
// CET = a própria taxa.
// =========================================================================
const SOLIDCred_TAXA_PLATAFORMA = 0.0649;
const SOLIDCred_TAXA_MINIPAY = 0.0799;
const SOLIDCred_MULTA_ATRASO = 0.02;   // 2% uma vez sobre a parcela
const SOLIDCred_MORA_MENSAL = 0.01;    // 1%/mês pro-rata die
const SOLIDCred_VALOR_MINIMO = 100;    // SC
const solidCredFilas = new Map();
function solidCredNaFila(userId, fn) {
    const chave = String(userId);
    const anterior = solidCredFilas.get(chave) || Promise.resolve();
    const atual = anterior.then(fn, fn);
    solidCredFilas.set(chave, atual.catch(() => {}));
    return atual;
}
const sc2 = n => Math.round(n * 100) / 100;

function solidCredSimular(valor, numParcelas, destino) {
    const taxa = destino === 'minipay' ? SOLIDCred_TAXA_MINIPAY : SOLIDCred_TAXA_PLATAFORMA;
    const pmt = valor * taxa / (1 - Math.pow(1 + taxa, -numParcelas));
    const valorParcela = sc2(pmt);
    let saldo = valor, totalJuros = 0;
    const parcelas = [];
    for (let i = 1; i <= numParcelas; i++) {
        const juros = sc2(saldo * taxa);
        let principal, valorP;
        if (i === numParcelas) { principal = sc2(saldo); valorP = sc2(principal + juros); }
        else { valorP = valorParcela; principal = sc2(valorP - juros); }
        saldo = sc2(saldo - principal);
        totalJuros = sc2(totalJuros + juros);
        parcelas.push({ numero: i, valor: valorP, principal, juros });
    }
    const totalPagar = sc2(parcelas.reduce((s, p) => s + p.valor, 0));
    return {
        valor, numParcelas, destino, taxaMensal: taxa,
        taxaAnual: Math.pow(1 + taxa, 12) - 1,
        valorParcela, totalJuros, totalPagar, parcelas,
        cetMensal: taxa, cetAnual: Math.pow(1 + taxa, 12) - 1
    };
}

// Score 0-1000 só com dados que existem na plataforma. A composição é
// mostrada ao usuário e ao CEO (nada de caixa-preta).
async function solidCredScore(user, extras) {
    extras = extras || {};
    const agora = Date.now();
    const criadoEm = user._id.getTimestamp ? user._id.getTimestamp().getTime() : agora;
    const diasConta = Math.max(0, Math.floor((agora - criadoEm) / 86400000));
    let txCount = extras.txCount, txVolumeEntrada = extras.txVolumeEntrada;
    if (txCount === undefined) {
        const agg = await Transaction.aggregate([
            { $match: { userId: user._id } },
            { $group: { _id: null, n: { $sum: 1 }, entradas: { $sum: { $cond: [{ $gt: ['$valor', 0] }, '$valor', 0] } } } }
        ]);
        txCount = agg.length ? agg[0].n : 0;
        txVolumeEntrada = agg.length ? agg[0].entradas : 0;
    }
    let nivelJogo = extras.nivelJogo;
    if (nivelJogo === undefined) {
        const perfil = await WorldProfile.findOne({ userId: user._id }).select('level').lean();
        nivelJogo = perfil ? (perfil.level || 1) : 0;
    }
    let indicados = extras.indicados;
    if (indicados === undefined) indicados = await User.countDocuments({ indicadoPor: user._id });
    let emprestimos = extras.emprestimos;
    if (!emprestimos) emprestimos = await SolidCredEmprestimo.find({ userId: user._id }).lean();
    let pagasEmDia = 0, pagasComAtraso = 0, atrasadasAgora = 0;
    for (const e of emprestimos) for (const p of e.parcelas) {
        if (p.status === 'paga' || p.status === 'quitada') { if (p.atrasoDias > 0) pagasComAtraso++; else pagasEmDia++; }
        else if (new Date(p.vencimento).getTime() < agora) atrasadasAgora++;
    }
    const patrimonio = Math.max(0, (user.saldo || 0) + (user.stakedAmount || 0));
    const composicao = [
        { rotulo: 'Tempo de conta', detalhe: diasConta + ' dia(s)', pontos: Math.min(150, diasConta * 2), maximo: 150 },
        { rotulo: 'Movimentação na plataforma', detalhe: txCount + ' transação(ões)', pontos: Math.min(200, txCount * 4), maximo: 200 },
        { rotulo: 'Volume recebido', detalhe: sc2(txVolumeEntrada).toLocaleString('pt-BR') + ' SC em entradas', pontos: Math.min(100, Math.floor(Math.log10(1 + txVolumeEntrada) * 25)), maximo: 100 },
        { rotulo: 'Saldo + staking', detalhe: sc2(patrimonio).toLocaleString('pt-BR') + ' SC', pontos: Math.min(150, Math.floor(Math.log10(1 + patrimonio) * 40)), maximo: 150 },
        { rotulo: 'Sócio ativo', detalhe: user.statusSocio === 'Ativo' ? 'sim' : 'não', pontos: user.statusSocio === 'Ativo' ? 100 : 0, maximo: 100 },
        { rotulo: 'SolidWorld', detalhe: nivelJogo ? 'nível ' + nivelJogo : 'sem cidade', pontos: Math.min(100, nivelJogo * 5), maximo: 100 },
        { rotulo: 'Indicações', detalhe: indicados + ' indicado(s)', pontos: Math.min(50, indicados * 10), maximo: 50 },
        { rotulo: 'Parcelas SolidCred em dia', detalhe: pagasEmDia + ' paga(s) em dia', pontos: Math.min(150, pagasEmDia * 15), maximo: 150 },
        { rotulo: 'Atrasos SolidCred', detalhe: pagasComAtraso + ' paga(s) com atraso, ' + atrasadasAgora + ' atrasada(s) agora', pontos: -(pagasComAtraso * 60 + atrasadasAgora * 150), maximo: 0 }
    ];
    let score = composicao.reduce((s, c) => s + c.pontos, 0);
    score = Math.max(0, Math.min(1000, Math.round(score)));
    const faixa = score >= 900 ? 'Excelente' : score >= 750 ? 'Muito bom' : score >= 600 ? 'Bom' : score >= 400 ? 'Regular' : 'Baixo';
    // Sugestão (o CEO decide): abaixo de 400 não sugere; depois cresce
    // 8 SC por ponto acima de 350, arredondado p/ 50, teto 20.000 SC.
    const sugestaoLimite = score < 400 ? 0 : Math.min(20000, Math.round(((score - 350) * 8) / 50) * 50);
    return { score, faixa, composicao, sugestaoLimite, pagasEmDia, pagasComAtraso, atrasadasAgora };
}

function solidCredEncargosAtraso(parcela, agora) {
    const dias = Math.floor((agora - new Date(parcela.vencimento).getTime()) / 86400000);
    if (dias <= 0) return { dias: 0, multa: 0, mora: 0, total: parcela.valor };
    const multa = sc2(parcela.valor * SOLIDCred_MULTA_ATRASO);
    const mora = sc2(parcela.valor * SOLIDCred_MORA_MENSAL * dias / 30);
    return { dias, multa, mora, total: sc2(parcela.valor + multa + mora) };
}

function solidCredSerializar(e, agora) {
    agora = agora || Date.now();
    return {
        id: String(e._id), valor: e.valor, destino: e.destino, taxaMensal: e.taxaMensal,
        numParcelas: e.numParcelas, valorParcela: e.valorParcela, totalJuros: e.totalJuros,
        totalPagar: e.totalPagar, status: e.status, contratadoEm: e.contratadoEm,
        saqueMiniPayStatus: e.destino === 'minipay' ? 'solicitacao-registrada' : null,
        principalRestante: sc2(e.parcelas.filter(p => p.status === 'aberta').reduce((s, p) => s + p.principal, 0)),
        parcelas: e.parcelas.map(p => {
            const enc = p.status === 'aberta' ? solidCredEncargosAtraso(p, agora) : { dias: p.atrasoDias || 0, multa: 0, mora: 0, total: p.valorPago || p.valor };
            return { numero: p.numero, vencimento: p.vencimento, valor: p.valor, principal: p.principal, juros: p.juros, status: p.status, pagaEm: p.pagaEm, valorPago: p.valorPago, atrasoDias: enc.dias, multa: enc.multa, mora: enc.mora, totalDevido: enc.total };
        })
    };
}

// Débito automático: parcela vencida debita do saldo se houver saldo
// para ela inteira (com encargos); sem saldo, fica atrasada (nunca
// deixa o saldo negativo). Crédito vai para o CEO.
async function solidCredProcessarVencidas(userId) {
    return solidCredNaFila(userId, async () => {
        const agora = Date.now();
        const emprestimos = await SolidCredEmprestimo.find({ userId, status: 'ativo' });
        let debitadas = 0;
        for (const e of emprestimos) {
            let mudou = false;
            for (const p of e.parcelas) {
                if (p.status !== 'aberta' || new Date(p.vencimento).getTime() > agora) continue;
                const enc = solidCredEncargosAtraso(p, agora);
                const debitado = await User.findOneAndUpdate(
                    { _id: userId, saldo: { $gte: enc.total } },
                    { $inc: { saldo: -enc.total } }, { new: true });
                if (!debitado) continue; // sem saldo: continua atrasada
                await User.updateOne({ email: ADMIN_EMAIL }, { $inc: { saldo: enc.total } });
                const admin = await User.findOne({ email: ADMIN_EMAIL }).select('_id nome').lean();
                p.status = 'paga'; p.pagaEm = new Date(); p.valorPago = enc.total; p.atrasoDias = enc.dias;
                mudou = true; debitadas++;
                await Transaction.create([
                    { userId, tipo: 'SolidCred Parcela', descricao: 'Parcela ' + p.numero + '/' + e.numParcelas + ' debitada automaticamente' + (enc.dias > 0 ? ' (com ' + enc.dias + ' dia(s) de atraso, multa e mora)' : ''), valor: -enc.total },
                    { userId: admin._id, tipo: 'SolidCred Recebimento', descricao: 'Parcela ' + p.numero + '/' + e.numParcelas + ' de ' + debitado.nome, valor: enc.total }
                ]);
            }
            if (mudou) {
                if (e.parcelas.every(p => p.status !== 'aberta')) { e.status = 'quitado'; e.quitadoEm = new Date(); }
                await e.save();
            }
        }
        return debitadas;
    });
}

async function solidCredResumoUsuario(user) {
    const [perfil, emprestimos] = await Promise.all([
        SolidCredPerfil.findOne({ userId: user._id }).lean(),
        SolidCredEmprestimo.find({ userId: user._id }).sort({ contratadoEm: -1 }).lean()
    ]);
    const scoreInfo = await solidCredScore(user, { emprestimos });
    const limiteAprovado = perfil ? (perfil.limiteAprovado || 0) : 0;
    const bloqueado = perfil ? !!perfil.bloqueado : false;
    const principalEmAberto = sc2(emprestimos.filter(e => e.status === 'ativo')
        .reduce((s, e) => s + e.parcelas.filter(p => p.status === 'aberta').reduce((a, p) => a + p.principal, 0), 0));
    const temAtraso = scoreInfo.atrasadasAgora > 0;
    return {
        score: scoreInfo.score, faixa: scoreInfo.faixa, composicao: scoreInfo.composicao,
        sugestaoLimite: scoreInfo.sugestaoLimite,
        limiteAprovado, bloqueado, principalEmAberto,
        limiteDisponivel: bloqueado || temAtraso ? 0 : Math.max(0, sc2(limiteAprovado - principalEmAberto)),
        temAtraso,
        taxas: { plataforma: SOLIDCred_TAXA_PLATAFORMA, minipay: SOLIDCred_TAXA_MINIPAY },
        valorMinimo: SOLIDCred_VALOR_MINIMO,
        minipayWalletSalva: !!user.minipayWallet,
        // §76.1: carteira salva volta p/ o campo já vir preenchido
        // (editável) ao escolher destino MiniPay na contratação.
        minipayWallet: user.minipayWallet ? String(user.minipayWallet).trim() : '',
        avisoMiniPay: 'O saque para MiniPay fica registrado como solicitação e o CEO processa na fila de saques Web3 (a aprovação envia USDC na rede Celo). Não é instantâneo nem automático na contratação.',
        emprestimos: emprestimos.map(e => solidCredSerializar(e))
    };
}

app.get('/api/solidcred', checkAuthenticated, async (req, res) => {
    try {
        await solidCredProcessarVencidas(req.session.user.id);
        const user = await User.findById(req.session.user.id);
        if (!user) return res.status(401).json({ sucesso: false, mensagem: 'Acesso não autorizado.' });
        res.json({ sucesso: true, solidcred: await solidCredResumoUsuario(user), saldo: user.saldo });
    } catch (e) { console.error('SolidCred resumo:', e); res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o SolidCred.' }); }
});

app.post('/api/solidcred/simular', checkAuthenticated, async (req, res) => {
    try {
        const valor = sc2(parseFloat(req.body.valor));
        const numParcelas = parseInt(req.body.parcelas, 10);
        if (!valor || valor < SOLIDCred_VALOR_MINIMO) return res.status(400).json({ sucesso: false, mensagem: 'Valor mínimo de ' + SOLIDCred_VALOR_MINIMO + ' SC.' });
        if (!numParcelas || numParcelas < 1 || numParcelas > 6) return res.status(400).json({ sucesso: false, mensagem: 'Parcele de 1 a 6 vezes.' });
        res.json({ sucesso: true, simulacoes: { plataforma: solidCredSimular(valor, numParcelas, 'plataforma'), minipay: solidCredSimular(valor, numParcelas, 'minipay') } });
    } catch (e) { res.status(500).json({ sucesso: false, mensagem: 'Erro ao simular.' }); }
});

app.post('/api/solidcred/contratar', checkAuthenticated, async (req, res) => {
    try {
        const resultado = await solidCredNaFila(req.session.user.id, async () => {
            const valor = sc2(parseFloat(req.body.valor));
            const numParcelas = parseInt(req.body.parcelas, 10);
            const destino = req.body.destino === 'minipay' ? 'minipay' : 'plataforma';
            if (!valor || valor < SOLIDCred_VALOR_MINIMO) return { status: 400, mensagem: 'Valor mínimo de ' + SOLIDCred_VALOR_MINIMO + ' SC.' };
            if (!numParcelas || numParcelas < 1 || numParcelas > 6) return { status: 400, mensagem: 'Parcele de 1 a 6 vezes.' };
            const user = await User.findById(req.session.user.id);
            if (!user) return { status: 401, mensagem: 'Acesso não autorizado.' };
            if (user.email === ADMIN_EMAIL) return { status: 400, mensagem: 'A conta do CEO é quem empresta no SolidCred.' };
            const resumo = await solidCredResumoUsuario(user);
            if (resumo.bloqueado) return { status: 403, mensagem: 'Seu SolidCred está bloqueado pelo CEO. Fale com o suporte da plataforma.' };
            if (resumo.temAtraso) return { status: 403, mensagem: 'Você tem parcela do SolidCred atrasada. Regularize para contratar de novo.' };
            if (resumo.limiteAprovado <= 0) return { status: 403, mensagem: 'Você ainda não tem limite aprovado pelo CEO no SolidCred. Seu score sugere ' + resumo.sugestaoLimite.toLocaleString('pt-BR') + ' SC — o CEO analisa e define o limite.' };
            if (valor > resumo.limiteDisponivel) return { status: 400, mensagem: 'Valor acima do seu limite disponível (' + resumo.limiteDisponivel.toLocaleString('pt-BR') + ' SC).' };
            // §76.1: campo de carteira na própria contratação. Se o
            // usuário digitou um endereço, vale ele; se deixou vazio,
            // vale a carteira já salva. Validação ANTES de debitar:
            // endereço inválido recusa sem contratar e sem debitar.
            let carteiraMiniPay = '';
            if (destino === 'minipay') {
                carteiraMiniPay = String(req.body.carteiraMiniPay || req.body.minipayWallet || '').trim()
                    || (user.minipayWallet ? String(user.minipayWallet).trim() : '');
                if (!/^0x[0-9a-fA-F]{40}$/.test(carteiraMiniPay)) return { status: 400, mensagem: 'Informe um endereço MiniPay / Celo válido no campo da carteira (começa com 0x e tem 42 caracteres). Nada foi contratado nem debitado.' };
            }
            // Principal sai do saldo do CEO (atômico): sem saldo, não empresta.
            const adminDebit = await User.findOneAndUpdate(
                { email: ADMIN_EMAIL, saldo: { $gte: valor } },
                { $inc: { saldo: -valor } }, { new: true });
            if (!adminDebit) return { status: 400, mensagem: 'O cofre do SolidCred está sem saldo no momento. Tente um valor menor ou volte depois.' };
            try {
                const sim = solidCredSimular(valor, numParcelas, destino);
                const agora = new Date();
                const parcelas = sim.parcelas.map(p => {
                    const venc = new Date(agora); venc.setMonth(venc.getMonth() + p.numero);
                    return { numero: p.numero, vencimento: venc, valor: p.valor, principal: p.principal, juros: p.juros, status: 'aberta' };
                });
                let saqueId = null;
                if (destino === 'plataforma') {
                    await User.updateOne({ _id: user._id }, { $inc: { saldo: valor } });
                } else {
                    const saque = await Withdrawal.create({
                        userId: user._id, nomeUsuario: user.nome, emailUsuario: user.email,
                        solanaWallet: 'MiniPay: ' + carteiraMiniPay, valor, status: 'Pendente'
                    });
                    saqueId = saque._id;
                }
                const emprestimo = await SolidCredEmprestimo.create({
                    userId: user._id, valor, destino, taxaMensal: sim.taxaMensal, numParcelas,
                    valorParcela: sim.valorParcela, totalJuros: sim.totalJuros, totalPagar: sim.totalPagar,
                    parcelas, status: 'ativo', saqueMiniPayId: saqueId
                });
                // §76.1: a carteira informada vira a carteira MiniPay
                // salva do usuário (já vem preenchida da próxima vez e
                // aparece na seção Carteiras). Só muda se ele digitou
                // outra — destino plataforma não mexe na carteira.
                if (destino === 'minipay' && carteiraMiniPay !== String(user.minipayWallet || '').trim()) {
                    await User.updateOne({ _id: user._id }, { $set: { minipayWallet: carteiraMiniPay } });
                }
                await Transaction.create([
                    { userId: user._id, tipo: 'SolidCred Empréstimo', descricao: valor.toLocaleString('pt-BR') + ' SC em ' + numParcelas + 'x de ' + sim.valorParcela.toLocaleString('pt-BR') + ' SC (' + (sim.taxaMensal * 100).toFixed(2).replace('.', ',') + '%/mês, destino ' + (destino === 'minipay' ? 'MiniPay — solicitação registrada p/ o CEO processar' : 'saldo na plataforma') + ')', valor: destino === 'plataforma' ? valor : 0 },
                    { userId: adminDebit._id, tipo: 'SolidCred Empréstimo Concedido', descricao: 'Para ' + user.nome + ' (' + numParcelas + 'x, destino ' + destino + ')', valor: -valor }
                ]);
                const userAtual = await User.findById(user._id).select('saldo').lean();
                return { status: 200, mensagem: destino === 'minipay'
                    ? 'Empréstimo contratado! A solicitação de saque MiniPay ficou registrada e o CEO processa na fila de saques Web3 (não é instantâneo). As parcelas vencem mensalmente e debitam do seu saldo.'
                    : 'Empréstimo contratado! ' + valor.toLocaleString('pt-BR') + ' SC caíram no seu saldo. As parcelas vencem mensalmente e debitam automaticamente do saldo.',
                    emprestimo: solidCredSerializar(emprestimo.toObject()), saldo: userAtual.saldo };
            } catch (err) {
                await User.updateOne({ email: ADMIN_EMAIL }, { $inc: { saldo: valor } }); // estorno
                throw err;
            }
        });
        res.status(resultado.status).json({ sucesso: resultado.status === 200, mensagem: resultado.mensagem, emprestimo: resultado.emprestimo, saldo: resultado.saldo });
    } catch (e) { console.error('SolidCred contratar:', e); res.status(500).json({ sucesso: false, mensagem: 'Erro ao contratar. Nada foi debitado.' }); }
});

app.post('/api/solidcred/pagar', checkAuthenticated, async (req, res) => {
    try {
        const resultado = await solidCredNaFila(req.session.user.id, async () => {
            const e = await SolidCredEmprestimo.findOne({ _id: req.body.emprestimoId, userId: req.session.user.id, status: 'ativo' });
            if (!e) return { status: 404, mensagem: 'Empréstimo não encontrado ou já quitado.' };
            const agora = Date.now();
            const abertas = e.parcelas.filter(p => p.status === 'aberta');
            if (!abertas.length) return { status: 400, mensagem: 'Nada em aberto neste empréstimo.' };
            let total, descricao;
            if (req.body.quitar) {
                // Quitação antecipada: principal restante + encargos das
                // vencidas; juros futuros são descontados.
                total = 0;
                for (const p of abertas) {
                    const enc = solidCredEncargosAtraso(p, agora);
                    total = sc2(total + p.principal + (enc.dias > 0 ? enc.multa + enc.mora + p.juros : 0));
                }
                descricao = 'Quitação antecipada do SolidCred (juros futuros descontados)';
            } else {
                const p = abertas[0];
                total = solidCredEncargosAtraso(p, agora).total;
                descricao = 'Parcela ' + p.numero + '/' + e.numParcelas + ' do SolidCred';
            }
            const debitado = await User.findOneAndUpdate(
                { _id: req.session.user.id, saldo: { $gte: total } },
                { $inc: { saldo: -total } }, { new: true });
            if (!debitado) return { status: 400, mensagem: 'Saldo insuficiente: precisa de ' + total.toLocaleString('pt-BR') + ' SC. Nada foi debitado.' };
            await User.updateOne({ email: ADMIN_EMAIL }, { $inc: { saldo: total } });
            const admin = await User.findOne({ email: ADMIN_EMAIL }).select('_id').lean();
            if (req.body.quitar) {
                for (const p of abertas) {
                    const enc = solidCredEncargosAtraso(p, agora);
                    p.status = 'quitada'; p.pagaEm = new Date(); p.atrasoDias = enc.dias;
                    p.valorPago = sc2(p.principal + (enc.dias > 0 ? enc.multa + enc.mora + p.juros : 0));
                }
                e.status = 'quitado'; e.quitadoEm = new Date();
            } else {
                const p = abertas[0];
                const enc = solidCredEncargosAtraso(p, agora);
                p.status = 'paga'; p.pagaEm = new Date(); p.valorPago = total; p.atrasoDias = enc.dias;
                if (e.parcelas.every(x => x.status !== 'aberta')) { e.status = 'quitado'; e.quitadoEm = new Date(); }
            }
            await e.save();
            await Transaction.create([
                { userId: req.session.user.id, tipo: 'SolidCred Pagamento', descricao, valor: -total },
                { userId: admin._id, tipo: 'SolidCred Recebimento', descricao: descricao + ' — ' + debitado.nome, valor: total }
            ]);
            const userAtual = await User.findById(req.session.user.id).select('saldo').lean();
            return { status: 200, mensagem: 'Pago: ' + total.toLocaleString('pt-BR') + ' SC.', emprestimo: solidCredSerializar(e.toObject()), saldo: userAtual.saldo };
        });
        res.status(resultado.status).json({ sucesso: resultado.status === 200, mensagem: resultado.mensagem, emprestimo: resultado.emprestimo, saldo: resultado.saldo });
    } catch (e) { console.error('SolidCred pagar:', e); res.status(500).json({ sucesso: false, mensagem: 'Erro ao pagar. Nada foi debitado.' }); }
});

app.get('/api/admin/solidcred', isAdmin, async (req, res) => {
    try {
        const [users, perfis, emprestimos, txAgg, worldPerfis, indicadosAgg] = await Promise.all([
            User.find({ email: { $ne: ADMIN_EMAIL } }).select('nome email saldo stakedAmount statusSocio minipayWallet indicadoPor').lean(),
            SolidCredPerfil.find({}).lean(),
            SolidCredEmprestimo.find({}).sort({ contratadoEm: -1 }).lean(),
            Transaction.aggregate([{ $group: { _id: '$userId', n: { $sum: 1 }, entradas: { $sum: { $cond: [{ $gt: ['$valor', 0] }, '$valor', 0] } } } }]),
            WorldProfile.find({}).select('userId level').lean(),
            User.aggregate([{ $match: { indicadoPor: { $ne: null } } }, { $group: { _id: '$indicadoPor', n: { $sum: 1 } } }])
        ]);
        const perfilPor = new Map(perfis.map(p => [String(p.userId), p]));
        const txPor = new Map(txAgg.map(t => [String(t._id), t]));
        const nivelPor = new Map(worldPerfis.map(w => [String(w.userId), w.level || 1]));
        const indPor = new Map(indicadosAgg.map(i => [String(i._id), i.n]));
        const empPor = new Map();
        for (const e of emprestimos) { const k = String(e.userId); if (!empPor.has(k)) empPor.set(k, []); empPor.get(k).push(e); }
        const nomePor = new Map(users.map(u => [String(u._id), u.nome]));
        const lista = [];
        for (const u of users) {
            const tx = txPor.get(String(u._id)) || { n: 0, entradas: 0 };
            const info = await solidCredScore(u, { txCount: tx.n, txVolumeEntrada: tx.entradas, nivelJogo: nivelPor.get(String(u._id)) || 0, indicados: indPor.get(String(u._id)) || 0, emprestimos: empPor.get(String(u._id)) || [] });
            const perfil = perfilPor.get(String(u._id));
            const emAberto = (empPor.get(String(u._id)) || []).filter(e => e.status === 'ativo')
                .reduce((s, e) => s + e.parcelas.filter(p => p.status === 'aberta').reduce((a, p) => a + p.principal, 0), 0);
            lista.push({
                userId: String(u._id), nome: u.nome, email: u.email, saldo: u.saldo,
                socio: u.statusSocio === 'Ativo', score: info.score, faixa: info.faixa,
                sugestaoLimite: info.sugestaoLimite,
                limiteAprovado: perfil ? (perfil.limiteAprovado || 0) : 0,
                bloqueado: perfil ? !!perfil.bloqueado : false,
                principalEmAberto: sc2(emAberto), atrasadasAgora: info.atrasadasAgora
            });
        }
        lista.sort((a, b) => b.score - a.score);
        const ativos = emprestimos.filter(e => e.status === 'ativo');
        const agora = Date.now();
        const inadimplentes = [];
        for (const e of ativos) for (const p of e.parcelas) {
            if (p.status === 'aberta' && new Date(p.vencimento).getTime() < agora) {
                const enc = solidCredEncargosAtraso(p, agora);
                inadimplentes.push({ userId: String(e.userId), nome: nomePor.get(String(e.userId)) || '', emprestimoId: String(e._id), parcela: p.numero, vencimento: p.vencimento, diasAtraso: enc.dias, totalDevido: enc.total });
            }
        }
        const admin = await User.findOne({ email: ADMIN_EMAIL }).select('saldo').lean();
        res.json({ sucesso: true, solidcred: {
            saldoCeo: admin ? admin.saldo : 0,
            taxas: { plataforma: SOLIDCred_TAXA_PLATAFORMA, minipay: SOLIDCred_TAXA_MINIPAY },
            carteira: {
                emprestimosAtivos: ativos.length,
                principalEmAberto: sc2(ativos.reduce((s, e) => s + e.parcelas.filter(p => p.status === 'aberta').reduce((a, p) => a + p.principal, 0), 0)),
                totalEmprestado: sc2(emprestimos.reduce((s, e) => s + e.valor, 0)),
                jurosRecebidos: sc2(emprestimos.reduce((s, e) => s + e.parcelas.filter(p => p.status !== 'aberta').reduce((a, p) => a + Math.max(0, (p.valorPago || 0) - p.principal), 0), 0)),
                inadimplentes: inadimplentes.length
            },
            usuarios: lista, inadimplentes,
            emprestimos: emprestimos.slice(0, 50).map(e => Object.assign(solidCredSerializar(e), { nome: nomePor.get(String(e.userId)) || '' }))
        } });
    } catch (e) { console.error('Admin SolidCred:', e); res.status(500).json({ sucesso: false, mensagem: 'Erro ao carregar o SolidCred do CEO.' }); }
});

app.post('/api/admin/solidcred/limite', isAdmin, async (req, res) => {
    try {
        const limite = sc2(parseFloat(req.body.limite));
        if (isNaN(limite) || limite < 0 || limite > 1000000) return res.status(400).json({ sucesso: false, mensagem: 'Limite inválido (0 a 1.000.000 SC).' });
        const user = await User.findById(req.body.userId);
        if (!user || user.email === ADMIN_EMAIL) return res.status(404).json({ sucesso: false, mensagem: 'Usuário não encontrado.' });
        const info = await solidCredScore(user);
        const perfil = await SolidCredPerfil.findOneAndUpdate(
            { userId: user._id },
            { $set: { limiteAprovado: limite, bloqueado: !!req.body.bloqueado, limiteDefinidoEm: new Date(), scoreNaDefinicao: info.score, sugestaoNaDefinicao: info.sugestaoLimite } },
            { upsert: true, new: true });
        res.json({ sucesso: true, mensagem: 'Limite de ' + user.nome + ': ' + limite.toLocaleString('pt-BR') + ' SC' + (perfil.bloqueado ? ' (bloqueado)' : '') + '.', perfil: { limiteAprovado: perfil.limiteAprovado, bloqueado: perfil.bloqueado } });
    } catch (e) { console.error('Admin SolidCred limite:', e); res.status(500).json({ sucesso: false, mensagem: 'Erro ao salvar o limite.' }); }
});


// §77 SolidBot organizado por categorias: explica TODAS as funções do
// usuário. Menu clicável (sugestoes), respostas passo a passo, sem
// promessa de ganho/aprovação/saque instantâneo. O SolidWorld segue
// na função própria (§66), sem mudança nas respostas do jogo.
const SOLIDBOT_CATEGORIAS = [
    { id: 'conta', icone: '👤', nome: 'Conta e saldo', perguntas: ['Como me cadastro e ganho 250 SC?', 'Onde vejo meu saldo e extrato?', 'Como pego o comprovante de uma transação?', 'Como transfiro SC para outra pessoa?', 'Como compro SolidCoins via Pix?', 'Como deposito SC de outra carteira?', 'Por que parte do meu saldo está bloqueada?'] },
    { id: 'ganhar', icone: '🪙', nome: 'Ganhar SC', perguntas: ['Quais são os jeitos de ganhar SC?', 'Como funciona o staking?', 'Como funciona NFT, avatar e farm?', 'Como funciona o mercado de FIIs e ações?', 'O que é a Pool de Liquidez?', 'O que são os Links & Parcerias?', 'Como resgato rendimento na Celo (MetaMask)?'] },
    { id: 'usar', icone: '🛍️', nome: 'Usar minhas SC', perguntas: ['Como compro gift card com SC?', 'Como faço recarga de celular?', 'Como resgato um código Gift SC?', 'Como funciona o NFC?', 'O que são as Cédulas SolidCoin?'] },
    { id: 'world', icone: '🌍', nome: 'SolidWorld (jogo da cidade)', perguntas: ['Como jogo o SolidWorld?', 'Como ganho SC no jogo?', 'Como alimento as galinhas?', 'O que são as encomendas?', 'Como funciona a aliança?', 'Como girar o mapa e irrigar sozinho?'] },
    { id: 'cred', icone: '🏦', nome: 'SolidCred (empréstimo)', perguntas: ['Como funciona o SolidCred?', 'O que é o score e como ele sobe?', 'Como consigo limite no SolidCred?', 'Como pago ou quito as parcelas?', 'Empréstimo para MiniPay: como funciona?'] },
    { id: 'saques', icone: '💸', nome: 'Saques e carteiras', perguntas: ['Como saco via Pix?', 'Como saco para a MiniPay?', 'Como salvo minha carteira?', 'Onde vejo o histórico dos meus saques?'] },
    { id: 'clube', icone: '💎', nome: 'Clube de Sócios e indicações', perguntas: ['Como funciona o Clube de Sócios?', 'Como ganho indicando amigos?', 'Como jogo o SolidCrush Saga?'] },
    { id: 'ajuda', icone: '🆘', nome: 'Ajuda e suporte', perguntas: ['Ver todas as categorias', 'Como falo com o suporte?', 'Esqueci minha senha, e agora?'] }
];
function solidBotMenuCategorias() {
    return {
        resposta: "Olá! Eu sou o **SolidBot** 🤖, o assistente da SolidCoin. Eu explico **todas as funções da plataforma** passo a passo.\n\nEscolha uma categoria abaixo ou digite sua dúvida do seu jeito (pode ser sem acento):",
        sugestoes: SOLIDBOT_CATEGORIAS.map(c => c.icone + ' ' + c.nome)
    };
}
function solidBotCategoria(id) {
    const c = SOLIDBOT_CATEGORIAS.find(x => x.id === id);
    const intros = {
        conta: "👤 **Conta e saldo:** cadastro com bônus, saldo, extrato com comprovante, transferência entre usuários, compra via Pix e depósito. Toque numa pergunta:",
        ganhar: "🪙 **Ganhar SC:** staking, NFT com farm, mercado de FIIs e ações, Pool de Liquidez, links parceiros e rendimento na Celo. Toque numa pergunta:",
        usar: "🛍️ **Usar minhas SC:** gift cards, recarga de celular, código Gift SC, NFC e Cédulas. Toque numa pergunta:",
        world: "🌍 **SolidWorld:** o jogo de construir cidade e fazenda que paga SC no seu saldo. Toque numa pergunta:",
        cred: "🏦 **SolidCred:** empréstimo em SC com score, limite aprovado pelo CEO e até 6 parcelas. Toque numa pergunta:",
        saques: "💸 **Saques e carteiras:** Pix VIP para sócios, MiniPay/Celo, Solana e histórico. Toque numa pergunta:",
        clube: "💎 **Clube de Sócios e indicações:** planos mensais, bônus por indicar amigos e o jogo SolidCrush Saga. Toque numa pergunta:",
        ajuda: "🆘 **Ajuda e suporte:** categorias, contato oficial e senha. Toque numa pergunta:"
    };
    return { resposta: intros[id], sugestoes: c.perguntas.concat(['↩ Ver todas as categorias']) };
}
function solidBotResponderPlataforma(mensagem) {
    const m = ' ' + String(mensagem || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + ' ';
    const tem = (...p) => p.some(x => m.includes(x));
    const cat = id => SOLIDBOT_CATEGORIAS.find(c => c.id === id).perguntas.concat(['↩ Ver todas as categorias']);
    const R = (resposta, id) => ({ resposta, sugestoes: id ? cat(id) : SOLIDBOT_CATEGORIAS.map(c => c.icone + ' ' + c.nome) });

    // --- Menu / categorias (botões clicáveis) ---
    if (tem('ver todas as categorias', 'todas as categorias', 'menu do solidbot', 'categorias', 'o que voce sabe', 'o que vc sabe') && !tem('suporte', 'senha')) return solidBotMenuCategorias();
    const rotulo = m.trim().replace(/^[^a-z]+/, '');
    if (rotulo === 'conta e saldo') return solidBotCategoria('conta');
    if (rotulo === 'ganhar sc') return solidBotCategoria('ganhar');
    if (rotulo === 'usar minhas sc') return solidBotCategoria('usar');
    if (rotulo.startsWith('solidworld (jogo')) return solidBotCategoria('world');
    if (rotulo.startsWith('solidcred (emprestimo)')) return solidBotCategoria('cred');
    if (rotulo === 'saques e carteiras') return solidBotCategoria('saques');
    if (rotulo === 'clube de socios e indicacoes') return solidBotCategoria('clube');
    if (rotulo === 'ajuda e suporte') return solidBotCategoria('ajuda');
    if (/^\s*(oi|ola|bom dia|boa tarde|boa noite|e ai|hey)\b/.test(m)) return solidBotMenuCategorias();

    // --- SolidCred (antes de saque/minipay genéricos) ---
    if (tem('solidcred', 'emprestimo', 'emprestar', 'score', 'parcel', 'quitar', 'quitação', 'quitacao')) {
        if (tem('score') && tem('sobe', 'subir', 'melhorar', 'aumentar', 'calcula', 'o que e', 'que e')) {
            return R("🏦 **Seu score no SolidCred** vai de **0 a 1000** e nasce do uso real da plataforma: tempo de conta, movimentação, saldo e staking, ser sócio, nível no SolidWorld, indicações e parcelas pagas em dia. Na seção **SolidCred** você vê a composição completa, ponto a ponto.\n\nPara o score subir: use a plataforma, movimente seu saldo, seja sócio, jogue o SolidWorld e pague as parcelas em dia. Atraso derruba a nota. O score **sugere** um limite — quem aprova é o CEO.", 'cred');
        }
        if (tem('limite') && tem('consigo', 'conseguir', 'aprov', 'libera', 'aumentar', 'como')) {
            return R("🏦 **Limite do SolidCred:** o sistema sugere um valor pelo seu score, mas **quem aprova o limite é o CEO** — ele pode dar o valor sugerido, mais ou menos, ou bloquear. Sem limite aprovado, não há empréstimo, e a aprovação **não é garantida**.\n\nNa seção **SolidCred** você vê seu score, a sugestão e o limite aprovado/disponível. Usar a plataforma faz o score subir e melhora a sugestão.", 'cred');
        }
        if (tem('pago', 'pagar', 'quito', 'quitar', 'atraso', 'atrasada', 'vencimento')) {
            return R("🏦 **Pagar o SolidCred:** as parcelas vencem **mensalmente** e debitam do seu saldo no vencimento. Na seção **SolidCred**, em **Meus empréstimos**, você pode **pagar a próxima parcela** ou **quitar tudo** antes — quitando, os juros futuros são descontados.\n\nSe atrasar: multa de **2% + mora de 1%/mês**, novo empréstimo fica bloqueado e o score cai. Pagar em dia faz o score subir.", 'cred');
        }
        if (tem('minipay', 'carteira')) {
            return R("🏦 **SolidCred para MiniPay:** ao contratar, escolha o destino **Sacar para MiniPay (7,99%/mês)** — as parcelas ficam mais caras que na plataforma (6,49%/mês). Aparece o campo do **endereço MiniPay / Celo (0x...)**: se sua carteira já estiver salva, ele vem preenchido; senão, digite ali e ela fica salva.\n\nA solicitação de saque fica registrada e o **CEO processa na fila de saques Web3**: passa por aprovação e **não é instantâneo**. Confira o endereço antes de confirmar.", 'cred');
        }
        return R("🏦 **SolidCred — empréstimo em SolidCoin:** na seção **SolidCred** você vê seu **score** (0 a 1000, pelo uso da plataforma). O score sugere um limite, mas **quem aprova é o CEO**. Com limite aprovado, escolha o valor (mínimo 100 SC) e parcele em **até 6x mensais**: **6,49%/mês** com o saldo na plataforma ou **7,99%/mês** sacando para a MiniPay.\n\nA simulação mostra parcela, juros e total antes de contratar — sem surpresa. As parcelas debitam do saldo no vencimento; atraso tem multa e derruba o score. Empréstimo tem juros: use com responsabilidade.", 'cred');
    }

    // --- SolidCrush (antes do jogo genérico) ---
    if (tem('solidcrush', 'crush', 'joias', 'combinar')) {
        return R("🍬 **SolidCrush Saga:** no menu inicial, toque em **SolidCrush Saga** e combine **3 ou mais joias iguais** para bater a meta da fase dentro dos movimentos. Vencendo, você avança de nível sem perder vida; são **5 vidas por dia**.\n\nOs pontos vão para o **Cofre de Prêmios**: a cada **1.000.000 de pontos** acumulados, o prêmio é de **1.000 SC**. Se precisar, dá para recarregar vidas ou comprar movimentos extras com SC na própria tela. Bora jogar?", 'clube');
    }

    // --- Conta e saldo ---
    if (tem('cadastro', 'cadastrar', 'criar conta', 'ceo123', 'bonus de boas', '250 sc', 'comecar na plataforma', 'primeiros passos')) {
        return R("👤 **Cadastro e bônus de 250 SC:** crie sua conta com nome, e-mail e senha. No campo **código de indicação**, use **CEO123** (ou o código de quem te convidou): você ganha **250 SC** de boas-vindas e quem indicou também ganha 250 SC.\n\nEsqueceu de usar o código? Na seção **Programa Indicação** dá para inserir o código do amigo depois e os dois ganham. Depois é só explorar: SolidWorld, staking, SolidCred e muito mais.", 'conta');
    }
    if (tem('comprovante')) {
        return R("🧾 **Comprovante de transação:** no **Extrato de Transações** (tela inicial), cada lançamento tem o botão **Comprovante**. Toque nele e baixa um PDF com a logo SolidCoin, tipo, valor, data/hora, saldo antes e depois e o código da transação — pronto para guardar ou compartilhar.\n\nSó você (dono da conta) gera o comprovante das suas transações.", 'conta');
    }
    if (tem('extrato', 'historico de transac', 'meus lancamentos')) {
        return R("👤 **Extrato:** na tela inicial, a aba **Extrato** mostra suas últimas transações — data, descrição e valor (entrada em verde, saída em vermelho). Cada linha tem o botão **Comprovante** para baixar o PDF daquela transação.\n\nAo lado fica o **Histórico de Saques**, com o status de cada saque solicitado.", 'conta');
    }
    if (tem('saldo', 'quanto tenho', 'cotacao', 'quanto vale') && !tem('bloquead', 'vesting', 'livre')) {
        return R("👤 **Seu saldo:** fica no card **Seu Saldo** da tela inicial, em SC e o equivalente aproximado em reais pela cotação atual da plataforma. Logo abaixo aparece o **disponível para saque** (a parte 100% livre).\n\nO SC é um saldo só para tudo: jogos, staking, SolidCred, gift cards e saques usam o mesmo saldo. Toque no olho para esconder/mostrar o valor.", 'conta');
    }
    if (tem('transferir', 'transfiro', 'transfere', 'transferencia', 'enviar sc', 'mandar sc', 'enviar para', 'pagar outra pessoa', 'doar')) {
        return R("💸 **Transferir SC:** no menu, toque em **Transferir SC**, informe o **e-mail** da pessoa na plataforma e o valor, e confirme. O valor sai do seu saldo livre e cai no saldo dela, com registro no extrato dos dois.\n\nConfira o e-mail antes de enviar: transferência confirmada não volta sozinha. Para cobrar/pagar por aproximação, veja a **Tecnologia NFC**.", 'conta');
    }
    if (tem('comprar solidcoin', 'compro solidcoin', 'comprar sc', 'compro sc', 'comprar moedas', 'recarregar saldo', 'compra rapida', 'comprar via pix', 'comprar com pix')) {
        return R("⚡ **Comprar SolidCoins via Pix:** no card **Seu Saldo**, em **Comprar SolidCoins via Pix** (a partir de **R$ 1,00**), digite o valor em reais, gere o QR Code e pague no seu banco. A tela mostra quantas SC você recebe pela cotação atual.\n\nDepois do pagamento confirmado, as moedas entram no seu saldo e aparecem no extrato.", 'conta');
    }
    if (tem('depositar', 'deposito', 'enviar de outra carteira', 'hash da transacao')) {
        return R("📥 **Depositar SC:** no menu, toque em **Depositar SC**, escolha a rede (**Celo** ou **Solana**), copie a carteira da plataforma e faça o envio da sua carteira. Depois cole o **hash/link da transação** e toque em **Avisar Depósito**.\n\nO depósito passa pela conferência da administração antes de cair no saldo — acompanhe pelo extrato.", 'conta');
    }
    if (tem('bloquead', 'vesting', 'limite de saque', 'saldo livre', 'nao consigo sacar tudo', 'libera 25')) {
        return R("🔓 **Saldo livre e vesting:** parte do saldo pode ficar em liberação gradual: moedas de **planos de sócio** e pacotes de **1.000 SC do SolidCrush** liberam **25% a cada 30 dias** de conta ativa.\n\nJá compras via Pix, prêmios da Pool, staking, indicações e ganhos do SolidWorld são **100% livres**. O card **Seu Saldo** mostra quanto está disponível para saque agora.", 'conta');
    }
    if (tem('senha', 'esqueci', 'login', 'entrar na conta', 'nao consigo entrar')) {
        return R("🆘 **Senha e acesso:** na tela de login, use o e-mail e a senha do cadastro (ou o acesso com Google, se você se cadastrou assim). Se não conseguir entrar, fale com o suporte oficial: **solidcoinn@gmail.com** ou pelo Telegram da comunidade (**t.me/comunidadesolidcoin**).\n\nNunca passe sua senha para ninguém — a equipe nunca pede senha por mensagem.", 'ajuda');
    }

    // --- Ganhar SC ---
    if (tem('staking', 'stake')) {
        return R("📈 **Staking SolidCoin:** no menu, toque em **Staking SolidCoin**, informe o valor e coloque em staking. A plataforma indica **5% ao mês** sobre o valor guardado, calculado pelos dias.\n\nVocê pode **reivindicar as recompensas** ou **resgatar tudo** (capital + rendimento) — o resgate libera após **48h** da aplicação. O rendimento depende das regras e do saldo da tesouraria no momento do resgate.", 'ganhar');
    }
    if (tem('nft', 'avatar', ' farm ', 'farm diario', 'fazer farm', 'mint')) {
        return R("🖼️ **NFTs, Avatar & Farm:** na seção **NFTs, Avatar & Farm** você minta NFTs com saldo SC ou via Pix, nas abas **Lançamentos**, **Meu Inventário** e **Mercado P2P** (comprar e vender de outros usuários).\n\nEquipando um NFT como **avatar**, ele vira sua foto de perfil e faz **farm diário** de SC conforme a raridade. No inventário também dá para enviar o NFT para a **Blockchain Celo** (MetaMask). Confira preço e raridade de cada peça antes de mintar.", 'ganhar');
    }
    if (tem('fii', 'fiis', ' acoes', ' acao ', 'mercado de ativos', 'investir', 'investimento', 'dividendo') || (tem('mercado') && !tem('jogador', 'jogo', 'solidworld', 'world'))) {
        return R("📈 **Mercado (FIIs & Ações):** na seção **Mercado (FIIs & Ações)** você compra cotas de fundos imobiliários e ações usando seu saldo SC, pelo preço mostrado na tela. Sua carteira fica listada na própria seção.\n\nDividendos, quando distribuídos pela administração, caem no seu saldo e aparecem no extrato. É investimento: valores podem variar, sem garantia de retorno.", 'ganhar');
    }
    if (tem('pool', 'liquidez')) {
        return R("💧 **Pool de Liquidez CELO / SLC:** no card **Seu Saldo**, a Pool mostra a meta de **10.000 CELO**, a cotação e o **Ranking Top 10** de apoiadores. Você pode apoiar com saldo SC ou enviando CELO pela MetaMask.\n\nNa meta, a tela indica bônus de **+15% em SC** para os apoiadores e prêmios extras para o Top 3. Confira as condições exibidas na Pool antes de apoiar.", 'ganhar');
    }
    if (tem('links', 'parceria', 'parceiros', 'oportunidades')) {
        return R("🔗 **Links & Parcerias:** plataformas parceiras selecionadas pela administração, para você se cadastrar e aproveitar as vantagens de cada uma. O acesso à página de links custa **10 SC** (taxa única exibida na tela).\n\nToque em **Links & Parcerias (10 SC)**, pague a taxa e abra os links oficiais de cadastro.", 'ganhar');
    }
    if (tem('metamask', 'resgate rendimento', 'rendimento celo', 'contrato', 'celo') && !tem('saque', 'sacar', 'minipay', 'solidcred')) {
        return R("🌐 **Resgate Rendimento (Celo):** conecte sua **MetaMask** na seção **Resgate Rendimento (Celo)** para resgatar o rendimento do contrato oficial na Rede Celo (a tela indica **1% ao dia** sobre o aplicado no contrato).\n\nVocê precisa de um pouco de CELO na carteira para o gás da transação. Contrato SLC: `0x6Ff689e75DD0f49375A2932E44354DD3271586f6`. Confira sempre o endereço antes de assinar qualquer transação.", 'ganhar');
    }
    if (tem('jeitos de ganhar', 'como ganho', 'como ganhar', 'ganhar dinheiro', 'ganhar moedas') && !tem('jogo', 'solidworld', 'world', 'indicando', 'amigo')) {
        return R("🪙 **Jeitos de ganhar SC na plataforma:**\n• **SolidWorld** — construa a cidade e ganhe SC todo dia no saldo\n• **SolidCrush Saga** — pontos viram prêmio de 1.000 SC\n• **Staking** — a plataforma indica 5% ao mês\n• **NFT com farm** diário equipado como avatar\n• **Indicação** — 250 SC por amigo que entra com seu código\n• **Mercado de FIIs/Ações** e **Pool de Liquidez**\n• **Clube de Sócios** — moedas mensais do plano\n\nToque numa pergunta para eu detalhar cada um. Ganhos seguem as regras e limites de cada função, sem garantia.", 'ganhar');
    }

    // --- Usar SC ---
    if (tem('gift card', 'giftcard', 'google play', 'shopee')) {
        return R("🎁 **Comprar Gift Card:** no menu, toque em **Comprar Gift Card**, escolha **Google Play** (mín. R$ 15) ou **Shopee** (mín. R$ 30) e o valor. O custo em SC aparece na tela pela cotação atual.\n\nConfirmando, o pedido é registrado e o **PIN chega no seu extrato** após o processamento. Guarde o PIN com cuidado: quem tem o código, usa o saldo.", 'usar');
    }
    if (tem('recarga', 'recarregar celular', 'credito no celular', 'claro', 'vivo', 'tim')) {
        return R("📱 **Recarga de Celular:** no menu, toque em **Recarga Celular**, escolha a operadora (**Claro, Vivo ou Tim**), o número e o valor. O custo em SC aparece na tela.\n\nConfirmando, o pedido é registrado e o comprovante (NSU) vai para o seu extrato após o processamento. Confira o número antes de confirmar.", 'usar');
    }
    if (tem('resgatar gift', 'codigo gift', 'gift sc', 'codigo promocional', 'resgatar codigo')) {
        return R("🎟️ **Resgatar Gift SC:** ganhou um código promocional? No menu, toque em **Resgatar Gift SC**, cole o código e confirme: as moedas caem no seu saldo e aparecem no extrato.\n\nCódigo já usado ou inválido é recusado na hora, sem debitar nada.", 'usar');
    }
    if (tem('nfc', 'maquininha', 'aproximacao', 'cartao black', 'token de recebimento')) {
        return R("💳 **Tecnologia NFC:** na seção **Tecnologia NFC** seu celular vira maquininha: digite o valor e encoste o cartão/tag do cliente para **receber**, ou encoste seu celular no cartão de outro usuário para **pagar**.\n\nVocê também gera seu **token de recebimento** grátis (para gravar numa tag NFC própria) ou solicita o **Cartão Black** físico oficial por **1.600 SC**, enviado para sua casa.", 'usar');
    }
    if (tem('cedula', 'marketplace')) {
        return R("💵 **Cédulas SolidCoin:** na seção **Cédulas SolidCoin** fica o marketplace de produtos da plataforma, organizado por categorias. Escolha o item, confira o preço em SC e confirme a compra com seu saldo.\n\nA compra aparece no seu extrato. Se o item que você procura não estiver listado, volte depois: o catálogo é atualizado pela administração.", 'usar');
    }

    // --- Saques e carteiras ---
    if (tem('saque pix', 'sacar via pix', 'saco via pix', 'sacar pelo pix', 'pix vip') || (tem('saque', 'sacar', 'saco') && tem('pix'))) {
        return R("⚡ **Saque via Pix VIP:** exclusivo para **sócios ativos** (qualquer plano). No menu, toque em **Saque via Pix VIP**, informe o valor em SC e sua chave Pix (CPF/CNPJ, celular, e-mail ou aleatória). A taxa de conversão é de **5%** e a tela mostra quanto cai em reais.\n\nO saque respeita o **saldo livre** (vesting) e passa por processamento — acompanhe o status no **Histórico de Saques**. Não é instantâneo garantido: se o envio automático falhar, ele entra para aprovação do CEO.", 'saques');
    }
    if (tem('minipay', 'solana', 'saque celo', 'sacar celo') || (tem('saque', 'sacar', 'saco', 'retirar') && tem('cripto', 'web3', 'carteira'))) {
        return R("🪙 **Saque MiniPay / Cripto:** no menu, toque em **Carteiras (MiniPay/Cripto)**, escolha a rede (**MiniPay/Celo** ou **Solana**), salve o endereço da sua carteira e solicite o saque do valor em SC.\n\nA solicitação entra na **fila de aprovação do CEO** — passa por aprovação e **não é instantânea**. Confira o endereço com calma: saque para endereço errado não tem volta. O status fica no **Histórico de Saques**.", 'saques');
    }
    if (tem('salvar carteira', 'minha carteira', 'endereco da carteira', 'cadastrar carteira')) {
        return R("🪙 **Salvar carteira:** em **Carteiras (MiniPay/Cripto)**, escolha a rede e cole seu endereço: **MiniPay/Celo** começa com **0x** (42 caracteres) e **Solana** é o endereço da sua carteira Solana. Toque em **Gravar Endereço**.\n\nA carteira salva já aparece preenchida no saque e no SolidCred (destino MiniPay). Para trocar, é só gravar outro endereço.", 'saques');
    }
    if (tem('historico de saque', 'meus saques', 'status do saque', 'saque pendente', 'cade meu saque')) {
        return R("💸 **Histórico de Saques:** na tela inicial, ao lado do Extrato, a aba **Histórico de Saques** mostra cada solicitação com valor, destino e **status** (pendente, aprovado etc.).\n\nSaque cripto/MiniPay aguarda aprovação do CEO na fila; saque Pix de sócio passa por processamento. Se ficar pendente por muito tempo, fale com o suporte oficial.", 'saques');
    }
    if (tem('saque', 'sacar', 'saco', 'retirar')) {
        return R("💸 **Tipos de saque:**\n• **Pix VIP** — só para sócios ativos, taxa de 5%, passa por processamento\n• **MiniPay/Celo ou Solana** — você salva a carteira e a solicitação aguarda aprovação do CEO (não é instantânea)\n\nOs dois respeitam o **saldo livre** da conta. Toque numa pergunta para o passo a passo de cada um.", 'saques');
    }

    // --- Clube e indicações ---
    if (tem('socio', 'clube', 'plano', 'assinatura', 'assinar')) {
        return R("💎 **Clube de Sócios:** planos mensais de **R$ 1 a R$ 100/mês** (para Todos, Iron, Bronze, Prata, Ouro e Diamante), pagos via Pix ou USDC na tela do clube. Sócio ativo recebe as moedas do plano todo mês e libera o **Saque via Pix VIP**.\n\nAtenção: moedas do plano liberam **25% a cada 30 dias** (vesting). Confira na tela quantas SC cada plano entrega antes de assinar.", 'clube');
    }
    if (tem('indica', 'convid', 'amigo', 'meu codigo')) {
        return R("🤝 **Programa de Indicação:** na seção **Programa Indicação** fica seu código único. Quando um amigo se cadastra com ele, **vocês dois ganham 250 SC**. Se ele assinar um plano de sócio, você ainda ganha **5% de comissão** do plano.\n\nCompartilhe seu código ou o link de cadastro. Esqueceu de usar o código de alguém? Dá para inserir depois na mesma seção e os dois ganham.", 'clube');
    }

    // --- Ajuda ---
    if (tem('suporte', 'falar com', 'contato', 'atendimento', 'problema', 'reclamacao', 'telegram', 'comunidade')) {
        return R("🆘 **Suporte e comunidade:** contato oficial por e-mail: **solidcoinn@gmail.com**. Comunidade no Telegram: **t.me/comunidadesolidcoin** e no Instagram **@solidcoinn**.\n\nAo pedir ajuda, conte o que aconteceu e, se for sobre uma transação, o código do comprovante (no Extrato). Nunca passe sua senha: a equipe nunca pede.", 'ajuda');
    }
    return null;
}

app.post('/api/bot/perguntar', checkAuthenticated, async (req, res) => {
    try {
        const { mensagem } = req.body;
        // §77: menu/categorias e funções da plataforma primeiro (com
        // palavras-chave próprias); SolidWorld (§66) intacto em seguida;
        // pergunta não reconhecida volta ao menu, sem beco sem saída.
        const plataforma = solidBotResponderPlataforma(mensagem);
        if (plataforma) return res.json({ sucesso: true, resposta: plataforma.resposta, sugestoes: plataforma.sugestoes });
        const respostaWorld = solidBotResponderWorld(mensagem);
        if (respostaWorld) {
            const catWorld = SOLIDBOT_CATEGORIAS.find(c => c.id === 'world');
            return res.json({ sucesso: true, resposta: respostaWorld, sugestoes: catWorld.perguntas.concat(['↩ Ver todas as categorias']) });
        }
        const menu = solidBotMenuCategorias();
        return res.json({ sucesso: true, resposta: "Ainda não sei responder isso do seu jeito 🤔 — mas eu explico todas as funções da plataforma!\n\n" + menu.resposta, sugestoes: menu.sugestoes });
    } catch (error) {
        res.status(500).json({ sucesso: false, resposta: "Desculpe, meu cérebro digital está reiniciando. Tente novamente em alguns segundos." });
    }
});

app.get('/api/admin/listar-imagens', isAdmin, async (req, res) => {
    try {
        const imagensPlanos = await ImagemConfig.find({ chave: { $regex: '^plano_' } });
        const produtos = await Product.find({});
        res.json({ sucesso: true, planos: imagensPlanos, produtos: produtos });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao carregar imagens." }); }
});

app.post('/api/admin/atualizar-imagem', isAdmin, async (req, res) => {
    try {
        const { tipo, idOuChave, novaUrl } = req.body;
        if (!novaUrl || !novaUrl.startsWith('http')) return res.status(400).json({ sucesso: false, mensagem: "A URL deve começar com http:// ou https://" });

        if (tipo === 'plano') {
            await ImagemConfig.findOneAndUpdate({ chave: idOuChave }, { url: novaUrl }, { upsert: true });
        } else if (tipo === 'produto') {
            await Product.findByIdAndUpdate(idOuChave, { imagemUrl: novaUrl });
        } else {
            return res.status(400).json({ sucesso: false, mensagem: "Tipo inválido." });
        }
        res.json({ sucesso: true, mensagem: "✅ Imagem atualizada com sucesso!" });
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro ao atualizar a imagem." }); }
});

app.get('/api/admin/usuarios', isAdmin, async (req, res) => {
    try {
        const usuarios = await User.find({ email: { $ne: ADMIN_EMAIL } }).select('nome email statusSocio planoSocio');
        res.json({ sucesso: true, usuarios });
    } catch (e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/alterar-senha-usuario', isAdmin, async (req, res) => {
    try {
        const { userId, novaSenha } = req.body;
        const user = await User.findById(userId);
        if (!user || novaSenha.length < 4) return res.status(400).json({ sucesso: false, mensagem: "Inválido." });
        user.senha = await bcrypt.hash(novaSenha, 10); await user.save();
        res.json({ sucesso: true, mensagem: `Senha redefinida!` });
    } catch (e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/atualizar-cotacao', isAdmin, async (req, res) => {
    try {
        let settings = await SysSettings.findOne() || new SysSettings();
        settings.scPorReal = parseFloat(req.body.cotacao); await settings.save();
        res.json({ sucesso: true, mensagem: `Cotação atualizada.` });
    } catch(e) { res.status(500).json({ sucesso: false }); }
});

app.get('/api/admin/inadimplentes', isAdmin, async (req, res) => {
    try {
        const inadimplentes = await User.find({ statusSocio: 'Inadimplente' }).select('nome email planoSocio vencimentoSocio');
        res.json({ sucesso: true, inadimplentes });
    } catch (e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/cancelar-socio', isAdmin, async (req, res) => {
    try {
        const user = await User.findById(req.body.userId);
        user.statusSocio = 'Inativo'; user.planoSocio = ''; user.vencimentoSocio = null; await user.save();
        res.json({ sucesso: true, mensagem: "Plano cancelado." });
    } catch (e) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/gerar-giftcard-solidcoin', isAdmin, async (req, res) => {
    try {
        const valor = parseFloat(req.body.valor);
        const diasValidade = parseInt(req.body.diasValidade) || 7; 
        const admin = await User.findOne({ email: ADMIN_EMAIL });

        if (!valor || valor <= 0 || admin.saldo < valor) return res.status(400).json({ sucesso: false, mensagem: "Valor inválido/saldo insuficiente CEO." });

        const cod = 'SOLID-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        const dataValidade = new Date(Date.now() + diasValidade * 24 * 60 * 60 * 1000);

        admin.saldo -= valor;
        await Promise.all([ 
            admin.save(), 
            new SolidCoinGiftCard({ codigo: cod, valor: valor, validade: dataValidade, status: 'Disponivel' }).save(), 
            new Transaction({ userId: admin._id, tipo: 'Geração Gift SC', descricao: `${cod} (${diasValidade} dias)`, valor: -valor }).save() 
        ]);
        res.json({ sucesso: true, mensagem: `✅ Gift Card Criado: ${cod}` });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.get('/api/admin/listar-giftcards-solidcoin', isAdmin, async (req, res) => {
    try {
        const lista = await SolidCoinGiftCard.find().sort({ criadoEm: -1 });
        res.json({ sucesso: true, giftcards: lista });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/resgatar-giftcard-solidcoin', checkAuthenticated, async (req, res) => {
    try {
        const giftCard = await SolidCoinGiftCard.findOne({ codigo: req.body.codigo.toUpperCase() });
        if (!giftCard || giftCard.isUsed || giftCard.status !== 'Disponivel') return res.status(400).json({ sucesso: false, mensagem: "Código inválido, já utilizado ou expirado." });

        if (new Date() > new Date(giftCard.validade)) {
            giftCard.status = 'Expirado'; giftCard.isUsed = true; await giftCard.save();
            return res.status(400).json({ sucesso: false, mensagem: "⚠️ Código expirado." });
        }

        const user = await User.findById(req.session.user.id);
        user.saldo += giftCard.valor; giftCard.isUsed = true; giftCard.status = 'Resgatado'; giftCard.usedBy = user._id; giftCard.nomeResgatador = user.nome; giftCard.usedAt = new Date();

        await Promise.all([
            user.save(), giftCard.save(), 
            new Transaction({ userId: user._id, tipo: 'Resgate Gift SC', descricao: giftCard.codigo, valor: giftCard.valor }).save()
        ]);
        res.json({ sucesso: true, mensagem: `🎉 Resgatado com sucesso!`, novoSaldo: user.saldo });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.get('/api/admin/pedidos-pendentes', isAdmin, async (req, res) => {
    try {
        const saques = await Withdrawal.find({ status: 'Pendente' }).sort({ data: 1 });
        const gifts = await GiftCardOrder.find({ status: 'Pendente' }).sort({ data: 1 });
        const recharges = await RechargeOrder.find({ status: 'Pendente' }).sort({ data: 1 });
        const depositos = await Deposit.find({ status: 'Pendente' }).sort({ data: 1 });
        const socios = await SocioOrder.find({ status: 'Pendente' }).sort({ data: 1 });
        const saquesPix = await PixWithdrawal.find({ status: 'Pendente' }).sort({ data: 1 }); 
        const cartoesNfc = await NfcOrder.find({ status: 'Pendente' }).sort({ data: 1 });
        const comprasScPix = await ScPixOrder.find({ status: 'Pendente' }).sort({ data: 1 });
        const mintsNftPix = await NftPixOrder.find({ status: 'Pendente' }).sort({ data: 1 });

        res.json({
            sucesso: true,
            saques,
            gifts,
            recharges,
            depositos,
            socios,
            saquesPix,
            cartoesNfc,
            comprasScPix,
            mintsNftPix
        });
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/processar-compra-sc-pix', isAdmin, async (req, res) => {
    try {
        const { orderId, acao } = req.body;
        const ordem = await ScPixOrder.findById(orderId);
        if (!ordem || ordem.status !== 'Pendente') {
            return res.status(404).json({ sucesso: false, mensagem: "Pedido não encontrado ou já processado." });
        }

        if (acao === 'aprovar') {
            const ok = await processarAprovacaoPixPorTxId(ordem.txId);
            if (!ok) {
                return res.status(400).json({ sucesso: false, mensagem: "Não foi possível aprovar (verifique o saldo do CEO)." });
            }
            res.json({ sucesso: true, mensagem: `✅ Compra de ${ordem.moedasReceber} SC para ${ordem.nomeUsuario} aprovada com sucesso!` });
        } else {
            ordem.status = 'Rejeitado';
            await ordem.save();
            res.json({ sucesso: true, mensagem: "🗑️ Pedido de compra de SolidCoins via Pix rejeitado e removido da fila!" });
        }
    } catch (error) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao processar pedido de compra de SC." });
    }
});

app.post('/api/admin/processar-mint-nft-pix', isAdmin, async (req, res) => {
    try {
        const { orderId, acao } = req.body;
        const ordem = await NftPixOrder.findById(orderId);
        if (!ordem || ordem.status !== 'Pendente') {
            return res.status(404).json({ sucesso: false, mensagem: "Pedido não encontrado ou já processado." });
        }

        if (acao === 'aprovar') {
            const ok = await processarAprovacaoPixPorTxId(ordem.txId);
            if (!ok) {
                return res.status(400).json({ sucesso: false, mensagem: "Não foi possível aprovar o Mint do NFT." });
            }
            res.json({ sucesso: true, mensagem: `✅ Mint do ${ordem.nftName} aprovado e entregue ao inventário de ${ordem.nomeUsuario}!` });
        } else {
            ordem.status = 'Rejeitado';
            await ordem.save();
            res.json({ sucesso: true, mensagem: `🗑️ Pedido de Mint via Pix do ${ordem.nftName} rejeitado! O NFT continua disponível na loja.` });
        }
    } catch (error) {
        res.status(500).json({ sucesso: false, mensagem: "Erro ao processar pedido de Mint NFT." });
    }
});

app.post('/api/admin/processar-socio', isAdmin, async (req, res) => {
    try {
        const { orderId, acao } = req.body;
        const ordem = await SocioOrder.findById(orderId);
        if (!ordem || ordem.status !== 'Pendente') return res.status(404).json({ sucesso: false, mensagem: "Não encontrado." });

        if (acao === 'aprovar') {
            const user = await User.findById(ordem.userId); const admin = await User.findOne({ email: ADMIN_EMAIL });
            if (admin.saldo < ordem.moedasReceber) return res.status(400).json({ sucesso: false, mensagem: "Sem saldo CEO." });

            admin.saldo -= ordem.moedasReceber; user.saldo += ordem.moedasReceber; user.statusSocio = 'Ativo'; user.planoSocio = ordem.plano; user.vencimentoSocio = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); ordem.status = 'Aprovado';
            const txs = [new Transaction({ userId: user._id, tipo: 'Assinatura', descricao: ordem.plano, valor: ordem.moedasReceber }), new Transaction({ userId: admin._id, tipo: 'Pagamento Sócio', descricao: user.nome, valor: -ordem.moedasReceber })];
            const updates = [user.save(), ordem.save()];

            if (user.indicadoPor) {
                const referrer = await User.findById(user.indicadoPor);
                if (referrer && referrer.email !== ADMIN_EMAIL && admin.saldo >= (ordem.moedasReceber * 0.05)) {
                    admin.saldo -= (ordem.moedasReceber * 0.05); referrer.saldo += (ordem.moedasReceber * 0.05);
                    txs.push(new Transaction({ userId: referrer._id, tipo: 'Comissão', descricao: `5%`, valor: (ordem.moedasReceber * 0.05) }), new Transaction({ userId: admin._id, tipo: 'Pgt Comissao', descricao: referrer.nome, valor: -(ordem.moedasReceber * 0.05) }));
                    updates.push(referrer.save());
                }
            }
            updates.push(admin.save()); for (let tx of txs) updates.push(tx.save());
            await Promise.all(updates); res.json({ sucesso: true, mensagem: `Aprovado!` });
        } else {
            ordem.status = 'Rejeitado'; await ordem.save(); res.json({ sucesso: true, mensagem: "Rejeitado." });
        }
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/processar-deposito', isAdmin, async (req, res) => {
    try {
        const { depositId, acao } = req.body;
        const deposito = await Deposit.findById(depositId);
        if (!deposito || deposito.status !== 'Pendente') return res.status(404).json({ sucesso: false });
        const user = await User.findById(deposito.userId); const admin = await User.findOne({ email: ADMIN_EMAIL });

        if (acao === 'aprovar') {
            if (admin.saldo < deposito.valor) return res.status(400).json({ sucesso: false, mensagem: "Sem saldo CEO." });
            admin.saldo -= deposito.valor; user.saldo += deposito.valor; deposito.status = 'Aprovado';
            await Promise.all([user.save(), admin.save(), deposito.save(), new Transaction({ userId: user._id, tipo: 'Depósito Aprovado', descricao: deposito.rede, valor: deposito.valor }).save(), new Transaction({ userId: admin._id, tipo: 'Depósito Creditado', descricao: user.nome, valor: -deposito.valor }).save()]);
            res.json({ sucesso: true, mensagem: "APROVADO!" });
        } else {
            deposito.status = 'Rejeitado'; await deposito.save(); res.json({ sucesso: true, mensagem: "REJEITADO." });
        }
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/processar-saque', isAdmin, async (req, res) => {
    try {
        const { withdrawalId, acao } = req.body;
        const saque = await Withdrawal.findById(withdrawalId);
        if (!saque || saque.status !== 'Pendente') return res.status(404).json({ sucesso: false, mensagem: "Saque não encontrado ou já processado." });
        
        if (acao === 'aprovar') {
            if (saque.solanaWallet && saque.solanaWallet.includes('MiniPay:')) {
                if (!celoWallet || !celoProvider) {
                    return res.status(500).json({ sucesso: false, mensagem: "Erro: A carteira MiniPay do Servidor não está configurada nas variáveis de ambiente (MINIPAY_PRIVATE_KEY ou MINIPAY_SEED_PHRASE)." });
                }
                
                try {
                    const { ethers } = require('ethers');
                    const enderecoDestino = saque.solanaWallet.replace('MiniPay:', '').trim();

                    const isAddressValid = ethers.isAddress ? ethers.isAddress(enderecoDestino) : ethers.utils.isAddress(enderecoDestino);
                    if (!isAddressValid) {
                        return res.status(400).json({ sucesso: false, mensagem: `Endereço MiniPay do usuário é inválido: "${enderecoDestino}". Peça para ele corrigir ou rejeite o saque.` });
                    }

                    const scRate = await getSCRate();
                    let cotacaoDolar = 5.80;
                    try {
                        const resMoeda = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL');
                        if (resMoeda.ok) {
                            const dadosMoeda = await resMoeda.json();
                            if (dadosMoeda && dadosMoeda.USDBRL && dadosMoeda.USDBRL.ask) {
                                cotacaoDolar = parseFloat(dadosMoeda.USDBRL.ask);
                            }
                        } else {
                            const resBackup = await fetch('https://open.er-api.com/v6/latest/USD');
                            if (resBackup.ok) {
                                const dadosBackup = await resBackup.json();
                                if (dadosBackup && dadosBackup.rates && dadosBackup.rates.BRL) {
                                    cotacaoDolar = parseFloat(dadosBackup.rates.BRL);
                                }
                            }
                        }
                    } catch (errCotacao) {
                        console.warn("⚠️ Usando cotação USD padrão de segurança:", cotacaoDolar);
                    }
                    
                    const valorBRL = saque.valor / scRate;
                    const valorUSD = valorBRL / cotacaoDolar;

                    const parseUnitsFn = ethers.parseUnits ? ethers.parseUnits : ethers.utils.parseUnits;
                    const formatUnitsFn = ethers.formatUnits ? ethers.formatUnits : ethers.utils.formatUnits;

                    const saldoCeloWei = await celoProvider.getBalance(celoWallet.address);
                    const saldoCelo = parseFloat(formatUnitsFn(saldoCeloWei, 18));
                    if (saldoCelo < 0.002) {
                        return res.status(400).json({ 
                            sucesso: false, 
                            mensagem: `Gás CELO insuficiente na carteira do servidor (${celoWallet.address}). Saldo atual: ${saldoCelo.toFixed(5)} CELO.` 
                        });
                    }

                    const erc20Abi = [
                        "function transfer(address to, uint256 value) public returns (bool)",
                        "function balanceOf(address owner) view returns (uint256)"
                    ];

                    const tokensSuportados = [
                        { nome: 'USDC', address: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C', decimals: 6 },
                        { nome: 'cUSD', address: '0x765DE816845861e75A25fCA122bb6898B8B1282a', decimals: 18 },
                        { nome: 'USDT', address: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e', decimals: 6 }
                    ];

                    let contratoEscolhido = null;
                    let quantiaWeiEscolhida = null;
                    let saldosEncontrados = [];

                    for (const tk of tokensSuportados) {
                        const contract = new ethers.Contract(tk.address, erc20Abi, celoWallet);
                        const rawBal = await contract.balanceOf(celoWallet.address);
                        const numBal = parseFloat(formatUnitsFn(rawBal, tk.decimals));
                        saldosEncontrados.push(`${tk.nome}: $${numBal.toFixed(2)}`);

                        if (numBal >= valorUSD && !contratoEscolhido) {
                            contratoEscolhido = contract;
                            quantiaWeiEscolhida = parseUnitsFn(valorUSD.toFixed(tk.decimals), tk.decimals);
                        }
                    }

                    if (!contratoEscolhido) {
                        return res.status(400).json({
                            sucesso: false,
                            mensagem: `Saldo em Dólar insuficiente na carteira do servidor (${celoWallet.address}). Necessário: $${valorUSD.toFixed(2)} USD. Saldos encontrados -> [ ${saldosEncontrados.join(' | ')} ].`
                        });
                    }

                    const tx = await contratoEscolhido.transfer(enderecoDestino, quantiaWeiEscolhida);
                    saque.txId = tx.hash; 
                } catch (txError) {
                    console.error("Falha detalhada na Blockchain Celo:", txError);
                    const motivoErro = txError.shortMessage || txError.reason || txError.message || "Erro desconhecido";
                    return res.status(500).json({ 
                        sucesso: false, 
                        mensagem: `Falha MiniPay (${celoWallet ? celoWallet.address : 'Sem carteira'}): ${motivoErro}` 
                    });
                }
            }

            saque.status = 'Aprovado';
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            const redeNome = saque.solanaWallet ? saque.solanaWallet.split(':')[0] : 'Cripto';
            const promessas = [saque.save()];

            if (admin) {
                admin.saldo += saque.valor;
                promessas.push(admin.save());
                promessas.push(new Transaction({
                    userId: admin._id,
                    tipo: 'Recebimento Saque Cripto',
                    descricao: `${redeNome} de ${saque.nomeUsuario}`,
                    valor: saque.valor
                }).save());
            }

            await Promise.all(promessas);
            res.json({ sucesso: true, mensagem: `✅ Saque APROVADO! As ${saque.valor} SC retornaram ao saldo do CEO.`});
        } else if (acao === 'rejeitar') {
            const user = await User.findById(saque.userId);
            user.saldo += saque.valor; saque.status = 'Rejeitado';
            await Promise.all([user.save(), saque.save(), new Transaction({ userId: user._id, tipo: 'Estorno', descricao: saque.solanaWallet.split(':')[0], valor: saque.valor }).save()]);
            res.json({ sucesso: true, mensagem: "REJEITADO." });
        }
    } catch (error) { res.status(500).json({ sucesso: false, mensagem: "Erro interno ao processar saque." }); }
});

app.post('/api/admin/processar-saque-pix', isAdmin, async (req, res) => {
    try {
        const { withdrawalId, acao, txId } = req.body;
        const saque = await PixWithdrawal.findById(withdrawalId);
        if (!saque || saque.status !== 'Pendente') return res.status(404).json({ sucesso: false });
        
        if (acao === 'aprovar') {
            saque.status = 'Aprovado'; saque.txId = txId || 'Manual';
            const admin = await User.findOne({email: ADMIN_EMAIL}); admin.saldo += saque.valorSC;
            await Promise.all([saque.save(), admin.save(), new Transaction({ userId: admin._id, tipo: 'Receb SC Pix', descricao: saque.nomeUsuario, valor: saque.valorSC }).save()]);
            res.json({ sucesso: true, mensagem: `APROVADO.`});
        } else if (acao === 'rejeitar') {
            const user = await User.findById(saque.userId);
            user.saldo += saque.valorSC; saque.status = 'Rejeitado';
            await Promise.all([user.save(), saque.save(), new Transaction({ userId: user._id, tipo: 'Estorno Pix', descricao: `ADM`, valor: saque.valorSC }).save()]);
            res.json({ sucesso: true, mensagem: "REJEITADO." });
        }
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/processar-giftcard', isAdmin, async (req, res) => {
    try {
        const { orderId, acao, pin } = req.body;
        const order = await GiftCardOrder.findById(orderId);
        if (!order || order.status !== 'Pendente') return res.status(404).json({ sucesso: false });

        if (acao === 'aprovar' || acao === 'enviar_pin') { 
            order.status = 'Concluido'; order.pin = pin;
            await Promise.all([order.save(), new Transaction({ userId: order.userId, tipo: 'Entrega Gift', descricao: `PIN: ${pin}`, valor: 0 }).save()]);
            res.json({ sucesso: true, mensagem: "Enviado!" });
        } else if (acao === 'rejeitar') {
            const user = await User.findById(order.userId); const admin = await User.findOne({ email: ADMIN_EMAIL });
            const custoReal = order.valorSolidCoin || order.custoSolidCoin;
            user.saldo += custoReal; admin.saldo -= custoReal; order.status = 'Rejeitado';
            await Promise.all([user.save(), admin.save(), order.save(), new Transaction({ userId: user._id, tipo: 'Estorno Gift', descricao: `Reembolso.`, valor: custoReal }).save()]);
            res.json({ sucesso: true, mensagem: "Estornado."});
        }
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/processar-recharge', isAdmin, async (req, res) => {
    try {
        const { rechargeId, acao, nsu } = req.body;
        const order = await RechargeOrder.findById(rechargeId);
        if (!order || order.status !== 'Pendente') return res.status(400).json({ sucesso: false });
        const [user, admin] = await Promise.all([User.findById(order.userId), User.findOne({ email: ADMIN_EMAIL })]);

        if (acao === 'aprovar') {
            order.status = 'Concluido'; order.nsu = nsu;
            await Promise.all([order.save(), new Transaction({ userId: user._id, tipo: 'Recarga Concluída', descricao: `NSU: ${nsu}`, valor: 0 }).save()]);
            res.json({ sucesso: true, mensagem: "Enviado!" });
        } else {
            order.status = 'Rejeitado'; admin.saldo -= order.valorSolidCoin; user.saldo += order.valorSolidCoin;
            await Promise.all([order.save(), admin.save(), user.save(), new Transaction({ userId: user._id, tipo: 'Reembolso Recarga', descricao: `Cancelada`, valor: order.valorSolidCoin }).save()]);
            res.json({ sucesso: true, mensagem: "Cancelado." });
        }
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

app.post('/api/admin/processar-nfc', isAdmin, async (req, res) => {
    try {
        const { orderId, acao } = req.body;
        const order = await NfcOrder.findById(orderId);
        if (!order || order.status !== 'Pendente') return res.status(404).json({ sucesso: false });

        if (acao === 'aprovar') {
            order.status = 'Concluido'; 
            await order.save();
            res.json({ sucesso: true, mensagem: "Cartão marcado como Gravado e Enviado!" });
        } else {
            const user = await User.findById(order.userId); 
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            user.saldo += 1600; admin.saldo -= 1600; order.status = 'Rejeitado';
            await Promise.all([
                user.save(), admin.save(), order.save(), 
                new Transaction({ userId: user._id, tipo: 'Estorno Cartão NFC', descricao: `Cancelado pelo ADM`, valor: 1600 }).save()
            ]);
            res.json({ sucesso: true, mensagem: "Pedido Cancelado. 1.600 SC estornados ao usuário." });
        }
    } catch (error) { res.status(500).json({ sucesso: false }); }
});

async function setupInicial() {
    try {
        let ceo = await User.findOne({ email: ADMIN_EMAIL });
        if (!ceo) {
            const senhaHash = await bcrypt.hash("SolidCoin$24", 10);
            ceo = new User({ nome: "CEO SolidCoin", email: ADMIN_EMAIL, senha: senhaHash, saldo: 1000000000, codigoIndicacao: 'CEO123' });
            await ceo.save();
        } else if (!ceo.codigoIndicacao) { ceo.codigoIndicacao = 'CEO123'; await ceo.save(); }
        
        const nomesDosPlanos = Object.keys(PLANOS_SOCIO);
        for (const planoNome of nomesDosPlanos) {
            const chavePlano = `plano_${planoNome}`;
            const imagemExistente = await ImagemConfig.findOne({ chave: chavePlano });
            if (!imagemExistente) {
                await new ImagemConfig({ chave: chavePlano, nomeExibicao: `Imagem: ${planoNome}`, url: PLANOS_SOCIO[planoNome].imagemUrl }).save();
            }
        }

        if (await ReferralLink.countDocuments() === 0) {
            await new ReferralLink({
                titulo: 'MultSense - Parceiro Oficial SolidCoin',
                descricao: 'Cadastre-se na plataforma MultSense através do nosso link oficial de referência.',
                url: 'https://multsense.com.br/?ref=SolidCoin'
            }).save();
        }

        if (!(await SysSettings.findOne())) { await new SysSettings({ scPorReal: 500 }).save(); }

        await obterOuCriarPool();
        await obterCotacaoCeloTempoReal();

        const todosTemplates = await NftTemplate.find({});
        for (let t of todosTemplates) {
            if (t.imageUrl && t.metadata) {
                let urlLimpa = t.imageUrl.trim();
                if (urlLimpa.startsWith('ipfs://')) urlLimpa = urlLimpa.replace('ipfs://', 'https://ipfs.io/ipfs/');
                if (t.metadata.image !== urlLimpa || t.imageUrl !== urlLimpa) {
                    t.imageUrl = urlLimpa;
                    t.metadata = { ...t.metadata, image: urlLimpa };
                    t.markModified('metadata');
                    await t.save();
                }
            }
        }

        const todosItens = await NftItem.find({});
        for (let item of todosItens) {
            if (item.imageUrl && item.metadata) {
                let urlLimpa = item.imageUrl.trim();
                if (urlLimpa.startsWith('ipfs://')) urlLimpa = urlLimpa.replace('ipfs://', 'https://ipfs.io/ipfs/');
                if (item.metadata.image !== urlLimpa || item.imageUrl !== urlLimpa) {
                    item.imageUrl = urlLimpa;
                    item.metadata = { ...item.metadata, image: urlLimpa };
                    item.markModified('metadata');
                    await item.save();
                }
            }
        }

        if (ceo) {
            await Transaction.deleteMany({
                userId: ceo._id,
                tipo: 'Bônus de Indicação',
                valor: 250
            });

            const txsInd = await Transaction.find({
                userId: ceo._id,
                tipo: 'Pagamento Indicação',
                valor: -500,
                descricao: { $regex: /CEO SolidCoin/i }
            });

            for (let tx of txsInd) {
                tx.valor = -250;
                tx.descricao = tx.descricao
                    .replace(/Bônus CEO SolidCoin e /i, 'Bônus Boas-Vindas para ')
                    .replace(/Para CEO SolidCoin e /i, 'Bônus Boas-Vindas para ');
                await tx.save();
            }

            const txsFarmUsuarios = await Transaction.find({
                tipo: 'Farm NFT (Diário)',
                userId: { $ne: ceo._id }
            });

            for (let fTx of txsFarmUsuarios) {
                const dataRef = fTx.data || new Date();
                const jaRegistrado = await Transaction.findOne({
                    userId: ceo._id,
                    tipo: 'Pagamento Farm NFT',
                    valor: -Math.abs(fTx.valor),
                    data: dataRef
                });

                if (!jaRegistrado) {
                    const donoNft = await User.findById(fTx.userId).select('nome');
                    const nomeDono = donoNft ? donoNft.nome : 'Usuário';
                    await new Transaction({
                        userId: ceo._id,
                        tipo: 'Pagamento Farm NFT',
                        descricao: `${fTx.descricao} (Para ${nomeDono})`,
                        valor: -Math.abs(fTx.valor),
                        data: dataRef
                    }).save();
                }
            }

            const saquesCriptoAprovados = await Withdrawal.find({ status: 'Aprovado' });
            let saldoDevolvidoCEO = 0;

            for (let sq of saquesCriptoAprovados) {
                const redeNome = sq.solanaWallet ? sq.solanaWallet.split(':')[0] : 'Cripto';
                const descEsperada = `${redeNome} de ${sq.nomeUsuario}`;
                
                const jaCreditado = await Transaction.findOne({
                    userId: ceo._id,
                    tipo: 'Recebimento Saque Cripto',
                    valor: sq.valor,
                    descricao: descEsperada
                });

                if (!jaCreditado) {
                    saldoDevolvidoCEO += sq.valor;
                    await new Transaction({
                        userId: ceo._id,
                        tipo: 'Recebimento Saque Cripto',
                        descricao: descEsperada,
                        valor: sq.valor,
                        data: sq.data || new Date()
                    }).save();
                }
            }

            if (saldoDevolvidoCEO > 0) {
                ceo.saldo += saldoDevolvidoCEO;
                await ceo.save();
            }

            console.log("✅ Ecossistema SolidCoin + Pool de Liquidez CELO/SLC + Ranking e Recompensas Automáticas ativo!");
        }
    } catch (e) { console.error("Erro no setup inicial:", e); }
}

async function verificarPixPendentesAutomatizado() {
    try {
        const sociosPendentes = await SocioOrder.find({ status: 'Pendente', metodoPagamento: 'Pix Efí' });
        const scPendentes = await ScPixOrder.find({ status: 'Pendente' });
        const nftPendentes = await NftPixOrder.find({ status: 'Pendente' });

        const todosTxIds = [
            ...sociosPendentes.map(o => o.txId),
            ...scPendentes.map(o => o.txId),
            ...nftPendentes.map(o => o.txId)
        ].filter(Boolean);

        for (let txid of todosTxIds) {
            try {
                const cob = await efipayPF.pixDetailCharge({ txid: txid });
                if (cob.status === 'CONCLUIDA') {
                    await processarAprovacaoPixPorTxId(txid);
                }
            } catch (e) { }
        }
    } catch (e) { }
}

async function verificarGiftCardsExpirados() {
    try {
        const agora = new Date();
        const vencidos = await SolidCoinGiftCard.find({ status: 'Disponivel', validade: { $lt: agora } });

        if (vencidos.length > 0) {
            const admin = await User.findOne({ email: ADMIN_EMAIL });
            if (!admin) return;

            for (let card of vencidos) {
                card.status = 'Expirado'; card.isUsed = true; admin.saldo += card.valor; 
                await Promise.all([
                    card.save(),
                    new Transaction({ userId: admin._id, tipo: 'Estorno Gift Card SC Expirado', descricao: `Código vencido: ${card.codigo}`, valor: card.valor }).save()
                ]);
            }
            await admin.save();
        }
    } catch (e) { }
}

setInterval(verificarPixPendentesAutomatizado, 60000); 
setInterval(verificarGiftCardsExpirados, 3600000);      

app.listen(PORT, () => { console.log(`\n🚀 SolidCoin App rodando na porta ${PORT}`); });