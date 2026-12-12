# Petorna: armazenamento e migração para Supabase

O Petorna guarda contas, sessões, clientes e agenda em um único estado do servidor. Em desenvolvimento, usa SQLite. Em produção, `PETORNA_STATE_BACKEND` escolhe a fonte: `blob` (padrão) ou `supabase`. A mera presença de `SUPABASE_DB_URL` **não** troca a fonte.

## Estado atual e troca segura

O Blob privado permanece como fonte ativa enquanto o Supabase não tiver uma cópia conferida dos dados. Não altere `PETORNA_STATE_BACKEND` para `supabase` apenas para testar a conexão: com o Supabase vazio, o servidor interrompe a inicialização; com uma cópia antiga, as contas e registros podem ficar desatualizados. Depois de selecionar Supabase, uma falha de conexão não alterna automaticamente para Blob, pois isso poderia dividir gravações entre duas fontes.

Para migrar em produção:

1. Faça backup verificável do estado do Blob e suspenda novas gravações durante a cópia.
2. Execute `migrations/202612110001_petorna_app_state.sql` no projeto Supabase correto.
3. Configure `SUPABASE_DB_URL` na Vercel Production com a URL do pooler, mantendo a verificação TLS. Se o pooler exigir uma CA que não está na cadeia padrão do Node, configure `SUPABASE_DB_CA` com o PEM da CA obtido do próprio projeto Supabase. Não use `rejectUnauthorized: false`.
4. Copie o JSON do Blob para `petorna.app_state.data` em uma transação e compare contagens, IDs e dados de contas, sessões, tutores, pets, serviços e agendamentos. Verifique também que o Blob não mudou durante a cópia.
5. Somente depois da conferência, defina `PETORNA_STATE_BACKEND=supabase` e publique. Teste login, leitura e escrita com uma conta autorizada. Mantenha o backup até confirmar estabilidade.

A tabela fica em `petorna`, fora da API pública padrão do Supabase; RLS está ativado e `anon`/`authenticated` não têm acesso. O servidor conecta como proprietário do banco. Supabase Auth não é usado.

## Inicialização do Blob

A produção recusa iniciar com Blob ausente para evitar que uma instância crie um banco vazio por engano. Apenas na implantação inaugural de uma instalação nova, `PETORNA_ALLOW_EMPTY_BLOB_BOOTSTRAP=true` permite criar o primeiro estado; remova a variável após conferir a criação. Essa opção nunca deve ser usada para recuperar um Blob que sumiu.
