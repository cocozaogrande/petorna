# Petorna — handoff de continuidade (12/12/2026)

## Produção e repositório

- Site: https://petornapp.vercel.app
- Repositório: https://github.com/cocozaogrande/petorna
- Branch de produção: `main`; push aciona deploy na Vercel.
- Último commit de código verificado na Vercel antes deste handoff: `4444425` (`Log safe Gemini failure category`). Deploy Production estava `Ready`.
- Entrada: `server.mjs`; função Vercel: `api/index.mjs`; rotas: `vercel.json`.
- O worktree estava limpo antes desta atualização. Confira `git status` ao retomar. Preserve alterações locais e não publique `.env` ou segredos.
- Não alterar a landing page (`index.html`) sem novo pedido explícito. O usuário quer melhorias no sistema, especialmente backend e IA.

## IA: estado verificado em produção

- Em `c4c3d5b`, `POST /api/ai/ask` retornava HTTP 500 para uma conversa comum. Logs da Vercel mostraram `Vercel Blob: Precondition failed: ETag mismatch`.
- `bc7b3f7` passou a reler o estado do Blob e reaplicar a mutação após conflito de ETag, até cinco tentativas, sem sobrescrever cegamente a gravação concorrente. `4444425` adicionou logs seguros com a categoria de falha do Gemini.
- Após o deploy, perguntas reais à API de produção (`oi tudo bem` e pedido de ideias para organizar o pet shop) retornaram HTTP 200 e respostas do Gemini, sem o marcador `fallback`.
- A suíte local `npm test` passou: 12 testes. Ela não cobre concorrência no Blob; os testes reais da API foram sequenciais. Monitorar novos erros de ETag.
- `ai-system-prompt.mjs` contém o prompt operacional. O Gemini é chamado apenas no servidor com `GEMINI_API_KEY`; modelo padrão `gemini-flash-lite-latest`.
- Plano com IA pode conversar e propor criação de tutor, pet, serviço e agendamento. A proposta precisa de confirmação explícita em `/api/ai/confirm` antes de gravar. `localAssistantAction` também cobre pedidos simples de cadastro. O bloqueio do plano Essencial existe nas rotas POST `/api/ai/*` e em `/api/ai/capabilities`.
- Se voltar a falhar, reproduzir com uma conta de teste autorizada e inspecionar os Runtime Logs do deploy atual na Vercel. Diferenciar `fallback:true` de resposta efetiva do Gemini.

## Persistência: pendência importante

- Local: SQLite sob `.data` (ou `PETORNA_DATA_DIR`). Produção usa Vercel Blob privado como fonte ativa por padrão. Supabase só é selecionado com `PETORNA_STATE_BACKEND=supabase` após migração conferida; veja `supabase/README.md`.
- Em 12/12, os Runtime Logs mostraram `Supabase indisponível, usando Blob temporariamente: self-signed certificate in certificate chain`. Portanto, **não considerar o Supabase operacional em produção**. A aplicação estava usando Vercel Blob privado como fallback.
- A conexão TLS do pooler Supabase e a migração de dados ainda exigem acesso às configurações reais de produção. A aplicação agora mantém o Blob como fonte explícita; não alterna automaticamente para um Supabase potencialmente desatualizado. Conferir `petorna.app_state` e a cópia antes da troca.
- Variáveis sensíveis ficam na Vercel Production, jamais no cliente ou no repositório: `SUPABASE_DB_URL`, `BLOB_READ_WRITE_TOKEN`, `GEMINI_API_KEY`, `KIWIFY_WEBHOOK_SECRET`.

## Contas, planos e Kiwify

