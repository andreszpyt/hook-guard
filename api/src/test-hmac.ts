import { buildSignatureHeader, verifyWebhookSignature } from "./lib/hmac.js";

const secret = "segredo-de-teste-com-mais-de-32-caracteres-1234";
const rawBody = JSON.stringify({ tipo: "pagamento.aprovado", valor: 99.9 });

const header = buildSignatureHeader(rawBody, secret);
console.log("Header gerado:", header);
console.log("1. Válido:", verifyWebhookSignature(rawBody, header, secret));

const tamperedBody = JSON.stringify({ tipo: "pagamento.aprovado", valor: 1 });
console.log(
    "2. Payload adulterado:",
    verifyWebhookSignature(tamperedBody, header, secret)
);

const oldHeader = buildSignatureHeader(
    rawBody,
    secret,
    Date.now() - 10 * 60 * 1000
);
console.log(
    "3. Replay (10 min atrás):",
    verifyWebhookSignature(rawBody, oldHeader, secret)
);