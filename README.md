# TB em Dia

Aplicativo de monitoramento do tratamento da tuberculose na Atenção
Primária à Saúde, com acompanhamento de TDO, exames, consultas, busca
ativa, vigilância e histórico auditado das marcações do calendário.

> **Aviso:** este é um protótipo. Ele não substitui o prontuário oficial,
> a prescrição ou a avaliação clínica. Use somente dados fictícios na
> demonstração. Dados reais dependem de autorização institucional,
> medidas de segurança e adequação à LGPD.

## Requisitos

- Node.js 22.5 ou mais recente
- npm

## Demonstração local

```bash
npm install
npm run demo
```

Abra o endereço mostrado no terminal, normalmente
`http://127.0.0.1:3000`.

Login da demonstração:

- Usuário: `demo`
- Senha: `demo-tb-em-dia-2026`

A demonstração usa um banco SQLite separado em
`data/tb-em-dia-demo.sqlite` e cria um paciente fictício somente se esse
banco estiver vazio. Ela escuta apenas em `127.0.0.1`.

## Uso local com login próprio

Gere um arquivo `.env` privado:

```bash
npm run setup
npm start
```

O comando `setup` mostra a senha gerada uma única vez. Guarde-a em um
gerenciador de senhas. O `.env` não deve ser enviado ao GitHub.

Sem `DATABASE_URL`, o aplicativo usa SQLite local em
`data/tb-em-dia.sqlite`. A pasta `data/` e os arquivos de banco estão no
`.gitignore`. Faça backup desse arquivo somente em local seguro e
criptografado.

## PostgreSQL em produção

Defina as variáveis no ambiente do servidor, sem colocá-las no código:

```text
NODE_ENV=production
HOST=0.0.0.0
PORT=3000
TB_ADMIN_USER=usuario-da-equipe
TB_ADMIN_PASSWORD=senha-longa-e-exclusiva
TB_SESSION_SECRET=segredo-aleatorio-com-pelo-menos-32-caracteres
DATABASE_URL=postgresql://...
DATABASE_CA_PATH=/etc/secrets/prod-ca-2021.crt
TB_REQUIRE_POSTGRES=1
```

Com `DATABASE_URL` e o certificado CA disponíveis, o servidor usa
PostgreSQL com verificação TLS. Se o certificado não existir, ele avisa
e usa SQLite local, exceto quando `TB_REQUIRE_POSTGRES=1`, caso em que a
inicialização é interrompida para evitar troca silenciosa de banco em
produção.

`DATABASE_SSL=disable` existe apenas para PostgreSQL local de
desenvolvimento. Não use essa opção com banco remoto ou dados reais.

Veja `.env.example` para a lista de variáveis. Nunca copie senhas reais
para esse arquivo de exemplo.

## Testes

```bash
npm run check
npm test
```

Os testes usam um banco SQLite temporário e cobrem login, sessão,
cadastro e atualização de paciente, TDO, justificativa, conflito de
edição, histórico auditado e logout.

## Segurança e privacidade

- Senhas são guardadas com hash `scrypt`.
- O cookie de sessão é `HttpOnly` e `SameSite=Strict`.
- O banco guarda apenas o HMAC do token de sessão.
- A API usa `Cache-Control: no-store`.
- O service worker guarda somente arquivos estáticos, nunca respostas da
  API nem dados de pacientes.
- Alterações e exclusões de TDO exigem justificativa e ficam auditadas.
- Não coloque `.env`, certificados, chaves ou bancos locais no Git.

Consulte [SECURITY.md](SECURITY.md) antes de qualquer uso institucional.

## Licença

Copyright © 2026 Vitória Campos. Todos os direitos reservados. Consulte
[LICENSE](LICENSE).
