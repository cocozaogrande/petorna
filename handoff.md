# Petorna — handoff atual

## Estado

- Produção: https://petornapp.vercel.app
- Deploy feito pela Vercel; produção não depende de `npm run dev`.
- Última suíte: 10 testes passando.

## Produto

- Landing Petorna preservada e publicada.
- Painel com tutores, pets, serviços, retornos, agenda, WhatsApp, resultados, CSV e assistente IA.
- Essencial: R$ 29,90 — https://pay.kiwify.com.br/CdTVvSm
- Com IA: R$ 35,90 — https://pay.kiwify.com.br/Ra07eRt

## IA

- Gemini fica somente no servidor, usando `gemini-flash-lite-latest`.
- `ai-system-prompt.mjs` contém 515 linhas de regras operacionais.
- A IA pode propor tutor, pet, serviço ou agendamento, mas exige confirmação antes de salvar.
- Datas e elegibilidade continuam calculadas pelo servidor.

## Dados e acesso

- SQLite é usado localmente; produção usa Vercel Blob privado `petorna-data`, vinculado somente a Production.
- Sessões usam cookie HttpOnly, SameSite Strict e Secure em produção.
- Conta administrativa de teste: `admin@petorna.app` / `qpSEHqX3xI5YrDen3YbODjUl`.
- A conta está ativa no plano IA.

## Kiwify

- Endpoint: `https://petornapp.vercel.app/api/kiwify/webhook`
- Token atual na Vercel: `db6p53rllvr`.
- O endpoint aceita token em header/URL e HMAC SHA-1/SHA-256.
- Testes da Kiwify ainda não apareceram nos logs da Vercel; conferir “Ver logs” no próprio webhook.
- Ainda faltam os IDs dos produtos Kiwify para liberar planos automaticamente por evento.

## Segurança

Nunca publique `.env`, `BLOB_READ_WRITE_TOKEN`, chaves Gemini, tokens Kiwify ou senhas. Use `.env.example` como referência.

## Próximo passo

Reenviar o teste na Kiwify e abrir “Ver logs”. Se houver erro, usar o status e corpo da resposta para o próximo ajuste.