- Cadastro e login usam contas próprias do servidor (e-mail, hash de senha e sessão por cookie HttpOnly). O Supabase é armazenamento de estado, **não Supabase Auth**. Contas novas começam suspensas até a compra aprovada.
- O bootstrap automático da conta `petorna-test-2026@example.com` foi removido do código. Qualquer acesso de teste já gravado no estado deve ser revisado separadamente. As outras contas precisam de ativação pelo webhook.
- Essencial: a interface mostra R$ 24,90/mês; fallback do checkout `https://pay.kiwify.com.br/CdTVvSm`. Completo com IA: interface manda consultar preço no checkout; fallback `https://pay.kiwify.com.br/arodiPA`. As variáveis `KIWIFY_ESSENTIAL_URL` e `KIWIFY_AI_URL` podem sobrescrever esses links em produção. Confirmar valores e links reais na Vercel/Kiwify antes de divulgá-los como preços finais. O checkout automático agora só aparece quando `KIWIFY_WEBHOOK_SECRET`, os dois IDs de produto distintos e os dois links explícitos e distintos estão configurados; caso contrário, o botão leva ao suporte.
- Webhook: `POST https://petornapp.vercel.app/api/kiwify/webhook` (alias `/api/billing/kiwify-webhook`). GET é apenas health check. O código aceita compra paga/aprovada e suspende em reembolso, chargeback ou cancelamento; Pix gerado não deve ativar. Há deduplicação por evento.
- O mapeamento seguro para plano depende de `KIWIFY_ESSENTIAL_PRODUCT_ID` e `KIWIFY_AI_PRODUCT_ID`. Não houve acesso às variáveis da Vercel/Kiwify nesta sessão; confirmar se foram configuradas e se cada link leva ao produto correto. Também confirmar os eventos/status reais e a inscrição dos dois produtos no webhook. O e-mail do checkout deve coincidir com o do cadastro.
- Recuperação de senha tem endpoints, mas o link “esqueci minha senha” foi ocultado em `75eb1fc` porque o envio por SMTP ainda não foi confirmado em produção. Não afirmar que o e-mail de recuperação funciona sem testar SMTP.

## Segurança e próximos passos

1. **Rotacionar credenciais expostas:** uma versão anterior de `handoff.md` continha senha administrativa e token do webhook em texto puro no histórico Git. Este arquivo não os repete; editar o arquivo não remove o histórico. Rotacionar esses segredos na origem e na Vercel, e verificar se a conta administrativa ainda precisa existir.
2. Corrigir o TLS do Supabase, confirmar que a produção usa o estado esperado e testar leitura/escrita sem perda de dados.
3. Confirmar IDs de produto, eventos e fluxo real de compra Kiwify: Pix pendente, aprovação, evento repetido, reembolso e cancelamento.
4. Testar a IA na interface e API com conversa, proposta e confirmação de criação para tutor, pet, serviço e agendamento; testar plano Essencial bloqueado. Verificar logs e resultado do Gemini, não só HTTP 200.
5. Antes de novo deploy, revisar `git diff`, preservar alterações existentes e confirmar que `index.html` não foi alterado.

## Atualização de cobrança — 12/12/2026

- O commit `ab6cdba` corrigiu o produto único com duas ofertas da Kiwify, campos `Product`/`Customer` e deduplicação por pedido + status. IDs e checkouts foram conferidos no painel; as informações antigas acima sobre necessidade de dois produtos foram superadas.
- Teste sintético assinado em produção verificou Pix pendente, aprovação, plano IA, chamada da IA, repetição e reembolso. Nenhuma compra/cobrança real foi feita; conta de teste terminou sem acesso pago.
- Pagamentos anteriores ao cadastro agora ficam persistidos em `pendingPayments` e são associados no cadastro com o mesmo e-mail. Reembolso anterior ao cadastro impede ativação; aprovação atrasada do mesmo pedido cancelado não reativa a assinatura.
- Suíte local: 17 testes passando. Supabase permanece sem migração: consulta ao painel encontrou `app_state.data` nulo. Produção continua explicitamente no Blob.
- Publicação final: commit `6bffaab` na branch `main`; status do deploy Vercel verificado como `success`.
- Verificação sintética adicional em produção confirmou pagamento antes do cadastro: evento fica pendente, o cadastro com o mesmo e-mail ativa o plano IA, e o reembolso bloqueia novamente o acesso. Nenhuma cobrança real foi feita.
