document.addEventListener('DOMContentLoaded', () => {
    // --- LÓGICA DAS ABAS ---
    const tabLinks = document.querySelectorAll('.tab-link');
    const tabContents = document.querySelectorAll('.tab-content');

    tabLinks.forEach(link => {
        link.addEventListener('click', () => {
            const tabName = link.dataset.tab;
            if (!tabName) return;
            tabContents.forEach(content => content.style.display = 'none');
            tabLinks.forEach(l => l.classList.remove('active'));
            document.getElementById(tabName).style.display = 'block';
            link.classList.add('active');
        });
    });

    const nomeUsuarioEl = document.getElementById('nome-usuario');
    const saldoUsuarioEl = document.getElementById('saldo-usuario');
    const saldoReaisEl = document.getElementById('saldo-reais');
    const cotacaoAtualEl = document.getElementById('cotacao-atual');
    const toggleSaldoBtn = document.getElementById('toggle-saldo');
    const codigoIndicacaoEl = document.getElementById('codigo-indicacao'); 
    const limiteSaqueUsuarioEl = document.getElementById('limite-saque-usuario');
    
    const logoutBtn = document.getElementById('logout-btn');
    const adminBtn = document.getElementById('admin-btn');
    const extratoListaEl = document.getElementById('extrato-lista');
    const saquesListaEl = document.getElementById('saques-lista');
    
    let isSaldoOculto = false;
    let ultimoSaldoSC = 0;
    let ultimoLimiteSaqueSC = 0; 
    let scRate = 500; 

    if (toggleSaldoBtn) {
        toggleSaldoBtn.addEventListener('click', () => {
            isSaldoOculto = !isSaldoOculto;
            toggleSaldoBtn.textContent = isSaldoOculto ? '🙈' : '👁️';
            atualizarUIValores();
        });
    }

    const atualizarUIValores = () => {
        const saldoFormatado = ultimoSaldoSC.toFixed(2);
        const saldoReaisFormatado = (ultimoSaldoSC / scRate).toFixed(2);
        
        if (isSaldoOculto) {
            if (saldoUsuarioEl) saldoUsuarioEl.textContent = '••••••';
            if (saldoReaisEl) saldoReaisEl.textContent = '••••••';
            if (limiteSaqueUsuarioEl) limiteSaqueUsuarioEl.textContent = '••••••'; 
        } else {
            if (saldoUsuarioEl) saldoUsuarioEl.textContent = saldoFormatado;
            if (saldoReaisEl) saldoReaisEl.textContent = saldoReaisFormatado;
            if (limiteSaqueUsuarioEl) limiteSaqueUsuarioEl.textContent = ultimoLimiteSaqueSC.toFixed(2); 
        }
    };

    const atualizarSaldo = (novoSaldo, novoLimite) => { 
        ultimoSaldoSC = parseFloat(novoSaldo || 0);
        ultimoLimiteSaqueSC = parseFloat(novoLimite || 0); 
        atualizarUIValores();
    };

    // --- LÓGICA: TECNOLOGIA NFC SOLIDCOIN ---
    const btnLerNfc = document.getElementById('btn-ler-nfc');
    const statusNfc = document.getElementById('status-nfc');
    const btnCobrarNfc = document.getElementById('btn-cobrar-nfc');
    const statusCobrarNfc = document.getElementById('status-cobrar-nfc');
    const btnGerarTokenNfc = document.getElementById('btn-gerar-token-nfc');
    const btnCopiarTokenNfc = document.getElementById('btn-copiar-token-nfc');
    const compatibilidadeNfc = document.getElementById('nfc-compatibilidade');
    let leituraNfcEmAndamento = false;

    const formatarScNfc = valor => Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const lerValorNfc = valor => {
        const numero = Number(String(valor ?? '').trim().replace(',', '.'));
        if (!Number.isFinite(numero) || numero <= 0 || Math.abs(numero * 100 - Math.round(numero * 100)) > 0.000001) return null;
        return Math.round(numero * 100) / 100;
    };
    const mostrarStatusNfc = (elemento, texto, erro = false) => {
        if (!elemento) return;
        elemento.style.display = 'block';
        elemento.style.color = erro ? '#ff8a8a' : '#00ff88';
        elemento.textContent = texto;
    };
    const esconderStatusNfc = elemento => { if (elemento) elemento.style.display = 'none'; };

    if (compatibilidadeNfc) {
        if ('NDEFReader' in window) {
            compatibilidadeNfc.innerHTML = '<strong>Leitura NFC disponível neste navegador.</strong> Mantenha o NFC do celular ligado e aproxime o cartão ou a tag quando a tela pedir.';
        } else {
            compatibilidadeNfc.innerHTML = '<strong>Para ler um cartão:</strong> use um celular Android com NFC ligado e o Google Chrome. Neste aparelho/navegador a leitura não está disponível, mas você ainda pode gerar seu código e pedir o cartão físico.';
        }
    }

    async function identificarTokenNfc(token) {
        const res = await fetch('/api/nfc/identificar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nfcToken: token })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'Cartão NFC não reconhecido.');
        return data;
    }

    async function lerTokenNfcUmaVez(statusEl) {
        if (!('NDEFReader' in window)) {
            throw new Error('Seu navegador não suporta leitura NFC. Use o Google Chrome no Android e ligue o NFC.');
        }
        const ndef = new NDEFReader();
        await ndef.scan();
        mostrarStatusNfc(statusEl, 'Aguardando aproximação do cartão ou da tag...');
        return await new Promise((resolve, reject) => {
            const aoLer = ({ message }) => {
                const decoder = new TextDecoder();
                let tokenLido = '';
                for (const record of message.records) {
                    if (record.recordType === 'text') tokenLido = decoder.decode(record.data).trim().toUpperCase();
                }
                ndef.removeEventListener?.('reading', aoLer);
                if (!tokenLido.startsWith('SOLID-')) reject(new Error('Cartão inválido! Este chip não pertence à SolidCoin.'));
                else resolve(tokenLido);
            };
            ndef.addEventListener('reading', aoLer);
        });
    }

    if (btnCobrarNfc) {
        btnCobrarNfc.addEventListener('click', async () => {
            if (leituraNfcEmAndamento) return;
            const campoValor = document.getElementById('valor-cobrar-nfc');
            const valorCobrar = lerValorNfc(campoValor?.value);
            if (!valorCobrar) return alert('⚠️ Digite um valor válido, maior que zero e com no máximo duas casas decimais, antes de aproximar o cartão!');

            leituraNfcEmAndamento = true;
            btnCobrarNfc.disabled = true;
            btnCobrarNfc.style.background = '#00ff88';
            btnCobrarNfc.textContent = `⌛ Cobrando ${formatarScNfc(valorCobrar)} SC... Aproxime o cartão do cliente!`;
            try {
                const tokenLido = await lerTokenNfcUmaVez(statusCobrarNfc);
                const identificado = await identificarTokenNfc(tokenLido);
                if (identificado.proprio) throw new Error('Este é o seu próprio cartão. Aproxime o cartão de quem vai pagar.');
                mostrarStatusNfc(statusCobrarNfc, `Cartão identificado: ${identificado.nome}. Confira a confirmação.`);
                if (!confirm(`Confirmar cobrança de ${formatarScNfc(valorCobrar)} SC de ${identificado.nome}?\n\nConfira se a pessoa viu e aceitou este valor antes de aproximar o cartão.`)) {
                    mostrarStatusNfc(statusCobrarNfc, 'Cobrança cancelada. Nada foi debitado.');
                    return;
                }
                const res = await fetch('/api/nfc/cobrar-aproximacao', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ nfcTokenPagador: tokenLido, valor: valorCobrar })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'Não foi possível concluir a cobrança.');
                mostrarStatusNfc(statusCobrarNfc, data.mensagem);
                alert(data.mensagem);
                if (campoValor) campoValor.value = '';
                carregarDashboard(true);
                carregarExtrato();
            } catch (error) {
                mostrarStatusNfc(statusCobrarNfc, error.message || 'Erro ao ativar o leitor NFC. Verifique o NFC e as permissões do navegador.', true);
                alert(`❌ ${error.message || 'Erro ao ativar o leitor NFC. Verifique o NFC e as permissões do navegador.'}`);
            } finally {
                leituraNfcEmAndamento = false;
                btnCobrarNfc.disabled = false;
                btnCobrarNfc.style.background = '#00cec9';
                btnCobrarNfc.textContent = '📲 Cobrar por Aproximação';
            }
        });
    }

    if (btnLerNfc) {
        btnLerNfc.addEventListener('click', async () => {
            if (leituraNfcEmAndamento) return;
            leituraNfcEmAndamento = true;
            btnLerNfc.disabled = true;
            btnLerNfc.style.background = '#00ff88';
            btnLerNfc.textContent = '⌛ Aproxime o cartão SolidCoin de quem vai receber...';
            try {
                const tokenLido = await lerTokenNfcUmaVez(statusNfc);
                const identificado = await identificarTokenNfc(tokenLido);
                if (identificado.proprio) throw new Error('Este é o seu próprio cartão. Aproxime o cartão de quem vai receber.');
                mostrarStatusNfc(statusNfc, `Cartão identificado: ${identificado.nome}.`);
                const valorDigitado = prompt(`✅ Cartão de ${identificado.nome} identificado!\n\nQuanto em SolidCoins (SC) você deseja transferir?`);
                if (valorDigitado === null) {
                    mostrarStatusNfc(statusNfc, 'Pagamento cancelado. Nada foi debitado.');
                    return;
                }
                const valor = lerValorNfc(valorDigitado);
                if (!valor) throw new Error('Digite um valor válido, maior que zero e com no máximo duas casas decimais.');
                if (!confirm(`Confirmar transferência de ${formatarScNfc(valor)} SC para ${identificado.nome}?`)) {
                    mostrarStatusNfc(statusNfc, 'Pagamento cancelado. Nada foi debitado.');
                    return;
                }
                const res = await fetch('/api/nfc/transferir-aproximacao', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ nfcTokenDestino: tokenLido, valor })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'Não foi possível concluir o pagamento.');
                mostrarStatusNfc(statusNfc, data.mensagem);
                alert(data.mensagem);
                carregarDashboard(true);
                carregarExtrato();
            } catch (error) {
                mostrarStatusNfc(statusNfc, error.message || 'Erro ao ativar o leitor NFC. Verifique o NFC e as permissões do navegador.', true);
                alert(`❌ ${error.message || 'Erro ao ativar o leitor NFC. Verifique o NFC e as permissões do navegador.'}`);
            } finally {
                leituraNfcEmAndamento = false;
                btnLerNfc.disabled = false;
                btnLerNfc.style.background = '#d4af37';
                btnLerNfc.textContent = '📲 Ler Cartão e Enviar';
            }
        });
    }

    if (btnGerarTokenNfc) {
        btnGerarTokenNfc.addEventListener('click', async () => {
            try {
                btnGerarTokenNfc.textContent = '⏳ Gerando...';
                btnGerarTokenNfc.disabled = true;
                const res = await fetch('/api/nfc/gerar-meu-token', { method: 'POST' });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'Não foi possível gerar o código.');
                alert(data.mensagem);
                carregarDashboard(true);
            } catch (error) {
                alert(`❌ ${error.message || 'Erro de conexão ao tentar gerar o código.'}`);
            } finally {
                btnGerarTokenNfc.textContent = '⚡ Gerar Meu Código Grátis';
                btnGerarTokenNfc.disabled = false;
            }
        });
    }

    if (btnCopiarTokenNfc) {
        btnCopiarTokenNfc.addEventListener('click', async () => {
            const token = document.getElementById('meu-token-nfc')?.textContent?.trim();
            if (!token || token === 'Não gerado') return;
            try {
                await navigator.clipboard.writeText(token);
                btnCopiarTokenNfc.textContent = '✅ Código copiado';
            } catch (error) {
                btnCopiarTokenNfc.textContent = 'Selecione e copie o código';
            }
            setTimeout(() => { btnCopiarTokenNfc.textContent = '📋 Copiar código'; }, 2500);
        });
    }

    const atualizarStatusPedidoNfc = async () => {
        const statusEl = document.getElementById('nfc-pedido-status');
        const btnSolicitar = document.getElementById('btn-solicitar-cartao');
        if (!statusEl) return;
        try {
            const res = await fetch('/api/nfc/meu-pedido');
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.sucesso || !data.pedido) {
                statusEl.style.display = 'none';
                if (btnSolicitar) btnSolicitar.disabled = false;
                return;
            }
            const dataPedido = new Date(data.pedido.data).toLocaleDateString('pt-BR');
            const textos = {
                Pendente: `⏳ Pedido do cartão físico pendente desde ${dataPedido}. A equipe ainda vai gravar e enviar. Seu código atual continua valendo.`,
                Concluido: `✅ Pedido do cartão físico marcado como gravado e enviado em ${dataPedido}.`,
                Rejeitado: `Pedido anterior cancelado em ${dataPedido}. Se houve desconto, os 1.600 SC foram estornados.`
            };
            statusEl.textContent = textos[data.pedido.status] || `Status do pedido do cartão: ${data.pedido.status}.`;
            statusEl.style.display = 'block';
            if (btnSolicitar) {
                btnSolicitar.disabled = data.pedido.status === 'Pendente';
                btnSolicitar.textContent = data.pedido.status === 'Pendente'
                    ? 'Pedido já pendente — aguarde o envio'
                    : 'Solicitar Cartão Oficial (Descontar 1.600 SC)';
            }
        } catch (error) {
            statusEl.style.display = 'none';
        }
    };

    const formNfc = document.getElementById('form-solicitar-cartao');
    if (formNfc) {
        formNfc.addEventListener('submit', async (e) => {
            e.preventDefault();
            const campoEndereco = document.getElementById('nfc-endereco');
            const endereco = campoEndereco?.value?.trim() || '';
            const btnSolicitar = document.getElementById('btn-solicitar-cartao');
            if (endereco.length < 10) return alert('⚠️ Digite o endereço completo de entrega, com CEP.');
            if (!confirm(`Confirmar o pedido do cartão físico oficial?\n\nEmissão: 1.600 SC, descontados do seu saldo agora.\nEndereço: ${endereco}\n\nO pedido ficará pendente até a equipe gravar e enviar o cartão.`)) return;
            try {
                if (btnSolicitar) { btnSolicitar.disabled = true; btnSolicitar.textContent = '⏳ Registrando pedido...'; }
                const res = await fetch('/api/nfc/solicitar-cartao', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ endereco })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'Não foi possível registrar o pedido.');
                alert(data.mensagem);
                formNfc.reset();
                carregarDashboard(true);
                atualizarStatusPedidoNfc();
            } catch (error) {
                alert(`❌ ${error.message || 'Erro de conexão ao solicitar o cartão.'}`);
                if (btnSolicitar) { btnSolicitar.disabled = false; btnSolicitar.textContent = 'Solicitar Cartão Oficial (Descontar 1.600 SC)'; }
            }
        });
    }


    // --- LÓGICA: QR PESSOAL DE RECEBIMENTO (§92) ---
    let meuQrPayload = '';
    let qrDestinatario = null;
    let qrPagamentoEmAndamento = false;
    let qrCameraStream = null;
    let qrCameraFrame = null;

    const mostrarStatusMeuQr = (texto, erro = false) => {
        document.querySelectorAll('.meu-qr-status').forEach(el => {
            el.style.display = texto ? 'block' : 'none';
            el.style.color = erro ? '#ff8a8a' : '#00ff88';
            el.textContent = texto || '';
        });
    };
    const mostrarStatusQrPagar = (texto, erro = false) => {
        const el = document.getElementById('qr-pagar-status');
        if (!el) return;
        el.style.display = texto ? 'block' : 'none';
        el.style.color = erro ? '#ff8a8a' : '#00ff88';
        el.textContent = texto || '';
    };
    const carregarMeuQr = async (valor = null) => {
        if (!document.querySelector('.meu-qr-svg')) return;
        try {
            const rota = valor ? `/api/qr/meu?valor=${encodeURIComponent(valor)}` : '/api/qr/meu';
            const res = await fetch(rota);
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'Não foi possível gerar seu QR pessoal.');
            meuQrPayload = data.payload;
            document.querySelectorAll('.meu-qr-svg').forEach(el => {
                el.innerHTML = data.qrSvg;
                const svg = el.querySelector('svg');
                if (svg) { svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.display = 'block'; }
            });
            document.querySelectorAll('.meu-qr-nome').forEach(el => { el.textContent = data.nome; });
            document.querySelectorAll('.meu-qr-codigo').forEach(el => { el.textContent = data.codigo; });
            document.querySelectorAll('.meu-qr-valor-info').forEach(el => {
                el.textContent = data.valor ? `Cobrança de ${formatarScNfc(data.valor)} SC` : 'Valor livre — quem paga digita o valor';
            });
            mostrarStatusMeuQr(data.valor
                ? `QR de cobrança pronto: ${formatarScNfc(data.valor)} SC. Mostre para quem vai pagar.`
                : 'Seu QR pessoal está pronto para receber.');
        } catch (error) {
            mostrarStatusMeuQr(error.message || 'Não foi possível gerar seu QR pessoal.', true);
        }
    };

    document.querySelectorAll('.btn-copiar-meu-qr').forEach(btn => {
        btn.addEventListener('click', async () => {
            if (!meuQrPayload) return;
            try {
                await navigator.clipboard.writeText(meuQrPayload);
                btn.textContent = '✅ Código copiado';
            } catch (error) {
                btn.textContent = 'Selecione e copie o código';
            }
            setTimeout(() => { btn.textContent = '📋 Copiar código'; }, 2500);
        });
    });
    // §93: arte do cartão (frente + verso) com nome e QR pessoal do dono.
    const btnArteCartao = document.getElementById('btn-baixar-arte-cartao');
    if (btnArteCartao) btnArteCartao.addEventListener('click', async () => {
        const status = document.getElementById('arte-cartao-status');
        const mostrar = (msg, erro) => {
            if (!status) return;
            status.textContent = msg;
            status.style.color = erro ? '#ff6b6b' : '#00ff88';
            status.style.display = 'block';
        };
        btnArteCartao.disabled = true;
        mostrar('Gerando a arte do seu cartão…');
        try {
            for (const lado of ['frente', 'verso']) {
                const res = await fetch('/api/nfc/cartao-arte/' + lado + '.png');
                if (!res.ok) {
                    let msg = 'Não foi possível gerar a arte do cartão.';
                    try { const j = await res.json(); if (j.mensagem) msg = j.mensagem; } catch (e) {}
                    throw new Error(msg);
                }
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'cartao-solidcoin-' + lado + '.png';
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
                await new Promise(r => setTimeout(r, 600));
            }
            mostrar('✅ Frente e verso baixados! É só plotar ou imprimir no tamanho padrão de cartão.');
        } catch (error) {
            mostrar(error.message || 'Não foi possível gerar a arte do cartão.', true);
        } finally {
            btnArteCartao.disabled = false;
        }
    });
    const btnMeuQrValor = document.getElementById('btn-meu-qr-valor');
    if (btnMeuQrValor) btnMeuQrValor.addEventListener('click', () => {
        const valor = lerValorNfc(document.getElementById('meu-qr-valor')?.value);
        if (!valor) return mostrarStatusMeuQr('Digite um valor válido, maior que zero e com no máximo duas casas decimais.', true);
        carregarMeuQr(valor);
    });
    const btnMeuQrSemValor = document.getElementById('btn-meu-qr-sem-valor');
    if (btnMeuQrSemValor) btnMeuQrSemValor.addEventListener('click', () => {
        const campo = document.getElementById('meu-qr-valor');
        if (campo) campo.value = '';
        carregarMeuQr();
    });

    const limparDestinatarioQr = () => {
        qrDestinatario = null;
        const box = document.getElementById('qr-destinatario-box');
        if (box) box.style.display = 'none';
    };
    const campoCodigoQr = document.getElementById('qr-codigo-pagar');
    if (campoCodigoQr) campoCodigoQr.addEventListener('input', limparDestinatarioQr);

    async function identificarQrParaPagar(codigoBruto) {
        const codigo = String(codigoBruto || '').trim();
        if (!codigo) throw new Error('Leia o QR com a câmera ou cole o código de quem vai receber.');
        const res = await fetch('/api/qr/identificar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ codigo })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'QR não reconhecido.');
        if (data.proprio) throw new Error('Este é o seu próprio QR. Leia o QR de quem vai receber; nada foi debitado.');
        qrDestinatario = { codigo: data.codigo, nome: data.nome, valorEmbutido: data.valor || null };
        const nomeEl = document.getElementById('qr-destinatario-nome');
        const valorEl = document.getElementById('qr-valor-pagar');
        const box = document.getElementById('qr-destinatario-box');
        if (nomeEl) nomeEl.textContent = data.nome;
        if (valorEl) {
            valorEl.value = data.valor ? Number(data.valor).toFixed(2) : '';
            valorEl.readOnly = !!data.valor;
            valorEl.title = data.valor ? 'Valor já incluído neste QR de cobrança' : '';
        }
        if (box) box.style.display = 'block';
        mostrarStatusQrPagar(data.valor
            ? `QR identificado: ${data.nome}, cobrança de ${formatarScNfc(data.valor)} SC. Confira e confirme.`
            : `QR identificado: ${data.nome}. Digite o valor e confira antes de confirmar.`);
        return data;
    }

    const btnQrIdentificar = document.getElementById('btn-qr-identificar');
    if (btnQrIdentificar) btnQrIdentificar.addEventListener('click', async () => {
        try {
            btnQrIdentificar.disabled = true;
            await identificarQrParaPagar(campoCodigoQr?.value);
        } catch (error) {
            limparDestinatarioQr();
            mostrarStatusQrPagar(error.message || 'QR não reconhecido.', true);
        } finally { btnQrIdentificar.disabled = false; }
    });

    const btnQrPagar = document.getElementById('btn-qr-pagar');
    if (btnQrPagar) btnQrPagar.addEventListener('click', async () => {
        if (qrPagamentoEmAndamento) return;
        if (!qrDestinatario) return mostrarStatusQrPagar('Identifique primeiro o QR de quem vai receber.', true);
        const valor = lerValorNfc(document.getElementById('qr-valor-pagar')?.value);
        if (!valor) return mostrarStatusQrPagar('Digite um valor válido, maior que zero e com no máximo duas casas decimais.', true);
        if (!confirm(`Confirmar transferência de ${formatarScNfc(valor)} SC para ${qrDestinatario.nome}?`)) {
            return mostrarStatusQrPagar('Transferência cancelada. Nada foi debitado.');
        }
        qrPagamentoEmAndamento = true;
        btnQrPagar.disabled = true;
        btnQrPagar.textContent = '⏳ Transferindo…';
        try {
            const codigoEnvio = qrDestinatario.valorEmbutido
                ? `SOLIDCOIN:QR1:${qrDestinatario.codigo}?valor=${qrDestinatario.valorEmbutido.toFixed(2)}`
                : qrDestinatario.codigo;
            const res = await fetch('/api/qr/transferir', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ codigo: codigoEnvio, valor })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.sucesso) throw new Error(data.mensagem || 'Não foi possível concluir a transferência.');
            mostrarStatusQrPagar(data.mensagem);
            alert(data.mensagem);
            if (campoCodigoQr) campoCodigoQr.value = '';
            limparDestinatarioQr();
            carregarDashboard(true);
            carregarExtrato();
        } catch (error) {
            mostrarStatusQrPagar(error.message || 'Erro ao concluir a transferência por QR.', true);
        } finally {
            qrPagamentoEmAndamento = false;
            btnQrPagar.disabled = false;
            btnQrPagar.textContent = 'Confirmar transferência';
        }
    });

    const pararCameraQr = () => {
        if (qrCameraFrame) cancelAnimationFrame(qrCameraFrame);
        qrCameraFrame = null;
        if (qrCameraStream) qrCameraStream.getTracks().forEach(track => track.stop());
        qrCameraStream = null;
        const video = document.getElementById('qr-camera-video');
        const btnParar = document.getElementById('btn-qr-camera-parar');
        const btnCamera = document.getElementById('btn-qr-camera');
        if (video) { video.pause(); video.srcObject = null; video.style.display = 'none'; }
        if (btnParar) btnParar.style.display = 'none';
        if (btnCamera) { btnCamera.disabled = false; btnCamera.textContent = '📷 Ler QR com a câmera'; }
    };
    const btnQrCameraParar = document.getElementById('btn-qr-camera-parar');
    if (btnQrCameraParar) btnQrCameraParar.addEventListener('click', () => {
        pararCameraQr();
        mostrarStatusQrPagar('Câmera parada. Você também pode colar o código.');
    });
    const btnQrCamera = document.getElementById('btn-qr-camera');
    if (btnQrCamera) btnQrCamera.addEventListener('click', async () => {
        const video = document.getElementById('qr-camera-video');
        const btnParar = document.getElementById('btn-qr-camera-parar');
        try {
            if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
                throw new Error('A leitura pela câmera não está disponível neste navegador. Cole o código de quem vai receber.');
            }
            const detector = new BarcodeDetector({ formats: ['qr_code'] });
            qrCameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
            video.srcObject = qrCameraStream;
            video.style.display = 'block';
            if (btnParar) btnParar.style.display = 'block';
            btnQrCamera.disabled = true;
            btnQrCamera.textContent = '⌛ Aponte a câmera para o QR…';
            await video.play();
            mostrarStatusQrPagar('Aponte a câmera para o QR pessoal de quem vai receber.');
            const procurar = async () => {
                if (!qrCameraStream) return;
                try {
                    const codigos = await detector.detect(video);
                    const lido = codigos?.find(c => c.rawValue)?.rawValue;
                    if (lido) {
                        pararCameraQr();
                        if (campoCodigoQr) campoCodigoQr.value = lido;
                        await identificarQrParaPagar(lido);
                        return;
                    }
                } catch (error) {
                    if (/QR|próprio|reconhecido/i.test(error.message || '')) {
                        mostrarStatusQrPagar(error.message, true);
                        return;
                    }
                }
                qrCameraFrame = requestAnimationFrame(procurar);
            };
            procurar();
        } catch (error) {
            pararCameraQr();
            mostrarStatusQrPagar(error.message || 'Não foi possível abrir a câmera. Cole o código de quem vai receber.', true);
        }
    });

    // --- LÓGICA WEB3: TRONLINK (SMART CONTRACT) ---
    const CONTRATO_SOLIDCOIN = "TEyHvpEwPVoVqBDVXKnLBJPQDU7ACoikjE"; 
    const ABI_SIMPLIFICADA = [{"inputs":[],"name":"claimRewards","outputs":[],"stateMutability":"nonpayable","type":"function"}];

    const btnConnectTron = document.getElementById('btn-connect-tron');
    const btnClaimTron = document.getElementById('btn-claim-tron');
    const tronStatus = document.getElementById('tron-status');

    if (btnConnectTron) {
        btnConnectTron.addEventListener('click', async () => {
            if (window.tronLink || window.tronWeb) {
                try {
                    if (window.tronLink && window.tronLink.request) {
                        await window.tronLink.request({ method: 'tron_requestAccounts' });
                    }
                    setTimeout(() => {
                        if (window.tronWeb && window.tronWeb.defaultAddress.base58) {
                            if(tronStatus) tronStatus.textContent = "✅ Conectado: " + window.tronWeb.defaultAddress.base58;
                            btnConnectTron.style.display = 'none';
                            if(btnClaimTron) btnClaimTron.style.display = 'block';
                        } else {
                            alert("Carteira não encontrada. Por favor, abra a extensão TronLink, digite sua senha e tente novamente.");
                        }
                    }, 500);
                } catch (error) {
                    console.error("Erro ao conectar com a TronLink:", error);
                    alert("Conexão recusada pelo usuário ou erro na extensão.");
                }
            } else {
                alert("Por favor, instale a extensão TronLink no seu navegador (Chrome/Brave).");
            }
        });
    }

    if (btnClaimTron) {
        btnClaimTron.addEventListener('click', async () => {
            if (!window.tronWeb || !window.tronWeb.defaultAddress.base58) return alert("TronLink desconectado!");

            try {
                if(tronStatus) tronStatus.textContent = "⏳ Aguardando confirmação na TronLink...";
                const contract = await window.tronWeb.contract(ABI_SIMPLIFICADA, CONTRATO_SOLIDCOIN);
                const txHash = await contract.claimRewards().send({ feeLimit: 150000000 });
                if(tronStatus) tronStatus.textContent = "✅ Resgate enviado! Hash: " + txHash;
                alert("Sucesso! A transação foi enviada para a blockchain Tron. Os rendimentos cairão na sua carteira TronLink em instantes.");
            } catch (error) {
                console.error(error);
                if(tronStatus) tronStatus.textContent = "❌ Falha na transação.";
                alert("Erro ao tentar resgatar.\nVerifique se você tem saldo em TRX (Testnet) suficiente para pagar a taxa (Gás) ou se você tem rendimentos pendentes.");
            }
        });
    }

    // --- LÓGICA: SAQUE PIX VIP ---
    const pixValInput = document.getElementById('pix-valor-sc');
    const pixTaxaSc = document.getElementById('pix-taxa-sc');
    const pixReceberBrl = document.getElementById('pix-receber-brl');
    
    const atualizarCalculoPix = () => {
        const v = parseFloat(pixValInput.value) || 0;
        const taxa = v * 0.05;
        const liquido = v - taxa;
        if(pixTaxaSc) pixTaxaSc.textContent = taxa.toFixed(2);
        if(pixReceberBrl) pixReceberBrl.textContent = (liquido / scRate).toFixed(2);
    };

    if (pixValInput) {
        pixValInput.addEventListener('input', atualizarCalculoPix);
    }

    const saquePixForm = document.getElementById('saque-pix-form');
    if (saquePixForm) {
        saquePixForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const valorSC = document.getElementById('pix-valor-sc').value;
            const tipoChave = document.getElementById('pix-tipo-chave').value;
            const chavePix = document.getElementById('pix-chave').value;
            
            if (parseFloat(valorSC) > ultimoLimiteSaqueSC) {
                return alert(`Saque Bloqueado!\n\nSeu limite de saque disponível no momento é de ${ultimoLimiteSaqueSC.toFixed(2)} SC.`);
            }
            
            if (!confirm(`Confirmar Saque Pix?\nValor Bruto: ${valorSC} SC\nTaxa: 5%\nChave: ${chavePix}`)) return;
            
            const response = await fetch('/api/solicitar-saque-pix', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ valorSC, tipoChave, chavePix })
            });
            const data = await response.json();
            alert(data.mensagem);
            if (data.sucesso) { 
                saquePixForm.reset(); 
                atualizarCalculoPix();
                carregarHistoricoSaques(); 
                carregarDashboard(true); 
            }
        });
    }

    // --- LÓGICA: SÓCIO & STAKING ---
    const stakedAmountEl = document.getElementById('staked-amount');
    const unstakeDateEl = document.getElementById('unstake-date');
    const stakeForm = document.getElementById('stake-form');
    const unstakeBtn = document.getElementById('unstake-btn');
    const claimRewardsBtn = document.getElementById('claim-rewards-btn');
    
    const planosData = {
        "Socio SolidCoin para Todos": { img: "https://i.postimg.cc/DZ39CCDv/file-000000004a7c71f98e2aedb0290f8b53.png", desc: "Ao aderir a esse plano o Sócio terá 500 SolidCoins mensais.", pix: "https://invoice.infinitepay.io/plans/solidcoin/gDRbdBuXD" },
        "Iron": { img: "https://i.postimg.cc/wMCLJm33/file-000000008d0c720e8dc3a17f05318954.png", desc: "2.750 + Bônus 10% = 3.025 SolidCoins.", pix: "https://invoice.infinitepay.io/plans/solidcoin/IzqprmCRH" },
        "Bronze": { img: "https://i.postimg.cc/vTV0x9bh/file-000000005f18720ea997f1f684984712.png", desc: "5.500 + Bônus 15% = 6.325 SolidCoins.", pix: "https://invoice.infinitepay.io/plans/solidcoin/FpXkomAf1" },
        "Prata": { img: "https://i.postimg.cc/fW9CKcQ0/1779763037364.png", desc: "11.000 + Bônus 20% = 13.200 SolidCoins.", pix: "https://invoice.infinitepay.io/plans/solidcoin/3AJ9uKWkz" },
        "Ouro": { img: "https://i.postimg.cc/YSTgGP9s/1779763235400.png", desc: "27.500 + Bônus 25% = 34.375 SolidCoins.", pix: "https://invoice.infinitepay.io/plans/solidcoin/67x6Rp2wAz" },
        "Diamante": { img: "https://i.postimg.cc/LXdY6ZQJ/1779763392066.png", desc: "55.000 + Bônus 30% = 71.500 SolidCoins.", pix: "https://invoice.infinitepay.io/plans/solidcoin/22eN8p8iIl" }
    };

    const socioForm = document.getElementById('socio-form');
    const socioPlano = document.getElementById('socio-plano');
    const socioPagamento = document.getElementById('socio-pagamento');
    const socioDetalhes = document.getElementById('socio-detalhes');
    const socioInstrucoes = document.getElementById('socio-instrucoes');
    const socioTxid = document.getElementById('socio-txid');
    const socioBtn = document.getElementById('socio-btn');

    if(socioPlano) {
        socioPlano.addEventListener('change', () => {
            const plano = planosData[socioPlano.value];
            if(plano) {
                socioDetalhes.style.display = 'block';
                document.getElementById('socio-img').src = plano.img;
                document.getElementById('socio-desc').textContent = plano.desc;
                socioPagamento.style.display = 'block';
                socioPagamento.value = ""; 
                socioInstrucoes.style.display = 'none';
                socioTxid.style.display = 'none';
                socioBtn.style.display = 'none';
            }
        });
    }

    if(socioPagamento) {
        socioPagamento.addEventListener('change', async () => {
            socioInstrucoes.style.display = 'block';
            socioTxid.style.display = 'block';
            socioBtn.style.display = 'block';
            
            const metodo = socioPagamento.value;
            const textoEl = document.getElementById('socio-instrucao-texto');
            const dadoEl = document.getElementById('socio-instrucao-dado');
            const linkPix = document.getElementById('socio-link-pix');

            if (metodo === 'Pix') {
                textoEl.textContent = "Gerando seu Pix automático...";
                dadoEl.innerHTML = "";
                linkPix.style.display = 'none';
                socioTxid.style.display = 'none'; 
                socioBtn.style.display = 'none'; 

                try {
                    const res = await fetch('/api/socio/assinar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ plano: socioPlano.value, metodoPagamento: 'Pix' })
                    });
                    const data = await res.json();
                    
                    if (data.sucesso) {
                        textoEl.textContent = "Escaneie o QR Code abaixo ou use o Copia e Cola para pagar:";
                        dadoEl.innerHTML = `<img src="${data.imagemQrcode}" style="max-width:200px; margin-top:10px; border-radius:8px;"><br><textarea readonly style="width:100%; height:60px; margin-top:10px; background:#222; color:#fff; border:1px solid #d4af37; padding:5px; border-radius:5px;">${data.pixCopiaECola}</textarea>`;
                    } else {
                        textoEl.textContent = "Erro ao gerar o Pix. Verifique a configuração da Efí.";
                    }
                } catch (e) {
                    textoEl.textContent = "Erro de conexão com o servidor.";
                }

            } else if (metodo === 'Solana') {
                textoEl.textContent = "Envie o valor em USDC para a carteira Solana abaixo:";
                dadoEl.textContent = "HfvVTPtjEbYZCKCvk1KtrWX8WvVF5iRQjTPGLPTeJ7Mb";
                linkPix.style.display = 'none';
            } else if (metodo === 'Tron') {
                textoEl.textContent = "Envie o valor em USDT para a carteira Tron abaixo:";
                dadoEl.textContent = "TXwJkvcqumZSbDFzgtcdpKWh7CupubPsSZ";
                linkPix.style.display = 'none';
            }
        });
    }

    if(socioForm) {
        socioForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const plano = socioPlano.value;
            const metodo = socioPagamento.value;
            const txId = socioTxid.value;

            if (metodo === 'Pix') return; 

            if (!confirm(`Confirmar envio de assinatura do plano ${plano} pago via ${metodo}?`)) return;

            const res = await fetch('/api/socio/assinar', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ plano, metodoPagamento: metodo, txId })
            });
            const data = await res.json();
            alert(data.mensagem);
            if (data.sucesso) { socioForm.reset(); socioDetalhes.style.display = 'none'; socioInstrucoes.style.display = 'none'; socioTxid.style.display='none'; socioBtn.style.display='none'; }
        });
    }

    const atualizarUIStaking = (usuario) => {
        if(stakedAmountEl) stakedAmountEl.textContent = parseFloat(usuario.stakedAmount || 0).toFixed(2);
        if (usuario.canUnstakeAt && new Date() < new Date(usuario.canUnstakeAt)) {
            if(unstakeDateEl) unstakeDateEl.textContent = new Date(usuario.canUnstakeAt).toLocaleString('pt-BR');
            if(unstakeBtn) { unstakeBtn.disabled = true; unstakeBtn.style.cursor = 'not-allowed'; }
        } else {
            if(unstakeDateEl) unstakeDateEl.textContent = "Agora";
            const temStaking = (usuario.stakedAmount || 0) > 0;
            if(unstakeBtn) { unstakeBtn.disabled = !temStaking; unstakeBtn.style.cursor = temStaking ? 'pointer' : 'not-allowed'; }
        }
    };

    const atualizarCustoDinamico = (inputEl, spanCustoEl) => {
        if(!inputEl || !spanCustoEl) return;
        const v = parseFloat(inputEl.value) || 0;
        spanCustoEl.textContent = (v * scRate).toLocaleString('pt-BR');
    };

    const carregarExtrato = async () => {
        if(!extratoListaEl) return;
        const response = await fetch('/api/extrato');
        const data = await response.json();
        extratoListaEl.innerHTML = '';
        if (data.sucesso && data.transacoes.length > 0) {
            data.transacoes.forEach(t => {
                const tr = document.createElement('tr');
                const dataFormatada = new Date(t.data).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                const valorFormatado = t.valor > 0 ? `+${t.valor.toFixed(2)}` : t.valor.toFixed(2);
                const classeValor = t.valor > 0 ? 'valor-entrada' : 'valor-saida';
                const descricaoSegura = String(t.descricao || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
                tr.innerHTML = `<td>${dataFormatada}</td><td>${descricaoSegura}</td><td class="${classeValor}">${valorFormatado}</td><td><a href="/api/transacoes/${t._id}/comprovante.pdf" target="_blank" rel="noopener" download title="Comprovante" style="display:inline-block;padding:6px 10px;border:1px solid #d4af37;border-radius:8px;color:#d4af37;font-size:0.82em;font-weight:bold;text-decoration:none;white-space:nowrap;">Comprovante</a></td>`;
                extratoListaEl.appendChild(tr);
            });
        } else { extratoListaEl.innerHTML = '<tr><td colspan="4" style="text-align:center;">Nenhuma transação encontrada.</td></tr>'; }
    };
    
    const carregarHistoricoSaques = async () => {
        if(!saquesListaEl) return;
        const response = await fetch('/api/meus-saques');
        const data = await response.json();
        saquesListaEl.innerHTML = '';
        if (data.sucesso && data.saques.length > 0) {
            data.saques.forEach(s => {
                const tr = document.createElement('tr');
                const dataFormatada = new Date(s.data).toLocaleString('pt-BR');
                tr.innerHTML = `<td>${dataFormatada}</td><td>${s.valor.toFixed(2)} SC</td><td style="font-size: 0.85em; word-break: break-all;">${s.solanaWallet}</td><td><span class="status-${s.status.toLowerCase()}">${s.status}</span></td>`;
                saquesListaEl.appendChild(tr);
            });
        } else { saquesListaEl.innerHTML = '<tr><td colspan="4" style="text-align:center;">Nenhum saque solicitado.</td></tr>'; }
    };

    const carregarDashboard = async (isUpdate = false) => {
        try {
            const response = await fetch('/api/dados-dashboard');
            if (response.status === 401) return window.location.href = '/index.html';
            const data = await response.json();

            if (data.sucesso) {
                scRate = data.scRate || 500;
                if(cotacaoAtualEl) cotacaoAtualEl.textContent = scRate;

                atualizarSaldo(data.usuario.saldo, data.usuario.limiteDeSaque); 

                atualizarCustoDinamico(document.getElementById('gift-valor'), document.getElementById('gift-custo'));
                atualizarCustoDinamico(document.getElementById('recharge-valor'), document.getElementById('recharge-custo'));

                const meuTokenEl = document.getElementById('meu-token-nfc');
                const btnGerarTokenEl = document.getElementById('btn-gerar-token-nfc');
                const btnCopiarTokenEl = document.getElementById('btn-copiar-token-nfc');
                if (meuTokenEl) {
                    if (data.usuario.nfcToken && data.usuario.nfcToken !== '') {
                        meuTokenEl.textContent = data.usuario.nfcToken;
                        if (btnGerarTokenEl) btnGerarTokenEl.style.display = 'none';
                        if (btnCopiarTokenEl) btnCopiarTokenEl.style.display = 'inline-block';
                    } else {
                        meuTokenEl.textContent = "Não gerado";
                        if (btnGerarTokenEl) btnGerarTokenEl.style.display = 'inline-block';
                        if (btnCopiarTokenEl) btnCopiarTokenEl.style.display = 'none';
                    }
                }
                atualizarStatusPedidoNfc();
                if (!meuQrPayload) carregarMeuQr();

                if(data.usuario.codigoIndicacao && codigoIndicacaoEl) {
                    codigoIndicacaoEl.textContent = data.usuario.codigoIndicacao;
                }

                // Renderiza Carteira de FIIs e Ações do Usuário
                const minhaCarteiraAtivos = document.getElementById('minha-carteira-ativos');
                if (minhaCarteiraAtivos && data.usuario.carteiraAtivos) {
                    minhaCarteiraAtivos.innerHTML = '';
                    if (data.usuario.carteiraAtivos.length > 0) {
                        data.usuario.carteiraAtivos.forEach(item => {
                            const div = document.createElement('div');
                            div.className = 'minha-carteira-item';
                            div.style = 'padding: 8px 0; border-bottom: 1px dashed #333; display: flex; justify-content: space-between;';
                            div.innerHTML = `<span>Ativo: <strong>${item.simbolo}</strong></span> <span>Cotas: <strong>${item.quantidade}</strong></span>`;
                            minhaCarteiraAtivos.appendChild(div);
                        });
                    } else {
                        minhaCarteiraAtivos.innerHTML = '<p style="color: #aaa; font-size: 0.9em; margin: 0;">Você ainda não possui FIIs ou Ações em carteira.</p>';
                    }
                }

                if (!isUpdate) { 
                    if(nomeUsuarioEl) nomeUsuarioEl.textContent = data.usuario.nome;
                    if (typeof window.aplicarCarteirasSalvas === 'function') {
                        window.aplicarCarteirasSalvas(data.usuario);
                    } else {
                        if(document.getElementById('minipay-wallet')) document.getElementById('minipay-wallet').value = data.usuario.minipayWallet || '';
                        if(document.getElementById('solana-wallet')) document.getElementById('solana-wallet').value = data.usuario.solanaWallet || '';
                    }
                    if(document.getElementById('tron-wallet')) document.getElementById('tron-wallet').value = data.usuario.tronWallet || '';
                    if (data.usuario.isAdmin && adminBtn) { adminBtn.style.display = 'inline-block'; }
                    carregarExtrato(); carregarHistoricoSaques();

                    const marketplaceListaEl = document.getElementById('marketplace-lista');
                    const categoriasContainer = document.getElementById('marketplace-categorias');
                    if(categoriasContainer && marketplaceListaEl) {
                        categoriasContainer.innerHTML = '';
                        const categoriasUnicas = [...new Set(data.marketplace.map(p => p.categoria))];
                        
                        const renderizarProdutos = (categoriaDesejada) => {
                            marketplaceListaEl.innerHTML = '';
                            const produtosFiltrados = data.marketplace.filter(p => p.categoria === categoriaDesejada);
                            produtosFiltrados.forEach(produto => {
                                const produtoDiv = document.createElement('div');
                                produtoDiv.className = 'produto-item';
                                produtoDiv.innerHTML = `<img src="${produto.imagemUrl || 'https://via.placeholder.com/100x100?text=Sem+Imagem'}" alt="${produto.nome}" class="produto-img"><div class="produto-info"><h3>${produto.nome}</h3><p><strong>${produto.preco} SolidCoins</strong></p></div><button class="comprar-btn" data-id="${produto.id}">Comprar</button>`;
                                marketplaceListaEl.appendChild(produtoDiv);
                            });
                        };

                        categoriasUnicas.forEach((categoria) => {
                            const btn = document.createElement('button');
                            btn.className = 'cat-btn'; 
                            btn.textContent = categoria;
                            btn.onclick = (e) => {
                                const jaEstaAtivo = e.target.classList.contains('active');
                                document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
                                if (jaEstaAtivo) {
                                    marketplaceListaEl.innerHTML = '';
                                } else {
                                    e.target.classList.add('active'); 
                                    renderizarProdutos(categoria);
                                }
                            };
                            categoriasContainer.appendChild(btn);
                        });

                        if (categoriasUnicas.length > 0) {
                            const primeiroBotao = categoriasContainer.querySelector('.cat-btn');
                            if (primeiroBotao) {
                                primeiroBotao.classList.add('active');
                                renderizarProdutos(categoriasUnicas[0]);
                            }
                        }
                    }
                }
                
                if(document.getElementById('status-socio')) {
                    document.getElementById('status-socio').textContent = data.usuario.statusSocio || 'Inativo';
                    if(data.usuario.statusSocio === 'Inadimplente') document.getElementById('status-socio').style.color = '#e74c3c';
                }
                
                if(data.usuario.vencimentoSocio && document.getElementById('vencimento-socio-box')) {
                    document.getElementById('vencimento-socio-box').style.display = 'block';
                    document.getElementById('vencimento-socio').textContent = new Date(data.usuario.vencimentoSocio).toLocaleDateString('pt-BR');
                }

                atualizarUIStaking(data.usuario);
            } else if (!isUpdate) { alert(data.mensagem); }
        } catch (error) { console.error("Erro ao carregar o dashboard:", error); }
    };

    // §81: salvar carteira e solicitar saque são tratados uma única vez no
    // script do dashboard.html. Os handlers antigos daqui duplicavam o envio
    // e o de carteira não mandava minipayWallet, apagando a carteira salva.

    const depositoForm = document.getElementById('deposito-form');
    const depositoRede = document.getElementById('deposito-rede');
    if (depositoForm) {
        depositoRede.addEventListener('change', () => {
            document.getElementById('deposito-carteira-box').style.display = 'block';
            if (depositoRede.value === 'Solana') document.getElementById('deposito-carteira-texto').textContent = 'HfvVTPtjEbYZCKCvk1KtrWX8WvVF5iRQjTPGLPTeJ7Mb';
            else if (depositoRede.value === 'Tron') document.getElementById('deposito-carteira-texto').textContent = 'TXwJkvcqumZSbDFzgtcdpKWh7CupubPsSZ';
        });
        depositoForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const rede = depositoRede.value; const valor = document.getElementById('deposito-valor').value; const linkTransacao = document.getElementById('deposito-link').value;
            if (!confirm(`Avisar depósito de ${valor} SC na rede ${rede}?`)) return;
            const res = await fetch('/api/depositar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rede, valor, linkTransacao }) });
            const data = await res.json(); alert(data.mensagem);
            if (data.sucesso) { depositoForm.reset(); document.getElementById('deposito-carteira-box').style.display = 'none'; }
        });
    }

    const transferirForm = document.getElementById('transferir-form');
    if(transferirForm) {
        transferirForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const emailDestinatario = document.getElementById('email-destinatario').value; const valor = document.getElementById('valor-transferencia').value;
            const response = await fetch('/api/transferir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emailDestinatario, valor }) });
            const data = await response.json(); alert(data.mensagem);
            if (data.sucesso) { atualizarSaldo(data.novoSaldo, ultimoLimiteSaqueSC); carregarExtrato(); transferirForm.reset(); }
        });
    }

    const marketplaceLista = document.getElementById('marketplace-lista');
    if(marketplaceLista) {
        marketplaceLista.addEventListener('click', async (e) => {
            if (e.target.classList.contains('comprar-btn')) {
                const produtoId = e.target.dataset.id;
                const response = await fetch('/api/comprar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ produtoId }) });
                const data = await response.json(); alert(data.mensagem);
                if(data.sucesso) { atualizarSaldo(data.novoSaldo, ultimoLimiteSaqueSC); carregarExtrato(); }
            }
        });
    }

    if(stakeForm) {
        stakeForm.addEventListener('submit', async (e) => {
            e.preventDefault(); const valor = document.getElementById('stake-valor').value;
            const response = await fetch('/api/staking/stake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ valor }) });
            const data = await response.json(); alert(data.mensagem);
            if (data.sucesso) { atualizarSaldo(data.usuario.saldo, ultimoLimiteSaqueSC); atualizarUIStaking(data.usuario); stakeForm.reset(); }
        });
    }

    if(unstakeBtn) {
        unstakeBtn.addEventListener('click', async () => {
            if (!confirm("Tem certeza que deseja resgatar todo o valor em staking?")) return;
            const response = await fetch('/api/staking/unstake', { method: 'POST' });
            const data = await response.json(); alert(data.mensagem);
            if (data.sucesso) { carregarDashboard(true); }
        });
    }

    if(claimRewardsBtn) {
        claimRewardsBtn.addEventListener('click', async () => {
            const response = await fetch('/api/staking/claim-rewards', { method: 'POST' });
            const data = await response.json(); alert(data.mensagem);
            if (data.sucesso) { carregarDashboard(true); }
        });
    }

    const giftForm = document.getElementById('giftcard-form');
    if (giftForm) {
        const tipo = document.getElementById('gift-tipo'); const val = document.getElementById('gift-valor'); const custo = document.getElementById('gift-custo');
        const updateG = () => {
            if(tipo.value === 'Shopee') { val.min = 30; val.placeholder = "Valor em R$ (Mín 30)"; } else { val.min = 15; val.placeholder = "Valor em R$ (Mín 15)"; }
            atualizarCustoDinamico(val, custo);
        };
        tipo.addEventListener('change', updateG); val.addEventListener('input', updateG); updateG();
        giftForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!confirm(`Confirmar a compra de Gift Card de R$ ${val.value}?`)) return;
            const res = await fetch('/api/giftcard/comprar', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({tipo: tipo.value, valorReais: val.value}) });
            const data = await res.json(); alert(data.mensagem);
            if(data.sucesso){ carregarDashboard(true); giftForm.reset(); updateG(); }
        });
    }

    const resgatarGiftForm = document.getElementById('resgatar-gift-solidcoin-form');
    if(resgatarGiftForm) {
        resgatarGiftForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const res = await fetch('/api/resgatar-giftcard-solidcoin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: document.getElementById('codigo-gift-solidcoin').value }) });
            const data = await res.json(); alert(data.mensagem);
            if(data.sucesso) { carregarDashboard(true); resgatarGiftForm.reset(); }
        });
    }

    const rechForm = document.getElementById('recharge-form');
    if (rechForm) {
        const op = document.getElementById('recharge-operadora'); const val = document.getElementById('recharge-valor'); const cel = document.getElementById('recharge-celular'); const custo = document.getElementById('recharge-custo');
        const valoresOperadoras = { Claro: [20, 25, 30, 35, 40, 50, 100], Vivo: [20, 25, 30, 35, 40, 50, 100, 200, 300], Tim: [20, 30, 40, 50, 60, 100] };
        const updateR = () => {
            val.innerHTML = '';
            valoresOperadoras[op.value].forEach(v => { const opt = document.createElement('option'); opt.value = v; opt.textContent = `R$ ${v.toFixed(2)}`; val.appendChild(opt); });
            atualizarCustoDinamico(val, custo);
        };
        op.addEventListener('change', updateR); val.addEventListener('change', () => atualizarCustoDinamico(val, custo)); updateR();
        rechForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!confirm(`Confirmar recarga ${op.value} de R$ ${val.value}?`)) return;
            const res = await fetch('/api/recharge/comprar', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({operadora: op.value, valorReais: val.value, numeroCelular: cel.value}) });
            const data = await res.json(); alert(data.mensagem);
            if(data.sucesso){ carregarDashboard(true); rechForm.reset(); updateR(); }
        });
    }

    if (logoutBtn) logoutBtn.addEventListener('click', async () => { await fetch('/logout', { method: 'POST' }); window.location.href = '/index.html'; });
    if (adminBtn) adminBtn.addEventListener('click', () => { window.location.href = '/admin.html'; });

    setInterval(() => { if (!document.hidden) carregarDashboard(true); }, 5000);
    carregarDashboard(false);
});