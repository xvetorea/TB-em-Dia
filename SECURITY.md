# Política de segurança

## Uso seguro

O TB em Dia é um protótipo. Não cadastre dados reais de pacientes sem
autorização institucional, avaliação de segurança, controle de acesso,
backup, registro de auditoria e adequação à LGPD.

A demonstração local usa credenciais públicas e um paciente fictício.
Ela deve escutar somente em `127.0.0.1` e nunca deve ser exposta na
internet.

## Segredos

Nunca envie ao Git:

- arquivo `.env`;
- senhas ou segredos de sessão;
- `DATABASE_URL` com credenciais;
- certificados, chaves privadas ou arquivos `.pem`, `.key`, `.crt` e
  `.p12`;
- bancos SQLite locais ou cópias de backup com dados de pacientes.

Se um segredo for publicado, considere-o comprometido: revogue ou troque
a credencial imediatamente e só depois limpe o histórico do repositório.

## Produção

- Use HTTPS e `NODE_ENV=production`.
- Use senha exclusiva com pelo menos 16 caracteres.
- Use `TB_SESSION_SECRET` aleatório com pelo menos 32 caracteres.
- Prefira PostgreSQL com verificação TLS e `TB_REQUIRE_POSTGRES=1`.
- Não use `DATABASE_SSL=disable` fora de desenvolvimento local.
- Restrinja quem pode acessar o servidor e o banco.
- Mantenha Node.js e dependências atualizados.
- Faça backups criptografados e teste a restauração.
- Revise periodicamente os registros de auditoria.

## Relato de vulnerabilidade

Não abra uma issue pública com dados de pacientes, senhas, tokens ou
detalhes que permitam explorar uma falha. Entre em contato de forma
privada com a mantenedora do repositório e inclua apenas as informações
necessárias para reproduzir o problema com dados fictícios.
