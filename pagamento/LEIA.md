# Ligar o pagamento do Mercado Pago

O código já está pronto. Faltam 3 passos que só você (e a Duda) podem fazer.

## 1. Duda gera um Access Token novo
O token antigo apareceu num print, então ele precisa ser trocado.
No painel do Mercado Pago Developers → aplicação **Mira Beauty** → **Credenciais de produção**
→ nos três pontinhos ao lado do **Access Token** → **Renovar**. Ela te manda o novo **só no privado**.

## 2. Criar conta grátis na Cloudflare
Em https://dash.cloudflare.com/sign-up (plano Free).

## 3. Publicar o servidor (PowerShell, um comando por vez)

```powershell
cd C:\Users\gusta\dev\site-mira\pagamento
```

```powershell
npx wrangler login
```
(abre o navegador para autorizar a Cloudflare)

```powershell
npx wrangler deploy
```
No fim aparece um endereço tipo `https://mira-pagamento.SEU-NOME.workers.dev`. Guarde.

```powershell
npx wrangler secret put MP_ACCESS_TOKEN
```
Ele pede o valor: cole o Access Token **novo** da Duda e dê Enter. O token fica só na Cloudflare,
nunca no site nem no GitHub.

Depois é só mandar o endereço `workers.dev` para o Claude, que ele liga os botões no site e testa.
